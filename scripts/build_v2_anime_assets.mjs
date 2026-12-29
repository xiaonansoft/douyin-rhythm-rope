#!/usr/bin/env node
/**
 * 《节奏跳绳王 v2》零拼贴原生二次元跳绳立绘与低位虎口握柄构建管线 (scripts/build_v2_anime_assets.mjs)
 * ========================================================================================================
 * 严守铁律：绝不做跨姿态领口/肩膀/长发/裙摆/小腿矩形硬切拼贴！
 *   1. Misaki (girl) & Aoi (boy)：100% 直接采用新生成的原生低手跳绳四态原画 (misaki_clean_jumprope)，
 *      肩膀、披发、低垂小臂、髋侧握姿、直腿并拢前脚掌轻跳全部一气呵成，0 像素人体剪贴！
 *   2. Momo (panda) & Rin (duck)：以 100% 领口/单层短裙/平行直腿完好无损的 Pose 0 为统一立绘基底（装配原画自然低垂长袖），
 *      Pose 1 / Pose 2 仅在脸部皮肤椭圆内部平滑替换五官表情（距离下巴与领口 >=18px，0 领口裁切、0 双层裙摆），
 *      且 Rin 保留原画光泽深棕发色不强改深色头发色相，彻底消除 JPEG 紫色噪斑！
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJ = path.resolve(__dirname, '..');
const ARTIFACT_DIR = '/Users/yanwenqing/.gemini/antigravity/brain/e82d729f-4c63-4ca6-8ebb-d37a7c5d2438';
const BACKUP_DIR = path.join(PROJ, 'tools', 'raw_backup', 'anime_v2');
fs.mkdirSync(BACKUP_DIR, { recursive: true });
fs.mkdirSync(path.join(PROJ, 'docs', 'preview_v2'), { recursive: true });

const CHROME_BIN = fs.existsSync(
  path.join(process.env.HOME, 'Library/Caches/ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-mac-arm64/chrome-headless-shell')
)
  ? path.join(process.env.HOME, 'Library/Caches/ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-mac-arm64/chrome-headless-shell')
  : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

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

function findLatestFile(prefix) {
  const dirs = [ARTIFACT_DIR, BACKUP_DIR];
  const matches = [];
  for (const d of dirs) {
    if (!fs.existsSync(d)) continue;
    for (const f of fs.readdirSync(d)) {
      if (f.startsWith(prefix) && /\.(png|jpg|jpeg)$/i.test(f)) {
        const full = path.join(d, f);
        matches.push({ full, mtime: fs.statSync(full).mtimeMs });
      }
    }
  }
  matches.sort((a, b) => b.mtime - a.mtime);
  return matches[0] ? matches[0].full : null;
}

const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.ttf': 'font/ttf' };

async function main() {
  const cleanMisaki = findLatestFile('misaki_clean_jumprope');
  if (!cleanMisaki) throw new Error('Missing misaki_clean_jumprope raw file!');
  const misakiBackup = path.join(BACKUP_DIR, 'misaki_clean_v3.jpg');
  if (path.resolve(cleanMisaki) !== path.resolve(misakiBackup)) {
    fs.copyFileSync(cleanMisaki, misakiBackup);
  }

  const rawMap = {
    day: fs.existsSync(path.join(BACKUP_DIR, 'day_raw.jpg')) ? path.join(BACKUP_DIR, 'day_raw.jpg') : findLatestFile('stadium_anime_day'),
    misaki: misakiBackup,
    momo: fs.existsSync(path.join(BACKUP_DIR, 'momo_raw.jpg')) ? path.join(BACKUP_DIR, 'momo_raw.jpg') : findLatestFile('momo_anime_sheet'),
  };
  console.log('Locked clean 2D anime sources:', rawMap);

  const proc = spawn(CHROME_BIN, [
    '--headless',
    '--no-sandbox',
    '--disable-gpu',
    '--remote-debugging-pipe',
    'about:blank',
  ], { stdio: ['ignore', 'pipe', 'pipe', 'pipe', 'pipe'] });

  const cdp = new CdpPipe(proc, (ev) => {
    const sid = ev.sessionId;
    if (ev.method === 'Fetch.requestPaused') {
      const { requestId, request } = ev.params;
      const u = new URL(request.url);
      if (u.hostname === 'art.local') {
        if (u.pathname === '/work.html') {
          const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
            @font-face { font-family: 'GameFont'; src: url('/proj/fonts/NotoSansSC-Subset.ttf'); }
            body { margin: 0; background: transparent; font-family: 'GameFont', 'Hiragino Sans', 'PingFang SC', sans-serif; }
          </style></head><body></body></html>`;
          cdp.send('Fetch.fulfillRequest', {
            requestId, responseCode: 200,
            responseHeaders: [{ name: 'Content-Type', value: 'text/html; charset=utf-8' }],
            body: Buffer.from(html).toString('base64'),
          }, sid).catch(() => {});
          return;
        }
        let fp = null;
        if (u.pathname.startsWith('/raw/')) fp = rawMap[u.pathname.slice(5)];
        else if (u.pathname.startsWith('/proj/')) fp = path.join(PROJ, decodeURIComponent(u.pathname.slice(6)));
        if (fp && fs.existsSync(fp)) {
          const ext = path.extname(fp).toLowerCase();
          cdp.send('Fetch.fulfillRequest', {
            requestId, responseCode: 200,
            responseHeaders: [{ name: 'Content-Type', value: MIME[ext] || 'application/octet-stream' }],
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
    const page = targetInfos.find((t) => t.type === 'page');
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId: page.targetId, flatten: true });
    await cdp.send('Page.enable', {}, sessionId);
    await cdp.send('Runtime.enable', {}, sessionId);
    await cdp.send('Fetch.enable', { patterns: [{ urlPattern: 'http://art.local/*' }] }, sessionId);
    await cdp.send('Page.navigate', { url: 'http://art.local/work.html' }, sessionId);
    await new Promise((r) => setTimeout(r, 450));

    const evalJs = async (expr) => {
      const r = await cdp.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }, sessionId);
      if (r.exceptionDetails) throw new Error('Browser eval failed: ' + JSON.stringify(r.exceptionDetails));
      return r.result.value;
    };

    const saveDataUrl = (dataUrl, relPath) => {
      const b64 = dataUrl.split(',')[1];
      const full = path.join(PROJ, relPath);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, Buffer.from(b64, 'base64'));
      return { relPath, bytes: fs.statSync(full).size };
    };

    const heroConfigs = [
      { id: 'girl',  src: 'misaki', variant: 'base' },
      { id: 'boy',   src: 'misaki', variant: 'sakura_away' },
      { id: 'panda', src: 'momo',   variant: 'base' },
      { id: 'duck',  src: 'momo',   variant: 'cyber_ace' },
    ];

    const allAnchorMeta = {};
    const debugRows = [];

    for (const hcfg of heroConfigs) {
      const hid = hcfg.id;
      const res = await evalJs(`(async () => {
        const loadImg = (u) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = u; });
        const img = await loadImg('/raw/${hcfg.src}');
        const isMisaki = '${hcfg.src}' === 'misaki';
        const variant = '${hcfg.variant}';
        const W = img.naturalWidth, H = img.naturalHeight;

        const srcCv = document.createElement('canvas');
        srcCv.width = W; srcCv.height = H;
        const sc = srcCv.getContext('2d');
        sc.drawImage(img, 0, 0);
        const imData = sc.getImageData(0, 0, W, H);
        const d = imData.data;

        function rgbToHsl(r, g, b) {
          r /= 255; g /= 255; b /= 255;
          const max = Math.max(r, g, b), min = Math.min(r, g, b);
          let h = 0, s = 0, l = (max + min) * 0.5;
          if (max !== min) {
            const d0 = max - min;
            s = l > 0.5 ? d0 / (2 - max - min) : d0 / (max + min);
            switch (max) {
              case r: h = (g - b) / d0 + (g < b ? 6 : 0); break;
              case g: h = (b - r) / d0 + 2; break;
              case b: h = (r - g) / d0 + 4; break;
            }
            h /= 6;
          }
          return [h * 360, s, l];
        }
        function hslToRgb(h, s, l) {
          h = ((h % 360) + 360) % 360 / 360;
          if (s === 0) { const v = Math.round(l * 255); return [v, v, v]; }
          const hue2rgb = (p, q, t) => {
            if (t < 0) t += 1; if (t > 1) t -= 1;
            if (t < 1/6) return p + (q - p) * 6 * t;
            if (t < 1/2) return q;
            if (t < 2/3) return p + (q - p) * (2/3 - t) * 6;
            return p;
          };
          const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
          const p = 2 * l - q;
          return [
            Math.round(hue2rgb(p, q, h + 1/3) * 255),
            Math.round(hue2rgb(p, q, h) * 255),
            Math.round(hue2rgb(p, q, h - 1/3) * 255),
          ];
        }

        // Step A: 绿幕柔和抗锯齿抠像 + 去绿溢色 + 纯净服装换色（绝不强改深色头发以免产生紫色噪斑！）
        for (let i = 0; i < d.length; i += 4) {
          let r = d[i], g = d[i + 1], b = d[i + 2];
          const maxRB = Math.max(r, b);
          const minRB = Math.min(r, b);
          const excessG = g - maxRB;
          const greenRatio = g / (maxRB + 1);
          if (g > 110 && excessG > 58 && greenRatio > 1.34) {
            d[i + 3] = 0;
            continue;
          } else if (g > 85 && excessG > 16 && greenRatio > 1.12) {
            const k = Math.min(1, Math.max(0, (excessG - 16) / 44));
            d[i + 3] = Math.round(255 * (1 - k));
            g = Math.min(g, Math.round(maxRB * 0.94 + minRB * 0.06));
            d[i + 1] = g;
          } else if (excessG > 8) {
            g = Math.min(g, Math.round(maxRB + 6));
            d[i + 1] = g;
          }

          if (variant !== 'base' && d[i + 3] > 0) {
            const [h, s, l] = rgbToHsl(r, g, b);
            const isSkinOrBlush = (h <= 35 || h >= 340) && l >= 0.60 && s <= 0.64;
            if (variant === 'sakura_away') {
              // 球衣/棒球帽皇家蓝 -> 樱莓玫红
              if (h >= 185 && h <= 260 && s > 0.16) {
                const [nr, ng, nb] = hslToRgb(336 + (h - 215) * 0.3, Math.min(0.86, s * 1.04), Math.min(0.92, l * 1.04));
                d[i] = nr; d[i + 1] = ng; d[i + 2] = nb;
              } else if (!isSkinOrBlush && h >= 16 && h <= 46 && s > 0.56 && l < 0.74) {
                // 橙色帽檐与护腕 -> 薄荷天青
                const [nr, ng, nb] = hslToRgb(174, Math.min(0.82, s * 0.92), Math.min(0.86, l * 1.04));
                d[i] = nr; d[i + 1] = ng; d[i + 2] = nb;
              }
            } else if (variant === 'cyber_ace') {
              // 仅转换高饱和绯红运动衣与球鞋 -> 赛博薄荷青，海军蓝百褶裙 -> 紫罗兰（保留原画深棕光泽黑发，0 噪斑！）
              if (!isSkinOrBlush && (h <= 18 || h >= 338) && s > 0.38 && l < 0.68) {
                const [nr, ng, nb] = hslToRgb(176, Math.min(0.84, s * 1.02), Math.min(0.86, l * 1.05));
                d[i] = nr; d[i + 1] = ng; d[i + 2] = nb;
              } else if (h >= 200 && h <= 260 && s > 0.15) {
                const [nr, ng, nb] = hslToRgb(266, Math.min(0.58, s * 1.35), Math.min(0.72, l * 1.12));
                d[i] = nr; d[i + 1] = ng; d[i + 2] = nb;
              }
            }
          }
        }

        // 清除孤立绿幕噪点与跨格微小碎点（连通域面积 < 32px 的悬浮孤岛直接清零）
        const visited = new Uint8Array(W * H);
        const q = new Int32Array(W * H);
        for (let p = 0; p < W * H; p++) {
          if (visited[p] || d[p * 4 + 3] <= 24) continue;
          let head = 0, tail = 0;
          q[tail++] = p;
          visited[p] = 1;
          while (head < tail) {
            const cur = q[head++];
            const cy = (cur / W) | 0, cx = cur - cy * W;
            for (let dy = -1; dy <= 1; dy++) {
              const ny = cy + dy;
              if (ny < 0 || ny >= H) continue;
              for (let dx = -1; dx <= 1; dx++) {
                const nx = cx + dx;
                if (nx < 0 || nx >= W) continue;
                const np = ny * W + nx;
                if (!visited[np] && d[np * 4 + 3] > 24) {
                  visited[np] = 1;
                  q[tail++] = np;
                }
              }
            }
          }
          // 保留 Pose 2 头顶大汗珠（通常 > 45px），清除 < 32px 的悬浮杂点
          if (tail < 32) {
            for (let k = 0; k < tail; k++) d[q[k] * 4 + 3] = 0;
          }
        }
        sc.putImageData(imData, 0, 0);

        // Step B: 四列姿态切分与恒定头身比排版 (2048 x 512)
        const colCnt = new Int32Array(W);
        for (let x = 0; x < W; x++) {
          let cnt = 0;
          for (let y = 0; y < H; y++) if (d[(y * W + x) * 4 + 3] > 32) cnt++;
          colCnt[x] = cnt;
        }
        function findSplit(x0, x1) {
          let bestX = Math.round((x0 + x1) * 0.5), bestVal = 1e9;
          let runStart = -1, bestRunLen = 0, bestRunMid = bestX;
          for (let x = x0; x <= x1; x++) {
            if (colCnt[x] <= 1) {
              if (runStart < 0) runStart = x;
              const len = x - runStart + 1;
              if (len > bestRunLen) { bestRunLen = len; bestRunMid = Math.round((runStart + x) * 0.5); }
            } else runStart = -1;
            if (colCnt[x] < bestVal) { bestVal = colCnt[x]; bestX = x; }
          }
          return bestRunLen >= 4 ? bestRunMid : bestX;
        }
        const s1 = findSplit(Math.round(W * 0.17), Math.round(W * 0.34));
        const s2 = findSplit(Math.round(W * 0.41), Math.round(W * 0.59));
        const s3 = findSplit(Math.round(W * 0.65), Math.round(W * 0.84));
        const ranges = [[0, s1], [s1 + 1, s2], [s2 + 1, s3], [s3 + 1, W - 1]];

        function measureBox(xA, xB) {
          let minX = xB, maxX = xA, minY = H - 1, maxY = 0;
          for (let y = 0; y < H; y++) {
            for (let x = xA; x <= xB; x++) {
              if (d[(y * W + x) * 4 + 3] > 36) {
                if (x < minX) minX = x; if (x > maxX) maxX = x;
                if (y < minY) minY = y; if (y > maxY) maxY = y;
              }
            }
          }
          const headY1 = minY + Math.round((maxY - minY) * 0.36);
          let hSumX = 0, hCnt = 0;
          for (let y = minY; y <= headY1; y++) {
            for (let x = minX; x <= maxX; x++) {
              if (d[(y * W + x) * 4 + 3] > 80) { hSumX += x; hCnt++; }
            }
          }
          const torsoCX = hCnt > 20 ? (hSumX / hCnt) : ((minX + maxX) * 0.5);
          return { minX, maxX, minY, maxY, w: maxX - minX + 1, h: maxY - minY + 1, torsoCX };
        }
        const boxes = ranges.map(([a, b]) => measureBox(a, b));

        const CELL = 512;
        const FOOT_RATIO = 0.940;
        const footY = Math.round(CELL * FOOT_RATIO); // 481
        const baseScale = (CELL * 0.885) / boxes[0].h;

        const outCv = document.createElement('canvas');
        outCv.width = CELL * 4;
        outCv.height = CELL;
        const oc = outCv.getContext('2d');
        oc.imageSmoothingEnabled = true;
        oc.imageSmoothingQuality = 'high';

        for (let p = 0; p < 4; p++) {
          const bx = boxes[p];
          let scPose = baseScale;
          if (bx.w * scPose > CELL - 20) scPose = (CELL - 20) / bx.w;
          if (bx.h * scPose > footY - 12) scPose = (footY - 12) / bx.h;
          const dw = bx.w * scPose, dh = bx.h * scPose;
          let dx = CELL * 0.5 - (bx.torsoCX - bx.minX) * scPose;
          if (dx < 10) dx = 10;
          if (dx + dw > CELL - 10) dx = CELL - 10 - dw;
          const dy = footY - dh;
          oc.drawImage(srcCv, bx.minX, bx.minY, bx.w, bx.h, p * CELL + dx, dy, dw, dh);
        }

        // ── Step C: 分角色处理 —— Misaki 100% 原生零修改直出；Momo 以完好无损的 Pose 0 为单基底仅替换脸部表情 ──
        const posesMeta = [];

        if (isMisaki) {
          // Misaki / Aoi：100% 原生整图直出（0 切割、0 拼贴！），直接逐像素定位 Pose 0/1/2 在腰胯两侧的原生低位双手握心！
          const pix = oc.getImageData(0, 0, CELL * 4, CELL).data;
          function isHandSkin(r, g, b, a) {
            return a > 150 && r >= 195 && g >= 148 && b >= 122 && r > g && (r - b) >= 16 && (r - b) <= 88 && (r - g) <= 55;
          }
          for (let p = 0; p < 3; p++) {
            const xOff = p * CELL;
            // 原生低位双手位于 y ∈ [220..325] (腰带至短裤中段两侧)，找最外侧 24px 内的手部肤色质心
            let minX = CELL - 1, maxX = 0;
            for (let y = 218; y <= 326; y++) {
              for (let x = 8; x < CELL - 8; x++) {
                if (pix[(y * CELL * 4 + (xOff + x)) * 4 + 3] > 120) {
                  if (x < minX) minX = x;
                  if (x > maxX) maxX = x;
                }
              }
            }
            function scanHand(xA, xB) {
              let sx = 0, sy = 0, cnt = 0;
              for (let y = 220; y <= 328; y++) {
                for (let x = Math.max(4, xA); x <= Math.min(CELL - 5, xB); x++) {
                  const idx = (y * CELL * 4 + (xOff + x)) * 4;
                  if (isHandSkin(pix[idx], pix[idx + 1], pix[idx + 2], pix[idx + 3])) {
                    sx += x; sy += y; cnt++;
                  }
                }
              }
              return cnt > 15 ? [Math.round(sx / cnt), Math.round(sy / cnt)] : [Math.round((xA + xB) * 0.5), 274];
            }
            const hL = scanHand(minX, minX + 25);
            const hR = scanHand(maxX - 25, maxX);
            posesMeta.push({
              pxHandL: hL,
              pxHandR: hR,
              wristLX: Number(((hL[0] - CELL * 0.5) / CELL).toFixed(4)),
              wristLY: Number(((footY - hL[1]) / CELL).toFixed(4)),
              wristRX: Number(((hR[0] - CELL * 0.5) / CELL).toFixed(4)),
              wristRY: Number(((footY - hR[1]) / CELL).toFixed(4)),
            });
          }
          // 擦除 Pose 3 左侧可能越过分割线的邻格微粒
          oc.clearRect(3 * CELL, 0, 168, 315);
        } else {
          // Momo / Rin：
          // 铁律：100% 原封不动保留 Pose 0 的原生头部、五官眼睛、脖子、立领、圆润双肩 (y <= 162)、躯干、单层百褶裙与平行直腿！
          // 从上臂中段 (y=162) 平滑抹去向外折起的举拳前臂，沿原生米白肩条纹一气呵成自然垂落至腰胯短裙两侧！
          const p0Im = oc.getImageData(0, 0, CELL, CELL);
          const p0d = p0Im.data;
          const rgbAt = (x, y) => {
            const idx = (y * CELL + x) * 4;
            return 'rgb(' + p0d[idx] + ',' + p0d[idx + 1] + ',' + p0d[idx + 2] + ')';
          };
          const jacketMain = rgbAt(242, 202);
          const jacketShadow = rgbAt(223, 198);
          const creamCol = rgbAt(236, 162);
          const skinMain = rgbAt(256, 108);
          const lineCol = '#352223';

          // y ∈ [150..162] 仅擦除 x < 199 外侧悬浮拳头；y ∈ [163..184] 从肩侧 x=206 平滑收至腋窝 x=221；y > 184 贴合躯干口袋外沿
          for (let y = 150; y <= 232; y++) {
            let cutL = 199;
            if (y > 162 && y <= 184) {
              const t = (y - 162) / 22;
              cutL = Math.round(206 + 15 * t);
            } else if (y > 184) {
              const t = Math.max(0, Math.min(1, (y - 206) / 24));
              cutL = Math.round(221 - 9 * t);
            }
            const cutR = CELL - cutL;
            for (let x = 0; x < CELL; x++) {
              if (x < cutL || x > cutR) p0d[(y * CELL + x) * 4 + 3] = 0;
            }
          }
          oc.putImageData(p0Im, 0, 0);

          // 绘制单侧从原生肩臂中段 (x=206.5..221, y=161) 一笔流线垂落至腰胯短裙侧边 (x=186, y=258) 的赛璐璐运动长袖 + 低位斜俯握手部
          function drawNaturalLowerSleeve(ctx, isRight) {
            ctx.save();
            if (isRight) {
              ctx.translate(CELL, 0);
              ctx.scale(-1, 1);
            }

            // 1) 放在躯干口袋层后方 (destination-over) 绘制前臂主体，使原生肩部与躯干口袋 100% 压在袖子内侧前方！
            ctx.save();
            ctx.globalCompositeOperation = 'destination-over';

            // 袖管主色填充
            ctx.fillStyle = jacketMain;
            ctx.beginPath();
            ctx.moveTo(206.8, 160);
            ctx.quadraticCurveTo(196.2, 202, 180.5, 243);
            ctx.lineTo(200.5, 248);
            ctx.quadraticCurveTo(214.5, 212, 222.5, 166);
            ctx.closePath();
            ctx.fill();

            // 袖管内侧赛璐璐暗部折影
            ctx.fillStyle = jacketShadow;
            ctx.beginPath();
            ctx.moveTo(216.5, 174);
            ctx.quadraticCurveTo(208.0, 212, 194.0, 246.5);
            ctx.lineTo(200.5, 248);
            ctx.quadraticCurveTo(214.5, 212, 222.5, 174);
            ctx.closePath();
            ctx.fill();

            // 外侧米白运动肩袖条纹（从原生肩线 y=160 处的 x=207..212.5 一笔丝滑连到袖口，0 拐点！）
            ctx.fillStyle = creamCol;
            ctx.beginPath();
            ctx.moveTo(207.0, 160);
            ctx.quadraticCurveTo(196.5, 202, 180.8, 243);
            ctx.lineTo(186.2, 244.5);
            ctx.quadraticCurveTo(201.8, 203, 212.4, 161);
            ctx.closePath();
            ctx.fill();

            // 袖管内外轮廓墨线
            ctx.strokeStyle = lineCol;
            ctx.lineWidth = 2.1;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(206.8, 161);
            ctx.quadraticCurveTo(196.2, 202, 180.6, 243);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(221.0, 184);
            ctx.quadraticCurveTo(213.5, 216, 200.2, 247.5);
            ctx.stroke();
            ctx.restore();

            // 2) 在 y=160..165 肩臂过渡处同色轻扫消除任何切线痕迹
            ctx.fillStyle = jacketMain;
            ctx.beginPath();
            ctx.moveTo(211.8, 159.5);
            ctx.lineTo(221.5, 163.0);
            ctx.lineTo(220.5, 170.0);
            ctx.lineTo(210.2, 166.0);
            ctx.closePath();
            ctx.fill();
            ctx.fillStyle = creamCol;
            ctx.beginPath();
            ctx.moveTo(207.2, 159.5);
            ctx.lineTo(212.2, 160.5);
            ctx.lineTo(210.5, 166.5);
            ctx.lineTo(205.6, 165.5);
            ctx.closePath();
            ctx.fill();

            // 3) 米白罗纹袖口 + 低位腰胯侧自然斜俯握跳绳手背与大拇指 (中心约 x=186, y=258)
            ctx.save();
            ctx.translate(190.2, 245.8);
            ctx.rotate(0.24);
            // 罗纹袖口
            ctx.fillStyle = creamCol;
            ctx.strokeStyle = lineCol;
            ctx.lineWidth = 2.0;
            ctx.beginPath();
            ctx.roundRect(-10.5, -5.0, 21.0, 10.5, 4.2);
            ctx.fill();
            ctx.stroke();

            // 斜俯握四指手背
            ctx.fillStyle = skinMain;
            ctx.beginPath();
            ctx.moveTo(-7.2, 4.2);
            ctx.quadraticCurveTo(-10.2, 10.5, -7.8, 16.5);
            ctx.quadraticCurveTo(-1.5, 19.6, 6.4, 17.6);
            ctx.quadraticCurveTo(9.8, 15.2, 9.2, 9.5);
            ctx.quadraticCurveTo(8.0, 5.2, 5.8, 4.2);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();

            // 内侧微曲大拇指（虎口朝外侧下方自然攥柄）
            ctx.fillStyle = skinMain;
            ctx.beginPath();
            ctx.moveTo(-4.8, 6.2);
            ctx.quadraticCurveTo(-11.8, 7.6, -12.0, 12.6);
            ctx.quadraticCurveTo(-10.4, 15.4, -5.4, 14.0);
            ctx.quadraticCurveTo(-3.0, 12.2, -3.2, 8.5);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            ctx.restore();

            ctx.restore();
          }

          const p0OnlyCv = document.createElement('canvas');
          p0OnlyCv.width = CELL; p0OnlyCv.height = CELL;
          const p0c = p0OnlyCv.getContext('2d');
          p0c.drawImage(outCv, 0, 0, CELL, CELL, 0, 0, CELL, CELL);
          drawNaturalLowerSleeve(p0c, false);
          drawNaturalLowerSleeve(p0c, true);

          // 写回 Pose 0，并完整克隆至 Pose 1 & Pose 2（100% 同一具无损立领/双肩/单层短裙/平行直腿，0 像素错位重影！）
          oc.clearRect(0, 0, CELL * 3, CELL);
          oc.drawImage(p0OnlyCv, 0, 0);
          oc.drawImage(p0OnlyCv, CELL, 0);
          oc.drawImage(p0OnlyCv, CELL * 2, 0);

          // 在 Pose 1 (轻跳开心张嘴) 与 Pose 2 (失误害羞脸红冒汗) 原生脸颊上直接绘制高精度赛璐璐表情（绝不跨图贴五官，0 重影！）
          // Pose 1: 擦除原闭口微笑细线 (256, 114)，绘制元气开心开口笑
          oc.save();
          oc.translate(CELL, 0);
          oc.fillStyle = skinMain;
          oc.beginPath(); oc.ellipse(256, 114.2, 7.2, 3.6, 0, 0, Math.PI * 2); oc.fill();
          oc.fillStyle = '#B84050';
          oc.strokeStyle = '#4A2226';
          oc.lineWidth = 1.5;
          oc.beginPath();
          oc.moveTo(250.6, 111.8);
          oc.quadraticCurveTo(256.0, 112.4, 261.4, 111.8);
          oc.quadraticCurveTo(261.2, 119.4, 256.0, 119.6);
          oc.quadraticCurveTo(250.8, 119.4, 250.6, 111.8);
          oc.closePath();
          oc.fill();
          oc.save();
          oc.clip();
          oc.fillStyle = '#FF92A4';
          oc.beginPath(); oc.ellipse(256.0, 118.2, 4.8, 3.4, 0, 0, Math.PI * 2); oc.fill();
          oc.restore();
          oc.stroke();
          oc.restore();

          // Pose 2: 害羞绯红双颊 + 斜线红晕 + 慌张波浪小嘴 + 额角晶莹冷汗珠
          oc.save();
          oc.translate(CELL * 2, 0);
          oc.fillStyle = skinMain;
          oc.beginPath(); oc.ellipse(256, 114.2, 7.4, 3.8, 0, 0, Math.PI * 2); oc.fill();
          // 柔和双颊绯红晕染
          for (const bx of [241, 271]) {
            const bg = oc.createRadialGradient(bx, 107.5, 1, bx, 107.5, 11.5);
            bg.addColorStop(0, 'rgba(255, 96, 124, 0.44)');
            bg.addColorStop(1, 'rgba(255, 96, 124, 0)');
            oc.fillStyle = bg;
            oc.beginPath(); oc.arc(bx, 107.5, 11.5, 0, Math.PI * 2); oc.fill();
          }
          // 二次元脸红细斜线
          oc.strokeStyle = 'rgba(232, 74, 102, 0.62)';
          oc.lineWidth = 1.1;
          for (const bx of [238, 241.5, 268.5, 272]) {
            oc.beginPath(); oc.moveTo(bx + 1.4, 105.5); oc.lineTo(bx - 1.2, 109.2); oc.stroke();
          }
          // 慌张微张波浪嘴
          oc.fillStyle = '#D95B6D';
          oc.strokeStyle = '#4A2226';
          oc.lineWidth = 1.45;
          oc.beginPath();
          oc.moveTo(251.0, 115.2);
          oc.quadraticCurveTo(253.5, 112.0, 256.0, 112.6);
          oc.quadraticCurveTo(258.5, 112.0, 261.0, 115.2);
          oc.quadraticCurveTo(259.8, 118.2, 256.0, 117.4);
          oc.quadraticCurveTo(252.2, 118.2, 251.0, 115.2);
          oc.closePath();
          oc.fill();
          oc.stroke();
          // 额角二次元赛璐璐汗珠
          oc.fillStyle = '#DDF6FF';
          oc.strokeStyle = '#38586E';
          oc.lineWidth = 1.35;
          oc.beginPath();
          oc.moveTo(281.5, 81.0);
          oc.quadraticCurveTo(285.6, 87.2, 284.2, 90.6);
          oc.arc(281.5, 90.2, 2.8, 0.15, Math.PI - 0.15);
          oc.quadraticCurveTo(277.4, 87.2, 281.5, 81.0);
          oc.closePath();
          oc.fill();
          oc.stroke();
          oc.restore();

          const hL = [186, 258], hR = [326, 258];
          for (let p = 0; p < 3; p++) {
            posesMeta.push({
              pxHandL: hL,
              pxHandR: hR,
              wristLX: Number(((hL[0] - CELL * 0.5) / CELL).toFixed(4)),
              wristLY: Number(((footY - hL[1]) / CELL).toFixed(4)),
              wristRX: Number(((hR[0] - CELL * 0.5) / CELL).toFixed(4)),
              wristRY: Number(((footY - hR[1]) / CELL).toFixed(4)),
            });
          }
        }

        // 生成带真实手背下方握柄的高清预览条供 3 倍放大严检！
        const dbgCv = document.createElement('canvas');
        dbgCv.width = CELL * 4; dbgCv.height = CELL;
        const dc = dbgCv.getContext('2d');
        dc.fillStyle = '#182238';
        dc.fillRect(0, 0, dbgCv.width, dbgCv.height);
        dc.strokeStyle = 'rgba(0, 245, 212, 0.35)';
        dc.lineWidth = 2;
        dc.beginPath(); dc.moveTo(0, footY); dc.lineTo(CELL * 4, footY); dc.stroke();

        for (let p = 0; p < 3; p++) {
          const xOff = p * CELL;
          const pm = posesMeta[p];
          // 先画手掌下方的跳绳手柄（被原生手掌自然遮住中段，前端从虎口斜向外露出！）
          for (const [hx, hy, ang] of [
            [xOff + pm.pxHandL[0], pm.pxHandL[1], Math.PI - 0.34],
            [xOff + pm.pxHandR[0], pm.pxHandR[1], 0.34],
          ]) {
            dc.save(); dc.translate(hx, hy); dc.rotate(ang);
            dc.fillStyle = '#FF5E42'; dc.strokeStyle = '#23192D'; dc.lineWidth = 2.5;
            dc.beginPath(); dc.roundRect(-11, -4.5, 31, 9, 4.5); dc.fill(); dc.stroke();
            dc.fillStyle = '#FFFDF7';
            dc.beginPath(); dc.roundRect(12, -4, 9, 8, 3.5); dc.fill(); dc.stroke();
            dc.restore();
          }
        }
        dc.drawImage(outCv, 0, 0);

        return {
          png: outCv.toDataURL('image/png'),
          dbgPng: dbgCv.toDataURL('image/png'),
          meta: {
            atlasWidth: CELL * 4,
            atlasHeight: CELL,
            cellSize: CELL,
            cols: 4,
            footRatio: FOOT_RATIO,
            poses: posesMeta,
          },
        };
      })()`);

      console.log(`Saved clean zero-splice ${hid}_v2.png:`, saveDataUrl(res.png, `assets/sprites/${hid}_v2.png`));
      fs.writeFileSync(path.join(PROJ, `assets/sprites/${hid}_v2.json`), JSON.stringify(res.meta, null, 2), 'utf8');
      allAnchorMeta[hid] = res.meta;
      debugRows.push(res.dbgPng);
      console.log(`  [${hid}] hands:`, JSON.stringify(res.meta.poses));
    }

    const combinedDbg = await evalJs(`(async () => {
      const urls = ${JSON.stringify(debugRows)};
      const imgs = await Promise.all(urls.map((u) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = u; })));
      const cv = document.createElement('canvas');
      cv.width = 2048; cv.height = 512 * imgs.length;
      const c = cv.getContext('2d');
      imgs.forEach((im, idx) => c.drawImage(im, 0, idx * 512));
      return cv.toDataURL('image/png');
    })()`);
    console.log('Saved debug_fist_anchors.png:', saveDataUrl(combinedDbg, 'docs/preview_v2/debug_fist_anchors.png'));

    // 同步生成 3 倍放大的颈部/肩部/手部/裙摆质检特写图 /tmp/verify_no_seams_3x.png 供人工逐像素严查！
    const zoomCheck = await evalJs(`(async () => {
      const loadImg = (u) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = u; });
      const dbg = await loadImg(${JSON.stringify(combinedDbg)});
      const cv = document.createElement('canvas');
      cv.width = 1400; cv.height = 1050;
      const c = cv.getContext('2d');
      c.fillStyle = '#182238'; c.fillRect(0, 0, 1400, 1050);
      // 上排放大 Misaki Pose 1 & Pose 2；下排放大 Momo & Rin Pose 1 & Pose 2（专查用户刚才指出的脖子、肩膀、短裙、头发！）
      c.drawImage(dbg, 1 * 512 + 120, 30, 272, 460, 20,  15, 320, 500);
      c.drawImage(dbg, 2 * 512 + 120, 30, 272, 460, 360, 15, 320, 500);
      c.drawImage(dbg, 1 * 512 + 120, 512 + 30, 272, 460, 700, 15, 320, 500);
      c.drawImage(dbg, 2 * 512 + 120, 512 + 30, 272, 460, 1040, 15, 320, 500);

      c.drawImage(dbg, 1 * 512 + 120, 1024 + 30, 272, 460, 20,  535, 320, 500);
      c.drawImage(dbg, 2 * 512 + 120, 1024 + 30, 272, 460, 360, 535, 320, 500);
      c.drawImage(dbg, 1 * 512 + 120, 1536 + 30, 272, 460, 700, 535, 320, 500);
      c.drawImage(dbg, 2 * 512 + 120, 1536 + 30, 272, 460, 1040, 535, 320, 500);
      return cv.toDataURL('image/png');
    })()`);
    console.log('Saved verify_no_seams_3x.png:', saveDataUrl(zoomCheck, 'docs/preview_v2/verify_no_seams_3x.png'));

    // 更新 X 分享大图预览卡 og_card_x.jpg（采用 100% 原生无拼贴美咲跳绳立绘）
    const ogDataUrl = await evalJs(`(async () => {
      const loadImg = (u) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = u; });
      const [bgNight, misakiSheet] = await Promise.all([
        loadImg('/proj/assets/bg/stage_v2_night.jpg'),
        loadImg('/proj/assets/sprites/girl_v2.png'),
      ]);
      const meta = ${JSON.stringify(allAnchorMeta.girl)};
      function rr(c, x, y, w, h, r) {
        const rad = Math.min(r, w * 0.5, h * 0.5);
        c.beginPath();
        c.moveTo(x + rad, y); c.arcTo(x + w, y, x + w, y + h, rad);
        c.arcTo(x + w, y + h, x, y + h, rad); c.arcTo(x, y + h, x, y, rad);
        c.arcTo(x, y, x + w, y, rad); c.closePath();
      }
      const ogCv = document.createElement('canvas');
      ogCv.width = 1200; ogCv.height = 630;
      const oc = ogCv.getContext('2d');
      oc.drawImage(bgNight, 0, 180, 750, 420, 0, 0, 1200, 630);
      const lg = oc.createLinearGradient(0, 0, 860, 0);
      lg.addColorStop(0, 'rgba(10, 15, 36, 0.93)');
      lg.addColorStop(0.66, 'rgba(12, 18, 42, 0.72)');
      lg.addColorStop(1, 'rgba(12, 18, 42, 0.12)');
      oc.fillStyle = lg;
      oc.fillRect(0, 0, 1200, 630);

      const mx = 685, my = 24, mSize = 560, sc = mSize / 512;
      const pm = meta.poses[0];
      const hlx = mx + pm.pxHandL[0] * sc, hly = my + pm.pxHandL[1] * sc;
      const hrx = mx + pm.pxHandR[0] * sc, hry = my + pm.pxHandR[1] * sc;
      for (const [hx, hy, ang] of [[hlx, hly, Math.PI - 0.36], [hrx, hry, 0.36]]) {
        oc.save(); oc.translate(hx, hy); oc.rotate(ang);
        oc.fillStyle = '#FF5E42'; oc.strokeStyle = '#23192D'; oc.lineWidth = 3.5;
        rr(oc, -11, -5.5, 32, 11, 5); oc.fill(); oc.stroke();
        oc.fillStyle = '#FFFDF7'; rr(oc, 12, -4.8, 10, 9.6, 4); oc.fill(); oc.stroke();
        oc.restore();
      }
      oc.drawImage(misakiSheet, 0, 0, 512, 512, mx, my, mSize, mSize);
      oc.save();
      oc.lineCap = 'round';
      const tlx = hlx + Math.cos(Math.PI - 0.36) * 21 * sc, tly = hly + Math.sin(Math.PI - 0.36) * 21 * sc;
      const trx = hrx + Math.cos(0.36) * 21 * sc, try0 = hry + Math.sin(0.36) * 21 * sc;
      oc.strokeStyle = 'rgba(0, 245, 212, 0.34)'; oc.lineWidth = 17;
      oc.beginPath(); oc.moveTo(tlx, tly); oc.bezierCurveTo(tlx - 16, my + mSize * 1.12, trx + 16, my + mSize * 1.12, trx, try0); oc.stroke();
      oc.strokeStyle = '#FFFFFF'; oc.lineWidth = 7.5;
      oc.beginPath(); oc.moveTo(tlx, tly); oc.bezierCurveTo(tlx - 16, my + mSize * 1.12, trx + 16, my + mSize * 1.12, trx, try0); oc.stroke();
      oc.restore();
      oc.drawImage(misakiSheet, 512 * 3, 0, 512, 512, 974, 332, 238, 238);

      oc.fillStyle = '#FFD166';
      oc.font = '900 24px "Hiragino Sans","GameFont",sans-serif';
      oc.fillText('★ 球場バイト看板娘の退勤チャレンジ · RHYTHM ROPE ★', 54, 106);
      oc.font = '900 80px "Hiragino Sans","GameFont",sans-serif';
      oc.strokeStyle = '#14182E'; oc.lineWidth = 16; oc.lineJoin = 'round';
      oc.strokeText('なわとび試練 50！', 52, 220);
      oc.fillStyle = '#FFFFFF';
      oc.fillText('なわとび試練 50！', 52, 220);
      oc.font = '800 31px "Hiragino Sans","GameFont",sans-serif';
      oc.fillStyle = '#80FFEA';
      oc.fillText('連続 50 回クリアで退勤！3段階スピード試練', 56, 300);
      oc.fillStyle = '#FFB5CC';
      oc.fillText('引っかかるたび赤面ハプニング（ライフ ❤❤❤）', 56, 354);

      const btnG = oc.createLinearGradient(54, 426, 54, 522);
      btnG.addColorStop(0, '#FFB076'); btnG.addColorStop(1, '#FF583D');
      oc.fillStyle = btnG;
      rr(oc, 54, 426, 566, 96, 48); oc.fill();
      oc.strokeStyle = '#FFFDF5'; oc.lineWidth = 5;
      rr(oc, 54, 426, 566, 96, 48); oc.stroke();
      oc.fillStyle = '#FFFFFF';
      oc.font = '900 34px "Hiragino Sans","GameFont",sans-serif';
      oc.textAlign = 'center';
      oc.fillText('▶ PLAY NOW · JP / 中文 / EN', 54 + 283, 487);
      return ogCv.toDataURL('image/jpeg', 0.91);
    })()`);
    console.log('Updated og_card_x.jpg:', saveDataUrl(ogDataUrl, 'assets/ui/og_card_x.jpg'));

    fs.writeFileSync(path.join(PROJ, 'assets/sprites/hero_anchors_v2.json'), JSON.stringify(allAnchorMeta, null, 2), 'utf8');
    console.log('ZERO_SPLICE_CLEAN_ANIME_ASSETS_OK');
  } finally {
    cdp.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
