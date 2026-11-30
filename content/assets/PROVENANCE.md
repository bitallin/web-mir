# 资源来源记录

> 生成阶段与构建阶段分离：Blender 脚本产出 `source/`，TypeScript 构建脚本
> 产出 `generated/` 与 manifest 数据。所有资源均为项目原创，无第三方素材。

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
