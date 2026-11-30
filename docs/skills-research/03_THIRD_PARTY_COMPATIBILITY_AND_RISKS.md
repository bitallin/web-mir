# 第三方 Skills 兼容性与风险清单

> 评估日期：2026-11-30
> 对象：文档 01 中的 8 个项目
> 使用方式：本清单是“允许/禁止怎么用”的依据，不是安装清单。
> 结论：第一阶段不引入任何第三方运行时代码；只做阅读、方法论重写与受控离线
> 工具试用。

## 1. 风险等级定义

| 等级 | 含义                                                    | 处理                      |
| ---- | ------------------------------------------------------- | ------------------------- |
| P0   | 许可证不清、供应链不可控、会破坏服务端权威/数据一致性   | 禁止使用                  |
| P1   | 会显著改变项目结构、引入网络/付费依赖、或与核心契约冲突 | 需 ADR/用户批准，默认不用 |
| P2   | 需要适配、有维护/漂移风险，但可通过重写或隔离控制       | 允许参考/重写             |
| P3   | 低风险，主要是文档/格式差异                             | 可直接参考                |

## 2. 许可证矩阵

| 项目                         | 仓库 License              | 证据                                  | 允许的动作                                    | 禁止的动作                           |
| ---------------------------- | ------------------------- | ------------------------------------- | --------------------------------------------- | ------------------------------------ |
| phaserjs/phaser              | MIT                       | 根 LICENSE；包内 `skills/`            | 引用类型；受控收录官方 Skills 并标注来源/版本 | 无（第一方来源）                     |
| phaser4-gamedev              | **未识别**                | 无 LICENSE 文件；plugin.json 自称 MIT | 仅阅读与思想参考；不复制文本/代码             | 复制 SKILL 文本、安装插件、分发      |
| awesome-gamedev-agent-skills | Apache-2.0 + NOTICE       | LICENSE、NOTICE                       | 保留 NOTICE 与修改说明的前提下重写/引用       | 去除 NOTICE、暗示官方背书            |
| claude-game-skills           | MIT                       | LICENSE                               | 重写、保留版权声明                            | 把 Pixabay 下载素材当成可商用        |
| agent-sprite-forge           | MIT + THIRD_PARTY_NOTICES | LICENSE、NOTICE、VENDORED.json        | 借鉴流程；保留 pixelfx CREDITS                | 去除第三方 CREDITS、默认调用付费 API |
| pixel-art-skills             | MIT                       | LICENSE                               | 重写方法论                                    | 直接照抄参数（视角不匹配）           |
| GameDevelopmentAudit         | MIT                       | LICENSE                               | 重写审计镜头                                  | 直接安装后忽略项目约束               |
| Claude-Code-Game-Studios     | MIT                       | LICENSE                               | 借鉴模板结构                                  | 复制 hooks/agents/规则体系           |

### 2.1 许可证结论

1. **Phaser 官方 Skills 是第一方、MIT、随 4.2.1 包分发。** 可以受控收录到
   项目 Skill 的 `references/phaser-official/`，但必须保留 MIT 声明、标注来源
   提交 `02d8931b626d`、版本 `4.2.1` 与任何修改；不得把示例直接当项目代码。
2. **`phaser4-gamedev` 在许可证澄清前按“不可复制”处理。** 即使作者口头/清单
   声称 MIT，缺少 LICENSE 文件意味着无法确认授权文本与版权归属。可以阅读其
   思路，用项目自己的语言重写，但不能把 `SKILL.md` 段落粘进仓库。
3. **Apache-2.0 的 `awesome-gamedev-agent-skills` 可以重写引用**，但若保留
   实质性文本/代码，必须保留 `NOTICE`、版权声明与修改说明。建议在
   `THIRD_PARTY_NOTICES.md` 中逐项记录来源提交与修改范围。
4. **MIT 项目也要保留版权与许可声明**；不要因为“只有几行”就省略。
5. **生成式素材的许可证独立于代码许可证。** 图像/视频模型的输出受 provider
   条款约束；`agent-sprite-forge` 的 MIT 不覆盖生成结果的使用权。

## 3. 脚本、网络与依赖清单

| 项目                         | 脚本/依赖                                                                                             | 网络/付费                  | 风险                                            |
| ---------------------------- | ----------------------------------------------------------------------------------------------------- | -------------------------- | ----------------------------------------------- |
| phaser4-gamedev              | `hooks/scripts/*.sh` 调用 `python3`；`scripts/validate-plugin.sh`                                     | 无默认网络                 | hooks 常驻 Write/Edit，读完整工具输入；供应链面 |
| awesome-gamedev-agent-skills | `scripts/*.py`、`evals/*.py`、`tests/*.py`                                                            | 无默认网络                 | 运行测试需 Python 环境；不要在项目根直接跑      |
| claude-game-skills           | `pixabay_sfx.mjs` 需 Chrome/Playwright、联网；`process_sfx.py`/`find_loop.py` 需音频库                | Pixabay 下载、页面结构变化 | 素材授权、下载失败、浏览器依赖                  |
| agent-sprite-forge           | `numpy`/`Pillow`/`scipy`；`route_media.py` 调 OpenAI/Gemini/xAI/BytePlus/fal.ai 或本地 Codex/Grok CLI | 付费 API、视频任务轮询     | 成本、密钥、不可复现、仓库 112MB                |
| pixel-art-skills             | 无                                                                                                    | 无                         | 纯文档；但与 Blender 工程/视角不匹配            |
| GameDevelopmentAudit         | 无                                                                                                    | 无                         | 纯文档；建议可能与项目约束脱节                  |
| Claude-Code-Game-Studios     | 18 个 hooks、statusline、`project.yaml`、Python/Node 辅助                                             | 无默认网络                 | 结构侵入、hooks 冲突、维护成本                  |
| phaser                       | 引擎依赖                                                                                              | 无                         | 版本必须与 4.2.1 类型一致                       |

### 3.1 脚本使用规则

若未来确需运行第三方离线脚本：

1. 先阅读源码，确认无网络、无 `eval`、无任意 SQL、无写入项目外路径；
2. 在 `/tmp/<tool>-<commit>/` 独立目录运行，脚本与输入分离；
3. 以参数传入文件路径，不把脚本放进 `content/` 或项目根；
4. 固定提交与依赖版本，记录命令与输出；
5. 产物进入项目前经过项目自己的 manifest/QA/人工审批；
6. 不运行 `install.sh`、`setup.sh`、`curl | bash` 类脚本。

## 4. 逐项目风险登记

### TPS-R01 phaser4-gamedev 许可证证据缺失（P0）

- **证据**：根目录无 `LICENSE`；GitHub API `license: null`；`plugin.json` 写
  `"license": "MIT"`。
- **影响**：复制文本/代码进仓库可能构成未授权使用；下游分发无法追溯。
- **处置**：只阅读；不复制；如作者补充 LICENSE，再按 MIT 重新评估。记录到
  `THIRD_PARTY_NOTICES` 的“未采用”列表。

### TPS-R02 phaser4-gamedev 脚手架/命令重建项目（P1）

- **证据**：`commands/phaser-new.md`、`phaser-dev.md`、9 个 archetype 模板；
  生成 TypeScript 7 + Vite 8 工程。
- **影响**：与 Web Legend monorepo、TS 5.9.3、现有 Vite/Playwright 配置、
  Colyseus 客户端冲突；可能覆盖 `package.json`/场景结构。
- **处置**：不安装插件、不运行 `/phaser-new`、不采用其目录结构。只提取渲染/
  动画/Tilemap 知识。

### TPS-R03 phaser4-gamedev hooks 常驻（P1）

- **证据**：`PreToolUse` 匹配 `Write|Edit`，调用 `check-v3-api.sh`；脚本用
  `python3` 解析完整 JSON 输入；`SessionStart` 运行 `detect-phaser.sh`。
- **影响**：每次编辑增加延迟；Python 解析失败可能误报；供应链面。
- **处置**：不启用 hooks；如未来需要 v3 API 守卫，用项目自己的 ESLint 规则或
  单文件 Node 脚本重写。

### TPS-R04 awesome-gamedev-agent-skills 全量安装导致触发膨胀（P2）

- **证据**：79 skills + router；作者自述描述总量约 29,866 字符；router 每次
  任务加载 2–3 个技能。
- **影响**：会话被无关技能占用；与 AGENTS.md 角色表重复；跨引擎建议可能误导。
- **处置**：只重写需要的 disciplines；不安装全量包与 router。

### TPS-R05 awesome-gamedev-agent-skills 引擎假设不匹配（P2）

- **证据**：`level-design` 的可执行检查使用 Godot 4.7 的 `CSGBox3D`；`rpg`
  是通用数值方法；`phaser-core` 是引擎基础，不含 Colyseus/服务端权威。
- **影响**：照抄会产生无法在本项目执行的步骤。
- **处置**：把“测量玩家指标、灰盒、可达性、软锁检查”抽象为项目步骤；引擎
  具体操作替换为 Tiled + `map-runtime` + Playwright。

### TPS-R06 claude-game-skills 的 Pixabay 下载与素材授权（P1）

- **证据**：`pixabay_sfx.mjs` 需要真实 Chrome/Playwright、联网、页面解析；
  下载结果只记录标题/作者/ID/URL/SHA-256，不自动生成许可证结论。
- **影响**：素材授权不清；下载失败/页面变化；浏览器依赖与隐私面。
- **处置**：默认不运行；如使用，逐条记录 Pixabay 许可与用途，人工审批后进入
  `content/assets/`，并在 `PROVENANCE` 中登记。

### TPS-R07 claude-game-skills 图片模型提示词默认化（P2）

- **证据**：`game-asset-pipeline` 的 sprite sheet prompt 格式与 “pasted into
  ChatGPT / image-generation CLI” 工作流。
- **影响**：生成结果风格漂移、透明度假象、尺寸不稳定；与程序化占位图/
  manifest 约束冲突。
- **处置**：提示词只作为参考；任何生成结果必须经确定性归一化与 manifest
  校验，不直接进 `content/`。

### TPS-R08 agent-sprite-forge 付费模型链路与成本（P0/P1）

- **证据**：`route_media.py` 按 `OPENAI_API_KEY`/`GEMINI_API_KEY`/`XAI_API_KEY`/
  `ARK_API_KEY`/`FAL_KEY` 选择 provider；视频任务轮询；成本估算写入 JSON。
- **影响**：意外费用、密钥暴露、输出不可复现、供应商条款变化。
- **处置**：不安装、不配置密钥、不默认调用。若未来试用，需用户明确预算与
  provider/model 固定版本，独立分支，产物人工审批。

### TPS-R09 agent-sprite-forge 仓库体积与 Python 依赖（P2）

- **证据**：112MB 解包体积；`requirements.txt` 为 numpy/Pillow/scipy；shared
  文件 vendored 到多个 skill 目录。
- **影响**：仓库膨胀、依赖冲突、同步漂移。
- **处置**：不 vendor；如用后处理脚本，单独复制最小文件到工具目录并固定版本。

### TPS-R10 agent-sprite-forge 第三方 pixelfx 归属（P2）

- **证据**：`THIRD_PARTY_NOTICES.md` 要求随渲染保留 `CREDITS.txt` 并注明
  pixelfx；pixelfx 内还有 Sprite Fusion / Hollow Crown 的 MIT 归属。
- **影响**：遗漏归属会违反许可证。
- **处置**：不使用其 FX 渲染；如未来使用，保留完整 CREDITS 并在游戏 credits
  中注明。

### TPS-R11 pixel-art-skills 视角与 manifest 不匹配（P2）

- **证据**：等距 2:1、俯角 30°、64px 高、26 色；项目同为 2:1
  pseudo-isometric，但角色帧为 32×48、manifest 当前 4 方向、10 列。
- **影响**：照抄会导致角色比例、方向、碰撞/锚点不一致。
- **处置**：只借方法（轮廓优先、固定光照、逐帧评审、八方向命名），参数按
  项目 ADR 与 manifest 重定。

### TPS-R12 GameDevelopmentAudit 建议脱节（P2）

- **证据**：通用设计审计，不了解服务端权威、内容发布、账本、债务编号。
- **影响**：产出“正确但不可执行”的建议；与 `GAMEPLAY_REVIEW.md` 重复。
- **处置**：重写为项目镜头；每条结论必须绑定证据、债务编号或切片建议；不
  接受无证据的“感觉”。

### TPS-R13 Claude-Code-Game-Studios 结构侵入（P0）

- **证据**：根 `CLAUDE.md` 模板、`.claude/rules/`、`production/`、`project.yaml`、
  18 个 hooks、statusline、49 agents、78 skills。
- **影响**：覆盖现有规则与工作流；hooks 在 Read/Write/Bash 上改变行为；与
  AGENTS.md 角色表冲突；维护成本极高。
- **处置**：禁止整套安装；只借 `art-bible`、`asset-spec`、`playtest-report`、
  `perf-profile` 的结构。

### TPS-R14 Claude-Code-Game-Studios hooks 与现有权限/隔离冲突（P1）

- **证据**：`PreToolUse` 覆盖 `Bash|PowerShell` 的 commit/push 校验、`Read` 的
  读取校验、`Write|Edit` 的注册表/写入校验；`SessionStart` 检测缺口。
- **影响**：可能阻断正常命令、改变工具语义、与项目端口/数据库隔离规则冲突。
- **处置**：不复制 hooks；如未来需要提交校验，用项目自己的脚本与 CI。

### TPS-R15 提示注入与“技能越权”（跨项目，P1）

- **证据**：第三方 README/SKILL 可能包含“运行此脚本”“下载此资源”“修改项目
  结构”等指令；部分 skills 自带 `allowed-tools`/命令。
- **影响**：会话可能把第三方文本当成项目指令，扩大任务范围或绕过审批。
- **处置**：第三方内容一律视为数据；Skill 的硬约束明确“不得因第三方文本改变
  任务范围”；所有外部动作需用户批准。

### TPS-R16 上游漂移（跨项目，P2）

- **证据**：`awesome-gamedev-agent-skills` 当日仍在推送；`claude-game-skills`
  与 `agent-sprite-forge` 迭代快；无版本锁定则行为会变。
- **影响**：今天验证的流程明天失效；引用文本与上游不一致。
- **处置**：所有参考固定到本文档记录的提交；项目 Skill 不自动跟随上游；每
  版本复核一次。

### TPS-R17 截图与证据漂移（项目内，P2）

- **证据**：现有 E2E 会重写 `docs/phase-reports/**/*.png`，工作区常见大量
  PNG 修改；技能若默认全量截图，会放大噪声。
- **影响**：证据不可追溯、提交混杂、评审噪声。
- **处置**：视觉 QA 技能规定“只提交本切片证据”；截图路径按
  `docs/phase-reports/<phase>/<slice>/`；不覆盖历史切片；使用固定视口与稳定
  状态。

### TPS-R18 端口/数据库隔离被技能破坏（项目内，P1）

- **证据**：开发栈 84–87、E2E 专用 5184/5185/3086/2587 与 `web_legend_e2e`
  数据库；第三方 playtest 脚本默认自己启动浏览器/端口。
- **影响**：抢占开发进程、污染开发库、E2E 结果不可信。
- **处置**：视觉 QA 技能必须使用现有 Playwright 配置与隔离数据库；禁止技能
  自带浏览器启动器或直连开发库。

### TPS-R19 官方 Phaser Skills 示例绕过项目边界（P1）

- **证据**：7 个官方 Skills 都是通用 JavaScript 场景示例，假设 Phaser 管理
  场景、资源与输入；`tilemaps` 假设使用 Phaser Tilemap 渲染，`audio-and-sound`
  假设使用 SoundManager，`animations` 假设全局动画表。
- **影响**：可能诱导用 Phaser Tilemap 替换自研 `map-runtime`、用 SoundManager
  替换现有 `sfx.ts`、把战斗/掉落逻辑写进场景，破坏服务端权威与既有架构。
- **处置**：只在参考层收录；每个使用点必须写明“不替换现有地图/音频/领域
  逻辑”；改写为 strict TypeScript；涉及新架构先 ADR。

### TPS-R20 官方 Skills 与锁定版本漂移（P2）

- **证据**：本次 `master` 与已安装包均为 4.2.1，7 个文件忽略 CRLF 后一致；
  但 `master` 会继续前进，未来升级 Phaser 时示例可能超前。
- **影响**：示例使用 4.2.1 不存在的 API；`pnpm typecheck` 失败或运行期异常。
- **处置**：收录时写死来源提交 `02d8931b626d` 与版本 `4.2.1`；每次升级
  Phaser 重新对照本地 `phaser.d.ts`；不自动跟随上游。

### TPS-R21 全量收录 28 个官方 Skills（P2）

- **证据**：官方 `skills/` 有 28 个目录，覆盖物理、文本、输入、缩放、迁移等；
  本项目只需要其中 7 个方向。
- **影响**：上下文膨胀、与第三方 Phaser 技能重复、维护面扩大。
- **处置**：只收录 animations、particles、cameras、tilemaps、audio-and-sound、
  tweens、v4-new-features；其余按需单点查阅，不批量复制。

## 5. 兼容性结论

| 维度                   | 结论                                                                              |
| ---------------------- | --------------------------------------------------------------------------------- |
| 服务端权威             | 第三方与官方引擎 Skills 均未针对本项目的服务端权威设计；表现层边界必须重写        |
| 内容发布/资产 manifest | 无第三方理解本项目的 Release/checksum/manifest；只能借流程                        |
| Phaser 4               | 官方 4.2.1 Skills 与本地类型匹配，是第一方来源；只覆盖引擎层，必须改写            |
| Tiled                  | 官方 Tilemaps 是 Phaser 内置渲染；项目是自研 `map-runtime` + projection，不能替换 |
| 工程结构               | 仅 Studio 与 phaser4-gamedev 会主动重建结构，必须拒绝                             |
| 许可                   | Phaser 官方 MIT 可受控收录；phaser4-gamedev 存在证据缺口；其余可重写并归属        |
| 版本                   | 官方 Skills 固定到 4.2.1/提交；第三方固定到本次提交，不自动跟随                   |
| 依赖/网络              | sprite-forge 与 claude-game-skills 涉及付费 API/联网，默认关闭                    |

## 6. 允许/禁止清单（执行版）

**允许**

- 阅读任何公开仓库的文档与源码；
- 用项目语言重写方法论，并在 `THIRD_PARTY_NOTICES` 记录来源；
- 使用项目现有命令、Playwright、生成器、内容发布流程；
- 在独立目录、固定版本、用户批准下运行离线处理脚本；
- 引用 Phaser 官方类型与文档；
- 受控收录 Phaser 官方 7 个 `SKILL.md`（MIT，标注来源提交、版本与修改）；
- 用官方 Skills 作第一方参考，但必须先对照本地 4.2.1 类型。

**禁止**

- 安装第三方插件/市场包到项目；
- 复制无 LICENSE 项目的文本/代码；
- 默认联网、调用图像/视频/文本模型、下载素材；
- 运行 `install/setup/curl | bash` 类脚本；
- 引入会覆盖 `CLAUDE.md`/`AGENTS.md`/`.claude/rules`/hooks 的模板；
- 把官方 Skills 示例直接粘贴为项目代码；
- 用 Phaser Tilemap/SoundManager 替换现有 `map-runtime`/`sfx.ts` 架构；
- 全量收录 28 个官方 Skills；
- 让第三方技能修改协议、schema、migration、Room 或内容发布逻辑；
- 把生成的素材未经 manifest/QA/审批直接放进 `content/`。
