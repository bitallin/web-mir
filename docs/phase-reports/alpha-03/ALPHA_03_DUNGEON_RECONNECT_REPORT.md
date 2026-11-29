# Alpha 0.3 S9-A：副本断线回填

- 日期：2026-11-29
- ADR：`docs/ADR/ADR-057-dungeon-seats-and-reconnect-routing.md`
- 证据目录：`docs/phase-reports/alpha-03/dungeon-reconnect/`
- 数据库迁移：无
- 内容 Release：无（沿用 `2026.11.28.5`）
- 协议版本：不变（复用 ADR-051 的 `session.transfer.roomId`）

## 1. 目标

Alpha 0.3 的验收项“3 人组队可完成副本……断线可重连回副本”一直没有真正
成立：Colyseus 的 15 秒重连宽限只能恢复同一个传输会话；浏览器崩溃、刷新
丢失 `sessionStorage` 令牌或切网超过 15 秒后，成员会被当作最终离开，回到
入口并离开队伍，无法回到仍在进行的实例。

本轮交付“座位（seat）+ 登录回填”：掉线超过宽限的成员在实例中保留最多
120 秒的席位，队伍名单仍能看到他“断线”；重新登录进入世界时，服务端按座位
把他送回原实例的掉线位置，不重新扣每日次数。

## 2. 实际改动

1. **实例注册表（`apps/game-server/src/world/dungeonService.ts`）**
   - 新增 `DungeonSeat`（实例、room、队伍、地图、显示名、格/单位坐标、朝向、
     HP/MP、过期时刻）与 `characterId -> seat` 表。
   - `reserveSeat` / `seatForCharacter` / `seatForRoom` / `seatsOf`（支持
     `includeExpired`）/ `releaseSeat`；同一角色新座位替换旧座位。
   - 座位 TTL 常量 `DUNGEON_SEAT_TTL_MS = 120_000`；测试可用
     `world.dungeonSeatTtlMs` 缩短。`release(roomId)` 同时清理该实例的座位。
2. **离开路径（`worldMapRoom.removeSession`）**
   - 仅在**重连宽限到期**的非自愿离开时创建座位（`onLeave` 的 catch 传入
     `reserveDungeonSeat: true`）；主动离开、管理员断开、过图与实例销毁不创建。
   - 座位在模拟实体拆除前写入，保存最后一份权威位置、朝向与 HP/MP。
   - 有座位的成员不再执行 `parties.leave`：保留队伍身份，在线目录改为
     `connected=false`，队伍名单显示“断线”，并通知队友“正在为其保留副本位置”。
3. **回填路由（固定世界 Room 的 `onJoin`）**
   - 注册完成后查询座位；仅当实例仍在本进程注册、角色仍在座位所属队伍时，
     延迟 50ms 发送 `session.transfer { mapId, roomId }`，客户端按既有逻辑
     `joinById`；条件不满足则释放座位并正常登录。
   - 复用 `transferIntoInstance`：释放租约、标记转移、发送转移；不经过
     `dungeon.enter`，不检查入口 NPC，不扣每日次数。
4. **回到实例（副本 Room 的 `onJoin`）**
   - 查到本实例座位且 HP > 0：按座位坐标/朝向出生，HP/MP 取座位值并按装备后
     上限收敛；HP ≤ 0 时走既有死亡复活规则。
   - 加入成功后消费座位，向本人发送“已回到副本”，向实例广播“重新回到了副本”。
   - `onAuth` 的队伍与入口地图校验保持不变，座位不绕过任何准入判断。
5. **座位清理与实例生命周期**
   - 实例 Room 每秒的 `sweepDungeonParty` 同步清理座位：队伍变化直接释放；
     过期座位在成员离线时执行 `parties.leave` 并广播“未能在时限内返回副本”，
     成员已在线（例如回填失败留在入口）则只释放座位、保留队伍。
   - 空实例在仍有座位时不销毁，销毁定时器按最后一张座位过期 + 一次扫描安排；
     座位清空后回到 2 秒空置销毁。实例销毁时清理未被认领的座位与队伍。
6. **测试**
   - `dungeonService.test.ts` 新增 4 条座位单元测试（预留/查询、过期不路由、
     替换与释放、按实例清理）。
   - 新增 `dungeonReconnect.integration.test.ts`：真实 PostgreSQL + Room，
     两条用例覆盖“宽限后重登回到原实例、原位置、队伍不缩编、日限只扣一次”
     与“座位过期后成员离队、重登留在入口”。
   - 新增浏览器 E2E `tests/e2e/dungeon-reconnect.spec.ts`：两名真实玩家进入
     副本，队长把浏览器整个关掉，超过宽限后队友看到“断线”成员且队伍不缩编，
     重新登录的队长被自动送回副本的原位置。
7. **文档**：ADR-057、本报告、状态、日志、债务、执行计划与演进记录同步。

## 3. 设计要点

- **宽限与回填分层**：15 秒的传输层重连仍然保持原样；座位只处理“宽限之后”
  的重新登录，不把长时间断线的会话堆在 Room 里。
- **服务端唯一裁定**：座位由服务端在拆除实体前写入；路由只依据已认证角色，
  客户端没有新增命令、字段或房间选择权。
- **队伍语义**：掉线成员在座位窗口内仍是队员（名单显示断线），过期后按正常
  离队处理；离线成员在线目录中不占用投递路由，队列/私聊/邀请仍按离线处理。
- **不重复扣次**：回填复用转移路径而不是进入路径，每日次数与实例归属不变。
- **边界可回收**：所有座位都有 TTL；实例只有在无会话且无座位时才销毁，
  进程关闭或实例销毁会清理未认领的座位与队伍。

## 4. 验证

```bash
pnpm verify
pnpm exec playwright test tests/e2e/dungeon-reconnect.spec.ts
pnpm test:e2e
LOAD_PLAYERS=50 LOAD_ATTACKERS=10 LOAD_DURATION_MS=120000 \
  LOAD_OUTPUT=docs/phase-reports/alpha-03/dungeon-reconnect/load-50p2a.json \
  pnpm load:scenario
```

- 单元/集成：**782 个测试**通过（新增 6：4 单元 + 2 真实 PostgreSQL/Room
  集成）；`pnpm format:check`、`pnpm lint`、`pnpm typecheck`、`pnpm test`、
  `pnpm build` 全部通过。
- 新增浏览器 E2E 通过（31.8s）：关闭队长浏览器 → 队友看到“断线”成员且队伍
  仍有 2 人 → 重新登录后被送回 `ashen_altar` 的原格位；截图
  `docs/phase-reports/alpha-03/dungeon-reconnect/rejoined.png`（画面中可见
  `ashen_altar`、副本标记、2/4 队伍与“已回到副本/重新回到了副本”系统消息）。
- 全量浏览器 E2E：**63/63 通过（7.7 分钟，2 worker）**。
- 容量 sanity（开发栈新代码，50 人 × 2 分钟）：50/50 加入、接受率 98.8%、
  206 击杀、0 资产失败；tick p50 1.26ms / p95 **4.04ms** / p99 5.68ms /
  max 5.92ms、资产事务 p95 45.4ms。证据
  `docs/phase-reports/alpha-03/dungeon-reconnect/load-50p2a.json`。
- 资产不变量：`pnpm verify:invariants` **7/7 为 0**，证据
  `docs/phase-reports/alpha-03/dungeon-reconnect/database-invariants.txt`。
- 无数据库迁移、无内容发布、无协议版本变化。

## 5. 遇到的问题及解决方法

1. **队伍名单直接隐藏离线成员**：`partyView` 只为有 presence 的成员生成视图，
   原始方案只保留队伍关系，名单仍会“少一个人”。改为座位窗口内保留
   `markOffline` 的 presence 条目，名单显示断线成员；座位释放/过期时清理这条
   离线 presence，避免幽灵条目。
2. **过期扫描与在线登录的竞态**：成员可能刚回填失败仍在入口在线，此时座位
   过期不能把他踢出队伍。扫描只看 `presence.connected`：在线只释放座位，
   离线才离队。
3. **回填转移过早**：客户端在收到 `session.transfer` 时可能还在完成实例加入，
   过早发送移动命令会被本地丢弃。客户端侧不需要改，测试与使用方按
   `connection-status=connected` 作为可移动条件（E2E 已覆盖）。
4. **顺带修复的测试隔离问题**：`production.integration.test.ts` 依赖其他测试
   文件先创建 `classic-01` 区服，新增测试改变了调度后暴露为 flake。改为在
   自己的 `beforeAll` 里创建区服，不再依赖执行顺序。

## 6. 尚未解决

- 座位与实例注册仍是进程内状态：进程重启会丢失进行中的实例与座位，角色
  回到入口；多进程部署需要共享实例注册与连接路由（TD-SRV-20 剩余部分）。
- 座位 TTL 120 秒是首版策略值，未用真人网络条件校准；离线成员在窗口内
  仍保持队长身份，期间无法移交队长。
- 空实例在等待座位期间继续运行固定 tick；实例数量上升后需要评估“无人时
  暂停模拟”。

## 7. 下一步

1. 用真实三职业试玩验证掉落重连体验与 120 秒窗口是否合适，并记录一次
   “宽限内重连”和“宽限后重登”的用户路径。
2. 按试玩反馈继续 Alpha 0.3 剩余项：5 人试玩与 30 天留存（需真人数据）、
   远端 CI 首次 verify/e2e、强化经济与铁匠、行会/交易迭代。
