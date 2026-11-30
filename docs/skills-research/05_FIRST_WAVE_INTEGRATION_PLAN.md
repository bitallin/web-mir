# 第一批 Skills 集成计划

> 范围：只落地 4 个项目级 Skills，验证“方向 → 资源 → 视觉验证 → 体验反馈”
> 闭环。
> 约束：不修改核心代码、协议、schema、migration、内容 Release；不安装第三方
> Skill；不新增运行时依赖；不默认联网。
> 预计：约 5 人日（含验证与文档），可分 3 个可独立验收的小批次。

## 1. 为什么是这 4 个

| Skill                       | 选择理由                                                 | 依赖               |
| --------------------------- | -------------------------------------------------------- | ------------------ |
| `wl-game-experience-review` | 当前最大缺口：功能多、体验结论分散；不依赖代码，最低风险 | 现有文档/试玩证据  |
| `wl-visual-game-qa`         | 所有视觉/资源/体验改动的验收底座；复用现有 Playwright    | 现有 E2E 配置      |
| `wl-art-direction`          | 正式美术（TD-CLI-13）的前置；先定方向再产资源            | 产品愿景、现有截图 |
| `wl-game-asset-pipeline`    | 把方向变成可交付资源；直接服务“AI 美术到正式资源”        | art-direction      |

不先做 `wl-sprite-animation` / `wl-game-feel-vfx` / `wl-phaser4-runtime`：
它们需要方向与视觉验收先稳定；否则会反复改参数。

不先做 `wl-map-level-design` / `wl-rpg-content-authoring`：它们触碰内容
Release 与契约，风险高于第一批目标。

## 2. 批次 0：治理与基线（0.5 人日）

### 2.1 决策

1. **命名空间**：统一 `wl-` 前缀，目录 `.claude/skills/wl-*`。
2. **第三方策略**：第一批零第三方运行时代码；只参考文档 01 记录的方法。
3. **许可证策略**：无 LICENSE 的项目不复制文本；Apache/MIT 若保留片段，
   在 `THIRD_PARTY_NOTICES.md` 记录来源提交与修改。
4. **网络/模型策略**：Skills 默认离线；资源生成默认走项目程序化生成器；
   AI 生成需单独批准并记录 provider/model/成本。
5. **证据策略**：截图只写本切片目录；不覆盖历史切片；评审报告统一放
   `docs/reviews/`。

### 2.2 基线快照

记录当前基线，便于验证技能没有引入回归：

```bash
git rev-parse HEAD
pnpm verify
pnpm test:e2e          # 或按当前切片跑相关 spec
pnpm verify:invariants
```

记录：测试数、E2E 通过数、内容 Release、Asset Manifest 版本、迁移版本。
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

**试点任务**：在 8584 对“拍卖行竞价”做一次真实评审，不修改任何代码。

**产物**：`docs/reviews/2026-12-01-auction-bidding.md`（日期以实际为准）。

**验收**：

- 至少 1 条结论转化为明确的下一步（切片或债务）；
- 每条结论有可复现证据；
- 不重复 `GAMEPLAY_REVIEW.md` 已覆盖的旧结论；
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

- 视口、稳定状态、命名、目录、只提交本切片；
- 遮挡/对比度/溢出/图标帧/动画/标签/响应式检查表；
- 抖动分类与 `--repeat`、共享实体、RNG 区分；
- 硬约束：E2E 隔离数据库/端口、不固定 sleep、不降阈值、不混入无关 PNG。

**试点任务**：为拍卖行竞价界面补一条视觉断言（例如“我的竞价”页签、
领先/退回提示、金币刷新），并在 E2E 中运行。

**验收**：

- 断言在旧实现/缺失状态上可失败；
- 证据截图命名规范、路径正确；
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

**试点任务**：用现有 4 张地图与 3 职业/怪物截图，产出一页风格 brief + 3–5 张
style board（可以是现有截图的标注版，不必新画），并批准一个“英雄资产”目标。

**验收**：

- 一个没参与讨论的开发者能按 `ART_DIRECTION.md` 判断“这张图是否符合方向”；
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

- 文档 04 §3.3 的 10 步；
- manifest/契约/生成器/确定性/来源/QA；
- 外部素材与 AI 生成的审批与记录；
- 不手改 PNG/compiled 地图。

**试点任务（二选一，优先 A）**：

A. **物品图标**：按现有 `generateItemIcons.ts` 流程，新增或调整 1–2 个基线
物品图标，保持 256×192 图集与帧映射；跑 `pnpm assets:generate` 与相关 E2E。
B. **角色占位图**：调整一个职业的占位调色板/轮廓，验证 manifest 帧索引与
`classes.spec.ts`。

**约束**：

- 不新增玩法/协议/内容 Release；
- 不引入新依赖；
- 产物必须确定性；
- 若试点发现 manifest 需要扩展，停止并写 ADR 草案。

**验收**：

- `pnpm assets:generate` 后 diff 仅预期文件；
- manifest/契约测试通过；
- 真实浏览器截图正确；
- 来源与修改记录完整；
- 另一个开发者可按规格复现。

## 5. 批次 3：评估与决策（0.5 人日）

### 5.1 触发评估

每个 Skill 准备 10 条“应触发”+ 5 条“近邻不应触发”的真实任务描述，记录：

- 实际加载了哪些 Skill；
- 是否按预期；
- 产物是否可用；
- 需要修订的 description/边界。

通过标准：应触发 ≥ 90%，近邻误触发 ≤ 1。

### 5.2 任务评估

| 任务                     | 通过标准                       |
| ------------------------ | ------------------------------ |
| 新会话执行拍卖体验评审   | 无需额外解释，产出可采纳报告   |
| 新会话为某切片补视觉断言 | 断言有效、证据规范、无 flake   |
| 新会话按方向产出资源规格 | 规格可执行，不越权改契约       |
| 资源试点                 | 确定性、可追溯、真实浏览器通过 |

### 5.3 决策

- 4 个 Skill 是否保留、合并或修订；
- 是否进入第二批（sprite animation、game feel、phaser runtime）；
- 是否需要 `wl-art-reviewer` / `wl-visual-qa-runner` subagent；
- 是否允许受控 AI 生成试点（默认否）。

## 6. 时间与人力

| 批次 | 内容                | 估算     | 主要角色        |
| ---- | ------------------- | -------- | --------------- |
| 0    | 治理、基线、目录    | 0.5 人日 | Architect       |
| 1    | 体验评审 + 视觉 QA  | 1.5 人日 | Architect/QA    |
| 2    | 美术方向 + 资源管线 | 2.5 人日 | Client/Art + QA |
| 3    | 评估与决策          | 0.5 人日 | Architect/QA    |

总计约 5 人日；不含正式美术生产与真人试玩。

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
3. 体验评审至少产生 1 个被采纳的切片/债务；
4. 视觉 QA 至少抓住 1 个真实视觉问题，或明确证明 3 项验收标准；
5. 资源试点可确定性复现、来源可追溯、无真实浏览器回归；
6. 没有新增运行时依赖、没有联网/模型调用、没有核心代码改动；
7. 文档地图、PROJECT_STATUS、WORKLOG 同步。

## 9. 回滚

- 删除 `.claude/skills/wl-*` 目录即可回滚能力；`docs/skills-research/` 保留为
  研究记录。
- 若资源试点进入 `content/`，回滚对应 commit；不触碰已发布 Release。
- 若某个 Skill 产生误导，先在 description 加“Not for”，再评估退役；不保留
  半成品。

## 10. 第二批/第三批展望

### 第二批（方向与资源稳定后）

- `wl-sprite-animation`：4 方向稳定化 → 八方向 ADR → 正式帧；
- `wl-game-feel-vfx`：核心动词反馈栈、Phaser 4 Filters/粒子预算；
- `wl-phaser4-runtime`：场景边界、性能、v3 API 防护。

### 第三批（内容/地图管线稳定后）

- `wl-map-level-design`：Tiled → 编译 → E2E 的地图工作流；
- `wl-rpg-content-authoring`：内容 bundle/Release/验证/经济门禁。

### 明确不做

- 不安装 `awesome-gamedev-agent-skills` 全量包；
- 不安装 `Claude-Code-Game-Studios` 模板；
- 不接入 `agent-sprite-forge` 的付费 API 默认链路；
- 不复制 `phaser4-gamedev` 文本（许可证澄清前）；
- 不新增超过 2 个 subagents；
- 不为“覆盖更多主题”而扩大 Skill 数量。
