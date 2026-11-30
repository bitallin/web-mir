# Alpha 0.3 八方向角色动画报告

> 日期：2026-11-30
> 切片：八方向角色表现 + 第一批项目级 Skills
> ADR：`docs/ADR/ADR-065-eight-direction-character-animation.md`
> 美术基线：`docs/ART_DIRECTION.md` v0.1

## 1. 目标

把 ADR-043 的八方向移动落到表现层：角色图集从 4 行扩到 8 行，斜向移动不再
折回四方向；同时落地第一批 4 个项目级 Skills，作为后续战斗样板的生产与验收
基础。

## 2. 实际改动

### 2.1 契约与资源

- `packages/contracts/src/assets.ts`：新增 `CHARACTER_DIRECTIONS`
  `['n','e','s','w','ne','se','sw','nw']`，`assetCharacterSchema.directions`
  要求恰好 8 行；导出 `characterDirectionSchema`/`CharacterDirection`。
- `content/assets/manifest.json`：4 个角色改为 8 方向，版本 `alpha0.2.2` →
  `alpha0.3.0`。
- `content/assets/generateCharacters.ts`：8 行图集；斜向使用东向/镜像绘制并
  加入头部/武器偏移；新增 64×384 的 `player_placeholder.png` 生成。
- 三职业图集：320×192 → **320×384**；占位图：64×192 → **64×384**。
- 四张编译地图 `assetManifestVersion` 重算为 `alpha0.3.0`，checksum 更新。

### 2.2 客户端

- `playerAnimation.ts`：新增 `directionRowFor(facing, directions)`，按方向名
  解析图集行，不假设“facing 数值 = 行号”。
- `WorldScene`：`setMotion` 保留 0–7；按 manifest 行序取帧；`appearance()`
  暴露 `facing`/`row` 供 E2E 断言。
- 回退/未知职业仍可用 8 行占位图。

### 2.3 测试

- `packages/contracts/src/mapRuntime.test.ts`：断言 8 方向顺序与三职业图集。
- `apps/game-web/src/game/playerAnimation.test.ts`：8 个 facing 映射、重排
  manifest、缺失方向回退。
- `tests/e2e/classes.spec.ts`：新增真实浏览器斜向移动断言：
  `facing >= 4`、`row === facing`、`frame` 行号一致；并输出截图。

### 2.4 Skills 与美术方向

- `.claude/skills/` 新增第一批 4 个：
  - `wl-game-experience-review`
  - `wl-visual-game-qa`
  - `wl-art-direction`
  - `wl-game-asset-pipeline`
- `docs/ART_DIRECTION.md` v0.1：2:1 等距、32×48、八方向、传奇式厚重剪影、
  调色板、地图/HUD 语言、英雄资产批准规则。

## 3. 验证

### 3.1 命令与结果

| 命令                                               | 结果                                                     |
| -------------------------------------------------- | -------------------------------------------------------- |
| `pnpm assets:generate`                             | 生成 3 张 320×384 职业图 + 64×384 占位图 + 53 个物品图标 |
| `pnpm maps:compile`                                | 4 张地图重编译，`assetManifestVersion=alpha0.3.0`        |
| `pnpm typecheck`                                   | 通过（Node 24.22.2 环境，项目声明 26）                   |
| `pnpm lint`                                        | 通过                                                     |
| `pnpm test`                                        | **863 passed / 109 files**                               |
| `pnpm build`                                       | 通过                                                     |
| `pnpm test:e2e`（classes + movement + autoAttack） | **10/10 passed**（1.4 分钟）                             |

### 3.2 真实浏览器证据

- `docs/phase-reports/alpha-03/eight-direction/class_warrior-8dir.png`
  （8 行 × 10 列图集预览，带方向标签）；
- `diagonal-full.png`（整页）；
- `diagonal-canvas.png`（画布）；
- E2E 断言：斜向移动时 `facing >= 4`、`row === facing`、`frame` 行号一致。

## 4. 已知限制

- 当前是**程序化占位美术**，不是正式资产；斜向与正向的差异仍较有限；
- 正式八方向的轮廓/光位/动作质量需在战斗样板中评审；
- 怪物仍是几何造型，不参与八方向图集；
- 完整 E2E（68 条）未在本轮全量重跑；已跑角色/移动/自动攻击相关 10 条；
- 截图会随正式美术继续变化，证据按切片归档，不覆盖历史。

## 5. 下一步

1. 按 `docs/skills-research/06_COMBAT_VERTICAL_SLICE.md` 启动战斗样板：
   正式风格玩家/怪物母版、五动作、特效、命中反馈、地图局部与 HUD。
2. 使用 `wl-art-direction` 批准母版；使用 `wl-game-asset-pipeline` 走
   “生成 → 构建”两阶段。
3. 用 `wl-visual-game-qa` 对核心循环做画布断言；用
   `wl-game-experience-review` 评审样板。
4. 样板通过后再扩展其他职业/地图；八方向正式帧优先做战士一套。
