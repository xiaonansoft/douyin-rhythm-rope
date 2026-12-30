/**
 * 《跳绳大试炼 50！ v2》统一母带无缝演进与拍点量化协调音频管理器（零运行时合成）
 * =================================================================================
 * 核心声学设计（彻底消除“突然换歌的割裂感”与“音效各响各的不协调感”）：
 *   1. 全程同一首歌、同一 D 大调 (0.0 半音零变调)：四轨 BGM (104/120/136/148 BPM) 严格共享同一 16 拍 (4 小节) 和声循环；
 *   2. 16 拍乐句同相定位 + 420ms 等功率平滑交叉淡化 (_transitionToTrack)：
 *      升段或进出 Fever 时，精准计算当前处于 4 小节和声循环的第几拍，无缝衔接到新轨的同一小节同一和弦位置并做平滑淡入淡出，绝不断句、绝不跳回开头！
 *   3. 拍点量化泛音绽放 (Beat-Quantized Harmonic Bloom)：
 *      玩家按键瞬间仅给出极轻柔的 24ms 指尖细绳微触感；真正的 D6/9 同混响电钢/颤音琴和弦泛音严格锁定在 phase=0.50 底鼓正拍绽放，
 *      即使手指早按/晚按 ±55ms 也绝不产生错拍双响 (Flam)，让每一次跳跃都像原曲钢琴师亲手弹出的高音伴奏！
 */

import { STAGE_TRACKS } from '../config/bgmMeta.js';

const SFX_SRC = {
  whoosh: 'assets/audio/sfx_whoosh.mp3',
  slap: 'assets/audio/sfx_slap.mp3',
  cueDouble: 'assets/audio/sfx_cue_double.mp3',
  cueFeint: 'assets/audio/sfx_cue_feint.mp3',
  bonkOuch: 'assets/audio/sfx_bonk_ouch.mp3',
  stageUp: 'assets/audio/sfx_stage_up.mp3',
  overtake: 'assets/audio/sfx_overtake.mp3',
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

/**
 * bgm_main_raw (D Major) 实测 4 小节 (16 拍) 循环和弦内音矩阵
 * 对应 sfx_note_1..8 = ['A5', 'B5', 'D6', 'E6', 'F#6', 'A6', 'B6', 'D7'] (下标 0..7)
 */
export const BAR_CHORD_NOTE_POOLS = [
  [0, 2, 3, 4, 5, 7],    // Bar 0 / Bar 4: A5, D6, E6, F#6, A6, D7
  [0, 1, 2, 3, 4, 5, 6], // Bar 1 / Bar 5: A5, B5, D6, E6, F#6, A6, B6
  [1, 2, 3, 4, 5, 6, 7], // Bar 2 / Bar 6: B5, D6, E6, F#6, A6, B6, D7
  [0, 1, 3, 4, 5, 6],    // Bar 3 / Bar 7 (A和弦): 剔除 D6(2)/D7(7) 避开 C# 半音摩擦，100% 丝滑协和！
  [0, 2, 3, 4, 5, 7],
  [0, 1, 2, 3, 4, 5, 6],
  [1, 2, 3, 4, 5, 6, 7],
  [0, 1, 3, 4, 5, 6],
];

const COMBO_CHEER_MILESTONES = new Set([8, 20, 30, 42]);

// BGM 温暖饱满稳居主角；SFX 柔和嵌入混音内部 (-10dB)，与原曲同混响水乳交融
const BGM_VOL = { stage1: 0.62, stage2: 0.65, stage3: 0.68, fever: 0.72 };
const SFX_MASTER_GAIN = 0.42;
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
    this.activeTrackKey = 'stage1';
    this.stageTrackKey = 'stage1';
    this._poolReady = false;
    this._pageVisible = true;
    this._interruptionBound = false;
    this._resumeAt = { stage1: 0, stage2: 0, stage3: 0, fever: 0 };
    this.perfectStreak = 0;
    this.comboLevel = 0;
    this._harmonyTimer = null;
    this._xfadeTimer = null;
    this._pendingBeatHarmony = null;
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
        safe(() => { if ('volume' in inst) inst.volume = BGM_VOL[key] || 0.62; });
      }
      this.bgmTracks[key] = inst;
    }

    this.notePool = SFX_SRC.notes.map((src) => ({
      voices: [createAudioInst(src), createAudioInst(src)],
      cursor: 0,
    }));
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

  _clearCrossfade() {
    if (this._xfadeTimer) {
      clearInterval(this._xfadeTimer);
      this._xfadeTimer = null;
    }
  }

  _fire(holder, vol = 0.30) {
    if (!this.unlocked || this.muted) return;
    if (!this._poolReady) this.initPool();
    if (!holder) return;
    let a = holder.a || null;
    if (Array.isArray(holder.voices) && holder.voices.length > 0) {
      const idx = (holder.cursor || 0) % holder.voices.length;
      holder.cursor = (idx + 1) % holder.voices.length;
      a = holder.voices[idx] || holder.voices[0];
    }
    if (!a) return;
    const effVol = Math.max(0, Math.min(1, vol * SFX_MASTER_GAIN));
    safe(() => { if ('volume' in a) a.volume = effVol; });
    seekTo(a, 0);
    safe(() => {
      const p = a.play && a.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    });
  }

  _targetBgmVol(key, combo = this.comboLevel) {
    const base = BGM_VOL[key] || 0.62;
    const lift = 0.95 + 0.10 * Math.min(1, Math.max(0, combo) / 24);
    return Math.min(0.80, base * lift);
  }

  _syncBgmExcitementVolume(combo = 0) {
    this.comboLevel = Math.max(0, Number(combo) || 0);
    if (this._xfadeTimer) return; // 交叉淡化期间由淡化器接管平滑音量
    const a = this.bgmTracks[this.activeTrackKey];
    if (!a || !this.bgmPlaying || this.muted) return;
    const targetVol = this._targetBgmVol(this.activeTrackKey, this.comboLevel);
    safe(() => { if ('volume' in a) a.volume = targetVol; });
  }

  getActiveBarIndex() {
    const t = this.getBgmCurrentTime();
    const cfg = STAGE_TRACKS[this.activeTrackKey] || STAGE_TRACKS.stage1;
    if (t == null || !cfg || !cfg.beatSec) return 0;
    return Math.floor(t / (cfg.beatSec * 4)) % 8;
  }

  _pickChordEscalatedNote(combo = 1) {
    const barIdx = this.getActiveBarIndex();
    const pool = BAR_CHORD_NOTE_POOLS[barIdx] || BAR_CHORD_NOTE_POOLS[0];
    const len = pool.length;
    const c = Math.max(1, Number(combo) || 1);
    const maxTier = Math.max(0, len - 3);
    const tier = Math.min(maxTier, Math.floor((c - 1) / 3));
    const arpStep = (c - 1) % 3;
    const poolPos = Math.min(len - 1, tier + arpStep);
    const harmonyPos = Math.min(len - 1, poolPos + 2);
    return {
      barIdx,
      noteIdx: pool[poolPos],
      harmonyIdx: pool[harmonyPos],
      topIdx: pool[len - 1],
      tierRatio: maxTier > 0 ? tier / maxTier : 1,
    };
  }

  unlock() {
    this.unlocked = true;
    if (!this._poolReady) this.initPool();
    if (this.bgmWanted && !this.bgmPlaying && !this.muted && this._pageVisible) {
      this._playTrackImmediate(this.activeTrackKey, this._resumeAt[this.activeTrackKey] || 0);
    }
  }

  tryShowcaseAutoBgm() {
    if (this.muted || !this._pageVisible) return;
    if (!this._poolReady) this.initPool();
    this.bgmWanted = true;
    this.stageTrackKey = 'stage1';
    this.activeTrackKey = 'stage1';
    const a = this.bgmTracks.stage1;
    if (!a) return;
    safe(() => { a.loop = true; if ('volume' in a) a.volume = BGM_VOL.stage1 * 0.76; });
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

  tryFeedAutoBgm() {
    if (this.muted || !this._pageVisible) return;
    if (!this._poolReady) this.initPool();
    this.bgmWanted = true;
    this.stageTrackKey = 'stage1';
    this.activeTrackKey = 'stage1';
    const a = this.bgmTracks.stage1;
    if (!a) return;
    safe(() => { a.loop = true; if ('volume' in a) a.volume = BGM_VOL.stage1 * 0.85; });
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
    this._clearCrossfade();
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

  _playTrackImmediate(key, startSec = 0) {
    this._clearCrossfade();
    if (this.muted || !this._pageVisible) return;
    if (!this._poolReady) this.initPool();
    for (const [k, other] of Object.entries(this.bgmTracks)) {
      if (k !== key && other) safe(() => { other.pause && other.pause(); });
    }
    const a = this.bgmTracks[key];
    this.activeTrackKey = key;
    if (!a) return;
    const vol = this._targetBgmVol(key);
    safe(() => { a.loop = true; if ('volume' in a) a.volume = vol; });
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

  /**
   * 16 拍同和弦乐句定位 + 420ms 等功率平滑交叉淡化切轨：
   * 保证从 Stage 1 -> Stage 2 -> Stage 3 -> Fever 进出时，旋律、和弦、拍位 100% 连续不断裂！
   */
  _transitionToTrack(nextKey, enginePhase = 0.5, preferSecondHalf = false) {
    if (!STAGE_TRACKS[nextKey]) return;
    if (!this._poolReady) this.initPool();

    const prevKey = this.activeTrackKey;
    const prevCfg = STAGE_TRACKS[prevKey] || STAGE_TRACKS.stage1;
    const nextCfg = STAGE_TRACKS[nextKey];
    const prevAudio = this.bgmTracks[prevKey];
    const nextAudio = this.bgmTracks[nextKey];

    // 计算当前在 16 拍 (4 小节) 和声循环中的精确拍位，并微对齐到当前引擎相位
    const wantFrac = (((enginePhase - 0.5) % 1) + 1) % 1;
    let alignedBeats = wantFrac;
    if (prevAudio && this.bgmPlaying) {
      let curT = 0;
      safe(() => { if (typeof prevAudio.currentTime === 'number' && prevAudio.currentTime >= 0) curT = prevAudio.currentTime; });
      const rawBeats = curT / prevCfg.beatSec;
      const curFrac = rawBeats - Math.floor(rawBeats);
      let d = wantFrac - curFrac;
      if (d > 0.5) d -= 1;
      if (d < -0.5) d += 1;
      alignedBeats = (((rawBeats + d) % 16) + 16) % 16;
    }
    const halfOffsetBeats = preferSecondHalf ? 16 : 0;
    const startSec = ((halfOffsetBeats + alignedBeats) % 32) * nextCfg.beatSec;
    this._resumeAt[nextKey] = startSec;

    if (!this.bgmWanted || !this.unlocked || this.muted || !this._pageVisible || !nextAudio) {
      this.activeTrackKey = nextKey;
      return;
    }

    if (!prevAudio || prevKey === nextKey || !this.bgmPlaying) {
      this._playTrackImmediate(nextKey, startSec);
      return;
    }

    // 停掉除 prevKey / nextKey 外的其余轨道
    this._clearCrossfade();
    for (const [k, other] of Object.entries(this.bgmTracks)) {
      if (k !== prevKey && k !== nextKey && other) safe(() => { other.pause && other.pause(); });
    }

    let prevStartVol = BGM_VOL[prevKey] || 0.62;
    safe(() => { if (typeof prevAudio.volume === 'number' && prevAudio.volume > 0.02) prevStartVol = prevAudio.volume; });
    const nextTargetVol = this._targetBgmVol(nextKey);

    this.activeTrackKey = nextKey;
    safe(() => { nextAudio.loop = true; if ('volume' in nextAudio) nextAudio.volume = 0.01; });
    seekTo(nextAudio, startSec);
    safe(() => {
      const p = nextAudio.play && nextAudio.play();
      if (p && typeof p.then === 'function') {
        p.then(() => { this.bgmPlaying = true; }).catch(() => {});
      } else {
        this.bgmPlaying = true;
      }
    });

    const steps = 16;
    let step = 0;
    this._xfadeTimer = setInterval(() => {
      step += 1;
      const u = Math.min(1, step / steps);
      const fadeOut = Math.cos(u * Math.PI * 0.5) * prevStartVol;
      const fadeIn = Math.sin(u * Math.PI * 0.5) * nextTargetVol;
      safe(() => { if ('volume' in prevAudio) prevAudio.volume = Math.max(0, fadeOut); });
      safe(() => { if ('volume' in nextAudio) nextAudio.volume = Math.min(1, fadeIn); });
      if (step >= steps) {
        this._clearCrossfade();
        safe(() => { prevAudio.pause && prevAudio.pause(); });
        safe(() => { if ('volume' in prevAudio) prevAudio.volume = BGM_VOL[prevKey] || 0.62; });
      }
    }, 26); // 16 * 26ms ≈ 416ms 丝滑等功率交叉淡化
  }

  startBgm(initialStage = 'stage1') {
    this.bgmWanted = true;
    this.perfectStreak = 0;
    this.comboLevel = 0;
    this._pendingBeatHarmony = null;
    const nextKey = STAGE_TRACKS[initialStage] ? initialStage : 'stage1';
    this.stageTrackKey = nextKey;
    // 若首屏/Feed 已在播同一首 stage1，不硬重置回 0 秒打断旋律，直接平滑抬升到局内音量无缝开跳！
    if (this.unlocked && !this.muted && this.bgmPlaying && this.activeTrackKey === nextKey && this.bgmTracks[nextKey]) {
      this._syncBgmExcitementVolume(0);
      return;
    }
    this.activeTrackKey = nextKey;
    this._resumeAt = { stage1: 0, stage2: 0, stage3: 0, fever: 0 };
    if (this.unlocked && !this.muted) {
      this._playTrackImmediate(this.activeTrackKey, 0);
    }
  }

  setStageTrack(stageKey, enginePhase = 0.5) {
    if (!STAGE_TRACKS[stageKey] || stageKey === 'fever') return;
    if (this.stageTrackKey === stageKey && this.activeTrackKey === stageKey && this.bgmPlaying) return;
    this.stageTrackKey = stageKey;
    if (this.activeTrackKey === 'fever') return;
    // 升入 Stage 2 时优先切入后半段副歌旋律区 (Beats 16..32)，让升段瞬间在同一和弦上自然绽放副歌主奏！
    this._transitionToTrack(stageKey, enginePhase, stageKey === 'stage2');
  }

  setFeverMode(active, enginePhase = 0.5) {
    if (active) {
      this.bgmWanted = true;
      this._transitionToTrack('fever', enginePhase, false);
      this._fire(this.sfx.stageUp, 0.30);
    } else {
      const backKey = this.stageTrackKey || 'stage1';
      this._transitionToTrack(backKey, enginePhase, backKey === 'stage2');
    }
  }

  stopBgm() {
    this.bgmWanted = false;
    this._pendingBeatHarmony = null;
    this._pauseAllBgm();
    this._resumeAt = { stage1: 0, stage2: 0, stage3: 0, fever: 0 };
  }

  setMuted(m) {
    this.muted = Boolean(m);
    if (this.muted) {
      this._pauseAllBgm();
    } else if (this.bgmWanted && this._pageVisible) {
      this._playTrackImmediate(this.activeTrackKey, this._resumeAt[this.activeTrackKey] || 0);
    }
  }

  setPageVisible(vis) {
    this._pageVisible = Boolean(vis);
    if (!this._pageVisible) {
      this._pauseAllBgm();
    } else if (this.bgmWanted && !this.muted && this.unlocked) {
      this._playTrackImmediate(this.activeTrackKey, this._resumeAt[this.activeTrackKey] || 0);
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

  // ────────────────────────── 拍点量化协调音效层（零白噪刷屏、零错拍双响、同调同空间泛音） ──────────────────────────
  playBeatCue(info = {}) {
    // 常规跳保持纯净呼吸，不每拍播放破风杂音；仅在特殊花式动作来临前给出柔和同调预告！
    if (info.ropeMode === 'double' || info.ropeMode === 'hayabusa') {
      this._fire(this.sfx.cueDouble, 0.42);
    } else if (info.ropeMode === 'feint') {
      this._fire(this.sfx.cueFeint, 0.34);
    } else if (info.ropeMode === 'crisscross') {
      this._fire(this.sfx.whoosh, 0.24);
    }
  }

  _scheduleHarmonyNote(noteIdx, vol, delayMs = 48) {
    if (this._harmonyTimer) clearTimeout(this._harmonyTimer);
    this._harmonyTimer = setTimeout(() => {
      this._harmonyTimer = null;
      this._fire(this.notePool[noteIdx], vol);
    }, delayMs);
  }

  _emitChordHarmonyForClear(ev) {
    const { tag, combo, isFever } = ev;
    const pick = this._pickChordEscalatedNote(combo);
    if (tag === 'CLOSE') return;
    const baseVol = tag === 'GREAT' ? 0.28 : 0.40;
    const climb = 0.06 * pick.tierRatio;
    this._fire(this.notePool[pick.noteIdx], Math.min(0.50, baseVol + climb));

    if ((tag === 'CROSS' || tag === 'FEINT') && pick.harmonyIdx !== pick.noteIdx) {
      this._scheduleHarmonyNote(pick.harmonyIdx, 0.28, 48);
    }
    if (!isFever && COMBO_CHEER_MILESTONES.has(combo)) {
      this._fire(this.sfx.overtake, 0.44);
    }
  }

  /** 正拍底鼓瞬态 (phase=0.495)：若本跳已提前起跳，在此刻 0.0ms 对齐底鼓绽放 D6/9 和弦泛音！ */
  playFloorSlap(vol = 0.18) {
    const now = performance.now();
    if (this._pendingBeatHarmony && (now - this._pendingBeatHarmony.at) < 260) {
      const ev = this._pendingBeatHarmony;
      this._pendingBeatHarmony = null;
      this._lastSlapAt = now;
      this._emitChordHarmonyForClear(ev);
      return;
    }
    this._pendingBeatHarmony = null;
    if (now - this._lastSlapAt < 115) return;
    this._lastSlapAt = now;
    this._fire(this.sfx.slap, Math.min(0.22, vol));
  }

  playJudge(ev = {}) {
    const tag = ev.tag;
    const combo = Math.max(1, Number(ev.combo) || (this.comboLevel + 1));

    if (tag === 'DOUBLE' || tag === 'HAYABUSA') {
      this.perfectStreak += 1;
      this._syncBgmExcitementVolume(combo);
      this._fire(this.sfx.shield, tag === 'HAYABUSA' ? 0.52 : 0.46);
      return;
    }

    if (tag === 'FRENZY') {
      const now = performance.now();
      if (now - this._lastFrenzyAt < 95) return;
      this._lastFrenzyAt = now;
      const barIdx = this.getActiveBarIndex();
      const pool = BAR_CHORD_NOTE_POOLS[barIdx] || BAR_CHORD_NOTE_POOLS[0];
      const noteIdx = pool[(combo - 1) % pool.length];
      this._fire(this.notePool[noteIdx], 0.26);
      return;
    }

    if (tag === 'PERFECT' || tag === 'CROSS' || tag === 'FEINT' || tag === 'GREAT' || tag === 'CLOSE') {
      if (tag === 'CLOSE') {
        this.perfectStreak = Math.max(0, this.perfectStreak - 1);
      } else {
        this.perfectStreak += 1;
      }
      this._syncBgmExcitementVolume(combo);

      const now = performance.now();
      const uPhase = Number.isFinite(ev.phase) ? (((ev.phase % 1) + 1) % 1) : 0.50;
      // 若玩家在正拍底鼓前提前起跳 (uPhase < 0.492)：立刻给一粒极轻指尖触感微音，把和弦泛音精确留到几毫秒后的正拍底鼓绽放！
      if (!ev.isFever && uPhase >= 0.15 && uPhase < 0.492) {
        if (now - this._lastSlapAt >= 90) {
          this._lastSlapAt = now;
          this._fire(this.sfx.slap, 0.18);
        }
        this._pendingBeatHarmony = { tag, combo, isFever: false, at: now };
      } else {
        // 正拍或略晚起跳：直接融合在底鼓余韵中绽放泛音，不再重复播 slap 避免双响！
        this._pendingBeatHarmony = null;
        this._lastSlapAt = now;
        this._emitChordHarmonyForClear({ tag, combo, isFever: Boolean(ev.isFever) });
      }
    }
  }

  playBonkOuch() {
    this.perfectStreak = 0;
    this._pendingBeatHarmony = null;
    this._syncBgmExcitementVolume(0);
    this._fire(this.sfx.bonkOuch, 0.44);
  }
  // 升段时不再喷射突兀号角打断平滑交叉淡化，仅轻轻点亮同调 Dadd9 竖琴柔光泛音！
  playStageUp() { this._fire(this.sfx.stageUp, 0.34); }
  playCrown50() { this._fire(this.sfx.crown50, 0.48); }
  playShield() { this._fire(this.sfx.shield, 0.44); }
  playTrip() {
    this.perfectStreak = 0;
    this.comboLevel = 0;
    this._pendingBeatHarmony = null;
    this._fire(this.sfx.trip, 0.46);
  }
  playTone() {
    const pick = this._pickChordEscalatedNote(3);
    this._fire(this.notePool[pick.noteIdx] || this.notePool[0], 0.30);
  }
}
