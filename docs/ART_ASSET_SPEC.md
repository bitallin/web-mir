# Web Legend 美术资产规范

> 版本：v1.1（2026-12-01，战士 v5 起；v4 保留用于对比与回滚）
> 适用：角色、怪物、装备、技能特效、地图、UI 图标
> 关联：`docs/ART_DIRECTION.md`、`docs/ART_PIPELINE.md`、`/STYLE.md`、ADR-071/072
> 原则：规范服务于生产；只约束会破坏运行时的东西，不制造无意义配置。

## 1. 资产分类与 ID

| 类别 | ID 格式 | 示例 |
| --- | --- | --- |
| 角色/怪物图层图集 | `<actor>_<slot>` / `<actor>_<slot>_<variant>` | `hero_warrior_v4_body`、`hero_warrior_v4_armor_crimson` |
| 合成回退图集 | `<actor>` | `hero_warrior_v4` |
| 装备外观套装 | `<class>_<set>` | `warrior_crimson`、`warrior_azure` |
| 武器外观 | `<class>_<weapon>` | `warrior_greatsword`、`warrior_battleaxe` |
| 地图图集 | `<map>_<layer>` | `starter_terrain`、`props`、`structures` |
| 特效 | `<family>_<variant>` | `vfx_slash_crescent` |
| UI 图标 | `icon_<templateId>` 或图集帧 | `icon_warrior_sword` |

约束：

- 小写 snake_case，只用 `a-z0-9_`；不以数字开头；
- 一个 ID 只对应一张图集/一个语义；改名必须同时改 manifest 与内容；
- 运行时不得出现裸文件名；一律通过 manifest 解析。

## 2. 目录与两阶段

```text
content/assets/source/<actor>/<slot>[_<variant>]/<direction>_<frame>.png
content/assets/generated/<actor>_<slot>[_<variant>].png
content/assets/generated/<actor>.png                  # 合成回退
content/assets/manifest.json                          # 唯一运行时入口
```

- `source/` 是生成阶段产物，允许非确定性；**不得被运行时引用**；
- `generated/` 是构建阶段产物，确定性、可重复；**不手改**；
- 构建脚本与源脚本都进 Git；源 PNG 体积大时按目录分层提交，但必须可复现。

## 3. 技术帧

| 项 | 值 |
| --- | --- |
| 投影 | 2:1 pseudo-isometric，正交相机 |
| 逻辑格 | 32×32；tile 64×32 |
| 运行时角色帧 | 英雄 v5 80×96；旧职业/怪物 64×96；狼 96×80、史莱姆 64×64 |
| 源渲染 | 320×384（4× 降采样，英雄 v5） |
| 方向 | `n,e,s,w,ne,se,sw,nw`（ADR-065，顺序固定） |
| 图集 | 36 列 × 8 行 = 2880×768（每图层，英雄 v5） |
| 锚点 | 脚底中心；运行时 `setOrigin(0.5, 1)` |
| 透明 | RGBA，背景 alpha=0 |
| 描边 | 构建期 1px 墨线，不进入源渲染 |
| 分带 | 构建期 6 级明度带；金属保留高光爆点 |

### 3.1 动作帧表（36 列）

| 片段 | 帧号 | 帧数 | 循环 | 备注 |
| --- | --- | --- | --- | --- |
| idle | 0–3 | 4 | 是 | 呼吸/重心 |
| walk | 4–9 | 6 | 是 | 两拍步态 |
| run | 10–15 | 6 | 是 | 前倾/腾空 |
| attack | 16–21 | 6 | 否 | 普攻 |
| skill | 22–27 | 6 | 否 | 职业技能攻击 |
| hurt | 28–29 | 2 | 否 | 受击 |
| death | 30–35 | 6 | 否 | 倒地 |

`cast` 仍保留在契约中供旧图集使用；新图集用 `skill`。所有图层必须使用同一
帧表与同一片段边界，禁止某层自定义帧数。

## 4. 角色图层

顺序固定为：

```text
cape → body → armor → shield → weapon → helm（按方向重排）
```

| 图层 | 内容 | 绑定 | 允许为空 |
| --- | --- | --- | --- |
| `cape` | 披风、肩披 | `cape` + `chest` | 是 |
| `body` | 共享基础身体：皮肤、基础内衣、短发、五官、手/脚；不含职业服装 | 全身分段 | 否 |
| `armor` | 胸甲、肩甲、臂甲、腿甲、战裙 | 胸/腰/四肢 | 是 |
| `shield` | 盾 | `forearm.L` | 是 |
| `weapon` | 武器 | `hand.R` | 是 |
| `helm` | 头盔 | `head` | 是 |

方向绘制顺序（manifest 声明，客户端查表）：

| 朝向 | 从后到前 |
| --- | --- |
| `n` | weapon, shield, body, armor, cape, helm |
| `ne` | shield, body, armor, cape, helm, weapon |
| `e` | shield, cape, body, armor, helm, weapon |
| `se` | cape, body, armor, shield, helm, weapon |
| `s` | cape, body, armor, shield, helm, weapon |
| `sw` | weapon, cape, body, armor, shield, helm |
| `w` | weapon, cape, body, armor, shield, helm |
| `nw` | weapon, body, armor, cape, shield, helm |

规则（依据 Mir 1.5/3.0 源码常量，见 `ART_BASELINE.md` §1.1）：

- 武器在 `w/n/nw/sw` 被身体遮挡，在 `e/s/ne/se` 盖住身体；
- 盾在左臂，前后关系与右手武器相反；
- 背面朝相机时披风盖住躯干，正面时在身后；
- 头盔在最高层附近；武器盖住身体时也在头盔之上（过顶攻击可读）；
- 头盔不得遮住脚底/朝向；武器/披风不得把脚底锚点盖没；
- 同一装备在不同方向的轮廓、光位、脚底位置一致。

### 4.1 共享 base body（ADR-074）

所有职业共用 `hero_base_v1_body`，职业差异只来自 `armor` / `shield` /
`weapon` / `helm` / `cape` 图层。

- 内容（CLASSIC 方向）：古铜肤色、深蓝缠腰布/腰带、短发包 + 发髻、五官、
  裸手/裸脚；无盔甲、武器、披风、头盔、靴子或手套；
- 构建：4× 降采样、5 级明度、24 色锁定、硬 alpha、3×3 中值（跳过头部）、
  1px 墨线；不使用全屏 Bayer 抖动，避免皮肤出现沙粒噪声；
- 尺寸：8 方向 × 36 帧，运行时 `80×96`，源渲染 `320×384`；
- 骨架、相机、帧表与脚底锚点必须与 `hero_warrior_v5_body` 一致，旧装备层
  才能继续绑定；
- `classSheets` 的 `warrior` / `mage` / `taoist` 全部指向
  `hero_base_v1_body`；无装备时服务端投影空外观，客户端落到该图集；
- 只装备武器时使用 manifest 的 `base_underwear` 外观集（仅 `body`），让武器
  挂在裸身上；
- 旧 `hero_warrior_v5_body`、`hero_mage_v2`、`hero_taoist_v2` 保留用于回滚，
  不再被 `classSheets` 引用；
- 源工程 `scripts/art/blender/studio/base.py`，渲染
  `blender -b -P scripts/art/blender/render_base.py -- --all`，构建
  `pnpm assets:build:base`，门禁 `pnpm art:qa:base`；
- 方向候选 HEAVY / LEAN / RETRO 保留在 `studio/base_*.py`，
  `render_base.py -- --variant <name>` 可重渲；它们不是正式资产，不进入
  manifest，选择记录见 `docs/phase-reports/alpha-06/base-variants/`。

### 4.2 法师装备层（ADR-075）

- 资产：`hero_mage_v4_armor_robe`（长袍 + 宽袖 + 布鞋 + 内衬裤）、
  `hero_mage_v4_helm_hat`（尖帽）、`hero_mage_v4_weapon_staff`（木杖 +
  冷蓝法球 + 符坠），另有一张合成回退 `hero_mage_v4`；
- 外观集 `mage_robe` 的 `body` 槽指向 `hero_base_v1_body`，**没有法师身体
  层**；武器集键为 `mage_staff`，九件法师武器共用该杖型；
- 构建与 base 相同：4× 降采样、5 级明度、`MAGE_PALETTE` 锁定调色板、硬
  alpha、3×3 中值、1px 冷墨线；渲染 `pose_motion=2.0` 与 base 的待机摆幅
  一致；脚底锚点直接读 `content/assets/source/hero_base_v1/body`，保证与
  共享身体逐帧对齐；
- 源工程 `scripts/art/blender/studio/mage.py`，渲染
  `blender -b -P scripts/art/blender/render_mage.py -- --all`，构建
  `pnpm assets:build:mage`，门禁 `pnpm art:qa:mage`；
- v1 限制：所有护甲等级共用一套袍型，尖帽不可单独更换，道士装备层未建。

## 5. Manifest 契约

角色图集沿用 `characters`：

```json
{
  "id": "hero_warrior_v4_body",
  "image": "hero_warrior_v4_body.png",
  "frameWidth": 80,
  "frameHeight": 96,
  "directions": ["n", "e", "s", "w", "ne", "se", "sw", "nw"],
  "frames": 36,
  "kind": "hand-authored",
  "animations": {
    "idle": { "frames": [0, 1, 2, 3], "frameMs": 190, "loop": true },
    "walk": { "frames": [4, 5, 6, 7, 8, 9], "frameMs": 110, "loop": true },
    "run": { "frames": [10, 11, 12, 13, 14, 15], "frameMs": 85, "loop": true },
    "attack": { "frames": [16, 17, 18, 19, 20, 21], "frameMs": 90, "loop": false },
    "skill": { "frames": [22, 23, 24, 25, 26, 27], "frameMs": 110, "loop": false },
    "hurt": { "frames": [28, 29], "frameMs": 140, "loop": false },
    "death": { "frames": [30, 31, 32, 33, 34, 35], "frameMs": 140, "loop": false }
  }
}
```

外观段：

```json
{
  "appearance": {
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
    "weapons": {
      "warrior_greatsword": "hero_warrior_v4_wpn_greatsword"
    }
  }
}
```

每个被引用的图集必须存在于 `characters`；帧表必须与 `body` 一致；缺失引用由
契约测试拒绝。

## 6. 内容与外观

| 内容字段 | 位置 | 含义 |
| --- | --- | --- |
| `appearance` | 武器条目 | 武器图集 id（如 `warrior_greatsword`） |
| `appearanceSet` | 护甲条目 | 护甲套装 id（如 `warrior_crimson`） |
| `appearance.set` / `.weapon` | 职业条目 | 缺省外观 |

- 服务端只把外观 id 放进公开 `PlayerState`：`appearanceSet`、
  `weaponAppearance`；
- 护甲模板由职业共用：战士读取物品的 `appearanceSet`（crimson / azure），
  其余职业使用 `classes[classId].appearance.set`（ADR-075）；武器仍按物品
  `appearance` 解析，缺省回退职业 `weapon`；
- 头盔/盾牌/披风当前由 `appearanceSet` 决定（ADR-072 §2.4）；
- 客户端不得从背包推断他人外观，也不得把外观写回服务端。

## 7. 构建与校验

构建必须检查：

1. 每个图层每个方向 36 帧文件齐全，尺寸 320×384；
2. 透明背景，角色占画格比例在合理区间（不裁切、不超出）；
3. 脚底锚点：最低不透明像素与画格底边的距离在容差内；
4. 同一图层的所有方向使用同一光照/相机；
5. 图集 2880×768，未用像素透明；
6. 帧表连续、无重叠、无越界；
7. 同一输入重复构建字节一致（GIT 脏检查或哈希）；
8. manifest 引用全部可解析，图层帧表一致。

v1.1 起增加画面判据（`pnpm art:qa`，阈值见 `ART_DIRECTION.md` §0.1）：

9. 合成帧亮度 p50 在 70–140，避免「剪影清楚但材质是暗块」；
10. 色相簇 ≥3，保证钢/主体/金色至少三类可辨；
11. 相邻帧**块级运动**（4×4 覆盖率，抗渲染噪声）与片段唯一帧达标，拒绝
    「有帧数没动作」；
12. 脚底锚点 = 帧底；空帧 = 0；
13. `art:qa` 非零退出即视为构建失败，不得只靠肉眼放行。

构建脚本输出 `build-report.json`：图层、帧数、锚点偏移、空帧数量。QA 报告
（`--json`）与 contact sheet 一并进入 `docs/phase-reports/<slice>/`。

材质分区规范见 `ART_DIRECTION.md` §0.1：每套护甲必须有钢/主体/金/皮革/阴影
五个明度角色，禁止整件同材质。

## 8. 来源、许可与评审

- 每个正式资产在 `content/assets/PROVENANCE.md` 记录：生成工具/版本、
  模型/种子、prompt（如用 AI）、日期、修改、许可、批准人；
- 不使用来源不明的第三方素材；传奇只作为方向与比例参考；
- 未经真实游戏尺寸（1280×720 / 1600×1000）截图评审，不得批量扩展；
- 评审清单见 `docs/ART_PIPELINE.md` §7。

## 9. 命令（目标）

```bash
# 生成（Blender；预览只渲 s 方向）
/opt/blender/blender -b -P scripts/art/blender/render_warrior.py -- --look crimson --preview
# 正式渲染
/opt/blender/blender -b -P scripts/art/blender/render_warrior.py -- --look all
# 构建（确定性；图集 + 元数据 + 校验）；--actor 选择母版版本
pnpm exec tsx content/assets/buildCharacter.ts --actor v5
# 质量门禁（比例/明度/运动/锚点/色相）
pnpm art:qa
# 评审用 contact sheet（草地背景，1x/2x/3x 可选）
pnpm art:sheet -- --scale 2
# manifest 变化后
pnpm maps:compile
```
