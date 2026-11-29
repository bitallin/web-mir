# Alpha 0.3 S11-A：队伍助攻计入击杀任务

- 日期：2026-11-29
- 版本：Alpha 0.3
- ADR：`docs/ADR/ADR-060-party-kill-quest-credit.md`（修订 ADR-035 §4.4）
- 证据目录：`docs/phase-reports/alpha-03/party-quest-credit/`

## 1. 目标

组队已经共享击杀经验、掉落归属窗口、队伍聊天与最近同玩，但任务进度仍只记在
怪物归属者身上。结果是：两名玩家组队做同一个「清理史莱姆」，只有归属者的
计数前进，另一名全程参与的队员进度为 0——组队反而降低任务效率。本轮让助攻
事务在分享经验的同时，推进**队友自己**的活动击杀任务，并让更新通过真实
WebSocket 到达其客户端。

## 2. 实际改动

1. **应用层**：`PartyKillRewardOutcome` 增加 `questUpdates`；
   `AssetService.grantPartyKillExperience` 在锁定成员角色行、写入
   `party_kill:<击杀引用>:<角色 id>` 幂等命令之后，调用既有的
   `advanceQuestsOnKill`。经验、任务进度与幂等行同事务提交/回滚。
2. **服务端**：`WorldMapRoom.applyPartyReward` 把 `questUpdates` 写入该成员的
   会话任务记录并下发 `quest.update`；助攻升级时重发任务快照，使新解锁任务
   立即可见。任务完成时复用既有系统提示。
3. **资格**：沿用 `schedulePartyAssists` 的服务端筛选——同队、存活、在线、
   与怪物距离不超过 `assistRangeTiles`。`assistSharePermille = 0` 时既不排
   经验分享，也不排任务助攻，历史 Release 行为不变。
4. **契约注释**：更新 `partyRuleSchema` 与助攻方法的说明，明确金币/掉落仍只
   归击杀者，任务进度改为各自的击杀目标。
5. **测试**：应用集成测试覆盖“推进一次 / 重试不再推进 / 不同怪物不推进”；
   服务端集成测试在三人队伍中验证范围内成员收到 `quest.update` 且数据库
   进度为 1，范围外成员仍为 0。
6. **文档**：ADR-060、ADR-035 §9 修订、ADR 索引、执行计划、状态、日志、
   演进记录与经验条目同步。

## 3. 命令与结果

```bash
pnpm typecheck
pnpm lint
pnpm build
pnpm test
pnpm test:e2e
LOAD_PLAYERS=50 LOAD_ATTACKERS=10 LOAD_DURATION_MS=120000 \
  LOAD_OUTPUT=docs/phase-reports/alpha-03/party-quest-credit/load-50p2a.json \
  pnpm load:scenario
pnpm verify:invariants docs/phase-reports/alpha-03/party-quest-credit/database-invariants.txt
```

- 单元/集成：103 个文件、**809 个测试**通过（新增 1）。
- 浏览器 E2E：全量 **63/63 通过（7.8 分钟，2 worker）**。
- 格式、lint、类型检查与构建通过（本容器 Node v24.22.2）。
- 容量：50 人 × 2 分钟 50/50、接受率 98.7%、208 击杀、0 资产失败；tick
  p50 1.54ms / p95 **3.57ms** / p99 4.23ms / max 4.79ms；资产事务 p95
  45.87ms（`party-quest-credit/load-50p2a.json`）。
- 资产不变量：9/9 为 0（`party-quest-credit/database-invariants.txt`）。
- 开发栈：84–87 于 12:49 重启到本切片代码；内容 `2026.11.29.2` 刷新无错误。
- 无数据库迁移、无内容发布、协议版本不变。

## 4. 真实浏览器验证

在 8584 用两个独立 Browser Context：

1. 两名战士在主城守卫旁接取「清理史莱姆」（0/3），组成 2 人队伍；
2. 一同走到野外 `wilds_slime_9` 旁，由队长发起自动攻击并击杀；
3. 两名玩家的任务追踪器都从 0/3 变为 1/3；双方 `questState()` 均为
   `status=active`、`progress=1`，队伍名单保持 2 人。

证据：`party-quest-credit/dev-8584-party-quest-alice.png`（归属者）与
`dev-8584-party-quest-bob.png`（助攻者）。

## 5. 未完成 / 风险

- 收集任务仍以各自背包为准，不随队友击杀共享；掉落分配规则不在本切片。
- 任务进度与经验一样没有逐笔流水（TD-DATA-11）。
- 助攻资格依赖 12 格范围与存活状态；范围外的队友仍不会获得任务进度，
  这是与经验分享一致的有意行为。
- 远端 CI、5 人试玩与 30 天留存仍是 Alpha 0.3 的硬门禁。

## 6. 下一步

1. 双浏览器试玩时观察“组队做任务”的实际节奏，确认助攻范围（12 格）在
   追赶、远程职业与过图场景下是否合适；需要时只改内容规则。
2. 继续按试玩反馈在荣誉数值校准、强化/铁匠体验、行会/交易迭代与排行榜
   深化（首杀/赛季）之间选择下一片。
3. 维持全量测试与隔离 E2E 门禁；本切片无数据库与内容变更，无需迁移演练。
