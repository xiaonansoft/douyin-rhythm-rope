# 节奏跳绳王 · 综合评审与 v0.1.4 优化报告

评审基线：v0.1.3（GitHub `aad8e45`）。改动先落在小站版，再用同步脚本写回主工程 `src/` 和 `dist/src/`。**未提交 git，未上传抖音小站。**

## 一、结论

v0.1.3 的工程完成度高，美术、手感和 QA 都有积累。但有 **3 类发布级风险**，本轮已修复，并补了回归验证：

1. **Feed 合规**。Feed 内存在这些违规：金绳二连点、Fever 狂点连击、×2 倍率、原生 Toast 和原生悬浮按钮、自绘进详情入口、盲盒全屏压暗浮层。对应 container.md §3.3 / §3.4 和 sdk.md 原生界面条款，审核时大概率被打回。
2. **锁拍失效**。每次出 Fever 后，绳子与 BGM **永久偏半拍（约 277ms）**。旧 PLL 只校正 25~160ms 的误差，无法重新入锁。另外，切后台、静音、hitstop 冻帧都会持续累积偏差。
3. **存档丢分**。原生端没有 localStorage 时，云档晚到会**整档覆盖**本局成绩。已用单测复现：旧版 40 分被回写成 20 分，解锁的角色也丢了。

## 二、本轮已落地（v0.1.4）

| # | 类别 | 问题 | 修复 | 文件 |
|---|---|---|---|---|
| 1 | Feed 合规 | Feed 局包含二连点、狂点连击、倍率 | 新增 `feedSafe` 规则集：Feed 局只有普通绳、不进 Fever；HUD 隐藏 COMBO 和能量槽。详情页玩法不变 | Engine `start/setFeedSafe/pickNextRopeMode`、main `drawHUD` |
| 2 | Feed 合规 | 原生 Toast ×3、悬浮按钮、自绘进详情 ×3 | 全部删除，提示改为画布内显示（`showcaseToast`），进详情只走平台主按钮 | DySiteRuntime、main |
| 3 | Feed 合规 | Feed 结算出现盲盒压暗浮层，还有换人和海报二级面板 | Feed 结算只保留「立刻再战」，并在卡内提示「换人·换绳·开盲盒·晒战报 → 进入完整版」。盲盒存入 `feedBoxPending`，经平台主按钮进详情时再开箱，作为留存钩子 | main `onGameOver/drawGameOver/onLifecycle` |
| 4 | 合规文案 | 「超越全球 X% 玩家」是公式编出来的数据 | 改为真实战绩：「最长连跳 N 下 · 历史最佳」 | main |
| 5 | 锁拍 | 出 Fever 后永久偏半拍 | 回主曲时从半拍起播，PLL 目标与 phase=0.02 对齐 | Audio `setFeverMode` |
| 6 | 锁拍 | PLL 无法重新入锁，增益随帧率变化 | 误差 >160ms 且持续 0.2s 时，在已判定的回摆段硬重锁（不跨判定区，不重复触发音效）。增益改为 `dt×3.75`，与帧率无关。Fever 期间也锁拍 | Engine PLL |
| 7 | 锁拍 | 真机 `currentTime` 约 250ms 才刷新一次 | 两次读数之间线性外推（最多 0.3s） | Engine `_readBgmTime` |
| 8 | 锁拍 | hitstop 冻帧期间丢失节拍时间 | 冻帧只冻画面，欠下的相位按 ≤0.5x 速度分摊补回 | Engine `update` |
| 9 | 判定 | 紫绳期间实际窗口放大 2 倍（PERFECT ±156ms） | 相位换算毫秒时改用实际圈时长 `roundSec` | Engine `onTap` |
| 10 | 判定 | 漏判线 0.5 与判定中心 0.45 不一致，留出 29ms「点了必摔」死区 | 两者统一以 0.45 为中心 | Engine |
| 11 | 判定 | 物理保底给 GREAT，导致越早乱按评级越高 | 改给 CLOSE | Engine |
| 12 | 判定 | 第 5 跳宽窗永不过期，变成隐藏的第二个护盾 | 按圈数过期。另外切后台回前台时补 1 圈宽窗 | Engine、main |
| 13 | 视觉 | 刀光残影层判断写反，身后的刀光画到了人物前面 | 修正条件 | Engine `drawProceduralRope` |
| 14 | 首屏 | 预加载的 Feed 卡不可见时 ready 永远不触发 | 不可见也先画首帧再通知 ready，另加 5s 兜底 | main `frame/markDyReady` |
| 15 | 状态机 | 关闭海报时抬手兜底再触发一次点击，误开新局 | poster 分支设置 `downHandled` | main |
| 16 | 状态机 | 存档晚到会覆盖用户刚选的角色和绳子 | 加 `userPickedChar/Skin` 守卫 | main boot |
| 17 | 音频 | 来电中断结束时，即使在后台也续播 BGM | 先判断页面是否可见 | Audio |
| 18 | 存档 | 晚到云档整档覆盖本地；openedBoxes 未合并；一局写云 3~4 次 | 分数取最大值、各列表取并集，本地更新时回写云端；250ms 内多次写云合并为 1 次 | Store |
| 19 | 规范 | Store 里有第二个 `onLifecycleChange` 监听 | 删除，生命周期统一由 Runtime 处理 | Store |
| 20 | 性能/显存 | 每张图新建一个预热画布（20 个）、读私有字段 `__warmName`、在 Canvas 上读 `naturalWidth` | 复用一个画布，改用 WeakSet 记录；先读 width | Engine AssetLoader |
| 21 | 显存 | 16 张角色图集全部常驻，解码约 92MB | 非当前角色的 double/trip 按需加载，切人时补齐，缺图时回退到 jump/idle。运行期常驻约降到 67MB | Engine |
| 22 | 文案 | 首局 1 分也显示「手速拉满，建议原地出道！」 | 低于 20 分的新纪录改用鼓励语 | main |
| 23 | 工程 | 同步脚本靠字符串精确替换，失配时静默产出坏文件；音频改动不同步 | 改用正则替换，补同步音频和 bgmMeta，结束时自检残留符号（失败退出码 2） | `.workbuddy/sync_site_to_proj.py` |
| 24 | 文档 | README 仍描述已删除的 HudOverlay、DouyinAdapter | 按现架构重写 | 主工程 README |

## 三、验证证据

| 项 | 改前 | 改后 |
|---|---|---|
| CLI `check` | 0 错误 / 15 提醒 | **0 错误 / 9 提醒**：离屏画布 churn ×20、allocation burst、`__warmName` 和 `naturalWidth` 越界均已消除 |
| `qa_iphone_matrix.mjs`（5 机型 + PLL/双摇/紫绳/盲盒/皮肤/待机） | ALL PASS | **ALL PASS** |
| CLI 无头自检：Feed 开跳、跳跃、详情开跳到结算、返回 Feed（双 DPR） | — | startup / round_trip / actions **全部 passed** |
| CLI 详情冷启动 `--scene detail` | — | **passed** |
| 定向回归 `verify_v014.mjs` | — | PASS：按需加载、feedSafe、紫绳 115ms、半拍偏移重锁后误差 0ms、hitstop 补回 63/63ms、宽窗过期、海报不误开局 |
| 存档单测 `verify_store.mjs` | **旧版 FAIL**（best 40→20，丢失 panda） | **新版 PASS**（best=40，多次写云合并为 1 次） |

> [!WARNING]
> 模拟器和抖音真机的能力尚未完全对齐，以上只证明已覆盖的模拟器路径。以下几项必须上真机验证：锁拍（InnerAudio 的 seek 精度和 currentTime 刷新粒度）、安全区、渐变透明度继承、音频中断。

## 四、需要你决策或确认

1. **BGM 版权（发布前必须确认）**：120 BPM 时代的提交写的是「AI 去人声原曲」。v0.1.3 改成了「原生 104 BPM 纯音乐」，但 `assets/audio_raw/bgm_*_raw` 的来源和授权没有记录。请补授权凭证或换成可商用曲库。
2. **Feed 改为静音诱饵是否保留**：平台建议 Feed 一可见就尝试播放 BGM。当前 Feed 要等首次点击才出声，前 3 秒的吸引力偏弱。要改需要配套方案，因为诱饵演示是 60 BPM，和 104 BPM 的曲子会冲突。
3. **Feed 内容是否继续减法**：现在 Feed 局保留了 88→104 BPM 和护盾。可选：做「10 跳挑战」短局，配落点提示圈，降低新手 3 秒内摔倒的概率。
4. **刀光残影**：修正后，同层残影（alpha 0.20/0.34）会稳定显示。如果更喜欢旧的「几乎看不到」的观感，可以调低 alpha。

## 五、产品评审（PM）

- **3 秒钩子**：标题加魔性武器轮播很好，但 CTA「点屏幕任意处 · 亲自接管开跳」有 13 个字，偏长。建议改成「点一下 · 跟拍跳绳」。
- **新手门槛**：Feed 接管后跳过暖场，直接进入节奏，也没有时机提示。建议加脚下落点圈的收缩提示，或在头 3 跳显示「听『啪』就跳」。
- **构图**：高屏（19.5:9）上，分数到舞台之间约 25% 屏高是空的，舞台下方的彩虹地面也有约 30% 空着。可以按屏高给舞台做 1.1~1.2 倍推镜，或者把节奏提示放进空出来的区域。
- **留存**：盲盒阶梯（10/25/35/45/65/75）的节奏不错。v0.1.4 把「Feed 解锁 → 进详情开箱」做成了自然的转化钩子，上线后建议重点看 Feed→详情转化率。
- **传播**：「截屏发抖音」的路径较弱。可以把详情页海报做成更值得截图的版式（大分数、段位章、话题），并保留宿主原生分享，不要自建分享面板。

## 六、技术路线图（按优先级）

| 优先级 | 项 | 说明 |
|---|---|---|
| P1 | Feed / 详情拆分为两个场景文件 | 抖音小站规则 2 要求拆分。目前一个 2600 行的 `main.js` 里有约 40 处 `isFeedPreview` 分支，本轮的大部分合规问题都出自这里。建议拆成 `scenes/feed.js`、`scenes/detail.js`、`ui/hud.js`、`game/progression.js`、`input/tapRouter.js` |
| P1 | avoidAreas 自适应布局 | `rt.avoids/safeBottom` 已采集但没有使用。Feed 结算卡右缘和右侧互动列有轻微重叠（见自检截图） |
| P1 | 渐变透明度继承（17 处） | 现在只做了 `fillStyle='#000'` 赋值重置，按 C2D-06 不一定生效。改为预渲染到离屏贴图，并上真机核对 |
| P2 | 每帧新建渐变（约 40 处）、`measureText` | 按几何参数缓存渐变，静态标题预渲染，HUD 目标文案按 (score, 解锁版本) 记忆化 |
| P2 | 取消同步脚本 | 主工程 `index.html` 也加载 `douyin-interact-bridge-sdk.js`（浏览器下有回退实现），两边就能共用同一份 `main.js` |
| P2 | 判定手感 | 判定中心 0.45 比鼓点早约 29ms；预输入缓冲几乎不生效；金绳预警只有约 260ms；88 BPM 暖场不在曲子的拍网格上 |
| P2 | MP3 无缝循环 | 如果宿主忽略 LAME gapless 头，每圈会漂移约 33ms。v0.1.4 的重锁能兜住，但最好改用无 priming 的编码或 m4a |

## 七、AI 管线评审（AI 经理）

- **可灵素材管线**：`kling_to_spritesheet.py --batch` 曾用旧视频覆盖新角色图集。建议改为由清单驱动：维护一份清单，记录每个角色的视频 hash、版本号和输出图集，batch 只处理清单中有变化的条目。
- **纹理预算**：每个图集是 384px × 8 帧，解码 4.7MB。舞台上主角实际显示约 284 逻辑像素。可以评估 320px 帧，或把 idle 帧数从 8 减到 4（idle 已锁定为单帧显示，8 帧大部分用不上）。按这个方案估计能再省约 30% 显存。
- **合规标注**：自检截图显示宿主会标注「内容由 AI 生成」。投稿简介里也建议主动声明 AI 生成素材。
- **BGM**：见第四节第 1 条。AI 去人声或二创曲目在平台上属于高风险素材。

## 八、产物位置

- 小站版（发布源）：[rhythm-rope-site/src](file:///Users/yanwenqing/WorkBuddy/2026-12-27-17-00-05/rhythm-rope-site/src)
- 主工程：[douyin-rhythm-rope](file:///Users/yanwenqing/Downloads/douyin-rhythm-rope)（v0.1.4 收口，含 Feed 三处漏网 Bug 修复 + 决策 1~4 落地）
- 验证脚本（已收入主工程）：`scripts/verify_v014.mjs`（定向回归，依赖 playwright-core + 本机 chromium shell）、`scripts/verify_store.mjs`（存档合并/写云节流单测）
