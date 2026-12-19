import {
    CommonActions,
    useRoute,
    useNavigation,
    type RouteProp,
} from '@react-navigation/native';
import { Component, useEffect, useRef, useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { AppBar } from '@/components/layout/AppBar';
import { Screen } from '@/components/layout/Screen';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { PanelRow } from '@/components/ui/PanelRow';
import { Text } from '@/components/ui/Text';
import { pluginManager, type Activation, type UiPage } from '@/core/plugin';
import { space } from '@/design';
import { useBackAction } from '@/hooks/useBackAction';
import { useT } from '@/i18n';
import { mediaKey } from '@/utils/media';
import { runUiRequest } from '@/widgets/extension/actions';
import { useUiRegistry } from '@/widgets/extension/ExtensionSection';
import { MusicBar } from '@/widgets/MusicBar';
import { MusicRow } from '@/widgets/MusicRow';

import { PlaylistImportSection } from './PlaylistImportSection';

import type { ArtistItem, MusicItem } from '@/types';

export type ExtensionParams = { platform: string; pageId: string };
type Page = UiPage & { token: Activation };

class PageBoundary extends Component<{
    platform: string;
    children: ReactNode;
    fallback: ReactNode;
}> {
    override state = { failed: false };
    static getDerivedStateFromError() {
        return { failed: true };
    }
    override componentDidCatch(error: Error) {
        console.warn(
            '[plugin]',
            this.props.platform,
            'page',
            'render',
            error instanceof TypeError ? 'type' : 'failed',
        );
    }
    override render() {
        return this.state.failed ? this.props.fallback : this.props.children;
    }
}

export default function ExtensionScreen() {
    const route =
        useRoute<
            RouteProp<{ ExtensionPage: ExtensionParams }, 'ExtensionPage'>
        >();
    const { platform, pageId } = route.params;
    const navigation = useNavigation();
    const back = useBackAction();
    const t = useT();
    const registry = useUiRegistry();
    const page = registry.getPage(platform, pageId);
    const initial = useRef(page?.token);
    const valid = !!page && page.token === initial.current;
    useEffect(() => {
        const stack = navigation.getState();
        if (!valid && stack)
            navigation.dispatch({
                ...CommonActions.goBack(),
                source: route.key,
                target: stack.key,
            });
    }, [valid, route.key, navigation]);
    if (!valid) return null;
    return (
        <Screen edges={[]}>
            <AppBar
                title={platform + ' · ' + page.title}
                leading={back}
                contentWidth="list"
            />
            <PageBoundary
                platform={platform}
                fallback={<Text color="danger">{t('extension.failed')}</Text>}
            >
                <PageContent page={page} />
            </PageBoundary>
            <MusicBar />
        </Screen>
    );
}

function PageContent({ page }: { page: Page }) {
    const { token, sections, id } = page;
    const t = useT();
    const [query, setQuery] = useState('');
    const [tracks, setTracks] = useState<MusicItem[]>([]);
    const [artists, setArtists] = useState<ArtistItem[]>([]);
    const [status, setStatus] = useState<'idle' | 'busy' | 'empty' | 'error'>(
        'idle',
    );
    const types = pluginManager.getByPlatform(
        token.platform,
    )?.supportedSearchTypes;
    const tracksSection = sections.some(s => s.type === 'mediaList');
    const hasArtists =
        sections.some(s => s.type === 'artistList') &&
        (!types || types.includes('artist'));
    const hasTracks = tracksSection && (!types || types.includes('music'));
    const busy = status === 'busy';
    async function search(artist?: ArtistItem) {
        setStatus('busy');
        const term = query.trim();
        try {
            if (!artist && !hasArtists && !hasTracks)
                throw new Error('No supported search type');
            const songs = artist
                ? await runUiRequest(token, id, {
                      method: 'getArtistWorks',
                      artist,
                  })
                : hasTracks
                ? await runUiRequest(token, id, {
                      method: 'search',
                      query: term,
                      type: 'music',
                  })
                : [];
            const people =
                !artist && hasArtists
                    ? await runUiRequest(token, id, {
                          method: 'search',
                          query: term,
                          type: 'artist',
                      })
                    : [];
            if (!pluginManager.ui.isCurrent(token)) return;
            setTracks(songs);
            setArtists(people);
            setStatus(songs.length + people.length ? 'idle' : 'empty');
        } catch (error) {
            if (!pluginManager.ui.isCurrent(token)) return;
            console.warn(
                '[plugin]',
                token.platform,
                artist ? 'getArtistWorks' : 'search',
                'read',
                error instanceof TypeError ? 'type' : 'failed',
            );
            setStatus('error');
        }
    }
    const music = tracks.map((item, i) => (
        <MusicRow key={mediaKey(item)} item={item} position={i + 1} />
    ));
    return (
        <ScrollView
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
        >
            {sections.map((section, i) => {
                switch (section.type) {
                    case 'text':
                        return (
                            <Text key={i} selectable>
                                {section.text}
                            </Text>
                        );
                    case 'search':
                        return (
                            <View key={i} style={styles.search}>
                                <Input
                                    value={query}
                                    onChangeText={setQuery}
                                    placeholder={t('extension.search')}
                                    accessibilityLabel={t('extension.search')}
                                />
                                <Button
                                    loading={busy}
                                    disabled={busy || !query.trim()}
                                    onPress={() => search()}
                                >
                                    {t('extension.search')}
                                </Button>
                                {status === 'empty' ? (
                                    <Text>{t('extension.empty')}</Text>
                                ) : null}
                                {status === 'error' ? (
                                    <Text color="danger">
                                        {t('extension.failed')}
                                    </Text>
                                ) : null}
                            </View>
                        );
                    case 'artistList':
                        return (
                            <View key={i}>
                                {artists.map(a => (
                                    <PanelRow
                                        key={mediaKey(a)}
                                        label={a.name}
                                        disabled={busy}
                                        onPress={() => search(a)}
                                    />
                                ))}
                                {!tracksSection ? music : null}
                            </View>
                        );
                    case 'mediaList':
                        return <View key={i}>{music}</View>;
                    case 'playlistImport':
                        return (
                            <PlaylistImportSection
                                key={i}
                                token={token}
                                pageId={id}
                            />
                        );
                }
            })}
        </ScrollView>
    );
}
const styles = StyleSheet.create({
    content: {
        gap: space.md,
        padding: space.lg,
        width: '100%',
        maxWidth: 760,
        alignSelf: 'center',
    },
    search: { gap: space.sm },
});
