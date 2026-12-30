#!/usr/bin/env node
/**
 * 《节奏跳绳王：50跳大试炼》X (Twitter) 12秒带声高能实机竖屏短视频录制脚本
 * =====================================================================
 * 使用本机 chrome-headless-shell CDP 确定性逐帧驱动 (24 fps × 12s = 288 帧)，
 * 叠加真实同速分层 Fever 音频（bgm_stage2_120 -> BONK -> bgm_fever_120 + 卡拍拍手），
 * 输出适合 X 原生短视频算法推荐的高清 H.264 MP4 (< 4 MB)。
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJ = path.resolve(__dirname, '..');
const FRAMES_DIR = '/tmp/x_promo_frames';
const OUT_MP4 = '/Users/yanwenqing/.gemini/antigravity/brain/e82d729f-4c63-4ca6-8ebb-d37a7c5d2438/scratch/x_promo_12s.mp4';

const FFMPEG = fs.existsSync(path.join(process.env.HOME, '.local/bin/ffmpeg'))
  ? path.join(process.env.HOME, '.local/bin/ffmpeg')
  : 'ffmpeg';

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
    this.closed = false;
    this.pending = new Map();
    this.rx.on('error', () => {});
    this.tx.on('error', () => {});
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
    if (this.closed) return Promise.resolve({});
    const id = this.seq++;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      try { this.tx.write(JSON.stringify(payload) + '\0'); } catch (_) { resolve({}); }
    });
  }
  close() {
    this.closed = true;
    try { this.tx.end(); } catch (_) {}
    try { this.proc.kill('SIGKILL'); } catch (_) {}
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  fs.rmSync(FRAMES_DIR, { recursive: true, force: true });
  fs.mkdirSync(FRAMES_DIR, { recursive: true });
  fs.mkdirSync(path.dirname(OUT_MP4), { recursive: true });

  const proc = spawn(CHROME_BIN, [
    '--headless',
    '--no-sandbox',
    '--disable-gpu',
    '--mute-audio',
    '--remote-debugging-pipe',
    'about:blank',
  ], { stdio: ['ignore', 'pipe', 'pipe', 'pipe', 'pipe'] });

  const cdp = new CdpPipe(proc, (ev) => {
    const sid = ev.sessionId;
    if (ev.method === 'Fetch.requestPaused') {
      const { requestId, request } = ev.params;
      const u = new URL(request.url);
      if (u.hostname === 'rr.local') {
        const rel = decodeURIComponent(u.pathname === '/' ? '/index.html' : u.pathname);
        const fp = path.join(PROJ, rel);
        if (fp.startsWith(PROJ) && fs.existsSync(fp) && !fs.statSync(fp).isDirectory()) {
          const ext = path.extname(fp).toLowerCase();
          cdp.send('Fetch.fulfillRequest', {
            requestId,
            responseCode: 200,
            responseHeaders: [
              { name: 'Content-Type', value: MIME[ext] || 'application/octet-stream' },
              { name: 'Cache-Control', value: 'no-store' },
            ],
            body: fs.readFileSync(fp).toString('base64'),
          }, sid).catch(() => {});
          return;
        }
        cdp.send('Fetch.fulfillRequest', { requestId, responseCode: 404, responseHeaders: [], body: '' }, sid).catch(() => {});
        return;
      }
      cdp.send('Fetch.continueRequest', { requestId }, sid).catch(() => {});
    }
  });

  try {
    const { targetInfos } = await cdp.send('Target.getTargets');
    const pageTarget = targetInfos.find((t) => t.type === 'page');
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId: pageTarget.targetId, flatten: true });

    await cdp.send('Page.enable', {}, sessionId);
    await cdp.send('Runtime.enable', {}, sessionId);
    await cdp.send('Fetch.enable', { patterns: [{ urlPattern: 'http://rr.local/*' }] }, sessionId);
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1.5, mobile: true }, sessionId);
    await cdp.send('Page.navigate', { url: 'http://rr.local/index.html?lang=ja&debug=1' }, sessionId);
    await sleep(1100);

    const evalJs = async (expr) => {
      const r = await cdp.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }, sessionId);
      if (r.exceptionDetails) throw new Error('Eval error: ' + JSON.stringify(r.exceptionDetails));
      return r.result.value;
    };

    // 初始化实机演示状态：120 BPM 山东大葱、已进局内、第 16 跳（连击拉满，准备交叉跳 -> BONK -> 大葱 Fever 暴走！）
    await evalJs(`(() => {
      const { engine, session, store } = window.__rr;
      store.archive.unlockedSkins = ['classic', 'scallion', 'ramen', 'cable'];
      session.skinIdx = 1;
      engine.setHero('girl', true);
      engine.setSkin('scallion');
      // 真实点击「开始」进入 playing 视图
      const playHit = window.__rr.detailDebug.hit.play;
      const r = document.getElementById('gameCanvas').getBoundingClientRect();
      const cx = r.left + ((playHit.x + playHit.w * 0.5) / 750) * r.width;
      const cy = r.top + ((playHit.y + playHit.h * 0.5) / session.H) * r.height;
      document.getElementById('gameCanvas').dispatchEvent(new PointerEvent('pointerdown', { clientX: cx, clientY: cy, bubbles: true }));
      engine.warmupTimer = 0;
      engine.recoveryGraceRopes = 0;
      engine.stageKey = 'stage2';
      engine.bpm = 120;
      engine.paceClears = 16;
      engine.score = 22;
      engine.combo = 14;
      engine.maxCombo = 14;
      engine.feverEnergy = 16;
      engine.hearts = 3;
      engine.ropeMode = 'crisscross';
      engine.phase = 0.05;
      engine.prevPhase = 0.05;
      engine.ropePhase = 0.05;
      engine.isAirborne = false;
      engine.heroYOffset = 0;
      engine.lastTs = 1000;
      // 接管 rAF，改为确定性逐帧步进渲染！
      window.__origRaf = window.requestAnimationFrame;
      window.requestAnimationFrame = () => 0;
      window.__promoSimMs = 1000;
      window.__promoCanvas = document.getElementById('gameCanvas');
      return true;
    })()`);

    const FPS = 24;
    const TOTAL_FRAMES = 288; // 12.0 seconds
    const dtMs = 1000 / FPS;

    const noteTapBeats = new Set([0.5, 1.0, 1.5, 2.0, 2.5, 3.0, 5.0, 5.5]);
    let bonkDone = false;
    let feverDone = false;
    let lastTurboT = 0;

    for (let f = 0; f < TOTAL_FRAMES; f++) {
      const tSec = f / FPS;
      const doTap = [...noteTapBeats].some((bt) => Math.abs(tSec - bt) < 0.022);
      const doBonk = !bonkDone && tSec >= 3.5;
      const doFever = !feverDone && tSec >= 6.0;
      const doTurbo = tSec >= 6.4 && (tSec - lastTurboT) >= 0.48;
      if (doBonk) bonkDone = true;
      if (doFever) feverDone = true;
      if (doTurbo) lastTurboT = tSec;

      const dataUrl = await evalJs(`(() => {
        const { engine, session } = window.__rr;
        const simMs = 1000 + ${f} * ${dtMs.toFixed(4)};
        engine.lastTs = simMs - ${dtMs.toFixed(4)};
        // 停用 BGM PLL 真实时钟干扰，以 120 BPM 精确锁定
        engine._readBgmTime = () => null;
        if (${doTap}) {
          engine.isFever = false;
          engine.isAirborne = false;
          engine.roundJudged = false;
          engine.phase = 0.46;
          engine.onTap(375, 700);
        }
        if (${doBonk}) {
          engine.isFever = false;
          engine.isAirborne = false;
          engine.roundJudged = false;
          engine.recoveryGraceRopes = 0;
          engine.handleMiss();
        }
        if (${doFever}) {
          engine.enterFever();
          engine.feverLeftSec = 6.5;
          engine.feverBlend = 0.65;
        }
        if (${doTurbo}) {
          engine._feverTapAt = 0;
          engine.onTap(375, 700);
        }
        // 保证 Fever 阶段持续高燃且 0->1 平滑切入
        engine.step(simMs);
        session.ctx.clearRect(0, 0, session.W, session.H);
        engine.render(simMs);
        session.drawRunHud(simMs, false);
        return window.__promoCanvas.toDataURL('image/jpeg', 0.90);
      })()`);

      const b64 = dataUrl.split(',')[1];
      fs.writeFileSync(path.join(FRAMES_DIR, `f_${String(f).padStart(4, '0')}.jpg`), Buffer.from(b64, 'base64'));
      if (f % 72 === 0) console.log(`[REC] frame ${f}/${TOTAL_FRAMES} (${tSec.toFixed(1)}s)`);
    }

    // 合成真实音频轨道：0~6s bgm_stage2_120 + 3.5s sfx_bonk_ouch + 6.0s sfx_fever_start + 6~12s bgm_fever_120 + 6.5..11.5s 间隔 0.5s sfx_fever_clap
    const aDir = path.join(PROJ, 'assets', 'audio');
    const bgmS2 = path.join(aDir, 'bgm_stage2_120.mp3');
    const bgmF2 = path.join(aDir, 'bgm_fever_120.mp3');
    const sfxBonk = path.join(aDir, 'sfx_bonk_ouch.mp3');
    const sfxFStart = path.join(aDir, 'sfx_fever_start.mp3');
    const sfxClap = path.join(aDir, 'sfx_fever_clap.mp3');
    const sfxNote = path.join(aDir, 'sfx_note_5.mp3');

    const clapInputs = [];
    const clapFilters = [];
    let inputIdx = 5;
    const clapTimesMs = [];
    for (let ms = 6500; ms <= 11500; ms += 500) clapTimesMs.push(ms);
    const noteTimesMs = [500, 1000, 1500, 2000, 2500, 3000, 5000, 5500];

    const inputs = [
      '-framerate', String(FPS), '-i', path.join(FRAMES_DIR, 'f_%04d.jpg'),
      '-i', bgmS2,
      '-i', bgmF2,
      '-i', sfxBonk,
      '-i', sfxFStart,
      '-i', sfxClap,
      '-i', sfxNote,
    ];
    // 1=bgmS2, 2=bgmF2, 3=bonk, 4=feverStart, 5=clap, 6=note
    const fc = [
      `[1:a]atrim=0:6.15,asetpts=PTS-STARTPTS,afade=t=out:st=5.90:d=0.25,volume=0.72[a_s2]`,
      `[2:a]atrim=0:6.00,asetpts=PTS-STARTPTS,afade=t=in:st=0:d=0.20,afade=t=out:st=5.55:d=0.45,adelay=6000|6000,volume=0.78[a_f2]`,
      `[3:a]adelay=3500|3500,volume=0.68[a_bonk]`,
      `[4:a]adelay=6000|6000,volume=0.62[a_fs]`,
      `[5:a]asplit=${clapTimesMs.length}${clapTimesMs.map((_, i) => `[cl${i}]`).join('')}`,
      ...clapTimesMs.map((ms, i) => `[cl${i}]adelay=${ms}|${ms},volume=0.38[cld${i}]`),
      `[6:a]asplit=${noteTimesMs.length}${noteTimesMs.map((_, i) => `[nt${i}]`).join('')}`,
      ...noteTimesMs.map((ms, i) => `[nt${i}]adelay=${ms}|${ms},volume=0.30[ntd${i}]`),
      `[a_s2][a_f2][a_bonk][a_fs]${clapTimesMs.map((_, i) => `[cld${i}]`).join('')}${noteTimesMs.map((_, i) => `[ntd${i}]`).join('')}amix=inputs=${4 + clapTimesMs.length + noteTimesMs.length}:duration=longest:normalize=0,atrim=0:12.0,alimiter=limit=0.92[aout]`,
    ].join(';');

    execFileSync(FFMPEG, [
      '-nostdin', '-y', '-loglevel', 'error',
      ...inputs,
      '-filter_complex', fc,
      '-map', '0:v', '-map', '[aout]',
      '-vf', 'scale=540:1080:force_original_aspect_ratio=decrease,pad=540:1080:(ow-iw)/2:(oh-ih)/2:color=#0e1120',
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '22', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '128k', '-ar', '44100', '-ac', '2',
      '-movflags', '+faststart', '-t', '12.0',
      OUT_MP4,
    ], { stdin: 'ignore' });

    const sz = fs.statSync(OUT_MP4).size;
    console.log(`[DONE] ${OUT_MP4} (${(sz / 1048576).toFixed(2)} MiB)`);
  } finally {
    cdp.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
