# 来源记录（Provenance）

每批正式资源记录以下字段；可写 `content/assets/PROVENANCE.md` 或按资产分文件。

| 字段          | 说明                              |
| ------------- | --------------------------------- |
| assetId       | manifest id / 文件名              |
| stage         | generation / build / manual       |
| source        | 工具、模型、素材 URL、作者        |
| provider      | OpenAI/Gemini/xAI/... 或人工/内部 |
| model         | 精确模型版本                      |
| prompt        | 使用的提示词（可摘要 + 文件路径） |
| seed/params   | 可复现参数                        |
| cost          | 估算/实际成本                     |
| date          | 日期                              |
| license       | 许可证/条款；无法确认则标记       |
| modifications | 裁剪/调色/重绘                    |
| approvedBy    | 母版/最终批准人                   |
| evidence      | 截图/评审记录路径                 |

## 规则

- 原始生成物与构建产物分开存放；
- 无来源/无批准的资产不得进 `content/`；
- 生成式素材的授权与代码许可证独立；
- 保留 provider 条款链接与日期；
- 删除/替换资产时保留历史记录，不覆盖。
