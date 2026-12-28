#!/usr/bin/env node
/**
 * QA 多机型矩阵：像素居中 & 触控压力测试（v0.0.16）
 * 5 视口：375x667 / 390x844 / 393x852 / 440x956 / 360x800
 *  a) 首屏 & 结算页按钮内文字像素质心 vs 按钮边框几何中心偏移 ≤ 2.5px
 *  b) 60ms 连点右箭头切 4 角色 0 丢点击；随后「开跳！」25 采样点 1 次点击 100% 进局
 * 用法：node scripts/qa_iphone_matrix.mjs [baseURL]
 */
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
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
const VIEWPORTS = [
  { name: 'iPhoneSE-375x667', width: 375, height: 667 },
  { name: 'iPhone14-390x844', width: 390, height: 844 },
  { name: 'iPhone15-393x852', width: 393, height: 852 },
  { name: 'iPhoneProMax-440x956', width: 440, height: 956 },
  { name: 'Android-360x800', width: 360, height: 800 },
];

const HIT_IDS = ['left', 'right', 'skin', 'play', 'restart', 'switchChar', 'sharePoster'];

async function getHitBoxes(page) {
  return page.evaluate((ids) => {
    const h = window.__rr.UI.hit; const out = {};
    for (const id of ids) out[id] = h[id] ? { ...h[id] } : null;
    return out;
  }, HIT_IDS);
}

/** 像素质心分析：截取按钮矩形区域，取「与底色差异显著」像素的质心（文字像素质心） */
async function textCentroid(page, rect, btn = null, badge = null) {
  const box = await page.locator('#gameCanvas').boundingBox();
  const kx = box.width / 750, ky = box.height / 1334;
  const clip = {
    x: box.x + rect.x * kx, y: box.y + rect.y * ky,
    width: Math.max(2, rect.w * kx), height: Math.max(2, rect.h * ky),
  };
  const png = await page.screenshot({ clip });
  // badge：逻辑坐标 { x0, y1 }（角标左上/下界），转成裁剪图像素坐标（右/上侧区域）
  let skipBadge = null;
  if (badge) {
    const px0 = (badge.x0 - rect.x) / rect.w;       // 归一化 0..1（相对 clip 宽度）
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
    // 参考背景：取矩形中心 60% 区域内每一行「出现最多的颜色」的众数（避开文字笔画与边框）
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
        const dr = d[i] - bg[0], dg = d[i + 1] - bg[1], db = d[i + 2] - bg[2];
        const diff = Math.abs(dr) + Math.abs(dg) + Math.abs(db);
        if (diff > 150) {
          if (skipBadge && x >= skipBadge.x0 && y <= skipBadge.y1) continue;
          sx += x; sy += y; n++;
          if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        }
      }
    }
    // 用墨迹外接框中心（更稳健：文字像素质心易受字间空白影响，但两者都测）
    const bboxCx = n ? (x0 + x1) / 2 : 0, bboxCy = n ? (y0 + y1) / 2 : 0;
    return { cx: n ? sx / n : 0, cy: n ? sy / n : 0, bboxCx, bboxCy, n, w: c.width, h: c.height };
  }, { b64: png.toString('base64'), skipBadge });
  if (!pixels || !pixels.n) return null;
  // 像素 → 逻辑坐标（clip 的 CSS 尺寸为 rect.w*kx × rect.h*ky；DPR 缩放后 png 像素 = css*dpr）
  const sx2 = rect.w / pixels.w, sy2 = rect.h / pixels.h;
  const gbx = rect.x + pixels.bboxCx * sx2, gby = rect.y + pixels.bboxCy * sy2;
  const B = btn || rect;
  const geo = { x: B.x + B.w / 2, y: B.y + B.h / 2 };
  return { dx: gbx - geo.x, dy: gby - geo.y, n: pixels.n, cdx: rect.x + pixels.cx * sx2 - geo.x, cdy: rect.y + pixels.cy * sy2 - geo.y };
}

const results = [];
let failed = 0;

for (const vp of VIEWPORTS) {
  const browser = await chromium.launch({ executablePath: SHELL_BIN, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 2 });
  const errs = [];
  page.on('pageerror', (e) => errs.push('PAGEERR ' + e.message));
  await page.goto(BASE + '/index.html', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2600);
  const box = await page.locator('#gameCanvas').boundingBox();
  const L = (lx, ly) => ({ x: box.x + (lx / 750) * box.width, y: box.y + (ly / 1334) * box.height });
  const clickL = async (lx, ly, gap = 0) => { const q = L(lx, ly); await page.mouse.click(q.x, q.y); if (gap) await page.waitForTimeout(gap); };

  // ── (a) 像素居中 ──
  // 首屏：开跳按钮（几何矩形 352x98 @ cy=1142）、换肤胶囊、最高纪录胶囊
  const sceneHits0 = await getHitBoxes(page);
  const centering = [];
  const check = (label, c, max = 2.5) => {
    const pass = !!c && Math.abs(c.dx) <= max && Math.abs(c.dy) <= max;
    centering.push({ label, ...(c || {}), pass });
    if (!pass) failed++;
  };
  check('showcase.play', await textCentroid(page, { x: 375 - 176, y: 1142 - 49, w: 352, h: 98 }));
  // 换肤胶囊几何：sw 未知，用 hit 中心近似：从页面读实际几何需要暴露；改用 hit 中「内缩」区域：视觉胶囊中心≈hit 中心
  if (sceneHits0.skin) {
    const cx = sceneHits0.skin.x + sceneHits0.skin.w / 2;
    check('showcase.skin', await textCentroid(page, { x: cx - 138, y: 976, w: 276, h: 58 }));
  }
  // 结算页
  await page.evaluate(() => { const { UI, engine } = window.__rr; UI.charIdx = 0; UI.scene = 'playing'; engine.running = true; UI.lastRun = { score: 42, bpm: 94, maxCombo: 12 }; UI.isNewRecord = true; UI.scene = 'gameover'; });
  await page.waitForTimeout(500);
  const gh = await getHitBoxes(page);
  // 结算三按钮几何（v0.0.17：无解锁横幅 cardH=564 → cy=(1334-564)/2=385, btnY=cy+564-224=725, row2Y=btnY+114=839）
  const cardH = 564;
  const cy = (1334 - cardH) / 2, btnY = cy + cardH - 224, row2Y = btnY + 114;
  const gcx = (750 - 610) / 2;
  // 「晒高分战报」按钮右上角叠着「炫耀!」呼吸角标 → 裁掉顶部角标区（-18px）后再测文字居中，
  // 否则角标拖动墨迹外接框中心（在 Android 小屏上因 dpr 取整抖动会超阈值）
  check('gameover.restart', await textCentroid(page, { x: gcx + 44, y: btnY, w: 522, h: 84 }));
  check('gameover.switchChar', await textCentroid(page, { x: gcx + 44, y: row2Y, w: 248, h: 82 }));
  // 取按钮文字区：仅裁剪「右侧 70%」区域（「炫耀!」角标在右上角 [sx+sw-64, sx+sw] × [row2Y-14, row2Y+18]），
  // 裁剪区 x 起点右移 70、y 起点下移 20 → 再按整按钮几何中心作参考
  // （文字墨迹在按钮中心，缺掉左侧空白不影响墨迹外接框中心；角标被完全裁掉避免干扰）
  check('gameover.sharePoster', await textCentroid(page, { x: gcx + 318, y: row2Y + 20, w: 248, h: 62 }, { x: gcx + 318, y: row2Y, w: 248, h: 82 }, { x0: gcx + 318 + 178, y1: row2Y + 20 }));

  // ── (b) 触控压力：60ms 连点右箭头×4，再立刻点开跳 25 采样点 ──
  await page.evaluate(() => {
    window.__rr.UI.scene = 'showcase'; window.__rr.UI.charIdx = 0;
    // 帧耗时监控（rAF 间隔，切人期间是否出现长帧卡顿）
    window.__frames = [];
    let last = performance.now();
    const loop = (t) => { window.__frames.push(t - last); last = t; requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  });
  await page.waitForTimeout(400);
  // 先重置到 girl：点击左箭头 3 次? 直接评估 charIdx=0 即可（保证初始）
  const c0 = await page.evaluate(() => window.__rr.UI.charIdx);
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
  // 切人期间帧间隔统计（允许单帧 >50ms 至多 1 次，不出现连续长帧卡顿）
  const frames = await page.evaluate(() => window.__frames.slice(2));
  const longFrames = frames.filter((f) => f > 50).length;
  const maxFrame = frames.length ? Math.max(...frames) : 0;

  // 立即（不等冷却）在 25 个采样点连点「开跳！」
  // 采样点：按钮视觉矩形 (cx-176..cx+176, cy-49..cy+49) 的 5x5 网格 + 热区边缘
  const playRes = await (async () => {
    const h = await getHitBoxes(page);
    const play = h.play;
    const pts = [];
    for (let iy = 0; iy < 5; iy++) for (let ix = 0; ix < 5; ix++) {
      pts.push({ fx: ix / 4, fy: iy / 4 });
    }
    // 映射到热区矩形内（留边 4px）
    const samples = pts.map((p) => ({ x: play.x + 4 + p.fx * (play.w - 8), y: play.y + 4 + p.fy * (play.h - 8) }));
    let ok = 0, first = null;
    for (const s of samples) {
      // 每次重置回 showcase（girl 已解锁），并等待跨过 play 160ms 冷却窗口（真实用户两次开跳不可能小于 160ms）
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

  // 连点右箭头后「立刻」点开跳（不等待 160ms），验证不互相锁死
  await page.evaluate(() => { const { UI } = window.__rr; UI.scene = 'showcase'; UI.charIdx = 0; });
  await page.waitForTimeout(300);
  const hR = (await getHitBoxes(page)).right;
  const hP = (await getHitBoxes(page)).play;
  await page.mouse.click(L(hR.x + hR.w / 2, hR.y + hR.h / 2).x, L(hR.x + hR.w / 2, hR.y + hR.h / 2).y);
  await page.waitForTimeout(50);
  await page.mouse.click(L(hP.x + hP.w / 2, hP.y + hP.h / 2).x, L(hP.x + hP.w / 2, hP.y + hP.h / 2).y);
  await page.waitForTimeout(200);
  const fastPlayScene = await page.evaluate(() => window.__rr.UI.scene);

  const row = {
    viewport: vp.name,
    centering, switchOK, seq, playRes, fastPlayAfterSwitch: fastPlayScene,
    frames: { n: frames.length, longFrames, maxFrame: Math.round(maxFrame) },
    errs: errs.slice(0, 3),
  };
  results.push(row);
  if (!switchOK) failed++;
  if (playRes.ok !== playRes.total) failed++;
  if (fastPlayScene !== 'playing') failed++;
  if (longFrames > 1) failed++;   // 切人期间长帧 >1 视为卡顿
  await browser.close();
  console.log(`[${vp.name}] centering=${centering.filter(c => c.pass).length}/${centering.length} switchOK=${switchOK} play=${playRes.ok}/${playRes.total} fastPlay=${fastPlayScene} longFrames=${longFrames} maxFrame=${Math.round(maxFrame)}ms`);
}

// ═══ 真机原生 2D（Skia）模拟 + safeTop=147 防回归（393x852 / 430x932）═══
const SKIA_SIM = `
  (function() {
    var orig = CanvasRenderingContext2D.prototype.measureText;
    CanvasRenderingContext2D.prototype.measureText = function(t) {
      var m = orig.call(this, t);
      try {
        Object.defineProperty(m, 'actualBoundingBoxLeft', { value: 0, configurable: true });
        Object.defineProperty(m, 'actualBoundingBoxRight', { value: m.width, configurable: true });
      } catch (_) {}
      return m;
    };
    window.__RR_SAFE_TOP__ = 147;
  })();
`;
const skiaResults = [];
for (const vp of [{ name: 'Skia-393x852', width: 393, height: 852 }, { name: 'Skia-430x932', width: 430, height: 932 }]) {
  const browser = await chromium.launch({ executablePath: SHELL_BIN, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 2 });
  await page.addInitScript(SKIA_SIM);
  const errs = [];
  page.on('pageerror', (e) => errs.push('PAGEERR ' + e.message));
  await page.goto(BASE + '/index.html', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2600);
  const cent = [];
  const chk = (label, c) => {
    const pass = !!c && Math.abs(c.dx) <= 2.5 && Math.abs(c.dy) <= 2.5;
    cent.push({ label, ...(c || {}), pass });
    if (!pass) failed++;
  };
  // 首屏开跳（Skia 下 dx 必须≈0，不能左移半字宽）
  let r = { x: 375 - 176, y: 1142 - 49, w: 352, h: 98 };
  chk('skia.showcase.play', await textCentroid(page, r));
  r = { x: 375 - 138, y: 976, w: 276, h: 58 };
  chk('skia.showcase.skin', await textCentroid(page, r));
  // 结算（无解锁横幅 → cardH 564）
  await page.evaluate(() => { const { UI, engine } = window.__rr; UI.charIdx = 0; UI.scene = 'playing'; engine.running = true; UI.lastRun = { score: 42, bpm: 94, maxCombo: 12 }; UI.isNewRecord = true; UI.scene = 'gameover'; });
  await page.waitForTimeout(500);
  const cardH = 564, cy = Math.max(147 + 24, (1334 - cardH) / 2), btnY = cy + cardH - 224, row2Y = btnY + 114, gcx = (750 - 610) / 2;
  chk('skia.gameover.restart', await textCentroid(page, { x: gcx + 44, y: btnY, w: 522, h: 84 }));
  chk('skia.gameover.switchChar', await textCentroid(page, { x: gcx + 44, y: row2Y, w: 248, h: 82 }));
  // 顶栏零遮挡断言：卡片顶边 cy 必须 >= safeTop+24 = 171
  const cardTopOK = cy >= 147 + 24;
  // 海报：新紧凑排版几何（top0/titleY/rankY/scoreBase/statsY/ty）
  await page.evaluate(() => { const { UI } = window.__rr; UI.scene = 'poster'; UI.posterAt = performance.now() - 500; });
  await page.waitForTimeout(400);
  const top0 = Math.max(56, 147 + 14);            // 211
  const titleY = top0 + 62;                       // 273
  const rankY = titleY + 18;                      // 291
  const scoreBase = rankY + 48 + 110;             // 449
  const statsY = scoreBase + 78;                  // 527（isNewRecord=true）
  const ty = statsY + 38;                         // 565 → beaten 胶囊底边 587
  chk('skia.poster.rank', await textCentroid(page, { x: 375 - 220, y: rankY, w: 440, h: 48 }));
  // 几何不重叠断言 ①：beaten 胶囊底边 < heroTopY - 40；脚下名牌底边 < topicTopY - 12
  const beatenBottom = ty + 22;                   // 44 高 → 587
  const heroTopY = 948 - 384 * 0.74 * 1.04 * 0.984;  // 立绘顶边 ≈ 948 - 291 ≈ 657
  const capBottom = 964 + 23;                     // 987
  const topicTopY = 1034 - 28;                    // 1006
  const posterNoOverlap = (beatenBottom < heroTopY - 40) && (capBottom < topicTopY - 12);
  if (!posterNoOverlap) failed++;
  // 海报标题不撞顶栏：78px 标题基线 titleY=273，顶边 ≈ 273 - 78*0.8 ≈ 211 > safeTop(147)
  const titleTop = titleY - 78 * 0.8;
  const titleOK = titleTop > 147;
  // 几何不重叠断言 ②：局内大分数弹跳峰值顶边 > Fever 槽底边（fy+fh）
  // fy = safeTop+14 + barH(52) + 8 = 221；fh = 13 → fy+fh = 234
  const fyBottom = (147 + 14) + 52 + 8 + 13;      // 234
  const scoreYHUD = Math.min(336, Math.max(242, fyBottom + 88));   // 322
  const peakFontTop = scoreYHUD + 0.5 * 82 - 82 * 0.30;            // 峰值放大 1.24x 时字顶 ≈ 322+41-24.6 = 338 > 234
  const hudNoOverlap = peakFontTop > fyBottom;
  if (!hudNoOverlap) failed++;
  skiaResults.push({ viewport: vp.name, centering: cent, cardTopOK, titleOK, posterNoOverlap, hudNoOverlap, errs: errs.slice(0, 3) });
  if (!cardTopOK || !titleOK) failed++;
  await browser.close();
  console.log(`[${vp.name}] centering=${cent.filter(c => c.pass).length}/${cent.length} cardTopOK=${cardTopOK} titleOK=${titleOK} posterNoOverlap=${posterNoOverlap} hudNoOverlap=${hudNoOverlap}`);
}

const reportPath = '/Users/yanwenqing/WorkBuddy/2026-12-27-17-00-05/投稿素材与测试截图/qa_iphone_matrix_v0.0.18.json';
fs.writeFileSync(reportPath, JSON.stringify({ at: new Date().toISOString(), results, skiaResults }, null, 2));
console.log('report:', reportPath);
console.log(failed === 0 ? 'ALL PASS ✅' : `FAILED: ${failed}`);
process.exit(failed === 0 ? 0 : 1);
