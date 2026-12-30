/**
 * 《节奏跳绳王 v3》抖音 Feed / 沉浸流专属场景 (src/scenes/feed.js)
 * ================================================================
 * 严格遵循抖音小站容器规范 (references/container.md §3.2 ~ §3.6)：
 *   1. 与详情页物理拆分为两个独立文件；
 *   2. 竖屏 Feed 采用官方推荐自绘单一详情主行动按钮 (openplay.json `customDetailEntryButton: true` + `dy.enterDetail()`)，
 *      确保无论在抖音推荐流还是手机扫码真机预览中，玩家随时都有醒目唯一的主入口进入 50 跳完整版开盲盒换装；
 *   3. 严格遵守 F07 主次按钮层级区分：底部唯一高饱和主入口仅负责 `dy.enterDetail()`，局内接管与重开采用次级轻量视觉；
 *   4. 仅使用独立单击，无双击/连击倍率要求/滑动/业务弹窗；结算卡解锁清单采用双行自动折行，数学上 0px 越界溢出！
 */

import {
  ROPE_SKINS,
  TRIAL_GOAL_FEED,
  rr,
  drawFitText,
  drawWrappedText,
  centeredBand,
  isPointInteractive,
} from '../game/SharedSession.js';
import { T } from '../config/i18n.js';

export function createFeedScene(session) {
  const { ctx, engine, audio, store } = session;
  let subState = 'attract'; // 'attract' | 'playing' | 'result'
  let retryBtnRect = null;
  let detailBtnRect = null;
  let enteringDetail = false;
  let lastTapAt = 0;

  function enterAttract() {
    subState = 'attract';
    retryBtnRect = null;
    enteringDetail = false;
    engine.setAttractMode(true, { heroId: 'girl', skinKey: 'scallion' });
    audio.tryFeedAutoBgm();
  }

  function startFeedTrial() {
    const activeDemoSkin = engine.skinKey || 'scallion';
    if (session.gameoverTimer) {
      clearTimeout(session.gameoverTimer);
      session.gameoverTimer = null;
    }
    session.liveNotifiedUnlocks.clear();
    engine.setAttractMode(false);
    engine.setHero('girl', true);
    engine.setSkin(activeDemoSkin);

    audio.unlock();
    audio.startBgm('stage1');
    audio.playTone();
    store.vibrateShort('medium');
    subState = 'playing';
    retryBtnRect = null;
    session.banner = null;
    engine.start({ feedSafe: true, skipWarmup: true, trialGoal: TRIAL_GOAL_FEED });
  }

  /** 唯一详情页主行动按钮响应：严格按规范单次调用 dy.enterDetail()，防重入、失败恢复可点 */
  function requestEnterDetail() {
    if (enteringDetail) return;
    audio.unlock();
    audio.playTone();
    store.vibrateShort('medium');
    if (typeof dy !== 'undefined' && dy && typeof dy.enterDetail === 'function') {
      enteringDetail = true;
      Promise.resolve()
        .then(() => dy.enterDetail())
        .catch(() => { enteringDetail = false; });
      setTimeout(() => { enteringDetail = false; }, 1200);
      return;
    }
    // 本地纯浏览器 (?feed=1) 调试兜底
    if (!session.isDyHost && typeof window !== 'undefined' && window.__rr && typeof window.__rr.switchSceneForTest === 'function') {
      window.__rr.switchSceneForTest('detail');
    }
  }

  function handleRunEnded(boxItems) {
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

  /** 绘制位于 Feed 安全区底部固定对称锚点的唯一详情页主行动按钮（三态坐标一致，>=88px 热区，距 safeBottom 留足 >=38px 余量） */
  function drawBottomDetailEntryButton(now, compact = false) {
    const W = session.W, H = session.H;
    const tr = T();
    const cx = W * 0.5;
    const boxCount = session.pendingFeedBoxes.length;
    const bh = compact ? 64 : 88;
    const marginBot = compact ? 42 : 44;
    const cy = Math.min(H - 96, session.regions.safeBottom - marginBot - bh * 0.5);
    const botBand = centeredBand(session.regions, cy - 48, cy + 48, 16);
    const bw = Math.min(compact ? 420 : 480, botBand.width);
    const pulse = compact ? 1 : (1 + 0.024 * Math.sin(now * 0.005));
    const pr = session.pressScale('feedEnterDetail');
    const label = compact
      ? (tr.feedEnterDetailMini ? tr.feedEnterDetailMini(boxCount) : '⚡ 进 50 跳完整版 ▶')
      : (tr.feedEnterDetailBtn ? tr.feedEnterDetailBtn(boxCount) : '🔥 开启 50 跳完整版 ▶');

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(pulse * pr, pulse * pr);
    if (compact) {
      ctx.fillStyle = 'rgba(20, 18, 42, 0.88)';
      rr(ctx, -bw * 0.5, -bh * 0.5, bw, bh, bh * 0.5); ctx.fill();
      ctx.strokeStyle = boxCount > 0 ? '#FFD166' : '#00F5D4';
      ctx.lineWidth = 3;
      rr(ctx, -bw * 0.5, -bh * 0.5, bw, bh, bh * 0.5); ctx.stroke();
      ctx.fillStyle = boxCount > 0 ? '#FFE999' : '#B8FFF6';
      drawFitText(ctx, label, 0, 0, 22, bw - 34);
    } else {
      ctx.fillStyle = '#B8321A';
      rr(ctx, -bw * 0.5, -bh * 0.5 + 6, bw, bh, bh * 0.5); ctx.fill();
      const bg = ctx.createLinearGradient(0, -bh * 0.5, 0, bh * 0.5);
      bg.addColorStop(0, '#FFB870');
      bg.addColorStop(1, '#FF5738');
      ctx.fillStyle = bg;
      rr(ctx, -bw * 0.5, -bh * 0.5, bw, bh, bh * 0.5); ctx.fill();
      ctx.strokeStyle = '#FFF7EA';
      ctx.lineWidth = 3.8;
      rr(ctx, -bw * 0.5 + 2, -bh * 0.5 + 2, bw - 4, bh - 4, (bh - 4) * 0.5); ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      drawFitText(ctx, label, 0, 0, 27, bw - 38);
    }
    ctx.restore();

    const hitH = Math.max(88, bh + 16);
    detailBtnRect = { x: cx - bw * 0.5 - 8, y: cy - hitH * 0.5, w: bw + 16, h: hitH };
  }

  function drawAttractHud(now) {
    const W = session.W;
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

    // 画面中下部轻量透明点按引导条（F07 正例次级提示：明确点画面即跳，不与底部主行动按钮争抢主层级）
    drawBottomDetailEntryButton(now, false);
    const hintY = detailBtnRect.y - 36;
    const hintBand = centeredBand(session.regions, hintY - 24, hintY + 24, 16);
    ctx.font = `800 22px ${session.uiFont}`;
    const hw = Math.min(hintBand.width, Math.max(290, ctx.measureText(tr.feedCta).width + 44));
    ctx.fillStyle = 'rgba(14, 22, 38, 0.78)';
    rr(ctx, cx - hw * 0.5, hintY - 21, hw, 42, 21); ctx.fill();
    ctx.strokeStyle = 'rgba(128, 255, 234, 0.75)';
    ctx.lineWidth = 2;
    rr(ctx, cx - hw * 0.5, hintY - 21, hw, 42, 21); ctx.stroke();
    ctx.fillStyle = '#D8FFF8';
    drawFitText(ctx, tr.feedCta, cx, hintY, 21, hw - 26);

    ctx.restore();
  }

  function drawFeedResultCard(now) {
    const W = session.W, H = session.H;
    const tr = T();
    const run = session.lastRun;
    const clears = run.clears || run.score || 0;
    const cleared = clears >= TRIAL_GOAL_FEED;

    ctx.save();
    ctx.fillStyle = 'rgba(10, 12, 24, 0.58)';
    ctx.fillRect(0, 0, W, H);

    // 先绘制底部唯一详情主行动按钮，卡片位于其上方留出清爽间距
    drawBottomDetailEntryButton(now, false);

    const cardH = 446;
    const maxBottom = detailBtnRect.y - 20;
    const cyMid = (session.regions.safeTop + maxBottom) * 0.5;
    const y0 = Math.max(session.regions.safeTop + 14, Math.min(maxBottom - cardH, cyMid - cardH * 0.5));
    const band = centeredBand(session.regions, y0, y0 + cardH, 16);
    const cardW = Math.min(532, band.width);
    const cx = W * 0.5;
    const x0 = cx - cardW * 0.5;

    // 卡片底板
    ctx.fillStyle = '#FFF7EC';
    rr(ctx, x0, y0, cardW, cardH, 34); ctx.fill();
    ctx.fillStyle = cleared ? '#16A085' : '#FF6B6B';
    rr(ctx, x0 + 6, y0 + 6, cardW - 12, 88, 28); ctx.fill();
    ctx.strokeStyle = '#4A2B29';
    ctx.lineWidth = 7;
    rr(ctx, x0, y0, cardW, cardH, 34); ctx.stroke();

    const titleText = cleared
      ? (tr.feedEpicClearTitle ? tr.feedEpicClearTitle(clears) : `🎉 ${tr.feedClearTitle}`)
      : tr.feedFailTitle;
    ctx.fillStyle = '#FFFDF5';
    drawFitText(ctx, titleText, cx, y0 + 50, 29, cardW - 44);

    // 核心成绩
    ctx.fillStyle = '#E8452C';
    drawFitText(ctx, `${run.score} ${tr.unitJump}`, cx, y0 + 156, 68, cardW - 52);

    ctx.fillStyle = '#6B5546';
    drawFitText(ctx, tr.statsLine(run.maxCombo || 0, session.best || 0, run.freestyleCount || 0), cx, y0 + 214, 20, cardW - 44, '700');

    // 待开盲盒钩子（暖金内衬圆角框 + 双行自动折行，即使单局连开 6 个盲盒也 100% 严丝合缝包裹在框内零溢出！）
    const boxNames = session.pendingFeedBoxes.map((b) => b.name);
    const hookText = boxNames.length
      ? (tr.summarizeUnlocks ? tr.summarizeUnlocks(boxNames, true) : tr.unlockedInline(boxNames.slice(0, 2).join(' / '), true))
      : tr.feedToDetailTip;
    const boxPadX = 24;
    const hookBoxW = cardW - boxPadX * 2;
    const hookBoxH = 82;
    const hookBoxY = y0 + 240;
    ctx.fillStyle = boxNames.length ? '#FFEAB3' : '#F5E9DC';
    rr(ctx, cx - hookBoxW * 0.5, hookBoxY, hookBoxW, hookBoxH, 18); ctx.fill();
    ctx.strokeStyle = boxNames.length ? '#E09112' : '#D4BEA8';
    ctx.lineWidth = 2.2;
    rr(ctx, cx - hookBoxW * 0.5, hookBoxY, hookBoxW, hookBoxH, 18); ctx.stroke();
    ctx.fillStyle = '#9E2F12';
    drawWrappedText(ctx, hookText, cx, hookBoxY + hookBoxH * 0.5, 19, hookBoxW - 26, 2, '800', session.uiFont);

    // 次级局内重试按钮（严格按 F07 正例采用柔和浅米色描边次级外观，衬托下方唯一亮橙主行动按钮，且热区高度 >= 88px）
    const bw = Math.min(340, cardW - 72);
    const bh = 74;
    const bx = cx - bw * 0.5;
    const by = y0 + cardH - bh - 22;
    const sc = session.pressScale('feedRetry');
    ctx.save();
    ctx.translate(cx, by + bh * 0.5);
    ctx.scale(sc, sc);
    ctx.fillStyle = '#F3E6D8';
    rr(ctx, -bw * 0.5, -bh * 0.5, bw, bh, 37); ctx.fill();
    ctx.strokeStyle = '#8C6D58';
    ctx.lineWidth = 3;
    rr(ctx, -bw * 0.5, -bh * 0.5, bw, bh, 37); ctx.stroke();
    ctx.fillStyle = '#4A2B29';
    drawFitText(ctx, tr.btnRetry, 0, 0, 26, bw - 36);
    ctx.restore();

    retryBtnRect = { x: bx - 16, y: by - 10, w: bw + 32, h: Math.max(88, bh + 18) };
    ctx.restore();
  }

  function inRect(pt, r) {
    return Boolean(r && pt.x >= r.x && pt.x <= r.x + r.w && pt.y >= r.y && pt.y <= r.y + r.h);
  }

  return {
    name: 'feed',
    mount() {
      enteringDetail = false;
      session.onRunEnded = handleRunEnded;
      if (engine.running) {
        engine.feedSafe = true;
        subState = 'playing';
      } else {
        enterAttract();
      }
    },
    unmount() {
      enteringDetail = false;
      if (session.onRunEnded === handleRunEnded) session.onRunEnded = null;
    },
    onLayout() {},
    onPointerDown(pt) {
      if (!pt) return;
      const now = performance.now();

      // 优先响应底部唯一详情主行动按钮（三态均支持一键进完整版！）
      if (inRect(pt, detailBtnRect)) {
        if (now - lastTapAt < 180) return;
        lastTapAt = now;
        session.pressed = { id: 'feedEnterDetail', at: now };
        requestEnterDetail();
        return;
      }

      if (subState === 'attract') {
        if (!isPointInteractive(session.regions, pt)) return;
        if (now - lastTapAt < 180) return;
        lastTapAt = now;
        startFeedTrial();
        return;
      }
      if (subState === 'result') {
        if (inRect(pt, retryBtnRect)) {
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
      if (subState === 'attract') {
        drawAttractHud(now);
      } else if (subState === 'playing') {
        session.drawRunHud(now, true);
        drawBottomDetailEntryButton(now, true);
      } else {
        drawFeedResultCard(now);
      }
    },
  };
}
