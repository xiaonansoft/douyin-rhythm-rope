/**
 * 抖音小站 DouBridge (dy SDK 3.0) 云存档、震动与生命周期适配
 * - 抖音小站包纯走全局 dy 云存档；独立网页版自动启用浏览器本地存储回退
 * - 零联网请求（无 fetch / XHR / WebSocket），100% 符合小站离线包规范
 */

const STORAGE_KEY = 'rr_archive_v1';
const SKIN_NAMES = { classic: '经典竞技绳', scallion: '山东大葱', ramen: '兰州拉面', cable: '120W 闪充线', laser: '赛博光剑' };
const CHAR_NAMES = { girl: '球场看板娘·美咲', boy: '街头鬼步舞娘·小葵', panda: '熊猫丸子娘·桃桃', duck: '剑道部黑长直·凛' };
const DEFAULT_ARCHIVE = {
  bestScore: 0,
  selectedCharId: 'girl',
  unlockedIds: ['girl', 'boy'],
  ropeSkin: 'classic',
  unlockedSkins: ['classic'],   // 盲盒武器/皮肤解锁进度（持久化；老存档按 bestScore / unlockedIds 自动补齐）
};

/** 盲盒解锁表：武器与角色穿插（每 10~15 分必有一次开箱惊喜）
 *  classic 0 / scallion 山东大葱 10 / ramen 兰州拉面 25 / panda 国潮少女·桃桃(角色) 35 / cable 120W 闪充线 45 / laser 赛博光剑 65 / duck 酷盖街舞·潮鸭(角色) 75 */
export const SKIN_UNLOCKS = [
  { id: 'classic',  score: 0 },
  { id: 'scallion', score: 10 },
  { id: 'ramen',    score: 20 },
  { id: 'cable',    score: 35 },
  { id: 'laser',    score: 65 },
];
export const CHAR_UNLOCKS = [
  { id: 'panda', score: 25 },
  { id: 'duck',  score: 50 },
];

function skinsForBestScore(bestScore) {
  const out = ['classic'];
  for (const s of SKIN_UNLOCKS) {
    if (bestScore >= s.score && !out.includes(s.id)) out.push(s.id);
  }
  return out;
}

function hasDy() {
  return typeof window !== 'undefined' && typeof window.dy !== 'undefined' && window.dy;
}

export class DouBridgeStore {
  constructor() {
    this.archive = { ...DEFAULT_ARCHIVE, unlockedIds: [...DEFAULT_ARCHIVE.unlockedIds] };
    this._sessionDirty = false;   // 本次会话是否已产生进度写入（决定云档到达时覆盖还是合并）
    this._cloudSaveTimer = null;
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
    if (!late && !this._sessionDirty) {
      // 本地无缓存且本次会话尚未产生任何进度：直接采用云端档
      this.archive = cloud;
      return true;
    }
    {
      // 合并：bestScore 取最大、unlockedIds / unlockedSkins / openedBoxes 取并集，避免弱网下云端旧档覆盖本地新进度
      // v0.1.4：① 本地无缓存（首装或原生无本地存储）但已打完一局时也走合并（原实现整档覆盖会丢分）；
      //         ② openedBoxes 纳入并集（原实现遗漏 → 换设备/清缓存后盲盒重复开）
      this.archive.bestScore = Math.max(this.archive.bestScore || 0, cloud.bestScore || 0);
      this.archive.unlockedIds = Array.from(new Set([...(this.archive.unlockedIds || []), ...(cloud.unlockedIds || [])]));
      this.archive.unlockedSkins = Array.from(new Set([...(this.archive.unlockedSkins || ['classic']), ...(cloud.unlockedSkins || ['classic']), ...skinsForBestScore(this.archive.bestScore)]));
      this.archive.openedBoxes = Array.from(new Set([...(this.archive.openedBoxes || []), ...(cloud.openedBoxes || [])]));
      if (cloud.selectedCharId && this.archive.selectedCharId === DEFAULT_ARCHIVE.selectedCharId) this.archive.selectedCharId = cloud.selectedCharId;
      if (cloud.ropeSkin && this.archive.ropeSkin === DEFAULT_ARCHIVE.ropeSkin) this.archive.ropeSkin = cloud.ropeSkin;
      this._persistLocal();
      // 本地比云端更新时才回写云端（settled 后由 init 触发），避免每次启动都无谓写云
      const len = (a) => (Array.isArray(a) ? a.length : 0);
      this._needCloudPush = this.archive.bestScore > (cloud.bestScore || 0)
        || len(this.archive.unlockedIds) > len(cloud.unlockedIds)
        || len(this.archive.unlockedSkins) > len(cloud.unlockedSkins)
        || len(this.archive.openedBoxes) > len(cloud.openedBoxes);
      if (late) { try { this.onLateArchive && this.onLateArchive(this.archive); } catch (_) {} }
    }
    return true;
  }

  async init() {
    // 1) 本地缓存先行（独立网页版同步读取，抖音小站包纯走 dy.loadArchive 云存档）
    let localOk = false;
    /* @WEB_ONLY_START */
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) { this.archive = this._merge(JSON.parse(saved)); localOk = true; }
    } catch (_) {}
    /* @WEB_ONLY_END */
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
          if (this._needCloudPush) { this._needCloudPush = false; this.save(); }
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
    /* @WEB_ONLY_START */
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.archive)); } catch (_) {}
    /* @WEB_ONLY_END */
  }

  _merge(data = {}) {
    const merged = { ...DEFAULT_ARCHIVE, ...(data || {}) };
    merged.bestScore = Number(merged.bestScore) || 0;
    merged.unlockedIds = Array.isArray(merged.unlockedIds) && merged.unlockedIds.length
      ? Array.from(new Set([...DEFAULT_ARCHIVE.unlockedIds, ...merged.unlockedIds]))
      : [...DEFAULT_ARCHIVE.unlockedIds];
    // 兼容老存档：无 unlockedSkins 时按 bestScore 自动补齐，并回溯已解锁角色对应皮肤
    const savedSkins = Array.isArray(merged.unlockedSkins) ? merged.unlockedSkins : [];
    merged.unlockedSkins = Array.from(new Set(['classic', ...savedSkins]));
    for (const s of SKIN_UNLOCKS) if (merged.bestScore >= s.score && !merged.unlockedSkins.includes(s.id)) merged.unlockedSkins.push(s.id);
    // 已解锁角色对应分数以下的皮肤也一并补齐
    if (merged.unlockedIds.includes('panda')) for (const s of SKIN_UNLOCKS) if (s.score <= 25 && !merged.unlockedSkins.includes(s.id)) merged.unlockedSkins.push(s.id);
    if (merged.unlockedIds.includes('duck')) for (const s of SKIN_UNLOCKS) if (s.score <= 50 && !merged.unlockedSkins.includes(s.id)) merged.unlockedSkins.push(s.id);
    if (!merged.unlockedSkins.includes(merged.ropeSkin)) merged.ropeSkin = 'classic';
    return merged;
  }

  save() {
    this._sessionDirty = true;
    this._persistLocal();
    // 云端首读未 settled 前只写本地缓存，绝不覆盖云端（防弱网下把云端好档写成默认空档）
    if (!(this._cloudSettled && hasDy() && typeof window.dy.saveArchive === 'function')) return;
    // v0.1.4：云写合并节流——一局结算会连续触发 setSelectedChar/submitScore/markBoxOpened 3~4 次，
    //   250ms 内合并为 1 次 saveArchive（本地缓存仍实时写入，不丢进度）
    if (this._cloudSaveTimer) return;
    this._cloudSaveTimer = setTimeout(() => {
      this._cloudSaveTimer = null;
      try {
        const pr = window.dy.saveArchive(JSON.stringify(this.archive));
        if (pr && typeof pr.catch === 'function') pr.catch(() => {});
      } catch (_) {}
    }, 250);
  }

  get bestScore() { return this.archive.bestScore; }
  get selectedCharId() { return this.archive.selectedCharId; }
  get unlockedIds() { return this.archive.unlockedIds; }
  get ropeSkin() { return this.archive.ropeSkin; }
  get unlockedSkins() { return this.archive.unlockedSkins || ['classic']; }

  isUnlocked(id) { return this.archive.unlockedIds.includes(id); }
  isSkinUnlocked(id) { return (this.archive.unlockedSkins || ['classic']).includes(id); }

  /** 记录盲盒开箱结果（结算卡关闭/立即装备后调用，避免重复触发） */
  markBoxOpened(ids = []) {
    if (!Array.isArray(this.archive.openedBoxes)) this.archive.openedBoxes = [];
    let changed = false;
    for (const id of ids) { if (id && !this.archive.openedBoxes.includes(id)) { this.archive.openedBoxes.push(id); changed = true; } }
    if (changed) this.save();
    return changed;
  }
  hasOpenedBox(id) { return !id || (Array.isArray(this.archive.openedBoxes) ? this.archive.openedBoxes : []).includes(id); }

  /** 下一个盲盒目标（武器优先按分数、角色穿插）：返回 { kind:'skin'|'char', id, name, score, need } 或 null */
  nextUnlockGoal(score = this.archive.bestScore) {
    const cands = [];
    for (const s of SKIN_UNLOCKS) if (s.score > 0 && !this.isSkinUnlocked(s.id)) cands.push({ kind: 'skin', id: s.id, name: (SKIN_NAMES[s.id] || s.id), score: s.score });
    for (const c of CHAR_UNLOCKS) if (!this.isUnlocked(c.id)) cands.push({ kind: 'char', id: c.id, name: (CHAR_NAMES[c.id] || c.id), score: c.score });
    cands.sort((a, b) => a.score - b.score);
    return cands[0] || null;
  }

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
    const newlyUnlockedSkins = [];
    const isNewRecord = score > this.archive.bestScore;
    if (isNewRecord) this.archive.bestScore = score;
    for (const ch of roster) {
      if (score >= (ch.unlockScore || 0) && !this.archive.unlockedIds.includes(ch.id)) {
        this.archive.unlockedIds.push(ch.id);
        newlyUnlocked.push(ch.id);
      }
    }
    // 盲盒武器解锁：分数达标即开箱（单局任意时刻达标也可在局内实时开，但留到结算前统一开箱）
    const skins = this.archive.unlockedSkins || (this.archive.unlockedSkins = ['classic']);
    for (const s of SKIN_UNLOCKS) {
      if (score >= s.score && !skins.includes(s.id)) {
        skins.push(s.id);
        if (s.score > 0) newlyUnlockedSkins.push(s.id);
      }
    }
    this.save();
    return { best: this.archive.bestScore, newlyUnlocked, newlyUnlockedSkins, isNewRecord };
  }

  vibrateShort(type = 'medium') {
    if (hasDy() && typeof window.dy.vibrateShort === 'function') {
      try { window.dy.vibrateShort({ type }); } catch (_) {
        try { window.dy.vibrateShort({}); } catch (__) {}
      }
    } else if (typeof navigator !== 'undefined' && navigator.vibrate) {
      try { navigator.vibrate(type === 'light' ? 10 : 18); } catch (_) {}
    }
  }

  vibrateLong() {
    if (hasDy() && typeof window.dy.vibrateLong === 'function') {
      try { window.dy.vibrateLong({}); } catch (_) {}
    } else if (hasDy() && typeof window.dy.vibrateShort === 'function') {
      try { window.dy.vibrateShort({ type: 'heavy' }); } catch (_) {}
    } else if (typeof navigator !== 'undefined' && navigator.vibrate) {
      try { navigator.vibrate(32); } catch (_) {}
    }
  }

  // v0.1.4：已删除 onLifecycle()（第二个 dy.onLifecycleChange 监听，违反「生命周期单入口」规范）与
  //   getSafeTop()（误把 watchSafeArea 当同步取值用）；生命周期与安全区统一由 DySiteRuntime 管理。
}
