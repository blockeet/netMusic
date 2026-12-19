import { pluginManager, type Activation, type UiAction } from '@/core/plugin';
import { withTimeout } from '@/infra/timer';
import { publicTarget } from '@/utils/url';

import type { CurrentSourceInfo } from '@/core/player';
import type { MusicItem, ArtistItem } from '@/types';

interface ActionHost {
    openPage(platform: string, page: string): void;
    editVariables(platform: string): Promise<void>;
    confirm(host: string): Promise<boolean>;
    openUrl(url: string): Promise<void>;
    // M2 由当前播放槽提供。页面声明本身无权传入地址。
    publicLink?(): { url: string; track: string } | undefined;
}
export { publicTarget };

export function activePublicLink(
    platform: string,
    ownerPlatform: string | undefined,
    source: CurrentSourceInfo | null,
    expectedSlot: number | undefined,
) {
    if (
        !ownerPlatform ||
        !source?.publicUrl ||
        source.slotId !== expectedSlot ||
        (platform !== ownerPlatform && platform !== source.sourcePlatform)
    )
        return undefined;
    return { url: source.publicUrl, track: String(source.slotId) };
}

function owner(token: Activation) {
    const { plugin, manifest } = pluginManager.ui.requireCurrent(token);
    const live = pluginManager.getByPlatform(token.platform);
    if (
        !live ||
        live !== plugin ||
        (live.state === 'error' && live.errorReason !== 'sourceUnavailable')
    )
        throw new Error('Inactive extension');
    return { live, manifest };
}

export async function dispatchUiAction(
    token: Activation,
    action: UiAction,
    host: ActionHost,
) {
    const { live, manifest } = owner(token);
    if (!manifest.entries.some(e => e.action === action))
        throw new Error('Undeclared action');
    if (action.type === 'openPage') {
        if (!manifest.pages.some(p => p.id === action.page))
            throw new Error('Unregistered page');
        host.openPage(token.platform, action.page);
    } else if (action.type === 'openVariables') {
        if (!live.userVariables?.length) throw new Error('Missing variables');
        await host.editVariables(token.platform);
    } else {
        const link = host.publicLink?.();
        const url = publicTarget(link?.url);
        if (!link || !url) throw new Error('Missing public URL');
        if (!(await host.confirm(url.host))) return;
        owner(token);
        const current = host.publicLink?.();
        if (current?.track === link.track && current.url === link.url)
            await host.openUrl(url.href);
    }
}

type ImportRequest = { method: 'importPlaylist'; url: string };
type ArtistRequest = { method: 'search'; query: string; type: 'artist' };
type MusicRequest =
    | { method: 'search'; query: string; type: 'music' }
    | { method: 'getArtistWorks'; artist: ArtistItem };

export function runUiRequest(
    token: Activation,
    pageId: string,
    request: ImportRequest,
): Promise<MusicItem[] | null>;
export function runUiRequest(
    token: Activation,
    pageId: string,
    request: ArtistRequest,
): Promise<ArtistItem[]>;
export function runUiRequest(
    token: Activation,
    pageId: string,
    request: MusicRequest,
): Promise<MusicItem[]>;
export async function runUiRequest(
    token: Activation,
    pageId: string,
    request: ImportRequest | ArtistRequest | MusicRequest,
) {
    const { live, manifest } = owner(token);
    const { method } = request;
    const page = manifest.pages.find(p => p.id === pageId);
    if (
        !manifest.requires.includes(method) ||
        !live.supportedMethods.has(method) ||
        !page?.sections.some(s => 'method' in s && s.method === method)
    )
        throw new Error('Undeclared method');
    const { methods } = live;
    const execute = async () => {
        await live.load();
        owner(token);
        switch (request.method) {
            case 'importPlaylist':
                return methods.importPlaylist(request.url);
            case 'getArtistWorks':
                if (request.artist.platform !== token.platform)
                    throw new Error('Foreign artist');
                return (
                    await methods.getArtistWorks(request.artist, 1, 'music')
                ).data;
            case 'search':
                if (
                    live.supportedSearchTypes &&
                    !live.supportedSearchTypes.includes(request.type)
                )
                    throw new Error('Unsupported search type');
                if (request.type === 'artist')
                    return (await methods.search(request.query, 1, 'artist'))
                        .data;
                return (await methods.search(request.query, 1, 'music')).data;
        }
    };
    const result = await withTimeout(execute(), 30000);
    owner(token);
    return result;
}
