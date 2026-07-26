# 全站代码清理计划

> 状态：首轮低风险清理已完成并验证  
> 创建日期：2026-07-26  
> 覆盖仓库：`card-html` 前端、同级 `backend-project` 后端  
> 默认强度：中等清理审查；高风险协议、数据和架构变更单独确认

## 1. 目标

这轮清理的目标不是单纯缩短文件，也不是重写成新的框架，而是：

1. 同一业务语义只保留一个权威 owner，其他入口消费它。
2. 删除能够证明无消费者的死代码、死样式、无效导入、未消费 token 和旧补偿路径。
3. 收敛 CSS 覆盖链、重复状态定义和 `!important` 竞争，同时保持当前最终视觉结果。
4. 收敛前后端对区域、槽位、日志、房间成员关系等相同概念的平行解释。
5. 把高风险兼容逻辑限制在明确边界，不在普通运行时继续扩散。
6. 每批都取得真实净删收益，并以实际入口回归，而不是只通过静态搜索判断成功。

## 2. 非目标

以下内容不混入本轮普通清理：

- 不借清理改变视觉风格、页面信息架构或用户操作逻辑。
- 不改变程序文档、词元、权限、对局状态的业务含义和存储格式。
- 不升级 Foundation、Socket.IO、Express、Mongoose 等依赖。
- 不引入 React/Vue、打包框架迁移、全站懒加载或新的缓存层。
- 不为了拆文件而拆文件；如果只移动代码、没有减少 owner 或真实复杂度，不计清理收益。
- 不把 Markdown、注释和空行删除计入收益。
- 不删除旧在线协议字段，除非先建立协议版本与客户端截止线。
- 不清理独立的 `html-editor` Python 工具仓库；它不是当前网站运行时的一部分。
- 不重写 Git 历史。若要从历史中彻底清除依赖或密钥，另立高风险操作计划。

## 3. 当前基线

### 3.1 工作树

- `E:\重要文件\card-html`：工作树 clean。
- `E:\重要文件\backend-project`：工作树 clean。
- 实施前再次记录 `HEAD`、staged/unstaged 状态和真实代码行基线；后续只统计基线之后的变化。

### 3.2 前端体量与信号

排除 `Foundation-Sites-CSS`、`node_modules`、字体和生成数据后：

| 项目 | 当前规模 |
|---|---:|
| JavaScript | 约 24,725 行 / 140 个文件 |
| CSS | 约 9,100–11,300 行 / 66–67 个文件 |
| HTML | 约 1,440 行 / 13 个文件 |
| `!important` | 约 135–137 处 |
| `@media` | 约 23–25 处 |
| 主入口静态 import | `main_entry.js` 约 139 项 |

大文件热点：

- `editor/scripts/panel.js`：约 2,090 行。
- `editor/scripts/relation_graph.js`：约 929 行。
- `editor/styles/editor.css`：约 962 行。
- `style/token_detail.css`：约 589 行。
- `style/login.css`：约 494 行。
- `game/scripts/ui/inspector.js`：约 493 行。
- `game/scripts/core/models.js`、`online/sync_manager.js`、`online/room_ui.js` 均超过 400 行。

精确复制检测只发现约 132 行 CSS 重复，占总扫描代码约 0.35%；JavaScript 未发现达到 8 行 / 60 token 阈值的逐字复制。因此主要问题是**语义 owner 重复和覆盖链**，不能靠复制检测器或批量合并文本解决。

### 3.3 后端体量与仓库卫生

后端实际位于 `E:\重要文件\backend-project`，由 `card-html-backend.code-workspace` 引用：

| 项目 | 当前状态 |
|---|---:|
| 实际业务 JS | 约 3,016 行 / 11 个文件 |
| `src/routes/index.js` | 约 1,494 行，混合账号、审核、头像、程序、词元、日志和权限路由 |
| `src/app.js` | 约 268 行，其中 Socket.IO 房间接线约 204 行 |
| Git 跟踪的 `node_modules` | 2,995 个文件，约 21.21 MiB |
| Git 跟踪的 `.env` | 1 个 |
| Git 跟踪的上传头像 | 3 个 |

`.gitignore` 已包含 `node_modules/`，但已跟踪文件不会自动退出索引。`.env` 内容未读取；按潜在密钥已进入历史处理。

## 4. 权威 owner 矩阵

清理前先按下表确认保留实现，禁止新增平行体系：

| 语义 | 保留 owner | 需要重点排查的平行路径 |
|---|---|---|
| 页面启动与 partial 时序 | `startup_seed.js`、`include_loader.js`、`app_bootstrap.js` | 各模块自建 DOM-ready/partial-ready helper |
| API 请求 | `window.endpoints.requestJson` | 局部 fetch wrapper；保留确有特殊 401/header/静态资源语义者 |
| i18n | `function/i18n/i18n.js` | 局部 `t/tr` 仅在全局 API 不支持其 fallback 时保留 |
| overlay / 菜单 / modal | `CardUI.Manager.Controllers.overlay` | 局部 z-index、父容器撑高和重复关闭逻辑 |
| 输入、按钮、分段组 | `buttons.css`、`ui_controls.css`、`custom_select.*` | 页面专属 hover/focus/active/disabled 基础实现 |
| 动态 HTML 扫描 | `replace_common.js` + 各目标 replace 模块 | 重复观察器、防重复标记、单击/双击绑定 |
| 程序阅读渲染 | `function/summon/program_panel.js` 具名 export | 无消费的全局 renderer/data 兼容对象 |
| 编辑器 AST 与事务 | `editor/scripts/data.js`、`panel.js` 事务路径 | 草稿与程序编辑的重复状态、旧模式入口、公开兼容 API |
| 词元管理 | `tokensAdmin.state/api/schema/render` | 详情、日志、搜索里的局部格式化和失败处理 |
| 权限管理 | `permissions api/render/logs` | 搜索、日志、角色/权限编辑的局部重复 owner |
| 时间格式 | `function/admin/time_fmt.js` | 词元详情等局部绝对时间格式化 |
| 对局模型位置 | `Game.Models.resolveAreaLocationByPath` 等模型 API | Controller、MainRenderer、CardViewer、CardMoveTargets 各自解析区域/槽位 |
| 对局移动 | `Models.moveCardToArea` + `Controller.dispatch` | 拖拽、右键、窗口、远端同步各自写模型移动逻辑 |
| 对局渲染 | `main_renderer` 与专用 renderer | fixed import 顺序下的 `safeRender` / Events fallback |
| 在线状态 | `RoomClient`、`SyncManager`、`SyncBroadcaster` | ready 补偿事件、未接通的全量同步链、重复日志组装 |
| 服务端房间状态 | `GameRoomService` | Socket gateway 重复离房/成员清理与 service 自动离房 |
| 程序文档服务端校验 | `services/programPanelDocument.js` | routes 内重复 clone/转换/派生 helper |

## 5. 实施阶段

每个阶段独立提交、独立验收。下表收益是只读审计区间，不是强制删行指标；若证明某候选有真实消费者，直接保留。

### Phase 0：仓库卫生与安全边界

目标：先隔离不应进入 Git 的依赖、密钥和运行时用户文件，不与业务清理混成一个提交。

计划：

1. 后端用 `git rm --cached` 停止跟踪 `node_modules`，不删除本机依赖目录。
2. 停止跟踪 `.env`，补充 `.env.example` 所需键名但不复制真实值。
3. 把已经跟踪的 `.env` 视作已泄露：列出需要人工轮换的数据库、JWT 等凭据类型，但不读取或回显其值。
4. 在确认服务器头像备份和部署挂载路径后，停止跟踪 `uploads/avatar/*`；上传目录仅保留 `.gitkeep` 或运行时创建逻辑。
5. 验证干净克隆能通过 `npm ci` 重建依赖，服务器上传目录能独立存在。

用户可见目标：运行时应无变化。若上传目录处理错误会影响头像，因此 uploads 必须在备份/部署策略确认后单独执行。

收益口径：2,995 个依赖文件、约 21.21 MiB 退出当前 Git 索引；不计 JS/CSS/HTML 净删行数。历史仓库体积不会因此自动缩小。

停止线：没有凭据轮换方案、没有头像备份、生产依赖当前 Git 中的 `.env` 或 uploads 时暂停对应项。

### Phase 1：前端确定性死代码与无效声明

目标：只处理能够证明无消费者或被同块立即覆盖的低风险候选。

候选：

- 死样式：`.btn--mt-2`、`.panel--page(.show)`、`.game-inspector-section-title`。
- 未消费 token：cards/main-perspective/summary-roles/processing-area/tokens/theme 中已核实无消费者的变量。
- `token_detail.css` 中同一/更早断点已生效或同块立即覆写的声明。
- `ui_controls.css` 中重复成员和被后续 owner 完整覆写的 `.setup-click-toggle` 基础声明。
- `editor.css` 中 relation graph search 同时直写 width 又通过 token 读取的重复来源。
- 无引用 partial 标记：设置弹窗中的两个空 message 节点与无消费 id。
- `force_landscape.js` 的无消费 `window.__flScroll`。
- `preload/manager.js` 改为消费既有 ready owner；只有净删成立才执行。
- 词元详情局部时间格式改为消费 `time_fmt`；保持语言和失败回退一致。

预计净删：CSS/HTML/JS 合计约 65–85 行。

用户可见目标：应无变化。

验证入口：三个独立 HTML 入口、三套主题、标准视窗；程序、词元详情、按键设置、对局设置、Inspector 与关系图基本路径。

### Phase 2：固定启动顺序后的兼容边界清理

目标：生产 import 顺序已经明确时，删除只为“模块可能尚未加载”保留的无效 fallback；显式兼容承诺继续保留。

候选：

- `game_main` 的 Controller→Core fallback。
- `main_renderer` 的 Controller→Events fallback。
- role list、CardViewer、Inspector 对已先加载 `safeRender` 的手写 fallback。
- `sync_broadcaster` 在 SyncManager 已先导入时仍注册的 ready 补偿事件。
- 无消费者的旧 `data-key`。
- `token_detail_entry.js` 中已核实对详情页无作用的 4 个副作用 import。
- `program_panel.js` 中无仓内消费者的 `window.programPanelData` 与 `ProgramPanelRenderer` 兼容对象；实施前再确认没有外部页面或控制台脚本依赖。
- 编辑器公开对象只保留真实跨模块入口；此项单独提交，不能与低风险导入清理混做。
- `tooltip.js` 的 no-op compatibility layer 由架构文档明确承诺，本阶段保留。

预计净删：约 55–80 行；若外部兼容边界不能证明安全则低于此区间。

用户可见目标：应无变化。

验证入口：主站首次加载、登录页、词元详情页、程序阅读/编辑闭环、草稿与关系图、对局启动与主题切换。

### Phase 3：CSS 状态与组件 owner 收敛

目标：组件文件维护结构和交互状态，主题文件只维护主题 token；保持当前最终 computed style，而不是切回“理论默认值”。

候选：

- `theme.css` 与 tokens section/kv/log/summary 的重复状态定义。
- `modals/base.css` 与 theme 的 success/error message 双 owner。
- role summary、treatment container、equipment viewer 的基础布局与专属规则双 owner。
- `ui_controls.css` 的长输入组成员集合；只有新增定义行数小于删除行数、且 HTML 不增添大量样板类时才抽象。
- `!important` 按文件和状态逐一检查：先比较 specificity、加载顺序和 computed style，不做全局替换。
- reduced-motion、`.hidden`、Cropper/vendor 覆盖以及确有高优先级语义的规则默认保留。

预计净删：约 35–70 行，并减少约 8–20 个不必要 `!important`；删除 `!important` 本身不计行数收益。

用户可见目标：若保留当前最终 computed value，应无变化。

必须先确认的可见选项：

1. 弹窗成功/错误提示是保持当前 theme 覆盖后的颜色，还是改回真正消费 `--toast-*` token 的颜色。
2. 词元 KV hover 深浅和编辑框阴影是保持当前最终值，还是采用组件原定义。

验证入口：浅色/深色/典雅主题；modal success/error；词元 hover/edit；角色摘要 hover；判定区拖放；装备查看器；键盘 focus、disabled、active 与 open 状态。

### Phase 4：管理面板、词元详情与编辑器 owner 收敛

目标：处理语义重复，不因大文件而强制拆分。

候选：

- 按键设置的 HTML 行与 `ACTIONS`/editor key action 元数据双 owner；只有生成器真实净删时执行。
- tokens detail、permissions logs 的时间、日志状态、筛选输入共享已有 owner。
- 程序与草稿编辑器的公开 API 收窄、死状态清理。
- 审查 `panel.js` 旧程序编辑方式、旧选择状态和已迁移兼容字段；删除前必须以当前 Word 式文档编辑路径逐项证明无消费。
- `relation_graph.js` 只删无读取状态和无消费公开入口，不改变图布局算法。
- API/localStorage/i18n 看似重复但失败语义不同者保留；不机械抽 wrapper。

预计净删：约 25–60 行。更大的编辑器收益需要第二轮调用链审计后再估算。

用户可见目标：应无变化。

验证入口：

- 程序页 Shift+F8：输入、拆段、标题、缩进、词元、词条、折叠、撤销/重做、保存、关闭。
- 草稿页：输入/输出、搜索中文/拼音/首字母、结构树编辑/拖拽、属性、推荐、关系图。
- 词元页：五集合、全选/全不选语义、搜索、详情、编辑、删除、创建、日志、前往。
- 权限页：搜索、部分/完全、角色、权限、密码、日志筛选。

### Phase 5：对局区域与槽位解析单一 owner

目标：解决 game 子系统最大的平行 owner。

当前重复位置：

- `game_controller.js`：模型区域与槽位解析。
- `main_renderer.js`：drop area id 解析。
- `card_viewer.js`：viewer source/area 解析。
- `card_move_targets.js`：模型路径、DOM zone 与动画锚点解析。

设计：

1. 保留 `Models.resolveAreaLocationByPath()` 作为规范模型路径 owner。
2. 仅在真实可净删时增加一个薄的 UI identifier → `{ area, slotIndex }` 归一化入口。
3. 动画模块只解析 DOM zone/锚点，不再决定模型归属。
4. 新增约 25–35 行必须删除至少 100–130 行，预计净删 65–95 行；若 `M <= N` 则停止抽象。

风险：中高，整批独立提交，不逐文件临时迁移。

用户可见目标：应无变化。

验证入口：手牌、牌堆、弃牌堆、处理区、判定区、四装备槽；同区排序、满槽拒绝、槽位顶开；角色/区域 CardViewer；拖拽、右键和按钮移动；动画起终点与移动日志。

### Phase 6：对局渲染、日志与拖拽终态

候选：

- 删除主题切换的重复 `updateUI()`，术语颜色刷新 owner 保留一次完整渲染。
- 当前角色与摘要角色的血量文本、`hp-changed` 动画共用 `_RoleUtils`。
- MoveLog 拥有“移动前快照 + 成功后提交”，本地和远端共同消费；移动失败不得写日志。
- 拖拽 `cancelDrag` / `finishDrag` / 异步检查只提取完全相同的终态清理；收益不足或入口难覆盖时暂缓。

预计净删：约 35–60 行。

风险：中至高。拖拽终态收益偏小，放在最后并允许因风险提前停止。

验证入口：首次渲染不误播血量动画、真实扣血播放、切视角不误播；成功/拒绝/无目标/Viewer 中关闭/连续拖拽；本地与远端日志一致。

### Phase 7：后端房间与 Socket owner 收敛

目标：Socket gateway 管连接/广播，`GameRoomService` 管内存房间状态。

候选：

- 创建、加入、主动离开和断线中的重复“离开旧房间 + 通知成员”。
- `GameRoomService.joinRoom()` 与 Socket 层的双重自动离房。
- 离房与换视角中的 perspectives 清理。
- routes 与 program document service 内重复 `clonePlain` 等小 helper。

预计净删：约 30–50 行。

用户可见目标：应无变化。

验证入口：双客户端创建、加入、切视角、旁观、开始、主动离开、断线、解散、重新加入；房主迁移和成员列表必须一致。

### Phase 8：条件性协议与架构阶段

以下候选不进入普通清理，必须另行确认：

- `pushFullState → syncFullState → game:sync-state` 当前没有生产调用，但晚加入者可能仍需要权威全量状态；先决定接通同步或取消晚加入恢复，再删除整链。
- `RoomClient.updateConfig → room:update-config` 是否保留取决于房间配置协议。
- `equipArea.childAreas`、`playerData.equipSlots`、旧 `equip:N` 路径只在恢复边界兼容读取，建立协议版本/截止线前不删。
- `health/healthLimit` 与 `hp/maxHp` 双字段、`_originalData` 透传属于网络 shape，需协议版本确认。
- 拆分 `routes/index.js`、Socket gateway 和大型 editor 文件属于架构隔离；只有能消除 owner 或显著缩小回滚面时执行，不计净删收益。

## 6. 每批工作流

1. 记录基线：`git status --short`、`git diff --shortstat`、当前提交。
2. 列入口、现有用户行为、保留 owner、候选删除路径。
3. 搜索 HTML、动态 include、i18n、帮助、快捷键、权限分支、在线同步和仓外入口。
4. 先算新增/删除真实代码行；新增共享 owner 必须满足 `删除 M > 新增 N`。
5. 修改原定义并删除失效路径，不追加覆盖层。
6. 运行静态校验和对应入口浏览器回归。
7. 若发现用户可见结果改变，停止并给出具体选项，不自行选择。
8. 更新 cache query、帮助、i18n 和公告，仅限该批确有用户可见或资源变更时。
9. 达到默认约 200 行真实净收益再做一轮完整汇报；低于阈值继续搜索，除非候选枯竭、风险升高或用户要求暂停。

## 7. 验收矩阵

### 7.1 静态校验

- 所有前端与后端 JS 执行 `node --check` 或等价语法检查。
- 所有 JSON 重新解析。
- `git diff --check`。
- `npx vite build`，并确认三个 HTML 入口的资源引用有效。
- 后端 `npm run test:program-panel`。
- 重新运行重复检测和未引用扫描，但不把工具结果直接当删除依据。

### 7.2 浏览器尺寸与主题

- `371x675`、`1180x692`、`1180x734`、`1872x1086`、`1912x948`。
- 浅色、深色、典雅主题。
- 强制横屏下功能完整，不隐藏正常模式入口。
- hover/focus/active/disabled/open/locked 不改变控件几何尺寸。

### 7.3 网站入口

| 入口 | 检查点 |
|---|---|
| 登录页 | 登录、注册、后端切换、主题、语言、小屏一视窗 |
| 程序 | 阅读折叠、动态词元、编辑闭环、保存与关闭后几何不跳变 |
| 技能 / 牌库 / 将池 | 搜索、复制、动态词元详情与双击定位 |
| 草稿 | 输入预览、元素搜索、树、属性、拖拽、推荐、关系图 |
| 词元 | 五集合、全选/全不选、拼音搜索、CRUD、详情、日志、前往 |
| 权限 | 首屏密度、搜索、模式、角色/权限/密码、日志筛选 |
| 对局设置 / 在线 / 牌桌 | 设置、双客户端房间、所有牌区移动、Viewer、动画、同步、日志 |
| 词元详情独立页 | 不同词元类型、来源返回、程序关联、日志、主题与帮助 |

## 8. 收益账规则

最终收益只统计本轮新增/删除的非空非注释 JS/CSS/HTML 行：

| 模块 | 新增 | 删除 | 净收益 | 保留 owner | 用户可见差异 |
|---|---:|---:|---:|---|---|
| 每批实施后填写 |  |  |  |  | 目标零变化时明确写“已确认无变化” |

另行报告但不计代码行收益：

- Git 退出索引的 vendor、依赖、上传文件数量与体积。
- `!important`、重复 owner、全局变量和兼容分支数量变化。
- 只移动文件、增加测试和规划文档的行数。

## 9. 停止线与回滚边界

出现任一情况立即停止当前阶段：

1. 工作树出现与当前批无关的用户修改。
2. 候选会改变用户可见行为，而用户尚未选择结果。
3. 需要修改数据库文档、API shape 或在线协议，但没有迁移/版本计划。
4. 新 helper 的新增行数不小于可删除行数。
5. 静态校验、标准入口或主题/尺寸回归失败。
6. 只有“看起来像重复”而无法证明生命周期、失败语义或消费者一致。
7. 低风险候选枯竭，下一项进入中高风险且尚未确认。

回滚单位：Phase 0 仓库卫生、CSS owner、编辑器公开 API、对局 resolver、拖拽终态、后端房间 owner 分别独立提交；任一真实入口失败时整提交回滚，不追加兼容补丁掩盖失败。

## 10. 首轮执行结果

本轮已完成：

1. Phase 1 中能够证明无消费者的死样式、未消费 token、死状态、无效导入和空节点清理。
2. Phase 2 中不收窄公开 API 的固定顺序 fallback 清理；`ProgramPanelRenderer`、`TimeFmt`、`CardEditor.Panel` 与 tooltip 无显示兼容层继续保留。
3. 对局主题切换只保留一次完整界面刷新；按键设置行改为消费快捷键元数据。
4. 前端 JS/CSS/HTML 非空非注释真实代码新增 57 行、删除 257 行，净删 200 行；缓存版本替换不计收益。
5. 后端 2,995 个 `node_modules` 文件已退出 Git 索引，本机依赖目录保留；`.env` 与上传头像未动。

验证已覆盖 JS 语法、JSON 解析、diff 格式、未压缩 Vite 构建、程序文档测试，以及程序折叠/编辑、按键设置、草稿关系图、词元日志、权限列表、对局设置与开局等真实入口。浅色、深色、典雅主题和 `371×675`、`1180×692`、`1912×948` 视窗已检查；触摸设备自动触发的强制横屏仍需真实设备补测。

后续阶段继续按 Phase 3 及之后的风险边界执行。Phase 0 的 `.env` 与 uploads 仍等待凭据轮换和部署备份方案，不在未确认时处理。
