/**
 * 抖音小站 DouBridge (douyin-interact-bridge-sdk 3.0) 存档、震动与生命周期适配
 * - 严格仅使用全局 dy（调用前判空），本地浏览器自动回退 localStorage
 * - 零联网请求（无 fetch / XHR / WebSocket），100% 符合小站离线包规范
 */

const STORAGE_KEY = 'rr_archive_v1';
const DEFAULT_ARCHIVE = {
  bestScore: 0,
  selectedCharId: 'girl',
  unlockedIds: ['girl', 'boy'],
  ropeSkin: 'classic',
};

function hasDy() {
  return typeof window !== 'undefined' && typeof window.dy !== 'undefined' && window.dy;
}

export class DouBridgeStore {
  constructor() {
    this.archive = { ...DEFAULT_ARCHIVE, unlockedIds: [...DEFAULT_ARCHIVE.unlockedIds] };
    this._lifecycleBound = false;
    this._lifecycleCb = null;
  }

  async init() {
    if (hasDy() && typeof window.dy.loadArchive === 'function') {
      try {
        const raw = await new Promise((resolve) => {
          let settled = false;
          const done = (val) => { if (!settled) { settled = true; resolve(val); } };
          const ret = window.dy.loadArchive((res) => done(res));
          if (ret && typeof ret.then === 'function') ret.then(done).catch(() => done(null));
          setTimeout(() => done(null), 600);
        });
        if (raw) {
          const data = typeof raw === 'string' ? JSON.parse(raw) : raw;
          this.archive = this._merge(data);
          return this.archive;
        }
      } catch (_) {}
    }
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) this.archive = this._merge(JSON.parse(saved));
    } catch (_) {}
    return this.archive;
  }

  _merge(data = {}) {
    const merged = { ...DEFAULT_ARCHIVE, ...(data || {}) };
    merged.unlockedIds = Array.isArray(merged.unlockedIds) && merged.unlockedIds.length
      ? Array.from(new Set([...DEFAULT_ARCHIVE.unlockedIds, ...merged.unlockedIds]))
      : [...DEFAULT_ARCHIVE.unlockedIds];
    merged.bestScore = Number(merged.bestScore) || 0;
    return merged;
  }

  save() {
    const payload = JSON.stringify(this.archive);
    if (hasDy() && typeof window.dy.saveArchive === 'function') {
      try { window.dy.saveArchive(payload); } catch (_) {}
    }
    try { localStorage.setItem(STORAGE_KEY, payload); } catch (_) {}
  }

  get bestScore() { return this.archive.bestScore; }
  get selectedCharId() { return this.archive.selectedCharId; }
  get unlockedIds() { return this.archive.unlockedIds; }
  get ropeSkin() { return this.archive.ropeSkin; }

  isUnlocked(id) { return this.archive.unlockedIds.includes(id); }

  setSelectedChar(id) {
    this.archive.selectedCharId = id;
    this.save();
  }

  setRopeSkin(skin) {
    this.archive.ropeSkin = skin;
    this.save();
  }

  submitScore(score, roster = []) {
    const newlyUnlocked = [];
    const isNewRecord = score > this.archive.bestScore;
    if (isNewRecord) this.archive.bestScore = score;
    for (const ch of roster) {
      if (score >= (ch.unlockScore || 0) && !this.archive.unlockedIds.includes(ch.id)) {
        this.archive.unlockedIds.push(ch.id);
        newlyUnlocked.push(ch.id);
      }
    }
    this.save();
    return { best: this.archive.bestScore, newlyUnlocked, isNewRecord };
  }

  vibrateShort() {
    if (hasDy() && typeof window.dy.vibrateShort === 'function') {
      try { window.dy.vibrateShort(); } catch (_) {}
    } else if (typeof navigator !== 'undefined' && navigator.vibrate) {
      try { navigator.vibrate(12); } catch (_) {}
    }
  }

  vibrateLong() {
    if (hasDy() && typeof window.dy.vibrateLong === 'function') {
      try { window.dy.vibrateLong(); } catch (_) {}
    } else if (hasDy() && typeof window.dy.vibrateShort === 'function') {
      try { window.dy.vibrateShort(); } catch (_) {}
    } else if (typeof navigator !== 'undefined' && navigator.vibrate) {
      try { navigator.vibrate(28); } catch (_) {}
    }
  }

  onLifecycle(cb) {
    this._lifecycleCb = cb;
    if (this._lifecycleBound) return;
    this._lifecycleBound = true;
    if (hasDy() && typeof window.dy.onLifecycleChange === 'function') {
      try {
        window.dy.onLifecycleChange((state) => {
          const s = typeof state === 'string' ? state : (state?.state || state?.status || '');
          const hidden = /hide|background|blur|inactive/i.test(String(s));
          this._lifecycleCb?.(hidden);
        });
        return;
      } catch (_) {}
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        this._lifecycleCb?.(document.hidden);
      });
    }
  }

  getSafeTop() {
    try {
      if (hasDy() && typeof window.dy.watchSafeArea === 'function') {
        const res = window.dy.watchSafeArea((area) => area);
        if (typeof res === 'number') return res;
        if (res && typeof res.top === 'number') return res.top;
      }
    } catch (_) {}
    return 0;
  }
}
