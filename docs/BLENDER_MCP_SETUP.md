# Blender MCP 接入（本机环境）

> 更新：2026-11-30。范围：让 Claude Code 通过 MCP 操作本机 Blender 建模、
> 改场景与导出资源。第三方项目：[ahujasid/mcp-for-blender](https://github.com/ahujasid/mcp-for-blender)
> （GPL-3.0，非 Blender 官方）。

## 结论

本机可用。`scripts/blender-mcp/start-blender.sh` 启动 Blender 4.5.17 LTS 后，
MCP 服务器 `blender` 已按 local scope 注册到本项目；实测 `get_scene_info` 与
`execute_blender_code` 返回真实场景数据（`PROBE 4.5.17 LTS`），共 12 个工具。

## 安装了什么

| 组件 | 位置 | 说明 |
| --- | --- | --- |
| Blender 4.5.17 LTS | `/opt/blender-4.5.17`（`/opt/blender`、`/usr/local/bin/blender`） | 官方 tarball，SHA-256 校验通过 |
| uv 0.13.10 | `/usr/local/bin/uv`、`uvx` | 官方安装脚本，`UV_UNMANAGED_INSTALL` 安装 |
| `mcp-for-blender` 2.4.0 | uvx 缓存（按需拉取） | PyPI 包，MCP 服务器本体 |
| 插件 `blender_mcp.py` | `~/.config/blender/4.5/scripts/addons/` | 已在偏好设置启用，随 Blender 启动自启，监听 `127.0.0.1:9876` |
| Mesa 26.3.1（lavapipe/llvmpipe） | `/opt/mesa-gl`（conda 环境） | 仅 Blender 进程通过 `LD_LIBRARY_PATH` 使用，不改系统库 |
| Xvfb | 系统包 | 虚拟显示 `:97` |

## 为什么需要 Xvfb + Vulkan

1. 插件拒绝 `blender -b` 后台模式：命令靠 UI 定时器在 Blender 主线程执行，
   后台模式下定时器不运行，插件会直接拒绝启动服务。
2. 本机没有显示器，也没有 GPU 直连的 X server（容器内无 NVIDIA Xorg 模块）。
3. 系统 Mesa 21 的 llvmpipe 每阶段只有 8 个 SSBO 块，低于 Blender 4.5 的要求，
   启动即弹 “graphics card or driver is not supported” 并退出。
4. 所以走 Xvfb + `--gpu-backend vulkan` + Mesa 26 lavapipe；上述约束已封装进
   启动脚本，不要手工拼参数。

## 使用

启动 Blender（后台）：

```bash
scripts/blender-mcp/start-blender.sh > /tmp/blender-mcp.log 2>&1 &
```

等 `127.0.0.1:9876` 可连接即就绪（软件渲染首次启动约 10–20 秒）。同一时间只能
有一个实例占用该端口。停止：

```bash
scripts/blender-mcp/stop-blender.sh
```

建议在终端面板里直接运行这个脚本（或用 `setsid nohup ... &` 脱离当前 shell），
不要挂在会被会话清理的后台任务下。本机可能同时有别的会话跑
`blender -b -P scripts/art/...` 离线渲染；停止脚本只匹配带
`--gpu-backend vulkan` 的 MCP 实例，不会误杀这些离线渲染。

MCP 通过仓库根目录的 `.mcp.json` 以 **project scope** 接入，命令指向
`scripts/blender-mcp/mcp-server.sh`。包装脚本在本机优先用 Blender 自带的
Python 与国内 pypi 镜像（本机无 Python ≥3.10、GitHub Python 构建下载不通），
其他机器上自动退回普通的 `uvx mcp-for-blender`：

```json
{
  "mcpServers": {
    "blender": {
      "type": "stdio",
      "command": "./scripts/blender-mcp/mcp-server.sh",
      "args": []
    }
  }
}
```

项目 scope 的服务器首次使用需要一次批准（应用内提示，或把 `blender` 写进
`~/.claude.json` 该项目条目的 `enabledMcpjsonServers`）。当前已加入本项目允许
列表；注意允许是按服务器名记录的，之后 `.mcp.json` 内容改动仍会直接生效，
改动这个文件时要像对待可执行代码一样审查。

验证：

```bash
claude mcp list          # blender: ./scripts/blender-mcp/mcp-server.sh - ✔ Connected
```

MCP 工具要在会话启动时加载，新注册的服务器需要重启会话/应用后才出现。

## 工具与安全

- 12 个工具：`get_scene_info`、`execute_blender_code`、`look`、`generate_3d`、
  `generate_image`、`generate_video`、`search_assets`、`import_asset` 等。
- `execute_blender_code` 在 Blender 进程内执行任意 Python，这是该工具的产品
  功能；第三方素材描述会进入模型上下文，可能带来提示注入。设置
  `BLENDER_MCP_SAFE_MODE=1` 可启用 MCP 路径的 AST 白名单（eval/os/socket/
  subprocess 等被拒）。
- 遥测默认关闭，需在 Blender 插件偏好设置里显式同意才收集。
- 插件与 MCP 服务器是 GPL-3.0 第三方组件，不进入本仓库代码，也不作为运行时
  依赖；仅本地开发工具。

## 已知限制

- 纯软件渲染：视口操作与 EEVEE 都慢，批量出图优先用 Cycles CPU，或显式选择
  空闲 GPU（本机 2/3 号卡空闲，0/1/4–7 被其他任务占用）。
- 容器里看不到 Blender 窗口；需要确认界面时用 `xwd`/截图，而不是要求打开 GUI。
- 端口 9876 单实例；多开需在场景里改 `blendermcp_port`。
- 曾安装 Blender 3.6.23 作为软件渲染回退（llvmpipe 可用），4.5 跑通后已删除。
