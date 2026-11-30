# 第一批 Skills 集成计划

> 范围：只落地 4 个项目级 Skills，并用它们直接服务一个**战斗核心循环样板**，
> 验证“方向 → 资源 → 视觉验证 → 体验反馈”闭环。
> 约束：不修改服务端权威、协议、schema、migration、内容 Release；不安装第三
> 方 Skill；不新增运行时依赖；不默认联网。
> 预计：4 个 Skills 约 5 人日（含验证与文档）；战斗样板另计 10–15 人日，见
> [06_COMBAT_VERTICAL_SLICE.md](06_COMBAT_VERTICAL_SLICE.md)。
> 进度：4 个 Skills 已创建；八方向已按 ADR-065 落地；战斗样板第一版已落地
> （英雄/森林狼母版、五动作、打击反馈、真实浏览器断言），证据见
> `docs/phase-reports/alpha-03/combat-sample/` 与切片报告。

## 1. 为什么是这 4 个

| Skill                       | 选择理由                                                     | 依赖               |
| --------------------------- | ------------------------------------------------------------ | ------------------ |
| `wl-game-experience-review` | 当前最大缺口：功能多、体验结论分散；先评审核心循环而非拍卖行 | 现有文档/试玩证据  |
| `wl-visual-game-qa`         | 验收底座；必须覆盖 Phaser 画布/世界场景，而非只看 DOM        | 现有 E2E 配置      |
| `wl-art-direction`          | 正式美术（TD-CLI-13）的前置；先定方向再产资源                | 产品愿景、现有截图 |
| `wl-game-asset-pipeline`    | 把方向变成可交付资源；直接服务“AI 美术到正式资源”            | art-direction      |

这 4 个 Skill 的验证载体是：

1. **核心循环**：角色移动 → 怪物发现 → 普攻/技能 → 命中反馈 → 怪物死亡 →
   掉落 → 拾取。
2. **战斗样板**：一个正式风格角色、一种完整动作怪物、关键动作、特效、命中
   反馈、地图局部与 HUD；详见文档 06。
3. **拍卖行**：保留为独立 UI 测试案例，不再作为核心体验评审样板。

不先做 `wl-sprite-animation` / `wl-game-feel-vfx` / `wl-phaser4-runtime`：
它们的**流程**会在样板中提前使用，但 Skill 文件在样板验证后再定稿。

不先做 `wl-map-level-design` / `wl-rpg-content-authoring`：它们触碰内容
Release 与契约，风险高于第一批目标。

## 2. 批次 0：治理与基线（0.5 人日）

### 2.1 决策

1. **命名空间**：统一 `wl-` 前缀，目录 `.claude/skills/wl-*`。
2. **第三方策略**：第一批零第三方运行时代码；只参考文档 01 记录的方法。
   Phaser 官方 7 个 Skills（MIT）作为第一方参考，受控收录到
   `wl-phaser4-runtime/references/phaser-official/`，标注来源提交 `02d8931b626d`
   与版本 `4.2.1`，不作为运行时依赖。
3. **许可证策略**：无 LICENSE 的项目不复制文本；Apache/MIT 若保留片段，
   在 `THIRD_PARTY_NOTICES.md` 记录来源提交与修改。
4. **网络/模型策略**：Skills 默认离线；灰盒/测试继续用程序化占位器；正式
   美术走“生成 → 构建”两阶段，生成需单独批准并记录 provider/model/prompt/
   成本/日期，构建必须确定性。
5. **证据策略**：截图只写本切片目录；不覆盖历史切片；评审报告统一放
   `docs/reviews/`；视觉 QA 必须包含 Phaser 画布/世界场景。
6. **第一方 API 策略**：任何 Phaser API 先查本地 `phaser@4.2.1` 类型，再查
   官方 Skills；`master` 示例不得直接当项目代码。

### 2.2 基线快照

记录当前基线，便于验证技能没有引入回归：

```bash
git rev-parse HEAD
pnpm verify
pnpm test:e2e          # 或按当前切片跑相关 spec
pnpm verify:invariants
```

记录：测试数、E2E 通过数、内容 Release、Asset Manifest 版本、迁移版本、
Phaser 版本（`4.2.1`）与核心循环基线截图（移动/战斗/掉落/拾取各一张）。
当前基线参考：860 单元/集成、68/68 E2E、内容 `2026.11.29.3`、manifest
`alpha0.2.2`、迁移 `0023`（以实际运行结果为准）。

### 2.3 目录与文档

- 创建 `.claude/skills/`（若不存在）；
- 创建 `docs/reviews/`（首份报告时）；
- 在 `docs/PROJECT_STATUS.md` 文档地图加入 `docs/skills-research/`；
- 不创建空 Skill 目录。

**验收**：决策记录在 `WORKLOG`；基线命令有输出；没有代码改动。

## 3. 批次 1：体验评审 + 视觉 QA（1.5 人日）

### 3.1 `wl-game-experience-review`

**创建文件**：

```text
.claude/skills/wl-game-experience-review/SKILL.md
.claude/skills/wl-game-experience-review/references/review-lenses.md
.claude/skills/wl-game-experience-review/references/evidence-standard.md
.claude/skills/wl-game-experience-review/references/report-template.md
```

**内容要点**：

- 按文档 04 §3.1 的 6 个镜头与 8 步流程；
- 每个镜头给出 3–5 个必答问题；
- 证据标准：截图/指标/日志/玩家原话/代码路径；
- 报告模板：对象、证据范围、5 条结论、逐镜头发现、债务/切片映射、
  未验证项、下一步；
- 硬约束引用 `AGENTS.md` §1.1、§1.4、§2.9、§8。

**试点任务**：在 8584 对**核心游戏循环**做一次真实评审，不修改任何代码：

```text
角色移动 → 怪物发现 → 普攻/技能 → 命中反馈 → 怪物死亡 → 掉落 → 拾取
```

评审当前占位资产的真实表现，找出“最影响正式品质”的 3–5 个问题，作为战斗
样板的输入。拍卖行竞价不再作为核心评审样板，只保留为后续 UI 案例。

**产物**：`docs/reviews/2026-12-01-combat-core-loop.md`（日期以实际为准）。

**验收**：

- 至少 1 条结论转化为战斗样板的具体任务（资源/动画/特效/地图/HUD）；
- 每条结论有可复现证据（画布截图/操作步骤/日志）；
- 覆盖核心循环的 7 个环节，而不是只评 UI；
- 不重复 `GAMEPLAY_REVIEW.md` 已覆盖且仍有效的旧结论；
- 用户能在 10 分钟内读懂并做决定。

### 3.2 `wl-visual-game-qa`

**创建文件**：

```text
.claude/skills/wl-visual-game-qa/SKILL.md
.claude/skills/wl-visual-game-qa/references/screenshot-protocol.md
.claude/skills/wl-visual-game-qa/references/visual-assertions.md
.claude/skills/wl-visual-game-qa/references/flake-protocol.md
```

**内容要点**：

- **画布/世界层**：canvas 挂载、尺寸、非黑屏/空白、资源 404、Scene 活动；
- 角色/怪物/掉落/特效在正确世界坐标；动画片段与事件一致；相机边界；
- **HUD/UI 层**：遮挡、对比度、溢出、图标帧、标签、响应式；
- 视口、稳定状态、命名、目录、只提交本切片；
- 抖动分类与 `--repeat`、共享实体、RNG 区分；
- 硬约束：必须覆盖 Phaser 画布，不得只用 DOM 截图；E2E 隔离数据库/端口、
  不固定 sleep、不降阈值、不混入无关 PNG。

**试点任务**：为核心循环补一条**游戏画布**视觉断言，至少覆盖：

1. 角色在预期世界位置可见，移动后位置变化；
2. walk/attack 片段在事件后切换；
3. 命中后出现闪光/伤害数字/受击片段；
4. 怪物死亡后掉落图标出现；
5. 拾取后地面掉落消失/背包提示出现。

同时保留拍卖行作为独立 UI 案例：验证页签、提示、金币刷新等 DOM 行为，但不
用它替代画布验证。

**验收**：

- 断言在旧实现/缺失状态上可失败；
- 证据包含整页截图与画布裁剪截图；
- 全量相关 E2E 通过，未引入 flake；
- 没有覆盖历史切片截图。

## 4. 批次 2：美术方向 + 资源管线（2.5 人日）

### 4.1 `wl-art-direction`

**创建文件**：

```text
.claude/skills/wl-art-direction/SKILL.md
.claude/skills/wl-art-direction/references/style-brief.md
.claude/skills/wl-art-direction/references/palette-and-lighting.md
.claude/skills/wl-art-direction/references/review-checklist.md
docs/ART_DIRECTION.md
```

**内容要点**：

- 2:1 pseudo-isometric、64×32 tile、32×48 角色帧、4 方向现状与八方向目标；
- 风格支柱、调色板角色、轮廓/家族特征、光位、UI 语言；
- 先批准一个英雄资产/style board，再批量生产；
- 硬约束：不改 manifest/schema；八方向先 ADR；不遮挡中心。

**试点任务**：直接为战斗样板定方向，而不是只写抽象风格：

1. 用现有 4 张地图、3 职业/怪物与 HUD 截图，产出一页风格 brief + 3–5 张
   style board（可以是现有截图的标注版，不必新画）。
2. 明确样板目标：1 个正式风格玩家角色、1 种完整动作怪物、1 块地图局部、
   1 套匹配 HUD。
3. 批准一个“英雄资产”母版目标；母版未批准前不批量生产。
4. 四方向/八方向属于表现实验，由文档 06 决定；本 Skill 不单方面改方向数。

**验收**：

- 一个没参与讨论的开发者能按 `ART_DIRECTION.md` 判断“这张图是否符合方向”；
- 样板四类资产（角色/怪物/地图/HUD）都有可执行的方向描述；
- 至少 3 张现有截图按清单评审，结论一致；
- 明确列出需要重做的旧资源（不立即重做）。

### 4.2 `wl-game-asset-pipeline`

**创建文件**：

```text
.claude/skills/wl-game-asset-pipeline/SKILL.md
.claude/skills/wl-game-asset-pipeline/references/manifest-rules.md
.claude/skills/wl-game-asset-pipeline/references/provenance.md
.claude/skills/wl-game-asset-pipeline/references/qa-gates.md
```

**内容要点**：

- 文档 04 §3.3 的 11 步；
- **生成与构建分离**：母版审批、来源/成本记录、确定性切帧/尺寸/锚点/Atlas/
  manifest/校验；
- 程序化占位器只用于灰盒/测试，不得冒充正式资产；
- 不手改 PNG/compiled 地图。

**试点任务**：为战斗样板做一次**资源管线试运行**（不是最终批量生产）：

A. **玩家角色母版 + 基础动作**：1 个职业母版静帧，人工确认后只做 idle/walk
两个片段，验证切帧、锚点、调色板、manifest 与真实浏览器显示。
B. **怪物母版**：1 种怪物母版静帧，验证轮廓、尺寸与掉落/战斗事件映射；
完整五动作放到文档 06 的样板阶段。

物品图标可保留为次级回归案例（验证 256×192 图集与帧映射），但不作为本批次
主试点。

**约束**：

- 不新增玩法/协议/内容 Release；
- 不引入新依赖；
- 生成阶段仅在批准时使用外部模型；构建必须确定性；
- 若试点发现 manifest 需要扩展（如八方向），停止并写 ADR 草案；
- 原始生成物不得直接进 `content/assets/generated/`。

**验收**：

- `pnpm assets:generate` 后 diff 仅预期文件；
- manifest/契约测试通过；
- 真实浏览器中角色/怪物可见且动作正确；
- 来源、prompt、成本、批准人记录完整；
- 另一个开发者可按规格复现构建结果。

## 5. 批次 3：评估与决策（0.5 人日）

### 5.1 触发评估

每个 Skill 准备 10 条“应触发”+ 5 条“近邻不应触发”的真实任务描述，记录：

- 实际加载了哪些 Skill；
- 是否按预期；
- 产物是否可用；
- 需要修订的 description/边界。

通过标准：应触发 ≥ 90%，近邻误触发 ≤ 1。

### 5.2 任务评估

| 任务                         | 通过标准                                     |
| ---------------------------- | -------------------------------------------- |
| 新会话执行核心循环体验评审   | 无需额外解释，覆盖 7 个环节，产出可采纳报告  |
| 新会话为核心循环补画布断言   | 断言覆盖 Phaser 世界场景，证据规范，无 flake |
| 新会话为样板产出美术方向规格 | 角色/怪物/地图/HUD 四类可执行，不越权改契约  |
| 角色/怪物母版资源试点        | 确定性构建、来源可追溯、真实浏览器通过       |
| 四/八方向对比                | 有并排截图、成本表与明确结论（必要时 ADR）   |

### 5.3 决策

- 4 个 Skill 是否保留、合并或修订；
- 战斗样板是否进入文档 06 的正式阶段（go/no-go）；
- 四/八方向结论：保持 4 方向，还是提交 ADR 转 8 方向；
- 是否进入第二批（sprite animation、game feel、phaser runtime）；
- 是否需要 `wl-art-reviewer` / `wl-visual-qa-runner` subagent；
- 是否为样板批准受控 AI 生成预算与 provider（按次批准，不设默认）。

## 6. 时间与人力

| 批次 | 内容                            | 估算       | 主要角色        |
| ---- | ------------------------------- | ---------- | --------------- |
| 0    | 治理、基线、目录                | 0.5 人日   | Architect       |
| 1    | 体验评审 + 视觉 QA（核心循环）  | 1.5 人日   | Architect/QA    |
| 2    | 美术方向 + 资源管线（母版试点） | 2.5 人日   | Client/Art + QA |
| 3    | 评估与决策                      | 0.5 人日   | Architect/QA    |
| 4    | 战斗样板（文档 06）             | 10–15 人日 | Client/Art + QA |

4 个 Skills 约 5 人日；战斗样板另计 10–15 人日，不含模型等待、多轮返工与
真人试玩。

## 7. 验证命令与证据

```bash
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm test:e2e
pnpm assets:generate
pnpm maps:compile        # 仅当资源/地图变化
pnpm verify:invariants   # 仅当涉及资产/经济
```

证据：

- 技能触发评估记录：`docs/skills-research/evals/`；
- 体验评审：`docs/reviews/`；
- 视觉证据：`docs/phase-reports/<phase>/<slice>/`；
- 资源 diff 与 manifest 变化：提交说明 + `git diff --stat`；
- 基线/回归结果：`WORKLOG`。

## 8. 成功指标

第一批结束时：

1. 4 个 Skill 在真实任务中被使用，且产物被采纳；
2. 触发准确率 ≥ 90%，近邻误触发 ≤ 1；
3. 核心循环体验评审至少产生 1 个被采纳的样板任务/债务；
4. 视觉 QA 覆盖 Phaser 画布/世界场景，至少抓住 1 个真实视觉问题；
5. 角色/怪物母版资源试点可确定性复现、来源可追溯、真实浏览器通过；
6. 四/八方向对比有并排截图、成本表与明确结论（必要时 ADR）；
7. 没有新增运行时依赖、没有核心代码/协议/内容改动；
8. 文档地图、PROJECT_STATUS、WORKLOG 同步。

## 9. 回滚

- 删除 `.claude/skills/wl-*` 目录即可回滚能力；`docs/skills-research/` 保留为
  研究记录。
- 若资源试点进入 `content/`，回滚对应 commit；不触碰已发布 Release。
- 战斗样板资源与客户端表现改动放在独立分支/目录；未通过验收时整体回退，
  不影响服务端、内容 Release 与既有地图。
- 若某个 Skill 产生误导，先在 description 加“Not for”，再评估退役；不保留
  半成品。

## 10. 第二批/第三批展望

### 第二批（战斗样板通过后）

- `wl-sprite-animation`：按四/八方向结论定稿，覆盖正式帧与事件映射；
- `wl-game-feel-vfx`：核心动词反馈栈、Phaser 4 官方 particles/cameras/tweens
  预算；
- `wl-phaser4-runtime`：场景边界、性能、v3 API 防护、官方 7 Skills 的受控
  收录与版本核对。

### 第三批（内容/地图管线稳定后）

- `wl-map-level-design`：Tiled → 编译 → E2E 的地图工作流；
- `wl-rpg-content-authoring`：内容 bundle/Release/验证/经济门禁。

### 明确不做

- 不安装 `awesome-gamedev-agent-skills` 全量包；
- 不安装 `Claude-Code-Game-Studios` 模板；
- 不接入 `agent-sprite-forge` 的付费 API 默认链路；
- 不复制 `phaser4-gamedev` 文本（许可证澄清前）；
- 不全量收录 28 个官方 Phaser Skills；
- 不因传统传奇常用八方向就直接改核心契约；
- 不新增超过 2 个 subagents；
- 不为“覆盖更多主题”而扩大 Skill 数量；
- 不把“Skill 创建完成”当成“游戏品质完成”。
