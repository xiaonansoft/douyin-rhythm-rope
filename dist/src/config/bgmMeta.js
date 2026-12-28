/**
 * 《节奏跳绳王》BGM 元信息（v0.1.3）
 * 原生 104 BPM 纯音乐（bgm_main.mp3 / bgm_fever.mp3）：零变速裁剪 32 拍 = 18.4615s，首尾 25ms 等功率交叉淡化。
 * 引擎以 BGM_BPM 为基准节奏（前 3 跳 88 BPM 轻缓起步，第 4 跳起 104 BPM 主律动）。
 */
export const BGM_BPM = 104;
export const BGM_BEAT_SEC = 60 / BGM_BPM;          // 0.576923s
export const BGM_BAR_SEC = 4 * BGM_BEAT_SEC;       // 2.307692s
export const BGM_LOOP_BEATS = 32;                  // 8 小节
export const BGM_LOOP_SEC = BGM_LOOP_BEATS * BGM_BEAT_SEC;  // 18.461538s
export const BGM_FILES = {
  main: 'assets/audio/bgm_main.mp3',
  fever: 'assets/audio/bgm_fever.mp3',
};
