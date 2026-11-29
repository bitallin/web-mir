# Alpha 0.3 S13-B 玩家邮件与异步资产投递报告

- 日期：2026-11-29
- 切片：S13-B 玩家邮件（把邮箱从系统补偿通道扩展为玩家社交通道）
- 证据：`docs/phase-reports/alpha-03/player-mail/`
- 内容：无发布（`2026.11.29.3` 继续有效）
- 迁移：`0022`（`mail_messages.sender_character_id`、`player` 发送方与索引）
- 协议版本：不变（`mail.send`、5 个拒绝码、`mail_send` 资产种类与
  `systemNotice.toast` 均为加法）

## 1. 目标

S13-A 交付的邮箱只能由系统寄出：拍卖到期物品有地方可去，但玩家之间仍然
只能面对面交易。队友下线后，想把装备、材料或金币留给他，没有任何异步途径。
MMORPG 的标准做法是玩家信件——收件人可以不在线，下次回到主城邮箱时领取。

本轮交付：

1. 玩家在邮箱 NPC 旁写信，寄给同区服的任意角色（在线或离线）。
2. 邮件可带最多 8 堆背包物品与一笔金币；物品与金币在寄出时离开寄件人。
3. 收件人下次打开邮箱看到寄件人、主题、正文、附件与金币，一次领取。
4. 寄出与领取都遵守既有资产事务：行锁、幂等、账本、背包满整体回滚。
5. 在线收件人收到一条私有提示；玩家信件详情提供「回信」。
6. 系统邮件、拍卖归还、领取与删除行为完全不变。

非目标：已发送列表、撤回、附件邮寄费、每日寄件上限、邮件过期清理、举报与
黑名单。

## 2. 设计

### 2.1 持久化

`mail_messages.sender` 枚举增加 `player`，并新增可空
`sender_character_id`（外键到 `characters`，`ON DELETE SET NULL`）。发件名
仍快照到 `sender_name`，因此寄件人改名或删除角色后历史邮件仍可读。迁移
`0022` 只做列、外键、CHECK 与索引的加法/替换。

不新增表、不新增容器：寄出的物品仍是唯一实例行，寄出事务把它改成
`container='mail'`、`character_id=收件人`、槽位为空；`mail_attachments`
只记录归属与顺序。收件人领取仍走 `AssetService.claimMail`，不存在第二条
资产移动路径。

### 2.2 寄出事务

`mail.send` 是资产命令，进入既有串行资产队列：

1. 锁寄件角色行，按 `mail_send` 与 `commandId` 认领幂等键；重复命令返回
   幂等结果，不再移动资产。
2. 按区服与 NFKC 小写名解析收件人：未知 `MAIL_RECIPIENT_NOT_FOUND`，
   自己 `MAIL_RECIPIENT_SELF`。
3. 校验至少一件物品或一笔金币，否则 `MAIL_EMPTY`；附件最多 8 堆、金币
   0–1,000,000、item id 不重复，否则 `INVALID_QUANTITY`。
4. 校验收件人未删除邮件数小于 50；满则 `MAIL_RECIPIENT_FULL`。容量检查
   故意不加收件人行锁，避免双方互相寄信时形成锁序死锁（ADR-063）。
5. 锁定并校验附件：必须属于寄件人、位于背包、模板存在且可交易；不可交易
   或已不在背包返回 `MAIL_ITEM_UNAVAILABLE`。整堆移动，不拆分数量。
6. 插入邮件（`sender=player`、寄件名/寄件角色、主题、正文、金币）与附件，
   把物品移入收件人的 `mail` 容器。
7. 金币大于 0 时条件扣减钱包并写 `currency_ledger(reason=mail_send)`；
   余额不足整体回滚。
8. 返回寄件人新资产快照；Room 在提交后提示寄出结果，并向在线收件人投递
   一条私有系统提示。

主题空白时服务端写入「无标题」；正文允许为空。金币在领取前由邮件行持有，
不属于任何钱包，也不写领取账本。

### 2.3 领取、已读与删除

完全复用 ADR-062：顺序模拟背包、附件与金币同事务、背包满整体回滚、重复
领取幂等、未领取不可删除。玩家邮件与系统邮件在收件箱里使用同一套领取与
删除逻辑，服务端不区分来源。

### 2.4 客户端

邮箱面板增加「收件箱 / 写信」页签：

- 写信：收件人（12 字）、主题（60 字）、正文（500 字）、金币、可交易背包
  物品多选（最多 8 堆），实时显示将寄出的件数与金币。
- 发送成功后表单在资产快照确认金币扣除或物品离开背包时清空；被拒绝时表单
  保留，玩家改完可直接重试。
- 玩家信件详情显示「回信」，预填寄件人与「回复：主题」。
- 未读、领取、删除、HUD 未读数与既有邮箱一致。

### 2.5 安全与边界

- 命令要求角色存活且位于 `role=mailbox` NPC 3 格内；收件人可以离线或在
  另一张地图，投递只写 PostgreSQL。
- 客户端只提交收件人名、主题、正文、金币与物品 id；收件人解析、可交易性、
  金币余额、幂等与资产移动全部由服务端裁定。
- 邮件不进入公开 Room State；在线提示只包含寄件人显示名，不泄露位置。
- 正文只对收件人可见，但本轮没有复用聊天过滤或举报流程（TD-CLI-34）。

## 3. 代码改动

| 层     | 文件                                                                                                                          |
| ------ | ----------------------------------------------------------------------------------------------------------------------------- |
| 契约   | `packages/contracts/src/mail.ts`、`mail.test.ts`、`realtime.ts`、`economy.ts`、`index.ts`                                     |
| 持久化 | `packages/persistence/src/schema/mail.ts`、`migrations/0022_*`、`migrations/meta/*`                                           |
| 应用   | `packages/game-application/src/assetService.ts`、`index.ts`、`test/mail.integration.test.ts`                                  |
| 服务端 | `apps/game-server/src/rooms/worldMapRoom.ts`（`mail.send` 命令、距离校验、寄出提示与在线通知）                                |
| 客户端 | `apps/game-web/src/screens/MailPanel.tsx`、`GameScreen.tsx`、`net/worldClient.ts`、`session/useWorldSession.ts`、`styles.css` |
| 测试   | `tests/e2e/playerMail.spec.ts`（双上下文、离线投递、领取、在线提示与回信）                                                    |
| 文档   | `docs/ADR/ADR-063-player-to-player-mail.md`、ADR-062 §8、本报告、状态/日志/债务/经验                                          |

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
  LOAD_OUTPUT=docs/phase-reports/alpha-03/player-mail/load-50p2a.json pnpm load:scenario
pnpm verify:invariants docs/phase-reports/alpha-03/player-mail/database-invariants.txt
```

- 单元/集成：109 个文件、**847 个测试**通过（新增 7）。
  - 契约 4 条：玩家信件允许空正文、寄出命令默认值、重复/超量/非法附件、
    负数/超限金币与客户端新增字段。
  - 应用集成 3 条：真实 PostgreSQL 覆盖寄出物品与金币、收件人领取与账本、
    重复寄出命令幂等、空邮件/自己/未知角色/不可交易/余额不足/邮箱已满
    全部拒绝且不移动资产。
- 浏览器 E2E：全量 **67/67 通过（8.4 分钟，2 worker）**；新增
  `tests/e2e/playerMail.spec.ts`：A 给已离线的 B 寄出金创药与 15 金币 →
  B 重登看到寄件人、正文、附件与金币 → 领取后背包 +3、金币 65 →
  「回信」预填 → 在线收件人收到私有提示。
- 格式/lint/类型/构建：全部通过（本容器 Node v24.22.2）。
- 容量与资产：50 人 × 2 分钟 50/50、接受率 98.7%、191 击杀、**0 资产失败**；
  tick p50 1.30ms / p95 **3.57ms** / p99 5.01ms / max 8.12ms；资产事务 p95
  53.56ms（`player-mail/load-50p2a.json`）。资产不变量 **15/15 为 0**
  （`player-mail/database-invariants.txt`）。
- 开发栈：84–87 已重启到本切片代码，迁移 `0022` 已应用；8584 真实 Chromium
  通过同一双上下文流程完成离线寄信、领取、回信与在线提示
  （`player-mail/dev-*.png`）。

### 截图

- `player-mail/e2e-mail-compose.png`：收件人、主题、金币、附件选择与寄出。
- `player-mail/e2e-mail-inbox.png`：离线收件人重登后的玩家信件与未读点。
- `player-mail/e2e-mail-claimed.png`：领取后金币与药水进入背包。
- `player-mail/dev-mail-compose.png`、`dev-mail-inbox.png`、`dev-mail-claimed.png`：
  8584 真实开发栈上的同一流程。

## 5. 发现与修正

1. **旧契约测试把新的合法值写成非法**：`mail.test.ts` 的「拒绝未知发送方」
   用例正好使用 `sender: 'player'`。扩展枚举时只补正向用例不够，必须
   grep 旧负向断言；本轮同时把该用例改成真正未知的 `trade`，并在
   `ENGINEERING_LEARNINGS` EL-065 追加再证。
2. **收件人行锁的取舍**：最初考虑锁收件人行以严格保证 50 封容量，但双方
   同时互相寄信会形成 A→B / B→A 的锁序死锁。容量不是资产不变量，最终选择
   不锁收件人，把并发越界记为已知边界（ADR-063、TD-CLI-33）。
3. **表单清空时机**：客户端没有单独的成功消息，若点击即清空，拒绝时玩家
   会丢输入。改为等待资产快照确认金币扣除或所选物品离开背包后再清空；
   被拒绝时表单保持原样。
4. **在线提示最初只在系统日志里**：客户端只把非 `info` 系统提示转成 toast，
   邮件到达虽然是 `info`，却最需要可见提醒。E2E 在真实开发栈上抓到了这个
   缺口；为 `systemNoticeSchema` 增加可选 `toast` 字段（加法），邮件通知
   显式请求 toast，其余 `info` 提示行为不变。

## 6. 已知限制与债务

- 无已发送列表、撤回、附件邮寄费与每日寄件上限（新增 TD-CLI-33）。
- 邮箱容量检查不加收件人行锁，极端并发下可短暂超过 50 封。
- 邮件仍无分页、过期清理与主动未读推送；收件人离线时只在下次打开邮箱看到
  （TD-CLI-32 剩余、TD-DATA-16）。
- 玩家正文没有聊天过滤、举报与黑名单（新增 TD-CLI-34）。
- 若未来开放角色删除，级联删除会连同未领取邮件与附件一起删除，必须先处理
  （TD-DATA-16 前置条件）。
- 缺少针对真实 Room 的邮件集成测试；完整命令链路由应用集成与双上下文
  E2E 覆盖。

## 7. 下一步

1. 双浏览器试玩：给离线角色寄装备与金币，观察「回城取信」、附件选择与回信
   的节奏，确认 50 封上限与 8 件附件是否合适。
2. 按试玩决定先做已发送列表/撤回/邮寄费，还是邮件分页与清理。
3. 保持全量测试、隔离 E2E、容量与资产不变量门禁。
