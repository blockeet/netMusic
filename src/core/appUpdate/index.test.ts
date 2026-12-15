/**
 * 更新入口单测：netMusic 尚无自有清单时，启动与手动检查都不访问上游更新服务；
 * 手动检查返回打开发行页，反馈与发行链接归属 blockeet/netMusic。
 */
import axios from 'axios';

import { officialLinks, upstreamLinks } from '@/utils/officialLinks';

import { AppUpdate, changeLogFor } from '.';

jest.mock('axios', () => ({
    __esModule: true,
    default: { get: jest.fn() },
}));

const mockedGet = axios.get as jest.MockedFunction<typeof axios.get>;

beforeEach(() => {
    mockedGet.mockReset();
});

describe('AppUpdate 不接入上游更新服务', () => {
    it('doesNotFetchUpstreamUpdates：启动检查与手动检查都不发请求，手动检查返回打开发行页', async () => {
        const update = new AppUpdate();

        // 模拟启动时的自动检查
        await expect(update.checkIfDue()).resolves.toBeUndefined();
        // 模拟「关于 → 检查更新」
        await expect(update.check()).resolves.toEqual({ kind: 'releasePage' });

        expect(mockedGet).not.toHaveBeenCalled();
    });

    it('反馈、仓库与发行链接归本项目，不指向上游', () => {
        const own = officialLinks.repository;
        expect(own).toBe('https://github.com/blockeet/netMusic');
        expect(officialLinks.issues).toBe(
            'https://github.com/blockeet/netMusic/issues',
        );
        expect(officialLinks.releases).toBe(
            'https://github.com/blockeet/netMusic/releases',
        );
        expect(officialLinks.issues).not.toContain('maotoumao');
        expect(officialLinks.releases).not.toContain('maotoumao');
        expect(upstreamLinks.repository).toBe(
            'https://github.com/maotoumao/MusicFree',
        );
        expect(upstreamLinks.commit).toContain(
            '7c3c0bf1cc0ac0011a60a90574ecf3a61d202aa2',
        );
    });
});

describe('changeLogFor', () => {
    const release = {
        version: '2.0.0',
        changeLog: ['【修复】中文'],
        changeLogEn: ['[Fixed] English'],
        downloadUrls: ['https://example.com/app.apk'],
    };

    it('简体、繁体中文界面显示中文', () => {
        expect(changeLogFor(release, 'zh-CN')).toEqual(['【修复】中文']);
        expect(changeLogFor(release, 'zh-TW')).toEqual(['【修复】中文']);
    });

    it('其他语言显示英文，没有英文时回退中文', () => {
        expect(changeLogFor(release, 'en-US')).toEqual(['[Fixed] English']);
        expect(changeLogFor({ ...release, changeLogEn: [] }, 'en-US')).toEqual([
            '【修复】中文',
        ]);
    });
});
