/**
 * 应用更新入口：netMusic 目前没有自己的更新清单。
 * 本模块绝不读取上游 MusicFree 的清单，也不在启动时自动下载或安装任何包；
 * 手动检查由关于页的 useCheckUpdate 调用 check() 后打开发行页。
 */

/** 一次发布：版本号 + 更新说明（中文 / 英文）+ 下载地址；供更新弹窗展示 */
export interface AppRelease {
    version: string;
    changeLog: readonly string[];
    /** 英文更新说明；清单没写（旧版发布流程、发版时没写英文）时为空 */
    changeLogEn: readonly string[];
    downloadUrls: readonly string[];
}

/** 按界面语言选更新说明：中文界面读 changeLog；其他语言读 changeLogEn，为空时回退中文 */
export function changeLogFor(
    release: AppRelease,
    locale: string,
): readonly string[] {
    return locale.startsWith('zh') || release.changeLogEn.length === 0
        ? release.changeLog
        : release.changeLogEn;
}

/** 检查结果：尚无自有更新清单，唯一动作是打开本项目发行页；不伪造「已是最新」 */
export type UpdateCheckResult = { kind: 'releasePage' };

/** 更新检查端口：UX 经此发起；由 app/container 注入实现 */
export interface IAppUpdate {
    /** 手动检查：不访问网络，返回应打开发行页这一明确结果 */
    check(): Promise<UpdateCheckResult>;
    /** 启动时调用；尚无自有清单时不自动检查，返回 undefined */
    checkIfDue(): Promise<undefined>;
}

export class AppUpdate implements IAppUpdate {
    check(): Promise<UpdateCheckResult> {
        return Promise.resolve({ kind: 'releasePage' });
    }

    checkIfDue(): Promise<undefined> {
        return Promise.resolve(undefined);
    }
}

/** 裸对象 live-binding，UX 直接 appUpdate.check()；由 app/container 装配 */
export let appUpdate: IAppUpdate;

/** 仅 app/container 调：装配 appUpdate 单例 */
export function provideAppUpdate(instance: IAppUpdate): void {
    appUpdate = instance;
}
