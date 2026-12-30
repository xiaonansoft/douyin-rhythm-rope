/**
 * 《跳绳大试炼 50！ v3》真机零延迟高穿透打击感 × 同曲无缝演进音频管理器（零运行时合成）
 * ========================================================================================
 * 针对抖音 iOS / Android 真机深度优化的三大核心设计：
 *   1. 统一走标准 `new Audio(src)`（严禁裸调 `dy.createInnerAudioContext()` 绕过容器 `AudioShim`）：
 *      确保抖音真机自动激活 `setInnerAudioOption({ obeyMuteSwitch: false })`（iPhone 静音拨片下照常出声！）、
 *      包内相对路径 `localPath()` 解析与 `onCanplay` 状态机；
 *   2. 严格将常驻 Audio 实例总数控制在 16 个以内（2 轨 BGM 双碟交叉淡化器 + 8 音阶独立预载声部 + 3 专用动作声部 + 3 预留事件声部），
 *      彻底根治旧版一次性建 30 个原生播放器触顶 iOS InnerAudioContext 硬件池上限导致的音效静默吞音；
 *   3. 0ms 指尖因果律即时和弦打击反馈 + Fever 同速分层纯打击乐拍手 + 卡拍提示音：
 *      常规态每跳即刻敲响温暖 D6/9 电钢/钢琴音符；进入 Fever 时保持当前 BPM 零变速切入铜管小号分层轨，
 *      静默干扰音符与音量抽动，狂点改为对齐 8 分音符格的纯打击乐拍手，提示音提前占槽卡在下一拍响起！
 */

import { STAGE_TRACKS, FEVER_FOR_STAGE, isFeverKey } from '../config/bgmMeta.js';

const SFX_SRC = {
  whoosh: 'assets/audio/sfx_whoosh.mp3',
  slap: 'assets/audio/sfx_slap.mp3',
  feverClap: 'assets/audio/sfx_fever_clap.mp3',
  cueDouble: 'assets/audio/sfx_cue_double.mp3',
  cueFeint: 'assets/audio/sfx_cue_feint.mp3',
  bonkOuch: 'assets/audio/sfx_bonk_ouch.mp3',
  stageUp: 'assets/audio/sfx_stage_up.mp3',
  feverStart: 'assets/audio/sfx_fever_start.mp3',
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
 * 青春甲子园真乐队 BGM (D Major: Gmaj9 -> Dadd9/F# -> Bm9 -> A6/9) 4 小节 (16 拍) 循环和弦内音矩阵
 * 对应温暖中音区 sfx_note_1..8 = ['A4', 'B4', 'D5', 'E5', 'F#5', 'A5', 'B5', 'D6'] (下标 0..7, 440~1174Hz)
 */
export const BAR_CHORD_NOTE_POOLS = [
  [0, 1, 2, 3, 4, 5, 7], // Bar 0 / Bar 4 (Gmaj9):  A4, B4, D5, E5, F#5, A5, D6
  [0, 1, 2, 3, 4, 5, 6], // Bar 1 / Bar 5 (Dadd9):  A4, B4, D5, E5, F#5, A5, B5
  [1, 2, 3, 4, 5, 6, 7], // Bar 2 / Bar 6 (Bm9):    B4, D5, E5, F#5, A5, B5, D6
  [0, 1, 3, 4, 5, 6],    // Bar 3 / Bar 7 (A6/9):   剔除 D5(2)/D6(7) 避开 C# 半音摩擦，100% 丝滑协和！
  [0, 1, 2, 3, 4, 5, 7],
  [0, 1, 2, 3, 4, 5, 6],
  [1, 2, 3, 4, 5, 6, 7],
  [0, 1, 3, 4, 5, 6],
];

const COMBO_CHEER_MILESTONES = new Set([5, 10, 15, 20, 30, 40, 50, 75, 100]);
const HOOK_MOTIF_STEPS = [0, 1, 2, 1];

// 录音室合奏级黄金混音比：真乐队伴奏饱满驱动 (0.64~0.72)，玩家每跳主奏音符温润嵌入中央留白口袋 (0.56 母线增益 + 88ms 微侧链呼吸礼让)！
const BGM_VOL = {
  stage1: 0.64, stage2: 0.66, stage3: 0.68,
  fever1: 0.68, fever2: 0.70, fever3: 0.72,
};
const SFX_MASTER_GAIN = 0.56;
const AUDIO_OUTPUT_LATENCY_SEC = 0.020;

function safe(fn) { try { fn(); } catch (_) {} }

/** 统一经标准 Audio 构造（抖音宿主自动走 AudioShim 开启 obeyMuteSwitch:false 与包内路径映射） */
function createAudioInst(src = '') {
  let a = null;
  try { a = src ? new Audio(src) : new Audio(); } catch (_) { a = null; }
  if (!a) return null;
  safe(() => { a.volume = 1; });
  return a;
}

function seekTo(a, sec = 0) {
  if (!a) return;
  const target = Math.max(0, Number(sec) || 0);
  safe(() => { a.currentTime = target; });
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
    this._resumeAt = { stage1: 0, stage2: 0, stage3: 0, fever1: 0, fever2: 0, fever3: 0 };
    this.perfectStreak = 0;
    this.comboLevel = 0;
    this.feverActive = false;
    this._lastClapSlot = -1;
    this._pendingStinger = null;
    this._feverSwitchTimer = null;
    this.stats = { clap: 0, stinger: 0 };
    this._harmonyTimer = null;
    this._duckTimer = null;
    this._xfadeTimer = null;
    this._lastJudgeSfxAt = 0;
    this._lastSlapAt = 0;
    this._lastFrenzyAt = 0;

    // iOS 安全 16 实例精简池：2 个 BGM 双碟交叉混音槽 + 8 个音阶专属声部 + 3 个动作专属声部 (slap/whoosh/feverClap) + 3 个事件预留轮转声部
    this._bgmDecks = [];
    this._activeDeckIdx = 0;
    this.bgmTracks = {}; // 保持兼容只读映射指向当前装载该曲目的 deck
    this.notePool = [];
    this.sfx = {};
    this._eventVoices = [];
    this._eventCursor = 0;
  }

  initPool() {
    if (this._poolReady) return;
    this._poolReady = true;

    // 1) 双碟 DJ 交叉淡化 BGM 槽（预载 stage1 与 stage2，总计仅占 2 个原生音频通道！）
    const d0 = createAudioInst(STAGE_TRACKS.stage1.src);
    const d1 = createAudioInst(STAGE_TRACKS.stage2.src);
    for (const [idx, d] of [[0, d0], [1, d1]]) {
      if (!d) continue;
      safe(() => { d.loop = true; d.autoplay = false; });
      safe(() => { if ('volume' in d) d.volume = idx === 0 ? BGM_VOL.stage1 : 0.01; });
    }
    this._bgmDecks = [
      { key: 'stage1', a: d0 },
      { key: 'stage2', a: d1 },
    ];
    this._activeDeckIdx = 0;
    this._syncLegacyBgmMap();

    // 2) 8 级 D6/9 音阶独立预载声部（连续连跳每拍轮换不同音高，天然异声部零抢占、0ms 瞬发！）
    this.notePool = SFX_SRC.notes.map((src) => ({ a: createAudioInst(src) }));

    // 3) 高频物理绳感与 Fever 拍手专属预载声部 (slap & whoosh & feverClap)
    this.sfx.slap = { a: createAudioInst(SFX_SRC.slap) };
    this.sfx.whoosh = { a: createAudioInst(SFX_SRC.whoosh) };
    this.sfx.feverClap = { a: createAudioInst(SFX_SRC.feverClap) };

    // 4) 低频关键事件三通道轮转声部（预热 shield / bonkOuch / feverStart，支持提前占槽卡拍发声！）
    this._eventVoices = [
      { a: createAudioInst(SFX_SRC.shield), src: SFX_SRC.shield, reserved: false },
      { a: createAudioInst(SFX_SRC.bonkOuch), src: SFX_SRC.bonkOuch, reserved: false },
      { a: createAudioInst(SFX_SRC.feverStart), src: SFX_SRC.feverStart, reserved: false },
    ];
    for (const k of ['cueDouble', 'cueFeint', 'bonkOuch', 'stageUp', 'feverStart', 'overtake', 'crown50', 'shield', 'trip']) {
      this.sfx[k] = { src: SFX_SRC[k] };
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

  _syncLegacyBgmMap() {
    this.bgmTracks = {};
    for (const d of this._bgmDecks) {
      if (d && d.key && d.a) this.bgmTracks[d.key] = d.a;
    }
  }

  _ensureDeckForTrack(trackKey, preferIdle = true) {
    if (!this._poolReady) this.initPool();
    const cfg = STAGE_TRACKS[trackKey] || STAGE_TRACKS.stage1;
    const activeDeck = this._bgmDecks[this._activeDeckIdx];
    if (!preferIdle && activeDeck && activeDeck.key === trackKey) return this._activeDeckIdx;
    const matchIdx = this._bgmDecks.findIndex((d) => d && d.key === trackKey);
    if (matchIdx >= 0 && (!preferIdle || matchIdx !== this._activeDeckIdx)) return matchIdx;

    const targetIdx = preferIdle ? (1 - this._activeDeckIdx) : this._activeDeckIdx;
    const deck = this._bgmDecks[targetIdx];
    if (deck && deck.a && deck.key !== trackKey) {
      safe(() => { deck.a.pause && deck.a.pause(); });
      safe(() => { deck.a.src = cfg.src; deck.a.loop = true; });
      deck.key = trackKey;
      this._syncLegacyBgmMap();
    }
    return targetIdx;
  }

  _preloadUpcomingStageInIdleDeck(curKey) {
    // 同速分层预载：当前是 stage 轨 -> 空闲碟预载同速 fever 轨；当前是 fever 轨 -> 空闲碟预载对应 stage 轨！
    let upcoming = null;
    if (isFeverKey(curKey)) {
      upcoming = Object.keys(FEVER_FOR_STAGE).find((sk) => FEVER_FOR_STAGE[sk] === curKey) || 'stage1';
    } else {
      upcoming = FEVER_FOR_STAGE[curKey] || null;
    }
    if (!upcoming || !STAGE_TRACKS[upcoming]) return;
    const idleIdx = 1 - this._activeDeckIdx;
    const idleDeck = this._bgmDecks[idleIdx];
    if (idleDeck && idleDeck.a && idleDeck.key !== upcoming) {
      safe(() => { idleDeck.a.pause && idleDeck.a.pause(); });
      safe(() => { idleDeck.a.src = STAGE_TRACKS[upcoming].src; idleDeck.a.loop = true; });
      idleDeck.key = upcoming;
      this._syncLegacyBgmMap();
    }
  }

  _clearPendingStinger() {
    if (this._pendingStinger) {
      if (this._pendingStinger.timer) clearTimeout(this._pendingStinger.timer);
      if (this._pendingStinger.slot) this._pendingStinger.slot.reserved = false;
      this._pendingStinger = null;
    }
  }

  _msToNextBeat(minLeadMs = 60) {
    const t = this.getBgmCurrentTime();
    const cfg = STAGE_TRACKS[this.activeTrackKey] || STAGE_TRACKS.stage1;
    if (t == null || !cfg || !cfg.beatSec) return 0;
    const beatMs = cfg.beatSec * 1000;
    const frac = (t / cfg.beatSec) - Math.floor(t / cfg.beatSec);
    let waitMs = (1 - frac) * beatMs;
    if (waitMs < minLeadMs) waitMs += beatMs;
    return Math.round(waitMs);
  }

  _acquireEventSlot(src, allowReserved = false) {
    let slot = this._eventVoices.find((v) => v && v.src === src && (allowReserved || !v.reserved));
    if (!slot) {
      const free = this._eventVoices.filter((v) => v && (allowReserved || !v.reserved));
      const pool = free.length ? free : this._eventVoices;
      slot = pool[this._eventCursor % pool.length];
      this._eventCursor = (this._eventCursor + 1) % this._eventVoices.length;
    }
    if (slot && slot.a && src && slot.src !== src) {
      safe(() => { slot.a.pause && slot.a.pause(); });
      safe(() => { slot.a.src = src; });
      slot.src = src;
    }
    return slot;
  }

  /** 卡拍提示音调度：立即抢占事件声道并预加载 src，在下一拍精确发声；同一目标拍按优先级去重（crown50=4 > feverStart=3 > stageUp=2 > overtake=1）！ */
  _fireOnBeat(holder, vol = 0.72, priority = 1) {
    if (!this.unlocked || this.muted || !holder) return;
    if (!this._poolReady) this.initPool();
    if (this._pendingStinger && this._pendingStinger.priority > priority) return;
    this._clearPendingStinger();

    const waitMs = this._msToNextBeat(60);
    const slot = holder.src ? this._acquireEventSlot(holder.src, false) : null;
    if (slot) slot.reserved = true;

    const fireNow = () => {
      if (slot) slot.reserved = false;
      this._pendingStinger = null;
      if (!this.unlocked || this.muted) return;
      this.stats.stinger += 1;
      if (slot && slot.a) {
        const effVol = Math.max(0, Math.min(1, vol * SFX_MASTER_GAIN));
        safe(() => { if ('volume' in slot.a) slot.a.volume = effVol; });
        safe(() => { if (slot.a.currentTime > 0) seekTo(slot.a, 0); });
        safe(() => {
          const p = slot.a.play && slot.a.play();
          if (p && typeof p.catch === 'function') p.catch(() => {});
        });
      } else {
        this._fire(holder, vol);
      }
    };

    if (waitMs <= 0) {
      fireNow();
      return;
    }
    const timer = setTimeout(fireNow, waitMs);
    this._pendingStinger = { timer, priority, slot };
  }

  _clearCrossfade() {
    if (this._xfadeTimer) {
      clearInterval(this._xfadeTimer);
      this._xfadeTimer = null;
    }
    if (this._duckTimer) {
      clearTimeout(this._duckTimer);
      this._duckTimer = null;
    }
  }

  _fire(holder, vol = 0.55) {
    if (!this.unlocked || this.muted) return;
    if (!this._poolReady) this.initPool();
    if (!holder) return;

    let a = holder.a || null;
    if (!a && holder.src) {
      // 优先命中已装载同 src 且未被卡拍提示音预留的事件声部，否则取空闲轮转槽装载并即刻播放
      const slot = this._acquireEventSlot(holder.src, false);
      a = slot ? slot.a : null;
    }
    if (!a) return;

    const effVol = Math.max(0, Math.min(1, vol * SFX_MASTER_GAIN));
    safe(() => { if ('volume' in a) a.volume = effVol; });
    safe(() => { if (!a.paused && a.currentTime > 0.015) seekTo(a, 0); else if (a.currentTime > 0) seekTo(a, 0); });
    safe(() => {
      const p = a.play && a.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    });
  }

  _targetBgmVol(key, combo = this.comboLevel) {
    const base = BGM_VOL[key] || 0.64;
    const lift = 0.96 + 0.08 * Math.min(1, Math.max(0, combo) / 24);
    return Math.min(0.76, base * lift);
  }

  /** 88ms 录音室微侧链口袋呼吸礼让：玩家起跳落音瞬间伴奏轻柔下潜 11%，让主奏和弦严丝合缝嵌进鼓点口袋，反拍自然回弹！ */
  _duckBgmPocket(dipRatio = 0.89, holdMs = 88) {
    if (this.feverActive || this._xfadeTimer || this.muted || !this.bgmPlaying) return;
    const deck = this._bgmDecks[this._activeDeckIdx];
    const a = deck ? deck.a : null;
    if (!a) return;
    const fullVol = this._targetBgmVol(this.activeTrackKey, this.comboLevel);
    safe(() => { if ('volume' in a) a.volume = Math.max(0.05, fullVol * dipRatio); });
    if (this._duckTimer) clearTimeout(this._duckTimer);
    this._duckTimer = setTimeout(() => {
      this._duckTimer = null;
      if (this._xfadeTimer || this.muted || !this.bgmPlaying) return;
      const curDeck = this._bgmDecks[this._activeDeckIdx];
      if (curDeck && curDeck.a) {
        const restoreVol = this._targetBgmVol(this.activeTrackKey, this.comboLevel);
        safe(() => { if ('volume' in curDeck.a) curDeck.a.volume = restoreVol; });
      }
    }, holdMs);
  }

  _syncBgmExcitementVolume(combo = 0) {
    this.comboLevel = Math.max(0, Number(combo) || 0);
    if (this.feverActive || this._xfadeTimer) return;
    const deck = this._bgmDecks[this._activeDeckIdx];
    const a = deck ? deck.a : null;
    if (!a || !this.bgmPlaying || this.muted) return;
    const targetVol = this._targetBgmVol(this.activeTrackKey, this.comboLevel);
    safe(() => { if ('volume' in a) a.volume = targetVol; });
  }

  getActiveBarIndex() {
    const t = this.getBgmCurrentTime();
    const cfg = STAGE_TRACKS[this.activeTrackKey] || STAGE_TRACKS.stage1;
    if (t == null || !cfg || !cfg.beatSec) return 0;
    return Math.floor(t / (cfg.beatSec * 4)) % (cfg.bars || 8);
  }

  _pickChordEscalatedNote(combo = 1) {
    const barIdx = this.getActiveBarIndex();
    const pool = BAR_CHORD_NOTE_POOLS[barIdx] || BAR_CHORD_NOTE_POOLS[0];
    const len = pool.length;
    const c = Math.max(1, Number(combo) || 1);
    const maxTier = Math.max(0, len - 3);
    const tier = Math.min(maxTier, Math.floor((c - 1) / 4));
    const arpStep = HOOK_MOTIF_STEPS[(c - 1) % 4];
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
    const dIdx = this._ensureDeckForTrack('stage1', false);
    this._activeDeckIdx = dIdx;
    const a = this._bgmDecks[dIdx]?.a;
    if (!a) return;
    safe(() => { a.loop = true; if ('volume' in a) a.volume = BGM_VOL.stage1 * 0.80; });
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
    const dIdx = this._ensureDeckForTrack('stage1', false);
    this._activeDeckIdx = dIdx;
    const a = this._bgmDecks[dIdx]?.a;
    if (!a) return;
    safe(() => { a.loop = true; if ('volume' in a) a.volume = BGM_VOL.stage1 * 0.88; });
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

  _pauseAllBgm() {
    this._clearCrossfade();
    for (const [idx, d] of this._bgmDecks.entries()) {
      if (!d || !d.a) continue;
      if (idx === this._activeDeckIdx && d.key) {
        safe(() => {
          if (typeof d.a.currentTime === 'number' && d.a.currentTime >= 0) this._resumeAt[d.key] = d.a.currentTime;
        });
      }
      safe(() => { d.a.pause && d.a.pause(); });
    }
    this.bgmPlaying = false;
  }

  _playTrackImmediate(key, startSec = 0) {
    this._clearCrossfade();
    if (this.muted || !this._pageVisible) return;
    if (!this._poolReady) this.initPool();
    const nextIdx = this._ensureDeckForTrack(key, false);
    const otherIdx = 1 - nextIdx;
    if (this._bgmDecks[otherIdx]?.a) {
      safe(() => { this._bgmDecks[otherIdx].a.pause && this._bgmDecks[otherIdx].a.pause(); });
    }
    this._activeDeckIdx = nextIdx;
    this.activeTrackKey = key;
    const a = this._bgmDecks[nextIdx]?.a;
    if (!a) return;
    const vol = this._targetBgmVol(key);
    safe(() => { a.loop = true; if ('volume' in a) a.volume = vol; });
    seekTo(a, startSec);
    safe(() => {
      const p = a.play && a.play();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          this.bgmPlaying = true;
          this._preloadUpcomingStageInIdleDeck(key);
        }).catch(() => { this.bgmPlaying = false; });
      } else {
        this.bgmPlaying = true;
        this._preloadUpcomingStageInIdleDeck(key);
      }
    });
  }

  /**
   * 16 拍同和弦乐句定位 + 416ms 双碟等功率平滑交叉淡化切轨：
   * 升段或进出 Fever 时保持旋律、和弦、拍位 100% 连续不断裂！
   */
  _transitionToTrack(nextKey, enginePhase = 0.5, preferSecondHalf = false) {
    if (!STAGE_TRACKS[nextKey]) return;
    if (!this._poolReady) this.initPool();

    const prevKey = this.activeTrackKey;
    const prevIdx = this._activeDeckIdx;
    const prevCfg = STAGE_TRACKS[prevKey] || STAGE_TRACKS.stage1;
    const nextCfg = STAGE_TRACKS[nextKey];
    const prevAudio = this._bgmDecks[prevIdx]?.a;

    const sameTempo = prevCfg.bpm === nextCfg.bpm;
    const nextBeats = nextCfg.beats || 32;
    let startSec = 0;

    if (sameTempo && prevAudio && this.bgmPlaying) {
      // 同速分层切换：直接按上一轨播放时刻取模对齐，零相位跳变、零变速！
      let prevT = 0;
      safe(() => { if (typeof prevAudio.currentTime === 'number' && prevAudio.currentTime >= 0) prevT = prevAudio.currentTime; });
      const nextLoopDur = nextBeats * nextCfg.beatSec;
      startSec = nextLoopDur > 0 ? (((prevT % nextLoopDur) + nextLoopDur) % nextLoopDur) : 0;
    } else {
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
      startSec = ((halfOffsetBeats + alignedBeats) % nextBeats) * nextCfg.beatSec;
    }
    this._resumeAt[nextKey] = startSec;

    if (!this.bgmWanted || !this.unlocked || this.muted || !this._pageVisible) {
      this.activeTrackKey = nextKey;
      return;
    }

    if (!prevAudio || prevKey === nextKey || !this.bgmPlaying) {
      this._playTrackImmediate(nextKey, startSec);
      return;
    }

    this._clearCrossfade();
    const nextIdx = this._ensureDeckForTrack(nextKey, true);
    const nextAudio = this._bgmDecks[nextIdx]?.a;
    if (!nextAudio || nextIdx === prevIdx) {
      this._playTrackImmediate(nextKey, startSec);
      return;
    }

    let prevStartVol = BGM_VOL[prevKey] || 0.48;
    safe(() => { if (typeof prevAudio.volume === 'number' && prevAudio.volume > 0.02) prevStartVol = prevAudio.volume; });
    const nextTargetVol = this._targetBgmVol(nextKey);

    this._activeDeckIdx = nextIdx;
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

    const steps = sameTempo ? 8 : 16;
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
        safe(() => { if ('volume' in prevAudio) prevAudio.volume = BGM_VOL[prevKey] || 0.48; });
        this._preloadUpcomingStageInIdleDeck(nextKey);
      }
    }, 26);
  }

  startBgm(initialStage = 'stage1') {
    this.bgmWanted = true;
    this.feverActive = false;
    this._lastClapSlot = -1;
    if (this._feverSwitchTimer) { clearTimeout(this._feverSwitchTimer); this._feverSwitchTimer = null; }
    this._clearPendingStinger();
    this.perfectStreak = 0;
    this.comboLevel = 0;
    const nextKey = STAGE_TRACKS[initialStage] ? initialStage : 'stage1';
    this.stageTrackKey = nextKey;
    if (this.unlocked && !this.muted && this.bgmPlaying && this.activeTrackKey === nextKey && this._bgmDecks[this._activeDeckIdx]?.a) {
      this._syncBgmExcitementVolume(0);
      this._preloadUpcomingStageInIdleDeck(nextKey);
      return;
    }
    this.activeTrackKey = nextKey;
    this._resumeAt = { stage1: 0, stage2: 0, stage3: 0, fever1: 0, fever2: 0, fever3: 0 };
    if (this.unlocked && !this.muted) {
      this._playTrackImmediate(this.activeTrackKey, 0);
    }
  }

  setStageTrack(stageKey, enginePhase = 0.5) {
    if (!STAGE_TRACKS[stageKey] || isFeverKey(stageKey)) return;
    if (this.stageTrackKey === stageKey && this.activeTrackKey === stageKey && this.bgmPlaying) return;
    this.stageTrackKey = stageKey;
    if (this.feverActive || isFeverKey(this.activeTrackKey)) return;
    this._transitionToTrack(stageKey, enginePhase, stageKey === 'stage2');
  }

  setFeverMode(active, enginePhase = 0.5) {
    this.feverActive = Boolean(active);
    this._lastClapSlot = -1;
    if (this._feverSwitchTimer) {
      clearTimeout(this._feverSwitchTimer);
      this._feverSwitchTimer = null;
    }
    const delayMs = this._msToNextBeat(60);
    const runSwitch = () => {
      this._feverSwitchTimer = null;
      if (this.feverActive) {
        this.bgmWanted = true;
        const feverKey = FEVER_FOR_STAGE[this.stageTrackKey] || 'fever1';
        this._transitionToTrack(feverKey, enginePhase, false);
        this._fireOnBeat(this.sfx.feverStart, 0.62, 3);
      } else {
        const backKey = this.stageTrackKey || 'stage1';
        this._transitionToTrack(backKey, enginePhase, false);
      }
    };
    if (delayMs <= 0) {
      runSwitch();
    } else {
      this._feverSwitchTimer = setTimeout(runSwitch, delayMs);
    }
  }

  stopBgm() {
    this.bgmWanted = false;
    this.feverActive = false;
    this._lastClapSlot = -1;
    if (this._feverSwitchTimer) { clearTimeout(this._feverSwitchTimer); this._feverSwitchTimer = null; }
    this._clearPendingStinger();
    this._pauseAllBgm();
    this._resumeAt = { stage1: 0, stage2: 0, stage3: 0, fever1: 0, fever2: 0, fever3: 0 };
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
      const deck = this._bgmDecks[this._activeDeckIdx];
      const a = deck ? deck.a : null;
      if (!a || !this.bgmPlaying || this.muted) return null;
      const t = Number(a.currentTime);
      if (!Number.isFinite(t) || t < 0) return null;
      const cfg = STAGE_TRACKS[this.activeTrackKey] || STAGE_TRACKS.stage1;
      const loopDur = cfg.beatSec * (cfg.beats || 32);
      return loopDur > 0 ? (((t - AUDIO_OUTPUT_LATENCY_SEC) % loopDur) + loopDur) % loopDur : Math.max(0, t - AUDIO_OUTPUT_LATENCY_SEC);
    } catch (_) { return null; }
  }

  getActiveBgmBpm() {
    return (STAGE_TRACKS[this.activeTrackKey] || STAGE_TRACKS.stage1).bpm;
  }

  // ────────────────────────── 同源真乐队互补合奏音效层（反拍留白呼应 × 0ms 同瞬和弦落拍，零错拍叠音！） ──────────────────────────
  playBeatCue(info = {}) {
    if (this.feverActive) return;
    if (info.ropeMode === 'double' || info.ropeMode === 'hayabusa') {
      this._fire(this.sfx.cueDouble, 0.74);
    } else if (info.ropeMode === 'feint') {
      this._fire(this.sfx.cueFeint, 0.70);
    } else if (info.isSpotlight) {
      // 夜祭追光盲跳：反拍给出轻柔绳风 + 温暖根音导引，让玩家闭眼也能稳稳踩准 4 连拍！
      this._fire(this.sfx.whoosh, 0.34);
      this._fire(this.notePool[0], 0.34);
    } else if (info.ropeMode === 'crisscross') {
      this._fire(this.sfx.whoosh, 0.22);
    }
    // 普通 1:1 跳跃不播白噪风声，交由 BGM 自身的反拍开镲与 Funk 电吉他切分扫弦纯净领拍！
  }

  /** 绳子擦过投手丘瞬态 (phase=0.495)：融入鼓组质感的轻柔球鞋+细绳微弹衬底 */
  playFloorSlap(vol = 0.20) {
    if (this.feverActive) return;
    const now = performance.now();
    if (now - this._lastSlapAt < 95) return;
    this._lastSlapAt = now;
    const recentJump = (now - this._lastJudgeSfxAt) < 130;
    this._fire(this.sfx.slap, recentJump ? 0.12 : Math.min(0.24, vol));
  }

  /** 0ms 同瞬乐队合奏反馈：玩家每跳即乐队主音电钢/钢琴+铃鼓声部，PERFECT 同瞬绽放三度/五度双音和弦（彻底根除 +38ms 错拍拖尾！） */
  playJudge(ev = {}) {
    const tag = ev.tag;
    const combo = Math.max(1, Number(ev.combo) || (this.comboLevel + 1));
    const now = performance.now();
    this._lastJudgeSfxAt = now;

    if (tag === 'FRENZY') {
      // Fever 狂点：仅允许对齐 8 分音符格的纯打击乐拍手，零音高冲突、零音量抽动！
      const bgmT = this.getBgmCurrentTime();
      const cfg = STAGE_TRACKS[this.activeTrackKey] || STAGE_TRACKS.stage1;
      const halfBeat = (cfg.beatSec || (60 / 104)) * 0.5;
      const slot = bgmT != null ? Math.floor(bgmT / halfBeat) : Math.floor(now / Math.max(120, halfBeat * 1000));
      if (slot === this._lastClapSlot) return;
      this._lastClapSlot = slot;
      this.stats.clap += 1;
      this._fire(this.sfx.feverClap, 0.50);
      return;
    }

    if (this.feverActive) return;

    if (tag === 'DOUBLE' || tag === 'HAYABUSA') {
      this.perfectStreak += 1;
      this._syncBgmExcitementVolume(combo);
      this._duckBgmPocket(0.86, 105);
      this._fire(this.sfx.shield, tag === 'HAYABUSA' ? 0.88 : 0.82);
      return;
    }

    if (tag === 'PERFECT' || tag === 'CROSS' || tag === 'FEINT' || tag === 'GREAT' || tag === 'CLOSE') {
      if (tag === 'CLOSE') {
        this.perfectStreak = 0;
        this._syncBgmExcitementVolume(combo);
        this._duckBgmPocket(0.93, 70);
        this._fire(this.sfx.slap, 0.34);
        const pick = this._pickChordEscalatedNote(Math.max(1, combo - 1));
        this._fire(this.notePool[pick.noteIdx], 0.46);
        return;
      }

      this.perfectStreak += 1;
      this._syncBgmExcitementVolume(combo);
      const pick = this._pickChordEscalatedNote(combo);
      const isAce = tag === 'PERFECT' || tag === 'CROSS' || tag === 'FEINT';
      const leadVol = isAce ? Math.min(0.78, 0.68 + 0.10 * pick.tierRatio) : Math.min(0.66, 0.56 + 0.08 * pick.tierRatio);

      this._duckBgmPocket(isAce ? 0.89 : 0.92, isAce ? 88 : 74);
      // 0ms 紧致敲响同源乐队主奏音！
      this._fire(this.notePool[pick.noteIdx], leadVol);

      // PERFECT / 花式跳在 0ms 同一瞬间叠奏温暖三度/五度协和双音，形成饱满紧凑的 Funk 电钢和弦重音，零错拍拖影！
      if (isAce && pick.harmonyIdx !== pick.noteIdx) {
        this._fire(this.notePool[pick.harmonyIdx], tag === 'FEINT' ? 0.34 : 0.28);
      }

      if (!ev.isFever && COMBO_CHEER_MILESTONES.has(combo)) {
        this._fireOnBeat(this.sfx.overtake, 0.68, 1);
      }
    }
  }

  playStarGrab() {
    const pick = this._pickChordEscalatedNote(this.comboLevel + 6);
    this._duckBgmPocket(0.88, 90);
    this._fire(this.notePool[pick.topIdx], 0.78);
    if (pick.harmonyIdx !== pick.topIdx) {
      this._fire(this.notePool[pick.harmonyIdx], 0.32);
    }
  }

  playOvertake() {
    if (this.feverActive) return;
    this._fireOnBeat(this.sfx.overtake, 0.78, 1);
  }

  playBonkOuch() {
    this.perfectStreak = 0;
    this._syncBgmExcitementVolume(0);
    this._fire(this.sfx.bonkOuch, 0.88);
  }
  playStageUp() {
    if (this.feverActive) return;
    this._fireOnBeat(this.sfx.stageUp, 0.76, 2);
  }
  playCrown50() { this._fireOnBeat(this.sfx.crown50, 0.90, 4); }
  playShield() { this._fire(this.sfx.shield, 0.82); }
  playTrip() {
    this.perfectStreak = 0;
    this.comboLevel = 0;
    this._fire(this.sfx.trip, 0.86);
  }
  playTone() {
    const pick = this._pickChordEscalatedNote(3);
    this._fire(this.notePool[pick.noteIdx] || this.notePool[0], 0.64);
  }
}
