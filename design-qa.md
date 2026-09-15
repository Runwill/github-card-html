# Design QA — 草稿页几何工作台重设计

- source visual truth path: `C:\Users\Administrator\.codex\visualizations\2026\08\22\01a02a56-009d-77e0-a798-e114c22eba29\draft-redesign-concepts\ritual-axis-grid.png`
- implementation screenshot paths: `C:\Users\Administrator\.codex\visualizations\2026\08\22\01a02a56-009d-77e0-a798-e114c22eba29\draft-redesign-qa\editor-fixed-1912x948.png`、`relation-fixed-1912x948.png`
- regression screenshot path: `C:\Users\Administrator\.codex\visualizations\2026\08\22\01a02a56-009d-77e0-a798-e114c22eba29\draft-redesign-qa\relation-bug-current-1912x948.png`
- viewport: `1912×948`
- state: 典雅主题；编辑器为空结构与关系图真实数据两种互斥视图分别验收

## Findings

- P0 / P1 / P2 已清零；关系图标题遮挡和空状态伪结构两项回归已修正。
- 字体与排版：工具标题继续使用主题阅读字体，输入、按钮和高密度列表保持清晰的界面字体；没有把生成图中的假字形或示意文案写入动态内容。
- 空间与节奏：工作台扩展到页面可用边界；模式切换器回到编辑器与关系图共同消费的独立布局行，两种视图的标题、状态与工具均不再相交。输入/预览保持等宽上层主区，下层元素库、结构树、属性/日志比例稳定。
- 颜色与 token：边框、表面、选中与焦点全部消费既有主题变量；浅色、深色、素雅、典雅保持同一状态语义，没有引入独立硬编码配色。
- 图形与图标：空结构只显示“暂无结构”，没有菱形、轴线、节点或其它伪造图案；关系图只在真实关系数据视图中绘制。用户指出的角花也已从目标中排除。
- 内容：保留现有输入、实时预览、结构树、属性、日志和关系图数据 owner；参考图把关系图放在编辑视图中央，本实现保留真实的“编辑器 / 关系图”互斥模式，属于有意的产品约束偏差。

## Comparison history

- 回归 P1：把共享切换器绝对定位进编辑器标题层后，关系图标题、状态和页签发生覆盖；同时把参考图“已有结构”的关系轴错误搬到空状态，造成伪结构。修复后切换器恢复真实布局占位，空状态恢复纯文字。
- 复核 P1：上一版虽保留真实功能和响应式，但整屏工作台被额外留白缩小。工作台近满幅占屏的修复保留；随后尝试的“切换器并入标题层、空状态恢复关系轴”因语义和跨视图回归被撤销。
- 用户目标修订：参考图四角的仿古角花不承担功能或层级，按用户要求删除；结构线与节点只在真实关系图中保留，不进入空结构状态。
- 首轮 P1：原草稿页所有区域使用相近细框并列，主次弱且接近办公表单。修复后建立“输入/预览主区 → 连续编辑工作面”的两级阅读顺序，并以同一几何边界系统连接三个编辑栏。
- 首轮 P2：原模式切换使用圆角分段按钮，悬浮与选中缺少当前站点的几何语言。修复后用常驻线条和原位菱形表达 selection，hover 只连续改变颜色和轻表面，不改变 transform。
- 首轮 P2：元素库每项带独立卡片边界，和参考图的连续工具轨不一致。修复后改为扁平行、细分隔与局部左侧状态线，仍保留拖拽和键盘入口。
- Post-fix visual evidence: `editor-fixed-1912x948.png` 与 `relation-fixed-1912x948.png`；回归证据 `relation-bug-current-1912x948.png`。

## Interaction and responsive evidence

- `编辑器 ↔ 关系图` 双向切换成功；空结构 DOM 仅一个文本节点，关系图标题、状态、工具组和共享切换器 rect 均不相交。
- 页签 hover 连续采样为基态、初段、中段和终态颜色渐变，四帧 transform 始终为 `none`；输入 focus 前后 rect 完全一致，只增加内描边和轻表面反馈。
- 标准视口 `371×675`、`1180×692`、`1180×734`、`1872×1086`、`1912×948` 分别覆盖编辑器与关系图；两种状态均无文档溢出、局部遮挡，关系图工具始终包含在 toolbar 内。
- `371×675` 下输入与预览改为纵向排列，编辑工作面改为上方双栏、下方属性区；功能入口没有因草稿页样式被隐藏。
- 浅色、深色、素雅、典雅四主题分别读取到对应文字、表面和边框 token；没有主题回退或新增 HTML/CSS 错误。

## Follow-up polish

- P3：真实草稿有结构节点时，可继续观察长标签、深层嵌套与属性行在最窄视口中的密度；当前空状态和加载完成后的元素库已通过。
- P3：in-app Browser 未触发真实设备的 `force-landscape` 类，已验证普通 `371×675` 与 token 的静态换轴定义，真实手机旋转仍需设备复测。

final result: passed

---

# Design QA — 头栏状态一致性修复

- source visual truth path: `E:\重要文件\card-html\output\imagegen\new-site-celestial-study.png`
- implementation screenshot path: `E:\重要文件\card-html\output\design-qa\header-1487x1058-regression-fixed.png`
- comparison path: `E:\重要文件\card-html\output\design-qa\header-comparison-regression-fixed.png`
- state: 典雅主题、真实后端数据、完整权限导航
- scope: 头栏比例、选中反馈、将池首屏边界、草稿工作区边界

## Verdict

- P0 / P1 / P2 回归已清零。
- 生产约束优先于生成图的绝对高度：头栏在 `1912×948` 为 60px，不再按宽屏继续长到 90px；导航的宋体、铜色层级、单层结构和菱形选中语义继续保留。
- 菱形只跟随页签 selection 切换，不再消费指针位置；头栏内外移入移出时 transform 不变。

## Visual evidence

- 将池前后对照：`E:\重要文件\card-html\output\product-audit\header-regression-20260825\character-before-after.png`
- 草稿前后对照：`E:\重要文件\card-html\output\product-audit\header-regression-20260825\draft-before-after.png`
- 修复后将池：`E:\重要文件\card-html\output\product-audit\header-regression-20260825\03-character-watermark-after.png`
- 修复后草稿：`E:\重要文件\card-html\output\product-audit\header-regression-20260825\04-draft-no-overflow-after.png`

## Interaction and responsive evidence

- 标准视口：`371×675`、`1180×692`、`1180×734`、`1872×1086`、`1912×948`。
- 五组视口均无横向溢出、草稿文档级纵向滚动、草稿与固定底栏重叠或选中线裁切。
- `1912×948`、`1872×1086`、两组 1180 桌面视口头栏均为 60px；`371×675` 浏览器窄屏布局为 43.72px。
- 首尾页签均可滚入导航可视区；程序、技能、牌库、将池、草稿、词元、权限和对局全部使用同宽选中线，轨道边距承担首尾防裁切，不再缩短首尾标记。
- 页签切换期间采样的选中标记位移单向；在头栏多点移入移出前后，菱形 transform 完全一致。
- 浅色、深色、典雅主题通过真实菜单切换，最终恢复典雅主题。
- 将池首个水印未裁切边界位于头栏下方；草稿工作区底部位于固定底栏上方。

## Content and accessibility guardrails

- 未改写接口返回的技能、称号、动态 HTML 文本或技能名括号。
- 导航与检索使用覆盖简体的宋体栈；纪元继续使用原站艺术字体。
- 选中反馈为持续状态，hover 只改变文字色与微光；键盘焦点仍可见。
- hover 与 press 均不移动页签文字，只用同一铜色与轻微微光反馈；菜单入口使用侧栏语义图标，并通过 `aria-expanded` 与方向翻转表达开合。
- reduced-motion 继续保留选中状态，只取消不必要的过渡。

## Residual test gaps

- in-app Browser 不能模拟真实 `pointer: coarse`，因此 `371×675` 验证了窄屏布局和 DOM 几何，但未在浏览器中触发 `force-landscape` 的旋转重构；该 CSS 分支已静态检查其视觉轴 token。
- 当前页面已有后端/数据控制台错误不属于本轮头栏回归；本轮相关交互和布局没有新增控制台错误。

## 2026-08-26 evidence

- 修改前程序页签：`E:\重要文件\card-html\output\product-audit\header-controls-20260826\02-program-active-before.png`
- 修改后程序页签：`E:\重要文件\card-html\output\product-audit\header-controls-20260826\03-after.png`
- 菜单打开状态：`E:\重要文件\card-html\output\product-audit\header-controls-20260826\04-menu-open.png`
- `1180×692` 下逐项激活八个页签，选中线均为 69px、文字 opacity 均为 1，首尾无裁切。
- 浅色、深色、典雅主题覆盖 `371×675`、`1180×692`、`1180×734`、`1872×1086`、`1912×948`；未出现文档横向溢出。真实手机横向视觉视口另以 `675×371` 检查。
- 选中线使用 `300ms var(--ease-smooth)`，菱形使用 `340ms cubic-bezier(.22, .7, .28, 1)`；二者只保留轻微错峰并单向缓出，不再越位回弹。真实页面最早可见尾帧的相对位移依次为约 `1.46px → 0.53px → 0.08px → 0`，向左切换时菱形始终位于目标同一侧。二者共享唯一目标坐标，没有第二套定位计算。
- 在用户截图宽度 `958px` 下，菜单—程序与程序—技能的视觉空隙分别为约 `31.53px`、`31.55px`；其余标准尺寸两处空隙分别约为 `21.8/21.9px`、`25.1/25.1px`、`39.1/39.1px` 和 `60/60px`，均由同一导航间距 token 推导。

final result: passed

## 2026-08-26 检索框局部回退

- 技能与将池检索框恢复为正文内的 sticky 展开式操作带，不再占用头栏 actions；两页继续复用唯一输入 DOM，并保留真实筛选与输入值同步。
- 真实指针验证了收起、约 1.2 秒展开、轻抬终态与移出收回；展开后在 `371×675`、`675×371`、`1180×692`、`1912×948` 均完整落在视口内且无文档横向溢出。
- 浅色、深色、典雅主题分别读取到对应的表面、正文、边框与 placeholder 颜色；最终恢复典雅主题。
- 视觉证据：`E:\重要文件\card-html\output\product-audit\header-motion-20260826\06-old-search-restored.jpg`。

## 2026-08-26 菜单图标开合重设计

- 删除整枚图标的 `scaleX(-1)` 镜像；关闭态三横线在原位过渡成打开态关闭符号，中线收短、上下两线旋转合拢，240ms 单向缓出。
- `371×675`、`675×371`、`1180×692`、`1912×948` 下按钮与图标中心不移动、笔画完整包含于按钮盒，文档无横向溢出。
- 真实菜单开关、快速反向与三主题已覆盖；reduced-motion 分支静态确认同时取消容器和两条伪元素的过渡。最终 `aria-expanded=false`，三条笔画全部回到关闭态。
- 视觉证据：`E:\重要文件\card-html\output\product-audit\header-motion-20260826\07-menu-closed.jpg`、`08-menu-open.jpg`、`09-menu-redesigned.jpg`。
