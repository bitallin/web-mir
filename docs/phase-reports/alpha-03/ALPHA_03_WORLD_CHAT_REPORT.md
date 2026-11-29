# Alpha 0.3 S12-B 世界频道报告

- 日期：2026-11-29
- 切片：S12-B 世界频道（Alpha 0.3 路线图“聊天频道：世界/队伍/公会/私聊”缺项）
- 证据：`docs/phase-reports/alpha-03/world-chat/`
- 内容：无发布（`2026.11.29.3` 继续有效）
- 迁移：无
- 协议版本：不变（`CHAT_CHANNELS` 与 `chat.message` 为加法扩展）

## 1. 目标

路线图要求聊天覆盖“世界/队伍/公会/私聊”，此前已有地图、队伍、行会与私聊，
世界频道一直缺失。玩家在野外与主城之间无法互相喊话，组队、首领与交易信息
只能靠同图或好友传播。

验收标准：

1. 世界频道消息送达当前区服**所有在线玩家**，不论所在 Room/地图；发送者也
   收到同一条回显。
2. 地图频道仍只在本 Room 内可见；队伍、行会与私聊的隐私边界不变。
3. 世界频道复用服务端过滤、禁言与每会话聊天桶，并额外有更长的冷却；客户端
   在冷却期间不能连续发送。
4. 公开 Room State 不新增字段，聊天仍只走私有消息；无数据库迁移、无内容发布。
5. 真实双浏览器可以跨地图互相收发世界频道。

## 2. 设计

### 2.1 频道与协议

`CHAT_CHANNELS` 追加 `world`，顺序为 `map | world | party | guild | whisper`。
`chat.send` 省略频道仍是地图聊天；`world` 不接受 `targetPlayerId`（现有
superRefine 已覆盖“只有 whisper 可带目标”）。新增共享常量
`WORLD_CHAT_COOLDOWN_MS = 10_000`，服务端用它作为默认冷却，客户端用同一个值
显示本地倒计时。

### 2.2 服务端投递

新增 `PlayerDirectory.broadcast(delivery)`：遍历进程内 presence，只向
`connected === true` 且有 `roomId` 的玩家投递。世界频道因此：

- 跨地图、跨副本实例、跨过图间隙正确路由；
- 正在过图（已 `markOffline`）或已离开世界的玩家不会收到；
- 发送者也在 presence 中，回显与广播走同一条路径，不额外造本地 echo；
- 公开 Room State 不写入任何聊天字段。

区服边界由进程绑定（ADR-023）：一个 Game Server 进程服务一个 `GAME_SERVER_REALM`，
因此不会跨区服广播。

### 2.3 限频与防刷

沿用地图聊天的每会话聊天桶（默认容量 4、每秒回 2）后，世界频道再加一条
`worldChatReadyAt` 冷却：

- 冷却检查在过滤、禁言与显示名校验之后：被拦截的消息不会占用冷却；
- 冷却中的请求返回 `RATE_LIMITED`，附带 `retryAfterMs` 与“世界频道冷却中，
  还需 N 秒”的可读消息；
- 发送成功后按 `worldChatCooldownMs`（测试可注入，默认 10 秒）更新冷却；
- 过滤、禁言、消息长度、重复 `clientMessageId` 去重与其他频道完全一致。

`worldChatCooldownMs` 通过 `WorldRoomTuning`/`WorldMapRoomOptions` 注入，便于
测试缩短；生产使用协议常量。

### 2.4 客户端

- 筛选页签新增「世界」，与「全部/附近/队伍/行会/私聊」并列；无需队伍或行会
  即可使用。
- 发言频道下拉新增「世界」；输入提示说明“每人每 10 秒一次”。
- 消息行显示青色「世界」标签；日志默认仍显示全部频道。
- 自己的世界频道回显到达后开始本地倒计时，发送按钮显示「世界 Ns」并禁用；
  被过滤或拒绝的消息不会误锁输入框。

## 3. 代码改动

| 层     | 文件                                                                                                                                                                 |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 契约   | `packages/contracts/src/realtime.ts`、`index.ts`、`realtime.test.ts`                                                                                                 |
| 服务端 | `apps/game-server/src/world/playerDirectory.ts`、`playerDirectory.test.ts`、`rooms/sessionRegistry.ts`、`rooms/worldMapRoom.ts`、`server.ts`                         |
| 客户端 | `apps/game-web/src/screens/GameScreen.tsx`、`apps/game-web/src/styles.css`、`game/WorldScene.ts`、`game/worldBridge.ts`、`session/useWorldSession.ts`、`global.d.ts` |
| 测试   | `apps/game-server/test/world.integration.test.ts`、`tests/e2e/worldChat.spec.ts`、`tests/e2e/classes.spec.ts`、`tests/e2e/global.d.ts`                               |

## 4. 验证

### 4.1 单元与集成

- 全量：**830 个测试**通过（新增 3）。
- 契约：世界频道可解析；`world` 不接受目标；未知频道仍拒绝（原有测试把
  `world` 写成“未知频道”，本轮同步修正，EL-061）。
- 目录单测：广播只到已连接且有 Room 的玩家，跳过过图玩家与已注销 Room。
- 服务端集成（真实 PostgreSQL + Colyseus）：主城与废墟两个不同 Room 的玩家，
  地图聊天不跨 Room，世界频道双向送达并回显；发送者立刻再次发言返回
  `RATE_LIMITED` 且 `retryAfterMs > 0`，接收者不会收到第二条。

### 4.2 浏览器 E2E

- 新增 `tests/e2e/worldChat.spec.ts`：双 Browser Context，Bob 传送到野外后，
  Alice 在主城发送附近消息（Bob 不可见）与世界消息（Bob 可见、`data-channel=world`）；
  Alice 的发送按钮进入「世界 Ns」冷却；Bob 从野外回复，Alice 在主城收到。
- 全量 **65/65 通过（8.3 分钟，2 worker）**。
- 证据：`docs/phase-reports/alpha-03/world-chat/e2e-world-chat.png`。

### 4.3 开发栈 8584

- 开发栈 84–87 已重启到本切片代码；内容 `2026.11.29.3` 刷新正常。
- 真实 Chromium：注册临时角色进入世界，发言频道选「世界」，发送消息后
  日志出现 `data-channel=world` 的「世界」标签，发送按钮显示「世界 10s」。
- 证据：`docs/phase-reports/alpha-03/world-chat/dev-world-chat.png`。

### 4.4 容量与资产

- 50 人 × 2 分钟：50/50、接受率 98.9%、194 击杀、0 资产失败；tick p50
  1.43ms / p95 **3.56ms** / p99 4.9ms / max 6.37ms；资产事务 p95 58.96ms
  （`load-50p2a.json`）。压测机器人不发世界频道；频道分支不进入 tick。
- 资产不变量：**12/12 为 0**（`database-invariants.txt`）。

## 5. 发现与修正

1. **旧测试把“world 是未知频道”写成断言**：契约测试原先显式拒绝 `world`。
   新增频道时必须同步修改这些“现状即规则”的断言，否则实现与测试互相矛盾
   （与 EL-061 同类）。
2. **全量 E2E 的短片段采样抖动**：`classes.spec` 用 50–200ms 轮询采样
   `selfAppearance().clip` 等待 `attack`，软件渲染与 2 worker 下攻击片段
   短于采样间隔，连续两轮全量失败而单跑通过。角色表现层改为记录最近 64 次
   片段切换，E2E 断言“本回合历史中出现过 attack”，不降低断言强度（EL-064）。
3. **本地倒计时以服务端回显为准**：如果发送即开始冷却，被过滤或被拒绝的消息
   也会锁住输入框；改为收到自己的 `world` 回显后再启动倒计时，并把显示上限
   钳到 10 秒，避免 200ms UI 采样造成“11s”。

## 6. 已知限制与债务

- 世界频道是进程内广播：多进程/多实例部署时需要跨进程 fanout（TD-SRV-23）。
- 没有持久化历史、离线消息或独立审核队列；与其他频道一致，只有过滤/禁言
  （并入 TD-SRV-23）。
- 冷却固定 10 秒，未做内容化、等级门槛或道具喇叭（TD-CLI-31）；数值需试玩
  校准。
- 每条消息向全部在线玩家投递，成本 O(在线人数)；当前 50 人无压力，规模化
  时再评估频道分片或批量发送。

## 7. 下一步

1. 双浏览器试玩世界频道，观察 10 秒冷却、频道噪声与“组队/首领喊话”的实际
   使用频率；按数据决定是否加等级门槛、频道开关或内容化冷却。
2. 世界频道为后续运营公告、首领提醒与交易喊话提供通道；公告仍应走受控系统
   消息，不开放玩家发全服公告。
3. 继续 Alpha 0.3 硬门禁：5 人试玩、30 天留存与远端 CI 首次结果。
