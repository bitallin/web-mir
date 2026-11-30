# Alpha 0.3 战斗样板切片报告

> 日期：2026-11-30
> 切片：战斗表现样板 v1（英雄战士 + 森林狼 + 打击反馈）
> 计划：`docs/skills-research/06_COMBAT_VERTICAL_SLICE.md`
> 美术基线：`docs/ART_DIRECTION.md` v0.2
> 资源来源：`docs/phase-reports/alpha-03/combat-sample/PROVENANCE.md`
> 后续：表现层可插拔化把 manifest 升到 `alpha0.5.0` 并新增 `classSheets`，
> 见 `docs/PRESENTATION_ARCHITECTURE.md`；本报告的验证数字对应 `alpha0.4.0`。

## 1. 目标与非目标

目标：用**一个玩家角色 + 一种怪物 + 一块战斗空地 + 现有 HUD**，在真实浏览器中
跑通“移动 → 发现 → 攻击 → 命中反馈 → 死亡 → 掉落 → 拾取”，并验证“母版 →
确定性构建 → manifest → Phaser 表现 → 视觉断言”的完整链路。

非目标（本轮均未触碰）：

- 不改服务端权威、战斗公式、掉落规则、协议、数据库 schema 或内容 Release；
- 不新增职业/技能/怪物 AI；
- 不做全部职业/地图的正式美术；
- 不引入新渲染架构、第二套音频系统或新运行时依赖。

唯一的契约变化是资源 manifest 的 `kind` 从单一字面量扩为
`procedural-placeholder | hand-authored`（`packages/contracts/src/assets.ts`），
用于区分灰盒与已评审母版；协议与玩法契约未变。

## 2. 交付内容

### 2.1 资源

| 资产                  | 规格                                        | 说明                                     |
| --------------------- | ------------------------------------------- | ---------------------------------------- |
| `hero_warrior`        | 32×48，16 列 × 8 方向，512×384，21,074 字节 | 战士运行时图集；替代 `class_warrior.png` |
| `monster_forest_wolf` | 40×40，12 列 × 8 方向，480×320，11,635 字节 | `forest_wolf` 完整五动作八方向图集       |

- 母版源码：`content/assets/generateHeroWarrior.ts`、`generateMonsters.ts`；
- 共享像素工具：`content/assets/pixelArt.ts`（描边、左上受光、底部压暗、地影、
  顶部错位）；
- manifest `alpha0.3.0 → alpha0.4.0`；四张编译地图同步重编译；
- `pnpm assets:generate` 已纳入两个新生成器，输出确定性。

### 2.2 客户端

- `mapCatalog.ts`：加载英雄与怪物图集；战士职业改用 `hero_warrior` 图集，
  `textureKey` 仍为 `character-warrior`；新增 `monsters` 资源表；
- `MonsterVisual.ts`：有图集的怪物改为精灵播放 idle/walk/attack/hurt/death，
  其余怪物保留几何剪影；受击白闪、受击后退、死亡淡出；
- `WorldScene.ts`：攻击挥砍弧、命中径向爆点、伤害数字弹出、攻击者相机轻震、
  死亡爆点；玩家受击白闪；
- `worldBridge.ts` / debug：新增 `monsterAppearance`、`monsterWorldPoint`、
  `activeImpacts`，供视觉 QA 断言。

### 2.3 测试

- `tests/e2e/combatSample.spec.ts`：
  1. 英雄与森林狼图集/朝向行一致；交战后玩家 attack（或 cast）片段、狼 hurt
     片段、以及狼处的命中爆点均被观测；输出整页与裁剪截图；
  2. 击杀史莱姆 → 死亡状态 → 战斗日志出现“拾取”；输出死亡与拾取截图。

## 3. 核心循环验收

| 环节     | 机制（服务端权威）                         | 证据                                                      |
| -------- | ------------------------------------------ | --------------------------------------------------------- |
| 移动     | 点击/键盘意图 → Room 路径 → 客户端预测     | `classes.spec.ts` 八方向断言；`encounter-full.png`        |
| 发现     | AOI 快照 + 名字/血条 + 目标面板            | `encounter-full.png`、目标面板“森林狼 80/80”              |
| 攻击     | `basicAttack` / 行点击自动战斗             | `hit-feedback-canvas.png`（挥砍弧）、`monsterAppearance`  |
| 命中反馈 | 服务端 hit 事件 → 白闪/爆点/数字/音效/震动 | `activeImpacts()` 断言 + `hit-feedback-canvas.png`（-11） |
| 死亡     | 服务端 death/spawn 事件 → death 片段       | `death-canvas.png`、`death-full.png`（史莱姆）            |
| 掉落     | 服务端掉落表 → 地面图标                    | `economy.spec.ts` 既有覆盖；本轮日志确认拾取              |
| 拾取     | 拾取事务 → 飞行图标 + 日志                 | `pickup-full.png`、战斗日志“拾取”                         |

### 3.1 打击反馈栈

| 层       | 表现                              | 时长/触发                     |
| -------- | --------------------------------- | ----------------------------- |
| 攻击姿态 | 蓄力 → 挥砍 → 收势 4 帧           | 4 × 85ms                      |
| 挥砍弧   | 朝向目标的暖白弧                  | 260ms 淡出                    |
| 受击白闪 | Phaser 4 `setTintMode(FILL)`      | 90ms                          |
| 命中爆点 | 白芯 + 8 向射线 + 椭圆环          | 900ms 淡出                    |
| 伤害数字 | 暴击/普通/护盾分色，0.7→1 弹出    | 850ms                         |
| 相机     | 自己命中轻震 / 自己受击更明显     | 60–90ms                       |
| 音效     | 现有合成音 `attack/hit/hurt/kill` | 既有 `sfx.ts`，未新增音频系统 |

所有特效只消费服务端 `combat.event`，不推断命中或伤害。

## 4. 四方向 vs 八方向结论

**结论：保留八方向（ADR-065 不变）。**

证据：`4dir-vs-8dir.png`（左列八方向、右列四方向最近邻回退，均为 attack
第二帧）。八方向的斜向行在 2:1 投影下与正/侧向有可辨差异；四方向回退时
`ne/se` 复用东向、`nw/sw` 复用西向，画面出现明显的“斜走但侧身”。

| 维度     | 四方向                      | 八方向                          |
| -------- | --------------------------- | ------------------------------- |
| 帧数     | 4 × 16 = 64                 | 8 × 16 = 128                    |
| 图集     | 512×192                     | 512×384（约 2 倍纹理内存）      |
| 母版工时 | 1.0（基准）                 | ≈1.3（斜向由正/背母版错位生成） |
| 客户端   | 需要 `% 4` 回退             | `directionRowFor` 按名解析      |
| 契约     | 已是 8 方向，回退需新增映射 | 已支付，无新增改动              |
| 可读性   | 斜向侧身/滑步感             | 斜向姿态成立                    |

成本主要是一次性帧数与纹理内存；对 32×48 角色可接受。若后续正式美术改用
独立斜向母版，工时比会上升，届时再评估是否值得。

## 5. 发现并修复的缺陷

- **怪物名字牌声明位置错误**：`MonsterVisual.labelRect()` 把 `labelOffsetY`
  当作向下偏移（`current.y - labelOffsetY`），实际牌在脚上方，导致名字牌
  去重（`resolveVisibleLabels`）永远看不到怪物牌与玩家牌碰撞，出现文字重叠。
  已改为 `current.y + labelOffsetY - height`，并在真实截图中确认重叠消失。
- 挥砍弧原为 3px 纯白，遮挡角色；已降为 2px、暖白、alpha 0.6。
- 命中爆点原 12px、210ms，在软件渲染下截图容易错过；调整为 20px、900ms，
  并加入 `activeImpacts()` 计数供 E2E 断言，不依赖截图时机。

## 6. 验证

| 命令                                           | 结果                        |
| ---------------------------------------------- | --------------------------- |
| `pnpm assets:generate`                         | 英雄/狼/职业/图标全部生成   |
| `pnpm maps:compile`                            | 4 张地图，`alpha0.4.0`      |
| `pnpm typecheck`                               | 通过                        |
| `pnpm lint`                                    | 通过                        |
| `pnpm test`                                    | **863 passed / 109 files**  |
| `pnpm build`                                   | 通过                        |
| `pnpm test:e2e tests/e2e/combatSample.spec.ts` | **2/2 passed**              |
| `pnpm test:e2e tests/e2e/classes.spec.ts`      | **6/6 passed**              |
| `pnpm test:e2e`（全量）                        | 本轮结束前执行，结果见 §6.1 |

### 6.1 全量 E2E

`pnpm test:e2e` 全量 **71/71 passed**（9.0 分钟，2 worker），包含新增的
`combatSample.spec.ts` 两条与既有 69 条；退出码 0，无跳过、无失败。

### 6.2 证据目录

`docs/phase-reports/alpha-03/combat-sample/`：

- `hero_warrior-8dir.png`、`monster_forest_wolf-8dir.png`（2× 图集预览）；
- `4dir-vs-8dir.png`；
- `encounter-full.png`、`encounter-canvas.png`；
- `hit-feedback-canvas.png`；
- `death-full.png`、`death-canvas.png`、`pickup-full.png`；
- `PROVENANCE.md`。

## 7. 已知限制

- 人类美术评审未完成；母版只达到“切片可用”，不是最终 production art；
- 只有战士与森林狼；其他职业/怪物仍是占位或几何剪影；
- 狼的死亡片段未在样板中直接击杀验证（等级 1 角色风险高），死亡证据使用
  史莱姆；死亡片段本身由图集与 manifest 校验覆盖；
- 地图局部复用 `starter_wilds` 现有空地，未做地表重绘；
- HUD 沿用现有目标/技能/日志面板，未做样板专属视觉；
- 1600×1000 截图、3 分钟连续观察与帧率记录尚未归档；
- Node 24 的 engine 警告仍在（项目声明 26）。

## 8. 下一步

1. 组织一次母版评审（1280×720 / 1600×1000 实际画面），记录批准或返工点；
2. 评审通过后按同一管线扩展法师/道士与第二种怪物，不先扩地图；
3. 把本轮用到的流程定稿为 `wl-sprite-animation` 与 `wl-game-feel-vfx`；
4. 补 1600×1000 与 3 分钟观察证据，完善 §6.1 全量 E2E；
5. 地图局部重绘与 HUD 样板化作为独立切片，避免与战斗逻辑耦合。

## 9. 回滚

- 删除 `hero_warrior`/`monster_forest_wolf` manifest 条目与图集，战士自动回到
  `class_warrior.png`；
- 客户端表现改动集中在 `WorldScene`/`MonsterVisual`/`mapCatalog`，可整体回退；
- 服务端、协议、数据库、内容 Release 与既有地图坐标均未改动。
