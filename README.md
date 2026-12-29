# なわとび試練 50！｜跳绳大试炼 50 · Rhythm Rope v2

对标 X 爆款节奏小品（如 `merokano.jp/nawatobi`）重构的**近景单人自摇 × 50 跳三段加速试炼 × 3 次破防潮玩喜剧**作品。同一套 `src/` 单一真源同时支持：

1. **X (Twitter) / GitHub Pages 独立网页版**（仓库根目录）：内置 `[日本語 | 中文 | EN]` 三语切换、`summary_large_image` 高清大图预览卡（`assets/ui/og_card_x.jpg`，100% SFW 健康向不触发敏感媒体黑雾折叠）、一键带战绩发推（`twitter.com/intent/tweet`）与高清战报 PNG 保存。
2. **抖音小站互动内容版**（`dist/` 目录，由 `node scripts/sync_dist.mjs` 一键导出）：严格拆分 `src/scenes/feed.js`（15 跳单指极速试炼、所见武器 100% 继承、可见即播 BGM、`safeArea + avoidAreas` 对称居中）与 `src/scenes/detail.js`（`openplay.json` 动态分包），自动剥离外链与物理键盘监听，总包体约 **3.30 MiB**。

工程设计准则、量化目标与实证门禁详见 [`docs/HARNESS_V2.md`](docs/HARNESS_V2.md)。

---

## 核心升级（v2 vs v0.1.4）

- **纯正日系二次元甲子园看板娘美术 + 四层穿拳锁手 3D 跳绳物理**：
  - 首发主角「球场看板娘·美咲」与「熊猫看板娘·桃桃」等全部 4 位角色统一采用 `2048×512`（单格 `512×512`，恒定头身比）日系赛璐璐二次元四态立绘，搭配新海诚风白昼/夏夜花火棒球场舞台；
  - 针对每个角色的前 3 个持绳姿态（`ready / jump / frazzled`）逐帧像素级标定左右手拳心与手指遮罩框（120 组全角色×全姿态×全相位 `0.0px` 脱手实证门禁），采用「握把中段 → 二次元卷曲手指原位遮盖 → 外露旋转轴承嘴 → 16° 俯视 3D 椭圆悬链绳体 + 地面动态绳影」四层合成，彻底根除手绳分离与水平呼啦圈侧翼畸变。
- **3 秒情境赌注 + 50 跳三段真锁拍试炼**：
  - 第 1~3 跳采用 `104 BPM` 的 `0.5x` 偶数拍分频（`52 BPM` 等效），零假拍漂移；
  - **Stage 1（1~15 跳）**：`104 BPM` 白昼热身；
  - **Stage 2（16~35 跳）**：无缝切入原生 `120 BPM` 疾风音轨，解锁金绳双摇（`+3`）与头顶急停假动作绳（`+5`）；
  - **Stage 3（36~50 跳）**：无缝切入原生 `136 BPM` 夜祭烟花冲刺，满 50 跳达成试炼通关并开启无尽冲榜 + `148 BPM` Fever 暴走。
- **3 次失误破防喜剧状态机（`❤❤❤`）**：第 1、2 次绊绳不秒死，打飞角色头顶专属配饰（耳机 / 潮帽 / 熊猫发夹 / 墨镜）并切换贴创可贴流汗破防态（Pose 2）；第 3 次耗尽切换眩晕坐地态（Pose 3）。
- **零残缺四态图集与零叠字 UI**：重构 `1792×448` 四态（`ready / jump / frazzled / ko`）图集，根除旧版断腿、削头与残留黑红绳；盲盒采用 `weapons_v2.png` 3D 实物渲染；海报与结算卡先按大字号测宽再绘单位，数学不变量杜绝“还差 0 分”。

---

## 目录结构

```text
├── index.html                      # X / Web 独立版入口（含 Twitter/OG 大图卡片 Meta）
├── openplay.json                   # 抖音小站详情页分包声明 (customDetailEntryButton: false)
├── douyin-interact-bridge-sdk.js   # 抖音小站 SDK 3.0
├── src/
│   ├── main.js                     # 统一入口：deferFeedReady、单一生命周期与安全区路由
│   ├── scenes/
│   │   ├── feed.js                 # Feed 推荐流：15 跳单指试炼 + 所见武器继承
│   │   └── detail.js               # 详情页 / Web 全量版：橱窗、50 跳三段试炼、3D 盲盒、海报、X 分享
│   ├── game/
│   │   ├── RhythmRopeEngine.js     # 自摇 3D 绳物理、四段锁拍 PLL、3 命破防状态机与粒子渲染
│   │   └── SharedSession.js        # 跨场景共享会话与通用 HUD 绘制
│   ├── audio/BeatAudioManager.js   # 四段原生 BPM 音轨相位对齐切换与预制 MP3 音效池
│   ├── config/
│   │   ├── bgmMeta.js              # 104 / 120 / 136 / 148 BPM 音轨节拍元数据
│   │   └── i18n.js                 # 日 / 中 / 英 三语词典与 X 发推文案模板
│   └── platform/
│       ├── SafeLayout.js           # safeArea + avoidAreas 对称安全宽算法
│       └── DouBridgeStore.js       # dy.loadArchive / saveArchive 云存档合并与解锁阶梯
├── scripts/
│   ├── build_v2_audio.py           # 生成并实证检验 4 条原生锁拍 BGM + 喜剧音效 (--verify)
│   ├── build_v2_visual_assets.mjs  # 生成并校验近景舞台、四态零残缺图集、3D 武器与 X 预览卡
│   ├── sync_dist.mjs               # 从单一真源导出 <3.5MB 纯净抖音小站产物目录 dist/
│   └── verify_v2_empirical.mjs     # 5 机型视口 + 锁拍/破防/盲盒/Feed 实证门禁与 8 张高清截图采样
└── docs/
    ├── HARNESS_V2.md               # 设计原则、量化目标与实证检验契约
    └── preview_v2/                 # 实证自动采样的 DPR-2 真机比例截图集
```

---

## 构建与实证验收命令

```bash
# 1. 音频资产重建与零漂移节拍校验
python3 scripts/build_v2_audio.py --verify

# 2. 日系二次元视觉资产抠像重建与 24 处拳心十字准星像素扫描
/Users/yanwenqing/.local/node22/bin/node scripts/build_v2_anime_assets.mjs

# 3. 导出抖音小站纯净互动内容目录 dist/
/Users/yanwenqing/.local/node22/bin/node scripts/sync_dist.mjs

# 4. 运行 5 机型视口 + 全链路状态机实证门禁（0 console.error / 0 HTTP 404）
/Users/yanwenqing/.local/node22/bin/node scripts/verify_v2_empirical.mjs

# 5. 抖音小站 CLI 官方校验、打包与双 DPR 无头真实触控自检（针对 dist/）
douyin-interact-bridge-cli check dist --json
douyin-interact-bridge-cli pack dist --json
douyin-interact-bridge-cli preview dist/.douyin-interact-bridge-cli/douyin-interact-content.zip \
  --json --no-open --port 0 --selftest-browser auto \
  --actions /tmp/rr-v2-selftest/actions.json --evidence /tmp/rr-v2-selftest/evidence
douyin-interact-bridge-cli preview dist/.douyin-interact-bridge-cli/douyin-interact-content.zip \
  --json --no-open --port 0 --selftest-browser auto --scene detail
```

---

## 替换自定义二次元角色立绘指南

引擎采用标准化 **4 姿态透明 PNG 日系二次元图集**（`2048×512`，单格 `512×512`，脚底基线对齐 `y = 481px` / `footRatio = 0.94`，按 `Pose 0` 锁定恒定头身比）：
- `Col 0 (ready)`：元气站立双拳握绳准备态
- `Col 1 (jump)`：双膝微收跃起双拳握绳态（保持头身比一致，纵向高度由引擎抛物线驱动）
- `Col 2 (frazzled)`：失误破防脸红流汗双拳握绳态
- `Col 3 (ko)`：三次失误耗尽委屈坐地态

运行 `node scripts/build_v2_anime_assets.mjs` 可对 `#00FF00` 绿幕原画自动去绿溢色抠像、逐帧扫描双拳中心生成 `assets/sprites/hero_anchors_v2.json` 并输出十字准星核验图 `docs/preview_v2/debug_fist_anchors.png`。
