import { exampleUi } from './__fixtures__/extension';
import { parseUiManifest } from './uiManifest';
import { UiRegistry } from './uiRegistry';

import type { Plugin } from './types';
function plugin(platform: string, hash = 'one'): Plugin {
    return {
        platform,
        hash,
        state: 'pending',
        load: jest.fn(),
        ui: parseUiManifest(exampleUi, new Set(['importPlaylist'])),
    } as unknown as Plugin;
}
it('doesNotCompileOnColdStart', () => {
    const r = new UiRegistry(),
        a = plugin('a'),
        b = plugin('b');
    r.replace([a, b]);
    expect(r.entriesFor('home.shortcuts').map(e => e.token.platform)).toEqual([
        'a',
        'b',
    ]);
    expect(r.getPage('a', 'import')?.title).toBe('导入示例');
    expect(r.getPage('b', 'import')?.token.platform).toBe('b');
    expect(a.load).not.toHaveBeenCalled();
});
it('dropsStaleActivation', () => {
    const r = new UiRegistry(),
        a = plugin('a');
    r.replace([a]);
    const prev = r.getPage('a', 'import')!;
    const notify = jest.fn();
    const off = r.subscribe(notify);
    r.replace([]);
    off();
    r.replace([a]);
    expect(r.isCurrent(prev.token)).toBe(false);
    expect(r.getPage('a', 'import')!.token.generation).toBeGreaterThan(
        prev.token.generation,
    );
    expect(notify).toHaveBeenCalledTimes(1);
});
it('swapsOnlyInstalledVersions', () => {
    const r = new UiRegistry();
    const a = plugin('a'),
        b = plugin('b');
    r.replace([a, b]);
    const token = r.entriesFor('home.shortcuts')[0]!.token;
    r.replace([b, a]);
    expect(r.isCurrent(token)).toBe(true);
    expect(r.entriesFor('home.shortcuts')[0]!.token.platform).toBe('b');
    r.replace([plugin('a', 'new')]);
    expect(r.isCurrent(token)).toBe(false);
    r.replace([{ ...a, ui: { kind: 'invalid', reason: 'version' } }]);
    expect(r.getPage('a', 'import')).toBeUndefined();
});
