/**
 * 抖音小游戏 SDK 适配层
 * 在抖音宿主环境自动调用 tt.* 原生能力；在本地浏览器预览时安全降级，方便 WorkBuddy 联调
 */

export class DouyinAdapter {
  constructor() {
    this.isDouyin = typeof window !== 'undefined' && typeof window.tt !== 'undefined';
    this.recorder = null;
    this.lastVideoPath = null;

    if (this.isDouyin && typeof window.tt.getGameRecorderManager === 'function') {
      this.recorder = window.tt.getGameRecorderManager();
      this.recorder.onStop((res) => {
        this.lastVideoPath = res?.videoPath || null;
      });
    }
  }

  vibrate(level = 'light') {
    if (this.isDouyin && window.tt.vibrateShort) {
      window.tt.vibrateShort({ type: level }); // light | medium | heavy
    } else if (navigator.vibrate) {
      navigator.vibrate(level === 'heavy' ? 32 : level === 'medium' ? 18 : 10);
    }
  }

  startRecording() {
    if (this.recorder) {
      this.lastVideoPath = null;
      this.recorder.start({ duration: 60 });
    }
  }

  stopRecording() {
    if (this.recorder) {
      this.recorder.stop();
    }
  }

  shareHighlightVideo({ score, bpm }) {
    if (this.isDouyin && this.lastVideoPath && window.tt.shareAppMessage) {
      window.tt.shareAppMessage({
        channel: 'video',
        title: `我在《节奏跳绳王》跳到 ${score} 分（${bpm} BPM），谁敢来挑战我的幽灵录像？`,
        extra: {
          videoPath: this.lastVideoPath,
          videoTopics: ['节奏跳绳王', '抖音小游戏', '手速挑战'],
        },
      });
      return true;
    }
    // 本地预览不做阻塞式弹窗，返回 false 由调用方给出轻量提示
    return false;
  }

  /** 激励视频复活（接入时填入真实的 adUnitId） */
  showRewardedReviveAd(adUnitId = 'REPLACE_WITH_DOUYIN_AD_UNIT_ID') {
    return new Promise((resolve) => {
      if (!this.isDouyin || !window.tt.createRewardedVideoAd) {
        // 本地测试直接放行复活
        resolve(true);
        return;
      }
      const ad = window.tt.createRewardedVideoAd({ adUnitId });
      ad.onClose((res) => {
        resolve(Boolean(res && res.isEnded));
      });
      ad.show().catch(() => {
        ad.load().then(() => ad.show()).catch(() => resolve(false));
      });
    });
  }

  safeStorageGet(key, fallback = '') {
    try { return localStorage.getItem(key) ?? fallback; } catch (_) { return fallback; }
  }

  safeStorageSet(key, value) {
    try { localStorage.setItem(key, value); } catch (_) {}
  }

  submitScore(score) {
    const prev = Number(this.safeStorageGet('rr_best_score', '0') || 0);
    if (score > prev) this.safeStorageSet('rr_best_score', String(score));

    if (this.isDouyin && window.tt.setImRankData) {
      window.tt.setImRankData({
        dataType: 0,
        value: String(score),
        priority: 0,
        zoneId: 'default',
      });
    }
    return Math.max(prev, score);
  }
}
