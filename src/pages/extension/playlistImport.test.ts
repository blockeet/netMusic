import { playlist } from '@/core/playlist';
import { pluginManager } from '@/core/plugin';
import { runUiRequest } from '@/widgets/extension/actions';

import { previewImport, readImport } from './playlistImport';

import type { MusicItem } from '@/types';

jest.mock('@/core/playlist', () => ({
    PlaylistMusicSortMode: { Manual: 'manual' },
    playlist: {
        createLocalPlaylist: jest.fn(),
        setLocalPlaylistMusicSortMode: jest.fn(),
        addMusicToLocalPlaylist: jest.fn(),
    },
}));
jest.mock('@/core/plugin', () => ({
    pluginManager: {
        ui: { requireCurrent: jest.fn() },
        getByPlatform: jest.fn(),
    },
}));
jest.mock('@/widgets/extension/actions', () => ({ runUiRequest: jest.fn() }));
jest.mock('react-native-url-polyfill', () => ({ URL: globalThis.URL }));
const token = { platform: 'ImportDemo', hash: 'hash', generation: 1 };
const [a, b, c] = ['A', 'B', 'C'].map(
    id =>
        ({
            id,
            platform: token.platform,
            title: id,
            artist: 'demo',
        } as MusicItem),
) as [MusicItem, MusicItem, MusicItem];
const url =
    'https://i2.y.qq.com/n3/other/pages/details/playlist.html?id=3806261013';
const read = runUiRequest as jest.Mock;
beforeEach(() => jest.clearAllMocks());
it('previewsReturnedTracksOnly', () => {
    const result = previewImport([a, b, c], [b, { ...a, platform: 'other' }]);
    expect(result.items).toEqual([a, b, c]);
    expect([result.received, result.existing, result.expectedAdded]).toEqual([
        3, 1, 2,
    ]);
    expect(previewImport(result.items, [a, b]).expectedAdded).toBe(1);
    expect(previewImport([a, a, { ...c, id: '' }, c], []).expectedAdded).toBe(
        2,
    );
});
it('cancelDoesNotWrite', async () => {
    read.mockResolvedValueOnce([a, b, c]);
    const result = await readImport(token, 'import', url);
    expect(result).toEqual([a, b, c]);
    expect(read).toHaveBeenCalledTimes(1);
    expect(read).toHaveBeenCalledWith(token, 'import', {
        method: 'importPlaylist',
        url,
    });
    expect(pluginManager.getByPlatform).not.toHaveBeenCalled();
    expect(playlist.createLocalPlaylist).not.toHaveBeenCalled();
    expect(playlist.addMusicToLocalPlaylist).not.toHaveBeenCalled();
});
it('distinguishesInvalidFailedAndEmpty', async () => {
    await expect(readImport(token, 'import', 'not a url')).rejects.toThrow(
        'Invalid link',
    );
    expect(read).not.toHaveBeenCalled();
    read.mockResolvedValueOnce(null).mockResolvedValueOnce([]);
    await expect(readImport(token, 'import', url)).rejects.toThrow(
        'Playlist read failed',
    );
    await expect(readImport(token, 'import', url)).resolves.toEqual([]);
});
