# Alpha 0.3 S13-A 主城邮箱与拍卖到期归还报告

- 日期：2026-11-29
- 切片：S13-A 主城邮箱（标准 MMO 离线投递；关闭拍卖到期托管的资产信任缺口）
- 证据：`docs/phase-reports/alpha-03/mail/`
- 内容：无发布（`2026.11.29.3` 继续有效）
- 迁移：`0021`（`mail_messages`、`mail_attachments`、`mail` 物品容器）
- 协议版本：不变（`mail.*` 命令、`mail.snapshot`、3 个拒绝码与 `mail_claim`
  资产种类均为加法）

## 1. 目标

拍卖行让玩家可以离线卖东西，但到期未售出的列表把物品留在 `auction` 托管
容器里：卖家不主动打开拍卖行并点「取回」，物品永远不会回到背包（TD-ECO-17）。
这不是单纯的操作麻烦，而是资产信任问题——玩家几天后回来，可能已经忘记自己
还有东西在托管。

本轮交付标准 MMO 的邮箱最小闭环，并把拍卖到期归还作为第一个真实来源：

1. 到期未售出的拍卖列表自动转为系统邮件，邮件包含原物品实例。
2. 玩家在主城邮箱 NPC 旁打开邮箱，看到未读邮件、附件与金币，并一次性领取。
3. 领取是单个资产事务：所有附件与金币同时入包/入账；背包放不下整体回滚。
4. 重复领取幂等；未领取的邮件不能删除，避免误删资产。
5. 邮件与附件持久化在 PostgreSQL，重启/换图后仍然存在；公开 Room State
   不新增字段，无内容发布。

非目标：玩家之间寄信、离线私聊、附件邮寄费、邮件过期清理与全局定时清扫。

## 2. 设计

### 2.1 物品容器与附件

`item_instances.container` 新增 `mail`，仍要求 `character_id` 非空、槽位为空；
数据库 CHECK 保证邮件物品不会同时出现在背包或装备。`mail_attachments` 只保存
「哪封邮件、哪个物品实例、第几件」，不复制模板与属性，因此物品仍然只有一个
归属（ADR-020）。

`mail_messages.source_listing_id` 唯一部分索引保证「一个到期列表最多一封邮件」；
转换事务与这个索引共同保证重复打开邮箱不会复制物品。

### 2.2 到期列表转邮件

卖家打开邮箱时，`MailService.list` 先查询该角色已到期、仍为 `active` 且未
取回的列表，逐个事务：

1. 锁列表行，复核状态、到期时间与未取回；
2. 若已有来源同列表的邮件，只把列表标记为已处理；
3. 锁物品行，校验仍是卖家的 `auction` 容器物品；
4. 插入系统邮件（发件人「拍卖行」）与附件；
5. 把物品移入 `mail`，把列表标记为 `expired` 并写入 `claimed_at`。

物品缺失时只标记列表到期、保留未取回，供后续修复，不静默删除审计行。
转换是惰性的，因此仍以「卖家打开邮箱」为触发；没有打开的卖家物品继续
留在托管容器，TD-ECO-17 只部分关闭。

### 2.3 领取事务

`mail.claim` 走既有资产命令队列与角色行锁：

1. 锁角色行，按 `mail_claim:<characterId>:<commandId>` 认领幂等键；
2. 锁邮件行（必须是收件人、未删除）；已领取则返回幂等结果；
3. 锁全部附件物品行，校验归属与容器；
4. 按附件顺序对背包做放置模拟：能合并就合并，否则占用空槽；任一放不下抛
   `INVENTORY_FULL`，事务整体回滚；
5. 金币通过 `wallets` 条件更新与 `currency_ledger(reason=mail_claim)` 同事务
   入账；
6. 删除附件行、标记邮件已领取与已读。

邮件金币在领取前不属于钱包，也不写账本；钱包/账本不变量因此保持成立。

### 2.4 已读、删除与访问

- `mail.list` 是私有投影：只返回自己的邮件，最多 50 封，按时间倒序。
- `mail.read` 只把 `read_at` 置位；重复读取无害。
- `mail.delete` 仅允许删除已领取或本来没有内容的邮件；未领取附件/金币返回
  `MAIL_NOT_CLAIMED`。
- 四个命令都要求角色存活且位于 `role=mailbox` NPC 3 格内；主城新增
  `town_mailbox`「邮箱」于 `(19,8)`，出生点即可到达。

### 2.5 客户端

右停靠邮箱面板：未读点、主题、发件人、时间、金币、附件图标、领取与删除。
HUD 在邮箱 3 格内出现「邮箱」按钮并显示未读数；打开面板时关闭拍卖/背包/
商店等其他右栏面板，反之亦然。

## 3. 代码改动

| 层     | 文件                                                                                                                          |
| ------ | ----------------------------------------------------------------------------------------------------------------------------- |
| 契约   | `packages/contracts/src/mail.ts`、`mail.test.ts`、`realtime.ts`、`economy.ts`、`mapRuntime.ts`、`index.ts`                    |
| 持久化 | `packages/persistence/src/schema/mail.ts`、`schema/items.ts`、`schema/index.ts`、`src/index.ts`、`migrations/0021_*`          |
| 应用   | `packages/game-application/src/mailService.ts`、`assetService.ts`、`index.ts`、`test/mail.integration.test.ts`                |
| 服务端 | `apps/game-server/src/rooms/worldMapRoom.ts`、`rooms/sessionRegistry.ts`                                                      |
| 客户端 | `apps/game-web/src/screens/MailPanel.tsx`、`GameScreen.tsx`、`net/worldClient.ts`、`session/useWorldSession.ts`、`styles.css` |
| 地图   | `content/maps/starter_town.tmj`、`compiled/starter_town.json`（邮箱 NPC；其余地图不变）                                       |
| 测试   | `packages/map-runtime/src/compile.test.ts`、`tests/e2e/mail.spec.ts`、`tests/e2e/characterFixture.ts`                         |
| 运维   | `infra/scripts/database-invariants.sh`、`database-invariants.sql`（新增 3 项邮件不变量）                                      |

## 4. 验证

```bash
pnpm test
pnpm typecheck
pnpm lint
pnpm format:check
pnpm build
PLAYWRIGHT_CHROMIUM_EXECUTABLE=/root/.cache/ms-playwright/chromium-1148/chrome-linux/chrome \
  PLAYWRIGHT_WORKERS=2 pnpm test:e2e
LOAD_PLAYERS=50 LOAD_ATTACKERS=10 LOAD_DURATION_MS=120000 \
  LOAD_OUTPUT=docs/phase-reports/alpha-03/mail/load-50p2a.json pnpm load:scenario
pnpm verify:invariants docs/phase-reports/alpha-03/mail/database-invariants.txt
```

- 单元/集成：109 个文件、**840 个测试**通过（新增 10）。
  - 契约 6 条：快照正反用例、附件上限、四个命令、伪造金币/非法 NPC 拒绝。
  - 应用集成 4 条 + 1 条空邮件删除：真实 PostgreSQL 覆盖到期转换与幂等、
    物品回包、金币账本、背包满回滚、删除保护。
- 浏览器 E2E：全量 **66/66 通过（8.4 分钟，2 worker）**；新增
  `tests/e2e/mail.spec.ts`（上架 → 回填到期 → 邮箱未读 → 领取 → 背包 ×3 →
  删除）。
  - 首轮全量中 `classes.spec` 的战士攻击片段用例在 2 worker 下超时；单跑
    5/5 通过，全量重跑 66/66 通过。该用例是既有的短动画采样抖动，本轮未
    修改其断言。
- 格式/lint/类型/构建：全部通过（本容器 Node v24.22.2）。
- 容量：50 人 × 2 分钟 50/50、接受率 98.9%、206 击杀、0 资产失败；tick
  p50 1.29ms / p95 **2.82ms** / p99 3.99ms / max 4.35ms；资产事务 p95
  42.07ms（`mail/load-50p2a.json`）。
- 资产不变量：**15/15 为 0**（含新增邮件容器、附件与已领取邮件检查；
  `mail/database-invariants.txt`）。
- 开发栈：84–87 已重启到本切片代码，迁移 `0021` 已应用；内容
  `2026.11.29.3` 刷新正常。8584 真实 Chromium 在出生点看到「邮箱」NPC 与
  HUD「邮箱」按钮，打开面板显示空邮箱与引导文案（`mail/dev-mailbox.png`）。

### 截图

- `mail/e2e-mail-inbox.png`：未读邮件列表与红点。
- `mail/e2e-mail-detail.png`：正文、附件图标与「领取附件与金币」。
- `mail/e2e-mail-claimed-bag.png`：领取后金创药 ×3 回到背包、系统日志提示。
- `mail/dev-mailbox.png`：8584 真实开发栈的邮箱面板与 NPC。

## 5. 发现与修正

1. **领取后附件行未清理**：物品按空槽落包时实例行仍在，`mail_attachments`
   继续指向它，列表会显示「已领取但仍有附件」。改为领取事务末尾删除该邮件
   的全部附件行（合并路径原本靠级联删除，空槽路径没有）。应用集成测试在
   实现后立刻抓到了它。
2. **ADR 编号指错**：拍卖代码注释统一写成 ADR-062，但实际文件是 ADR-061；
   本轮新增邮箱 ADR 时一并把拍卖注释改回 ADR-061，邮箱使用 ADR-062。
3. **地图重编译的格式噪声**：`pnpm maps:compile` 会重写全部编译地图；按仓库
   既有做法在编译后运行 Prettier，最终只有 `starter_town` 新增 NPC 与
   checksum 变化。

## 6. 已知限制与债务

- 转换是惰性的：卖家不打开邮箱，物品仍留在 `auction` 托管容器（TD-ECO-17
  剩余部分）；全局定时清扫需另立切片。
- 邮件没有过期清理与归档；`deleted_at` 行只增不减（新增 TD-DATA-16）。
- 只有系统邮件；玩家寄信、离线私聊、附件邮寄费未做。
- 未读数不主动推送，打开邮箱才刷新；列表最多 50 封、无分页。
- 缺少针对真实 Room 的邮件集成测试；当前由应用集成与浏览器 E2E 覆盖完整
  命令链路。

## 7. 下一步

1. 双浏览器试玩拍卖到期 → 邮箱领取，确认「回城取信」的节奏与面板信息量。
2. 按试玩反馈决定先做全局到期清扫、邮件过期清理，还是玩家寄信/离线消息。
3. 保持全量测试、隔离 E2E、容量与 15 项资产不变量门禁。
