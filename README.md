# 抖音小游戏《节奏跳绳王 · Rhythm Rope》工程交接包

本项目采用 **“可灵 AI 生产高品质角色/场景资产 + Python 自动抠图打图集 + 程序实时驱动节拍与动态跳绳”** 的资产驱动架构，专门用于交给 **WorkBuddy** 快速联调开发与上线抖音小游戏。

## 核心架构铁律（防返工必看）

1. **绝不在可灵 AI 视频中生成跳绳**：节奏游戏的绳子必须与 BPM 毫秒级锁死。可灵只生成**空手摇绳的配角**与**原地跳跃的主角**，跳绳由 `src/game/RhythmRopeEngine.js` 绑定手部锚点实时计算曲线并自动处理人物前后遮挡。
2. **绿幕无阴影**：所有角色视频必须纯绿幕（`#00FF00`）、固定机位、无地面投影。地面投影由引擎根据角色腾空高度实时渲染。
3. **锚点解耦**：美术资产替换进 `assets/` 后，无需修改渲染逻辑，只需开启预览界面的 `锚点调试` 开关并微调 `src/game/RhythmRopeEngine.js` 中的 `GAME_CONFIG.anchors` 即可严丝合缝。

---

## 目录结构

```text
douyin-rhythm-rope/
├── README.md                          # 本说明文档
├── index.html                         # 9:16 本地调试与试玩入口（含锚点调试与延迟校准）
├── docs/
│   ├── GAME_DESIGN_AND_ART_SPEC.md    # 完整策划案、可灵AI美术规格清单与Prompt模板
│   └── WORKBUDDY_PROMPT.md            # 可直接粘贴给 WorkBuddy 的接手指令
├── scripts/
│   ├── kling_to_spritesheet.py        # 可灵绿幕MP4 -> 透明序列帧图集(PNG+JSON)批处理脚本
│   └── requirements.txt               # Python依赖
├── src/
│   ├── main.js                        # 游戏入口、触摸/按键输入与模块装配
│   ├── game/RhythmRopeEngine.js       # 资产驱动核心引擎（波浪BPM、花式判定、动态绳索、Fever）
│   ├── audio/BeatAudioManager.js      # 动态节拍音频管理器（含蓝牙耳机延迟校准）
│   ├── ui/HudOverlay.js               # 全球实时超车条、判定飘字、Fever能量条、结算面板
│   └── platform/DouyinAdapter.js      # 抖音小游戏 SDK 适配层（录屏/震动/激励广告/排行榜）
└── assets/
    ├── ASSET_CHECKLIST.json           # 资产清单配置（供WorkBuddy检查缺失项）
    ├── raw_kling/                     # 放入可灵AI导出的原始绿幕 .mp4
    ├── bg/                            # 静态分层背景图 (sky/midground/ground/fever_sky)
    ├── sprites/                       # 脚本生成的横向透明序列帧图集 (.png + .json)
    ├── ui/                            # 艺术字与图标贴图
    └── audio/                         # 可选：放入自定义 BGM 与音效文件覆盖默认合成音
```

---

## 快速启动指南

### 1. 本地运行试玩与引擎联调（无需等待美术出图）
由于使用了 ES Modules，请通过本地静态服务器打开 `index.html`：

```bash
# 方式 A：使用 Python 内置服务器
python3 -m http.server 8080

# 方式 B：使用 Node
npx serve .
```

打开浏览器访问 `http://localhost:8080`，即可直接用占位框和内置动态节拍器试玩完整核心玩法（空格键 / 鼠标点击 / 触摸屏幕跳跃，按 `D` 键开关锚点调试十字线）。

### 2. 将可灵 AI 绿幕视频转为游戏序列帧图集

安装依赖：
```bash
pip install -r scripts/requirements.txt
```

单文件转换示例：
```bash
python scripts/kling_to_spritesheet.py \
  --video assets/raw_kling/hero_jump.mp4 \
  --name hero_jump \
  --frames 6 \
  --size 512 \
  --start 0.2 \
  --end 1.4
```

批量转换 `assets/raw_kling/` 中按标准命名的视频：
```bash
python scripts/kling_to_spritesheet.py --batch
```

### 3. 核对锚点与打包抖音小游戏
- 放入 `assets/bg/` 和 `assets/sprites/` 后刷新浏览器，点击右上角 **调试锚点**，将左右摇绳人的绿色手部十字与主角脚底红线对齐。
- 对接抖音开发者工具时，在 `src/platform/DouyinAdapter.js` 中填入真实激励视频广告位 `adUnitId` 与服务端榜单校验接口即可。
