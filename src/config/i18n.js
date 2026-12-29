/**
 * 《节奏跳绳王 v2》中 / 日 / 英 三语病毒文案与情境赌注系统
 * ==========================================================
 * - X (Twitter) / Web 独立部署模式：按浏览器语言自动匹配 ja / zh / en，并在顶角提供 [日本語 | 中文 | EN] 一键切换；
 * - 抖音小站容器模式 (isDyContainer=true)：锁定纯正简体中文，隐藏外链与多语言切换胶囊，100% 符合抖音容器规范。
 */

const STORAGE_LANG_KEY = 'rr_v2_lang';

export const DICT = {
  zh: {
    code: 'zh',
    badge: '中文',
    title: '跳绳大试炼 50！',
    subHook: '下班打卡赌注：连跳满 50 下立刻通关！',
    subStakes: '每绊倒 1 次当众破防出糗（共 3 次机会）',
    feedBadge: '★ 15 跳极速试炼 · 所见武器直接开甩',
    feedCta: '点一下 · 接管跳绳',
    feedClearTitle: '15 跳试炼通关！',
    feedFailTitle: '试炼未完成',
    feedToDetailTip: '解锁 50 跳三段疾风试炼 · 换看板娘 · 开盲盒 → 点击下方「进入详情」',
    bestPill: (n, cleared) => cleared ? `最高纪录：${n} 下 ★已通关` : `最高纪录：${n} / 50 下`,
    startBtn: '开 始 试 炼',
    lockedBtn: (n) => `满 ${n} 下解锁`,
    unlockHint: (n) => `单局达到 ${n} 下自动解锁`,
    ropePrefix: '武器',
    ropeNextTip: (name, score) => `满 ${score} 下解锁【${name}】`,
    goal50Remain: (rem) => `距 50 跳通关还差 ${rem} 下`,
    endlessTag: '★ 50跳已通关 · 无尽魔王冲榜中 ★',
    warmupHint: '跟准底鼓 · 外圈重合就点！',
    stage1Banner: 'STAGE 1 · 104 BPM 热身试炼',
    stage2Banner: '🔥 STAGE 2 · 120 BPM 疾风加速！',
    stage3Banner: '⚡ STAGE 3 · 136 BPM 决战最后15跳！',
    clear50Banner: '🏆 50 跳封神通关！进入无尽冲榜！',
    doubleWarn: '⚡ 金绳双摇：空中再点 1 下 (+3)',
    feintWarn: '✦ 急停假动作：头顶停 1 拍再跳 (+5)',
    feverBanner: (taps, sec) => sec <= 2 ? `⏳ 暴走倒计时 ${Math.ceil(sec)}s` : `⚡ 自动暴走 ×2 · 狂点烟花 +${taps}`,
    bonk1: '💥 破防！配饰飞了 · 还剩 2 次机会！',
    bonk2: '😱 炸毛警报！仅剩最后 1 次机会！',
    koText: '💫 彻底破防坐地…',
    reportClear: '★ 50跳试炼通关战报',
    reportFail: (rem) => rem <= 5 ? `惜败！仅差 ${rem} 下通关` : '试炼破防战报',
    unitJump: '下',
    statsLine: (combo, best) => `最长连跳 ${combo} 下 · 历史最佳 ${best} 下`,
    nextBoxBar: (name, need) => `★ 再跳 ${need} 下开盲盒【${name}】！`,
    allBoxDone: (tier) => `★ 全图鉴达成 · 当前称号【${tier}】`,
    unlockedInline: (names, inFeed) => inFeed ? `★ 解锁【${names}】· 进详情页开箱` : `★ 本局新解锁：${names}！`,
    btnRetry: '再 战 一 局',
    btnEquipRetry: '立即装备再战',
    btnSwitch: '换 人 / 换 绳',
    btnPoster: '炫 耀 海 报',
    btnShareX: '发到 X 炫耀',
    posterTopicDy: '抖音搜 #节奏跳绳王 · 敢来挑战 50 跳吗？',
    posterTopicWeb: '#跳绳大试炼50 · #RhythmRope50 · 连跳50下算你赢',
    posterSaveBtn: '保存高清战报图 / 分享',
    posterBackTip: '轻触空白处返回',
    boxOpenedTitle: (isChar, idx, total) => `★ 盲盒开箱 · ${isChar ? '新角色' : '新魔性武器'}${total > 1 ? ` (${idx}/${total})` : ''}`,
    boxTapNext: (last) => last ? '点击继续 · 查看战报' : '点击继续 · 开启下一个',
    chars: {
      baseball: '球场看板娘·美咲',
      girl: '元气学妹·小汐',
      boy: '滑板少年·阿燃',
      panda: '国潮少女·桃桃',
      duck: '街舞潮鸭·嘎嘎',
    },
    skins: {
      classic: '竞速跳绳',
      scallion: '山东大葱',
      ramen: '兰州拉面',
      cable: '120W 闪充线',
      laser: '赛博光剑',
    },
    skinTags: {
      scallion: '【山东大葱】一葱甩出破风声！',
      ramen: '【兰州拉面】一根面甩出劲道魂！',
      cable: '【120W 闪充线】充电五分钟，跳绳两小时！',
      laser: '【赛博光剑】嗡嗡嗡，全场最亮的崽！',
    },
    charTags: {
      panda: '【熊猫双丸子头】国潮幸运星登场！',
      duck: '【墨镜街舞鸭】全场最酷卡点王！',
    },
    tiers: [
      [100, '传说跳绳魔王'],
      [50,  '50跳通关认证'],
      [35,  '疾风卡点达人'],
      [15,  '热身合格生'],
      [0,   '平地摔练习生'],
    ],
    quip(score, goal) {
      if (score <= 0) return '绳子：我刚起手，你怎么就坐地上了？';
      if (score >= 45 && score < 50) return `就差 ${50 - score} 下通关下班！这口气绝对不能忍！`;
      if (score >= 50 && score < 65) return '50 跳顺利打卡下班！要继续挑战百跳魔王吗？';
      if (score >= 65) return '手速封神！绳子都快摇出火星子了！';
      if (goal && goal.score - score <= 3 && goal.score > score) return `再跳 ${goal.score - score} 下就能开出【${goal.name}】！`;
      return '找准底鼓「咚」的一声起跳，节奏稳如老狗！';
    },
    tweetText(score, combo, charName, skinName) {
      if (score < 50) {
        return `还差 ${50 - score} 下就能通关下班了…😭 战绩：${score}/50 下（最高连击 ${combo}｜${charName} × ${skinName}）\n你也来试试能不能撑过 50 跳！ #跳绳大试炼50 #RhythmRope`;
      }
      return `50 跳试炼通关达成！！🏆 最终战绩：${score} 下（最高连击 ${combo}｜${charName} × ${skinName}）\n谁敢来破我的纪录？ #跳绳大试炼50 #RhythmRope`;
    },
  },

  ja: {
    code: 'ja',
    badge: '日本語',
    title: 'なわとび試練 50！',
    subHook: 'バイト看板娘の居残り特訓：連続 50 回クリアで退勤！',
    subStakes: '引っかかるたび赤面ハプニング発生（ライフ 3 つ）',
    feedBadge: '★ 15回スピード試練 · ネタ縄で即ジャンプ',
    feedCta: 'タップして跳ぶ！',
    feedClearTitle: '15回ノルマ達成！',
    feedFailTitle: '特訓失敗…！',
    feedToDetailTip: '本番「50回 3段階スピード試練」＆キャラ変更は詳細へ',
    bestPill: (n, cleared) => cleared ? `自己ベスト：${n} 回 ★50回達成済` : `自己ベスト：${n} / 50 回`,
    startBtn: '特訓スタート',
    lockedBtn: (n) => `${n} 回で解放`,
    unlockHint: (n) => `1プレイ ${n} 回達成で解放`,
    ropePrefix: 'なわ',
    ropeNextTip: (name, score) => `${score}回で【${name}】解放`,
    goal50Remain: (rem) => `退勤ノルマ50回まで あと ${rem} 回！`,
    endlessTag: '★ 50回ノルマ達成！エンドレス突入 ★',
    warmupHint: 'ドラムの「ドン！」に合わせてタップ！',
    stage1Banner: 'STAGE 1 · 104 BPM ウォームアップ',
    stage2Banner: '🔥 STAGE 2 · 120 BPM 疾風ラッシュ！',
    stage3Banner: '⚡ STAGE 3 · 136 BPM ラスト15回！',
    clear50Banner: '🏆 50回クリア達成！！エンドレス突入！',
    doubleWarn: '⚡ 金縄二重跳び：空中で再タップ (+3)',
    feintWarn: '✦ フェイント縄：頭上ストップに注意 (+5)',
    feverBanner: (taps, sec) => sec <= 2 ? `⏳ FEVER終了まで ${Math.ceil(sec)}秒` : `⚡ FEVER無敵 ×2 · 連打ボーナス +${taps}`,
    bonk1: '💥 あぶないっ！帽子が飛んだ（残り2ライフ）',
    bonk2: '😱 涙目ピンチ！あと1回ミスで終了！',
    koText: '💫 ぺたん…限界ダウン…',
    reportClear: '★ 50回クリア達成リザルト',
    reportFail: (rem) => rem <= 5 ? `惜しい！あと ${rem} 回でクリア…` : '居残り特訓リザルト',
    unitJump: '回',
    statsLine: (combo, best) => `最大コンボ ${combo} 回 · ベスト ${best} 回`,
    nextBoxBar: (name, need) => `★ あと ${need} 回でガチャ【${name}】解放！`,
    allBoxDone: (tier) => `★ コンプリート達成 · 称号【${tier}】`,
    unlockedInline: (names) => `★ 新アンロック：${names}！`,
    btnRetry: 'もう一回跳ぶ',
    btnEquipRetry: '装備してすぐ再挑戦',
    btnSwitch: 'キャラ / 縄変更',
    btnPoster: '記録カード',
    btnShareX: 'Xでシェア',
    posterTopicDy: '#なわとび試練50 · 連続50回クリアできる？',
    posterTopicWeb: '#なわとび試練50 · バイト看板娘を退勤させよう！',
    posterSaveBtn: '高画質カードを保存 / シェア',
    posterBackTip: '画面タップで戻る',
    boxOpenedTitle: (isChar, idx, total) => `★ サプライズ解放 · ${isChar ? '新キャラ' : '新ネタ縄'}${total > 1 ? ` (${idx}/${total})` : ''}`,
    boxTapNext: (last) => last ? 'タップしてリザルトへ' : 'タップして次を開封',
    chars: {
      baseball: '球場バイト娘·美咲',
      girl: '元気後輩·シオリ',
      boy: 'スケボー少年·レン',
      panda: 'パンダ娘·モモ',
      duck: 'ダンサー鴨·ガーガ',
    },
    skins: {
      classic: 'スピード縄',
      scallion: '巨大長ネギ',
      ramen: '手打ちラーメン',
      cable: '120W 急速充電線',
      laser: 'サイバー光剣',
    },
    skinTags: {
      scallion: '【巨大長ネギ】シュバッと風切る新鮮ネギ！',
      ramen: '【手打ちラーメン】コシが強すぎて切れない！',
      cable: '【120W 急速充電線】5分充電で2時間ジャンプ！',
      laser: '【サイバー光剣】ブォン！夜の球場を照らす光刃！',
    },
    charTags: {
      panda: '【パンダお団子ヘア】幸運のチャイナ娘参戦！',
      duck: '【サングラス鴨】ストリート最強のリズム王！',
    },
    tiers: [
      [100, '伝説の縄跳び神'],
      [50,  '定時退勤マスター'],
      [35,  '疾風ジャンパー'],
      [15,  'バイト見習い合格'],
      [0,   'ドジっ子ルーキー'],
    ],
    quip(score) {
      if (score <= 0) return '縄「まだ1回目だよ！？もう座り込んじゃった…」';
      if (score >= 45 && score < 50) return `あと ${50 - score} 回だったのに！！悔しすぎる…！`;
      if (score >= 50 && score < 70) return '50回達成でお疲れさま！さらに100回超えを目指す？';
      if (score >= 70) return '反射神経バケモノ級！！会場がざわついている！';
      return 'ドラムのビートに乗れば一気に50回いけるよ！';
    },
    tweetText(score, combo, charName, skinName) {
      if (score < 50) {
        return `あと ${50 - score} 回で退勤だったのに…！😭 記録：${score}/50回（最大コンボ ${combo}｜${charName} × ${skinName}）\n連続50回クリアできるか挑戦してみて！ #なわとび試練50 #RhythmRope`;
      }
      return `連続50回クリア達成！！🏆 最終記録：${score}回（最大コンボ ${combo}｜${charName} × ${skinName}）\nこの記録を超えられる？ #なわとび試練50 #RhythmRope`;
    },
  },

  en: {
    code: 'en',
    badge: 'EN',
    title: '50-Jump Rope Trial!',
    subHook: "Stadium Girl's Overtime Bet: Jump 50x to clock out!",
    subStakes: 'Every trip triggers a clumsy meltdown (3 Hearts)',
    feedBadge: '★ 15-Jump Quick Trial · Tap on the Beat',
    feedCta: 'TAP TO JUMP!',
    feedClearTitle: '15-JUMP TRIAL CLEARED!',
    feedFailTitle: 'TRIAL TRIPPED!',
    feedToDetailTip: 'Enter Full Version for 50-Jump 3-Stage Rush & Skins',
    bestPill: (n, cleared) => cleared ? `BEST: ${n} JUMPS ★CLEARED` : `BEST: ${n} / 50 JUMPS`,
    startBtn: 'START TRIAL',
    lockedBtn: (n) => `REACH ${n} TO UNLOCK`,
    unlockHint: (n) => `Reach ${n} jumps in one run to unlock`,
    ropePrefix: 'ROPE',
    ropeNextTip: (name, score) => `${score}x unlocks [${name}]`,
    goal50Remain: (rem) => `${rem} JUMPS LEFT TO CLEAR 50!`,
    endlessTag: '★ 50 CLEARED · ENDLESS OVERDRIVE ★',
    warmupHint: 'Tap right on the KICK DRUM beat!',
    stage1Banner: 'STAGE 1 · 104 BPM WARM-UP',
    stage2Banner: '🔥 STAGE 2 · 120 BPM SPEED RUSH!',
    stage3Banner: '⚡ STAGE 3 · 136 BPM FINAL 15!',
    clear50Banner: '🏆 50 JUMPS CLEARED! ENDLESS UNLOCKED!',
    doubleWarn: '⚡ GOLD ROPE: Tap again mid-air! (+3)',
    feintWarn: '✦ FAKE-OUT ROPE: Wait for overhead pause! (+5)',
    feverBanner: (taps, sec) => sec <= 2 ? `⏳ FEVER ENDS IN ${Math.ceil(sec)}s` : `⚡ FEVER AUTO ×2 · MASH BONUS +${taps}`,
    bonk1: '💥 BONK! Hat flew off! (2 Hearts left)',
    bonk2: '😱 LAST HEART! Hold it together!',
    koText: '💫 Total wipeout...',
    reportClear: '★ 50-JUMP VICTORY REPORT',
    reportFail: (rem) => rem <= 5 ? `SO CLOSE! Only ${rem} left!` : 'OVERTIME TRIAL REPORT',
    unitJump: 'x',
    statsLine: (combo, best) => `MAX COMBO ${combo} · BEST ${best}`,
    nextBoxBar: (name, need) => `★ ${need} more jumps to unbox [${name}]!`,
    allBoxDone: (tier) => `★ ALL UNLOCKED · RANK [${tier}]`,
    unlockedInline: (names) => `★ NEW UNLOCK: ${names}!`,
    btnRetry: 'TRY AGAIN',
    btnEquipRetry: 'EQUIP & RETRY',
    btnSwitch: 'HERO / ROPE',
    btnPoster: 'RANK CARD',
    btnShareX: 'POST TO X',
    posterTopicDy: '#RhythmRope50 · Can you clear 50 jumps?',
    posterTopicWeb: '#RhythmRope50 · Help her clock out in 50 jumps!',
    posterSaveBtn: 'SAVE HD CARD / SHARE',
    posterBackTip: 'Tap anywhere to return',
    boxOpenedTitle: (isChar, idx, total) => `★ UNBOXED · ${isChar ? 'NEW HERO' : 'NEW WEAPON'}${total > 1 ? ` (${idx}/${total})` : ''}`,
    boxTapNext: (last) => last ? 'Tap to view results' : 'Tap for next box',
    chars: {
      baseball: 'Stadium Girl · Misaki',
      girl: 'Peppy Junior · Shiori',
      boy: 'Skater Boy · Ren',
      panda: 'Panda Girl · Momo',
      duck: 'B-Boy Duck · Gaga',
    },
    skins: {
      classic: 'Pro Speed Rope',
      scallion: 'Giant Green Onion',
      ramen: 'Pulled Ramen Noodle',
      cable: '120W Turbo Cable',
      laser: 'Cyber Plasma Saber',
    },
    skinTags: {
      scallion: '[Giant Green Onion] Fresh aerodynamic crunch!',
      ramen: '[Hand-Pulled Ramen] Extra bouncy gluten power!',
      cable: '[120W Turbo Cable] Charge 5 min, jump 2 hours!',
      laser: '[Cyber Saber] Neon blade lighting up the arena!',
    },
    charTags: {
      panda: '[Panda Bun Hair] Lucky rhythm star unlocked!',
      duck: '[Shades B-Boy Duck] Coolest beat master on stage!',
    },
    tiers: [
      [100, 'Jump Rope Deity'],
      [50,  '50-Jump Survivor'],
      [35,  'Gale Rhythm Ace'],
      [15,  'Rookie Cleared'],
      [0,   'Clumsy Intern'],
    ],
    quip(score) {
      if (score <= 0) return 'Rope: "I barely swung once and you sat down?!"';
      if (score >= 45 && score < 50) return `Only ${50 - score} jumps away from 50!! You cannot quit on that!`;
      if (score >= 50 && score < 70) return '50 Jumps cleared! Ready to push past 100 in Endless?';
      if (score >= 70) return 'Godlike rhythm! The whole stadium is cheering!';
      return 'Lock onto the kick drum thump and bounce!';
    },
    tweetText(score, combo, charName, skinName) {
      if (score < 50) {
        return `Only ${50 - score} jumps short of clearing 50...😭 Score: ${score}/50 (Max Combo ${combo} | ${charName} x ${skinName})\nCan you survive the 50-Jump Trial? #RhythmRope50`;
      }
      return `50-JUMP TRIAL CLEARED!! 🏆 Final Score: ${score} (Max Combo ${combo} | ${charName} x ${skinName})\nTry beating my record! #RhythmRope50`;
    },
  },
};

export const LANG_ORDER = ['ja', 'zh', 'en'];

let currentLang = 'zh';

export function initLang(forceZh = false) {
  if (forceZh) {
    currentLang = 'zh';
    return currentLang;
  }
  try {
    const q = new URLSearchParams(location.search).get('lang');
    if (q && DICT[q]) { currentLang = q; return currentLang; }
    const saved = localStorage.getItem(STORAGE_LANG_KEY);
    if (saved && DICT[saved]) { currentLang = saved; return currentLang; }
    const nav = ((navigator.language || '') + '').toLowerCase();
    if (nav.startsWith('ja')) currentLang = 'ja';
    else if (nav.startsWith('zh')) currentLang = 'zh';
    else if (nav.startsWith('en')) currentLang = 'en';
  } catch (_) {}
  return currentLang;
}

export function getLang() { return currentLang; }
export function setLang(code, lockZh = false) {
  if (lockZh) { currentLang = 'zh'; return currentLang; }
  if (DICT[code]) {
    currentLang = code;
    try { localStorage.setItem(STORAGE_LANG_KEY, code); } catch (_) {}
  }
  return currentLang;
}
export function cycleLang(lockZh = false) {
  if (lockZh) return 'zh';
  const idx = LANG_ORDER.indexOf(currentLang);
  return setLang(LANG_ORDER[(idx + 1) % LANG_ORDER.length], false);
}
export function T() { return DICT[currentLang] || DICT.zh; }
export function tierNameFor(score) {
  const rows = T().tiers;
  for (const [minS, name] of rows) {
    if (score >= minS) return name;
  }
  return rows[rows.length - 1][1];
}
