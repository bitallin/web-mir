# Web Legend 表现层架构

> 版本：v0.2（2026-11-30，Alpha 0.4 体验切片 1 之后）
> 适用：角色/怪物图集、战斗特效、伤害数字、HUD 皮肤
> 约束：服务端权威、协议与内容模型不变；本文只描述**表现层如何可替换**。

## 1. 目标

表现层的每一类资产都必须做到“换内容不改场景代码”：

1. **素材可替换**：新增/替换角色、怪物图集只改资源与 manifest；
2. **特效可替换**：颜色、尺寸、时长、数字样式集中在一处，可按职业/技能/皮肤换；
3. **UI 可替换**：HUD 颜色与字体走 CSS 变量，DOM 结构与 `data-testid` 稳定；
4. **失败可退化**：缺资源、未知职业、未知技能、关闭特效时都有明确回退；
5. **可测试**：每次可替换的边界都有单元测试或 E2E 钩子。

不做的事：不引入插件运行时、不做第二套渲染器、不让表现层决定命中/伤害。

## 2. 分层

```text
content/assets/manifest.json          ← 资源事实（版本、帧、方向、片段）
        │
        ├─ presentation/assetRegistry  ← 纯函数：class 覆盖、怪物前缀、文件名→URL
        ├─ presentation/vfxTextures    ← 缓存的程序化特效纹理（弧/爆点/环/火花）
        │        │
        │        └─ game/mapCatalog     ← 组装 MapBundle（角色/怪物/地形/图标）
        │
        ├─ game/WorldScene              ← 只做世界编排：位置、深度、交互、事件分发
        │        │
        │        ├─ game/PlayerVisual   ← 玩家精灵与片段
        │        ├─ game/MonsterVisual  ← 有图集走精灵，没有走几何剪影
        │        └─ presentation/effects← 爆点、挥砍弧、技能连线、数字样式
        │
        └─ screens/GameScreen + styles.css ← HUD 结构 + 主题变量
```

依赖方向：`presentation/*` 只依赖 `contracts` 与 Phaser；`WorldScene` 依赖
`presentation/*`；`presentation/*` 不反向依赖场景或服务端包。

## 3. 素材：manifest 是唯一入口

### 3.1 角色 / 职业

- 每个 class 默认穿 `class_<classId>` 图集；
- manifest 的 `classSheets` 可把某个职业指向已评审母版，例如
  `"warrior": "hero_warrior_v4", "mage": "hero_mage_v2", "taoist": "hero_taoist_v2"`；
- 客户端不写任何 `class_warrior.png` 之类的 URL，`mapCatalog` 通过
  `generatedImageUrl(character.image)` 解析；
- manifest 的 `appearance` 声明六图层（`cape/body/armor/shield/weapon/helm`）
  的套装、武器与按方向的绘制顺序；服务端公开 `appearanceSet` 与
  `weaponAppearance`，客户端据此组合，不读他人背包（ADR-072）；
- 任一图层缺失或加载失败 → 回退到 `classSheets` 的合成图集 → 再回退到
  `player_placeholder`。

**替换一个职业的图集**：

1. 生成/放入 `content/assets/generated/class_<id>.png`；
2. 在 `characters` 里新增或修改对应条目（尺寸、帧数、8 方向、片段）；
3. 如需覆盖，改 `classSheets`；
4. `pnpm assets:generate`（若由脚本生成）→ 契约测试 → 刷新浏览器。

不需要改 `WorldScene`、`MonsterVisual` 或任何 import。

### 3.2 怪物

- 约定：角色 id 以 `monster_` 开头即视为怪物图集，`monster_forest_wolf` →
  模板 `forest_wolf`；
- `monsterSheets(manifest)` 自动发现，无需维护名单；
- 没有图集的模板继续使用 `MonsterVisual` 的几何剪影，行为不变。

**新增一种完整动作怪**：放入 `monster_<templateId>.png` + manifest 角色条目，
刷新即可；服务端模板 id 不需要变。

### 3.3 场景道具（props）

- manifest `tilesets.props` 描述 128×192 的道具帧（树/灌木/岩石/断柱）；
- `decoHigh` 中名为 `tree` 的图块绘制为 `prop-0`，其余仍走 `terrain`；
- 草地边缘按确定性哈希散布灌木/岩石：只影响视觉，不经服务端，也不改变
  碰撞与刷怪；
- 新增道具 = 渲染一张 384×576 源图 + 在 `buildProps.ts` 增加条目 + 在
  manifest 增加 tile；场景仍不出现文件名。

### 3.4 回退矩阵

| 情况                         | 行为                                                  |
| ---------------------------- | ----------------------------------------------------- |
| `classSheets` 指向不存在角色 | 回退到 `class_<classId>`                              |
| 职业完全没有图集             | 使用 `player_placeholder`（客户端按 colorIndex 着色） |
| 怪物没有图集                 | 几何剪影，名字/血条/受击缩放保留                      |
| manifest 引用缺失 PNG        | `requireImage` 抛错，构建期暴露，不带病上线           |

## 4. 特效：一个目录 + 一层播放器

`apps/game-web/src/game/presentation/effects.ts`：
（纹理由 `vfxTextures.ts` 在场景启动时用 Canvas 2D 一次性生成并缓存，
命中不再逐次画 Graphics；可换 key、色调与时长而不改场景。）

- `DAMAGE_STYLES`：每种数字（普通/暴击/持续/护盾/闪避/治疗/提示）的颜色与字号；
- `EFFECT_TONES`：`physical`、`critical`、`skill` 三套爆点/弧线配色；
- `EFFECT_TIMING`：数字弹出、爆点、弧线的时长；
- `CombatEffects`：`text()`、`impact()`、`slash()`、`skillLink()`、`death()`，
  以及测试钩子 `activeImpacts()`。

`WorldScene` 只决定“发生了什么”（服务端事件），

```ts
const source = this.entityPosition(event.sourceId);
const target = this.entityPosition(event.targetId);
if (source !== null && target !== null) {
  this.effects.slash(source, target, event.skillId === undefined ? 'physical' : 'skill');
}
this.effects.text(position.x, position.y - 34, '-12', 'damage');
this.effects.impact(position, event.critical ? 'critical' : 'physical');
```

**换一套特效风格**：改这三个表，或整体替换 `CombatEffects` 的实现；场景代码
不变。未来按技能 id 分派时，在 `CombatEffects` 内部加映射即可，不要把
`if (skillId === ...)` 写回 `WorldScene`。

### 4.1 可关闭与可达性

`presentation/settings.ts` 读取 localStorage：

```json
{ "effects": true, "screenShake": true }
```

- `effects: false`：不画爆点、弧线、技能连线、相机震动之外的装饰；**伤害数字
  仍然显示**（信息，不是装饰）；
- `screenShake: false`：不震屏，其他反馈保留；
- 解析失败/缺字段回退为开启；设置只在场景创建时读取，不做运行中热切换，
  避免中途状态分裂。

## 5. HUD / UI

- 颜色与字体集中在 `styles.css` 的 `:root` 变量（`--ink`、`--parchment`、
  `--gold`、`--gold-bright`、`--ok`、`--warn`、`--bad`、`--sans`、`--serif`）；
- 组件不写死主题色，新增色值先加变量；
- `data-testid` 是 E2E 契约，换皮不得改名；布局变化必须同步 `hud.spec.ts` 等；
- HUD 不遮挡玩家/画面中心（长期规则），换皮同样适用。

**换一套 HUD 皮肤**：替换 `:root` 变量值与面板背景规则即可；伤害数字等世界内
文字属于表现层特效，改 `DAMAGE_STYLES`。

## 6. 与既有规则的关系

- 表现层只消费 `combat.event` / 快照，不推断命中、伤害、掉落；
- 名字牌、预警、任务标记属于“可读性优先”的世界元素，仍在 `WorldScene`；
  特效不得遮挡预警（红色地面范围优先级最高）；
- 任何新的可替换边界都要有回退与测试；不要为“通用”引入配置语言或脚本沙箱。

## 7. 验证清单

- `pnpm typecheck` / `pnpm lint` / `pnpm test`；
- `presentation/assetRegistry.test.ts`：职业覆盖、回退、怪物前缀；
- `presentation/settings.test.ts`：默认值、显式关闭、坏数据回退；
- `pnpm test:e2e`：战斗样板断言 `monsterAppearance`、`activeImpacts`；
- 换素材/换特效后，真实浏览器截图对照 `docs/phase-reports/` 对应切片。
