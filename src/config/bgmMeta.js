/**
 * 《节奏跳绳王 v2》多档原生定拍 BGM 元数据（真拍点铁律）
 * ======================================================
 * 所有音轨均由 scripts/build_v2_audio.py 原生零变速合成（44.1kHz 立体声 MP3，8 小节 32 拍无缝循环），
 * 每一整拍 t = k * (60 / bpm) 锚定清晰四四拍底鼓，杜绝旧版「104 BPM 曲配 88 BPM 绳」的开局错拍。
 *
 * 三段 50 跳封神试炼 + 无尽冲榜曲线：
 *   - 热身起步（第 1~3 跳）：播放 Stage 1 (104 BPM)，绳速走 0.5x 分频（两拍一摇 = 52 等效 BPM，1.1538s/圈），100% 踩在偶数重拍底鼓上！
 *   - Stage 1 · 热身试炼（第 4~15 跳）：104 BPM（1 拍 1 摇 = 0.5769s/圈）
 *   - Stage 2 · 疾风进阶（第 16~35 跳）：120 BPM（1 拍 1 摇 = 0.5000s/圈，解锁金绳双摇 & 急停假动作绳）
 *   - Stage 3 · 封神冲刺（第 36~50 跳 & 50+ 无尽）：136 BPM（1 拍 1 摇 = 0.4412s/圈，霓虹夜祭全开）
 *   - Fever 暴走（能量蓄满 6 秒）：与当前段落**同速分层混音**（104 / 120 / 136 BPM 零变速，叠满铜管小号+16分铃鼓！），卡拍纯打击乐拍手解压狂欢
 */

export const STAGE_TRACKS = {
  stage1: {
    id: 'stage1',
    title: 'STAGE 1 · 热身试炼',
    bpm: 104,
    beatSec: 60 / 104,
    bars: 8,
    beats: 32,
    src: 'assets/audio/bgm_stage1_104.mp3',
    minClears: 0,
    targetClears: 15,
    accent: '#00F5D4',
  },
  stage2: {
    id: 'stage2',
    title: 'STAGE 2 · 疾风进阶',
    bpm: 120,
    beatSec: 60 / 120,
    bars: 8,
    beats: 32,
    src: 'assets/audio/bgm_stage2_120.mp3',
    minClears: 15,
    targetClears: 35,
    accent: '#FFD166',
  },
  stage3: {
    id: 'stage3',
    title: 'STAGE 3 · 50跳封神冲刺',
    bpm: 136,
    beatSec: 60 / 136,
    bars: 8,
    beats: 32,
    src: 'assets/audio/bgm_stage3_136.mp3',
    minClears: 35,
    targetClears: 50,
    accent: '#FF5E7E',
  },
  fever1: {
    id: 'fever1',
    title: 'FEVER · 同速狂欢 (104)',
    bpm: 104,
    beatSec: 60 / 104,
    bars: 4,
    beats: 16,
    src: 'assets/audio/bgm_fever_104.mp3',
    accent: '#38BDF8',
  },
  fever2: {
    id: 'fever2',
    title: 'FEVER · 同速狂欢 (120)',
    bpm: 120,
    beatSec: 60 / 120,
    bars: 4,
    beats: 16,
    src: 'assets/audio/bgm_fever_120.mp3',
    accent: '#38BDF8',
  },
  fever3: {
    id: 'fever3',
    title: 'FEVER · 同速狂欢 (136)',
    bpm: 136,
    beatSec: 60 / 136,
    bars: 4,
    beats: 16,
    src: 'assets/audio/bgm_fever_136.mp3',
    accent: '#38BDF8',
  },
};

export const FEVER_FOR_STAGE = {
  stage1: 'fever1',
  stage2: 'fever2',
  stage3: 'fever3',
};

export function isFeverKey(k) {
  return k === 'fever1' || k === 'fever2' || k === 'fever3';
}

export const BGM_BPM = STAGE_TRACKS.stage1.bpm;
export const BGM_BEAT_SEC = STAGE_TRACKS.stage1.beatSec;
export const TRIAL_GOAL_FEED = 15;     // Feed 推荐流：15 跳极速通关试炼
export const TRIAL_GOAL_DETAIL = 50;   // 详情页完整版：50 跳三段封神试炼（满 50 后无缝进无尽魔王段）

export const BGM_FILES = {
  stage1: STAGE_TRACKS.stage1.src,
  stage2: STAGE_TRACKS.stage2.src,
  stage3: STAGE_TRACKS.stage3.src,
  fever1: STAGE_TRACKS.fever1.src,
  fever2: STAGE_TRACKS.fever2.src,
  fever3: STAGE_TRACKS.fever3.src,
  // 兼容旧字段别名
  main: STAGE_TRACKS.stage1.src,
};

/** 根据当前累计过绳次数返回所属段落配置（Feed 超过 15 跳继续挑战同样享受 120/136 BPM 递进高潮！） */
export function resolveStageForClears(clears = 0) {
  if (clears >= 35) return STAGE_TRACKS.stage3;
  if (clears >= 15) return STAGE_TRACKS.stage2;
  return STAGE_TRACKS.stage1;
}
