/**
 * 音源缓存的落盘边界：不精确的解析结果（音质回退 / 相似歌）只进内存、不持久化
 */
import { SourceCache, sourceCacheKey } from './sourceCache';

import type { ResolvedSource } from './sourceCache';

const mockSetObject = jest.fn();
const mockRemove = jest.fn();
/** 模拟 MMKV 里已落盘的条目 */
const mockPersisted = new Map<string, unknown>();

jest.mock('@/infra/storage', () => ({
    getOrCreateMMKV: () => ({
        getAllKeys: () => [...mockPersisted.keys()],
        remove: (key: string) => mockRemove(key),
        contains: (key: string) => mockPersisted.has(key),
    }),
    getObject: (_mmkv: unknown, key: string) => mockPersisted.get(key),
    setObject: (...args: unknown[]) => mockSetObject(...args),
}));

const resolved = (extra: Partial<ResolvedSource> = {}): ResolvedSource => ({
    source: { url: 'https://cdn/a.mp3' },
    streamType: 'progressive' as ResolvedSource['streamType'],
    quality: 'standard',
    sourcePlatform: 'parser',
    ...extra,
});

beforeEach(() => {
    mockSetObject.mockClear();
    mockRemove.mockClear();
    mockPersisted.clear();
});

it('shares the original failure without caching it', async () => {
    const failure = new Error('failed');
    const cache = new SourceCache();
    const factory = async () => {
        throw failure;
    };
    const requests = [
        cache.resolveWith('k', factory),
        cache.resolveWith('k', factory),
    ];
    for (const request of requests) await expect(request).rejects.toBe(failure);
    expect(cache.get('k')).toBeUndefined();
    expect(
        await cache.resolveWith('k', async () => ({ resolved: resolved() })),
    ).toEqual(resolved());
});

it.each([true, false])(
    'staleTaskCannotWriteOrDeleteReplacement (A first=%s)',
    async oldFirst => {
        const cache = new SourceCache();
        const a = resolved({
            resourceId: 'A',
            streamType: 'hls' as ResolvedSource['streamType'],
        });
        const b = resolved({
            resourceId: 'B',
            publicUrl: 'https://video.example/b',
            loudness: { lufs: -10 },
        });
        let finishA!: () => void;
        let finishB!: () => void;
        const old = cache.resolveWith(
            'k',
            () =>
                new Promise(resolve => {
                    finishA = () => resolve({ resolved: a });
                }),
        );
        cache.invalidate('k');
        const replacement = cache.resolveWith(
            'k',
            () =>
                new Promise(resolve => {
                    finishB = () => resolve({ resolved: b });
                }),
        );
        expect(finishB).toBeDefined();
        if (oldFirst) {
            finishA();
            expect(await old).toBeNull();
            expect(cache.getStreamType('k')).toBeUndefined();
            const shared = cache.resolveWith('k', async () => ({
                resolved: a,
            }));
            finishB();
            expect(await shared).toEqual(b);
        } else {
            finishB();
            await replacement;
            finishA();
            expect(await old).toBeNull();
        }
        expect(await replacement).toEqual(b);
        expect(cache.get('k')).toEqual(b);
        expect(cache.getStreamType('k')).toBe('progressive');
        expect(mockSetObject).toHaveBeenCalledTimes(1);
        mockPersisted.set('k', mockSetObject.mock.calls[0]?.[2]);
        expect(new SourceCache().get('k')).toEqual(b);
    },
);

it('invalidates every quality including remembered types without affecting another song', async () => {
    const cache = new SourceCache();
    const item = { platform: 'qq', id: '1' };
    const keys = (['low', 'standard', 'high', 'super'] as const).map(q =>
        sourceCacheKey(item, q),
    );
    const other = sourceCacheKey({ ...item, id: '2' }, 'low');
    for (const key of [...keys, other])
        await cache.resolveWith(key, async () => ({
            resolved: resolved({ resourceId: 'A' }),
        }));
    cache.invalidateItem(item);
    for (const key of keys) {
        expect(cache.get(key)).toBeUndefined();
        expect(cache.getStreamType(key)).toBeUndefined();
        expect(mockRemove).toHaveBeenCalledWith(key);
    }
    expect(cache.get(other)?.resourceId).toBe('A');
    cache.invalidatePlatforms(new Set(['qq']));
    expect(cache.get(other)).toBeUndefined();
});

it('reports disk removal failure after revoking all in-memory variants', async () => {
    const cache = new SourceCache();
    const item = { platform: 'qq', id: '1' };
    const key = sourceCacheKey(item, 'super');
    await cache.resolveWith(key, async () => ({ resolved: resolved() }));
    const failure = new Error('disk');
    mockRemove.mockImplementationOnce(() => {
        throw failure;
    });
    expect(() => cache.invalidateItem(item)).toThrow(failure);
    expect(cache.get(key)).toBeUndefined();
    expect(mockRemove).toHaveBeenCalledWith(key);
});

it('a restart and a change in quality cannot bring the former recording back', async () => {
    const item = { platform: 'qq', id: 'song' };
    const high = sourceCacheKey(item, 'high');
    const standard = sourceCacheKey(item, 'standard');
    mockSetObject.mockImplementation((_storage, key, entry) => {
        mockPersisted.set(key, JSON.parse(JSON.stringify(entry)));
        return true;
    });
    mockRemove.mockImplementation(key => mockPersisted.delete(key));
    try {
        const cache = new SourceCache();
        for (const quality of ['high', 'standard'] as const) {
            await cache.resolveWith(
                sourceCacheKey(item, quality),
                async () => ({
                    resolved: resolved({
                        quality,
                        resourceId: 'A',
                        loudness: { lufs: -8.7 },
                        publicUrl: 'https://video.example/a',
                    }),
                }),
            );
        }
        cache.invalidateItem(item);
        await cache.resolveWith(standard, async () => ({
            resolved: resolved({
                resourceId: 'B',
                loudness: { lufs: -10 },
                publicUrl: 'https://video.example/b',
            }),
        }));
        const next = new SourceCache();
        expect(next.get(high)).toBeUndefined();
        expect(next.get(standard)).toMatchObject({
            resourceId: 'B',
            publicUrl: 'https://video.example/b',
            loudness: { lufs: -10 },
        });
        next.invalidatePlatforms(new Set(['parser']));
        expect(new SourceCache().get(standard)).toBeUndefined();
    } finally {
        mockSetObject.mockReset();
        mockRemove.mockReset();
    }
});

describe('SourceCache 落盘', () => {
    it('精确结果写穿持久化', async () => {
        const cache = new SourceCache();

        await cache.resolveWith('k', async () => ({ resolved: resolved() }));

        expect(mockSetObject).toHaveBeenCalledTimes(1);
    });

    it('不精确结果只进内存，命中时保留标记', async () => {
        const cache = new SourceCache();

        await cache.resolveWith('k', async () => ({
            resolved: resolved({ quality: 'high', approximate: true }),
        }));

        expect(mockSetObject).not.toHaveBeenCalled();
        expect(cache.get('k')).toMatchObject({ approximate: true });
    });
});

describe('SourceCache 水合', () => {
    const persisted = (extra: Record<string, unknown> = {}) => ({
        source: { url: 'https://cdn/a.mp3' },
        streamType: 'progressive',
        quality: 'standard',
        resolvedAt: Date.now(),
        maxAgeMs: 60_000,
        ...extra,
    });

    it('不带格式版本的旧条目丢弃并清掉（可能是不精确的结果）', () => {
        mockPersisted.set('old', persisted());

        const cache = new SourceCache();

        expect(cache.get('old')).toBeUndefined();
        expect(mockRemove).toHaveBeenCalledWith('old');
    });

    it('rehydratesRecordingWithoutSwitchingTracks', async () => {
        const cache = new SourceCache();
        const source = resolved({
            resourceId: 'p/2',
            publicUrl: 'https://example.org/p2',
            loudness: { lufs: -8.7 },
        });
        await cache.resolveWith('good', async () => ({ resolved: source }));
        const entry = JSON.parse(
            JSON.stringify(mockSetObject.mock.calls[0]?.[2]),
        );
        mockPersisted.set('good', entry);
        for (const [key, bad] of Object.entries({
            old: { format: 2 },
            missing: { sourcePlatform: '' },
            corrupt: { loudness: { peak: 'bad' } },
            link: { publicUrl: 'http://insecure.example' },
            approximate: { approximate: true },
            auth: {
                source: {
                    url: 'https://cdn/x',
                    headers: { Authorization: 'token' },
                },
            },
        }))
            mockPersisted.set(key, { ...entry, ...bad });
        const restarted = new SourceCache();
        expect(restarted.get('good')).toEqual(source);
        for (const key of mockPersisted.keys())
            if (key !== 'good') expect(restarted.get(key)).toBeUndefined();
        await cache.resolveWith('private', async () => ({
            resolved: resolved({
                source: { url: 'https://cdn/a', headers: { COOKIE: 'secret' } },
            }),
        }));
        expect(mockSetObject).toHaveBeenCalledTimes(1);
    });

    it('新格式条目照常水合', async () => {
        const cache = new SourceCache();
        await cache.resolveWith('k', async () => ({ resolved: resolved() }));
        const written = mockSetObject.mock.calls[0]?.[2];
        mockPersisted.set('k', written);

        expect(new SourceCache().get('k')).toMatchObject({
            source: { url: 'https://cdn/a.mp3' },
        });
    });
});
