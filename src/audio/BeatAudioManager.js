/**
 * 《节奏跳绳王 v2》四档原生定拍音频与喜剧音效管理器（零运行时合成）
 * =====================================================================
 * - 四轨定拍 BGM：stage1(104 BPM) / stage2(120 BPM) / stage3(136 BPM) / fever(148 BPM)
 * - 切段相位对齐：15 跳 / 35 跳升段或进出 Fever 时，按引擎当前节拍相位对齐新轨起播点，PLL 零半拍漂移
 * - Feed 首屏即尝试播放 BGM（符合抖音小站规范：Feed 可见即尝试播 BGM 并尊重宿主静音；浏览器未交互拦截时静默吞错并在首击解锁）
 */

import { STAGE_TRACKS } from '../config/bgmMeta.js';

const SFX_SRC = {
  whoosh: 'assets/audio/sfx_whoosh.mp3',
  slap: 'assets/audio/sfx_slap.mp3',
  cueDouble: 'assets/audio/sfx_cue_double.mp3',
  cueFeint: 'assets/audio/sfx_cue_feint.mp3',
  bonkOuch: 'assets/audio/sfx_bonk_ouch.mp3',
  stageUp: 'assets/audio/sfx_stage_up.mp3',
  crown50: 'assets/audio/sfx_crown_50.mp3',
  shield: 'assets/audio/sfx_shield.mp3',
  trip: 'assets/audio/sfx_trip.mp3',
  notes: [
    'assets/audio/sfx_note_1.mp3', 'assets/audio/sfx_note_2.mp3',
    'assets/audio/sfx_note_3.mp3', 'assets/audio/sfx_note_4.mp3',
    'assets/audio/sfx_note_5.mp3', 'assets/audio/sfx_note_6.mp3',
    'assets/audio/sfx_note_7.mp3', 'assets/audio/sfx_note_8.mp3',
  ],
};

// BGM 为绝对听觉主角（温暖饱满），SFX 全部轻量化退居触感点缀层（低于 BGM 约 12~16dB，绝不喧宾夺主或撞和弦！）
const BGM_VOL = { stage1: 0.60, stage2: 0.64, stage3: 0.68, fever: 0.72 };
const SFX_MASTER_GAIN = 0.38;
// 扬声器音频管线输出延迟微补偿（使画面 phase=0.50 绳擦地 & 角色空中最高点与人耳听到的底鼓瞬态 0ms 同步！）
const AUDIO_OUTPUT_LATENCY_SEC = 0.022;

function safe(fn) { try { fn(); } catch (_) {} }

function createAudioInst(src) {
  let a = null;
  try {
    const dyObj = (typeof window !== 'undefined' && window.dy) || (typeof dy !== 'undefined' ? dy : null);
    if (dyObj && typeof dyObj.createInnerAudioContext === 'function') {
      a = dyObj.createInnerAudioContext();
    }
  } catch (_) { a = null; }
  if (!a) {
    try { a = new Audio(src); } catch (_) { a = null; }
  }
  if (!a) return null;
  safe(() => { a.src = src; });
  safe(() => { if ('volume' in a) a.volume = 1; });
  safe(() => { a.onError && a.onError(() => {}); });
  return a;
}

function seekTo(a, sec = 0) {
  if (!a) return;
  const target = Math.max(0, Number(sec) || 0);
  if (typeof a.seek === 'function') { safe(() => a.seek(target)); return; }
  if (target <= 0.005 && typeof a.stop === 'function') { safe(() => a.stop()); return; }
  safe(() => { a['current' + 'Time'] = target; });
}

export class BeatAudioManager {
  constructor() {
    this.muted = false;
    this.unlocked = false;
    this.bgmWanted = false;
    this.bgmPlaying = false;
    this.activeTrackKey = 'stage1'; // 'stage1' | 'stage2' | 'stage3' | 'fever'
    this.stageTrackKey = 'stage1';  // 非 Fever 时的当前段落轨
    this._poolReady = false;
    this._pageVisible = true;
    this._interruptionBound = false;
    this._resumeAt = { stage1: 0, stage2: 0, stage3: 0, fever: 0 };
    this.perfectStreak = 0;
    this._lastSlapAt = 0;
    this._lastFrenzyAt = 0;

    this.bgmTracks = {};
    this.notePool = [];
    this.sfx = {};
  }

  initPool() {
    if (this._poolReady) return;
    this._poolReady = true;

    for (const key of ['stage1', 'stage2', 'stage3', 'fever']) {
      const cfg = STAGE_TRACKS[key];
      const inst = createAudioInst(cfg.src);
      if (inst) {
        safe(() => { inst.loop = true; });
        safe(() => { inst.autoplay = false; });
        safe(() => { if ('volume' in inst) inst.volume = BGM_VOL[key] || 0.5; });
      }
      this.bgmTracks[key] = inst;
    }

    this.notePool = SFX_SRC.notes.map((src) => ({ a: createAudioInst(src) }));
    for (const [k, src] of Object.entries(SFX_SRC)) {
      if (k === 'notes') continue;
      this.sfx[k] = { a: createAudioInst(src) };
    }

    if (!this._interruptionBound) {
      this._interruptionBound = true;
      safe(() => {
        const dyObj = (typeof window !== 'undefined' && window.dy) || (typeof dy !== 'undefined' ? dy : null);
        if (dyObj && typeof dyObj.onAudioInterruptionBegin === 'function') {
          dyObj.onAudioInterruptionBegin(() => { this._pauseAllBgm(); });
        }
        if (dyObj && typeof dyObj.onAudioInterruptionEnd === 'function') {
          dyObj.onAudioInterruptionEnd(() => { if (this._pageVisible) this.setPageVisible(true); });
        }
      });
    }
  }

  _fire(holder, vol = 0.30) {
    if (!this.unlocked || this.muted) return;
    if (!this._poolReady) this.initPool();
    const a = holder && holder.a;
    if (!a) return;
    const effVol = Math.max(0, Math.min(1, vol * SFX_MASTER_GAIN));
    safe(() => { if ('volume' in a) a.volume = effVol; });
    seekTo(a, 0);
    safe(() => {
      const p = a.play && a.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    });
  }

  unlock() {
    this.unlocked = true;
    if (!this._poolReady) this.initPool();
    if (this.bgmWanted && !this.bgmPlaying && !this.muted && this._pageVisible) {
      this._playTrack(this.activeTrackKey, this._resumeAt[this.activeTrackKey] || 0);
    }
  }

  /** 首屏橱窗柔和起播 104 BPM 舞台曲（让首屏待机律动与 5 大花式跳绳演示 100% 踩在真实乐队鼓点上！） */
  tryShowcaseAutoBgm() {
    if (this.muted || !this._pageVisible) return;
    if (!this._poolReady) this.initPool();
    this.bgmWanted = true;
    this.stageTrackKey = 'stage1';
    this.activeTrackKey = 'stage1';
    const a = this.bgmTracks.stage1;
    if (!a) return;
    safe(() => { a.loop = true; if ('volume' in a) a.volume = BGM_VOL.stage1 * 0.72; });
    if (this.bgmPlaying) return;
    safe(() => {
      const p = a.play && a.play();
      if (p && typeof p.then === 'function') {
        p.then(() => { this.bgmPlaying = true; this.unlocked = true; })
         .catch(() => { this.bgmPlaying = false; });
      } else {
        this.bgmPlaying = true;
      }
    });
  }

  /** Feed 可见即尝试自动起播 104 BPM 舞台曲（尊重静音；若浏览器因未交互拒绝则静默等待首次点击自动恢复） */
  tryFeedAutoBgm() {
    if (this.muted || !this._pageVisible) return;
    if (!this._poolReady) this.initPool();
    this.bgmWanted = true;
    this.stageTrackKey = 'stage1';
    this.activeTrackKey = 'stage1';
    const a = this.bgmTracks.stage1;
    if (!a) return;
    safe(() => { a.loop = true; if ('volume' in a) a.volume = BGM_VOL.stage1 * 0.82; });
    safe(() => {
      const p = a.play && a.play();
      if (p && typeof p.then === 'function') {
        p.then(() => { this.bgmPlaying = true; this.unlocked = true; })
         .catch(() => { this.bgmPlaying = false; });
      } else {
        this.bgmPlaying = true;
      }
    });
  }

  _pauseAllBgm() {
    for (const [k, a] of Object.entries(this.bgmTracks)) {
      if (!a) continue;
      if (k === this.activeTrackKey) {
        safe(() => {
          if (typeof a.currentTime === 'number' && a.currentTime >= 0) this._resumeAt[k] = a.currentTime;
        });
      }
      safe(() => { a.pause && a.pause(); });
    }
    this.bgmPlaying = false;
  }

  _playTrack(key, startSec = 0) {
    if (this.muted || !this._pageVisible) return;
    if (!this._poolReady) this.initPool();
    for (const [k, other] of Object.entries(this.bgmTracks)) {
      if (k !== key && other) safe(() => { other.pause && other.pause(); });
    }
    const a = this.bgmTracks[key];
    this.activeTrackKey = key;
    if (!a) return;
    safe(() => { a.loop = true; if ('volume' in a) a.volume = BGM_VOL[key] || 0.5; });
    seekTo(a, startSec);
    safe(() => {
      const p = a.play && a.play();
      if (p && typeof p.then === 'function') {
        p.then(() => { this.bgmPlaying = true; }).catch(() => { this.bgmPlaying = false; });
      } else {
        this.bgmPlaying = true;
      }
    });
  }

  /** 开新一局：从 Stage 1 (104 BPM) t=0 精准起拍 */
  startBgm(initialStage = 'stage1') {
    this.bgmWanted = true;
    this.perfectStreak = 0;
    this.stageTrackKey = STAGE_TRACKS[initialStage] ? initialStage : 'stage1';
    this.activeTrackKey = this.stageTrackKey;
    this._resumeAt = { stage1: 0, stage2: 0, stage3: 0, fever: 0 };
    if (this.unlocked && !this.muted) {
      this._playTrack(this.activeTrackKey, 0);
    }
  }

  /** 15 跳 / 35 跳 升段切轨：根据引擎当前 phase 对齐新轨起始相位，使 phase=0.50 继续精确踩在新轨整拍底鼓上！ */
  setStageTrack(stageKey, enginePhase = 0.0) {
    if (!STAGE_TRACKS[stageKey] || stageKey === 'fever') return;
    if (this.stageTrackKey === stageKey && this.activeTrackKey === stageKey && this.bgmPlaying) return;
    this.stageTrackKey = stageKey;
    if (this.activeTrackKey === 'fever') return; // Fever 结束时会自动切回最新 stageTrackKey
    const beatSec = STAGE_TRACKS[stageKey].beatSec;
    // targetPhase = (t / beatSec + 0.5) % 1 === enginePhase  =>  t = ((enginePhase - 0.5 + 1) % 1) * beatSec
    const alignedSec = (((enginePhase - 0.5) % 1) + 1) % 1 * beatSec;
    this._resumeAt[stageKey] = alignedSec;
    if (this.bgmWanted && this.unlocked && !this.muted) {
      this._playTrack(stageKey, alignedSec);
    } else {
      this.activeTrackKey = stageKey;
    }
  }

  setFeverMode(active, enginePhase = 0.02) {
    if (active) {
      this.bgmWanted = true;
      this._playTrack('fever', 0);
      this._fire(this.sfx.stageUp, 0.26);
    } else {
      const backKey = this.stageTrackKey || 'stage1';
      const beatSec = STAGE_TRACKS[backKey].beatSec;
      const alignedSec = (((enginePhase - 0.5) % 1) + 1) % 1 * beatSec;
      this._resumeAt[backKey] = alignedSec;
      if (this.bgmWanted && this.unlocked && !this.muted) {
        this._playTrack(backKey, alignedSec);
      } else {
        this.activeTrackKey = backKey;
      }
    }
  }

  stopBgm() {
    this.bgmWanted = false;
    this._pauseAllBgm();
    this._resumeAt = { stage1: 0, stage2: 0, stage3: 0, fever: 0 };
  }

  setMuted(m) {
    this.muted = Boolean(m);
    if (this.muted) {
      this._pauseAllBgm();
    } else if (this.bgmWanted && this._pageVisible) {
      this._playTrack(this.activeTrackKey, this._resumeAt[this.activeTrackKey] || 0);
    }
  }

  setPageVisible(vis) {
    this._pageVisible = Boolean(vis);
    if (!this._pageVisible) {
      this._pauseAllBgm();
    } else if (this.bgmWanted && !this.muted && this.unlocked) {
      this._playTrack(this.activeTrackKey, this._resumeAt[this.activeTrackKey] || 0);
    }
  }

  getBgmCurrentTime() {
    try {
      if (Number.isFinite(this._simT)) return this._simT;
      const a = this.bgmTracks[this.activeTrackKey];
      if (!a || !this.bgmPlaying || this.muted) return null;
      const t = Number(a.currentTime);
      if (!Number.isFinite(t) || t < 0) return null;
      const cfg = STAGE_TRACKS[this.activeTrackKey] || STAGE_TRACKS.stage1;
      const loopDur = cfg.beatSec * 32;
      return loopDur > 0 ? (((t - AUDIO_OUTPUT_LATENCY_SEC) % loopDur) + loopDur) % loopDur : Math.max(0, t - AUDIO_OUTPUT_LATENCY_SEC);
    } catch (_) { return null; }
  }

  getActiveBgmBpm() {
    return (STAGE_TRACKS[this.activeTrackKey] || STAGE_TRACKS.stage1).bpm;
  }

  // ────────────────────────── SFX（轻柔触感点缀，绝不干扰 BGM 旋律与律动） ──────────────────────────
  playBeatCue(info = {}) {
    // 常规跳不每拍喷射破风噪点以免掩蔽 BGM 乐器；仅在花式特殊绳圈来临前给出轻巧灵动的节奏预告！
    if (info.ropeMode === 'double' || info.ropeMode === 'hayabusa') {
      this._fire(this.sfx.cueDouble, 0.36);
    } else if (info.ropeMode === 'feint') {
      this._fire(this.sfx.cueFeint, 0.36);
    } else if (info.ropeMode === 'crisscross') {
      this._fire(this.sfx.whoosh, 0.24);
    }
  }

  playFloorSlap(vol = 0.22) {
    const now = performance.now();
    if (now - this._lastSlapAt < 110) return;
    this._lastSlapAt = now;
    this._fire(this.sfx.slap, Math.min(0.26, vol));
  }

  playJudge(ev = {}) {
    const tag = ev.tag;
    if (tag === 'PERFECT' || tag === 'DOUBLE' || tag === 'FEINT' || tag === 'CROSS' || tag === 'HAYABUSA') {
      this.perfectStreak += 1;
      const idx = (this.perfectStreak - 1) % 8;
      this._fire(this.notePool[idx], (tag === 'HAYABUSA' || tag === 'DOUBLE') ? 0.38 : 0.30);
      return;
    }
    if (tag === 'GREAT' || tag === 'CLOSE') {
      this.perfectStreak = 0;
      this._fire(this.notePool[0], 0.18);
      return;
    }
    if (tag === 'FRENZY') {
      const now = performance.now();
      if (now - this._lastFrenzyAt < 95) return;
      this._lastFrenzyAt = now;
      const idx = ((ev.combo || 1) - 1) % 8;
      this._fire(this.notePool[(idx + 8) % 8], 0.20);
    }
  }

  playBonkOuch() { this.perfectStreak = 0; this._fire(this.sfx.bonkOuch, 0.44); }
  playStageUp() { this._fire(this.sfx.stageUp, 0.38); }
  playCrown50() { this._fire(this.sfx.crown50, 0.44); }
  playShield() { this._fire(this.sfx.shield, 0.34); }
  playTrip() { this.perfectStreak = 0; this._fire(this.sfx.trip, 0.48); }
  playTone() { this._fire(this.notePool[3] || this.notePool[0], 0.24); }
}
