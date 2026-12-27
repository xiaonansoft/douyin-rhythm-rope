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
ctx.imageSmoothingEnabled = true;
ctx.imageSmoothingQuality = 'high';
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
  ghostTarget: { name: '东京·Kenji', score: 8 },
  scorePopAt: 0,         // 加分时 Q 弹缩放时间戳
  scoreShown: 0,
  popups: [],            // 飘字队列（PERFECT +1 / 极速双摇 +3 …）
  modePreview: 'normal',
};

// 全球超车城市表（与旧 HudOverlay 一致，去掉国旗 Emoji）
const GLOBAL_GHOSTS = [
  { name: '东京·Kenji',   score: 8 },
  { name: '首尔·Mina',    score: 16 },
  { name: '成都·阿杰',    score: 26 },
  { name: '巴黎·Lucas',   score: 38 },
  { name: '纽约·Chloe',   score: 52 },
  { name: '上海·电音手',  score: 70 },
  { name: '伦敦·Oliver',  score: 92 },
  { name: '台北·闪电脚',  score: 118 },
  { name: '柏林·Max',     score: 150 },
  { name: '全球榜首·神速', score: 220 },
];
function nextGhost(score) {
  for (const g of GLOBAL_GHOSTS) if (score < g.score) return g;
  return null;
}
UI.ghostTarget = nextGhost(0);

const engine = new RhythmRopeEngine(canvas, {
  onBeatCue: (info) => audio.playBeatCue(info),
  onModePreview: (mode) => { UI.modePreview = mode; },
  onStateChange: (snap) => {
    UI.state = snap;
    UI.ghostTarget = nextGhost(snap.score || 0);
  },
  onFeverChange: (active) => {
    if (active) { audio.playFeverStart(); store.vibrateShort(); }
  },
  onJudge: (ev) => {
    const now = performance.now();
    UI.judge = { ...ev, at: now };
    UI.scorePopAt = now;
    const labelMap = {
      PERFECT: `PERFECT +${ev.delta || 1}`,
      GREAT: `GREAT +${ev.delta || 1}`,
      CLOSE: `险些绊倒 +${ev.delta || 1}`,
      DOUBLE: `极速双摇 +${ev.delta || 3}`,
      FEINT: `鬼步神接 +${ev.delta || 5}`,
    };
    if (labelMap[ev.tag]) UI.popups.push({ text: labelMap[ev.tag], tag: ev.tag, at: now });
    // 超过当前目标城市 → 弹出超车 toast（取新分对应的下一个目标的上一个）
    const passedIdx = GLOBAL_GHOSTS.findIndex((g) => g.score <= (ev.score || 0));
    if (passedIdx >= 0 && UI._lastPassed !== passedIdx) {
      UI._lastPassed = passedIdx;
      UI.toast = { text: `已超越【${GLOBAL_GHOSTS[passedIdx].name}】！`, at: now };
    }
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

  // —— 顶部：粗圆体立体标题（8px 深棕红圆角描边 + 奶油白→浅黄渐变 + 立体底边投影） ——
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.font = '900 72px "PingFang SC","Hiragino Sans GB","Yuanti SC",system-ui,sans-serif';
  const titleY = 176;
  // ① 立体底边投影（向下偏移的深棕红厚底）
  ctx.fillStyle = '#5C2B29';
  for (let i = 10; i >= 4; i--) ctx.fillText('节奏跳绳王', W / 2, titleY + i);
  // ② 8px 深棕红圆角描边（stroke 取中心线，2×4 叠出 8px 视觉厚度）
  ctx.strokeStyle = '#5C2B29';
  ctx.lineWidth = 20;
  ctx.strokeText('节奏跳绳王', W / 2, titleY);
  ctx.lineWidth = 12;
  ctx.strokeText('节奏跳绳王', W / 2, titleY);
  // ③ 奶油白 → 浅黄垂直渐变填充
  const tg = ctx.createLinearGradient(0, titleY - 72, 0, titleY + 8);
  tg.addColorStop(0, '#FFFDF4');
  tg.addColorStop(0.55, '#FFF4C2');
  tg.addColorStop(1, '#FFD766');
  ctx.fillStyle = tg;
  ctx.fillText('节奏跳绳王', W / 2, titleY);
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

  // —— 左右切换箭头（内移至圆台两侧 x≈130 / x≈620，y≈740，避开蓝粉帐篷；热区 96x96） ——
  const arrowY = 740, R = 34;
  if (!isFeedPreview) {
    const drawArrow = (cx, dir) => {
      ctx.save();
      ctx.shadowColor = 'rgba(92,43,41,0.30)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 4;
      ctx.fillStyle = 'rgba(255,250,240,0.92)';
      ctx.beginPath(); ctx.arc(cx, arrowY, R, 0, Math.PI * 2); ctx.fill();
      ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
      ctx.strokeStyle = '#FF8A5C'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(cx, arrowY, R, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#D94B30';
      ctx.beginPath();
      const s = 13;
      if (dir < 0) { ctx.moveTo(cx + s * 0.6, arrowY - s); ctx.lineTo(cx - s * 0.7, arrowY); ctx.lineTo(cx + s * 0.6, arrowY + s); }
      else { ctx.moveTo(cx - s * 0.6, arrowY - s); ctx.lineTo(cx + s * 0.7, arrowY); ctx.lineTo(cx - s * 0.6, arrowY + s); }
      ctx.closePath(); ctx.fill();
      ctx.restore();
    };
    drawArrow(130, -1); drawArrow(620, 1);
    UI.hit.left = { x: 130 - 48, y: arrowY - 48, w: 96, h: 96 };
    UI.hit.right = { x: 620 - 48, y: arrowY - 48, w: 96, h: 96 };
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

  // —— 主按钮（非 Feed 态才绘制）：340x96，4px 奶油白外描边 + 8px 深珊瑚 3D 底座 + 呼吸缩放 ——
  if (!isFeedPreview) {
    const btnW = 340, btnH = 96, cx = W / 2, cy = 1140;
    const br = 0.5 + 0.5 * Math.sin(t * 2.6);
    const breathe = 1 + 0.02 * Math.sin(t * 2.6);          // 轻微呼吸缩放
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(breathe, breathe);
    const bx = -btnW / 2, by = -btnH / 2;
    if (unlocked) {
      // ① 深珊瑚 3D 立体底座（向下 8px）
      ctx.fillStyle = '#D94B30';
      rr(ctx, bx, by + 8, btnW, btnH, btnH / 2); ctx.fill();
      // ② 主面
      const bg = ctx.createLinearGradient(0, by, 0, by + btnH);
      bg.addColorStop(0, '#FFB27A'); bg.addColorStop(0.55, '#FF8B5C'); bg.addColorStop(1, '#FF6D4A');
      ctx.fillStyle = bg;
      rr(ctx, bx, by, btnW, btnH, btnH / 2); ctx.fill();
      // ③ 高光条
      ctx.fillStyle = 'rgba(255,255,255,0.30)';
      rr(ctx, bx + 26, by + 9, btnW - 52, 24, 12); ctx.fill();
      // ④ 4px 奶油白外描边
      ctx.strokeStyle = '#FFF6E6'; ctx.lineWidth = 4;
      rr(ctx, bx + 2, by + 2, btnW - 4, btnH - 4, (btnH - 4) / 2); ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.shadowColor = 'rgba(150,50,20,0.45)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 2;
      ctx.font = '900 42px "PingFang SC","Hiragino Sans GB",system-ui,sans-serif';
      ctx.fillText('开 跳 ！', 0, 2);
    } else {
      ctx.fillStyle = '#A99F96'; rr(ctx, bx, by + 8, btnW, btnH, btnH / 2); ctx.fill();
      ctx.fillStyle = '#CFC6BD'; rr(ctx, bx, by, btnW, btnH, btnH / 2); ctx.fill();
      ctx.strokeStyle = '#FFF6E6'; ctx.lineWidth = 4;
      rr(ctx, bx + 2, by + 2, btnW - 4, btnH - 4, (btnH - 4) / 2); ctx.stroke();
      ctx.fillStyle = '#5A4636'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = '800 26px "PingFang SC",system-ui,sans-serif';
      ctx.fillText(`单局满 ${ch.unlockScore} 分解锁`, 0, 2);
    }
    ctx.restore();
    UI.hit.play = { x: cx - btnW / 2 - 16, y: cy - btnH / 2 - 10, w: btnW + 32, h: btnH + 40 };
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
  // 脚下柔和径向软阴影
  engine.drawSoftShadow(ctx, x, y - 4, 58, 15, 0.9, 0.28);
}

// ───────────────────────── 游戏内 HUD（纯 Canvas，利用上方 35% 干净天空） ─────────────────────────
function drawHUD() {
  const st = UI.state || engine.getSnapshot();
  const now = performance.now();
  const cx = W / 2;
  const topY = safeTop + 14;

  // ── a) 顶部居中圆角半透明胶囊栏（宽约 660px）：左「距超越【东京·Kenji】还差 X 分」右「XX BPM」
  const barW = 660, barH = 50, barX = (W - barW) / 2, barY = topY;
  ctx.save();
  ctx.shadowColor = 'rgba(92,43,41,0.25)'; ctx.shadowBlur = 16; ctx.shadowOffsetY = 4;
  ctx.fillStyle = 'rgba(255,250,240,0.86)';
  rr(ctx, barX, barY, barW, barH, 25); ctx.fill();
  ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 2;
  rr(ctx, barX, barY, barW, barH, 25); ctx.stroke();

  // 左侧：距超越文本（随分数更新）
  const ghost = UI.ghostTarget;
  const ghostText = ghost
    ? `距超越【${ghost.name}】还差 ${Math.max(0, ghost.score - (st.score || 0))} 分`
    : '已登顶【全球榜首】！';
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.font = '800 22px "PingFang SC","Hiragino Sans GB",system-ui,sans-serif';
  ctx.fillStyle = '#5C2B29';
  ctx.fillText(ghostText, barX + 26, barY + barH / 2 + 1);

  // 右侧：明亮 BPM 胶囊
  const bpmText = `${Math.round(st.bpm || 92)} BPM`;
  ctx.font = '900 22px "PingFang SC","Hiragino Sans GB",system-ui,sans-serif';
  const bpmW = ctx.measureText(bpmText).width + 30;
  const bpmX = barX + barW - bpmW - 10, bpmY = barY + 7, bpmH = barH - 14;
  const beat = 0.5 + 0.5 * Math.sin(engine.phase * Math.PI * 2);
  ctx.fillStyle = `rgba(0, 196, 168, ${0.16 + beat * 0.18})`;
  rr(ctx, bpmX, bpmY, bpmW, bpmH, bpmH / 2); ctx.fill();
  ctx.fillStyle = '#00A693';
  ctx.textAlign = 'center';
  ctx.fillText(bpmText, bpmX + bpmW / 2, barY + barH / 2 + 1);

  // ── b) 胶囊栏下方紧贴：细长圆角 Fever 充能进度条（满格彩虹流光）
  const fx = barX + 16, fy = barY + barH + 8, fw = barW - 32, fh = 12;
  ctx.fillStyle = 'rgba(92,43,41,0.22)';
  rr(ctx, fx, fy, fw, fh, fh / 2); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 1.5;
  rr(ctx, fx - 1, fy - 1, fw + 2, fh + 2, fh / 2 + 1); ctx.stroke();

  const ratio = Math.max(0, Math.min(1, st.feverRatio || 0));
  const fillW = Math.max(0, fw * ratio);
  if (fillW > 2) {
    ctx.save();
    rr(ctx, fx, fy, fw, fh, fh / 2); ctx.clip();
    if (st.isFever || ratio >= 0.999) {
      // 满格 / Fever：彩虹流光（色相随时间滚动）
      const shift = (now / 1000) * 0.55 % 1;
      const g = ctx.createLinearGradient(fx - 220, 0, fx + fw + 220, 0);
      const cols = ['#FF5E7E', '#FFA552', '#FFE85C', '#4EE8A5', '#4CC9FF', '#B385FF', '#FF5E7E', '#FFA552', '#FFE85C', '#4EE8A5', '#4CC9FF', '#B385FF'];
      cols.forEach((c, i) => g.addColorStop(i / (cols.length - 1), c));
      ctx.fillStyle = g;
      const slide = ((now / 1000) * 160) % (fw + 220);
      rr(ctx, fx - slide, fy, fw + 220, fh, fh / 2); ctx.fill();
      // 流光高光扫过
      const hx = fx + ((now / 1000 * 300) % (fw + 60)) - 30;
      const hg = ctx.createLinearGradient(hx - 40, 0, hx + 40, 0);
      hg.addColorStop(0, 'rgba(255,255,255,0)'); hg.addColorStop(0.5, 'rgba(255,255,255,0.85)'); hg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = hg; ctx.fillRect(hx - 40, fy, 80, fh);
    } else {
      const g = ctx.createLinearGradient(fx, 0, fx + fw, 0);
      g.addColorStop(0, '#FFD166'); g.addColorStop(0.6, '#FF9F5C'); g.addColorStop(1, '#FF6B6B');
      ctx.fillStyle = g;
      rr(ctx, fx, fy, Math.max(fillW, fh), fh, fh / 2); ctx.fill();
      // 内部高光
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      rr(ctx, fx + 4, fy + 2, Math.max(fillW - 8, fh), fh * 0.38, fh * 0.2); ctx.fill();
    }
    ctx.restore();
  }
  ctx.restore();

  // ── c) 天空视觉中心（y ≈ 220）：超大分数 + 金色 COMBO + 弹性飘字
  const scoreY = 236 + safeTop * 0.6;
  const popT = Math.max(0, Math.min(1, (now - UI.scorePopAt) / 320));
  const popScale = 1 + 0.25 * (1 - popT) * (1 - popT);       // 1.25 → 1.0 Q 弹
  ctx.save();
  ctx.translate(cx, scoreY);
  ctx.scale(popScale, popScale);
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  ctx.font = '900 96px "PingFang SC","Hiragino Sans GB","Arial Rounded MT Bold",system-ui,sans-serif';
  ctx.lineJoin = 'round';
  // 底部立体投影（深棕红厚底）
  ctx.fillStyle = 'rgba(92,43,41,0.55)';
  ctx.fillText(String(st.score ?? 0), 0, 9);
  // 深棕红圆润描边（中心线 2×9 叠出厚描边）
  ctx.strokeStyle = '#5C2B29';
  ctx.lineWidth = 20;
  ctx.strokeText(String(st.score ?? 0), 0, 0);
  ctx.lineWidth = 12;
  ctx.strokeText(String(st.score ?? 0), 0, 0);
  // 白色填充
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(String(st.score ?? 0), 0, 0);
  ctx.restore();

  // 金色「X COMBO」
  if ((st.combo || 0) >= 1) {
    const comboText = `${st.combo} COMBO`;
    ctx.save();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '900 26px "PingFang SC","Hiragino Sans GB",system-ui,sans-serif';
    const cw = ctx.measureText(comboText).width + 44;
    const cy2 = scoreY + 46;
    ctx.fillStyle = 'rgba(92,43,41,0.42)';
    rr(ctx, cx - cw / 2, cy2 - 17 + 3, cw, 36, 18); ctx.fill();
    ctx.fillStyle = '#FFD166';
    rr(ctx, cx - cw / 2, cy2 - 17, cw, 36, 18); ctx.fill();
    ctx.strokeStyle = '#FFF6D8'; ctx.lineWidth = 2;
    rr(ctx, cx - cw / 2, cy2 - 17, cw, 36, 18); ctx.stroke();
    ctx.fillStyle = '#7A3E00';
    ctx.fillText(comboText, cx, cy2 + 2);
    ctx.restore();
  } else {
    // 无连击时的轻提示保持视觉高度稳定
  }

  // 弹性飘字（PERFECT +1 / 极速双摇 +3 …）—— 出现在分数下方
  const popColor = { PERFECT: '#19C8B2', GREAT: '#FFFFFF', CLOSE: '#FFB703', DOUBLE: '#FFB000', FEINT: '#A855F7' };
  const popBaseY = scoreY + 108;
  ctx.save();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  for (let i = UI.popups.length - 1; i >= 0; i--) {
    const pp = UI.popups[i];
    const age = (now - pp.at) / 1000;
    if (age > 0.9) { UI.popups.splice(i, 1); continue; }
    const k = age / 0.9;
    // 弹性缩放：先弹大再回落
    const s1 = k < 0.16 ? 0.5 + (k / 0.16) * 0.95 : 1.45 - (k - 0.16) / 0.84 * 0.45;
    ctx.save();
    ctx.globalAlpha = k < 0.7 ? 1 : Math.max(0, (1 - k) / 0.3);
    ctx.translate(cx, popBaseY - k * 34);
    ctx.scale(s1, s1);
    ctx.font = '900 34px "PingFang SC","Hiragino Sans GB",system-ui,sans-serif';
    ctx.strokeStyle = '#5C2B29'; ctx.lineWidth = 9;
    ctx.strokeText(pp.text, 0, 0);
    ctx.fillStyle = popColor[pp.tag] || '#FFFFFF';
    ctx.fillText(pp.text, 0, 0);
    ctx.restore();
  }
  ctx.restore();

  drawOvertakeToast();
}


function drawOvertakeToast() {
  const toast = UI.toast;
  if (!toast) return;
  const age = (performance.now() - toast.at) / 1000;
  if (age > 1.8) { UI.toast = null; return; }
  const y = safeTop + 430 + Math.min(1, age * 5) * 10;
  ctx.save();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '800 22px "PingFang SC","Hiragino Sans GB",system-ui,sans-serif';
  const w = ctx.measureText(toast.text).width + 44;
  ctx.fillStyle = 'rgba(0,245,212,0.92)';
  rr(ctx, W / 2 - w / 2, y - 22, w, 44, 22); ctx.fill();
  ctx.fillStyle = '#08121f';
  ctx.fillText(toast.text, W / 2, y + 1);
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
  UI.popups = [];
  UI.toast = null;
  UI._lastPassed = -1;
  UI.scorePopAt = 0;
  UI.ghostTarget = nextGhost(0);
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
