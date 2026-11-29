# Alpha 0.3 S10-B：荣誉商店与防刷

- 日期：2026-11-29
- ADR：`docs/ADR/ADR-059-honour-vendor-and-diminishing-returns.md`
- 前置：ADR-058（S10-A 击杀战绩）、TD-ECO-14/15
- 证据：`docs/phase-reports/alpha-03/honor-shop/`、
  `docs/phase-reports/alpha-03/pvp-record/e2e-honor-*.png`

## 1. 目标

S10-A 交付荣誉后，荣誉没有消耗端，防刷也只有等级差。本轮让荣誉第一次可花，
同时把它变成“不能刷、不能换金币”的货币：

1. 主城荣誉使者出售 5 件荣誉专属物品（药水、胸甲、三职业武器）。
2. 同一杀手对同一受害者的重复击杀在滚动窗口内递减，跨会话持久。
3. 每次击杀与兑换写荣誉流水；余额、流水与物品同事务、幂等。
4. 历史 Release 不受影响，协议版本不变。

## 2. 实际改动

1. **契约**：`ItemContent.honorPrice`；`rules.pvp.diminishing` 与
   `DEFAULT_PVP_DIMINISHING`；`shopCurrencySchema`、商人 `currency`、商品
   `honorPrice`；`inventorySnapshot` / `characterProgress` 可选 `honor`；
   拒绝码 `INSUFFICIENT_HONOR`；资产命令 `honor_purchase`；地图 NPC 角色
   `honor`。
2. **内容**：基线新增荣誉疗伤药（10 荣誉，回复 120 HP）、荣誉守卫胸甲
   （300 荣誉，Lv.10，防御 +20/生命 +110）、三职业荣誉武器（各 500 荣誉，
   Lv.10，带生命/法力偏向）；`rules.pvp.diminishing` 30 分钟 / 3 全额 /
   3 个半额 / 之后 0。所有荣誉物品不可出售、不可交易。
3. **地图**：主城 `(8,12)` 新增「荣誉使者」（`role=honor`），远离出生点与
   杂货商；图标生成器新增 5 个荣誉图标并重编 4 张地图。
4. **持久化**：迁移 `0018` 新建 `pvp_kill_events`（死亡事件唯一、
   `(killer, victim, created_at)` 索引）；迁移 `0019` 为历史正荣誉余额补
   荣誉流水期初行。
5. **领域**：`honorForKill` / `honorForPvpKill` 纯函数，按窗口内历史计数
   返回全额 / 半额 / 0。
6. **应用**：`recordPvpKill` 在锁内查询同目标窗口计数，写事件、荣誉流水与
   计数；`AssetService.buy` 按商品价格分支：荣誉商品校验等级、条件扣减荣誉、
   写流水、发物品，不足返回 `INSUFFICIENT_HONOR`；金币路径保持原行为。
7. **服务端**：目录合并荣誉商人与荣誉商品；购买校验商人角色与商品货币一致；
   荣誉商店不支持出售；击杀后刷新击杀者快照并提示递减/零荣誉。
8. **客户端**：商店按商人货币过滤商品；荣誉商店显示荣誉余额、隐藏出售页签、
   显示“荣誉”价格；等级/余额不足禁用；HUD 商店按钮显示最近商人名字。
9. **测试**：新增领域 6 条、契约 4 条、内容校验 5 条、应用集成 4 条、
   服务端集成 1 条；扩展 PvP E2E 覆盖击杀→回城→荣誉使者→购买药水。

## 3. 验证

- 单元/集成：**808 个测试**通过（新增 18）。
- 浏览器 E2E：全量 **63/63 通过（7.7 分钟，2 worker）**；受影响
  `pvp.spec.ts` 3/3、商店/图标/装备/HUD 7/7 单跑通过。
- `pnpm lint`、`pnpm format:check`、`pnpm typecheck`、`pnpm build` 通过。
- 内容：`2026.11.29.2` 发布并激活（checksum
  `b344a9fe8a2562c16475128d6df30fdb1924f90cc8f258799fdd9b08ebbcb390`，
  added=5 / changed=1，0 issue）；Game Server 日志确认刷新。
- 加载：50 人 × 2 分钟 50/50、接受率 98.7%、178 击杀、0 资产失败；
  tick p50 1.43ms / p95 **3.79ms** / p99 5.91ms / max 8.45ms；资产事务
  p95 54.85ms（`honor-shop/load-50p2a.json`）。
- 资产不变量：9/9 为 0，包括新增的荣誉流水与负荣誉检查
  （`docs/phase-reports/database-invariants.txt`）。
- 8584：真实 Chromium 从出生点走到荣誉使者，面板显示“荣誉 0”、3 件战士
  商品、无出售页签；截图 `honor-shop/dev-8584-honor-vendor.png`。

## 4. 遇到的问题及解决方法

1. **荣誉使者离出生点太近，商店入口指向了错误商人**：首次放在 `(18,12)`，
   距出生点 2 格，导致“商店”按钮在出生点就出现并锁定荣誉使者；依赖
   “按钮出现即靠近杂货商”的 4 条旧 E2E 因此失败。把使者移到 `(8,12)`，
   并让 HUD 按钮显示最近商人名字，而不是固定“杂货商”。
2. **金币流水不变量把荣誉算进钱包**：复用 `currency_ledger` 后，原
   `wallet-ledger-mismatch` 汇总所有币种。SQL 与 shell 断言均改为只统计
   `currency_type='gold'`，并新增荣誉流水一致性与负荣誉检查。
3. **转账后的首个移动意图可能落在旧 Room**：扩展 PvP E2E 回城后，
   第一次 `moveToTile` 偶尔没有生效。改为在权威行到达前重复提交同一走位，
   不降低任何断言。

## 5. 尚未解决

- 荣誉价格、每次 10 点与递减窗口未用真人试玩校准（TD-ECO-14 剩余）。
- 没有账号级防刷、异常击杀告警、赛季/首杀与榜单历史（TD-ECO-15 剩余、
  TD-ECO-09 剩余）。
- 荣誉商店固定 5 件商品，无库存/轮换/等级分段；荣誉只显示在商店与击杀提示，
  状态板无常驻字段。
- 远端 CI、5 人试玩与 30 天留存仍是 Alpha 0.3 的硬门禁。

## 6. 下一步

1. 8584 用双浏览器试玩：击杀→回城兑换→再买药，观察荣誉递减与价格手感。
2. 用试玩数据校准 `honorPerKill`、递减窗口与 5 件商品价格。
3. 在“荣誉商店扩展（更多商品/赛季）”与“自动战斗/强化经济校准、行会/交易
   迭代、首杀与赛季榜”之间按反馈选择。
