# ROA Frame Viewer — Public Release Roadmap

目标：打造一个**零后端、零版权风险、拖拽本地角色文件夹或 `.zip` 即可精准分析任意 ROA 创意工坊角色**的公开网页工具（可免费部署至 GitHub Pages / Cloudflare Pages）。

---

## P0 — 公开上线底线（核心引擎重构）

### 1. 纯浏览器本地导入架构
- 彻底摆脱 Python / 后端依赖，全部解析在用户浏览器本地内存完成：
  - 拖拽文件夹（`DataTransferItem.webkitGetAsEntry`）
  - 文件夹选择器（`showDirectoryPicker` 支持一键重载 + `webkitdirectory` 兼容回退）
  - 拖拽 / 选择 `.zip` 压缩包（纯前端解压）
- 站点仅内置 `demo/ROA_Character_Template` 作为默认演示角色，绝不托管第三方角色资产。

### 2. 轻量 GML 子集解释器（替换逐行正则）
针对真实创意工坊 Mod 的常见写法，实现专门面向 ROA 脚本的轻量 JS 解释器：
- 先解析 `config.ini` 与 `scripts/init.gml`（提取 `small_sprites`、自定义常量与精灵变量别名）；
- 再解析 `scripts/load.gml`（支持 `sprite_change_offset` 第 4 参数与循环/辅助函数）；
- 再执行 `scripts/attacks/*.gml`：
  - 支持局部变量、算术 / 位运算 / 三元运算符、`for` / `repeat` / `if-else`、`#define` 辅助函数；
  - 支持 `set_num_hitboxes`、`get_window_value`、`get_hitbox_value`、`reset_hitbox_value`；
  - **完整实现 `HG_PARENT_HITBOX` 继承链**（修复多段攻击缺框或 0% 伤害问题）；
  - 处理默认 `hurtbox_spr.png` 回退与 `asset_get("empty_sprite")`；
- 利用本机 Steam 创意工坊大量真实角色编写本地 CLI 压测脚本（不入库），把野生 Mod 解析成功率推至 95%+。

### 3. 浏览器端超宽精灵条切片
- 引入纯前端 PNG 解码器（如 `UPNG.js`），遇到宽度超过 GPU 纹理安全上限（如 `> 8192 px`，例如 47,214 px 的超长条带）时，在浏览器内存重排为 2D 网格图集或帧列表，杜绝空白渲染。

### 4. 专业级帧数与伤害明细
- **时间指标**：Startup（首发帧）、Active（持续帧）、Recovery（收招）、命中总帧 vs 挥空总帧（`AG_WINDOW_HAS_WHIFFLAG` 1.5× 计算）、空中着陆硬直（`AG_LANDING_LAG`）、可取消窗口（`AG_WINDOW_CANCEL_TYPE` / `CANCEL_FRAME`）、蓄力窗口（`AG_STRONG_CHARGE_WINDOW`）。
- **判定明细**：Damage、BKB（基础击飞）、KBS（击飞成长）、Angle + `HG_ANGLE_FLIPPER`、Base/Extra Hitpause、Hitstun Multiplier、Priority、Hitbox Group、Shape。
- **飞行道具预览**：识别 `HG_HITBOX_TYPE == 2`，按 `HG_PROJECTILE_HSPEED` / `VSPEED` / `GRAVITY` 预览轨迹与弹体精灵。
- **动态脚本查看器**：自动提取 `attack_update.gml` / `set_attack.gml` / `hit_player.gml` 中匹配当前 `AT_*` 的代码片段，一键折叠查看。

---

## P1 — 视觉还原与社区实用功能

### 5. `colors.gml` 真实换色渲染
- 解析 `set_color_profile_slot` 与 `set_color_profile_slot_range`（HSV 区间替换规则）；
- 在前端 Shader / 离屏像素映射中还原角色真实默认配色，支持一键切换 Alt 0~N 皮肤以及“原始色卡蒙版”开关。

### 6. 全角色帧数据总表 + 导出 + 双语
- **中 / 英双语切换（i18n）**：默认自动检测浏览器语言并支持右上角切换。
- **全招式汇总总表**：可按首发帧、伤害、总帧、挥空总帧、最远触达（`+X` / `-Y`）排序和筛选。
- **一键导出**：复制 Markdown / CSV 帧表、导出当前帧带判定框 PNG、导出招式动图（GIF / WebM）。

---

## P2 — 进阶分析与发布

- **双招式 / 双角色同屏叠影对比**：在统一 `(0, 0)` 坐标尺下叠加比对身高、起手与攻击距离。
- **GitHub Actions 自动构建部署**：推送 `main` 自动发布至 GitHub Pages。
