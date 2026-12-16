export const exampleUi = {
    version: 1,
    requires: ['importPlaylist'],
    entries: [
        {
            slot: 'home.shortcuts',
            id: 'qq-import',
            title: '导入示例',
            action: { type: 'openPage', page: 'import' },
        },
    ],
    pages: [
        {
            id: 'import',
            title: '导入示例',
            sections: [{ type: 'playlistImport', method: 'importPlaylist' }],
        },
    ],
} as const;

// 只用于测试，模拟插件过滤无效项并按来源顺序去重。
export const exampleSource = `module.exports = {
    platform: 'ImportDemo', version: '1.0.0', netMusic: {ui: ${JSON.stringify(
        exampleUi,
    )}},
    importPlaylist: async () => [...new Set(['A','A',null,'B','C'].filter(Boolean))].map(id => ({id, title:id, artist:'Demo'}))
};`;
