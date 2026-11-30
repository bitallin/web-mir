---
name: wl-game-asset-pipeline
description: 把美术需求变成可复现、可追溯、可验收的正式资源：生成阶段（AI/人工，记录 provider/model/prompt/成本）与构建阶段（切帧/尺寸/锚点/Atlas/manifest/校验）分离，八方向图集与确定性输出。Use when 新增/替换角色、怪物、图标、地图资源，或把 AI 素材接进游戏。Not for 决定视觉方向、改玩法/协议、直接手改 PNG 或 compiled 地图。
version: 0.1.0
---

# Web Legend 资源管线

正式资源 = **生成**（非确定性、可外部）+ **构建**（确定性、项目内）。程序化
占位器不是正式美术生产能力。

## 适用 / 不适用

适用：

- 三职业/怪物/图标/地图 tileset 的新增或替换；
- 把 AI 生成/外部素材接进游戏；
- 资源尺寸/透明/调色板/帧索引/图集布局问题；
- manifest 版本与地图编译更新。

不适用：

- 决定整体视觉方向（→ `wl-art-direction`）；
- 改战斗/掉落/内容规则（→ 领域/内容）；
- 手改 `content/maps/compiled/`（→ `pnpm maps:compile`）；
- 直接改已发布 Release 的资产。

## 输入

1. `docs/ART_DIRECTION.md`（未建立时先停）；
2. `content/assets/manifest.json`、`packages/contracts/src/assets.ts`；
3. `content/assets/generateCharacters.ts`、`generateItemIcons.ts`、`raster.ts`；
4. `pnpm assets:generate` 的确定性约束；
5. 目标切片验收标准与 E2E 钩子。

## 工作流

1. **盘点**：现有资源、尺寸、帧布局、引用位置、缺失项；不重复造。
2. **写规格**：id、用途、尺寸、帧数、8 方向、锚点、调色板、透明、片段、路径、
   来源/许可证。
3. **判定等级**：
   - `placeholder`：灰盒/测试；用程序化生成器，manifest 保留
     `procedural-placeholder`；
   - `production`：正式美术；先有方向与批准母版，再走两阶段。
4. **生成阶段（仅 AI/外部）**：
   - 仅在批准预算/provider 时使用模型；
   - 固定 provider/model/seed；记录 prompt、成本、日期、来源；
   - 关键母版人工确认后才批量生成动作；
   - 原始输出放 `content/assets/source/` 或 `docs/art-source/`，**不得直接进
     `generated/`**。
5. **构建阶段（确定性）**：切帧、缩放、锚点、调色板吸附、alpha 检查、Atlas、
   命名；同一输入重复构建字节一致。
6. **更新 manifest**：版本号、8 方向顺序、帧映射、回退、占位/正式标记；
   同步契约测试。
7. **生成**：`pnpm assets:generate`；干净树可复现。
8. **编译**：manifest/tileset 变化后 `pnpm maps:compile`，提交编译产物。
9. **验证**：尺寸/帧索引/manifest 校验、单测、真实浏览器截图、E2E 钩子；
   在实际游戏尺寸检查可读性。
10. **记录来源**：`content/assets/PROVENANCE.md`（新建时）或等价记录；包含
    工具/模型、prompt、seed、日期、成本、许可证、修改、批准人。
11. **交接**：更新切片报告/`WORKLOG`；不把未批准素材留在 `content/`。

## 产物

- `content/assets/generated/*.png`（确定性）；
- `content/assets/manifest.json`（版本化）；
- `PROVENANCE` 记录；
- 编译地图（如 tileset/manifest 变化）；
- 截图、测试与资源 diff。

## 硬约束

- 不手改生成的 PNG；改生成器/源数据；
- 不跳过 manifest 直接引用图片；
- 不提交来源不明/未批准素材；
- 不默认联网/调用模型；需要时先获批准；
- **不把程序化占位图当正式资产**；
- **生成与构建不混为一步**；原始生成物不得直接进运行时；
- 不破坏 `pnpm assets:generate` 的确定性；
- 不改已发布 Release 的资产（只能新版本）；
- 八方向必须与 ADR-065 的 `CHARACTER_DIRECTIONS` 顺序一致。

## 验证

- `pnpm assets:generate` 后 `git diff` 只包含预期文件；
- manifest 契约测试通过；8 方向长度/顺序正确；
- 真实浏览器中角色/怪物/图标/掉落显示正确；
- 1280×720 与 1600×1000 截图；
- 资产被 `wl-visual-game-qa` 复核。

## 交接

- 方向/母版 → `wl-art-direction`；
- 动画片段/方向 → `wl-sprite-animation`；
- 视觉证据 → `wl-visual-game-qa`；
- 内容发布 → `wl-rpg-content-authoring`（后续）。
