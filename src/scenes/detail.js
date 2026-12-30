/**
 * 《节奏跳绳王 v2》详情页与独立 X / H5 完整试炼场景 (src/scenes/detail.js)
 * =========================================================================
 * 包含：
 *   1. 近景实时持绳选人/换武器橱窗 + 3秒情境赌注副标题 + [日本語 | 中文 | EN] 切换胶囊（仅非抖音宿主）；
 *   2. 50 跳三段加速试炼（104 -> 120 -> 136 BPM + 同速分层 Fever + 金绳双摇 / 急停假动作绳 + 3 次破防飞配饰）；
 *   3. 3D 高光实物盲盒开箱仪式（读取 weapons_v2.png 实物图，零残影文字穿帮）；
 *   4. 零 Bug 战报结算卡（进度条杜绝“还差 0 分”，头像预留充足顶边距零削头，独立 Web 提供一键发到 X 炫耀）；
 *   5. 高清战报分享海报（先按 132px 测数字宽度再切 30px 画单位，彻底根除“42”与“分”叠字穿帮）。
 */

import {
  ROPE_SKINS,
  CHARACTER_ROSTER,
  GAME_CONFIG,
  POSE_INDEX,
  HERO_ANCHOR_META,
  FREESTYLE_DEMO_LIST,
  TRIAL_GOAL_DETAIL,
  SKIN_KEYS,
  rr,
  drawFitText,
  drawWeaponIcon,
  drawLockIcon,
  drawHeroPose,
  centeredBand,
  isPointInteractive,
} from '../game/SharedSession.js';
import { T, cycleLang, tierNameFor } from '../config/i18n.js';
import { SKIN_UNLOCKS } from '../platform/DouBridgeStore.js';

const BOX_ANIM_MS = 820;
const BOX_TOTAL_MS = 2300;

export function createDetailScene(session) {
  const { ctx, engine, audio, store } = session;
  let view = 'showcase'; // 'showcase' | 'playing' | 'gameover' | 'poster'
  let posterAt = 0;
  let posterToast = null;
  let showcaseToast = null;
  let demoTrickIdx = -1; // -1: 静态持绳, 0..4: 实时演示 5 大热门花式跳绳动作
  let shakeAt = 0;
  let lastTapAt = 0;
  const hit = {};

  function clearHits() {
    for (const k of Object.keys(hit)) hit[k] = null;
  }

  function syncShowcasePreview() {
    const ch = session.currentChar();
    const unlocked = store.isUnlocked(ch.id);
    engine.setAttractMode(false);
    engine.running = false;
    engine.showcasePreview = true;
    engine.stageKey = 'stage1';
    engine.trialCleared = false;
    engine.isFever = false;
    engine.stageNightBlend = 0;
    engine.feverBlend = 0;
    engine.hearts = 3;
    engine.setHero(ch.id, unlocked);
    engine.setSkin(session.currentSkinKey());
    engine.setShowcaseTrick(unlocked && demoTrickIdx >= 0 ? FREESTYLE_DEMO_LIST[demoTrickIdx] : null);
    audio.tryShowcaseAutoBgm();
  }

  function cycleFreestyleDemo() {
    const ch = session.currentChar();
    if (!store.isUnlocked(ch.id)) {
      shakeAt = performance.now();
      showcaseToast = { text: T().unlockHint(ch.unlockScore), at: performance.now() };
      store.vibrateShort();
      return;
    }
    demoTrickIdx += 1;
    if (demoTrickIdx >= FREESTYLE_DEMO_LIST.length) demoTrickIdx = -1;
    const trk = demoTrickIdx >= 0 ? FREESTYLE_DEMO_LIST[demoTrickIdx] : null;
    audio.unlock();
    audio.tryShowcaseAutoBgm();
    engine.setShowcaseTrick(trk);
    audio.playTone();
    store.vibrateShort();
  }

  function startDetailRun() {
    if (session.boxEquip) {
      const eq = session.boxEquip;
      session.boxEquip = null;
      if (eq.kind === 'skin' && store.isSkinUnlocked(eq.id)) {
        const idx = session.unlockedSkinKeys().indexOf(eq.id);
        if (idx >= 0) session.skinIdx = idx;
        store.setRopeSkin(eq.id);
      } else if (eq.kind === 'char' && store.isUnlocked(eq.id)) {
        const ci = CHARACTER_ROSTER.findIndex((c) => c.id === eq.id);
        if (ci >= 0) { session.charIdx = ci; store.setSelectedChar(eq.id); }
      }
    }

    const ch = session.currentChar();
    if (!store.isUnlocked(ch.id)) {
      shakeAt = performance.now();
      showcaseToast = { text: T().unlockHint(ch.unlockScore), at: performance.now() };
      store.vibrateShort();
      return;
    }

    if (session.gameoverTimer) {
      clearTimeout(session.gameoverTimer);
      session.gameoverTimer = null;
    }
    session.liveNotifiedUnlocks.clear();
    session.activeBox = null;
    session.banner = null;

    engine.setHero(ch.id, true);
    engine.setSkin(session.currentSkinKey());
    store.setSelectedChar(ch.id);
    store.setRopeSkin(session.currentSkinKey());

    audio.unlock();
    audio.startBgm('stage1');
    view = 'playing';
    clearHits();
    engine.start({ feedSafe: false, skipWarmup: false, trialGoal: TRIAL_GOAL_DETAIL });
  }

  function openBoxesOrResult(boxItems) {
    // 合并 Feed 试炼积攒的待开盲盒
    const merged = [...(boxItems || [])];
    if (session.pendingFeedBoxes.length) {
      for (const p of session.pendingFeedBoxes) {
        if (!store.hasOpenedBox(p.kind + ':' + p.id) && !merged.some((m) => m.kind === p.kind && m.id === p.id)) {
          merged.push(p);
        }
      }
      session.pendingFeedBoxes.length = 0;
    }

    if (merged.length) {
      store.markBoxOpened(merged.map((it) => it.kind + ':' + it.id));
      session.boxEquip = { kind: merged[0].kind, id: merged[0].id };
    } else {
      session.boxEquip = null;
    }

    session.gameoverTimer = setTimeout(() => {
      if (engine.running) return;
      view = 'gameover';
      clearHits();
      if (merged.length) {
        engine.clearTransientVisuals();
        session.activeBox = { items: merged, idx: 0, at: performance.now() };
        audio.playStageUp();
        engine.spawnConfetti(36);
      }
    }, 480);
  }

  function advanceBlindBox(now) {
    const box = session.activeBox;
    if (!box) return;
    if (box.idx + 1 < box.items.length) {
      box.idx += 1;
      box.at = now;
      audio.playStageUp();
      engine.spawnConfetti(24);
      return;
    }
    const last = box.items[box.items.length - 1];
    session.boxEquip = last ? { kind: last.kind, id: last.id } : null;
    session.activeBox = null;
  }

  function switchHero(dir) {
    session.userPickedChar = true;
    session.charIdx = (session.charIdx + dir + CHARACTER_ROSTER.length) % CHARACTER_ROSTER.length;
    syncShowcasePreview();
    audio.unlock();
    audio.playTone();
    store.vibrateShort();
  }

  function switchRopeSkin() {
    const tr = T();
    const list = session.unlockedSkinKeys();
    if (list.length <= 1) {
      const nextS = SKIN_UNLOCKS.find((s) => s.score > 0 && !store.isSkinUnlocked(s.id));
      if (nextS) {
        showcaseToast = { text: tr.ropeNextTip(tr.skins[nextS.id] || nextS.id, nextS.score), at: performance.now() };
      }
      shakeAt = performance.now();
      store.vibrateShort();
      return;
    }
    session.userPickedSkin = true;
    const cur = list.indexOf(session.currentSkinKey());
    session.skinIdx = (cur + 1) % list.length;
    const sk = session.currentSkinKey();
    engine.setSkin(sk);
    store.setRopeSkin(sk);
    audio.unlock();
    audio.playTone();
    store.vibrateShort();
  }

  /* @WEB_ONLY_START */
  /** X (Twitter) 病毒裂变一键发推 + ?foe= 好友破防墓碑战书链接（仅非抖音宿主独立网页启用，抖音打包时自动剥离外链） */
  function shareToX() {
    if (session.isDyHost) return;
    const tr = T();
    const run = session.lastRun;
    const score = run.score || 0;
    const clears = run.clears || score;
    const heroId = run.heroId || 'girl';
    const skinKey = run.skinKey || 'classic';
    const charName = tr.chars[heroId] || heroId;
    const skinName = tr.skins[skinKey] || skinKey;
    const crushedClears = (run.rivalCrushed && session.rivalFoe) ? session.rivalFoe.clears : null;
    const text = tr.tweetText(score, run.maxCombo || 0, charName, skinName, run.freestyleCount || 0, clears, crushedClears);
    let challengeUrl = '';
    try {
      if (typeof location !== 'undefined' && /^https?:/i.test(location.href)) {
        const base = location.href.split('?')[0].split('#')[0];
        const foeSeed = `${Math.max(1, clears)}_${skinKey}_${heroId}_${Math.max(1, score)}`;
        const fullChallenge = `${base}?foe=${encodeURIComponent(foeSeed)}`;
        if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(fullChallenge).catch(() => {});
        }
        if (!/127\.0\.0\.1|localhost/i.test(location.hostname)) {
          challengeUrl = fullChallenge;
        }
      }
    } catch (_) {}
    const intent = 'https://twitter.com/intent/tweet?text=' + encodeURIComponent(text) + (challengeUrl ? '&url=' + encodeURIComponent(challengeUrl) : '');
    try { window.open(intent, '_blank', 'noopener,noreferrer'); } catch (_) {}
  }

  function openCreatorProfile() {
    if (session.isDyHost) return;
    try { window.open('https://x.com/GrewpJ15806', '_blank', 'noopener,noreferrer'); } catch (_) {}
  }

  async function saveOrSharePosterPng() {
    if (session.isDyHost) return;
    const run = session.lastRun;
    const fileName = `rhythm-rope-50-${run.score || 0}.png`;
    try {
      const blob = await new Promise((r) => session.canvas.toBlob ? session.canvas.toBlob(r, 'image/png') : r(null));
      if (!blob) throw new Error('no-blob');
      const file = typeof File !== 'undefined' ? new File([blob], fileName, { type: 'image/png' }) : null;
      if (file && navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: T().title });
        posterToast = { text: '✓ Shared!', at: performance.now() };
        return;
      }
      const a = document.createElement('a');
      a.href = (window.URL || window.webkitURL).createObjectURL(blob);
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      posterToast = { text: '✓ PNG Saved!', at: performance.now() };
    } catch (_) {
      posterToast = { text: 'Long-press image to save', at: performance.now() };
    }
  }
  /* @WEB_ONLY_END */

  // ────────────────────────── 绘制：左上静音 & 右上三语切换胶囊（仅独立网页版） ──────────────────────────
  function drawTopWebControls(topY) {
    if (session.isDyHost) {
      hit.audioToggle = null;
      hit.langToggle = null;
      return;
    }
    // 左上音量小圆钮（局内自动下移至进度条与充能条下方左侧留白处，绝不与顶栏 50 跳胶囊重叠！）
    const ax = 56, ay = view === 'playing' ? (topY + 136) : (topY + 34), ar = 26;
    ctx.save();
    ctx.fillStyle = 'rgba(16, 18, 34, 0.62)';
    ctx.beginPath(); ctx.arc(ax, ay, ar, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.72)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(ax, ay, ar, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#FFFDF5';
    ctx.beginPath();
    ctx.moveTo(ax - 11, ay - 5); ctx.lineTo(ax - 5, ay - 5); ctx.lineTo(ax + 3, ay - 11);
    ctx.lineTo(ax + 3, ay + 11); ctx.lineTo(ax - 5, ay + 5); ctx.lineTo(ax - 11, ay + 5);
    ctx.closePath(); ctx.fill();
    if (audio.muted) {
      ctx.strokeStyle = '#FF5E7E'; ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.moveTo(ax - 13, ay - 13); ctx.lineTo(ax + 13, ay + 13); ctx.stroke();
    } else {
      ctx.strokeStyle = '#80FFEA'; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.arc(ax + 4, ay, 8, -0.7, 0.7); ctx.stroke();
    }
    ctx.restore();
    hit.audioToggle = { x: 8, y: ay - 44, w: 104, h: 88 };

    // 右上 [日本語 / 中文 / EN] 切换胶囊（仅在首屏橱窗显示，局内不干扰跳绳）
    if (view === 'showcase') {
      const label = `🌐 ${T().badge}`;
      const lw = 124, lh = 46, lx = session.W - lw - 22, ly = ay - lh * 0.5;
      ctx.save();
      ctx.fillStyle = 'rgba(16, 18, 34, 0.72)';
      rr(ctx, lx, ly, lw, lh, 23); ctx.fill();
      ctx.strokeStyle = 'rgba(255, 214, 102, 0.85)'; ctx.lineWidth = 2.2;
      rr(ctx, lx, ly, lw, lh, 23); ctx.stroke();
      ctx.fillStyle = '#FFE9A8';
      drawFitText(ctx, label, lx + lw * 0.5, ly + lh * 0.5, 20, lw - 18);
      ctx.restore();
      hit.langToggle = { x: lx - 12, y: ly - 20, w: lw + 24, h: 88 };
    } else {
      hit.langToggle = null;
    }
  }

  // ────────────────────────── 绘制：首屏近景潮玩橱窗 + 3秒情境赌注卡 ──────────────────────────
  function drawShowcase(now) {
    const W = session.W, H = session.H;
    const tr = T();
    const cx = W * 0.5;
    const top0 = Math.max(24, session.regions.safeTop + 12);
    const band = centeredBand(session.regions, top0, H - 40, 14);
    const ch = session.currentChar();
    const unlocked = store.isUnlocked(ch.id);

    drawTopWebControls(top0);

    // 1) 主标题
    const titleY = top0 + 88;
    ctx.save();
    ctx.font = `900 66px ${session.uiFont}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.lineJoin = 'round';
    ctx.fillStyle = '#3D1D1E';
    for (let i = 8; i >= 3; i--) ctx.fillText(tr.title, cx, titleY + i);
    ctx.strokeStyle = '#3D1D1E';
    ctx.lineWidth = 16;
    ctx.strokeText(tr.title, cx, titleY);
    ctx.fillStyle = '#FFD166';
    ctx.fillText(tr.title, cx, titleY + 2);
    ctx.fillStyle = '#FFF8DC';
    ctx.fillText(tr.title, cx, titleY - 1);
    ctx.restore();

    // 2) 3 秒病毒情境赌注双行黑金提示卡（像 merokano 一样一眼看懂为什么必须跳满 50 下！）
    const hookY = titleY + 22;
    const hookW = Math.min(660, band.width);
    const hookH = 88;
    ctx.save();
    ctx.fillStyle = 'rgba(18, 16, 36, 0.82)';
    rr(ctx, cx - hookW * 0.5, hookY, hookW, hookH, 24); ctx.fill();
    ctx.strokeStyle = 'rgba(255, 214, 102, 0.78)';
    ctx.lineWidth = 2.5;
    rr(ctx, cx - hookW * 0.5, hookY, hookW, hookH, 24); ctx.stroke();
    ctx.fillStyle = '#FFE680';
    drawFitText(ctx, tr.subHook, cx, hookY + 28, 22, hookW - 34);
    ctx.fillStyle = '#FFB8CC';
    drawFitText(ctx, `${tr.subStakes}  ❤❤❤`, cx, hookY + 62, 20, hookW - 34, '800');
    ctx.restore();

    // 3) 个人最高纪录胶囊（若带 ?foe= 好友战书链接打开，优先展示红金好友战书挑衅条！）
    const bestY = hookY + hookH + 12;
    if (!session.isDyHost && session.rivalFoe && tr.foeShowcasePill) {
      const foe = session.rivalFoe;
      const foeText = tr.foeShowcasePill(foe.clears, tr.skins[foe.skinKey] || foe.skinKey);
      ctx.save();
      ctx.font = `900 20px ${session.uiFont}`;
      const fpW = Math.min(band.width, Math.max(320, ctx.measureText(foeText).width + 44));
      ctx.fillStyle = 'rgba(78, 12, 28, 0.94)';
      rr(ctx, cx - fpW * 0.5, bestY, fpW, 42, 21); ctx.fill();
      ctx.strokeStyle = '#FFD166'; ctx.lineWidth = 2.4;
      rr(ctx, cx - fpW * 0.5, bestY, fpW, 42, 21); ctx.stroke();
      ctx.fillStyle = '#FFE89E';
      drawFitText(ctx, foeText, cx, bestY + 21, 19, fpW - 26);
      ctx.restore();
    } else {
      const bestText = tr.bestPill(session.best || 0, (session.best || 0) >= 50);
      ctx.save();
      ctx.font = `800 21px ${session.uiFont}`;
      const bpW = Math.min(band.width, Math.max(250, ctx.measureText(bestText).width + 44));
      ctx.fillStyle = 'rgba(255, 252, 245, 0.90)';
      rr(ctx, cx - bpW * 0.5, bestY, bpW, 40, 20); ctx.fill();
      ctx.fillStyle = '#B84324';
      drawFitText(ctx, bestText, cx, bestY + 20, 20, bpW - 24);
      ctx.restore();
    }

    // 3.5) 5 大热门花式跳绳实时预览胶囊（一键在主场圆台循环观看：钟摆鬼步 / 交叉跳 / 八字侧甩 / 极速双摇 / 交叉双摇·隼！）
    if (unlocked && tr.tricks) {
      const trkKey = demoTrickIdx >= 0 ? FREESTYLE_DEMO_LIST[demoTrickIdx] : null;
      const trickLabel = trkKey
        ? tr.trickDemoActive(tr.tricks[trkKey] || trkKey, demoTrickIdx + 1, FREESTYLE_DEMO_LIST.length)
        : tr.trickDemoIdle;
      const trickY = bestY + 52;
      const prTrick = session.pressScale('trickDemo');
      ctx.save();
      ctx.font = `900 21px ${session.uiFont}`;
      const tkW = Math.min(band.width, Math.max(330, ctx.measureText(trickLabel).width + 48));
      ctx.translate(cx, trickY + 22);
      ctx.scale(prTrick, prTrick);
      ctx.fillStyle = trkKey ? 'rgba(56, 16, 62, 0.90)' : 'rgba(16, 28, 48, 0.84)';
      rr(ctx, -tkW * 0.5, -22, tkW, 44, 22); ctx.fill();
      ctx.strokeStyle = trkKey ? '#FF66C4' : '#00F5D4';
      ctx.lineWidth = 2.4;
      rr(ctx, -tkW * 0.5, -22, tkW, 44, 22); ctx.stroke();
      ctx.fillStyle = trkKey ? '#FFE4F7' : '#A6FFF2';
      drawFitText(ctx, trickLabel, 0, 0, 20, tkW - 28);
      ctx.restore();
      hit.trickDemo = { x: cx - tkW * 0.5 - 18, y: trickY - 22, w: tkW + 36, h: 88 };
    } else {
      hit.trickDemo = null;
    }

    // 4) 左右切人圆钮（围绕近景大主角腰侧，热区 >= 110x140）
    const arrowY = engine.groundY - GAME_CONFIG.anchors.heroDrawSize * 0.42;
    for (const [ax, dir, pid] of [[78, -1, 'left'], [W - 78, 1, 'right']]) {
      const sc = session.pressScale(pid);
      ctx.save();
      ctx.translate(ax, arrowY);
      ctx.scale(sc, sc);
      ctx.fillStyle = 'rgba(255, 250, 242, 0.94)';
      ctx.beginPath(); ctx.arc(0, 0, 38, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#FF8255'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(0, 0, 38, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#D94B30';
      ctx.beginPath();
      if (dir < 0) { ctx.moveTo(8, -13); ctx.lineTo(-9, 0); ctx.lineTo(8, 13); }
      else { ctx.moveTo(-8, -13); ctx.lineTo(9, 0); ctx.lineTo(-8, 13); }
      ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    hit.left = { x: 10, y: arrowY - 72, w: 140, h: 144 };
    hit.right = { x: W - 150, y: arrowY - 72, w: 140, h: 144 };

    // 5) 脚底紧凑控制组：名牌（未解锁隐藏角色显示神秘『★ 隐藏角色 · ？？？』不剧透！）+ 武器胶囊 + 开始试炼大按钮
    const nameY = engine.groundY + 26;
    const charName = (!unlocked && ch.secret && tr.secretNames && tr.secretNames[ch.id])
      ? tr.secretNames[ch.id]
      : (tr.chars[ch.id] || ch.name);
    ctx.save();
    ctx.font = `900 24px ${session.uiFont}`;
    const nw = Math.max(248, ctx.measureText(charName).width + (unlocked ? 56 : 84));
    ctx.fillStyle = unlocked ? 'rgba(255, 252, 246, 0.95)' : 'rgba(24, 20, 48, 0.92)';
    rr(ctx, cx - nw * 0.5, nameY - 23, nw, 46, 23); ctx.fill();
    ctx.strokeStyle = unlocked ? 'rgba(255, 130, 85, 0.65)' : '#FFE66D'; ctx.lineWidth = 2.4;
    rr(ctx, cx - nw * 0.5, nameY - 23, nw, 46, 23); ctx.stroke();
    ctx.fillStyle = unlocked ? '#2B2220' : '#FFE9A8';
    drawFitText(ctx, charName, cx - (unlocked ? 0 : 12), nameY, 23, nw - 44);
    if (!unlocked) drawLockIcon(ctx, cx + nw * 0.5 - 30, nameY, 18);
    ctx.restore();

    // 武器胶囊
    const sKey = session.currentSkinKey();
    const sCfg = ROPE_SKINS[sKey];
    const uCount = session.unlockedSkinKeys().length;
    const nextSk = SKIN_UNLOCKS.find((s) => s.score > 0 && !store.isSkinUnlocked(s.id));
    const skinLabel = uCount <= 1 && nextSk
      ? `${tr.ropePrefix}：${tr.skins[sKey]} · ${tr.ropeNextTip(tr.skins[nextSk.id], nextSk.score)}`
      : `${tr.ropePrefix}：${tr.skins[sKey]}  ▶`;
    const skinY = nameY + 58;
    const skW = Math.min(band.width, Math.max(290, skinLabel.length * 22 + 58));
    const prSkin = session.pressScale('skin');
    ctx.save();
    ctx.translate(cx, skinY);
    ctx.scale(prSkin, prSkin);
    ctx.fillStyle = 'rgba(20, 22, 42, 0.86)';
    rr(ctx, -skW * 0.5, -26, skW, 52, 26); ctx.fill();
    ctx.strokeStyle = sCfg.color || '#FFFFFF'; ctx.lineWidth = 2.5;
    rr(ctx, -skW * 0.5, -26, skW, 52, 26); ctx.stroke();
    ctx.fillStyle = '#FFFDF5';
    drawFitText(ctx, skinLabel, 0, 0, 22, skW - 34);
    ctx.restore();
    hit.skin = { x: cx - skW * 0.5 - 24, y: skinY - 44, w: skW + 48, h: 88 };

    // 开始试炼主按钮（独立网页版留出底部创作者引流署名空间，防止贴边裁切）
    const playY = Math.min(H - (session.isDyHost ? 82 : 108), skinY + 94);
    const btnW = Math.min(390, band.width - 20);
    const btnH = 92;
    const breathe = 1 + 0.024 * Math.sin(now * 0.004);
    const prPlay = session.pressScale('play');
    let shk = 0;
    if (shakeAt && now - shakeAt < 260) {
      shk = Math.sin(((now - shakeAt) / 260) * Math.PI * 5) * 8 * (1 - (now - shakeAt) / 260);
    }
    ctx.save();
    ctx.translate(cx + shk, playY);
    ctx.scale(breathe * prPlay, breathe * prPlay);
    if (unlocked) {
      ctx.fillStyle = '#C83E24';
      rr(ctx, -btnW * 0.5, -btnH * 0.5 + 7, btnW, btnH, btnH * 0.5); ctx.fill();
      ctx.fillStyle = '#FF6242';
      rr(ctx, -btnW * 0.5, -btnH * 0.5, btnW, btnH, btnH * 0.5); ctx.fill();
      ctx.fillStyle = '#FF9C66';
      rr(ctx, -btnW * 0.5 + 8, -btnH * 0.5 + 5, btnW - 16, btnH * 0.42, btnH * 0.22); ctx.fill();
      ctx.strokeStyle = '#FFF7EA'; ctx.lineWidth = 4;
      rr(ctx, -btnW * 0.5 + 2, -btnH * 0.5 + 2, btnW - 4, btnH - 4, (btnH - 4) * 0.5); ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      drawFitText(ctx, tr.startBtn, 0, 0, 38, btnW - 48);
    } else {
      ctx.fillStyle = '#A89F98';
      rr(ctx, -btnW * 0.5, -btnH * 0.5, btnW, btnH, btnH * 0.5); ctx.fill();
      ctx.strokeStyle = '#FFF7EA'; ctx.lineWidth = 3;
      rr(ctx, -btnW * 0.5 + 2, -btnH * 0.5 + 2, btnW - 4, btnH - 4, (btnH - 4) * 0.5); ctx.stroke();
      ctx.fillStyle = '#4A3B34';
      drawFitText(ctx, tr.lockedBtn(ch.unlockScore), 0, 0, 28, btnW - 44);
    }
    ctx.restore();
    hit.play = {
      x: cx - btnW * 0.5 - 30,
      y: playY - 52,
      w: btnW + 60,
      h: session.isDyHost ? Math.max(108, H - (playY - 52)) : (btnH + 14),
    };

    // 独立 Web / X 版创作者引流署名胶囊（抖音小站端完全隐藏）
    if (!session.isDyHost) {
      const crLabel = '✦ Built by @GrewpJ15806 · DeckLoom ↗';
      const crY = Math.min(H - 28, playY + 78);
      ctx.save();
      ctx.font = `700 17px ${session.uiFont}`;
      const crW = Math.min(band.width, ctx.measureText(crLabel).width + 38);
      const crH = 34;
      ctx.fillStyle = 'rgba(14, 18, 36, 0.72)';
      rr(ctx, cx - crW * 0.5, crY - crH * 0.5, crW, crH, crH * 0.5); ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.36)';
      ctx.lineWidth = 1.6;
      rr(ctx, cx - crW * 0.5, crY - crH * 0.5, crW, crH, crH * 0.5); ctx.stroke();
      ctx.fillStyle = 'rgba(232, 245, 255, 0.94)';
      drawFitText(ctx, crLabel, cx, crY, 17, crW - 22, '700');
      ctx.restore();
      hit.creatorLink = { x: cx - crW * 0.5 - 12, y: crY - 24, w: crW + 24, h: 48 };
    } else {
      hit.creatorLink = null;
    }

    // 轻提示气泡
    if (showcaseToast && now - showcaseToast.at < 2100) {
      const ty = skinY - 54;
      ctx.save();
      ctx.font = `800 21px ${session.uiFont}`;
      const tw = Math.min(band.width, ctx.measureText(showcaseToast.text).width + 48);
      ctx.fillStyle = 'rgba(16, 12, 30, 0.92)';
      rr(ctx, cx - tw * 0.5, ty - 22, tw, 44, 22); ctx.fill();
      ctx.strokeStyle = '#FFD166'; ctx.lineWidth = 2.5;
      rr(ctx, cx - tw * 0.5, ty - 22, tw, 44, 22); ctx.stroke();
      ctx.fillStyle = '#FFE9A8';
      drawFitText(ctx, showcaseToast.text, cx, ty, 21, tw - 24);
      ctx.restore();
    }
  }

  // ────────────────────────── 绘制：高光 3D 实物盲盒开箱仪式（零残影穿帮） ──────────────────────────
  function drawBlindBoxCeremony(now) {
    const box = session.activeBox;
    if (!box) return;
    const W = session.W, H = session.H;
    const tr = T();
    const item = box.items[box.idx % box.items.length];
    const age = Math.max(0, now - box.at);
    const t = Math.min(1, age / BOX_ANIM_MS);
    const cx = W * 0.5, cy = H * 0.45;

    // 深色干净遮罩：彻底压住底层舞台，零残影文字穿帮，且避免 C2D-06 Android/iOS 原生 2D 半透明底色污染后续放射渐变！
    ctx.save();
    ctx.fillStyle = '#0B0E1D';
    ctx.fillRect(0, 0, W, H);

    // 旋转金色放射光芒（双层赛璐璐金色光束，零逐帧 CanvasGradient 创建）
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(age * 0.0014);
    for (let i = 0; i < 12; i++) {
      ctx.rotate(Math.PI / 6);
      ctx.fillStyle = 'rgba(255, 224, 118, 0.14)';
      ctx.beginPath(); ctx.moveTo(-18, -36); ctx.lineTo(18, -36); ctx.lineTo(0, -H * 0.44); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255, 236, 156, 0.20)';
      ctx.beginPath(); ctx.moveTo(-12, -36); ctx.lineTo(12, -36); ctx.lineTo(0, -H * 0.26); ctx.closePath(); ctx.fill();
    }
    ctx.restore();

    if (t < 0.56) {
      // 前 0.46s：3D 礼盒掉落高频抖动蓄力（开盖后完全退场，绝不叠在武器背后抢戏穿帮！）
      const shake = Math.sin(age * 0.06) * 14 * (t / 0.56);
      const bw = 196, bh = 166;
      ctx.save();
      ctx.translate(cx + shake, cy);
      ctx.fillStyle = '#FF6B4A';
      rr(ctx, -bw * 0.5, -bh * 0.5, bw, bh, 28); ctx.fill();
      ctx.strokeStyle = '#FFF7EA'; ctx.lineWidth = 6;
      rr(ctx, -bw * 0.5, -bh * 0.5, bw, bh, 28); ctx.stroke();
      ctx.fillStyle = '#FFD166';
      ctx.fillRect(-18, -bh * 0.5, 36, bh);
      ctx.fillRect(-bw * 0.5, -16, bw, 32);
      ctx.restore();
    } else {
      // 开盖瞬间：居中弹出高光 3D 武器实物图标或新角色完整立绘！
      const popK = Math.min(1, (t - 0.56) / 0.44);
      const scale = 0.55 + 0.45 * (1 - Math.pow(1 - popK, 2)) + 0.03 * Math.sin(now * 0.006);

      // 顶部标题胶囊
      const hd = tr.boxOpenedTitle(item.kind === 'char', box.idx + 1, box.items.length);
      ctx.fillStyle = '#151128';
      rr(ctx, cx - 230, Math.max(88, session.regions.safeTop + 34), 460, 52, 26); ctx.fill();
      ctx.strokeStyle = item.color || '#FFD166'; ctx.lineWidth = 3;
      rr(ctx, cx - 230, Math.max(88, session.regions.safeTop + 34), 460, 52, 26); ctx.stroke();
      ctx.fillStyle = '#FFFDF5';
      drawFitText(ctx, hd, cx, Math.max(88, session.regions.safeTop + 34) + 26, 25, 420);

      // 圆形同心柔光舞台底座
      for (const [rad, ga] of [[186, 0.10], [134, 0.14], [84, 0.18]]) {
        ctx.fillStyle = `rgba(255, 245, 200, ${ga})`;
        ctx.beginPath(); ctx.arc(cx, cy - 20, rad, 0, Math.PI * 2); ctx.fill();
      }

      ctx.save();
      ctx.translate(cx, cy - 24);
      ctx.scale(scale, scale);
      if (item.kind === 'char') {
        const heroImg = engine.assets.heroes[item.id];
        drawHeroPose(ctx, heroImg, POSE_INDEX.ready, 0, 155, 340, { timeSec: now / 1000 });
      } else {
        drawWeaponIcon(ctx, engine.assets.images.weaponsSheet, item.id, 0, 0, 270);
      }
      ctx.restore();

      // 物品大名称 + 魔性梗标签
      ctx.save();
      ctx.font = `900 48px ${session.uiFont}`;
      ctx.textAlign = 'center';
      ctx.strokeStyle = '#2B1418'; ctx.lineWidth = 12;
      ctx.strokeText(item.name, cx, cy + 168);
      ctx.fillStyle = '#FFF4C2';
      ctx.fillText(item.name, cx, cy + 168);

      const tagW = Math.min(640, W - 56);
      ctx.fillStyle = '#FFD166';
      rr(ctx, cx - tagW * 0.5, cy + 196, tagW, 54, 27); ctx.fill();
      ctx.strokeStyle = '#FFF7EA'; ctx.lineWidth = 3;
      rr(ctx, cx - tagW * 0.5, cy + 196, tagW, 54, 27); ctx.stroke();
      ctx.fillStyle = '#4E3006';
      drawFitText(ctx, item.tag, cx, cy + 223, 24, tagW - 36);

      // 底部点击继续
      const nextHint = tr.boxTapNext(box.idx + 1 >= box.items.length);
      ctx.fillStyle = '#FFE27A';
      drawFitText(ctx, nextHint, cx, H - 116, 26, W - 80);
      ctx.restore();
    }
    ctx.restore();
  }

  // ────────────────────────── 绘制：零 Bug 战报结算卡（含 X 分享裂变入口） ──────────────────────────
  function drawResultCard(now) {
    const W = session.W, H = session.H;
    const tr = T();
    const run = session.lastRun;
    const score = run.score || 0;
    const cleared50 = (run.clears || score) >= TRIAL_GOAL_DETAIL;
    const hasNew = session.newlyUnlockedChars.length > 0 || session.newlyUnlockedSkins.length > 0;
    const band = centeredBand(session.regions, session.regions.safeTop, session.regions.safeBottom, 16);
    const cardW = Math.min(620, band.width);
    const cardH = hasNew ? 716 : 656;
    const cx = W * 0.5;
    const x0 = cx - cardW * 0.5;
    const y0 = Math.max(session.regions.safeTop + 22, (H - cardH) * 0.5);
    const chNow = CHARACTER_ROSTER.find((c) => c.id === run.heroId) || CHARACTER_ROSTER[0];
    const themeCol = cleared50 ? '#12A88B' : (chNow.theme || '#FF7EB3');

    ctx.save();
    ctx.fillStyle = 'rgba(8, 10, 22, 0.68)';
    ctx.fillRect(0, 0, W, H);

    // 礼券卡片主体
    ctx.fillStyle = 'rgba(0,0,0,0.34)';
    rr(ctx, x0 + 8, y0 + 14, cardW - 16, cardH - 4, 42); ctx.fill();
    ctx.fillStyle = '#FFF7EC';
    rr(ctx, x0, y0, cardW, cardH, 40); ctx.fill();
    ctx.fillStyle = themeCol;
    rr(ctx, x0 + 6, y0 + 6, cardW - 12, 124, 34); ctx.fill();
    ctx.strokeStyle = '#4A2B29'; ctx.lineWidth = 8;
    rr(ctx, x0, y0, cardW, cardH, 40); ctx.stroke();

    // 顶栏标题 + 称号章
    const headTitle = cleared50 ? tr.reportClear : tr.reportFail(Math.max(1, TRIAL_GOAL_DETAIL - (run.clears || score)));
    ctx.fillStyle = '#FFFDF5';
    ctx.textAlign = 'left';
    ctx.font = `900 31px ${session.uiFont}`;
    ctx.fillText(headTitle, x0 + 34, y0 + 58, cardW - 210);

    const tier = tierNameFor(score);
    ctx.fillStyle = 'rgba(255, 253, 245, 0.94)';
    ctx.font = `900 20px ${session.uiFont}`;
    const tw = Math.min(240, ctx.measureText(tier).width + 34);
    rr(ctx, x0 + 34, y0 + 74, tw, 34, 17); ctx.fill();
    ctx.fillStyle = '#4A2B29';
    drawFitText(ctx, tier, x0 + 34 + tw * 0.5, y0 + 91, 19, tw - 18);

    // 右上角角色反应徽章（开心 Pose 0 vs 委屈坐地 Pose 3，预留充足顶距绝不削双马尾/丸子头！）
    {
      const bx = x0 + cardW - 96, by = y0 + 98, br = 66;
      ctx.fillStyle = '#FFF2E2';
      ctx.beginPath(); ctx.arc(bx, by, br, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#4A2B29'; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.arc(bx, by, br, 0, Math.PI * 2); ctx.stroke();
      const heroImg = engine.assets.heroes[chNow.id];
      const pose = (cleared50 || score >= 25) ? POSE_INDEX.ready : POSE_INDEX.ko;
      drawHeroPose(ctx, heroImg, pose, bx, by + 46, 112, { timeSec: now / 1000 });
    }

    // 核心大号分数 + 单位（先在 94px 下精确测量数字宽度，再画 26px 单位，0 叠字！）
    const scoreBaseY = y0 + 240;
    const scoreStr = String(score);
    ctx.font = `900 94px ${session.uiFont}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    const numW = ctx.measureText(scoreStr).width;
    ctx.strokeStyle = '#4A2B29'; ctx.lineWidth = 12; ctx.lineJoin = 'round';
    ctx.strokeText(scoreStr, cx - 12, scoreBaseY);
    ctx.fillStyle = '#F05432';
    ctx.fillText(scoreStr, cx - 12, scoreBaseY);
    ctx.fillStyle = '#4A2B29';
    ctx.font = `900 26px ${session.uiFont}`;
    ctx.textAlign = 'left';
    ctx.fillText(tr.unitJump, cx - 12 + numW * 0.5 + 12, scoreBaseY - 4);

    // 扎心/通关动态评语（战书模式下优先播报是否当场处刑好友破防墓碑！）+ 历史统计
    const goal = session.nextBlindGoal(score);
    const clearsNow = run.clears || score;
    const quipText = (!session.isDyHost && session.rivalFoe && tr.foeCrushedReport && tr.foeFailedReport)
      ? (run.rivalCrushed || clearsNow > session.rivalFoe.clears
          ? tr.foeCrushedReport(session.rivalFoe.clears)
          : tr.foeFailedReport(session.rivalFoe.clears, Math.max(1, session.rivalFoe.clears + 1 - clearsNow)))
      : tr.quip(score, goal);
    ctx.fillStyle = '#C83E1D';
    drawFitText(ctx, quipText, cx, scoreBaseY + 42, 22, cardW - 56);
    ctx.fillStyle = '#6B5546';
    drawFitText(ctx, tr.statsLine(run.maxCombo || 0, session.best || 0, run.freestyleCount || 0), cx, scoreBaseY + 78, 20, cardW - 56, '700');

    // 下一盲盒进度条（goal.need 恒 >= 1，全解锁自动切换全图鉴横幅，彻底消灭“还差 0 分”！）
    const barW = cardW - 76, barH = 44, barX = cx - barW * 0.5, barY = scoreBaseY + 104;
    const effBest = Math.max(session.best || 0, score);
    const barRatio = goal ? Math.max(0.12, Math.min(0.96, effBest / Math.max(1, goal.score))) : 1;
    const fillBw = Math.max(44, barW * barRatio);
    ctx.fillStyle = '#EADBCF';
    rr(ctx, barX, barY, barW, barH, 22); ctx.fill();
    ctx.fillStyle = themeCol;
    rr(ctx, barX, barY, fillBw, barH, 22); ctx.fill();
    ctx.fillStyle = 'rgba(255, 244, 196, 0.34)';
    rr(ctx, barX + 6, barY + 4, Math.max(24, fillBw - 12), barH * 0.42, 11); ctx.fill();
    ctx.strokeStyle = '#4A2B29'; ctx.lineWidth = 3;
    rr(ctx, barX, barY, barW, barH, 22); ctx.stroke();
    const barText = goal ? tr.nextBoxBar(goal.name, goal.need) : tr.allBoxDone(tier);
    ctx.strokeStyle = 'rgba(54, 28, 24, 0.88)'; ctx.lineWidth = 4.5;
    ctx.font = `900 21px ${session.uiFont}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.strokeText(barText, cx, barY + barH * 0.5 + 1);
    ctx.fillStyle = '#FFFDF5';
    ctx.fillText(barText, cx, barY + barH * 0.5 + 1);

    if (hasNew) {
      const unlockList = [
        ...session.newlyUnlockedChars.map((id) => tr.chars[id] || id),
        ...session.newlyUnlockedSkins.map((id) => tr.skins[id] || id),
      ];
      const uy = barY + barH + 12;
      ctx.fillStyle = '#FFD166';
      rr(ctx, barX + 16, uy, barW - 32, 42, 21); ctx.fill();
      ctx.strokeStyle = '#4A2B29'; ctx.lineWidth = 2.5;
      rr(ctx, barX + 16, uy, barW - 32, 42, 21); ctx.stroke();
      ctx.fillStyle = '#4E3006';
      const summaryLine = tr.summarizeUnlocks ? tr.summarizeUnlocks(unlockList, false) : tr.unlockedInline(unlockList.slice(0, 2).join(' / '), false);
      drawFitText(ctx, summaryLine, cx, uy + 21, 20, barW - 56);
    }

    // 底部操作按钮区
    const btn1Y = y0 + cardH - 208;
    const btn1W = cardW - 76, btn1H = 84, btn1X = cx - btn1W * 0.5;
    const pr1 = session.pressScale('restart');
    ctx.save();
    ctx.translate(cx, btn1Y + btn1H * 0.5); ctx.scale(pr1, pr1);
    ctx.fillStyle = '#C83E24';
    rr(ctx, -btn1W * 0.5, -btn1H * 0.5 + 6, btn1W, btn1H, 42); ctx.fill();
    ctx.fillStyle = '#FF6242';
    rr(ctx, -btn1W * 0.5, -btn1H * 0.5, btn1W, btn1H, 42); ctx.fill();
    ctx.fillStyle = '#FF9C66';
    rr(ctx, -btn1W * 0.5 + 8, -btn1H * 0.5 + 5, btn1W - 16, btn1H * 0.42, 20); ctx.fill();
    ctx.strokeStyle = '#FFF7EA'; ctx.lineWidth = 3.5;
    rr(ctx, -btn1W * 0.5 + 2, -btn1H * 0.5 + 2, btn1W - 4, btn1H - 4, 40); ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    drawFitText(ctx, session.boxEquip ? tr.btnEquipRetry : tr.btnRetry, 0, 0, 30, btn1W - 40);
    ctx.restore();
    hit.restart = { x: btn1X - 10, y: btn1Y - 10, w: btn1W + 20, h: btn1H + 20 };

    // 第二行按钮：抖音容器显示 [换人/换绳 | 炫耀海报]；独立 X/Web 额外提供第 3 颗黑色高光 [𝕏 发到 X] 按钮！
    const row2Y = btn1Y + 102;
    const row2H = 78;
    if (session.isDyHost) {
      const gap = 22;
      const w2 = (btn1W - gap) * 0.5;
      drawSubButton(btn1X, row2Y, w2, row2H, tr.btnSwitch, 'light', session.pressScale('switchChar'));
      drawSubButton(btn1X + w2 + gap, row2Y, w2, row2H, tr.btnPoster, 'neon', session.pressScale('poster'));
      hit.switchChar = { x: btn1X - 8, y: row2Y - 8, w: w2 + 16, h: row2H + 24 };
      hit.poster = { x: btn1X + w2 + gap - 8, y: row2Y - 8, w: w2 + 16, h: row2H + 24 };
      hit.shareX = null;
    } else {
      const gap = 14;
      const w3 = (btn1W - gap * 2) / 3;
      drawSubButton(btn1X, row2Y, w3, row2H, tr.btnSwitch, 'light', session.pressScale('switchChar'));
      drawSubButton(btn1X + w3 + gap, row2Y, w3, row2H, tr.btnPoster, 'neon', session.pressScale('poster'));
      drawSubButton(btn1X + (w3 + gap) * 2, row2Y, w3, row2H, `𝕏 ${tr.btnShareX}`, 'xdark', session.pressScale('shareX'));
      hit.switchChar = { x: btn1X - 6, y: row2Y - 8, w: w3 + 12, h: row2H + 24 };
      hit.poster = { x: btn1X + w3 + gap - 6, y: row2Y - 8, w: w3 + 12, h: row2H + 24 };
      hit.shareX = { x: btn1X + (w3 + gap) * 2 - 6, y: row2Y - 8, w: w3 + 12, h: row2H + 24 };
    }

    ctx.restore();
  }

  function drawSubButton(x, y, w, h, label, style, scale) {
    ctx.save();
    ctx.translate(x + w * 0.5, y + h * 0.5);
    ctx.scale(scale, scale);
    if (style === 'light') {
      ctx.fillStyle = '#F5EBE0';
      rr(ctx, -w * 0.5, -h * 0.5, w, h, 28); ctx.fill();
      ctx.strokeStyle = '#B89F8D'; ctx.lineWidth = 2.5;
      rr(ctx, -w * 0.5, -h * 0.5, w, h, 28); ctx.stroke();
      ctx.fillStyle = '#4E3C30';
      drawFitText(ctx, label, 0, 0, 23, w - 22);
    } else if (style === 'xdark') {
      ctx.fillStyle = '#0F1419';
      rr(ctx, -w * 0.5, -h * 0.5, w, h, 28); ctx.fill();
      ctx.strokeStyle = '#8BE9FD'; ctx.lineWidth = 2.8;
      rr(ctx, -w * 0.5, -h * 0.5, w, h, 28); ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      drawFitText(ctx, label, 0, 0, 22, w - 20);
    } else {
      ctx.fillStyle = '#181A2E';
      rr(ctx, -w * 0.5, -h * 0.5, w, h, 28); ctx.fill();
      ctx.strokeStyle = '#00F5D4'; ctx.lineWidth = 3.2;
      rr(ctx, -w * 0.5 + 1.5, -h * 0.5 + 1.5, w - 3, h - 3, 26); ctx.stroke();
      ctx.fillStyle = '#FFFDF5';
      drawFitText(ctx, label, 0, 0, 23, w - 22);
    }
    ctx.restore();
  }

  // ────────────────────────── 绘制：零叠字高清炫耀战报海报 ──────────────────────────
  function drawSharePoster(now) {
    const W = session.W, H = session.H;
    const tr = T();
    const run = session.lastRun;
    const score = run.score || 0;
    const cx = W * 0.5;
    const bgImg = engine.assets.images.bgNight || engine.assets.images.bgDay;

    if (bgImg) engine.drawBgCover(ctx, bgImg, W, H);
    else { ctx.fillStyle = '#15182E'; ctx.fillRect(0, 0, W, H); }

    ctx.save();
    ctx.fillStyle = 'rgba(8, 10, 24, 0.56)';
    ctx.fillRect(0, 0, W, 240);
    ctx.fillStyle = 'rgba(8, 10, 24, 0.24)';
    ctx.fillRect(0, 240, W, 130);

    ctx.fillStyle = 'rgba(8, 10, 24, 0.26)';
    ctx.fillRect(0, H - 390, W, 130);
    ctx.fillStyle = 'rgba(8, 10, 24, 0.68)';
    ctx.fillRect(0, H - 260, W, 260);

    const top0 = Math.max(48, session.regions.safeTop + 16);
    // 标题
    const titleY = top0 + 64;
    ctx.font = `900 68px ${session.uiFont}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.lineJoin = 'round';
    ctx.strokeStyle = '#2A1418'; ctx.lineWidth = 16;
    ctx.strokeText(tr.title, cx, titleY);
    ctx.fillStyle = '#FFE999';
    ctx.fillText(tr.title, cx, titleY);

    // 称号印章
    const tier = `★ ${tierNameFor(score)} ★`;
    const rankY = titleY + 20;
    ctx.font = `900 25px ${session.uiFont}`;
    const rw = Math.min(540, ctx.measureText(tier).width + 52);
    ctx.fillStyle = 'rgba(12, 46, 54, 0.88)';
    rr(ctx, cx - rw * 0.5, rankY, rw, 46, 23); ctx.fill();
    ctx.strokeStyle = '#00F5D4'; ctx.lineWidth = 3;
    rr(ctx, cx - rw * 0.5, rankY, rw, 46, 23); ctx.stroke();
    ctx.fillStyle = '#80FFEA';
    drawFitText(ctx, tier, cx, rankY + 23, 24, rw - 28);

    // 超大号流金战绩数字 + 单位（核心修复：必须在 128px 字号下先 measureText，绝不先切 30px 再测！）
    const scoreY = rankY + 158;
    const scoreStr = String(score);
    ctx.font = `900 128px ${session.uiFont}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    const bigScoreW = ctx.measureText(scoreStr).width;
    ctx.strokeStyle = '#2A1418'; ctx.lineWidth = 20;
    ctx.strokeText(scoreStr, cx - 16, scoreY);
    ctx.fillStyle = '#FF9F1C';
    ctx.fillText(scoreStr, cx - 16, scoreY + 3);
    ctx.fillStyle = '#FFE98A';
    ctx.fillText(scoreStr, cx - 16, scoreY - 1);

    // 单位“下 / 回 / x”放在大数字墨迹框右边缘 +18px 处，100% 零重叠！
    ctx.font = `900 32px ${session.uiFont}`;
    ctx.textAlign = 'left';
    ctx.strokeStyle = '#2A1418'; ctx.lineWidth = 8;
    const unitX = cx - 16 + bigScoreW * 0.5 + 18;
    ctx.strokeText(tr.unitJump, unitX, scoreY - 6);
    ctx.fillStyle = '#FFE4B5';
    ctx.fillText(tr.unitJump, unitX, scoreY - 6);

    // 统计行加半透明深色胶囊底衬（防止背景烟花亮斑冲淡白字！）
    const stY = scoreY + 38;
    const stText = tr.statsLine(run.maxCombo || 0, session.best || 0, run.freestyleCount || 0);
    ctx.font = `800 22px ${session.uiFont}`;
    const stW = Math.min(640, ctx.measureText(stText).width + 48);
    ctx.fillStyle = 'rgba(10, 14, 28, 0.78)';
    rr(ctx, cx - stW * 0.5, stY - 20, stW, 40, 20); ctx.fill();
    ctx.fillStyle = '#EAFBFF';
    drawFitText(ctx, stText, cx, stY, 21, stW - 24, '800');

    // 近景 C 位角色立绘 + 右侧装备魔性武器徽章
    const heroId = run.heroId || 'girl';
    const skinKey = run.skinKey || 'classic';
    const heroImg = engine.assets.heroes[heroId] || engine.assets.heroes.girl;
    const heroFootY = Math.min(H - 290, Math.max(stY + 470, Math.round(H * 0.74)));
    const heroSize = Math.min(540, Math.max(420, heroFootY - stY - 20));
    drawHeroPose(ctx, heroImg, POSE_INDEX.leap, cx - 24, heroFootY, heroSize, { timeSec: now / 1000 });
    drawWeaponIcon(ctx, engine.assets.images.weaponsSheet, skinKey, cx + 165, heroFootY - heroSize * 0.36, 150);

    // 角色 × 武器名牌
    const capY = heroFootY + 24;
    const capStr = `${tr.chars[heroId] || heroId}  ×  ${tr.skins[skinKey] || skinKey}`;
    const capW = Math.min(640, W - 56);
    ctx.fillStyle = '#0D1528';
    rr(ctx, cx - capW * 0.5, capY - 22, capW, 44, 22); ctx.fill();
    ctx.strokeStyle = '#00F5D4'; ctx.lineWidth = 2.2;
    rr(ctx, cx - capW * 0.5, capY - 22, capW, 44, 22); ctx.stroke();
    ctx.fillStyle = '#FFFDF5';
    drawFitText(ctx, capStr, cx, capY, 22, capW - 28);

    // 话题横幅
    const topicY = capY + 64;
    const topicStr = session.isDyHost ? tr.posterTopicDy : tr.posterTopicWeb;
    ctx.fillStyle = '#22D3EE';
    rr(ctx, cx - 320, topicY - 26, 640, 52, 26); ctx.fill();
    ctx.fillStyle = '#80FFEA';
    rr(ctx, cx - 312, topicY - 22, 624, 21, 11); ctx.fill();
    ctx.fillStyle = '#081C24';
    drawFitText(ctx, topicStr, cx, topicY, 23, 600);

    // 独立网页版显示「保存高清战报图」按钮
    if (!session.isDyHost) {
      const sbY = topicY + 46;
      ctx.fillStyle = '#181A2E';
      rr(ctx, cx - 230, sbY, 460, 82, 41); ctx.fill();
      ctx.strokeStyle = '#FF5E7E'; ctx.lineWidth = 3;
      rr(ctx, cx - 230, sbY, 460, 82, 41); ctx.stroke();
      ctx.fillStyle = '#FFFDF5';
      drawFitText(ctx, tr.posterSaveBtn, cx, sbY + 41, 25, 420);
      hit.posterSave = { x: cx - 245, y: sbY - 8, w: 490, h: 98 };
      if (posterToast && now - posterToast.at < 2200) {
        ctx.fillStyle = '#80FFEA';
        drawFitText(ctx, posterToast.text, cx, sbY + 104, 20, 460);
      }
    } else {
      hit.posterSave = null;
    }

    if (!session.isDyHost) {
      ctx.fillStyle = 'rgba(255, 240, 196, 0.88)';
      drawFitText(ctx, 'Built by @GrewpJ15806 · DeckLoom', cx, H - 68, 18, 480, '700');
    }
    ctx.fillStyle = 'rgba(220, 235, 255, 0.82)';
    drawFitText(ctx, tr.posterBackTip, cx, H - 34, 20, 460, '700');
    hit.posterBack = { x: 0, y: 0, w: W, h: H };
    ctx.restore();
  }

  function inRect(pt, r) {
    return Boolean(r && pt.x >= r.x && pt.x <= r.x + r.w && pt.y >= r.y && pt.y <= r.y + r.h);
  }

  return {
    name: 'detail',
    mount() {
      session.onRunEnded = openBoxesOrResult;
      if (engine.running) {
        // 从 Feed 局中途切入详情页：无缝继续当前跳数并升级为 50 跳三段完整试炼！
        engine.upgradeRunToDetail();
        view = 'playing';
      } else if (session.pendingFeedBoxes.length) {
        // Feed 结算后带新解锁盲盒进详情：直接进入开箱仪式！
        syncShowcasePreview();
        openBoxesOrResult([]);
      } else {
        view = 'showcase';
        syncShowcasePreview();
      }
    },
    unmount() {
      if (session.onRunEnded === openBoxesOrResult) session.onRunEnded = null;
    },
    onLayout() {},
    onPointerDown(pt) {
      if (!pt) return;
      const now = performance.now();

      // 顶角独立网页控件（静音 / 语言切换）
      if (inRect(pt, hit.audioToggle)) {
        if (now - lastTapAt < 160) return;
        lastTapAt = now;
        audio.setMuted(!audio.muted);
        return;
      }
      if (view === 'showcase' && inRect(pt, hit.langToggle)) {
        if (now - lastTapAt < 160) return;
        lastTapAt = now;
        cycleLang(session.isDyHost);
        return;
      }

      if (view === 'showcase') {
        if (now - lastTapAt < 130) return;
        if (inRect(pt, hit.trickDemo)) { lastTapAt = now; session.pressed = { id: 'trickDemo', at: now }; cycleFreestyleDemo(); return; }
        if (inRect(pt, hit.left)) { lastTapAt = now; session.pressed = { id: 'left', at: now }; switchHero(-1); return; }
        if (inRect(pt, hit.right)) { lastTapAt = now; session.pressed = { id: 'right', at: now }; switchHero(1); return; }
        if (inRect(pt, hit.skin)) { lastTapAt = now; session.pressed = { id: 'skin', at: now }; switchRopeSkin(); return; }
        if (inRect(pt, hit.creatorLink)) { lastTapAt = now; openCreatorProfile(); return; }
        if (inRect(pt, hit.play)) { lastTapAt = now; session.pressed = { id: 'play', at: now }; startDetailRun(); return; }
        return;
      }

      if (view === 'gameover') {
        if (session.activeBox) {
          if (now - session.activeBox.at < 680) return;
          if (now - lastTapAt < 150) return;
          lastTapAt = now;
          advanceBlindBox(now);
          return;
        }
        if (now - lastTapAt < 160) return;
        if (inRect(pt, hit.restart)) { lastTapAt = now; session.pressed = { id: 'restart', at: now }; startDetailRun(); return; }
        if (inRect(pt, hit.switchChar)) {
          lastTapAt = now;
          session.pressed = { id: 'switchChar', at: now };
          view = 'showcase';
          clearHits();
          syncShowcasePreview();
          return;
        }
        if (inRect(pt, hit.poster)) {
          lastTapAt = now;
          session.pressed = { id: 'poster', at: now };
          view = 'poster';
          posterAt = now;
          clearHits();
          return;
        }
        if (inRect(pt, hit.shareX)) {
          lastTapAt = now;
          session.pressed = { id: 'shareX', at: now };
          shareToX();
          return;
        }
        return;
      }

      if (view === 'poster') {
        if (now - posterAt < 220) return;
        lastTapAt = now;
        if (inRect(pt, hit.posterSave)) { saveOrSharePosterPng(); return; }
        view = 'gameover';
        clearHits();
        return;
      }

      // 局内跳绳点击（支持 25ms 高速金绳双摇与 Fever 狂点）
      if (!isPointInteractive(session.regions, pt)) return;
      if (now - lastTapAt < 25) return;
      lastTapAt = now;
      audio.unlock();
      engine.onTap(pt.x, pt.y);
    },
    onPointerUp() {},
    stepAndRender(now) {
      if (view === 'poster') {
        drawSharePoster(now);
        return;
      }
      engine.step(now);
      engine.render(now);
      if (view === 'showcase') {
        drawShowcase(now);
      } else if (view === 'playing') {
        drawTopWebControls(Math.max(18, session.regions.safeTop + 10));
        session.drawRunHud(now, false);
      } else if (view === 'gameover') {
        if (session.activeBox) {
          if (now - session.activeBox.at >= BOX_TOTAL_MS) advanceBlindBox(now);
          if (session.activeBox) drawBlindBoxCeremony(now);
          else drawResultCard(now);
        } else {
          drawResultCard(now);
        }
      }
    },
    // 暴露给实证自动化测试的只读诊断视图
    getDebugState() {
      return { view, hit, activeBox: Boolean(session.activeBox) };
    },
  };
}
