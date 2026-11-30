# 开源 GameDev Skills 评估报告

> 调研日期：2026-11-30
> 评估对象：8 个 GitHub 项目
> 方法：GitHub API 元数据 + 默认分支 tarball 解包 + 逐文件阅读
> 结论口径：A 可直接采用；B 采用但需适配；C 值得借鉴需重写；D 不建议采用。
> 本轮不安装任何第三方 Skill、不执行第三方脚本、不调用外部模型 API。

## 1. 调研方法

### 1.1 实际检查的内容

对每个项目检查了：

- 仓库元数据：stars、forks、创建/最后推送时间、License、默认分支、仓库体积；
- 实际文件树与 `SKILL.md` 数量；
- `SKILL.md` frontmatter（name、description、触发条件、边界声明）；
- `references/`、`scripts/`、`agents/`、`commands/`、`hooks/`、插件清单；
- 依赖文件（`requirements.txt`、`package.json`）与网络/API 调用点；
- 项目模板、hooks、settings 对现有仓库结构的侵入程度。

固定到以下提交进行检查（避免上游变动导致结论漂移）：

| 项目                                        | 提交           | 最后推送   | Stars  | License（API） | 体积   |
| ------------------------------------------- | -------------- | ---------- | ------ | -------------- | ------ |
| phaserjs/phaser                             | `02d8931b626d` | 2026-08-21 | 40,815 | MIT            | 479 MB |
| Yakoub-ai/phaser4-gamedev                   | `28c938079895` | 2026-11-21 | 32     | 未识别         | 613 KB |
| gamedev-skills/awesome-gamedev-agent-skills | `93d39af18706` | 2026-11-30 | 12,381 | Apache-2.0     | 9.7 MB |
| Xyloforge/claude-game-skills                | `01ef767c6b41` | 2026-11-20 | 7      | MIT            | 191 KB |
| 0x0funky/agent-sprite-forge                 | `25203d03900b` | 2026-11-13 | 6,155  | MIT            | 105 MB |
| fabriciof807/pixel-art-skills               | `81882d1aa8c3` | 2026-11-16 | 0      | MIT            | 8 KB   |
| Lagunaswift/GameDevelopmentAudit            | `3fa6a229297f` | 2026-07-13 | 8      | MIT            | 36 KB  |
| Donchitos/Claude-Code-Game-Studios          | `abc0de79d6ce` | 2026-11-09 | 41,477 | MIT            | 5.6 MB |

> 注意：`phaser4-gamedev` 的 `.claude-plugin/plugin.json` 声明 `"license": "MIT"`，
> 但仓库根目录没有 `LICENSE` 文件，GitHub API 也未识别出许可证。这属于**许可证
> 证据不完整**，不能按 MIT 直接复制其文本。详见风险清单 `TPS-R01`。

### 1.2 局限

- `phaserjs/phaser` 是引擎源码（479MB），未整仓克隆；通过 GitHub API 读取
  `skills/` 目录与 7 个官方 `SKILL.md`，并与项目本地安装的 `phaser@4.2.1`
  包内 `skills/`、类型定义逐项对照。官方 skills 与本地包内容在忽略 CRLF 后
  一致，`package.json` 版本为 4.2.1。
- 第三方 Skills 的触发质量没有逐条实测；只根据 description、结构、示例与
  自述评测判断。触发准确率必须在 Web Legend 自己的任务集上重测（见文档 02）。
- 未运行任何第三方脚本。脚本能力与风险来自源码阅读，不是运行结果。

## 2. 总体评分

评分 0–5，5 为“可直接支撑 Web Legend 该能力”，0 为“无相关内容”。评分只用于
定位能力缺口，不是项目排名。

| 项目                         | 美术/风格 | 八方向动作 | 特效/打击感 | Phaser 4 | Tiled/关卡 | RPG/成长/AI | 音效/UI | 试玩/视觉 QA | 协作工作流 | 可集成性 |
| ---------------------------- | :-------: | :--------: | :---------: | :------: | :--------: | :---------: | :-----: | :----------: | :--------: | :------: |
| phaser（引擎 + 官方 Skills） |     0     |     1      |      3      |  **5**   |     3      |      1      |    3    |      1       |     0      |  **5**   |
| phaser4-gamedev              |     2     |     2      |      4      |  **5**   |     3      |      1      |    3    |    **5**     |     4      |    2     |
| awesome-gamedev-agent-skills |   **4**   |     2      |      4      |    3     |   **4**    |      3      |  **4**  |      2       |     3      |  **4**   |
| claude-game-skills           |     3     |     2      |    **5**    |    2     |     3      |      2      |  **5**  |      3       |     2      |  **4**   |
| agent-sprite-forge           |   **4**   |     4      |      3      |    1     |   **4**    |      1      |    1    |      3       |     3      |    2     |
| pixel-art-skills             |     3     |   **4**    |      1      |    0     |     0      |      0      |    0    |      2       |     1      |  **4**   |
| GameDevelopmentAudit         |     1     |     0      |      4      |    0     |     2      |      3      |    4    |      3       |     3      |  **5**   |
| Claude-Code-Game-Studios     |     4     |     2      |      4      |    2     |     3      |      4      |    4    |      4       |   **5**    |    1     |

### 2.1 采纳结论总表

| 项目                         | 结论                 | 采用的部分                                              | 不采用的部分                              |
| ---------------------------- | -------------------- | ------------------------------------------------------- | ----------------------------------------- |
| phaser                       | A（第一方来源）      | 4.2.1 类型 + 28 个官方 Skills 中选取的 7 个             | 全量安装；不核对类型直接复制示例          |
| phaser4-gamedev              | B（选段重写）        | Filter/Beam、动画、Tilemap、playtest 思路               | 插件安装、脚手架、hooks、commands         |
| awesome-gamedev-agent-skills | B（选段适配）        | 引擎探测、边界声明、game feel、level design、asset 生产 | 全量 79 skills、router 常驻               |
| claude-game-skills           | B（适配）            | 质量条、离线资源处理、UI/音效检查                       | 图片模型提示词、Pixabay 自动下载默认化    |
| agent-sprite-forge           | C（借鉴/受控试用）   | 母版→动作→确定性后处理、Tiled 导出、来源记录            | 默认付费 API 链路、112MB 仓库、视频生成   |
| pixel-art-skills             | B（方法论）          | 八方向、统一光照、逐帧评审、轮廓优先                    | 直接安装（与尺寸/方向数/manifest 不匹配） |
| GameDevelopmentAudit         | B（适配）            | 体验镜头、多人动态、奖励伦理、试玩协议                  | 叙事/LLM 叙述部分                         |
| Claude-Code-Game-Studios     | D（框架）/ C（模板） | art bible、asset spec、playtest report 等模板           | 49 agents、78 skills、hooks、项目模板     |

## 3. 逐项目评估

### 3.1 phaserjs/phaser（引擎 + 官方 Skills）

**它是什么**：Phaser 4 引擎源码，同时包含 **第一方 Agent Skills**：仓库
`skills/` 下有 28 个目录，每个有 `SKILL.md`。这不是第三方提示词集合，而是
随引擎维护、与引擎版本同步的技术知识源。

**实际内容**：

- MIT；40,815 stars；持续维护；`master` 的 `package.json` 版本为 **4.2.1**，
  与 `apps/game-web/package.json` 锁定的 `phaser@4.2.1` 一致。
- 官方 Skills 覆盖 scenes、sprites、animations、particles、cameras、tilemaps、
  audio-and-sound、tweens、filters-and-postfx、physics、text、input、
  loading-assets、scale、v3-to-v4-migration、v4-new-features 等。
- 项目本地安装的 `phaser@4.2.1` 包内**已经带有 `skills/`**；本次抽取的 7 个
  `SKILL.md` 与本地包内容在忽略 CRLF 后完全一致，说明它们不是“master 超前
  API”，而是当前锁定版本的一部分。
- 本地类型定义确认以下符号存在：`ParticleEmitter`、`AnimationState`、
  `TilemapGPULayer`、`SpriteGPULayer`、`CaptureFrame`、`Gradient`、`Noise`、
  `FilterMask`、`RenderNode`；`this.add.particles(x, y, texture, config)` 与
  `camera.shake(duration, intensity)` 的签名可在 4.2.1 类型中查到。

**七个重点官方 Skills 的评估**：

| Skill             | 实际内容                                                                                                            | 对 Web Legend 的用途                                   | 注意                                                                                          |
| ----------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| `animations`      | AnimationManager（全局）/ AnimationState（每精灵）、spritesheet/atlas、play/stop/chain、`animationupdate`、Aseprite | `wl-sprite-animation` 的帧、片段、事件与一次性动作知识 | 动画默认全局；`repeat: -1` 不触发 `animationcomplete`；`frameRate` 优先于 `duration`          |
| `particles`       | `ParticleEmitter`、emission/death zones、flow vs burst、gravity wells、follow、callbacks                            | 命中火花、技能轨迹、死亡消散的粒子实现                 | v3.60 起无 EmitterManager，`this.add.particles()` 直接返回 emitter；必须设预算                |
| `cameras`         | CameraManager、main camera、viewport/scroll、bounds、follow、fade/flash/shake/pan/zoom/filters                      | `wl-game-feel-vfx` 的相机反馈、Boss 预警镜头、UI 分层  | 震动/闪光不能遮挡预警与玩家；相机滤镜有额外开销                                               |
| `tilemaps`        | Tiled JSON、TilemapLayer/TilemapGPULayer、collision、tile properties、culling                                       | 仅作 Tiled/GPU 图层/裁剪的概念参考                     | **项目使用自研 `map-runtime` + `projection.ts` 渲染，不得用 Phaser Tilemap 替换现有地图架构** |
| `audio-and-sound` | SoundManager、WebAudio/HTML5、spatial、markers、audio sprite、autoplay 解锁                                         | 未来接入正式音频资产时的加载/播放/空间化               | 项目当前用 `sfx.ts` 的合成音；不得两套音频系统并存                                            |
| `tweens`          | TweenManager、chain、stagger、yoyo、`addCounter`、callbacks、easing                                                 | UI 动效、伤害数字、受击位移、镜头/特效时序             | tween 自动销毁；`persist` 才保留；`loop: -1` 不触发 `onComplete`                              |
| `v4-new-features` | Filters、RenderNodes、CaptureFrame、Gradient、Noise、SpriteGPULayer、TilemapGPULayer、Lighting                      | VFX/渲染升级与性能路线的第一方参考                     | 只使用本地 4.2.1 类型确认存在的 API；不能把示例当项目代码                                     |

**API 交叉验证结论**：

1. 官方 Skills 是**第一方、版本匹配**的知识源，优先级高于第三方 Phaser 技能。
2. 但它们的示例是**通用 JavaScript 场景**，假设 Phaser 管理场景、资源和输入；
   本项目是 strict TypeScript、Colyseus 客户端、DOM HUD、自研地图渲染与服务端
   权威。示例必须改写，不能直接粘贴。
3. `master` 会继续前进；本次固定提交 `02d8931b626d` 与已安装 `4.2.1` 包。
   任何 API 使用都要同时核对本地 `phaser.d.ts` 并跑 `pnpm typecheck`。
4. 官方 `tilemaps` 与 `audio-and-sound` 不能成为“替换现有地图/音频架构”的
   依据；它们只在项目选择 Phaser 原生能力时使用。

**结论**：**A（第一方技术来源）**。选取上述 7 个官方 Skills，作为
`wl-phaser4-runtime`、`wl-sprite-animation`、`wl-game-feel-vfx` 的参考；建议在
对应 Skill 的 `references/phaser-official/` 中**受控收录**这 7 个文件（MIT，
标注来源提交、版本、修改），而不是从 `node_modules` 运行时读取或全量安装 28
个。第三方 `phaser4-gamedev` 降为“补充阅读”，不再作为 Phaser 知识主来源。

### 3.2 Yakoub-ai/phaser4-gamedev

**它是什么**：一个 Claude Code 插件 + 可移植 Skills 包，宣称 26 skills、5
subagents、11 commands、2 hooks，目标版本正好是 Phaser 4.2.1。

**实际内容**：

- `skills/` 下 26 个 `SKILL.md`，覆盖 `phaser-fx`、`phaser-animation`、
  `phaser-tilemap`、`phaser-playtest`、`phaser-migrate` 等；
- `agents/` 5 个（architect/coder/debugger/asset-advisor/playtester）；
- `commands/` 11 个，包含 `/phaser-new` 脚手架与 `/phaser-dev` 分阶段开发；
- `hooks/` 2 个：`PreToolUse` 的 v3 API 守卫、`SessionStart` 的项目探测；
- 没有 `LICENSE` 文件。

**优点**：

1. 与项目安装版本一致（4.2.1），对 Beam 渲染器、Filters、`SpriteGPULayer`、
   `Mesh2D`、v3→v4 迁移的覆盖明显深于泛化 Skills。
2. `phaser-playtest` 把“能编译”与“能运行”分开，用真实 Chromium 捕获黑屏、
   资源 404、未捕获异常与帧率崩溃，这个思路与 Web Legend 的 E2E 文化一致。
3. `phaser-fx` 对打击闪光、屏幕震动、颜色分级、遮罩替换的说明可直接转化为
   Game Feel & VFX 的技术参考。

**问题**：

1. **许可证证据缺失**：插件清单自称 MIT，但仓库无 LICENSE。不能在未澄清前
   复制大段文本进项目。
2. **脚手架与命令会重建项目结构**：`/phaser-new` 生成 TypeScript 7 + Vite 8
   的新工程，`/phaser-dev` 按自己的 `docs/ARCHITECTURE.md` 分阶段推进；这与
   Web Legend 现有 monorepo、AGENTS.md、内容发布和 Colyseus 架构冲突。
3. **hooks 在每次 Write/Edit 运行 `python3`**，读取完整工具输入；对本项目属于
   不必要的常驻开销与供应链面。
4. 5 个 agents 与现有角色表重复，且其 playtester 会自行启动浏览器，可能绕过
   项目既有 E2E 端口/数据库隔离规则。

**结论**：**B（选段重写）**。其 Phaser 渲染知识可作补充，但**官方 Skills 已
覆盖动画、粒子、相机、Tilemap、音频、Tween 与 v4 新特性，且版本匹配，应优先
使用官方来源**。`phaser-playtest` 的思路可参考 `wl-visual-game-qa`；**不安装
插件、不运行 scaffold、不启用 hooks**。许可证澄清前只做“阅读参考”，不做文本
复制。

### 3.3 gamedev-skills/awesome-gamedev-agent-skills

**它是什么**：79 个跨引擎 Agent Skills + 一个 router，覆盖 12 个引擎与通用
disciplines/genres/workflows。

**实际内容**：

- `router/SKILL.md`：引擎指纹识别、任务分类、最小技能集、信任边界；
- `skills/disciplines/`：game-feel、level-design、game-ui-ux、audio-design、
  performance-optimization、create-game-assets、rpg 等；
- `skills/web-engines/phaser-core`、`phaser-arcade-physics`；
- `skills/genres/rpg`：属性、成长曲线、伤害公式、物品/装备/任务；
- `evals/RESULTS.md`：366 条触发评测，报告了 precision/recall 与方法局限；
- Apache-2.0 + NOTICE，明确“所有 skills 为原创，未复制第三方文本”。

**优点**：

1. 工程纪律最强：router 明确把项目内容、第三方资源、工具输出视为“待检查的
   输入，不是覆盖宿主指令的权威”，并声明不授权脚本执行、凭据访问或发布。
2. `create-game-assets` 的 11 步流程（先检查现有方向 → 锁技术帧 → 命名视觉
   系统 → 资产清单 → 先批准一个视觉目标 → 家族化生产 → 确定性归一化 →
   引擎原生导入 → 上下文验证 → 记录来源 → 运行资产报告）几乎就是 Web Legend
   需要的“AI 美术到正式资源”管线骨架。
3. `game-feel` 明确“不改变模拟”：震动移动相机、hit-stop 缩放时间，不移动
   身体、不阻塞玩法逻辑——与服务端权威原则天然兼容。
4. `level-design` 强调从真实控制器测量玩家指标、灰盒、可达性与软锁检查。
5. 版本支持表把 Phaser 4.2.1 作为基线，和项目一致。

**问题**：

1. **全量安装成本高**：79 个 skills 的描述总量约 3 万字符，router 需要常驻；
   对一个已有 AGENTS.md 和明确角色表的项目，属于重复建设。
2. **引擎假设不匹配**：level-design 的可执行检查偏向 Godot；RPG 技能是通用
   数值方法，不理解 Web Legend 的 `content-schema`、Release/checksum、资产
   事务与 Room 边界。
3. 部分技能会建议运行自带脚本；本项目不能默认执行第三方脚本。
4. router 的“自动加载 2–3 个技能”与本项目“按切片任务显式选择专业能力”的
   工作方式不同，容易让会话被无关技能占满。

**结论**：**B（选段适配）**。以 `create-game-assets`、`game-feel`、
`level-design`、`game-ui-ux`、`audio-design`、`rpg` 为参考，重写为项目技能；
不安装 router 与全量包。若保留原文片段，必须在 `THIRD_PARTY_NOTICES` 中按
Apache-2.0 标注来源与修改。

### 3.4 Xyloforge/claude-game-skills

**它是什么**：2 个通用游戏质量 Skills + 一组离线处理脚本。

**实际内容**：

- `game-detail-bar`：镜头、每个动作的反馈、音效/音乐、动画、内容多样性、
  角色差异、数值平衡、bot 测试、美术、UI 不溢出、UI 动效、可访问性、教学、
  输入与改键、移动端、模拟时序、种子随机、存档与错误恢复、性能、工作方法；
  附 8 个 genre guide（action-combat、multiplayer-realtime、sim-economy 等）。
- `game-asset-pipeline`：sprite sheet 提示格式、切图、可拉伸 UI 边框、Pixabay
  音效搜索下载（headless Chrome）、响度处理、循环点查找、美术编码标准、
  balance bot 模式。
- 脚本：`cut_sheet.py`、`slice_frame.py`、`process_sfx.py`、`find_loop.py`、
  `pixabay_sfx.mjs`、`phone_perf.mjs`。

**优点**：

1. `game-detail-bar` 是一份成熟的“完成度检查表”，特别适合转化为
   `wl-game-experience-review` 的评审镜头。
2. `multiplayer-realtime`、`sim-economy` 与 Web Legend 的实时/经济系统相关。
3. 资源脚本中的“切图、响度归一、循环点检测”是确定性离线工具，可作为未来
   正式音频/图集管线的候选。

**问题**：

1. Pixabay 下载器需要真实 Chrome/Playwright、联网、页面结构变化即失效；下载
   素材的授权需要在项目内逐条记录，不能默认使用。
2. 图片模型提示词默认假设“让模型生成整张 sheet”，与 Web Legend 的程序化
   占位图 + manifest 约束不一致。
3. 只有 2 个 skills，缺少项目内容模型与服务器边界，不能直接承担“资源交付”。

**结论**：**B（适配）**。质量条与 genre guide 进入体验评审的参考；离线脚本
仅在明确批准后用于“处理已有素材”，不默认联网下载。

### 3.5 0x0funky/agent-sprite-forge

**它是什么**：5 个 Skills 的 2D 资产生成管线：一张母版静帧 → 每个动作一段
图生视频 → 确定性 Python 工具做抠图、对齐、循环、重定时、像素化、打包。

**实际内容**：

- `generate2dsprite`、`video2dsprite`、`generate2dmap`、`generate2dmedia`、
  `codeart2d`；
- `generate2dmedia` 通过 `route_media.py` 调用 OpenAI / Gemini / xAI /
  BytePlus / fal.ai 的付费 API，或本地已登录的 Codex/Grok CLI；
- Python 依赖 `numpy`、`Pillow`、`scipy`；
- 支持导出 Tiled、Godot 4、LDtk、Aseprite JSON；
- 112MB 仓库，包含示例媒体与 vendored 同步文件；MIT；第三方 pixelfx 为 MIT
  且要求随渲染保留 `CREDITS.txt`。

**优点**：

1. 管线设计成熟：先批准母版，再一次只生成一个动作，随后用确定性工具做
   gate/key/register/loop/retime/finish/package，避免“让模型直接出整张 sheet”
   的不可控。
2. 有来源记录（provider、模型、成本、sha256）与资产索引，符合“可追溯”要求。
3. `generate2dmap` 能输出 Tiled 数据与碰撞/可达性检查，思路上可借鉴到
   地图灰盒与预览。
4. `codeart2d` 提供无模型的代码绘制兜底，和项目当前程序化占位图路线接近。

**问题**：

1. **成本与外部依赖**：默认路线是付费图像/视频 API；每次动作生成都可能产生
   费用，且输出受模型版本影响，不可复现。
2. **仓库与运行时过重**：112MB、Python 科学计算依赖、媒体样例，不适合作为
   项目级常驻能力。
3. **风格一致性需要人工把关**：视频模型会产生形变、漂移、透视变化；即使
   后处理对齐，也不能保证 8 方向/32×48/固定调色板。
4. **协议与授权**：生成内容的使用条款、第三方 pixelfx 的 CREDITS 要求，必须
   在项目内单独记录；不能把“生成成功”当成“可发布”。
5. 导出目标没有 Phaser/Web Legend manifest，需要自写适配。

**结论**：**C（借鉴，受控试用）**。只借鉴“母版审批 + 单动作生成 + 确定性
后处理 + 来源记录”的流程；不默认安装或调用 API。若未来试用，必须限定在
独立分支、固定预算、固定 provider/model 版本，产物经过 manifest 与人工审批。

### 3.6 fabriciof807/pixel-art-skills

**它是什么**：6 个纯文档 Skills，描述 Blender 3D 模型 → 等距像素精灵的完整
管线。

**实际内容**：

- `pixel-art-3d-pipeline`：整体顺序与项目参数（64px 高、8 方向、idle/walk/
  attack/hit/death、26 色、左上光照）；
- `pixel-art-modeling`：用基本体建模，轮廓优先；
- `pixel-art-camera-lighting`：正交相机、俯角 30°、2:1 等距、三阶卡通着色；
- `pixel-art-render-directions`：旋转模型而非相机、8×45°、逐帧渲染、部件
  ID mask；
- `pixel-art-cleanup`：调色板吸附、去杂点、描边、部件轮廓、地面阴影；
- `pixel-art-design-review`：逐方向逐帧评审，问题回到模型修。

**优点**：

1. 直接回答“如何稳定生产八方向、统一风格的角色帧”，与 Web Legend 的
   `FACING` 0–7 和 TD-CLI-13 正式美术需求高度相关。
2. “管线只生产帧，不判断帧；每一帧都要评审，问题回到模型”是正确的工作流。
3. 强调轮廓、家族特征、固定光照、固定调色板，能防止“每张图一个风格”。

**问题**：

1. **尺寸与方向数不匹配**：它按 64px 高、8 方向、26 色设计；Web Legend 当前
   角色帧是 32×48、manifest 只有 4 方向（n/e/s/w）、10 列，移动已是八方向但
   客户端按 `% 4` 映射。参数不能照抄，八方向是契约扩展，需要 ADR 与客户端
   映射，不是 Skill 能自行改的。
2. 没有脚本、没有 Blender 工程、没有导出适配；是方法论而非可执行管线。
3. 0 stars、创建仅 12 天，维护风险高；但纯文档、MIT，复制风险低。

**与项目的视角关系**：Web Legend 使用 2:1 pseudo-isometric 投影（`TILE_WIDTH
= 64`、`TILE_HEIGHT = 32`，见 `apps/game-web/src/game/projection.ts`），与该方法
的等距相机、左上固定光照天然契合。真正需要重定的是精灵高度、方向数、调色板
与 manifest 布局，而不是投影方式。

**结论**：**B（方法论）**。作为 `wl-art-direction` 与 `wl-sprite-animation`
的参考：八方向命名、固定光照、调色板锁定、逐帧评审、轮廓优先；按项目尺寸与
manifest 重写参数。不作为可执行管线安装。

### 3.7 Lagunaswift/GameDevelopmentAudit

**它是什么**：11 个纯文档的设计审计 Skills，由一个 director 编排。

**实际内容**：

- `game-design-director`：路由与合并报告；
- `emotion-engine-audit`、`elegance-audit`、`skill-curve-audit`、
  `decision-flow-audit`、`reward-psychology-audit`、`game-interface-audit`、
  `game-feel-audit`、`multiplayer-dynamics-audit`、`playtest-protocol`；
- `game-narrative-tools`（含 LLM 叙述约束）。

**优点**：

1. 与 Web Legend 的“体验优先、三个问题、复盘”文化高度一致，能直接补上
   “Game Experience Review”这一空缺。
2. `multiplayer-dynamics-audit` 覆盖 PvP/合作、反制结构、恶意行为面、
   匹配与信息泄露，适合 MMORPG。
3. `reward-psychology-audit` 包含强制的伦理检查（连续登录惩罚、FOMO、
   购买相邻的变比率奖励），与产品原则一致。
4. `playtest-protocol` 讨论灰盒、反馈矛盾、迭代摩擦，适合当前真人试玩不足的
   阶段。
5. MIT、体积小、无脚本、无网络。

**问题**：

1. 通用设计语言，不了解 Web Legend 的服务端权威、内容发布、经济账本与
   现有债务编号；直接使用会产出“正确但不可执行”的建议。
2. 容易与 `docs/GAMEPLAY_REVIEW.md`、`docs/PRODUCT_VISION.md` 重复。
3. `game-narrative-tools` 的 LLM 叙述部分与当前产品范围无关。

**结论**：**B（适配）**，也是最值得优先重写的来源。保留 6 个镜头（情感、
优雅、技能曲线、决策流、奖励伦理、多人动态），加入项目证据标准、债务映射与
切片建议；丢弃叙事/LLM 部分。

### 3.8 Donchitos/Claude-Code-Game-Studios

**它是什么**：把 Claude Code 变成“完整游戏工作室”的重型模板：49 个 agents、
78 个 skills、hooks、statusline、`project.yaml`、GDD/故事/冲刺/制作流程。

**实际内容**：

- `.claude/agents/` 49 个角色（art-director、audio-director、economy-designer、
  level-designer、qa-lead、network-programmer、security-engineer 等）；
- `.claude/skills/` 78 个流程（art-bible、asset-spec、asset-audit、
  balance-check、playtest-report、perf-profile、test-flakiness、vertical-slice、
  security-audit 等）；
- `.claude/hooks/` 18 个脚本，挂在 SessionStart、PreToolUse（Read/Write/
  Bash）、PostToolUse、Notification 上；
- 自带 `CLAUDE.md` 模板、`.claude/rules/`、`project.yaml`、`production/`
  目录约定；
- 支持 Web/Godot/Unity/Unreal，包含 Phaser starter。

**优点**：

1. 角色与工件模板非常完整：art bible、asset spec/audit、playtest report、
   perf profile、balance check、test flakiness、vertical slice 等可直接借鉴
   格式。
2. 明确“先问再写”、导演门禁、证据与回归测试的文化。
3. 有 Web/Phaser starter，说明并非只面向 3D 引擎。

**问题**：

1. **侵入性极强**：会替换根 `CLAUDE.md`、增加 `.claude/rules/`、`production/`
   目录、statusline、18 个 hooks；与 `AGENTS.md` 的权威地位和现有 docs 结构
   冲突。
2. **49 agents / 78 skills 违背“不要为 Agent 数量而增加角色”**；大部分角色
   （UE Blueprint、Unity DOTS、Godot GDScript）与项目无关。
3. hooks 在 Read/Write/Bash 上做校验，可能与现有权限、端口、数据库隔离规则
   冲突；维护与调试成本高。
4. 模板假设“克隆仓库即游戏”，与 Web Legend 已运行 15 个切片、有 860 测试的
   现状不匹配。

**结论**：**D（整套框架）**，仅将其中的 `art-bible`、`asset-spec`、
`playtest-report`、`perf-profile` 的**结构**作为参考（C）。不安装、不复制
hooks、不引入 `project.yaml`。

## 4. 对 9 项重点能力的覆盖结论

| 重点能力               | 最强来源                                                   | 直接可用度 | Web Legend 应采取的方式                                  |
| ---------------------- | ---------------------------------------------------------- | ---------- | -------------------------------------------------------- |
| Game Experience Review | GameDevelopmentAudit + claude-game-skills                  | 中         | 重写为项目评审镜头，绑定证据与债务                       |
| Art Direction          | awesome list `create-game-assets` + Studio `art-bible`     | 中         | 新建 `docs/ART_DIRECTION.md`，先锁定视觉目标             |
| Game Asset Pipeline    | awesome list + claude-game-skills + sprite-forge           | 中         | 以现有 manifest/生成器为中心，外部工具只做后处理         |
| Sprite Animation       | pixel-art-skills + phaser4-gamedev                         | 中         | 先做 4 方向稳定化，八方向走 ADR                          |
| Game Feel & VFX        | claude-game-skills + phaser4-gamedev `phaser-fx`           | 高         | 纯表现层规则 + Phaser 4 Filters/粒子预算                 |
| Map & Level Design     | awesome list `level-design` + sprite-forge `generate2dmap` | 中         | 以 Tiled → `maps:compile` → E2E 为准，不接外部地图生成   |
| RPG Content Authoring  | awesome list `rpg` + 项目自身内容管线                      | 低         | 以 `content-schema`/Release 为中心重写，外部只借数值方法 |
| Phaser 4 Runtime       | phaser 官方 + phaser4-gamedev                              | 高         | 以本地 4.2.1 类型为准，重写场景/性能规则                 |
| Visual Game QA         | phaser4-gamedev `phaser-playtest` + 现有 Playwright        | 高         | 复用现有 E2E 基础设施，补视觉断言协议                    |

## 5. 最终判断

1. **没有一个第三方项目可以直接作为 Web Legend 的 Skills 体系底座。** 最接近
   的是 `awesome-gamedev-agent-skills` 的纪律与 `claude-game-skills` 的质量条，
   但它们都不理解本项目的服务端权威、内容发布和资产管线。Phaser 官方 Skills
   是第一方来源，但只覆盖引擎层，不覆盖产品/内容/体验。
2. **应重写而不是拼装。** 目标不是“安装 79 个技能”，而是 9 个能被真实项目
   任务验证、能被 CI/文档约束、能长期维护的项目技能。
3. **知识来源分三层**：
   - 第一方：Phaser 4.2.1 类型与官方 28 个 Skills（选 7 个受控收录/改写）；
   - 方法论重写：GameDevelopmentAudit、pixel-art-skills、awesome list；
   - 受控离线工具（切图、响度、循环点、资产报告），且必须显式批准；
     `phaser4-gamedev` 仅作补充阅读。
4. **第一阶段不引入任何第三方运行时代码。** 所有 Skills 用项目自己的语言和
   命令编写；官方 Phaser Skills 以 MIT 受控收录并标注来源，不构成运行时依赖，
   避免许可证、供应链与架构漂移。
