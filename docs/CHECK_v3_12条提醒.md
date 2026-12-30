# 抖音小站 v3 包校验提醒治理报告（12 条 → 2 条说明性提示 / 0 重复资源）

- **校验命令**：`douyin-interact-bridge-cli pack dist --json`（目录：`dist/`）
- **治理后结果**：✔ 校验通过，**0 错误 / 2 条提醒（均为 `dy.vibrate*` 预览环境空实现说明）**
- **Canvas 2D 专项**：`扫描 4 个 Canvas 2D 文件，发现 0 个错误、0 条提醒`
- **重复资源**：**0 组**（治理前为 2 组）
- **离屏画布分配 (`canvas_churn`)**：Feed 采样 154 帧 `created: 0`，详情采样 187 帧 `created: 0`
- **工程**：节奏跳绳王：50跳大试炼（`feat/v3-viral-social-gauntlet`）
- **包体**：ZIP 3.47 MiB（3,639,067 bytes，47 个文件），iOS 高性能 `true`，高性能+ `true`
- **历史草稿关联**：保留 `dist/.douyin-interact-bridge-cli/state.json`（任务 `7724790845664332571`）
- **治理时间**：2026-12-30

## 治理前后对比总览

| 类别 | 治理前 | 治理后 | 处理方式 |
|---|---|---|---|
| 重复资源 (`duplicate_resources`) | 2 组（`sfx_overtake` / `sfx_stage_up` / `sfx_fever_start` 同内容） | **0 组** | `scripts/build_v2_audio.py` 为里程碑、升段、Fever 开启与 50 跳通关分别编配独立真乐队和声与铜管织体，23 个 MP3 SHA-256 100% 唯一 |
| `#1` `h5.local-storage` (`i18n.js`) | 2 处提醒 | **0 处（已清零）** | 用 `@WEB_ONLY` 包裹网页端语言缓存；`sync_dist.mjs` 导出抖音小站目录时自动剥离（小站固定简体中文） |
| `#2` `h5.local-storage` (`DouBridgeStore.js`) | 2 处提醒 | **0 处（已清零）** | 用 `@WEB_ONLY` 包裹浏览器回退存储；小站包 100% 纯走 `dy.loadArchive()` / `dy.saveArchive()` 云存档 |
| `#3` `h5.legacy-sdk` | 1 处提醒 | **0 处（已清零）** | 移除 `index.html` 旧版 `<meta name="openplay-orientation">` 与 `feed.js` 注释中的旧标识触发词，统一采用 `dy` SDK 3.0 |
| `#4~#5` `canvas2d.review-gradient-fill-opacity` | 6 处提醒 | **0 处（已清零）** | 移除全部半透明填充后的 `CanvasGradient`，彻底根除 Android/iOS 原生 2D 宿主 `globalAlpha` 透明度继承隐患 |
| `#6~#8` `perf.canvas2d-per-frame-gradient` | 16 处提醒 | **0 处（已清零）** | 将 `RhythmRopeEngine.js`、`SharedSession.js`、`feed.js`、`detail.js` 全部每帧渐变升级为零分配赛璐璐双色高光胶囊与同心柔光矢量 |
| `#9~#10` `api.escape` (`document.createElement`) | 2 处提醒 | **0 处（已清零）** | 移除 `_warmup` 1×1 画布与 `_getFeverBackdrop` 运行时离屏画布，并将隐藏角色剪影预烘焙为 `assets/ui/secret_sil_v2.png`（31 KB） |
| `#11~#12` `api.ignored` (`dy.vibrateShort` / `dy.vibrateLong`) | 2 处说明提醒 | **保留 2 处（官方预期说明）** | CLI 对震动接口的静态提示（「预览空实现不代表真机支持」），代码中已完整保留 `typeof window.dy.vibrate* === 'function'` 探测与 `try/catch` 降级 |

## 实证与无头自检结果

1. **独立 Web / X 跨机型实证门禁（`scripts/verify_v2_empirical.mjs`）**：`ALL_V2_EMPIRICAL_GATES_PASSED`（5 款机型视口、480 组握柄零脱手拓扑、4 款武器独立 Fever 主题舞台像素断言、100 跳 6 盲盒零溢出全部通过）。
2. **抖音小站双 DPR 真实触控无头自检（`--dpr both --actions`）**：DPR 1 与 DPR 2 下 `startup: passed`、`round_trip: passed`、`actions: passed`（覆盖 Feed 点击接管 → 底部自绘主入口进详情 → 详情起跳判定 → 返回 Feed 二次进详情）。
3. **独立详情冷启动无头自检（`--scene detail --dpr 2`）**：`startup: passed`、`stability: passed`、`scene_7001_mode: explicit`（41 ms）。
