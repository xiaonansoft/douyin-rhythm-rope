/**
 * 《节奏跳绳王 v2》跨场景共享会话与通用 Canvas 2D UI 组件库
 * ==========================================================
 * 被 src/scenes/feed.js 与 src/scenes/detail.js 共同引入：
 * ES Module 单例保证玩家在 Feed 跳到一半或解锁盲盒后点「进入详情」能 100% 继承当前进度与武器。
 */

import {
  RhythmRopeEngine,
  ROPE_SKINS,
  CHARACTER_ROSTER,
  GAME_CONFIG,
  POSE_INDEX,
  HERO_ANCHOR_META,
  FREESTYLE_DEMO_LIST,
  calcLogicalHeight,
  drawHeroPose,
} from './RhythmRopeEngine.js';
import { BeatAudioManager } from '../audio/BeatAudioManager.js';
import { DouBridgeStore, SKIN_UNLOCKS } from '../platform/DouBridgeStore.js';
import { computeSafeRegions, centeredBand, isPointInteractive } from '../platform/SafeLayout.js';
import { T, tierNameFor, initLang } from '../config/i18n.js';
import { STAGE_TRACKS, TRIAL_GOAL_FEED, TRIAL_GOAL_DETAIL } from '../config/bgmMeta.js';

export const SKIN_KEYS = Object.keys(ROPE_SKINS);

export function rr(c, x, y, w, h, r) {
  const rad = Math.min(r, Math.abs(w) * 0.5, Math.abs(h) * 0.5);
  c.beginPath();
  c.moveTo(x + rad, y);
  c.arcTo(x + w, y, x + w, y + h, rad);
  c.arcTo(x + w, y + h, x, y + h, rad);
  c.arcTo(x, y + h, x, y, rad);
  c.arcTo(x, y, x + w, y, rad);
  c.closePath();
}

/** 自适应等比缩字 + 硬边界省略号兜底居中绘制（数学上 100% 保证墨迹宽度 <= maxW，彻底根除长文案穿出卡片边界！） */
export function drawFitText(c, text, cx, cy, basePx, maxW, weight = '900', fontStack = '"PingFang SC","Hiragino Sans",system-ui,sans-serif') {
  const str = String(text ?? '');
  const prevAlign = c.textAlign;
  const prevBase = c.textBaseline;
  c.textAlign = 'center';
  c.textBaseline = 'alphabetic';
  let px = basePx;
  c.font = `${weight} ${px}px ${fontStack}`;
  let drawStr = str;
  if (maxW && maxW > 20) {
    const w0 = c.measureText(drawStr).width;
    if (w0 > maxW) {
      px = Math.max(12, Math.floor(basePx * (maxW / w0)));
      c.font = `${weight} ${px}px ${fontStack}`;
      if (c.measureText(drawStr).width > maxW) {
        let lo = 1, hi = drawStr.length, best = '…';
        while (lo <= hi) {
          const mid = (lo + hi) >> 1;
          const cand = drawStr.slice(0, mid) + '…';
          if (c.measureText(cand).width <= maxW) { best = cand; lo = mid + 1; }
          else hi = mid - 1;
        }
        drawStr = best;
      }
    }
  }
  c.fillText(drawStr, cx, cy + px * 0.35);
  c.textAlign = prevAlign;
  c.textBaseline = prevBase;
  return px;
}

/** 多行居中自动换行绘制（支持显式 \n 与中日英混排宽度折行，最多 maxLines 行，末行超宽自动优雅加省略号，0 溢出！） */
export function drawWrappedText(c, text, cx, cyMid, basePx, maxW, maxLines = 2, weight = '800', fontStack = '"PingFang SC","Hiragino Sans",system-ui,sans-serif') {
  const raw = String(text ?? '').trim();
  if (!raw) return basePx;
  const limitW = Math.max(60, Number(maxW) || 420);
  let px = basePx;
  let lines = [];

  for (let attempt = 0; attempt < 3; attempt++) {
    c.font = `${weight} ${px}px ${fontStack}`;
    lines = [];
    const paras = raw.split('\n');
    for (const para of paras) {
      let cur = '';
      for (const ch of Array.from(para)) {
        const next = cur + ch;
        if (cur && c.measureText(next).width > limitW) {
          lines.push(cur);
          cur = ch;
        } else {
          cur = next;
        }
      }
      if (cur) lines.push(cur);
    }
    if (lines.length <= maxLines) break;
    px = Math.max(15, px - 2);
  }

  if (lines.length > maxLines) {
    const head = lines.slice(0, maxLines - 1);
    let last = lines.slice(maxLines - 1).join(' · ');
    while (last.length > 1 && c.measureText(last + '…').width > limitW) {
      last = last.slice(0, -1);
    }
    lines = [...head, last + '…'];
  }

  const prevAlign = c.textAlign;
  const prevBase = c.textBaseline;
  c.textAlign = 'center';
  c.textBaseline = 'alphabetic';
  c.font = `${weight} ${px}px ${fontStack}`;
  const lineStep = Math.round(px * 1.34);
  const startY = cyMid - ((lines.length - 1) * lineStep) * 0.5;
  for (let i = 0; i < lines.length; i++) {
    c.fillText(lines[i], cx, startY + i * lineStep + px * 0.34);
  }
  c.textAlign = prevAlign;
  c.textBaseline = prevBase;
  return px;
}

/** 解析独立 Web / X 分享链接中的零后端好友战书种子 (?foe=46_scallion_girl_58，抖音宿主严格禁用) */
export function parseRivalFoeFromUrl(isDyHost = false) {
  if (isDyHost || typeof location === 'undefined') return null;
  try {
    const raw = new URLSearchParams(location.search).get('foe');
    if (!raw || typeof raw !== 'string' || raw.length > 48) return null;
    const parts = raw.split('_');
    const clears = Math.round(Number(parts[0]));
    if (!Number.isFinite(clears) || clears < 1 || clears > 999) return null;
    const skinKey = ROPE_SKINS[parts[1]] ? parts[1] : 'scallion';
    const heroId = CHARACTER_ROSTER.some((c) => c.id === parts[2]) ? parts[2] : 'girl';
    const score = Math.max(clears, Math.min(9999, Math.round(Number(parts[3]) || clears)));
    return { clears, skinKey, heroId, score };
  } catch (_) {
    return null;
  }
}

/** 矢量心形绘制（3 次破防生命值 ❤❤❤） */
export function drawHeartShape(c, cx, cy, size, filled, brokenShake = 0) {
  c.save();
  c.translate(cx + brokenShake, cy);
  const s = size * 0.5;
  c.beginPath();
  c.moveTo(0, s * 0.82);
  c.bezierCurveTo(-s * 1.35, -s * 0.05, -s * 0.72, -s * 1.05, 0, -s * 0.38);
  c.bezierCurveTo(s * 0.72, -s * 1.05, s * 1.35, -s * 0.05, 0, s * 0.82);
  c.closePath();
  c.fillStyle = filled ? '#FF4D6D' : 'rgba(40, 26, 36, 0.42)';
  c.fill();
  c.lineWidth = 2.6;
  c.strokeStyle = filled ? '#FFF5F7' : 'rgba(255,255,255,0.45)';
  c.stroke();
  if (filled) {
    c.fillStyle = 'rgba(255,255,255,0.48)';
    c.beginPath();
    c.arc(-s * 0.34, -s * 0.32, s * 0.17, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();
}

export function drawHeartsRow(c, cx, cy, hearts, maxHearts = 3, shakeAgeMs = 9999) {
  const gap = 42;
  const startX = cx - ((maxHearts - 1) * gap) * 0.5;
  for (let i = 0; i < maxHearts; i++) {
    const filled = i < hearts;
    const justLost = (i === hearts) && shakeAgeMs < 360;
    const shake = justLost ? Math.sin((shakeAgeMs / 360) * Math.PI * 5) * 6 * (1 - shakeAgeMs / 360) : 0;
    drawHeartShape(c, startX + i * gap, cy, 30, filled, shake);
  }
}

/** 从 weapons_v2.png (1280x256 = 5 x 256x256) 绘制高光 3D 盲盒武器实物图标 */
export function drawWeaponIcon(c, weaponsImg, skinKey, cx, cy, drawSize = 190) {
  const cfg = ROPE_SKINS[skinKey] || ROPE_SKINS.classic;
  if (weaponsImg) {
    const cols = 5;
    const sw = (weaponsImg.width || weaponsImg.naturalWidth || 1280) / cols;
    const sh = weaponsImg.height || weaponsImg.naturalHeight || 256;
    c.drawImage(weaponsImg, cfg.iconIdx * sw, 0, sw, sh, cx - drawSize * 0.5, cy - drawSize * 0.5, drawSize, drawSize);
    return;
  }
  c.save();
  c.strokeStyle = cfg.color;
  c.lineWidth = 14;
  c.beginPath();
  c.arc(cx, cy, drawSize * 0.32, Math.PI, 0);
  c.stroke();
  c.restore();
}

export function drawLockIcon(c, cx, cy, size = 18, color = '#7E6E66') {
  c.save();
  c.strokeStyle = color;
  c.fillStyle = color;
  c.lineWidth = 2.6;
  c.beginPath();
  c.arc(cx, cy - size * 0.18, size * 0.30, Math.PI, 0, false);
  c.stroke();
  rr(c, cx - size * 0.44, cy - size * 0.18, size * 0.88, size * 0.72, 4);
  c.fill();
  c.restore();
}

export function createSharedSession(canvas, isDyHost = false) {
  const ctx = canvas.getContext('2d');
  const audio = new BeatAudioManager();
  const store = new DouBridgeStore();
  initLang(isDyHost);

  const session = {
    canvas,
    ctx,
    W: 750,
    H: 1440,
    isDyHost: Boolean(isDyHost),
    uiFont: '"PingFang SC","Hiragino Sans",system-ui,sans-serif',
    regions: computeSafeRegions(750, 1440, null, 'detail', isDyHost),
    safeSnapshot: null,
    audio,
    store,
    engine: null,

    // 跨场景共享状态
    charIdx: 0,
    skinIdx: 0,
    best: 0,
    isNewRecord: false,
    userPickedChar: false,
    userPickedSkin: false,
    rivalFoe: parseRivalFoeFromUrl(isDyHost),
    liveNotifiedUnlocks: new Set(),
    lastRun: { score: 0, clears: 0, maxCombo: 0, heroId: 'girl', skinKey: 'classic', trialGoal: 50, trialCleared: false, rivalCrushed: false },
    newlyUnlockedChars: [],
    newlyUnlockedSkins: [],
    pendingFeedBoxes: [],
    activeBox: null,       // { items, idx, at }
    boxEquip: null,        // { kind, id }
    banner: null,          // 唯一主状态横幅 { text, tone, at, durMs }
    bonkAt: -9999,
    scorePopAt: 0,
    comboPopAt: 0,
    pressed: null,         // { id, at }
    gameoverTimer: null,
    onRunEnded: null,      // 当前活跃场景挂载的结算回调
  };

  function pushBanner(text, tone = 'info', durMs = 1700) {
    session.banner = { text, tone, at: performance.now(), durMs };
  }

  /** 局内实时跨过盲盒解锁线时，立即送上高光横幅 + 彩带 + 欢呼和弦，让长局每 10~15 分都有强烈获得感！ */
  function checkLiveScoreUnlocks(curScore) {
    const sVal = Number(curScore) || 0;
    if (sVal < 10) return;
    const prevBest = Math.max(store.bestScore || 0, session.best || 0);
    if (sVal <= prevBest) return;
    const tr = T();
    for (const sk of SKIN_UNLOCKS) {
      const key = 'skin:' + sk.id;
      if (sk.score > 0 && sVal >= sk.score && !store.isSkinUnlocked(sk.id) && !session.liveNotifiedUnlocks.has(key)) {
        session.liveNotifiedUnlocks.add(key);
        const nm = tr.skins[sk.id] || sk.id;
        pushBanner(tr.liveUnlockBanner ? tr.liveUnlockBanner(nm) : `🎁 新解锁：【${nm}】！`, 'gold', 2200);
        audio.playOvertake();
        store.vibrateLong();
        engine.spawnConfetti(24);
        return;
      }
    }
    for (const ch of CHARACTER_ROSTER) {
      const key = 'char:' + ch.id;
      if ((ch.unlockScore || 0) > 0 && sVal >= ch.unlockScore && !store.isUnlocked(ch.id) && !session.liveNotifiedUnlocks.has(key)) {
        session.liveNotifiedUnlocks.add(key);
        const nm = tr.chars[ch.id] || ch.name;
        pushBanner(tr.liveUnlockBanner ? tr.liveUnlockBanner(nm) : `🎁 新角色：【${nm}】！`, 'gold', 2300);
        audio.playOvertake();
        store.vibrateLong();
        engine.spawnConfetti(28);
        return;
      }
    }
  }

  const engine = new RhythmRopeEngine(canvas, {
    getBgmTime: () => audio.getBgmCurrentTime(),
    getText: (key, ...args) => {
      const v = T()[key];
      return typeof v === 'function' ? v(...args) : v;
    },
    onBeatCue: (info) => audio.playBeatCue(info),
    onFloorSlap: (info) => audio.playFloorSlap(info && info.vol != null ? info.vol : 0.24),
    onStarGrab: () => {
      audio.playStarGrab();
      store.vibrateShort('medium');
    },
    onSpotlightClear: () => {
      audio.playOvertake();
      store.vibrateLong();
      const tr = T();
      pushBanner(tr.spotlightClearBanner, 'gold', 2300);
    },
    onRivalCrushed: (foe) => {
      audio.playOvertake();
      store.vibrateLong();
      const tr = T();
      pushBanner(tr.foeCrushedBanner(foe.clears), 'gold', 2300);
    },
    onStageChange: ({ stageKey, phase }) => {
      audio.setStageTrack(stageKey, phase);
      audio.playStageUp();
      store.vibrateLong();
      const tr = T();
      pushBanner(stageKey === 'stage2' ? tr.stage2Banner : tr.stage3Banner, 'stage', 2100);
    },
    onTrialClear: ({ goal, clears }) => {
      audio.playCrown50();
      store.vibrateLong();
      const tr = T();
      pushBanner(goal >= 50 ? tr.clear50Banner : (tr.feedEpicClearTitle ? tr.feedEpicClearTitle(clears || goal) : `🎉 ${tr.feedClearTitle}`), 'gold', 2400);
    },
    onFeverChange: (active, phase) => {
      audio.setFeverMode(active, phase);
      if (active) store.vibrateLong();
    },
    onHeartLost: ({ heartsLeft }) => {
      session.bonkAt = performance.now();
      audio.playBonkOuch();
      store.vibrateLong();
      const tr = T();
      pushBanner(heartsLeft === 2 ? tr.bonk1 : tr.bonk2, 'danger', 1900);
    },
    onJudge: (ev) => {
      const now = performance.now();
      session.scorePopAt = now;
      if ((ev.combo || 0) >= 2) session.comboPopAt = now;
      audio.playJudge(ev);
      if (ev.tag === 'PERFECT' || ev.tag === 'DOUBLE' || ev.tag === 'FEINT' || ev.tag === 'CROSS' || ev.tag === 'HAYABUSA' || ev.tag === 'FRENZY') {
        store.vibrateShort('medium');
      } else {
        store.vibrateShort('light');
      }
      checkLiveScoreUnlocks(ev.score);
    },
    onGameOver: (summary) => {
      audio.stopBgm();
      audio.playTrip();
      store.vibrateLong();

      const res = store.submitScore(summary.score, CHARACTER_ROSTER);
      session.best = res.best;
      session.newlyUnlockedChars = res.newlyUnlocked || [];
      session.newlyUnlockedSkins = res.newlyUnlockedSkins || [];
      session.isNewRecord = Boolean(res.isNewRecord && summary.score > 0);
      session.lastRun = {
        ...summary,
        heroId: engine.heroId,
        skinKey: engine.skinKey,
      };

      const boxItems = session.buildBoxItems(session.newlyUnlockedSkins, session.newlyUnlockedChars);
      if (session.onRunEnded) session.onRunEnded(boxItems);
    },
  });

  engine.setRivalFoe(session.rivalFoe);
  session.engine = engine;
  session.pushBanner = pushBanner;

  session.pressScale = (id) => {
    const pr = session.pressed;
    if (!pr || pr.id !== id) return 1;
    const age = performance.now() - pr.at;
    if (age >= 115) { session.pressed = null; return 1; }
    return 1 - 0.06 * Math.sin((age / 115) * Math.PI);
  };

  session.unlockedSkinKeys = () => {
    const out = SKIN_KEYS.filter((k) => k === 'classic' || store.isSkinUnlocked(k));
    return out.length ? out : ['classic'];
  };

  session.currentChar = () => CHARACTER_ROSTER[session.charIdx % CHARACTER_ROSTER.length];
  session.currentSkinKey = () => {
    const list = session.unlockedSkinKeys();
    return list[((session.skinIdx % list.length) + list.length) % list.length];
  };

  /** 下一个未解锁盲盒目标：严格以 effectiveScore = max(store.bestScore, refScore) 过滤，数学上杜绝 "need === 0"！ */
  session.nextBlindGoal = (refScore = 0) => {
    const eff = Math.max(store.bestScore || 0, session.best || 0, Number(refScore) || 0);
    const tr = T();
    const cands = [];
    for (const s of SKIN_UNLOCKS) {
      if (s.score > 0 && eff < s.score && !store.isSkinUnlocked(s.id)) {
        cands.push({ kind: 'skin', id: s.id, name: tr.skins[s.id] || s.id, score: s.score, need: s.score - eff });
      }
    }
    for (const c of CHARACTER_ROSTER) {
      if ((c.unlockScore || 0) > 0 && eff < c.unlockScore && !store.isUnlocked(c.id)) {
        const displayName = (c.secret && tr.secretGoalName) ? tr.secretGoalName : (tr.chars[c.id] || c.name);
        cands.push({ kind: 'char', id: c.id, name: displayName, score: c.unlockScore, need: c.unlockScore - eff });
      }
    }
    cands.sort((a, b) => a.score - b.score);
    return cands[0] || null;
  };

  session.buildBoxItems = (skinIds = [], charIds = []) => {
    const tr = T();
    const items = [];
    for (const id of charIds) {
      if (store.hasOpenedBox('char:' + id)) continue;
      const ch = CHARACTER_ROSTER.find((c) => c.id === id);
      items.push({
        kind: 'char',
        id,
        name: tr.chars[id] || (ch ? ch.name : id),
        tag: (tr.charTags && tr.charTags[id]) || `★ ${tr.chars[id] || id} ★`,
        color: ch ? ch.theme : '#FF9F1C',
      });
    }
    for (const id of skinIds) {
      if (store.hasOpenedBox('skin:' + id)) continue;
      const sk = ROPE_SKINS[id];
      items.push({
        kind: 'skin',
        id,
        name: tr.skins[id] || (sk ? sk.name : id),
        tag: tr.skinTags[id] || `★ ${tr.skins[id] || id} ★`,
        color: sk ? sk.color : '#5CE07A',
      });
    }
    return items;
  };

  session.updateViewport = (dw, dh, sceneName, safeSnap = session.safeSnapshot) => {
    session.safeSnapshot = safeSnap;
    const nextH = calcLogicalHeight(dw, dh);
    session.H = nextH;
    if (canvas.width !== session.W) canvas.width = session.W;
    if (canvas.height !== nextH) canvas.height = nextH;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'medium';
    engine.setLogicalHeight(nextH);
    session.regions = computeSafeRegions(session.W, nextH, safeSnap, sceneName, session.isDyHost);
  };

  /** 局内通用高爽感 HUD（Feed 15跳试炼 与 详情页 50跳三段试炼 共用，按 feedMode 自动裁剪元素） */
  session.drawRunHud = (now, feedMode = false) => {
    const st = engine.getSnapshot();
    const tr = T();
    const bandTop = centeredBand(session.regions, session.regions.safeTop, session.regions.safeTop + 120, 14);
    const cx = session.W * 0.5;
    const barW = Math.min(668, bandTop.width);
    const barH = 54;
    const barX = cx - barW * 0.5;
    const barY = Math.max(18, session.regions.safeTop + 10);

    // 1) 顶栏试炼目标进度胶囊 (15 跳 / 50 跳进度条 + 实时 BPM 脉冲徽章)
    const goal = st.trialGoal || (feedMode ? TRIAL_GOAL_FEED : TRIAL_GOAL_DETAIL);
    const clears = st.paceClears || 0;
    const prog = Math.min(1, clears / Math.max(1, goal));
    const stgCfg = STAGE_TRACKS[st.stageKey] || STAGE_TRACKS.stage1;

    ctx.save();
    ctx.fillStyle = '#161528';
    rr(ctx, barX, barY, barW, barH, 27);
    ctx.fill();
    if (prog > 0.01) {
      const fillW = Math.max(36, (barW - 6) * prog);
      const pg = ctx.createLinearGradient(barX, 0, barX + barW, 0);
      pg.addColorStop(0, stgCfg.accent || '#00F5D4');
      pg.addColorStop(1, clears >= goal ? '#FFD166' : '#38BDF8');
      ctx.fillStyle = pg;
      rr(ctx, barX + 3, barY + 3, fillW, barH - 6, 24);
      ctx.fill();
    }
    ctx.strokeStyle = clears >= goal ? '#FFD166' : 'rgba(255,255,255,0.82)';
    ctx.lineWidth = 2.5;
    rr(ctx, barX, barY, barW, barH, 27);
    ctx.stroke();

    // 右侧 BPM 胶囊
    const bpmStr = `${st.bpm} BPM`;
    ctx.font = `900 20px ${session.uiFont}`;
    const bpmW = ctx.measureText(bpmStr).width + 26;
    const bpmX = barX + barW - bpmW - 8;
    ctx.fillStyle = 'rgba(10, 14, 28, 0.72)';
    rr(ctx, bpmX, barY + 8, bpmW, barH - 16, (barH - 16) * 0.5);
    ctx.fill();
    ctx.fillStyle = '#7CE8FF';
    drawFitText(ctx, bpmStr, bpmX + bpmW * 0.5, barY + barH * 0.5, 20, bpmW - 10);

    // 左侧试炼剩余目标文案
    const rem = Math.max(0, goal - clears);
    const goalLabel = rem > 0
      ? (feedMode ? `15跳试炼：已跳 ${clears} / ${goal}` : tr.goal50Remain(rem))
      : (feedMode ? `★ ${tr.feedClearTitle} (${clears})` : tr.endlessTag);
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `900 22px ${session.uiFont}`;
    ctx.strokeStyle = 'rgba(12, 14, 28, 0.85)';
    ctx.lineWidth = 4;
    const maxLabelW = bpmX - barX - 28;
    ctx.strokeText(goalLabel, barX + 20, barY + barH * 0.5 + 1, maxLabelW);
    ctx.fillText(goalLabel, barX + 20, barY + barH * 0.5 + 1, maxLabelW);

    // 1.5) 顶栏进度条上的好友战书破防旗标 (⚔️46，仅独立网页战书模式显示)
    let hasRivalPin = false;
    if (!feedMode && !session.isDyHost && st.rivalFoe && st.rivalFoe.clears > 0 && st.rivalFoe.clears <= goal * 1.15) {
      hasRivalPin = true;
      const foeRatio = Math.max(0.10, Math.min(0.88, st.rivalFoe.clears / Math.max(1, goal)));
      const fxPin = barX + 12 + (barW - 24) * foeRatio;
      ctx.strokeStyle = st.rivalCrushed ? '#5CE07A' : '#FFD166';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(fxPin, barY + 5); ctx.lineTo(fxPin, barY + barH - 5); ctx.stroke();
      const fyPin = barY + barH + 11;
      ctx.fillStyle = st.rivalCrushed ? '#15803D' : '#BE123C';
      rr(ctx, fxPin - 34, fyPin - 11, 68, 22, 11); ctx.fill();
      ctx.strokeStyle = '#FFE66D'; ctx.lineWidth = 1.8;
      rr(ctx, fxPin - 34, fyPin - 11, 68, 22, 11); ctx.stroke();
      ctx.fillStyle = '#FFFDF5';
      drawFitText(ctx, `⚔️${st.rivalFoe.clears}`, fxPin, fyPin, 14, 58);
    }
    ctx.restore();

    // 2) Fever 充能条（Feed 与详情页均实时展示充能进度，给每一次卡点跳明确的蓄力奔头！）
    let nextY = barY + barH + (hasRivalPin ? 28 : 12);
    {
      const fw = barW - 36, fh = 12, fx = cx - fw * 0.5;
      ctx.save();
      ctx.fillStyle = '#1C172E';
      rr(ctx, fx, nextY, fw, fh, 6); ctx.fill();
      const ratio = Math.max(0, Math.min(1, st.feverRatio || 0));
      if (ratio > 0.02) {
        const fg = ctx.createLinearGradient(fx, 0, fx + fw, 0);
        if (st.isFever) {
          fg.addColorStop(0, '#00F5D4'); fg.addColorStop(0.5, '#FFE66D'); fg.addColorStop(1, '#FF5E7E');
        } else {
          fg.addColorStop(0, '#FFD166'); fg.addColorStop(1, '#FF5E7E');
        }
        ctx.fillStyle = fg;
        rr(ctx, fx, nextY, Math.max(12, fw * ratio), fh, 6); ctx.fill();
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 1.5;
      rr(ctx, fx, nextY, fw, fh, 6); ctx.stroke();
      ctx.restore();
      nextY += fh + 10;
    }

    // 3) 三颗破防生命心（❤❤❤）居中显示
    drawHeartsRow(ctx, cx, nextY + 16, st.hearts, st.maxHearts, now - session.bonkAt);
    nextY += 42;

    // 4) 大号 Q 弹当前跳数/得分
    const scoreY = nextY + 64;
    const popT = Math.max(0, Math.min(1, (now - session.scorePopAt) / 240));
    const popScale = 1 + 0.22 * Math.pow(1 - popT, 2);
    ctx.save();
    ctx.translate(cx, scoreY);
    ctx.scale(popScale, popScale);
    ctx.font = `900 84px ${session.uiFont}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#3D1E1E';
    ctx.lineWidth = 16;
    ctx.strokeText(String(st.score), 0, 0);
    ctx.fillStyle = st.isFever ? '#80FFEA' : '#FFFFFF';
    ctx.fillText(String(st.score), 0, 0);
    ctx.restore();

    // 5) 单一主状态横幅（升段 / 破防警告 / 花式绳预告 / 新手前 3 跳底鼓提示 —— 按优先级唯一显示，绝不叠字！）
    let bannerText = null;
    let bannerBg = 'rgba(20, 16, 36, 0.86)';
    let bannerBorder = '#00F5D4';
    let bannerColor = '#FFFDF5';

    if (session.banner && now - session.banner.at <= session.banner.durMs) {
      bannerText = session.banner.text;
      if (session.banner.tone === 'danger') {
        bannerBg = 'rgba(82, 14, 34, 0.92)'; bannerBorder = '#FF5E7E'; bannerColor = '#FFE3EA';
      } else if (session.banner.tone === 'gold') {
        bannerBg = 'rgba(72, 46, 6, 0.92)'; bannerBorder = '#FFD166'; bannerColor = '#FFF3B8';
      } else {
        bannerBg = 'rgba(14, 48, 56, 0.90)'; bannerBorder = '#00F5D4'; bannerColor = '#D8FFF8';
      }
    } else if (st.isFever) {
      bannerText = feedMode
        ? `🔥 暴走舞台全开 · 得分双倍冲刺中！(${Math.ceil(st.feverLeftSec || 0)}s)`
        : tr.feverBanner(st.feverTapCount || 0, st.feverLeftSec || 0, st.skinKey);
      const fStyles = {
        scallion: ['rgba(10, 54, 28, 0.92)', '#5CE07A', '#D9F99D'],
        ramen:    ['rgba(68, 22, 12, 0.92)', '#FFB703', '#FFE8A3'],
        cable:    ['rgba(52, 12, 68, 0.92)', '#FF5CA8', '#FFD6EE'],
        laser:    ['rgba(8, 36, 62, 0.92)',  '#00F5D4', '#A6FFF2'],
        classic:  ['rgba(56, 36, 10, 0.92)', '#FFD166', '#FFF3B8'],
      };
      [bannerBg, bannerBorder, bannerColor] = fStyles[st.skinKey] || fStyles.classic;
    } else if (!feedMode && st.isSpotlight) {
      bannerText = tr.spotlightBanner(st.spotlightStep || 1, 4);
      bannerBg = 'rgba(12, 18, 52, 0.94)'; bannerBorder = '#FFE66D'; bannerColor = '#FFF5C2';
    } else if (st.ropeMode === 'hayabusa' && !feedMode) {
      bannerText = tr.hayabusaWarn;
      bannerBg = 'rgba(72, 16, 56, 0.92)'; bannerBorder = '#FF66C4'; bannerColor = '#FFE3F5';
    } else if (st.ropeMode === 'crisscross') {
      bannerText = tr.crossWarn;
      bannerBg = 'rgba(64, 16, 58, 0.90)'; bannerBorder = '#FF6EC7'; bannerColor = '#FFE6F7';
    } else if (!feedMode && (st.ropeMode === 'double' || st.ropeMode === 'feint')) {
      const isDbl = st.ropeMode === 'double';
      bannerText = isDbl ? tr.doubleWarn : tr.feintWarn;
      bannerBg = isDbl ? 'rgba(58, 36, 6, 0.90)' : 'rgba(46, 16, 72, 0.90)';
      bannerBorder = isDbl ? '#FFD166' : '#D08BFF';
      bannerColor = isDbl ? '#FFE89E' : '#F0D6FF';
    } else if (!feedMode && st.skyStarActive && tr.starHint) {
      bannerText = tr.starHint;
      bannerBg = 'rgba(58, 40, 8, 0.90)'; bannerBorder = '#FFE66D'; bannerColor = '#FFF4BF';
    } else if (st.combo >= 3 && tr.tricks) {
      bannerText = `✦ ${tr.tricks.boxer} COMBO ×${st.combo}`;
      bannerBg = 'rgba(14, 48, 58, 0.84)'; bannerBorder = '#00F5D4'; bannerColor = '#B8FFF4';
    } else if (clears < 3) {
      bannerText = tr.warmupHint;
      bannerBg = 'rgba(14, 52, 48, 0.80)'; bannerBorder = '#00F5D4'; bannerColor = '#E6FFFA';
    }

    if (bannerText) {
      const by = scoreY + 42;
      const bwMax = Math.min(640, bandTop.width);
      ctx.save();
      ctx.font = `900 23px ${session.uiFont}`;
      const bw = Math.min(bwMax, ctx.measureText(bannerText).width + 48);
      ctx.fillStyle = bannerBg;
      rr(ctx, cx - bw * 0.5, by - 21, bw, 42, 21); ctx.fill();
      ctx.strokeStyle = bannerBorder; ctx.lineWidth = 2.5;
      rr(ctx, cx - bw * 0.5, by - 21, bw, 42, 21); ctx.stroke();
      ctx.fillStyle = bannerColor;
      drawFitText(ctx, bannerText, cx, by, 23, bw - 28);
      ctx.restore();
    }
  };

  return session;
}

export {
  ROPE_SKINS,
  CHARACTER_ROSTER,
  GAME_CONFIG,
  POSE_INDEX,
  HERO_ANCHOR_META,
  FREESTYLE_DEMO_LIST,
  TRIAL_GOAL_FEED,
  TRIAL_GOAL_DETAIL,
  drawHeroPose,
  centeredBand,
  isPointInteractive,
};
