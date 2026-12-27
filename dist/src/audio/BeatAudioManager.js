/**
 * 街机级多轨动态节拍合成器 (纯 Web Audio API · 零外部依赖 · 零 fetch 联网请求)
 * - 彻底移除 网络请求 探测，100% 满足抖音小站离线容器审查
 * - 随跳绳旋转相位 (phase) 实时驱动：反拍 Hi-Hat & 弹跳贝斯 + 下劈破风声 + 贴地抽绳音爆 + 底鼓
 * - 连续 PERFECT 触发 12 阶清脆水晶五声音阶爬升 + 高连击琶音伴奏 + 超车号角和弦
 */

// 12 阶明亮五声音阶（越连击音调越燃）
const PENTATONIC_LADDER = [
  523.25, 587.33, 659.25, 783.99, 880.00,
  1046.50, 1174.66, 1318.51, 1567.98, 1760.00,
  2093.00, 2349.32,
];

// 活力 4 小节流行电音低音走向 (F -> G -> Em -> Am)
const BASS_ROOTS = [174.61, 196.00, 164.81, 220.00];

export class BeatAudioManager {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.masterGain = null;
    this.noiseBuffer = null;
    this.barStep = 0;
    this.bgmPlaying = false;
  }

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = 0.88;
        this.masterGain.connect(this.ctx.destination);
        this._buildNoiseBuffer();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  _buildNoiseBuffer() {
    if (!this.ctx || this.noiseBuffer) return;
    const sr = this.ctx.sampleRate;
    const len = Math.floor(sr * 0.35);
    const buf = this.ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;
  }

  destination() {
    return this.masterGain || (this.ctx && this.ctx.destination);
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.masterGain && this.ctx) {
      try {
        const now = this.ctx.currentTime;
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.linearRampToValueAtTime(this.muted ? 0 : 0.88, now + 0.04);
      } catch (_) {}
    }
  }

  startBgm() {
    this.bgmPlaying = true;
    this.barStep = 0;
  }

  setBgmRate() {}

  stopBgm() {
    this.bgmPlaying = false;
  }

  /** 反拍律动（phase 经过头顶 0.0 时触发）：清脆踩镲 + 弹性合成器贝斯 */
  playUpbeatGroove({ bpm = 92, combo = 0, isFever = false } = {}) {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const root = BASS_ROOTS[this.barStep % BASS_ROOTS.length];
    this.barStep++;

    // 1. 清脆高通踩镲 Hi-Hat
    this._playFilteredNoise(now, 0.045, 7200, 'highpass', isFever ? 0.14 : 0.09);

    // 2. Q弹暖色贝斯（连击越高越饱满）
    const bassFreq = isFever ? root * 1.0 : root * 0.5;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = isFever || combo >= 10 ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(bassFreq, now);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(isFever ? 1150 : 620, now);
    filter.frequency.exponentialRampToValueAtTime(190, now + 0.16);

    const vol = isFever ? 0.22 : (combo >= 5 ? 0.16 : 0.12);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

    osc.connect(filter).connect(gain).connect(this.destination());
    osc.start(now);
    osc.stop(now + 0.19);

    // 3. Fever 或 12+ 连击时叠加轻快八分音符电音和弦泛音
    if (isFever || combo >= 12) {
      const fifth = root * 3;
      this.playTone(fifth, now + (30 / bpm) * 0.5, 0.08, 'sine', isFever ? 0.11 : 0.07);
    }
  }

  /** 绳子下劈前的破风预告（phase 经过 0.26 时触发） */
  playBeatCue({ ropeMode = 'normal', isFever = false } = {}) {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;

    // 挥绳破风声 (Bandpass 噪声扫频 "嗖—")
    this._playWhoosh(now, isFever ? 1600 : 1150, isFever ? 0.16 : 0.11);

    // 花式跳绳高辨识度听觉预警
    if (ropeMode === 'double') {
      // 金绳双摇：双声急促高音电子哨 ("哔-哔!")
      this.playTone(1046.5, now, 0.055, 'triangle', 0.20);
      this.playTone(1567.98, now + 0.068, 0.07, 'triangle', 0.24);
    } else if (ropeMode === 'feint') {
      // 紫绳鬼步：搓碟慢动作降调音效
      const fOsc = this.ctx.createOscillator();
      const fGain = this.ctx.createGain();
      fOsc.type = 'sawtooth';
      fOsc.frequency.setValueAtTime(580, now);
      fOsc.frequency.exponentialRampToValueAtTime(175, now + 0.21);
      fGain.gain.setValueAtTime(0.15, now);
      fGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      fOsc.connect(fGain).connect(this.destination());
      fOsc.start(now);
      fOsc.stop(now + 0.23);
    }
  }

  /** 绳子抽过圆台最低点（phase = 0.50）的鼓点 + 抽地脆响（视听毫秒级对齐！） */
  playFloorSlap({ isFever = false, skinKey = 'classic' } = {}) {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;

    // 1. 饱满街机底鼓 Kick
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isFever ? 168 : 146, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.12);
    gain.gain.setValueAtTime(isFever ? 0.36 : 0.30, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(gain).connect(this.destination());
    osc.start(now);
    osc.stop(now + 0.14);

    // 2. 绳体抽击地面的短促清脆啪声（不同皮肤微调音色趣味）
    if (skinKey === 'laser') {
      this.playTone(920, now, 0.045, 'sawtooth', 0.11);
    } else {
      const freq = skinKey === 'scallion' ? 2100 : skinKey === 'ramen' ? 1450 : 2800;
      this._playFilteredNoise(now, 0.032, freq, 'bandpass', 0.14);
    }
  }

  /** 判定与连击音阶爽感反馈 */
  playJudge({ tag, combo = 1, isFever = false } = {}) {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;

    if (tag === 'PERFECT') {
      const idx = Math.min(PENTATONIC_LADDER.length - 1, Math.max(0, combo - 1));
      const note = PENTATONIC_LADDER[idx];
      // 主晶莹音符 + 五度/八度泛音 + 轻脆拍手声
      this.playTone(note, now, 0.15, 'triangle', 0.25);
      this.playTone(note * 1.5, now + 0.018, 0.12, 'sine', 0.13);
      if (combo >= 6 || isFever) {
        this.playTone(note * 2, now + 0.035, 0.11, 'sine', 0.09);
      }
      this._playFilteredNoise(now, 0.038, 3600, 'bandpass', 0.12);
    } else if (tag === 'DOUBLE') {
      // 金绳二连摇命中：高燃三连音爆裂琶音
      this.playTone(1046.50, now, 0.08, 'triangle', 0.24);
      this.playTone(1318.51, now + 0.045, 0.09, 'triangle', 0.24);
      this.playTone(1567.98, now + 0.09, 0.18, 'sine', 0.28);
      this._playFilteredNoise(now + 0.04, 0.06, 4200, 'highpass', 0.15);
    } else if (tag === 'FEINT') {
      // 紫绳鬼步神接：重拍回归 + 华丽合成器和弦
      this.playTone(659.25, now, 0.10, 'triangle', 0.24);
      this.playTone(987.77, now + 0.04, 0.12, 'triangle', 0.24);
      this.playTone(1318.51, now + 0.08, 0.20, 'sine', 0.26);
    } else if (tag === 'SHIELD') {
      this.playTone(587.33, now, 0.10, 'triangle', 0.24);
      this.playTone(1174.66, now + 0.06, 0.20, 'sine', 0.26);
    } else if (tag === 'CLOSE') {
      this.playTone(392.00, now, 0.08, 'triangle', 0.18);
      this.playTone(493.88, now + 0.05, 0.09, 'sine', 0.15);
    } else {
      // GREAT
      this.playTone(523.25, now, 0.10, 'sine', 0.19);
    }
  }

  /** 超越全球对手时的号角凯旋音 */
  playOvertake() {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    [783.99, 987.77, 1174.66, 1567.98].forEach((hz, i) => {
      this.playTone(hz, now + i * 0.048, 0.18, 'triangle', 0.18);
    });
  }

  playFeverStart() {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.50, 1318.51].forEach((hz, idx) => {
      this.playTone(hz, now + idx * 0.045, 0.22, 'triangle', 0.22);
    });
    this._playFilteredNoise(now, 0.18, 2800, 'highpass', 0.16);
  }

  playTrip() {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(210, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.30);
    gain.gain.setValueAtTime(0.26, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    osc.connect(gain).connect(this.destination());
    osc.start(now);
    osc.stop(now + 0.33);
  }

  _playWhoosh(startTime, peakFreq = 1200, volume = 0.12) {
    if (!this.noiseBuffer) this._buildNoiseBuffer();
    if (!this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 2.2;
    filter.frequency.setValueAtTime(380, startTime);
    filter.frequency.exponentialRampToValueAtTime(peakFreq, startTime + 0.09);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.linearRampToValueAtTime(volume, startTime + 0.045);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.12);
    src.connect(filter).connect(gain).connect(this.destination());
    src.start(startTime);
    src.stop(startTime + 0.13);
  }

  _playFilteredNoise(startTime, duration, freq, filterType = 'highpass', volume = 0.1) {
    if (!this.noiseBuffer) this._buildNoiseBuffer();
    if (!this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, startTime);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
    src.connect(filter).connect(gain).connect(this.destination());
    src.start(startTime);
    src.stop(startTime + duration + 0.01);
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
    osc.stop(startTime + duration + 0.015);
  }
}
