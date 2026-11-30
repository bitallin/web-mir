# Web Legend GameDev Skills 研究与集成方案

> 调研日期：2026-11-30
> 范围：8 个开源 GameDev / Agent Skills 项目的源码级评估，以及 Web Legend 项目级
> Skills 体系设计。
> 状态：**研究与设计完成，未修改任何核心代码、协议、内容或架构。**

## 文档索引

| 文档                                                                                   | 内容                                         |
| -------------------------------------------------------------------------------------- | -------------------------------------------- |
| [01_OPEN_SOURCE_GAMEDEV_SKILLS_REVIEW.md](01_OPEN_SOURCE_GAMEDEV_SKILLS_REVIEW.md)     | 8 个项目的源码级评估、评分与采纳结论         |
| [02_WEB_LEGEND_SKILLS_SYSTEM.md](02_WEB_LEGEND_SKILLS_SYSTEM.md)                       | Skills 体系设计、分层、契约、治理与评估方法  |
| [03_THIRD_PARTY_COMPATIBILITY_AND_RISKS.md](03_THIRD_PARTY_COMPATIBILITY_AND_RISKS.md) | 许可证、脚本、网络、依赖、结构冲突与风险清单 |
| [04_PROJECT_SKILLS_CATALOG.md](04_PROJECT_SKILLS_CATALOG.md)                           | 9 个候选 Skills 的目录、职责与验收标准       |
| [05_FIRST_WAVE_INTEGRATION_PLAN.md](05_FIRST_WAVE_INTEGRATION_PLAN.md)                 | 第一批集成计划、任务拆分、验证与回滚         |

## 结论摘要

1. **值得直接照搬安装的项目为 0 个。** 8 个项目里没有一个是“为服务端权威、
   内容发布、Tiled 编译管线和 Colyseus 实时架构设计的 MMORPG”准备的；直接安装
   都会在不同层面与 `AGENTS.md`、现有内容模型或工程结构冲突。
2. **真正高价值的是方法论与检查表，而不是提示词数量。** 最值得吸收的是：
   - `gamedev-skills/awesome-gamedev-agent-skills` 的引擎探测、边界声明、
     game feel / level design / asset 生产纪律；
   - `Xyloforge/claude-game-skills` 的 game detail bar 与离线资源处理脚本；
   - `Lagunaswift/GameDevelopmentAudit` 的多镜头体验审计；
   - `Yakoub-ai/phaser4-gamedev` 的 Phaser 4.2.1 渲染知识与 playtest 思路；
   - `fabriciof807/pixel-art-skills` 的八方向、统一光照与逐帧评审方法。
3. **不建议采用**：`Donchitos/Claude-Code-Game-Studios` 整套工作室框架
   （49 agents + 78 skills + hooks + 项目模板）、`0x0funky/agent-sprite-forge`
   的默认生成链路（付费模型 API、112MB 仓库、非确定性输出）作为主生产线。
4. **Web Legend 应建立 9 个项目级 Skills**，统一放在 `.claude/skills/` 并纳入
   Git；它们只做“专业流程与验收”，不替代 `AGENTS.md`，不拥有架构决策权，不
   默认联网、不调用模型、不改核心代码。
5. **第一批只落地 4 个**：体验评审、视觉 QA、美术方向、资源管线。这 4 个形成
   “方向 → 资源 → 验证 → 体验反馈”的闭环，风险最低、复用面最大。其余 5 个在
   第一批验证后按顺序进入。

## 与现有项目的关系

- `AGENTS.md` 仍是唯一强制规则来源；Skills 是执行手册，不是第二套宪法。
- `docs/PROJECT_STATUS.md` 仍是新会话唯一权威入口；Skills 不复制状态。
- 服务端权威、tick/IO 分离、内容发布、资产事务、协议边界全部保持不变。
- 本次交付只新增 `docs/skills-research/` 文档，不新增 `.claude/skills/` 实现，
  不修改 `apps/`、`packages/`、`content/` 或任何 migration。
