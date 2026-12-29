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
 * 交互式音游 8 小节实时和弦内音锁定矩阵（对应 sfx_note_1..8 = ['C6','D6','E6','G6','A6','C7','E7','G7']）：
 * 全四段 BGM 严格共享同一 8 小节青春日系王道和声进行：
 *   Bar 0: Fmaj7  | Bar 1: G6    | Bar 2: Em7    | Bar 3: Am7
 *   Bar 4: Dm7    | Bar 5: G6    | Bar 6: Cmaj7  | Bar 7: G9sus4 (过门冲顶)
 * 每一小节仅保留与当前和弦 100% 协和共振的无半音冲突泛音，随连击 (Combo) 从低位向高八度节节攀升！
 */
export const BAR_CHORD_NOTE_POOLS = [
  [0, 2, 3, 4, 5, 6, 7], // Bar 0 (Fmaj7):  C6, E6, G6, A6, C7, E7, G7
  [1, 2, 3, 4, 6, 7],    // Bar 1 (G6):     D6, E6, G6, A6, E7, G7 (剔除 C6/C7 避开 B 半音摩擦)
  [1, 2, 3, 4, 6, 7],    // Bar 2 (Em7):    D6, E6, G6, A6, E7, G7
  [0, 2, 3, 4, 5, 6, 7], // Bar 3 (Am7):    C6, E6, G6, A6, C7, E7, G7
  [0, 1, 2, 4, 5, 6],    // Bar 4 (Dm7):    C6, D6, E6, A6, C7, E7
  [1, 2, 3, 4, 6, 7],    // Bar 5 (G6):     D6, E6, G6, A6, E7, G7
  [0, 1, 2, 3, 5, 6, 7], // Bar 6 (Cmaj7):  C6, D6, E6, G6, C7, E7, G7
  [0, 1, 3, 4, 5, 7],    // Bar 7 (G9sus4): C6, D6, G6, A6, C7, G7 (剔除 E6/E7 避开 F4 半音摩擦)
];

// 连击里程碑球场欢呼触发点（精准避开 15/35 升段号角与 50 通关礼赞，全程每隔 6~10 跳持续注入兴奋点！）
const COMBO_CHEER_MILESTONES = new Set([8, 20, 30, 42]);

// 三频段互补增益比：BGM 稳居低中频律动基座，高频 (>760Hz) 竖琴/颤音琴/钢片琴和弦泛音清脆透亮、相互辉映不喧宾夺主
const BGM_VOL = { stage1: 0.58, stage2: 0.62, stage3: 0.66, fever: 0.72 };
const SFX_MASTER_GAIN = 0.56;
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
    this.comboLevel = 0;
    this._harmonyTimer = null;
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

    // 双复音音符池：确保高速连跳、交叉双音和弦与 Fever 148 BPM 狂点金币砖时尾音自然绽放不被截断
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

  /** 根据连击数动态推升 BGM 球场乐队声压（连击越高音乐越澎湃，断连柔和回落再蓄力） */
  _syncBgmExcitementVolume(combo = 0) {
    this.comboLevel = Math.max(0, Number(combo) || 0);
    const a = this.bgmTracks[this.activeTrackKey];
    if (!a || !this.bgmPlaying || this.muted) return;
    const base = BGM_VOL[this.activeTrackKey] || 0.58;
    const lift = 0.92 + 0.16 * Math.min(1, this.comboLevel / 22);
    const targetVol = Math.min(0.80, base * lift);
    safe(() => { if ('volume' in a) a.volume = targetVol; });
  }

  /** 读取当前 BGM 所在小节序号 (0..7)，用于实时和弦内音锁定 */
  getActiveBarIndex() {
    const t = this.getBgmCurrentTime();
    const cfg = STAGE_TRACKS[this.activeTrackKey] || STAGE_TRACKS.stage1;
    if (t == null || !cfg || !cfg.beatSec) return 0;
    return Math.floor(t / (cfg.beatSec * 4)) % 8;
  }

  /**
   * 实时和弦共振 + 连击阶梯攀升选音器：
   * - 低连击 (1..3) 在当前小节和弦中低泛音区轻快跳跃上行，接唱 BGM 旋律留白；
   * - 每多 3 连击整体音区上移一档，13+ 连击锁定高八度钢片琴星光区 (C7-E7-G7)，Bar 7 过门小节额外冲顶！
   */
  _pickChordEscalatedNote(combo = 1) {
    const barIdx = this.getActiveBarIndex();
    const pool = BAR_CHORD_NOTE_POOLS[barIdx] || BAR_CHORD_NOTE_POOLS[0];
    const len = pool.length;
    const c = Math.max(1, Number(combo) || 1);
    const maxTier = Math.max(0, len - 3);
    const tier = Math.min(maxTier, Math.floor((c - 1) / 3));
    const arpStep = (c - 1) % 3;
    const riserBoost = (barIdx === 7 && c >= 6) ? 1 : 0;
    const poolPos = Math.min(len - 1, tier + arpStep + riserBoost);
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
    this.comboLevel = 0;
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

  // ────────────────────────── 交互式「BGM × 跳绳动作音效」双向辉映层 ──────────────────────────
  playBeatCue(info = {}) {
    // 1) 特殊花式动作专属节奏预告（双摇清脆双连敲 "哒-哒!" / 八字侧甩沙锤摇摆 / 交叉跳立体声破风）
    if (info.ropeMode === 'double' || info.ropeMode === 'hayabusa') {
      this._fire(this.sfx.cueDouble, 0.50);
      return;
    }
    if (info.ropeMode === 'feint') {
      this._fire(this.sfx.cueFeint, 0.48);
      return;
    }
    if (info.ropeMode === 'crisscross') {
      this._fire(this.sfx.whoosh, 0.42);
      return;
    }
    // 2) 动态打击乐分层 (Dynamic Percussion Layering)：进入鬼步连击 (Combo >= 4) 或 Fever 后，
    //    反拍 (phase=0.25) 唤醒轻巧的细绳破风律动 ("咻!")，与正拍落地 "咚·啪叮!" 形成极上头的「一呼一应」！
    const combo = Number(info.combo) || this.comboLevel || 0;
    if (info.isFever || combo >= 4) {
      const grooveVol = 0.22 + 0.12 * Math.min(1, (combo - 4) / 16);
      this._fire(this.sfx.whoosh, grooveVol);
    }
  }

  playFloorSlap(vol = 0.28) {
    const now = performance.now();
    if (now - this._lastSlapAt < 105) return;
    this._lastSlapAt = now;
    const boost = 1 + 0.16 * Math.min(1, this.comboLevel / 20);
    this._fire(this.sfx.slap, Math.min(0.36, vol * boost));
  }

  _scheduleHarmonyNote(noteIdx, vol, delayMs = 44) {
    if (this._harmonyTimer) clearTimeout(this._harmonyTimer);
    this._harmonyTimer = setTimeout(() => {
      this._harmonyTimer = null;
      this._fire(this.notePool[noteIdx], vol);
    }, delayMs);
  }

  playJudge(ev = {}) {
    const tag = ev.tag;
    const combo = Math.max(1, Number(ev.combo) || (this.comboLevel + 1));

    // 1. 极速双摇 / 交叉双摇·隼 滞空二段爆发：触发高速二连破风 + 四五度璀璨泛音 (D6->A6+D7)！
    if (tag === 'DOUBLE' || tag === 'HAYABUSA') {
      this.perfectStreak += 1;
      this._syncBgmExcitementVolume(combo);
      this._fire(this.sfx.shield, tag === 'HAYABUSA' ? 0.68 : 0.60);
      if (tag === 'HAYABUSA') {
        const pick = this._pickChordEscalatedNote(combo + 6);
        this._scheduleHarmonyNote(pick.topIdx, 0.46, 52);
      }
      return;
    }

    // 2. Fever 148 BPM 狂欢连点：按当前小节和弦内音高速上行竖琴/颤音琴琶音绽放，与狂欢乐队融为一体！
    if (tag === 'FRENZY') {
      const now = performance.now();
      if (now - this._lastFrenzyAt < 82) return;
      this._lastFrenzyAt = now;
      const barIdx = this.getActiveBarIndex();
      const pool = BAR_CHORD_NOTE_POOLS[barIdx] || BAR_CHORD_NOTE_POOLS[0];
      const noteIdx = pool[(combo - 1) % pool.length];
      this._fire(this.notePool[noteIdx], 0.46);
      return;
    }

    // 3. 常规精准跳 & 花式跳：100% 锁定当前小节和弦内音，随 Combo 持续攀升（GREAT 绝不断音阶动量！）
    if (tag === 'PERFECT' || tag === 'CROSS' || tag === 'FEINT' || tag === 'GREAT' || tag === 'CLOSE') {
      if (tag === 'CLOSE') {
        this.perfectStreak = Math.max(0, this.perfectStreak - 1);
      } else {
        this.perfectStreak += 1;
      }
      this._syncBgmExcitementVolume(combo);

      const pick = this._pickChordEscalatedNote(combo);
      const baseVol = tag === 'CLOSE' ? 0.36 : (tag === 'GREAT' ? 0.46 : 0.56);
      const climbBoost = 0.08 * pick.tierRatio;
      this._fire(this.notePool[pick.noteIdx], Math.min(0.68, baseVol + climbBoost));

      // 花式交叉跳 / 八字侧甩 / 高连击 (Combo >= 12) 叠加双音五度星光泛音，越跳越华丽！
      if (tag === 'CROSS' || tag === 'FEINT') {
        const hIdx = tag === 'FEINT' ? pick.topIdx : pick.harmonyIdx;
        if (hIdx !== pick.noteIdx) this._scheduleHarmonyNote(hIdx, 0.42, 42);
      } else if (tag === 'PERFECT' && combo >= 12 && pick.harmonyIdx !== pick.noteIdx) {
        this._scheduleHarmonyNote(pick.harmonyIdx, 0.30, 46);
      }

      // 连击里程碑 (8 / 20 / 30 / 42 跳，非 Fever 自动跳)：触发原创甲子园球场拍手欢呼 + 四五度泛音扫弦！
      if (!ev.isFever && COMBO_CHEER_MILESTONES.has(combo)) {
        this._fire(this.sfx.overtake, 0.62);
      }
    }
  }

  playBonkOuch() {
    this.perfectStreak = 0;
    this._syncBgmExcitementVolume(0);
    this._fire(this.sfx.bonkOuch, 0.48);
  }
  playStageUp() { this._fire(this.sfx.stageUp, 0.56); }
  playCrown50() { this._fire(this.sfx.crown50, 0.64); }
  playShield() { this._fire(this.sfx.shield, 0.56); }
  playTrip() {
    this.perfectStreak = 0;
    this.comboLevel = 0;
    this._fire(this.sfx.trip, 0.52);
  }
  playTone() {
    const pick = this._pickChordEscalatedNote(4);
    this._fire(this.notePool[pick.noteIdx] || this.notePool[0], 0.42);
  }
}
