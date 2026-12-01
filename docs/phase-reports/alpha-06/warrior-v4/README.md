# Warrior v4：分层母版、装备外观与运行时合成

> 日期：2026-12-01
> 关联：ADR-071、ADR-072、`docs/ART_PIPELINE.md`、`docs/ART_ASSET_SPEC.md`
> 状态：战士 v4 分层母版、外观投影与运行时合成已交付（提交 `6056d35`）；人类美术评审未完成。

## 1. 范围

- 战士 v4：36 帧动作表（idle/walk/run/attack/skill/hurt/death）、八方向；
- 11 个分件：body、cape×2、armor×2、helm×2、weapon×2、shield×2；
- 六图层运行时合成 + 服务端公开外观摘要（护甲套装 + 武器）；
- 真实浏览器验证：待机/行走/攻击/受击/死亡、换装；双人可见性由服务端投影测试覆盖。

## 2. 生成与构建

```bash
# 全量渲染（8 方向 × 36 帧 × 11 分件，Cycles CUDA）
/opt/blender/blender -b -P scripts/art/blender/render_warrior.py -- --all --samples 12

# 构建：4× 降采样、分带、墨线、图集、脚底锚点、manifest
pnpm assets:build:hero
pnpm maps:compile
```

- 源图：`content/assets/source/hero_warrior_v4/<layer>/<direction>_<frame>.png`
  （320×384）；
- 图集：`content/assets/generated/hero_warrior_v4_<layer>.png`（2880×768）；
- 合成回退：`hero_warrior_v4.png`（crimson + greatsword）、
  `hero_warrior_v4_azure.png`；
- 构建报告：`content/assets/generated/hero_warrior_v4_build-report.json`；
- manifest：`alpha0.12.0`，`classSheets.warrior = hero_warrior_v4`，
  新增 `appearance`。

## 3. 契约与运行时

- `CHARACTER_SHEET_MAX_FRAMES` 32 → 36；新增 `run`/`skill` 片段；
- `AssetManifest.appearance`：`layerOrder` / `sets` / `weapons`，引用校验；
- 内容：武器 `appearance`、护甲 `appearanceSet`、职业缺省外观；
- 服务端 `PlayerState.appearanceSet` / `weaponAppearance`，从已提交装备派生；
- 客户端 `PlayerVisual` 六图层子容器、按方向排序、帧同步、缺失回退；
- 角色面板未来复用同一解析函数（本轮仍为图标面板）。

## 4. 验证（待填）

| 项 | 结果 |
| --- | --- |
| 源图完整性（288/层） | 11 层 × 288 = 3168 帧，全部 320×384；构建 `empty=0` |
| 构建确定性 | `buildCharacterV4` 重复执行字节一致；图集 2880×768 |
| 图集尺寸/锚点 | 11 张 2880×768；脚底最低像素对齐画格底边；死亡帧逐帧对齐 |
| `pnpm lint/typecheck/test/build` | 全绿；单测 **880/880**，构建通过 |
| `equipment.spec`（自见） | 1/1 通过：布甲→warrior_azure，场景六图层切换 |
| 真实浏览器截图 | `equipment-1280.png`、`equipment-1600.png`、`warrior-idle-1280.png`、`warrior-attack-*.png` |
| 其他 E2E | `classes` 5/5、`combatSample` 5/5（含战士行走与普攻） |
| 双人换装可见性 E2E | 未自动化；服务端集成测试断言公开外观字段 |
| 人类美术评审 | 未完成 |

## 5. 已知限制

- 头盔/盾牌随护甲套装，不是独立装备槽（ADR-072 §2.4）；
- 六图层全量预加载约 11 张 2880×768 图集，纹理内存需低端实测
  （TD-CLI-43）；
- 法师/道士/怪物仍是 v2 母版；
- ComfyUI 模板库网络被重置，本轮未生成概念图；
- 双人换装的真实浏览器证据未跑通：B 进入荒野后被刷点干扰，先由服务端
  集成测试覆盖公开外观字段；
- 程序化几何仍是母版，不宣称商业成品。
