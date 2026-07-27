# Agent 通用指引

本仓库的 AI 辅助开发规则统一存放在 `.github/` 目录下，所有 agent 均应遵守，不限于 Copilot。

## ⚠️ 每次变更后必须执行

完成任何用户可见的变更后，**立即**：

1. **更新 `base/announcements.json`** — 在最新日期条目中合并或追加变更项（详见 `ARCHITECTURE.md` §0.8 公告写法规范）
2. **读取 `ARCHITECTURE.md` §0.12** — 若涉及 CSS 修改，逐条检查反模式清单

这两项是**强制步骤**，不是可选建议。遗漏公告更新 = 任务未完成。

## ⚠️ 经验库自检：强制停顿点

**何时必须停顿**：当修复方案确定并通过验证后，**立即停下来**执行以下判断，不继续处理下一个问题：

1. **判断是否为"非平凡 bug"**（满足任一条件即为非平凡）：
   - 排查路径走过 2 个以上错误假设才定位到真实根因
   - 根因在架构层（如 CSS 优先级、设计语义、模块边界）而非表面问题
   - 用户提供了关键排查方向，而 agent 此前未自行想到
   - 涉及 `!important` 的使用或删除
   - 涉及选择器优先级、主题覆盖、样式迁移等技术债

2. **若是非平凡 bug**：
   - 立即阅读 `.github/agent-experience/bug-patterns.md` 和 `missed-cases.md`
   - 判断是否需要补录经验条目
   - 若需要补录，**在继续下一个任务前完成补录**

3. **若不确定是否为非平凡**：
   - 先记录到临时笔记，任务结束后统一判断
   - 不要因为"看起来简单"就跳过判断

**为什么需要强制停顿**：
- 避免"修完就忘"：定位完成时是经验最鲜活的时候，延迟判断会丢失关键细节
- 避免低估问题严重性：表面简单的样式问题可能涉及架构层面的优先级冲突
- 避免等用户提醒：经验库自检是 agent 的主动职责，不是被动响应

## ⚠️ 前端设计反馈：强制学习停顿点

用户明确评价某个前端设计“好 / 不好 / 以前更好”，以截图指出视觉差异，或拿站内既有设计说明期望取向时，不论是否构成 bug，都必须在该问题修正并验证后、继续下一个问题前停顿：

1. 同时分析负面问题和正向范例；不能只记录报错或技术根因。
2. 从信息层级、交互状态、视觉语言、动效语义、主题和响应式六个维度提炼可迁移原则。
3. 设计原则写入 `.github/skills/global-frontend-design/SKILL.md`；技术根因写入 `bug-patterns.md`；漏验或未主动总结写入 `missed-cases.md`。
4. 已有同类规则时合并改写，不追加同义条目；一次性偏好不得冒充全局原则。

详细流程以 `.github/copilot-instructions.md` 的“前端设计反馈学习”与全局前端 Skill 为准。不得等用户再次要求“记录下来”才执行。

## 必读文件

| 文件 | 内容 |
|------|------|
| `.github/copilot-instructions.md` | 全局开发规则、CSS 修改检查清单、变更后流程、经验库自检触发条件、汇报规范 |
| `ARCHITECTURE.md` | 项目架构、响应式机制、验收尺寸、反模式清单 |
| `.github/agent-experience/bug-patterns.md` | 典型 bug 经验库：现象信号、根因模式、排查步骤、修复方向 |
| `.github/agent-experience/missed-cases.md` | 遗漏案例与验证盲区：自检触发信号、失败复盘 |

**注意**：`.github/copilot-instructions.md` 虽然命名含 "copilot"，但内容适用于**所有 agent**。修改前必须读取该文件。

## 领域 Skill（按任务选读）

| 文件 | 适用场景 |
|------|----------|
| `.github/skills/game-page-design/SKILL.md` | 对局页、牌区、拖拽、同步动画、CardViewer |
| `.github/skills/global-frontend-design/SKILL.md` | 全局前端设计 |
| `.github/skills/dynamic-html-token-system/SKILL.md` | 动态 HTML 词元系统 |
| `.github/skills/frontend-dynamic-scaling/SKILL.md` | 前端动态缩放 |
| `.github/skills/codebase-cleanup-refactoring/SKILL.md` | 代码清理与重构流程 |

Skills provide specialized instructions and workflows for specific tasks.
Use the skill tool to load a skill when a task matches its description.

## 任务路由（开始任务前必读）

| 任务类型 | 触发关键词 | 开始前必须读取 |
|---------|-----------|--------------|
| 清理/重构/瘦身/去重 | 清理、审查、重构、瘦身、去重、技术债、owner 合并 | `.github/skills/codebase-cleanup-refactoring/SKILL.md` |
| Bug 修复/回归/异常 | bug、修复、回归、异常、不显示、报错、样式变了 | `.github/agent-experience/bug-patterns.md` + `.github/agent-experience/missed-cases.md` |
| CSS 修改 | CSS、样式、布局、响应式、token | `ARCHITECTURE.md` §0.12 反模式清单 |
| 对局页/牌区/拖拽 | 对局、拖拽、牌区、CardViewer、同步动画 | `.github/skills/game-page-design/SKILL.md` |
| 前端缩放/动态尺寸 | clamp、vw、vh、force-landscape | `.github/skills/frontend-dynamic-scaling/SKILL.md` |

## 核心规则摘要

1. **修改 CSS 前**：先读 `ARCHITECTURE.md` §0.12 反模式清单，逐条检查是否违反。
2. **非平凡 bug / 回归 / 用户可见异常**：先查 `bug-patterns.md` 和 `missed-cases.md`。
3. **变更后**：更新 `base/announcements.json`，用标准验收尺寸检查布局。
4. **清理 / owner 合并汇报**：严格使用 `.github/copilot-instructions.md` 的“清理 / owner 合并汇报（唯一输出契约）”；不得只模仿段落顺序或自行改写字段。
5. **经验库命中后**：必须转成当前任务的自检门禁，不能只停留在"知道有相似条目"。

## 执行检查清单

Agent 在执行任务前必须先过一遍对应类型的检查清单：

### 清理 / 重构任务

1. **先算账再动手**：新增任何共享定义（`:root` 块、helper 函数、工具类）前，先计算"新增 N 行能消除 M 行"，M > N 才执行。
2. **每批次结束前**：运行 `git diff --shortstat` 检查净收益，确保删除行数 > 新增行数。
3. **汇报前**：逐项执行 `copilot-instructions.md` §清理汇报的发送门禁；最终回复必须直接以四个固定标题中的第一个开始，入口表每行必须包含路径与检查点、样式差异、脚本差异、验证状态。

### Bug 修复任务

1. **修复前**：查 `bug-patterns.md` 和 `missed-cases.md`，转成当前任务门禁。
2. **修复后**：运行 `git diff --shortstat`，若净增 > 100 行则做膨胀复审。
3. **汇报前**：说明根因、修复方式、验证入口、未覆盖风险。

### 功能开发任务

1. **开发前**：确认是否涉及 CSS 修改（读反模式清单）、是否涉及新弹窗/面板（读 overlay 系统）。
2. **开发后**：更新 `announcements.json`，用标准验收尺寸检查布局。
3. **汇报前**：说明用户可见变化、入口路径、验证命令。
