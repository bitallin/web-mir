# 共享基础裸身（Alpha 0.6 / ADR-074）

- 日期：2026-12-01
- 资产：`hero_base_v1_body`
- 目标：三职业默认使用同一身体；除基础内衣外无任何穿着，无盔甲、无武器；
  未来职业差异只来自装备与武器图层。

## 交付

| 项       | 值                                                              |
| -------- | --------------------------------------------------------------- |
| 方向     | 8（`n/e/s/w/ne/se/sw/nw`）                                      |
| 帧       | 36（idle 4、walk 6、run 6、attack 6、skill 6、hurt 2、death 6） |
| 运行时帧 | `80×96`                                                         |
| 源渲染   | `320×384`，4× 降采样                                            |
| 图层     | 仅 `body`                                                       |
| 内容     | 皮肤、基础短裤/腰带、中性短发、五官、裸手/裸脚                  |
| 不含     | 盔甲、头盔、披风、武器、靴子、手套、胡须                        |
| 脚底锚点 | 最低不透明行 = 帧底，`setOrigin(0.5, 1)`                        |

源工程与命令：

```bash
/opt/blender/blender -b -P scripts/art/blender/render_base.py -- --all
pnpm exec tsx content/assets/buildCharacter.ts --actor base
pnpm art:qa:base
```

## 证据

| 文件                                                     | 内容                   |
| -------------------------------------------------------- | ---------------------- |
| [contact-sheet-s-3x.png](contact-sheet-s-3x.png)         | 南向 7 个片段，3×      |
| [contact-sheet-e-3x.png](contact-sheet-e-3x.png)         | 东向，3×               |
| [contact-sheet-n-3x.png](contact-sheet-n-3x.png)         | 北向，3×               |
| [contact-sheet-s-1x.png](contact-sheet-s-1x.png)         | 真实 1× 尺寸           |
| [ingame-base-town-1280.png](ingame-base-town-1280.png)   | 1280×720 主城实机      |
| [ingame-base-wilds-1280.png](ingame-base-wilds-1280.png) | 1280×720 野外实机      |
| [qa.json](qa.json)                                       | `art:qa:base` 完整报告 |
| [build-report.json](build-report.json)                   | 图集空帧/脚底偏移      |

`pnpm art:qa:base` 结果（8 方向全部通过）：

- 南向：高 75%、宽 50%、中位亮度 129、色相簇 3；
- 锚点：idle 全部贴帧底；walk/run/attack/skill/hurt 在 6px 容差内；
- 运动：idle/walk/run/attack/skill/hurt 均高于阈值；
- 说明：base 无头盔与披风，南向高度下限放宽到 72%、北向死亡相邻帧变化
  下限为 5 个 4×4 块，原因写在 `scripts/art/qaAtlas.ts` 注释。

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

| 命令                                                                | 结果                                                |
| ------------------------------------------------------------------- | --------------------------------------------------- |
| `pnpm art:qa`                                                       | PASS `hero_warrior_v5`                              |
| `pnpm art:qa:base`                                                  | PASS `hero_base_v1_body`                            |
| `pnpm test`                                                         | 880/880                                             |
| `pnpm typecheck`                                                    | 全部 workspace 通过                                 |
| `pnpm lint`                                                         | 通过                                                |
| `pnpm build`                                                        | 通过                                                |
| `playwright classes.spec.ts equipment.spec.ts combatSample.spec.ts` | 首轮 9/11，修正 cast/skill 与武器层断言后相关 10/10 |

## 未验证 / 后续

- 只装备武器（无护甲）的服务端投影没有单独的 E2E，只做了逻辑与类型验证；
- 旧战士套装仍使用 `hero_warrior_v5_body`，尚未切到 base body；
- 法师/道士装备层尚未建立，无装备时三职业完全相同是当前预期；
- base 侧向体深较薄；若后续加宽身体，必须同步重渲装备层并重跑门禁；
- 人类美术评审未做；如需更壮或更瘦的比例，先改 `base.py` 再全量重渲。
