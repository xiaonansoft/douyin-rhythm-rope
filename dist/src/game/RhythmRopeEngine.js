/**
 * 《节奏跳绳王 v2》近景单人自摇 × 50跳三段试炼 × 3次破防喜剧核心引擎
 * =====================================================================
 * 对齐 docs/HARNESS_V2.md 五大准则：
 *   1. 真拍点铁律：第 1~3 跳走 104 BPM 的 0.5x 分频（两拍一摇 = 1.1538s/圈，100% 踩偶数重拍底鼓），
 *      第 4~15 跳 104 BPM，第 16~35 跳 120 BPM（解锁金绳双摇/急停假动作绳），第 36~50+ 跳 136 BPM（夜祭冲刺）；
 *   2. 近景单人自摇大特写：圆台锚点下移至 0.782*H，主角占屏高 ~48%，双手持定制 3D 握柄自摇宽幅透视绳弧（0px 脱节）；
 *   3. 三次失误潮玩破防状态机（hearts: 3 -> 2 -> 1 -> 0）：每次失误打飞头顶专属配饰 + 切换破防创可贴流汗立绘，不秒死；
 *   4. 橱窗实时持绳预览（showcasePreview）：首屏切武器立即在主角手中看到大葱/拉面/光剑/闪充线；
 *   5. 零 shadowBlur、零运行时 ctx.clip、零逐帧新建离屏 Canvas，100% 满足抖音小站性能门禁。
 */

import { STAGE_TRACKS, BGM_BPM as BASE_BPM, TRIAL_GOAL_FEED, TRIAL_GOAL_DETAIL, resolveStageForClears } from '../config/bgmMeta.js';

export const BGM_BPM = BASE_BPM;

export function calcLogicalHeight(dw, dh) {
  const w = Number(dw) > 1 ? Number(dw) : 390;
  const h = Number(dh) > 1 ? Number(dh) : 844;
  return Math.max(1280, Math.min(1720, Math.round(750 * (h / w))));
}

export const ROPE_SKINS = {
  classic:  { name: '竞速跳绳',     color: '#FFFFFF', glow: 'rgba(255,255,255,0.75)', width: 11, iconIdx: 0 },
  scallion: { name: '山东大葱',     color: '#46D165', glow: 'rgba(70,209,101,0.88)',  width: 16, iconIdx: 1 },
  ramen:    { name: '兰州拉面',     color: '#FFD166', glow: 'rgba(255,204,77,0.86)',  width: 13, iconIdx: 2 },
  cable:    { name: '120W 闪充线',  color: '#FF5CA8', glow: 'rgba(255,92,168,0.88)',  width: 12, iconIdx: 3 },
  laser:    { name: '赛博光剑',     color: '#00E5FF', glow: 'rgba(0,229,255,0.96)',   width: 13, iconIdx: 4 },
};

export const CHARACTER_ROSTER = [
  { id: 'girl',  name: '球场看板娘·美咲', unlockScore: 0,  theme: '#3A86FF', propKind: 'cap_orange' },
  { id: 'boy',   name: '樱色应援娘·小葵', unlockScore: 0,  theme: '#FF5C8A', propKind: 'cap_sakura' },
  { id: 'panda', name: '熊猫看板娘·桃桃', unlockScore: 25, theme: '#E63946', propKind: 'panda_clip' },
  { id: 'duck',  name: '霓虹王牌娘·凛',   unlockScore: 50, theme: '#00C9B7', propKind: 'star_clip' },
];

// 像素级逐帧扫描标定的日系二次元四态图集 (2048x512) 握拳中心与手指遮罩框（由 build_v2_anime_assets.mjs 自动标定核验）
export const HERO_ANCHOR_META = {
  girl: {
    cellSize: 512, footRatio: 0.94,
    poses: [
      { wristLX: -0.1657, wristLY: 0.5887, wristRX: 0.1562, wristRY: 0.5851, pxL: [171, 180], pxR: [336, 181] },
      { wristLX: -0.1663, wristLY: 0.5634, wristRX: 0.1567, wristRY: 0.5594, pxL: [171, 193], pxR: [336, 195] },
      { wristLX: -0.1615, wristLY: 0.5664, wristRX: 0.1551, wristRY: 0.5678, pxL: [173, 191], pxR: [335, 190] },
    ],
  },
  boy: {
    cellSize: 512, footRatio: 0.94,
    poses: [
      { wristLX: -0.1654, wristLY: 0.5876, wristRX: 0.1562, wristRY: 0.5843, pxL: [171, 180], pxR: [336, 182] },
      { wristLX: -0.1662, wristLY: 0.5617, wristRX: 0.1566, wristRY: 0.5584, pxL: [171, 193], pxR: [336, 195] },
      { wristLX: -0.1614, wristLY: 0.5660, wristRX: 0.1550, wristRY: 0.5675, pxL: [173, 191], pxR: [335, 190] },
    ],
  },
  panda: {
    cellSize: 512, footRatio: 0.94,
    poses: [
      { wristLX: -0.1721, wristLY: 0.5978, wristRX: 0.1714, wristRY: 0.5975, pxL: [168, 175], pxR: [344, 175] },
      { wristLX: -0.1728, wristLY: 0.5676, wristRX: 0.1736, wristRY: 0.5675, pxL: [168, 190], pxR: [345, 190] },
      { wristLX: -0.1707, wristLY: 0.5696, wristRX: 0.1734, wristRY: 0.5746, pxL: [169, 189], pxR: [345, 187] },
    ],
  },
  duck: {
    cellSize: 512, footRatio: 0.94,
    poses: [
      { wristLX: -0.1721, wristLY: 0.5977, wristRX: 0.1714, wristRY: 0.5973, pxL: [168, 175], pxR: [344, 175] },
      { wristLX: -0.1727, wristLY: 0.5676, wristRX: 0.1736, wristRY: 0.5675, pxL: [168, 190], pxR: [345, 190] },
      { wristLX: -0.1707, wristLY: 0.5696, wristRX: 0.1735, wristRY: 0.5748, pxL: [169, 189], pxR: [345, 187] },
    ],
  },
};

export const POSE_INDEX = { ready: 0, jump: 1, frazzled: 2, ko: 3 };

export const GAME_CONFIG = {
  designWidth: 750,
  designHeight: 1440,
  anchors: {
    groundY: 1126,
    heroX: 375,
    heroDrawSize: 640,
  },
  judge: {
    centerPhase: 0.46,  // 绳子即将擦过鞋底前的黄金起跳中心；0.50 触地瞬间双脚恰好在最高点
    perfectMs: 64,      // 收紧黏糊窗口，卡点清脆分明
    greatMs: 132,
    forgivenessMs: 38,
  },
  maxHearts: 3,
  feverTargetEnergy: 22, // 约 14 次连续 PERFECT 才爆发 6s 高潮，避免热身段过早进入自动驾驶破坏 50 跳挑战心流
  feverDurationSec: 6.0,
};

export const ASSET_MANIFEST = {
  images: {
    bgDay: 'assets/bg/stage_v2_day.jpg',
    bgNight: 'assets/bg/stage_v2_night.jpg',
    weaponsSheet: 'assets/ui/weapons_v2.png',
    judgePerfect: 'assets/ui/judge_perfect.png',
  },
  heroes: {
    girl:  'assets/sprites/girl_v2.png',
    boy:   'assets/sprites/boy_v2.png',
    panda: 'assets/sprites/panda_v2.png',
    duck:  'assets/sprites/duck_v2.png',
  },
};

/** 通用角色单姿态绘制（供橱窗 / 海报 / 盲盒 / 战报徽章复用，零切帧鬼畜） */
export function drawHeroPose(ctx, sheetImg, poseIdx, x, y, drawSize, opts = {}) {
  if (!sheetImg) return;
  const cols = opts.cols || 4;
  const sw = (sheetImg.width || sheetImg.naturalWidth || 2048) / cols;
  const sh = sheetImg.height || sheetImg.naturalHeight || 512;
  const col = Math.max(0, Math.min(cols - 1, poseIdx | 0));
  const footRatio = opts.footRatio != null ? opts.footRatio : 0.94;
  const t = opts.timeSec || 0;
  const breathe = opts.static ? 0 : Math.sin(t * 2.8);
  const sway = opts.static ? 0 : Math.sin(t * 1.45);
  const sx = (opts.sx != null ? opts.sx : 1) * (1 - 0.010 * breathe);
  const sy = (opts.sy != null ? opts.sy : 1) * (1 + 0.015 * breathe);
  const rot = (opts.tilt || 0) + 0.012 * sway;

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(sx, sy);
  ctx.drawImage(sheetImg, col * sw, 0, sw, sh, -drawSize * 0.5, -drawSize * footRatio, drawSize, drawSize);
  ctx.restore();
}

export class AssetLoader {
  constructor() {
    this.images = {};
    this.heroes = {};
    this._inflight = new Map();
    this._silCache = new Map();
    this._warmCtx = null;
    this._warmed = typeof WeakSet === 'function' ? new WeakSet() : null;
  }

  loadImage(src) {
    if (this._inflight.has(src)) return this._inflight.get(src);
    const pr = new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        this._warmup(img);
        resolve(img);
      };
      img.onerror = () => {
        this._inflight.delete(src);
        resolve(null);
      };
      img.src = src;
    });
    this._inflight.set(src, pr);
    return pr;
  }

  _warmup(img) {
    try {
      if (!img || typeof document === 'undefined') return;
      if (this._warmed && this._warmed.has(img)) return;
      if (!this._warmCtx) {
        const cv = document.createElement('canvas');
        cv.width = 1; cv.height = 1;
        this._warmCtx = cv.getContext('2d');
      }
      this._warmCtx.drawImage(img, 0, 0, 1, 1, 0, 0, 1, 1);
      if (this._warmed) this._warmed.add(img);
    } catch (_) {}
  }

  async loadTier0(bootHeroId = 'girl') {
    const heroUrl = ASSET_MANIFEST.heroes[bootHeroId] || ASSET_MANIFEST.heroes.girl;
    await Promise.all([
      this.loadImage(ASSET_MANIFEST.images.bgDay).then((im) => { this.images.bgDay = im; }),
      this.loadImage(ASSET_MANIFEST.images.weaponsSheet).then((im) => { this.images.weaponsSheet = im; }),
      this.loadImage(heroUrl).then((im) => { this.heroes[bootHeroId] = im; }),
    ]);
    return true;
  }

  async loadTier1() {
    const tasks = [
      this.loadImage(ASSET_MANIFEST.images.bgNight).then((im) => { this.images.bgNight = im; }),
      ...Object.entries(ASSET_MANIFEST.heroes).map(async ([cid, url]) => {
        if (this.heroes[cid]) return;
        const im = await this.loadImage(url);
        if (im) this.heroes[cid] = im;
      }),
    ];
    await Promise.all(tasks);
  }

  getHeroSilhouette(cid) {
    const img = this.heroes[cid];
    if (!img || typeof document === 'undefined') return null;
    if (this._silCache.has(cid)) return this._silCache.get(cid);
    const sw = (img.width || img.naturalWidth || 1792) / 4;
    const sh = img.height || img.naturalHeight || 448;
    const cv = document.createElement('canvas');
    cv.width = sw; cv.height = sh;
    const c2 = cv.getContext('2d');
    c2.drawImage(img, 0, 0, sw, sh, 0, 0, sw, sh);
    c2.globalCompositeOperation = 'source-atop';
    c2.fillStyle = 'rgba(26, 30, 48, 0.82)';
    c2.fillRect(0, 0, sw, sh);
    c2.globalCompositeOperation = 'source-over';
    this._silCache.set(cid, cv);
    return cv;
  }
}

export class RhythmRopeEngine {
  constructor(canvas, callbacks = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.callbacks = callbacks;
    this.assets = new AssetLoader();

    this.heroId = 'girl';
    this.heroUnlocked = true;
    this.skinKey = 'classic';
    this.H = calcLogicalHeight(canvas.width || 750, canvas.height || 1440);
    this._syncAnchors();
    this.resetState();
  }

  _syncAnchors() {
    const H = this.H;
    const gy = Math.round(H * 0.782);
    const drawSize = Math.round(Math.min(690, Math.max(576, H * 0.465)));
    this.groundY = gy;
    GAME_CONFIG.anchors.groundY = gy;
    GAME_CONFIG.anchors.heroX = 375;
    GAME_CONFIG.anchors.heroDrawSize = drawSize;
  }

  setLogicalHeight(H) {
    const nextH = Number(H) || GAME_CONFIG.designHeight;
    this.H = nextH;
    this._syncAnchors();
  }

  async init(bootHeroId = 'girl') {
    this.heroId = bootHeroId;
    await this.assets.loadTier0(bootHeroId);
    return { ok: true };
  }

  loadTier1() { return this.assets.loadTier1().catch(() => {}); }

  setHero(heroId, unlocked = true) {
    if (!heroId) return;
    this.heroId = heroId;
    this.heroUnlocked = Boolean(unlocked);
    if (!this.assets.heroes[heroId] && ASSET_MANIFEST.heroes[heroId]) {
      this.assets.loadImage(ASSET_MANIFEST.heroes[heroId]).then((im) => {
        if (im) this.assets.heroes[heroId] = im;
      });
    }
  }

  setSkin(skinKey) {
    if (ROPE_SKINS[skinKey]) this.skinKey = skinKey;
  }

  resetState() {
    this.running = false;
    this.attractMode = false;
    this.showcasePreview = true; // 橱窗默认展示角色实时手持当前跳绳
    this.feedSafe = false;
    this.trialGoal = TRIAL_GOAL_DETAIL;
    this.trialCleared = false;

    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.paceClears = 0;
    this.stageKey = 'stage1';
    this.bpm = STAGE_TRACKS.stage1.bpm; // 104 BPM

    this.hearts = GAME_CONFIG.maxHearts;
    this.maxHearts = GAME_CONFIG.maxHearts;
    this.bonkFlashTimer = 0;
    this.recoveryGraceRopes = 0;

    this.phase = 0.0;
    this.prevPhase = 0.0;
    this.ropePhase = 0.44;
    this.roundJudged = false;
    this.whooshPlayed = false;
    this.slapPlayed = false;
    this.warmupTimer = 0.22;

    this.ropeMode = 'normal';
    this.isAirborne = false;
    this.jumpTimer = 0;
    this.jumpDuration = 0.28;
    this.heroYOffset = 0;
    this.doubleTappedInAir = false;
    this.doubleSpinTimer = 0;
    this.landingSquashTimer = 0;
    this.jumpBufferTimer = 0;

    this.feverEnergy = 0;
    this.isFever = false;
    this.feverLeftSec = 0;
    this.feverTapCount = 0;
    this.feverBlend = 0;
    this.stageNightBlend = 0;
    this.frenzyPopTimer = 0;
    this._feverTapAt = 0;
    this.postFeverGraceRopes = 0;

    this.cameraZoom = 1.0;
    this.shakePower = 0;
    this.flashAlpha = 0;
    this.flashColor = '#00F5D4';
    this.perfectBurstTimer = 0;

    this.particles = [];
    this.shockwaves = [];
    this.floatingScores = [];
    this.flyingProps = [];
    this.ropeHistory = this._ropeHistory || (this._ropeHistory = new Array(5).fill(null));
    this._ropeHistNext = 0;
    this._ropeHistLen = 0;

    this.pllStats = { lastErrorMs: 0, maxErrorMs: 0, relocks: 0 };
    this._bgmRawT = null;
    this._bgmRawAt = 0;
    this._prevBgmT = null;
    this._pllBadSec = 0;
  }

  start({ feedSafe = false, skipWarmup = false, trialGoal = null } = {}) {
    this.resetState();
    this.showcasePreview = false;
    this.attractMode = false;
    this.feedSafe = Boolean(feedSafe);
    this.trialGoal = trialGoal || (this.feedSafe ? TRIAL_GOAL_FEED : TRIAL_GOAL_DETAIL);
    this.running = true;
    this.heroUnlocked = true;
    if (skipWarmup) {
      this.warmupTimer = 0;
      this.phase = 0.04;
      this.prevPhase = 0.04;
      this.ropePhase = 0.04;
    }
    this.lastTs = performance.now();
    this.callbacks.onStateChange?.(this.getSnapshot());
  }

  /** Feed 转化进详情页：无缝把正在进行的 15 跳试炼升级为 50 跳三段完整试炼 */
  upgradeRunToDetail() {
    this.feedSafe = false;
    this.trialGoal = TRIAL_GOAL_DETAIL;
    if (this.paceClears < TRIAL_GOAL_DETAIL) this.trialCleared = false;
  }

  grantResumeGrace() {
    if (this.running) this.recoveryGraceRopes = Math.max(this.recoveryGraceRopes, 1);
  }

  setAttractMode(on, { heroId = 'girl', skinKey = 'scallion' } = {}) {
    if (on) {
      this.setHero(heroId, true);
      this.setSkin(skinKey);
      this.running = false;
      this.showcasePreview = false;
      this.attractMode = true;
      this.attractPool = ['scallion', 'ramen', 'laser'];
      this.attractSkinIdx = Math.max(0, this.attractPool.indexOf(this.skinKey));
      this.attractClears = 0;
      this.hearts = 3;
      this.phase = 0;
      this.prevPhase = 0;
      this.ropePhase = 0;
      this.bpm = STAGE_TRACKS.stage1.bpm;
      this.lastTs = performance.now();
    } else if (this.attractMode) {
      this.attractMode = false;
      this.showcasePreview = true;
      this.heroYOffset = 0;
      this.isAirborne = false;
    }
  }

  getSnapshot() {
    return {
      running: this.running,
      attractMode: this.attractMode,
      score: this.score,
      combo: this.combo,
      maxCombo: this.maxCombo,
      paceClears: this.paceClears,
      trialGoal: this.trialGoal,
      trialCleared: this.trialCleared,
      stageKey: this.stageKey,
      bpm: this.getEffectiveRopeBpm(),
      trackBpm: this.bpm,
      hearts: this.hearts,
      maxHearts: this.maxHearts,
      ropeMode: this.ropeMode,
      isFever: this.isFever,
      feverLeftSec: this.feverLeftSec,
      feverTapCount: this.feverTapCount,
      feverRatio: this.isFever
        ? Math.max(0, this.feverLeftSec / GAME_CONFIG.feverDurationSec)
        : Math.min(1, this.feverEnergy / GAME_CONFIG.feverTargetEnergy),
      heroId: this.heroId,
      skinKey: this.skinKey,
      pll: this.pllStats,
    };
  }

  /** 真拍点分频系数：前 3 跳走 0.5x（两拍一摇 = 52 BPM 等效），严格踩在 104 BPM 偶数底鼓上；紫绳鬼步同样占整 2 拍 */
  getCycleBeatMultiplier() {
    if (this.isFever) return 1.0;
    if (this.paceClears < 3) return 0.5;
    if (this.ropeMode === 'feint' && !this.feedSafe) return 0.5;
    return 1.0;
  }

  getEffectiveRopeBpm() {
    if (this.isFever) return STAGE_TRACKS.fever.bpm;
    const mult = this.paceClears < 3 ? 0.5 : 1.0;
    return Math.round(this.bpm * mult);
  }

  clearTransientVisuals() {
    this.floatingScores.length = 0;
    this.perfectBurstTimer = 0;
  }

  onTap(tapX, tapY) {
    if (!this.running) return;

    // 1. Fever 狂点解压烟花
    if (this.isFever) {
      const now = performance.now();
      if (this._feverTapAt > 0 && now - this._feverTapAt < 75) return;
      this._feverTapAt = now;
      this.feverTapCount += 1;
      this.score += 1;
      this.combo += 1;
      this.maxCombo = Math.max(this.maxCombo, this.combo);
      this.frenzyPopTimer = 0.14;
      this.cameraZoom = Math.max(this.cameraZoom, 1.018);
      const fx = Number.isFinite(tapX) ? tapX : 375;
      const fy = Number.isFinite(tapY) ? tapY : this.groundY - 260;
      this.spawnParticles(fx, fy, '#00F5D4', 10, true);
      this.spawnFloat('+1', fx + 18, fy - 28, '#FFF3C4', 1.05);
      this.callbacks.onJudge?.({ tag: 'FRENZY', delta: 1, score: this.score, combo: this.combo, isFever: true });
      this.callbacks.onStateChange?.(this.getSnapshot());
      return;
    }

    // 2. 金绳滞空二连点 (+3)
    if (this.isAirborne && this.ropeMode === 'double' && !this.doubleTappedInAir) {
      if (this.jumpTimer * 1000 < 85) return;
      this.doubleTappedInAir = true;
      this.doubleSpinTimer = 0.26;
      const bonus = 3;
      this.score += bonus;
      this.combo += 1;
      this.maxCombo = Math.max(this.maxCombo, this.combo);
      this.triggerJuice({ shake: 12, zoom: 1.035, flashColor: '#FFD166', flashAlpha: 0.20 });
      this.spawnParticles(375, this.groundY + this.heroYOffset - 160, '#FFD166', 20, true);
      this.spawnShockwave('#FFD166', 220, 7);
      this.spawnFloat('+3 双摇!', 465, this.groundY - 360, '#FFD166', 1.22);
      this.callbacks.onJudge?.({ tag: 'DOUBLE', delta: bonus, score: this.score, combo: this.combo });
      this.callbacks.onStateChange?.(this.getSnapshot());
      return;
    }

    // 本圈已跳过且绳子在身后回摆：忽略多余空点，防止锁死下一圈
    if (!this.isAirborne && this.roundJudged && this.phase > 0.50) return;

    // 滞空后半段预输入缓冲
    if (this.isAirborne) {
      if (this.jumpTimer / Math.max(0.01, this.jumpDuration) >= 0.55) {
        this.jumpBufferTimer = 0.13;
      }
      return;
    }

    if (this.warmupTimer > 0) {
      this.warmupTimer = 0;
      if (this.phase < 0.42) { this.phase = 0.42; this.prevPhase = 0.42; }
    }

    const mult = this.getCycleBeatMultiplier();
    const roundSec = (60 / this.bpm) / mult;
    const centerP = GAME_CONFIG.judge.centerPhase;
    let deltaP = this.phase - centerP;
    if (deltaP < -0.5) deltaP += 1;
    if (deltaP > 0.5) deltaP -= 1;
    const errMs = Math.abs(deltaP * roundSec * 1000);

    // 起跳物理：滞空时长随当前圈时长自适应，留足 >=52% 落地准备余量
    this.isAirborne = true;
    this.doubleTappedInAir = false;
    this.landingSquashTimer = 0;
    this.jumpDuration = Math.min(0.30, Math.max(0.21, (60 / this.bpm) * 0.50));
    this.jumpTimer = 0;

    const { perfectMs, greatMs, forgivenessMs } = GAME_CONFIG.judge;
    const feintExtra = this.ropeMode === 'feint' ? 45 : 0;
    if (errMs <= perfectMs) {
      this.roundJudged = true;
      this.handleClear('PERFECT');
    } else if (errMs <= greatMs + feintExtra) {
      this.roundJudged = true;
      this.handleClear('GREAT');
    } else if (errMs <= greatMs + forgivenessMs + feintExtra) {
      this.roundJudged = true;
      this.handleClear('CLOSE');
    } else {
      this.roundJudged = false; // 过早瞎按：交由 phase=0.50 脚底真实离地高度做物理保底或绊倒判定
    }
  }

  handleClear(grade) {
    this.paceClears += 1;
    this.combo += 1;
    this.maxCombo = Math.max(this.maxCombo, this.combo);

    const isFeint = this.ropeMode === 'feint';
    const pts = (isFeint ? 5 : 1) * (this.isFever ? 2 : 1);
    const tag = isFeint ? 'FEINT' : grade;
    this.score += pts;

    // 段落晋升检查（Stage 1 -> Stage 2 @ 15 跳；Stage 2 -> Stage 3 @ 35 跳）
    const nextStage = resolveStageForClears(this.paceClears, this.feedSafe);
    if (nextStage.id !== this.stageKey) {
      this.stageKey = nextStage.id;
      this.bpm = nextStage.bpm;
      this.recoveryGraceRopes = Math.max(this.recoveryGraceRopes, 1);
      this.spawnConfetti(28);
      this.callbacks.onStageChange?.({ stageKey: this.stageKey, bpm: this.bpm, phase: this.phase, clears: this.paceClears });
    }

    // 试炼目标达成（Feed 15 跳 / 详情 50 跳）！
    if (!this.trialCleared && this.paceClears >= this.trialGoal) {
      this.trialCleared = true;
      this.spawnConfetti(48);
      this.triggerJuice({ shake: 14, zoom: 1.045, flashColor: '#FFD166', flashAlpha: 0.28 });
      this.callbacks.onTrialClear?.({ goal: this.trialGoal, score: this.score, clears: this.paceClears });
    }

    if (tag === 'PERFECT') {
      this.perfectBurstTimer = 0.52;
      this.triggerJuice({ shake: 7, zoom: 1.024, flashColor: '#00F5D4', flashAlpha: 0.11 });
      this.spawnShockwave('#00F5D4', 195, 5.5);
      this.spawnParticles(375, this.groundY - 170, '#00F5D4', 14, true);
      if (!this.isFever && !this.feedSafe) this.feverEnergy = Math.min(GAME_CONFIG.feverTargetEnergy, this.feverEnergy + 1.6);
    } else if (tag === 'FEINT') {
      this.perfectBurstTimer = 0.52;
      this.triggerJuice({ shake: 12, zoom: 1.034, flashColor: '#C77DFF', flashAlpha: 0.20 });
      this.spawnShockwave('#C77DFF', 225, 6.5);
      this.spawnFloat(`+${pts} 破假动作!`, 460, this.groundY - 360, '#E9C6FF', 1.2);
      if (!this.isFever && !this.feedSafe) this.feverEnergy = Math.min(GAME_CONFIG.feverTargetEnergy, this.feverEnergy + 2.0);
    } else {
      this.triggerJuice({ shake: 3, zoom: 1.01, flashColor: '#FFFFFF', flashAlpha: 0.04 });
      this.spawnFloat(tag === 'CLOSE' ? '擦边 +1' : `+${pts}`, 455, this.groundY - 340, tag === 'CLOSE' ? '#FFD166' : '#FFFDF5', 1.0);
      if (!this.isFever && !this.feedSafe) this.feverEnergy = Math.min(GAME_CONFIG.feverTargetEnergy, this.feverEnergy + 0.75);
    }

    if (!this.isFever && !this.feedSafe && this.feverEnergy >= GAME_CONFIG.feverTargetEnergy) {
      this.enterFever();
    }

    this.callbacks.onJudge?.({ tag, delta: pts, score: this.score, combo: this.combo, clears: this.paceClears, isFever: this.isFever });
    this.callbacks.onStateChange?.(this.getSnapshot());
  }

  enterFever() {
    this.isFever = true;
    this.ropeMode = 'normal';
    this.feverLeftSec = GAME_CONFIG.feverDurationSec;
    this.feverTapCount = 0;
    this.triggerJuice({ shake: 15, zoom: 1.045, flashColor: '#00F5D4', flashAlpha: 0.28 });
    this.spawnConfetti(32);
    this.callbacks.onFeverChange?.(true, this.phase);
  }

  /** 失误判定：3 -> 2 -> 1 触发「打飞配饰 + 破防贴创可贴流汗」，归 0 触发「社死坐地出局」 */
  handleMiss() {
    if (this.isFever) {
      this.roundJudged = true;
      return;
    }
    if (this.recoveryGraceRopes > 0) {
      this.recoveryGraceRopes -= 1;
      this.roundJudged = true;
      this.isAirborne = true;
      this.jumpTimer = 0;
      this.jumpDuration = 0.24;
      return;
    }

    this.combo = 0;
    this.hearts = Math.max(0, this.hearts - 1);
    this.bonkFlashTimer = 0.48;
    this.perfectBurstTimer = 0;
    this.floatingScores.length = 0;

    if (this.hearts > 0) {
      // 掉 1 颗心但不死：飞出角色头顶专属潮玩配饰 + 弹跳救起 + 1 圈无敌喘息
      this.roundJudged = true;
      this.recoveryGraceRopes = 1;
      this.isAirborne = true;
      this.jumpTimer = 0;
      this.jumpDuration = 0.26;
      this.spawnFlyingAccessory(this.hearts);
      this.triggerJuice({ shake: 16, zoom: 1.032, flashColor: '#FF5E7E', flashAlpha: 0.24 });
      this.spawnParticles(375, this.groundY - 260, '#FF7EB3', 18, false);
      // 单一主反馈出口：交给外部场景顶栏/状态条展示，不在角色脸上和脚底同时叠两个冲突飘字！
      this.callbacks.onHeartLost?.({ heartsLeft: this.hearts, maxHearts: this.maxHearts, score: this.score });
      this.callbacks.onStateChange?.(this.getSnapshot());
      return;
    }

    // 3 次机会全部耗尽：切换 Pose 3 (ko) 坐地眩晕表情
    this.running = false;
    this.isAirborne = false;
    this.heroYOffset = 0;
    this.clearTransientVisuals();
    this.triggerJuice({ shake: 20, zoom: 1.02, flashColor: '#FF4D6D', flashAlpha: 0.28 });
    this.callbacks.onStateChange?.(this.getSnapshot());
    this.callbacks.onGameOver?.({
      score: this.score,
      clears: this.paceClears,
      maxCombo: this.maxCombo,
      bpm: this.getEffectiveRopeBpm(),
      trialGoal: this.trialGoal,
      trialCleared: this.trialCleared,
    });
  }

  spawnFlyingAccessory(heartsLeft) {
    const ch = CHARACTER_ROSTER.find((c) => c.id === this.heroId) || CHARACTER_ROSTER[0];
    const side = heartsLeft === 2 ? 1 : -1;
    const drawSize = GAME_CONFIG.anchors.heroDrawSize;
    this.flyingProps.push({
      kind: heartsLeft === 2 ? ch.propKind : 'shoe_star',
      x: 375 + side * 24,
      y: this.groundY - drawSize * 0.72,
      vx: side * (195 + Math.random() * 80),
      vy: -(360 + Math.random() * 90),
      rot: 0,
      vRot: side * 11,
      life: 1.15,
      maxLife: 1.15,
      theme: ch.theme,
    });
  }

  pickNextRopeMode() {
    if (this.isFever || this.attractMode || this.feedSafe) return 'normal';
    if (this.postFeverGraceRopes > 0) { this.postFeverGraceRopes -= 1; return 'normal'; }
    if (this.paceClears < 15) return 'normal'; // Stage 1 纯粹热身锁拍
    const r = Math.random();
    if (this.paceClears >= 24 && r < 0.26) return 'feint';
    if (r < 0.48) return 'double';
    return 'normal';
  }

  triggerJuice({ shake = 0, zoom = 1, flashColor = '#FFFFFF', flashAlpha = 0 } = {}) {
    this.shakePower = Math.max(this.shakePower, shake);
    this.cameraZoom = Math.max(this.cameraZoom, zoom);
    if (flashAlpha >= this.flashAlpha) {
      this.flashColor = flashColor;
      this.flashAlpha = flashAlpha;
    }
  }

  spawnParticles(x, y, color, count = 12, stars = true) {
    for (let i = 0; i < count; i++) {
      const ang = -Math.PI * (0.05 + 0.90 * Math.random());
      const spd = 140 + Math.random() * 280;
      this.particles.push({
        kind: stars && i % 2 === 0 ? 'star' : 'dot',
        x, y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 60,
        gravity: 680,
        rot: Math.random() * 6.28,
        vRot: (Math.random() - 0.5) * 10,
        size: 6 + Math.random() * 7,
        life: 0.42 + Math.random() * 0.20,
        maxLife: 0.62,
        color,
      });
    }
    while (this.particles.length > 85) this.particles.shift();
  }

  spawnConfetti(count = 28) {
    const pal = ['#FFD166', '#00F5D4', '#FF5E7E', '#38BDF8', '#C77DFF', '#5CE07A'];
    for (let i = 0; i < count; i++) {
      this.particles.push({
        kind: 'confetti',
        x: 750 * (0.14 + 0.72 * Math.random()),
        y: 260 + Math.random() * 180,
        vx: (Math.random() - 0.5) * 340,
        vy: -(160 + Math.random() * 260),
        gravity: 450,
        rot: Math.random() * 6.28,
        vRot: (Math.random() - 0.5) * 14,
        size: 9 + Math.random() * 6,
        life: 0.85 + Math.random() * 0.45,
        maxLife: 1.30,
        color: pal[i % pal.length],
      });
    }
    while (this.particles.length > 95) this.particles.shift();
  }

  spawnShockwave(color = '#FFFFFF', maxRx = 185, lineWidth = 6) {
    this.shockwaves.push({ x: 375, y: this.groundY + 4, rx: 44, maxRx, lineWidth, color, life: 0.32, maxLife: 0.32 });
    while (this.shockwaves.length > 8) this.shockwaves.shift();
  }

  spawnFloat(text, x, y, color = '#FFD166', scale = 1.0) {
    this.floatingScores.push({ text, x, y, vy: -110, color, scale, life: 0.58, maxLife: 0.58 });
    while (this.floatingScores.length > 8) this.floatingScores.shift();
  }

  _readBgmTime() {
    let t = null;
    try { t = this.callbacks.getBgmTime ? this.callbacks.getBgmTime() : null; } catch (_) { t = null; }
    if (!Number.isFinite(t) || t < 0) { this._bgmRawT = null; return null; }
    const now = performance.now();
    if (this._bgmRawT == null || t !== this._bgmRawT) {
      this._bgmRawT = t;
      this._bgmRawAt = now;
    } else {
      t += Math.min(0.28, Math.max(0, (now - this._bgmRawAt) / 1000));
    }
    if (this._prevBgmT != null) {
      const d = t - this._prevBgmT;
      if (d < -0.05 || d > 0.45) { this._prevBgmT = t; return null; }
    }
    this._prevBgmT = t;
    return t;
  }

  _mapRopePhase(p) {
    if (this.ropeMode === 'feint' && !this.isFever && !this.feedSafe) {
      const u = p - Math.floor(p);
      if (u <= 0.11) return u;
      if (u < 0.36) return 0.11; // 头顶急停蓄力一整拍，骗玩家提前瞎跳！
      if (u <= 0.50) {
        const k = (u - 0.36) / 0.14;
        return 0.11 + 0.39 * (k * k * (3 - 2 * k));
      }
      return u;
    }
    return p;
  }

  step(ts) {
    if (!Number.isFinite(this.lastTs)) this.lastTs = ts;
    const rawDt = (ts - this.lastTs) / 1000;
    if (!Number.isFinite(rawDt) || rawDt < 0 || rawDt > 0.5) this.lastTs = ts;
    const dt = Math.max(0, Math.min(0.05, (ts - this.lastTs) / 1000));
    this.lastTs = ts;

    this.cameraZoom += (1.0 - this.cameraZoom) * Math.min(1, dt * 13);
    this.flashAlpha = Math.max(0, this.flashAlpha - dt * 1.5);
    this.shakePower = Math.max(0, this.shakePower - dt * 60);
    if (this.perfectBurstTimer > 0) this.perfectBurstTimer = Math.max(0, this.perfectBurstTimer - dt);
    if (this.bonkFlashTimer > 0) this.bonkFlashTimer = Math.max(0, this.bonkFlashTimer - dt);

    const nightTarget = (this.stageKey === 'stage3' || this.trialCleared) ? 1 : 0;
    this.stageNightBlend += (nightTarget - this.stageNightBlend) * Math.min(1, dt * 2.8);
    this.feverBlend += ((this.isFever ? 1 : 0) - this.feverBlend) * Math.min(1, dt * 5.0);

    this._tickVfx(dt);

    if (this.running) {
      this._updateRun(dt);
    } else if (this.attractMode) {
      this._updateAttract(dt);
    } else if (this.showcasePreview) {
      // 首屏橱窗：看板娘双手紧握跳绳自然垂落微摆展示
      this.ropePhase = 0.468 + 0.014 * Math.sin(ts * 0.0030);
    }
  }

  _tickVfx(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += p.gravity * dt; p.rot += p.vRot * dt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const s = this.shockwaves[i];
      s.life -= dt;
      const k = 1 - Math.max(0, s.life / s.maxLife);
      s.rx = 42 + (s.maxRx - 42) * (1 - Math.pow(1 - k, 2.3));
      if (s.life <= 0) this.shockwaves.splice(i, 1);
    }
    for (let i = this.floatingScores.length - 1; i >= 0; i--) {
      const f = this.floatingScores[i];
      f.life -= dt; f.y += f.vy * dt; f.vy *= 0.92;
      if (f.life <= 0) this.floatingScores.splice(i, 1);
    }
    for (let i = this.flyingProps.length - 1; i >= 0; i--) {
      const fp = this.flyingProps[i];
      fp.life -= dt;
      fp.x += fp.vx * dt;
      fp.y += fp.vy * dt;
      fp.vy += 920 * dt;
      fp.rot += fp.vRot * dt;
      if (fp.life <= 0) this.flyingProps.splice(i, 1);
    }
  }

  _updateAttract(dt) {
    // Feed 诱饵：严格走 104 BPM 的 0.5x 分频（两拍一摇 = 0.8667 圈/秒），与自动起播的 stage1 BGM 100% 锁拍！
    const mult = 0.5;
    const activeBpm = STAGE_TRACKS.stage1.bpm;
    this.prevPhase = this.phase;
    this.phase += (activeBpm / 60) * mult * dt;

    const bgmT = this._readBgmTime();
    if (bgmT != null) {
      const cycleSec = (60 / activeBpm) / mult;
      const targetP = ((bgmT / cycleSec) + 0.5) % 1;
      let err = this.phase - targetP;
      if (err > 0.5) err -= 1;
      if (err < -0.5) err += 1;
      if (Math.abs(err) < 0.35) this.phase -= err * Math.min(1, dt * 4.0);
    }

    this.ropePhase = this.phase;
    this._recordRopeHistory();

    if (!this.isAirborne && this.phase >= 0.42 && this.phase < 0.60) {
      this.isAirborne = true;
      this.jumpTimer = 0;
      this.jumpDuration = 0.34;
    }
    if (this.isAirborne) {
      this.jumpTimer += dt;
      const t = Math.min(1, this.jumpTimer / this.jumpDuration);
      this.heroYOffset = -Math.pow(Math.sin(t * Math.PI), 0.68) * 118;
      if (t >= 1) { this.isAirborne = false; this.heroYOffset = 0; }
    }
    if (this.phase >= 1.0) {
      this.phase -= 1.0;
      this.ropePhase = this.phase;
      this.attractClears = (this.attractClears || 0) + 1;
      if (this.attractClears % 3 === 0) {
        this.attractSkinIdx = (this.attractSkinIdx + 1) % this.attractPool.length;
        this.skinKey = this.attractPool[this.attractSkinIdx];
        this.callbacks.onAttractSkin?.(this.skinKey);
      }
    }
  }

  _updateRun(dt) {
    if (this.jumpBufferTimer > 0) this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
    if (this.landingSquashTimer > 0) this.landingSquashTimer = Math.max(0, this.landingSquashTimer - dt);
    if (this.frenzyPopTimer > 0) this.frenzyPopTimer = Math.max(0, this.frenzyPopTimer - dt);
    if (this.doubleSpinTimer > 0) this.doubleSpinTimer = Math.max(0, this.doubleSpinTimer - dt);

    if (this.isFever) {
      this.feverLeftSec -= dt;
      if (this.feverLeftSec <= 0) {
        this.isFever = false;
        this.feverEnergy = 0;
        this.phase = 0.04;
        this.prevPhase = 0.04;
        this.roundJudged = false;
        this.whooshPlayed = false;
        this.slapPlayed = false;
        this.postFeverGraceRopes = 1;
        this.callbacks.onFeverChange?.(false, this.phase);
      }
    }

    if (this.warmupTimer > 0) {
      this.warmupTimer = Math.max(0, this.warmupTimer - dt);
      if (this.warmupTimer > 0) return;
    }

    const activeTrackBpm = this.isFever ? STAGE_TRACKS.fever.bpm : this.bpm;
    const mult = this.getCycleBeatMultiplier();
    const roundSec = (60 / activeTrackBpm) / mult;

    this.prevPhase = this.phase;
    this.phase += (dt / roundSec);
    this.ropePhase = this._mapRopePhase(this.phase);
    this._recordRopeHistory();

    // 0.25 破风音效预告
    if (!this.whooshPlayed && this.phase >= 0.25) {
      this.whooshPlayed = true;
      this.callbacks.onBeatCue?.({ bpm: activeTrackBpm, ropeMode: this.ropeMode, isFever: this.isFever });
    }

    // 0.50 触地抽响 + 贴地冲击烟尘
    if (!this.slapPlayed && this.phase >= 0.495) {
      this.slapPlayed = true;
      this.spawnShockwave(this.isFever ? '#00F5D4' : 'rgba(255,255,255,0.78)', 140, 3.8);
      this.callbacks.onFloorSlap?.({ bpm: activeTrackBpm, skinKey: this.skinKey });
    }

    // 物理过绳保底：0.50 触地瞬间双脚已跃起 >= 36px 算 CLOSE 险过
    if (!this.roundJudged && this.ropeMode !== 'feint' && this.prevPhase < 0.50 && this.phase >= 0.50 && this.isAirborne && Math.abs(this.heroYOffset) >= 36) {
      this.roundJudged = true;
      this.handleClear('CLOSE');
    }

    // Fever 自动高跳托底
    if (this.isFever && !this.roundJudged && this.phase >= 0.43) {
      if (!this.isAirborne) {
        this.isAirborne = true;
        this.jumpTimer = 0;
        this.jumpDuration = 0.24;
      }
      this.roundJudged = true;
      this.handleClear('GREAT');
    }

    // 漏判线检查 -> 掉血破防或出局
    const missPhase = GAME_CONFIG.judge.centerPhase + ((GAME_CONFIG.judge.greatMs + GAME_CONFIG.judge.forgivenessMs) / 1000) / roundSec;
    if (!this.roundJudged && this.prevPhase <= missPhase && this.phase > missPhase) {
      this.handleMiss();
      if (!this.running) return;
    }

    // 全程真拍点 PLL（包括前 3 跳 0.5x 分频段也严格锁在 2*beatSec 偶数底鼓网格上！）
    const bgmT = this._readBgmTime();
    if (bgmT != null && this.ropeMode !== 'feint') {
      const targetPhase = ((bgmT / roundSec) + 0.5) % 1;
      let err = this.phase - targetPhase;
      if (err > 0.5) err -= 1;
      if (err < -0.5) err += 1;
      const errMs = err * roundSec * 1000;
      const absMs = Math.abs(errMs);
      this.pllStats.lastErrorMs = Math.round(errMs);
      if (absMs > this.pllStats.maxErrorMs) this.pllStats.maxErrorMs = Math.round(absMs);

      this._pllBadSec = absMs > 150 ? this._pllBadSec + dt : 0;
      if (absMs >= 18 && absMs <= 150) {
        this.phase -= err * Math.min(1, dt * 4.2);
        this.ropePhase = this._mapRopePhase(this.phase);
      } else if (this._pllBadSec > 0.18 && this.roundJudged && this.phase > 0.56) {
        if (targetPhase > 0.56 && targetPhase < 0.96) {
          this.phase = targetPhase;
          this.prevPhase = targetPhase;
          this.ropePhase = this._mapRopePhase(this.phase);
          this._pllBadSec = 0;
          this.pllStats.relocks += 1;
        }
      }
    }

    // 整圈完成
    if (this.phase >= 1.0) {
      this.phase -= 1.0;
      this.ropePhase = this._mapRopePhase(this.phase);
      this.roundJudged = false;
      this.whooshPlayed = false;
      this.slapPlayed = false;
      this.ropeMode = this.pickNextRopeMode();
      this.callbacks.onModePreview?.(this.ropeMode);
    }

    // 跳跃抛物线推进
    if (this.isAirborne) {
      this.jumpTimer += dt;
      const t = Math.min(1, this.jumpTimer / this.jumpDuration);
      const maxH = this.doubleTappedInAir ? 195 : 152;
      this.heroYOffset = -Math.pow(Math.sin(t * Math.PI), 0.62) * maxH;
      if (t >= 1) {
        this.isAirborne = false;
        this.heroYOffset = 0;
        this.landingSquashTimer = 0.12;
        if (this.jumpBufferTimer > 0 && !this.isFever && !this.roundJudged && this.phase >= 0.16 && this.phase <= 0.64) {
          this.jumpBufferTimer = 0;
          this.onTap();
        }
      }
    }

    // 最后 1 颗心悬崖态：主角头顶间歇冒紧张小汗珠气泡
    if (this.hearts === 1 && Math.random() < dt * 3.5) {
      this.particles.push({
        kind: 'dot',
        x: 375 + (Math.random() - 0.5) * 110,
        y: this.groundY - GAME_CONFIG.anchors.heroDrawSize * 0.72,
        vx: (Math.random() - 0.5) * 45,
        vy: -70 - Math.random() * 40,
        gravity: 240,
        rot: 0, vRot: 0,
        size: 5.5,
        life: 0.36, maxLife: 0.36,
        color: '#7CE8FF',
      });
    }

    this.callbacks.onStateChange?.(this.getSnapshot());
  }

  _recordRopeHistory() {
    if (!this.running && !this.attractMode) return;
    const g = this.computeSelfRopeGeometry(this.ropePhase);
    const cap = 5;
    this.ropeHistory[this._ropeHistNext] = g;
    this._ropeHistNext = (this._ropeHistNext + 1) % cap;
    this._ropeHistLen = Math.min(cap, this._ropeHistLen + 1);
  }

  computeHeroDeform() {
    let sx = 1.0, sy = 1.0, tilt = 0, jitterX = 0;
    if (this.isAirborne) {
      const t = Math.min(1, this.jumpTimer / Math.max(0.01, this.jumpDuration));
      if (t < 0.24) {
        const k = 1 - t / 0.24;
        sx = 1 - 0.09 * k; sy = 1 + 0.11 * k;
      } else if (t > 0.78) {
        const k = (t - 0.78) / 0.22;
        sx = 1 - 0.05 * k; sy = 1 + 0.06 * k;
      }
      if (this.doubleSpinTimer > 0) {
        const k = this.doubleSpinTimer / 0.26;
        tilt = Math.sin(k * Math.PI * 2) * 0.13;
      }
    } else if (this.landingSquashTimer > 0) {
      const k = Math.sin((this.landingSquashTimer / 0.12) * Math.PI);
      sx = 1 + 0.11 * k; sy = 1 - 0.10 * k;
    } else if (this.running) {
      const beat = Math.pow(0.5 + 0.5 * Math.sin(this.phase * Math.PI * 2 - Math.PI * 0.5), 1.6);
      sx = 1 + 0.022 * beat;
      sy = 1 - 0.026 * beat;
      if (this.hearts === 1) {
        // 仅剩最后 1 命：双腿紧张微发抖喜剧细节！
        jitterX = Math.sin(performance.now() * 0.055) * 2.4;
      }
    }
    if (this.frenzyPopTimer > 0) {
      const pop = Math.sin((this.frenzyPopTimer / 0.14) * Math.PI);
      sx *= 1 + 0.08 * pop; sy *= 1 + 0.07 * pop;
    }
    return { sx, sy, tilt, jitterX };
  }

  /** 计算角色当前帧统一世界变换矩阵（供人物绘制、握拳世界坐标换算、手指穿拳遮罩三处 100% 亚像素共享） */
  computeHeroTransform(nowMs = performance.now()) {
    const { heroX, groundY, heroDrawSize } = GAME_CONFIG.anchors;
    const meta = HERO_ANCHOR_META[this.heroId] || HERO_ANCHOR_META.girl;
    const poseIdx = this.getActivePoseIndex();
    const def = this.computeHeroDeform();
    const isStatic = this.running || this.attractMode;
    const t = nowMs / 1000;
    const breathe = isStatic ? 0 : Math.sin(t * 2.8);
    const sway = isStatic ? 0 : Math.sin(t * 1.45);
    const sx = def.sx * (1 - 0.010 * breathe);
    const sy = def.sy * (1 + 0.015 * breathe);
    const rot = (def.tilt || 0) + 0.012 * sway;
    const originX = heroX + def.jitterX;
    const originY = groundY + this.heroYOffset;
    return { originX, originY, rot, sx, sy, drawSize: heroDrawSize, poseIdx, meta };
  }

  /**
   * 计算逐帧锁手握柄与真实 3D 透视椭圆悬链跳绳几何：
   * - 握柄轴心 100.0% 钉死在当前姿态 (Ready / Jump / Frazzled) 实测拳心坐标（零平移脱手！）；
   * - 握柄仅随绳相位绕拳心自然旋转手腕角度，绳体严格从握柄前端旋转轴承嘴 (tipLX/tipLY, tipRX/tipRY) 射出；
   * - 采用带俯视倾角的真实 3D 椭圆悬链投影 (N=28)，彻底消除水平呼啦圈侧翼畸变！
   */
  computeSelfRopeGeometry(phase = this.ropePhase, nowMs = performance.now()) {
    const tf = this.computeHeroTransform(nowMs);
    const { originX, originY, rot, sx, sy, drawSize, poseIdx, meta } = tf;
    const { groundY } = GAME_CONFIG.anchors;
    const pAnchor = meta.poses[Math.min(meta.poses.length - 1, Math.max(0, poseIdx))] || meta.poses[0];

    // 拳心在角色局部空间 (以脚底为原点) -> 乘与 drawHeroPose 完全一致的旋转缩放矩阵得到世界坐标
    const locLX = pAnchor.wristLX * drawSize * sx;
    const locLY = -pAnchor.wristLY * drawSize * sy;
    const locRX = pAnchor.wristRX * drawSize * sx;
    const locRY = -pAnchor.wristRY * drawSize * sy;
    const cosR = Math.cos(rot), sinR = Math.sin(rot);

    const fistLX = originX + locLX * cosR - locLY * sinR;
    const fistLY = originY + locLX * sinR + locLY * cosR;
    const fistRX = originX + locRX * cosR - locRY * sinR;
    const fistRY = originY + locRX * sinR + locRY * cosR;

    const uPhase = ((phase % 1) + 1) % 1;
    const theta = uPhase * Math.PI * 2;
    const cosT = Math.cos(theta); // +1: 头顶最高点(phase=0), -1: 脚底触地点(phase=0.5)
    const sinT = Math.sin(theta); // +1: 迎面近景(phase=0.25), -1: 身后远景(phase=0.75)

    const handMidY = (fistLY + fistRY) * 0.5;
    const topApexY = originY - drawSize * 0.96 - 72; // 跃起与回摆时头顶绳弧留足 26px+ 净空，绝不蹭帽子/熊猫丸子头
    const bottomFloorY = groundY + 8;               // 触地点锚定球场沙地，跃起时双脚清晰越过绳底

    const rUp = Math.max(180, handMidY - topApexY);
    const rDown = Math.max(220, bottomFloorY - handMidY);
    const vertOffset = cosT >= 0 ? (-cosT * rUp) : ((-cosT) * rDown);
    // 16° 球场俯视相机透视偏移：前挥半圈自然向下呈优美 U 弧，后摆半圈在背后自然微拱，彻底杜绝腰际水平横线！
    const pitchOffset = (sinT >= 0 ? 138 * sinT : 82 * sinT) * (1 - Math.abs(cosT) * 0.36);
    const midTargetY = handMidY + vertOffset + pitchOffset;

    // 握柄随绳圈方向绕拳心自然摆动手腕（轴心始终锁死在拳心内，绝不飞出拳头！）
    const dyNorm = Math.max(-1, Math.min(1, (midTargetY - handMidY) / 360));
    const wristTilt = dyNorm * 0.62;
    const angL = Math.PI - wristTilt; // 指向左外侧并随绳上下偏转
    const angR = wristTilt;           // 指向右外侧并随绳上下偏转

    const nozzleLen = 21;
    const tipLX = fistLX + Math.cos(angL) * nozzleLen;
    const tipLY = fistLY + Math.sin(angL) * nozzleLen;
    const tipRX = fistRX + Math.cos(angR) * nozzleLen;
    const tipRY = fistRY + Math.sin(angR) * nozzleLen;

    // 采样 N=28 段 3D 透视椭圆悬链点列（两端 0.000px 精确锁死在左右手柄前端旋转轴承嘴！）
    const N = 28;
    const pts = new Array(N + 1);
    const cxRope = (tipLX + tipRX) * 0.5;
    const halfSpan = (tipRX - tipLX) * 0.5;
    const tipMidY = (tipLY + tipRY) * 0.5;
    const roundBow = 20 + 12 * Math.abs(cosT);

    for (let i = 0; i <= N; i++) {
      const phi = (i / N) * Math.PI;
      const cPhi = Math.cos(phi);
      const sPhi = Math.sin(phi);
      const baseY = tipLY + (tipRY - tipLY) * ((1 - cPhi) * 0.5);
      const x = cxRope - cPhi * (halfSpan + roundBow * sPhi * (1 - sPhi * 0.35));
      const y = baseY + (midTargetY - tipMidY) * Math.pow(sPhi, 1.28);
      const z = sinT * sPhi; // [-1..+1] 3D 景深：正值离镜头更近更粗，负值在身后更细
      pts[i] = { x, y, z, sPhi };
    }

    return {
      fistLX, fistLY, fistRX, fistRY,
      angL, angR,
      tipLX, tipLY, tipRX, tipRY,
      pts,
      midTargetY,
      sinT, cosT,
      phase: uPhase,
      isFront: uPhase < 0.50 || this.showcasePreview,
      tf,
      pAnchor,
    };
  }

  resolveRopePalette() {
    if (this.isFever) {
      const hue = Math.floor((performance.now() * 0.38) % 360);
      return { stroke: `hsl(${hue}, 100%, 64%)`, glow: 'rgba(0, 245, 212, 0.92)', width: 12.5 };
    }
    if (this.ropeMode === 'double') return { stroke: '#FFD166', glow: 'rgba(255, 196, 0, 0.95)', width: 12.5 };
    if (this.ropeMode === 'feint')  return { stroke: '#D08BFF', glow: 'rgba(199, 125, 255, 0.95)', width: 12.5 };
    const sk = ROPE_SKINS[this.skinKey] || ROPE_SKINS.classic;
    return { stroke: sk.color, glow: sk.glow, width: sk.width };
  }

  /** 第 1 层手柄：绘制穿过拳心的握把主体与内侧尾帽（随后由 drawFistFingerWrap 把角色卷曲手指盖在握把中段上！） */
  drawHandleBarrels(ctx, geom) {
    const drawBarrel = (fx, fy, ang) => {
      ctx.save();
      ctx.translate(fx, fy);
      ctx.rotate(ang);
      if (this.skinKey === 'scallion') {
        // 莹白修长葱白握茎 + 尾部微露葱须
        ctx.strokeStyle = '#C8B08A'; ctx.lineWidth = 2;
        for (const dy of [-3.5, 0, 3.5]) {
          ctx.beginPath(); ctx.moveTo(-13, dy); ctx.lineTo(-20, dy * 1.5); ctx.stroke();
        }
        ctx.fillStyle = '#FFFDF7'; ctx.strokeStyle = '#2B3A26'; ctx.lineWidth = 3;
        rr(ctx, -14, -5.5, 36, 11, 5.5); ctx.fill(); ctx.stroke();
      } else if (this.skinKey === 'ramen') {
        // 日式红金双竹筷穿拳握持
        ctx.fillStyle = '#D93829'; ctx.strokeStyle = '#3B1814'; ctx.lineWidth = 2.4;
        rr(ctx, -16, -5.5, 38, 4.8, 2.2); ctx.fill(); ctx.stroke();
        rr(ctx, -16, 0.8, 38, 4.8, 2.2); ctx.fill(); ctx.stroke();
      } else if (this.skinKey === 'cable') {
        // 120W 快充端子握柄
        ctx.fillStyle = '#F8FAFC'; ctx.strokeStyle = '#1E293B'; ctx.lineWidth = 3;
        rr(ctx, -13, -6.5, 32, 13, 5); ctx.fill(); ctx.stroke();
      } else if (this.skinKey === 'laser') {
        // 赛博光剑金属剑柄
        ctx.fillStyle = '#334155'; ctx.strokeStyle = '#0F172A'; ctx.lineWidth = 3;
        rr(ctx, -15, -6, 36, 12, 4.5); ctx.fill(); ctx.stroke();
      } else {
        // 经典日系红白竞速跳绳手柄
        ctx.fillStyle = '#FF5E42'; ctx.strokeStyle = '#2B181E'; ctx.lineWidth = 3;
        rr(ctx, -14, -6, 35, 12, 5.5); ctx.fill(); ctx.stroke();
      }
      ctx.restore();
    };
    drawBarrel(geom.fistLX, geom.fistLY, geom.angL);
    drawBarrel(geom.fistRX, geom.fistRY, geom.angR);
  }

  /** 第 2 层穿拳遮罩：从当前角色图集原位 1:1 复盖双拳卷曲手指块（零 ctx.clip，让二次元手指真实攥住手柄中段！） */
  drawFistFingerWrap(ctx, sheetImg, geom) {
    if (!sheetImg || !geom || !geom.pAnchor) return;
    const { tf, pAnchor } = geom;
    if (tf.poseIdx >= 3) return;
    const cols = 4;
    const sw = (sheetImg.width || sheetImg.naturalWidth || 2048) / cols;
    const sh = sheetImg.height || sheetImg.naturalHeight || 512;
    const cell = tf.meta.cellSize || 512;
    const colOff = tf.poseIdx * sw;
    const scaleRatio = sw / cell;
    const patchPx = 22; // 精确覆盖握拳四指区域，不遮挡外侧 +13..+22px 轴承嘴
    const halfP = patchPx * 0.5;

    ctx.save();
    ctx.translate(tf.originX, tf.originY);
    ctx.rotate(tf.rot);
    ctx.scale(tf.sx, tf.sy);
    for (const [cxCell, cyCell] of [pAnchor.pxL, pAnchor.pxR]) {
      const sx0 = colOff + (cxCell - halfP) * scaleRatio;
      const sy0 = (cyCell - halfP) * scaleRatio;
      const sSize = patchPx * scaleRatio;
      const dx0 = -tf.drawSize * 0.5 + ((cxCell - halfP) / cell) * tf.drawSize;
      const dy0 = -tf.drawSize * tf.meta.footRatio + ((cyCell - halfP) / cell) * tf.drawSize;
      const dSize = (patchPx / cell) * tf.drawSize;
      ctx.drawImage(sheetImg, sx0, sy0, sSize, sSize, dx0, dy0, dSize, dSize);
    }
    ctx.restore();
  }

  /** 第 3 层手柄前端旋转轴承嘴：位于手指外侧 (+12..+22px)，与绳体起点 (tipX, tipY) 严丝合缝衔接 */
  drawHandleNozzles(ctx, geom) {
    const drawNozzle = (fx, fy, ang) => {
      ctx.save();
      ctx.translate(fx, fy);
      ctx.rotate(ang);
      if (this.skinKey === 'scallion') {
        // 葱白向翠绿葱管过渡的渐变节环
        ctx.fillStyle = '#DDF5B0'; ctx.strokeStyle = '#254222'; ctx.lineWidth = 2.6;
        rr(ctx, 11, -5, 11, 10, 4.5); ctx.fill(); ctx.stroke();
      } else if (this.skinKey === 'ramen') {
        // 筷尖金箍
        ctx.fillStyle = '#FFD166'; ctx.strokeStyle = '#3B1814'; ctx.lineWidth = 2;
        rr(ctx, 12, -5.2, 8, 10.4, 2.5); ctx.fill(); ctx.stroke();
      } else if (this.skinKey === 'cable') {
        // Type-C 金属插头前端
        ctx.fillStyle = '#94A3B8'; ctx.strokeStyle = '#1E293B'; ctx.lineWidth = 2.4;
        rr(ctx, 13, -4.5, 9, 9, 2); ctx.fill(); ctx.stroke();
      } else if (this.skinKey === 'laser') {
        // 光剑青色能量发射口
        ctx.fillStyle = '#00F5D4'; ctx.strokeStyle = '#0F172A'; ctx.lineWidth = 2.4;
        rr(ctx, 12, -5.5, 10, 11, 3); ctx.fill(); ctx.stroke();
      } else {
        // 白色竞速旋转轴承头
        ctx.fillStyle = '#FFFDF7'; ctx.strokeStyle = '#2B181E'; ctx.lineWidth = 2.6;
        rr(ctx, 11, -5.2, 11, 10.4, 4.5); ctx.fill(); ctx.stroke();
      }
      ctx.restore();
    };
    drawNozzle(geom.fistLX, geom.fistLY, geom.angL);
    drawNozzle(geom.fistRX, geom.fistRY, geom.angR);
  }

  /** 球场地面动态绳影：随绳体接近地面 (phase -> 0.50) 自然收拢加深，提供真实物理空间参照 */
  drawRopeGroundShadow(ctx, geom) {
    if (!geom || !geom.pts) return;
    const { groundY } = GAME_CONFIG.anchors;
    // 绳越靠近地面投影越清晰，头顶时柔和淡化
    const closeness = Math.max(0.14, (1 - geom.cosT) * 0.5);
    ctx.save();
    ctx.strokeStyle = `rgba(52, 34, 24, ${(0.08 + 0.22 * closeness).toFixed(3)})`;
    ctx.lineWidth = 5 + 5 * closeness;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i < geom.pts.length; i++) {
      const p = geom.pts[i];
      const sy = groundY + 6 + p.z * 16;
      if (i === 0) ctx.moveTo(p.x, sy);
      else ctx.lineTo(p.x, sy);
    }
    ctx.stroke();
    ctx.restore();
  }

  _strokeRopePts(ctx, pts, yOffset = 0) {
    if (!pts || !pts.length) return;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y + yOffset);
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i].x + pts[i + 1].x) * 0.5;
      const my = (pts[i].y + pts[i + 1].y) * 0.5 + yOffset;
      ctx.quadraticCurveTo(pts[i].x, pts[i].y + yOffset, mx, my);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last.x, last.y + yOffset);
    ctx.stroke();
  }

  drawSelfSwingRope(ctx, geom) {
    const pal = this.resolveRopePalette();
    // 3D 透视景深粗细缩放：前挥近景 (+sinT) 更粗更亮，后摆远景 (-sinT) 略细，带真实空间纵深感
    const persp = geom.isFront ? (1 + 0.28 * Math.max(0, geom.sinT)) : (0.76 + 0.08 * geom.sinT);
    const mainW = pal.width * persp;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // 1) 同层高速挥绳残影
    if (this._ropeHistLen > 1 && (this.running || this.attractMode)) {
      for (let i = 0; i < this._ropeHistLen - 1; i++) {
        const h = this.ropeHistory[(this._ropeHistNext + i) % this._ropeHistLen];
        if (!h || !h.pts || h.isFront !== geom.isFront) continue;
        const ratio = (i + 1) / this._ropeHistLen;
        ctx.save();
        ctx.globalAlpha = ratio * 0.15;
        ctx.strokeStyle = pal.stroke;
        ctx.lineWidth = mainW * (0.36 + 0.44 * ratio);
        this._strokeRopePts(ctx, h.pts);
        ctx.restore();
      }
    }

    const isRamen = this.skinKey === 'ramen' && this.ropeMode === 'normal' && !this.isFever;
    // 2) 外层柔光/赛璐璐暗色描边
    if (!isRamen) {
      ctx.save();
      ctx.globalAlpha = (this.isFever || this.ropeMode !== 'normal') ? 0.34 : 0.24;
      ctx.strokeStyle = pal.glow;
      ctx.lineWidth = mainW + 9;
      this._strokeRopePts(ctx, geom.pts);
      ctx.restore();
    }

    // 3) 主绳日系动漫赛璐璐造型
    if (this.skinKey === 'scallion' && this.ropeMode === 'normal' && !this.isFever) {
      ctx.strokeStyle = '#1E4620';
      ctx.lineWidth = mainW + 5;
      this._strokeRopePts(ctx, geom.pts);
      const g = ctx.createLinearGradient(geom.tipLX, geom.tipLY, geom.tipRX, geom.tipRY);
      g.addColorStop(0.00, '#F5FFDF');
      g.addColorStop(0.16, '#A8E870');
      g.addColorStop(0.50, '#34C759');
      g.addColorStop(0.84, '#A8E870');
      g.addColorStop(1.00, '#F5FFDF');
      ctx.strokeStyle = g;
      ctx.lineWidth = mainW + 0.5;
      this._strokeRopePts(ctx, geom.pts);
    } else if (isRamen) {
      for (const [off, col, wMul] of [[0, '#6E3B10', 1.15], [-3.2, '#FFC233', 0.55], [3.2, '#FFE885', 0.55]]) {
        ctx.strokeStyle = col;
        ctx.lineWidth = mainW * wMul;
        this._strokeRopePts(ctx, geom.pts, off);
      }
    } else {
      // 日系赛璐璐深色外轮廓线 + 亮色绳芯，在浅色沙地与蓝天下也清晰无比！
      ctx.strokeStyle = 'rgba(28, 24, 42, 0.72)';
      ctx.lineWidth = mainW + 3.6;
      this._strokeRopePts(ctx, geom.pts);
      ctx.strokeStyle = pal.stroke;
      ctx.lineWidth = mainW;
      this._strokeRopePts(ctx, geom.pts);
    }

    // 4) 高光内芯
    if (!isRamen) {
      ctx.strokeStyle = 'rgba(255,255,255,0.90)';
      ctx.lineWidth = Math.max(2.2, mainW * 0.28);
      this._strokeRopePts(ctx, geom.pts);
    }
    ctx.restore();
  }

  drawBgCover(ctx, img, W, H) {
    if (!img) return;
    const iw = img.width || img.naturalWidth || W;
    const ih = img.height || img.naturalHeight || H;
    const sc = Math.max(W / iw, H / ih);
    const dw = iw * sc, dh = ih * sc;
    ctx.drawImage(img, (W - dw) * 0.5, (H - dh) * 0.5, dw, dh);
  }

  drawDualRingReticle(ctx) {
    if (!this.running && !this.attractMode) return;
    const cx = GAME_CONFIG.anchors.heroX;
    const cy = this.groundY + 8;
    const rx = 86, sq = 0.27;
    const sweet = this.phase >= 0.37 && this.phase <= 0.54;
    ctx.save();
    ctx.lineWidth = 9;
    ctx.strokeStyle = 'rgba(72, 36, 32, 0.78)';
    ctx.beginPath(); ctx.ellipse(cx, cy, rx, rx * sq, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 4.5;
    ctx.strokeStyle = sweet ? '#00F5D4' : 'rgba(255, 252, 240, 0.95)';
    ctx.beginPath(); ctx.ellipse(cx, cy, rx, rx * sq, 0, 0, Math.PI * 2); ctx.stroke();

    if (this.running && this.phase >= 0.04 && this.phase <= 0.60) {
      const k = Math.max(0, Math.min(1, (this.phase - 0.04) / 0.46));
      const rOut = rx + (1 - k) * 235;
      const fade = this.phase > 0.50 ? Math.max(0, 1 - (this.phase - 0.50) / 0.10) : 1;
      ctx.lineWidth = sweet ? 7.5 : 4;
      ctx.strokeStyle = sweet
        ? `rgba(0, 245, 212, ${0.96 * fade})`
        : this.ropeMode === 'double'
        ? `rgba(255, 209, 102, ${0.92 * fade})`
        : this.ropeMode === 'feint'
        ? `rgba(208, 139, 255, ${0.92 * fade})`
        : `rgba(255, 255, 255, ${0.82 * fade})`;
      ctx.beginPath(); ctx.ellipse(cx, cy, rOut, rOut * sq, 0, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
  }

  drawFlyingProps(ctx) {
    for (const fp of this.flyingProps) {
      const a = Math.max(0, Math.min(1, fp.life / fp.maxLife * 1.4));
      ctx.save();
      ctx.globalAlpha = a;
      ctx.translate(fp.x, fp.y);
      ctx.rotate(fp.rot);
      if (fp.kind === 'cap_orange' || fp.kind === 'cap_sakura') {
        const isSakura = fp.kind === 'cap_sakura';
        ctx.fillStyle = isSakura ? '#2AD4C5' : '#FF8833';
        ctx.strokeStyle = '#23192D'; ctx.lineWidth = 3.5;
        ctx.beginPath(); ctx.arc(0, 0, 28, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = isSakura ? '#E83E8C' : '#2563EB';
        rr(ctx, -32, -3, 56, 10, 5); ctx.fill(); ctx.stroke();
      } else if (fp.kind === 'star_clip') {
        ctx.fillStyle = '#FFE66D'; ctx.strokeStyle = '#1E1B18'; ctx.lineWidth = 3.2;
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
          const r = i % 2 === 0 ? 24 : 10;
          const ang = (i * Math.PI) / 5 - Math.PI * 0.5;
          if (i === 0) ctx.moveTo(Math.cos(ang) * r, Math.sin(ang) * r);
          else ctx.lineTo(Math.cos(ang) * r, Math.sin(ang) * r);
        }
        ctx.closePath(); ctx.fill(); ctx.stroke();
      } else if (fp.kind === 'panda_clip') {
        ctx.fillStyle = '#FFFFFF'; ctx.strokeStyle = '#1E1E24'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(0, 0, 20, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#1E1E24';
        ctx.beginPath(); ctx.arc(-14, -14, 8, 0, Math.PI * 2); ctx.arc(14, -14, 8, 0, Math.PI * 2); ctx.fill();
      } else {
        // 白色潮流头戴耳机飞出！
        ctx.strokeStyle = '#F8FAFC'; ctx.lineWidth = 8;
        ctx.beginPath(); ctx.arc(0, 2, 24, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
        ctx.fillStyle = '#FF9EBB'; ctx.strokeStyle = '#4A2B29'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.ellipse(-22, 6, 9, 13, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.ellipse(22, 6, 9, 13, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
      ctx.restore();
    }
  }

  getActivePoseIndex() {
    if (this.hearts <= 0 && !this.running && !this.showcasePreview && !this.attractMode) return POSE_INDEX.ko;
    if (this.isAirborne) return POSE_INDEX.jump;
    if (this.running && this.hearts < this.maxHearts) return POSE_INDEX.frazzled;
    return POSE_INDEX.ready;
  }

  render(nowMs = performance.now()) {
    const ctx = this.ctx;
    const W = GAME_CONFIG.designWidth;
    const H = this.H;
    const { heroX, groundY, heroDrawSize } = GAME_CONFIG.anchors;
    const beatPulse = (this.running || this.attractMode) ? Math.pow(Math.max(0, 1 - Math.abs(this.phase - 0.5) * 4), 2) : 0;

    ctx.save();
    if (Math.abs(this.cameraZoom - 1.0) > 0.0005 || this.shakePower > 0) {
      const focusX = heroX + (this.shakePower > 0 ? (Math.random() - 0.5) * this.shakePower : 0);
      const focusY = groundY - heroDrawSize * 0.45 + (this.shakePower > 0 ? (Math.random() - 0.5) * this.shakePower : 0);
      ctx.translate(focusX, focusY);
      ctx.scale(this.cameraZoom, this.cameraZoom);
      ctx.translate(-heroX, -(groundY - heroDrawSize * 0.45));
    }

    // 1) 近景舞台背景（随 104/120/136 BPM 踩拍轻微呼吸；Stage 3 / Fever 平滑切入璀璨烟花夜景）
    const bgDay = this.assets.images.bgDay;
    const bgNight = this.assets.images.bgNight;
    const nightAlpha = Math.max(this.feverBlend, this.stageNightBlend);
    const bgScale = 1.0 + 0.011 * beatPulse;
    ctx.save();
    ctx.translate(W * 0.5, groundY);
    ctx.scale(bgScale, bgScale);
    ctx.translate(-W * 0.5, -groundY);
    if (bgDay) this.drawBgCover(ctx, bgDay, W, H);
    else { ctx.fillStyle = '#FFB992'; ctx.fillRect(0, 0, W, H); }
    if (nightAlpha > 0.01 && bgNight) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, nightAlpha);
      this.drawBgCover(ctx, bgNight, W, H);
      ctx.restore();
    }
    ctx.restore();

    // 2) 脚底双环卡点靶心 + 近景人物大接触软阴影 + 冲击波环
    this.drawDualRingReticle(ctx);
    {
      const jumpRatio = Math.max(0.32, 1 - Math.abs(this.heroYOffset) / 260);
      ctx.save();
      const sg = ctx.createRadialGradient(heroX, groundY + 4, 8, heroX, groundY + 4, 118 * jumpRatio);
      sg.addColorStop(0, `rgba(68, 38, 32, ${0.34 * jumpRatio})`);
      sg.addColorStop(1, 'rgba(68, 38, 32, 0)');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.ellipse(heroX, groundY + 4, 118 * jumpRatio, 28 * jumpRatio, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      for (const sw of this.shockwaves) {
        const a = Math.max(0, sw.life / sw.maxLife);
        ctx.save();
        ctx.globalAlpha = a * 0.86;
        ctx.strokeStyle = sw.color;
        ctx.lineWidth = sw.lineWidth * a;
        ctx.beginPath();
        ctx.ellipse(sw.x, sw.y, sw.rx, sw.rx * 0.27, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 3) 计算逐帧锁手 3D 跳绳几何 + 地面动态绳影 + 身后回摆半圈 (phase >= 0.50)
    const poseIdx = this.getActivePoseIndex();
    const showRope = (this.running || this.attractMode || (this.showcasePreview && this.heroUnlocked)) && poseIdx < 3;
    const ropeGeom = showRope ? this.computeSelfRopeGeometry(this.ropePhase, nowMs) : null;
    if (ropeGeom) {
      this.drawRopeGroundShadow(ctx, ropeGeom);
      if (!ropeGeom.isFront) this.drawSelfSwingRope(ctx, ropeGeom);
    }

    // 4) 近景 C 位日系二次元看板娘绘制（支持未解锁深色剪影）
    const sheetImg = this.assets.heroes[this.heroId] || this.assets.heroes.girl;
    const def = this.computeHeroDeform();
    const meta = HERO_ANCHOR_META[this.heroId] || HERO_ANCHOR_META.girl;
    if (sheetImg) {
      if (!this.heroUnlocked && this.showcasePreview) {
        const sil = this.assets.getHeroSilhouette(this.heroId);
        if (sil) {
          drawHeroPose(ctx, sil, 0, heroX, groundY, heroDrawSize, {
            cols: 1, footRatio: meta.footRatio, timeSec: nowMs / 1000,
          });
        }
      } else {
        drawHeroPose(ctx, sheetImg, poseIdx, heroX + def.jitterX, groundY + this.heroYOffset, heroDrawSize, {
          cols: 4,
          footRatio: meta.footRatio,
          sx: def.sx, sy: def.sy, tilt: def.tilt,
          static: this.running || this.attractMode,
          timeSec: nowMs / 1000,
        });
      }
    }

    // 金绳滞空二连点瞄准圈
    if (this.running && this.isAirborne && this.ropeMode === 'double' && !this.doubleTappedInAir) {
      const cyAim = groundY + this.heroYOffset - heroDrawSize * 0.48;
      const t = Math.min(1, this.jumpTimer / Math.max(0.01, this.jumpDuration));
      const rAim = 175 - t * 65;
      ctx.save();
      ctx.strokeStyle = 'rgba(255,209,102,0.36)'; ctx.lineWidth = 12;
      ctx.beginPath(); ctx.arc(heroX, cyAim, rAim, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = '#FFD166'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.arc(heroX, cyAim, rAim, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }

    // 5) 四层真实穿拳握绳合成：握柄中段 -> 二次元卷曲手指原位遮盖 -> 轴承嘴外露 -> 身前挥落跳绳！
    if (ropeGeom) {
      this.drawHandleBarrels(ctx, ropeGeom);
      this.drawFistFingerWrap(ctx, sheetImg, ropeGeom);
      this.drawHandleNozzles(ctx, ropeGeom);
      if (ropeGeom.isFront) this.drawSelfSwingRope(ctx, ropeGeom);
    }

    // 6) 被打飞的潮玩配饰 + 粒子 + PERFECT 艺术字贴图爆发！
    this.drawFlyingProps(ctx);
    this._drawParticlesAndBursts(ctx);

    ctx.restore();

    // 7) 最后 1 命悬崖红框心跳氛围 & 命中闪屏
    if (this.running && this.hearts === 1) {
      const pulse = 0.14 + 0.10 * Math.sin(nowMs * 0.012);
      ctx.save();
      const vg = ctx.createRadialGradient(W * 0.5, H * 0.55, W * 0.28, W * 0.5, H * 0.55, W * 0.85);
      vg.addColorStop(0, 'rgba(255, 40, 80, 0)');
      vg.addColorStop(1, `rgba(255, 40, 80, ${pulse})`);
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
    if (this.flashAlpha > 0.005) {
      ctx.save();
      ctx.globalAlpha = this.flashAlpha;
      const fg = ctx.createRadialGradient(W * 0.5, H * 0.55, 160, W * 0.5, H * 0.55, W * 0.85);
      fg.addColorStop(0, 'rgba(255,255,255,0)');
      fg.addColorStop(1, this.flashColor);
      ctx.fillStyle = fg;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
  }

  _drawParticlesAndBursts(ctx) {
    for (const p of this.particles) {
      const a = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      if (p.kind === 'star') {
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const r = i % 2 === 0 ? p.size * 1.3 : p.size * 0.38;
          const ang = (i * Math.PI) / 4;
          if (i === 0) ctx.moveTo(Math.cos(ang) * r, Math.sin(ang) * r);
          else ctx.lineTo(Math.cos(ang) * r, Math.sin(ang) * r);
        }
        ctx.closePath(); ctx.fill();
      } else if (p.kind === 'confetti') {
        ctx.fillRect(-p.size * 0.7, -p.size * 0.35, p.size * 1.4, p.size * 0.7);
      } else {
        ctx.beginPath(); ctx.arc(0, 0, p.size * 0.55, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }

    // 纯净零底框矢量高光 PERFECT! 爆发徽章（彻底消除旧 PNG 在亮色白昼天空下的半透明灰方框印！）
    if (this.perfectBurstTimer > 0) {
      const k = 1 - this.perfectBurstTimer / 0.52;
      const sc = k < 0.20 ? 0.68 + (k / 0.20) * 0.46 : 1.14 - (k - 0.20) * 0.18;
      const alpha = k < 0.66 ? 1 : Math.max(0, (1 - k) / 0.34);
      const py = Math.max(296, this.groundY - GAME_CONFIG.anchors.heroDrawSize * 0.88 - k * 24);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(375, py);
      ctx.scale(sc, sc);
      // 两侧高光星芒
      ctx.fillStyle = '#FFE66D';
      for (const sxOff of [-126, 126]) {
        ctx.save();
        ctx.translate(sxOff, -12);
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const r = i % 2 === 0 ? 15 : 4.5;
          const a = (i * Math.PI) / 4;
          if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.font = 'italic 900 46px "Avenir Next","PingFang SC",system-ui,sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#19223A';
      ctx.lineWidth = 11;
      ctx.strokeText('PERFECT!', 0, 0);
      const pg = ctx.createLinearGradient(0, -38, 0, 6);
      pg.addColorStop(0, '#FFFDF5');
      pg.addColorStop(0.45, '#80FFEA');
      pg.addColorStop(1, '#00E5FF');
      ctx.fillStyle = pg;
      ctx.fillText('PERFECT!', 0, 0);
      ctx.restore();
    }

    for (const fs of this.floatingScores) {
      const k = 1 - Math.max(0, fs.life / fs.maxLife);
      const sc = (k < 0.2 ? 0.7 + (k / 0.2) * 0.45 : 1.15 - (k - 0.2) * 0.15) * fs.scale;
      ctx.save();
      ctx.globalAlpha = k < 0.65 ? 1 : Math.max(0, (1 - k) / 0.35);
      ctx.translate(fs.x, fs.y);
      ctx.scale(sc, sc);
      ctx.font = '900 28px "PingFang SC","Hiragino Sans",system-ui,sans-serif';
      ctx.textAlign = 'center'; ctx.lineJoin = 'round';
      ctx.strokeStyle = '#3D1E1E'; ctx.lineWidth = 7;
      ctx.strokeText(fs.text, 0, 0);
      ctx.fillStyle = fs.color;
      ctx.fillText(fs.text, 0, 0);
      ctx.restore();
    }
  }
}

function rr(c, x, y, w, h, r) {
  const rad = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  c.beginPath();
  c.moveTo(x + rad, y);
  c.arcTo(x + w, y, x + w, y + h, rad);
  c.arcTo(x + w, y + h, x, y + h, rad);
  c.arcTo(x, y + h, x, y, rad);
  c.arcTo(x, y, x + w, y, rad);
  c.closePath();
}
