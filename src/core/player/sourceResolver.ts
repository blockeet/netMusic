import { exists } from '@dr.pogodin/react-native-fs';
import CryptoJS from 'crypto-js';
import { URL as WhatwgURL } from 'react-native-url-polyfill';

import { getNetworkClass, onNetworkClassChange } from '@/infra/network';
import { delay, TimeoutError, withTimeout } from '@/infra/timer';
import { StreamType, type AudioSource } from '@/native/audioEngine';
import {
    localAnchorToUri,
    LOCAL_MEDIA_PLATFORM,
    isQualityKey,
    isLocalPlatform,
    pickSimilarMusic,
    QUALITY_KEYS,
    similarSearchTitle,
} from '@/utils/media';
import { normalizeMediaSource } from '@/utils/recording';

import {
    SourceCache,
    sourceCacheKey,
    type ResolvedSource,
} from './sourceCache';

import type { IConfig } from '@/core/config';
import type { IMediaMeta } from '@/core/mediaMeta';
import type { IPluginManager, Plugin } from '@/core/plugin';
import type { NetworkClass } from '@/infra/network';
import type { MediaSource, MusicItem, QualityKey } from '@/types';

/** 相似歌搜索时每个插件取前几条候选 */
const SIMILAR_CANDIDATES = 2;

/** 单次跨插件搜索的超时（毫秒） */
const SEARCH_TIMEOUT_MS = 8000;

/** 单次 getMediaSource 超时（毫秒） */
const GETMEDIASOURCE_TIMEOUT_MS = 10000;

/** 一整次解析的总预算（毫秒），须显著小于原生 25s（防插件挂死占住 in-flight） */
const RESOLVE_BUDGET_MS = 20000;

/** 本地文件存在性探测的上限（毫秒）：本地盘应瞬回，超过就当不可用、别拖垮整次解析 */
const LOCAL_PROBE_TIMEOUT_MS = 1500;

/** 网络归类补查的上限（毫秒）：桥挂死不能把整次解析拖到原生兜底才失败 */
const NETWORK_PROBE_TIMEOUT_MS = 1500;

/** getMediaSource 出错后重试前的延时（毫秒，对齐 legacy） */
const RETRY_DELAY_MS = 150;

/** 一个候选解析结果：可播音源 + 用于定缓存 TTL 的 maxAge + 是否来自相似歌兜底 */
type Candidate = {
    resolved: ResolvedSource;
    maxAge?: number;
    similar?: boolean;
};

/** 同一次解析的回退链共享截止时间与最后一次故障。 */
interface Attempt {
    deadline: number;
    failure?: { cause: unknown };
}

function reportFailure(step: string, cause: unknown) {
    // 错误正文可能含鉴权头或签名地址，仅向调用方透传原始异常。
    console.warn(
        '[source]',
        step,
        cause instanceof TimeoutError
            ? 'timeout'
            : cause instanceof TypeError
            ? 'type'
            : 'failed',
    );
}

/**
 * 生成音质回退顺序：从目标音质开始，按方向（asc=优先更高、desc=优先更低）依次尝试
 * 例：目标 standard、asc → [standard, high, super, low]
 */
function getQualityFallbackOrder(
    target: QualityKey,
    direction: 'asc' | 'desc',
): QualityKey[] {
    const t = QUALITY_KEYS.indexOf(target);
    if (t < 0) {
        return [...QUALITY_KEYS];
    }
    const higher = QUALITY_KEYS.slice(t + 1); // 比目标高，升序
    const lower = QUALITY_KEYS.slice(0, t).reverse(); // 比目标低，降序（就近优先）
    return direction === 'asc'
        ? [target, ...higher, ...lower]
        : [target, ...lower, ...higher];
}

/**
 * 按 URL 后缀判流类型：.m3u8→hls、.mpd→dash、其余→progressive
 * 先手动剥掉 query/fragment 再看后缀，不依赖 RN 简化的 URL 实现（它对大写 scheme / 协议相对 URL 会漏判）
 * TODO iOS 引擎暂不支持 DASH，.mpd 在 iOS 会 E_UNSUPPORTED；需要时按平台能力跳过 dash 候选
 */
function detectStreamType(url: string): StreamType {
    const clean = (url.split('#')[0]?.split('?')[0] ?? '').toLowerCase();
    if (clean.endsWith('.m3u8')) {
        return StreamType.Hls;
    }
    if (clean.endsWith('.mpd')) {
        return StreamType.Dash;
    }
    return StreamType.Progressive;
}

/** 旧插件的 cacheControl → maxAge 映射：cache=永久(-1)、no-store=不缓存(0)、其余(含 no-cache)=默认 */
function mapLegacyCacheControlToMaxAge(
    cacheControl: 'cache' | 'no-cache' | 'no-store' | undefined,
): number | undefined {
    switch (cacheControl) {
        case 'cache':
            return -1;
        case 'no-store':
            return 0;
        default:
            return undefined;
    }
}

/** 某 header 是否已存在（大小写不敏感） */
function hasHeaderCI(headers: Record<string, string>, name: string): boolean {
    const lower = name.toLowerCase();
    return Object.keys(headers).some(k => k.toLowerCase() === lower);
}

/**
 * 本地文件这次在不在（只查存在性，不保证能打开读）
 * 只服务本次播放决策，**不写任何持久化**：SD 卡未挂载、权限被撤、云盘占位文件都会探测失败，
 * 但文件其实还在——据此清掉用户的下载记录风险远大于收益。真正的收敛交给扫描与用户显式操作
 * 也不缓存结果：用户可能刚在文件管理器里把它删了
 */
async function fileExists(path: string, budgetMs: number): Promise<boolean> {
    try {
        // 限时：失效的网络挂载点 / 云盘占位路径可能卡住，不能让它吃掉整次解析预算
        return await withTimeout(
            exists(path),
            Math.min(LOCAL_PROBE_TIMEOUT_MS, Math.max(budgetMs, 0)),
        );
    } catch (cause) {
        reportFailure('local', cause);
        return false; // 探测失败 / 超时（权限、存储卸载）同样按不可用处理，落回联网
    }
}

/** 从 http(s)://user:pass@host 抽出 basic auth，返回去掉凭证的 url + Authorization 值（无凭证则原样） */
function formatAuthUrl(url: string): { url: string; auth?: string } | null {
    if (url.startsWith('/')) return { url };
    try {
        const parsed = new WhatwgURL(url);
        if (parsed.username && parsed.password) {
            const cred = `${decodeURIComponent(
                parsed.username,
            )}:${decodeURIComponent(parsed.password)}`;
            const auth = `Basic ${CryptoJS.enc.Base64.stringify(
                CryptoJS.enc.Utf8.parse(cred),
            )}`;
            parsed.username = '';
            parsed.password = '';
            return { url: parsed.toString(), auth };
        }
    } catch (cause) {
        reportFailure('parseUrl', cause);
        return null;
    }
    return { url };
}

/** 把插件返回的 MediaSource 收成引擎要的 AudioSource；无有效 url（含纯空白）返 null；userAgent / URL 内 basic auth 并进 headers */
function buildAudioSource(ms: MediaSource): AudioSource | null {
    const raw = typeof ms.url === 'string' ? ms.url.trim() : '';
    if (raw.length === 0) {
        return null;
    }
    const parsed = formatAuthUrl(raw);
    if (!parsed) return null;
    const { url, auth } = parsed;
    const headers: Record<string, string> = { ...(ms.headers ?? {}) };
    if (ms.userAgent && !hasHeaderCI(headers, 'user-agent')) {
        headers['User-Agent'] = ms.userAgent;
    }
    if (auth && !hasHeaderCI(headers, 'authorization')) {
        headers.Authorization = auth;
    }
    return {
        url,
        headers: Object.keys(headers).length > 0 ? headers : undefined,
    };
}

export interface SourceResolverDeps {
    pluginManager: IPluginManager;
    mediaMeta: IMediaMeta;
    config: IConfig;
    cache: SourceCache;
}

export interface ResolveOptions {
    /**
     * 允许相似歌兑底：跨插件模糊搜索换一首能播的（仅播放开启；下载不换歌，模糊匹配可能拿到不同的歌）
     * 注意：替代源是「同一首换解析器」、不换歌，不受此开关限制
     */
    allowSimilarFallback?: boolean;
    /**
     * 本次播放优先使用的本地文件（裸路径）；仅属于当前 slot，不进入 MusicItem / 队列 / 会话
     * 文件不可用时照常回退 mediaMeta 锚点与联网解析
     */
    preferredLocalPath?: string;
}

/**
 * 解析没拿到音源的原因
 * - `unmatched` 禁止相似歌替换时没有合适的录音
 * - `sourceFailure` 请求、超时或音源格式异常
 * - `unavailable` 插件 / 内嵌 / 相似歌兜底都给不出可播地址
 * - `cellularBlocked` 流量闸拦下：不是这首歌有问题，换一首同样过不去
 */
export type SourceFailureReason =
    | 'unavailable'
    | 'cellularBlocked'
    | 'unmatched'
    | 'sourceFailure';

/** 音源解析结果：拿到源，或没拿到并给出原因 */
export type SourceOutcome =
    | { ok: true; source: ResolvedSource }
    | { ok: false; reason: SourceFailureReason; cause?: unknown };

/**
 * 音源解析：把一首 MusicItem 解析成可播音源
 * 顺序：本地文件 → 流量闸 → 替代源或本插件按音质回退 → MusicItem 自带内嵌/直链 → 相似歌兜底
 * 结果走 SourceCache（TTL 缓存 + in-flight 去重 + streamType 记忆）
 */
export class SourceResolver {
    readonly #plugins: IPluginManager;
    readonly #mediaMeta: IMediaMeta;
    readonly #config: IConfig;
    readonly #cache: SourceCache;
    /** 当前网络归类；订阅首报到达前是 unknown，届时按需现查一次 */
    #network: NetworkClass = 'unknown';

    constructor(deps: SourceResolverDeps) {
        this.#plugins = deps.pluginManager;
        this.#mediaMeta = deps.mediaMeta;
        this.#config = deps.config;
        this.#cache = deps.cache;
        // 单例常驻，退订函数不保留
        onNetworkClassChange(next => {
            this.#network = next;
        });
    }

    async resolve(
        item: MusicItem,
        quality: QualityKey,
        opts?: ResolveOptions,
    ): Promise<SourceOutcome> {
        const deadline = Date.now() + RESOLVE_BUDGET_MS;
        try {
            return await withTimeout(
                this.#resolve(item, quality, opts, deadline),
                RESOLVE_BUDGET_MS,
            );
        } catch (cause) {
            reportFailure('resolve', cause);
            return { ok: false, reason: 'sourceFailure', cause };
        }
    }

    async #resolve(
        item: MusicItem,
        quality: QualityKey,
        opts: ResolveOptions | undefined,
        deadline: number,
    ): Promise<SourceOutcome> {
        // 缓存键既作解析结果 memo、又作 AudioItem.cacheKey（原生字节桶）：音质回退 / 相似歌拿到的结果标为不精确，
        // 原生不按它分桶、也不落盘。memo 不区分 allowSimilarFallback，目前只有播放（允许兜底）一个调用方
        const cacheKey = sourceCacheKey(item, quality);
        // 显式路径优先，其次下载、扫描候选；同路径只探测一次，保留已知音质
        const preferredLocalPath = opts?.preferredLocalPath;
        const anchored = this.#mediaMeta.getLocalFiles(item);
        const localCandidates = [
            ...(preferredLocalPath
                ? [
                      anchored.find(
                          local => local.path === preferredLocalPath,
                      ) ?? { path: preferredLocalPath, quality: undefined },
                  ]
                : []),
            ...anchored.filter(local => local.path !== preferredLocalPath),
        ];
        for (const local of localCandidates) {
            if (Date.now() >= deadline) throw new TimeoutError();
            if (!(await fileExists(local.path, deadline - Date.now()))) {
                continue;
            }
            // 本地文件恒 progressive；记进类型记忆表（覆盖旧的联网类型，如曾记 hls 后下载为本地）
            this.#cache.rememberStreamType(cacheKey, StreamType.Progressive);
            return {
                ok: true,
                source: {
                    source: { url: localAnchorToUri(local.path) },
                    sourcePlatform: LOCAL_MEDIA_PLATFORM,
                    streamType: StreamType.Progressive,
                    // 本地文件的实际音质；扫描来的文件无音质档概念，此时回显请求档
                    quality: local.quality ?? quality,
                },
            };
        }
        // 往下每条路都要花流量——缓存里那条 URL 也一样，放它照样是联网串流
        if (await this.#blockedByCellular(item)) {
            return { ok: false, reason: 'cellularBlocked' };
        }
        const strict =
            this.#plugins.getByPlatform(item.platform)?.allowSimilarFallback ===
            false;
        const resolved = await this.#cache.resolveWith(cacheKey, async () => {
            const candidate = await this.#select(
                item,
                quality,
                !strict && !!opts?.allowSimilarFallback,
                { deadline },
            );
            if (
                candidate &&
                (candidate.similar || candidate.resolved.quality !== quality)
            ) {
                return {
                    ...candidate,
                    resolved: { ...candidate.resolved, approximate: true },
                };
            }
            return candidate;
        });
        if (!resolved) {
            return {
                ok: false,
                reason:
                    strict &&
                    this.#plugins
                        .pickSourcePlugin(item)
                        ?.supportedMethods.has('getMediaSource')
                        ? 'unmatched'
                        : 'unavailable',
            };
        }
        // 解析最长可跑 20s，期间可能已从 Wi-Fi 切到流量；源还没开播，此时拦仍来得及
        if (await this.#blockedByCellular(item)) {
            return { ok: false, reason: 'cellularBlocked' };
        }
        return { ok: true, source: resolved };
    }

    /**
     * 流量闸：开关关且当前连接要花流量即拦
     * unknown 一并拦——系统说「判不出来」不等于「不花流量」，赌错就是用户的流量
     */
    async #blockedByCellular(item: MusicItem): Promise<boolean> {
        if (this.#config.get('basic.useCelluarNetworkPlay') ?? false) {
            return false;
        }
        // 本地曲库的歌恒是 file://（localPlugin 直接回 item.url（0.x 旧条目为其记录的路径））：mediaMeta 锚点丢了也不该按联网拦，
        // 否则文件其实还在却提示「已关闭移动网络播放」，或文件真没了却报错原因
        if (isLocalPlatform(item.platform)) {
            return false;
        }
        if (this.#network === 'unknown') {
            await this.#probeNetwork();
        }
        return this.#network !== 'nonCellular';
    }

    /**
     * 补查一次当前网络：netinfo 订阅首报是异步的，冷启动自动续播正落在这个窗口里，
     * 不补查会把 Wi-Fi 误判成流量、一开机就拦掉续播
     * 查不出 / 超时一律维持 unknown（即拦），宁可误拦不误花流量
     */
    async #probeNetwork(): Promise<void> {
        let probed: NetworkClass;
        try {
            probed = await withTimeout(
                getNetworkClass(),
                NETWORK_PROBE_TIMEOUT_MS,
            );
        } catch (cause) {
            reportFailure('network', cause);
            return;
        }
        // 等待期间订阅报了新值就以订阅为准：它比这次快照新
        if (this.#network === 'unknown') {
            this.#network = probed;
        }
    }

    async #select(
        item: MusicItem,
        quality: QualityKey,
        allowSimilarFallback: boolean,
        attempt: Attempt,
    ): Promise<Candidate | null> {
        // 1. 有效解析插件：配了替代源（且它能解析）就换成它喂同一 item，否则本插件（parser-swap，对齐 legacy）
        const parser = this.#plugins.pickSourcePlugin(item);
        if (parser) {
            const r = await this.#tryPluginSource(
                parser,
                item,
                quality,
                attempt,
            );
            if (r) {
                return r;
            }
        }
        // 2. MusicItem 自带内嵌音源 / 直链兜底
        const embedded = this.#tryEmbedded(item, quality);
        if (embedded) {
            return embedded;
        }
        // 3. 相似歌兜底：跨启用插件模糊搜索换一首能播的（仅播放 + 配置开启）
        if (
            allowSimilarFallback &&
            (this.#config.get('basic.tryChangeSourceWhenPlayFail') ?? false) &&
            Date.now() < attempt.deadline
        ) {
            const r = await this.#trySimilar(item, quality, attempt);
            if (r) {
                return { ...r, similar: true };
            }
        }
        if (attempt.failure) throw attempt.failure.cause;
        if (Date.now() >= attempt.deadline) throw new TimeoutError();
        return null;
    }

    /** 在给定插件上按音质回退链调 getMediaSource */
    async #tryPluginSource(
        plugin: Plugin,
        item: MusicItem,
        quality: QualityKey,
        attempt: Attempt,
    ): Promise<Candidate | null> {
        if (!plugin.supportedMethods.has('getMediaSource')) {
            return null;
        }
        const direction = this.#config.get('basic.playQualityOrder') ?? 'asc';
        const order = getQualityFallbackOrder(quality, direction);
        for (const [index, q] of order.entries()) {
            if (Date.now() >= attempt.deadline) {
                return null;
            }
            // 抛错只给链上第一档重试一次：后面各档单发。四档各打两遍会把一个坏插件放大成八次请求
            // （用户反馈「一秒几十个请求」的一层来源），而回退到下一档本身就是对同一后端的又一次尝试
            let ms: MediaSource | null;
            try {
                ms = await this.#callGetMediaSource(
                    plugin,
                    item,
                    q,
                    attempt.deadline,
                    index === 0,
                );
            } catch (cause) {
                reportFailure('getMediaSource ' + q, cause);
                attempt.failure = { cause };
                if (cause instanceof TimeoutError) break;
                continue;
            }
            if (ms == null) continue;
            const source = buildAudioSource(ms);
            if (source) {
                return {
                    resolved: {
                        source,
                        streamType: detectStreamType(source.url),
                        quality: isQualityKey(ms.quality) ? ms.quality : q,
                        sourcePlatform: plugin.platform,
                        resourceId: ms.netMusic?.resourceId,
                        publicUrl: ms.netMusic?.publicUrl,
                        loudness: ms.loudness,
                    },
                    maxAge:
                        ms.maxAge ??
                        mapLegacyCacheControlToMaxAge(
                            plugin.definition?.cacheControl,
                        ),
                };
            }
            const cause = new TypeError('Invalid media source URL');
            reportFailure('getMediaSource ' + q, cause);
            attempt.failure = { cause };
        }
        return null;
    }

    /**
     * 调 getMediaSource：超时按剩余预算裁剪；超时不重试（重试也会超时、白耗预算）；
     * 其它错误在 retryOnError 时 background 延时后重试一次，否则原样报 error 交回退链处理
     * 预算耗尽按 timeout 处理：没机会再试别的音质了
     */
    async #callGetMediaSource(
        plugin: Plugin,
        item: MusicItem,
        quality: QualityKey,
        deadline: number,
        retryOnError: boolean,
    ): Promise<MediaSource | null> {
        const request = () => {
            const remaining = deadline - Date.now();
            if (remaining <= 0) throw new TimeoutError();
            return withTimeout(
                plugin.methods.getMediaSource(item, quality),
                Math.min(GETMEDIASOURCE_TIMEOUT_MS, remaining),
            );
        };
        try {
            return await request();
        } catch (cause) {
            if (
                !retryOnError ||
                cause instanceof TimeoutError ||
                deadline - Date.now() <= RETRY_DELAY_MS
            )
                throw cause;
            reportFailure('retry ' + quality, cause);
            await delay(RETRY_DELAY_MS, { runInBackground: true });
            const retried = await request();
            // 首次异常后重试为空，仍应保留首次故障。
            if (retried == null) throw cause;
            return retried;
        }
    }

    /** MusicItem 自带的内嵌音源（item.source[q]）或直链（item.url）兜底 */
    #tryEmbedded(item: MusicItem, quality: QualityKey): Candidate | null {
        const direction = this.#config.get('basic.playQualityOrder') ?? 'asc';
        for (const q of getQualityFallbackOrder(quality, direction)) {
            // 内嵌音源（source[q]，可能带 headers）优先
            const raw = item.source?.[q];
            const embed = raw && normalizeMediaSource(raw);
            const embedSource = embed ? buildAudioSource(embed) : null;
            if (embed && embedSource) {
                return {
                    resolved: {
                        source: embedSource,
                        streamType: detectStreamType(embedSource.url),
                        quality: isQualityKey(embed.quality)
                            ? embed.quality
                            : q,
                        sourcePlatform: item.platform,
                        resourceId: embed.netMusic?.resourceId,
                        publicUrl: embed.netMusic?.publicUrl,
                        loudness: embed.loudness,
                    },
                    maxAge: embed.maxAge,
                };
            }
            // 静态音质表里的直链（qualities[q].url，legacy 路径）
            const qualityUrl = item.qualities?.[q]?.url;
            const qualitySource =
                typeof qualityUrl === 'string'
                    ? buildAudioSource({ url: qualityUrl })
                    : null;
            if (qualitySource) {
                return {
                    resolved: {
                        source: qualitySource,
                        sourcePlatform: item.platform,
                        streamType: detectStreamType(qualitySource.url),
                        quality: q,
                    },
                };
            }
        }
        const direct =
            typeof item.url === 'string'
                ? buildAudioSource({ url: item.url })
                : null;
        if (direct) {
            return {
                resolved: {
                    source: direct,
                    sourcePlatform: item.platform,
                    streamType: detectStreamType(direct.url),
                    // 通用直链无音质信息，归 standard（对齐 legacy），不冒充请求音质
                    quality: 'standard',
                },
            };
        }
        return null;
    }

    /** 在别的插件里搜同一首、取最佳匹配、再解析其音源 */
    async #resolveForeign(
        plugin: Plugin,
        item: MusicItem,
        quality: QualityKey,
        attempt: Attempt,
    ): Promise<Candidate | null> {
        if (
            !plugin.supportedMethods.has('search') ||
            !plugin.supportedMethods.has('getMediaSource')
        ) {
            return null;
        }
        const query = similarSearchTitle(item);
        if (!query) {
            return null;
        }
        const remaining = attempt.deadline - Date.now();
        if (remaining <= 0) {
            return null;
        }
        let candidates: MusicItem[];
        try {
            const result = await withTimeout(
                plugin.methods.search(query, 1, 'music'),
                Math.min(SEARCH_TIMEOUT_MS, remaining),
            );
            candidates = (result?.data ?? []).slice(0, SIMILAR_CANDIDATES);
        } catch (cause) {
            reportFailure('search', cause);
            attempt.failure = { cause };
            return null;
        }
        const match = pickSimilarMusic(item, candidates);
        if (!match) {
            return null;
        }
        return this.#tryPluginSource(plugin, match, quality, attempt);
    }

    /** 相似歌兜底：遍历启用的其它插件，第一个能解析出源的胜出 */
    async #trySimilar(
        item: MusicItem,
        quality: QualityKey,
        attempt: Attempt,
    ): Promise<Candidate | null> {
        const others = this.#plugins
            .getAll()
            .filter(
                p =>
                    p.platform !== item.platform &&
                    this.#plugins.isEnabled(p.platform) &&
                    p.supportedMethods.has('search') &&
                    p.supportedMethods.has('getMediaSource'),
            );
        for (const plugin of others) {
            if (Date.now() >= attempt.deadline) {
                return null;
            }
            const r = await this.#resolveForeign(
                plugin,
                item,
                quality,
                attempt,
            );
            if (r) {
                return r;
            }
        }
        return null;
    }
}
