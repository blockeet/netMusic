import { buildMethods } from './methods';

import type { MusicItem } from '@/types';

it.each([true, false])('neverLogsRawArgs dev=%s', async dev => {
    const previous = __DEV__;
    Object.assign(globalThis, { __DEV__: dev });
    const warn = jest
        .spyOn(console, 'warn')
        .mockImplementation(() => undefined);
    const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    const error = jest
        .spyOn(console, 'error')
        .mockImplementation(() => undefined);
    try {
        const failure = new Error('secretFailure');
        const methods = buildMethods({
            platform: 'demo',
            ensureLoaded: async () => {},
            getDefinition: () => ({
                platform: 'demo',
                version: '1',
                getLyric: async () => {
                    throw failure;
                },
            }),
        });
        await expect(
            methods.getLyric({
                url: 'https://secretUrl',
                headers: { token: 'secretHeader' },
                variable: 'secretVar',
                lyric: 'secretLyric',
            } as unknown as MusicItem),
        ).rejects.toBe(failure);
        const output = JSON.stringify([
            warn.mock.calls,
            log.mock.calls,
            error.mock.calls,
        ]);
        expect(output).not.toContain('secret');
        expect(output).toContain('getLyric');
        expect(output).toContain('demo');
    } finally {
        Object.assign(globalThis, { __DEV__: previous });
        jest.restoreAllMocks();
    }
});
