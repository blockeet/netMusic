export const UI_LIMITS = {
    id: 64,
    title: 80,
    text: 2000,
    entries: 16,
    pages: 16,
    sections: 20,
} as const;
export type UiSlot = 'home.shortcuts' | 'player.actions' | 'settings.sections';
export type UiAction =
    | { type: 'openPage'; page: string }
    | { type: 'openVariables' }
    | { type: 'openPublicUrl' };
export interface UiEntry {
    slot: UiSlot;
    id: string;
    title: string;
    action: UiAction;
}
export type UiSection =
    | { type: 'text'; text: string }
    | { type: 'search'; method: 'search' }
    | { type: 'mediaList' }
    | { type: 'artistList'; method: 'getArtistWorks' }
    | { type: 'playlistImport'; method: 'importPlaylist' };
export interface UiPage {
    id: string;
    title: string;
    sections: UiSection[];
}
export interface UiManifestV1 {
    version: 1;
    requires: (typeof allowed)[number][];
    entries: UiEntry[];
    pages: UiPage[];
}
export type UiParseResult =
    | { kind: 'absent' }
    | { kind: 'valid'; manifest: UiManifestV1 }
    | { kind: 'invalid'; reason: string };

class InvalidUi extends Error {}
function invalid(field: string): never {
    throw new InvalidUi(field);
}
function fields(raw: unknown, keys: string[]): Record<string, unknown> {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw))
        invalid(keys.join('/'));
    const fields: Record<string, unknown> = {};
    for (const key of Reflect.ownKeys(raw)) {
        const property = Object.getOwnPropertyDescriptor(raw, key);
        if (
            typeof key !== 'string' ||
            !keys.includes(key) ||
            !property ||
            !('value' in property)
        )
            invalid(keys.join('/'));
        fields[key] = property.value;
    }
    return fields;
}
function list(raw: unknown, max: number, name: string): unknown[] {
    if (!Array.isArray(raw) || raw.length > max) invalid(name);
    return Array.from({ length: raw.length }, (_, index) => {
        const property = Object.getOwnPropertyDescriptor(raw, String(index));
        if (!property || !('value' in property)) invalid(name);
        return property.value;
    });
}
function label(value: unknown, kind: 'id' | 'text' | 'title'): string {
    if (
        typeof value !== 'string' ||
        !value.trim() ||
        value.length > UI_LIMITS[kind]
    )
        invalid(kind);
    return value.trim();
}
function unique(ids: string[], name: string) {
    if (new Set(ids).size !== ids.length) invalid(name);
}
const allowed = ['search', 'getArtistWorks', 'importPlaylist'] as const;
export function parseUiManifest(
    raw: unknown,
    methods: ReadonlySet<string>,
): UiParseResult {
    if (raw === undefined) return { kind: 'absent' };
    try {
        const data = fields(raw, ['version', 'requires', 'entries', 'pages']);
        if (data.version !== 1) invalid('version');
        const requires = list(data.requires, allowed.length, 'requires').map(
            name => {
                const method = allowed.find(m => m === name);
                if (!method || !methods.has(method)) invalid('requires');
                return method;
            },
        );
        unique(requires, 'requires');
        function section(rawSection: unknown): UiSection {
            const s = fields(rawSection, ['type', 'text', 'method']);
            if (s.type === 'text' && s.method === undefined)
                return { type: 'text', text: label(s.text, 'text') };
            if (s.text !== undefined) invalid('sections.text');
            if (
                s.type === 'mediaList' &&
                s.method === undefined &&
                requires.includes('search')
            )
                return { type: 'mediaList' };
            if (
                s.type === 'search' &&
                s.method === 'search' &&
                requires.includes('search')
            )
                return { type: s.type, method: s.method };
            if (
                s.type === 'artistList' &&
                s.method === 'getArtistWorks' &&
                requires.includes('search') &&
                requires.includes('getArtistWorks')
            )
                return { type: s.type, method: s.method };
            if (
                s.type === 'playlistImport' &&
                s.method === 'importPlaylist' &&
                requires.includes('importPlaylist')
            )
                return { type: s.type, method: s.method };
            return invalid('sections.method');
        }
        const pages = list(data.pages, UI_LIMITS.pages, 'pages').map(
            rawPage => {
                const p = fields(rawPage, ['id', 'title', 'sections']);
                const sections = list(
                    p.sections,
                    UI_LIMITS.sections,
                    'sections',
                ).map(section);
                if (!sections.length) invalid('sections');
                const input = sections.some(s => s.type === 'search');
                const output = sections.some(
                    s => s.type === 'mediaList' || s.type === 'artistList',
                );
                if (input !== output) invalid('sections.search');
                return {
                    id: label(p.id, 'id'),
                    title: label(p.title, 'title'),
                    sections,
                };
            },
        );
        unique(
            pages.map(p => p.id),
            'pages.id',
        );
        const entries = list(data.entries, UI_LIMITS.entries, 'entries').map(
            (rawEntry): UiEntry => {
                const e = fields(rawEntry, ['id', 'title', 'slot', 'action']);
                const slot = e.slot;
                if (
                    slot !== 'home.shortcuts' &&
                    slot !== 'player.actions' &&
                    slot !== 'settings.sections'
                )
                    invalid('slot');
                const a = fields(e.action, ['type', 'page']);
                let action: UiAction;
                if (a.type === 'openPage') {
                    const page = label(a.page, 'id');
                    if (!pages.some(p => p.id === page)) invalid('action.page');
                    action = { type: a.type, page };
                } else if (
                    a.type === 'openVariables' &&
                    slot === 'settings.sections' &&
                    a.page === undefined
                )
                    action = { type: a.type };
                else if (
                    a.type === 'openPublicUrl' &&
                    slot === 'player.actions' &&
                    a.page === undefined
                )
                    action = { type: a.type };
                else return invalid('action');
                return {
                    id: label(e.id, 'id'),
                    title: label(e.title, 'title'),
                    slot,
                    action,
                };
            },
        );
        unique(
            entries.map(e => e.id),
            'entries.id',
        );
        return {
            kind: 'valid',
            manifest: { version: 1, requires, entries, pages },
        };
    } catch (error) {
        return {
            kind: 'invalid',
            reason: error instanceof InvalidUi ? error.message : 'ui',
        };
    }
}

/** 插件可以导出 getter。安装时只读取静态数据属性，不触发页面声明的 getter。 */
export function installedUi(
    definition: object,
    methods: string[],
): Exclude<UiParseResult, { kind: 'absent' }> | undefined {
    try {
        const options = Object.getOwnPropertyDescriptor(definition, 'netMusic');
        if (!options) return undefined;
        if (!('value' in options)) invalid('netMusic');
        const descriptor =
            options.value &&
            Object.getOwnPropertyDescriptor(options.value, 'ui');
        if (!descriptor) return undefined;
        if (!('value' in descriptor)) invalid('ui');
        const ui = parseUiManifest(descriptor.value, new Set(methods));
        return ui.kind === 'absent' ? undefined : ui;
    } catch (error) {
        return {
            kind: 'invalid',
            reason: error instanceof InvalidUi ? error.message : 'ui',
        };
    }
}
