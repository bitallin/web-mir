# 战斗样板资源来源与批准记录

> 日期：2026-11-30
> 切片：Alpha 0.3 战斗样板（英雄战士 + 森林狼）
> 方向基线：`docs/ART_DIRECTION.md` v0.2
> 管线：`wl-game-asset-pipeline`（生成/母版 → 确定性构建）

## 1. 方法说明

本次没有调用任何外部图像/视频模型，也没有下载第三方素材。

两个母版都是**手工编写的像素规范**，源码即母版：

| 资产                  | 母版源码                                | 构建产物                                           |
| --------------------- | --------------------------------------- | -------------------------------------------------- |
| `hero_warrior`        | `content/assets/generateHeroWarrior.ts` | `content/assets/generated/hero_warrior.png`        |
| `hero_mage`           | `content/assets/generateHeroMage.ts`    | `content/assets/generated/hero_mage.png`           |
| `hero_taoist`         | `content/assets/generateHeroTaoist.ts`  | `content/assets/generated/hero_taoist.png`         |
| `monster_forest_wolf` | `content/assets/generateMonsters.ts`    | `content/assets/generated/monster_forest_wolf.png` |

英雄图集的 16 列片段表、八方向行与“正/背/侧 + 顶部错位 + 镜像”装配在
`content/assets/heroSheet.ts`，两个职业共用，避免装配逻辑漂移。

共享的描边、左上方受光、底部压暗与地影逻辑在 `content/assets/pixelArt.ts`。

## 2. 资产规格

### hero_warrior

- 用途：战斗样板玩家角色（战士）；替代 `class_warrior.png` 作为战士的运行时图集。
- 帧：32×48；16 列 × 8 方向行 = 512×384；PNG 6,242 → 21,074 字节。
- 行序：`n,e,s,w,ne,se,sw,nw`（ADR-065）。
- 片段：idle `[0,1]`、walk `[2-5]`、attack `[6-9]`、cast `[10-12]`、
  hurt `[13]`、death `[14-15]`。
- 调色：钢灰 4 阶、金 2 阶、暗红 3 阶、皮革 2 阶、肤色 2 阶；统一左上受光。
- 轮廓：自动描边 `#17120f`；地影 7×2、alpha 60。

### hero_mage

- 用途：法师运行时图集；manifest `classSheets.mage = hero_mage`，客户端无
  职业分支。
- 帧：32×48；16 列 × 8 方向行 = 512×384。
- 片段：与战士相同（idle 2 / walk 4 / attack 4 / cast 3 / hurt 1 / death 2）。
- 剪影：长袍（不露腿）、宽袖、尖帽、法杖 + 冷色法球；与战士的钢甲/剑形成
  家族差异。
- 调色：深蓝 3 阶 + 金边、白发、木杖、冷蓝法球。

### hero_taoist

- 用途：道士运行时图集；manifest `classSheets.taoist = hero_taoist`。
- 帧：32×48；16 列 × 8 方向行 = 512×384。
- 片段：与战士/法师相同（idle 2 / walk 4 / attack 4 / cast 3 / hurt 1 / death 2）。
- 剪影：窄身道袍、高领与腰带、束发头带 + 短飘带、细长直剑；施法时剑尖浮现
  符纸与暖白光晕。
- 调色：绿主色 3 阶 + 米金边、深发色、钢剑、米白符纸。

### monster_forest_wolf

- 用途：`forest_wolf` 模板的完整八方向动作图集；其他怪物继续使用几何剪影。
- 帧：40×40；12 列 × 8 方向行 = 480×320；PNG 11,635 字节。
- 片段：idle `[0,1]`、walk `[2-5]`、attack `[6-8]`、hurt `[9]`、death `[10-11]`。
- 调色：毛皮 3 阶 + 腹部 1 阶、金眼、暗红口腔、骨白牙。

## 3. 批准状态

| 项            | 状态                                                                  |
| ------------- | --------------------------------------------------------------------- |
| 实现者内审    | 通过：1280×720 真实浏览器截图中玩家/怪物可辨、朝向行一致              |
| 人类美术评审  | **未完成**，正式美术批准仍待进行（不冒充 production）                 |
| 用作占位/灰盒 | 否：manifest `kind` 为 `hand-authored`，不是 `procedural-placeholder` |
| 批量生产      | 未开始：只做战士与森林狼，其余职业/怪物保持现状                       |

## 4. 可复现性

```bash
pnpm assets:generate
git diff --stat content/assets/generated
```

同一源码重复构建字节一致；`hero_warrior.png` 与 `monster_forest_wolf.png`
不依赖时间、随机数、网络或外部模型。`manifest.json` 版本 `alpha0.4.0`，
四张编译地图的 `assetManifestVersion` 同步更新。

## 5. 变更记录

| 版本 | 日期       | 变化                                                              |
| ---- | ---------- | ----------------------------------------------------------------- |
| v0.1 | 2026-11-30 | 初版：32×48 八方向战士、16 列片段、40×40 森林狼                   |
| v0.2 | 2026-11-30 | 收窄头盔/肩甲、露出腿部、强化侧面轮廓与挥砍弧、地影减淡           |
| v0.3 | 2026-11-30 | 新增法师英雄母版；英雄装配抽到 `heroSheet.ts`（战士输出字节不变） |
| v0.4 | 2026-11-30 | 新增道士英雄母版（道袍/头带/直剑/符纸），三职业母版齐备           |

## 6. 已知限制

- 仍为 32×48 像素规范；正式美术可能改用更大帧或手绘母版。
- 死亡动作只有 2 帧，倒地姿态与朝向无关。
- 斜向由正面/背面加顶部错位生成，不是独立绘制的斜向母版。
- 未生成 `alpha_wolf`、Boss 与其余怪物的正式图集。
- 三职业母版已齐备，但仍未经过人类美术评审。
