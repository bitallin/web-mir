# Web Legend AI 美术生产体系（AI Game Art Pipeline）

> 版本：v1.1（2026-12-01；v1.0 曾误判「编辑不可用 / 透明不可用」，见文末修订记录）
> 关联：ADR-071、`docs/ART_PIPELINE.md`、`docs/ART_DIRECTION.md`、`docs/ART_ASSET_SPEC.md`
> 定位：**AI 出概念与参考，Blender 出可动画的正式资产，TypeScript 构建出确定性交付。**
> 本文所有「实测」结论都来自 2026-12-01 对已部署设施的探测，证据见
> `docs/phase-reports/alpha-06/ai-art-pipeline/`。

## 1. 结论先行

1. **已部署的 ComfyUI 可以用，且不是模板库那条路。** 模板工作流的 JSON 仍从
   GitHub 拉取失败（`ECONNRESET`），所以 `generate_image` / `run_template`
   依旧不可用；但**直连 ComfyUI 的 HTTP API** 稳定可用，11 秒出一张 1024²
   概念图，且工作流文件可以放在本仓库里。
2. **Qwen Image 2.1 Turbo 是唯一可用的图像模型**（VAE 与 Qwen3-VL 编码器齐备，
   无 checkpoint / LoRA / ControlNet / 放大模型）。按官方模型卡，
   `QwenImage21Pipeline` 的同一份权重同时支持文生图与**图像编辑**；实测确认：
   带参考图的编辑能保留原图布局并按时段/内容改写，且**原生输出 RGBA 透明背景**。
   关键是提示词要**描述目标画面**，不要写「保持布局不变」——后者会让模型倾向于
   原样重建。
3. **Blender MCP 是「手上的建模工具」而不是渲染农场**：可以在活的 Blender 里
   执行 bpy、看渲染结果；单卡 320×384 / 16spp 一帧 0.81 秒。批量正式渲染仍走
   headless `blender -b`，317k 像素级的 3168 帧全程约 15 分钟。
4. **两者都不产出可直接进游戏的像素。** AI 概念必须经过美术评审与 Blender
   重新建模，再由确定性构建降采样、分带、勾线、打包成图集。这条边界不变
   （ADR-071）。

## 2. 实测环境与拓扑

```text
┌──────────────────────────────┐        HTTP (POST /prompt, /view, /upload/image)
│ 本机项目容器                  │  ──────────────────────────────┐
│ /data/nlp/ligen/web-mir       │                                │
│  ├ pnpm art:concepts          │                                ▼
│  ├ Blender 4.5.17 (MCP :9876) │                   ┌────────────────────────────┐
│  └ content/assets/comfy/      │                   │ ComfyUI 主机 10.30.0.23    │
└──────────────────────────────┘                   │  ComfyUI 0.46.0 :8783      │
                                                   │  A100 80GB / torch 2.11cu130│
                                                   │  comfy-cli MCP :8786 → :83 │
                                                   └────────────────────────────┘
```

| 设施           | 实测状态                                            | 说明                                                                 |
| -------------- | --------------------------------------------------- | -------------------------------------------------------------------- |
| ComfyUI 0.46.0 | 在线                                                | `--listen 0.0.0.0 --port 83 --fast-disk`；宿主端口 8783 对本容器开放 |
| GPU            | NVIDIA A100 80GB PCIe                               | `vram_total` 85GB；生成期间已占用约 80GB，属于与其他任务共享         |
| 图像模型       | `qwen_image_2.1_turbo_bf16`                         | 8 步蒸馏，`ManualSigmas` 调度；cfg=1                                 |
| 文本编码器     | `qwen3vl_8b_bf16`（type=`qwen_image`）              | 支持多参考图输入                                                     |
| VAE            | `qwen_image_2.1_vae_bf16`                           |                                                                      |
| 缺失           | checkpoint / LoRA / ControlNet / upscale / 分层模型 | 见 §9                                                                |
| ComfyUI MCP    | 在线但能力受限                                      | 模型/节点查询可用；模板 JSON 拉取失败；只能读 ComfyUI 主机文件系统   |
| Blender        | 4.5.17 LTS，MCP 协议 17                             | bpy 执行、场景查询、截图、渲染均可用                                 |
| Blender GPU    | 8 × RTX 4090 (CUDA)                                 | **全部启用会 CUDA OOM**；固定单卡可用                                |
| Blender 资源库 | Poly Haven / Sketchfab / Poly Pizza 全 off          | 无 3D 资产检索；生成器（Tripo/Meshy/…）全 off                        |

## 3. 能力矩阵（逐项实测）

| 能力                     | 结论                       | 证据                                                                         |
| ------------------------ | -------------------------- | ---------------------------------------------------------------------------- |
| 文生图（1024×1024）      | **可用，质量达概念参考级** | 主城、荒野、法师、森林狼四张概念图，8–11 秒/张；见 §4.1                      |
| 图生图（部分去噪）       | **可用，构图保持**         | 以主城概念为底，`0.85` 起始 sigma 生成同布局变体，5.1 秒                     |
| 参考图条件生成           | **可用**                   | `images.image_1` 点号键；主城同一布局改夜晚，门楼/城墙/广场保持，15 秒       |
| 按指令编辑已有图         | **可用（看提示词写法）**   | 描述目标画面 → 保留布局并改写光照/内容；写「保持布局不变」→ 倾向原样重建     |
| 透明背景输出（RGBA）     | **可用，原生 alpha**       | 768×1152 角色精灵：36.5% 像素全透明、边缘抗锯齿；`SaveImage` 直接写 PNG RGBA |
| 分层输出                 | **不可用**                 | `EmptyQwenImageLayeredLatentImage` 节点在，但缺分层检查点                    |
| 前缀 KV 缓存             | **可用，快约 45%**         | `QwenImage21Cache`：编辑 14.3 秒 → 8.0 秒；文生图 7 秒/张                    |
| ControlNet 姿态/线稿约束 | **不可用**                 | `controlnet/` 目录为空                                                       |
| 放大（2×/4×）            | **不可用**                 | `upscale_models/` 目录为空                                                   |
| 风格 LoRA                | **不可用**                 | `loras/` 目录为空                                                            |
| 批量（一次多张）         | 未采用                     | 逐张提交已足够；`batch_size` 可后加                                          |
| Blender 交互式建模/绑定  | **可用**                   | MCP `execute_blender_code` + `look`                                          |
| Blender 正式批量渲染     | **可用（headless）**       | `render_warrior.py -- --all`：3168 帧 / 937 秒                               |
| Blender MCP 内渲染       | 可用但需固定单卡           | 单卡 320×384 / 16spp = 0.81 秒；CPU = 0.53 秒；8 卡全开 OOM                  |
| 3D 生成（文/图转 3D）    | **不可用**                 | 生成器全部 off，无 API key                                                   |

## 4. 已验证配方

所有工作流文件在 `content/assets/comfy/workflows/`，都是**API 格式**，节点带
`_meta.title`；脚本只替换提示词、种子、文件名和参考图。

### 4.1 文生图

```bash
COMFYUI_URL=http://10.30.0.23:8783 pnpm art:concepts
# 单张重跑
COMFYUI_URL=http://10.30.0.23:8783 pnpm art:concepts -- --only class-mage-v4 --force
```

- 图：`qwen21-turbo-t2i.json`；输出 `content/assets/concepts/<id>.png`；
- 清单：`content/assets/concepts/manifest.json` 记录 prompt、seed、模型、
  工作流 SHA-256、耗时、图像 SHA-256；
- 默认尺寸由 `TextEncodeQwenImage21.resolution` 决定（1024 → 1024²），编码器
  第 3 个输出就是采样用的 latent；需要竖构图时在 `concepts.json` 给
  `width`/`height`，脚本会注入 `EmptySD3LatentImage` 替换 latent（实测
  768×1152 正常）；
- 透明背景：提示词写 “isolated on a transparent background, clean cut-out
  edges, no shadow, no ground”，解码后 PNG 直接是 RGBA；清单里的 `hasAlpha`
  记录该图是否带 alpha。

### 4.2 图生图变体（构图保持）

把参考图 `VAEEncode` 成 latent，用更短的 sigma 序列（如
`0.85, 0.704534, 0.414568, 0`）从中间开始去噪。适合「同一座城的黄昏/夜晚/
雪天」这类**只改氛围不改布局**的参考图。

### 4.3 参考图条件生成

- 图：`qwen21-turbo-ref.json`；参考图先 `POST /upload/image` 上传；
- **关键契约**：Qwen 2.1 的多参考图走 `COMFY_AUTOGROW_V3` 输入，API 格式必须用
  **点号键** `"images.image_1": ["<loadImage节点id>", 0]`。写成嵌套对象
  `{"images": {"image_1": …}}` 或裸键 `"image_1": …`，`/prompt` 都会接受，
  但节点拿不到参考图、静默退化成纯文生图——这是本轮踩过的坑。
- 提示词写法决定成败（实测对比）：
  - ✅ 描述**目标画面**：“A game concept of the same walled Chinese town at
    night … the same square stone gatehouse … now lit by warm lanterns …” →
    布局保留、光照与内容按描述改写；
  - ❌ 强调保持不变：“Convert to night … keep the exact layout and camera” →
    模型倾向原样重建（甚至整张照抄）；
  - 也就是说：编辑要用「成品描述」，不是「修图指令」。
- `QwenImage21Cache`（前缀 KV 缓存）把编辑从 14.3 秒降到 8.0 秒；两份工作流
  已内置该节点。
- 透明 + 编辑可叠加：参考图定形，提示词要求透明背景时能拿到带 alpha 的成品。
- 用于生产的边界：编辑能改光照/时段/材质/内容，但**不保证跨张一致**；八方向
  帧、换装、动画仍由 Blender 母版负责（§5）。

### 4.4 明确不要再用（失败配方）

| 做法                                                | 现象                                                                                                 |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| MCP `generate_image` / `run_template`               | 模板 JSON 从 GitHub 拉取被重置（`template_fetch_failed`）；`search_templates` 只是缓存目录，不能运行 |
| `TextEncodeQwenImageEdit` / `…EditPlus` + 2.1 Turbo | 指令完全不生效，输出≈输入                                                                            |
| `ManualSigmas` 缺少末尾 `0`                         | 采样停在 sigma 0.41 就解码 → 噪点                                                                    |
| Turbo 上叠加 `ModelSamplingAuraFlow`                | 破坏蒸馏调度 → 噪点                                                                                  |
| Blender MCP 里 8 张卡全启用                         | CUDA OOM（`Out of memory in CUDA queue enqueue`）                                                    |

### 4.5 Blender

```bash
# 交互：MCP execute_blender_code 里固定单卡
prefs = bpy.context.preferences.addons["cycles"].preferences
prefs.compute_device_type = "CUDA"; prefs.get_devices()
for i, d in enumerate(prefs.devices): d.use = (i == 0)
sc = bpy.context.scene
try: sc.render.engine = "CYCLES"
except TypeError as e: sc.render.engine = "BLENDER_EEVEE_NEXT"

# 正式批量（headless，推荐）
/opt/blender/blender -b -P scripts/art/blender/render_warrior.py -- --all --samples 12
```

- `scene.render.engine` 的枚举在 4.5.17 下会**少报** CYCLES；按上面 try/except
  赋值即可（MCP 也提示不要硬编码枚举）。
- 交互式单帧 0.8 秒，适合「改一处几何 → 立刻看一眼」；**正式资产仍走 headless**，
  避免把 MCP 会话状态当成构建输入。

## 5. 流水线与分工

```text
需求（哪件资产、什么风格）
   │
   ▼
① 概念  ComfyUI（本文）        → content/assets/concepts/*.png + manifest.json
   │      人工评审：剪影、主色、材质语言、80×96 可读性
   ▼
② 源工程 Blender studio        → content/assets/source/<actor>/<slot>/<dir>_<frame>.png
   │      按概念重建成可绑定的几何，姿势库与相机统一
   ▼
③ 构建  TS（确定性）           → content/assets/generated/*.png + build-report.json
   │      4× 降采样、明度分带、墨线、图集打包、锚点校验
   ▼
④ 运行时 Phaser + manifest     → PlayerVisual 六图层合成
```

边界（写进评审，别越线）：

- **AI 图不能当运行时纹理**：没有八方向、没有帧一致性；透明通道有了，但仍是
  单张单姿势，不能当帧序列；
- **AI 图不能当 Blender 贴图直接贴**：先按概念选色/比例，再把颜色写进
  `studio/*.py` 的材质参数，保证可重渲；
- **Blender 源图不能手改**：只改脚本，重渲，再构建；
- 概念图只服务于「决定长什么样」，不参与任何自动化引用。

## 6. 溯源规范

- 产物：`content/assets/concepts/<id>.png`；
- 清单一律由脚本写入 `content/assets/concepts/manifest.json`，字段：
  `prompt`、`seed`、`workflow`、`reference`、`models`（UNET/CLIP/VAE 文件名）、
  `workflowSha256`、`promptId`、`durationMs`、`generatedAt`、`imageSha256`、
  `hasAlpha`；
- 规范说明同步到 `content/assets/PROVENANCE.md`；
- 不提交任何密钥；`COMFYUI_URL` 只从环境变量读，不给默认值；
- 生成器为本地免费推理，无外部计费 API。

## 7. 质量门禁（概念阶段）

1. 80×96 缩到游戏尺寸后，职业/怪物/建筑轮廓是否仍可辨认？
2. 主色是否落在 `ART_DIRECTION.md` 的调色板内？与现有地表图集同屏是否打架？
3. 是否有可重建的结构（分件、层、前后关系），而不是一团光影？
4. 是否回避了版权风险来源（不点名现实品牌、不要求克隆他人作品）？
5. 概念通过评审后，**在 ADR/阶段报告里写明**：由哪张概念驱动、改了哪些
   几何/材质参数。

## 8. 成本与耗时基线（2026-12-01 实测）

| 项                            | 结果                                       |
| ----------------------------- | ------------------------------------------ |
| 概念图 1024²（t2i）           | 7–11 秒/张，本地免费（含 KV 缓存）         |
| 参考图条件生成 / 编辑         | 16 秒/张（无缓存 14.3 秒，有缓存 8.0 秒）  |
| 透明精灵 768×1152             | 7 秒/张，RGBA                              |
| 图生图变体                    | 5 秒/张                                    |
| 模型加载开销                  | 首次提交含加载，随后稳定；同一进程内不明显 |
| 单张 PNG 体积                 | 0.8–2.5MB（1024² / 768×1152 RGBA）         |
| Blender 单帧（320×384/16spp） | GPU 单卡 0.81 秒 / CPU 0.53 秒（测试场景） |
| Blender v4 全量               | 3168 帧 / 937 秒（单次调用，含写盘）       |

## 9. 缺口与路线

| 缺口                        | 影响                                                 | 建议                                                                | 债务                |
| --------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------- | ------------------- |
| 无分层检查点                | 能出透明单图，但不能出「人物/前景/背景」分层         | 评估 Qwen-Image-Layered 检查点与本机显存；先小样本验证再纳入        | TD-CLI-59           |
| 无 ControlNet / 放大 / LoRA | 无法用线稿约束姿态、无法高质量放大、无法训练项目风格 | 先量：放大模型对 2× 概念图的实际收益；风格 LoRA 需要 ≥30 张审定概念 | TD-CLI-59           |
| MCP 与仓库文件系统隔离      | MCP 的 `run_workflow` 读不到仓库工作流               | 保持直连 HTTP + 仓库工作流；若 ComfyUI 迁移，改 `COMFYUI_URL`       | TD-CLI-61           |
| 概念尚未驱动任何资产        | 概念图与 Blender 母版之间没有可追溯的对应关系        | 下一件资产（法师 v4 / 森林狼）用概念图开工，并在阶段报告记录映射    | TD-CLI-60           |
| 概念 PNG 进 Git             | 批量生成会膨胀仓库                                   | 只提交评审通过的；必要时转 WebP/压缩                                | TD-CLI-62           |
| Blender 8 卡默认全开        | 交互渲染 OOM                                         | 脚本固定单卡；生产走 headless                                       | TD-CLI-63           |
| MCP 模板库不可达            | `run_template` 类工具永远失败                        | 不作为依赖；如运维可修网络再评估                                    | TD-CLI-55（已缓解） |

下一步（按价值排序）：

1. 用 `class-mage-v4` 与 `monster-forest-wolf-v3` 概念驱动法师 v4 / 森林狼 v3
   母版（与 PROJECT_STATUS「下一步」对齐）；
2. 概念图 → Blender 的配色落点写进 `studio/*.py`，形成「概念色卡」；
3. 评估分层检查点（Qwen-Image-Layered），把「角色/前景/背景」拆开；
4. 概念图评审加入人类美术门禁，未评审不得批量生成；
5. 若要用 AI 精灵做**候选**：先固定「透明 + 竖构图 + 正面」配方，再用编辑能力
   派生侧面 → 但八方向一致性仍以 Blender 为准。

### 边界（ADR-073）

参考图重绘实测：正面 idle 可作设计目标，attack 细节漂移，侧面被误读。因此
**AI 只产出概念与设计目标，不进入正式帧**；逐帧独立生成禁止。证据与复现在
`docs/phase-reports/alpha-06/ai-art-pipeline/README.md` §6。

## 11. 修订记录

| 版本 | 日期       | 变更                                                                                                                                                                                                                                                 |
| ---- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| v1.1 | 2026-12-01 | 依据官方模型卡复测：编辑与透明背景**均可用**。v1.0 误判为不可用，根因是用「保持布局不变」类修图指令测试——模型倾向原样重建；改为描述目标画面后，编辑正常保留布局并改写光照/内容。补 `QwenImage21Cache`（快约 45%）、竖构图与 alpha 配方，更新债务口径 |
| v1.0 | 2026-12-01 | 首版：设施实测、能力矩阵、配方与门禁                                                                                                                                                                                                                 |

## 10. 复现命令

```bash
# 1. 体检
curl -s http://10.30.0.23:8783/system_stats | head -c 400

# 2. 生成/更新概念
COMFYUI_URL=http://10.30.0.23:8783 pnpm art:concepts
COMFYUI_URL=http://10.30.0.23:8783 pnpm art:concepts -- --only <id> --force

# 3. 校验工作流（不耗显存）
#    把 JSON 交给 ComfyUI 的 /prompt，失败会在 node_errors 里给出节点与字段

# 4. 门禁
pnpm typecheck && pnpm lint
```
