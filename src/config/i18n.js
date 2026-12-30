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
    feedBadge: '★ 15 跳花式试炼 · 所见武器直接开甩',
    feedTrickLive: (trickName, skinName) => `✦ 花式演示【${trickName}】· ${skinName}`,
    trickDemoIdle: '✦ 花式动作演示：点击预览 5 大花式 ▶',
    trickDemoActive: (name, idx, total) => `✦ 花式演示 (${idx}/${total})：【${name}】 ▶`,
    tricks: {
      boxer: '钟摆鬼步',
      crisscross: '交叉花式跳',
      sideswing: '八字侧甩',
      double: '极速双摇',
      hayabusa: '交叉双摇·隼',
    },
    feedCta: '👆 轻触画面中央 · 接管 15 跳试炼',
    feedEnterDetailBtn: (n = 0) => n > 0 ? `🎁 进完整版开盲盒 (${n}个) ▶` : '🔥 开启 50 跳完整版 · 换装开盲盒 ▶',
    feedEnterDetailMini: (n = 0) => n > 0 ? `🎁 开盲盒 (${n}) · 进50跳完整版 ▶` : '⚡ 直入 50 跳完整版 · 换人换绳 ▶',
    feedClearTitle: '15 跳试炼通关！',
    feedEpicClearTitle: (clears) => clears >= 50 ? `🏆 试炼封神 · 狂飙 ${clears} 跳！` : `🎉 15 跳试炼通关！（连闯 ${clears} 跳）`,
    feedFailTitle: '试炼未完成',
    feedToDetailTip: '解锁 50 跳三段疾风试炼 · 4 大角色 · 魔性盲盒武器\n点击下方按钮立即进入完整版！',
    liveUnlockBanner: (name) => `🎁 新盲盒到手：【${name}】！结算即开箱`,
    summarizeUnlocks: (list, inFeed) => {
      const shown = list.slice(0, 2).join(' / ');
      const tail = list.length > 2 ? `等 ${list.length} 款盲盒` : '';
      return inFeed
        ? `🎁 已解锁【${shown}】${tail}\n点下方按钮进完整版开箱！`
        : `★ 本局新解锁：【${shown}】${tail}！`;
    },
    bestPill: (n, cleared) => cleared ? `最高纪录：${n} 下 ★已通关` : `最高纪录：${n} / 50 下`,
    startBtn: '开 始 试 炼',
    lockedBtn: (n) => `★ 满 ${n} 下揭晓隐藏角色`,
    unlockHint: (n) => `单局达到 ${n} 下揭晓该神秘隐藏角色！`,
    secretGoalName: '神秘隐藏角色',
    secretNames: {
      panda: '★ 隐藏角色 ① · ？？？',
      duck:  '★★ 终极隐藏角色 · ？？？',
    },
    ropePrefix: '武器',
    ropeNextTip: (name, score) => `满 ${score} 下解锁【${name}】`,
    goal50Remain: (rem) => `距 50 跳通关还差 ${rem} 下`,
    endlessTag: '★ 50跳已通关 · 无尽魔王冲榜中 ★',
    warmupHint: '跟准底鼓 · 外圈重合就点！',
    stage1Banner: 'STAGE 1 · 104 BPM 热身试炼',
    stage2Banner: '🔥 STAGE 2 · 120 BPM 疾风加速！',
    stage3Banner: '⚡ STAGE 3 · 136 BPM 决战最后15跳！',
    clear50Banner: '🏆 50 跳封神通关！进入无尽冲榜！',
    crossWarn: '✦ 花式【交叉跳】：绳交 X 字踩拍起跳 (+2)',
    doubleWarn: '⚡ 花式【极速双摇】：滞空再点 1 下 (+3)',
    feintWarn: '∞ 花式【八字侧甩】：侧甩 1 拍别跳，回正再点 (+5)',
    hayabusaWarn: '🔥 终极花式【交叉双摇·隼】：滞空再点 1 下 (+6)',
    feverBanner: (taps, sec, skinKey = 'classic') => {
      if (sec <= 2) return `⏳ 音速冲刺倒计时 ${Math.ceil(sec)}s`;
      const tagMap = {
        scallion: '🥬 大葱音速狂飙',
        ramen: '🍜 拉面热浪狂飙',
        cable: '⚡ 120W超频狂飙',
        laser: '⚔️ 赛博光刃狂飙',
        classic: '🎆 甲子园金焰狂飙',
      };
      return `${tagMap[skinKey] || tagMap.classic} · 踩拍一跳抵3跳！(已冲 +${taps * 3})`;
    },
    starHint: '★ 头顶高空星：卡准 PERFECT 或空中再点 1 下跃起夺星！',
    starGrabFloat: '+3 ★高空夺星!',
    turboDashFloat: '+3 音速狂飙!',
    spotlightBanner: (done, total) => `🎧 夜祭追光盲跳 (${done}/${total})：绳影隐去 · 听准鼓点起跳！`,
    spotlightClearBanner: '🌟 听声盲跳 4 连封神！全场沸腾 (+8)！',
    spotlightClearFloat: '+8 ★盲跳封神!',
    foeShowcasePill: (clears, skinName) => `⚔️ 好友战书：TA 拿【${skinName}】倒在第 ${clears} 跳！敢当场超越吗？`,
    foeTombLabel: (clears) => `${clears}跳 破防地`,
    foeCrushedBanner: (clears) => `⚔️ 当场超越！已踏平好友第 ${clears} 跳破防墓碑 (+5)！`,
    foeCrushedFloat: '+5 ⚔️超越好友!',
    foeCrushedReport: (clears) => `⚔️ 已成功处刑好友 ${clears} 跳纪录！反手发新战书`,
    foeFailedReport: (clears, diff) => `⚔️ 距好友 ${clears} 跳战书仅差 ${diff} 下！再来一把反杀`,
    bonk1: '💥 破防！配饰飞了 · 还剩 2 次机会！',
    bonk2: '😱 炸毛警报！仅剩最后 1 次机会！',
    koText: '💫 彻底破防坐地…',
    reportClear: '★ 50跳试炼通关战报',
    reportFail: (rem) => rem <= 5 ? `惜败！仅差 ${rem} 下通关` : '试炼破防战报',
    unitJump: '下',
    statsLine: (combo, best, tricks = 0) => tricks > 0
      ? `最长连跳 ${combo} 下 · 花式 ${tricks} 次 · 最佳 ${best} 下`
      : `最长连跳 ${combo} 下 · 历史最佳 ${best} 下`,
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
      girl: '球场看板娘·美咲',
      boy: '街头鬼步舞娘·小葵',
      panda: '熊猫丸子娘·桃桃',
      duck: '剑道部黑长直·凛',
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
      panda: '【隐藏角色 ① 解禁】熊猫双丸子元气看板娘参战！',
      duck: '【50跳终极隐藏角色】剑道部黑长直学姐·凛华丽参战！',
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
    tweetText(score, combo, charName, skinName, tricks = 0, clears = score, crushedFoe = null) {
      const trickBit = tricks > 0 ? `｜花式 ${tricks} 次` : '';
      if (crushedFoe) {
        return `当场处刑成功⚔️！刚把好友的第 ${crushedFoe} 跳墓碑踩在脚下，一路冲到 ${clears} 跳（得分 ${score}｜${charName} × ${skinName}）！\n新战书立在这了，谁敢点链接来破？ #跳绳大试炼50 #花式跳绳 #RhythmRope`;
      }
      if (clears < 50) {
        return `我在第 ${clears} 跳破防了😭（差 ${50 - clears} 下通关下班｜得分 ${score} · 连击 ${combo}${trickBit}｜${charName} × ${skinName}）\n战书墓碑已立在第 ${clears} 跳，点链接当场超越我👇 #跳绳大试炼50 #花式跳绳 #RhythmRope`;
      }
      return `50 跳试炼封神通关！！🏆 一路狂飙到 ${clears} 跳 / ${score} 分（连击 ${combo}${trickBit}｜${charName} × ${skinName}）\n夜祭盲跳+音速冲刺全破，谁敢点链接破我的墓碑👇 #跳绳大试炼50 #花式跳绳 #RhythmRope`;
    },
  },

  ja: {
    code: 'ja',
    badge: '日本語',
    title: 'なわとび試練 50！',
    subHook: 'バイト看板娘の居残り特訓：連続 50 回クリアで退勤！',
    subStakes: '引っかかるたび赤面ハプニング発生（ライフ 3 つ）',
    feedBadge: '★ 15回フリースタイル試練 · ネタ縄で即ジャンプ',
    feedTrickLive: (trickName, skinName) => `✦ 技デモ【${trickName}】· ${skinName}`,
    trickDemoIdle: '✦ スゴ技プレビュー：タップで5大花式技を見る ▶',
    trickDemoActive: (name, idx, total) => `✦ 技プレビュー (${idx}/${total})：【${name}】 ▶`,
    tricks: {
      boxer: 'シャッフルステップ',
      crisscross: 'あや跳び・交差',
      sideswing: '8の字サイドスイング',
      double: '高速二重跳び',
      hayabusa: '奥義・はやぶさ',
    },
    feedCta: '👆 画面中央タップで即ジャンプ！',
    feedEnterDetailBtn: (n = 0) => n > 0 ? `🎁 完全版でガチャ開封 (${n}個) ▶` : '🔥 50回完全版＆キャラ変更へ ▶',
    feedEnterDetailMini: (n = 0) => n > 0 ? `🎁 ガチャ (${n}) · 完全版へ ▶` : '⚡ 50回完全版へ進む ▶',
    feedClearTitle: '15回ノルマ達成！',
    feedEpicClearTitle: (clears) => clears >= 50 ? `🏆 伝説達成 · 連続 ${clears} 回突破！` : `🎉 15回試練クリア！（${clears} 回）`,
    feedFailTitle: '特訓失敗…！',
    feedToDetailTip: '本番「50回 3段階スピード試練」＆4大キャラ解放\n下のボタンから完全版へ進もう！',
    liveUnlockBanner: (name) => `🎁 新ガチャ獲得：【${name}】！`,
    summarizeUnlocks: (list, inFeed) => {
      const shown = list.slice(0, 2).join(' / ');
      const tail = list.length > 2 ? ` 他 全${list.length}種` : '';
      return inFeed
        ? `🎁【${shown}】${tail} 獲得！\n下のボタンから完全版で即開封！`
        : `★ 新アンロック：【${shown}】${tail}！`;
    },
    bestPill: (n, cleared) => cleared ? `自己ベスト：${n} 回 ★50回達成済` : `自己ベスト：${n} / 50 回`,
    startBtn: '特訓スタート',
    lockedBtn: (n) => `★ ${n} 回達成で隠しキャラ解放`,
    unlockHint: (n) => `1プレイ ${n} 回達成でシークレット解放！`,
    secretGoalName: '秘密の隠しキャラ',
    secretNames: {
      panda: '★ 隠しキャラ① · ？？？',
      duck:  '★★ 50回制覇シークレット · ？？？',
    },
    ropePrefix: 'なわ',
    ropeNextTip: (name, score) => `${score}回で【${name}】解放`,
    goal50Remain: (rem) => `退勤ノルマ50回まで あと ${rem} 回！`,
    endlessTag: '★ 50回ノルマ達成！エンドレス突入 ★',
    warmupHint: 'ドラムの「ドン！」に合わせてタップ！',
    stage1Banner: 'STAGE 1 · 104 BPM ウォームアップ',
    stage2Banner: '🔥 STAGE 2 · 120 BPM 疾風ラッシュ！',
    stage3Banner: '⚡ STAGE 3 · 136 BPM ラスト15回！',
    clear50Banner: '🏆 50回クリア達成！！エンドレス突入！',
    crossWarn: '✦ 花式【あや跳び】：クロスに合わせてタップ (+2)',
    doubleWarn: '⚡ 花式【二重跳び】：空中で再タップ (+3)',
    feintWarn: '∞ 花式【8の字スイング】：横振り1拍待ってタップ (+5)',
    hayabusaWarn: '🔥 奥義【はやぶさ】：空中で再タップ (+6)',
    feverBanner: (taps, sec, skinKey = 'classic') => {
      if (sec <= 2) return `⏳ 音速ダッシュ残り ${Math.ceil(sec)}秒`;
      const tagMap = {
        scallion: '🥬 ネギ音速ダッシュ',
        ramen: '🍜 屋台ラーメン爆走',
        cable: '⚡ 120W超電撃ダッシュ',
        laser: '⚔️ サイバー光刃ダッシュ',
        classic: '🎆 ナイター黄金ダッシュ',
      };
      return `${tagMap[skinKey] || tagMap.classic} · 1ジャンプで3回分突破！(計 +${taps * 3})`;
    },
    starHint: '★ 頭上スター出現：PERFECT か空中再タップでハイジャンプ獲得！',
    starGrabFloat: '+3 ★スター獲得!',
    turboDashFloat: '+3 音速ダッシュ!',
    spotlightBanner: (done, total) => `🎧 暗転スポットライト試練 (${done}/${total})：耳でビートを聴いて跳べ！`,
    spotlightClearBanner: '🌟 暗転ブラインド4連成功！！会場大熱狂 (+8)！',
    spotlightClearFloat: '+8 ★神リズム!',
    foeShowcasePill: (clears, skinName) => `⚔️ 挑戦状：【${skinName}】で ${clears} 回目に散った友人の墓標を超えろ！`,
    foeTombLabel: (clears) => `${clears}回 散華の地`,
    foeCrushedBanner: (clears) => `⚔️ 挑戦状撃破！！友人の ${clears} 回記録を抜き去った (+5)！`,
    foeCrushedFloat: '+5 ⚔️記録撃破!',
    foeCrushedReport: (clears) => `⚔️ 友人の ${clears} 回記録を完全撃破！新たな挑戦状を送ろう`,
    foeFailedReport: (clears, diff) => `⚔️ 友人の ${clears} 回記録まであと ${diff} 回！リベンジなるか`,
    bonk1: '💥 あぶないっ！帽子が飛んだ（残り2ライフ）',
    bonk2: '😱 涙目ピンチ！あと1回ミスで終了！',
    koText: '💫 ぺたん…限界ダウン…',
    reportClear: '★ 50回クリア達成リザルト',
    reportFail: (rem) => rem <= 5 ? `惜しい！あと ${rem} 回でクリア…` : '居残り特訓リザルト',
    unitJump: '回',
    statsLine: (combo, best, tricks = 0) => tricks > 0
      ? `最大コンボ ${combo} · 花式技 ${tricks} 回 · ベスト ${best}`
      : `最大コンボ ${combo} 回 · ベスト ${best} 回`,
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
      girl: '球場バイト娘·美咲',
      boy: 'ストリート舞娘·アオイ',
      panda: 'パンダお団子娘·モモ',
      duck: '剣道部黒髪エース·リン',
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
      panda: '【シークレット①解放】パンダお団子ヘアの看板娘が参戦！',
      duck: '【50回制覇シークレット】黒髪姫カットの剣道部先輩・リン解放！',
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
    tweetText(score, combo, charName, skinName, tricks = 0, clears = score, crushedFoe = null) {
      const trickBit = tricks > 0 ? `｜スゴ技 ${tricks}回` : '';
      if (crushedFoe) {
        return `挑戦状を返り討ち⚔️！友人の ${crushedFoe} 回の墓標を飛び越えて ${clears} 回到達（スコア ${score}｜${charName} × ${skinName}）！\n次は私の墓標を超えられる？👇 #なわとび試練50 #フリースタイル縄跳び #RhythmRope`;
      }
      if (clears < 50) {
        return `${clears} 回目で撃沈…あと ${50 - clears} 回で退勤だったのに😭（スコア ${score} · コンボ ${combo}${trickBit}｜${charName} × ${skinName}）\n${clears} 回目に墓標を立てたよ。リンクから私の記録を抜いてみて👇 #なわとび試練50 #RhythmRope`;
      }
      return `連続50回試練クリア達成！！🏆 ${clears} 回突破 / スコア ${score}（最大コンボ ${combo}${trickBit}｜${charName} × ${skinName}）\n暗転ブラインド＆音速ダッシュ制覇！この墓標を超えられる？👇 #なわとび試練50 #RhythmRope`;
    },
  },

  en: {
    code: 'en',
    badge: 'EN',
    title: '50-Jump Rope Trial!',
    subHook: "Stadium Girl's Overtime Bet: Jump 50x to clock out!",
    subStakes: 'Every trip triggers a clumsy meltdown (3 Hearts)',
    feedBadge: '★ 15-Jump Freestyle Trial · Tap on Beat',
    feedTrickLive: (trickName, skinName) => `✦ Freestyle [${trickName}] · ${skinName}`,
    trickDemoIdle: '✦ Freestyle Tricks: Tap to preview 5 viral moves ▶',
    trickDemoActive: (name, idx, total) => `✦ Freestyle (${idx}/${total}): [${name}] ▶`,
    tricks: {
      boxer: 'Shuffle Boxer Step',
      crisscross: 'Criss-Cross',
      sideswing: 'Figure-8 Side Swing',
      double: 'Double-Under',
      hayabusa: 'Hayabusa Cross-2x',
    },
    feedCta: '👆 TAP STAGE TO TAKE OVER!',
    feedEnterDetailBtn: (n = 0) => n > 0 ? `🎁 UNBOX (${n}) IN FULL 50x MODE ▶` : '🔥 PLAY FULL 50-JUMP & HEROES ▶',
    feedEnterDetailMini: (n = 0) => n > 0 ? `🎁 UNBOX (${n}) · FULL 50x ▶` : '⚡ ENTER FULL 50x GAUNTLET ▶',
    feedClearTitle: '15-JUMP TRIAL CLEARED!',
    feedEpicClearTitle: (clears) => clears >= 50 ? `🏆 GODLIKE · ${clears} JUMPS CLEARED!` : `🎉 15-JUMP TRIAL CLEARED! (${clears}x)`,
    feedFailTitle: 'TRIAL TRIPPED!',
    feedToDetailTip: 'Unlock 50-Jump 3-Stage Rush, 4 Heroes & Meme Weapons\nTap the button below to enter Full Mode!',
    liveUnlockBanner: (name) => `🎁 NEW BLIND BOX: [${name}] UNLOCKED!`,
    summarizeUnlocks: (list, inFeed) => {
      const shown = list.slice(0, 2).join(' / ');
      const tail = list.length > 2 ? ` +${list.length - 2} more` : '';
      return inFeed
        ? `🎁 Unlocked [${shown}]${tail}!\nTap below to unbox in Full Mode!`
        : `★ NEW UNLOCK: [${shown}]${tail}!`;
    },
    bestPill: (n, cleared) => cleared ? `BEST: ${n} JUMPS ★CLEARED` : `BEST: ${n} / 50 JUMPS`,
    startBtn: 'START TRIAL',
    lockedBtn: (n) => `★ REACH ${n} FOR SECRET HERO`,
    unlockHint: (n) => `Reach ${n} jumps in one run to reveal this Secret Hero!`,
    secretGoalName: 'Mystery Secret Hero',
    secretNames: {
      panda: '★ SECRET HERO #1 · ???',
      duck:  '★★ 50-JUMP SECRET SSR · ???',
    },
    ropePrefix: 'ROPE',
    ropeNextTip: (name, score) => `${score}x unlocks [${name}]`,
    goal50Remain: (rem) => `${rem} JUMPS LEFT TO CLEAR 50!`,
    endlessTag: '★ 50 CLEARED · ENDLESS OVERDRIVE ★',
    warmupHint: 'Tap right on the KICK DRUM beat!',
    stage1Banner: 'STAGE 1 · 104 BPM WARM-UP',
    stage2Banner: '🔥 STAGE 2 · 120 BPM SPEED RUSH!',
    stage3Banner: '⚡ STAGE 3 · 136 BPM FINAL 15!',
    clear50Banner: '🏆 50 JUMPS CLEARED! ENDLESS UNLOCKED!',
    crossWarn: '✦ CRISS-CROSS: Jump through the X-loop! (+2)',
    doubleWarn: '⚡ DOUBLE-UNDER: Tap again mid-air! (+3)',
    feintWarn: '∞ FIGURE-8 SWING: Hold 1 beat, then jump! (+5)',
    hayabusaWarn: '🔥 HAYABUSA CROSS-2X: Tap mid-air! (+6)',
    feverBanner: (taps, sec, skinKey = 'classic') => {
      if (sec <= 2) return `⏳ TURBO DASH ENDS IN ${Math.ceil(sec)}s`;
      const tagMap = {
        scallion: '🥬 SCALLION TURBO DASH',
        ramen: '🍜 RAMEN BLAZE DASH',
        cable: '⚡ 120W OVERCLOCK DASH',
        laser: '⚔️ CYBER BLADE DASH',
        classic: '🎆 GOLDEN TURBO DASH',
      };
      return `${tagMap[skinKey] || tagMap.classic} · 1 JUMP = 3x PROGRESS! (+${taps * 3})`;
    },
    starHint: '★ SKY STAR OVERHEAD: Hit PERFECT or Double-Tap mid-air to snatch it!',
    starGrabFloat: '+3 ★SKY STAR!',
    turboDashFloat: '+3 TURBO ×3!',
    spotlightBanner: (done, total) => `🎧 SPOTLIGHT BLIND TRIAL (${done}/${total}): Trust the drum beat!`,
    spotlightClearBanner: '🌟 4x BLIND SPOTLIGHT CLEARED! CROWD GOES WILD (+8)!',
    spotlightClearFloat: '+8 ★BLIND ACE!',
    foeShowcasePill: (clears, skinName) => `⚔️ RIVAL DARE: They wiped out at Jump ${clears} with [${skinName}]! Beat them!`,
    foeTombLabel: (clears) => `RIP @ ${clears}x`,
    foeCrushedBanner: (clears) => `⚔️ RIVAL CRUSHED! Passed their Jump ${clears} tombstone (+5)!`,
    foeCrushedFloat: '+5 ⚔️RIVAL BEAT!',
    foeCrushedReport: (clears) => `⚔️ Crushed Rival's Jump ${clears} tombstone! Send a tougher dare`,
    foeFailedReport: (clears, diff) => `⚔️ Only ${diff} jumps short of Rival's ${clears}x tombstone! Rematch!`,
    bonk1: '💥 BONK! Hat flew off! (2 Hearts left)',
    bonk2: '😱 LAST HEART! Hold it together!',
    koText: '💫 Total wipeout...',
    reportClear: '★ 50-JUMP VICTORY REPORT',
    reportFail: (rem) => rem <= 5 ? `SO CLOSE! Only ${rem} left!` : 'OVERTIME TRIAL REPORT',
    unitJump: 'x',
    statsLine: (combo, best, tricks = 0) => tricks > 0
      ? `MAX COMBO ${combo} · TRICKS ${tricks} · BEST ${best}`
      : `MAX COMBO ${combo} · BEST ${best}`,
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
      girl: 'Stadium Girl · Misaki',
      boy: 'Street Shuffle · Aoi',
      panda: 'Panda Girl · Momo',
      duck: 'Kendo JK Ace · Rin',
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
      panda: '[SECRET #1 REVEALED] Panda-Bun Poster Girl Momo joins!',
      duck: '[50-JUMP SECRET SSR] Black-Haired Kendo Ace Rin unlocked!',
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
    tweetText(score, combo, charName, skinName, tricks = 0, clears = score, crushedFoe = null) {
      const trickBit = tricks > 0 ? ` | Tricks ${tricks}` : '';
      if (crushedFoe) {
        return `RIVAL TOMBSTONE CRUSHED⚔️! Leapt right past their Jump ${crushedFoe} grave and pushed to ${clears} jumps (Score ${score} | ${charName} x ${skinName})!\nMy new tombstone is waiting—dare to beat it?👇 #RhythmRope50 #JumpRope`;
      }
      if (clears < 50) {
        return `Wiped out at Jump ${clears}😭 (${50 - clears} short of clearing 50 | Score ${score} · Combo ${combo}${trickBit} | ${charName} x ${skinName})\nMy tombstone stands at Jump ${clears}—click to beat my ghost👇 #RhythmRope50 #JumpRope`;
      }
      return `50-JUMP GAUNTLET CLEARED!! 🏆 Reached ${clears} jumps / Score ${score} (Max Combo ${combo}${trickBit} | ${charName} x ${skinName})\nSpotlight blind-jumps & Turbo Dash conquered! Beat my tombstone👇 #RhythmRope50 #JumpRope`;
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
    /* @WEB_ONLY_START */
    const saved = localStorage.getItem(STORAGE_LANG_KEY);
    if (saved && DICT[saved]) { currentLang = saved; return currentLang; }
    /* @WEB_ONLY_END */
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
    /* @WEB_ONLY_START */
    try { localStorage.setItem(STORAGE_LANG_KEY, code); } catch (_) {}
    /* @WEB_ONLY_END */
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
