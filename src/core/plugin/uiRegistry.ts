import type { UiManifestV1, UiSlot, UiParseResult } from './uiManifest';

export interface Activation {
    readonly platform: string;
    readonly hash: string;
    readonly generation: number;
}
interface PageOwner {
    platform: string;
    hash: string;
    state: string;
    errorReason?: string;
    ui?: UiParseResult;
}
interface Registration {
    token: Activation;
    plugin: PageOwner;
    manifest: UiManifestV1;
}

export class UiRegistry {
    #active = new Map<string, Registration>();
    #listeners = new Set<() => void>();
    #generation = 0;
    #revision = 0;

    subscribe = (listener: () => void) => {
        this.#listeners.add(listener);
        return () => {
            this.#listeners.delete(listener);
        };
    };
    snapshot = () => this.#revision;

    replace(enabled: readonly PageOwner[]) {
        const next = new Map<string, Registration>();
        for (const plugin of enabled) {
            if (
                (plugin.state === 'error' &&
                    plugin.errorReason !== 'sourceUnavailable') ||
                plugin.ui?.kind !== 'valid'
            )
                continue;
            const { platform, hash } = plugin;
            const old = this.#active.get(platform);
            next.set(
                platform,
                old?.plugin === plugin
                    ? old
                    : {
                          plugin,
                          manifest: plugin.ui.manifest,
                          token: {
                              platform,
                              hash,
                              generation: ++this.#generation,
                          },
                      },
            );
        }
        this.#active = next;
        this.#revision++;
        for (const listener of this.#listeners) listener();
    }

    entriesFor(slot: UiSlot) {
        return Array.from(this.#active.values()).flatMap(
            ({ token, manifest }) =>
                manifest.entries
                    .filter(e => e.slot === slot)
                    .map(entry => ({ ...entry, token })),
        );
    }

    getPage(platform: string, pageId: string) {
        const current = this.#active.get(platform);
        const page = current?.manifest.pages.find(p => p.id === pageId);
        return current && page ? { ...page, token: current.token } : undefined;
    }

    isCurrent(token: Activation) {
        return this.#active.get(token.platform)?.token === token;
    }

    requireCurrent(token: Activation) {
        const current = this.#active.get(token.platform);
        if (!current || current.token !== token)
            throw new Error('Inactive extension');
        return current;
    }
}
