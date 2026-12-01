# 战士 v5 端到端切片（Alpha 0.6 · 2026-12-01）

> 目标：把「Demo 级红色团块」提升为在 80×96 下可读的正式 2D 精灵，并让质量
> 可以被门禁验证，而不是靠肉眼。
> 关联：ADR-071/072/073、`ART_DIRECTION.md` §0.1、`ART_ASSET_SPEC.md` §7。

## 1. 审查发现（为什么必须重做母版）

`pnpm art:qa --actor hero_warrior_v4` 对 v4 报出 **32 项失败**，与人工测量一致：

| 问题 | 证据 |
| --- | --- |
| idle 只有 2 个不同姿势 | 4 帧中第 0/2 帧同相（姿势与位移完全相同，仅采样噪声），块级运动 = 1 |
| walk 只有 3/6 个不同姿势 | 单一 `sin` 采样出 `0,.87,.87,0,-.87,-.87` |
| run 在 s 方向几乎不动 | 相邻帧差 2 px |
| 明度塌陷 | 合成帧亮度 p50 = 49（目标 70–140） |
| 脚底跨方向漂移 1px | 单一全局位移，斜向/侧向最低行 = 94 而非 95 |
| 单色红团 | 胸甲/肩甲/臂甲/腿甲/头盔同属 crimson，钢/金/皮革没有明度角色 |

1× contact sheet（真实游戏尺寸）把这些问题一次暴露：
[v4-contact-sheet-1x.png](v4-contact-sheet-1x.png)。

## 2. 变更

### 2.1 母版（`scripts/art/blender/studio/`）

| 项 | v4 | v5 |
| --- | --- | --- |
| 肩甲/臂甲/胫甲/铁靴 | 绯红一套 | **钢**（冷灰高光）+ 深钢 |
| 裙甲/护腰 | 绯红 | 钢 + 绯红交替，形成明度断点 |
| 主体 | 绯红胸甲/披风 | 保留，明度略提 |
| 焦点 | 细金边（降采样后消失） | 加粗到源图 ≥2px；新增胸口金色纹章 |
| 头 + 盔 | 占剪影偏大 | 骨骼缩放 0.90/0.92/0.90（所有头部件同步） |
| 角/盾/剑 | 小 | 角加粗外扩、盾加高 10%、剑刃加宽加长 |
| 铁靴 | 棕色布靴 | 钢制 sabaton + 深钢 toe |
| idle | 4 帧同相 | `sin` + 1/4 相位伴随量，四帧各不相同且振幅 ≥2px |
| walk/run | 单一正弦 | **手写 6 个关键姿势**（contact/down/pass 镜像） |
| attack | 第 18 帧胸扭 22° 遮脸 | 蓄力改为过顶下劈，挥砍保持在矢状面 |
| 光照 | 世界近黑，金属只反射环境 → 发黑 | 世界色 0.16/0.18/0.22 强度 0.9 + 正面补光；80×96 合成中值 49→90 |

### 2.2 构建（`content/assets/buildCharacter.ts`）

- `--actor v4|v5` 参数化：新母版不再复制 480 行构建脚本；
- **逐帧脚底锚点**：每帧以 body + 两套护甲的最低像素为准，六层共用同一位移；v4 只按 idle 锚定，导致 42% 的 walk/run 帧脚趾被裁 2–3px；
- v5 分带 6→5 级、饱和度 1.28→1.10，保留钢/金的高光；
- `build-report.json` 新增 `anchor.perDirection` 与 `clipped` 计数（低姿态
  越界不再静默裁掉）。

### 2.3 质量工具（新增）

| 命令 | 作用 |
| --- | --- |
| `pnpm art:qa` | 比例/明度/色相簇/相邻帧差/唯一帧/锚点，失败非零退出 |
| `pnpm art:sheet` | 草地背景 contact sheet，1×/2×/3×，评审用 |

### 2.4 集成

- manifest `alpha0.13.0`；`classSheets.warrior = hero_warrior_v5`；
  `appearance.sets` / `weapons` 指向 v5 图集（内容语义 id 不变，无需改
  Release schema）；
- v4 源与图集保留，可回滚或对比；
- 相关断言更新：`mapRuntime.test.ts`、`classes.spec.ts`、
  `combatSample.spec.ts`。

## 3. 结果

### 3.1 门禁对比（s 方向；完整表见 `qa.json` / `qa-v4.json`）

| 指标 | v4 | v5 | 阈值 |
| --- | --- | --- | --- |
| 剪影高度 | 79% | 79% | 78–92% |
| 剪影宽度 | 61% | 63% | 35–82% |
| 亮度 p5/p50/p95 | 12/49/113 | **18/73/178** | p50 70–140 |
| 色相簇 | 3 | **5** | ≥3 |
| idle 最小块级运动 | **1** | **6** | ≥3 |
| walk 最小块级运动 | **0** | **84** | ≥12 |
| run 最小块级运动 | **0** | **63** | ≥12 |
| attack 最小块级运动 | 32 | 34 | ≥10 |
| walk 唯一帧 | **3/6** | **6/6** | ≥5 |

- `pnpm art:qa`：v5 **PASS**；v4 **32 项失败**（基线保留）。
- 3× contact sheet：[contact-sheet-3x.png](contact-sheet-3x.png)；
  1×（真实游戏尺寸）：[contact-sheet-1x.png](contact-sheet-1x.png)；
  v4 对照：[v4-contact-sheet-1x.png](v4-contact-sheet-1x.png)。

### 3.2 真实浏览器（1280×720）

| 证据 | 说明 |
| --- | --- |
| [ingame-warrior-1280.png](ingame-warrior-1280.png) | 主城待机，钢肩/红甲/金纹章/盾/角在游戏尺寸可读 |
| [ingame-warrior-attack-1280.png](ingame-warrior-attack-1280.png) | 普攻挥砍 |
| [ingame-equipment-azure-1280.png](ingame-equipment-azure-1280.png) | 装备布甲后切到 azure 六图层 |

### 3.3 测试

| 命令 | 结果 |
| --- | --- |
| `pnpm lint` / `pnpm typecheck` / `pnpm build` | 通过 |
| `pnpm test` | **880/880** |
| `pnpm exec playwright test classes equipment combatSample` | **11/11** |
| `pnpm art:qa` | PASS |

### 3.4 仍不够好的地方（如实记录）

- 四肢仍是圆润圆柱，铁靴高光偏白；在 3× 下能看出「程序化体块」，
  未到手绘品质（TD-CLI-64）；
- 头 + 盔仍偏大，面部是暗腔 + 发光眼缝，缺少概念图里的面部结构；
- 角色在 1280×720 下约 60px 高，读得清但偏小；是否提高相机缩放是产品
  决策，本轮未改；
- 头盔/盾牌仍随套装，未拆独立槽（ADR-072 §2.4）。

## 4. 复现

```bash
# 全量渲染（8 方向 × 36 帧 × 11 分件；实测 3168 帧 / 968 秒）
BLENDER_GPU_INDEX=3 /opt/blender/blender -b -P scripts/art/blender/render_warrior.py -- \
  --all --samples 8 --out content/assets/source/hero_warrior_v5
# 构建 + 门禁 + 评审图
pnpm assets:build:hero
pnpm art:qa -- --json docs/phase-reports/alpha-06/warrior-v5/qa.json
pnpm art:sheet -- --scale 1
pnpm art:sheet -- --scale 3
pnpm maps:compile
```

## 5. 限制

- 仍是程序化几何，近距离细节不如手绘；本切片证明的是「小尺寸可读与材质
  分区」，不是最终品质上限；
- AI 参考图重绘只作设计目标（ADR-073），未进入正式帧；
- 头盔/盾牌仍随护甲套装，未拆独立槽（ADR-072 §2.4）；
- 法师/道士/怪物仍是旧母版，需按同一门禁逐个升级。
