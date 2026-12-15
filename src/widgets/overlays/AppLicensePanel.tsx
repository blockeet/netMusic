import { ScrollView, StyleSheet, View } from 'react-native';

import { definePanel } from '@/components/overlay';
import { IconButton, iconButtonEdgeInset } from '@/components/ui/IconButton';
import { Text } from '@/components/ui/Text';
import { layout, space } from '@/design';
import { useOrientation } from '@/hooks/useOrientation';
import { useT } from '@/i18n';
import { appLicenseText } from '@/utils/thirdPartyLicenses.generated';

import type { OverlayProps } from '@/components/overlay';

/**
 * GNU AGPL 第 3 版全文：由 scripts/licenses.mjs 从仓库根 LICENSE 写入生成物，
 * 随包内置，断网、禁用插件时都能阅读。正文按纯文本逐字展示，不做 Markdown 改写。
 */
function AppLicensePanelView({ close }: OverlayProps<void, void>) {
    const t = useT();
    const landscape = useOrientation() === 'landscape';

    return (
        <View style={landscape ? styles.fill : undefined}>
            <View style={styles.header}>
                <Text
                    size="lg"
                    weight="bold"
                    numberOfLines={1}
                    accessibilityRole="header"
                    style={styles.title}
                >
                    {t('appLicensePanel.title')}
                </Text>
                <IconButton
                    icon="x"
                    tone="textSecondary"
                    onPress={() => close()}
                    accessibilityLabel={t('common.close')}
                />
            </View>
            <ScrollView
                style={landscape ? styles.fill : styles.scrollShrink}
                contentContainerStyle={styles.body}
            >
                <Text
                    size="xs"
                    color="textSecondary"
                    lineHeight="relaxed"
                    selectable
                >
                    {appLicenseText}
                </Text>
            </ScrollView>
        </View>
    );
}

const styles = StyleSheet.create({
    fill: {
        flex: 1,
    },
    scrollShrink: {
        flexShrink: 1,
    },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingLeft: layout.screenGutter,
        paddingRight: iconButtonEdgeInset(layout.screenGutter),
        marginBottom: space.sm,
    },
    title: {
        flex: 1,
        marginRight: space.sm,
    },
    body: {
        paddingHorizontal: layout.screenGutter,
        paddingBottom: space.xl,
    },
});

/** AGPL 全文面板：关于页「开源与来源」区的去处 */
export const showAppLicensePanel = definePanel(AppLicensePanelView);
