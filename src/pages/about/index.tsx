import { useNavigation } from '@react-navigation/native';
import { useEffect } from 'react';
import { Linking, ScrollView, StyleSheet } from 'react-native';

import { AppBar } from '@/components/layout/AppBar';
import { PaperPane } from '@/components/layout/PaperPane';
import { Screen } from '@/components/layout/Screen';
import { showToast } from '@/components/overlay';
import { Icon } from '@/components/ui/Icon';
import { ListItem } from '@/components/ui/ListItem';
import { Section } from '@/components/ui/Section';
import { Text } from '@/components/ui/Text';
import { errorLog, useErrorRecords } from '@/core/errorLog';
import { layout, space } from '@/design';
import { useBackAction } from '@/hooks/useBackAction';
import { useContentColumn } from '@/hooks/useContentColumn';
import { useT } from '@/i18n';
import { officialLinks, upstreamLinks } from '@/utils/officialLinks';
import { showAppLicensePanel } from '@/widgets/overlays/AppLicensePanel';
import { showRedistributionTermsPanel } from '@/widgets/overlays/RedistributionTermsPanel';
import { showThirdPartyLicensesPanel } from '@/widgets/overlays/ThirdPartyLicensesPanel';

import { AppIdentity } from './components/AppIdentity';

/** package.json 的 license 字段实值；不写已废弃的 AGPL-3.0 */
const LICENSE_SPDX_ID = 'AGPL-3.0-only';

/**
 * 关于页：先说明 netMusic 的维护者与本项目入口，再列上游 MusicFree 基线、
 * 本版修改、许可全文、无担保声明和第三方声明；链接均为编译期常量。
 * 许可全文与第三方声明来自随包生成物，离线、禁用插件时也能阅读。
 */
export default function AboutScreen() {
    const t = useT();
    const back = useBackAction();
    // 平板：整页是一次线性阅读，限阅读宽（手机 undefined，样式原样）
    const column = useContentColumn('reading');
    const navigation = useNavigation();
    // 走 atom 而不是命令式读一次：本页在错误日志页之下保持挂载，
    // 从那里清空后返回时不会重渲染，命令式读到的条数会一直停在旧值
    const errorCount = useErrorRecords().length;

    // 读盘推迟到进页：启动路径全程不碰这个 store
    useEffect(() => {
        errorLog.getRecords();
    }, []);

    const openLink = (url: string) => {
        Linking.openURL(url).catch(() => {
            showToast(t('feedback.openLinkFailed'), { type: 'error' });
        });
    };

    const externalLinkIcon = (
        <Icon name="external-link" size="md" color="textDisabled" />
    );
    const detailIcon = (
        <Icon name="chevron-right" size="md" color="textDisabled" />
    );

    return (
        <Screen edges={['bottom']}>
            <AppBar
                title={t('common.about')}
                leading={back}
                contentWidth="reading"
            />
            <PaperPane width="reading">
                <ScrollView
                    contentContainerStyle={
                        column ? [styles.content, column] : styles.content
                    }
                >
                    <AppIdentity />

                    <Section title={t('about.section.maintainer')}>
                        <ListItem
                            title={<Text>{t('about.maintainer.label')}</Text>}
                            subtitle={
                                <Text size="sm" color="textSecondary">
                                    {t('about.maintainer.name')}
                                </Text>
                            }
                            dense
                        />
                        <ListItem
                            title={<Text>{t('about.maintainer.project')}</Text>}
                            subtitle={
                                <Text size="sm" color="textSecondary">
                                    {officialLinks.repository}
                                </Text>
                            }
                            trailing={externalLinkIcon}
                            trailingInline
                            onPress={() => openLink(officialLinks.repository)}
                            accessibilityHint={t('about.a11y.externalLinkHint')}
                        />
                        <ListItem
                            title={<Text>{t('about.maintainer.issue')}</Text>}
                            subtitle={
                                <Text size="sm" color="textSecondary">
                                    {officialLinks.issues}
                                </Text>
                            }
                            trailing={externalLinkIcon}
                            trailingInline
                            onPress={() => openLink(officialLinks.issues)}
                            accessibilityHint={t('about.a11y.externalLinkHint')}
                        />
                        <ListItem
                            title={
                                <Text>{t('about.maintainer.releases')}</Text>
                            }
                            subtitle={
                                <Text size="sm" color="textSecondary">
                                    {officialLinks.releases}
                                </Text>
                            }
                            trailing={externalLinkIcon}
                            trailingInline
                            onPress={() => openLink(officialLinks.releases)}
                            accessibilityHint={t('about.a11y.externalLinkHint')}
                        />
                        <ListItem
                            title={<Text>{t('errorLog.entry')}</Text>}
                            subtitle={
                                <Text size="sm" color="textSecondary">
                                    {errorCount > 0
                                        ? t('errorLog.count', {
                                              count: errorCount,
                                          })
                                        : t('errorLog.empty')}
                                </Text>
                            }
                            trailing={detailIcon}
                            trailingInline
                            onPress={() => navigation.navigate('ErrorLog')}
                        />
                    </Section>

                    <Section title={t('about.section.source')}>
                        <ListItem
                            title={<Text>{t('about.upstream.baseline')}</Text>}
                            subtitle={
                                <Text size="sm" color="textSecondary">
                                    {t('about.upstream.baselineValue')}
                                </Text>
                            }
                            trailing={externalLinkIcon}
                            trailingInline
                            onPress={() => openLink(upstreamLinks.commit)}
                            accessibilityHint={t('about.a11y.externalLinkHint')}
                        />
                        <ListItem
                            title={<Text>{t('about.upstream.author')}</Text>}
                            subtitle={
                                <Text size="sm" color="textSecondary">
                                    {t('about.upstream.authorValue')}
                                </Text>
                            }
                            trailing={externalLinkIcon}
                            trailingInline
                            onPress={() => openLink(upstreamLinks.contributors)}
                            accessibilityHint={t('about.a11y.externalLinkHint')}
                        />
                        <ListItem
                            title={
                                <Text>{t('about.upstream.repository')}</Text>
                            }
                            subtitle={
                                <Text size="sm" color="textSecondary">
                                    {upstreamLinks.repository}
                                </Text>
                            }
                            trailing={externalLinkIcon}
                            trailingInline
                            onPress={() => openLink(upstreamLinks.repository)}
                            accessibilityHint={t('about.a11y.externalLinkHint')}
                        />
                        <ListItem
                            title={
                                <Text>{t('about.redistributionTerms')}</Text>
                            }
                            trailing={detailIcon}
                            trailingInline
                            dense
                            onPress={() => {
                                showRedistributionTermsPanel().catch(() => {});
                            }}
                            accessibilityHint={t('about.a11y.detailHint')}
                        />
                        <ListItem
                            title={<Text>{t('about.license')}</Text>}
                            subtitle={
                                <Text size="sm" color="textSecondary">
                                    {LICENSE_SPDX_ID}
                                </Text>
                            }
                            trailing={detailIcon}
                            trailingInline
                            onPress={() => {
                                showAppLicensePanel().catch(() => {});
                            }}
                            accessibilityHint={t('about.a11y.detailHint')}
                        />
                        <ListItem
                            title={<Text>{t('about.source.current')}</Text>}
                            subtitle={
                                <Text size="sm" color="textSecondary">
                                    {officialLinks.releases}
                                </Text>
                            }
                            trailing={externalLinkIcon}
                            trailingInline
                            onPress={() => openLink(officialLinks.releases)}
                            accessibilityHint={t('about.a11y.externalLinkHint')}
                        />
                        <ListItem
                            title={<Text>{t('about.thirdPartyLicenses')}</Text>}
                            trailing={detailIcon}
                            trailingInline
                            dense
                            onPress={() => {
                                showThirdPartyLicensesPanel().catch(() => {});
                            }}
                            accessibilityHint={t('about.a11y.detailHint')}
                        />
                        <ListItem
                            title={
                                <Text>{t('about.modifications.title')}</Text>
                            }
                            subtitle={
                                <Text size="sm" color="textSecondary">
                                    {t('about.modifications.body')}
                                </Text>
                            }
                        />
                        <ListItem
                            title={<Text>{t('about.warranty.title')}</Text>}
                            subtitle={
                                <Text size="sm" color="textSecondary">
                                    {t('about.warranty.body')}
                                </Text>
                            }
                        />
                    </Section>
                </ScrollView>
            </PaperPane>
        </Screen>
    );
}

const styles = StyleSheet.create({
    // 宽屏限宽居中：整页是一次线性阅读，行宽再长只会让眼睛来回扫
    content: {
        gap: space.lg,
        paddingBottom: space['3xl'],
        width: '100%',
        maxWidth: layout.listContentMaxWidth,
        alignSelf: 'center',
    },
});
