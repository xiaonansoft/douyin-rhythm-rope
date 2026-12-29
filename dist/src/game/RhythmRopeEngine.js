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
  { id: 'girl',  name: '球场看板娘·美咲',   unlockScore: 0,  secret: false, theme: '#3A86FF', propKind: 'cap_orange' },
  { id: 'boy',   name: '街头鬼步舞娘·小葵', unlockScore: 0,  secret: false, theme: '#A855F7', propKind: 'headphones_cyan' },
  { id: 'panda', name: '熊猫丸子娘·桃桃',   unlockScore: 25, secret: true,  theme: '#E63946', propKind: 'panda_clip' },
  { id: 'duck',  name: '剑道部黑长直·凛',   unlockScore: 50, secret: true,  theme: '#4F46E5', propKind: 'red_ribbon' },
];

// 4 大完全独立角色 × 6 原生真人花式姿态图集 (1536x1024, 3列x2行) 逐姿态手掌拳心锚点 (0.00px 脱手)
export const HERO_ANCHOR_META = {
  girl: {
    cellSize: 512, cols: 3, rows: 2, footRatio: 0.94,
    poses: [
      { pxHandL: [175, 263], pxHandR: [334, 263] }, // 0 ready
      { pxHandL: [171, 268], pxHandR: [343, 266] }, // 1 shuffle heel-toe
      { pxHandL: [224, 248], pxHandR: [285, 246] }, // 2 cross arms
      { pxHandL: [307, 239], pxHandR: [340, 243] }, // 3 sideswing paired hands
      { pxHandL: [173, 271], pxHandR: [340, 270] }, // 4 frazzled
    ],
  },
  boy: {
    cellSize: 512, cols: 3, rows: 2, footRatio: 0.94,
    poses: [
      { pxHandL: [173, 274], pxHandR: [328, 273] },
      { pxHandL: [172, 272], pxHandR: [340, 267] },
      { pxHandL: [211, 255], pxHandR: [285, 251] },
      { pxHandL: [304, 242], pxHandR: [330, 245] },
      { pxHandL: [159, 265], pxHandR: [341, 265] },
    ],
  },
  panda: {
    cellSize: 512, cols: 3, rows: 2, footRatio: 0.94,
    poses: [
      { pxHandL: [186, 274], pxHandR: [325, 274] },
      { pxHandL: [183, 266], pxHandR: [330, 271] },
      { pxHandL: [221, 246], pxHandR: [289, 246] },
      { pxHandL: [290, 240], pxHandR: [322, 238] },
      { pxHandL: [186, 274], pxHandR: [325, 274] },
    ],
  },
  duck: {
    cellSize: 512, cols: 3, rows: 2, footRatio: 0.94,
    poses: [
      { pxHandL: [187, 271], pxHandR: [325, 270] },
      { pxHandL: [188, 274], pxHandR: [334, 265] },
      { pxHandL: [226, 235], pxHandR: [286, 235] },
      { pxHandL: [311, 241], pxHandR: [327, 244] },
      { pxHandL: [183, 267], pxHandR: [329, 267] },
    ],
  },
};

export const POSE_INDEX = {
  ready: 0,
  shuffle: 1,
  jump: 1,
  cross: 2,
  sideswing: 3,
  frazzled: 4,
  ko: 5,
};

// X / TikTok / 抖音 5 大高人气花式跳绳动作列表（供首屏实时演示、Feed 吸睛连舞与局内花式连招共用）
export const FREESTYLE_DEMO_LIST = ['boxer', 'crisscross', 'sideswing', 'double', 'hayabusa'];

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

/** 通用角色单姿态绘制（自适应 1536x1024 [3x2 6态] 与单格剪影，支持左右镜像交替踏拍 flipX） */
export function drawHeroPose(ctx, sheetImg, poseIdx, x, y, drawSize, opts = {}) {
  if (!sheetImg) return;
  const imgW = sheetImg.width || sheetImg.naturalWidth || 1536;
  const imgH = sheetImg.height || sheetImg.naturalHeight || 1024;
  const isSingle = opts.cols === 1;
  const cols = isSingle ? 1 : ((imgW >= 1500 && imgH >= 900) ? 3 : (opts.cols || 4));
  const rows = isSingle ? 1 : ((imgW >= 1500 && imgH >= 900) ? 2 : (opts.rows || 1));
  const sw = imgW / cols;
  const sh = imgH / rows;
  const maxIdx = cols * rows - 1;
  const idx = Math.max(0, Math.min(maxIdx, poseIdx | 0));
  const col = idx % cols;
  const row = (idx / cols) | 0;
  const footRatio = opts.footRatio != null ? opts.footRatio : 0.94;
  const t = opts.timeSec || 0;
  const breathe = opts.static ? 0 : Math.sin(t * 2.8);
  const sway = opts.static ? 0 : Math.sin(t * 1.45);
  const flipSign = opts.flipX ? -1 : 1;
  const sx = (opts.sx != null ? opts.sx : 1) * (1 - 0.010 * breathe);
  const sy = (opts.sy != null ? opts.sy : 1) * (1 + 0.015 * breathe);
  const rot = (opts.tilt || 0) + 0.012 * sway;

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(sx * flipSign, sy);
  ctx.drawImage(sheetImg, col * sw, row * sh, sw, sh, -drawSize * 0.5, -drawSize * footRatio, drawSize, drawSize);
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
    const sw = 512, sh = 512;
    const cv = document.createElement('canvas');
    cv.width = sw; cv.height = sh;
    const c2 = cv.getContext('2d');
    drawHeroPose(c2, img, 0, sw * 0.5, sh * 0.94, sw, { static: true, heroId: cid });
    c2.globalCompositeOperation = 'source-atop';
    const sg = c2.createLinearGradient(0, 40, 0, 480);
    sg.addColorStop(0, 'rgba(26, 20, 52, 0.94)');
    sg.addColorStop(1, 'rgba(12, 16, 36, 0.96)');
    c2.fillStyle = sg;
    c2.fillRect(0, 0, sw, sh);
    c2.globalCompositeOperation = 'source-over';
    c2.save();
    c2.font = '900 108px "Avenir Next","PingFang SC",sans-serif';
    c2.textAlign = 'center';
    c2.textBaseline = 'middle';
    c2.strokeStyle = 'rgba(0, 245, 212, 0.85)';
    c2.lineWidth = 8;
    c2.strokeText('?', sw * 0.5, sh * 0.46);
    c2.fillStyle = '#FFE66D';
    c2.fillText('?', sw * 0.5, sh * 0.46);
    c2.restore();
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
    this.showcaseTrick = null; // null(静态持绳) | 'boxer' | 'crisscross' | 'sideswing' | 'double' | 'hayabusa'
    this.showcasePhase = 0;
    this.showcaseClears = 0;
    this.attractTrick = 'boxer';
    this.freestyleCount = 0;
    this.lastTrickTag = null;
    this.heroSlideX = 0;
    this.shuffleDir = 1;
    this.visualExtraSpin = 0;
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
      this.attractTrick = 'crisscross'; // Feed 首圈直接展示超吸睛交叉花式跳！
      this.ropeMode = 'crisscross';
      this.heroSlideX = 0;
      this.hearts = 3;
      this.phase = 0;
      this.prevPhase = 0;
      this.ropePhase = 0;
      this.bpm = STAGE_TRACKS.stage1.bpm;
      this.lastTs = performance.now();
    } else if (this.attractMode) {
      this.attractMode = false;
      this.showcasePreview = true;
      this.ropeMode = 'normal';
      this.heroSlideX = 0;
      this.heroYOffset = 0;
      this.isAirborne = false;
    }
  }

  /** 首屏橱窗切换 5 大花式跳绳实时演示（点击循环预览：钟摆鬼步 -> 交叉跳 -> 八字侧甩 -> 极速双摇 -> 交叉双摇·隼 -> 静态） */
  setShowcaseTrick(trickKey = null) {
    this.showcaseTrick = trickKey;
    this.showcasePhase = 0.08;
    this.showcaseClears = 0;
    this.heroSlideX = 0;
    this.heroYOffset = 0;
    this.isAirborne = false;
    this.visualExtraSpin = 0;
    this.ropeMode = (trickKey && trickKey !== 'boxer') ? (trickKey === 'sideswing' ? 'feint' : trickKey) : 'normal';
    if (!trickKey) this.ropePhase = 0.468;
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
      attractTrick: this.attractTrick,
      showcaseTrick: this.showcaseTrick,
      freestyleCount: this.freestyleCount,
      lastTrickTag: this.lastTrickTag,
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

    // 2. 金绳极速双摇 (+3) / 终极交叉双摇·隼 (+6)：滞空再点 1 下，绳体在脚下真实高速狂甩第 2 圈！
    if (this.isAirborne && (this.ropeMode === 'double' || this.ropeMode === 'hayabusa') && !this.doubleTappedInAir) {
      if (this.jumpTimer * 1000 < 70) return;
      const isHayabusa = this.ropeMode === 'hayabusa';
      this.doubleTappedInAir = true;
      this.doubleSpinTimer = 0.28;
      const bonus = isHayabusa ? 6 : 3;
      this.score += bonus;
      this.combo += 1;
      this.freestyleCount += 1;
      this.lastTrickTag = isHayabusa ? 'hayabusa' : 'double';
      this.maxCombo = Math.max(this.maxCombo, this.combo);
      const col = isHayabusa ? '#FF66C4' : '#FFD166';
      this.triggerJuice({ shake: isHayabusa ? 15 : 12, zoom: isHayabusa ? 1.045 : 1.035, flashColor: col, flashAlpha: 0.22 });
      this.spawnParticles(375 + this.heroSlideX, this.groundY + this.heroYOffset - 160, col, 22, true);
      this.spawnShockwave(col, 230, 7.5);
      this.spawnFloat(isHayabusa ? '+6 交叉双摇·隼!' : '+3 极速双摇!', 465, this.groundY - 365, col, 1.24);
      this.callbacks.onFloorSlap?.({ bpm: this.bpm * 2, skinKey: this.skinKey });
      this.callbacks.onJudge?.({ tag: isHayabusa ? 'HAYABUSA' : 'DOUBLE', delta: bonus, score: this.score, combo: this.combo });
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
    const isCross = this.ropeMode === 'crisscross' || (this.isFever && this.paceClears % 2 === 1);
    const isHayabusaBase = this.ropeMode === 'hayabusa';
    // 连击 >= 3 时自动踏入 X 热门「钟摆鬼步滑跳 (Boxer Shuffle)」，左右轻盈交替律动！
    if (this.combo >= 3 || isCross || isFeint) {
      this.shuffleDir = -this.shuffleDir;
    }
    if (isFeint) {
      this.freestyleCount += 1;
      this.lastTrickTag = 'sideswing';
    } else if (isCross || isHayabusaBase) {
      this.freestyleCount += 1;
      this.lastTrickTag = isHayabusaBase ? 'hayabusa' : 'crisscross';
    } else if (this.combo >= 3 && this.combo % 2 === 1) {
      this.freestyleCount += 1;
      if (!this.lastTrickTag) this.lastTrickTag = 'boxer';
    }

    const basePts = isFeint ? 5 : (isCross || isHayabusaBase ? 2 : 1);
    const pts = basePts * (this.isFever ? 2 : 1);
    const tag = isFeint ? 'FEINT' : (isCross ? 'CROSS' : grade);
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
      this.spawnParticles(375 + this.heroSlideX, this.groundY - 170, '#00F5D4', 14, true);
      if (this.combo >= 3) {
        // 钟摆鬼步脚底交替音符星尘
        this.spawnParticles(375 + this.heroSlideX, this.groundY - 14, '#FFE66D', 6, true);
      }
      if (!this.isFever && !this.feedSafe) this.feverEnergy = Math.min(GAME_CONFIG.feverTargetEnergy, this.feverEnergy + 1.6);
    } else if (tag === 'CROSS') {
      this.perfectBurstTimer = 0.52;
      this.triggerJuice({ shake: 9, zoom: 1.028, flashColor: '#FF66C4', flashAlpha: 0.15 });
      this.spawnShockwave('#FF66C4', 210, 6);
      this.spawnParticles(375 + this.heroSlideX, this.groundY - 190, '#FF66C4', 18, true);
      this.spawnFloat(`+${pts} 交叉跳!`, 462, this.groundY - 355, '#FF9CE0', 1.18);
      if (!this.isFever && !this.feedSafe) this.feverEnergy = Math.min(GAME_CONFIG.feverTargetEnergy, this.feverEnergy + 1.85);
    } else if (tag === 'FEINT') {
      this.perfectBurstTimer = 0.52;
      this.triggerJuice({ shake: 12, zoom: 1.034, flashColor: '#C77DFF', flashAlpha: 0.20 });
      this.spawnShockwave('#C77DFF', 225, 6.5);
      this.spawnFloat(`+${pts} 八字侧甩!`, 460, this.groundY - 360, '#E9C6FF', 1.2);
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
      freestyleCount: this.freestyleCount,
      lastTrickTag: this.lastTrickTag,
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
    if (this.isFever) return (this.paceClears % 2 === 0) ? 'crisscross' : 'normal';
    if (this.attractMode) return this.ropeMode;
    if (this.feedSafe) {
      // Feed 仅限独立单击：支持无需二连点的「交叉花式跳 (crisscross)」，保持 100% 合规且极具花式观赏性！
      if (this.paceClears >= 3 && this.paceClears % 3 === 1) return 'crisscross';
      return 'normal';
    }
    if (this.postFeverGraceRopes > 0) { this.postFeverGraceRopes -= 1; return 'normal'; }
    if (this.paceClears < 5) return 'normal'; // 前 5 跳先稳住底鼓基础节拍
    // 第 6 跳固定送上第一次「交叉花式跳」，第 10 跳固定送上第一次「极速双摇」，让玩家在 Stage 1 就玩到花式跳绳！
    if (this.paceClears === 5) return 'crisscross';
    if (this.paceClears === 9) return 'double';
    const r = Math.random();
    if (this.paceClears < 15) {
      if (r < 0.30) return 'crisscross';
      if (r < 0.50) return 'double';
      return 'normal';
    }
    // Stage 2 (15..34 跳): 交叉跳 + 双摇 + 八字侧甩假动作组合流
    if (this.paceClears < 35) {
      if (this.paceClears === 17) return 'feint';
      if (r < 0.24) return 'feint';
      if (r < 0.52) return 'crisscross';
      if (r < 0.78) return 'double';
      return 'normal';
    }
    // Stage 3 (35+ 跳夜祭决战): 解锁终极奥义「交叉双摇·隼 (hayabusa)」！
    if (this.paceClears === 36) return 'hayabusa';
    if (r < 0.24) return 'hayabusa';
    if (r < 0.44) return 'feint';
    if (r < 0.70) return 'crisscross';
    if (r < 0.88) return 'double';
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
      if (this.showcaseTrick) {
        this._updateShowcaseDemo(dt);
      } else {
        // 首屏橱窗默认待机：看板娘双手低位自然握绳微摆展示
        this.ropePhase = 0.468 + 0.014 * Math.sin(ts * 0.0030);
      }
    }
  }

  /** 首屏橱窗 5 大花式跳绳实时循环演示引擎 */
  _updateShowcaseDemo(dt) {
    const trk = this.showcaseTrick;
    if (this.doubleSpinTimer > 0) this.doubleSpinTimer = Math.max(0, this.doubleSpinTimer - dt);
    const isSide = trk === 'sideswing';
    const isDbl = trk === 'double' || trk === 'hayabusa';
    this.ropeMode = isSide ? 'feint' : (trk === 'boxer' ? 'normal' : trk);

    const demoBpm = 108;
    const mult = isSide ? 0.5 : 1.0;
    const roundSec = (60 / demoBpm) / mult;
    this.prevPhase = this.showcasePhase;
    this.showcasePhase += dt / roundSec;
    this.phase = this.showcasePhase;
    this.ropePhase = isSide ? this._mapRopePhase(this.showcasePhase) : this.showcasePhase;

    // 钟摆鬼步 / 八字侧甩横向律动滑步
    let slideTarget = 0;
    if (trk === 'boxer') {
      slideTarget = this.shuffleDir * 24 * Math.sin(Math.min(1, this.showcasePhase) * Math.PI);
    } else if (isSide && (this.showcasePhase % 1) < 0.36) {
      slideTarget = -20;
    }
    this.heroSlideX += (slideTarget - this.heroSlideX) * Math.min(1, dt * 11);

    // 自动踩拍轻盈起跳 + 双摇/隼滞空二段极速旋绳
    const jumpGate = isSide ? 0.44 : 0.41;
    if (!this.isAirborne && this.showcasePhase >= jumpGate && this.showcasePhase < 0.58) {
      this.isAirborne = true;
      this.jumpTimer = 0;
      this.jumpDuration = isDbl ? 0.34 : 0.27;
      this.doubleTappedInAir = false;
    }
    if (this.isAirborne) {
      this.jumpTimer += dt;
      const t = Math.min(1, this.jumpTimer / this.jumpDuration);
      if (isDbl && !this.doubleTappedInAir && t >= 0.34) {
        this.doubleTappedInAir = true;
        this.doubleSpinTimer = 0.24;
        this.spawnShockwave(trk === 'hayabusa' ? '#FF66C4' : '#FFD166', 195, 5.5);
      }
      const maxH = isDbl ? 124 : 46;
      this.heroYOffset = -Math.pow(Math.sin(t * Math.PI), 0.65) * maxH;
      if (t >= 1) {
        this.isAirborne = false;
        this.heroYOffset = 0;
      }
    }
    this.visualExtraSpin = this.doubleSpinTimer > 0 ? (1 - this.doubleSpinTimer / 0.24) : 0;
    this._recordRopeHistory();

    if (this.showcasePhase >= 1.0) {
      this.showcasePhase -= 1.0;
      this.phase = this.showcasePhase;
      this.shuffleDir = -this.shuffleDir;
      this.showcaseClears += 1;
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
    // Feed 诱饵：走 104 BPM 偶数拍锁拍，自动串联 X 热门花式动作（交叉跳 -> 钟摆鬼步 -> 极速双摇 -> 八字侧甩）！
    if (this.doubleSpinTimer > 0) this.doubleSpinTimer = Math.max(0, this.doubleSpinTimer - dt);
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

    const trk = this.attractTrick || 'crisscross';
    const isSide = trk === 'sideswing';
    const isDbl = trk === 'double';
    this.ropeMode = isSide ? 'feint' : (trk === 'crisscross' ? 'crisscross' : 'normal');
    this.ropePhase = isSide ? this._mapRopePhase(this.phase) : this.phase;

    let slideTarget = 0;
    if (trk === 'boxer') {
      slideTarget = this.shuffleDir * 22 * Math.sin(Math.min(1, this.phase) * Math.PI);
    } else if (isSide && (this.phase % 1) < 0.36) {
      slideTarget = -18;
    }
    this.heroSlideX += (slideTarget - this.heroSlideX) * Math.min(1, dt * 10);

    const jumpGate = isSide ? 0.44 : 0.42;
    if (!this.isAirborne && this.phase >= jumpGate && this.phase < 0.60) {
      this.isAirborne = true;
      this.jumpTimer = 0;
      this.jumpDuration = isDbl ? 0.38 : 0.34;
      this.doubleTappedInAir = false;
    }
    if (this.isAirborne) {
      this.jumpTimer += dt;
      const t = Math.min(1, this.jumpTimer / this.jumpDuration);
      if (isDbl && !this.doubleTappedInAir && t >= 0.35) {
        this.doubleTappedInAir = true;
        this.doubleSpinTimer = 0.25;
      }
      const maxH = isDbl ? 120 : 46;
      this.heroYOffset = -Math.pow(Math.sin(t * Math.PI), 0.68) * maxH;
      if (t >= 1) { this.isAirborne = false; this.heroYOffset = 0; }
    }
    this.visualExtraSpin = this.doubleSpinTimer > 0 ? (1 - this.doubleSpinTimer / 0.25) : 0;
    this._recordRopeHistory();

    if (this.phase >= 1.0) {
      this.phase -= 1.0;
      this.ropePhase = this.phase;
      this.shuffleDir = -this.shuffleDir;
      this.attractClears = (this.attractClears || 0) + 1;
      const flow = ['crisscross', 'boxer', 'double', 'sideswing'];
      this.attractTrick = flow[this.attractClears % flow.length];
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
    this.visualExtraSpin = this.doubleSpinTimer > 0 ? (1 - this.doubleSpinTimer / 0.28) : 0;

    // 钟摆鬼步滑跳 (Boxer Shuffle) 与八字侧甩侧移舞步
    let slideTarget = 0;
    if (this.ropeMode === 'feint' && (this.phase % 1) < 0.36) {
      slideTarget = -22;
    } else if (this.combo >= 3 || this.isFever) {
      slideTarget = this.shuffleDir * 22 * Math.sin(Math.min(1, this.phase) * Math.PI);
    }
    this.heroSlideX += (slideTarget - this.heroSlideX) * Math.min(1, dt * 11);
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

    // 物理过绳保底：0.50 触地瞬间双脚已跃起 >= 24px 算 CLOSE 险过
    if (!this.roundJudged && this.ropeMode !== 'feint' && this.prevPhase < 0.50 && this.phase >= 0.50 && this.isAirborne && Math.abs(this.heroYOffset) >= 24) {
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

    // 跳跃抛物线推进（严格对齐 X 真人女生花式跳绳生物力学：日常勾脚/交叉跳是 48px 轻盈脚踝微弹跳，极速双摇爆发 126px 3倍滞空！）
    if (this.isAirborne) {
      this.jumpTimer += dt;
      const t = Math.min(1, this.jumpTimer / this.jumpDuration);
      const isHighBound = this.doubleTappedInAir || this.ropeMode === 'double' || this.ropeMode === 'hayabusa';
      const maxH = this.doubleTappedInAir ? 128 : (isHighBound ? 104 : 48);
      this.heroYOffset = -Math.pow(Math.sin(t * Math.PI), 0.64) * maxH;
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
    if (!this.running && !this.attractMode && !(this.showcasePreview && this.showcaseTrick)) return;
    const g = this.computeSelfRopeGeometry((this.ropePhase + (this.visualExtraSpin || 0)) % 1);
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
        const k = this.doubleSpinTimer / 0.28;
        tilt = Math.sin(k * Math.PI * 2) * 0.11;
      } else if (Math.abs(this.heroSlideX) > 2) {
        // 钟摆鬼步轻盈反向微倾律动感
        tilt = -this.heroSlideX * 0.0016;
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

  /** 求解当前帧角色真实人体姿态索引与左右交替镜像 (flipX)：实现真人双臂交叉跳、左右交替并腕八字甩、左右勾脚鬼步跳！ */
  resolveActivePoseState(uPhase = ((this.ropePhase % 1) + 1) % 1) {
    if (this.hearts <= 0 && !this.running && !this.showcasePreview && !this.attractMode) {
      return { poseIdx: POSE_INDEX.ko, flipX: false };
    }
    if (!this.running && !this.attractMode && this.showcasePreview && !this.showcaseTrick) {
      return { poseIdx: POSE_INDEX.ready, flipX: false };
    }

    const rawU = ((this.phase % 1) + 1) % 1;
    // 1) 真人八字侧甩 (Side-Swing)：第 1 拍前半拍双手并拢在右侧胯旁，后半拍双手扫到左侧胯旁，真实画出左右交替 ∞ 字！
    const isSideSwingBeat = this.ropeMode === 'feint'
      && (this.running || this.attractMode || this.showcaseTrick === 'sideswing')
      && rawU >= 0.03 && rawU <= 0.37;
    if (isSideSwingBeat) {
      return { poseIdx: POSE_INDEX.sideswing, flipX: rawU >= 0.20 };
    }

    // 2) 真人双臂交叉跳 (Criss-Cross) & 终极交叉双摇·隼 (Hayabusa 二段旋绳)：真实切换双小臂腰前交叉原画 Pose 2！
    const isCrossWindow = uPhase >= 0.11 && uPhase <= 0.62;
    const isCrossTrick = this.ropeMode === 'crisscross'
      || (this.ropeMode === 'hayabusa' && (this.doubleSpinTimer > 0 || (!this.running && this.showcaseTrick === 'hayabusa')))
      || (this.isFever && (this.paceClears % 2 === 1));
    if (isCrossTrick && isCrossWindow) {
      return { poseIdx: POSE_INDEX.cross, flipX: false };
    }

    // 3) 腾空跳跃：双摇第一圈保持并腿高弹直跳；其余日常跳与鬼步连招采用左右镜像交替的「勾脚点地鬼步跳 (Pose 1)」！
    if (this.isAirborne) {
      if (this.ropeMode === 'double' || this.ropeMode === 'hayabusa') {
        return { poseIdx: POSE_INDEX.ready, flipX: false };
      }
      return { poseIdx: POSE_INDEX.shuffle, flipX: this.shuffleDir < 0 };
    }

    if (this.running && this.hearts < this.maxHearts) {
      return { poseIdx: POSE_INDEX.frazzled, flipX: false };
    }
    return { poseIdx: POSE_INDEX.ready, flipX: false };
  }

  /** 计算角色当前帧统一世界变换矩阵（含真人姿态索引与左右交替镜像 flipX，与手掌握心 100.0% 共享） */
  computeHeroTransform(nowMs = performance.now(), uPhase = ((this.ropePhase % 1) + 1) % 1) {
    const { heroX, groundY, heroDrawSize } = GAME_CONFIG.anchors;
    const meta = HERO_ANCHOR_META[this.heroId] || HERO_ANCHOR_META.girl;
    const { poseIdx, flipX } = this.resolveActivePoseState(uPhase);
    const def = this.computeHeroDeform();
    const isStatic = this.running || this.attractMode || Boolean(this.showcaseTrick);
    const t = nowMs / 1000;
    const breathe = isStatic ? 0 : Math.sin(t * 2.8);
    const sway = isStatic ? 0 : Math.sin(t * 1.45);
    const sx = def.sx * (1 - 0.010 * breathe);
    const sy = def.sy * (1 + 0.015 * breathe);
    const rot = (def.tilt || 0) + 0.012 * sway;
    const originX = heroX + (this.heroSlideX || 0) + def.jitterX;
    const originY = groundY + this.heroYOffset;
    return { originX, originY, rot, sx, sy, flipX, drawSize: heroDrawSize, poseIdx, meta };
  }

  /**
   * 计算 X 真人女生花式跳绳运动学：
   * - 交叉跳 (Pose 2)：角色原画双小臂已在腰前真实交叉成 X，绳从腰侧交叉双手向外展开离心抛物线水滴弧绕过双脚；
   * - 八字侧甩 (Pose 3)：角色原画双手真实并拢在右侧/左侧胯旁，绳在体侧小腿外侧甩出灵动 S 型侧旋绳圈，完全不碰双脚；
   * - 勾脚鬼步跳 (Pose 1)：随节拍左右镜像交替勾脚踏拍，脚底触地瞬间绳底呈真实离心贴地压平弧！
   */
  computeSelfRopeGeometry(phase = this.ropePhase, nowMs = performance.now()) {
    const uPhase = ((phase % 1) + 1) % 1;
    const tf = this.computeHeroTransform(nowMs, uPhase);
    const { originX, originY, rot, sx, sy, flipX, drawSize, poseIdx, meta } = tf;
    const { groundY } = GAME_CONFIG.anchors;
    const pAnchor = meta.poses[Math.min(meta.poses.length - 1, Math.max(0, poseIdx))] || meta.poses[0];
    const cell = meta.cellSize || 512;

    const theta = uPhase * Math.PI * 2;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);

    const rawL = flipX ? [cell - pAnchor.pxHandR[0], pAnchor.pxHandR[1]] : pAnchor.pxHandL;
    const rawR = flipX ? [cell - pAnchor.pxHandL[0], pAnchor.pxHandL[1]] : pAnchor.pxHandR;

    const wristOrbit = (this.running || this.attractMode || this.showcaseTrick) ? 1.5 : 0.2;
    const handCellLX = rawL[0] - wristOrbit * sinT * 0.45;
    const handCellLY = rawL[1] - wristOrbit * cosT;
    const handCellRX = rawR[0] + wristOrbit * sinT * 0.45;
    const handCellRY = rawR[1] - wristOrbit * cosT;

    const toWorld = (cxCell, cyCell) => {
      const lx = ((cxCell - cell * 0.5) / cell) * drawSize * sx;
      const ly = ((cyCell - cell * meta.footRatio) / cell) * drawSize * sy;
      const cr = Math.cos(rot), sr = Math.sin(rot);
      return [originX + lx * cr - ly * sr, originY + lx * sr + ly * cr];
    };
    const [fistLX, fistLY] = toWorld(handCellLX, handCellLY);
    const [fistRX, fistRY] = toWorld(handCellRX, handCellRY);

    const handMidY = (fistLY + fistRY) * 0.5;
    const isPairedSideSwing = poseIdx === POSE_INDEX.sideswing;
    const isArmedCross = poseIdx === POSE_INDEX.cross;

    const topApexY = originY - drawSize * 0.96 - 64;
    const bottomFloorY = groundY + 8;
    const rUp = Math.max(200, handMidY - topApexY);
    const rDown = Math.max(180, bottomFloorY - handMidY);
    const vertOffset = cosT >= 0 ? (-cosT * rUp) : ((-cosT) * rDown);
    const pitchOffset = (sinT >= 0 ? 108 * sinT : 68 * sinT) * (1 - Math.abs(cosT) * 0.36);

    const rawU = ((this.phase % 1) + 1) % 1;
    let midTargetY = handMidY + vertOffset + pitchOffset;
    if (isPairedSideSwing) {
      const subU = rawU < 0.20 ? ((rawU - 0.03) / 0.17) : ((rawU - 0.20) / 0.17);
      const whipWave = Math.sin(Math.max(0, Math.min(1, subU)) * Math.PI);
      midTargetY = handMidY + 185 + 95 * whipWave;
    }

    const dyNorm = Math.max(-1, Math.min(1, (midTargetY - handMidY) / 310));
    const wristTilt = 0.28 + dyNorm * 0.42;
    let angL, angR;
    if (isPairedSideSwing) {
      if (!flipX) {
        angL = 0.62;
        angR = 0.44;
      } else {
        angL = Math.PI - 0.44;
        angR = Math.PI - 0.62;
      }
    } else if (isArmedCross) {
      const crossTilt = Math.max(0.32, wristTilt);
      angL = Math.PI - crossTilt;
      angR = crossTilt;
    } else {
      angL = Math.PI - wristTilt;
      angR = wristTilt;
    }

    const nozzleLen = 21;
    const tipLX = fistLX + Math.cos(angL) * nozzleLen;
    const tipLY = fistLY + Math.sin(angL) * nozzleLen;
    const tipRX = fistRX + Math.cos(angR) * nozzleLen;
    const tipRY = fistRY + Math.sin(angR) * nozzleLen;

    const N = 28;
    const pts = new Array(N + 1);
    const cxRope = (tipLX + tipRX) * 0.5;
    const halfSpan = (tipRX - tipLX) * 0.5;
    const tipMidY = (tipLY + tipRY) * 0.5;
    const roundBow = isPairedSideSwing ? 16 : (isArmedCross ? 23 : (20 + 10 * Math.abs(cosT)));

    for (let i = 0; i <= N; i++) {
      const phi = (i / N) * Math.PI;
      const cPhi = Math.cos(phi);
      const sPhi = Math.sin(phi);
      const s2Phi = Math.sin(2 * phi);
      const baseY = tipLY + (tipRY - tipLY) * ((1 - cPhi) * 0.5);

      let x, y;
      if (isPairedSideSwing) {
        const dir = flipX ? -1 : 1;
        const lateralRibbon = dir * 18 * Math.pow(sPhi, 0.85) + 12 * s2Phi;
        const lim = halfSpan + 22 * sPhi;
        const dx = Math.max(-lim, Math.min(lim, -cPhi * halfSpan + lateralRibbon));
        x = cxRope + dx;
        y = baseY + (midTargetY - tipMidY) * Math.pow(sPhi, 1.12) - 28 * dir * s2Phi;
      } else {
        const cShape = isArmedCross ? (Math.sign(cPhi) * Math.pow(Math.abs(cPhi), 0.72)) : cPhi;
        const lim = halfSpan + 23.5 * sPhi;
        const dx = Math.max(-lim, Math.min(lim, -cShape * (halfSpan + roundBow * sPhi)));
        x = cxRope + dx;
        let rawY = baseY + (midTargetY - tipMidY) * Math.pow(sPhi, 1.22);
        if (!this.showcasePreview && rawY > groundY - 6) {
          rawY = (groundY - 6) + (rawY - (groundY - 6)) * 0.35;
        }
        y = rawY;
      }
      const z = sinT * sPhi;
      pts[i] = { x, y, z, sPhi };
    }

    return {
      fistLX, fistLY, fistRX, fistRY,
      angL, angR,
      tipLX, tipLY, tipRX, tipRY,
      pts,
      midTargetY,
      sinT, cosT,
      poseIdx,
      flipX,
      crossK: isArmedCross ? 1 : 0,
      sideSwingK: isPairedSideSwing ? 1 : 0,
      phase: uPhase,
      isFront: uPhase < 0.50 || (this.showcasePreview && !this.showcaseTrick) || isPairedSideSwing,
      tf,
      pAnchor,
    };
  }

  resolveRopePalette() {
    if (this.isFever) {
      const hue = Math.floor((performance.now() * 0.38) % 360);
      return { stroke: `hsl(${hue}, 100%, 64%)`, glow: 'rgba(0, 245, 212, 0.92)', width: 12.5 };
    }
    if (this.ropeMode === 'hayabusa') return { stroke: '#FF66C4', glow: 'rgba(255, 214, 102, 0.96)', width: 13 };
    if (this.ropeMode === 'crisscross') return { stroke: '#FF6EC7', glow: 'rgba(0, 245, 212, 0.92)', width: 12.5 };
    if (this.ropeMode === 'double') return { stroke: '#FFD166', glow: 'rgba(255, 196, 0, 0.95)', width: 12.5 };
    if (this.ropeMode === 'feint')  return { stroke: '#D08BFF', glow: 'rgba(199, 125, 255, 0.95)', width: 12.5 };
    const sk = ROPE_SKINS[this.skinKey] || ROPE_SKINS.classic;
    return { stroke: sk.color, glow: sk.glow, width: sk.width };
  }

  /** 第 1 层手柄：绘制位于原生斜俯握手掌下方的握把主体与内侧尾帽（随后由 drawHeroPose 的原生手掌自然压在握把中段上！） */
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

  /** 第 2 层手柄前端旋转轴承嘴：从虎口外侧 (+11..+22px) 伸出，与绳体起点 (tipX, tipY) 0.00px 严丝合缝衔接 */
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
    if (this._ropeHistLen > 1 && (this.running || this.attractMode || (this.showcasePreview && this.showcaseTrick))) {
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
      } else if (fp.kind === 'red_ribbon') {
        ctx.fillStyle = '#E11D48'; ctx.strokeStyle = '#2A1215'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-24, -14); ctx.lineTo(-20, 14); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(24, -14); ctx.lineTo(20, 14); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.arc(0, 0, 7, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      } else {
        ctx.strokeStyle = '#F8FAFC'; ctx.lineWidth = 8;
        ctx.beginPath(); ctx.arc(0, 2, 24, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
        ctx.fillStyle = '#22D3EE'; ctx.strokeStyle = '#1E293B'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.ellipse(-22, 6, 9, 13, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.ellipse(22, 6, 9, 13, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
      ctx.restore();
    }
  }

  getActivePoseIndex() {
    return this.resolveActivePoseState().poseIdx;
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

    // 3) 计算真人低手正握 3D 跳绳几何（含真人双臂腰前交叉 Pose 2 / 左右交替并腕八字侧甩 Pose 3 / 勾脚鬼步跳 Pose 1）
    const visPhase = (this.ropePhase + (this.visualExtraSpin || 0)) % 1;
    const poseState = this.resolveActivePoseState(visPhase);
    const poseIdx = poseState.poseIdx;
    const showRope = (this.running || this.attractMode || (this.showcasePreview && this.heroUnlocked)) && poseIdx < POSE_INDEX.ko;
    const ropeGeom = showRope ? this.computeSelfRopeGeometry(visPhase, nowMs) : null;
    if (ropeGeom) {
      this.drawRopeGroundShadow(ctx, ropeGeom);
      if (!ropeGeom.isFront) this.drawSelfSwingRope(ctx, ropeGeom);
      this.drawHandleBarrels(ctx, ropeGeom);
    }

    // 4) 近景 C 位日系二次元角色（含鬼步勾脚跳左右交替镜像 flipX 与横向滑步 heroSlideX）
    const sheetImg = this.assets.heroes[this.heroId] || this.assets.heroes.girl;
    const def = this.computeHeroDeform();
    const meta = HERO_ANCHOR_META[this.heroId] || HERO_ANCHOR_META.girl;
    const drawHeroX = heroX + (this.heroSlideX || 0) + def.jitterX;
    if (sheetImg) {
      if (!this.heroUnlocked && this.showcasePreview) {
        const sil = this.assets.getHeroSilhouette(this.heroId);
        if (sil) {
          drawHeroPose(ctx, sil, 0, heroX, groundY, heroDrawSize, {
            cols: 1, footRatio: meta.footRatio, timeSec: nowMs / 1000,
          });
        }
      } else {
        drawHeroPose(ctx, sheetImg, poseIdx, drawHeroX, groundY + this.heroYOffset, heroDrawSize, {
          footRatio: meta.footRatio,
          flipX: ropeGeom ? ropeGeom.flipX : poseState.flipX,
          sx: def.sx, sy: def.sy, tilt: def.tilt,
          static: this.running || this.attractMode || Boolean(this.showcaseTrick),
          timeSec: nowMs / 1000,
        });
      }
    }

    // 金绳双摇 / 交叉双摇·隼 滞空二连点瞄准圈
    if (this.running && this.isAirborne && (this.ropeMode === 'double' || this.ropeMode === 'hayabusa') && !this.doubleTappedInAir) {
      const cyAim = groundY + this.heroYOffset - heroDrawSize * 0.48;
      const t = Math.min(1, this.jumpTimer / Math.max(0.01, this.jumpDuration));
      const rAim = 175 - t * 65;
      const isHayabusa = this.ropeMode === 'hayabusa';
      ctx.save();
      ctx.strokeStyle = isHayabusa ? 'rgba(255,102,196,0.38)' : 'rgba(255,209,102,0.36)'; ctx.lineWidth = 12;
      ctx.beginPath(); ctx.arc(drawHeroX, cyAim, rAim, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = isHayabusa ? '#FF66C4' : '#FFD166'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.arc(drawHeroX, cyAim, rAim, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }

    // 5) 虎口外侧旋转轴承嘴 + 身前挥落跳绳 (phase < 0.50)
    if (ropeGeom) {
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
