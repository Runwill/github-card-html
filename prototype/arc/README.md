# 弧列将池试作

视觉真值：`../../output/imagegen/ordered-space-20260912/arc-sequence.png`，用户选择第二张。

同源入口：<http://127.0.0.1:5500/prototype/arc/dist/index.html?theme=elegant>。

在此目录运行 `npm install`、`npm run build`，由站根已有 Vite 5500 服务 `dist/index.html`；连续开发可使用 `npm run build -- --watch`。同源是必要契约：共享已有会话、字体缓存、接口设置以及根路径词元详情；不要把编译目录当独立端口网站部署。

## 当前功能边界

| 旧功能 | 新入口 | 共享 owner / 回退 |
|---|---|---|
| 将池读取、称号、体力、技能 | 真实接口，全部结果可选 | endpoints + fetchJsonCached |
| 名字/称号/技能/拼音检索 | 当前将池内过滤、空态、清除 | API 的独立拼音字段，不检索 DSL 标签 |
| 纪元 | 请求和增强成功后提交，失败保持旧版 | 同一技能端点与词元增强器 |
| 动态 HTML / 括号 / 代词 / 关联尾注 | 保留原语义 | 原 decompress + replace + pronounCheck |
| 姓名、技能、术语单击 | 根目录独立词元详情 | bindTokenDetailOpen |
| 角色双击 | 展开目标，再复用原短距滚动/高亮 | scroll_actions；独立入口仅关闭它的路由启动监听 |
| 技能、术语、牌等双击 | 旧站定义深链 | 原 tokenLocator 协议 |
| 其他页签、账户、管理、对局 | 明确回到旧站，没有假数据面板 | 原入口仍为权威实现 |
| 主题/语言 | 四套色彩与中英界面 | 原主题/i18n 状态；尚未迁移全站样式 |

## 验证

`node --test src/legacy-contract.test.mjs`

`npx playwright test tests/functional.spec.mjs --workers=1 --reporter=line`

`node tests/capture.mjs`、`node tests/motion.mjs` 使用临时无头 Edge，无个人浏览器资料。帧测不截图录屏；截图另用于视觉对照。证据位于站根 `tmp/arc-qa/`，详见 `design-qa.md`。

## 资产与动画

弧面像素取自选中图并修补文字遮挡；徽章来自原项目四张 PNG，保留原 alpha 和图形轮廓。没有追加生图请求。`motion.js` 是弧面 GPU 网格与身份 DOM 的唯一坐标/进度 owner，空闲不运行帧循环。字号与图标独立于宽屏跨度；短横屏与竖屏通过同一 DOM 的可滚动身份索引保留全部功能，不强制缩小文字或旋转整页。

这是一阶段独立原型，不代表全站迁移已完成。资产修补纹理、其他页面重设计与真实显示器手感仍可后续迭代。
