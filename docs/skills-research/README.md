# Web Legend GameDev Skills 研究与集成方案

> 调研日期：2026-11-30（同日按复核意见修订）
> 范围：8 个开源 GameDev / Agent Skills 项目 + Phaser 官方 Skills 的源码级
> 评估，以及 Web Legend 项目级 Skills 体系与战斗样板计划。
> 状态：**研究与设计完成；第一批 4 个 Skills 已创建，八方向已按 ADR-065 落地；
> 战斗样板第一版（战士母版 + 森林狼 + 打击反馈）已进入真实浏览器验收。**
> 实现记录见 `docs/phase-reports/alpha-03/ALPHA_03_EIGHT_DIRECTION_REPORT.md`
> 与 `docs/phase-reports/alpha-03/COMBAT_VERTICAL_SLICE_REPORT.md`。

## 文档索引

| 文档                                                                                   | 内容                                         |
| -------------------------------------------------------------------------------------- | -------------------------------------------- |
| [01_OPEN_SOURCE_GAMEDEV_SKILLS_REVIEW.md](01_OPEN_SOURCE_GAMEDEV_SKILLS_REVIEW.md)     | 8 个项目的源码级评估、评分与采纳结论         |
| [02_WEB_LEGEND_SKILLS_SYSTEM.md](02_WEB_LEGEND_SKILLS_SYSTEM.md)                       | Skills 体系设计、分层、契约、治理与评估方法  |
| [03_THIRD_PARTY_COMPATIBILITY_AND_RISKS.md](03_THIRD_PARTY_COMPATIBILITY_AND_RISKS.md) | 许可证、脚本、网络、依赖、结构冲突与风险清单 |
| [04_PROJECT_SKILLS_CATALOG.md](04_PROJECT_SKILLS_CATALOG.md)                           | 9 个候选 Skills 的目录、职责与验收标准       |
| [05_FIRST_WAVE_INTEGRATION_PLAN.md](05_FIRST_WAVE_INTEGRATION_PLAN.md)                 | 第一批集成计划、核心循环试点、验证与回滚     |
| [06_COMBAT_VERTICAL_SLICE.md](06_COMBAT_VERTICAL_SLICE.md)                             | 战斗表现样板、AI 资源管线与四/八方向决策     |

## 结论摘要

1. **值得直接照搬安装的第三方项目为 0 个。** 8 个项目里没有一个是“为服务端
   权威、内容发布、Tiled 编译管线和 Colyseus 实时架构设计的 MMORPG”准备的；
   直接安装都会在不同层面与 `AGENTS.md`、现有内容模型或工程结构冲突。
2. **Phaser 官方 Skills 是第一方来源。** 仓库 `skills/` 有 28 个目录，本次选取
   animations、particles、cameras、tilemaps、audio-and-sound、tweens、
   v4-new-features 7 个；其内容与项目本地 `phaser@4.2.1` 包内文件一致（忽略
   CRLF），版本匹配。它们只覆盖引擎层，示例仍需改写，不能直接当项目代码。
3. **真正高价值的是方法论与检查表，而不是提示词数量。** 最值得吸收的是：
   - Phaser 官方 7 个 Skills 的引擎知识（第一方，版本匹配）；
   - `gamedev-skills/awesome-gamedev-agent-skills` 的引擎探测、边界声明、
     game feel / level design / asset 生产纪律；
   - `Xyloforge/claude-game-skills` 的 game detail bar 与离线资源处理脚本；
   - `Lagunaswift/GameDevelopmentAudit` 的多镜头体验审计；
   - `fabriciof807/pixel-art-skills` 的八方向、统一光照与逐帧评审方法；
   - `Yakoub-ai/phaser4-gamedev` 仅作补充阅读。
4. **不建议采用**：`Donchitos/Claude-Code-Game-Studios` 整套工作室框架
   （49 agents + 78 skills + hooks + 项目模板）、`0x0funky/agent-sprite-forge`
   的默认生成链路（付费模型 API、112MB 仓库、非确定性输出）作为主生产线。
5. **Web Legend 应建立 9 个项目级 Skills**，统一放在 `.claude/skills/` 并纳入
   Git；它们只做“专业流程与验收”，不替代 `AGENTS.md`，不拥有架构决策权，不
   默认联网、不调用模型、不改核心代码。
6. **第一批只落地 4 个**：体验评审、视觉 QA、美术方向、资源管线；试点从
   **核心战斗循环**开始（移动→发现→攻击→命中→死亡→掉落→拾取），拍卖行只作
   UI 案例。视觉 QA 必须覆盖 Phaser 画布/世界场景。
7. **基础 Skills 验证后立即做战斗样板**（文档 06）：一个正式角色、一种完整
   动作怪物、特效/命中反馈/地图/HUD；同时对比四/八方向，再决定是否改契约。
   AI 素材生成与正式资源构建分离，母版人工确认，构建确定性。第一版已落地：
   `hero_warrior` + `monster_forest_wolf` 均为手工母版、确定性构建，八方向保留。

## 与现有项目的关系

- `AGENTS.md` 仍是唯一强制规则来源；Skills 是执行手册，不是第二套宪法。
- `docs/PROJECT_STATUS.md` 仍是新会话唯一权威入口；Skills 不复制状态。
- 服务端权威、tick/IO 分离、内容发布、资产事务、协议边界全部保持不变。
- 本次交付只新增 `docs/skills-research/` 文档，不新增 `.claude/skills/` 实现，
  不修改 `apps/`、`packages/`、`content/` 或任何 migration。

## 2026-12-01 · 第二批候选复核与决定

用户提出接入 6 个仓库：`arjun988/blender-skills`、`asaeed/sprite-animation-skill`、
`0x0funky/agent-sprite-forge`、`aldegad/sprite-gen`、`mankidev/codixel`、
`patch-gg/pixelfx`。已逐一核实存在，但**决定不整仓克隆进 `.claude/skills/`**，
只借鉴方法论，改由根目录 `STYLE.md` 约束生成管线。

复核事实：

| 仓库                   | 体积   | 许可证              | 既往评估                                       |
| ---------------------- | ------ | ------------------- | ---------------------------------------------- |
| blender-skills         | 729 KB | MIT                 | 未评估                                         |
| sprite-animation-skill | 13 MB  | **无 LICENSE 文件** | 未评估                                         |
| agent-sprite-forge     | 105 MB | MIT                 | 已评估，不建议默认链路                         |
| sprite-gen             | 81 MB  | Apache-2.0          | 未评估                                         |
| codixel                | 71 MB  | MIT                 | 未评估                                         |
| pixelfx                | 25 MB  | MIT                 | 作为 agent-sprite-forge 的 vendored 依赖被提及 |

不安装的理由：

1. 第三方 `SKILL.md` 会进入 Agent 的指令上下文，等于把未审计的流程强加给
   本项目；无许可证仓库还没有使用授权。
2. 其中 4 个仓库未做过源码级评估；本次只核对了体积、许可证与根目录结构，
   不能作为"可安全启用"的证据。
3. 项目已具备同职责的项目级 Skills 与可复现管线（Blender 源工程 → 确定性
   构建 → `art:qa` 门禁），再叠加一套外部位图流程会造成两套规范并存。
4. 付费模型 API、非确定性输出与仓库体积不符合 `AGENTS.md` 的复现要求。

后续若确需其中某项能力，先按 `03_THIRD_PARTY_COMPATIBILITY_AND_RISKS.md`
做隔离审计（克隆到仓库外、只读源码），再决定是否把具体步骤改写成
`scripts/art/` 下的项目脚本。

## 2026-12-01 · 第三批：2D 资产创建 Skills 定向检索

### 检索目标

只回答一个问题：**哪些开源 Agent Skills 最匹配 Web Legend 的 2D 资产生产**——
2:1 等距、八方向、Phaser 4.2.1、Blender 母版 → 确定性构建、80×96 运行时帧、
11 分件纸娃娃、`art:qa` 门禁。

检索方式：GitHub API 按 star/描述检索 + 直接读取 `SKILL.md`/README 源码；star
与许可证为 2026-12-01 快照。未克隆、未安装、未执行第三方脚本。

### 候选与结论

| 仓库                                                                                                            | ★     | 许可证     | 与本项目的匹配点                                                                                                                                  | 结论                                                                                                  |
| --------------------------------------------------------------------------------------------------------------- | ----- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| [awesome-gamedev-agent-skills](https://github.com/gamedev-skills/awesome-gamedev-agent-skills)                  | 12.5k | Apache-2.0 | `create-game-assets` 的 11 步生产纪律、manifest、确定性归一化、来源记录与两个 QA 脚本；`phaser-core` 明确按 **Phaser 4.2** 编写                   | **第一梯队（引擎 + 纪律）**；只装 router + web-engines 或只读，79 个全装会挤占技能目录                |
| [isometric-game-skills](https://github.com/0xheycat/isometric-game-skills)                                      | 56    | MIT        | 2:1 等距风格锁定；**八方向 S/SW/W/NW/N/NE/E/SE + 脚底锚点**；图集 1–2px padding 与 anchor JSON；alpha 去边；本地 ComfyUI 地形；一条命令的资产管线 | **第一梯队（投影与八方向最贴近）**；单作者小仓，先隔离审计；地形部分不适用（地图走 ADR-070 代码绘制） |
| [claude-dev-suite 2d-art](https://github.com/claude-dev-suite/claude-dev-suite/tree/main/skills/gamedev/2d-art) | 51    | MIT        | 像素工艺（AA/抖动/描边）、动画帧数与节拍、剪影优先、角色与 tile 比例、Wang/等距 tile 数学、受限调色板、无缝纹理、2D VFX                           | **第一梯队（检查表）**；引擎无关，直接补 `STYLE.md` 与逐帧评审；不装整仓                              |
| [ai-game-art-pipeline-skill](https://github.com/ybuild-ai/ai-game-art-pipeline-skill)                           | 311   | MIT        | 按运行时职责选管线；锚点、身份稳定的动画帧、压缩与运行时检查                                                                                      | 第二梯队（方法）                                                                                      |
| [h3-game-sprites](https://github.com/gary149/h3-game-sprites)                                                   | 153   | MIT        | 视频转精灵：idle pin、色键去溢色、按运动弧长选关键帧、走路循环检测、脚踝质心锚点、全局缩放、图集偏移                                              | 第二梯队（锚点/循环/图集数学可借用）                                                                  |
| [pixel-art-studio](https://github.com/Gamezxz/pixel-art-studio)                                                 | 131   | MIT        | `pixelpipe`：恢复真实网格、去棋盘背景、alpha 硬化、去孤立噪点、收敛色数并锁定共享调色板                                                           | 第二梯队（对应 TD-CLI-68 的算法参考；Python/Pillow，需移植）                                          |
| [ai-pixel-art-image-generation](https://github.com/ianlintner/ai-pixel-art-image-generation)                    | 27    | MIT        | 确定性 QA 指标：调色板保真、alpha 锐度、tile 接缝差、剪影 IoU、包围盒漂移；Tiled TSX/TMJ 导出                                                     | 第二梯队（只借指标定义；依赖付费 API，不用于正式帧）                                                  |
| [blender-game-skills](https://github.com/majidmanzarpour/blender-game-skills)                                   | 215   | MIT        | Blender 图转 3D，分阶段门禁、渲染与测量证据                                                                                                       | 第三梯队（3D 资产；本项目 Blender studio 已更深）                                                     |
| [game-asset-generator-sprites-and-tiles](https://github.com/Kevin-Herr/game-asset-generator-sprites-and-tiles)  | 0     | MIT        | `compass-8` 一次产出 41 张独立 PNG（8 方向 × idle + 4 walk + 参考），stdlib 确定性校验尺寸/背景/接缝/居中                                         | 仅作生成器契约参考；无社区验证                                                                        |
| [agent-sprite-forge](https://github.com/0x0funky/agent-sprite-forge)                                            | 6.3k  | MIT        | 精灵生成母版审批与确定性后处理                                                                                                                    | 维持既有结论：不采用默认链路（付费 API、非确定性、体积大）                                            |

未纳入：`aseprite-ai-artist`（Aseprite 未安装且 `ART_PIPELINE.md` 已排除为主工具）、
`guizang-game-skill`（3D + AGPL-3.0）、`lattice`（无资产程序化路线）、
`Jibaru/skills game-assets`（无 LICENSE 文件，不可复制）。

### 采纳建议

1. **不整仓安装。** 只复制经只读审计的高相关子集（见下），其余仍只读参考；
   来源、提交号与许可证记录在 `.claude/skills/THIRD_PARTY.md`。
2. **真正的缺口是度量，不是流程。** `wl-game-asset-pipeline` 已覆盖两阶段、
   八方向、manifest、来源与浏览器验收；第三批最值得吸收的是：
   - 八方向一致性：逐方向剪影 IoU、包围盒漂移、脚底锚点抖动；
   - 动画节拍：idle 2–4 / walk 6–8 / attack 4–6 的帧数与 anticipation–impact–recovery；
   - 像素工艺门禁：alpha 二值化、≤24 色锁定、抖动（TD-CLI-68）；
   - 图集：padding、命名与 anchor JSON 的一致性校验（现有 `qaAtlas.ts` 可扩展）。
3. **引擎层只读官方对齐来源。** `phaser-core`/`phaser-arcade-physics` 与本地
   `phaser@4.2.1` 对齐，可作为 Scene/资源加载问题的第一方参考。

### 已安装子集（2026-12-01）

只复制到 `.claude/skills/`，共 17 个；未装整仓、未添加 hooks/commands/MCP，
未执行第三方脚本。

| 来源                                          | 提交      | 已安装                                                                                                                                                                                                                                                             |
| --------------------------------------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `0xheycat/isometric-game-skills`              | `df3d9a9` | `using-isometric-skills`、`isometric-art-direction`、`isometric-character-sprites`、`isometric-object-sprites`、`isometric-building-sprites`、`animated-sprite-generation`、`transparent-cutout-cleanup`、`spritesheet-atlas-packing`、`asset-pipeline-automation` |
| `gamedev-skills/awesome-gamedev-agent-skills` | `93d39af` | `create-game-assets`、`phaser-core`                                                                                                                                                                                                                                |
| `claude-dev-suite/claude-dev-suite`           | `7b8512a` | `pixel-art-fundamentals`、`animation-frames`、`character-design`、`tile-design`、`palettes`                                                                                                                                                                        |
| `Gamezxz/pixel-art-studio`                    | `f8c2466` | `pixel-art-studio`                                                                                                                                                                                                                                                 |

未安装：地形/网格/深度排序等按 Phaser 与 Tiled 既有实现处理的技能；
`aseprite-ai-artist`、`guizang-game-skill`、`lattice`、`Jibaru/skills` 维持不采用。

### 未验证 / 风险

- 未实测这些 Skills 在本项目任务集上的触发准确率；
- 只对选中目录做了静态扫描（未发现 hooks/commands、网络或执行调用），未逐行
  审计全部脚本；
- 各仓库 star/许可证会变化，升级前需复核 LICENSE 与最近提交；
- 与本项目同名职责的 `wl-*` 技能存在重叠；`AGENTS.md` 与 `wl-*` 优先，
  `THIRD_PARTY.md` 记录边界。
