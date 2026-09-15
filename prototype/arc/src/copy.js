const strings = {
  zh: {
    collection: '将池', program: '程序', skill: '技能', card: '牌库', draft: '草稿', tokens: '词元', permissions: '权限', game: '对局',
    search: '检索姓名、称号、技能与规则', read: '查看规则', back: '返回将池',
    people: '位', preview: '当前武将', selected: '当前武将序号', dominator: '君主',
    indexHint: '左右滑动浏览姓名', noSkills: '当前纪元暂无技能', showing: '本组', previousPage: '上一组', nextPage: '下一组',
    previous: '上一位', next: '下一位', select: '选择', loading: '正在读取将池', retry: '重试',
    failed: '将池暂时无法读取，请检查后端后重试。', eraFailed: '纪元未切换，仍保留当前内容。',
    empty: '暂无匹配人物', clear: '清除检索', account: '账户', menu: '旧站菜单', oldSite: '打开旧站',
    theme: '切换主题', language: '切换语言',
    eras: ['太平', '升平', '衰亂'], themes: ['浅色', '深色', '素雅', '典雅'],
  },
  en: {
    collection: 'Characters', program: 'Rules', skill: 'Skills', card: 'Cards', draft: 'Drafts', tokens: 'Tokens', permissions: 'Access', game: 'Game',
    search: 'Find a name, title, skill or rule', read: 'Read rules', back: 'Back to collection',
    people: 'characters', preview: 'Selected character', selected: 'Selected character number', dominator: 'Sovereign',
    indexHint: 'Swipe to browse names', noSkills: 'No skills in this era', showing: 'Showing', previousPage: 'Previous group', nextPage: 'Next group',
    previous: 'Previous character', next: 'Next character', select: 'Select', loading: 'Loading characters', retry: 'Retry',
    failed: 'Characters could not load. Check the backend and retry.', eraFailed: 'Era unchanged. Your current content is preserved.',
    empty: 'No matching characters', clear: 'Clear search', account: 'Account', menu: 'Original site menu', oldSite: 'Original site',
    theme: 'Change theme', language: 'Change language',
    eras: ['Taiping', 'Shengping', 'Shuailuan'], themes: ['Light', 'Dark', 'Suya', 'Elegant'],
  },
};
export function copy(language) { return strings[language] || strings.zh; }
