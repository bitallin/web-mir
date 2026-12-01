# 资源来源记录

> 生成阶段与构建阶段分离：Blender 脚本产出 `source/`，TypeScript 构建脚本
> 产出 `generated/` 与 manifest 数据。所有资源均为项目原创，无第三方素材。

## AI 概念图（2026-12-01 起）

`content/assets/concepts/` 下是**参考用概念图**，不被运行时引用。

- 工具：本机 ComfyUI 0.46.0（A100 80GB），模型
  `qwen_image_2.1_turbo_bf16` + `qwen3vl_8b_bf16` + `qwen_image_2.1_vae_bf16`；
- 生成：`pnpm art:concepts`（`content/assets/generateConcepts.ts`，工作流在
  `content/assets/comfy/workflows/`），直连 HTTP，本地推理，零外部付费 API；
- 溯源：每张图的 prompt、seed、模型、工作流 SHA-256、耗时、图像 SHA-256 与
  是否带 alpha 见 `content/assets/concepts/manifest.json`；
- 其中 `town-gate-dusk-variant` 由参考图编辑产出（保留主城布局改夜晚），
  `class-taoist-v4-sprite` 为 768×1152 竖构图、原生 RGBA 透明背景；
- 使用边界：概念图只用于剪影/主色/材质语言参考，正式像素仍由 Blender 母版
  经确定性构建产出。

```bash
COMFYUI_URL=http://10.30.0.23:8783 pnpm art:concepts
```

## Alpha 0.6 美术生产体系：战士 v5（2026-12-01）

- 生成：同一 `scripts/art/blender/studio/` 母版（v4 保留可复现）；
  `render_warrior.py --out content/assets/source/hero_warrior_v5` 输出新目录；
- 变更：钢制肩甲/臂甲/胫甲/铁靴取代单色绯红；金饰边加粗到源图 ≥2px；
  胸口金色纹章；头盔角/盾面/剑刃加大；头 + 盔骨骼缩放 0.9；attack 蓄力
  改为过顶下劈；idle 相位错开（v4 第 0/2 帧完全相同）；
- 构建：`content/assets/buildCharacter.ts --actor v5`（4× 降采样 +
  饱和度 ×1.10 + 5 级分带 + 1px 墨线 + 36×8 打包 + 脚底锚点）；
- 质量门禁：`pnpm art:qa`（比例/明度/运动/锚点/色相），报告与 contact
  sheet 在 `docs/phase-reports/alpha-06/warrior-v5/`；
- AI 边界：Qwen 参考图重绘只作设计目标，未进入正式帧（ADR-073）。

```bash
BLENDER_GPU_INDEX=3 /opt/blender/blender -b -P scripts/art/blender/render_warrior.py -- \
  --all --samples 16 --out content/assets/source/hero_warrior_v5
pnpm assets:build:hero      # --actor v5
pnpm art:qa
pnpm maps:compile
```

## Alpha 0.6 美术生产体系：战士 v4（2026-12-01）

- 生成：`scripts/art/blender/studio/`（scene/geometry/rig/clips/warrior/render）
  - `scripts/art/blender/render_warrior.py`；
- 工具：Blender 4.5.17 LTS，Cycles CUDA（RTX 4090），脚本建模 + 分段刚性
  骨骼 + 36 帧姿势库；零外部付费 API；
- 构建：`content/assets/buildCharacterV4.ts`（4× 降采样 + 饱和度 ×1.28 +
  6 级明度分带 + 1px 墨线 + 36×8 打包 + 脚底锚点校准）；
- 分件：body、cape（crimson/azure）、armor（crimson/azure）、helm
  （crimson/azure）、weapon（greatsword/battleaxe）、shield
  （crimson/azure）；
- 运行时图集：每个分件 80×96，36 帧 × 8 方向，2880×768；
- 合成回退：`hero_warrior_v4.png`（crimson + greatsword）、
  `hero_warrior_v4_azure.png`；
- 概念阶段：本机 ComfyUI（Qwen Image 2.1 Turbo）模型齐全，但模板库网络
  被重置、MCP 文件系统与项目隔离，本轮未生成概念图；所有正式像素来自
  Blender 脚本；
- 修改：不手改 `generated/`；改脚本后重新渲染并 `pnpm assets:build:hero`。

```bash
/opt/blender/blender -b -P scripts/art/blender/render_warrior.py -- --all --samples 12
pnpm exec tsx content/assets/buildCharacter.ts --actor v4   # v4 重建
pnpm maps:compile
```

## Alpha 0.5 视觉重构切片 2：世界美术（2026-11-30）

地表、道具与建筑改为**确定性代码绘制**（ADR-070），构建产物仍是 PNG 图集；
Blender 继续只负责角色与怪物。所有像素由 `content/assets/paint*.ts` 里的
种子函数生成，无第三方素材。

| 资源                  | 生成                                                                     | 构建               | 运行时        |
| --------------------- | ------------------------------------------------------------------------ | ------------------ | ------------- |
| `starter_terrain.png` | `paintTerrain.ts`（66 张 64×32：草/土/石/水/四向路缘/水岸/贴花）         | `buildWorldArt.ts` | 512×288，8 列 |
| `props.png`           | `paintProps.ts`（14 张 128×192：树/灌木/岩/桩/断柱/墙段/栅栏/火把/路牌） | 同上               | 768×576，6 列 |
| `structures.png`      | `paintStructures.ts`（6 张 192×256：民居×2/商店/哨塔/水井/城门）         | 同上               | 576×512，3 列 |

地图来源：

- `content/maps/starter_wilds.tmj` 与 `starter_town.tmj` 的 tile 层由
  `scripts/maps/composeWilds.ts` / `composeTown.ts` 生成（显式布局常量 +
  确定性哈希/噪声）；对象层（出生点、传送门、NPC、刷怪点）为人工数据，生成器
  原样保留。生成器幂等，重复执行结果一致。
- 编译产物 `content/maps/compiled/*.json` 只由 `pnpm maps:compile` 生成。

命令：

```bash
pnpm world:build     # 三张世界图集 + manifest tilesets
pnpm maps:compose    # 重排荒野与主城 tile 层（保留对象层）
pnpm maps:compile    # 生成运行时地图与校验和
```

修改记录：不手改 `generated/` 下的 PNG；改画笔后重跑 `pnpm world:build`，
再 `pnpm maps:compile`（checksum 会随图集版本一起更新）。

## Alpha 0.5 视觉重构切片 1（2026-11-30）

「Classic Mir · Modern Quality」方向纠偏（ADR-067）。战士母版 v3 重做，
装备拆为独立图层，构建阶段加入分带/勾边。

| 资源                          | 源                                | 工具/模型                                               | 构建                                                                                  | 运行时图集            |
| ----------------------------- | --------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------- | --------------------- |
| `hero_warrior_v3.png`（合成） | `source/hero_warrior_v3/<layer>/` | Blender 4.5.17 LTS，Cycles GPU，脚本建模 + 分段刚性骨骼 | `buildSpritesV3.ts`（3× 降采样 + 饱和度 ×1.28 + 6 级明度分带 + 1px 墨线 + 16×8 打包） | 64×96，16 帧 × 8 方向 |
| `hero_warrior_v3_cape.png`    | 同上                              | 同上                                                    | 同上（单层图集）                                                                      | 64×96，16×8           |
| `hero_warrior_v3_body.png`    | 同上                              | 同上                                                    | 同上                                                                                  | 64×96，16×8           |
| `hero_warrior_v3_armor.png`   | 同上                              | 同上                                                    | 同上                                                                                  | 64×96，16×8           |
| `hero_warrior_v3_helm.png`    | 同上                              | 同上                                                    | 同上                                                                                  | 64×96，16×8           |
| `hero_warrior_v3_weapon.png`  | 同上                              | 同上                                                    | 同上                                                                                  | 64×96，16×8           |
| `hero_warrior_v3_azure.*`     | `source/hero_warrior_v3_azure/`   | 同上（第二套外观：钢蓝甲 + 银边 + 军刀）                | 同上                                                                                  | 同上                  |

脚本与命令：

```bash
BLENDER_GPU_INDEX=3 /opt/blender/blender -b -P scripts/art/blender/render_hero_v3.py -- crimson
BLENDER_GPU_INDEX=3 /opt/blender/blender -b -P scripts/art/blender/render_hero_v3.py -- azure
pnpm exec tsx content/assets/buildSpritesV3.ts
```

模型说明：

- 躯干/四肢为按关节推进的胶囊网格（`tube` 扫掠），每段刚性绑定到对应骨骼；
- 护甲为球冠裁切 + 实体化得到的板件，平直着色以保留硬边；
- 图层：`cape/body/armor/helm/weapon`，渲染时逐层隐藏无关物体；
- 相机与光位沿用 ADR-066：正交 2:1、仰角 30°、方位 45°，左上主光；
- 渲染尺寸 192×288（3× 降采样到 64×96）。

## Alpha 0.4 体验切片（2026-11-30）

| 资源                         | 源                               | 工具/模型                                                | 构建                                               | 运行时图集            |
| ---------------------------- | -------------------------------- | -------------------------------------------------------- | -------------------------------------------------- | --------------------- |
| `hero_warrior_v2.png`        | `source/hero_warrior_v2/`        | Blender 4.5.17 LTS，Cycles GPU，本项目脚本建模与骨骼动画 | `buildSprites.ts`（2× 降采样 + 描边 + 16×8 打包）  | 64×96，16 帧 × 8 方向 |
| `hero_mage_v2.png`           | `source/hero_mage_v2/`           | 同上                                                     | `buildSprites.ts`                                  | 64×96，16 帧 × 8 方向 |
| `hero_taoist_v2.png`         | `source/hero_taoist_v2/`         | 同上                                                     | `buildSprites.ts`                                  | 64×96，16 帧 × 8 方向 |
| `monster_forest_wolf_v2.png` | `source/monster_forest_wolf_v2/` | 同上                                                     | `buildSprites.ts`                                  | 96×80，12 帧 × 8 方向 |
| `monster_wild_slime.png`     | `source/monster_wild_slime/`     | 同上（缩放/挤压动画）                                    | `buildSprites.ts`                                  | 64×64，10 帧 × 8 方向 |
| `starter_terrain.png`        | `source/terrain/*.png`           | Blender 程序化材质渲染的连续地面，2:1 相机               | `buildTiles.ts`（菱形裁切 + 2× 降采样 + 4×2 图集） | 64×32 × 8             |
| `props.png`                  | `source/props/*.png`             | Blender 建模（树/灌木/岩石/断柱）                        | `buildProps.ts`（3× 降采样 + 接触阴影 + 2×2 图集） | 128×192 × 4           |

脚本：

- `scripts/art/blender/render_hero.py`
- `scripts/art/blender/render_monsters.py`
- `scripts/art/blender/render_terrain.py`
- `scripts/art/blender/render_props.py`
- `content/assets/buildSprites.ts`、`buildTiles.ts`、`buildProps.ts`

命令（在仓库根目录，GPU 2/3 空闲）：

```bash
/opt/blender/blender -b -P scripts/art/blender/render_hero.py -- warrior
/opt/blender/blender -b -P scripts/art/blender/render_monsters.py -- wolf
/opt/blender/blender -b -P scripts/art/blender/render_monsters.py -- slime
/opt/blender/blender -b -P scripts/art/blender/render_terrain.py
/opt/blender/blender -b -P scripts/art/blender/render_props.py
pnpm exec tsx content/assets/buildSprites.ts
pnpm exec tsx content/assets/buildTiles.ts
pnpm exec tsx content/assets/buildProps.ts
```

## 许可与修改记录

- 许可：项目原创，随仓库授权；不含任何第三方模型、贴图或扫描资产。
- 模型：全部由脚本中的基础几何体（立方体、球、圆柱、锥体）组合，无外部
  下载；骨架为脚本创建的刚性骨骼绑定。
- 光照：统一主光自屏幕左上、冷色补光自右下、暖色轮廓光自背后，与
  `docs/ART_DIRECTION.md` 的光位约束一致。
- 相机：正交 2:1（仰角 30°、方位 45°），与 `apps/game-web/src/game/projection.ts`
  的屏幕轴一致；方向通过旋转角色而非移动相机，保证八个方向光位一致。
- 修改：不手改 `generated/` 下的 PNG；改源脚本后重新渲染并由构建脚本产出。
- 未使用 ComfyUI 生成本次资源；ComfyUI 仅作为后续贴图/概念探索工具，接入时
  需在此记录 provider、model、prompt、seed 与成本。
