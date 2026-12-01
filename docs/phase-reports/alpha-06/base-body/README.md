# 共享基础裸身（Classic Mir 方向 / Alpha 0.6 / ADR-074）

- 日期：2026-12-01
- 资产：`hero_base_v1_body`
- 目标：三职业默认使用同一身体；除基础内衣外无任何穿着，无盔甲、无武器；
  未来职业差异只来自装备与武器图层。
- 方向：四个候选（CLASSIC / HEAVY / LEAN / RETRO）中选定 **CLASSIC**，
  证据与未采用方向见 [base-variants](../base-variants/README.md)。

## 交付

| 项       | 值                                                              |
| -------- | --------------------------------------------------------------- |
| 方向     | 8（`n/e/s/w/ne/se/sw/nw`）                                      |
| 帧       | 36（idle 4、walk 6、run 6、attack 6、skill 6、hurt 2、death 6） |
| 运行时帧 | `80×96`                                                         |
| 源渲染   | `320×384`，4× 降采样                                            |
| 图层     | 仅 `body`                                                       |
| 内容     | 古铜色皮肤、深蓝缠腰布/腰带、短发包 + 发髻、五官、裸手/裸脚     |
| 构建     | 4× 降采样、5 级明度、24 色锁定、硬 alpha、3×3 中值、1px 墨线    |
| 不含     | 盔甲、头盔、披风、武器、靴子、手套、胡须                        |
| 脚底锚点 | 最低不透明行 = 帧底，`setOrigin(0.5, 1)`                        |

源工程与命令：

```bash
/opt/blender/blender -b -P scripts/art/blender/render_base.py -- --all
pnpm exec tsx content/assets/buildCharacter.ts --actor base
pnpm art:qa:base
```

## 证据

| 文件                                                     | 内容                         |
| -------------------------------------------------------- | ---------------------------- |
| [contact-sheet-s-3x.png](contact-sheet-s-3x.png)         | 南向 7 个片段，3×            |
| [contact-sheet-e-3x.png](contact-sheet-e-3x.png)         | 东向，3×                     |
| [contact-sheet-n-3x.png](contact-sheet-n-3x.png)         | 北向，3×                     |
| [contact-sheet-s-1x.png](contact-sheet-s-1x.png)         | 真实 1× 尺寸                 |
| [variant-comparison-3x.png](variant-comparison-3x.png)   | 四方向候选对比，CLASSIC 已选 |
| [ingame-base-town-1280.png](ingame-base-town-1280.png)   | 1280×720 主城实机            |
| [ingame-base-wilds-1280.png](ingame-base-wilds-1280.png) | 1280×720 野外实机            |
| [qa.json](qa.json)                                       | `art:qa:base` 完整报告       |
| [build-report.json](build-report.json)                   | 图集空帧/脚底偏移            |

`pnpm art:qa:base` 结果（8 方向全部通过）：

- 南向：高 79%、宽 51%、中位亮度 138、色相簇 3；
- 锚点：idle 全部贴帧底；walk/run/attack/skill/hurt 在 6px 容差内；
- 运动：idle/walk/run/attack/skill/hurt 均高于阈值；
- 说明：base 无披风/护胫，北向死亡相邻帧变化下限为 5 个 4×4 块；身高、
  明度、色相、运动与锚点均使用与 v5 相同的阈值，不再放宽。

## 外观接线

- `manifest.classSheets` 三职业全部指向 `hero_base_v1_body`；
- `manifest.appearance.sets.base_underwear` 只含 `body`，供“只装备武器”时
  挂载武器层；
- 无装备：服务端返回空 `appearanceSet` / `weaponAppearance` → class sheet
  = 共享裸身；
- 装备护甲：沿用 ADR-072 的 `warrior_crimson` / `warrior_azure` 套装；
- 旧 `hero_warrior_v5`、`hero_mage_v2`、`hero_taoist_v2` 保留用于回滚，
  不再被 `classSheets` 引用。

## 验证

| 命令                              | 结果                     |
| --------------------------------- | ------------------------ |
| `pnpm art:qa`                     | PASS `hero_warrior_v5`   |
| `pnpm art:qa:base`                | PASS `hero_base_v1_body` |
| `pnpm test`                       | 880/880                  |
| `pnpm typecheck`                  | 全部 workspace 通过      |
| `pnpm lint`                       | 通过                     |
| `pnpm build`                      | 通过                     |
| `playwright classes/combatSample` | 10/10                    |
| `playwright equipment`            | 1/1                      |

## 未验证 / 后续

- 只装备武器（无护甲）的服务端投影没有单独的 E2E，只做了逻辑与类型验证；
- 旧战士套装仍使用 `hero_warrior_v5_body`，尚未切到 base body；
- 法师/道士装备层尚未建立，无装备时三职业完全相同是当前预期；
- 这版仍是 Blender 母版 + 像素化构建，不是手绘逐像素；若要更贴近原作，
  需要单独立“像素母版”切片，而不是继续调渲染参数；
- HEAVY / LEAN / RETRO 只做了构建与目视对比，没有跑 `art:qa`；源图已移出
  `content/`，模块保留在 `studio/base_*.py`；
- 方向选择已完成，逐帧美术评审仍未做。
