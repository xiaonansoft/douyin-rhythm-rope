/**
 * 动态节拍音效管理器 (Web Audio API)
 * - 零外部依赖即可播放鼓点、风声预告、五声音阶连续 Perfect 升调、双摇/鬼步提示音
 * - 后续可将真人录制或 AI 生成的音效放入 assets/audio/ 替换合成器
 */

const PENTATONIC_HZ = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];

export class BeatAudioManager {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.masterGain = null;
    // 可选外部素材覆盖：放入 assets/audio/ 即自动加载；缺失则走内置合成器
    this.bgmEl = null;
    this.bgmPlaying = false;
    this.ext = {
      bgm: 'assets/audio/bgm_loop.mp3',
      whoosh: 'assets/audio/sfx_whoosh.wav',
      perfect: 'assets/audio/sfx_perfect.wav',
    };
    this.extBuffers = {};
    this.extAvailable = {};
  }

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = 0.9;
        this.masterGain.connect(this.ctx.destination);
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
    this.loadExternalAssets();
  }

  /** 异步探测 assets/audio/ 下是否放了自定义素材（不存在则静默回退到合成器） */
  async loadExternalAssets() {
    if (!this.ctx || this._extTried) return;
    this._extTried = true;
    const probe = async (key, url) => {
      try {
        const res = await fetch(url, { method: 'HEAD' });
        if (!res.ok) return;
        this.extAvailable[key] = true;
        if (key === 'bgm') {
          this.bgmEl = new Audio(url);
          this.bgmEl.loop = true;
          this.bgmEl.volume = 0.8;
        } else {
          const buf = await res.arrayBuffer();
          const decoded = await this.ctx.decodeAudioData(buf.slice(0));
          this.extBuffers[key] = decoded;
        }
      } catch (_) { /* 无可选素材，忽略 */ }
    };
    await Promise.all([
      probe('bgm', this.ext.bgm),
      probe('whoosh', this.ext.whoosh),
      probe('perfect', this.ext.perfect),
    ]);
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.bgmEl) this.bgmEl.muted = this.muted;
    if (this.masterGain && this.ctx) {
      try {
        this.masterGain.gain.cancelScheduledValues(this.ctx.currentTime);
        this.masterGain.gain.linearRampToValueAtTime(this.muted ? 0 : 0.9, this.ctx.currentTime + 0.05);
      } catch (_) {}
    }
  }

  /** 播放自定义 BGM（如有），按当前 BPM 做 playbackRate 微调 */
  startBgm() {
    if (!this.bgmEl || this.muted) return;
    try { this.bgmEl.currentTime = 0; this.bgmEl.playbackRate = 1; } catch (_) {}
    this.bgmEl.play().then(() => { this.bgmPlaying = true; }).catch(() => {});
  }

  setBgmRate(bpm = 92) {
    if (this.bgmEl) {
      // 以 92 BPM 为基准线性变调，限制在合理范围
      this.bgmEl.playbackRate = Math.min(1.6, Math.max(0.75, bpm / 92));
    }
  }

  stopBgm() {
    this.bgmPlaying = false;
    if (this.bgmEl) { try { this.bgmEl.pause(); } catch (_) {} }
  }

  /** 每一圈绳子下劈前的听觉预告 */
  playBeatCue({ bpm = 92, ropeMode = 'normal', isFever = false } = {}) {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    this.setBgmRate(bpm);

    // 自定义挥绳风声（若用户放了 assets/audio/sfx_whoosh.wav）
    if (this.extBuffers.whoosh) {
      const src = this.ctx.createBufferSource();
      const g = this.ctx.createGain();
      src.buffer = this.extBuffers.whoosh;
      g.gain.setValueAtTime(0.35, now);
      src.connect(g).connect(this.destination());
      src.start(now);
    }

    // 低音底鼓（节拍器）
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isFever ? 155 : 130, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.11);
    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(gain).connect(this.destination());
    osc.start(now);
    osc.stop(now + 0.13);

    // 花式特征预告音
    if (ropeMode === 'double') {
      this.playTone(987.77, now, 0.055, 'triangle', 0.16);
      this.playTone(1318.51, now + 0.065, 0.065, 'triangle', 0.18);
    } else if (ropeMode === 'feint') {
      const fOsc = this.ctx.createOscillator();
      const fGain = this.ctx.createGain();
      fOsc.type = 'sawtooth';
      fOsc.frequency.setValueAtTime(520, now);
      fOsc.frequency.exponentialRampToValueAtTime(210, now + 0.18);
      fGain.gain.setValueAtTime(0.12, now);
      fGain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
      fOsc.connect(fGain).connect(this.destination());
      fOsc.start(now);
      fOsc.stop(now + 0.2);
    }
  }

  /** 判定与连击音阶反馈 */
  playJudge({ tag, combo = 1 } = {}) {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;

    if (tag === 'PERFECT' && this.extBuffers.perfect) {
      const src = this.ctx.createBufferSource();
      const g = this.ctx.createGain();
      src.buffer = this.extBuffers.perfect;
      g.gain.setValueAtTime(0.55, now);
      src.connect(g).connect(this.destination());
      src.start(now);
      return;
    }

    if (tag === 'PERFECT') {
      const note = PENTATONIC_HZ[(Math.max(1, combo) - 1) % PENTATONIC_HZ.length];
      this.playTone(note, now, 0.13, 'triangle', 0.22);
      this.playTone(note * 1.5, now + 0.02, 0.1, 'sine', 0.1);
    } else if (tag === 'DOUBLE') {
      this.playTone(1046.5, now, 0.08, 'square', 0.14);
      this.playTone(1567.98, now + 0.05, 0.14, 'triangle', 0.22);
    } else if (tag === 'FEINT') {
      this.playTone(659.25, now, 0.08, 'triangle', 0.2);
      this.playTone(987.77, now + 0.05, 0.1, 'triangle', 0.2);
      this.playTone(1318.51, now + 0.1, 0.16, 'sine', 0.22);
    } else if (tag === 'SHIELD') {
      this.playTone(440, now, 0.12, 'sine', 0.2);
      this.playTone(880, now + 0.07, 0.16, 'triangle', 0.2);
    } else {
      this.playTone(440, now, 0.09, 'sine', 0.16);
    }
  }

  playFeverStart() {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((hz, idx) => {
      this.playTone(hz, now + idx * 0.055, 0.18, 'triangle', 0.2);
    });
  }

  playTrip() {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(55, now + 0.28);
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    osc.connect(gain).connect(this.destination());
    osc.start(now);
    osc.stop(now + 0.31);
  }

  destination() {
    return this.masterGain || (this.ctx && this.ctx.destination);
  }

  playTone(freq, startTime, duration, type = 'sine', volume = 0.18) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);
    gain.gain.setValueAtTime(volume, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
    osc.connect(gain).connect(this.destination());
    osc.start(startTime);
    osc.stop(startTime + duration + 0.01);
  }
}
