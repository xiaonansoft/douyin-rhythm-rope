/**
 * 《节奏跳绳王》入口 —— 单 Canvas 全量绘制（抖音小站 DouBridge 合规）
 * - 首屏潮玩橱窗选人 / 游戏 / HUD / 结算 全部在 #gameCanvas 内绘制，无 DOM 业务弹窗
 * - Feed 预览态：无选人按钮、无诱导文案，任意单击直接起跳
 * - 详情页待机态：◀/▶ 切人 + 开跳！按钮
 * - 调试面板仅 ?debug=1 时挂载
 */
import { RhythmRopeEngine, ROPE_SKINS, GAME_CONFIG, CHARACTER_ROSTER } from './game/RhythmRopeEngine.js';
import { BeatAudioManager } from './audio/BeatAudioManager.js';
import { DouBridgeStore } from './platform/DouBridgeStore.js';

// ───────────────────────── 基础引用 ─────────────────────────
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const W = 750, H = 1334;

const audio = new BeatAudioManager();
const store = new DouBridgeStore();
const params = new URLSearchParams(location.search);
const isDebug = params.get('debug') === '1';
const isFeedPreview = params.get('feed') === '1' || (typeof window !== 'undefined' && window.__RR_FEED__ === true);

// ───────────────────────── 顶部安全区 ─────────────────────────
let safeTop = 0;
try { safeTop = store.getSafeTop() || 0; } catch (_) { safeTop = 0; }

// ───────────────────────── UI 状态机 ─────────────────────────
const UI = {
  scene: 'showcase',      // showcase | playing | gameover
  charIdx: 0,             // 当前在橱窗中浏览的角色
  best: 0,
  lastRun: { score: 0, bpm: 92, maxCombo: 0 },
  newlyUnlocked: [],      // 本局新解锁角色 id 列表
  hit: {},                // 热区 { left, right, play, restart, switchChar }
  state: null,
  judge: null,
  toast: null,
  ghostText: '距超越【东京·Kenji】还差 8 分',
  modePreview: 'normal',
};

const engine = new RhythmRopeEngine(canvas, {
  onBeatCue: (info) => audio.playBeatCue(info),
  onModePreview: (mode) => { UI.modePreview = mode; },
  onStateChange: (snap) => { UI.state = snap; },
  onFeverChange: (active) => {
    if (active) { audio.playFeverStart(); store.vibrateShort(); }
  },
  onJudge: (ev) => {
    UI.judge = { ...ev, at: performance.now() };
    audio.playJudge(ev);
    if (ev.tag === 'PERFECT' || ev.tag === 'DOUBLE' || ev.tag === 'FEINT') store.vibrateShort();
  },
  onGameOver: ({ score, bpm, maxCombo }) => {
    UI.lastRun = { score, bpm, maxCombo: maxCombo || 0 };
    audio.playTrip();
    audio.stopBgm();
    const { best, newlyUnlocked } = store.submitScore(score, CHARACTER_ROSTER);
    UI.best = best;
    UI.newlyUnlocked = newlyUnlocked;
    UI.unlockAt = performance.now();
    // 让主角播完绊倒动画再出结算
    setTimeout(() => { if (!engine.running) UI.scene = 'gameover'; }, 520);
  },
});

window.__rr = { engine, UI, store, audio };  // 本地调试

// ───────────────────────── 工具 ─────────────────────────
function rr(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

function currentChar() { return CHARACTER_ROSTER[UI.charIdx % CHARACTER_ROSTER.length]; }
function isUnlocked(id) { return store.isUnlocked(id); }

function hasCharSprite(id) {
  const sp = engine.assets?.sprites;
  return Boolean(sp && sp[`${id}_idle`] && sp[`${id}_idle`].img);
}

/** 画一个圆润 Q 版盲盒剪影（角色图未就绪时的主题色兜底） */
function drawThemeSilhouette(c, x, y, scale, theme, silhouette = false) {
  c.save();
  c.fillStyle = silhouette ? 'rgba(40,44,60,0.55)' : theme;
  c.beginPath(); c.arc(x, y - 196 * scale, 52 * scale, 0, Math.PI * 2); c.fill();           // 头
  c.beginPath(); c.arc(x, y - 216 * scale, 24 * scale, 0, Math.PI * 2); c.fill();           // 发髻
  rr(c, x - 44 * scale, y - 152 * scale, 88 * scale, 118 * scale, 26 * scale); c.fill();    // 身体
  rr(c, x - 34 * scale, y - 40 * scale, 26 * scale, 40 * scale, 12 * scale); c.fill();      // 左腿
  rr(c, x + 8 * scale, y - 40 * scale, 26 * scale, 40 * scale, 12 * scale); c.fill();       // 右腿
  c.restore();
}

// ───────────────────────── 首屏潮玩橱窗（纯 Canvas） ─────────────────────────
function drawShowcase() {
  const stage = engine.assets.images.bgStage;
  if (stage) ctx.drawImage(stage, 0, 0, W, H);
  else {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#ffd9c8'); g.addColorStop(0.5, '#ffb98a'); g.addColorStop(1, '#ff8e6a');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }

  const ch = currentChar();
  const unlocked = isUnlocked(ch.id);
  const t = performance.now() / 1000;

  // —— 顶部：立体圆体标题 ——
  ctx.save();
  ctx.textAlign = 'center';
  ctx.shadowColor = 'rgba(255, 130, 70, 0.85)'; ctx.shadowBlur = 22;
  ctx.font = '900 70px "PingFang SC","Hiragino Sans GB",system-ui,sans-serif';
  const tg = ctx.createLinearGradient(0, 100, 0, 186);
  tg.addColorStop(0, '#ffffff'); tg.addColorStop(0.5, '#fff3b0'); tg.addColorStop(1, '#ff7a55');
  ctx.fillStyle = tg;
  ctx.fillText('节奏跳绳王', W / 2, 172);
  ctx.shadowBlur = 0;
  ctx.restore();

  // 最高纪录胶囊
  const pillW = 236, pillH = 44, px = (W - pillW) / 2, py = safeTop + 196;
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.82)';
  rr(ctx, px, py, pillW, pillH, 22); ctx.fill();
  ctx.fillStyle = '#c2562c';
  ctx.textAlign = 'center';
  ctx.font = '800 22px "PingFang SC",system-ui,sans-serif';
  ctx.fillText(`最高纪录：${UI.best} 分`, W / 2, py + 30);
  ctx.restore();

  // —— 橱窗角色（idle 动画） ——
  drawShowcaseHero(ch, unlocked, t);

  // —— 左右切换箭头（奶油白半透明圆，热区 100x100） ——
  const arrowY = 720, R = 34;
  if (!isFeedPreview) {
    const drawArrow = (cx, dir) => {
      ctx.save();
      ctx.fillStyle = 'rgba(255,250,240,0.86)';
      ctx.beginPath(); ctx.arc(cx, arrowY, R, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(255,140,90,0.85)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(cx, arrowY, R, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#d35f36';
      ctx.beginPath();
      const s = 13;
      if (dir < 0) { ctx.moveTo(cx + s * 0.5, arrowY - s); ctx.lineTo(cx - s * 0.6, arrowY); ctx.lineTo(cx + s * 0.5, arrowY + s); }
      else { ctx.moveTo(cx - s * 0.5, arrowY - s); ctx.lineTo(cx + s * 0.6, arrowY); ctx.lineTo(cx - s * 0.5, arrowY + s); }
      ctx.closePath(); ctx.fill();
      ctx.restore();
    };
    drawArrow(64, -1); drawArrow(W - 64, 1);
    UI.hit.left = { x: 14, y: arrowY - 50, w: 100, h: 100 };
    UI.hit.right = { x: W - 114, y: arrowY - 50, w: 100, h: 100 };
  } else {
    UI.hit.left = null; UI.hit.right = null;
  }

  // —— 名牌胶囊（圆台下方） ——
  ctx.save();
  ctx.textAlign = 'center';
  ctx.font = '800 26px "PingFang SC",system-ui,sans-serif';
  const nameText = unlocked ? ch.name : `${ch.name} 🔒`;
  const tw = ctx.measureText(nameText).width;
  const bw = Math.max(240, tw + 70), bh = 52, bx = (W - bw) / 2, by = 892;
  ctx.fillStyle = 'rgba(255,252,245,0.94)';
  rr(ctx, bx, by, bw, bh, 26); ctx.fill();
  ctx.strokeStyle = 'rgba(255,140,90,0.5)'; ctx.lineWidth = 2;
  rr(ctx, bx, by, bw, bh, 26); ctx.stroke();
  ctx.fillStyle = unlocked ? '#2b2b2b' : '#8a7a70';
  ctx.fillText(nameText, W / 2, by + 36);
  if (!unlocked) {
    ctx.font = '700 20px "PingFang SC",system-ui,sans-serif';
    ctx.fillStyle = 'rgba(60,40,30,0.85)';
    ctx.fillText(`单局满 ${ch.unlockScore} 分解锁`, W / 2, by + 82);
  }
  ctx.restore();

  // —— 主按钮（非 Feed 态才绘制）：已解锁「开跳！」/ 未解锁「单局满 N 分解锁」——
  if (!isFeedPreview) {
    const btnW = 540, btnH = 92, btnX = (W - btnW) / 2, btnY = 1092;
    ctx.save();
    const br = 0.5 + 0.5 * Math.sin(t * 2.6);
    ctx.shadowColor = 'rgba(255,110,60,0.75)'; ctx.shadowBlur = 24 + br * 14;
    const bg = ctx.createLinearGradient(0, btnY, 0, btnY + btnH);
    if (unlocked) {
      bg.addColorStop(0, '#ffb07a'); bg.addColorStop(0.55, '#ff8b5c'); bg.addColorStop(1, '#ff6d4a');
    } else {
      bg.addColorStop(0, '#cfc6bd'); bg.addColorStop(1, '#a99f96');
    }
    ctx.fillStyle = bg;
    rr(ctx, btnX, btnY, btnW, btnH, 46); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(255,255,255,0.26)';
    rr(ctx, btnX + 18, btnY + 10, btnW - 36, 28, 14); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.font = '900 42px "PingFang SC",system-ui,sans-serif';
    ctx.fillText(unlocked ? '开 跳 ！' : `单局满 ${ch.unlockScore} 分解锁`, W / 2, btnY + 60);
    ctx.restore();
    UI.hit.play = { x: btnX - 20, y: btnY - 12, w: btnW + 40, h: btnH + 30 };
  } else {
    UI.hit.play = { x: 0, y: 0, w: W, h: H }; // Feed 预览态全屏单击
  }
}

function drawShowcaseHero(ch, unlocked, t) {
  const sp = engine.assets.sprites;
  const A = GAME_CONFIG.anchors;
  const has = hasCharSprite(ch.id);
  const scale = A.heroScale * 1.06;
  const x = A.heroX;
  const y = A.groundY + 6 + Math.sin(t * 3.2) * 4;   // 选人态脚底踩在圆台中心

  if (has) {
    const s = sp[`${ch.id}_idle`];
    const fw = s.fw || 384, fh = s.fh || 384;
    const frameIdx = Math.floor(t * (s.fps || 12)) % (s.frames || 8);
    ctx.save();
    if (!unlocked) ctx.filter = 'grayscale(1) brightness(0.32)';
    ctx.drawImage(s.img, frameIdx * fw, 0, fw, fh, x - fw * scale * 0.5, y - fh * scale * 0.985, fw * scale, fh * scale);
    ctx.restore();
  } else {
    drawThemeSilhouette(ctx, x, y + 40, 1.0, ch.theme, !unlocked);
  }
  // 脚下柔和椭圆影
  ctx.save();
  ctx.fillStyle = 'rgba(58,34,20,0.20)';
  ctx.beginPath(); ctx.ellipse(x, y - 4, 52, 14, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

// ───────────────────────── 游戏内 HUD（纯 Canvas） ─────────────────────────
function drawHUD() {
  const st = UI.state || engine.getSnapshot();

  // 顶部胶囊：超车城市徽章 + BPM
  const barX = 18, barY = safeTop + 14, barH = 42;
  ctx.save();
  ctx.fillStyle = 'rgba(15,18,32,0.62)';
  rr(ctx, barX, barY, W - 36, barH, 21); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.14)'; ctx.lineWidth = 1;
  rr(ctx, barX, barY, W - 36, barH, 21); ctx.stroke();
  ctx.fillStyle = '#e8edf6';
  ctx.font = '600 20px "PingFang SC",system-ui,sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(UI.ghostText, barX + 16, barY + 28);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#00f5d4';
  ctx.font = '800 20px "PingFang SC",system-ui,sans-serif';
  ctx.fillText(`${st.bpm} BPM`, W - 22, barY + 28);
  ctx.restore();

  // Fever 进度条
  const fy = barY + barH + 8;
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  rr(ctx, barX, fy, W - 36, 7, 4); ctx.fill();
  const ratio = Math.max(0, Math.min(1, st.feverRatio || 0));
  if (ratio > 0.005) {
    const g = ctx.createLinearGradient(barX, 0, W - 36, 0);
    if (st.isFever) { g.addColorStop(0, '#00f5d4'); g.addColorStop(0.5, '#38bdf8'); g.addColorStop(1, '#c77dff'); }
    else { g.addColorStop(0, '#ffd166'); g.addColorStop(1, '#ff6b6b'); }
    ctx.fillStyle = g;
    rr(ctx, barX, fy, (W - 36) * ratio, 7, 4); ctx.fill();
  }
  ctx.restore();

  // 中央大分数
  ctx.save();
  ctx.textAlign = 'center';
  ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 18;
  ctx.font = '900 84px "PingFang SC",system-ui,sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(String(st.score ?? 0), W / 2, 176 + safeTop);
  ctx.shadowBlur = 0;
  if ((st.combo || 0) > 1) {
    ctx.font = '800 22px "PingFang SC",system-ui,sans-serif';
    ctx.fillStyle = '#ffd166';
    ctx.fillText(`${st.combo} COMBO`, W / 2, 208 + safeTop);
  }
  ctx.restore();

  drawJudgePopup();
  drawOvertakeToast();
}

function drawJudgePopup() {
  const j = UI.judge;
  if (!j) return;
  const age = (performance.now() - j.at) / 1000;
  if (age > 0.55) { UI.judge = null; return; }
  const map = {
    PERFECT: { text: `PERFECT +${j.delta || 1}`, color: '#00f5d4' },
    GREAT: { text: `GREAT +${j.delta || 1}`, color: '#ffffff' },
    CLOSE: { text: `险些绊倒! +${j.delta || 1}`, color: '#ffb703' },
    DOUBLE: { text: `极速双摇 +${j.delta || 3}`, color: '#ffd166' },
    FEINT: { text: `鬼步神接 +${j.delta || 5}`, color: '#c77dff' },
    SHIELD: { text: '音浪护盾救命!', color: '#00f5d4' },
    REVIVED: { text: '满血复活!', color: '#ffd166' },
  };
  const cfg = map[j.tag];
  if (!cfg) return;
  const p = age / 0.55;
  const scale = 1.18 - 0.23 * p;
  const y = H * 0.44 - p * 90;
  ctx.save();
  ctx.globalAlpha = p < 0.75 ? 1 : Math.max(0, (1 - p) / 0.25);
  ctx.translate(W / 2, y);
  ctx.scale(scale, scale);
  ctx.textAlign = 'center';
  ctx.font = '900 40px "PingFang SC",system-ui,sans-serif';
  ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 16;
  ctx.fillStyle = cfg.color;
  ctx.fillText(cfg.text, 0, 0);
  ctx.restore();
}

function drawOvertakeToast() {
  const toast = UI.toast;
  if (!toast) return;
  const age = (performance.now() - toast.at) / 1000;
  if (age > 1.8) { UI.toast = null; return; }
  const y = safeTop + 68 + Math.min(1, age * 5) * 10;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.font = '800 22px "PingFang SC",system-ui,sans-serif';
  const w = ctx.measureText(toast.text).width + 44;
  ctx.fillStyle = 'rgba(0,245,212,0.92)';
  rr(ctx, W / 2 - w / 2, y - 24, w, 44, 22); ctx.fill();
  ctx.fillStyle = '#08121f';
  ctx.fillText(toast.text, W / 2, y + 8);
  ctx.restore();
}

// ───────────────────────── 结算战报（纯 Canvas） ─────────────────────────
function drawGameOver() {
  ctx.save();
  ctx.fillStyle = 'rgba(9,12,22,0.62)';
  ctx.fillRect(0, 0, W, H);
  ctx.restore();

  const cardW = 600, cardH = 620, cx = (W - cardW) / 2, cy = (H - cardH) / 2;
  ctx.save();
  ctx.fillStyle = 'rgba(255,252,246,0.97)';
  rr(ctx, cx, cy, cardW, cardH, 36); ctx.fill();
  ctx.strokeStyle = 'rgba(255,140,90,0.45)'; ctx.lineWidth = 3;
  rr(ctx, cx, cy, cardW, cardH, 36); ctx.stroke();
  ctx.restore();

  const { score, maxCombo } = UI.lastRun || { score: 0, maxCombo: 0 };
  let y = cy + 78;
  ctx.save();
  ctx.textAlign = 'center';

  ctx.font = '900 40px "PingFang SC",system-ui,sans-serif';
  ctx.fillStyle = '#2b2b2b';
  ctx.fillText('本 局 战 报', W / 2, y);
  y += 88;

  ctx.font = '900 90px "PingFang SC",system-ui,sans-serif';
  const sg = ctx.createLinearGradient(0, y - 70, 0, y + 14);
  sg.addColorStop(0, '#ff9a5c'); sg.addColorStop(1, '#ff4d2e');
  ctx.fillStyle = sg;
  ctx.fillText(String(score), W / 2, y);
  y += 50;

  const pct = Math.min(99, Math.max(1, Math.round((1 - Math.exp(-score / 40)) * 100)));
  ctx.font = '700 24px "PingFang SC",system-ui,sans-serif';
  ctx.fillStyle = '#6b5a4d';
  ctx.fillText(`超越全球 ${pct}% 的玩家 · 最高 ${maxCombo || 0} 连击`, W / 2, y);
  y += 52;

  if (UI.newlyUnlocked && UI.newlyUnlocked.length) {
    const ch = CHARACTER_ROSTER.find((c) => c.id === UI.newlyUnlocked[0]);
    const pop = 0.85 + 0.15 * Math.min(1, (performance.now() - (UI.unlockAt || 0)) / 450);
    const bw = 440, bh = 78, bx = (W - bw) / 2, by = y - 10;
    ctx.save();
    ctx.translate(W / 2, by + bh / 2); ctx.scale(pop, pop); ctx.translate(-W / 2, -(by + bh / 2));
    ctx.fillStyle = 'rgba(255,214,102,0.95)';
    rr(ctx, bx, by, bw, bh, 39); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    rr(ctx, bx + 16, by + 10, bw - 32, 22, 11); ctx.fill();
    ctx.fillStyle = '#5a3a06';
    ctx.textAlign = 'center';
    ctx.font = '900 25px "PingFang SC",system-ui,sans-serif';
    ctx.fillText(`🎉 新角色解锁：${ch?.name || UI.newlyUnlocked[0]}！`, W / 2, by + 50);
    ctx.restore();
    y += 96;
  } else {
    y += 26;
  }

  const drawBtn = (bx, by, bw, bh, label, primary) => {
    ctx.save();
    const g = ctx.createLinearGradient(0, by, 0, by + bh);
    if (primary) { g.addColorStop(0, '#ffb07a'); g.addColorStop(1, '#ff6d4a'); }
    else { g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#f2e6da'); }
    ctx.fillStyle = g;
    rr(ctx, bx, by, bw, bh, 30); ctx.fill();
    ctx.strokeStyle = primary ? 'rgba(255,110,60,0.6)' : 'rgba(180,150,130,0.6)'; ctx.lineWidth = 2;
    rr(ctx, bx, by, bw, bh, 30); ctx.stroke();
    ctx.fillStyle = primary ? '#ffffff' : '#5a4636';
    ctx.textAlign = 'center';
    ctx.font = '900 28px "PingFang SC",system-ui,sans-serif';
    ctx.fillText(label, bx + bw / 2, by + bh / 2 + 10);
    ctx.restore();
  };

  const btnY = cy + cardH - 230;
  drawBtn(cx + 40, btnY, cardW - 80, 84, '再 来 一 局', true);
  drawBtn(cx + 40, btnY + 104, cardW - 80, 80, '切 换 角 色', false);
  UI.hit.restart = { x: cx + 40, y: btnY, w: cardW - 80, h: 84 };
  UI.hit.switchChar = { x: cx + 40, y: btnY + 104, w: cardW - 80, h: 80 };
  ctx.restore();
}

// ───────────────────────── 主渲染循环 ─────────────────────────
function frame() {
  ctx.clearRect(0, 0, W, H);

  if (UI.scene === 'showcase') {
    drawShowcase();
  } else {
    engine.render();
    drawHUD();
    if (UI.scene === 'gameover') drawGameOver();
  }
  requestAnimationFrame(frame);
}

// ───────────────────────── 交互 ─────────────────────────
function startNewRun() {
  const ch = currentChar();
  const playable = isUnlocked(ch.id) && hasCharSprite(ch.id);
  engine.setHero(playable ? ch.id : (hasCharSprite('girl') ? 'girl' : ch.id));
  audio.unlock();
  audio.startBgm();
  UI.scene = 'playing';
  UI.judge = null;
  UI.toast = null;
  UI.newlyUnlocked = [];
  UI.unlockAt = 0;
  store.setSelectedChar(playable ? ch.id : 'girl');
  engine.start();
}

function nextChar(dir) {
  UI.charIdx = (UI.charIdx + dir + CHARACTER_ROSTER.length) % CHARACTER_ROSTER.length;
  const ch = currentChar();
  if (isUnlocked(ch.id) && hasCharSprite(ch.id)) engine.setHero(ch.id);
  else engine.setHero(hasCharSprite('girl') ? 'girl' : ch.id);
}

function toLogical(ev) {
  const r = canvas.getBoundingClientRect();
  return { x: ((ev.clientX - r.left) / r.width) * W, y: ((ev.clientY - r.top) / r.height) * H };
}

function hitTest(p) {
  return (r) => r && p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
}

let lastTapAt = 0;
function onPointerDown(ev) {
  if (ev.cancelable) ev.preventDefault();
  const now = performance.now();
  if (now - lastTapAt < 30) return;
  lastTapAt = now;

  const p = toLogical(ev);
  const hit = hitTest(p);

  if (UI.scene === 'showcase') {
    if (hit(UI.hit.left)) { nextChar(-1); return; }
    if (hit(UI.hit.right)) { nextChar(1); return; }
    // Feed 预览态：任意单击直接起跳；详情态：点「开跳！」或空白也开跳
    startNewRun();
    return;
  }

  if (UI.scene === 'gameover') {
    if (hit(UI.hit.restart)) { startNewRun(); return; }
    if (hit(UI.hit.switchChar)) { UI.scene = 'showcase'; return; }
    return;
  }

  audio.unlock();
  engine.onTap();
}

if (window.PointerEvent) {
  canvas.addEventListener('pointerdown', onPointerDown);
} else {
  canvas.addEventListener('touchstart', onPointerDown, { passive: false });
  canvas.addEventListener('mousedown', onPointerDown);
}

window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' || e.code === 'ArrowUp') {
    e.preventDefault();
    if (UI.scene === 'showcase') startNewRun();
    else if (UI.scene === 'playing') { audio.unlock(); engine.onTap(); }
    else if (UI.scene === 'gameover') startNewRun();
  } else if ((e.key === 'd' || e.key === 'D') && isDebug) {
    const cb = document.getElementById('debugToggle');
    cb.checked = !cb.checked;
    engine.setDebugAnchors(cb.checked);
  }
});

// 调试面板：仅 ?debug=1 时挂载（非业务 UI）
if (isDebug) {
  const panel = document.getElementById('debugPanel');
  panel.classList.add('show');
  const debugToggle = document.getElementById('debugToggle');
  const offsetSlider = document.getElementById('offsetSlider');
  const offsetValEl = document.getElementById('offsetVal');
  const skinSelect = document.getElementById('skinSelect');
  Object.entries(ROPE_SKINS).forEach(([k, cfg]) => {
    const opt = document.createElement('option');
    opt.value = k; opt.textContent = cfg.name;
    skinSelect.appendChild(opt);
  });
  skinSelect.addEventListener('change', (e) => engine.setSkin(e.target.value));
  offsetSlider.addEventListener('input', (e) => {
    const v = Number(e.target.value);
    offsetValEl.textContent = `${v}ms`;
    engine.setAudioOffset(v);
  });
  debugToggle.addEventListener('change', (e) => engine.setDebugAnchors(e.target.checked));
}

// 生命周期：切后台/划走自动静音暂停
store.onLifecycle((hidden) => {
  if (hidden) { audio.setMuted(true); audio.stopBgm?.(); }
  else { audio.setMuted(false); }
});

// ───────────────────────── 启动 ─────────────────────────
(async function boot() {
  await store.init();
  UI.best = store.bestScore;
  UI.charIdx = Math.max(0, CHARACTER_ROSTER.findIndex((c) => c.id === store.selectedCharId));
  engine.setSkin(store.ropeSkin || 'classic');

  const status = await engine.init();
  window.__assetState = status;

  const ch = currentChar();
  if (isUnlocked(ch.id) && hasCharSprite(ch.id)) engine.setHero(ch.id);
  else engine.setHero(hasCharSprite('girl') ? 'girl' : 'girl');

  requestAnimationFrame(frame);

  // ?autostart=1 直接开局（演示/录屏）
  if (params.get('autostart') === '1') startNewRun();
})();
