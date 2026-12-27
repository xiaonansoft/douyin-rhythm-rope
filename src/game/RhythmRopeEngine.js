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
    groundY: 930,          // 主角脚底落点（舞台圆盘中心）
    heroX: 375,
    heroScale: 0.84,       // 512 帧图集缩放
    turnerScale: 0.66,
    // 手心锚点：柴犬图集(512帧, 缩放0.66)伸出的前爪在帧内约 (376,247) → 相对脚底锚点
    // dx=(376-256)*0.66≈79, dy=(501-247)*0.66≈168（向上）
    turnerLeft:  { x: 150, y: 998, handOffsetX: 80,  handOffsetY: -170 },
    turnerRight: { x: 600, y: 998, handOffsetX: -80, handOffsetY: -170 },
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

export const ASSET_MANIFEST = {
  images: {
    bgSky: 'assets/bg/sky.png',
    bgMid: 'assets/bg/midground.png',
    bgGround: 'assets/bg/ground.png',
    bgFeverSky: 'assets/bg/fever_sky.png',
  },
  sprites: {
    heroIdle:    { url: 'assets/sprites/hero_idle.png',    frames: 8, fw: 512, fh: 512, fps: 12, loop: true },
    heroJump:    { url: 'assets/sprites/hero_jump.png',    frames: 6, fw: 512, fh: 512, fps: 16, loop: false },
    heroDouble:  { url: 'assets/sprites/hero_double.png',  frames: 8, fw: 512, fh: 512, fps: 22, loop: false },
    heroTrip:    { url: 'assets/sprites/hero_trip.png',    frames: 6, fw: 512, fh: 512, fps: 14, loop: false },
    turnerLeft:  { url: 'assets/sprites/turner_left.png',  frames: 8, fw: 512, fh: 512, fps: 12, loop: true },
    turnerRight: { url: 'assets/sprites/turner_right.png', frames: 8, fw: 512, fh: 512, fps: 12, loop: true },
  },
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
  constructor(assets) {
    this.assets = assets;
    this.currentKey = 'heroIdle';
    this.time = 0;
  }

  play(key, reset = false) {
    if (this.currentKey !== key || reset) {
      this.currentKey = key;
      this.time = 0;
    }
  }

  update(dt) {
    this.time += dt;
  }

  draw(ctx, x, y, scale = 1, syncPhase = null) {
    const sp = this.assets.sprites[this.currentKey];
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

    this.heroSprite = new SpritePlayer(this.assets);
    this.leftTurner = new SpritePlayer(this.assets);
    this.rightTurner = new SpritePlayer(this.assets);
    this.leftTurner.play('turnerLeft');
    this.rightTurner.play('turnerRight');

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

    this.heroSprite.play('heroIdle', true);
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
    this.heroSprite.play('heroIdle', true);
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

  /** 玩家点击屏幕 / 按空格键时触发 */
  onTap() {
    if (!this.running) return;

    // 1. 滞空二连点：金绳极速双摇 (+3 / Fever +6)
    if (this.isAirborne && this.ropeMode === 'double' && !this.doubleTappedInAir) {
      this.doubleTappedInAir = true;
      this.heroSprite.play('heroDouble', true);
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
    this.heroSprite.play('heroJump', true);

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
    this.spawnParticles(GAME_CONFIG.anchors.heroX, GAME_CONFIG.anchors.groundY, pColor, grade === 'PERFECT' ? 16 : 8);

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
    this.heroSprite.play('heroTrip', true);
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
      const maxJumpH = this.doubleTappedInAir ? 215 : 160;
      this.heroYOffset = -Math.sin(t * Math.PI) * maxJumpH;
      if (t >= 1) {
        this.isAirborne = false;
        this.heroYOffset = 0;
        this.heroSprite.play('heroIdle', true);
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
    // 底部最高点略低于主角脚底，形成“绳子扫过脚底”的判定视觉；顶部抬高到主角头顶之上
    const swingAmp = verticalSwing > 0 ? (groundY - centerHandY + 34) : (centerHandY - 150);
    const ctrlY = centerHandY + verticalSwing * Math.max(swingAmp, 120);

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
    ctx.lineWidth = isFront ? baseWidth : Math.max(5, baseWidth * 0.65);
    ctx.strokeStyle = strokeColor;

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

  drawGroundGuides(ctx) {
    const { heroX, groundY } = GAME_CONFIG.anchors;
    const heightRatio = Math.max(0.25, 1 - Math.abs(this.heroYOffset) / 260);

    // 1. 动态地面投影
    ctx.save();
    ctx.fillStyle = `rgba(0, 0, 0, ${0.34 * heightRatio})`;
    ctx.beginPath();
    ctx.ellipse(heroX, groundY + 4, 62 * heightRatio, 17 * heightRatio, 0, 0, Math.PI * 2);
    ctx.fill();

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
    ctx.save();

    if (this.shakePower > 0) {
      ctx.translate((Math.random() - 0.5) * this.shakePower, (Math.random() - 0.5) * this.shakePower);
    }

    // Layer 1: 天空背景 + Fever 平滑渐变叠加
    if (this.assets.images.bgSky) {
      ctx.drawImage(this.assets.images.bgSky, 0, 0, W, H);
    } else {
      const grad = ctx.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, '#1D2238');
      grad.addColorStop(0.65, '#333859');
      grad.addColorStop(1, '#191C2B');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
    }

    if (this.feverBlend > 0.01) {
      ctx.save();
      ctx.globalAlpha = this.feverBlend;
      if (this.assets.images.bgFeverSky) {
        ctx.drawImage(this.assets.images.bgFeverSky, 0, 0, W, H);
      } else {
        const fGrad = ctx.createLinearGradient(0, 0, 0, H);
        fGrad.addColorStop(0, '#140B33');
        fGrad.addColorStop(0.55, '#3B1161');
        fGrad.addColorStop(1, '#120924');
        ctx.fillStyle = fGrad;
        ctx.fillRect(0, 0, W, H);
      }
      ctx.restore();
    }

    // Layer 1.5: Fever 期间叠加节拍脉冲光晕与边缘霓虹（增强暴走氛围）
    if (this.feverBlend > 0.01) {
      // 整体压暗偏紫：让白天场景“熄灯”进入电音节氛围
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      ctx.fillStyle = `rgba(150, 90, 255, ${0.55 * this.feverBlend})`;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();

      ctx.save();
      ctx.globalAlpha = this.feverBlend * 0.55;
      const glow = ctx.createRadialGradient(W / 2, H * 0.52, 40, W / 2, H * 0.52, W * 0.75);
      const pulse = 0.35 + 0.3 * Math.abs(Math.sin(this.phase * Math.PI * 2));
      glow.addColorStop(0, `rgba(0, 245, 212, ${pulse})`);
      glow.addColorStop(0.45, 'rgba(56, 189, 248, 0.16)');
      glow.addColorStop(1, 'rgba(199, 125, 255, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }

    // Layer 2: 中景（随节拍做轻微律动；仅随节奏呼吸，不遮住角色区）
    if (this.assets.images.bgMid) {
      const pulse = 1 + Math.sin(this.phase * Math.PI * 2) * 0.006;
      ctx.save();
      ctx.translate(W / 2, H / 2);
      ctx.scale(pulse, pulse);
      ctx.drawImage(this.assets.images.bgMid, -W / 2, -H / 2, W, H);
      ctx.restore();
    }

    // Layer 3: 地面舞台
    if (this.assets.images.bgGround) {
      ctx.drawImage(this.assets.images.bgGround, 0, H - 700, W, 700);
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.fillRect(0, anchors.groundY - 26, W, H - anchors.groundY + 26);
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, anchors.groundY - 26);
      ctx.lineTo(W, anchors.groundY - 26);
      ctx.stroke();
    }

    // Layer 4: 地面阴影与节拍光环
    this.drawGroundGuides(ctx);

    // Layer 5: 左右摇绳人（严格锁死绳子旋转相位）
    this.leftTurner.draw(ctx, anchors.turnerLeft.x, anchors.turnerLeft.y, anchors.turnerScale, this.phase);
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
