# ROA Frame Viewer 待修复问题与已知限制

当前基线：`v1.4.0`（`src/engine/sim/` 模块化拆分后）。  
关联文档：[架构与动态预览设计](DYNAMIC_PREVIEW_DESIGN.md) · [弹体回归基线手册](baselines/README.md) · [历史验证归档](VERIFICATION_LOG.md)

## 一、待修复问题（弹体、特效与视口）

以下 5 个现象已在 [docs/baselines/projectiles.json](baselines/projectiles.json) 留下 31 组复测基线，修复后可通过 `npm.cmd run check:projectiles` 对照差异。

### 1. Roland（`3232004081`）弹体命中后继续飞行
- **现象**：
  - 横特（木桩 `(90, 0)`）：前置近战命中后在 F32、F57、F83 生成 #2、#3、#4（`enemy = 0`），三发均在生成帧相交，但之后各继续飞行 14 帧。木桩移至 `(175, 0)` 时近战未命中，弹体数为 0。
  - 下特（木桩 `(110, -90)`）：F14 发射，F23 相交并触发 `hfx_omni_fg`，但轨迹仍持续至 F58。木桩改为 `(110, 0)` 时未相交，F58 仍有消失特效（不可仅凭火花判断命中）。
- **排查方向**：弹体相交后目前只记录命中与触发特效，尚未依据敌人碰撞行为（`HG_PROJECTILE_ENEMY_BEHAVIOR` / `enemies`）终止弹体。修复时需补穿透对照，并保留脚本对 `enemies` 的动态修改。

### 2. Wally（`2811386719`）下重缺少球体
- **现象**：点按（41f）与重击蓄力 60f（101f）均未出现 `orb_spawn` 或 #7 `orb_loop`。
- **排查方向**：`attack_update.gml` 下重分支在 W3 调用 `spawn_dust_fx(..., orb_spawn_spr, 15)`，后续依赖返回实例的 `static`、`step_timer`、`dust_length` 创建 #7。需补齐 `spawn_dust_fx` 实例接口与计时生命周期，单补贴图无法打通。

### 3. Hoshimachi Suisei（`2940069199`）下特选块输入与路径预览弹
- **选块输入**：W1 持续 6f、W2 为 20f 循环，脚本在 W2 末推进 `tetrimino` 并读取 `special_pressed` 切到 W3。未来需独立表达特殊键的按下、保持、松开与再次按下（不与重击蓄力耦合）。
- **路径预览弹**：W3 第 1 帧创建带 `gamer` 标记的路径预览弹，第 12 帧才创建实际投射物，目前两发都保留常规轨迹。在内存中将 `hitbox_update.gml` 的 `"gamer" in self` 改为 `variable_instance_exists(id, "gamer")` 后，点按时第一发无轨迹且出现 #9 路径标记。需排查 GML 对实例 ID 的 `in` 成员检查。

### 4. Sakuya Izayoi（`2802424939`）下特第二只怀表 & Suisei 普特第二颗彗星
- **现象**：
  - Sakuya 下特（地面/空中点按）从 F12 同时出现 `stopwatch`、`stopwatch_field` 与 `offscreen_stopwatch`（角色脚本原本就建两个不同碰撞遮罩的 Article，另一位置的表图实为屏外提示）。
  - Suisei 普特（地面点按 / 按住 90f / 空中点按）从 F11 同时出现 `comet_spawn` 与 `offscreen_comet`（F30 主体切为 `comet_idle`，屏外提示仍在）。
- **排查方向**：两者的 `article1_post_draw.gml` 均调用 `view_get_*view()` 判断是否超出屏幕。临时提供包含道具的视口（如左上角 `(-600, -500)`、宽 `1200`、高 `900`）后屏外提示即消失。后续需设计合理的默认视口参数与屏外显示策略。

## 二、待优化问题（招式归类与大规模兼容）

### 5. 闲置 / 借槽位招式混入主招式派生
- **现象**：部分作者借用闲置的 `AT_FSTRONG_2` / `AT_EXTRA_*` 存放其他招式，或废弃招式后未删文件（例如 Sakuya Izayoi `2802424939` 的 `AT_FSTRONG_2` 实际是 `bair_2.gml` 且 `init.gml` 中 `bair_mode = 0` 恒假，局内不可触发），按 `AT_*` 名称归类会导致派生栏混乱。
- **规划方向**：
  1. 归属优先按真实脚本跳转来源（`set_attack.gml` / `attack_update.gml` 中的 `attack = AT_X`）与文件/贴图线索，其次才按槽位名兜底；
  2. 对非基础槽位做轻量静态可达性检查，将无引用或条件恒假的招式移出主招式派生栏，统一收纳至左侧底部默认折叠的「未启用 / 废案招式」分组（保留查看，不直接删除）。

### 6. USpecial 大规模扫描遗留样本
- 731 个本地工坊目录复测（详表见 [VERIFICATION_LOG.md](VERIFICATION_LOG.md)）中仍有：
  - 2 个双起手 0 帧样本待排查：Sgt. Keroro、Cyrus；
  - 2 个默认形态未找到上特样本：Levi、Plusle&Minun；
  - 115 个至少一种起手触发帧数/实例/脚本预算限制的样本待分类优化。

### 7. 已知模拟边界
- 地形为简化水平地面（`Y = 0`），暂不支持平台边缘、斜坡与多层地形。
- 未完整复现所有自定义绘制接口、跨招式蓄力储存与全部动态脚本分支；续播时本体停留在动作末帧。
- 场景上限 480 帧（超长招式回退静态播放），持久放置物无其他活动判定时最多额外续播 120 帧，GIF 导出上限 180 帧。关闭「脚本模拟」可随时对照原始静态帧数据。

## 三、已完成里程碑（简记）

- [x] **招式预览工具栏简化**（旧版留档见分支 `backup/before-toolbar-simplify`）：移除冗余开关，「脚本模拟」内置自动追击，「地面开 / 地面关」统一控制地板与起手，「蓄力时长」按需显示。
- [x] **共享位移模拟与窗口计时修正**：静态预览与脚本模拟共用 `src/engine/motion.ts` 速度/重力/摩擦规则。
- [x] **本体 VFX、受击木桩与通用模拟修复**：集成 96 组原版游戏基础 VFX 贴图；命中特效按木桩真实碰撞与中点公式触发；修复 `init.gml` 配色查询、`hit_fx_obj` 跟踪、弹体末帧 `hitbox_update`、`HG_PROJECTILE_MASK` 误绘以及 `articlesolid` / `articleplatform` 识别。
- [x] **`simulation.ts` 模块化拆分**：拆分为 `src/engine/sim/` 下 9 个独立模块，73 项单测与 31 组弹体基线全绿。
