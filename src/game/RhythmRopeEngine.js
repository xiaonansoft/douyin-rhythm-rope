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
  classic:  { name: '竞速跳绳',     color: '#FFFFFF', glow: 'rgba(255,255,255,0.68)', width: 3.5, iconIdx: 0 },
  scallion: { name: '山东大葱',     color: '#46D165', glow: 'rgba(70,209,101,0.72)',  width: 5.2, iconIdx: 1 },
  ramen:    { name: '兰州拉面',     color: '#FFD166', glow: 'rgba(255,204,77,0.72)',  width: 4.2, iconIdx: 2 },
  cable:    { name: '120W 闪充线',  color: '#FF5CA8', glow: 'rgba(255,92,168,0.75)',  width: 3.9, iconIdx: 3 },
  laser:    { name: '赛博光剑',     color: '#00E5FF', glow: 'rgba(0,229,255,0.88)',   width: 3.8, iconIdx: 4 },
};

// 5 款武器各自独立专属的 Fever 暴走时刻主题舞台配色与氛围定义
export const FEVER_THEMES = {
  scallion: {
    id: 'scallion_harvest',
    skyTop: 'rgba(4, 42, 27, 0.88)',
    skyMid: 'rgba(14, 108, 62, 0.78)',
    skyLower: 'rgba(44, 156, 74, 0.56)',
    horizon: 'rgba(158, 240, 90, 0.62)',
    moundTint: 'rgba(34, 139, 68, 0.24)',
    rayColor: 'rgba(184, 255, 102, 0.16)',
    beamA: 'rgba(92, 224, 122, 0.22)',
    beamB: 'rgba(217, 249, 157, 0.18)',
    accent: '#5CE07A',
    particle: '#B8FF66',
    floatText: '#E9FFC2',
    ropeStroke: '#7CFF8B',
    ropeGlow: 'rgba(184, 255, 102, 0.92)',
  },
  ramen: {
    id: 'ramen_matsuri',
    skyTop: 'rgba(44, 9, 11, 0.90)',
    skyMid: 'rgba(142, 32, 24, 0.80)',
    skyLower: 'rgba(198, 92, 28, 0.58)',
    horizon: 'rgba(255, 174, 36, 0.64)',
    moundTint: 'rgba(196, 82, 18, 0.24)',
    rayColor: 'rgba(255, 209, 102, 0.17)',
    beamA: 'rgba(255, 159, 28, 0.22)',
    beamB: 'rgba(255, 94, 66, 0.18)',
    accent: '#FFB703',
    particle: '#FFD166',
    floatText: '#FFF0B8',
    ropeStroke: '#FFE066',
    ropeGlow: 'rgba(255, 168, 38, 0.92)',
  },
  cable: {
    id: 'cable_hypervolt',
    skyTop: 'rgba(18, 4, 42, 0.90)',
    skyMid: 'rgba(92, 16, 142, 0.80)',
    skyLower: 'rgba(168, 34, 148, 0.56)',
    horizon: 'rgba(255, 62, 157, 0.62)',
    moundTint: 'rgba(142, 24, 126, 0.24)',
    rayColor: 'rgba(255, 112, 184, 0.16)',
    beamA: 'rgba(255, 92, 168, 0.22)',
    beamB: 'rgba(255, 230, 109, 0.18)',
    accent: '#FF5CA8',
    particle: '#FFE66D',
    floatText: '#FFD6EE',
    ropeStroke: '#FF70B8',
    ropeGlow: 'rgba(255, 230, 109, 0.92)',
  },
  laser: {
    id: 'laser_cybermatrix',
    skyTop: 'rgba(2, 8, 28, 0.92)',
    skyMid: 'rgba(5, 42, 88, 0.82)',
    skyLower: 'rgba(6, 98, 148, 0.56)',
    horizon: 'rgba(0, 229, 255, 0.60)',
    moundTint: 'rgba(0, 148, 198, 0.24)',
    rayColor: 'rgba(0, 245, 212, 0.15)',
    beamA: 'rgba(0, 245, 212, 0.24)',
    beamB: 'rgba(255, 77, 157, 0.20)',
    accent: '#00F5D4',
    particle: '#00E5FF',
    floatText: '#B8FFF8',
    ropeStroke: '#80FFEA',
    ropeGlow: 'rgba(0, 229, 255, 0.95)',
  },
  classic: {
    id: 'classic_koshien',
    skyTop: 'rgba(14, 16, 44, 0.56)',
    skyMid: 'rgba(48, 34, 88, 0.46)',
    skyLower: 'rgba(112, 78, 96, 0.36)',
    horizon: 'rgba(255, 209, 102, 0.44)',
    moundTint: 'rgba(255, 184, 77, 0.16)',
    rayColor: 'rgba(255, 224, 118, 0.14)',
    beamA: 'rgba(255, 214, 102, 0.22)',
    beamB: 'rgba(0, 245, 212, 0.16)',
    accent: '#FFD166',
    particle: '#FFE66D',
    floatText: '#FFF3C4',
    ropeStroke: '#FFF3B0',
    ropeGlow: 'rgba(255, 209, 102, 0.90)',
  },
};

export const CHARACTER_ROSTER = [
  { id: 'girl',  name: '球场看板娘·美咲',   unlockScore: 0,  secret: false, theme: '#3A86FF', propKind: 'cap_orange' },
  { id: 'boy',   name: '街头鬼步舞娘·小葵', unlockScore: 0,  secret: false, theme: '#A855F7', propKind: 'headphones_cyan' },
  { id: 'panda', name: '熊猫丸子娘·桃桃',   unlockScore: 25, secret: true,  theme: '#E63946', propKind: 'panda_clip' },
  { id: 'duck',  name: '剑道部黑长直·凛',   unlockScore: 50, secret: true,  theme: '#4F46E5', propKind: 'red_ribbon' },
];

// 4 大完全独立角色 × 12 格舒展花式姿态+动态表情图集 (2048x1536, 4列x3行) 逐姿态手掌拳心锚点 (0.00px 脱手)
export const HERO_ANCHOR_META = {
  girl: {
    cellSize: 512, cols: 4, rows: 3, footRatio: 0.94,
    poses: [
      { pxHandL: [177, 271], pxHandR: [332, 271] }, // 0 ready (:3 cat-smile + supple plié)
      { pxHandL: [175, 278], pxHandR: [339, 276] }, // 1 shuffle (;P wink + tongue-blep)
      { pxHandL: [225, 258], pxHandR: [283, 257] }, // 2 cross (;) sweet wink)
      { pxHandL: [304, 249], pxHandR: [335, 253] }, // 3 sideswing (:) confident smile)
      { pxHandL: [175, 278], pxHandR: [338, 276] }, // 4 frazzled (blushing panic)
      { pxHandL: [180, 268], pxHandR: [332, 268] }, // 5 sitting ko
      { pxHandL: [173, 269], pxHandR: [334, 269] }, // 6 airy tuck-leap (starry amber eyes!)
      { pxHandL: [175, 266], pxHandR: [333, 266] }, // 7 high-knee dance (rosy beaming smile)
      { pxHandL: [177, 271], pxHandR: [332, 271] }, // 8 faceJoy (^ ^ joyful blink)
      { pxHandL: [177, 271], pxHandR: [332, 271] }, // 9 faceFocus (determined 'fu!')
      { pxHandL: [177, 271], pxHandR: [332, 271] }, // 10 faceLaugh (big excited laugh)
      { pxHandL: [177, 271], pxHandR: [332, 271] }, // 11 faceNervous (brave nervous smile)
    ],
  },
  boy: {
    cellSize: 512, cols: 4, rows: 3, footRatio: 0.94,
    poses: [
      { pxHandL: [162, 261], pxHandR: [338, 260] }, // 0 ready (warm smile + supple plié)
      { pxHandL: [171, 272], pxHandR: [340, 267] }, // 1 shuffle (energetic kick smile)
      { pxHandL: [212, 252], pxHandR: [286, 249] }, // 2 cross (playful wink + grin!)
      { pxHandL: [304, 242], pxHandR: [330, 244] }, // 3 sideswing (confident sideways smile)
      { pxHandL: [158, 265], pxHandR: [342, 265] }, // 4 frazzled (blushing off-balance hop)
      { pxHandL: [180, 268], pxHandR: [332, 268] }, // 5 sitting ko
      { pxHandL: [158, 254], pxHandR: [340, 253] }, // 6 airy tuck-leap (starry sky-blue eyes!)
      { pxHandL: [160, 269], pxHandR: [340, 270] }, // 7 high-knee dance (:3 smug smirk!)
      { pxHandL: [162, 261], pxHandR: [338, 260] }, // 8 faceJoy
      { pxHandL: [162, 261], pxHandR: [338, 260] }, // 9 faceFocus
      { pxHandL: [162, 261], pxHandR: [338, 260] }, // 10 faceLaugh
      { pxHandL: [162, 261], pxHandR: [338, 260] }, // 11 faceNervous
    ],
  },
  panda: {
    cellSize: 512, cols: 4, rows: 3, footRatio: 0.94,
    poses: [
      { pxHandL: [176, 238], pxHandR: [336, 238] }, // 0 ready (:3 cat-smile + supple plié)
      { pxHandL: [183, 270], pxHandR: [329, 274] }, // 1 shuffle (cheerful heel-toe tap)
      { pxHandL: [222, 249], pxHandR: [288, 248] }, // 2 cross (playful wink!)
      { pxHandL: [290, 242], pxHandR: [322, 240] }, // 3 sideswing (bright smile)
      { pxHandL: [183, 270], pxHandR: [329, 274] }, // 4 frazzled (teary blushing wavy panic!)
      { pxHandL: [180, 268], pxHandR: [332, 268] }, // 5 sitting ko
      { pxHandL: [173, 234], pxHandR: [339, 233] }, // 6 airy tuck-leap (starry ruby-brown eyes!)
      { pxHandL: [172, 235], pxHandR: [340, 235] }, // 7 high-knee dance (:P tongue-blep!)
      { pxHandL: [176, 238], pxHandR: [336, 238] }, // 8 faceJoy
      { pxHandL: [176, 238], pxHandR: [336, 238] }, // 9 faceFocus
      { pxHandL: [176, 238], pxHandR: [336, 238] }, // 10 faceLaugh
      { pxHandL: [176, 238], pxHandR: [336, 238] }, // 11 faceNervous
    ],
  },
  duck: {
    cellSize: 512, cols: 4, rows: 3, footRatio: 0.94,
    poses: [
      { pxHandL: [186, 270], pxHandR: [325, 270] }, // 0 ready (cool composed senpai smile)
      { pxHandL: [188, 275], pxHandR: [334, 266] }, // 1 shuffle (graceful side-step)
      { pxHandL: [225, 242], pxHandR: [286, 243] }, // 2 cross (gap-moe wink + shy blush!)
      { pxHandL: [309, 240], pxHandR: [329, 243] }, // 3 sideswing (cool sideways glance)
      { pxHandL: [183, 267], pxHandR: [329, 267] }, // 4 frazzled (deep blush shy panic!)
      { pxHandL: [180, 268], pxHandR: [332, 268] }, // 5 sitting ko
      { pxHandL: [174, 248], pxHandR: [337, 248] }, // 6 airy tuck-leap (starry violet eyes + warm smile!)
      { pxHandL: [178, 260], pxHandR: [334, 261] }, // 7 high-knee dance (joyful open smile!)
      { pxHandL: [186, 270], pxHandR: [325, 270] }, // 8 faceJoy
      { pxHandL: [186, 270], pxHandR: [325, 270] }, // 9 faceFocus
      { pxHandL: [186, 270], pxHandR: [325, 270] }, // 10 faceLaugh
      { pxHandL: [186, 270], pxHandR: [325, 270] }, // 11 faceNervous
    ],
  },
};

export const POSE_INDEX = {
  ready: 0,
  shuffle: 1,
  jump: 6,
  cross: 2,
  sideswing: 3,
  frazzled: 4,
  ko: 5,
  leap: 6,
  knee: 7,
  faceJoy: 8,
  faceFocus: 9,
  faceLaugh: 10,
  faceNervous: 11,
};

// 仅在 4x3 站立表情图集通过 IoU>=0.90 验收后开启橱窗待机眨眼
const ENABLE_IDLE_BLINK = true;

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
    secretSil: 'assets/ui/secret_sil_v2.png',
  },
  heroes: {
    girl:  'assets/sprites/girl_v2.png',
    boy:   'assets/sprites/boy_v2.png',
    panda: 'assets/sprites/panda_v2.png',
    duck:  'assets/sprites/duck_v2.png',
  },
};

/** 通用角色单姿态绘制（自适应 2048x1536 [4x3 12态]、2048x1024 [4x2 8态]、1536x1024 [3x2 6态] 与单格/双列剪影，支持左右镜像交替踏拍 flipX） */
export function drawHeroPose(ctx, sheetImg, poseIdx, x, y, drawSize, opts = {}) {
  if (!sheetImg) return;
  const imgW = sheetImg.width || sheetImg.naturalWidth || 2048;
  const imgH = sheetImg.height || sheetImg.naturalHeight || 1024;
  let cols, rows;
  if (opts.cols && opts.rows) {
    cols = opts.cols;
    rows = opts.rows;
  } else if (opts.cols === 1) {
    cols = 1;
    rows = 1;
  } else if (imgW >= 1900) {
    cols = 4;
    rows = Math.max(1, Math.round(imgH / (imgW / 4)));
  } else if (imgW >= 1500 && imgH >= 900) {
    cols = 3;
    rows = 2;
  } else {
    cols = opts.cols || 4;
    rows = imgH >= 900 ? 2 : (opts.rows || 1);
  }
  const sw = imgW / cols;
  const sh = imgH / rows;
  const maxIdx = cols * rows - 1;
  // 安全开关：旧版图集高度 < 1500 时将站立表情帧 (8..11) 安全回落到 ready(0)
  const safePose = (poseIdx >= 8 && imgH < 1500) ? 0 : (poseIdx | 0);
  const idx = Math.max(0, Math.min(maxIdx, safePose));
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
  }

  loadImage(src) {
    if (this._inflight.has(src)) return this._inflight.get(src);
    const pr = new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => {
        this._inflight.delete(src);
        resolve(null);
      };
      img.src = src;
    });
    this._inflight.set(src, pr);
    return pr;
  }

  async loadTier0(bootHeroId = 'girl') {
    const heroUrl = ASSET_MANIFEST.heroes[bootHeroId] || ASSET_MANIFEST.heroes.girl;
    await Promise.all([
      this.loadImage(ASSET_MANIFEST.images.bgDay).then((im) => { this.images.bgDay = im; }),
      this.loadImage(ASSET_MANIFEST.images.weaponsSheet).then((im) => { this.images.weaponsSheet = im; }),
      this.loadImage(ASSET_MANIFEST.images.secretSil).then((im) => { this.images.secretSil = im; }),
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
    this.rivalFoe = null; // { clears, skinKey, heroId, score } — 来自 URL ?foe= 好友战书种子
    this.H = calcLogicalHeight(canvas.width || 750, canvas.height || 1440);
    this._syncAnchors();
    this.resetState();
  }

  setRivalFoe(foe = null) {
    if (foe && Number(foe.clears) > 0) {
      this.rivalFoe = {
        clears: Math.max(1, Math.min(999, Math.round(Number(foe.clears)))),
        skinKey: ROPE_SKINS[foe.skinKey] ? foe.skinKey : 'scallion',
        heroId: CHARACTER_ROSTER.some((c) => c.id === foe.heroId) ? foe.heroId : 'girl',
        score: Math.max(1, Math.round(Number(foe.score) || Number(foe.clears))),
      };
    } else {
      this.rivalFoe = null;
    }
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
    if (this.heroId !== heroId) {
      this._smoothCellHand = null;
      this._steppedPhase = null;
      this._prevPoseState = null;
      this._poseCrossTimer = 0;
    }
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
    this.mood = null;
    this.moodTimer = 0;
    this._groundFace = POSE_INDEX.ready;
    this._landCount = 0;
    this._wasAirborne = false;
    this._idleBlinkUntil = 0;
    this._nextIdleBlinkAt = 0;

    this.phase = 0.0;
    this.prevPhase = 0.0;
    this.ropePhase = 0.44;
    this.roundJudged = false;
    this.whooshPlayed = false;
    this.slapPlayed = false;
    this.warmupTimer = 0;
    this.beatBobY = 0;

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
    this.perfectHighJump = false;
    this.doubleTappedInAir = false;
    this.doubleSpinTimer = 0;
    this.landingSquashTimer = 0;
    this.landingCushionDur = 0.14;
    this.jumpBufferTimer = 0;
    this._smoothCellHand = null;
    this._smoothCrossK = 0;
    this._smoothSideK = 0;
    this._steppedPhase = null;
    this._steppedHero = null;
    this._prevPoseState = null;
    this._poseCrossTimer = 0;
    this._poseCrossDur = 0.048;

    // v3 三大爆款进化状态：高空风险星 + 音速狂飙残影 + 夜祭追光盲跳 + 好友墓碑处刑
    this.skyStar = null;            // { x, y, spawnClears, pulse, grabbed }
    this.starsCollected = 0;
    this.turboAfterimageTimer = 0;
    this.spotlightBlend = 0;
    this.spotlightCleared = false;
    this.rivalCrushed = false;
    this.rivalCrushAnimTimer = 0;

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
    this.judgeBadge = null;         // { label, cTop, cMid, cBot, stars, timer, maxTimer }
    this.comboPunchTimer = 0;
    this.whipFlashTimer = 0;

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
    this.warmupTimer = 0;
    if (skipWarmup) {
      this.phase = 0.04;
      this.prevPhase = 0.04;
      this.ropePhase = 0.04;
    } else {
      // 与 audio.startBgm('stage1') 的 t=0.000s (Bar 1 Beat 1 底鼓，对应 targetPhase=0.50) 零误差同相起跑：
      // 从 phase=0.52 身后回摆半拍到头顶 (t=0.288s 反拍开镲)，再挥落于第 2 拍底鼓 (t=0.577s) 迎来首跳！
      this.phase = 0.52;
      this.prevPhase = 0.52;
      this.ropePhase = 0.52;
      this.roundJudged = true;
      this.whooshPlayed = true;
      this.slapPlayed = true;
      this.recoveryGraceRopes = 1;
    }
    this.lastTs = performance.now();
    this._groundFace = this._pickGroundFace();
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
      this.phase = 0.50;
      this.prevPhase = 0.50;
      this.ropePhase = 0.50;
      this.bpm = STAGE_TRACKS.stage1.bpm;
      this._groundFace = this._pickGroundFace();
      this.lastTs = performance.now();
    } else if (this.attractMode) {
      this.attractMode = false;
      this.showcasePreview = true;
      this.ropeMode = 'normal';
      this.heroSlideX = 0;
      this.heroYOffset = 0;
      this.beatBobY = 0;
      this.isAirborne = false;
    }
  }

  /** 首屏橱窗切换 5 大花式跳绳实时演示（点击循环预览：钟摆鬼步 -> 交叉跳 -> 八字侧甩 -> 极速双摇 -> 交叉双摇·隼 -> 静态） */
  setShowcaseTrick(trickKey = null) {
    this.showcaseTrick = trickKey;
    const bgmT = this._readBgmTime();
    const isSide = trickKey === 'sideswing';
    const roundSec = (60 / STAGE_TRACKS.stage1.bpm) / (isSide ? 0.5 : 1.0);
    const syncedP = bgmT != null ? (((bgmT / roundSec) + 0.5) % 1) : 0.08;
    this.showcasePhase = syncedP;
    this.phase = syncedP;
    this.prevPhase = syncedP;
    this.showcaseClears = 0;
    this.heroSlideX = 0;
    this.heroYOffset = 0;
    this.beatBobY = 0;
    this.isAirborne = false;
    this.visualExtraSpin = 0;
    this.slapPlayed = false;
    this._smoothCellHand = null;
    this._steppedPhase = null;
    this._prevPoseState = null;
    this._poseCrossTimer = 0;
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
      skyStarActive: Boolean(this.skyStar && !this.skyStar.grabbed),
      starsCollected: this.starsCollected,
      isSpotlight: this.isSpotlightActive(),
      spotlightStep: Math.max(1, Math.min(4, this.paceClears - 38)),
      spotlightCleared: this.spotlightCleared,
      rivalFoe: this.rivalFoe,
      rivalCrushed: this.rivalCrushed,
      heroId: this.heroId,
      skinKey: this.skinKey,
      pll: this.pllStats,
    };
  }

  /** Stage 3 夜祭追光 · 听声盲跳 4 连高光窗口 (第 39..42 跳准备，冲刺最后 10 跳前的名场面！) */
  isSpotlightActive() {
    return Boolean(this.running && !this.feedSafe && !this.isFever && !this.spotlightCleared && this.paceClears >= 39 && this.paceClears <= 42);
  }

  /** 1:1 鼓点协调铁律：常规跳 / 交叉跳 / 双摇 / Fever 100% 一拍一跳踩准当前段落底鼓 (104->120->136 BPM 零变速！)；仅双拍八字侧甩占整 2 拍 */
  getCycleBeatMultiplier() {
    if (this.isFever) return 1.0;
    if (this.ropeMode === 'feint' && !this.feedSafe) return 0.5;
    return 1.0;
  }

  getEffectiveRopeBpm() {
    if (this.isFever) return this.bpm;
    return Math.round(this.bpm);
  }

  clearTransientVisuals() {
    this.floatingScores.length = 0;
    this.perfectBurstTimer = 0;
    this.judgeBadge = null;
    this.comboPunchTimer = 0;
  }

  _triggerJudgeBadge(label, cTop, cMid, cBot, stars = false, dur = 0.54) {
    this.judgeBadge = { label, cTop, cMid, cBot, stars, timer: dur, maxTimer: dur };
    if (stars) this.perfectBurstTimer = dur;
  }

  _weaponAccentColor() {
    const map = {
      scallion: '#5CE07A',
      ramen: '#FFD166',
      cable: '#FF5CA8',
      laser: '#00F5D4',
      classic: '#80FFEA',
    };
    return map[this.skinKey] || '#80FFEA';
  }

  onTap(tapX, tapY) {
    if (!this.running) return;

    // 1. v3「音速狂飙冲刺 (Turbo Dash Overdrive)」：详情页踩着当前段落同速 Fever 狂飙“一跳抵 3 跳”残影冲刺；Feed 保持合规单点节奏不强制连点！
    if (this.isFever) {
      if (this.feedSafe) return;
      const now = performance.now();
      if (this._feverTapAt > 0 && now - this._feverTapAt < 185) return;
      this._feverTapAt = now;
      this.feverTapCount += 1;
      this.turboAfterimageTimer = 0.34;
      this.paceClears += 2; // 配合节拍自动 +1 达成「一跳抵 3 跳」极速推进！
      this.score += 3;
      this.combo += 1;
      this.comboPunchTimer = 0.22;
      this.whipFlashTimer = 0.18;
      this.freestyleCount += 1;
      this.shuffleDir = -this.shuffleDir;
      this.maxCombo = Math.max(this.maxCombo, this.combo);
      this.frenzyPopTimer = 0.16;
      this.cameraZoom = Math.max(this.cameraZoom, 1.032);
      const th = FEVER_THEMES[this.skinKey] || FEVER_THEMES.classic;
      const fx = 375 + this.heroSlideX;
      const fy = this.groundY + this.heroYOffset - 220;
      this.spawnParticles(fx, fy, th.particle, 14, true);
      this._triggerJudgeBadge('TURBO ×3!', '#FFFDF5', th.floatText, th.accent, true, 0.42);
      this.spawnFloat(this.callbacks.getText ? this.callbacks.getText('turboDashFloat') : '+3 音速狂飙!', 588, this.groundY - GAME_CONFIG.anchors.heroDrawSize * 0.56, th.floatText, 1.12);
      this._checkProgressMilestones();
      this.callbacks.onJudge?.({ tag: 'FRENZY', delta: 3, score: this.score, combo: this.combo, clears: this.paceClears, isFever: true });
      this.callbacks.onStateChange?.(this.getSnapshot());
      return;
    }

    // 2. 金绳极速双摇 (+3) / 终极交叉双摇·隼 (+6) / 高空风险星二段跃起夺星 (+3 & 大额充能！)：滞空再点 1 下拔高冲顶！
    const hasStarOverhead = Boolean(this.skyStar && !this.skyStar.grabbed);
    if (this.isAirborne && (this.ropeMode === 'double' || this.ropeMode === 'hayabusa' || hasStarOverhead) && !this.doubleTappedInAir) {
      if (this.jumpTimer * 1000 < 65) return;
      const isHayabusa = this.ropeMode === 'hayabusa';
      const isPureStarBoost = (this.ropeMode !== 'double' && this.ropeMode !== 'hayabusa' && hasStarOverhead);
      this.doubleTappedInAir = true;
      this.doubleSpinTimer = 0.28;
      if (isPureStarBoost) {
        this._grabSkyStar();
        this.callbacks.onStateChange?.(this.getSnapshot());
        return;
      }
      const bonus = isHayabusa ? 6 : 3;
      this.score += bonus;
      this.combo += 1;
      this.comboPunchTimer = 0.24;
      this.whipFlashTimer = 0.22;
      this.freestyleCount += 1;
      this.lastTrickTag = isHayabusa ? 'hayabusa' : 'double';
      this.maxCombo = Math.max(this.maxCombo, this.combo);
      const col = isHayabusa ? '#FF66C4' : '#FFD166';
      this._triggerJudgeBadge(isHayabusa ? 'HAYABUSA!!' : 'DOUBLE!!', '#FFFDF5', col, isHayabusa ? '#FF2E93' : '#FF8800', true, 0.58);
      this.triggerJuice({ shake: isHayabusa ? 15 : 12, zoom: isHayabusa ? 1.045 : 1.035, flashColor: col, flashAlpha: 0.22 });
      this.spawnParticles(375 + this.heroSlideX, this.groundY + this.heroYOffset - 160, col, 22, true);
      this.spawnShockwave(col, 230, 7.5);
      this.spawnFloat(isHayabusa ? '+6 交叉双摇·隼!' : '+3 极速双摇!', 582, this.groundY - GAME_CONFIG.anchors.heroDrawSize * 0.56, col, 1.16);
      if (hasStarOverhead) this._grabSkyStar();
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

    // 起跳物理：舒展滞空时长随当前 BPM 自适应 (61% 节拍周期)，配合无折角柔和抛物悬停曲线与落地踝关节缓冲！
    this.isAirborne = true;
    this.doubleTappedInAir = false;
    this.perfectHighJump = false;
    this.landingSquashTimer = 0;
    this.jumpDuration = Math.min(0.38, Math.max(0.26, (60 / this.bpm) * 0.61));
    this.jumpTimer = 0;

    const { perfectMs, greatMs, forgivenessMs } = GAME_CONFIG.judge;
    const spotExtra = this.isSpotlightActive() ? 20 : 0;
    const feintExtra = (this.ropeMode === 'feint' ? 45 : 0) + spotExtra;
    if (errMs <= perfectMs + spotExtra * 0.5) {
      this.perfectHighJump = true;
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

    // 段落晋升、盲跳封神、好友墓碑处刑与 50 跳试炼目标检查
    this.comboPunchTimer = 0.22;
    this.whipFlashTimer = 0.19;
    const wCol = this._weaponAccentColor();
    this._checkProgressMilestones();

    if (tag === 'PERFECT') {
      this._setMood('joy', 0.55);
      this._triggerJudgeBadge('PERFECT!', '#FFFDF5', '#80FFEA', '#00E5FF', true, 0.54);
      this.triggerJuice({ shake: 8, zoom: 1.028, flashColor: wCol, flashAlpha: 0.13 });
      this.spawnShockwave(wCol, 200, 5.8);
      this.spawnParticles(375 + this.heroSlideX, this.groundY - 170, wCol, 15, true);
      this.spawnParticles(375 + this.heroSlideX, this.groundY - 12, '#FFE66D', 8, true);
      if (!this.isFever) this.feverEnergy = Math.min(GAME_CONFIG.feverTargetEnergy, this.feverEnergy + 1.65);
    } else if (tag === 'CROSS') {
      this._setMood('joy', 0.55);
      this._triggerJudgeBadge('CROSS! +2', '#FFFDF5', '#FF9CE0', '#FF4FA3', true, 0.56);
      this.triggerJuice({ shake: 10, zoom: 1.032, flashColor: '#FF66C4', flashAlpha: 0.16 });
      this.spawnShockwave('#FF66C4', 214, 6.2);
      this.spawnParticles(375 + this.heroSlideX, this.groundY - 185, '#FF66C4', 18, true);
      this.spawnFloat(`+${pts} 交叉跳!`, 588, this.groundY - GAME_CONFIG.anchors.heroDrawSize * 0.56, '#FF9CE0', 1.12);
      if (!this.isFever) this.feverEnergy = Math.min(GAME_CONFIG.feverTargetEnergy, this.feverEnergy + 1.9);
    } else if (tag === 'FEINT') {
      this._setMood('joy', 0.55);
      this._triggerJudgeBadge('FIGURE-8! +5', '#FFFDF5', '#E9C6FF', '#B558FF', true, 0.58);
      this.triggerJuice({ shake: 12, zoom: 1.036, flashColor: '#C77DFF', flashAlpha: 0.20 });
      this.spawnShockwave('#C77DFF', 225, 6.5);
      this.spawnParticles(375 + this.heroSlideX, this.groundY - 190, '#D08BFF', 18, true);
      this.spawnFloat(`+${pts} 八字侧甩!`, 584, this.groundY - GAME_CONFIG.anchors.heroDrawSize * 0.56, '#E9C6FF', 1.14);
      if (!this.isFever) this.feverEnergy = Math.min(GAME_CONFIG.feverTargetEnergy, this.feverEnergy + 2.1);
    } else if (tag === 'GREAT') {
      this._setMood('good', 0.45);
      this._triggerJudgeBadge('GREAT!', '#FFFDF5', '#FFE66D', '#FF8E53', false, 0.46);
      this.triggerJuice({ shake: 5.5, zoom: 1.019, flashColor: wCol, flashAlpha: 0.08 });
      this.spawnShockwave(wCol, 178, 4.8);
      this.spawnParticles(375 + this.heroSlideX, this.groundY - 140, wCol, 10, true);
      this.spawnParticles(375 + this.heroSlideX, this.groundY - 10, '#FFE66D', 5, false);
      if (!this.isFever) this.feverEnergy = Math.min(GAME_CONFIG.feverTargetEnergy, this.feverEnergy + 0.95);
    } else {
      this._setMood('nervous', 0.60);
      this._triggerJudgeBadge('SAFE!', '#FFFDF5', '#FFD166', '#F59E0B', false, 0.42);
      this.triggerJuice({ shake: 3.5, zoom: 1.012, flashColor: '#FFD166', flashAlpha: 0.05 });
      this.spawnParticles(375 + this.heroSlideX, this.groundY - 24, '#FFD166', 6, false);
      if (!this.isFever) this.feverEnergy = Math.min(GAME_CONFIG.feverTargetEnergy, this.feverEnergy + 0.55);
    }

    if (!this.isFever && this.feverEnergy >= GAME_CONFIG.feverTargetEnergy) {
      this.enterFever();
    }

    this.callbacks.onJudge?.({ tag, delta: pts, score: this.score, combo: this.combo, clears: this.paceClears, isFever: this.isFever, phase: this.phase });
    this.callbacks.onStateChange?.(this.getSnapshot());
  }

  /** 统一检查：升段 / 4连听声盲跳封神 / 当场踏平好友破防墓碑 / 50跳通关 + 刷新高空风险星 */
  _checkProgressMilestones() {
    if (!this.isFever) {
      const nextStage = resolveStageForClears(this.paceClears, this.feedSafe);
      if (nextStage.id !== this.stageKey) {
        this.stageKey = nextStage.id;
        this.bpm = nextStage.bpm;
        this.recoveryGraceRopes = Math.max(this.recoveryGraceRopes, 1);
        this.spawnConfetti(28);
        this.callbacks.onStageChange?.({ stageKey: this.stageKey, bpm: this.bpm, phase: this.phase, clears: this.paceClears });
      }
    }

    // 1) 完成第 39..42 跳 4 连夜祭追光盲跳！
    if (!this.feedSafe && !this.spotlightCleared && this.paceClears >= 43) {
      this.spotlightCleared = true;
      this.score += 8;
      this.spawnConfetti(36);
      this.triggerJuice({ shake: 11, zoom: 1.036, flashColor: '#FFE66D', flashAlpha: 0.22 });
      this.spawnFloat(this.callbacks.getText ? this.callbacks.getText('spotlightClearFloat') : '+8 ★盲跳封神!', 582, this.groundY - GAME_CONFIG.anchors.heroDrawSize * 0.58, '#FFE66D', 1.18);
      this.callbacks.onSpotlightClear?.({ clears: this.paceClears, score: this.score });
    }

    // 2) 当场踏平 URL 好友战书破防墓碑 (paceClears > rivalFoe.clears)！
    if (!this.feedSafe && this.rivalFoe && !this.rivalCrushed && this.paceClears > this.rivalFoe.clears) {
      this.rivalCrushed = true;
      this.rivalCrushAnimTimer = 1.25;
      this.score += 5;
      this.spawnConfetti(34);
      this.spawnParticles(620, this.groundY - 64, '#FFD166', 20, true);
      this.triggerJuice({ shake: 12, zoom: 1.038, flashColor: '#FFD166', flashAlpha: 0.20 });
      this.spawnFloat(this.callbacks.getText ? this.callbacks.getText('foeCrushedFloat') : '+5 ⚔️超越好友!', 584, this.groundY - GAME_CONFIG.anchors.heroDrawSize * 0.48, '#FFE66D', 1.16);
      this.callbacks.onRivalCrushed?.(this.rivalFoe);
    }

    // 3) 试炼目标达成（Feed 15 跳 / 详情 50 跳）！
    if (!this.trialCleared && this.paceClears >= this.trialGoal) {
      this.trialCleared = true;
      this.spawnConfetti(48);
      this.triggerJuice({ shake: 14, zoom: 1.045, flashColor: '#FFD166', flashAlpha: 0.28 });
      this.callbacks.onTrialClear?.({ goal: this.trialGoal, score: this.score, clears: this.paceClears });
    }

    // 4) Kenta Cho 风险诱惑高空星刷新（位于帽顶上方 y = groundY - heroDrawSize * 1.05，与 PERFECT/GREAT 判定字分层零遮挡！）
    if (this.skyStar && (this.skyStar.grabbed || this.paceClears > this.skyStar.spawnClears + 1)) {
      this.skyStar = null;
    }
    if (!this.feedSafe && !this.isFever && !this.isSpotlightActive() && !this.skyStar && this.paceClears >= 3 && (this.paceClears % 5 === 3)) {
      const side = (Math.floor(this.paceClears / 5) % 2 === 0) ? 1 : -1;
      this.skyStar = {
        x: 375 + side * 18,
        y: Math.max(336, this.groundY - GAME_CONFIG.anchors.heroDrawSize * 1.05),
        spawnClears: this.paceClears,
        age: 0,
        grabbed: false,
      };
    }
  }

  _grabSkyStar() {
    if (!this.skyStar || this.skyStar.grabbed) return;
    const st = this.skyStar;
    st.grabbed = true;
    this.starsCollected += 1;
    this.score += 3;
    this.feverEnergy = Math.min(GAME_CONFIG.feverTargetEnergy, this.feverEnergy + 5.2);
    this.triggerJuice({ shake: 8, zoom: 1.028, flashColor: '#FFE66D', flashAlpha: 0.16 });
    this.spawnParticles(st.x, st.y, '#FFE66D', 18, true);
    this.spawnFloat(this.callbacks.getText ? this.callbacks.getText('starGrabFloat') : '+3 ★高空夺星!', 586, this.groundY - GAME_CONFIG.anchors.heroDrawSize * 0.62, '#FFE66D', 1.14);
    this.callbacks.onStarGrab?.({ starsCollected: this.starsCollected, score: this.score });
    this.skyStar = null;
    if (!this.isFever && !this.feedSafe && this.feverEnergy >= GAME_CONFIG.feverTargetEnergy) {
      this.enterFever();
    }
  }

  enterFever() {
    this.isFever = true;
    this.skyStar = null;
    this.ropeMode = 'normal';
    this.feverLeftSec = GAME_CONFIG.feverDurationSec;
    this.feverTapCount = 0;
    const th = FEVER_THEMES[this.skinKey] || FEVER_THEMES.classic;
    this.triggerJuice({ shake: 15, zoom: 1.045, flashColor: th.accent, flashAlpha: 0.28 });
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

    if (this.combo >= 3) {
      // 连击碎裂火星爆发：断连瞬间给出强烈心疼/警醒反馈！
      this.spawnParticles(142, this.groundY - 345, '#FF5E7E', 14, true);
    }
    this.combo = 0;
    this.comboPunchTimer = 0;
    this.hearts = Math.max(0, this.hearts - 1);
    this.bonkFlashTimer = 0.48;
    this._setMood('panic', 1.1);
    this._groundFace = POSE_INDEX.frazzled;
    this.perfectBurstTimer = 0;
    this.floatingScores.length = 0;
    this._triggerJudgeBadge('BONK!!', '#FFF5F7', '#FF6B8B', '#E11D48', false, 0.52);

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
      starsCollected: this.starsCollected,
      rivalCrushed: this.rivalCrushed,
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
    if (this.isSpotlightActive()) return (this.paceClears % 2 === 1) ? 'crisscross' : 'normal'; // 盲跳试炼保持纯正 1:1 拍点公平性！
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
    if (this.judgeBadge && this.judgeBadge.timer > 0) {
      this.judgeBadge.timer = Math.max(0, this.judgeBadge.timer - dt);
      if (this.judgeBadge.timer <= 0) this.judgeBadge = null;
    }
    if (this.comboPunchTimer > 0) this.comboPunchTimer = Math.max(0, this.comboPunchTimer - dt);
    if (this.whipFlashTimer > 0) this.whipFlashTimer = Math.max(0, this.whipFlashTimer - dt);
    if (this.bonkFlashTimer > 0) this.bonkFlashTimer = Math.max(0, this.bonkFlashTimer - dt);
    if (this.moodTimer > 0) {
      this.moodTimer = Math.max(0, this.moodTimer - dt);
      if (this.moodTimer <= 0) this.mood = null;
    }
    if (this.isFever) {
      this.mood = 'laugh';
      this.moodTimer = 0.25;
    }

    const nightTarget = (this.stageKey === 'stage3' || this.trialCleared) ? 1 : 0;
    this.stageNightBlend += (nightTarget - this.stageNightBlend) * Math.min(1, dt * 2.8);
    this.feverBlend += ((this.isFever ? 1 : 0) - this.feverBlend) * Math.min(1, dt * 5.0);
    const spotTarget = this.isSpotlightActive() ? 1 : 0;
    this.spotlightBlend += (spotTarget - this.spotlightBlend) * Math.min(1, dt * 6.5);
    if (this.turboAfterimageTimer > 0) this.turboAfterimageTimer = Math.max(0, this.turboAfterimageTimer - dt);
    if (this.rivalCrushAnimTimer > 0) this.rivalCrushAnimTimer = Math.max(0, this.rivalCrushAnimTimer - dt);

    this._tickVfx(dt);

    if (this.running) {
      this._updateRun(dt);
    } else if (this.attractMode) {
      this._updateAttract(dt);
    } else if (this.showcasePreview) {
      if (this.showcaseTrick) {
        this._updateShowcaseDemo(dt);
      } else {
        if (ENABLE_IDLE_BLINK) {
          if (!this._nextIdleBlinkAt) this._nextIdleBlinkAt = ts + 2600 + Math.random() * 1600;
          if (ts >= this._nextIdleBlinkAt) {
            this._idleBlinkUntil = ts + 140;
            this._nextIdleBlinkAt = ts + 2600 + Math.random() * 1600;
          }
        }
        // 首屏橱窗待机：当 104 BPM 乐队曲播放时，看板娘膝盖微弹与手中跳绳微摆 100% 踩在音乐拍点上！
        const bgmT = this._readBgmTime();
        if (bgmT != null) {
          const beatU = (bgmT / STAGE_TRACKS.stage1.beatSec) % 1;
          const groove = Math.pow(Math.max(0, Math.cos(beatU * Math.PI * 2)), 2);
          this.beatBobY = 3.6 * groove;
          this.ropePhase = 0.468 + 0.016 * Math.sin(beatU * Math.PI * 2);
          this.phase = ((beatU + 0.5) % 1);
        } else {
          this.beatBobY = 0;
          this.ropePhase = 0.468 + 0.014 * Math.sin(ts * 0.0030);
        }
      }
    }
  }

  /** 将连续相位 phase 与 BGM 真实时钟锁定（保证 phase=0.50 绳擦地 & 跳跃最高点永远踩在每一记底鼓瞬态上！） */
  _lockAutoPhaseToBgm(curPhase, roundSec, dt) {
    const bgmT = this._readBgmTime();
    if (bgmT == null) return curPhase;
    const wraps = Math.floor(curPhase);
    const u = curPhase - wraps;
    const targetU = ((bgmT / roundSec) + 0.5) % 1;
    let err = u - targetU;
    if (err > 0.5) err -= 1;
    if (err < -0.5) err += 1;
    if (Math.abs(err) > 0.26) {
      return wraps + targetU;
    }
    let next = curPhase - err * Math.min(1, dt * 14.0);
    if (next < 0) next += 1;
    return next;
  }

  /** 解析式节拍跳跃曲线：C1 速度连续抛物-正弦混合悬停弧线，u=0.29 柔顺蹬地 -> u=0.50 底鼓瞬态轻盈悬停过绳 -> u=0.75 反拍开镲前脚掌柔顺缓冲落地！ */
  _evalBeatLockedJump(u, isSide, isDbl) {
    const airStart = isSide ? 0.35 : (isDbl ? 0.26 : 0.29);
    const airEnd = isSide ? 0.73 : (isDbl ? 0.79 : 0.75);
    if (u >= airStart && u <= airEnd) {
      const t = (u - airStart) / (airEnd - airStart);
      const maxH = isDbl ? 132 : 82;
      const airyArch = 0.58 * (4 * t * (1 - t)) + 0.42 * Math.sin(t * Math.PI);
      const yOff = -airyArch * maxH;
      return { airborne: true, t, yOff, bobY: 0 };
    }
    // 地面连续弹性律动微蹲：落地瞬间自然衔接膝踝缓冲，起跳前柔顺微屈蓄力，全程无死板急停
    let bob = 0;
    if (isSide && u < airStart) {
      bob = 5.6 * Math.sin((u / airStart) * Math.PI * 2);
    } else if (u > airEnd) {
      const k = (u - airEnd) / Math.max(0.05, 1 - airEnd);
      bob = 6.2 * Math.sin(Math.min(1, k) * Math.PI);
    } else {
      const k = u / Math.max(0.05, airStart);
      bob = 5.4 * Math.sin(Math.min(1, k) * Math.PI);
    }
    return { airborne: false, t: 0, yOff: 0, bobY: Math.max(0, bob) };
  }

  _setMood(mood, durSec = 0.5) {
    this.mood = mood;
    this.moodTimer = durSec;
  }

  _pickGroundFace() {
    if (this.mood === 'panic') return POSE_INDEX.frazzled;
    if (this.isFever || this.mood === 'laugh') return POSE_INDEX.faceLaugh;
    if (this.mood === 'nervous') return POSE_INDEX.faceNervous;
    if (this.running && this.hearts === 1) return POSE_INDEX.faceNervous;
    if (this.mood === 'joy') return POSE_INDEX.faceJoy;
    const cycle = [POSE_INDEX.faceFocus, POSE_INDEX.ready, POSE_INDEX.faceFocus, POSE_INDEX.faceJoy];
    const picked = cycle[this._landCount % 4];
    if (picked === POSE_INDEX.ready && this.combo >= 10 && !this.isFever) return POSE_INDEX.faceLaugh;
    return picked;
  }

  /** 连续 60FPS 手腕弹簧插值与姿态柔化推进（彻底消除跨姿态切换时 1 帧瞬移跳变，同时保持握柄与绳尖 0.00px 严丝合缝！） */
  _advanceSmoothRig(dt) {
    if (this._wasAirborne && !this.isAirborne) {
      this._landCount += 1;
      this._groundFace = this._pickGroundFace();
    }
    this._wasAirborne = Boolean(this.isAirborne);
    const visPhase = ((this.ropePhase + (this.visualExtraSpin || 0)) % 1 + 1) % 1;
    const meta = HERO_ANCHOR_META[this.heroId] || HERO_ANCHOR_META.girl;
    const cell = meta.cellSize || 512;
    const nextState = this.resolveActivePoseState(visPhase, true);
    const pAnchor = meta.poses[Math.min(meta.poses.length - 1, Math.max(0, nextState.poseIdx))] || meta.poses[0];
    const targetL = nextState.flipX ? [cell - pAnchor.pxHandR[0], pAnchor.pxHandR[1]] : pAnchor.pxHandL;
    const targetR = nextState.flipX ? [cell - pAnchor.pxHandL[0], pAnchor.pxHandL[1]] : pAnchor.pxHandR;

    const targetCross = nextState.poseIdx === POSE_INDEX.cross ? 1 : 0;
    const targetSide = nextState.poseIdx === POSE_INDEX.sideswing ? 1 : 0;

    if (!this._smoothCellHand || this._steppedHero !== this.heroId || !(dt > 0)) {
      this._smoothCellHand = [targetL[0], targetL[1], targetR[0], targetR[1]];
      this._smoothCrossK = targetCross;
      this._smoothSideK = targetSide;
    } else {
      const kArm = 1 - Math.exp(-dt * 26);
      const kTopo = 1 - Math.exp(-dt * 22);
      this._smoothCellHand[0] += (targetL[0] - this._smoothCellHand[0]) * kArm;
      this._smoothCellHand[1] += (targetL[1] - this._smoothCellHand[1]) * kArm;
      this._smoothCellHand[2] += (targetR[0] - this._smoothCellHand[2]) * kArm;
      this._smoothCellHand[3] += (targetR[1] - this._smoothCellHand[3]) * kArm;
      this._smoothCrossK += (targetCross - this._smoothCrossK) * kTopo;
      this._smoothSideK += (targetSide - this._smoothSideK) * kTopo;
    }

    this._prevPoseState = nextState;
    this._steppedPhase = visPhase;
    this._steppedHero = this.heroId;
  }

  /** 首屏橱窗 5 大花式跳绳实时循环演示引擎（100% 锁定 104 BPM 真实乐队底鼓与反拍镲！） */
  _updateShowcaseDemo(dt) {
    const trk = this.showcaseTrick;
    if (this.doubleSpinTimer > 0) this.doubleSpinTimer = Math.max(0, this.doubleSpinTimer - dt);
    const isSide = trk === 'sideswing';
    const isDbl = trk === 'double' || trk === 'hayabusa';
    this.ropeMode = isSide ? 'feint' : (trk === 'boxer' ? 'normal' : trk);

    const demoBpm = STAGE_TRACKS.stage1.bpm; // 104 BPM，与首屏舞台 BGM 1:1 严丝合缝！
    const mult = isSide ? 0.5 : 1.0;
    const roundSec = (60 / demoBpm) / mult;
    this.prevPhase = this.showcasePhase;
    this.showcasePhase += dt / roundSec;
    this.showcasePhase = this._lockAutoPhaseToBgm(this.showcasePhase, roundSec, dt);
    this.phase = this.showcasePhase;
    this.ropePhase = isSide ? this._mapRopePhase(this.showcasePhase) : this.showcasePhase;

    const u = ((this.showcasePhase % 1) + 1) % 1;

    // 舒展舞台滑步律动（钟摆鬼步 ±36px 宽幅轻盈横滑；八字侧甩用连续正弦 S 曲线代替阶跃跳变，柔顺侧移重心！）
    let slideTarget = 0;
    if (trk === 'boxer' || trk === 'crisscross') {
      slideTarget = this.shuffleDir * (trk === 'boxer' ? 36 : 20) * Math.sin(u * Math.PI);
    } else if (isSide && u < 0.37) {
      slideTarget = -25 * Math.sin((u / 0.37) * Math.PI * 2);
    }
    this.heroSlideX += (slideTarget - this.heroSlideX) * Math.min(1, dt * 11);

    // 解析式锁拍腾空弧线：最高点 100% 落在 u=0.50 底鼓瞬态！
    const jmp = this._evalBeatLockedJump(u, isSide, isDbl);
    this.isAirborne = jmp.airborne;
    this.jumpDuration = isDbl ? 0.36 : 0.31;
    this.jumpTimer = jmp.t * this.jumpDuration;
    this.heroYOffset = jmp.yOff;
    this.beatBobY = jmp.bobY;

    if (this.isAirborne && isDbl && !this.doubleTappedInAir && jmp.t >= 0.38) {
      this.doubleTappedInAir = true;
      this.doubleSpinTimer = 0.23;
      this.spawnShockwave(trk === 'hayabusa' ? '#FF66C4' : '#FFD166', 205, 4.5);
      this.callbacks.onFloorSlap?.({ bpm: demoBpm * 2, skinKey: this.skinKey, vol: 0.30 });
    }
    if (!this.isAirborne) this.doubleTappedInAir = false;

    if (!this.slapPlayed && u >= 0.495 && u < 0.80) {
      this.slapPlayed = true;
      this.spawnShockwave('rgba(255,255,255,0.68)', 142, 3.2);
      this.callbacks.onFloorSlap?.({ bpm: demoBpm, skinKey: this.skinKey, vol: 0.28 });
    }

    this.visualExtraSpin = this.doubleSpinTimer > 0 ? (1 - this.doubleSpinTimer / 0.23) : 0;
    this._advanceSmoothRig(dt);
    this._recordRopeHistory();

    if (this.showcasePhase >= 1.0) {
      this.showcasePhase -= Math.floor(this.showcasePhase);
      this.phase = this.showcasePhase;
      this.slapPlayed = false;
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
    // Feed 诱饵：1:1 严格锁定 104 BPM 每一记底鼓（八字侧甩占 2 拍），自动串联 X 热门花式动作！
    if (this.doubleSpinTimer > 0) this.doubleSpinTimer = Math.max(0, this.doubleSpinTimer - dt);
    const trk = this.attractTrick || 'crisscross';
    const isSide = trk === 'sideswing';
    const isDbl = trk === 'double';
    const mult = isSide ? 0.5 : 1.0;
    const activeBpm = STAGE_TRACKS.stage1.bpm;
    const roundSec = (60 / activeBpm) / mult;

    this.prevPhase = this.phase;
    this.phase += dt / roundSec;
    this.phase = this._lockAutoPhaseToBgm(this.phase, roundSec, dt);

    this.ropeMode = isSide ? 'feint' : (trk === 'crisscross' ? 'crisscross' : 'normal');
    this.ropePhase = isSide ? this._mapRopePhase(this.phase) : this.phase;

    const u = ((this.phase % 1) + 1) % 1;
    let slideTarget = 0;
    if (trk === 'boxer' || trk === 'crisscross') {
      slideTarget = this.shuffleDir * (trk === 'boxer' ? 34 : 18) * Math.sin(u * Math.PI);
    } else if (isSide && u < 0.37) {
      slideTarget = -24 * Math.sin((u / 0.37) * Math.PI * 2);
    }
    this.heroSlideX += (slideTarget - this.heroSlideX) * Math.min(1, dt * 11);

    const jmp = this._evalBeatLockedJump(u, isSide, isDbl);
    this.isAirborne = jmp.airborne;
    this.jumpDuration = isDbl ? 0.36 : 0.31;
    this.jumpTimer = jmp.t * this.jumpDuration;
    this.heroYOffset = jmp.yOff;
    this.beatBobY = jmp.bobY;

    if (this.isAirborne && isDbl && !this.doubleTappedInAir && jmp.t >= 0.38) {
      this.doubleTappedInAir = true;
      this.doubleSpinTimer = 0.23;
    }
    if (!this.isAirborne) this.doubleTappedInAir = false;

    this.visualExtraSpin = this.doubleSpinTimer > 0 ? (1 - this.doubleSpinTimer / 0.23) : 0;
    this._advanceSmoothRig(dt);
    this._recordRopeHistory();

    if (this.phase >= 1.0) {
      this.phase -= Math.floor(this.phase);
      this.ropePhase = isSide ? this._mapRopePhase(this.phase) : this.phase;
      this.shuffleDir = -this.shuffleDir;
      this.attractClears = (this.attractClears || 0) + 1;
      const flow = ['crisscross', 'boxer', 'crisscross', 'double', 'boxer', 'sideswing'];
      const nextTrk = flow[this.attractClears % flow.length];
      if ((nextTrk === 'sideswing') !== isSide) {
        // 切换 1拍 / 2拍动作时无缝重对齐 BGM 相位
        const nextRound = (60 / activeBpm) / (nextTrk === 'sideswing' ? 0.5 : 1.0);
        const bgmT = this._readBgmTime();
        if (bgmT != null) this.phase = ((bgmT / nextRound) + 0.5) % 1;
      }
      this.attractTrick = nextTrk;
      if (this.attractClears % 4 === 0) {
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
        this.recoveryGraceRopes = Math.max(this.recoveryGraceRopes, 1);
        this.postFeverGraceRopes = 1;
        this.callbacks.onFeverChange?.(false, this.phase);
      }
    }

    if (this.warmupTimer > 0) {
      this.warmupTimer = Math.max(0, this.warmupTimer - dt);
      if (this.warmupTimer > 0) return;
    }

    const activeTrackBpm = this.bpm;
    const mult = this.getCycleBeatMultiplier();
    const roundSec = (60 / activeTrackBpm) / mult;

    this.prevPhase = this.phase;
    this.phase += (dt / roundSec);
    this.ropePhase = this._mapRopePhase(this.phase);
    this.visualExtraSpin = this.doubleSpinTimer > 0 ? (1 - this.doubleSpinTimer / 0.28) : 0;

    // 舒展钟摆鬼步滑跳 (±34px) 与八字侧甩连续正弦 S 曲线重心律动（零阶跃抖动！）
    const uRun = ((this.phase % 1) + 1) % 1;
    let slideTarget = 0;
    if (this.ropeMode === 'feint' && uRun < 0.37) {
      slideTarget = -25 * Math.sin((uRun / 0.37) * Math.PI * 2);
    } else if (this.combo >= 2 || this.isFever) {
      slideTarget = this.shuffleDir * 34 * Math.sin(Math.min(1, uRun) * Math.PI);
    }
    this.heroSlideX += (slideTarget - this.heroSlideX) * Math.min(1, dt * 10.5);

    // 0.25 破风音效预告（盲跳追光态下额外传递 isSpotlight=true，给出清透听觉拍点导引！）
    if (!this.whooshPlayed && this.phase >= 0.25) {
      this.whooshPlayed = true;
      this.callbacks.onBeatCue?.({
        bpm: activeTrackBpm,
        ropeMode: this.ropeMode,
        isFever: this.isFever,
        isSpotlight: this.isSpotlightActive(),
        combo: this.combo,
      });
    }

    // 0.50 触地抽响 + 贴地冲击烟尘
    if (!this.slapPlayed && this.phase >= 0.495) {
      this.slapPlayed = true;
      this.spawnShockwave(this.isFever ? '#00F5D4' : 'rgba(255,255,255,0.78)', 146, 3.4);
      this.callbacks.onFloorSlap?.({ bpm: activeTrackBpm, skinKey: this.skinKey, combo: this.combo });
    }

    // 物理过绳保底：0.50 触地瞬间双脚已跃起 >= 24px 算 CLOSE 险过
    if (!this.roundJudged && this.ropeMode !== 'feint' && this.prevPhase < 0.50 && this.phase >= 0.50 && this.isAirborne && Math.abs(this.heroYOffset) >= 24) {
      this.roundJudged = true;
      this.handleClear('CLOSE');
    }

    // Fever 自动踩拍舒展高跳（100% 解析锁拍在当前段落同速底鼓瞬态上！）
    if (this.isFever) {
      const fJmp = this._evalBeatLockedJump(uRun, false, false);
      this.isAirborne = fJmp.airborne;
      this.jumpDuration = 0.24;
      this.jumpTimer = fJmp.t * this.jumpDuration;
      this.heroYOffset = fJmp.yOff;
      this.beatBobY = fJmp.bobY;
      if (!this.roundJudged && this.phase >= 0.45) {
        this.roundJudged = true;
        this.handleClear('GREAT');
      }
    }

    // 漏判线检查 -> 掉血破防或出局
    const missPhase = GAME_CONFIG.judge.centerPhase + ((GAME_CONFIG.judge.greatMs + GAME_CONFIG.judge.forgivenessMs) / 1000) / roundSec;
    if (!this.roundJudged && this.prevPhase <= missPhase && this.phase > missPhase) {
      this.handleMiss();
      if (!this.running) return;
    }

    // 全量程无死区真拍点 PLL（杜绝 >150ms 失锁盲区，确保人的节奏与音乐底鼓全程毫秒级合一！）
    const bgmT = this._readBgmTime();
    if (bgmT != null) {
      const targetPhase = ((bgmT / roundSec) + 0.5) % 1;
      let err = (this.phase % 1) - targetPhase;
      if (err > 0.5) err -= 1;
      if (err < -0.5) err += 1;
      const errMs = err * roundSec * 1000;
      const absMs = Math.abs(errMs);
      this.pllStats.lastErrorMs = Math.round(errMs);
      if (absMs > this.pllStats.maxErrorMs) this.pllStats.maxErrorMs = Math.round(absMs);

      this._pllBadSec = absMs > 165 ? this._pllBadSec + dt : 0;
      if (this._pllBadSec > 0.14 && this.roundJudged && this.phase > 0.56 && targetPhase > 0.56 && targetPhase < 0.96) {
        this.phase = targetPhase;
        this.prevPhase = targetPhase;
        this.ropePhase = this._mapRopePhase(this.phase);
        this._pllBadSec = 0;
        this.pllStats.relocks += 1;
      } else if (absMs >= 8) {
        const gain = this.ropeMode === 'feint' ? 5.0 : 8.5;
        this.phase -= err * Math.min(0.45, dt * gain);
        this.ropePhase = this._mapRopePhase(this.phase);
      }
    }

    // 高空风险星实时碰撞与自然退场（仅大高跳 >=86px 或 PERFECT 舒展高跳 >=92px 可在滞空顶点撞碎夺星！）
    if (this.skyStar && !this.skyStar.grabbed) {
      this.skyStar.age += dt;
      if (this.isAirborne && Math.abs(this.heroYOffset) >= 86) {
        this._grabSkyStar();
      } else if (this.paceClears > this.skyStar.spawnClears + 1 || this.isFever) {
        this.skyStar = null;
      }
    }

    // 整圈完成
    if (this.phase >= 1.0) {
      const prevMult = mult;
      this.phase -= 1.0;
      this.roundJudged = false;
      this.whooshPlayed = false;
      this.slapPlayed = false;
      this.ropeMode = this.pickNextRopeMode();
      const nextMult = this.getCycleBeatMultiplier();
      if (nextMult !== prevMult && bgmT != null) {
        const nextRound = (60 / activeTrackBpm) / nextMult;
        this.phase = ((bgmT / nextRound) + 0.5) % 1;
      }
      this.ropePhase = this._mapRopePhase(this.phase);
      this.callbacks.onModePreview?.(this.ropeMode);
    }

    // 玩家跳跃抛物线推进（C1 连续柔顺起跳与滞空悬停弧线 + 0.14s 前脚掌膝踝弹性落地缓冲；PERFECT 拔高至 104px 可直接顶碎高空星！）
    if (!this.isFever) {
      if (this.isAirborne) {
        this.beatBobY = 0;
        this.jumpTimer += dt;
        const t = Math.min(1, this.jumpTimer / this.jumpDuration);
        const isHighBound = this.doubleTappedInAir || this.ropeMode === 'double' || this.ropeMode === 'hayabusa';
        const maxH = this.doubleTappedInAir ? 136 : (isHighBound ? 114 : (this.perfectHighJump ? 104 : 78));
        const airyArch = 0.58 * (4 * t * (1 - t)) + 0.42 * Math.sin(t * Math.PI);
        this.heroYOffset = -airyArch * maxH;
        if (t >= 1) {
          this.isAirborne = false;
          this.perfectHighJump = false;
          this.heroYOffset = 0;
          this.landingSquashTimer = this.landingCushionDur;
          if (this.jumpBufferTimer > 0 && !this.roundJudged && this.phase >= 0.16 && this.phase <= 0.64) {
            this.jumpBufferTimer = 0;
            this.onTap();
          }
        }
      } else {
        // 落地前脚掌膝踝缓冲 + 连续节拍弹性律动（全程保持鲜活呼吸与脚踝弹性，绝不在两跳之间僵直定格！）
        const landK = this.landingSquashTimer > 0
          ? Math.sin((1 - this.landingSquashTimer / this.landingCushionDur) * Math.PI)
          : 0;
        const prep = (uRun >= 0.10 && uRun <= 0.46) ? Math.sin(((uRun - 0.10) / 0.36) * Math.PI) : 0;
        const groove = 0.5 - 0.5 * Math.cos(uRun * Math.PI * 2);
        this.beatBobY = Math.max(7.2 * landK, 1.8 * groove + 4.8 * prep);
      }
    }

    this._advanceSmoothRig(dt);
    this._recordRopeHistory();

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
    const uBeat = ((this.phase % 1) + 1) % 1;
    const danceWave = Math.sin(uBeat * Math.PI * 2);
    if (this.isAirborne) {
      // 腾空期间展现修长轻盈的舞者空中舒展延伸感 (+2.4% 柔顺纵向延伸 + 自然重心微倾平衡)！
      const t = Math.min(1, this.jumpTimer / Math.max(0.01, this.jumpDuration));
      const arch = Math.sin(t * Math.PI);
      sx = 1 - 0.011 * arch;
      sy = 1 + 0.024 * arch;
      if (this.doubleSpinTimer > 0) {
        const k = this.doubleSpinTimer / 0.28;
        tilt = Math.sin(k * Math.PI * 2) * 0.065;
      } else {
        tilt = -this.heroSlideX * 0.0012 + 0.010 * danceWave;
      }
    } else if (this.landingSquashTimer > 0) {
      // 0.14s 前脚掌膝踝柔顺缓冲回弹（轻巧富有弹性，绝不压矮压胖！）
      const k = Math.sin((1 - this.landingSquashTimer / Math.max(0.05, this.landingCushionDur)) * Math.PI);
      sx = 1 + 0.010 * k;
      sy = 1 - 0.015 * k;
      tilt = this.heroSlideX * 0.0008 + 0.011 * danceWave;
    } else if (this.running || this.attractMode || this.showcaseTrick) {
      const beat = Math.pow(0.5 + 0.5 * Math.sin(uBeat * Math.PI * 2 - Math.PI * 0.5), 1.6);
      sx = 1 + 0.008 * beat;
      sy = 1 - 0.012 * beat;
      tilt = this.heroSlideX * 0.0009 + 0.013 * danceWave;
      if (this.running && this.hearts === 1) {
        jitterX = Math.sin(performance.now() * 0.055) * 2.0;
      }
    }
    if (this.frenzyPopTimer > 0) {
      const pop = Math.sin((this.frenzyPopTimer / 0.16) * Math.PI);
      sx *= 1 + 0.032 * pop;
      sy *= 1 + 0.032 * pop;
    }
    return { sx, sy, tilt, jitterX };
  }

  /** 求解当前帧角色真实人体姿态索引与左右交替镜像 (flipX)：起跳收腿蹬地 -> 滞空中段舒展绽放多姿花式与丰富表情 -> 落地前柔和收腿缓冲！ */
  resolveActivePoseState(uPhase = ((this.ropePhase % 1) + 1) % 1, fromLiveStep = false) {
    if (this.hearts <= 0 && !this.running && !this.showcasePreview && !this.attractMode) {
      if (this.trialCleared && this.bonkFlashTimer <= 0.02) {
        return { poseIdx: POSE_INDEX.ready, flipX: false };
      }
      return { poseIdx: POSE_INDEX.ko, flipX: false };
    }
    if (!this.running && !this.attractMode && this.showcasePreview && !this.showcaseTrick) {
      if (ENABLE_IDLE_BLINK && this._idleBlinkUntil && performance.now() < this._idleBlinkUntil) {
        return { poseIdx: POSE_INDEX.faceJoy, flipX: false };
      }
      return { poseIdx: POSE_INDEX.ready, flipX: false };
    }

    const isDynamic = Boolean(this.running || this.attractMode || this.showcaseTrick);
    const rawU = ((this.phase % 1) + 1) % 1;
    // 1) 真人八字侧甩 (Side-Swing)：第 1 拍前半拍双手并拢在右侧胯旁，后半拍双手扫到左侧胯旁，真实画出左右交替 ∞ 字！
    const isSideSwingBeat = this.ropeMode === 'feint'
      && (this.running || this.attractMode || this.showcaseTrick === 'sideswing')
      && rawU >= 0.03 && rawU <= 0.37;
    if (isSideSwingBeat) {
      return { poseIdx: POSE_INDEX.sideswing, flipX: rawU >= 0.20 };
    }

    // 2) 真人双臂交叉跳 (Criss-Cross) & 隼 (Hayabusa)：收紧折叠窗口至 [0.27..0.52]，过脚瞬间立刻大幅舒展双臂打开胸腔！
    const isCrossWindow = uPhase >= 0.27 && uPhase <= 0.52;
    const isCrossTrick = this.ropeMode === 'crisscross'
      || (this.ropeMode === 'hayabusa' && (this.doubleSpinTimer > 0 || (!this.running && this.showcaseTrick === 'hayabusa')))
      || (this.isFever && (this.paceClears % 2 === 1));
    if (isCrossTrick && isCrossWindow) {
      return { poseIdx: POSE_INDEX.cross, flipX: false };
    }

    // 3) 三段式优美腾空舞步编排：起跳初段 (t<0.12) 与落地收腿段 (t>0.86) 使用当前落地情绪脸，滞空黄金段 [0.12..0.86] 随判定情绪绽放！
    if (this.isAirborne) {
      const hasJumpClock = this.jumpDuration > 0.01 && (fromLiveStep || this.jumpTimer > 0.0001);
      const jumpT = hasJumpClock ? (this.jumpTimer / this.jumpDuration) : 0.50;
      if (hasJumpClock && (jumpT < 0.11 || jumpT > 0.87)) {
        const baseGround = isDynamic ? this._groundFace : ((this.running && this.hearts < this.maxHearts) ? POSE_INDEX.frazzled : POSE_INDEX.ready);
        return { poseIdx: baseGround, flipX: false };
      }
      if (this.mood === 'panic' || this.mood === 'nervous') {
        return { poseIdx: POSE_INDEX.frazzled, flipX: false };
      }
      if (this.mood === 'joy' && this.ropeMode !== 'double' && this.ropeMode !== 'hayabusa') {
        return { poseIdx: POSE_INDEX.leap, flipX: false };
      }
      if (this.ropeMode === 'double' || this.ropeMode === 'hayabusa') {
        return { poseIdx: POSE_INDEX.leap, flipX: false };
      }
      const stepCount = this.running ? this.paceClears : (this.attractMode ? (this.attractClears || 0) : (this.showcaseClears || 0));
      const inShuffleFlow = (this.running && (this.combo >= 2 || this.isFever))
        || (this.attractMode && this.attractTrick === 'boxer')
        || (this.showcasePreview && this.showcaseTrick === 'boxer');
      if (!inShuffleFlow) {
        return { poseIdx: POSE_INDEX.leap, flipX: false };
      }
      // 5 拍偶像级花式舞步乐句：左右鬼步点地 -> 轻盈张臂飞跃(绽放高跃表情!) -> 活力提膝舞步 -> 鬼步滑跳，动作与表情全程灵动多变！
      const phrase = stepCount % 5;
      if (phrase === 2) {
        return { poseIdx: POSE_INDEX.leap, flipX: false };
      }
      if (phrase === 4) {
        return { poseIdx: POSE_INDEX.knee, flipX: this.shuffleDir < 0 };
      }
      return {
        poseIdx: POSE_INDEX.shuffle,
        flipX: this.shuffleDir < 0,
      };
    }

    if (isDynamic) {
      return { poseIdx: this._groundFace, flipX: false };
    }
    if (this.running && this.hearts < this.maxHearts) {
      return { poseIdx: POSE_INDEX.frazzled, flipX: false };
    }
    return { poseIdx: POSE_INDEX.ready, flipX: false };
  }

  /** 计算角色当前帧统一世界变换矩阵（含真人姿态索引、节拍膝盖微弹 beatBobY 与左右交替镜像 flipX，与手掌握心 100.0% 共享） */
  computeHeroTransform(nowMs = performance.now(), uPhase = ((this.ropePhase % 1) + 1) % 1) {
    const { heroX, groundY, heroDrawSize } = GAME_CONFIG.anchors;
    const meta = HERO_ANCHOR_META[this.heroId] || HERO_ANCHOR_META.girl;
    const { poseIdx, flipX } = this.resolveActivePoseState(uPhase);
    const def = this.computeHeroDeform();
    const isDynamic = this.running || this.attractMode || Boolean(this.showcaseTrick) || (this.beatBobY > 0.05);
    const t = nowMs / 1000;
    const breathe = isDynamic ? 0 : Math.sin(t * 2.8);
    const sway = isDynamic ? 0 : Math.sin(t * 1.45);
    const sx = def.sx * (1 - 0.008 * breathe);
    const sy = def.sy * (1 + 0.012 * breathe);
    const rot = (def.tilt || 0) + 0.010 * sway;
    const originX = heroX + (this.heroSlideX || 0) + def.jitterX;
    const originY = groundY + this.heroYOffset + (this.isAirborne ? 0 : (this.beatBobY || 0));
    return { originX, originY, rot, sx, sy, flipX, drawSize: heroDrawSize, poseIdx, meta };
  }

  /**
   * 计算纤细竞速跳绳的舒展 3D 离心弧线运动学（0.00px 严丝合缝握柄锁定）：
   * - 彻底解除旧版把绳圈横向卡死在手掌宽度内的束缚：离心力自然将纤细绳弧向外舒展成 316~384px 宽幅通透钟形大圆弧，
   *   即使在腰前交叉臂 (Pose 2) 时也在双腿与裙摆外侧留出宽裕空气净空，告别夹腿麻袋感！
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

    const useSmooth = Boolean(
      this._smoothCellHand
      && this._steppedHero === this.heroId
      && this._steppedPhase != null
      && Math.abs((((uPhase - this._steppedPhase) % 1) + 1.5) % 1 - 0.5) < 0.0025
    );
    const baseLX = useSmooth ? this._smoothCellHand[0] : rawL[0];
    const baseLY = useSmooth ? this._smoothCellHand[1] : rawL[1];
    const baseRX = useSmooth ? this._smoothCellHand[2] : rawR[0];
    const baseRY = useSmooth ? this._smoothCellHand[3] : rawR[1];

    // 真人柔顺手腕画小圆发力：手腕相位超前绳弧 ~30° (0.52 rad)，带动手柄灵动旋腕而非肩膀僵硬甩动！
    const isDynamic = this.running || this.attractMode || Boolean(this.showcaseTrick);
    const wristTheta = theta + 0.52;
    const orbitX = isDynamic ? 3.4 : 0.22;
    const orbitY = isDynamic ? 5.2 : 0.28;
    const handCellLX = baseLX - orbitX * Math.sin(wristTheta);
    const handCellLY = baseLY - orbitY * Math.cos(wristTheta);
    const handCellRX = baseRX + orbitX * Math.sin(wristTheta);
    const handCellRY = baseRY - orbitY * Math.cos(wristTheta);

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

    const topApexY = originY - drawSize * 0.98 - 84;
    const bottomFloorY = groundY + 10;
    const rUp = Math.max(220, handMidY - topApexY);
    const rDown = Math.max(190, bottomFloorY - handMidY);
    const vertOffset = cosT >= 0 ? (-cosT * rUp) : ((-cosT) * rDown);
    // 平视微俯相机自然悬垂透视：绳在身前挥落经过腰腹 (sinT > 0) 时自然向下微垂，绝不在胸腰处向上反拱成水平呼啦圈！
    const frontDrop = sinT >= 0 ? (108 * sinT) : (32 * (-sinT));
    const pitchOffset = frontDrop * (1 - Math.abs(cosT) * 0.45);

    const rawU = ((this.phase % 1) + 1) % 1;
    let midTargetY = handMidY + vertOffset + pitchOffset;
    if (isPairedSideSwing) {
      const subU = rawU < 0.20 ? ((rawU - 0.03) / 0.17) : ((rawU - 0.20) / 0.17);
      const whipWave = Math.sin(Math.max(0, Math.min(1, subU)) * Math.PI);
      midTargetY = handMidY + 195 + 102 * whipWave;
    }

    const dyFromHands = midTargetY - handMidY;
    const dyNorm = Math.max(-1, Math.min(1, dyFromHands / 310));
    const wristTilt = 0.24 + dyNorm * 0.46;
    let angL, angR;
    if (isPairedSideSwing) {
      if (!flipX) {
        angL = 0.58;
        angR = 0.38;
      } else {
        angL = Math.PI - 0.38;
        angR = Math.PI - 0.58;
      }
    } else if (isArmedCross) {
      const crossTilt = Math.max(0.28, 0.20 + dyNorm * 0.44);
      angL = Math.PI - crossTilt;
      angR = crossTilt;
    } else {
      angL = Math.PI - wristTilt;
      angR = wristTilt;
    }

    const nozzleLen = 18;
    const tipLX = fistLX + Math.cos(angL) * nozzleLen;
    const tipLY = fistLY + Math.sin(angL) * nozzleLen;
    const tipRX = fistRX + Math.cos(angR) * nozzleLen;
    const tipRY = fistRY + Math.sin(angR) * nozzleLen;

    const N = 32;
    const pts = new Array(N + 1);
    const cxRope = (tipLX + tipRX) * 0.5;
    const halfSpan = (tipRX - tipLX) * 0.5;
    const tipMidY = (tipLY + tipRY) * 0.5;
    const absVert = Math.abs(midTargetY - tipMidY);
    // 真实 3D 离心投影铁律：仅当绳弧处于头顶/脚下大纵向展开平面时才自然外扩成钟形U弧；
    // 当绳经过胸腰高度朝镜头前后挥动 (absVert 较小时) 为侧面透视，横向外扩平滑收敛至 0，彻底消除腰间“水平呼啦圈圆环”！
    const vertOpen = Math.pow(Math.min(1, Math.max(0, (absVert - 42) / 185)), 1.35);
    const pExp = isArmedCross ? (1.0 - 0.36 * vertOpen) : (1.0 - 0.18 * vertOpen);
    const sExp = 0.78;
    const phiPeak = isArmedCross ? 0.88 : 0.82;
    const cPeak = Math.pow(Math.cos(phiPeak), pExp);
    const sPeak = Math.pow(Math.sin(phiPeak), sExp);
    const fullOuterHalf = isArmedCross ? 152 : Math.max(halfSpan + 22, 168);
    const maxBow = Math.max(0, (fullOuterHalf / cPeak - halfSpan) / sPeak);
    const bowAmp = maxBow * vertOpen;

    for (let i = 0; i <= N; i++) {
      const phi = (i / N) * Math.PI;
      const cPhi = Math.cos(phi);
      const sPhi = Math.sin(phi);
      const s2Phi = Math.sin(2 * phi);
      const baseY = tipLY + (tipRY - tipLY) * ((1 - cPhi) * 0.5);

      let x, y;
      if (isPairedSideSwing) {
        const dir = flipX ? -1 : 1;
        // 舒展八字侧甩 ∞ 花瓣弧：去发卡窄夹感，借离心力在体侧甩开约 90px 宽幅灵动斜向 ∞ 绳圈！
        const lateralRibbon = dir * 68 * Math.pow(sPhi, 0.80) + 34 * dir * s2Phi;
        const dx = -cPhi * halfSpan + lateralRibbon;
        x = cxRope + dx;
        y = baseY + (midTargetY - tipMidY) * Math.pow(sPhi, 1.05) - 36 * dir * s2Phi;
      } else {
        const cShape = Math.sign(cPhi) * Math.pow(Math.abs(cPhi), pExp);
        const dx = -cShape * (halfSpan + bowAmp * Math.pow(sPhi, sExp));
        x = cxRope + dx;
        let rawY = baseY + (midTargetY - tipMidY) * Math.pow(sPhi, 1.16);
        if ((!this.showcasePreview || this.showcaseTrick) && rawY > groundY + 2) {
          rawY = (groundY + 2) + (rawY - (groundY + 2)) * 0.32;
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
      const th = FEVER_THEMES[this.skinKey] || FEVER_THEMES.classic;
      const sk = ROPE_SKINS[this.skinKey] || ROPE_SKINS.classic;
      return { stroke: th.ropeStroke, glow: th.ropeGlow, width: Math.max(4.0, sk.width) };
    }
    if (this.ropeMode === 'hayabusa') return { stroke: '#FF66C4', glow: 'rgba(255, 214, 102, 0.88)', width: 4.2 };
    if (this.ropeMode === 'crisscross') return { stroke: '#FF6EC7', glow: 'rgba(0, 245, 212, 0.85)', width: 3.9 };
    if (this.ropeMode === 'double') return { stroke: '#FFD166', glow: 'rgba(255, 196, 0, 0.88)', width: 4.0 };
    if (this.ropeMode === 'feint')  return { stroke: '#D08BFF', glow: 'rgba(199, 125, 255, 0.85)', width: 3.9 };
    const sk = ROPE_SKINS[this.skinKey] || ROPE_SKINS.classic;
    return { stroke: sk.color, glow: sk.glow, width: sk.width };
  }

  /** 第 1 层纤巧人体工学竞速手柄：位于原生手掌下方，精致修长不臃肿 */
  drawHandleBarrels(ctx, geom) {
    const drawBarrel = (fx, fy, ang) => {
      ctx.save();
      ctx.translate(fx, fy);
      ctx.rotate(ang);
      if (this.skinKey === 'scallion') {
        ctx.strokeStyle = '#C8B08A'; ctx.lineWidth = 1.4;
        for (const dy of [-2.2, 0, 2.2]) {
          ctx.beginPath(); ctx.moveTo(-10, dy); ctx.lineTo(-15, dy * 1.4); ctx.stroke();
        }
        ctx.fillStyle = '#FFFDF7'; ctx.strokeStyle = '#2B3A26'; ctx.lineWidth = 2.0;
        rr(ctx, -10, -3.5, 24, 7.0, 3.5); ctx.fill(); ctx.stroke();
      } else if (this.skinKey === 'ramen') {
        ctx.fillStyle = '#D93829'; ctx.strokeStyle = '#3B1814'; ctx.lineWidth = 1.8;
        rr(ctx, -11, -3.6, 25, 3.1, 1.5); ctx.fill(); ctx.stroke();
        rr(ctx, -11, 0.5, 25, 3.1, 1.5); ctx.fill(); ctx.stroke();
      } else if (this.skinKey === 'cable') {
        ctx.fillStyle = '#F8FAFC'; ctx.strokeStyle = '#1E293B'; ctx.lineWidth = 2.0;
        rr(ctx, -10, -3.8, 23, 7.6, 3.4); ctx.fill(); ctx.stroke();
      } else if (this.skinKey === 'laser') {
        ctx.fillStyle = '#334155'; ctx.strokeStyle = '#0F172A'; ctx.lineWidth = 2.0;
        rr(ctx, -11, -3.6, 25, 7.2, 3.2); ctx.fill(); ctx.stroke();
      } else {
        ctx.fillStyle = '#FF5E42'; ctx.strokeStyle = '#2B181E'; ctx.lineWidth = 2.0;
        rr(ctx, -10, -3.5, 24, 7.0, 3.5); ctx.fill(); ctx.stroke();
      }
      ctx.restore();
    };
    drawBarrel(geom.fistLX, geom.fistLY, geom.angL);
    drawBarrel(geom.fistRX, geom.fistRY, geom.angR);
  }

  /** 第 2 层手柄前端精密轴承嘴：从虎口外侧 (+10..+18px) 纤巧伸出，与细绳起点 (tipX, tipY) 0.00px 衔接 */
  drawHandleNozzles(ctx, geom) {
    const drawNozzle = (fx, fy, ang) => {
      ctx.save();
      ctx.translate(fx, fy);
      ctx.rotate(ang);
      if (this.skinKey === 'scallion') {
        ctx.fillStyle = '#DDF5B0'; ctx.strokeStyle = '#254222'; ctx.lineWidth = 1.8;
        rr(ctx, 10, -3.0, 8, 6.0, 2.8); ctx.fill(); ctx.stroke();
      } else if (this.skinKey === 'ramen') {
        ctx.fillStyle = '#FFD166'; ctx.strokeStyle = '#3B1814'; ctx.lineWidth = 1.6;
        rr(ctx, 10, -3.2, 7.5, 6.4, 2.0); ctx.fill(); ctx.stroke();
      } else if (this.skinKey === 'cable') {
        ctx.fillStyle = '#94A3B8'; ctx.strokeStyle = '#1E293B'; ctx.lineWidth = 1.8;
        rr(ctx, 10, -2.8, 8, 5.6, 1.8); ctx.fill(); ctx.stroke();
      } else if (this.skinKey === 'laser') {
        ctx.fillStyle = '#00F5D4'; ctx.strokeStyle = '#0F172A'; ctx.lineWidth = 1.8;
        rr(ctx, 10, -3.2, 8, 6.4, 2.4); ctx.fill(); ctx.stroke();
      } else {
        ctx.fillStyle = '#FFFDF7'; ctx.strokeStyle = '#2B181E'; ctx.lineWidth = 1.8;
        rr(ctx, 10, -3.0, 8, 6.0, 2.8); ctx.fill(); ctx.stroke();
      }
      ctx.restore();
    };
    drawNozzle(geom.fistLX, geom.fistLY, geom.angL);
    drawNozzle(geom.fistRX, geom.fistRY, geom.angR);
  }

  /** 球场地面纤细动态绳影 + 触地拍点自然高光抽痕（零人工几何靶圈，100% 拟真视觉卡点引导！） */
  drawRopeGroundShadow(ctx, geom) {
    if (!geom || !geom.pts) return;
    const { groundY, heroX } = GAME_CONFIG.anchors;
    const closeness = Math.max(0.12, (1 - geom.cosT) * 0.5);
    ctx.save();
    ctx.strokeStyle = `rgba(52, 34, 24, ${(0.08 + 0.22 * closeness).toFixed(3)})`;
    ctx.lineWidth = 2.2 + 2.8 * closeness;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i < geom.pts.length; i++) {
      const p = geom.pts[i];
      const sy = groundY + 6 + p.z * 14;
      if (i === 0) ctx.moveTo(p.x, sy);
      else ctx.lineTo(p.x, sy);
    }
    ctx.stroke();

    // 当绳弧贴近鞋底黄金拍点窗口 (uPhase ∈ [0.41..0.55]) 或刚完成一跳触发 whipFlashTimer 时，投手丘白线迸发一道武器色刀锋擦地光痕！
    const u = geom.phase || 0;
    const beatSnap = (u >= 0.41 && u <= 0.56) ? Math.sin(((u - 0.41) / 0.15) * Math.PI) : 0;
    const flashK = Math.max(beatSnap * 0.72, Math.min(1, (this.whipFlashTimer || 0) / 0.18));
    if (flashK > 0.04 && (this.running || this.attractMode || this.showcaseTrick) && this.spotlightBlend < 0.75) {
      const wCol = this._weaponAccentColor();
      const hw = 86 + 74 * flashK;
      const cx = heroX + (this.heroSlideX || 0) * 0.6;
      const gy = groundY + 7;
      ctx.globalAlpha = flashK * 0.68;
      ctx.strokeStyle = wCol;
      ctx.lineWidth = 3.2 + 3.4 * flashK;
      ctx.beginPath();
      ctx.moveTo(cx - hw, gy);
      ctx.quadraticCurveTo(cx, gy + 7, cx + hw, gy);
      ctx.stroke();
      ctx.strokeStyle = '#FFFDF5';
      ctx.lineWidth = 1.6 + 1.4 * flashK;
      ctx.stroke();
    }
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
    // 真实 4~5mm 纤细竞速钢丝/PVC 绳比例：克制景深系数，彻底告别粗水管感，靠高速空气残影体现破风感！
    const persp = geom.isFront ? (1 + 0.14 * Math.max(0, geom.sinT)) : (0.82 + 0.06 * geom.sinT);
    const mainW = pal.width * persp;
    // 夜祭追光盲跳态：绳芯隐去至 20% 幻影微光，考验听觉与肌肉记忆！
    const spotFade = this.spotlightBlend > 0.02 ? Math.max(0.20, 1 - 0.80 * this.spotlightBlend) : 1.0;

    ctx.save();
    ctx.globalAlpha *= spotFade;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // 1) 轻盈半透明高速挥绳扇形空气残影
    if (this._ropeHistLen > 1 && (this.running || this.attractMode || (this.showcasePreview && this.showcaseTrick))) {
      for (let i = 0; i < this._ropeHistLen - 1; i++) {
        const h = this.ropeHistory[(this._ropeHistNext + i) % this._ropeHistLen];
        if (!h || !h.pts || h.isFront !== geom.isFront) continue;
        const ratio = (i + 1) / this._ropeHistLen;
        ctx.save();
        ctx.globalAlpha = ratio * 0.16;
        ctx.strokeStyle = pal.stroke;
        ctx.lineWidth = Math.max(1.2, mainW * (0.42 + 0.36 * ratio));
        this._strokeRopePts(ctx, h.pts);
        ctx.restore();
      }
    }

    const isRamen = this.skinKey === 'ramen' && (this.ropeMode === 'normal' || this.isFever);
    // 2) 纤薄微光晕边（仅 +3.2px 柔和空气光晕，绝不膨胀成粗管）
    ctx.save();
    ctx.globalAlpha = (this.isFever || this.ropeMode !== 'normal') ? 0.32 : (isRamen ? 0.14 : 0.18);
    ctx.strokeStyle = pal.glow;
    ctx.lineWidth = mainW + (this.isFever ? 4.2 : 3.2);
    this._strokeRopePts(ctx, geom.pts);
    ctx.restore();

    // 3) 纤细高锐度日系赛璐璐主绳芯（零 CanvasGradient 分配，Fever 暴走时刻保留大葱翠茎 / 拉面双金丝特征！）
    if (this.skinKey === 'scallion' && (this.ropeMode === 'normal' || this.isFever)) {
      ctx.strokeStyle = 'rgba(24, 58, 26, 0.78)';
      ctx.lineWidth = mainW + 1.8;
      this._strokeRopePts(ctx, geom.pts);
      ctx.strokeStyle = '#38C958';
      ctx.lineWidth = mainW;
      this._strokeRopePts(ctx, geom.pts);
      ctx.strokeStyle = '#D9F99D';
      ctx.lineWidth = Math.max(1.4, mainW * 0.56);
      this._strokeRopePts(ctx, geom.pts);
    } else if (isRamen) {
      for (const [off, col, wMul] of [[0, 'rgba(92, 48, 12, 0.72)', 1.05], [-1.5, '#FFC233', 0.46], [1.5, '#FFF099', 0.46]]) {
        ctx.strokeStyle = col;
        ctx.lineWidth = Math.max(1.3, mainW * wMul);
        this._strokeRopePts(ctx, geom.pts, off);
      }
    } else {
      ctx.strokeStyle = 'rgba(24, 20, 38, 0.68)';
      ctx.lineWidth = mainW + 1.7;
      this._strokeRopePts(ctx, geom.pts);
      ctx.strokeStyle = pal.stroke;
      ctx.lineWidth = mainW;
      this._strokeRopePts(ctx, geom.pts);
    }

    // 4) 1.2px 极细高光丝芯
    if (!isRamen) {
      ctx.strokeStyle = 'rgba(255,255,255,0.92)';
      ctx.lineWidth = Math.max(1.15, mainW * 0.34);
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

  /** 绘制 5 款武器完全不同的 Fever 暴走专属舞台世界（纯赛璐璐分层矢量与放射光束，零离屏 Canvas、零逐帧渐变分配！） */
  drawFeverWeaponStage(ctx, W, H, nowMs, beatPulse, alpha) {
    if (alpha <= 0.01) return;
    const sk = this.skinKey || 'classic';
    const th = FEVER_THEMES[sk] || FEVER_THEMES.classic;
    const groundY = this.groundY;
    const horizonY = Math.max(520, groundY - 235);
    const t = nowMs * 0.001;
    const baseA = Math.min(1, alpha);

    ctx.save();
    ctx.globalAlpha = baseA;

    // A) 武器专属赛璐璐分层天幕与庆典放射光芒（无 CanvasGradient，彻底杜绝原生 2D 宿主透明度继承与 GC）
    const y1 = Math.round(H * 0.17);
    const y2 = Math.round(H * 0.42);
    const y3 = Math.max(y2 + 60, horizonY);
    const y4 = Math.min(H, groundY + 34);
    ctx.fillStyle = th.skyTop;
    ctx.fillRect(0, 0, W, y1);
    ctx.fillStyle = th.skyMid;
    ctx.fillRect(0, y1, W, y2 - y1);
    ctx.fillStyle = th.skyLower || th.skyMid;
    ctx.fillRect(0, y2, W, y3 - y2);
    ctx.fillStyle = th.moundTint;
    ctx.fillRect(0, y3, W, Math.max(0, y4 - y3));
    if (H > y4) {
      ctx.fillStyle = 'rgba(10, 10, 20, 0.28)';
      ctx.fillRect(0, y4, W, H - y4);
    }

    // 14 束日系庆典放射光芒（单次路径合并填充）
    ctx.save();
    ctx.translate(W * 0.5, horizonY + 18);
    ctx.fillStyle = th.rayColor;
    const rayR = Math.max(W, H) * 0.92;
    ctx.beginPath();
    for (let i = 0; i < 14; i++) {
      const a0 = (i / 14) * Math.PI * 2;
      const a1 = a0 + (Math.PI / 14) * 0.72;
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a0) * rayR, Math.sin(a0) * rayR);
      ctx.lineTo(Math.cos(a1) * rayR, Math.sin(a1) * rayR);
      ctx.closePath();
    }
    ctx.fill();
    ctx.restore();

    // 地平线多层同心柔光晕
    ctx.fillStyle = th.horizon;
    for (const [rx, ry, ga] of [[W * 0.56, 210, 0.22], [W * 0.40, 145, 0.24], [W * 0.25, 92, 0.22]]) {
      ctx.globalAlpha = baseA * ga;
      ctx.beginPath();
      ctx.ellipse(W * 0.5, horizonY + 18, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = baseA;

    // B) 左右球场灯塔踩拍摇摆探照光束
    for (const [side, bx, col] of [[-1, 56, th.beamA], [1, W - 56, th.beamB]]) {
      const sway = Math.sin(t * 2.4 + (side < 0 ? 0 : 1.7)) * 0.22;
      const ang = (side < 0 ? 0.62 : Math.PI - 0.62) + sway;
      const spread = 0.17 + 0.05 * beatPulse;
      const len = H * 0.85;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(bx, 180);
      ctx.lineTo(bx + Math.cos(ang - spread) * len, 180 + Math.sin(ang - spread) * len);
      ctx.lineTo(bx + Math.cos(ang + spread) * len, 180 + Math.sin(ang + spread) * len);
      ctx.closePath();
      ctx.fill();
    }

    // C) 按武器定制标志性动态舞台美术元素（全部避开主角脸部中轴，环绕成沉浸式庆典奇观！）
    if (sk === 'scallion') {
      // 【山东大葱 · 翡翠葱浪丰收祭】：漫天漂浮旋转的赛璐璐Q版大葱 + 翠玉丰收星叶！
      const slots = [
        [88, 360, 0.92, -0.35], [662, 345, 0.96, 0.42],
        [68, 560, 1.05, 0.28],  [684, 548, 1.02, -0.32],
        [118, 760, 0.88, -0.52],[636, 742, 0.90, 0.48],
        [195, 315, 0.78, 0.22], [556, 310, 0.80, -0.25],
      ];
      for (let i = 0; i < slots.length; i++) {
        const [bx, by, sc, baseRot] = slots[i];
        const driftY = ((by - t * (52 + (i % 3) * 14)) % 560 + 560) % 560 + 250;
        const driftX = bx + Math.sin(t * 2.1 + i * 1.3) * 16;
        const rot = baseRot + Math.sin(t * 1.8 + i) * 0.28;
        ctx.save();
        ctx.translate(driftX, driftY);
        ctx.rotate(rot);
        ctx.scale(sc * (1 + 0.06 * beatPulse), sc * (1 + 0.06 * beatPulse));
        // 葱须 + 莹白葱茎 + 赛璐璐翠绿分叉双葱叶
        ctx.strokeStyle = '#D9C39E'; ctx.lineWidth = 1.8;
        for (const rx of [-4, 0, 4]) { ctx.beginPath(); ctx.moveTo(rx, 24); ctx.lineTo(rx * 1.5, 32); ctx.stroke(); }
        ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.strokeStyle = '#15381B'; ctx.lineWidth = 12;
        ctx.beginPath(); ctx.moveTo(0, 23); ctx.lineTo(0, -4); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, -2); ctx.quadraticCurveTo(-9, -18, -14, -32); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, -2); ctx.quadraticCurveTo(9, -20, 13, -35); ctx.stroke();
        ctx.strokeStyle = '#FFFDF5'; ctx.lineWidth = 7.6;
        ctx.beginPath(); ctx.moveTo(0, 23); ctx.lineTo(0, 2); ctx.stroke();
        ctx.strokeStyle = '#46D165'; ctx.lineWidth = 7.2;
        ctx.beginPath(); ctx.moveTo(0, 3); ctx.quadraticCurveTo(-9, -18, -14, -32); ctx.stroke();
        ctx.strokeStyle = '#8CE96A'; ctx.lineWidth = 6.8;
        ctx.beginPath(); ctx.moveTo(0, 3); ctx.quadraticCurveTo(9, -20, 13, -35); ctx.stroke();
        ctx.restore();
      }
    } else if (sk === 'ramen') {
      // 【兰州拉面 · 深夜屋台热汤金浪祭】：天幕横挂 7 盏暖光摇曳红金屋台纸灯笼 + 升腾金汤热气 + 漂浮鸣门卷鱼板(🍥)！
      // 1) 升腾金汤蒸汽飘带
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 224, 150, 0.24)';
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      for (const sx of [95, 205, 545, 655]) {
        const phaseOff = t * 2.2 + sx * 0.02;
        ctx.beginPath();
        for (let step = 0; step <= 10; step++) {
          const py = horizonY + 80 - step * 44;
          const px = sx + Math.sin(phaseOff + step * 0.65) * 22;
          if (step === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }
      ctx.restore();

      // 2) 天幕弧形红金祭典灯笼串（悬于 y≈290..346，完美避开顶部计分板与角色头顶）
      ctx.save();
      const yL = 286, yMid = 344;
      ctx.strokeStyle = '#3A1512'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(24, yL); ctx.quadraticCurveTo(W * 0.5, yMid + 26, W - 24, yL); ctx.stroke();
      for (let i = 0; i < 7; i++) {
        const u = (i + 0.5) / 7;
        const lx = 24 + (W - 48) * u;
        const cordY = (1 - u) * (1 - u) * yL + 2 * (1 - u) * u * (yMid + 26) + u * u * yL;
        const swing = Math.sin(t * 3.2 + i * 0.8) * (0.09 + 0.04 * beatPulse);
        ctx.save();
        ctx.translate(lx, cordY);
        ctx.rotate(swing);
        // 灯笼暖光外晕
        ctx.fillStyle = `rgba(255, 196, 77, ${(0.24 + 0.12 * beatPulse).toFixed(2)})`;
        ctx.beginPath(); ctx.arc(0, 26, 36, 0, Math.PI * 2); ctx.fill();
        // 灯体
        ctx.fillStyle = i % 2 === 0 ? '#E63946' : '#FF7B00';
        ctx.strokeStyle = '#2B100E'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.ellipse(0, 26, 20, 24, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        // 灯芯高光与金箍
        ctx.fillStyle = '#FFE680';
        ctx.beginPath(); ctx.ellipse(0, 26, 9, 14, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#FFD166';
        rr(ctx, -11, 0, 22, 6, 3); ctx.fill(); ctx.stroke();
        rr(ctx, -10, 47, 20, 6, 3); ctx.fill(); ctx.stroke();
        ctx.restore();
      }
      ctx.restore();

      // 3) 两侧漂浮可爱鸣门卷鱼板 (🍥 白底粉漩涡)
      const narutoSlots = [[82, 470], [668, 455], [72, 690], [678, 675], [132, 850], [618, 835]];
      for (let i = 0; i < narutoSlots.length; i++) {
        const [nx0, ny0] = narutoSlots[i];
        const ny = ((ny0 - t * (48 + i * 6)) % 520 + 520) % 520 + 380;
        const nx = nx0 + Math.sin(t * 2.0 + i) * 14;
        ctx.save();
        ctx.translate(nx, ny);
        ctx.rotate(t * (i % 2 === 0 ? 1.4 : -1.4));
        ctx.fillStyle = '#FFFDF9'; ctx.strokeStyle = '#4A1E1B'; ctx.lineWidth = 2.6;
        ctx.beginPath();
        for (let k = 0; k < 16; k++) {
          const r = k % 2 === 0 ? 22 : 18.5;
          const a = (k / 16) * Math.PI * 2;
          if (k === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath(); ctx.fill(); ctx.stroke();
        // 粉色螺旋纹
        ctx.strokeStyle = '#FF5CA8'; ctx.lineWidth = 3.2; ctx.lineCap = 'round';
        ctx.beginPath();
        for (let s = 0; s <= 22; s++) {
          const ang = s * 0.42;
          const rad = 1.8 + s * 0.52;
          if (s === 0) ctx.moveTo(rad, 0);
          else ctx.lineTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
        }
        ctx.stroke();
        ctx.restore();
      }
    } else if (sk === 'cable') {
      // 【120W 闪充线 · 氮化镓超能电弧场】：两侧天幕高能霹雳锯齿闪电（去除角色身后的同心圆环，保持中央画面纯净）！
      const bolts = [
        [[92, 265], [126, 345], [88, 362], [134, 465], [96, 482], [142, 585]],
        [[658, 255], [622, 338], [662, 356], [614, 458], [652, 476], [608, 578]],
        [[64, 620], [104, 695], [74, 712], [116, 795]],
        [[686, 615], [646, 690], [676, 708], [634, 792]],
      ];
      const boltGlow = 0.55 + 0.45 * beatPulse;
      ctx.save();
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      for (let b = 0; b < bolts.length; b++) {
        const pts = bolts[b];
        const jx = Math.sin(t * 18 + b * 2.1) * 4;
        ctx.strokeStyle = `rgba(255, 62, 157, ${(0.52 * boltGlow).toFixed(2)})`;
        ctx.lineWidth = 10;
        ctx.beginPath();
        pts.forEach(([px, py], idx) => { if (idx === 0) ctx.moveTo(px + jx, py); else ctx.lineTo(px - jx * (idx % 2), py); });
        ctx.stroke();
        ctx.strokeStyle = '#FFE66D';
        ctx.lineWidth = 3.6;
        ctx.stroke();
      }
      ctx.restore();
    } else if (sk === 'laser') {
      // 【赛博光剑 · 星际全息矩阵】：随当前段落 BPM 滚涌的 3D 透视霓虹激光网格地面 + 悬浮全息菱形晶核！
      ctx.save();
      const gridTop = horizonY + 38;
      ctx.strokeStyle = 'rgba(0, 245, 212, 0.30)';
      ctx.lineWidth = 2;
      for (let k = -6; k <= 6; k++) {
        ctx.beginPath();
        ctx.moveTo(W * 0.5 + k * 28, gridTop);
        ctx.lineTo(W * 0.5 + k * 155, H);
        ctx.stroke();
      }
      const scroll = (t * (this.bpm / 60)) % 1; // 与当前段落 BPM 同步推进！
      for (let row = 0; row < 7; row++) {
        const u = (row + scroll) / 7;
        const gy = gridTop + Math.pow(u, 1.85) * (H - gridTop);
        ctx.strokeStyle = `rgba(0, 229, 255, ${(0.14 + 0.32 * u).toFixed(2)})`;
        ctx.lineWidth = 1.5 + 2.2 * u;
        ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(W, gy); ctx.stroke();
      }
      // 天幕全息能量菱形棱镜
      for (const [dx, dy, sz] of [[86, 380, 24], [664, 370, 26], [74, 610, 20], [676, 595, 22], [156, 310, 17], [594, 306, 17]]) {
        const bob = Math.sin(t * 2.6 + dx) * 12;
        ctx.save();
        ctx.translate(dx, dy + bob);
        ctx.scale(0.75 + 0.25 * Math.sin(t * 3 + dy), 1);
        ctx.fillStyle = 'rgba(0, 245, 212, 0.26)';
        ctx.strokeStyle = '#80FFEA'; ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(0, -sz); ctx.lineTo(sz * 0.72, 0); ctx.lineTo(0, sz); ctx.lineTo(-sz * 0.72, 0);
        ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    } else {
      // 【竞速跳绳 · 甲子园黄金烟花夏祭】：两侧升腾冠军金星光尘
      for (let i = 0; i < 8; i++) {
        const sx = i % 2 === 0 ? (68 + (i * 23) % 110) : (W - 68 - (i * 29) % 110);
        const sy = ((760 - t * (55 + i * 7) - i * 85) % 520 + 520) % 520 + 270;
        const r = (9 + (i % 3) * 3) * (1 + 0.15 * beatPulse);
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(t * 1.5 + i);
        ctx.fillStyle = i % 2 === 0 ? '#FFE66D' : '#80FFEA';
        ctx.beginPath();
        for (let k = 0; k < 8; k++) {
          const rad = k % 2 === 0 ? r : r * 0.36;
          const a = (k * Math.PI) / 4;
          if (k === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
          else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
        }
        ctx.closePath(); ctx.fill();
        ctx.restore();
      }
    }

    ctx.restore();
  }

  /** v3 夜祭追光盲跳 (第 39..42 跳)：球场暗转帷幕 + 聚焦看板娘 C 位的金青舞台追光灯束！ */
  drawSpotlightStageCurtain(ctx, W, H, focusX) {
    if (this.spotlightBlend <= 0.01) return;
    const a = Math.min(1, this.spotlightBlend);
    const { groundY } = GAME_CONFIG.anchors;
    ctx.save();
    ctx.fillStyle = `rgba(5, 7, 22, ${(0.76 * a).toFixed(3)})`;
    ctx.fillRect(0, 0, W, H);

    // 垂直双层剧场聚光锥（零 CanvasGradient，内外双色梯形光束打亮投手丘主角脚下）
    ctx.fillStyle = `rgba(128, 255, 234, ${(0.14 * a).toFixed(3)})`;
    ctx.beginPath();
    ctx.moveTo(focusX - 54, 0);
    ctx.lineTo(focusX + 54, 0);
    ctx.lineTo(focusX + 190, groundY + 36);
    ctx.lineTo(focusX - 190, groundY + 36);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = `rgba(255, 236, 153, ${(0.13 * a).toFixed(3)})`;
    ctx.beginPath();
    ctx.moveTo(focusX - 28, 0);
    ctx.lineTo(focusX + 28, 0);
    ctx.lineTo(focusX + 122, groundY + 36);
    ctx.lineTo(focusX - 122, groundY + 36);
    ctx.closePath();
    ctx.fill();

    // 脚下金色追光舞台光斑
    ctx.fillStyle = `rgba(255, 236, 153, ${(0.20 * a).toFixed(3)})`;
    ctx.beginPath();
    ctx.ellipse(focusX, groundY + 8, 172, 34, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /** v3 音速狂飙 (Turbo Dash Overdrive)：左右屏幕热血动漫速度线 + 武器色主角高速残影分身！ */
  drawTurboDashVfx(ctx, W, H, sheetImg, poseIdx, flipX, drawHeroX, drawHeroY, heroDrawSize, def, meta, nowMs) {
    const k = Math.max(this.feverBlend, Math.min(1, (this.turboAfterimageTimer || 0) / 0.34));
    if (k <= 0.04) return;
    const th = FEVER_THEMES[this.skinKey] || FEVER_THEMES.classic;
    const t = nowMs * 0.001;

    // 1) 屏幕两侧高速动漫破风速度线（绝不遮挡中央人物）
    ctx.save();
    ctx.strokeStyle = th.accent;
    ctx.globalAlpha = 0.28 * k;
    for (let i = 0; i < 10; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const lx = side < 0 ? (18 + (i * 19) % 74) : (W - 18 - (i * 23) % 74);
      const ly = ((t * (1450 + i * 110) + i * 190) % (H + 260)) - 130;
      const len = 110 + (i % 3) * 55;
      ctx.lineWidth = 2.2 + (i % 2) * 1.4;
      ctx.beginPath();
      ctx.moveTo(lx, ly);
      ctx.lineTo(lx, ly + len);
      ctx.stroke();
    }
    ctx.restore();

    // 2) 主角动作霓虹残影分身
    if (sheetImg && !this.feedSafe && (this.turboAfterimageTimer > 0.01 || this.isFever)) {
      const dir = this.shuffleDir || 1;
      for (const [idx, lagX, lagY, alpha] of [[1, -dir * 28, 12, 0.24 * k], [2, -dir * 52, 24, 0.13 * k]]) {
        ctx.save();
        ctx.globalAlpha = alpha;
        drawHeroPose(ctx, sheetImg, poseIdx, drawHeroX + lagX, drawHeroY + lagY, heroDrawSize * (1 - idx * 0.015), {
          footRatio: meta.footRatio,
          flipX,
          sx: def.sx, sy: def.sy, tilt: def.tilt,
          static: true,
          timeSec: t,
        });
        ctx.restore();
      }
    }
  }

  /** v3 Kenta Cho 风险诱惑高空节拍星 (Sky Star)：悬于头顶高跳顶点，卡准 PERFECT 或二段跳即可顶碎夺星！ */
  drawSkyStar(ctx, nowMs) {
    const st = this.skyStar;
    if (!st || st.grabbed || this.isFever) return;
    const t = nowMs * 0.001;
    const bob = Math.sin(t * 7.5) * 8;
    const pulse = 1 + 0.10 * Math.sin(t * 11.0);
    const sx = st.x;
    const sy = st.y + bob;

    ctx.save();
    ctx.translate(sx, sy);
    ctx.scale(pulse, pulse);

    // 柔金呼吸光晕（纯矢量多层半透明圆，零 shadowBlur！）
    ctx.fillStyle = 'rgba(255, 230, 109, 0.22)';
    ctx.beginPath(); ctx.arc(0, 0, 44, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(0, 245, 212, 0.20)';
    ctx.beginPath(); ctx.arc(0, 0, 31, 0, Math.PI * 2); ctx.fill();

    // 旋转八芒黄金节拍星
    ctx.save();
    ctx.rotate(Math.sin(t * 3.5) * 0.22);
    ctx.fillStyle = '#FFE66D';
    ctx.strokeStyle = '#3B1D0A';
    ctx.lineWidth = 4.2;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? 28 : 12;
      const a = (i * Math.PI) / 5 - Math.PI * 0.5;
      if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#FFFDF5';
    ctx.beginPath(); ctx.arc(-5, -6, 5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    // 右侧 +3⚡ 角标胶囊
    ctx.fillStyle = 'rgba(20, 16, 38, 0.90)';
    rr(ctx, 22, -16, 68, 28, 14); ctx.fill();
    ctx.strokeStyle = '#FFE66D'; ctx.lineWidth = 2.2;
    rr(ctx, 22, -16, 68, 28, 14); ctx.stroke();
    ctx.font = '900 17px "Avenir Next","PingFang SC",system-ui,sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#FFE66D';
    ctx.fillText('+3⚡', 56, -1);
    ctx.restore();
  }

  /** v3 好友战书破防墓碑 (?foe=)：立在投手丘右翼，接近时瑟瑟发抖，超越瞬间炸飞处刑！ */
  drawRivalTombstone(ctx, nowMs) {
    if (this.feedSafe || !this.rivalFoe) return;
    const foe = this.rivalFoe;
    const diff = foe.clears - this.paceClears;
    const showInShowcase = this.showcasePreview && !this.running;
    const showInRun = this.running && ((!this.rivalCrushed && diff <= 14) || this.rivalCrushAnimTimer > 0);
    if (!showInShowcase && !showInRun) return;

    const crushK = this.rivalCrushed ? Math.max(0, 1 - (this.rivalCrushAnimTimer / 1.25)) : 0;
    if (this.rivalCrushed && (this.rivalCrushAnimTimer <= 0 || this.paceClears > foe.clears + 3)) return;

    const sk = ROPE_SKINS[foe.skinKey] || ROPE_SKINS.scallion;
    const tremble = (this.running && !this.rivalCrushed && diff <= 4)
      ? Math.sin(nowMs * 0.065) * (5 - Math.max(0, diff)) * 1.4
      : 0;
    const baseX = 632 + tremble + crushK * 115;
    const baseY = this.groundY - 12 - Math.sin(crushK * Math.PI) * 140 + crushK * crushK * 90;
    const rot = this.rivalCrushed ? crushK * 1.45 : 0.06;
    const alpha = this.rivalCrushed ? Math.max(0, 1 - crushK) : 0.96;
    const label = this.callbacks.getText ? this.callbacks.getText('foeTombLabel', foe.clears) : `${foe.clears}跳 破防地`;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(baseX, baseY);
    ctx.rotate(rot);

    // 地面小阴影
    if (!this.rivalCrushed) {
      ctx.fillStyle = 'rgba(42, 24, 20, 0.28)';
      ctx.beginPath(); ctx.ellipse(0, 6, 46, 11, 0, 0, Math.PI * 2); ctx.fill();
    }

    // Q版日式甲子园木桩战书碑
    ctx.fillStyle = '#3B2820';
    ctx.strokeStyle = '#1E1410';
    ctx.lineWidth = 3.5;
    rr(ctx, -40, -92, 80, 94, 26);
    ctx.fill(); ctx.stroke();

    ctx.fillStyle = '#F3ECE4';
    rr(ctx, -34, -86, 68, 82, 22);
    ctx.fill();

    // 绑在碑顶的好友武器色头带结
    ctx.fillStyle = sk.color || '#5CE07A';
    ctx.fillRect(-34, -64, 68, 13);

    ctx.font = '900 20px "PingFang SC","Hiragino Sans",system-ui,sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#D93829';
    ctx.fillText('⚔️', 0, -74);

    ctx.font = '900 15px "PingFang SC","Hiragino Sans",system-ui,sans-serif';
    ctx.fillStyle = '#2B1D19';
    ctx.fillText(label, 0, -34, 62);
    ctx.restore();
  }

  /** 局内实时连击火焰节拍计数器 (Combo >= 2 激活)：每跳Q弹爆发，随连击段位进化霓虹火焰色！ */
  drawLiveComboStreak(ctx, nowMs) {
    if (!this.running || this.combo < 2) return;
    const punch = this.comboPunchTimer > 0 ? Math.sin((this.comboPunchTimer / 0.22) * Math.PI) : 0;
    const sc = 1 + 0.26 * punch;
    const cx = 122;
    const cy = this.groundY - GAME_CONFIG.anchors.heroDrawSize * 0.56;

    let mainCol = '#80FFEA', subCol = '#00E5FF', tag = 'COMBO!';
    if (this.combo >= 50) {
      mainCol = '#FFF4B8'; subCol = '#FF4D9D'; tag = '👑 GODLIKE!';
    } else if (this.combo >= 25) {
      mainCol = '#FFB8EC'; subCol = '#FF4FA3'; tag = '⚡ BLAZE!';
    } else if (this.combo >= 10) {
      mainCol = '#FFE66D'; subCol = '#FF8800'; tag = '🔥 HOT!';
    }

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.06 + 0.03 * Math.sin(nowMs * 0.008));
    ctx.scale(sc, sc);

    // 半透明斜切能量底板
    ctx.fillStyle = 'rgba(16, 14, 34, 0.78)';
    rr(ctx, -74, -44, 148, 76, 22); ctx.fill();
    ctx.strokeStyle = subCol;
    ctx.lineWidth = 2.6;
    rr(ctx, -74, -44, 148, 76, 22); ctx.stroke();

    ctx.font = 'italic 900 42px "Avenir Next","PingFang SC",system-ui,sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#1B1429';
    ctx.lineWidth = 8;
    const numTxt = `×${this.combo}`;
    ctx.strokeText(numTxt, 0, 2);
    ctx.fillStyle = '#FFFDF5';
    ctx.fillText(numTxt, 0, 0);
    ctx.fillStyle = mainCol;
    ctx.fillText(numTxt, 0, 3);

    ctx.font = '900 15px "Avenir Next","PingFang SC",system-ui,sans-serif';
    ctx.fillStyle = mainCol;
    ctx.fillText(tag, 0, 23);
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
    const hasLiveBeat = this.running || this.attractMode || Boolean(this.showcaseTrick) || (this.beatBobY > 0.05);
    const beatPulse = hasLiveBeat ? Math.pow(Math.max(0, 1 - Math.abs(((this.phase % 1) + 1) % 1 - 0.5) * 4), 2) : 0;

    ctx.save();
    if (Math.abs(this.cameraZoom - 1.0) > 0.0005 || this.shakePower > 0) {
      const focusX = heroX + (this.shakePower > 0 ? (Math.random() - 0.5) * this.shakePower : 0);
      const focusY = groundY - heroDrawSize * 0.45 + (this.shakePower > 0 ? (Math.random() - 0.5) * this.shakePower : 0);
      ctx.translate(focusX, focusY);
      ctx.scale(this.cameraZoom, this.cameraZoom);
      ctx.translate(-heroX, -(groundY - heroDrawSize * 0.45));
    }

    // 1) 近景舞台背景（随 BPM 踩拍轻微呼吸；Stage 3 切入烟花夜景；Fever 暴走时刻按当前装备武器切换 5 套专属奇观主题舞台！）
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
    if (this.feverBlend > 0.01) {
      this.drawFeverWeaponStage(ctx, W, H, nowMs, beatPulse, this.feverBlend);
    }
    ctx.restore();

    // 2) 夜祭追光盲跳暗幕聚光锥（置于主角背后，让主角在追光灯下熠熠生辉！）+ 好友战书墓碑 + 角色脚底接触软阴影
    const sheetImg = this.assets.heroes[this.heroId] || this.assets.heroes.girl;
    const def = this.computeHeroDeform();
    const meta = HERO_ANCHOR_META[this.heroId] || HERO_ANCHOR_META.girl;
    const drawHeroX = heroX + (this.heroSlideX || 0) + def.jitterX;
    const drawHeroY = groundY + this.heroYOffset + (this.isAirborne ? 0 : (this.beatBobY || 0));

    if (this.spotlightBlend > 0.01) {
      this.drawSpotlightStageCurtain(ctx, W, H, drawHeroX);
    }
    this.drawRivalTombstone(ctx, nowMs);

    {
      const jumpRatio = Math.max(0.32, 1 - Math.abs(this.heroYOffset) / 260);
      ctx.save();
      for (const [scaleK, alphaK] of [[1.00, 0.10], [0.72, 0.12], [0.44, 0.14]]) {
        ctx.fillStyle = `rgba(68, 38, 32, ${(alphaK * jumpRatio).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(drawHeroX, groundY + 4, 118 * jumpRatio * scaleK, 28 * jumpRatio * scaleK, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // 踏地/绳擦地自然尘烟微粒（彻底告别任何人工几何椭圆圆环！）
      for (const sw of this.shockwaves) {
        const a = Math.max(0, sw.life / sw.maxLife);
        const k = 1 - a;
        ctx.save();
        ctx.fillStyle = `rgba(245, 232, 212, ${(a * 0.38).toFixed(3)})`;
        for (const side of [-1, 1]) {
          const px = sw.x + side * (32 + k * 64);
          const py = sw.y - k * 10;
          const rPuff = (9 + (1 - a) * 11) * a + 3;
          ctx.beginPath();
          ctx.arc(px, py, rPuff, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.arc(px - side * 16, py + 4, rPuff * 0.68, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    // 3) 计算真人低手正握 3D 跳绳几何（含真人双臂腰前交叉 Pose 2 / 左右交替并腕八字侧甩 Pose 3 / 勾脚鬼步跳 Pose 1）
    const visPhase = (this.ropePhase + (this.visualExtraSpin || 0)) % 1;
    const poseState = this.resolveActivePoseState(visPhase);
    const poseIdx = poseState.poseIdx;
    const activeFlipX = poseState.flipX;
    const showRope = (this.running || this.attractMode || (this.showcasePreview && this.heroUnlocked)) && poseIdx !== POSE_INDEX.ko;
    const ropeGeom = showRope ? this.computeSelfRopeGeometry(visPhase, nowMs) : null;
    if (ropeGeom) {
      this.drawRopeGroundShadow(ctx, ropeGeom);
      if (!ropeGeom.isFront) this.drawSelfSwingRope(ctx, ropeGeom);
      this.drawHandleBarrels(ctx, ropeGeom);
    }

    // 3.8) 音速狂飙边缘速度线与角色霓虹残影分身
    this.drawTurboDashVfx(ctx, W, H, sheetImg, poseIdx, ropeGeom ? ropeGeom.flipX : activeFlipX, drawHeroX, drawHeroY, heroDrawSize, def, meta, nowMs);

    // 4) 近景 C 位日系二次元角色（未解锁隐藏角色采用预烘焙双列剪影图 + 矢量问号，零运行时离屏画布！）
    if (!this.heroUnlocked && this.showcasePreview) {
      const silSheet = this.assets.images.secretSil;
      if (silSheet) {
        drawHeroPose(ctx, silSheet, this.heroId === 'panda' ? 0 : 1, heroX, groundY, heroDrawSize, {
          cols: 2, rows: 1, footRatio: meta.footRatio, timeSec: nowMs / 1000,
        });
      }
      ctx.save();
      ctx.font = '900 116px "Avenir Next","PingFang SC",system-ui,sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(0, 245, 212, 0.88)';
      ctx.lineWidth = 10;
      const qY = groundY - heroDrawSize * 0.48;
      ctx.strokeText('?', heroX, qY);
      ctx.fillStyle = '#FFE66D';
      ctx.fillText('?', heroX, qY);
      ctx.restore();
    } else if (sheetImg) {
      drawHeroPose(ctx, sheetImg, poseIdx, drawHeroX, drawHeroY, heroDrawSize, {
        footRatio: meta.footRatio,
        flipX: ropeGeom ? ropeGeom.flipX : activeFlipX,
        sx: def.sx, sy: def.sy, tilt: def.tilt,
        static: false,
        timeSec: nowMs / 1000,
      });
    }

    // 5) 虎口外侧旋转轴承嘴 + 身前挥落跳绳 (phase < 0.50) + 头顶高空节拍星 + 连击火焰徽章
    if (ropeGeom) {
      this.drawHandleNozzles(ctx, ropeGeom);
      if (ropeGeom.isFront) this.drawSelfSwingRope(ctx, ropeGeom);
    }
    this.drawSkyStar(ctx, nowMs);
    this.drawLiveComboStreak(ctx, nowMs);

    // 6) 被打飞的潮玩配饰 + 粒子 + PERFECT 艺术字贴图爆发！
    this.drawFlyingProps(ctx);
    this._drawParticlesAndBursts(ctx);

    ctx.restore();

    // 7) 最后 1 命悬崖红框心跳氛围 & 命中边缘闪光（纯矢量多层边框，零全屏放射渐变！）
    if (this.running && this.hearts === 1) {
      const pulse = 0.08 + 0.06 * Math.sin(nowMs * 0.012);
      ctx.save();
      ctx.fillStyle = `rgba(255, 40, 80, ${pulse.toFixed(3)})`;
      ctx.fillRect(0, 0, W, 38);
      ctx.fillRect(0, H - 46, W, 46);
      ctx.fillRect(0, 38, 24, H - 84);
      ctx.fillRect(W - 24, 38, 24, H - 84);
      ctx.restore();
    }
    if (this.flashAlpha > 0.005) {
      ctx.save();
      ctx.globalAlpha = Math.min(0.32, this.flashAlpha * 0.42);
      ctx.fillStyle = this.flashColor;
      ctx.fillRect(0, 0, W, 34);
      ctx.fillRect(0, H - 34, W, 34);
      ctx.fillRect(0, 34, 22, H - 68);
      ctx.fillRect(W - 22, 34, 22, H - 68);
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

    // 全档位零底框街机高光判定徽章 (PERFECT! / GREAT! / SAFE! / CROSS! / DOUBLE! / HAYABUSA!! / BONK!!)
    const jb = this.judgeBadge || (this.perfectBurstTimer > 0
      ? { label: 'PERFECT!', cTop: '#FFFDF5', cMid: '#80FFEA', cBot: '#00E5FF', stars: true, timer: this.perfectBurstTimer, maxTimer: 0.52 }
      : null);
    if (jb && jb.timer > 0) {
      const k = 1 - jb.timer / Math.max(0.1, jb.maxTimer);
      const sc = k < 0.18 ? 0.58 + (k / 0.18) * 0.62 : 1.20 - (k - 0.18) * 0.24;
      const alpha = k < 0.68 ? 1 : Math.max(0, (1 - k) / 0.32);
      const py = Math.max(296, this.groundY - GAME_CONFIG.anchors.heroDrawSize * 0.88 - k * 26);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(375, py);
      ctx.scale(sc, sc);
      if (jb.stars) {
        ctx.fillStyle = '#FFE66D';
        for (const sxOff of [-136, 136]) {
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
      }
      const fSize = jb.label.length > 9 ? 40 : 46;
      ctx.font = `italic 900 ${fSize}px "Avenir Next","PingFang SC",system-ui,sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#19223A';
      ctx.lineWidth = 11;
      ctx.strokeText(jb.label, 0, 0);
      ctx.fillStyle = jb.cTop;
      ctx.fillText(jb.label, 0, -2);
      ctx.fillStyle = jb.cMid;
      ctx.fillText(jb.label, 0, 1);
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
