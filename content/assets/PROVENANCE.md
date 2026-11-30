# 资源来源记录

> 生成阶段与构建阶段分离：Blender 脚本产出 `source/`，TypeScript 构建脚本
> 产出 `generated/` 与 manifest 数据。所有资源均为项目原创，无第三方素材。

## Alpha 0.5 视觉重构切片 1（2026-11-30）

「Classic Mir · Modern Quality」方向纠偏（ADR-067）。战士母版 v3 重做，
装备拆为独立图层，构建阶段加入分带/勾边。

| 资源 | 源 | 工具/模型 | 构建 | 运行时图集 |
| --- | --- | --- | --- | --- |
| `hero_warrior_v3.png`（合成） | `source/hero_warrior_v3/<layer>/` | Blender 4.5.17 LTS，Cycles GPU，脚本建模 + 分段刚性骨骼 | `buildSpritesV3.ts`（3× 降采样 + 饱和度 ×1.28 + 6 级明度分带 + 1px 墨线 + 16×8 打包） | 64×96，16 帧 × 8 方向 |
| `hero_warrior_v3_cape.png` | 同上 | 同上 | 同上（单层图集） | 64×96，16×8 |
| `hero_warrior_v3_body.png` | 同上 | 同上 | 同上 | 64×96，16×8 |
| `hero_warrior_v3_armor.png` | 同上 | 同上 | 同上 | 64×96，16×8 |
| `hero_warrior_v3_helm.png` | 同上 | 同上 | 同上 | 64×96，16×8 |
| `hero_warrior_v3_weapon.png` | 同上 | 同上 | 同上 | 64×96，16×8 |
| `hero_warrior_v3_azure.*` | `source/hero_warrior_v3_azure/` | 同上（第二套外观：钢蓝甲 + 银边 + 军刀） | 同上 | 同上 |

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

| 资源 | 源 | 工具/模型 | 构建 | 运行时图集 |
| --- | --- | --- | --- | --- |
| `hero_warrior_v2.png` | `source/hero_warrior_v2/` | Blender 4.5.17 LTS，Cycles GPU，本项目脚本建模与骨骼动画 | `buildSprites.ts`（2× 降采样 + 描边 + 16×8 打包） | 64×96，16 帧 × 8 方向 |
| `hero_mage_v2.png` | `source/hero_mage_v2/` | 同上 | `buildSprites.ts` | 64×96，16 帧 × 8 方向 |
| `hero_taoist_v2.png` | `source/hero_taoist_v2/` | 同上 | `buildSprites.ts` | 64×96，16 帧 × 8 方向 |
| `monster_forest_wolf_v2.png` | `source/monster_forest_wolf_v2/` | 同上 | `buildSprites.ts` | 96×80，12 帧 × 8 方向 |
| `monster_wild_slime.png` | `source/monster_wild_slime/` | 同上（缩放/挤压动画） | `buildSprites.ts` | 64×64，10 帧 × 8 方向 |
| `starter_terrain.png` | `source/terrain/*.png` | Blender 程序化材质渲染的连续地面，2:1 相机 | `buildTiles.ts`（菱形裁切 + 2× 降采样 + 4×2 图集） | 64×32 × 8 |
| `props.png` | `source/props/*.png` | Blender 建模（树/灌木/岩石/断柱） | `buildProps.ts`（3× 降采样 + 接触阴影 + 2×2 图集） | 128×192 × 4 |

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
