import type { MediaSource } from '@/types';

export function recording(overrides: Partial<MediaSource> = {}): MediaSource {
    return {
        url: 'https://cdn.example/audio.m4s?deadline=123',
        quality: 'standard',
        maxAge: 600,
        netMusic: {
            resourceId: 'bilibili/BV1e2kZzLEYB/44276583563',
            publicUrl: 'https://www.bilibili.com/video/BV1e2kZzLEYB/?p=2',
        },
        loudness: { lufs: -8.7, truePeakDb: 1.9 },
        ...overrides,
    };
}
