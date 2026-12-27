# 发给 WorkBuddy 的接手任务指令（直接复制粘贴）

你现在接手开发抖音小游戏《节奏跳绳王（Rhythm Rope）》，工程代码和规范已经放在当前目录 `douyin-rhythm-rope/` 下。

请先阅读 `README.md`、`docs/GAME_DESIGN_AND_ART_SPEC.md` 和 `assets/ASSET_CHECKLIST.json`，然后按以下阶段协助我推进：

1. **阶段一：本地跑通与手感验收**
   - 启动本地静态服务运行 `index.html`，确保节奏循环、金绳双摇（滞空二连点 +3）、紫绳鬼步（头顶减速反拍 +5）、Fever 暴走护盾、蓝牙音频延迟校准和全球超车进度条全部正常运行。
   - 检查并优化移动端竖屏触摸响应（消除 300ms 延迟与双击缩放）。

2. **阶段二：可灵 AI 美术资产批处理管线**
   - 每当我把可灵 AI 导出的绿幕 `.mp4` 放入 `assets/raw_kling/` 时，使用 `scripts/kling_to_spritesheet.py` 帮我抽帧、去绿幕溢色、统一包围盒对齐，生成横向透明序列帧图集到 `assets/sprites/`，并检查绿幕边缘是否干净（如残留绿边，微调脚本的 `hue_low/hue_high/sat_min` 参数）。
   - 更新 `assets/ASSET_CHECKLIST.json` 的完成状态。

3. **阶段三：锚点精准对齐与视觉打磨**
   - 开启预览页的“锚点调试”模式，根据实际生成的角色图集，帮我精准微调 `src/game/RhythmRopeEngine.js` 中的 `GAME_CONFIG.anchors`（`groundY`、`turnerLeft/Right` 的 `handOffsetX/Y`）以及各序列帧缩放比例，保证程序生成的动态跳绳两端严丝合缝连接在摇绳人手心，且主角脚底紧贴阴影。
   - 如我提供了定制 BGM/音效文件，放入 `assets/audio/` 并完成 `BeatAudioManager.js` 的资源加载绑定。

4. **阶段四：抖音小游戏打包上线**
   - 基于 `src/platform/DouyinAdapter.js` 完成抖音开发者工具项目配置（`game.json`、`project.config.json`），接入真实 `tt.getGameRecorderManager` 高光录屏分享、激励视频复活广告与排行榜防刷提交接口。
