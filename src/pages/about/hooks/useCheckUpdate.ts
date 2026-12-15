import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking } from 'react-native';

import { showToast } from '@/components/overlay';
import { appUpdate } from '@/core/appUpdate';
import { useT } from '@/i18n';
import { officialLinks } from '@/utils/officialLinks';

/** About 页手动检查：尚无自有更新清单，直接打开本项目发行页，不请求上游更新服务 */
export function useCheckUpdate(): {
    checking: boolean;
    checkUpdate: () => void;
} {
    const t = useT();
    const [checking, setChecking] = useState(false);
    const inFlight = useRef(false);
    const alive = useRef(true);

    useEffect(() => {
        alive.current = true;
        return () => {
            alive.current = false;
        };
    }, []);

    const checkUpdate = useCallback(() => {
        if (inFlight.current) {
            return;
        }
        inFlight.current = true;
        setChecking(true);

        appUpdate
            .check()
            .then(() => {
                if (!alive.current) {
                    return undefined;
                }
                return Linking.openURL(officialLinks.releases);
            })
            .catch(() => {
                if (alive.current) {
                    showToast(t('feedback.openLinkFailed'), { type: 'error' });
                }
            })
            .finally(() => {
                inFlight.current = false;
                if (alive.current) {
                    setChecking(false);
                }
            });
    }, [t]);

    return { checking, checkUpdate };
}
