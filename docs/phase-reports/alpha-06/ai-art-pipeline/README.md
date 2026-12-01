# AI 美术生产体系：设施实测与概念阶段打通

> 日期：2026-12-01
> 关联：`docs/AI_ART_PIPELINE.md`、ADR-071、`docs/ART_PIPELINE.md`
> 状态：ComfyUI 概念阶段已跑通并固化为脚本；编辑与透明背景实测可用；
> 人类美术评审未完成。

## 1. 范围

- 实测已部署的 ComfyUI（模型、节点、HTTP API）与 Blender MCP（bpy、渲染、
  设备）；
- 定位「AI 能做什么、不能做什么」，避免重复搭建已有设施；
- 把可用链路固化：仓库内工作流 + `pnpm art:concepts` + 溯源清单；
- 产出 5 张概念图作为证据，并明确它们不进入运行时。

## 2. 实测证据

### 2.1 ComfyUI

| 项       | 结果                                                                                                                        |
| -------- | --------------------------------------------------------------------------------------------------------------------------- |
| 服务     | ComfyUI 0.46.0，`10.30.0.23:8783` 从本容器可达；MCP 进程内见 `127.0.0.1:83`                                                 |
| 硬件     | A100 80GB PCIe；生成期间 vram 已用约 80GB（与宿主其他任务共享）                                                             |
| 模型     | `qwen_image_2.1_turbo_bf16`、`qwen3vl_8b_bf16`、`qwen_image_2.1_vae_bf16`                                                   |
| 缺失     | checkpoint / LoRA / ControlNet / upscale / layered 模型                                                                     |
| 节点     | `/object_info` 共 1091 个类，含 `TextEncodeQwenImage21`、`EmptyQwenImageLayeredLatentImage`、`QwenImageDiffsynthControlnet` |
| 文生图   | 1024²，7–11 秒/张（含 `QwenImage21Cache`）                                                                                  |
| 图生图   | 0.85 起始 sigma，5.1 秒/张，构图保持                                                                                        |
| 参考图   | 点号键 `images.image_1`；同一主城改夜晚，门楼/城墙/广场保持                                                                 |
| 编辑提示 | 描述目标画面 → 正常改写；写「保持布局不变」→ 倾向原样重建（v1.0 误判根因）                                                  |
| 透明输出 | 768×1152 角色精灵为 PNG RGBA；alpha 0 占 36.5%，边缘抗锯齿                                                                  |
| MCP 模板 | `search_templates` 有缓存目录；工作流 JSON 拉取 `ECONNRESET`，`generate_image`/`run_template` 不可用                        |

### 2.2 Blender MCP

| 项       | 结果                                                               |
| -------- | ------------------------------------------------------------------ |
| 版本     | Blender 4.5.17 LTS，MCP 协议 17，addon 2.0 已是最新                |
| 能力     | `execute_blender_code`、`get_scene_info`、`look`、视口截图均可用   |
| 引擎     | `RenderSettings.engine` 枚举少报 CYCLES；try/except 赋值后正常渲染 |
| 设备     | 8 × RTX 4090 (CUDA)；**全启用 OOM**，单卡正常                      |
| 渲染耗时 | 320×384 / 16spp：单 GPU 0.81 秒，CPU 0.53 秒（测试场景）           |
| 正式渲染 | headless 3168 帧 / 937 秒（战士 v4 全量）                          |
| 资源库   | Poly Haven / Sketchfab / Poly Pizza、3D 生成器全部 off             |

## 3. 产物

生成命令（真实执行）：

```bash
COMFYUI_URL=http://10.30.0.23:8783 pnpm art:concepts
```

| 概念                     | 模式   | 尺寸     | 耗时  | 文件                                                                          |
| ------------------------ | ------ | -------- | ----- | ----------------------------------------------------------------------------- |
| `town-gate-day`          | t2i    | 1024²    | 7.0s  | [PNG](../../../../content/assets/concepts/town-gate-day.png)                  |
| `wilds-ruins-dusk`       | t2i    | 1024²    | 7.0s  | [PNG](../../../../content/assets/concepts/wilds-ruins-dusk.png)               |
| `class-mage-v4`          | t2i    | 1024²    | 7.0s  | [PNG](../../../../content/assets/concepts/class-mage-v4.png)                  |
| `monster-forest-wolf-v3` | t2i    | 1024²    | 7.0s  | [PNG](../../../../content/assets/concepts/monster-forest-wolf-v3.png)         |
| `town-gate-dusk-variant` | 参考图 | 1024²    | 16.1s | [PNG](../../../../content/assets/concepts/town-gate-dusk-variant.png)         |
| `class-taoist-v4-sprite` | t2i    | 768×1152 | 7.0s  | [PNG](../../../../content/assets/concepts/class-taoist-v4-sprite.png)（RGBA） |

溯源：`content/assets/concepts/manifest.json`（prompt、seed、模型、工作流与
图像 SHA-256）。

## 4. 结论

1. 概念阶段不再是阻塞项；**不要再搭建第二套图像服务**，用现有 ComfyUI 直连；
2. 正式资产路径不变：Blender 母版 → 确定性构建 → 图集；
3. 编辑与透明背景均可用（v1.0 误判，见 `docs/AI_ART_PIPELINE.md` §11 修订
   记录）；仍缺分层检查点、ControlNet、放大与 LoRA（TD-CLI-59）；
4. 概念图尚未驱动任何 Blender 母版，下一步用 `class-mage-v4` 与
   `monster-forest-wolf-v3` 开工并在阶段报告记录映射（TD-CLI-60）。

## 5. 复现

```bash
COMFYUI_URL=http://10.30.0.23:8783 pnpm art:concepts
COMFYUI_URL=http://10.30.0.23:8783 pnpm art:concepts -- --only <id> --force
pnpm typecheck && pnpm lint
```

## 6. 参考图重绘实验（2026-12-01，决定 AI 边界）

用 `scripts/art/probe_repaint.ts` 把战士 v4 的 3D 合成帧交给同一个 Qwen 2.1
参考图工作流，提示「保留姿势与布局，重绘为手绘 2D 精灵」：

| 输入 | 产物 | 结果 |
| --- | --- | --- |
| s / idle | [guide](repaint-probe/guide-s-idle.png) → [repaint](repaint-probe/repaint-s-idle.png) | 质量跃升：钢肩/胫、金饰边、布料分层可读，姿势保留 |
| s / attack | [repaint](repaint-probe/repaint-s-attack.png) | 躯干与盾粘连、细节漂移，不能当帧 |
| e / idle | [repaint](repaint-probe/repaint-e-idle.png) | 侧视误读为 3/4 背视，剑穿头，盾变形 |

结论：**AI 重绘是设计目标工具，不是帧工厂**（ADR-073）。正式帧仍由 Blender
确定性烘焙；8 方向 × 36 帧的逐帧独立生成会产生闪烁与方向误读。

复现：

```bash
COMFYUI_URL=http://10.30.0.23:8783 pnpm exec tsx scripts/art/probe_repaint.ts \
  <in.png> <out.png> "<prompt>" 7 640 768
```
