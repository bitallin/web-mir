---
name: wl-visual-game-qa
description: 用真实浏览器验收 Web Legend 的可见结果，重点覆盖 Phaser 画布与世界场景（角色/怪物/动画/特效/掉落/相机），同时检查 HUD 与 DOM。Use when 改动需要视觉证据、怀疑黑屏/资源 404/动画不对/遮挡，或 E2E 截图变化需要判断是否回归。Not for 服务端/协议修复、纯性能压测或业务逻辑断言。
version: 0.1.0
---

# Web Legend 视觉 QA

验证“玩家看到的”，不是只验证 DOM/接口。**核心循环必须看 Phaser 画布**；
拍卖/表单等只作为 UI 案例。

## 适用 / 不适用

适用：

- 改动后需要真实浏览器截图/断言；
- 黑屏、空白、资源 404、角色/怪物不出现；
- 动画片段、方向、特效、掉落、相机不对；
- HUD 遮挡、文字溢出、标签重叠、响应式；
- E2E 截图变化，需要区分回归与预期。

不适用：

- 修服务端/协议/事务（工程流程）；
- 纯容量/性能压测（容量流程）；
- 只改 DOM 表单且不涉及画布（可作为 UI 案例，但不能替代画布验收）。

## 输入

1. `playwright.config.ts`、`tests/e2e/`、`tests/e2e/characterFixture.ts`；
2. 开发栈 84–87（宿主 8584–8587）；E2E 专用 5184/5185/3086/2587 与
   `web_legend_e2e` 数据库；
3. `WorldScene` 与调试钩子：`selfAppearance`（含 `facing`/`row`）、
   `selfUnitPosition`、`selfServerPosition`、`labels()`、`lootIconFrame`、
   `activeTelegraphs`、`questMarkers`、`data-*`；
4. 当前切片验收标准与证据目录；
5. 软件渲染限制：默认 2 workers，时序断言用可观察条件。

## 工作流

1. **分层写断言**：
   - **画布/世界层（必做）**：canvas 挂载、尺寸、非黑屏/空白；资源 404 为
     0；Scene 活动；角色/怪物/掉落/特效在正确世界坐标；动画片段/方向正确；
     相机未越界。
   - **HUD 层**：不遮挡玩家/中心、文字/图标/进度条、技能坞可点。
   - **UI 层**：拍卖/表单等 DOM 行为；作为独立案例，不替代画布。
2. **选稳定状态**：用服务端事件、`appearance()`、快照、`data-*` 等待；不用
   固定 sleep；避免瞬时动画中间帧；短片段读 `history`。
3. **设视口**：至少 1280×720；关键 HUD 加 1600×1000；必要时窄屏抽查。
4. **采集证据**：整页 + `.canvas-layer` 裁剪；命名
   `e2e-<slice>-<state>.png`；只写本切片目录，不覆盖历史。
5. **检查项**：黑屏/空白、404、遮挡、对比度、文字溢出、图标帧、动画片段、
   方向行、标签避让、地图标记、相机边界、响应式、加载/错误态。
6. **抖动处理**：`--repeat` 分类；区分 RNG/时序/共享实体；不降低阈值；记录
   复现命令与结果。
7. **提交**：只 stage 本切片 spec 与证据；不混入全量重跑的无关 PNG。
8. **交接**：失败给根因或明确未验证；不把 flaky 当通过。

## 产物

- 视觉断言（扩展现有 spec 或新增切片 spec）；
- 整页 + 画布截图，存 `docs/phase-reports/<phase>/<slice>/`；
- 抖动/复现记录；
- 评审意见（交回 art/asset/experience 流程）。

## 硬约束

- 不连开发库/开发 outbox；使用 E2E 隔离配置；
- 不自行启动第三方浏览器/端口；使用项目 Playwright；
- **不得只用 DOM 截图代替 Phaser 画布/世界场景验证**；
- 不用固定 sleep；不降低断言；
- 不提交无关截图 churn；
- 不以 DOM 存在代替“玩家可见”。

## 验证

- 断言在旧实现/缺失状态上会失败、新实现通过（或明确只做回归保护）；
- 截图能被人独立判断；
- 全量相关 E2E 通过，未引入跨切片污染；
- 证据路径与命名符合 `references/screenshot-protocol.md`。

## 交接

- 视觉问题 → `wl-game-experience-review` 判断体验影响；
- 资源/动画/特效 → `wl-game-asset-pipeline` / `wl-sprite-animation` /
  `wl-game-feel-vfx`；
- 服务端/协议 → 工程流程，不在本 Skill 内改。
