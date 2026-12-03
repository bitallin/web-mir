# Web Legend 项目状态

> 更新日期：2026-12-03
> 维护规则：每个重要任务或阶段结束后更新；阶段门禁未通过不得标记完成。
> **本文件是新会话恢复项目上下文的唯一权威入口。**

## 会话入口（先读这里）

### 当前状态

- **仓库清理（2026-12-03）**：删除项目级 Skills `wl-art-direction`、
  `wl-game-asset-pipeline`、`wl-game-experience-review`、`wl-visual-game-qa`
  （共 16 个文件）；第三方 17 个 2D 资产 Skills 保留。历史 WORKLOG/ADR/阶段
  报告中的引用保持原样；`docs/ART_DIRECTION.md` 与 `docs/skills-research/`
  中的活链接待项目负责人决定是否清理。
- **版本/阶段**：Alpha 0.6「美术生产体系」切片 4——法师装备层与按职业外观
  投影已交付（ADR-075；`pnpm art:qa:mage` PASS；**人类美术评审仍未完成**）。
  方向仍为 **Classic Mir · Modern Quality**（ADR-067/071/073/074/075）。
- **最新切片（2026-12-01，法师袍与法杖 v1）**：修复「法师/道士穿装备仍裸身」
  的可见缺口。`appearanceFor` 改为职业感知——战士读物品 `appearanceSet`，
  其余职业读 `classes[classId].appearance.set`，只装备武器仍挂
  `base_underwear`。新增 `hero_mage_v4_armor_robe`（长袍 + 宽袖 + 布鞋 +
  内衬裤）、`_helm_hat`（尖帽）、`_weapon_staff`（木杖 + 冷蓝法球 + 符坠），
  `body` 槽指向 `hero_base_v1_body`；`MAGE_PALETTE` 锁定调色板、硬 alpha、
  3×3 中值、冷墨线，脚底锚点直接读 base 源图；九件法师武器共用
  `mage_staff` 杖型。QA：南向高 83%、宽 64%、亮度中值 80、色相簇 3；
  manifest `alpha0.15.0`，四图重编译；单测 **881/881**、E2E `equipment`
  2/2（含法师四图层）；证据 `docs/phase-reports/alpha-06/mage-gear/`、ADR-075。
  提交 `3935775`、`592fe88` 已推送。开发栈 84–87 已重启到本切片代码，内容
  `2026.12.01.1`（checksum `991b9ea2…`，变更 10）已发布并激活；8584 真实
  Chromium 实测法师四图层（body / armor_robe / helm_hat / weapon_staff）且
  无页面错误，证据 `docs/phase-reports/alpha-06/mage-gear/ingame-dev-*.png`。
- **上一新切片（2026-12-01，共享基础裸身 · Classic Mir）**：新增
  `hero_base_v1_body`（8 方向 × 36 帧，`80×96`；古铜肤色、深蓝缠腰布/腰带、
  短发包 + 发髻；无盔甲、武器、披风、头盔、靴子或手套）。先出
  CLASSIC/HEAVY/LEAN/RETRO 四方向 8 方向全集对比，产品选择 **CLASSIC**；
  构建加入 24 色锁定、硬 alpha、3×3 中值与 1px 墨线。`classSheets` 三职业
  统一切到 base，无装备默认裸身；新增 `base_underwear` 外观集、`--actor base`
  构建与 `art:qa:base` 门禁；服务端无装备不再回退职业套装，武器可单独挂在
  裸身。QA：南向高 79%、亮度中值 138、色相簇 3；manifest `alpha0.14.0`；
  单测 880/880、相关 E2E 10/10；证据
  `docs/phase-reports/alpha-06/base-body/` 与 `base-variants/`、ADR-074。
- **上一新切片（2026-12-01，战士 v5）**：钢/绯红/金/皮革材质分区、头 + 盔缩放
  0.9、手写 walk/run 关键姿势、矢状面过顶下劈、世界光修正；`buildCharacter.ts
  --actor v4|v5` 与逐方向脚底锚点；新增 `pnpm art:qa`（比例/明度/色相/运动/
  锚点）与 `pnpm art:sheet`。门禁：s 方向亮度中值 49→73、色相簇 3→5、walk
  唯一帧 3/6→6/6、walk 最小块级运动 0→84；全量 3168 帧 968 秒；单测
  880/880、E2E classes/equipment/combatSample 11/11。manifest `alpha0.13.0`
  （v4 保留回滚）。证据：`docs/phase-reports/alpha-06/warrior-v5/`、ADR-073。
- **更早切片（2026-12-01，AI 美术设施实测）**：ComfyUI 概念阶段打通并固化。
  直连 HTTP（`COMFYUI_URL=http://10.30.0.23:8783`）提交仓库内工作流，7–11 秒
  产出 1024² 概念图；新增 `content/assets/comfy/`（客户端、图变换、两份已验证
  工作流）、`pnpm art:concepts`、`content/assets/concepts/`（6 张概念 +
  `manifest.json` 溯源）；`docs/AI_ART_PIPELINE.md` 记录能力矩阵、已验证配方
  与失败配方。**编辑与透明背景均实测可用**：参考图 + 描述目标画面可保留布局
  改时段；竖构图 768×1152 直接输出 PNG RGBA。提示词写成「保持布局不变」会让
  模型原样重建（v1.0 误判根因）。Blender MCP 实测：单卡 0.81 秒/帧
  （320×384/16spp），8 卡全开 OOM，正式渲染仍走 headless。仍缺分层检查点、
  ControlNet、放大与 LoRA（TD-CLI-59）。证据：
  `docs/phase-reports/alpha-06/ai-art-pipeline/`。
- **本轮里程碑（2026-12-01，战士 v4）**：Blender 4.5 studio（单一相机/骨架/
  36 帧姿势库）+ 11 个分件（body、cape×2、armor×2、helm×2、weapon×2、
  shield×2）；运行时帧加宽到 **80×96**（源 320×384，图集 2880×768）；
  `run`/`skill` 片段；服务端公开 `appearanceSet`/`weaponAppearance`，
  换装后他人可见；manifest `alpha0.12.0`，四张地图重编译。
  `pnpm lint/typecheck/test/build` 全绿（**880/880** 测试）；E2E
  `equipment` 1/1、`classes` 5/5、`combatSample` 5/5。
  证据：`docs/phase-reports/alpha-06/warrior-v4/`、ADR-071/072、
  `docs/ART_PIPELINE.md`、`docs/ART_ASSET_SPEC.md`；提交 `6056d35`。
- **上一里程碑（2026-11-30）**：Alpha 0.5 世界美术重做（66 地表/14 道具/
  6 建筑，manifest alpha0.11.0）与战士 v3 分层母版。
- **美术基准**：`docs/ART_BASELINE.md` 用 Mir 1.5/3.0 源码常量确认普攻 6 帧、
  死亡 4 帧、方向枚举与武器前后规则；v4 帧表 idle 4 / walk 6 / run 6 /
  attack 6 / skill 6 / hurt 2 / death 6；含盔约 1:5.1。
- **下一步最高优先级**：① 产品负责人评审战士 v5、base body 与法师袍的
  1×/3× contact sheet 与实机截图（**未评审前不批量扩展**）；② 决定 1280×720
  下角色约 60px 是否偏小（相机缩放是产品决策）；③ 道士装备层（窄身道袍、
  头带 + 飘带、细长直剑 + 符纸），复用法师图层与门禁写法，补
  `art:qa:taoist`；④ 纹理内存（14×2880×768 ≈
  123MB）与低端设备实测；⑤ 双人换装真实浏览器用例（当前由服务端投影测试
  覆盖）；⑥ 怪物母版（slime/wolf/guard，攻击 10 帧前摇；`monster-forest-wolf-v3`
  概念已备）；⑦ 法师护甲/武器按品质换色或另建母版、头盔/盾牌独立装备槽与
  技能级特效；⑧ 以战士 v5 与 `art:qa` 为试点，试用已安装的 17 个第三方
  2D 资产 Skills（来源与边界见 `.claude/skills/THIRD_PARTY.md`）；
  ⑨ 把旧 `warrior_crimson/azure` 的 body 引用切到 `hero_base_v1_body`。
- **已知缺口**：头盔/盾牌随护甲套装，不能单独更换（ADR-072 §2.4）；道士
  无装备层（仍为共享裸身），怪物部分仍为 v2 母版；法师所有护甲等级共用一套
  袍型、九件法杖共用一套杖型；旧战士套装仍绑定 `hero_warrior_v5_body`；
  base 仍是渲染母版而非手绘像素；树冠程序化（TD-CLI-51）；
  建筑无内部；死亡为紧凑跪倒/蜷缩而非俯卧（TD-CLI-49）；ComfyUI 只有
  Qwen 2.1 Turbo 一个模型，无分层/ControlNet/放大/LoRA（TD-CLI-59）；
  概念图尚未走人类评审（TD-CLI-60）；全量 E2E 未重跑（仅相关 3 个 spec）。
- **上一切片（Alpha 0.4 体验切片 1）**：世界/角色/HUD 品质基线 + Blender→2D
  资产管线已完成。Alpha 0.3 S15-A“拍卖行竞价与到期自动
  结算”及以下功能切片已完成。S1 组队、
  S2 世界首领、S3-A 每日任务、S3-B 一键流程、S3-C 十步主线、S3-D1 收集任务、
  S3-D2 到达任务、S3-E 归属与拾取、S3-M 八方向移动、S4-A 队伍社交、S4-B
  好友与聊天标准布局、S4-C 好友私聊与在线目录、S4-C2 聊天体验、S4-D 到达
  目标世界标记、S4-E 队伍标记与最近同玩、S5-A 行会最小闭环、S5-B 行会目录与
  申请、S5-C 面对面交易、S6-A 三人副本、S6-B 副本日常化、S7-A 区服排行榜、
  S7-B 经济与容量门禁、S8-A 装备强化、S8-B 自动战斗技能循环、S8-C 自动战斗
  喝药、S9-A 副本断线回填、S10-A PvP 击杀战绩与竞技榜、S10-B 荣誉商店与
  防刷、S11-A 队伍任务助攻、S12-A 主城拍卖行、S12-B 世界频道、S13-A 主城
  邮箱、S13-B 玩家邮件、S14-A 拍卖行浏览、S15-A 拍卖行竞价、八方向角色表现、
  战斗样板 v1、移动手感修复与 Alpha 0.2 的 S1–S4-G 均已交付。
- **最近里程碑**：Alpha 0.4 体验切片 1（2026-11-30）——正式美术切换到
  **Blender 建模/骨骼动画/离屏 2:1 渲染 → 确定性 2D 构建**（ADR-066）。战士、
  法师、道士（均 64×96）、森林狼 96×80、野地史莱姆 64×64 进入运行时；地表改为程序化材质的
  无缝 64×32 菱形图块；树/灌木/岩石/断柱 128×192 道具；战斗特效改为缓存
  纹理（新月弧/爆点/冲击环/火花）并加强震屏；HUD 皮肤 v2（玩家卡 326×187）。
  manifest 升到 `alpha0.8.0`，四张地图重编译；`pnpm lint/typecheck/build`
  通过，单测 871/874（2 个 manifest 断言随资源更新，1 个已知拍卖时序偶发），
  `hud.spec` 与 `combatSample.spec` 各 4/4。证据：
  `docs/phase-reports/alpha-04/EXPERIENCE_QUALITY_ASSESSMENT.md`、
  `docs/phase-reports/alpha-04/EXPERIENCE_SLICE_01_REPORT.md`、
  `docs/phase-reports/alpha-04/step-*/`、`content/assets/PROVENANCE.md`。
- **正在工作**：体验切片 1 已交付；三职业、森林狼与史莱姆均使用同一管线的
  正式图集。下一优先级是主城建筑体块、地图边缘处理与技能级特效映射，以及
  三职业动作语言差异。拍卖行竞价与多人玩法的真人试玩仍待反馈，但不再是
  当前最高优先级。
- **最近提交**：三职业统一 `7667a94`、体验切片 1 `61b3a2e`；此前为道士母版
  `3315c0d`、法师母版 `c8e781d`、表现层可插拔 `de5dd65`、战斗样板 `09463e9`、
  八方向 `ed7151d`、S15-A `af76f2b`。
- **未完成/阻塞**：5 人试玩与 30 天留存（Alpha 0.3 门禁，需真人数据）；远端
  CI 首次 verify/e2e（本环境无 gh）；竞价无保留价、加价幅度固定 1 金币、无
  防狙击延时、卖家可在有出价时下架（TD-ECO-19）；结算清扫是进程内定时器，
  多进程会重复扫描（TD-SRV-24）；邮箱转换/结算的容量检查不加收件人行锁、
  邮件无清理/归档（TD-DATA-16）、无分页/主动未读推送（TD-CLI-32）、无已发送
  列表/撤回/邮寄费/日限（TD-CLI-33）与正文过滤/举报（TD-CLI-34）；世界频道
  的噪声、10 秒冷却与等级门槛试玩校准（TD-CLI-31）、多进程 fanout 与历史/
  独立审核（TD-SRV-23）；助攻范围 12 格与任务节奏的试玩校准；收集任务仍以
  各自背包为准、不随队友击杀共享；自动战斗与喝药阈值、药水消耗的试玩校准
  （TD-ECO-12/13）、玩家级技能开关（TD-CLI-27）与偏好持久化（TD-CLI-28）；
  强化石产出与金币成本的试玩校准（TD-ECO-10）；副本门票与每周上限
  （TD-ECO-07 剩余）、进程重启/多进程下的实例注册与座位（TD-SRV-20 剩余）；
  交易税/历史/部分数量/黑名单（TD-ECO-06）；拍卖行品质/等级筛选（TD-CLI-29
  剩余）与费率/上限校准（TD-ECO-18）；被踢者定向提示、私聊离线消息/历史/
  黑名单；行会经济/职位/公告/搜索；首杀榜/赛季/榜单历史（TD-ECO-09 剩余）；
  荣誉价格/数值与同目标递减窗口的试玩校准、账号级防刷与异常击杀告警
  （TD-ECO-14/15 剩余）；铁匠 NPC 与强化动画/失败保护（TD-CLI-26）；正式
  美术与八方向角色帧（TD-CLI-13）；战斗样板的人类美术评审、1600×1000 证据、
  3 分钟连续观察与全量 E2E 结果确认。
- **已知问题**：详见 §7（副本实例与座位仅在进程内、重启丢失，空实例等待
  座位期间继续跑 tick、座位 TTL 未校准（TD-SRV-20/22）；副本次数与任务
  历史行无清理（TD-DATA-12/13）；`rules.dungeon` 未按副本区分（TD-ECO-08）；
  排行榜每次请求实时聚合、行会榜扫描全区服（TD-SRV-21）；行会榜无衰减且可
  被小号堆高（TD-ECO-09）；交易会话、行会邀请与在线名单、最近同玩、队伍/
  首领/怪物归属/在线状态均为进程内状态（TD-SRV-19/16/15/11/12/13）、行会
  聊天每条消息查询成员表（TD-SRV-17）、入会申请无过期与目录无分页/搜索
  （TD-SRV-18）、无归属标识、自动走近受地图/超时限制（TD-CLI-22/23）、开发
  库历史测试数据、后端不热重载、软件渲染下帧率低于 20Hz 时平滑度类 E2E 仍
  可能抖动、旧 Room 需重进才能使用新内容、收集任务不显示来源（TD-CLI-21）、
  自动战斗仍无技能级开关且药水偏好只在浏览器/会话（TD-CLI-27/28）、自动喝药
  在提交前角色倒下的极窄窗口可能消耗药水但不生效、队伍共享掉落改为兜底、
  助攻任务只覆盖击杀目标且限 12 格内存活在线队友（收集仍按各自背包）、过图
  仍重建 Phaser 场景、刷新页面仍丢聊天记录；强化石产出与成本未校准、强化后
  出售价不变（TD-ECO-10/11）；自动战斗与药水阈值未校准、药水消耗未纳入经济
  门禁（TD-ECO-12/13）；荣誉价格、每次 10/等级差 10 与递减窗口未校准
  （TD-ECO-14）；PvP 防刷已加同目标递减，但仍无账号级检测与异常击杀告警
  （TD-ECO-15）；荣誉商店固定 5 件商品、无赛季轮换；首领计数只有总数、无
  首杀/赛季；交易经济门禁只覆盖结算层；拍卖行过期列表由清扫/打开邮箱结算，
  竞价无保留价/加价固定 1 金币/无防狙击延时、卖家可带出价下架、结算扫描在
  单进程内重复（TD-ECO-19、TD-SRV-24），手续费/税率/在售上限/期限未校准、
  列表历史无归档（TD-ECO-18、TD-DATA-15）；邮箱无过期清理/归档、无分页、
  离线未读不主动推送（TD-DATA-16、TD-CLI-32）；玩家邮件无已发送列表/撤回/
  邮寄费/日限、容量检查不加收件人行锁（TD-CLI-33）、正文无过滤/举报/黑名单
  （TD-CLI-34）；部分 NPC 交互提示仍用子格距离（TD-CLI-30）；世界频道为
  进程内广播、无历史/独立审核、10 秒冷却未内容化（TD-SRV-23、TD-CLI-31）；
  本容器只有 Node v24.22.2，项目声明的 Node 26.13.1 安装不完整，门禁未在
  26 下复跑等）。
- **新增未完成/风险**：其余怪物仍为几何剪影（TD-CLI-36 剩余）；建筑/墙体
  仍为体块（TD-CLI-35 剩余）；死亡过渡、地图边缘、音频与阴影一致性
  （TD-CLI-39/40/41/42）；图集纹理内存上升约 4 倍，低端设备未实测
  （TD-CLI-43）；人类美术评审未完成。
- **下一步建议**：拉开三职业的动作语言差异（战士重击、法师举手施法、道士
  剑符并用）；随后主城建筑体块与 NPC 摊位/灯柱；再做技能级特效映射与音频；
  以上通过人工视觉评审后，再回到多人玩法试玩（竞价、组队任务、邮件）。
- **旧版功能试玩建议（保留）**：先在 8584 试玩竞价——对材料/装备出价、观察“被超过即退回”
  提示与金币刷新、切换「我的竞价」，再回填到期时间观察赢家/卖家邮箱结算；
  按反馈在 TD-ECO-19（保留价/加价幅度/防狙击/下架规则）、拍卖行品质等级筛选
  （TD-CLI-29 剩余）与拍卖费率校准（TD-ECO-18）之间选择；随后双浏览器试玩
  玩家邮件与离线寄信（观察「回城取信」、附件选择、回信与在线 toast），再在
  已发送列表/撤回/邮寄费（TD-CLI-33）、邮件分页/清理（TD-DATA-16）、正文
  过滤/举报（TD-CLI-34）之间选择 → 再试玩世界频道与拍卖费率（TD-CLI-31、
  TD-ECO-18）→ 接着双人试玩组队任务校准 12 格助攻范围与任务节奏；其余候选
  是三职业自动战斗与强化经济的数值校准、行会迭代、铁匠体验 → 正式美术、
  远端 CI 与 5 人/30 天真人验收。

### 新会话阅读顺序

1. `AGENTS.md`（硬性规则与会话规范）
2. 本文件（当前状态、门禁、风险、下一步）
3. `docs/EVOLUTION_LOG.md`（里程碑级决策与反思）
4. `docs/WORKLOG.md` 最近 1–2 条（任务级命令与结果）
5. `docs/PROJECT_ROADMAP.md` 与当前版本计划（`docs/ALPHA_03_EXECUTION_PLAN.md`）
6. `docs/TECHNICAL_DEBT.md`、相关 ADR、最近阶段报告
7. `git status`、`git log --oneline -10`

### 结束工作时必须更新

- 本文件的“会话入口”、阶段进度、风险、测试结果与下一步；
- `docs/WORKLOG.md`（追加，不覆盖）；
- `docs/EVOLUTION_LOG.md`（仅当产生里程碑级决策/复盘）；
- `docs/TECHNICAL_DEBT.md`（新增、关闭或调整债务）；
- 重要架构决策写入 `docs/ADR/`；经验写入 `docs/ENGINEERING_LEARNINGS.md`；
- 阶段/切片证据写入 `docs/phase-reports/<phase>/`。

### 文档地图

| 文档                           | 作用                                 |
| ------------------------------ | ------------------------------------ |
| `AGENTS.md`                    | 不可违反的工程与协作规则             |
| `PROJECT_STATUS.md`            | 唯一权威状态入口（本文件）           |
| `PRODUCT_VISION.md`            | 产品使命、支柱、体验循环、决策边界   |
| `PROJECT_ROADMAP.md`           | 版本路线与门禁                       |
| `ALPHA_04_EXECUTION_PLAN.md`   | 当前版本切片、验收与债务影响         |
| `ALPHA_03_EXECUTION_PLAN.md`   | 上一版本（功能基线）                 |
| `EVOLUTION_LOG.md`             | 里程碑级决策、结果与反思             |
| `WORKLOG.md`                   | 任务级命令、改动、测试输出（追加式） |
| `TECHNICAL_DEBT.md`            | 债务编号、证据、影响与处理版本       |
| `ENGINEERING_LEARNINGS.md`     | 有证据的可复用工程经验               |
| `ADR/`                         | 不可默默更改的架构决策               |
| `phase-reports/`               | 阶段/切片报告与截图、日志、指标证据  |
| `runbooks/`                    | 部署、恢复与演练手册                 |
| `skills-research/`             | 开源 GameDev Skills 评估与项目级体系 |
| `ART_DIRECTION.md`             | 视觉基线（2:1、八方向、调色板、HUD） |
| `PRESENTATION_ARCHITECTURE.md` | 素材/特效/UI 的可替换边界与回退规则  |
| `.claude/skills/`              | 第三方 2D 资产 Skills（17 个）       |

## 0. Alpha 0.2 切片 1：主城杂货商与经济闭环（2026-11-25）

**切片完成：玩家可用初始金币买药/护甲、出售材料与多余装备；金币/背包/账本
同事务；真实浏览器 E2E 通过。**

- 执行计划：`docs/ALPHA_02_EXECUTION_PLAN.md`
- 阶段报告：`docs/phase-reports/alpha-02/ALPHA_02_SHOP_REPORT.md`
- ADR：`docs/ADR/ADR-026-town-merchant-and-gold-sink.md`
- 证据：`docs/phase-reports/alpha-02/shop/`

关键结果：

1. 内容驱动价格（`buyPrice`/`sellPrice` 可选，旧 Release checksum 不变）；
   内容校验阻断“收购价 ≥ 出售价”的套利配置。
2. 新角色 50 金币启动资金；主城杂货商按 `npc role=merchant` 服务端校验距离。
3. 买卖复用资产事务、账本与幂等键；并发测试暴露并修复了资产命令死锁
   （统一先锁角色行再写幂等命令）。
4. 客户端商店面板（购买/出售）、距离提示、金币不足禁用；移除“阶段 6”标签。
5. 未验证：50 人容量回归、远端 CI、开发栈重启后的人工试玩。

## 0.1 Alpha 0.1 完成情况（2026-11-25）

**Alpha 0.1 工程目标完成：8 项 P1 全部关闭；345 个测试与 21 个浏览器 E2E
通过；50 人 10 分钟容量回归、恢复演练与资产不变量通过。**

- 阶段报告：`docs/phase-reports/alpha-01/ALPHA_01_REPORT.md`
- 执行计划：`docs/ALPHA_01_EXECUTION_PLAN.md`
- ADR：`docs/ADR/ADR-025-alpha01-auto-attack-event-routing-and-room-decomposition.md`
- 证据：`docs/phase-reports/alpha-01/`
- 债务：`docs/TECHNICAL_DEBT.md`（P1 清零；残余 Room 拆分为 TD-SRV-01b/P2）

关键结果：

1. E2E 使用专用数据库 `web_legend_e2e` 与端口 5184/5185/3086/2587；本地
   21/21 通过。CI e2e job 已补 PostgreSQL service 与连接串；本环境无法推送，
   远端 CI 首次执行仍需确认。
2. 自动攻击由服务端状态机驱动：一次锁定点击即可接近并持续攻击；服务端仍裁定
   冷却、射程、目标有效性与安全区。
3. 封禁/踢下线不再进入重连宽限；重连重新校验账号；内容发布/激活阻止删除玩家
   仍持有的物品模板；战斗事件按 AOI 与归属投递。
4. 击杀奖励按装备后属性持久化；过期掉落清理；checkpoint 绑定地图；资产幂等键
   加入角色。
5. 50 人 × 10 分钟：50/50 加入、接受率 99.1%、0 资产失败、tick p95 10.25ms
   （目标 10ms，高 0.25ms）、p99 16.08ms；稳态内存无持续增长。
6. `WorldMapRoom` 抽出 `SessionRegistry`/`CommandGuard`/`StateViewPublisher`；
   残余编排拆分明确为 TD-SRV-01b（Alpha 0.2）。

## 0.2 Alpha 0.2 S2 任务 1：服务端法力回复（2026-11-25）

**已完成：法力按职业每秒回复，服务端 tick 裁定，内容驱动，浏览器可见。**

- 报告：`docs/phase-reports/alpha-02/ALPHA_02_MANA_REPORT.md`
- ADR：`docs/ADR/ADR-027-server-authoritative-mana-regeneration.md`
- 基线：战士 1/秒、法师 3/秒、道士 2/秒；死亡不回复、复活回满、封顶。
- 同轮完成对 S1 的独立审查与 4 项修复（幂等键、数量钳制、目录容错、击杀奖励
  锁顺序），详见商店报告 §4.1。
- 未验证：50 人容量复跑、远端 CI；8584 商店已人工验证，法力回复待试玩。

## 0.3 交互修复：点击杂货商与内容发布（2026-11-26）

**已修复并在 8584 实测通过。**

- 根因一：开发栈 84–87 仍是 Alpha 0.1 后端，未下发商店目录；已重启。
- 根因二：场景 NPC 没有点击交互，只有 HUD 入口；已增加 NPC 命中检测与
  `interactNpc`：3 格内打开商店，太远提示“走近杂货商后再交易”。
- 根因三：发布含可选字段的 Release 时，diff 对 `undefined` 抛错导致 500；
  已修复并补测试。
- 已发布并激活内容 `2026.11.26.1`（checksum `e7cad61d…`）；用户当前页面若仍在
  旧 Room，需要刷新或返回角色重进。
- 证据：`tests/e2e/shop.spec.ts`（NPC 点击 + 远距提示）、`docs/WORKLOG.md`
  2026-11-26 条目、8584 实测截图。

## 0.4 Alpha 0.2 S2 任务 2：三职业等级技能与状态效果（2026-11-26）

**已完成：每职业 3 个技能（1/5/10 级解锁）、DoT 与护盾服务端权威实现、
技能栏顺序修复；单元/集成/浏览器 E2E 全部通过。**

- 报告：`docs/phase-reports/alpha-02/ALPHA_02_SKILLS_REPORT.md`
- ADR：`docs/ADR/ADR-028-damage-over-time-and-shield-effects.md`
- 内容：道士施毒术（DoT）、战士铁布衫、法师魔法盾；技能按等级/快捷键排序。
- DoT 跳伤在施法时确定、不消耗 RNG；护盾先吸收伤害；`shield` 事件与
  `hit.absorbed/periodic/skillId` 为加法扩展。
- 发现并修复：Release payload 存 `jsonb` 导致技能键序被重排（EL-018）。
- 发布并激活 `2026.11.26.2`（checksum `9fde5006…`，新增 6 个技能），
  激活时间 2026-11-26 09:07；新 Room 使用该版本。
- 未验证：8584 人工试玩、50 人容量复跑（进行中）、远端 CI、三套外观。

## 0.5 Alpha 0.2 S2 任务 3：三职业外观与动作（2026-11-26）

**已完成：三职业独立贴图与待机/行走/攻击/施法/受击/死亡片段，由服务端战斗
事件驱动；单元/集成 400 测试、30 个浏览器 E2E 全部通过。TD-CLI-06 关闭。**

- 报告：`docs/phase-reports/alpha-02/ALPHA_02_CLASS_APPEARANCE_REPORT.md`
- ADR：`docs/ADR/ADR-029-character-animation-clips.md`
- 资源：`content/assets/generateCharacters.ts` + 3 张 32×48 职业占位图；
  manifest 版本 `alpha0.2.1`，编译地图已更新 checksum。
- 契约：`assetCharacterSchema` 增加可选 `animations`（片段 → 列索引、帧时长、
  循环）；帧索引越界/重复会被拒绝。
- 客户端：按 `classId` 选贴图；纯函数状态机（死亡 > 一次性片段 > 行走 >
  待机）；攻击事件带 `skillId` 播放施法片段。
- E2E：`tests/e2e/classes.spec.ts` 5/5（三职业贴图与行走、战士普攻、道士施法）；
  证据 `docs/phase-reports/alpha-02/classes/`。
- 修复（`0f33401`）：PvP 复活后旁观者一直看到倒地。根因是客户端把死亡做成
  粘性标记，而 `respawn` 事件只发给复活者本人；改为死亡片段以快照 `alive`
  为准。`pvp.spec.ts` 增加旁观者/本人三方断言（旧实现下会失败），沉淀 EL-020。
- 未验证：8584 目视；已完成首次推送，远端 CI 结果待确认；正式美术属
  TD-CLI-13（S4）；容量回归未跑（本切片无服务端/协议/数据库路径变化）。

## 0.6 Alpha 0.2 S3 第一切片：怪物威胁与扑击预警（2026-11-26）

**已完成：远程/重甲/精英三类新怪物、服务端权威的扑击前摇与可闪避预警；
410 个单元/集成测试、31 个浏览器 E2E 全部通过；内容 `2026.11.26.3` 已激活。**

- 报告：`docs/phase-reports/alpha-02/ALPHA_02_MONSTER_THREAT_REPORT.md`
- ADR：`docs/ADR/ADR-030-monster-windup-and-telegraph.md`
- 怪物：毒牙蜘蛛（远程 3.2 格）、石甲守卫（生命 230/防御 10/移速 900）、
  白狼王（Lv6 精英，扑击前摇 900ms、闪避半径 1.5 格）；普通怪达到 4 种 + 精英。
- 机制：攻击开始时冻结怪物并广播 `telegraph`（落点/半径/落地时间）；落地 tick
  才掷命中与伤害；目标离开半径产生 `miss`；前摇不消耗 RNG。
- 客户端：红色预警圈 + 展开填充、目标日志提示与预警音效；`activeTelegraphs()`
  仅开发环境。占位造型区分新怪物。
- 内容：新增蛛腿/石甲核心/狼王毛皮与掉落；野外刷点 30 → 36（仍在 20–40 内）；
  地图重新编译。
- 部署：发布并激活 `2026.11.26.3`（checksum `bd54ce8c…`，新增 9 个内容实体）。
  旧 Release 因地图新刷点引用未覆盖的怪物而校验失败，服务器保留基线快照；
  激活后恢复。沉淀 EL-021 与 TD-OPS-18。
- 未验证：8584 人工试玩；远端 CI；死亡代价仍属 S3 后续切片。

## 0.7 体验修复：战斗 HUD 不再遮挡游戏画面（2026-11-26）

**已修复：用户试玩发现中央战斗面板盖住角色与战斗视野。目标/掉落/日志移到
右侧可收起的「战斗信息」栏，技能独立为底部居中技能坞；玩家列表内部滚动。**

- 报告：`docs/phase-reports/alpha-02/ALPHA_02_HUD_LAYOUT_FIX.md`
- 证据：`docs/phase-reports/alpha-02/hud/`（1280×720、1600×1000、收起态）
- 「战斗信息」标题栏提供收起/展开（`combat-info-toggle`）；收起后画面只剩
  小地图与技能坞。
- 修复回归中发现的问题：玩家列表溢出后会盖住下方战斗信息面板并拦截「攻击」
  按钮点击；现改为面板裁剪 + 列表内部滚动。
- 验证：410 单元/集成、31/31 E2E、构建与 lint/typecheck 全部通过。
- 未验证：≤860px 移动端布局（不在 MVP 范围）；完整 HUD 重排仍属 S4。

## 0.8 Alpha 0.2 S3 第二切片：死亡代价与复活点内容化（2026-11-26）

**已完成：PvE 死亡损失当前等级经验进度的 10%（不降级、10 级前保护），规则
内容化、资产事务幂等；复活点显式编译进地图。424 个单元/集成测试、31 个浏览器
E2E 全部通过；内容 `2026.11.26.4` 已激活。**

- 报告：`docs/phase-reports/alpha-02/ALPHA_02_DEATH_COST_REPORT.md`
- ADR：`docs/ADR/ADR-031-death-cost-and-respawn-content.md`
- 规则：内容 `rules.deathPenalty = { xpLossPermille: 100, protectBelowLevel: 10 }`；
  PvP 死亡维持无惩罚（ADR-021）。
- 事务：`AssetService.applyDeathPenalty` 先锁角色行、按死亡事件 ID 幂等；只改
  `exp`，不改 `level/hp/mp`；与击杀奖励共用串行资产队列。
- 服务端：命令死亡与 tick 死亡统一使用带 `eventId` 的线缆事件；扣减成功后发送
  `character.progress`，并向本人发送实际损失提示；受保护时提示新手保护。
- 客户端：角色面板“经验”下方显示 `-10% 经验 · 10 级前保护`；不自行计算扣减。
- 地图：两张地图的出生点标记 `respawn: true`，编译器至多接受一个标记；未标记
  地图回退第一个出生点。
- 内容与迁移：发布并激活 `2026.11.26.4`（checksum `7f6c6914…`，新增
  `rules.deathPenalty`）；迁移 `0006` 为内容 section 枚举增加 `rules`。
- 未验证：8584 真实死亡扣减（面板规则已实测；扣减由集成测试与 E2E 断言覆盖）、
  远端 CI。

## 0.9 Alpha 0.2 S4 切片 A：装备成长线、稀有品质与背包对比（2026-11-26）

**已完成：12 件分层装备（3/5/7 级武器、4/6/7 级护甲）、稀有品质、掉落分配、
商店上架、背包属性对比与整理。436 个单元/集成测试、32 个浏览器 E2E 全部通过；
内容 `2026.11.26.5` 已激活。**

- 报告：`docs/phase-reports/alpha-02/ALPHA_02_EQUIPMENT_REPORT.md`
- ADR：`docs/ADR/ADR-032-equipment-tiers-quality-and-comparison.md`
- 契约：`ItemContent.quality?: 'common' | 'rare'`（可选、无默认值，历史
  checksum 不变）；`ItemView.quality` 下发到客户端。
- 内容：装备从 5 件增至 17 件；森林狼掉 3 级武器、毒牙蜘蛛/石甲守卫掉 4–5 级
  护甲与 5 级武器、白狼王掉稀有武器与狼王皮甲；3 级武器与锁子甲上架商店。
- 校验：非装备设置品质为 error；装备无法获得为 warning（避免历史 Release
  在 `ContentStore` 加载时失效，EL-023）。
- 客户端：稀有描边/标签、装备“装备后/较当前 ±属性”、整理按钮（仅显示顺序）；
  背包、装备槽与商店共用 `itemStatLine` 显示全部属性（攻击/防御/生命/法力）；
  背包与商店面板互斥打开。
- 修复：`skills.spec.ts` 两个用例改用独立史莱姆刷点，消除共享世界实体假失败
  （TD-QA-11 缓解，未关闭）；商店仍覆盖顶部开关（TD-CLI-14）。
- 内容与迁移：发布并激活 `2026.11.26.5`（checksum `a0805598…`，新增 12、
  变更 4）；无数据库迁移。
- 未验证：稀有品质的浏览器表现（E2E 无法稳定获得稀有掉落）；8584 人工试玩；
  远端 CI。

## 0.10 Alpha 0.2 S4 切片 B：废墟区域与 8–10 级成长线（2026-11-26）

**已完成：第三张野外地图「残垣废墟」、8–10 级三种怪物、9–10 级装备、高等级
药水与商店消耗端。439 个单元/集成测试、33 个浏览器 E2E 全部通过；内容
`2026.11.26.6` 已激活。**

- 报告：`docs/phase-reports/alpha-02/ALPHA_02_RUINS_REPORT.md`
- 证据：`docs/phase-reports/alpha-02/ruins/`
- 地图：`ruined_fields` 48×36，`kind: wilds`（开放 PvP），29 刷点，出生/复活
  `(4,18)`，入口 7 格内无刷点；主城西北角 `(3,2)` 与废墟 `(3,18)` 双向传送。
- 怪物：骷髅武士 Lv8（420HP）、腐化术士 Lv9（远程 4.2 格）、废墟石像鬼 Lv10
  （900HP，1s 前摇、1.6 格落点）。
- 物品：三职业 9 级武器、石壳胸甲（8 级，商店 600 金币）、三职业 10 级稀有
  武器与石像鬼护心甲（石像鬼掉落）；疗伤药/凝神药（5 级可用）；三种新材料。
- 契约：`RUINED_FIELDS_MAP` 与 `RUINED_FIELDS_MAP_ID` 加入 `MAP_MANIFESTS`，
  Control API / Game Server / 浏览器共用；契约与编译测试锁定三图与双向门。
- 客户端：三种怪物占位造型与配色；地图名、小地图、PvP 标记沿用 manifest。
- 测试：`tests/e2e/ruins.spec.ts`（主城→废墟→返回）；`world.integration` 的
  入图视野用例（1.2s 内看到 3 只未移动怪物）。顺带修复 economy 与 autoAttack
  共用刷点、classes 依赖怪物 AI 状态的偶发失败（TD-QA-11 缓解）。
- 事故与修正：入口最初放在荒野 `(13,10)`，与 PvP 决斗点及多条 E2E 寻路重合，
  全量 E2E 出现 5 个失败；改为主城入口并恢复荒野地图，沉淀 EL-024。
- 违反假设的验证：曾怀疑“AOI 入图不填充视野”，加日志确认 `affected` 已包含
  新玩家，回退无实质作用的改动，只保留回归测试。
- 容量：50 人 × 10 分钟 50/50、接受率 99.1%、780 击杀、0 资产失败；tick
  p50 1.1ms / p95 14.75ms / p99 21.01ms，资产事务 p95 47.37ms，RSS 峰值
  329MB；证据 `ruins/load-50p10a-10min-s4b.json`。tick p95 仍高于 10ms 目标。
- 开发栈：17:24 重启后 8584 实测可进入废墟；Control API 校验 0 issue。
- 未验证：人工手感与掉落密度、tick p95 剖析、远端 CI、稀有品质的浏览器表现。

## 0.11 Alpha 0.2 S4 切片 C：物品图标与品质呈现（2026-11-26）

**已完成：37 件基线物品的程序化图标图集、模板→类型→通用回退、背包/装备槽/
商店购买出售/附近掉落统一图标与品质样式。448 个单元/集成测试、34 个浏览器
E2E 全部通过；内容仍为 `2026.11.26.6`，资源 manifest 升到 `alpha0.2.2`。**

- 报告：`docs/phase-reports/alpha-02/ALPHA_02_ITEM_ICONS_REPORT.md`
- ADR：`docs/ADR/ADR-033-item-icon-atlas-and-quality-presentation.md`
- 契约：`AssetManifest.itemIcons`（图集、帧映射、kind/通用回退、占位标记）；
  `ShopOffer.quality?` 可选，服务端从内容快照下发。
- 资源：`content/assets/raster.ts` 抽出共享 PNG 编码（角色贴图逐字节不变）；
  `generateItemIcons.ts` 生成 256×192 图集并校验基线内容覆盖率；`pnpm
assets:generate` 同时生成角色与图标；三张地图已按新 manifest 重编译。
- 客户端：`lib/itemIcons.ts` 纯函数解析与 CSS 定位；背包/装备槽/商店/掉落行
  使用同一 `ItemIcon`；品质金色描边与“稀有”标签扩展到装备槽与商店行。
- 服务端：商店目录附带可选品质；价格、可售性与结算不变。
- 验证：E2E `itemIcons.spec.ts` 断言背包 3 项、装备槽、商店 9 项与出售行帧号
  与 manifest 一致；economy 用例补掉落行图标；8584 真实 Chromium 实测通过。
- 已知缺口：稀有品质浏览器证据仍缺（无稳定获取路径）；Phaser 场景地面掉落
  标记仍是几何图形（TD-CLI-15）。开发栈已于 18:10 重启到本切片代码，服务端
  商店可选品质字段已生效。

## 0.12 Alpha 0.2 S4 切片 D：HUD 信息层级重排（2026-11-26）

**已完成：世界内品牌块移除并改为不透明角色状态板；聊天可收起、窄屏保留入口；
商店改为右侧停靠，打开背包直接替换商店；右栏战斗信息高度约翻倍。448 个
单元/集成测试、37 个浏览器 E2E 全部通过；无服务端、协议、内容、数据库或资源
变更。**

- 报告：`docs/phase-reports/alpha-02/ALPHA_02_HUD_RELAYOUT_REPORT.md`
- 证据：`docs/phase-reports/alpha-02/hud-relayout/`
- 布局：左上 364px `player-card`（角色名/等级/PvP、HP 与法力、经验与金币、
  背包/角色/杂货商/音效/返回角色）；连接卡片紧凑并在连接成功时隐藏 detail；
  右栏起点 208 → 132px（≤1180px 144px）；「附近玩家」上限 72% → 76%。
- 交互：`chat-toggle` 收起/展开聊天；≤860px 聊天停靠在技能坞上方而不是隐藏
  （TD-CLI-09 关闭）；商店右停靠后顶部开关、聊天与技能坞保持可点
  （TD-CLI-14 关闭）。
- 测试：新增 `tests/e2e/hud.spec.ts` 3 条（状态板尺寸与信息、聊天收起、商店
  停靠与背包切换）；`equipment.spec.ts` 改为商店打开时直接切背包。全量
  E2E 37/37。
- 回归与修正：首次全量 E2E 的 `shop.spec.ts` 超时，根因是断线状态连接卡片增高
  后被右栏遮住「返回角色」；把该按钮移入状态板、连接卡片加宽、右栏按最坏状态
  高度重设偏移后通过。沉淀 EL-026。
- 新增债务：TD-CLI-16（P3）世界内角色/怪物名字标签相互重叠。
- 未验证：真实玩家手感访谈；≤860px 仅一次 800×720 截图抽查，无 E2E；未复跑
  50 人容量回归（客户端专属改动）。

## 0.13 Alpha 0.2 S4 切片 E：世界场景信息可读性（2026-11-26）

**已完成：地面掉落改用背包/商店同一物品图标；世界内名字标签按优先级避让，
不再重叠。454 个单元/集成测试、38 个浏览器 E2E 全部通过；无服务端、协议、
内容、数据库或资源变更。**

- 报告：`docs/phase-reports/alpha-02/ALPHA_02_SCENE_READABILITY_REPORT.md`
- 证据：`docs/phase-reports/alpha-02/scene-readable/`
- 掉落：`WorldScene` 注册 `item_icons.png` 为 32px spritesheet；`LootVisual`
  显示暗色圆盘 + 描边 + 图集图标，帧号由 `itemIconFrame` 按模板→类型→通用
  解析；新增 `lootIconFrame(dropId)` 测试钩子。
- 标签：新增纯函数 `labelLayout.ts`，按自己 > 目标 > NPC > 其他玩家 > 怪物
  贪心避让，只隐藏相交标签、不移动位置；每 100ms 刷新，选择/取消目标即时
  刷新；死亡实体名字隐藏。新增 `labels()` 测试钩子。
- 测试：`hud.spec.ts` 断言玩家与杂货商标签相交时自己保留、NPC 让位且可见
  标签两两不重叠；`economy.spec.ts` 断言场景掉落帧号与 manifest 的
  `slime_gel` 一致。全量 E2E 首轮 1 条 250ms 时序断言超时（337ms），单用例
  3/3 与全量重跑均通过，未降低阈值。沉淀 EL-027。
- 开发栈：19:17 重启（进程组 64926），启动清理后资产不变量 7/7 为 0；8584
  真实 Chromium 验证通过。
- 未验证：真实玩家手感访谈；正式美术（TD-CLI-13）；未复跑 50 人容量回归
  （客户端专属改动）。

## 0.14 Alpha 0.2 S4 切片 F：50 人 tick p95 剖析与 AOI 批处理（2026-11-26）

**已完成：CPU 剖析定位 AOI 重复刷新与临时 Set/数组分配，改为每 tick 去重
刷新并复用 Set；50 人 × 10 分钟 tick p95 14.75ms → 5.34ms、p99 21.01ms →
6.67ms，0 资产失败。455 个单元/集成测试、38 个浏览器 E2E 通过；无协议/内容/
数据库变更。**

- 报告：`docs/phase-reports/alpha-02/ALPHA_02_TICK_PROFILE_REPORT.md`
- 证据：`docs/phase-reports/alpha-02/perf/`
- 方法：生产构建 + `node --cpu-prof`，按 `simulateTick` 子树聚合自耗时；
  50 人 × 2 分钟改前/改后同一脚本对比，再跑 50 人 × 10 分钟门禁。
- 剖面：`simulateTick` 子树仅占墙钟 2.9%，但占非空闲 CPU 约 39%；其中
  AOI（`visibleIdsFor`/`refresh`/`neighbourhoodIds`）约 61%，tick 内战斗事件
  序列化与 `writev` 约 28%，寻路仅 0.4%。
- 改动：`WorldMapRoom` 用 `pendingViewRefresh` 每 tick 去重后统一刷新；
  `InterestManager.collectVisibleIds` 直接填充调用方 Set；
  `StateViewPublisher` 复用 `requested`/`desired`；`simulateTick` 只取一次
  玩家列表。
- 结果：2 分钟 p95 12.59 → 5.15ms；10 分钟 p95 5.34ms、p99 6.67ms、
  max 6.92ms；接受率 99.0%、784 击杀、0 资产失败、RSS 峰值 289MB。
- 未验证：真实玩家手感；跨机器/多进程容量趋势；事件序列化与资产队列仍是
  后续优化项，不在本切片。

## 0.15 Alpha 0.2 S4 切片 G：主城守卫任务链（2026-11-26）

**已完成：内容驱动的三步击杀任务链（守卫接取/交付），进度与击杀奖励同事务、
交付单事务发经验/金币/物品；472 个单元/集成测试、39 个浏览器 E2E 通过；内容
`2026.11.26.7` 已激活。**

- 报告：`docs/phase-reports/alpha-02/ALPHA_02_QUEST_REPORT.md`
- ADR：`docs/ADR/ADR-034-content-driven-quest-chain.md`
- 内容：`quest_slime_cleanup`（3 史莱姆，1 级）、`quest_wolf_patrol`
  （3 森林狼，3 级+前置）、`quest_alpha_wolf`（1 白狼王，5 级+前置）；奖励为
  经验、金币与通用药水/材料。
- 契约：可选 `quests` section、`questObjectiveSchema`（v1 仅 kill 白名单）、
  `quest.snapshot` / `quest.update` / `quest.accept` / `quest.claim`、
  `QUEST_NPC_RANGE_TILES=3`、4 个任务拒绝码、2 个资产命令种类。
- 持久化：迁移 `0007` 建 `character_quests`（唯一角色+任务、active/completed/
  claimed、进度、时间戳与 CHECK）；迁移 `0008` 为内容 section 增加 `quests`。
- 事务：击杀奖励内推进活动任务；接取/交付角色行锁 + 幂等命令；交付可升级并
  回满、写 `currency_ledger`（`quest_reward`）、背包不足整体回滚。
- 客户端：状态板任务追踪与「任务 J」、右侧任务面板（与商店/背包互斥）、
  NPC 点击（商人优先）、距离不足禁用并提示、切图关闭面板。
- 测试：新增 17 条单元/集成（契约/内容/领域/应用/服务端），
  `tests/e2e/quests.spec.ts` 覆盖接取→3 次击杀→交付→金币 +20、药水 +1。
- 发布：`2026.11.26.7`（checksum `e1c97389…`，新增 3）已激活；Game Server
  日志确认内容刷新；8584 真实 Chromium 接取成功（`quests/dev-quest-*.png`）。
- 容量：50 人 × 10 分钟 50/50、接受率 99.0%、772 击杀、0 资产失败；
  tick p50 1.85ms / p95 **6.53ms** / p99 9.82ms / max 10.9ms；资产事务
  p95 59.34ms；RSS 峰值约 306MB。压测机器人不接受任务，任务路径由集成与
  E2E 覆盖。
- 未验证：8584 完整任务试玩、远端 CI；任务仅 kill
  目标、无放弃/日志/每日/组队共享，经验仍无流水（TD-DATA-11）。
- 新债务：TD-OPS-19（新增内容 section 需手动扩展运营草稿联合，P3）。

## 0.16 Alpha 0.3 S1：组队、共享经验与掉落、跨图保留（2026-11-27）

**已完成：双人组队（邀请/接受/拒绝/离开）、队伍名单、同图共享击杀经验、
归属窗口内队伍共享掉落拾取，以及跨地图保留队伍（进程级 `PartyService`）；
进程重启仍会丢队伍；内容 `2026.11.27.1` 已激活。497 个单元/集成测试、
40 个浏览器 E2E 通过。**

- 报告：`docs/phase-reports/alpha-02/ALPHA_02_PARTY_REPORT.md`
- ADR：`docs/ADR/ADR-035-party-membership-and-shared-kill-experience.md`
- 证据：`docs/phase-reports/alpha-02/party/`（截图、2 分钟与 10 分钟负载 JSON）
- 契约：`party.snapshot` / `party.invite` 与 4 条客户端命令；7 个 `PARTY_*`
  拒绝码；内容规则 `rules.party`（4 人、12 格、50% 基础经验，ADR-035）；
  `assetCommandKind` 增加 `party_kill_reward`。
- 服务端：进程级 `PartyService`（ADR-036）共享队伍表、邀请与在线状态；
  邀请 30 秒过期、同目标单邀请、队长提升、解散；名单只走私有消息并按成员
  所在 Room 路由；队伍命令复用 `CommandGuard`，同步执行，不进资产队列。
- 过图：传送时保留队伍并把成员标为离线，目标 Room 加入后恢复；每秒刷新
  presence（等级/HP/存活/在线）；真正离开世界才移出队伍（TD-SRV-11 只剩
  “重启丢队伍”）。
- 事务：击杀者保留完整奖励；同队、存活、在线、12 格内的队友各自获得
  `floor(基础经验 × 50%)` 的独立幂等事务（不消耗 RNG、不发金币、不掷掉落、
  不推进任务）。
- 掉落：归属窗口（30 秒）内击杀者与同队成员都可拾取；窗口过后任何人可捡。
  Room 把拾取者的队伍成员传给资产事务，物品仍只有一个实例，先到先得（ADR-035
  §7）。
- 客户端：附近玩家「邀请」、邀请提示、左上队伍面板（人数/队长/等级/HP/在线）
  与「离队」；调试钩子用于 E2E。
- 测试：新增 5 条契约、6 条注册表、4 条 PartyService、5 条应用集成、
  4 条服务端集成（含跨图保留）与 `tests/e2e/party.spec.ts`；全量 497 测试、
  40 E2E。
- 容量：50 人 × 2 分钟 tick p95 5.09ms / p99 6.78ms、0 资产失败；50 人 ×
  10 分钟正式回归 50/50、接受率 98.9%、741 击杀、0 资产失败，tick p50 1.28ms
  / p95 **6.19ms** / p99 7.38ms、资产事务 p95 54.69ms、RSS 峰值约 330MB
  （`party/load-50p10a.json`；压测机器人不组队，共享经验由服务端集成测试覆盖）。
  掉落共享后的 2 分钟 sanity 为 p95 5.54ms / p99 6.12ms、159 击杀、0 失败；
  负载留下的 68 条过期掉落已在 03:34 重启时由启动清理归零。
- 发布：`2026.11.27.1`（checksum `01bcd16d…`，新增 `rules.party`）已激活；
  Game Server 日志确认内容刷新，Room 内容版本已是新版本。
- 未验证：8584 双人完整试玩（含真实浏览器拾取队伍掉落）、远端 CI。队伍仅内存
  且以 Room 为边界（TD-SRV-11），无队伍聊天/分配规则/移交/踢人/跨图队伍
  （TD-CLI-17）。

## 0.17 Alpha 0.3 S2：世界首领「灰烬魔像」（2026-11-27）

**已完成：废墟世界首领、内容化二阶段狂暴、地图公告、首领 HUD 与独占掉落；
内容 `2026.11.27.2` 已激活。506 个单元/集成测试、41 个浏览器 E2E 通过。**

- 报告：`docs/phase-reports/alpha-03/ALPHA_03_BOSS_REPORT.md`
- ADR：`docs/ADR/ADR-037-world-boss-and-enrage-phase.md`
- 证据：`docs/phase-reports/alpha-03/boss/`（8584 与 E2E 截图、负载 JSON）
- 内容：`ashen_colossus`（Lv.12、5,200 HP、3 分钟刷新、1100ms/1.9 格前摇、
  半血狂暴：攻击 ×1.25、间隔 ×0.75、移速 ×1.2、前摇半径 2.6 格）；5 件新物品
  （必掉材料、Lv.12 稀有胸甲与三职业武器）；900 经验、160–260 金；废墟
  `ruins_colossus_1` @ (30,33)。
- 契约：怪物可选 `boss` / `enrage`；新增 `enrage` 战斗事件；
  `MonsterState.boss` / `enraged`。
- 领域：`monsterStatsAtPhase` 纯函数；阶段每次生命最多一次、致死一击不触发、
  重生重置；有效攻击/间隔/移速/前摇全部服务端计算。
- 服务端：Boss 狂暴/死亡/重生广播地图公告；战斗事件仍只投递 AOI 内玩家；
  掉落与经验复用既有资产事务、归属窗口与队伍共享。
- 客户端：顶部边缘首领血条（不遮挡玩家与中心）、Boss 放大与金/红名字、狂暴
  光环、小地图金色/橙色大点、怪物列表与目标面板「首领」标记。
- 测试：新增 9 条单元/集成（契约 2、内容 2、领域 4、服务端集成 1）与 1 条 E2E，
  全量 **506 测试**、**41 E2E**；`boss.integration.test.ts` 用三名
  Lv.40 角色在真实 Room + PostgreSQL 中击败 Boss，断言狂暴事件、地图公告、
  死亡、必掉材料与 900 经验；E2E 在废墟验证首领血条位置在视口中线以上。
- 容量：50 人 × 2 分钟 50/50、接受率 99.1%、192 击杀、0 资产失败、tick
  p50 1.57ms / p95 5.34ms / p99 6.7ms、资产事务 p95 65.81ms
  （`alpha-03/boss/load-50p2a-boss.json`）。
- 发布：`2026.11.27.2`（checksum `d35cc25d…`，新增 7 项）已激活；Game Server
  日志确认内容刷新；开发栈 84–87 已重启到本切片代码。
- 提交：`cb1d3ae` 世界首领主提交；`b4c45ed` 首领名字标签缩放与优先级修复。
- 未验证：8584 三人真实击杀与手感确认、远端 CI；Boss 刷新为 Room 进程内状态
  （TD-SRV-12），无多阶段/世界频道/首杀记录。

## 0.18 移动手感修复：重寻路连续性与自动攻击预测（2026-11-27）

**已完成：重寻路不再回到格中心；同向继续、垂直转向在下一格内完成；自动攻击
接近路径下发客户端预测。519 个单元/集成测试、43 个浏览器 E2E 通过。**

- 背景：试玩反馈“点怪物后每走几步卡一下、连续点击地面不流畅、寻路不是最短”。
  根因是 `setPath` 在格内偏移时先插入当前格中心，自动攻击每 350ms 重算路径，
  每 1.4 格把玩家拉回中心最多 500 单位；同时自动攻击没有路径下发，客户端只能
  跟随 10Hz 快照。
- 服务端：`WorldSimulation.setPath` 同向继续/下一格内转向；自动攻击只在目标
  离开当前格或路径耗尽时重算；`combat.target.changed` 增加可选
  `path`/`startX`/`startY`/`speedUnitsPerSecond`。
- 客户端：新增 `movementPrediction` 纯函数——裁剪服务器起步格、按同向/转向规则
  构建预测路径；`WorldScene` 对手动 ack 与自动接近路径共用；调试钩子
  `selfUnitPosition` 供 E2E 采样。
- 测试：新增模拟单测（同向继续、下一格转向、重复重寻路不后退）、客户端预测
  单测（裁剪/同向/转向/清空）、契约测试（可选路径字段）、服务端集成（自动
  接近与中途改点位置不倒退）与 `tests/e2e/movement.spec.ts`（真实浏览器连续
  移动不冻结）。
- 验证：全量 **519 测试**、**43 E2E**；格式/lint/typecheck/build 通过；移动
  修复后的 50 人容量回归未重跑（改动不涉及 tick 循环开销，S2 的 2 分钟 sanity
  仍有效）。
- 限制：本次修复时移动仍是四方向（ADR-016），斜向目标走 L 形最短路线；该限制
  已于同日由 ADR-043 的八方向移动切片解除。
- 提交：`b4dde05` `fix(alpha-03): keep movement continuous across repaths`。

## 0.19 Alpha 0.3 S3-A：每日任务与留存循环（2026-11-27）

**已完成：内容驱动的每日任务——区服重置规则、周期键持久化、两个守卫日常、
在线重置快照与「日常」UI；内容 `2026.11.27.3` 已激活。530 个单元/集成测试、
43 个浏览器 E2E 通过。**

- 报告：`docs/phase-reports/alpha-03/ALPHA_03_DAILY_QUESTS_REPORT.md`
- ADR：`docs/ADR/ADR-038-daily-repeatable-quests.md`
- 证据：`docs/phase-reports/alpha-03/dailies/`（8584 截图与负载 JSON）
- 内容：`rules.dailyReset = { hour: 5, utcOffsetMinutes: 480 }`；
  `quest_daily_slime_cleanup`（Lv.1，5 史莱姆，50 经验/15 金/金创药）、
  `quest_daily_wolf_hunt`（Lv.3，6 森林狼，120 经验/30 金/凝神药）。
- 契约：`QuestContent.repeat?: 'daily'`；`QuestView.repeat`/`nextResetAt`；
  `rules.dailyReset`；日常不能有前置，也不能作为一次性任务的前置。
- 持久化：迁移 `0009` 增加 `character_quests.period_key`（默认 `''`），唯一
  索引改为 `(character_id, quest_id, period_key)`；历史行保留为周期记录。
- 领域：`dailyPeriodKey` / `nextDailyResetAt` 纯函数；旧周期日常在视图中视为
  不存在、击杀不推进；一次性任务行为不变。
- 事务：接取/交付/击杀推进按周期键隔离，仍在既有资产命令、幂等键与行锁内；
  同日重复接取返回 `QUEST_UNAVAILABLE`，重复交付返回
  `QUEST_ALREADY_CLAIMED`。
- 服务端：Room 每 30 秒检查周期键，跨重置点时向所有会话重发任务快照并广播
  「每日任务已重置」；不新增数据库读取。
- 客户端：任务面板/追踪器显示「日常」标签、重置时刻与「今日已完成」；
  重置时刻按玩家本地时区格式化。
- 测试：新增 3 条契约、3 条内容校验、3 条领域、1 条应用集成（跨日重接与
  旧周期隔离），扩展服务端快照断言与 `quests.spec.ts`（接取日常→5 次击杀→
  交付→「今日已完成」）；全量 **530 测试**、**43 E2E**。
- 容量：50 人 × 2 分钟 50/50、接受率 98.9%、164 击杀、0 资产失败、tick
  p50 2.53ms / p95 5.11ms / p99 6.14ms（`dailies/load-50p2a-dailies.json`）。
- 发布：`2026.11.27.3`（checksum `1cd1199a…`，新增 3 项）已激活；开发栈
  84–87 已重启到本切片代码。
- 提交：`8cfc209` `feat(alpha-03): add daily quests with content-driven resets`。
- 未验证：8584 跨日重接与完整日常试玩、远端 CI；日常只有击杀目标、主线仍为
  3 步、每日历史行无清理（TD-DATA-12）。

## 0.20 Alpha 0.3 S3-B：一键任务导航与自动流程（2026-11-27）

**已完成：接取并前往 → 服务端自动寻路/自动选怪战斗 → 跨图传送门 →
完成后一键返回守卫 → 到达自动交付；进度、完成与交付提示齐备。540 个
单元/集成测试、44 个浏览器 E2E 通过（串行全量 44/44）。**

- 报告：`docs/phase-reports/alpha-03/ALPHA_03_QUEST_GUIDANCE_REPORT.md`
- ADR：`docs/ADR/ADR-039-one-click-quest-guidance.md`
- 证据：`docs/phase-reports/alpha-03/quest-guidance/`（真实 Chromium 截图）
- 契约：`quest.navigate`（hunt/return/stop）与 `quest.navigation`（moving/
  waiting/arrived/stopped/completed + 可选 `reason`），复用命令守卫的幂等、
  序号与限频。
- 路由：新增 `apps/game-server/src/world/questRouting.ts` 纯函数——地图最短
  下一跳、最近刷点、NPC 周围 3 格可达落脚点；6 条单元测试。
- 服务端：每个 tick 在自动攻击前执行导航；`hunt` 选择可见的最近目标并复用
  既有自动攻击，无目标时走向刷点等待；目标死亡后暂停 400ms 让奖励事务提交；
  `return` 走进守卫范围并发送 `arrived`；跨图走向传送门，服务器静默清状态，
  客户端在新 Room 重放意图。
- 交付：到达后客户端发送既有 `quest.claim`，服务器仍校验距离、状态、背包与
  幂等键；自动交付失败停止流程并提示手动交付。
- 取消：手动移动、手动攻击、停止、死亡、过图、断线都会取消导航。
- 客户端：面板与追踪器提供「接取并前往」「前往击杀」「回去交付」「停止自动」，
  左栏状态横幅不遮挡玩家；进度/完成/交付 Toast；过图与重连后重放意图。
- 修复：野外任务视图的守卫名字改为从全部地图解析；任务面板保留跨图的进行中/
  已完成任务；新增仅开发环境的 `?freshTransfer=1` 用于隔离自动战斗 E2E。
- 测试：新增 6 条路由、3 条契约与 1 条 Room 集成；`questGuidance.spec.ts`
  在真实浏览器完成全流程（约 47 秒）；全量 44 E2E 串行通过（10.1 分钟）；
  2 worker 默认模式本次偶发时序/共享实体抖动，单跑均通过，未降低断言。
- 容量与资产：无 tick/协议热路径退化（导航循环只对存在意图的会话工作）；
  资产不变量 7/7 为 0。
- 提交：`a5843b8` `feat(alpha-03): guide quests with server-owned navigation`。
- 未验证：8584 完整人工试玩、远端 CI；自动战斗只用普攻（TD-CLI-19），导航
  意图为连接级状态，抢怪保护与瞬移未实现。

## 0.21 S3-B 补充：全局任务面板与远程接取（2026-11-27）

**已完成：任意地图的任务面板展示全部任务状态与发布者地点；远处任务一键
「前往接取」，服务端自动走到发布者身边并接取，接取后自动继续狩猎。541 个
单元/集成测试、45 个浏览器 E2E 通过（串行全量）。**

- 证据：`docs/phase-reports/alpha-03/ALPHA_03_QUEST_GUIDANCE_REPORT.md` §8、
  ADR-039 §7；截图 `quest-guidance/e2e-global-panel.png`、
  `quest-guidance/e2e-global-accepted.png`。
- 全局面板：默认「任务 · 全部地图」列出服务器下发的全部任务（锁定/可接/
  进行中/已完成/已领取），每行显示发布者地图（如「晨曦主城·守卫」）；从 NPC
  点开时只显示该发布者的任务。
- 远程接取：协议新增 `accept` 导航目的；任意地图点「前往接取」，服务端按
  传送门图把角色送到发布者身边；到达后客户端发送既有 `quest.accept`，成功后
  自动开始 `hunt`。服务端在开始导航前校验任务必须是 `available`；接取命令
  仍校验距离、等级、前置与状态。
- 仍未实现瞬移：远程接取是服务端自动寻路走过去，不是远程直接接取或瞬间
  移动；地图旅程与风险保留。
- 测试：新增 1 条 Room 集成（野外对主城任务 accept，下一跳为主城）与浏览器
  E2E（野外全局面板→前往接取→自动回城→自动接取→自动狩猎→停止）。
- 提交：`5dc6e96` `feat(alpha-03): open quests from every map`。

## 0.22 Alpha 0.3 S3-C：十步主线任务链与废墟斥候（2026-11-27）

**已完成：主线从 3 步扩展到 10 步、覆盖三张地图与全部怪物层级；废墟入口
新增「废墟斥候」发布后五步；任务面板按状态分组、引导提示优先主线。551 个
单元/集成测试、46 个浏览器 E2E 通过；内容 `2026.11.27.4` 已激活。**

- 报告：`docs/phase-reports/alpha-03/ALPHA_03_QUEST_CHAIN_REPORT.md`
- 证据：`docs/phase-reports/alpha-03/quest-chain/`（真实 Chromium 截图）
- 内容：新增 7 步（蛛巢清理、石甲守卫、枯骨之路、腐化之源、石像鬼的守望、
  肃清亡者、灰烬魔像），第 5 步 `quest_alpha_wolf` 的前置改为
  `quest_stone_guard`；奖励经验 60 → 1500、金币 20 → 400，终点为世界首领。
- 契约与地图：`MAP_NPC_ROLES` 增加 `scout`；`ruined_fields` 的入口 `(7,20)`
  新增 `ruins_scout`「废墟斥候」；地图编译器直接使用契约枚举校验角色。
- 客户端：新增 `groupQuestsByStatus`（可交付 → 进行中 → 可接取 → 尚未解锁 →
  已领取，组内保留服务器顺序）与 `nextAvailableQuest`（一次性主线优先）。
- 测试：领域链完整性（线性、发布者、等级不递减、只靠本链经验可完成）、
  真实 PostgreSQL 全链 10 步接取/击杀/交付、服务端快照的斥候名字解析、
  浏览器 E2E 的分组与地点展示；全量 **551 测试**、**46 E2E**。
- 发布：`2026.11.27.4`（checksum `5e22537c…`，新增 7、变更 1）已激活；
  校验前需重启 Control API 以加载新编译地图（EL-040）；无数据库迁移。
- 容量与资产：本切片无 tick/协议热路径变化；50 人 × 2 分钟 sanity 50/50、
  接受率 99.1%、174 击杀、0 资产失败、tick p95 4.79ms / p99 5.65ms；
  资产不变量 7/7 为 0。压测脚本 teardown 在传送场景挂起的问题已修复
  （EL-041）。
- 提交：`9f68bcc` `feat(alpha-03): extend the main quest chain into the ruins`；
  `697edec` `fix(alpha-03): bound the load scenario teardown`。
- 未验证：8584 完整十步试玩（尤其废墟后五步）、远端 CI；任务仍只有击杀目标。

## 0.23 Alpha 0.3 S3-D1：收集类任务目标与交物交付（2026-11-27）

**已完成：任务目标从击杀扩展到收集；背包即进度，交付在同一事务扣除物品并
发奖；新增一次性教学任务与每日材料任务；无数据库迁移。**

- 报告：`docs/phase-reports/alpha-03/ALPHA_03_COLLECT_QUESTS_REPORT.md`
- ADR：`docs/ADR/ADR-040-collect-quest-objectives.md`
- 契约：内容/视图目标联合增加 `collect`；新拒绝码 `QUEST_ITEMS_MISSING`。
- 内容：`quest_supply_delivery`（Lv1 一次性，1 瓶金创药 → 20 经验/15 金，按药价补偿）与
  `quest_daily_ruins_stock`（Lv8 每日，3 条蛛腿 → 220 经验/40 金）。
- 服务端：视图从背包汇总派生进度与“可交付”；交付 `FOR UPDATE` 锁堆叠、
  扣除、active→completed→claimed、发奖同事务；数量不足回滚并提示。
- 导航：收集任务的 `hunt` 选择掉落该物品的怪物；背包凑够即停止；`return`
  把已够数的活动任务视为完成。
- 校验：目标必须是材料/消耗品；每日不能要商店可购买物品；目标不能同时是
  奖励；无来源告警。
- 测试：新增 15 条单元/集成与 1 条浏览器 E2E；**566 测试**、全量 **47/47**
  E2E（10.9 分钟）通过，最终代码任务 E2E 5/5。
- 提交：`c9613fd`（`feat(alpha-03): add collect quest objectives with bag-derived progress`）。
- 发布：`2026.11.27.5`（checksum `365b46e2…`，新增 2）已激活；Game Server
  日志确认内容刷新；开发栈 84–87 已重启到本切片代码。
- 容量：50 人 × 2 分钟 50/50、接受率 99.0%、165 击杀、0 资产失败；tick
  p50 2.81ms / p95 **5.25ms** / p99 6.52ms；资产事务 p95 57.99ms；证据
  `alpha-03/collect-quests/load-50p2a.json`。
- 资产不变量：重启与压测后 7/7 为 0。
- 未完成：两条收集任务的完整人工试玩（交付后物品减少与每日重置）；远端 CI；
  正式美术（TD-CLI-13）。

## 0.24 Alpha 0.3 S3-E：怪物归属、自动拾取与争夺掉落（2026-11-27）

**已完成：击杀奖励改为归属者所有（首次接战，不再按最后一击）；归属者 3 格内
自动拾取并播放飞行动效；世界首领专属掉落为无归属、锁定 60 秒的争夺掉落；
点击远处掉落自动走近后拾取。576 个单元/集成测试通过；有数据库迁移。**

- 报告：`docs/phase-reports/alpha-03/ALPHA_03_LOOT_PICKUP_REPORT.md`
- ADR：`docs/ADR/ADR-041-monster-claims-and-smart-loot-pickup.md`；
  ADR-035 §8 记录队伍共享掉落改为兜底
- 领域：怪物首次伤害归属，10 秒无伤害释放；死亡事件带 `ownerId`；离开地图/
  重生清空归属
- 服务端：奖励、金币、掉落与任务进度按归属者发放；队伍助攻按归属者队伍；
  每 4 tick 自动拾取归属者范围内的掉落，复用既有拾取事务
- 内容：`lootEntry.contested` 与 `rules.loot`；首领的灰烬之心、胸甲与三职业
  12 级武器标记争夺；自动范围 3 格、锁定 60 秒
- 持久化：迁移 `0010` 增加 `world_drops.pickup_locked_until`
- 客户端：归属者掉落飞行与背包脉冲；争夺掉落倒计时与禁用；远处点击自动
  走近后提交既有拾取命令
- 测试：领域归属、契约/内容、应用争夺与锁定、房间自动拾取、首领锁定拒绝、
  浏览器自动拾取；旧手动拾取用例改为自动拾取或显式关闭自动化的兜底用例
- 发布：`2026.11.27.6`（checksum `8acd4f45…`，新增 `rules.loot`、变更首领
  掉落表）已激活；Game Server 确认刷新；开发栈 84–87 于 11:29 重启到本切片
- 验证：**576 测试**、全量 **47/47 E2E**（10.6 分钟）；50 人 × 2 分钟 50/50、
  接受率 98.9%、175 击杀、0 资产失败、tick p95 **3.4ms** / p99 4.54ms；
  资产不变量 7/7 为 0；8584 实测自动拾取入包、背包脉冲与地面无残留
- 提交：`2439efb` `feat(alpha-03): claim monsters and auto-pick owned loot`。
- 未完成：争夺掉落与远处走近的人工试玩（首领需组队）；远端 CI；正式美术

## 0.25 Alpha 0.3 S3-D2：到达类任务目标与位置裁定（2026-11-27）

**已完成：任务目标从击杀/收集扩展到“到达地点”；服务端按权威位置判定并幂等
持久化，一键导航自动走到目标半径，每日任务按周期隔离。587 个单元/集成测试
通过；无数据库迁移；内容 `2026.11.27.7` 已激活。**

- 报告：`docs/phase-reports/alpha-03/ALPHA_03_REACH_QUESTS_REPORT.md`
- ADR：`docs/ADR/ADR-042-arrival-quest-objectives.md`
- 证据：`docs/phase-reports/alpha-03/reach-quests/`
- 契约：内容目标新增 `reach`（`mapId`、`tile`、1–5 格 `radiusTiles`）；视图新增
  解析后的 `mapName`；任务进度为 0/1。
- 内容：`quest_town_east_gate`（1 级一次性，主城东门 (35,15)）与
  `quest_daily_ruins_patrol`（8 级每日，废墟东侧 (43,20)）。
- 领域：`reachObjectiveMet` 纯函数；到达进度只读任务行，不从当前位置派生，
  离开区域不会回退。
- 应用：`completeReachQuest` 先锁角色行，按周期键只推进 `active` 行到
  `completed`；重复/并发观测幂等；不新增资产命令或账本。
- 服务端：每个地图 Room 每 4 tick 扫描在线会话的权威位置；命中后走既有资产
  队列，在飞行中去重、失败退避 2 秒；完成后停止对应的自动导航。
- 导航：`hunt` 目的对到达任务走到目标半径（跨图走传送门），不进入自动攻击。
- 客户端：面板/追踪器显示「到达 地图（x,y）」与“已到达/未到达”，按钮显示
  「前往探索」，横幅显示「自动探索」。
- 校验：目标地图存在、坐标在范围内、目标格可行走、半径 1–5。
- 测试：新增 11 条（契约 2、内容 3、领域 2、应用 2、服务端 1、客户端 1）与
  `tests/e2e/reachQuests.spec.ts`；全量 **587 测试**、全量 E2E 48/48。
- 容量：50 人 × 2 分钟 50/50、接受率 99.1%、168 击杀、0 资产失败、tick p95
  **3.35ms** / p99 3.93ms、资产事务 p95 48.79ms
  （`reach-quests/load-50p2a.json`）；资产不变量 7/7 为 0。
- 发布：`2026.11.27.7`（checksum `2a33b8ef…`，新增 2）已激活；Game Server
  日志确认刷新；8584 实测接取→自动探索→交付，金币 50 → 55。
- 提交：`cef5d08`（E2E 稳定性）、`e8cedfb`（到达任务功能）、`f0066f1`
  （状态与日志）；均已推送 `origin/main`。
- 未完成：每日东境巡逻的完整人工试玩；世界内目标标记（TD-CLI-24）；远端 CI；
  正式美术（TD-CLI-13）。

## 0.26 Alpha 0.3 S3-M：八方向移动与键盘操作（2026-11-27）

**已完成：四方向移动扩展为八方向；斜向不切角、对角按 √2 距离计时、客户端同
规则预测；WASD/方向键短步与空格停止。600 个单元/集成测试与 49/49 串行浏览器
E2E 通过。**

- 报告：`docs/phase-reports/alpha-03/ALPHA_03_EIGHT_WAY_MOVEMENT_REPORT.md`
- ADR：`docs/ADR/ADR-043-eight-way-movement-and-keyboard-controls.md`
  （ADR-016 补充指针）
- 证据：`docs/phase-reports/alpha-03/eight-way/`（864 截图、JSON、容量）

关键结果：

1. 寻路：八方向 BFS；斜向步要求两个正交邻格可走，禁止切角；同长度路径优先
   直线。测试替身同步为八方向。
2. 速度：欧氏距离步进，对角约 1.414 格耗时，斜向不快于直线；整数子格位置
   确定性推进；怪物使用同一规则。
3. 朝向：`FACING` 追加 4–7 对角值，旧 0–3 与持久化数据不变；四方向贴图在
   表现层 `% 4` 映射；无数据库迁移。
4. 操作：WASD/方向键按住连续提交 `move.to`，两键组合斜走；空格发送
   `move.stop`，服务端清空路径并结束自动攻击，返回空路径 ack。
5. 预测：客户端取消格内回中心回退，直接走向下一格中心；E2E 以“服务端位置
   未变但预测位置前进”的采样数验证逐帧预测，不依赖软件渲染帧率。
6. 关闭 TD-CLI-07、TD-CLI-18；无内容发布，内容 `2026.11.27.7` 继续有效。

## 0.27 Alpha 0.3 S4-A：队伍社交（聊天、移交、踢人）（2026-11-27）

**已完成：队伍频道聊天（跨图按成员所在 Room 投递）、队长移交与踢人；权限在
服务端注册表判定，被踢者保留世界会话；613 个单元/集成测试与 50/50 浏览器 E2E
通过；无数据库迁移、无内容发布。**

- 报告：`docs/phase-reports/alpha-03/ALPHA_03_PARTY_SOCIAL_REPORT.md`
- ADR：`docs/ADR/ADR-044-party-management-and-chat.md`
- 契约：`party.transfer`、`party.kick`；`chat.send`/`chat.message` 可选
  `channel: 'map' | 'party'`（省略默认地图）；拒绝码 `PARTY_NOT_LEADER`、
  `PARTY_TARGET_NOT_MEMBER`、`PARTY_TARGET_SELF`。
- 服务端：`PartyRegistry.transferLeader`/`kick` 统一判定队长、同队与目标非
  自己；`PartyService` 移交/踢人后按 presence 刷新名单，`deliverChat` 按成员
  所在 Room 端口投递；Room 复用命令门禁与聊天过滤/限频/禁言/去重。
- 客户端：聊天面板「附近 / 队伍」切换与「队伍」标签，不在队伍时禁用；队长
  看到成员的「移交」「踢出」；离开或被踢后聊天频道自动回到附近。
- 测试：新增 6 条契约（含 3 条聊天频道）、4 条注册表、4 条服务与 1 条 Room
  集成；集成测试覆盖队伍消息隐私、跨图投递、移交后旧队长失去权限、踢人清空
  名单与拒绝后续队伍消息；E2E 覆盖双人移交/踢人与队伍聊天。
- 验证：全量 **613 测试**、**50/50 E2E**；格式/lint/typecheck/build 通过。
- 开发栈：84–87 已重启到本切片代码（17:11），内容 `2026.11.27.7` 刷新无错误。
- 未完成：完整人工试玩、远端 CI；队伍聊天无离线消息，被踢者没有定向提示；
  按名字邀请与世界内队伍标记仍开放（TD-CLI-17 剩余）。
- 提交：`800f389` `feat(alpha-03): add party chat, leader transfer, and kick`。

## 0.28 Alpha 0.3 S4-B：好友系统与聊天标准布局（2026-11-28）

**已完成：好友申请/接受/拒绝/删除与列表、持久化好友关系、在线状态与上下线
事件、好友跨图组队邀请；聊天日志默认显示全部频道，标题栏只筛选，输入行左侧选择发言频道。623 个单元/
集成测试与 51/51 浏览器 E2E 通过；迁移 `0011`、无内容发布。**

- 报告：`docs/phase-reports/alpha-03/ALPHA_03_FRIENDS_REPORT.md`
- ADR：`docs/ADR/ADR-045-friends-presence-and-friend-invites.md`
- 持久化：`friendships` 以无序对 `(low, high)` 唯一，记录发起方与
  `pending | accepted`；角色删除级联；拒绝删除 pending、删除好友删除
  accepted；迁移 `0011`。
- 契约：`friend.request/accept/decline/remove/list`、`friend.snapshot`、
  `friend.presence`、`friend.refresh`；6 个好友拒绝码。
- 应用：`FriendsService` 负责关系事务与幂等收敛（重复申请/接受、互相申请自动
  成为好友）；好友操作走统一命令门禁，但不在 tick 内。
- 服务端：进程级 `FriendNotifier` 按 presence 找到成员所在 Room；加入/真正离开
  世界时向在线好友推送 presence，过图不发送离线；好友邀请跨图时异步校验关系，
  非好友远距邀请仍拒绝。
- 修复：未组队玩家最终离开世界时 presence 未清理（幽灵在线 / 邀请落空）；
  现在无条件 `removePlayer`，过图仅 `markOffline`。
- 客户端：好友面板（申请、已发送、在线列表、邀请、删除）、附近玩家「加好友」
  与申请角标；聊天日志默认显示全部频道，标题栏筛选、输入行选择发言频道（纯展示）。
- 测试：新增 5 条契约、4 条应用集成、1 条 Room 集成与 1 条浏览器 E2E；真实
  PostgreSQL 覆盖关系事务，真实 Room 覆盖跨图好友邀请与陌生人拒绝。
- 容量：50 人 × 2 分钟 sanity 50/50、接受率 98.7%、202 击杀、0 资产失败；
  tick p50 1.38ms / p95 **3.6ms** / p99 4.36ms、资产事务 p95 54.8ms
  （`friends/load-50p2a.json`）。
- 开发栈：84–87 已重启到本切片代码，内容 `2026.11.27.7` 继续有效；迁移
  `0011` 已应用。
- 未完成：完整人工试玩、10 分钟容量正式回归、远端 CI；私聊/行会未开始；
  按名字搜索与黑名单/举报仍缺失（TD-CLI-17、TD-SRV-14）。
- 提交：`7cb24c7` `feat(alpha-03): add persistent friends and cross-map party
invites`。

## 0.29 Alpha 0.3 S4-C：好友私聊与进程级在线目录（2026-11-28）

**已完成：好友列表私聊、跨地图投递、仅好友与统一拒绝码；在线状态与跨 Room
投递从 PartyService 提取为 PlayerDirectory。626 个单元/集成测试、51/51 浏览器
E2E、构建与 50 人 × 2 分钟容量 sanity 通过；无数据库迁移、无内容发布、协议
版本不变。**

- 报告：`docs/phase-reports/alpha-03/ALPHA_03_WHISPER_REPORT.md`
- ADR：`docs/ADR/ADR-046-player-directory-and-friend-whispers.md`
- 目录：`PlayerDirectory` 持有 presence 与投递端口；`PartyService` 只保留队伍
  注册表，`FriendNotifier` 删除；过图 `markOffline`、最终离开 `removePlayer`。
- 协议：`CHAT_CHANNELS` 增加 `whisper`；`chat.send` 增加可选
  `targetPlayerId`，`chat.message` 增加可选目标字段；旧客户端省略频道仍是
  地图聊天。
- 服务端：私聊复用过滤/限频/禁言/去重；异步校验好友关系后按目录跨图投递，
  发送者回显；离线、非好友、自己与投递失败统一返回
  `CHAT_TARGET_UNAVAILABLE`，不泄露在线状态。
- 客户端：好友行「私聊」、私聊发言频道与日志筛选、收发标签；目标离线或失去
  好友时自动回到附近频道。
- 测试：新增 2 条契约与 1 条真实 Room + PostgreSQL 跨图私聊；E2E 扩展好友
  用例覆盖私聊收发、标签与地图频道隔离；全量 **51/51** E2E 与构建通过。
- 容量：50 人 × 2 分钟 50/50、接受率 98.9%、206 击杀、0 资产失败；tick p50
  1.4ms / p95 **4.04ms** / p99 5.82ms、资产事务 p95 59.14ms
  （`alpha-03/whisper/load-50p2a.json`）；资产不变量 7/7 为 0。
- 未完成：完整人工试玩、50 人 × 10 分钟正式回归、远端 CI；私聊无离线消息/
  历史/黑名单/最近同玩；正式美术（TD-CLI-13）。

## 0.30 体验修复：聊天连续性、点击名字回复与未读提示（2026-11-28）

**已完成：换地图不再清空聊天/系统日志/好友/队伍状态；聊天中点击在线好友的
名字直接开始私聊回复；私聊被筛选隐藏时「私聊」标签显示未读；新增自动跟随、
输入历史与结束私聊。仅客户端改动；626 个单元/集成测试通过；全量 E2E 与构建
结果见报告。**

- 报告：`docs/phase-reports/alpha-03/ALPHA_03_CHAT_UX_REPORT.md`
- 根因：`useWorldSession.handleTransfer` 把 `messages`、`systemMessages`、
  `friends` 与 `party` 当成地图状态整体清空；聊天只存在客户端内存，因此过图
  即丢失，私聊目标也会被好友快照清空连带取消。
- 保留：过图只重置地图实体、战斗、任务与商店；聊天记录（上限 120）、系统
  日志（60）、好友快照与队伍名单继续保留，服务端随后下发的快照负责校正。
- 点击回复：来自在线好友的作者名渲染为按钮；点击后切换私聊目标、发言频道与
  日志筛选并聚焦输入框。非好友/离线玩家保持普通文本，与“仅好友可私聊”一致。
- 常见习惯：隐藏私聊在「私聊」标签显示紫色未读点；日志默认跟随最新消息，
  向上翻看后暂停；`↑`/`↓` 召回最近 20 条输入；`×` 结束私聊回到附近。
- 验证：`tests/e2e/friends.spec.ts` 扩展过图保留历史、点击名字回复、跨图回报、
  未读点、输入历史与结束私聊；全量 E2E 与构建结果见报告。
- 未改动：过图仍销毁并重建 Phaser 场景（TD-CLI-04 的场景部分）；聊天记录
  不落库，刷新页面仍会丢失。

## 0.31 Alpha 0.3 S4-D：世界内到达任务目标标记（2026-11-28）

**已完成：进行中的到达任务在世界中显示金色浮动菱形、淡光柱与地面范围圈，
小地图显示金环与「任务目标」图例；服务端判定到达后自动移除。629 个单元/
集成测试、51/51 浏览器 E2E 与构建通过；无协议、内容、数据库或服务端变更。**

- 报告：`docs/phase-reports/alpha-03/ALPHA_03_REACH_MARKER_REPORT.md`
- 派生：`reachMarkersFor(quests, mapId)` 只取当前地图、`active` 且进度未完成
  的 `reach` 目标；完成/交付/换图后不残留。
- 世界：`WorldScene.setQuestMarkers` 绘制与任务半径一致的地面椭圆、淡光柱、
  浮动菱形与任务标题，深度位于地面与实体之间，不遮挡玩家与 HUD。
- 小地图：`Minimap` 绘制金色圆环与菱形，图例增加「任务目标」，并输出
  `data-quest-markers` / `data-quest-tiles` 供真实浏览器断言。
- 生命周期：标记经 `WorldBridge` 推给 Phaser；桥保存最近标记并在场景重建时
  重放，过图/场景重启后不会丢；`reset` 清空。
- 测试：新增 3 条派生单测；`tests/e2e/reachQuests.spec.ts` 改为普通接取→
  关闭面板→断言世界与小地图标记→自动到达→断言标记消失→交付。
- 证据：`docs/phase-reports/alpha-03/reach-quests/reach-marker.png`（标记与
  小地图）与 `reach-completed.png`（到达后消失）。
- 提交：`4d7db09` `feat(alpha-03): mark arrival quest targets in the world`。
- 未完成：8584 人工试玩；跨图任务仍只通过面板与一键导航表达；正式美术。

## 0.32 Alpha 0.3 S4-E：队伍在场感与「最近同玩」（2026-11-28）

**已完成：同图队伍成员在世界中显示绿色脚环与绿色名字，小地图显示绿色队友点
与「队友」图例；好友面板新增「最近同玩」，只记录真实组过队的玩家（每人最多
20 条），解散后可跨图重新邀请。633 个单元/集成测试、全量浏览器 E2E 与构建
通过；无协议版本、数据库迁移或内容发布。**

- 报告：`docs/phase-reports/alpha-03/ALPHA_03_PARTY_PRESENCE_REPORT.md`
- ADR：`docs/ADR/ADR-047-party-presence-markers-and-recent-teammates.md`
- 契约：`friend.snapshot` 增加 `recent`（最多 20，缺省空数组），新增
  `recentTeammateViewSchema`；`RECENT_TEAMMATES_MAX = 20`。
- 服务端：`PartyService` 在 `acceptInvite` 成功时两两记录最近同玩，按时间淘汰
  最旧；`Room` 合并 presence 生成快照，跨图邀请在好友查询前先检查最近同玩。
- 客户端：`WorldScene` 为同图存活队友绘制绿色脚环与绿色名字，`WorldBridge`
  在场景重建后重放名单；`Minimap` 使用绿色队友点并输出
  `data-party-markers` / `data-party-ids`；好友面板「最近同玩」可直接邀请。
- 隐私：队伍名单仍只走私有消息；公开 Room State 不新增队伍字段；不提供全局
  按名字搜索，最近同玩只覆盖真实组过队的玩家。
- 测试：新增 1 条契约、2 条服务单元、1 条真实 PostgreSQL + 双 Room 集成；
  `party.spec.ts` 覆盖世界/小地图标记、解散后消失、最近同玩重新邀请与跨图
  不显示标记。全量 **633 测试**、**51/51 E2E**、构建与 50 人 × 2 分钟
  容量 sanity（p95 3.62ms、0 资产失败）通过；8584 双浏览器实测通过。
- 跨图：过图保留队伍名单，但跨图成员没有世界标记或小地图点；面板仍显示在线。
- 未完成：8584 人工试玩；被踢者定向提示、私聊离线消息/历史/黑名单；行会与
  副本尚未开始；正式美术（TD-CLI-13）。

## 0.33 Alpha 0.3 S5-A：行会最小闭环（2026-11-28）

**已完成：行会持久归属、跨图邀请、名单与在线状态、会长邀请/踢人/解散、成员
离会与行会频道；迁移 `0012`；650 个单元/集成测试、52/52 浏览器 E2E、构建与
50 人 × 2 分钟容量 sanity 通过；无内容发布、协议版本不变。**

- 报告：`docs/phase-reports/alpha-03/ALPHA_03_GUILD_REPORT.md`
- ADR：`docs/ADR/ADR-048-guilds-persistence-roles-and-chat.md`
- 证据：`docs/phase-reports/alpha-03/guild/`（E2E 与 8584 截图、负载 JSON、
  资产不变量）
- 持久化：`guilds` 与 `guild_members`；行会名按区服唯一、一人一行会、每会
  至多一个会长；创建/加入/离会/踢人/解散在行锁事务内完成。
- 权限与生命周期：角色 ≥ 5 级可创建；只有会长可邀请/踢人/解散；会长离会
  交给最早加入的成员，最后一人离会删除行会。
- 邀请：30 秒过期、每目标一条，经 `PlayerDirectory` 跨图投递；过图期间保留，
  重新进入后重发；离线、已在行会、行会已满、异区服给出可区分拒绝码。
- 名单与频道：`guild.snapshot` 只走私有无状态，在线状态从 presence 合并；
  `chat.send` 增加 `guild` 频道，只投递在线成员，复用过滤/限频/禁言/去重，
  不落库。
- 客户端：行会入口与右停靠面板、创建表单、邀请横幅、名单与在线状态、会长
  操作、附近玩家「邀请入会」、行会频道与筛选；离会/解散/被踢后自动回退。
- 验证：**650 测试**、全量 **52/52 E2E**（6.2 分钟）、构建通过；50 人 ×
  2 分钟 50/50、接受率 98.7%、195 击杀、0 资产失败、tick p95 **3.64ms** /
  p99 5.56ms（`guild/load-50p2a.json`）；资产不变量 7/7 为 0；8584 双浏览器
  实测创建→邀请→接受→名单→行会聊天通过（`guild/dev-8584-guild.png`）。
- 未完成：真人长时间试玩；行会经济/职位/公告/申请（TD-ECO-05、TD-CLI-25）；
  邀请与在线名单进程内（TD-SRV-16）；行会聊天每消息查询成员表（TD-SRV-17）；
  远端 CI。

## 0.34 Alpha 0.3 S5-B：行会目录与入会申请（2026-11-28）

**已完成：未入会玩家可浏览本区服全部行会并申请入会；会长在面板审批；申请
持久化，接受时事务加入并清理其他申请；迁移 `0013`；659 个单元/集成测试、
52/52 浏览器 E2E、构建与 50 人 × 2 分钟容量 sanity 通过。**

- 报告：`docs/phase-reports/alpha-03/ALPHA_03_GUILD_DIRECTORY_REPORT.md`
- ADR：`docs/ADR/ADR-049-guild-directory-and-join-applications.md`
- 证据：`docs/phase-reports/alpha-03/guild/`（目录/申请 E2E 与 8584 截图、
  负载 JSON、资产不变量）
- 目录：`guild.directory` 返回当前区服最多 50 个行会摘要（名称、会长、人数/
  上限、当前玩家是否已申请）；不含成员名单、在线状态或申请列表。
- 申请：`guild.apply` 持久化到 `guild_applications`；一个角色可申请多个行会，
  同一行会重复申请幂等；满员/已有行会/异区服给出可区分拒绝码。
- 审批：只有会长可接受/拒绝；接受锁行会行复核人数与归属、加入成员并删除
  申请人全部申请；申请人已加入其他行会时清理过期申请并返回
  `GUILD_ALREADY_IN_GUILD`；申请列表只出现在会长的私有快照。
- 客户端：未入会时显示行会列表与申请/申请中/已满状态；会长看到「入会申请」
  与接受/拒绝；申请与审批后双方名单即时更新。
- 验证：**659 测试**、全量 **52/52 E2E**（6.3 分钟）、构建通过；50 人 ×
  2 分钟 50/50、接受率 98.8%、201 击杀、0 资产失败、tick p95 **3.8ms** /
  p99 5.12ms（`guild/load-50p2a-directory.json`）；资产不变量 7/7 为 0；
  8584 双浏览器实测目录→申请→会长接受→名单 2 人通过
  （`guild/dev-8584-guild-directory.png`）。
- 工具修复：压测机器人移动目标与接近路径避开传送门，报告写完后显式退出，
  避免 50 人 2 分钟场景因个别转移或残留套接字而失败/悬挂。
- 未完成：真人长时间试玩；申请过期/数量限制与目录分页/搜索（TD-SRV-18）；
  行会公告/职位/改名（TD-CLI-25 剩余）；远端 CI。

## 0.35 Alpha 0.3 S5-C：面对面玩家交易（2026-11-28）

**已完成：同图近距双人交易——邀请/接受/拒绝、双方报价（最多 8 个整堆与
金币）、双锁定后单一 PostgreSQL 事务原子交换物品与金币、双钱包与账本、
`tradeId` 幂等；离开/过图/断线/死亡取消；683 个单元/集成测试、54/54 浏览器
E2E、构建与 50 人 × 2 分钟容量 sanity 通过；无迁移、无内容发布、协议版本
不变。**

- 报告：`docs/phase-reports/alpha-03/ALPHA_03_TRADE_REPORT.md`
- ADR：`docs/ADR/ADR-050-face-to-face-player-trading.md`
- 证据：`docs/phase-reports/alpha-03/trade/`（E2E 截图、负载 JSON、资产不变量）
- 范围与规则：同图 3 格内、双方存活；邀请 30 秒过期；一人同时一笔交易；
  只有背包物品可交易，无出售价的绑定物品被客户端隐藏且服务端拒绝。
- 结算：按角色 UUID 顺序锁双方角色行；`trade_settle` 幂等键包含 `tradeId`；
  物品先停放到负槽位、再合并/删除与正式落位，保留实例 ID 与掉落审计引用；
  钱包与两条 `currency_ledger` 同事务；失败整体回滚并保留交易供调整。
- 隐私与协议：报价与状态只走私有 `trade.state`/`trade.invite`，公开 Room
  State 不新增字段；消息与 `TRADE_*` 拒绝码为加法扩展，协议版本不变。
- 客户端：附近玩家「交易」、邀请横幅、右侧停靠交易面板（双方报价、背包整堆
  加入、金币输入、锁定/取消、完成结果）；过图/断线清理状态。
- 验证：**683 测试**、全量 **54/54 E2E**（6.3 分钟）、构建通过；50 人 ×
  2 分钟 50/50、接受率 98.7%、207 击杀、0 资产失败、tick p95 **3.61ms** /
  p99 4.46ms（`trade/load-50p2a.json`）；资产不变量 7/7 为 0；84–87 已重启
  到本切片代码，8584 可试玩。
- 未完成：真人长时间试玩；交易税/历史/部分数量/黑名单/拍卖行（TD-ECO-06）；
  交易会话仅 Room 内存（TD-SRV-19）；远端 CI 与正式美术。

## 0.36 Alpha 0.3 S6-A：三人副本「灰烬祭坛」（2026-11-28）

**已完成：队伍通过主城试炼使者开启私有实例；动态 Room 按队伍创建、私有、
人数上限来自编译地图，空置自动销毁；入口校验等级/人数/集合位置/存活；实例内
位置不持久化，离开或队伍关系结束会送回入口并写回当前 HP/MP；新增副本怪物、
13 级稀有掉落与通关提示。698 个单元/集成测试、55/55 浏览器 E2E、构建、50 人
× 2 分钟容量与资产不变量通过；内容 `2026.11.28.1` 已激活；无数据库迁移、
协议版本不变。**

- 报告：`docs/phase-reports/alpha-03/ALPHA_03_DUNGEON_REPORT.md`
- ADR：`docs/ADR/ADR-051-instanced-dungeons-and-dynamic-rooms.md`
- 证据：`docs/phase-reports/alpha-03/dungeon/`（双浏览器 8584 截图、
  E2E 截图、负载 JSON、资产不变量）
- 地图与内容：`ashen_altar`（32×24，安全区）声明入口规则
  `{ entryMapId: starter_town, entryNpcId: trial_envoy, minLevel: 8,
partyMin: 2, partyMax: 3 }`；新增祭坛守卫/灰烬祭司/祭坛守望者（Lv13 首领，
  45% 狂暴）、祭坛余烬、守望者胸甲与三职业 13 级稀有武器；主城新增
  `trial_envoy`「试炼使者」。发布并激活 `2026.11.28.1`（新增 11）。
- 服务端：`DungeonService`（团队占用、一队一实例、销毁释放）；
  `matchMaker.createRoom('dungeon_instance', { mapInstance, dungeon })` 动态
  创建；`session.transfer.roomId` 可选；实例 Room `onAuth` 校验入口地图与
  队伍归属；实例内不 checkpoint、怪物不刷新、不恢复旧掉落；每秒检查队伍
  关系并送出离线/离队成员；空置 2 秒/未进入 30 秒销毁。
- 客户端：试炼使者打开副本面板（要求、成员就位、队长进入）；非队长看到禁用
  原因；实例内显示「副本」标记与「离开副本」。
- 验证：**698 测试**（95 文件）、全量 **55/55 E2E**（6.6 分钟）、构建通过；
  50 人 × 2 分钟 50/50、接受率 98.9%、200 击杀、0 资产失败、tick p50 1.36ms
  / p95 **3.9ms** / p99 5.55ms、资产事务 p95 45.81ms
  （`dungeon/load-50p2a.json`）；资产不变量 7/7 为 0；8584 真实双浏览器完成
  进入→副本→离开。
- 部署注意：新增地图会让仍激活的旧 Release 因刷点引用失败（EL-021）。本次
  先发布并激活覆盖新刷点的 `2026.11.28.1`，Game Server 已确认刷新。
- 未完成：三人真人长时间试玩与首领完整击杀；断线超宽限的成员无法回到进行中
  的实例（TD-SRV-20）；无进入日限/门票/通关锁（TD-ECO-07）；实例级指标与
  后台列表；正式美术。

## 0.37 Alpha 0.3 S6-B：副本日常化（2026-11-28）

**已完成：每角色每天 3 次副本、全员原子扣次、首领通关奖励（500 经验/120 金币）
按实例幂等，副本面板显示剩余次数；迁移 `0014`；711 个单元/集成测试、全量
55/55 浏览器 E2E、构建、50 人 × 2 分钟容量与资产不变量通过；内容
`2026.11.28.2` 已激活；协议版本不变。**

- 报告：`docs/phase-reports/alpha-03/ALPHA_03_DUNGEON_DAILY_REPORT.md`
- ADR：`docs/ADR/ADR-052-dungeon-daily-entries-and-clear-rewards.md`
- 契约：`rules.dungeon`（每角色日限 + 通关奖励，可选、旧 Release 不受影响）、
  `dungeon.status`/`dungeon.snapshot`、`DUNGEON_DAILY_LIMIT` 与
  `dungeon_clear_reward` 资产种类。
- 持久化：迁移 `0014` 新建 `character_dungeon_entries`，唯一键按
  `(character_id, dungeon_map_id, period_key)`；周期键复用 `rules.dailyReset`，
  没有新增重置任务。
- 应用：`DungeonRunService.consume` 在事务内按角色 UUID 排序条件自增，任何
  成员无剩余即整体回滚；`AssetService.grantDungeonClearReward` 锁角色行，经验、
  钱包与 `currency_ledger(dungeon_clear)` 同事务，键为
  `dungeon-clear:<instanceId>:<characterId>`。
- 服务端：先创建实例再扣次，失败释放实例注册且不转移；首领死亡只触发一次
  通关奖励，对仍在实例内的成员逐个入队并重试。
- 客户端：试炼使者面板请求剩余次数并显示「今日剩余 N 次」；为 0 时禁用进入；
  通关奖励以系统提示与经验/金币刷新呈现。
- 验证：新增 13 条单元/集成测试（契约 2、内容 3、应用 5、服务端 3），扩展
  副本 E2E 的剩余次数断言；全量 **55/55** E2E（6.6 分钟）；50 人 × 2 分钟
  50/50、接受率 98.8%、200 击杀、0 资产失败、tick p95 **3.95ms** / p99
  4.71ms；资产不变量 7/7 为 0；内容 `2026.11.28.2` 激活后 Game Server 确认
  刷新；开发栈 84–87 已重启到本切片代码，8584 真实 Chromium 验证面板剩余
  次数（`dungeon-daily/dev-8584-dungeon-daily.png`）。
- 关闭 TD-ECO-07 的无限刷取部分；新增 TD-DATA-13（次数历史清理）与
  TD-ECO-08（规则未按副本区分）。
- 未完成：真人三人长时间试玩与次数用完后的手感；门票/每周上限与断线回填
  （TD-SRV-20 保留）；正式美术。

## 0.38 Alpha 0.3 S7-A：区服排行榜最小版（2026-11-28）

**已完成：等级/财富/行会三张只读榜单，按调用者角色所在区服查询，前 50 名并
单独返回本人（或本行会）名次与玩家在线状态；迁移 `0015`（仅索引）；719 个
单元/集成测试、全量 56/56 浏览器 E2E、构建、50 人 × 2 分钟容量与资产不变量
通过；无内容发布、协议版本不变。**

- 报告：`docs/phase-reports/alpha-03/ALPHA_03_RANKING_REPORT.md`
- ADR：`docs/ADR/ADR-053-realm-rankings-read-only-projections.md`
- 契约：`ranking.list`/`ranking.snapshot`；三张快照按 `board` 判别，条目上限
  50；玩家条目含名次、名字、职业、等级、经验/金币、行会名与在线点；行会条目
  含会长、人数与成员等级总和。
- 持久化：新增 `repositories/rankings.ts`；等级榜 `level DESC, exp DESC,
id ASC`，财富榜 `balance DESC, id ASC` 且只含正余额，行会榜按成员等级总和/
  人数/创建时间排序；迁移 `0015` 为 `characters(realm_id, level, exp)` 与
  `wallets(balance)` 建索引。
- 应用：`RankingService` 先读调用者角色得到区服与本人状态，再查询榜单；玩家
  名次用同序计数“前面还有多少人”得出，前 50 之外也一致；财富为 0 与未入会
  返回 `self: null`。
- 服务端：`ranking.list` 复用统一命令门禁，在 tick 之外异步查询；玩家榜在线
  状态由 `PlayerDirectory` 合并；发送前用契约校验，失败记录具体 issues 并
  返回 `SERVICE_UNAVAILABLE`。
- 客户端：HUD「排行」入口与右侧停靠面板（等级/财富/行会三页签、前 50、本人
  名次、在线点、行会会长/人数/总等级）；与其他右侧面板互斥，不遮挡玩家。
- 验证：新增 8 条单元/集成（契约 4、应用 4）与 1 条浏览器 E2E；全量 **719
  测试**、**56/56 E2E**（6.5 分钟）、构建通过；50 人 × 2 分钟 50/50、接受率
  98.8%、186 击杀、0 资产失败、tick p95 **3.75ms** / p99 5.34ms、资产事务
  p95 46.46ms；资产不变量 7/7 为 0；开发栈 84–87 重启并应用 `0015`；8584
  真实 Chromium 验证 50 行榜单、本人第 4,499 名、财富第 445 名、行会榜 3 个
  行会（`ranking/dev-8584-ranking.png`）。
- 新增 TD-SRV-21（榜单实时聚合、行会榜全区服扫描）与 TD-ECO-09（无赛季/
  击杀榜/首杀榜、行会榜可被小号堆高）。
- 未完成：多玩家榜单变化的真人试玩；击杀/首杀/赛季榜；远端 CI。

## 0.39 Alpha 0.3 S7-B：经济与容量门禁（2026-11-28）

**已完成：1,000 笔真实面对面结算无复制/丢失，23 项交易/审计/资产检查全部为
0；交易门禁接入 CI；50 人 × 10 分钟正式回归通过。719 个单元/集成测试、
56/56 浏览器 E2E、构建与开发库资产不变量 7/7 通过；无协议、内容、数据库或
运行时变更。**

- 报告：`docs/phase-reports/alpha-03/ALPHA_03_ECONOMIC_GATE_REPORT.md`
- 证据：`docs/phase-reports/alpha-03/economic-gate/`（两份压测 JSON、容量
  JSON、开发库资产不变量）
- 入口：`pnpm stress:trade`（`infra/scripts/tradeStress.ts`）；CI `verify`
  job 在单元/集成测试后执行。
- 工作量：25 对角色并发、每对 40 笔共 **1,000 笔成交**；每 10 轮并发重复
  提交同一 `tradeId`，每 25 轮提交超额报价；另跑 5 对低并发对照。
- 检查：每笔成交两条 `trade_settle` 命令与两条 `currency_ledger`、流水
  `delta` 和为 0、`referenceId` 全部已知、账本逐行 `balanceAfter` 与运行
  余额一致、钱包/账本一致、金币总量守恒、模板数量/行数与物品实例 ID 集合
  不变、归属按成交次数奇偶翻转、槽位/地面/负钱包等；**23/23**。
- 结果：25 对并发 1,000 笔、75 次重复提交、25 次拒绝，金币 50,000 →
  50,000、物品 250 → 250，5.62s、p50 109.00ms / p95 164.30ms；5 对对照
  p50 29.93ms / p95 47.64ms，接近实时资产事务 p95（39.32ms）。
- 容量：50 人 × 10 分钟 50/50、接受率 98.8%、926 击杀、0 资产失败；tick
  p50 1.54ms / p95 **3.91ms** / p99 5.28ms、资产事务 p95 39.32ms
  （`economic-gate/load-50p10a.json`）。
- 债务：无新增；TD-ECO-06（税/历史/部分数量/黑名单）与 TD-QA-01（容量未
  接入 CI）仍开放；压测只覆盖结算层，会话层由交易集成测试与 E2E 覆盖。
- 提交：`39cb4e3` `test(alpha-03): gate the economy with 1,000 real trade
settlements`；文档提交即本提交。
- 未完成：5 人试玩与 30 天留存；远端 CI 首次运行（含新门禁）。

## 0.40 Alpha 0.3 S8-A：装备强化（2026-11-28）

**已完成：武器/护甲实例可强化至 +5；金币与强化石逐级成本、每级 +15% 装备
自身属性（每项至少 +1）、服务端计算的属性与实例等级、重新登录/交易后保持；
强化石从 12 张掉落表、世界首领、副本与任务产出；迁移 `0016`；内容
`2026.11.28.3` 已激活。736 个单元/集成测试、58/58 浏览器 E2E、构建、50 人
× 2 分钟容量与资产不变量通过；协议版本不变。**

- 报告：`docs/phase-reports/alpha-03/ALPHA_03_ENHANCEMENT_REPORT.md`
- ADR：`docs/ADR/ADR-054-gear-enhancement-levels-and-costs.md`
- 证据：`docs/phase-reports/alpha-03/enhancement/`（8584 截图、E2E 截图、
  负载 JSON、资产不变量）
- 内容：`rules.enhancement`（上限 5、每级 150‰、材料 `enhance_stone`、
  成本 80/1 → 1,800/8）；12 张掉落表加入强化石（石甲守卫与首领必掉）；
  主线与每日任务奖励 1–2 颗；强化石不在商店出售。
- 持久化：迁移 `0016` 增加 `item_instances.enhancement_level`（默认 0，
  数据库 0..10 检查）；等级随实例移动。
- 事务：新命令 `inventory.enhance`；`AssetService.enhance` 单事务锁角色、
  幂等命令、条件扣金币并写 `currency_ledger(reason=enhancement)`、按最早
  槽位扣材料、等级 +1；金币或材料不足整体回滚；重复命令零消耗。
- 服务端：所有装备属性计算（击杀、副本、任务、交易、登录）统一走强化后的
  加成；提交后更新战斗 profile 并发送 `inventory.enhance.result`。
- 客户端：背包/装备槽显示 `+N` 与下一级成本；资源不足/满级禁用；成功后
  toast、日志与背包脉冲；纯函数 `planEnhancement` 决定按钮状态。
- 验证：**736 测试**、全量 **58/58 E2E**（6.7 分钟）、构建通过；50 人 ×
  2 分钟 50/50、接受率 98.8%、191 击杀、0 资产失败、tick p95 **4.17ms** /
  p99 5.5ms、资产事务 p95 50.84ms（`enhancement/load-50p2a.json`）；资产
  不变量 7/7 为 0；8584 真实 Chromium 完成 +1、攻击 19、金币 420。
- 内容发布：`2026.11.28.3`（checksum `40f6d973…`，新增 2、变更 18）；
  Game Server 日志确认刷新；开发栈 84–87 已重启到本切片代码。
- 债务：新增 TD-ECO-10（强化石产出与成本未校准）、TD-ECO-11（强化后出售价
  不变）、TD-CLI-26（无铁匠 NPC/动画/失败保护）。
- 未完成：真人试玩与强化经济校准；远端 CI；失败/降级、保护道具与按品质
  上限未实现。

## 0.41 Alpha 0.3 S8-B：自动战斗技能循环（2026-11-28）

**已完成：服务端自动攻击循环按内容阈值施放职业技能——战士重击/破军斩/
铁布衫、法师火球/陨石/魔法盾、道士施毒/治愈/灵魂火符；技能冷却、法力与
射程仍由战斗世界裁定；无数据库迁移、协议版本不变；内容 `2026.11.28.4`
已激活。754 个单元/集成测试、60/60 浏览器 E2E、构建、50 人 × 2 分钟容量
与资产不变量通过。**

- 报告：`docs/phase-reports/alpha-03/ALPHA_03_AUTO_COMBAT_REPORT.md`
- ADR：`docs/ADR/ADR-055-server-owned-auto-combat-skill-rotation.md`
- 证据：`docs/phase-reports/alpha-03/auto-combat/`（E2E 与 8584 截图、
  负载 JSON、资产不变量）
- 内容：`rules.autoCombat = { healBelowPermille: 600,
shieldBelowPermille: 800, mpReservePermille: 100 }`；整体可选，旧 Release
  保持普通攻击与 checksum。
- 领域：`selectAutoCombatAction` 纯函数（治疗 → 护盾 → DoT → 直接伤害 →
  普攻，最新技能优先，攻击技能保留法力）；`CombatWorld.autoAttackStep`
  复用 `castSkill` / `basicAttack`，施法被拒绝时回退普攻。
- 服务端：自动攻击节拍内调用 `autoAttackStep`；施法与普攻共用攻击间隔、
  事件广播、指标与目标状态通知；`combat.profile.autoCombat` 供客户端显示
  「自动施法」。
- 客户端：技能坞显示「自动施法」；施法动画、冷却条与日志复用既有战斗事件；
  技能未命中日志显示技能名。
- 修复：技能未命中的 `miss` 事件带 `skillId`，strict 线缆 schema 此前拒绝并
  导致 Game Server 退出；已加字段、契约测试与强制未命中的领域测试。
- 验证：**754 测试**、全量 **60/60 E2E**（6.9 分钟）、构建通过；50 人 ×
  2 分钟 50/50、接受率 98.8%、196 击杀、0 资产失败、tick p95 **3.83ms** /
  p99 4.83ms、资产事务 p95 43.72ms（`auto-combat/load-50p2a.json`）；资产
  不变量 7/7 为 0；8584 真实 Chromium 法师自动火球、目标 50→34。
- 内容发布：`2026.11.28.4`（checksum `96e5d1dc…`，新增 `rules.autoCombat`）；
  Game Server 22:02:14 确认刷新；开发栈 84–87 已重启到本切片代码。
- 债务：关闭 TD-CLI-19 的“自动战斗只用普攻”部分；新增 TD-ECO-12（阈值未
  校准）与 TD-CLI-27（无玩家级自动技能开关）；自动喝药仍属 TD-CLI-19
  剩余。
- 未完成：真人试玩与阈值校准；远端 CI；5 人试玩与 30 天留存。

## 0.42 Alpha 0.3 S9-A：副本断线回填（2026-11-29）

**已完成：副本内掉线超过 15 秒重连宽限的成员保留 120 秒座位与队伍身份，队伍
名单显示“断线”；重新登录后由服务端送回原实例的原位置，不重复扣每日次数；
座位过期/实例销毁时离线成员按正常离队处理。782 个单元/集成测试（新增 6）、
全量 63/63 浏览器 E2E、构建、50 人 × 2 分钟容量与资产不变量通过；无数据库
迁移、无内容发布、协议版本不变。**

- 报告：`docs/phase-reports/alpha-03/ALPHA_03_DUNGEON_RECONNECT_REPORT.md`
- ADR：`docs/ADR/ADR-057-dungeon-seats-and-reconnect-routing.md`
- 证据：`docs/phase-reports/alpha-03/dungeon-reconnect/rejoined.png`
- 座位：`DungeonService` 新增 `characterId -> DungeonSeat`；只有宽限到期的
  非自愿离开创建；TTL 120 秒（测试可用 `world.dungeonSeatTtlMs`）；
  `release(roomId)` 与实例销毁清理座位。
- 队伍与在线：座位成员保留队伍、在线目录 `markOffline`，名单显示“断线”；
  过期的离线成员执行 `parties.leave`，已在线成员只释放座位。
- 回填：固定世界 Room `onJoin` 按座位发送既有的
  `session.transfer { roomId }`；副本 `onJoin` 按座位坐标/朝向与 HP/MP
  出生并消费座位；不经过 `dungeon.enter`。
- 生命周期：空实例在座位存在时保持存活，最后座位过期后按空置规则销毁。
- 验证：新增 4 条座位单元、2 条真实 PostgreSQL + Room 集成、1 条真实浏览器
  E2E；782 测试、全量 63/63 E2E、构建、50 人 × 2 分钟容量（tick p95
  4.04ms、0 资产失败）与资产不变量 7/7 通过，详见报告。
- 债务：TD-SRV-20 部分关闭（宽限后回填），剩余进程重启/多进程实例注册；
  新增 TD-SRV-22（空实例等待座位期间继续 tick、TTL 未校准）。
- 未完成：座位跨重启/多进程；120 秒与离线队长保留的真人校准；远端 CI。

## 0.43 Alpha 0.3 S10-A：PvP 击杀战绩与竞技榜（2026-11-29）

**已完成：野外 PvP 击杀由服务端资产事务记录有效击杀、死亡与荣誉，首领击杀
并入击杀奖励事务；新增击杀榜与首领榜，客户端显示击杀/阵亡/荣誉。790 个
单元/集成测试（新增 8）、全量 63/63 浏览器 E2E、构建、50 人 × 2 分钟容量与
资产不变量通过；迁移 `0017`、内容 `2026.11.29.1`、协议版本不变。**

- 报告：`docs/phase-reports/alpha-03/ALPHA_03_PVP_RECORD_REPORT.md`
- ADR：`docs/ADR/ADR-058-pvp-kill-records-honour-and-combat-boards.md`
- 证据：`docs/phase-reports/alpha-03/pvp-record/`
- 记录：`AssetService.recordPvpKill` 按角色 id 升序锁定两行，幂等键
  `pvp:<deathId>`；`victim.level >= killer.level - honorLevelGap` 才计入
  `pvp_kills` 与荣誉，`pvp_deaths` 无条件 +1；内容 `rules.pvp` 可选，
  历史 Release 不发荣誉、checksum 不变。
- 首领：`grantKillReward` 在同一事务内按内容 `monster.boss` 增加
  `boss_kills`；回滚与重放不移动计数。
- 榜单：`ranking.list` 增加 `pvp`/`boss`；只读、区服隔离，击杀榜按击杀/
  荣誉/角色 id 排序，首领榜按计数/角色 id 排序，无有效计数时本人不上榜。
- 客户端：排行榜「击杀」「首领」标签与本人战绩行；无记录时明确提示。
- 兼容：迁移 `0017` 为四个非负计数列、两个索引与一个 CHECK；协议版本不变，
  board 枚举与条目 `deaths`/`honor` 为加法字段。
- 验证：契约/内容/应用/真实 Room 集成与浏览器 E2E 覆盖计入/不计入、幂等、
  自我击杀拒绝、首领计数、排序与并列决胜、未上榜与真实击杀后的榜首展示；
  790 测试、63/63 E2E（7.8 分钟）、构建、50 人 × 2 分钟容量（tick p95
  4.6ms、0 资产失败）、资产不变量 7/7 与 8584 空榜实测通过；内容
  `2026.11.29.1` 已激活，Game Server 确认刷新。
- 债务：TD-ECO-09 部分关闭（击杀榜/首领榜已交付）；新增 TD-ECO-14（荣誉无
  消耗端、数值未校准）与 TD-ECO-15（防刷只有等级差）。
- 未完成：荣誉商店/赛季/首杀；8584 双人人工试玩与远端 CI。

## 0.44 Alpha 0.3 S10-B：荣誉商店与防刷（2026-11-29）

**已完成：主城「荣誉使者」用荣誉兑换 5 件不可出售、不可交易的物品；同一
杀手对同一受害者的重复击杀按内容窗口递减；击杀与兑换写荣誉流水。808 个
单元/集成测试（新增 18）、全量 63/63 浏览器 E2E、构建、50 人 × 2 分钟容量与
9 项资产不变量通过；迁移 `0018`/`0019`、内容 `2026.11.29.2`、协议版本不变。**

- 报告：`docs/phase-reports/alpha-03/ALPHA_03_HONOR_SHOP_REPORT.md`
- ADR：`docs/ADR/ADR-059-honour-vendor-and-diminishing-returns.md`
- 证据：`docs/phase-reports/alpha-03/honor-shop/`、
  `docs/phase-reports/alpha-03/pvp-record/e2e-honor-*.png`
- 内容：荣誉疗伤药（10 荣誉）、荣誉守卫胸甲（300，Lv.10）、三职业 10 级
  荣誉武器（各 500）；全部无出售价、不可交易；`rules.pvp.diminishing` 为
  30 分钟 / 3 次全额 / 3 次半额 / 之后 0，缺省时用代码默认值。
- 防刷：`AssetService.recordPvpKill` 在双行锁内查询同目标滚动窗口计数，
  `honorForKill` 纯函数计算实发荣誉；同事务写 `pvp_kill_events`、荣誉流水与
  角色计数；重复死亡事件仍由 `pvp:<deathId>` 幂等。
- 兑换：复用 `shop.catalog`/`shop.buy`；荣誉商品校验等级，条件扣减荣誉，
  与物品放入背包同事务，不足返回 `INSUFFICIENT_HONOR`；命令种类
  `honor_purchase` 区分审计；荣誉商店不支持出售。
- 持久化：迁移 `0018` 新建 `pvp_kill_events`；迁移 `0019` 为历史正荣誉余额
  补期初流水；金币流水与钱包不变量只统计 `gold`，新增荣誉流水与负荣誉检查。
- 客户端：商店按商人货币过滤商品，荣誉商店显示荣誉余额、隐藏出售页签、
  显示“荣誉”价格；HUD 商店按钮显示最近商人名字；击杀后立即刷新快照。
- 验证：808 测试、63/63 E2E（7.7 分钟）、`pnpm verify`、50 人 × 2 分钟
  （tick p95 3.79ms、0 资产失败）、资产不变量 9/9 与 8584 荣誉使者面板实测
  通过；内容 `2026.11.29.2`（checksum `b344a9fe…`）已激活。
- 债务：TD-ECO-14 部分关闭（荣誉已有消耗端，价格/数值待校准）；TD-ECO-15
  部分关闭（同目标递减与击杀事件审计已交付，账号级检测/告警仍开放）。
- 未完成：8584 双人完整试玩、远端 CI；荣誉商店轮换/赛季、首杀仍开放。

## 0.45 Alpha 0.3 S11-A：队伍助攻计入击杀任务（2026-11-29）

**已完成：队友击杀会推进范围内每名队员自己的活动击杀任务；助攻事务同时提交
经验与任务进度并下发客户端；金币与掉落仍只归归属者。809 个单元/集成测试、
全量 63/63 浏览器 E2E、构建、50 人 × 2 分钟容量与 9 项资产不变量通过；无
迁移、无内容发布、协议版本不变。**

- 报告：`docs/phase-reports/alpha-03/ALPHA_03_PARTY_QUEST_CREDIT_REPORT.md`
- ADR：`docs/ADR/ADR-060-party-kill-quest-credit.md`（修订 ADR-035 §4.4）
- 证据：`docs/phase-reports/alpha-03/party-quest-credit/`（双人 8584 截图、
  负载 JSON、不变量报告）
- 应用：`PartyKillRewardOutcome` 增加 `questUpdates`；
  `grantPartyKillExperience` 在锁定成员角色行与幂等命令后调用
  `advanceQuestsOnKill`，经验、任务与幂等行同事务提交/回滚。
- 服务端：`applyPartyReward` 下发 `quest.update`，升级时重发任务快照；资格
  沿用同队、存活、在线、12 格内，`assistSharePermille = 0` 时整体关闭。
- 验证：809 测试（新增 1）、63/63 E2E（7.8 分钟）、`pnpm verify`、50 人 ×
  2 分钟（tick p95 3.57ms、0 资产失败）、资产不变量 9/9；8584 双浏览器从
  0/3 同步变为 1/3。
- 未完成：收集任务仍按各自背包、不随队友击杀共享；助攻范围与任务节奏待
  试玩校准；远端 CI、5 人试玩与 30 天留存仍是硬门禁。

## 0.46 Alpha 0.3 S12-A：主城拍卖行（2026-11-29）

**已完成：主城「拍卖师」与异步拍卖行——整堆上架进入 `auction` 托管容器、
原子购买（买家扣款/卖家税后入账/成交税/物品转移）、下架返还、到期取回、
手续费与在售上限；在线卖家收到资产快照与面板刷新。827 个单元/集成测试、
全量 64/64 浏览器 E2E、构建、50 人 × 2 分钟容量与 12 项资产不变量通过；
迁移 `0020`、内容 `2026.11.29.3`、协议版本不变。**

- 报告：`docs/phase-reports/alpha-03/ALPHA_03_AUCTION_REPORT.md`
- ADR：`docs/ADR/ADR-061-town-auction-house-escrow-and-settlement.md`
- 证据：`docs/phase-reports/alpha-03/auction/`（E2E 与 8584 截图、负载 JSON、
  不变量报告）
- 持久化：`auction_listings` 保存模板/数量/强化/价格/状态/买家/税/所得/到期；
  活跃列表对物品实例建部分唯一索引；`item_instances` 增加 `auction` 容器。
- 事务：上架扣手续费并写 `auction_fee`；购买按 UUID 顺序锁双方角色、条件扣
  买家金币、卖家按税后入账并写两条流水、物品移入买家背包、列表标记已售；
  背包满/金币不足整体回滚；命令幂等，重复购买不二次扣款。
- 内容：`rules.auction`（5% 税、2% 手续费最低 1、8 件在售、72 小时、3 格）；
  主城 `(17,7)` 新增拍卖师；缺失规则时拍卖行不开放，旧 Release checksum 不变。
- 客户端：右停靠「购买/上架/我的」面板、手续费与到手金额、在售剩余时间、
  到期取回；HUD 拍卖师按钮与 NPC 点击。
- 验证：827 测试（新增 18）、64/64 E2E（8.0 分钟）、`pnpm verify`、50 人 ×
  2 分钟（tick p95 3.26ms、0 资产失败）、资产不变量 12/12；8584 单人上架/
  下架实测通过。
- 未完成：过期列表无邮件强制归还（TD-ECO-17）、无搜索/分类/分页/竞拍
  （TD-CLI-29）、费率与上限未校准（TD-ECO-18）、列表历史无归档
  （TD-DATA-15）；远端 CI、5 人试玩与 30 天留存仍是硬门禁。

## 0.47 Alpha 0.3 S12-B：世界频道（2026-11-29）

**已完成：补齐路线图的“世界/队伍/公会/私聊”频道——`world` 经进程在线目录
跨地图/副本投递到所有在线玩家，发送者收到回显；复用过滤/禁言/聊天桶并增加
10 秒独立冷却，客户端新增世界页签、发视频道、频道标签与倒计时。830 个单元/
集成测试、全量 65/65 浏览器 E2E、构建、50 人 × 2 分钟容量与 12 项资产不变量
通过；无迁移、无内容发布、协议版本不变。**

- 报告：`docs/phase-reports/alpha-03/ALPHA_03_WORLD_CHAT_REPORT.md`
- 证据：`docs/phase-reports/alpha-03/world-chat/`（E2E 与 8584 截图、负载 JSON、
  不变量报告）
- 契约：`CHAT_CHANNELS` 追加 `world`；新增 `WORLD_CHAT_COOLDOWN_MS = 10 秒`；
  `chat.send` 省略频道仍是地图聊天，`world` 不接受目标字段。
- 服务端：`PlayerDirectory.broadcast` 只投递已连接且有 Room 的 presence，
  过图间隙跳过；发送者也在 presence 中，回显与广播同路径。每会话新增
  `worldChatReadyAt`，冷却中返回 `RATE_LIMITED` 与 `retryAfterMs`；被过滤或
  禁言的消息不占用冷却。
- 客户端：筛选页签与发言频道新增「世界」，青色频道标签；自己的回显到达后
  发送按钮显示「世界 Ns」并禁用，显示上限钳到 10 秒。
- 测试修复：`classes.spec` 的短攻击片段原先靠 50–200ms 轮询采样，软件渲染
  与 2 worker 下连续两轮全量失败；改为角色表现层记录最近 64 次片段切换，
  E2E 断言本回合历史中出现过 `attack`，不降低断言（EL-064）。
- 验证：830 测试（新增 3）、65/65 E2E（8.3 分钟）、`pnpm verify`、50 人 ×
  2 分钟（tick p95 3.56ms、0 资产失败）、资产不变量 12/12；8584 真实
  Chromium 世界频道发言与「世界 10s」倒计时实测通过。
- 未完成：世界频道无持久化历史/独立审核、多进程需 fanout（TD-SRV-23）；
  10 秒冷却未内容化、无等级门槛/喇叭道具（TD-CLI-31）；远端 CI、5 人试玩与
  30 天留存仍是硬门禁。

## 0.48 Alpha 0.3 S13-A：主城邮箱与拍卖到期归还（2026-11-29）

**已完成：标准 MMO 邮箱最小闭环——拍卖到期未售出的物品转成系统邮件，玩家在
主城邮箱旁一次性领取附件与金币；领取是单个资产事务，背包满整体回滚，重复
领取幂等，未领取不可删除。840 个单元/集成测试、全量 66/66 浏览器 E2E、构建、
50 人 × 2 分钟容量与 15 项资产不变量通过；迁移 `0021`、无内容发布、协议版本
不变。**

- 报告：`docs/phase-reports/alpha-03/ALPHA_03_MAILBOX_REPORT.md`
- ADR：`docs/ADR/ADR-062-town-mailbox-and-offline-delivery.md`
- 证据：`docs/phase-reports/alpha-03/mail/`（E2E/8584 截图、负载 JSON、不变量）
- 持久化：迁移 `0021` 新建 `mail_messages`、`mail_attachments`，为
  `item_instances` 增加 `mail` 容器与 CHECK；`source_listing_id` 唯一部分索引
  保证一个到期列表最多一封邮件。
- 应用：`MailService` 负责惰性到期转换、私有快照、已读与删除保护；
  `AssetService.claimMail` 锁角色/邮件/附件，按背包模拟放置全部附件，金币与
  `currency_ledger(reason=mail_claim)` 同事务入账，失败整体回滚。
- 服务端：`mail.list/read/claim/delete` 复用命令门禁与距离校验；邮箱 NPC
  `town_mailbox` 位于主城 `(19,8)`，出生点 3 格内；公开 Room State 不变。
- 客户端：右停靠邮箱面板（未读点、正文、附件图标、金币、领取、删除），HUD
  显示「邮箱 N」未读数。
- 测试：新增 10 条单元/集成（契约 6、真实 PostgreSQL 5 含空邮件删除）与
  `tests/e2e/mail.spec.ts`；全量 **840 测试**、**66/66 E2E**（8.4 分钟）。
- 容量与资产：50 人 × 2 分钟 50/50、接受率 98.9%、0 资产失败、tick p95
  **2.82ms**；资产不变量 **15/15 为 0**。
- 开发栈：84–87 已重启到本切片代码，迁移 `0021` 已应用；8584 真实 Chromium
  打开邮箱并显示空邮箱引导。
- 提交：`beff4cb` `feat(alpha-03): deliver expired auction items through a town mailbox`。
- 未完成：转换仍以卖家打开邮箱为触发，无全局定时清扫（TD-ECO-17 剩余）；
  邮件无过期清理/归档（TD-DATA-16）；只有系统邮件，未读不主动推送；远端 CI、
  5 人试玩与 30 天留存仍是硬门禁。

## 0.49 Alpha 0.3 S13-B：玩家邮件与异步资产投递（2026-11-29）

**已完成：同区服任意角色（在线或离线）可互寄金币与最多 8 堆背包物品；寄出
锁寄件角色、幂等 `mail_send`，物品移入收件人 `mail` 容器、金币扣除与
`mail_send` 账本同事务；收件人回城领取复用既有原子事务，在线收件人收到
私有 toast，信件可一键回信。847 个单元/集成测试、全量 67/67 浏览器 E2E、
构建、50 人 × 2 分钟容量与 15 项资产不变量通过；迁移 `0022`、无内容发布、
协议版本不变。**

- 报告：`docs/phase-reports/alpha-03/ALPHA_03_PLAYER_MAIL_REPORT.md`
- ADR：`docs/ADR/ADR-063-player-to-player-mail.md`
- 证据：`docs/phase-reports/alpha-03/player-mail/`（E2E/8584 截图、负载 JSON、
  不变量）
- 契约：`mailSendCommandSchema`（收件人、主题、正文、金币、物品 id）；
  `MAIL_SENDERS` 增加 `player`；5 个拒绝码；`mail_send` 资产种类；
  `systemNotice.toast` 可选加法字段；`PROTOCOL_VERSION` 不变。
- 持久化：迁移 `0022` 为 `mail_messages` 增加 `sender_character_id`
  （`ON DELETE SET NULL`）、`player` CHECK 与索引；不新增表或容器。
- 应用：`AssetService.sendMail` 锁寄件角色、按 `mail_send` 与 commandId
  幂等，按区服 + NFKC 名解析收件人，校验可交易物品与金币，邮件/附件/物品
  归属/钱包/账本同事务；收件人领取仍走 `claimMail`。
- 服务端：`mail.send` 复用命令门禁与邮箱 NPC 距离校验；提交后提示寄件人，
  并通过 `PlayerDirectory` 向在线收件人投递带 toast 的私有提示。
- 客户端：邮箱面板增加「收件箱 / 写信」页签、收件人/主题/正文/金币/附件
  多选、提交后按资产快照清空；玩家信件详情「回信」预填收件人与主题。
- 测试：新增 7 条单元/集成（契约 4、真实 PostgreSQL 3）与
  `tests/e2e/playerMail.spec.ts`；全量 **847 测试**、**67/67 E2E**（8.4 分钟）。
- 容量与资产：50 人 × 2 分钟 50/50、接受率 98.7%、191 击杀、0 资产失败、
  tick p95 **3.57ms**；资产不变量 **15/15 为 0**。
- 开发栈：84–87 已重启到本切片代码，迁移 `0022` 已应用；8584 双浏览器完成
  离线寄信、重登领取、回信与在线 toast。
- 提交：`6980a7c` `feat(alpha-03): let players mail items and gold`。
- 未完成：无已发送列表/撤回/邮寄费/日限（TD-CLI-33）、正文无过滤/举报
  （TD-CLI-34）、容量检查不加收件人行锁；离线未读仍要在登录后打开邮箱才能
  看到（TD-CLI-32 剩余）；远端 CI、5 人试玩与 30 天留存仍是硬门禁。

## 0.50 Alpha 0.3 S15-A：拍卖行竞价与到期自动结算（2026-11-30）

**已完成：在售物品可在一口价以下竞价，金币当场托管；被超过、一口价买走或
卖家下架时恰好退回一次；到期后最高出价者收到物品邮件、卖家收到税后金币
邮件。浏览、打开邮箱与每 60 秒后台清扫共用同一幂等结算。860 个单元/集成
测试（新增 9）、拍卖 E2E 2/2、构建、50 人 × 2 分钟容量与 19 项资产不变量
通过；迁移 `0023`，无内容发布，协议版本不变。**

- 报告：`docs/phase-reports/alpha-03/ALPHA_03_AUCTION_BIDDING_REPORT.md`
- ADR：`docs/ADR/ADR-064-auction-bids-and-settlement.md`
- 证据：`docs/phase-reports/alpha-03/auction/`（出价、赢家邮件、卖家金币邮件
  截图）、`.../auction-bidding/load-50p2a.json`
- 持久化：迁移 `0023` 新建 `auction_bids`；部分唯一索引保证一件在售最多一条
  `active` 出价；金额为正、状态闭集由 CHECK 约束；列表行不冗余最高价。
- 契约：`auction.bid`、4 个拒绝码、资产种类 `auction_bid`、列表可选
  `bidAmount`/`highestBidderId`（后者只回显给出价者）、快照可选 `biddings`。
- 事务：出价按 UUID 顺序锁出价者/卖家/原最高出价者再锁列表，幂等认领后才
  校验；扣款写 `auction_bid`，原出价转 `outbid` 并退款（幂等键为原出价行
  id）。一口价/下架在钱包写入后退款。结算不写钱包与账本：物品改归赢家并寄
  附件邮件，卖家收到税后金币邮件，领取时才入账。
- 服务端：`auction.bid` 复用命令门禁与拍卖师距离校验；退款者收到私有提示、
  资产快照与面板刷新；卖家收到面板刷新；`server.ts` 新增 60 秒清扫定时器。
- 客户端：购买页签显示“当前价/一口价”、出价输入与领先状态；「我的竞价」
  页签列出托管中的出价；提示说明退回规则。
- 测试：新增 9 条（契约 3、应用集成 5、真实 Room 1）与拍卖 E2E 第二条
  （到期结算）；既有“到期取回”用例改为“到期即寄回邮箱”。
- 容量与资产：50 人 × 2 分钟 50/50、接受率 100%、tick p50 1.78ms / p95
  **5.79ms** / p99 6.47ms、0 资产失败；资产不变量 **19/19 为 0**（新增 4 项）。
- 开发栈：迁移 `0023` 已应用；84–87 于 06:00 重启到本切片代码（进程组 17012）。
- 未完成：保留价/加价幅度/防狙击延时/带出价下架的取舍（TD-ECO-19）；多进程
  重复扫描（TD-SRV-24）；8584 人工试玩与远端 CI。

## 1. 当前阶段

**Alpha 0.3 进行中：S1“组队、共享经验与掉落、跨图保留”、S2“世界首领灰烬
魔像”、S3-A“每日任务与留存循环”、S3-B“一键任务导航、全局面板与远程接取”、
S3-C“十步主线任务链与废墟斥候”、S3-D1“收集类任务目标”、S3-E“归属、自动
拾取与争夺掉落”、S3-D2“到达类任务目标”、S3-M“八方向移动与键盘操作”、
S4-A“队伍社交（聊天、移交、踢人）”、S4-B“好友系统与聊天标准布局”、
S4-C“好友私聊与在线目录”、S4-C2“聊天体验”、S4-D“到达目标世界标记”、
S4-E“队伍在场感与最近同玩”、S5-A“行会最小闭环”、S5-B“行会目录与入会
申请”、S5-C“面对面玩家交易”、S6-A“三人副本”、S6-B“副本日常化”、S7-A
“区服排行榜”、S7-B“经济与容量门禁”、S8-A“装备强化”、S8-B“自动战斗技能
循环”、S8-C“自动战斗喝药”、S9-A“副本断线回填”、S10-A“PvP 击杀战绩与
竞技榜”、S10-B“荣誉商店与防刷”、S11-A“队伍助攻任务”、S12-A“主城拍卖行”、
S12-B“世界频道”、S13-A“主城邮箱与拍卖到期归还”、S13-B“玩家邮件”、
S14-A“拍卖行浏览”与 S15-A“拍卖行竞价”已完成。
Alpha 0.2 的 S1 商店、S2 三职业、S3 怪物威胁与死亡代价、S4-A 装备与背包、
S4-B 废墟区域与 8–10 级成长线、S4-C 物品图标、S4-D HUD 重排、S4-E 场景
可读性、S4-F tick 剖析、S4-G 任务链均已完成；S4 仅剩正式美术（TD-CLI-13）。

Alpha 0.3 以“玩家为什么每天回来”为目标，按任务 → Boss/副本 → 组队/社交 →
交易/竞技的顺序推进。S1 交付合作关系，S2 交付第一个值得组队挑战的世界目标：
5,200 HP、半血狂暴、3 分钟刷新与独占掉落的废墟首领；S3-A 交付可重复的每日
目标，S3-B 把接取、狩猎、返回与交付压缩成一次点击，S3-C 把主线扩展到 10 步
并在废墟入口引入斥候发布者，S3-D1/2 把任务目标扩展到收集与到达；S6-B 把副本变成每日循环——每角色每天
3 次、全员原子扣次、首领通关奖励与剩余次数显示。Boss 阶段由
内容 `enrage` 描述、领域层执行（ADR-037）；日常重置由内容
`rules.dailyReset` 描述、周期键与纯函数执行
（ADR-038）。Boss 刷新计时器属于
地图 Room 进程内状态，多进程部署前需要共享协调（TD-SRV-12，与 TD-SRV-11
同类）。范围见 `docs/PROJECT_ROADMAP.md` 第 4 节、
`docs/ALPHA_03_EXECUTION_PLAN.md`、ADR-035/036/037/038 与切片报告。

门禁缺口：Alpha 0.3 的工程门禁已由 S7-B 补齐——1,000 笔真实结算与 23 项
资产/审计检查通过，50 人 × 10 分钟正式回归 50/50、接受率 98.8%、926 击杀、
tick p95 3.91ms / p99 5.28ms、0 资产失败
（`alpha-03/economic-gate/load-50p10a.json`），交易门禁已接入 CI。剩余门禁
是 5 人试玩、30 天留存与远端 CI 首次运行（代码已于 2026-11-26 首次推送）。
S12-A 交付主城拍卖行后，路线图“主城拍卖行或摆摊最小版本”的缺口已关闭；
开发栈 84–87 已重启到 S12-A 代码，Game Server 内容 `2026.11.29.3`，迁移
`0020`，资产不变量 12/12 为 0。排行榜查询在 tick 之外、按区服实时投影，
不写资产；行会榜整区服聚合的规模风险记为 TD-SRV-21。拍卖浏览在 tick 之外，
惰性过期只更新列表状态，不移动物品；过期物品长期滞留记为 TD-ECO-17。

## 2. 阶段进度

| 阶段                            | 状态       | 说明                                                                            |
| ------------------------------- | ---------- | ------------------------------------------------------------------------------- |
| 阶段 0：工程底座                | 已完成     | 工程、依赖、质量门禁、数据库、健康检查、文档                                    |
| 阶段 1：双浏览器联机切片        | 已完成     | 测试地图、world_map Room、服务端移动、双浏览器可见、重连、HUD、E2E              |
| 阶段 2：账号与票据              | 已完成     | 账号/会话、Argon2id、角色、一次性 ticket、角色租约、位置持久化、E2E             |
| 阶段 3：地图与世界状态          | 已完成     | Tiled 地图、map-runtime、地图实例/传送、AOI、节流 checkpoint、聊天              |
| 阶段 4：怪物与战斗              | 自动化完成 | game-domain、两怪物、技能、CombatEvent、复活；手工验收未单独记录                |
| 阶段 5：掉落与资产持久化        | 自动化完成 | game-application、物品/掉落/背包/装备/金币/经验、重登恢复、E2E                  |
| 阶段 6：聊天、PK 与体验         | 自动化完成 | 安全区、PvP、死亡复活、聊天过滤、系统消息、小地图/角色面板、音效                |
| 阶段 7：运营后台与内容发布      | 待实测     | 管理员 RBAC、审计、Outbox、Kick/Ban/Mute、内容 Draft/Release/回滚               |
| 阶段 8：质量、压测、部署与恢复  | 自动化完成 | 生产镜像/edge、指标告警、Realm 绑定、备份恢复、重启/Outbox 演练、压测           |
| 阶段 9：MVP 收口与工程隔离      | 自动化完成 | 一次性测试库、WS 入站/连接/断线/重连指标、负载证据、ADR-024                     |
| 阶段 10：MVP 全面审计与规划     | 完成       | 15 维审计、真实运行、独立库 E2E、50 人压测、恢复/备份、Alpha 路线               |
| Alpha 0.1：可信度与体验止血     | 完成       | CI/E2E 隔离、8 项 P1、自动攻击、AOI 事件、Room 第一阶段拆分、容量回归           |
| Alpha 0.2 S1：主城商店与经济    | 完成       | 内容价格、买卖事务、启动金币、商店面板、独立审查与修复                          |
| Alpha 0.2 S2：三职业与资源      | 完成       | 法力回复、9 个技能/等级解锁、DoT/护盾、三职业外观与动作；TD-CLI-06 关闭         |
| Alpha 0.2 S3-A：怪物威胁        | 完成       | 远程/重甲/精英、扑击前摇与可闪避预警、内容 `2026.11.26.3`                       |
| Alpha 0.2 S3-B：死亡代价        | 完成       | PvE 经验损失（不降级、10 级前保护）、规则内容化、复活点编译进地图               |
| Alpha 0.2 S4-A：装备与背包      | 完成       | 17 件装备、稀有品质、掉落与商店、属性对比与整理；内容 `2026.11.26.5`            |
| Alpha 0.2 S4-B：废墟与 8–10 级  | 完成       | 第三张野外地图、3 种 8–10 级怪、9–10 级装备、大药水；内容 `2026.11.26.6`        |
| Alpha 0.2 S4-C：物品图标        | 完成       | 37 件物品图标图集、类型/通用回退、背包/装备/商店/掉落统一品质；无内容发布       |
| Alpha 0.2 S4-D：HUD 重排        | 完成       | 角色状态板、可收起聊天、右停靠商店、右栏高度翻倍；37 个 E2E；无服务端变更       |
| Alpha 0.2 S4-E：场景可读性      | 完成       | 地面掉落物品图标、名字标签优先级避让；38 个 E2E；TD-CLI-15/16 关闭              |
| Alpha 0.2 S4-F：tick 剖析       | 完成       | AOI 每 tick 去重刷新、复用 Set；50 人 p95 14.75 → 5.34ms；无协议变更            |
| Alpha 0.2 S4-G：任务链          | 完成       | 三步击杀任务、接取/交付事务、追踪器与面板；内容 `2026.11.26.7`；39 个 E2E       |
| 体验修复：战斗 HUD              | 完成       | 战斗信息右栏可收起、技能坞居中、玩家列表内滚动，修复遮挡与点击拦截              |
| Alpha 0.3 S1：组队与共享经验    | 完成       | 邀请/接受/离开、跨图名单、共享经验/掉落；内容 `2026.11.27.1`；40 个 E2E         |
| Alpha 0.3 S2：世界首领          | 完成       | 灰烬魔像、二阶段狂暴、地图公告、首领 HUD 与掉落；内容 `2026.11.27.2`；41 个 E2E |
| 移动手感修复                    | 完成       | 重寻路不回格中心、自动攻击路径预测；519 测试、43 E2E；无内容发布                |
| Alpha 0.3 S3-A：每日任务        | 完成       | 内容化重置、周期键、2 个日常；内容 `2026.11.27.3`；530 测试、43 E2E             |
| Alpha 0.3 S3-B：一键任务导航    | 完成       | 全局面板、远程接取、自动寻路/战斗、跨图返回与到达交付；541 测试、45 E2E         |
| Alpha 0.3 S3-C：十步主线        | 完成       | 10 步链、废墟斥候、面板分组与主线优先；内容 `2026.11.27.4`；551 测试、46 E2E    |
| Alpha 0.3 S3-D1：收集任务       | 完成       | 背包进度、交物事务、两条任务；内容 `2026.11.27.5`；566 测试、47 E2E             |
| Alpha 0.3 S3-E：归属与拾取      | 完成       | 怪物归属、自动拾取/飞行动效、争夺掉落、远处走近；内容 `2026.11.27.6`；576 测试  |
| Alpha 0.3 S3-D2：到达任务       | 完成       | 位置裁定、一键探索、每日周期隔离；内容 `2026.11.27.7`；587 测试、48 E2E         |
| Alpha 0.3 S4-A：队伍社交        | 完成       | 队伍聊天（跨图）、队长移交、踢人；无迁移/内容；613 测试、50 E2E                 |
| Alpha 0.3 S4-B：好友与聊天      | 完成       | 好友申请/列表/在线/跨图邀请、聊天筛选与发言选择；迁移 0011；623 测试、51 E2E    |
| Alpha 0.3 S4-C：私聊与在线目录  | 完成       | 好友私聊、跨图投递、PlayerDirectory 提取；无迁移/内容；626 测试、51 E2E         |
| 体验修复：聊天连续性            | 完成       | 过图保留记录、点击名字回复、未读提示、输入历史；仅客户端；626 测试、51 E2E      |
| Alpha 0.3 S4-D：到达目标标记    | 完成       | 世界菱形/光柱/范围圈、小地图金环，到达后移除；仅客户端；629 测试、51 E2E        |
| Alpha 0.3 S4-E：队伍在场感      | 完成       | 世界/小地图队友标记、最近同玩与跨图邀请；无迁移/内容；633 测试、全量 E2E        |
| Alpha 0.3 S5-A：行会最小闭环    | 完成       | 持久归属、跨图邀请、名单/职位、行会频道；迁移 0012；650 测试、52 E2E            |
| Alpha 0.3 S5-B：行会目录与申请  | 完成       | 公开目录、持久入会申请、会长审批；迁移 0013；659 测试、52 E2E                   |
| Alpha 0.3 S5-C：面对面交易      | 完成       | 双人报价、双锁定、原子结算与金币账本；683 测试、54 E2E                          |
| Alpha 0.3 S6-A：三人副本        | 完成       | 动态实例、入口校验、三人进入与离开；内容 `2026.11.28.1`；698 测试、55 E2E       |
| Alpha 0.3 S6-B：副本日常化      | 完成       | 每角色日限、全员原子扣次、通关奖励与剩余次数；迁移 0014；711 测试、55 E2E       |
| Alpha 0.3 S7-A：区服排行榜      | 完成       | 等级/财富/行会只读投影、本人名次与在线点；迁移 0015；719 测试、56 E2E           |
| Alpha 0.3 S7-B：经济容量门禁    | 完成       | 1,000 笔结算、23 项不变量、CI 交易门禁；50×10min p95 3.91ms；719 测试、56 E2E   |
| Alpha 0.3 S8-A：装备强化        | 完成       | 实例等级、金币/材料成本、+5 上限；迁移 0016；736 测试、58 E2E                   |
| Alpha 0.3 S8-B：自动战斗技能    | 完成       | 内容阈值、治疗/护盾/DoT/伤害优先级；内容 `2026.11.28.4`；754 测试、60 E2E       |
| Alpha 0.3 S8-C：自动战斗喝药    | 完成       | 最小够用药水、任务/交易保护、玩家开关；内容 `2026.11.28.5`；776 测试、62 E2E    |
| Alpha 0.3 S9-A：副本断线回填    | 完成       | 座位预留、重登回原实例、不重复扣次；782 测试、63 E2E                            |
| Alpha 0.3 S10-A：PvP 战绩榜     | 完成       | 击杀/死亡/荣誉、首领计数、击杀/首领榜；迁移 0017；790 测试、63 E2E              |
| Alpha 0.3 S10-B：荣誉商店与防刷 | 完成       | 荣誉使者 5 件商品、同目标递减、荣誉流水；迁移 0018/0019；808 测试、63 E2E       |
| Alpha 0.3 S11-A：队伍任务助攻   | 完成       | 助攻同事务推进各自击杀任务并下发；无迁移/内容；809 测试、63 E2E                 |
| Alpha 0.3 S12-A：主城拍卖行     | 完成       | 托管容器、异步上架/购买/下架/到期取回、手续费/税；迁移 0020；827 测试、64 E2E   |

## 3. 当前任务与待确认

Alpha 0.1/0.2/0.3 已交付内容见 §0；以下仍需用户确认或试玩：

1. 远端 CI：代码已推送，待确认 verify（含新增 `pnpm stress:trade`）与 e2e
   job 结果。
2. **开发栈（84–87）运行中**（`setsid pnpm dev`，本容器实际 Node 24，
   日志 `/tmp/web-legend-dev.log`），4 个服务健康，内容 `2026.11.29.3`
   已激活；迁移已到 `0020`。开发栈运行 S12-A 代码；旧页面需刷新或重新进入
   角色才能使用新内容。
3. **本轮新增——主城拍卖行**：出生点即可看到「拍卖师」，打开右侧面板，在
   「上架」页选择整堆物品、输入价格并确认手续费；切到「我的」观察在售与
   剩余时间，点「下架」确认物品回包、列表变为已下架。双人试玩由另一名玩家
   在「购买」页买入，观察买家扣金币、卖家税后入账与售出提示；到期取回可用
   开发时钟或等待 72 小时，当前由集成测试覆盖。
4. 8584/8585 手工试玩：自动攻击、管理员 Kick/Ban 与内容发布、三职业技能与
   外观、白狼王扑击、死亡代价、背包装备对比、废墟 8–10 级内容、物品图标、
   HUD 信息层级、守卫任务链接取→出城→交付、两名玩家组队/共享经验/跨图保留、
   两个日常任务的接取→跨图击杀→交付、全局面板与一键流程、十步主线与废墟
   后五步；本轮新增——新角色在主城接「巡路补给」，交付 1 瓶金创药观察物品
   减少与奖励；8 级后到废墟斥候接「每日：收集蛛腿」，打毒牙蜘蛛凑 3 条蛛腿
   交付（面板与任务已由 Playwright 在 8584 验证，完整交付流程待人工试玩）；
   本轮新增——击杀怪物后观察战利品自动飞入背包与背包按钮脉冲、点击远处掉落
   自动走近；组队击杀首领观察归属经验与争夺掉落锁定倒计时，60 秒后手动拾取；
   本轮新增——主城接「东门巡视」，点「前往探索」观察自动走到 (35,15) 并完成，
   「回去交付」自动返回守卫并领取 15 经验/5 金币（已由 Playwright 在 8584
   验证）；8 级后在废墟斥候处接「每日：东境巡逻」，观察跨图寻路与每日周期；
   本轮新增——两名玩家组队后切换聊天「队伍」频道互发消息，队长点成员的「移交」
   把队长交给对方，再由新队长「踢出」原队长，观察双方名单与频道回退；本轮
   再新增——靠近另一名玩家点「加好友」，对方打开「好友」接受，双方列表显示
   在线；从好友列表「邀请」跨图组队；默认日志同时显示地图与队伍消息，
   标题栏筛选只改变显示，输入行左侧选择发言频道。本轮新增——两名好友分别在
   主城与野外，点好友行「私聊」互发消息，观察跨图送达、`→ 名字` / `私聊`
   标签、地图频道看不到私聊；目标下线或删除好友后输入框回到附近。本轮再
   新增——走过传送门后确认聊天/系统记录仍在；直接点私聊行里对方的名字回复；
   把日志切到附近/队伍时观察「私聊」标签的未读点；用 `↑`/`↓` 召回输入；
   点输入框旁的 `×` 结束私聊。本轮新增——接「东门巡视」后关闭任务面板，
   观察世界金色菱形/光柱/地面圈与小地图金环及「任务目标」图例；点「前往」
   自动探索，到达后标记消失、任务变为「可交付」。本轮新增——两名玩家组队后
   观察队友绿色脚环、绿色名字与小地图绿点/「队友」图例；一人离队后标记消失；
   打开「好友」→「最近同玩」点击「邀请」重新组队；一人过图后双方名单仍在，
   但跨图成员不再显示世界/小地图标记。本轮新增——两名玩家（等级 ≥ 5）创建
   行会，会长在附近玩家行点「邀请入会」，对方接受后双方名单显示 2 人，行会
   频道互发消息；成员离会后名单回到 1 人、行会频道禁用。本轮再新增——未入会
   玩家点击「行会」看到本区服行会列表，点「申请」后行显示「申请中」；会长在
   「入会申请」点接受，双方名单变为 2 人。本轮新增——两名 8 级以上玩家组队后
   一起走到主城试炼使者（23,8）附近（3 格内），队长点击使者打开副本面板，
   确认两名成员都显示「就位」后点「进入副本」；观察双方同时进入「灰烬祭坛」、
   地图名旁出现「副本」标记；清理小怪后挑战首领（半血狂暴），结束后各自点
   「离开副本」回到主城、队伍仍在。非队长打开面板只会看到禁用原因。本轮新增
   ——进入前面板显示「今日剩余 3 次」，离开副本回到主城后再点试炼使者，应
   显示「今日剩余 2 次」；同角色用完 3 次后「进入副本」按钮禁用并提示今日
   次数已用完；通关时每人收到 500 经验与 120 金币的通关奖励提示。本轮新增
   ——双浏览器到野外互杀一次获得 10 荣誉，回城走到西侧荣誉使者（8,12）点击
   打开商店，观察「荣誉 10」、三件战士商品与无可出售页签，点「荣誉疗伤药」
   购买后荣誉归零、背包出现药水；重复击杀同一目标观察“荣誉递减/未获得荣誉”
   提示，并用排行榜确认击杀与荣誉。
5. 容量基线：Alpha 0.1 的 tick p95 10.25ms；S3-B 11.58ms；S4-B 14.75ms；
   S4-F 50 人 × 10 分钟 **5.34ms**（p99 6.67ms，0 资产失败）；S4-G 10 分钟
   **6.53ms**（p99 9.82ms）；Alpha 0.3 S1 2 分钟 **5.09ms**、10 分钟
   **6.19ms**（p99 7.38ms，741 击杀）；S2 2 分钟 sanity **5.34ms**
   （p99 6.7ms，192 击杀）；S3-A 2 分钟 sanity **5.11ms**（p99 6.14ms，
   164 击杀，0 资产失败）；S3-C 2 分钟 sanity **4.79ms**（p99 5.65ms，
   174 击杀，0 资产失败）；S3-D1 2 分钟 sanity **5.25ms**（p99 6.52ms，
   165 击杀，0 资产失败）；S3-E 2 分钟 sanity **3.4ms**（p99 4.54ms，
   175 击杀，0 资产失败）；S3-D2 2 分钟 sanity **3.35ms**（p99 3.93ms，
   168 击杀，0 资产失败）；S4-B 2 分钟 sanity **3.6ms**（p99 4.36ms，
   202 击杀，0 资产失败）；S4-C 2 分钟 sanity **4.04ms**（p99 5.82ms，
   206 击杀，0 资产失败）；S4-E 2 分钟 sanity **3.62ms**（p99 5.75ms，
   191 击杀，0 资产失败）；S5-A 2 分钟 sanity **3.64ms**（p99 5.56ms，
   195 击杀，0 资产失败）；S5-B 2 分钟 **3.8ms**（p99 5.12ms，201 击杀，
   50/50、接受率 98.8%、0 资产失败）；S5-C 2 分钟 **3.61ms**（p99 4.46ms，
   207 击杀，0 资产失败）；S6-A 2 分钟 **3.9ms**（p99 5.55ms，200 击杀，
   0 资产失败）；S6-B 2 分钟 **3.95ms**（p99 4.71ms，接受率 98.8%、200 击杀、
   0 资产失败）；S7-B 正式回归 50 人 × 10 分钟 **3.91ms**（p99 5.28ms，接受率
   98.8%、926 击杀、0 资产失败）；S10-B 2 分钟 **3.79ms**（p99 5.91ms，
   接受率 98.7%、178 击杀、0 资产失败）。
6. 内容激活：`2026.11.29.2`（荣誉物品与 `rules.pvp.diminishing`，checksum
   `b344a9fe…`，新增 5、变更 1）；历史版本 `2026.11.28.2`（副本日常规则）等
   保留。迁移 `0018`/`0019` 已应用到开发库；协议版本不变。旧 Room 固定旧快照，
   需重新进入；地图 NPC 属于代码，校验前需重启服务（EL-040）。

开发栈保持在 84–87 运行，可直接在 `http://<LAN-IP>:8584/` 验收。

阶段 9 证据（已确认）：

1. `docs/phase-reports/PHASE_09_REPORT.md` 与
   `docs/phase-reports/phase-09/`（隔离前后计数、指标快照、短时负载）。
2. `pnpm test` 会创建并删除 `wl_test_*` 数据库；数据库角色需要 `CREATEDB`，
   或设置 `TEST_DATABASE_URL`。E2E 已改为独立 `web_legend_e2e` 库。

阶段 7/8 历史待办仍可按 `docs/phase-reports/PHASE_07_REPORT.md` 与
`docs/runbooks/DEPLOYMENT_AND_RECOVERY.md` 复跑；Alpha 0.1 的恢复演练已在
`docs/phase-reports/alpha-01/recovery-drill.json` 留证。

## 4. 已完成内容

### 阶段 0 保留内容

- pnpm workspace Monorepo；Node.js 26.13.1、pnpm 11.7.0、TypeScript 5.9.3。
- ESLint 依赖边界、Prettier、Vitest、Playwright、Vite/tsup 构建。
- PostgreSQL 18 + Drizzle 迁移；Fastify Control API；Colyseus 健康检查与
  diagnostics Room；Pino 日志与脱敏。
- 工程文档、ADR-001…014、阶段 0 报告。

### 阶段 1 保留内容

- `contracts` 的实时协议、严格 join 校验、world-state schema。
- `game-simulation`：固定 tick、八方向 BFS（斜向不切角）、整数子格移动推进。
- `world_map` Room：20Hz 模拟、服务端权威移动、幂等、限频、重连。
- 伪等距 Phaser 世界、React HUD、本地预测与远端插值。
- 双人可见、刷新重连、断线恢复、Scene 重启、局域网 HTTP 的 E2E。

### 阶段 2 保留内容

- 账号/密码/登录/注册 schema、职业目录、角色名归一与唯一、一次性 ticket。
- `auth`：Node 26 内置 Argon2id、256 bit 令牌、refresh 轮换。
- `persistence`：accounts、account_sessions、characters、character_sessions、
  game_tickets 与仓储；区服 seed。
- `control-api`：注册/登录/刷新/登出、/me、区服、角色、ticket；HttpOnly Cookie、
  CSRF Origin、16KB body、认证限频。
- `game-server`：票据原子消费、区服/角色校验、单角色租约、位置恢复。
- 登录/角色选择/世界三段式页面；E2E 与数据库证据。

### 阶段 3：正式地图、服务端移动和世界状态

`content/`：

- Tiled 源图 `starter_town`（40×30）与 `starter_wilds`（44×32），图层
  `ground`/`deco_low`/`deco_high`/`collision`，对象层 `spawn_points`/
  `portals`/`npc_points`/`monster_spawns`。
- 编译产物 `content/maps/compiled/*.json`，含 checksum、asset manifest 版本；
  `pnpm maps:compile` 可重建，测试校验产物新鲜度。
- `content/assets/manifest.json` 与生成的占位 tileset/角色贴图（8 个 tile、
  2 帧 × 4 方向）。

`packages/contracts`：

- 编译地图 schema、`worldRoomNameFor`、`mapIdFromRoomName`、`/maps` 子路径。
- asset manifest schema。
- `chat.send`/`chat.message`/`session.transfer`；patch 间隔 50ms。
- `WorldState` 增加 `instanceId`、HP/MP；`players` 集合 `.view()` 支持 AOI。
- 移除阶段 1 技术地图与 `mapManifestSchema`。

`packages/map-runtime`（新包）：

- Tiled 解析、图层/碰撞/对象校验、跨图传送校验、可达性校验、SHA-256 checksum。
- 运行时导航格、传送门查询、单位坐标转 tile。
- 9 个测试，包含真实双图编译与非法地图用例。

`packages/game-simulation`：

- `InterestManager`：8×8 tile 分格、radius 1、增量视图更新。
- AOI 单元测试；移动/寻路测试改为本地夹具，不再依赖已退役技术地图。

`packages/persistence`：

- `saveCharacterTransfer` 事务写入地图/坐标/朝向/HP/MP。
- `relocateCharactersFromMap` 幂等迁移退役地图角色。
- 无 schema 变更、无新迁移。

`apps/game-server`：

- 每张地图固定 Room：`world_map:starter_town`、`world_map:starter_wilds`。
- 加入时校验角色持久化地图与 Room 一致；不接受客户端选图。
- 编译导航格寻路/碰撞/目标校验；站立传送门自动服务端传送。
- 传送：写入新地图/坐标 -> 释放租约 -> 移除旧实体 -> `session.transfer`；
  客户端重新取 ticket 加入目标 Room。
- 每客户端 `StateView` AOI；增量加入/移除；离开释放视图。
- 20 秒节流 checkpoint，离开/宽限期/Dispose 立即保存。
- 同图聊天：120 字符、控制字符拒绝、4/2s 令牌桶、32 条去重、Room 广播。
- 指标增加 chat/transfer；30 玩家负载脚本。

`apps/control-api`：

- 新建角色出生在主城编译出生点。
- `pnpm repair:maps` 将 132 个阶段 2 角色迁移到主城（幂等）。

`apps/game-web`：

- 加载编译地图 + asset manifest；tileset 与角色帧注册。
- 静态地表/低层装饰合成到单个 RenderTexture；墙体挤出、树冠遮挡、NPC/传送门标记。
- 脚底锚点、Y 深度排序、摄像机跟随、路径预览。
- 传送后重建场景并丢弃旧快照；HUD 地图名/ID、附近玩家、HP/MP、聊天、tick。
- 开发调试钩子增加 `moveToTile`、`currentMapId` 与可见性诊断。

`tests` 与文档：

- 33 个测试文件、167 个测试；12 个真实浏览器 E2E。
- ADR-018；AGENTS/README 更新；阶段 3 报告与截图/日志/负载/数据库证据。

### 阶段 4：怪物、战斗和技能

`packages/game-domain`（新包）：

- `combatStatsFor`：职业基础属性 + 等级成长；命中/暴击/攻击间隔/射程。
- `rollAttack`：固定 3 次 RNG（命中、暴击、浮动），伤害下限 1，防御减半。
- `content.ts`：`phase4.1` 技能/怪物目录；两种怪物、三种职业技能与
  `directDamage` / `heal` effect handler。
- `CombatWorld`：无 IO 内存战斗世界；注入导航格、寻路、RNG、刷点、复活点；
  玩家 HP/MP/冷却、怪物 FSM、追击/脱战/巡逻、死亡/重生、玩家死亡复活、
  断线玩家不可被选中。
- 19 个领域测试（含确定性回放与固定 RNG 抽取）。

`packages/contracts`：

- `combat.basicAttack`、`skill.cast`；`combat.event` 7 种变体；
  `combat.profile` 技能/冷却档案；5 个战斗错误码与 `retryAfterMs`。
- 玩家 `classId`/`level`/`alive`；`.view()` 的 `monsters` 集合与 `MonsterState`。
- 契约测试覆盖范围、事件、档案与伪造字段拒绝。

`content/maps`：

- 野外刷点 2 → 6（3 史莱姆 + 3 森林狼）；编译产物重新生成。

`apps/game-server`：

- Room 创建 `CombatWorld`；玩家加入移交职业/等级/HP/MP；HP 0 角色满状态复活。
- 战斗命令统一管线：会话/协议/命令 ID 幂等/序号/限频/领域结果/事件广播。
- 重复 commandId 重发原事件，不再掷骰；断线宽限期不可被怪物选中。
- 每 tick 同步玩家 HP/MP/存活与怪物位置/HP/状态；怪物共用 AOI。
- 传送/checkpoint 读取战斗世界 HP/MP；指标新增战斗命令/事件/击杀/死亡。
- 7 个真实 PostgreSQL + Colyseus 战斗集成测试。

`apps/game-web`：

- 怪物渲染、血条、名称/等级、点击选怪与普攻、选中环。
- 目标面板、附近怪物、技能栏（MP/冷却/快捷键 1）、战斗记录、死亡遮罩。
- 伤害/暴击/闪避/治疗浮字、技能弹道/治疗环、受击/死亡/重生表现；
  摄像机上移 200px 避开底部战斗 HUD。
- 战斗日志按 `eventId` 去重；技能冷却只由服务端事件触发。
- 调试钩子 `attackMonster` / `castSkill` / `monsterScreenPoint`。

`tests` 与文档：

- 40 个测试文件、211 个测试；13 个真实浏览器 E2E（新增双人战斗）。
- ADR-019；AGENTS/ESLint game-domain 边界；阶段 4 报告、回放、指标、
  数据库、负载、截图与阶段 3 回归证据。

### 阶段 5：掉落、背包、装备和资产持久化

`packages/game-domain`：

- 物品目录（3 职业武器、2 防具、2 药水、2 材料）、职业初始装备、掉落表、
  经验曲线与背包/装备纯规则。
- `findInventoryPlacement`、`canEquip`、`equipmentBonuses`、`statsWithEquipment`、
  `applyExperience`、`rollLoot`；固定 RNG 抽取次数，可复现。
- `CombatWorld` 支持注入装备后属性、提交后的等级/属性更新与药水 HP/MP 写回。

`packages/contracts`：

- `loot.pickup`、`inventory.equip`、`inventory.unequip`、`inventory.use`；
  `inventory.snapshot`、`asset.result`、`character.progress`、
  `character.levelUp`、`loot.claimed`。
- 物品/背包/装备/进度 schema；`WorldState.loot`（公开、AOI 过滤）；
  11 个资产拒绝码；`phase5.1` 内容版本。

`packages/persistence`：

- 新表 `item_instances`、`world_drops`、`wallets`、`currency_ledger`、
  `asset_commands`；CHECK 约束保证物品唯一位置；钱包余额非负；账本与命令幂等键
  唯一。
- 迁移 `0002`（建表/索引）与 `0003`（装备槽唯一索引改为普通索引，交换装备需要
  瞬时中间态）。
- 背包/装备/掉落查询仓储；`insertCharacterWithItems` 事务创建角色与初始物品。

`packages/game-application`（新包）：

- `AssetService`：击杀奖励、拾取、装备、卸下、使用、资产快照读取。
- 所有写操作单事务 + 幂等键 + 行锁；拾取锁掉落行，装备锁角色行；金币更新钱包
  并写账本；奖励创建地面实例与掉落；升级可跨多级并回满 HP/MP。
- 10 个真实 PostgreSQL 集成测试：重复发奖、账本一致、升级、归属窗口、并发
  拾取（仅一次成功）、背包满、装备交换/职业/等级限制、满包卸下、药水幂等、
  重登快照。

`apps/game-server`：

- 加入时读取资产快照与装备后属性，注入 `CombatWorld`；私有快照在握手后发送。
- 击杀死亡事件进入异步资产队列（tick 不等待 SQL）；提交后发经验/金币/升级、
  生成地面掉落并加入 AOI；失败退避重试 3 次。
- `loot.pickup` / `inventory.*` 统一资产命令管线：会话、协议、命令幂等、序号、
  限频、范围/存活校验、提交后 ACK。
- Room 创建恢复未过期掉落；每秒清理过期掉落；指标新增资产命令/失败/掉落/金币/
  经验。
- 2 个真实 PostgreSQL + Colyseus 经济集成测试：击杀→进度→掉落→拾取→重复
  命令→账本/背包；装备→属性→重登恢复。

`apps/control-api`：

- 创建角色与职业初始武器/药水在同一事务提交（`STARTER_KIT`）。

`apps/game-web`：

- 经验条、金币、等级、附近掉落列表、背包/装备面板（`B`）、装备/卸下/使用操作、
  升级提示、拾取日志。
- 地面掉落标记、AOI 渲染、点击拾取；存活怪物优先于脚下掉落，掉落列表始终可
  拾取。
- 退出世界后重新读取角色列表（地图/坐标/等级），避免用旧的 mapId 重新入图；
  角色卡暴露 `data-map-id` 供 E2E 校验。

`tests` 与文档：

- 46 个测试文件、253 个测试；14 个真实浏览器 E2E（新增击杀/拾取/装备/重登）。
- ADR-020；AGENTS/ESLint `game-application` 边界；阶段 5 报告、掉落回放、指标、
  数据库、负载、截图与阶段 4 回归证据。

### 阶段 6：聊天、PK 和游戏体验完善

`packages/contracts` / `content`：

- 编译地图增加 `pvpMode: 'none' | 'open'`，schema 升到 `2`，town/wilds 分别
  编译为安全区/开放 PvP；checksum 覆盖该字段。
- `combat.profile` 增加 `pvpEnabled`、`reviveMs`；`death` 增加 `reviveInMs`；
  新增 `SAFE_ZONE`、`CHAT_BLOCKED` 拒绝码；`system.notice` 首次投入使用。

`packages/game-domain`：

- `CombatWorld` 支持玩家目标普攻/伤害技能；安全区、自伤、死亡、断线宽限、
  超距校验；玩家死亡/复活事件；PvP 无经验/金币/掉落。
- `ChatFilter` 纯函数：NFKC 匹配、保留原始标点、拦截链接/交易引流/刷屏、规则
  可注入。
- 新增 PvP 领域测试与聊天过滤测试。

`apps/game-server`：

- Room 从编译产物读取 `pvpMode` 注入战斗世界；客户端无法伪造区域/坐标。
- 聊天过滤在限频与幂等之后执行；被拦截消息不广播，只向发送者发系统警告。
- 系统消息覆盖加入/离开、PvP/PvE 死亡、升级；指标新增 `chatFiltered`、
  `pvpKills`。
- 3 个真实 PostgreSQL + Colyseus 集成测试：安全区拒绝、野外 PvP 死亡/复活/
  无奖励、聊天限频/过滤。
- 负载脚本补充 `system.notice` 空处理器。

`apps/game-web`：

- 玩家目标点击/列表攻击、玩家头顶等级与 HP 条、目标面板玩家信息。
- 小地图（碰撞、传送门、出生点、玩家/怪物/掉落）、角色面板（`C`）、安全区/
  野外标识、复活倒计时、连接/重连/失败覆盖层。
- WebAudio 合成占位音效（攻击/命中/受伤/击杀/死亡/治疗/拾取/升级）与开关。
- 阶段 5 的背包/装备/掉落/技能/聊天功能保持。

`tests` 与文档：

- 48 个测试文件、270 个测试；17 个真实浏览器 E2E（新增主城安全区、野外 PvP、
  小地图/聊天过滤）。
- ADR-021；AGENTS 安全区与聊天规则；阶段 6 报告、截图、负载、数据库与指标证据；
  阶段 1–5 回归通过。

### 阶段 7：运营后台与内容发布

`packages/contracts`：

- 管理员角色/权限矩阵、登录/会话 DTO、总览/玩家/Room/审计/指令查询 DTO、
  草稿/校验/Release/激活 DTO、内部 Kick/Ban/Mute 指令 envelope。
- 内容 bundle schema：职业、技能、怪物、物品、掉落表；Effect handler 白名单。
- `WorldState` 增加 `contentVersion`/`contentChecksum`；新增 `session.kicked`。

`packages/content-schema`（新包）：

- 基线 `BASE_CONTENT_BUNDLE`（原阶段 4/5 数值）、Zod 校验后加载。
- Schema + 引用/范围/刷点校验、警告分级、稳定 JSON checksum、Release 差异。
- 12 个测试覆盖未知 effect、缺失物品、缺少掉落表、初始装备、槽位、治疗目标、
  checksum 顺序无关、草稿合并与版本号。

`packages/game-domain` / `game-application`：

- 改为消费 `ContentBundle`；`CombatWorld`、`combatStatsFor`、物品/掉落规则支持
  注入 Room 固定版本；省略时使用基线。
- `AssetService` 接受内容 bundle，击杀奖励/掉落/背包/装备使用该版本。
- 新增内容注入测试：怪物 HP/名称、职业技能倍率、物品属性、掉落经验与显示名。

`packages/persistence`：

- 新表：`admin_users`、`admin_sessions`、`admin_audit_logs`、`outbox_events`、
  `content_drafts`、`content_releases`、`realm_active_content`、
  `content_activations`；`accounts` 增加 `muted_until`。
- 迁移 `0004` 建表/索引；`0005` 为审计、Release、激活历史增加 append-only 触发器。
- 管理员/审计/Outbox/内容 Release 仓储、玩家服务端分页查询、Outbox 状态统计。

`apps/control-api`：

- 管理员登录（Argon2id、8 小时 HttpOnly Cookie、独立 `wl_admin_access`）、RBAC。
- 总览、玩家列表/详情、Room、审计、运营指令 API；服务端分页/筛选/排序。
- Kick/Ban/Mute：审计 + Outbox 同事务；Ban 持久化账号状态、Mute 持久化到期时间；
  权限拒绝/参数非法/目标不存在也写失败审计。
- Outbox dispatcher：SKIP LOCKED 领取、stale 重投、指数退避、4xx 直接失败、
  `pending → dispatched → applied/failed`。
- 内容：草稿保存（schema 校验）、全量校验与差异、不可变 Release、按区服激活/
  回滚；发布/激活写审计。
- 创建角色使用区服激活内容的职业属性与初始装备。

`apps/game-server`：

- 内容 Store 周期读取激活 Release；Room 只在 `onCreate` 取快照，新 Room 用新版、
  旧 Room 不变（集成测试证明）。
- 内部 `/internal/admin/status` 与 `/internal/admin/commands`（共享令牌）；按
  commandId 幂等；Kick/Ban 断开会话并发送 `session.kicked`，Mute 即时生效。
- 登录时校验账号封禁与 `muted_until`；聊天禁言提示计入 `chatMuted` 指标。
- 指标新增 `chatMuted`；Room 状态/内容版本通过内部端点提供给后台。

`apps/admin-web`：

- 自定义深色运营工作台（非默认 AntD 模板）：登录、总览、玩家、世界/Room、
  内容工作台、发布中心、审计、运营指令。
- 服务端分页/筛选表、危险操作目标/影响/原因确认、状态标签、校验问题与差异预览。
- 新增 E2E 与截图证据。

`tests` 与文档：

- 53 个测试文件、307 个测试；20 个真实浏览器 E2E（新增管理员总览/Kick/审计、
  内容发布/激活/回滚）。
- ADR-022；AGENTS/ESLint 边界；阶段 7 报告、截图、负载、数据库与指标证据。

### 阶段 8：质量、压测、部署与恢复

`observability` / `game-server` / `control-api`：

- 手写 Prometheus 文本渲染器（无 `prom-client`）与运行时采集器（事件循环、
  RSS/堆、CPU、GC、ELU），渲染器单测覆盖转义、直方图与非法名称。
- Game Server `/metrics/prometheus`：Room/玩家/tick/命令/聊天/战斗/资产/掉落/
  WebSocket 出站与 patch 字节、资产事务队列 p50/95/99，全部带 Realm 标签。
- Control API `/metrics/prometheus`：HTTP 计数与延迟直方图、Outbox 状态与最老
  pending、DB 探测、运行时指标；`TRUST_PROXY` 只在可信代理后启用。
- edge 内部端口提供合成 `/metrics`；Prometheus 抓取 4 个目标，10 条告警规则
  健康。

`game-server`：

- `GAME_SERVER_REALM` 绑定进程，Room 校验角色区服；`ContentStore` 按 Realm 读取
  激活 Release，生产启动时区服缺失直接失败；内部状态与指标带 `realm`。
- `new Server({ gracefullyShutdown: false })` 由 `index.ts` 独占 SIGTERM：
  先 drain/释放租约/checkpoint，再关闭连接池。
- `WorldRoomTuning.monsterSpawns` 注入点（测试用空刷怪列表隔离 PvP）。
- 新增数据库中断集成测试：`/health/ready` 503 → 恢复 200，`/health/live` 保持
  200；`pingDatabase` 有 2 秒超时。

`infra`：

- 四个生产镜像（Node 运行镜像 + nginx 静态镜像）、非 root、健康检查；基础镜像
  可用 `NODE_IMAGE`/`NGINX_IMAGE` 覆盖，构建包含 `content/`。
- nginx edge：HTTPS/WSS、HSTS/CSP/XFO/Referrer/Permissions、16KB body、限流、
  `/internal` 与 `/metrics` 404；compose 生产拓扑含 PostgreSQL/Prometheus。
- `compose.drill.yml` 演练覆盖：发布 PostgreSQL 与 edge 到空闲宿主端口。
- `deploy.sh`/`rollback.sh`（`prod:deploy`/`prod:rollback`）：不可变标签、
  `up --wait`、容器内指标与 edge 健康检查、record previous tag、无数据库反向
  迁移。
- `db-backup.sh`/`db-restore-drill.sh`/`verifyRestore.ts`：自定义格式备份、
  manifest、SHA-256；独立演练库真实恢复并比较行数与资产不变量。
- `recoveryDrill.ts`/`worldScenario.ts`/`outbox-drill.ts`/`prod-check.mjs`。

`content` / `tests` / 文档：

- `starter_wilds` 刷点 6 → 30；两只狼移出 PvP E2E 决斗区域，决斗点改到
  (12,10)/(13,10)。
- 新增 Control API / Game Server 数据库中断测试、Realm 绑定部署测试、资产队列
  指标测试；E2E 20/20 通过。
- ADR-023、部署与恢复 runbook、AGENTS/README、阶段 8 报告与证据目录。

### 阶段 9：MVP 收口（测试数据隔离与 WebSocket 观测）

`packages/persistence` / `vitest.config.ts`：

- `pnpm test` 每次生成一次性数据库 `wl_test_<base36 时间戳>_<随机后缀>`，
  `globalSetup` 建库并运行现有 Drizzle 迁移，`teardown` 删除；测试连接串优先取
  `TEST_DATABASE_URL`，否则取 `DATABASE_URL`。
- 迁移 SQL 显式使用 `"public".` 全限定名，因此采用临时数据库而不是同库 schema；
  迁移文件本身不做任何改写。
- 异常中断残留的 `wl_test_*` 库在下次运行启动时清理（默认 24 小时，
  `TEST_DATABASE_STALE_MS=0` 可立即清理）。
- 新增 `testDatabase.test.ts`：断言测试进程位于临时库、迁移表齐全；全量测试
  前后开发库账号/角色/物品/审计/Release/Outbox 计数完全一致。

`apps/game-server`：

- `RoomMetrics` 新增 `wsReceivedBytes`、`wsConnections`、`wsDisconnects`、
  `wsReconnects`，注册表在 Room 销毁后汇总到 totals。
- `WorldMapRoom.instrumentClient` 同时包装出站 `raw`/`enqueueRaw` 与底层
  WebSocket `message` 事件；初次加入与重连都会应用，修复重连后出站字节漏计。
- 非主动、非传送的断线进入宽限期时记录 disconnect，`onReconnect` 记录
  reconnect。
- JSON `/metrics` 与 `/metrics/prometheus` 同步输出四个新指标；Prometheus
  名称：`ws_received_bytes_total`、`ws_connections_total`、
  `ws_disconnects_total`、`ws_reconnects_total`，均带 Room/Realm/地图标签。
- 负载脚本输出 `wsIn`、连接/断线/重连计数与重连率，并断言入站字节大于 0。

`tests` 与文档：

- 61 个测试文件、329 个测试全部通过；20 个浏览器 E2E 回归通过。
- 短时负载：6 玩家 + 2 攻击者 30 秒，入站 58,638 B、出站 1,353,745 B、
  tick p95 0.75ms、0 资产失败。
- ADR-024；AGENTS/README 补充测试库与指标说明；阶段 9 报告与证据目录。

## 5. 尚未完成内容

- 多 Game Server / 多 Realm 路由与实例注册：阶段 8 已让每个 Game Server 进程
  绑定一个 Realm，但没有进程注册、连接路由或按人数开新实例。
- 独立 Outbox worker、审计/Release/Outbox 归档仍未建立。
- WebSocket 指标已覆盖上下行与连接生命周期，但按 Room 聚合，没有单会话标签；
  入站字节在应用层按 WS payload 统计，不包含 TCP/TLS/WS 帧头。
- 聊天持久化、人工审核、敏感词热更新、禁言历史查询、举报与跨图频道。
- 红名、爆装、罪恶值、死亡惩罚、竞技匹配与野外局部安全区（MVP 不做）。
- NPC 对话与任务系统深化：已有 10 步主线与 2 个每日任务（接取/交付、追踪、
  一键导航与奖励），但目标只有击杀；没有对话树、收集/到达目标、放弃、任务
  日志历史、组队共享任务进度与 NPC 头顶感叹号。
- 组队 v1：已有邀请/接受/拒绝/离开、跨图队伍名单、同图共享击杀经验与归属
  窗口内共享拾取；没有队伍聊天、金币分配、队长移交、踢人、按名字邀请与离线
  保留（TD-SRV-11、TD-CLI-17）。
- 正式美术资源、怪物/技能动画与音效；当前为占位美术与 WebAudio 合成音。
- 内容工作台当前按类型保存完整 JSON section，未提供逐字段表单、审批流或按
  Realm 的独立草稿；新增内容类型需要新增 schema 与校验规则。
- `pnpm test` 使用一次性数据库；E2E 使用独立 `web_legend_e2e` 数据库与独立端口
  （ADR-025），不再共享开发库或 outbox。
- 过期掉落已由 Room 维护任务清理；`asset_commands`、审计与 Outbox 历史仍没有
  定期归档/清理任务。
- 后台会话无 refresh token，8 小时后需重新登录；无 MFA/OIDC。
- Outbox dispatcher 与 Control API 同进程；吞吐不足时需要独立 worker。
- Kick/Ban/Mute 目前只有命令结果，没有禁言历史列表或申诉流程。
- 拍卖行 v1：整堆一口价、无搜索/分类/分页/竞拍；过期列表需卖家回城取回，
  没有邮件或强制归还；成交税/手续费/在售上限/期限未校准；列表历史无归档
  （TD-ECO-17/18、TD-CLI-29、TD-DATA-15）。

## 6. 当前技术风险

| 风险                                | 影响                                                        | 缓解                                                                                                        |
| ----------------------------------- | ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| 单地图固定实例                      | 无法按人数开线路                                            | MVP 单实例；扩容时按架构文档 6.4 增加实例与路由                                                             |
| 单 Game Server 绑定单 Realm         | 无法水平扩展或跨区服共进程                                  | `GAME_SERVER_REALM` 显式绑定；扩容时按区服拆进程 + 连接路由                                                 |
| 内容激活只影响新 Room               | 旧 Room 需重新进入才用新数值                                | ADR-008/022 明确固定快照；运营流程提示重启或等待新实例                                                      |
| 内部管理端点与 Game Server 同端口   | 若反向代理暴露 `/internal` 可被伪造                         | 共享令牌 + nginx 对 `/internal` 返回 404；runbook 明确禁止暴露                                              |
| 开发默认 `INTERNAL_ADMIN_TOKEN`     | 生产误用会暴露内部端点                                      | 生产 schema 拒绝默认值；部署时显式设置                                                                      |
| Outbox 与 Control API 同进程        | 进程终止时投递暂停                                          | PostgreSQL 保留 pending；stale dispatched 60 秒后重投                                                       |
| Outbox dispatcher 单实例            | 吞吐有限                                                    | SKIP LOCKED 支持多实例；当前命令量小                                                                        |
| 资产事务队列串行                    | 50 人压测 p95 约 52ms（含排队）；S4-G 10 分钟 59ms          | tick 不等待事务；队列指标可观测；任务推进复用击杀事务，未新增队列或 tick 路径                               |
| 50 人 tick p95（S4-F 已达标）       | S4-B 14.75ms；长尾来自 AOI 重复刷新与临时分配               | S4-F 每 tick 去重刷新 + 复用 Set；50×10min p95 5.34ms、p99 6.67ms；事件序列化仍占 tick 内约 28%，团战前观察 |
| 地图刷点与内容 Release 耦合         | 新增刷点若未随 Release 发布，旧版本校验失败、服务器退回基线 | 内容校验阻止非法快照；按 EL-021 顺序发布；TD-OPS-18 增加发布预检                                            |
| 扑击前摇增加同屏计算                | 精英多时 tick 与事件量上升                                  | 前摇只对配置怪物生效；本轮 50 人回归复测 tick 与资产 p95                                                    |
| 生产会话/证书由部署方提供           | 自签证书只用于演练                                          | runbook 要求 CA 证书与过期轮换；edge reload 不影响在线连接                                                  |
| 内容草稿为全局 section              | 多区服/多人编辑会互相覆盖                                   | 当前单区服单运营；扩容前评估按 Realm/按人草稿                                                               |
| 内容 JSON 直接编辑                  | 运营误改需要校验拦截                                        | Schema + 引用/范围校验 + 差异预览 + 不可变 Release                                                          |
| 审计/Outbox/Release 表持续增长      | 长期数据量上升                                              | append-only 设计；归档与保留策略仍待数据库专项                                                              |
| 后台会话无 refresh                  | 8 小时后重新登录                                            | MVP 可接受；后续接入 OIDC/MFA                                                                               |
| Playwright 并行数过高               | 250ms 可见性/攻击时序抖动                                   | 默认 2 worker；`PLAYWRIGHT_WORKERS` 可覆盖                                                                  |
| 共享开发库残留内容 Release/审计     | 后台列表较长、测试数据混杂                                  | `pnpm test` 使用一次性库；E2E 使用唯一 ID；历史数据未清理                                                   |
| 传送为离开/重新加入                 | 切换有短暂加载                                              | 服务端先提交再通知；客户端重建场景；后续优化体验                                                            |
| AOI 依赖 Colyseus StateView 行为    | 升级可能改变过滤/带宽                                       | 集成测试锁定远处不可见、近处可见、离开释放                                                                  |
| 战斗事件带宽                        | 团战事件量随视野人数增长                                    | 已按 AOI/归属投递；Alpha 0.2 在 50 人基线复测                                                               |
| 怪物/玩家无碰撞                     | 可重叠站位、点击判定重叠                                    | 不改变权威位置；后续增加软碰撞                                                                              |
| 怪物 AI 每 400ms 重算路径           | 大量怪物时寻路成本上升                                      | 野外 30 只压测 tick p95 仍低于 25ms；扩容前优化                                                             |
| 战斗/怪物状态仅内存                 | 进程崩溃丢失怪物 HP 与冷却                                  | 允许按规则重建；资产与经验不在战斗中                                                                        |
| checkpoint 20 秒                    | 崩溃最多丢 20 秒瞬时状态                                    | 正常离开立即保存；资产不在 tick/内存中                                                                      |
| 软件渲染下浏览器约 22–27 FPS        | 客户端帧率与可见延迟受影响                                  | 静态地表合批、nearest 渲染、20Hz patch；真机应更高                                                          |
| Node fetch 拒绝 87 端口             | 负载脚本不能直连 matchmaking                                | 通过 Vite `/ws` 代理 + `node:http` 读指标；内部客户端也使用 `node:http`                                     |
| E2E 数据库与端口                    | 与开发栈共享会假失败                                        | 已使用 `web_legend_e2e` 与 5184/5185/3086/2587；测试后删库                                                  |
| 临时测试库需要 CREATEDB             | 权限不足时 `pnpm test` 失败                                 | 明确错误提示；`TEST_DATABASE_URL` 指向有权限的实例                                                          |
| 开发 PostgreSQL 端口发布在所有接口  | 共享主机暴露风险                                            | 仅本地开发；生产使用私有网络                                                                                |
| 容器 inotify 限额 8192              | watcher ENOSPC                                              | 默认后端无 watch、Vite 轮询                                                                                 |
| Playwright 浏览器无法在当前系统下载 | E2E 依赖预装 Chromium                                       | `.env` 指定 `PLAYWRIGHT_CHROMIUM_EXECUTABLE`                                                                |

## 7. 已知问题

- 当前开发栈在 84–87（宿主机 8584–8587）运行；`http://<LAN-IP>:8584/` 与
  `http://<LAN-IP>:8585/` 可供实测。开发管理员为 `admin` / `web-legend-admin`
  （除非设置了 `ADMIN_SEED_PASSWORD`）。
- `pnpm dev` 默认不热重载后端；修改后端需重启开发栈。前端 Vite 轮询热更新。
- Node 的 `fetch`（含 Colyseus SDK matchmaking）拒绝 87 端口；负载脚本通过
  Vite `/ws` 代理连接并用 `node:http` 读取 `/metrics`；Control API 的内部
  Game Server 客户端同样使用 `node:http`。
- 浏览器通过同源 `/ws` 访问实时服务器；生产反向代理必须转发该路径的 HTTP 与
  WebSocket，并禁止公网访问 `/internal/admin/*`。
- `/api` 与 `/ws` 开发代理必须保留原始 Host（`changeOrigin: false`），否则
  CSRF Origin 校验会拒绝局域网来源。
- 阶段 7 测试在共享开发库留下 17 个 Content Release、31 条激活记录、21 个
  管理员账号与 114 条审计记录；当前激活内容已恢复为 `baseline`，但发布中心会
  显示这些测试历史。阶段 9 起 `pnpm test` 不再增加这类数据。
- `pnpm test` 当前使用一次性数据库，每次增加一次建库与全量迁移（约 1–3 秒）；
  数据库角色需要 `CREATEDB`。E2E 仍写入开发库，只靠唯一名称隔离。
- 完整 `pnpm test:e2e` 会重写阶段 3–7 的截图与 WebSocket 日志；提交前只保留
  本阶段新增证据，历史文件用 `git checkout` 恢复（阶段 8 起沿用此做法）。
- 内容工作台以 JSON 编辑完整 section；便于技术运营，但不是最终面向非技术运营的
  表单化编辑器。校验问题与差异会阻止发布，但保存草稿只做 schema 校验。
- 内容激活/回滚只影响之后创建的 Room；固定地图 Room 需要玩家重新进入或等待
  Room 重建才能使用新数值。
- Outbox 对离线目标返回 applied（applied=0）；Ban/Mute 的持久状态已由 Control
  API 写入，Kick 对离线角色没有可见效果。
- Mute 是账号级、持久化到 `accounts.muted_until`；后台不展示禁言历史，也不支持
  提前解除（再次 Mute 一个过去时间可解除）。
- 管理员会话 8 小时有效且无 refresh token；退出登录只撤销当前令牌。
- 内部管理端点的共享令牌在开发环境使用默认值，生产必须显式覆盖。
- 后台 `/api` 开发代理必须保留原始 Host（`changeOrigin: false`），否则 Control
  API 的 CSRF Origin 校验会拒绝局域网来源；已修复并验证 LAN 登录 200。
- 阶段 6 的安全区、PvP、聊天过滤、小地图、音效与阶段 1–5 行为保持不变；本次
  回归门禁 20/20 通过。
- 阶段 8 的生产演练在本机 docker compose 完成：7 个容器 healthy，HTTPS/WSS/
  安全头/内部端点隔离/Prometheus 12 项检查通过；本环境的浏览器无法访问
  compose 在宿主机发布的端口，因此未采集生产页面截图。
- 生产镜像构建需可访问基础镜像仓库；本环境通过镜像站覆盖
  `NODE_IMAGE`/`NGINX_IMAGE`/`PROMETHEUS_IMAGE`，默认值仍为官方镜像。
- 演练 compose 使用 38180/38443/38444/38543，避免占用宿主机 80/443 与已占用
  端口；`compose.drill.yml` 仅用于演练，不用于生产流量。
- edge 的 Prometheus 目标是内部合成指标（`web_legend_edge_up`），不含 nginx
  内部状态；需要时增加 exporter。
- 资产事务队列指标包含排队与提交时间（30 人压测 p95 约 35ms），不是纯 SQL
  耗时；入站 WebSocket 字节未计数。
- 技术占位 tileset、角色 Sprite 与怪物几何造型仍为占位；Tiled 源图为正交逻辑
  网格，客户端做伪等距投影（ADR-018）。
- 背包 24 格、装备槽仅武器/护甲；“整理”只改变显示顺序，丢弃物品仍未做；
  物品图标是 32px 程序化占位（ADR-033）；场景内地面掉落标记已使用同一图标
  （S4-E，TD-CLI-15 关闭）。
- HUD 已改为角色状态板 + 可收起聊天 + 右停靠商店；世界内角色/怪物/NPC 的
  Phaser 名字标签已按优先级避让（S4-E，TD-CLI-16 关闭），传送门与地面掉落
  文字不参与该布局。≤860px 聊天停靠在技能坞上方，仅有 800×720 截图抽查，
  没有 E2E。
- 掉落归属 30 秒、2 分钟消失；客户端不显示归属倒计时。
- 新怪物与扑击前摇随内容 `2026.11.26.3` 生效；旧 Room 固定创建时快照，需刷新
  或返回角色重进。白狼王位于野外 (30,4)，扑击预警为红色范围圈，圈内停留会
  在 900ms 后受击。
- 扑击预警与命中特效仍是基础图形；命中瞬间的地面冲击/破碎表现留待 S4 美术。
- 大量击杀（如压测）后，Room 销毁时仍未到期的掉落会留在数据库，直到下一次
  Game Server 启动清理或新的 Room 生命周期；压测后 `verify:invariants` 可能
  暂时显示过期地面掉落，重启即可归零（本轮 171 → 0）。
- 死亡代价只对被怪物击败生效；PvP 死亡无惩罚（ADR-021）。规则来自 Room 创建的
  内容快照：旧 Room 与不含 `rules` 的旧 Release 不扣经验；新规则需要新 Room。
- 经验没有连续流水（TD-DATA-11）：击杀奖励与死亡扣减只留 `asset_commands`
  幂等行，运营无法按账本对账。
- 角色面板的死亡代价行位于“经验”下方；更长的规则文案在小屏可能换行。HUD
  重排已在 S4-D 完成，商店改为右侧停靠（TD-CLI-14 关闭）。
- 稀有品质的视觉（金色描边、“稀有”标签）已扩展到背包、装备槽、商店与出售
  列表，但仍只有单元测试与 CSS 覆盖：E2E 无法稳定获得稀有掉落，商店也没有
  稀有商品，尚未在真实浏览器中截到稀有物品。
- 新装备的掉落概率按怪物等级配置（2%–12%）；8584 试玩若觉得过稀/过密，调整
  内容 `lootTables` 并发布新 Release 即可，不改代码。
- 废墟入口在主城西北角 `(3,2)`；废墟西侧入口 7 格内无刷点，但再往里就是
  8–10 级怪，低等级角色请先观察。主城与废墟之间是开放 PvP 地图，没有等级
  保护。
- 任务链已扩展到 10 步（3 张地图、全部怪物层级），但目标仍只有击杀；没有
  放弃、任务日志历史、收集/到达目标、组队共享与 NPC 头顶感叹号。任务追踪
  最多显示 3 条进行中/可交付任务。内容回滚到不含 `quests` 的 Release 会隐藏
  任务，但 `character_quests` 记录保留，再次激活后继续有效（ADR-034）。
- 十步主线的后五步由废墟入口的「废墟斥候」发布；第 10 步需要 12 级并击败
  世界首领，单独玩家可能需要等待刷新或与他人争夺。任务面板按状态分组，
  但没有搜索/筛选（TD-CLI-20）。废墟入口是开放 PvP 地图，斥候附近没有局部
  安全区，交付时可能被其他玩家伏击。
- 地图 NPC 属于编译代码而不属于内容 Release：新增/移动 NPC 后必须先重启
  Control API 与 Game Server，再校验/发布引用它的任务内容（EL-040）。
- 任务交付经验与击杀经验一样只更新 `characters.exp`，没有连续经验流水
  （TD-DATA-11）；金币交付有 `currency_ledger`（`quest_reward`）。
- 队伍跨地图保留（ADR-036），但仍在游戏服务器进程内存中：进程重启或崩溃后
  队伍消失；多进程部署前需要持久化或共享存储（TD-SRV-11）。没有队伍聊天、
  掉落分配规则、金币共享、队长移交与踢人；名单暂不显示成员所在地图。最后一名
  队友离开后队长保留“1 人队伍”，需手动离队或解散（ADR-035）。
- 归属窗口（30 秒）内击杀者与同队成员都能拾取掉落，物品仍只有一个实例、
  先到先得；拾取距离为 1.5 格，怪物死亡位置可能因追击移动，队友需要走近。
  窗口过后任何人（含路人）可拾取，这是既有规则。
- 共享经验是怪物基础经验的固定 50%（4 人满队最多额外 150%），不随伤害贡献
  变化，也不共享金币、掉落与任务进度；调整需发布新的 `rules.party`。
- 组队邀请只在附近玩家列表中发起（15 格内、同图在线），不能按名字邀请；
  邀请 30 秒后自动消失。
- 开发栈 84–87 已于 21:20 重启到 S4-G 代码（进程组 29274）：Game Server
  加载第三张地图与内容 `2026.11.26.7`，Control API 对当前 Release 校验 0
  issue，资产不变量 7/7 为 0。后续由助手负责重启（用户 2026-11-26 授权）。
- 开发库 14:17 遗留的过期 `slime_gel` 地面掉落已在 17:24 重启后由荒野 Room
  启动清理归零（复查 stale 计数为 0），无需手工删除数据库行。
- 装备强化是确定性升级（+0 至 +5），没有失败、降级或保护道具；强化石产出、
  逐级成本与“每项至少 +1”的增量公式均为第一版估算，尚未用掉落/金币实测
  校准（TD-ECO-10）；强化后出售价仍按模板计算（TD-ECO-11）。
- 强化可从任意地图的背包/装备槽完成，没有铁匠 NPC、强化动画与确认弹窗，
  只有 toast、日志与背包脉冲（TD-CLI-26）。旧 Room 固定创建时的内容快照，
  不含 `rules.enhancement` 的 Room 不显示强化入口，需重新进入或等待 Room
  重建。
- 拍卖行：过期列表不取回时物品长期停在 `auction` 容器，无邮件或强制归还
  （TD-ECO-17）；浏览最多 50 条、无搜索/分类/分页/竞拍（TD-CLI-29）；成交税/
  手续费/在售上限/期限未用试玩数据校准（TD-ECO-18）；列表历史无归档
  （TD-DATA-15）。商人/任务/副本等既有 NPC 提示仍用子格距离，最多比服务端
  严格约 0.7 格（TD-CLI-30）。

阶段 10 审计历史问题清单（**快照**；其中多数已在 Alpha 0.1 关闭，当前状态以
`docs/TECHNICAL_DEBT.md` 为准）：

- CI 的 e2e job 没有 PostgreSQL/`DATABASE_URL`，浏览器门禁在 CI 中无法执行。
- E2E 仍共享开发库；与运行中的开发栈并发时，开发 Control API 会抢走 Outbox
  命令并投递到错误 Game Server，导致运营用例假失败（本轮复现；独立库 20/20）。
- 过期未领取掉落只在 Room 内存删除，数据库行与 ground 物品实例永久保留；
  开发库当前 763 条过期未领取掉落仍占 ground。
- 击杀奖励按“职业+等级”基础属性裁剪并写回 HP/MP，忽略装备加成。
- 封禁/踢下线走 15 秒重连宽限，修改过的客户端可用旧 token 恢复会话。
- 内容发布若删除仍被玩家持有的物品模板，角色加入世界会报“资产加载失败”。
- 战斗没有自动攻击，每次挥砍都要点击；拒绝提示常驻并遮挡战斗面板。
- 50 人 10 分钟容量已由本轮补齐（tick p95 8.79ms、0 资产失败），但尚未纳入
  CI/发布门禁。
- 两个静态 nginx 镜像以 root 运行；备份 manifest 与 dump 非同一快照，恢复
  演练不校验 SHA-256。

## 8. 阻塞事项

无技术阻塞。阶段 7 等待用户在 8584（游戏）与 8585（后台）实测验收；阶段 8 与
阶段 9 的自动化验收已完成，等待用户确认证据。本阶段按用户“继续研发、确定下一
阶段”的明确指令执行，不改变阶段 7/8 仍需用户确认的事实。

## 9. 最近一次测试结果

### Alpha 0.2 切片 1（2026-11-25，`docs/phase-reports/alpha-02/`）

| 检查           | 命令/方式                | 结果                                         |
| -------------- | ------------------------ | -------------------------------------------- |
| 格式/lint/类型 | `pnpm verify` 前三步     | 全部通过（Node 26.13.1）                     |
| 单元/集成      | `pnpm test`              | 63 文件、**362 测试**通过                    |
| 构建           | `pnpm build`             | 4 个应用成功                                 |
| 浏览器 E2E     | `pnpm test:e2e`          | **22/22 通过**（2.3 分钟，独立库/端口）      |
| 商店 E2E       | `shop.spec.ts`           | 金币 50 → 35 → 40；离开重进后金币与药水保持  |
| 资产不变量     | `pnpm verify:invariants` | 7 项全部 0 违例（`alpha-02/invariants.txt`） |

未执行：50 人 × 10 分钟容量回归（开发栈仍运行 Alpha 0.1 代码，需重启后补跑）；
远端 CI。

### Alpha 0.2 S2 任务 1：法力回复（2026-11-25）

| 检查           | 命令/方式                | 结果                                          |
| -------------- | ------------------------ | --------------------------------------------- |
| 格式/lint/类型 | `pnpm verify` 前三步     | 全部通过（Node 26.13.1）                      |
| 单元/集成      | `pnpm test`              | 63 文件、**373 测试**通过                     |
| 构建           | `pnpm build`             | 4 个应用成功                                  |
| 浏览器 E2E     | `pnpm test:e2e`          | **23/23 通过**（2.6 分钟，独立库/端口）       |
| 法力 E2E       | `mana.spec.ts`           | 法师 80 → 70 → 回满 80；截图 `alpha-02/mana/` |
| 独立审查       | 对 S1 与法力回复两次审查 | 6 项发现全部修复并补测试（见两份报告 §4/§5）  |

未执行：50 人容量回归、远端 CI。

### 2026-11-26 交互修复：点击杂货商与内容发布

| 检查       | 命令/方式       | 结果                                          |
| ---------- | --------------- | --------------------------------------------- |
| 单元/集成  | `pnpm test`     | 63 文件、**374 测试**通过                     |
| 构建       | `pnpm build`    | 4 个应用成功                                  |
| 浏览器 E2E | `pnpm test:e2e` | **23/23 通过**（独立库/端口）                 |
| 商店 E2E   | `shop.spec.ts`  | 点击场景 NPC 打开商店；远距离提示；买卖与重进 |
| 8584 实测  | 真实浏览器脚本  | 注册→创建→靠近→点击杂货商→面板打开（50 金币） |

未执行：50 人容量回归、远端 CI。

### Alpha 0.2 S2 任务 2：等级技能与状态效果（2026-11-26）

| 检查       | 命令/方式                   | 结果                                                         |
| ---------- | --------------------------- | ------------------------------------------------------------ |
| 格式/lint  | `pnpm format:check`、`lint` | 通过（0 error / 0 warning）                                  |
| 类型       | `pnpm typecheck`            | 通过（根 + 15 个 workspace）                                 |
| 单元/集成  | `pnpm test`                 | 64 文件、**389 测试**通过                                    |
| 构建       | `pnpm build`                | 4 个应用成功                                                 |
| 浏览器 E2E | `pnpm test:e2e`             | **25/25 通过**（2.9 分钟，独立库/端口）                      |
| 技能 E2E   | `skills.spec.ts`            | 道士毒伤跳伤/击杀、战士护盾吸收；截图 `alpha-02/skills/`     |
| 资产不变量 | `pnpm verify:invariants`    | 7 项全部 0 违例                                              |
| 50 人容量  | `pnpm load:regression`      | 50/50、接受率 99.1%、tick p95 12.36ms / p99 16ms、0 资产失败 |

未执行/待确认：远端 CI 与 8584 人工试玩；`2026.11.26.2` 已于 09:07 激活。
容量 p95 12.36ms 高于 10ms 目标（基线 10.25ms），作为已知风险；证据
`docs/phase-reports/alpha-02/load-50p10a-10min-s2-skills.json`。

### Alpha 0.2 S2 任务 3：三职业外观与动作（2026-11-26）

| 检查       | 命令/方式                   | 结果                                              |
| ---------- | --------------------------- | ------------------------------------------------- |
| 格式/lint  | `pnpm format:check`、`lint` | 通过（0 error / 0 warning）                       |
| 类型       | `pnpm typecheck`            | 通过（根 + 15 个 workspace）                      |
| 单元/集成  | `pnpm test`                 | 65 文件、**400 测试**通过                         |
| 构建       | `pnpm build`                | 4 个应用成功                                      |
| 浏览器 E2E | `pnpm test:e2e`             | **30/30 通过**（3.4 分钟，2 worker，独立库/端口） |
| 外观 E2E   | `classes.spec.ts`           | 三职业贴图/行走、战士普攻、道士施法 5/5           |
| 资产不变量 | `pnpm verify:invariants`    | 7 项全部 0 违例                                   |

未执行：8584 目视、远端 CI、50 人容量回归（本切片无服务端路径变化）。证据
`docs/phase-reports/alpha-02/classes/`。

### Alpha 0.2 S3 切片 1：怪物威胁与扑击预警（2026-11-26）

| 检查       | 命令/方式                         | 结果                                         |
| ---------- | --------------------------------- | -------------------------------------------- |
| 格式/lint  | `pnpm format:check`、`lint`       | 通过（0 error / 0 warning）                  |
| 类型       | `pnpm typecheck`                  | 通过（根 + 15 个 workspace）                 |
| 单元/集成  | `pnpm test`                       | 66 文件、**410 测试**通过                    |
| 构建       | `pnpm build`                      | 4 个应用成功                                 |
| 浏览器 E2E | `pnpm test:e2e`                   | **31/31 通过**（3.5 分钟，2 worker，独立库） |
| 预警 E2E   | `tests/e2e/monsterThreat.spec.ts` | 预警出现/半径/剩余时间正确、落地后清除       |
| 开发栈实测 | 84 端口 + 真实 Chromium           | 同一用例 1/1 通过（`2026.11.26.3`）          |
| 资产不变量 | `pnpm verify:invariants`          | 7 项全部 0 违例                              |
| 容量回归   | 50 人 × 10 分钟                   | 见下方                                       |

50 人 × 10 分钟：50/50 加入、接受率 99.0%、766 次击杀、0 资产失败、0 死亡；
tick p50 2.39ms / p95 12.17ms / p99 18.10ms（仍高于 10ms 目标，与上一轮
12.36ms 持平）；资产事务 p95 48.45ms；RSS 峰值 324MB。房间内容版本为
`2026.11.26.3`。证据 `docs/phase-reports/alpha-02/load-50p10a-10min-s3-threat.json`。

证据：`docs/phase-reports/alpha-02/monsters/`、ADR-030、
`docs/phase-reports/alpha-02/ALPHA_02_MONSTER_THREAT_REPORT.md`。

### 2026-11-26 体验修复：战斗 HUD 遮挡

| 检查       | 命令/方式                                | 结果                       |
| ---------- | ---------------------------------------- | -------------------------- |
| 格式/lint  | `pnpm format:check`、`lint`              | 通过                       |
| 类型       | `pnpm typecheck`                         | 通过                       |
| 单元/集成  | `pnpm test`                              | 66 文件、410 测试通过      |
| 构建       | `pnpm build`                             | 4 个应用成功               |
| 浏览器 E2E | `pnpm test:e2e`                          | **31/31 通过**（3.6 分钟） |
| 布局实测   | 84 端口 + Chromium，1280/1600/收起态截图 | 通过；证据 `alpha-02/hud/` |

修复过程中发现玩家列表溢出会拦截「攻击」按钮（pvp 安全区用例先失败后通过），
已改为面板裁剪 + 内部滚动。

### Alpha 0.2 S3 切片 2：死亡代价与复活点内容化（2026-11-26）

| 检查       | 命令/方式                                  | 结果                                                                      |
| ---------- | ------------------------------------------ | ------------------------------------------------------------------------- |
| 格式/lint  | `pnpm format:check`、`lint`                | 通过（0 error / 0 warning）                                               |
| 类型       | `pnpm typecheck`                           | 通过（根 + 15 个 workspace）                                              |
| 单元/集成  | `pnpm test`                                | 66 文件、**424 测试**通过                                                 |
| 构建       | `pnpm build`                               | 4 个应用成功                                                              |
| 浏览器 E2E | `pnpm test:e2e`                            | **31/31 通过**（3.6 分钟，2 worker，独立库）                              |
| 死亡扣减   | `combat.integration.test.ts -t experience` | 2/2 通过（200→180、等级不变；5 级保护不扣）                               |
| PvP 免扣   | `pvp.integration.test.ts`                  | 10 级/200 经验被击杀后经验不变、无扣减行                                  |
| 资产不变量 | `pnpm verify:invariants`                   | 全部 0 违例（`death/invariants.txt`）                                     |
| 开发栈实测 | 84 端口 + 真实 Chromium，1280×720          | 角色面板显示 `-10% 经验 · 10 级前保护`（截图）                            |
| 容量回归   | 50 人 × 10 分钟                            | 50/50、接受率 99.0%、787 击杀、0 资产失败、tick p95 11.58ms / p99 14.89ms |

证据：`docs/phase-reports/alpha-02/death/`、ADR-031、
`docs/phase-reports/alpha-02/ALPHA_02_DEATH_COST_REPORT.md`。

### Alpha 0.2 S4 切片 A：装备成长线、稀有品质与背包对比（2026-11-26）

| 检查       | 命令/方式                     | 结果                                                              |
| ---------- | ----------------------------- | ----------------------------------------------------------------- |
| 格式/lint  | `pnpm format:check`、`lint`   | 通过（0 error / 0 warning）                                       |
| 类型       | `pnpm typecheck`              | 通过（根 + 15 个 workspace）                                      |
| 单元/集成  | `pnpm test`                   | 67 文件、**436 测试**通过（新增 12 条）                           |
| 构建       | `pnpm build`                  | 4 个应用成功                                                      |
| 浏览器 E2E | `pnpm test:e2e`               | **32/32 通过**（3.8 分钟，2 worker，独立库/端口）                 |
| 装备 E2E   | `tests/e2e/equipment.spec.ts` | 品质属性、装备后 +2 防御、整理后装备在前、装备后服务端防御 8 → 10 |
| 内容发布   | Control API                   | 校验 0 问题；发布并激活 `2026.11.26.5`（checksum `a0805598…`）    |
| 开发栈实测 | 84 端口 + 真实 Chromium       | 商店出现锁子甲/百炼战斧并按等级禁用；背包显示品质与对比           |

证据：`docs/phase-reports/alpha-02/equipment/`、ADR-032。

### Alpha 0.2 S4 切片 B：废墟区域与 8–10 级成长线（2026-11-26）

| 检查       | 命令/方式                   | 结果                                                             |
| ---------- | --------------------------- | ---------------------------------------------------------------- |
| 格式/lint  | `pnpm format:check`、`lint` | 通过（0 error / 0 warning）                                      |
| 类型       | `pnpm typecheck`            | 通过（根 + 15 个 workspace）                                     |
| 单元/集成  | `pnpm test`                 | 67 文件、**439 测试**通过（新增 3 条）                           |
| 构建       | `pnpm build`                | 4 个应用成功                                                     |
| 浏览器 E2E | `pnpm test:e2e`             | **33/33 通过**（3.8 分钟，2 worker，独立库/端口）                |
| 废墟 E2E   | `tests/e2e/ruins.spec.ts`   | 主城→废墟、地图名/野外标记、骷髅可见、返回主城；截图证据         |
| 入图视野   | `world.integration.test.ts` | 加入废墟 1.2s 内可见 3 只未移动怪物                              |
| 内容发布   | Control API                 | 校验 0 error；发布并激活 `2026.11.26.6`（新增 19 个实体）        |
| 资产不变量 | `pnpm verify:invariants`    | 6/7 为 0；1 条 14:17 遗留过期掉落，17:24 重启后归零              |
| 开发栈实测 | 84 端口 + 真实 Chromium     | 主城→废墟：残垣废墟、野外 PK、附近怪物 3、返回主城；截图         |
| 重启后校验 | Control API `validate`      | 0 issue（新进程已加载第三张地图）                                |
| 容量回归   | `pnpm load:regression`      | 50/50、99.1%、780 击杀、0 资产失败；tick p95 14.75 / p99 21.01ms |

证据：`docs/phase-reports/alpha-02/ruins/`（`ruins-entry.png`、`dev-ruins.png`、
`load-50p10a-10min-s4b.json`、`invariants-after-restart.txt`）。

### Alpha 0.2 S4 切片 C：物品图标与品质呈现（2026-11-26）

| 检查       | 命令/方式                     | 结果                                                          |
| ---------- | ----------------------------- | ------------------------------------------------------------- |
| 格式/lint  | `pnpm format:check`、`lint`   | 通过（0 error / 0 warning）                                   |
| 类型       | `pnpm typecheck`              | 通过（根 + 15 个 workspace）                                  |
| 单元/集成  | `pnpm test`                   | 68 文件、**448 测试**通过（新增 9 条）                        |
| 构建       | `pnpm build`                  | 4 个应用成功                                                  |
| 浏览器 E2E | `pnpm test:e2e`               | **34/34 通过**（4.0 分钟，2 worker，独立库/端口；首轮 33/34） |
| 图标 E2E   | `tests/e2e/itemIcons.spec.ts` | 背包 3 项、装备槽、商店 9 项、出售行图标帧号与 manifest 一致  |
| 掉落图标   | `tests/e2e/economy.spec.ts`   | 掉落行渲染同一图标组件                                        |
| 开发栈实测 | 84 端口 + 真实 Chromium       | 背包 3/3、商店 9/9 行有图标（帧 35/19/20）；截图见证据目录    |

证据：`docs/phase-reports/alpha-02/icons/`、ADR-033。
首轮全量 E2E 的 `combat.spec.ts` 点击目标偶发失败（单跑与第二轮全量均通过），
与 TD-QA-11 的共享世界实体/移动时机一致。

### Alpha 0.2 S4 切片 E：世界场景信息可读性（2026-11-26）

| 检查       | 命令/方式                   | 结果                                              |
| ---------- | --------------------------- | ------------------------------------------------- |
| 格式/lint  | `pnpm format:check`、`lint` | 通过（0 error / 0 warning）                       |
| 类型       | `pnpm typecheck`            | 通过（根 + 15 个 workspace）                      |
| 单元/集成  | `pnpm test`                 | 69 文件、**454 测试**通过（新增 6 条）            |
| 构建       | `pnpm build`                | 4 个应用成功                                      |
| 浏览器 E2E | `pnpm test:e2e`             | **38/38 通过**（4.1 分钟，2 worker，独立库/端口） |
| 标签 E2E   | `tests/e2e/hud.spec.ts`     | 自己保留、NPC 让位、可见标签两两不重叠            |
| 掉落 E2E   | `tests/e2e/economy.spec.ts` | 场景掉落帧号与 manifest 的 `slime_gel` 一致       |
| 资产不变量 | `pnpm verify:invariants`    | 7 项全部 0 违例（重启后）                         |
| 开发栈实测 | 84 端口 + 真实 Chromium     | 标签避让、掉落帧 18；截图 `scene-readable/`       |

证据：`docs/phase-reports/alpha-02/scene-readable/`、
`docs/phase-reports/alpha-02/ALPHA_02_SCENE_READABILITY_REPORT.md`。
首轮全量 E2E 中 `multiplayer.spec.ts` 的 250ms 可见性断言得到 337ms（单跑
262ms）；同一用例 3/3 通过，全量重跑 38/38，属于软件渲染下的已知时序抖动，
未降低阈值。

### Alpha 0.2 S4 切片 F：50 人 tick p95 剖析与 AOI 批处理（2026-11-26）

| 检查       | 命令/方式                                  | 结果                                              |
| ---------- | ------------------------------------------ | ------------------------------------------------- |
| 格式/lint  | `pnpm format:check`、`lint`                | 通过（0 error / 0 warning）                       |
| 类型       | `pnpm typecheck`                           | 通过（根 + 15 个 workspace）                      |
| 单元/集成  | `pnpm test`                                | 69 文件、**455 测试**通过（新增 1 条）            |
| AOI/战斗   | `world.integration` + `combat.integration` | 32/32 通过                                        |
| 构建       | `pnpm build`                               | 4 个应用成功                                      |
| 浏览器 E2E | `pnpm test:e2e`                            | **38/38 通过**（4.3 分钟，2 worker，独立库/端口） |
| 2 分钟对比 | 生产构建、同一脚本                         | p95 12.59 → **5.15ms**；p99 17.30 → 7.87ms        |
| 50×10 门禁 | `pnpm load:scenario`                       | 50/50、99.0%、784 击杀、0 失败、p95 **5.34ms**    |
| 资产不变量 | `pnpm verify:invariants`                   | 7 项全部 0 违例（重启后）                         |
| 开发栈     | 84–87、20:10 重启                          | 4 个服务健康检查 200；内容与 Release 校验 0 issue |

证据：`docs/phase-reports/alpha-02/perf/`、
`docs/phase-reports/alpha-02/ALPHA_02_TICK_PROFILE_REPORT.md`。
全量 E2E 首轮仍在 `multiplayer.spec.ts` 的 250ms 可见性断言上超时（307ms）；
单跑 3/3、全量重跑 38/38，属于已知软件渲染时序抖动，未降低阈值。

### Alpha 0.2 S4 切片 G：主城守卫任务链（2026-11-26）

| 检查        | 命令/方式                   | 结果                                                            |
| ----------- | --------------------------- | --------------------------------------------------------------- |
| 格式/lint   | `pnpm format:check`、`lint` | 通过（0 error / 0 warning）                                     |
| 类型        | `pnpm typecheck`            | 通过（根 + 15 个 workspace）                                    |
| 单元/集成   | `pnpm test`                 | 70 文件、**472 测试**通过（新增 17 条）                         |
| 构建        | `pnpm build`                | 4 个应用成功                                                    |
| 浏览器 E2E  | `pnpm test:e2e`             | **39/39 通过**（4.3 分钟，2 worker，独立库/端口）               |
| 任务 E2E    | `tests/e2e/quests.spec.ts`  | 接取 → 3 次击杀 → 交付 → 金币 +20、药水 +1、追踪清空            |
| 50×10 门禁  | 50 人 × 10 分钟             | 50/50、99.0%、772 击杀、0 失败、tick p95 **6.53ms**、p99 9.82ms |
| 容量 sanity | 50 人 × 2 分钟              | 50/50、98.8%、145 击杀、0 失败、tick p95 4.37ms                 |
| 资产不变量  | `pnpm verify:invariants`    | 7 项全部 0 违例                                                 |
| 内容发布    | Control API                 | 草稿 200、校验 200（0 issue）、发布 201、激活 200               |
| 开发栈      | 84–87、21:20 重启           | 4 个服务健康检查 200；内容刷新日志；8584 真实 Chromium 接取     |

证据：`docs/phase-reports/alpha-02/quests/`、
`docs/phase-reports/alpha-02/ALPHA_02_QUEST_REPORT.md`。
首轮全量 E2E 曾因任务用例与 `combat.spec` 共用史莱姆刷点导致技能冷却断言失败；
改为独占 `wilds_slime_9` 后 39/39 通过，未降低断言。

### Alpha 0.3 S1：组队、共享经验与掉落、跨图保留（2026-11-27）

| 检查        | 命令/方式                        | 结果                                                                    |
| ----------- | -------------------------------- | ----------------------------------------------------------------------- |
| 格式/lint   | `pnpm format:check`、`lint`      | 通过（0 error / 0 warning）                                             |
| 类型        | `pnpm typecheck`                 | 通过（根 + 15 个 workspace）                                            |
| 单元/集成   | `pnpm test`                      | 74 文件、**497 测试**通过（新增 25 条）                                 |
| 构建        | `pnpm build`                     | 4 个应用成功                                                            |
| 浏览器 E2E  | `pnpm test:e2e`                  | **40/40 通过**（4.5 分钟，2 worker，独立库/端口）                       |
| 组队 E2E    | `tests/e2e/party.spec.ts`        | 组队 → 名单 2/4 → 离队 → 再组队 → 过图后双方仍为 2 人                   |
| 掉落集成    | 应用 + 服务端集成                | 队友可取击杀者掉落；陌生人被拒；窗口过期后任何人可取                    |
| 跨图保留    | `PartyService` 单测 + 服务端集成 | 过图后旧图队友仍见 2 人；过图者短暂离线后恢复在线；邀请按宿主 Room 路由 |
| 开发栈实测  | 84 端口 + 真实 Chromium          | 同一用例通过；Room 内容版本 `2026.11.27.1`                              |
| 资产不变量  | `pnpm verify:invariants`         | 7 项全部 0 违例                                                         |
| 容量 sanity | 50 人 × 2 分钟                   | 50/50、97.3%、tick p95 5.09ms / p99 6.78ms、0 资产失败                  |
| 掉落后负载  | 50 人 × 2 分钟                   | 50/50、99%、159 击杀、0 失败、tick p95 5.54ms / p99 6.12ms              |
| 跨图后负载  | 50 人 × 2 分钟                   | 50/50、98.8%、158 击杀、0 失败、tick p95 4.52ms / p99 7.06ms            |
| 容量门禁    | 50 人 × 10 分钟                  | 50/50、98.9%、741 击杀、0 失败、tick p95 **6.19ms** / p99 7.38ms        |

证据：`docs/phase-reports/alpha-02/party/`、
`docs/phase-reports/alpha-02/ALPHA_02_PARTY_REPORT.md`、ADR-035。

### Alpha 0.3 S3-C：十步主线任务链与废墟斥候（2026-11-27）

| 检查        | 命令/方式                            | 结果                                                        |
| ----------- | ------------------------------------ | ----------------------------------------------------------- |
| 格式/lint   | `pnpm format:check`、`pnpm lint`     | 通过（0 error / 0 warning）                                 |
| 类型        | `pnpm typecheck`                     | 通过（根 + 15 个 workspace）                                |
| 单元/集成   | `pnpm test`                          | 81 文件、**551 测试**通过（新增 10 条）                     |
| 构建        | `pnpm build`                         | 4 个应用成功                                                |
| 浏览器 E2E  | `PLAYWRIGHT_WORKERS=1 pnpm test:e2e` | **46/46 通过**（串行全量）                                  |
| 链完整性    | `questChain.test.ts`                 | 10 步线性、发布者、等级不递减、只靠本链经验可完成           |
| 全链事务    | 应用集成测试                         | 12 级角色 10 步接取/击杀/交付，奖励与 10 条金币账本恰一次   |
| 服务端快照  | `economy.integration.test.ts`        | 10 条一次性任务；废墟任务名字为「废墟斥候」且状态 locked    |
| 面板 E2E    | `tests/e2e/questChain.spec.ts`       | 「可接取 2 / 尚未解锁 10」、地点与主线优先提示              |
| 内容发布    | Control API                          | validate 0 issue；publish 201；activate 200；`2026.11.27.4` |
| 资产不变量  | `pnpm verify:invariants`             | 7 项全部 0 违例                                             |
| 容量 sanity | 50 人 × 2 分钟                       | 50/50、99.1%、174 击杀、0 失败、tick p95 **4.79ms**         |

证据：`docs/phase-reports/alpha-03/quest-chain/`、
`docs/phase-reports/alpha-03/ALPHA_03_QUEST_CHAIN_REPORT.md`。

### Alpha 0.1（2026-11-25，`docs/phase-reports/alpha-01/`）

| 检查           | 命令/方式                | 结果                                                            |
| -------------- | ------------------------ | --------------------------------------------------------------- |
| 格式/lint/类型 | `pnpm verify` 前三步     | 全部通过                                                        |
| 单元/集成      | `pnpm test`              | 63 文件、**345 测试**通过（22.7s，一次性 PostgreSQL）           |
| 构建           | `pnpm build`             | 4 个应用成功                                                    |
| 浏览器 E2E     | `pnpm test:e2e`          | **21/21 通过**（2.3 分钟，独立 `web_legend_e2e` 库与端口）      |
| 50 人 10 分钟  | `pnpm load:regression`   | 50/50、接受率 99.1%、0 资产失败、tick p95 10.25ms / p99 16.08ms |
| 恢复演练       | `pnpm drill:recovery`    | SIGTERM/SIGKILL 均通过，位置一致、物品 2→2、租约释放/过期       |
| 资产不变量     | `pnpm verify:invariants` | 账本/负余额/槽位/物品位置/过期掉落（>2 分钟）全部 0             |

### 阶段 9（历史）

日期：2026-11-25

| 检查        | 命令                                                                                                    | 结果                                                                                        |
| ----------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| 格式        | `pnpm format:check`                                                                                     | 通过                                                                                        |
| Lint / 边界 | `pnpm lint`                                                                                             | 通过（0 error / 0 warning）                                                                 |
| 类型        | `pnpm typecheck`                                                                                        | 通过（根配置 + 15 个 workspace）                                                            |
| 单元/集成   | `pnpm test`                                                                                             | 61 个文件，329 个测试全部通过（约 13.3s）                                                   |
| 隔离验证    | `pnpm test` 前后查询开发库计数                                                                          | 账号/角色/物品/审计/Release/Outbox 完全一致；无 `wl_test_*` 残留                            |
| 浏览器      | `PLAYWRIGHT_SKIP_WEBSERVER=true pnpm test:e2e`（2 workers）                                             | 20 个测试全部通过（约 1.8 分钟）                                                            |
| 构建        | `pnpm build`                                                                                            | 4 个应用全部成功                                                                            |
| 迁移        | `pnpm db:migrate`                                                                                       | 6 条迁移、19 张表                                                                           |
| 容量 A      | `LOAD_PLAYERS=30 LOAD_ATTACKERS=10 LOAD_DURATION_MS=600000 pnpm load:scenario`                          | 30/30、36000 接受、11069 拒绝、tick p95 4.3ms / p99 5.84ms、资产队列 p95 33.3ms、0 资产失败 |
| 容量 B      | `LOAD_PLAYERS=50 LOAD_DURATION_MS=150000 pnpm load:scenario`                                            | 50/50、15000 接受、0 拒绝、tick p95 6.05ms / p99 7.83ms、0 资产失败                         |
| 生产演练    | `docker compose -f compose.prod.yml -f compose.drill.yml up -d --wait` + `infra/scripts/prod-check.mjs` | 7 容器 healthy，12/12 检查通过                                                              |
| 回滚        | `rollback.sh`（drill-b → drill-a）                                                                      | 镜像标签与 state 正确，12/12 检查通过                                                       |
| 恢复        | `pnpm db:restore-drill`                                                                                 | 19 张表、6 条迁移、行数与不变量一致，演练库删除                                             |
| 重启演练    | `pnpm drill:recovery`                                                                                   | SIGTERM 租约 1ms 释放；SIGKILL 周期 checkpoint 生效                                         |
| Outbox      | `pnpm drill:outbox`                                                                                     | 失败退避 → applied → 重复 commandId duplicate                                               |
| 短时负载    | `LOAD_PLAYERS=6 LOAD_ATTACKERS=2 LOAD_DURATION_MS=30000 pnpm load:scenario`                             | 6/6 加入、360 接受、tick p95 0.75ms、出站 1,353,745B、入站 58,638B、0 资产失败              |

阶段 10 审计结果（2026-11-25，详见 `docs/MVP_ACCEPTANCE_REPORT.md`）：

| 检查                | 方式                                                        | 结果                                                                                                      |
| ------------------- | ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| 格式/lint/类型/构建 | `pnpm format:check`、`lint`、`typecheck`、`build`           | 全部通过                                                                                                  |
| 单元/集成           | `pnpm test`                                                 | 61 文件、329 测试通过（13.88s）                                                                           |
| E2E（共享开发库）   | 独立端口、开发栈同库                                        | 18/20 + 1 失败 + 1 跳过；开发 Control API 抢占 outbox 导致假失败                                          |
| E2E（独立数据库）   | `web_legend_audit_e2e`                                      | **20/20 通过（2.0 分钟）**                                                                                |
| 手动浏览器          | 8584 完整链路                                               | 注册/创建/传送/战斗/击杀/拾取/背包成功；软件渲染 25 FPS                                                   |
| 30 玩家 10 分钟     | `load:scenario`（10 名攻击者为子集）                        | 30/30 加入、36000 接受、11041 拒绝、tick p95 3.58ms / p99 4.4ms、资产 p95 32.28ms、337 击杀、0 资产失败   |
| 50 玩家             | `LOAD_PLAYERS=50 LOAD_ATTACKERS=10 LOAD_DURATION_MS=600000` | 50/50 加入、60000 接受、11088 拒绝、tick p95 8.79ms / p99 12.47ms、资产 p95 38.79ms、317 击杀、0 资产失败 |
| 重启恢复            | `pnpm drill:recovery`                                       | SIGTERM 1ms 释放租约；SIGKILL 23.1s 租约过期、checkpoint 位置恢复、物品 2→2                               |
| 备份/恢复           | `pnpm db:backup` + `db:restore-drill`                       | 19 表/6 迁移/2,967 账号，恢复后 `problems: []`，演练库删除                                                |
| 数据库不变量        | 开发库 SQL                                                  | 账本/槽位/物品位置不变量均为 0；**763 条过期未领取掉落滞留 ground**                                       |

阶段 8 关键证据：

- Realm：跨区服角色被拒绝；绑定区服使用自己的激活版本；内部状态/指标带
  `realm`。
- 指标：Game Server 与 Control API `/metrics/prometheus` 可抓取；10 条告警规则
  加载健康；JSON `/metrics` 保留给负载脚本。
- 生产边界：HTTPS/WSS、HSTS/CSP/XFO、16KB body、认证限流、`/internal` 与
  `/metrics` 404、控制 API 经 `/api` 代理可用、Prometheus 4 个目标 up。
- 恢复：备份 dump + manifest + SHA-256；独立库真实恢复并校验行数与资产不变量；
  SIGTERM 优雅保存并释放租约，SIGKILL 保留 20 秒 checkpoint。
- 数据库中断：Control API / Game Server `/health/ready` 503、`/health/live` 200，
  恢复后自动 200。
- 容量：30+10 玩家 10 分钟 tick p95 4.3ms、p99 5.84ms；50 玩家 tick p95 6.05ms；
  0 资产失败、0 重复或丢失（不变量 0）。
- 证据目录：`docs/phase-reports/phase-08/`（deployment-check、rollback-drill、
  recovery-drill.json、restore-drill、backup、outbox-drill、database.txt、
  metrics、两份容量 JSON）。

阶段 9 关键证据：

- 测试隔离：全量测试前后开发库账号/角色/物品/审计/Release/Outbox 计数一致；
  测试库 `wl_test_*` 在结束时删除，无残留。
- 网络指标：Room JSON 与 Prometheus 均输出 `wsReceivedBytes`、
  `wsConnections`、`wsDisconnects`、`wsReconnects`；重连集成测试断言计数与
  入站字节。
- 负载：短时场景记录 `wsIn`、`wsOut`、patch 与重连率，并断言入站字节大于 0。
- 证据目录：`docs/phase-reports/phase-09/`（test-isolation.txt、
  metrics.json、metrics.txt、load-short.json）。

用户验收（历史）：

- 阶段 3 已于 2026-11-24 在 `http://<LAN-IP>:8584/` 通过用户实测验收。
- 阶段 4–8 自动化验收已通过；阶段 6/7 手工实测与阶段 8 证据确认仍待用户完成。

### Alpha 0.3 S6-A 三人副本（2026-11-28）

| 检查           | 命令/方式                                | 结果                                                                   |
| -------------- | ---------------------------------------- | ---------------------------------------------------------------------- |
| 格式/lint/类型 | `pnpm format:check`、`lint`、`typecheck` | 全部通过（本容器 Node v24.22.2）                                       |
| 单元/集成      | `pnpm test`                              | 95 文件、**698 测试**通过                                              |
| 浏览器 E2E     | `pnpm test:e2e`                          | **55/55 通过**（6.6 分钟，2 worker）                                   |
| 副本集成       | `dungeon.integration.test.ts`            | 三人进入/离开、准入拒绝、离队送出、外人拒绝；4/4                       |
| 副本 E2E       | `tests/e2e/dungeon.spec.ts`              | 双浏览器组队→面板→进入→副本内→离开→回城，通过                          |
| 构建           | `pnpm build`                             | 4 个应用成功                                                           |
| 容量 sanity    | 50 人 × 2 分钟 `load:scenario`           | 50/50、接受率 98.9%、200 击杀、0 资产失败、tick p95 3.9ms / p99 5.55ms |
| 资产不变量     | `pnpm verify:invariants`                 | 7 项全部 0 违例（`alpha-03/dungeon/database-invariants.txt`）          |
| 开发栈实测     | 8584 真实 Chromium 双浏览器              | 面板→进入副本→返回主城通过（`alpha-03/dungeon/dev-8584-*.png`）        |

未执行：三人真人长时间试玩与首领完整击杀；远端 CI。

### Alpha 0.3 S7-A 区服排行榜（2026-11-28）

| 检查           | 命令/方式                                | 结果                                                                    |
| -------------- | ---------------------------------------- | ----------------------------------------------------------------------- |
| 格式/lint/类型 | `pnpm format:check`、`lint`、`typecheck` | 全部通过（本容器 Node v24.22.2）                                        |
| 单元/集成      | `pnpm test`                              | 99 文件、**719 测试**通过（新增 8）                                     |
| 浏览器 E2E     | `pnpm test:e2e`                          | **56/56 通过**（6.5 分钟，2 worker，新增 1）                            |
| 排行榜 E2E     | `tests/e2e/ranking.spec.ts`              | 等级榜本人名次→财富榜 50 金→行会榜未入会→背包替换面板，通过             |
| 构建           | `pnpm build`                             | 4 个应用成功                                                            |
| 容量 sanity    | 50 人 × 2 分钟 `load:scenario`           | 50/50、接受率 98.8%、186 击杀、0 资产失败、tick p95 3.75ms / p99 5.34ms |
| 资产不变量     | `pnpm verify:invariants`                 | 7 项全部 0 违例（`alpha-03/ranking/database-invariants.txt`）           |
| 迁移           | `pnpm db:migrate`                        | `0015` 已应用（仅两个查询索引）                                         |
| 开发栈实测     | 8584 真实 Chromium                       | 等级榜 50 行、本人第 4,499 名；财富第 445 名；行会榜 3 个、本人未入会   |

未执行：多玩家榜单名次变化的真人试玩；远端 CI。

### Alpha 0.3 S7-B 经济与容量门禁（2026-11-28）

| 检查           | 命令/方式                                | 结果                                                                        |
| -------------- | ---------------------------------------- | --------------------------------------------------------------------------- |
| 格式/lint/类型 | `pnpm format:check`、`lint`、`typecheck` | 全部通过（本容器 Node v24.22.2）                                            |
| 单元/集成      | `pnpm test`                              | 99 文件、**719 测试**通过                                                   |
| 浏览器 E2E     | `pnpm test:e2e`                          | **56/56 通过**（6.5 分钟，2 worker）                                        |
| 交易压测       | `pnpm stress:trade`                      | 1,000 笔成交、75 次重复、25 次拒绝；**23/23 检查**通过；金币/物品守恒       |
| 低并发对照     | `TRADE_STRESS_PAIRS=5 pnpm stress:trade` | 1,000 笔、95 次重复、35 次拒绝；23/23；p50 29.93ms / p95 47.64ms            |
| 容量正式回归   | 50 人 × 10 分钟 `load:scenario`          | 50/50、接受率 98.8%、926 击杀、0 资产失败、tick p95 **3.91ms** / p99 5.28ms |
| 资产不变量     | `pnpm verify:invariants`                 | 7 项全部 0 违例（`alpha-03/economic-gate/database-invariants.txt`）         |
| 构建           | `pnpm build`                             | 4 个应用成功                                                                |
| CI             | `.github/workflows/ci.yml`               | `verify` job 新增 `pnpm stress:trade`，远端结果待确认                       |

未执行：远端 CI 首次运行；5 人试玩与 30 天留存（真人数据）。

### Alpha 0.3 S8-A 装备强化（2026-11-28）

| 检查           | 命令/方式                                | 结果                                                                                                        |
| -------------- | ---------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| 格式/lint/类型 | `pnpm format:check`、`lint`、`typecheck` | 全部通过（本容器 Node v24.22.2）                                                                            |
| 单元/集成      | `pnpm test`                              | 99 文件、**736 测试**通过（新增 17）                                                                        |
| 浏览器 E2E     | `pnpm test:e2e`                          | **58/58 通过**（6.7 分钟，2 worker）；强化用例 2/2                                                          |
| 容量 sanity    | 50 人 × 2 分钟 `load:scenario`           | 50/50、接受率 98.8%、191 击杀、0 资产失败、tick p95 **4.17ms** / p99 5.5ms（`enhancement/load-50p2a.json`） |
| 资产不变量     | `pnpm verify:invariants`                 | 7 项全部 0 违例（`alpha-03/enhancement/database-invariants.txt`）                                           |
| 构建           | `pnpm build`                             | 4 个应用成功                                                                                                |
| 迁移           | `pnpm db:migrate`                        | `0016` 已应用                                                                                               |
| 内容           | 运营 API 发布并激活                      | `2026.11.28.3`（checksum `40f6d973…`，新增 2、变更 18）；Game Server 确认刷新                               |
| 8584 实测      | 真实 Chromium                            | +1 成功、攻击 19、金币 420（`enhancement/dev-8584-enhanced.png`）                                           |

未执行：远端 CI；5 人试玩与 30 天留存；强化石产出速度与金币曲线的真人校准。

### Alpha 0.3 S10-B 荣誉商店与防刷（2026-11-29）

| 检查           | 命令/方式                                | 结果                                                                                                        |
| -------------- | ---------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| 格式/lint/类型 | `pnpm format:check`、`lint`、`typecheck` | 全部通过（本容器 Node v24.22.2）                                                                            |
| 单元/集成      | `pnpm test`                              | 103 文件、**808 测试**通过（新增 18）                                                                       |
| 浏览器 E2E     | `pnpm test:e2e`                          | **63/63 通过**（7.7 分钟，2 worker）；PvP 用例 3/3、商店相关 7/7                                            |
| 构建           | `pnpm build`                             | 4 个应用成功                                                                                                |
| 容量 sanity    | 50 人 × 2 分钟 `load:scenario`           | 50/50、接受率 98.7%、178 击杀、0 资产失败、tick p95 **3.79ms** / p99 5.91ms（`honor-shop/load-50p2a.json`） |
| 资产不变量     | `pnpm verify:invariants`                 | **9/9** 为 0，含荣誉流水一致性与负荣誉（`honor-shop/database-invariants.txt`）                              |
| 迁移           | `pnpm db:migrate`                        | `0018` 击杀事件表、`0019` 荣誉流水回填已应用                                                                |
| 内容           | 运营 API 发布并激活                      | `2026.11.29.2`（checksum `b344a9fe…`，新增 5、变更 1，0 issue）；Game Server 确认刷新                       |
| 8584 实测      | 真实 Chromium                            | 走到荣誉使者、3 件战士商品、无出售页签、荣誉 0（`honor-shop/dev-8584-honor-vendor.png`）                    |

未执行：双人完整“击杀→回城→兑换”人工试玩、远端 CI；价格与递减窗口的真人校准。

### Alpha 0.3 S11-A：队伍助攻计入击杀任务（2026-11-29）

| 检查           | 命令/方式                                | 结果                                                                                                                |
| -------------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| 格式/lint/类型 | `pnpm format:check`、`lint`、`typecheck` | 通过（0 error / 0 warning）                                                                                         |
| 单元/集成      | `pnpm test`                              | 103 文件、**809 测试**通过（新增 1）                                                                                |
| 构建           | `pnpm build`                             | 4 个应用成功                                                                                                        |
| 浏览器 E2E     | `pnpm test:e2e`                          | **63/63 通过**（7.8 分钟，2 worker）                                                                                |
| 容量 sanity    | 50 人 × 2 分钟 `load:scenario`           | 50/50、接受率 98.7%、208 击杀、0 资产失败、tick p95 **3.57ms** / p99 4.23ms（`party-quest-credit/load-50p2a.json`） |
| 资产不变量     | `pnpm verify:invariants`                 | **9/9** 为 0（`party-quest-credit/database-invariants.txt`）                                                        |
| 8584 实测      | 两个独立 Browser Context                 | 双人接取史莱姆任务并组队击杀，双方 0/3 → 1/3（`party-quest-credit/dev-8584-party-quest-*.png`）                     |

未执行：助攻范围与任务节奏的真人校准、远端 CI；无数据库迁移与内容发布。

### Alpha 0.3 S12-A 主城拍卖行（2026-11-29）

| 检查           | 命令/方式                                | 结果                                                                                                                    |
| -------------- | ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| 格式/lint/类型 | `pnpm format:check`、`lint`、`typecheck` | 通过（0 error / 0 warning）                                                                                             |
| 单元/集成      | `pnpm test`                              | 106 文件、**827 测试**通过（新增 18）                                                                                   |
| 构建           | `pnpm build`                             | 4 个应用成功                                                                                                            |
| 浏览器 E2E     | `pnpm test:e2e`                          | **64/64 通过**（8.0 分钟，2 worker）；新增拍卖行用例 1/1                                                                |
| 容量 sanity    | 50 人 × 2 分钟 `load:scenario`           | 50/50、接受率 98.7%、184 击杀、0 资产失败、tick p95 **3.26ms** / p99 4.0ms（`auction/load-50p2a.json`）                 |
| 资产不变量     | `pnpm verify:invariants`                 | **12/12** 为 0，新增 3 项拍卖托管/在售/已售检查（`auction/database-invariants.txt`）                                    |
| 迁移           | `pnpm db:migrate`                        | `0020` 拍卖列表与 `auction` 容器约束已应用                                                                              |
| 内容           | 运营 API 发布并激活                      | `2026.11.29.3`（checksum `951ea04a…`，新增 `rules.auction`，0 issue）；Game Server 确认刷新                             |
| 8584 实测      | 真实 Chromium                            | 出生点打开拍卖师、上架 3 瓶金创药（售价 10、手续费 1、金币 50→49）、我的在售 3 天、下架回包（`auction/dev-8584-*.png`） |
| E2E 证据       | 双 Browser Context                       | 上架→购买→买家 50→30、卖家 49→68、背包 3+3=6（`auction/e2e-auction-*.png`）                                             |

未执行：拍卖费率/在售上限的真人校准、到期取回的真人试玩、远端 CI；
无协议版本变更。

## 10. 最近一次 Git 提交

- 阶段 0 主提交：`69df6c387eff5ae143f84f79e6c7a4cf96e57721`
- 阶段 1 主提交：`e6574057308dd6bfe5c9f99d4b06d24a5ee00236`
- 阶段 1 修复提交：`954155f`、`5f2dbbf`、`f4b74ff`
- 阶段 2 主提交：`df45db7feb83f973129626c51c013d9fecc98d69`
- 阶段 3 主提交：`80cb003aa2cdd3767c5ec62a9914c52cd26f6cca`
- 阶段 4 主提交：`cb3617bc5a1396df89661f206a0b9e0562fbe23e`
- 阶段 5 主提交：`c5cc9e001772b2fa808f16f2a130ea46c5d441cc`
- 阶段 6 主提交：`029d2da`
- 阶段 7 主提交：`23ee461c0d196217cf2b192e3893fb59db8a6bea`
  主题：`feat(phase-7): deliver admin console, outbox operations and content releases`
- 阶段 8 主提交：`d079b9644e4d9aff7a88358fadc7d002698e2c4f`
  主题：`feat(phase-8): deliver production deployment, observability and recovery`
- 阶段 9 主提交：`8e3e534`
  主题：`feat(phase-9): isolate test databases and complete websocket metrics`
- Alpha 0.1 主提交：`fc9ad63`
  主题：`feat(alpha-01): close the eight P1 debts and add server-authoritative auto attack`
- Alpha 0.2 切片 1 主提交：`9e0ad74`
  主题：`feat(alpha-02): add the town merchant and close the gold loop`
- Alpha 0.2 S1 审查修复：`db57b94`
  主题：`fix(alpha-02): close the town merchant review findings`
- Alpha 0.2 S2 法力回复：`f767fb3`
  主题：`feat(alpha-02): add server-authoritative mana regeneration`
- 治理与交接文档：`83f750e`
  主题：`docs: establish the project evolution and handover system`
- 点击杂货商/内容发布修复：`5852975`
  主题：`fix(alpha-02): open the merchant from the world NPC`
- Alpha 0.2 S2 技能/DoT/护盾：`32d9e13`
  主题：`feat(alpha-02): add class skills with damage over time and shields`
- Alpha 0.2 S2 三职业外观与动作：`99b8fd0`
  主题：`feat(alpha-02): give each class its own sprite sheet and animations`
- 修复 PvP 复活后旁观者显示倒地：`0f33401`
  主题：`fix(alpha-02): keep revived players upright for onlookers`
- Alpha 0.2 S3 怪物威胁与扑击预警：`3410881`
  主题：`feat(alpha-02): add monster variety and a telegraphed elite pounce`
- 修复战斗 HUD 遮挡画面：`6f2924b`
  主题：`fix(alpha-02): move the combat HUD out of the play area`
- Alpha 0.2 S3 死亡代价与复活点内容化：`1ee35ef`
  主题：`feat(alpha-02): charge a content-driven death cost and compile respawn points`
- Alpha 0.2 S3 文档记录：`ea34d90`
  主题：`docs(alpha-02): record the death cost commit hash`
- Alpha 0.2 S4-A 装备与背包：`716e2cc`
  主题：`feat(alpha-02): add equipment tiers, rare quality and bag comparison`
- Alpha 0.2 S4-A 属性行修复：`aa1c8e4`
  主题：`fix(alpha-02): show every equipment bonus in the bag, slots and shop`
- Alpha 0.2 S4-B 废墟区域与 8–10 级成长线：`1c2fc83`
  主题：`feat(alpha-02): add the ruins region and level 8-10 progression`
- Alpha 0.2 S4-C 物品图标与品质呈现：`8bf1d21`
  主题：`feat(alpha-02): give every item an icon and unify rarity display`
- Alpha 0.2 S4-D HUD 信息层级重排：`c8ea7b7`
  主题：`feat(alpha-02): rework the in-world HUD around the play area`
- Alpha 0.2 S4-E 世界场景信息可读性：`7937f3c`
  主题：`feat(alpha-02): make world drops and name plates readable`
- Alpha 0.2 S4-F 50 人 tick 剖析与 AOI 批处理：`dcad681`
  主题：`fix(alpha-02): batch AOI refreshes to cut the 50-player tick tail`
- 压测证据连接串脱敏：`a03a5ee`
  主题：`fix(alpha-02): redact the database URL from load evidence`
- Alpha 0.2 S4-G 主城守卫任务链：`0cad7ee`
  主题：`feat(alpha-02): add the town guard quest chain`
- 任务链交付/升级后刷新：`ca5abd1`
  主题：`fix(alpha-02): refresh the quest chain after a claim or level-up`
- Alpha 0.3 S1 组队与共享击杀经验：`6c1c1c0`
  主题：`feat(alpha-03): add parties and shared kill experience`
- Alpha 0.3 S1 补充：队伍共享掉落归属：`ee2bac0`
  主题：`feat(alpha-03): share kill loot with party members`
- Alpha 0.3 S1 补充：过图保留队伍：`76768f4`
  主题：`feat(alpha-03): keep parties across map transfers`
- Alpha 0.3 S2 世界首领：`cb1d3ae`
  主题：`feat(alpha-03): add the ruins world boss with an enrage phase`
- Alpha 0.3 S2 首领名字标签：`b4c45ed`
  主题：`fix(alpha-03): scale the boss nameplate and keep its label visible`
- 移动手感修复：`b4dde05`
  主题：`fix(alpha-03): keep movement continuous across repaths`
- Alpha 0.3 S3-A 每日任务：`8cfc209`
  主题：`feat(alpha-03): add daily quests with content-driven resets`
- Alpha 0.3 S3-B 一键任务导航：`a5843b8`
  主题：`feat(alpha-03): guide quests with server-owned navigation`
- Alpha 0.3 S3-B 补充：全图任务入口：`5dc6e96`
  主题：`feat(alpha-03): open quests from every map`
- Alpha 0.3 S3-C 十步主线与废墟斥候：`9f68bcc`
  主题：`feat(alpha-03): extend the main quest chain into the ruins`
- 压测脚本 teardown 有界：`697edec`
  主题：`fix(alpha-03): bound the load scenario teardown`
- Alpha 0.3 S4-D 到达目标世界标记：`4d7db09`
  主题：`feat(alpha-03): mark arrival quest targets in the world`
- Alpha 0.3 S4-E 队伍在场感与最近同玩：`0c834ab`
  主题：`feat(alpha-03): show party presence and recent teammates`
- Alpha 0.3 S5-A 行会最小闭环：`0dfebf4`
  主题：`feat(alpha-03): add persistent guilds with invites and guild chat`
- Alpha 0.3 S5-B 行会目录与申请：`8100200`
  主题：`feat(alpha-03): add a guild directory and join applications`
- 压测脚本传送与退出修复：`5b765d2`
  主题：`fix(game-server): keep load bots off the portal and exit cleanly`
- Alpha 0.3 S5-C 面对面交易：`4f50f2b`
  主题：`feat(alpha-03): add face-to-face player trading`
- Alpha 0.3 S6-A 三人副本：`c2f68f3`
  主题：`feat(alpha-03): add instanced three-player dungeons`
- Alpha 0.3 S6-B 副本日常化：`7859093`
  主题：`feat(alpha-03): add dungeon daily entries and clear rewards`
- Alpha 0.3 S7-A 区服排行榜：`88fa20f`
  主题：`feat(alpha-03): add realm rankings for level, wealth and guilds`
- Alpha 0.3 S7-B 经济与容量门禁：`39cb4e3`
  主题：`test(alpha-03): gate the economy with 1,000 real trade settlements`
- Alpha 0.3 S8-A 装备强化：`99746a4`
  主题：`feat(alpha-03): add deterministic gear enhancement`
- Alpha 0.3 S10-A PvP 战绩与竞技榜：`aea568f`
  主题：`feat(alpha-03): record pvp kills and add kill and boss boards`
- Alpha 0.3 S10-A 测试稳定性：`6223273`
  主题：`test(alpha-03): stabilize world join waits in combat and animation specs`
- Alpha 0.3 S10-B 荣誉商店与防刷：`409b2ca`
  主题：`feat(alpha-03): sell honour rewards and curb repeat kills`
- Alpha 0.3 S11-A 队伍助攻任务：`d5ff36e`
  主题：`feat(alpha-03): credit party assists with kill quest progress`
- Alpha 0.3 S12-A 主城拍卖行：`36b3e5d`
  主题：`feat(alpha-03): open a town auction house with escrowed listings`

## 11. 当前环境事实

- 本容器实际 Node.js 为 v24.22.2（项目声明 `>=26 <27`，26.13.1 安装不完整）；
  pnpm 11.7.0。门禁在本容器以 Node 24 执行。
- Docker 24.0.5，Docker Compose v5.7.0；PostgreSQL 18.3。
- SSH 容器端口映射：宿主机 `8580-8589` → 容器 `80-89`；项目使用 84–87。
- 开发栈当前运行：game-web 84（8584）、admin-web 85（8585）、control-api 86
  （8586）、game-server 87（8587），已于 2026-11-29 13:19 重启到 S12-A 代码
  （日志 `/tmp/web-legend-dev.log`）。4 个服务可达，Game Server 内容
  `2026.11.29.3`；启动清理会移除过期地面掉落。
- PostgreSQL 从 SSH 容器通过网关 `192.51.0.1:5432` 访问。
- Git 远端 `origin` 为 `git@github.com:bitallin/web-mir.git`；HTTPS 凭据不可用，
  推送走 SSH（密钥认证为 `bitallin`）。`main` 已于 2026-11-26 首次推送。
- Playwright 使用预装 Chromium；默认 2 workers，软件渲染约 22–27 FPS。完整
  E2E 会覆盖 `docs/phase-reports/` 下的历史截图，提交前只应暂存本切片文件。
- 交易经济门禁：`pnpm stress:trade` 在一次性 `wl_test_*` 数据库运行真实
  `settleTrade`，默认 1,000 笔；`TRADE_STRESS_TRADES`/`PAIRS`/
  `DUPLICATES_EVERY`/`FAILURES_EVERY`/`OUTPUT`/`KEEP_DB` 可调。CI `verify`
  job 已执行该命令。
- 开发库现有约 4,970 个角色（含历次压测与 8584 验证角色）与大量历史测试
  数据；S11-A 压测后资产不变量为 9/9 为 0。历史数据尚未清理。
- 开发管理员：`admin` / `web-legend-admin`（除非 `ADMIN_SEED_PASSWORD` 覆盖）。
- 激活内容为 `2026.11.29.3`（`rules.auction`），checksum `951ea04a…`；历史
  版本 `2026.11.29.2`（荣誉商店物品与 PvP 递减规则）、`2026.11.29.1`（PvP 荣誉规则）、
  `2026.11.28.5`（自动喝药）、`2026.11.28.4`（自动战斗阈值）、
  `2026.11.28.3`（装备强化、强化石掉落与任务奖励）、`2026.11.28.2`（副本日常规则）、`2026.11.28.1`
  （三人副本）、`2026.11.27.7`（到达任务）、`2026.11.27.6`（掉落规则）、
  `2026.11.27.5`、`2026.11.27.4`（十步主线）等保留在 Release 历史中。
- 数据库迁移已到 `0020`（`0014` 副本次数、`0015` 排行榜索引、`0016` 装备
  强化等级、`0017` PvP/首领计数与索引、`0018` PvP 击杀事件、`0019` 荣誉
  流水回填、`0020` 拍卖列表与 `auction` 物品容器约束）。
- 资源 manifest 版本为 `alpha0.2.2`（三职业贴图 + 动画片段 + 53 个物品图标
  模板与回退表）；编译地图内嵌该版本并已重算 checksum。资源文件由
  `pnpm assets:generate` 生成（角色 + 物品图标）。
- 编译地图为 4 张：`starter_town`、`starter_wilds`、`ruined_fields` 与副本
  `ashen_altar`；`MAP_MANIFESTS` 由 `packages/contracts/src/maps.ts` 静态导入，
  新增地图必须同步该文件、asset manifest 与地图测试。副本不创建固定世界
  Room，也不参与任务寻路/传送门图；入口规则由编译地图声明。`ruined_fields`
  的入口 `(7,20)` 有「废墟斥候」`ruins_scout`（`role: scout`）；主城 `(23,8)`
  的「试炼使者」`trial_envoy`（`role: dungeon`）开启 `ashen_altar`；主城
  `(8,12)` 的「荣誉使者」`honor_keeper`（`role: honor`）出售荣誉物品；
  主城 `(17,7)` 的「拍卖师」`town_auctioneer`（`role: auctioneer`）开启拍卖行。

## 12. 下一步

1. 在 `http://<LAN-IP>:8584/` 用双浏览器试玩世界频道：一人留主城、一人去
   野外/废墟，互相在「世界」频道喊话，观察 10 秒冷却、频道噪声与队伍/首领
   信息的传播效果；记录是否需要等级门槛、频道开关或内容化冷却
   （TD-CLI-31、TD-SRV-23）。
2. 用双浏览器试玩拍卖行：一名玩家上架整堆物品，另一名玩家在「购买」页买入，
   观察手续费、5% 成交税、卖家 HUD 入账与售出提示；再试下架与到期取回。
   记录费率、8 件在售上限与 72 小时期限的手感，再决定搜索/分类、到期邮件
   归还或竞拍（ADR-061、TD-CLI-29、TD-ECO-17/18）。
3. 用双浏览器试玩组队任务：一起接取日常/主线，分开与同行清怪，观察 12 格
   助攻范围、任务完成速度与“回城交付”的节奏；记录是否需要扩大/缩小范围或
   让收集任务共享（ADR-060）。
4. 双浏览器试玩荣誉循环：野外击杀→观察荣誉提示与击杀榜→回城找「荣誉使者」
   兑换药水/装备，再重复击杀观察递减提示；记录荣誉值、等级差、5 件商品价格
   与 30 分钟窗口的手感（TD-ECO-14/15）。
5. 在 8584 试玩强化：新角色完成初始任务或击杀石甲守卫获得强化石，在背包/
   装备槽强化武器到 +1，观察攻击变化、金币与材料扣除，退出重进确认等级
   保留；记录产出速度与第一件 +5 的时间（TD-ECO-10）。
6. 完成 Alpha 0.3 的 5 人试玩与 30 天留存观察（需真人数据），再根据反馈决定
   下一切片：强化经济校准/铁匠体验、副本门票/每周上限、行会公告/职位/经济、
   拍卖行深化或排行榜深化（首杀/赛季）；多进程与实例注册按 TD-SRV-20 的
   真实需求再评估。
7. 正式 tileset/角色/怪物与图标美术（TD-CLI-13）；丢弃物品；评估扩展装备槽
   （TD-DATA-05）。
8. tick p95 保持 3–7ms（本切片 3.56ms）；后续版本继续用 `pnpm load:regression`
   观察趋势，并扩展 `pnpm stress:trade` 到新的资产路径。剩余可选项是 tick 内
   战斗事件序列化（约 28%）与资产队列 p95 约 45–60ms，按团战/经济需求再评估
   TD-SRV-03/SRV-10。
9. 确认远端 CI 的 verify（含新增交易门禁）与 e2e job 结果（代码已推送至
   GitHub）。
10. 保持全量测试与隔离 E2E 为回归门禁；软件渲染环境默认 2 个 Playwright
    worker；多玩家 E2E 必须用 `?fresh=1` + `?join=<roomId>` 进入同一 Room
    （EL-030）；共享世界刷点的用例优先用 `?freshTransfer=1` 隔离。
11. 多 Realm、动态实例、独立 Outbox worker、审计归档与经验流水（TD-DATA-11）
    按 `docs/PROJECT_ROADMAP.md` 的触发条件推进，不提前引入分布式架构。
