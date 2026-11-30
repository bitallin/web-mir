# 画布与世界断言清单

## 角色

- `textureKey` 是职业/回退贴图；
- `clip` 在事件后切换（idle/walk/attack/cast/hurt/death）；
- `facing` 0–7；`row` 与 manifest 方向顺序一致；
- `frame` 行号 = `row`，帧索引在 manifest 范围内；
- 斜向移动时 `facing` 4–7，而不是 `% 4` 回退；
- 死亡后 `alive` 快照驱动 death，不依赖私有 respawn 事件。

## 怪物/掉落

- 怪物在世界坐标可见，血条/名字/威胁可读；
- 掉落图标帧与 manifest 一致；
- 归属/争夺倒计时可读（若切片涉及）；
- 拾取后地面掉落消失/背包提示出现。

## 特效/相机

- 命中闪光/伤害数字/音效/受击片段同步；
- 预警不被粒子/震动遮挡；
- 相机 shake/fade 不影响 HUD 与目标可读；
- 相机 bounds 不越界。

## HUD/UI

- 不遮挡玩家/画面中心；
- 文字不溢出、对比度可读；
- 图标/品质/技能坞状态正确；
- 拍卖/表单：页签、提示、金币刷新等 DOM 行为（UI-only 案例）。

## 反例

- 只断言 `getByTestId('connection-status')`；
- 只断言 DOM 文本出现；
- 用固定 sleep 等动画；
- 断言中间帧/瞬时透明度；
- 用旧截图当证据。
