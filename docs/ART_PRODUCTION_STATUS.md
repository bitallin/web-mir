# 美术生产体系实施状态

> 更新：2026-12-01
> 关联：ADR-071/072/073、`ART_PIPELINE.md`、`ART_ASSET_SPEC.md`、
> `ART_PRODUCTION_ROADMAP.md`
> 原则：只记录真实产物与验证；未验证的标为“进行中/未验证”。

## 0. 最新切片：法师袍与法杖 v1（2026-12-01）

### 0.0.1 问题

`appearanceFor` 对 `mage` / `taoist` 直接返回空外观：法师穿上任何护甲、拿起
任何武器都不会改变外观。共享护甲模板又只带战士套装 id，照搬会让法师穿成
钢甲。结果是 2/3 职业的装备成长没有任何可见回报，与“装备驱动的传奇”冲突。

### 0.0.2 本轮变更

- 新增 `studio/mage.py`：长袍 + 宽袖 + 布鞋 + 内衬裤、尖帽、木杖 + 冷蓝法球；
  同一骨架、相机、帧表与 base body 一致；
- `render_mage.py` 全量渲染 8×36×3 组（279 秒），`pose_motion=2.0` 与 base
  待机摆幅一致；
- `buildCharacter.ts --actor mage`：`MAGE_PALETTE` 锁定调色板、硬 alpha、
  3×3 中值、冷墨线；脚底锚点读 base body 源图；外观集 `mage_robe` 的
  `body` 指向 `hero_base_v1_body`；九件法师武器共用 `mage_staff` 杖型；
- 服务端 `appearanceFor`（ADR-075）：战士读物品套装，其余职业读
  `classes[classId].appearance.set`；只装备武器仍回退 `base_underwear`；
- manifest `alpha0.15.0`，四图重编译；新增 `pnpm assets:build:mage` 与
  `pnpm art:qa:mage`（已加入 `pnpm verify`）。

### 0.0.3 验证

- `pnpm art:qa:mage` PASS：南向高 83%、宽 64%、亮度中值 80、色相簇 3；
- `pnpm art:qa` / `pnpm art:qa:base` 继续 PASS；
- 单测 **881/881**（新增法师投影集成用例）；
- E2E `equipment.spec.ts` 2/2：战士换甲既有用例 + 法师法杖/布甲四图层；
- 真实浏览器 1280×720：蓝袍、尖帽、法杖与法球可读；证据
  `docs/phase-reports/alpha-06/mage-gear/`。

## 0.1 上一轮：战士 v5 与质量门禁（2026-12-01）

### 0.1.1 审查发现（实测）

- v4 在 `pnpm art:qa` 下 **26 项失败**：idle 第 0/2 帧逐像素相同、walk 仅
  3/6 唯一帧、run 相邻帧差 2px、合成帧亮度 p50=49、侧向脚底漂移 1px；
- 根因：单一 `sin` 采样、单色 crimson 材质、细金边在 4× 降采样后消失；
- AI 参考图重绘实测（ADR-073）：正面可作设计目标，侧面被误读为 3/4 背视，
  **不能逐帧生产**。

### 0.1.2 本轮变更

- 母版：钢制肩/臂/胫/铁靴 + 绯红主体 + 粗金边 + 胸口纹章；头 + 盔缩放
  0.90；角/盾/剑加大；idle 相位错开；walk/run 手写 6 关键姿势；attack
  改为矢状面过顶下劈；
- 构建：`buildCharacter.ts --actor v4|v5`；逐方向脚底锚点；v5 5 级分带、
  饱和度 1.10；`build-report` 记录 `clipped`；
- 工具：`pnpm art:qa`（比例/明度/运动/锚点/色相）与 `pnpm art:sheet`
  （草地背景 1×/2×/3×）；
- 集成：manifest `alpha0.13.0`、`classSheets.warrior = hero_warrior_v5`；
  v4 保留回滚。

### 0.1.3 验证（已回填）

- `pnpm art:qa`：v5 **PASS**（s 方向亮度中值 49→73、色相簇 3→5、walk 最小
  块级运动 0→84、walk 唯一帧 3/6→6/6）；v4 基线 32 项失败；
- 全量渲染 3168 帧 / 968 秒（8 spp，RTX 4090 单卡）；
- `pnpm lint/typecheck/build` 通过；`pnpm test` **880/880**；E2E
  `classes/equipment/combatSample` **11/11**；
- 证据：`docs/phase-reports/alpha-06/warrior-v5/`（1×/3× contact sheet、
  1280 截图、`qa.json`/`qa-v4.json`）。

## 1. 本轮已完成

### 1.1 审查与设计

- 审查了客户端渲染、资源加载、角色/装备组织、地图、特效、UI、ComfyUI 与
  Blender MCP 的真实状态；
- 研究并交叉核对了 Mir 1.5/3.0 源码常量：攻击 6 帧、死亡 4 帧、方向枚举、
  武器按方向分前后、地图分层与对象排序；
- 产出 ADR-071（生产体系与战士 v4）、ADR-072（公开外观投影 v1）、
  `ART_PIPELINE.md`、`ART_ASSET_SPEC.md`、`ART_PRODUCTION_ROADMAP.md`；
- 更新 `ART_BASELINE.md` §1.1/§10 与 `ART_DIRECTION.md` v1.1。

### 1.2 工具能力（实测）

- ComfyUI 本机运行 `127.0.0.1:83`，A100 80GB，Qwen Image 2.1 Turbo +
  Qwen3-VL + VAE 齐全；
- 模板库拉取被网络重置（`template_fetch_failed`），MCP 的文件系统与项目
  不共享（只看到 `/data/nlp/ligen/text2image`），因此本轮未生成概念图；
  不把 ComfyUI 模板当硬依赖；
- Blender 4.5.17 LTS + Cycles CUDA 可用；Blender MCP 生成器
  （Tripo/Meshy/Hunyuan/Hyper3D）全部关闭，不作为依赖；
- 正式生产全部走脚本化 Blender，零外部付费 API。

### 1.3 生产链路

- 新增 `scripts/art/blender/studio/`：scene / geometry / rig / clips /
  warrior / render，统一相机、灯光、骨架、36 帧姿势与分件渲染；
- 新增 `scripts/art/blender/render_warrior.py`：预览（s 方向/关键帧）、
  八方向检查、全量渲染；
- 新增 `content/assets/buildCharacterV4.ts`：4× 降采样、分带、墨线、图集、
  脚底锚点校准、`build-report.json` 与 manifest 更新；
- 11 个分件：body、cape×2、armor×2、helm×2、weapon×2、shield×2；
- 图集目标：每层 36×8 = 2880×768（80×96 帧）；合成回退图集 crimson/azure 各一张。

### 1.4 契约与运行时

- 契约：帧上限 36；新增 `run`/`skill` 片段；manifest `appearance`
  （layerOrder/sets/weapons）与引用校验；
- 内容：`appearance`（武器）、`appearanceSet`（护甲）、职业缺省外观；
  战士武器/护甲已标注外观；
- 服务端：公开 `PlayerState.appearanceSet` / `weaponAppearance`，从已提交
  装备派生；装备/卸下事务提交后更新；
- 客户端：`PlayerVisual` 支持六图层子容器、按方向排序、帧同步、缺失回退；
  换装后重建角色视觉；`run` 在连续移动 320ms 后启用；技能攻击用 `skill`。

## 2. 验证结果

- 全量渲染完成：11 分件 × 8 方向 × 36 帧，全部 320×384；
- 构建完成：11 张 2880×768 图集 + 2 张合成回退，`empty=0`，manifest
  `alpha0.12.0`；四张地图重编译；
- `pnpm lint/typecheck/test/build` 全绿，单测 **880/880**；
- E2E：`equipment.spec` 1/1（布甲→azure 六图层切换）、`classes.spec` 5/5
  （含战士行走）、`combatSample.spec` 5/5（含战士普攻）；
- 真实浏览器截图：`docs/phase-reports/alpha-06/warrior-v4/`；
- 服务端集成测试断言公开 `appearanceSet` / `weaponAppearance` 与装备事务
  一致；
- 未完成：人类美术评审；双人换装真实浏览器用例（B 进入荒野被刷点干扰，
  暂由服务端投影测试覆盖）；低端设备纹理内存实测。

## 3. 已知限制

1. 头盔/盾牌随护甲套装出现，不能单独更换；新增装备槽是后续内容工作
   （ADR-072 §2.4）；
2. 法师/道士/怪物仍为 v2 母版，与新地景/战士 v4 有落差；
3. 程序化几何在侧向与面部的细节仍有限，需要人工评审决定是否继续投入；
4. 披风/武器/盾的遮挡是方向表近似，不是逐像素深度合成；
5. ComfyUI 概念阶段受网络/文件系统隔离阻塞，未产出概念图；
6. 构建期会把最低脚部像素对齐画格底边；死亡改为紧凑跪倒/蜷缩（不是
   俯卧），并对每帧做底部对齐，避免尸体浮空或裁掉下半身；斜向仍可能
   贴边，需实拍复核（TD-CLI-49 仍未关闭）。

## 4. 复现命令

```bash
# 方向检查（8 方向 × 关键帧）
/opt/blender/blender -b -P scripts/art/blender/render_warrior.py -- \
  --preview --directions all --frames 0,16,22 --samples 6

# 正式全量
/opt/blender/blender -b -P scripts/art/blender/render_warrior.py -- --all --samples 12

# 构建（图集 + manifest + 报告）
pnpm assets:build:hero

# manifest/图集变化后
pnpm maps:compile
```

## 5. 下一步

1. 产品负责人评审战士 v5、base body 与法师袍的真实游戏画面（80×96、
   1280/1600），并与 v4 1× contact sheet 对照；
2. 道士装备层（窄身道袍、头带/飘带、细长直剑 + 符纸），复用
   `studio/mage.py` 的图层/调色板/锚点写法，补 `art:qa:taoist`；
3. 法师护甲分等级：同一袍型按品质换色，或为 7/10 级另建母版；
4. 怪物母版（slime/wolf/guard，攻击 10 帧前摇），沿用 `art:qa` 与逐方向锚点；
5. 纹理内存与低端设备实测（TD-CLI-43）；
6. 头盔/盾牌独立装备槽（ADR-072 §2.4）；技能级特效序列帧；
7. 地图/特效/UI 各自立切片：Tiles/SmTiles/Objects 分层、技能序列帧、
   动态称号与纸娃娃面板（不与角色改造混做）。
