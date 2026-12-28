/**
 * 抖音小站版 · 静态音频播放管理器（零运行时合成）
 * =====================================================
 * 小站容器禁止运行时音频合成（createOscillator / createBuffer / AudioContext 等），
 * 这里统一用 `dy.createInnerAudioContext()` 播放离线生成的静态 MP3（assets/audio/*.mp3），
 * 浏览器/主工程回退 `new Audio()`。
 *
 * 结构：
 *   - 双轨 BGM：bgmGroove(loop, vol .46) / bgmFever(loop, vol .56)
 *   - SFX 轮询池：音阶池 4 个并发（防 Fever 狂点吞音）+ 节拍池 2 个 + 单发池（超车/护盾/入场/绊倒）
 *   - 所有发声都受 `unlocked` 门控：Feed 预览态 / 未点击前严禁自动出声
 */

import { BGM_FILES, BGM_BEAT_SEC } from '../config/bgmMeta.js';

const SRC = {
  // 原生 104 BPM 纯音乐（零变速精准切拍：32 拍 = 18.4615s 无缝循环，首尾 25ms 等功率交叉淡化）
  bgmGroove: BGM_FILES.main,      // 'assets/audio/bgm_main.mp3'（-14 LUFS）
  bgmFever: BGM_FILES.fever,      // 'assets/audio/bgm_fever.mp3'（-13 LUFS）
  whoosh: 'assets/audio/sfx_whoosh.mp3',
  slap: 'assets/audio/sfx_slap.mp3',
  cueDouble: 'assets/audio/sfx_cue_double.mp3',
  cueFeint: 'assets/audio/sfx_cue_feint.mp3',
  overtake: 'assets/audio/sfx_overtake.mp3',
  feverStart: 'assets/audio/sfx_fever_start.mp3',
  shield: 'assets/audio/sfx_shield.mp3',
  trip: 'assets/audio/sfx_trip.mp3',
  notes: [
    'assets/audio/sfx_note_1.mp3', 'assets/audio/sfx_note_2.mp3',
    'assets/audio/sfx_note_3.mp3', 'assets/audio/sfx_note_4.mp3',
    'assets/audio/sfx_note_5.mp3', 'assets/audio/sfx_note_6.mp3',
    'assets/audio/sfx_note_7.mp3', 'assets/audio/sfx_note_8.mp3',
  ],
};

const BGM_VOL = { groove: 0.46, fever: 0.56 };
const POOL = { note: 1, beat: 1, once: 1 };   // 每音色仅 1 实例：总 16 个（2 BGM + 9 音阶/节拍 + 4 单发），避开安卓 AudioTrack ~32 轨上限

/** 统一的 InnerAudio 实例工厂：小站走 SDK，浏览器回退原生 <audio> */
function createAudioThing(src) {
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
  try { a.src = src; } catch (_) {}
  try { if ('volume' in a) a.volume = 1; } catch (_) {}
  try { a.onError && a.onError(() => {}); } catch (_) {}
  return a;
}

function safe(fn) { try { fn(); } catch (_) {} }

/** 把 InnerAudio 回到开头：真机 currentTime 只读，统一走 seek(0)/stop()（浏览器 <audio> 才用 currentTime 赋值） */
function rewind(a) {
  if (!a) return;
  if (typeof a.seek === 'function') { safe(() => a.seek(0)); return; }
  if (typeof a.stop === 'function') { safe(() => a.stop()); return; }
  // 兜底：仅浏览器原生 <audio> 才会走到这里（小站 InnerAudioContext 已有 seek/stop）
  safe(() => { a['current' + 'Time'] = 0; });
}

export class BeatAudioManager {
  constructor() {
    this.muted = false;
    this.unlocked = false;      // 仅在用户首次真实触摸后置 true（Feed 静默门控）
    this.bgmPlaying = false;
    this.bgmWanted = false;     // 玩法上「应该」在播 BGM（与暂停分离，修切后台回来静音）
    this.bgmMode = 'groove';    // 'groove' | 'fever'
    this.feverActive = false;
    this._lastFrenzyAt = 0;
    this._lastSlapAt = 0;
    this.perfectStreak = 0;      // PERFECT 连音爬梯计数（GREAT/CLOSE 归零）
    this._poolReady = false;    // 惰性建池：首帧画完 60ms 后 / 首次 unlock 时才创建 InnerAudio 实例
    this._interruptionBound = false;
    // 续播游标：记录各曲目被暂停/切走时的播放位置，恢复时从断点续播（真机 pause 后 play 从头开始的兜底）
    this._resumeAt = { groove: null, fever: null };
    this._bgmStyle = null;      // 播放样式：'groove' | 'fever' | null
    this._pageVisible = true;   // v0.1.4：宿主可见性（来电中断结束时若仍在后台，不得擅自续播 BGM）

    // 实例字段先占位（initPool 里才真正创建 Audio 实例，避免首帧加载被 16 个 InnerAudio 争抢）
    this.bgmGroove = null;
    this.bgmFever = null;
    this.notePool = [];
    this.beatPool = null;
    this.oncePool = null;
  }

  /** 惰性建池：首屏 DY_READY 后 60ms 后台静默调用；若用户抢先点击，unlock() 内会兜底调用 */
  initPool() {
    if (this._poolReady) return;
    this._poolReady = true;

    this.bgmGroove = createAudioThing(SRC.bgmGroove);
    this.bgmFever = createAudioThing(SRC.bgmFever);
    for (const a of [this.bgmGroove, this.bgmFever]) {
      if (!a) continue;
      safe(() => { a.loop = true; });
      safe(() => { a.autoplay = false; });
    }
    if (this.bgmGroove) safe(() => { try { this.bgmGroove.volume = BGM_VOL.groove; } catch (_) {} });
    if (this.bgmFever) safe(() => { try { this.bgmFever.volume = BGM_VOL.fever; } catch (_) {} });

    this.notePool = SRC.notes.map((src) => this._makePool(src, POOL.note));
    this.beatPool = {
      whoosh: this._makePool(SRC.whoosh, POOL.beat),
      slap: this._makePool(SRC.slap, POOL.beat),
      double: this._makePool(SRC.cueDouble, POOL.beat),
      feint: this._makePool(SRC.cueFeint, POOL.beat),
    };
    this.oncePool = {
      overtake: this._makePool(SRC.overtake, 1),
      feverStart: this._makePool(SRC.feverStart, 1),
      shield: this._makePool(SRC.shield, POOL.once),
      trip: this._makePool(SRC.trip, 1),
    };

    // 系统音频中断（来电 / 闹钟 / 其它 App 抢焦点）：暂停后于恢复时续播
    if (!this._interruptionBound) {
      this._interruptionBound = true;
      try {
        const dyObj = (typeof window !== 'undefined' && window.dy) || (typeof dy !== 'undefined' ? dy : null);
        if (dyObj && typeof dyObj.onAudioInterruptionBegin === 'function') {
          dyObj.onAudioInterruptionBegin(() => { this._interrupted = true; this._pauseBgm(); });
        }
        if (dyObj && typeof dyObj.onAudioInterruptionEnd === 'function') {
          dyObj.onAudioInterruptionEnd(() => { this._interrupted = false; if (this._pageVisible) this.setPageVisible(true); });
        }
      } catch (_) {}
    }
  }

  /** 建一个可轮询的播放池（每组固定 N 个实例，round-robin） */
  _makePool(src, n) {
    const list = [];
    for (let i = 0; i < n; i++) list.push({ a: createAudioThing(src), idx: i });
    return { list, cursor: 0, src };
  }

  /** 从池里取下一个实例并从头播放（超时/未加载不抛错） */
  _fire(pool, volume = 1) {
    if (!this._poolReady) this.initPool();   // 兜底：任何音效触发前确保池已建好
    if (!pool || !pool.list || !pool.list.length) return;
    const item = pool.list[pool.cursor % pool.list.length];
    pool.cursor = (pool.cursor + 1) % pool.list.length;
    const a = item && item.a;
    if (!a) return;
    const v = Math.max(0, Math.min(1, volume));
    safe(() => { if ('volume' in a) a.volume = v; });
    rewind(a);
    safe(() => { const p = a.play && a.play(); if (p && typeof p.catch === 'function') p.catch(() => {}); });
  }

  // ───────────────────────── 生命周期 ─────────────────────────
  unlock() {
    this.unlocked = true;
    if (!this._poolReady) this.initPool();    // 用户抢在 60ms 前点击：这里兜底建池
  }

  setMuted(m) {
    this.muted = Boolean(m);
    if (this.muted) {
      // 只暂停 BGM，不清 feverActive：保留当前 bgmMode，解除静音时能按原曲目续播
      this._pauseBgm();
    } else if (this.unlocked && this.bgmWanted) {
      if (this.bgmMode === 'fever') this._startFever(true); else this._startGroove();
    }
  }


  /** 104 BPM 锁拍：暴露当前 BGM 播放进度（秒）。小站 InnerAudioContext 与浏览器 <audio> 均读 currentTime；
   *  暂停/静音/未就绪时返回 null（PLL 心跳仅在播放中推进） */
  getBgmCurrentTime() {
    try {
      if (Number.isFinite(this._simT)) return this._simT;      // 自动化测试注入的锁拍时钟（真实运行恒为 undefined）
      const a = this.bgmMode === 'fever' ? this.bgmFever : this.bgmGroove;
      if (!a || !this.bgmPlaying || this.muted) return null;
      const t = Number(a.currentTime);
      return Number.isFinite(t) && t >= 0 ? t : null;
    } catch (_) { return null; }
  }

  /** 设置 BGM 播放速率（静态 MP3 不支持变速；保留接口兼容 main.js 调用） */
  setBgmRate() {}

  /** 记录当前曲目播放位置作为续播游标（暂停/切走/静音前调用） */
  _capturePos(style, a) {
    try {
      if (a && typeof a.currentTime === 'number' && a.currentTime >= 0) this._resumeAt[style] = a.currentTime;
    } catch (_) {}
  }

  _startGroove() {
    if (!this.unlocked || this.muted) return;
    const g = this.bgmGroove, f = this.bgmFever;
    if (f) { this._capturePos('fever', f); safe(() => { f.pause && f.pause(); }); }
    // 缓动续播：同曲目从暂停断点继续（保持拍点相位），切曲/新一轮则从 0 开始
    const resumePos = this._bgmStyle === 'groove' ? this._resumeAt.groove : null;
    if (g) {
      safe(() => { g.loop = true; });
      if (resumePos != null && resumePos > 0.02) {
        if (typeof g.seek === 'function') safe(() => { g.seek(resumePos); });
        else if (typeof g.currentTime !== 'undefined') safe(() => { g.currentTime = resumePos; });
      } else {
        rewind(g);
      }
      safe(() => { if ('volume' in g) g.volume = BGM_VOL.groove; });
      safe(() => { const p = g.play && g.play(); if (p && typeof p.catch === 'function') p.catch(() => {}); });
    }
    this.bgmPlaying = true;
    this.bgmMode = 'groove';
    this.feverActive = false;
    this._bgmStyle = 'groove';
  }

  _startFever(resume = false) {
    if (!this.unlocked || this.muted) return;
    const g = this.bgmGroove, f = this.bgmFever;
    if (g) { this._capturePos('groove', g); safe(() => { g.pause && g.pause(); }); }
    // resume=true：静音/切后台恢复续播断点；false：新进入 Fever 从副歌开头起拍
    const resumePos = resume && this._bgmStyle === 'fever' ? this._resumeAt.fever : null;
    if (f) {
      safe(() => { f.loop = true; });
      safe(() => { if ('volume' in f) f.volume = BGM_VOL.fever; });
      if (resumePos != null && resumePos > 0.02) {
        if (typeof f.seek === 'function') safe(() => { f.seek(resumePos); });
        else if (typeof f.currentTime !== 'undefined') safe(() => { f.currentTime = resumePos; });
      } else {
        rewind(f);
      }
      safe(() => { const p = f.play && f.play(); if (p && typeof p.catch === 'function') p.catch(() => {}); });
    }
    this.bgmPlaying = true;
    this.bgmMode = 'fever';
    this.feverActive = true;
    this._bgmStyle = 'fever';
  }

  _pauseBgm() {
    const g = this.bgmGroove, f = this.bgmFever;
    if (this._bgmStyle === 'groove') this._capturePos('groove', g);
    if (this._bgmStyle === 'fever') this._capturePos('fever', f);
    if (g) safe(() => { g.pause && g.pause(); });
    if (f) safe(() => { f.pause && f.pause(); });
    this.bgmPlaying = false;
  }

  /** 开局 / 继续：标记需要 BGM 并播放 groove 主循环（若正在 Fever 则不打断） */
  startBgm() {
    this.bgmWanted = true;
    this.perfectStreak = 0;        // 新一局：连音爬梯归零
    this._resumeAt.groove = null;  // 新一局从第 1 拍重头开始
    this._resumeAt.fever = null;
    if (this.feverActive) return;
    this._bgmStyle = null;
    this._startGroove();
  }

  /** 结算 / 离开：停掉全部 BGM（玩法层不再想要 BGM） */
  stopBgm() {
    this.bgmWanted = false;
    this._pauseBgm();
    this._resumeAt.groove = null;
    this._resumeAt.fever = null;
    this._bgmStyle = null;
    this.bgmMode = 'groove';
    this.feverActive = false;
  }

  /** 进入 Fever（true）切到高燃曲 + 闪耀和弦；退出（false）回 groove */
  setFeverMode(active) {
    if (active) {
      this.bgmWanted = true;
      this._resumeAt.fever = null;
      this._startFever();
      this.playFeverStart();
    } else {
      this.feverActive = false;
      if (this.bgmWanted) {
        // v0.1.4：副歌结束回主曲从「半拍」起播。引擎出 Fever 时 phase=0.02（绳在头顶），
        //   PLL 目标 targetPhase=(t/拍长+0.5)%1，t=半拍 → target=0，与引擎天然对齐；
        //   原实现从 t=0 起播 → target=0.5，每次出 Fever 后永久偏半拍（≈277ms，超出旧 PLL 窗口无法自愈）。
        this._resumeAt.groove = BGM_BEAT_SEC * 0.5;
        this._bgmStyle = 'groove';
        this._startGroove();
      }
    }
  }

  /** 切后台静音 / 回前台恢复：按 bgmWanted + bgmMode 续播（暂停不改 bgmWanted） */
  setPageVisible(visible) {
    this._pageVisible = Boolean(visible);
    if (!visible) {
      this._pauseBgm();
    } else if (this.unlocked && !this.muted && this.bgmWanted) {
      // 恢复时从断点续播（不再 rewind 到 0），避免切后台回来拍子重置、PLL 大幅跳帧
      if (this.bgmMode === 'fever') this._startFever(true); else this._startGroove();
    }
  }

  // ───────────────────────── SFX 播放 ─────────────────────────
  /** 逐级节拍提示（0.26 触发）：破风扫频 + 金绳/紫绳预警 */
  playBeatCue(info = {}) {
    if (!this.unlocked || this.muted) return;
    this._fire(this.beatPool.whoosh, 0.55);
    const mode = info && info.ropeMode;
    if (mode === 'double') this._fire(this.beatPool.double, 0.6);
    else if (mode === 'feint') this._fire(this.beatPool.feint, 0.6);
  }

  /** 绳子抽地（0.50 毫秒级对齐）：底鼓 + 抽地声，玩家听觉卡点锚点 */
  playFloorSlap() {
    if (!this.unlocked || this.muted) return;
    const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    if (now - this._lastSlapAt < 90) return; // 极端保护，防同一帧双触发
    this._lastSlapAt = now;
    this._fire(this.beatPool.slap, 0.78);
  }

  /**
   * 判定音效：
   *   PERFECT / DOUBLE / FEINT / FRENZY → 按 (combo-1)%8 播 sfx_note_1..8 逐级升调
   *   SHIELD → sfx_shield
   */
  playJudge(ev = {}) {
    if (!this.unlocked || this.muted) return;
    const tag = ev && ev.tag;
    if (tag === 'SHIELD') { this.playShield(); return; }

    // ① PERFECT 家族：独享高音爬梯（按 perfectStreak 逐级升调，饱满 0.86 音量）
    if (tag === 'PERFECT' || tag === 'DOUBLE' || tag === 'FEINT') {
      this.perfectStreak += 1;
      const idx = ((this.perfectStreak - 1) % 8 + 8) % 8;
      const pool = this.notePool[idx];
      if (pool) this._fire(pool, 0.86);
      return;
    }

    // ② GREAT / CLOSE：归零连音、固定低音 + 压低音量（不震动），一眼听出「只算跳过」
    if (tag === 'GREAT' || tag === 'CLOSE') {
      this.perfectStreak = 0;
      const pool = this.notePool[0];
      if (pool) this._fire(pool, 0.36);
      return;
    }

    // ③ FRENZY（Fever 狂点）：仍按 (combo-1)%8 升调，65ms 节流防爆音
    if (tag === 'FRENZY') {
      const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
      if (now - this._lastFrenzyAt < 65) return;
      this._lastFrenzyAt = now;
      const combo = Number(ev && ev.combo) || 1;
      const idx = ((combo - 1) % 8 + 8) % 8;
      const pool = this.notePool[idx];
      if (pool) this._fire(pool, 0.58);
      return;
    }
  }

  playShield() {
    if (!this.unlocked || this.muted) return;
    this._fire(this.oncePool.shield, 0.75);
  }

  playOvertake() {
    if (!this.unlocked || this.muted) return;
    this._fire(this.oncePool.overtake, 0.75);
  }

  playFeverStart() {
    if (!this.unlocked || this.muted) return;
    this._fire(this.oncePool.feverStart, 0.85);
  }

  playTrip() {
    this.perfectStreak = 0;
    if (!this.unlocked || this.muted) return;
    this._fire(this.oncePool.trip, 0.8);
  }

  /** 旧接口：界面点按的轻音（复用木琴 5/6 阶） */
  playTone() {
    if (!this.unlocked || this.muted) return;
    const p = this.notePool[4] || this.notePool[0];
    if (p) this._fire(p, 0.45);
  }

  playUpbeatGroove() {}
}
