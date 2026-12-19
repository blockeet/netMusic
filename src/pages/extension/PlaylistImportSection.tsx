import { useEffect, useRef, useState } from 'react';
import { View, StyleSheet } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { PanelRow } from '@/components/ui/PanelRow';
import { Text } from '@/components/ui/Text';
import {
    playlist,
    useLocalPlaylists,
    LOCAL_PLAYLIST_TITLE_MAX_LENGTH,
} from '@/core/playlist';
import { pluginManager, type Activation } from '@/core/plugin';
import { space } from '@/design';
import { useT } from '@/i18n';

import {
    commitImport,
    type ImportState,
    InvalidLink,
    previewImport,
    readImport,
    type ImportPreview,
} from './playlistImport';

export function PlaylistImportSection({
    token,
    pageId,
}: {
    token: Activation;
    pageId: string;
}) {
    const t = useT();
    const targets = useLocalPlaylists();
    const [link, setLink] = useState('');
    const [title, setTitle] = useState('');
    const [preview, setPreview] = useState<ImportPreview>();
    const [target, setTarget] = useState<string>();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const request = useRef(0);
    const pending = useRef<ImportState | undefined>(undefined);
    const [added, setAdded] = useState<number>();
    const [writing, setWriting] = useState(false);
    const created = !!pending.current?.createdId;
    useEffect(
        () => () => {
            request.current++;
        },
        [],
    );
    const current = (seq: number) =>
        request.current === seq && pluginManager.ui.isCurrent(token);

    function cancel() {
        pending.current = undefined;
        setAdded(undefined);
        request.current++;
        setPreview(undefined);
        setTarget(undefined);
        setError('');
        setBusy(false);
    }
    async function load(id?: string) {
        const seq = ++request.current;
        pending.current = undefined;
        setBusy(true);
        setError('');
        try {
            const items =
                preview?.items ?? (await readImport(token, pageId, link));
            if (!current(seq)) return;
            const existing = id
                ? await playlist.readLocalPlaylistTracks(id)
                : undefined;
            if (!current(seq)) return;
            if (existing === null) throw new Error('Target unavailable');
            const result = previewImport(items, existing ?? []);
            if (!result.received) {
                setError(t('extension.noTracks'));
                return;
            }
            setTarget(id);
            setPreview(result);
        } catch (cause) {
            if (!current(seq)) return;
            const invalid = cause instanceof InvalidLink;
            console.warn(
                '[plugin]',
                token.platform,
                'importPlaylist',
                id ? 'target' : 'preview',
                invalid ? 'invalid-link' : 'read-failed',
            );
            setError(
                t(invalid ? 'extension.invalidLink' : 'extension.readFailed'),
            );
        } finally {
            if (current(seq)) setBusy(false);
        }
    }

    async function confirm() {
        if (!preview || busy || pending.current?.writing) return;
        const state: ImportState = pending.current ?? {
            preview,
            target,
            title,
            writing: false,
            step: target ? 'add' : 'create',
        };
        pending.current = state;
        const seq = ++request.current;
        setWriting(true);
        setError('');
        try {
            const result = await commitImport(state, token, () => {
                if (!current(seq)) throw new Error('Import page is inactive');
            });
            if (current(seq)) setAdded(result.added);
        } catch (cause) {
            if (!current(seq)) return;
            console.warn(
                '[plugin]',
                token.platform,
                'importPlaylist',
                state.step,
                cause instanceof TypeError ? 'type' : 'write-failed',
            );
            setError(
                t(
                    state.step === 'create'
                        ? 'extension.createFailed'
                        : state.step === 'sort'
                        ? 'extension.sortFailed'
                        : state.createdId
                        ? 'extension.createdAddFailed'
                        : 'extension.addFailed',
                ),
            );
        } finally {
            if (current(seq)) setWriting(false);
        }
    }
    if (added !== undefined)
        return (
            <View style={styles.section}>
                <Text>{t('extension.added', { added })}</Text>
                <Button onPress={cancel}>{t('extension.again')}</Button>
            </View>
        );
    return (
        <View style={styles.section}>
            {!preview ? (
                <>
                    <Input
                        value={link}
                        onChangeText={setLink}
                        autoCapitalize="none"
                        autoCorrect={false}
                        inputMode="url"
                        placeholder={t('extension.link')}
                        accessibilityLabel={t('extension.link')}
                    />
                    <Button
                        disabled={busy || !link.trim()}
                        loading={busy}
                        onPress={() => load()}
                    >
                        {t('extension.preview')}
                    </Button>
                </>
            ) : (
                <>
                    <Text weight="medium">{t('extension.destination')}</Text>
                    <PanelRow
                        selected={!target}
                        label={t('addToPlaylistPanel.createNew')}
                        disabled={busy || writing || created}
                        onPress={() => load()}
                    />
                    {!target && !created && !writing ? (
                        <Input
                            value={title}
                            onChangeText={value => {
                                pending.current = undefined;
                                setTitle(value);
                            }}
                            maxLength={LOCAL_PLAYLIST_TITLE_MAX_LENGTH}
                            placeholder={t('extension.title')}
                            accessibilityLabel={t('extension.title')}
                        />
                    ) : null}
                    {targets.map(p => (
                        <PanelRow
                            key={p.id}
                            label={
                                p.kind === 'favorite'
                                    ? t('media.favoritePlaylist')
                                    : p.title
                            }
                            selected={target === p.id}
                            disabled={busy || writing || created}
                            onPress={() => load(p.id)}
                        />
                    ))}
                    {created || (!target && writing) ? (
                        <Text>{title}</Text>
                    ) : null}
                    <Text>
                        {t('extension.counts', {
                            received: preview.received,
                            existing: preview.existing,
                            added: preview.expectedAdded,
                        })}
                    </Text>
                </>
            )}
            {error ? <Text color="danger">{error}</Text> : null}
            {preview ? (
                <Button
                    disabled={busy || writing || (!target && !title.trim())}
                    loading={writing}
                    onPress={confirm}
                >
                    {pending.current && error
                        ? t('extension.retry')
                        : t('extension.confirm')}
                </Button>
            ) : null}
            {preview || busy ? (
                <Button disabled={writing} variant="outline" onPress={cancel}>
                    {t('common.cancel')}
                </Button>
            ) : null}
            {preview?.items.map((item, i) => (
                <Text numberOfLines={1} key={i}>
                    {i + 1}. {item.title} · {item.artist}
                </Text>
            ))}
        </View>
    );
}
const styles = StyleSheet.create({ section: { gap: space.sm } });
