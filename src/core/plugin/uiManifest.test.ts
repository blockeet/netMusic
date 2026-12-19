import { exampleUi } from './__fixtures__/extension';
import { parseUiManifest, UI_LIMITS } from './uiManifest';

import type { PluginMethodName } from './types';

const methods = new Set<PluginMethodName>(['importPlaylist', 'getMediaSource']);
const parse = (ui: unknown) => parseUiManifest(ui, methods);
it('rejects nested accessors without reading them', () => {
    const getter = jest.fn(() => 1);
    const version = Object.defineProperty({ ...exampleUi }, 'version', {
        get: getter,
    });
    const pages = Object.defineProperty([...exampleUi.pages], '0', {
        get: getter,
    });
    expect(parse(version).kind).toBe('invalid');
    expect(parse({ ...exampleUi, pages }).kind).toBe('invalid');
    expect(getter).not.toHaveBeenCalled();
});
it('requires both search input and results on the same page', () => {
    for (const section of [
        { type: 'search', method: 'search' },
        { type: 'mediaList' },
    ]) {
        expect(
            parseUiManifest(
                {
                    ...exampleUi,
                    entries: [],
                    requires: ['search'],
                    pages: [
                        { id: 'search', title: 'Search', sections: [section] },
                    ],
                },
                new Set(['search']),
            ).kind,
        ).toBe('invalid');
    }
});
const [entry] = exampleUi.entries;
const [page] = exampleUi.pages;

it('acceptsImportPage', () => {
    expect(parse(undefined)).toEqual({ kind: 'absent' });
    expect(parse(exampleUi)).toEqual({ kind: 'valid', manifest: exampleUi });
    expect(parseUiManifest(exampleUi, new Set())).toMatchObject({
        kind: 'invalid',
    });
});
it('keepsSourceOnInvalidUi', () => {
    for (const ui of [
        null,
        { ...exampleUi, version: 2 },
        { ...exampleUi, entries: [entry, entry] },
        { ...exampleUi, pages: [page, page] },
        { ...exampleUi, pages: [] },
        { ...exampleUi, requires: [] },
        { ...exampleUi, entries: [{ ...entry, slot: 'wrong' }] },
        {
            ...exampleUi,
            entries: [
                { ...entry, action: { type: 'openPage', page: 'missing' } },
            ],
        },
        {
            ...exampleUi,
            pages: [{ ...page, sections: [{ type: 'callback' }] }],
        },
        {
            ...exampleUi,
            pages: [
                {
                    ...page,
                    sections: [{ type: 'text', text: 'ok', run: () => 0 }],
                },
            ],
        },
        { ...exampleUi, requires: ['getMediaSource'] },
        {
            ...exampleUi,
            entries: [
                {
                    ...entry,
                    action: {
                        type: 'openPublicUrl',
                        url: 'https://example.com',
                    },
                },
            ],
        },
    ])
        expect(parse(ui)).toMatchObject({
            kind: 'invalid',
            reason: expect.any(String),
        });
    expect(methods.has('getMediaSource')).toBe(true);
});
it('checks text, id, title and collection limits at both sides of the boundary', () => {
    for (const extra of [0, 1]) {
        const want = extra ? 'invalid' : 'valid';
        const range = (n: number) =>
            Array.from({ length: n + extra }, (_, i) => String(i));
        const cases = [
            { entries: range(UI_LIMITS.entries).map(id => ({ ...entry, id })) },
            {
                pages: range(UI_LIMITS.pages).map((id, i) => ({
                    ...page,
                    id: i ? id : 'import',
                })),
            },
            {
                pages: [
                    {
                        ...page,
                        sections: range(UI_LIMITS.sections).map(text => ({
                            type: 'text',
                            text,
                        })),
                    },
                ],
            },
            {
                pages: [
                    {
                        ...page,
                        sections: [
                            {
                                type: 'text',
                                text: 'a'.repeat(UI_LIMITS.text + extra),
                            },
                        ],
                    },
                ],
            },
            {
                entries: [
                    { ...entry, title: 'a'.repeat(UI_LIMITS.title + extra) },
                ],
            },
            { entries: [{ ...entry, id: 'a'.repeat(UI_LIMITS.id + extra) }] },
        ];
        for (const values of cases)
            expect(parse({ ...exampleUi, ...values }).kind).toBe(want);
    }
});
