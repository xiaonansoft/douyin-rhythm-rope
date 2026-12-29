#!/usr/bin/env node
/**
 * 《节奏跳绳王 v2》日系二次元 2D 美术资产管线与每帧握拳像素级标定器 (scripts/build_v2_anime_assets.mjs)
 * ========================================================================================================
 * 1. 将 16:9 绿幕 (#00FF00) 日系二次元四态立绘进行柔和抗锯齿抠像 + 边缘去绿溢色（Despill），消除绿边；
 * 2. 按 Pose 0（站立态）锁定统一头身比缩放，生成 2048x512（4x 512x512，<=2048px 100% 符合抖音真机纹理上限）高清图集；
 * 3. 对每个角色的前 3 个持绳姿态（Pose 0 Ready / Pose 1 Jump / Pose 2 Frazzled）逐像素扫描左右手握拳中心与拳头遮罩框，
 *    自动输出 assets/sprites/hero_anchors_v2.json 与可视化核验图 docs/preview_v2/debug_fist_anchors.png；
 * 4. 生成日系二次元甲子园棒球场白昼/烟花夜景舞台 (stage_v2_day.jpg / stage_v2_night.jpg)、
 *    2D 赛璐璐风格盲盒武器图集 (weapons_v2.png) 与 X 高清大图分享卡 (og_card_x.jpg)。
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
  const dirs = [BACKUP_DIR, ARTIFACT_DIR];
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
  // 归档所有新生成的原始二次元美术稿到 tools/raw_backup/anime_v2/
  const rawMap = {
    day: findLatestFile('stadium_anime_day'),
    misaki: findLatestFile('misaki_anime_sheet'), // C位首发主角：球场打工看板娘·美咲（蓝橙棒球帽+银棕长发+条纹棒球服）
    momo: findLatestFile('momo_anime_sheet'),     // 独立角色原型2：熊猫双丸子看板娘·桃桃
  };

  for (const [k, p] of Object.entries(rawMap)) {
    if (!p) throw new Error(`Missing raw anime asset for [${k}]!`);
    const backupTarget = path.join(BACKUP_DIR, `${k}_raw${path.extname(p)}`);
    if (path.resolve(p) !== path.resolve(backupTarget)) {
      fs.copyFileSync(p, backupTarget);
    }
    rawMap[k] = backupTarget;
  }
  console.log('Raw 2D anime sources locked:', rawMap);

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
        if (u.pathname.startsWith('/raw/')) {
          const key = u.pathname.slice(5);
          fp = rawMap[key];
        } else if (u.pathname.startsWith('/proj/')) {
          fp = path.join(PROJ, decodeURIComponent(u.pathname.slice(6)));
        }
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
    await new Promise((r) => setTimeout(r, 500));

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

    // ── 1. 生成日系二次元棒球场白昼与 1:1 像素对齐夏夜花火舞台 (750x1440) ──
    const stages = await evalJs(`(async () => {
      const loadImg = (u) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = u; });
      const dayImg = await loadImg('/raw/day');

      const W = 750, H = 1440;
      const dayCv = document.createElement('canvas');
      dayCv.width = W; dayCv.height = H;
      const dc = dayCv.getContext('2d');
      const iw = dayImg.naturalWidth, ih = dayImg.naturalHeight;
      const sc = Math.max(W / iw, (H + 40) / ih);
      const dw = iw * sc, dh = ih * sc;
      // 放大保留出血位后纵向微调，使顶部 0 黑边且白粉投手圆圈中心精确落在 y ≈ 0.782 * H
      dc.drawImage(dayImg, (W - dw) * 0.5, (H - dh) * 0.5 + 16, dw, dh);

      const tgDay = dc.createLinearGradient(0, 0, 0, 270);
      tgDay.addColorStop(0, 'rgba(18, 52, 112, 0.30)');
      tgDay.addColorStop(1, 'rgba(18, 52, 112, 0)');
      dc.fillStyle = tgDay;
      dc.fillRect(0, 0, W, 270);

      // 基于同一白昼底图做 1:1 亚像素对齐的新海诚风夏夜球场调色 + 探照灯束 + 璀璨烟花（Stage 3 无缝过渡零跳帧！）
      const nightCv = document.createElement('canvas');
      nightCv.width = W; nightCv.height = H;
      const nc = nightCv.getContext('2d');
      nc.drawImage(dayCv, 0, 0);
      const im = nc.getImageData(0, 0, W, H);
      const px = im.data;
      for (let y = 0; y < H; y++) {
        const yn = y / H;
        // 上半部天空压深为暮色群青紫，下半部球场沙地保留球场聚光灯暖光圈
        const isGround = yn > 0.58;
        for (let x = 0; x < W; x++) {
          const idx = (y * W + x) * 4;
          const r = px[idx], g = px[idx + 1], b = px[idx + 2];
          if (!isGround) {
            const luma = 0.299 * r + 0.587 * g + 0.114 * b;
            // 把白云压成淡紫暮云，蓝天压成深邃星夜靛蓝
            const cloud = Math.max(0, (luma - 165) / 90);
            px[idx]     = Math.min(255, Math.round(r * 0.18 + 18 + cloud * 58));
            px[idx + 1] = Math.min(255, Math.round(g * 0.20 + 22 + cloud * 38));
            px[idx + 2] = Math.min(255, Math.round(b * 0.38 + 54 + cloud * 72));
          } else {
            // 投手圆圈中心聚光灯照明
            const dx = (x - W * 0.5) / (W * 0.48);
            const dy = (y - H * 0.77) / (H * 0.20);
            const spot = Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy) * 0.68);
            const kR = 0.36 + spot * 0.52;
            const kG = 0.34 + spot * 0.46;
            const kB = 0.46 + spot * 0.38;
            px[idx]     = Math.min(255, Math.round(r * kR));
            px[idx + 1] = Math.min(255, Math.round(g * kG));
            px[idx + 2] = Math.min(255, Math.round(b * kB + 18));
          }
        }
      }
      nc.putImageData(im, 0, 0);

      // 球场三座照明灯塔暖白光晕与探照光束
      for (const [lx, ly, rad] of [[46, 540, 110], [378, 640, 88], [732, 620, 95]]) {
        const lg = nc.createRadialGradient(lx, ly, 4, lx, ly, rad);
        lg.addColorStop(0, 'rgba(255, 250, 224, 0.92)');
        lg.addColorStop(0.35, 'rgba(255, 225, 160, 0.36)');
        lg.addColorStop(1, 'rgba(255, 210, 140, 0)');
        nc.fillStyle = lg;
        nc.beginPath(); nc.arc(lx, ly, rad, 0, Math.PI * 2); nc.fill();
      }

      // 夏夜甲子园上空二次元花火盛放（金菊 / 青蓝 / 樱粉三朵错落绽放）
      function drawAnimeFirework(cx, cy, radius, coreCol, tipCol, rays = 34) {
        const glow = nc.createRadialGradient(cx, cy, 6, cx, cy, radius * 1.1);
        glow.addColorStop(0, coreCol.replace('1)', '0.36)'));
        glow.addColorStop(1, 'rgba(0,0,0,0)');
        nc.fillStyle = glow;
        nc.beginPath(); nc.arc(cx, cy, radius * 1.1, 0, Math.PI * 2); nc.fill();

        for (let ring = 0; ring < 2; ring++) {
          const cnt = ring === 0 ? rays : Math.round(rays * 0.6);
          const rScale = ring === 0 ? 1.0 : 0.58;
          for (let i = 0; i < cnt; i++) {
            const a = (i / cnt) * Math.PI * 2 + ring * 0.11;
            const r1 = radius * rScale * (0.86 + 0.14 * Math.sin(i * 7.3));
            const x1 = cx + Math.cos(a) * r1;
            const y1 = cy + Math.sin(a) * r1 + rScale * 14;
            const rg = nc.createLinearGradient(cx, cy, x1, y1);
            rg.addColorStop(0, 'rgba(255,255,245,0.95)');
            rg.addColorStop(0.45, coreCol);
            rg.addColorStop(1, tipCol);
            nc.strokeStyle = rg;
            nc.lineWidth = ring === 0 ? 2.8 : 2.0;
            nc.lineCap = 'round';
            nc.beginPath();
            nc.moveTo(cx + Math.cos(a) * 10, cy + Math.sin(a) * 10);
            nc.quadraticCurveTo(
              cx + Math.cos(a) * r1 * 0.55,
              cy + Math.sin(a) * r1 * 0.55 - 6,
              x1, y1
            );
            nc.stroke();
            nc.fillStyle = '#FFFDF5';
            nc.beginPath(); nc.arc(x1, y1, 2.3, 0, Math.PI * 2); nc.fill();
          }
        }
      }
      drawAnimeFirework(195, 290, 155, 'rgba(255, 214, 102, 1)', 'rgba(255, 110, 155, 0.85)', 36);
      drawAnimeFirework(565, 240, 138, 'rgba(110, 242, 255, 1)', 'rgba(168, 130, 255, 0.85)', 32);
      drawAnimeFirework(405, 435, 105, 'rgba(255, 158, 205, 1)', 'rgba(255, 232, 140, 0.85)', 26);

      // 星点微光
      for (let s = 0; s < 55; s++) {
        const sx = (s * 137.5) % W;
        const sy = (s * 89.3) % 520;
        nc.fillStyle = 'rgba(255, 250, 235, ' + (0.35 + (s % 5) * 0.12) + ')';
        nc.beginPath(); nc.arc(sx, sy, 1.2 + (s % 3) * 0.6, 0, Math.PI * 2); nc.fill();
      }

      return {
        day: dayCv.toDataURL('image/jpeg', 0.88),
        night: nightCv.toDataURL('image/jpeg', 0.90),
      };
    })()`);

    console.log('Saved stage_v2_day:', saveDataUrl(stages.day, 'assets/bg/stage_v2_day.jpg'));
    console.log('Saved stage_v2_night:', saveDataUrl(stages.night, 'assets/bg/stage_v2_night.jpg'));

    // ── 2. 四位纯正日系二次元看板娘绿幕抠像 + 恒定头身比排版 + 每姿态握拳中心像素标定 ──
    // girl: 球场看板娘·美咲 (misaki 原色主场蓝橙版)
    // boy:  樱色应援娘·小葵 (misaki 客场樱花粉金限定配色，保护肤色与眼白 100% 原生赛璐璐质感)
    // panda: 熊猫看板娘·桃桃 (momo 原色国潮绯红版)
    // duck: 霓虹王牌娘·凛   (momo 赛博薄荷青紫王牌限定配色，50跳通关解锁)
    const heroConfigs = [
      { id: 'girl',  src: 'misaki', variant: 'base' },
      { id: 'boy',   src: 'misaki', variant: 'sakura_away' },
      { id: 'panda', src: 'momo',   variant: 'base' },
      { id: 'duck',  src: 'momo',   variant: 'cyber_ace' },
    ];
    const allAnchorMeta = {};
    const debugCells = [];

    for (const hcfg of heroConfigs) {
      const hid = hcfg.id;
      const res = await evalJs(`(async () => {
        const loadImg = (u) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = u; });
        const img = await loadImg('/raw/${hcfg.src}');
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

        // Step A: HSV + Excess-Green 柔和抗锯齿抠像 + 去绿溢色 (Despill)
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

          // 二次元限定款服装/发色赛璐璐分区换色（严格保护暖肤色、红晕与眼白 100% 不变！）
          if (variant !== 'base' && d[i + 3] > 0) {
            const [h, s, l] = rgbToHsl(r, g, b);
            const isSkinOrBlush = (h <= 34 || h >= 342) && l >= 0.62 && s <= 0.62;
            if (variant === 'sakura_away') {
              // 球衣/帽檐皇家蓝 (h ∈ 190..255) -> 樱莓紫红 (h ≈ 334)
              if (h >= 185 && h <= 260 && s > 0.16) {
                const [nr, ng, nb] = hslToRgb(334 + (h - 215) * 0.35, Math.min(0.88, s * 1.05), Math.min(0.92, l * 1.04));
                d[i] = nr; d[i + 1] = ng; d[i + 2] = nb;
              } else if (!isSkinOrBlush && h >= 18 && h <= 46 && s > 0.58 && l < 0.72) {
                // 橙色帽顶与护腕 -> 薄荷天青应援色 (h ≈ 174)
                const [nr, ng, nb] = hslToRgb(174, Math.min(0.82, s * 0.92), Math.min(0.86, l * 1.05));
                d[i] = nr; d[i + 1] = ng; d[i + 2] = nb;
              } else if (!isSkinOrBlush && h >= 22 && h <= 52 && s >= 0.08 && s <= 0.34 && l >= 0.30 && l <= 0.78) {
                // 银灰亚麻长发 -> 暖奶茶蜜金发色
                const [nr, ng, nb] = hslToRgb(34, Math.min(0.52, s * 1.65), Math.min(0.88, l * 1.06));
                d[i] = nr; d[i + 1] = ng; d[i + 2] = nb;
              }
            } else if (variant === 'cyber_ace') {
              // momo 绯红运动外套/球鞋 (h <= 18 or h >= 340, s > 0.35, l < 0.68) -> 赛博霓虹青 (h ≈ 178)
              if (!isSkinOrBlush && (h <= 18 || h >= 338) && s > 0.36 && l < 0.68) {
                const [nr, ng, nb] = hslToRgb(178, Math.min(0.86, s * 1.05), Math.min(0.85, l * 1.06));
                d[i] = nr; d[i + 1] = ng; d[i + 2] = nb;
              } else if (h >= 200 && h <= 260 && s > 0.14) {
                // 深海军蓝百褶裙 -> 霓虹紫罗兰百褶裙
                const [nr, ng, nb] = hslToRgb(268, Math.min(0.65, s * 1.45), Math.min(0.75, l * 1.15));
                d[i] = nr; d[i + 1] = ng; d[i + 2] = nb;
              } else if (!isSkinOrBlush && h >= 10 && h <= 45 && s <= 0.32 && l >= 0.16 && l <= 0.50) {
                // 深棕黑发 -> 银紫狼尾潮色
                const [nr, ng, nb] = hslToRgb(252, 0.24, Math.min(0.78, l * 1.42));
                d[i] = nr; d[i + 1] = ng; d[i + 2] = nb;
              }
            }
          }
        }

        // Step B: 清除孤立 1~2px JPEG 绿幕噪点
        const alphaCopy = new Uint8Array(W * H);
        for (let p = 0; p < W * H; p++) alphaCopy[p] = d[p * 4 + 3];
        for (let y = 1; y < H - 1; y++) {
          for (let x = 1; x < W - 1; x++) {
            const p = y * W + x;
            if (alphaCopy[p] === 0) continue;
            let nb = 0;
            for (let dy = -1; dy <= 1; dy++) {
              for (let dx = -1; dx <= 1; dx++) {
                if ((dx || dy) && alphaCopy[(y + dy) * W + (x + dx)] > 40) nb++;
              }
            }
            if (nb <= 1) d[p * 4 + 3] = 0;
          }
        }
        sc.putImageData(imData, 0, 0);

        // Step C: 按纵向投影寻找 4 个姿态之间的 3 条空白分割线
        const colCnt = new Int32Array(W);
        for (let x = 0; x < W; x++) {
          let cnt = 0;
          for (let y = 0; y < H; y++) {
            if (d[(y * W + x) * 4 + 3] > 32) cnt++;
          }
          colCnt[x] = cnt;
        }
        // 在 [0.18..0.32], [0.42..0.58], [0.66..0.82] 三个区间找最干净的谷底作为分割线
        function findSplit(x0, x1) {
          let bestX = Math.round((x0 + x1) * 0.5), bestVal = 1e9;
          // 优先找最宽的零像素空白带中心
          let runStart = -1, bestRunLen = 0, bestRunMid = bestX;
          for (let x = x0; x <= x1; x++) {
            if (colCnt[x] <= 1) {
              if (runStart < 0) runStart = x;
              const len = x - runStart + 1;
              if (len > bestRunLen) { bestRunLen = len; bestRunMid = Math.round((runStart + x) * 0.5); }
            } else {
              runStart = -1;
            }
            if (colCnt[x] < bestVal) { bestVal = colCnt[x]; bestX = x; }
          }
          return bestRunLen >= 4 ? bestRunMid : bestX;
        }
        const s1 = findSplit(Math.round(W * 0.17), Math.round(W * 0.34));
        const s2 = findSplit(Math.round(W * 0.41), Math.round(W * 0.59));
        const s3 = findSplit(Math.round(W * 0.65), Math.round(W * 0.84));
        const ranges = [[0, s1], [s1 + 1, s2], [s2 + 1, s3], [s3 + 1, W - 1]];

        function measureBox(xA, xB) {
          let minX = xB, maxX = xA, minY = H - 1, maxY = 0, count = 0;
          for (let y = 0; y < H; y++) {
            for (let x = xA; x <= xB; x++) {
              if (d[(y * W + x) * 4 + 3] > 36) {
                if (x < minX) minX = x;
                if (x > maxX) maxX = x;
                if (y < minY) minY = y;
                if (y > maxY) maxY = y;
                count++;
              }
            }
          }
          // 头部/躯干上半部水平中轴（保证坐姿劈腿时头部与上半身依然居中不偏！）
          const headY1 = minY + Math.round((maxY - minY) * 0.36);
          let hSumX = 0, hCnt = 0;
          for (let y = minY; y <= headY1; y++) {
            for (let x = minX; x <= maxX; x++) {
              if (d[(y * W + x) * 4 + 3] > 80) { hSumX += x; hCnt++; }
            }
          }
          const torsoCX = hCnt > 20 ? (hSumX / hCnt) : ((minX + maxX) * 0.5);
          return { minX, maxX, minY, maxY, w: maxX - minX + 1, h: maxY - minY + 1, torsoCX, count };
        }

        const boxes = ranges.map(([a, b]) => measureBox(a, b));

        // Step D: 生成 2048x512 四态高清图集（单格 512x512，按 Pose 0 锁定恒定头身比！）
        const CELL = 512;
        const FOOT_RATIO = 0.940;
        const footY = Math.round(CELL * FOOT_RATIO); // 481px
        const baseScale = (CELL * 0.885) / boxes[0].h; // Pose 0 站立身高占 453px，顶留 ~28px，底留 31px

        const outCv = document.createElement('canvas');
        outCv.width = CELL * 4;
        outCv.height = CELL;
        const oc = outCv.getContext('2d');
        oc.imageSmoothingEnabled = true;
        oc.imageSmoothingQuality = 'high';

        const cellMargins = [];
        for (let p = 0; p < 4; p++) {
          const bx = boxes[p];
          let scPose = baseScale;
          // 防溢出保护：确保左右至少留 12px，顶部至少留 12px
          if (bx.w * scPose > CELL - 24) scPose = (CELL - 24) / bx.w;
          if (bx.h * scPose > footY - 12) scPose = (footY - 12) / bx.h;

          const dw = bx.w * scPose;
          const dh = bx.h * scPose;
          // 以躯干中轴对齐 CELL/2，若侧边超出则微收进安全边距
          let dx = CELL * 0.5 - (bx.torsoCX - bx.minX) * scPose;
          if (dx < 12) dx = 12;
          if (dx + dw > CELL - 12) dx = CELL - 12 - dw;

          // Pose 1 (屈膝跳跃态)：保持与 Pose 0 一致的头身比，收腿离地约 10px，配合引擎抛物线零头大畸变
          const liftPx = (p === 1 && dh < boxes[0].h * baseScale * 0.97) ? 10 : 0;
          const dy = footY - liftPx - dh;

          oc.drawImage(srcCv, bx.minX, bx.minY, bx.w, bx.h, p * CELL + dx, dy, dw, dh);
          cellMargins.push({
            pose: p,
            left: Math.round(dx),
            right: Math.round(CELL - (dx + dw)),
            top: Math.round(dy),
            bottom: Math.round(CELL - (dy + dh)),
          });
        }

        // Step E: 在已排版的 512x512 单元格上，对 Pose 0 / 1 / 2 逐像素扫描左右手握拳精确中心！
        const outData = oc.getImageData(0, 0, CELL * 4, CELL).data;
        function isWarmSkin(r, g, b, a) {
          if (a < 150) return false;
          // 二次元角色肤色特征：暖白/蜜桃粉，R > G >= B-8，且不是纯白球衣（R-B >= 16）也不是高饱和橙色护腕（R-B < 95）
          return r >= 190 && g >= 145 && b >= 120 && r > g && (r - b) >= 16 && (r - b) <= 95 && (r - g) >= 8 && (r - g) <= 58;
        }

        const posesAnchors = [];
        for (let p = 0; p < 3; p++) {
          const xOff = p * CELL;
          const yScan0 = Math.round(CELL * 0.25);
          const yScan1 = Math.round(CELL * 0.66);

          // 先找该高度带左右最外侧的不透明边界 minX / maxX
          let armMinX = CELL - 1, armMaxX = 0;
          for (let y = yScan0; y <= yScan1; y++) {
            for (let x = 8; x < CELL - 8; x++) {
              const a = outData[(y * CELL * 4 + (xOff + x)) * 4 + 3];
              if (a > 120) {
                if (x < armMinX) armMinX = x;
                if (x > armMaxX) armMaxX = x;
              }
            }
          }

          // 在左外侧 [armMinX, armMinX + 54] 与右外侧 [armMaxX - 54, armMaxX] 内定位握拳肤色质心！
          function findFistCentroid(xStart, xEnd, isLeft) {
            let sx = 0, sy = 0, sw = 0;
            for (let y = yScan0; y <= yScan1; y++) {
              for (let x = Math.max(4, xStart); x <= Math.min(CELL - 5, xEnd); x++) {
                const idx = (y * CELL * 4 + (xOff + x)) * 4;
                const r = outData[idx], g = outData[idx + 1], b = outData[idx + 2], a = outData[idx + 3];
                if (isWarmSkin(r, g, b, a)) {
                  // 越靠外侧的拳头手指像素权重越高，避开内侧小臂皮肤
                  const edgeBias = isLeft ? (1 + (xEnd - x) * 0.05) : (1 + (x - xStart) * 0.05);
                  sx += x * edgeBias;
                  sy += y * edgeBias;
                  sw += edgeBias;
                }
              }
            }
            if (sw > 25) {
              return { cx: sx / sw, cy: sy / sw, mode: 'skin' };
            }
            // 兜底：取最外侧 32px 不透明像素团质心
            const fb0 = isLeft ? armMinX : (armMaxX - 32);
            const fb1 = isLeft ? (armMinX + 32) : armMaxX;
            let ox = 0, oy = 0, ocnt = 0;
            for (let y = yScan0; y <= yScan1; y++) {
              for (let x = Math.max(4, fb0); x <= Math.min(CELL - 5, fb1); x++) {
                const a = outData[(y * CELL * 4 + (xOff + x)) * 4 + 3];
                if (a > 140) { ox += x; oy += y; ocnt++; }
              }
            }
            return { cx: ocnt ? ox / ocnt : (isLeft ? 135 : 377), cy: ocnt ? oy / ocnt : 275, mode: 'opaque' };
          }

          const leftFist = findFistCentroid(armMinX, armMinX + 24, true);
          const rightFist = findFistCentroid(armMaxX - 24, armMaxX, false);

          // 转化为相对角色脚底原点 (CELL*0.5, footY) 且除以 CELL 的归一化锚点：
          // worldX = heroX + wristX * heroDrawSize * sx
          // worldY = footWorldY - wristY * heroDrawSize * sy
          // 同时保存源图集内拳头 38x38 局部遮罩框（供引擎把手指盖在跳绳手柄握把之上！）
          posesAnchors.push({
            wristLX: Number(((leftFist.cx - CELL * 0.5) / CELL).toFixed(4)),
            wristLY: Number(((footY - leftFist.cy) / CELL).toFixed(4)),
            wristRX: Number(((rightFist.cx - CELL * 0.5) / CELL).toFixed(4)),
            wristRY: Number(((footY - rightFist.cy) / CELL).toFixed(4)),
            pxL: [Math.round(leftFist.cx), Math.round(leftFist.cy)],
            pxR: [Math.round(rightFist.cx), Math.round(rightFist.cy)],
            modeL: leftFist.mode,
            modeR: rightFist.mode,
          });
        }

        // 生成带红色十字准星 + 手柄穿拳预览的诊断核验单行条
        const dbgCv = document.createElement('canvas');
        dbgCv.width = CELL * 4;
        dbgCv.height = CELL;
        const dc = dbgCv.getContext('2d');
        dc.fillStyle = '#182238';
        dc.fillRect(0, 0, dbgCv.width, dbgCv.height);
        dc.drawImage(outCv, 0, 0);
        // 画脚底基线
        dc.strokeStyle = 'rgba(0, 245, 212, 0.45)';
        dc.lineWidth = 2;
        dc.beginPath(); dc.moveTo(0, footY); dc.lineTo(CELL * 4, footY); dc.stroke();
        for (let p = 0; p < 3; p++) {
          const pa = posesAnchors[p];
          for (const [fx, fy] of [[p * CELL + pa.pxL[0], pa.pxL[1]], [p * CELL + pa.pxR[0], pa.pxR[1]]]) {
            dc.strokeStyle = '#FF2E63';
            dc.lineWidth = 3;
            dc.beginPath(); dc.arc(fx, fy, 15, 0, Math.PI * 2); dc.stroke();
            dc.beginPath(); dc.moveTo(fx - 22, fy); dc.lineTo(fx + 22, fy); dc.moveTo(fx, fy - 22); dc.lineTo(fx, fy + 22); dc.stroke();
          }
        }

        return {
          png: outCv.toDataURL('image/png'),
          dbgPng: dbgCv.toDataURL('image/png'),
          meta: {
            cellSize: CELL,
            cols: 4,
            footRatio: FOOT_RATIO,
            fistPatchRatio: Number((38 / CELL).toFixed(4)),
            poses: posesAnchors,
            margins: cellMargins,
          },
        };
      })()`);

      console.log(`Saved ${hid}_v2.png:`, saveDataUrl(res.png, `assets/sprites/${hid}_v2.png`));
      fs.writeFileSync(
        path.join(PROJ, `assets/sprites/${hid}_v2.json`),
        JSON.stringify(res.meta, null, 2),
        'utf8'
      );
      allAnchorMeta[hid] = res.meta;
      debugCells.push(res.dbgPng);
      console.log(`  [${hid}] fist anchors:`, JSON.stringify(res.meta.poses));
    }

    // 合成 4x4 全角色握拳锚点总核验大图 docs/preview_v2/debug_fist_anchors.png
    const combinedDbg = await evalJs(`(async () => {
      const urls = ${JSON.stringify(debugCells)};
      const imgs = await Promise.all(urls.map((u) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = u; })));
      const cv = document.createElement('canvas');
      cv.width = 2048; cv.height = 512 * imgs.length;
      const c = cv.getContext('2d');
      imgs.forEach((im, idx) => c.drawImage(im, 0, idx * 512));
      return cv.toDataURL('image/png');
    })()`);
    console.log('Saved debug_fist_anchors.png:', saveDataUrl(combinedDbg, 'docs/preview_v2/debug_fist_anchors.png'));

    // ── 3. 生成日系二次元赛璐璐风格武器盲盒图集 (weapons_v2.png, 1280x256) & X 大图预览卡 (og_card_x.jpg, 1200x630) ──
    const uiAssets = await evalJs(`(async () => {
      const loadImg = (u) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = u; });
      const [bgNight, misakiSheet] = await Promise.all([
        loadImg('/proj/assets/bg/stage_v2_night.jpg'),
        loadImg('/proj/assets/sprites/girl_v2.png'),
      ]);

      function rr(c, x, y, w, h, r) {
        const rad = Math.min(r, w * 0.5, h * 0.5);
        c.beginPath();
        c.moveTo(x + rad, y); c.arcTo(x + w, y, x + w, y + h, rad);
        c.arcTo(x + w, y + h, x, y + h, rad); c.arcTo(x, y + h, x, y, rad);
        c.arcTo(x, y, x + w, y, rad); c.closePath();
      }

      // 赛璐璐日系动漫描边风 5 大盲盒武器图标
      const wCv = document.createElement('canvas');
      wCv.width = 1280; wCv.height = 256;
      const wc = wCv.getContext('2d');
      const outline = '#23192D';

      function drawBadgeBg(cx, cy, col1, col2) {
        const g = wc.createRadialGradient(cx, cy, 18, cx, cy, 108);
        g.addColorStop(0, col1); g.addColorStop(1, col2);
        wc.fillStyle = g;
        wc.beginPath(); wc.arc(cx, cy, 104, 0, Math.PI * 2); wc.fill();
        wc.strokeStyle = '#FFFDF7'; wc.lineWidth = 5;
        wc.beginPath(); wc.arc(cx, cy, 98, 0, Math.PI * 2); wc.stroke();
        wc.strokeStyle = outline; wc.lineWidth = 5;
        wc.beginPath(); wc.arc(cx, cy, 103, 0, Math.PI * 2); wc.stroke();
      }

      // 0: 竞速跳绳
      drawBadgeBg(128, 128, '#FFF4E6', '#FFD0B5');
      wc.strokeStyle = outline; wc.lineWidth = 18; wc.lineCap = 'round';
      wc.beginPath(); wc.arc(128, 122, 56, Math.PI * 0.95, Math.PI * 0.05, false); wc.stroke();
      wc.strokeStyle = '#FFFFFF'; wc.lineWidth = 10;
      wc.beginPath(); wc.arc(128, 122, 56, Math.PI * 0.95, Math.PI * 0.05, false); wc.stroke();
      for (const [hx, ang] of [[72, 0.25], [184, -0.25]]) {
        wc.save(); wc.translate(hx, 146); wc.rotate(ang);
        wc.fillStyle = '#FF5E42'; wc.strokeStyle = outline; wc.lineWidth = 5;
        rr(wc, -13, -30, 26, 58, 11); wc.fill(); wc.stroke();
        wc.fillStyle = '#FFF7EA'; rr(wc, -10, -26, 20, 16, 6); wc.fill();
        wc.restore();
      }

      // 1: 山东大葱（日系动漫高光大长葱）
      drawBadgeBg(384, 128, '#F2FFE9', '#B5F2C2');
      wc.save(); wc.translate(384, 132); wc.rotate(-0.48);
      // 双分叉翠绿葱叶
      wc.strokeStyle = outline; wc.lineWidth = 24; wc.lineCap = 'round';
      wc.beginPath(); wc.moveTo(-46, 36); wc.quadraticCurveTo(0, -10, 46, -54); wc.stroke();
      wc.beginPath(); wc.moveTo(6, -6); wc.quadraticCurveTo(42, -8, 66, -24); wc.stroke();
      wc.strokeStyle = '#38C958'; wc.lineWidth = 15;
      wc.beginPath(); wc.moveTo(-10, 6); wc.quadraticCurveTo(18, -22, 46, -54); wc.stroke();
      wc.beginPath(); wc.moveTo(6, -6); wc.quadraticCurveTo(42, -8, 66, -24); wc.stroke();
      // 莹白葱白茎段
      wc.strokeStyle = '#FFFDF7'; wc.lineWidth = 16;
      wc.beginPath(); wc.moveTo(-54, 44); wc.quadraticCurveTo(-24, 20, 0, -2); wc.stroke();
      // 葱须
      wc.strokeStyle = outline; wc.lineWidth = 3;
      for (const d of [-7, 0, 7]) { wc.beginPath(); wc.moveTo(-58, 48 + d * 0.5); wc.lineTo(-72, 58 + d); wc.stroke(); }
      wc.restore();

      // 2: 手打拉面碗与竹筷挑面
      drawBadgeBg(640, 128, '#FFF8E1', '#FFD782');
      // 挑起的金黄面条弧
      wc.strokeStyle = outline; wc.lineWidth = 18;
      wc.beginPath(); wc.moveTo(596, 128); wc.quadraticCurveTo(640, 52, 684, 128); wc.stroke();
      wc.strokeStyle = '#FFC93C'; wc.lineWidth = 11;
      wc.beginPath(); wc.moveTo(596, 128); wc.quadraticCurveTo(640, 52, 684, 128); wc.stroke();
      // 红筷
      wc.strokeStyle = outline; wc.lineWidth = 9;
      wc.beginPath(); wc.moveTo(576, 76); wc.lineTo(664, 64); wc.stroke();
      wc.strokeStyle = '#D93829'; wc.lineWidth = 5;
      wc.beginPath(); wc.moveTo(576, 76); wc.lineTo(664, 64); wc.stroke();
      // 日式红白拉面碗
      wc.fillStyle = '#E63946'; wc.strokeStyle = outline; wc.lineWidth = 5.5;
      wc.beginPath(); wc.arc(640, 134, 58, 0, Math.PI, false); wc.closePath(); wc.fill(); wc.stroke();
      wc.fillStyle = '#FFFDF7'; rr(wc, 580, 126, 120, 14, 7); wc.fill(); wc.stroke();
      wc.fillStyle = '#B82935'; rr(wc, 616, 188, 48, 12, 5); wc.fill(); wc.stroke();

      // 3: 120W 疾风快充线
      drawBadgeBg(896, 128, '#FFF0F8', '#FFB8DC');
      wc.strokeStyle = outline; wc.lineWidth = 20;
      wc.beginPath(); wc.arc(896, 126, 54, Math.PI * 0.9, Math.PI * 0.1, false); wc.stroke();
      wc.strokeStyle = '#FF4D94'; wc.lineWidth = 12;
      wc.beginPath(); wc.arc(896, 126, 54, Math.PI * 0.9, Math.PI * 0.1, false); wc.stroke();
      for (const hx of [844, 948]) {
        wc.fillStyle = '#F8FAFC'; wc.strokeStyle = outline; wc.lineWidth = 5;
        rr(wc, hx - 16, 128, 32, 42, 9); wc.fill(); wc.stroke();
        wc.fillStyle = '#94A3B8'; rr(wc, hx - 9, 170, 18, 14, 3); wc.fill(); wc.stroke();
        wc.fillStyle = '#FFD166';
        wc.beginPath(); wc.moveTo(hx + 3, 136); wc.lineTo(hx - 6, 150); wc.lineTo(hx + 1, 150); wc.lineTo(hx - 3, 163); wc.lineTo(hx + 7, 148); wc.lineTo(hx, 148); wc.closePath(); wc.fill();
      }

      // 4: 赛博等离子光剑
      drawBadgeBg(1152, 128, '#E6FBFF', '#8EEBFF');
      wc.strokeStyle = 'rgba(0, 229, 255, 0.45)'; wc.lineWidth = 28;
      wc.beginPath(); wc.arc(1152, 122, 56, Math.PI * 0.92, Math.PI * 0.08, false); wc.stroke();
      wc.strokeStyle = '#0088CC'; wc.lineWidth = 16;
      wc.beginPath(); wc.arc(1152, 122, 56, Math.PI * 0.92, Math.PI * 0.08, false); wc.stroke();
      wc.strokeStyle = '#E8FFFF'; wc.lineWidth = 8;
      wc.beginPath(); wc.arc(1152, 122, 56, Math.PI * 0.92, Math.PI * 0.08, false); wc.stroke();
      for (const hx of [1098, 1206]) {
        wc.fillStyle = '#334155'; wc.strokeStyle = outline; wc.lineWidth = 5;
        rr(wc, hx - 13, 130, 26, 52, 7); wc.fill(); wc.stroke();
        wc.fillStyle = '#00F5D4'; wc.fillRect(hx - 9, 142, 18, 6); wc.fillRect(hx - 9, 156, 18, 6);
      }

      // X (Twitter) summary_large_image 1200x630 日系二次元甲子园看板娘大图预览卡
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

      // 右侧放日系二次元棒球看板娘美咲（元气持绳主立绘 + 手中握柄与荧光跳绳 + 右下委屈坐地小彩蛋）
      const mx = 685, my = 26, mSize = 555;
      oc.drawImage(misakiSheet, 0, 0, 512, 512, mx, my, mSize, mSize);
      // 在美咲双拳处画出手柄与跳绳弧线，一眼看懂跳绳挑战
      const flx = mx + mSize * (0.5 - 0.160), fly = my + mSize * (0.940 - 0.598);
      const frx = mx + mSize * (0.5 + 0.151), fry = my + mSize * (0.940 - 0.601);
      oc.save();
      oc.lineCap = 'round';
      oc.strokeStyle = 'rgba(0, 245, 212, 0.34)'; oc.lineWidth = 18;
      oc.beginPath(); oc.moveTo(flx - 14, fly + 6); oc.bezierCurveTo(flx - 24, my + mSize * 0.98, frx + 24, my + mSize * 0.98, frx + 14, fry + 6); oc.stroke();
      oc.strokeStyle = '#FFFFFF'; oc.lineWidth = 8;
      oc.beginPath(); oc.moveTo(flx - 14, fly + 6); oc.bezierCurveTo(flx - 24, my + mSize * 0.98, frx + 24, my + mSize * 0.98, frx + 14, fry + 6); oc.stroke();
      for (const [hx, hy, ang] of [[flx, fly, 2.65], [frx, fry, 0.49]]) {
        oc.save(); oc.translate(hx, hy); oc.rotate(ang);
        oc.fillStyle = '#FF5E42'; oc.strokeStyle = '#23192D'; oc.lineWidth = 3.5;
        rr(oc, -8, -6, 26, 12, 5); oc.fill(); oc.stroke();
        oc.restore();
      }
      oc.restore();
      oc.drawImage(misakiSheet, 512 * 3, 0, 512, 512, 972, 332, 240, 240);

      // 左侧日文 X 爆款视觉排版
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

      // CTA 按钮胶囊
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

      return {
        weapons: wCv.toDataURL('image/png'),
        og: ogCv.toDataURL('image/jpeg', 0.91),
      };
    })()`);

    console.log('Saved weapons_v2.png:', saveDataUrl(uiAssets.weapons, 'assets/ui/weapons_v2.png'));
    console.log('Saved og_card_x.jpg:', saveDataUrl(uiAssets.og, 'assets/ui/og_card_x.jpg'));

    fs.writeFileSync(
      path.join(PROJ, 'assets/sprites/hero_anchors_v2.json'),
      JSON.stringify(allAnchorMeta, null, 2),
      'utf8'
    );
    console.log('ALL_2D_ANIME_ASSETS_BUILT_OK');
  } finally {
    cdp.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
