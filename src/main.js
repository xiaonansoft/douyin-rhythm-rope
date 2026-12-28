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
import { RhythmRopeEngine, ROPE_SKINS, GAME_CONFIG, CHARACTER_ROSTER, calcLogicalHeight, BGM_BPM, IDLE_POSE_FRAME, drawHeroIdle, idleShadowPulse } from './game/RhythmRopeEngine.js';
import { BeatAudioManager } from './audio/BeatAudioManager.js';
import { DouBridgeStore } from './platform/DouBridgeStore.js';

const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
ctx.imageSmoothingEnabled = true;
ctx.imageSmoothingQuality = 'medium';
const W = 750;
const runtime = null;
// 动态 1:1 逻辑视口：H 随屏幕实际宽高比动态计算（16:9→1334 / 19.5:9→约1633 / 20:9→1667，钳制 1280~1720）
let H = 1334;
function readDeviceSize() {
  let dw = 0, dh = 0;
  try {
    if (typeof window !== 'undefined') {
      dw = window.innerWidth || 0; dh = window.innerHeight || 0;
    }
  } catch (_) {}
  return { dw: dw || 390, dh: dh || 844 };
}
/** 同步动态逻辑高：写回全局 H + 画布缓冲 750xH + 引擎舞台锚点（boot / onResize / onLifecycle 调用） */
function syncLogicalHeight(dw, dh, rt) {
  const size = (rt && rt.deviceW) ? { dw: rt.deviceW, dh: rt.deviceH } : { dw: dw || readDeviceSize().dw, dh: dh || readDeviceSize().dh };
  const nextH = (rt && rt.logicalH) ? rt.logicalH : calcLogicalHeight(size.dw, size.dh);
  if (nextH === H) { try { engine && engine.setLogicalHeight(H); } catch (_) {} return false; }
  H = nextH;
  if (canvas.width !== W) canvas.width = W;
  if (canvas.height !== H) canvas.height = H;
  try { ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'medium'; } catch (_) {}
  try { engine && engine.setLogicalHeight(H); } catch (_) {}
  return true;
}
// 首帧前先按当前窗口宽高比设置一次画布尺寸
(function initViewport() {
  const { dw, dh } = readDeviceSize();
  H = calcLogicalHeight(dw, dh);
  canvas.width = W; canvas.height = H;
})();

const audio = new BeatAudioManager();
const store = new DouBridgeStore();
const params = new URLSearchParams(location.search);
const isFeedPreviewHost = params.get('feed') === '1' || (typeof window !== 'undefined' && window.__RR_FEED__ === true);
const isDetailHost = params.get('feed') === '0';   // 本地 QA 模拟详情页/正式选人橱窗（非 feed 预览）
let isFeedPreview = isDetailHost ? false : isFeedPreviewHost;

const SKIN_KEYS = Object.keys(ROPE_SKINS);
// 盲盒解锁顺序（与 DouBridgeStore.SKIN_UNLOCKS 一致）：大葱 10 / 拉面 25 / 闪充线 45 / 仿生光剑 65
const BLIND_BOX_SKINS = [
  { id: 'scallion', score: 10, tag: '【山东大葱】一葱甩出齐鲁风！', color: '#5CE07A' },
  { id: 'ramen',    score: 25, tag: '【兰州拉面】一根面甩出西北魂！', color: '#FFE699' },
  { id: 'cable',    score: 45, tag: '【120W 闪充线】充电五分钟，跳绳两小时！', color: '#FF5CA8' },
  { id: 'laser',    score: 65, tag: '【赛博光剑】嗡嗡嗡，全场最亮的崽！', color: '#38BDF8' },
];
const BLIND_BOX_CHARS = [
  { id: 'panda', score: 35, tag: '【国潮少女·桃桃】熊猫头套 + 国风战袍，潮到犯规！', color: '#2EC4B6' },
  { id: 'duck',  score: 75, tag: '【酷盖潮鸭·嘎嘎】街舞一开，全场跟着嘎！', color: '#FF9F1C' },
];
const SHUFFLE_DUCKS = [
  { id: 'duck', name: '酷盖街舞·潮鸭', score: 75, tag: '【酷盖潮鸭·嘎嘎】街舞一开，全场跟着嘎！', color: '#FF9F1C' },
];
const HASHTAG = '#节奏跳绳王';

/** 盲盒解锁进度：返回下一目标（武器/角色穿插），全部解锁返回 null */
function nextBlindGoal(score, inRun = false) {
  const cands = [];
  for (const b of BLIND_BOX_SKINS) {
    // inRun=true（局内顶栏）：同时过滤本局已达标项（score 已达其门槛），目标实时滚动到下一个盲盒
    if (inRun && b.score <= score) continue;
    if (!store.isSkinUnlocked(b.id)) cands.push({ kind: 'skin', id: b.id, name: (ROPE_SKINS[b.id] && ROPE_SKINS[b.id].name) || b.id, score: b.score, tag: b.tag, color: b.color });
  }
  for (const c of CHARACTER_ROSTER) {
    const us = c.unlockScore || 0;
    if (inRun && us > 0 && us <= score) continue;
    if (us > 0 && !isUnlocked(c.id)) {
      const extra = BLIND_BOX_CHARS.find((x) => x.id === c.id) || SHUFFLE_DUCKS[0];
      cands.push({ kind: 'char', id: c.id, name: c.name, score: us, tag: extra.tag, color: extra.color });
    }
  }
  cands.sort((a, b) => a.score - b.score);
  return cands[0] || null;
}
function skinIdsOn(score) { return SKIN_KEYS.filter((id) => id === 'classic' || store.isSkinUnlocked(id) || score >= (BLIND_BOX_SKINS.find((b) => b.id === id) || {}).score); }

/** 国民级趣味段位印章（按最高分 / 本局分档） */
function tierForScore(score) {
  if (score >= 120) return { name: '全国跳绳王', sub: '绳坛封神', color: '#FFD166', bg: 'rgba(90,58,6,0.82)' };
  if (score >= 75)  return { name: '甩面宗师',   sub: '机关枪手速', color: '#FF9F1C', bg: 'rgba(80,40,6,0.82)' };
  if (score >= 45)  return { name: '葱省节奏大师', sub: '山东大葱认证', color: '#5CE07A', bg: 'rgba(12,64,32,0.82)' };
  if (score >= 25)  return { name: '广场舞预备役', sub: '小区领舞指日可待', color: '#00F5D4', bg: 'rgba(0,60,55,0.82)' };
  return { name: '青铜手残党', sub: '先学会跳过去', color: '#FFE4B5', bg: 'rgba(70,40,20,0.82)' };
}

/** 扎心 / 装逼动态评语（结算卡与战报海报共用） */
function quipForScore(score, opts = {}) {
  const goal = nextBlindGoal(score);
  if (score <= 0) return '绳子：我刚起手，你怎么就躺了？';
  if (goal) {
    const gap = goal.score - score;
    if (gap >= 1 && gap <= 2) {
      return `就差 ${gap} 分开盲盒【${goal.name}】！这口气能忍？`;
    }
    if (gap > 2 && gap <= 6) return `再拿 ${gap} 分就能开盲盒【${goal.name}】！`;
  }
  // v0.1.4：首局 1~2 分也算「新纪录」，原文案「手速拉满」与低分明显矛盾 → 低分新纪录改鼓励语
  if (opts.isNewRecord) return score >= 20 ? '手速拉满，建议原地出道！' : '新纪录到手！找准「啪」一声再起跳更稳';
  if (opts.missed && opts.missed >= 2) return '连摔两下？绳子说你行你就行！';
  return '这评价，村口大爷听了都点头。';
}

/** 盲盒开箱动画 / 结算卡 状态机 */
const BOX_DURATION_MS = 850;   // 仪式动画：0~0.85s 掉落→抖动→金光→礼花炸开
// 盲盒特写总展示时长：0~0.85s 仪式动画，0.85~2.2s 清晰展示新武器/新潮玩 + 魔性梗标签（可点击继续）
const BOX_TOTAL_MS = 2200;
const BOX_TAP_MIN_MS = 850;    // 0.85s 后任意点击可直接切下一件盲盒或立即展开结算卡
function makeBoxItems(newlyUnlockedSkins = [], newlyUnlockedChars = [], score = 0) {
  const items = [];
  for (const id of newlyUnlockedChars || []) {
    const ch = CHARACTER_ROSTER.find((c) => c.id === id);
    const extra = BLIND_BOX_CHARS.find((x) => x.id === id) || SHUFFLE_DUCKS.find((x) => x.id === id) || { tag: `【${ch ? ch.name : id}】解锁新潮玩！`, color: '#FF9F1C' };
    items.push({ kind: 'char', id, name: ch ? ch.name : id, tag: extra.tag, color: extra.color });
  }
  for (const id of newlyUnlockedSkins || []) {
    const b = BLIND_BOX_SKINS.find((x) => x.id === id);
    if (!b) continue;
    items.push({ kind: 'skin', id, name: ROPE_SKINS[id] ? ROPE_SKINS[id].name : id, tag: b.tag, color: b.color });
  }
  return items;
}

// 真机 safeTop（抖音顶部作者栏/关闭胶囊占位，iPhone 约 147px）；测试/调试可用 window.__RR_SAFE_TOP__ 注入
let safeTop = (typeof window !== 'undefined' && typeof window.__RR_SAFE_TOP__ === 'number') ? window.__RR_SAFE_TOP__ : 0;

// ── 局内追逐目标：全部盲盒解锁后改为国民段位冲刺（无假外文人名）──
const TIER_LADDER = [
  { score: 25,  name: '广场舞预备役' },
  { score: 45,  name: '葱省节奏大师' },
  { score: 75,  name: '甩面宗师' },
  { score: 120, name: '全国跳绳王' },
];

/** 顶栏/局内追逐目标：返回 { kind:'box'|'tier', ... } —— 盲盒解锁实况优先，全解锁后切段位冲刺 */
function hudChaseGoal(curScore) {
  const g = nextBlindGoal(curScore, true);   // inRun：过滤本局已达标项，避免卡死「还差 0 分」
  if (g) {
    return { kind: g.kind, id: g.id, name: g.name, score: g.score, need: Math.max(0, g.score - curScore), goal: g };
  }
  // 全部盲盒已解锁：冲刺下一段国民段位
  const tierNow = tierForScore(curScore);
  const next = TIER_LADDER.find((t) => t.score > curScore) || null;
  if (next) return { kind: 'tier', name: next.name, score: next.score, need: Math.max(0, next.score - curScore), curTier: tierNow };
  return { kind: 'max', name: '全国跳绳王', score: curScore, need: 0, curTier: tierNow };
}

const UI = {
  scene: 'showcase', // showcase | playing | gameover
  charIdx: 0,
  skinIdx: 0,
  best: 0,
  isNewRecord: false,
  lastRun: { score: 0, bpm: 104, maxCombo: 0, heroId: 'girl', skinKey: 'classic' },
  newlyUnlocked: [],
  unlockAt: 0,
  hit: {},
  state: null,
  reachedBoxes: [],
  toast: null,
  scorePopAt: 0,
  comboPopAt: 0,
  popups: [],
  modePreview: 'normal',
  posterAt: 0,
  posterToastShown: false,
  pressed: null,
  box: null,           // 盲盒开箱动画状态 { items, idx, at, opened }
  boxPending: null,    // 420ms 摔倒动画期间暂存的盲盒物品（进入 gameover 时才建 UI.box）
  gameoverTimer: null,
  gameoverDelay: 0,    // 结算入场延迟（先播放 420ms 摔倒动画再进 gameover）
  showcaseToast: null, // 首屏皮肤胶囊点击提示 { text, at }
  showcaseShakeAt: 0,  // 首屏皮肤胶囊轻晃
  boxBanner: null,     // 局内顶栏「已达成盲盒」流光提示 { name, at }
  missedCount: 0,
  attractSkinToast: null,
  shakeAt: 0,          // 未解锁按钮点击轻晃提示时间戳
  charSwitchAt: 0,     // 切人弹入动效起始时间戳
  charSwitchDir: 0,
};

const engine = new RhythmRopeEngine(canvas, {
  getBgmTime: () => audio.getBgmCurrentTime(),
  onSpeedupPreview: () => {
    UI.toast = { text: `♪ 准备提速 · 下 1 跳进入 ${BGM_BPM} BPM`, at: performance.now(), tone: 'preview' };
  },
  onMainBeat: () => {
    UI.toast = { text: `♪ 进入主节拍 · ${BGM_BPM} BPM！`, at: performance.now(), tone: 'gold' };
  },
  onAttractSkin: (skinKey) => {
    UI.attractSkinToast = { skinKey, at: performance.now() };
  },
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

    // 盲盒达标瞬间：本局第一次达到某盲盒分数 → 顶栏金青流光「★ 已达成盲盒【xxx】！本局结束立即开箱！」+ 彩带
    const curScore = ev.score || 0;
    const reachedIds = Array.isArray(UI.reachedBoxes) ? UI.reachedBoxes : [];
    const newHit = [];
    for (const b of BLIND_BOX_SKINS) {
      if (b.score > 0 && curScore >= b.score && !store.isSkinUnlocked(b.id) && !store.hasOpenedBox('skin:' + b.id) && !reachedIds.includes(b.id)) newHit.push({ id: b.id, name: ROPE_SKINS[b.id] ? ROPE_SKINS[b.id].name : b.id, score: b.score });
    }
    for (const c of CHARACTER_ROSTER) {
      if ((c.unlockScore || 0) > 0 && curScore >= c.unlockScore && !isUnlocked(c.id) && !store.hasOpenedBox('char:' + c.id) && !reachedIds.includes(c.id)) newHit.push({ id: c.id, name: c.name, score: c.unlockScore });
    }
    if (newHit.length) {
      UI.reachedBoxes = [...reachedIds, ...newHit.map((h) => h.id)];
      const h0 = newHit[0];
      UI.boxBanner = { name: h0.name, score: h0.score, at: now };
      UI.toast = { text: isFeedPreview ? `★ 已解锁盲盒【${h0.name}】！进完整版开箱！` : `★ 已达成盲盒【${h0.name}】！本局结束立即开箱！`, at: now, tone: 'gold' };
      audio.playOvertake();
      engine.spawnConfetti(22);
      store.vibrateShort();
    }
    audio.playJudge(ev);
    if (ev.tag === 'PERFECT' || ev.tag === 'DOUBLE' || ev.tag === 'FEINT') {
      store.vibrateShort();
    }
  },
  onGameOver: ({ score, bpm, maxCombo, missed }) => {
    UI.lastRun = { score, bpm, maxCombo: maxCombo || 0, missed: missed || UI.missedCount || 0, heroId: engine.heroId || 'girl', skinKey: engine.skinKey || 'classic' };
    UI.missedCount = 0;
    audio.stopBgm();
    audio.playTrip();
    store.vibrateLong();
    const { best, newlyUnlocked, newlyUnlockedSkins, isNewRecord } = store.submitScore(score, CHARACTER_ROSTER);
    UI.best = best;
    UI.newlyUnlocked = newlyUnlocked;
    UI.newlyUnlockedSkins = newlyUnlockedSkins || [];
    UI.isNewRecord = isNewRecord && score > 0;
    UI.unlockAt = performance.now();
    UI.hit.posterBack = null; UI.hit.posterShare = null; UI.hit.feedShareCta = null;
    const boxItems = makeBoxItems(UI.newlyUnlockedSkins, UI.newlyUnlocked, score).filter((it) => !store.hasOpenedBox(it.kind + ':' + it.id));
    // v0.1.4 Feed 合规：Feed 内禁止业务弹窗/浮层（container.md §3.4），盲盒开箱仪式（全屏压暗 + 点击继续）留到详情页：
    //   Feed 局只在结算卡内联展示「解锁了 X」，箱子记入 UI.feedBoxPending，用户经平台主按钮进入详情时再开箱。
    const feedRun = Boolean(isFeedPreview);
    if (feedRun && boxItems.length) {
      const prev = UI.feedBoxPending || [];
      UI.feedBoxPending = prev.concat(boxItems.filter((it) => !prev.some((p) => p.kind === it.kind && p.id === it.id)));
    }
    let ceremonyItems = feedRun ? [] : boxItems;
    // v0.1.4：详情态结算时，把 Feed 局遗留、尚未消费的待开箱队列一并合入开箱仪式（去重），杜绝预解锁丢失
    if (!feedRun && UI.feedBoxPending && UI.feedBoxPending.length) {
      const pending = UI.feedBoxPending.filter((it) => !store.hasOpenedBox(it.kind + ':' + it.id));
      UI.feedBoxPending = null;
      for (const p of pending) {
        if (!ceremonyItems.some((c) => c.kind === p.kind && c.id === p.id)) ceremonyItems.push(p);
      }
    }
    // 阶段二：盲盒开箱（新武器>新角色）。时序：
    //   绊倒 → 420ms 播放角色摔倒动画 → 切 gameover 并「此刻」设置 UI.box.at → 2200ms 盲盒特写（0.85s 仪式 + 展示标签）→ 结算卡
    const delayMs = 420;
    UI.boxPending = ceremonyItems.length ? { items: ceremonyItems } : null;
    UI.boxEquip = ceremonyItems.length ? { kind: ceremonyItems[0].kind, id: ceremonyItems[0].id, name: ceremonyItems[0].name } : null;
    if (ceremonyItems.length) {
      store.markBoxOpened(ceremonyItems.map((it) => it.kind + ':' + it.id));
    } else if (newlyUnlocked.length || UI.newlyUnlockedSkins.length || UI.isNewRecord) {
      engine.spawnConfetti(34);
    }
    UI.gameoverDelay = delayMs;
    UI.gameoverTimer = setTimeout(() => {
      UI.boxPending = null;
      if (engine.running) return;          // 已被复活/重开打断
      UI.scene = 'gameover';
      if (ceremonyItems.length) {
        // 关键：盲盒计时从进入 gameover 的这一刻开始（不能记在绊倒瞬间）
        UI.box = { items: ceremonyItems, idx: 0, at: performance.now(), opened: [] };
        audio.playOvertake && audio.playOvertake();
        engine.spawnConfetti(38);
      }
    }, delayMs);
  },
});

window.__rr = { engine, UI, store, audio, hudChaseGoal, nextBlindGoal, currentSkinKey, unlockedSkinKeys, tierForScore, quipForScore, IDLE_POSE_FRAME, drawHeroIdle, idleShadowPulse };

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
function unlockedSkinKeys() {
  const list = SKIN_KEYS.filter((id) => id === 'classic' || store.isSkinUnlocked(id));
  return list.length ? list : ['classic'];
}
function currentSkinKey() {
  const list = unlockedSkinKeys();
  return list[((UI.skinIdx % list.length) + list.length) % list.length];
}
function skinUnlockScore(id) {
  const b = BLIND_BOX_SKINS.find((x) => x.id === id);
  return b ? b.score : 0;
}
function isSkinUnlockedNow(id) { return id === 'classic' || store.isSkinUnlocked(id); }
function isUnlocked(id) { return store.isUnlocked(id); }

/** 动态舞台锚点（全部基于实时 H）：圆台 groundY = round(H*0.648)，其余相对圆台等比偏移 */
function stage() {
  const groundY = Math.round(H * 0.648);
  const s = groundY / 865;      // 16:9 基准比例（1334*0.648≈865）
  return {
    groundY, s,
    heroX: GAME_CONFIG.anchors.heroX || W / 2,
    heroScale: GAME_CONFIG.anchors.heroScale || 0.74,
    turnerScale: GAME_CONFIG.anchors.turnerScale || 0.62,
    // 首屏橱窗（基于圆台）
    arrowY: groundY - 125,                       // 16:9: 740
    nameY: groundY + 26,                         // 16:9: 891(≈890)
    skinY: groundY + (isUnlocked(currentChar().id) ? 108 : 122),   // 16:9: 973/987
    playY: Math.min(H - 125, groundY + 272),     // 16:9: min(1209,1137)=1137（按钮微调居圆台下方）
    // 海报（相对 H 底部对齐）
    posterHeroY: H - 386,                        // 16:9: 948
    posterCapY: H - 370,                         // 16:9: 964
    posterTopicY: H - 300,                       // 16:9: 1034
    posterBtnY: H - 256,                         // 16:9: 1078
    posterTouchY: H - 86,                        // 16:9: 1248
  };
}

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
  const stg = stage();
  // Feed 静默诱饵：背景/柴犬/主角已由引擎 attractMode 渲染，这里只叠主引导胶囊
  if (isFeedPreview && engine.attractMode) {
    drawAttractCta(now);
    return;
  }
  const bgImg = (UI.isNewRecord && engine.assets.images.bgStageFever) ? engine.assets.images.bgStageFever : engine.assets.images.bgStage;
  if (bgImg) engine.drawBgCover(ctx, bgImg, W, H);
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
  const arrowY = stg.arrowY, R = 40;   // 视觉半径 40（iPhone 上视觉直径约 42pt，贴近 Apple HIG 44pt 下限）
  if (!isFeedPreview) {
    const drawArrow = (cx, dir) => {
      const prArrow = pressScale(dir < 0 ? 'left' : 'right');
      ctx.save();
      if (prArrow !== 1) {
        ctx.translate(cx, arrowY);
        ctx.scale(prArrow, prArrow);
        ctx.translate(-cx, -arrowY);
      }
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
    UI.hit.left = { x: 16, y: arrowY - 96, w: 212, h: 192 };
    UI.hit.right = { x: 522, y: arrowY - 96, w: 212, h: 192 };
  } else {
    UI.hit.left = null; UI.hit.right = null;
  }

  // 角色名牌胶囊
  ctx.save();
  ctx.font = '800 26px "PingFang SC",system-ui,sans-serif';
  const tw = ctx.measureText(ch.name).width;
  const extraLock = unlocked ? 0 : 30;
  const bw = Math.max(244, tw + 68 + extraLock), bh = 52, bx = (W - bw) / 2, by = stg.nameY;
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

  // 跳绳款式盲盒胶囊：点击切换已解锁款式；全部已解锁时循环，未解锁时指向盲盒进度
  if (!isFeedPreview) {
    const sKey = currentSkinKey();
    const sCfg = ROPE_SKINS[sKey];
    const unlockedSkinCount = unlockedSkinKeys().length;
    const nextBoxSkin = BLIND_BOX_SKINS.find((b) => !store.isSkinUnlocked(b.id));
    // 只有 classic 时明确告知下一个盲盒目标，去掉误导性的 ▶ 箭头
    const nextBoxName = nextBoxSkin ? ((ROPE_SKINS[nextBoxSkin.id] && ROPE_SKINS[nextBoxSkin.id].name) || nextBoxSkin.id) : '';
    const skinText = unlockedSkinCount <= 1 && nextBoxSkin
      ? `跳绳：${sCfg.name} · ${nextBoxSkin.score}分解锁${nextBoxSkin.id === 'scallion' ? '大葱' : nextBoxName}`
      : `跳绳：${sCfg.name}  ▶`;

    // 盲盒解锁进度条（顶部纪录胶囊下方）：距开盲盒【山东大葱】还差 3 分！
    {
      const goal = nextBlindGoal(Math.max(UI.best || 0, 0));
      const tip = goal
        ? (goal.kind === 'skin' ? `距开盲盒【${goal.name}】还差 ${Math.max(0, goal.score - (UI.best || 0))} 分！` : `距解锁【${goal.name}】还差 ${Math.max(0, goal.score - (UI.best || 0))} 分！`)
        : `已解锁全部皮肤 · 冲刺【${tierForScore(UI.best || 0).name}】`;
      ctx.save();
      ctx.font = '800 19px "PingFang SC",system-ui,sans-serif';
      const tipW = Math.min(W - 40, Math.max(200, ctx.measureText(tip).width + 48));
      const tipY = py + pillH + 8;
      ctx.fillStyle = 'rgba(30, 20, 40, 0.72)';
      rr(ctx, (W - tipW) / 2, tipY, tipW, 34, 17); ctx.fill();
      ctx.fillStyle = '#FFE9A8';
      drawCenteredText(ctx, tip, W / 2, tipY + 17);
      ctx.restore();
    }
    ctx.save();
    ctx.font = '800 24px "PingFang SC",system-ui,sans-serif';
    const twS = ctx.measureText(skinText).width;
    // 圆点(16) + 间距(12) + 文字 作为整体居中组，胶囊与内容不再错位
    const groupW = 16 + 12 + twS;
    const sw = Math.max(276, groupW + 56);
    const sh = 58, sx = (W - sw) / 2, sy = stg.skinY;
    const prSkin = pressScale('skin');
    if (prSkin !== 1) {
      ctx.translate(sx + sw / 2, sy + sh / 2);
      ctx.scale(prSkin, prSkin);
      ctx.translate(-(sx + sw / 2), -(sy + sh / 2));
    }
    // 点击胶囊（仅经典绳时）轻晃提示
    if (UI.showcaseShakeAt) {
      const sAge = performance.now() - UI.showcaseShakeAt;
      if (sAge < 260) {
        ctx.translate(Math.sin(sAge / 260 * Math.PI * 5) * 8 * (1 - sAge / 260), 0);
      } else UI.showcaseShakeAt = 0;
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
    // 轻提示气泡（点击胶囊后 2.2s 内显示）
    if (UI.showcaseToast) {
      const sAge = performance.now() - UI.showcaseToast.at;
      if (sAge > 2400) UI.showcaseToast = null;
      else {
        const a = sAge < 2000 ? 1 : Math.max(0, (2400 - sAge) / 400);
        ctx.save();
        ctx.globalAlpha = a;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.font = '800 21px "PingFang SC",system-ui,sans-serif';
        const txt = UI.showcaseToast.text;
        const tbw = Math.min(W - 36, ctx.measureText(txt).width + 56);
        const tby = sy - 36;   // 胶囊上方（避免在未解锁角色态压到下方开跳按钮上沿）
        ctx.translate(W / 2, tby);
        const pk = 0.9 + 0.1 * Math.min(1, sAge / 160);
        ctx.scale(pk, pk);
        ctx.fillStyle = 'rgba(20, 14, 34, 0.86)';
        rr(ctx, -tbw / 2, -22, tbw, 44, 22); ctx.fill();
        ctx.strokeStyle = 'rgba(255, 214, 102, 0.95)'; ctx.lineWidth = 2.5;
        rr(ctx, -tbw / 2, -22, tbw, 44, 22); ctx.stroke();
        ctx.fillStyle = '#FFE9A8';
        drawCenteredText(ctx, txt, 0, 0, tbw - 28);
        ctx.restore();
      }
    }
  } else {
    UI.hit.skin = null;
  }

  // 底部 3D 潮玩主按钮
  if (!isFeedPreview) {
    const btnW = 352, btnH = 98, cx = W / 2, cy = stg.playY;   // 动态：min(H-125, groundY+272)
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
    // 拇指友好热区：覆盖按钮视觉区 + 下方直到屏幕底部安全边（最小 200 高，绝不向上盖住左右箭头）
    const playTop = unlocked ? cy - 76 : cy - 62;
    UI.hit.play = { x: cx - 245, y: playTop, w: 490, h: Math.min(280, Math.max(196, H - playTop - 12)) };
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
  // 脚底稳稳钉死在 groundY+6（绝不上下浮空）；阴影稳稳贴在圆台 groundY+2，仅半径随呼吸微幅联动
  const y = A.groundY + 6;
  const shadowPulse = idleShadowPulse(t);

  engine.drawSoftShadow(ctx, x, A.groundY + 2, 58 * shadowPulse, 15 * shadowPulse, 0.9, 0.28);

  if (has) {
    const s = sp[`${ch.id}_idle`];
    const fw = s.fw || 384, fh = s.fh || 384;
    // 锁定最稳站姿单帧（IDLE_POSE_FRAME），60fps 脚底锚点呼吸 + 轻盈微摇；切人时叠加轻滑弹入
    const frameIdx = IDLE_POSE_FRAME[ch.id] || 0;
    // 剪影与立绘走同一套呼吸缩放；切人轻滑弹入时脚底锚点整体平移到 x + slideX
    // 未解锁剪影：命中预烘焙整条 strip（多帧条带，按 frames 裁单帧）；未就绪走单帧离屏画布 sc（仅 1 帧，绝不能按 8 帧裁）
    let srcImg, srcFrames, srcFrameIdx;
    if (unlocked) {
      srcImg = s.img; srcFrames = s.frames || 8; srcFrameIdx = frameIdx;
    } else {
      const strip = engine.assets.getBakedSilhouette ? engine.assets.getBakedSilhouette(`${ch.id}_idle`) : null;
      if (strip) {
        srcImg = strip; srcFrames = s.frames || 8; srcFrameIdx = frameIdx;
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
        srcImg = sc; srcFrames = 1; srcFrameIdx = 0;
      }
    }
    drawHeroIdle(ctx, srcImg, t, x + slideX, y, scale, { frames: srcFrames, fw, fh, frameIdx: srcFrameIdx });
  } else {
    drawThemeSilhouette(ctx, x, y + 40, 1.0, ch.theme, !unlocked);
  }
}

// ───────────────────────── Feed 静默诱饵覆盖层 ─────────────────────────
/** 引擎 attractMode 渲染后：极淡顶部/底部渐变 + 当前轮播武器小角标 */
function drawAttractOverlay(now) {
  ctx.save();
  ctx.fillStyle = '#000000';
  const tg = ctx.createLinearGradient(0, 0, 0, 260);
  tg.addColorStop(0, 'rgba(8,10,22,0.42)'); tg.addColorStop(1, 'rgba(8,10,22,0)');
  ctx.fillStyle = tg; ctx.fillRect(0, 0, W, 260);
  ctx.fillStyle = '#000000';
  const bg2 = ctx.createLinearGradient(0, H - 340, 0, H);
  bg2.addColorStop(0, 'rgba(8,10,22,0)'); bg2.addColorStop(1, 'rgba(8,10,22,0.62)');
  ctx.fillStyle = bg2; ctx.fillRect(0, H - 340, W, 340);
  ctx.restore();

  // 顶部立体主标题（紧凑排布在 safeTop 下方，0.5 秒钩住路人）
  const sk = engine.skinKey;
  const sc = ROPE_SKINS[sk] || ROPE_SKINS.classic;
  const topBase = safeTop + 96;
  ctx.save();
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.font = '900 54px "PingFang SC","Hiragino Sans GB","Yuanti SC",system-ui,sans-serif';
  ctx.fillStyle = '#2A1418';
  for (let i = 7; i >= 3; i--) ctx.fillText('节奏跳绳王', W / 2, topBase + i);
  ctx.strokeStyle = '#2A1418'; ctx.lineWidth = 14;
  ctx.strokeText('节奏跳绳王', W / 2, topBase);
  const tg2 = ctx.createLinearGradient(0, topBase - 54, 0, topBase + 8);
  tg2.addColorStop(0, '#FFFDF4'); tg2.addColorStop(0.55, '#FFF0B8'); tg2.addColorStop(1, '#FFD166');
  ctx.fillStyle = '#000000';
  ctx.fillStyle = tg2;
  ctx.fillText('节奏跳绳王', W / 2, topBase);
  ctx.restore();

  // 副胶囊：★ 魔性武器演示：山东大葱（绿点 + 武器名随轮播切换）
  ctx.save();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '900 24px "PingFang SC",system-ui,sans-serif';
  const label = `★ 魔性武器演示：${sc.name}`;
  const lw = ctx.measureText(label).width + 64;
  const ly = topBase + 34;
  ctx.fillStyle = 'rgba(20, 14, 34, 0.78)';
  rr(ctx, (W - lw) / 2, ly - 21, lw, 42, 21); ctx.fill();
  ctx.strokeStyle = sc.color || '#FFD166'; ctx.lineWidth = 3;
  rr(ctx, (W - lw) / 2, ly - 21, lw, 42, 21); ctx.stroke();
  ctx.fillStyle = '#FFFDF5';
  drawCenteredText(ctx, label, W / 2, ly);
  ctx.restore();
}

/** 呼吸主引导胶囊：点一下 · 跟拍跳绳（纯矢量手势图标，零 Emoji 豆腐块） */
function drawAttractCta(now) {
  const pulse = 1 + 0.028 * Math.sin(now * 0.0045);
  const text = '点一下 · 跟拍跳绳';
  const cy0 = H - 150;
  ctx.save();
  ctx.translate(W / 2, cy0);
  ctx.scale(pulse, pulse);
  ctx.font = '900 31px "PingFang SC","Hiragino Sans GB",system-ui,sans-serif';
  const tw = ctx.measureText(text).width;
  const iconW = 46, gap = 14;
  const totalW = iconW + gap + tw;
  const bw = totalW + 72, bh = 84;
  // 胶囊底（暖橙 3D 圆角）
  ctx.fillStyle = 'rgba(60, 24, 10, 0.36)';
  rr(ctx, -bw / 2, -bh / 2 + 8, bw, bh, bh / 2); ctx.fill();
  const g = ctx.createLinearGradient(0, -bh / 2, 0, bh / 2);
  g.addColorStop(0, '#FFB27A'); g.addColorStop(1, '#FF6D4A');
  ctx.fillStyle = '#000000';
  ctx.fillStyle = g;
  rr(ctx, -bw / 2, -bh / 2, bw, bh, bh / 2); ctx.fill();
  ctx.strokeStyle = '#FFF6E6'; ctx.lineWidth = 4;
  rr(ctx, -bw / 2 + 2, -bh / 2 + 2, bw - 4, bh - 4, (bh - 4) / 2); ctx.stroke();
  // 矢量手指点击图标（圆头 + 向上指的小手）
  const gx = -totalW / 2;
  ctx.fillStyle = '#FFFDF5';
  ctx.beginPath(); ctx.arc(gx + 20, 4, 17, 0, Math.PI * 2); ctx.fill();
  ctx.fillRect(gx + 13, -24, 14, 26);
  ctx.strokeStyle = '#D94B30'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(gx + 20, 4, 17, 0, Math.PI * 2); ctx.stroke();
  // 点击波纹
  const rk = (now % 1200) / 1200;
  ctx.strokeStyle = `rgba(255,255,255,${0.75 * (1 - rk)})`;
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(gx + 20, -6, 18 + rk * 16, 0, Math.PI * 2); ctx.stroke();
  // 文字
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(150,50,20,0.42)';
  drawCenteredText(ctx, text, gx + iconW + gap + tw / 2, 3);
  ctx.fillStyle = '#FFFFFF';
  drawCenteredText(ctx, text, gx + iconW + gap + tw / 2, 0);
  ctx.restore();
  UI.hit.play = { x: 0, y: 0, w: W, h: H };
}

// ───────────────────────── 局内高爽感纯 Canvas HUD ─────────────────────────
function drawAudioToggle(now) {
  // 主工程 H5：保留左上角自绘静音开关（抖音小站容器内由 runtime.isDy 隐藏，这里 runtime 恒为 null）
  if (runtime) { UI.hit.audioToggle = null; return; }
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

  // ── 1) 顶部盲盒解锁进度胶囊栏（真实奖励进度；全解锁后切段位冲刺）+ 达标瞬间金青流光
  const curScore = st.score || 0;
  const goal = hudChaseGoal(curScore);              // { kind:'skin'|'char'|'tier'|'max', name, score, need }
  const almostThere = goal.kind !== 'max' && goal.need > 0 && goal.need <= 3;
  const reachedNow = Boolean(UI.boxBanner) && (now - UI.boxBanner.at) / 1000 <= 1.5;
  if (UI.boxBanner && (now - UI.boxBanner.at) / 1000 > 1.5) UI.boxBanner = null;
  const overtakeToast = UI.toast;
  const toastAge = overtakeToast ? (now - overtakeToast.at) / 1000 : 99;
  const showOvertake = reachedNow || (toastAge >= 0 && toastAge <= 1.5 && overtakeToast && overtakeToast.tone === 'gold');
  if (UI.toast && toastAge > 1.5) UI.toast = null;
  const showPreview = Boolean(UI.toast) && UI.toast.tone === 'preview' && (now - UI.toast.at) / 1000 <= 2.2;

  const barPulse = (almostThere || showOvertake) ? 1 + 0.018 * Math.sin(now * 0.018) : 1;
  const pulse = showPreview ? 1 + 0.03 * Math.sin(now * 0.022) : barPulse;

  const barW = 668, barH = 52, barX = (W - barW) / 2, barY = topY;
  ctx.save();
  ctx.translate(cx, barY + barH / 2);
  ctx.scale(pulse, pulse);
  ctx.translate(-cx, -(barY + barH / 2));

  // 胶囊下的柔和投影
  ctx.fillStyle = '#000000';
  const bsg = ctx.createLinearGradient(0, barY + barH - 8, 0, barY + barH + 16);
  bsg.addColorStop(0, 'rgba(92,43,41,0.20)'); bsg.addColorStop(1, 'rgba(92,43,41,0)');
  ctx.fillStyle = '#000000';
  ctx.fillStyle = bsg;
  rr(ctx, barX + 10, barY + barH - 8, barW - 20, 22, 11); ctx.fill();

  if (showOvertake) {
    // 达标瞬间：顶栏金→青流光底
    ctx.fillStyle = '#000000';
    const og = ctx.createLinearGradient(barX, 0, barX + barW, 0);
    og.addColorStop(0, '#FFE27A'); og.addColorStop(0.5, '#00E8D0'); og.addColorStop(1, '#38BDF8');
    ctx.fillStyle = '#000000';
    ctx.fillStyle = og;
    rr(ctx, barX, barY, barW, barH, 26); ctx.fill();
  } else if (showPreview) {
    ctx.fillStyle = 'rgba(0, 245, 212, 0.94)';
    rr(ctx, barX, barY, barW, barH, 26); ctx.fill();
  } else if (almostThere) {
    ctx.fillStyle = 'rgba(255, 244, 214, 0.95)';
    rr(ctx, barX, barY, barW, barH, 26); ctx.fill();
  } else {
    ctx.fillStyle = 'rgba(255, 250, 240, 0.88)';
    rr(ctx, barX, barY, barW, barH, 26); ctx.fill();
  }

  // 进度内衬（本段进度 = (curScore - prevGoalScore)/(goal.score - prevGoalScore)）
  if (goal.kind !== 'max' && !showOvertake && !showPreview) {
    let prevScore = 0;
    for (const b of BLIND_BOX_SKINS) if (store.isSkinUnlocked(b.id)) prevScore = Math.max(prevScore, b.score);
    for (const c of CHARACTER_ROSTER) if ((c.unlockScore || 0) <= 75 && isUnlocked(c.id) && c.unlockScore <= goal.score) prevScore = Math.max(prevScore, c.unlockScore || 0);
    // 本局已达标项也纳入段起点：进度条从 0% 重新向下一目标蓄满
    for (const b of BLIND_BOX_SKINS) if (b.score <= curScore && b.score < goal.score) prevScore = Math.max(prevScore, b.score);
    for (const c of CHARACTER_ROSTER) { const us = c.unlockScore || 0; if (us <= curScore && us > 0 && us < goal.score) prevScore = Math.max(prevScore, us); }
    if (prevScore > goal.score) prevScore = 0;
    const prog = Math.max(0, Math.min(1, (curScore - prevScore) / Math.max(1, goal.score - prevScore)));
    if (prog > 0.02) {
      const wProg = Math.max(10, barW * prog);
      rr(ctx, barX + 2, barY + 2, wProg - 4, barH - 4, 24);
      ctx.fillStyle = almostThere ? 'rgba(255, 168, 76, 0.28)' : 'rgba(0, 210, 180, 0.14)';
      ctx.fill();
    }
  }

  ctx.strokeStyle = showOvertake ? 'rgba(255,255,255,0.95)' : showPreview ? '#FFFFFF' : almostThere ? '#FF8A3D' : 'rgba(255,255,255,0.88)';
  ctx.lineWidth = (almostThere || showOvertake) ? 3 : 2;
  rr(ctx, barX, barY, barW, barH, 26); ctx.stroke();

  // 右侧 BPM 胶囊几何先行计算
  const bpmText = `${Math.round(st.bpm || 104)} BPM`;
  ctx.font = '900 21px "PingFang SC","Hiragino Sans GB",system-ui,sans-serif';
  const bpmW = ctx.measureText(bpmText).width + 28;
  const bpmX = barX + barW - bpmW - 10, bpmY = barY + 7, bpmH = barH - 14;

  let ghostText;
  if (showOvertake) {
    ghostText = UI.boxBanner ? (isFeedPreview ? `★ 已解锁盲盒【${UI.boxBanner.name}】！进完整版开箱！` : `★ 已达成盲盒【${UI.boxBanner.name}】！本局结束立即开箱！`) : `★ ${overtakeToast ? overtakeToast.text : ''}`;
  } else if (showPreview) {
    ghostText = UI.toast.text;
  } else if (goal.kind === 'tier') {
    ghostText = almostThere ? `★ 再拿 ${goal.need} 分晋升【${goal.name}】！` : `距晋升【${goal.name}】还差 ${goal.need} 分`;
  } else if (goal.kind === 'max') {
    ghostText = '★ 已解锁全部盲盒 · 全国跳绳王就是你！';
  } else if (goal.kind === 'skin') {
    ghostText = almostThere ? `★ 距开盲盒【${goal.name}】还差 ${goal.need} 分！` : `距开盲盒【${goal.name}】还差 ${goal.need} 分`;
  } else {
    ghostText = almostThere ? `★ 再拿 ${goal.need} 分解锁【${goal.name}】！` : `距解锁【${goal.name}】还差 ${goal.need} 分`;
  }
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.font = '800 22px "PingFang SC","Hiragino Sans GB",system-ui,sans-serif';
  ctx.fillStyle = showOvertake ? '#2A1418' : showPreview ? '#053B38' : almostThere ? '#C83E1D' : '#5C2B29';
  ctx.fillText(ghostText, barX + 24, barY + barH / 2 + 1, bpmX - barX - 34);

  // 右侧 BPM 节拍脉冲胶囊绘制
  const beat = 0.5 + 0.5 * Math.sin(engine.phase * Math.PI * 2);
  ctx.fillStyle = st.isFever ? `rgba(0, 245, 212, ${0.28 + beat * 0.25})` : `rgba(0, 196, 168, ${0.16 + beat * 0.18})`;
  rr(ctx, bpmX, bpmY, bpmW, bpmH, bpmH / 2); ctx.fill();
  ctx.fillStyle = '#008F7E';
  drawCenteredText(ctx, bpmText, bpmX + bpmW / 2, barY + barH / 2);
  ctx.restore();

  // ── 2) Fever 能量槽（满格变彩虹流光 + 护盾在线提示）
  // v0.1.4：Feed 合规局不进 Fever（无狂点/倍率），能量槽与连击徽章一并隐藏，只留分数（=跳了几下）
  const feedRun = Boolean(engine.feedSafe);
  const fx = barX + 16, fy = barY + barH + 8, fw = barW - 32, fh = 13;
  ctx.save();
  if (!feedRun) {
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
  }   // !feedRun
  ctx.restore();

  // ── 3) 天空视觉中心：超大号 Q 弹分数 + 随连击升温的 COMBO 徽章
  // 真机 safeTop≈147：分数下移但有上限（不压主角），连击在 scoreY+42、横幅在 scoreY+94
  // 锚定在 Fever 能量槽底边（fy + fh）下方 88px：弹跳峰值字顶也不压槽
  const scoreY = Math.min(H * 0.26, Math.max(242, fy + fh + 86));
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
  if (combo >= 1 && !feedRun) {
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

/** 盲盒推进：idx 递增展示下一件（重新 2200ms 计时），全部展示完则收起并放出结算卡；返回是否还有下一件 */
function advanceBlindBox(now) {
  const box = UI.box;
  if (!box) return false;
  if (box.idx + 1 < box.items.length) {
    box.idx += 1;
    box.at = now;
    engine.spawnConfetti(24);
    return true;
  }
  // 全部开完：底部主按钮「立即装备再战」默认装备最后开出的一件（或第一件）
  const first = box.items[0];
  UI.boxEquip = first ? { kind: first.kind, id: first.id, name: first.name } : null;
  UI.box = null;
  engine.spawnConfetti(20);
  return false;
}

// ───────────────────────── 盲盒开箱特写（0~0.85s：掉落→抖动→礼花炸开；0.85~2.2s 展示+标签+点击继续） ─────────────────────────
function drawBlindBox(now) {
  const box = UI.box;
  if (!box) return;
  const item = box.items[box.idx % box.items.length];
  const age = Math.max(0, now - box.at);
  const tAnim = Math.min(1, age / BOX_DURATION_MS);       // 0~0.85s 仪式动画进度
  const t = tAnim;                                         // 动画曲线取值同前
  const showK = Math.max(0, Math.min(1, (age - BOX_TAP_MIN_MS) / 160));   // 展示阶段淡入
  const cx = W / 2, cy = H * 0.42;
  const eased = 1 - Math.pow(1 - t, 3);

  // 半透明压暗背景
  ctx.save();
  ctx.fillStyle = 'rgba(9,12,22,0.72)';
  ctx.fillRect(0, 0, W, H);
  ctx.restore();

  // 1) 盲盒掉落：0~22% 从上方掉落 + 弹性落地
  const dropK = Math.min(1, t / 0.22);
  const dropY = t < 0.22 ? -220 * (1 - Math.pow(dropK, 2)) + 36 * Math.sin(dropK * Math.PI) : 0;
  // 2) 高频抖动：22%~55% 左右抖动（±12px，频率 34Hz）
  const shakeAmp = t >= 0.22 && t < 0.58 ? 12 * (1 - (t - 0.22) / 0.36) : 0;
  const shakeX = shakeAmp * Math.sin(age / 1000 * 34 * Math.PI * 2);
  const shakeRot = shakeAmp * 0.012 * Math.sin(age / 1000 * 29 * Math.PI * 2 + 0.6);

  // 金光射线（0.2s 起渐亮）
  const rayA = Math.min(1, Math.max(0, (t - 0.16) / 0.2));
  if (rayA > 0) {
    ctx.save();
    ctx.translate(cx, cy); ctx.rotate(age / 1000 * 1.6);
    for (let i = 0; i < 12; i++) {
      ctx.rotate(Math.PI / 6);
      const g = ctx.createLinearGradient(0, 0, 0, -H * 0.45);
      g.addColorStop(0, `rgba(255, 226, 122, ${0.55 * rayA})`);
      g.addColorStop(1, 'rgba(255, 226, 122, 0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(-16, -60); ctx.lineTo(16, -60); ctx.lineTo(0, -H * 0.45); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }

  // 礼花开箱瞬间（t>=0.58）粒子爆开
  const burst = Math.max(0, (t - 0.58) / 0.42);
  if (burst > 0) {
    const n = 26;
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2 + i * 0.37;
      const dist = 80 + (1 - Math.pow(1 - burst, 2)) * (240 + (i % 5) * 30);
      const px = cx + Math.cos(ang) * dist;
      const py = cy + Math.sin(ang) * dist - burst * 60;
      const a = Math.max(0, 1 - burst);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.fillStyle = ['#FFD166', '#FF5E7E', '#00F5D4', '#38BDF8', '#C77DFF'][i % 5];
      ctx.translate(px, py);
      ctx.rotate(ang + burst * 6);
      rr(ctx, -7, -4, 14, 8, 2); ctx.fill();
      ctx.restore();
    }
  }

  // 3) 盲盒本体（3D 立体小盒，抖动 + 开盖）；开盖展示阶段（t>=0.58）本体渐隐到 0.22，突出新物品
  const openK = Math.min(1, Math.max(0, (t - 0.50) / 0.18));
  const fadeK = Math.min(1, Math.max(0, (t - 0.58) / 0.16));
  const bodyAlpha = 0.22 + 0.78 * (1 - fadeK);
  ctx.save();
  ctx.globalAlpha = bodyAlpha;
  const boxW = 180, boxH = 150;
  const bx = cx - boxW / 2 + shakeX, by = cy - boxH / 2 + dropY + 20;
  ctx.save();
  ctx.translate(cx, cy + dropY); ctx.rotate(shakeRot); ctx.translate(-cx, -(cy + dropY));
  // 盒身
  ctx.fillStyle = '#B93A2A';
  rr(ctx, bx, by + 18, boxW, boxH, 26); ctx.fill();
  const bg = ctx.createLinearGradient(0, by, 0, by + boxH);
  bg.addColorStop(0, '#FF8E6A'); bg.addColorStop(1, '#FF5A3C');
  ctx.fillStyle = bg;
  rr(ctx, bx, by, boxW, boxH, 26); ctx.fill();
  ctx.strokeStyle = '#FFF6E6'; ctx.lineWidth = 5;
  rr(ctx, bx + 3, by + 3, boxW - 6, boxH - 6, 24); ctx.stroke();
  // 蝴蝶结丝带
  ctx.fillStyle = '#FFD166';
  rr(ctx, cx - 16 + shakeX, by + 4, 32, boxH - 8, 8); ctx.fill();
  rr(ctx, bx + 4, by + boxH / 2 - 12, boxW - 8, 24, 8); ctx.fill();
  // 盒盖（开箱时向上弹起翻飞）
  ctx.save();
  ctx.translate(cx + shakeX, by - 6);
  ctx.rotate(-openK * 0.55);
  ctx.translate(0, -openK * 64);
  ctx.fillStyle = '#FFB27A';
  rr(ctx, -boxW / 2 - 8, -26, boxW + 16, 42, 16); ctx.fill();
  ctx.strokeStyle = '#FFF6E6'; ctx.lineWidth = 4;
  rr(ctx, -boxW / 2 - 6, -24, boxW + 12, 38, 14); ctx.stroke();
  ctx.fillStyle = '#FFD166';
  ctx.beginPath(); ctx.ellipse(-26, -34, 20, 13, -0.5, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(26, -34, 20, 13, 0.5, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  ctx.restore();
  ctx.restore();   // bodyAlpha 保存层

  // 4) 开箱后展示新武器/新潮玩 + 魔性梗标签
  if (openK > 0.2) {
    const popK = Math.min(1, (t - 0.56) / 0.2);
    const popBase = 0.6 + 0.4 * (1 - Math.pow(1 - popK, 2));
    const sc = popBase + 0.04 * Math.sin(now * 0.02);
    ctx.save();
    ctx.translate(cx, cy - 112);
    ctx.scale(sc, sc);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    // 新武器：画一条小身材质粒子（或角色小头像）
    if (item.kind === 'char') {
      const spr = engine.assets.sprites[`${item.id}_idle`];
      if (spr && spr.img) {
        // 静态待机单帧 + 脚底锚点呼吸微摇（不再按 12 FPS 切 8 帧鬼畜）
        const s2 = 0.62;
        drawHeroIdle(ctx, spr.img, now / 1000, 0, 0, s2, { frames: spr.frames || 8, fw: 384, fh: 384, frameIdx: IDLE_POSE_FRAME[item.id] || 0, sx: 1 / popBase, sy: 1 / popBase, footRatio: 0.9 });
      } else {
        ctx.fillStyle = item.color; ctx.beginPath(); ctx.arc(0, -80, 64, 0, Math.PI * 2); ctx.fill();
      }
    } else {
      // 武器：根据 skin 颜色画一段发光绳
      const col = item.color || '#FFD166';
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 26;
      ctx.beginPath(); ctx.arc(0, -30, 96, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
      ctx.strokeStyle = col; ctx.lineWidth = 16;
      ctx.beginPath(); ctx.arc(0, -30, 96, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
      ctx.fillStyle = '#FFD166'; ctx.beginPath(); ctx.arc(0, -126, 16, 0, Math.PI * 2); ctx.fill();
    }
    // 名称
    ctx.font = '900 46px "PingFang SC",system-ui,sans-serif';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#2A1418'; ctx.lineWidth = 12;
    ctx.strokeText(item.name, 0, 112);
    ctx.fillStyle = '#FFF4C2';
    ctx.fillText(item.name, 0, 112);
    ctx.restore();
  }

  // 5) 底部魔性梗标签
  if (openK > 0.35) {
    const lk = Math.min(1, (t - 0.62) / 0.2);
    ctx.save();
    ctx.globalAlpha = lk;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '900 27px "PingFang SC",system-ui,sans-serif';
    const lw = Math.min(W - 40, ctx.measureText(item.tag).width + 64);
    const ly = cy + 210;
    ctx.fillStyle = 'rgba(255, 214, 102, 0.96)';
    rr(ctx, cx - lw / 2, ly - 26, lw, 52, 26); ctx.fill();
    ctx.strokeStyle = '#FFF6E6'; ctx.lineWidth = 3;
    rr(ctx, cx - lw / 2, ly - 26, lw, 52, 26); ctx.stroke();
    ctx.fillStyle = '#5A3A06';
    drawCenteredText(ctx, item.tag, cx, ly, lw - 30);
    ctx.restore();
  }

  // 顶部小标题：已开出 + 连开进度（单局连开多件时显示 2/3）
  if (showK > 0) {
    ctx.save();
    ctx.globalAlpha = showK;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '900 26px "PingFang SC",system-ui,sans-serif';
    ctx.fillStyle = 'rgba(16, 10, 28, 0.92)';
    const hd = `★ 已开盲盒 · ${item.kind === 'char' ? '新潮玩' : '新武器'}${box.items.length > 1 ? ` ${box.idx + 1}/${box.items.length}` : ''}`;
    const hw = ctx.measureText(hd).width + 56;
    const hy = Math.max(safeTop + 56, 110);
    rr(ctx, cx - hw / 2, hy - 24, hw, 48, 24); ctx.fill();
    ctx.strokeStyle = item.color || '#FFD166'; ctx.lineWidth = 3.5;
    rr(ctx, cx - hw / 2, hy - 24, hw, 48, 24); ctx.stroke();
    ctx.fillStyle = '#FFFDF5';
    drawCenteredText(ctx, hd, cx, hy);
    ctx.restore();
  }

  // 展示阶段：底部「点击继续」提示（呼吸箭头，0.85s 后点击任意处切下一件 / 展开结算卡）
  if (showK > 0) {
    const isLast = box.idx + 1 >= box.items.length;
    const hint = isLast ? '点击继续 · 查看战报' : `点击继续 · 再开 1 个`;
    ctx.save();
    ctx.globalAlpha = showK;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '900 28px "PingFang SC",system-ui,sans-serif';
    const hw2 = ctx.measureText(hint).width + 70;
    const hy2 = H - 118 + 3 * Math.sin(age / 1000 * 6);
    ctx.fillStyle = 'rgba(16, 10, 28, 0.92)';
    rr(ctx, cx - hw2 / 2, hy2 - 28, hw2, 56, 28); ctx.fill();
    ctx.strokeStyle = '#FFD166'; ctx.lineWidth = 3.5;
    rr(ctx, cx - hw2 / 2, hy2 - 28, hw2, 56, 28); ctx.stroke();
    ctx.fillStyle = '#FFE27A';
    drawCenteredText(ctx, hint, cx, hy2);
    ctx.restore();
  }
}

// ───────────────────────── 结算战报（3D 潮玩礼券卡 + 盲盒进度 + 段位印章） ─────────────────────────
function drawGameOver(now) {
  // 盲盒特写显示期间（0~BOX_TOTAL_MS）不叠画结算卡；之后照常绘制
  const opening = UI.box && (now - UI.box.at) < BOX_DURATION_MS;
  if (UI.box && (now - UI.box.at) < BOX_TOTAL_MS) return;
  ctx.save();
  ctx.fillStyle = 'rgba(9,12,22,0.64)';
  ctx.fillRect(0, 0, W, H);
  ctx.restore();

  // ── 3D 潮玩盲盒礼券风结算卡 ──
  // 卡高：有解锁横幅(新角色/新皮肤) 728，否则 628；顶边至少留 safeTop+24
  const hasUnlockBanner = Boolean(UI.newlyUnlocked?.length || UI.newlyUnlockedSkins?.length);
  const hasBoxEquip = !isFeedPreview && Boolean(UI.boxEquip);   // Feed 结算主按钮恒「立 刻 再 战」，不出现点了却不装备的「立即装备再战」
  const cardW = 610, cardH = hasUnlockBanner ? 728 : 628, cx = (W - cardW) / 2, cy = Math.max(safeTop + 24, (H - cardH) / 2);
  const chNow = CHARACTER_ROSTER.find((c) => c.id === (UI.lastRun && UI.lastRun.heroId)) || CHARACTER_ROSTER[UI.charIdx % CHARACTER_ROSTER.length];
  const themeCol = chNow.theme || '#FF7EB3';
  ctx.save();
  // 卡片投影：底部错位半透明块（避免 shadowBlur）
  ctx.fillStyle = 'rgba(0,0,0,0.32)';
  rr(ctx, cx + 8, cy + 14, cardW - 16, cardH - 6, 44); ctx.fill();
  // 泡泡玛特盲盒礼券风：奶油纸底 + #4A2B29 粗巧克力描边
  ctx.fillStyle = '#FFF7EC';
  rr(ctx, cx, cy, cardW, cardH, 40); ctx.fill();
  // 斜纹波普顶栏（角色主题色 + 白色斜条纹，圆角用路径本身裁出，不用 ctx.clip）
  {
    const bx0 = cx + 5, by0 = cy + 5, bw0 = cardW - 10, bh0 = 132, rad0 = 34;
    // 半透明斜条纹：只铺在中心安全条带（bx0+rad0 .. bx0+bw0-rad0 水平范围，y=by0..by0+bh0），上下端用圆角胶囊收口
    rr(ctx, bx0, by0, bw0, bh0, rad0);
    ctx.fillStyle = themeCol; ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    // 平行四边形条纹（统一 x 安全区 [bx0+rad0 .. bx0+bw0-rad0]，上下留圆角内缩，不越出圆角）
    const iX0 = bx0 + rad0, iX1 = bx0 + bw0 - rad0;
    const iY0 = by0 + 14, iY1 = by0 + bh0 - 14;
    const slant = 12;
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    for (let sx2 = iX0 - 40; sx2 < iX1 + 40; sx2 += 48) {
      const t0 = Math.max(iX0, sx2), t1 = Math.min(iX1, sx2 + 20);
      const b0 = Math.max(iX0, sx2 - slant), b1 = Math.min(iX1, sx2 + 20 - slant);
      if (t1 <= t0 && b1 <= b0) continue;
      // 生成裁剪到安全矩形的凸多边形：顶部线段 [t0,t1] @ iY0 与底部线段 [b0,b1] @ iY1
      ctx.beginPath();
      ctx.moveTo(t0, iY0); ctx.lineTo(t1, iY0); ctx.lineTo(b1, iY1); ctx.lineTo(b0, iY1); ctx.closePath();
      ctx.fill();
    }
  }
  // 暖金内边框
  ctx.strokeStyle = 'rgba(214,160,70,0.85)'; ctx.lineWidth = 3;
  rr(ctx, cx + 14, cy + 14, cardW - 28, cardH - 28, 30); ctx.stroke();
  // 粗巧克力外描边
  ctx.strokeStyle = '#4A2B29'; ctx.lineWidth = 8;
  rr(ctx, cx, cy, cardW, cardH, 40); ctx.stroke();
  ctx.restore();

  const { score, maxCombo } = UI.lastRun || { score: 0, maxCombo: 0 };
  // ── 顶部：3D 角色半身探头立绘（高分/破纪录示开心 idle，低分/失误示眩晕 trip） ──
  {
    const showDizzy = (score <= 6) || ((UI.lastRun && UI.lastRun.missed) || 0) >= 2;
    const sp = engine.assets.sprites;
    const happy = sp[`${chNow.id}_idle`];
    const dizzy = sp[`${chNow.id}_trip`] || happy;
    const spr = showDizzy ? dizzy : happy;
    const peekX = cx + cardW - 104, peekY = cy + 120;
    const bob = Math.sin(now * 0.006) * 4;
    ctx.save();
    // 3D 圆形探头底座（主题色圆盘 + 巧克力描边）
    ctx.fillStyle = 'rgba(74,43,41,0.28)';
    ctx.beginPath(); ctx.arc(peekX + 3, peekY + 12, 72, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = themeCol;
    ctx.beginPath(); ctx.arc(peekX, peekY + 6, 72, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#4A2B29'; ctx.lineWidth = 7;
    ctx.beginPath(); ctx.arc(peekX, peekY + 6, 72, 0, Math.PI * 2); ctx.stroke();
    if (spr && spr.img) {
      const fw = 384, fh = 384, s2 = 0.54;
      const fr = spr.frames || 8;
      // 开心态：锁定 idle 最稳单帧 + 柔和呼吸（不再 12 FPS 切帧闪烁）
      // 眩晕态：定格在 trip 最后一帧（fi = fr - 1），仅柔和左右微晃 ±0.05rad，不再 10 FPS 反复摔倒复活
      const fi = showDizzy ? (dizzy === happy ? (IDLE_POSE_FRAME[chNow.id] || 0) : (fr - 1)) : (IDLE_POSE_FRAME[chNow.id] || 0);
      const ts = now / 1000;
      const bobNow = Math.sin(now * 0.003) * 2.5;
      const breathK = 1 + 0.022 * Math.sin(ts * 2.6);
      const dizzRot = showDizzy ? 0.05 * Math.sin(ts * 3.2) : 0;
      // 圆形头像：离屏画布 + destination-in 圆形遮罩（不使用 ctx.clip，兼容抖音原生 2D）
      try {
        const d2 = 134;
        const oc = drawGameOver._peekCanvas || (drawGameOver._peekCanvas = document.createElement('canvas'));
        if (oc.width !== d2) { oc.width = d2; oc.height = d2; }
        const ox = oc.getContext('2d');
        ox.clearRect(0, 0, d2, d2);
        ox.imageSmoothingEnabled = true; ox.imageSmoothingQuality = 'medium';
        // 立绘帧中人物位于画面中下部：按脚底锚点对齐圆盘下沿，让头肩探头露出
        const drawW = fw * s2 * (d2 / 134) * breathK, drawH = fh * s2 * (d2 / 134) * breathK;
        // 以圆盘中下方脚底锚点为轴心：眩晕态整体轻晃，开心态随呼吸/轻微 bob 起伏
        ox.save();
        ox.translate(d2 / 2, d2 / 2 + 6);
        ox.rotate(dizzRot);
        ox.drawImage(spr.img, fi * fw, 0, fw, fh, -drawW / 2, -drawH * 0.545 - 6, drawW, drawH);
        ox.restore();
        ox.globalCompositeOperation = 'destination-in';
        ox.beginPath(); ox.arc(d2 / 2, d2 / 2 + 6, 67, 0, Math.PI * 2); ox.fillStyle = '#000'; ox.fill();
        ox.globalCompositeOperation = 'source-over';
        ctx.drawImage(oc, peekX - d2 / 2, peekY + 6 - d2 / 2 + (showDizzy ? 0 : bobNow));
      } catch (_) {}
    } else {
      ctx.fillStyle = '#FFF';
      ctx.beginPath(); ctx.arc(peekX, peekY + 6 + bob, 34, 0, Math.PI * 2); ctx.fill();
    }
    // 眩晕小星星（低分/失误时绕头）
    if (showDizzy) {
      ctx.fillStyle = '#FFD166';
      ctx.font = '900 26px "PingFang SC",system-ui,sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (let i = 0; i < 3; i++) {
        const a = now / 400 + i * 2.1;
        ctx.fillText('★', peekX + Math.cos(a) * 52, peekY - 60 + Math.sin(a) * 14);
      }
    }
    ctx.restore();
  }

  let y = cy + 56;
  ctx.save();

  // 顶栏文字（左对齐波普风 + 破纪录徽章）
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.font = '900 34px "PingFang SC",system-ui,sans-serif';
  ctx.fillStyle = '#FFFDF5';
  ctx.fillText(UI.isNewRecord ? '★ 新纪录战报' : '潮玩战报', cx + 40, y + 26);
  if (UI.isNewRecord) {
    ctx.font = '900 22px "PingFang SC",system-ui,sans-serif';
    ctx.fillStyle = '#FFE27A';
    ctx.fillText('NEW!', cx + 150, y + 62);
  }

  // 段位印章（圆角章，旋转 -6°）
  {
    const tier = tierForScore(score);
    ctx.save();
    // 印章（高 34）挂在顶栏右侧、探头头像左上方，与下方 cy+250 的 92px 大分数彻底拉开间距
    ctx.translate(cx + cardW - 256, cy + 78);
    ctx.rotate(-0.08);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '900 20px "PingFang SC",system-ui,sans-serif';
    const tw = ctx.measureText(tier.name).width + 34;
    ctx.fillStyle = '#FFFDF5';
    rr(ctx, -tw / 2, -17, tw, 34, 17); ctx.fill();
    ctx.strokeStyle = '#4A2B29'; ctx.lineWidth = 3.5;
    rr(ctx, -tw / 2, -17, tw, 34, 17); ctx.stroke();
    ctx.fillStyle = themeCol;
    drawCenteredText(ctx, tier.name, 0, 1);
    ctx.restore();
  }

  // ── 核心分数区（居中大数字，位于顶栏下方） ──
  y = cy + 250;
  ctx.textAlign = 'center';
  ctx.font = '900 92px "PingFang SC","Hiragino Sans GB",system-ui,sans-serif';
  const sg = ctx.createLinearGradient(0, y - 74, 0, y + 12);
  sg.addColorStop(0, '#FFB27A'); sg.addColorStop(0.6, '#FF7A4A'); sg.addColorStop(1, '#E8452C');
  ctx.fillStyle = '#000000';
  ctx.fillStyle = sg;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#4A2B29'; ctx.lineWidth = 11;
  ctx.strokeText(String(score), W / 2, y);
  ctx.fillText(String(score), W / 2, y);
  ctx.font = '900 24px "PingFang SC",system-ui,sans-serif';
  ctx.fillStyle = '#4A2B29';
  ctx.textAlign = 'left';
  // 大数字实际墨迹宽：用首尾字符墨迹框估算（对齐到数字右侧 +12 间距），避免与 '2' 叠字
  { const nw = String(score).length; const numW = Math.max(60, nw * 54); ctx.fillText('分', W / 2 + numW * 0.5 + 16, y); }
  ctx.textAlign = 'center';

  // 吐槽句（扎心/装逼动态评语）
  ctx.textAlign = 'center';
  y += 40;
  ctx.font = '900 24px "PingFang SC",system-ui,sans-serif';
  const quip = quipForScore(score, { isNewRecord: UI.isNewRecord, missed: (UI.lastRun && UI.lastRun.missed) || 0 });
  ctx.fillStyle = '#C83E1D';
  ctx.fillText(quip, W / 2, y, cardW - 60);

  // 数据行
  y += 32;
  ctx.font = '700 20px "PingFang SC",system-ui,sans-serif';
  ctx.fillStyle = '#6B5546';
  // v0.1.4：去掉「超越全球 X% 玩家」——该百分比由公式捏造、无真实榜单数据支撑，存在虚假宣传/审核风险；只展示真实战绩
  ctx.fillText(`最长连跳 ${maxCombo || 0} 下 · 历史最佳 ${UI.best} 分`, W / 2, y, cardW - 44);

  // ── 真实盲盒解锁进度条 ──
  {
    const goal = nextBlindGoal(Math.max(UI.best || 0, score));
    const prevScore = (() => {
      // 当前进度段起点：所有已解锁目标里最大分数
      let prev = 0;
      for (const b of BLIND_BOX_SKINS) if (store.isSkinUnlocked(b.id)) prev = Math.max(prev, b.score);
      for (const c of CHARACTER_ROSTER) if ((c.unlockScore || 0) <= 75 && isUnlocked(c.id)) prev = Math.max(prev, c.unlockScore || 0);
      if (score < prev) prev = 0;
      return prev;
    })();
    const curBest = Math.max(UI.best || 0, score);
    const target = goal ? goal.score : Math.max(curBest, 120);
    const prog = goal ? Math.max(0, Math.min(1, (curBest - prevScore) / Math.max(1, target - prevScore))) : 1;
    const bw = cardW - 88, bx0 = cx + 44, by0 = y + 8, bh = 44;
    ctx.fillStyle = 'rgba(74,43,41,0.10)';
    rr(ctx, bx0, by0, bw, bh, 23); ctx.fill();
    if (prog > 0.02) {
      const fillW = Math.max(46, bw * prog);
      const pg = ctx.createLinearGradient(bx0, 0, bx0 + bw, 0);
      pg.addColorStop(0, themeCol); pg.addColorStop(1, '#FFD166');
      ctx.fillStyle = pg;
      rr(ctx, bx0, by0, fillW, bh, 23); ctx.fill();
    }
    ctx.strokeStyle = '#4A2B29'; ctx.lineWidth = 3;
    rr(ctx, bx0, by0, bw, bh, 23); ctx.stroke();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '900 22px "PingFang SC",system-ui,sans-serif';
    const barText = goal
      ? (goal.kind === 'skin'
        ? `★ 距开盲盒【${goal.name}】还差 ${Math.max(0, goal.score - curBest)} 分！`
        : `★ 距解锁【${goal.name}】还差 ${Math.max(0, goal.score - curBest)} 分！`)
      : `★ 已解锁全部盲盒 · 冲刺【${tierForScore(Math.max(curBest, 0)).name}】`;
    ctx.fillStyle = '#FFFDF5';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(74,43,41,0.85)'; ctx.lineWidth = 5;
    ctx.strokeText(barText, cx + cardW / 2, by0 + bh / 2 + 1, bw - 26);
    ctx.fillStyle = '#FFFDF5';
    ctx.fillText(barText, cx + cardW / 2, by0 + bh / 2 + 1, bw - 26);
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'center';
    y = by0 + bh;
  }

  // 新解锁提示横幅
  if (UI.newlyUnlocked && UI.newlyUnlocked.length || (UI.newlyUnlockedSkins && UI.newlyUnlockedSkins.length)) {
    const names = [];
    for (const id of UI.newlyUnlocked || []) { const c = CHARACTER_ROSTER.find((x) => x.id === id); if (c) names.push(c.name); }
    for (const id of UI.newlyUnlockedSkins || []) { if (ROPE_SKINS[id]) names.push(ROPE_SKINS[id].name); }
    const pop = 0.9 + 0.1 * Math.min(1, (now - (UI.unlockAt || 0)) / 420);
    const bw2 = 480, bh2 = 46, bx2 = (W - bw2) / 2, by2 = y + 12;
    // v0.1.4：Feed 局盲盒留到详情页开箱 → 文案提示「进入完整版开箱」（画布内状态，非弹窗）
    const feedBox = isFeedPreview && UI.feedBoxPending && UI.feedBoxPending.length;
    const unlockText = feedBox ? `★ 解锁盲盒：${names.join(' / ')} · 进完整版开箱` : `★ 本局开出：${names.join(' / ')}！`;
    ctx.save();
    ctx.translate(W / 2, by2 + bh2 / 2); ctx.scale(pop, pop); ctx.translate(-W / 2, -(by2 + bh2 / 2));
    ctx.fillStyle = 'rgba(255,214,102,0.96)';
    rr(ctx, bx2, by2, bw2, bh2, 23); ctx.fill();
    ctx.strokeStyle = '#4A2B29'; ctx.lineWidth = 3;
    rr(ctx, bx2, by2, bw2, bh2, 23); ctx.stroke();
    ctx.fillStyle = '#5A3A06';
    ctx.font = '900 22px "PingFang SC",system-ui,sans-serif';
    drawCenteredText(ctx, unlockText, W / 2, by2 + bh2 / 2, bw2 - 28);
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
  drawBtn(cx + 44, btnY, 522, 84, hasBoxEquip ? '立即装备再战' : '立 刻 再 战', true, 'restart');
  const row2Y = btnY + 114;
  if (isFeedPreview) {
    // v0.1.4 Feed 合规：Feed 结算只保留「立刻再战」一个内容按钮；换人/换绳/海报等深度玩法由平台主按钮进详情页
    ctx.save();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '800 22px "PingFang SC",system-ui,sans-serif';
    ctx.fillStyle = 'rgba(90,70,54,0.86)';
    drawCenteredText(ctx, '换人 · 换绳 · 开盲盒 · 晒战报 → 进入完整版', W / 2, row2Y + 41, 522);
    ctx.restore();
    UI.hit.restart = { x: cx + 6, y: btnY - 32, w: 598, h: 135 };
    UI.hit.switchChar = null; UI.hit.sharePoster = null; UI.hit.shareBadge = null;
    ctx.restore();
    return;
  }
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
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = sg2;                 // 顶栏青→粉霓虹渐变描边（必须用 strokeStyle，不是 fillStyle）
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
  UI.hit.feedShareCta = null;
  // v0.1.4：删除原生轻提示与 Feed 态「去详情页评论区晒分」原生悬浮按钮（见 DySiteRuntime 合规收口说明）；
  //   海报只在详情页可达，底部画布内已有「截屏分享」文案。
  // 主工程 H5：记录即将触发渲染，真机外环境提供分享/保存按钮
  if (typeof window !== 'undefined' && window.__rrPosterHint === undefined) window.__rrPosterHint = true;
  if (score >= 0) { /* 纯荣誉展示，无奖励绑定 */ }
}

function exitPoster() {
  UI.scene = 'gameover';
  UI.hit.posterBack = null;
  UI.hit.posterShare = null;
  UI.hit.feedShareCta = null;
  UI.h5Sharing = false;
}

function drawPoster(now) {
  if (isFeedPreview) { drawFeedPoster(now); return; }
  const { score, maxCombo } = UI.lastRun || { score: 0, maxCombo: 0 };
  const hot = UI.isNewRecord || score >= 35;
  const bgP = (hot && engine.assets.images.bgStageFever) ? engine.assets.images.bgStageFever : engine.assets.images.bgStage;
  const cx = W / 2;
  const stg = stage();

  // 背景舞台（cover 铺满 750xH）
  if (bgP) engine.drawBgCover(ctx, bgP, W, H);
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

  // 荣誉段位印章（国民级趣味段位，高 48，圆角 24，顶边 rankY；宽度按完整带星文本测）
  const tierP = tierForScore(score);
  const rank = { name: tierP.name, color: tierP.color, bg: tierP.bg };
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
  // v0.1.4：原「超越全球 pct%」为公式捏造数据，已移除
  const statsY = scoreBase + (UI.isNewRecord ? 78 : 40);
  ctx.save();
  ctx.textAlign = 'center';
  ctx.font = '800 22px "PingFang SC",system-ui,sans-serif';
  ctx.fillStyle = '#EAFBFF';
  ctx.fillText(`本局 ${score} 分 · 最长连跳 ${maxCombo || 0} 下 · 最佳 ${UI.best} 分`, cx, statsY);
  ctx.restore();

  // 吐槽评语胶囊（高 44，中心 ty = statsY + 38；同步印在全屏炫耀战报上）
  {
    const txt = quipForScore(score, { isNewRecord: UI.isNewRecord, missed: (UI.lastRun && UI.lastRun.missed) || 0 });
    ctx.save();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '900 24px "PingFang SC",system-ui,sans-serif';
    const tw = Math.min(W - 36, ctx.measureText(txt).width + 60);
    const ty = statsY + 38;
    ctx.fillStyle = 'rgba(10,16,32,0.72)';
    rr(ctx, cx - tw / 2, ty - 22, tw, 44, 22); ctx.fill();
    ctx.strokeStyle = '#FFD166'; ctx.lineWidth = 2.5;
    rr(ctx, cx - tw / 2, ty - 22, tw, 44, 22); ctx.stroke();
    ctx.fillStyle = '#FFF3C4';
    drawCenteredText(ctx, txt, cx, ty, tw - 24);
    ctx.restore();
  }

  // C 位潮玩角色 + 脚下圆盘胶囊
  // 高屏（H>1420）按 H 弹性分配垂直位置：heroY = statsY + (ty2 - statsY)*0.72，放大到 1.14x，消灭中部断层空白
  const A = GAME_CONFIG.anchors;
  const ch = CHARACTER_ROSTER[UI.charIdx % CHARACTER_ROSTER.length];
  const st = engine.getSnapshot ? engine.getSnapshot() : {};
  const heroId = st.heroId || ch.id;
  const heroCh = CHARACTER_ROSTER.find((c) => c.id === heroId) || ch;
  const sp = engine.assets.sprites;
  const s = sp[`${heroId}_idle`];
  const tall = H > 1420;
  const ty2P = H - 300;                                // 话题条中心
  const quipY = statsY + 38;
  const scale = A.heroScale * (tall ? 1.14 : 1.04);
  const heroY = tall
    ? Math.round(Math.max(quipY + 22 + 384 * scale * 0.55, Math.min(ty2P - 46 - 23, statsY + (ty2P - statsY) * 0.72)))
    : Math.max(safeTop + 420, H - 386);                // 16:9: 948
  // 静态优雅待机：脚底钉死 heroY，阴影只随呼吸微幅联动（不再 12 FPS 切帧鬼畜）
  const idleT = now / 1000;
  const shPulse = idleShadowPulse(idleT);
  engine.drawSoftShadow(ctx, A.heroX, heroY - 2, 74 * shPulse, 19 * shPulse, 0.95, 0.30);
  if (s && s.img) {
    drawHeroIdle(ctx, s.img, idleT, A.heroX, heroY, scale, { frames: s.frames || 8, fw: 384, fh: 384, frameIdx: IDLE_POSE_FRAME[heroId] || 0 });
  }

  // 脚下圆盘胶囊：出战潮玩 | 跳绳
  const skinCfg = ROPE_SKINS[st.skinKey || 'classic'] || ROPE_SKINS.classic;
  const capText = `出战潮玩：${heroCh.name}  |  跳绳：${skinCfg.name}`;
  ctx.save();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '800 23px "PingFang SC",system-ui,sans-serif';
  const cw2 = ctx.measureText(capText).width + 56;
  const capY = heroY + 16;   // 16:9: 964；名牌高 46；高屏底边紧贴 ty2-46（不压话题条）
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
  const ty2 = capY + 70;   // 16:9: 1034；话题条高 56（上距名牌 19px）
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

  // 底部轻量提示（轻触返回战报）
  ctx.save();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.globalAlpha = 0.85;
  ctx.font = '700 22px "PingFang SC",system-ui,sans-serif';
  ctx.fillStyle = '#D8E8FF';
  drawCenteredText(ctx, '轻触屏幕返回战报', cx, H - 86);
  ctx.restore();

  // 主工程 H5：海报底部“分享 / 保存高清战报图”（小站构建 runtime 存在，不显示）
  if (!runtime) {
    // 视觉矩形保持精致尺寸（与上方话题条留 20px 间距）；点击热区单独外扩
    const sb = { x: cx - 230, y: ty2 + 44, w: 460, h: 88 };
    ctx.save();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '900 28px "PingFang SC",system-ui,sans-serif';
    ctx.fillStyle = '#181A2A';
    rr(ctx, sb.x, sb.y, sb.w, sb.h, 45); ctx.fill();
    const hg2 = ctx.createLinearGradient(sb.x, 0, sb.x + sb.w, 0);
    hg2.addColorStop(0, '#00F5D4'); hg2.addColorStop(1, '#FF4D6D');
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = hg2;               // 青→粉渐变描边（strokeStyle）
    rr(ctx, sb.x + 2, sb.y + 2, sb.w - 4, sb.h - 4, 43); ctx.stroke();
    ctx.fillStyle = '#FFFDF5';
    drawCenteredText(ctx, '分享 / 保存高清战报图', cx, sb.y + sb.h / 2);
    ctx.restore();
    UI.hit.posterShare = { x: cx - 260, y: sb.y - 20, w: 520, h: 128 };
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
        rr(ctx, cx - tw4 / 2, sb.y + 100, tw4, 38, 19); ctx.fill();
        ctx.fillStyle = '#B8FFF4';
        drawCenteredText(ctx, UI.posterToast.text, cx, sb.y + 119);
        ctx.restore();
      }
    }
  } else {
    UI.hit.posterShare = null;
  }

}

/** Feed 态海报：顶部信息 + 底部「去详情页评论区晒分」CTA（由原生交互按钮 + 画布兜底热区共同承接） */
function drawFeedPoster(now) {
  const { score, maxCombo } = UI.lastRun || { score: 0, maxCombo: 0 };
  const cx = W / 2;
  const stg = stage();
  const bgP = engine.assets.images.bgStageFever || engine.assets.images.bgStage;
  if (bgP) engine.drawBgCover(ctx, bgP, W, H); else { ctx.fillStyle = '#ffb98a'; ctx.fillRect(0, 0, W, H); }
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

  const top0 = Math.max(56, safeTop + 14);
  const titleY = top0 + 62;
  ctx.save();
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.font = '900 78px "PingFang SC","Hiragino Sans GB","Yuanti SC",system-ui,sans-serif';
  ctx.fillStyle = '#2A1418';
  for (let i = 10; i >= 4; i--) ctx.fillText('节奏跳绳王', cx, titleY + i);
  ctx.strokeStyle = '#2A1418'; ctx.lineWidth = 20;
  ctx.strokeText('节奏跳绳王', cx, titleY);
  const tg = ctx.createLinearGradient(0, titleY - 68, 0, titleY + 10);
  tg.addColorStop(0, '#FFFDF4'); tg.addColorStop(0.55, '#FFF0B8'); tg.addColorStop(1, '#FFD166');
  ctx.fillStyle = tg;
  ctx.fillText('节奏跳绳王', cx, titleY);
  ctx.restore();

  // 段位 + 吐槽
  const tier = tierForScore(score);
  ctx.save();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '900 26px "PingFang SC",system-ui,sans-serif';
  const rankLabel = '★ ' + tier.name + ' ★';
  const rw = ctx.measureText(rankLabel).width + 56;
  const rankY = titleY + 18;
  ctx.fillStyle = tier.bg; rr(ctx, cx - rw / 2, rankY, rw, 48, 24); ctx.fill();
  ctx.strokeStyle = tier.color; ctx.lineWidth = 3; rr(ctx, cx - rw / 2, rankY, rw, 48, 24); ctx.stroke();
  ctx.fillStyle = tier.color; drawCenteredText(ctx, rankLabel, cx, rankY + 24);
  ctx.restore();

  const scoreBase = rankY + 48 + 110;
  ctx.save();
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  ctx.font = '900 136px "PingFang SC","Hiragino Sans GB",system-ui,sans-serif';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#2A1418'; ctx.lineWidth = 22;
  ctx.strokeText(String(score), cx, scoreBase);
  const fg = ctx.createLinearGradient(0, scoreBase - 118, 0, scoreBase + 10);
  fg.addColorStop(0, '#FFFDF4'); fg.addColorStop(0.45, '#FFE27A'); fg.addColorStop(1, '#FF9F1C');
  ctx.fillStyle = fg;
  ctx.fillText(String(score), cx, scoreBase);
  ctx.restore();

  const statsY = scoreBase + 40;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.font = '800 22px "PingFang SC",system-ui,sans-serif';
  ctx.fillStyle = '#EAFBFF';
  ctx.fillText(`最高 ${maxCombo || 0} 连击 · 最佳 ${UI.best} 分`, cx, statsY);
  ctx.restore();

  // 吐槽句
  ctx.save();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '800 24px "PingFang SC",system-ui,sans-serif';
  const quip = quipForScore(score, { isNewRecord: UI.isNewRecord });
  const qw = ctx.measureText(quip).width + 56;
  const qy = statsY + 44;
  ctx.fillStyle = 'rgba(10,16,32,0.72)';
  rr(ctx, cx - qw / 2, qy - 22, qw, 44, 22); ctx.fill();
  ctx.strokeStyle = '#FFD166'; ctx.lineWidth = 2.5;
  rr(ctx, cx - qw / 2, qy - 22, qw, 44, 22); ctx.stroke();
  ctx.fillStyle = '#FFF3C4';
  drawCenteredText(ctx, quip, cx, qy);
  ctx.restore();

  // 角色（高屏弹性：与普通海报同规则）
  const A = GAME_CONFIG.anchors;
  const st = engine.getSnapshot ? engine.getSnapshot() : {};
  const heroId = st.heroId || (CHARACTER_ROSTER[UI.charIdx % CHARACTER_ROSTER.length] || {}).id || 'girl';
  const sp = engine.assets.sprites;
  const spr = sp[`${heroId}_idle`];
  const ty2F = H - 300;
  const tallF = H > 1420;
  const scale = A.heroScale * (tallF ? 1.14 : 1.04);
  const heroY = tallF
    ? Math.round(Math.max(qy + 22 + 384 * scale * 0.52, Math.min(ty2F - 46 - 23, statsY + (ty2F - statsY) * 0.72)))
    : Math.max(safeTop + 420, H - 386);
  const idleT = now / 1000;
  const shPulse = idleShadowPulse(idleT);
  engine.drawSoftShadow(ctx, A.heroX, heroY - 2, 74 * shPulse, 19 * shPulse, 0.95, 0.30);
  if (spr && spr.img) {
    drawHeroIdle(ctx, spr.img, idleT, A.heroX, heroY, scale, { frames: spr.frames || 8, fw: 384, fh: 384, frameIdx: IDLE_POSE_FRAME[heroId] || 0 });
  }

  // 底部话题条
  const topicText = `抖音搜 ${HASHTAG} · 敢来破我的纪录吗？`;
  ctx.save();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '900 26px "PingFang SC",system-ui,sans-serif';
  const tw2 = ctx.measureText(topicText).width + 72;
  const ty2 = H - 300;
  const hg = ctx.createLinearGradient(cx - tw2 / 2, 0, cx + tw2 / 2, 0);
  hg.addColorStop(0, '#00F5D4'); hg.addColorStop(0.5, '#38BDF8'); hg.addColorStop(1, '#C77DFF');
  ctx.fillStyle = hg;
  rr(ctx, cx - tw2 / 2, ty2 - 28, tw2, 56, 28); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.92)'; ctx.lineWidth = 2.5;
  rr(ctx, cx - tw2 / 2, ty2 - 28, tw2, 56, 28); ctx.stroke();
  ctx.fillStyle = '#08202a';
  drawCenteredText(ctx, topicText, cx, ty2);
  ctx.restore();

  // 底部轻量提示（轻触返回战报）
  ctx.save();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.globalAlpha = 0.85;
  ctx.font = '700 22px "PingFang SC",system-ui,sans-serif';
  ctx.fillStyle = '#D8E8FF';
  drawCenteredText(ctx, '轻触屏幕返回战报', cx, H - 78);
  ctx.restore();

  // 底部主 CTA：去详情页评论区晒分（视觉矩形 440x88 + 外扩热区）
  if (UI.hit.feedShareCta) {
    const vr = { x: W / 2 - 220, y: ty2 + 44, w: 440, h: 88 };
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
    if (engine.attractMode) { engine.step(now); engine.render(); drawAttractOverlay(now); }
    drawShowcase(now);
  } else if (UI.scene === 'poster') {
    drawPoster(now);
  } else if (UI.scene === 'gameover') {
    // 结算态：只渲染场景 + 结算卡，不再画局内 HUD（避免白卡顶边露出半截局内大分数/小喇叭叠影）
    engine.step(now);
    engine.render();
    if (UI.box) {
      const age = now - UI.box.at;
      if (age < BOX_TOTAL_MS) {
        drawBlindBox(now);
        // 盲盒激活期间拦截结算卡底层按钮热区（防止误触重开/换人/分享）
        UI.hit.restart = null; UI.hit.switchChar = null; UI.hit.sharePoster = null; UI.hit.shareBadge = null;
      } else {
        // 到时自动：还有下一件盲盒 → 递增 idx 重新计时；否则收起盲盒露出结算卡
        advanceBlindBox(now);
      }
    }
    if (!UI.box) drawGameOver(now);   // 盲盒特写期间不叠画结算卡
  } else {
    engine.step(now);
    engine.render();
    drawHUD(now);
  }
  requestAnimationFrame(frame);
}

// ───────────────────────── 交互 ─────────────────────────
function startNewRun() {
  // 盲盒开出新武器/新潮玩 → 「立即装备再战」：自动切到刚开出的装备秒开下一局
  if (UI.boxEquip) {
    const eq = UI.boxEquip;
    UI.boxEquip = null;
    if (eq.kind === 'skin' && store.isSkinUnlocked(eq.id)) {
      const idx = unlockedSkinKeys().indexOf(eq.id);
      if (idx >= 0) UI.skinIdx = idx;
      store.setRopeSkin(eq.id);
      engine.setSkin(eq.id);
    } else if (eq.kind === 'char' && store.isUnlocked(eq.id)) {
      const ci = CHARACTER_ROSTER.findIndex((c) => c.id === eq.id);
      if (ci >= 0) { UI.charIdx = ci; store.setSelectedChar(eq.id); }
    }
  }
  const ch = currentChar();
  UI.boxEquip = null;
  if (!isFeedPreview && !isUnlocked(ch.id)) {
    // 停在未解锁角色上点「满 X 分解锁」：左右轻晃 + 画布内明确提示（v0.1.4：不再用原生轻提示）
    UI.shakeAt = performance.now();
    store.vibrateShort();
    UI.showcaseToast = { text: '单局满 ' + ch.unlockScore + ' 分解锁 · 先切已解锁潮玩开跳', at: performance.now() };
    UI.showcaseShakeAt = performance.now();
    return;
  }
  const playable = isUnlocked(ch.id) && hasCharSprite(ch.id);
  const targetId = playable ? ch.id : (hasCharSprite('girl') ? 'girl' : ch.id);
  engine.setHero(targetId);
  engine.setSkin(currentSkinKey());

  // Feed 诱饵点击接管：立刻清零 attract 演示态，跳过静止暖场，无缝切入正式 104 BPM 开局
  const fromFeedAttract = Boolean(engine.attractMode);
  if (engine.attractMode) engine.setAttractMode(false);
  // 取消尚未触发的结算入场/盲盒：重开时绝不残留定时器
  if (UI.gameoverTimer) { clearTimeout(UI.gameoverTimer); UI.gameoverTimer = null; }
  UI.box = null; UI.boxPending = null;
  audio.unlock();
  audio.stopBgm();          // 先复位（上一局可能停在 fever 模式），再起 groove 主循环
  audio.startBgm();

  UI.scene = 'playing';
  UI.toast = null;
  UI.newlyUnlocked = [];
  UI.isNewRecord = false;
  UI.unlockAt = 0;
  UI.popups = [];
  UI.reachedBoxes = [];
  UI.boxBanner = null;
  UI.scorePopAt = 0;
  UI.comboPopAt = 0;
  UI.modePreview = 'normal';

  UI.userPickedChar = true;
  store.setSelectedChar(targetId);
  // v0.1.4：Feed 局走合规规则集（仅普通绳、无 Fever 狂点/倍率）；详情页完整玩法
  engine.start({ externalLoop: true, skipWarmup: fromFeedAttract, feedSafe: Boolean(isFeedPreview) });
  engine.loadHeroActions && engine.loadHeroActions(targetId);
}

function nextChar(dir) {
  UI.userPickedChar = true;   // 本次会话已手动选人：云端存档晚到不再回写 charIdx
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
  const list = unlockedSkinKeys();
  if (list.length <= 1) {
    // 只有经典竞技绳：弹清晰提示气泡 + 轻晃 + 原生 toast，绝不静默无反应
    const nb = BLIND_BOX_SKINS.find((b) => !store.isSkinUnlocked(b.id));
    const nbName = nb ? ((ROPE_SKINS[nb.id] && ROPE_SKINS[nb.id].name) || nb.id) : '';
    const tip = nb ? `单局满 ${nb.score} 分立即开盲盒解锁【${nbName}】！` : '已解锁全部武器！';
    UI.toast = { text: '★ ' + tip, at: performance.now() };
    UI.showcaseToast = { text: tip, at: performance.now() };
    UI.showcaseShakeAt = performance.now();
    store.vibrateShort();
    return;
  }
  const cur = list.indexOf(currentSkinKey());
  UI.userPickedSkin = true;
  UI.skinIdx = (cur + 1) % list.length;
  const sKey = currentSkinKey();
  engine.setSkin(sKey);
  store.setRopeSkin(sKey);
  audio.unlock();
  setTimeout(() => {
    audio.playTone(783.99, audio.ctx ? audio.ctx.currentTime : 0, 0.07, 'triangle', 0.15);
    store.vibrateShort();
  }, 0);
}

/** Feed 推荐流静默诱饵：isFeedPreview && scene==='showcase' 时引擎以 60 BPM 自动挥绳轮播武器（严格静音） */
function syncAttractMode() {
  const want = Boolean(isFeedPreview && UI.scene === 'showcase' && !engine.running);
  if (want) {
    // Feed 首帧直接甩「山东大葱」（不受玩家解锁状态限制），每 3 圈轮播 大葱→拉面→赛博光剑
    engine.setAttractMode(true, { heroId: (hasCharSprite('girl') ? 'girl' : (engine.heroId || 'girl')), skinKey: 'scallion' });
    UI.hit.left = null; UI.hit.right = null; UI.hit.skin = null;
    UI.hit.play = { x: 0, y: 0, w: W, h: H };
  } else if (engine.attractMode) {
    engine.setAttractMode(false);
  }
}

function toLogical(ev) {
  const r = canvas.getBoundingClientRect();
  // 触摸点：changedTouches[0] 优先（多指/握持时 touches[0] 可能是常驻触点），字段兼容 clientX/pageX/screenX/x
  const t = (ev && ev.changedTouches && ev.changedTouches[0]) || (ev && ev.touches && ev.touches[0]) || ev;
  const cx = t.clientX ?? t.pageX ?? t.screenX ?? t.x ?? 0;
  const cy = t.clientY ?? t.pageY ?? t.screenY ?? t.y ?? 0;
  const rw = r && r.width > 0 ? r.width : (window.innerWidth || 390);
  const rh = r && r.height > 0 ? r.height : (window.innerHeight || 844);
  return { x: ((cx - (r ? r.left : 0)) / rw) * W, y: ((cy - (r ? r.top : 0)) / rh) * H };
}

function hitTest(p) {
  return (r) => r && p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
}

let lastTapAt = 0;
// 按按钮 ID 独立冷却（互不锁死）：切人/换绳 55ms 极速连按；开跳/再战/换人/分享/音量 各自 160ms
const MENU_COOLDOWN = { left: 140, right: 140, skin: 140, play: 200, restart: 200, switchChar: 200, sharePoster: 200, audio: 180, boxNext: 150 };
let menuCooldownMap = {};
// 菜单场景 onTouchEnd 抬手兜底状态：记录每次按下的起点/时间/该按下是否已触发按钮
let downPt = null, downTime = 0, downHandled = false;
// 全局防重入锁：双源触摸（dy.onTouchStart + 浏览器 pointer/touch 兜底）在同一物理点击 65ms 内、坐标差 <40px 到达时直接忽略，
// 且绝不重置 downHandled（否则抬手兜底会再点一次 → "点一下换两个人"）
let lastRawDownAt = 0, lastRawX = -1, lastRawY = -1;
/** 统一入口：接收 750x1334 逻辑坐标（dy.onTouchStart 与本地浏览器事件都走这里） */
function handleTapPoint(p) {
  if (!p || !isFinite(p.x) || !isFinite(p.y)) return;
  const now = performance.now();
  if (now - lastRawDownAt < 65 && Math.hypot(p.x - lastRawX, p.y - lastRawY) < 40) return;   // 双源重入：直接丢弃，不动 downHandled
  lastRawDownAt = now; lastRawX = p.x; lastRawY = p.y;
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
    // Feed 静默诱饵态：点屏幕任意处 → 立刻清零接管，播放 104 BPM 正式开局（唯一音频解锁出口）
    if (isFeedPreview || engine.attractMode) {
      if (guardMenuTap('play')) startNewRun();   // startNewRun 内捕获 attractMode 后自清并 skipWarmup
      return;
    }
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
    // 盲盒特写激活期间：拦截底层所有按钮热区；0.85s 后点击任意处 → 切下一件盲盒或立即展开结算卡
    if (UI.box) {
      const boxAge = now - UI.box.at;
      if (boxAge < BOX_TAP_MIN_MS) return;           // 仪式动画期间不响应，防止误触跳过
      UI.hit.restart = null; UI.hit.switchChar = null; UI.hit.sharePoster = null; UI.hit.shareBadge = null;
      if (guardMenuTap('boxNext')) {
        advanceBlindBox(now);
      }
      return;
    }
    // 盲盒物品展示完后若仍有待开箱（旧路径兜底）
    if (UI.boxPending) { UI.box = { items: UI.boxPending.items, idx: 0, at: now, opened: [] }; UI.boxPending = null; return; }
    // 先判「晒高分战报」：其右上角「炫耀!」呼吸角标是独立扩展热区（贴合气泡外沿）
    if (hit(UI.hit.sharePoster) || hit(UI.hit.shareBadge)) { if (guardMenuTap('sharePoster')) enterPoster(); return; }
    if (hit(UI.hit.restart)) { if (guardMenuTap('restart')) startNewRun(); return; }
    if (hit(UI.hit.switchChar)) {
      if (!guardMenuTap('switchChar')) return;
      // v0.1.4：Feed 结算不再绘制「换人」按钮（进详情只走平台主按钮），这里只处理详情页返回选人橱窗
      UI.scene = 'showcase';
      UI.boxEquip = null;
      syncAttractMode();
      return;
    }
    return;
  }

  if (UI.scene === 'poster') {
    // 入场 220ms 内不允许点击退出：防止双击抖动立刻闪退海报
    if (now - (UI.posterAt || 0) < 220) return;
    // v0.1.4：标记本次按下已处理——否则抬手兜底会在已切回的 gameover 场景里「再点一次」，
    //   手指下方恰好是「立刻再战」热区时会误开新局
    downHandled = true;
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


/** 菜单场景抬手兜底（iOS 指腹从按钮外斜按进框内）：
 *  仅当本次 pointerdown 完全没有命中任何菜单按钮（downHandled===false）、按下时长 <=240ms、位移 <=45px 时，
 *  抬手（或按下/抬手中点）补判一次；一旦 downHandled===true，抬手绝对不再触发二次点击。 */
function handlePointerUp(upPt) {
  if (!upPt || !isFinite(upPt.x) || !isFinite(upPt.y)) return;
  if (downHandled) return;                                  // 按下已命中按钮：抬手绝不二次触发
  if (UI._upFallbackDone) return;                           // 本轮兜底只做一次（重复 onTouchEnd 不二次触发）
  const onAudio = UI.hit.audioToggle && hitTest(upPt)(UI.hit.audioToggle);
  if (UI.scene === 'playing' && !onAudio) return;
  if (!downPt) return;
  const heldMs = performance.now() - downTime;
  if (heldMs > 240) return;
  if (Math.hypot(upPt.x - downPt.x, upPt.y - downPt.y) > 45) return;
  UI._upFallbackDone = true;
  handleTapPoint(upPt);
  if (downHandled) return;
  handleTapPoint({ x: (downPt.x + upPt.x) / 2, y: (downPt.y + upPt.y) / 2 });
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

// 键盘 Space/ArrowUp 仅保留供本地浏览器调试。
// ── 主工程 H5 本地输入：无 runtime 时用浏览器 pointer/touch/mouse 事件走同一个 handleTapPoint(p) ──
if (!runtime) {
  let _h5LastDownAt = 0, _h5LastX = -1, _h5LastY = -1;
  const h5Down = (ev) => {
    if (ev && ev.cancelable) ev.preventDefault();
    const p = toLogical(ev);
    const now = performance.now();
    if (now - _h5LastDownAt < 45 && Math.hypot(p.x - _h5LastX, p.y - _h5LastY) < 24) return;
    _h5LastDownAt = now; _h5LastX = p.x; _h5LastY = p.y;
    handleTapPoint(p);
  };
  const h5Up = (ev) => {
    const p = toLogical(ev);
    try { handlePointerUp(p); } catch (_) {}
  };
  try {
    if (typeof window.PointerEvent !== 'undefined') {
      // 现代浏览器/WebView：Pointer Events 覆盖鼠标+触摸+触控笔，单一绑定时避免 pointer 与 touch/mouse 双触发
      window.addEventListener('pointerdown', h5Down, { passive: false });
      window.addEventListener('pointerup', h5Up);
    } else {
      // 老内核回退：touch + mouse 分别绑定
      window.addEventListener('touchstart', h5Down, { passive: false });
      window.addEventListener('touchend', h5Up, { passive: false });
      window.addEventListener('mousedown', h5Down);
      window.addEventListener('mouseup', h5Up);
    }
  } catch (_) {}
}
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
    // v0.1.4：存档晚于用户操作到达时不覆盖本次会话已手动选择的角色/绳子
    if (!UI.userPickedChar) UI.charIdx = Math.max(0, CHARACTER_ROSTER.findIndex((c) => c.id === store.selectedCharId));
    if (!UI.userPickedSkin) {
      const sIdx = unlockedSkinKeys().indexOf(store.ropeSkin || 'classic');
      UI.skinIdx = sIdx >= 0 ? sIdx : 0;
    }
    engine.setSkin(currentSkinKey());
  }).catch(() => {});

  syncLogicalHeight(0, 0, runtime);
  // H5 无 runtime 的窗口尺寸变化兜底
  try { window.addEventListener('resize', () => { if (!runtime || !runtime.isDy) syncLogicalHeight(window.innerWidth, window.innerHeight, null); }); } catch (_) {}
  // 云端存档晚到：只刷新 UI 最佳分（不打断当前局、不覆盖本次会话已手动选择的角色）
  store.onLateArchive = () => {
    UI.best = Math.max(UI.best, store.bestScore);
    if (!UI.userPickedChar && UI.charIdx === 0 && UI.scene === 'showcase' && !engine.running) {
      const ci = CHARACTER_ROSTER.findIndex((c) => c.id === store.selectedCharId);
      if (ci > 0) UI.charIdx = ci;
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
    const sIdx = unlockedSkinKeys().indexOf(store.ropeSkin || 'classic');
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

  // Feed 预览：首屏进入 60 BPM 静默挥绳诱饵（严格静音，点击后接管正式开局）
  if (isFeedPreview) syncAttractMode();
  if (params.get('autostart') === '1') startNewRun();
})();
