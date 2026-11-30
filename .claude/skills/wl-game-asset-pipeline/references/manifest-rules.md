# 资源 manifest 规则

## 角色

```json
{
  "id": "warrior",
  "image": "class_warrior.png",
  "frameWidth": 32,
  "frameHeight": 48,
  "directions": ["n", "e", "s", "w", "ne", "se", "sw", "nw"],
  "frames": 10,
  "kind": "procedural-placeholder",
  "animations": {
    "idle": { "frames": [0], "frameMs": 400, "loop": true },
    "walk": { "frames": [1, 2], "frameMs": 150, "loop": true },
    "attack": { "frames": [3, 4], "frameMs": 120, "loop": false },
    "cast": { "frames": [5, 6], "frameMs": 150, "loop": false },
    "hurt": { "frames": [7], "frameMs": 200, "loop": false },
    "death": { "frames": [8, 9], "frameMs": 240, "loop": false }
  }
}
```

- `directions` 必须恰好是 `CHARACTER_DIRECTIONS` 的 8 项，顺序即图集行序；
- `frames` 是列数；帧索引不得越界、同一片段不得重复帧；
- 图集尺寸 = `frameWidth × frames` × `frameHeight × 8`；
- 换正式资产时保持 8 行顺序，客户端无需改代码。

## 资源版本

- 任何 manifest 变更升 `version`（例如 `alpha0.3.0`）；
- 编译地图内嵌 `assetManifestVersion` 与 checksum，必须 `pnpm maps:compile`；
- 已发布 Release 的资产不可改，只能新版本。

## 占位与正式

- `kind: procedural-placeholder` 只用于灰盒/测试；
- 正式资产替换时改 `kind` 与来源记录；
- 不允许没有来源/批准的二进制文件进 `content/`。

## 物品图标

- 图集、帧映射、kind/通用回退由 `assetItemIconsSchema` 校验；
- 模板→类型→通用回退必须覆盖基线内容；
- 图标 32px 单元，边框/品质样式由客户端统一。

## 地图

- `content/maps/*.tmj` 是源；`compiled/*.json` 只由 `pnpm maps:compile` 生成；
- 不手改 compiled JSON；
- `pvpMode` 由地图源决定，客户端字段无效。
