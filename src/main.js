/**
 * 《节奏跳绳王 v2》统一入口 (src/main.js)
 * ==========================================
 * 同时兼容：
 *   1. 抖音小站容器（SDK 3.0）：顶层同步获取 dy.deferFeedReady()，监听单一 dy.onLifecycleChange 与 dy.watchSafeArea，
 *      按宿主 scene ('feed' | 'detail') 动态挂载 src/scenes/feed.js 与动态分包 import('./scenes/detail.js')；
 *   2. X (Twitter) / GitHub Pages / 独立浏览器 H5：默认直接挂载完整详情体验（?feed=1 可本地模拟 Feed 15 跳试炼）。
 */

import { createSharedSession, CHARACTER_ROSTER } from './game/SharedSession.js';
import { createFeedScene } from './scenes/feed.js';
import { T, setLang, getLang } from './config/i18n.js';

// 抖音小站首屏就绪回调：顶层同步获取，首帧可交互画面绘制完成后立即调用一次（官方静态扫描规范写法）
const hasRealDy = typeof dy !== 'undefined' && dy !== null;
const DY_READY = dy.deferFeedReady();

const params = new URLSearchParams(typeof location !== 'undefined' ? location.search : '');
const forceFeedParam = params.get('feed') === '1' || (typeof window !== 'undefined' && window.__RR_FEED__ === true);
const forceDetailParam = params.get('feed') === '0';

// 精准识别抖音宿主 / CLI 模拟器（宿主注入 tt / __dyDeferFeedReady / GameGlobal） vs 独立 X/Web 浏览器
const isNativeContainer = (() => {
  try {
    if (typeof GameGlobal !== 'undefined' || typeof __dyCreateCanvas === 'function' || typeof __dyDeferFeedReady === 'function') return true;
    if (typeof tt !== 'undefined' && tt) return true;
    if (params.get('dy') === '1') return true;
  } catch (_) {}
  return false;
})();

const canvas = document.getElementById('gameCanvas');
const session = createSharedSession(canvas, isNativeContainer);

const feedScene = createFeedScene(session);
let detailScene = null;
let detailLoading = null;
let activeScene = null;
let wantedScene = forceDetailParam ? 'detail' : (forceFeedParam || isNativeContainer ? 'feed' : 'detail');
let pageVisible = true;
let rafId = 0;
let dyReadyFired = false;

function markReadyOnce() {
  if (dyReadyFired) return;
  dyReadyFired = true;
  try { if (DY_READY) DY_READY(); } catch (_) {}
}

function readHostWindowSize() {
  try {
    if (hasRealDy && typeof dy.getSystemInfoSync === 'function') {
      const si = dy.getSystemInfoSync();
      if (si && si.windowWidth > 0 && si.windowHeight > 0) {
        return { dw: si.windowWidth, dh: si.windowHeight };
      }
    }
  } catch (_) {}
  return {
    dw: (typeof window !== 'undefined' && window.innerWidth) || 390,
    dh: (typeof window !== 'undefined' && window.innerHeight) || 844,
  };
}

function syncViewport() {
  const { dw, dh } = readHostWindowSize();
  const snap = session.safeSnapshot ? { ...session.safeSnapshot, deviceW: dw, deviceH: dh } : null;
  session.updateViewport(dw, dh, wantedScene, snap);
  activeScene?.onLayout?.();
}

function mountScene(nextScene) {
  if (activeScene === nextScene) return;
  activeScene?.unmount?.();
  activeScene = nextScene;
  syncViewport();
  activeScene?.mount?.();
}

function applyWantedScene() {
  if (wantedScene === 'feed') {
    mountScene(feedScene);
    return;
  }
  if (detailScene) {
    mountScene(detailScene);
    return;
  }
  if (detailLoading) return;
  detailLoading = import('./scenes/detail.js')
    .then(({ createDetailScene }) => {
      detailScene = createDetailScene(session);
      if (wantedScene === 'detail') mountScene(detailScene);
    })
    .finally(() => { detailLoading = null; });
}

// ────────────────────────── 统一指针坐标换算（严禁读取非契约 event.canvasX/Y） ──────────────────────────
function toDesignPoint(clientX, clientY) {
  const rect = canvas.getBoundingClientRect ? canvas.getBoundingClientRect() : null;
  const isNative2D = typeof GameGlobal !== 'undefined' || typeof __dyCreateCanvas === 'function';
  if (rect && rect.width > 60 && rect.height > 60 && !(isNative2D && rect.width === 750)) {
    return {
      x: ((clientX - rect.left) / rect.width) * session.W,
      y: ((clientY - rect.top) / rect.height) * session.H,
    };
  }
  const { dw, dh } = readHostWindowSize();
  return {
    x: (clientX / Math.max(1, dw)) * session.W,
    y: (clientY / Math.max(1, dh)) * session.H,
  };
}

let lastRawDownAt = 0, lastRawX = -999, lastRawY = -999;
function dispatchDown(clientX, clientY) {
  const now = performance.now();
  const pt = toDesignPoint(clientX, clientY);
  if (now - lastRawDownAt < 45 && Math.hypot(pt.x - lastRawX, pt.y - lastRawY) < 24) return;
  lastRawDownAt = now; lastRawX = pt.x; lastRawY = pt.y;
  activeScene?.onPointerDown?.(pt);
}

function bindUnifiedInputs() {
  const isNative2D = typeof GameGlobal !== 'undefined' || typeof __dyCreateCanvas === 'function';
  if (hasRealDy && typeof dy.onTouchStart === 'function') {
    dy.onTouchStart((e) => {
      const t = (e && e.changedTouches && e.changedTouches[0]) || (e && e.touches && e.touches[0]) || e;
      if (t) dispatchDown(t.clientX ?? t.pageX ?? t.screenX ?? 0, t.clientY ?? t.pageY ?? t.screenY ?? 0);
    });
  }
  if (!isNative2D && canvas && canvas.addEventListener) {
    canvas.addEventListener('pointerdown', (e) => {
      if (e.cancelable) e.preventDefault();
      dispatchDown(e.clientX, e.clientY);
    }, { passive: false });
  }
  /* @WEB_ONLY_START */
  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space' || e.code === 'ArrowUp') {
        e.preventDefault();
        activeScene?.onPointerDown?.({ x: session.W * 0.5, y: session.H * 0.58 });
      }
    });
  }
  /* @WEB_ONLY_END */
}

// ────────────────────────── 单一生命周期与安全区订阅 ──────────────────────────
if (hasRealDy && typeof dy.watchSafeArea === 'function') {
  try {
    dy.watchSafeArea((snap) => {
      const { dw, dh } = readHostWindowSize();
      session.safeSnapshot = snap ? { ...snap, deviceW: dw, deviceH: dh } : null;
      syncViewport();
    });
  } catch (_) {}
}

if (hasRealDy && typeof dy.onLifecycleChange === 'function') {
  try {
    dy.onLifecycleChange((state) => {
      if (!state) return;
      if (typeof state.visible === 'boolean') {
        pageVisible = state.visible;
        session.audio.setPageVisible(pageVisible);
        if (pageVisible) {
          session.engine.grantResumeGrace();
          ensureLoop();
        }
      }
      if (!forceDetailParam && !forceFeedParam && (state.scene === 'feed' || state.scene === 'detail')) {
        if (!isNativeContainer && state.scene === 'feed' && !params.has('scene')) {
          // 独立浏览器无参打开时，忽略回退 SDK 默认发出的 'feed'，直接展示完整详情版；
          // 但 CLI 模拟器（URL 含 scene 或宿主环境）严格跟随 state.scene！
        } else {
          wantedScene = state.scene;
          applyWantedScene();
        }
      } else if (state.scene === 'detail' && wantedScene !== 'detail') {
        wantedScene = 'detail';
        applyWantedScene();
      }
    });
  } catch (_) {}
}

if (typeof window !== 'undefined' && window.addEventListener) {
  window.addEventListener('resize', syncViewport);
}

// 中文字体加载
(async function loadSubsetFont() {
  try {
    let fam = (hasRealDy && typeof dy.loadFont === 'function') ? dy.loadFont('fonts/NotoSansSC-Subset.ttf') : null;
    if (!fam && typeof FontFace === 'function' && document.fonts) {
      const face = await new FontFace('GameFont', 'url(fonts/NotoSansSC-Subset.ttf)').load();
      document.fonts.add(face);
      fam = face.family;
    }
    if (fam) session.uiFont = `"${fam}","PingFang SC","Hiragino Sans",system-ui,sans-serif`;
  } catch (_) {}
})();

function frame(now) {
  rafId = 0;
  if (!pageVisible && dyReadyFired) return;
  session.ctx.clearRect(0, 0, session.W, session.H);
  if (activeScene) {
    activeScene.stepAndRender(now);
    markReadyOnce();
  }
  if (pageVisible) ensureLoop();
}

function ensureLoop() {
  if (!rafId) rafId = requestAnimationFrame(frame);
}

// 仅在显式开启 ?debug=1 本地开发诊断参数时挂载只读测试句柄（生产与抖音容器默认不向 window 暴露私有状态）
if (typeof window !== 'undefined' && params.get('debug') === '1') {
  window.__rr = {
    get activeSceneName() { return activeScene ? activeScene.name : wantedScene; },
    get detailDebug() { return detailScene ? detailScene.getDebugState() : null; },
    session,
    engine: session.engine,
    audio: session.audio,
    store: session.store,
    T,
    setLang: (c) => setLang(c, session.isDyHost),
    getLang,
    switchSceneForTest: (sc) => { wantedScene = sc; applyWantedScene(); },
  };
}

(async function boot() {
  // 若 URL 含 scene=feed 或 ?feed=1，默认从 feed 启动；宿主环境亦由 dy.onLifecycleChange 同步下发当前 scene
  if (!forceDetailParam && (forceFeedParam || params.get('scene') === 'feed')) {
    wantedScene = 'feed';
  }

  bindUnifiedInputs();
  syncViewport();

  session.store.init().then(() => {
    session.best = session.store.bestScore;
    if (!session.userPickedChar) {
      const ci = CHARACTER_ROSTER.findIndex((c) => c.id === session.store.selectedCharId);
      if (ci >= 0) session.charIdx = ci;
    }
    if (!session.userPickedSkin) {
      const si = session.unlockedSkinKeys().indexOf(session.store.ropeSkin || 'classic');
      if (si >= 0) session.skinIdx = si;
    }
    if (!session.engine.running && !session.engine.attractMode) {
      const ch = session.currentChar();
      session.engine.setHero(ch.id, session.store.isUnlocked(ch.id));
      session.engine.setSkin(session.currentSkinKey());
    }
  }).catch(() => {});

  session.store.onLateArchive = () => {
    session.best = Math.max(session.best, session.store.bestScore);
  };

  await session.engine.init('girl');
  applyWantedScene();
  // 若首次进入 detail（异步动态 import），等待其挂载完成后再跑首帧
  if (detailLoading) await detailLoading;
  ensureLoop();

  setTimeout(() => { try { session.audio.initPool(); } catch (_) {} }, 50);
  setTimeout(() => { try { session.engine.loadTier1(); } catch (_) {} }, 100);
  setTimeout(markReadyOnce, 4500);
})();
