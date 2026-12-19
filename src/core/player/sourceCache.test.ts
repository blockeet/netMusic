/**
 * 音源缓存的落盘边界：不精确的解析结果（音质回退 / 相似歌）只进内存、不持久化
 */
import { SourceCache } from './sourceCache';

import type { ResolvedSource } from './sourceCache';

const mockSetObject = jest.fn();
const mockRemove = jest.fn();
/** 模拟 MMKV 里已落盘的条目 */
const mockPersisted = new Map<string, unknown>();

jest.mock('@/infra/storage', () => ({
    getOrCreateMMKV: () => ({
        getAllKeys: () => [...mockPersisted.keys()],
        remove: (key: string) => mockRemove(key),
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
