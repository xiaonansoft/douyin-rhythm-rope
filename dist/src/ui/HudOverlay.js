/**
 * HUD 叠加层与全球实时超车系统
 * 负责驱动分数、连击、BPM、Fever 进度条、实时超车横幅与判定飘字
 */

// 文档 §5.2：去掉国旗 Emoji（部分安卓机型显示豆腐块），统一用城市徽章文本
const GLOBAL_GHOSTS = [
  { name: '东京·Kenji',   city: '东京', score: 8 },
  { name: '首尔·Mina',    city: '首尔', score: 16 },
  { name: '成都·阿杰',    city: '成都', score: 26 },
  { name: '巴黎·Lucas',   city: '巴黎', score: 38 },
  { name: '纽约·Chloe',   city: '纽约', score: 52 },
  { name: '上海·电音手',  city: '上海', score: 70 },
  { name: '伦敦·Oliver',  city: '伦敦', score: 92 },
  { name: '台北·闪电脚',  city: '台北', score: 118 },
  { name: '柏林·Max',     city: '柏林', score: 150 },
  { name: '全球榜首·神速', city: '全球', score: 220 },
];

export class HudOverlay {
  constructor(dom) {
    this.dom = dom;
    this.nextGhostIdx = 0;
    this.toastTimer = null;
    this.artPerfect = null;
    this.loadArt();
  }

  /** 可选艺术字贴图：存在则自动替换 PERFECT 文本特效 */
  loadArt() {
    try {
      const img = new Image();
      img.onload = () => { this.artPerfect = img; };
      img.src = 'assets/ui/judge_perfect.png';
    } catch (_) {}
  }

  reset() {
    this.nextGhostIdx = 0;
    this.updateState({ score: 0, combo: 0, bpm: 92, feverRatio: 0, isFever: false, ropeMode: 'normal' });
    this.updateGhostTarget(0);
    this.showModeHint('normal');
  }

  updateState({ score, combo, bpm, feverRatio, isFever }) {
    this.dom.score.textContent = String(score);
    this.dom.combo.textContent = combo > 1 ? `${combo} COMBO` : '';
    this.dom.bpm.textContent = `${bpm} BPM`;
    this.dom.feverFill.style.width = `${Math.round(feverRatio * 100)}%`;
    this.dom.feverFill.classList.toggle('is-fever', Boolean(isFever));
    this.updateGhostTarget(score);
  }

  updateGhostTarget(score) {
    while (this.nextGhostIdx < GLOBAL_GHOSTS.length && score >= GLOBAL_GHOSTS[this.nextGhostIdx].score) {
      const passed = GLOBAL_GHOSTS[this.nextGhostIdx];
      this.showOvertakeToast(`已超越【${passed.name}】！`);
      this.nextGhostIdx++;
    }
    const target = GLOBAL_GHOSTS[this.nextGhostIdx];
    if (target) {
      const diff = target.score - score;
      this.dom.ghostText.textContent = `距超越【${target.name}】还差 ${diff} 分`;
    } else {
      this.dom.ghostText.textContent = '已登顶【全球榜首】！';
    }
  }

  getNextGhostInfo(score) {
    const target = GLOBAL_GHOSTS.find((g) => g.score > score);
    if (!target) return '你已经刷新全球最高纪录！';
    return `再拿 ${target.score - score} 分就能超越【${target.name}】`;
  }

  showOvertakeToast(msg) {
    this.dom.overtakeToast.textContent = msg;
    this.dom.overtakeToast.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.dom.overtakeToast.classList.remove('show');
    }, 1800);
  }

  showModeHint(mode) {
    if (mode === 'double') {
      this.dom.modeHint.textContent = '⚡ 金绳预警：滞空快速再点一下 (+3)';
      this.dom.modeHint.className = 'mode-hint mode-double';
    } else if (mode === 'feint') {
      this.dom.modeHint.textContent = '🟣 紫绳鬼步：头顶慢拍，稳住再跳 (+5)';
      this.dom.modeHint.className = 'mode-hint mode-feint';
    } else {
      this.dom.modeHint.textContent = '';
      this.dom.modeHint.className = 'mode-hint';
    }
  }

  showJudge({ tag, delta }) {
    const map = {
      PERFECT: { text: `PERFECT +${delta}`, cls: 'judge-perfect' },
      GREAT:   { text: `GREAT +${delta}`,   cls: 'judge-great' },
      CLOSE:   { text: `险些绊倒! +${delta}`, cls: 'judge-close' },
      DOUBLE:  { text: `极速双摇 +${delta}`, cls: 'judge-double' },
      FEINT:   { text: `鬼步神接 +${delta}`, cls: 'judge-feint' },
      SHIELD:  { text: '音浪护盾救命!',     cls: 'judge-perfect' },
      REVIVED: { text: '满血复活!',         cls: 'judge-double' },
    };
    const cfg = map[tag];
    if (!cfg) return;

    const el = this.dom.judgePopup;
    el.innerHTML = '';
    if (tag === 'PERFECT' && this.artPerfect) {
      const img = document.createElement('img');
      img.src = 'assets/ui/judge_perfect.png';
      img.alt = 'PERFECT';
      img.style.cssText = 'display:block;width:230px;height:auto;filter:drop-shadow(0 4px 16px rgba(0,0,0,0.45));';
      el.appendChild(img);
    } else {
      el.textContent = cfg.text;
    }
    el.className = `judge-popup ${cfg.cls}`;
    void el.offsetWidth; // 强制重排重播动画
    el.classList.add('pop');
  }
}
