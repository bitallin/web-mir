# Alpha 0.3 S10-A：PvP 击杀战绩、轻量荣誉与击杀/首领榜

- 日期：2026-11-29
- ADR：`docs/ADR/ADR-058-pvp-kill-records-honour-and-combat-boards.md`
- 证据目录：`docs/phase-reports/alpha-03/pvp-record/`
- 数据库迁移：`0017`（角色 PvP/首领计数与索引）
- 内容 Release：`2026.11.29.1`（新增 `rules.pvp`；发布/激活结果见 §5）
- 协议版本：不变（`ranking.list` 的 board 枚举为加法扩展）

## 1. 目标

Alpha 0.3 的玩法范围要求“PK 与竞争：决斗开关、野外 PK 奖励/惩罚（先做轻度：
击杀获得少量荣誉，不爆装）；排行榜（等级/击杀/Boss）”。此前野外 PvP 只有
即时广播，没有持久战绩；排行榜只有等级/财富/行会。本轮补上：

1. 服务端权威的 PvP 击杀/死亡记录与轻量荣誉；
2. 世界首领与副本首领的击杀计数；
3. 区服击杀榜与首领榜，以及客户端面板。

荣誉是非消耗声望分，当前不进入经济；它给 PK 一个即时反馈与长期目标，同时
为将来的荣誉兑换留出接口。

## 2. 实际改动

1. **契约（`packages/contracts`）**
   - `RANKING_BOARDS` 增加 `pvp` 与 `boss`；新增
     `pvpRankingSnapshotSchema` / `bossRankingSnapshotSchema` 并入判别联合。
   - `rankingPlayerEntrySchema` / `rankingPlayerSelfSchema` 增加可选
     `deaths`、`honor`（只由击杀榜携带，加法字段）。
   - `pvpRuleSchema`（`honorPerKill`、`honorLevelGap`）与
     `DEFAULT_PVP_HONOR_LEVEL_GAP = 10`；`assetCommandKind` 增加
     `pvp_kill_record`。
2. **内容（`packages/content-schema`）**
   - 基线内容增加 `rules.pvp = { honorPerKill: 10, honorLevelGap: 10 }`。
   - 校验：荣誉为 0 或等级差 > 20 时 warning；负数/越界由 schema 直接拒绝。
   - 规则节整体可选，历史 Release 的 checksum 与行为不变（EL-004）。
3. **持久化（`packages/persistence`）**
   - `characters` 增加 `pvp_kills`、`pvp_deaths`、`honor`、`boss_kills`
     （非空、默认 0）与 `(realm_id, pvp_kills)`、`(realm_id, boss_kills)`
     索引；迁移 `0017`。
   - 新增 `listPvpRanking`/`countPvpRankingAhead`、`listBossRanking`/
     `countBossRankingAhead`。击杀榜按击杀、荣誉、角色 id 稳定排序；首领榜
     按首领击杀、角色 id 排序；两者只读、区服隔离。
4. **应用（`packages/game-application`）**
   - `AssetService.recordPvpKill`：按 id 升序锁定击杀者与受害者两行，幂等键
     `pvp:<deathId>`；按内容等级差决定是否计入击杀与荣誉；`pvp_deaths`
     无条件 +1。返回是否计入、荣誉增量与双方最新计数。
   - `grantKillReward`：读取内容中 `monster.boss === true` 时，在同一事务里
     `boss_kills + 1`；回滚或重放都不会移动计数。
   - `RankingService.pvpBoard` / `bossBoard`：没有有效计数时 `self` 为 null；
     有计数时用与列表完全一致的排序计算本人名次。
5. **服务端（`apps/game-server`）**
   - 死亡事件区分玩家击杀后，经资产队列调用 `recordPvpKill`，带重试；提交
     成功后向击杀者发送“击败 X，获得 N 点荣誉”，失败只记日志并计资产失败。
   - `ranking.list` 的 board 分派增加 pvp/boss；榜单仍合并在线状态、由服务端
     构建。
6. **客户端（`apps/game-web`）**
   - 排行榜增加「击杀」「首领」标签；击杀榜显示“X 击杀 · Y 阵亡”，本人行
     显示名次、击杀、阵亡与荣誉；首领榜显示“X 次首领击杀”；无记录时提示
     尚未上榜。说明文字说明有效击杀的等级边界。
7. **测试**
   - 契约：五张榜命令、PvP/首领快照与可选字段、负死亡数拒绝。
   - 内容：`rules.pvp` 越界拒绝与“荣誉为 0 / 等级差过大”两条 warning。
   - 应用集成（真实 PostgreSQL）：计入击杀 + 荣誉、幂等重放、等级差外只记
     死亡、自我击杀拒绝、首领计数只加一次且普通击杀不加；两张榜的排序、
     并列 id 决胜、区服隔离与本人名次/未上榜。
   - 服务端集成（真实 PostgreSQL + Room）：真实 PvP 击杀后写入击杀/荣誉/
     死亡，并收到荣誉提示；世界首领击杀后 `boss_kills = 1`。
   - 浏览器 E2E：野外双人 PvP 击杀后，击杀者收到荣誉提示，击杀榜显示
     “1 击杀 · 10 荣誉”，首领榜显示尚未有首领击杀。
8. **文档**：ADR-058、本报告、状态、日志、债务、执行计划与演进记录同步。

## 3. 设计要点

- **计数在提交时定义，不在读取时推断**：击杀是否有效、荣誉多少，都在资产
  事务内按固定内容 Release 决定；榜单只读已提交的列，不做二次过滤。
- **等级边界是写入门槛**：低等级小号不能给高等级角色刷榜；死亡仍被记录，
  因此受害者不会被“白死”。
- **与奖励事务同源**：首领计数、击杀奖励、任务推进共享同一事务与幂等引用；
  不会出现“奖励给了但榜没动”或反之。
- **榜单纯投影**：没有请求路径写库、没有缓存总量、没有客户端参与的排序；
  本人名次与列表共用同一 order by，避免列表和名次不一致。
- **荣誉暂不进入经济**：没有商店、没有掉落、没有交易；在数值校准与防刷
  增强（TD-ECO-15）之前，它不会改变金币/物品的产出与消耗。

## 4. 已知限制

1. 荣誉没有消耗端；`honorPerKill = 10`、`honorLevelGap = 10` 是第一版估算。
2. 只按等级差防刷；同一对高等级角色仍可互刷，没有账号级检测或同一受害者
   衰减（TD-ECO-15）。
3. 首领计数只有总数，不区分首领，也没有首杀/赛季记录（TD-ECO-09 剩余）。
4. 击杀者在死亡事件处理时已离开房间则不记录，与击杀奖励的归属规则一致。

## 5. 验证

- 单元/集成：102 个文件、**790 个测试**通过（新增 8：契约 1、内容 1、应用
  集成 4、榜单集成 2）；新增的 PvP Room 集成断言与首领计数断言包含在既有
  `pvp.integration.test.ts` / `boss.integration.test.ts` 中。
- 格式/lint/类型/构建：`pnpm exec prettier --check`（新增文件）、`pnpm lint`、
  `pnpm typecheck`、`pnpm build` 通过（本容器 Node v24.22.2）。
- 浏览器 E2E：新增/扩展的 `tests/e2e/pvp.spec.ts` 3/3 通过；排行界面
  `tests/e2e/ranking.spec.ts` 1/1 通过。全量结果见下方补记。
- 迁移：`0017` 已应用到开发库与一次性测试库；四个计数列默认 0，检查约束
  拒绝负值。
- 内容：`2026.11.29.1`（checksum `3712108b…`，新增 `rules.pvp`）；发布/激活
  与 Game Server 刷新记录见下方补记。
- 容量 sanity、资产不变量与 8584 实测：见下方补记。

### 补记：全量 E2E 与测试稳定性

首轮全量（2 worker）为 49 通过 / 3 失败 / 11 未运行，三个失败都定位到测试
环境或测试顺序，不是产品链路：

1. `classes.spec.ts` 的基础攻击片段用例在共享野外刷点被其他 spec 引走/击杀后
   等不到 `attack` 片段。改为该用例使用开发专用的
   `?fresh=1&freshTransfer=1` 创建独立地图 Room；断言不变。
2. `multiplayer.spec.ts` 的 250ms 可见性断言分别测到 253ms/319ms。会话开始前
   遗留的旧开发栈（`pnpm dev`，旧代码）仍在运行并与 E2E 栈竞争 CPU；停止旧
   栈后该用例单跑通过。没有修改阈值。
3. 新加的排行榜交互放在复活断言之前，延迟了“受害者满血复活”的采样窗口。
   把荣誉提示与排行榜断言移动到所有战斗状态断言之后。

三组用例单跑 **18/18** 通过。最终全量 **63/63** 通过（7.8 分钟，2 worker）。

### 补记：开发栈、内容与容量

- 开发栈：会话开始前遗留的旧 `pnpm dev`（旧代码）已停止；84–87 于 08:49
  重启到 S10-A 代码，并在 `pnpm verify` 后于 09:14 再次重启（Vite 84/85、
  Control API 86、Game Server 87），四个服务健康检查通过。
- 内容：`2026.11.29.1` 发布并激活（checksum `3712108b…`，`added=1`，
  校验 valid、0 error / 0 warning）；Game Server 在 08:49:33 确认
  `content release refreshed`，新 Room 使用该版本。
- 容量：50 人 × 2 分钟 50/50 加入、接受率 98.5%、197 击杀、0 资产失败；
  tick p50 1.49ms / p95 **4.6ms** / p99 5.18ms / max 6.48ms；资产事务
  p95 57.06ms（`pvp-record/load-50p2a.json`）。
- 资产不变量：7/7 为 0（`pvp-record/database-invariants.txt`）。
- 8584 实测：真实 Chromium 新角色打开排行榜，「击杀」显示“还没有击杀记录，
  击败其他玩家后上榜”、“首领”显示“还没有首领击杀记录”，新标签不影响
  游戏区；截图 `pvp-record/dev-8584-kill-board.png`。
