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
    this.loaded = false;          // 本地缓存（或云端快照）是否已就绪
    this._cloudSettled = false;   // 云端 loadArchive 是否已成功返回（含确认不存在）
    this._cloudTimer = null;
    this._cloudDeadline = 0;
    this.onLateArchive = null;    // 云端晚到回调：main.js 用它刷新 UI.best
  }

  _applyCloud(raw, late = false) {
    if (!raw) return false;
    let data = raw;
    if (raw && typeof raw === 'object' && 'archive' in raw) {
      if (raw.ok === false || raw.exist === false) return false;
      data = raw.archive;
    }
    if (typeof data === 'string') {
      try { data = JSON.parse(data); } catch (_) { return false; }
    }
    if (!data || typeof data !== 'object') return false;
    const cloud = this._merge(data);
    if (late) {
      // 晚到：bestScore 取最大、unlockedIds 取并集，避免弱网下云端旧档覆盖本地新进度
      this.archive.bestScore = Math.max(this.archive.bestScore || 0, cloud.bestScore || 0);
      this.archive.unlockedIds = Array.from(new Set([...(this.archive.unlockedIds || []), ...(cloud.unlockedIds || [])]));
      if (cloud.selectedCharId && this.archive.selectedCharId === DEFAULT_ARCHIVE.selectedCharId) this.archive.selectedCharId = cloud.selectedCharId;
      if (cloud.ropeSkin && this.archive.ropeSkin === DEFAULT_ARCHIVE.ropeSkin) this.archive.ropeSkin = cloud.ropeSkin;
      this._persistLocal();
      try { this.onLateArchive && this.onLateArchive(this.archive); } catch (_) {}
    } else {
      this.archive = cloud;
    }
    return true;
  }

  async init() {
    // 1) 本地缓存先行（同步，立即可用）
    let localOk = false;
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) { this.archive = this._merge(JSON.parse(saved)); localOk = true; }
    } catch (_) {}
    this.loaded = true;

    // 2) SDK 3.0 合同：dy.loadArchive() 无参调用、返回 Promise<{ ok, exist, archive } | raw>
    //    800ms 内没回来就先用本地继续跑；原始 Promise 的晚到结果仍会合并（最长保护 2.5s 内禁止覆盖云端）
    if (hasDy() && typeof window.dy.loadArchive === 'function') {
      try {
        const ret = window.dy.loadArchive();
        const pr = Promise.resolve(ret);
        this._cloudTimer = setTimeout(() => {
          if (!this._cloudSettled) {
            this._cloudSettled = true; // 给足 2.5s 仍没回来 → 视为云端不可用，允许后续正常写云
            this._cloudTimer = null;
          }
        }, 2500);
        pr.then((raw) => {
          const fresh = this._applyCloud(raw, localOk);
          this._cloudSettled = true;
          if (this._cloudTimer) { clearTimeout(this._cloudTimer); this._cloudTimer = null; }
          if (fresh) {
            this._persistLocal();
            try { this.onLateArchive && this.onLateArchive(this.archive); } catch (_) {}
          }
        }).catch(() => {
          this._cloudSettled = true;
          if (this._cloudTimer) { clearTimeout(this._cloudTimer); this._cloudTimer = null; }
        });
        // 只看 800ms：等不到就直接进入游戏（云端结果在后台合并）
        await Promise.race([pr.catch(() => null), new Promise((resolve) => setTimeout(() => resolve(null), 800))]);
      } catch (_) {
        this._cloudSettled = true;
      }
    } else {
      this._cloudSettled = true;
    }
    return this.archive;
  }

  _persistLocal() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.archive)); } catch (_) {}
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
    // 云端首读未 settled 前只写本地缓存，绝不覆盖云端（防弱网下把云端好档写成默认空档）
    if (this._cloudSettled && hasDy() && typeof window.dy.saveArchive === 'function') {
      try { const pr = window.dy.saveArchive(payload); if (pr && typeof pr.catch === 'function') pr.catch(() => {}); } catch (_) {}
    }
    this._persistLocal();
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
