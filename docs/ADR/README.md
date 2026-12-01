# Architecture Decision Records

架构决策记录（ADR）用于记录重要技术选择、替代方案和调整条件。任何 Agent 不得
默默改变架构；先新增或更新 ADR，再修改实现和基线文档。

| ADR                                                                            | 决策                                     | 状态                  |
| ------------------------------------------------------------------------------ | ---------------------------------------- | --------------------- |
| [ADR-001](ADR-001-web-first-phaser.md)                                         | Web-first 2D / 伪等距，Phaser 4          | Accepted              |
| [ADR-002](ADR-002-react-hud.md)                                                | React DOM UI + Phaser Canvas             | Accepted              |
| [ADR-003](ADR-003-room-per-map-instance.md)                                    | 一个地图实例一个 Colyseus Room           | Accepted              |
| [ADR-004](ADR-004-server-authoritative.md)                                     | 服务端权威模拟                           | Accepted              |
| [ADR-005](ADR-005-postgres-source-of-truth.md)                                 | PostgreSQL 为持久事实来源                | Accepted              |
| [ADR-006](ADR-006-redis-scale-phase.md)                                        | Redis 仅在多进程协调阶段启用             | Accepted              |
| [ADR-007](ADR-007-modular-monolith.md)                                         | 模块化单体，不先做微服务                 | Accepted              |
| [ADR-008](ADR-008-fixed-room-content.md)                                       | 固定 Room 内容版本，不原地热改地图       | Accepted              |
| [ADR-009](ADR-009-transactional-assets.md)                                     | 关键资产事务化，tick 与 IO 分离          | Accepted              |
| [ADR-010](ADR-010-no-event-sourcing.md)                                        | 不做完整 Event Sourcing                  | Accepted              |
| [ADR-011](ADR-011-effect-dsl-whitelist.md)                                     | 后台 Effect DSL 白名单，不执行任意脚本   | Accepted              |
| [ADR-012](ADR-012-ai-ops-deferred.md)                                          | AI Ops 后置，先只读                      | Accepted              |
| [ADR-013](ADR-013-package-realization.md)                                      | 按真实消费者创建包，不预建空壳           | Accepted              |
| [ADR-014](ADR-014-toolchain-pinning.md)                                        | Node 26 / TypeScript 5.9.3 / 精确依赖    | Accepted              |
| [ADR-015](ADR-015-developer-identity.md)                                       | 阶段 1 临时开发身份与重连凭据            | Superseded by ADR-017 |
| [ADR-016](ADR-016-phase1-movement-model.md)                                    | 阶段 1 权威移动模型与技术测试地图        | Accepted              |
| [ADR-017](ADR-017-accounts-sessions-game-tickets.md)                           | 账号会话、一次性游戏票据与角色租约       | Accepted              |
| [ADR-018](ADR-018-phase3-map-runtime-aoi-transfer.md)                          | 阶段 3 地图运行时、AOI 与传送            | Accepted              |
| [ADR-019](ADR-019-phase4-combat-domain.md)                                     | 阶段 4 战斗领域与怪物运行时              | Accepted              |
| [ADR-020](ADR-020-phase5-asset-economy.md)                                     | 阶段 5 资产模型与事务化经济              | Accepted              |
| [ADR-021](ADR-021-phase6-pvp-safe-zone-chat.md)                                | 阶段 6 服务端 PvP、安全区与聊天治理      | Accepted              |
| [ADR-022](ADR-022-phase7-admin-console-outbox-content-releases.md)             | 阶段 7 运营后台、Outbox 与内容发布       | Accepted              |
| [ADR-023](ADR-023-phase8-production-observability-recovery.md)                 | 阶段 8 生产部署、可观测性与恢复演练      | Accepted              |
| [ADR-024](ADR-024-phase9-test-isolation-network-observability.md)              | 测试数据隔离与 WebSocket 连接指标        | Accepted              |
| [ADR-025](ADR-025-alpha01-auto-attack-event-routing-and-room-decomposition.md) | Alpha 0.1 自动攻击、事件路由与 Room 拆分 | Accepted              |
| [ADR-026](ADR-026-town-merchant-and-gold-sink.md)                              | 主城杂货商、物品价格内容化与金币消耗端   | Accepted              |
| [ADR-027](ADR-027-server-authoritative-mana-regeneration.md)                   | 服务端权威、内容驱动的法力回复           | Accepted              |
| [ADR-028](ADR-028-damage-over-time-and-shield-effects.md)                      | 持续伤害与护盾效果、技能解锁顺序         | Accepted              |
| [ADR-029](ADR-029-character-animation-clips.md)                                | 角色外观与动画片段由资源 manifest 描述   | Accepted              |
| [ADR-030](ADR-030-monster-windup-and-telegraph.md)                             | 怪物攻击前摇与扑击预警                   | Accepted              |
| [ADR-031](ADR-031-death-cost-and-respawn-content.md)                           | 死亡代价、新手保护与复活点内容化         | Accepted              |
| [ADR-032](ADR-032-equipment-tiers-quality-and-comparison.md)                   | 装备成长线、稀有品质与背包对比           | Accepted              |
| [ADR-033](ADR-033-item-icon-atlas-and-quality-presentation.md)                 | 物品图标由资源 manifest 提供             | Accepted              |
| [ADR-034](ADR-034-content-driven-quest-chain.md)                               | 内容驱动任务链、事务进度与交付           | Accepted              |
| [ADR-035](ADR-035-party-membership-and-shared-kill-experience.md)              | 队伍成员、共享击杀经验与掉落归属         | Accepted              |
| [ADR-036](ADR-036-process-wide-party-service.md)                               | 队伍提升为进程级服务，过图保留           | Accepted              |
| [ADR-037](ADR-037-world-boss-and-enrage-phase.md)                              | 世界首领、二阶段狂暴与地图公告           | Accepted              |
| [ADR-038](ADR-038-daily-repeatable-quests.md)                                  | 内容驱动的每日任务与周期键               | Accepted              |
| [ADR-039](ADR-039-one-click-quest-guidance.md)                                 | 一键任务导航、自动战斗与自动返回         | Accepted              |
| [ADR-040](ADR-040-collect-quest-objectives.md)                                 | 收集类任务目标、背包进度与交物交付       | Accepted              |
| [ADR-041](ADR-041-monster-claims-and-smart-loot-pickup.md)                     | 怪物归属、自动拾取、争夺掉落与一键走近   | Accepted              |
| [ADR-042](ADR-042-arrival-quest-objectives.md)                                 | 到达类任务目标与权威位置判定             | Accepted              |
| [ADR-043](ADR-043-eight-way-movement-and-keyboard-controls.md)                 | 八方向移动、斜向不切角与键盘操作         | Accepted              |
| [ADR-044](ADR-044-party-management-and-chat.md)                                | 队伍移交/踢人、队伍聊天与跨图投递        | Accepted              |
| [ADR-045](ADR-045-friends-presence-and-friend-invites.md)                      | 好友关系、在线状态与好友跨图组队邀请     | Accepted              |
| [ADR-046](ADR-046-player-directory-and-friend-whispers.md)                     | 进程级在线目录、好友私聊与跨图投递       | Accepted              |
| [ADR-047](ADR-047-party-presence-markers-and-recent-teammates.md)              | 队伍世界标记、最近同玩与跨图邀请授权     | Accepted              |
| [ADR-048](ADR-048-guilds-persistence-roles-and-chat.md)                        | 行会持久化、权限与行会频道               | Accepted              |
| [ADR-049](ADR-049-guild-directory-and-join-applications.md)                    | 行会目录与入会申请                       | Accepted              |
| [ADR-050](ADR-050-face-to-face-player-trading.md)                              | 面对面玩家交易                           | Accepted              |
| [ADR-051](ADR-051-instanced-dungeons-and-dynamic-rooms.md)                     | 按队伍动态创建副本实例                   | Accepted              |
| [ADR-052](ADR-052-dungeon-daily-entries-and-clear-rewards.md)                  | 副本的每日次数与通关奖励                 | Accepted              |
| [ADR-053](ADR-053-realm-rankings-read-only-projections.md)                     | 区服排行榜的只读投影                     | Accepted              |
| [ADR-054](ADR-054-gear-enhancement-levels-and-costs.md)                        | 装备强化的实例等级、确定性升级与成本     | Accepted              |
| [ADR-055](ADR-055-server-owned-auto-combat-skill-rotation.md)                  | 自动战斗中的服务端技能循环               | Accepted              |
| [ADR-056](ADR-056-server-owned-auto-potion.md)                                 | 自动战斗中的服务端喝药与资源保护         | Accepted              |
| [ADR-057](ADR-057-dungeon-seats-and-reconnect-routing.md)                      | 副本座位预留与断线回填路由               | Accepted              |
| [ADR-058](ADR-058-pvp-kill-records-honour-and-combat-boards.md)                | PvP 击杀战绩、轻量荣誉与击杀/首领榜      | Accepted              |
| [ADR-059](ADR-059-honour-vendor-and-diminishing-returns.md)                    | 荣誉商店、同目标递减与荣誉流水           | Accepted              |
| [ADR-060](ADR-060-party-kill-quest-credit.md)                                  | 队伍助攻计入击杀任务进度                 | Accepted              |
| [ADR-061](ADR-061-town-auction-house-escrow-and-settlement.md)                 | 主城拍卖行、托管容器与原子结算           | Accepted              |
| [ADR-062](ADR-062-town-mailbox-and-offline-delivery.md)                        | 主城邮箱、离线投递与拍卖到期归还         | Accepted              |
| [ADR-063](ADR-063-player-to-player-mail.md)                                    | 玩家对玩家邮件与异步资产投递             | Accepted              |
| [ADR-064](ADR-064-auction-bids-and-settlement.md)                              | 拍卖行竞价、金币托管与到期自动结算       | Accepted              |
| [ADR-065](ADR-065-eight-direction-character-animation.md)                      | 角色采用八方向动画与传奇式方向布局       | Accepted              |
| [ADR-066](ADR-066-blender-to-2d-pipeline-and-higher-resolution-frames.md)      | Blender→2D 管线与更大帧尺寸              | Accepted              |
| [ADR-067](ADR-067-classic-mir-modern-quality-and-layered-sprite-durability.md) | 美术方向与分层精灵合成                   | Accepted              |
| [ADR-068](ADR-068-public-equipment-appearance-for-layered-sprites.md)          | 公开外观摘要驱动分层精灵                 | Accepted              |
| [ADR-069](ADR-069-widen-character-atlas-to-32-columns.md)                      | 角色图集扩到 32 列                       | Accepted              |
| [ADR-070](ADR-070-code-painted-world-art.md)                                   | 地表、道具与建筑改为代码绘制             | Accepted              |
| [ADR-071](ADR-071-professional-art-production-system-and-warrior-v4.md)        | 专业美术生产体系与战士 v4                | Accepted              |
| [ADR-072](ADR-072-public-appearance-projection-v1.md)                          | 公开外观投影 v1（护甲套装 + 武器）       | Accepted              |
| [ADR-073](ADR-073-ai-image-boundary-in-art-production.md)                      | AI 图像边界：设计目标，不是帧工厂        | Accepted              |
| [ADR-074](ADR-074-shared-base-body-appearance.md)                              | 所有职业共享基础裸身外观                 | Accepted              |
| [ADR-075](ADR-075-class-equipment-appearance-projection.md)                    | 按职业投影装备外观（法师袍与法杖 v1）    | Accepted              |

模板：[ADR-000-template.md](ADR-000-template.md)
