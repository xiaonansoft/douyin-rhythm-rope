# 《节奏跳绳王 · Rhythm Rope》交付进展（Phase 1 → 2 联调结果）

## 已完成

| 阶段 | 内容 | 状态 |
| :-- | :-- | :-- |
| 资产 | `assets/bg/sky.png` `midground.png` `ground.png` `fever_sky.png`（同构图，1080×1920 / 1080×700） | ✅ 已就位 |
| 资产 | 6 组角色透明序列帧图集 `assets/sprites/*.png + *.json`（由绿幕定妆图微动效生成，可灵图生视频到位后一键替换） | ✅ 占位可跑 |
| 资产 | `assets/ui/judge_perfect.png`（PERFECT 艺术字，自动接管判定特效） | ✅ |
| 代码 | `src/audio/BeatAudioManager.js`：新增 `startBgm / stopBgm / setBgmRate`、`destination()`、外部素材探测（`assets/audio/bgm_loop.mp3` / `sfx_whoosh.wav` / `sfx_perfect.wav` 放入即自动生效）、静音联动 masterGain | ✅ |
| 代码 | `src/ui/HudOverlay.js`：PERFECT 艺术字图片化，其余判定保持文字特效 | ✅ |
| 代码 | `src/platform/DouyinAdapter.js`：localStorage 读写加 `try/catch`（抖音环境无 localStorage 不崩溃），本地预览不再阻塞 `alert` | ✅ |
| 代码 | `src/main.js`：BGM 随开局/复活/结算启停、pointerdown 兼容触摸兜底、复活按钮下局恢复、失败后延迟 520ms 弹结算（先播绊倒演出） | ✅ |
| 代码 | `src/game/RhythmRopeEngine.js`：Fever 赛博滤镜（暗紫 multiply + 霓虹径向脉冲 + 节拍呼吸）、锚点按美术重设、调试层新增摇绳人锚点与 phase/mode/fever 读数、rAF 恢复时大 dt 防跳相位 | ✅ |
| 代码 | `index.html`：移动端触摸优化（`touch-action:none` / `-webkit-touch-callout`）、开局说明更新 | ✅ |
| 资产清单 | `assets/ASSET_CHECKLIST.json` 状态已更新 | ✅ |
| 校验 | Playwright 无头实测：10/10 资产加载、开局→判定(+1)→绊倒→结算→复活→再来一局 全链路 0 报错 | ✅ |

## 关键实现说明

1. **背景同构图**：`sky.png` 含城市天际线；`midground.png`（1080×1920 透明）把涂鸦墙/树放在屏幕 y≈132~634（1920 坐标系 193~912），引擎以整屏绘制后与 `ground.png`（底部 700px，透明顶部渐变）在 634 处无缝衔接；`fever_sky.png` 为同构图霓虹夜祭版本，引擎以 `feverBlend` 平滑交叉淡入。
2. **角色锚点**（已按实际图集实测校准）：
   - `groundY=930`（舞台圆盘中心）、`heroX=375`、`heroScale=0.84`
   - `turnerScale=0.66`、`turnerLeft(150,998)` / `turnerRight(600,998)`、`handOffset=±80,-170`（柴犬前爪实测坐标换算）
   - 开启 `锚点(D)` 可看到红/青/黄十字与实时相位读数，后续替换可灵图生视频只需微调这 6 个数字
3. **占位序列帧 vs 可灵视频**：`scripts/kling_ref_to_spritesheet.py` 把 `assets/raw_kling/hero_ref.png`、`turner_left_ref.png`（纯绿幕定妆图）抠像后做微动效，帧数/尺寸/命名与引擎清单完全一致；可灵绿幕 mp4 到位后放入 `assets/raw_kling/` 并重命名为 `hero_idle.mp4 / hero_jump.mp4 / hero_double.mp4 / hero_trip.mp4 / turner_left.mp4 / turner_right.mp4`，执行 `python3 scripts/kling_to_spritesheet.py --batch` 即覆盖图集（token 消耗前请先用单文件模式 + `--start/--end` 调好区间）。

## 下一步待办（Phase 3/4）

- [ ] 可灵 AI 控制台批量生成 6 条绿幕 mp4（提示词见 `docs/GAME_DESIGN_AND_ART_SPEC.md` 第五节）
- [ ] 跑 `scripts/kling_to_spritesheet.py --batch` 替换占位图集，并重新校准 `GAME_CONFIG.anchors`
- [ ] 可选：放入自定义 `assets/audio/bgm_loop.mp3 / sfx_whoosh.wav / sfx_perfect.wav`
- [ ] 抖音开发者工具：按 `src/platform/DouyinAdapter.js` 填入真实 `adUnitId` 与排行校验接口，生成 `game.json` / `project.config.json`
