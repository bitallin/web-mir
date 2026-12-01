# 法师装备层 v1（2026-12-01）

关联：ADR-075、ADR-074、`docs/ART_DIRECTION.md` §3、`docs/ART_ASSET_SPEC.md` §4.2

## 交付内容

- `hero_mage_v4_armor_robe`：长袍、宽袖、布鞋、深色内衬裤；
- `hero_mage_v4_helm_hat`：尖帽（窄檐 + 金箍 + 玉饰）；
- `hero_mage_v4_weapon_staff`：木杖、三爪托、冷蓝法球、符坠；
- `hero_mage_v4`：合成回退图集；
- 外观集 `mage_robe`（body 指向 `hero_base_v1_body`）与武器集
  `mage_staff`；manifest `alpha0.15.0`，四张地图重编译。

## 生产命令

```bash
/opt/blender/blender -b -P scripts/art/blender/render_mage.py -- --preview --directions s,e,n,w
/opt/blender/blender -b -P scripts/art/blender/render_mage.py -- --all
pnpm assets:build:mage
pnpm art:qa:mage
pnpm maps:compile
```

全量渲染：8 方向 × 36 帧 × 3 组，279 秒（RTX 4090，16 spp）；
每组图集 36 列 × 8 行 = 2880×768，`empty=0`。

## 门禁结果

| 项目 | 结果 |
| --- | --- |
| `pnpm art:qa:mage` | PASS：南向高 83%、宽 64%、亮度中值 80、色相簇 3 |
| `pnpm art:qa`（战士 v5） | PASS（未改动） |
| `pnpm art:qa:base` | PASS（未改动） |
| `pnpm test` | 881/881 |
| `pnpm lint` / `typecheck` / `build` | 通过 |
| E2E `equipment.spec.ts` | 2/2（战士既有 + 法师新增） |
| 8584 真实 Chromium | PASS：`mage_robe` + `mage_staff`，四图层，无页面错误 |

`qa.json` 保存逐方向的高度、宽度、明度与运动读数。

## 视觉证据

- `contact-sheet-s-1x.png` / `contact-sheet-s-3x.png`：全部八个片段；
- `contact-sheet-n-1x.png`：背面；
- `mage-armored-1280.png`：E2E 真实浏览器 1280×720，布甲 + 法杖；
- `mage-armored-canvas-1280.png`：隐藏 HUD 后的裸画布，便于看角色本身；
- `ingame-dev-1280.png` / `ingame-dev-canvas-1280.png`：开发栈 84–87 重启、
  发布并激活 `2026.12.01.1` 之后的 8584 实测截图（四图层、无页面错误）。

## 内容发布

- Release `2026.12.01.1`（checksum `991b9ea2910b…`，变更 10）：
  `classes.mage.appearance` 与九件法师武器的 `appearance`；
- 发布前需重启 Control API 加载含 `appearance` 的 class schema（旧进程会以
  “Unrecognized key: appearance” 拒绝 classes 草稿）；
- 激活后 Game Server 5 秒内刷新，日志确认新版本；
- 旧 Room 保留旧内容，需回到角色或刷新页面进入新 Room。

## 已知限制

- 所有法师护甲等级共用一套袍型，尖帽不可单独更换；
- 长袍为刚性蒙皮（torso 绑 `chest`、裙摆绑 `hips`），大步行走时腿会从裙摆
  后露出，已用深色内衬裤兜底，不是逐帧布料模拟；
- 死亡的袍型仍偏“缩成一团”，与 TD-CLI-49 同类；
- 道士装备层未建，仍为共享裸身；
- 人类美术评审未完成；图集纹理内存继续上升（TD-CLI-43）。
