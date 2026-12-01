# 美术基准表：从经典传奇量出来的数据

> 版本：v1（2026-11-30）
> 用途：**只做测量与对齐**，不作为素材来源。本项目不得直接使用或改造《热血传奇》
> 的任何图像资源（AGENTS §13、`docs/ART_DIRECTION.md` §0）。
> 关联：ADR-067（分层精灵）、ADR-066（Blender→2D）、TD-CLI-44/45

## 0. 这份表解决什么问题

我们上一轮的战士母版在「造型方向」上纠偏了，但**动作节奏和帧数完全是拍脑袋定的**：
idle 2 帧、walk 4 帧、death 2 帧。而经典传奇的动作数据是公开可查的行业事实，
拿它当基准，比继续凭感觉调要可靠得多。

本表把「原作怎么做的」和「我们要做到什么程度」分开写。前者标注出处与可信度，
后者是我们自己的决定。

**可信度分级**

- **A**：多个独立来源一致，或来自公开源码常量；
- **B**：单一社区文档，内部数字自洽；
- **C**：社区转述、存在冲突或明显笔误，需实测核对。

## 1. 动作帧数（每方向）

数据源：`Hum.wil`（人物身体+衣服）1.5 版，每套模型 600 帧；另一来源为
`mir2res` 的 `THumanAction` 常量（`ActStand/ActWalk/ActHit/ActDie`）。

| 动作 | 原作每方向帧数（源码常量） | 1.5 版帧段 | 3.0 版帧段 | 我们的目标 |
| --- | --- | --- | --- | --- |
| 站立 idle | **4** | 0–63 | 0 / 4 | **4** |
| 行走 walk | **6** | 64–127 | 32 / 6 | **6** |
| 跑步 run | **6** | 128–191 | 80 / 6 | **6** |
| 一般攻击 attack1 | **6** | **200–263**（192–199 是 war-mode） | 136 / 6 | **6** |
| 第二攻击 attack2 | 6 | 264–327 | 184 / 6 | 预留 |
| 第三攻击 attack3 / bighit | **8** | 328–391 | 232 / 8 | 留给技能 |
| 施法 spell | **6** | 392–455 | 296 / 6 | **6**（skill） |
| 受击 struck | **3** | 472–535 | 360 / 3 | **2–3** |
| 死亡 die | **4** | 536–595 | 384 / 4 | **6**（画质取舍，见下） |

**冲突已定案（2026-12-01，源码常量核对）**

1. **攻击是 6 帧/方向**。`Actor.pas` 的 `TActionInfo` 为
   `{start, frame, skip, ftime}`，索引公式
   `start + dir*(frame+skip) + frameIndex`；`hit` 的 `start=200`、
   `frame=6`、`skip=2`。192–263 的区间把 192–199 的 war-mode 槽位算进去了；
   「10 帧」是误读。
2. **死亡是 4 帧/方向**，1.5 与 3.0 都是 4；「3.0 人类死亡 10 帧」的说法
   不成立，10 是同一张表里**怪物**的 Die 帧数。
3. 1.5 每个动作按 `frame+skip` 预留槽位（如 stand 4+4），所以「600 帧/模型」
   含空白占位；3.0 没有 skip 填充，改用不连续起始帧，每模型步长 808。
4. 方向枚举顺序是 `Up, UpRight, Right, DownRight, Down, DownLeft, Left,
   UpLeft`，与我们的 `n,e,s,w,ne,se,sw,nw` **不同**，必须按名字映射。

## 1.1 绘制顺序（源码核对）

原作没有独立的盾牌层；私服素材把盾当「左手武器」。头盔也不是独立层，
Crystal 的 `DrawHead` 只读头发库。我们可以保留六层，但武器前后规则应遵循
原作：

- 武器在**身体之前**（被身体遮挡）：`Left、Up、UpLeft、DownLeft`
  → 我们的 `w、n、nw、sw`；
- 武器在**身体之后**（盖住身体）：`UpRight、Right、DownRight、Down`
  → 我们的 `ne、e、se、s`；
- 头发/头在身体之后；翅膀按方向在头前或头后；
- 1.5 用每帧 `WORDER[sex, frame]` 表，不是运行时 if；我们也用 manifest 表。

推论：盾在左臂，前后关系与右手武器相反；披风在背面朝相机时盖住躯干。
最终方向顺序见 `docs/ART_ASSET_SPEC.md` §4。

## 2. 怪物帧数

| 动作 | 每方向帧数 | 说明 |
| --- | --- | --- |
| 站 | 4 | 标准五姿态 |
| 走 | 6 | |
| 攻 | **10** | 怪物攻击比人物长，前摇更明显 |
| 伤/死 | 余下帧 | `Mon1~Mon23` 每文件约 10 只、每只约 280 帧；`Mon<50` 每只 360 帧 |

可信度 B。对我们的意义：**怪物攻击应该有肉眼可见的前摇**，这一点我们现在完全没有。

## 3. 方向约定

原作顺序：**上、右上、右、右下、下、左下、左、左上**（N, NE, E, SE, S, SW, W, NW）。

我们的顺序是 `n, e, s, w, ne, se, sw, nw`（四个正方向在前，为了保住 ADR-065 之前
facing 数值的含义）。**两者不同，转换时按名字而不是按下标**，否则会整体错 45°。
我们上一轮刚修过一次这类错误（n/w 旋转角互换），不要重蹈覆辙。

## 4. 图层组装

原作的组合法（可信度 B）：

- `Hum.wil` —— 身体 + **衣服**（按 Shape 烘焙，不含头发、不含武器）
- `Hair.wil` —— 头发
- `Weapon.wil` —— 武器
- 绘制顺序：**身体/衣服 → 头发 → 武器**；盾在衣服与武器之间（推断）

索引公式（社区整理）：

- 衣服外观代码 = `衣服 Shape × 总动作数 + 动作方向`，总动作数通常 8 方向 × 6 动作 = 48（含跑 56）
- 武器外观代码 = `武器 Shape × 1000 + 动作帧偏移`（1000 是为单把武器预留的帧段）

**关键差异**：原作把「衣服」烘焙进身体库，所以衣服种类越多，`Hum*.wil` 越大。
我们在 ADR-067 里选了更彻底的五层（`cape/body/armor/helm/weapon`），扩展性更好，
但代价是**必须自己做层级排序和逐层勾边**。这是有意为之的偏离，不是照抄。

## 5. 节奏与帧率

- 社区常见复古手感为 **12 帧/秒**（约 83ms/帧）。
- 现代引擎的动作配置形如 `{"idle", 8, 4, 6, 6, 8}`，字段大致是
  `动作名 / 方向数 / 每方向帧数 / … / 速度`，具体语义未见权威文档，可信度 C。

战士 v4 的实际节奏（`content/assets/manifest.json`，待试玩校准）：

| 片段 | 当前 | 折算 | 说明 |
| --- | --- | --- | --- |
| idle | 4 帧 × 190ms | 5.3 fps，循环 0.76s | 呼吸与重心 |
| walk | 6 帧 × 110ms | 9.1 fps，循环 0.66s | 两拍步态 |
| run | 6 帧 × 85ms | 11.8 fps，循环 0.51s | 连续移动 320ms 后启用 |
| attack | 6 帧 × 90ms | 11.1 fps，0.54s | 起手/蓄力/命中/收招 |
| skill | 6 帧 × 110ms | 9.1 fps，0.66s | 过顶重劈 |
| hurt | 2 帧 × 140ms | — | 受击后仰/回落 |
| death | 6 帧 × 140ms | 7.1 fps，0.84s | 原作 4 帧，画质取舍 |

这些仍是**提案**，必须试玩校准后才算定稿（TD-CLI-50）。

## 6. 比例与尺寸（未取得可靠来源）

公开资料里没有可信的「头身比 / 单帧像素尺寸」数据。搜到的一条 8×8×8 像素结论
实际是 Minecraft 皮肤的层级尺寸，与本作无关，**已排除**。

因此这一项标记为**待实测**，方法：

1. 取一张原作截图（例如角色选择界面），量「头盔顶部到下巴」与「头盔顶部到脚底」；
2. 目标区间按视觉判断取 **1 : 4.5 – 1 : 6**（传奇角色偏厚重、头盔占比大）；
3. 量完写回本表，并把结论反哺到 `render_hero_v3.py` 的骨架高度。

v4 设定：全身 1.98m（含盔），头骨约 0.28m、头 + 盔约 0.39m，即
**含盔约 1:5.1**，落在 4.5–6 的目标区间；腿部从 0.90m 拉长到 0.96m，
肩宽与护甲体块不再压过头顶。头骨本身仍偏小（约 1:7），但游戏内读到的
是头盔剪影，所以以“含盔比例”为准。该结论仍需真实画面评审。

## 7. 对我们帧表的影响（已落地，ADR-069）

目标：idle 4 + walk 6 + attack 6 + cast 6 + hurt 2 + death 6 = **30 帧**。

原契约 `packages/contracts/src/assets.ts` 曾限制 `frames` ≤ 16、动画帧号 ≤ 15，
**16 列图集直接卡住了动作品质**。已按 ADR-069 扩到 32 列：

| 项 | 旧 | 现 |
| --- | --- | --- |
| 图集列数 | 16 | **32** |
| 图集尺寸 | 1024×768 | 2048×768 |
| 单帧 | 64×96 | v4 80×96（宽度 +25%，高度不变） |
| `frames` 上限 | 16 | 32 |
| 动画帧号上限 | 15 | 31 |
| 帧段 | — | idle 0–3 / walk 4–9 / attack 10–15 / cast 16–21 / hurt 22–23 / death 24–29，30–31 保留 |

已落地：`render_hero_v3.py` 的帧表与姿势、`buildSpritesV3.ts` 的 32 列、
manifest 帧表与 `frameMs`、契约测试。死亡姿态因 2:1 投影会掉出画格，
倾角封顶 66° 并加世界 Z 抬升（见脚本注释），后续仍需美术复核。

## 8. 如何验证

- 帧数：渲染后目录里每层应有 `8 方向 × N 帧`，`buildSpritesV3.ts` 的
  `columns` 与 manifest 一致；
- 节奏：真实浏览器录屏，对照「攻击前摇 → 命中 → 收招」是否可读；
- 方向：用 `selfAppearance().row` 实测八个朝向，逐行比对，不许靠肉眼猜；
- 比例：截图中量头盔占全身高度比。

## 9. 来源

- [Legend of Mir 2 资源参考手册（WZL 与人物动作帧数）](https://ruchu8-github-io.vercel.app/buding.html)
- [传奇人物或怪物移动介绍说明（引用 `mir2res`/`actor.pas` 常量）](http://www.wanmirbbs.com/archiver/tid-24336.html)
- [单机传奇 Hum 文件（人物动作模型）解析](http://www.wanmirbbs.com/archiver/tid-3707.html)
- [wil/wix 文件分析](https://www.cnblogs.com/byso/p/7282901.html)
- [热血传奇客户端 WIL 与 PAK 文件目录分布](http://www.145z.com/html/rexuechuanqi/jishujiaocheng/232249.html)
- [「传奇」研究之三：人物和地图显示篇（组合法与遮挡）](http://www.wanmirbbs.com/archiver/tid-3706.html)
- [传奇私服外观代码计算（Shape × 动作数 / ×1000）](https://www.wensf.com/chuanqixinkaiwangzhan/8043.html)
- [热血传奇 Monster.wil 贴图结构与 Appr 公式](http://www.145z.com/html/rexuechuanqi/jishujiaocheng/232543.html)

## 10. 2026-12-01 源码核对（补充）

以下结论来自直接阅读公开客户端源码，而不是社区转述；用于终结 §1 的帧数
冲突与 §4 的绘制顺序：

- **Legend of Mir 1.5（Delphi 客户端）**
  `gitee.com/weixiao2016/mir2-applem2` → `GameOfMir/MirClient/Actor.pas`：
  `TActionInfo = {start, frame, skip, ftime}`；索引
  `start + dir*(frame+skip) + frameIndex`；方向枚举
  `Up=0, UpRight=1, Right=2, DownRight=3, Down=4, DownLeft=5, Left=6, UpLeft=7`；
  `hit` 的 `start=200, frame=6, skip=2`；`die` 的 `frame=4`；`struck` 的
  `frame=3`。`DrawChr` 的 `WORDER` 表按帧决定武器在身体前还是后。
- **Legend of Mir 3.0 / Crystal**
  `github.com/Suprcode/mir2` → `Client/MirObjects/Frames.cs`：
  stand 4、walk 6、run 6、attack1 6、attack2 6、attack3 8、spell 6、
  struck 3、die 4；没有 1.5 的 skip 填充，改用不连续起始帧。
  `PlayerObject.cs` 的 `Draw()` 同样按方向决定武器前后。
- **地图与对象层**
  `PlayScn.pas` 的 `DrawTileMap`：地面只画偶数 x/y；Tiles 96×64 覆盖
  2×2 个 48×32 逻辑格；SmTiles 半透明；Objects 与角色按地图行 Y 排序。
- **tilemap_generator**
  `github.com/benfang928/tilemap_generator`：`Tiles/Smtiles/Objects` 分层、
  8 邻域边缘掩码（47 种 blob 状态）、程序化补缝后再 2×2 烘焙。该思路可借鉴，
  但本项目地图仍以 ADR-070 的代码绘制为准。
- **每帧偏移**
  WIL 每张图自带 `pX/pY`（byso 的 12 字节信息块）；重打包图集若不带偏移，
  身体/头发/武器会整体错位。我们的构建用统一相机与脚底锚点替代逐帧偏移。

未能复核：`wanmirbbs.com` 返回 403；`ruchu8…vercel.app` 超时。上述常量
已足以覆盖本项目当前决策。
