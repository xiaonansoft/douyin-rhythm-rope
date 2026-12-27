import { RhythmRopeEngine, ROPE_SKINS } from './game/RhythmRopeEngine.js';
import { BeatAudioManager } from './audio/BeatAudioManager.js';
import { HudOverlay } from './ui/HudOverlay.js';
import { DouyinAdapter } from './platform/DouyinAdapter.js';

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

document.getElementById('startBtn').addEventListener('click', startNewRun);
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
engine.init().then(({ loaded, total }) => {
  assetStatusEl.textContent =
    loaded === 0
      ? `占位联调模式（已就绪 0/${total} 项可灵美术资产）`
      : `已加载可灵美术资产：${loaded}/${total}`;
  // 支持 ?autostart=1 直接开局（方便演示/录屏）
  if (new URLSearchParams(location.search).get('autostart') === '1') {
    startNewRun();
  }
});
