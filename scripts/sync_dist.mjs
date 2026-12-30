#!/usr/bin/env node
/**
 * 《节奏跳绳王 v2》抖音小站纯净互动内容包导出脚本 (scripts/sync_dist.mjs)
 * =========================================================================
 * 根目录保留完整的 X (Twitter) / GitHub Pages 独立网页版（含 og_card_x.jpg、X 一键发推、PNG 保存、PC 空格快捷键）；
 * 运行本脚本从同一套 src/ 单一真源确定性生成 dist/ 抖音小站互动内容目录：
 *   - 自动剔除 raw_kling (174MB) / tools (43MB) / docs / scripts / og_card_x.jpg 等非运行时资源，总体积 < 3.5 MB；
 *   - 自动将 /* @WEB_ONLY_START * / ... /* @WEB_ONLY_END * / 网页专属外链/下载/键盘块替换为纯净空实现，
 *     确保抖音小站静态与动态校验 0 外链告警、0 window.open、0 物理键盘依赖。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');

function copyDirClean(srcDir, dstDir, filterFn = () => true) {
  fs.mkdirSync(dstDir, { recursive: true });
  for (const ent of fs.readdirSync(srcDir, { withFileTypes: true })) {
    if (ent.name === '.DS_Store' || ent.name.startsWith('._')) continue;
    const sp = path.join(srcDir, ent.name);
    const dp = path.join(dstDir, ent.name);
    if (!filterFn(sp, ent)) continue;
    if (ent.isDirectory()) {
      copyDirClean(sp, dp, filterFn);
    } else {
      fs.copyFileSync(sp, dp);
    }
  }
}

// 1. 清理旧 dist（务必保留 dist/.douyin-interact-bridge-cli/state.json 已绑定的抖音草稿 task_id，防静默丢失草稿关联！）
const dyStatePath = path.join(DIST, '.douyin-interact-bridge-cli', 'state.json');
const savedDyState = fs.existsSync(dyStatePath) ? fs.readFileSync(dyStatePath, 'utf8') : null;
fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });
if (savedDyState) {
  fs.mkdirSync(path.dirname(dyStatePath), { recursive: true });
  fs.writeFileSync(dyStatePath, savedDyState, 'utf8');
}

// 2. 拷贝核心入口、官方 dy SDK 3.0 垫片与字体
fs.copyFileSync(path.join(ROOT, 'openplay.json'), path.join(DIST, 'openplay.json'));
fs.copyFileSync(path.join(ROOT, 'douyin-interact-bridge-sdk.js'), path.join(DIST, 'douyin-interact-bridge-sdk.js'));
copyDirClean(path.join(ROOT, 'fonts'), path.join(DIST, 'fonts'));

// 3. 生成抖音纯净 index.html（移除 X/Twitter 社交卡片 meta 与多语花名，使用简洁中文标题）
let html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
html = html
  .replace(/<!-- X \(Twitter\)[\s\S]*?<meta name="twitter:image"[^>]*>\s*/g, '')
  .replace(/<title>[\s\S]*?<\/title>/, '<title>节奏跳绳王：50跳大试炼</title>');
fs.writeFileSync(path.join(DIST, 'index.html'), html, 'utf8');

// 4. 仅拷贝 v2/v3 实际运行所需的纯净精简素材（排除 raw_kling 174MB、audio_raw、og_card_x.jpg 与废弃旧图）
const USED_UI = new Set(['weapons_v2.png', 'secret_sil_v2.png']);
const USED_BG = new Set(['stage_v2_day.jpg', 'stage_v2_night.jpg']);
const USED_SPRITES_RE = /^(girl|boy|panda|duck)_v2\.(png|json)$/;

copyDirClean(path.join(ROOT, 'assets', 'audio'), path.join(DIST, 'assets', 'audio'), (_p, e) => e.name.endsWith('.mp3'));
copyDirClean(path.join(ROOT, 'assets', 'bg'), path.join(DIST, 'assets', 'bg'), (_p, e) => USED_BG.has(e.name));
copyDirClean(path.join(ROOT, 'assets', 'ui'), path.join(DIST, 'assets', 'ui'), (_p, e) => USED_UI.has(e.name));
copyDirClean(path.join(ROOT, 'assets', 'sprites'), path.join(DIST, 'assets', 'sprites'), (_p, e) => USED_SPRITES_RE.test(e.name));

// 5. 同步 src/ 源码并剥离 @WEB_ONLY 块
copyDirClean(path.join(ROOT, 'src'), path.join(DIST, 'src'));

const detailDist = path.join(DIST, 'src', 'scenes', 'detail.js');
let detailCode = fs.readFileSync(detailDist, 'utf8');
detailCode = detailCode.replace(
  /\/\* @WEB_ONLY_START \*\/[\s\S]*?\/\* @WEB_ONLY_END \*\//,
  'function shareToX() {}\n  function openCreatorProfile() {}\n  async function saveOrSharePosterPng() {}'
);
fs.writeFileSync(detailDist, detailCode, 'utf8');

const mainDist = path.join(DIST, 'src', 'main.js');
let mainCode = fs.readFileSync(mainDist, 'utf8');
mainCode = mainCode.replace(/\/\* @WEB_ONLY_START \*\/[\s\S]*?\/\* @WEB_ONLY_END \*\//g, '');
fs.writeFileSync(mainDist, mainCode, 'utf8');

for (const rel of [['config', 'i18n.js'], ['platform', 'DouBridgeStore.js']]) {
  const fp = path.join(DIST, 'src', ...rel);
  const code = fs.readFileSync(fp, 'utf8').replace(/\/\* @WEB_ONLY_START \*\/[\s\S]*?\/\* @WEB_ONLY_END \*\//g, '');
  fs.writeFileSync(fp, code, 'utf8');
}

console.log('SYNC_DIST_OK:', DIST);
