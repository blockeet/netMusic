import { pluginManager, type Activation, type UiAction } from '@/core/plugin';

import {
    activePublicLink,
    dispatchUiAction,
    publicTarget,
    runUiRequest,
} from './actions';

jest.mock('@/core/plugin', () => ({
    pluginManager: {
        ui: { requireCurrent: jest.fn() },
        getByPlatform: jest.fn(),
    },
}));
jest.mock('@/infra/timer', () => ({ withTimeout: (p: Promise<unknown>) => p }));
jest.mock('react-native-url-polyfill', () => ({ URL: globalThis.URL }));
const token: Activation = { platform: 'a', generation: 1, hash: 'h' };
const action: UiAction = { type: 'openPage', page: 'mine' };
const host = {
    openPage: jest.fn(),
    editVariables: jest.fn(),
    confirm: jest.fn(),
    openUrl: jest.fn(),
};
const owner = {
    platform: 'a',
    hash: 'h',
    state: 'ready',
    load: jest.fn(async () => undefined),
    supportedMethods: new Set(['importPlaylist']),
    methods: { importPlaylist: jest.fn() },
};
const current = jest.mocked(pluginManager.ui.requireCurrent);
beforeEach(() => {
    jest.clearAllMocks();
    current.mockReturnValue({
        token,
        plugin: owner,
        manifest: {
            version: 1,
            requires: ['importPlaylist'],
            entries: [
                { id: 'mine', slot: 'home.shortcuts', title: 'Demo', action },
            ],
            pages: [
                {
                    id: 'mine',
                    title: 'Demo',
                    sections: [
                        { type: 'playlistImport', method: 'importPlaylist' },
                    ],
                },
            ],
        },
    });
    jest.mocked(pluginManager.getByPlatform).mockReturnValue(owner as never);
});
it('rejectsForeignAction', async () => {
    await expect(
        dispatchUiAction(token, { type: 'openPage', page: 'foreign' }, host),
    ).rejects.toThrow();
    expect(host.openPage).not.toHaveBeenCalled();
    await dispatchUiAction(token, action, host);
    expect(host.openPage).toHaveBeenCalledWith('a', 'mine');
    await expect(
        runUiRequest(token, 'mine', {
            method: 'search',
            query: 'x',
            type: 'music',
        }),
    ).rejects.toThrow();
});
it('retries temporary source read failure', async () => {
    jest.mocked(pluginManager.getByPlatform).mockReturnValueOnce(
        Object.assign(owner, {
            state: 'error',
            errorReason: 'sourceUnavailable',
        }) as never,
    );
    try {
        owner.methods.importPlaylist.mockResolvedValueOnce([]);
        await expect(
            runUiRequest(token, 'mine', {
                method: 'importPlaylist',
                url: 'https://example.org',
            }),
        ).resolves.toEqual([]);
    } finally {
        Object.assign(owner, { state: 'ready', errorReason: undefined });
    }
});
it('stops before invoking the plugin if disabled during lazy load', async () => {
    owner.load.mockImplementationOnce(async () => {
        current.mockImplementation(() => {
            throw new Error('revoked');
        });
        return undefined;
    });
    await expect(
        runUiRequest(token, 'mine', {
            method: 'importPlaylist',
            url: 'https://demo.example',
        }),
    ).rejects.toThrow('revoked');
    expect(owner.methods.importPlaylist).not.toHaveBeenCalled();
});
it('hidesMissingPublicUrl', () => {
    for (const url of [
        undefined,
        '',
        '/video',
        'http://example.org',
        'https://user:pwd@example.org',
    ])
        expect(publicTarget(url)).toBeUndefined();
    expect(publicTarget('https://example.org/v')?.host).toBe('example.org');
});
it('dropsResponsesAfterUnload', async () => {
    owner.methods.importPlaylist.mockImplementationOnce(async () => {
        current.mockImplementationOnce(() => {
            throw new Error('stale');
        });
        return [];
    });
    await expect(
        runUiRequest(token, 'mine', {
            method: 'importPlaylist',
            url: 'https://test.org/',
        }),
    ).rejects.toThrow('stale');
});

it('only links a live slot for the song owner or its parser', () => {
    const source = {
        sourcePlatform: 'parser',
        slotId: 4,
        publicUrl: 'https://example.org/p2',
        quality: 'standard' as const,
        appliedDb: 0,
    };
    expect(activePublicLink('other', 'song', source, 4)).toBeUndefined();
    expect(activePublicLink('song', 'song', null, 4)).toBeUndefined();
    expect(activePublicLink('song', 'song', source, 3)).toBeUndefined();
    for (const platform of ['song', 'parser']) {
        expect(activePublicLink(platform, 'song', source, 4)).toEqual({
            url: source.publicUrl,
            track: '4',
        });
    }
});

it('requiresConfirmationAndSameTrack', async () => {
    const external: UiAction = { type: 'openPublicUrl' };
    const active = current(token);
    active.manifest.entries.push({
        id: 'source',
        slot: 'player.actions',
        action: external,
        title: 'Source',
    });
    const url = 'https://example.org/video';
    const publicLink = jest
        .fn()
        .mockReturnValueOnce({ url, track: 'a' })
        .mockReturnValue({ url, track: 'b' });
    host.confirm.mockResolvedValue(true);
    await dispatchUiAction(token, external, { ...host, publicLink });
    expect(host.confirm).toHaveBeenCalledWith('example.org');
    expect(host.openUrl).not.toHaveBeenCalled();
    await dispatchUiAction(token, external, { ...host, publicLink });
    expect(host.openUrl).toHaveBeenCalledWith(url);
});
