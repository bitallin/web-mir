# Web Legend 美术生产路线图

> 版本：v1.0（2026-12-01）
> 关联：ADR-071/072、`docs/ART_PIPELINE.md`、`docs/ART_ASSET_SPEC.md`
> 原则：每个阶段必须有真实产物、测试与验收；未验收不进入下一阶段。

## 阶段 1：现状审查与生产体系设计（已完成，2026-12-01）

产物：

- 现状审查：渲染/资源/动作/地图/特效/UI/AI 工具与差距；
- 工具评估：ComfyUI（Qwen Image 2.1 Turbo）、Blender 4.5.17 + Cycles CUDA、
  Blender MCP、Tripo/Meshy/Scenario/Spine/Cascadeur/Aseprite；
- 设计：ADR-071（生产体系与战士 v4）、ADR-072（公开外观投影 v1）；
- 规范：`ART_ASSET_SPEC.md`、`ART_PIPELINE.md`、本文件；
- 战士端到端计划（阶段 3）。

验收：文档可让另一个开发者独立判断资产是否符合方向，并知道如何生产/构建/
验证；不包含未经验证的工具承诺。

## 阶段 2：核心生产工具与自动化链路（进行中）

范围：

1. `scripts/art/blender/studio/`：场景、几何、骨架、姿势、渲染模块；
2. `render_warrior.py`：预览与正式渲染 CLI（`--out` 可输出到新母版目录）；
3. `content/assets/buildCharacter.ts`：按 `--actor v4|v5` 构建降采样、分带、
   墨线、图集、元数据、`build-report.json`；新母版不再复制构建脚本；
4. `scripts/art/qaAtlas.ts`（`pnpm art:qa`）：比例/明度/运动/锚点/色相门禁；
5. `scripts/art/contactSheet.ts`（`pnpm art:sheet`）：草地背景评审图；
6. 契约：36 帧上限、`run`/`skill` 片段、manifest `appearance` 段；
7. 文档：PROVENANCE 记录 ComfyUI/Blender 参数；ADR-073 限定 AI 边界。

验收：

- 预览 < 1 分钟，正式渲染可后台完成（实测 8 方向 × 36 帧 × 11 层、8 spp：
  3168 帧 / 968 秒）；
- 构建重复执行字节一致；
- 尺寸/透明/锚点/帧表校验能拒绝坏输入；
- `pnpm art:qa` 对 v4 能指出明度/运动问题，对 v5 全绿；
- `pnpm typecheck` 通过。

## 阶段 3：战士完整生产与游戏集成

### 3.1 角色与装备

- 战士 v5 身体：约 6.2 头身、宽肩、清晰的脸/胡须/手；头 + 盔较 v4 收小
  约 10%（骨骼缩放），避免「头大身短」；
- 护甲两套：`crimson`（钢肩/钢胫 + 绯红胸甲、披风、角盔）与 `azure`
  （鳞甲/半披风、翼盔），轮廓可区分；钢/主体/金/皮革必须形成明度分区；
- 盾、剑、角在 80×96 下必须可辨（v4 的细金边会被降采样吃掉）；
- 头盔两顶、武器两把（巨剑/战斧）、盾一面；
- 六图层独立建模、同一骨架绑定；
- 装备切换后外观真实变化。

### 3.2 动作

- idle 4 / walk 6 / run 6 / attack 6 / skill 6 / hurt 2 / death 6；
- 攻击有起手、蓄力、命中、收招；技能为过顶重劈；
- 八方向脚底锚点一致，无方向侧滑；
- 披风/盾/武器按方向排序，无明显穿模。

### 3.3 资产与集成

- 源图 8×36×图层（320×384）；图集 2880×768；合成回退图集；
- manifest `alpha0.12.0`（或下一版本）+ `appearance` 段；
- 客户端六图层合成、方向排序、缺失回退；
- 服务端公开 `appearanceSet` / `weaponAppearance`，换装后广播；
- 旧图集/旧存档回退不白屏。

### 3.4 验收证据

- 真实浏览器 1280×720 / 1600×1000：待机、行走、奔跑、普攻、技能、受击、
  死亡、两套护甲、两把武器、双人换装可见；
- 图集与源帧 contact sheet（1× 与 3×，草地背景）；
- `pnpm art:qa` 全绿（比例/明度/运动/锚点/色相）；
- `pnpm lint/typecheck/test/build`；
- 相关 E2E（classes / equipment / combatSample）；
- `docs/phase-reports/alpha-06/warrior-v5/`（v4 证据保留在
  `warrior-v4/` 作为对照）。

## 阶段 4：验收与后续扩展（待阶段 3 完成）

- 人工美术评审：按 `ART_PIPELINE.md` §7 逐条打分；
- 生产成本/瓶颈复盘：渲染时间、返工点、工具缺口；
- 纹理内存与低端设备实测（TD-CLI-43）；
- 扩展顺序：
  1. 怪物母版（史莱姆/狼/守卫/Boss，攻击 10 帧前摇）；
  2. 法师/道士 v4（同骨架，换 body/armor/helm/weapon）；
  3. 主城建筑/NPC/摊位与地图边缘；
  4. 技能特效序列帧 + 粒子/Shader 参数；
  5. UI 图标/称号/角色面板纸娃娃。
- 每类资产先做一个母版并通过真实画面评审，再批量。

## 门禁与风险

| 风险 | 影响 | 缓解 |
| --- | --- | --- |
| 六图层纹理内存 | 低端设备卡顿/加载慢 | 只加载当前外观；记录 TD-CLI-43；后续紧裁/分片 |
| 头盔/盾牌未独立成槽 | 组合自由度受限 | ADR-072 明确 v1 限制；下一阶段拆槽 |
| 程序化几何仍偏硬 | 人类评审不通过 | 先做剪影/比例；必要时手工修模 |
| 渲染时间长 | 迭代慢 | 预览模式只渲 s 方向/关键帧 |
| 内容 checksum 变化 | 旧 Release 不兼容 | 新字段可选；发布新 Release |
| 玩家看不到换装 | 产品价值不成立 | ADR-072 双人 E2E 门禁 |
