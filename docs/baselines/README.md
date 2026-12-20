# 弹体与场景回归检测基线手册

2026-12-20 在 `v1.4.0`（`e57531c` 之后）记录了 4 个角色的 31 组输入，保存在 [projectiles.json](./projectiles.json)。

> **注意**：基线包含已知异常，仅用于判断重构或改动是否引入了非预期行为变化，尚未经过游戏实机校准。**不要把重现既有缺陷当成修复成功。**  
> 当前待修复的 5 个具体现象已统一收拢至 [../BACKLOG.md](../BACKLOG.md)；`simulation.ts` 拆分后的 463 组验证记录归档于 [../VERIFICATION_LOG.md](../VERIFICATION_LOG.md)；模拟引擎模块分工见 [../DYNAMIC_PREVIEW_DESIGN.md](../DYNAMIC_PREVIEW_DESIGN.md)。

## 如何复测

在项目根目录、安装好依赖后执行。脚本直接读取本地创意工坊目录，不启动界面，不修改角色文件：

```powershell
npm.cmd run check:projectiles
```

默认读取 `D:/SteamLibrary/steamapps/workshop/content/383980`。也可通过环境变量 `ROA_WORKSHOP_DIR` 或命令行参数 `-- --dir "另一处的383980目录"` 指定目录。目录下需包含以下 4 个工坊 ID（且查看器本地资源齐全）：

- `3232004081`（Roland）
- `2811386719`（Wally）
- `2940069199`（Hoshimachi Suisei）
- `2802424939`（Sakuya Izayoi）

脚本使用 Vite 在 Node 内加载实际解析器、模拟器和舞台碰撞查询（以支持图片模块），每个场景独立模拟两次以验证确定性。

| 退出码 | 含义 |
|---|---|
| `0` | 本地素材指纹、场景清单和采样结果均与基线一致 |
| `1` | 场景缺失、新增或记录值变化；查看输出的场景名、字段路径与新旧值 |
| `2` | 输入文件变化、角色或招式缺失、执行异常或重复运行不一致；先排查输入与环境 |

## 更新候选基线

默认检查为只读模式。完成正式修复后，可先采集候选文件并复测（不会覆盖已有基线），人工审核差异后再更新 `projectiles.json`：

```powershell
npm.cmd run check:projectiles -- --record projectiles-next.local
npm.cmd run check:projectiles -- --baseline projectiles-next.local
```

## 记录口径

- **默认配置**：默认形态、位移开启、地面开启、挥空关闭、除指定场景外关闭自动追击、点按起手；地面关闭用例同步切换为空中起手。木桩采用 Zetterburn 站姿，坐标为脚底中心。
- **帧与命中字段**：帧号从 `F1` 起；`action` 为角色动作帧数，`duration` 包含续播；`contact` 为舞台首次报告该判定编号与木桩相交的帧（用于 Roland 单发独立编号案例）；`framesAfterContact` 统计相交后仍有轨迹的帧数；`enemy` 为弹体定义记录的敌人碰撞行为值。
- **实体与绘制统计**：`shots` 记录弹体实例（含仅用于预览、无轨迹点的弹体）；`sprites` 汇总非零缩放且不透明的图层绘制调用（次数不等于实体数）；检测不比对最终屏幕像素。
- **指纹与哈希**：`hashes` 分别比对逐帧动作与位移、判定与相交、弹体轨迹与贴图、绘制图层与图元；每个模组的 `config.ini`、`scripts`、`sprites` 单独计算内容指纹，避免把工坊更新误报为引擎改动。
- **截断标记**：31 组基线中有 5 组 `limited=true`（Sakuya 下特 2 组、Suisei 普特 3 组），均因存在持续道具而在动作结束后额外续播至 120 帧上限，更后续状态不在基线内。
