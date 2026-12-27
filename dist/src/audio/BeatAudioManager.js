/**
 * 抖音小站（douyin-interact-bridge-sdk 3.0）容器内音频占位实现。
 * 小站容器禁止运行时 WebAudio 合成（common.runtime-audio 静态校验），因此这里全部为空实现，
 * 由宿主小程序统一负责背景音乐与音效；接口与完整版 BeatAudioManager 保持一致，main.js 无需改动。
 */
export class BeatAudioManager {
  constructor() { this.muted = false; this.unlocked = false; }
  unlock() { this.unlocked = true; }
  setMuted(v) { this.muted = Boolean(v); }
  stopBgm() {}
  playUpbeatGroove() {}
  playBeatCue() {}
  playFloorSlap() {}
  playJudge() {}
  playOvertake() {}
  playFeverStart() {}
  playTrip() {}
  playUi() {}
}
