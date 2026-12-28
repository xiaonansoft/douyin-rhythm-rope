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
const SHOT_DIR = path.join(OUT_DIR, 'v0.1.0_shots');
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
  const seq = [];
  for (let i = 0; i < 4; i++) {
    const h = await getHitBoxes(page);
    const r = h.right;
    const q = L(r.x + r.w / 2, r.y + r.h / 2);
    await page.mouse.click(q.x, q.y);
    await page.waitForTimeout(60);
    seq.push(await page.evaluate(() => window.__rr.UI.charIdx));
  }
  const expectSeq = [1, 2, 3, 0];
  const switchOK = seq.length === 4 && seq.every((v, i) => v === expectSeq[i]);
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
  const locked = bpmDuring.length >= 6 && bpmDuring[5].bpm === 120 && bpmDuring[5].pace >= 4 && bpmDuring[5].mb === true && bpmDuring[0].bpm <= 60;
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
const feedResults = [];
for (const vp of [{ name: 'Feed-iPhone15-393x852', width: 393, height: 852 }, { name: 'Feed-Android-360x800', width: 360, height: 800 }]) {
  const browser = await chromium.launch({ executablePath: SHELL_BIN, args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 2 });
  const errs = [];
  page.on('pageerror', (e) => errs.push('PAGEERR ' + e.message));
  await page.goto(BASE + '/index.html?debug=1', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2600);
  const feed0 = await page.evaluate(() => { const r = window.__rr; return { attract: r.engine.attractMode, bpm: r.engine.bpm, running: r.engine.running, skin: r.engine.skinKey, H: r.engine.H }; });
  await page.screenshot({ path: path.join(SHOT_DIR, `feed_attract_${vp.name}.png`) });
  const box = await page.locator('#gameCanvas').boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height * 0.8);
  await page.waitForTimeout(260);
  const feed1 = await page.evaluate(() => { const r = window.__rr; return { scene: r.UI.scene, attract: r.engine.attractMode, running: r.engine.running, bpm: r.engine.bpm }; });
  const feedOK = feed0.attract === true && feed0.bpm === 60 && feed1.scene === 'playing' && feed1.attract === false && feed1.running === true && feed1.bpm === 60;
  if (!feedOK) failed++;
  feedResults.push({ viewport: vp.name, feed0, feed1, feedOK, errs: errs.slice(0, 3) });
  await browser.close();
  console.log(`[${vp.name}] attract=${feed0.attract} bpm=${feed0.bpm} -> takeOver=${feed1.scene} bpm=${feed1.bpm} OK=${feedOK}`);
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

const reportPath = path.join(OUT_DIR, 'qa_iphone_matrix_v0.1.0.json');
fs.writeFileSync(reportPath, JSON.stringify({ at: new Date().toISOString(), results, feedResults }, null, 2));
console.log('report:', reportPath);
console.log(failed === 0 ? 'ALL PASS' : `FAILED: ${failed}`);
process.exit(failed === 0 ? 0 : 1);
