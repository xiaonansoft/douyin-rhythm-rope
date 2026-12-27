/**
 * 资产驱动型节奏跳绳核心引擎 (ES Module)
 * 支持纯浏览器预览与抖音小游戏 tt.createCanvas() 迁移
 * 特点：美术资产缺失时自动渲染清晰占位框与调试锚点，方便 WorkBuddy 边等美术边联调
 */

export const ROPE_SKINS = {
  classic: { name: '经典竞技绳', color: '#FFFFFF', glow: 'rgba(255,255,255,0.65)', width: 9 },
  ramen:   { name: '兰州拉面',   color: '#FFF3C4', glow: 'rgba(255,224,130,0.7)',  width: 11 },
  scallion:{ name: '山东大葱',   color: '#7AE582', glow: 'rgba(122,229,130,0.75)', width: 13 },
  laser:   { name: '光剑激光',   color: '#38BDF8', glow: 'rgba(56,189,248,0.95)',  width: 10 },
  cable:   { name: '快充数据线', color: '#F472B6', glow: 'rgba(244,114,182,0.8)',  width: 9 },
};

export const GAME_CONFIG = {
  designWidth: 750,
  designHeight: 1334,
  // 场景锚点（替换可灵美术图后，开启调试模式按实际情况微调即可）
  anchors: {
    // 文档 Phase 4.1：对齐新舞台米白圆台（纵向 63%~65% 处）
    groundY: 865,          // 主角双脚精准踩在米白圆台正中心（实测圆台中心 y≈849）
    heroX: 367,            // 实测圆台中心 x≈367
    heroScale: 0.74,       // 384px 图集下的黄金比例，与左右柴犬体量完全协调
    turnerScale: 0.62,
    turnerLeft:  { x: 138, y: 858, handOffsetX: 58,  handOffsetY: -138 },
    turnerRight: { x: 612, y: 858, handOffsetX: -58, handOffsetY: -138 },
  },
  // 判定毫秒窗口
  judge: {
    perfectMs: 48,
    greatMs: 98,
    forgivenessMs: 18,
  },
  // 波浪式心跳 BPM 曲线：[达到分数, 目标BPM]
  bpmCurve: [
    [0, 92],
    [15, 118],
    [35, 138],
    [55, 152],
    [75, 115],
    [90, 162],
    [120, 174],
  ],
  feverTargetEnergy: 18,
  feverDurationSec: 10,
};

// 文档 Phase 4.3：多角色名单（主题色用于剪影兜底/名牌）
export const CHARACTER_ROSTER = [
  { id: 'girl',  name: '元气少女·小汐', unlockScore: 0,  theme: '#FF7EB3' },
  { id: 'boy',   name: '滑板少年·阿燃', unlockScore: 0,  theme: '#3A86FF' },
  { id: 'panda', name: '国潮少女·桃桃', unlockScore: 30, theme: '#2EC4B6' },
  { id: 'duck',  name: '酷盖潮鸭·嘎嘎', unlockScore: 60, theme: '#FF9F1C' },
];
// 兼容别名
export const CHARACTERS = CHARACTER_ROSTER;

// 角色动作：源图集命名 <char>_<action>；兼容旧占位 hero_*（girl 默认回退到 hero_*）
const ACTION_KEYS = ['idle', 'jump', 'double', 'trip'];
const ACTION_CFG = {
  idle:   { frames: 8, fps: 12, loop: true },
  jump:   { frames: 6, fps: 16, loop: false },
  double: { frames: 8, fps: 22, loop: false },
  trip:   { frames: 6, fps: 14, loop: false },
};

export function buildSpriteManifest() {
  const sprites = {};
  for (const ch of CHARACTERS) {
    for (const act of ACTION_KEYS) {
      const cfg = ACTION_CFG[act];
      // 统一 <id>_<act>（girl_idle.png 等）；加载不到时 SpritePlayer 自动回退 hero_* 旧占位
      sprites[`${ch.id}_${act}`] = {
        url: `assets/sprites/${ch.id}_${act}.png`,
        frames: cfg.frames, fw: 384, fh: 384, fps: cfg.fps, loop: cfg.loop,
      };
    }
  }
  // 摇绳配角（柴犬 / 三花猫）
  sprites.turnerLeft  = { url: 'assets/sprites/turner_left.png',  frames: 8, fw: 384, fh: 384, fps: 12, loop: true };
  sprites.turnerRight = { url: 'assets/sprites/turner_right.png', frames: 8, fw: 384, fh: 384, fps: 12, loop: true };
  return sprites;
}

export const ASSET_MANIFEST = {
  images: {
    // 一体式舞台图：全屏绘制，彻底消除 sky/ground 水平拼接断层
    // 精修：全屏不透明背景存高质量 JPG（整包体积远低于抖音小站 50MiB 上限）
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
  }

  async loadAll(manifest = ASSET_MANIFEST) {
    const loadImg = (src) =>
      new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
          this.loadedCount++;
          resolve(img);
        };
        img.onerror = () => resolve(null);
        img.src = src;
      });

    const imgEntries = Object.entries(manifest.images);
    const spEntries = Object.entries(manifest.sprites);
    this.totalCount = imgEntries.length + spEntries.length;

    await Promise.all([
      ...imgEntries.map(async ([key, url]) => {
        this.images[key] = await loadImg(url);
      }),
      ...spEntries.map(async ([key, cfg]) => {
        const img = await loadImg(cfg.url);
        this.sprites[key] = { ...cfg, img };
      }),
    ]);

    return { loaded: this.loadedCount, total: this.totalCount };
  }
}

export class SpritePlayer {
  constructor(assets, prefix = 'girl') {
    this.assets = assets;
    this.prefix = prefix;         // 角色 id：girl / boy / panda / duck
    this.currentAction = 'idle';
    this.time = 0;
  }

  /** 设置角色（切人） */
  setCharacter(prefix) {
    if (!prefix || prefix === this.prefix) return;
    this.prefix = prefix;
    this.time = 0;
  }

  play(actionOrKey, reset = false) {
    // 兼容两种调用：play('heroIdle') 旧式 / play('idle') 新式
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
    // 主角：<char>_<action>；配角（turnerLeft / turnerRight）：直接作为 key
    if (this.currentAction === 'turnerLeft' || this.currentAction === 'turnerRight') return this.currentAction;
    return `${this.prefix}_${this.currentAction}`;
  }

  /** 当前 sprite 资源（找不到时回退 hero_* 兼容旧占位） */
  resolveSprite() {
    const sp = this.assets.sprites[this.currentKey];
    if (sp && sp.img) return sp;
    const legacy = this.assets.sprites[`hero_${this.currentAction === 'trip' ? 'Trip' : this.currentAction[0].toUpperCase() + this.currentAction.slice(1)}`]
      || this.assets.sprites[`hero_${this.currentAction}`];
    return legacy || sp;
  }

  update(dt) {
    this.time += dt;
  }

  draw(ctx, x, y, scale = 1, syncPhase = null) {
    const sp = this.resolveSprite();
    if (!sp || !sp.img) {
      // 资产尚未生成时的清爽线框占位（方便先验收节奏手感与锚点）
      const boxW = 150 * scale;
      const boxH = 260 * scale;
      ctx.save();
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.fillRect(x - boxW / 2, y - boxH, boxW, boxH);
      ctx.strokeRect(x - boxW / 2, y - boxH, boxW, boxH);
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.font = '600 18px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(this.currentKey, x, y - boxH / 2);
      ctx.font = '13px system-ui, sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.fillText('待替换可灵图集', x, y - boxH / 2 + 24);
      ctx.restore();
      return;
    }

    let frameIdx = 0;
    if (syncPhase !== null) {
      frameIdx = Math.floor(((syncPhase % 1) + 1) % 1 * sp.frames) % sp.frames;
    } else {
      const rawIdx = Math.floor(this.time * sp.fps);
      frameIdx = sp.loop ? rawIdx % sp.frames : Math.min(rawIdx, sp.frames - 1);
    }

    const drawW = sp.fw * scale;
    const drawH = sp.fh * scale;
    ctx.drawImage(
      sp.img,
      frameIdx * sp.fw, 0, sp.fw, sp.fh,
      x - drawW * 0.5, y - drawH * 0.985, drawW, drawH
    );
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
    // 角色与皮肤
    this.heroId = 'girl';
    this.heroSprite.prefix = 'girl';

    this.skinKey = 'classic';
    this.debugAnchors = false;
    this.audioOffsetMs = 0; // 蓝牙耳机延迟校准（毫秒）
    this.particles = [];
    this.rafId = null;

    this.resetState();
  }

  async init() {
    this.canvas.width = GAME_CONFIG.designWidth;
    this.canvas.height = GAME_CONFIG.designHeight;
    const status = await this.assets.loadAll();
    this.render();
    return status;
  }

  /** 切换主角（girl / boy / panda / duck） */
  setHero(heroId) {
    if (!heroId) return;
    this.heroId = heroId;
    this.heroSprite.setCharacter(heroId);
    if (!this.running) this.render();
  }

  setSkin(skinKey) {
    if (ROPE_SKINS[skinKey]) {
      this.skinKey = skinKey;
      if (!this.running) this.render();
    }
  }

  setAudioOffset(ms) {
    this.audioOffsetMs = Number(ms) || 0;
  }

  setDebugAnchors(enabled) {
    this.debugAnchors = Boolean(enabled);
    if (!this.running) this.render();
  }

  resetState() {
    this.running = false;
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.bpm = GAME_CONFIG.bpmCurve[0][1];

    // 绳子相位：0.0=头顶，0.5=脚底最低判定点，1.0=回到头顶
    this.phase = 0.0;
    this.prevPhase = 0.0;
    this.roundJudged = false;
    this.whooshPlayedThisRound = false;
    this.dustBurstThisRound = false;

    // 当前轮次花式：normal | double(金绳双摇) | feint(紫绳慢拍)
    this.ropeMode = 'normal';

    // 跳跃物理
    this.heroYOffset = 0;
    this.jumpTimer = 0;
    this.jumpDuration = 0.36;
    this.isAirborne = false;
    this.doubleTappedInAir = false;

    // Fever 状态
    this.feverEnergy = 0;
    this.isFever = false;
    this.feverLeftSec = 0;
    this.feverShieldAvailable = false;
    this.feverBlend = 0;

    // 打击感微演出
    this.hitstopTimer = 0;
    this.shakePower = 0;
    this.particles = [];

    this.heroSprite.play('idle', true);
  }

  start() {
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.resetState();
    this.running = true;
    this.lastTs = performance.now();
    this.callbacks.onStateChange?.(this.getSnapshot());
    this.rafId = requestAnimationFrame((ts) => this.loop(ts));
  }

  /** 激励视频复活：保留分数、连击与当前 BPM，重置相位到安全起手位置 */
  revive() {
    if (this.running) return;
    this.running = true;
    this.phase = 0.05;
    this.prevPhase = 0.05;
    this.roundJudged = false;
    this.whooshPlayedThisRound = false;
    this.ropeMode = 'normal';
    this.isAirborne = false;
    this.heroYOffset = 0;
    this.heroSprite.play('idle', true);
    this.lastTs = performance.now();
    this.callbacks.onJudge?.({ tag: 'REVIVED', combo: this.combo, isFever: this.isFever });
    this.rafId = requestAnimationFrame((ts) => this.loop(ts));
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
      ropeMode: this.ropeMode,
    };
  }

  getTargetBPM(score) {
    const curve = GAME_CONFIG.bpmCurve;
    let target = curve[0][1];
    for (const [threshold, bpm] of curve) {
      if (score >= threshold) target = bpm;
    }
    return target;
  }

  spawnParticles(x, y, color, count = 14) {
    for (let i = 0; i < count; i++) {
      const ang = -Math.PI * Math.random();
      const speed = 120 + Math.random() * 260;
      this.particles.push({
        x, y,
        vx: Math.cos(ang) * speed,
        vy: Math.sin(ang) * speed - 60,
        life: 0.45 + Math.random() * 0.25,
        maxLife: 0.6,
        size: 4 + Math.random() * 6,
        color,
      });
    }
  }

  /** 绳扫过脚底最低点时，圆台 4~6 颗奶油白微尘粒子 */
  spawnDust() {
    const { heroX, groundY } = GAME_CONFIG.anchors;
    // 从双脚左右两侧向外飘散（贴地扬起的小尘团，颜色更接近圆台）（左侧向左、右侧向右），中间留空避免遮挡脚底阴影
    const n = 5;
    for (let i = 0; i < n; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const spread = 34 + Math.random() * 26;        // 脚掌两侧起始位置
      this.particles.push({
        x: heroX + side * spread,
        y: groundY - 6 + Math.random() * 8,
        vx: side * (70 + Math.random() * 110),        // 向外飘散
        vy: -(18 + Math.random() * 46),
        life: 0.34 + Math.random() * 0.22,
        maxLife: 0.52,
        size: 2.4 + Math.random() * 3.0,
        color: 'rgba(255, 246, 226, 0.85)',
      });
    }
  }

  /** 玩家点击屏幕 / 按空格键时触发 */
  onTap() {
    if (!this.running) return;

    // 1. 滞空二连点：金绳极速双摇 (+3 / Fever +6)
    if (this.isAirborne && this.ropeMode === 'double' && !this.doubleTappedInAir) {
      this.doubleTappedInAir = true;
      this.heroSprite.play('double', true);
      const bonus = this.isFever ? 6 : 3;
      this.addScore(bonus, 'DOUBLE');
      this.triggerJuice(0.025, 11);
      this.spawnParticles(GAME_CONFIG.anchors.heroX, GAME_CONFIG.anchors.groundY + this.heroYOffset - 60, '#FFD166', 20);
      return;
    }

    if (this.isAirborne) return;

    // 2. 结合音频延迟校准，计算距离脚底最低点 (0.5) 的毫秒误差
    const beatSec = 60 / this.bpm;
    const offsetPhase = (this.audioOffsetMs / 1000) / beatSec;
    const effectivePhase = this.phase - offsetPhase;
    let deltaPhase = effectivePhase - 0.5;
    if (deltaPhase < -0.5) deltaPhase += 1;
    if (deltaPhase > 0.5) deltaPhase -= 1;
    const errorMs = Math.abs(deltaPhase * beatSec * 1000);

    // 执行物理起跳
    this.isAirborne = true;
    this.doubleTappedInAir = false;
    this.jumpDuration = Math.max(0.22, Math.min(0.42, beatSec * 0.58));
    this.jumpTimer = 0;
    this.heroSprite.play('jump', true);

    const { perfectMs, greatMs, forgivenessMs } = GAME_CONFIG.judge;
    if (errorMs <= perfectMs) {
      this.roundJudged = true;
      this.handleSuccess('PERFECT');
    } else if (errorMs <= greatMs + forgivenessMs) {
      this.roundJudged = true;
      this.handleSuccess(errorMs <= greatMs ? 'GREAT' : 'CLOSE');
    } else {
      // 起跳过早导致落地撞绳
      this.roundJudged = false;
    }
  }

  handleSuccess(grade) {
    this.combo += 1;
    this.maxCombo = Math.max(this.maxCombo, this.combo);

    let baseAdd = 1;
    if (this.ropeMode === 'feint') baseAdd = 5;

    const finalAdd = this.isFever ? baseAdd * 2 : baseAdd;
    const tag = this.ropeMode === 'feint' ? 'FEINT' : grade;
    this.addScore(finalAdd, tag);

    const pColor = tag === 'FEINT' ? '#C77DFF' : grade === 'PERFECT' ? '#00F5D4' : '#FFFFFF';
    // 粒子在角色胸口高度爆开（不落在脚底阴影区）
    this.spawnParticles(GAME_CONFIG.anchors.heroX, GAME_CONFIG.anchors.groundY + this.heroYOffset - 90, pColor, grade === 'PERFECT' ? 16 : 8);

    if (grade === 'PERFECT') {
      this.triggerJuice(0.02, 7);
      if (!this.isFever) {
        this.feverEnergy = Math.min(GAME_CONFIG.feverTargetEnergy, this.feverEnergy + 1.5);
      }
    } else if (!this.isFever) {
      this.feverEnergy = Math.min(GAME_CONFIG.feverTargetEnergy, this.feverEnergy + 0.7);
    }

    if (!this.isFever && this.feverEnergy >= GAME_CONFIG.feverTargetEnergy) {
      this.enterFever();
    }
    this.callbacks.onStateChange?.(this.getSnapshot());
  }

  addScore(points, tag) {
    this.score += points;
    this.bpm += (this.getTargetBPM(this.score) - this.bpm) * 0.28;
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
    this.feverLeftSec = GAME_CONFIG.feverDurationSec;
    this.feverShieldAvailable = true;
    this.triggerJuice(0.04, 15);
    this.spawnParticles(GAME_CONFIG.anchors.heroX, GAME_CONFIG.anchors.groundY - 120, '#00F5D4', 28);
    this.callbacks.onFeverChange?.(true);
  }

  handleTrip() {
    if (this.isFever && this.feverShieldAvailable) {
      this.feverShieldAvailable = false;
      this.roundJudged = true;
      this.triggerJuice(0.03, 12);
      this.callbacks.onJudge?.({ tag: 'SHIELD', delta: 0, score: this.score, combo: this.combo, isFever: true });
      return;
    }

    this.running = false;
    this.heroSprite.play('trip', true);
    this.triggerJuice(0.06, 18);
    this.callbacks.onGameOver?.({
      score: this.score,
      maxCombo: this.maxCombo,
      bpm: Math.round(this.bpm),
    });
  }

  triggerJuice(hitstopSec, shakePx) {
    this.hitstopTimer = Math.max(this.hitstopTimer, hitstopSec);
    this.shakePower = Math.max(this.shakePower, shakePx);
  }

  pickNextRopeMode() {
    if (this.score < 12) return 'normal';
    const r = Math.random();
    if (this.score >= 32 && r < 0.17) return 'feint';
    if (r < 0.38) return 'double';
    return 'normal';
  }

  update(dt) {
    // 粒子与背景渐变即使在微顿帧后也要平滑更新
    const feverTarget = this.isFever ? 1 : 0;
    this.feverBlend += (feverTarget - this.feverBlend) * Math.min(1, dt * 5);

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 680 * dt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      return;
    }

    if (this.shakePower > 0) {
      this.shakePower = Math.max(0, this.shakePower - dt * 58);
    }

    if (this.isFever) {
      this.feverLeftSec -= dt;
      if (this.feverLeftSec <= 0) {
        this.isFever = false;
        this.feverEnergy = 0;
        this.callbacks.onFeverChange?.(false);
      }
    }

    // 紫绳鬼步：头顶 0.12 ~ 0.33 处明显减速悬停制造反拍爽点
    let speedMult = 1.0;
    if (this.ropeMode === 'feint' && this.phase > 0.12 && this.phase < 0.33) {
      speedMult = 0.42;
    }

    const phaseDelta = (this.bpm / 60) * dt * speedMult;
    this.prevPhase = this.phase;
    this.phase += phaseDelta;

    // 绳子下劈前的听觉预告（phase 经过 0.28）
    if (!this.whooshPlayedThisRound && this.phase >= 0.28) {
      this.whooshPlayedThisRound = true;
      this.callbacks.onBeatCue?.({ bpm: this.bpm, ropeMode: this.ropeMode, isFever: this.isFever });
    }

    // 绳扫过最低点（0.48~0.54）时在圆台激起 4~6 颗奶油白微尘粒子（文档 §5.3）
    if (this.prevPhase < 0.48 && this.phase >= 0.48 && !this.dustBurstThisRound) {
      this.dustBurstThisRound = true;
      this.spawnDust();
    }
    if (this.phase < 0.10) this.dustBurstThisRound = false;

    // 错过底部判定窗口则绊倒
    const missThreshold =
      0.5 + ((GAME_CONFIG.judge.greatMs + GAME_CONFIG.judge.forgivenessMs) / 1000) * (this.bpm / 60);
    if (!this.roundJudged && this.prevPhase <= missThreshold && this.phase > missThreshold) {
      this.handleTrip();
      return;
    }

    // 完成一圈，准备下一拍
    if (this.phase >= 1.0) {
      this.phase -= 1.0;
      this.roundJudged = false;
      this.whooshPlayedThisRound = false;
      this.ropeMode = this.pickNextRopeMode();
      this.callbacks.onModePreview?.(this.ropeMode);
    }

    // 抛物线跳跃物理
    if (this.isAirborne) {
      this.jumpTimer += dt;
      const t = Math.min(1, this.jumpTimer / this.jumpDuration);
      const maxJumpH = this.doubleTappedInAir ? 230 : 180;
      this.heroYOffset = -Math.sin(t * Math.PI) * maxJumpH;
      if (t >= 1) {
        this.isAirborne = false;
        this.heroYOffset = 0;
        this.heroSprite.play('idle', true);
      }
    }

    this.heroSprite.update(dt);
    this.callbacks.onStateChange?.(this.getSnapshot());
  }

  getRopeEndpoints() {
    const { turnerLeft, turnerRight } = GAME_CONFIG.anchors;
    const angle = this.phase * Math.PI * 2;
    const handRadius = 24;
    return {
      lx: turnerLeft.x + turnerLeft.handOffsetX + Math.sin(angle) * handRadius * 0.5,
      ly: turnerLeft.y + turnerLeft.handOffsetY - Math.cos(angle) * handRadius,
      rx: turnerRight.x + turnerRight.handOffsetX - Math.sin(angle) * handRadius * 0.5,
      ry: turnerRight.y + turnerRight.handOffsetY - Math.cos(angle) * handRadius,
      angle,
    };
  }

  drawProceduralRope(ctx) {
    const { groundY } = GAME_CONFIG.anchors;
    const { lx, ly, rx, ry, angle } = this.getRopeEndpoints();

    const midX = (lx + rx) / 2;
    const centerHandY = (ly + ry) / 2;
    const verticalSwing = -Math.cos(angle);
    // 底部最低点：控制点下调到圆台表面附近（二次贝塞尔中点 = (手Y+控制点Y)/2 → 控制点需 ≈ 2*贴地Y - 手Y）
    // phase=0.5 时绳子中点贴在 groundY 附近从双脚正下方扫过，彻底消除横切胸口的穿模感
    const groundTouchY = groundY + 8;
    const bottomCtrlY = (groundTouchY - centerHandY) * 2;
    const topCtrlY = centerHandY - 330;
    const ctrlY = centerHandY + verticalSwing * (verticalSwing > 0 ? Math.max(bottomCtrlY - centerHandY, 120) : Math.max(centerHandY - topCtrlY, 120));

    const skin = ROPE_SKINS[this.skinKey] || ROPE_SKINS.classic;
    let strokeColor = skin.color;
    let glowColor = skin.glow;
    let baseWidth = skin.width;

    if (this.isFever) {
      strokeColor = '#00F5D4';
      glowColor = 'rgba(0, 245, 212, 0.9)';
      baseWidth = 11;
    } else if (this.ropeMode === 'double') {
      strokeColor = '#FFD166';
      glowColor = 'rgba(255, 209, 102, 0.95)';
      baseWidth = 11;
    } else if (this.ropeMode === 'feint') {
      strokeColor = '#C77DFF';
      glowColor = 'rgba(199, 125, 255, 0.95)';
      baseWidth = 11;
    }

    const isFront = this.phase >= 0.5;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.shadowColor = glowColor;
    ctx.shadowBlur = this.ropeMode === 'normal' && !this.isFever ? 12 : 24;
    // 文档 §5.3：身下挥过 6px；身前下劈 11px
    ctx.lineWidth = isFront ? Math.max(11, baseWidth) : 6;
    ctx.strokeStyle = strokeColor;

    // 身前下劈时追加 2 道更淡的运动残影弧线（略偏下），营造速度感
    if (isFront) {
      ctx.globalAlpha = 0.28;
      ctx.lineWidth = Math.max(4, ctx.lineWidth * 0.55);
      for (const k of [-0.012, 0.012]) {
        const a2 = angle + k * 2 * Math.PI;
        const sw2 = -Math.cos(a2);
        const amp2 = Math.abs(ctrlY - centerHandY);
        const cy2 = centerHandY + sw2 * amp2;
        ctx.beginPath();
        ctx.moveTo(lx, ly);
        ctx.quadraticCurveTo(midX, cy2, rx, ry);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    ctx.beginPath();
    ctx.moveTo(lx, ly);
    ctx.quadraticCurveTo(midX, ctrlY, rx, ry);
    ctx.stroke();

    // 高光芯线
    ctx.shadowBlur = 0;
    ctx.lineWidth = Math.max(2, ctx.lineWidth * 0.32);
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.stroke();
    ctx.restore();
  }

  /** 柔和羽化软阴影：径向渐变中心 alpha 0.28 → 外缘 0（无硬边、无中心浅点） */
  drawSoftShadow(ctx, x, y, rx, ry, strength = 1, alphaCenter = 0.28) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, ry / rx);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    g.addColorStop(0.00, `rgba(74, 58, 48, ${alphaCenter * strength})`);
    g.addColorStop(0.42, `rgba(74, 58, 48, ${alphaCenter * 0.62 * strength})`);
    g.addColorStop(0.78, `rgba(74, 58, 48, ${alphaCenter * 0.16 * strength})`);
    g.addColorStop(1.00, 'rgba(74, 58, 48, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawGroundGuides(ctx) {
    const { heroX, groundY, turnerLeft, turnerRight } = GAME_CONFIG.anchors;
    const jumpH = Math.abs(this.heroYOffset);
    const heightRatio = Math.max(0.30, 1 - jumpH / 300);

    // 1. 主角脚底软阴影（径向渐变，起跳越高越小越淡）
    this.drawSoftShadow(ctx, heroX, groundY - 4, 58 * heightRatio, 15 * heightRatio, 1, 0.28);

    // 1.1 左右柴犬脚底软阴影（固定贴地）
    this.drawSoftShadow(ctx, turnerLeft.x, turnerLeft.y - 4, 46, 12, 0.82, 0.28);
    this.drawSoftShadow(ctx, turnerRight.x, turnerRight.y - 4, 46, 12, 0.82, 0.28);

    // 2. 节拍收缩光环（静音也能精准卡点）
    if (this.phase > 0.14 && this.phase < 0.62) {
      const distToHit = Math.abs(0.5 - this.phase);
      const ringRadius = 52 + distToHit * 240;
      const alpha = Math.max(0, 1 - distToHit * 2.7);
      ctx.strokeStyle =
        this.ropeMode === 'double'
          ? `rgba(255, 209, 102, ${alpha})`
          : this.ropeMode === 'feint'
          ? `rgba(199, 125, 255, ${alpha})`
          : this.isFever
          ? `rgba(0, 245, 212, ${alpha})`
          : `rgba(255, 255, 255, ${alpha * 0.85})`;
      ctx.lineWidth = distToHit < 0.055 ? 6 : 3;
      ctx.beginPath();
      ctx.ellipse(heroX, groundY + 4, ringRadius, ringRadius * 0.28, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawDebugOverlay(ctx) {
    if (!this.debugAnchors) return;
    const { heroX, groundY } = GAME_CONFIG.anchors;
    const { lx, ly, rx, ry } = this.getRopeEndpoints();

    ctx.save();
    // 地面基准红线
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
      ctx.moveTo(x - 14, y);
      ctx.lineTo(x + 14, y);
      ctx.moveTo(x, y - 14);
      ctx.lineTo(x, y + 14);
      ctx.stroke();
      ctx.font = 'bold 14px monospace';
      ctx.fillText(label, x + 10, y - 10);
    };

    drawCross(heroX, groundY, '#FF4D6D', `Hero(${heroX},${groundY})`);
    drawCross(lx, ly, '#00F5D4', `L-Hand(${Math.round(lx)},${Math.round(ly)})`);
    drawCross(rx, ry, '#00F5D4', `R-Hand(${Math.round(rx)},${Math.round(ry)})`);
    // 摇绳人脚底锚点
    const { turnerLeft, turnerRight } = GAME_CONFIG.anchors;
    drawCross(turnerLeft.x, turnerLeft.y, '#FFD166', 'L-Turner');
    drawCross(turnerRight.x, turnerRight.y, '#FFD166', 'R-Turner');
    ctx.font = 'bold 16px monospace';
    ctx.fillStyle = '#FF4D6D';
    ctx.fillText(`phase=${this.phase.toFixed(2)} mode=${this.ropeMode} fever=${this.isFever}`, 12, 26);
    ctx.restore();
  }

  render() {
    const ctx = this.ctx;
    const { designWidth: W, designHeight: H, anchors } = GAME_CONFIG;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.save();

    if (this.shakePower > 0) {
      ctx.translate((Math.random() - 0.5) * this.shakePower, (Math.random() - 0.5) * this.shakePower);
    }

    // Layer 1: 背景 —— 一体式舞台图（全屏一张，彻底删除 sky+ground 拼接逻辑）
    const stageImg = this.assets.images.bgStage;
    if (stageImg) {
      ctx.drawImage(stageImg, 0, 0, W, H);
      // Fever 时在 0.4s 内平滑叠入霓虹舞台
      if (this.feverBlend > 0.01 && this.assets.images.bgStageFever) {
        ctx.save();
        ctx.globalAlpha = this.feverBlend;
        ctx.drawImage(this.assets.images.bgStageFever, 0, 0, W, H);
        ctx.restore();
      }
    } else {
      // 无一体图时的纯色兜底（不再提供 sky/ground 拼接）
      const grad = ctx.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, '#ffd9c8'); grad.addColorStop(0.55, '#ffb98a'); grad.addColorStop(1, '#ff8e6a');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
    }

    // Layer 1.5: Fever 节拍脉冲光晕（叠加在一体式舞台之上、角色之下）
    if (this.feverBlend > 0.01) {
      ctx.save();
      ctx.globalAlpha = this.feverBlend * 0.5;
      const glow = ctx.createRadialGradient(W / 2, H * 0.52, 40, W / 2, H * 0.52, W * 0.75);
      const pulse = 0.35 + 0.3 * Math.abs(Math.sin(this.phase * Math.PI * 2));
      glow.addColorStop(0, `rgba(0, 245, 212, ${pulse})`);
      glow.addColorStop(0.45, 'rgba(56, 189, 248, 0.16)');
      glow.addColorStop(1, 'rgba(199, 125, 255, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }

    // Layer 4: 地面阴影与节拍光环
    this.drawGroundGuides(ctx);

    // Layer 5: 左右摇绳人（严格锁死绳子旋转相位）
    this.leftTurner.draw(ctx, anchors.turnerLeft.x, anchors.turnerLeft.y, anchors.turnerScale, this.phase);
    // 右侧摇绳人（图集为左柴犬水平镜像，颜色保持一致）
    this.rightTurner.draw(ctx, anchors.turnerRight.x, anchors.turnerRight.y, anchors.turnerScale, this.phase);

    // Layer 6: 绳子在身后时先渲染
    const ropeBehindHero = this.phase < 0.5;
    if (ropeBehindHero) this.drawProceduralRope(ctx);

    // Layer 7: 主角序列帧
    this.heroSprite.draw(ctx, anchors.heroX, anchors.groundY + this.heroYOffset, anchors.heroScale);

    // Layer 8: 绳子在身前时盖在主角前方
    if (!ropeBehindHero) this.drawProceduralRope(ctx);

    // Layer 9: 打击粒子
    for (const p of this.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Layer 10: 锚点调试辅助线
    this.drawDebugOverlay(ctx);

    ctx.restore();
  }

  loop(ts) {
    // 若 rAF 被系统挂起（切后台/长时间卡顿后恢复），ts 与 lastTs 差过大 → 重置基准，避免一次性大跳相位
    const rawDt = (ts - this.lastTs) / 1000;
    if (!Number.isFinite(rawDt) || rawDt < 0 || rawDt > 0.5) this.lastTs = ts;
    const dt = Math.max(0, Math.min(0.05, (ts - this.lastTs) / 1000));
    this.lastTs = ts;
    if (this.running) {
      this.update(dt);
    } else if (this.shakePower > 0 || this.particles.length > 0) {
      this.shakePower = Math.max(0, this.shakePower - dt * 58);
      this.heroSprite.update(dt);
    }
    this.render();
    if (this.running || this.shakePower > 0 || this.particles.length > 0) {
      this.rafId = requestAnimationFrame((nextTs) => this.loop(nextTs));
    }
  }
}
