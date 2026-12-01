# ADR-075：按职业投影装备外观（法师袍与法杖 v1）

- 状态：Accepted
- 日期：2026-12-01
- 阶段：Alpha 0.6 美术生产体系
- 关联：ADR-067（Classic Mir 方向）、ADR-068（公开外观）、ADR-072（公开外观
  投影 v1）、ADR-074（共享基础裸身）、`docs/ART_DIRECTION.md` §3

## 1. 背景

ADR-074 把三职业的默认外观统一到 `hero_base_v1_body`，但装备外观仍只对战士
生效：`appearanceFor` 对 `mage` / `taoist` 直接返回空串。结果是无装备时三个
职业一致（符合设计），**一旦穿上装备，战士显示护甲与武器，法师与道士仍然
永远是裸身**；法师的道具、武器与装备成长完全没有可见回报。

同时，护甲模板由三职业共用（`cloth_armor` 等），模板上的 `appearanceSet`
目前只写了战士的两套（`warrior_azure` / `warrior_crimson`）。若照搬给法师，
就会出现“法师穿战士钢甲”的错误职业读法。

## 2. 决策

### 2.1 职业决定护甲套装，物品只决定武器外观

- `classes[classId].appearance` 成为该职业的装备外观来源：
  `{ set, weapon }`；
- 装备护甲时：
  - 战士继续读取物品的 `appearanceSet`（保留 crimson / azure 两套轮廓）；
  - 其余职业使用本职业的 `set`；**忽略共用护甲模板上的战士套装 id**；
- 只装备武器时，`set = base_underwear`，让武器挂在共享裸身上；
- 武器优先读取物品的 `appearance`，缺省回退到职业 `weapon`；
- 没有任何已提交装备时仍返回空外观，客户端使用 `classSheets` 的共享裸身。

这样护甲模板保持共享、无需为每个职业复制内容；职业差异集中在
`classes[classId].appearance` 一行和实际的美术层。

### 2.2 法师 v1 资产

- 新增源工程 `scripts/art/blender/studio/mage.py`，渲染入口
  `scripts/art/blender/render_mage.py`；
- 三个渲染组：`armor_robe`（长袍 + 宽袖 + 布鞋 + 深色内衬裤）、
  `helm_hat`（尖帽）、`weapon_staff`（木杖 + 冷蓝法球 + 符坠）；
- 身体层不重渲染：外观集 `mage_robe` 的 `body` 槽指向
  `hero_base_v1_body`，与 ADR-074 一致；
- 构建沿用 base 的像素语言：4× 降采样、锁定调色板、硬 alpha、3×3 中值、
  1px 墨线；新增 `MAGE_PALETTE`（靛蓝四阶 + 银边 + 金 + 玉 + 木 + 冷蓝法球）；
- 渲染使用 `pose_motion=2.0`，与 base body 的待机摆幅一致，避免袖子与身体
  在待机帧之间错位；
- 脚底锚点直接复用 `hero_base_v1/body` 的逐帧位移，保证长袍与共享身体
  完全对齐；
- 新增门禁 `pnpm art:qa:mage`（`--actor hero_mage_v4`），并加入 `pnpm verify`。

### 2.3 内容与运行时

- `classes.mage.appearance = { set: 'mage_robe', weapon: 'mage_staff' }`；
- 九件法师武器（灵木杖、碧玉法杖、雷纹法杖、虚空法杖、秘银法杖、废墟法杖、
  灰烬法杖、祭坛法杖、荣誉法杖）统一标注 `appearance: 'mage_staff'`；
- manifest 升到 `alpha0.15.0`，新增角色条目
  `hero_mage_v4_armor_robe` / `_helm_hat` / `_weapon_staff` 与合成回退
  `hero_mage_v4`；`appearance.sets.mage_robe`、`appearance.weapons.mage_staff`
  写入 manifest；
- 四张编译地图按新 manifest 版本重编译；
- 道士暂不改变（仍为共享裸身），等待自己的装备切片。

## 3. 后果

- 法师穿上任意护甲后显示职业长袍，装备武器后显示法杖，装备成长第一次有
  可见回报；
- 战士行为不变（物品级套装仍优先），道士行为不变（继续裸身）；
- 三职业共用护甲模板，不需要为每个职业复制 17 件装备内容；
- 法师所有护甲等级目前共用一套袍型，武器共用一套杖型：这是 v1 的有意限制，
  记入技术债；
- 图集纹理内存继续上升（新增三张 2880×768 与一张合成回退），低端设备仍未
  实测（TD-CLI-43）；
- 法师长袍的逐帧人类美术评审未完成；本 ADR 记录的是结构与风格方向，不是
  最终美术验收。

## 4. 被否决的方案

1. **为法师渲染独立身体**：违反 ADR-074，职业身份重新烘回身体层；
2. **在每件共用护甲上写三个 `appearanceSet`**：内容重复、契约变更大，且
   法师装备等级差异尚未设计；
3. **让法师直接使用 `warrior_azure` / `warrior_crimson`**：钢甲角盔与法师
   职业读法冲突，会被玩家视为错误；
4. **只给法师显示武器、不做法袍**：装备成长的主要视觉仍是护甲，无法解决
   裸身问题。

## 5. 验证要求

- `pnpm art:qa:mage` 通过比例、明度、运动、锚点与色相簇门禁；
- 服务端集成测试：法师只装备法杖 → `base_underwear` + `mage_staff`；再装备
  布甲 → `mage_robe` + `mage_staff`；
- 真实浏览器 E2E：注册法师 → 装备法杖 → 购买并装备布甲 → 断言四个图层
  （body / armor / helm / weapon）与 1280×720 实机截图；
- `pnpm lint` / `pnpm typecheck` / `pnpm test` / `pnpm build` 与相关 E2E。
