# Web Legend 美术生产技术路线

> 版本：v1.0（2026-12-01）
> 关联：ADR-071/072、`docs/ART_DIRECTION.md`、`docs/ART_ASSET_SPEC.md`、
> `docs/AI_ART_PIPELINE.md`（AI 概念阶段的能力、配方与门禁）
> 目标：让新增一件武器、一套护甲、一个怪物或一张地图不需要重做生产体系。

## 1. 总体架构

```text
概念/参考（ComfyUI）        正式建模/绑定/动画（Blender）        确定性构建（TS）        运行时（Phaser）
        │                              │                              │                     │
        ▼                              ▼                              ▼                     ▼
 docs/art-source/concept/*.png   content/assets/source/<actor>/   content/assets/generated/   manifest → assetRegistry
（只作参考，不入管线）            <slot>/<dir>_<frame>.png        <actor>_<slot>.png         → PlayerVisual 六图层
                                                                  + build-report.json        → 按方向排序合成
```

两条铁律：

1. **生成与构建分离**：源图允许 GPU 噪声，运行时只认构建产物；
2. **样式在构建阶段统一**：降采样、饱和度、明度分带、墨线都在构建期完成，
   不在 Blender 里假装 2D。

## 2. 工具评估（2026-12-01 实测）

| 工具                                              | 状态                                                                                                | 用途                               | 结论                                                                             |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------- | ---------------------------------- | -------------------------------------------------------------------------------- |
| ComfyUI 本机                                      | 运行中；A100 80GB；Qwen Image 2.1 Turbo + VAE + Qwen3-VL 编码器；本地 `:83`，宿主 `10.30.0.23:8783` | 概念图、配色/材质参考、UI 草图     | **采纳为概念阶段**；不直接生成运行时多方向帧（实测见 `docs/AI_ART_PIPELINE.md`） |
| Blender 4.5.17 LTS + Cycles CUDA                  | 可用；MCP 已连接                                                                                    | 建模、绑定、关键帧、八方向离屏渲染 | **正式生产工具**                                                                 |
| Blender MCP 生成器（Tripo/Meshy/Hunyuan/Hyper3D） | 全部 off，无 API key                                                                                | 文本/图片转 3D                     | 不作为依赖；接入前单独评估                                                       |
| Scenario                                          | 未部署                                                                                              | 风格训练/资产生成                  | 暂不引入                                                                         |
| Spine                                             | 未安装                                                                                              | 2D 骨骼运行时                      | 暂不引入；烘焙精灵已满足当前需求                                                 |
| Cascadeur                                         | 未安装                                                                                              | 动作制作                           | 暂不引入；先手工关键帧                                                           |
| Aseprite                                          | 未安装                                                                                              | 局部像素修图                       | 不作为主生产工具                                                                 |
| tilemap_generator（开源）                         | 仅研究                                                                                              | Tileset 自动生成思路               | 地图仍走 ADR-070 的代码绘制；不引入运行时依赖                                    |

原则：不为了使用 AI 工具而使用 AI 工具。当前质量瓶颈在几何、比例、动作与
图层组织，不在「有没有生成模型」。

### 2.1 AI 图像的边界（ADR-073，2026-12-01 实测）

把 v4 合成帧交给 Qwen 2.1 参考图重绘：s 方向 idle 质量显著提升（可作设计
目标），s 方向 attack 细节漂移，e 方向侧视被误读成 3/4 背视。本机无
ControlNet/LoRA，无法约束姿势与身份，因此：

- AI 只产出**单方向设计目标/材质参考**，进 `content/assets/concepts/`；
- 正式帧一律 Blender 确定性烘焙，逐帧独立生成**禁止**；
- 设计目标必须人工评审后再反哺几何/材质，不能直接当帧用。

2026-12-01 复查：概念阶段**已解除阻塞并跑通**。模板库工作流仍因
`ECONNRESET` 拉不下来（`generate_image` / `run_template` 不可用），但直连
ComfyUI 的 HTTP API（`COMFYUI_URL=http://10.30.0.23:8783`）可以提交仓库内的
工作流，8–11 秒产出 1024² 概念图。能力边界、已验证配方与失败配方见
`docs/AI_ART_PIPELINE.md`；概念产物与溯源清单在 `content/assets/concepts/`。
不要把模板库网络当作正式生产依赖。

## 3. 生产流程

### 3.1 概念（可选，1–2 小时）

- 用 ComfyUI 生成 1–3 张角色/装备概念图，确定剪影、主色、材质语言；
- 由 `content/assets/generateConcepts.ts` 产出到 `content/assets/concepts/`，
  prompt/seed/模型/工作流哈希/图像哈希自动写进同目录 `manifest.json`；
- 概念图只作为参考，不得进 `content/assets/generated/`，也不得被运行时引用。

### 3.2 源工程（Blender）

```text
scripts/art/blender/studio/
├─ scene.py       材质、相机、灯光、渲染设置（唯一）
├─ geometry.py    截面放样、板甲、管状、布料、铆钉等构件
├─ rig.py         标准骨架、刚性绑定、挂点
├─ clips.py       36 帧姿势库与缓动
├─ warrior.py     战士 body/cape/armor/helm/weapon/shield 分件
├─ base.py        共享裸身 base body（皮肤 + 基础内衣，无装备）
└─ render.py      按图层/变体/方向/帧渲染，输出 source/
scripts/art/blender/render_warrior.py   CLI（v4/v5）
scripts/art/blender/render_base.py      CLI（hero_base_v1）
```

规则：

- 一件装备 = 一个对象组 + 一个变体 id；不与身体合并；
- 所有对象绑定到同一骨架；武器 `hand.R`、盾 `forearm.L`、头盔 `head`；
- 相机、灯光、正交参数只在 `scene.py` 定义，禁止各脚本各写一套；
- 预览模式只渲 `s` 方向与关键帧，正式模式 8×36×图层；
- 渲染输出命名 `<direction>_<frame>.png`，帧号补零两位。

### 3.3 构建（TypeScript，确定性）

`content/assets/buildCharacter.ts`（`--actor v5|base`，v4 保留）：

1. 读取源图，校验 320×384；
2. 4× 降采样（预乘 alpha）；
3. v5：饱和度 ×1.10、5 级明度分带；v4：×1.28、6 级；base：5 级明度后
   锁到 24 色 Mir 调色板，并做一次 3×3 中值（跳过头部保留五官）；
4. base 先把 alpha 二值化；随后 1px 墨线勾边；
5. 打包 36×8 图集；
6. 生成合成回退图集（base 无合成层）；
7. 写 `build-report.json`（哈希、空帧、脚底偏移）；
8. 校验帧表/manifest 引用；
9. 更新 manifest。base 额外写入 `base_underwear` 外观集，并把
   `classSheets` 三职业全部指向 `hero_base_v1_body`；旧套装外观保留。

### 3.4 运行时

- `assetRegistry` 解析 `appearance.sets` / `weapons` / `layerOrder`；
- 场景预加载当前职业可用图层；换装时按需加载缺失图集；
- `PlayerVisual` 用子容器放六个 Sprite，同一帧号同步；
- 缺失图层 → 合成图集 → 占位图，逐级回退；
- 所有外观 id 来自服务端公开状态，客户端不推断他人装备。

## 4. 命令

```bash
# 概念（ComfyUI/Qwen，直连 HTTP；勿用 MCP generate_image/run_template）
COMFYUI_URL=http://10.30.0.23:8783 pnpm art:concepts
COMFYUI_URL=http://10.30.0.23:8783 pnpm art:concepts -- --only class-mage-v4 --force

# 预览（s 方向，关键帧）
/opt/blender/blender -b -P scripts/art/blender/render_warrior.py -- --preview

# 正式（8 方向 × 36 帧 × 6 图层 × 变体）
/opt/blender/blender -b -P scripts/art/blender/render_warrior.py -- --all

# 共享基础裸身（body 单层）
/opt/blender/blender -b -P scripts/art/blender/render_base.py -- --preview
/opt/blender/blender -b -P scripts/art/blender/render_base.py -- --all

# 构建 + 校验（--actor 选择母版版本）
pnpm exec tsx content/assets/buildCharacter.ts --actor v5
pnpm exec tsx content/assets/buildCharacter.ts --actor base
pnpm art:qa                 # 英雄 v5 门禁
pnpm art:qa:base            # 共享裸身门禁
pnpm art:sheet -- --actor hero_base_v1_body --scale 2 # 草地背景 contact sheet

# manifest/图集变化后
pnpm maps:compile
pnpm test
```

## 5. 时间与成本（实测/估算）

| 项                         | 结果                                                        |
| -------------------------- | ----------------------------------------------------------- |
| v3 全量渲染（8×32×5×2 套） | 约 5 分钟（A100 CUDA）                                      |
| v4 单套预览（s × 关键帧）  | < 1 分钟                                                    |
| v4 全量（约 1728–2880 帧） | 10–25 分钟，后台执行                                        |
| ComfyUI 概念图             | 8–11 秒/张（1024²，A100），本地免费；参考图条件生成约 15 秒 |
| 外部 API                   | 0 元；不依赖付费生成服务                                    |

## 6. 失败模式与处理

| 现象        | 根因                | 处理                                            |
| ----------- | ------------------- | ----------------------------------------------- |
| 方向错 45°  | 方向名/下标混用     | 只按名字映射；`n/e/s/w/ne/se/sw/nw`             |
| 脚底漂移    | 相机/骨架根节点位移 | 构建期统计最低像素，超出容差报错                |
| 图层接缝    | 各层分别摆姿势/相机 | 同一骨架、同一姿势、同一相机                    |
| 侧向剪影薄  | 几何只有正/背面     | 增加侧面体块与武器/披风轮廓                     |
| 3D 感       | 平滑法线 + 连续渐变 | 构建期分带 + 墨线；材质降噪                     |
| 图集内存高  | 六图层 × 36 列      | 只加载当前外观；记录 TD-CLI-43；后续做紧裁/分片 |
| AI 帧不一致 | 直接用生成图当帧    | AI 只做概念；正式帧由 3D 烘焙                   |
| 钢甲发黑    | 世界环境光过暗，金属只反射环境 | 世界色 0.16/0.18/0.22、强度 0.9 + 正面补光 1.2 |
| 动作发死    | 单一正弦采样出重复帧 | 关键姿势手写；`art:qa` 检查相邻帧差/唯一帧      |

## 7. 评审清单（真实游戏尺寸）

1. 80×96 下能否一眼看出职业、朝向、武器与护甲档次？
2. 八方向轮廓、光位、脚底锚点是否一致？斜向是否侧滑/跳变？
3. 待机/行走/奔跑/普攻/技能/受击/死亡是否可读？攻击是否有前摇与冲击？
4. 换武器/换护甲后，外观是否真实变化？盾/披风/头盔是否穿模或漂浮？
5. 角色与地表/道具/建筑的明度、饱和度、光位是否同一世界？
6. HUD 是否遮挡角色或战斗中心？
7. 1280×720 与 1600×1000 截图是否都能读？
8. 浏览器帧率/加载是否可接受？图层切换是否闪烁？

## 8. 扩展路线

1. 战士 v4 通过人工评审后，按同一骨架生产怪物（史莱姆/狼/守卫/Boss）；
2. 法师/道士复用同一骨架与帧表，只换 body/armor/helm/weapon 分件；
3. 地图：Tileset/道具/建筑继续走代码绘制（ADR-070），
   需要手绘冠层时再评估 AI/Blender；
4. 技能特效：先做 2D 序列帧 + Phaser 粒子/Shader 参数，Blender 只做参考；
5. UI/称号：2D 程序化/矢量优先，不进入角色管线。

任何新类别都必须先有真实消费者、测试与验收，不建空壳工具。
