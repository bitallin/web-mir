# 截图协议

## 视口

- 默认 1280×720；
- HUD/布局改动加 1600×1000；
- 窄屏抽查 800×720（不作为 MVP 门禁，除非切片要求）。

## 稳定状态

- 等待服务端事件/快照/`data-*`/`appearance()`，不等待固定时间；
- 动画：读 `history` 或 `frame`，不要抓中间帧；
- 相机：等 `selfUnitPosition` 与目标稳定；
- 资源：等 `connection-status=connected` 与首个快照。

## 命名与目录

```
docs/phase-reports/<phase>/<slice>/e2e-<slice>-<state>.png
docs/phase-reports/<phase>/<slice>/canvas-<state>.png
```

- 只写当前切片目录；
- 不覆盖历史切片；
- 整页与画布裁剪各一张；
- 不提交全量重跑产生的无关 PNG。

## 画布检查

- `.canvas-layer` 存在且尺寸 > 0；
- 画布非纯色/黑屏（可用像素采样或截图人工判断）；
- 控制台无资源 404/未捕获异常；
- 角色/怪物/掉落/特效能在预期位置看到；
- HUD 不遮挡玩家/目标/预警。

## 证据说明

在报告里写：视口、地图、角色/怪物 ID、操作步骤、截图文件、测试命令、结果。
