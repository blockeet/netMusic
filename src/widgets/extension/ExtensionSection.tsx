import { useNavigation } from '@react-navigation/native';
import { useQueryClient } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import { Linking } from 'react-native';

import { showToast } from '@/components/overlay';
import { PanelRow } from '@/components/ui/PanelRow';
import { Section } from '@/components/ui/Section';
import { player, useCurrentSourceInfo } from '@/core/player';
import {
    pluginManager,
    pluginQueryKey,
    type UiSlot,
    type Activation,
} from '@/core/plugin';
import { useT } from '@/i18n';
import { showConfirmDialog } from '@/widgets/overlays/ConfirmDialog';
import { showPluginVariablesPanel } from '@/widgets/overlays/PluginVariablesPanel';

import { dispatchUiAction, activePublicLink } from './actions';

export function useUiRegistry() {
    const registry = pluginManager.ui;
    useSyncExternalStore(registry.subscribe, registry.snapshot);
    return registry;
}

export function useEditVariables() {
    const client = useQueryClient();
    const t = useT();
    return async (platform: string, token?: Activation) => {
        const plugin = pluginManager.getByPlatform(platform);
        if (!plugin?.userVariables?.length) return;
        const values = await showPluginVariablesPanel({
            platform,
            variables: plugin.userVariables,
            currentValues: pluginManager.getUserVariables(platform),
        });
        if (
            !values ||
            pluginManager.getByPlatform(platform) !== plugin ||
            (token && !pluginManager.ui.isCurrent(token))
        )
            return;
        try {
            pluginManager.setUserVariables(platform, values);
            const queryKey = pluginQueryKey(platform);
            client.removeQueries({ queryKey, type: 'inactive' });
            await client.resetQueries({ queryKey, type: 'active' });
        } catch (error) {
            console.warn(
                '[plugin]',
                platform,
                'variables',
                'save',
                error instanceof TypeError ? 'type' : 'failed',
            );
            showToast(t('extension.failed'), { type: 'error' });
        }
    };
}

export function useExtensionEntries(
    slot: UiSlot,
    track?: { platform: string; id: unknown } | null,
) {
    const registry = useUiRegistry();
    const source = useCurrentSourceInfo();
    const navigation = useNavigation();
    const edit = useEditVariables();
    const t = useT();
    return registry
        .entriesFor(slot)
        .filter(({ action, token }) => {
            if (action.type === 'openPublicUrl')
                return !!activePublicLink(
                    token.platform,
                    track?.platform,
                    source,
                    source?.slotId,
                );
            if (
                slot === 'player.actions' &&
                track?.platform !== token.platform &&
                source?.sourcePlatform !== token.platform
            )
                return false;
            return (
                action.type !== 'openVariables' ||
                !!pluginManager.getByPlatform(token.platform)?.userVariables
                    ?.length
            );
        })
        .map(({ token, action, id, title }, index) => ({
            key: JSON.stringify([token.platform, id]),
            label: token.platform + ' · ' + title,
            separatorBefore: index === 0,
            onPress: () => {
                if (slot === 'player.actions') {
                    const live = player.getCurrentMusic();
                    if (
                        !live ||
                        live.id !== track?.id ||
                        live.platform !== track?.platform ||
                        player.getCurrentSourceInfo()?.slotId !== source?.slotId
                    )
                        return;
                }
                void dispatchUiAction(token, action, {
                    publicLink: () =>
                        activePublicLink(
                            token.platform,
                            player.getCurrentMusic()?.platform,
                            player.getCurrentSourceInfo(),
                            source?.slotId,
                        ),
                    openPage: (platform, pageId) =>
                        navigation.navigate('ExtensionPage', {
                            platform,
                            pageId,
                        }),
                    editVariables: platform => edit(platform, token),
                    confirm: async domain =>
                        !!(await showConfirmDialog({
                            title: t('extension.visit'),
                            message: domain,
                        })),
                    openUrl: async url => {
                        await Linking.openURL(url);
                    },
                }).catch(error => {
                    console.warn(
                        '[plugin]',
                        token.platform,
                        action.type,
                        'dispatch',
                        error instanceof TypeError ? 'type' : 'rejected',
                    );
                    showToast(t('extension.failed'), { type: 'error' });
                });
            },
        }));
}
export function ExtensionSection({ slot }: { slot: UiSlot }) {
    const t = useT();
    const entries = useExtensionEntries(slot);
    if (!entries.length) return null;
    return (
        <Section title={t('extension.enabled')}>
            {entries.map(({ key, label, onPress }) => (
                <PanelRow key={key} label={label} onPress={onPress} />
            ))}
        </Section>
    );
}
