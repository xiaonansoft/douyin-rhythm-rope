/**
 * 《节奏跳绳王》主入口 —— 单一确定性渲染管线 + 全爽感反馈 HUD (抖音小站 DouBridge 合规)
 *
 * 本次核心修复与升级：
 * 1. 单一 rAF 循环：frame(now) 内依次执行 engine.step(now) -> engine.render() -> drawHUD()，彻底根除双循环闪烁
 * 2. 修复超车提示只触发第 1 个对手的 findIndex Bug：改为逐级队列追踪，每超越一位对手均爆发彩带 + 凯旋音效 + 晋升横幅
 * 3. 补齐金绳双摇 / 紫绳鬼步的高醒目局内预警胶囊（此前 UI.modePreview 未绘制）
 * 4. 清除 UTF-8 乱码字符，改用纯 Canvas 矢量绘制锁头与星章图标，全机型零豆腐块
 * 5. 首屏橱窗直接开放 5 款魔性跳绳款式一键切换（兰州拉面/山东大葱/光剑激光/快充线），大幅提升整活传播度
 */
import { RhythmRopeEngine, ROPE_SKINS, GAME_CONFIG, CHARACTER_ROSTER } from './game/RhythmRopeEngine.js';
import { BeatAudioManager } from './audio/BeatAudioManager.js';
import { DouBridgeStore } from './platform/DouBridgeStore.js';

const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
ctx.imageSmoothingEnabled = true;
ctx.imageSmoothingQuality = 'medium';
const W = 750, H = 1334;
const runtime = null; // 主工程 H5 无抖音小站 runtime（相关调用均 no-op）

const audio = new BeatAudioManager();
const store = new DouBridgeStore();
const params = new URLSearchParams(location.search);
const isFeedPreview = params.get('feed') === '1' || (typeof window !== 'undefined' && window.__RR_FEED__ === true);

const SKIN_KEYS = Object.keys(ROPE_SKINS);

// 真机 safeTop（抖音顶部作者栏/关闭胶囊占位，iPhone 约 147px）；测试/调试可用 window.__RR_SAFE_TOP__ 注入
let safeTop = (typeof window !== 'undefined' && typeof window.__RR_SAFE_TOP__ === 'number') ? window.__RR_SAFE_TOP__ : 0;

const GLOBAL_GHOSTS = [
  { name: '东京·Kenji',   score: 5,   rankPct: '前 75%' },
  { name: '首尔·Mina',    score: 14,  rankPct: '前 58%' },
  { name: '成都·阿杰',    score: 28,  rankPct: '前 42%' },
  { name: '巴黎·Lucas',   score: 48,  rankPct: '前 28%' },
  { name: '纽约·Chloe',   score: 72,  rankPct: '前 18%' },
  { name: '上海·电音手',  score: 100, rankPct: '前 10%' },
  { name: '伦敦·Oliver',  score: 135, rankPct: '前 5%' },
  { name: '台北·闪电脚',  score: 175, rankPct: '前 2%' },
  { name: '柏林·Max',     score: 225, rankPct: '前 0.5%' },
  { name: '全球榜首·神速', score: 300, rankPct: '全球第 1' },
];

const UI = {
  scene: 'showcase', // showcase | playing | gameover
  charIdx: 0,
  skinIdx: 0,
  best: 0,
  isNewRecord: false,
  lastRun: { score: 0, bpm: 94, maxCombo: 0 },
  newlyUnlocked: [],
  unlockAt: 0,
  hit: {},
  state: null,
  nextGhostIdx: 0,
  prevGhostScore: 0,
  toast: null,
  scorePopAt: 0,
  comboPopAt: 0,
  popups: [],
  modePreview: 'normal',
  posterAt: 0,
  posterToastShown: false,
  pressed: null,
  shakeAt: 0,          // 未解锁按钮点击轻晃提示时间戳
  charSwitchAt: 0,     // 切人弹入动效起始时间戳
  charSwitchDir: 0,
};

const engine = new RhythmRopeEngine(canvas, {
  onUpbeat: (info) => audio.playUpbeatGroove(info),
  onFeverVibe: () => { store.vibrateShort(); },
  onBeatCue: (info) => audio.playBeatCue(info),
  onFloorSlap: (info) => audio.playFloorSlap(info),
  onModePreview: (mode) => { UI.modePreview = mode; },
  onStateChange: (snap) => {
    UI.state = snap;
  },
  onFeverChange: (active) => {
    if (active) {
      UI.nextGhostIdx = GLOBAL_GHOSTS.filter((g) => g.score <= (engine.score || 0)).length;
      UI.prevGhostScore = UI.nextGhostIdx > 0 ? GLOBAL_GHOSTS[UI.nextGhostIdx - 1].score : 0;
      // 进入 Fever：暂停 groove → 从头播放 bgmFever + 闪耀和弦
      audio.setFeverMode(true);
      store.vibrateLong();
      UI.popups.push({ text: 'FEVER 暴走 ×2 !', tag: 'FEVER', at: performance.now() });
    } else {
      // 退出 Fever：停 bgmFever → 恢复 bgmGroove
      audio.setFeverMode(false);
    }
  },
  onJudge: (ev) => {
    const now = performance.now();
    UI.scorePopAt = now;
    if ((ev.combo || 0) >= 2) UI.comboPopAt = now;

    const labelMap = {
      PERFECT: `PERFECT +${ev.delta || 1}`,
      GREAT:   `GREAT +${ev.delta || 1}`,
      CLOSE:   `极限擦边! +${ev.delta || 1}`,
      DOUBLE:  `金绳双摇 +${ev.delta || 3}`,
      FEINT:   `鬼步神接 +${ev.delta || 5}`,
      SHIELD:  '音浪护盾救场!',
      FRENZY:  '连击狂欢 +1',
    };
    if (labelMap[ev.tag] && ev.tag !== 'FRENZY') {
      UI.popups.push({ text: labelMap[ev.tag], tag: ev.tag, at: now });
    }

    // 逐级检查是否超越下一位全球对手（彻底修复旧版只触发 index 0 的 Bug）
    const curScore = ev.score || 0;
    let passedGhost = null;
    while (UI.nextGhostIdx < GLOBAL_GHOSTS.length && curScore >= GLOBAL_GHOSTS[UI.nextGhostIdx].score) {
      passedGhost = GLOBAL_GHOSTS[UI.nextGhostIdx];
      UI.prevGhostScore = passedGhost.score;
      UI.nextGhostIdx++;
    }
    if (passedGhost) {
      UI.toast = {
        text: `已超越【${passedGhost.name}】· 晋升${passedGhost.rankPct}！`,
        at: now,
      };
      audio.playOvertake();
      engine.spawnConfetti(22);
      store.vibrateShort();
    } else {
      audio.playJudge(ev);
      if (ev.tag === 'PERFECT' || ev.tag === 'DOUBLE' || ev.tag === 'FEINT') {
        store.vibrateShort();
      }
    }
  },
  onGameOver: ({ score, bpm, maxCombo }) => {
    UI.lastRun = { score, bpm, maxCombo: maxCombo || 0 };
    audio.stopBgm();
    audio.playTrip();
    store.vibrateLong();
    const { best, newlyUnlocked, isNewRecord } = store.submitScore(score, CHARACTER_ROSTER);
    UI.best = best;
    UI.newlyUnlocked = newlyUnlocked;
    UI.isNewRecord = isNewRecord && score > 0;
    UI.unlockAt = performance.now();
    UI.hit.posterBack = null; UI.hit.posterShare = null; UI.hit.feedShareCta = null;
    try { runtime && runtime.syncShareButton && runtime.syncShareButton(null); } catch (_) {}
    if (newlyUnlocked.length || UI.isNewRecord) {
      engine.spawnConfetti(34);
    }
    setTimeout(() => {
      if (!engine.running) UI.scene = 'gameover';
    }, 520);
  },
});

window.__rr = { engine, UI, store, audio };

// ───────────────────────── 按压回弹反馈（110ms 0.94x） ─────────────────────────
const PRESS_FEEDBACK_MS = 110;
function pressScale(id) {
  const pr = UI.pressed;
  if (!pr || pr.id !== id) return 1;
  const age = performance.now() - pr.at;
  if (age >= PRESS_FEEDBACK_MS) { UI.pressed = null; return 1; }
  const k = age / PRESS_FEEDBACK_MS;
  return 1 - 0.06 * Math.sin(Math.PI * Math.min(1, k));
}

// ───────────────────────── 真实墨迹几何中心排版（按钮/胶囊文字不再偏移） ─────────────────────────
// 注意：抖音原生 2D（Skia）的 measureText 忽略 textAlign='center'，返回 actualBoundingBoxLeft≈0 /
// actualBoundingBoxRight≈width —— 绝不能用 Left/Right 偏移 X（否则整段文字被向左推半个字宽飞出按钮）。
// 水平一律 textAlign='center' + x = cx；仅垂直用 ascent/descent 并做 0.26~0.42fs 安全钳制。
function drawCenteredText(c, text, cx, cy, maxWidth) {
  const prevAlign = c.textAlign, prevBaseline = c.textBaseline;
  c.textAlign = 'center';
  c.textBaseline = 'alphabetic';
  const m = c.measureText(text);
  const fs = Number((/(\d+(?:\.\d+)?)px/.exec(c.font) || [])[1]) || 26;
  let dy = fs * 0.35;
  if (Number.isFinite(m.actualBoundingBoxAscent) && Number.isFinite(m.actualBoundingBoxDescent)) {
    const rawDy = (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
    if (rawDy >= fs * 0.26 && rawDy <= fs * 0.42) dy = rawDy;
  }
  const x = cx;
  if (maxWidth) c.fillText(text, x, cy + dy, maxWidth); else c.fillText(text, x, cy + dy);
  c.textAlign = prevAlign;
  c.textBaseline = prevBaseline;
}

// ───────────────────────── 圆度补偿（19.5:9 全面屏拉伸把圆画成竖椭圆） ─────────────────────────
// 画布逻辑 750x1334，但设备 393x852（比例 0.461 vs 0.562）→ 逻辑圆在真机上被纵向拉长 1.22 倍。
// 绘制圆盘时围绕圆心叠加 ctx.scale(1, circleYScale()) 反向补偿，保证圆在屏幕上仍是正圆。
function circleYScale() {
  let dw = 0, dh = 0;
  try {
    if (typeof runtime !== 'undefined' && runtime && runtime.deviceW) { dw = runtime.deviceW; dh = runtime.deviceH; }
  } catch (_) {}
  if (!dw) { dw = (typeof window !== 'undefined' && window.innerWidth) || 390; dh = (typeof window !== 'undefined' && window.innerHeight) || 844; }
  return Math.max(0.76, Math.min(1.05, (dw / W) / (dh / H)));
}

// ───────────────────────── Canvas 矢量绘图辅助 ─────────────────────────
function rr(c, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + rad, y);
  c.arcTo(x + w, y, x + w, y + h, rad);
  c.arcTo(x + w, y + h, x, y + h, rad);
  c.arcTo(x, y + h, x, y, rad);
  c.arcTo(x, y, x + w, y, rad);
  c.closePath();
}

/** 矢量小锁图标（避免任何机型 Emoji 乱码或豆腐块） */
function drawLockIcon(c, cx, cy, size = 18, color = '#8a7a70') {
  c.save();
  c.strokeStyle = color;
  c.fillStyle = color;
  c.lineWidth = 2.6;
  // 锁梁半圆
  c.beginPath();
  c.arc(cx, cy - size * 0.18, size * 0.30, Math.PI, 0, false);
  c.stroke();
  // 锁身圆角矩形
  rr(c, cx - size * 0.44, cy - size * 0.18, size * 0.88, size * 0.72, 4);
  c.fill();
  c.restore();
}

function currentChar() { return CHARACTER_ROSTER[UI.charIdx % CHARACTER_ROSTER.length]; }
function currentSkinKey() { return SKIN_KEYS[UI.skinIdx % SKIN_KEYS.length]; }
function isUnlocked(id) { return store.isUnlocked(id); }

function hasCharSprite(id) {
  const sp = engine.assets?.sprites;
  return Boolean(sp && sp[`${id}_idle`] && sp[`${id}_idle`].img);
}

function drawThemeSilhouette(c, x, y, scale, theme, silhouette = false) {
  c.save();
  c.fillStyle = silhouette ? 'rgba(40,44,60,0.55)' : theme;
  c.beginPath(); c.arc(x, y - 196 * scale, 52 * scale, 0, Math.PI * 2); c.fill();
  c.beginPath(); c.arc(x, y - 216 * scale, 24 * scale, 0, Math.PI * 2); c.fill();
  rr(c, x - 44 * scale, y - 152 * scale, 88 * scale, 118 * scale, 26 * scale); c.fill();
  rr(c, x - 34 * scale, y - 40 * scale, 26 * scale, 40 * scale, 12 * scale); c.fill();
  rr(c, x + 8 * scale, y - 40 * scale, 26 * scale, 40 * scale, 12 * scale); c.fill();
  c.restore();
}

// ───────────────────────── 首屏潮玩橱窗（纯 Canvas） ─────────────────────────
function drawShowcase(now) {
  const stage = engine.assets.images.bgStage;
  if (stage) ctx.drawImage(stage, 0, 0, W, H);
  else {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#ffd9c8'); g.addColorStop(0.5, '#ffb98a'); g.addColorStop(1, '#ff8e6a');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }

  const ch = currentChar();
  const unlocked = isUnlocked(ch.id);
  const t = now / 1000;

  // 顶部立体主标题
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.font = '900 72px "PingFang SC","Hiragino Sans GB","Yuanti SC",system-ui,sans-serif';
  const titleY = safeTop + 168;
  ctx.fillStyle = '#5C2B29';
  for (let i = 10; i >= 4; i--) ctx.fillText('节奏跳绳王', W / 2, titleY + i);
  ctx.strokeStyle = '#5C2B29';
  ctx.lineWidth = 20;
  ctx.strokeText('节奏跳绳王', W / 2, titleY);
  ctx.lineWidth = 12;
  ctx.strokeText('节奏跳绳王', W / 2, titleY);
  const tg = ctx.createLinearGradient(0, titleY - 72, 0, titleY + 8);
  tg.addColorStop(0, '#FFFDF4');
  tg.addColorStop(0.55, '#FFF4C2');
  tg.addColorStop(1, '#FFD766');
  ctx.fillStyle = '#000000';
  ctx.fillStyle = tg;
  ctx.fillText('节奏跳绳王', W / 2, titleY);
  ctx.restore();

  // 最高纪录胶囊
  const pillW = 248, pillH = 44, px = (W - pillW) / 2, py = safeTop + 194;
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  rr(ctx, px, py, pillW, pillH, 22); ctx.fill();
  ctx.strokeStyle = 'rgba(255,140,90,0.45)'; ctx.lineWidth = 2;
  rr(ctx, px, py, pillW, pillH, 22); ctx.stroke();
  ctx.fillStyle = '#c2562c';
  ctx.font = '800 22px "PingFang SC",system-ui,sans-serif';
  drawCenteredText(ctx, `最高纪录：${UI.best} 分`, W / 2, py + pillH / 2);
  ctx.restore();

  // 橱窗角色预览
  drawShowcaseHero(ch, unlocked, t);

  // 左右切人箭头 (热区 96x96 >= 88x88 抖音小站标准)
  const arrowY = 740, R = 40;   // 视觉半径 40（iPhone 上视觉直径约 42pt，贴近 Apple HIG 44pt 下限）
  if (!isFeedPreview) {
    const drawArrow = (cx, dir) => {
      const prArrow = pressScale(dir < 0 ? 'left' : 'right');
      ctx.save();
      if (prArrow !== 1) {
        ctx.translate(cx, arrowY);
        ctx.scale(prArrow, prArrow);
        ctx.translate(-cx, -arrowY);
      }
      // 圆度补偿：19.5:9 全面屏下箭头圆盘被纵向拉长 → 围绕圆心做 y 向反向缩放
      const cysArrow = circleYScale();
      ctx.translate(cx, arrowY); ctx.scale(1, cysArrow); ctx.translate(-cx, -arrowY);
      // 软阴影用「多层下移椭圆渐变」代替 shadowBlur（移动端 2D 更快）
      ctx.fillStyle = 'rgba(255,250,240,0.94)';   // 先以不透明/浅色填充重置原生 2D 继承的半透明状态
      const sg = ctx.createRadialGradient(cx, arrowY + 6, R * 0.3, cx, arrowY + 6, R * 1.25);
      sg.addColorStop(0, 'rgba(92,43,41,0.30)'); sg.addColorStop(1, 'rgba(92,43,41,0)');
      ctx.fillStyle = '#000000';
      ctx.fillStyle = sg;
      ctx.beginPath(); ctx.ellipse(cx, arrowY + 6, R * 1.25, R * 1.05, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,250,240,0.94)';
      ctx.beginPath(); ctx.arc(cx, arrowY, R, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#FF8A5C'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(cx, arrowY, R, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#D94B30';
      ctx.beginPath();
      const s = 13;
      if (dir < 0) {
        ctx.moveTo(cx + s * 0.6, arrowY - s);
        ctx.lineTo(cx - s * 0.7, arrowY);
        ctx.lineTo(cx + s * 0.6, arrowY + s);
      } else {
        ctx.moveTo(cx - s * 0.6, arrowY - s);
        ctx.lineTo(cx + s * 0.7, arrowY);
        ctx.lineTo(cx - s * 0.6, arrowY + s);
      }
      ctx.closePath(); ctx.fill();
      ctx.restore();
    };
    drawArrow(126, -1);
    drawArrow(624, 1);
    // 拇指友好热区（与角色名牌胶囊/换肤胶囊零重叠）：左侧贴边、右侧贴边
    UI.hit.left = { x: 16, y: 644, w: 212, h: 192 };
    UI.hit.right = { x: 522, y: 644, w: 212, h: 192 };
  } else {
    UI.hit.left = null; UI.hit.right = null;
  }

  // 角色名牌胶囊
  ctx.save();
  ctx.font = '800 26px "PingFang SC",system-ui,sans-serif';
  const tw = ctx.measureText(ch.name).width;
  const extraLock = unlocked ? 0 : 30;
  const bw = Math.max(244, tw + 68 + extraLock), bh = 52, bx = (W - bw) / 2, by = 890;
  ctx.fillStyle = 'rgba(255,252,245,0.95)';
  rr(ctx, bx, by, bw, bh, 26); ctx.fill();
  ctx.strokeStyle = 'rgba(255,140,90,0.55)'; ctx.lineWidth = 2;
  rr(ctx, bx, by, bw, bh, 26); ctx.stroke();
  ctx.fillStyle = unlocked ? '#2b2b2b' : '#8a7a70';
  drawCenteredText(ctx, ch.name, bx + bw / 2 - (unlocked ? 0 : 15), by + bh / 2);
  if (!unlocked) {
    drawLockIcon(ctx, bx + bw / 2 + tw / 2 + 10 - 15, by + bh / 2 - 1, 20, '#8a7a70');
    ctx.font = '700 20px "PingFang SC",system-ui,sans-serif';
    ctx.fillStyle = 'rgba(60,40,30,0.88)';
    drawCenteredText(ctx, `单局满 ${ch.unlockScore} 分自动解锁`, W / 2, by + 80);
  }
  ctx.restore();

  // 跳绳款式快捷切换胶囊（释放兰州拉面/山东大葱/激光光剑的整活魅力！）
  if (!isFeedPreview) {
    const sKey = currentSkinKey();
    const sCfg = ROPE_SKINS[sKey];
    const skinText = `跳绳：${sCfg.name}  ▶`;
    ctx.save();
    ctx.font = '800 24px "PingFang SC",system-ui,sans-serif';
    const twS = ctx.measureText(skinText).width;
    // 圆点(16) + 间距(12) + 文字 作为整体居中组，胶囊与内容不再错位
    const groupW = 16 + 12 + twS;
    const sw = Math.max(276, groupW + 56);
    const sh = 58, sx = (W - sw) / 2, sy = unlocked ? 976 : 990;
    const prSkin = pressScale('skin');
    if (prSkin !== 1) {
      ctx.translate(sx + sw / 2, sy + sh / 2);
      ctx.scale(prSkin, prSkin);
      ctx.translate(-(sx + sw / 2), -(sy + sh / 2));
    }
    ctx.fillStyle = 'rgba(28, 32, 52, 0.80)';
    rr(ctx, sx, sy, sw, sh, 25); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 2;
    rr(ctx, sx, sy, sw, sh, 25); ctx.stroke();
    // 皮肤色点指示器（与文字同组居中）
    const gStart = sx + (sw - groupW) / 2;
    ctx.fillStyle = sCfg.color;
    ctx.beginPath(); ctx.arc(gStart + 8, sy + sh / 2, 8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#FFFDF5';
    drawCenteredText(ctx, skinText, gStart + 28 + twS / 2, sy + sh / 2);
    ctx.restore();
    // 拇指友好热区：左右各外扩 56（覆盖右侧 ▶ 外沿指腹落点），上下各外扩 30，高度 118
    UI.hit.skin = { x: sx - 56, y: sy - 30, w: sw + 112, h: 118 };
  } else {
    UI.hit.skin = null;
  }

  // 底部 3D 潮玩主按钮
  if (!isFeedPreview) {
    const btnW = 352, btnH = 98, cx = W / 2, cy = 1142;   // 微上移远离 iPhone Home 指示条
    const breathe = 1 + 0.024 * Math.sin(t * 3.0);
    const prPlay = pressScale('play');
    let shakeX = 0;
    if (UI.shakeAt) {
      const sAge = performance.now() - UI.shakeAt;
      if (sAge < 220) shakeX = Math.sin(sAge / 220 * Math.PI * 4) * 7 * (1 - sAge / 220);
      else UI.shakeAt = 0;
    }
    ctx.save();
    ctx.translate(cx + shakeX, cy);
    ctx.scale(breathe * prPlay, breathe * prPlay);
    const bx2 = -btnW / 2, by2 = -btnH / 2;
    if (unlocked) {
      ctx.fillStyle = '#D94B30';
      rr(ctx, bx2, by2 + 8, btnW, btnH, btnH / 2); ctx.fill();
      const bg = ctx.createLinearGradient(0, by2, 0, by2 + btnH);
      bg.addColorStop(0, '#FFB27A'); bg.addColorStop(0.55, '#FF8B5C'); bg.addColorStop(1, '#FF6D4A');
      ctx.fillStyle = '#000000';
      ctx.fillStyle = bg;
      rr(ctx, bx2, by2, btnW, btnH, btnH / 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.32)';
      // 顶部纤细边缘反光（不再是大块高光条压住文字上沿）
      rr(ctx, bx2 + 34, by2 + 6, btnW - 68, 12, 6); ctx.fill();
      ctx.strokeStyle = '#FFF6E6'; ctx.lineWidth = 4;
      rr(ctx, bx2 + 2, by2 + 2, btnW - 4, btnH - 4, (btnH - 4) / 2); ctx.stroke();
      ctx.fillStyle = 'rgba(150,50,20,0.45)';
      ctx.font = '900 42px "PingFang SC","Hiragino Sans GB",system-ui,sans-serif';
      // 阴影与正面统一走 drawCenteredText（水平恒为 cx=0，绝不做 actualBoundingBoxLeft 偏移）
      drawCenteredText(ctx, '开 跳', 0, 2.5);
      ctx.fillStyle = '#ffffff';
      drawCenteredText(ctx, '开 跳', 0, 0);
    } else {
      ctx.fillStyle = '#A99F96'; rr(ctx, bx2, by2 + 8, btnW, btnH, btnH / 2); ctx.fill();
      ctx.fillStyle = '#CFC6BD'; rr(ctx, bx2, by2, btnW, btnH, btnH / 2); ctx.fill();
      ctx.strokeStyle = '#FFF6E6'; ctx.lineWidth = 4;
      rr(ctx, bx2 + 2, by2 + 2, btnW - 4, btnH - 4, (btnH - 4) / 2); ctx.stroke();
      ctx.fillStyle = '#5A4636';
      ctx.font = '800 26px "PingFang SC",system-ui,sans-serif';
      drawCenteredText(ctx, `满 ${ch.unlockScore} 分解锁`, 0, 0);
    }
    ctx.restore();
    // 拇指友好热区：上沿包住 1.024x 呼吸放大，底部直接延伸到底部安全边（1066..1322），消除底部漏点；未解锁时按钮为「满 X 分解锁」灰色态
    UI.hit.play = { x: cx - 245, y: unlocked ? 1066 : 1080, w: 490, h: 256 };
  } else if (isFeedPreview && UI.scene === 'showcase') {
    UI.hit.play = { x: 0, y: 0, w: W, h: H };
  }
}

function drawShowcaseHero(ch, unlocked, t) {
  const sp = engine.assets.sprites;
  const A = GAME_CONFIG.anchors;
  const has = hasCharSprite(ch.id);
  // 切人 140ms 轻量弹入：水平微滑 18px -> 0，缩放 0.92 -> 1.0（ease-out，无卡顿）
  let animK = 1;
  if (UI.charSwitchAt) {
    const age = performance.now() - UI.charSwitchAt;
    if (age < 140) {
      const k = 1 - age / 140;
      animK = 1 - 0.08 * Math.pow(k, 2);
    } else {
      UI.charSwitchAt = 0;
    }
  }
  const slideDir = UI.charSwitchDir >= 0 ? 1 : -1;
  const slideX = (1 - animK) / 0.08 * 18 * slideDir;
  const scale = A.heroScale * 1.06 * animK;
  const x = A.heroX;
  const y = A.groundY + 6 + Math.sin(t * 3.6) * 4;

  engine.drawSoftShadow(ctx, x, y - 4, 58, 15, 0.9, 0.28);

  if (has) {
    const s = sp[`${ch.id}_idle`];
    const fw = s.fw || 384, fh = s.fh || 384;
    const frameIdx = Math.floor(t * (s.fps || 12)) % (s.frames || 8);
    ctx.save();
    if (slideX) ctx.translate(slideX, 0);
    if (unlocked) {
      ctx.drawImage(s.img, frameIdx * fw, 0, fw, fh, x - fw * scale * 0.5, y - fh * scale * 0.984, fw * scale, fh * scale);
    } else {
      // 未解锁剪影：优先使用预烘焙的整条剪影（0.5x 条带，零逐帧建 canvas）；未就绪时用离屏缓存兜底
      const strip = engine.assets.getBakedSilhouette ? engine.assets.getBakedSilhouette(`${ch.id}_idle`) : null;
      if (strip) {
        const sw0 = strip.width / (s.frames || 8), sh0 = strip.height;
        ctx.drawImage(strip, frameIdx * sw0, 0, sw0, sh0, x - fw * scale * 0.5, y - fh * scale * 0.984, fw * scale, fh * scale);
      } else {
        const cache = drawShowcaseHero._silCache || (drawShowcaseHero._silCache = new Map());
        const key = `${ch.id}_${frameIdx}`;
        let sc = cache.get(key);
        if (!sc) {
          sc = document.createElement('canvas');
          sc.width = fw; sc.height = fh;
          const sx = sc.getContext('2d');
          sx.drawImage(s.img, frameIdx * fw, 0, fw, fh, 0, 0, fw, fh);
          sx.globalCompositeOperation = 'source-atop';
          sx.fillStyle = 'rgba(30,34,48,0.78)';
          sx.fillRect(0, 0, fw, fh);
          sx.globalCompositeOperation = 'source-over';
          cache.set(key, sc);
        }
        ctx.drawImage(sc, 0, 0, fw, fh, x - fw * scale * 0.5, y - fh * scale * 0.984, fw * scale, fh * scale);
      }
    }
    ctx.restore();
  } else {
    drawThemeSilhouette(ctx, x, y + 40, 1.0, ch.theme, !unlocked);
  }
}

// ───────────────────────── 局内高爽感纯 Canvas HUD ─────────────────────────
function drawAudioToggle(now) {
  // 左上角安全区极简半透明圆形音量开关（避开顶栏胶囊与抖音右上角宿主按钮；热区 88x88）
  // 圆心内移至 x=68 脱离 iOS 左侧 0~20pt 侧滑返回手势延迟区；半径放大到 32（iPhone 视觉 44pt 下限）
  const bx = 68, by = safeTop + 110, br = 30;
  const muted = Boolean(audio.muted);
  ctx.save();
  const prAudio = pressScale('audio');
  if (prAudio !== 1) {
    ctx.translate(bx, by);
    ctx.scale(prAudio, prAudio);
    ctx.translate(-bx, -by);
  }
  // 圆度补偿：19.5:9 全面屏下逻辑圆会被纵向拉成竖椭圆 → 围绕圆心做 y 向反向缩放
  const cysA = circleYScale();
  ctx.translate(bx, by); ctx.scale(1, cysA); ctx.translate(-bx, -by);
  ctx.fillStyle = 'rgba(20, 14, 30, 0.42)';
  ctx.beginPath(); ctx.arc(bx, by, br, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.62)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(bx, by, br, 0, Math.PI * 2); ctx.stroke();
  // 喇叭图标（纯矢量）
  ctx.fillStyle = '#FFFDF5';
  ctx.beginPath();
  ctx.moveTo(bx - 13, by - 5); ctx.lineTo(bx - 6, by - 5); ctx.lineTo(bx + 2, by - 12);
  ctx.lineTo(bx + 2, by + 12); ctx.lineTo(bx - 6, by + 5); ctx.lineTo(bx - 13, by + 5);
  ctx.closePath(); ctx.fill();
  if (muted) {
    // 静音斜杠
    ctx.strokeStyle = '#FF6B6B'; ctx.lineWidth = 3.5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(bx - 14, by - 14); ctx.lineTo(bx + 14, by + 14); ctx.stroke();
  } else {
    // 声波弧线
    ctx.strokeStyle = 'rgba(255,253,245,0.92)'; ctx.lineWidth = 2.6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(bx + 3, by, 7, -0.75, 0.75); ctx.stroke();
    ctx.beginPath(); ctx.arc(bx + 3, by, 12, -0.7, 0.7); ctx.stroke();
  }
  ctx.restore();
  // 热区向左直通屏幕边缘 x=0，防止点左边缘穿透误跳
  UI.hit.audioToggle = { x: 0, y: Math.max(0, by - 64), w: 144, h: 128 };
}

function drawHUD(now) {
  const st = UI.state || engine.getSnapshot();
  const cx = W / 2;
  const topY = safeTop + 14;
  drawAudioToggle(now);

  // ── 1) 顶部全球追逐超车胶囊栏（带实时追赶进度底色 + 临近超车红金闪烁压迫感）
  const ghost = GLOBAL_GHOSTS[UI.nextGhostIdx] || null;
  const diff = ghost ? Math.max(0, ghost.score - (st.score || 0)) : 0;
  const almostThere = ghost && diff > 0 && diff <= 3;
  const curScore = st.score || 0;

  // 超车成功提示：1.5s 内顶栏原位变青蓝流光底（不再在画面中央额外挂横幅）
  const overtakeToast = UI.toast;
  const toastAge = overtakeToast ? (now - overtakeToast.at) / 1000 : 99;
  const showOvertake = toastAge >= 0 && toastAge <= 1.5;
  if (UI.toast && toastAge > 1.5) UI.toast = null;

  // 临门一脚钩子：距离下一只未解锁潮玩只差 1~5 分 → 顶栏优先金色闪烁
  let nearUnlock = null;
  for (const c of CHARACTER_ROSTER) {
    if (c.unlockScore > 0 && !isUnlocked(c.id)) {
      const d = c.unlockScore - curScore;
      if (d >= 1 && d <= 5) { nearUnlock = { ch: c, d }; break; }
    }
  }

  const barPulse = (almostThere || nearUnlock) ? 1 + 0.018 * Math.sin(now * 0.018) : 1;
  const pulse = barPulse;

  const barW = 668, barH = 52, barX = (W - barW) / 2, barY = topY;
  ctx.save();
  ctx.translate(cx, barY + barH / 2);
  ctx.scale(pulse, pulse);
  ctx.translate(-cx, -(barY + barH / 2));

  // 胶囊下的柔和投影（径向渐变，避免 shadowBlur）
  ctx.fillStyle = '#000000';   // 先重置原生 2D 继承的半透明填充状态，再切渐变
  const bsg = ctx.createLinearGradient(0, barY + barH - 8, 0, barY + barH + 16);
  bsg.addColorStop(0, 'rgba(92,43,41,0.20)'); bsg.addColorStop(1, 'rgba(92,43,41,0)');
  ctx.fillStyle = '#000000';
  ctx.fillStyle = bsg;
  rr(ctx, barX + 10, barY + barH - 8, barW - 20, 22, 11); ctx.fill();
  if (showOvertake) {
    // 超车瞬间：顶栏青蓝流光底
    ctx.fillStyle = '#000000';
    const og = ctx.createLinearGradient(barX, 0, barX + barW, 0);
    og.addColorStop(0, '#00E8D0'); og.addColorStop(0.55, '#38BDF8'); og.addColorStop(1, '#7C9BFF');
    ctx.fillStyle = '#000000';
    ctx.fillStyle = og;
    rr(ctx, barX, barY, barW, barH, 26); ctx.fill();
  } else if (nearUnlock) {
    ctx.fillStyle = 'rgba(255, 236, 179, 0.97)';
    rr(ctx, barX, barY, barW, barH, 26); ctx.fill();
  } else {
    ctx.fillStyle = almostThere ? 'rgba(255, 244, 214, 0.95)' : 'rgba(255, 250, 240, 0.88)';
    rr(ctx, barX, barY, barW, barH, 26); ctx.fill();
  }

  // 追赶进度内衬填充（超车提示 / 临门一脚时让位于整条底色）
  if (ghost && !showOvertake && !nearUnlock) {
    const span = Math.max(1, ghost.score - UI.prevGhostScore);
    const prog = Math.max(0, Math.min(1, ((st.score || 0) - UI.prevGhostScore) / span));
    if (prog > 0.02) {
      // 无 clip：用圆角进度条直接绘制（宽度随进度，右端圆角自然收口）
      const wProg = Math.max(10, barW * prog);
      rr(ctx, barX + 2, barY + 2, wProg - 4, barH - 4, 24);
      ctx.fillStyle = almostThere ? 'rgba(255, 168, 76, 0.28)' : 'rgba(0, 210, 180, 0.14)';
      ctx.fill();
    }
  }

  ctx.strokeStyle = showOvertake ? 'rgba(255,255,255,0.95)' : nearUnlock ? '#FFB300' : almostThere ? '#FF8A3D' : 'rgba(255,255,255,0.88)';
  ctx.lineWidth = (almostThere || nearUnlock) ? 3 : 2;
  rr(ctx, barX, barY, barW, barH, 26); ctx.stroke();

  // 右侧 BPM 胶囊几何先行计算：ghostText 用 maxWidth 限宽，绝不与右侧 BPM 胶囊相撞
  const bpmText = `${Math.round(st.bpm || 94)} BPM`;
  ctx.font = '900 21px "PingFang SC","Hiragino Sans GB",system-ui,sans-serif';
  const bpmW = ctx.measureText(bpmText).width + 28;
  const bpmX = barX + barW - bpmW - 10, bpmY = barY + 7, bpmH = barH - 14;

  let ghostText;
  if (showOvertake) ghostText = `★ ${overtakeToast.text}`;
  else if (nearUnlock) ghostText = `★ 再拿 ${nearUnlock.d} 分解锁新潮玩【${nearUnlock.ch.name}】！`;
  else if (ghost) ghostText = almostThere ? `⚡ 再拿 ${diff} 分即刻超车【${ghost.name}】！` : `距超越【${ghost.name}】还差 ${diff} 分`;
  else ghostText = '★ 已登顶【全球实时榜首】！';
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.font = '800 22px "PingFang SC","Hiragino Sans GB",system-ui,sans-serif';
  ctx.fillStyle = showOvertake ? '#FFFFFF' : nearUnlock ? '#8A4B00' : almostThere ? '#C83E1D' : '#5C2B29';
  ctx.fillText(ghostText, barX + 24, barY + barH / 2 + 1, bpmX - barX - 34);

  // 右侧 BPM 节拍脉冲胶囊绘制
  const beat = 0.5 + 0.5 * Math.sin(engine.phase * Math.PI * 2);
  ctx.fillStyle = st.isFever ? `rgba(0, 245, 212, ${0.28 + beat * 0.25})` : `rgba(0, 196, 168, ${0.16 + beat * 0.18})`;
  rr(ctx, bpmX, bpmY, bpmW, bpmH, bpmH / 2); ctx.fill();
  ctx.fillStyle = '#008F7E';
  drawCenteredText(ctx, bpmText, bpmX + bpmW / 2, barY + barH / 2);
  ctx.restore();

  // ── 2) Fever 能量槽（满格变彩虹流光 + 护盾在线提示）
  const fx = barX + 16, fy = barY + barH + 8, fw = barW - 32, fh = 13;
  ctx.save();
  ctx.fillStyle = 'rgba(92,43,41,0.24)';
  rr(ctx, fx, fy, fw, fh, fh / 2); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 1.5;
  rr(ctx, fx - 1, fy - 1, fw + 2, fh + 2, fh / 2 + 1); ctx.stroke();

  const ratio = Math.max(0, Math.min(1, st.feverRatio || 0));
  const fillW = Math.max(0, fw * ratio);
  if (fillW > 2) {
    ctx.save();
    const wFill = Math.max(fillW, fh);
    ctx.fillStyle = '#000000';   // 重置半透明继承，避免 Fever 槽在安卓原生 2D 隐形
    if (st.isFever) {
      // 满格彩虹流光：整条绘制渐变 + 用相位偏移的亮带叠加（不使用 clip）
      const g = ctx.createLinearGradient(fx, 0, fx + fw, 0);
      const cols = ['#FF5E7E', '#FFA552', '#FFE85C', '#00F5D4', '#38BDF8', '#C77DFF', '#FF5E7E', '#FFA552', '#00F5D4'];
      cols.forEach((c, i) => g.addColorStop(i / (cols.length - 1), c));
      ctx.fillStyle = '#000000';
      ctx.fillStyle = g;
      rr(ctx, fx, fy, wFill, fh, fh / 2); ctx.fill();
      // 流光高光扫过
      const phase = ((now / 1000) * 0.6) % 1;
      ctx.fillStyle = `rgba(255,255,255,${0.18 + 0.22 * (1 - Math.abs(phase - 0.5) * 2)})`;
      rr(ctx, fx + 4, fy + 2, wFill - 8, fh * 0.36, fh * 0.2); ctx.fill();
    } else {
      ctx.fillStyle = '#000000';
      const g = ctx.createLinearGradient(fx, 0, fx + fw, 0);
      g.addColorStop(0, '#FFD166'); g.addColorStop(0.55, '#FF9F5C'); g.addColorStop(1, '#FF5E7E');
      ctx.fillStyle = '#000000';
      ctx.fillStyle = g;
      rr(ctx, fx, fy, wFill, fh, fh / 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.38)';
      rr(ctx, fx + 4, fy + 2, Math.max(fillW - 8, fh), fh * 0.36, fh * 0.2); ctx.fill();
    }
    ctx.restore();
  }
  ctx.restore();

  // ── 3) 天空视觉中心：超大号 Q 弹分数 + 随连击升温的 COMBO 徽章
  // 真机 safeTop≈147：分数下移但有上限（不压主角），连击在 scoreY+42、横幅在 scoreY+94
  // 锚定在 Fever 能量槽底边（fy + fh）下方 88px：弹跳峰值字顶也不压槽
  const scoreY = Math.min(336, Math.max(242, fy + fh + 88));
  const popT = Math.max(0, Math.min(1, (now - UI.scorePopAt) / 280));
  const popScale = 1 + 0.24 * Math.pow(1 - popT, 2);   // 弹跳峰值字顶仍在 Fever 槽底边下方
  ctx.save();
  ctx.translate(cx, scoreY);
  ctx.scale(popScale, popScale);
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  ctx.font = '900 82px "PingFang SC","Hiragino Sans GB","Arial Rounded MT Bold",system-ui,sans-serif';
  ctx.lineJoin = 'round';
  ctx.fillStyle = 'rgba(92,43,41,0.55)';
  ctx.fillText(String(st.score ?? 0), 0, 10);
  ctx.strokeStyle = '#5C2B29';
  ctx.lineWidth = 20;
  ctx.strokeText(String(st.score ?? 0), 0, 0);
  ctx.lineWidth = 12;
  ctx.strokeText(String(st.score ?? 0), 0, 0);
  ctx.fillStyle = st.isFever ? '#E0FFFA' : '#FFFFFF';
  ctx.fillText(String(st.score ?? 0), 0, 0);
  ctx.restore();

  // 连击徽章（10 连击、20 连击逐级变色放大！）
  const combo = st.combo || 0;
  if (combo >= 1) {
    const cPopT = Math.max(0, Math.min(1, (now - UI.comboPopAt) / 240));
    const cScale = 1 + 0.20 * Math.pow(1 - cPopT, 2);
    const comboText = st.isFever
      ? `★ ${combo} COMBO · 得分×2 ★`
      : combo >= 20
      ? `⚡ ${combo} SUPER COMBO`
      : `${combo} COMBO`;
    ctx.save();
    ctx.translate(cx, scoreY + 38);
    ctx.scale(cScale, cScale);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '900 25px "PingFang SC","Hiragino Sans GB",system-ui,sans-serif';
    const cw = ctx.measureText(comboText).width + 44;
    ctx.fillStyle = 'rgba(92,43,41,0.40)';
    rr(ctx, -cw / 2, -17 + 3, cw, 34, 17); ctx.fill();
    ctx.fillStyle = st.isFever ? '#00F5D4' : combo >= 20 ? '#FF6B6B' : '#FFD166';
    rr(ctx, -cw / 2, -17, cw, 34, 17); ctx.fill();
    ctx.strokeStyle = '#FFF9E6'; ctx.lineWidth = 2.2;
    rr(ctx, -cw / 2, -17, cw, 34, 17); ctx.stroke();
    ctx.fillStyle = st.isFever ? '#053B38' : combo >= 20 ? '#FFFFFF' : '#7A3E00';
    ctx.fillText(comboText, 0, 1);
    ctx.restore();
  }

  // ── 3.6) Fever 2.0 狂欢横幅（连击徽章下方实时展示狂点连击数 + 倒计时）
  if (st.isFever) {
    const tapCount = st.feverTapCount || 0;
    const leftSec = Math.max(0, st.feverLeftSec || 0);
    const showCountdown = leftSec <= 2.0;
    const bannerText = showCountdown
      ? `⏳ 暴走倒计时 ${Math.ceil(leftSec)}s · 准备接拍`
      : `⚡ 自动暴走中 · 连击狂欢 +${tapCount} ⚡`;
    const tapPop = tapCount > 0 ? 1 + 0.05 * Math.sin(Math.min(1, tapCount / 12) * Math.PI) : 1;
    const bPulse = 1 + 0.028 * Math.sin(now * 0.02);
    const by = scoreY + 86;
    ctx.save();
    ctx.translate(cx, by);
    ctx.scale(bPulse * tapPop, bPulse * tapPop);
    ctx.font = '900 24px "PingFang SC","Hiragino Sans GB",system-ui,sans-serif';
    const bw = ctx.measureText(bannerText).width + 54;
    const bg = ctx.createLinearGradient(-bw / 2, 0, bw / 2, 0);
    bg.addColorStop(0, '#00F5D4'); bg.addColorStop(1, '#C77DFF');
    ctx.fillStyle = '#000000';
    ctx.fillStyle = bg;
    rr(ctx, -bw / 2, -20, bw, 40, 20); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.92)'; ctx.lineWidth = 2.5;
    rr(ctx, -bw / 2, -20, bw, 40, 20); ctx.stroke();
    ctx.fillStyle = '#08202a';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(bannerText, 0, 1);
    ctx.restore();
  }

  // ── 4) 花式跳绳高醒目实时操作预警条（仅非 Fever 时显示；上移至连击徽章下方 scoreY+104）
  const activeMode = st.ropeMode || UI.modePreview;
  if (!st.isFever && (activeMode === 'double' || activeMode === 'feint')) {
    const isDouble = activeMode === 'double';
    const bannerText = isDouble
      ? '⚡ 金绳双摇：起跳滞空再点 1 下 (+3)'
      : '✦ 紫绳鬼步：头顶慢拍，稳住再跳 (+5)';
    const bPulse = 1 + 0.03 * Math.sin(now * 0.02);
    const by = scoreY + 86;
    ctx.save();
    ctx.translate(cx, by);
    ctx.scale(bPulse, bPulse);
    ctx.font = '900 23px "PingFang SC","Hiragino Sans GB",system-ui,sans-serif';
    const bw = ctx.measureText(bannerText).width + 46;
    ctx.fillStyle = isDouble ? 'rgba(45, 28, 4, 0.84)' : 'rgba(42, 14, 68, 0.86)';
    rr(ctx, -bw / 2, -20, bw, 40, 20); ctx.fill();
    ctx.strokeStyle = isDouble ? '#FFD166' : '#D08BFF';
    ctx.lineWidth = 2.5;
    rr(ctx, -bw / 2, -20, bw, 40, 20); ctx.stroke();
    ctx.fillStyle = isDouble ? '#FFE082' : '#E9C6FF';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(bannerText, 0, 1);
    ctx.restore();
  }

  // ── 5) 判定弹性大飘字
  const popColor = {
    PERFECT: '#00F5D4',
    GREAT:   '#FFFFFF',
    CLOSE:   '#FFB703',
    DOUBLE:  '#FFD166',
    FEINT:   '#D896FF',
    SHIELD:  '#38BDF8',
    FEVER:   '#00F5D4',
  };
  // 判定大飘字：移到主角脚底靶心正下方（y ≈ 937），不再糊在腾空角色脸上；教学慢动作期间隐藏防重叠
  const popBaseY = GAME_CONFIG.anchors.groundY + 72;
  if (engine.tutorialSlowActive) { UI.popups.length = 0; }
  ctx.save();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  for (let i = UI.popups.length - 1; i >= 0 && !engine.tutorialSlowActive; i--) {
    const pp = UI.popups[i];
    const age = (now - pp.at) / 1000;
    if (age > 0.85) { UI.popups.splice(i, 1); continue; }
    const k = age / 0.85;
    const s1 = k < 0.15 ? 0.55 + (k / 0.15) * 0.92 : 1.47 - ((k - 0.15) / 0.85) * 0.45;
    ctx.save();
    ctx.globalAlpha = k < 0.68 ? 1 : Math.max(0, (1 - k) / 0.32);
    ctx.translate(cx, popBaseY - k * 32);
    ctx.scale(s1, s1);
    ctx.font = '900 35px "PingFang SC","Hiragino Sans GB",system-ui,sans-serif';
    ctx.strokeStyle = '#5C2B29'; ctx.lineWidth = 9;
    ctx.strokeText(pp.text, 0, 0);
    ctx.fillStyle = popColor[pp.tag] || '#FFFFFF';
    ctx.fillText(pp.text, 0, 0);
    ctx.restore();
  }
  ctx.restore();

}

// ───────────────────────── 结算战报（含“差几分超车”不甘心重开钩子） ─────────────────────────
function drawGameOver(now) {
  ctx.save();
  ctx.fillStyle = 'rgba(9,12,22,0.64)';
  ctx.fillRect(0, 0, W, H);
  ctx.restore();

  // 动态紧凑卡高（消灭中部大片留白）：未解锁横幅存在时 668，否则 564；
  // 顶边至少留 safeTop+24，避免真机 safeTop≈147 时卡片撞抖音顶部作者栏
  const hasUnlock = Boolean(UI.newlyUnlocked && UI.newlyUnlocked.length);
  const cardW = 610, cardH = hasUnlock ? 668 : 564, cx = (W - cardW) / 2, cy = Math.max(safeTop + 24, (H - cardH) / 2);
  ctx.save();
  // 卡片投影：底部错位半透明块（避免 shadowBlur）
  ctx.fillStyle = 'rgba(0,0,0,0.30)';
  rr(ctx, cx + 6, cy + 12, cardW - 12, cardH - 6, 36); ctx.fill();
  ctx.fillStyle = 'rgba(255,252,246,0.97)';
  rr(ctx, cx, cy, cardW, cardH, 36); ctx.fill();
  ctx.strokeStyle = 'rgba(255,140,90,0.5)'; ctx.lineWidth = 3;
  rr(ctx, cx, cy, cardW, cardH, 36); ctx.stroke();
  ctx.restore();

  const { score, maxCombo } = UI.lastRun || { score: 0, maxCombo: 0 };
  let y = cy + 66;
  ctx.save();
  ctx.textAlign = 'center';

  ctx.font = '900 38px "PingFang SC",system-ui,sans-serif';
  ctx.fillStyle = '#2b2b2b';
  ctx.fillText(UI.isNewRecord ? '★ 新 纪 录 战 报 ★' : '本 局 战 报', W / 2, y);
  y += 86;

  ctx.font = '900 88px "PingFang SC",system-ui,sans-serif';
  const sg = ctx.createLinearGradient(0, y - 68, 0, y + 12);
  sg.addColorStop(0, '#ff9a5c'); sg.addColorStop(1, '#ff4d2e');
  ctx.fillStyle = '#000000';
  ctx.fillStyle = sg;
  ctx.fillText(String(score), W / 2, y);
  y += 44;

  const pct = Math.min(99, Math.max(1, Math.round((1 - Math.exp(-score / 38)) * 100)));
  ctx.font = '700 22px "PingFang SC",system-ui,sans-serif';
  ctx.fillStyle = '#6b5a4d';
  ctx.fillText(`超越全球 ${pct}% 玩家 · 最高 ${maxCombo || 0} 连击 · 历史最佳 ${UI.best} 分`, W / 2, y);
  y += 40;

  // 不甘心重开钩子：离下一位全球对手只差几分！
  const nextRival = GLOBAL_GHOSTS.find((g) => g.score > score);
  if (nextRival) {
    ctx.font = '800 21px "PingFang SC",system-ui,sans-serif';
    ctx.fillStyle = '#D94B30';
    ctx.fillText(`再多跳 ${nextRival.score - score} 分就能踩头超越【${nextRival.name}】！`, W / 2, y);
  } else {
    ctx.font = '800 21px "PingFang SC",system-ui,sans-serif';
    ctx.fillStyle = '#009E8B';
    ctx.fillText('★ 已制霸全部全球幽灵对手！欢迎晒分 ★', W / 2, y);
  }
  y += 38;

  if (UI.newlyUnlocked && UI.newlyUnlocked.length) {
    const ch = CHARACTER_ROSTER.find((c) => c.id === UI.newlyUnlocked[0]);
    const pop = 0.88 + 0.12 * Math.min(1, (now - (UI.unlockAt || 0)) / 420);
    const bw = 468, bh = 68, bx = (W - bw) / 2, by = y - 8;
    ctx.save();
    ctx.translate(W / 2, by + bh / 2); ctx.scale(pop, pop); ctx.translate(-W / 2, -(by + bh / 2));
    ctx.fillStyle = 'rgba(255,214,102,0.96)';
    rr(ctx, bx, by, bw, bh, 34); ctx.fill();
    ctx.fillStyle = '#5a3a06';
    ctx.font = '900 23px "PingFang SC",system-ui,sans-serif';
    drawCenteredText(ctx, `★ 解锁新潮玩：${ch?.name || UI.newlyUnlocked[0]}！`, W / 2, by + bh / 2);
    ctx.restore();
  }

  const drawBtn = (bx, by, bw, bh, label, primary, pressId) => {
    ctx.save();
    const prBtn = pressId ? pressScale(pressId) : 1;
    if (prBtn !== 1) {
      ctx.translate(bx + bw / 2, by + bh / 2);
      ctx.scale(prBtn, prBtn);
      ctx.translate(-(bx + bw / 2), -(by + bh / 2));
    }
    if (primary) {
      ctx.fillStyle = '#D94B30';
      rr(ctx, bx, by + 6, bw, bh, 30); ctx.fill();
    }
    const g = ctx.createLinearGradient(0, by, 0, by + bh);
    if (primary) { g.addColorStop(0, '#ffb07a'); g.addColorStop(1, '#ff6d4a'); }
    else { g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#f2e6da'); }
    ctx.fillStyle = '#000000';
    ctx.fillStyle = g;
    rr(ctx, bx, by, bw, bh, 30); ctx.fill();
    ctx.strokeStyle = primary ? '#FFF6E6' : 'rgba(180,150,130,0.6)';
    ctx.lineWidth = primary ? 3 : 2;
    rr(ctx, bx, by, bw, bh, 30); ctx.stroke();
    ctx.fillStyle = primary ? '#ffffff' : '#5a4636';
    ctx.font = '900 28px "PingFang SC",system-ui,sans-serif';
    drawCenteredText(ctx, label, bx + bw / 2, by + bh / 2);
    ctx.restore();
  };

  // 底部按钮区：第一行通栏主按钮（522 宽），第二行双按钮（248 宽 ×2，中缝 26），上下行距 30
  const btnY = cy + cardH - 224;
  drawBtn(cx + 44, btnY, 522, 84, '立 刻 再 战', true, 'restart');
  const row2Y = btnY + 114;
  drawBtn(cx + 44, row2Y, 248, 82, '换 人 / 换 绳', false, 'switchChar');

  // 第二行右：晒 高 分 战 报（抖音潮酷深色底 + 青→粉渐变描边；纯荣誉展示，不绑定任何奖励）
  const sx = cx + 318, sw = 248, sh = 82;
  ctx.save();
  const prShare = pressScale('sharePoster');
  if (prShare !== 1) {
    ctx.translate(sx + sw / 2, row2Y + sh / 2);
    ctx.scale(prShare, prShare);
    ctx.translate(-(sx + sw / 2), -(row2Y + sh / 2));
  }
  ctx.fillStyle = '#181A2A';
  rr(ctx, sx, row2Y, sw, sh, 30); ctx.fill();
  const sg2 = ctx.createLinearGradient(sx, 0, sx + sw, 0);
  sg2.addColorStop(0, '#00F5D4'); sg2.addColorStop(1, '#FF4D6D');
  ctx.fillStyle = '#000000';
  ctx.fillStyle = sg2;
  ctx.lineWidth = 3.5;
  rr(ctx, sx + 2, row2Y + 2, sw - 4, sh - 4, 28); ctx.stroke();
  ctx.fillStyle = '#FFFDF5';
  ctx.font = '900 27px "PingFang SC",system-ui,sans-serif';
  drawCenteredText(ctx, '晒 高 分 战 报', sx + sw / 2, row2Y + sh / 2);
  // 右上角呼吸小角标“炫耀!”（仅破纪录或 >=35 分）
  if (UI.isNewRecord || score >= 35) {
    const breathe = 1 + 0.08 * Math.sin(now * 0.008);
    ctx.save();
    ctx.translate(sx + sw - 26, row2Y + 2);
    ctx.scale(breathe, breathe);
    ctx.rotate(0.16);
    ctx.fillStyle = '#FF4D6D';
    rr(ctx, -34, -16, 68, 32, 16); ctx.fill();
    ctx.strokeStyle = '#FFF3C4'; ctx.lineWidth = 2;
    rr(ctx, -34, -16, 68, 32, 16); ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 19px "PingFang SC",system-ui,sans-serif';
    drawCenteredText(ctx, '炫耀!', 0, 0);
    ctx.restore();
  }
  ctx.restore();

  // 拇指友好热区（大幅外扩且互不重叠）：主按钮左右各外扩、底部包住 3D 厚度层
  UI.hit.restart = { x: cx + 6, y: btnY - 32, w: 598, h: 135 };
  // 「换人/换绳」向左外扩、向右延伸至两按钮中缝、底部外扩
  UI.hit.switchChar = { x: cx + 6, y: row2Y - 13, w: 298, h: 132 };
  // 「晒高分战报」自中缝 x=376 起、向右外扩、底部包住 3D 厚度层
  UI.hit.sharePoster = { x: 376, y: row2Y - 13, w: 302, h: 132 };
  // 右上角「炫耀!」呼吸角标专属热区
  UI.hit.shareBadge = (UI.isNewRecord || score >= 35) ? { x: cx + 318 + 248 - 74, y: row2Y - 30, w: 118, h: 52 } : null;
  ctx.restore();
}

// ───────────────────────── 高分战报海报（纯 Canvas 全屏 9:16，合规荣誉展示） ─────────────────────────
function posterRankInfo(score, skinKey) {
  const SKIN_RANK = {
    scallion: '葱省幻影绳王',
    ramen: '拉面甩绳宗师',
    laser: '赛博光剑绳王',
    cable: '闪充神速快脚',
    classic: '幻影双摇绳王',
  };
  const skinName = SKIN_RANK[skinKey] || SKIN_RANK.classic;
  if (score >= 100) return { name: '全球传说·' + skinName, color: '#FFD166', bg: 'rgba(90,58,6,0.78)' };
  if (score >= 50)  return { name: skinName, color: '#C77DFF', bg: 'rgba(46,20,80,0.78)' };
  if (score >= 20)  return { name: '卡点节奏达人', color: '#00F5D4', bg: 'rgba(0,60,55,0.78)' };
  return { name: '街头跳绳萌新', color: '#FFE4B5', bg: 'rgba(70,40,20,0.78)' };
}

function enterPoster() {
  const { score } = UI.lastRun || { score: 0 };
  UI.scene = 'poster';
  UI.posterAt = performance.now();
  UI.posterToastShown = true;
  UI.hit.left = null; UI.hit.right = null; UI.hit.skin = null;
  UI.hit.restart = null; UI.hit.switchChar = null; UI.hit.play = null; UI.hit.shareBadge = null;
  UI.hit.posterBack = { x: 0, y: 0, w: W, h: H };
  UI.hit.posterShare = null;
  // 小站环境：提示可截屏发抖音/评论区（合规荣誉展示）
  try { runtime && runtime.showToast && runtime.showToast({ title: '截屏即可发抖音或评论区晒战绩！', icon: 'none', duration: 2500 }); } catch (_) {}
  // 主工程 H5：记录即将触发渲染，真机外环境提供分享/保存按钮
  if (typeof window !== 'undefined' && window.__rrPosterHint === undefined) window.__rrPosterHint = true;
  // Feed 态：海报底部额外提供“去详情页评论区晒分”胶囊（唯一使用 dy.createInteractiveButton 的场景，离开立即销毁）
  // 视觉矩形保持精致尺寸（与上方 y=998..1058 话题条留 20px 间距）；画布兜底热区单独外扩
  const isFeed = isFeedPreview;
  const capRect = isFeed
    ? { x: W / 2 - 220, y: 1078, w: 440, h: 88 }
    : null;
  if (runtime && runtime.syncShareButton) {
    try {
      runtime.syncShareButton(capRect, {
        text: '去详情页评论区晒分',
        fontSize: 26, textColor: '#08202a', backgroundColor: '#00F5D4', borderColor: '#FFFFFF',
      });
    } catch (_) {}
  }
  UI.hit.feedShareCta = isFeed ? { x: W / 2 - 245, y: 1058, w: 490, h: 128 } : null;
  if (score >= 0) { /* 纯荣誉展示，无奖励绑定 */ }
}

function exitPoster() {
  UI.scene = 'gameover';
  UI.hit.posterBack = null;
  UI.hit.posterShare = null;
  UI.hit.feedShareCta = null;
  UI.h5Sharing = false;
  try { runtime && runtime.syncShareButton && runtime.syncShareButton(null); } catch (_) {}
}

function drawPoster(now) {
  const { score, maxCombo } = UI.lastRun || { score: 0, maxCombo: 0 };
  const hot = UI.isNewRecord || score >= 35;
  const stage = (hot && engine.assets.images.bgStageFever) ? engine.assets.images.bgStageFever : engine.assets.images.bgStage;
  const cx = W / 2;

  // 背景舞台
  if (stage) ctx.drawImage(stage, 0, 0, W, H);
  else { ctx.fillStyle = '#ffb98a'; ctx.fillRect(0, 0, W, H); }

  // 顶部/底部柔和暗角（径向/线性渐变，先重置纯色再赋渐变）
  ctx.save();
  ctx.fillStyle = '#000000';
  const topGrad = ctx.createLinearGradient(0, 0, 0, 360);
  topGrad.addColorStop(0, 'rgba(8,10,22,0.72)'); topGrad.addColorStop(1, 'rgba(8,10,22,0)');
  ctx.fillStyle = topGrad; ctx.fillRect(0, 0, W, 360);
  ctx.fillStyle = '#000000';
  const botGrad = ctx.createLinearGradient(0, H - 460, 0, H);
  botGrad.addColorStop(0, 'rgba(8,10,22,0)'); botGrad.addColorStop(1, 'rgba(8,10,22,0.86)');
  ctx.fillStyle = botGrad; ctx.fillRect(0, H - 460, W, 460);
  ctx.restore();

  // 真机 safeTop 适配（兼容 safeTop=0..165 零遮挡）：顶部基准 top0，上半部紧凑排版
  const top0 = Math.max(56, safeTop + 14);
  // 立体标题（78px，基线 titleY）
  const titleY = top0 + 62;
  ctx.save();
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.font = '900 78px "PingFang SC","Hiragino Sans GB","Yuanti SC",system-ui,sans-serif';
  ctx.fillStyle = '#2A1418';
  for (let i = 10; i >= 4; i--) ctx.fillText('节奏跳绳王', cx, titleY + i);
  ctx.strokeStyle = '#2A1418'; ctx.lineWidth = 20;
  ctx.strokeText('节奏跳绳王', cx, titleY);
  ctx.lineWidth = 12;
  ctx.strokeText('节奏跳绳王', cx, titleY);
  const tg = ctx.createLinearGradient(0, titleY - 68, 0, titleY + 10);
  tg.addColorStop(0, '#FFFDF4'); tg.addColorStop(0.55, '#FFF0B8'); tg.addColorStop(1, '#FFD166');
  ctx.fillStyle = '#000000';
  ctx.fillStyle = tg;
  ctx.fillText('节奏跳绳王', cx, titleY);
  ctx.restore();

  // 荣誉段位印章（高 48，圆角 24，顶边 rankY；宽度按完整带星文本测）
  const rank = posterRankInfo(score, (engine.getSnapshot ? engine.getSnapshot().skinKey : null));
  const rankY = titleY + 18;
  ctx.save();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '900 26px "PingFang SC",system-ui,sans-serif';
  const rankLabel = '★ ' + rank.name + ' ★';
  const rw = ctx.measureText(rankLabel).width + 56;
  ctx.fillStyle = rank.bg;
  rr(ctx, cx - rw / 2, rankY, rw, 48, 24); ctx.fill();
  ctx.strokeStyle = rank.color; ctx.lineWidth = 3;
  rr(ctx, cx - rw / 2, rankY, rw, 48, 24); ctx.stroke();
  ctx.fillStyle = rank.color;
  drawCenteredText(ctx, rankLabel, cx, rankY + 24);
  ctx.restore();

  // 核心战绩：超大流金分数（136px，基线 scoreBase）
  const scoreBase = rankY + 48 + 110;
  ctx.save();
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  ctx.font = '900 136px "PingFang SC","Hiragino Sans GB",system-ui,sans-serif';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#2A1418'; ctx.lineWidth = 22;
  ctx.strokeText(String(score), cx, scoreBase);
  const fg = ctx.createLinearGradient(0, scoreBase - 118, 0, scoreBase + 10);
  fg.addColorStop(0, '#FFFDF4'); fg.addColorStop(0.45, '#FFE27A'); fg.addColorStop(1, '#FF9F1C');
  ctx.fillStyle = '#000000';
  ctx.fillStyle = fg;
  ctx.fillText(String(score), cx, scoreBase);
  ctx.font = '900 30px "PingFang SC",system-ui,sans-serif';
  ctx.fillStyle = '#FFE4B5';
  ctx.fillText('分', cx + ctx.measureText(String(score)).width * 0.5 + 30, scoreBase);
  ctx.restore();

  // 新纪录标签（184x38 胶囊，中心 scoreBase + 34）
  if (UI.isNewRecord) {
    ctx.save();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const pulse = 1 + 0.05 * Math.sin(now * 0.008);
    ctx.translate(cx, scoreBase + 34);
    ctx.scale(pulse, pulse);
    ctx.fillStyle = '#FF4D6D';
    rr(ctx, -92, -19, 184, 38, 19); ctx.fill();
    ctx.strokeStyle = '#FFF3C4'; ctx.lineWidth = 2.5;
    rr(ctx, -92, -19, 184, 38, 19); ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 22px "PingFang SC",system-ui,sans-serif';
    drawCenteredText(ctx, '★ 新纪录 ★', 0, 0);
    ctx.restore();
  }

  // 单行统计（22px，基线 statsY；合并原两行省出 36px）
  const pct = Math.min(99, Math.max(1, Math.round((1 - Math.exp(-score / 38)) * 100)));
  const statsY = scoreBase + (UI.isNewRecord ? 78 : 40);
  ctx.save();
  ctx.textAlign = 'center';
  ctx.font = '800 22px "PingFang SC",system-ui,sans-serif';
  ctx.fillStyle = '#EAFBFF';
  ctx.fillText(`超越全球 ${pct}% 玩家 · 最高 ${maxCombo || 0} 连击 · 最佳 ${UI.best} 分`, cx, statsY);
  ctx.restore();

  // 最近一位已超越的全球对手胶囊（高 44，中心 ty = statsY + 38；safeTop=147 时底边仅到 y≈539）
  let beaten = null;
  for (const g of GLOBAL_GHOSTS) { if (score >= g.score) beaten = g; }
  if (beaten) {
    ctx.save();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '900 24px "PingFang SC",system-ui,sans-serif';
    const txt = `已踩头超越【${beaten.name}】`;
    const tw = ctx.measureText(txt).width + 60;
    const ty = statsY + 38;
    ctx.fillStyle = 'rgba(10,16,32,0.72)';
    rr(ctx, cx - tw / 2, ty - 22, tw, 44, 22); ctx.fill();
    ctx.strokeStyle = '#00F5D4'; ctx.lineWidth = 2.5;
    rr(ctx, cx - tw / 2, ty - 22, tw, 44, 22); ctx.stroke();
    ctx.fillStyle = '#B8FFF4';
    drawCenteredText(ctx, txt, cx, ty);
    ctx.restore();
  }

  // C 位潮玩角色（1.18x）+ 脚下圆盘胶囊
  const A = GAME_CONFIG.anchors;
  const ch = CHARACTER_ROSTER[UI.charIdx % CHARACTER_ROSTER.length];
  const st = engine.getSnapshot ? engine.getSnapshot() : {};
  const heroId = st.heroId || ch.id;
  const heroCh = CHARACTER_ROSTER.find((c) => c.id === heroId) || ch;
  const sp = engine.assets.sprites;
  const s = sp[`${heroId}_idle`];
  const scale = A.heroScale * 1.04;   // 角色立绘顶边约 y=662，与上方「已踩头超越」胶囊留 120px+ 净空
  const heroY = 948;
  engine.drawSoftShadow(ctx, A.heroX, heroY - 2, 74, 19, 0.95, 0.30);
  if (s && s.img) {
    const fw = 384, fh = 384;
    const frameIdx = Math.floor(now / 1000 * (s.fps || 12)) % (s.frames || 8);
    ctx.drawImage(s.img, frameIdx * fw, 0, fw, fh, A.heroX - fw * scale * 0.5, heroY - fh * scale * 0.984, fw * scale, fh * scale);
  }

  // 脚下圆盘胶囊：出战潮玩 | 跳绳
  const skinCfg = ROPE_SKINS[st.skinKey || 'classic'] || ROPE_SKINS.classic;
  const capText = `出战潮玩：${heroCh.name}  |  跳绳：${skinCfg.name}`;
  ctx.save();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '800 23px "PingFang SC",system-ui,sans-serif';
  const cw2 = ctx.measureText(capText).width + 56;
  const capY = 964;   // 名牌高 46，底边 987（与下方话题条留 19px）
  ctx.fillStyle = 'rgba(12,18,34,0.82)';
  rr(ctx, cx - cw2 / 2, capY - 23, cw2, 46, 23); ctx.fill();
  ctx.strokeStyle = 'rgba(0,245,212,0.85)'; ctx.lineWidth = 2.5;
  rr(ctx, cx - cw2 / 2, capY - 23, cw2, 46, 23); ctx.stroke();
  ctx.fillStyle = '#FFFDF5';
  drawCenteredText(ctx, capText, cx, capY);
  ctx.restore();

  // 底部站内话题挑战条（严禁外部二维码/网址）
  const topicText = '抖音搜 #节奏跳绳王 · 敢来破我的纪录吗？';
  ctx.save();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '900 26px "PingFang SC",system-ui,sans-serif';
  const tw2 = ctx.measureText(topicText).width + 72;
  const ty2 = 1034;   // 话题条高 56（1006..1062）：上距名牌 19px、下距 y=1078 按钮 16px
  const hg = ctx.createLinearGradient(cx - tw2 / 2, 0, cx + tw2 / 2, 0);
  hg.addColorStop(0, '#00F5D4'); hg.addColorStop(0.5, '#38BDF8'); hg.addColorStop(1, '#C77DFF');
  ctx.fillStyle = '#000000';
  ctx.fillStyle = hg;
  rr(ctx, cx - tw2 / 2, ty2 - 28, tw2, 56, 28); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.92)'; ctx.lineWidth = 2.5;
  rr(ctx, cx - tw2 / 2, ty2 - 28, tw2, 56, 28); ctx.stroke();
  ctx.fillStyle = '#08202a';
  drawCenteredText(ctx, topicText, cx, ty2);
  ctx.restore();

  // 底部轻量提示
  ctx.save();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const tw3 = 1 + 0.04 * Math.sin(now * 0.005);
  ctx.globalAlpha = 0.85;
  ctx.font = '700 22px "PingFang SC",system-ui,sans-serif';
  ctx.fillStyle = '#D8E8FF';
  // 轻触提示下移 34px（y=1248）为分享 toast（y=1176）让位，避免重叠
  drawCenteredText(ctx, '轻触屏幕返回战报', cx, 1248);
  ctx.restore();

  // 主工程 H5：海报底部“分享 / 保存高清战报图”（小站构建 runtime 存在，不显示）
  if (!runtime) {
    // 视觉矩形保持精致尺寸（与上方话题条留 20px 间距）；点击热区单独外扩
    const sb = { x: cx - 230, y: 1078, w: 460, h: 88 };
    ctx.save();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '900 28px "PingFang SC",system-ui,sans-serif';
    ctx.fillStyle = '#181A2A';
    rr(ctx, sb.x, sb.y, sb.w, sb.h, 45); ctx.fill();
    const hg2 = ctx.createLinearGradient(sb.x, 0, sb.x + sb.w, 0);
    hg2.addColorStop(0, '#00F5D4'); hg2.addColorStop(1, '#FF4D6D');
    ctx.fillStyle = '#000000';
    ctx.fillStyle = hg2;
    ctx.lineWidth = 3.5;
    rr(ctx, sb.x + 2, sb.y + 2, sb.w - 4, sb.h - 4, 43); ctx.stroke();
    ctx.fillStyle = '#FFFDF5';
    drawCenteredText(ctx, '分享 / 保存高清战报图', cx, sb.y + sb.h / 2);
    ctx.restore();
    UI.hit.posterShare = { x: cx - 260, y: 1058, w: 520, h: 128 };
    if (UI.posterToast) {
      const age = (now - UI.posterToast.at) / 1000;
      if (age < 2.6) {
        ctx.save();
        ctx.globalAlpha = age < 2.0 ? 1 : Math.max(0, (2.6 - age) / 0.6);
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.font = '800 22px "PingFang SC",system-ui,sans-serif';
        const tw4 = ctx.measureText(UI.posterToast.text).width + 56;
        // toast 放在按钮下方空白处（y=1176），不遮挡上方话题条
        ctx.fillStyle = 'rgba(10,16,32,0.86)';
        rr(ctx, cx - tw4 / 2, 1168, tw4, 38, 19); ctx.fill();
        ctx.fillStyle = '#B8FFF4';
        drawCenteredText(ctx, UI.posterToast.text, cx, 1187);
        ctx.restore();
      }
    }
  } else {
    UI.hit.posterShare = null;
  }

  // Feed 态：海报底部“去详情页评论区晒分”按钮区域（Canvas 绘制 + 原生交互按钮覆盖）
  // 绘制用精致视觉矩形（440x88），命中用外扩热区 UI.hit.feedShareCta（490x128 兜底）
  if (isFeedPreview && UI.hit.feedShareCta) {
    const vr = { x: W / 2 - 220, y: 1078, w: 440, h: 88 };
    ctx.save();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '900 26px "PingFang SC",system-ui,sans-serif';
    ctx.fillStyle = '#00F5D4';
    rr(ctx, vr.x, vr.y, vr.w, vr.h, vr.h / 2); ctx.fill();
    ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 3;
    rr(ctx, vr.x, vr.y, vr.w, vr.h, vr.h / 2); ctx.stroke();
    ctx.fillStyle = '#08202a';
    drawCenteredText(ctx, '去详情页评论区晒分', cx, vr.y + vr.h / 2);
    ctx.restore();
  }
}

// ───────────────────────── 唯一主渲染与物理循环 ─────────────────────────
function frame(now) {
  ctx.clearRect(0, 0, W, H);

  if (UI.scene === 'showcase') {
    drawShowcase(now);
  } else if (UI.scene === 'poster') {
    drawPoster(now);
  } else if (UI.scene === 'gameover') {
    // 结算态：只渲染场景 + 结算卡，不再画局内 HUD（避免白卡顶边露出半截局内大分数/小喇叭叠影）
    engine.step(now);
    engine.render();
    drawGameOver(now);
  } else {
    engine.step(now);
    engine.render();
    drawHUD(now);
  }
  requestAnimationFrame(frame);
}

// ───────────────────────── 交互 ─────────────────────────
function startNewRun() {
  try { runtime && runtime.syncShareButton && runtime.syncShareButton(null); } catch (_) {}
  const ch = currentChar();
  if (!isFeedPreview && !isUnlocked(ch.id)) {
    // 停在未解锁角色上点「满 X 分解锁」：左右轻晃 + 明确提示，不再静默无反应（避免误以为按钮失灵）
    UI.shakeAt = performance.now();
    store.vibrateShort();
    try { runtime && runtime.showToast && runtime.showToast({ title: '单局满 ' + ch.unlockScore + ' 分即可解锁，先切左右已解锁潮玩开跳吧！', icon: 'none', duration: 2200 }); } catch (_) {}
    return;
  }
  const playable = isUnlocked(ch.id) && hasCharSprite(ch.id);
  const targetId = playable ? ch.id : (hasCharSprite('girl') ? 'girl' : ch.id);
  engine.setHero(targetId);
  engine.setSkin(currentSkinKey());

  audio.unlock();
  audio.stopBgm();          // 先复位（上一局可能停在 fever 模式），再起 groove 主循环
  audio.startBgm();

  UI.scene = 'playing';
  UI.toast = null;
  UI.newlyUnlocked = [];
  UI.isNewRecord = false;
  UI.unlockAt = 0;
  UI.popups = [];
  UI.nextGhostIdx = 0;
  UI.prevGhostScore = 0;
  UI.scorePopAt = 0;
  UI.comboPopAt = 0;
  UI.modePreview = 'normal';

  store.setSelectedChar(targetId);
  engine.start({ externalLoop: true });
}

function nextChar(dir) {
  UI.charIdx = (UI.charIdx + dir + CHARACTER_ROSTER.length) % CHARACTER_ROSTER.length;
  UI.charSwitchAt = performance.now();
  UI.charSwitchDir = dir;
  const ch = currentChar();
  if (isUnlocked(ch.id) && hasCharSprite(ch.id)) engine.setHero(ch.id);
  audio.unlock();
  // 音效/震动丢到下一宏任务：不阻塞当前触摸帧（切人丝滑不卡顿）
  setTimeout(() => {
    audio.playTone(659.25, audio.ctx ? audio.ctx.currentTime : 0, 0.06, 'triangle', 0.14);
    store.vibrateShort();
  }, 0);
}

function cycleSkin() {
  UI.skinIdx = (UI.skinIdx + 1) % SKIN_KEYS.length;
  const sKey = currentSkinKey();
  engine.setSkin(sKey);
  store.setRopeSkin(sKey);
  audio.unlock();
  setTimeout(() => {
    audio.playTone(783.99, audio.ctx ? audio.ctx.currentTime : 0, 0.07, 'triangle', 0.15);
    store.vibrateShort();
  }, 0);
}

function toLogical(ev) {
  const r = canvas.getBoundingClientRect();
  // TouchEvent：本次新按下的触点优先取 changedTouches[0]（多指/握持时 touches[0] 可能是手掌常驻触点），
  // 并兼容 clientX/screenX/pageX/x 四种坐标字段
  const t = (ev.changedTouches && ev.changedTouches[0]) || (ev.touches && ev.touches[0]) || ev;
  const cx = t.clientX ?? t.screenX ?? t.pageX ?? t.x ?? 0;
  const cy = t.clientY ?? t.screenY ?? t.pageY ?? t.y ?? 0;
  const rw = r && r.width > 0 ? r.width : (window.innerWidth || 390);
  const rh = r && r.height > 0 ? r.height : (window.innerHeight || 844);
  return { x: ((cx - (r ? r.left : 0)) / rw) * W, y: ((cy - (r ? r.top : 0)) / rh) * H };
}

function hitTest(p) {
  return (r) => r && p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
}

let lastTapAt = 0;
// 按按钮 ID 独立冷却（互不锁死）：切人/换绳 55ms 极速连按；开跳/再战/换人/分享/音量 各自 160ms
const MENU_COOLDOWN = { left: 55, right: 55, skin: 55, play: 160, restart: 160, switchChar: 160, sharePoster: 160, audio: 160 };
let menuCooldownMap = {};
// 菜单场景 onTouchEnd 抬手兜底状态：记录每次按下的起点/时间/该按下是否已触发按钮
let downPt = null, downTime = 0, downHandled = false;
/** 统一入口：接收 750x1334 逻辑坐标（dy.onTouchStart 与本地浏览器事件都走这里） */
function handleTapPoint(p) {
  if (!p || !isFinite(p.x) || !isFinite(p.y)) return;
  const now = performance.now();
  downPt = { x: p.x, y: p.y };
  downTime = now;
  downHandled = false;
  UI._upFallbackDone = false;
  const hit = hitTest(p);

  // 菜单防连跳只在「真实命中某个按钮」时才启动冷却：擦边点空背景不会吞掉紧接着的第二次有效点击
  const guardMenuTap = (id) => {
    const cool = MENU_COOLDOWN[id] ?? 160;
    if (now - (menuCooldownMap[id] || -1e9) < cool) return false;
    menuCooldownMap[id] = now;
    lastTapAt = now;
    downHandled = true;             // 本次按下已触发按钮 → onTouchEnd 不再补判
    UI.pressed = { id, at: now };   // 110ms 按压微缩反馈
    return true;
  };

  if (UI.scene === 'showcase') {
    // 用户在选人橱窗的首次真实触摸：允许音频发声（Feed 预览态未点击前保持静音）
    audio.unlock();
    if (hit(UI.hit.left)) { if (guardMenuTap('left')) nextChar(-1); return; }
    if (hit(UI.hit.right)) { if (guardMenuTap('right')) nextChar(1); return; }
    if (hit(UI.hit.skin)) { if (guardMenuTap('skin')) cycleSkin(); return; }
    if (isFeedPreview || hit(UI.hit.play)) {
      if (guardMenuTap('play')) startNewRun();
    }
    return;
  }

  if (UI.scene === 'gameover') {
    // 先判「晒高分战报」：其右上角「炫耀!」呼吸角标是独立扩展热区（贴合气泡外沿）
    if (hit(UI.hit.sharePoster) || hit(UI.hit.shareBadge)) { if (guardMenuTap('sharePoster')) enterPoster(); return; }
    if (hit(UI.hit.restart)) { if (guardMenuTap('restart')) startNewRun(); return; }
    if (hit(UI.hit.switchChar)) {
      if (!guardMenuTap('switchChar')) return;
      // Feed 态结算里没有选人页可退：请求宿主进入详情页再切回选人橱窗
      if (isFeedPreview) {
        try { runtime && runtime.enterDetail && runtime.enterDetail(); } catch (_) {}
      }
      UI.scene = 'showcase';
      return;
    }
    return;
  }

  if (UI.scene === 'poster') {
    // 入场 220ms 内不允许点击退出：防止双击抖动立刻闪退海报
    if (now - (UI.posterAt || 0) < 220) return;
    // 海报页：点击任意处返回战报
    // Feed 态 CTA 胶囊由原生按钮接管；若手指从圆角穿透落到画布上，直接进详情页（不再空 return）
    if (isFeedPreview && UI.hit.feedShareCta && hit(UI.hit.feedShareCta)) {
      try { runtime && runtime.enterDetail && runtime.enterDetail(); } catch (_) {}
      return;
    }
    // H5 网页版：点“分享 / 保存高清战报图”按钮 → 系统分享或下载 PNG（不退出海报）
    if (!runtime && UI.hit.posterShare && hit(UI.hit.posterShare)) { h5SharePoster(); return; }
    exitPoster();
    return;
  }

  // 局内左上角音量开关（菜单类，走 130ms 冷却）
  if (hit(UI.hit.audioToggle)) {
    if (!guardMenuTap('audio')) return;
    audio.setMuted(!audio.muted);
    return;
  }

  // 局内跳绳点击：保持 25ms 极速响应（双拇指交替狂点 / 高速金绳二连点）
  if (now - lastTapAt < 25) return;
  lastTapAt = now;

  audio.unlock();
  engine.onTap(p.x, p.y);
}


/** 菜单场景抬手兜底（iOS 指腹从按钮外斜按进框内）：!downHandled 且轻点、位移 <=55 时补判一次按钮命中 */
function handlePointerUp(upPt) {
  if (!upPt || !isFinite(upPt.x) || !isFinite(upPt.y)) return;
  if (downHandled) return;
  const onAudio = UI.hit.audioToggle && hitTest(upPt)(UI.hit.audioToggle);
  if (UI.scene === 'playing' && !onAudio) return;
  if (!downPt || performance.now() - downTime > 280) return;
  if (Math.hypot(upPt.x - downPt.x, upPt.y - downPt.y) > 55) return;
  if (UI._upFallbackDone) return;        // 本轮抬手兜底只做一次（重复 onTouchEnd 不二次触发）
  UI._upFallbackDone = true;
  const prevHandled = downHandled;
  downHandled = false;                    // 允许本次补判走正常按钮命中路径
  handleTapPoint(upPt);
  if (downHandled) return;                // 抬手点已命中按钮 → 立即结束，不再试中点
  handleTapPoint({ x: (downPt.x + upPt.x) / 2, y: (downPt.y + upPt.y) / 2 });
  if (!downHandled) downHandled = prevHandled;
}
/** H5 环境（!runtime）：调用系统分享 / 保存战报图（仅主工程浏览器预览使用；小站构建不包含此按钮） */
async function h5SharePoster() {
  if (UI.h5Sharing) return;
  UI.h5Sharing = true;
  const { score } = UI.lastRun || { score: 0 };
  const text = `我在 #节奏跳绳王 跳出了 ${score} 分，敢来破我纪录吗？`;
  const title = '节奏跳绳王战报';
  const fileName = `rhythm-rope-poster-${score}分.png`;
  try {
    const blob = await new Promise((resolve) => {
      if (canvas.toBlob) canvas.toBlob((b) => resolve(b), 'image/png');
      else resolve(null);
    });
    if (!blob) throw new Error('toBlob failed');
    const file = (typeof File !== 'undefined') ? new File([blob], fileName, { type: 'image/png' }) : null;
    let shared = false;
    if (file && typeof navigator !== 'undefined' && navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title, text });
        shared = true;
      } catch (err) {
        if (err && (err.name === 'AbortError' || err.name === 'NotAllowedError')) shared = true;
      }
    }
    if (!shared) {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => { try { URL.revokeObjectURL(url); } catch (_) {} }, 4000);
    }
    UI.posterToast = { text: shared ? '战报已分享' : '战报图已保存为高清 PNG', at: performance.now() };
  } catch (_) {
    UI.posterToast = { text: '分享失败，请长按海报手动保存', at: performance.now() };
  } finally {
    UI.h5Sharing = false;
  }
}

// 输入源统一：小站内由 createDyRuntime 的 dy.onTouchStart 调用 onPointerDown(p)；
// H5 网页版（!runtime）：画布上直接绑定鼠标 / 触屏事件 → handleTapPoint(toLogical(ev))。
if (!runtime) {
  let h5LastEvtAt = 0, h5LastX = 0, h5LastY = 0;
  const h5Dedup = (ev) => {
    const p = toLogical(ev);
    if (!p || !isFinite(p.x) || !isFinite(p.y)) return null;
    const now = performance.now();
    if (now - h5LastEvtAt < 45 && Math.hypot(p.x - h5LastX, p.y - h5LastY) < 24) return null;
    h5LastEvtAt = now; h5LastX = p.x; h5LastY = p.y;
    return p;
  };
  if (typeof window !== 'undefined' && typeof window.PointerEvent === 'function') {
    canvas.addEventListener('pointerdown', (ev) => { ev.preventDefault(); const p = h5Dedup(ev); if (p) handleTapPoint(p); }, { passive: false });
    canvas.addEventListener('pointerup', (ev) => { const p = toLogical(ev); if (p) handlePointerUp(p); }, { passive: false });
    canvas.addEventListener('touchstart', (ev) => { ev.preventDefault(); }, { passive: false });
  } else {
    canvas.addEventListener('touchstart', (ev) => { ev.preventDefault(); const p = h5Dedup(ev); if (p) handleTapPoint(p); }, { passive: false });
    canvas.addEventListener('touchend', (ev) => { const p = toLogical(ev); if (p) handlePointerUp(p); }, { passive: true });
    canvas.addEventListener('mousedown', (ev) => { ev.preventDefault(); const p = h5Dedup(ev); if (p) handleTapPoint(p); }, { passive: false });
    canvas.addEventListener('mouseup', (ev) => { const p = toLogical(ev); if (p) handlePointerUp(p); }, { passive: true });
  }
}

// 键盘 Space/ArrowUp 仅保留供本地浏览器调试。
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' || e.code === 'ArrowUp') {
    e.preventDefault();
    if (UI.scene === 'showcase') startNewRun();
    else if (UI.scene === 'playing') { audio.unlock(); engine.onTap(W / 2, H * 0.55); }
    else if (UI.scene === 'gameover') startNewRun();
  }
});

(async function boot() {
  // 并行加载：云存档 + 资源图集同时进行，缩短首帧
  store.init().then(() => {
    UI.best = store.bestScore;
    UI.charIdx = Math.max(0, CHARACTER_ROSTER.findIndex((c) => c.id === store.selectedCharId));
    const sIdx = SKIN_KEYS.indexOf(store.ropeSkin || 'classic');
    UI.skinIdx = sIdx >= 0 ? sIdx : 0;
    engine.setSkin(currentSkinKey());
  }).catch(() => {});

  // 云端存档晚到：刷新 UI 最佳分（不打断当前局）
  store.onLateArchive = () => {
    UI.best = Math.max(UI.best, store.bestScore);
    if (UI.charIdx === 0) {
      UI.charIdx = Math.max(0, CHARACTER_ROSTER.findIndex((c) => c.id === store.selectedCharId));
    }
  };

  // store.init 若已先完成，这里同步一次初始状态（只算 UI 状态，不阻塞首帧）
  const pickBootHero = () => {
    const ch = currentChar();
    if (isUnlocked(ch.id) && hasCharSprite(ch.id)) return ch.id;
    return hasCharSprite('girl') ? 'girl' : ch.id;
  };
  const bootHeroId = pickBootHero();

  // Tier-0：只等 5 张关键图（bgStage / turnerLeft / turnerRight / hero idle+jump）立即出首帧
  const status = await engine.init(bootHeroId);
  window.__assetState = status;

  if (store.loaded) {
    UI.best = store.bestScore;
    const ci = Math.max(0, CHARACTER_ROSTER.findIndex((c) => c.id === store.selectedCharId));
    if (UI.charIdx === 0) UI.charIdx = ci;
    const sIdx = SKIN_KEYS.indexOf(store.ropeSkin || 'classic');
    if (sIdx >= 0) UI.skinIdx = sIdx;
    engine.setSkin(currentSkinKey());
  }

  const ch = currentChar();
  if (isUnlocked(ch.id) && hasCharSprite(ch.id)) engine.setHero(ch.id);
  else engine.setHero('girl');
  engine.ensureHeroTier0 && engine.ensureHeroTier0();

  requestAnimationFrame(frame);

  // 首帧后：后台惰性初始化音频池（60ms）+ Tier-1 其余 15 张图每批 3 张渐进加载（120ms）
  setTimeout(() => { try { audio.initPool && audio.initPool(); } catch (_) {} }, 60);
  setTimeout(() => { try { engine.loadTier1(engine.heroId || bootHeroId); } catch (_) {} }, 120);

  if (params.get('autostart') === '1') startNewRun();
})();
