/**
 * netMusic 自己的项目入口：全部是编译期常量，不来自用户输入或插件
 * 「关于」页与更新跳转共用，故落在叶子层而非页面私有
 */
export const officialLinks = {
    /** 代码仓库首页 */
    repository: 'https://github.com/blockeet/netMusic',
    /** Issue 区：报问题的去处 */
    issues: 'https://github.com/blockeet/netMusic/issues',
    /** 发行页：尚无自有更新清单时，手动检查更新打开这里 */
    releases: 'https://github.com/blockeet/netMusic/releases',
    /** 开源协议全文（以仓库副本为准） */
    license: 'https://github.com/blockeet/netMusic/blob/master/LICENSE',
} as const;

const UPSTREAM_REPOSITORY = 'https://github.com/maotoumao/MusicFree';
const UPSTREAM_TAG = 'v1.0.1';
const UPSTREAM_COMMIT = '7c3c0bf1cc0ac0011a60a90574ecf3a61d202aa2';

/**
 * 上游 MusicFree 的署名、基线与原文链接：保留出处和适用声明，不与 netMusic 自己的渠道混用
 * 作者社交链接只出现在上游「开发者的话」原文中
 */
export const upstreamLinks = {
    /** 官方网站：使用说明、插件开发、常见问题 */
    website: 'https://musicfree.catcat.work',
    /** 上游代码仓库 */
    repository: UPSTREAM_REPOSITORY,
    /** 上游 Issue 区 */
    issues: `${UPSTREAM_REPOSITORY}/issues`,
    /** 本版客户端选定的基线标签 */
    tag: `${UPSTREAM_REPOSITORY}/releases/tag/${UPSTREAM_TAG}`,
    /** 基线提交 */
    commit: `${UPSTREAM_REPOSITORY}/commit/${UPSTREAM_COMMIT}`,
    /** 上游许可全文（基线标签下的副本） */
    license: `${UPSTREAM_REPOSITORY}/blob/${UPSTREAM_TAG}/LICENSE`,
    /** 上游原始说明与使用约定 */
    readme: `${UPSTREAM_REPOSITORY}/blob/${UPSTREAM_TAG}/readme.md`,
    /** 上游贡献者名单 */
    contributors: `${UPSTREAM_REPOSITORY}/graphs/contributors`,
    /** 上游作者的 B 站主页 */
    bilibili: 'https://space.bilibili.com/12866223',
    /** 上游作者的小红书主页 */
    xiaohongshu:
        'https://www.xiaohongshu.com/user/profile/5ce6085200000000050213a6',
    /** 上游作者的 QQ 频道：只在「开发者的话」原文里作为内联链接出现 */
    qqChannel:
        'https://qun.qq.com/qqweb/qunpro/share?_wv=3&_wwv=128&appChannel=share&inviteCode=1XgzeY8LfIa&businessType=9&from=246610&biz=ka&mainSourceId=share&subSourceId=others&jumpsource=shorturl',
} as const;
