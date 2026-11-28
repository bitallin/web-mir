# Alpha 0.3 S8-B：自动战斗技能循环

- 日期：2026-11-28
- ADR：`docs/ADR/ADR-055-server-owned-auto-combat-skill-rotation.md`
- 内容 Release：`2026.11.28.4`（checksum `96e5d1dc…`，新增 `rules.autoCombat`）
- 证据目录：`docs/phase-reports/alpha-03/auto-combat/`
- 数据库迁移：无
- 协议版本：不变（`combat.profile.autoCombat` 为可选加法字段）

## 1. 目标

让三个职业在主要游玩方式（自动攻击 / 一键任务）中真正不同：服务端自动循环
按内容阈值施放治疗、护盾、DoT 与伤害技能，而不是所有职业都只会普通攻击。
同时补上技能未命中事件的线缆缺陷（见 §6）。

## 2. 实际改动

1. **契约**
   - `rules.autoCombat`：`healBelowPermille`、`shieldBelowPermille`、
     `mpReservePermille`，整体可选；旧 Release 不受影响。
   - `combat.profile.autoCombat?: boolean`，只用于客户端显示「自动施法」。
   - `miss` 战斗事件增加可选 `skillId`（领域早已产出，strict 线缆此前拒绝）。
2. **内容**：基线 `rules.autoCombat = { 600, 800, 100 }`；内容校验沿用规则
   schema 边界，新增基线规则断言。
3. **领域**
   - 新增 `selectAutoCombatAction` 纯函数：治疗 → 护盾 → DoT → 直接伤害 →
     普攻；只考虑本职业、已解锁、冷却完毕、法力足够且在射程内的技能；
     攻击技能施放后保留 `mpReservePermille` 法力。
   - `CombatWorld.autoAttackStep`：在选择结果上复用 `castSkill` / `basicAttack`；
     施法被拒绝时回退普攻。
4. **服务端**：`updateAutoAttacks` 改调 `autoAttackStep`；施法与普攻共用同一
   攻击节拍、事件广播、指标与目标状态通知；`combat.profile` 下发 `autoCombat`。
5. **客户端**：技能坞标题栏显示「自动施法」标记；技能冷却、施法动画与战斗
   日志继续由既有战斗事件驱动；技能未命中日志显示技能名。
6. **测试夹具**：`basicAttack` 调试钩子用于只测普通攻击动画的用例，避免自动
   施法改变该用例的语义。
7. **文档**：ADR-055、本报告、状态、日志、债务、路线图、执行计划与经验同步。

## 3. 设计要点

- **权威不变**：客户端仍只锁定目标；选技能、射程、冷却、法力、DoT 与伤害
  全部在 `CombatWorld` 内。Room 只负责节拍与广播。
- **内容可调**：治疗/护盾/法力阈值走 `rules.autoCombat`；新 Release 不需要
  改代码即可调整。没有该规则的 Release 保持普通攻击。
- **确定性**：选择函数不消耗 RNG；只有真正施法时由既有攻击结算消耗 RNG。
- **一次动作一个节拍**：施法与普攻共用 `attackIntervalMs`，避免技能额外提高
  动作频率。
- **不新增消息类型**：复用 `attack`/`hit`/`miss`/`heal`/`shield`，客户端既有
  动画、冷却条与日志自动生效。

## 4. 验证

| 项目            | 结果                                                                                 |
| --------------- | ------------------------------------------------------------------------------------ |
| 格式/lint/类型  | `pnpm verify` 通过                                                                   |
| 单元/集成       | 100 文件、**754 测试**通过（新增 18）                                                |
| 浏览器 E2E      | **60/60 通过（6.9 分钟，2 worker）**；新增 2 条                                      |
| 内容            | `2026.11.28.4` 发布并激活；Game Server 22:02:14 确认刷新                             |
| 容量（50×2min） | 50/50、接受率 98.8%、196 击杀、0 资产失败；tick p50 1.47ms / p95 3.83ms / p99 4.83ms |
| 资产不变量      | 7/7 为 0                                                                             |
| 8584 真实浏览器 | 新法师自动攻击史莱姆：显示「自动施法」，战斗日志出现火球术，目标 50→34               |

新增测试：

- 领域选择 11 条：无规则保持普攻、最新伤害技能、法力保留、射程、冷却、
  治疗阈值、DoT 刷新抑制、护盾一次、最新治疗。
- `CombatWorld.autoAttackStep` 4 条：法师施法、战士技能后普攻与法力、
  道士自救、旧 Release 无规则。
- 技能未命中 1 条：强制 RNG 未命中，事件携带 `skillId`。
- 契约 1 条：带 `skillId` 的 `miss` 可解析；profile 的 `autoCombat` 字段。
- 内容 1 条：基线 `rules.autoCombat` 数值。
- E2E 2 条：法师自动火球、道士自动施毒与持续伤害。

## 5. 容量与资产

`docs/phase-reports/alpha-03/auto-combat/load-50p2a.json`：

- 50/50 加入，接受 13,629 / 拒绝 160（`COOLDOWN` 92、`TARGET_DEAD` 68），
  接受率 98.8%。
- tick p50 1.47ms / p95 3.83ms / p99 4.83ms / max 5.61ms；资产事务 p95
  43.72ms；196 击杀；0 资产失败。
- 对比 S8-A 基线（p95 4.17ms）无退化。

资产不变量 7/7 为 0（`auto-combat/database-invariants.txt`）。

## 6. 事故与修复：技能未命中的线缆崩溃

全量 E2E 首次运行在第 46 个用例后 Game Server 退出，vite 代理出现
`ECONNREFUSED 127.0.0.1:2587`；日志显示：

```text
ZodError: Unrecognized key: "skillId"
  at WorldMapRoom.toWireEvents (worldMapRoom.ts:2961)
  at WorldMapRoom.updateAutoAttacks
```

- **根因**：`resolveAttack` / `resolvePlayerAttack` 在技能未命中时产出带
  `skillId` 的 `miss` 事件，但 `missEventSchema` 是 strict 且没有该字段。
  手动技能很少未命中，自动循环把这条路径放大后触发；这同时是既有手动技能
  的潜在崩溃。
- **修复**：`miss` 增加可选 `skillId`；客户端日志显示技能名；契约测试覆盖；
  领域测试用固定 RNG 强制未命中并断言事件携带技能。
- **验证**：修复后失败子集 16/16、全量 E2E 60/60 通过。

## 7. 未完成与风险

- 阈值（治疗 60%、护盾 80%、法力保留 10%）需要真人试玩校准（TD-ECO-12）。
- 没有玩家级自动技能开关、技能禁用或按 Boss 保留法力的策略（TD-CLI-27）。
- 自动战斗只使用普攻与技能，不自动使用药水（TD-CLI-19 剩余部分）。
- 未跑远端 CI（本环境无 gh）；Node 仍为 v24.22.2，项目声明的 26.13.1
  安装不完整。
- 5 人试玩与 30 天留存仍是 Alpha 0.3 门禁，需要真人数据。

## 8. 证据

- `docs/phase-reports/alpha-03/auto-combat/e2e-mage-fireball.png`
  （E2E：法师自动火球与技能冷却）
- `docs/phase-reports/alpha-03/auto-combat/e2e-taoist-poison.png`
  （E2E：道士自动施毒与持续伤害）
- `docs/phase-reports/alpha-03/auto-combat/dev-8584-fireball.png`
  （8584 真实浏览器：自动施法标记与火球命中）
- `docs/phase-reports/alpha-03/auto-combat/load-50p2a.json`
- `docs/phase-reports/alpha-03/auto-combat/database-invariants.txt`
