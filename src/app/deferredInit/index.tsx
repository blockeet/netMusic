import { useEffect } from 'react';

import { appUpdate } from '@/core/appUpdate';

/**
 * 非关键的一次性初始化统一入口。
 * 目前只有更新入口：netMusic 尚无自有更新清单，checkIfDue 不访问网络也不弹窗；
 * 手动检查在关于页，打开发行页。
 */
export function DeferredInit() {
    useEffect(() => {
        appUpdate.checkIfDue().then(() => undefined);
    }, []);

    return null;
}
