# 节奏跳绳王 · Rhythm Rope

抖音小站互动内容（Canvas 2D，竖屏）：潮玩橱窗选人 × 104 BPM 锁拍单指跳绳 × 盲盒解锁。

## 两套工程的关系（必读）

| 工程 | 路径 | 用途 |
| --- | --- | --- |
| 主工程（本仓库） | `douyin-rhythm-rope/`，`src/` 与 `dist/src/` 同步 | GitHub / 在线 H5 浏览器版，QA 基准 |
| 小站版（发布源） | `WorkBuddy/.../rhythm-rope-site/` | 抖音小站 CLI `check / preview / upload` 的输入，**所有修改先改这里** |

同步：`python3 WorkBuddy/.../.workbuddy/sync_site_to_proj.py`（以小站版为准写回 `src/` 与 `dist/src/`）。
脚本会剥离小站专属代码（`DY_READY` / `createDyRuntime` / rAF 暂停机制），并在结束时自检主工程 `main.js` 是否还有小站专属符号，失败时退出码为 2。
音频管理器与 `bgmMeta.js` 两边内容一致，也由脚本同步。

## 目录

```text
src/
├── main.js                     # 场景状态机（showcase / playing / gameover / poster / 盲盒）、HUD、输入路由
├── game/RhythmRopeEngine.js    # 节拍引擎：绳相位 + PLL 锁拍、判定、跳跃物理、Fever、渲染
├── audio/BeatAudioManager.js   # 静态 MP3 播放（小站禁止运行时合成）；双轨 BGM + SFX 池
├── config/bgmMeta.js           # BGM_BPM=104、32 拍 18.4615s 无缝循环
└── platform/DouBridgeStore.js  # 云存档（dy.loadArchive/saveArchive）+ 本地缓存回退、解锁表
小站版额外有 platform/DySiteRuntime.js（安全区 / 生命周期 / 触摸 / 字体）
scripts/
├── qa_iphone_matrix.mjs        # 5 机型视口矩阵 + PLL/双摇/紫绳/盲盒/存档/待机断言
├── prepare_104bpm_bgm.py       # BGM 切拍管线
└── kling_to_spritesheet.py     # 可灵绿幕视频 → 透明序列帧图集（注意：--batch 会覆盖全部同名图集）
```

## 本地运行与 QA

```bash
python3 -m http.server 8093            # 主工程根目录
# 小站版另起 8094（QA 的 IDLE-site 用例会访问）
node scripts/qa_iphone_matrix.mjs http://127.0.0.1:8093
```

## 小站发布前验收（抖音小站 CLI）

```bash
douyin-interact-bridge-cli check   <rhythm-rope-site> --json
douyin-interact-bridge-cli preview <rhythm-rope-site> --json --no-open --port 0 --selftest-browser auto --dpr both --actions <用例.json>
douyin-interact-bridge-cli preview <rhythm-rope-site> --json --no-open --port 0 --selftest-browser auto --scene detail
```

## 关键规则（防返工）

1. **Feed 合规**：Feed 只允许独立单击。Feed 局走 `feedSafe` 规则集（只有普通绳，没有金绳二连点、Fever 狂点和 ×2 倍率），盲盒开箱仪式和海报留到详情页。进详情只走平台主按钮（`customDetailEntryButton:false`），代码里不调用进详情、原生按钮或原生 Toast 接口。
2. **锁拍**：绳相位由 `performance.now` 推进，PLL 对齐 BGM `currentTime`（真机读数会外推）。误差在 25~160ms 时软校正，持续超过 160ms 时在回摆段硬重锁。Fever 结束后主曲从半拍起播，与引擎 phase≈0.02 对齐。
3. **绳子由引擎实时绘制**，可灵视频里不生成跳绳；角色视频必须是纯绿幕、无投影。
4. **小站产物禁止**：`shadowBlur`（≥3 处会被阻断）、`ctx.clip`、WebAudio 合成、`localStorage` 作为唯一存档。

版本记录与评审结论见 `docs/REVIEW_v0.1.4.md`。
