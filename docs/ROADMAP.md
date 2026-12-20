# ROA Frame Viewer — Roadmap

目标：打造一个**零后端、零版权风险、拖拽本地角色文件夹或 `.zip` 即可精准分析任意 ROA 创意工坊角色**的公开网页与离线工具。

## P0 — 公开上线底线（已完成）

- [x] **纯浏览器本地导入架构**：支持拖拽文件夹、`showDirectoryPicker` / `webkitdirectory`、`.zip` 纯前端解压，以及整个 Steam 创意工坊 `383980` 目录扫描、搜索、收藏与 `IndexedDB` 两层缓存；仓库仅内置 `demo/ROA_Character_Template`。
- [x] **轻量 GML 子集解释器**：完整支持 `config.ini`、`init.gml`、`load.gml`、`scripts/attacks/*.gml`、`#define`、循环/分支与 `HG_PARENT_HITBOX` 继承链，已在 800+ 真实工坊角色上压测通过。
- [x] **浏览器端超宽精灵条切片**：通过 `UPNG.js` 自动重排宽度 `> 8192 px` 的超宽 PNG 序列图为 2D 网格图集，避免 GPU 纹理超限变空白。
- [x] **专业级帧数与伤害明细**：完整统计 Startup / Active / Recovery / 命中与挥空总帧（1.5×）/ 着陆硬直 / 可取消 / 蓄力窗口、全量 Hitbox 参数、飞行道具预览与动态脚本片段查看器。

## P1 — 视觉还原与社区实用功能（已完成）

- [x] **`colors.gml` + `init_shader.gml` 真实换色渲染**：支持 HSV 区间色槽替换、动态 shader 覆写、Alt 皮肤切换与原始色卡蒙版对照。
- [x] **全角色帧数据总表 + 导出 + 双语**：支持中/英双语、可排序全招式帧表，以及一键导出 PNG、GIF、Markdown 与 CSV。

## P2 — 动态模拟引擎与精度深化（进行中）

- [x] **轻量脚本模拟与模块化引擎**：内置 `src/engine/sim/` 逐帧模拟（角色位移、弹体、召唤物、自动追击、地面开关与蓄力时长），并建立 `check:projectiles` 弹体回归基线。
- [x] **原版基础 VFX 与受击触发木桩**：集成 96 组本体基础特效贴图，支持拖拽稻草人实时触发命中回调与中点命中特效。
- [x] **GitHub Pages 自动部署模板**：提供 [github-pages-workflow.yml](github-pages-workflow.yml) 及单文件离线版构建（`npm run build:offline`）。
- [ ] **弹体碰撞行为、视口与 GML 接口补齐**：处理弹体命中终止/穿透、`spawn_dust_fx`、`in` 实例成员检查、视口与屏外提示控制（细项见 [BACKLOG.md](BACKLOG.md)）。
- [ ] **闲置 / 借槽位招式归类优化**：按真实脚本跳转归属派生，将未启用/废案招式收纳至底部折叠分组。
- [ ] **动态分支透视与角色变量覆写面板**：在侧边栏暴露关键自定义状态变量，支持一键满足隐藏分支条件。
- [ ] **双招式 / 双角色同屏叠影对比**：在统一 `(0, 0)` 坐标尺下叠加比对身高、起手与攻击距离。
- [ ] **远期：游戏实机录制 JSON 桥接**：通过调试 Buddy 导入原版游戏训练模式逐帧数据用于 100% 实机对照。
