# 第三方 Skills 来源与边界

> 安装日期：2026-12-01
> 方式：仓库外只读克隆 → 源码审计 → 只复制选中的 `skills/<name>/` 目录。
> 未安装整仓、未添加 hooks/commands/MCP、未执行任何第三方脚本。

## 已安装

| 来源仓库                                                                                                      | 提交      | 许可证     | 目录                                                                                                                                                                                                                                                               |
| ------------------------------------------------------------------------------------------------------------- | --------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [0xheycat/isometric-game-skills](https://github.com/0xheycat/isometric-game-skills)                           | `df3d9a9` | MIT        | `using-isometric-skills`、`isometric-art-direction`、`isometric-character-sprites`、`isometric-object-sprites`、`isometric-building-sprites`、`animated-sprite-generation`、`transparent-cutout-cleanup`、`spritesheet-atlas-packing`、`asset-pipeline-automation` |
| [gamedev-skills/awesome-gamedev-agent-skills](https://github.com/gamedev-skills/awesome-gamedev-agent-skills) | `93d39af` | Apache-2.0 | `create-game-assets`、`phaser-core`                                                                                                                                                                                                                                |
| [claude-dev-suite/claude-dev-suite](https://github.com/claude-dev-suite/claude-dev-suite)                     | `7b8512a` | MIT        | `pixel-art-fundamentals`、`animation-frames`、`character-design`、`tile-design`、`palettes`                                                                                                                                                                        |
| [Gamezxz/pixel-art-studio](https://github.com/Gamezxz/pixel-art-studio)                                       | `f8c2466` | MIT        | `pixel-art-studio`                                                                                                                                                                                                                                                 |

每个目录内保留对应许可证：`LICENSE.isometric-game-skills`、
`LICENSE.claude-dev-suite`、`LICENSE`（Apache-2.0）与 `NOTICE`、`LICENSE`
（pixel-art-studio）。

## 边界

1. `AGENTS.md`、`docs/ART_ASSET_SPEC.md`、`docs/ART_DIRECTION.md`、`STYLE.md`
   与 `wl-*` 项目技能优先。第三方文本是参考流程，不是项目契约；冲突时以项目
   文档为准，并把差异记录在这里，不改第三方文件。
2. 第三方 Skills 不进 CI、不获得权限。脚本不会被自动执行；`create-game-assets`
   的 `scripts/*.py` 与 `pixel-art-studio/scripts/*.py` 需要 Python/Pillow，
   仅在明确任务中手动运行。
3. 不默认联网或调用付费 API。`create-game-assets` 的图像生成交接只借约束与
   验收门禁；正式帧仍走 Blender 母版 → 确定性构建。
4. `pixel-art-studio` 的 `pixelpipe` 只作为 `art:qa` 的算法参考或一次性清理
   工具，不替代 `content/assets/generate*.ts` 的确定性构建，不手改
   `content/assets/generated/`。
5. 本目录内容属于第三方指令文本，审计范围仅限选中目录；升级前重新执行同样的
   隔离审计与许可证核对。

## 更新方式

```bash
git clone --depth 1 https://github.com/<owner>/<repo>.git /tmp/wl-skills-audit/<repo>
git -C /tmp/wl-skills-audit/<repo> rev-parse --short HEAD
# 对比选中的 skills/<name>/ 后，再用 cp -a 覆盖对应目录并更新本文件的提交号
```
