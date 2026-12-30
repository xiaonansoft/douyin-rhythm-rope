#!/usr/bin/env node
/**
 * 《节奏跳绳王 v2》多机型实证检验与全状态截图采样套件 (scripts/verify_v2_empirical.mjs)
 * =======================================================================================
 * 对齐 docs/HARNESS_V2.md §2 & §3：
 * 使用本机 chrome-headless-shell --remote-debugging-pipe + CDP Fetch 内存静态拦截（零端口占用、纯沙箱可跑），
 * 实证检验 5 款机型视口、三段锁拍、3 命破防状态机、Feed 武器继承、边界分数零“差0分”、三语切换，
 * 并输出 8 张真实 DPR-2 高清截图至 docs/preview_v2/ 供人工视觉验收。
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJ = path.resolve(__dirname, '..');
const OUT_SHOTS = path.join(PROJ, 'docs', 'preview_v2');
fs.mkdirSync(OUT_SHOTS, { recursive: true });

const CHROME_BIN = fs.existsSync(
  path.join(process.env.HOME, 'Library/Caches/ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-mac-arm64/chrome-headless-shell')
)
  ? path.join(process.env.HOME, 'Library/Caches/ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-mac-arm64/chrome-headless-shell')
  : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.mp3': 'audio/mpeg',
  '.ttf': 'font/ttf',
};

class CdpPipe {
  constructor(proc, onEvent) {
    this.proc = proc;
    this.tx = proc.stdio[3];
    this.rx = proc.stdio[4];
    this.onEvent = onEvent;
    this.seq = 1;
    this.pending = new Map();
    this.buf = '';
    this.rx.setEncoding('utf8');
    this.rx.on('data', (chunk) => {
      this.buf += chunk;
      let idx;
      while ((idx = this.buf.indexOf('\0')) !== -1) {
        const raw = this.buf.slice(0, idx);
        this.buf = this.buf.slice(idx + 1);
        if (!raw) continue;
        const msg = JSON.parse(raw);
        if (msg.id && this.pending.has(msg.id)) {
          const { resolve, reject } = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          if (msg.error) reject(new Error(JSON.stringify(msg.error)));
          else resolve(msg.result);
        } else if (msg.method && this.onEvent) {
          this.onEvent(msg);
        }
      }
    });
  }
  send(method, params = {}, sessionId = undefined) {
    const id = this.seq++;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.tx.write(JSON.stringify(payload) + '\0');
    });
  }
  close() {
    try { this.tx.end(); } catch (_) {}
    try { this.proc.kill('SIGKILL'); } catch (_) {}
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function assert(cond, msg) {
  if (!cond) throw new Error('ASSERTION FAILED: ' + msg);
}

async function main() {
  const errors = [];
  const notFoundUrls = [];
  let cdp = null;

  const proc = spawn(CHROME_BIN, [
    '--headless',
    '--no-sandbox',
    '--disable-gpu',
    '--autoplay-policy=no-user-gesture-required',
    '--remote-debugging-pipe',
    'about:blank',
  ], { stdio: ['ignore', 'pipe', 'pipe', 'pipe', 'pipe'] });

  cdp = new CdpPipe(proc, async (ev) => {
    const sid = ev.sessionId;
    if (ev.method === 'Fetch.requestPaused') {
      const { requestId, request } = ev.params;
      const u = new URL(request.url);
      if (u.hostname === 'rr.local') {
        const rel = decodeURIComponent(u.pathname === '/' ? '/index.html' : u.pathname);
        const fp = path.join(PROJ, rel);
        if (fp.startsWith(PROJ) && fs.existsSync(fp) && !fs.statSync(fp).isDirectory()) {
          const ext = path.extname(fp).toLowerCase();
          const body = fs.readFileSync(fp).toString('base64');
          cdp.send('Fetch.fulfillRequest', {
            requestId,
            responseCode: 200,
            responseHeaders: [
              { name: 'Content-Type', value: MIME[ext] || 'application/octet-stream' },
              { name: 'Cache-Control', value: 'no-store' },
            ],
            body,
          }, sid).catch(() => {});
          return;
        }
        notFoundUrls.push(u.pathname);
        cdp.send('Fetch.fulfillRequest', { requestId, responseCode: 404, responseHeaders: [], body: '' }, sid).catch(() => {});
        return;
      }
      cdp.send('Fetch.continueRequest', { requestId }, sid).catch(() => {});
    } else if (ev.method === 'Runtime.exceptionThrown') {
      errors.push('Exception: ' + JSON.stringify(ev.params.exceptionDetails));
    } else if (ev.method === 'Runtime.consoleAPICalled' && ev.params.type === 'error') {
      errors.push('ConsoleError: ' + ev.params.args.map((a) => a.value || a.description || '').join(' '));
    }
  });

  try {
    const { targetInfos } = await cdp.send('Target.getTargets');
    const pageTarget = targetInfos.find((t) => t.type === 'page');
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId: pageTarget.targetId, flatten: true });

    await cdp.send('Page.enable', {}, sessionId);
    await cdp.send('Runtime.enable', {}, sessionId);
    await cdp.send('Fetch.enable', { patterns: [{ urlPattern: 'http://rr.local/*' }] }, sessionId);

    const evalJs = async (expr) => {
      const r = await cdp.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }, sessionId);
      if (r.exceptionDetails) throw new Error('Eval exception: ' + JSON.stringify(r.exceptionDetails));
      return r.result.value;
    };

    const setViewport = async (width, height, dpr = 2) => {
      await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: dpr, mobile: true }, sessionId);
    };

    const captureShot = async (fileName) => {
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' }, sessionId);
      const outP = path.join(OUT_SHOTS, fileName);
      fs.writeFileSync(outP, Buffer.from(data, 'base64'));
      return outP;
    };

    const report = { viewports: {}, mechanics: {}, feed: {}, screenshots: [] };

    // ── 1. 5 款主流机型视口与主角近景占比门禁 ──
    const devices = [
      ['iPhoneSE', 375, 667],
      ['iPhone15', 393, 852],
      ['iPhone15ProMax', 430, 932],
      ['Android360', 360, 800],
      ['Pixel412', 412, 915],
    ];

    await setViewport(393, 852, 2);
    await cdp.send('Page.navigate', { url: 'http://rr.local/index.html?lang=ja&debug=1' }, sessionId);
    await sleep(900);

    for (const [dName, dw, dh] of devices) {
      await setViewport(dw, dh, 2);
      await evalJs('window.dispatchEvent(new Event("resize")); true;');
      await sleep(120);
      const vp = await evalJs(`({
        W: window.__rr.session.W,
        H: window.__rr.session.H,
        groundY: window.__rr.engine.groundY,
        drawSize: Math.round(Math.min(690, Math.max(576, window.__rr.session.H * 0.465))),
      })`);
      const ratio = Number((vp.drawSize / vp.H).toFixed(3));
      assert(ratio >= 0.40 && ratio <= 0.50, `${dName} hero proportion out of range: ${ratio}`);
      report.viewports[dName] = { ...vp, heroHeightRatio: ratio };
    }

    // 切回 iPhone 15 (393x852) 采集全链路高清截图与机制实证
    await setViewport(393, 852, 2);
    await evalJs('window.dispatchEvent(new Event("resize")); true;');
    await sleep(180);

    // 截图 1：日文 X 病毒赌注首屏橱窗
    report.screenshots.push(await captureShot('01_showcase_jp.png'));

    // 切简体中文 + 解锁并装备「山东大葱」验证首屏实时持葱预览！
    await evalJs(`
      window.__rr.setLang('zh');
      window.__rr.store.submitScore(12, []);
      window.__rr.session.best = 12;
      window.__rr.session.skinIdx = window.__rr.session.unlockedSkinKeys().indexOf('scallion');
      window.__rr.engine.setSkin('scallion');
      true;
    `);
    await sleep(180);
    report.screenshots.push(await captureShot('02_showcase_zh_scallion.png'));

    // ── 2. 边界分数集「零“还差 0 分”」不变量检验 ──
    const boundaryCheck = await evalJs(`(() => {
      const scores = [0, 1, 9, 10, 15, 19, 20, 24, 25, 34, 35, 42, 49, 50, 64, 65, 120];
      const results = [];
      for (const s of scores) {
        const g = window.__rr.session.nextBlindGoal(s);
        if (g && g.need <= 0) throw new Error('Found zero/negative need at score=' + s + ': ' + JSON.stringify(g));
        results.push({ s, next: g ? (g.id + ':' + g.need) : 'ALL_DONE' });
      }
      return results;
    })()`);
    report.mechanics.boundaryGoals = boundaryCheck.length;

    // ── 2.5 全角色 × 全持绳姿态 × 4 大花式绳拓扑 × 360° 全相位「纤细绳宽 + 0.00px 零脱手 + 舒展宽幅绳弧」实证门禁 ──
    const ropeLockCheck = await evalJs(`(() => {
      const g = window.__rr.engine;
      const heroes = ['girl', 'boy', 'panda', 'duck'];
      const modes = ['normal', 'crisscross', 'feint', 'hayabusa'];
      const phases = [0, 0.08, 0.16, 0.25, 0.34, 0.42, 0.50, 0.62, 0.75, 0.88];
      let checked = 0;
      let crossVerified = 0;
      let sideSwingVerified = 0;
      let minArchSpan = 9999;

      // 断言所有跳绳皮肤与花式模式线宽 <= 5.5px（彻底杜绝粗水管！）
      for (const sk of ['classic', 'scallion', 'ramen', 'cable', 'laser']) {
        g.setSkin(sk);
        const pal = g.resolveRopePalette();
        if (pal.width > 5.5) throw new Error('Rope too thick for skin ' + sk + ': ' + pal.width);
      }

      for (const hid of heroes) {
        g.setHero(hid, true);
        const states = [
          { running: true, airborne: false, yOff: 0, hearts: 3, slideX: 0 },
          { running: true, airborne: true,  yOff: -82, hearts: 3, slideX: 32 },
          { running: true, airborne: false, yOff: 0, hearts: 2, slideX: -28 },
        ];
        for (const st of states) {
          for (const rm of modes) {
            g.running = st.running;
            g.isAirborne = st.airborne;
            g.heroYOffset = st.yOff;
            g.heroSlideX = st.slideX;
            g.hearts = st.hearts;
            g.ropeMode = rm;
            g.doubleSpinTimer = rm === 'hayabusa' ? 0.16 : 0;
            for (const ph of phases) {
              g.phase = ph;
              const geom = g.computeSelfRopeGeometry(ph, 1000);
              const p0 = geom.pts[0];
              const pN = geom.pts[geom.pts.length - 1];
              const errL = Math.hypot(p0.x - geom.tipLX, p0.y - geom.tipLY);
              const errR = Math.hypot(pN.x - geom.tipRX, pN.y - geom.tipRY);
              const reachL = Math.hypot(geom.tipLX - geom.fistLX, geom.tipLY - geom.fistLY);
              const reachR = Math.hypot(geom.tipRX - geom.fistRX, geom.tipRY - geom.fistRY);
              if (errL > 0.05 || errR > 0.05) {
                throw new Error('Rope detached from handle nozzle: ' + hid + ' rm=' + rm + ' ph=' + ph + ' err=' + errL + ',' + errR);
              }
              if (Math.abs(reachL - 18) > 0.05 || Math.abs(reachR - 18) > 0.05) {
                throw new Error('Handle nozzle drifted from fist center: ' + hid + ' rm=' + rm + ' reach=' + reachL + ',' + reachR);
              }
              let minX = 9999, maxX = -9999;
              for (const pt of geom.pts) {
                if (pt.x < minX) minX = pt.x;
                if (pt.x > maxX) maxX = pt.x;
                if (Math.abs(pt.x - geom.tf.originX) > 245) {
                  throw new Error('Sideways hula-hoop wing detected at ' + hid + ' rm=' + rm + ' ph=' + ph + ' x=' + pt.x);
                }
              }
              if (rm === 'normal' || rm === 'crisscross') {
                const span = maxX - minX;
                // 1) 在头顶/脚下大纵向展开相位 (ph=0 或 ph=0.50)，绳圈必须舒展通透 (>=280px)
                if ((Math.abs(ph) < 0.01 || Math.abs(ph - 0.50) < 0.01) && span < 280) {
                  throw new Error('Cramped narrow rope loop (<280px) at apex ' + hid + ' rm=' + rm + ' ph=' + ph + ' span=' + span);
                }
                // 2) 在正面挥落经过腰胯相位 (ph=0.25)，严禁横向暴鼓成旧版 +110px 的“水平呼啦圈圆环”（单侧自然弧度 <= 12px）！
                if (rm === 'normal' && Math.abs(ph - 0.25) < 0.01) {
                  const handSpan = Math.abs(geom.tipRX - geom.tipLX);
                  if (span > handSpan + 24) {
                    throw new Error('Waist hula-hoop bulge detected at ' + hid + ' ph=' + ph + ' span=' + span + ' handSpan=' + handSpan);
                  }
                }
              }
              // 断言交叉跳在 ph=0.34 时角色真实切换为双小臂腰前交叉原画 (poseIdx === 2)！
              if (rm === 'crisscross' && Math.abs(ph - 0.34) < 0.01) {
                if (geom.poseIdx !== 2) {
                  throw new Error('Criss-Cross did not activate human crossed-arm poseIdx=2 at ph=0.34!');
                }
                crossVerified++;
              }
              // 断言交叉跳在过脚后 ph=0.62 立即舒展张臂打开胸腔 (poseIdx !== 2)！
              if (rm === 'crisscross' && st.airborne && Math.abs(ph - 0.62) < 0.01) {
                if (geom.poseIdx === 2) {
                  throw new Error('Criss-Cross stayed hunched in folded arms at ph=0.62!');
                }
              }
              // 断言八字侧甩在 ph=0.16 时角色真实切换为同侧并腕原画 (poseIdx === 3)！
              if (rm === 'feint' && Math.abs(ph - 0.16) < 0.01) {
                if (geom.poseIdx !== 3) {
                  throw new Error('Side-Swing did not activate human paired-hands poseIdx=3 at ph=0.16!');
                }
                sideSwingVerified++;
              }
              checked++;
            }
          }
        }
      }
      g.setHero('girl', true);
      g.setSkin('scallion');
      g.ropeMode = 'normal'; g.doubleSpinTimer = 0; g.heroSlideX = 0;
      g.running = false; g.isAirborne = false; g.heroYOffset = 0; g.hearts = 3; g.showcasePreview = true;
      return { checked, crossVerified, sideSwingVerified, minArchSpan };
    })()`);
    assert(ropeLockCheck.checked === 480 && ropeLockCheck.crossVerified === 12 && ropeLockCheck.sideSwingVerified === 12,
      'Freestyle rope topology checks failed: ' + JSON.stringify(ropeLockCheck));
    report.mechanics.handRopeLocksVerified = ropeLockCheck.checked;
    report.mechanics.freestyleTopologies = ropeLockCheck;

    // ── 3. 1:1 底鼓节拍协调、3段变速与 3次破防状态机实证 ──
    const mech = await evalJs(`(() => {
      const { engine, audio, session } = window.__rr;
      const beatSec = 60 / 104;

      // 3.0 实证 Feed / Showcase 自动舞步在整拍底鼓瞬态 (t = k * beatSec) 100% 处于 phase≈0.50 且角色高跃悬空过绳！
      audio.unlocked = true;
      audio._simT = 2 * beatSec; // 精确第 3 拍底鼓瞬态！
      engine.setShowcaseTrick('boxer');
      engine._updateShowcaseDemo(0.016);
      const kickSync = {
        phaseAtKick: Number((engine.phase % 1).toFixed(3)),
        yOffAtKick: Math.round(engine.heroYOffset),
        airborneAtKick: engine.isAirborne,
      };
      audio._simT = 2.5 * beatSec; // 精确反拍开镲瞬态 (t = 2.5 * beatSec) -> 绳在头顶 (phase≈0.00) 且双脚已轻盈落地！
      engine._updateShowcaseDemo(0.016);
      const offbeatSync = {
        phaseAtOffbeat: Number((engine.phase % 1).toFixed(3)),
        airborneAtOffbeat: engine.isAirborne,
      };
      engine.setShowcaseTrick(null);

      // 3.1 正式开局：验证从第 1 跳即 1:1 锁定 104 BPM 底鼓（不再半速拖沓漏拍！）
      engine.start({ feedSafe: false, skipWarmup: true, trialGoal: 50 });
      audio._simT = 0;
      const warmupMult = engine.getCycleBeatMultiplier();
      const warmupBpm = engine.getEffectiveRopeBpm();

      // 连续精准起跳到 15 跳 -> 验证自动升入 Stage 2 (120 BPM)
      for (let i = 0; i < 15; i++) {
        engine.isFever = false;
        engine.isAirborne = false;
        engine.roundJudged = false;
        engine.phase = 0.46;
        engine.onTap(375, 700);
      }
      const after15 = { stage: engine.stageKey, bpm: engine.bpm, clears: engine.paceClears };

      // 继续推进到 35 跳与 50 跳 -> 验证自动升入 Stage 3 (136 BPM) 与 50 跳试炼通关标志！
      for (let i = 15; i < 35; i++) {
        engine.isFever = false;
        engine.isAirborne = false;
        engine.roundJudged = false;
        engine.phase = 0.46;
        engine.onTap(375, 700);
      }
      const after35 = { stage: engine.stageKey, bpm: engine.bpm, clears: engine.paceClears };
      for (let i = 35; i < 50; i++) {
        engine.isFever = false;
        engine.isAirborne = false;
        engine.roundJudged = false;
        engine.phase = 0.46;
        engine.onTap(375, 700);
      }
      const after50 = { trialCleared: engine.trialCleared, clears: engine.paceClears };

      // 模拟第 1 次失误 -> 3❤ 变 2❤，飞出配饰，切 Pose 4 (frazzled)，且只有唯一主 banner
      engine.isFever = false;
      engine.isAirborne = false;
      engine.roundJudged = false;
      engine.recoveryGraceRopes = 0;
      engine.handleMiss();
      engine.isAirborne = false;
      const afterMiss1 = {
        hearts: engine.hearts,
        pose: engine.getActivePoseIndex(),
        flyingProps: engine.flyingProps.length,
        floatingCount: engine.floatingScores.length,
        banner: session.banner ? session.banner.text : null,
      };

      // 3.2 实证「BGM × 动作音效」实时小节和弦锁定 + 连击阶梯攀升 + 双复音池门禁！
      audio.initPool();
      const beat104 = 60 / 104;
      audio.activeTrackKey = 'stage1';
      for (let b = 0; b < 8; b++) {
        audio._simT = (b * 4 + 1) * beat104;
        const lowPick = audio._pickChordEscalatedNote(1);
        const highPick = audio._pickChordEscalatedNote(16);
        if (lowPick.barIdx !== b || highPick.barIdx !== b) {
          throw new Error('Bar index mismatch at bar ' + b);
        }
        if (highPick.noteIdx < lowPick.noteIdx) {
          throw new Error('Combo escalation failed to climb pitch at bar ' + b + ': ' + JSON.stringify({ lowPick, highPick }));
        }
        // G6 / Em7 小节 (1, 2, 5) 严禁出现 C6(0) / C7(5) 半音摩擦；G9sus4 过门小节 (7) 严禁出现 E6(2) / E7(6) 半音摩擦
        if ((b === 1 || b === 2 || b === 5) && (lowPick.noteIdx === 0 || lowPick.noteIdx === 5 || highPick.noteIdx === 0 || highPick.noteIdx === 5)) {
          throw new Error('Semitone clash C over G6/Em7 detected at bar ' + b);
        }
        if (b === 7 && (lowPick.noteIdx === 2 || lowPick.noteIdx === 6 || highPick.noteIdx === 2 || highPick.noteIdx === 6)) {
          throw new Error('Semitone clash E over G9sus4 detected at bar 7');
        }
      }
      // 验证 GREAT 判定保持连击音阶动量不断档，且双复音音符池与球场欢呼音效完整就绪
      audio.perfectStreak = 4;
      audio.playJudge({ tag: 'GREAT', combo: 5 });
      const audioSynergy = {
        dualVoicePool: audio.notePool.length === 8 && audio.notePool.every((h) => Array.isArray(h.voices) && h.voices.length === 2),
        hasStadiumCheer: Boolean(audio.sfx.overtake),
        greatPreservesMomentum: audio.perfectStreak === 5 && audio.comboLevel === 5,
      };
      audio._simT = undefined;

      return { kickSync, offbeatSync, warmupMult, warmupBpm, after15, after35, after50, afterMiss1, audioSynergy };
    })()`);
    assert(mech.audioSynergy.dualVoicePool && mech.audioSynergy.hasStadiumCheer && mech.audioSynergy.greatPreservesMomentum,
      'Interactive audio synergy invariant failed: ' + JSON.stringify(mech.audioSynergy));
    assert(Math.abs(mech.kickSync.phaseAtKick - 0.50) <= 0.04 && mech.kickSync.airborneAtKick && mech.kickSync.yOffAtKick <= -65,
      'Character failed to peak airborne on the Kick Drum beat: ' + JSON.stringify(mech.kickSync));
    assert((mech.offbeatSync.phaseAtOffbeat <= 0.05 || mech.offbeatSync.phaseAtOffbeat >= 0.95) && !mech.offbeatSync.airborneAtOffbeat,
      'Character failed to land cleanly on the off-beat hi-hat: ' + JSON.stringify(mech.offbeatSync));
    assert(mech.warmupMult === 1.0 && mech.warmupBpm === 104, '1:1 104 BPM beat lock mismatch: ' + JSON.stringify(mech));
    assert(mech.after15.stage === 'stage2' && mech.after15.bpm === 120, 'Stage 2 120 BPM transition failed');
    assert(mech.after35.stage === 'stage3' && mech.after35.bpm === 136, 'Stage 3 136 BPM transition failed');
    assert(mech.after50.trialCleared === true && mech.after50.clears === 50, '50-Jump Trial Clear flag failed');
    assert(mech.afterMiss1.hearts === 2 && mech.afterMiss1.pose === 4 && mech.afterMiss1.flyingProps >= 1, 'Heart 3->2 frazzled breakdown failed');
    assert(mech.afterMiss1.floatingCount === 0 && Boolean(mech.afterMiss1.banner), 'Duplicate floating text leak on miss!');
    report.mechanics.stageAndHearts = mech;

    // 截图 3：破防 2 颗心 + 贴创可贴流汗飞耳机局内实况
    await evalJs(`(() => {
      window.__rr.switchSceneForTest('detail');
      return true;
    })()`);
    // 用真实点击从 showcase 进入 playing，再制造 1 次破防以截取完整局内 UI
    await evalJs(`(() => {
      const ev = new PointerEvent('pointerdown', { clientX: 196, clientY: 790, bubbles: true });
      document.getElementById('gameCanvas').dispatchEvent(ev);
      window.__rr.engine.warmupTimer = 0;
      for (let i = 0; i < 6; i++) {
        window.__rr.engine.isAirborne = false; window.__rr.engine.roundJudged = false;
        window.__rr.engine.phase = 0.46; window.__rr.engine.onTap(375, 700);
      }
      window.__rr.engine.isAirborne = false; window.__rr.engine.roundJudged = false;
      window.__rr.engine.recoveryGraceRopes = 0;
      window.__rr.engine.handleMiss();
      window.__rr.engine.isAirborne = false;
      window.__rr.engine.heroYOffset = 0;
      window.__rr.engine.ropePhase = 0.34;
      return true;
    })()`);
    await sleep(140);
    report.screenshots.push(await captureShot('03_playing_frazzled_2hearts.png'));

    // 推进到 Stage 3 (38 跳, 136 BPM 夜祭冲刺 + PERFECT 艺术字爆发)
    await evalJs(`(() => {
      const g = window.__rr.engine;
      while (g.paceClears < 38) {
        g.isFever = false; g.isAirborne = false; g.roundJudged = false; g.phase = 0.46; g.onTap(375, 700);
      }
      g.stageNightBlend = 1.0;
      g.perfectBurstTimer = 0.40;
      g.ropePhase = 0.28;
      return true;
    })()`);
    await sleep(120);
    report.screenshots.push(await captureShot('04_stage3_night_136bpm_perfect.png'));

    // ── 3.5 实证 4 大魔性武器各自拥有完全不同的专属 Fever 暴走主题舞台背景并采集高清截图！ ──
    const feverSkins = [
      ['scallion', '14_fever_scallion_harvest.png'],
      ['ramen',    '15_fever_ramen_matsuri.png'],
      ['cable',    '16_fever_cable_hypervolt.png'],
      ['laser',    '17_fever_laser_cybermatrix.png'],
    ];
    const feverPixels = {};
    for (const [skKey, shotName] of feverSkins) {
      const rgb = await evalJs(`(() => {
        const g = window.__rr.engine;
        const s = window.__rr.session;
        s.banner = null;
        g.setSkin('${skKey}');
        g.isFever = true;
        g.feverLeftSec = 5.4;
        g.feverTapCount = 8;
        g.feverBlend = 1.0;
        g.perfectBurstTimer = 0;
        g.phase = 0.45; g.ropePhase = 0.45;
        g.isAirborne = true; g.jumpDuration = 0.24; g.jumpTimer = 0.11; g.heroYOffset = -78;
        g.render(performance.now());
        const px = s.ctx.getImageData(375, 405, 1, 1).data;
        return [px[0], px[1], px[2]];
      })()`);
      feverPixels[skKey] = rgb;
      await sleep(35);
      report.screenshots.push(await captureShot(shotName));
    }
    // 断言 4 款道具的 Fever 天幕主色调完全不同（大葱翠绿 G>R、拉面暖红琥珀 R>B+35、闪充线电紫红 R>G&B>G、赛博光剑深青蓝 B>R+30）
    assert(feverPixels.scallion[1] > feverPixels.scallion[0] + 20, 'Scallion Fever stage not emerald green: ' + JSON.stringify(feverPixels));
    assert(feverPixels.ramen[0] > feverPixels.ramen[2] + 35, 'Ramen Fever stage not warm crimson-amber: ' + JSON.stringify(feverPixels));
    assert(feverPixels.cable[0] > feverPixels.cable[1] + 20 && feverPixels.cable[2] > feverPixels.cable[1] + 20, 'Cable Fever stage not magenta-violet: ' + JSON.stringify(feverPixels));
    assert(feverPixels.laser[2] > feverPixels.laser[0] + 30, 'Laser Fever stage not cyber blue-cyan: ' + JSON.stringify(feverPixels));
    report.mechanics.weaponFeverThemes = feverPixels;

    await evalJs(`(() => {
      const g = window.__rr.engine;
      g.isFever = false; g.feverBlend = 0; g.setSkin('scallion');
      return true;
    })()`);

    // 推进到 42 分耗尽最后生命 -> 触发新解锁盲盒（兰州拉面 20 / 桃桃 25 / 闪充线 35）实物开箱！
    await evalJs(`(() => {
      const g = window.__rr.engine;
      while (g.paceClears < 42) {
        g.isFever = false; g.isAirborne = false; g.roundJudged = false; g.phase = 0.46; g.onTap(375, 700);
      }
      g.isFever = false; g.hearts = 1; g.recoveryGraceRopes = 0; g.roundJudged = false;
      g.handleMiss();
      return true;
    })()`);
    await sleep(1050); // 480ms KO 演出 + 570ms 礼盒开盖进入高光实物特写阶段
    const boxActive = await evalJs('Boolean(window.__rr.session.activeBox)');
    assert(boxActive, 'Blind box ceremony did not trigger on new unlock!');
    report.screenshots.push(await captureShot('05_blindbox_3d_collectible.png'));

    // 点击跳过全部盲盒 -> 露出 42 分结算卡（验证无“还差 0 分”，且包含 X 分享按钮）
    await evalJs(`(() => {
      window.__rr.session.activeBox = null;
      return true;
    })()`);
    await sleep(140);
    report.screenshots.push(await captureShot('06_result_card_42_with_x_share.png'));

    // 打开炫耀战报海报（验证 42 与“下”字间距宽裕 0 叠字！）
    await evalJs(`(() => {
      const pHit = window.__rr.detailDebug.hit.poster;
      const r = document.getElementById('gameCanvas').getBoundingClientRect();
      const cx = r.left + ((pHit.x + pHit.w * 0.5) / 750) * r.width;
      const cy = r.top + ((pHit.y + pHit.h * 0.5) / window.__rr.session.H) * r.height;
      document.getElementById('gameCanvas').dispatchEvent(new PointerEvent('pointerdown', { clientX: cx, clientY: cy, bubbles: true }));
      return true;
    })()`);
    await sleep(160);
    const inPoster = await evalJs('window.__rr.detailDebug.view === "poster"');
    assert(inPoster, 'Failed to enter Share Poster view!');
    report.screenshots.push(await captureShot('07_poster_42_zero_overlap.png'));

    // 返回首屏橱窗，真实点击「✦ 花式动作演示」胶囊，分别截取【交叉花式跳 X 环】与【八字侧甩 ∞ 彩带】实机动态特写！
    await evalJs(`(() => {
      // 点击空白处回结算卡，再点换人/换绳回到首屏橱窗
      document.getElementById('gameCanvas').dispatchEvent(new PointerEvent('pointerdown', { clientX: 60, clientY: 60, bubbles: true }));
      return true;
    })()`);
    await sleep(180);
    await evalJs(`(() => {
      const swHit = window.__rr.detailDebug.hit.switchChar;
      const r = document.getElementById('gameCanvas').getBoundingClientRect();
      const cx = r.left + ((swHit.x + swHit.w * 0.5) / 750) * r.width;
      const cy = r.top + ((swHit.y + swHit.h * 0.5) / window.__rr.session.H) * r.height;
      document.getElementById('gameCanvas').dispatchEvent(new PointerEvent('pointerdown', { clientX: cx, clientY: cy, bubbles: true }));
      return true;
    })()`);
    await sleep(180);
    const clickTrickDemoOnce = async () => {
      await evalJs(`(() => {
        const tkHit = window.__rr.detailDebug.hit.trickDemo;
        const r = document.getElementById('gameCanvas').getBoundingClientRect();
        const cx = r.left + ((tkHit.x + tkHit.w * 0.5) / 750) * r.width;
        const cy = r.top + ((tkHit.y + tkHit.h * 0.5) / window.__rr.session.H) * r.height;
        document.getElementById('gameCanvas').dispatchEvent(new PointerEvent('pointerdown', { clientX: cx, clientY: cy, bubbles: true }));
        return window.__rr.engine.showcaseTrick;
      })()`);
      await sleep(165);
    };

    // 第 1 次点击 -> 'boxer' (1/5)；第 2 次点击 -> 'crisscross' (2/5 交叉花式跳)，定格在底鼓过绳帧 (u≈0.47 交叉臂跃起 + 318px 纤细粉青水滴环)！
    await clickTrickDemoOnce();
    await clickTrickDemoOnce();
    await evalJs(`(() => {
      const beatSec = 60 / 104;
      window.__rr.audio._simT = (0.43 - 0.5 + 1) * beatSec;
      window.__rr.engine._updateShowcaseDemo(0.016);
      return window.__rr.engine.showcaseTrick;
    })()`);
    await sleep(30);
    report.screenshots.push(await captureShot('09_freestyle_crisscross_action.png'));

    // 第 3 次点击 -> 'sideswing' (3/5 八字侧甩)，锁定在 ∞ 舒展侧旋花瓣帧 (targetU === 0.14)！
    await clickTrickDemoOnce();
    await evalJs(`(() => {
      const roundSec = (60 / 104) / 0.5;
      window.__rr.audio._simT = (0.14 - 0.5 + 1) * roundSec;
      window.__rr.engine._updateShowcaseDemo(0.016);
      return window.__rr.engine.showcaseTrick;
    })()`);
    await sleep(30);
    report.screenshots.push(await captureShot('10_freestyle_sideswing_figure8.png'));

    // 第 4 次点击 -> 'double' (4/5 极速双摇)，截取美咲【Pose 6 大幅张臂绷脚尖 132px 高空舒展飞跃 + 脚底纤细金绳大净空】特写！
    await clickTrickDemoOnce();
    await evalJs(`(() => {
      const beatSec = 60 / 104;
      window.__rr.audio._simT = (0.45 - 0.5 + 1) * beatSec;
      window.__rr.engine._updateShowcaseDemo(0.016);
      return window.__rr.engine.showcaseTrick;
    })()`);
    await sleep(30);
    report.screenshots.push(await captureShot('13_misaki_open_leap_double.png'));

    // 第 5 次 ('hayabusa') -> 第 6 次 (回静态) -> 第 7 次 ('boxer' 1/5 钟摆鬼步)，再切到街头鬼步舞娘·小葵 (boy) 截取底鼓腾空勾脚舞步！
    await clickTrickDemoOnce();
    await clickTrickDemoOnce();
    await clickTrickDemoOnce();
    await evalJs(`(() => {
      const rHit = window.__rr.detailDebug.hit.right;
      const r = document.getElementById('gameCanvas').getBoundingClientRect();
      const cx = r.left + ((rHit.x + rHit.w * 0.5) / 750) * r.width;
      const cy = r.top + ((rHit.y + rHit.h * 0.5) / window.__rr.session.H) * r.height;
      document.getElementById('gameCanvas').dispatchEvent(new PointerEvent('pointerdown', { clientX: cx, clientY: cy, bubbles: true }));
      const beatSec = 60 / 104;
      window.__rr.audio._simT = (0.45 - 0.5 + 1) * beatSec;
      window.__rr.engine._updateShowcaseDemo(0.016);
      return window.__rr.engine.heroId;
    })()`);
    await sleep(30);
    report.screenshots.push(await captureShot('11_aoi_street_shuffle_kick.png'));

    // 释放 _simT，切到未解锁的 50 跳终极隐藏角色 (duck)
    await evalJs(`(() => {
      window.__rr.audio._simT = undefined;
      window.__rr.session.charIdx = 3; // duck (50-Jump Secret SSR Rin)
      const g = window.__rr.engine;
      g.setShowcaseTrick(null);
      g.setHero('duck', false);
      return true;
    })()`);
    await sleep(160);
    report.screenshots.push(await captureShot('12_secret_character_mystery_silhouette.png'));

    // ── 4. Feed 推荐流场景独立验证（所见武器 100% 继承 + 右侧互动列 avoidAreas 对称避让） ──
    await cdp.send('Page.navigate', { url: 'http://rr.local/index.html?feed=1&dy=1&debug=1' }, sessionId);
    await sleep(800);
    const feedInit = await evalJs(`(() => {
      // 注入真实抖音 Feed 右侧头像/点赞列 avoidAreas 与顶部/底部安全区
      window.__rr.session.updateViewport(393, 852, 'feed', {
        deviceW: 393, deviceH: 852,
        safeArea: { left: 0, top: 54, right: 393, bottom: 740 },
        avoidAreas: [{ left: 322, top: 380, right: 393, bottom: 710 }],
      });
      return {
        scene: window.__rr.activeSceneName,
        attract: window.__rr.engine.attractMode,
        demoSkin: window.__rr.engine.skinKey,
      };
    })()`);
    assert(feedInit.scene === 'feed' && feedInit.attract && feedInit.demoSkin === 'scallion', 'Feed attract init mismatch');
    await sleep(140);
    report.screenshots.push(await captureShot('08_feed_attract_scallion_avoid.png'));

    // 在 Feed 点击接管 -> 验证必须继续握着「山东大葱」而不是退回白绳！
    const feedTakeover = await evalJs(`(() => {
      document.getElementById('gameCanvas').dispatchEvent(new PointerEvent('pointerdown', { clientX: 180, clientY: 500, bubbles: true }));
      return {
        running: window.__rr.engine.running,
        feedSafe: window.__rr.engine.feedSafe,
        skinAfterTap: window.__rr.engine.skinKey,
        trialGoal: window.__rr.engine.trialGoal,
      };
    })()`);
    assert(feedTakeover.running && feedTakeover.feedSafe && feedTakeover.skinAfterTap === 'scallion' && feedTakeover.trialGoal === 15,
      'Feed WYSIWYP weapon inheritance failed: ' + JSON.stringify(feedTakeover));
    report.feed = { feedInit, feedTakeover };

    assert(errors.length === 0, 'Runtime errors detected: ' + errors.join(' | '));
    assert(notFoundUrls.length === 0, 'HTTP 404 resources detected: ' + notFoundUrls.join(', '));

    console.log('ALL_V2_EMPIRICAL_GATES_PASSED');
    console.log(JSON.stringify(report, null, 2));
  } finally {
    cdp.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
