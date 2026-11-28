# Alpha 0.3 S6-B 切片报告：副本日常化（每日次数与通关奖励）

> 日期：2026-11-28
> ADR：`docs/ADR/ADR-052-dungeon-daily-entries-and-clear-rewards.md`
> 内容 Release：`2026.11.28.2`

## 1. 目标

S6-A 的副本可以无限开启，也没有通关奖励：稀有掉落可以被反复刷取，队伍打完
首领后也没有“这一趟完成了”的收尾。本切片把副本变成每日循环：

- 每个角色每天最多进入 3 次，次数按区服日重置并持久化；
- 全队原子扣次，任何成员没有次数时整队不进入；
- 首领死亡时，仍留在实例内的每名成员获得一次通关奖励（500 经验 / 120 金币）；
- 副本面板显示「今日剩余 N 次」，剩余为 0 时禁用进入；
- 次数与奖励全部由服务端裁定，客户端不能提交次数或金额。

## 2. 实际改动

1. **契约**：`rules.dungeon = { dailyEntriesPerCharacter, clearReward }` 可选；
   新增 `dungeon.status` 命令与 `dungeon.snapshot` 消息（`dailyLimit` 为 0 表示
   无限制）、`DUNGEON_DAILY_LIMIT` 拒绝码与 `dungeon_clear_reward` 资产种类。
2. **内容校验**：配置日限但缺少 `rules.dailyReset` 是错误；通关奖励为 0 是
   警告。基线规则为每角色每天 3 次、通关 500 经验 + 120 金币。
3. **持久化**：迁移 `0014` 新建 `character_dungeon_entries`，唯一键
   `(character_id, dungeon_map_id, period_key)`，`used` 非负检查。
4. **应用**：
   - `DungeonRunService.status/consume`：按 `rules.dailyReset` 计算周期键；
     事务内按角色 UUID 排序，先插入 0 行再用 `used < limit` 条件自增，任一
     成员无剩余即抛错回滚；旧周期行保留为历史。
   - `AssetService.grantDungeonClearReward`：锁角色行、写
     `asset_commands(kind=dungeon_clear_reward)`，经验、钱包与
     `currency_ledger(reason=dungeon_clear)` 同事务；键为
     `dungeon-clear:<instanceId>:<characterId>`，重复调用返回 `null`。
5. **服务端**：入场在同步校验通过后先创建私有实例，再为全员扣次；失败释放
   实例注册并返回 `DUNGEON_DAILY_LIMIT`，不转移任何人。首领死亡时只触发一次
   通关奖励，对仍在实例内的会话逐个入队，失败重试三次。
6. **客户端**：打开试炼使者面板时请求 `dungeon.status`，显示「今日剩余 N 次 ·
   每天 N 次」；剩余为 0 时禁用进入并提示；通关奖励以系统提示与经验/金币
   刷新呈现；过图清理状态快照。
7. **测试**：新增契约、内容校验、`DungeonRunService` 真实 PostgreSQL 测试、
   真实 Room + PostgreSQL 的扣次/拒绝/通关奖励测试，并扩展副本 E2E 的剩余
   次数断言。
8. **文档**：ADR-052、本报告、状态/日志/债务/经验同步；关闭 TD-ECO-07 的
   无限刷取部分，新增 TD-DATA-13 与 TD-ECO-08。

## 3. 验收证据

| 项目        | 结果                                                                                                                                                              |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 格式/lint   | `pnpm format:check`、`pnpm lint` 通过                                                                                                                             |
| 类型        | `pnpm typecheck` 全仓库通过                                                                                                                                       |
| 单元/集成   | **711 个测试、97 个文件全部通过**（新增 13 个）                                                                                                                   |
| 浏览器 E2E  | 副本用例 1/1 通过（含剩余 3→2 断言）；全量 **55/55 通过（6.6 分钟，2 worker）**                                                                                   |
| 构建        | `pnpm build` 通过                                                                                                                                                 |
| 容量 sanity | 50 人 × 2 分钟：50/50、接受率 98.8%、200 击杀、0 资产失败；tick p50 1.59ms / p95 **3.95ms** / p99 4.71ms、资产事务 p95 39.91ms（`dungeon-daily/load-50p2a.json`） |
| 资产不变量  | 7/7 为 0（`dungeon-daily/database-invariants.txt`）                                                                                                               |
| 内容        | `2026.11.28.2` 发布并激活（checksum `824de8fc…`，新增 1）；Game Server 日志确认刷新                                                                               |
| 开发栈      | 84–87 已重启到本切片代码；内容已激活；8584 真实 Chromium 验证面板剩余次数                                                                                         |

截图：

- `docs/phase-reports/alpha-03/dungeon/dev-e2e-dungeon-panel.png`（面板含
  「今日剩余 3 次」）
- `docs/phase-reports/alpha-03/dungeon/dev-e2e-dungeon-returned.png`（返回后
  再开面板显示「今日剩余 2 次」）
- `docs/phase-reports/alpha-03/dungeon-daily/dev-8584-dungeon-daily.png`（8584
  真实 Chromium：主城试炼使者面板显示「今日剩余 3 次」）

## 4. 关键设计复查

**正确的地方**

1. **次数是角色的每日预算，不是队伍的**：按队伍计数会鼓励轮换队长；按角色
   计数与日常任务共享同一区服日边界。
2. **先建实例再扣次**：实例创建失败不会白扣次数；扣次失败释放注册表，实例
   房间因无人进入在 30 秒后自毁。
3. **额度用条件更新而不是先查后写**：`used < limit` 的单条 UPDATE 在并发下
   不会超发；整队在同一个事务里处理，任何成员失败全部回滚。
4. **通关奖励按实例 id 幂等**：重复的首领死亡事件、重试与断线重连都不会重复
   发奖；奖励与金币仍走既有资产命令、钱包与账本。
5. **客户端只展示**：次数由服务端在入场时重新判定，`dungeon.status` 只返回
   调用者自己的预算，不泄露队友或其他玩家的信息。

**不够好的地方 / 债务**

1. 计数历史行没有清理策略（TD-DATA-13），与日常历史同类。
2. `rules.dungeon` 是全局规则，多个副本需要不同日限/奖励时要扩展为按地图覆盖
   （TD-ECO-08）。
3. 中途加入实例的成员也能拿到通关奖励；掉线未归队者不补发。
4. 门票、每周上限与断线回填仍未实现（TD-SRV-20 保留）。
5. 副本首领与怪物仍是占位美术（TD-CLI-13）。

## 5. 遇到的问题与处理

1. **首领在 AOI 外不可见**：集成测试最初直接等待 Boss 出现在状态里，但出生点
   与首领相距 16 格，AOI 不会显示它。改为先发送 `move.to` 走近，再锁定并
   自动攻击——这与真实玩家“看见目标才能点击”的规则一致。
2. **通关奖励 Room 测试太慢**：真实首领 6,000 HP 需要几十秒。测试通过既有的
   `contentStore` 接缝注入低血量首领，把接线验证压到几秒；事务正确性由应用层
   的真实 PostgreSQL 测试覆盖。
3. **构建发现测试参数未使用**：`formParty` 的 `actorA` 只用于构造邀请，构建的
   `tsc` 拦截后移除，避免测试文件在 build 中留下类型错误。

## 6. 未验证 / 下一步

- 真人三人长时间试玩与次数用完后的真实等待体验；
- 真实经济数据下的每日 3 次是否合适（TD-ECO-07 已关闭，但数值仍需观察）；
- 副本断线回填、门票与每周上限（TD-SRV-20）；
- 正式美术（TD-CLI-13）与远端 CI。
