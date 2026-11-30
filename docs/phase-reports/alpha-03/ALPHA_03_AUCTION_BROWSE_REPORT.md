# Alpha 0.3 S14-A：拍卖行浏览（搜索、分类、排序、分页）

> 日期：2026-11-30
> 范围：主城拍卖行之上的只读浏览体验；不改资产事务、不改经济规则。
> 关联：ADR-061（拍卖行托管与结算）、TD-CLI-29。

## 1. 目标与判断

S12-A 交付的拍卖行一次只返回全区服最新 50 条在售，随着玩家与上架数量增长，
买家只能逐条扫视：想找一件武器、某个价位或找特定物品都没有入口。这不是新
系统，而是拍卖行从“能用”到“可用”的缺口。

本轮回答三个产品问题：

- 再玩 30 分钟：买家能按名称/分类快速找到目标装备与材料。
- 明天回来：市场可检索后，挂售与淘货才值得每天打开。
- 和别人一起玩：交易与市场是玩家关系的延伸，浏览效率直接影响成交。

## 2. 交付内容

### 2.1 契约（加法）

`auction.browse` 增加可选过滤字段，快照增加可选 `browse` 回显：

- `search`：物品名称，1–32 字符，服务端 NFKC + 小写归一化后做包含匹配；
- `category`：`all | weapon | armor | consumable | material`，直接映射内容物品
  的 `kind`，由内容数据决定分类；
- `sort`：`newest | price_asc | price_desc`；
- `page`：1–100，固定每页 20 条（`AUCTION_PAGE_SIZE`）。

`auction.snapshot.browse` 回显服务端实际采用的过滤、页码、总数与 `hasMore`。
`browse` 可选，旧客户端解析严格快照时不会因新增字段失败；协议版本不变。

### 2.2 应用层

`AuctionService.browse(realmId, viewerId, filter)`：

1. 先把到期列表标记为 `expired`（沿用 ADR-061 的惰性到期）。
2. 过滤条件在 SQL 层组合：区服 + `active` +（名称/分类解析出的模板 id 集合）。
   名称来自固定的内容 bundle，因此不需要给文本建索引，也不需要改内容或数据库。
3. 同一过滤条件先 `count` 再取当前页；排序：
   - `newest`：`created_at DESC, id DESC`
   - `price_asc`：`price ASC, created_at DESC, id DESC`
   - `price_desc`：`price DESC, created_at DESC, id DESC`
4. `mine`（我的上架记录）保持不变，不参与过滤与分页。

过滤条件保存在会话上（`session.auctionQuery`）：购买、下架、领取或他人成交后
的自动刷新继续停留在玩家当前的搜索/分类/页码，不会跳回第一页。

### 2.3 客户端

拍卖行「购买」页签新增：搜索框（回车/按钮提交、清除）、分类按钮、排序下拉、
“共 N 件在售”、上一页/下一页与页码。所有控件只提交意图，结果完全以服务端
快照为准；上架与“我的”页签不受影响。

样式沿用右停靠面板，控件在列表上方，不覆盖角色与画面中心。

## 3. 正确性与边界

- 搜索只匹配内容定义中的物品名；列表展示也来自同一内容版本，名称始终一致。
- 分类由 `item.kind` 派生，新增物品自动归入对应分类，无需改代码。
- 页码越界返回空页且 `hasMore=false`；总数只统计当前过滤条件。
- 空搜索（仅空白）被契约拒绝；未知分类/排序、页码越界同样被拒绝。
- 浏览仍是只读命令：不写资产、不进 tick、不需要数据库迁移或内容发布。
- 未实现竞价（仍属 TD-CLI-29 的剩余部分），本轮只做固定价浏览。

## 4. 验证

```bash
pnpm format:check && pnpm lint && pnpm typecheck && pnpm test && pnpm build
PLAYWRIGHT_CHROMIUM_EXECUTABLE=/root/.cache/ms-playwright/chromium-1148/chrome-linux/chrome \
  PLAYWRIGHT_WORKERS=2 pnpm test:e2e
LOAD_PLAYERS=50 LOAD_ATTACKERS=10 LOAD_DURATION_MS=120000 \
  LOAD_OUTPUT=docs/phase-reports/alpha-03/auction-browse/load-50p2a.json pnpm load:scenario
pnpm verify:invariants docs/phase-reports/alpha-03/auction-browse/database-invariants.txt
```

- 单元/集成：**109 个文件、851 个测试通过**（新增 4：契约 2、真实 PostgreSQL
  应用集成 2）。
- 浏览器 E2E：`auction.spec.ts` 在真实浏览器验证搜索命中/未命中、清除、分类
  过滤、排序与分页控件；完整套件结果见 §4.1。
- 容量：50 人 × 2 分钟 50/50、接受率 98.7%、185 击杀、0 资产失败；tick
  p50 1.76ms / p95 **4.13ms** / p99 4.42ms / max 6.87ms；资产事务 p95
  48.73ms。
- 资产不变量：**15/15 为 0**。
- 开发栈：84–87 已重启到本切片代码；迁移 `0022`、内容 `2026.11.29.3` 不变。

### 4.1 E2E 说明

完整套件串行（1 worker）**67/67 通过（16.4 分钟）**。2 worker 下两次分别为
65/67 与 66/67：`combat.spec`（怪物血量下降）每次都失败，其中一次还包含
`movement.spec`（自动追击预测帧数），均与本切片无关，属于既有软件渲染下的
平滑度/时序抖动；两项单独复跑 4/4 通过，`auction.spec` 单独复跑 1/1 通过。

## 5. 证据

- 截图：`docs/phase-reports/alpha-03/auction/e2e-auction-browse.png`、
  `docs/phase-reports/alpha-03/auction/e2e-auction-filtered.png`
- 容量：`docs/phase-reports/alpha-03/auction-browse/load-50p2a.json`
- 资产不变量：`docs/phase-reports/alpha-03/auction-browse/database-invariants.txt`

## 6. 债务影响

- **TD-CLI-29 部分关闭**：搜索、分类、排序、分页已交付；竞价、按品质/等级
  筛选与列表索引优化仍开放（P3）。
- 无新增迁移、内容发布、协议版本或资产命令。
- 价格排序与模板过滤在 `(realm_id, status, created_at)` 索引内扫描；当前数据
  量可接受，市场增长后按数据再评估复合索引。

## 7. 未验证 / 后续

- 8584 人工试玩搜索、分类与翻页节奏（E2E 已覆盖真实浏览器链路）。
- 竞价、品质/等级过滤、搜索结果高亮、空状态引导与“我关注的价格”提醒。
- 拍卖行到期全局清扫（TD-ECO-17 剩余）与本轮无关，仍待处理。
