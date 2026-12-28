# BGM 音乐溯源与授权说明（AI 原创）

## 一、结论（供平台审查 / 投稿声明引用）

`assets/audio/bgm_main.mp3` 与 `assets/audio/bgm_fever.mp3` 为 **AI 原生生成的原创纯音乐**，具体溯源如下：

| 项目 | 说明 |
| --- | --- |
| 生成时间 | 2026-12-28 |
| 生成方式 | Gemini（Lyria 3）音乐模型原生生成 |
| 曲目性质 | 104 BPM 无歌词原创纯音乐（Instrumental） |
| 版权属性 | **非二创、无人声分离、无第三方版权采样**，属全新原创作品 |
| 原始产出 | `assets/audio_raw/bgm_main_raw.mp3`、`assets/audio_raw/bgm_fever_raw.mp3` |
| 成片处理 | 经 `scripts/prepare_104bpm_bgp.py`（实际文件名 `prepare_104bpm_bgm.py`）零变速 32 拍无缝裁剪为 `bgm_main.mp3` / `bgm_fever.mp3` |

## 二、完整产出流水线

1. **生成**：通过 Gemini（Lyria 3）以文字 Prompt 原生生成两首 104 BPM 纯音乐（主律动曲 + Fever 高潮曲），无任何现成歌曲作为底料（无去人声工序、无采样）。
2. **原始文件**：保存在 `assets/audio_raw/`（`bgm_main_raw.mp3`、`bgm_fever_raw.mp3`）。
3. **定拍裁剪**：由 `scripts/prepare_104bpm_bgm.py` 做零变速（不改变音高/速度）的 32 拍整拍裁剪与响度归一（loudnorm），产出可直接无缝循环的成片：
   - `bgm_main.mp3`：18.4615s，32 拍，等功率循环，loudnorm -14 LUFS；
   - `bgm_fever.mp3`：同规格 Fever 段。
4. **元数据引用**：`src/config/bgmMeta.js` 中 `BGM_BPM = 104`，与成片严格锁拍。

## 三、合规声明（投稿时建议附上）

- 本作品全部音乐为 AI 原生生成的原创纯音乐，未使用任何第三方版权作品进行二创、翻录、去人声或采样。
- 投稿简介建议主动声明「部分素材由 AI 生成」，并可在平台勾选 AI 生成内容标注。

## 四、历史版本备注（供追溯）

- 更早版本曾使用基于「AI 去人声原曲」的 BGM（120 BPM 时代），该曲目因来源与授权记录不全、且属二创高风险素材，已于 v0.1.3 起替换为上述 AI 原生原创曲目。旧的去人声曲目**不再使用、不再随包发布**。
