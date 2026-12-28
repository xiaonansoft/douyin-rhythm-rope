// v0.1.4 targeted regression checks (runs against main-project H5 at :8093)
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require('/tmp/rrtest/node_modules/playwright-core');
const base = path.join(process.env.HOME, 'Library/Caches/ms-playwright');
let SHELL = null;
for (const d of fs.readdirSync(base)) { const p = path.join(base, d, 'chrome-headless-shell-mac-arm64', 'chrome-headless-shell'); if (fs.existsSync(p)) SHELL = p; }
const BASE = process.argv[2] || 'http://127.0.0.1:8093';
const out = {};
const browser = await chromium.launch({ executablePath: SHELL, args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2 });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
await page.goto(BASE + '/index.html?debug=1&feed=0', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(3000);

// 1) lazy loading: other heroes' double/trip not preloaded; switching hero loads them
out.lazy = await page.evaluate(async () => {
  const sp = window.__rr.engine.assets.sprites;
  const has = (k) => Boolean(sp[k] && sp[k].img);
  const before = { girl_double: has('girl_double'), boy_double: has('boy_double'), boy_trip: has('boy_trip'), panda_double: has('panda_double'), boy_jump: has('boy_jump') };
  window.__rr.engine.setHero('boy');
  await new Promise((r) => setTimeout(r, 1500));
  const after = { boy_double: has('boy_double'), boy_trip: has('boy_trip') };
  window.__rr.engine.setHero('girl');
  return { before, after };
});

// 2) feed-safe ruleset: only normal rope, never Fever
out.feedSafe = await page.evaluate(() => {
  const g = window.__rr.engine;
  g.start({ externalLoop: true, feedSafe: true });
  g.paceClears = 40; let modes = new Set();
  for (let i = 0; i < 200; i++) modes.add(g.pickNextRopeMode());
  g.feverEnergy = 999; g.roundJudged = false; g.phase = 0.45;
  g.handleSuccess('PERFECT');
  const r = { modes: [...modes], isFever: g.isFever };
  g.setFeedSafe(false);
  modes = new Set(); for (let i = 0; i < 400; i++) modes.add(g.pickNextRopeMode());
  r.detailModes = [...modes];
  g.running = false;
  return r;
});

// 3) feint judging uses 2-beat round
out.feint = await page.evaluate(() => {
  const g = window.__rr.engine; const tags = [];
  const orig = g.callbacks.onJudge; g.callbacks.onJudge = (ev) => { tags.push(ev.tag); };
  g.start({ externalLoop: true }); g.warmupTimer = 0; g.paceClears = 30; g.bpm = 104; g.ropeMode = 'feint';
  g.phase = 0.45 + 0.10; g.isAirborne = false; g.roundJudged = false;   // +115ms real (2-beat round)
  g.onTap(375, 600);
  const err = Math.round(g.tapErrorMs);
  g.callbacks.onJudge = orig; g.running = false;
  return { tapErrorMs: err, tags };
});

// 4) PLL re-acquire after a half-beat offset (old PLL never closed > 160ms)
out.pll = await page.evaluate(() => {
  const r = window.__rr; const g = r.engine; const CY = 60 / 104;
  r.UI.scene = 'playing';
  g.start({ externalLoop: true }); g.warmupTimer = 0; g.paceClears = 8; g.bpm = 104;
  r.audio._simT = 0.0; g.phase = 0.02; g.prevPhase = 0.02;   // target 0.5 -> err -0.48 (~-277ms)
  g.roundJudged = false; g.speedupGrace = 0; g.starterShieldAvailable = true;
  for (let i = 0; i < 300; i++) {
    r.audio._simT += 0.016;
    // perfect player: jump right at center
    if (!g.roundJudged && g.phase >= 0.45 && g.phase < 0.6) { g.roundJudged = true; g.paceClears += 1; }
    g.isAirborne = false;
    g.update(0.016);
    if (!g.running) break;
  }
  const target = ((r.audio._simT / CY) + 0.5) % 1;
  let err = g.phase - target; if (err > 0.5) err -= 1; if (err < -0.5) err += 1;
  const res = { errMs: Math.round(err * CY * 1000), relocks: g.pllReported.relocks || 0, running: g.running };
  g.running = false; delete r.audio._simT;
  return res;
});

// 5) hitstop no longer loses beat time
out.hitstop = await page.evaluate(() => {
  const g = window.__rr.engine;
  g.start({ externalLoop: true }); g.warmupTimer = 0; g.paceClears = 8; g.bpm = 104; g.phase = 0.6; g.roundJudged = true;
  const p0 = g.phase; g.hitstopTimer = 0.06;
  let t = 0; for (let i = 0; i < 40; i++) { g.roundJudged = true; g.update(0.016); t += 0.016; }
  let adv = g.phase - p0; if (adv < 0) adv += 1;
  const expected = (t * 104 / 60) % 1;
  g.running = false;
  return { advMs: Math.round(adv / (104 / 60) * 1000), expectedMs: Math.round(expected / (104 / 60) * 1000) };
});

// 6) speedupGrace expires after round 5
out.grace = await page.evaluate(() => {
  const g = window.__rr.engine;
  g.start({ externalLoop: true }); g.warmupTimer = 0; g.paceClears = 3; g.bpm = 88; g.phase = 0.45; g.roundJudged = true;
  g.handleSuccess('PERFECT');       // -> paceClears 4, grace granted
  const granted = g.speedupGrace;
  for (let i = 0; i < 200; i++) { g.roundJudged = true; g.isAirborne = false; g.update(0.016); }  // > 2 wraps
  const r = { granted, after: g.speedupGrace };
  g.running = false;
  return r;
});

// 7) poster close must not re-fire restart via pointer-up fallback
out.poster = await page.evaluate(() => {
  const r = window.__rr; r.engine.running = false;
  r.UI.lastRun = { score: 12, bpm: 104, maxCombo: 5, missed: 0, heroId: 'girl', skinKey: 'classic' };
  r.UI.scene = 'gameover'; r.UI.box = null; r.UI.boxPending = null;
  return true;
});
await page.waitForTimeout(400);   // let gameover draw restart hitbox
const hb = await page.evaluate(() => ({ ...window.__rr.UI.hit.restart, H: document.getElementById('gameCanvas').height }));
await page.evaluate(() => { const U = window.__rr.UI; U.scene = 'poster'; U.posterAt = performance.now() - 1000; U.hit.posterBack = { x: 0, y: 0, w: 750, h: 2000 }; });
const box = await page.locator('#gameCanvas').boundingBox();
const px = box.x + (hb.x + hb.w / 2) * box.width / 750, py = box.y + (hb.y + hb.h / 2) * box.height / hb.H;
await page.mouse.move(px, py); await page.mouse.down(); await page.waitForTimeout(120); await page.mouse.up();
await page.waitForTimeout(200);
out.poster = await page.evaluate(() => ({ scene: window.__rr.UI.scene, running: window.__rr.engine.running }));

out.errors = errs;
console.log(JSON.stringify(out, null, 1));
const ok = !out.lazy.before.boy_double && !out.lazy.before.panda_double && out.lazy.before.girl_double && out.lazy.before.boy_jump && out.lazy.after.boy_double && out.lazy.after.boy_trip
  && out.feedSafe.modes.length === 1 && out.feedSafe.modes[0] === 'normal' && !out.feedSafe.isFever && out.feedSafe.detailModes.length > 1
  && Math.abs(out.feint.tapErrorMs - 115) <= 2 && !out.feint.tags.includes('PERFECT')
  && Math.abs(out.pll.errMs) <= 30 && out.pll.relocks >= 1
  && Math.abs(out.hitstop.advMs - out.hitstop.expectedMs) <= 20
  && out.grace.granted === 1 && out.grace.after === 0
  && out.poster.scene === 'gameover' && !out.poster.running
  && errs.length === 0;
console.log(ok ? 'VERIFY PASS' : 'VERIFY FAIL');
await browser.close();
process.exit(ok ? 0 : 1);
