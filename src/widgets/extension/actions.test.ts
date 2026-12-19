import { pluginManager, type Activation, type UiAction } from '@/core/plugin';

import { dispatchUiAction, publicTarget, runUiRequest } from './actions';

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
