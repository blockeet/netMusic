import { isFiniteNumber, isRecord } from './guards';
import { normalizeHttpUrl, publicTarget } from './url';

import type { Loudness, MediaSource } from '@/types';

const fields = [
    'lufs',
    'truePeakDb',
    'gainDb',
    'referenceLufs',
    'peak',
] as const;

export function normalizeLoudness(raw: unknown): Loudness | undefined {
    if (!isRecord(raw)) return undefined;
    const values: Loudness = {};
    for (const key of fields) {
        const value = raw[key];
        if (isFiniteNumber(value)) values[key] = value;
    }
    return Object.keys(values).length ? values : undefined;
}

export function validResourceId(id: unknown): id is string {
    return (
        typeof id === 'string' &&
        id.trim().length > 0 &&
        !/^https?:/i.test(id.trim())
    );
}

export function publicRecordingUrl(raw: unknown, stream: string) {
    const url = publicTarget(raw);
    if (!url || url.href === normalizeHttpUrl(stream)) return undefined;
    return url.href;
}

/** 插件取流和曲目内嵌音源共用。只复制协议字段，避免把插件对象交给播放器。 */
export function normalizeMediaSource(ms: MediaSource): MediaSource {
    const { netMusic, loudness, ...rest } = ms;
    const source: MediaSource = rest;
    const resourceId = netMusic?.resourceId;
    const publicUrl = publicRecordingUrl(netMusic?.publicUrl, ms.url ?? '');
    const measurement = normalizeLoudness(loudness);
    if (measurement) source.loudness = measurement;
    if (validResourceId(resourceId) || publicUrl) {
        source.netMusic = {
            resourceId: validResourceId(resourceId) ? resourceId : undefined,
            publicUrl,
        };
    }
    return source;
}
