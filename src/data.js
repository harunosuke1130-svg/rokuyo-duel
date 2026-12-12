/*
 * 六耀の決闘 — ゲームデータ
 * 数値・キャラクター・技・スキル・属性相性はすべてこのファイルで編集できます。
 * ブラウザでは window.RikuyouData、Node では module.exports として読み込まれます。
 */
(function (global) {
  'use strict';

  /* ---------- 全体設定 ---------- */
  const CONFIG = {
    TEAM_SIZE: 6,              // 編成する人数
    FRONT_SIZE: 3,             // 前衛の枠数（残りは後衛）
    LOADOUT_SIZE: 6,           // 出目に割り当てる技の数（1〜6）
    LOADOUT_POWER_MARGIN: 5,   // 技の入れ替えで、初期構成の技力（攻撃＋回復の合計）をどれだけ超えてよいか（Lv1のとき）
    LEVEL: {
      max: 999,                // レベルの上限（実質いつまでも上げられる）
      capStep: 30,             // 30レベルごとに止まり、限界突破（結晶）で次の30レベルへ進める
      // 1レベル上がるごとの上昇量。to までのレベルにその値を使う（Lv31〜90 は HP だけ少し緩く、Lv91〜 はしっかり緩く）
      //   hp＝最大HP（基礎値に対する%）、atk＝攻撃力・回復力の伸び（POWER.growthPer を参照）、power＝技力の上限（端数は切り捨て）
      growth: [
        { to: 30,  hp: 4, atk: 1,   power: 1 },
        { to: 90,  hp: 3, atk: 1,   power: 1 },
        { to: 999, hp: 1, atk: 0.5, power: 0.5 }
      ],
      expBase: 100,            // Lv1→2 に必要な経験値
      expStep: 50,             // 以降1レベルごとに必要経験値が増える量
      moveUnlock: [3, 6, 10]   // 技の候補の7・8・9個目が使えるようになるレベル（1〜6個目は最初から）
    },
    DICE_SIDES: 6,             // 出目の最大値（1〜6）
    // 目押し（2026-11-14〜）：振れる間はサイコロが 1→6 の順に目を変えながら回り（1 つの目は stepMs）、押した瞬間の目を「狙う」。chance の確率でその目が出る（外れたら普通に振る）
    DICE_AIM: { chance: 0.5, stepMs: 200 },
    // 攻撃力・回復力・HP（2026-11-08〜）。技の数字は倍率：ダメージ＝攻撃力×技の攻撃、回復＝回復力×技の回復。
    // スキルの「20ダメージ」なども攻撃力×20、回復スキルは回復力×数字。
    POWER: {
      hpScale: 10,                          // 最大HP＝データの maxHp × 10（×属性の補正）
      stars: { 1: 8, 2: 9, 3: 10, 4: 10 },  // ★ごとの攻撃力・回復力の基準
      boss: 10,                             // ダンジョンの敵の攻撃力・回復力（属性の補正なし）
      growthPer: 15,                        // 攻撃力・回復力＝基準×(1＋LEVEL.growth の atk の合計÷15)。Lv1 で 10 なら Lv30 で約 29
      // 属性の特色（攻撃力・回復力は足す数、HP は%）
      element: {
        fire:   { atk: 2,  heal: -1, hp: 0 },
        dark:   { atk: 1,  heal: 0,  hp: -5 },
        nature: { atk: 0,  heal: 1,  hp: 10 },
        water:  { atk: -1, heal: 2,  hp: 0 },
        holy:   { atk: 0,  heal: 1,  hp: 5 }
      }
    },
    // 技の効果（2026-11-09〜）：技に fx: { type, ... } を1つだけ付けられる。効果の分だけ技力（攻撃＋回復）に cost を足す
    //   drain   吸収：与えたダメージの合計の percent% だけ、使ったキャラが回復する（回復疲労の影響なし）
    //   poison  毒：当たった敵に、その陣営のターンの始めごとに「使った人の攻撃力×value」のダメージを turns 回（毒では倒れない。HP1で止まる）
    //   weaken  弱体：当たった敵の攻撃力（stat:'atk'）か回復力（stat:'heal'）を percent% 下げる。その敵の陣営のターン turns 回ぶん
    //   multi   連撃：hits 回に分けて当てる（合計はほぼ同じ。結界は最初の1回だけを軽くして消える）
    //   pinch   反撃：使ったキャラの HP が最大の under% 以下（ピンチ）なら、攻撃が mult 倍
    //   guard   守り：使ったキャラに「4分の1結界」（次に受ける防げるダメージ1回を QUARTER_BARRIER 倍）
    // 特性（キャラの trait: { name, text, effects }。★3以上に1つ。2026-11-09〜）：
    //   pursuit 追撃（相手の前衛が HP under% 以下なら、通常技がもう1回。2回目は1回目の percent%）
    //   firstStrike 先手（自分の陣営の最初のターンだけ通常技の攻撃 mult 倍）
    //   guts 根性（1戦に1回、倒れるダメージでも HP1 で耐える。HP が2以上のとき）
    //   poisonResist 毒に強い（毒にならない）
    // リーダースキル counter（反撃）：味方の誰でも、自分の HP が under% 以下なら通常技の攻撃 mult 倍（技の効果の反撃とは重ならない）
    MOVE_FX_COST: { drain: 4, poison: 5, weaken: 5, multi: 2, pinch: 3, guard: 6 },
    QUARTER_BARRIER: 0.25,
    ADVANTAGE_MULTIPLIER: 1.05, // 属性有利の倍率（ここ1か所で変更）
    BARRIER_MULTIPLIER: 0.5,   // 琥珀の結界の被ダメージ倍率
    FATIGUE: {
      normalUntilRound: 15,    // この巡までは回復100%
      stepPercent: 10,         // 以降1巡ごとに減る割合（ポイント）
      minPercent: 25           // 最低割合
    }
  };

  /* ---------- 属性 ---------- */
  // 新しい属性を追加した場合、ELEMENT_ADVANTAGE に書かなければ常に1倍になります。
  const ELEMENTS = {
    fire:   { name: '猛火', color: '#e2673b' },   // 内部ID（fire など）は変えない。表示名だけ
    water:  { name: '水脈', color: '#3d93d6' },
    nature: { name: '自然', color: '#5fae55' },
    holy:   { name: '聖光', color: '#e8cf6a' },
    dark:   { name: '呪闇', color: '#9a6ad6' }
  };

  /*
   * ---------- キャラクターのランク（★の数） ----------
   * キャラ固有のランク。レベル・残りHP・技の付け替えでは変わらない。
   * 比較の値 ＝ 基礎HP ＋ 初期構成（出目1〜6）の通常技の攻撃の平均 ＋ 回復の平均
   *   （攻撃しない技の攻撃・回復しない技の回復は0。固有スキル・リーダースキル・属性・一時強化は含めない）
   * thresholds は上の星から順に「この値以上ならこの星」。どれにも届かなければ base。
   * ダンジョンのボスには付けない（雑魚・中ボス・大ボスで表示）。
   */
  const RANKS = {
    base: 1,
    thresholds: [{ stars: 4, minScore: 195 }, { stars: 3, minScore: 130 }, { stars: 2, minScore: 110 }]
  };

  // 攻撃側 → 有利を取れる防御側の属性
  const ELEMENT_ADVANTAGE = {
    water:  ['fire'],
    fire:   ['nature'],
    nature: ['water'],
    holy:   ['dark'],
    dark:   ['holy']
  };

  /*
   * ---------- キャラクター ----------
   * moves: 技の候補（8個以上）。atk=攻撃、heal=回復（両方あれば両方発動）
   *        先頭6個が初期の「出目1〜6」。プレイヤーは6個を選んで順番を入れ替えられる（技力の上限あり）
   * leaderSkill.effects の種類（リーダーにしたときだけ、戦闘中ずっと有効）:
   *   maxHp            {scope:'all', percent}       味方の最大HP・初期HPを上げる
   *   atkBonus         {scope:'all'|'element', element, value}  通常技の攻撃に加算（攻撃0の技は除く）
   *   healBonus        {value}                     通常技の回復に加算（回復0の技は除く）
   *   skillDamageBonus {value}                     固有スキルの直接ダメージに加算
   *   skillHealBonus   {value}                     固有スキルの回復に加算
   *   startBarrier                                 戦闘開始時、味方前衛全員に結界
   *   regen            {value}                     自分のターンの開始時、味方の生存前衛全員をそれぞれ回復（回復疲労の影響を受ける）
   *   lowDice          {dice:[1,2], atk, heal}     出目が dice のどれかのとき、味方の通常技の攻撃に atk・回復に heal を加算（攻撃0・回復0の技は除く）
   *   presents         {value}                     自分のターンの開始時、固有スキルの残り待ちがいちばん長い味方（生存）の待ちを value 減らす（サンタクロース専用・2026-12-06〜）
   *   punish           {value}                     お仕置き：敵が固有スキルを使うたび、使った敵に「リーダーの攻撃力×value」のダメージ（これでは倒れない。HP1で止まる。クランプス専用・2026-12-07〜）
   *   evergreen        {value}                     常緑：味方の前衛が倒れるたび、残った味方の前衛全員を「リーダーの回復力×value」ずつ回復（回復疲労の影響あり。柊冠の冬王専用・2026-12-11〜）
   *   thorns           {percent}                   棘：敵の通常技で味方の前衛がダメージを受けると、使った敵にその合計の percent% が返る（棘では倒れない。HP1で止まる。星4専用）
   * skill.effects の種類:
   *   atkMultiplier {value}          このターンの通常技の攻撃を value 倍
   *   atkBonus      {value}          このターンの通常技の攻撃に加算（攻撃0の技には加算しない）
   *   heal          {amount}         味方の生存前衛全員をそれぞれ回復
   *   giftHeal      {amount}         後衛も含めた味方の生存キャラ全員をそれぞれ回復（サンタクロース専用・2026-12-06〜）
   *   shackle       {value}          敵の生存キャラ全員（後衛も）の固有スキルの待ちを value 増やす（各自の待ちの最大まで。クランプス専用・2026-12-07〜）
   *   frostfall     {percent}        敵の生存前衛全員に、それぞれ今のHPの percent% のダメージ（結界は有効。これでは倒れない。柊冠の冬王専用・2026-12-11〜）
   *   barrier                        味方の生存前衛全員に結界（すでに持つキャラは変化なし）
   *   reroll                         確定した数字を振り直す
   *   damage        {amount, ignoreDefense}  敵の生存前衛全員にそれぞれ直接ダメージ（属性倍率なし）
   *   poison        {value, turns}   敵の生存前衛全員を毒にする（ターンの始めに攻撃力×value を turns 回。毒では倒れない・毒に強い敵には効かない。星4専用）
   *   chooseDice                     確定した数字を、使う人が1〜6から選んだ数字に変える（星4専用。CPU は一番よい数字を選ぶ）
   *   fatigueReset  {rounds}         味方の回復疲労をなくす（この巡から数え直し。回復量が100%に戻る）。rounds があればその巡数ぶんだけ戻す。
   *                                  1戦に1回まで（陣営ごと。2回目以降は何もしない）。heal より前に書くと、その回復にも効く
   * 通常技の攻撃は「敵の生存前衛全員」、回復は「味方の生存前衛全員」に、それぞれ全量が入ります。
   * subTypes: 副属性（表示・分類のみ。複数追加可）
   */
  const CHARACTERS = [
    {
      id: 'ryogen', name: '燎原の剣士', glyph: '燎', maxHp: 120, element: 'fire',
      subTypes: ['騎士', '剣士'],
      leaderSkill: { name: '騎士団の先陣', text: '味方全員の通常技の攻撃の数字+3（攻撃0の技は除く）。', effects: [{ type: 'atkBonus', scope: 'all', value: 3 }] },
      trait: { name: '追撃の剣', text: '追撃：相手の前衛がピンチ（HP3割以下）なら、通常技がもう1回当たる（2回目は1回目の半分）。', effects: [{ type: 'pursuit', percent: 50, under: 30 }] },
      moves: [
        { name: '火花', atk: 8, heal: 0 },
        { name: '斬り払い', atk: 14, heal: 0 },
        { name: '紅蓮の一閃', atk: 32, heal: 0 },
        { name: '息を整える', atk: 0, heal: 20 },
        { name: '炎の輪', atk: 22, heal: 0 },
        { name: '燃え尽きる刃', atk: 35, heal: 0, fx: { type: 'pinch', mult: 2, under: 30 } },
        { name: '焔の構え', atk: 18, heal: 6 },
        { name: '灰燼の突き', atk: 26, heal: 0 },
        { name: '残り火', atk: 4, heal: 8 }
      ],
      skill: {
        name: '紅蓮の誓い', cd: 4,
        text: 'このターンに使う通常技の攻撃を2倍にする。回復は倍にしない。',
        effects: [{ type: 'atkMultiplier', value: 2 }]
      }
    },
    {
      id: 'gessen', name: '月泉の巫女', glyph: '月', maxHp: 100, element: 'holy',
      subTypes: ['巫女', '治癒師'],
      leaderSkill: { name: '月泉の加護', text: '味方全員の通常技の回復の数字+4（回復0の技は除く）。', effects: [{ type: 'healBonus', value: 4 }] },
      moves: [
        { name: '泉の祝福', atk: 0, heal: 39 },
        { name: '月のしずく', atk: 10, heal: 13 },
        { name: '祈り', atk: 0, heal: 26 },
        { name: '満月の光', atk: 24, heal: 16 },
        { name: '静かな夜', atk: 0, heal: 10 },
        { name: '月光弾', atk: 16, heal: 0 },
        { name: '月影の矢', atk: 20, heal: 0 },
        { name: '癒しの雫', atk: 0, heal: 18 },
        { name: '潮満ちる祈り', atk: 6, heal: 22 }
      ],
      skill: {
        name: '月泉の祝福', cd: 3,
        text: '味方前衛全員をそれぞれ回復力×35回復する（後衛は回復しない）。',
        effects: [{ type: 'heal', amount: 35 }]
      }
    },
    {
      id: 'gyakufu', name: '逆風の射手', glyph: '風', maxHp: 95, element: 'nature',
      subTypes: ['射手', '風使い'],
      leaderSkill: { name: '追い風の号令', text: '自然属性の味方の通常技の攻撃の数字+5（攻撃0の技は除く）。', effects: [{ type: 'atkBonus', scope: 'element', element: 'nature', value: 5 }] },
      moves: [
        { name: '風穿ち', atk: 40, heal: 0 },
        { name: '双連矢', atk: 28, heal: 0 },
        { name: '牽制射撃', atk: 12, heal: 0 },
        { name: '矢をつがえる', atk: 0, heal: 0 },
        { name: '追い風', atk: 8, heal: 10 },
        { name: '風待ち', atk: 0, heal: 7 },
        { name: '鷹の目', atk: 22, heal: 0 },
        { name: 'つむじ風', atk: 14, heal: 4 },
        { name: '深呼吸', atk: 0, heal: 12 }
      ],
      skill: {
        name: '風向きの逆転', cd: 3,
        text: '確定した数字を1回振り直す。同じ数字が出ることもある。',
        effects: [{ type: 'reroll' }]
      }
    },
    {
      id: 'kohaku', name: '琥珀の守人', glyph: '琥', maxHp: 160, element: 'nature',
      subTypes: ['守護者', '剛力'],
      leaderSkill: { name: '琥珀の砦', text: '味方全員の最大HPと初期HPを10%上げる（端数切り捨て）。', effects: [{ type: 'maxHp', scope: 'all', percent: 10 }] },
      trait: { name: '不動の守人', text: '根性：1戦に1回、倒れるダメージを受けても HP1 で耐える（HP が2以上のとき）。', effects: [{ type: 'guts' }] },
      moves: [
        { name: '岩の拳', atk: 18, heal: 0 },
        { name: '琥珀の槍', atk: 18, heal: 0 },
        { name: '大地の鼓動', atk: 18, heal: 0 },
        { name: '石の刃', atk: 18, heal: 0 },
        { name: '守人の息吹', atk: 4, heal: 20, fx: { type: 'guard' } },
        { name: '地鳴り', atk: 18, heal: 0 },
        { name: '岩壁の構え', atk: 0, heal: 22 },
        { name: '琥珀砕き', atk: 26, heal: 0 },
        { name: '小石投げ', atk: 8, heal: 0 }
      ],
      skill: {
        name: '琥珀の結界', cd: 3,
        text: '味方前衛全員に結界を付ける。結界は各キャラが次に受ける防御可能なダメージ1回を半減し、そこで消える（ダメージを受けるまで何ターンでも続く）。交代しても本人に残り、他のキャラには移らない。重ねがけ不可。防御無視の攻撃では消費されない。',
        effects: [{ type: 'barrier' }]
      }
    },
    {
      id: 'yoiyami', name: '宵闇の魔術師', glyph: '宵', maxHp: 100, element: 'dark',
      subTypes: ['魔術師'],
      leaderSkill: { name: '虚空の導き', text: '味方の固有スキルのダメージの数字+5（対象1体ごと）。', effects: [{ type: 'skillDamageBonus', value: 5 }] },
      moves: [
        { name: '影のささやき', atk: 5, heal: 0 },
        { name: '星喰い', atk: 36, heal: 0 },
        { name: '夜の帳', atk: 0, heal: 16 },
        { name: '虚空の渦', atk: 34, heal: 0 },
        { name: '魔力切れ', atk: 0, heal: 0 },
        { name: '影の針', atk: 14, heal: 0 },
        { name: '闇の鎖', atk: 20, heal: 0 },
        { name: '星の瞬き', atk: 10, heal: 8 },
        { name: '深淵の囁き', atk: 28, heal: 0 }
      ],
      skill: {
        name: '虚空の穿孔', cd: 4,
        text: '敵前衛全員に、それぞれ攻撃力×20のダメージ（防御・属性を無視）。',
        effects: [{ type: 'damage', amount: 20, ignoreDefense: true }]
      }
    },
    {
      id: 'suiju', name: '翠樹の薬師', glyph: '翠', maxHp: 110, element: 'nature',
      subTypes: ['薬師', '治癒師'],
      leaderSkill: { name: '森の恵み', text: '味方の固有スキルの回復の数字+6（対象1体ごと）。', effects: [{ type: 'skillHealBonus', value: 6 }] },
      trait: { name: '薬師の心得', text: '毒に強い：毒にならない。', effects: [{ type: 'poisonResist' }] },
      moves: [
        { name: '若葉の薬', atk: 0, heal: 23 },
        { name: '棘の種', atk: 11, heal: 0, fx: { type: 'poison', value: 3, turns: 3 } },
        { name: '生命の実', atk: 0, heal: 46 },
        { name: '癒しの蔓', atk: 12, heal: 16 },
        { name: '森の目覚め', atk: 26, heal: 10 },
        { name: '木漏れ日', atk: 0, heal: 13 },
        { name: '薬草の束', atk: 0, heal: 30 },
        { name: '毒の葉', atk: 20, heal: 0 },
        { name: '芽吹き', atk: 6, heal: 6 }
      ],
      skill: {
        name: '翠樹の活力', cd: 4,
        text: '味方前衛全員をそれぞれ回復力×20回復する。さらに、このターンの通常技の攻撃の数字に10を加える（攻撃0の技には加算しない）。',
        effects: [{ type: 'heal', amount: 20 }, { type: 'atkBonus', value: 10 }]
      }
    },
    {
      id: 'raimei', name: '雷鳴の渡り鳥', glyph: '雷', maxHp: 105, element: 'holy',
      subTypes: ['クリーチャー', '雷使い'],
      leaderSkill: { name: '雷雲の先導', text: '聖光属性の味方の通常技の攻撃の数字+5（攻撃0の技は除く）。', effects: [{ type: 'atkBonus', scope: 'element', element: 'holy', value: 5 }] },
      moves: [
        { name: '羽ばたき', atk: 12, heal: 0 },
        { name: '雷の羽', atk: 20, heal: 0 },
        { name: '稲妻落とし', atk: 28, heal: 0 },
        { name: '天雷', atk: 42, heal: 0 },
        { name: 'ひと休み', atk: 0, heal: 13 },
        { name: '帯電', atk: 4, heal: 0 },
        { name: '迅雷', atk: 32, heal: 0 },
        { name: '雨宿り', atk: 0, heal: 18 },
        { name: '静電気', atk: 6, heal: 0 }
      ],
      skill: {
        name: '先駆けの雷', cd: 3,
        text: '敵前衛全員に、それぞれ攻撃力×12のダメージ（属性倍率なし・結界は有効）。',
        effects: [{ type: 'damage', amount: 12, ignoreDefense: false }]
      }
    },
    {
      id: 'mukai', name: '霧海の旅人', glyph: '霧', maxHp: 130, element: 'water',
      subTypes: ['旅人', '剣士'],
      leaderSkill: { name: '霧の帳', text: '戦闘開始時、味方前衛全員に結界を付ける（各自、次に受ける防御可能なダメージ1回を半減）。', effects: [{ type: 'startBarrier' }] },
      trait: { name: '潮風の守り', text: '毒に強い：毒にならない。', effects: [{ type: 'poisonResist' }] },
      moves: [
        { name: '潮の剣', atk: 22, heal: 0 },
        { name: '霧の休息', atk: 0, heal: 31 },
        { name: '波の刃', atk: 15, heal: 0, fx: { type: 'weaken', stat: 'atk', percent: 25, turns: 2 } },
        { name: '返し波', atk: 16, heal: 10 },
        { name: '深海の渦', atk: 34, heal: 0 },
        { name: '凪の呼吸', atk: 10, heal: 23 },
        { name: '霧隠れ', atk: 0, heal: 20 },
        { name: '渦潮の刃', atk: 26, heal: 0 },
        { name: 'しぶき', atk: 10, heal: 0 }
      ],
      skill: {
        name: '潮のめぐり', cd: 3,
        text: '敵前衛全員に、それぞれ攻撃力×12のダメージ（属性倍率なし・結界は有効）。さらに味方前衛全員をそれぞれ回復力×16回復する。',
        effects: [{ type: 'damage', amount: 12, ignoreDefense: false }, { type: 'heal', amount: 16 }]
      }
    },
    {
      // ★4（合計 HP168＋攻撃の平均12＋回復の平均16＝196）。回復役：疲労を消すスキル（1戦に1回）と、毎ターン少し回復するリーダー
      // CPU同士300戦の試算：片側だけにいると勝率約62%（★3で最も高い琥珀の守人は約57%）。決着しない戦闘なし
      id: 'aoizumi', name: '蒼泉の聖女', glyph: '蒼', maxHp: 168, element: 'water',
      subTypes: ['聖女', '治癒師'],
      leaderSkill: { name: '泉のめぐみ', text: '自分のターンの開始時に、味方前衛全員をそれぞれ回復力×5回復する（回復疲労の影響を受ける）。', effects: [{ type: 'regen', value: 5 }] },
      trait: { name: '清らかな泉', text: '毒に強い：毒にならない。', effects: [{ type: 'poisonResist' }] },
      moves: [
        { name: 'さざ波の杖', atk: 12, heal: 16 },
        { name: '清めの雫', atk: 0, heal: 24 },
        { name: '蒼の波紋', atk: 16, heal: 14 },
        { name: '泉の祈り', atk: 0, heal: 28, fx: { type: 'guard' } },
        { name: '水鏡の一閃', atk: 24, heal: 6 },
        { name: '潮騒の裁き', atk: 20, heal: 8 },
        { name: '霧雨の恵み', atk: 0, heal: 30 },
        { name: '渦潮の矛', atk: 28, heal: 2 },
        { name: '蒼泉の奇跡', atk: 14, heal: 18 }
      ],
      skill: {
        name: '蒼泉の再生', cd: 4,
        text: '回復疲労があるときは、それをなくす（この巡から数え直し、回復量が100%に戻る。1戦に1回まで。まだ疲労していないときは消さずに取っておく）。さらに味方前衛全員をそれぞれ回復力×20回復する。',
        effects: [{ type: 'fatigueReset' }, { type: 'heal', amount: 20 }]
      }
    },
    {
      // ★4（合計 HP157＋攻撃の平均26＋回復の平均15＝198）。出目を操る：好きな出目を選ぶスキルと、弱い目（1・2）を強くするリーダー
      id: 'akeboshi', name: '暁星の占星術師', glyph: '星', maxHp: 166, element: 'holy',
      subTypes: ['占星術師', '術士'],
      leaderSkill: { name: '小さき星の加護', text: '出目が1か2のとき、味方の通常技の攻撃の数字+6・回復+6（攻撃0・回復0の技は除く）。', effects: [{ type: 'lowDice', dice: [1, 2], atk: 6, heal: 6 }] },
      trait: { name: '流れ星の追い打ち', text: '追撃：相手の前衛がピンチ（HP3割以下）なら、通常技がもう1回当たる（2回目は1回目の半分）。', effects: [{ type: 'pursuit', percent: 50, under: 30 }] },
      moves: [
        { name: '星屑の矢', atk: 20, heal: 10, fx: { type: 'multi', hits: 3 } },
        { name: '星明かりの祈り', atk: 12, heal: 20 },
        { name: '流星', atk: 24, heal: 4 },
        { name: '星図の導き', atk: 16, heal: 16 },
        { name: '天球の裁き', atk: 26, heal: 0 },
        { name: '暁の癒し', atk: 10, heal: 22 },
        { name: '星降る夜', atk: 26, heal: 0 },
        { name: '明けの明星', atk: 0, heal: 28 },
        { name: '星詠みの舞', atk: 14, heal: 14 }
      ],
      skill: {
        name: '星詠みの宣告', cd: 5,
        text: '確定した出目を、1〜6から好きな数字に変える（使う人が選ぶ）。',
        effects: [{ type: 'chooseDice' }]
      }
    },
    // ---- 自動追加 2026-10-30 ----
    {
      id: 'benitetsu', name: '紅鉄の鍛冶師', glyph: '鉄', maxHp: 140, element: 'fire',
      subTypes: ['鍛冶師', '戦士'],
      leaderSkill: { name: '鍛冶場の熱気', text: '猛火属性の味方の通常技の攻撃の数字+4（攻撃0の技は除く）。', effects: [{ type: 'atkBonus', scope: 'element', element: 'fire', value: 4 }] },
      trait: { name: '熱いうちに打て', text: '先手：戦闘で自分の陣営の最初のターンだけ、通常技の攻撃1.5倍。', effects: [{ type: 'firstStrike', mult: 1.5 }] },
      moves: [
        { name: '火打ちの槌', atk: 10, heal: 0, fx: { type: 'multi', hits: 3 } },
        { name: '赤熱の一撃', atk: 20, heal: 0 },
        { name: '鍛え抜いた刃', atk: 28, heal: 0 },
        { name: '炉端の休息', atk: 0, heal: 18 },
        { name: '火の粉散らし', atk: 16, heal: 6 },
        { name: '紅鉄の大振り', atk: 30, heal: 0 },
        { name: '鉄槌の構え', atk: 22, heal: 4 },
        { name: '焼き入れ', atk: 0, heal: 22 },
        { name: '灼熱の大槌', atk: 36, heal: 0 }
      ],
      skill: {
        name: '炉の加護', cd: 4,
        text: '味方前衛全員に結界を付ける。さらに、このターンの通常技の攻撃の数字に6を加える（攻撃0の技には加算しない）。',
        effects: [{ type: 'barrier' }, { type: 'atkBonus', value: 6 }]
      }
    },
    {
      id: 'kokuyou', name: '黒曜の騎士', glyph: '曜', maxHp: 125, element: 'dark',
      subTypes: ['騎士', '守護者'],
      leaderSkill: { name: '闇夜の軍旗', text: '呪闇属性の味方の通常技の攻撃の数字+5（攻撃0の技は除く）。', effects: [{ type: 'atkBonus', scope: 'element', element: 'dark', value: 5 }] },
      trait: { name: '夜討ち', text: '追撃：相手の前衛がピンチ（HP3割以下）なら、通常技がもう1回当たる（2回目は1回目の半分）。', effects: [{ type: 'pursuit', percent: 50, under: 30 }] },
      moves: [
        { name: '黒曜の剣', atk: 18, heal: 0 },
        { name: '影踏み', atk: 24, heal: 0 },
        { name: '盾打ち', atk: 10, heal: 8 },
        { name: '夜断ち', atk: 29, heal: 0, fx: { type: 'pinch', mult: 2, under: 30 } },
        { name: '静寂の祈り', atk: 0, heal: 24 },
        { name: '闇の突進', atk: 22, heal: 0 },
        { name: '黒曜の盾', atk: 0, heal: 26 },
        { name: '闇裂き', atk: 30, heal: 0 },
        { name: '夜の誓い', atk: 14, heal: 14 }
      ],
      skill: {
        name: '黒曜の断罪', cd: 3,
        text: '敵前衛全員に、それぞれ攻撃力×16のダメージ（属性倍率なし・結界は有効）。',
        effects: [{ type: 'damage', amount: 16, ignoreDefense: false }]
      }
    },
    {
      id: 'homurao', name: '焔尾の狐', glyph: '狐', maxHp: 100, element: 'fire',
      subTypes: ['獣', '術士'],
      leaderSkill: { name: '陽だまりの尾', text: '味方全員の通常技の回復の数字+3（回復0の技は除く）。', effects: [{ type: 'healBonus', value: 3 }] },
      moves: [
        { name: '火の玉', atk: 10, heal: 0 },
        { name: '尾払い', atk: 18, heal: 0 },
        { name: '焔の舞', atk: 26, heal: 0 },
        { name: 'ぬくもりの尾', atk: 14, heal: 6 },
        { name: 'ひなたぼっこ', atk: 0, heal: 20 },
        { name: '燃える爪', atk: 20, heal: 0 },
        { name: '狐火', atk: 16, heal: 0 },
        { name: '尾の揺らめき', atk: 0, heal: 16 },
        { name: '九尾の焔', atk: 30, heal: 0 }
      ],
      skill: {
        name: '狐火の舞', cd: 4,
        text: 'このターンの通常技の攻撃を1.5倍にする（回復は変わらない）。',
        effects: [{ type: 'atkMultiplier', value: 1.5 }]
      }
    },
    {
      id: 'kagenui', name: '影縫いの暗殺者', glyph: '影', maxHp: 95, element: 'dark',
      subTypes: ['暗殺者', '影使い'],
      leaderSkill: { name: '暗殺者の心得', text: '味方の固有スキルのダメージの数字+3（対象1体ごと）。', effects: [{ type: 'skillDamageBonus', value: 3 }] },
      moves: [
        { name: '暗器投げ', atk: 11, heal: 0, fx: { type: 'poison', value: 3, turns: 3 } },
        { name: '影走り', atk: 22, heal: 0 },
        { name: '身を潜める', atk: 12, heal: 6 },
        { name: '背後の一刺し', atk: 28, heal: 0 },
        { name: '毒消しの薬', atk: 8, heal: 10 },
        { name: '影の刃', atk: 20, heal: 0 },
        { name: '影縫い', atk: 18, heal: 0 },
        { name: '闇の帳', atk: 0, heal: 18 },
        { name: '刹那の刃', atk: 34, heal: 0 }
      ],
      skill: {
        name: '影縫いの一閃', cd: 4,
        text: '敵前衛全員に、それぞれ攻撃力×14のダメージ（防御・属性無視）。',
        effects: [{ type: 'damage', amount: 14, ignoreDefense: true }]
      }
    },
    {
      id: 'konami', name: '小波の見習い', glyph: '波', maxHp: 90, element: 'water',
      subTypes: ['見習い', '治癒師'],
      leaderSkill: { name: '見習いの心得', text: '味方全員の最大HPと初期HPを5%上げる（端数切り捨て）。', effects: [{ type: 'maxHp', scope: 'all', percent: 5 }] },
      moves: [
        { name: 'しぶき投げ', atk: 8, heal: 0 },
        { name: '小石の杖', atk: 12, heal: 0 },
        { name: 'せせらぎ', atk: 0, heal: 14 },
        { name: '波打ち', atk: 16, heal: 0 },
        { name: '水の膜', atk: 6, heal: 8 },
        { name: 'ひと泳ぎ', atk: 10, heal: 0 },
        { name: '水はじき', atk: 12, heal: 0 },
        { name: '潮だまり', atk: 0, heal: 14 },
        { name: '大波ごっこ', atk: 20, heal: 0 }
      ],
      skill: {
        name: '小波の癒し', cd: 3,
        text: '味方前衛全員をそれぞれ回復力×15回復する（後衛は回復しない）。',
        effects: [{ type: 'heal', amount: 15 }]
      }
    },
    {
      id: 'tomoshibi', name: '灯火の修道士', glyph: '灯', maxHp: 85, element: 'holy',
      subTypes: ['修道士', '治癒師'],
      leaderSkill: { name: '灯火の導き', text: '味方の固有スキルの回復の数字+3（対象1体ごと）。', effects: [{ type: 'skillHealBonus', value: 3 }] },
      moves: [
        { name: '灯の棒', atk: 6, heal: 0 },
        { name: 'ささやかな祈り', atk: 10, heal: 6 },
        { name: '灯の癒し', atk: 0, heal: 16 },
        { name: '光の礫', atk: 14, heal: 0 },
        { name: 'ろうそくの温もり', atk: 0, heal: 12 },
        { name: '聖句', atk: 8, heal: 4 },
        { name: '灯の祈り', atk: 0, heal: 18 },
        { name: '小さな光', atk: 10, heal: 4 },
        { name: '聖灯の祝福', atk: 6, heal: 20 }
      ],
      skill: {
        name: '灯火の守り', cd: 4,
        text: '味方前衛全員に結界を付ける（各自、次に受ける防御可能なダメージ1回を半減）。',
        effects: [{ type: 'barrier' }]
      }
    },
    // ---- 自動追加 2026-10-31 ----
    {
      id: 'wakakusa', name: '若草の羊飼い', glyph: '草', maxHp: 92, element: 'nature',
      subTypes: ['牧人'],
      leaderSkill: { name: '牧場の朝', text: '味方全員の通常技の回復の数字+2（回復0の技は除く）。', effects: [{ type: 'healBonus', value: 2 }] },
      moves: [
        { name: '牧杖の一打', atk: 8, heal: 0 },
        { name: '草笛', atk: 0, heal: 8 },
        { name: '羊の頭突き', atk: 12, heal: 0 },
        { name: '草むらの休息', atk: 0, heal: 10 },
        { name: '羊毛の盾', atk: 4, heal: 4 },
        { name: '蹴り上げ', atk: 14, heal: 0 },
        { name: '若草の祈り', atk: 0, heal: 14 },
        { name: '群れの突進', atk: 18, heal: 0 },
        { name: '牧草の恵み', atk: 6, heal: 12 }
      ],
      skill: {
        name: '羊飼いの見張り', cd: 3,
        text: '確定した数字を振り直す（自分の出目のみ）。',
        effects: [{ type: 'reroll' }]
      }
    },
    {
      id: 'okibi', name: '熾火の小鬼', glyph: '熾', maxHp: 88, element: 'fire',
      subTypes: ['小鬼'],
      leaderSkill: { name: '小鬼のいたずら', text: '猛火属性の味方の通常技の攻撃の数字+2（攻撃0の技は除く）。', effects: [{ type: 'atkBonus', scope: 'element', element: 'fire', value: 2 }] },
      moves: [
        { name: '熾りの爪', atk: 10, heal: 0 },
        { name: '小鬼の引っかき', atk: 8, heal: 0 },
        { name: '熾火投げ', atk: 16, heal: 0 },
        { name: 'うたた寝', atk: 0, heal: 9 },
        { name: '小さな炎', atk: 12, heal: 0 },
        { name: '燃えさし', atk: 6, heal: 3 },
        { name: '熾火の跳躍', atk: 20, heal: 0 },
        { name: '灰かぶり', atk: 0, heal: 12 },
        { name: '火の手', atk: 24, heal: 0 }
      ],
      skill: {
        name: '熾火の悪戯', cd: 3,
        text: '敵前衛全員に、それぞれ攻撃力×10のダメージ（属性倍率なし・結界は有効）。',
        effects: [{ type: 'damage', amount: 10, ignoreDefense: false }]
      }
    },
    {
      id: 'amadare', name: '雨垂れの吟遊詩人', glyph: '雨', maxHp: 105, element: 'water',
      subTypes: ['詩人', '術士'],
      leaderSkill: { name: '雨宿りの軒', text: '戦闘開始時、味方前衛全員に結界を付ける。', effects: [{ type: 'startBarrier' }] },
      moves: [
        { name: '雨音の調べ', atk: 0, heal: 12 },
        { name: '水しぶきの弦', atk: 14, heal: 0 },
        { name: '驟雨の歌', atk: 18, heal: 0 },
        { name: '休符', atk: 0, heal: 10 },
        { name: '雨垂れの一撃', atk: 22, heal: 0 },
        { name: '霧雨の旋律', atk: 6, heal: 6 },
        { name: '虹の歌', atk: 0, heal: 18 },
        { name: '豪雨の調べ', atk: 28, heal: 0 },
        { name: '雨上がりの詩', atk: 10, heal: 10 }
      ],
      skill: {
        name: '雨乞いの歌', cd: 4,
        text: '味方前衛全員を、それぞれ回復力×14回復する。',
        effects: [{ type: 'heal', amount: 14 }]
      }
    },
    {
      id: 'yogarasu', name: '夜鴉の占い師', glyph: '鴉', maxHp: 100, element: 'dark',
      subTypes: ['占い師', '術士'],
      leaderSkill: { name: '夜の占い', text: '味方の固有スキルのダメージの数字+2（対象1体ごと）。', effects: [{ type: 'skillDamageBonus', value: 2 }] },
      moves: [
        { name: '鴉の爪', atk: 14, heal: 0 },
        { name: '不吉な予言', atk: 20, heal: 0 },
        { name: '黒羽の舞', atk: 16, heal: 0 },
        { name: '占いの休息', atk: 0, heal: 10 },
        { name: '闇の囁き', atk: 24, heal: 0 },
        { name: '星読み', atk: 0, heal: 6 },
        { name: '夜鴉の群れ', atk: 28, heal: 0 },
        { name: '水晶の癒し', atk: 0, heal: 18 },
        { name: '凶星', atk: 32, heal: 0 }
      ],
      skill: {
        name: '運命の水晶', cd: 3,
        text: '確定した数字を振り直す。さらに、このターンの通常技の攻撃の数字に4を加える（敵前衛全員・攻撃0の技には加算しない）。',
        effects: [{ type: 'reroll' }, { type: 'atkBonus', value: 4 }]
      }
    },
    {
      id: 'hakugin', name: '白銀の聖騎士', glyph: '銀', maxHp: 135, element: 'holy',
      subTypes: ['騎士', '守護者'],
      leaderSkill: { name: '聖騎士団の旗', text: '聖光属性の味方の通常技の攻撃の数字+5（攻撃0の技は除く）。', effects: [{ type: 'atkBonus', scope: 'element', element: 'holy', value: 5 }] },
      trait: { name: '白銀の不屈', text: '根性：1戦に1回、倒れるダメージを受けても HP1 で耐える（HP が2以上のとき）。', effects: [{ type: 'guts' }] },
      moves: [
        { name: '銀の剣', atk: 18, heal: 0 },
        { name: '聖なる突き', atk: 24, heal: 0 },
        { name: '祝福の盾', atk: 2, heal: 10, fx: { type: 'guard' } },
        { name: '白銀の斬撃', atk: 28, heal: 0 },
        { name: '癒しの祈り', atk: 0, heal: 20 },
        { name: '銀光の一閃', atk: 22, heal: 0 },
        { name: '聖騎士の誓い', atk: 12, heal: 14 },
        { name: '白銀の裁き', atk: 34, heal: 0 },
        { name: '守りの祈り', atk: 0, heal: 26 }
      ],
      skill: {
        name: '白銀の加護', cd: 4,
        text: '味方前衛全員に結界を付け、それぞれ回復力×10回復する。',
        effects: [{ type: 'barrier' }, { type: 'heal', amount: 10 }]
      }
    },
    {
      id: 'kashimori', name: '樫森の大熊', glyph: '樫', maxHp: 150, element: 'nature',
      subTypes: ['獣', '守護者'],
      leaderSkill: { name: '手負いの咆哮', text: '反撃：味方の誰でも、自分がピンチ（HP3割以下）のとき通常技の攻撃2倍。', effects: [{ type: 'counter', mult: 2, under: 30 }] },
      trait: { name: '大熊の底力', text: '根性：1戦に1回、倒れるダメージを受けても HP1 で耐える（HP が2以上のとき）。', effects: [{ type: 'guts' }] },
      moves: [
        { name: '熊の爪', atk: 16, heal: 0 },
        { name: '樫の一撃', atk: 22, heal: 0 },
        { name: '大地の咆哮', atk: 23, heal: 0, fx: { type: 'pinch', mult: 2, under: 30 } },
        { name: '木の実を食む', atk: 0, heal: 18 },
        { name: 'のしかかり', atk: 30, heal: 0 },
        { name: '森の眠り', atk: 0, heal: 12 },
        { name: '樫の根張り', atk: 8, heal: 16 },
        { name: '大熊の怒り', atk: 36, heal: 0 },
        { name: '蜂蜜の癒し', atk: 0, heal: 24 }
      ],
      skill: {
        name: '森の主の咆哮', cd: 4,
        text: 'このターンの通常技の攻撃を1.4倍にする（敵前衛全員）。',
        effects: [{ type: 'atkMultiplier', value: 1.4 }]
      }
    },
    // ---- 自動追加 2026-11-01 ----
    {
      id: 'kaihiroi', name: '浜辺の貝拾い', glyph: '貝', maxHp: 94, element: 'water',
      subTypes: ['漁師'],
      leaderSkill: { name: '浜の歓迎', text: '味方全員の最大HPと初期HPを4%上げる（端数切り捨て）。', effects: [{ type: 'maxHp', scope: 'all', percent: 4 }] },
      moves: [
        { name: '貝殻投げ', atk: 10, heal: 0 },
        { name: '砂浜の休憩', atk: 0, heal: 9 },
        { name: '網打ち', atk: 12, heal: 0 },
        { name: '潮風の歌', atk: 0, heal: 6 },
        { name: '波よけ', atk: 4, heal: 4 },
        { name: '銛突き', atk: 14, heal: 0 },
        { name: '潮騒の祈り', atk: 0, heal: 14 },
        { name: '大漁の一撃', atk: 18, heal: 0 },
        { name: '浜の恵み', atk: 6, heal: 12 }
      ],
      skill: {
        name: '引き潮', cd: 3,
        text: '味方前衛全員を、それぞれ回復力×10回復する。',
        effects: [{ type: 'heal', amount: 10 }]
      }
    },
    {
      id: 'kuroneko', name: '墓守の黒猫', glyph: '猫', maxHp: 86, element: 'dark',
      subTypes: ['獣'],
      leaderSkill: { name: '夜歩き', text: '味方の固有スキルのダメージの数字+1（対象1体ごと）。', effects: [{ type: 'skillDamageBonus', value: 1 }] },
      moves: [
        { name: '猫パンチ', atk: 10, heal: 0 },
        { name: '闇夜の跳躍', atk: 14, heal: 0 },
        { name: '丸くなる', atk: 0, heal: 8 },
        { name: '爪とぎ', atk: 6, heal: 0 },
        { name: '影の尾', atk: 12, heal: 0 },
        { name: '毛づくろい', atk: 4, heal: 4 },
        { name: '墓場の鳴き声', atk: 18, heal: 0 },
        { name: '月見の昼寝', atk: 0, heal: 12 },
        { name: '九つの命の一撃', atk: 22, heal: 0 }
      ],
      skill: {
        name: '不吉な横切り', cd: 3,
        text: '敵前衛全員に、それぞれ攻撃力×9のダメージ（属性倍率なし・結界を無視）。',
        effects: [{ type: 'damage', amount: 9, ignoreDefense: true }]
      }
    },
    {
      id: 'akatsuki', name: '暁の鐘つき', glyph: '鐘', maxHp: 102, element: 'holy',
      subTypes: ['僧侶'],
      leaderSkill: { name: '朝告げの鐘', text: '味方の固有スキルの回復の数字+2（対象1体ごと）。', effects: [{ type: 'skillHealBonus', value: 2 }] },
      moves: [
        { name: '鐘の響き', atk: 12, heal: 0 },
        { name: '朝の祈り', atk: 0, heal: 12 },
        { name: '鐘槌', atk: 18, heal: 0 },
        { name: '暁光', atk: 8, heal: 6 },
        { name: '夜明けの一打', atk: 20, heal: 0 },
        { name: '鐘楼の休息', atk: 0, heal: 10 },
        { name: '黎明の鐘', atk: 26, heal: 0 },
        { name: '祝福の音色', atk: 0, heal: 18 },
        { name: '大鐘の轟き', atk: 10, heal: 10 }
      ],
      skill: {
        name: '目覚めの鐘', cd: 3,
        text: 'このターンの通常技の攻撃の数字に5を加える（敵前衛全員・攻撃0の技には加算しない）。',
        effects: [{ type: 'atkBonus', value: 5 }]
      }
    },
    {
      id: 'enbu', name: '炎舞の踊り子', glyph: '舞', maxHp: 104, element: 'fire',
      subTypes: ['踊り子'],
      leaderSkill: { name: '舞台の熱気', text: '猛火属性の味方の通常技の攻撃の数字+3（攻撃0の技は除く）。', effects: [{ type: 'atkBonus', scope: 'element', element: 'fire', value: 3 }] },
      moves: [
        { name: '火の扇', atk: 14, heal: 0 },
        { name: '炎のステップ', atk: 18, heal: 0 },
        { name: '情熱の舞', atk: 22, heal: 0 },
        { name: '一息の休憩', atk: 0, heal: 10 },
        { name: '火輪の回転', atk: 12, heal: 4 },
        { name: '喝采', atk: 0, heal: 6 },
        { name: '紅蓮の舞台', atk: 28, heal: 0 },
        { name: '拍手の癒し', atk: 0, heal: 18 },
        { name: '焔の旋回', atk: 32, heal: 0 }
      ],
      skill: {
        name: '熱狂の舞', cd: 4,
        text: 'このターンの通常技の攻撃を1.3倍にする（敵前衛全員）。',
        effects: [{ type: 'atkMultiplier', value: 1.3 }]
      }
    },
    {
      id: 'fukashio', name: '深潮の槍騎士', glyph: '槍', maxHp: 140, element: 'water',
      subTypes: ['騎士', '戦士'],
      leaderSkill: { name: '潮騎士の号令', text: '水脈属性の味方の通常技の攻撃の数字+5（攻撃0の技は除く）。', effects: [{ type: 'atkBonus', scope: 'element', element: 'water', value: 5 }] },
      trait: { name: '先駆けの槍', text: '先手：戦闘で自分の陣営の最初のターンだけ、通常技の攻撃1.5倍。', effects: [{ type: 'firstStrike', mult: 1.5 }] },
      moves: [
        { name: '潮槍の突き', atk: 20, heal: 0 },
        { name: '渦の薙ぎ', atk: 19, heal: 0, fx: { type: 'weaken', stat: 'atk', percent: 25, turns: 2 } },
        { name: '深海の構え', atk: 0, heal: 18 },
        { name: '激流の一撃', atk: 28, heal: 0 },
        { name: '波の盾', atk: 8, heal: 10 },
        { name: '潮流の穿ち', atk: 22, heal: 0 },
        { name: '大海嘯', atk: 34, heal: 0 },
        { name: '潮の加護', atk: 12, heal: 14 },
        { name: '海神の癒し', atk: 0, heal: 26 }
      ],
      skill: {
        name: '渦潮の陣', cd: 4,
        text: '敵前衛全員に、それぞれ攻撃力×12のダメージ（属性倍率なし・結界は有効）。さらに味方前衛全員に結界を付ける。',
        effects: [{ type: 'damage', amount: 12, ignoreDefense: false }, { type: 'barrier' }]
      }
    },
    {
      id: 'tenbin', name: '天秤の裁定者', glyph: '秤', maxHp: 125, element: 'holy',
      subTypes: ['裁定者', '術士'],
      leaderSkill: { name: '天秤の加護', text: '味方全員の通常技の攻撃の数字+2（攻撃0の技は除く）。', effects: [{ type: 'atkBonus', scope: 'all', value: 2 }] },
      trait: { name: '清き天秤', text: '毒に強い：毒にならない。', effects: [{ type: 'poisonResist' }] },
      moves: [
        { name: '裁きの光', atk: 11, heal: 0, fx: { type: 'weaken', stat: 'heal', percent: 25, turns: 2 } },
        { name: '均衡の祈り', atk: 0, heal: 22 },
        { name: '天秤の一撃', atk: 24, heal: 0 },
        { name: '光の鎖', atk: 10, heal: 8 },
        { name: '正義の剣', atk: 26, heal: 0 },
        { name: '公正の光刃', atk: 28, heal: 0 },
        { name: '天の裁き', atk: 34, heal: 0 },
        { name: '慈悲の祈り', atk: 0, heal: 26 },
        { name: '均衡の調べ', atk: 14, heal: 14 }
      ],
      skill: {
        name: '均衡の審判', cd: 4,
        text: '味方前衛全員を、それぞれ回復力×12回復する。さらに、このターンの通常技の攻撃の数字に4を加える（敵前衛全員・攻撃0の技には加算しない）。',
        effects: [{ type: 'heal', amount: 12 }, { type: 'atkBonus', value: 4 }]
      }
    },
    // ---- 自動追加 2026-11-02 ----
    {
      id: 'rouban', name: '炉番の小僧', glyph: '炉', maxHp: 92, element: 'fire',
      subTypes: ['職人'],
      leaderSkill: { name: '火床の熱', text: '味方の固有スキルのダメージの数字+2（対象1体ごと）。', effects: [{ type: 'skillDamageBonus', value: 2 }] },
      moves: [
        { name: '火かき棒', atk: 10, heal: 0 },
        { name: '炉の温もり', atk: 0, heal: 8 },
        { name: 'ふいごの風', atk: 12, heal: 0 },
        { name: '煤まみれ', atk: 4, heal: 0 },
        { name: '火花散らし', atk: 14, heal: 0 },
        { name: '炉端の居眠り', atk: 0, heal: 6 },
        { name: '赤熱の一打', atk: 18, heal: 0 },
        { name: '炭火の癒し', atk: 0, heal: 13 },
        { name: '鉄打ちの一撃', atk: 12, heal: 6 }
      ],
      skill: {
        name: '火の番', cd: 3,
        text: 'このターンの通常技の攻撃の数字に6を加える（敵前衛全員・攻撃0の技には加算しない）。',
        effects: [{ type: 'atkBonus', value: 6 }]
      }
    },
    {
      id: 'kinokogari', name: '茸狩りの少女', glyph: '茸', maxHp: 88, element: 'nature',
      subTypes: ['森人'],
      leaderSkill: { name: '森の小道', text: '自然属性の味方の通常技の攻撃の数字+2（攻撃0の技は除く）。', effects: [{ type: 'atkBonus', scope: 'element', element: 'nature', value: 2 }] },
      moves: [
        { name: '胞子まき', atk: 8, heal: 0 },
        { name: '茸のスープ', atk: 0, heal: 10 },
        { name: '枝打ち', atk: 12, heal: 0 },
        { name: '森の深呼吸', atk: 0, heal: 7 },
        { name: '毒茸の罠', atk: 14, heal: 0 },
        { name: '落ち葉の寝床', atk: 3, heal: 5 },
        { name: '大茸の一撃', atk: 18, heal: 0 },
        { name: '森の滋養', atk: 0, heal: 14 },
        { name: '胞子の嵐', atk: 10, heal: 8 }
      ],
      skill: {
        name: '眠り胞子', cd: 4,
        text: '敵前衛全員に、それぞれ攻撃力×8のダメージ（属性倍率なし・結界は有効）。',
        effects: [{ type: 'damage', amount: 8, ignoreDefense: false }]
      }
    },
    {
      id: 'ningyoshi', name: '月影の人形師', glyph: '傀', maxHp: 108, element: 'dark',
      subTypes: ['術士', '職人'],
      leaderSkill: { name: '操り糸の宴', text: '呪闇属性の味方の通常技の攻撃の数字+3（攻撃0の技は除く）。', effects: [{ type: 'atkBonus', scope: 'element', element: 'dark', value: 3 }] },
      moves: [
        { name: '糸繰り', atk: 14, heal: 0 },
        { name: '人形の盾', atk: 4, heal: 8 },
        { name: '呪い針', atk: 18, heal: 0 },
        { name: '繕いの糸', atk: 0, heal: 14 },
        { name: '操り踊り', atk: 16, heal: 0 },
        { name: '影糸縛り', atk: 12, heal: 0 },
        { name: '千本糸', atk: 24, heal: 0 },
        { name: '夜なべの繕い', atk: 0, heal: 20 },
        { name: '傀儡の舞', atk: 18, heal: 8 }
      ],
      skill: {
        name: '糸の結界', cd: 4,
        text: '味方前衛全員に結界を付ける。さらに、このターンの通常技の攻撃の数字に4を加える（攻撃0の技には加算しない）。',
        effects: [{ type: 'barrier' }, { type: 'atkBonus', value: 4 }]
      }
    },
    {
      id: 'tsutayumi', name: '蔦絡みの弓手', glyph: '蔦', maxHp: 112, element: 'nature',
      subTypes: ['狩人'],
      leaderSkill: { name: '緑陰の陣', text: '味方全員の最大HPと初期HPを6%上げる（端数切り捨て）。', effects: [{ type: 'maxHp', scope: 'all', percent: 6 }] },
      moves: [
        { name: '蔦の矢', atk: 14, heal: 0 },
        { name: '若葉の手当', atk: 0, heal: 12 },
        { name: '絡みつく蔦', atk: 16, heal: 0 },
        { name: '木陰の休息', atk: 0, heal: 8 },
        { name: '棘の矢雨', atk: 18, heal: 0 },
        { name: '樹液の湿布', atk: 6, heal: 6 },
        { name: '大樹の剛弓', atk: 26, heal: 0 },
        { name: '森の息吹', atk: 0, heal: 20 },
        { name: '蔦の結び目', atk: 14, heal: 10 }
      ],
      skill: {
        name: '狙い澄まし', cd: 4,
        text: '確定した数字を振り直す。さらに、このターンの通常技の攻撃の数字に3を加える（敵前衛全員・攻撃0の技には加算しない）。',
        effects: [{ type: 'reroll' }, { type: 'atkBonus', value: 3 }]
      }
    },
    {
      id: 'kagerou', name: '陽炎の剣舞士', glyph: '陽', maxHp: 132, element: 'fire',
      subTypes: ['戦士', '踊り手'],
      leaderSkill: { name: '陽炎の逆襲', text: '反撃：味方の誰でも、自分がピンチ（HP3割以下）のとき通常技の攻撃2倍。', effects: [{ type: 'counter', mult: 2, under: 30 }] },
      trait: { name: '一番の舞', text: '先手：戦闘で自分の陣営の最初のターンだけ、通常技の攻撃1.5倍。', effects: [{ type: 'firstStrike', mult: 1.5 }] },
      moves: [
        { name: '陽炎斬り', atk: 22, heal: 0 },
        { name: '熱砂の舞', atk: 16, heal: 0, fx: { type: 'multi', hits: 3 } },
        { name: '揺らめく守り', atk: 6, heal: 12 },
        { name: '灼熱の突き', atk: 26, heal: 0 },
        { name: '蜃気楼', atk: 0, heal: 16 },
        { name: '火輪', atk: 20, heal: 4 },
        { name: '炎天の大刃', atk: 34, heal: 0 },
        { name: '夕凪の癒し', atk: 0, heal: 24 },
        { name: '陽炎乱舞', atk: 22, heal: 10 }
      ],
      skill: {
        name: '幻の剣舞', cd: 4,
        text: 'このターンの通常技の攻撃を1.5倍にする（回復は変わらない）。',
        effects: [{ type: 'atkMultiplier', value: 1.5 }]
      }
    },
    {
      id: 'watashimori', name: '冥府の渡し守', glyph: '冥', maxHp: 145, element: 'dark',
      subTypes: ['船頭', '霊媒'],
      leaderSkill: { name: '彼岸の灯', text: '味方の固有スキルのダメージの数字+4（対象1体ごと）。', effects: [{ type: 'skillDamageBonus', value: 4 }] },
      trait: { name: '冥府の水', text: '毒に強い：毒にならない。', effects: [{ type: 'poisonResist' }] },
      moves: [
        { name: '櫂の一撃', atk: 20, heal: 0 },
        { name: '魂送りの歌', atk: 0, heal: 18 },
        { name: '冥き水底', atk: 24, heal: 0 },
        { name: '渡し賃', atk: 8, heal: 8 },
        { name: '霊火', atk: 14, heal: 0, fx: { type: 'drain', percent: 30 } },
        { name: '黄泉の霧', atk: 10, heal: 6 },
        { name: '冥府の大渦', atk: 32, heal: 0 },
        { name: '鎮魂の調べ', atk: 0, heal: 26 },
        { name: '三途の灯', atk: 16, heal: 12 }
      ],
      skill: {
        name: '魂の渡し', cd: 4,
        text: '敵前衛全員に、それぞれ攻撃力×14のダメージ（属性倍率なし・結界は有効）。さらに味方前衛全員をそれぞれ回復力×10回復する。',
        effects: [{ type: 'damage', amount: 14, ignoreDefense: false }, { type: 'heal', amount: 10 }]
      }
    },
    // ---- 自動追加 2026-11-03 ----
    {
      id: 'shiodamari', name: '潮溜まりの漁り子', glyph: '漁', maxHp: 90, element: 'water',
      subTypes: ['漁師'],
      leaderSkill: { name: '潮騒の励まし', text: '水脈属性の味方の通常技の攻撃の数字+2（攻撃0の技は除く）。', effects: [{ type: 'atkBonus', scope: 'element', element: 'water', value: 2 }] },
      moves: [
        { name: '浜石つぶて', atk: 9, heal: 0 },
        { name: '潮水の手当', atk: 0, heal: 9 },
        { name: '網すくい', atk: 12, heal: 0 },
        { name: '貝殻の笛', atk: 0, heal: 6 },
        { name: '銛の稽古', atk: 14, heal: 0 },
        { name: '浜昼寝', atk: 2, heal: 4 },
        { name: '大網漁', atk: 18, heal: 0 },
        { name: '潮の子守唄', atk: 0, heal: 13 },
        { name: '波乗り突き', atk: 11, heal: 7 }
      ],
      skill: {
        name: '潮しぶき', cd: 4,
        text: '敵前衛全員に、それぞれ攻撃力×7のダメージ（属性倍率なし・結界は有効）。',
        effects: [{ type: 'damage', amount: 7, ignoreDefense: false }]
      }
    },
    {
      id: 'hanakanmuri', name: '花冠の見習い巫女', glyph: '冠', maxHp: 95, element: 'holy',
      subTypes: ['巫女'],
      leaderSkill: { name: '花冠の祝福', text: '味方全員の最大HPと初期HPを3%上げる（端数切り捨て）。', effects: [{ type: 'maxHp', scope: 'all', percent: 3 }] },
      moves: [
        { name: '花びら散らし', atk: 8, heal: 0 },
        { name: '祈りの花', atk: 0, heal: 10 },
        { name: '見習いの灯', atk: 11, heal: 0 },
        { name: '花の香り', atk: 0, heal: 8 },
        { name: '聖花の棘', atk: 12, heal: 0 },
        { name: '花冠の加護', atk: 3, heal: 3 },
        { name: '光の花弾', atk: 17, heal: 0 },
        { name: '満開の祈り', atk: 0, heal: 15 },
        { name: '花吹雪', atk: 10, heal: 8 }
      ],
      skill: {
        name: '花の癒し', cd: 3,
        text: '味方前衛全員を、それぞれ回復力×9回復する。',
        effects: [{ type: 'heal', amount: 9 }]
      }
    },
    {
      id: 'kirisame', name: '霧雨の薬売り', glyph: '薬', maxHp: 110, element: 'water',
      subTypes: ['薬師', '旅人'],
      leaderSkill: { name: '雨上がりの香', text: '味方の固有スキルの回復の数字+2（対象1体ごと）。', effects: [{ type: 'skillHealBonus', value: 2 }] },
      moves: [
        { name: '霧の小瓶', atk: 12, heal: 0 },
        { name: '潤いの薬', atk: 0, heal: 14 },
        { name: '雨粒の針', atk: 16, heal: 0 },
        { name: '霧吹き', atk: 4, heal: 8 },
        { name: '水薬の投擲', atk: 18, heal: 0 },
        { name: '軒先の一服', atk: 0, heal: 6 },
        { name: '豪雨の瓶', atk: 24, heal: 0 },
        { name: '秘伝の霊薬', atk: 0, heal: 22 },
        { name: '霧雨の帳', atk: 12, heal: 12 }
      ],
      skill: {
        name: '霧雨の調合', cd: 4,
        text: '味方前衛全員を、それぞれ回復力×14回復する。さらに、このターンの通常技の攻撃の数字に3を加える（敵前衛全員・攻撃0の技には加算しない）。',
        effects: [{ type: 'heal', amount: 14 }, { type: 'atkBonus', value: 3 }]
      }
    },
    {
      id: 'hakuyoku', name: '白翼の伝令', glyph: '翼', maxHp: 114, element: 'holy',
      subTypes: ['騎士', '伝令'],
      leaderSkill: { name: '白翼の行軍', text: '聖光属性の味方の通常技の攻撃の数字+3（攻撃0の技は除く）。', effects: [{ type: 'atkBonus', scope: 'element', element: 'holy', value: 3 }] },
      moves: [
        { name: '羽根の矢', atk: 15, heal: 0 },
        { name: '白き祈り', atk: 0, heal: 12 },
        { name: '急降下', atk: 18, heal: 0 },
        { name: '羽ばたきの風', atk: 8, heal: 0 },
        { name: '伝令の槍', atk: 16, heal: 0 },
        { name: '翼の盾', atk: 4, heal: 6 },
        { name: '天翔ける一閃', atk: 26, heal: 0 },
        { name: '癒しの羽音', atk: 0, heal: 20 },
        { name: '白翼の舞', atk: 16, heal: 8 }
      ],
      skill: {
        name: '急ぎの報せ', cd: 3,
        text: '確定した数字を振り直す。さらに、このターンの通常技の攻撃の数字に2を加える（敵前衛全員・攻撃0の技には加算しない）。',
        effects: [{ type: 'reroll' }, { type: 'atkBonus', value: 2 }]
      }
    },
    {
      id: 'ishiban', name: '苔むす庭の石番', glyph: '石', maxHp: 158, element: 'nature',
      subTypes: ['守護者', '石像'],
      leaderSkill: { name: '苔庭の静けさ', text: '味方全員の最大HPと初期HPを7%上げる（端数切り捨て）。', effects: [{ type: 'maxHp', scope: 'all', percent: 7 }] },
      trait: { name: '苔むす石の心', text: '根性：1戦に1回、倒れるダメージを受けても HP1 で耐える（HP が2以上のとき）。', effects: [{ type: 'guts' }] },
      moves: [
        { name: '石拳', atk: 18, heal: 0 },
        { name: '苔の癒し', atk: 0, heal: 16 },
        { name: '岩落とし', atk: 22, heal: 0 },
        { name: '根の守り', atk: 6, heal: 10 },
        { name: '大地の震え', atk: 15, heal: 0, fx: { type: 'weaken', stat: 'atk', percent: 25, turns: 2 } },
        { name: '静かな瞑想', atk: 0, heal: 12 },
        { name: '巨岩崩し', atk: 32, heal: 0 },
        { name: '古苔の息吹', atk: 0, heal: 26 },
        { name: '石庭の守り', atk: 14, heal: 14 }
      ],
      skill: {
        name: '石の守り', cd: 4,
        text: '味方前衛全員に結界を付ける。さらに、このターンの通常技の攻撃の数字に5を加える（攻撃0の技には加算しない）。',
        effects: [{ type: 'barrier' }, { type: 'atkBonus', value: 5 }]
      }
    },
    {
      id: 'kyuuketsu', name: '夜霧の吸血姫', glyph: '血', maxHp: 128, element: 'dark',
      subTypes: ['王族', '魔物'],
      leaderSkill: { name: '紅き夜会', text: '呪闇属性の味方の通常技の攻撃の数字+4（攻撃0の技は除く）。', effects: [{ type: 'atkBonus', scope: 'element', element: 'dark', value: 4 }] },
      trait: { name: '血の匂い', text: '追撃：相手の前衛がピンチ（HP3割以下）なら、通常技がもう1回当たる（2回目は1回目の半分）。', effects: [{ type: 'pursuit', percent: 50, under: 30 }] },
      moves: [
        { name: '吸血の牙', atk: 18, heal: 0, fx: { type: 'drain', percent: 30 } },
        { name: '血の契り', atk: 6, heal: 10 },
        { name: '夜霧の爪', atk: 24, heal: 0 },
        { name: '蝙蝠の群れ', atk: 18, heal: 0 },
        { name: '深紅の口づけ', atk: 10, heal: 8 },
        { name: '月下の休息', atk: 0, heal: 14 },
        { name: '紅月の饗宴', atk: 34, heal: 0 },
        { name: '不死の眠り', atk: 0, heal: 24 },
        { name: '血霧の舞', atk: 20, heal: 10 }
      ],
      skill: {
        name: '血の渇き', cd: 4,
        text: '敵前衛全員に、それぞれ攻撃力×16のダメージ（属性倍率なし・結界は有効）。さらに味方前衛全員をそれぞれ回復力×6回復する。',
        effects: [{ type: 'damage', amount: 16, ignoreDefense: false }, { type: 'heal', amount: 6 }]
      }
    },
    // ---- 自動追加 2026-11-04 ----
    {
      id: 'kataribe', name: '森番の語り部', glyph: '語', maxHp: 94, element: 'nature',
      subTypes: ['語り部'],
      leaderSkill: { name: '語らいの輪', text: '味方全員の通常技の回復の数字+1（回復0の技は除く）。', effects: [{ type: 'healBonus', value: 1 }] },
      moves: [
        { name: '薪くべ', atk: 9, heal: 0 },
        { name: '森の昔話', atk: 0, heal: 9 },
        { name: '落ち葉払い', atk: 12, heal: 0 },
        { name: '温もりの輪', atk: 0, heal: 7 },
        { name: '松ぼっくり投げ', atk: 13, heal: 0 },
        { name: '木霊の声', atk: 3, heal: 3 },
        { name: '倒木の一撃', atk: 18, heal: 0 },
        { name: '炉辺の夜話', atk: 0, heal: 14 },
        { name: '森祭りの踊り', atk: 11, heal: 7 }
      ],
      skill: {
        name: '森の言い伝え', cd: 3,
        text: 'このターンの通常技の攻撃の数字に5を加える（敵前衛全員・攻撃0の技には加算しない）。',
        effects: [{ type: 'atkBonus', value: 5 }]
      }
    },
    {
      id: 'sentakumusume', name: '川辺の洗濯娘', glyph: '洗', maxHp: 88, element: 'water',
      subTypes: ['村人'],
      leaderSkill: { name: '洗いたての朝', text: '味方全員の最大HPと初期HPを4%上げる（端数切り捨て）。', effects: [{ type: 'maxHp', scope: 'all', percent: 4 }] },
      moves: [
        { name: '洗濯棒', atk: 10, heal: 0 },
        { name: '冷たい水', atk: 0, heal: 10 },
        { name: '水しぶき', atk: 12, heal: 0 },
        { name: '干し布の陰', atk: 0, heal: 6 },
        { name: '桶投げ', atk: 14, heal: 0 },
        { name: '川面のうたた寝', atk: 2, heal: 4 },
        { name: '激流の洗い', atk: 18, heal: 0 },
        { name: '清流の癒し', atk: 0, heal: 14 },
        { name: '泡の舞', atk: 10, heal: 8 }
      ],
      skill: {
        name: '洗い流し', cd: 3,
        text: '味方前衛全員を、それぞれ回復力×8回復する。',
        effects: [{ type: 'heal', amount: 8 }]
      }
    },
    {
      id: 'hanabishi', name: '花火師の弟子', glyph: '火', maxHp: 106, element: 'fire',
      subTypes: ['職人'],
      leaderSkill: { name: '夏祭りの夜', text: '猛火属性の味方の通常技の攻撃の数字+3（攻撃0の技は除く）。', effects: [{ type: 'atkBonus', scope: 'element', element: 'fire', value: 3 }] },
      moves: [
        { name: '爆竹', atk: 16, heal: 0 },
        { name: '打ち上げ', atk: 18, heal: 0 },
        { name: '火薬の調合', atk: 0, heal: 10 },
        { name: '線香花火', atk: 6, heal: 6 },
        { name: '尺玉', atk: 20, heal: 0 },
        { name: '煙の幕', atk: 0, heal: 8 },
        { name: '大輪の花火', atk: 28, heal: 0 },
        { name: '夜空の癒し', atk: 0, heal: 18 },
        { name: '連発花火', atk: 18, heal: 6 }
      ],
      skill: {
        name: '仕掛け花火', cd: 4,
        text: '敵前衛全員に、それぞれ攻撃力×10のダメージ（属性倍率なし・結界は有効）。',
        effects: [{ type: 'damage', amount: 10, ignoreDefense: false }]
      }
    },
    {
      id: 'jufu', name: '呪符の書生', glyph: '符', maxHp: 112, element: 'dark',
      subTypes: ['術士', '学者'],
      leaderSkill: { name: '墨染めの夜', text: '味方の固有スキルのダメージの数字+2（対象1体ごと）。', effects: [{ type: 'skillDamageBonus', value: 2 }] },
      moves: [
        { name: '呪符投げ', atk: 14, heal: 0 },
        { name: '護符の守り', atk: 2, heal: 10 },
        { name: '黒墨の筆', atk: 16, heal: 0 },
        { name: '写経', atk: 0, heal: 12 },
        { name: '祟りの印', atk: 18, heal: 0 },
        { name: '夜更かし', atk: 6, heal: 0 },
        { name: '大呪符', atk: 24, heal: 0 },
        { name: '清めの札', atk: 0, heal: 20 },
        { name: '符術乱舞', atk: 16, heal: 8 }
      ],
      skill: {
        name: '封じの札', cd: 4,
        text: '味方前衛全員に結界を付ける。さらに、このターンの通常技の攻撃の数字に2を加える（攻撃0の技には加算しない）。',
        effects: [{ type: 'barrier' }, { type: 'atkBonus', value: 2 }]
      }
    },
    {
      id: 'hyouga', name: '氷河の狩人', glyph: '氷', maxHp: 138, element: 'water',
      subTypes: ['狩人'],
      leaderSkill: { name: '雪原の行軍', text: '水脈属性の味方の通常技の攻撃の数字+4（攻撃0の技は除く）。', effects: [{ type: 'atkBonus', scope: 'element', element: 'water', value: 4 }] },
      trait: { name: '獲物を追う', text: '追撃：相手の前衛がピンチ（HP3割以下）なら、通常技がもう1回当たる（2回目は1回目の半分）。', effects: [{ type: 'pursuit', percent: 50, under: 30 }] },
      moves: [
        { name: '氷の槍', atk: 22, heal: 0 },
        { name: '雪解け水', atk: 0, heal: 14 },
        { name: '吹雪の矢', atk: 19, heal: 0, fx: { type: 'weaken', stat: 'atk', percent: 25, turns: 2 } },
        { name: '氷の盾', atk: 8, heal: 8 },
        { name: '凍てつく一撃', atk: 26, heal: 0 },
        { name: '白い息', atk: 0, heal: 12 },
        { name: '氷河崩し', atk: 34, heal: 0 },
        { name: '雪原の癒し', atk: 0, heal: 24 },
        { name: '氷晶の舞', atk: 20, heal: 12 }
      ],
      skill: {
        name: '獲物の見極め', cd: 4,
        text: '確定した数字を振り直す。さらに、このターンの通常技の攻撃の数字に6を加える（敵前衛全員・攻撃0の技には加算しない）。',
        effects: [{ type: 'reroll' }, { type: 'atkBonus', value: 6 }]
      }
    },
    {
      id: 'senpu', name: '紅炎の戦斧士', glyph: '斧', maxHp: 150, element: 'fire',
      subTypes: ['戦士'],
      leaderSkill: { name: '炎斧の誓い', text: '猛火属性の味方の通常技の攻撃の数字+5（攻撃0の技は除く）。', effects: [{ type: 'atkBonus', scope: 'element', element: 'fire', value: 5 }] },
      trait: { name: '切り込み隊長', text: '先手：戦闘で自分の陣営の最初のターンだけ、通常技の攻撃1.5倍。', effects: [{ type: 'firstStrike', mult: 1.5 }] },
      moves: [
        { name: '斧振り', atk: 22, heal: 0 },
        { name: '戦士の休息', atk: 0, heal: 14 },
        { name: '炎の薙ぎ払い', atk: 22, heal: 0, fx: { type: 'multi', hits: 3 } },
        { name: '鉄の構え', atk: 6, heal: 10 },
        { name: '火炎斬', atk: 20, heal: 0 },
        { name: '雄叫び', atk: 10, heal: 0 },
        { name: '業炎の大斧', atk: 36, heal: 0 },
        { name: '焚火の手当', atk: 0, heal: 22 },
        { name: '斧の旋風', atk: 22, heal: 10 }
      ],
      skill: {
        name: '戦斧の咆哮', cd: 4,
        text: 'このターンの通常技の攻撃を1.5倍にする（回復は変わらない）。',
        effects: [{ type: 'atkMultiplier', value: 1.5 }]
      }
    },
    // ---- 自動追加 2026-11-05 ----
    {
      id: 'suzufuri', name: '鈴振りの少年僧', glyph: '鈴', maxHp: 92, element: 'holy',
      subTypes: ['僧侶'],
      leaderSkill: { name: '鈴の加護', text: '味方の固有スキルの回復の数字+1（対象1体ごと）。', effects: [{ type: 'skillHealBonus', value: 1 }] },
      moves: [
        { name: '鈴の音', atk: 8, heal: 0 },
        { name: '合掌', atk: 0, heal: 10 },
        { name: '錫杖つき', atk: 12, heal: 0 },
        { name: '念仏', atk: 0, heal: 7 },
        { name: '托鉢の椀', atk: 13, heal: 0 },
        { name: '小さな祈願', atk: 3, heal: 4 },
        { name: '大鈴の響き', atk: 18, heal: 0 },
        { name: '慈悲の読経', atk: 0, heal: 14 },
        { name: '鈴鳴らしの舞', atk: 10, heal: 8 }
      ],
      skill: {
        name: '清めの鈴', cd: 3,
        text: '味方前衛全員を、それぞれ回復力×10回復する。',
        effects: [{ type: 'heal', amount: 10 }]
      }
    },
    {
      id: 'hachikai', name: '蜂飼いの娘', glyph: '蜂', maxHp: 90, element: 'nature',
      subTypes: ['村人'],
      leaderSkill: { name: '花蜜の恵み', text: '味方全員の通常技の回復の数字+2（回復0の技は除く）。', effects: [{ type: 'healBonus', value: 2 }] },
      moves: [
        { name: '蜂の一刺し', atk: 11, heal: 0 },
        { name: '蜂蜜の壺', atk: 0, heal: 10 },
        { name: '煙いぶし', atk: 9, heal: 0 },
        { name: '花畑の散歩', atk: 0, heal: 6 },
        { name: '蜂の群れ', atk: 14, heal: 0 },
        { name: '蜜蝋の膏薬', atk: 2, heal: 5 },
        { name: '女王蜂の怒り', atk: 18, heal: 0 },
        { name: '黄金の蜜', atk: 0, heal: 14 },
        { name: '羽音の嵐', atk: 11, heal: 7 }
      ],
      skill: {
        name: '蜂の群舞', cd: 4,
        text: '敵前衛全員に、それぞれ攻撃力×8のダメージ（属性倍率なし・結界は有効）。',
        effects: [{ type: 'damage', amount: 8, ignoreDefense: false }]
      }
    },
    {
      id: 'seikatai', name: '聖歌隊の少女', glyph: '歌', maxHp: 108, element: 'holy',
      subTypes: ['歌い手'],
      leaderSkill: { name: '聖歌の響き', text: '味方の固有スキルの回復の数字+3（対象1体ごと）。', effects: [{ type: 'skillHealBonus', value: 3 }] },
      moves: [
        { name: '讃美歌', atk: 0, heal: 14 },
        { name: '高音の響き', atk: 16, heal: 0 },
        { name: '合唱の波', atk: 14, heal: 0 },
        { name: '鎮めの歌', atk: 4, heal: 8 },
        { name: '光の旋律', atk: 18, heal: 0 },
        { name: '祝福の鐘歌', atk: 0, heal: 10 },
        { name: '天上の合唱', atk: 24, heal: 0 },
        { name: '癒しの子守歌', atk: 0, heal: 22 },
        { name: '輪唱の舞', atk: 12, heal: 12 }
      ],
      skill: {
        name: '聖歌の調べ', cd: 4,
        text: '味方前衛全員を、それぞれ回復力×16回復する。',
        effects: [{ type: 'heal', amount: 16 }]
      }
    },
    {
      id: 'touzoku', name: '月夜の盗賊', glyph: '盗', maxHp: 110, element: 'dark',
      subTypes: ['盗賊'],
      leaderSkill: { name: '盗賊団の掟', text: '呪闇属性の味方の通常技の攻撃の数字+3（攻撃0の技は除く）。', effects: [{ type: 'atkBonus', scope: 'element', element: 'dark', value: 3 }] },
      moves: [
        { name: '短剣の一閃', atk: 12, heal: 0, fx: { type: 'drain', percent: 30 } },
        { name: '盗み食い', atk: 0, heal: 10 },
        { name: '背後からの突き', atk: 18, heal: 0 },
        { name: '煙玉', atk: 4, heal: 6 },
        { name: '投げナイフ', atk: 14, heal: 0 },
        { name: '闇に潜む', atk: 0, heal: 8 },
        { name: '急所狙い', atk: 26, heal: 0 },
        { name: '隠れ家の休息', atk: 0, heal: 18 },
        { name: '屋根伝いの逃走', atk: 16, heal: 8 }
      ],
      skill: {
        name: '早業', cd: 4,
        text: 'このターンの通常技の攻撃の数字に7を加える（敵前衛全員・攻撃0の技には加算しない）。',
        effects: [{ type: 'atkBonus', value: 7 }]
      }
    },
    {
      id: 'ooshika', name: '白樺の大鹿', glyph: '鹿', maxHp: 152, element: 'nature',
      subTypes: ['獣', '守護者'],
      leaderSkill: { name: '白樺の森', text: '味方の固有スキルの回復の数字+4（対象1体ごと）。', effects: [{ type: 'skillHealBonus', value: 4 }] },
      trait: { name: '森の主の意地', text: '根性：1戦に1回、倒れるダメージを受けても HP1 で耐える（HP が2以上のとき）。', effects: [{ type: 'guts' }] },
      moves: [
        { name: '角の突進', atk: 22, heal: 0 },
        { name: '若芽の癒し', atk: 0, heal: 16 },
        { name: '蹄の一撃', atk: 20, heal: 0 },
        { name: '樹皮の鎧', atk: 0, heal: 10, fx: { type: 'guard' } },
        { name: '角払い', atk: 24, heal: 0 },
        { name: '森の静寂', atk: 0, heal: 12 },
        { name: '大角の怒り', atk: 32, heal: 0 },
        { name: '白樺の祝福', atk: 0, heal: 26 },
        { name: '鹿の跳躍', atk: 18, heal: 12 }
      ],
      skill: {
        name: '森の守り手', cd: 4,
        text: '味方前衛全員を、それぞれ回復力×18回復する。さらに、このターンの通常技の攻撃の数字に4を加える（敵前衛全員・攻撃0の技には加算しない）。',
        effects: [{ type: 'heal', amount: 18 }, { type: 'atkBonus', value: 4 }]
      }
    },
    {
      id: 'sabakuou', name: '灼熱の砂漠王', glyph: '砂', maxHp: 140, element: 'fire',
      subTypes: ['王族', '戦士'],
      leaderSkill: { name: '砂漠の覇気', text: '戦闘開始時、味方前衛全員に結界を付ける（各自、次に受ける防御可能なダメージ1回を半減）。', effects: [{ type: 'startBarrier' }] },
      trait: { name: '砂漠の王の体', text: '毒に強い：毒にならない。', effects: [{ type: 'poisonResist' }] },
      moves: [
        { name: '砂嵐', atk: 20, heal: 0 },
        { name: 'オアシスの水', atk: 0, heal: 14 },
        { name: '熱砂の刃', atk: 24, heal: 0 },
        { name: '王の威厳', atk: 8, heal: 8 },
        { name: '灼熱の陽射し', atk: 17, heal: 0, fx: { type: 'poison', value: 3, turns: 3 } },
        { name: '日除けの天幕', atk: 0, heal: 10 },
        { name: '砂漠の大嵐', atk: 34, heal: 0 },
        { name: '王家の秘薬', atk: 0, heal: 24 },
        { name: '砂塵の舞', atk: 20, heal: 12 }
      ],
      skill: {
        name: '王の号令', cd: 4,
        text: '敵前衛全員に、それぞれ攻撃力×12のダメージ（属性倍率なし・結界は有効）。さらに、このターンの通常技の攻撃の数字に4を加える（攻撃0の技には加算しない）。',
        effects: [{ type: 'damage', amount: 12, ignoreDefense: false }, { type: 'atkBonus', value: 4 }]
      }
    },
    // ---- 自動追加 2026-11-15（第2弾「暁の新星」）----
    {
      id: 'amihiki', name: '浜の網引き', glyph: '網', maxHp: 94, element: 'water', series: 2,
      subTypes: ['漁師'],
      leaderSkill: { name: '大漁の掛け声', text: '水脈属性の味方の通常技の攻撃の数字+2（攻撃0の技は除く）。', effects: [{ type: 'atkBonus', scope: 'element', element: 'water', value: 2 }] },
      moves: [
        { name: '投網', atk: 10, heal: 0 },
        { name: '浜辺の焚き火', atk: 0, heal: 9 },
        { name: '櫓こぎ打ち', atk: 12, heal: 0 },
        { name: '潮風で休む', atk: 0, heal: 7 },
        { name: '銛の突き', atk: 12, heal: 0 },
        { name: '網のつくろい', atk: 2, heal: 5 },
        { name: '地引き網', atk: 18, heal: 0 },
        { name: '漁村の炊き出し', atk: 0, heal: 14 },
        { name: '波乗り網さばき', atk: 10, heal: 8 }
      ],
      skill: {
        name: '一網打尽', cd: 4,
        text: '敵前衛全員に、それぞれ攻撃力×8のダメージ（属性倍率なし・結界は有効）。',
        effects: [{ type: 'damage', amount: 8, ignoreDefense: false }]
      }
    },
    {
      id: 'kamaban', name: '窯番の少年', glyph: '窯', maxHp: 92, element: 'fire', series: 2,
      subTypes: ['職人'],
      leaderSkill: { name: '窯の温もり', text: '味方全員の通常技の回復の数字+2（回復0の技は除く）。', effects: [{ type: 'healBonus', value: 2 }] },
      moves: [
        { name: '窯の火かき', atk: 11, heal: 0 },
        { name: '焼きたての器', atk: 0, heal: 9 },
        { name: '割り木投げ', atk: 13, heal: 0 },
        { name: '炭火であたる', atk: 0, heal: 6 },
        { name: '火の粉はらい', atk: 12, heal: 0 },
        { name: '土こね', atk: 3, heal: 4 },
        { name: '窯出しの熱風', atk: 19, heal: 0 },
        { name: '陶工の湯呑み', atk: 0, heal: 13 },
        { name: 'ふいご吹き', atk: 11, heal: 7 }
      ],
      skill: {
        name: '大窯の火入れ', cd: 3,
        text: 'このターンの通常技の攻撃の数字に4を加える（敵前衛全員・攻撃0の技には加算しない）。',
        effects: [{ type: 'atkBonus', value: 4 }]
      }
    },
    {
      id: 'fukurou', name: '夜目の梟使い', glyph: '梟', maxHp: 112, element: 'dark', series: 2,
      subTypes: ['狩人'],
      leaderSkill: { name: '夜目の導き', text: '味方の固有スキルのダメージの数字+2（対象1体ごと）。', effects: [{ type: 'skillDamageBonus', value: 2 }] },
      moves: [
        { name: '梟の急襲', atk: 15, heal: 0 },
        { name: '止まり木の休息', atk: 0, heal: 11 },
        { name: '爪の引っかき', atk: 13, heal: 0, fx: { type: 'weaken', stat: 'heal', percent: 25, turns: 2 } },
        { name: '羽づくろい', atk: 3, heal: 6 },
        { name: '夜の見張り', atk: 16, heal: 0 },
        { name: '木の実をつまむ', atk: 0, heal: 9 },
        { name: '大梟の舞い降り', atk: 24, heal: 0 },
        { name: '月明かりの巣', atk: 0, heal: 19 },
        { name: '無音の羽ばたき', atk: 14, heal: 9 }
      ],
      skill: {
        name: '梟たちの夜襲', cd: 4,
        text: '敵前衛全員に、それぞれ攻撃力×11のダメージ（属性倍率なし・結界は有効）。',
        effects: [{ type: 'damage', amount: 11, ignoreDefense: false }]
      }
    },
    {
      id: 'fuefuki', name: '霧笛の笛吹き', glyph: '笛', maxHp: 110, element: 'water', series: 2,
      subTypes: ['楽師'],
      leaderSkill: { name: '霧笛の調べ', text: '味方の固有スキルの回復の数字+3（対象1体ごと）。', effects: [{ type: 'skillHealBonus', value: 3 }] },
      moves: [
        { name: '澄んだ一吹き', atk: 0, heal: 13 },
        { name: '高鳴る旋律', atk: 15, heal: 0 },
        { name: '波音の伴奏', atk: 13, heal: 0 },
        { name: '霧のまどろみ', atk: 4, heal: 8 },
        { name: '潮騒の調べ', atk: 18, heal: 0 },
        { name: '凪の子守歌', atk: 0, heal: 10 },
        { name: '霧笛の大音', atk: 24, heal: 0 },
        { name: '港の夜想曲', atk: 0, heal: 21 },
        { name: '水面の輪舞', atk: 12, heal: 11 }
      ],
      skill: {
        name: '霧の安らぎ', cd: 4,
        text: '味方前衛全員を、それぞれ回復力×15回復する。',
        effects: [{ type: 'heal', amount: 15 }]
      }
    },
    {
      id: 'rekka', name: '烈火の槍騎兵', glyph: '騎', maxHp: 142, element: 'fire', series: 2,
      subTypes: ['騎士', '戦士'],
      leaderSkill: { name: '突撃の号令', text: '猛火属性の味方の通常技の攻撃の数字+4（攻撃0の技は除く）。', effects: [{ type: 'atkBonus', scope: 'element', element: 'fire', value: 4 }] },
      trait: { name: '一番槍', text: '先手：自分の陣営の最初のターンだけ、通常技の攻撃が1.5倍。', effects: [{ type: 'firstStrike', mult: 1.5 }] },
      moves: [
        { name: '炎槍の突き', atk: 24, heal: 0 },
        { name: '騎馬の休息', atk: 0, heal: 14 },
        { name: '三連突き', atk: 18, heal: 0, fx: { type: 'multi', hits: 3 } },
        { name: '盾構え', atk: 8, heal: 8 },
        { name: '馬上の薙ぎ払い', atk: 22, heal: 0 },
        { name: '陣営の手当て', atk: 0, heal: 10 },
        { name: '紅蓮の大突撃', atk: 35, heal: 0 },
        { name: '戦場の祈り', atk: 0, heal: 24 },
        { name: '旋回の槍', atk: 20, heal: 12 }
      ],
      skill: {
        name: '烈火突貫', cd: 4,
        text: '敵前衛全員に、それぞれ攻撃力×14のダメージ（属性倍率なし・結界は有効）。',
        effects: [{ type: 'damage', amount: 14, ignoreDefense: false }]
      }
    },
    {
      id: 'yoigarasu', name: '宵鴉の影使い', glyph: '鴉', maxHp: 138, element: 'dark', series: 2,
      subTypes: ['術師', '暗殺者'],
      leaderSkill: { name: '宵闇の契り', text: '呪闇属性の味方の通常技の攻撃の数字+4（攻撃0の技は除く）。', effects: [{ type: 'atkBonus', scope: 'element', element: 'dark', value: 4 }] },
      trait: { name: '影の追い打ち', text: '追撃：相手の前衛が HP3割以下なら、通常技がもう1回（2回目は1回目の半分）。', effects: [{ type: 'pursuit', percent: 50, under: 30 }] },
      moves: [
        { name: '鴉羽の刃', atk: 22, heal: 0 },
        { name: '影に溶ける', atk: 0, heal: 14 },
        { name: '命をすする影', atk: 17, heal: 0, fx: { type: 'drain', percent: 30 } },
        { name: '黒羽の帳', atk: 6, heal: 9 },
        { name: '影縫いの針', atk: 23, heal: 0 },
        { name: '夜風の休み', atk: 0, heal: 11 },
        { name: '群鴉の嵐', atk: 34, heal: 0 },
        { name: '宵の秘薬', atk: 0, heal: 23 },
        { name: '影渡り', atk: 19, heal: 12 }
      ],
      skill: {
        name: '鴉の宴', cd: 4,
        text: '敵前衛全員に、それぞれ攻撃力×13のダメージ（属性倍率なし・結界は有効）。さらに、このターンの通常技の攻撃の数字に3を加える（攻撃0の技には加算しない）。',
        effects: [{ type: 'damage', amount: 13, ignoreDefense: false }, { type: 'atkBonus', value: 3 }]
      }
    },
    // ---- 自動追加 2026-11-16（第2弾「暁の新星」・★は無作為 3 1 2 1 1 3）----
    {
      id: 'tenma', name: '白光の天馬騎士', glyph: '馬', maxHp: 146, element: 'holy', series: 2,
      subTypes: ['騎士', '天馬'],
      leaderSkill: { name: '天翔ける加護', text: '戦闘開始時、味方前衛全員に結界を付ける（各自、次に受ける防御可能なダメージ1回を半減）。', effects: [{ type: 'startBarrier' }] },
      trait: { name: '天馬の踏ん張り', text: '根性：1戦に1回、倒れるダメージを受けても HP1 で耐える（HP が2以上のとき）。', effects: [{ type: 'guts' }] },
      moves: [
        { name: '光槍の一閃', atk: 22, heal: 0 },
        { name: '翼の癒し', atk: 0, heal: 15 },
        { name: '天馬の蹴り', atk: 21, heal: 0 },
        { name: '白光の盾', atk: 0, heal: 9, fx: { type: 'guard' } },
        { name: '急降下突撃', atk: 24, heal: 0 },
        { name: '雲上の休息', atk: 0, heal: 12 },
        { name: '天翔ける大槍', atk: 33, heal: 0 },
        { name: '聖なる羽ばたき', atk: 0, heal: 25 },
        { name: '旋回の光槍', atk: 19, heal: 12 }
      ],
      skill: {
        name: '天馬の号令', cd: 4,
        text: '味方前衛全員を、それぞれ回復力×16回復する。さらに、このターンの通常技の攻撃の数字に3を加える（敵前衛全員・攻撃0の技には加算しない）。',
        effects: [{ type: 'heal', amount: 16 }, { type: 'atkBonus', value: 3 }]
      }
    },
    {
      id: 'kinokotori', name: '茸採りの少女', glyph: '菌', maxHp: 93, element: 'nature', series: 2,
      subTypes: ['村人'],
      leaderSkill: { name: '森の幸', text: '味方の固有スキルの回復の数字+2（対象1体ごと）。', effects: [{ type: 'skillHealBonus', value: 2 }] },
      moves: [
        { name: '籠ぶつけ', atk: 10, heal: 0 },
        { name: 'きのこ汁', atk: 0, heal: 10 },
        { name: 'ふわふわ胞子', atk: 11, heal: 0 },
        { name: '木陰で一休み', atk: 0, heal: 6 },
        { name: '笑い茸', atk: 13, heal: 0 },
        { name: '薬草えらび', atk: 2, heal: 5 },
        { name: '大茸の傘', atk: 17, heal: 0 },
        { name: '森の恵みの鍋', atk: 0, heal: 14 },
        { name: '茸狩りの歌', atk: 10, heal: 8 }
      ],
      skill: {
        name: '癒しの胞子', cd: 3,
        text: '味方前衛全員を、それぞれ回復力×9回復する。',
        effects: [{ type: 'heal', amount: 9 }]
      }
    },
    {
      id: 'kanetsuki', name: '鐘撞きの見習い', glyph: '撞', maxHp: 111, element: 'holy', series: 2,
      subTypes: ['僧侶'],
      leaderSkill: { name: '暁の鐘', text: '味方の固有スキルのダメージの数字+2（対象1体ごと）。', effects: [{ type: 'skillDamageBonus', value: 2 }] },
      moves: [
        { name: '撞木の一撃', atk: 15, heal: 0 },
        { name: '朝の勤め', atk: 0, heal: 12 },
        { name: '鐘の余韻', atk: 14, heal: 0 },
        { name: '鐘楼で祈る', atk: 4, heal: 6 },
        { name: '大鐘の響き', atk: 17, heal: 0 },
        { name: '清めの水', atk: 0, heal: 9 },
        { name: '百八の鐘', atk: 24, heal: 0 },
        { name: '晩鐘の安らぎ', atk: 0, heal: 20 },
        { name: '鐘の連打', atk: 13, heal: 10 }
      ],
      skill: {
        name: '鐘の大音', cd: 4,
        text: '敵前衛全員に、それぞれ攻撃力×11のダメージ（属性倍率なし・結界は有効）。',
        effects: [{ type: 'damage', amount: 11, ignoreDefense: false }]
      }
    },
    {
      id: 'kikori', name: '若い木こり', glyph: '樵', maxHp: 95, element: 'nature', series: 2,
      subTypes: ['職人'],
      leaderSkill: { name: '木こりの力こぶ', text: '自然属性の味方の通常技の攻撃の数字+2（攻撃0の技は除く）。', effects: [{ type: 'atkBonus', scope: 'element', element: 'nature', value: 2 }] },
      moves: [
        { name: '斧の振り下ろし', atk: 12, heal: 0 },
        { name: '切り株で休む', atk: 0, heal: 8 },
        { name: '丸太転がし', atk: 13, heal: 0 },
        { name: '弁当のおむすび', atk: 0, heal: 7 },
        { name: '枝払い', atk: 10, heal: 0 },
        { name: '木屑よけ', atk: 2, heal: 4 },
        { name: '大木倒し', atk: 19, heal: 0 },
        { name: '山小屋の囲炉裏', atk: 0, heal: 13 },
        { name: '薪割りの舞', atk: 11, heal: 7 }
      ],
      skill: {
        name: '木こりの気合', cd: 3,
        text: 'このターンの通常技の攻撃の数字に4を加える（敵前衛全員・攻撃0の技には加算しない）。',
        effects: [{ type: 'atkBonus', value: 4 }]
      }
    },
    {
      id: 'kawauso', name: '川獺の子', glyph: '獺', maxHp: 91, element: 'water', series: 2,
      subTypes: ['獣'],
      leaderSkill: { name: '川辺の遊び', text: '味方全員の通常技の回復の数字+2（回復0の技は除く）。', effects: [{ type: 'healBonus', value: 2 }] },
      moves: [
        { name: '尻尾ぱしゃり', atk: 10, heal: 0 },
        { name: '石ころ遊び', atk: 0, heal: 9 },
        { name: '水かけ', atk: 12, heal: 0 },
        { name: '岩の上でひなた', atk: 0, heal: 7 },
        { name: '川魚くわえ', atk: 12, heal: 0 },
        { name: 'ひげの手入れ', atk: 2, heal: 5 },
        { name: '急流くだり', atk: 18, heal: 0 },
        { name: '巣穴でまるまる', atk: 0, heal: 14 },
        { name: 'くるくる泳ぎ', atk: 10, heal: 8 }
      ],
      skill: {
        name: '川獺の水遊び', cd: 4,
        text: '敵前衛全員に、それぞれ攻撃力×8のダメージ（属性倍率なし・結界は有効）。',
        effects: [{ type: 'damage', amount: 8, ignoreDefense: false }]
      }
    },
    {
      id: 'kumohime', name: '深淵の蜘蛛姫', glyph: '蛛', maxHp: 136, element: 'dark', series: 2,
      subTypes: ['魔物', '王族'],
      leaderSkill: { name: '蜘蛛の巣城', text: '呪闇属性の味方の通常技の攻撃の数字+4（攻撃0の技は除く）。', effects: [{ type: 'atkBonus', scope: 'element', element: 'dark', value: 4 }] },
      trait: { name: '毒蜘蛛の血', text: '毒に強い：毒にならない。', effects: [{ type: 'poisonResist' }] },
      moves: [
        { name: '鋭い脚の刺突', atk: 23, heal: 0 },
        { name: '繭の眠り', atk: 0, heal: 14 },
        { name: '毒牙', atk: 18, heal: 0, fx: { type: 'poison', value: 3, turns: 3 } },
        { name: '糸の結界', atk: 6, heal: 9 },
        { name: '糸絡め', atk: 22, heal: 0 },
        { name: '巣の修繕', atk: 0, heal: 11 },
        { name: '奈落の大網', atk: 34, heal: 0 },
        { name: '女王の秘蜜', atk: 0, heal: 23 },
        { name: '八つ脚の舞', atk: 19, heal: 12 }
      ],
      skill: {
        name: '深淵の網', cd: 4,
        text: '敵前衛全員に、それぞれ攻撃力×13のダメージ（属性倍率なし・結界は有効）。さらに、このターンの通常技の攻撃の数字に3を加える（攻撃0の技には加算しない）。',
        effects: [{ type: 'damage', amount: 13, ignoreDefense: false }, { type: 'atkBonus', value: 3 }]
      }
    },
    // ---- 自動追加 2026-11-22（第2弾「暁の新星」・★は無作為 1 2 3 1 4 1）----
    {
      id: 'susuharai', name: '煤払いの小童', glyph: '煤', maxHp: 90, element: 'fire', series: 2,
      subTypes: ['村人'],
      leaderSkill: { name: '煤まみれの団結', text: '猛火属性の味方の通常技の攻撃の数字+2（攻撃0の技は除く）。', effects: [{ type: 'atkBonus', scope: 'element', element: 'fire', value: 2 }] },
      moves: [
        { name: '煤ぼうき叩き', atk: 11, heal: 0 },
        { name: '竈の温もり', atk: 0, heal: 8 },
        { name: '火の粉振り払い', atk: 12, heal: 0 },
        { name: '焚き付け拾い', atk: 0, heal: 6 },
        { name: '煙突のぼり', atk: 13, heal: 0 },
        { name: '灰まみれ', atk: 2, heal: 5 },
        { name: '大掃除の火掻き', atk: 18, heal: 0 },
        { name: '囲炉裏端の昼寝', atk: 0, heal: 13 },
        { name: '煤けた笑顔', atk: 10, heal: 7 }
      ],
      skill: {
        name: '火掻き棒の一突き', cd: 3,
        text: '敵前衛全員に、それぞれ攻撃力×9のダメージ（属性倍率なし・結界は有効）。',
        effects: [{ type: 'damage', amount: 9, ignoreDefense: false }]
      }
    },
    {
      id: 'toudaimori', name: '潮見の灯台守', glyph: '塔', maxHp: 112, element: 'water', series: 2,
      subTypes: ['船乗り'],
      leaderSkill: { name: '沖の灯', text: '味方全員の最大HP+5%。', effects: [{ type: 'maxHp', scope: 'all', percent: 5 }] },
      moves: [
        { name: '灯の光線', atk: 14, heal: 0 },
        { name: '霧笛の合図', atk: 0, heal: 12 },
        { name: '高波返し', atk: 15, heal: 0 },
        { name: '灯台の見回り', atk: 3, heal: 6 },
        { name: '潮見の銛', atk: 16, heal: 0 },
        { name: '油差し', atk: 0, heal: 9 },
        { name: '大灯台の閃光', atk: 23, heal: 0 },
        { name: '嵐の夜の暖炉', atk: 0, heal: 19 },
        { name: '海鳴りの歌', atk: 12, heal: 10 }
      ],
      skill: {
        name: '灯台の導き', cd: 3,
        text: '確定した出目を振り直す。さらに、味方前衛全員を、それぞれ回復力×8回復する。',
        effects: [{ type: 'reroll' }, { type: 'heal', amount: 8 }]
      }
    },
    {
      id: 'takajou', name: '紅蓮の鷹匠', glyph: '鷹', maxHp: 138, element: 'fire', series: 2,
      subTypes: ['狩人', '鳥使い'],
      leaderSkill: { name: '鷹匠の眼差し', text: '味方全員の通常技の攻撃の数字+2（攻撃0の技は除く）。', effects: [{ type: 'atkBonus', scope: 'all', value: 2 }] },
      trait: { name: '狩りの追い打ち', text: '追撃：相手の前衛が HP3割以下なら、通常技がもう1回当たる（2回目は1回目の半分）。', effects: [{ type: 'pursuit', percent: 50, under: 30 }] },
      moves: [
        { name: '鷹の急襲', atk: 22, heal: 0 },
        { name: '羽繕いの休息', atk: 0, heal: 13 },
        { name: '炎羽の爪', atk: 21, heal: 0, fx: { type: 'multi', hits: 3 } },
        { name: '鷹笛の癒し', atk: 4, heal: 8 },
        { name: '火喰い鷹の嘴', atk: 24, heal: 0 },
        { name: '止まり木の安らぎ', atk: 0, heal: 11 },
        { name: '紅蓮の大旋回', atk: 34, heal: 0 },
        { name: '鷹匠の秘伝膏', atk: 0, heal: 24 },
        { name: '双鷹の舞', atk: 20, heal: 12 }
      ],
      skill: {
        name: '炎鷹の群れ', cd: 4,
        text: '敵前衛全員に、それぞれ攻撃力×11のダメージ（属性倍率なし・結界は有効）。さらに、このターンの通常技の攻撃の数字に4を加える（攻撃0の技には加算しない）。',
        effects: [{ type: 'damage', amount: 11, ignoreDefense: false }, { type: 'atkBonus', value: 4 }]
      }
    },
    {
      id: 'tourou', name: '灯籠流しの娘', glyph: '籠', maxHp: 90, element: 'holy', series: 2,
      subTypes: ['村人', '巫女'],
      leaderSkill: { name: '灯籠の道しるべ', text: '聖光属性の味方の通常技の攻撃の数字+2（攻撃0の技は除く）。', effects: [{ type: 'atkBonus', scope: 'element', element: 'holy', value: 2 }] },
      moves: [
        { name: '灯籠かざし', atk: 10, heal: 0 },
        { name: '祈りの灯', atk: 0, heal: 9 },
        { name: '川面の小石', atk: 11, heal: 0 },
        { name: '川辺の祈り', atk: 0, heal: 6 },
        { name: '灯の舞', atk: 11, heal: 0 },
        { name: '笹舟流し', atk: 2, heal: 5 },
        { name: '千の灯籠', atk: 17, heal: 0 },
        { name: '送り火の祈り', atk: 0, heal: 13 },
        { name: '灯籠の行列', atk: 9, heal: 8 }
      ],
      skill: {
        name: '送り火', cd: 3,
        text: '味方前衛全員を、それぞれ回復力×10回復する。',
        effects: [{ type: 'heal', amount: 10 }]
      }
    },
    {
      id: 'sennenju', name: '千年樹の古精', glyph: '樹', maxHp: 174, element: 'nature', series: 2,
      subTypes: ['精霊', '樹木'],
      leaderSkill: { name: '茨の森', text: '敵の通常技で味方の前衛がダメージを受けると、その技を使った敵に、受けたダメージの合計の15%が返る（棘では倒れない。HP1で止まる）。', effects: [{ type: 'thorns', percent: 15 }] },
      trait: { name: '根を張る', text: '根性：1戦に1回、倒れるダメージを受けても HP1 で耐える（HP が2以上のとき）。', effects: [{ type: 'guts' }] },
      moves: [
        { name: '根の鞭打ち', atk: 26, heal: 0 },
        { name: '樹液の癒し', atk: 0, heal: 20 },
        { name: '茨の棘', atk: 20, heal: 0, fx: { type: 'poison', value: 3, turns: 3 } },
        { name: '千年の木漏れ日', atk: 10, heal: 18 },
        { name: '大枝の薙ぎ', atk: 28, heal: 0 },
        { name: '年輪の守り', atk: 0, heal: 14, fx: { type: 'guard' } },
        { name: '千年の大樹撃', atk: 42, heal: 0 },
        { name: '森の再誕', atk: 0, heal: 34 },
        { name: '芽吹きの嵐', atk: 26, heal: 18 }
      ],
      skill: {
        name: '茨の縛め', cd: 4,
        text: '敵前衛全員に、それぞれ攻撃力×8のダメージ（属性倍率なし・結界は有効）。さらに敵前衛全員を毒にする（ターンの始めに攻撃力×3のダメージを3回。毒では倒れない・毒に強い敵には効かない）。',
        effects: [{ type: 'damage', amount: 8, ignoreDefense: false }, { type: 'poison', value: 3, turns: 3 }]
      }
    },
    {
      id: 'chouchin', name: '墓場の提灯お化け', glyph: '提', maxHp: 87, element: 'dark', series: 2,
      subTypes: ['妖怪'],
      leaderSkill: { name: '夜の提灯行列', text: '呪闇属性の味方の通常技の攻撃の数字+2（攻撃0の技は除く）。', effects: [{ type: 'atkBonus', scope: 'element', element: 'dark', value: 2 }] },
      moves: [
        { name: '提灯の火', atk: 11, heal: 0 },
        { name: 'ぼんやり灯り', atk: 0, heal: 7 },
        { name: 'うらめし驚かし', atk: 12, heal: 0 },
        { name: 'ゆらゆら浮遊', atk: 0, heal: 6 },
        { name: '舌べろ叩き', atk: 10, heal: 0 },
        { name: '古びた蝋', atk: 2, heal: 5 },
        { name: '百鬼の灯火', atk: 17, heal: 0 },
        { name: '墓場の休み処', atk: 0, heal: 12 },
        { name: '夜回りの灯', atk: 9, heal: 7 }
      ],
      skill: {
        name: 'お化け提灯の脅し', cd: 3,
        text: 'このターンの通常技の攻撃の数字に5を加える（敵前衛全員・攻撃0の技には加算しない）。',
        effects: [{ type: 'atkBonus', value: 5 }]
      }
    },
    // ---- 手で追加 2026-11-23（★4・尖った2体：全部の技が吸収／全部の技が毒） ----
    {
      id: 'tamakui', name: '虚ろの魂喰らい', glyph: '魂', maxHp: 180, element: 'dark', series: 2,
      subTypes: ['魔人', '亡霊'],
      leaderSkill: { name: '渇きの契り', text: '味方全員の通常技に吸収がつく：与えたダメージの合計の5%だけ、使ったキャラが回復する（吸収の技なら、その割合に5%を足す）。', effects: [{ type: 'leech', percent: 5 }] },
      trait: { name: '飢えた追い打ち', text: '追撃：相手の前衛がピンチ（HP3割以下）なら、通常技がもう1回当たる（2回目は1回目の半分）。', effects: [{ type: 'pursuit', percent: 50, under: 30 }] },
      moves: [
        { name: '魂啜り', atk: 14, heal: 0, fx: { type: 'drain', percent: 25 } },
        { name: '影喰いの牙', atk: 18, heal: 0, fx: { type: 'drain', percent: 15 } },
        { name: '命吸いの手', atk: 12, heal: 0, fx: { type: 'drain', percent: 30 } },
        { name: '虚ろの抱擁', atk: 15, heal: 0, fx: { type: 'drain', percent: 20 } },
        { name: '闇喰み', atk: 20, heal: 0, fx: { type: 'drain', percent: 10 } },
        { name: '生気の簒奪', atk: 17, heal: 0, fx: { type: 'drain', percent: 20 } },
        { name: '魂の晩餐', atk: 24, heal: 0, fx: { type: 'drain', percent: 20 } },
        { name: '冥き渇き', atk: 14, heal: 0, fx: { type: 'drain', percent: 35 } },
        { name: '千の魂喰い', atk: 27, heal: 0, fx: { type: 'drain', percent: 20 } }
      ],
      skill: {
        name: '魂の宴', cd: 4,
        text: '敵前衛全員に、それぞれ攻撃力×10のダメージ（属性倍率なし・結界は有効）。与えたダメージの合計の15%だけ、味方前衛全員がそれぞれ回復する（回復疲労の影響なし）。',
        effects: [{ type: 'siphon', amount: 10, percent: 15 }]
      }
    },
    {
      id: 'dokujahime', name: '腐れ沼の毒蛇姫', glyph: '蛇', maxHp: 176, element: 'water', series: 2,
      subTypes: ['蛇', '魔女'],
      leaderSkill: { name: '瘴気の沼地', text: '味方が与える毒（通常技・スキル）の1回のダメージが1.5倍になる。', effects: [{ type: 'poisonBoost', percent: 50 }] },
      trait: { name: '毒の主', text: '毒に強い：毒にならない。', effects: [{ type: 'poisonResist' }] },
      moves: [
        { name: '毒蛇の牙', atk: 22, heal: 0, fx: { type: 'poison', value: 4, turns: 3 } },
        { name: '沼の瘴気', atk: 14, heal: 0, fx: { type: 'poison', value: 2, turns: 10 } },
        { name: '腐食の吐息', atk: 18, heal: 0, fx: { type: 'poison', value: 3, turns: 6 } },
        { name: '大蛇の締めつけ', atk: 26, heal: 0, fx: { type: 'poison', value: 5, turns: 2 } },
        { name: '澱みの雫', atk: 10, heal: 14, fx: { type: 'poison', value: 2, turns: 10 } },
        { name: '毒霧の舞', atk: 20, heal: 0, fx: { type: 'poison', value: 3, turns: 5 } },
        { name: '腐れ沼の大顎', atk: 34, heal: 0, fx: { type: 'poison', value: 6, turns: 3 } },
        { name: '永劫の猛毒', atk: 16, heal: 0, fx: { type: 'poison', value: 3, turns: 12 } },
        { name: '千年の蠱毒', atk: 30, heal: 0, fx: { type: 'poison', value: 4, turns: 8 } }
      ],
      skill: {
        name: '毒の開花', cd: 4,
        text: '毒になっている敵前衛全員に、それぞれ残っている毒のダメージ（1回の量×残りの回数）の3倍を、まとめて与える（防御・結界を無視。このダメージでは倒れる）。その敵の毒は消える。',
        effects: [{ type: 'venomBurst', mult: 3 }]
      }
    },
    // ---- 自動追加 2026-11-23（第2弾「魂と毒の宴」・★は無作為 2 4 2 3 1 1）----
    {
      id: 'kagaribi', name: '篝火の番人', glyph: '篝', maxHp: 106, element: 'fire', series: 2,
      subTypes: ['番人'],
      leaderSkill: { name: '夜通しの篝火', text: '猛火属性の味方の通常技の攻撃の数字+3（攻撃0の技は除く）。', effects: [{ type: 'atkBonus', scope: 'element', element: 'fire', value: 3 }] },
      moves: [
        { name: '篝火の一撃', atk: 17, heal: 0 },
        { name: '火の番の休息', atk: 0, heal: 11 },
        { name: '薪割りの斧', atk: 16, heal: 0 },
        { name: '夜番の温もり', atk: 3, heal: 7 },
        { name: '火の粉の雨', atk: 18, heal: 0 },
        { name: '灰掻き', atk: 0, heal: 8 },
        { name: '大篝火', atk: 25, heal: 0 },
        { name: '夜明けの焚き火', atk: 0, heal: 18 },
        { name: '炎の見張り', atk: 13, heal: 9 }
      ],
      skill: {
        name: '篝火の火柱', cd: 3,
        text: '敵前衛全員に、それぞれ攻撃力×10のダメージ（属性倍率なし・結界は有効）。',
        effects: [{ type: 'damage', amount: 10, ignoreDefense: false }]
      }
    },
    {
      id: 'daishisai', name: '天穹の大司祭', glyph: '穹', maxHp: 174, element: 'holy', series: 2,
      subTypes: ['聖職者', '賢者'],
      leaderSkill: { name: '天の裁光', text: '味方が通常技で回復すると、実際に回復した量の合計の15%を、敵前衛全員にそれぞれダメージとして与える（属性倍率なし・結界は有効）。', effects: [{ type: 'radiance', percent: 15 }] },
      trait: { name: '不屈の祈り', text: '根性：1戦に1回、倒れるダメージを受けても HP1 で耐える（HP が2以上のとき）。', effects: [{ type: 'guts' }] },
      moves: [
        { name: '天穹の光槍', atk: 24, heal: 0 },
        { name: '大いなる祝福', atk: 0, heal: 22 },
        { name: '聖印の裁き', atk: 20, heal: 0, fx: { type: 'weaken', stat: 'atk', percent: 30, turns: 2 } },
        { name: '光輪の癒し', atk: 8, heal: 20 },
        { name: '天啓の雷', atk: 26, heal: 0 },
        { name: '聖域の祈り', atk: 0, heal: 18, fx: { type: 'guard' } },
        { name: '天穹の審判', atk: 40, heal: 0 },
        { name: '万象の祝祷', atk: 0, heal: 34 },
        { name: '光満ちる聖堂', atk: 22, heal: 20 }
      ],
      skill: {
        name: '聖なる浄化', cd: 4,
        text: '味方前衛全員の毒・攻撃力ダウン・回復力ダウンを消し、それぞれ回復力×14回復する。',
        effects: [{ type: 'cleanse' }, { type: 'heal', amount: 14 }]
      }
    },
    {
      id: 'noichigo', name: '野苺摘みの少年', glyph: '苺', maxHp: 110, element: 'nature', series: 2,
      subTypes: ['村人'],
      leaderSkill: { name: '野苺の甘み', text: '味方全員の通常技の回復の数字+2（回復0の技は除く）。', effects: [{ type: 'healBonus', value: 2 }] },
      moves: [
        { name: '蔓の投げ縄', atk: 13, heal: 0 },
        { name: '野苺のおすそ分け', atk: 0, heal: 12 },
        { name: '小枝の鞭', atk: 14, heal: 0 },
        { name: '草笛の音', atk: 2, heal: 7 },
        { name: '石つぶて', atk: 15, heal: 0 },
        { name: '木陰のひと休み', atk: 0, heal: 8 },
        { name: '茂みの奇襲', atk: 22, heal: 0 },
        { name: '山盛りの野苺', atk: 0, heal: 19 },
        { name: '藪こぎ', atk: 11, heal: 9 }
      ],
      skill: {
        name: '甘い野苺籠', cd: 3,
        text: '味方前衛全員を、それぞれ回復力×11回復する。',
        effects: [{ type: 'heal', amount: 11 }]
      }
    },
    {
      id: 'shiryou', name: '骨笛の死霊術師', glyph: '骨', maxHp: 142, element: 'dark', series: 2,
      subTypes: ['魔術師', '亡霊'],
      leaderSkill: { name: '死霊の行進', text: '呪闇属性の味方の通常技の攻撃の数字+4（攻撃0の技は除く）。', effects: [{ type: 'atkBonus', scope: 'element', element: 'dark', value: 4 }] },
      trait: { name: '先駆けの死霊', text: '先手：自分の陣営の最初のターンだけ、通常技の攻撃が1.5倍。', effects: [{ type: 'firstStrike', mult: 1.5 }] },
      moves: [
        { name: '骨笛の呪音', atk: 21, heal: 0 },
        { name: '屍の衣', atk: 0, heal: 13 },
        { name: '怨霊の爪', atk: 17, heal: 0, fx: { type: 'weaken', stat: 'heal', percent: 30, turns: 2 } },
        { name: '冥火の灯', atk: 4, heal: 8 },
        { name: '骸骨兵の槍', atk: 23, heal: 0 },
        { name: '墓土の眠り', atk: 0, heal: 11 },
        { name: '死者の大行列', atk: 33, heal: 0 },
        { name: '魂鎮めの調べ', atk: 0, heal: 23 },
        { name: '亡者の合唱', atk: 19, heal: 12 }
      ],
      skill: {
        name: '死霊の嘆き', cd: 4,
        text: '敵前衛全員に、それぞれ攻撃力×12のダメージ（属性倍率なし・結界は有効）。',
        effects: [{ type: 'damage', amount: 12, ignoreDefense: false }]
      }
    },
    {
      id: 'mizukumi', name: '井戸の水汲み娘', glyph: '汲', maxHp: 90, element: 'water', series: 2,
      subTypes: ['村人'],
      leaderSkill: { name: '井戸端の和み', text: '味方全員の最大HP+4%。', effects: [{ type: 'maxHp', scope: 'all', percent: 4 }] },
      moves: [
        { name: '桶の水かけ', atk: 10, heal: 0 },
        { name: '冷たい井戸水', atk: 0, heal: 9 },
        { name: 'つるべ落とし', atk: 11, heal: 0 },
        { name: '水撒き', atk: 2, heal: 5 },
        { name: '天秤棒の一振り', atk: 12, heal: 0 },
        { name: '湧き水の雫', atk: 0, heal: 7 },
        { name: '大桶ひっくり返し', atk: 17, heal: 0 },
        { name: '清らかな湧水', atk: 0, heal: 14 },
        { name: '水汲みの歌', atk: 8, heal: 8 }
      ],
      skill: {
        name: '井戸の恵み', cd: 3,
        text: '味方前衛全員を、それぞれ回復力×10回復する。',
        effects: [{ type: 'heal', amount: 10 }]
      }
    },
    {
      id: 'yakiguri', name: '焼き栗売りの娘', glyph: '栗', maxHp: 88, element: 'fire', series: 2,
      subTypes: ['商人'],
      leaderSkill: { name: '焼きたての香り', text: '味方全員の通常技の回復の数字+1（回復0の技は除く）。', effects: [{ type: 'healBonus', value: 1 }] },
      moves: [
        { name: '弾け栗', atk: 12, heal: 0 },
        { name: 'ほくほく焼き栗', atk: 0, heal: 8 },
        { name: '炭火あおぎ', atk: 11, heal: 0 },
        { name: '紙袋のぬくもり', atk: 0, heal: 6 },
        { name: 'いが栗投げ', atk: 13, heal: 0 },
        { name: '呼び込みの声', atk: 2, heal: 4 },
        { name: '大鍋の爆ぜ栗', atk: 18, heal: 0 },
        { name: '甘栗のおまけ', atk: 0, heal: 13 },
        { name: '屋台の火加減', atk: 10, heal: 6 }
      ],
      skill: {
        name: '爆ぜる栗の雨', cd: 3,
        text: '敵前衛全員に、それぞれ攻撃力×9のダメージ（属性倍率なし・結界は有効）。',
        effects: [{ type: 'damage', amount: 9, ignoreDefense: false }]
      }
    },
    // ---- 自動追加 2026-11-24（第2弾「魂と毒の宴」・★は無作為 2 2 1 3 2 1）----
    {
      id: 'shahonshi', name: '聖典の写本師', glyph: '写', maxHp: 110, element: 'holy', series: 2,
      subTypes: ['聖職者', '学者'],
      leaderSkill: { name: '写本の加護', text: '味方の固有スキルの回復の数字+3（対象1体ごと）。', effects: [{ type: 'skillHealBonus', value: 3 }] },
      moves: [
        { name: '羽ペンの一閃', atk: 13, heal: 0 },
        { name: '祈祷文の朗読', atk: 0, heal: 12 },
        { name: '分厚い聖典', atk: 15, heal: 0 },
        { name: '金泥の挿絵', atk: 3, heal: 7 },
        { name: '光る頭文字', atk: 16, heal: 0 },
        { name: '書見台の静寂', atk: 0, heal: 9 },
        { name: '聖句の連なり', atk: 23, heal: 0 },
        { name: '写本の祝福', atk: 0, heal: 19 },
        { name: '頁めくりの光', atk: 11, heal: 9 }
      ],
      skill: {
        name: '聖典の頁風', cd: 3,
        text: '味方前衛全員を、それぞれ回復力×11回復する。',
        effects: [{ type: 'heal', amount: 11 }]
      }
    },
    {
      id: 'niwashi', name: '花守の庭師', glyph: '庭', maxHp: 112, element: 'nature', series: 2,
      subTypes: ['村人'],
      leaderSkill: { name: '手入れの行き届いた庭', text: '味方全員の最大HP+5%。', effects: [{ type: 'maxHp', scope: 'all', percent: 5 }] },
      moves: [
        { name: '剪定ばさみ', atk: 14, heal: 0 },
        { name: '如雨露の恵み', atk: 0, heal: 11 },
        { name: '熊手の払い', atk: 13, heal: 0 },
        { name: '花壇の香り', atk: 2, heal: 8 },
        { name: '鋤の一撃', atk: 16, heal: 0 },
        { name: '腐葉土の床', atk: 0, heal: 8 },
        { name: '生け垣の迷路', atk: 22, heal: 0 },
        { name: '満開の庭園', atk: 0, heal: 19 },
        { name: '接ぎ木の技', atk: 11, heal: 9 }
      ],
      skill: {
        name: '花吹雪の庭', cd: 3,
        text: '敵前衛全員に、それぞれ攻撃力×9のダメージ（属性倍率なし・結界は有効）。',
        effects: [{ type: 'damage', amount: 9, ignoreDefense: false }]
      }
    },
    {
      id: 'hasumori', name: '蓮池の子守り', glyph: '蓮', maxHp: 92, element: 'water', series: 2,
      subTypes: ['村人'],
      leaderSkill: { name: '子守唄の水面', text: '味方全員の通常技の回復の数字+1（回復0の技は除く）。', effects: [{ type: 'healBonus', value: 1 }] },
      moves: [
        { name: '蓮の葉はたき', atk: 11, heal: 0 },
        { name: '水面の子守唄', atk: 0, heal: 9 },
        { name: '蛙跳ね', atk: 10, heal: 0 },
        { name: '睡蓮のゆりかご', atk: 0, heal: 6 },
        { name: '池の小石', atk: 12, heal: 0 },
        { name: '泥んこ遊び', atk: 3, heal: 4 },
        { name: '大きな水しぶき', atk: 17, heal: 0 },
        { name: '蓮の花の目覚め', atk: 0, heal: 14 },
        { name: '池めぐり', atk: 9, heal: 7 }
      ],
      skill: {
        name: '蓮池のさざ波', cd: 3,
        text: '味方前衛全員を、それぞれ回復力×10回復する。',
        effects: [{ type: 'heal', amount: 10 }]
      }
    },
    {
      id: 'yamabiko', name: '山彦の弓守', glyph: '彦', maxHp: 146, element: 'nature', series: 2,
      subTypes: ['狩人', '精霊'],
      leaderSkill: { name: '木霊の返し矢', text: '自然属性の味方の通常技の攻撃の数字+4（攻撃0の技は除く）。', effects: [{ type: 'atkBonus', scope: 'element', element: 'nature', value: 4 }] },
      trait: { name: '山彦の二の矢', text: '追撃：相手の前衛がピンチ（HP3割以下）なら、通常技がもう1回当たる（2回目は1回目の半分）。', effects: [{ type: 'pursuit', percent: 50, under: 30 }] },
      moves: [
        { name: '木霊の矢', atk: 21, heal: 0 },
        { name: '山の清水', atk: 0, heal: 13 },
        { name: '毒苔の鏃', atk: 13, heal: 0, fx: { type: 'poison', value: 3, turns: 3 } },
        { name: '峰渡りの風', atk: 4, heal: 8 },
        { name: '岩穿ちの矢', atk: 23, heal: 0 },
        { name: '尾根の休息', atk: 0, heal: 11 },
        { name: '千本の木霊矢', atk: 33, heal: 0 },
        { name: '深山の息吹', atk: 0, heal: 23 },
        { name: '山彦の呼び声', atk: 18, heal: 12 }
      ],
      skill: {
        name: '谺の矢嵐', cd: 4,
        text: '敵前衛全員に、それぞれ攻撃力×12のダメージ（属性倍率なし・結界は有効）。',
        effects: [{ type: 'damage', amount: 12, ignoreDefense: false }]
      }
    },
    {
      id: 'hifuki', name: '火吹きの大道芸人', glyph: '芸', maxHp: 106, element: 'fire', series: 2,
      subTypes: ['芸人'],
      leaderSkill: { name: '大道芸の熱気', text: '味方の固有スキルのダメージの数字+3（対象1体ごと）。', effects: [{ type: 'skillDamageBonus', value: 3 }] },
      moves: [
        { name: '火吹きの芸', atk: 16, heal: 0 },
        { name: '投げ銭の喝采', atk: 0, heal: 10 },
        { name: '松明のお手玉', atk: 15, heal: 0 },
        { name: '道化のおどけ', atk: 2, heal: 7 },
        { name: '火の輪くぐり', atk: 18, heal: 0 },
        { name: '幕間のひと息', atk: 0, heal: 8 },
        { name: '火竜の大見得', atk: 25, heal: 0 },
        { name: 'アンコールの拍手', atk: 0, heal: 17 },
        { name: '炎の綱渡り', atk: 13, heal: 8 }
      ],
      skill: {
        name: '大火炎の見せ場', cd: 3,
        text: '敵前衛全員に、それぞれ攻撃力×10のダメージ（属性倍率なし・結界は有効）。',
        effects: [{ type: 'damage', amount: 10, ignoreDefense: false }]
      }
    },
    {
      id: 'inorigo', name: '野辺の祈り子', glyph: '祈', maxHp: 90, element: 'holy', series: 2,
      subTypes: ['聖職者'],
      leaderSkill: { name: '小さな祈り', text: '味方全員の最大HP+4%。', effects: [{ type: 'maxHp', scope: 'all', percent: 4 }] },
      moves: [
        { name: '野花の礫', atk: 11, heal: 0 },
        { name: '道端の祈り', atk: 0, heal: 9 },
        { name: '杖のひと振り', atk: 10, heal: 0 },
        { name: '朝露のしずく', atk: 2, heal: 5 },
        { name: '祠の光', atk: 12, heal: 0 },
        { name: '野辺の微笑み', atk: 0, heal: 7 },
        { name: '天への願い', atk: 17, heal: 0 },
        { name: '野辺送りの灯', atk: 0, heal: 14 },
        { name: '祈りの花輪', atk: 8, heal: 8 }
      ],
      skill: {
        name: '祈り子の願い', cd: 3,
        text: '味方前衛全員を、それぞれ回復力×10回復する。',
        effects: [{ type: 'heal', amount: 10 }]
      }
    },
    // ---- 自動追加 2026-11-25（第2弾「魂と毒の宴」・★は無作為 1 3 2 2 3 1）----
    {
      id: 'koumori', name: '軒下の蝙蝠っ子', glyph: '蝠', maxHp: 92, element: 'dark', series: 2,
      subTypes: ['獣'],
      leaderSkill: { name: '夜更かしの羽音', text: '味方全員の最大HP+4%。', effects: [{ type: 'maxHp', scope: 'all', percent: 4 }] },
      moves: [
        { name: '小さな噛みつき', atk: 12, heal: 0 },
        { name: '逆さ吊りの昼寝', atk: 0, heal: 8 },
        { name: '羽ばたき打ち', atk: 11, heal: 0 },
        { name: '超音波のささやき', atk: 3, heal: 4 },
        { name: '軒先からの急降下', atk: 13, heal: 0 },
        { name: '軒下の雨宿り', atk: 0, heal: 7 },
        { name: '群れの大旋回', atk: 18, heal: 0 },
        { name: '月夜の毛づくろい', atk: 0, heal: 13 },
        { name: '夜風のひと舞い', atk: 9, heal: 7 }
      ],
      skill: {
        name: '軒下の大群舞', cd: 3,
        text: '敵前衛全員に、それぞれ攻撃力×8のダメージ（属性倍率なし・結界は有効）。',
        effects: [{ type: 'damage', amount: 8, ignoreDefense: false }]
      }
    },
    {
      id: 'uzushio', name: '渦潮の海竜使い', glyph: '渦', maxHp: 148, element: 'water', series: 2,
      subTypes: ['竜使い', '海の民'],
      leaderSkill: { name: '大渦の守り', text: '味方全員の通常技の回復の数字+2（回復0の技は除く）。', effects: [{ type: 'healBonus', value: 2 }] },
      trait: { name: '海竜の鱗', text: '根性：1戦に1回、倒れるダメージを受けてもHP1で耐える（HPが2以上のとき）。', effects: [{ type: 'guts' }] },
      moves: [
        { name: '海竜の尾撃', atk: 20, heal: 0 },
        { name: '潮の満ち引き', atk: 0, heal: 14 },
        { name: '渦巻く牙', atk: 15, heal: 0, fx: { type: 'drain', percent: 30 } },
        { name: '波間の囁き', atk: 4, heal: 9 },
        { name: '大渦の一撃', atk: 22, heal: 0 },
        { name: '珊瑚の寝床', atk: 0, heal: 12 },
        { name: '海竜の大咆哮', atk: 32, heal: 0 },
        { name: '深海の癒やし', atk: 0, heal: 24 },
        { name: '鳴門の舞', atk: 18, heal: 13 }
      ],
      skill: {
        name: '渦潮の呑み込み', cd: 4,
        text: '敵前衛全員に、それぞれ攻撃力×12のダメージ（属性倍率なし・結界は有効）。',
        effects: [{ type: 'damage', amount: 12, ignoreDefense: false }]
      }
    },
    {
      id: 'imoji', name: '鋳物師の娘', glyph: '鋳', maxHp: 108, element: 'fire', series: 2,
      subTypes: ['職人'],
      leaderSkill: { name: '湯口の熱', text: '猛火属性の味方の通常技の攻撃の数字+2（攻撃0の技は除く）。', effects: [{ type: 'atkBonus', scope: 'element', element: 'fire', value: 2 }] },
      moves: [
        { name: '湯汲み柄杓', atk: 15, heal: 0 },
        { name: '鋳型の冷まし', atk: 0, heal: 10 },
        { name: '真砂の目潰し', atk: 14, heal: 0 },
        { name: 'ふいご踏み', atk: 3, heal: 6 },
        { name: '溶けた銅', atk: 17, heal: 0 },
        { name: '炉端の握り飯', atk: 0, heal: 9 },
        { name: '大釜の鋳込み', atk: 24, heal: 0 },
        { name: '焼き上がりの鐘', atk: 0, heal: 17 },
        { name: '火花の型抜き', atk: 12, heal: 8 }
      ],
      skill: {
        name: '灼けた湯流し', cd: 3,
        text: '敵前衛全員に、それぞれ攻撃力×10のダメージ（属性倍率なし・結界は有効）。',
        effects: [{ type: 'damage', amount: 10, ignoreDefense: false }]
      }
    },
    {
      id: 'chikurin', name: '竹林の隠者', glyph: '竹', maxHp: 112, element: 'nature', series: 2,
      subTypes: ['隠者'],
      leaderSkill: { name: '竹林の静けさ', text: '味方の固有スキルの回復の数字+3（対象1体ごと）。', effects: [{ type: 'skillHealBonus', value: 3 }] },
      moves: [
        { name: '竹杖の突き', atk: 13, heal: 0 },
        { name: '笹の葉茶', atk: 0, heal: 11 },
        { name: 'しなる若竹', atk: 14, heal: 0 },
        { name: '竹の子掘り', atk: 3, heal: 7 },
        { name: '竹槍の構え', atk: 15, heal: 0 },
        { name: '庵の座禅', atk: 0, heal: 9 },
        { name: '竹林の嵐', atk: 22, heal: 0 },
        { name: '清風の悟り', atk: 0, heal: 18 },
        { name: '竹取りの月', atk: 10, heal: 10 }
      ],
      skill: {
        name: '笹鳴りの癒やし', cd: 3,
        text: '味方前衛全員を、それぞれ回復力×11回復する。',
        effects: [{ type: 'heal', amount: 11 }]
      }
    },
    {
      id: 'kagamimori', name: '黄泉の鏡守', glyph: '鏡', maxHp: 140, element: 'dark', series: 2,
      subTypes: ['巫女', '亡霊'],
      leaderSkill: { name: '合わせ鏡の呪い', text: '味方の固有スキルのダメージの数字+4（対象1体ごと）。', effects: [{ type: 'skillDamageBonus', value: 4 }] },
      trait: { name: '映し身の追い打ち', text: '追撃：相手の前衛がピンチ（HP3割以下）なら、通常技がもう1回当たる（2回目は1回目の半分）。', effects: [{ type: 'pursuit', percent: 50, under: 30 }] },
      moves: [
        { name: '鏡面の刃', atk: 22, heal: 0 },
        { name: '冥界の水鏡', atk: 0, heal: 12 },
        { name: '曇り鏡の呪詛', atk: 16, heal: 0, fx: { type: 'poison', value: 3, turns: 3 } },
        { name: '映し返し', atk: 5, heal: 7 },
        { name: '黄泉の照り返し', atk: 24, heal: 0 },
        { name: '鏡台の眠り', atk: 0, heal: 11 },
        { name: '千枚鏡の乱反射', atk: 34, heal: 0 },
        { name: '魂映しの光', atk: 0, heal: 22 },
        { name: '鏡の奥の囁き', atk: 19, heal: 11 }
      ],
      skill: {
        name: '黄泉鏡の閃き', cd: 4,
        text: '敵前衛全員に、それぞれ攻撃力×12のダメージ（属性倍率なし・結界は有効）。',
        effects: [{ type: 'damage', amount: 12, ignoreDefense: false }]
      }
    },
    {
      id: 'junrei', name: '巡礼の少女', glyph: '巡', maxHp: 94, element: 'holy', series: 2,
      subTypes: ['聖職者'],
      leaderSkill: { name: '巡礼の歩み', text: '味方全員の通常技の回復の数字+1（回復0の技は除く）。', effects: [{ type: 'healBonus', value: 1 }] },
      moves: [
        { name: '巡礼杖の一打', atk: 11, heal: 0 },
        { name: '旅の祈り', atk: 0, heal: 9 },
        { name: '小石の投げ打ち', atk: 10, heal: 0 },
        { name: '聖水のひと口', atk: 2, heal: 6 },
        { name: '道標の光', atk: 12, heal: 0 },
        { name: '宿坊の休息', atk: 0, heal: 7 },
        { name: '聖地への誓い', atk: 17, heal: 0 },
        { name: '巡礼路の加護', atk: 0, heal: 14 },
        { name: '朝の鐘の祈り', atk: 8, heal: 8 }
      ],
      skill: {
        name: '巡礼者の祈願', cd: 3,
        text: '味方前衛全員を、それぞれ回復力×10回復する。',
        effects: [{ type: 'heal', amount: 10 }]
      }
    },
    // ---- 自動追加 2026-11-26（第2弾「魂と毒の宴」・★は無作為 1 1 3 2 2 3 → 残り2体なので先頭の 1 1）----
    {
      id: 'yakiimo', name: '焼き芋屋の娘', glyph: '芋', maxHp: 92, element: 'fire', series: 2,
      subTypes: ['商人'],
      leaderSkill: { name: 'ほかほかの差し入れ', text: '味方全員の最大HP+4%。', effects: [{ type: 'maxHp', scope: 'all', percent: 4 }] },
      moves: [
        { name: '焼け石の投げ打ち', atk: 12, heal: 0 },
        { name: 'ほくほくのひと口', atk: 0, heal: 8 },
        { name: '火箸のひと突き', atk: 11, heal: 0 },
        { name: '落ち葉の焚き火', atk: 3, heal: 4 },
        { name: '熱々の石焼き', atk: 13, heal: 0 },
        { name: '屋台の湯気', atk: 0, heal: 7 },
        { name: '大鍋の焼き上げ', atk: 18, heal: 0 },
        { name: '甘い蜜の香り', atk: 0, heal: 13 },
        { name: '売り声の火の粉', atk: 9, heal: 7 }
      ],
      skill: {
        name: '石焼きの熱波', cd: 3,
        text: '敵前衛全員に、それぞれ攻撃力×8のダメージ（属性倍率なし・結界は有効）。',
        effects: [{ type: 'damage', amount: 8, ignoreDefense: false }]
      }
    },
    {
      id: 'hasukaeru', name: '蓮池の蛙っ子', glyph: '蛙', maxHp: 90, element: 'water', series: 2,
      subTypes: ['獣'],
      leaderSkill: { name: '蓮の葉の雫', text: '味方全員の通常技の回復の数字+1（回復0の技は除く）。', effects: [{ type: 'healBonus', value: 1 }] },
      moves: [
        { name: '跳ね飛び蹴り', atk: 11, heal: 0 },
        { name: '蓮の葉の昼寝', atk: 0, heal: 9 },
        { name: '舌のひと打ち', atk: 12, heal: 0 },
        { name: '池の水浴び', atk: 2, heal: 5 },
        { name: '水しぶき跳ね', atk: 13, heal: 0 },
        { name: '雨乞いの合唱', atk: 0, heal: 7 },
        { name: '大跳びの水落とし', atk: 17, heal: 0 },
        { name: '蓮華の癒やし水', atk: 0, heal: 14 },
        { name: '夕立の歌', atk: 8, heal: 8 }
      ],
      skill: {
        name: '蛙の大合唱', cd: 3,
        text: '味方前衛全員を、それぞれ回復力×10回復する。',
        effects: [{ type: 'heal', amount: 10 }]
      }
    },
    // ---- 自動追加 2026-11-28（第3弾「月下の百鬼夜行」・★は無作為 3 2 3 2 2 1）----
    {
      id: 'inarigitsune', name: '月白の稲荷狐', glyph: '稲', maxHp: 140, element: 'holy', series: 3,
      subTypes: ['獣', '神使'],
      leaderSkill: { name: '社の御守り', text: '戦闘開始時、味方前衛全員に結界を付ける（各自、次に受ける防御可能なダメージ1回を半減）。', effects: [{ type: 'startBarrier' }] },
      trait: { name: '一番祓い', text: '先手：戦闘で自分の陣営の最初のターンだけ、通常技の攻撃1.5倍。', effects: [{ type: 'firstStrike', mult: 1.5 }] },
      moves: [
        { name: '狐火の祓い', atk: 20, heal: 0 },
        { name: '稲穂の恵み', atk: 0, heal: 12 },
        { name: '鳥居くぐりの舞', atk: 15, heal: 0, fx: { type: 'weaken', stat: 'atk', percent: 25, turns: 2 } },
        { name: '神楽鈴の音', atk: 5, heal: 7 },
        { name: '白尾の一閃', atk: 23, heal: 0 },
        { name: '社の静けさ', atk: 0, heal: 11 },
        { name: '九尾の神火', atk: 33, heal: 0 },
        { name: '稲荷の加護', atk: 0, heal: 22 },
        { name: '月下の神楽', atk: 18, heal: 11 }
      ],
      skill: {
        name: '千本鳥居の結界', cd: 4,
        text: '味方前衛全員に結界を付ける。さらに、味方前衛全員をそれぞれ回復力×8回復する。',
        effects: [{ type: 'barrier' }, { type: 'heal', amount: 8 }]
      }
    },
    {
      id: 'sawakappa', name: '沢渡りの河童', glyph: '河', maxHp: 110, element: 'nature', series: 3,
      subTypes: ['妖怪'],
      leaderSkill: { name: '胡瓜の差し入れ', text: '味方全員の最大HP+5%。', effects: [{ type: 'maxHp', scope: 'all', percent: 5 }] },
      moves: [
        { name: '甲羅の体当たり', atk: 14, heal: 0 },
        { name: '皿の水差し', atk: 0, heal: 10 },
        { name: '尻子玉抜き', atk: 13, heal: 0 },
        { name: '沢蟹つまみ', atk: 3, heal: 6 },
        { name: '水かきの張り手', atk: 16, heal: 0 },
        { name: '岩陰の昼寝', atk: 0, heal: 9 },
        { name: '大渦の相撲', atk: 23, heal: 0 },
        { name: '清流の皿満たし', atk: 0, heal: 17 },
        { name: '川面の水鉄砲', atk: 11, heal: 8 }
      ],
      skill: {
        name: '河童の川流し', cd: 3,
        text: '敵前衛全員に、それぞれ攻撃力×10のダメージ（属性倍率なし・結界は有効）。',
        effects: [{ type: 'damage', amount: 10, ignoreDefense: false }]
      }
    },
    {
      id: 'oboroonibi', name: '朧夜の鬼火使い', glyph: '朧', maxHp: 138, element: 'dark', series: 3,
      subTypes: ['妖怪', '術師'],
      leaderSkill: { name: '百鬼の行列', text: '呪闇属性の味方の通常技の攻撃の数字+3（攻撃0の技は除く）。', effects: [{ type: 'atkBonus', scope: 'element', element: 'dark', value: 3 }] },
      trait: { name: '消えぬ鬼火', text: '根性：1戦に1回、倒れるダメージを受けても HP1 で耐える（HP が2以上のとき）。', effects: [{ type: 'guts' }] },
      moves: [
        { name: '青い鬼火', atk: 22, heal: 0 },
        { name: '夜霧の衣', atk: 0, heal: 12 },
        { name: '鬼火の三つ巴', atk: 18, heal: 0, fx: { type: 'multi', hits: 3 } },
        { name: '提灯の明かり', atk: 5, heal: 6 },
        { name: '朧月の呪い', atk: 24, heal: 0 },
        { name: '丑三つの眠り', atk: 0, heal: 11 },
        { name: '百鬼の大火輪', atk: 34, heal: 0 },
        { name: '冥火の温もり', atk: 0, heal: 21 },
        { name: '狐狸の化かし火', atk: 19, heal: 10 }
      ],
      skill: {
        name: '鬼火の大行列', cd: 4,
        text: '敵前衛全員に、それぞれ攻撃力×12のダメージ（属性倍率なし・結界は有効）。',
        effects: [{ type: 'damage', amount: 12, ignoreDefense: false }]
      }
    },
    {
      id: 'yukimijo', name: '雪見の雪女', glyph: '雪', maxHp: 108, element: 'water', series: 3,
      subTypes: ['妖怪'],
      leaderSkill: { name: '雪化粧', text: '味方全員の通常技の回復の数字+1（回復0の技は除く）。', effects: [{ type: 'healBonus', value: 1 }] },
      moves: [
        { name: '凍て息', atk: 13, heal: 0 },
        { name: '雪見障子', atk: 0, heal: 11 },
        { name: '氷柱落とし', atk: 14, heal: 0 },
        { name: '粉雪の舞', atk: 3, heal: 6 },
        { name: '吹雪の袖', atk: 15, heal: 0 },
        { name: 'かまくらの灯', atk: 0, heal: 9 },
        { name: '白魔の大吹雪', atk: 22, heal: 0 },
        { name: '雪解けの雫', atk: 0, heal: 18 },
        { name: '六花の吐息', atk: 10, heal: 9 }
      ],
      skill: {
        name: '深雪の眠り', cd: 3,
        text: '味方前衛全員を、それぞれ回復力×12回復する。',
        effects: [{ type: 'heal', amount: 12 }]
      }
    },
    {
      id: 'karakasa', name: '唐傘の付喪神', glyph: '傘', maxHp: 106, element: 'fire', series: 3,
      subTypes: ['妖怪', '道具'],
      leaderSkill: { name: '番傘の火除け', text: '猛火属性の味方の通常技の攻撃の数字+2（攻撃0の技は除く）。', effects: [{ type: 'atkBonus', scope: 'element', element: 'fire', value: 2 }] },
      moves: [
        { name: '一本足跳び', atk: 15, heal: 0 },
        { name: '油紙の雨宿り', atk: 0, heal: 10 },
        { name: '骨組みの突き', atk: 14, heal: 0 },
        { name: 'べろり舐め', atk: 3, heal: 6 },
        { name: '火の粉の傘回し', atk: 17, heal: 0 },
        { name: '軒先の干し', atk: 0, heal: 8 },
        { name: '大番傘の焔舞', atk: 24, heal: 0 },
        { name: '蛇の目の守り', atk: 0, heal: 16 },
        { name: '提灯傘の灯', atk: 12, heal: 7 }
      ],
      skill: {
        name: '唐傘の火車回し', cd: 3,
        text: '敵前衛全員に、それぞれ攻撃力×10のダメージ（属性倍率なし・結界は有効）。',
        effects: [{ type: 'damage', amount: 10, ignoreDefense: false }]
      }
    },
    {
      id: 'kodamawarabe', name: '木霊の童', glyph: '霊', maxHp: 92, element: 'nature', series: 3,
      subTypes: ['精霊'],
      leaderSkill: { name: 'こだま返し', text: '味方の固有スキルの回復の数字+2（対象1体ごと）。', effects: [{ type: 'skillHealBonus', value: 2 }] },
      moves: [
        { name: '小枝のつつき', atk: 11, heal: 0 },
        { name: '若葉の寝床', atk: 0, heal: 9 },
        { name: '木の実落とし', atk: 12, heal: 0 },
        { name: '首かしげ', atk: 2, heal: 5 },
        { name: '根っこ転がし', atk: 13, heal: 0 },
        { name: '森の子守歌', atk: 0, heal: 7 },
        { name: '大木の呼び声', atk: 17, heal: 0 },
        { name: '木漏れ日の癒やし', atk: 0, heal: 13 },
        { name: 'カタカタ笑い', atk: 8, heal: 7 }
      ],
      skill: {
        name: '森のこだま', cd: 3,
        text: '味方前衛全員を、それぞれ回復力×10回復する。',
        effects: [{ type: 'heal', amount: 10 }]
      }
    },
    // ---- 自動追加 2026-11-29（第3弾「月下の百鬼夜行」・★は無作為 3 3 1 2 4 1）----
    {
      id: 'komainu', name: '阿吽の狛犬', glyph: '狛', maxHp: 142, element: 'holy', series: 3,
      subTypes: ['神使', '獣'],
      leaderSkill: { name: '参道の守り', text: '味方の固有スキルの回復の数字+5（対象1体ごと）。', effects: [{ type: 'skillHealBonus', value: 5 }] },
      trait: { name: '石の踏ん張り', text: '根性：1戦に1回、倒れるダメージを受けても HP1 で耐える（HP が2以上のとき）。', effects: [{ type: 'guts' }] },
      moves: [
        { name: '阿吽の咆哮', atk: 20, heal: 0 },
        { name: '社守りの息', atk: 0, heal: 12 },
        { name: '石台の突進', atk: 14, heal: 0, fx: { type: 'weaken', stat: 'heal', percent: 25, turns: 2 } },
        { name: '鈴緒の響き', atk: 5, heal: 6 },
        { name: '獅子舞の牙', atk: 22, heal: 0 },
        { name: '苔むす石の休息', atk: 0, heal: 11 },
        { name: '阿形の大咆哮', atk: 32, heal: 0 },
        { name: '吽形の守り', atk: 0, heal: 21 },
        { name: '狛の神威', atk: 17, heal: 11 }
      ],
      skill: {
        name: '阿吽の構え', cd: 4,
        text: '味方前衛全員に結界を付ける。さらに、味方前衛全員をそれぞれ回復力×6回復する。',
        effects: [{ type: 'barrier' }, { type: 'heal', amount: 6 }]
      }
    },
    {
      id: 'kashaneko', name: '夜駆けの火車猫', glyph: '車', maxHp: 136, element: 'fire', series: 3,
      subTypes: ['妖怪', '獣'],
      leaderSkill: { name: '火車の行列', text: '猛火属性の味方の通常技の攻撃の数字+3（攻撃0の技は除く）。', effects: [{ type: 'atkBonus', scope: 'element', element: 'fire', value: 3 }] },
      trait: { name: '亡者さらい', text: '追撃：相手の前衛が HP3割以下なら、通常技がもう1回（2回目は1回目の半分）。', effects: [{ type: 'pursuit', percent: 50, under: 30 }] },
      moves: [
        { name: '火車の爪', atk: 22, heal: 0 },
        { name: '縁側の毛づくろい', atk: 0, heal: 10 },
        { name: '燃える車輪', atk: 18, heal: 0, fx: { type: 'multi', hits: 3 } },
        { name: '鈴の首輪', atk: 6, heal: 5 },
        { name: '炎の駆け抜け', atk: 24, heal: 0 },
        { name: '屋根の上の昼寝', atk: 0, heal: 10 },
        { name: '業火の大車輪', atk: 35, heal: 0 },
        { name: '猫又の温もり', atk: 0, heal: 20 },
        { name: '二股の尾火', atk: 20, heal: 9 }
      ],
      skill: {
        name: '葬送の炎車', cd: 4,
        text: '敵前衛全員に、それぞれ攻撃力×9のダメージ（属性倍率なし・結界は有効）。さらに敵前衛全員を毒にする（ターンの始めに攻撃力×2のダメージを2回。毒では倒れない・毒に強い敵には効かない）。',
        effects: [{ type: 'damage', amount: 9, ignoreDefense: false }, { type: 'poison', value: 2, turns: 2 }]
      }
    },
    {
      id: 'azukiarai', name: '川辺の小豆洗い', glyph: '豆', maxHp: 92, element: 'water', series: 3,
      subTypes: ['妖怪'],
      leaderSkill: { name: 'しょきしょきの音', text: '水脈属性の味方の通常技の攻撃の数字+2（攻撃0の技は除く）。', effects: [{ type: 'atkBonus', scope: 'element', element: 'water', value: 2 }] },
      moves: [
        { name: '小豆まき', atk: 10, heal: 0 },
        { name: '川の水すくい', atk: 0, heal: 8 },
        { name: 'ざるの振り下ろし', atk: 11, heal: 0 },
        { name: '小豆の粒雨', atk: 2, heal: 5 },
        { name: '川面のしぶき', atk: 12, heal: 0 },
        { name: '橋の下の休み', atk: 0, heal: 7 },
        { name: '洗い場の大水音', atk: 18, heal: 0 },
        { name: '小豆粥の湯気', atk: 0, heal: 14 },
        { name: '夜の川瀬歌', atk: 8, heal: 7 }
      ],
      skill: {
        name: '小豆とごうか', cd: 3,
        text: '味方前衛全員を、それぞれ回復力×8回復する。',
        effects: [{ type: 'heal', amount: 8 }]
      }
    },
    {
      id: 'tanibiko', name: '谷渡りの山彦', glyph: '響', maxHp: 112, element: 'nature', series: 3,
      subTypes: ['妖怪', '精霊'],
      leaderSkill: { name: '木霊返し', text: '味方の固有スキルのダメージの数字+3（対象1体ごと）。', effects: [{ type: 'skillDamageBonus', value: 3 }] },
      moves: [
        { name: '谷間の呼び声', atk: 15, heal: 0 },
        { name: '岩清水のひと口', atk: 0, heal: 10 },
        { name: '岩跳ねの蹴り', atk: 13, heal: 0 },
        { name: 'やまびこ遊び', atk: 4, heal: 6 },
        { name: '崖くだりの体当たり', atk: 16, heal: 0 },
        { name: '尾根の日向ぼっこ', atk: 0, heal: 9 },
        { name: '千山の大反響', atk: 24, heal: 0 },
        { name: '峰の湧き水', atk: 0, heal: 18 },
        { name: '谷風の口笛', atk: 12, heal: 8 }
      ],
      skill: {
        name: '返し声', cd: 3,
        text: '確定した数字を1回振り直す。同じ数字が出ることもある。',
        effects: [{ type: 'reroll' }]
      }
    },
    {
      id: 'nue', name: '凶夜の鵺', glyph: '鵺', maxHp: 176, element: 'dark', series: 3,
      subTypes: ['妖怪', '魔獣'],
      leaderSkill: { name: '闇夜の狩り場', text: '味方の通常技は、毒・攻撃力ダウン・回復力ダウンのどれかになっている敵には、攻撃が1.2倍になる。', effects: [{ type: 'prey', percent: 20 }] },
      trait: { name: '黒雲の身', text: '根性：1戦に1回、倒れるダメージを受けても HP1 で耐える（HP が2以上のとき）。', effects: [{ type: 'guts' }] },
      moves: [
        { name: '黒雲の爪', atk: 24, heal: 0 },
        { name: '夜鳴きの子守唄', atk: 0, heal: 18 },
        { name: '鵺の啼き声', atk: 16, heal: 0, fx: { type: 'weaken', stat: 'atk', percent: 30, turns: 2 } },
        { name: '猿面の嘲笑', atk: 8, heal: 12 },
        { name: '虎脚の踏み砕き', atk: 25, heal: 0 },
        { name: '丑三つの羽休め', atk: 0, heal: 16 },
        { name: '蛇尾の毒牙', atk: 30, heal: 0, fx: { type: 'poison', value: 3, turns: 3 } },
        { name: '黒雲の癒し', atk: 0, heal: 26 },
        { name: '平安の怪異', atk: 20, heal: 14 }
      ],
      skill: {
        name: '凶兆の鳴き声', cd: 5,
        text: '敵前衛全員に、それぞれ攻撃力×8のダメージ（属性倍率なし・結界は有効）。さらに敵前衛全員の攻撃力と回復力を25%下げる（その敵の陣営のターン2回ぶん）。',
        effects: [{ type: 'damage', amount: 8, ignoreDefense: false }, { type: 'curse', percent: 25, turns: 2 }]
      }
    },
    {
      id: 'zashikiwarashi', name: '奥座敷のわらし', glyph: '座', maxHp: 95, element: 'holy', series: 3,
      subTypes: ['妖怪', '福の神'],
      leaderSkill: { name: '福の住む家', text: '味方全員の最大HPと初期HPを6%上げる（端数切り捨て）。', effects: [{ type: 'maxHp', scope: 'all', percent: 6 }] },
      moves: [
        { name: '手毬つき', atk: 9, heal: 0 },
        { name: '福のおすそわけ', atk: 0, heal: 9 },
        { name: 'おはじき弾き', atk: 10, heal: 0 },
        { name: 'かくれんぼ', atk: 3, heal: 5 },
        { name: '足音のいたずら', atk: 11, heal: 0 },
        { name: '囲炉裏のぬくもり', atk: 0, heal: 8 },
        { name: '座敷のどんちゃん', atk: 17, heal: 0 },
        { name: '福招きの笑顔', atk: 0, heal: 15 },
        { name: 'わらべ歌', atk: 7, heal: 8 }
      ],
      skill: {
        name: '座敷の守り', cd: 3,
        text: '味方前衛全員に結界を付ける（各自、次に受ける防御可能なダメージ1回を半減）。',
        effects: [{ type: 'barrier' }]
      }
    },
    // ---- 自動追加 2026-11-30（第3弾「月下の百鬼夜行」・★は無作為 1 2 3 1 3 1）----
    {
      id: 'tsurubeotoshi', name: '大樹の釣瓶落とし', glyph: '釣', maxHp: 94, element: 'dark', series: 3,
      subTypes: ['妖怪'],
      leaderSkill: { name: '夜梢の見張り', text: '呪闇属性の味方の通常技の攻撃の数字+2（攻撃0の技は除く）。', effects: [{ type: 'atkBonus', scope: 'element', element: 'dark', value: 2 }] },
      moves: [
        { name: '頭上からどすん', atk: 11, heal: 0 },
        { name: '枝の上の昼寝', atk: 0, heal: 8 },
        { name: '釣瓶の振り子', atk: 12, heal: 0 },
        { name: 'ころころ笑い', atk: 2, heal: 5 },
        { name: '生首の噛みつき', atk: 12, heal: 0 },
        { name: '夜露すすり', atk: 0, heal: 7 },
        { name: '大釣瓶の落下', atk: 18, heal: 0 },
        { name: '夜梢の安らぎ', atk: 0, heal: 14 },
        { name: '秋夜の落とし物', atk: 8, heal: 7 }
      ],
      skill: {
        name: 'どすん落とし', cd: 3,
        text: '敵前衛全員に、それぞれ攻撃力×9のダメージ（属性倍率なし・結界は有効）。',
        effects: [{ type: 'damage', amount: 9, ignoreDefense: false }]
      }
    },
    {
      id: 'nureonna', name: '磯辺の濡れ女', glyph: '濡', maxHp: 112, element: 'water', series: 3,
      subTypes: ['妖怪', '海の怪'],
      leaderSkill: { name: '潮の子守唄', text: '味方の固有スキルの回復の数字+3（対象1体ごと）。', effects: [{ type: 'skillHealBonus', value: 3 }] },
      moves: [
        { name: '濡れ髪の絡め', atk: 14, heal: 0 },
        { name: '潮だまりの湯浴み', atk: 0, heal: 11 },
        { name: '蛇身の締めつけ', atk: 13, heal: 0 },
        { name: '磯の香り', atk: 3, heal: 6 },
        { name: '大波の尾打ち', atk: 15, heal: 0 },
        { name: '岩場のまどろみ', atk: 0, heal: 9 },
        { name: '荒磯の大蛇巻き', atk: 22, heal: 0 },
        { name: '引き潮の癒やし', atk: 0, heal: 17 },
        { name: '赤子抱きの罠', atk: 11, heal: 8 }
      ],
      skill: {
        name: '磯女の潮招き', cd: 3,
        text: '味方前衛全員を、それぞれ回復力×11回復する。',
        effects: [{ type: 'heal', amount: 11 }]
      }
    },
    {
      id: 'wanyudo', name: '炎輪の輪入道', glyph: '輪', maxHp: 140, element: 'fire', series: 3,
      subTypes: ['妖怪', '車'],
      leaderSkill: { name: '捨て身の炎輪', text: '反撃：味方の誰でも、自分がピンチ（HP3割以下）のとき通常技の攻撃2倍。', effects: [{ type: 'counter', mult: 2, under: 30 }] },
      trait: { name: '辻の一番火', text: '先手：戦闘で自分の陣営の最初のターンだけ、通常技の攻撃1.5倍。', effects: [{ type: 'firstStrike', mult: 1.5 }] },
      moves: [
        { name: '炎輪の轢き', atk: 22, heal: 0 },
        { name: '牛車の休息', atk: 0, heal: 11 },
        { name: '火輪の三連転', atk: 16, heal: 0, fx: { type: 'multi', hits: 3 } },
        { name: '睨みの火花', atk: 6, heal: 5 },
        { name: '大入道の頭突き', atk: 24, heal: 0 },
        { name: '辻の焚き火', atk: 0, heal: 10 },
        { name: '業炎の大輪', atk: 34, heal: 0 },
        { name: '炎輪の温み', atk: 0, heal: 20 },
        { name: '見るなの火', atk: 19, heal: 9 }
      ],
      skill: {
        name: '片輪車の焦熱', cd: 4,
        text: 'このターンの通常技の攻撃を1.5倍にする（回復は変わらない）。',
        effects: [{ type: 'atkMultiplier', value: 1.5 }]
      }
    },
    {
      id: 'amefurikozo', name: '軒先の雨降り小僧', glyph: '滴', maxHp: 93, element: 'water', series: 3,
      subTypes: ['妖怪'],
      leaderSkill: { name: '恵みの雨音', text: '味方全員の最大HPと初期HPを4%上げる（端数切り捨て）。', effects: [{ type: 'maxHp', scope: 'all', percent: 4 }] },
      moves: [
        { name: '傘の小突き', atk: 10, heal: 0 },
        { name: '雨水のひと口', atk: 0, heal: 9 },
        { name: '水たまり跳ね', atk: 11, heal: 0 },
        { name: '小雨のしずく', atk: 2, heal: 6 },
        { name: '唐笠の雨打ち', atk: 12, heal: 0 },
        { name: '軒下の雨やみ待ち', atk: 0, heal: 8 },
        { name: '夕立の大雨', atk: 17, heal: 0 },
        { name: '恵みの慈雨', atk: 0, heal: 14 },
        { name: '雨乞いの舞', atk: 8, heal: 8 }
      ],
      skill: {
        name: '通り雨', cd: 3,
        text: '味方前衛全員を、それぞれ回復力×9回復する。',
        effects: [{ type: 'heal', amount: 9 }]
      }
    },
    {
      id: 'rokurokubi', name: '行灯のろくろ首', glyph: '首', maxHp: 140, element: 'dark', series: 3,
      subTypes: ['妖怪'],
      leaderSkill: { name: '夜更けの怪談', text: '味方の固有スキルのダメージの数字+4（対象1体ごと）。', effects: [{ type: 'skillDamageBonus', value: 4 }] },
      trait: { name: '油舐めの舌', text: '毒に強い：毒にならない。', effects: [{ type: 'poisonResist' }] },
      moves: [
        { name: '伸び首の噛みつき', atk: 22, heal: 0 },
        { name: '行灯の油舐め', atk: 0, heal: 12 },
        { name: '首絡めの締め', atk: 17, heal: 0, fx: { type: 'weaken', stat: 'atk', percent: 25, turns: 2 } },
        { name: '夜なべの子守唄', atk: 5, heal: 6 },
        { name: '長首の鞭打ち', atk: 24, heal: 0 },
        { name: '屏風裏の転寝', atk: 0, heal: 11 },
        { name: '百尺の大首振り', atk: 33, heal: 0 },
        { name: '灯明の癒やし', atk: 0, heal: 21 },
        { name: '抜け首の夜遊び', atk: 18, heal: 11 }
      ],
      skill: {
        name: '抜け首の夜回り', cd: 4,
        text: '敵前衛全員に、それぞれ攻撃力×12のダメージ（属性倍率なし・結界は有効）。',
        effects: [{ type: 'damage', amount: 12, ignoreDefense: false }]
      }
    },
    {
      id: 'chochinobake', name: '古寺の提灯お化け', glyph: '燈', maxHp: 94, element: 'fire', series: 3,
      subTypes: ['妖怪', '道具'],
      leaderSkill: { name: '古寺の肝試し', text: '味方の固有スキルのダメージの数字+2（対象1体ごと）。', effects: [{ type: 'skillDamageBonus', value: 2 }] },
      moves: [
        { name: '提灯の舌出し', atk: 10, heal: 0 },
        { name: '蝋燭の灯り', atk: 0, heal: 8 },
        { name: 'ぶら下がり体当たり', atk: 11, heal: 0 },
        { name: 'ろうそく垂らし', atk: 2, heal: 5 },
        { name: '破れ目の火吹き', atk: 13, heal: 0 },
        { name: '軒先の揺らぎ', atk: 0, heal: 7 },
        { name: '百灯の大火', atk: 18, heal: 0 },
        { name: '灯籠流しの光', atk: 0, heal: 13 },
        { name: '盆提灯の明かり', atk: 8, heal: 7 }
      ],
      skill: {
        name: '一つ目の火吹き', cd: 3,
        text: '敵前衛全員に、それぞれ攻撃力×9のダメージ（属性倍率なし・結界は有効）。',
        effects: [{ type: 'damage', amount: 9, ignoreDefense: false }]
      }
    },
    // ---- 自動追加 2026-12-01（第3弾「月下の百鬼夜行」・★は無作為 1 3 1 3 1 2）----
    {
      id: 'manekineko', name: '境内の招き猫', glyph: '招', maxHp: 95, element: 'holy', series: 3,
      subTypes: ['妖怪', '縁起物'],
      leaderSkill: { name: '千客万来', text: '聖光属性の味方の通常技の攻撃の数字+2（攻撃0の技は除く）。', effects: [{ type: 'atkBonus', scope: 'element', element: 'holy', value: 2 }] },
      moves: [
        { name: '招き手の猫パンチ', atk: 10, heal: 0 },
        { name: '日向の毛づくろい', atk: 0, heal: 8 },
        { name: '小判の投げ銭', atk: 11, heal: 0 },
        { name: '福招きの鈴', atk: 2, heal: 6 },
        { name: '爪研ぎの一閃', atk: 12, heal: 0 },
        { name: '縁側の丸まり', atk: 0, heal: 7 },
        { name: '千両箱の一撃', atk: 17, heal: 0 },
        { name: '福運の祈り', atk: 0, heal: 14 },
        { name: '商売繁盛の舞', atk: 8, heal: 7 }
      ],
      skill: {
        name: 'おいでおいで', cd: 3,
        text: '味方前衛全員を、それぞれ回復力×9回復する。',
        effects: [{ type: 'heal', amount: 9 }]
      }
    },
    {
      id: 'daitengu', name: '鞍馬の大天狗', glyph: '天', maxHp: 142, element: 'nature', series: 3,
      subTypes: ['妖怪', '山の怪'],
      leaderSkill: { name: '山伏の修行', text: '自然属性の味方の通常技の攻撃の数字+3（攻撃0の技は除く）。', effects: [{ type: 'atkBonus', scope: 'element', element: 'nature', value: 3 }] },
      trait: { name: '神通力の追い風', text: '追撃：相手の前衛がピンチ（HP3割以下）なら、通常技がもう1回当たる（2回目は1回目の半分）。', effects: [{ type: 'pursuit', percent: 50, under: 30 }] },
      moves: [
        { name: '羽団扇の突風', atk: 22, heal: 0 },
        { name: '杉木立の瞑想', atk: 0, heal: 12 },
        { name: '天狗礫', atk: 20, heal: 0, fx: { type: 'multi', hits: 3 } },
        { name: '高下駄の踏み鳴らし', atk: 5, heal: 6 },
        { name: '錫杖の打ち据え', atk: 24, heal: 0 },
        { name: '霊峰の清水', atk: 0, heal: 11 },
        { name: '大団扇の旋風', atk: 34, heal: 0 },
        { name: '山神の加護', atk: 0, heal: 21 },
        { name: '天狗倒しの轟き', atk: 19, heal: 10 }
      ],
      skill: {
        name: '鞍馬颪', cd: 4,
        text: '敵前衛全員に、それぞれ攻撃力×12のダメージ（属性倍率なし・結界は有効）。',
        effects: [{ type: 'damage', amount: 12, ignoreDefense: false }]
      }
    },
    {
      id: 'bakedanuki', name: '竹林の化け狸', glyph: '狸', maxHp: 94, element: 'nature', series: 3,
      subTypes: ['妖怪', '獣'],
      leaderSkill: { name: '腹鼓の宴', text: '味方全員の通常技の回復の数字+2（回復0の技は除く）。', effects: [{ type: 'healBonus', value: 2 }] },
      moves: [
        { name: '腹鼓のぽんぽこ', atk: 10, heal: 0 },
        { name: '笹の葉の昼寝', atk: 0, heal: 8 },
        { name: '木の葉変化の体当たり', atk: 11, heal: 0 },
        { name: 'とぼけ顔', atk: 2, heal: 5 },
        { name: '徳利の振り回し', atk: 12, heal: 0 },
        { name: '竹の子かじり', atk: 0, heal: 7 },
        { name: '大入道化け', atk: 18, heal: 0 },
        { name: '月見の腹鼓', atk: 0, heal: 13 },
        { name: '茶釜の湯けむり', atk: 8, heal: 7 }
      ],
      skill: {
        name: '木の葉隠れ', cd: 4,
        text: '味方前衛全員に結界を付ける（各自、次に受ける防御可能なダメージ1回を半減）。',
        effects: [{ type: 'barrier' }]
      }
    },
    {
      id: 'hakutaku', name: '白峰の白澤', glyph: '澤', maxHp: 140, element: 'holy', series: 3,
      subTypes: ['霊獣'],
      leaderSkill: { name: '万妖の知恵', text: '味方の固有スキルの回復の数字+4（対象1体ごと）。', effects: [{ type: 'skillHealBonus', value: 4 }] },
      trait: { name: '九つの眼', text: '根性：1戦に1回、倒れるダメージを受けても HP1 で耐える（HP が2以上のとき）。', effects: [{ type: 'guts' }] },
      moves: [
        { name: '霊角の突き', atk: 21, heal: 0 },
        { name: '白雲の休らい', atk: 0, heal: 13 },
        { name: '九眼の睨み', atk: 16, heal: 0, fx: { type: 'weaken', stat: 'heal', percent: 25, turns: 2 } },
        { name: '吉兆の囁き', atk: 5, heal: 7 },
        { name: '聖蹄の踏みつけ', atk: 23, heal: 0 },
        { name: '霊峰の霞', atk: 0, heal: 11 },
        { name: '白澤の大咆哮', atk: 32, heal: 0 },
        { name: '辟邪の祈り', atk: 0, heal: 22 },
        { name: '万象の教え', atk: 17, heal: 11 }
      ],
      skill: {
        name: '白澤図の守り', cd: 4,
        text: '味方前衛全員を、それぞれ回復力×12回復する。',
        effects: [{ type: 'heal', amount: 12 }]
      }
    },
    {
      id: 'okuriinu', name: '夜道の送り犬', glyph: '送', maxHp: 93, element: 'dark', series: 3,
      subTypes: ['妖怪', '獣'],
      leaderSkill: { name: '夜道の見送り', text: '味方全員の最大HPと初期HPを4%上げる（端数切り捨て）。', effects: [{ type: 'maxHp', scope: 'all', percent: 4 }] },
      moves: [
        { name: '後ろからの噛みつき', atk: 11, heal: 0 },
        { name: '道端のひと休み', atk: 0, heal: 8 },
        { name: '遠吠え', atk: 11, heal: 0 },
        { name: '草鞋の匂い嗅ぎ', atk: 2, heal: 5 },
        { name: '飛びかかり', atk: 13, heal: 0 },
        { name: '峠の水飲み', atk: 0, heal: 7 },
        { name: '群れの襲いかかり', atk: 18, heal: 0 },
        { name: '月下の伏せ', atk: 0, heal: 13 },
        { name: '見送りの遠吠え', atk: 8, heal: 7 }
      ],
      skill: {
        name: '転べば喰らう', cd: 3,
        text: '敵前衛全員に、それぞれ攻撃力×9のダメージ（属性倍率なし・結界は有効）。',
        effects: [{ type: 'damage', amount: 9, ignoreDefense: false }]
      }
    },
    {
      id: 'hyottoko', name: '囲炉裏のひょっとこ', glyph: '竈', maxHp: 110, element: 'fire', series: 3,
      subTypes: ['妖怪', '火の神'],
      leaderSkill: { name: '火吹き竹の拍子', text: '猛火属性の味方の通常技の攻撃の数字+2（攻撃0の技は除く）。', effects: [{ type: 'atkBonus', scope: 'element', element: 'fire', value: 2 }] },
      moves: [
        { name: '火吹き竹のひと吹き', atk: 15, heal: 0 },
        { name: '囲炉裏端の団欒', atk: 0, heal: 10 },
        { name: 'おどけ踊りの蹴り', atk: 14, heal: 0 },
        { name: '尖り口の口笛', atk: 3, heal: 6 },
        { name: '火箸の突き', atk: 16, heal: 0 },
        { name: '炭火のぬくもり', atk: 0, heal: 9 },
        { name: '竈神の大火', atk: 23, heal: 0 },
        { name: '炉辺の湯気', atk: 0, heal: 17 },
        { name: '里神楽の火舞', atk: 11, heal: 8 }
      ],
      skill: {
        name: '火の粉ばらまき', cd: 3,
        text: '敵前衛全員に、それぞれ攻撃力×11のダメージ（属性倍率なし・結界は有効）。',
        effects: [{ type: 'damage', amount: 11, ignoreDefense: false }]
      }
    },
    // ---- 自動追加 2026-12-02（第3弾「月下の百鬼夜行」・★は無作為 2 2 3 4 2 3）----
    {
      id: 'funayurei', name: '沖の船幽霊', glyph: '杓', maxHp: 108, element: 'water', series: 3,
      subTypes: ['妖怪', '怨霊'],
      leaderSkill: { name: '弔いの灯籠', text: '味方全員の通常技の回復の数字+2（回復0の技は除く）。', effects: [{ type: 'healBonus', value: 2 }] },
      moves: [
        { name: '底抜け柄杓の水浴びせ', atk: 14, heal: 0 },
        { name: '難破船の眠り', atk: 0, heal: 11 },
        { name: '青白い手招き', atk: 13, heal: 0 },
        { name: '舟唄の響き', atk: 3, heal: 7 },
        { name: '櫂のひと振り', atk: 15, heal: 0 },
        { name: '凪の海の漂い', atk: 0, heal: 10 },
        { name: '幽霊船の体当たり', atk: 22, heal: 0 },
        { name: '盂蘭盆の送り火', atk: 0, heal: 17 },
        { name: '沖の漁火', atk: 10, heal: 9 }
      ],
      skill: {
        name: '精霊流し', cd: 3,
        text: '味方前衛全員を、それぞれ回復力×10回復する。',
        effects: [{ type: 'heal', amount: 10 }]
      }
    },
    {
      id: 'hitotsume', name: '破れ寺の一つ目小僧', glyph: '眼', maxHp: 104, element: 'dark', series: 3,
      subTypes: ['妖怪'],
      leaderSkill: { name: '大目玉の睨み', text: '味方の固有スキルのダメージの数字+2（対象1体ごと）。', effects: [{ type: 'skillDamageBonus', value: 2 }] },
      moves: [
        { name: '豆腐盆の殴りつけ', atk: 15, heal: 0 },
        { name: '本堂の居眠り', atk: 0, heal: 10 },
        { name: 'あかんべえ', atk: 14, heal: 0 },
        { name: '舌出しの驚かし', atk: 4, heal: 5 },
        { name: '大目玉の体当たり', atk: 16, heal: 0 },
        { name: '縁の下の雨宿り', atk: 0, heal: 9 },
        { name: '鐘撞き棒の一撃', atk: 23, heal: 0 },
        { name: '線香の煙休み', atk: 0, heal: 16 },
        { name: '百目の見下ろし', atk: 12, heal: 8 }
      ],
      skill: {
        name: 'ぎょろり', cd: 3,
        text: '敵前衛全員に、それぞれ攻撃力×10のダメージ（属性倍率なし・結界は有効）。',
        effects: [{ type: 'damage', amount: 10, ignoreDefense: false }]
      }
    },
    {
      id: 'hououzui', name: '瑞雲の鳳凰', glyph: '鳳', maxHp: 138, element: 'holy', series: 3,
      subTypes: ['霊獣', '鳥'],
      leaderSkill: { name: '五色の羽衣', text: '戦闘開始時、味方前衛全員に結界を付ける（各自、次に受ける防御可能なダメージ1回を半減）。', effects: [{ type: 'startBarrier' }] },
      trait: { name: '朝焼けの羽ばたき', text: '先手：自分の陣営の最初のターンだけ、通常技の攻撃1.5倍。', effects: [{ type: 'firstStrike', mult: 1.5 }] },
      moves: [
        { name: '瑞鳥の嘴', atk: 22, heal: 0 },
        { name: '桐の梢の休み', atk: 0, heal: 13 },
        { name: '五色の羽吹雪', atk: 19, heal: 0, fx: { type: 'multi', hits: 3 } },
        { name: '慶雲の囀り', atk: 6, heal: 7 },
        { name: '金色の翼打ち', atk: 24, heal: 0 },
        { name: '竹の実の恵み', atk: 0, heal: 12 },
        { name: '鳳凰天翔', atk: 33, heal: 0 },
        { name: '甘露の雨', atk: 0, heal: 22 },
        { name: '太平の舞', atk: 18, heal: 11 }
      ],
      skill: {
        name: '鳳鳴の光', cd: 4,
        text: '敵前衛全員に、それぞれ攻撃力×12のダメージ（属性倍率なし・結界は有効）。',
        effects: [{ type: 'damage', amount: 12, ignoreDefense: false }]
      }
    },
    {
      id: 'umibozu', name: '黒潮の海坊主', glyph: '坊', maxHp: 173, element: 'water', series: 3,
      subTypes: ['妖怪', '海の怪'],
      leaderSkill: { name: '引き潮の呪い', text: '敵の通常技の回復が20%減る（敵全員。回復0の技は関係なし）。', effects: [{ type: 'ebb', percent: 20 }] },
      trait: { name: '底なしの追い込み', text: '追撃：相手の前衛がピンチ（HP3割以下）なら、通常技がもう1回当たる（2回目は1回目の半分）。', effects: [{ type: 'pursuit', percent: 50, under: 30 }] },
      moves: [
        { name: '大波の張り手', atk: 26, heal: 0 },
        { name: '凪の眠り', atk: 0, heal: 18 },
        { name: '渦巻く大腕', atk: 18, heal: 0, fx: { type: 'multi', hits: 3 } },
        { name: '潮だまりの癒し', atk: 8, heal: 14 },
        { name: '黒潮の押し潰し', atk: 28, heal: 0 },
        { name: '海霧の吐息', atk: 14, heal: 16, fx: { type: 'weaken', stat: 'heal', percent: 25, turns: 2 } },
        { name: '千石船の丸呑み', atk: 40, heal: 0 },
        { name: '深海の揺りかご', atk: 0, heal: 32 },
        { name: '黒潮の大渦', atk: 24, heal: 18 }
      ],
      skill: {
        name: '船呑み', cd: 4,
        text: '敵前衛のうち HP がいちばん少ない1体に、攻撃力×24のダメージ（防御・結界を無視）。',
        effects: [{ type: 'engulf', amount: 24 }]
      }
    },
    {
      id: 'ogama', name: '古池の大蝦蟇', glyph: '蟇', maxHp: 116, element: 'nature', series: 3,
      subTypes: ['妖怪', '獣'],
      leaderSkill: { name: '古池の主', text: '味方全員の最大HPと初期HPを5%上げる（端数切り捨て）。', effects: [{ type: 'maxHp', scope: 'all', percent: 5 }] },
      moves: [
        { name: '長い舌のひと巻き', atk: 13, heal: 0 },
        { name: '睡蓮の葉陰', atk: 0, heal: 11 },
        { name: '大口の飛びかかり', atk: 12, heal: 0 },
        { name: '喉袋の鳴き声', atk: 3, heal: 6 },
        { name: '大蝦蟇の踏みつけ', atk: 14, heal: 0 },
        { name: '苔むす岩の休み', atk: 0, heal: 10 },
        { name: '蝦蟇の大跳躍', atk: 21, heal: 0 },
        { name: '蝦蟇の油', atk: 0, heal: 18 },
        { name: '古池の水柱', atk: 10, heal: 9 }
      ],
      skill: {
        name: 'がまの油売り', cd: 3,
        text: '味方前衛全員を、それぞれ回復力×11回復する。',
        effects: [{ type: 'heal', amount: 11 }]
      }
    },
    {
      id: 'hannya', name: '怨嗟の般若', glyph: '般', maxHp: 136, element: 'dark', series: 3,
      subTypes: ['鬼', '怨霊'],
      leaderSkill: { name: '嫉妬の炎', text: '反撃：味方の誰でも、自分がピンチ（HP3割以下）のとき通常技の攻撃2倍。', effects: [{ type: 'counter', mult: 2, under: 30 }] },
      trait: { name: '執念の角', text: '根性：1戦に1回、倒れるダメージを受けても HP1 で耐える（HP が2以上のとき）。', effects: [{ type: 'guts' }] },
      moves: [
        { name: '怨念の爪', atk: 23, heal: 0 },
        { name: '面の裏の涙', atk: 0, heal: 12 },
        { name: '恨みの呪詛', atk: 17, heal: 0, fx: { type: 'weaken', stat: 'atk', percent: 25, turns: 2 } },
        { name: '鬼女の嘆き', atk: 5, heal: 7 },
        { name: '双角の突き上げ', atk: 25, heal: 0 },
        { name: '能舞台の静寂', atk: 0, heal: 11 },
        { name: '般若の大口', atk: 34, heal: 0 },
        { name: '鬼灯の供養', atk: 0, heal: 21 },
        { name: '道成寺の鐘落とし', atk: 19, heal: 10 }
      ],
      skill: {
        name: '鬼女の怨火', cd: 4,
        text: '敵前衛全員に、それぞれ攻撃力×12のダメージ（属性倍率なし・結界は有効）。',
        effects: [{ type: 'damage', amount: 12, ignoreDefense: false }]
      }
    },
    // ---- 自動追加 2026-12-03（第3弾「月下の百鬼夜行」・★は無作為 2 4 1 2 1 2）----
    {
      id: 'gyokuto', name: '月影の玉兎', glyph: '兎', maxHp: 108, element: 'holy', series: 3,
      subTypes: ['霊獣', '月'],
      leaderSkill: { name: '月宮の加護', text: '味方の固有スキルの回復の数字+2（対象1体ごと）。', effects: [{ type: 'skillHealBonus', value: 2 }] },
      moves: [
        { name: '杵つきの一撃', atk: 14, heal: 0 },
        { name: '月見団子の休み', atk: 0, heal: 11 },
        { name: '月夜の跳ね蹴り', atk: 13, heal: 0 },
        { name: '月光の子守唄', atk: 3, heal: 7 },
        { name: '臼転がし', atk: 15, heal: 0 },
        { name: '薄野の昼寝', atk: 0, heal: 9 },
        { name: '満月の大跳躍', atk: 22, heal: 0 },
        { name: '不老の霊薬', atk: 0, heal: 17 },
        { name: '月の餅つき', atk: 10, heal: 9 }
      ],
      skill: {
        name: '望月の雫', cd: 3,
        text: '味方前衛全員を、それぞれ回復力×10回復する。',
        effects: [{ type: 'heal', amount: 10 }]
      }
    },
    {
      id: 'shutendoji', name: '大江山の酒呑童子', glyph: '酒', maxHp: 180, element: 'fire', series: 3,
      subTypes: ['鬼', '妖怪の王'],
      leaderSkill: { name: '百鬼の酒宴', text: '味方が固有スキルを使ったターンは、通常技の攻撃の数字+4（味方全員・攻撃0の技は除く）。', effects: [{ type: 'carouse', value: 4 }] },
      trait: { name: '鬼の不死身', text: '根性：1戦に1回、倒れるダメージを受けても HP1 で耐える（HP が2以上のとき）。', effects: [{ type: 'guts' }] },
      moves: [
        { name: '鬼の金棒', atk: 19, heal: 0 },
        { name: '酔いどれの高鼾', atk: 0, heal: 14 },
        { name: '大盃の酒浴び', atk: 16, heal: 0, fx: { type: 'multi', hits: 3 } },
        { name: '酒宴の歌声', atk: 6, heal: 9 },
        { name: '大江山の大暴れ', atk: 22, heal: 0 },
        { name: '神便鬼毒の一口', atk: 9, heal: 7, fx: { type: 'drain', percent: 30 } },
        { name: '鬼王の大金棒', atk: 30, heal: 0 },
        { name: '不老の酒泉', atk: 0, heal: 24 },
        { name: '鬼ヶ城の宴', atk: 16, heal: 12 }
      ],
      skill: {
        name: '鬼の大盃', cd: 4,
        text: '敵前衛全員に、それぞれ攻撃力×8のダメージ（属性倍率なし・結界は有効）。自分の HP が減っているほど強く、減った HP 1割ごとに数字+1（最大+10）。',
        effects: [{ type: 'rampage', amount: 8, per: 1 }]
      }
    },
    {
      id: 'sunekosuri', name: '畦道のすねこすり', glyph: '脛', maxHp: 92, element: 'nature', series: 3,
      subTypes: ['妖怪', '獣'],
      leaderSkill: { name: '野辺の温もり', text: '味方全員の最大HPと初期HPを4%上げる（端数切り捨て）。', effects: [{ type: 'maxHp', scope: 'all', percent: 4 }] },
      moves: [
        { name: '足元のすり寄り', atk: 10, heal: 0 },
        { name: '雨夜の丸まり', atk: 0, heal: 8 },
        { name: '脛こすりの転ばせ', atk: 11, heal: 0 },
        { name: 'ふわふわ尻尾', atk: 2, heal: 6 },
        { name: 'ごろんと体当たり', atk: 12, heal: 0 },
        { name: '草むらの隠れ寝', atk: 0, heal: 7 },
        { name: '雨夜の大転がし', atk: 17, heal: 0 },
        { name: '野の花の香り', atk: 0, heal: 14 },
        { name: '夜道のじゃれつき', atk: 8, heal: 7 }
      ],
      skill: {
        name: 'すりすり', cd: 3,
        text: '敵前衛全員に、それぞれ攻撃力×8のダメージ（属性倍率なし・結界は有効）。',
        effects: [{ type: 'damage', amount: 8, ignoreDefense: false }]
      }
    },
    {
      id: 'ippondatara', name: '鍛冶場の一本だたら', glyph: '鞴', maxHp: 106, element: 'fire', series: 3,
      subTypes: ['妖怪', '山の怪'],
      leaderSkill: { name: '火床の守り', text: '猛火属性の味方の通常技の攻撃の数字+2（攻撃0の技は除く）。', effects: [{ type: 'atkBonus', scope: 'element', element: 'fire', value: 2 }] },
      moves: [
        { name: '炉の火の粉', atk: 15, heal: 0 },
        { name: '鍛冶場の一服', atk: 0, heal: 9 },
        { name: '大槌の一打', atk: 14, heal: 0 },
        { name: '鞴の熱風', atk: 4, heal: 5 },
        { name: '焼き入れの刃', atk: 16, heal: 0 },
        { name: '炭火の温もり', atk: 0, heal: 10 },
        { name: 'たたら吹きの業火', atk: 23, heal: 0 },
        { name: '湯治の湯けむり', atk: 0, heal: 16 },
        { name: '一本足の跳ね打ち', atk: 12, heal: 8 }
      ],
      skill: {
        name: '玉鋼の鍛錬', cd: 3,
        text: '敵前衛全員に、それぞれ攻撃力×10のダメージ（属性倍率なし・結界は有効）。',
        effects: [{ type: 'damage', amount: 10, ignoreDefense: false }]
      }
    },
    {
      id: 'sarakazoe', name: '古井戸の皿数え', glyph: '皿', maxHp: 93, element: 'water', series: 3,
      subTypes: ['妖怪', '怨霊'],
      leaderSkill: { name: '井戸の清水', text: '味方全員の通常技の回復の数字+1（回復0の技は除く）。', effects: [{ type: 'healBonus', value: 1 }] },
      moves: [
        { name: '割れ皿の投げつけ', atk: 10, heal: 0 },
        { name: '井戸底の眠り', atk: 0, heal: 8 },
        { name: '一枚足りない嘆き', atk: 11, heal: 0 },
        { name: '井戸水の雫', atk: 2, heal: 7 },
        { name: '釣瓶の振り回し', atk: 12, heal: 0 },
        { name: '夜霧のすすり泣き', atk: 0, heal: 7 },
        { name: '九枚目の悲鳴', atk: 17, heal: 0 },
        { name: '清水の湧き出し', atk: 0, heal: 14 },
        { name: '皿屋敷の怨み', atk: 8, heal: 7 }
      ],
      skill: {
        name: 'いちまい、にまい', cd: 3,
        text: '味方前衛全員を、それぞれ回復力×9回復する。',
        effects: [{ type: 'heal', amount: 9 }]
      }
    },
    {
      id: 'nozuchi', name: '藪陰の野槌', glyph: '槌', maxHp: 114, element: 'nature', series: 3,
      subTypes: ['妖怪', '蛇'],
      leaderSkill: { name: '藪の主', text: '自然属性の味方の通常技の攻撃の数字+2（攻撃0の技は除く）。', effects: [{ type: 'atkBonus', scope: 'element', element: 'nature', value: 2 }] },
      moves: [
        { name: '丸呑みの大口', atk: 13, heal: 0 },
        { name: '藪の昼寝', atk: 0, heal: 11 },
        { name: '坂の転がり落とし', atk: 12, heal: 0 },
        { name: '野原の息吹', atk: 3, heal: 6 },
        { name: '槌頭の頭突き', atk: 14, heal: 0 },
        { name: '草いきれの休み', atk: 0, heal: 10 },
        { name: '山道の大転がり', atk: 21, heal: 0 },
        { name: '山野の滋養', atk: 0, heal: 18 },
        { name: '藪蛇の噛みつき', atk: 10, heal: 9 }
      ],
      skill: {
        name: '藪の守り', cd: 3,
        text: '味方前衛全員に結界を付ける（各自、次に受ける防御可能なダメージ1回を半減）。',
        effects: [{ type: 'barrier' }]
      }
    },
    // ---- 自動追加 2026-12-04（第3弾「月下の百鬼夜行」・★は無作為 1 4 3 3 3 3 → 残り4体なので先頭4つ 1 4 3 3）----
    {
      id: 'mokumokuren', name: '破れ障子の目目連', glyph: '障', maxHp: 93, element: 'dark', series: 3,
      subTypes: ['妖怪', '付喪神'],
      leaderSkill: { name: '千の目の見張り', text: '味方の固有スキルの直接ダメージの数字+1（対象1体ごと）。', effects: [{ type: 'skillDamageBonus', value: 1 }] },
      moves: [
        { name: '障子の目つぶし', atk: 11, heal: 0 },
        { name: '破れ目の居眠り', atk: 0, heal: 8 },
        { name: 'じろりと睨み', atk: 10, heal: 0 },
        { name: '紙貼りの繕い', atk: 3, heal: 6 },
        { name: '桟の格子打ち', atk: 12, heal: 0 },
        { name: '空き家の静けさ', atk: 0, heal: 7 },
        { name: '千の目の凝視', atk: 17, heal: 0 },
        { name: '月明かりの障子', atk: 0, heal: 14 },
        { name: '目くばせの戯れ', atk: 8, heal: 7 }
      ],
      skill: {
        name: 'のぞき見', cd: 3,
        text: 'このターンの通常技の攻撃の数字+3（敵前衛全員・攻撃0の技は除く）。',
        effects: [{ type: 'atkBonus', value: 3 }]
      }
    },
    {
      id: 'kirin', name: '瑞光の麒麟', glyph: '麒', maxHp: 177, element: 'holy', series: 3,
      subTypes: ['霊獣', '瑞獣'],
      leaderSkill: { name: '麒麟の瑞光', text: '自分のターンの始めごとに、敵前衛全員に、それぞれリーダーの攻撃力×3のダメージ（属性倍率・結界は関係なし・これでは倒れない＝HP1で止まる・リーダーが戦闘不能なら起きない）。', effects: [{ type: 'smite', value: 3 }] },
      trait: { name: '仁獣の追い風', text: '追撃：相手の前衛がピンチ（HP3割以下）なら、通常技がもう1回当たる（2回目は1回目の半分）。', effects: [{ type: 'pursuit', percent: 50, under: 30 }] },
      moves: [
        { name: '一角の突き', atk: 20, heal: 0 },
        { name: '瑞雲の休息', atk: 0, heal: 16 },
        { name: '雷蹄の三連', atk: 18, heal: 0, fx: { type: 'multi', hits: 3 } },
        { name: '慈しみの鳴き声', atk: 8, heal: 10 },
        { name: '天翔ける蹄', atk: 24, heal: 0 },
        { name: '五彩の祝福', atk: 12, heal: 12, fx: { type: 'guard' } },
        { name: '聖獣の大雷光', atk: 32, heal: 0 },
        { name: '仁徳の慈雨', atk: 0, heal: 25 },
        { name: '太平の吉兆', atk: 17, heal: 13 }
      ],
      skill: {
        name: '瑞兆の雷光', cd: 4,
        text: '敵前衛全員に、それぞれ攻撃力×（4＋出目×2）のダメージ（属性倍率なし・結界は有効）。出目が大きいほど強い（出目1で×6、出目6で×16）。',
        effects: [{ type: 'auspice', amount: 4, per: 2 }]
      }
    },
    {
      id: 'omukade', name: '三上山の大百足', glyph: '蜈', maxHp: 136, element: 'fire', series: 3,
      subTypes: ['妖怪', '蟲'],
      leaderSkill: { name: '百の脚の進撃', text: '猛火属性の味方の通常技の攻撃の数字+3（攻撃0の技は除く）。', effects: [{ type: 'atkBonus', scope: 'element', element: 'fire', value: 3 }] },
      trait: { name: '山巻きの先陣', text: '先手：戦闘で自分の陣営の最初のターンだけ、通常技の攻撃1.5倍。', effects: [{ type: 'firstStrike', mult: 1.5 }] },
      moves: [
        { name: '大顎の噛み砕き', atk: 21, heal: 0 },
        { name: '岩陰の脱皮', atk: 0, heal: 12 },
        { name: '百足の毒牙', atk: 14, heal: 0, fx: { type: 'poison', value: 3, turns: 3 } },
        { name: '火照る甲殻', atk: 6, heal: 6 },
        { name: '七巻き半の締めつけ', atk: 24, heal: 0 },
        { name: '山の霊泉', atk: 0, heal: 9 },
        { name: '燃える百の脚', atk: 33, heal: 0 },
        { name: '龍神の湖の水', atk: 0, heal: 20 },
        { name: '紅い甲羅の体当たり', atk: 18, heal: 9 }
      ],
      skill: {
        name: '炎の百足行列', cd: 4,
        text: '敵前衛全員に、それぞれ攻撃力×12のダメージ（属性倍率なし・結界は有効）。',
        effects: [{ type: 'damage', amount: 12, ignoreDefense: false }]
      }
    },
    {
      id: 'ushioni', name: '荒磯の牛鬼', glyph: '牛', maxHp: 142, element: 'water', series: 3,
      subTypes: ['鬼', '海の怪'],
      leaderSkill: { name: '磯の主', text: '水脈属性の味方の通常技の攻撃の数字+3（攻撃0の技は除く）。', effects: [{ type: 'atkBonus', scope: 'element', element: 'water', value: 3 }] },
      trait: { name: '鬼の執念', text: '根性：1戦に1回、倒れるダメージを受けても HP1 で耐える（HP が2以上のとき）。', effects: [{ type: 'guts' }] },
      moves: [
        { name: '牛角の突進', atk: 20, heal: 0 },
        { name: '潮だまりの休み', atk: 0, heal: 13 },
        { name: '生き血すすり', atk: 15, heal: 0, fx: { type: 'drain', percent: 30 } },
        { name: '磯波の泡', atk: 4, heal: 8 },
        { name: '蜘蛛脚の踏みつけ', atk: 22, heal: 0 },
        { name: '満ち潮の癒し', atk: 0, heal: 12 },
        { name: '荒磯の大津波', atk: 31, heal: 0 },
        { name: '深海の滋養', atk: 0, heal: 22 },
        { name: '濡れ女の加勢', atk: 16, heal: 11 }
      ],
      skill: {
        name: '牛鬼の大咆哮', cd: 4,
        text: 'このターンの通常技の攻撃を1.5倍にする（敵前衛全員・回復は変わらない）。',
        effects: [{ type: 'atkMultiplier', value: 1.5 }]
      }
    },
    // ---- 自動追加 2026-12-06（第4弾「聖夜の星降り」・クリスマス。★は無作為 2 4 2 2 3。★4 は 1 日 1 体なので 2 つ目は★3。サンタは★4）----
    {
      id: 'santa', name: '聖夜のサンタクロース', glyph: '聖', maxHp: 176, element: 'fire', series: 4,
      subTypes: ['聖人', '配達人'],
      leaderSkill: { name: 'プレゼント袋', text: '自分のターンの開始時、固有スキルの残り待ちがいちばん長い味方（生存）の待ちを1減らす。', effects: [{ type: 'presents', value: 1 }] },
      trait: { name: 'サンタの底力', text: '根性：1戦に1回、倒れるダメージを受けても HP1 で耐える（HP が2以上のとき）。', effects: [{ type: 'guts' }] },
      moves: [
        { name: 'プレゼント投げ', atk: 20, heal: 0 },
        { name: '暖炉のぬくもり', atk: 0, heal: 26 },
        { name: 'ソリの突進', atk: 25, heal: 0 },
        { name: 'ホットココア', atk: 6, heal: 22 },
        { name: '鈴の音の祝福', atk: 13, heal: 14 },
        { name: '煙突くだり', atk: 12, heal: 0, fx: { type: 'multi', hits: 3 } },
        { name: '聖夜の大行進', atk: 36, heal: 0 },
        { name: '星降る夜の祝福', atk: 0, heal: 34 },
        { name: 'トナカイ便', atk: 24, heal: 14 }
      ],
      skill: { name: '聖夜の贈り物', cd: 4, text: '味方全員（後衛も）を、それぞれ回復力×10回復する。', effects: [{ type: 'giftHeal', amount: 10 }] }
    },
    {
      id: 'yukidaruma', name: '雪原の雪だるま', glyph: '雪', maxHp: 112, element: 'water', series: 4,
      subTypes: ['精霊'],
      leaderSkill: { name: '雪の日の遊び', text: '水脈属性の味方の通常技の攻撃の数字+3（攻撃0の技は除く）。', effects: [{ type: 'atkBonus', scope: 'element', element: 'water', value: 3 }] },
      moves: [
        { name: '雪玉ぶつけ', atk: 15, heal: 0 },
        { name: 'ふわふわの雪', atk: 0, heal: 11 },
        { name: '転がり体当たり', atk: 16, heal: 0 },
        { name: 'バケツの帽子', atk: 3, heal: 7 },
        { name: 'つららの鼻', atk: 14, heal: 0 },
        { name: '雪化粧', atk: 0, heal: 9 },
        { name: '大雪玉', atk: 24, heal: 0 },
        { name: '銀世界のやすらぎ', atk: 0, heal: 20 },
        { name: '雪合戦', atk: 13, heal: 10 }
      ],
      skill: { name: '吹雪の雪合戦', cd: 4, text: '敵前衛全員に、それぞれ攻撃力×11のダメージ（属性倍率なし・結界は有効）。', effects: [{ type: 'damage', amount: 11, ignoreDefense: false }] }
    },
    {
      id: 'tonakai', name: '赤鼻のトナカイ', glyph: '角', maxHp: 148, element: 'nature', series: 4,
      subTypes: ['獣', '配達人'],
      leaderSkill: { name: '夜空のソリ道', text: '自然属性の味方の通常技の攻撃の数字+4（攻撃0の技は除く）。', effects: [{ type: 'atkBonus', scope: 'element', element: 'nature', value: 4 }] },
      trait: { name: '一番乗りの赤鼻', text: '先手：自分の陣営の最初のターンだけ、通常技の攻撃が1.5倍。', effects: [{ type: 'firstStrike', mult: 1.5 }] },
      moves: [
        { name: '角の突き上げ', atk: 23, heal: 0 },
        { name: '雪原の草はみ', atk: 0, heal: 15 },
        { name: '蹄の三連蹴り', atk: 18, heal: 0, fx: { type: 'multi', hits: 3 } },
        { name: '赤鼻の灯り', atk: 7, heal: 9 },
        { name: '夜空の駆け足', atk: 22, heal: 0 },
        { name: '星明かりの休息', atk: 0, heal: 11 },
        { name: 'ソリ引きの全力', atk: 33, heal: 0 },
        { name: '森の聖夜', atk: 0, heal: 24 },
        { name: '空飛ぶ跳躍', atk: 19, heal: 12 }
      ],
      skill: { name: '赤鼻の道しるべ', cd: 4, text: '敵前衛全員に、それぞれ攻撃力×13のダメージ（属性倍率なし・結界は有効）。さらに、このターンの通常技の攻撃の数字に3を加える（攻撃0の技には加算しない）。', effects: [{ type: 'damage', amount: 13, ignoreDefense: false }, { type: 'atkBonus', value: 3 }] }
    },
    {
      id: 'susukozo', name: '煙突の煤小僧', glyph: '煙', maxHp: 112, element: 'dark', series: 4,
      subTypes: ['小鬼'],
      leaderSkill: { name: 'いたずらの夜', text: '味方の固有スキルのダメージの数字+2（対象1体ごと）。', effects: [{ type: 'skillDamageBonus', value: 2 }] },
      moves: [
        { name: '煤まみれの拳', atk: 15, heal: 0 },
        { name: '屋根の上で一休み', atk: 0, heal: 11 },
        { name: '煤けむり', atk: 13, heal: 0, fx: { type: 'weaken', stat: 'atk', percent: 25, turns: 2 } },
        { name: 'つまみ食いの菓子', atk: 3, heal: 7 },
        { name: '煙突落とし', atk: 17, heal: 0 },
        { name: '靴下にもぐる', atk: 0, heal: 9 },
        { name: '黒い煙の渦', atk: 24, heal: 0 },
        { name: '盗んだ暖炉', atk: 0, heal: 19 },
        { name: '屋根伝いの悪ふざけ', atk: 14, heal: 9 }
      ],
      skill: { name: '煤だらけの夜', cd: 4, text: '敵前衛全員に、それぞれ攻撃力×11のダメージ（属性倍率なし・結界は有効）。', effects: [{ type: 'damage', amount: 11, ignoreDefense: false }] }
    },
    {
      id: 'hiiragi', name: '柊飾りの小天使', glyph: '柊', maxHp: 110, element: 'holy', series: 4,
      subTypes: ['天使'],
      leaderSkill: { name: '柊のおまもり', text: '味方の固有スキルの回復の数字+3（対象1体ごと）。', effects: [{ type: 'skillHealBonus', value: 3 }] },
      moves: [
        { name: '柊の葉の祝福', atk: 0, heal: 14 },
        { name: '小さな光の矢', atk: 15, heal: 0 },
        { name: '赤い実の弾', atk: 13, heal: 0 },
        { name: 'リースの輪', atk: 4, heal: 8 },
        { name: '天使のラッパ', atk: 18, heal: 0 },
        { name: '聖夜の子守歌', atk: 0, heal: 10 },
        { name: '降誕の光', atk: 24, heal: 0 },
        { name: '柊の大祝福', atk: 0, heal: 21 },
        { name: '天使の輪舞', atk: 12, heal: 11 }
      ],
      skill: { name: '柊の光', cd: 4, text: '味方前衛全員を、それぞれ回復力×15回復する。', effects: [{ type: 'heal', amount: 15 }] }
    },
    {
      id: 'shokumori', name: '聖燭の灯り守', glyph: '灯', maxHp: 144, element: 'holy', series: 4,
      subTypes: ['司祭', '守護者'],
      leaderSkill: { name: '燭台の守り', text: '戦闘開始時、味方前衛全員に結界を付ける（各自、次に受ける防御可能なダメージ1回を半減）。', effects: [{ type: 'startBarrier' }] },
      trait: { name: '消えない灯', text: '毒に強い：毒にならない。', effects: [{ type: 'poisonResist' }] },
      moves: [
        { name: '燭台の一撃', atk: 22, heal: 0 },
        { name: '灯りのぬくもり', atk: 0, heal: 15 },
        { name: '聖火の矢', atk: 21, heal: 0 },
        { name: '蝋の盾', atk: 0, heal: 9, fx: { type: 'guard' } },
        { name: '炎のゆらめき', atk: 23, heal: 0 },
        { name: '夜明かしの祈り', atk: 0, heal: 12 },
        { name: '千の燭火', atk: 33, heal: 0 },
        { name: '聖夜のミサ', atk: 0, heal: 25 },
        { name: '灯火の舞', atk: 19, heal: 12 }
      ],
      skill: { name: '聖燭の祈り', cd: 4, text: '味方前衛全員を、それぞれ回復力×16回復する。さらに、このターンの通常技の攻撃の数字に3を加える（敵前衛全員・攻撃0の技には加算しない）。', effects: [{ type: 'heal', amount: 16 }, { type: 'atkBonus', value: 3 }] }
    },
    // ---- 自動追加 2026-12-07（第4弾「聖夜の星降り」2日目。★は無作為 2 4 2 2 1 2）----
    {
      id: 'mominoki', name: '聖樹のもみの木', glyph: '樅', maxHp: 108, element: 'nature', series: 4,
      subTypes: ['樹精'],
      leaderSkill: { name: '常緑の森', text: '味方全員の最大HPと初期HPを6%上げる（端数切り捨て）。', effects: [{ type: 'maxHp', scope: 'all', percent: 6 }] },
      moves: [
        { name: 'もみの葉の針', atk: 14, heal: 0 },
        { name: '樹液のしずく', atk: 0, heal: 10 },
        { name: '飾り玉落とし', atk: 15, heal: 0 },
        { name: '松かさつぶて', atk: 12, heal: 0 },
        { name: '常緑の息吹', atk: 2, heal: 8 },
        { name: '大枝ゆらし', atk: 13, heal: 0 },
        { name: '頂の星飾り', atk: 23, heal: 0 },
        { name: '聖樹の祈り', atk: 0, heal: 19 },
        { name: '雪積もる大枝', atk: 12, heal: 10 }
      ],
      skill: { name: '聖樹の灯', cd: 4, text: '味方前衛全員を、それぞれ回復力×14回復する。', effects: [{ type: 'heal', amount: 14 }] }
    },
    {
      id: 'krampus', name: '黒森のクランプス', glyph: '鞭', maxHp: 176, element: 'dark', series: 4,
      subTypes: ['魔物', '山羊'],
      leaderSkill: { name: '鞭のお仕置き', text: '敵が固有スキルを使うたび、使った敵にリーダーの攻撃力×5のダメージ（これでは倒れない＝HP1で止まる。リーダーが戦闘不能なら起きない）。', effects: [{ type: 'punish', value: 5 }] },
      trait: { name: '逃がさない鎖', text: '追撃：相手の前衛がピンチ（HP3割以下）なら、通常技がもう1回当たる（2回目は1回目の半分）。', effects: [{ type: 'pursuit', percent: 50, under: 30 }] },
      moves: [
        { name: '白樺の鞭打ち', atk: 22, heal: 0 },
        { name: '暗い森の休息', atk: 0, heal: 20 },
        { name: '鎖の締めつけ', atk: 16, heal: 0, fx: { type: 'weaken', stat: 'atk', percent: 25, turns: 2 } },
        { name: '山羊角の突進', atk: 24, heal: 0 },
        { name: '黒い鈴の響き', atk: 8, heal: 14 },
        { name: '悪い子の名簿', atk: 10, heal: 8 },
        { name: '冬至の大鎖', atk: 34, heal: 0 },
        { name: '闇夜の焚き火', atk: 0, heal: 30 },
        { name: '袋詰めの罰', atk: 22, heal: 14 }
      ],
      skill: { name: '悪い子の鎖', cd: 4, text: '敵前衛全員に、それぞれ攻撃力×10のダメージ（属性倍率なし・結界は有効）。さらに、敵全員（後衛も）の固有スキルの待ちを1増やす（各自の待ちの最大まで）。', effects: [{ type: 'damage', amount: 10, ignoreDefense: false }, { type: 'shackle', value: 1 }] }
    },
    {
      id: 'gingerman', name: '焼き窯の菓子人形', glyph: '菓', maxHp: 106, element: 'fire', series: 4,
      subTypes: ['菓子', '人形'],
      leaderSkill: { name: '甘い香り', text: '味方全員の通常技の回復の数字+2（回復0の技は除く）。', effects: [{ type: 'healBonus', value: 2 }] },
      moves: [
        { name: '生姜の拳', atk: 16, heal: 0 },
        { name: '砂糖がけの守り', atk: 0, heal: 9 },
        { name: 'アイシングの矢', atk: 15, heal: 0 },
        { name: 'かじられ逃げ', atk: 3, heal: 6 },
        { name: '焼きたて体当たり', atk: 17, heal: 0 },
        { name: '粉砂糖の舞', atk: 0, heal: 7 },
        { name: '焦げ目の大跳躍', atk: 25, heal: 0 },
        { name: 'ひと休みの紅茶', atk: 0, heal: 18 },
        { name: 'お菓子の家の宴', atk: 14, heal: 9 }
      ],
      skill: { name: '焼き窯の熱気', cd: 4, text: 'このターンの通常技の攻撃の数字に5を加える（敵前衛全員・攻撃0の技には加算しない）。', effects: [{ type: 'atkBonus', value: 5 }] }
    },
    {
      id: 'tsurara', name: '軒下のつらら娘', glyph: '垂', maxHp: 110, element: 'water', series: 4,
      subTypes: ['雪の精'],
      leaderSkill: { name: '凍てつく軒先', text: '味方全員の通常技の攻撃の数字+2（攻撃0の技は除く）。', effects: [{ type: 'atkBonus', scope: 'all', value: 2 }] },
      moves: [
        { name: 'つらら突き', atk: 15, heal: 0 },
        { name: '雪どけ水', atk: 0, heal: 11 },
        { name: '凍える吐息', atk: 12, heal: 0 },
        { name: '霜の指先', atk: 13, heal: 0 },
        { name: '冬の朝露', atk: 2, heal: 7 },
        { name: '軒下のまどろみ', atk: 0, heal: 8 },
        { name: '大つららの槍', atk: 23, heal: 0 },
        { name: '春待ちの癒し', atk: 0, heal: 20 },
        { name: '霜柱の舞', atk: 12, heal: 10 }
      ],
      skill: { name: 'つららの雨', cd: 4, text: '敵前衛全員に、それぞれ攻撃力×11のダメージ（属性倍率なし・結界は有効）。', effects: [{ type: 'damage', amount: 11, ignoreDefense: false }] }
    },
    {
      id: 'kageboshi', name: '冬至の影法師', glyph: '冬', maxHp: 92, element: 'dark', series: 4,
      subTypes: ['影'],
      leaderSkill: { name: '長い夜の行列', text: '呪闇属性の味方の通常技の攻撃の数字+2（攻撃0の技は除く）。', effects: [{ type: 'atkBonus', scope: 'element', element: 'dark', value: 2 }] },
      moves: [
        { name: '影の鉤爪', atk: 12, heal: 0 },
        { name: '長い夜のまどろみ', atk: 0, heal: 7 },
        { name: '冷たい影ふみ', atk: 11, heal: 0 },
        { name: '灯り消し', atk: 9, heal: 0 },
        { name: '暗がりの隠れ家', atk: 0, heal: 6 },
        { name: '影ぬい', atk: 10, heal: 0 },
        { name: '冬至の大影', atk: 20, heal: 0 },
        { name: '夜明け待ち', atk: 0, heal: 16 },
        { name: '影の輪舞', atk: 10, heal: 8 }
      ],
      skill: { name: '一番長い夜', cd: 4, text: '敵前衛全員に、それぞれ攻撃力×9のダメージ（属性倍率なし・結界は有効）。', effects: [{ type: 'damage', amount: 9, ignoreDefense: false }] }
    },
    {
      id: 'komadori', name: '宿り木の駒鳥', glyph: '駒', maxHp: 104, element: 'nature', series: 4,
      subTypes: ['鳥'],
      leaderSkill: { name: '宿り木の下で', text: '味方の固有スキルの回復の数字+2（対象1体ごと）。', effects: [{ type: 'skillHealBonus', value: 2 }] },
      moves: [
        { name: '赤い胸の体当たり', atk: 14, heal: 0 },
        { name: '宿り木のさえずり', atk: 0, heal: 10 },
        { name: '小枝つつき', atk: 13, heal: 0 },
        { name: '冬の実ついばみ', atk: 3, heal: 8 },
        { name: '羽ばたき突風', atk: 15, heal: 0 },
        { name: '巣ごもり', atk: 0, heal: 9 },
        { name: '宿り木の大旋回', atk: 22, heal: 0 },
        { name: '春告げの歌', atk: 0, heal: 20 },
        { name: '雪原の滑空', atk: 13, heal: 10 }
      ],
      skill: { name: '幸運の赤い羽根', cd: 3, text: '確定した数字を1回振り直す（自分の出目のみ。同じ数字が出ることもある）。', effects: [{ type: 'reroll' }] }
    },
    // ---- 自動追加 2026-12-08（第4弾「聖夜の星降り」3日目。★は無作為 3 3 2 3 3 3）----
    {
      id: 'carolist', name: '鈴鳴らしの聖歌隊', glyph: '鈴', maxHp: 140, element: 'holy', series: 4,
      subTypes: ['歌い手', '司祭'],
      leaderSkill: { name: '天上の聖歌', text: '味方の固有スキルの回復の数字+2（対象1体ごと）。', effects: [{ type: 'skillHealBonus', value: 2 }] },
      trait: { name: '最後の一音', text: '根性：1戦に1回、倒れるダメージを受けても HP1 で耐える（HP が2以上のとき）。', effects: [{ type: 'guts' }] },
      moves: [
        { name: '鈴の音つぶて', atk: 20, heal: 0 },
        { name: '聖歌のひと節', atk: 0, heal: 14 },
        { name: 'ハレルヤの響き', atk: 17, heal: 0, fx: { type: 'weaken', stat: 'atk', percent: 25, turns: 2 } },
        { name: '和音の守り', atk: 0, heal: 9, fx: { type: 'guard' } },
        { name: '鐘打ちの杖', atk: 21, heal: 0 },
        { name: '讃美のささやき', atk: 0, heal: 12 },
        { name: '天使の大合唱', atk: 32, heal: 0 },
        { name: '星降る子守歌', atk: 0, heal: 24 },
        { name: '降誕の鐘', atk: 18, heal: 12 }
      ],
      skill: { name: '大鐘の祝福', cd: 4, text: '味方前衛全員を、それぞれ回復力×12回復し、味方前衛全員に結界を付ける（各自、次に受ける防御可能なダメージ1回を半減）。', effects: [{ type: 'heal', amount: 12 }, { type: 'barrier' }] }
    },
    {
      id: 'magus', name: '星導きの東方博士', glyph: '博', maxHp: 146, element: 'holy', series: 4,
      subTypes: ['賢者', '旅人'],
      leaderSkill: { name: '博士の星図', text: '聖光属性の味方の通常技の攻撃の数字+2（攻撃0の技は除く）。', effects: [{ type: 'atkBonus', scope: 'element', element: 'holy', value: 2 }] },
      trait: { name: '星の追跡', text: '追撃：相手の前衛がピンチ（HP3割以下）なら、通常技がもう1回当たる（2回目は1回目の半分）。', effects: [{ type: 'pursuit', percent: 50, under: 30 }] },
      moves: [
        { name: '星読みの杖', atk: 23, heal: 0 },
        { name: '乳香の煙', atk: 0, heal: 13 },
        { name: '黄金の献げ物', atk: 24, heal: 0 },
        { name: 'らくだの突進', atk: 19, heal: 0, fx: { type: 'multi', hits: 3 } },
        { name: '没薬の香', atk: 0, heal: 11 },
        { name: '砂越えの星図', atk: 22, heal: 0 },
        { name: '東方の明星', atk: 34, heal: 0 },
        { name: '三つの贈り物', atk: 14, heal: 14 },
        { name: '導きの光', atk: 0, heal: 24 }
      ],
      skill: { name: '明星の導き', cd: 3, text: '確定した数字を1回振り直す（自分の出目のみ。同じ数字が出ることもある）。', effects: [{ type: 'reroll' }] }
    },
    {
      id: 'shirofukuro', name: '雪夜のしろふくろう', glyph: '梟', maxHp: 110, element: 'water', series: 4,
      subTypes: ['鳥'],
      leaderSkill: { name: '冬毛のふくらみ', text: '味方全員の最大HPと初期HPを4%上げる（端数切り捨て）。', effects: [{ type: 'maxHp', scope: 'all', percent: 4 }] },
      moves: [
        { name: 'くちばしつつき', atk: 13, heal: 0 },
        { name: '羽毛のぬくもり', atk: 0, heal: 10 },
        { name: '粉雪はばたき', atk: 14, heal: 0 },
        { name: '夜鳴きの声', atk: 11, heal: 0 },
        { name: '月夜の羽休め', atk: 2, heal: 7 },
        { name: '音なき急降下', atk: 15, heal: 0 },
        { name: '吹雪の急襲', atk: 22, heal: 0 },
        { name: '雪の綿毛', atk: 0, heal: 17 },
        { name: '白銀の翼', atk: 12, heal: 9 }
      ],
      skill: { name: '雪夜の見張り', cd: 4, text: '味方前衛全員に結界を付ける（各自、次に受ける防御可能なダメージ1回を半減）。', effects: [{ type: 'barrier' }] }
    },
    {
      id: 'danrotokage', name: '暖炉の火蜥蜴', glyph: '炉', maxHp: 142, element: 'fire', series: 4,
      subTypes: ['精霊', '蜥蜴'],
      leaderSkill: { name: '炉端の団欒', text: '猛火属性の味方の通常技の攻撃の数字+2（攻撃0の技は除く）。', effects: [{ type: 'atkBonus', scope: 'element', element: 'fire', value: 2 }] },
      trait: { name: '点火の一閃', text: '先手：戦闘で自分の陣営の最初のターンだけ、通常技の攻撃1.5倍。', effects: [{ type: 'firstStrike', mult: 1.5 }] },
      moves: [
        { name: '薪くべの尾', atk: 22, heal: 0 },
        { name: '炉火のぬくもり', atk: 0, heal: 13 },
        { name: '爆ぜる火の粉', atk: 20, heal: 0 },
        { name: '熾火の吐息', atk: 19, heal: 0, fx: { type: 'poison', value: 3, turns: 3 } },
        { name: '煤払いの爪', atk: 23, heal: 0 },
        { name: '炉端のまどろみ', atk: 0, heal: 10 },
        { name: '大暖炉の炎', atk: 35, heal: 0 },
        { name: '焼き林檎のおすそ分け', atk: 0, heal: 22 },
        { name: '炎の団欒', atk: 16, heal: 12 }
      ],
      skill: { name: '薪の大燃焼', cd: 4, text: 'このターンの通常技の攻撃の数字に5を加える（敵前衛全員・攻撃0の技には加算しない）。', effects: [{ type: 'atkBonus', value: 5 }] }
    },
    {
      id: 'ruprecht', name: '灰袋のルプレヒト', glyph: '袋', maxHp: 138, element: 'dark', series: 4,
      subTypes: ['従者', '魔物'],
      leaderSkill: { name: '従者の務め', text: '味方の固有スキルのダメージの数字+2（対象1体ごと）。', effects: [{ type: 'skillDamageBonus', value: 2 }] },
      trait: { name: 'しぶとい従者', text: '根性：1戦に1回、倒れるダメージを受けても HP1 で耐える（HP が2以上のとき）。', effects: [{ type: 'guts' }] },
      moves: [
        { name: '灰袋の殴打', atk: 24, heal: 0 },
        { name: '黒衣の休息', atk: 0, heal: 11 },
        { name: '柳枝の鞭', atk: 22, heal: 0 },
        { name: '悪い子の帳面', atk: 17, heal: 0, fx: { type: 'weaken', stat: 'heal', percent: 25, turns: 2 } },
        { name: '石炭投げ', atk: 23, heal: 0 },
        { name: '夜道の忍び足', atk: 2, heal: 10 },
        { name: '灰の大袋', atk: 34, heal: 0 },
        { name: '黒パンのかけら', atk: 0, heal: 21 },
        { name: '冬夜の巡回', atk: 17, heal: 11 }
      ],
      skill: { name: '灰かぶせ', cd: 4, text: '敵前衛全員に、それぞれ攻撃力×13のダメージ（属性倍率なし・結界は有効）。', effects: [{ type: 'damage', amount: 13, ignoreDefense: false }] }
    },
    {
      id: 'poinsettia', name: '紅星のポインセチア', glyph: '苞', maxHp: 150, element: 'nature', series: 4,
      subTypes: ['花精'],
      leaderSkill: { name: '冬咲きの花壇', text: '味方全員の通常技の回復の数字+1（回復0の技は除く）。', effects: [{ type: 'healBonus', value: 1 }] },
      trait: { name: '毒草の血筋', text: '毒に強い：毒にならない。', effects: [{ type: 'poisonResist' }] },
      moves: [
        { name: '紅い苞の刃', atk: 20, heal: 0 },
        { name: '花蜜のしずく', atk: 0, heal: 14 },
        { name: '星形の花吹雪', atk: 18, heal: 0, fx: { type: 'multi', hits: 3 } },
        { name: 'つる絡め', atk: 21, heal: 0 },
        { name: '温室のぬくもり', atk: 0, heal: 12 },
        { name: '紅の花弾', atk: 22, heal: 0 },
        { name: '聖夜の大輪', atk: 33, heal: 0 },
        { name: '祝福の花冠', atk: 0, heal: 24 },
        { name: '紅白の花束', atk: 15, heal: 13 }
      ],
      skill: { name: '花園の癒し', cd: 4, text: '味方前衛全員を、それぞれ回復力×15回復する。', effects: [{ type: 'heal', amount: 15 }] }
    },
    // ---- 自動追加 2026-12-09（第4弾「聖夜の星降り」4日目。★は無作為 3 1 3 2 2 3）----
    {
      id: 'hyosaikushi', name: '樹氷の氷細工師', glyph: '晶', maxHp: 146, element: 'water', series: 4,
      subTypes: ['職人', '精霊'],
      leaderSkill: { name: '氷彫りの守り', text: '戦闘開始時、味方前衛全員に結界を付ける（各自、次に受ける防御可能なダメージ1回を半減）。', effects: [{ type: 'startBarrier' }] },
      trait: { name: '凍てつく先手', text: '先手：戦闘で自分の陣営の最初のターンだけ、通常技の攻撃1.5倍。', effects: [{ type: 'firstStrike', mult: 1.5 }] },
      moves: [
        { name: '氷のみ打ち', atk: 21, heal: 0 },
        { name: '霜花のしずく', atk: 0, heal: 13 },
        { name: '氷片の連打', atk: 17, heal: 0, fx: { type: 'multi', hits: 3 } },
        { name: '樹氷の槍', atk: 22, heal: 0 },
        { name: '冬灯りの氷室', atk: 0, heal: 12 },
        { name: '削り氷の刃', atk: 20, heal: 0 },
        { name: '氷の大聖堂', atk: 33, heal: 0 },
        { name: '雪解けの泉', atk: 0, heal: 24 },
        { name: '氷細工の星', atk: 15, heal: 13 }
      ],
      skill: { name: '氷像の守護', cd: 4, text: '味方前衛全員を、それぞれ回復力×10回復し、味方前衛全員に結界を付ける（各自、次に受ける防御可能なダメージ1回を半減）。', effects: [{ type: 'heal', amount: 10 }, { type: 'barrier' }] }
    },
    {
      id: 'cocoabo', name: '湯けむりのココア坊', glyph: '湯', maxHp: 94, element: 'fire', series: 4,
      subTypes: ['妖精'],
      leaderSkill: { name: 'ほかほかの湯気', text: '味方全員の通常技の回復の数字+1（回復0の技は除く）。', effects: [{ type: 'healBonus', value: 1 }] },
      moves: [
        { name: '熱々マグの一撃', atk: 12, heal: 0 },
        { name: '湯気のぬくもり', atk: 0, heal: 7 },
        { name: 'マシュマロ投げ', atk: 11, heal: 0 },
        { name: '湯気ふきかけ', atk: 10, heal: 0 },
        { name: '暖炉前のひと休み', atk: 0, heal: 6 },
        { name: 'かき混ぜスプーン', atk: 9, heal: 0 },
        { name: '煮えたぎる大鍋', atk: 20, heal: 0 },
        { name: '甘いひと口', atk: 0, heal: 16 },
        { name: '湯たんぽ抱え', atk: 10, heal: 8 }
      ],
      skill: { name: '吹きこぼれ', cd: 4, text: '敵前衛全員に、それぞれ攻撃力×9のダメージ（属性倍率なし・結界は有効）。', effects: [{ type: 'damage', amount: 9, ignoreDefense: false }] }
    },
    {
      id: 'ginro', name: '凍て夜の銀狼', glyph: '狼', maxHp: 144, element: 'dark', series: 4,
      subTypes: ['獣'],
      leaderSkill: { name: '群れの遠吠え', text: '呪闇属性の味方の通常技の攻撃の数字+2（攻撃0の技は除く）。', effects: [{ type: 'atkBonus', scope: 'element', element: 'dark', value: 2 }] },
      trait: { name: '雪原の狩り', text: '追撃：相手の前衛がピンチ（HP3割以下）なら、通常技がもう1回当たる（2回目は1回目の半分）。', effects: [{ type: 'pursuit', percent: 50, under: 30 }] },
      moves: [
        { name: '銀の牙', atk: 24, heal: 0 },
        { name: '雪穴の休息', atk: 0, heal: 11 },
        { name: '凍て爪の裂き', atk: 19, heal: 0, fx: { type: 'drain', percent: 30 } },
        { name: '吹雪の疾走', atk: 22, heal: 0 },
        { name: '毛皮のぬくもり', atk: 0, heal: 12 },
        { name: '月影の跳躍', atk: 23, heal: 0 },
        { name: '凍月の大顎', atk: 35, heal: 0 },
        { name: '群れの寄り添い', atk: 0, heal: 22 },
        { name: '霜夜の遠駆け', atk: 17, heal: 11 }
      ],
      skill: { name: '白夜の遠吠え', cd: 4, text: '敵前衛全員に、それぞれ攻撃力×14のダメージ（属性倍率なし・結界は有効）。', effects: [{ type: 'damage', amount: 14, ignoreDefense: false }] }
    },
    {
      id: 'yamane', name: '冬籠りのやまね', glyph: '眠', maxHp: 106, element: 'nature', series: 4,
      subTypes: ['獣'],
      leaderSkill: { name: 'ぬくぬくの巣', text: '味方全員の最大HPと初期HPを4%上げる（端数切り捨て）。', effects: [{ type: 'maxHp', scope: 'all', percent: 4 }] },
      moves: [
        { name: 'どんぐり投げ', atk: 13, heal: 0 },
        { name: '冬眠のまどろみ', atk: 0, heal: 11 },
        { name: 'しっぽはたき', atk: 14, heal: 0 },
        { name: '木の実かじり', atk: 12, heal: 0 },
        { name: '枯れ葉の寝床', atk: 2, heal: 8 },
        { name: '丸まり体当たり', atk: 15, heal: 0 },
        { name: '寝ぼけの大回転', atk: 22, heal: 0 },
        { name: '春待ちの夢', atk: 0, heal: 18 },
        { name: '木のうろの贈り物', atk: 11, heal: 9 }
      ],
      skill: { name: '冬籠りの寝息', cd: 4, text: '味方前衛全員を、それぞれ回復力×10回復する。', effects: [{ type: 'heal', amount: 10 }] }
    },
    {
      id: 'shirobato', name: '雪明かりの白鳩', glyph: '鳩', maxHp: 108, element: 'holy', series: 4,
      subTypes: ['鳥', '使い'],
      leaderSkill: { name: '平和の羽ばたき', text: '味方の固有スキルのダメージの数字+2（対象1体ごと）。', effects: [{ type: 'skillDamageBonus', value: 2 }] },
      moves: [
        { name: '白羽の一閃', atk: 14, heal: 0 },
        { name: 'オリーブの小枝', atk: 0, heal: 10 },
        { name: '羽ばたき連打', atk: 13, heal: 0 },
        { name: '雪空の滑空', atk: 12, heal: 0 },
        { name: '祈りの羽音', atk: 1, heal: 9 },
        { name: '光の急降下', atk: 15, heal: 0 },
        { name: '聖夜の大飛翔', atk: 23, heal: 0 },
        { name: '安らぎの白羽', atk: 0, heal: 18 },
        { name: '便りを運ぶ翼', atk: 12, heal: 9 }
      ],
      skill: { name: '白羽の舞い', cd: 4, text: '敵前衛全員に、それぞれ攻撃力×11のダメージ（属性倍率なし・結界は有効）。', effects: [{ type: 'damage', amount: 11, ignoreDefense: false }] }
    },
    {
      id: 'rousokushi', name: '聖夜の蝋燭職人', glyph: '蝋', maxHp: 140, element: 'fire', series: 4,
      subTypes: ['職人'],
      leaderSkill: { name: '蜜蝋の灯火', text: '味方の固有スキルの回復の数字+2（対象1体ごと）。', effects: [{ type: 'skillHealBonus', value: 2 }] },
      trait: { name: '消えない芯', text: '根性：1戦に1回、倒れるダメージを受けても HP1 で耐える（HP が2以上のとき）。', effects: [{ type: 'guts' }] },
      moves: [
        { name: '燭台の打ち込み', atk: 22, heal: 0 },
        { name: '蜜蝋のぬくもり', atk: 0, heal: 13 },
        { name: '溶け蝋の雫', atk: 17, heal: 0, fx: { type: 'weaken', stat: 'atk', percent: 25, turns: 2 } },
        { name: '芯切りばさみ', atk: 21, heal: 0 },
        { name: '窓辺の灯り', atk: 0, heal: 11 },
        { name: '灯心のゆらめき', atk: 22, heal: 0 },
        { name: '千本蝋燭の炎', atk: 34, heal: 0 },
        { name: '祈りの燭火', atk: 0, heal: 23 },
        { name: '降誕祭の灯', atk: 16, heal: 12 }
      ],
      skill: { name: '燭火の祝福', cd: 4, text: '味方前衛全員を、それぞれ回復力×14回復する。', effects: [{ type: 'heal', amount: 14 }] }
    },
    // ---- 自動追加 2026-12-10（第4弾「聖夜の星降り」5日目。★は無作為 2 3 2 1 3 2）----
    {
      id: 'skatefairy', name: '氷上のスケート妖精', glyph: '滑', maxHp: 112, element: 'water', series: 4,
      subTypes: ['妖精'],
      leaderSkill: { name: '銀盤のきらめき', text: '水脈属性の味方の通常技の攻撃の数字+1（攻撃0の技は除く）。', effects: [{ type: 'atkBonus', scope: 'element', element: 'water', value: 1 }] },
      moves: [
        { name: 'ブレードの一閃', atk: 13, heal: 0 },
        { name: '氷面のひと滑り', atk: 0, heal: 11 },
        { name: 'くるくるスピン', atk: 12, heal: 0 },
        { name: '霜けむりの蹴り', atk: 14, heal: 0 },
        { name: '凍湖のひと息', atk: 2, heal: 9 },
        { name: '跳ねる三回転', atk: 13, heal: 0 },
        { name: '大回転のアクセル', atk: 23, heal: 0 },
        { name: '銀盤の子守歌', atk: 0, heal: 19 },
        { name: '氷上のワルツ', atk: 11, heal: 10 }
      ],
      skill: { name: '粉雪のスピン', cd: 4, text: '敵前衛全員に、それぞれ攻撃力×10のダメージ（属性倍率なし・結界は有効）。', effects: [{ type: 'damage', amount: 10, ignoreDefense: false }] }
    },
    {
      id: 'kanemori', name: '降誕の鐘守り', glyph: '鐘', maxHp: 144, element: 'holy', series: 4,
      subTypes: ['聖職者'],
      leaderSkill: { name: '真夜中の鐘の音', text: '戦闘開始時、味方前衛全員に結界を付ける（各自、次に受ける防御可能なダメージ1回を半減）。', effects: [{ type: 'startBarrier' }] },
      trait: { name: '響き渡る鐘', text: '追撃：相手の前衛がピンチ（HP3割以下）なら、通常技がもう1回当たる（2回目は1回目の半分）。', effects: [{ type: 'pursuit', percent: 50, under: 30 }] },
      moves: [
        { name: '撞木の一打', atk: 22, heal: 0 },
        { name: '鐘楼の祈り', atk: 0, heal: 13 },
        { name: '鐘の守り音', atk: 14, heal: 0, fx: { type: 'guard' } },
        { name: '聖堂の大鐘', atk: 21, heal: 0 },
        { name: '清めの余韻', atk: 0, heal: 12 },
        { name: '鐘の綱引き', atk: 23, heal: 0 },
        { name: '十二点鐘', atk: 34, heal: 0 },
        { name: '祝福の鐘の音', atk: 0, heal: 23 },
        { name: '降誕を告げる鐘', atk: 16, heal: 12 }
      ],
      skill: { name: '鳴りわたる聖鐘', cd: 4, text: '敵前衛全員に、それぞれ攻撃力×13のダメージ（属性倍率なし・結界は有効）。', effects: [{ type: 'damage', amount: 13, ignoreDefense: false }] }
    },
    {
      id: 'snowdrop', name: '雪割りのスノードロップ', glyph: '蕾', maxHp: 110, element: 'nature', series: 4,
      subTypes: ['花', '精霊'],
      leaderSkill: { name: '雪の下の芽吹き', text: '味方全員の通常技の回復の数字+1（回復0の技は除く）。', effects: [{ type: 'healBonus', value: 1 }] },
      moves: [
        { name: '白い花びら打ち', atk: 12, heal: 0 },
        { name: '雪どけの露', atk: 0, heal: 12 },
        { name: 'うつむき花の揺れ', atk: 13, heal: 0 },
        { name: '凍土の根張り', atk: 11, heal: 0 },
        { name: '冬越しの香り', atk: 3, heal: 9 },
        { name: '芽吹きの一突き', atk: 14, heal: 0 },
        { name: '雪原の花吹雪', atk: 22, heal: 0 },
        { name: '早春の目覚め', atk: 0, heal: 20 },
        { name: '希望のひとしずく', atk: 10, heal: 11 }
      ],
      skill: { name: '雪割りの祈り', cd: 4, text: '味方前衛全員を、それぞれ回復力×11回復する。', effects: [{ type: 'heal', amount: 11 }] }
    },
    {
      id: 'kutsushitaoni', name: '靴下のいたずら小鬼', glyph: '靴', maxHp: 94, element: 'dark', series: 4,
      subTypes: ['小鬼'],
      leaderSkill: { name: 'つまみ食いの夜', text: '味方の固有スキルのダメージの数字+1（対象1体ごと）。', effects: [{ type: 'skillDamageBonus', value: 1 }] },
      moves: [
        { name: '靴下ぶん回し', atk: 12, heal: 0 },
        { name: '炭のかけら投げ', atk: 11, heal: 0 },
        { name: '暖炉わきの昼寝', atk: 0, heal: 7 },
        { name: '中身すり替え', atk: 10, heal: 0 },
        { name: 'こっそり味見', atk: 0, heal: 6 },
        { name: '煙突すべり', atk: 9, heal: 0 },
        { name: '真夜中の大騒ぎ', atk: 20, heal: 0 },
        { name: 'ぬくぬく靴下', atk: 0, heal: 15 },
        { name: '盗み食いの菓子', atk: 9, heal: 8 }
      ],
      skill: { name: 'いたずら袋', cd: 4, text: '敵前衛全員に、それぞれ攻撃力×9のダメージ（属性倍率なし・結界は有効）。', effects: [{ type: 'damage', amount: 9, ignoreDefense: false }] }
    },
    {
      id: 'aurorahime', name: '極夜のオーロラ姫', glyph: '極', maxHp: 146, element: 'water', series: 4,
      subTypes: ['精霊', '姫'],
      leaderSkill: { name: '極光の加護', text: '味方全員の最大HPと初期HPを6%上げる（端数切り捨て）。', effects: [{ type: 'maxHp', scope: 'all', percent: 6 }] },
      trait: { name: '凍てぬ心', text: '毒に強い：毒にならない。', effects: [{ type: 'poisonResist' }] },
      moves: [
        { name: '極光の帯', atk: 21, heal: 0 },
        { name: '星明かりの癒し', atk: 0, heal: 14 },
        { name: '揺らめく光幕', atk: 16, heal: 0, fx: { type: 'weaken', stat: 'atk', percent: 25, turns: 2 } },
        { name: '凍天の雫', atk: 22, heal: 0 },
        { name: '夜空のしじま', atk: 0, heal: 12 },
        { name: '氷晶のきらめき', atk: 21, heal: 0 },
        { name: '天幕のオーロラ', atk: 33, heal: 0 },
        { name: '極夜の安らぎ', atk: 0, heal: 25 },
        { name: '七色の光波', atk: 15, heal: 13 }
      ],
      skill: { name: '極光の帳', cd: 4, text: '味方前衛全員を、それぞれ回復力×12回復する。', effects: [{ type: 'heal', amount: 12 }] }
    },
    {
      id: 'kurumiwari', name: '夜更けのくるみ割り兵', glyph: '胡', maxHp: 110, element: 'dark', series: 4,
      subTypes: ['人形', '兵士'],
      leaderSkill: { name: '真夜中の行進', text: '反撃：味方の誰でも、自分の HP が3割以下なら通常技の攻撃2倍。', effects: [{ type: 'counter', mult: 2, under: 30 }] },
      moves: [
        { name: '木製サーベル', atk: 14, heal: 0 },
        { name: '油さしの手入れ', atk: 0, heal: 10 },
        { name: 'くるみ砕き', atk: 15, heal: 0 },
        { name: '整列の行進', atk: 12, heal: 0 },
        { name: '塗り直しの休息', atk: 1, heal: 8 },
        { name: '鉛の号令', atk: 13, heal: 0 },
        { name: '鼠王討ちの一撃', atk: 24, heal: 0 },
        { name: 'お菓子の国の夢', atk: 0, heal: 18 },
        { name: '金のくるみ', atk: 12, heal: 9 }
      ],
      skill: { name: '兵隊人形の突撃', cd: 4, text: '敵前衛全員に、それぞれ攻撃力×11のダメージ（属性倍率なし・結界は有効）。', effects: [{ type: 'damage', amount: 11, ignoreDefense: false }] }
    },
    // ---- 自動追加 2026-12-11（第4弾「聖夜の星降り」6日目。★は無作為 1 2 4 2 1 1）----
    {
      id: 'topstar', name: 'ツリーのてっぺん星', glyph: '頂', maxHp: 96, element: 'holy', series: 4,
      subTypes: ['星', '飾り'],
      leaderSkill: { name: '星の知らせ', text: '聖光属性の味方の通常技の攻撃の数字+1（攻撃0の技は除く）。', effects: [{ type: 'atkBonus', scope: 'element', element: 'holy', value: 1 }] },
      moves: [
        { name: 'きらきら瞬き', atk: 11, heal: 0 },
        { name: '星くずの光', atk: 0, heal: 8 },
        { name: 'とんがり突き', atk: 12, heal: 0 },
        { name: '願いの光', atk: 0, heal: 7 },
        { name: 'ちかちか点滅', atk: 10, heal: 0 },
        { name: '金紙の輝き', atk: 9, heal: 0 },
        { name: '流れ星の願い', atk: 20, heal: 0 },
        { name: '聖夜の道しるべ', atk: 0, heal: 15 },
        { name: '夜空の目印', atk: 9, heal: 8 }
      ],
      skill: { name: '星に願いを', cd: 4, text: '味方前衛全員を、それぞれ回復力×10回復する。', effects: [{ type: 'heal', amount: 10 }] }
    },
    {
      id: 'gluhwein', name: '温葡萄酒の樽番', glyph: '樽', maxHp: 112, element: 'fire', series: 4,
      subTypes: ['商人'],
      leaderSkill: { name: '冬市のにぎわい', text: '猛火属性の味方の通常技の攻撃の数字+1（攻撃0の技は除く）。', effects: [{ type: 'atkBonus', scope: 'element', element: 'fire', value: 1 }] },
      moves: [
        { name: '熱いひと注ぎ', atk: 14, heal: 0 },
        { name: '樽転がし', atk: 13, heal: 0 },
        { name: '香辛料のぬくもり', atk: 0, heal: 10 },
        { name: '樽板たたき', atk: 15, heal: 0 },
        { name: '湯気のひと口', atk: 2, heal: 8 },
        { name: '栓抜き打ち', atk: 13, heal: 0 },
        { name: '大樽の大転がし', atk: 24, heal: 0 },
        { name: '蜂蜜とシナモン', atk: 0, heal: 19 },
        { name: '冬市の乾杯', atk: 12, heal: 9 }
      ],
      skill: { name: '煮えたぎる大樽', cd: 4, text: '敵前衛全員に、それぞれ攻撃力×11のダメージ（属性倍率なし・結界は有効）。', effects: [{ type: 'damage', amount: 11, ignoreDefense: false }] }
    },
    {
      id: 'hollyking', name: '柊冠の冬王', glyph: '冠', maxHp: 176, element: 'nature', series: 4,
      subTypes: ['精霊', '王'],
      leaderSkill: { name: '常緑の誓い', text: '味方の前衛が倒れるたび、残った味方の前衛全員を、それぞれリーダーの回復力×6回復する（回復疲労の影響を受ける。リーダーが戦闘不能なら起きない）。', effects: [{ type: 'evergreen', value: 6 }] },
      trait: { name: '枯れぬ常緑', text: '根性：1戦に1回、倒れるダメージを受けても HP1 で耐える（HP が2以上のとき）。', effects: [{ type: 'guts' }] },
      moves: [
        { name: '柊の葉刃', atk: 22, heal: 0 },
        { name: '常緑の息吹', atk: 0, heal: 16 },
        { name: '冬枯れの棘', atk: 18, heal: 0 },
        { name: '冬至の大枝', atk: 24, heal: 0 },
        { name: '雪下の根', atk: 0, heal: 14 },
        { name: '柊の冠打ち', atk: 14, heal: 18 },
        { name: '長き夜の王威', atk: 36, heal: 0 },
        { name: '常緑の再生', atk: 0, heal: 28 },
        { name: '柊王の祝宴', atk: 18, heal: 16 }
      ],
      skill: { name: '冬至の長き夜', cd: 4, text: '敵前衛全員に、それぞれ攻撃力×6のダメージ（属性倍率なし・結界は有効）。さらに、敵前衛全員に、それぞれ今のHPの8%のダメージ（結界は有効。これでは倒れない）。', effects: [{ type: 'damage', amount: 6, ignoreDefense: false }, { type: 'frostfall', percent: 8 }] }
    },
    {
      id: 'matsurisu', name: '松ぼっくりの森りす', glyph: '松', maxHp: 112, element: 'nature', series: 4,
      subTypes: ['獣'],
      leaderSkill: { name: '冬じたくの知恵', text: '味方全員の通常技の回復の数字+1（回復0の技は除く）。', effects: [{ type: 'healBonus', value: 1 }] },
      moves: [
        { name: '松かさ投げ', atk: 13, heal: 0 },
        { name: '木の実の蓄え', atk: 0, heal: 11 },
        { name: 'しっぽはたき', atk: 12, heal: 0 },
        { name: '雪枝渡り', atk: 14, heal: 0 },
        { name: '冬ごもり前のひと休み', atk: 3, heal: 8 },
        { name: '前歯かじり', atk: 12, heal: 0 },
        { name: '大松かさ落とし', atk: 23, heal: 0 },
        { name: 'ふかふか巣ごもり', atk: 0, heal: 19 },
        { name: '森の贈りもの', atk: 10, heal: 10 }
      ],
      skill: { name: 'どんぐりの隠し場所', cd: 4, text: '味方前衛全員を、それぞれ回復力×11回復する。', effects: [{ type: 'heal', amount: 11 }] }
    },
    {
      id: 'matchuri', name: 'マッチ売りの少女', glyph: '燐', maxHp: 92, element: 'fire', series: 4,
      subTypes: ['人間'],
      leaderSkill: { name: '炎のまぼろし', text: '味方の固有スキルのダメージの数字+1（対象1体ごと）。', effects: [{ type: 'skillDamageBonus', value: 1 }] },
      moves: [
        { name: 'マッチの火', atk: 11, heal: 0 },
        { name: 'ひとすりの暖', atk: 0, heal: 7 },
        { name: '炎の幻', atk: 12, heal: 0 },
        { name: '小さな灯火', atk: 10, heal: 0 },
        { name: '夢見のぬくもり', atk: 1, heal: 6 },
        { name: '火の粉はじき', atk: 9, heal: 0 },
        { name: '束ねたマッチ', atk: 20, heal: 0 },
        { name: '祖母のまぼろし', atk: 0, heal: 15 },
        { name: '最後の一本', atk: 10, heal: 7 }
      ],
      skill: { name: '幻の燭台', cd: 4, text: '敵前衛全員に、それぞれ攻撃力×9のダメージ（属性倍率なし・結界は有効）。', effects: [{ type: 'damage', amount: 9, ignoreDefense: false }] }
    },
    {
      id: 'hitsujikai', name: '祈りの小さな羊飼い', glyph: '羊', maxHp: 96, element: 'holy', series: 4,
      subTypes: ['人間'],
      leaderSkill: { name: '野辺の見張り', text: '味方全員の最大HPと初期HPを5%上げる（端数切り捨て）。', effects: [{ type: 'maxHp', scope: 'all', percent: 5 }] },
      moves: [
        { name: '羊飼いの杖', atk: 10, heal: 0 },
        { name: '野の祈り', atk: 0, heal: 9 },
        { name: '呼び子の笛', atk: 9, heal: 0 },
        { name: '星を仰ぐ', atk: 0, heal: 7 },
        { name: '羊の群れ押し', atk: 11, heal: 0 },
        { name: '毛布くるみ', atk: 2, heal: 5 },
        { name: '天使の告げ知らせ', atk: 19, heal: 0 },
        { name: '飼い葉桶の安らぎ', atk: 0, heal: 16 },
        { name: '野辺の聖歌', atk: 9, heal: 8 }
      ],
      skill: { name: '羊毛の守り', cd: 4, text: '味方前衛全員に結界を付ける（各自、次に受ける防御可能なダメージ1回を半減）。', effects: [{ type: 'barrier' }] }
    },
    // ---- 自動追加 2026-12-12（第4弾「聖夜の星降り」7日目・最終日。★は無作為 2 1 3 3（残り4体））----
    {
      id: 'yukiusagi', name: '聖夜の雪うさぎ', glyph: '兎', maxHp: 110, element: 'water', series: 4,
      subTypes: ['獣'],
      leaderSkill: { name: '白い毛並み', text: '味方全員の最大HPと初期HPを4%上げる（端数切り捨て）。', effects: [{ type: 'maxHp', scope: 'all', percent: 4 }] },
      moves: [
        { name: '雪原の跳ね蹴り', atk: 14, heal: 0 },
        { name: '雪見のひと休み', atk: 0, heal: 11 },
        { name: '長耳はたき', atk: 13, heal: 0 },
        { name: '白い毛玉突き', atk: 12, heal: 0 },
        { name: '雪穴のぬくもり', atk: 2, heal: 8 },
        { name: '跳ね回り', atk: 14, heal: 0 },
        { name: '月夜の大跳躍', atk: 23, heal: 0 },
        { name: '雪うさぎの寝床', atk: 0, heal: 19 },
        { name: '雪原のかけっこ', atk: 11, heal: 10 }
      ],
      skill: { name: '粉雪けむり', cd: 4, text: '敵前衛全員に、それぞれ攻撃力×10のダメージ（属性倍率なし・結界は有効）。', effects: [{ type: 'damage', amount: 10, ignoreDefense: false }] }
    },
    {
      id: 'fuyukoumori', name: '冬眠のこうもり', glyph: '蝠', maxHp: 94, element: 'dark', series: 4,
      subTypes: ['獣'],
      leaderSkill: { name: '洞窟の群れ', text: '呪闇属性の味方の通常技の攻撃の数字+1（攻撃0の技は除く）。', effects: [{ type: 'atkBonus', scope: 'element', element: 'dark', value: 1 }] },
      moves: [
        { name: '羽ばたき噛みつき', atk: 12, heal: 0 },
        { name: '逆さ吊りの眠り', atk: 0, heal: 7 },
        { name: '超音波', atk: 11, heal: 0 },
        { name: '洞窟の暗がり', atk: 0, heal: 6 },
        { name: '夜空の旋回', atk: 10, heal: 0 },
        { name: '冷たい翼打ち', atk: 9, heal: 0 },
        { name: '冬眠明けの急襲', atk: 20, heal: 0 },
        { name: '洞穴の冬ごもり', atk: 0, heal: 15 },
        { name: '夜明け前の舞', atk: 9, heal: 8 }
      ],
      skill: { name: '群れの羽音', cd: 4, text: '敵前衛全員に、それぞれ攻撃力×9のダメージ（属性倍率なし・結界は有効）。', effects: [{ type: 'damage', amount: 9, ignoreDefense: false }] }
    },
    {
      id: 'yukijoou', name: '白銀の雪の女王', glyph: '霜', maxHp: 146, element: 'water', series: 4,
      subTypes: ['精霊', '王族'],
      leaderSkill: { name: '氷の宮殿', text: '水脈属性の味方の通常技の攻撃の数字+2（攻撃0の技は除く）。', effects: [{ type: 'atkBonus', scope: 'element', element: 'water', value: 2 }] },
      trait: { name: '凍らぬ心臓', text: '根性：1戦に1回、倒れるダメージを受けても HP1 で耐える（HP が2以上のとき）。', effects: [{ type: 'guts' }] },
      moves: [
        { name: '氷柱の王笏', atk: 22, heal: 0 },
        { name: '雪の衣のぬくもり', atk: 0, heal: 13 },
        { name: '氷鏡の破片', atk: 17, heal: 0, fx: { type: 'multi', hits: 3 } },
        { name: '吹雪の号令', atk: 22, heal: 0 },
        { name: '凍てる抱擁', atk: 0, heal: 12 },
        { name: '雪華の結晶', atk: 21, heal: 0 },
        { name: '永久凍土の玉座', atk: 34, heal: 0 },
        { name: '白銀の静寂', atk: 0, heal: 24 },
        { name: '雪の女王の口づけ', atk: 15, heal: 13 }
      ],
      skill: { name: '雪嵐の行進', cd: 4, text: '敵前衛全員に、それぞれ攻撃力×14のダメージ（属性倍率なし・結界は有効）。', effects: [{ type: 'damage', amount: 14, ignoreDefense: false }] }
    },
    {
      id: 'befana', name: '箒乗りのベファーナ', glyph: '箒', maxHp: 140, element: 'dark', series: 4,
      subTypes: ['魔女'],
      leaderSkill: { name: '老魔女の意地', text: '反撃：味方の誰でも、自分がピンチ（HP3割以下）のとき通常技の攻撃2倍。', effects: [{ type: 'counter', mult: 2, under: 30 }] },
      trait: { name: '夜明け前の訪問', text: '先手：戦闘で自分の陣営の最初のターンだけ、通常技の攻撃1.5倍。', effects: [{ type: 'firstStrike', mult: 1.5 }] },
      moves: [
        { name: '箒の一撃', atk: 23, heal: 0 },
        { name: '炭のおまけ', atk: 0, heal: 12 },
        { name: '灰かぶりの呪い', atk: 16, heal: 0, fx: { type: 'poison', value: 3, turns: 3 } },
        { name: '夜空の箒乗り', atk: 22, heal: 0 },
        { name: '甘い飴の包み', atk: 0, heal: 11 },
        { name: '煙突の落とし物', atk: 22, heal: 0 },
        { name: '公現祭の大旋回', atk: 34, heal: 0 },
        { name: '良い子への贈り物', atk: 0, heal: 22 },
        { name: '箒と飴の夜', atk: 16, heal: 12 }
      ],
      skill: { name: '炭袋の雨', cd: 4, text: '敵前衛全員に、それぞれ攻撃力×13のダメージ（属性倍率なし・結界は有効）。', effects: [{ type: 'damage', amount: 13, ignoreDefense: false }] }
    }
  ];

  /* ---------- 経済（ガチャ・ログインボーナス・報酬） ---------- */
  const ECONOMY = {
    startStones: 300,          // はじめたときの石
    starterCount: 6,           // はじめに持っているキャラ数（ランダム）
    starterPool: 8,            // はじめの6体を選ぶ範囲：CHARACTERS の先頭のこの数（最初の8体）
    gachaCost: 100,            // 1回
    gacha10Cost: 900,          // 10回まとめて
    duplicateExp: 300,         // 持っているキャラが出たときの経験値
    kakeraExp: 300,            // かけら1個の経験値（どのキャラにも使える。重なったキャラを「かけらにする」と1個）
    limitBreakCrystals: 5,     // 限界突破に使う結晶の数＝これ×(今の上限÷30)（Lv30→5個、Lv60→10個、Lv90→15個…）
    crystal: {                 // 結晶の手に入り方
      floorWin: 1,             // ダンジョンの階を突破するたび
      clear: 2,                // ダンジョンを踏破（2回目以降）
      firstClear: 5,           // ダンジョンを初めて踏破
      matchFirstWin: 3,        // CPU 対戦（ランク戦）の初勝利
      matchWin: 1              // CPU 対戦の2回目以降の勝利
    },
    // 修練の書（2026-11-14〜）：編成の「レベルアップ」で経験値にする素材。ダンジョンの階の突破・踏破、CPU 対戦の勝利で手に入る
    books: {
      bookS: { name: '修練の書・初級', short: '初級', exp: 200 },
      bookM: { name: '修練の書・中級', short: '中級', exp: 1000 },
      bookL: { name: '修練の書・上級', short: '上級', exp: 4000 }
    },
    // 手に入る数。T＝難しさの段（推奨レベル 1〜9 は 1、10〜19 は 2、20〜29 は 3、30〜 は 4）
    //   ダンジョン：1階の突破で初級 1+T、2階で初級 2+T、3階で中級 T。初踏破で中級 T（T が 3 以上なら上級 1）、2回目以降の踏破で初級 1+T
    //   CPU 対戦：勝利で初級 1+T、初勝利なら加えて中級 1
    loginBonus: [50, 50, 80, 50, 50, 80, 200], // 連続ログイン1〜7日目（8日目からまた1日目）
    pvpWinStones: 20,          // 対人戦の勝利報酬
    pvpLoseStones: 5,          // 対人戦の参加報酬（負け）
    pvpRewardsPerDay: 5        // 対人戦の報酬を受け取れる回数（1日）
  };

  /*
   * ---------- ガチャの種類 ----------
   * 値段はどれも同じ（ECONOMY.gachaCost / gacha10Cost）。element があればその属性のキャラだけが出る。
   * どの種類でも、出るキャラの中では全員同じ確率。
   */
  // シリーズ（弾）：キャラの series（無ければ 1）。弾ごとのガチャは、その弾のキャラだけが出る（2026-11-14〜）
  //   limit：その弾に入れるキャラの数の目安（毎日のキャラ作りは、ここまで来たら止める）
  const SERIES = [
    { id: 1, name: '旅立ちの星泉', gacha: 'all' },
    { id: 2, name: '魂と毒の宴', gacha: 's2', limit: 40 },  // 2026-11-23 に「暁の新星」から改名（利用者の希望）。2026-11-27 に 40 体そろった
    { id: 3, name: '月下の百鬼夜行', gacha: 's3', limit: 40 },
    { id: 4, name: '聖夜の星降り', gacha: 's4', limit: 40 }   // クリスマスの弾（2026-12-06〜・12-25 まで毎晩 6 体）  // 2026-11-28〜
  ];
  const GACHAS = [
    { id: 'all', series: 1, name: '旅立ちの星泉ガチャ', text: '第1弾のキャラが同じ確率で出ます。' },
    { id: 's2', series: 2, name: '魂と毒の宴ガチャ', feature: ['tamakui', 'dokujahime'], art: 's2', text: '第2弾のキャラだけが出ます（その中では全員同じ確率）。主役は★4の虚ろの魂喰らいと腐れ沼の毒蛇姫。'},
    { id: 's3', series: 3, name: '月下の百鬼夜行ガチャ', text: '第3弾のキャラだけが出ます（その中では全員同じ確率）。月夜に集う妖怪たちの弾です。' },
    { id: 's4', series: 4, name: '聖夜の星降りガチャ', feature: ['santa'], text: '第4弾（クリスマスの弾）のキャラだけが出ます（その中では全員同じ確率）。主役は★4のサンタクロース。' }
  ].concat(Object.keys(ELEMENTS).map(el => ({
    id: el, element: el, name: ELEMENTS[el].name + 'ガチャ', text: `${ELEMENTS[el].name}属性のキャラだけが出ます（すべての弾から。その中では全員同じ確率）。`
  })));

  /*
   * ---------- 対戦（CPUチームとの6対6） ----------
   * 上から順に解放（前の相手に1回勝つと次が開く）。enemies=敵チーム6体、level=敵のレベル、leader=敵リーダー
   * exp=勝利時にチーム6体それぞれが得る経験値（敗北は3割）、firstStones=初勝利の石、stones=2回目以降の勝利の石
   */
  const CPU_MATCHES = [
    { id: 'm1', rank: '見習い', name: '森の入口の一団', enemies: ['suiju', 'gyakufu', 'kohaku', 'raimei', 'gessen', 'mukai'], level: 1, leader: 2, exp: 60, firstStones: 100, stones: 10 },
    { id: 'm2', rank: '見習い', name: '苔むす小道の一団', enemies: ['gyakufu', 'suiju', 'mukai', 'ryogen', 'kohaku', 'gessen'], level: 2, enemyLevel: 1, leader: 0, exp: 80, firstStones: 100, stones: 10 },
    { id: 'm3', rank: '一人前', name: '木霊の泉の一団', enemies: ['mukai', 'gessen', 'suiju', 'raimei', 'gyakufu', 'kohaku'], level: 3, leader: 1, exp: 100, firstStones: 120, stones: 15 },
    { id: 'm4', rank: '一人前', name: '迷い路の一団', enemies: ['ryogen', 'kohaku', 'yoiyami', 'suiju', 'gyakufu', 'mukai'], level: 4, enemyLevel: 3, leader: 0, exp: 130, firstStones: 150, stones: 15 },
    { id: 'm5', rank: '腕利き', name: '森の主の一団', enemies: ['kohaku', 'suiju', 'gyakufu', 'gessen', 'ryogen', 'raimei'], level: 6, leader: 0, exp: 180, firstStones: 300, stones: 20 },
    { id: 'm6', rank: '腕利き', name: '塔の一階の一団', enemies: ['yoiyami', 'raimei', 'gessen', 'ryogen', 'mukai', 'kohaku'], level: 7, leader: 0, exp: 220, firstStones: 150, stones: 20 },
    { id: 'm7', rank: '精鋭', name: '月影の回廊の一団', enemies: ['gessen', 'yoiyami', 'raimei', 'suiju', 'ryogen', 'mukai'], level: 9, leader: 0, exp: 260, firstStones: 180, stones: 25 },
    { id: 'm8', rank: '精鋭', name: '雷鳴の間の一団', enemies: ['raimei', 'ryogen', 'yoiyami', 'kohaku', 'gessen', 'gyakufu'], level: 11, leader: 0, exp: 300, firstStones: 200, stones: 25 },
    { id: 'm9', rank: '達人', name: '虚空の書庫の一団', enemies: ['yoiyami', 'mukai', 'ryogen', 'raimei', 'kohaku', 'suiju'], level: 13, enemyLevel: 12, leader: 3, exp: 350, firstStones: 250, stones: 30 },
    { id: 'm10', rank: '達人', name: '宵闇の頂の一団', enemies: ['yoiyami', 'ryogen', 'raimei', 'gessen', 'kohaku', 'mukai'], level: 16, leader: 4, exp: 400, firstStones: 500, stones: 40 }
  ];

  /*
   * ---------- ダンジョンの敵（ボス） ----------
   * ガチャやチームには出てこない、ダンジョン専用のキャラ。1体で6人のチームと戦う。
   * 形式はキャラクターと同じ（moves は出目1〜6の順、skill は固有スキル）。
   */
  const BOSSES = [
    // 翠の迷い森
    { id: 'b-goblin', name: '苔ゴブリン', glyph: '苔', maxHp: 139, element: 'nature', subTypes: ['クリーチャー', '小鬼'], rank: '雑魚',
      moves: [{ name: 'こん棒', atk: 13, heal: 0 }, { name: 'ひっかき', atk: 10, heal: 0 }, { name: '苔をかじる', atk: 0, heal: 8 }, { name: '体当たり', atk: 17, heal: 0 }, { name: '石つぶて', atk: 12, heal: 0 }, { name: 'めった打ち', atk: 20, heal: 0 }],
      skill: { name: '仲間を呼ぶ声', cd: 4, text: '敵前衛全員に、それぞれ攻撃力×7のダメージ（属性倍率なし・結界は有効）。', effects: [{ type: 'damage', amount: 7 }] } },
    { id: 'b-boar', name: '棘甲の大猪', glyph: '猪', maxHp: 268, element: 'nature', subTypes: ['クリーチャー', '剛力'], rank: '中ボス',
      moves: [{ name: '突進', atk: 22, heal: 0 }, { name: '牙の一撃', atk: 18, heal: 0 }, { name: '泥浴び', atk: 0, heal: 12 }, { name: '棘の背', atk: 19, heal: 0 }, { name: '踏みならし', atk: 16, heal: 0 }, { name: '猛突進', atk: 31, heal: 0 }],
      skill: { name: '怒りの咆哮', cd: 4, text: 'このターンに使う通常技の攻撃を2倍にする。', effects: [{ type: 'atkMultiplier', value: 2 }] } },
    { id: 'b-elder', name: '森の主・古樹ガルム', glyph: '樹', maxHp: 370, element: 'nature', subTypes: ['守護者', '古樹'], rank: '大ボス',
      moves: [{ name: '根の鞭', atk: 29, heal: 0 }, { name: '枝の槍', atk: 37, heal: 0 }, { name: '大地の恵み', atk: 0, heal: 20 }, { name: '木の葉嵐', atk: 32, heal: 0 }, { name: '樹液の盾', atk: 17, heal: 10 }, { name: '大樹の怒り', atk: 49, heal: 0 }],
      skill: { name: '古樹の結界', cd: 4, text: '自分に結界を付ける（次に受ける防御可能なダメージ1回を半減）。', effects: [{ type: 'barrier' }] } },
    // 霧の海底神殿
    { id: 'b-jelly', name: '霧クラゲ', glyph: '海', maxHp: 170, element: 'water', subTypes: ['クリーチャー'], rank: '雑魚',
      moves: [{ name: 'しびれ触手', atk: 17, heal: 0 }, { name: '泡はじけ', atk: 14, heal: 0 }, { name: 'ただよう', atk: 0, heal: 9 }, { name: '霧の毒', atk: 20, heal: 0 }, { name: '水鉄砲', atk: 15, heal: 0 }, { name: '大放電', atk: 26, heal: 0 }],
      skill: { name: '霧の放電', cd: 4, text: '敵前衛全員に、それぞれ攻撃力×10のダメージ（属性倍率なし・結界は有効）。', effects: [{ type: 'damage', amount: 10 }] } },
    { id: 'b-serpent', name: '渦潮の大海蛇', glyph: '蛇', maxHp: 320, element: 'water', subTypes: ['クリーチャー', '竜'], rank: '中ボス',
      moves: [{ name: '締めつけ', atk: 25, heal: 0 }, { name: '水流ブレス', atk: 29, heal: 0 }, { name: '脱皮', atk: 0, heal: 15 }, { name: '尾の一撃', atk: 22, heal: 0 }, { name: '渦潮', atk: 18, heal: 5 }, { name: '大津波', atk: 40, heal: 0 }],
      skill: { name: '渦の守り', cd: 4, text: '自分を回復力×30回復する。', effects: [{ type: 'heal', amount: 30 }] } },
    { id: 'b-nagi', name: '深淵の海神ナギ', glyph: '凪', maxHp: 460, element: 'water', subTypes: ['神', '王族'], rank: '大ボス',
      moves: [{ name: '深海の槍', atk: 34, heal: 0 }, { name: '潮騒', atk: 27, heal: 5 }, { name: '凪の祈り', atk: 0, heal: 22 }, { name: '大渦', atk: 38, heal: 0 }, { name: '冷たい霧', atk: 23, heal: 0 }, { name: '海神の怒り', atk: 53, heal: 0 }],
      skill: { name: '深淵の波動', cd: 4, text: '敵前衛全員に、それぞれ攻撃力×18のダメージ（防御と属性を無視）。', effects: [{ type: 'damage', amount: 18, ignoreDefense: true }] } },
    // 宵闇の塔
    { id: 'b-imp', name: '影の使い魔', glyph: '影', maxHp: 188, element: 'dark', subTypes: ['クリーチャー', '魔術師'], rank: '雑魚',
      moves: [{ name: '影の爪', atk: 19, heal: 0 }, { name: '闇の玉', atk: 15, heal: 0 }, { name: '影に潜む', atk: 0, heal: 10 }, { name: '呪いの針', atk: 24, heal: 0 }, { name: 'いたずら', atk: 10, heal: 3 }, { name: '影の嵐', atk: 29, heal: 0 }],
      skill: { name: '影分身', cd: 3, text: '確定した数字を1回振り直す。', effects: [{ type: 'reroll' }] } },
    { id: 'b-witch', name: '月喰いの魔女', glyph: '魔', maxHp: 367, element: 'dark', subTypes: ['魔術師', '哲学者'], rank: '中ボス',
      moves: [{ name: '月蝕の矢', atk: 31, heal: 0 }, { name: '黒い呪文', atk: 25, heal: 0 }, { name: '生命吸収', atk: 18, heal: 9 }, { name: '星くず', atk: 24, heal: 0 }, { name: '魔力の泉', atk: 0, heal: 15 }, { name: '月喰い', atk: 45, heal: 0 }],
      skill: { name: '虚無の詠唱', cd: 4, text: '敵前衛全員に、それぞれ攻撃力×21のダメージ（防御と属性を無視）。', effects: [{ type: 'damage', amount: 21, ignoreDefense: true }] } },
    { id: 'b-maou', name: '星喰いの魔王', glyph: '王', maxHp: 535, element: 'dark', subTypes: ['王族', '魔術師'], rank: '大ボス',
      moves: [{ name: '魔王の剣', atk: 34, heal: 0 }, { name: '暗黒波', atk: 28, heal: 0 }, { name: '闇の玉座', atk: 0, heal: 23 }, { name: '星喰らい', atk: 37, heal: 0 }, { name: '絶望の霧', atk: 19, heal: 6 }, { name: '終焉の一撃', atk: 50, heal: 0 }],
      skill: { name: '魔王の覚醒', cd: 4, text: 'このターンに使う通常技の攻撃を2倍にする。', effects: [{ type: 'atkMultiplier', value: 2 }] } },
    // 紅蓮の火山洞（2026-10-30 自動追加）
    { id: 'b-salamander', name: '火蜥蜴', glyph: '蜥', maxHp: 207, element: 'fire', subTypes: ['クリーチャー', '火竜の子'], rank: '雑魚',
      moves: [{ name: '火の息', atk: 25, heal: 0 }, { name: '尻尾払い', atk: 19, heal: 0 }, { name: '岩陰で休む', atk: 0, heal: 11 }, { name: '火炎弾', atk: 28, heal: 0 }, { name: '噛みつき', atk: 15, heal: 3 }, { name: '溶岩流', atk: 35, heal: 0 }],
      skill: { name: '火の粉の雨', cd: 4, text: '敵前衛全員に、それぞれ攻撃力×13のダメージ（属性倍率なし・結界は有効）。', effects: [{ type: 'damage', amount: 13 }] } },
    { id: 'b-golem', name: '溶岩ゴーレム', glyph: '岩', maxHp: 405, element: 'fire', subTypes: ['守護者', '剛力'], rank: '中ボス',
      moves: [{ name: '溶岩の拳', atk: 38, heal: 0 }, { name: '岩なだれ', atk: 30, heal: 0 }, { name: '冷えて固まる', atk: 0, heal: 16 }, { name: '地響き', atk: 28, heal: 0 }, { name: '火山弾', atk: 24, heal: 5 }, { name: '大噴火', atk: 56, heal: 0 }],
      skill: { name: '溶岩の鎧', cd: 4, text: '自分に結界を付ける（次に受ける防御可能なダメージ1回を半減）。', effects: [{ type: 'barrier' }] } },
    { id: 'b-dragon', name: '炎竜ヴァルグ', glyph: '竜', maxHp: 503, element: 'fire', subTypes: ['竜', '王族'], rank: '大ボス',
      moves: [{ name: '竜の爪', atk: 38, heal: 0 }, { name: '灼熱の吐息', atk: 31, heal: 0 }, { name: '鱗の再生', atk: 0, heal: 20 }, { name: '炎の翼', atk: 41, heal: 0 }, { name: '焦土', atk: 23, heal: 5 }, { name: '終末の業火', atk: 57, heal: 0 }],
      skill: { name: '業火の息吹', cd: 4, text: '敵前衛全員に、それぞれ攻撃力×25のダメージ（防御と属性を無視）。', effects: [{ type: 'damage', amount: 25, ignoreDefense: true }] } },
    // 白亜の天空神殿（2026-11-06）
    { id: 'b-cherub', name: '迷い羽の天使見習い', glyph: '羽', maxHp: 267, element: 'holy', subTypes: ['天使'], rank: '雑魚',
      moves: [{ name: '光の小矢', atk: 23, heal: 0 }, { name: '翼打ち', atk: 19, heal: 0 }, { name: '雲の上で休む', atk: 0, heal: 12 }, { name: '聖光弾', atk: 27, heal: 0 }, { name: 'つつき', atk: 14, heal: 3 }, { name: '天の雷', atk: 32, heal: 0 }],
      skill: { name: '聖なる光雨', cd: 4, text: '敵前衛全員に、それぞれ攻撃力×18のダメージ（属性倍率なし・結界は有効）。', effects: [{ type: 'damage', amount: 18 }] } },
    { id: 'b-paladin', name: '神殿の石像騎士', glyph: '像', maxHp: 427, element: 'holy', subTypes: ['守護者', '騎士'], rank: '中ボス',
      moves: [{ name: '聖剣の一撃', atk: 35, heal: 0 }, { name: '大盾の突進', atk: 29, heal: 0 }, { name: '石の祈り', atk: 0, heal: 17 }, { name: '光の槍', atk: 27, heal: 0 }, { name: '守りの構え', atk: 22, heal: 5 }, { name: '天罰の剣', atk: 49, heal: 0 }],
      skill: { name: '聖盾の加護', cd: 4, text: '自分に結界を付ける（次に受ける防御可能なダメージ1回を半減）。', effects: [{ type: 'barrier' }] } },
    { id: 'b-seraph', name: '熾天使ルミエル', glyph: '光', maxHp: 534, element: 'holy', subTypes: ['天使', '王族'], rank: '大ボス',
      moves: [{ name: '熾光の剣', atk: 35, heal: 0 }, { name: '審判の光', atk: 29, heal: 0 }, { name: '六翼の癒し', atk: 0, heal: 21 }, { name: '六翼の嵐', atk: 38, heal: 0 }, { name: '浄化の焔', atk: 21, heal: 5 }, { name: '終焉の福音', atk: 51, heal: 0 }],
      skill: { name: '天上の裁き', cd: 4, text: '敵前衛全員に、それぞれ攻撃力×33のダメージ（防御と属性を無視）。', effects: [{ type: 'damage', amount: 33, ignoreDefense: true }] } },
    // 亡霊の古城（2026-11-07）
    { id: 'b-wisp', name: 'さまよう鬼火', glyph: '燐', maxHp: 263, element: 'dark', subTypes: ['亡霊'], rank: '雑魚',
      moves: [{ name: '青い火の粉', atk: 21, heal: 0 }, { name: 'すり抜け', atk: 18, heal: 0 }, { name: '墓石に宿る', atk: 0, heal: 13 }, { name: '冷たい炎', atk: 27, heal: 0 }, { name: 'まとわりつく', atk: 13, heal: 4 }, { name: '燐光の渦', atk: 30, heal: 0 }],
      skill: { name: '鬼火の群れ', cd: 4, text: '敵前衛全員に、それぞれ攻撃力×18のダメージ（属性倍率なし・結界は有効）。', effects: [{ type: 'damage', amount: 18 }] } },
    { id: 'b-armor', name: '呪われた黒甲冑', glyph: '鎧', maxHp: 446, element: 'dark', subTypes: ['亡霊', '騎士'], rank: '中ボス',
      moves: [{ name: '錆びた大剣', atk: 34, heal: 0 }, { name: '鉄靴の蹴り', atk: 27, heal: 0 }, { name: '怨念の修復', atk: 0, heal: 17 }, { name: '黒鉄の槌', atk: 26, heal: 0 }, { name: '盾で押す', atk: 20, heal: 5 }, { name: '処刑の一閃', atk: 48, heal: 0 }],
      skill: { name: '呪鎧の構え', cd: 4, text: '自分に結界を付ける（次に受ける防御可能なダメージ1回を半減）。', effects: [{ type: 'barrier' }] } },
    { id: 'b-lich', name: '不死王ネクロス', glyph: '骸', maxHp: 538, element: 'dark', subTypes: ['亡霊', '王族'], rank: '大ボス',
      moves: [{ name: '死霊の杖', atk: 32, heal: 0 }, { name: '骨の槍', atk: 30, heal: 0 }, { name: '魂を喰らう', atk: 15, heal: 12 }, { name: '冥府の炎', atk: 37, heal: 0 }, { name: '命の吸い取り', atk: 21, heal: 6 }, { name: '永遠の眠り', atk: 51, heal: 0 }],
      skill: { name: '死者の行進', cd: 4, text: '敵前衛全員に、それぞれ攻撃力×30のダメージ（防御と属性を無視）。', effects: [{ type: 'damage', amount: 30, ignoreDefense: true }] } },
    // 蒼氷の大氷河（2026-11-08）
    { id: 'b-icicle', name: 'つららの小妖精', glyph: '氷', maxHp: 276, element: 'water', subTypes: ['妖精'], rank: '雑魚',
      moves: [{ name: '氷のつぶて', atk: 22, heal: 0 }, { name: 'こごえる息', atk: 19, heal: 0 }, { name: '雪にもぐる', atk: 0, heal: 13 }, { name: 'つらら落とし', atk: 28, heal: 0 }, { name: '霜のいたずら', atk: 14, heal: 4 }, { name: '吹雪の舞', atk: 32, heal: 0 }],
      skill: { name: '細雪の嵐', cd: 4, text: '敵前衛全員に、それぞれ攻撃力×18のダメージ（属性倍率なし・結界は有効）。', effects: [{ type: 'damage', amount: 18 }] } },
    { id: 'b-icebear', name: '氷河の大白熊', glyph: '熊', maxHp: 470, element: 'water', subTypes: ['クリーチャー', '剛力'], rank: '中ボス',
      moves: [{ name: '氷爪の一撃', atk: 35, heal: 0 }, { name: '体当たり氷塊', atk: 28, heal: 0 }, { name: '雪で傷を冷やす', atk: 0, heal: 18 }, { name: '凍てつく咆哮', atk: 27, heal: 0 }, { name: '分厚い毛皮', atk: 21, heal: 5 }, { name: '氷山砕き', atk: 51, heal: 0 }],
      skill: { name: '白銀の毛皮', cd: 4, text: '自分に結界を付ける（次に受ける防御可能なダメージ1回を半減）。', effects: [{ type: 'barrier' }] } },
    { id: 'b-icequeen', name: '氷の女王セルシア', glyph: '雪', maxHp: 564, element: 'water', subTypes: ['王族', '魔術師'], rank: '大ボス',
      moves: [{ name: '氷晶の剣', atk: 33, heal: 0 }, { name: '霜の槍', atk: 31, heal: 0 }, { name: '氷の玉座', atk: 0, heal: 22 }, { name: '絶対零度', atk: 39, heal: 0 }, { name: '雪華の舞', atk: 22, heal: 6 }, { name: '永久凍土', atk: 53, heal: 0 }],
      skill: { name: '白き終焉', cd: 4, text: '敵前衛全員に、それぞれ攻撃力×31のダメージ（防御と属性を無視）。', effects: [{ type: 'damage', amount: 31, ignoreDefense: true }] } },
    // 毒霧の大湿原（2026-11-09）
    { id: 'b-bogfrog', name: 'ぬかるみの大蛙', glyph: '蛙', maxHp: 265, element: 'nature', subTypes: ['クリーチャー'], rank: '雑魚',
      moves: [{ name: '舌の一撃', atk: 21, heal: 0 }, { name: '泥はね', atk: 17, heal: 0 }, { name: '沼にひたる', atk: 0, heal: 14 }, { name: '毒の唾', atk: 18, heal: 0, fx: { type: 'poison', value: 3, turns: 3 } }, { name: 'のしかかり跳び', atk: 14, heal: 4 }, { name: '大跳躍', atk: 30, heal: 0 }],
      skill: { name: '毒沼の泡', cd: 4, text: '敵前衛全員に、それぞれ攻撃力×16のダメージ（属性倍率なし・結界は有効）。', effects: [{ type: 'damage', amount: 16 }] } },
    { id: 'b-mantis', name: '翠刃の大蟷螂', glyph: '鎌', maxHp: 447, element: 'nature', subTypes: ['クリーチャー', '剣士'], rank: '中ボス',
      moves: [{ name: '大鎌の一閃', atk: 33, heal: 0 }, { name: '鎌の連撃', atk: 27, heal: 0, fx: { type: 'multi', hits: 3 } }, { name: '葉陰に潜む', atk: 0, heal: 18 }, { name: '刈り取り', atk: 26, heal: 0 }, { name: '構え直し', atk: 19, heal: 5 }, { name: '断ち切りの鎌', atk: 48, heal: 0 }],
      skill: { name: '翠刃の構え', cd: 4, text: 'このターンに使う通常技の攻撃を1.5倍にする。', effects: [{ type: 'atkMultiplier', value: 1.5 }] } },
    { id: 'b-hydra', name: '沼の主ヒュドラ', glyph: '蛇', maxHp: 539, element: 'nature', subTypes: ['竜', '王族'], rank: '大ボス',
      moves: [{ name: '三つ首の噛みつき', atk: 31, heal: 0, fx: { type: 'multi', hits: 3 } }, { name: '毒霧の息', atk: 27, heal: 0, fx: { type: 'poison', value: 3, turns: 3 } }, { name: '首の再生', atk: 0, heal: 24 }, { name: '尾の薙ぎ払い', atk: 37, heal: 0 }, { name: '沼の生命', atk: 21, heal: 6, fx: { type: 'drain', percent: 30 } }, { name: '大湿原の怒り', atk: 50, heal: 0 }],
      skill: { name: '腐蝕の大毒霧', cd: 4, text: '敵前衛全員に、それぞれ攻撃力×27のダメージ（防御と属性を無視）。', effects: [{ type: 'damage', amount: 27, ignoreDefense: true }] } },
    // 灼砂の王墓（2026-11-10）
    { id: 'b-scorpion', name: '灼砂の大サソリ', glyph: '蠍', maxHp: 259, element: 'fire', subTypes: ['クリーチャー'], rank: '雑魚',
      moves: [{ name: 'はさみ打ち', atk: 20, heal: 0 }, { name: '砂かけ', atk: 17, heal: 0 }, { name: '砂にもぐる', atk: 0, heal: 14 }, { name: '毒針', atk: 18, heal: 0, fx: { type: 'poison', value: 3, turns: 3 } }, { name: '尾の払い', atk: 14, heal: 4 }, { name: '灼熱の一刺し', atk: 30, heal: 0 }],
      skill: { name: '熱砂の嵐', cd: 4, text: '敵前衛全員に、それぞれ攻撃力×16のダメージ（属性倍率なし・結界は有効）。', effects: [{ type: 'damage', amount: 16 }] } },
    { id: 'b-sphinx', name: '炎眼のスフィンクス', glyph: '獅', maxHp: 435, element: 'fire', subTypes: ['守護者', '獣'], rank: '中ボス',
      moves: [{ name: '獅子の爪', atk: 32, heal: 0 }, { name: '謎かけの眼光', atk: 24, heal: 0, fx: { type: 'weaken', stat: 'atk', percent: 25, turns: 2 } }, { name: '砂の守り', atk: 0, heal: 19 }, { name: '翼の烈風', atk: 26, heal: 0 }, { name: '石の構え', atk: 19, heal: 5 }, { name: '炎眼の咆哮', atk: 47, heal: 0 }],
      skill: { name: '王墓の封印', cd: 4, text: '自分に結界を付ける（次に受ける防御可能なダメージ1回を半減）。', effects: [{ type: 'barrier' }] } },
    { id: 'b-pharaoh', name: '灼陽王ネフェルカ', glyph: '陽', maxHp: 527, element: 'fire', subTypes: ['王族', '亡霊'], rank: '大ボス',
      moves: [{ name: '黄金の王笏', atk: 33, heal: 0 }, { name: '太陽の連弾', atk: 30, heal: 0, fx: { type: 'multi', hits: 3 } }, { name: '不死の包帯', atk: 0, heal: 25 }, { name: '灼光の裁き', atk: 38, heal: 0 }, { name: '王の生気', atk: 21, heal: 6, fx: { type: 'drain', percent: 30 } }, { name: '日輪の怒り', atk: 52, heal: 0 }],
      skill: { name: '灼陽の大審判', cd: 4, text: '敵前衛全員に、それぞれ攻撃力×27のダメージ（防御と属性を無視）。', effects: [{ type: 'damage', amount: 27, ignoreDefense: true }] } },
    // 雷鳴の霊峰（2026-11-11）
    { id: 'b-swallow', name: '雷つばめ', glyph: '燕', maxHp: 259, element: 'holy', subTypes: ['クリーチャー', '鳥'], rank: '雑魚',
      moves: [{ name: '電光のくちばし', atk: 21, heal: 0 }, { name: '稲妻急降下', atk: 17, heal: 0 }, { name: '雲間で休む', atk: 0, heal: 14 }, { name: 'しびれ羽', atk: 18, heal: 0, fx: { type: 'weaken', stat: 'atk', percent: 25, turns: 2 } }, { name: 'つばめ返し', atk: 14, heal: 4 }, { name: '雷光一閃', atk: 30, heal: 0 }],
      skill: { name: '群れ稲光', cd: 4, text: '敵前衛全員に、それぞれ攻撃力×16のダメージ（属性倍率なし・結界は有効）。', effects: [{ type: 'damage', amount: 16 }] } },
    { id: 'b-raikoki', name: '雷鼓の鬼', glyph: '鼓', maxHp: 440, element: 'holy', subTypes: ['鬼', '剛力'], rank: '中ボス',
      moves: [{ name: '金棒の一撃', atk: 32, heal: 0 }, { name: '雷鼓の乱れ打ち', atk: 27, heal: 0, fx: { type: 'multi', hits: 3 } }, { name: '雲上の瞑想', atk: 0, heal: 19 }, { name: '稲光の拳', atk: 26, heal: 0 }, { name: '鬼の踏ん張り', atk: 19, heal: 5 }, { name: '轟雷の大太鼓', atk: 47, heal: 0 }],
      skill: { name: '怒りの連打', cd: 4, text: 'このターンに使う通常技の攻撃を1.5倍にする。', effects: [{ type: 'atkMultiplier', value: 1.5 }] } },
    { id: 'b-raiga', name: '天雷の神獣ライガ', glyph: '獣', maxHp: 505, element: 'holy', subTypes: ['神獣', '王族'], rank: '大ボス',
      moves: [{ name: '雷爪の一閃', atk: 33, heal: 0 }, { name: '落雷の連撃', atk: 30, heal: 0, fx: { type: 'multi', hits: 3 } }, { name: '雷光の結界', atk: 0, heal: 22, fx: { type: 'guard' } }, { name: '霹靂の牙', atk: 38, heal: 0 }, { name: '手負いの雷撃', atk: 24, heal: 0, fx: { type: 'pinch', mult: 2, under: 30 } }, { name: '天地鳴動', atk: 52, heal: 0 }],
      skill: { name: '万雷の裁き', cd: 4, text: '敵前衛全員に、それぞれ攻撃力×27のダメージ（防御と属性を無視）。', effects: [{ type: 'damage', amount: 27, ignoreDefense: true }] } },
    // 蝕月の宮殿（2026-11-12・1 周目のおわり）
    { id: 'b-moth', name: '月喰い蛾', glyph: '蛾', maxHp: 268, element: 'dark', subTypes: ['クリーチャー', '虫'], rank: '雑魚',
      moves: [{ name: '黒い羽ばたき', atk: 21, heal: 0 }, { name: '鱗粉まき', atk: 17, heal: 0 }, { name: '月影で眠る', atk: 0, heal: 14 }, { name: '鱗粉吸い', atk: 19, heal: 0, fx: { type: 'drain', percent: 30 } }, { name: 'まとわり羽', atk: 14, heal: 4 }, { name: '闇夜の乱舞', atk: 31, heal: 0 }],
      skill: { name: '眠りの鱗粉', cd: 4, text: '敵前衛全員に、それぞれ攻撃力×17のダメージ（属性倍率なし・結界は有効）。', effects: [{ type: 'damage', amount: 17 }] } },
    { id: 'b-gargoyle', name: '夜石のガーゴイル', glyph: '番', maxHp: 455, element: 'dark', subTypes: ['守護者', '魔物'], rank: '中ボス',
      moves: [{ name: '石爪の一撃', atk: 33, heal: 0 }, { name: '急降下の体当たり', atk: 28, heal: 0 }, { name: '石に戻る', atk: 0, heal: 14, fx: { type: 'guard' } }, { name: '翼の打ち下ろし', atk: 27, heal: 0 }, { name: '尖塔に留まる', atk: 19, heal: 5 }, { name: '夜空の落石', atk: 49, heal: 0 }],
      skill: { name: '宮殿の番人', cd: 4, text: '自分に結界を付ける（次に受ける防御可能なダメージ1回を半減）。', effects: [{ type: 'barrier' }] } },
    { id: 'b-noctia', name: '蝕月の女帝ノクティア', glyph: '蝕', maxHp: 545, element: 'dark', subTypes: ['王族', '魔術師'], rank: '大ボス',
      moves: [{ name: '新月の大鎌', atk: 33, heal: 0 }, { name: '欠けゆく月光', atk: 29, heal: 0, fx: { type: 'multi', hits: 3 } }, { name: '満ちる月の癒し', atk: 0, heal: 25 }, { name: '影縫いの呪い', atk: 24, heal: 0, fx: { type: 'weaken', stat: 'heal', percent: 25, turns: 2 } }, { name: '夜の生気', atk: 20, heal: 6, fx: { type: 'drain', percent: 30 } }, { name: '皆既の帳', atk: 53, heal: 0 }],
      skill: { name: '永夜の蝕', cd: 4, text: '敵前衛全員に、それぞれ攻撃力×26のダメージ（防御と属性を無視）。', effects: [{ type: 'damage', amount: 26, ignoreDefense: true }] } },
    // 潮騒の入り江（2026-11-13・2 周目のはじまり）
    { id: 'b-crab', name: '浜辺の小ガニ', glyph: '蟹', maxHp: 139, element: 'water', subTypes: ['クリーチャー'], rank: '雑魚',
      moves: [{ name: 'はさみ挟み', atk: 13, heal: 0 }, { name: '横歩き突撃', atk: 10, heal: 0 }, { name: '砂に隠れる', atk: 0, heal: 8 }, { name: '泡ふき', atk: 17, heal: 0 }, { name: '貝がら飛ばし', atk: 12, heal: 0 }, { name: '大ばさみ', atk: 20, heal: 0 }],
      skill: { name: '潮だまりの群れ', cd: 4, text: '敵前衛全員に、それぞれ攻撃力×7のダメージ（属性倍率なし・結界は有効）。', effects: [{ type: 'damage', amount: 7 }] } },
    { id: 'b-octopus', name: '岩場の大ダコ', glyph: '蛸', maxHp: 268, element: 'water', subTypes: ['クリーチャー', '海の獣'], rank: '中ボス',
      moves: [{ name: '足の巻きつき', atk: 22, heal: 0 }, { name: '八本足の連打', atk: 16, heal: 0, fx: { type: 'multi', hits: 3 } }, { name: 'たこつぼに潜る', atk: 0, heal: 12 }, { name: '墨はき', atk: 19, heal: 0 }, { name: '吸盤の一撃', atk: 16, heal: 0 }, { name: '大渦の締めつけ', atk: 31, heal: 0 }],
      skill: { name: '墨の煙幕', cd: 4, text: '自分に結界を付ける（次に受ける防御可能なダメージ1回を半減）。', effects: [{ type: 'barrier' }] } },
    { id: 'b-turtle', name: '入り江の主・千年亀', glyph: '亀', maxHp: 335, element: 'water', subTypes: ['守護者', '海の獣'], rank: '大ボス',
      moves: [{ name: '甲羅の体当たり', atk: 29, heal: 0 }, { name: '大波よび', atk: 37, heal: 0 }, { name: '潮の恵み', atk: 0, heal: 20 }, { name: '水しぶき砲', atk: 32, heal: 0 }, { name: '甲羅にこもる', atk: 17, heal: 10 }, { name: '千年の大津波', atk: 49, heal: 0 }],
      skill: { name: '満ち潮の怒り', cd: 4, text: 'このターンに使う通常技の攻撃を1.5倍にする。', effects: [{ type: 'atkMultiplier', value: 1.5 }] } }
  ];

  /*
   * ---------- ダンジョン（3階層：雑魚 → 中ボス → 大ボス） ----------
   * 6人のチームで、1体ずつ3回戦う。HPと戦闘不能は次の階層に引き継ぐ（階層の間に生存キャラが少し回復）。
   * floors: boss=敵（BOSSES の id）、level=敵のレベル、exp=勝利時にチーム6体それぞれが得る経験値
   * clearStones=大ボスまで倒したときの石（初回は firstClearStones）、requires=解放条件（そのダンジョンを踏破）
   */
  const DUNGEON_RULES = {
    healBetweenFloorsPercent: 20, // 階層の間に、生存キャラが最大HPの何%回復するか
    loseExpPercent: 30            // 負けた階層でもらえる経験値（%）
  };
  const DUNGEONS = [
    { id: 'forest', name: '翠の迷い森', text: '木々がささやく、はじまりの森。', recommend: 'Lv1〜', requires: null, firstClearStones: 300, clearStones: 40,
      floors: [{ boss: 'b-goblin', level: 1, exp: 50 }, { boss: 'b-boar', level: 2, exp: 80 }, { boss: 'b-elder', level: 5, exp: 140 }] },
    { id: 'sea', name: '霧の海底神殿', text: '霧に沈んだ、海神をまつる神殿。', recommend: 'Lv5〜', requires: 'forest', firstClearStones: 400, clearStones: 60,
      floors: [{ boss: 'b-jelly', level: 6, exp: 120 }, { boss: 'b-serpent', level: 7, exp: 180 }, { boss: 'b-nagi', level: 8, exp: 280 }] },
    { id: 'tower', name: '宵闇の塔', text: '星を喰らう魔王が棲む、夜の塔。', recommend: 'Lv10〜', requires: 'sea', firstClearStones: 600, clearStones: 80,
      floors: [{ boss: 'b-imp', level: 9, exp: 220 }, { boss: 'b-witch', level: 10, exp: 320 }, { boss: 'b-maou', level: 11, exp: 450 }] },
    { id: 'volcano', name: '紅蓮の火山洞', text: '溶岩が流れる、炎竜の眠る洞窟。', recommend: 'Lv13〜', requires: 'tower', firstClearStones: 650, clearStones: 90,
      floors: [{ boss: 'b-salamander', level: 12, exp: 260 }, { boss: 'b-golem', level: 13, exp: 380 }, { boss: 'b-dragon', level: 14, exp: 520 }] },
    { id: 'skytemple', name: '白亜の天空神殿', text: '雲の上に浮かぶ、天使たちの神殿。', recommend: 'Lv16〜', requires: 'volcano', firstClearStones: 700, clearStones: 100,
      floors: [{ boss: 'b-cherub', level: 15, exp: 300 }, { boss: 'b-paladin', level: 16, exp: 420 }, { boss: 'b-seraph', level: 17, exp: 580 }] },
    { id: 'ghostkeep', name: '亡霊の古城', text: '霧の谷に沈む、死者たちの城。', recommend: 'Lv16〜', requires: 'volcano', firstClearStones: 700, clearStones: 100,
      floors: [{ boss: 'b-wisp', level: 15, exp: 300 }, { boss: 'b-armor', level: 16, exp: 420 }, { boss: 'b-lich', level: 17, exp: 580 }] },
    { id: 'glacier', name: '蒼氷の大氷河', text: '分かれ道の先で一つになる、凍てつく氷の大地。', recommend: 'Lv20〜', requires: ['skytemple', 'ghostkeep'], firstClearStones: 800, clearStones: 110,
      floors: [{ boss: 'b-icicle', level: 19, exp: 340 }, { boss: 'b-icebear', level: 20, exp: 480 }, { boss: 'b-icequeen', level: 21, exp: 660 }] },
    { id: 'marsh', name: '毒霧の大湿原', text: '毒の霧が立ちこめる、底なしの沼地。', recommend: 'Lv24〜', requires: 'glacier', firstClearStones: 900, clearStones: 120,
      floors: [{ boss: 'b-bogfrog', level: 23, exp: 380 }, { boss: 'b-mantis', level: 24, exp: 530 }, { boss: 'b-hydra', level: 25, exp: 730 }] },
    { id: 'tomb', name: '灼砂の王墓', text: '熱砂に眠る、太陽王の古い墓所。', recommend: 'Lv27〜', requires: 'marsh', firstClearStones: 950, clearStones: 130,
      floors: [{ boss: 'b-scorpion', level: 26, exp: 410 }, { boss: 'b-sphinx', level: 27, exp: 570 }, { boss: 'b-pharaoh', level: 28, exp: 790 }] },
    { id: 'thunderpeak', name: '雷鳴の霊峰', text: '稲妻が絶えず落ちる、雲の上の霊峰。', recommend: 'Lv27〜', requires: 'marsh', firstClearStones: 950, clearStones: 130,
      floors: [{ boss: 'b-swallow', level: 26, exp: 410 }, { boss: 'b-raikoki', level: 27, exp: 570 }, { boss: 'b-raiga', level: 28, exp: 790 }] },
    { id: 'eclipse', name: '蝕月の宮殿', text: '分かれ道の先で一つになる、月が欠けたまま昇らない夜の宮殿。', recommend: 'Lv30〜', requires: ['tomb', 'thunderpeak'], firstClearStones: 1000, clearStones: 140,
      floors: [{ boss: 'b-moth', level: 29, exp: 440 }, { boss: 'b-gargoyle', level: 30, exp: 610 }, { boss: 'b-noctia', level: 31, exp: 850 }] },
    { id: 'cove', name: '潮騒の入り江', text: '波の音がひびく、岩場と砂浜の入り江。', recommend: 'Lv1〜', requires: 'forest', firstClearStones: 300, clearStones: 40,
      floors: [{ boss: 'b-crab', level: 1, exp: 50 }, { boss: 'b-octopus', level: 2, exp: 80 }, { boss: 'b-turtle', level: 5, exp: 140 }] }
  ];

  const Data = { CONFIG, ELEMENTS, ELEMENT_ADVANTAGE, RANKS, CHARACTERS, ECONOMY, SERIES, GACHAS, CPU_MATCHES, BOSSES, DUNGEON_RULES, DUNGEONS };

  if (typeof module === 'object' && module.exports) module.exports = Data;
  else global.RikuyouData = Data;
})(typeof globalThis !== 'undefined' ? globalThis : this);
