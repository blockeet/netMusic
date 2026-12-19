import { playlist } from '@/core/playlist';
import { pluginManager } from '@/core/plugin';
import { runUiRequest } from '@/widgets/extension/actions';

import {
    commitImport,
    type ImportState,
    previewImport,
    readImport,
} from './playlistImport';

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

function fresh(target?: string): ImportState {
    return {
        preview: previewImport([a, b, c], []),
        title: 'Demo',
        target,
        step: target ? 'add' : 'create',
        writing: false,
    };
}
const create = jest.mocked(playlist.createLocalPlaylist);
const sort = jest.mocked(playlist.setLocalPlaylistMusicSortMode);
const add = jest.mocked(playlist.addMusicToLocalPlaylist);
const check = jest.mocked(pluginManager.ui.requireCurrent);
beforeEach(() => {
    create.mockResolvedValue('new');
    sort.mockResolvedValue(undefined);
    add.mockResolvedValue({ added: 3, duplicates: 0, invalid: 0 });
});
it('preservesSourceOrder', async () => {
    const state = fresh();
    const first = commitImport(state, token);
    await expect(commitImport(state, token)).rejects.toThrow(
        'Already submitted',
    );
    await expect(first).resolves.toMatchObject({ added: 3 });
    expect(create).toHaveBeenCalledTimes(1);
    expect(sort).toHaveBeenCalledWith('new', 'manual', expect.any(Function));
    expect(sort.mock.invocationCallOrder[0]!).toBeLessThan(
        add.mock.invocationCallOrder[0]!,
    );
    expect(add).toHaveBeenCalledWith('new', [a, b, c], expect.any(Function));
    await expect(commitImport(state, token)).rejects.toThrow(
        'Already submitted',
    );
});
it('reusesCreatedIdAfterFailure', async () => {
    const state = fresh();
    sort.mockRejectedValueOnce(new Error('sort'));
    add.mockRejectedValueOnce(new Error('add'));
    await expect(commitImport(state, token)).rejects.toThrow('sort');
    expect(state).toMatchObject({
        createdId: 'new',
        step: 'sort',
        writing: false,
    });
    expect(add).not.toHaveBeenCalled();
    await expect(commitImport(state, token)).rejects.toThrow('add');
    expect(state.step).toBe('add');
    await expect(commitImport(state, token)).resolves.toMatchObject({
        added: 3,
    });
    expect(create).toHaveBeenCalledTimes(1);
    expect(sort).toHaveBeenCalledTimes(2);
    expect(add).toHaveBeenCalledTimes(2);
});
it('usesActualAddedCount', async () => {
    const state = fresh('old');
    state.preview = previewImport([a, b, c], [b]);
    expect(state.preview.expectedAdded).toBe(2);
    add.mockResolvedValueOnce({
        added: 1,
        duplicates: 2,
        invalid: 0,
    }).mockResolvedValueOnce({ added: 0, duplicates: 3, invalid: 0 });
    await expect(commitImport(state, token)).resolves.toMatchObject({
        added: 1,
    });
    await expect(commitImport(fresh('old'), token)).resolves.toMatchObject({
        added: 0,
    });
    expect(create).not.toHaveBeenCalled();
    expect(sort).not.toHaveBeenCalled();
});
it('stopsBeforeEachWriteOnRevocation', async () => {
    check
        .mockImplementationOnce(() => ({} as never))
        .mockImplementationOnce(() => {
            throw new Error('stale');
        });
    await expect(commitImport(fresh(), token)).rejects.toThrow('stale');
    expect(create).toHaveBeenCalledTimes(1);
    expect(sort).not.toHaveBeenCalled();
    expect(add).not.toHaveBeenCalled();
});
it('canRetryCreation', async () => {
    const state = fresh();
    create.mockRejectedValueOnce(new Error('create'));
    await expect(commitImport(state, token)).rejects.toThrow('create');
    expect(state.createdId).toBeUndefined();
    await commitImport(state, token);
    expect(create).toHaveBeenCalledTimes(2);
});
