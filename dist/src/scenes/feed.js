/**
 * 《节奏跳绳王 v2》抖音 Feed / 沉浸流专属场景 (src/scenes/feed.js)
 * ================================================================
 * 严格遵循抖音小站容器规范 (references/container.md §3)：
 *   1. 与详情页物理拆分为两个独立文件；
 *   2. 仅使用独立单击，无双击/连击倍率/拖拽/业务弹窗/Toast/二级面板/外链；
 *   3. Feed 可见即尝试起播 104 BPM 半速锁拍 BGM（尊重宿主静音）；
 *   4. 所见即所玩（WYSIWYP）：诱饵演示哪把魔性武器（山东大葱/拉面/光剑），点按接管即握着该武器挑战 15 跳试炼；
 *   5. 全部标题、胶囊与结算卡严格按 centeredBand 对称避让右侧互动列与底部平台主按钮。
 */

import {
  ROPE_SKINS,
  TRIAL_GOAL_FEED,
  rr,
  drawFitText,
  centeredBand,
  isPointInteractive,
} from '../game/SharedSession.js';
import { T } from '../config/i18n.js';

export function createFeedScene(session) {
  const { ctx, engine, audio } = session;
  let subState = 'attract'; // 'attract' | 'playing' | 'result'
  let retryBtnRect = null;
  let lastTapAt = 0;

  function enterAttract() {
    subState = 'attract';
    retryBtnRect = null;
    engine.setAttractMode(true, { heroId: 'girl', skinKey: 'scallion' });
    audio.tryFeedAutoBgm();
  }

  function startFeedTrial() {
    // 关键体验修复：100% 继承玩家刚在 Feed 看到的演示魔性武器（如山东大葱），绝不切回白绳！
    const activeDemoSkin = engine.skinKey || 'scallion';
    if (session.gameoverTimer) {
      clearTimeout(session.gameoverTimer);
      session.gameoverTimer = null;
    }
    engine.setAttractMode(false);
    engine.setHero('girl', true);
    engine.setSkin(activeDemoSkin);

    audio.unlock();
    audio.startBgm('stage1');
    subState = 'playing';
    retryBtnRect = null;
    session.banner = null;
    engine.start({ feedSafe: true, skipWarmup: true, trialGoal: TRIAL_GOAL_FEED });
  }

  function handleRunEnded(boxItems) {
    // Feed 局新解锁的盲盒存入共享会话队列，玩家点平台「进入详情」后自动触发开箱仪式！
    if (boxItems && boxItems.length) {
      for (const it of boxItems) {
        if (!session.pendingFeedBoxes.some((p) => p.kind === it.kind && p.id === it.id)) {
          session.pendingFeedBoxes.push(it);
        }
      }
    }
    session.gameoverTimer = setTimeout(() => {
      if (engine.running) return;
      subState = 'result';
    }, 460);
  }

  function drawAttractHud(now) {
    const W = session.W, H = session.H;
    const tr = T();
    const sk = ROPE_SKINS[engine.skinKey] || ROPE_SKINS.scallion;
    const topY = Math.max(36, session.regions.safeTop + 26);
    const topBand = centeredBand(session.regions, topY, topY + 150, 14);
    const cx = W * 0.5;

    ctx.save();
    const gTop = ctx.createLinearGradient(0, 0, 0, 260);
    gTop.addColorStop(0, 'rgba(10, 12, 26, 0.48)');
    gTop.addColorStop(1, 'rgba(10, 12, 26, 0)');
    ctx.fillStyle = gTop;
    ctx.fillRect(0, 0, W, 260);

    // 立体主标题
    ctx.font = `900 56px ${session.uiFont}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#3A1C1D';
    ctx.lineWidth = 14;
    ctx.strokeText(tr.title, cx, topY + 52);
    ctx.fillStyle = '#FFF5C8';
    ctx.fillText(tr.title, cx, topY + 52);

    // 当前演示花式动作 × 魔性武器胶囊
    const trkKey = engine.attractTrick || 'crisscross';
    const trkName = (tr.tricks && tr.tricks[trkKey]) ? tr.tricks[trkKey] : trkKey;
    const skinName = tr.skins[engine.skinKey] || sk.name;
    const pillLabel = tr.feedTrickLive ? tr.feedTrickLive(trkName, skinName) : `${tr.feedBadge}：${skinName}`;
    ctx.font = `900 23px ${session.uiFont}`;
    const pw = Math.min(topBand.width, ctx.measureText(pillLabel).width + 48);
    const py = topY + 86;
    ctx.fillStyle = 'rgba(18, 14, 34, 0.82)';
    rr(ctx, cx - pw * 0.5, py - 21, pw, 42, 21); ctx.fill();
    ctx.strokeStyle = sk.color || '#5CE07A';
    ctx.lineWidth = 3;
    rr(ctx, cx - pw * 0.5, py - 21, pw, 42, 21); ctx.stroke();
    ctx.fillStyle = '#FFFDF5';
    drawFitText(ctx, pillLabel, cx, py, 23, pw - 26);

    // 底部呼吸接管胶囊（留足 safeBottom 避开抖音作者栏与平台「进入详情」按钮）
    const ctaY = Math.min(H - 190, session.regions.safeBottom - 76);
    const botBand = centeredBand(session.regions, ctaY - 46, ctaY + 46, 16);
    const pulse = 1 + 0.028 * Math.sin(now * 0.005);
    const bw = Math.min(430, botBand.width);
    const bh = 84;
    ctx.save();
    ctx.translate(cx, ctaY);
    ctx.scale(pulse, pulse);
    ctx.fillStyle = '#C83E24';
    rr(ctx, -bw * 0.5, -bh * 0.5 + 7, bw, bh, bh * 0.5); ctx.fill();
    const bg = ctx.createLinearGradient(0, -bh * 0.5, 0, bh * 0.5);
    bg.addColorStop(0, '#FFB076');
    bg.addColorStop(1, '#FF6448');
    ctx.fillStyle = bg;
    rr(ctx, -bw * 0.5, -bh * 0.5, bw, bh, bh * 0.5); ctx.fill();
    ctx.strokeStyle = '#FFF7EA';
    ctx.lineWidth = 4;
    rr(ctx, -bw * 0.5 + 2, -bh * 0.5 + 2, bw - 4, bh - 4, (bh - 4) * 0.5); ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    drawFitText(ctx, tr.feedCta, 0, 0, 32, bw - 48);
    ctx.restore();
    ctx.restore();
  }

  function drawFeedResultCard(now) {
    const W = session.W, H = session.H;
    const tr = T();
    const run = session.lastRun;
    const cleared = run.clears >= TRIAL_GOAL_FEED;
    const cyMid = (session.regions.safeTop + session.regions.safeBottom) * 0.5;
    const band = centeredBand(session.regions, cyMid - 230, cyMid + 230, 16);
    const cardW = Math.min(520, band.width);
    const cardH = 430;
    const cx = W * 0.5;
    const x0 = cx - cardW * 0.5;
    const y0 = Math.max(session.regions.safeTop + 20, cyMid - cardH * 0.5);

    ctx.save();
    ctx.fillStyle = 'rgba(10, 12, 24, 0.54)';
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = '#FFF7EC';
    rr(ctx, x0, y0, cardW, cardH, 34); ctx.fill();
    ctx.fillStyle = cleared ? '#16A085' : '#FF6B6B';
    rr(ctx, x0 + 6, y0 + 6, cardW - 12, 92, 28); ctx.fill();
    ctx.strokeStyle = '#4A2B29';
    ctx.lineWidth = 7;
    rr(ctx, x0, y0, cardW, cardH, 34); ctx.stroke();

    ctx.fillStyle = '#FFFDF5';
    drawFitText(ctx, cleared ? `🎉 ${tr.feedClearTitle}` : tr.feedFailTitle, cx, y0 + 52, 32, cardW - 44);

    // 核心成绩
    ctx.fillStyle = '#E8452C';
    drawFitText(ctx, `${run.score} ${tr.unitJump}`, cx, y0 + 168, 72, cardW - 48);

    ctx.fillStyle = '#6B5546';
    drawFitText(ctx, tr.statsLine(run.maxCombo || 0, session.best || 0, run.freestyleCount || 0), cx, y0 + 228, 21, cardW - 44, '700');

    // 待开盲盒钩子或完整版提示
    const hookText = session.pendingFeedBoxes.length
      ? tr.unlockedInline(session.pendingFeedBoxes.map((b) => b.name).join(' / '), true)
      : tr.feedToDetailTip;
    ctx.fillStyle = '#C83E1D';
    drawFitText(ctx, hookText, cx, y0 + 272, 20, cardW - 36, '800');

    // 单一局内重试按钮（>=88px 高度，不与底部宿主「进入详情」同级混淆）
    const bw = Math.min(400, cardW - 56);
    const bh = 88;
    const bx = cx - bw * 0.5;
    const by = y0 + cardH - bh - 26;
    const sc = session.pressScale('feedRetry');
    ctx.save();
    ctx.translate(cx, by + bh * 0.5);
    ctx.scale(sc, sc);
    const bg = ctx.createLinearGradient(0, -bh * 0.5, 0, bh * 0.5);
    bg.addColorStop(0, '#FFB076');
    bg.addColorStop(1, '#FF6448');
    ctx.fillStyle = bg;
    rr(ctx, -bw * 0.5, -bh * 0.5, bw, bh, 44); ctx.fill();
    ctx.strokeStyle = '#4A2B29';
    ctx.lineWidth = 4;
    rr(ctx, -bw * 0.5, -bh * 0.5, bw, bh, 44); ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    drawFitText(ctx, tr.btnRetry, 0, 0, 30, bw - 36);
    ctx.restore();

    retryBtnRect = { x: bx - 16, y: by - 12, w: bw + 32, h: bh + 24 };
    ctx.restore();
  }

  return {
    name: 'feed',
    mount() {
      session.onRunEnded = handleRunEnded;
      if (engine.running) {
        engine.feedSafe = true;
        subState = 'playing';
      } else {
        enterAttract();
      }
    },
    unmount() {
      if (session.onRunEnded === handleRunEnded) session.onRunEnded = null;
    },
    onLayout() {},
    onPointerDown(pt) {
      if (!pt) return;
      const now = performance.now();
      if (subState === 'attract') {
        if (!isPointInteractive(session.regions, pt)) return;
        if (now - lastTapAt < 180) return;
        lastTapAt = now;
        startFeedTrial();
        return;
      }
      if (subState === 'result') {
        if (retryBtnRect && pt.x >= retryBtnRect.x && pt.x <= retryBtnRect.x + retryBtnRect.w && pt.y >= retryBtnRect.y && pt.y <= retryBtnRect.y + retryBtnRect.h) {
          if (now - lastTapAt < 180) return;
          lastTapAt = now;
          session.pressed = { id: 'feedRetry', at: now };
          startFeedTrial();
        }
        return;
      }
      // 局内跳绳：仅认独立单击
      if (!isPointInteractive(session.regions, pt)) return;
      if (now - lastTapAt < 40) return;
      lastTapAt = now;
      audio.unlock();
      engine.onTap(pt.x, pt.y);
    },
    onPointerUp() {},
    stepAndRender(now) {
      engine.step(now);
      engine.render(now);
      if (subState === 'attract') drawAttractHud(now);
      else if (subState === 'playing') session.drawRunHud(now, true);
      else drawFeedResultCard(now);
    },
  };
}
