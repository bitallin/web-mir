# AI 美术生产体系：设施实测与概念阶段打通

> 日期：2026-12-01
> 关联：`docs/AI_ART_PIPELINE.md`、ADR-071、`docs/ART_PIPELINE.md`
> 状态：ComfyUI 概念阶段已跑通并固化为脚本；参考图编辑能力部分可用；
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
| 文生图   | 1024²，8–11 秒/张                                                                                                           |
| 图生图   | 0.85 起始 sigma，5.1 秒/张，构图保持                                                                                        |
| 参考图   | 点号键 `images.image_1` 后参考图生效；指令遵循不稳定                                                                        |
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

| 概念                     | 模式   | 耗时  | 文件                                                                  |
| ------------------------ | ------ | ----- | --------------------------------------------------------------------- |
| `town-gate-day`          | t2i    | 9.0s  | [PNG](../../../../content/assets/concepts/town-gate-day.png)          |
| `wilds-ruins-dusk`       | t2i    | 8.0s  | [PNG](../../../../content/assets/concepts/wilds-ruins-dusk.png)       |
| `class-mage-v4`          | t2i    | 8.0s  | [PNG](../../../../content/assets/concepts/class-mage-v4.png)          |
| `monster-forest-wolf-v3` | t2i    | 8.0s  | [PNG](../../../../content/assets/concepts/monster-forest-wolf-v3.png) |
| `town-gate-dusk-variant` | 参考图 | 15.0s | [PNG](../../../../content/assets/concepts/town-gate-dusk-variant.png) |

溯源：`content/assets/concepts/manifest.json`（prompt、seed、模型、工作流与
图像 SHA-256）。

## 4. 结论

1. 概念阶段不再是阻塞项；**不要再搭建第二套图像服务**，用现有 ComfyUI 直连；
2. 正式资产路径不变：Blender 母版 → 确定性构建 → 图集；
3. 参考图「保布局改内容」与透明分层仍缺模型，列入 TD-CLI-59；
4. 概念图尚未驱动任何 Blender 母版，下一步用 `class-mage-v4` 与
   `monster-forest-wolf-v3` 开工并在阶段报告记录映射（TD-CLI-60）。

## 5. 复现

```bash
COMFYUI_URL=http://10.30.0.23:8783 pnpm art:concepts
COMFYUI_URL=http://10.30.0.23:8783 pnpm art:concepts -- --only <id> --force
pnpm typecheck && pnpm lint
```
