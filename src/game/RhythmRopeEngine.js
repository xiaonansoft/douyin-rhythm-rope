/**
 * 《节奏跳绳王》高爽感资产驱动核心引擎 (v2 Juicy Edition)
 *
 * 已修复与升级的核心点：
 * 1. 修复二次贝塞尔绳控制点算式 Bug (2*groundTouchY - centerHandY)，绳子最低点真正贴圆台鞋底扫过，并带自然3D重力弧度
 * 2. 修复 drawGroundGuides 多余 ctx.restore() 破坏变换栈导致震屏与推镜失效的 Bug
 * 3. 消除双 requestAnimationFrame 竞争闪烁：支持外部主循环统一调用 step(ts) -> render()
 * 4. 爆发式非对称弹射跳跃曲线 + 实时脚底锚点挤压拉伸 (Squash & Stretch) + 柴犬摇绳节拍律动
 * 5. 破风刀光扇面残影 (ropeHistory) + 5款魔性跳绳定制程序化渲染（拉面波浪、大葱青白段、激光光剑、快充线）
 * 6. 镜头节拍推镜 (Camera Beat Kick) + 贴地双层椭圆音爆环 + 四角星芒/彩带粒子 + 金绳空中二连点提示环 + 紫绳子弹时间聚焦 + Fever全息护盾罩
 */

/** 全曲锁拍常量：BGM 严格 104 BPM（1 拍 = 60/BGM_BPM ≈ 0.5769s） */
import { BGM_BPM as BGM_BPM_META, BGM_BEAT_SEC as BGM_BEAT_SEC_META } from '../config/bgmMeta.js';

export const BGM_BPM = BGM_BPM_META;          // 104：与原生 104 BPM 音乐（bgm_main/fever.mp3）严格锁拍
export const BPM_BEAT_SEC = BGM_BEAT_SEC_META; // 0.576923s

/** 动态 1:1 视口：逻辑宽固定 750，逻辑高随屏幕实际宽高比计算（16:9→1334 / 19.5:9→1633 / 20:9→1667，钳制 1280~1720） */
export function calcLogicalHeight(dw, dh) {
  const w = Number(dw) > 1 ? Number(dw) : 390;
  const h = Number(dh) > 1 ? Number(dh) : 844;
  return Math.max(1280, Math.min(1720, Math.round(750 * (h / w))));
}

export const ROPE_SKINS = {
  classic:  { name: '经典竞技绳', color: '#FFFFFF', glow: 'rgba(255,255,255,0.72)', width: 10 },
  ramen:    { name: '兰州拉面',   color: '#FFE699', glow: 'rgba(255,204,77,0.85)',  width: 11 },
  scallion: { name: '山东大葱',   color: '#5CE07A', glow: 'rgba(92,224,122,0.85)',  width: 14 },
  laser:    { name: '光剑激光',   color: '#38BDF8', glow: 'rgba(56,189,248,0.98)',  width: 11 },
  cable:    { name: '快充数据线', color: '#FF5CA8', glow: 'rgba(255,92,168,0.88)',  width: 10 },
};

export const GAME_CONFIG = {
  designWidth: 750,
  designHeight: 1334,
  anchors: {
    groundY: 865,       // = round(1334*0.648)；运行时由 engine._syncAnchors 按 H 重写
    heroX: 375,
    heroScale: 0.74,
    turnerScale: 0.62,
    turnerLeft:  { x: 132, y: 858, handOffsetX: 58,  handOffsetY: -138 },
    turnerRight: { x: 618, y: 858, handOffsetX: -58, handOffsetY: -138 },
  },
  judge: {
    centerPhase: 0.45,  // 判定中心前移到 0.45（绳子刚掠过膝盖准备抽地前的自然起跳点；0.50 扫地时角色正好腾空在绳上方）
    perfectMs: 78,      // PERFECT 覆盖 ±78ms（104 BPM 下约 phase 0.32..0.58）
    greatMs: 155,       // GREAT 覆盖 ±155ms
    forgivenessMs: 45,
  },
  // 黄金舒适节奏曲线：前 3 跳轻缓起步 88 BPM（0.68s/圈），第 4 跳起平滑进入 104 BPM 主律动（0.577s/圈）
  bpmCurve: [
    [0, 88],
    [4, 104],
  ],
  feverTargetEnergy: 10, // 约 7 次 Perfect 即可进首波 Fever，新手也能很快体验高潮
  feverDurationSec: 10,
};

export const CHARACTER_ROSTER = [
  { id: 'girl',  name: '元气少女·小汐', unlockScore: 0,  theme: '#FF7EB3' },
  { id: 'boy',   name: '滑板少年·阿燃', unlockScore: 0,  theme: '#3A86FF' },
  { id: 'panda', name: '国潮少女·桃桃', unlockScore: 35, theme: '#2EC4B6' },
  { id: 'duck',  name: '酷盖潮鸭·嘎嘎', unlockScore: 75, theme: '#FF9F1C' },
];
export const CHARACTERS = CHARACTER_ROSTER;

const ACTION_KEYS = ['idle', 'jump', 'double', 'trip'];
/**
 * 待机（idle）最稳站姿单帧：不再按 12 FPS 硬切循环 AI 图集（根除第 7→0 帧瞬移与帧间抖动），
 * 默认锁第 0 帧——已逐张核对 4 个角色 girl/boy/panda/duck 的 *_idle.png 8 帧，第 0 帧均为最端正站姿。
 * 动态律动改由 60fps 脚底钉死的呼吸/压膝形变（computeHeroDeform）与静态待机绘制 heroIdleTransform 承担。
 */
export const IDLE_POSE_FRAME = { girl: 0, boy: 0, panda: 0, duck: 0 };

/**
 * 静态优雅待机绘制（首屏橱窗 / 海报 / Feed 海报 / 盲盒展示 / 结算开心头像 共用）：
 * 以脚底锚点 (x, y) 钉死，围绕锚点叠加 60fps 潮玩呼吸 + 轻盈微摇，只画最稳单帧（IDLE_POSE_FRAME），绝不切帧、绝不浮空。
 * @param {CanvasRenderingContext2D} ctx
 * @param {CanvasImageSource} src  已就绪的图集/剪影条/离屏单帧画布
 * @param {number} t  秒级时间（如 performance.now()/1000）
 * @param {number} x,y  脚底锚点（角色脚底中心）
 * @param {number} scale  绘制缩放（按 384 设计尺寸）
 * @param {object} [opts] { frames=8, fw=384, fh=384, frameIdx=0, sx=1, sy=1, tilt=0, footRatio=0.984 }
 */
export function drawHeroIdle(ctx, src, t, x, y, scale, opts = {}) {
  const frames = opts.frames || 8;
  const fw = opts.fw || 384, fh = opts.fh || 384;
  const fi = Math.min(frames - 1, Math.max(0, opts.frameIdx || 0));
  const footRatio = opts.footRatio != null ? opts.footRatio : 0.984;
  const breath = Math.sin(t * 2.6);
  const sway = Math.sin(t * 1.35);
  const drawW = fw * scale;
  const drawH = fh * scale;
  // 图集按列均分源宽（单帧画布 / 剪影条同样适用）
  const sw = src.width / frames;
  const sh = src.height;
  ctx.save();
  ctx.translate(x, y);
  if (opts.tilt) ctx.rotate(opts.tilt);
  ctx.scale((opts.sx != null ? opts.sx : 1) * (1 - 0.014 * breath), (opts.sy != null ? opts.sy : 1) * (1 + 0.020 * breath));
  ctx.rotate(0.018 * sway);
  ctx.drawImage(src, fi * sw, 0, sw, sh, -drawW * 0.5, -drawH * footRatio, drawW, drawH);
  ctx.restore();
}

/** 静态待机呼吸的软阴影联动半径系数（1 ± 0.02，随同一呼吸相位） */
export function idleShadowPulse(t) {
  return 1 + 0.02 * Math.sin(t * 2.6);
}

const ACTION_CFG = {
  // idle 仍保留 8 帧元数据（烘焙剪影条宽度依赖 frames），但 draw 中锁定 IDLE_POSE_FRAME 单帧
  idle:   { frames: 8, fps: 12, loop: true },
  jump:   { frames: 6, fps: 16, loop: false },
  double: { frames: 8, fps: 24, loop: false },
  trip:   { frames: 6, fps: 14, loop: false },
};

export function buildSpriteManifest() {
  const sprites = {};
  for (const ch of CHARACTERS) {
    for (const act of ACTION_KEYS) {
      const cfg = ACTION_CFG[act];
      sprites[`${ch.id}_${act}`] = {
        url: `assets/sprites/${ch.id}_${act}.png`,
        frames: cfg.frames, fw: 384, fh: 384, fps: cfg.fps, loop: cfg.loop,
      };
    }
  }
  sprites.turnerLeft  = { url: 'assets/sprites/turner_left.png',  frames: 8, fw: 384, fh: 384, fps: 12, loop: true };
  sprites.turnerRight = { url: 'assets/sprites/turner_right.png', frames: 8, fw: 384, fh: 384, fps: 12, loop: true };
  return sprites;
}

export const ASSET_MANIFEST = {
  images: {
    bgStage: 'assets/bg/stage_normal.jpg',
    bgStageFever: 'assets/bg/stage_fever.jpg',
  },
  sprites: buildSpriteManifest(),
};

export class AssetLoader {
  constructor() {
    this.images = {};
    this.sprites = {};
    this.loadedCount = 0;
    this.totalCount = 0;
    // 同一 src 正在加载或已加载时复用 Promise：消除 ensureHeroTier0 与 loadTier1 重复解码同一张 PNG
    this._inflight = new Map();
  }

  /** 加载单张图（.jpg/.png 互换兜底）；背景图若大于 750x1334 一次性预缩放到离屏 Canvas，省去每帧缩放 */
  loadImage(src) {
    if (this._inflight.has(src)) return this._inflight.get(src);
    const pr = new Promise((resolve) => {
      const finish = (img) => {
        this.loadedCount++;
        const out = this._downscaleBg(src, img);
        if (out) this._decodedWarmup(out);
        resolve(out);
      };
      const img = new Image();
      img.onload = () => finish(img);
      img.onerror = () => {
        if (/\.(jpg|jpeg)$/i.test(src)) {
          const alt = src.replace(/\.(jpg|jpeg)$/i, '.png');
          const img2 = new Image();
          img2.onload = () => finish(img2);
          img2.onerror = () => { this._inflight.delete(src); resolve(null); };
          img2.src = alt;
        } else {
          this._inflight.delete(src);
          resolve(null);
        }
      };
      img.src = src;
    });
    this._inflight.set(src, pr);
    return pr;
  }

  /** GPU 纹理预热：加载完成后在 1x1 离屏小画布上 drawImage 一次，避免首次绘制时解码卡顿
   *  v0.1.4：全局复用同一张 1x1 画布（原先每张图新建 1 个 → CLI 报 offscreen-canvas-churn 20 个）；
   *  不再读取私有字段 __warmName（api.runtime-filtered），已预热对象用 WeakSet 记账 */
  _decodedWarmup(img) {
    try {
      if (!img || typeof document === 'undefined') return;
      if (!this._warmed) this._warmed = (typeof WeakSet === 'function') ? new WeakSet() : null;
      if (this._warmed && this._warmed.has(img)) return;
      if (!this._warmCtx) {
        const cv = document.createElement('canvas');
        cv.width = 1; cv.height = 1;
        this._warmCtx = cv.getContext('2d');
      }
      if (this._warmCtx) this._warmCtx.drawImage(img, 0, 0, 1, 1, 0, 0, 1, 1);
      if (this._warmed) this._warmed.add(img);
    } catch (_) {}
  }

  _downscaleBg(src, img) {
    try {
      if (!img || !/\/bg\//.test(src)) return img;
      // 动态 1:1 视口：背景保留原始高清比例，不再压死到 750x1334（仅当过长时按比例缩到长边 1720）
      const MAX_H = 1720;
      const nw = img.naturalWidth || img.width || 0;
      const nh = img.naturalHeight || img.height || 0;
      if (!nw || !nh) return img;
      if (nh <= MAX_H) return img;   // 不超过 1720 保持原图（高清 750x1334 及以上比例不变）
      if (typeof document === 'undefined') return img;
      const k = MAX_H / nh;
      const cv = document.createElement('canvas');
      cv.width = Math.max(1, Math.round(nw * k)); cv.height = MAX_H;
      const c2 = cv.getContext('2d');
      c2.imageSmoothingEnabled = true;
      c2.imageSmoothingQuality = 'medium';
      c2.drawImage(img, 0, 0, cv.width, cv.height);
      // 不再往 canvas 上挂私有属性（小站 SDK 容器不允许）
      return cv;
    } catch (_) { return img; }
  }

  /** Tier-0：首屏只等 5 张（舞台背景 + 左右摇绳柴犬 + 主角 idle/jump），秒开首帧 */
  async loadTier0(manifest = ASSET_MANIFEST, heroId = 'girl') {
    const t0Sprites = ['turnerLeft', 'turnerRight', `${heroId}_idle`, `${heroId}_jump`];
    const spEntries = t0Sprites
      .map((key) => [key, manifest.sprites[key]])
      .filter(([, cfg]) => cfg);
    const bgUrl = manifest.images.bgStage;
    this.totalCount = Object.keys(manifest.images).length + Object.keys(manifest.sprites).length;
    await Promise.all([
      this.loadImage(bgUrl).then((img) => { this.images.bgStage = img; }),
      ...spEntries.map(async ([key, cfg]) => {
        const img = await this.loadImage(cfg.url);
        this.sprites[key] = { ...cfg, img };
      }),
    ]);
    this._tier0Done = true;
    // 优先级：其余 3 个角色 idle 图立即并行预加载（切人零等待），完成后预烘焙剪影
    const others = ['girl', 'boy', 'panda', 'duck'].filter((id) => id !== (heroId || 'girl'));
    this._prefetchIdle(others, manifest).catch(() => {});
    return { loaded: this.loadedCount, total: this.totalCount };
  }

  /** 并行预取其余角色 idle 图（消除切人卡顿）；加载后立即预烘焙整条深色剪影缓存 */
  async _prefetchIdle(ids, manifest = ASSET_MANIFEST) {
    const sp = manifest && manifest.sprites ? manifest.sprites : {};
    await Promise.all(ids.map(async (id) => {
      const key = `${id}_idle`;
      const cfg = sp[key];
      if (!cfg) return;
      const img = await this.loadImage(cfg.url);
      if (!img) return;
      this.sprites[key] = { ...(this.sprites[key] || cfg), img };
      this._bakeSilhouetteStrip?.(key, img, cfg);
    }));
  }

  /** 一次性把 3072x384 整条 idle 图集烘焙成深色剪影条（0.5x 缩放）：切换动画期间零新建画布 */
  _bakeSilhouetteStrip(key, img, cfg) {
    try {
      if (!img || typeof document === 'undefined') return;
      this._silCache = this._silCache || new Map();
      if (this._silCache.has(key)) return;
      const frames = cfg.frames || 8;
      const fw0 = cfg.fw || 384, fh0 = cfg.fh || 384;
      const fullW = frames * fw0, fullH = fh0;
      const cv = document.createElement('canvas');
      cv.width = Math.max(1, Math.round(fullW * 0.5));
      cv.height = Math.max(1, Math.round(fullH * 0.5));
      const c2 = cv.getContext('2d');
      if (!c2) return;
      c2.imageSmoothingEnabled = true;
      c2.imageSmoothingQuality = 'medium';
      c2.drawImage(img, 0, 0, fullW, fullH, 0, 0, cv.width, cv.height);
      c2.globalCompositeOperation = 'source-atop';
      c2.fillStyle = 'rgba(30,34,48,0.78)';
      c2.fillRect(0, 0, cv.width, cv.height);
      c2.globalCompositeOperation = 'source-over';
      this._silCache.set(key, cv);
    } catch (_) {}
  }

  /** 取预烘焙的剪影条（供 showcase 未解锁角色使用） */
  getBakedSilhouette(key) {
    return (this._silCache && this._silCache.get(key)) || null;
  }

  /** Tier-1：首帧之后按每批 3 张在后台渐进加载（不阻塞首屏/DY_READY）
   *  v0.1.4 显存瘦身：非当前角色的 double/trip 大图集（每张解码 3.5~4.7MB RGBA）不再预载，
   *  改由 loadHeroActions(heroId) 在切到该角色时按需补齐（解码常驻 92MB → 约 67MB）。 */
  async loadTier1(manifest = ASSET_MANIFEST, heroId = 'girl', batchSize = 3) {
    if (this._tier1Promise) return this._tier1Promise;
    const rest = [];
    for (const [key, url] of Object.entries(manifest.images)) {
      if (key === 'bgStage') continue;
      rest.push({ kind: 'image', key, url });
    }
    const t0 = new Set(['turnerLeft', 'turnerRight', `${heroId}_idle`, `${heroId}_jump`]);
    for (const [key, cfg] of Object.entries(manifest.sprites)) {
      if (t0.has(key)) continue;
      if (/_(double|trip)$/.test(key) && !key.startsWith(`${heroId}_`)) continue;   // 按需加载
      rest.push({ kind: 'sprite', key, url: cfg.url, cfg });
    }
    this._tier1Promise = this._runBatches(rest, batchSize);
    return this._tier1Promise;
  }

  /** 按需补齐某角色全部动作图集（切人 / 开局时调用；已加载或加载中的图复用 Promise，不重复解码） */
  loadHeroActions(heroId, manifest = ASSET_MANIFEST) {
    if (!heroId) return Promise.resolve();
    const keys = ['idle', 'jump', 'double', 'trip'].map((a) => `${heroId}_${a}`);
    return Promise.all(keys.map(async (key) => {
      const cfg = manifest.sprites[key];
      if (!cfg || (this.sprites[key] && this.sprites[key].img)) return;
      const img = await this.loadImage(cfg.url);
      if (img) this.sprites[key] = { ...(this.sprites[key] || cfg), img };
    })).catch(() => {});
  }

  async _runBatches(items, batchSize) {
    for (let i = 0; i < items.length; i += batchSize) {
      const batch = items.slice(i, i + batchSize);
      await Promise.all(batch.map(async (it) => {
        const img = await this.loadImage(it.url);
        if (it.kind === 'image') this.images[it.key] = img;
        else this.sprites[it.key] = { ...it.cfg, img };
      }));
      // 让出一帧/宏任务，避免后台加载阻塞渲染与输入
      await new Promise((r) => setTimeout(r, 0));
    }
    return { loaded: this.loadedCount, total: this.totalCount };
  }

  async loadAll(manifest = ASSET_MANIFEST) {
    const loadImgWithFallback = (src) => this.loadImage(src);

    const imgEntries = Object.entries(manifest.images);
    const spEntries = Object.entries(manifest.sprites);
    this.totalCount = imgEntries.length + spEntries.length;

    await Promise.all([
      ...imgEntries.map(async ([key, url]) => {
        this.images[key] = await loadImgWithFallback(url);
      }),
      ...spEntries.map(async ([key, cfg]) => {
        const img = await loadImgWithFallback(cfg.url);
        this.sprites[key] = { ...cfg, img };
      }),
    ]);

    return { loaded: this.loadedCount, total: this.totalCount };
  }
}

export class SpritePlayer {
  constructor(assets, prefix = 'girl') {
    this.assets = assets;
    this.prefix = prefix;
    this.currentAction = 'idle';
    this.time = 0;
  }

  setCharacter(prefix) {
    if (!prefix || prefix === this.prefix) return;
    this.prefix = prefix;
    this.time = 0;
  }

  play(actionOrKey, reset = false) {
    let action = actionOrKey;
    if (/^(hero|girl|boy|panda|duck)_?(Idle|Jump|Double|Trip)$/.test(actionOrKey)) {
      action = actionOrKey.replace(/^(hero|girl|boy|panda|duck)_?(Idle|Jump|Double|Trip)$/, '$2').toLowerCase();
    }
    if (action === 'heroIdle' || action === 'heroJump' || action === 'heroDouble' || action === 'heroTrip') {
      action = action.replace('hero', '').toLowerCase();
    }
    if (this.currentAction !== action || reset) {
      this.currentAction = action;
      this.time = 0;
    }
  }

  get currentKey() {
    if (this.currentAction === 'turnerLeft' || this.currentAction === 'turnerRight') return this.currentAction;
    return `${this.prefix}_${this.currentAction}`;
  }

  resolveSprite() {
    const sp = this.assets.sprites[this.currentKey];
    if (sp && sp.img) return sp;
    // v0.1.4：动作图集按需加载期间回退到同角色已就绪的 jump / idle 图集，绝不出现虚线占位框
    if (this.currentAction === 'double' || this.currentAction === 'trip') {
      for (const alt of ['jump', 'idle']) {
        const a = this.assets.sprites[`${this.prefix}_${alt}`];
        if (a && a.img) return a;
      }
    }
    const legacy = this.assets.sprites[`hero_${this.currentAction}`];
    return legacy || sp;
  }

  update(dt) {
    this.time += dt;
  }

  /** 支持以脚底为锚点叠加实时挤压拉伸 (sxMult, syMult) 与空中微倾角 (tiltRad) */
  draw(ctx, x, y, scale = 1, syncPhase = null, sxMult = 1, syMult = 1, tiltRad = 0) {
    const sp = this.resolveSprite();
    if (!sp || !sp.img) {
      const boxW = 145 * scale * sxMult;
      const boxH = 250 * scale * syMult;
      ctx.save();
      ctx.translate(x, y);
      if (tiltRad) ctx.rotate(tiltRad);
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.strokeStyle = 'rgba(255,255,255,0.6)';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.fillRect(-boxW / 2, -boxH, boxW, boxH);
      ctx.strokeRect(-boxW / 2, -boxH, boxW, boxH);
      ctx.restore();
      return;
    }

    let frameIdx = 0;
    if (this.currentAction === 'idle' && syncPhase === null) {
      // 等待/待机态：锁定最清晰端正的站姿单帧，绝不按 12 FPS 播图集；仅 jump/double/trip 等高速动作播多帧
      frameIdx = IDLE_POSE_FRAME[this.prefix] || 0;
    } else if (syncPhase !== null) {
      frameIdx = Math.floor((((syncPhase % 1) + 1) % 1) * sp.frames) % sp.frames;
    } else {
      const rawIdx = Math.floor(this.time * sp.fps);
      frameIdx = sp.loop ? rawIdx % sp.frames : Math.min(rawIdx, sp.frames - 1);
    }

    const drawW = sp.fw * scale;
    const drawH = sp.fh * scale;
    ctx.save();
    ctx.translate(x, y);
    if (tiltRad) ctx.rotate(tiltRad);
    if (sxMult !== 1 || syMult !== 1) ctx.scale(sxMult, syMult);
    ctx.drawImage(
      sp.img,
      frameIdx * sp.fw, 0, sp.fw, sp.fh,
      -drawW * 0.5, -drawH * 0.984, drawW, drawH
    );
    ctx.restore();
  }
}

export class RhythmRopeEngine {
  constructor(canvas, callbacks = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.callbacks = callbacks;
    this.assets = new AssetLoader();

    this.heroSprite = new SpritePlayer(this.assets, 'girl');
    this.leftTurner = new SpritePlayer(this.assets);
    this.rightTurner = new SpritePlayer(this.assets);
    this.leftTurner.currentAction = 'turnerLeft';
    this.rightTurner.currentAction = 'turnerRight';

    this.heroId = 'girl';
    this.skinKey = 'classic';
    // 动态逻辑高（真机 1:1 等比视口）：init/setLogicalHeight 时按画布实际尺寸同步
    this.H = calcLogicalHeight(canvas.width || 750, canvas.height || 1334);
    this.groundY = Math.round(this.H * 0.648);
    this._syncAnchors();
    this.debugAnchors = false;
    this.audioOffsetMs = 0;
    this.externalLoop = false;
    this.rafId = null;

    this.resetState();
  }

  /** 舞台锚点随动态逻辑高 H 同步：圆台 groundY = round(H*0.648)，其余相对圆台偏移保持等比 */
  _syncAnchors() {
    const H = this.H;
    const gy = Math.round(H * 0.648);
    this.groundY = gy;
    const A = GAME_CONFIG.anchors;
    A.groundY = gy;
    A.heroX = 375;
    A.turnerLeft.x = 132; A.turnerLeft.y = gy - 7;
    A.turnerRight.x = 618; A.turnerRight.y = gy - 7;
    A.heroScale = 0.74;
    A.turnerScale = 0.62;
  }

  /** 运行时同步动态逻辑高（boot / onWindowResize / onLifecycleChange 时调用） */
  setLogicalHeight(H) {
    const h = Number(H) || GAME_CONFIG.designHeight;
    if (this.H === h) { this._syncAnchors(); return; }
    this.H = h;
    this._syncAnchors();
  }

  async init(heroId = 'girl') {
    // 注意：写 canvas.width/height 会重置 2D 上下文状态（imageSmoothingEnabled/Quality、transform 等），
    // 而 main.js 的 ctx 与 this.ctx 是 init 之前缓存的同一上下文：重置后需重新设回，
    // 否则小站版里文字/图片平滑设置丢失（首次点击前测到的画面与点击后不一致的隐患）
    const W = GAME_CONFIG.designWidth;
    // 动态 1:1 逻辑视口：高度取画布当前实际高度（boot 时已按屏幕宽高比设置），而不是写死 1334
    const canvasH = this.canvas.height && this.canvas.height !== GAME_CONFIG.designHeight ? this.canvas.height : (this.H || GAME_CONFIG.designHeight);
    if (this.canvas.width !== W) this.canvas.width = W;
    if (this.canvas.height !== canvasH) this.canvas.height = canvasH;
    this.setLogicalHeight(canvasH);
    try {
      if (this.ctx) {
        this.ctx.imageSmoothingEnabled = true;
        this.ctx.imageSmoothingQuality = 'medium';
      }
    } catch (_) {}
    // Tier-0：只等 5 张关键图就出首帧（解决门户首屏截图超时）；其余 15 张由 loadTier1 后台渐进补齐
    const status = await this.assets.loadTier0(ASSET_MANIFEST, heroId || 'girl');
    return status;
  }

  loadTier1(heroId = 'girl') {
    return this.assets.loadTier1(ASSET_MANIFEST, heroId || 'girl', 3).catch(() => null);
  }

  /** 若玩家在 Tier-1 完成前切到别的角色，保证该角色的 idle/jump 两张关键帧立即可用；
   *  double/trip 由 loadHeroActions 稍后按需补齐（v0.1.4 显存瘦身） */
  ensureHeroTier0() {
    const heroId = this.heroId || 'girl';
    const sp = this.assets.sprites;
    const need = [`${heroId}_idle`, `${heroId}_jump`].filter((k) => sp[k] && !sp[k].img);
    for (const k of need) {
      const cfg = sp[k];
      this.assets.loadImage(cfg.url).then((img) => { cfg.img = img; }).catch(() => {});
    }
    if (this.assets._tier0Done) {
      clearTimeout(this._heroActTimer);
      this._heroActTimer = setTimeout(() => { this.assets.loadHeroActions(heroId); }, 240);
    }
  }

  setHero(heroId) {
    if (!heroId) return;
    this.heroId = heroId;
    this.heroSprite.setCharacter(heroId);
    try { this.ensureHeroTier0(); } catch (_) {}
  }

  /** v0.1.4：按需补齐某角色 double/trip 等动作图集（开局时调用，保证本局动作完整） */
  loadHeroActions(heroId = this.heroId) {
    try { return this.assets.loadHeroActions(heroId); } catch (_) { return Promise.resolve(); }
  }

  setSkin(skinKey) {
    if (ROPE_SKINS[skinKey]) {
      this.skinKey = skinKey;
    }
  }

  setAudioOffset(ms) {
    this.audioOffsetMs = Number(ms) || 0;
  }

  setDebugAnchors(enabled) {
    this.debugAnchors = Boolean(enabled);
  }

  resetState() {
    this.attractMode = false;
    this.running = false;
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.bpm = GAME_CONFIG.bpmCurve[0][1];   // 88 BPM 轻缓起步

    this.phase = 0.0;
    this.prevPhase = 0.0;
    this.ropePhase = 0.0;          // 绳子渲染相位（紫绳顶停时冻结，其余同 phase）
    this.mainBeatAnnounced = false; // 第 4 跳后「进入主节拍」提示只弹一次
    this.speedupPreviewed = false;  // 第 3 跳后「准备提速」预告只弹一次
    this.pllReported = { jumps: 0, skipped: 0, maxJumpMs: 0, lastErrorMs: 0 };  // PLL 锁相统计
    this.tapErrorMs = 0;
    this.roundJudged = false;
    this.whooshPlayedThisRound = false;
    this.slapPlayedThisRound = false;

    // 开局预备缓冲 + 前 2 跳教学慢动作 + 开局元气护盾
    this.warmupTimer = 0.35;   // 干脆的 0.35s 开局预备（不再拖沓；Feed 接管时 0）
    this.jumpBufferTimer = 0;      // 落地前 110ms 预输入缓冲（手感飞跃）
    this.tutorialSlowActive = false;
    this.tutorialSlowTime = 0;
    this.starterShieldAvailable = true;

    // 过绳圈数（BPM 曲线按它查表，狂点加分不增加 paceClears）
    this.paceClears = 0;
    this.missedCount = 0;
    this.speedupGrace = 0;          // 第 5 跳（切入 104 BPM 第 1 圈）额外宽容保护：不耗护盾的 1 圈适应宽窗
    this._graceRounds = 0;          // v0.1.4：宽窗按圈过期（原实现永不过期 → 变成整局隐藏第二护盾）
    this._hitstopDebt = 0;          // v0.1.4：hitstop 冻帧期间欠下的相位时间，冻帧结束后分摊补回（防与 BGM 累积漂移）
    this._pllBadSec = 0;            // v0.1.4：PLL 持续大误差计时（>160ms 持续 0.2s → 回摆段硬重锁）
    // Fever 2.0：全自动连跳 + 狂点解压
    this.feverTapCount = 0;
    this.feverAutoJumpCount = 0;
    this.frenzyPopTimer = 0;
    this._feverTapAt = 0;
    this._feverVibeAt = 0;
    this.postFeverGraceRopes = 0;

    this.ropeMode = 'normal';
    // 刀光历史：固定容量 6 的环缓冲（原地更新，零分配）
    this.ropeHistory = this._ropeHistory || (this._ropeHistory = new Array(6).fill(null));
    this._ropeHistoryLen = 0;
    this._ropeHistoryNext = 0;

    // 爆发式跳跃与弹性形变状态
    this.heroYOffset = 0;
    this.jumpTimer = 0;
    this.jumpDuration = 0.36;
    this.isAirborne = false;
    this.doubleTappedInAir = false;
    this.landingSquashTimer = 0;
    this.doubleSpinTimer = 0;

    // Fever 状态
    this.feverEnergy = 0;
    this.isFever = false;
    this.feverLeftSec = 0;
    this.feverShieldAvailable = false;
    this.feverBlend = 0;
    this.feintFocusBlend = 0;

    // 镜头推镜、震屏、闪屏与多形态粒子
    this.hitstopTimer = 0;
    this.shakePower = 0;
    this.cameraZoom = 1.0;
    this.flashColor = '#00F5D4';
    this.flashAlpha = 0;
    this.particles = [];
    this.shockwaves = [];
    this.floatingScores = [];

    this.heroSprite.play('idle', true);
  }

  start({ externalLoop = false, skipWarmup = false, feedSafe = false } = {}) {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.externalLoop = Boolean(externalLoop);
    this.resetState();
    this.feedSafe = Boolean(feedSafe);
    this.running = true;
    if (skipWarmup) {
      // Feed 接管开跳：跳过 0.45s 静止暖场，直接从可起跳相位起步（第一圈半拍 1.0s）
      this.warmupTimer = 0;
      this.phase = 0.0;
      this.prevPhase = 0.0;
      this.ropePhase = 0.0;
    }
    this.lastTs = performance.now();
    this.callbacks.onStateChange?.(this.getSnapshot());
    if (!this.externalLoop) {
      this.rafId = requestAnimationFrame((ts) => this.loop(ts));
    }
  }

  /** v0.1.4 Feed 合规规则集（container.md §3.3：Feed 禁止以点击频率/连击计数/倍率作业务判定）：
   *  开启后只跑普通绳（无金绳二连点、无紫绳），不进入 Fever（无狂点连击、无 ×2 倍率）。详情页关闭。 */
  setFeedSafe(on) {
    this.feedSafe = Boolean(on);
    if (this.feedSafe && this.ropeMode !== 'normal' && !this.isAirborne) this.ropeMode = 'normal';
  }

  /** v0.1.4：切后台/中断回来时授予 1 圈不耗护盾的宽窗（回前台第一下来不及反应不至于直接绊倒） */
  grantResumeGrace() {
    if (!this.running) return;
    this.speedupGrace = 1;
    this._graceRounds = 2;
  }

  revive() {
    if (this.running) return;
    this.running = true;
    this.phase = 0.04;
    this.prevPhase = 0.04;
    this.roundJudged = false;
    this.whooshPlayedThisRound = false;
    this.slapPlayedThisRound = false;
    this.ropeMode = 'normal';
    // 刀光历史：固定容量 6 的环缓冲（原地更新，零分配）
    this.ropeHistory = this._ropeHistory || (this._ropeHistory = new Array(6).fill(null));
    this._ropeHistoryLen = 0;
    this._ropeHistoryNext = 0;
    this.isAirborne = false;
    this.heroYOffset = 0;
    this.heroSprite.play('idle', true);
    this.lastTs = performance.now();
    this.callbacks.onJudge?.({ tag: 'REVIVED', combo: this.combo, isFever: this.isFever });
    if (!this.externalLoop) {
      this.rafId = requestAnimationFrame((ts) => this.loop(ts));
    }
  }

  getSnapshot() {
    return {
      score: this.score,
      combo: this.combo,
      maxCombo: this.maxCombo,
      bpm: Math.round(this.bpm),
      feverRatio: this.isFever
        ? Math.max(0, this.feverLeftSec / GAME_CONFIG.feverDurationSec)
        : Math.min(1, this.feverEnergy / GAME_CONFIG.feverTargetEnergy),
      isFever: this.isFever,
      feverShieldAvailable: this.feverShieldAvailable,
      starterShieldAvailable: this.starterShieldAvailable,
      paceClears: this.paceClears,
      feverTapCount: this.feverTapCount,
      feverAutoJumpCount: this.feverAutoJumpCount,
      feverLeftSec: this.feverLeftSec,
      postFeverGraceRopes: this.postFeverGraceRopes,
      warmup: this.warmupTimer > 0,
      warmupTimer: this.warmupTimer,
      tutorialSlow: this.tutorialSlowActive,
      ropeMode: this.ropeMode,
      attractMode: Boolean(this.attractMode),
      attractSkinKey: this.attractMode ? this.skinKey : null,
      mainBeat: this.mainBeatAnnounced,
      speedupGrace: this.speedupGrace,
      beatMult: this.getBeatMult(this.paceClears),
      pll: this.pllReported,
      heroId: this.heroId,
      skinKey: this.skinKey,
      isAirborne: this.isAirborne,
      doubleTappedInAir: this.doubleTappedInAir,
    };
  }

  /** 黄金舒适节奏分段：前 3 跳 88 BPM（0.68s/圈）→ 第 4 跳起 104 BPM 主律动（0.577s/圈） */
  getBeatMult(clears = this.paceClears) {
    return clears < 4 ? 88 / BGM_BPM : 1.0;
  }

  getTargetBPM(clears) {
    // 按 bpmCurve 取目标：88（轻缓起步）→ 104（主律动），无 2 倍断崖
    let target = GAME_CONFIG.bpmCurve[0][1];
    for (const [threshold, bpm] of GAME_CONFIG.bpmCurve) {
      if (clears >= threshold) target = bpm;
    }
    return target;
  }

  _capLen(arr, cap) { while (arr.length > cap) arr.shift(); }

  /** 在指定坐标飘出暴击字（Fever 指尖烟花用） */
  spawnFloatingScoreAt(text, x, y, color = '#FFF3C4', scale = 1.0) {
    this.floatingScores.push({
      text, x, y, vy: -115, color, scale, life: 0.70, maxLife: 0.70,
    });
    this._capLen(this.floatingScores, 10);
  }

  /** Fever 狂点指尖烟花：10 颗彩色星芒/礼花 + 扩散小光环 */
  spawnFrenzyBurst(x, y) {
    if (this.particles.length > 80) this._capLen(this.particles, 80);
    const palette = ['#FF5E7E', '#FFD166', '#00F5D4', '#38BDF8', '#C77DFF', '#FF9F5C'];
    for (let i = 0; i < 10; i++) {
      const ang = (Math.random() - 0.5) * Math.PI * 2;
      const speed = 120 + Math.random() * 260;
      this.particles.push({
        kind: i % 2 === 0 ? 'star' : 'confetti',
        x, y,
        vx: Math.cos(ang) * speed,
        vy: Math.sin(ang) * speed - 40,
        gravity: 420,
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 12,
        life: 0.34 + Math.random() * 0.18,
        maxLife: 0.52,
        size: 2.6 + Math.random() * 2.4,
        color: palette[i % palette.length],
      });
    }
    this.shockwaves.push({
      x, y, rx: 10, maxRx: 54, lineWidth: 2.6,
      color: 'rgba(255,255,255,0.9)', life: 0.26, maxLife: 0.26,
    });
  }

  /** 爆发星芒 / 火花粒子 */
  spawnParticles(x, y, color, count = 16, starRatio = 0.55) {
    for (let i = 0; i < count; i++) {
      const ang = -Math.PI * (0.08 + 0.84 * Math.random());
      const speed = 150 + Math.random() * 320;
      this.particles.push({
        kind: Math.random() < starRatio ? 'star' : 'dot',
        x,
        y,
        vx: Math.cos(ang) * speed,
        vy: Math.sin(ang) * speed - 70,
        gravity: 720,
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 10,
        life: 0.42 + Math.random() * 0.24,
        maxLife: 0.64,
        size: 6 + Math.random() * 8,
        color,
      });
    }
    this._capLen(this.particles, 90);
  }

  /** 超车 / Fever / 破纪录 漫天彩带礼花 */
  spawnConfetti(count = 28) {
    const palette = ['#FFD166', '#00F5D4', '#FF5E7E', '#38BDF8', '#C77DFF', '#7AE582'];
    const W = GAME_CONFIG.designWidth;
    for (let i = 0; i < count; i++) {
      this.particles.push({
        kind: 'confetti',
        x: W * (0.15 + 0.7 * Math.random()),
        y: 260 + Math.random() * 180,
        vx: (Math.random() - 0.5) * 340,
        vy: -(160 + Math.random() * 260),
        gravity: 460,
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 14,
        life: 0.85 + Math.random() * 0.45,
        maxLife: 1.25,
        size: 8 + Math.random() * 7,
        color: palette[i % palette.length],
      });
    }
    this._capLen(this.particles, 90);
  }

  /** 贴地透视椭圆音爆冲击波环 */
  spawnShockwave(color = '#FFFFFF', maxRx = 165, lineWidth = 6) {
    const { heroX, groundY } = GAME_CONFIG.anchors;
    this.shockwaves.push({
      x: heroX,
      y: groundY + 2,
      rx: 38,
      maxRx,
      lineWidth,
      color,
      life: 0.34,
      maxLife: 0.34,
    });
    this._capLen(this.shockwaves, 8);
  }

  /** 角色身旁直接跳出 "+1 / +3 双摇! / +5 鬼步!" 暴击字 */
  spawnFloatingScore(text, color = '#FFD166', scale = 1.0) {
    const { heroX, groundY } = GAME_CONFIG.anchors;
    this.floatingScores.push({
      text,
      // 飘字起始于角色右肩上方天空区（避开背景栅栏/涂鸦墙，天空背景更干净）
      x: heroX + 78 + (Math.random() - 0.5) * 24,
      y: groundY + this.heroYOffset - 235,
      vy: -115,
      color,
      scale,
      life: 0.62,
      maxLife: 0.62,
    });
    this._capLen(this.floatingScores, 10);
  }

  /** 绳子抽过圆台最低点时的贴地气浪与双侧烟尘 */
  spawnFloorSlapVfx() {
    const { heroX, groundY } = GAME_CONFIG.anchors;
    const dustCol = this.skinKey === 'scallion'
      ? 'rgba(140, 238, 155, 0.88)'
      : this.skinKey === 'laser'
      ? 'rgba(125, 226, 255, 0.90)'
      : 'rgba(255, 246, 226, 0.88)';

    for (let i = 0; i < 6; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const spread = 32 + Math.random() * 28;
      this.particles.push({
        kind: 'dot',
        x: heroX + side * spread,
        y: groundY - 4 + Math.random() * 8,
        vx: side * (85 + Math.random() * 130),
        vy: -(24 + Math.random() * 52),
        gravity: 280,
        rot: 0,
        vRot: 0,
        life: 0.30 + Math.random() * 0.18,
        maxLife: 0.46,
        size: 3.2 + Math.random() * 3.8,
        color: dustCol,
      });
    }
    this.spawnShockwave(this.isFever ? '#00F5D4' : 'rgba(255,255,255,0.75)', 125, 3.5);
  }

  /** 玩家点击屏幕 / 按空格（tapX/tapY 为 750x1334 逻辑坐标，Fever 狂点烟花用） */
  onTap(tapX, tapY) {
    if (!this.running) return;

    // 0. Fever 2.0 狂点解压：暴走期任意位置点击（不受 isAirborne 限制，80ms 最小间隔防多指误触爆栈）
    if (this.isFever) {
      const busy = (typeof performance !== 'undefined' && performance.now)
        ? performance.now()
        : Date.now();
      if (this._feverVibeAt > 0 && (busy - this._feverVibeAt) < 80) return;
      this._feverVibeAt = busy;
      this.feverTapCount += 1;
      this.combo += 1;
      this.maxCombo = Math.max(this.maxCombo, this.combo);
      this.score += 1;
      this.frenzyPopTimer = 0.14;
      this.cameraZoom = Math.max(this.cameraZoom, 1.016);
      const fx = Number.isFinite(tapX) ? tapX : (GAME_CONFIG.anchors.heroX + 90);
      const fy = Number.isFinite(tapY) ? tapY : (GAME_CONFIG.anchors.groundY - 220);
      this.spawnFrenzyBurst(fx, fy);
      this.spawnFloatingScoreAt('+1', fx + 26, fy - 34, '#FFF3C4', 1.1);
      this.callbacks.onJudge?.({ tag: 'FRENZY', delta: 1, score: this.score, combo: this.combo, bpm: Math.round(this.bpm), isFever: true, x: fx, y: fy });
      // 短震动按 110ms 节流，高频连点震感清脆不糊
      if (this._feverTapAt === 0 || (busy - this._feverTapAt) >= 110) {
        this._feverTapAt = busy;
        this.callbacks.onFeverVibe?.();
      }
      this.callbacks.onStateChange?.(this.getSnapshot());
      return; // Fever 期间不做普通起跳判定，连跳交给自动托底
    }

    // 1. 滞空二连点：金绳极速双摇 (+3 / Fever +6)
    // 104 BPM 锁拍：起跳后 +250ms 恰好踩反拍滞空补点（提前点不算，避免糊按拿分）
    if (this.isAirborne && this.ropeMode === 'double' && !this.doubleTappedInAir) {
      const airMs = this.jumpTimer * 1000;
      if (airMs < 95) return;   // 离地 ~0.1s 后空中任意高点补点即可触发 360° 金绳双摇
      this.doubleTappedInAir = true;
      this.doubleSpinTimer = 0.28;
      this.heroSprite.play('double', true);
      const bonus = this.isFever ? 6 : 3;
      this.addScore(bonus, 'DOUBLE');
      this.triggerJuice({ hitstop: 0.028, shake: 13, zoom: 1.038, flashColor: '#FFD166', flashAlpha: 0.22 });
      this.spawnParticles(GAME_CONFIG.anchors.heroX, GAME_CONFIG.anchors.groundY + this.heroYOffset - 85, '#FFD166', 24, 0.75);
      this.spawnShockwave('#FFD166', 210, 7);
      this.spawnFloatingScore(`+${bonus} 双摇!`, '#FFD166', 1.25);
      return;
    }

    // 防跨圈空跳：本圈已成功跳过、绳子在身后回摆阶段（phase > 0.5）→ 忽略多余点击，
    // 严禁在错相位提前起跳锁死下一圈
    if (!this.isAirborne && this.roundJudged && this.phase > 0.50) return;

    if (this.isAirborne) {
      // 落地预输入缓冲（防「我按了没跳」）：滞空后半段 prog>=0.55 的点击均暂存 0.14s，落地瞬间自动起跳
      if (this.isFever) return;
      const prog = this.jumpTimer / Math.max(0.01, this.jumpDuration);
      if (prog >= 0.55) this.jumpBufferTimer = 0.14;
      return;
    }

    // 0. 开局预备缓冲：点击 = 立刻开跳（顺手把绳子相位推进到可判定区间，不再吞点击）
    const wasTutorialSlow = this.tutorialSlowActive;
    if (this.warmupTimer > 0) {
      this.warmupTimer = 0;
      // 暖场期绳子还没转到节点：直接把相位推到 0.42，让这一次点击算一次正常的起跳
      if (this.phase < 0.42) { this.phase = 0.42; this.prevPhase = 0.42; }
    }
    if (wasTutorialSlow) {
      this.tutorialSlowActive = false;
      this.tutorialSlowTime = 0;
    }

    // 2. 结合延迟校准，计算距判定中心 (0.45) 的误差毫秒
    // 判定中心前移至 0.45（绳子刚掠过膝盖准备抽地前的自然起跳点）：0.50 扫地时角色正好腾空在绳子正上方
    // v0.1.4：紫绳鬼步期间 phase 以 0.5x 推进（1 圈 = 2 拍），相位→毫秒必须用实际圈时长 roundSec，
    //         否则 PERFECT/GREAT 实际窗口被放大 2 倍（±78ms 变 ±156ms）。
    const beatSec = 60 / this.bpm;
    const isFeintNow = this.ropeMode === 'feint';
    const roundSec = (isFeintNow && !this.isFever && this.paceClears >= 28) ? beatSec * 2 : beatSec;
    const offsetPhase = (this.audioOffsetMs / 1000) / roundSec;
    const effectivePhase = this.phase - offsetPhase;
    const centerPhase = GAME_CONFIG.judge.centerPhase ?? 0.45;
    let deltaPhase = effectivePhase - centerPhase;
    if (deltaPhase < -0.5) deltaPhase += 1;
    if (deltaPhase > 0.5) deltaPhase -= 1;
    const errorMs = Math.abs(deltaPhase * roundSec * 1000);
    const signedErrMs = deltaPhase * roundSec * 1000;
    this.tapErrorMs = signedErrMs;

    // 执行爆发式弹射起跳
    this.isAirborne = true;
    this.doubleTappedInAir = false;
    this.landingSquashTimer = 0;
    this.jumpDuration = Math.min(0.28, beatSec * 0.48);   // 滞空永不超过半圈：落地留 >52% 宽裕准备时间
    this.jumpTimer = 0;
    this.heroSprite.play('jump', true);

    if (wasTutorialSlow) {
      this.roundJudged = true;
      this.handleSuccess('PERFECT');
      return;
    }

    const { perfectMs, greatMs, forgivenessMs } = GAME_CONFIG.judge;
    // 鬼步模式下进一步放宽提前起跳容错（提前预判更宽容）
    const extraFeint = isFeintNow ? 60 : 0;
    const earlyLimit = greatMs + forgivenessMs + extraFeint;
    // 判定窗口：perfect 82ms / great 165ms / 提前预判最多 210ms（鬼步再 +60ms）
    // 热身段单圈 1.0s，提前起跳的覆盖时间长达 0.21s，足够新手从容起跳
    const pm = perfectMs;
    const gm = greatMs;
    const lm = earlyLimit;
    if (errorMs <= pm) {
      this.roundJudged = true;
      this.handleSuccess('PERFECT');
    } else if (deltaPhase < 0 && errorMs <= lm) {
      // 提前预判起跳：宽窗口内同样算过绳（不再“半空假摔”）
      this.roundJudged = true;
      this.handleSuccess(errorMs <= gm + extraFeint ? 'GREAT' : 'CLOSE');
    } else if (errorMs <= gm + forgivenessMs) {
      this.roundJudged = true;
      this.handleSuccess(errorMs <= gm ? 'GREAT' : 'CLOSE');
    } else {
      this.roundJudged = false; // 起跳过早：交给物理过绳保底判定
    }
  }

  handleSuccess(grade) {
    this.combo += 1;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.paceClears += 1;

    // 104 BPM 锁拍：
    //   第 3 跳完成 → 顶栏弹出醒目预告「♪ 准备提速！下 1 跳进入 104 BPM 主节拍」
    //   第 4 跳完成 → 无缝切入主节拍全拍 104 BPM（本圈与下一圈之间 2 倍速变化，用预告 + 宽窗缓冲）
    //   第 5 跳（切入 104 BPM 第 1 圈）→ 不耗护盾的 1 圈适应宽窗
    if (this.paceClears === 3 && !this.speedupPreviewed) {
      this.speedupPreviewed = true;
      this.callbacks.onSpeedupPreview?.();
    }
    if (this.paceClears === 4 && !this.mainBeatAnnounced) {
      this.mainBeatAnnounced = true;
      this.speedupGrace = 1;
      this._graceRounds = 2;          // 覆盖本圈余下 + 第 5 圈，之后自动过期
      this.spawnFloatingScore(`♪ 进入主节拍 · ${BGM_BPM} BPM！`, '#00F5D4', 1.16);
      this.callbacks.onMainBeat?.();
    }
    // 金绳双摇（paceClears >= 12）：起跳后 +250ms（恰好反拍）进入滞空补点窗口
    if (this.paceClears >= 12 && this.ropeMode === 'double') {
      this.doubleSpinTimer = 0.28;
    }

    const isFeint = this.ropeMode === 'feint';
    const baseAdd = isFeint ? 5 : 1;
    const finalAdd = this.isFever ? baseAdd * 2 : baseAdd;
    const tag = isFeint ? 'FEINT' : grade;
    this.addScore(finalAdd, tag);

    const pColor = isFeint ? '#C77DFF' : grade === 'PERFECT' ? '#00F5D4' : '#FFF3C4';
    this.spawnParticles(
      GAME_CONFIG.anchors.heroX,
      GAME_CONFIG.anchors.groundY + this.heroYOffset - 95,
      pColor,
      isFeint ? 24 : grade === 'PERFECT' ? 18 : 9,
      grade === 'PERFECT' || isFeint ? 0.65 : 0.3
    );

    if (isFeint) {
      this.triggerJuice({ hitstop: 0.030, shake: 13, zoom: 1.036, flashColor: '#C77DFF', flashAlpha: 0.22 });
      this.spawnShockwave('#C77DFF', 215, 7);
      this.spawnFloatingScore(`+${finalAdd} 鬼步!`, '#E0AAFF', 1.28);
    } else if (grade === 'PERFECT') {
      // 普通 PERFECT 彻底去掉 hitstop 冻帧（仅保留镜头推镜/音爆环/星芒/挤压拉伸），根除绳子一顿一顿发粘的手感
      this.triggerJuice({ hitstop: 0, shake: 7.5, zoom: 1.026, flashColor: '#00F5D4', flashAlpha: 0.12 });
      this.spawnShockwave('#00F5D4', 175, 5.5);
      this.spawnFloatingScore(`+${finalAdd}`, this.isFever ? '#00F5D4' : '#FFFDF0', 1.05);
      if (!this.isFever) {
        this.feverEnergy = Math.min(GAME_CONFIG.feverTargetEnergy, this.feverEnergy + 1.5);
      }
    } else {
      this.triggerJuice({ hitstop: 0, shake: 3, zoom: 1.010, flashColor: '#FFFFFF', flashAlpha: 0.05 });
      if (!this.isFever) {
        this.feverEnergy = Math.min(GAME_CONFIG.feverTargetEnergy, this.feverEnergy + 0.75);
      }
    }

    if (!this.isFever && !this.feedSafe && this.feverEnergy >= GAME_CONFIG.feverTargetEnergy) {
      this.enterFever();
    }
    this.callbacks.onStateChange?.(this.getSnapshot());
  }

  addScore(points, tag) {
    this.score += points;
    this.bpm = this.getTargetBPM(this.paceClears);   // 104 BPM 锁定：直接取目标，不缓动（消除第 4 跳单帧闪现低 BPM）
    this.callbacks.onJudge?.({
      tag,
      delta: points,
      score: this.score,
      combo: this.combo,
      bpm: Math.round(this.bpm),
      isFever: this.isFever,
    });
  }

  enterFever() {
    this.isFever = true;
    this.ropeMode = 'normal';          // 暴走期不混入金绳/紫绳
    this.feintFocusBlend = 0;
    this.feverLeftSec = GAME_CONFIG.feverDurationSec;
    this.feverShieldAvailable = true;
    this.triggerJuice({ hitstop: 0.042, shake: 16, zoom: 1.048, flashColor: '#00F5D4', flashAlpha: 0.32 });
    this.spawnShockwave('#00F5D4', 260, 9);
    this.spawnConfetti(32);
    this.spawnFloatingScore('FEVER ×2!', '#00F5D4', 1.38);
    this.callbacks.onFeverChange?.(true);
  }

  handleTrip() {
    if (this.isFever && this.feverShieldAvailable) {
      this.feverShieldAvailable = false;
      this.roundJudged = true;
      this.triggerJuice({ hitstop: 0.035, shake: 14, zoom: 1.035, flashColor: '#38BDF8', flashAlpha: 0.28 });
      this.spawnParticles(GAME_CONFIG.anchors.heroX, GAME_CONFIG.anchors.groundY - 120, '#38BDF8', 24, 0.7);
      this.spawnShockwave('#38BDF8', 220, 7);
      this.spawnFloatingScore('护盾抵挡!', '#38BDF8', 1.2);
      this.callbacks.onJudge?.({ tag: 'SHIELD', delta: 0, score: this.score, combo: this.combo, isFever: true });
      return;
    }

    // 开局赠送的 1 次元气护盾：首次漏跳不判死，保持当前 phase 顺滑旋转（不再瞬移跳帧）+ 主角轻盈金色小弹跳
    if (this.starterShieldAvailable) {
      this.starterShieldAvailable = false;
      this.roundJudged = true;
      // 保持当前 phase / prevPhase 继续顺滑旋转，消除柴犬与绳子瞬移跳帧
      this.isAirborne = true;
      this.jumpTimer = 0;
      this.jumpDuration = 0.28;
      this.landingSquashTimer = 0;
      this.doubleTappedInAir = false;
      this.jumpBufferTimer = 0;
      this.heroSprite.play('jump', true);
      this.triggerJuice({ hitstop: 0.03, shake: 10, zoom: 1.028, flashColor: '#FFD166', flashAlpha: 0.22 });
      this.spawnParticles(GAME_CONFIG.anchors.heroX, GAME_CONFIG.anchors.groundY - 120, '#FFD166', 18, 0.7);
      this.spawnShockwave('#FFD166', 200, 6);
      this.spawnFloatingScore('元气护盾救场！', '#FFD166', 1.3);
      this.callbacks.onJudge?.({ tag: 'SHIELD', delta: 0, score: this.score, combo: this.combo, isFever: this.isFever });
      return;
    }

    this.running = false;
    this.missedCount += 1;
    this.heroSprite.play('trip', true);
    this.triggerJuice({ hitstop: 0.06, shake: 20, zoom: 1.02, flashColor: '#FF4D6D', flashAlpha: 0.26 });
    this.callbacks.onGameOver?.({
      score: this.score,
      maxCombo: this.maxCombo,
      bpm: Math.round(this.bpm),
      missed: this.missedCount,
    });
  }

  triggerJuice({ hitstop = 0, shake = 0, zoom = 1, flashColor = '#FFFFFF', flashAlpha = 0 } = {}) {
    this.hitstopTimer = Math.max(this.hitstopTimer, hitstop);
    this.shakePower = Math.max(this.shakePower, shake);
    this.cameraZoom = Math.max(this.cameraZoom, zoom);
    if (flashAlpha >= this.flashAlpha) {
      this.flashColor = flashColor;
      this.flashAlpha = flashAlpha;
    }
  }

  pickNextRopeMode() {
    if (this.isFever || this.attractMode || this.feedSafe) return 'normal';   // Fever / Feed 诱饵 / Feed 合规局只跑普通绳
    if (this.postFeverGraceRopes > 0) return 'normal';
    const clears = this.paceClears;
    if (clears < 12) return 'normal';              // 前 12 跳只跑普通绳，稳节奏
    const r = Math.random();
    if (clears >= 28 && r < 0.30) return 'feint';  // 紫绳切分（头顶停 1 拍后甩下）
    if (r < 0.46) return 'double';                 // 金绳双摇（起跳 +250ms 反拍补点）
    return 'normal';
  }

  update(dt) {
    // 1. 视觉过渡与粒子即使在微顿帧(Hitstop)期间也持续丝滑演进
    const feverTarget = this.isFever ? 1 : 0;
    this.feverBlend += (feverTarget - this.feverBlend) * Math.min(1, dt * 5.5);

    const feintTarget = (this.ropeMode === 'feint' && this.phase > 0.08 && this.phase < 0.38) ? 1 : 0;
    this.feintFocusBlend += (feintTarget - this.feintFocusBlend) * Math.min(1, dt * 10);

    this.cameraZoom += (1.0 - this.cameraZoom) * Math.min(1, dt * 14);
    this.flashAlpha = Math.max(0, this.flashAlpha - dt * 1.4);

    // 0. 104 BPM 锁拍：热身段每 2 拍 1 圈（beatMult=0.5 → 88 BPM 等效，1.000s/圈），主律动全拍 1 圈/拍（104 BPM）
    //    每帧实时对齐目标速度（第 4 跳完成瞬间无缝切入 104 BPM，无需缓动过渡以免拍点漂移）
    this.bpm = this.getTargetBPM(this.paceClears);

    if (this.jumpBufferTimer > 0) this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
    if (this.landingSquashTimer > 0) this.landingSquashTimer = Math.max(0, this.landingSquashTimer - dt);
    if (this.frenzyPopTimer > 0) this.frenzyPopTimer = Math.max(0, this.frenzyPopTimer - dt);
    if (this.doubleSpinTimer > 0) this.doubleSpinTimer = Math.max(0, this.doubleSpinTimer - dt);

    // 粒子/冲击波/飘字：上限保护 + 尾部交换 pop()（O(1) 删除，替代 splice）
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += (p.gravity ?? 680) * dt;
      p.rot += (p.vRot ?? 0) * dt;
      if (p.life <= 0) {
        const last = this.particles.pop();
        if (i < this.particles.length) this.particles[i] = last;
      }
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.life -= dt;
      const prog = 1 - Math.max(0, sw.life / sw.maxLife);
      sw.rx = 36 + (sw.maxRx - 36) * (1 - Math.pow(1 - prog, 2.4));
      if (sw.life <= 0) {
        const last = this.shockwaves.pop();
        if (i < this.shockwaves.length) this.shockwaves[i] = last;
      }
    }

    for (let i = this.floatingScores.length - 1; i >= 0; i--) {
      const fs = this.floatingScores[i];
      fs.life -= dt;
      fs.y += fs.vy * dt;
      fs.vy *= 0.92;
      if (fs.life <= 0) {
        const last = this.floatingScores.pop();
        if (i < this.floatingScores.length) this.floatingScores[i] = last;
      }
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      // v0.1.4：冻帧只冻画面，不再丢失节拍时间——记账，冻帧结束后以 ≤0.5x 速度分摊补回相位
      this._hitstopDebt = Math.min(0.12, (this._hitstopDebt || 0) + dt);
      return;
    }

    if (this.shakePower > 0) {
      this.shakePower = Math.max(0, this.shakePower - dt * 62);
    }

    if (this.isFever) {
      this.feverLeftSec -= dt;
      if (this.feverLeftSec <= 0) {
        // 出 Fever：结束瞬间对齐下一个整拍（phase→0.02，4 拍后恰在音乐整拍上切回主律动）+ 1 圈余韵护体
        this.isFever = false;
        this.feverEnergy = 0;
        this.phase = 0.02;
        this.prevPhase = 0.02;
        this.roundJudged = false;
        this.whooshPlayedThisRound = false;
        this.slapPlayedThisRound = false;
        this.postFeverGraceRopes = 1;
        this.doubleTappedInAir = false;
        this.callbacks.onFeverChange?.(false);
        this.callbacks.onFeverExit?.(this.getSnapshot());
      }
    }

    // 2. 推进绳子相位（紫绳鬼步在头顶 0.12~0.33 区间触发子弹时间慢拍）
    // 2.0 开局预备缓冲：柴犬先做 0.45s 预备摇绳蓄力，不推进致命判定；
    // 但暖场期间允许玩家直接点击起跳（见 onTap），所以这里只做倒计时，不冻结输入响应
    if (this.warmupTimer > 0) {
      this.warmupTimer = Math.max(0, this.warmupTimer - dt);
      if (this.warmupTimer > 0) {
        this.heroSprite.update(dt);
        this.callbacks.onStateChange?.(this.getSnapshot());
        return;
      }
    }

    let speedMult = 1.0;
    // 紫绳鬼步（paceClears >= 28）：phase 仍按完整 2 拍推进（speedMult=0.5 → 1.000s/圈，不破坏 104 BPM 整拍），
    // 视觉绳用纯函数 _mapRopePhase(phase) 映射：头顶悬停蓄力 → 0.36 起 ease-in 加速甩下 → phase=0.50 精确过脚。
    const feintHold = this.ropeMode === 'feint' && !this.isFever && this.paceClears >= 28;
    if (feintHold) speedMult = 0.5;
    if (this.isFever) speedMult *= 1.0; // 104 BPM 锁拍：暴走期同样严格每拍 1 圈（0.5769s）

    // 已移除前 2 跳 0.18x 子弹时间刹停（它会突然把绳子刹停，制造"卡顿/发粘"错觉）；保留开局 1 次金色元气护盾兜底
    this.tutorialSlowActive = false;

    let phaseDt = dt;
    if (this._hitstopDebt > 0) {
      const extra = Math.min(this._hitstopDebt, dt * 0.5);
      this._hitstopDebt -= extra;
      phaseDt += extra;
    }
    const phaseDelta = (this.bpm / 60) * phaseDt * speedMult;
    this.prevPhase = this.phase;
    this.phase += phaseDelta;
    // 绳子渲染相位：普通/双摇/金绳 = phase；紫绳鬼步 = 纯函数映射（视觉与判定不再分离）
    this.ropePhase = this._mapRopePhase(this.phase);

    // 记录刀光轨迹历史（固定槽位原地覆写，避免每帧对象分配与数组搬家）
    const curveNow = this.computeRopeCurve(this.ropePhase);
    const HMAX = 6;
    const slot = this._ropeHistoryNext;
    const prevSlot = this.ropeHistory[slot];
    if (prevSlot) {
      prevSlot.lx = curveNow.lx; prevSlot.ly = curveNow.ly; prevSlot.midX = curveNow.midX;
      prevSlot.ctrlY = curveNow.ctrlY; prevSlot.rx = curveNow.rx; prevSlot.ry = curveNow.ry; prevSlot.phase = curveNow.phase;
    } else {
      this.ropeHistory[slot] = curveNow;
    }
    this._ropeHistoryNext = (slot + 1) % HMAX;
    this._ropeHistoryLen = Math.min(HMAX, this._ropeHistoryLen + 1);

    // 听觉预告 (0.26)
    if (!this.whooshPlayedThisRound && this.phase >= 0.26) {
      this.whooshPlayedThisRound = true;
      this.callbacks.onBeatCue?.({ bpm: this.bpm, ropeMode: this.ropeMode, isFever: this.isFever });
    }

    // 绳子抽击圆台最低点 (0.50)：音画同步触发鼓点 + 抽地脆响 + 贴地气浪烟尘
    if (!this.slapPlayedThisRound && this.phase >= 0.495) {
      this.slapPlayedThisRound = true;
      this.spawnFloorSlapVfx();
      this.callbacks.onFloorSlap?.({ bpm: this.bpm, isFever: this.isFever, skinKey: this.skinKey });
    }

    // 2.5 物理过绳保底：绳子扫过地面瞬间（0.50 附近）角色双脚已跃起 >= 32px → 直接算过绳成功，杜绝“半空假摔”
    if (!this.roundJudged && !feintHold && this.prevPhase < 0.50 && this.phase >= 0.50 && this.isAirborne && Math.abs(this.heroYOffset) >= 32) {
      this.roundJudged = true;
      // v0.1.4：物理保底只给 CLOSE（原 GREAT 导致「提前 400ms 乱按」比「提前 190ms」评级更高）
      this.handleSuccess('CLOSE');
    }

    // 2.6 Fever 2.0 自动连跳：绳子到 0.42 且本圈未判 → 引擎自动高跳；每第 3 跳播 'double' 360° 炫技 + 金色音爆环
    if (this.isFever && !this.roundJudged && this.phase >= 0.42) {
      if (this.isAirborne) {
        // 已起跳但本圈还没判（例如起跳点早于 0.42）：到 0.42 直接判本圈 ++
        if (!this.roundJudged) {
          this.roundJudged = true;
          this.feverAutoJumpCount += 1;
          this.handleSuccess('GREAT');
        }
      } else {
        this.feverAutoJumpCount += 1;
        const fancy = (this.feverAutoJumpCount % 3 === 0);
        this.isAirborne = true;
        this.doubleTappedInAir = false;
        this.doubleSpinTimer = fancy ? 0.30 : 0;
        this.landingSquashTimer = 0;
        this.jumpDuration = Math.max(0.22, Math.min(0.42, (60 / this.bpm) * 0.58));
        this.jumpTimer = 0;
        this.heroSprite.play(fancy ? 'double' : 'jump', true);
        if (fancy) {
          this.triggerJuice({ shake: 10, zoom: 1.030, flashColor: '#FFD166', flashAlpha: 0.16 });
          this.spawnShockwave('#FFD166', 230, 7);
        }
        this.roundJudged = true;
        this.handleSuccess('GREAT');
      }
    }

    // 2.6.5 出 Fever 后第 1 圈的余韵护体：惯性连点早跳或漏跳都自动安全跃过，不判绊倒
    if (!this.isFever && this.postFeverGraceRopes > 0 && !this.roundJudged) {
      const beatSecG = 60 / this.bpm;
      const earlyPhase = 0.5 - ((GAME_CONFIG.judge.greatMs + GAME_CONFIG.judge.forgivenessMs + 40) / 1000) / beatSecG;
      if (!this.isAirborne && this.phase >= earlyPhase) {
        // 漏跳到安全线：自动起跳兜底
        this.isAirborne = true;
        this.jumpTimer = 0;
        this.jumpDuration = Math.max(0.22, Math.min(0.42, beatSecG * 0.58));
        this.heroSprite.play('jump', true);
      }
      if (this.isAirborne && (this.phase >= 0.48 || this.prevPhase < 0.5 && this.phase >= 0.48)) {
        this.postFeverGraceRopes -= 1;
        this.roundJudged = true;
        this.handleSuccess('GREAT');
      }
    }

    // 错过底部判定区 -> 绊倒或护盾救回
    // 第 5 跳（切入 104 BPM 第 1 圈）speedupGrace=1：不耗护盾的 1 圈适应宽窗，自动托底救起
    // v0.1.4：漏判线与 onTap 判定口径统一——以 centerPhase(0.45) 为中心、按实际圈时长（紫绳 2 拍）换算，
    //         消除 phase 0.797~0.847 之间「点了也起跳但必摔」的 29ms 死区
    const centerP = GAME_CONFIG.judge.centerPhase ?? 0.45;
    const roundSecM = (60 / this.bpm) / speedMult;
    const missThreshold =
      centerP + ((GAME_CONFIG.judge.greatMs + GAME_CONFIG.judge.forgivenessMs) / 1000) / roundSecM;
    if (!this.roundJudged && this.prevPhase <= missThreshold && this.phase > missThreshold) {
      if (this.speedupGrace > 0) {
        this.speedupGrace = 0;
        this.roundJudged = true;
        if (!this.isAirborne) {
          this.isAirborne = true;
          this.jumpTimer = 0;
          this.jumpDuration = 0.30;
          this.heroSprite.play('jump', true);
        }
        this.spawnFloatingScore('适应宽窗!', '#00F5D4', 1.1);
        this.callbacks.onJudge?.({ tag: 'SHIELD', delta: 0, score: this.score, combo: this.combo, isFever: this.isFever });
        this.callbacks.onStateChange?.(this.getSnapshot());
      } else {
        this.handleTrip();
        return;
      }
    }

    // 2.8 混合锁相环（PLL）：bgm_main.mp3 的重底鼓在 bgmT = 0.0（每 0.5769s），而跳绳过脚抽地/起跳在 phase = 0.50。
    //     因此目标相位必须把 phase=0.50 对齐到 bgmT=0：targetPhase = ((t / cycleSec) + 0.5) % 1。
    //     热身段 60 BPM 时 cycleSec = 1.000s（2 拍），绝不能拿 0.5s 去拽 1.0s 的热身绳；误差用最短环向差。
    // 柔和化 PLL（阻尼 0.06）：只在 104 BPM 主律动匀速段、且误差 25~160ms 时微调，消除肉眼可见的绳速抽搐
    // v0.1.4 锁拍 2.0：
    //   ① 软校正改为帧率无关（gain = dt*3.75，60fps ≈ 原 0.06，120Hz 不再翻倍）；
    //   ② 新增「可重新入锁」：误差 >160ms 持续 0.2s（切后台/静音/出 Fever/InnerAudio 起播延迟）时，
    //      在本圈已判定后的回摆段（phase>0.55）直接硬对齐到目标相位，绝不跨越判定区、不重复触发音效；
    //   ③ Fever 期间同样锁拍（Fever 曲也是 104 BPM、入场时从 0 起播，与 phase≈0.5 天然对齐）。
    const bgmT = this._readBgmTime();
    if (bgmT != null && !this.warmupTimer && !feintHold && this.paceClears >= 4) {
      const cycleSec = 60 / this.bpm;                       // 主律动 104 BPM → 0.5769s
      const targetPhase = ((bgmT / cycleSec) + 0.5) % 1;
      let err = this.phase - targetPhase;
      if (err > 0.5) err -= 1;
      if (err < -0.5) err += 1;
      const errMs = err * cycleSec * 1000;                  // 正：引擎超前于音乐；负：引擎落后
      const absMs = Math.abs(errMs);
      this._pllBadSec = absMs > 160 ? (this._pllBadSec || 0) + dt : 0;
      if (absMs >= 25 && absMs <= 160) {
        this.phase -= err * Math.min(1, dt * 3.75);
        this.ropePhase = this._mapRopePhase(this.phase);
        this.pllReported.jumps += 1;
        this.pllReported.lastErrorMs = Math.round(errMs);
        if (absMs > this.pllReported.maxJumpMs) this.pllReported.maxJumpMs = Math.round(absMs);
      } else if (this._pllBadSec > 0.2 && this.roundJudged && this.phase > 0.55) {
        let relock = null;
        if (targetPhase > 0.55 && targetPhase < 0.97) relock = targetPhase;   // 同在回摆段：原地对齐
        else if (targetPhase < 0.2) relock = 1 + targetPhase;                // 目标已进下一圈前段：跨圈对齐（交给下方整圈逻辑）
        if (relock != null) {
          this.phase = relock;
          this.prevPhase = relock;
          this.ropePhase = this._mapRopePhase(this.phase % 1);
          this._pllBadSec = 0;
          this.pllReported.relocks = (this.pllReported.relocks || 0) + 1;
          this.pllReported.lastErrorMs = Math.round(errMs);
        }
      }
    }

    // 完成一整圈 -> 进入下一拍并触发头顶反拍电子律动
    if (this.phase >= 1.0) {
      this.phase -= 1.0;
      this.ropePhase = this._mapRopePhase(this.phase);
      this.roundJudged = false;
      this.whooshPlayedThisRound = false;
      this.slapPlayedThisRound = false;
      if (this.speedupGrace > 0 && this._graceRounds > 0) {
        this._graceRounds -= 1;
        if (this._graceRounds <= 0) this.speedupGrace = 0;
      }
      this.ropeMode = this.pickNextRopeMode();
      this.callbacks.onModePreview?.(this.ropeMode);
      this.callbacks.onUpbeat?.({ bpm: this.bpm, combo: this.combo, isFever: this.isFever });
    }

    // 3. 爆发式非对称弹射跳跃物理（起跳极速蹿升、最高点清晰滞空、干脆落地回弹）
    if (this.isAirborne) {
      this.jumpTimer += dt;
      const t = Math.min(1, this.jumpTimer / this.jumpDuration);
      const maxJumpH = this.doubleTappedInAir ? 236 : 186;
      const snappyArc = Math.pow(Math.sin(t * Math.PI), 0.62);   // 离地爆发更快、落地更干脆
      this.heroYOffset = -snappyArc * maxJumpH;
      if (t >= 1) {
        this.isAirborne = false;
        this.heroYOffset = 0;
        this.landingSquashTimer = 0.14;
        this.heroSprite.play('idle', true);
        // 落地瞬间消化预输入缓冲：仅当绳子相位处于可起跳窗口（0.18~0.62）才自动起跳，
        // 避免刚落地时 phase 还太早（空跳/过早判罚）；窗口外保留缓冲等下一帧。
        if (this.jumpBufferTimer > 0 && !this.isFever && !this.roundJudged && this.phase >= 0.14 && this.phase <= 0.65) {
          this.jumpBufferTimer = 0;
          this.onTap();
        }
      }
    }

    this.heroSprite.update(dt);
    this.callbacks.onStateChange?.(this.getSnapshot());
  }

  /** 读取 BGM 当前播放时间（秒）；切歌/切后台恢复（时间回退或跳变 >0.4s）时返回 null，由引擎重新锚定
   *  v0.1.4：真机 InnerAudio.currentTime 常以 ~250ms 粗粒度刷新，原样喂 PLL 会追着陈旧值锯齿抖动；
   *  这里在两次原始读数之间按真实流逝时间线性外推（最多外推 0.3s）。 */
  _readBgmTime() {
    let t = null;
    try { t = this.callbacks.getBgmTime ? this.callbacks.getBgmTime() : null; } catch (_) { t = null; }
    if (!Number.isFinite(t) || t < 0) { this._bgmRawT = null; return null; }
    const nowMs = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    if (this._bgmRawT == null || t !== this._bgmRawT) { this._bgmRawT = t; this._bgmRawAt = nowMs; }
    else t = t + Math.min(0.3, Math.max(0, (nowMs - this._bgmRawAt) / 1000));
    if (this._pllPrevBgmT != null) {
      const delta = t - this._pllPrevBgmT;
      if (delta < -0.05 || delta > 0.4) { this._pllPrevBgmT = t; return null; }
    }
    this._pllPrevBgmT = t;
    return t;
  }

  /** 供外部主循环每帧调用一次，彻底消除双 rAF 覆盖 HUD 的闪烁 */
  step(ts) {
    if (!Number.isFinite(this.lastTs)) this.lastTs = ts;
    const rawDt = (ts - this.lastTs) / 1000;
    if (!Number.isFinite(rawDt) || rawDt < 0 || rawDt > 0.5) this.lastTs = ts;
    const dt = Math.max(0, Math.min(0.05, (ts - this.lastTs) / 1000));
    this.lastTs = ts;

    if (this.running) {
      this.update(dt);
    } else if (this.attractMode) {
      this.updateAttract(dt);
    } else {
      this.cameraZoom += (1.0 - this.cameraZoom) * Math.min(1, dt * 12);
      this.flashAlpha = Math.max(0, this.flashAlpha - dt * 1.4);
      if (this.shakePower > 0) this.shakePower = Math.max(0, this.shakePower - dt * 62);
      this.heroSprite.update(dt);
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.life -= dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += (p.gravity ?? 680) * dt;
        p.rot += (p.vRot ?? 0) * dt;
        if (p.life <= 0) {
          const last = this.particles.pop();
          if (i < this.particles.length) this.particles[i] = last;
        }
      }
      for (let i = this.shockwaves.length - 1; i >= 0; i--) {
        const sw = this.shockwaves[i];
        sw.life -= dt;
        if (sw.life <= 0) {
          const last = this.shockwaves.pop();
          if (i < this.shockwaves.length) this.shockwaves[i] = last;
        }
      }
    }
  }

  getRopeEndpoints(phase = this.ropePhase) {
    const { turnerLeft, turnerRight } = GAME_CONFIG.anchors;
    const angle = phase * Math.PI * 2;
    const handRadius = 24;
    return {
      lx: turnerLeft.x + turnerLeft.handOffsetX + Math.sin(angle) * handRadius * 0.5,
      ly: turnerLeft.y + turnerLeft.handOffsetY - Math.cos(angle) * handRadius,
      rx: turnerRight.x + turnerRight.handOffsetX - Math.sin(angle) * handRadius * 0.5,
      ry: turnerRight.y + turnerRight.handOffsetY - Math.cos(angle) * handRadius,
      angle,
    };
  }

  /** 修复后的真实 3D 透视二次贝塞尔跳绳轨迹 */
  computeRopeCurve(phase = this.ropePhase) {
    const { groundY } = GAME_CONFIG.anchors;
    const { lx, ly, rx, ry, angle } = this.getRopeEndpoints(phase);
    const midX = (lx + rx) / 2;
    const centerHandY = (ly + ry) / 2;
    const verticalSwing = -Math.cos(angle); // -1(头顶) .. +1(脚底)

    // 二次贝塞尔曲线在 t=0.5 处的中点 Y = 0.5*centerHandY + 0.5*ctrlY
    // 因此要让最低点贴在圆台鞋底 (groundY + 7)，ctrlY 必须 = 2*(groundY + 7) - centerHandY
    const groundTouchY = groundY + 7;
    const bottomCtrlY = 2 * groundTouchY - centerHandY;
    const topPeakMidY = centerHandY - 210;
    const topCtrlY = 2 * topPeakMidY - centerHandY;

    // 当绳子处于前后水平相位 (verticalSwing ≈ 0) 时叠加自然重力悬链垂度，绝不拉成死板水平直线
    const gravitySag = (1 - Math.abs(verticalSwing)) * (phase >= 0.5 ? 58 : 34);

    const ctrlY = verticalSwing >= 0
      ? centerHandY + verticalSwing * (bottomCtrlY - centerHandY) + gravitySag
      : centerHandY - Math.abs(verticalSwing) * (centerHandY - topCtrlY) + gravitySag;

    return { lx, ly, midX, ctrlY, rx, ry, phase };
  }

  resolveRopePalette() {
    if (this.isFever) {
      const hue = Math.floor((performance.now() * 0.35) % 360);
      return {
        stroke: `hsl(${hue}, 100%, 65%)`,
        glow: 'rgba(0, 245, 212, 0.95)',
        blade: 'rgba(0, 245, 212, 0.24)',
        width: 12,
      };
    }
    if (this.ropeMode === 'double') {
      return { stroke: '#FFD166', glow: 'rgba(255, 196, 0, 0.96)', blade: 'rgba(255, 209, 102, 0.28)', width: 12 };
    }
    if (this.ropeMode === 'feint') {
      return { stroke: '#D08BFF', glow: 'rgba(199, 125, 255, 0.96)', blade: 'rgba(199, 125, 255, 0.28)', width: 12 };
    }
    const skin = ROPE_SKINS[this.skinKey] || ROPE_SKINS.classic;
    // 经典绳随连击数自动进化形态：珍珠白 -> 电弧青 -> 烈焰金
    if (this.skinKey === 'classic') {
      if (this.combo >= 24) {
        return { stroke: '#FFE066', glow: 'rgba(255, 183, 3, 0.92)', blade: 'rgba(255, 209, 102, 0.22)', width: 11 };
      }
      if (this.combo >= 10) {
        return { stroke: '#72EFDD', glow: 'rgba(0, 245, 212, 0.88)', blade: 'rgba(0, 245, 212, 0.20)', width: 10.5 };
      }
    }
    return { stroke: skin.color, glow: skin.glow, blade: 'rgba(255, 255, 255, 0.18)', width: skin.width };
  }

  drawProceduralRope(ctx) {
    const cur = this.computeRopeCurve(this.ropePhase);
    const pal = this.resolveRopePalette();
    const isFront = this.ropePhase < 0.5; // 下落阶段走身前
    const mainW = isFront ? Math.max(11, pal.width) : Math.max(6.5, pal.width * 0.68);

    ctx.save();
    ctx.lineCap = 'round';

    // 1. 破风刀光扇面残影 (利用历史帧绘制渐变挥砍弧光)
    const hLen = this._ropeHistoryLen || 0;
    if (hLen > 1) {
      for (let i = 0; i < hLen - 1; i++) {
        // 环形缓冲按时间从旧到新读取（_ropeHistoryNext 指向最旧槽位）
        const hCurve = this.ropeHistory[(this._ropeHistoryNext + i) % hLen];
        if (!hCurve) continue;
        // 只在同层（同为身前或同为身后）绘制残影，防止跨层穿模
        // v0.1.4 修正：原条件写反（只画异层残影 → 身后刀光穿到人物前面、同层刀光几乎从不显示）
        if ((hCurve.phase < 0.5) !== isFront) continue;
        const ratio = (i + 1) / hLen;
        ctx.save();
        ctx.globalAlpha = ratio * (this.isFever || this.ropeMode !== 'normal' ? 0.26 : 0.14);
        ctx.strokeStyle = pal.stroke;
        ctx.lineWidth = mainW * (0.35 + 0.5 * ratio);
        ctx.beginPath();
        ctx.moveTo(hCurve.lx, hCurve.ly);
        ctx.quadraticCurveTo(hCurve.midX, hCurve.ctrlY, hCurve.rx, hCurve.ry);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 2. 魔性皮肤专属程序化造型 vs 标准发光绳（发光用外层宽描边模拟，不用 shadowBlur）
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    const isRamenLook = this.skinKey === 'ramen' && this.ropeMode === 'normal' && !this.isFever;
    // 外层光晕：普通/金绳/紫绳/Fever 都画（拉面造型除外），强弱按状态区分
    if (!isRamenLook) {
      ctx.save();
      ctx.globalAlpha = (this.isFever || this.ropeMode !== 'normal') ? 0.30 : 0.20;
      ctx.strokeStyle = pal.glow; ctx.lineWidth = mainW + 10;
      ctx.beginPath(); ctx.moveTo(cur.lx, cur.ly);
      ctx.quadraticCurveTo(cur.midX, cur.ctrlY, cur.rx, cur.ry); ctx.stroke();
      ctx.restore();
    }

    if (this.skinKey === 'scallion' && this.ropeMode === 'normal' && !this.isFever) {
      // 山东大葱：两端葱白 + 中段翠绿葱叶双色渐变
      const g = ctx.createLinearGradient(cur.lx, cur.ly, cur.rx, cur.ry);
      g.addColorStop(0.00, '#FFFDF5');
      g.addColorStop(0.22, '#E9F7CA');
      g.addColorStop(0.45, '#4AD66D');
      g.addColorStop(0.78, '#2DC653');
      g.addColorStop(1.00, '#FFFDF5');
      ctx.strokeStyle = g;
      ctx.lineWidth = mainW + 3;
      ctx.beginPath();
      ctx.moveTo(cur.lx, cur.ly);
      ctx.quadraticCurveTo(cur.midX, cur.ctrlY, cur.rx, cur.ry);
      ctx.stroke();
    } else if (this.skinKey === 'ramen' && this.ropeMode === 'normal' && !this.isFever) {
      // 兰州拉面：双股金黄波浪劲道面条
      for (const offset of [-3.5, 3.5]) {
        ctx.strokeStyle = offset < 0 ? '#FFE17D' : '#FFF3C4';
        ctx.lineWidth = mainW * 0.58;
        ctx.beginPath();
        ctx.moveTo(cur.lx, cur.ly);
        ctx.quadraticCurveTo(cur.midX, cur.ctrlY + offset * 2.2, cur.rx, cur.ry);
        ctx.stroke();
      }
    } else {
      ctx.strokeStyle = pal.stroke;
      ctx.lineWidth = mainW;
      ctx.beginPath();
      ctx.moveTo(cur.lx, cur.ly);
      ctx.quadraticCurveTo(cur.midX, cur.ctrlY, cur.rx, cur.ry);
      ctx.stroke();
    }

    // 3. 高亮能量芯线（拉面双股面条造型不画中轴白芯）
    ctx.shadowBlur = 0; ctx.shadowColor = 'transparent';
    if (!isRamenLook) {
      ctx.lineWidth = Math.max(2.5, mainW * 0.34);
      ctx.strokeStyle = 'rgba(255,255,255,0.92)';
      ctx.beginPath();
      ctx.moveTo(cur.lx, cur.ly);
      ctx.quadraticCurveTo(cur.midX, cur.ctrlY, cur.rx, cur.ry);
      ctx.stroke();
    }

    // 快充数据线专属银色 Type-C 接口端头
    if (this.skinKey === 'cable') {
      ctx.fillStyle = '#E2E8F0';
      ctx.beginPath(); ctx.arc(cur.lx, cur.ly, 6, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(cur.rx, cur.ry, 6, 0, Math.PI * 2); ctx.fill();
    }

    // 双手握绳端点 6.5px 暖白描边小握把圆点，增强柴犬握绳连接感
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(92,43,41,0.55)';
    ctx.fillStyle = '#FFF6E4';
    ctx.beginPath(); ctx.arc(cur.lx, cur.ly, 6.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(cur.rx, cur.ry, 6.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

    ctx.restore();
  }

  /** 预烘焙 128x32 径向软阴影贴图：每帧直接 drawImage 复用，不再反复建 RadialGradient */
  _getShadowSprite() {
    if (this._shadowSprite !== undefined) return this._shadowSprite;
    let cv = null;
    try {
      if (typeof document !== 'undefined') {
        cv = document.createElement('canvas');
        cv.width = 128; cv.height = 32;
        const c2 = cv.getContext('2d');
        c2.save();
        c2.translate(64, 16);
        c2.scale(1, 0.25);
        const g = c2.createRadialGradient(0, 0, 0, 0, 0, 64);
        g.addColorStop(0.00, 'rgba(74, 58, 48, 0.30)');
        g.addColorStop(0.45, 'rgba(74, 58, 48, 0.17)');
        g.addColorStop(0.80, 'rgba(74, 58, 48, 0.04)');
        g.addColorStop(1.00, 'rgba(74, 58, 48, 0)');
        c2.fillStyle = '#000000';
        c2.fillStyle = g;
        c2.beginPath();
        c2.arc(0, 0, 64, 0, Math.PI * 2);
        c2.fill();
        c2.restore();
      }
    } catch (_) { cv = null; }
    this._shadowSprite = cv;
    return cv;
  }

  drawSoftShadow(ctx, x, y, rx, ry, strength = 1, alphaCenter = 0.28) {
    const sprite = this._getShadowSprite();
    if (sprite) {
      ctx.save();
      // 贴图基准 alphaCenter=0.30，按 strength 与目标 alphaCenter 缩放
      ctx.globalAlpha = Math.max(0, Math.min(1, strength * (alphaCenter / 0.30)));
      ctx.drawImage(sprite, x - rx, y - ry, rx * 2, ry * 2);
      ctx.restore();
      return;
    }
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, ry / rx);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    g.addColorStop(0.00, `rgba(74, 58, 48, ${alphaCenter * strength})`);
    g.addColorStop(0.45, `rgba(74, 58, 48, ${alphaCenter * 0.58 * strength})`);
    g.addColorStop(0.80, `rgba(74, 58, 48, ${alphaCenter * 0.14 * strength})`);
    g.addColorStop(1.00, 'rgba(74, 58, 48, 0)');
    ctx.fillStyle = '#000000';
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawGroundGuides(ctx) {
    // 双环卡点靶心（与舞台同一相机变换下绘制，随镜头缩放一起动，始终贴合脚底）
    this.drawDualRingReticle(ctx);

    const { heroX, groundY, turnerLeft, turnerRight } = GAME_CONFIG.anchors;
    const jumpH = Math.abs(this.heroYOffset);
    const heightRatio = Math.max(0.28, 1 - jumpH / 290);

    // 注意：此处必须配对 ctx.save() 与 ctx.restore()，防止提前弹出 render() 的相机栈！
    ctx.save();

    // 1. 软阴影
    this.drawSoftShadow(ctx, heroX, groundY - 3, 60 * heightRatio, 15 * heightRatio, 1, 0.29);
    this.drawSoftShadow(ctx, turnerLeft.x, turnerLeft.y - 3, 46, 12, 0.84, 0.28);
    this.drawSoftShadow(ctx, turnerRight.x, turnerRight.y - 3, 46, 12, 0.84, 0.28);

    // 2. 贴地扩散音爆冲击波环
    for (const sw of this.shockwaves) {
      const alpha = Math.max(0, sw.life / sw.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha * 0.88;
      ctx.strokeStyle = sw.color;
      ctx.lineWidth = sw.lineWidth * alpha;
      ctx.beginPath();
      ctx.ellipse(sw.x, sw.y, sw.rx, sw.rx * 0.29, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  /** 双环卡点靶心：固定内环 rx=54 + 从 phase 0.05 匀速收缩的外环（phase 0.50 恰好重合） */
  drawDualRingReticle(ctx) {
    if (!this.running) return;
    const base = GAME_CONFIG.anchors;
    const cx = base.heroX;
    const cy = base.groundY + 3;
    const rx = 54, sq = 0.28;
    const inSweet = this.phase >= 0.36 && this.phase <= 0.54;
    // 内环：深棕底描边 + 暖白/青内圈（解决米白圆台撞色看不清）
    ctx.save();
    ctx.lineWidth = 9;
    ctx.strokeStyle = 'rgba(92,43,41,0.85)';
    ctx.beginPath(); ctx.ellipse(cx, cy, rx, rx * sq, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 4.5;
    ctx.strokeStyle = inSweet ? '#00F5D4' : 'rgba(255,253,240,0.95)';
    ctx.beginPath(); ctx.ellipse(cx, cy, rx, rx * sq, 0, 0, Math.PI * 2); ctx.stroke();
    // 外环：phase 0.05 → 0.50 匀速从大圈收到 rx=54 与内环重合
    if (this.phase >= 0.05 && this.phase <= 0.62) {
      const k = Math.max(0, Math.min(1, (this.phase - 0.05) / 0.45));
      const rOuter = rx + (1 - k) * 250;
      const fade = this.phase > 0.50 ? Math.max(0, 1 - (this.phase - 0.50) / 0.12) : 1;
      let col;
      if (inSweet) col = `rgba(0, 245, 212, ${0.98 * fade})`;
      else if (this.ropeMode === 'double') col = `rgba(255, 209, 102, ${0.95 * fade})`;
      else if (this.ropeMode === 'feint') col = `rgba(199, 125, 255, ${0.95 * fade})`;
      else if (this.isFever) col = `rgba(0, 245, 212, ${0.92 * fade})`;
      else col = `rgba(255, 255, 255, ${0.86 * fade})`;
      ctx.lineWidth = inSweet ? 8 : 4;
      ctx.strokeStyle = col;
      ctx.beginPath(); ctx.ellipse(cx, cy, rOuter, rOuter * sq, 0, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
  }

  /** 计算主角实时弹性形变 (Squash & Stretch) 与特技微倾角 */
  computeHeroDeform() {
    let sx = 1.0, sy = 1.0, tilt = 0;
    if (this.isAirborne) {
      const t = Math.min(1, this.jumpTimer / Math.max(0.01, this.jumpDuration));
      if (t < 0.24) {
        // 起跳蹿升纵向拉伸
        const k = 1 - t / 0.24;
        sx = 1 - 0.12 * k;
        sy = 1 + 0.15 * k;
      } else if (t > 0.36 && t < 0.64) {
        // 最高点轻盈舒展
        sx = 1.04;
        sy = 0.96;
      } else if (t >= 0.78) {
        // 下落预备
        const k = (t - 0.78) / 0.22;
        sx = 1 - 0.06 * k;
        sy = 1 + 0.07 * k;
      }
      if (this.doubleSpinTimer > 0) {
        const k = this.doubleSpinTimer / 0.28;
        tilt = Math.sin(k * Math.PI * 2) * 0.14;
        sx *= 1 + 0.08 * Math.sin(k * Math.PI);
        sy *= 1 + 0.08 * Math.sin(k * Math.PI);
      }
    } else if (this.landingSquashTimer > 0) {
      // 落地 Q 弹下压回弹
      const k = this.landingSquashTimer / 0.14;
      const spring = Math.sin(k * Math.PI);
      sx = 1 + 0.14 * spring;
      sy = 1 - 0.13 * spring;
    } else if (this.running) {
      // 局内站立等待态：双脚钉死地面（heroYOffset=0），以脚底为轴心严格随节拍脉冲做压膝蓄力微屈
      // 60fps 丝滑零抽搐；beat 在 phase=0.25 时到 1（压膝最深），phase=0.75 时归 0（回弹直立）
      const beat = Math.pow(0.5 + 0.5 * Math.sin(this.phase * Math.PI * 2 - Math.PI / 2), 1.6);
      sx = 1 + 0.026 * beat;
      sy = 1 - 0.032 * beat;
      tilt = Math.sin(this.phase * Math.PI) * 0.018;
    }
    if (this.frenzyPopTimer > 0) {
      // Fever 狂点欢呼 Q 弹脉冲
      const k = this.frenzyPopTimer / 0.14;
      const pop = Math.sin(k * Math.PI);
      sx *= 1 + 0.10 * pop;
      sy *= 1 + 0.08 * pop;
    }
    return { sx, sy, tilt };
  }

  /** 绘制角色专属光环：Fever 全息音浪护盾 + 金绳滞空二连点瞄准圈 */
  drawHeroAuras(ctx) {
    const { heroX, groundY } = GAME_CONFIG.anchors;
    const centerY = groundY + this.heroYOffset - 115;

    // 0. 开局新手元气护盾：角色周身柔和微光环
    if (this.running && this.starterShieldAvailable) {
      const pulse = 1 + 0.03 * Math.sin(performance.now() * 0.008);
      const r = 96 * pulse;
      ctx.save();
      const gs = ctx.createRadialGradient(heroX, centerY, r * 0.5, heroX, centerY, r);
      gs.addColorStop(0, 'rgba(255, 209, 102, 0)');
      gs.addColorStop(0.78, 'rgba(255, 209, 102, 0.10)');
      gs.addColorStop(1, 'rgba(255, 209, 102, 0.42)');
      ctx.fillStyle = '#000000';
      ctx.fillStyle = gs;
      ctx.beginPath(); ctx.arc(heroX, centerY, r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(255, 236, 168, 0.72)';
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(heroX, centerY, r, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }

    // 1. Fever 音浪护盾气泡（让玩家直观看到免死金牌在线）
    if (this.isFever && this.feverShieldAvailable) {
      const pulse = 1 + 0.04 * Math.sin(performance.now() * 0.01);
      const r = 112 * pulse;
      ctx.save();
      const g = ctx.createRadialGradient(heroX, centerY, r * 0.55, heroX, centerY, r);
      g.addColorStop(0, 'rgba(0, 245, 212, 0)');
      g.addColorStop(0.82, 'rgba(56, 189, 248, 0.16)');
      g.addColorStop(1, 'rgba(0, 245, 212, 0.62)');
      ctx.fillStyle = '#000000';
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(heroX, centerY, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(180, 255, 248, 0.78)';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([14, 10]);
      ctx.beginPath();
      ctx.arc(heroX, centerY, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 2. 金绳滞空期间尚未二连点：围绕主角显示急速收缩的金色连击环，强烈暗示“立刻再点一下！”
    if (this.running && this.isAirborne && this.ropeMode === 'double' && !this.doubleTappedInAir) {
      const t = Math.min(1, this.jumpTimer / Math.max(0.01, this.jumpDuration));
      const r = 148 - t * 65;
      ctx.save();
      ctx.shadowColor = 'transparent';
      ctx.shadowBlur = 0;
      // 外圈柔光（11px 半透明）先画，再叠 5px 金色内环
      ctx.strokeStyle = 'rgba(255,200,0,0.35)'; ctx.lineWidth = 11;
      ctx.beginPath();
      ctx.arc(heroX, centerY, Math.max(68, r), 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#FFD166';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(heroX, centerY, Math.max(68, r), 0, Math.PI * 2);
      ctx.stroke();
      ctx.font = '900 24px "PingFang SC", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 6;
      ctx.strokeStyle = '#5C2B29';
      ctx.strokeText('再点! +3', heroX, centerY - r - 12);
      ctx.fillStyle = '#FFD166';
      ctx.fillText('再点! +3', heroX, centerY - r - 12);
      ctx.restore();
    }
  }

  /** 绘制高连击 / Fever 边缘漫画速度线与闪烁氛围框 */
  drawEdgeSpeedVfx(ctx, W, H) {
    // 紫绳鬼步子弹时间：四周微暗聚焦主角
    if (this.feintFocusBlend > 0.02) {
      ctx.save();
      const vg = ctx.createRadialGradient(W / 2, H * 0.56, 150, W / 2, H * 0.56, W * 0.85);
      vg.addColorStop(0, 'rgba(25, 10, 45, 0)');
      vg.addColorStop(1, `rgba(32, 10, 58, ${0.42 * this.feintFocusBlend})`);
      ctx.fillStyle = '#000000';
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }

    // 高连击 (10+) 或 Fever：四周放射漫画速度线
    const intensity = this.isFever ? 1.0 : this.combo >= 10 ? Math.min(0.7, (this.combo - 8) / 20) : 0;
    if (intensity > 0.02) {
      const t = Math.floor(performance.now() / 55);
      ctx.save();
      ctx.translate(W / 2, H * 0.55);
      ctx.strokeStyle = this.isFever ? 'rgba(0, 245, 212, 0.30)' : 'rgba(255, 255, 255, 0.22)';
      ctx.lineWidth = 2.5;
      const rays = 22;
      for (let i = 0; i < rays; i++) {
        const ang = (i / rays) * Math.PI * 2 + ((t * 17 + i * 31) % 11) * 0.012;
        const innerR = 355 + ((i * 29 + t * 13) % 55);
        const outerR = 760;
        ctx.globalAlpha = intensity * (0.35 + ((i + t) % 3) * 0.22);
        ctx.beginPath();
        ctx.moveTo(Math.cos(ang) * innerR, Math.sin(ang) * innerR);
        ctx.lineTo(Math.cos(ang) * outerR, Math.sin(ang) * outerR);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 命中瞬时边缘能量闪屏
    if (this.flashAlpha > 0.005) {
      ctx.save();
      ctx.globalAlpha = this.flashAlpha;
      const fg = ctx.createRadialGradient(W / 2, H * 0.54, 180, W / 2, H * 0.54, W * 0.85);
      fg.addColorStop(0, 'rgba(255,255,255,0)');
      fg.addColorStop(1, this.flashColor);
      ctx.fillStyle = '#000000';
      ctx.fillStyle = fg;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
  }

  drawParticlesAndFloats(ctx) {
    for (const p of this.particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot || 0);
      ctx.fillStyle = p.color;

      if (p.kind === 'star') {
        // 四角闪耀星芒 ✦
        const rOut = p.size * 1.35;
        const rIn = p.size * 0.36;
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const r = i % 2 === 0 ? rOut : rIn;
          const a = (i * Math.PI) / 4;
          if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.fill();
      } else if (p.kind === 'confetti') {
        const w = p.size * 1.4;
        const h = p.size * 0.65 * Math.cos(p.rot * 2);
        ctx.fillRect(-w / 2, -h / 2, w, h);
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, p.size * 0.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 角色身旁暴击加分飘字
    for (const fs of this.floatingScores) {
      const k = 1 - Math.max(0, fs.life / fs.maxLife);
      const pop = (k < 0.2 ? 0.6 + (k / 0.2) * 0.65 : 1.25 - (k - 0.2) * 0.25) * fs.scale;
      ctx.save();
      ctx.globalAlpha = k < 0.65 ? 1 : Math.max(0, (1 - k) / 0.35);
      ctx.translate(fs.x, fs.y);
      ctx.scale(pop, pop);
      ctx.font = '900 28px "PingFang SC", "Hiragino Sans GB", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#5C2B29';
      ctx.lineWidth = 7;
      ctx.strokeText(fs.text, 0, 0);
      ctx.fillStyle = fs.color;
      ctx.fillText(fs.text, 0, 0);
      ctx.restore();
    }
  }

  drawDebugOverlay(ctx) {
    if (!this.debugAnchors) return;
    const { heroX, groundY, turnerLeft, turnerRight } = GAME_CONFIG.anchors;
    const { lx, ly, rx, ry } = this.getRopeEndpoints();

    ctx.save();
    ctx.strokeStyle = '#FF4D6D';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(0, groundY);
    ctx.lineTo(GAME_CONFIG.designWidth, groundY);
    ctx.stroke();
    ctx.setLineDash([]);

    const drawCross = (x, y, color, label) => {
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x - 14, y); ctx.lineTo(x + 14, y);
      ctx.moveTo(x, y - 14); ctx.lineTo(x, y + 14);
      ctx.stroke();
      ctx.font = 'bold 14px monospace';
      ctx.fillText(label, x + 10, y - 10);
    };

    drawCross(heroX, groundY, '#FF4D6D', `Hero(${heroX},${groundY})`);
    drawCross(lx, ly, '#00F5D4', `L-Hand(${Math.round(lx)},${Math.round(ly)})`);
    drawCross(rx, ry, '#00F5D4', `R-Hand(${Math.round(rx)},${Math.round(ry)})`);
    drawCross(turnerLeft.x, turnerLeft.y, '#FFD166', 'L-Turner');
    drawCross(turnerRight.x, turnerRight.y, '#FFD166', 'R-Turner');
    ctx.font = 'bold 16px monospace';
    ctx.fillStyle = '#FF4D6D';
    ctx.fillText(`phase=${this.phase.toFixed(2)} mode=${this.ropeMode} fever=${this.isFever}`, 12, 26);
    ctx.restore();
  }

  /** 居中 cover 铺满 750 x H：保持背景原始比例、无拉伸；背景更窄（如 9:16 竖图放到 19.5:9）时
   *  先按宽放大、再顶部对齐并向下补一段同场景天空渐变（圆台恰好落在 groundY≈H*0.648），避免裁掉两边帐篷/柴犬 */
  drawBgCover(ctx, img, W, H) {
    // v0.1.4：先读 width/height（离屏 Canvas 没有 naturalWidth，读它触发 api.runtime-filtered）
    const iw = img.width || img.naturalWidth || W;
    const ih = img.height || img.naturalHeight || H;
    const bgScale = Math.max(W / iw, H / ih);
    const dw = iw * bgScale, dh = ih * bgScale;
    const dx = (W - dw) / 2, dy = (H - dh) / 2;
    if (dy > 1) {
      // 背景更矮（9:16 竖图 → 19.5:9 全面屏）：顶部先铺同色天空渐变，底部铺彩虹舞台渐变，
      // 再把背景居中 cover 盖上去（背景顶/底边与渐变色无缝衔接，圆台落在 groundY 附近）
      const topG = ctx.createLinearGradient(0, 0, 0, dy + 4);
      topG.addColorStop(0, '#d98e93'); topG.addColorStop(1, '#f3989e');
      ctx.fillStyle = '#000000'; ctx.fillStyle = topG;
      ctx.fillRect(0, 0, W, dy + 2);
      const botG = ctx.createLinearGradient(0, H - dy - 2, 0, H);
      botG.addColorStop(0, '#a9bf64'); botG.addColorStop(1, '#9fb85c');
      ctx.fillStyle = '#000000'; ctx.fillStyle = botG;
      ctx.fillRect(0, H - dy - 1, W, dy + 2);
    } else if (dx > 1) {
      ctx.fillStyle = '#f3989e'; ctx.fillRect(0, 0, W, H);
    }
    ctx.drawImage(img, dx, dy, dw, dh);
  }

  /** 紫绳鬼步视觉映射（纯函数）：判定 phase → 绳子渲染相位 ropePhase
   *  [0, 0.12] 正常升到头顶 → [0.12, 0.36] 悬停微蓄力停在 0.12 → [0.36, 0.50] ease-in 从 0.12 甩到 0.50 → [0.50, 1] 正常回摆 */
  _mapRopePhase(phase = this.phase) {
    const feintVisual = this.ropeMode === 'feint' && !this.isFever && this.paceClears >= 28;
    if (!feintVisual) return phase;
    let p = phase;
    if (p >= 1.0) p -= Math.floor(p);
    if (p <= 0.12) return p;
    if (p < 0.36) return 0.12;                       // 头顶悬停一整拍蓄力
    if (p <= 0.50) {
      const k = (p - 0.36) / (0.50 - 0.36);          // 0..1
      const ease = k * k * (3 - 2 * k);              // smoothstep ease-in-out（两端速度为 0，衔接自然）
      return 0.12 + 0.38 * ease;                     // 精确：k=1 → 0.50
    }
    return p;                                         // 0.50..1.0 正常回摆
  }

  /** 104 BPM 节拍脉冲（0..1）：整拍处为峰值 1，用于舞台呼吸缩放与柴犬随拍律动 */
  getBeatPulse() {
    return Math.pow(Math.max(0, 1 - Math.abs(this.phase - 0.5) * 4), 2);
  }

  // ───────────────────────── Feed 推荐流 1 秒动态挥绳诱饵（严格静音） ─────────────────────────
  /** 进入/退出 Feed 诱饵模式：attractMode 下引擎以 60 BPM（每 1.0s 一圈）自动挥绳演示，绝不触达音频 */
  setAttractMode(on, { heroId = null, skinKey = null } = {}) {
    const want = Boolean(on);
    if (want) {
      if (heroId) this.setHero(heroId);
      if (skinKey && ROPE_SKINS[skinKey]) this.skinKey = skinKey;
      if (this.attractMode) return;
      this.running = false;
      this.attractMode = true;
      this.attractRopeCount = 0;
      this.attractSkinIdx = 0;
      this.attractClears = 0;
      // Feed 首帧直接以「山东大葱」开甩（不受玩家解锁状态限制，纯演示）
      this.attractPool = ['scallion', 'ramen', 'laser'];
      if (!skinKey) this.skinKey = 'scallion';
      this.ropeMode = 'normal';
      this.isFever = false;
      this.warmupTimer = 0;
      this.tutorialSlowActive = false;
      this.jumpBufferTimer = 0;
      this.phase = 0.0;
      this.ropePhase = 0.0;
      this.prevPhase = 0.0;
      this.isAirborne = false;
      this.heroYOffset = 0;
      this.heroSprite.play('idle', true);
      this.lastTs = performance.now();
      // 舒缓 60 BPM：每 1.0s 一圈
      this.bpm = 60;
    } else if (this.attractMode) {
      this.attractMode = false;
      this.phase = 0;
      this.ropePhase = 0;
      this.heroYOffset = 0;
      this.isAirborne = false;
      this.bpm = GAME_CONFIG.bpmCurve[0][1];   // v0.1.4：去掉 120 BPM 时代残留的 BGM_BPM*0.5（=52）
      this.heroSprite.play('idle', true);
    }
  }

  /** Feed 诱饵每帧推进：60 BPM（每 1.0s 一圈）舒缓挥绳 + 主角每拍轻盈起跳示范 */
  updateAttract(dt) {
    this.bpm = 60;
    const phaseDelta = 1.0 * dt;
    this.prevPhase = this.phase;
    this.phase += phaseDelta;
    this.ropePhase = this.phase;
    // 刀光轨迹
    const curveNow = this.computeRopeCurve(this.ropePhase);
    const HMAX = 6;
    const slot = this._ropeHistoryNext || 0;
    const prevSlot = this.ropeHistory[slot];
    if (prevSlot) {
      prevSlot.lx = curveNow.lx; prevSlot.ly = curveNow.ly; prevSlot.midX = curveNow.midX;
      prevSlot.ctrlY = curveNow.ctrlY; prevSlot.rx = curveNow.rx; prevSlot.ry = curveNow.ry; prevSlot.phase = curveNow.phase;
    } else this.ropeHistory[slot] = curveNow;
    this._ropeHistoryNext = (slot + 1) % HMAX;
    this._ropeHistoryLen = Math.min(HMAX, (this._ropeHistoryLen || 0) + 1);

    // 主角随拍轻盈示范跳：每圈在 0.42 起跳 → 落地恰好落在下一拍
    if (!this.isAirborne && this.phase >= 0.42 && this.phase < 0.60) {
      this.isAirborne = true;
      this.jumpTimer = 0;
      this.jumpDuration = 0.40;
      this.heroSprite.play('jump', true);
    }
    if (this.isAirborne) {
      this.jumpTimer += dt;
      const t = Math.min(1, this.jumpTimer / this.jumpDuration);
      this.heroYOffset = -Math.pow(Math.sin(t * Math.PI), 0.70) * 120;   // 轻盈示范跳幅
      if (t >= 1) { this.isAirborne = false; this.heroYOffset = 0; this.heroSprite.play('idle', true); }
    }
    if (this.phase >= 1.0) {
      this.phase -= 1.0;
      this.ropePhase = this.phase;
      this.attractClears = (this.attractClears || 0) + 1;
      // 每 3 圈轮播整活武器：山东大葱 → 兰州拉面 → 赛博光剑
      if (this.attractClears % 3 === 0) {
        const showSkins = this.attractPool || ['scallion', 'ramen', 'laser'];
        this.attractSkinIdx = ((this.attractSkinIdx || 0) + 1) % showSkins.length;
        this.skinKey = showSkins[this.attractSkinIdx];
        this.callbacks.onAttractSkin?.(this.skinKey);
      }
    }
    this.heroSprite.update(dt);
  }

  render() {
    const ctx = this.ctx;
    const { designWidth: W, anchors } = GAME_CONFIG;
    const H = this.H || this.canvas.height || GAME_CONFIG.designHeight;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'medium';
    const beatPulse = this.getBeatPulse();
    ctx.save();

    // 相机节拍推镜 (Camera Beat Kick) + 全局方向震屏
    const focusX = anchors.heroX;
    const focusY = anchors.groundY - 110;
    if (Math.abs(this.cameraZoom - 1.0) > 0.0005 || this.shakePower > 0) {
      const sx = this.shakePower > 0 ? (Math.random() - 0.5) * this.shakePower : 0;
      const sy = this.shakePower > 0 ? (Math.random() - 0.5) * this.shakePower : 0;
      ctx.translate(focusX + sx, focusY + sy);
      ctx.scale(this.cameraZoom, this.cameraZoom);
      ctx.translate(-focusX, -focusY);
    }

    // Layer 1: 一体化舞台背景（cover 铺满 750xH，1:1 等比无拉伸）+ Fever 夜景平滑过渡
    // 104 BPM 踩拍律动：背景舞台叠加 1.0 + 0.012*beatPulse 的柔和呼吸缩放
    const stageImg = this.assets.images.bgStage;
    const stageFever = this.assets.images.bgStageFever;
    const bgK = 1.0 + 0.012 * beatPulse;
    ctx.save();
    ctx.translate(W / 2, H * 0.648);
    ctx.scale(bgK, bgK);
    ctx.translate(-W / 2, -H * 0.648);
    if (this.feverBlend >= 0.995 && stageFever) {
      this.drawBgCover(ctx, stageFever, W, H);
    } else if (stageImg) {
      this.drawBgCover(ctx, stageImg, W, H);
      if (this.feverBlend > 0.01 && stageFever) {
        ctx.save();
        ctx.globalAlpha = this.feverBlend;
        this.drawBgCover(ctx, stageFever, W, H);
        ctx.restore();
      }
    } else {
      const grad = ctx.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, '#ffd9c8'); grad.addColorStop(0.55, '#ffb98a'); grad.addColorStop(1, '#ff8e6a');
      ctx.fillStyle = '#000000';
      ctx.fillStyle = grad;
      ctx.fillRect(-W, -H, W * 3, H * 3);
    }
    ctx.restore();

    // Layer 1.5: Fever 舞台脉冲聚光
    if (this.feverBlend > 0.01) {
      ctx.save();
      ctx.globalAlpha = this.feverBlend * 0.52;
      const glow = ctx.createRadialGradient(W / 2, H * 0.54, 40, W / 2, H * 0.54, W * 0.75);
      const pulse = 0.36 + 0.30 * Math.abs(Math.sin(this.phase * Math.PI * 2));
      glow.addColorStop(0, `rgba(0, 245, 212, ${pulse})`);
      glow.addColorStop(0.45, 'rgba(56, 189, 248, 0.16)');
      glow.addColorStop(1, 'rgba(199, 125, 255, 0)');
      ctx.fillStyle = '#000000';
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }

    // Layer 2: 地面软阴影、音爆环与节拍收缩光环
    if (this.attractMode) {
      const A = GAME_CONFIG.anchors;
      this.drawSoftShadow(ctx, A.heroX, A.groundY - 3, 60, 15, 1, 0.26);
      this.drawSoftShadow(ctx, A.turnerLeft.x, A.turnerLeft.y - 3, 46, 12, 0.84, 0.24);
      this.drawSoftShadow(ctx, A.turnerRight.x, A.turnerRight.y - 3, 46, 12, 0.84, 0.24);
      // 脚底靶心按节拍明暗脉动
      const pulse = this.getBeatPulse();
      ctx.save();
      const cy0 = A.groundY + 3;
      const rx0 = 62 + 18 * pulse, ry0 = 17 + 5 * pulse;
      ctx.strokeStyle = `rgba(0, 245, 212, ${0.30 + 0.55 * pulse})`;
      ctx.lineWidth = 3 + 2.5 * pulse;
      ctx.beginPath(); ctx.ellipse(A.heroX, cy0, rx0, ry0, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    } else {
      this.drawGroundGuides(ctx);
    }

    // Layer 3: 左右柴犬（随 104 BPM 拍点轻晃：左右对称小幅摆头+弹性呼吸）
    const turnerActive = this.running || this.attractMode;
    const swing = turnerActive ? Math.sin(this.phase * Math.PI * 2) : 0;
    const tSx = 1 - 0.022 * swing;
    const tSy = 1 + 0.030 * beatPulse + 0.012 * Math.abs(swing);
    const sway = 0.035 * swing;
    this.leftTurner.draw(ctx, anchors.turnerLeft.x, anchors.turnerLeft.y, anchors.turnerScale, this.phase, tSx, tSy, sway);
    this.rightTurner.draw(ctx, anchors.turnerRight.x, anchors.turnerRight.y, anchors.turnerScale, this.phase, tSx, tSy, -sway);

    // Layer 4: 绳子下落预判阶段 (phase < 0.5) 走【身前】满粗度高亮主绳；回摆阶段 (phase >= 0.5) 在主角身后
    const ropeBehindHero = this.ropePhase >= 0.5;
    if (ropeBehindHero) this.drawProceduralRope(ctx);

    // Layer 5: 主角（带实时挤压拉伸与护盾/金绳连击光环）
    const { sx, sy, tilt } = this.computeHeroDeform();
    this.heroSprite.draw(ctx, anchors.heroX, anchors.groundY + this.heroYOffset, anchors.heroScale, null, sx, sy, tilt);
    if (!this.attractMode) this.drawHeroAuras(ctx);

    // Layer 6: 绳子在主角身前（下落阶段）
    if (!ropeBehindHero) this.drawProceduralRope(ctx);

    // Layer 7: 星芒/彩带粒子与角色旁加分暴击字
    this.drawParticlesAndFloats(ctx);

    // Layer 8: 调试锚点
    this.drawDebugOverlay(ctx);

    ctx.restore();

    // Layer 9: 屏幕边缘速度线与闪屏氛围（不受相机位移裁切）
    this.drawEdgeSpeedVfx(ctx, W, H);

    // Layer 10: 开局预备缓冲 / 前 2 跳教学慢动作的像素级文字提示胶囊
    this.drawBootPrompts(ctx, W, H);
  }

  /** 开局预备缓冲 + 前 2 跳教学提示（屏幕像素坐标，不随相机缩放） */
  drawBootPrompts(ctx, W, H) {
    if (!this.running) return;
    const cx = W / 2;
    const base = GAME_CONFIG.anchors;
    const gy = Number.isFinite(base.groundY) ? base.groundY : 865;
    if (this.warmupTimer > 0) {
      const y = H * 0.62;
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.font = '900 34px "PingFang SC","Hiragino Sans GB",system-ui,sans-serif';
      const txt = '准备起跳！';
      const w = ctx.measureText(txt).width + 76;
      const alpha = Math.min(1, 0.55 + this.warmupTimer * 1.2);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = 'rgba(60,32,20,0.82)';
      rrRound(ctx, cx - w / 2, y - 34, w, 68, 34); ctx.fill();
      ctx.strokeStyle = 'rgba(255,220,150,0.95)'; ctx.lineWidth = 4;
      rrRound(ctx, cx - w / 2, y - 34, w, 68, 34); ctx.stroke();
      ctx.fillStyle = '#FFF3C4';
      // 水平居中恒为 cx，垂直按 34px 字号的 0.35 基准偏移（不用 actualBoundingBoxLeft 偏移 X）
      ctx.fillText(txt, cx, y + 34 * 0.35);
      ctx.restore();
    }
    // v0.1.4：新手前 3 跳脚底落点提示胶囊（外圈重合 · 听「啪」就跳）——仅开局、非暖场、非 Fever 时显示
    if (this.running && this.paceClears < 3 && !this.warmupTimer && !this.isFever) {
      const y = gy + 58;
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.font = '700 26px "PingFang SC","Hiragino Sans GB",system-ui,sans-serif';
      const txt = '外圈重合 · 听「啪」就跳';
      const tw = ctx.measureText(txt).width;
      const w = tw + 52;
      const alpha = 0.66 + 0.12 * Math.sin(performance.now() * 0.008);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = 'rgba(0, 60, 55, 0.72)';
      rrRound(ctx, cx - w / 2, y - 25, w, 50, 25); ctx.fill();
      ctx.strokeStyle = 'rgba(0, 245, 212, 0.55)'; ctx.lineWidth = 2;
      rrRound(ctx, cx - w / 2, y - 25, w, 50, 25); ctx.stroke();
      ctx.fillStyle = '#E9FFF7';
      ctx.fillText(txt, cx, y + 26 * 0.35);
      ctx.restore();
    }
    if (this.tutorialSlowActive) {
      // Layer 10 在 ctx.restore() 之后绘制，坐标即屏幕像素坐标（不受相机推镜影响）
      const y = gy + (Number.isFinite(this.heroYOffset) ? this.heroYOffset : 0) + 78;
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.font = '900 32px "PingFang SC","Hiragino Sans GB",system-ui,sans-serif';
      const txt = '点击屏幕起跳！';
      const tw = ctx.measureText(txt).width;
      // 左侧圆点(直径28) + 间距(14) + 文字 作为整体居中组：起点 g0，圆点在 g0+14，文字中心在 g0+42+tw/2
      const g0 = -(28 + 14 + tw) / 2;
      const w = tw + 28 + 14 + 44;   // 左右各留 22px 内边距
      const pulse = 1 + 0.03 * Math.sin(performance.now() * 0.012);
      ctx.translate(Number.isFinite(base.heroX) ? base.heroX : W / 2, y);
      ctx.scale(pulse, pulse);
      ctx.fillStyle = 'rgba(0, 60, 55, 0.86)';
      rrRound(ctx, -w / 2, -32, w, 64, 32); ctx.fill();
      ctx.strokeStyle = '#00F5D4'; ctx.lineWidth = 5;
      rrRound(ctx, -w / 2, -32, w, 64, 32); ctx.stroke();
      // 手指图标（纯矢量，无 Emoji 依赖）：圆心在整体组起点 g0+14
      const fx = g0 + 14;
      ctx.fillStyle = '#FFFDF5';
      ctx.beginPath(); ctx.arc(fx, 0, 14, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#00F5D4'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(fx, 0, 14, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(fx, -22); ctx.lineTo(fx, -13); ctx.moveTo(fx, 13); ctx.lineTo(fx, 22);
      ctx.moveTo(fx - 22, 0); ctx.lineTo(fx - 13, 0); ctx.moveTo(fx + 13, 0); ctx.lineTo(fx + 22, 0);
      ctx.stroke();
      ctx.fillStyle = '#FFFDF5';
      ctx.fillText(txt, g0 + 42 + tw / 2, 32 * 0.35);
      ctx.restore();
    }
  }

  loop(ts) {
    this.step(ts);
    this.render();
    if (!this.externalLoop && (this.running || this.shakePower > 0 || this.particles.length > 0)) {
      this.rafId = requestAnimationFrame((nextTs) => this.loop(nextTs));
    }
  }
}

/** 引擎内部圆角矩形路径辅助（像素空间提示胶囊用） */
function rrRound(c, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + rad, y);
  c.arcTo(x + w, y, x + w, y + h, rad);
  c.arcTo(x + w, y + h, x, y + h, rad);
  c.arcTo(x, y + h, x, y, rad);
  c.arcTo(x, y, x + w, y, rad);
  c.closePath();
}
