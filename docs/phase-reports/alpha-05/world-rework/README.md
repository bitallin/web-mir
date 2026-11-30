# Alpha 0.5 视觉重构切片 2：世界美术重做

> 日期：2026-11-30
> 关联：ADR-070（代码绘制世界美术）、ADR-067（Classic Mir · Modern Quality）
> 前序：`docs/phase-reports/alpha-05/art-rework/`（战士母版 v3）

## 目标

把 Alpha 0.4 的「草地棋盘格 + 直路 + 网格撒树 + 蓝色方块建筑」换成传奇式的
野外与城镇：有纹理与路缘的地表、成组的树丛、废墟庭院、水塘、石板广场与
单体建筑，且全部可在真实游戏中运行。

## 交付

| 项 | 之前 | 现在 |
| --- | --- | --- |
| 地表 tile | 8 张（Blender 渲染的无缝板裁切） | **66 张**代码绘制：草地 4 变体、森林地表 3、土 5、石 5、水 5、四向路缘 8、四向水岸 4、草簇/花/碎石/裂纹/落叶/蘑菇 |
| 道具 | 4 张（树/灌木/岩/断柱） | **14 张**：三种阔叶/针叶/枯树、灌木、岩、树桩、断柱、墙段、栅栏、火把、路牌 |
| 建筑 | 无（用 `drawWall` 画灰蓝色立方体） | **6 张** 192×256：红顶民居、蓝顶民居、商店、哨塔、水井、城门 |
| 地图 | 手工 tmj，草地棋盘格、直角路、格点树 | 显式布局 + 确定性生成：蜿蜒土路、水塘岸线、废墟庭院、树丛林缘；主城石板广场、建筑、水井、火把 |
| 渲染 | 按 tile 名字硬编码墙/树 | `sprite: "<tileset>:<gid>"` 数据驱动，脚底 Y 排序 |

## 证据（真实浏览器）

- `final-01-town-1280.png`、`final-02-wilds-1280.png`、
  `final-03-wilds-canvas-1280.png`、`final-04-combat-1280.png`
- `final-05-wilds-1600.png`（1600×1000 验收尺寸）
- 美术评审用图：`terrain-preview.png`、`terrain-atlas.png`、
  `props-atlas-3x.png`、`edge-preview.png`

## 命令

```bash
pnpm world:build      # 三张世界图集 + manifest tilesets（alpha0.11.0）
pnpm maps:compose     # 重排荒野/主城 tile 层（保留对象层，幂等）
pnpm maps:compile     # 生成运行时地图与 checksum
node scripts/visual-audit/capture-art-rework.mjs docs/phase-reports/alpha-05/world-rework final
```

## 门禁结果

| 命令 | 结果 |
| --- | --- |
| `pnpm lint` | 通过 |
| `pnpm typecheck` | 通过（根 tsconfig 已纳入 `scripts/**/*.ts`） |
| `pnpm test` | 876/876（111 文件） |
| `pnpm build` | 通过 |
| `pnpm maps:compile` | 4 张地图重编译，checksum 一致 |

## 设计与实现要点

1. **地表不能按 tile 独立上噪**：64×32 的菱形相邻边无法对齐，任何低频噪声都会
   打印出菱形网格。改为「统一底色 + 内部细节 + 贴花承担变化」，并把菱形遮罩
   外扩 6% 消除 1px 缝隙。
2. **材质变体不能差太多**：变体色差压到 3%，大尺度变化交给地图生成器的噪声
   选材；否则远看是拼布。
3. **树冠整体受光**：叶团只留暗缝，避免「一堆明暗球」；树整体缩到 ~0.76 高度，
   避免五格高的巨型树。
4. **地图数据与美术解耦**：tmj 只写 gid；换画风只需重跑 `world:build`。
5. **对象层零改动**：出生点、传送门、NPC、36 个刷怪点原样保留；生成器对锚点
   周围 3×3 清空碰撞与道具。

## 未完成 / 风险

- 树冠仍是程序化团块（TD-CLI-51），距离手绘传奇树还有差距。
- 怪物与法师/道士仍是 v2 母版（TD-CLI-53），同屏风格落差明显。
- 建筑只有正/右侧面，无可进入内部（TD-CLI-52）。
- 生成器是 tile 层的唯一写入口；Tiled 手工微调会被下次 `maps:compose` 覆盖
  （TD-CLI-54）。
- E2E 子集 13/13（foundation / combat / classes / combatSample）；全量 E2E 未重跑。
- 人类美术评审未进行：本切片供产品负责人评审，**评审前不批量扩展**。
