/*
 * 六耀の決闘 — 戦闘ロジック（画面処理に依存しない）
 * 6体編成・前衛3体／後衛3体。通常技の攻撃は敵の生存前衛全員、回復は味方の生存前衛全員に、それぞれ全量が入る。
 * 状態はすべてプレーンなオブジェクトで、操作関数はルール違反を { ok:false, error } で拒否します。
 * 画面表示用の予測（preview*）と実際の処理は同じ計算関数を使います。
 */
(function (global) {
  'use strict';

  const Data = (typeof module === 'object' && module.exports && typeof require === 'function')
    ? require('./data.js')
    : global.RikuyouData;

  const { CONFIG, ELEMENTS, ELEMENT_ADVANTAGE, CHARACTERS } = Data;
  const SIDES = ['player', 'cpu'];
  // ログに使う陣営の呼び名（CPU戦は「味方／敵」「あなた／相手」、対人戦はプレイヤー名）
  const DEFAULT_LABELS = { player: { team: '味方', who: 'あなた' }, cpu: { team: '敵', who: '相手' } };
  const team = (state, side) => ((state.labels || DEFAULT_LABELS)[side] || DEFAULT_LABELS[side]).team;
  const who = (state, side) => ((state.labels || DEFAULT_LABELS)[side] || DEFAULT_LABELS[side]).who;
  const BOSSES = Data.BOSSES || [];
  const CHAR_MAP = {};
  CHARACTERS.forEach(c => { CHAR_MAP[c.id] = c; });
  BOSSES.forEach(c => { CHAR_MAP[c.id] = Object.assign({ boss: true }, c); });
  const isBoss = id => !!(CHAR_MAP[id] && CHAR_MAP[id].boss);

  /* ---------- 乱数 ---------- */
  // シード付き乱数（テスト・再現用）。シードなしなら Math.random を使う。
  function createRng(seed) {
    if (seed === undefined || seed === null || seed === '') return Math.random;
    let a = (Number(seed) >>> 0) || 1;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function rollDie(rng) {
    const r = (rng || Math.random)();
    return Math.min(CONFIG.DICE_SIDES, Math.floor(r * CONFIG.DICE_SIDES) + 1);
  }

  /*
   * 投げ方（スワイプ・フリック）と出目
   *   throwInput = { power: 0〜1（速さと距離から作る勢い）, angle: -180〜180（向き・度）, dist: 0〜2000（動かした距離・px） }
   *   値は丸めて検証し、不正・指定なし（タップ・キーボード・CPU）は null ＝標準の投げ方。
   *   出目 ＝ 乱数で選んだ 1〜6（均等） を、投げ方から決まる 0〜5 だけずらしたもの（6 で割った余り）。
   *   乱数の目が均等なので、どんな投げ方でも 1〜6 の確率は同じ（強く投げると大きい目、のような関係はない）。
   *   投げ方が変われば結果も変わるが、どの投げ方も有利にはならない。null のときはずらしなし（今までの抽選と同じ）。
   */
  function normalizeThrow(t) {
    if (!t || typeof t !== 'object') return null;
    const num = (v, lo, hi) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : null; };
    const power = num(t.power, 0, 1), angle = num(t.angle, -180, 180), dist = num(t.dist, 0, 2000);
    if (power === null || angle === null || dist === null) return null;
    return { power: Math.round(power * 100) / 100, angle: Math.round(angle), dist: Math.round(dist) };
  }
  function throwOffset(t) {
    if (!t) return 0;
    let h = Math.imul(Math.round(t.power * 100) + 1, 0x9e3779b1);
    h = Math.imul(h ^ (t.angle + 181), 0x85ebca6b);
    h = Math.imul(h ^ ((t.dist >> 2) + 7), 0xc2b2ae35);
    h ^= h >>> 15;
    return (h >>> 0) % CONFIG.DICE_SIDES;
  }
  function throwDie(rng, throwInput) {
    return ((rollDie(rng) - 1 + throwOffset(normalizeThrow(throwInput))) % CONFIG.DICE_SIDES) + 1;
  }

  /* ---------- 基本ヘルパー ---------- */
  const opp = side => (side === 'player' ? 'cpu' : 'player');
  const getChar = id => CHAR_MAP[id];
  const unitChar = unit => CHAR_MAP[unit.charId];
  const isAlive = unit => !!unit && unit.hp > 0;
  const unitName = unit => unitChar(unit).name;
  const clone = obj => JSON.parse(JSON.stringify(obj));
  const aliveIndexes = (state, side) =>
    state.teams[side].map((u, i) => (u.hp > 0 ? i : -1)).filter(i => i >= 0);
  const allDown = (state, side) => state.teams[side].every(u => u.hp <= 0);
  const isFront = (state, side, idx) => state.front[side].indexOf(idx) >= 0;
  // 生存している前衛（枠の順）
  const frontAlive = (state, side) => state.front[side].filter(i => isAlive(state.teams[side][i]));
  // 生存している後衛
  const backAlive = (state, side) => aliveIndexes(state, side).filter(i => !isFront(state, side, i));

  // 後衛を伏せる：確認済みにする／相手から見て伏せているか（決着後はすべて見せる）
  function reveal(state, side, idx) { if (state.seen && state.seen[side]) state.seen[side][idx] = true; }
  function isHidden(state, side, idx) {
    return !!(state.hideBack && state.phase !== 'over' && state.seen && state.seen[side] && !state.seen[side][idx]);
  }

  /* ---------- 計算 ---------- */
  function hasAdvantage(attackElement, defendElement) {
    const list = ELEMENT_ADVANTAGE[attackElement];
    return !!list && list.indexOf(defendElement) >= 0;
  }

  // 端数処理は最後に1回だけ（四捨五入）。浮動小数の誤差を避けるため整数で計算する。
  const SCALE = 10000;
  function finalizeDamage(amount, advantage, barrier) {
    const adv = advantage ? Math.round(CONFIG.ADVANTAGE_MULTIPLIER * SCALE) : SCALE;
    const def = barrier ? Math.round((barrier === 'quarter' ? CONFIG.QUARTER_BARRIER : CONFIG.BARRIER_MULTIPLIER) * SCALE) : SCALE;
    const num = Math.round(amount * SCALE) * adv * def;
    const den = SCALE * SCALE * SCALE;
    return Math.floor((2 * num + den) / (2 * den));
  }

  function healPercent(round) {
    const f = CONFIG.FATIGUE;
    if (round <= f.normalUntilRound) return 100;
    return Math.max(f.minPercent, 100 - f.stepPercent * (round - f.normalUntilRound));
  }

  function fatiguedHeal(base, round) {
    return Math.floor(base * healPercent(round) / 100);
  }
  // 回復疲労を数える巡：その陣営が疲労を消した巡からの数え直し（消していなければ今の巡そのまま）
  function fatigueRound(state, side) {
    return state.round - ((state.fatigueFrom && state.fatigueFrom[side]) || 0);
  }

  // 通常技の攻撃を1体分計算：基礎 → 攻撃強化 → 属性倍率（対象ごと）→ 防御効果（対象ごと）→ 四捨五入
  function computeAttack(base, boost, attackerChar, defenderUnit) {
    if (!base || base <= 0 || !defenderUnit) {
      return { base: base || 0, boosted: 0, advantage: false, barrier: false, damage: 0 };
    }
    const mult = boost && boost.mult ? boost.mult : 1;
    const bonus = boost && boost.bonus ? boost.bonus : 0;
    const power = boost && boost.power ? boost.power : 1;
    const boosted = (base * mult + bonus) * power;   // 技の数字（倍率）×攻撃力
    const advantage = hasAdvantage(attackerChar.element, unitChar(defenderUnit).element);
    const barrier = defenderUnit.barrier || false;   // true（半減）か 'quarter'（4分の1）
    return { base, boosted, advantage, barrier, damage: finalizeDamage(boosted, advantage, barrier) };
  }

  // スキルの直接ダメージ：属性倍率なし。防御無視なら結界も無視（消費しない）。
  function computeSkillDamage(amount, ignoreDefense, defenderUnit) {
    const barrier = !ignoreDefense && (defenderUnit.barrier || false);
    return { base: amount, barrier, damage: finalizeDamage(amount, false, barrier) };
  }

  /* ---------- ランク（★の数。data.js の RANKS） ---------- */
  // 比較の値：基礎HP＋初期構成（出目1〜6）の攻撃の平均＋回復の平均。レベル・残りHP・技の付け替えに左右されない
  function rankParts(charId) {
    const c = getChar(charId);
    const lo = defaultLoadout(charId);
    const avg = key => lo.reduce((a, k) => a + (c.moves[k][key] || 0), 0) / lo.length;
    const atk = avg('atk'), heal = avg('heal');
    return { hp: c.maxHp, atk, heal, score: c.maxHp + atk + heal };
  }
  // ★の数（ボスは null）
  function starsOf(charId) {
    if (!getChar(charId) || isBoss(charId)) return null;
    const R = Data.RANKS || { base: 1, thresholds: [] };
    const score = rankParts(charId).score;
    const hit = R.thresholds.slice().sort((a, b) => b.minScore - a.minScore).find(t => score >= t.minScore);
    return hit ? hit.stars : R.base;
  }

  /* ---------- 技の構成（出目1〜6に割り当てる6技） ---------- */
  // loadout は技の候補（ch.moves）の番号を出目1〜6の順に並べた配列
  const fxCost = m => (m && m.fx ? ((CONFIG.MOVE_FX_COST || {})[m.fx.type] || 0) : 0);
  const movePower = m => m.atk + m.heal + fxCost(m);   // 技の効果の分も技力に数える
  function defaultLoadout(charId) {
    return getChar(charId).moves.slice(0, CONFIG.LOADOUT_SIZE).map((m, i) => i);
  }
  function loadoutPower(charId, loadout) {
    const moves = getChar(charId).moves;
    return loadout.reduce((sum, k) => sum + (moves[k] ? movePower(moves[k]) : 0), 0);
  }
  // 技力の上限 = 初期構成の技力 + CONFIG.LOADOUT_POWER_MARGIN + レベルによる上昇
  function loadoutBudget(charId, level) {
    return loadoutPower(charId, defaultLoadout(charId)) + CONFIG.LOADOUT_POWER_MARGIN + Math.floor(levelGrowth(level, 'power'));
  }
  // 技の候補 k 番目（0から）が使えるようになるレベル（初期構成の6個は最初から）
  function moveUnlockLevel(k) {
    if (k < CONFIG.LOADOUT_SIZE) return 1;
    const list = CONFIG.LEVEL.moveUnlock;
    return list[Math.min(k - CONFIG.LOADOUT_SIZE, list.length - 1)];
  }
  // 構成として正しくない理由（正しければ null）。level 省略時はLv1として判定
  function loadoutError(charId, loadout, level) {
    const c = getChar(charId);
    if (!c) return '不明なキャラクターです';
    if (!Array.isArray(loadout) || loadout.length !== CONFIG.LOADOUT_SIZE) return `技を${CONFIG.LOADOUT_SIZE}個選んでください`;
    if (!loadout.every(k => Number.isInteger(k) && k >= 0 && k < c.moves.length)) return '存在しない技が含まれています';
    if (new Set(loadout).size !== loadout.length) return '同じ技は2回入れられません';
    const locked = loadout.find(k => moveUnlockLevel(k) > clampLevel(level));
    if (locked !== undefined) return `「${c.moves[locked].name}」はLv${moveUnlockLevel(locked)}で使えるようになります`;
    const power = loadoutPower(charId, loadout);
    const budget = loadoutBudget(charId, level);
    if (power > budget) return `技力の合計が上限を超えています（${power} / ${budget}）`;
    return null;
  }
  // そのユニットの「出目 dice に対応する技」
  function unitMove(unit, dice) {
    return unitChar(unit).moves[unit.loadout[dice - 1]];
  }

  /* ---------- リーダースキル ---------- */
  function leaderEffects(state, side) {
    const l = state.leader ? state.leader[side] : null;
    if (l === null || l === undefined) return [];
    const ls = unitChar(state.teams[side][l]).leaderSkill;
    return ls ? ls.effects : [];
  }
  function leaderSum(state, side, type) {
    return leaderEffects(state, side).filter(e => e.type === type).reduce((a, e) => a + (e.value || 0), 0);
  }
  // 毒の1回の量（リーダースキル poisonBoost で増える。2026-11-23〜）
  function poisonAmount(state, side, value, user) {
    const pct = leaderEffects(state, side).filter(e => e.type === 'poisonBoost').reduce((a, e) => a + (e.percent || 0), 0);
    return Math.floor(value * unitAtk(user) * (100 + pct) / 100);
  }
  // 通常技の吸収の割合（技の吸収＋リーダースキル leech。2026-11-23〜）
  function drainPercent(state, side, move) {
    const own = move.fx && move.fx.type === 'drain' ? move.fx.percent : 0;
    return own + leaderEffects(state, side).filter(e => e.type === 'leech').reduce((a, e) => a + (e.percent || 0), 0);
  }
  function leaderAtkBonus(state, side, attackerChar) {
    return leaderEffects(state, side)
      .filter(e => e.type === 'atkBonus' && (e.scope === 'all' || (e.scope === 'element' && e.element === attackerChar.element)))
      .reduce((a, e) => a + e.value, 0);
  }
  // 酒宴（リーダースキル carouse・2026-12-03〜）：味方が固有スキルを使ったターンは、通常技の攻撃の数字+value
  function carouseBonus(state, side) {
    if (!(state.turnSide === side && state.phase === 'action' && state.skillUsed)) return 0;
    return leaderSum(state, side, 'carouse');
  }
  // 自分の HP が減っているほど強い固有スキル（rampage・2026-12-03〜）の数字：amount＋減った HP 1割ごとに per
  function rampageAmount(eff, unit) {
    const lost = Math.max(0, Math.min(10, Math.floor((unit.maxHp - unit.hp) * 10 / unit.maxHp)));
    return eff.amount + lost * (eff.per || 0);
  }
  // 冬至の長き夜（frostfall・2026-12-11〜）の基礎ダメージ：その敵の今の HP の percent%（端数切り捨て）
  function frostfallBase(eff, t) {
    return Math.floor(t.hp * (eff.percent || 0) / 100);
  }
  // 出目で強さが変わる固有スキル（auspice・2026-12-04〜）の数字：amount＋出目×per
  function auspiceAmount(state, eff) {
    return eff.amount + (state.dice || 0) * (eff.per || 0);
  }
  // 通常技の攻撃強化：スキルの倍率・加算（そのターンのみ）＋リーダーの加算（どれも技の数字に足す）。power＝そのキャラの攻撃力
  function attackBoost(state, side, unit, dice) {
    const b = (state.turnSide === side && state.phase === 'action') ? state.boost : { mult: 1, bonus: 0 };
    return { mult: b.mult, bonus: b.bonus + leaderAtkBonus(state, side, unitChar(unit)) + lowDiceBonus(state, side, 'atk', dice) + carouseBonus(state, side), power: unitAtk(unit) };
  }
  // 技の効果込みの攻撃強化（ピンチ：HP が少ないと倍）
  // 反撃：使うキャラ自身が HP under% 以下なら攻撃 mult 倍（技の効果 pinch とリーダースキル counter。重ねても1回だけ）
  // 先手（特性 firstStrike）：自分の陣営の最初のターンだけ攻撃 mult 倍
  function moveBoost(state, side, unit, move, dice) {
    const b = attackBoost(state, side, unit, dice);
    const fx = move && move.fx;
    const src = (fx && fx.type === 'pinch') ? fx : leaderEffects(state, side).find(e => e.type === 'counter');
    if (src && unit.hp > 0 && unit.hp * 100 <= unit.maxHp * src.under) { b.mult *= src.mult; b.pinch = true; }
    const fs = traitOf(unit, 'firstStrike');
    if (fs && state.turnCount && state.turnCount[side] === 1) { b.mult *= fs.mult; b.firstStrike = true; }
    // 狩り場（リーダースキル prey・2026-11-29〜）：毒・弱体の敵への通常技の攻撃 (100+percent)%（敵ごとに attackOn で掛ける）
    const prey = leaderEffects(state, side).filter(e => e.type === 'prey').reduce((a, e) => a + (e.percent || 0), 0);
    if (prey > 0) b.prey = prey;
    return b;
  }
  // 特性（キャラにずっと付いている効果）
  function traitOf(unit, type) {
    const t = unit && unitChar(unit) && unitChar(unit).trait;
    return t ? (t.effects || []).find(e => e.type === type) || null : null;
  }
  // 1体への攻撃（連撃は回数に分けて当て、結界は最初の1回だけ）。状態は変えない
  function attackOn(move, boost, ch, t, attacker) {
    const preyHit = !!(boost.prey && move.atk > 0 && (t.poison || t.weakAtk || t.weakHeal));
    const r0 = attackHits(move, preyHit ? Object.assign({}, boost, { mult: (boost.mult || 1) * (100 + boost.prey) / 100 }) : boost, ch, t);
    const r = preyHit ? Object.assign({}, r0, { prey: true }) : r0;
    // 追撃（特性 pursuit）：相手がピンチなら、もう1回（1回目の percent%）
    const pu = traitOf(attacker, 'pursuit');
    if (pu && r.damage > 0 && t.hp > 0 && t.hp * 100 <= t.maxHp * pu.under) {
      const extra = Math.round(r.damage * pu.percent / 100);
      const parts = (r.parts || [r.damage]).concat([extra]);
      return Object.assign({}, r, { damage: r.damage + extra, parts, pursuit: extra, hits: r.hits || 1 });
    }
    return r;
  }
  function attackHits(move, boost, ch, t) {
    const hits = move.fx && move.fx.type === 'multi' ? Math.max(1, move.fx.hits | 0) : 1;
    if (hits === 1) return Object.assign({ hits: 1 }, computeAttack(move.atk, boost, ch, t));
    const per = Object.assign({}, boost, { mult: (boost.mult || 1) / hits, bonus: (boost.bonus || 0) / hits });
    let damage = 0, used = false, first = null;
    const parts = [];
    for (let h = 0; h < hits; h++) {
      const r = computeAttack(move.atk, per, ch, used ? Object.assign({}, t, { barrier: false }) : t);
      if (!first) first = r;
      if (r.barrier) used = r.barrier;
      damage += r.damage;
      parts.push(r.damage);
    }
    return { base: move.atk, boosted: first.boosted * hits, advantage: first.advantage, barrier: used, damage, hits, parts };
  }
  // リーダースキル lowDice：出目が指定の数字（例 1・2）のとき、通常技の攻撃・回復に加算（攻撃0・回復0の技は除く）
  function lowDiceBonus(state, side, key, dice) {
    const d = dice || state.dice;
    if (!d) return 0;
    return leaderEffects(state, side).filter(e => e.type === 'lowDice' && (e.dice || []).indexOf(d) >= 0).reduce((a, e) => a + (e[key] || 0), 0);
  }
  // 通常技の回復の基礎値（（技の回復＋リーダーの加算）×回復力・疲労補正前）
  function moveHealBase(state, side, move, dice, unit) {
    if (!(move.heal > 0)) return 0;
    const base = (move.heal + leaderSum(state, side, 'healBonus') + lowDiceBonus(state, side, 'heal', dice)) * unitHeal(unit);
    // 引き潮（敵のリーダースキル ebb・2026-12-02〜）：通常技の回復が percent% 減る
    const ebb = leaderEffects(state, opp(side)).filter(e => e.type === 'ebb').reduce((a, e) => a + (e.percent || 0), 0);
    return ebb > 0 ? Math.floor(base * Math.max(0, 100 - ebb) / 100) : base;
  }

  /* ---------- レベル ---------- */
  function clampLevel(lv) {
    const n = Math.floor(Number(lv) || 1);
    return Math.max(1, Math.min(CONFIG.LEVEL.max, n));
  }
  // Lv1 から lv までに上がった量の合計（CONFIG.LEVEL.growth の区切りごとに、その区切りの値×上がったレベル数）
  function levelGrowth(lv, key) {
    const n = clampLevel(lv);
    let prev = 1, sum = 0;
    for (const g of CONFIG.LEVEL.growth) {
      const upTo = Math.min(n, g.to);
      if (upTo > prev) sum += (upTo - prev) * g[key];
      prev = Math.max(prev, g.to);
      if (n <= g.to) break;
    }
    return sum;
  }
  // レベルによる最大HP（基礎×(100＋上昇率の合計)%、切り捨て）。Lv30 までは 1レベル+4%
  function levelMaxHp(baseHp, lv) {
    return Math.floor(baseHp * (100 + levelGrowth(lv, 'hp')) / 100);
  }
  // （旧）レベルによる攻撃の伸びの合計。今は攻撃力・回復力の伸び（charPower）に使う
  function levelAtkBonus(lv) {
    return Math.floor(levelGrowth(lv, 'atk'));
  }

  /* ---------- 攻撃力・回復力・HP（CONFIG.POWER） ---------- */
  const POW = CONFIG.POWER;
  // レベル1の攻撃力・回復力（★と属性で決まる。ボスは一律）
  function basePower(charId) {
    const c = getChar(charId);
    if (!c) return { atk: 1, heal: 1 };
    if (isBoss(charId)) return { atk: POW.boss, heal: POW.boss };
    const b = POW.stars[starsOf(charId)] || POW.stars[1];
    const t = POW.element[c.element] || { atk: 0, heal: 0 };
    return { atk: b + t.atk, heal: b + t.heal };
  }
  // データの maxHp を、属性の補正込みで実際の基礎HPにする（レベル1の最大HP）
  function baseMaxHp(charId) {
    const c = getChar(charId);
    if (!c) return 1;
    const t = isBoss(charId) ? 0 : ((POW.element[c.element] || {}).hp || 0);
    return Math.round(c.maxHp * POW.hpScale * (100 + t) / 100);
  }
  // そのレベルの攻撃力・回復力・最大HP
  function charPower(charId, lv) {
    const b = basePower(charId);
    const g = 1 + levelGrowth(lv, 'atk') / POW.growthPer;
    return { atk: Math.round(b.atk * g), heal: Math.round(b.heal * g), hp: levelMaxHp(baseMaxHp(charId), lv) };
  }
  // ユニットの攻撃力・回復力（古い状態などで無ければ計算し直す）
  // 弱体（weaken）中は下がった値
  const weakened = (v, w) => (w && w.turns > 0 ? Math.max(1, Math.round(v * (100 - w.percent) / 100)) : v);
  const unitAtk = unit => weakened(unit.atkPow || charPower(unit.charId, unit.level || 1).atk, unit.weakAtk);
  const unitHeal = unit => weakened(unit.healPow || charPower(unit.charId, unit.level || 1).heal, unit.weakHeal);

  /* ---------- 状態の生成 ---------- */
  function makeUnit(charId, index, loadout, level) {
    const c = getChar(charId);
    if (!c) throw new Error('不明なキャラクター: ' + charId);
    const lo = loadout || defaultLoadout(charId);
    const err = loadoutError(charId, lo, level);
    if (err) throw new Error(c.name + '：' + err);
    const lv = clampLevel(level);
    const pw = charPower(charId, lv);
    return { charId, index, level: lv, hp: pw.hp, maxHp: pw.hp, atkPow: pw.atk, healPow: pw.heal, cd: 0, barrier: false, loadout: lo.slice() };
  }

  // プレイヤー側：通常キャラ6体。boss:true のときは敵（ダンジョン）用で、1〜6体・ボスも可
  function validateTeam(ids, opts) {
    const boss = opts && opts.boss;
    if (!Array.isArray(ids)) return false;
    if (boss ? (ids.length < 1 || ids.length > CONFIG.TEAM_SIZE) : ids.length !== CONFIG.TEAM_SIZE) return false;
    if (new Set(ids).size !== ids.length) return false;
    return ids.every(id => !!getChar(id) && (boss || !isBoss(id)));
  }

  // 配置で選ぶ前衛の数（生存キャラが3体未満なら、その数）
  function frontRequired(state, side) {
    return Math.min(CONFIG.FRONT_SIZE, aliveIndexes(state, side).length);
  }

  // 配置の初期案（戦闘前の準備画面用）：pref = { front: [キャラID], leader: キャラID }（前回の配置）のうち
  // 今も有効な分を優先し、足りない前衛はチームの並び順で生存キャラから補う。back は残り全員（戦闘不能を含む）
  function suggestFormation(state, side, pref) {
    const team = state.teams[side];
    const need = frontRequired(state, side);
    const idxOf = id => team.findIndex(u => u.charId === id);
    const front = [];
    const add = i => { if (i >= 0 && isAlive(team[i]) && front.indexOf(i) < 0 && front.length < need) front.push(i); };
    ((pref && Array.isArray(pref.front)) ? pref.front : []).forEach(id => add(idxOf(id)));
    team.forEach((u, i) => add(i));
    const back = team.map((u, i) => i).filter(i => front.indexOf(i) < 0);
    const li = pref && pref.leader ? idxOf(pref.leader) : -1;
    return { front, back, leader: li >= 0 ? li : 0 };
  }

  function randomTeam(rng) {
    const ids = CHARACTERS.map(c => c.id);
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor((rng || Math.random)() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    return ids.slice(0, CONFIG.TEAM_SIZE);
  }

  function freshTurnFlags() {
    return { dice: null, swapUsed: false, skillUsed: false, skillUsedBy: null, moveUsed: false, boost: { mult: 1, bonus: 0 } };
  }

  // opts.loadouts = { player: { charId: [技番号×6] }, cpu: {...} }（省略時は初期構成）
  // opts.levels   = { player: { charId: レベル }, cpu: {...} }（省略時はレベル1）
  // opts.labels   = { player: { team, who }, cpu: { team, who } }（ログの呼び名）
  // opts.enemyKind = 'boss' … 敵がダンジョンのボス（1体でもよい）
  // opts.startHp  = { player: { charId: HP } }（ダンジョンの階層間でHPを引き継ぐ。0なら戦闘不能のまま）
  function createBattle(playerIds, cpuIds, opts) {
    const lo = (opts && opts.loadouts) || {};
    const lv = (opts && opts.levels) || {};
    if (!validateTeam(playerIds) || !validateTeam(cpuIds, { boss: opts && opts.enemyKind === 'boss' })) {
      throw new Error('チームは異なる' + CONFIG.TEAM_SIZE + '体で編成してください');
    }
    const st = Object.assign({
      phase: 'formation',      // formation / initiative / roll / action / replace / over
      turnSide: 'player',
      round: 0,                // 巡（プレイヤーとCPUのターン1回ずつ）
      turnCount: { player: 0, cpu: 0 },
      pendingReplace: null,    // { side, resume: 'endTurn' | 'action', need }
      teams: {
        player: playerIds.map((id, i) => makeUnit(id, i, lo.player && lo.player[id], lv.player && lv.player[id])),
        cpu: cpuIds.map((id, i) => makeUnit(id, i, lo.cpu && lo.cpu[id], lv.cpu && lv.cpu[id]))
      },
      labels: (opts && opts.labels) || DEFAULT_LABELS,
      firstSide: null,         // 先攻（rollInitiative で決まる）
      initiative: null,        // { player: 出目, cpu: 出目, rolls: [[p, c], ...] }
      front: { player: [], cpu: [] }, // 前衛のユニット番号（最大 FRONT_SIZE）
      leader: { player: null, cpu: null }, // リーダーのユニット番号
      fatigueFrom: { player: 0, cpu: 0 }, // 回復疲労を消した巡（固有スキル fatigueReset）
      fatigueResetUsed: { player: false, cpu: false }, // 疲労を消したか（1戦に1回）
      winner: null,
      log: [],
      seq: 0
    }, freshTurnFlags());
    // 後衛を伏せる（ダンジョン以外）：前衛に出る・後衛から固有スキルを使う・リーダーになると「確認済み」
    st.hideBack = !(opts && (opts.enemyKind === 'boss' || opts.hideBack === false));
    st.seen = { player: st.teams.player.map(() => false), cpu: st.teams.cpu.map(() => false) };
    const startHp = (opts && opts.startHp) || {};
    SIDES.forEach(side => {
      const hp = startHp[side];
      if (!hp) return;
      st.teams[side].forEach(u => {
        if (hp[u.charId] !== undefined) u.hp = Math.max(0, Math.min(u.maxHp, Math.floor(hp[u.charId])));
      });
    });
    if (!aliveIndexes(st, 'player').length) throw new Error('戦えるキャラがいません');
    return st;
  }

  /* ---------- ログ ---------- */
  function addLog(state, ctx, text, kind) {
    const entry = { n: state.log.length + 1, round: state.round, side: state.turnSide, kind: kind || 'info', text };
    state.log.push(entry);
    ctx.logs.push(entry);
  }

  function newCtx() { return { logs: [], events: [] }; }
  const fail = error => ({ ok: false, error });
  function done(state, ctx) {
    state.seq++;
    return { ok: true, logs: ctx.logs, events: ctx.events };
  }

  /* ---------- 内部処理 ---------- */
  // 味方の生存前衛全員を回復（後衛・戦闘不能は対象外）
  // 戻り値：実際に回復した量の合計
  // includeBack：後衛も回復する（固有スキル giftHeal＝聖夜の贈り物・2026-12-06〜）
  function healFront(state, ctx, side, base, sourceLabel, includeBack) {
    if (base <= 0) return 0;
    const fr = fatigueRound(state, side);
    const pct = healPercent(fr);
    const amount = fatiguedHeal(base, fr);
    const parts = [];
    let total = 0;
    (includeBack ? aliveIndexes(state, side) : frontAlive(state, side)).forEach(i => {
      const unit = state.teams[side][i];
      const before = unit.hp;
      unit.hp = Math.min(unit.maxHp, unit.hp + amount);
      const gained = unit.hp - before;
      total += gained;
      parts.push(`${unitName(unit)} +${gained}（HP ${unit.hp}/${unit.maxHp}）`);
      ctx.events.push({ type: 'heal', side, idx: i, amount: gained });
    });
    const pctText = pct < 100 ? `・回復疲労${pct}%：${base}→${amount}` : '';
    addLog(state, ctx, `［${sourceLabel}${pctText}］${team(state, side)}${includeBack ? '全員' : '前衛全員'}を回復：${parts.join('、') || '対象なし'}`, 'heal');
    return total;
  }

  // 船呑み（engulf）の対象：敵の生存前衛で HP がいちばん少ない1体（同じなら前の枠）。いなければ null
  function engulfTarget(state, side) {
    const list = frontAlive(state, side).filter(i => state.teams[side][i].hp > 0);
    if (!list.length) return null;
    return list.reduce((b, i) => (state.teams[side][i].hp < state.teams[side][b].hp ? i : b), list[0]);
  }

  // 1体にダメージ（戦闘不能の判定は呼び出し側で一連の処理後に行う）
  function damageUnit(state, ctx, side, idx, damage, consumeBarrier, extra) {
    const unit = state.teams[side][idx];
    if (consumeBarrier && unit.barrier) unit.barrier = false;
    // 根性（特性 guts）：1戦に1回、倒れるダメージでも HP1 で耐える（HP が2以上のとき）
    let guts = false;
    if (damage >= unit.hp && unit.hp > 1 && !unit.gutsUsed && traitOf(unit, 'guts')) {
      damage = unit.hp - 1; unit.gutsUsed = true; guts = true;
      addLog(state, ctx, `${team(state, side)}の${unitName(unit)}は根性で耐えた！（HP1）`, 'info');
    }
    unit.hp = Math.max(0, unit.hp - damage);
    const ev = Object.assign({ type: 'damage', side, idx, amount: damage }, extra || {}, guts ? { guts: true } : {});
    ctx.events.push(ev);
    return ev;
  }

  // 一連の処理の後に戦闘不能を確定し、前衛枠から外す
  function settleKnockouts(state, ctx, side) {
    const fallen = state.front[side].filter(i => state.teams[side][i].hp <= 0);
    fallen.forEach(i => {
      const u = state.teams[side][i];
      u.barrier = false;
      addLog(state, ctx, `${team(state, side)}の${unitName(u)}は戦闘不能になった`, 'ko');
      ctx.events.push({ type: 'ko', side, idx: i });
    });
    state.front[side] = state.front[side].filter(i => state.teams[side][i].hp > 0);
    // リーダースキル evergreen（2026-12-11〜・柊冠の冬王専用）：味方の前衛が倒れるたび、残った前衛全員を「リーダーの回復力×value」ずつ回復
    //   （回復疲労の影響あり。リーダーが戦闘不能なら起きない。同時に倒れたらその人数ぶん）
    const ever = fallen.length ? leaderSum(state, side, 'evergreen') : 0;
    const el = ever > 0 ? state.teams[side][state.leader[side]] : null;
    if (el && isAlive(el) && frontAlive(state, side).some(i => state.teams[side][i].hp < state.teams[side][i].maxHp)) {
      healFront(state, ctx, side, ever * fallen.length * unitHeal(el), unitChar(el).leaderSkill.name);
    }
    return fallen.length;
  }

  function startTurn(state, ctx, side) {
    state.turnSide = side;
    if (side === state.firstSide) state.round++;
    state.turnCount[side]++;
    Object.assign(state, freshTurnFlags());
    // CDは前衛・後衛に関係なく、自分のターン開始時に1進む
    state.teams[side].forEach(u => { if (u.cd > 0) u.cd--; });
    state.phase = 'roll';
    addLog(state, ctx, `― 第${state.round}巡　${who(state, side)}のターン ―`, 'turn');
    ctx.events.push({ type: 'turn', side });
    // 毒：ターンの始めにダメージ（毒では倒れない）
    state.teams[side].forEach((u, i) => {
      if (!u.poison || u.poison.turns <= 0) return;
      if (u.hp > 0) {
        const dmg = Math.max(0, Math.min(u.poison.amount, u.hp - 1));
        u.hp -= dmg;
        if (dmg > 0) ctx.events.push({ type: 'damage', side, idx: i, amount: dmg, poison: true });
        addLog(state, ctx, `${team(state, side)}の${unitName(u)}は毒で${dmg}ダメージ（HP ${u.hp}/${u.maxHp}・あと${u.poison.turns - 1}回）`, 'damage');
      }
      u.poison.turns--;
      if (u.poison.turns <= 0) delete u.poison;
    });
    // リーダースキル regen：自分のターンの開始時に前衛全員を少し回復（全員満タンなら何もしない）
    const regen = leaderSum(state, side, 'regen');
    if (regen > 0 && frontAlive(state, side).some(i => state.teams[side][i].hp < state.teams[side][i].maxHp)) {
      const lu = state.teams[side][state.leader[side]];
      healFront(state, ctx, side, regen * unitHeal(lu), unitChar(lu).leaderSkill.name);
    }
    // リーダースキル presents（2026-12-06〜・サンタクロース専用）：自分のターンの開始時、固有スキルの残り待ちがいちばん長い味方（生存）の待ちを value 減らす
    const presents = leaderSum(state, side, 'presents');
    const pl = presents > 0 ? state.teams[side][state.leader[side]] : null;
    if (pl && isAlive(pl)) {
      const cand = aliveIndexes(state, side).filter(i => state.teams[side][i].cd > 0);
      if (cand.length) {
        const k = cand.reduce((b, i) => (state.teams[side][i].cd > state.teams[side][b].cd ? i : b), cand[0]);
        const u = state.teams[side][k];
        u.cd = Math.max(0, u.cd - presents);
        addLog(state, ctx, `［${unitChar(pl).leaderSkill.name}］${unitName(u)}の固有スキルの待ちが${presents}減った（あと${u.cd}）`, 'skill');
      }
    }
    // リーダースキル smite（2026-12-04〜）：自分のターンの開始時、敵の生存前衛全員に「リーダーの攻撃力×value」のダメージ
    //   （属性倍率・結界は関係なし。これでは倒れない＝HP1で止まる。リーダーが戦闘不能なら起きない）
    const smite = leaderSum(state, side, 'smite');
    const su = smite > 0 ? state.teams[side][state.leader[side]] : null;
    if (su && isAlive(su)) {
      const os = opp(side);
      const amount = smite * unitAtk(su);
      const parts = frontAlive(state, os).map(i => {
        const t = state.teams[os][i];
        const dmg = Math.max(0, Math.min(amount, t.hp - 1));
        t.hp -= dmg;
        if (dmg > 0) ctx.events.push({ type: 'damage', side: os, idx: i, amount: dmg, smite: true });
        return `${unitName(t)} ${dmg}（HP ${t.hp}/${t.maxHp}）`;
      });
      if (parts.length) addLog(state, ctx, `［${unitChar(su).leaderSkill.name}］${team(state, os)}前衛全員にダメージ：${parts.join('、')}`, 'damage');
    }
  }

  function endTurn(state, ctx) {
    // 弱体は、かかった陣営のターンが終わるごとに1回ぶん減る
    state.teams[state.turnSide].forEach(u => {
      ['weakAtk', 'weakHeal'].forEach(k => { if (u[k]) { u[k].turns--; if (u[k].turns <= 0) delete u[k]; } });
    });
    startTurn(state, ctx, opp(state.turnSide));
  }

  // 攻撃後の判定：戦闘不能 → 全滅 → 前衛の補充。補充が必要なら true
  function afterAttack(state, ctx, attackerSide, resume) {
    const defender = opp(attackerSide);
    settleKnockouts(state, ctx, defender);
    if (allDown(state, defender)) {
      state.phase = 'over';
      state.winner = attackerSide;
      state.dice = null;
      addLog(state, ctx, `${team(state, defender)}チームは全滅した。${who(state, attackerSide)}の勝利！`, 'result');
      ctx.events.push({ type: 'over', winner: attackerSide });
      return true;
    }
    const need = Math.min(CONFIG.FRONT_SIZE - state.front[defender].length, backAlive(state, defender).length);
    if (need > 0) {
      state.phase = 'replace';
      state.pendingReplace = { side: defender, resume, need };
      return true;
    }
    return false;
  }

  /* ---------- 操作（すべてルール検証あり） ---------- */
  // 初期配置：前衛にするユニット番号を FRONT_SIZE 体ぶん指定（残りが後衛）し、リーダーを1体選ぶ
  // leaderIdx に null を渡すとリーダーなし（テスト用。画面とCPUは必ずリーダーを選ぶ）
  function chooseFormation(state, side, frontIdxs, leaderIdx) {
    if (state.phase !== 'formation') return fail('今は配置を決める段階ではありません');
    if (SIDES.indexOf(side) < 0) return fail('不正な陣営です');
    if (state.front[side].length) return fail('配置はすでに決まっています');
    const need = frontRequired(state, side);
    if (!Array.isArray(frontIdxs) || frontIdxs.length !== need || new Set(frontIdxs).size !== frontIdxs.length) {
      return fail(`前衛を${need}体選んでください`);
    }
    if (!frontIdxs.every(i => isAlive(state.teams[side][i]))) return fail('そのキャラは選べません');
    if (leaderIdx === undefined) return fail('リーダーを選んでください');
    if (leaderIdx !== null && !state.teams[side][leaderIdx]) return fail('リーダーはチームのキャラから選んでください');
    const ctx = newCtx();
    state.front[side] = frontIdxs.slice();
    state.leader[side] = leaderIdx;
    const names = i => unitName(state.teams[side][i]);
    const back = state.teams[side].map((u, i) => i).filter(i => frontIdxs.indexOf(i) < 0);
    frontIdxs.forEach(i => reveal(state, side, i));
    if (leaderIdx !== null) reveal(state, side, leaderIdx);
    const backText = state.hideBack ? `${back.length}体（相手には伏せている）` : back.map(names).join('・');
    addLog(state, ctx, `${team(state, side)}の配置　前衛：${frontIdxs.map(names).join('・')}　後衛：${backText}`, 'switch');
    if (leaderIdx !== null) {
      const ls = unitChar(state.teams[side][leaderIdx]).leaderSkill;
      addLog(state, ctx, `${team(state, side)}のリーダー：${names(leaderIdx)}「${ls.name}」${ls.text}`, 'skill');
      // 最大HPを上げるリーダースキルは配置の時点で反映（初期HPも同じだけ上がる）
      leaderEffects(state, side).filter(e => e.type === 'maxHp').forEach(e => {
        state.teams[side].forEach(u => {
          const before = u.maxHp;
          u.maxHp = Math.floor(u.maxHp * (100 + e.percent) / 100);
          if (u.hp > 0) u.hp = Math.min(u.maxHp, u.hp + (u.maxHp - before)); // 減っているHPはそのまま、上がった分だけ増える
        });
      });
    }
    if (state.front.player.length && state.front.cpu.length) {
      // 戦闘開始時に結界を張るリーダースキル
      SIDES.forEach(sd => {
        if (leaderEffects(state, sd).some(e => e.type === 'startBarrier')) {
          state.front[sd].forEach(i => { state.teams[sd][i].barrier = true; });
          addLog(state, ctx, `${team(state, sd)}前衛全員に結界（リーダースキル）`, 'barrier');
        }
      });
      state.phase = 'initiative'; // 先攻・後攻をサイコロで決める（rollInitiative）
    }
    return done(state, ctx);
  }

  // 先攻・後攻：両陣営がサイコロを振り、大きい方が先攻（同じ数なら振り直し）
  function rollInitiative(state, rng) {
    if (state.phase !== 'initiative') return fail('今は先攻・後攻を決める段階ではありません');
    const ctx = newCtx();
    const rolls = [];
    let p, c;
    do {
      p = rollDie(rng);
      c = rollDie(rng);
      rolls.push([p, c]);
      addLog(state, ctx, `先攻・後攻のサイコロ：${who(state, 'player')} ${p}　${who(state, 'cpu')} ${c}${p === c ? '（同じ数なので振り直し）' : ''}`, 'dice');
    } while (p === c && rolls.length < 50);
    if (p === c) p = c + 1; // 念のための打ち切り（実質起きない）
    state.firstSide = p > c ? 'player' : 'cpu';
    state.initiative = { player: p, cpu: c, rolls };
    ctx.events.push({ type: 'initiative', player: p, cpu: c, first: state.firstSide, rolls });
    addLog(state, ctx, `決闘開始！ ${who(state, state.firstSide)}の先攻です`, 'turn');
    startTurn(state, ctx, state.firstSide);
    return done(state, ctx);
  }

  // 降参（対人戦の退出など）。相手の勝利で決着
  function surrender(state, side) {
    if (state.phase === 'over') return fail('勝敗はすでに決まっています');
    if (SIDES.indexOf(side) < 0) return fail('不正な陣営です');
    const ctx = newCtx();
    state.phase = 'over';
    state.winner = opp(side);
    state.dice = null;
    state.pendingReplace = null;
    state.surrendered = side;
    addLog(state, ctx, `${who(state, side)}は降参した。${who(state, opp(side))}の勝利！`, 'result');
    ctx.events.push({ type: 'over', winner: state.winner });
    return done(state, ctx);
  }

  // 数字を出す。throwInput は投げ方（normalizeThrow を参照）。1ターンに1回だけ（phase で二重の抽選を防ぐ）
  // aim：目押しで狙った目（1〜6。無ければ狙わない）。CONFIG.DICE_AIM.chance の確率でその目になる
  function roll(state, side, rng, throwInput, aim) {
    if (state.phase === 'over') return fail('勝敗はすでに決まっています');
    if (state.turnSide !== side) return fail('相手のターンです');
    if (state.phase !== 'roll') return fail(state.dice ? '数字はすでに出ています' : '今は数字を出せません');
    const ctx = newCtx();
    const t = normalizeThrow(throwInput);
    const a = Number.isInteger(aim) && aim >= 1 && aim <= CONFIG.DICE_SIDES ? aim : null;
    const hit = a ? rng() < ((CONFIG.DICE_AIM && CONFIG.DICE_AIM.chance) || 0) : false;
    state.dice = hit ? a : throwDie(rng, t);
    state.phase = 'action';
    addLog(state, ctx, `${who(state, side)}の出目：${state.dice}${a ? (hit ? `（目押し成功：${a}を狙った）` : `（${a}を狙った）`) : ''}`, 'dice');
    const ev = { type: 'roll', side, value: state.dice };
    if (t) ev.throw = t;
    if (a) { ev.aim = a; ev.aimHit = hit; }
    ctx.events.push(ev);
    return done(state, ctx);
  }

  function actionBlockReason(state, side) {
    if (state.phase === 'over') return '勝敗が決まっています';
    if (state.turnSide !== side) return '相手のターンです';
    if (state.phase === 'replace') return '前衛の補充中です';
    if (state.phase !== 'action' || !state.dice) return '先に数字を出してください';
    if (state.moveUsed) return 'このターンはすでに通常技を使いました';
    return null;
  }

  // 任意交代ができない理由（できるなら null）
  function swapBlockReason(state, side) {
    const r = actionBlockReason(state, side);
    if (r) return r;
    if (state.swapUsed) return 'このターンはすでに交代しました';
    if (!frontAlive(state, side).length) return '交代できる前衛がいません';
    if (!backAlive(state, side).length) return '交代できる後衛がいません';
    return null;
  }

  // 任意交代：生存前衛1体と生存後衛1体を入れ替える（1ターン1回・ターンは終わらない）
  function swap(state, side, frontIdx, backIdx) {
    const reason = swapBlockReason(state, side);
    if (reason) return fail(reason);
    const f = state.teams[side][frontIdx];
    const b = state.teams[side][backIdx];
    if (!isAlive(f) || !isFront(state, side, frontIdx)) return fail('下げるキャラは生存している前衛から選んでください');
    if (!isAlive(b) || isFront(state, side, backIdx)) return fail('出すキャラは生存している後衛から選んでください');
    const ctx = newCtx();
    const slot = state.front[side].indexOf(frontIdx);
    state.front[side][slot] = backIdx;
    reveal(state, side, backIdx);
    state.swapUsed = true;
    addLog(state, ctx, `${team(state, side)}の交代：${unitName(f)}が後衛へ下がり、${unitName(b)}が前衛に出た`, 'switch');
    ctx.events.push({ type: 'switch', side, out: frontIdx, in: backIdx });
    return done(state, ctx);
  }

  // スキルが使えない理由（使えるなら null）
  function skillBlockReason(state, side, userIdx) {
    const unit = state.teams[side][userIdx];
    if (!unit) return '不正なキャラです';
    if (!isAlive(unit)) return '戦闘不能のため使えません';
    const r = actionBlockReason(state, side);
    if (r === '先に数字を出してください') return '数字を出してから使えます';
    if (r) return r;
    if (state.skillUsed) return 'このターンはすでに固有スキルを使いました';
    if (unit.cd > 0) return `再使用まであと${unit.cd}ターン`;
    const skill = unitChar(unit).skill;
    if (skill.effects.length === 1 && skill.effects[0].type === 'barrier' &&
        frontAlive(state, side).every(i => state.teams[side][i].barrier)) return '前衛全員がすでに結界を持っています';
    return null;
  }

  // opts.dice：出目を選ぶスキル（chooseDice）で選んだ数字（1〜6）。それ以外のスキルでは使わない
  function useSkill(state, side, userIdx, rng, opts) {
    const reason = skillBlockReason(state, side, userIdx);
    if (reason) return fail(reason);
    const user = state.teams[side][userIdx];
    const skill = unitChar(user).skill;
    const chosen = Number(opts && opts.dice);
    if (skill.effects.some(e => e.type === 'chooseDice') && !(Number.isInteger(chosen) && chosen >= 1 && chosen <= CONFIG.DICE_SIDES)) {
      return fail(`出目を1〜${CONFIG.DICE_SIDES}から選んでください`);
    }
    const ctx = newCtx();
    state.skillUsed = true;
    state.skillUsedBy = userIdx;
    reveal(state, side, userIdx);
    user.cd = skill.cd;
    addLog(state, ctx, `${team(state, side)}の${unitName(user)}が固有スキル「${skill.name}」を使った（CD${skill.cd}）`, 'skill');
    ctx.events.push({ type: 'skill', side, idx: userIdx, name: skill.name });

    let damaged = false;
    const targetSide = opp(side);
    for (const eff of skill.effects) {
      if (eff.type === 'atkMultiplier') {
        state.boost.mult *= eff.value;
        addLog(state, ctx, `このターンの通常技の攻撃が${eff.value}倍になる`, 'skill');
      } else if (eff.type === 'atkBonus') {
        state.boost.bonus += eff.value;
        addLog(state, ctx, `このターンの通常技の攻撃に+${eff.value}（攻撃0の技は除く）`, 'skill');
      } else if (eff.type === 'heal') {
        healFront(state, ctx, side, (eff.amount + leaderSum(state, side, 'skillHealBonus')) * unitHeal(user), skill.name);
      } else if (eff.type === 'giftHeal') {
        // 聖夜の贈り物（2026-12-06〜・サンタクロース専用）：後衛も含めた味方の生存キャラ全員を回復
        healFront(state, ctx, side, (eff.amount + leaderSum(state, side, 'skillHealBonus')) * unitHeal(user), skill.name, true);
      } else if (eff.type === 'barrier') {
        const got = frontAlive(state, side).filter(i => !state.teams[side][i].barrier);
        got.forEach(i => { state.teams[side][i].barrier = true; ctx.events.push({ type: 'barrier', side, idx: i }); });
        addLog(state, ctx, `${team(state, side)}前衛に琥珀の結界：${got.map(i => unitName(state.teams[side][i])).join('・')}`, 'barrier');
      } else if (eff.type === 'fatigueReset') {
        if (!state.fatigueFrom) state.fatigueFrom = { player: 0, cpu: 0 };
        if (!state.fatigueResetUsed) state.fatigueResetUsed = { player: false, cpu: false };
        // 疲労を消せるのは1戦に1回（陣営ごと）。何度も消すと決着がつかなくなるため
        if (state.fatigueResetUsed[side]) { addLog(state, ctx, `${team(state, side)}の回復疲労は、この戦闘ではもう消せない`, 'skill'); continue; }
        const before = healPercent(fatigueRound(state, side));
        // まだ疲労していない（回復100%）ときは消さずに取っておく（1戦に1回の権利を使わない）
        if (before >= 100) { addLog(state, ctx, `${team(state, side)}はまだ回復疲労がない（疲労を消す力は取っておく）`, 'skill'); continue; }
        state.fatigueResetUsed[side] = true;
        // rounds があればその巡数ぶんだけ疲労を戻す（無ければ全部なくす）。今の巡より先には戻らない
        state.fatigueFrom[side] = eff.rounds ? Math.min(state.round, (state.fatigueFrom[side] || 0) + eff.rounds) : state.round;
        const after = healPercent(fatigueRound(state, side));
        addLog(state, ctx, `${team(state, side)}の回復疲労が${after >= 100 ? 'なくなった' : 'やわらいだ'}（回復${before}%→${after}%）`, 'heal');
        ctx.events.push({ type: 'fatigueReset', side });
      } else if (eff.type === 'chooseDice') {
        const before = state.dice;
        state.dice = chosen;
        addLog(state, ctx, `出目を選んだ：${before} → ${state.dice}`, 'dice');
        ctx.events.push({ type: 'roll', side, value: state.dice, reroll: true, chosen: true });
      } else if (eff.type === 'reroll') {
        const before = state.dice;
        state.dice = rollDie(rng);
        addLog(state, ctx, `出目を振り直した：${before} → ${state.dice}`, 'dice');
        ctx.events.push({ type: 'roll', side, value: state.dice, reroll: true });
      } else if (eff.type === 'poison') {
        // 毒（固有スキル）：敵の生存前衛全員を毒にする（攻撃力×value を turns 回。毒に強い敵には効かない）
        const parts = frontAlive(state, targetSide).filter(i => state.teams[targetSide][i].hp > 0).map(i => {
          const t = state.teams[targetSide][i];
          const resist = !!traitOf(t, 'poisonResist');
          if (!resist) t.poison = { amount: poisonAmount(state, side, eff.value, user), turns: eff.turns };
          // 直前のダメージの表示に「毒」を添える（無ければ毒だけの印）
          const ev = ctx.events.slice().reverse().find(e => e.type === 'damage' && e.side === targetSide && e.idx === i && !e.poison);
          if (ev) ev.status = resist ? 'resist' : 'poison';
          else ctx.events.push({ type: 'status', side: targetSide, idx: i, status: resist ? 'resist' : 'poison' });
          return `${unitName(t)}${resist ? '（毒に強い）' : ''}`;
        });
        addLog(state, ctx, `［${skill.name}・毒］${team(state, targetSide)}前衛全員を毒にした（ターンの始めに${poisonAmount(state, side, eff.value, user)}ダメージ×${eff.turns}回）：${parts.join('、') || '対象なし'}`, 'damage');
      } else if (eff.type === 'curse') {
        // 凶兆（2026-11-29〜）：敵の生存前衛全員の攻撃力と回復力を percent% 下げる（その敵の陣営のターン turns 回ぶん）
        const parts = frontAlive(state, targetSide).filter(i => state.teams[targetSide][i].hp > 0).map(i => {
          const t = state.teams[targetSide][i];
          t.weakAtk = { percent: eff.percent, turns: eff.turns };
          t.weakHeal = { percent: eff.percent, turns: eff.turns };
          const ev = ctx.events.slice().reverse().find(e => e.type === 'damage' && e.side === targetSide && e.idx === i && !e.poison);
          if (ev) ev.status = 'weakAtk';
          else ctx.events.push({ type: 'status', side: targetSide, idx: i, status: 'weakAtk' });
          return unitName(t);
        });
        addLog(state, ctx, `［${skill.name}・凶兆］${team(state, targetSide)}前衛全員の攻撃力と回復力が${eff.percent}%下がった（${eff.turns}ターン）：${parts.join('、') || '対象なし'}`, 'damage');
      } else if (eff.type === 'cleanse') {
        // 浄化（2026-11-23〜）：味方前衛全員の毒・攻撃力ダウン・回復力ダウンを消す
        const parts = frontAlive(state, side).filter(i => { const u = state.teams[side][i]; return u.poison || u.weakAtk || u.weakHeal; }).map(i => {
          const u = state.teams[side][i];
          delete u.poison; delete u.weakAtk; delete u.weakHeal;
          ctx.events.push({ type: 'status', side, idx: i, status: 'cleanse' });
          return unitName(u);
        });
        addLog(state, ctx, `［${skill.name}・浄化］${parts.length ? `${team(state, side)}前衛の毒・弱体を消した：${parts.join('、')}` : '消す毒・弱体はなかった'}`, 'skill');
      } else if (eff.type === 'engulf') {
        // 船呑み（2026-12-02〜）：敵前衛のうち HP がいちばん少ない1体に、攻撃力×amount（防御・結界を無視）
        const i = engulfTarget(state, targetSide);
        if (i === null) { addLog(state, ctx, `［${skill.name}］対象がいない`, 'damage'); continue; }
        const t = state.teams[targetSide][i];
        const dmg = (eff.amount + leaderSum(state, side, 'skillDamageBonus')) * unitAtk(user);
        damageUnit(state, ctx, targetSide, i, dmg, false);
        addLog(state, ctx, `［${skill.name}・防御無視］${team(state, targetSide)}の${unitName(t)}を呑み込んだ：${dmg}ダメージ（HP ${t.hp}/${t.maxHp}）`, 'damage');
        damaged = true;
      } else if (eff.type === 'siphon') {
        // 魂の宴（2026-11-23〜）：敵前衛全員にダメージ、与えた合計の percent% だけ味方前衛全員がそれぞれ回復（回復疲労なし）
        let total = 0;
        const parts = frontAlive(state, targetSide).map(i => {
          const t = state.teams[targetSide][i];
          const r = computeSkillDamage((eff.amount + leaderSum(state, side, 'skillDamageBonus')) * unitAtk(user), false, t);
          damageUnit(state, ctx, targetSide, i, r.damage, r.barrier);
          total += r.damage;
          return `${unitName(t)} ${r.damage}${r.barrier ? '（結界で半減）' : ''}（HP ${t.hp}/${t.maxHp}）`;
        });
        addLog(state, ctx, `［${skill.name}］${team(state, targetSide)}前衛全員にダメージ：${parts.join('、') || '対象なし'}`, 'damage');
        const amount = Math.floor(total * eff.percent / 100);
        if (amount > 0) {
          const hp = frontAlive(state, side).map(i => {
            const u = state.teams[side][i];
            const got = Math.min(amount, u.maxHp - u.hp);
            u.hp += got;
            ctx.events.push({ type: 'heal', side, idx: i, amount: got });
            return `${unitName(u)} +${got}（HP ${u.hp}/${u.maxHp}）`;
          });
          addLog(state, ctx, `［${skill.name}・吸収］${team(state, side)}前衛全員を回復：${hp.join('、')}`, 'heal');
        }
        damaged = true;
      } else if (eff.type === 'venomBurst') {
        // 毒の開花（2026-11-23〜）：毒の敵前衛に、残りの毒（1回の量×残り回数）の mult 倍をまとめて与えて毒を消す（防御・結界無視。これでは倒れる）
        const parts = frontAlive(state, targetSide).filter(i => state.teams[targetSide][i].poison).map(i => {
          const t = state.teams[targetSide][i];
          const dmg = Math.floor(t.poison.amount * t.poison.turns * (eff.mult || 1));
          delete t.poison;
          damageUnit(state, ctx, targetSide, i, dmg, false);
          return `${unitName(t)} ${dmg}（HP ${t.hp}/${t.maxHp}）`;
        });
        addLog(state, ctx, `［${skill.name}］${parts.length ? `毒が一気に回った：${parts.join('、')}` : '毒になっている敵前衛がいない'}`, 'damage');
        if (parts.length) damaged = true;
      } else if (eff.type === 'auspice') {
        // 瑞兆の雷光（2026-12-04〜）：敵前衛全員にダメージ。出目が大きいほど強い（属性倍率なし・結界は有効）
        const amt = auspiceAmount(state, eff);
        const parts = frontAlive(state, targetSide).map(i => {
          const t = state.teams[targetSide][i];
          const r = computeSkillDamage((amt + leaderSum(state, side, 'skillDamageBonus')) * unitAtk(user), false, t);
          damageUnit(state, ctx, targetSide, i, r.damage, r.barrier);
          return `${unitName(t)} ${r.damage}${r.barrier ? '（結界で半減）' : ''}（HP ${t.hp}/${t.maxHp}）`;
        });
        addLog(state, ctx, `［${skill.name}・数字${amt}］${team(state, targetSide)}前衛全員にダメージ：${parts.join('、') || '対象なし'}`, 'damage');
        damaged = true;
      } else if (eff.type === 'rampage') {
        // 鬼の大盃（2026-12-03〜）：敵前衛全員にダメージ。自分の HP が減っているほど強い（属性倍率なし・結界は有効）
        const amt = rampageAmount(eff, user);
        const parts = frontAlive(state, targetSide).map(i => {
          const t = state.teams[targetSide][i];
          const r = computeSkillDamage((amt + leaderSum(state, side, 'skillDamageBonus')) * unitAtk(user), false, t);
          damageUnit(state, ctx, targetSide, i, r.damage, r.barrier);
          return `${unitName(t)} ${r.damage}${r.barrier ? '（結界で半減）' : ''}（HP ${t.hp}/${t.maxHp}）`;
        });
        addLog(state, ctx, `［${skill.name}・数字${amt}］${team(state, targetSide)}前衛全員にダメージ：${parts.join('、') || '対象なし'}`, 'damage');
        damaged = true;
      } else if (eff.type === 'shackle') {
        // 悪い子の鎖（2026-12-07〜・クランプス専用）：敵の生存キャラ全員（後衛も）の固有スキルの待ちを value 増やす（各自の固有スキルの待ちの最大まで）
        const parts = aliveIndexes(state, targetSide).map(i => {
          const t = state.teams[targetSide][i];
          const max = unitChar(t).skill ? unitChar(t).skill.cd : 0;
          const before = t.cd || 0;
          t.cd = Math.min(max, before + eff.value);
          return t.cd > before ? `${unitName(t)}（あと${t.cd}）` : '';
        }).filter(Boolean);
        addLog(state, ctx, `［${skill.name}・鎖］${parts.length ? `${team(state, targetSide)}の固有スキルの待ちが${eff.value}増えた：${parts.join('、')}` : '待ちを増やせる敵はいなかった'}`, 'skill');
      } else if (eff.type === 'frostfall') {
        // 冬至の長き夜（2026-12-11〜・柊冠の冬王専用）：敵前衛全員に、それぞれ今の HP の percent% のダメージ（結界は有効。これでは倒れない）
        const parts = frontAlive(state, targetSide).filter(i => state.teams[targetSide][i].hp > 1).map(i => {
          const t = state.teams[targetSide][i];
          const r = computeSkillDamage(frostfallBase(eff, t), false, t);
          const dmg = Math.max(0, Math.min(r.damage, t.hp - 1));
          damageUnit(state, ctx, targetSide, i, dmg, r.barrier);
          return `${unitName(t)} ${dmg}${r.barrier ? '（結界で半減）' : ''}（HP ${t.hp}/${t.maxHp}）`;
        });
        addLog(state, ctx, `［${skill.name}・今のHPの${eff.percent}%］${team(state, targetSide)}前衛全員にダメージ：${parts.join('、') || '対象なし'}`, 'damage');
        damaged = true;
      } else if (eff.type === 'damage') {
        const targets = frontAlive(state, targetSide); // 処理開始時の敵前衛だけが対象
        const parts = targets.map(i => {
          const t = state.teams[targetSide][i];
          const r = computeSkillDamage((eff.amount + leaderSum(state, side, 'skillDamageBonus')) * unitAtk(user), eff.ignoreDefense, t);
          damageUnit(state, ctx, targetSide, i, r.damage, r.barrier);
          return `${unitName(t)} ${r.damage}${r.barrier ? '（結界で半減）' : ''}（HP ${t.hp}/${t.maxHp}）`;
        });
        addLog(state, ctx, `［${skill.name}${eff.ignoreDefense ? '・防御無視' : ''}］${team(state, targetSide)}前衛全員にダメージ：${parts.join('、')}`, 'damage');
        damaged = true;
      }
    }
    // リーダースキル punish（2026-12-07〜・クランプス専用）：敵が固有スキルを使うたび、使った敵に「リーダーの攻撃力×value」のダメージ
    //   （属性倍率・結界は関係なし。これでは倒れない＝HP1で止まる。リーダーが戦闘不能なら起きない）
    const punish = leaderSum(state, targetSide, 'punish');
    const pu = punish > 0 && state.phase !== 'over' ? state.teams[targetSide][state.leader[targetSide]] : null;
    if (pu && isAlive(pu) && user.hp > 1) {
      const dmg = Math.max(0, Math.min(punish * unitAtk(pu), user.hp - 1));
      user.hp -= dmg;
      if (dmg > 0) ctx.events.push({ type: 'damage', side, idx: userIdx, amount: dmg, punish: true });
      addLog(state, ctx, `［${unitChar(pu).leaderSkill.name}］${team(state, side)}の${unitName(user)}にお仕置き：${dmg}ダメージ（HP ${user.hp}/${user.maxHp}）`, 'damage');
    }
    if (damaged) afterAttack(state, ctx, side, 'action');
    return done(state, ctx);
  }

  function moveBlockReason(state, side, idx) {
    const unit = state.teams[side][idx];
    if (!unit) return '不正なキャラです';
    const r = actionBlockReason(state, side);
    if (r) return r;
    if (!isAlive(unit)) return '戦闘不能のため使えません';
    if (!isFront(state, side, idx)) return '通常技を使えるのは前衛だけです';
    return null;
  }

  // 通常技：前衛1体の「出目に対応する技」を1つだけ使う
  function useMove(state, side, idx) {
    const reason = moveBlockReason(state, side, idx);
    if (reason) return fail(reason);
    const unit = state.teams[side][idx];
    const ch = unitChar(unit);
    const move = unitMove(unit, state.dice);
    const boost = moveBoost(state, side, unit, move);
    const ctx = newCtx();
    state.moveUsed = true;
    addLog(state, ctx, `${team(state, side)}の${ch.name}の通常技［出目${state.dice}］「${move.name}」`, 'move');
    ctx.events.push(Object.assign({ type: 'move', side, idx, dice: state.dice, name: move.name }, move.fx ? { fx: move.fx.type } : {}, boost.pinch ? { pinch: true } : {}, boost.firstStrike ? { firstStrike: true } : {}));

    const targetSide = opp(side);
    let attacked = false;
    const fx = move.fx || null;
    if (move.atk > 0) {
      const targets = frontAlive(state, targetSide); // 攻撃開始時の敵前衛に一度だけ
      let total = 0;
      const parts = targets.map(i => {
        const t = state.teams[targetSide][i];
        const r = attackOn(move, boost, ch, t, unit);
        const dev = damageUnit(state, ctx, targetSide, i, r.damage, r.barrier, r.parts && r.parts.length > 1 ? { parts: r.parts, pursuit: !!r.pursuit } : null);
        total += r.damage;
        const notes = [];
        if (r.hits > 1) notes.push(`${r.hits}段`);
        if (r.pursuit) notes.push(`追撃+${r.pursuit}`);
        if (r.prey) notes.push('狩り場');
        if (dev.guts) notes.push('根性で耐えた');
        if (r.advantage) notes.push('属性有利');
        if (r.barrier) notes.push(r.barrier === 'quarter' ? '4分の1結界' : '結界で半減');
        // 毒・弱体（当たった敵に）
        if (t.hp > 0 && fx && fx.type === 'poison') {
          if (traitOf(t, 'poisonResist')) { notes.push('毒に強い'); dev.status = 'resist'; }
          else { t.poison = { amount: poisonAmount(state, side, fx.value, unit), turns: fx.turns }; notes.push('毒'); dev.status = 'poison'; }
        }
        if (t.hp > 0 && fx && fx.type === 'weaken') { t[fx.stat === 'heal' ? 'weakHeal' : 'weakAtk'] = { percent: fx.percent, turns: fx.turns }; notes.push(fx.stat === 'heal' ? '回復力ダウン' : '攻撃力ダウン'); dev.status = fx.stat === 'heal' ? 'weakHeal' : 'weakAtk'; }
        return `${unitName(t)} ${r.damage}${notes.length ? '（' + notes.join('・') + '）' : ''}（HP ${t.hp}/${t.maxHp}）`;
      });
      const boostNote = (boost.mult !== 1 || boost.bonus) ? `・強化後×${move.atk * boost.mult + boost.bonus}` : '';
      addLog(state, ctx, `［${move.name}・攻撃力${boost.power}×${move.atk}${boostNote}${boost.pinch ? '・反撃で2倍' : ''}${boost.firstStrike ? '・先手で1.5倍' : ''}］${team(state, targetSide)}前衛全員にダメージ：${parts.join('、')}`, 'damage');
      attacked = targets.length > 0;
      // 棘（相手のリーダースキル thorns）：通常技で与えたダメージの percent% が、使ったキャラに返る（棘では倒れない。HP1で止まる）
      const th = leaderEffects(state, targetSide).filter(e => e.type === 'thorns').reduce((a, e) => a + (e.percent || 0), 0);
      if (th > 0 && total > 0 && unit.hp > 1) {
        const back = Math.max(0, Math.min(Math.floor(total * th / 100), unit.hp - 1));
        if (back > 0) {
          unit.hp -= back;
          ctx.events.push({ type: 'damage', side, idx, amount: back, thorns: true });
          addLog(state, ctx, `［棘・${unitChar(state.teams[targetSide][state.leader[targetSide]]).leaderSkill.name}］${team(state, side)}の${unitName(unit)}に${back}ダメージが返った（HP ${unit.hp}/${unit.maxHp}）`, 'damage');
        }
      }
      // 吸収：与えたダメージの一部で自分を回復
      const dpct = drainPercent(state, side, move);
      if (dpct > 0 && total > 0 && unit.hp > 0) {
        const got = Math.min(Math.floor(total * dpct / 100), unit.maxHp - unit.hp);
        unit.hp += got;
        if (got > 0) ctx.events.push({ type: 'heal', side, idx, amount: got, drain: true, from: targets.slice() });
        addLog(state, ctx, `［吸収］${unitName(unit)}は${got}回復（HP ${unit.hp}/${unit.maxHp}）`, 'heal');
      }
    }
    // 守り：自分に4分の1結界
    if (fx && fx.type === 'guard' && unit.hp > 0) {
      unit.barrier = 'quarter';
      ctx.events.push({ type: 'barrier', side, idx, quarter: true });
      addLog(state, ctx, `${team(state, side)}の${unitName(unit)}に4分の1結界（次に受ける防げるダメージ1回を4分の1に）`, 'barrier');
    }
    if (move.heal > 0) {
      const healed = healFront(state, ctx, side, moveHealBase(state, side, move, null, unit), move.name);
      // 裁きの光（リーダースキル radiance・2026-11-23〜）：通常技で実際に回復した合計の percent% を、敵前衛全員にそれぞれ与える（属性倍率なし・結界は有効）
      const rp = leaderEffects(state, side).filter(e => e.type === 'radiance').reduce((a, e) => a + (e.percent || 0), 0);
      const rb = Math.floor(healed * rp / 100);
      if (rb > 0 && frontAlive(state, targetSide).length) {
        const parts = frontAlive(state, targetSide).map(i => {
          const t = state.teams[targetSide][i];
          const r = computeSkillDamage(rb, false, t);
          damageUnit(state, ctx, targetSide, i, r.damage, r.barrier, { radiance: true });
          return `${unitName(t)} ${r.damage}${r.barrier ? '（結界で半減）' : ''}（HP ${t.hp}/${t.maxHp}）`;
        });
        addLog(state, ctx, `［光・${unitChar(state.teams[side][state.leader[side]]).leaderSkill.name}］癒しの光が${team(state, targetSide)}前衛全員に：${parts.join('、')}`, 'damage');
        attacked = true;
      }
    }
    if (move.atk <= 0 && move.heal <= 0) addLog(state, ctx, '何も起こらなかった', 'info');

    // 技の効果をすべて処理してから、戦闘不能・勝敗・補充を判定
    if (!(attacked && afterAttack(state, ctx, side, 'endTurn'))) endTurn(state, ctx);
    return done(state, ctx);
  }

  // 前衛の補充（強制）：空いた前衛枠に生存後衛を1体ずつ出す。ターン・任意交代の回数は消費しない
  function chooseReplacement(state, side, idx) {
    if (state.phase !== 'replace' || !state.pendingReplace) return fail('今は前衛を補充する段階ではありません');
    if (state.pendingReplace.side !== side) return fail('補充するのは相手です');
    const unit = state.teams[side][idx];
    if (!isAlive(unit)) return fail('戦闘不能のキャラは出せません');
    if (isFront(state, side, idx)) return fail('そのキャラはすでに前衛です');
    const ctx = newCtx();
    state.front[side].push(idx);
    reveal(state, side, idx);
    state.pendingReplace.need--;
    addLog(state, ctx, `${team(state, side)}の前衛補充：${unitName(unit)}が前衛に出た`, 'switch');
    ctx.events.push({ type: 'switch', side, in: idx });
    if (state.pendingReplace.need <= 0 || !backAlive(state, side).length) {
      const resume = state.pendingReplace.resume;
      state.pendingReplace = null;
      if (resume === 'action') state.phase = 'action'; // 同じ出目で通常技へ戻る（スキルは使用済みのまま）
      else endTurn(state, ctx);
    }
    return done(state, ctx);
  }

  /* ---------- 画面表示用の予測（実処理と同じ計算） ---------- */
  function previewMove(state, side, idx, dice) {
    const d = dice || state.dice;
    const unit = state.teams[side][idx];
    if (!d || !unit) return null;
    const ch = unitChar(unit);
    const move = unitMove(unit, d);
    const targetSide = opp(side);
    const boost = moveBoost(state, side, unit, move, d);
    const attacks = move.atk > 0 ? frontAlive(state, targetSide).map(i => {
      const t = state.teams[targetSide][i];
      return Object.assign({ idx: i, name: unitName(t), hp: t.hp }, attackOn(move, boost, ch, t, unit));
    }) : [];
    const round = Math.max(1, fatigueRound(state, side));
    const healBase = moveHealBase(state, side, move, d, unit);
    const amount = fatiguedHeal(healBase, round);
    const heals = move.heal > 0 ? frontAlive(state, side).map(i => {
      const t = state.teams[side][i];
      return { idx: i, name: unitName(t), amount, effective: Math.min(amount, t.maxHp - t.hp) };
    }) : [];
    const dpct = move.atk > 0 ? drainPercent(state, side, move) : 0;
    const fxSrc = move.fx || (dpct > 0 ? { type: 'drain', percent: dpct, leader: true } : null);
    const fx = fxSrc ? Object.assign({}, fxSrc, fxSrc.type === 'poison' ? { amount: poisonAmount(state, side, fxSrc.value, unit) } : {},
      fxSrc.type === 'drain' ? { percent: dpct, amount: Math.min(Math.floor(attacks.reduce((a, x) => a + x.damage, 0) * dpct / 100), unit.maxHp - unit.hp) } : {},
      fxSrc.type === 'pinch' ? { active: !!boost.pinch } : {}) : null;
    return { dice: d, move, user: idx, attacks, heals, healBase, healPercent: healPercent(round), atkPow: unitAtk(unit), healPow: unitHeal(unit), fx,
      boosted: attacks.length ? attacks[0].boosted : (move.atk * boost.mult + boost.bonus) * boost.power };
  }

  function previewSkill(state, side, userIdx) {
    const unit = state.teams[side][userIdx];
    const skill = unitChar(unit).skill;
    let round = Math.max(1, fatigueRound(state, side));
    const targetSide = opp(side);
    return skill.effects.map(e => {
      if (e.type === 'fatigueReset') {
        const percent = healPercent(round);
        if (state.fatigueResetUsed && state.fatigueResetUsed[side]) return { type: 'fatigueReset', percent, after: percent, used: true };
        if (percent >= 100) return { type: 'fatigueReset', percent, after: percent, notYet: true };   // まだ疲労していない：消さずに取っておく
        round = e.rounds ? Math.max(1, round - e.rounds) : 1; // この後の回復は戻した後の割合
        return { type: 'fatigueReset', percent, after: healPercent(round) };
      }
      if (e.type === 'heal') {
        const base = (e.amount + leaderSum(state, side, 'skillHealBonus')) * unitHeal(unit);
        const amount = fatiguedHeal(base, round);
        return { type: 'heal', base, percent: healPercent(round), amount,
          targets: frontAlive(state, side).map(i => { const t = state.teams[side][i]; return { idx: i, name: unitName(t), effective: Math.min(amount, t.maxHp - t.hp) }; }) };
      }
      if (e.type === 'damage') {
        const base = (e.amount + leaderSum(state, side, 'skillDamageBonus')) * unitAtk(unit);
        return { type: 'damage', base, ignoreDefense: !!e.ignoreDefense,
          targets: frontAlive(state, targetSide).map(i => { const t = state.teams[targetSide][i]; const r = computeSkillDamage(base, e.ignoreDefense, t); return { idx: i, name: unitName(t), damage: r.damage, barrier: r.barrier }; }) };
      }
      if (e.type === 'auspice') {
        const amount = auspiceAmount(state, e);
        const base = (amount + leaderSum(state, side, 'skillDamageBonus')) * unitAtk(unit);
        return { type: 'auspice', amount, dice: state.dice || 0, base,
          targets: frontAlive(state, targetSide).map(i => { const t = state.teams[targetSide][i]; const r = computeSkillDamage(base, false, t); return { idx: i, name: unitName(t), damage: r.damage, barrier: r.barrier }; }) };
      }
      if (e.type === 'rampage') {
        const amount = rampageAmount(e, unit);
        const base = (amount + leaderSum(state, side, 'skillDamageBonus')) * unitAtk(unit);
        return { type: 'rampage', amount, extra: amount - e.amount, base,
          targets: frontAlive(state, targetSide).map(i => { const t = state.teams[targetSide][i]; const r = computeSkillDamage(base, false, t); return { idx: i, name: unitName(t), damage: r.damage, barrier: r.barrier }; }) };
      }
      if (e.type === 'curse') {
        return { type: 'curse', percent: e.percent, turns: e.turns,
          targets: frontAlive(state, targetSide).map(i => ({ idx: i, name: unitName(state.teams[targetSide][i]) })) };
      }
      if (e.type === 'cleanse') {
        return { type: 'cleanse', targets: frontAlive(state, side).map(i => { const t = state.teams[side][i]; return { idx: i, name: unitName(t), poison: !!t.poison, weak: !!(t.weakAtk || t.weakHeal) }; }) };
      }
      if (e.type === 'engulf') {
        const base = (e.amount + leaderSum(state, side, 'skillDamageBonus')) * unitAtk(unit);
        const i = engulfTarget(state, targetSide);
        return { type: 'engulf', base, targets: i === null ? [] : [{ idx: i, name: unitName(state.teams[targetSide][i]), damage: base }] };
      }
      if (e.type === 'siphon') {
        const base = (e.amount + leaderSum(state, side, 'skillDamageBonus')) * unitAtk(unit);
        const targets = frontAlive(state, targetSide).map(i => { const t = state.teams[targetSide][i]; const r = computeSkillDamage(base, false, t); return { idx: i, name: unitName(t), damage: r.damage, barrier: r.barrier }; });
        const heal = Math.floor(targets.reduce((a, t) => a + t.damage, 0) * e.percent / 100);
        return { type: 'siphon', base, percent: e.percent, heal, targets,
          allies: frontAlive(state, side).map(i => { const t = state.teams[side][i]; return { idx: i, name: unitName(t), effective: Math.min(heal, t.maxHp - t.hp) }; }) };
      }
      if (e.type === 'venomBurst') {
        return { type: 'venomBurst', mult: e.mult || 1,
          targets: frontAlive(state, targetSide).map(i => { const t = state.teams[targetSide][i]; return { idx: i, name: unitName(t), damage: t.poison ? Math.floor(t.poison.amount * t.poison.turns * (e.mult || 1)) : 0, poisoned: !!t.poison }; }) };
      }
      if (e.type === 'poison') {
        return { type: 'poison', amount: poisonAmount(state, side, e.value, unit), turns: e.turns,
          targets: frontAlive(state, targetSide).map(i => { const t = state.teams[targetSide][i]; return { idx: i, name: unitName(t), resist: !!traitOf(t, 'poisonResist') }; }) };
      }
      if (e.type === 'frostfall') {
        return { type: 'frostfall', percent: e.percent,
          targets: frontAlive(state, targetSide).map(i => { const t = state.teams[targetSide][i]; const r = computeSkillDamage(frostfallBase(e, t), false, t); return { idx: i, name: unitName(t), damage: Math.max(0, Math.min(r.damage, t.hp - 1)), barrier: r.barrier }; }) };
      }
      if (e.type === 'shackle') {
        return { type: 'shackle', value: e.value,
          targets: aliveIndexes(state, targetSide).map(i => { const t = state.teams[targetSide][i]; const max = unitChar(t).skill ? unitChar(t).skill.cd : 0; return { idx: i, name: unitName(t), cd: t.cd || 0, after: Math.min(max, (t.cd || 0) + e.value) }; }) };
      }
      if (e.type === 'barrier') {
        return { type: 'barrier', targets: frontAlive(state, side).map(i => ({ idx: i, name: unitName(state.teams[side][i]), already: !!state.teams[side][i].barrier })) };
      }
      return Object.assign({}, e);
    });
  }

  const Engine = {
    CONFIG, ELEMENTS, ELEMENT_ADVANTAGE, CHARACTERS, SIDES,
    createRng, rollDie, normalizeThrow, throwOffset, throwDie, opp, getChar, unitChar, isAlive, aliveIndexes, allDown, isFront, frontAlive, backAlive, clone,
    hasAdvantage, finalizeDamage, healPercent, fatiguedHeal, fatigueRound, computeAttack, computeSkillDamage,
    validateTeam, randomTeam, createBattle, frontRequired, suggestFormation, isBoss, BOSSES,
    rankParts, starsOf, movePower, fxCost, traitOf, reveal, isHidden, moveBoost, attackOn, unitAtk, unitHeal, defaultLoadout, loadoutPower, loadoutBudget, moveUnlockLevel, loadoutError, unitMove,
    leaderEffects, leaderAtkBonus, lowDiceBonus, attackBoost, moveHealBase,
    chooseFormation, rollInitiative, surrender, roll, swap, useSkill, useMove, chooseReplacement,
    clampLevel, levelMaxHp, levelAtkBonus, levelGrowth, basePower, baseMaxHp, charPower,
    actionBlockReason, swapBlockReason, skillBlockReason, moveBlockReason,
    previewMove, previewSkill
  };

  if (typeof module === 'object' && module.exports) module.exports = Engine;
  else global.RikuyouEngine = Engine;
})(typeof globalThis !== 'undefined' ? globalThis : this);
