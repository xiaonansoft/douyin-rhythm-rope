import { RhythmRopeEngine, ROPE_SKINS, GAME_CONFIG, CHARACTERS } from './game/RhythmRopeEngine.js';
import { BeatAudioManager } from './audio/BeatAudioManager.js';
import { HudOverlay } from './ui/HudOverlay.js';
import { DouyinAdapter } from './platform/DouyinAdapter.js';


// ───────────────────────── 潮玩橱窗选人首屏（纯 Canvas） ─────────────────────────
const showcaseCanvas = document.getElementById('showcaseCanvas');
const showcaseCtx = showcaseCanvas.getContext('2d');

const SHOWCASE = {
  heroIdx: 0,
  arrowHit: { left: null, right: null, play: null },
  best: 0,
  skinIdx: 0, // 皮肤选择（用左右箭头切换的角色/皮肤都记）
};

function getBestScore() {
  try { return Number(localStorage.getItem('rr_best_score') || 0); } catch (_) { return 0; }
}

function currentChar() { return CHARACTERS[SHOWCASE.heroIdx % CHARACTERS.length]; }
function currentCharUnlocked() { return SHOWCASE.best >= (currentChar().unlockScore || 0); }

function nextChar(dir) {
  SHOWCASE.heroIdx = (SHOWCASE.heroIdx + dir + CHARACTERS.length) % CHARACTERS.length;
  const ch = currentChar();
  // 只有「已解锁 + 已有图集」才切到新角色；否则舞台维持 girl 站位，选人橱窗画剪影
  if (currentCharUnlocked() && hasCharSprite(ch.id)) engine.setHero(ch.id);
  else engine.setHero('girl');
}

function drawRoundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** 角色待机/选人：当前选中角色的 idle 第 0 帧（解锁则彩色，未解锁则暗色剪影） */
function hasCharSprite(chId) {
  const sp = engine?.assets?.sprites;
  if (!sp) return false;
  return Boolean(sp[`${chId}_idle`]?.img);
}

function drawShowcaseHero(ctx, ch, unlocked, t) {
  const sp = engine?.assets?.sprites;
  if (!sp) return;
  const fw = 384, fh = 384;
  // 该角色有图集 → 用她的 idle；否则用 girl 的图集当「待制作剪影」占位（不空场）
  let use = sp[`${ch.id}_idle`]?.img ? sp[`${ch.id}_idle`] : (sp['girl_idle']?.img ? sp['girl_idle'] : (sp['hero_idle']?.img ? sp['hero_idle'] : null));
  const A = GAME_CONFIG.anchors;
  const scale = A.heroScale * 1.12; // 选人态角色略大，居中橱窗
  const bob = Math.sin(t * 3.2) * 4; // 轻轻上下浮动
  const x = A.heroX, y = A.groundY - 60 + bob;   // 上移 60px，避免名牌压脸
  if (use && use.img) {
    ctx.save();
    if (!unlocked) {
      ctx.filter = 'grayscale(1) brightness(0.32) opacity(0.92)';
    }
    ctx.drawImage(use.img, 0, 0, fw, fh, x - fw * scale * 0.5, y - fh * scale * 0.985, fw * scale, fh * scale);
    ctx.restore();
  } else {
    // 占位：圆润剪影
    ctx.save();
    ctx.fillStyle = unlocked ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.08)';
    drawRoundRect(ctx, x - 70, y - 250, 140, 250, 60); ctx.fill();
    ctx.restore();
  }
  // 脚下椭圆影
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.beginPath(); ctx.ellipse(x, y - 6, 66, 18, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawShowcase() {
  const W = 750, H = 1334;
  showcaseCanvas.width = W; showcaseCanvas.height = H;
  const ctx = showcaseCtx;
  ctx.clearRect(0, 0, W, H);

  // 1) 背景：一体式舞台（优先）
  const stage = engine?.assets?.images?.bgStage;
  if (stage) ctx.drawImage(stage, 0, 0, W, H);
  else if (engine?.assets?.images?.bgSky) ctx.drawImage(engine.assets.images.bgSky, 0, 0, W, H);
  else {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#ffd9c8'); g.addColorStop(0.5, '#ffb98a'); g.addColorStop(1, '#ff8e6a');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }

  // 2) 顶部：圆润立体标题 + 最高分胶囊
  ctx.save();
  ctx.textAlign = 'center';
  ctx.shadowColor = 'rgba(255, 150, 90, 0.9)';
  ctx.shadowBlur = 24;
  ctx.font = '900 72px "PingFang SC", "Hiragino Sans GB", system-ui, sans-serif';
  const tg = ctx.createLinearGradient(0, 88, 0, 180);
  tg.addColorStop(0, '#ffffff'); tg.addColorStop(0.5, '#fff0a8'); tg.addColorStop(1, '#ff7a55');
  ctx.fillStyle = tg;
  ctx.fillText('节奏跳绳王', W / 2, 168);
  ctx.shadowBlur = 0;
  // 最高分胶囊
  const pillW = 250, pillH = 44, px = (W - pillW) / 2, py = 196;
  ctx.fillStyle = 'rgba(255,255,255,0.82)';
  drawRoundRect(ctx, px, py, pillW, pillH, 22); ctx.fill();
  ctx.fillStyle = '#c2562c';
  ctx.font = '800 22px "PingFang SC", system-ui, sans-serif';
  ctx.fillText(`最高纪录 ${SHOWCASE.best} 分`, W / 2, py + 30);
  ctx.restore();

  // 3) 橱窗角色 + 左右切换箭头
  const ch = currentChar();
  const unlocked = currentCharUnlocked();
  const t = performance.now() / 1000;
  drawShowcaseHero(ctx, ch, unlocked, t);

  // 箭头（奶油白半透明圆角，热区 100x100）
  const arrowY = 720;
  const arrowR = 34;
  ctx.save();
  const drawArrow = (cx, dir) => {
    ctx.fillStyle = 'rgba(255, 250, 240, 0.86)';
    ctx.beginPath(); ctx.arc(cx, arrowY, arrowR, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255, 140, 90, 0.85)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(cx, arrowY, arrowR, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#d35f36';
    ctx.beginPath();
    const s = 13;
    if (dir < 0) {
      ctx.moveTo(cx + s * 0.5, arrowY - s); ctx.lineTo(cx - s * 0.6, arrowY); ctx.lineTo(cx + s * 0.5, arrowY + s);
    } else {
      ctx.moveTo(cx - s * 0.5, arrowY - s); ctx.lineTo(cx + s * 0.6, arrowY); ctx.lineTo(cx - s * 0.5, arrowY + s);
    }
    ctx.closePath(); ctx.fill();
  };
  drawArrow(66, -1); drawArrow(W - 66, 1);
  ctx.restore();
  SHOWCASE.arrowHit.left = { x: 16, y: arrowY - 50, w: 100, h: 100 };
  SHOWCASE.arrowHit.right = { x: W - 116, y: arrowY - 50, w: 100, h: 100 };

  // 4) 名牌（在圆台前缘）
  ctx.save();
  ctx.textAlign = 'center';
  const name = ch.name;
  const tw = ctx.measureText(name).width;
  const badgeW = Math.max(230, tw + 70), badgeH = 50, bx = (W - badgeW) / 2, by = 968;
  ctx.fillStyle = 'rgba(255, 252, 245, 0.92)';
  drawRoundRect(ctx, bx, by, badgeW, badgeH, 27); ctx.fill();
  ctx.strokeStyle = 'rgba(255, 140, 90, 0.5)'; ctx.lineWidth = 2;
  drawRoundRect(ctx, bx, by, badgeW, badgeH, 27); ctx.stroke();
  ctx.fillStyle = unlocked ? '#2b2b2b' : '#8a7a70';
  ctx.font = '800 26px "PingFang SC", system-ui, sans-serif';
  ctx.fillText(unlocked ? name : `${name}  🔒`, W / 2, by + 37);
  // 未解锁提示
  if (!unlocked) {
    ctx.fillStyle = 'rgba(60, 40, 30, 0.85)';
    ctx.font = '700 20px "PingFang SC", system-ui, sans-serif';
    ctx.fillText(`单局 ${ch.unlockScore} 分解锁`, W / 2, by + 78);
  } else {
    ctx.fillStyle = 'rgba(60, 40, 30, 0.75)';
    ctx.font = '600 19px "PingFang SC", system-ui, sans-serif';
    ctx.fillText(ch.tagline, W / 2, by + 78);
  }
  ctx.restore();

  // 5) 「开跳！」暖珊瑚大按钮（饱满圆角，热区 560x96）
  const btnW = 560, btnH = 96, btnX = (W - btnW) / 2, btnY = 1150;
  ctx.save();
  const br = 0.5 + 0.5 * Math.sin(t * 2.6);
  ctx.shadowColor = 'rgba(255, 110, 60, 0.75)';
  ctx.shadowBlur = 26 + br * 16;
  const bg = ctx.createLinearGradient(0, btnY, 0, btnY + btnH);
  bg.addColorStop(0, '#ffb07a'); bg.addColorStop(0.55, '#ff8b5c'); bg.addColorStop(1, '#ff6d4a');
  ctx.fillStyle = bg;
  drawRoundRect(ctx, btnX, btnY, btnW, btnH, 48); ctx.fill();
  ctx.shadowBlur = 0;
  // 高光
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  drawRoundRect(ctx, btnX + 18, btnY + 10, btnW - 36, 30, 15); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.font = '900 46px "PingFang SC", system-ui, sans-serif';
  ctx.fillText('开 跳 ！', W / 2, btnY + 62);
  ctx.restore();
  SHOWCASE.arrowHit.play = { x: btnX - 20, y: btnY - 12, w: btnW + 40, h: btnH + 30 };

  // 6) 皮肤预览小圆点（可选/不抢戏）
  ctx.save();
  const skins = Object.values(ROPE_SKINS);
  const dotR = 11, gap = 40;
  const sx = W / 2 - (skins.length - 1) * gap / 2;
  skins.forEach((sk, i) => {
    ctx.beginPath(); ctx.arc(sx + i * gap, 1108, dotR, 0, Math.PI * 2);
    ctx.fillStyle = sk.color; ctx.globalAlpha = 0.85; ctx.fill(); ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 2; ctx.stroke();
  });
  ctx.restore();
}

const canvas = document.getElementById('gameCanvas');
const audio = new BeatAudioManager();
const douyin = new DouyinAdapter();

const hud = new HudOverlay({
  score: document.getElementById('hudScore'),
  combo: document.getElementById('hudCombo'),
  bpm: document.getElementById('hudBpm'),
  feverFill: document.getElementById('feverFill'),
  ghostText: document.getElementById('ghostText'),
  overtakeToast: document.getElementById('overtakeToast'),
  modeHint: document.getElementById('modeHint'),
  judgePopup: document.getElementById('judgePopup'),
});

const startPanel = document.getElementById('startPanel');
const gameOverPanel = document.getElementById('gameOverPanel');
const finalScoreEl = document.getElementById('finalScore');
const bestScoreEl = document.getElementById('bestScore');
const reviveHintEl = document.getElementById('reviveHint');
const reviveBtn = document.getElementById('reviveBtn');
const assetStatusEl = document.getElementById('assetStatus');
const offsetSlider = document.getElementById('offsetSlider');
const offsetValEl = document.getElementById('offsetVal');
const debugToggle = document.getElementById('debugToggle');
const skinSelect = document.getElementById('skinSelect');
const devBar = document.getElementById('devBar');
const isDebug = new URLSearchParams(location.search).get('debug') === '1';
if (isDebug) devBar.hidden = false; else devBar.hidden = true;

let hasRevivedThisRun = false;
let lastRunSummary = { score: 0, bpm: 92 };

const engine = new RhythmRopeEngine(canvas, {
  onBeatCue: (info) => audio.playBeatCue(info),
  onModePreview: (mode) => hud.showModeHint(mode),
  onStateChange: (snap) => hud.updateState(snap),
  onFeverChange: (active) => {
    if (active) {
      audio.playFeverStart();
      douyin.vibrate('heavy');
    }
  },
  onJudge: (ev) => {
    hud.showJudge(ev);
    audio.playJudge(ev);
    if (ev.tag === 'DOUBLE' || ev.tag === 'FEINT') douyin.vibrate('heavy');
    else if (ev.tag === 'PERFECT') douyin.vibrate('medium');
    else douyin.vibrate('light');
  },
  onGameOver: ({ score, bpm }) => {
    lastRunSummary = { score, bpm };
    audio.playTrip();
    audio.stopBgm();
    douyin.vibrate('heavy');
    douyin.stopRecording();

    const best = douyin.submitScore(score);
    finalScoreEl.textContent = String(score);
    bestScoreEl.textContent = String(best);
    reviveHintEl.textContent = hud.getNextGhostInfo(score);
    // 注意：复活按钮隐藏后，下一局开始必须恢复显示，否则“每局限1次复活”会变成“整套只能复活1次”
    reviveBtn.style.display = hasRevivedThisRun ? 'none' : 'inline-flex';
    // 错绊瞬间先让主角播完绊倒动画并震屏，再弹出结算面板（避免盖住失败演出）
    setTimeout(() => {
      if (!engine.running) gameOverPanel.classList.remove('hidden');
    }, 520);
  },
});

// 初始化皮肤下拉项
Object.entries(ROPE_SKINS).forEach(([key, cfg]) => {
  const opt = document.createElement('option');
  opt.value = key;
  opt.textContent = cfg.name;
  skinSelect.appendChild(opt);
});

skinSelect.addEventListener('change', (e) => engine.setSkin(e.target.value));
offsetSlider.addEventListener('input', (e) => {
  const v = Number(e.target.value);
  offsetValEl.textContent = `${v}ms`;
  engine.setAudioOffset(v);
});
debugToggle.addEventListener('change', (e) => engine.setDebugAnchors(e.target.checked));

function startNewRun() {
  // 若当前角色尚未产出图集（待可灵）→ 回退 girl，避免开跳空场
  const chosen = currentChar();
  const playable = currentCharUnlocked() && hasCharSprite(chosen.id);
  engine.setHero(playable ? chosen.id : 'girl');
  audio.unlock();
  audio.startBgm();
  hasRevivedThisRun = false;
  reviveBtn.style.display = 'inline-flex';
  startPanel.classList.add('hidden');
  gameOverPanel.classList.add('hidden');
  hud.reset();
  douyin.startRecording();
  engine.start();
}

// 首屏热区：点击坐标 → 逻辑 750x1334 坐标；箭头切换角色，其余区域开跳
function showcasePointerDown(ev) {
  if (!startPanel.classList.contains('hidden')) {
    const rect = showcaseCanvas.getBoundingClientRect();
    const x = ((ev.clientX - rect.left) / rect.width) * 750;
    const y = ((ev.clientY - rect.top) / rect.height) * 1334;
    const hit = (r) => r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
    if (hit(SHOWCASE.arrowHit.left)) { nextChar(-1); return; }
    if (hit(SHOWCASE.arrowHit.right)) { nextChar(1); return; }
    if (hit(SHOWCASE.arrowHit.play)) { startNewRun(); return; }
    // 点空白也开跳（全屏热区）
    startNewRun();
    return;
  }
  if (!engine.running) startNewRun();
}
const showcaseEl = document.getElementById('startPanel');
showcaseEl.addEventListener('pointerdown', showcasePointerDown);
if (!window.PointerEvent) showcaseEl.addEventListener('click', showcasePointerDown);
document.getElementById('restartBtn').addEventListener('click', startNewRun);

reviveBtn.addEventListener('click', async () => {
  const ok = await douyin.showRewardedReviveAd();
  if (ok) {
    hasRevivedThisRun = true;
    gameOverPanel.classList.add('hidden');
    audio.unlock();
    audio.startBgm();
    engine.revive();
  }
});

document.getElementById('shareBtn').addEventListener('click', () => {
  douyin.shareHighlightVideo(lastRunSummary);
});

// 触摸与鼠标输入（优先 pointerdown 消除移动端点击延迟）
let lastTapAt = 0;
const triggerTap = (e) => {
  if (e.cancelable) e.preventDefault();
  const now = performance.now();
  if (now - lastTapAt < 30) return; // 防止 pointerdown 与 touchstart 重复触发
  lastTapAt = now;
  audio.unlock();
  engine.onTap();
};
if (window.PointerEvent) {
  canvas.addEventListener('pointerdown', triggerTap);
} else {
  canvas.addEventListener('touchstart', triggerTap, { passive: false });
  canvas.addEventListener('mousedown', triggerTap);
}

window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' || e.code === 'ArrowUp') {
    e.preventDefault();
    if (!engine.running && !startPanel.classList.contains('hidden')) {
      startNewRun();
    } else {
      audio.unlock();
      engine.onTap();
    }
  } else if (e.key === 'd' || e.key === 'D') {
    debugToggle.checked = !debugToggle.checked;
    engine.setDebugAnchors(debugToggle.checked);
  }
});

// 加载外部可灵美术资产（缺失则优雅降级为占位框）
SHOWCASE.best = getBestScore();
engine.setHero(CHARACTERS[SHOWCASE.heroIdx].id);
engine.init().then(({ loaded, total }) => {
  window.__assetState = { loaded, total };
  // 支持 ?autostart=1 直接开局（方便演示/录屏）
  if (new URLSearchParams(location.search).get('autostart') === '1') {
    startNewRun();
  }
  drawShowcase(); // 首屏橱窗
  // CTA 呼吸动画（首屏可见时）
  const tickShowcase = () => {
    if (!startPanel.classList.contains('hidden')) {
      drawShowcase();
      requestAnimationFrame(tickShowcase);
    }
  };
  requestAnimationFrame(tickShowcase);
});
