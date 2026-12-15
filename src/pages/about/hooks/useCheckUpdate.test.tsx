/**
 * 「检查更新」手动入口：netMusic 尚无自有更新清单时直接打开发行页，
 * 不访问上游更新服务，也不显示虚假的「已是最新」。
 */
import axios from 'axios';
import { Linking } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';

import { AppUpdate, provideAppUpdate } from '@/core/appUpdate';
import { officialLinks } from '@/utils/officialLinks';

import { useCheckUpdate } from './useCheckUpdate';

jest.mock('axios', () => ({
    __esModule: true,
    default: { get: jest.fn() },
}));
jest.mock('@/components/overlay', () => ({ showToast: jest.fn() }));

const mockedGet = axios.get as jest.MockedFunction<typeof axios.get>;
let latest: ReturnType<typeof useCheckUpdate> | undefined;

function Probe() {
    latest = useCheckUpdate();
    return null;
}

describe('useCheckUpdate', () => {
    let renderer: ReactTestRenderer | undefined;
    const openURL = jest.spyOn(Linking, 'openURL');

    beforeEach(() => {
        mockedGet.mockReset();
        openURL.mockReset();
        openURL.mockResolvedValue(true as never);
        provideAppUpdate(new AppUpdate());
    });

    afterEach(() => {
        act(() => renderer?.unmount());
        renderer = undefined;
        latest = undefined;
    });

    it('manualCheckOpensProjectReleases：手动检查打开发行页，不发更新请求', async () => {
        act(() => {
            renderer = create(<Probe />);
        });
        await act(async () => {
            latest?.checkUpdate();
            await Promise.resolve();
            await Promise.resolve();
        });

        expect(openURL).toHaveBeenCalledWith(officialLinks.releases);
        expect(officialLinks.releases).toContain(
            'github.com/blockeet/netMusic/releases',
        );
        expect(mockedGet).not.toHaveBeenCalled();
    });
});
