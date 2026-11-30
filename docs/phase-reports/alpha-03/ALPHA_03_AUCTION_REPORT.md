# Alpha 0.3 S12-A 主城拍卖行报告

- 日期：2026-11-29
- 切片：S12-A 主城拍卖行（Alpha 0.3 路线图“拍卖行或摆摊最小版本”）
- ADR：`docs/ADR/ADR-061-town-auction-house-escrow-and-settlement.md`
- 证据：`docs/phase-reports/alpha-03/auction/`
- 内容：`2026.11.29.3`（checksum `951ea04a…`，新增 `rules.auction`）
- 迁移：`0020`（`auction_listings` 表与 `auction` 物品容器约束）

## 1. 目标

让玩家可以**异步**出售物品：卖家在拍卖师处上架后可以离开或下线，买家随时
在拍卖行购买。成交必须原子、可重试、不可自购、不可跨区服，并且为金币提供
确定性的回收端。

验收标准：

1. 上架后物品离开背包但不会被装备/使用/出售/交易/强化；其他人可以在拍卖行
   看到价格与卖家。
2. 购买在同一 PostgreSQL 事务内完成买家扣款、卖家入账、成交税、物品转移与
   列表状态变更；背包满或金币不足整体回滚。
3. 重复命令、并发购买、过期列表与下架取回都安全；不能购买自己的物品。
4. 手续费与成交税是金币销毁；`currency_ledger` 与钱包逐角色一致，资产不变量
   继续为 0。
5. 真实浏览器可以看到拍卖师、打开面板、上架、购买、下架与取回。

## 2. 设计

### 2.1 托管容器

上架时把 `item_instances.container` 从 `inventory` 改为 `auction`，保留
`character_id`（卖家归属），清空 `slot_index` 与 `equip_slot`。这样：

- 背包/装备查询自然看不到该物品，所有既有资产路径无需新增“已上架”判断；
- 物品仍只有一个归属，数据库约束与资产不变量可以继续断言；
- 成交、下架、取回时再按背包合并/空槽规则移回。

### 2.2 列表与快照

`auction_listings` 保存模板、数量、强化等级、价格、状态、买家、税与卖家所得。
活跃列表对物品实例建部分唯一索引（`status='active'`），保证一件物品最多一个
在售列表；已售/已下架行可以引用同一实例，支持历史展示。物品合并删除后，列表
快照仍能渲染历史。

### 2.3 事务与锁顺序

- 上架：卖家角色行 → 命令幂等 → 物品行 → 钱包条件扣款 → 插入列表 → 物品
  移入 `auction`。
- 购买：先读卖家 → 按 UUID 顺序锁定买卖双方角色行 → 买家命令幂等 → 列表行
  → 物品行 → 买家钱包条件扣款 → 卖家钱包入账 → 两条流水 → 物品移入买家背包
  → 列表标记 `sold`。
- 下架/取回：卖家角色行 → 命令幂等 → 列表行 → 物品行 → 移回背包 → 记录
  `claimed_at`。

买卖双方的角色行总是按 UUID 顺序锁定；交叉购买在到达列表/钱包之前就已经
串行化，不会死锁。

### 2.4 内容与规则

`rules.auction`（可选）：`taxPermille`、`listingFeePermille`、`minListingFee`、
`maxListingsPerCharacter`、`durationHours`、`rangeTiles`。基线为 5% 成交税、
2% 上架手续费（最低 1 金币）、8 件在售、72 小时、3 格。缺失该规则的旧
Release 保持 checksum，拍卖师不开放。内容校验对“有拍卖师但无规则”“有规则但
无拍卖师”“零费用”与“税率过高”给出 warning。

### 2.5 地图与客户端

主城 `(17,7)` 新增 `town_auctioneer`「拍卖师」，位于出生点北侧 3 格，出生即可
看到 HUD「拍卖师」按钮。面板右停靠，复用商店的物品行与图标，分为「购买 /
上架 / 我的」三页；不遮挡角色与画面中心。上架页显示手续费与到手金额，我的页
显示在售剩余时间、已售所得与到期取回。

### 2.6 跨玩家送达

买家成交后，房间通过 `PlayerDirectory` 向卖家投递系统提示、新的资产快照与
一次拍卖面板刷新。卖家在线时金币 HUD 立即更新；离线时只落库，下次登录可见。
投递失败不影响已提交的成交。

## 3. 代码改动

| 层     | 文件                                                                                                                                 |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| 契约   | `packages/contracts/src/auction.ts`、`content.ts`、`realtime.ts`、`economy.ts`、`index.ts`                                           |
| 内容   | `packages/content-schema/src/baseContent.ts`、`validation.ts`                                                                        |
| 地图   | `packages/contracts/src/mapRuntime.ts`、`content/maps/starter_town.tmj`、编译产物                                                    |
| 持久化 | `packages/persistence/src/schema/auction.ts`、`items.ts`、迁移 `0020`                                                                |
| 应用   | `packages/game-application/src/auctionService.ts`、`itemView.ts`、`assetService.ts`                                                  |
| 服务端 | `apps/game-server/src/rooms/worldMapRoom.ts`、`sessionRegistry.ts`、`world/playerDirectory.ts`                                       |
| 客户端 | `apps/game-web/src/screens/AuctionPanel.tsx`、`ItemIcon.tsx`、`GameScreen.tsx`、`useWorldSession.ts`、`worldClient.ts`、`styles.css` |
| 不变量 | `infra/scripts/database-invariants.sh/.sql`、`verifyRestore.ts`                                                                      |
| 测试   | `packages/contracts/src/auction.test.ts`、内容校验、应用/服务端集成、`tests/e2e/auction.spec.ts`                                     |

## 4. 验证

### 4.1 单元与集成

- 全量：**827 个测试**通过（新增 18）。
- 契约：命令价格边界、未知 NPC、额外客户端字段、快照、费用/税公式。
- 内容：税率越界为 error；零费用为 warning；基线内容通过。
- 应用集成（真实 PostgreSQL）：托管与手续费、成交与税、卖家净收入与背包合并、
  幂等重放、自购、下架返还、过期取回、在售上限、背包满回滚、跨区服拒绝。
- 服务端集成（真实 PostgreSQL + Colyseus）：两玩家上架/购买，买家金币与背包、
  卖家提示与资产快照、远离拍卖师的拒绝、自购拒绝、下架返回。

### 4.2 浏览器 E2E

- 新增 `tests/e2e/auction.spec.ts`：两名独立 Browser Context 在拍卖师附近完成
  上架（3 瓶金创药，20 金币，手续费 1）→ 买家购买（买家 50→30，卖家
  49→68，5% 税 1）→ 「我的」变为已售 → 买家背包 3+3=6。
- 全量 **64/64 通过（8.0 分钟，2 worker）**，包含原有 HUD、商店、交易、副
  本、PvP 等 63 条。
- 证据：`docs/phase-reports/alpha-03/auction/e2e-auction-*.png`。

### 4.3 开发栈 8584

- 迁移 `0020` 已应用；内容 `2026.11.29.3` 已发布并激活，Game Server 日志确认
  刷新（`951ea04a…`）。
- 真实 Chromium：出生点即出现「拍卖师」按钮；打开面板显示规则；上架 3 瓶
  金创药（售价 10，手续费 1，金币 50→49）；「我的」显示在售、剩余 3 天；
  下架后列表变为已下架、物品回到背包。
- 证据：`dev-8584-auction.png`、`dev-8584-auction-listed.png`、
  `dev-8584-auction-cancelled.png`。

### 4.4 容量与资产

- 50 人 × 2 分钟：50/50、接受率 98.7%、184 击杀、0 资产失败；tick p50
  1.36ms / p95 **3.26ms** / p99 4.0ms / max 4.85ms；资产事务 p95 45.37ms
  （`load-50p2a.json`）。
- 资产不变量：**12/12 为 0**（`database-invariants.txt`），新增
  `auction_item_without_listing`、`active_listing_without_auction_item`、
  `sold_listing_with_auction_item`。

## 5. 发现与修正

1. **客户端原单位距离与服务端格距离不一致**：拍卖师在 `(17,7)`，玩家出生在
   `(17,10)` 格中心 `(17.5,10.5)`。服务端用 `tileOfUnits` 取整为 3 格允许，
   客户端用原始单位算 3.54 格，导致 HUD 按钮不出现。改为客户端也按格取整，
   与服务端一致（EL-062）。
2. **跨玩家资产变化需要送达路径**：买家成交只返回买家快照，卖家金币 HUD 会
   一直停在旧值。新增 `PlayerDirectory` 的 `assets` 与 `auction.refresh` 投递，
   让卖家的房间更新会话资产快照并刷新面板（EL-063）。
3. **共享测试库的列表计数**：应用与服务端集成测试并行写同一个 `wl_test_*`
   库，`browse` 会看到其他文件的在售列表。测试改为按卖家/列表 id 过滤，
   不假设全库只有自己的数据（TD-QA-10 同类）。
4. **重复购买与状态检查顺序**：幂等检查必须早于“列表是否仍在售”检查，否则
   已成交命令的重试会返回 `AUCTION_LISTING_UNAVAILABLE` 而不是幂等结果。
   购买流程改为先认领命令、再校验状态。

## 6. 已知限制与债务

- 过期列表未取回时物品长期停在 `auction` 容器；无邮件或强制归还（TD-ECO-17）。
- 浏览最多 50 条、无搜索/分类/分页；无竞拍/一口价之外的交易方式（TD-CLI-29）。
  S14-A 已补齐搜索/分类/排序/分页（`ALPHA_03_AUCTION_BROWSE_REPORT.md`），
  竞价仍开放。
- 5% 税、2% 手续费、8 件上限、72 小时未用试玩数据校准（TD-ECO-18）。
- `auction_listings` 的 sold/cancelled 历史只增不减（TD-DATA-15）。
- 卖家离线时没有邮件通知；上线后通过拍卖面板与钱包看到结果（并入 TD-CLI-17）。
- 历史列表引用的模板被删除后会从 `mine` 中跳过；活跃列表由物品持有校验覆盖。
- 拍卖行仍为单区服、单进程读取；列表查询按区服与状态索引，规模化前再评估缓存。

## 7. 下一步

1. 双人试玩拍卖行，观察手续费/税率、在售上限与到期时间的手感；按数据校准
   `rules.auction`。
2. 评估“拍卖行搜索/分类”与“到期邮件归还”的优先级；邮件也可承接离线私聊与
   运营补偿。
3. 继续 Alpha 0.3 硬门禁：5 人试玩、30 天留存与远端 CI 首次结果。
