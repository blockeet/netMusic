import { coerceMusicItem, mediaKey } from '@/utils/media';
import { normalizeHttpUrl } from '@/utils/url';
import { runUiRequest } from '@/widgets/extension/actions';

import type { Activation } from '@/core/plugin';
import type { MusicItem } from '@/types';

export interface ImportPreview {
    items: MusicItem[];
    received: number;
    existing: number;
    expectedAdded: number;
}
export class InvalidLink extends Error {}

export async function readImport(
    token: Activation,
    pageId: string,
    raw: string,
) {
    const url = normalizeHttpUrl(raw);
    if (!url) throw new InvalidLink('Invalid link');
    const items = await runUiRequest(token, pageId, {
        method: 'importPlaylist',
        url,
    });
    if (!Array.isArray(items)) throw new Error('Playlist read failed');
    return items;
}

export function previewImport(
    items: readonly MusicItem[],
    existing: readonly MusicItem[],
): ImportPreview {
    const keys = new Set(existing.map(mediaKey));
    const tracks: MusicItem[] = [];
    let present = 0,
        added = 0;
    const seen = new Set<string>();
    for (const raw of items) {
        const item = coerceMusicItem(raw);
        if (!item) continue;
        tracks.push(item);
        const key = mediaKey(item);
        if (keys.has(key)) present++;
        else if (!seen.has(key)) added++;
        seen.add(key);
    }
    return {
        items: tracks,
        received: tracks.length,
        existing: present,
        expectedAdded: added,
    };
}
