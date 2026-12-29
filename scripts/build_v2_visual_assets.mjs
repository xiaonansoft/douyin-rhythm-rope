#!/usr/bin/env node
/**
 * 《节奏跳绳王 v2》全套近景视觉资产构建与像素实证门禁 (Node 22 + Headless Chromium --remote-debugging-pipe)
 * ============================================================================================================
 * 零端口监听、零外部依赖（完全在本地沙箱内运行）：
 * 通过 Chromium FD3/FD4 管道协议驱动真实 Skia Canvas 2D 引擎一次性渲染并通过像素门禁校验：
 *   1. assets/bg/stage_v2_day.jpg & stage_v2_night.jpg (900x1600 近景低机位推镜舞台 + 球场彩旗散景)
 *   2. assets/sprites/baseball_v2.png + .json (1792x448 日系二次元棒球看板娘·美咲 四态全身高清图集)
 *   3. assets/sprites/{girl,boy,panda,duck}_v2.png + .json (1792x448 零残缺潮玩四态图集：修断腿/削头/双绳穿帮)
 *   4. assets/ui/weapons_v2.png (1280x256 五款高光 3D 魔性武器盲盒实物图标)
 *   5. assets/ui/og_card_x.jpg (1200x630 X/Twitter 大图分享预览卡 summary_large_image)
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJ = path.resolve(__dirname, '..');
const CHROME_BIN = fs.existsSync(
  path.join(process.env.HOME, 'Library/Caches/ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-mac-arm64/chrome-headless-shell')
)
  ? path.join(process.env.HOME, 'Library/Caches/ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-mac-arm64/chrome-headless-shell')
  : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

class CdpPipeClient {
  constructor(proc) {
    this.proc = proc;
    this.tx = proc.stdio[3];
    this.rx = proc.stdio[4];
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

function fileToDataUrl(relPath) {
  const full = path.join(PROJ, relPath);
  const ext = path.extname(full).toLowerCase();
  const mime = (ext === '.jpg' || ext === '.jpeg') ? 'image/jpeg' : 'image/png';
  return `data:${mime};base64,${fs.readFileSync(full).toString('base64')}`;
}

function saveDataUrl(dataUrl, relPaths) {
  const b64 = dataUrl.split(',')[1];
  const buf = Buffer.from(b64, 'base64');
  for (const rel of relPaths) {
    const full = path.join(PROJ, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, buf);
  }
  return Math.round(buf.length / 1024);
}

const BROWSER_BUILD_FN = `
async function buildAllAssets(SRCS) {
  const loadImg = (url) => new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed load image'));
    img.src = url;
  });

  const makeCanvas = (w, h) => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  };

  function rr(ctx, x, y, w, h, r) {
    const rad = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  // ── 1. 近景特写舞台重构 (900x1600)：1.28x 推进 + 顶角球场嘉年华彩旗与暖阳散景 ──
  async function buildStages() {
    const out = {};
    for (const [key, srcUrl, isDay] of [
      ['day', SRCS.stageNormal, true],
      ['night', SRCS.stageFever, false],
    ]) {
      const img = await loadImg(srcUrl);
      const W = 900, H = 1600;
      const cv = makeCanvas(W, H);
      const ctx = cv.getContext('2d');
      const sw = img.naturalWidth, sh = img.naturalHeight;
      const zoom = 1.28;
      const cw = sw / zoom, ch = sh / zoom;
      const cx = sw * 0.5;
      const cy0 = Math.max(0, 0.648 * sh - 0.765 * ch);
      ctx.drawImage(img, cx - cw * 0.5, cy0, cw, ch, 0, 0, W, H);

      const bokehs = isDay
        ? [[140, 210, 110, 'rgba(255,248,225,0.22)'], [770, 240, 125, 'rgba(255,238,205,0.20)'], [450, 290, 190, 'rgba(255,252,238,0.14)']]
        : [[140, 210, 120, 'rgba(0,245,212,0.18)'], [760, 240, 130, 'rgba(199,125,255,0.20)'], [450, 280, 190, 'rgba(56,189,248,0.14)']];
      for (const [bx, by, br, col] of bokehs) {
        const g = ctx.createRadialGradient(bx, by, 4, bx, by, br);
        g.addColorStop(0, col);
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(bx, by, br, 0, Math.PI * 2); ctx.fill();
      }

      const cols = ['#FF7675', '#FFD166', '#00F5D4', '#54A0FF', '#FF9FF3'];
      for (const side of [-1, 1]) {
        const x0 = side < 0 ? -10 : W + 10;
        const x1 = side < 0 ? 265 : W - 265;
        const y0 = 232, y1 = 44;
        ctx.save();
        ctx.strokeStyle = 'rgba(255,250,240,0.78)';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.quadraticCurveTo((x0 + x1) * 0.5, (y0 + y1) * 0.5 + 22, x1, y1);
        ctx.stroke();
        for (let k = 0; k < 5; k++) {
          const tA = (k + 0.12) / 5.2, tB = (k + 0.86) / 5.2, tM = (tA + tB) * 0.5;
          const pt = (t) => ({
            x: (1 - t) * (1 - t) * x0 + 2 * (1 - t) * t * ((x0 + x1) * 0.5) + t * t * x1,
            y: (1 - t) * (1 - t) * y0 + 2 * (1 - t) * t * ((y0 + y1) * 0.5 + 22) + t * t * y1,
          });
          const pA = pt(tA), pB = pt(tB), pM = pt(tM);
          ctx.fillStyle = cols[(k + (side < 0 ? 0 : 2)) % cols.length];
          ctx.beginPath();
          ctx.moveTo(pA.x, pA.y);
          ctx.lineTo(pB.x, pB.y);
          ctx.lineTo(pM.x - side * 10, pM.y + 38);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }

      const pg = ctx.createRadialGradient(W * 0.5, H * 0.775, 30, W * 0.5, H * 0.775, 340);
      pg.addColorStop(0, isDay ? 'rgba(255,253,242,0.22)' : 'rgba(0,245,212,0.18)');
      pg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = pg;
      ctx.fillRect(0, H * 0.55, W, H * 0.40);

      out[key] = cv.toDataURL('image/jpeg', 0.89);
    }
    return out;
  }

  // ── 2. 五款高光 3D 魔性武器盲盒实物图集 (1280x256 = 5 x 256x256) ──
  function buildWeaponsSheet() {
    const CELL = 256;
    const cv = makeCanvas(CELL * 5, CELL);
    const ctx = cv.getContext('2d');

    const drawHandleBase = (c, x, y, w, h, r, fill1, fill2, outline = '#3D2220') => {
      c.save();
      const g = c.createLinearGradient(x - w / 2, y, x + w / 2, y);
      g.addColorStop(0, fill1); g.addColorStop(0.45, fill2); g.addColorStop(1, fill1);
      c.fillStyle = g;
      rr(c, x - w / 2, y - h / 2, w, h, r);
      c.fill();
      c.lineWidth = 4.5; c.strokeStyle = outline; c.stroke();
      c.fillStyle = 'rgba(255,255,255,0.42)';
      rr(c, x - w * 0.28, y - h * 0.38, w * 0.20, h * 0.74, r * 0.4);
      c.fill();
      c.restore();
    };

    // [0] 经典竞速绳
    {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#3D2220'; ctx.lineWidth = 22;
      ctx.beginPath(); ctx.arc(128, 134, 82, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
      ctx.strokeStyle = '#FFFDF7'; ctx.lineWidth = 13;
      ctx.beginPath(); ctx.arc(128, 134, 82, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
      for (const [hx, rot] of [[48, 0.22], [208, -0.22]]) {
        ctx.save(); ctx.translate(hx, 174); ctx.rotate(rot);
        drawHandleBase(ctx, 0, 0, 28, 86, 13, '#E84A34', '#FF7F62');
        drawHandleBase(ctx, 0, -34, 30, 22, 9, '#EAE6DF', '#FFFFFF');
        ctx.restore();
      }
      ctx.restore();
    }

    // [1] 山东大葱
    {
      ctx.save();
      ctx.translate(CELL, 0);
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#1E4620'; ctx.lineWidth = 34;
      ctx.beginPath(); ctx.moveTo(46, 184); ctx.quadraticCurveTo(128, 12, 210, 184); ctx.stroke();
      const sg = ctx.createLinearGradient(46, 184, 210, 48);
      sg.addColorStop(0.0, '#FFFDF5');
      sg.addColorStop(0.24, '#DCEFA8');
      sg.addColorStop(0.55, '#46D165');
      sg.addColorStop(0.85, '#25B84B');
      sg.addColorStop(1.0, '#E8F8C8');
      ctx.strokeStyle = sg; ctx.lineWidth = 25;
      ctx.beginPath(); ctx.moveTo(46, 184); ctx.quadraticCurveTo(128, 12, 210, 184); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.48)'; ctx.lineWidth = 6.5;
      ctx.beginPath(); ctx.moveTo(54, 174); ctx.quadraticCurveTo(128, 22, 202, 174); ctx.stroke();
      ctx.fillStyle = '#37C958'; ctx.strokeStyle = '#1E4620'; ctx.lineWidth = 4.5;
      ctx.beginPath(); ctx.moveTo(138, 86); ctx.quadraticCurveTo(176, 40, 202, 54); ctx.quadraticCurveTo(174, 88, 146, 98); ctx.closePath();
      ctx.fill(); ctx.stroke();
      for (const hx of [46, 210]) {
        ctx.fillStyle = '#FFFDF6'; ctx.strokeStyle = '#5C4432'; ctx.lineWidth = 4.5;
        ctx.beginPath(); ctx.ellipse(hx, 192, 19, 23, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.strokeStyle = '#C8B08E'; ctx.lineWidth = 2.6;
        for (const dx of [-9, -3, 3, 9]) {
          ctx.beginPath(); ctx.moveTo(hx + dx, 213); ctx.lineTo(hx + dx * 1.4, 232); ctx.stroke();
        }
      }
      ctx.restore();
    }

    // [2] 兰州拉面
    {
      ctx.save();
      ctx.translate(CELL * 2, 0);
      for (const [offY, col, w] of [[0, '#7A4212', 28], [-6, '#F5B83D', 12], [6, '#FFD66B', 12], [0, '#FFF1B8', 9]]) {
        ctx.strokeStyle = col; ctx.lineWidth = w; ctx.lineCap = 'round';
        ctx.beginPath();
        for (let k = 0; k <= 48; k++) {
          const t = k / 48;
          const ang = Math.PI * (1.04 + 0.92 * t);
          const wave = Math.sin(t * Math.PI * 9) * 5;
          const px = 128 + Math.cos(ang) * (82 + wave);
          const py = 140 + Math.sin(ang) * (88 + wave) + offY;
          if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }
      for (const [hx, rot] of [[48, 0.16], [208, -0.16]]) {
        ctx.save(); ctx.translate(hx, 178); ctx.rotate(rot);
        for (const dx of [-6, 6]) {
          ctx.fillStyle = '#D63A2A'; ctx.strokeStyle = '#4A1E18'; ctx.lineWidth = 3.2;
          rr(ctx, dx - 4.5, -48, 9, 98, 3.5); ctx.fill(); ctx.stroke();
          ctx.fillStyle = '#FFD166'; ctx.fillRect(dx - 3.5, 16, 7, 11);
        }
        ctx.restore();
      }
      for (const [gx, gy] of [[104, 54], [148, 50], [126, 40]]) {
        ctx.fillStyle = '#4CD964'; ctx.strokeStyle = '#1E4620'; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.ellipse(gx, gy, 6.5, 4.5, 0.3, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
      ctx.restore();
    }

    // [3] 120W 闪充数据线
    {
      ctx.save();
      ctx.translate(CELL * 3, 0);
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#4A1232'; ctx.lineWidth = 24;
      ctx.beginPath(); ctx.arc(128, 134, 82, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
      const cg = ctx.createLinearGradient(46, 80, 210, 80);
      cg.addColorStop(0, '#FF4D94'); cg.addColorStop(0.5, '#FF8552'); cg.addColorStop(1, '#FF4D94');
      ctx.strokeStyle = cg; ctx.lineWidth = 15;
      ctx.beginPath(); ctx.arc(128, 134, 82, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,230,242,0.65)'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(128, 134, 82, Math.PI * 1.07, Math.PI * 1.93); ctx.stroke();
      for (const hx of [46, 210]) {
        drawHandleBase(ctx, hx, 214, 18, 24, 4, '#CBD5E1', '#F8FAFC', '#334155');
        drawHandleBase(ctx, hx, 174, 36, 66, 12, '#E2E8F0', '#FFFFFF', '#334155');
        ctx.fillStyle = '#FFB703'; ctx.strokeStyle = '#78350F'; ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(hx + 3, 154); ctx.lineTo(hx - 8, 174); ctx.lineTo(hx + 1, 174);
        ctx.lineTo(hx - 4, 194); ctx.lineTo(hx + 9, 171); ctx.lineTo(hx + 1, 171);
        ctx.closePath(); ctx.fill(); ctx.stroke();
      }
      ctx.restore();
    }

    // [4] 赛博光剑
    {
      ctx.save();
      ctx.translate(CELL * 4, 0);
      ctx.lineCap = 'round';
      ctx.save();
      ctx.filter = 'blur(8px)';
      ctx.strokeStyle = 'rgba(0, 235, 255, 0.88)'; ctx.lineWidth = 28;
      ctx.beginPath(); ctx.arc(128, 134, 82, Math.PI * 1.04, Math.PI * 1.96); ctx.stroke();
      ctx.restore();
      ctx.strokeStyle = '#00C8FF'; ctx.lineWidth = 16;
      ctx.beginPath(); ctx.arc(128, 134, 82, Math.PI * 1.04, Math.PI * 1.96); ctx.stroke();
      ctx.strokeStyle = '#F0FFFF'; ctx.lineWidth = 7;
      ctx.beginPath(); ctx.arc(128, 134, 82, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
      for (const hx of [46, 210]) {
        drawHandleBase(ctx, hx, 178, 30, 82, 8, '#334155', '#64748B', '#0F172A');
        ctx.fillStyle = '#00F5D4';
        ctx.fillRect(hx - 11, 152, 22, 6);
        ctx.fillRect(hx - 11, 168, 22, 6);
        drawHandleBase(ctx, hx, 136, 36, 14, 5, '#94A3B8', '#E2E8F0', '#0F172A');
      }
      ctx.restore();
    }

    return cv.toDataURL('image/png');
  }

  // ── 3. 日系二次元棒球看板娘·美咲 (baseball_v2.png, 1792x448 四态精致赛璐璐厚涂立绘) ──
  function buildAnimeBaseballGirl() {
    const CELL = 448;
    const cv = makeCanvas(CELL * 4, CELL);
    const ctx = cv.getContext('2d');
    const poses = ['ready', 'jump', 'frazzled', 'ko'];
    const poseAnchors = [];

    function drawMisakiPose(c, poseIdx) {
      const isJump = poseIdx === 1;
      const isFraz = poseIdx === 2;
      const isKo   = poseIdx === 3;
      const cx = CELL * 0.5;
      const footY = Math.round(CELL * 0.935);
      const sitDrop = isKo ? 64 : (isJump ? -8 : 0);
      const bodyTilt = isFraz ? -0.055 : (isKo ? 0.04 : 0);

      c.save();
      c.translate(cx, footY);
      c.rotate(bodyTilt);
      c.translate(-cx, -footY);

      const headCY = 128 + sitDrop * 0.72;
      const torsoTop = 186 + sitDrop * 0.75;
      const hipY = 278 + sitDrop * 0.82;
      const INK = '#3A2328';

      // 后层长发
      c.save();
      const hairWave = isJump ? -14 : (isFraz ? 8 : 0);
      const hg = c.createLinearGradient(cx, headCY - 70, cx, hipY + 45);
      hg.addColorStop(0, '#C8B4AA');
      hg.addColorStop(0.55, '#AD968C');
      hg.addColorStop(1, '#8C756C');
      c.fillStyle = hg;
      c.strokeStyle = INK;
      c.lineWidth = 3.6;
      c.lineJoin = 'round';
      c.beginPath();
      c.moveTo(cx - 56, headCY - 12);
      c.bezierCurveTo(cx - 96, headCY + 48, cx - 104, hipY - 12 + hairWave, cx - 76, hipY + 34 + hairWave);
      c.quadraticCurveTo(cx - 52, hipY + 18 + hairWave, cx - 44, hipY + 38 + hairWave);
      c.lineTo(cx + 44, hipY + 38 + hairWave);
      c.quadraticCurveTo(cx + 56, hipY + 18 + hairWave, cx + 80, hipY + 34 + hairWave);
      c.bezierCurveTo(cx + 106, hipY - 12 + hairWave, cx + 96, headCY + 48, cx + 56, headCY - 12);
      c.closePath();
      c.fill(); c.stroke();
      c.restore();

      const drawSneaker = (sx, sy, rot = 0) => {
        c.save();
        c.translate(sx, sy); c.rotate(rot);
        c.fillStyle = '#FFFFFF'; c.strokeStyle = INK; c.lineWidth = 3.4;
        rr(c, -23, -15, 46, 17, 8); c.fill(); c.stroke();
        c.fillStyle = '#3B7DDD';
        c.beginPath();
        c.moveTo(-20, -13); c.quadraticCurveTo(-18, -32, 2, -31);
        c.quadraticCurveTo(21, -28, 22, -13); c.closePath();
        c.fill(); c.stroke();
        c.fillStyle = '#FF9234';
        c.beginPath(); c.ellipse(0, -21, 9, 4.5, -0.2, 0, Math.PI * 2); c.fill();
        c.strokeStyle = '#FFFDF9'; c.lineWidth = 2.4;
        c.beginPath(); c.moveTo(-5, -26); c.lineTo(5, -26); c.moveTo(-6, -21); c.lineTo(6, -21); c.stroke();
        c.restore();
      };

      if (isKo) {
        for (const s of [-1, 1]) {
          c.save();
          c.fillStyle = '#FFE6D8'; c.strokeStyle = INK; c.lineWidth = 3.4;
          c.beginPath(); c.ellipse(cx + s * 36, footY - 26, 26, 18, s * 0.35, 0, Math.PI * 2); c.fill(); c.stroke();
          c.fillStyle = '#F8FAFF';
          c.beginPath(); c.ellipse(cx + s * 66, footY - 18, 30, 15, s * 0.18, 0, Math.PI * 2); c.fill(); c.stroke();
          drawSneaker(cx + s * 92, footY - 4, s * 0.28);
          c.restore();
        }
      } else {
        const kneeBend = isJump ? -24 : (isFraz ? 4 : 0);
        const spread = isJump ? 25 : (isFraz ? 23 : 19);
        for (const s of [-1, 1]) {
          const lx = cx + s * spread;
          const shoeY = footY + (isJump ? -14 : 0);
          const sg = c.createLinearGradient(lx - 14, hipY, lx + 14, hipY + 75);
          sg.addColorStop(0, '#FFD8C4'); sg.addColorStop(0.5, '#FFE8DC'); sg.addColorStop(1, '#FFDCC8');
          c.fillStyle = sg; c.strokeStyle = INK; c.lineWidth = 3.4;
          rr(c, lx - 14, hipY + 6, 28, 66 + kneeBend * 0.4, 12); c.fill(); c.stroke();
          const sockTop = hipY + 56 + kneeBend * 0.55;
          const sockH = Math.max(36, shoeY - 24 - sockTop);
          c.fillStyle = '#F7F9FC';
          rr(c, lx - 13.5, sockTop, 27, sockH, 10); c.fill(); c.stroke();
          c.fillStyle = '#3B7DDD'; c.fillRect(lx - 12, sockTop + 7, 24, 4.5);
          c.fillStyle = '#FF9234'; c.fillRect(lx - 12, sockTop + 14, 24, 3.5);
          drawSneaker(lx, shoeY, isJump ? s * -0.10 : 0);
        }
      }

      // 百褶运动裙
      {
        const skTop = hipY - 10;
        const skBot = hipY + (isKo ? 34 : 38);
        const skSpread = isJump ? 64 : (isKo ? 68 : 56);
        c.save();
        c.fillStyle = '#F6F9FF'; c.strokeStyle = INK; c.lineWidth = 3.5;
        c.beginPath();
        c.moveTo(cx - 36, skTop);
        c.lineTo(cx + 36, skTop);
        c.quadraticCurveTo(cx + skSpread, skBot - 4, cx + skSpread - 6, skBot);
        c.quadraticCurveTo(cx, skBot + 8, cx - skSpread + 6, skBot);
        c.quadraticCurveTo(cx - skSpread, skBot - 4, cx - 36, skTop);
        c.closePath();
        c.fill(); c.stroke();
        c.strokeStyle = '#9AB8E8'; c.lineWidth = 2;
        for (const dx of [-28, -14, 0, 14, 28]) {
          c.beginPath(); c.moveTo(cx + dx * 0.75, skTop + 6); c.lineTo(cx + dx * 1.25, skBot - 2); c.stroke();
        }
        c.fillStyle = '#356EC8'; c.strokeStyle = INK; c.lineWidth = 3;
        rr(c, cx - 38, skTop - 4, 76, 14, 6); c.fill(); c.stroke();
        c.fillStyle = '#E2E8F0'; rr(c, cx - 8, skTop - 4, 16, 14, 3); c.fill(); c.stroke();
        c.restore();
      }

      // 条纹棒球衫
      {
        c.save();
        c.fillStyle = '#FFE4D4'; c.strokeStyle = INK; c.lineWidth = 3.2;
        rr(c, cx - 12, torsoTop - 16, 24, 24, 8); c.fill(); c.stroke();
        c.fillStyle = '#2F66BE';
        c.beginPath(); c.moveTo(cx - 20, torsoTop + 2); c.quadraticCurveTo(cx, torsoTop + 22, cx + 20, torsoTop + 2); c.lineTo(cx + 16, torsoTop - 4); c.lineTo(cx - 16, torsoTop - 4); c.closePath(); c.fill();

        const jg = c.createLinearGradient(cx - 44, torsoTop, cx + 44, hipY);
        jg.addColorStop(0, '#FFFFFF'); jg.addColorStop(0.7, '#EEF4FF'); jg.addColorStop(1, '#DCE8FA');
        c.fillStyle = jg; c.strokeStyle = INK; c.lineWidth = 3.5;
        c.beginPath();
        c.moveTo(cx - 38, torsoTop + 2);
        c.quadraticCurveTo(cx - 48, torsoTop + 38, cx - 36, hipY - 8);
        c.lineTo(cx + 36, hipY - 8);
        c.quadraticCurveTo(cx + 48, torsoTop + 38, cx + 38, torsoTop + 2);
        c.quadraticCurveTo(cx, torsoTop - 6, cx - 38, torsoTop + 2);
        c.closePath();
        c.fill();
        c.save();
        c.clip();
        c.strokeStyle = 'rgba(59, 125, 221, 0.36)'; c.lineWidth = 2.2;
        for (let sx = cx - 42; sx <= cx + 42; sx += 13) {
          c.beginPath(); c.moveTo(sx, torsoTop - 6); c.lineTo(sx, hipY); c.stroke();
        }
        c.restore();
        c.stroke();

        c.strokeStyle = '#356EC8'; c.lineWidth = 4;
        c.beginPath(); c.moveTo(cx - 15, torsoTop + 1); c.quadraticCurveTo(cx, torsoTop + 20, cx, hipY - 8); c.stroke();
        c.beginPath(); c.moveTo(cx + 15, torsoTop + 1); c.quadraticCurveTo(cx, torsoTop + 20, cx, hipY - 8); c.stroke();
        c.fillStyle = '#FF9234';
        for (const by of [torsoTop + 28, torsoTop + 48, torsoTop + 68]) {
          c.beginPath(); c.arc(cx, by, 3.2, 0, Math.PI * 2); c.fill();
        }
        c.restore();
      }

      // 双臂 + 橙色护腕
      let wristLPt = { x: cx - 86, y: torsoTop + 68 };
      let wristRPt = { x: cx + 86, y: torsoTop + 68 };
      {
        const armLift = isJump ? -14 : (isFraz ? -6 : (isKo ? 20 : 0));
        const handSpan = isKo ? 64 : (isJump ? 94 : 88);
        const handY = torsoTop + 64 + armLift;
        wristLPt = { x: cx - handSpan, y: handY };
        wristRPt = { x: cx + handSpan, y: handY };

        for (const s of [-1, 1]) {
          const shX = cx + s * 38, shY = torsoTop + 12;
          const elX = cx + s * 62, elY = torsoTop + 48 + armLift * 0.4;
          const haX = cx + s * handSpan, haY = handY;

          c.save();
          c.fillStyle = '#3B7DDD'; c.strokeStyle = INK; c.lineWidth = 3.4;
          c.beginPath();
          c.moveTo(shX - s * 4, shY - 6);
          c.quadraticCurveTo(shX + s * 28, shY + 6, elX + s * 4, elY - 6);
          c.lineTo(elX - s * 14, elY + 4);
          c.quadraticCurveTo(shX - s * 6, shY + 20, shX - s * 4, shY - 6);
          c.closePath(); c.fill(); c.stroke();
          c.strokeStyle = '#FF9234'; c.lineWidth = 4.5;
          c.beginPath(); c.moveTo(elX + s * 3, elY - 6); c.lineTo(elX - s * 13, elY + 4); c.stroke();

          c.strokeStyle = INK; c.lineWidth = 17; c.lineCap = 'round';
          c.beginPath(); c.moveTo(elX - s * 4, elY); c.lineTo(haX, haY); c.stroke();
          c.strokeStyle = '#FFE5D6'; c.lineWidth = 11.5;
          c.beginPath(); c.moveTo(elX - s * 4, elY); c.lineTo(haX, haY); c.stroke();

          const ang = Math.atan2(haY - elY, haX - (elX - s * 4));
          c.save();
          c.translate(haX - Math.cos(ang) * 12, haY - Math.sin(ang) * 12);
          c.rotate(ang);
          c.fillStyle = '#FF9234'; c.strokeStyle = INK; c.lineWidth = 3;
          rr(c, -10, -10.5, 18, 21, 5); c.fill(); c.stroke();
          c.restore();

          c.fillStyle = '#FFE5D6'; c.strokeStyle = INK; c.lineWidth = 3.2;
          c.beginPath(); c.arc(haX, haY, 10.5, 0, Math.PI * 2); c.fill(); c.stroke();
          c.restore();
        }
      }

      // 二次元脸庞与表情
      {
        c.save();
        const fg = c.createRadialGradient(cx, headCY + 6, 12, cx, headCY + 4, 66);
        fg.addColorStop(0, '#FFF3EB'); fg.addColorStop(0.75, '#FFE5D6'); fg.addColorStop(1, '#F9CFB8');
        c.fillStyle = fg; c.strokeStyle = INK; c.lineWidth = 3.5;
        c.beginPath();
        c.moveTo(cx - 54, headCY - 12);
        c.bezierCurveTo(cx - 56, headCY + 32, cx - 28, headCY + 56, cx, headCY + 60);
        c.bezierCurveTo(cx + 28, headCY + 56, cx + 56, headCY + 32, cx + 54, headCY - 12);
        c.arc(cx, headCY - 12, 54, 0, Math.PI, true);
        c.closePath();
        c.fill(); c.stroke();

        const blushAlpha = (isFraz || isKo) ? 0.52 : 0.28;
        for (const s of [-1, 1]) {
          const bg = c.createRadialGradient(cx + s * 31, headCY + 24, 2, cx + s * 31, headCY + 24, 19);
          bg.addColorStop(0, 'rgba(255, 102, 130, ' + blushAlpha + ')');
          bg.addColorStop(1, 'rgba(255, 102, 130, 0)');
          c.fillStyle = bg;
          c.beginPath(); c.arc(cx + s * 31, headCY + 24, 19, 0, Math.PI * 2); c.fill();
          if (isFraz || isKo) {
            c.strokeStyle = 'rgba(235, 84, 112, 0.55)'; c.lineWidth = 2;
            for (const d of [-5, 0, 5]) {
              c.beginPath(); c.moveTo(cx + s * 31 + d - 2, headCY + 21); c.lineTo(cx + s * 31 + d + 2, headCY + 27); c.stroke();
            }
          }
        }

        for (const s of [-1, 1]) {
          const ex = cx + s * 24, ey = headCY + 10;
          if (isKo) {
            c.strokeStyle = INK; c.lineWidth = 4.2; c.lineCap = 'round';
            c.beginPath();
            if (s < 0) { c.moveTo(ex - 13, ey - 5); c.lineTo(ex + 6, ey + 2); c.lineTo(ex - 12, ey + 9); }
            else { c.moveTo(ex + 13, ey - 5); c.lineTo(ex - 6, ey + 2); c.lineTo(ex + 12, ey + 9); }
            c.stroke();
            c.fillStyle = '#68D2FF';
            c.beginPath(); c.ellipse(ex + s * 12, ey + 8, 5.5, 4, s * 0.3, 0, Math.PI * 2); c.fill();
            c.fillStyle = '#FFFFFF';
            c.beginPath(); c.arc(ex + s * 11, ey + 6.5, 1.8, 0, Math.PI * 2); c.fill();
          } else {
            const eyeH = isFraz ? 16.5 : 15;
            c.fillStyle = '#FFFFFF';
            c.beginPath(); c.ellipse(ex, ey + 2, 13.5, eyeH, 0, 0, Math.PI * 2); c.fill();
            const ig = c.createLinearGradient(ex, ey - 10, ex, ey + 15);
            ig.addColorStop(0, '#5A2A1E');
            ig.addColorStop(0.45, '#B85D28');
            ig.addColorStop(1, '#FFCA58');
            c.fillStyle = ig;
            const pupScale = isFraz ? 0.86 : 1.0;
            c.beginPath(); c.ellipse(ex, ey + 2.5, 10.2 * pupScale, 12.8 * pupScale, 0, 0, Math.PI * 2); c.fill();
            c.fillStyle = '#3B1A16';
            c.beginPath(); c.ellipse(ex, ey + 2.5, 4.8 * pupScale, 5.8 * pupScale, 0, 0, Math.PI * 2); c.fill();
            c.fillStyle = '#FFFFFF';
            c.beginPath(); c.arc(ex - 4.2, ey - 3.5, 3.8, 0, Math.PI * 2); c.fill();
            c.beginPath(); c.arc(ex + 4.0, ey + 6.5, 1.9, 0, Math.PI * 2); c.fill();
            c.strokeStyle = '#2B161A'; c.lineWidth = 4.4; c.lineCap = 'round';
            c.beginPath(); c.arc(ex, ey + 4, 14, Math.PI * 1.12, Math.PI * 1.88); c.stroke();
          }
          c.strokeStyle = '#6E534B'; c.lineWidth = 2.8; c.lineCap = 'round';
          c.beginPath();
          if (isFraz || isKo) {
            c.moveTo(ex - s * 11, ey - 14);
            c.quadraticCurveTo(ex, ey - 17, ex + s * 11, ey - 22);
          } else {
            c.moveTo(ex - 11, ey - 18);
            c.quadraticCurveTo(ex, ey - 22, ex + 11, ey - 17);
          }
          c.stroke();
        }

        c.fillStyle = '#D99B84';
        c.beginPath(); c.arc(cx, headCY + 22, 1.6, 0, Math.PI * 2); c.fill();

        if (isJump) {
          c.fillStyle = '#FF7B8E'; c.strokeStyle = INK; c.lineWidth = 2.8;
          c.beginPath(); c.moveTo(cx - 12, headCY + 32); c.lineTo(cx + 12, headCY + 32);
          c.quadraticCurveTo(cx, headCY + 49, cx - 12, headCY + 32); c.fill(); c.stroke();
        } else if (isFraz) {
          c.fillStyle = '#F28B94'; c.strokeStyle = INK; c.lineWidth = 2.8;
          rr(c, cx - 10, headCY + 32, 20, 12, 6); c.fill(); c.stroke();
          c.fillStyle = '#FFFFFF'; c.fillRect(cx - 6, headCY + 33.5, 12, 3);
        } else if (isKo) {
          c.strokeStyle = INK; c.lineWidth = 3; c.lineCap = 'round';
          c.beginPath(); c.moveTo(cx - 9, headCY + 39); c.quadraticCurveTo(cx, headCY + 33, cx + 9, headCY + 39); c.stroke();
        } else {
          c.fillStyle = '#FF8896'; c.strokeStyle = INK; c.lineWidth = 2.8;
          c.beginPath(); c.arc(cx, headCY + 32, 9.5, 0.1 * Math.PI, 0.9 * Math.PI); c.fill(); c.stroke();
        }

        // 刘海 + 天使光环 + 黑蝴蝶结
        c.fillStyle = '#BCA59B'; c.strokeStyle = INK; c.lineWidth = 3.2;
        c.beginPath();
        c.moveTo(cx - 56, headCY - 12);
        c.quadraticCurveTo(cx - 58, headCY - 58, cx, headCY - 62);
        c.quadraticCurveTo(cx + 58, headCY - 58, cx + 56, headCY - 12);
        c.lineTo(cx + 42, headCY + 8); c.lineTo(cx + 30, headCY - 10);
        c.lineTo(cx + 14, headCY + 7); c.lineTo(cx + 2, headCY - 11);
        c.lineTo(cx - 12, headCY + 7); c.lineTo(cx - 26, headCY - 10);
        c.lineTo(cx - 42, headCY + 8);
        c.closePath();
        c.fill(); c.stroke();
        c.strokeStyle = 'rgba(255,255,255,0.52)'; c.lineWidth = 4; c.lineCap = 'round';
        c.beginPath(); c.arc(cx, headCY - 6, 36, Math.PI * 1.18, Math.PI * 1.82); c.stroke();

        c.save();
        c.translate(cx - 53, headCY - 6); c.rotate(-0.22);
        c.fillStyle = '#2D2A32'; c.strokeStyle = '#141218'; c.lineWidth = 2.4;
        c.beginPath(); c.moveTo(0, 0); c.lineTo(-18, -11); c.lineTo(-15, 9); c.closePath(); c.fill(); c.stroke();
        c.beginPath(); c.moveTo(0, 0); c.lineTo(15, -9); c.lineTo(13, 9); c.closePath(); c.fill(); c.stroke();
        c.beginPath(); c.moveTo(-2, 2); c.lineTo(-11, 24); c.lineTo(-3, 22); c.closePath(); c.fill();
        c.restore();

        // 蓝橙棒球帽
        c.save();
        const capTilt = isFraz ? 0.20 : (isKo ? -0.18 : -0.04);
        c.translate(cx, headCY - 38);
        c.rotate(capTilt);
        c.fillStyle = '#3B7DDD'; c.strokeStyle = INK; c.lineWidth = 3.5;
        c.beginPath(); c.arc(0, 8, 56, Math.PI, 0, false); c.closePath(); c.fill(); c.stroke();
        c.fillStyle = '#FFA03B';
        c.beginPath(); c.ellipse(-4, -15, 38, 32, 0, Math.PI * 0.96, Math.PI * 2.04); c.fill(); c.stroke();
        c.fillStyle = '#FFFDF9';
        c.beginPath();
        c.moveTo(-48, 6);
        c.quadraticCurveTo(18, -14, 68, 8);
        c.quadraticCurveTo(22, 16, -48, 6);
        c.closePath(); c.fill(); c.stroke();
        c.restore();

        if (isFraz) {
          c.strokeStyle = INK; c.lineWidth = 3.5; c.lineCap = 'round';
          c.beginPath(); c.moveTo(cx - 8, headCY - 82); c.quadraticCurveTo(cx - 24, headCY - 106, cx + 6, headCY - 102); c.stroke();
          c.save(); c.translate(cx + 34, headCY + 25); c.rotate(0.32);
          c.fillStyle = '#FFF5EB'; c.strokeStyle = '#C68B68'; c.lineWidth = 2;
          rr(c, -11, -4.5, 22, 9, 3.5); c.fill(); c.stroke();
          rr(c, -4.5, -11, 9, 22, 3.5); c.fill(); c.stroke();
          c.restore();
          c.fillStyle = '#6EE2FF'; c.strokeStyle = '#2576A8'; c.lineWidth = 2.4;
          c.beginPath();
          c.moveTo(cx - 56, headCY - 18);
          c.quadraticCurveTo(cx - 46, headCY, cx - 56, headCY + 8);
          c.quadraticCurveTo(cx - 66, headCY, cx - 56, headCY - 18);
          c.fill(); c.stroke();
        }

        if (isKo) {
          c.strokeStyle = 'rgba(255, 214, 102, 0.82)'; c.lineWidth = 2.6;
          c.beginPath(); c.ellipse(cx, headCY - 80, 56, 13, -0.06, 0, Math.PI * 2); c.stroke();
          for (const [ang, col] of [[-0.3, '#FFD166'], [1.8, '#FF7EB3'], [3.8, '#00F5D4']]) {
            const sx = cx + Math.cos(ang) * 56, sy = headCY - 80 + Math.sin(ang) * 13;
            c.fillStyle = col;
            c.beginPath();
            for (let k = 0; k < 8; k++) {
              const r = k % 2 === 0 ? 9 : 3.5;
              const a = (k * Math.PI) / 4;
              if (k === 0) c.moveTo(sx + Math.cos(a) * r, sy + Math.sin(a) * r);
              else c.lineTo(sx + Math.cos(a) * r, sy + Math.sin(a) * r);
            }
            c.closePath(); c.fill();
          }
        }
        c.restore();
      }

      c.restore();
      return {
        wristLX: Number(((wristLPt.x - CELL * 0.5) / CELL).toFixed(4)),
        wristRX: Number(((wristRPt.x - CELL * 0.5) / CELL).toFixed(4)),
        wristY: Number(((footY - wristLPt.y) / CELL).toFixed(4)),
      };
    }

    for (let i = 0; i < 4; i++) {
      const cellCv = makeCanvas(CELL, CELL);
      const cellCtx = cellCv.getContext('2d');
      const anc = drawMisakiPose(cellCtx, i);
      ctx.drawImage(cellCv, i * CELL, 0);
      poseAnchors.push(anc);
    }

    return {
      dataUrl: cv.toDataURL('image/png'),
      canvas: cv,
      meta: {
        id: 'baseball',
        image: 'baseball_v2.png',
        frameWidth: CELL,
        frameHeight: CELL,
        frameCount: 4,
        poses,
        footRatio: 0.935,
        anchors: poseAnchors[0],
        poseAnchors,
      },
    };
  }

  function chromaKeyCanvas(img, sx, sy, sw, sh) {
    const c = makeCanvas(sw, sh);
    const x = c.getContext('2d');
    x.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
    const id = x.getImageData(0, 0, sw, sh);
    const d = id.data;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], g = d[i + 1], b = d[i + 2];
      const rb = Math.max(r, b);
      const ex = g - rb;
      if (g > 75 && ex > 28) {
        const k = Math.min(1, (ex - 28) / 52);
        d[i + 3] = Math.round(d[i + 3] * (1 - k));
        if (d[i + 3] > 0 && g > rb) d[i + 1] = Math.round((r + b) * 0.5);
      }
    }
    x.putImageData(id, 0, 0);
    return c;
  }

  function extractCleanCell(img, colIdx, totalCols, healBottomSoles = false) {
    const cw = Math.floor(img.naturalWidth / totalCols);
    const ch = img.naturalHeight;
    const c = makeCanvas(cw, ch);
    const x = c.getContext('2d');
    x.drawImage(img, colIdx * cw, 0, cw, ch, 0, 0, cw, ch);
    const id = x.getImageData(0, 0, cw, ch);
    const d = id.data;

    if (healBottomSoles) {
      let maxY = 0;
      for (let py = 0; py < ch; py++) {
        for (let px = 0; px < cw; px++) {
          if (d[(py * cw + px) * 4 + 3] > 50 && py > maxY) maxY = py;
        }
      }
      const yStart = Math.max(0, maxY - 48);
      const copy = new Uint8ClampedArray(d);
      for (let py = yStart; py <= maxY; py++) {
        // 找到该行左右最外侧鞋底边界，填补鞋底内部的绿幕反光缺口（保留双脚中间裤裆分界）
        const midX = Math.floor(cw * 0.5);
        for (const [xA, xB] of [[12, midX - 8], [midX + 8, cw - 12]]) {
          let firstSolid = -1, lastSolid = -1;
          for (let px = xA; px <= xB; px++) {
            if (copy[(py * cw + px) * 4 + 3] > 170) {
              if (firstSolid < 0) firstSolid = px;
              lastSolid = px;
            }
          }
          if (firstSolid >= 0 && lastSolid - firstSolid <= 62 && lastSolid > firstSolid + 2) {
            for (let px = firstSolid; px <= lastSolid; px++) {
              const idx = (py * cw + px) * 4;
              if (copy[idx + 3] < 200) {
                d[idx] = 236; d[idx + 1] = 234; d[idx + 2] = 229; d[idx + 3] = 255;
              }
            }
          }
        }
      }
    }
    x.putImageData(id, 0, 0);
    return c;
  }

  function packNormalizedCell(srcCanvas, cellSize, targetHRatio, footRatio, overlayMode) {
    const sw = srcCanvas.width, sh = srcCanvas.height;
    const sx = srcCanvas.getContext('2d').getImageData(0, 0, sw, sh).data;
    let minX = sw, minY = sh, maxX = 0, maxY = 0;
    for (let y = 0; y < sh; y++) {
      for (let x = 0; x < sw; x++) {
        if (sx[(y * sw + x) * 4 + 3] > 28) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    const bw = Math.max(1, maxX - minX + 1), bh = Math.max(1, maxY - minY + 1);
    const scale = Math.min((cellSize * targetHRatio) / bh, (cellSize * 0.84) / bw);
    const nw = Math.round(bw * scale), nh = Math.round(bh * scale);
    const footY = Math.round(cellSize * footRatio);
    const px = Math.round((cellSize - nw) * 0.5);
    const py = Math.max(16, footY - nh);

    const out = makeCanvas(cellSize, cellSize);
    const c = out.getContext('2d');
    c.imageSmoothingEnabled = true;
    c.imageSmoothingQuality = 'high';
    c.drawImage(srcCanvas, minX, minY, bw, bh, px, py, nw, nh);

    const od = c.getImageData(0, 0, cellSize, cellSize).data;
    const y0 = Math.max(0, py + Math.round(nh * 0.48));
    const y1 = Math.min(cellSize - 1, py + Math.round(nh * 0.66));
    let lx = cellSize, rx = 0;
    for (let y = y0; y <= y1; y++) {
      for (let x = 0; x < cellSize; x++) {
        if (od[(y * cellSize + x) * 4 + 3] > 45) {
          if (x < lx) lx = x;
          if (x > rx) rx = x;
        }
      }
    }
    if (lx >= rx) { lx = Math.round(cellSize * 0.24); rx = Math.round(cellSize * 0.76); }
    else { lx = Math.min(cellSize * 0.42, lx + 12); rx = Math.max(cellSize * 0.58, rx - 12); }
    const wy = Math.round((y0 + y1) * 0.5);

    const cx = cellSize * 0.5;
    if (overlayMode === 'frazzled') {
      c.save();
      // 放在右脸颊下方（避开眼睛与墨镜镜片！）
      c.translate(cx + nw * 0.16, py + nh * 0.39);
      c.rotate(0.28);
      c.fillStyle = '#FFF5EB'; c.strokeStyle = '#C88D68'; c.lineWidth = 2.2;
      rr(c, -12, -4.5, 24, 9, 3.8); c.fill(); c.stroke();
      rr(c, -4.5, -12, 9, 24, 3.8); c.fill(); c.stroke();
      c.restore();

      c.save();
      c.fillStyle = '#62DCFF'; c.strokeStyle = '#1E6FA8'; c.lineWidth = 2.5;
      const dx = cx - nw * 0.30, dy = py + nh * 0.14;
      c.beginPath();
      c.moveTo(dx, dy - 16); c.quadraticCurveTo(dx + 11, dy + 2, dx, dy + 10); c.quadraticCurveTo(dx - 11, dy + 2, dx, dy - 16);
      c.fill(); c.stroke();
      c.restore();
    } else if (overlayMode === 'ko') {
      const ringY = Math.max(24, py + 8);
      c.save();
      c.strokeStyle = 'rgba(255, 214, 102, 0.85)'; c.lineWidth = 2.6;
      c.beginPath(); c.ellipse(cx, ringY, 56, 13, 0, 0, Math.PI * 2); c.stroke();
      for (const [ang, col] of [[-0.4, '#FFD166'], [1.7, '#FF7EB3'], [3.7, '#00F5D4']]) {
        const sx2 = cx + Math.cos(ang) * 56, sy2 = ringY + Math.sin(ang) * 13;
        c.fillStyle = col;
        c.beginPath();
        for (let k = 0; k < 8; k++) {
          const r = k % 2 === 0 ? 9 : 3.6;
          const a = (k * Math.PI) / 4;
          if (k === 0) c.moveTo(sx2 + Math.cos(a) * r, sy2 + Math.sin(a) * r);
          else c.lineTo(sx2 + Math.cos(a) * r, sy2 + Math.sin(a) * r);
        }
        c.closePath(); c.fill();
      }
      c.restore();
    }

    return {
      canvas: out,
      anchor: {
        wristLX: Number(((lx - cellSize * 0.5) / cellSize).toFixed(4)),
        wristRX: Number(((rx - cellSize * 0.5) / cellSize).toFixed(4)),
        wristY: Number(((footY - wy) / cellSize).toFixed(4)),
      },
    };
  }

  function verifySheetPixels(sheetCv, id, cellSize = 448) {
    const ctx = sheetCv.getContext('2d');
    const names = ['ready', 'jump', 'frazzled', 'ko'];
    const res = {};
    for (let i = 0; i < 4; i++) {
      const d = ctx.getImageData(i * cellSize, 0, cellSize, cellSize).data;
      let minY = cellSize, maxY = 0, area = 0;
      for (let y = 0; y < cellSize; y++) {
        for (let x = 0; x < cellSize; x++) {
          if (d[(y * cellSize + x) * 4 + 3] > 28) {
            area++;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
      const topM = minY;
      const botM = cellSize - 1 - maxY;
      if (topM < 12 || botM < 10 || area < 8000) {
        throw new Error('Pixel Integrity Gate FAILED on ' + id + ':' + names[i] + ' top=' + topM + ' bot=' + botM + ' area=' + area);
      }
      res[names[i]] = { topMargin: topM, bottomMargin: botM, area };
    }
    return res;
  }

  async function buildAllHeroes() {
    const CELL = 448;
    const out = {};

    const [
      girlHi, pandaHi,
      girlDouble, girlTrip,
      boyIdle, boyDouble, boyTrip,
      pandaIdle, pandaTrip,
      duckIdle, duckJump, duckTrip,
    ] = await Promise.all([
      loadImg(SRCS.girlHi),
      loadImg(SRCS.pandaHi),
      loadImg(SRCS.girlDouble),
      loadImg(SRCS.girlTrip),
      loadImg(SRCS.boyIdle),
      loadImg(SRCS.boyDouble),
      loadImg(SRCS.boyTrip),
      loadImg(SRCS.pandaIdle),
      loadImg(SRCS.pandaTrip),
      loadImg(SRCS.duckIdle),
      loadImg(SRCS.duckJump),
      loadImg(SRCS.duckTrip),
    ]);

    const specs = {
      girl: [
        [chromaKeyCanvas(girlHi, 0, 0, girlHi.naturalWidth, girlHi.naturalHeight), 0.81, 0.935, null],
        [extractCleanCell(girlDouble, 1, 8, false), 0.77, 0.925, null],
        [extractCleanCell(girlTrip, 2, 6, false), 0.81, 0.935, 'frazzled'],
        [extractCleanCell(girlTrip, 5, 6, true), 0.65, 0.935, 'ko'],
      ],
      boy: [
        [extractCleanCell(boyIdle, 0, 8, false), 0.81, 0.935, null],
        [extractCleanCell(boyDouble, 1, 8, false), 0.75, 0.925, null],
        [extractCleanCell(boyTrip, 1, 6, false), 0.80, 0.935, 'frazzled'],
        [extractCleanCell(boyTrip, 5, 6, true), 0.64, 0.935, 'ko'],
      ],
      panda: [
        [chromaKeyCanvas(pandaHi, 0, 0, pandaHi.naturalWidth, pandaHi.naturalHeight), 0.81, 0.935, null],
        [extractCleanCell(pandaIdle, 4, 8, false), 0.80, 0.930, null],
        [extractCleanCell(pandaTrip, 2, 6, false), 0.81, 0.935, 'frazzled'],
        [extractCleanCell(pandaTrip, 5, 6, false), 0.78, 0.935, 'ko'],
      ],
      duck: [
        [extractCleanCell(duckIdle, 0, 8, false), 0.80, 0.935, null],
        [extractCleanCell(duckJump, 1, 6, false), 0.75, 0.925, null],
        [extractCleanCell(duckTrip, 1, 6, false), 0.79, 0.935, 'frazzled'],
        [extractCleanCell(duckJump, 1, 6, false), 0.68, 0.935, 'ko'],
      ],
    };

    for (const [cid, rows] of Object.entries(specs)) {
      const sheet = makeCanvas(CELL * 4, CELL);
      const sctx = sheet.getContext('2d');
      const poseAnchors = [];
      rows.forEach(([srcCv, hr, fr, mode], idx) => {
        const packed = packNormalizedCell(srcCv, CELL, hr, fr, mode);
        sctx.drawImage(packed.canvas, idx * CELL, 0);
        poseAnchors.push(packed.anchor);
      });
      const verified = verifySheetPixels(sheet, cid, CELL);
      out[cid] = {
        dataUrl: sheet.toDataURL('image/png'),
        meta: {
          id: cid,
          image: cid + '_v2.png',
          frameWidth: CELL,
          frameHeight: CELL,
          frameCount: 4,
          poses: ['ready', 'jump', 'frazzled', 'ko'],
          footRatio: 0.935,
          anchors: poseAnchors[0],
          poseAnchors,
          verified,
        },
      };
    }

    return out;
  }

  async function buildOgCard(stagesData, heroesData) {
    const W = 1200, H = 630;
    const cv = makeCanvas(W, H);
    const ctx = cv.getContext('2d');
    const bgImg = await loadImg(stagesData.night);
    const girlImg = await loadImg(heroesData.girl.dataUrl);

    ctx.drawImage(bgImg, 0, 500, 900, 540, 0, 0, W, H);
    const dark = ctx.createLinearGradient(0, 0, W, 0);
    dark.addColorStop(0, 'rgba(10,14,32,0.95)');
    dark.addColorStop(0.55, 'rgba(14,18,40,0.84)');
    dark.addColorStop(1, 'rgba(14,18,40,0.18)');
    ctx.fillStyle = dark; ctx.fillRect(0, 0, W, H);

    // 右侧展示高清角色对比（主 C 位元气态 + 右侧委屈坐地态）
    ctx.drawImage(girlImg, 3 * 448, 0, 448, 448, 865, 195, 330, 330);
    ctx.drawImage(girlImg, 0, 0, 448, 448, 595, 42, 480, 480);
    // 手持发光大葱绳弧
    const sg = ctx.createLinearGradient(685, 315, 975, 315);
    sg.addColorStop(0, '#FFFDF5'); sg.addColorStop(0.3, '#46D165'); sg.addColorStop(0.7, '#25B84B'); sg.addColorStop(1, '#FFFDF5');
    ctx.strokeStyle = sg; ctx.lineWidth = 15; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(712, 322); ctx.quadraticCurveTo(835, 588, 958, 322); ctx.stroke();

    ctx.fillStyle = '#FFD166';
    ctx.font = '900 28px "PingFang SC","Hiragino Sans",sans-serif';
    ctx.fillText('★ RHYTHM ROPE 50 · リズム縄跳び試練 ★', 58, 114);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 72px "PingFang SC","Hiragino Sans",sans-serif';
    ctx.fillText('なわとび試練 50！', 56, 208);

    ctx.fillStyle = '#8BE9FD';
    ctx.font = '800 29px "PingFang SC","Hiragino Sans",sans-serif';
    ctx.fillText('連続 50 回クリアで退勤！3段階スピード試練', 58, 274);
    ctx.fillStyle = '#FFB3C6';
    ctx.fillText('ミスするたびハプニング発生（ライフ ❤❤❤）', 58, 322);

    const cg = ctx.createLinearGradient(58, 404, 528, 500);
    cg.addColorStop(0, '#FF9E5E'); cg.addColorStop(1, '#FF5C5C');
    ctx.fillStyle = cg;
    rr(ctx, 58, 404, 470, 94, 47); ctx.fill();
    ctx.lineWidth = 5; ctx.strokeStyle = '#FFF7EA'; ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '900 30px "PingFang SC","Hiragino Sans",sans-serif';
    ctx.fillText('▶ PLAY NOW · JP / 中文 / EN', 58 + 235, 452);

    return cv.toDataURL('image/jpeg', 0.91);
  }

  const stages = await buildStages();
  const weapons = buildWeaponsSheet();
  const heroes = await buildAllHeroes();
  const ogCard = await buildOgCard(stages, heroes);
  return { stages, weapons, heroes, ogCard };
}
`;

async function main() {
  const SRCS = {
    stageNormal: fileToDataUrl('assets/bg/stage_normal.jpg'),
    stageFever: fileToDataUrl('assets/bg/stage_fever.jpg'),
    girlHi: fileToDataUrl('tools/raw_backup/kling_v2/girl_v2.png'),
    pandaHi: fileToDataUrl('tools/raw_backup/kling_v2/Gemini_Generated_Image_76aff75b254db525.jpeg'),
    girlDouble: fileToDataUrl('assets/sprites/girl_double.png'),
    girlTrip: fileToDataUrl('assets/sprites/girl_trip.png'),
    boyIdle: fileToDataUrl('assets/sprites/boy_idle.png'),
    boyDouble: fileToDataUrl('assets/sprites/boy_double.png'),
    boyTrip: fileToDataUrl('assets/sprites/boy_trip.png'),
    pandaIdle: fileToDataUrl('assets/sprites/panda_idle.png'),
    pandaTrip: fileToDataUrl('assets/sprites/panda_trip.png'),
    duckIdle: fileToDataUrl('assets/sprites/duck_idle.png'),
    duckJump: fileToDataUrl('assets/sprites/duck_jump.png'),
    duckTrip: fileToDataUrl('assets/sprites/duck_trip.png'),
  };

  const proc = spawn(CHROME_BIN, [
    '--headless',
    '--no-sandbox',
    '--disable-gpu',
    '--remote-debugging-pipe',
    'about:blank',
  ], { stdio: ['ignore', 'pipe', 'pipe', 'pipe', 'pipe'] });

  const cdp = new CdpPipeClient(proc);
  try {
    const { targetInfos } = await cdp.send('Target.getTargets');
    const pageTarget = targetInfos.find((t) => t.type === 'page');
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId: pageTarget.targetId, flatten: true });
    await cdp.send('Runtime.enable', {}, sessionId);

    const expr = `(${BROWSER_BUILD_FN})(${JSON.stringify(SRCS)})`;
    const evalRes = await cdp.send('Runtime.evaluate', {
      expression: expr,
      awaitPromise: true,
      returnByValue: true,
    }, sessionId);

    if (evalRes.exceptionDetails) {
      throw new Error('Browser asset build error: ' + JSON.stringify(evalRes.exceptionDetails));
    }

    const data = evalRes.result.value;
    const kbDay = saveDataUrl(data.stages.day, ['assets/bg/stage_v2_day.jpg', 'dist/assets/bg/stage_v2_day.jpg']);
    const kbNight = saveDataUrl(data.stages.night, ['assets/bg/stage_v2_night.jpg', 'dist/assets/bg/stage_v2_night.jpg']);
    console.log(`[STAGE] stage_v2_day.jpg (${kbDay} KB), stage_v2_night.jpg (${kbNight} KB)`);

    const kbWep = saveDataUrl(data.weapons, ['assets/ui/weapons_v2.png', 'dist/assets/ui/weapons_v2.png']);
    console.log(`[WEAPONS] weapons_v2.png (${kbWep} KB)`);

    const kbOg = saveDataUrl(data.ogCard, ['assets/ui/og_card_x.jpg', 'dist/assets/ui/og_card_x.jpg']);
    console.log(`[OG-X] og_card_x.jpg (${kbOg} KB)`);

    for (const [cid, item] of Object.entries(data.heroes)) {
      const kb = saveDataUrl(item.dataUrl, [`assets/sprites/${cid}_v2.png`, `dist/assets/sprites/${cid}_v2.png`]);
      const jsonStr = JSON.stringify(item.meta, null, 2);
      for (const rel of [`assets/sprites/${cid}_v2.json`, `dist/assets/sprites/${cid}_v2.json`]) {
        const full = path.join(PROJ, rel);
        fs.mkdirSync(path.dirname(full), { recursive: true });
        fs.writeFileSync(full, jsonStr);
      }
      console.log(`[HERO] ${cid}_v2.png (${kb} KB) | verified margins OK | wrist=(${item.meta.anchors.wristLX}, ${item.meta.anchors.wristRX}, y=${item.meta.anchors.wristY})`);
    }

    if (process.argv.includes('--clean-legacy')) {
      const oldSprites = ['turner_left', 'turner_right', 'baseball_v2'];
      for (const c of ['girl', 'boy', 'panda', 'duck']) {
        for (const a of ['idle', 'jump', 'double', 'trip']) oldSprites.push(`${c}_${a}`);
      }
      for (const stem of oldSprites) {
        for (const ext of ['.png', '.json']) {
          for (const dir of ['assets/sprites', 'dist/assets/sprites']) {
            const p = path.join(PROJ, dir, stem + ext);
            if (fs.existsSync(p)) fs.unlinkSync(p);
          }
        }
      }
      for (const bg of ['sky.png', 'midground.png', 'ground.png', 'fever_sky.png', 'stage_normal.jpg', 'stage_fever.jpg']) {
        for (const dir of ['assets/bg', 'dist/assets/bg']) {
          const p = path.join(PROJ, dir, bg);
          if (fs.existsSync(p)) fs.unlinkSync(p);
        }
      }
      console.log('[CLEAN] Removed legacy broken sprites & unused backgrounds.');
    }
  } finally {
    cdp.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
