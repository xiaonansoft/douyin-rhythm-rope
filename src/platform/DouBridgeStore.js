/**
 * 抖音小站 DouBridge (douyin-interact-bridge-sdk 3.0) 存档与生命周期适配
 * - 仅使用全局 dy，调用前必须判空；本地浏览器自动回退 localStorage
 * - 存档内容 { bestScore, selectedCharId, unlockedIds, ropeSkin }，总 JSON < 2KB
 * - 严禁联网请求（无 fetch / XHR / WebSocket）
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

  /** 初始化：优先 dy.loadArchive，其次 localStorage */
  async init() {
    if (hasDy() && typeof window.dy.loadArchive === 'function') {
      try {
        const raw = await new Promise((resolve) => {
          // dy.loadArchive 支持回调式返回
          const ret = window.dy.loadArchive((res) => resolve(res));
          if (ret && typeof ret.then === 'function') ret.then(resolve).catch(() => resolve(null));
        });
        if (raw) {
          const data = typeof raw === 'string' ? JSON.parse(raw) : raw;
          this.archive = this._merge(data);
          return this.archive;
        }
      } catch (_) { /* 失败回退本地 */ }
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
      ? Array.from(new Set(merged.unlockedIds))
      : [...DEFAULT_ARCHIVE.unlockedIds];
    merged.bestScore = Number(merged.bestScore) || 0;
    return merged;
  }

  /** 保存存档：优先 dy.saveArchive，其次 localStorage */
  save() {
    const payload = JSON.stringify(this.archive);
    if (hasDy() && typeof window.dy.saveArchive === 'function') {
      try { window.dy.saveArchive(payload); return; } catch (_) {}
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

  /** 提交分数：更新最高分，并按解锁分数解锁角色；返回 { best, newlyUnlocked: [] } */
  submitScore(score, roster = []) {
    const newlyUnlocked = [];
    if (score > this.archive.bestScore) this.archive.bestScore = score;
    for (const ch of roster) {
      if (score >= (ch.unlockScore || 0) && !this.archive.unlockedIds.includes(ch.id)) {
        this.archive.unlockedIds.push(ch.id);
        newlyUnlocked.push(ch.id);
      }
    }
    this.save();
    return { best: this.archive.bestScore, newlyUnlocked };
  }

  /** 轻震：dy.vibrateShort（PERFECT / 双摇成功时调用） */
  vibrateShort() {
    if (hasDy() && typeof window.dy.vibrateShort === 'function') {
      try { window.dy.vibrateShort(); } catch (_) {}
    } else if (typeof navigator !== 'undefined' && navigator.vibrate) {
      try { navigator.vibrate(12); } catch (_) {}
    }
  }

  /** 生命周期：切后台/划走时回调（用于静音暂停音频） */
  onLifecycle(cb) {
    this._lifecycleCb = cb;
    if (this._lifecycleBound) return;
    this._lifecycleBound = true;
    if (hasDy() && typeof window.dy.onLifecycleChange === 'function') {
      try {
        window.dy.onLifecycleChange((state) => {
          // 兼容多种状态字段命名
          const s = typeof state === 'string' ? state : (state?.state || state?.status || '');
          const hidden = /hide|background|blur|inactive/i.test(String(s));
          this._lifecycleCb?.(hidden);
        });
        return;
      } catch (_) {}
    }
    // 本地浏览器回退：visibilitychange / blur
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        this._lifecycleCb?.(document.hidden);
      });
    }
  }

  /** 安全区顶部高度（dy.watchSafeArea，若存在） */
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
