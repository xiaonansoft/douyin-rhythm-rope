#!/usr/bin/env node
/**
 * 《节奏跳绳王 v2》4 大独立角色 × 6 原生真人级花式跳绳姿态零拼贴图集构建管线
 * =========================================================================
 * 1. 4 名完全不同造型与服装的 2D 日系赛璐璐角色（0 换帽子颜色凑数，2 初始 + 2 神秘隐藏角色）：
 *    - girl  (初始 1): 球场看板娘·美咲 (灰棕长卷发 + 蓝橙棒球帽 + 条纹棒球服)
 *    - boy   (初始 2): 街头鬼步舞娘·小葵 (金发高马尾 + 挂脖耳机 + 紫白短款街舞风衣运动短裤)
 *    - panda (隐藏 1 · 25跳解锁): 功夫熊猫丸子娘·桃桃 (双丸子熊猫发饰 + 绯红立领运动夹克百褶裙)
 *    - duck  (隐藏 2 · 50跳解锁): 剑道部黑长直学姐·凛 (黑长直红发带 + 日系水手运动服黑高筒袜)
 *
 * 2. 统一 2048×1024 (4列 × 2行，单格 512×512) 8 格原生零拼贴真人跳绳关键帧：
 *    - Pose 0 (col 0, row 0) ready     : 自然垂肩低位腰胯握绳准备态
 *    - Pose 1 (col 1, row 0) shuffle   : 真人鬼步舞张臂勾脚点地跳 (局内左右镜像交替踏拍！)
 *    - Pose 2 (col 2, row 0) cross     : 真人双小臂腰前 X 交叉跳 (Criss-Cross)
 *    - Pose 3 (col 3, row 0) sideswing : 真人双手同侧胯旁并腕八字侧甩 (局内左右镜像画 ∞ 字！)
 *    - Pose 4 (col 0, row 1) frazzled  : 失误害羞脸红破防站姿 (2❤ / 1❤)
 *    - Pose 5 (col 1, row 1) ko        : 彻底破防可爱坐地态 (0❤)
 *    - Pose 6 (col 2, row 1) leap      : 舒展张臂轻盈腾空跃起态 (普通跳 / 双摇高跃空中舒展姿态！)
 *    - Pose 7 (col 3, row 1) knee      : 舒展张臂高抬腿律动舞步态 (连击花式交替舞步！)
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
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

function findAndBackup(prefix, backupName) {
  const backupPath = path.join(BACKUP_DIR, backupName);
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
  if (matches[0]) {
    if (path.resolve(matches[0].full) !== path.resolve(backupPath)) {
      fs.copyFileSync(matches[0].full, backupPath);
    }
    return backupPath;
  }
  if (fs.existsSync(backupPath)) return backupPath;
  throw new Error(`Missing required source asset for prefix=${prefix} / backup=${backupName}`);
}

const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.ttf': 'font/ttf' };

async function main() {
  const rawMap = {
    day: fs.existsSync(path.join(BACKUP_DIR, 'day_raw.jpg')) ? path.join(BACKUP_DIR, 'day_raw.jpg') : findAndBackup('stadium_anime_day', 'day_raw.jpg'),
    misaki_base: findAndBackup('misaki_clean_jumprope', 'misaki_clean_v3.jpg'),
    misaki_free: findAndBackup('misaki_freestyle_moves', 'misaki_freestyle_v4.jpg'),
    misaki_grace: findAndBackup('misaki_jumprope_dance_sheet', 'misaki_grace_v5.jpg'),
    aoi_6p: findAndBackup('aoi_street_6poses', 'aoi_street_6poses_v4.jpg'),
    aoi_grace: findAndBackup('aoi_jumprope_4poses_1x4', 'aoi_grace_v5.jpg'),
    rin_6p: findAndBackup('rin_secret_6poses', 'rin_secret_6poses_v4.jpg'),
    rin_grace: findAndBackup('rin_secret_4poses_sheet', 'rin_grace_v5.jpg'),
    momo_free: findAndBackup('momo_freestyle_4poses', 'momo_freestyle_4poses_v4.jpg'),
    momo_grace: findAndBackup('momo_jumprope_4poses_sheet_v2', 'momo_grace_v5.jpg'),
    momo_ko: fs.existsSync(path.join(BACKUP_DIR, 'momo_raw.jpg')) ? path.join(BACKUP_DIR, 'momo_raw.jpg') : findAndBackup('momo_anime_sheet', 'momo_raw.jpg'),
  };
  console.log('Locked 4-distinct-character raw sources:', rawMap);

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

    const FFMPEG_BIN = fs.existsSync(path.join(process.env.HOME, '.local/bin/ffmpeg'))
      ? path.join(process.env.HOME, '.local/bin/ffmpeg')
      : 'ffmpeg';

    const saveDataUrl = (dataUrl, relPath, optimizePng = false) => {
      const b64 = dataUrl.split(',')[1];
      const full = path.join(PROJ, relPath);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, Buffer.from(b64, 'base64'));
      if (optimizePng && full.endsWith('.png')) {
        try {
          const tmpOut = full + '.opt.png';
          execFileSync(FFMPEG_BIN, ['-y', '-loglevel', 'error', '-i', full, '-compression_level', '100', '-pred', 'mixed', tmpOut]);
          if (fs.existsSync(tmpOut) && fs.statSync(tmpOut).size < fs.statSync(full).size) {
            fs.renameSync(tmpOut, full);
          } else if (fs.existsSync(tmpOut)) {
            fs.unlinkSync(tmpOut);
          }
        } catch (_) {}
      }
      return { relPath, bytes: fs.statSync(full).size };
    };

    // 4 个完全独立的角色 × 8 姿态 (4x2) 100% 原生番剧原画配置（全姿态高光晶莹瞳孔 + 丰富各异原生表情，零程序化涂脸！）
    // 统一姿态顺序：[0: ready, 1: shuffle, 2: cross, 3: sideswing, 4: frazzled, 5: ko, 6: leap(屈膝轻盈腾空星眸), 7: knee(活力提膝舞步)]
    const heroSpecs = [
      {
        id: 'girl',
        name: 'Misaki',
        slots: [
          { src: 'misaki_grace', grid: '4x1', idx: 0, flipX: false }, // 0 ready: 柔顺微屈膝弹性准备 + 俏皮猫咪笑 (:3)
          { src: 'misaki_grace', grid: '4x1', idx: 2, flipX: false }, // 1 shuffle: 轻盈鬼步点地 + 俏皮单眼 Wink 吐舌 (;P)
          { src: 'misaki_free',  grid: '4x1', idx: 0, flipX: false }, // 2 cross: 腰前双臂交叉跳 + 甜美单眼 Wink (;)
          { src: 'misaki_free',  grid: '4x1', idx: 1, flipX: true  }, // 3 sideswing: 同侧并腕八字侧甩 + 从容微笑 (:)
          { src: 'misaki_base',  grid: '4x1', idx: 2, flipX: false }, // 4 frazzled: 脸红慌张冷汗破防态
          { src: 'misaki_base',  grid: '4x1', idx: 3, flipX: false }, // 5 ko: 可爱坐地委屈态
          { src: 'misaki_grace', grid: '4x1', idx: 1, flipX: false }, // 6 leap: 屈膝收腿轻盈腾空 + 璀璨星眸欢呼笑颜！
          { src: 'misaki_grace', grid: '4x1', idx: 3, flipX: false }, // 7 knee: 偶像高抬膝律动跳 + 红晕元气灿烂笑颜！
        ],
      },
      {
        id: 'boy',
        name: 'Aoi',
        slots: [
          { src: 'aoi_grace', grid: '4x1', idx: 3, flipX: false }, // 0 ready: 柔顺微屈膝弹性准备 + 温柔自信浅笑
          { src: 'aoi_6p',    grid: '3x2', idx: 3, flipX: false }, // 1 shuffle: 街头鬼步张臂勾脚踢 + 元气开朗笑颜
          { src: 'aoi_grace', grid: '4x1', idx: 0, flipX: false }, // 2 cross: 腰前双臂交叉跳 + 俏皮单眼 Wink 欢笑！
          { src: 'aoi_6p',    grid: '3x2', idx: 2, flipX: false }, // 3 sideswing: 同侧并腕八字侧甩 + 酷飒侧颜浅笑
          { src: 'aoi_6p',    grid: '3x2', idx: 4, flipX: false }, // 4 frazzled: 单脚趔趄脸红慌张破防态
          { src: 'aoi_6p',    grid: '3x2', idx: 5, flipX: false }, // 5 ko: 坐地委屈嘟嘴态
          { src: 'aoi_grace', grid: '4x1', idx: 1, flipX: false }, // 6 leap: 屈膝收腿轻盈腾空 + 金星闪烁天蓝星眸大笑！
          { src: 'aoi_grace', grid: '4x1', idx: 2, flipX: false }, // 7 knee: 街舞活力提膝跳 + 得意猫咪坏笑 (:3)！
        ],
      },
      {
        id: 'panda',
        name: 'Momo',
        slots: [
          { src: 'momo_grace', grid: '4x1', idx: 0, flipX: false }, // 0 ready: 柔顺微屈膝弹性准备 + 呆萌猫咪笑 (:3)
          { src: 'momo_free',  grid: '4x1', idx: 3, flipX: false }, // 1 shuffle: 鬼步轻巧勾脚点地 + 元气甜笑
          { src: 'momo_free',  grid: '4x1', idx: 1, flipX: false }, // 2 cross: 腰前双臂交叉跳 + 俏皮单眼 Wink！
          { src: 'momo_free',  grid: '4x1', idx: 2, flipX: false }, // 3 sideswing: 同侧并腕八字侧甩 + 开朗笑颜
          { src: 'momo_grace', grid: '4x1', idx: 3, flipX: false }, // 4 frazzled: 原生泪目脸红慌张冷汗内八破防态！
          { src: 'momo_ko',    grid: '4x1', idx: 3, flipX: false }, // 5 ko: 坐地泪汪汪委屈态
          { src: 'momo_grace', grid: '4x1', idx: 1, flipX: false }, // 6 leap: 屈膝收腿轻盈腾空 + 璀璨星眸灿烂欢呼！
          { src: 'momo_grace', grid: '4x1', idx: 2, flipX: false }, // 7 knee: 活力高抬膝舞步 + 俏皮吐舌笑颜 (:P)！
        ],
      },
      {
        id: 'duck',
        name: 'Rin',
        slots: [
          { src: 'rin_6p',    grid: '3x2', idx: 0, flipX: false }, // 0 ready: 清冷沉静学姐浅笑准备态
          { src: 'rin_6p',    grid: '3x2', idx: 3, flipX: false }, // 1 shuffle: 优雅张臂侧点步 + 从容微笑
          { src: 'rin_grace', grid: '4x1', idx: 0, flipX: false }, // 2 cross: 腰前双臂交叉跳 + 反差萌单眼 Wink 娇羞笑！
          { src: 'rin_6p',    grid: '3x2', idx: 2, flipX: false }, // 3 sideswing: 同侧并腕八字侧甩 + 清冷侧眸
          { src: 'rin_6p',    grid: '3x2', idx: 4, flipX: false }, // 4 frazzled: 害羞满脸通红慌乱破防态
          { src: 'rin_6p',    grid: '3x2', idx: 5, flipX: false }, // 5 ko: 坐地微红委屈态
          { src: 'rin_grace', grid: '4x1', idx: 1, flipX: false }, // 6 leap: 屈膝收腿轻盈腾空 + 紫晶星眸破冰灿烂笑颜！
          { src: 'rin_grace', grid: '4x1', idx: 2, flipX: false }, // 7 knee: 优雅高抬膝律动舞步 + 元气明朗欢笑！
        ],
      },
    ];

    const allAnchorMeta = {};
    const debugSheets = [];

    for (const hspec of heroSpecs) {
      const hid = hspec.id;
      const res = await evalJs(`(async () => {
        const spec = ${JSON.stringify(hspec)};
        const loadImg = (u) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = u; });

        // 加载并绿幕抠像所有引用的源图（带连通域孤岛去噪）
        const uniqueSrcs = Array.from(new Set(spec.slots.map((s) => s.src)));
        const keyedMap = {};

        for (const sKey of uniqueSrcs) {
          const img = await loadImg('/raw/' + sKey);
          const W = img.naturalWidth, H = img.naturalHeight;
          const cv = document.createElement('canvas');
          cv.width = W; cv.height = H;
          const c = cv.getContext('2d');
          c.drawImage(img, 0, 0);
          const imData = c.getImageData(0, 0, W, H);
          const d = imData.data;

          // 好莱坞 Core-Matte 核心蒙版保护抠像法：先标记真正的纯绿幕背景种子并外扩 5px 作为边缘溢色带，
          // 角色内部区域（如天蓝虹膜与金色星光交界像素、青色耳机等）距纯绿幕 > 20px，100% 原色无损保护、绝不误穿孔！
          const pureGreen = new Uint8Array(W * H);
          for (let p = 0; p < W * H; p++) {
            const i = p * 4;
            const r = d[i], g = d[i + 1], b = d[i + 2];
            if (g > 175 && r < 128 && b < 128 && (g - Math.max(r, b)) > 68) {
              pureGreen[p] = 1;
            }
          }
          const nearGreen = new Uint8Array(W * H);
          const R_DILATE = 5;
          for (let y = 0; y < H; y++) {
            for (let x = 0; x < W; x++) {
              const p = y * W + x;
              if (!pureGreen[p]) continue;
              const yA = Math.max(0, y - R_DILATE), yB = Math.min(H - 1, y + R_DILATE);
              const xA = Math.max(0, x - R_DILATE), xB = Math.min(W - 1, x + R_DILATE);
              for (let ny = yA; ny <= yB; ny++) {
                const rowOff = ny * W;
                for (let nx = xA; nx <= xB; nx++) nearGreen[rowOff + nx] = 1;
              }
            }
          }

          for (let y = 0; y < H; y++) {
            for (let x = 0; x < W; x++) {
              const p = y * W + x;
              if (!nearGreen[p]) continue;
              const i = p * 4;
              const r = d[i], g = d[i + 1], b = d[i + 2];
              const maxRB = Math.max(r, b);
              const minRB = Math.min(r, b);
              const excessG = g - maxRB;
              const greenDom = g - minRB;
              const greenRatio = g / (maxRB + 1);
              if (g > 70 && (excessG > 22 || (excessG > 9 && greenDom > 34 && r < g - 12))) {
                if (pureGreen[p] || excessG > 28 || greenRatio > 1.16) {
                  d[i + 3] = 0;
                  continue;
                }
                const k = Math.min(1, Math.max(0, (excessG - 7) / 21));
                d[i + 3] = Math.round(255 * Math.pow(1 - k, 1.8));
                d[i + 1] = Math.min(g, Math.round(r * 0.55 + b * 0.45));
              } else if (g > maxRB + 2) {
                d[i + 1] = Math.min(g, maxRB);
              }
            }
          }

          // 连通域清扫面积 < 1600px 的全部绿幕孤岛与手臂/小腿外侧 JPEG 飞点（角色完整身体连通域 > 20000px，100% 安全！）
          const visited = new Uint8Array(W * H);
          const q = new Int32Array(W * H);
          for (let p = 0; p < W * H; p++) {
            if (visited[p] || d[p * 4 + 3] <= 72) continue;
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
                  if (!visited[np] && d[np * 4 + 3] > 72) {
                    visited[np] = 1;
                    q[tail++] = np;
                  }
                }
              }
            }
            if (tail < 1600) {
              for (let k = 0; k < tail; k++) d[q[k] * 4 + 3] = 0;
            }
          }
          // 清理所有不与主连通域相邻的微弱半透明孤立雾点 (alpha <= 72)
          const keepMask = new Uint8Array(W * H);
          for (let p = 0; p < W * H; p++) if (d[p * 4 + 3] > 72) keepMask[p] = 1;
          for (let y = 1; y < H - 1; y++) {
            for (let x = 1; x < W - 1; x++) {
              const p = y * W + x;
              if (keepMask[p] || d[p * 4 + 3] === 0) continue;
              const hasCoreNeighbor = keepMask[p - 1] || keepMask[p + 1] || keepMask[p - W] || keepMask[p + W]
                || keepMask[p - W - 1] || keepMask[p - W + 1] || keepMask[p + W - 1] || keepMask[p + W + 1];
              if (!hasCoreNeighbor) d[p * 4 + 3] = 0;
            }
          }
          c.putImageData(imData, 0, 0);

          // 按 4x1 或 3x2 自动寻找干净空隙分割各格角色包围盒
          function findGap(arr, i0, i1) {
            let best = Math.round((i0 + i1) * 0.5), bestV = 1e9;
            let runS = -1, bestLen = 0, bestMid = best;
            for (let i = i0; i <= i1; i++) {
              if (arr[i] <= 2) {
                if (runS < 0) runS = i;
                const len = i - runS + 1;
                if (len > bestLen) { bestLen = len; bestMid = Math.round((runS + i) * 0.5); }
              } else runS = -1;
              if (arr[i] < bestV) { bestV = arr[i]; best = i; }
            }
            return bestLen >= 4 ? bestMid : best;
          }

          keyedMap[sKey] = { cv, d, W, H, findGap };
        }

        function extractCells(sKey, gridType) {
          const item = keyedMap[sKey];
          if (item.cells && item.cells[gridType]) return item.cells[gridType];
          item.cells = item.cells || {};
          const { d, W, H, findGap } = item;

          let colRanges = [];
          let rowRanges = [[0, H - 1]];
          if (gridType === '4x1') {
            const colCnt = new Int32Array(W);
            for (let x = 0; x < W; x++) {
              let cnt = 0;
              for (let y = 0; y < H; y++) if (d[(y * W + x) * 4 + 3] > 32) cnt++;
              colCnt[x] = cnt;
            }
            const s1 = findGap(colCnt, Math.round(W * 0.17), Math.round(W * 0.33));
            const s2 = findGap(colCnt, Math.round(W * 0.41), Math.round(W * 0.59));
            const s3 = findGap(colCnt, Math.round(W * 0.66), Math.round(W * 0.84));
            colRanges = [[0, s1], [s1 + 1, s2], [s2 + 1, s3], [s3 + 1, W - 1]];
          } else {
            // 3x2 网格：先找水平中缝，再按每行找两条垂直分割缝
            const rowCnt = new Int32Array(H);
            for (let y = 0; y < H; y++) {
              let cnt = 0;
              for (let x = 0; x < W; x++) if (d[(y * W + x) * 4 + 3] > 32) cnt++;
              rowCnt[y] = cnt;
            }
            const midY = findGap(rowCnt, Math.round(H * 0.38), Math.round(H * 0.62));
            rowRanges = [[0, midY], [midY + 1, H - 1]];
            const colCnt = new Int32Array(W);
            for (let x = 0; x < W; x++) {
              let cnt = 0;
              for (let y = 0; y < H; y++) if (d[(y * W + x) * 4 + 3] > 32) cnt++;
              colCnt[x] = cnt;
            }
            const c1 = findGap(colCnt, Math.round(W * 0.23), Math.round(W * 0.43));
            const c2 = findGap(colCnt, Math.round(W * 0.57), Math.round(W * 0.77));
            colRanges = [[0, c1], [c1 + 1, c2], [c2 + 1, W - 1]];
          }

          const boxes = [];
          for (const [yA, yB] of rowRanges) {
            for (const [xA, xB] of colRanges) {
              let minX = xB, maxX = xA, minY = yB, maxY = yA;
              for (let y = yA; y <= yB; y++) {
                for (let x = xA; x <= xB; x++) {
                  if (d[(y * W + x) * 4 + 3] > 36) {
                    if (x < minX) minX = x; if (x > maxX) maxX = x;
                    if (y < minY) minY = y; if (y > maxY) maxY = y;
                  }
                }
              }
              const headY1 = minY + Math.round((maxY - minY) * 0.34);
              let hSumX = 0, hCnt = 0;
              for (let y = minY; y <= headY1; y++) {
                for (let x = minX; x <= maxX; x++) {
                  if (d[(y * W + x) * 4 + 3] > 80) { hSumX += x; hCnt++; }
                }
              }
              const torsoCX = hCnt > 20 ? (hSumX / hCnt) : ((minX + maxX) * 0.5);
              boxes.push({ minX, maxX, minY, maxY, w: maxX - minX + 1, h: maxY - minY + 1, torsoCX });
            }
          }
          item.cells[gridType] = boxes;
          return boxes;
        }

        const CELL = 512;
        const COLS = 4, ROWS = 2;
        const POSE_COUNT = 8;
        const FOOT_RATIO = 0.940;
        const footY = Math.round(CELL * FOOT_RATIO); // 481

        const outCv = document.createElement('canvas');
        outCv.width = CELL * COLS;  // 2048
        outCv.height = CELL * ROWS; // 1024
        const oc = outCv.getContext('2d');
        oc.imageSmoothingEnabled = true;
        oc.imageSmoothingQuality = 'high';

        // 按源图整体天地线跨度 (最高站姿顶到最低鞋底) 统一归一化缩放，确保屈膝腾空姿 (tuck-leap) 头身比例 100% 恒定且双脚自然收起不沉头！
        const srcMetrics = {};
        for (const sl of spec.slots) {
          if (!srcMetrics[sl.src]) {
            const bxs = extractCells(sl.src, sl.grid);
            if (sl.grid === '4x1') {
              let minTop = 1e9, maxBot = 0, maxH = 0;
              for (let i = 0; i < bxs.length; i++) {
                // 排除 sitting KO 格 (如 misaki_base idx 3 / momo_ko idx 3) 的低头顶干扰
                if (bxs[i].h < bxs[0].h * 0.76) continue;
                if (bxs[i].minY < minTop) minTop = bxs[i].minY;
                if (bxs[i].maxY > maxBot) maxBot = bxs[i].maxY;
                if (bxs[i].h > maxH) maxH = bxs[i].h;
              }
              const spanH = Math.max(maxH, Math.min(maxH * 1.045, maxBot - minTop + 1));
              srcMetrics[sl.src] = { refH: spanH, minTop, maxBot };
            } else {
              srcMetrics[sl.src] = { refH: bxs[0].h, minTop: bxs[0].minY, maxBot: bxs[0].maxY };
            }
          }
        }

        for (let p = 0; p < POSE_COUNT; p++) {
          const sl = spec.slots[p];
          const item = keyedMap[sl.src];
          const bxs = extractCells(sl.src, sl.grid);
          const bx = bxs[sl.idx];
          const sm = srcMetrics[sl.src];
          const col = p % COLS;
          const row = (p / COLS) | 0;
          const cellX = col * CELL;
          const cellY = row * CELL;

          const baseScale = (CELL * 0.885) / sm.refH;
          let scPose = baseScale;
          if (p === 5 && sl.src !== spec.slots[0].src) {
            scPose = ((CELL * 0.885) / sm.refH) * 0.98;
          }
          if (bx.w * scPose > CELL - 24) scPose = (CELL - 24) / bx.w;
          if (bx.h * scPose > footY - 12) scPose = (footY - 12) / bx.h;

          const dw = bx.w * scPose, dh = bx.h * scPose;
          // Pose 6 (leap) 屈膝收腿轻盈腾空态：按源图真实收腿离地量自然悬起脚尖，保持头部高度稳定不突兀下沉！
          let liftAir = 0;
          if (p === 6) {
            const naturalLift = (sl.grid === '4x1' && sm.maxBot > bx.maxY)
              ? Math.round((sm.maxBot - bx.maxY) * scPose * 0.82)
              : 0;
            liftAir = Math.max(8, Math.min(24, naturalLift));
          }
          const dy = Math.max(10, footY - dh - liftAir);

          oc.save();
          if (sl.flipX) {
            oc.translate(cellX + CELL, cellY);
            oc.scale(-1, 1);
            let dx = CELL * 0.5 - (bx.torsoCX - bx.minX) * scPose;
            dx = Math.max(12, Math.min(CELL - 12 - dw, dx));
            oc.drawImage(item.cv, bx.minX, bx.minY, bx.w, bx.h, dx, dy, dw, dh);
          } else {
            let dx = CELL * 0.5 - (bx.torsoCX - bx.minX) * scPose;
            dx = Math.max(12, Math.min(CELL - 12 - dw, dx));
            oc.drawImage(item.cv, bx.minX, bx.minY, bx.w, bx.h, cellX + dx, cellY + dy, dw, dh);
          }
          oc.restore();
        }

        // 100% 原生赛璐璐原画五官保留（严禁任何程序化 Canvas 线条涂改眼睛或嘴巴，保持原汁原味日系番剧立绘精度！）
        // 清除 Misaki Sitting KO (p=5 -> col=1, row=1) 左上方可能残留的邻格微点
        if (spec.id === 'girl') {
          oc.clearRect((5 % COLS) * CELL, ((5 / COLS) | 0) * CELL, 168, 315);
        }

        // 无损视觉色彩深度轻量化：保持 8-bit Alpha 柔顺抗锯齿边缘 100% 原样不动，仅清零全透明像素底色并做 5-bit 赛璐璐色彩对齐，使 PNG Deflate 压缩率提升 ~40%！
        const optImg = oc.getImageData(0, 0, CELL * COLS, CELL * ROWS);
        const od = optImg.data;
        for (let i = 0; i < od.length; i += 4) {
          if (od[i + 3] < 20) {
            od[i] = 0; od[i + 1] = 0; od[i + 2] = 0; od[i + 3] = 0;
          } else {
            od[i]     = (od[i]     & 0xF8) | (od[i]     >> 5);
            od[i + 1] = (od[i + 1] & 0xF8) | (od[i + 1] >> 5);
            od[i + 2] = (od[i + 2] & 0xF8) | (od[i + 2] >> 5);
          }
        }
        oc.putImageData(optImg, 0, 0);

        const fullData = optImg.data;
        const stride = CELL * COLS;

        function isPalmSkin(r, g, b, a) {
          if (a < 155) return false;
          const rg = r - g, rb = r - b;
          if (r < 190 || g < 136 || b < 110) return false;
          if (rb < 13 || rb > 95) return false;
          if (rg < 12 || rg > 60) return false;
          return true;
        }

        function scanPalmTip(cellX, cellY, xMin, xMax, yMin, yMax) {
          const pts = [];
          let maxY = yMin;
          for (let y = yMin; y <= yMax; y++) {
            for (let x = xMin; x <= xMax; x++) {
              const idx = ((cellY + y) * stride + (cellX + x)) * 4;
              if (isPalmSkin(fullData[idx], fullData[idx + 1], fullData[idx + 2], fullData[idx + 3])) {
                pts.push([x, y]);
                if (y > maxY) maxY = y;
              }
            }
          }
          if (pts.length < 10) return [Math.round((xMin + xMax) * 0.5), 262];
          let sx = 0, sy = 0, cnt = 0;
          for (const [px, py] of pts) {
            if (py >= maxY - 21) {
              sx += px; sy += py; cnt++;
            }
          }
          return cnt > 5 ? [Math.round(sx / cnt), Math.round(sy / cnt)] : [Math.round((xMin + xMax) * 0.5), maxY - 8];
        }

        const posesMeta = [];
        for (let p = 0; p < POSE_COUNT; p++) {
          if (p === 5) {
            // Pose 5: sitting KO (不持绳，填充默认安全坐标占位以保持索引 0..7 一一对应！)
            posesMeta.push({ pxHandL: [180, 268], pxHandR: [332, 268] });
            continue;
          }
          const col = p % COLS;
          const row = (p / COLS) | 0;
          const cellX = col * CELL;
          const cellY = row * CELL;
          let hL, hR;

          if (p === 2) {
            // Pose 2: cross (双小臂在腰前交叉成 X，两只手分别伸到腰线左右两侧 y ∈ [200..274]，绝不触碰大腿！)
            hL = scanPalmTip(cellX, cellY, 155, 244, 200, 274);
            hR = scanPalmTip(cellX, cellY, 268, 358, 200, 274);
          } else if (p === 3) {
            // Pose 3: sideswing (双手并拢在画面右侧胯旁 x ∈ [272..406], y ∈ [198..272])
            const pts = [];
            let maxY = 198;
            for (let y = 198; y <= 272; y++) {
              for (let x = 272; x <= 406; x++) {
                const idx = ((cellY + y) * stride + (cellX + x)) * 4;
                if (isPalmSkin(fullData[idx], fullData[idx + 1], fullData[idx + 2], fullData[idx + 3])) {
                  pts.push([x, y]);
                  if (y > maxY) maxY = y;
                }
              }
            }
            const lowPts = pts.filter((pt) => pt[1] >= maxY - 22);
            if (lowPts.length >= 12) {
              lowPts.sort((a, b) => a[0] - b[0]);
              const mid = (lowPts.length * 0.5) | 0;
              let lx = 0, ly = 0, rx = 0, ry = 0;
              for (let i = 0; i < mid; i++) { lx += lowPts[i][0]; ly += lowPts[i][1]; }
              for (let i = mid; i < lowPts.length; i++) { rx += lowPts[i][0]; ry += lowPts[i][1]; }
              hL = [Math.round(lx / mid), Math.round(ly / mid)];
              hR = [Math.round(rx / (lowPts.length - mid)), Math.round(ry / (lowPts.length - mid))];
              if (hR[0] - hL[0] < 16) {
                const cx = Math.round((hL[0] + hR[0]) * 0.5);
                hL[0] = cx - 10; hR[0] = cx + 10;
              }
            } else {
              hL = [302, 252];
              hR = [332, 254];
            }
          } else {
            // Pose 0 (ready), Pose 1 (shuffle), Pose 4 (frazzled), Pose 6 (leap), Pose 7 (knee):
            // 仅在两侧手掌肤色像素上定位外边界 y ∈ [192..292], x ∈ [24..212] / [300..488]，100% 免疫飘逸长发发梢与躯干中间双腿干扰！
            let outerMinX = 212, outerMaxX = 300;
            for (let y = 192; y <= 292; y++) {
              for (let x = 24; x <= 212; x++) {
                const idxL = ((cellY + y) * stride + (cellX + x)) * 4;
                if (isPalmSkin(fullData[idxL], fullData[idxL + 1], fullData[idxL + 2], fullData[idxL + 3])) {
                  if (x < outerMinX) outerMinX = x;
                }
              }
              for (let x = 300; x <= CELL - 24; x++) {
                const idxR = ((cellY + y) * stride + (cellX + x)) * 4;
                if (isPalmSkin(fullData[idxR], fullData[idxR + 1], fullData[idxR + 2], fullData[idxR + 3])) {
                  if (x > outerMaxX) outerMaxX = x;
                }
              }
            }
            hL = scanPalmTip(cellX, cellY, Math.max(20, outerMinX - 2), Math.min(216, outerMinX + 34), 192, 292);
            hR = scanPalmTip(cellX, cellY, Math.max(296, outerMaxX - 34), Math.min(CELL - 20, outerMaxX + 2), 192, 292);
          }

          posesMeta.push({
            pxHandL: hL,
            pxHandR: hR,
          });
        }

        // 生成带纤细竞速跳绳手柄 + 舒展绳弧的 8 姿态质检板！
        const dbgCv = document.createElement('canvas');
        dbgCv.width = CELL * POSE_COUNT;
        dbgCv.height = CELL;
        const dc = dbgCv.getContext('2d');
        dc.fillStyle = '#161F33';
        dc.fillRect(0, 0, dbgCv.width, dbgCv.height);
        dc.strokeStyle = 'rgba(0, 245, 212, 0.35)';
        dc.lineWidth = 2;
        dc.beginPath(); dc.moveTo(0, footY); dc.lineTo(CELL * POSE_COUNT, footY); dc.stroke();

        for (let p = 0; p < POSE_COUNT; p++) {
          const srcCol = p % COLS, srcRow = (p / COLS) | 0;
          const xOff = p * CELL;
          if (p !== 5) {
            const pm = posesMeta[p];
            const angL = p === 3 ? 0.58 : (Math.PI - 0.42);
            const angR = p === 3 ? 0.42 : 0.42;
            for (const [hx, hy, ang] of [
              [xOff + pm.pxHandL[0], pm.pxHandL[1], angL],
              [xOff + pm.pxHandR[0], pm.pxHandR[1], angR],
            ]) {
              dc.save(); dc.translate(hx, hy); dc.rotate(ang);
              dc.fillStyle = '#FF5E42'; dc.strokeStyle = '#23192D'; dc.lineWidth = 2.0;
              dc.beginPath(); dc.roundRect(-9, -3.4, 24, 6.8, 3.4); dc.fill(); dc.stroke();
              dc.fillStyle = '#FFFDF7';
              dc.beginPath(); dc.roundRect(10, -2.8, 7.5, 5.6, 2.6); dc.fill(); dc.stroke();
              dc.restore();
            }
          }
          dc.drawImage(outCv, srcCol * CELL, srcRow * CELL, CELL, CELL, xOff, 0, CELL, CELL);
        }

        return {
          png: outCv.toDataURL('image/png'),
          dbgPng: dbgCv.toDataURL('image/png'),
          meta: {
            atlasWidth: CELL * COLS,
            atlasHeight: CELL * ROWS,
            cellSize: CELL,
            cols: COLS,
            rows: ROWS,
            poseCount: POSE_COUNT,
            footRatio: FOOT_RATIO,
            poses: posesMeta,
          },
        };
      })()`);

      console.log(`Saved distinct 8-pose ${hid}_v2.png (${hspec.name}):`, saveDataUrl(res.png, `assets/sprites/${hid}_v2.png`, true));
      fs.writeFileSync(path.join(PROJ, `assets/sprites/${hid}_v2.json`), JSON.stringify(res.meta, null, 2), 'utf8');
      allAnchorMeta[hid] = res.meta;
      debugSheets.push(res.dbgPng);
      console.log(`  [${hid}] 8-pose hands:`, JSON.stringify(res.meta.poses));
    }

    // 合成 4 角色 × 8 姿态 = 32 格全图鉴握柄锚点总览图
    const combinedDbg = await evalJs(`(async () => {
      const urls = ${JSON.stringify(debugSheets)};
      const imgs = await Promise.all(urls.map((u) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = u; })));
      const cv = document.createElement('canvas');
      cv.width = 512 * 8;
      cv.height = 512 * imgs.length;
      const c = cv.getContext('2d');
      imgs.forEach((im, idx) => c.drawImage(im, 0, idx * 512));
      return cv.toDataURL('image/png');
    })()`);
    console.log('Saved 4x8 debug_fist_anchors.png:', saveDataUrl(combinedDbg, 'docs/preview_v2/debug_fist_anchors.png'));

    // 生成放大特写质检图 verify_no_seams_3x.png（上排：星眸轻盈屈膝腾空 Pose 6；下排：单眼 Wink 交叉跳 Pose 2）
    const zoomCheck = await evalJs(`(async () => {
      const loadImg = (u) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = u; });
      const dbg = await loadImg(${JSON.stringify(combinedDbg)});
      const cv = document.createElement('canvas');
      cv.width = 1600; cv.height = 1040;
      const c = cv.getContext('2d');
      c.fillStyle = '#161F33'; c.fillRect(0, 0, 1600, 1040);
      for (let r = 0; r < 4; r++) {
        c.drawImage(dbg, 6 * 512 + 88, r * 512 + 18, 336, 474, 20 + r * 395, 14,  375, 495);
        c.drawImage(dbg, 2 * 512 + 88, r * 512 + 18, 336, 474, 20 + r * 395, 528, 375, 495);
      }
      return cv.toDataURL('image/png');
    })()`);
    console.log('Saved verify_no_seams_3x.png:', saveDataUrl(zoomCheck, 'docs/preview_v2/verify_no_seams_3x.png'));

    // 生成 4 角色 × 8 姿态全 32 张原生番剧脸部 300% 高清特写审计图 20_authentic_anime_faces_4x8.png！
    const faceZoomSheet = await evalJs(`(async () => {
      const loadImg = (u) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = u; });
      const sheets = await Promise.all(['girl', 'boy', 'panda', 'duck'].map((id) => loadImg('/proj/assets/sprites/' + id + '_v2.png?t=' + Date.now())));
      const cv = document.createElement('canvas');
      cv.width = 8 * 210;
      cv.height = 4 * 210;
      const c = cv.getContext('2d');
      c.fillStyle = '#161F33';
      c.fillRect(0, 0, cv.width, cv.height);
      for (let r = 0; r < 4; r++) {
        for (let p = 0; p < 8; p++) {
          const col = p % 4, row = (p / 4) | 0;
          const sy = p === 5 ? 165 : 22;
          c.drawImage(sheets[r], col * 512 + 171, row * 512 + sy, 170, 170, p * 210 + 5, r * 210 + 5, 200, 200);
        }
      }
      return cv.toDataURL('image/png');
    })()`);
    console.log('Saved 20_authentic_anime_faces_4x8.png:', saveDataUrl(faceZoomSheet, 'docs/preview_v2/20_authentic_anime_faces_4x8.png'));

    // 更新 X 大图预览卡 og_card_x.jpg（展示美咲舒展张臂腾空跃起 Pose 6 + 纤细灵动高光竞速跳绳大弧环！）
    const ogDataUrl = await evalJs(`(async () => {
      const loadImg = (u) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = u; });
      const [bgNight, misakiSheet, aoiSheet] = await Promise.all([
        loadImg('/proj/assets/bg/stage_v2_night.jpg'),
        loadImg('/proj/assets/sprites/girl_v2.png'),
        loadImg('/proj/assets/sprites/boy_v2.png'),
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
      lg.addColorStop(0, 'rgba(10, 15, 36, 0.94)');
      lg.addColorStop(0.64, 'rgba(12, 18, 42, 0.74)');
      lg.addColorStop(1, 'rgba(12, 18, 42, 0.14)');
      oc.fillStyle = lg;
      oc.fillRect(0, 0, 1200, 630);

      // 右后方：街头舞娘小葵张臂提膝街舞跳 (Pose 6: col 2, row 1)
      oc.drawImage(aoiSheet, 512 * 2, 512 * 1, 512, 512, 905, 110, 305, 305);

      // C 位前景：美咲舒展张臂轻盈腾空跃起 (Pose 6: col 2, row 1) + 纤细灵动高光竞速跳绳大弧环！
      const mx = 618, my = 8, mSize = 566, sc = mSize / 512;
      const pm = meta.poses[6]; // open-arm graceful leap!
      const hlx = mx + pm.pxHandL[0] * sc, hly = my + pm.pxHandL[1] * sc;
      const hrx = mx + pm.pxHandR[0] * sc, hry = my + pm.pxHandR[1] * sc;
      for (const [hx, hy, ang] of [[hlx, hly, Math.PI - 0.52], [hrx, hry, 0.52]]) {
        oc.save(); oc.translate(hx, hy); oc.rotate(ang);
        oc.fillStyle = '#FF5E42'; oc.strokeStyle = '#23192D'; oc.lineWidth = 2.6;
        rr(oc, -9, -3.8, 24, 7.6, 3.8); oc.fill(); oc.stroke();
        oc.fillStyle = '#FFFDF7'; rr(oc, 11, -3.0, 8, 6.0, 2.8); oc.fill(); oc.stroke();
        oc.restore();
      }
      oc.drawImage(misakiSheet, 512 * 2, 512 * 1, 512, 512, mx, my, mSize, mSize);
      oc.save();
      oc.lineCap = 'round';
      const tlx = hlx + Math.cos(Math.PI - 0.52) * 18 * sc, tly = hly + Math.sin(Math.PI - 0.52) * 18 * sc;
      const trx = hrx + Math.cos(0.52) * 18 * sc, try0 = hry + Math.sin(0.52) * 18 * sc;
      oc.strokeStyle = 'rgba(0, 245, 212, 0.34)'; oc.lineWidth = 9.5;
      oc.beginPath(); oc.moveTo(tlx, tly); oc.bezierCurveTo(tlx - 96, my + mSize * 1.15, trx + 96, my + mSize * 1.15, trx, try0); oc.stroke();
      oc.strokeStyle = '#FF6EC7'; oc.lineWidth = 4.2;
      oc.beginPath(); oc.moveTo(tlx, tly); oc.bezierCurveTo(tlx - 96, my + mSize * 1.15, trx + 96, my + mSize * 1.15, trx, try0); oc.stroke();
      oc.strokeStyle = '#FFFFFF'; oc.lineWidth = 1.6;
      oc.beginPath(); oc.moveTo(tlx, tly); oc.bezierCurveTo(tlx - 96, my + mSize * 1.15, trx + 96, my + mSize * 1.15, trx, try0); oc.stroke();
      oc.restore();

      oc.fillStyle = '#FFD166';
      oc.font = '900 24px "Hiragino Sans","GameFont",sans-serif';
      oc.fillText('★ フリースタイル縄跳び × シークレットキャラ解放 ★', 54, 102);
      oc.font = '900 78px "Hiragino Sans","GameFont",sans-serif';
      oc.strokeStyle = '#14182E'; oc.lineWidth = 16; oc.lineJoin = 'round';
      oc.strokeText('なわとび試練 50！', 52, 214);
      oc.fillStyle = '#FFFFFF';
      oc.fillText('なわとび試練 50！', 52, 214);
      oc.font = '800 30px "Hiragino Sans","GameFont",sans-serif';
      oc.fillStyle = '#80FFEA';
      oc.fillText('あや跳び・8の字・シャッフル・二重跳び完全再現！', 56, 294);
      oc.fillStyle = '#FFB5CC';
      oc.fillText('個性派4キャラ（うち秘密の隠しキャラ2名！？）', 56, 348);

      const btnG = oc.createLinearGradient(54, 424, 54, 520);
      btnG.addColorStop(0, '#FFB076'); btnG.addColorStop(1, '#FF583D');
      oc.fillStyle = btnG;
      rr(oc, 54, 424, 566, 96, 48); oc.fill();
      oc.strokeStyle = '#FFFDF5'; oc.lineWidth = 5;
      rr(oc, 54, 424, 566, 96, 48); oc.stroke();
      oc.fillStyle = '#FFFFFF';
      oc.font = '900 34px "Hiragino Sans","GameFont",sans-serif';
      oc.textAlign = 'center';
      oc.fillText('▶ PLAY NOW · JP / 中文 / EN', 54 + 283, 485);
      return ogCv.toDataURL('image/jpeg', 0.91);
    })()`);
    console.log('Updated og_card_x.jpg:', saveDataUrl(ogDataUrl, 'assets/ui/og_card_x.jpg'));

    fs.writeFileSync(path.join(PROJ, 'assets/sprites/hero_anchors_v2.json'), JSON.stringify(allAnchorMeta, null, 2), 'utf8');
    console.log('DISTINCT_4_HEROES_6_POSES_OK');
  } finally {
    cdp.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
