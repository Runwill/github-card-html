# 将池：精简浏览内容与称号空间层次验收

final result: passed within the scope below

2026-09-12。本轮以用户最新反馈为准：去掉“人物典藏”和独立展开按钮，恢复真实身份图形，称号竖排置于玉环之后。功能和列明尺寸的视觉验收通过，不代表主站迁移或用户对全部视觉的认可。下方旧报告中的“独立展开按钮”等内容仅为历史，已被本轮取代。

## 当前实现与边界

- 入口：`http://127.0.0.1:5500/prototype/arc/dist/index.html?theme=elegant`。只读现有3000后端，不启动或重启服务、不提交数据修改。
- 将池旁仅保留计数。弧上未选中姓名点击选择，已选中姓名再次激活进入阅读；轻箭头持续提示下一步。鼠标、Enter/Space一致，方向键、前后箭头与滚轮只选择；hover不切人。
- 当前预览姓名旁使用原站 `/source/${position}${dominator?'_君主':''}.png` 的主题色mask，保留素材自带的君主信息，不另加圆底、皇冠或“青龙/君主”可见文字。
- 后端完整称号HTML单独增强为低对比竖排后层，由实际玉环遮挡部分字形；不逐字拆分、不画假遮盖。后层不接收交互，无障碍文本与阅读态保留完整称号。换人轻淡入，展开随既有浏览层退出。
- 桌面称号锚点从环心和半径推导；compact按实际圆边交点定位，竖屏保持独立预览/称号列，短横屏同一HTML自然流为两列竖字。小屏正常纵向阅读，不宣称全部内容都在首屏。
- `src/motion.js`、玉环几何、材质PNG与展开/返回时间线零修改。本轮仍只在独立原型，不迁移主站。

## 本轮修正与复验

| 问题 | 修正与证据 |
|---|---|
| 冗余副标题、身份标签与展开按钮分散焦点 | 保留数量；身份以原图形呈现；再次激活已选中姓名进入。25项功能回归覆盖当前入口、筛选、返回、键盘和词元交互。 |
| 称号突兀、没有空间归属 | 环后独立竖排展示；正文保留完整称号。桌面、四主题、无WebGL端态和六个中间帧核对真实遮挡及退出。 |
| 初版compact称号像相邻姓名的附属标签 | 改用实际圆边锚点和独立文字列，短横屏允许两列竖排；最终371×675、675×371图复核未见字形碰撞。 |
| 1288宽透明标题布局盒拦住首位姓名 | 留白不接收指针，预览和翻组控件仍接收；新增三视口×六姓名的真实指针选择、再次进入和返回测试。没有用force点击或整体抬高索引掩盖问题。 |
| 四方向padding后旧数值测试仍按双值解析 | 修正测试解析方式，保守7em文字宽度与既有几何阈值未放宽；18项数值/HTML契约通过。 |

## 验证命令与证据

- `npm run build`（`prototype/arc`）：通过；既存startup_seed/jquery classic-script不打包及`/style/fonts.css`运行时同源解析提示保留。
- `node --test --test-reporter=dot prototype/arc/tests/geometry.test.mjs prototype/arc/src/legacy-contract.test.mjs`：18/18通过。
- `node node_modules/@playwright/test/cli.js test tests/functional.spec.mjs --workers=1 --reporter=line --output=../../tmp/arc-depth-functional-final --max-failures=2`（`prototype/arc`）：25/25通过，1.9分钟。覆盖所有姓名真实命中、四主题hover/focus/reduced-motion、查询与返回、八记录分组夹具、纪元原子提交/失败保留、动态词元单击详情/双击定位和动画打断。
- `node tmp/arc-depth-qa.mjs --matrix`：22组配置、44个浏览/阅读状态，全部无横向溢出或pageerror。elegant/light各覆盖917×849、917×866、1288×910、1912×948、1872×1086、1180×692、1180×734、675×371、371×675；另有suya/dark及light/elegant无WebGL，均1288×910。
- 最终截图及数值：`tmp/arc-depth-qa/final/states.json`、同目录`{theme}-{width}x{height}-{id}[-fallback]-{browse,read}.png`。主流程及独立reviewer已复看关键原图，两张九尺寸联系图为`tmp/arc-depth-qa/{elegant,light}-matrix.jpg`，联系图只用于跨尺寸构图比较，不代替原图字形检查。
- `node prototype/arc/tests/intermediate.mjs --elegant --out=../../../tmp/arc-depth-qa/motion-confirmed/`：1180×734六个实际进度约.058/.160/.353/.585/.779/.969，见`tmp/arc-depth-qa/midpoints.jpg`及对应原图。首次采样目标.15实际捕获.855，不能作为.15证据，保留于`motion/`并重新采集；不以这组冻结截图评定帧率。
- `node prototype/arc/tests/motion.mjs --repeat --elegant --out=../../../tmp/arc-depth-qa/motion/`：1912×948临时无头Edge，三轮idle/open/close/reverse及reduced-motion。无截图或录屏同时运行；P95约16.7–16.9ms，最大17.1ms，无Long Task/pageerror。每次为1100ms混合动作及动作后窗口，不是纯活动动画FPS，不是物理显示器保证。
- 公告JSON解析、`git diff --check`、原型相对本轮备份的`git diff --no-index --check`通过。CSS改后复读§0.12逐条核对：没有耦合偏移三元组、独立字号追踪像素间距、固定正文高度、覆盖式补丁/important、小屏功能删减或`:is()`的ID特异度泄漏。非交互留白与真实控件的命中职责分开。

## 增量与学习停顿

- 相对`tmp/arc-depth-before/`，生产源码非空非纯注释增删：App.jsx +19/-8，styles.css +25/-23，copy.js +4/-4，motion.js 0；合计+48/-35，净增13行。没有新生产资产、依赖或第二套运动实现。测试与临时证据脚本单列，不进入生产构建；全仓dirty统计包含用户既有修改，不当作本轮增量。
- 公告已更新；全局前端Skill按信息层级、交互状态、视觉语言、动效语义、主题和响应式合并学习：选择/进入的语义分离不必对应两个按钮，身份图形应保留在正确属性层，获授权的展示文字可真实遮挡但完整内容仍可得。
- 透明布局命中属非平凡布局/事件边界问题，已在验证后完成停顿，合并bug-patterns与missed-cases的真实指针跨尺寸门禁。

## 未覆盖与风险

- 未迁主站；主站所有回退落地页不在本轮端到端覆盖内。
- 未实测真实手机触摸、强制旋转、不同GPU和物理高刷显示器；675×371只是对应视觉视口。
- 未来更长姓名、称号和复杂称号HTML仍需真实数据验收；当前接口六位称号均为四字，测试契约不等于穷尽未来内容。
- 历史首次展开499.9ms异常根因未证实，本轮正常采样不能宣称已根治；其证据保留在下方历史记录。

---

## 前轮：浏览内容与选将流程重做验收（历史）

final result: passed

本轮浏览内容流程的视觉检查、六项真实接口烟测和24项浏览器功能回归已通过；此结论不代表主站迁移完成或用户已认可全部视觉。下方前轮记录仅作历史，不作为本轮的放行依据。

## 本轮目标与边界

2026-09-12。用户最新要求优先：目前认可的是玉环动态空间，不是原图的重复徽章、六份摘要和选人逻辑。当前改为姓名索引、唯一无框预览、明确展开规则三层；保留全部真实数据和动态词元，不把阵营图案继续假设成人物头像。此轮不迁移主站，也不改动 `src/motion.js`、玉环局部轮廓、材质坐标或展开/返回时间线。此前浅色去灰改动保留，未来主站迁移须包含新头栏等完整已认可设计。

## 本轮证据与对照

- 空间来源：`E:/重要文件/card-html/output/imagegen/ordered-space-20260912/arc-sequence.png`。仅其玉环空间仍作为已认可来源，图中内容层级已被用户后续要求替代。
- 入口：`http://127.0.0.1:5500/prototype/arc/dist/index.html?theme=elegant`，浅色另用 `theme=light`；只读真实3000后端。
- 同视口、同人物前后对照：`tmp/arc-content-qa/content-elegant-comparison.jpg`、`content-light-comparison.jpg`，两边均1288×910、太平、姚重华。全屏与单独原图均已打开，原图足够读清姓名/称号/技能/按钮，无须把小图当字体验收。
- 空间对照：同目录 `space-browse.jpg`（917×849）和 `space-read.jpg`（917×866）。这里生成图选李耳，当前默认选首位陈胜/吴广；只用来核查空间与主辅关系，不假装同人物内容一致。
- 两主题九尺寸两态：`tmp/arc-qa/{elegant,light}/`，917×849、917×866、1294×912、1912×948、1872×1086、1180×692、1180×734、675×371、371×675。`geometry.json` 未见横向溢出或pageerror。
- 四主题两态及light/elegant无WebGL后备渲染：`tmp/arc-content-qa/{theme}[-fallback]-{browse,read}.png`；12个状态的 `states.json` 均无横向溢出/pageerror。渲染参数独立核查，不把浅色“背景变量是白色”当实际合成结果。
- 窄屏后验：同目录 `{elegant,light}-{371x675,675x371}-full.png`，李耳选中、太平，真实完整页面。索引附近有滑动提示和6位总数，人物预览、展开、前后箭头与页脚完整可达；675×371使用正常纵向文流，不宣称所有内容都在首屏。
- 六个中间进度：`tmp/arc-content-qa/midpoints.jpg`、`tmp/arc-qa/elegant/mid-*.png`，1180×734；实际进度约.064/.169/.376/.573/.776/.957。选中姓名持续可见，其他索引按原时间线退场/换位/入场，玉环仍为同一刚性物件。

## 本轮 Findings 与复验

| Finding | 修改与后验 |
|---|---|
| P1 类别图案冒充个体头像，六份摘要争夺主次 | 移除重复徽章展示，弧上姓名只负责选择；左侧唯一预览展示当前人的真实称号、体力、技能。对照确认从分散微型摘要变成稳定内容焦点，未新增人物画像或虚构信息。 |
| P1 选择、名字词元与展开行为混杂 | 索引姓名为普通选择按钮，hover不选择；预览/正文保留共享动态词元单击详情、双击定位。展开规则才进入阅读，箭头/键盘/浏览区滚轮只换人，前后有边界，返回保留查询与选择。 |
| P1 切纪元后匹配归零仍保留旧规则 | 数据提交时重算筛选与阅读状态；HTML island 的空值分支清空旧DOM。真实“观复→展开→升平”烟测确认回到无匹配状态且旧正文不存在；新纪元李耳合法无技能仍可读。 |
| P2 Home/End同值焦点请求可能在下次鼠标选择时抢回焦点 | 同值立即完成焦点请求，鼠标选择清除旧请求；真实首项Home/末项End后点击另一项烟测通过。 |
| P2 手机只露出四个完整名字，续项不可发现 | 将姓名轨放到预览之前，紧邻写明左右滑动与总数；后验四张完整页确认第4位仍可辨认、其余项可横向访问。compact只滚动索引，不再调用会连带滚动页面的scrollIntoView。 |

## 五个表面与六维检查

- 字体：姓名索引和正文保持可读简体宋体；展示字体仅用于真实称号等原职责。称号后台HTML、技能括号、尾注与规则DSL未改写。
- 布局：页名退为目录层级，当前武将成为主要文字焦点；展开操作与前后控制不再沿弧漂移。手机同一数据/DOM重排，导航先于预览；短横屏自然向下阅读。
- 配色：四主题同一状态语义；选中下划线与颜色、hover、focus连续过渡，文字按钮不缩放、不加实体圆底。环境图与物件透明度分开，浅色保留清洁底场与方向性光照。
- 资产：不生成新图、不篡改PNG，不再用身份类别图当不同人物头像；原玉环、GPU与PNG回退共用原空间/材质参数。没有自绘新纹样代替业务内容。
- 文案：默认按真实ID顺序首人，不再指定李耳为固定演示焦点；全文检索补数字ID，六项仅为可见分组容量，更多记录显示组范围。空技能不解释为未解锁或错误。
- 动效：浏览选择的预览轻量更新与页面级空间过渡分工明确；普通浏览不移动玉环。四主题静态、小屏流向、hover/focus/selected/press、进入/返回/打断和reduced-motion分别验，不以空间被认可推断全站样式已获认可。

## 本轮验证记录

- Vite build通过；既存classic-script和同源字体运行期解析提示保留。
- `node --test prototype/arc/tests/geometry.test.mjs prototype/arc/src/legacy-contract.test.mjs`：18/18通过。环局部顶点/UV与姿态不变；文字索引改用保守7em宽度及真实CSS焦点边界估算，数值门禁不代替实际字体换行。
- `node tmp/arc-content-smoke.mjs`：六项真实交互烟测通过，见 `tmp/arc-content-qa/content-smoke.json`；涵盖Home/End焦点、姓名区域单手势滚轮、纪元空匹配、合法空技能、数字ID检索。
- `node tmp/arc-content-qa/compact-scroll-contract.mjs`：16/16通过；371×675与675×371分别在页顶及已滚动位置用DOM click操作前进、后退、末项和李耳，排除测试工具自动滚动。每次连续采样350ms，全部window最大ΔY=0；窄轨道scrollLeft随选中变化，页面滚动范围始终不变，无pageerror。没有截图、录屏或服务端写入。
- `node prototype/arc/tests/motion.mjs --repeat --elegant` 与 `--light`：各三轮idle/open/close/reverse和reduced-motion，采样时没有截图/录屏；P95约16.7–16.8ms，最大间隔典雅17.1ms/浅色17.2ms，无Long Task/pageerror。这是约1100ms混合动作及动作后窗口的rAF间隔，不是纯活动动画P95或显示器实际FPS。排除的仅是混用performance.now与rAF时间戳的首项。
- `node node_modules/@playwright/test/cli.js test tests/functional.spec.mjs --workers=1 --reporter=line --output=../../tmp/arc-content-functional --max-failures=3`（prototype/arc）：24/24通过，1.3分钟。包含首项默认选择、超过六条的分组夹具、选择与展开分离、四主题hover中间色/focus/reduced-motion、词元单击/双击定位、动画打断、纪元提交与失败回退；测试夹具不作为生产人物数据。
- 本轮内容源码相对 `tmp/arc-content-before/` 的 raw diff：App.jsx +72/-27，styles.css +56/-57，copy.js +6/-4，合计净增46行；排除空行和纯注释后分别 +71/-27、+55/-56、+6/-4，合计 +132/-87，净增45行。motion.js零变更。保留增量用于唯一预览、输入分流、分组边界及空内容/焦点失败分支，没有新增第二套玉环动画或业务数据源；新增测试单独计量，临时证据脚本不进入生产构建。全仓dirty统计混有用户既有修改，不计作本轮代码增量。
- 公告JSON解析及 `git diff --check` 通过。CSS改后逐项复核ARCHITECTURE §0.12：未新增耦合偏移三元组、跟踪字号的独立像素间距、固定正文高度、叠加覆盖补丁/important、小屏功能删减或含ID的 `:is()` 特异度泄漏；小屏只隐藏不适用的桌面滚轮提示，替换为相邻横向浏览提示，选将与展开入口保留。

## 未覆盖与保留风险

- 不宣称主站已替换、头栏全功能已迁移或全站视觉定稿；本轮是原型浏览内容流程。
- 真实手机触摸/强制旋转、不同GPU和高刷物理显示器未实测；675×371只代表对应视觉视口。
- 更长未来姓名和更大真实集合仍需真实数据验收；测试样本不能冒充生产数据。宽屏环径/横向取景保持本轮前参数，没有顺手重设已认可的空间动画。
- 先前首次展开499.9ms rAF间隔的根因未在本轮证实，原证据仍见下方；本轮正常采样不能说明所有设备/任意场景都无卡顿。

---

## 前轮：浏览重心修复记录（历史）

2026-09-12。本结果只覆盖本轮浏览构图修复、列明尺寸下的视觉对照和交互回归，不代表全站完成、用户审美确认或动画性能全部通过。偶发严重帧间隔与极矮宽屏的既存边界问题仍在下文独立披露。

## 当前视觉真值与证据

- Source visual truth：`E:/重要文件/card-html/output/imagegen/ordered-space-20260912/arc-sequence.png`，浏览裁切 `(0,0,917,849)`、阅读裁切 `(0,850,917,1716)`。用户后续要求的刚性圆环、轻微厚薄和自然暗部优先于生成图不相容的几何端态。
- 当前问题截图：`C:/Users/ADMINI~1/AppData/Local/Temp/codex-clipboard-99b7b6e0-69cb-4967-8644-859d813b6ad7.png`，内容视口约1294×912；问题为物件及人物组偏右，与左侧标题脱节。
- Implementation：`http://127.0.0.1:5500/prototype/arc/dist/index.html?theme=elegant`，典雅、太平、李耳选中，真实 API 只读。
- 同源同状态整屏对照：`tmp/arc-qa/compare-browse.jpg`（917×849）、`compare-read.jpg`（917×866）。当前用户尺寸两态为 `1294x912-browse.png`、`1294x912-read.png`。
- 同视口前后合图：`composition-lighting-elegant-browse.jpg`（两边均1292×906，沿用上轮近似视口）、`composition-1912x948-browse.jpg`（两边均1912×948）。局部对照 `composition-identity.jpg`，核对完整选中徽章、姓名、称号、技能摘要及展开按钮；不得把1292×906合图误称为用户截图的精确尺寸。
- 六个中间帧：`midpoints.jpg`，1180×734，实际进度约 .053/.177/.368/.586/.752/.951。主题两态 `lighting-themes-browse.jpg`、`lighting-themes-read.jpg`；无WebGL两态 `lighting-elegant-fallback-browse.png`、`lighting-elegant-fallback-read.png`。
- 本段图片除已列绝对路径外位于 `E:/重要文件/card-html/tmp/arc-qa/`。两位reviewer实际打开整屏/局部合图，不以几何数值代替视觉比较。

## 当前 Findings、修正与复验

| 问题 | 修正与后验 |
|---|---|
| P1 浏览重心随窗口变宽持续右移 | 根因是 `geometry()` 将全部额外宽度加入物件左偏移。现在将55%的正余宽分配给右侧留白，左收量上限为浏览外半径的45%；玉环与六个身份共用同一偏移。1294×912首项约37.8%屏宽、选中项约68.9%；1912×948选中项约75.0%。前后合图确认标题与索引重新建立联系，宽屏不再继续无上限左移。 |
| P2 下半圈空白轮廓过重，中心空洞抢夺注意力 | GPU与PNG共用视口材质层，下缘72%高度开始连续退入背景；不改变圆环局部形状、纹理或人物可见性。两态、四主题和中间帧未见新硬切口；阅读弧位于顶部34.6%高度内，不进入渐隐区。 |
| P2 上轮“无溢出/刚性正常”被误作构图验收 | 本轮拆开功能可达、刚性、视觉平衡和帧率四项。来源尺寸、用户尺寸与宽屏分别对照；不继承上轮构图放行。当前修正范围及已列视口未发现待修P0/P1/P2视觉或交互回归。 |

## 五项视觉核对

- 字体与内容层级：未改字体、字号、行高或动态HTML；姓名/正文继续为可读简体宋体，称号保留项目原字体与后端HTML。局部合图中标签和按钮没有随左收被压缩或裁切。
- 间距与构图：只改变共享横向取景，不改变高度、半径、垂直位置、阅读端点和响应式断点。来源尺寸不左收；小屏仍复用原DOM横向身份轨和正常文流。较宽屏保留更多左侧留白，是固定尺度物件的有界取景，不宣称全部锚点百分比与来源一致。
- 颜色与状态：沿用主题token，下缘是alpha遮罩而非黑色色块。人物、文字、命中、hover和选中都在材质层之外；四主题分别复看，未借此重设浅色调性。
- 资产与物理语义：未生成或重写任何PNG；保留固定圆形局部网格、轻微固定偏心与侧面材质渐隐。中间帧只整体移动/等比缩放；下缘遮蔽属于固定环境取景，不随进度扭曲石头。
- 文案与真实数据：未改姓名、称号、技能括号、体力、DSL、代词或尾注；读取真实API的完整内容和词元交互已回归。

## 验证

- `node node_modules/vite/bin/vite.js build`（prototype/arc）：通过；沿用已存在的classic script与同源字体提示。
- `node --test prototype/arc/tests/geometry.test.mjs prototype/arc/src/legacy-contract.test.mjs`：18/18通过。新增共享横移、阅读端点不变、构图比例及连续宽度门禁；7个桌面视口共8,442个选中路径样本含hover硬外圈，最小头栏余量14.18px。
- `node node_modules/@playwright/test/cli.js test tests/functional.spec.mjs --workers=1 --reporter=line --output=../../tmp/arc-qa-functional`（prototype/arc）：18/18通过，约1分钟，无pageerror。包含WebGL/PNG共享静态遮罩隔离、全部选择、检索、返回、焦点、词元单/双击、异步打断及纪元失败回滚。
- `node tests/capture.mjs`、`node tests/intermediate.mjs`（prototype/arc）、`node tmp/arc-lighting-extra.mjs`：九个视口两态、四主题两态、无WebGL两态和六个中间帧实际捕获；`geometry.json` 无pageerror或页面横向溢出。
- 九视口：917×849、917×866、1294×912、1912×948、1872×1086、1180×692、1180×734、675×371、371×675。手机强制旋转的物理设备没有实测，675×371仅为对应视觉尺寸。
- 浏览器为已获用户授权的临时无头Edge；不使用个人资料、不提交服务端写入，只屏蔽Live Server开发热刷新WS以防证据落盘触发重载。

## 连续帧证据与未解决风险

- 首次 `node tests/motion.mjs --repeat` 原始记录保留为 `tmp/arc-qa/composition-motion-first.json`。首次展开在212.1→712.0ms出现499.9ms真实rAF间隔，进度约.135→.998；后续还有33.3/66.7/33.4ms间隔。按活动动画窗口计算P95约66.7ms。没有Long Task记录不能排除页面、GPU、合成或调度问题；不得归咎于环境或宣布修好。
- 有/无遮罩六轮新页面交错A/B：`tmp/arc-qa/composition-mask-ab.json`。包含全部真实rAF间隔后，六轮P95均≤16.8ms；最大依次为34.7/16.8/16.8/18.3/16.9/17.6ms，第一轮34.7ms发生在p=0，无Long Animation Frame记录。没有发现遮罩持续劣化的证据，但不足以排除其所有成本。
- 后续独立重复测量 `tmp/arc-qa/motion-repeat.json`：三轮展开、返回、反向及reduced-motion未复现半秒异常；整段1100ms采样窗口的展开/返回/反向P95≤17.6ms、max≤18.3ms。整段统计含完成后的静止帧，不作为活动动画窗口或物理显示FPS认证。
- 两套测试原摘要的 `slice(2)` 误删一个真实间隔，已修为 `slice(1)`，仅排除performance.now与rAF混算的第一项。上述A/B数字来自原始样本重算，原始JSON未覆盖。499.9ms在第13项，不受该摘要问题影响。
- 两套采样负载不同：motion每帧读取徽章rect，A/B只读进度；A/B复用同一浏览器进程，不是GPU冷启动，均未记录纹理解码/GPU完成节点，visibility也仅末尾记录。不能把它们当完全等价的因果对照。
- 独立几何排查发现1920×540第一项选中hover硬外圈有既存约9px头栏侵入风险，本轮仅横移、不改变该垂直路径；不将此非标准极矮宽屏列为通过。高DPI、非Chromium、真实触摸/强制旋转和原站其他页不在本轮完整验收范围。

## 学习停顿与增量复审

- 已合并 `.github/skills/global-frontend-design/SKILL.md`、`bug-patterns.md`、`missed-cases.md` 及本原型 `AGENTS.md`。正向学习来源的主辅尺度、标题与弧面联系及暗部让位；负向复盘全余宽右推、过重空洞及用无溢出替代构图。六维分别落在层级、独立状态、物件语言、刚性运动、四主题与来源/用户/宽屏门禁。
- 已更新 `base/announcements.json` 最新日期条目。CSS改前/改后复核ARCHITECTURE §0.12：无耦合偏移三元组、无字号无关间距、无内容固定高度、无覆盖补丁/important、无小屏删功能、无`:is()` ID特异度泄漏。100dvh只限定视口材质层，不控制正文高度。
- 相对 `tmp/arc-composition-before/`，运行源码实际非空非注释为motion +3/-1、App +5/-2、CSS +3/-2，合计+11/-5，净增6。新增测试独立统计，不进入每帧运行路径；几何raw +49/-2，功能新增同层遮罩验证，帧测仅修正摘要取样。复核未引入新纹理、第二动画owner、重复helper或新业务分支。
- 全仓dirty统计为13文件+287/-89（不含未跟踪原型），混有用户原有修改，不能算作本轮收益。原型按上述备份独立对账；未回滚或清理其他变更。

## Follow-up Polish

- P3：来源遮挡区的材质修补、光照与生成图仍非逐像素一致，本轮不再改变厚薄或增加纹样。
- 本轮构图可交付复看；偶发严重帧间隔仍需要在能复现的实际浏览器中继续定位，不能用正常的后续测量覆盖异常。

---

## 历史记录：此前玉环厚薄与侧面渐隐修复

以下保留旧轮次证据；其“本轮”均指此前厚薄/材质工作，不覆盖上方当前构图结论。原始记录另存于 `tmp/arc-composition-before/design-qa.md`。

## 本轮范围与最新视觉真值

2026-09-12，仅修复本原型玉环的侧面渐隐、固定厚薄比例和同材质回退。不是全站完成或用户已认可当前审美。

- Source visual truth：`E:/重要文件/card-html/output/imagegen/ordered-space-20260912/arc-sequence.png`，浏览裁切 `(0,0,917,849)`、阅读裁切 `(0,850,917,1716)`。
- 用户新截图 `C:/Users/ADMINI~1/AppData/Local/Temp/codex-clipboard-e97e7133-014a-4878-9e47-ae04320fd8ba.png` 推翻上一轮构图放行：侧面完整露出、厚薄不自然。随后用户明确“大厚薄区别异样、只需略有厚度”，优先于单张生成图轮廓拟合。
- Implementation：`http://127.0.0.1:5500/prototype/arc/dist/index.html?theme=elegant`，真实 API 未修改。
- 状态：典雅、太平、李耳选中；同视口源/实现整图 `tmp/arc-qa/compare-browse.jpg`、`compare-read.jpg`，分别 917×849 与 917×866。局部对照 `focus-browse.jpg`、`focus-read.jpg`，侧面前后对照 `lighting-side-before-after.jpg`。
- 用户截图去除外框后近似视口 1292×906：`lighting-elegant-browse.png`、`lighting-elegant-read.png`；无 WebGL 两态 `lighting-elegant-fallback-*.png`。四主题两态 `lighting-themes-browse.jpg`、`lighting-themes-read.jpg`、原图 `lighting-*.png`，状态及控制台记录 `lighting-states.json`。
- 标准8视口两态 `viewports-browse.jpg`、`viewports-read.jpg`、`geometry.json`；1180×734 六个中间帧 `midpoints.jpg` 与 `mid-*.png` 已重新捕获。本段相对路径均相对仓库根的 `tmp/arc-qa/`（明确带 tmp 的不重复拼接）。

## 本轮 Findings 与迭代

| 发现 | 修正和复验 |
|---|---|
| P1 闭环材质铺满，旧角度渐隐被删除，左侧负空间变成明确圆洞 | 保留完整网格，恢复源材质角度映射及连续局部透明度。纹理/内外缘共同退入背景，底部新阅读弧仍可见；GPU和PNG从同一RGBA派生。首轮证据 `tmp/arc-lighting-pass1/`。 |
| P2 按生成图拟合偏心(-39,-19)/469，用户立即指出厚薄差太大 | 撤回大偏心，收至(-12,-6)/469，两条边仍严格圆；厚度极值约132–159px，最大/最小<1.21。无新旋转、无局部动画变形。被否定候选保存在 `tmp/arc-lighting-pass2/`，最终同图已重拍。 |
| P2 上轮以刚性通过替代构图判断 | 本轮分别检查暗部、轮廓、交互和两端层级；只读复核未发现新的可执行P0/P1/P2。生成图两端不相容的几何不再作为变形目标，阅读弧不宣称逐像素一致。 |

## 本轮五项必检表面

- 字体/排版：未改字体、字号、标题HTML或动态词元。源图中的生成字继续由项目真实字体承担，姓名及正文保留可读简体宋体。
- 间距/布局：未改外圆取景、身份锚点、正文位置或响应式断点；恢复暗部使左侧重新开放。小屏保持横滚身份轨；675×371只保证阅读标题可见，其余内容正常纵向滚动。
- 色彩/状态：四主题两态复看；暗主题退入暗底，浅主题退入浅底，不叠加一块不透明黑色。hover、选中、展开职责未变。
- 资产：沿用现有源材质，不重新生图。固定RGBA约710KB；回退PNG约2.46MB，仅无WebGL时加载。源修补区仍有细纹/低频光照的不完全可恢复差异，列P3，不继续加随机纹样。
- 内容：真实姓名、称号、体力、技能括号、DSL、代词及尾注未修改；检索和词元定位回归通过。

## 本轮验证与边界

- `node node_modules/vite/bin/vite.js build`：通过；保留既有classic script和同源字体路径构建提示。
- `node --test prototype/arc/tests/geometry.test.mjs prototype/arc/src/legacy-contract.test.mjs`：14/14，固定圆心偏移/圆度/刚性距离、闭环、固定VBO、全部身份边界、旧语义保留。
- `python -B prototype/arc/tests/material.test.py`：4/4，包含源RGB映射、连续alpha、左右接缝、顶部/右侧/底部可见性与1267个回退采样；回退alpha最大误差<2/255。首次普通python因未带局部依赖路径失败，已让测试与生成器一致定位依赖并按上述命令复验。
- `node node_modules/@playwright/test/cli.js test tests/functional.spec.mjs --workers=1 --reporter=line --output=../../tmp/arc-qa-functional`：17/17，57.5秒。
- `node tests/capture.mjs`、`node tests/intermediate.mjs`、`node tmp/arc-lighting-extra.mjs`：实际浏览器截图/状态核对，9个尺寸（含用户近似视口）、四主题、无WebGL两端，记录中无pageerror和横向页面溢出；只隔离Live Server开发刷新WS。
- `node tests/motion.mjs --repeat`：本次三轮展开/返回/反向，加reduced-motion；P95≤16.8ms、最大16.9ms，无Long Task/pageerror。未截帧期间采样。本次正常不抹除上轮200/233.4ms偶发长间隔，其原因仍未确证；不提供物理设备或任意负载下的流畅度保证。
- `git diff --check`、公告JSON解析通过。此次无CSS修改，无新增CSS覆盖；无业务、字体、时间线时长或身份路径改动。
- 非MD膨胀复审：运行源码实际仅3行替换，净增0（motion另有2行解释注释）；离线生成器raw +30/-8，新增材料门禁100个非空行及少量几何断言。增量主要是离线资产与独立逆解验证，不进入每帧工作、没有新动画owner。全仓dirty统计不能作本轮收益；原型未跟踪，按 `tmp/arc-lighting-before/` 比较。
- 未覆盖：真实高DPI/非Chromium/物理触摸设备，以及旧站非本原型页面；浅主题整体风格未借此重设计。阅读弧和来源两个不相容端态仍非逐像素匹配。

## 本轮学习停顿

已复读并合并全局设计Skill、bug-patterns、missed-cases和本原型AGENTS。正向：侧面暗部让位、轻微体积与独立身份；负向：把完整几何全照亮、机械追图放大厚薄差。六维门禁覆盖层级/状态/视觉语言/刚性动效/主题/响应式。公告同步合并，不把未获用户确认的参数标为审美认可。

## 上一轮历史记录（同心模型与放行判断已被本轮修订）

下文保留历史排查和性能异常，不代表当前实现仍同心或构图沿用旧通过结论；原始全文在 `tmp/arc-lighting-before/design-qa.md`。

范围：2026-09-12，本轮玉环形态、展开/返回编排及相关响应式修复。不是全站迁移完成、用户审美确认或所有设备流畅度认证。

## 视觉真值与证据

- Source visual truth：`E:/重要文件/card-html/output/imagegen/ordered-space-20260912/arc-sequence.png`。浏览裁切 `(0,0,917,849)`，阅读裁切 `(0,850,917,1716)`。
- 用户后续语义纠正优先：完整、足够圆的刚性玉环，不能翻折或像橡胶伸展。保留右侧大环 → 上方弧带/下方通栏正文；不改成侧栏详情。
- 生成图两个端态并非同一个固定徽章圆环的物理投影。因此不用其不一致的椭圆轮廓作逐点变形目标，也不将所有徽章伪装成附着雕刻。
- 本地入口：`http://127.0.0.1:5500/prototype/arc/dist/index.html?theme=elegant`。VS Code Live Server 提供 5500，真实 API 在 3000；未改服务端数据。
- Implementation screenshots：`E:/重要文件/card-html/tmp/arc-qa/917x849-browse.png`、`917x866-read.png`。典雅/太平/李耳选中，与源图同视口同状态。
- Full-view comparison：`tmp/arc-qa/compare-browse.jpg`、`compare-read.jpg`，每张将源图和实现放在同一画面。
- Focused comparison：`tmp/arc-qa/focus-browse.jpg`、`focus-read.jpg`，核对徽章、标题字形、字号、技能括号与真实尾注；裁切图外的尾注用整屏证据检查，不误报为实际裁字。
- 8 视口两端：`tmp/arc-qa/viewports-browse.jpg`、`viewports-read.jpg`、`geometry.json`。视口为 917×849、917×866、1912×948、1872×1086、1180×692、1180×734、675×371、371×675。
- 动画中间帧：`tmp/arc-qa/mid-0.05.png`、`mid-0.15.png`、`mid-0.35.png`、`mid-0.55.png`、`mid-0.75.png`、`mid-0.95.png`，1180×734。末轮页脚避让后重拍；`midpoints.jpg` 由这些文件生成。
- 四主题：`tmp/arc-qa/themes.jpg` 和 `theme-*.png`，1912×948 阅读态。最终几何端点、字体和颜色与这批主题捕获一致，后续仅修索引路径/过渡透明度。
- 以上截图由用户授权的临时无头 Edge 获取，无个人浏览器资料。测试只隔离 Live Server 开发刷新 WebSocket；截图前断言实际 mode/progress，不把文件名当状态证据。
- 所有相对证据路径均相对仓库根。旧中心线版本源码和旧 QA 保存在 `tmp/arc-rigid-before/`；更早翻折记录仍在 `tmp/arc-revision-before/`，没有删除历史失败。

## Findings 与对照迭代

| 级别/问题 | 修正与后验 |
|---|---|
| P1 旧轮廓逐点插值会翻成截面，后改中心线仍像橡胶 | 删除局部形变，完整同心圆固定顶点与 UV，仅整体平移和等比缩放。中间帧保持同一正面物件；不再以正三角面积冒充刚性。 |
| P1 静态图案不自然，物件意义没有落到实现 | 浏览与阅读消费同一完整圆。源图材料确定性重采样；阅读上弧由上移后的视口裁切形成。宽屏允许环带集中在中部，不能为铺满宽度拉扁玉环。 |
| P2 第一版选中者直线穿环心、正文提前出现在玉环下面 | 中下部徽章沿环带滑行；正文位移由玉环实际下缘派生，后段才显现。非选中索引在隐藏期间重排，接近落位再出现；页脚同时避让。最后六帧未见正文与页脚重叠。 |
| P2 只看李耳会漏掉前两枚选中项穿入头栏 | 前两枚走头栏下方的独立二次界面路径，不改石头。全部选中项连续浏览器采样和 7,236 个几何边界样本通过，含 hover 外圈的最小头栏余量 14.175px。 |
| P2 675×371 阅读索引过高，标题仅露头 | 收紧短横屏轨道留白，标题完整进入首屏；正文保持阅读字号、继续纵向滚动，不硬塞全部文字。最终 `675x371-read.png` 和浏览器标题 bottom 断言通过。 |
| P2 小屏徽章、姓名、选中点各自取轴，差约23px | 阅读身份组共享局部中心轴；浏览器记录三者中心偏差 <1px。桌面定位不受影响。 |
| P2 小横屏浏览轨左边残图/残字 | 选中项完整落在横轨起点，读取态从可见范围起点显示，保留右侧可辨识的下一项预露和横向滚动；最终小屏两态复看通过。 |

早期以“贴面/帧率正常”放行翻折、以“非退化”放行柔性中心线的结论均撤回。当前通过是建立在用户的刚性物件纠正和最终同图/中间帧比较上，不继承旧 QA 的通过结论。末轮未发现本轮范围仍需修复的确定性 P0/P1/P2 视觉或主流程问题。

## 五项必检表面

| 表面 | 核对结果与边界 |
|---|---|
| 字体/排版 | 名称和正文仍用 SimSun/Songti SC/Noto Serif SC，称号/纪元用项目明朝，规则字形保留原 owner；本轮不修改内容字体。生成图字形按用户要求由真实项目字体替代，称号笔画因此不逐像素相同。 |
| 间距/布局节奏 | 保留大环与小徽章的尺度差、左侧开放场和通栏阅读。完整同心圆替代原图不一致的曲率是明确的语义修正。小屏同 DOM 重排，标准尺寸无页面横向溢出；短横屏读长文需滚动。 |
| 色彩/状态 | 沿用典雅墨青、灰青材质、玉色焦点；四主题几何/状态职责相同。hover 不改变选择；选中徽章持续可见，非选中隐藏时不可命中。未借此重做浅色配色。 |
| 图片/材质 | 纹理来自所选图的已有干净 UV 资产，不新增随机纹样。完整圆固定 UV；无 WebGL 时用相同材质烘焙的圆形透明 PNG，消费同一姿态。图案使用真实项目 PNG。材料遮挡区无法逐像素恢复，且闭环会复用同一段纹理，列 P3。 |
| 文案/真实内容 | 姓名、称号、体力、技能来自真实 API；保留原括号、标题 HTML、DSL、代词和角色尾注。实际规则比示意图更长，不为凑画面删文字。 |

## 功能与数值验证

- `node --test prototype/arc/tests/geometry.test.mjs prototype/arc/src/legacy-contract.test.mjs`：14/14（12 个几何/渲染边界 + 2 个旧语义测试）通过。
- 8×201 进度验证圆度、同心、固定半径比 .69、闭环、归一化点对距离；622,296 圆点与 411,648 三角，0 翻面。归一化误差 <9e-16。
- 渲染调用桩捕获：1,026 个固定顶点、仅1次 STATIC_DRAW、0动态顶点上传，1,610次 draw 只改整体姿态与视口。CPU/调用桩不单独证明 GPU 外观。
- 6 个桌面尺寸×6可选中者×201进度=7,236个边界样本；含真实 CSS 中选中/hover 外圈，最小水平余量33.178px。小屏不使用这组轨道坐标。
- `node node_modules/@playwright/test/cli.js test tests/functional.spec.mjs --workers=1 --reporter=line --output=../../tmp/arc-qa-functional`：末轮17/17，58.9秒，0 pageerror。涵盖真实内容、检索/空态、选择/展开分离、全部选中者连续可见、词元单击/双击、纪元503回滚、焦点、异步打断、小横屏和无WebGL回退。
- `node tests/capture.mjs`、`node tests/intermediate.mjs`、`python tmp/compare_arc.py`：标准视口两态、同视口比较和六进度捕获完成。未将截图成本计作正常帧耗时。
- `node node_modules/vite/bin/vite.js build`、`git diff --check`、公告 JSON 解析通过。保留既有 classic script / 根目录字体由同源提供的构建提示，以及 Git 的 LF/CRLF 提示。

## 帧测结果与未解决风险

- `node tests/motion.mjs --repeat`：三轮开/关/反向及 reduced-motion，多数间隔16.7ms，P95约16.7–16.8ms，但第二轮展开出现50ms和233.4ms间隔。文档为visible，没有Long Task；不能据此称完全流畅。
- 首批重复测量另有200ms间隔，原始数据保存在 `tmp/arc-rigid-evidence/motion-first-repeat.json`；当时有证据图片处理，不能直接断言因果。最后独立测量仍出现长帧，因此未把问题归咎于截图。
- 追加 `node tmp/arc-rigid-evidence/profile.mjs`：6轮连续开/关，记录RAF回调耗时与Long Animation Frame；这次无>40ms帧间隔、无>5ms回调、无长动画帧。原始 `profile.json` 保留。偶发间隔原因尚未确证，属于需在用户实际浏览器进一步定位的风险，不作为本轮已修复事项。
- 临时无头结果不能替代真实显示器、GPU驱动、后台负载或触摸设备测量。本轮修复证明物件不变形和交互契约保留，不提供任何情况下的性能保证。
- 宽度<760px沿用可横滚身份轨和正常文流，玉环固定在顶部取景；不会播放桌面的整体玉环位移。无WebGL分支已验证两端及共享姿态，未做独立逐帧像素和GPU对比。
- 原站其他页签、账户、编辑、对局、完整词元详情仍为权威入口；已登录旧详情返回链路、本轮以外数据规模、高DPI、非Chromium和真实强制旋转设备未完整验收。

## 学习停顿与增量复审

- 已将“刚性不是非退化”“物件与可重排索引分责”“全部选中态需检查持久头栏”“正文在让出的空间里进入”合并到全局设计 Skill、bug-patterns 和 missed-cases；没有追加同义规则。
- 六维：保持索引/阅读层级；区分hover/选择/展开/定位；真实玉材与身份图案分责；固定物件及反向路径；四主题同语义；小屏重排与短横屏可达性。
- 本轮运行源码按非空非注释统计：motion.js +53/-79，App.jsx +26/-11，styles.css +10/-9，合计+89/-99，净减10行。保留唯一几何owner、同一状态与旧词元系统，没有新增第二套页面或滚动引擎。
- 新增验证只在测试/临时证据中运行：刚性/边界、17项功能、来源材质离线烘焙、帧测。降级PNG约2.7MB，仅无WebGL分支加载。构建产物、公告和文档不混入运行代码收益。
- [x] 公告合并更新；CSS修改后复核ARCHITECTURE §0.12；无!important/覆盖补丁；保留所有无关dirty修改。
- [x] 本地预览保持可访问，未关闭或重启用户后端。

## Follow-up Polish

- P3：材质隐藏区域和内外缘光照无法从生成图精确恢复，可在有独立无字材质时替换，不再改变刚性几何。
- 用户实际浏览器若再次出现停顿，沿保留的帧测异常检查渲染/合成及调度，不能用新一轮平均值覆盖旧异常。
