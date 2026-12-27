/**
 * 抖音小站打包版音频桩：小站容器禁止运行时音频合成（createOscillator/createBuffer 等），
 * 保留全部公开方法为安全空实现，避免静态扫描报错。
 */
export class BeatAudioManager {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.masterGain = null;
    this.bgmPlaying = false;
  }
  unlock() {}
  setMuted(muted) { this.muted = Boolean(muted); }
  startBgm() { this.bgmPlaying = true; }
  setBgmRate() {}
  stopBgm() { this.bgmPlaying = false; }
  playUpbeatGroove() {}
  playBeatCue() {}
  playFloorSlap() {}
  playJudge() {}
  playOvertake() {}
  playFeverStart() {}
  playTrip() {}
  playTone() {}
}
