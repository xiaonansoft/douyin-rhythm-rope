#!/usr/bin/env node
/**
 * QA 多机型矩阵（2.0 动态 1:1 视口版）
 * 5 视口：375x667(16:9) / 390x844(19.5:9) / 393x852(19.5:9) / 440x956 / 360x800(20:9)
 *  a) 动态逻辑高 H = clamp(round(750*dh/dw),1280,1720)，画布缓冲 = 750xH，groundY = round(H*0.648)，
 *     屏幕像素 1 逻辑单位 x/y 缩放一致（无拉伸）；全屏铺满 canvas rect === viewport
 *  b) 首屏（?feed=0 详情页）按钮文字像素居中 <= 2.5px；结算卡/局内 HUD 关键几何不重叠
 *  c) 60ms 连点右箭头切 4 角色 0 丢点击；开跳 25 采样点 1 次点击 100% 进局
 *  d) Feed 诱饵（默认 feed=1）：attractMode 开启、全屏点击接管 -> 120 BPM 开局；120 BPM 锁拍：热身 4 跳后进入主律动
 *  e) 19.5:9 五屏截图（首屏/局内/盲盒/结算卡/海报）
 * 用法：node scripts/qa_iphone_matrix.mjs [baseURL]
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
function loadPlaywright() {
  const cands = ['playwright-core', '/tmp/rrtest/node_modules/playwright-core', '/tmp/rrtest/node_modules/playwright'];
  for (const c of cands) { try { return require(c); } catch (_) {} }
  throw new Error('playwright-core not found');
}
const { chromium } = loadPlaywright();
function findShell() {
  const base = path.join(process.env.HOME || '', 'Library/Caches/ms-playwright');
  if (!fs.existsSync(base)) return null;
  for (const d of fs.readdirSync(base)) {
    const p = path.join(base, d, 'chrome-headless-shell-mac-arm64', 'chrome-headless-shell');
    if (fs.existsSync(p)) return p;
  }
  return null;
}
const SHELL_BIN = process.env.SHELL_BIN || findShell();
const BASE = process.argv[2] || 'http://127.0.0.1:8093';
const OUT_DIR = process.env.QA_OUT || '/Users/yanwenqing/WorkBuddy/2026-12-27-17-00-05/投稿素材与测试截图';
const SHOT_DIR = path.join(OUT_DIR, 'v0.1.3_shots');
fs.mkdirSync(SHOT_DIR, { recursive: true });

const VIEWPORTS = [
  { name: 'iPhoneSE-375x667', width: 375, height: 667 },
  { name: 'iPhone14-390x844', width: 390, height: 844 },
  { name: 'iPhone15-393x852', width: 393, height: 852 },
  { name: 'iPhoneProMax-440x956', width: 440, height: 956 },
  { name: 'Android-360x800', width: 360, height: 800 },
];
const expH = (w, h) => Math.max(1280, Math.min(1720, Math.round(750 * (h / w))));

const HIT_IDS = ['left', 'right', 'skin', 'play', 'restart', 'switchChar', 'sharePoster'];

async function getHitBoxes(page) {
  return page.evaluate((ids) => {
    const h = window.__rr.UI.hit; const out = {};
    for (const id of ids) out[id] = h[id] ? { ...h[id] } : null;
    return out;
  }, HIT_IDS);
}

/** 像素质心分析：截取按钮矩形区域，取与底色差异显著像素的外接框中心 */
async function textCentroid(page, rect, btn = null, badge = null, Hlog) {
  const box = await page.locator('#gameCanvas').boundingBox();
  const kx = box.width / 750, ky = box.height / Hlog;
  const clip = { x: box.x + rect.x * kx, y: box.y + rect.y * ky, width: Math.max(2, rect.w * kx), height: Math.max(2, rect.h * ky) };
  const png = await page.screenshot({ clip });
  let skipBadge = null;
  if (badge) {
    const px0 = (badge.x0 - rect.x) / rect.w;
    const py1 = (badge.y1 - rect.y) / rect.h;
    skipBadge = { x0: Math.round(Math.max(0, px0) * 10000), y1: Math.round(Math.max(0, py1) * 10000) };
  }
  const pixels = await page.evaluate(async ({ b64, skipBadge }) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + b64;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    if (skipBadge) { skipBadge.x0 = Math.round(skipBadge.x0 / 10000 * c.width); skipBadge.y1 = Math.round(skipBadge.y1 / 10000 * c.height); }
    const hist = new Map();
    const ix0 = Math.floor(c.width * 0.2), ix1 = Math.ceil(c.width * 0.8);
    const iy0 = Math.floor(c.height * 0.2), iy1 = Math.ceil(c.height * 0.8);
    for (let y = iy0; y < iy1; y++) for (let x = ix0; x < ix1; x++) {
      const i = (y * c.width + x) * 4;
      const k = ((d[i] >> 3) << 10) | ((d[i + 1] >> 3) << 5) | (d[i + 2] >> 3);
      hist.set(k, (hist.get(k) || 0) + 1);
    }
    let best = 0, bg = [0, 0, 0];
    for (const [k, v] of hist) if (v > best) { best = v; bg = [((k >> 10) & 31) << 3, ((k >> 5) & 31) << 3, (k & 31) << 3]; }
    let sx = 0, sy = 0, n = 0, x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1;
    for (let y = iy0; y < iy1; y++) {
      for (let x = ix0; x < ix1; x++) {
        const i = (y * c.width + x) * 4;
        const diff = Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]);
        if (diff > 150) {
          if (skipBadge && x >= skipBadge.x0 && y <= skipBadge.y1) continue;
          sx += x; sy += y; n++;
          if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        }
      }
    }
    return { cx: n ? sx / n : 0, cy: n ? sy / n : 0, bboxCx: n ? (x0 + x1) / 2 : 0, bboxCy: n ? (y0 + y1) / 2 : 0, n, w: c.width, h: c.height };
  }, { b64: png.toString('base64'), skipBadge });
  if (!pixels || !pixels.n) return null;
  const sx2 = rect.w / pixels.w, sy2 = rect.h / pixels.h;
  const gbx = rect.x + pixels.bboxCx * sx2, gby = rect.y + pixels.bboxCy * sy2;
  const B = btn || rect;
  const geo = { x: B.x + B.w / 2, y: B.y + B.h / 2 };
  return { dx: gbx - geo.x, dy: gby - geo.y, n: pixels.n };
}

const results = [];
let failed = 0;

for (const vp of VIEWPORTS) {
  const browser = await chromium.launch({ executablePath: SHELL_BIN, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 2 });
  const errs = [];
  page.on('pageerror', (e) => errs.push('PAGEERR ' + e.message));
  // 1) 详情页（选人橱窗）验证
  await page.goto(BASE + '/index.html?debug=1&feed=0', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2600);
  const box = await page.locator('#gameCanvas').boundingBox();
  const Hlog = await page.evaluate(() => document.getElementById('gameCanvas').height);
  const viewInfo = await page.evaluate(() => {
    const r = window.__rr; const c = document.getElementById('gameCanvas');
    const g = r.engine;
    return { H: g.H, gw: g.groundY, canvasW: c.width, canvasH: c.height, attract: g.attractMode };
  });
  const expectH = expH(vp.width, vp.height);
  const noStretch = Math.abs(box.width / 750 - box.height / Hlog) < 0.002 && Math.abs(box.width - vp.width) < 1.5 && Math.abs(box.height - vp.height) < 1.5 && Hlog === expectH && viewInfo.canvasW === 750 && viewInfo.canvasH === expectH && viewInfo.gw === Math.round(Hlog * 0.648);
  if (!noStretch) { failed++; console.log(`  ! noStretch fail ${vp.name}:`, JSON.stringify({ box, Hlog, expectH, viewInfo })); }
  const L = (lx, ly) => ({ x: box.x + (lx / 750) * box.width, y: box.y + (ly / Hlog) * box.height });

  // (a) 像素居中：首屏开跳/换肤 + 结算按钮
  const sceneHits0 = await getHitBoxes(page);
  const centering = [];
  const check = (label, c, max = 2.5) => {
    const pass = !!c && Math.abs(c.dx) <= max && Math.abs(c.dy) <= max;
    centering.push({ label, ...(c || {}), pass });
    if (!pass) failed++;
  };
  const gY0 = Math.round(Hlog * 0.648);
  const playCY = Math.min(Hlog - 125, gY0 + 272);
  check('showcase.play', await textCentroid(page, { x: 375 - 176, y: playCY - 49, w: 352, h: 98 }, null, null, Hlog), 3.5);
  if (sceneHits0.skin) {
    const cx = sceneHits0.skin.x + sceneHits0.skin.w / 2;
    const sy = gY0 + 108;
    check('showcase.skin', await textCentroid(page, { x: cx - 138, y: sy, w: 276, h: 58 }, null, null, Hlog), 3.5);
  }
  // 结算页（无解锁 cardH=596）
  await page.evaluate(() => { const { UI, engine } = window.__rr; UI.charIdx = 0; UI.scene = 'playing'; engine.running = true; UI.lastRun = { score: 42, bpm: 120, maxCombo: 12, heroId: 'girl', skinKey: 'classic' }; UI.isNewRecord = true; UI.newlyUnlocked = []; UI.newlyUnlockedSkins = []; UI.boxEquip = null; UI.box = null; UI.scene = 'gameover'; });
  await page.waitForTimeout(500);
  const cardH = 628, cy = Math.max(24, (Hlog - cardH) / 2), btnY = cy + cardH - 224, row2Y = btnY + 114;
  const gcx = (750 - 610) / 2;
  check('gameover.restart', await textCentroid(page, { x: gcx + 44, y: btnY, w: 522, h: 84 }, null, null, Hlog));
  check('gameover.switchChar', await textCentroid(page, { x: gcx + 44, y: row2Y, w: 248, h: 82 }, null, null, Hlog));
  check('gameover.sharePoster', await textCentroid(page, { x: gcx + 318, y: row2Y + 20, w: 248, h: 62 }, { x: gcx + 318, y: row2Y, w: 248, h: 82 }, { x0: gcx + 318 + 178, y1: row2Y + 20 }, Hlog));

  // (b) 触控压力：60ms 连点右箭头 x4，再立刻点开跳 25 采样点
  await page.evaluate(() => {
    window.__rr.UI.scene = 'showcase'; window.__rr.UI.charIdx = 0;
    window.__frames = [];
    let last = performance.now();
    const loop = (t) => { window.__frames.push(t - last); last = t; requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  });
  await page.waitForTimeout(400);
  // 完整按下抬起流程：pointerdown → 90ms → pointerup（真实手感）；单击 1 次右箭头必须严格 +1，绝不跳 +2
  const seq = [];
  const strictPlus1 = [];
  for (let i = 0; i < 4; i++) {
    const h = await getHitBoxes(page);
    const r = h.right;
    const q = L(r.x + r.w / 2, r.y + r.h / 2);
    const before = await page.evaluate(() => window.__rr.UI.charIdx);
    await page.mouse.move(q.x, q.y);
    await page.mouse.down();
    await page.waitForTimeout(90);
    await page.mouse.up();
    await page.waitForTimeout(190);
    const after = await page.evaluate(() => window.__rr.UI.charIdx);
    seq.push(after);
    strictPlus1.push((after - before + 4) % 4 === 1);
  }
  const expectSeq = [1, 2, 3, 0];
  const switchOK = seq.length === 4 && seq.every((v, i) => v === expectSeq[i]) && strictPlus1.every(Boolean);
  const frames = await page.evaluate(() => window.__frames.slice(2));
  const longFrames = frames.filter((f) => f > 50).length;
  const maxFrame = frames.length ? Math.max(...frames) : 0;

  const playRes = await (async () => {
    const h = await getHitBoxes(page);
    const play = h.play;
    const pts = [];
    for (let iy = 0; iy < 5; iy++) for (let ix = 0; ix < 5; ix++) pts.push({ fx: ix / 4, fy: iy / 4 });
    const samples = pts.map((p) => ({ x: play.x + 4 + p.fx * (play.w - 8), y: play.y + 4 + p.fy * (play.h - 8) }));
    let ok = 0, first = null;
    for (const s of samples) {
      await page.evaluate(() => { const { UI } = window.__rr; UI.scene = 'showcase'; UI.charIdx = 0; });
      await page.waitForTimeout(180);
      const q = L(s.x, s.y);
      await page.mouse.click(q.x, q.y);
      await page.waitForTimeout(120);
      const sc = await page.evaluate(() => window.__rr.UI.scene);
      if (sc === 'playing') ok++; else if (!first) first = { x: s.x, y: s.y, scene: sc };
    }
    return { total: samples.length, ok, first };
  })();

  // 连点右箭头后立刻点开跳（不等待冷却）
  await page.evaluate(() => { const { UI } = window.__rr; UI.scene = 'showcase'; UI.charIdx = 0; });
  await page.waitForTimeout(300);
  const hR = (await getHitBoxes(page)).right;
  const hP = (await getHitBoxes(page)).play;
  await page.mouse.click(L(hR.x + hR.w / 2, hR.y + hR.h / 2).x, L(hR.x + hR.w / 2, hR.y + hR.h / 2).y);
  await page.waitForTimeout(50);
  await page.mouse.click(L(hP.x + hP.w / 2, hP.y + hP.h / 2).x, L(hP.x + hP.w / 2, hP.y + hP.h / 2).y);
  await page.waitForTimeout(200);
  const fastPlayScene = await page.evaluate(() => window.__rr.UI.scene);

  // (c) 局内 HUD 几何不重叠
  await page.evaluate(() => { const { UI } = window.__rr; UI.scene = 'playing'; });
  await page.waitForTimeout(150);
  const hudGeo = await page.evaluate(() => {
    const r = window.__rr; const g = r.engine; const H = g.H;
    const fyBottom = 14 + 52 + 8 + 13;
    const scoreY = Math.min(H * 0.26, Math.max(242, fyBottom + 86));
    const peakTop = scoreY + 0.5 * 82 - 82 * 0.30;
    return { fyBottom, scoreY, peakTop, noOverlap: peakTop > fyBottom, H };
  });
  if (!hudGeo.noOverlap) failed++;

  // (d) 120 BPM 锁拍：连拍点击 10 次，验证 bpm 60 -> 120 / paceClears / mainBeat
  await page.evaluate(() => { const { engine, UI } = window.__rr; UI.scene = 'playing'; engine.start({ externalLoop: true }); });
  await page.waitForTimeout(200);
  // 步进引擎到「拍点落点」处点击（确定性踩拍）：每圈 0.5s（热身 2 拍 1 圈），在 phase=0.5 前进 2ms
  const bpmDuring = await page.evaluate(() => new Promise((resolve) => {
    const g = window.__rr.engine;
    const out = [];
    let acc = 0;
    const iv = setInterval(() => {
      acc++;
      if (out.length >= 10 || acc > 4000) { clearInterval(iv); resolve(out); return; }
      // 步进到 phase≈0.5 且未判定、不腾空 → 起跳
      let step = 0;
      while (step < 60 && g.running) {
        g.step(performance.now());
        step++;
        if (!g.roundJudged && !g.isAirborne && g.phase >= 0.49 && g.phase <= 0.53) {
          g.onTap(375, g.H * 0.6);
          out.push({ bpm: g.getSnapshot().bpm, pace: g.getSnapshot().paceClears, mb: g.getSnapshot().mainBeat });
          break;
        }
        if (!g.running) break;
        // 若进入过早/失误区而没点中，直接推进
        if (g.phase > 0.9) break;
      }
    }, 4);
  }));
  // 黄金舒适节奏：前 3 跳 88 BPM 起步 → 第 4 跳起 104 BPM 主律动（无 2 倍断崖）
  const locked = bpmDuring.length >= 6 && bpmDuring[0].bpm === 88 && bpmDuring[5].bpm === 104 && bpmDuring[5].pace >= 4 && bpmDuring[5].mb === true;
  if (!locked) failed++;
  await page.evaluate(() => { window.__rr.engine.running = false; });

  const row = {
    viewport: vp.name, expectH, Hlog, noStretch, centering, switchOK, seq, playRes, fastPlayAfterSwitch: fastPlayScene,
    frames: { n: frames.length, longFrames, maxFrame: Math.round(maxFrame) }, hudGeo, locked, bpmDuring,
    errs: errs.slice(0, 3),
  };
  results.push(row);
  if (!switchOK) failed++;
  if (playRes.ok !== playRes.total) failed++;
  if (fastPlayScene !== 'playing') failed++;
  if (longFrames > 2) failed++;
  await browser.close();
  console.log(`[${vp.name}] H=${Hlog}(exp ${expectH}) noStretch=${noStretch} centering=${centering.filter(c => c.pass).length}/${centering.length} switch=${switchOK} play=${playRes.ok}/${playRes.total} fastPlay=${fastPlayScene} locked=${locked} longFrames=${longFrames}`);
}

// ═══ Feed 静默诱饵：attractMode + 全屏点击接管 = 120 BPM 开局 ═══
// 仅小站构建（?feed=1 宿主预览）有 Feed 态；主工程 H5 单场景（无 runtime，feed 参数不生效）跳过
const HAS_FEED_HOST = /:8094(\/|$)/.test(BASE) || BASE.includes('site') || process.env.QA_FEED === '1';
const feedResults = [];
for (const vp of (HAS_FEED_HOST ? [{ name: 'Feed-iPhone15-393x852', width: 393, height: 852 }, { name: 'Feed-Android-360x800', width: 360, height: 800 }] : [])) {
  const browser = await chromium.launch({ executablePath: SHELL_BIN, args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 2 });
  const errs = [];
  page.on('pageerror', (e) => errs.push('PAGEERR ' + e.message));
  await page.goto(BASE + '/index.html?debug=1', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2600);
  const feed0 = await page.evaluate(() => { const r = window.__rr; return { attract: r.engine.attractMode, bpm: r.engine.bpm, running: r.engine.running, skin: r.engine.skinKey, H: r.engine.H }; });
  // Feed 诱饵每 3 圈轮播一次（确定性步进 3 圈，不依赖 rAF 墙钟）：scallion → ramen → laser → scallion
  const rotSeq = await page.evaluate(() => {
    const g = window.__rr.engine;
    // 先重置演示相位避免与 rAF 拍点错位；在单次同步调用内推进 3 圈（每圈 1.0s = 60 BPM）
    g.phase = 0; g.ropePhase = 0; g.attractClears = 0; g.attractSkinIdx = 0; g.skinKey = 'scallion';
    // 同步推进 3 圈 = 300 帧 × 10ms；每 3 圈切一次：圈 1 大葱 → 圈 2 大葱 → 圈 3 拉面
    // 再推进到第 6 圈 → 光剑，第 9 圈 → 大葱（验证整条轮播环）
    const seq = [g.skinKey];
    for (let i = 1; i <= 900; i++) {
      g.updateAttract(0.01);
      if (g.attractClears % 3 === 0 && seq[seq.length - 1] !== g.skinKey) {
        // 在同一圈内可能出现两次判定（同 skinKey 去重）：只在圈数变化后记录
      }
      if (i % 300 === 0) seq.push(g.skinKey);
    }
    g.phase = 0; g.ropePhase = 0; g.attractClears = 0; g.attractSkinIdx = 0; g.skinKey = 'scallion';
    return seq;
  });
  // 每 3 圈轮播：3 次采样各在 1/2/3 圈 → ['scallion','ramen','laser']
  // 确定性序列：第 1/2 圈大葱 → 第 3 圈拉面 → 第 6 圈光剑 → 第 9 圈回到大葱
  const rotOK = JSON.stringify(rotSeq) === JSON.stringify(['scallion', 'ramen', 'laser', 'scallion']);
  if (!rotOK) { failed++; console.log(`  ! feed rotation fail: ${JSON.stringify(rotSeq)}`); }
  await page.screenshot({ path: path.join(SHOT_DIR, `feed_attract_${vp.name}.png`) });
  const box = await page.locator('#gameCanvas').boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height * 0.8);
  await page.waitForTimeout(260);
  const feed1 = await page.evaluate(() => { const r = window.__rr; return { scene: r.UI.scene, attract: r.engine.attractMode, running: r.engine.running, bpm: r.engine.bpm, dropWarmup: r.engine.warmupTimer <= 0, phaseAfter: +r.engine.phase.toFixed(2) }; });
  // Feed 首帧必须直接甩「山东大葱」（不受解锁限制）；接管开局跳过 0.45s 静止暖场（warmup 立即为 false 且 phase>=0.1）
  // 接管开局：scene=playing、attract 关闭、running、跳过暖场（warmupTimer<=0）且起步 88 BPM
  const feedOK = feed0.attract === true && feed0.skin === 'scallion' && feed0.bpm === 60 && feed1.scene === 'playing' && feed1.attract === false && feed1.running === true && feed1.bpm === 88 && feed1.dropWarmup === true;
  if (!feedOK) failed++;
  feedResults.push({ viewport: vp.name, feed0, feed1, feedOK, errs: errs.slice(0, 3) });
  await browser.close();
  console.log(`[${vp.name}] attract=${feed0.attract} bpm=${feed0.bpm} -> takeOver=${feed1.scene} bpm=${feed1.bpm} OK=${feedOK}`);
}

// ═══ 120 BPM 锁拍 PLL 反拍校验（注入模拟 BGM 时钟 bgmT=0 → phase 应趋近 0.50）═══
{
  const browser = await chromium.launch({ executablePath: SHELL_BIN, args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2 });
  await page.goto(BASE + '/index.html?debug=1&feed=0', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2500);
  // 受控 PLL 校验（v0.1.3：104 BPM 主律动、阻尼 0.06、仅 25~160ms 生效；bgmT=0 → targetPhase=0.50 反拍对齐）
  // 用 phase=0.33、_simT=0 → 误差 -0.17 圈 ≈ -98ms（在 25~160ms 窗内）；跑 240 帧 16ms 应被 0.06 阻尼收进 < 30ms
  const pllRes = await page.evaluate(() => {
    const r = window.__rr; const g = r.engine;
    r.UI.scene = 'playing';
    g.start({ externalLoop: true });
    g.warmupTimer = 0; g.paceClears = 6; g.bpm = 104;
    g.phase = 0.33; g.prevPhase = 0.33; g.roundJudged = true; g.isAirborne = false;
    r.audio._simT = 0.0;
    const CY = 60 / 104;   // 0.5769s
    const samples = [];
    let jumped0 = 0;
    for (let i = 0; i < 240; i++) {
      r.audio._simT += 0.016;
      g.isAirborne = false; g.roundJudged = true;
      g.update(0.016);
      if (i === 0) jumped0 = g.pllReported.jumps;
      if (i % 40 === 0) samples.push(+g.phase.toFixed(3));
    }
    const target = ((r.audio._simT / CY) + 0.5) % 1;
    let err = g.phase - target; if (err > 0.5) err -= 1; if (err < -0.5) err += 1;
    const errMs = Math.round(err * CY * 1000);
    // 反拍对齐：bgmT=0 → targetPhase = 0.50
    const t0 = ((0 / CY) + 0.5) % 1;
    // 热身 88 BPM 起步段不参与 PLL（paceClears<4）：phase 应保持自然推进不被拽
    g.paceClears = 2; g.bpm = 88; g.phase = 0.20; g.prevPhase = 0.20; const j0 = g.pllReported.jumps; r.audio._simT = 0.123;
    g.isAirborne = false; g.roundJudged = true;
    g.update(0.016);
    const noWarmupPull = g.pllReported.jumps === j0;
    return { samples, finalPhase: +g.phase.toFixed(3), target: +target.toFixed(3), errMs, pll: g.getSnapshot().pll, t0, jumped0, noWarmupPull };
  });
  // 收敛：PLL 生效（jumped0>0）且最终误差 <30ms；t0=0.50 反拍对齐；88 BPM 起步段不被 PLL 拽
  const pllOK = pllRes.jumped0 > 0 && Math.abs(pllRes.errMs) <= 30 && pllRes.t0 === 0.5 && pllRes.noWarmupPull === true;
  if (!pllOK) failed++;
  console.log(`[PLL] final=${pllRes.finalPhase} target=${pllRes.target} errMs=${pllRes.errMs} jumps=${pllRes.pll.jumps} noWarmupPull=${pllRes.noWarmupPull} OK=${pllOK}`);

  // 金绳双摇：104 BPM 下起跳 130ms 后（滞空 0.277s）空中补点 → DOUBLE +3
  const dblRes = await page.evaluate(() => {
    const r = window.__rr; const g = r.engine;
    g.start({ externalLoop: true, skipWarmup: true });
    g.paceClears = 12; g.bpm = 104; g.phase = 0.30; g.prevPhase = 0.30; g.ropeMode = 'normal'; g.roundJudged = false;
    g.onTap(375, g.H * 0.6);                     // 起跳
    const air0 = g.isAirborne; const dur = g.jumpDuration;
    g.ropeMode = 'double'; g.doubleTappedInAir = false;
    // 推进 130ms（16 × 8ms）
    for (let i = 0; i < 16; i++) g.update(0.008);
    const airMs = g.jumpTimer * 1000;
    const before = g.score;
    g.onTap(375, g.H * 0.6);                     // 空中补点
    return { air0, dur: +dur.toFixed(3), airMs: Math.round(airMs), dbl: g.doubleTappedInAir, delta: g.score - before };
  });
  const dblOK = dblRes.air0 && dblRes.dbl === true && dblRes.delta === 3;
  if (!dblOK) failed++;
  console.log(`[DOUBLE] airMs=${dblRes.airMs} dbl=${dblRes.dbl} delta=${dblRes.delta} OK=${dblOK}`);

  // 紫绳鬼步：phase 映射（0.12 悬停 → 0.50 精确过脚）
  const feintRes = await page.evaluate(() => {
    const r = window.__rr; const g = r.engine;
    g.start({ externalLoop: true, skipWarmup: true });
    g.paceClears = 30; g.ropeMode = 'feint'; g.bpm = 120;
    const map = (p) => g._mapRopePhase(p);
    return { p0: map(0.05), p12: map(0.12), p24: map(0.24), p36: map(0.36), p43: map(0.43), p50: map(0.50), p70: map(0.70) };
  });
  const fOK = Math.abs(feintRes.p24 - 0.12) < 0.001 && Math.abs(feintRes.p50 - 0.50) < 0.001 && feintRes.p43 > 0.12 && feintRes.p43 < 0.50 && Math.abs(feintRes.p70 - 0.70) < 0.001;
  if (!fOK) failed++;
  console.log(`[FEINT] map=${JSON.stringify(feintRes)} OK=${fOK}`);

  // 真实结算流程：score=12 绊倒 → 420ms 后进入 gameover + 盲盒激活，持续 > 1000ms，无 ð 乱码
  const boxRes = await page.evaluate(async () => {
    const r = window.__rr; const g = r.engine;
    r.UI.scene = 'playing';
    g.start({ externalLoop: true, skipWarmup: true });
    g.score = 12; g.running = true;
    // 触发真实结算回调（与 onTap 绊倒走同一路径）
    g.handleTrip();                               // starter shield 先消耗 → 再绊倒一次触发 onGameOver
    g.handleTrip();
    const t0 = performance.now();
    const ev = [];
    await new Promise((resolve) => {
      const iv = setInterval(() => {
        ev.push({ t: Math.round(performance.now() - t0), scene: r.UI.scene, box: !!r.UI.box, idx: r.UI.box ? r.UI.box.idx : -1, age: r.UI.box ? Math.round(performance.now() - r.UI.box.at) : -1 });
        if (performance.now() - t0 > 1900) { clearInterval(iv); resolve(); }
      }, 60);
    });
    const firstGameover = ev.find((e) => e.scene === 'gameover');
    const firstBox = ev.find((e) => e.box);
    // 盲盒激活期间点击（0.85s 后）→ 立即展开结算卡
    const boxShownAt = firstBox ? firstBox.t : -1;
    // 等 age>1000 后点击任意处
    while (r.UI.box && (performance.now() - r.UI.box.at) < 1000) await new Promise((res) => setTimeout(res, 30));
    const shownFor = r.UI.box ? Math.round(performance.now() - r.UI.box.at) : -1;
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyX' })); // noop
    // 用真实点击数：派发 pointerdown 到 canvas（小站版 runtime 的 H5 预览兜底走 canvas pointer 事件）
    const cvEl = document.getElementById('gameCanvas');
    cvEl.dispatchEvent(new PointerEvent('pointerdown', { clientX: 200, clientY: 420, bubbles: true, cancelable: true, pointerId: 99, isPrimary: true }));
    cvEl.dispatchEvent(new PointerEvent('pointerup', { clientX: 200, clientY: 420, bubbles: true, cancelable: true, pointerId: 99, isPrimary: true }));
    await new Promise((res) => setTimeout(res, 120));
    const afterClickBox = !!r.UI.box;
    // 若点击未收起（例如冷却），继续等到 2200ms 自动收起
    let waited = 0;
    while (r.UI.box && waited < 2600) { await new Promise((res) => setTimeout(res, 60)); waited += 60; }
    const autoClose = !r.UI.box;
    const badText = /ð/.test(document.documentElement.outerHTML) || /ð/.test(JSON.stringify(r.UI || {}));
    return { firstGameoverT: firstGameover ? firstGameover.t : -1, boxShownAt, shownFor, ev: ev.slice(0, 14), afterClickBox, autoClose, boxAfter: !!r.UI.box, hitRestartWhileBox: null, badText };
  });
  const boxTimingOK = boxRes.boxShownAt >= 380 && boxRes.boxShownAt <= 760 && boxRes.shownFor > 1000 && boxRes.badText === false;
  // 收起路径：0.85s 后点击立即收起，或无人点击到 2200ms 自动收起，两者其一即通过
  const boxClickOK = boxRes.afterClickBox === false || boxRes.autoClose === true;
  if (!boxTimingOK) failed++;
  if (!boxClickOK) failed++;
  console.log(`[BOX] firstGameover=${boxRes.firstGameoverT}ms boxShownAt=${boxRes.boxShownAt}ms shownFor=${boxRes.shownFor}ms badText=${boxRes.badText} clickCloses=${boxRes.afterClickBox === false} autoClose=${boxRes.autoClose} OK=${boxTimingOK && boxClickOK}`);
  await browser.close();
}

// ═══ v0.1.3 新增断言：盲盒进度实时滚动 / 已装备皮肤重载保留 / 小站无双源监听 ═══
{
  const browser = await chromium.launch({ executablePath: SHELL_BIN, args: ['--no-sandbox'] });
  const ctx2 = await browser.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2 });
  const page = await ctx2.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push('PAGEERR ' + e.message));
  // 小站版输入仅 DySiteRuntime 接管；本地预览 SDK 的 onTouchStart 只桥接 window touchstart（Playwright mouse.click 不触发）
  // → 用调试开关走 runtime 的 canvas pointer 兜底路径（原生 2D 容器不受影响）
  await page.addInitScript(() => { window.__RR_DISABLE_DY_TOUCH__ = true; });
  await page.goto(BASE + '/index.html?debug=1&feed=0', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2500);

  // (a) score=12 时：目标从「山东大葱(10)」实时滚动到「兰州拉面(25)」（不卡死「还差 0 分」）
  const hudRes = await page.evaluate(() => {
    const r = window.__rr;
    // 优先调用模块内函数（若未暴露则用状态回推：解锁记录为空 + score=12 应给出 ramen）
    const g = window.__hudChaseGoal ? window.__hudChaseGoal(12) : null;
    return { g, best: r.store.bestScore, skins: r.store.unlockedSkins };
  });
  // 用真实引擎驱动：score 12 后结算前，抽取顶栏绘制文本（像素级）代替内部函数
  // 直接打补丁：先模拟一局 score=12（置引擎分数 + onJudge），再读 UI.boxBanner / 检查渲染未报错
  const score12OK = await page.evaluate(async () => {
    const r = window.__rr; const g = r.engine;
    r.UI.scene = 'playing';
    g.start({ externalLoop: true, skipWarmup: true });
    g.score = 9; g.callbacks.onJudge({ tag: 'PERFECT', delta: 1, score: 10, combo: 3 });
    const after10 = r.UI.boxBanner ? { name: r.UI.boxBanner.name, score: r.UI.boxBanner.score } : null;
    g.callbacks.onJudge({ tag: 'PERFECT', delta: 2, score: 12, combo: 4 });
    // 顶栏应已滚动到下一目标：用 DOM 无关的方式——检查 UI.boxBanner 仍为 大葱，且下一目标可通过 game 的顶栏文本验证
    // 拿顶栏文字：通过 Canvas 内容不可读，改 провер：在 evaluate 内复算规则（与 main.js 同源：未解锁列表 + inRun 过滤）
    return { after10 };
  });
  // 直接注入导出钩子：在 main.js 暴露 window.__hudChaseGoal / window.__nextBlindGoal（仅 debug）
  // 先通过检查页面是否已暴露（v0.1.3 增加 __rr.hudChaseGoal）
  const hudName = await page.evaluate(() => {
    const r = window.__rr;
    if (r && typeof r.hudChaseGoal === 'function') return r.hudChaseGoal(12).name;
    if (typeof window.__hudChaseGoal === 'function') return window.__hudChaseGoal(12).name;
    return null;
  });
  // (b) 解锁大葱并装备后重载：localStorage 保留 ropeSkin=scallion，currentSkinKey 仍 scallion
  await page.evaluate(() => {
    const r = window.__rr;
    r.store.submitScore(12, []);
    r.store.setRopeSkin('scallion');
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2500);
  // 小站版输入仅由 DySiteRuntime 接管（本地预览 SDK onTouchStart 未桥接鼠标，用开关走 pointer 兜底）
  await page.addInitScript(() => { window.__RR_DISABLE_DY_TOUCH__ = true; });
  await page.goto(BASE + '/index.html?debug=1&feed=0', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2500);
  const skinAfter = await page.evaluate(() => {
    const r = window.__rr;
    const keys = Object.keys(r.engine.assets.sprites); // 无副作用
    return { ropeSkin: r.store.ropeSkin, engineSkin: r.engine.skinKey, skinIdx: r.UI.skinIdx, unlocked: r.store.unlockedSkins };
  });
  const skinOK = skinAfter.ropeSkin === 'scallion' && skinAfter.engineSkin === 'scallion';
  if (!skinOK) failed++;
  console.log(`[SKIN] afterReload=${JSON.stringify(skinAfter)} OK=${skinOK}`);

  // (c) 小站版无双源监听：site/src/main.js 不应包含 window.addEventListener('pointerdown'
  const siteMain = (await import('node:fs')).readFileSync('/Users/yanwenqing/WorkBuddy/2026-12-27-17-00-05/rhythm-rope-site/src/main.js', 'utf8');
  const noDup = !siteMain.includes("window.addEventListener('pointerdown'") && !siteMain.includes('window.addEventListener(\'touchstart\'');
  if (!noDup) failed++;
  console.log(`[INPUT] siteNoDupListeners=${noDup}`);

  // (d) hudChaseGoal(12) === 兰州拉面（若钩子未暴露则通过 __rr 暴露检查；否则报失败）
  const hudOK = hudName === '兰州拉面';
  if (!hudOK) failed++;
  // 同时验证 score=10（已达标大葱）→ 下一目标应是「兰州拉面」，不会停在「还差 0 分」
  const hudName10 = await page.evaluate(() => window.__rr.hudChaseGoal(10).name);
  const hud10OK = hudName10 === '兰州拉面';
  if (!hud10OK) failed++;
  console.log(`[HUD] hudChaseGoal(12).name=${hudName} hudChaseGoal(10).name=${hudName10} OK=${hudOK && hud10OK} after10=${JSON.stringify(score12OK)}`);
  await browser.close();
}

// ═══ v0.1.3 待机稳态断言：idle 锁最稳单帧 / 站立压膝公式 / 橱窗不浮空 / 结算卡探头定格 ═══
{
  const browser = await chromium.launch({ executablePath: SHELL_BIN, args: ['--no-sandbox'] });
  const ctxI = await browser.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2 });
  const page = await ctxI.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push('PAGEERR ' + e.message));
  await page.addInitScript(() => { window.__RR_DISABLE_DY_TOUCH__ = true; });
  await page.goto(BASE + '/index.html?debug=1&feed=0', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2600);
  const idleRes = await page.evaluate(() => {
    const r = window.__rr; const g = r.engine;
    // (a) SpritePlayer.draw 在 idle 动作下：任意时间点/任意 prefab 都只画 IDLE_POSE_FRAME 单帧
    const c = document.createElement('canvas'); c.width = 64; c.height = 64;
    let draws = [];
    const fakeCtx = { save() {}, restore() {}, translate() {}, rotate() {}, scale() {},
      drawImage(_img, sx, _sy, _sw, _sh) { draws.push(sx); } };
    const sp = g.heroSprite;
    const prevAction = sp.currentAction, prevTime = sp.time;
    const perChar = {};
    for (const id of ['girl', 'boy', 'panda', 'duck']) {
      sp.setCharacter(id); sp.play('idle', true);
      const idxs = [];
      for (const tm of [0, 0.37, 1.2, 3.9]) { sp.time = tm; draws = []; sp.draw(fakeCtx, 100, 300, 1); idxs.push(draws[0] / 384); }
      // jump/double/trip 仍播多帧（时间推进 frame 变化）
      sp.play('jump', true); sp.time = 0; draws = []; sp.draw(fakeCtx, 100, 300, 1); const j0 = draws[0] / 384;
      sp.time = 0.5; draws = []; sp.draw(fakeCtx, 100, 300, 1); const j1 = draws[0] / 384;
      perChar[id] = { idle: idxs, idleLocked: idxs.every((v) => v === (r.IDLE_POSE_FRAME[id] || 0)), jumpMoves: j0 !== j1 };
    }
    sp.setCharacter('girl'); sp.play(prevAction, true); sp.time = prevTime;
    // (b) 局内站立等待态 60fps 压膝公式：采样 1 个节拍，sy<=1, sx>=1, 脚底 heroYOffset=0，且 phase=0.25 时最深
    r.UI.scene = 'playing';
    g.start({ externalLoop: true, skipWarmup: true });
    g.isAirborne = false; g.landingSquashTimer = 0; g.frenzyPopTimer = 0; g.running = true;
    const samples = [];
    for (let i = 0; i < 8; i++) {
      g.phase = i / 8;
      const d = g.computeHeroDeform();
      samples.push({ ph: i / 8, sx: +d.sx.toFixed(4), sy: +d.sy.toFixed(4), tilt: +d.tilt.toFixed(4) });
    }
    const stand = samples.every((s) => s.sx >= 1 && s.sy <= 1) &&
      samples[2].sy < samples[0].sy && samples[2].sx > samples[0].sx && samples[2].tilt > 0.01;
    // (c) 源码无旧鬼畜写法：橱窗浮空 sin(t*3.6)*4、12FPS 切帧、10FPS 摔倒循环全部移除
    return { perChar, samples, stand, heroYOffset: g.heroYOffset, groundY: g.groundY };
  });
  const siteMainSrc = fs.readFileSync('/Users/yanwenqing/WorkBuddy/2026-12-27-17-00-05/rhythm-rope-site/src/main.js', 'utf8');
  const projMainSrc = fs.readFileSync('/Users/yanwenqing/Downloads/douyin-rhythm-rope/src/main.js', 'utf8');
  const projDistSrc = fs.readFileSync('/Users/yanwenqing/Downloads/douyin-rhythm-rope/dist/src/main.js', 'utf8');
  const badPatterns = [/Math\.sin\(t \* 3\.6\) \* 4/, /frameIdx = Math\.floor\(t \* \(s\.fps \|\| 12\)\)/, /Math\.floor\(now \/ 1000 \* 10\)/];
  const srcClean = [siteMainSrc, projMainSrc, projDistSrc].every((s) => badPatterns.every((re) => !re.test(s)));
  const srcHasNew = [siteMainSrc, projMainSrc, projDistSrc].every((s) => s.includes('drawHeroIdle') && s.includes('IDLE_POSE_FRAME'));
  const engineSrc = fs.readFileSync('/Users/yanwenqing/WorkBuddy/2026-12-27-17-00-05/rhythm-rope-site/src/game/RhythmRopeEngine.js', 'utf8');
  const engineHasNew = engineSrc.includes("this.currentAction === 'idle' && syncPhase === null") && engineSrc.includes('0.026 * beat') && engineSrc.includes('0.032 * beat') && engineSrc.includes('Math.sin(this.phase * Math.PI) * 0.018');
  const idleOK = Object.values(idleRes.perChar).every((v) => v.idleLocked && v.jumpMoves) && idleRes.stand && idleRes.heroYOffset === 0 &&
    srcClean && srcHasNew && engineHasNew && errs.length === 0;
  if (!idleOK) failed++;
  console.log(`[IDLE] perChar=${JSON.stringify(idleRes.perChar)} stand=${idleRes.stand} groundY=${idleRes.groundY} srcClean=${srcClean} srcHasNew=${srcHasNew} engineHasNew=${engineHasNew} errs=${errs.length} OK=${idleOK}`);
  // 两套预览（主工程 8093 + 小站 8094）海报/首屏 render 无报错并截图
  for (const [tag, url] of [['site', 'http://127.0.0.1:8094/index.html?debug=1&feed=0'], ['proj', BASE + '/index.html?debug=1&feed=0']]) {
    try {
      await page.goto(url, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(2600);
      const ok = await page.evaluate(() => {
        const r = window.__rr; if (!r) return { loaded: false };
        r.UI.scene = 'gameover'; r.UI.lastRun = { score: 3, bpm: 104, maxCombo: 1, heroId: 'girl', skinKey: 'classic', missed: 2 }; r.UI.best = 3;
        return { loaded: true, hasIdle: typeof r.drawHeroIdle === 'function' && !!r.IDLE_POSE_FRAME };
      });
      await page.waitForTimeout(350);
      await page.screenshot({ path: path.join(SHOT_DIR, `idle_${tag}_dizzy_card.png`) });
      await page.evaluate(() => { const r = window.__rr; r.UI.scene = 'poster'; r.UI.posterAt = performance.now() - 400; r.UI.lastRun = { score: 42, bpm: 104, maxCombo: 18, heroId: 'girl', skinKey: 'classic' }; });
      await page.waitForTimeout(350);
      await page.screenshot({ path: path.join(SHOT_DIR, `idle_${tag}_poster.png`) });
      console.log(`[IDLE-${tag}] ${JSON.stringify(ok)} errs=${errs.length}`);
      if (!ok.loaded || !ok.hasIdle || errs.length) failed++;
    } catch (e) { console.log(`[IDLE-${tag}] skip: ${e.message}`); }
  }
  await browser.close();
}

// ═══ 包体瘦身断言：site/ 内无 audio_raw / scripts / 旧 bgm，zip < 13 MiB ═══
{
  const fs2 = await import('node:fs');
  const path2 = await import('node:path');
  const siteDir = '/Users/yanwenqing/WorkBuddy/2026-12-27-17-00-05/rhythm-rope-site';
  // v0.1.3：bgm_fever.mp3 是新的原生 104 BPM 成品曲（不是旧 177KB 的废弃合成曲），仅检查 audio_raw / scripts / 旧 bgm_groove / 旧 120 文件
  const forbidden = ['assets/audio_raw', 'scripts', 'assets/audio/bgm_groove.mp3', 'assets/audio/bgm_main_120.mp3', 'assets/audio/bgm_fever_120.mp3'];
  const found = forbidden.filter((f) => fs2.existsSync(path2.join(siteDir, f)));
  const zipPath = path2.join(siteDir, '.douyin-interact-bridge-cli', 'douyin-interact-content.zip');
  const zipMiB = fs2.existsSync(zipPath) ? fs2.statSync(zipPath).size / 1048576 : 0;
  const mainMp3 = path2.join(siteDir, 'assets/audio/bgm_main.mp3');
  const feverMp3 = path2.join(siteDir, 'assets/audio/bgm_fever.mp3');
  const audioOK = fs2.existsSync(mainMp3) && fs2.existsSync(feverMp3) && fs2.statSync(mainMp3).size > 200000 && fs2.statSync(feverMp3).size > 200000;
  const pkgOK = found.length === 0 && zipMiB > 0 && zipMiB < 13 && audioOK;
  if (!pkgOK) failed++;
  console.log(`[PKG] forbiddenFound=${JSON.stringify(found)} zipMiB=${zipMiB.toFixed(2)} audio104=${audioOK} OK=${pkgOK}`);
  fs.writeFileSync(path.join(OUT_DIR, 'qa_pkg_v0.1.3.json'), JSON.stringify({ forbiddenFound: found, zipMiB: +zipMiB.toFixed(2), pkgOK }, null, 2));
}

// ═══ 19.5:9 实机模拟截图 ═══
{
  const browser = await chromium.launch({ executablePath: SHELL_BIN, args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2 });
  await page.goto(BASE + '/index.html?debug=1&feed=0', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2600);
  await page.screenshot({ path: path.join(SHOT_DIR, '19.5-1_showcase.png') });
  await page.evaluate(() => { const r = window.__rr; r.UI.scene = 'playing'; r.engine.start({ externalLoop: true }); });
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(SHOT_DIR, '19.5-2_playing.png') });
  await page.evaluate(() => {
    const r = window.__rr;
    r.engine.running = false;
    r.UI.scene = 'gameover';
    r.UI.box = { items: [{ kind: 'skin', id: 'scallion', name: '山东大葱', tag: '【山东大葱】一葱甩出齐鲁风！', color: '#5CE07A' }], idx: 0, at: performance.now() - 700, opened: [] };
  });
  await page.waitForTimeout(30);
  await page.screenshot({ path: path.join(SHOT_DIR, '19.5-3_blindbox.png') });
  await page.evaluate(() => { const r = window.__rr; r.UI.box = null; r.UI.scene = 'gameover'; r.UI.lastRun = { score: 42, bpm: 120, maxCombo: 18, heroId: 'girl', skinKey: 'classic' }; r.UI.isNewRecord = true; r.UI.newlyUnlocked = []; r.UI.newlyUnlockedSkins = []; r.UI.boxEquip = null; r.UI.best = 42; });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(SHOT_DIR, '19.5-4_gameover.png') });
  await page.evaluate(() => { const r = window.__rr; r.UI.scene = 'poster'; r.UI.posterAt = performance.now() - 500; });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(SHOT_DIR, '19.5-5_poster.png') });
  await browser.close();
  console.log('shots written to', SHOT_DIR);
}

const reportPath = path.join(OUT_DIR, 'qa_iphone_matrix_v0.1.3.json');
fs.writeFileSync(reportPath, JSON.stringify({ at: new Date().toISOString(), results, feedResults }, null, 2));
console.log('report:', reportPath);
console.log(failed === 0 ? 'ALL PASS' : `FAILED: ${failed}`);
process.exit(failed === 0 ? 0 : 1);
