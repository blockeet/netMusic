import {
    playlist,
    PlaylistMusicSortMode,
    type AddMusicResult,
} from '@/core/playlist';
import { pluginManager, type Activation } from '@/core/plugin';
import { coerceMusicItem, mediaKey } from '@/utils/media';
import { normalizeHttpUrl } from '@/utils/url';
import { runUiRequest } from '@/widgets/extension/actions';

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

export interface ImportState {
    preview: ImportPreview;
    target?: string;
    title: string;
    createdId?: string;
    step: 'create' | 'sort' | 'add' | 'done';
    writing: boolean;
}

// 当前页面独占此对象。只在相应写入成功后推进步骤，重试不重复建单。
export async function commitImport(
    state: ImportState,
    token: Activation,
    assertPageActive?: () => void,
): Promise<AddMusicResult> {
    if (state.writing || state.step === 'done')
        throw new Error('Already submitted');
    state.writing = true;
    const beforeWrite = () => {
        pluginManager.ui.requireCurrent(token);
        assertPageActive?.();
    };
    try {
        if (state.step === 'create') {
            pluginManager.ui.requireCurrent(token);
            state.createdId = await playlist.createLocalPlaylist(
                {
                    title: state.title.trim(),
                },
                beforeWrite,
            );
            state.step = 'sort';
        }
        const id = state.target ?? state.createdId;
        if (!id) throw new Error('Missing target');
        if (state.step === 'sort') {
            pluginManager.ui.requireCurrent(token);
            await playlist.setLocalPlaylistMusicSortMode(
                id,
                PlaylistMusicSortMode.Manual,
                beforeWrite,
            );
            state.step = 'add';
        }
        pluginManager.ui.requireCurrent(token);
        const result = await playlist.addMusicToLocalPlaylist(
            id,
            state.preview.items,
            beforeWrite,
        );
        state.step = 'done';
        return result;
    } finally {
        state.writing = false;
    }
}
