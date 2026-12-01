# ADR-072：公开外观投影 v1（护甲套装 + 武器外观）

- 状态：Accepted（实现 ADR-068 的第一个切片）
- 日期：2026-12-01
- 阶段：Alpha 0.5 视觉重构 → Alpha 0.6 美术生产体系
- 关联：ADR-068（Proposed → 部分实现）、ADR-071（六图层）、AGENTS §7

## 1. 背景

ADR-068 已经定下原则：公开的是**外观索引**，不是装备数据；服务端从已提交
的装备状态派生，客户端只渲染。但当前实现里：

- 公开 `PlayerState` 只有 `classId` 与 `colorIndex`，别人看不到换装；
- 内容物品没有外观字段，服务端无法把「已装备」映射成图层；
- 运行时只有合成图集，即使有了外观 id 也没有图层可换。

本 ADR 把 ADR-068 落成一个最小、可扩展的 v1：先用「护甲套装 + 武器外观」
两个短字符串驱动六图层，不引入新的装备槽。

## 2. 决策

### 2.1 公开状态只增加两个常量大小字段

`PlayerState` 增加：

```ts
appearanceSet: t.string().default(''),   // 如 "warrior_crimson"
weaponAppearance: t.string().default(''), // 如 "warrior_greatsword"
```

- 只含外观 id，不含物品实例 id、模板 id、强化等级、属性、价格或背包位置；
- 空字符串表示「没有可用外观」，客户端回退到合成图集/职业占位；
- 字段有默认值，旧 Room 快照与旧客户端可解码。

### 2.2 内容声明外观

- `itemContentSchema` 增加可选 `appearance?: string`（武器图集 id）与
  `appearanceSet?: string`（护甲套装 id）；
- `classContentSchema` 增加可选 `appearance?: { set: string; weapon: string }`
  作为职业缺省外观；
- 均为可选，历史 Release 缺字段时 checksum 不变（EL-004）。

### 2.3 服务端派生

- 加入世界时与每次装备/卸下事务提交后，从**已提交**的装备状态读取：
  - 护甲条目的 `appearanceSet` → `appearanceSet`；
  - 武器条目的 `appearance` → `weaponAppearance`；
  - 缺失时回退到职业缺省外观；
- 事务失败则外观不变；同一事务提交后才更新 `PlayerState`；
- 当前只对 `warrior` 应用（v1 只有战士有分层图集）；其他职业保持空字符串，
  客户端继续用旧合成图集。

### 2.4 头盔与盾牌暂时随护甲套装

当前玩法只有 `weapon` / `armor` 两个装备槽。为了在**不新增玩法槽位**的前提下
兑现「穿不同装备外观变化」，v1 的 `appearanceSet` 同时决定
`armor + helm + shield + cape` 四层；`weapon` 独立决定武器层。这带来两个明确
限制：

1. 头盔与盾牌暂时不能单独更换；
2. 护甲套装必须是职业专属；其他职业穿同一件护甲时不会套用战士外观。

后续新增 `helm` / `shield` 槽位时，只需把套装映射拆成逐槽字段，协议与运行时
不需要重写。此限制必须记录在 `docs/ART_PRODUCTION_STATUS.md`。

### 2.5 客户端合成

- manifest 增加 `appearance`：

```json
{
  "layerOrder": { "s": ["cape", "body", "armor", "shield", "helm", "weapon"] },
  "sets": {
    "warrior_crimson": {
      "body": "hero_warrior_v4_body",
      "cape": "hero_warrior_v4_cape_crimson",
      "armor": "hero_warrior_v4_armor_crimson",
      "helm": "hero_warrior_v4_helm_crimson",
      "shield": "hero_warrior_v4_shield_crimson"
    }
  },
  "weapons": { "warrior_greatsword": "hero_warrior_v4_weapon_greatsword" }
}
```

- 每个值是 `characters` 里的图集 id；所有图层共享同一帧表与方向行；
- 客户端按 `layerOrder[direction]` 排列 Sprite，帧号由同一动画状态机给出；
- 任一图层缺失/加载失败 → 回退到 `classSheets` 的合成图集；
- 角色面板未来复用同一解析函数，保证场景与面板一致。

### 2.6 带宽与隐私

- 每名玩家增加两个短字符串；按 50 人同屏估算小于 2KB，可接受；
- 不把外观写进私有背包/会话之外的地方；
- 客户端不能用外观字段反推物品属性，服务端也不从客户端接收外观。

## 3. 备选方案

| 方案 | 结论 |
| --- | --- |
| 公开完整装备对象 | 泄露实例/强化/背包语义，违反 AGENTS §7；否决 |
| 公开每件装备的 templateId | 比外观 id 携带更多语义，且未来模板改名会破坏兼容；否决 |
| 每个组合预烘焙整图 | 组合爆炸；ADR-067 已否决 |
| 只为本人换装 | 别人看到的仍是默认外观；否决 |
| 现在新增 helm/shield 装备槽 | 会牵动战斗属性、UI、掉落与内容发布；不是本切片范围；推迟 |
| **外观 id 投影 + 六图层合成** | 常量大小、隐私边界清晰、线性扩展；采纳 |

## 4. 后果

- 内容需要为可见装备补 `appearance` / `appearanceSet`，历史 Release 保持兼容；
- 需要新增协议状态字段与客户端分层渲染，E2E 要覆盖双人换装可见性；
- 服务端需要从装备状态派生外观，且只在事务提交后广播；
- 头盔/盾牌的独立槽位成为下一阶段内容工作，不影响本 ADR 的协议形状。

## 5. 验收

1. A 换护甲/武器后，B 的屏幕上 A 的图层图集变化；
2. A 自己的角色面板与场景一致；
3. 公开状态不含物品实例 id、强化等级或属性；
4. 装备事务失败时外观不变；
5. 外观 id 缺失或图集缺失时回退到旧合成图集，不白屏。
