// 戦闘ロジックの自動テスト（node --test tests/engine.test.js）
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../src/engine.js');
const CPU = require('../src/cpu.js');

// 指定した出目を必ず出す乱数
const fixed = d => () => (d - 1) / 6 + 0.01;
//          0 燎原(火)  1 月泉(聖光) 2 逆風(自然) 3 琥珀(自然) 4 宵闇(呪闇) 5 霧海(水)
const P = ['ryogen', 'gessen', 'gyakufu', 'kohaku', 'yoiyami', 'mukai'];
//          0 翠樹(自然) 1 雷鳴(聖光) 2 霧海(水) 3 琥珀(自然) 4 月泉(聖光) 5 燎原(火)
const C = ['suiju', 'raimei', 'mukai', 'kohaku', 'gessen', 'ryogen'];

// 技の順番・対象・端数などの仕組みを確かめるテストは、攻撃力・回復力を1、HPを元の大きさ（データの maxHp）にして行う。
// 攻撃力・回復力・HP の10倍は「攻撃力・回復力」のテストで確かめる
function oldScale(s) {
  ['player', 'cpu'].forEach(sd => s.teams[sd].forEach(u => { u.atkPow = 1; u.healPow = 1; u.hp = u.maxHp = E.getChar(u.charId).maxHp; }));
  return s;
}
function battle(fp = [0, 1, 2], fc = [0, 1, 2], p = P, c = C) {
  const s = oldScale(E.createBattle(p, c));
  // 既存の数値テストはリーダーなし（null）で行い、リーダースキルは専用のテストで確認する
  assert.ok(E.chooseFormation(s, 'player', fp, null).ok);
  assert.ok(E.chooseFormation(s, 'cpu', fc, null).ok);
  assert.ok(E.rollInitiative(s, playerFirst()).ok);
  return s;
}
const hps = (s, side) => s.teams[side].map(u => u.hp);
// 先攻・後攻のサイコロで、プレイヤーが先攻になる乱数（6 対 1）
const playerFirst = () => { const seq = [0.99, 0.01]; let k = 0; return () => seq[k++ % seq.length]; };

// CPUのターンを「何も起こらない／自分だけの行動」で消化する補助（出目指定で前衛の技を使う）
function cpuMove(s, dice, unit) {
  assert.equal(s.turnSide, 'cpu');
  assert.ok(E.roll(s, 'cpu', fixed(dice)).ok);
  const r = E.useMove(s, 'cpu', unit === undefined ? s.front.cpu[0] : unit);
  assert.ok(r.ok, r.error);
}
function playerMove(s, dice, unit) {
  assert.equal(s.turnSide, 'player');
  assert.ok(E.roll(s, 'player', fixed(dice)).ok);
  const r = E.useMove(s, 'player', unit === undefined ? s.front.player[0] : unit);
  assert.ok(r.ok, r.error);
}

test('6体編成と前衛3体・後衛3体の配置', () => {
  assert.throws(() => E.createBattle(P.slice(0, 5), C));
  assert.throws(() => E.createBattle(['ryogen', 'ryogen', 'gessen', 'kohaku', 'mukai', 'suiju'], C));
  const s = E.createBattle(P, C);
  assert.equal(s.phase, 'formation');
  assert.equal(E.roll(s, 'player', fixed(1)).ok, false, '配置前は数字を出せない');
  assert.equal(E.chooseFormation(s, 'player', [0, 1]).ok, false);
  assert.equal(E.chooseFormation(s, 'player', [0, 0, 1]).ok, false);
  assert.match(E.chooseFormation(s, 'player', [5, 3, 1]).error, /リーダー/, 'リーダーは必須');
  assert.equal(E.chooseFormation(s, 'player', [5, 3, 1], 9).ok, false);
  assert.ok(E.chooseFormation(s, 'player', [5, 3, 1], 1).ok);
  assert.equal(s.leader.player, 1);
  assert.equal(E.chooseFormation(s, 'player', [0, 1, 2], 0).ok, false, '配置は1回だけ');
  assert.equal(s.phase, 'formation');
  assert.ok(E.chooseFormation(s, 'cpu', [0, 1, 2], 4).ok);
  assert.equal(s.phase, 'initiative', '配置後は先攻・後攻のサイコロ');
  assert.equal(E.roll(s, 'player', fixed(1)).ok, false);
  assert.ok(E.rollInitiative(s, playerFirst()).ok);
  assert.equal(s.phase, 'roll');
  assert.equal(s.round, 1);
  assert.deepEqual(s.front.player, [5, 3, 1]);
  assert.deepEqual(E.backAlive(s, 'player'), [0, 2, 4]);
  s.teams.player.concat(s.teams.cpu).forEach(u => assert.equal(u.hp, u.maxHp));
});

test('数字を先に確定し、前衛の「その数字の技」を1つだけ使う', () => {
  const s = battle();
  assert.equal(E.useMove(s, 'player', 0).ok, false, '数字の前は使えない');
  assert.ok(E.roll(s, 'player', fixed(3)).ok);
  assert.equal(E.roll(s, 'player', fixed(6)).ok, false, '2回目の数字は出せない');
  assert.equal(s.dice, 3);
  assert.match(E.useMove(s, 'player', 3).error, /前衛だけ/, '後衛は通常技を使えない');
  const before = hps(s, 'cpu');
  assert.ok(E.useMove(s, 'player', 0).ok); // 燎原 3「紅蓮の一閃」攻撃32
  const dmg = before.map((h, i) => h - s.teams.cpu[i].hp);
  // 翠樹（自然）には火→自然で有利 32×1.05=33.6→34、雷鳴・霧海は等倍32。後衛は0
  assert.deepEqual(dmg, [34, 32, 32, 0, 0, 0]);
  assert.equal(s.log.filter(l => l.kind === 'move').length, 1, '技は1つだけ');
  assert.equal(s.turnSide, 'cpu');
  assert.equal(E.useMove(s, 'player', 1).ok, false, '同じターンに2つ目は使えない');
});

test('3体の技は合算されない（他の前衛の数値は無関係）', () => {
  const s = battle();
  E.roll(s, 'player', fixed(1));
  const before = hps(s, 'cpu');
  E.useMove(s, 'player', 2); // 逆風 1「風穿ち」攻撃40 のみ
  // 自然→水 有利：霧海 42、他 40
  assert.deepEqual(before.map((h, i) => h - s.teams.cpu[i].hp), [40, 40, 42, 0, 0, 0]);
});

test('回復は味方の生存前衛全員にそれぞれ全量・後衛と戦闘不能は対象外・上限あり', () => {
  const s = battle([0, 1, 2]);
  s.teams.player[0].hp = 50;   // 前衛
  s.teams.player[1].hp = 90;   // 前衛（上限100）
  s.teams.player[2].hp = 0;    // 前衛・戦闘不能
  s.teams.player[3].hp = 10;   // 後衛
  E.roll(s, 'player', fixed(1));
  E.useMove(s, 'player', 1);   // 月泉 1「泉の祝福」回復39
  assert.equal(s.teams.player[0].hp, 89);
  assert.equal(s.teams.player[1].hp, 100);
  assert.equal(s.teams.player[2].hp, 0, '戦闘不能は復活しない');
  assert.equal(s.teams.player[3].hp, 10, '後衛は回復しない');
});

test('攻撃と回復の両方を持つ技は両方処理する', () => {
  const s = battle();
  s.teams.player[0].hp = 60;
  E.roll(s, 'player', fixed(4));
  const before = hps(s, 'cpu');
  E.useMove(s, 'player', 1); // 月泉 4「満月の光」攻撃24＋回復16。聖光→（自然・聖光・水）は等倍
  assert.deepEqual(before.map((h, i) => h - s.teams.cpu[i].hp), [24, 24, 24, 0, 0, 0]);
  assert.equal(s.teams.player[0].hp, 76);
});

test('相手の攻撃は前衛全員にそれぞれ全量、後衛は受けない', () => {
  const s = battle();
  playerMove(s, 4, 0); // 燎原 4「息を整える」回復のみ
  const before = hps(s, 'player');
  cpuMove(s, 2, 1); // 雷鳴 2「雷の羽」攻撃20 聖光→（火・聖光・自然）等倍
  assert.deepEqual(before.map((h, i) => h - s.teams.player[i].hp), [20, 20, 20, 0, 0, 0]);
});

test('属性相性と防御は対象ごとに判定し、最後に四捨五入', () => {
  // 霧海（水）の攻撃：燎原（火）には有利、結界持ちには半減
  const s = battle([0, 1, 3], [0, 1, 2], P, ['ryogen', 'raimei', 'kohaku', 'suiju', 'gessen', 'mukai']);
  s.teams.cpu[1].barrier = true;
  s.teams.cpu[0].barrier = true;
  // 前衛に霧海を出してから攻撃（交代）
  E.roll(s, 'player', fixed(5));
  assert.ok(E.swap(s, 'player', 3, 5).ok);
  const before = hps(s, 'cpu');
  E.useMove(s, 'player', 5); // 霧海 5「深海の渦」攻撃34
  // 燎原：34×1.05×0.5=17.85→18、雷鳴：34×0.5=17、琥珀：34
  assert.deepEqual(before.map((h, i) => h - s.teams.cpu[i].hp), [18, 17, 34, 0, 0, 0]);
  assert.equal(s.teams.cpu[0].barrier, false, '結界は消費される');
  assert.equal(s.teams.cpu[1].barrier, false);
});

test('ダメージ計算の順序と端数処理', () => {
  assert.equal(E.finalizeDamage(40, true, false), 42);
  assert.equal(E.finalizeDamage(14, true, true), 7);   // 7.35 → 7
  assert.equal(E.finalizeDamage(30, true, false), 32); // 31.5 → 32
  assert.equal(E.finalizeDamage(13, false, true), 7);  // 6.5 → 7
  assert.ok(E.hasAdvantage('water', 'fire'));
  assert.ok(E.hasAdvantage('fire', 'nature'));
  assert.ok(E.hasAdvantage('nature', 'water'));
  assert.ok(E.hasAdvantage('holy', 'dark'));
  assert.ok(E.hasAdvantage('dark', 'holy'));
  assert.ok(!E.hasAdvantage('fire', 'water'), '不利による減少なし（等倍）');
  assert.ok(!E.hasAdvantage('thunder', 'fire'), '未設定の属性は等倍');
  const ryogen = E.getChar('ryogen');
  const nat = { charId: 'kohaku', barrier: false };
  const natB = { charId: 'kohaku', barrier: true };
  assert.equal(E.computeAttack(32, { mult: 2, bonus: 0 }, ryogen, nat).damage, 67);  // 64×1.05=67.2
  assert.equal(E.computeAttack(14, { mult: 1, bonus: 10 }, ryogen, nat).damage, 25); // (14+10)×1.05=25.2
  assert.equal(E.computeAttack(14, { mult: 1, bonus: 10 }, ryogen, natB).damage, 13); // 12.6
  assert.equal(E.computeAttack(0, { mult: 2, bonus: 10 }, ryogen, nat).damage, 0);
  assert.equal(E.computeSkillDamage(12, false, natB).damage, 6);
  assert.equal(E.computeSkillDamage(20, true, natB).damage, 20);
  assert.equal(E.CONFIG.ADVANTAGE_MULTIPLIER, 1.05);
  const orig = E.CONFIG.ADVANTAGE_MULTIPLIER;
  try { E.CONFIG.ADVANTAGE_MULTIPLIER = 1.5; assert.equal(E.finalizeDamage(40, true, false), 60); }
  finally { E.CONFIG.ADVANTAGE_MULTIPLIER = orig; }
});

test('予測表示と実際の結果が対象ごとに一致する', () => {
  const s = battle();
  s.teams.cpu[1].barrier = true;
  E.roll(s, 'player', fixed(3));
  E.useSkill(s, 'player', 0); // 紅蓮の誓い ×2
  const p = E.previewMove(s, 'player', 0);
  const before = hps(s, 'cpu');
  E.useMove(s, 'player', 0);
  p.attacks.forEach(a => assert.equal(before[a.idx] - s.teams.cpu[a.idx].hp, a.damage));
  assert.deepEqual(p.attacks.map(a => a.damage), [67, 32, 64]);
});

test('交代：HP・CD・結界を保持し、数字は変わらず、1ターン1回・スキルの前後どちらでも可', () => {
  const s = battle();
  s.teams.player[0].hp = 77;
  s.teams.player[0].cd = 2;
  s.teams.player[0].barrier = true;
  E.roll(s, 'player', fixed(2));
  assert.equal(E.swap(s, 'player', 0, 1).ok, false, '前衛同士は交代できない');
  assert.equal(E.swap(s, 'player', 3, 4).ok, false, '後衛同士は交代できない');
  s.teams.player[4].hp = 0;
  assert.equal(E.swap(s, 'player', 0, 4).ok, false, '戦闘不能は出せない');
  assert.ok(E.swap(s, 'player', 0, 3).ok);
  assert.equal(s.dice, 2, '交代で数字は変わらない');
  assert.deepEqual(s.front.player, [3, 1, 2]);
  assert.equal(s.teams.player[0].hp, 77);
  assert.equal(s.teams.player[0].cd, 2);
  assert.equal(s.teams.player[0].barrier, true, '結界は本人に残る');
  assert.equal(s.teams.player[3].barrier, false, '結界は移らない');
  assert.equal(E.swap(s, 'player', 1, 5).ok, false, '交代は1ターン1回');
  assert.equal(s.turnSide, 'player', '交代だけではターンは終わらない');
  // 新しく出た前衛の技が使える
  assert.equal(E.useMove(s, 'player', 0).ok, false, '下げたキャラは技を使えない');
  assert.ok(E.useMove(s, 'player', 3).ok);
  // スキル使用後でも交代できる（1ターン1回はそのまま）
  cpuMove(s, 4, 1); // 雷鳴 4 天雷42 … 前衛が被弾
  const s2 = battle();
  E.roll(s2, 'player', fixed(5));
  assert.ok(E.useSkill(s2, 'player', 0).ok);
  assert.ok(E.swap(s2, 'player', 1, 3).ok, 'スキルの後でも交代できる');
  // 通常技の後は不可（ターンが終わる）
  E.useMove(s2, 'player', 3);
  assert.equal(E.swap(s2, 'player', 3, 1).ok, false);
});

test('後衛に下がっても回復しない・CDは後衛でも進む', () => {
  const s = battle();
  E.roll(s, 'player', fixed(1));
  E.useSkill(s, 'player', 1); // 月泉の祝福 CD3（第1ターン）
  E.useMove(s, 'player', 2);
  cpuMove(s, 5); // 翠樹 5 森の目覚め 攻撃26 + 自分側回復
  E.roll(s, 'player', fixed(6));
  E.swap(s, 'player', 1, 3); // 月泉を後衛へ
  const hpBack = s.teams.player[1].hp;
  E.useMove(s, 'player', 3);
  cpuMove(s, 5);
  assert.equal(s.teams.player[1].hp, hpBack, '後衛は回復も被弾もしない');
  assert.equal(s.teams.player[1].cd, 1, '第3ターン開始：残り1（後衛でも進む）');
  E.roll(s, 'player', fixed(6));
  assert.match(E.skillBlockReason(s, 'player', 1), /再使用/, '後衛でもCDは有効');
  E.useMove(s, 'player', 3);
  cpuMove(s, 5);
  assert.equal(s.teams.player[1].cd, 0, '第4ターン：再使用可能');
});

test('複数体が同時に倒れたら補充し、補充キャラは直前の攻撃を受けない', () => {
  const s = battle();
  s.teams.cpu[0].hp = 5;
  s.teams.cpu[2].hp = 10;
  E.roll(s, 'player', fixed(6)); // 燎原 6 燃え尽きる刃 35（HP満タンなのでピンチの2倍はなし）
  E.useMove(s, 'player', 0);
  assert.equal(s.teams.cpu[0].hp, 0);
  assert.equal(s.teams.cpu[2].hp, 0);
  assert.equal(s.teams.cpu[1].hp, 105 - 35);
  assert.equal(s.phase, 'replace');
  assert.deepEqual(s.pendingReplace, { side: 'cpu', resume: 'endTurn', need: 2 });
  assert.deepEqual(s.front.cpu, [1]);
  // 補充中は他の操作ができない
  assert.equal(E.roll(s, 'cpu', fixed(1)).ok, false);
  assert.equal(E.useMove(s, 'player', 1).ok, false);
  assert.equal(E.chooseReplacement(s, 'player', 3).ok, false, '補充するのは相手');
  assert.equal(E.chooseReplacement(s, 'cpu', 0).ok, false, '戦闘不能は出せない');
  assert.equal(E.chooseReplacement(s, 'cpu', 1).ok, false, 'すでに前衛');
  const turns = s.turnCount.cpu;
  assert.ok(E.chooseReplacement(s, 'cpu', 3).ok);
  assert.equal(s.phase, 'replace');
  assert.ok(E.chooseReplacement(s, 'cpu', 5).ok);
  assert.deepEqual(s.front.cpu, [1, 3, 5]);
  assert.equal(s.teams.cpu[3].hp, s.teams.cpu[3].maxHp, '補充キャラは直前の攻撃を受けない');
  assert.equal(s.teams.cpu[5].hp, s.teams.cpu[5].maxHp);
  assert.equal(s.turnSide, 'cpu');
  assert.equal(s.turnCount.cpu, turns + 1, '補充はターンを消費しない（相手のターンが1回始まるだけ）');
  assert.equal(s.swapUsed, false);
});

test('後衛がいなければ前衛3体未満でも進行する', () => {
  const s = battle();
  [3, 4, 5].forEach(i => { s.teams.cpu[i].hp = 0; });
  s.teams.cpu[0].hp = 5;
  playerMove(s, 6, 0);
  assert.deepEqual(s.front.cpu, [1, 2]);
  assert.equal(s.phase, 'roll');
  assert.equal(s.turnSide, 'cpu');
  E.roll(s, 'cpu', fixed(4));
  assert.equal(E.useMove(s, 'cpu', 0).ok, false);
  assert.ok(E.useMove(s, 'cpu', 1).ok);
  // 前衛2体でも全員に当たる
  s.teams.cpu[1].hp = 1; s.teams.cpu[2].hp = 1;
  playerMove(s, 1, 0); // 火花 8
  assert.equal(s.phase, 'over');
  assert.equal(s.winner, 'player');
});

test('スキルで倒したら補充後、同じ数字で通常技に戻る（スキルの後も交代はできる）', () => {
  const s = battle([4, 0, 1]);
  s.teams.cpu[1].hp = 15;
  E.roll(s, 'player', fixed(2));
  const r = E.useSkill(s, 'player', 4); // 虚空の穿孔：敵前衛全員に20（防御無視）
  assert.ok(r.ok);
  assert.deepEqual(hps(s, 'cpu').slice(0, 3), [90, 0, 110]);
  assert.equal(s.phase, 'replace');
  assert.equal(s.pendingReplace.resume, 'action');
  E.chooseReplacement(s, 'cpu', 4);
  assert.equal(s.phase, 'action');
  assert.equal(s.dice, 2);
  assert.equal(s.skillUsed, true);
  assert.equal(E.useSkill(s, 'player', 0).ok, false, 'スキルは1ターン1回');
  assert.ok(E.swap(s, 'player', 0, 3).ok, 'スキルの後でも交代できる');
  assert.equal(E.swap(s, 'player', 3, 0).ok, false, '交代は1ターン1回');
  assert.equal(s.teams.cpu[4].hp, 100, '補充キャラはスキルを受けていない');
  assert.ok(E.useMove(s, 'player', 3).ok);
});

test('スキルだけで全滅したら通常技に進まず決着', () => {
  const s = battle([4, 0, 1]);
  s.teams.cpu.forEach((u, i) => { u.hp = i < 3 ? 20 : 0; });
  E.roll(s, 'player', fixed(1));
  E.useSkill(s, 'player', 4);
  assert.equal(s.phase, 'over');
  assert.equal(s.winner, 'player');
  assert.equal(E.useMove(s, 'player', 0).ok, false);
  assert.equal(E.roll(s, 'cpu', fixed(1)).ok, false);
});

test('固有スキル：後衛からも使える・1ターン1回・全体効果・結界は本人に紐づく', () => {
  const s = battle([2, 1, 0]);
  E.roll(s, 'player', fixed(1));
  assert.equal(E.skillBlockReason(s, 'player', 3), null, '後衛（琥珀）でもスキルを使える');
  assert.ok(E.useSkill(s, 'player', 3).ok); // 後衛の琥珀の結界：対象は味方前衛全員（本人は後衛なので付かない）
  assert.deepEqual(s.front.player, [2, 1, 0], 'スキル使用で前衛は変わらない');
  assert.deepEqual(s.teams.player.map(u => u.barrier), [true, true, true, false, false, false]);
  assert.match(E.useSkill(s, 'player', 1).error, /すでに固有スキル/);
  E.useMove(s, 'player', 1, 0);
  // 雷鳴のスキル（12・結界有効）で前衛3体とも半減して消費
  E.roll(s, 'cpu', fixed(1));
  const b = hps(s, 'player');
  E.useSkill(s, 'cpu', 1);
  assert.deepEqual(b.map((h, i) => h - s.teams.player[i].hp), [6, 6, 6, 0, 0, 0], '後衛の琥珀は被弾しない');
  assert.ok(s.teams.player.every(u => !u.barrier));
  // 回復スキルは前衛全員
  const s2 = battle();
  s2.teams.player.forEach(u => { u.hp = 30; });
  E.roll(s2, 'player', fixed(1));
  E.useSkill(s2, 'player', 1); // 月泉の祝福 35
  assert.deepEqual(hps(s2, 'player'), [65, 65, 65, 30, 30, 30]);
  // 防御無視は結界を消費しない
  const s3 = battle([4, 0, 1]);
  s3.teams.cpu[0].barrier = true;
  E.roll(s3, 'player', fixed(1));
  E.useSkill(s3, 'player', 4);
  assert.equal(s3.teams.cpu[0].barrier, true);
  assert.equal(s3.teams.cpu[0].hp, 90);
});

test('CD：待ち3を第1ターンに使うと第4ターンに再使用・相手ターンでは減らない', () => {
  const s = battle([3, 0, 1]);
  E.roll(s, 'player', fixed(4));
  E.useSkill(s, 'player', 3);
  assert.equal(s.teams.player[3].cd, 3);
  E.useMove(s, 'player', 0);
  assert.equal(s.teams.player[3].cd, 3, '相手のターン開始では減らない');
  cpuMove(s, 5);
  assert.equal(s.teams.player[3].cd, 2);
  playerMove(s, 4, 0); cpuMove(s, 5);
  assert.equal(s.teams.player[3].cd, 1);
  playerMove(s, 4, 0); cpuMove(s, 5);
  assert.equal(s.teams.player[3].cd, 0);
  E.roll(s, 'player', fixed(4));
  assert.ok(E.useSkill(s, 'player', 3).ok);
});

test('振り直しスキルだけが数字を変える', () => {
  const s = battle([2, 0, 1]);
  E.roll(s, 'player', fixed(4));
  assert.ok(E.useSkill(s, 'player', 2, fixed(1)).ok);
  assert.equal(s.dice, 1);
  assert.equal(s.teams.player[2].cd, 3);
  E.previewMove(s, 'player', 0); E.moveBlockReason(s, 'player', 3);
  assert.equal(s.dice, 1, '確認・選び直しでは変わらない');
});

test('翠樹の活力：前衛全員回復＋攻撃+10（攻撃0の技は加算なし）', () => {
  const s = battle([0, 1, 2], [0, 1, 2], ['suiju', 'gessen', 'gyakufu', 'kohaku', 'yoiyami', 'mukai'], ['ryogen', 'raimei', 'kohaku', 'suiju', 'gessen', 'mukai']);
  s.teams.player.forEach(u => { u.hp = 50; });
  E.roll(s, 'player', fixed(2)); // 棘の種 11（毒つき）
  E.useSkill(s, 'player', 0);
  assert.deepEqual(hps(s, 'player'), [70, 70, 70, 50, 50, 50]);
  const b = hps(s, 'cpu');
  E.useMove(s, 'player', 0); // (11+10)=21：燎原（火）等倍21、雷鳴21、琥珀21。続く相手のターンの始めに毒 3（攻撃力1×3）
  assert.deepEqual(b.map((h, i) => h - s.teams.cpu[i].hp), [24, 24, 24, 0, 0, 0]);
  assert.equal(s.teams.cpu[0].poison.turns, 2, '毒はあと2回');
});

test('回復疲労：16巡目90%、以降10ポイントずつ減り最低25%・切り捨て', () => {
  assert.equal(E.healPercent(15), 100);
  assert.equal(E.healPercent(16), 90);
  assert.equal(E.healPercent(17), 80);
  assert.equal(E.healPercent(23), 25);
  assert.equal(E.healPercent(60), 25);
  assert.equal(E.fatiguedHeal(39, 16), 35);
  const s = battle();
  s.round = 18; // 70%
  s.teams.player.forEach(u => { u.hp = 10; });
  E.roll(s, 'player', fixed(1));
  E.useSkill(s, 'player', 1); // 35 → 24
  assert.deepEqual(hps(s, 'player'), [34, 34, 34, 10, 10, 10]);
});

test('全滅で決着・新しい戦闘は初期状態', () => {
  const s = battle();
  s.teams.cpu.forEach((u, i) => { u.hp = i < 3 ? 1 : 0; });
  playerMove(s, 1, 0);
  assert.equal(s.phase, 'over');
  assert.equal(s.winner, 'player');
  assert.equal(E.swap(s, 'player', 0, 3).ok, false);
  const n = E.createBattle(P, C);
  assert.equal(n.round, 0);
  assert.equal(n.log.length, 0);
  assert.equal(n.dice, null);
  assert.deepEqual(n.front, { player: [], cpu: [] });
  n.teams.player.concat(n.teams.cpu).forEach(u => { assert.equal(u.hp, u.maxHp); assert.equal(u.cd, 0); assert.equal(u.barrier, false); });
});

test('キャラクターデータ（技8個以上・初期構成・リーダースキル・属性・副属性・説明文の対象範囲）', () => {
  assert.ok(E.CHARACTERS.length >= 8);
  assert.equal(new Set(E.CHARACTERS.map(c => c.id)).size, E.CHARACTERS.length, 'IDの重複');
  assert.equal(new Set(E.CHARACTERS.map(c => c.name)).size, E.CHARACTERS.length, '名前の重複');
  assert.equal(E.CONFIG.TEAM_SIZE, 6);
  assert.equal(E.CONFIG.FRONT_SIZE, 3);
  E.CHARACTERS.forEach(c => {
    assert.ok(c.moves.length >= 8, c.name + 'の技が8個未満');
    assert.equal(new Set(c.moves.map(m => m.name)).size, c.moves.length, '技名の重複');
    assert.equal(E.loadoutError(c.id, E.defaultLoadout(c.id)), null, '初期構成が上限内');
    assert.ok(c.leaderSkill && c.leaderSkill.name && c.leaderSkill.text && c.leaderSkill.effects.length);
    assert.ok(E.ELEMENTS[c.element]);
    assert.ok(Array.isArray(c.subTypes) && c.subTypes.length >= 1);
    c.skill.effects.forEach(e => {
      if (e.type === 'damage') assert.match(c.skill.text, /敵前衛全員/);
      if (e.type === 'heal' || e.type === 'barrier') assert.match(c.skill.text, /味方前衛全員/);
    });
  });
});

test('CPUは状態を書き換えずに判断し、戦闘不能を使わない・通常技は前衛のみ', () => {
  const s = battle();
  playerMove(s, 4, 0);
  s.teams.cpu[0].hp = 0;
  E.roll(s, 'cpu', fixed(2));
  const snap = JSON.stringify(s);
  const d = CPU.decide(s, 'cpu', E.createRng(1));
  assert.equal(JSON.stringify(s), snap);
  if (d.type === 'move' || d.type === 'skill') {
    const u = d.type === 'move' ? d.unit : d.user;
    assert.ok(s.teams.cpu[u].hp > 0);
    if (d.type === 'move') assert.ok(E.isFront(s, 'cpu', u));
  }
});

test('CPUは倒せるときに倒す', () => {
  const s = battle([0, 1, 2], [1, 0, 2]);
  playerMove(s, 4, 0);
  s.teams.player.forEach((u, i) => { u.hp = i < 3 ? 20 : 0; });
  E.roll(s, 'cpu', fixed(4)); // 雷鳴 天雷42 で前衛全滅＝勝利
  const rng = E.createRng(3);
  while (s.turnSide === 'cpu' && s.phase === 'action') assert.ok(CPU.act(s, 'cpu', rng).ok);
  assert.equal(s.winner, 'cpu');
});

test('CPU同士の自動対戦が決着まで進む（120戦）', () => {
  const rounds = [];
  for (let g = 0; g < 120; g++) {
    const rng = E.createRng(1000 + g);
    const s = E.createBattle(E.randomTeam(rng), E.randomTeam(rng));
    let steps = 0;
    while (s.phase !== 'over') {
      assert.ok(++steps < 3000, '決着しない');
      if (s.phase === 'initiative') { assert.ok(E.rollInitiative(s, rng).ok); continue; }
      const side = s.phase === 'formation' ? (s.front.player.length ? 'cpu' : 'player')
        : s.phase === 'replace' ? s.pendingReplace.side : s.turnSide;
      const r = CPU.act(s, side, rng);
      assert.ok(r.ok, r.error);
      if (s.phase === 'roll' || s.phase === 'action') {
        ['player', 'cpu'].forEach(sd => {
          assert.ok(s.front[sd].every(i => s.teams[sd][i].hp > 0), '行動中の前衛に戦闘不能がいない');
          assert.equal(s.front[sd].length, Math.min(3, E.aliveIndexes(s, sd).length), '前衛は可能な限り3体');
        });
      }
    }
    assert.ok(E.allDown(s, s.winner === 'player' ? 'cpu' : 'player'));
    rounds.push(s.round);
  }
  rounds.sort((a, b) => a - b);
  assert.ok(rounds[rounds.length >> 1] <= 20, '中央値が長すぎる: ' + rounds[rounds.length >> 1]);
});

test('★4 蒼泉の聖女：固有スキルで回復疲労をなくす・リーダースキルで毎ターン少し回復', () => {
  assert.equal(E.starsOf('aoizumi'), 4, '★4（合計196）');
  const team = ['aoizumi', 'gessen', 'gyakufu', 'kohaku', 'yoiyami', 'mukai'];
  const s = oldScale(E.createBattle(team, C));
  assert.ok(E.chooseFormation(s, 'player', [0, 1, 2], 0).ok); // リーダー：蒼泉の聖女
  assert.ok(E.chooseFormation(s, 'cpu', [0, 1, 2], null).ok);
  assert.ok(E.rollInitiative(s, playerFirst()).ok);
  // まだ疲労していない（10巡目）ときは、疲労を消す権利を使わずに回復だけする
  const early = JSON.parse(JSON.stringify(s));
  early.round = 10;
  assert.ok(E.roll(early, 'player', fixed(1)).ok);
  assert.equal(E.previewSkill(early, 'player', 0)[0].notYet, true);
  const re = E.useSkill(early, 'player', 0);
  assert.ok(re.ok, re.error);
  assert.equal(early.fatigueResetUsed.player, false, '取っておく');
  assert.equal(early.fatigueFrom.player, 0, '疲労の数え方は変えない');
  assert.ok(!re.events.some(e => e.type === 'fatigueReset'));
  // 回復疲労：20巡目は50%。スキルの予測では、疲労をなくした後の回復は100%
  s.round = 20;
  s.teams.player[1].hp = 40; s.teams.player[2].hp = 30;
  assert.ok(E.roll(s, 'player', fixed(1)).ok);
  assert.equal(E.healPercent(E.fatigueRound(s, 'player')), 50);
  const pv = E.previewSkill(s, 'player', 0);
  assert.deepEqual([pv[0].type, pv[0].percent, pv[1].amount], ['fatigueReset', 50, 20]);
  const r = E.useSkill(s, 'player', 0);
  assert.ok(r.ok, r.error);
  assert.equal(s.fatigueFrom.player, 20);
  assert.equal(E.healPercent(E.fatigueRound(s, 'player')), 100, '自分の回復は100%に戻る');
  assert.equal(E.healPercent(E.fatigueRound(s, 'cpu')), 50, '相手の疲労はそのまま');
  assert.ok(r.events.some(e => e.type === 'fatigueReset' && e.side === 'player'));
  assert.deepEqual([s.teams.player[1].hp, s.teams.player[2].hp], [60, 50], '疲労なしで20回復');
  // 疲労を消せるのは1戦に1回：2回目の予測・実行では疲労は変わらない
  assert.equal(s.fatigueResetUsed.player, true);
  const s2 = JSON.parse(JSON.stringify(s));
  s2.skillUsed = false; s2.teams.player[0].cd = 0; s2.round = 30;
  assert.equal(E.previewSkill(s2, 'player', 0)[0].used, true);
  assert.ok(E.useSkill(s2, 'player', 0).ok);
  assert.equal(s2.fatigueFrom.player, 20, '2回目は疲労を消さない');
  assert.ok(E.useMove(s, 'player', 2).ok);
  // 相手の行動のあと、自分のターンの開始時に前衛全員を5回復（満タンのキャラは0）
  s.teams.player[1].hp = 60;
  const before = s.teams.player.map(u => u.hp);
  assert.ok(E.roll(s, 'cpu', fixed(6)).ok);
  const r2 = E.useMove(s, 'cpu', s.front.cpu[2]);
  assert.ok(r2.ok, r2.error);
  assert.equal(s.turnSide, 'player');
  const regen = r2.events.filter(e => e.type === 'heal' && e.side === 'player');
  assert.ok(regen.length >= 1 && regen.every(e => e.amount <= 5), 'リーダーの回復は5まで');
  assert.ok(r2.logs.some(l => l.text.includes('泉のめぐみ')));
  void before;
});

// 投げ方（スワイプ）と出目：投げ方は入力に入るが、どの速さ帯でも 1〜6 は均等。不正な値は標準の投げ方
test('投げ方つきの出目：速さ帯ごとに1〜6が均等・不正な値は検証・同じ入力と乱数なら同じ・1ターン1回', () => {
  const bands = [[0, 0.33], [0.33, 0.66], [0.66, 1]];
  const N = 12000;
  const pick = (r, lo, hi) => lo + r() * (hi - lo);
  for (const [lo, hi] of bands) {
    const counts = [0, 0, 0, 0, 0, 0];
    const gameRng = E.createRng(1234 + lo * 100);
    const inputRng = E.createRng(99 + hi * 100);   // 投げ方は別の乱れで作る（人の手のばらつきの代わり）
    for (let i = 0; i < N; i++) {
      const t = { power: pick(inputRng, lo, hi), angle: pick(inputRng, -180, 180), dist: pick(inputRng, 0, 400) };
      counts[E.throwDie(gameRng, t) - 1]++;
    }
    // 期待値 2000。±7% を超える偏りがないこと（カイ二乗でも確認：自由度5、有意水準0.1%の境界 20.5 未満）
    const exp = N / 6;
    counts.forEach((c, k) => assert.ok(Math.abs(c - exp) < exp * 0.07, `速さ ${lo}〜${hi} の ${k + 1}：${c}`));
    const chi = counts.reduce((a, c) => a + (c - exp) ** 2 / exp, 0);
    assert.ok(chi < 20.5, `速さ ${lo}〜${hi} のカイ二乗 ${chi.toFixed(2)}`);
  }
  // 決まった1つの投げ方を繰り返しても、出目は均等（特定の投げ方が有利にならない）
  for (const t of [{ power: 1, angle: 0, dist: 400 }, { power: 0.1, angle: 90, dist: 20 }, { power: 0.55, angle: -45, dist: 120 }]) {
    const counts = [0, 0, 0, 0, 0, 0];
    const rng = E.createRng(77);
    for (let i = 0; i < 6000; i++) counts[E.throwDie(rng, t) - 1]++;
    counts.forEach(c => assert.ok(Math.abs(c - 1000) < 90, JSON.stringify(t) + ' ' + counts));
  }
  // 速さで出目が単純に決まらない：同じ乱数で、勢いだけ変えると別の目になることがある
  const seen = new Set();
  for (let p = 0; p <= 100; p += 5) seen.add(E.throwDie(() => 0.5, { power: p / 100, angle: 30, dist: 100 }));
  assert.ok(seen.size >= 4, '勢いを変えると出目が変わる');
  // 入力の検証：数でない・範囲外は丸めるか標準の投げ方（null）
  assert.equal(E.normalizeThrow(null), null);
  assert.equal(E.normalizeThrow({ power: 'abc', angle: 0, dist: 0 }), null);
  assert.equal(E.normalizeThrow({ power: NaN, angle: 0, dist: 0 }), null);
  assert.deepEqual(E.normalizeThrow({ power: 5, angle: 999, dist: -3 }), { power: 1, angle: 180, dist: 0 });
  assert.deepEqual(E.normalizeThrow({ power: 0.123456, angle: 12.6, dist: 33.4 }), { power: 0.12, angle: 13, dist: 33 });
  // 標準の投げ方（タップ・CPU）は今までの抽選と同じ
  for (let i = 0; i < 50; i++) { const a = E.createRng(i), b = E.createRng(i); assert.equal(E.throwDie(a, null), E.rollDie(b)); }
  // 同じ投げ方・同じ乱数なら同じ出目（ホストが1回だけ決め、ゲストは結果を受け取る）
  const t = { power: 0.7, angle: -120, dist: 210 };
  assert.equal(E.throwDie(E.createRng(5), t), E.throwDie(E.createRng(5), t));
  // 1ターンに1回：同じ依頼を再送しても2回目は失敗し、出目は変わらない
  const s = battle();
  assert.equal(s.turnSide, 'player');
  const r1 = E.roll(s, 'player', E.createRng(3), t);
  assert.ok(r1.ok);
  assert.deepEqual(r1.events.find(e => e.type === 'roll').throw, E.normalizeThrow(t));
  const d = s.dice;
  const r2 = E.roll(s, 'player', E.createRng(4), t);
  assert.equal(r2.ok, false);
  assert.equal(s.dice, d);
});

// 星4「暁星の占星術師」：出目を選ぶスキル（chooseDice）と、出目1・2で強くなるリーダー（lowDice）
test('暁星の占星術師：出目を選ぶ（1〜6の検証・1回だけ・CPUは一番よい数字）と、出目1・2のリーダー強化', () => {
  const team = ['akeboshi', 'gessen', 'gyakufu', 'kohaku', 'yoiyami', 'mukai'];
  const s = oldScale(E.createBattle(team, C));
  assert.ok(E.chooseFormation(s, 'player', [0, 1, 2], 0).ok);
  assert.ok(E.chooseFormation(s, 'cpu', [0, 1, 2], null).ok);
  assert.ok(E.rollInitiative(s, playerFirst()).ok);
  assert.ok(E.roll(s, 'player', fixed(3)).ok);
  assert.equal(s.dice, 3);
  // 数字なし・範囲外・小数は受け付けない（状態は変わらない）
  for (const bad of [undefined, {}, { dice: 0 }, { dice: 7 }, { dice: 2.5 }, { dice: 'x' }]) {
    const r = E.useSkill(s, 'player', 0, null, bad);
    assert.equal(r.ok, false, JSON.stringify(bad));
    assert.equal(s.dice, 3); assert.equal(s.skillUsed, false); assert.equal(s.teams.player[0].cd, 0);
  }
  // リーダー（出目1・2で攻撃+6・回復+6）：出目3では加算なし
  const atk3 = E.previewMove(s, 'player', 1, 3), atk1 = E.previewMove(s, 'player', 1, 1);
  if (atk1.move.atk > 0) assert.equal(atk1.boosted, atk1.move.atk + 6, '出目1は攻撃+6');
  if (atk3.move.atk > 0) assert.equal(atk3.boosted, atk3.move.atk, '出目3は加算なし');
  if (atk1.move.heal > 0) assert.equal(atk1.healBase, atk1.move.heal + 6, '出目1は回復+6');
  // 選んだ数字になる。待ち時間が付き、2回目は使えない
  const r = E.useSkill(s, 'player', 0, null, { dice: 1 });
  assert.ok(r.ok);
  assert.equal(s.dice, 1);
  assert.deepEqual(r.events.find(e => e.type === 'roll'), { type: 'roll', side: 'player', value: 1, reroll: true, chosen: true });
  assert.equal(s.teams.player[0].cd, E.getChar('akeboshi').skill.cd);
  assert.equal(E.useSkill(s, 'player', 0, null, { dice: 6 }).ok, false);
  assert.equal(s.dice, 1);
  // 通常技に出目1のリーダー強化が入る
  const hp0 = s.teams.cpu[s.front.cpu[0]].hp;
  const pv = E.previewMove(s, 'player', s.front.player[1]);
  assert.ok(E.useMove(s, 'player', s.front.player[1]).ok);
  if (pv.attacks.length) assert.equal(hp0 - s.teams.cpu[s.front.cpu[0]].hp, pv.attacks[0].damage);
  // CPU：出目を選ぶスキルを使うときは、1〜6を試して一番よい数字を選ぶ（使ったら必ず有効な数字）
  const c = E.createBattle(C, team);
  assert.ok(E.chooseFormation(c, 'player', [0, 1, 2], null).ok);
  assert.ok(E.chooseFormation(c, 'cpu', [0, 1, 2], 0).ok);
  assert.ok(E.rollInitiative(c, () => 0.01).ok);
  if (c.turnSide !== 'cpu') { c.turnSide = 'cpu'; }
  c.phase = 'roll'; c.dice = null;
  assert.ok(E.roll(c, 'cpu', fixed(2)).ok);
  const d = CPU.decide(c, 'cpu', () => 0.5);
  if (d.type === 'skill' && d.user === 0) assert.ok(d.dice >= 1 && d.dice <= 6, 'CPUは数字も決める');
  const res = CPU.act(c, 'cpu', () => 0.5);
  assert.ok(res.ok);
});

// 星4「千年樹の古精」（2026-11-22）：毒のスキル（poison）と、棘のリーダー（thorns）
test('千年樹の古精：スキルで敵前衛全員にダメージと毒（毒に強い敵には効かない）', () => {
  const team = ['sennenju', 'gessen', 'gyakufu', 'kohaku', 'yoiyami', 'ryogen'];
  const s = oldScale(E.createBattle(team, ['raimei', 'mukai', 'gessen', 'kohaku', 'suiju', 'ryogen']));
  assert.ok(E.chooseFormation(s, 'player', [0, 1, 2], null).ok);
  assert.ok(E.chooseFormation(s, 'cpu', [0, 1, 2], null).ok);
  assert.ok(E.rollInitiative(s, playerFirst()).ok);
  assert.ok(E.roll(s, 'player', fixed(3)).ok);
  const pv = E.previewSkill(s, 'player', 0);
  assert.deepEqual(pv.map(p => p.type), ['damage', 'poison']);
  assert.equal(pv[1].amount, 3);
  assert.deepEqual(pv[1].targets.map(t => t.resist), [false, true, false], '霧海の旅人は毒に強い');
  const r = E.useSkill(s, 'player', 0, null);
  assert.ok(r.ok);
  const cpu = s.teams.cpu;
  assert.deepEqual(cpu[0].poison, { amount: 3, turns: 3 });
  assert.equal(cpu[1].poison, undefined);
  assert.deepEqual(cpu[2].poison, { amount: 3, turns: 3 });
  const dmg = r.events.filter(e => e.type === 'damage');
  assert.deepEqual(dmg.map(e => e.status), ['poison', 'resist', 'poison'], 'ダメージの表示に毒を添える');
});

test('千年樹の古精（リーダー）：通常技で受けたダメージの15%が、使った敵に返る（HP1で止まる）', () => {
  const team = ['sennenju', 'gessen', 'gyakufu', 'kohaku', 'yoiyami', 'ryogen'];
  const s = oldScale(E.createBattle(C, team));
  assert.ok(E.chooseFormation(s, 'player', [0, 1, 2], null).ok);
  assert.ok(E.chooseFormation(s, 'cpu', [0, 1, 2], 0).ok);
  assert.ok(E.rollInitiative(s, playerFirst()).ok);
  // 翠樹の薬師の攻撃の技の出目を探す
  const d = [1, 2, 3, 4, 5, 6].find(x => E.unitMove(s.teams.player[0], x).atk > 0);
  assert.ok(E.roll(s, 'player', fixed(d)).ok);
  const pv = E.previewMove(s, 'player', 0);
  const total = pv.attacks.reduce((a, x) => a + x.damage, 0);
  const hp0 = s.teams.player[0].hp;
  const r = E.useMove(s, 'player', 0);
  assert.ok(r.ok);
  const back = Math.min(Math.floor(total * 15 / 100), hp0 - 1);
  assert.equal(hp0 - s.teams.player[0].hp, back);
  if (back > 0) assert.ok(r.events.some(e => e.type === 'damage' && e.side === 'player' && e.thorns && e.amount === back));
  // HP1 では返らない（棘では倒れない）
  const t = oldScale(E.createBattle(C, team));
  assert.ok(E.chooseFormation(t, 'player', [0, 1, 2], null).ok);
  assert.ok(E.chooseFormation(t, 'cpu', [0, 1, 2], 0).ok);
  assert.ok(E.rollInitiative(t, playerFirst()).ok);
  t.teams.player[0].hp = 1;
  assert.ok(E.roll(t, 'player', fixed(d)).ok);
  assert.ok(E.useMove(t, 'player', 0).ok);
  assert.equal(t.teams.player[0].hp, 1);
});

// 星4「虚ろの魂喰らい」「腐れ沼の毒蛇姫」（2026-11-23）：吸収（leech・siphon）と毒（poisonBoost・venomBurst）
function star4Battle(team, leader) {
  const s = oldScale(E.createBattle(team, C));
  assert.ok(E.chooseFormation(s, 'player', [0, 1, 2], leader).ok);
  assert.ok(E.chooseFormation(s, 'cpu', [0, 1, 2], null).ok);
  assert.ok(E.rollInitiative(s, playerFirst()).ok);
  return s;
}
test('虚ろの魂喰らい：全部の技が吸収で、星4', () => {
  const ch = E.getChar('tamakui');
  assert.equal(E.starsOf('tamakui'), 4);
  assert.ok(ch.moves.every(m => m.fx && m.fx.type === 'drain' && m.atk > 0));
  assert.equal(E.loadoutError('tamakui', E.defaultLoadout('tamakui')), null);
});
test('虚ろの魂喰らい（リーダー）：吸収の無い技にも5%の吸収がつく', () => {
  const s = star4Battle(['ryogen', 'tamakui', 'gessen', 'kohaku', 'yoiyami', 'mukai'], 1);
  s.teams.player[0].hp = 50;
  const d = [1, 2, 3, 4, 5, 6].find(x => { const m = E.unitMove(s.teams.player[0], x); return m.atk > 0 && !m.fx; });
  assert.ok(E.roll(s, 'player', fixed(d)).ok);
  const pv = E.previewMove(s, 'player', 0);
  const total = pv.attacks.reduce((a, x) => a + x.damage, 0);
  assert.equal(pv.fx.type, 'drain');
  assert.equal(pv.fx.percent, 5);
  const r = E.useMove(s, 'player', 0);
  assert.ok(r.ok);
  assert.equal(s.teams.player[0].hp, 50 + Math.floor(total * 5 / 100));
});
test('虚ろの魂喰らい：スキルで敵前衛全員にダメージ、合計の15%で味方前衛全員が回復', () => {
  const s = star4Battle(['tamakui', 'gessen', 'gyakufu', 'kohaku', 'yoiyami', 'ryogen'], null);
  s.teams.player.slice(0, 3).forEach(u => { u.hp = 20; });
  assert.ok(E.roll(s, 'player', fixed(3)).ok);
  const pv = E.previewSkill(s, 'player', 0);
  assert.equal(pv[0].type, 'siphon');
  const total = pv[0].targets.reduce((a, t) => a + t.damage, 0);
  assert.equal(pv[0].heal, Math.floor(total * 15 / 100));
  const hpC = s.teams.cpu.slice(0, 3).map(u => u.hp);
  assert.ok(E.useSkill(s, 'player', 0, null).ok);
  assert.deepEqual(s.teams.cpu.slice(0, 3).map((u, i) => hpC[i] - u.hp), pv[0].targets.map(t => t.damage));
  s.teams.player.slice(0, 3).forEach(u => assert.equal(u.hp, Math.min(u.maxHp, 20 + pv[0].heal)));
});
test('腐れ沼の毒蛇姫：全部の技が毒で、長い毒は新しい毒で上書きされる', () => {
  const ch = E.getChar('dokujahime');
  assert.equal(E.starsOf('dokujahime'), 4);
  assert.ok(ch.moves.every(m => m.fx && m.fx.type === 'poison' && m.atk > 0));
  assert.equal(E.loadoutError('dokujahime', E.defaultLoadout('dokujahime')), null);
  assert.ok(ch.moves.some(m => m.fx.turns >= 10), '長く効く毒がある');
  const s = star4Battle(['dokujahime', 'gessen', 'gyakufu', 'kohaku', 'yoiyami', 'ryogen'], null);
  assert.ok(E.roll(s, 'player', fixed(2)).ok);   // 沼の瘴気：毒2×10回
  assert.ok(E.useMove(s, 'player', 0).ok);
  assert.deepEqual(s.teams.cpu[1].poison, { amount: 2, turns: 9 }, '翠樹の薬師は毒に強いので雷鳴の渡り鳥で。相手のターンの始めに1回減る');
  s.turnSide = 'player'; s.phase = 'roll'; s.moveUsed = false; s.dice = null;
  assert.ok(E.roll(s, 'player', fixed(1)).ok);   // 毒蛇の牙：毒4×3回で上書き
  assert.ok(E.useMove(s, 'player', 0).ok);
  assert.deepEqual(s.teams.cpu[1].poison, { amount: 4, turns: 2 });
});
test('腐れ沼の毒蛇姫（リーダー）：味方の毒の1回の量が1.5倍', () => {
  const s = star4Battle(['dokujahime', 'gessen', 'gyakufu', 'kohaku', 'yoiyami', 'ryogen'], 0);
  assert.ok(E.roll(s, 'player', fixed(2)).ok);
  assert.equal(E.previewMove(s, 'player', 0).fx.amount, 3);
  assert.ok(E.useMove(s, 'player', 0).ok);
  assert.deepEqual(s.teams.cpu[1].poison, { amount: 3, turns: 9 });
});
test('腐れ沼の毒蛇姫：毒の開花で残りの毒の3倍をまとめて与え、毒は消える（これでは倒れる）', () => {
  const s = star4Battle(['dokujahime', 'gessen', 'gyakufu', 'kohaku', 'yoiyami', 'ryogen'], null);
  const cpu = s.teams.cpu;
  cpu[0].poison = { amount: 2, turns: 5 };
  cpu[1].hp = 10; cpu[1].poison = { amount: 4, turns: 3 };
  assert.ok(E.roll(s, 'player', fixed(3)).ok);
  const pv = E.previewSkill(s, 'player', 0);
  assert.deepEqual(pv[0].targets.map(t => t.damage), [30, 36, 0]);
  const hp0 = cpu[0].hp, hp2 = cpu[2].hp;
  assert.ok(E.useSkill(s, 'player', 0, null).ok);
  assert.equal(hp0 - cpu[0].hp, 30);
  assert.equal(cpu[0].poison, undefined);
  assert.equal(cpu[1].hp, 0, '毒の開花では倒れる');
  assert.equal(cpu[2].hp, hp2, '毒の無い敵には何もしない');
});

// 星4「天穹の大司祭」（2026-11-23）：浄化のスキル（cleanse）と、癒しの光のリーダー（radiance）
test('天穹の大司祭：星4で、初期構成が技力の上限内', () => {
  assert.equal(E.starsOf('daishisai'), 4);
  assert.equal(E.loadoutError('daishisai', E.defaultLoadout('daishisai')), null);
});
test('天穹の大司祭：スキルで味方前衛全員の毒・弱体を消して回復', () => {
  const s = star4Battle(['daishisai', 'gessen', 'gyakufu', 'kohaku', 'yoiyami', 'ryogen'], null);
  const pl = s.teams.player;
  pl[0].hp = 30; pl[1].poison = { amount: 3, turns: 2 }; pl[2].weakAtk = { percent: 30, turns: 2 }; pl[2].weakHeal = { percent: 30, turns: 2 };
  pl[3].poison = { amount: 3, turns: 2 };   // 後衛は対象外
  assert.ok(E.roll(s, 'player', fixed(3)).ok);
  const pv = E.previewSkill(s, 'player', 0);
  assert.deepEqual(pv.map(p => p.type), ['cleanse', 'heal']);
  assert.deepEqual(pv[0].targets.map(t => [t.poison, t.weak]), [[false, false], [true, false], [false, true]]);
  const r = E.useSkill(s, 'player', 0, null);
  assert.ok(r.ok);
  assert.equal(pl[1].poison, undefined);
  assert.equal(pl[2].weakAtk, undefined);
  assert.equal(pl[2].weakHeal, undefined);
  assert.deepEqual(pl[3].poison, { amount: 3, turns: 2 });
  assert.equal(pl[0].hp, 30 + 14);
  assert.deepEqual(r.events.filter(e => e.type === 'status').map(e => [e.idx, e.status]), [[1, 'cleanse'], [2, 'cleanse']]);
});
test('天穹の大司祭（リーダー）：通常技で回復した合計の15%が、敵前衛全員にダメージ', () => {
  const s = star4Battle(['gessen', 'daishisai', 'gyakufu', 'kohaku', 'yoiyami', 'ryogen'], 1);
  s.teams.player.slice(0, 3).forEach(u => { u.hp = 10; });
  const d = [1, 2, 3, 4, 5, 6].find(x => { const m = E.unitMove(s.teams.player[0], x); return m.heal > 0 && m.atk === 0; });
  assert.ok(E.roll(s, 'player', fixed(d)).ok);
  const hpC = s.teams.cpu.slice(0, 3).map(u => u.hp);
  const r = E.useMove(s, 'player', 0);
  assert.ok(r.ok);
  const healed = r.events.filter(e => e.type === 'heal' && e.side === 'player').reduce((a, e) => a + e.amount, 0);
  const dmg = Math.floor(healed * 15 / 100);
  assert.ok(dmg > 0);
  assert.deepEqual(s.teams.cpu.slice(0, 3).map((u, i) => hpC[i] - u.hp), [dmg, dmg, dmg]);
  assert.ok(r.events.some(e => e.type === 'damage' && e.side === 'cpu' && e.radiance));
  // リーダーでなければ光は出ない
  const t = star4Battle(['gessen', 'daishisai', 'gyakufu', 'kohaku', 'yoiyami', 'ryogen'], null);
  t.teams.player.slice(0, 3).forEach(u => { u.hp = 10; });
  assert.ok(E.roll(t, 'player', fixed(d)).ok);
  const hpT = t.teams.cpu.map(u => u.hp);
  assert.ok(E.useMove(t, 'player', 0).ok);
  assert.deepEqual(t.teams.cpu.map(u => u.hp), hpT);
});

// 技の効果（2026-11-09）：吸収・毒・弱体・連撃・ピンチ・4分の1結界
const FXT = ['kyuuketsu', 'senpu', 'kokuyou', 'kohaku', 'mukai', 'sabakuou'];
function fxBattle(front) {
  const s = oldScale(E.createBattle(FXT, C));
  assert.ok(E.chooseFormation(s, 'player', front, null).ok);
  assert.ok(E.chooseFormation(s, 'cpu', [0, 1, 2], null).ok);
  assert.ok(E.rollInitiative(s, playerFirst()).ok);
  return s;
}
test('技の効果：吸収は与えたダメージの合計の30%を自分が回復', () => {
  const s = fxBattle([0, 1, 2]);
  s.teams.player[0].hp = 50;
  E.roll(s, 'player', fixed(1)); // 吸血の牙 18（吸収）
  const pv = E.previewMove(s, 'player', 0);
  assert.equal(pv.fx.type, 'drain');
  const b = hps(s, 'cpu');
  const res = E.useMove(s, 'player', 0);
  const total = b.reduce((a, h, i) => a + h - s.teams.cpu[i].hp, 0);
  const hv = res.events.find(e => e.type === 'heal' && e.drain);
  assert.ok(hv && hv.from.length >= 1, '演出用：吸収の回復には、吸い取った相手が入る');
  assert.equal(s.teams.player[0].hp, 50 + Math.floor(total * 30 / 100));
  assert.equal(pv.fx.amount, Math.floor(total * 30 / 100), '予測と同じ');
});
test('技の効果：毒は相手のターンの始めに減り、毒では倒れない。回数が終われば消える', () => {
  const s = fxBattle([5, 1, 2]);
  E.roll(s, 'player', fixed(5)); // 灼熱の陽射し（毒：攻撃力1×3 を3回）
  E.useMove(s, 'player', 5);
  assert.equal(s.teams.cpu[0].poison, undefined, '翠樹の薬師は「毒に強い」（特性）で毒にならない');
  const t = s.teams.cpu[1];   // 雷鳴の渡り鳥
  assert.equal(t.poison.turns, 2, '相手のターンの始めに1回減った');
  t.hp = 2;
  cpuMove(s, 1);        // 相手の行動
  playerMove(s, 1, 1);  // 自分の行動 → 相手のターンの始めに毒
  assert.equal(t.hp, 1, '毒では倒れない（HP1で止まる）');
  cpuMove(s, 1);
  playerMove(s, 1, 1);
  assert.equal(t.poison, undefined, '3回で消える');
});
test('技の効果：攻撃力ダウンは相手の攻撃を下げ、相手のターン2回で戻る', () => {
  const s = fxBattle([4, 1, 2]);
  E.roll(s, 'player', fixed(3)); // 波の刃（攻撃力25%ダウン）
  E.useMove(s, 'player', 4);
  const t = s.teams.cpu[0];
  assert.deepEqual(t.weakAtk, { percent: 25, turns: 2 });
  t.atkPow = 10;
  assert.equal(E.unitAtk(t), 8, '10の25%ダウン→7.5→8');
  cpuMove(s, 1, 0);
  assert.equal(t.weakAtk.turns, 1, '相手のターンが終わると1減る');
  playerMove(s, 1, 1);
  cpuMove(s, 1, 0);
  assert.equal(t.weakAtk, undefined);
  assert.equal(E.unitAtk(t), 10);
});
test('技の効果：3段攻撃は結界を最初の1回だけ軽くして消す', () => {
  const s = fxBattle([1, 0, 2]);
  s.turnCount.player = 2;   // 紅炎の戦斧士の「先手」（最初のターンだけ1.5倍）を外して確かめる
  s.teams.cpu[0].barrier = true;
  E.roll(s, 'player', fixed(3)); // 炎の薙ぎ払い 22（3段）
  const pv = E.previewMove(s, 'player', 1);
  const b = hps(s, 'cpu');
  const res = E.useMove(s, 'player', 1);
  const dmg = b.map((h, i) => h - s.teams.cpu[i].hp);
  // 演出用：技の効果の種類と、1回ずつのダメージ（合計と一致）
  assert.equal(res.events.find(e => e.type === 'move').fx, 'multi');
  const d0 = res.events.find(e => e.type === 'damage' && e.idx === 0);
  assert.equal(d0.parts.length, 3);
  assert.equal(d0.parts.reduce((x, y) => x + y, 0), d0.amount);
  // 結界の相手（翠樹・自然＝猛火の有利×1.05）：22/3 を3回（1回目だけ半分）
  assert.equal(dmg[0], Math.round(22 / 3 * 1.05 / 2) + 2 * Math.round(22 / 3 * 1.05));
  assert.equal(s.teams.cpu[0].barrier, false, '結界は消える');
  assert.deepEqual(pv.attacks.map(a => a.damage), dmg.slice(0, 3), '予測と同じ');
  assert.equal(pv.attacks[0].hits, 3);
});
test('技の効果：ピンチ（HP30%以下）で攻撃2倍', () => {
  const s = fxBattle([2, 0, 1]);
  E.roll(s, 'player', fixed(4)); // 夜断ち 29（ピンチ）
  assert.equal(E.previewMove(s, 'player', 2).attacks[2].damage, 29, '満タンでは通常（霧海は等倍）');
  s.teams.player[2].hp = Math.floor(s.teams.player[2].maxHp * 0.3);
  const pv = E.previewMove(s, 'player', 2);
  assert.equal(pv.fx.active, true);
  assert.equal(pv.attacks[2].damage, 58, '2倍');
});
test('技の効果：4分の1結界は次に受ける攻撃1回を4分の1にする', () => {
  const s = fxBattle([3, 0, 1]);
  E.roll(s, 'player', fixed(5)); // 守人の息吹（4分の1結界）
  E.useMove(s, 'player', 3);
  assert.equal(s.teams.player[3].barrier, 'quarter');
  const before = s.teams.player[3].hp;
  assert.ok(E.roll(s, 'cpu', fixed(5)).ok);
  const mv = E.unitMove(s.teams.cpu[0], 5);
  E.useMove(s, 'cpu', 0);
  if (mv.atk > 0) {
    assert.equal(before - s.teams.player[3].hp, Math.round(mv.atk * 0.25 * (E.hasAdvantage('nature', 'nature') ? 1.05 : 1)));
    assert.equal(s.teams.player[3].barrier, false);
  }
});
test('技の効果：効果の分だけ技力に数え、★の決め方（攻撃・回復の平均）には入れない', () => {
  const m = E.getChar('kyuuketsu').moves[0];
  assert.equal(E.movePower(m), m.atk + m.heal + D_COST().drain);
  E.CHARACTERS.forEach(c => assert.equal(E.loadoutError(c.id, E.defaultLoadout(c.id)), null, c.name));
  // 全部の技が同じ効果の★4（虚ろの魂喰らい・腐れ沼の毒蛇姫。2026-11-23・利用者の希望）だけは別
  const ALL_FX = ['tamakui', 'dokujahime'];
  E.CHARACTERS.filter(c => !ALL_FX.includes(c.id)).forEach(c => assert.ok(c.moves.filter(x => x.fx).length <= 2, c.name + 'の効果付きの技は2つまで'));
});
function D_COST() { return E.CONFIG.MOVE_FX_COST; }

// 特性・反撃（2026-11-09）
test('特性：追撃は相手がピンチなら、もう1回（1回目の半分）', () => {
  const s = oldScale(E.createBattle(['ryogen', 'gessen', 'gyakufu', 'kohaku', 'yoiyami', 'mukai'], C));
  E.chooseFormation(s, 'player', [0, 1, 2], null); E.chooseFormation(s, 'cpu', [0, 1, 2], null); E.rollInitiative(s, playerFirst());
  s.turnCount.player = 2;
  s.teams.cpu[1].hp = 30;   // 雷鳴（最大105）はピンチ
  E.roll(s, 'player', fixed(2)); // 斬り払い 14
  const pv = E.previewMove(s, 'player', 0);
  assert.equal(pv.attacks[1].damage, 14 + 7, '14＋追撃7');
  assert.equal(pv.attacks[1].pursuit, 7);
  assert.equal(pv.attacks[2].pursuit, undefined, '満タンの相手には追撃なし');
  const r = E.useMove(s, 'player', 0);
  assert.equal(s.teams.cpu[1].hp, 30 - 21);
  assert.deepEqual(r.events.find(e => e.type === 'damage' && e.idx === 1).parts, [14, 7]);
});
test('特性：先手は最初のターンだけ1.5倍、根性は1戦に1回 HP1 で耐える', () => {
  const s = oldScale(E.createBattle(['senpu', 'gessen', 'gyakufu', 'kohaku', 'yoiyami', 'mukai'], ['kohaku', 'raimei', 'mukai', 'suiju', 'gessen', 'ryogen']));
  E.chooseFormation(s, 'player', [0, 1, 2], null); E.chooseFormation(s, 'cpu', [0, 1, 2], null); E.rollInitiative(s, playerFirst());
  E.roll(s, 'player', fixed(1)); // 斧振り 22 → 先手で 33
  s.teams.cpu[0].hp = 20;        // 琥珀の守人（根性）
  const r = E.useMove(s, 'player', 0);
  assert.ok(r.events.some(e => e.type === 'move' && e.firstStrike));
  assert.equal(s.teams.cpu[0].hp, 1, '根性で HP1');
  assert.equal(s.teams.cpu[2].hp, 130 - 33, '霧海は 22×1.5=33');
  assert.ok(s.log.some(l => l.text.includes('根性で耐えた')));
  // 2回目の根性は無い
  cpuMove(s, 1);
  E.roll(s, 'player', fixed(1));
  E.useMove(s, 'player', 0);
  assert.equal(s.teams.cpu[0].hp, 0, '2回目は倒れる');
});
test('リーダースキル：反撃は攻撃するキャラ自身がピンチなら2倍（技の反撃と重ならない）', () => {
  const s = oldScale(E.createBattle(['kagerou', 'gessen', 'gyakufu', 'kohaku', 'yoiyami', 'kokuyou'], C));
  E.chooseFormation(s, 'player', [5, 1, 2], 0); E.chooseFormation(s, 'cpu', [0, 1, 2], null); E.rollInitiative(s, playerFirst());
  s.turnCount.player = 2;
  E.roll(s, 'player', fixed(1)); // 黒曜の剣 18
  assert.equal(E.previewMove(s, 'player', 5).attacks[2].damage, 18, '満タンでは通常');
  s.teams.player[5].hp = 20;
  assert.equal(E.previewMove(s, 'player', 5).attacks[2].damage, 36, 'リーダーの反撃で2倍');
  s.dice = 4; // 夜断ち（技の効果も反撃）でも 4 倍にはならない
  const m = E.unitMove(s.teams.player[5], 4);
  assert.equal(E.previewMove(s, 'player', 5).attacks[2].damage, m.atk * 2);
});
test('後衛を伏せる：前衛に出る・後衛から固有スキルを使う・リーダーで確認済み。ダンジョンは伏せない', () => {
  const s = oldScale(E.createBattle(P, C));
  assert.equal(s.hideBack, true);
  E.chooseFormation(s, 'player', [0, 1, 2], 4); E.chooseFormation(s, 'cpu', [0, 1, 2], null); E.rollInitiative(s, playerFirst());
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(i => E.isHidden(s, 'player', i)), [false, false, false, true, false, true], 'リーダー（4）は見える');
  assert.ok(s.log.some(l => l.text.includes('後衛：3体（相手には伏せている）')), '配置の記録に後衛の名前を出さない');
  E.roll(s, 'player', fixed(1));
  assert.ok(E.swap(s, 'player', 0, 3).ok);
  assert.equal(E.isHidden(s, 'player', 3), false, '前衛に出たら分かる');
  assert.equal(E.isHidden(s, 'player', 0), false, '一度分かったら後衛に戻っても見える');
  assert.ok(E.useSkill(s, 'player', 5, fixed(1)).ok);
  assert.equal(E.isHidden(s, 'player', 5), false, '後衛から固有スキルを使ったら分かる');
  const d = E.createBattle(P, ['b-goblin'], { enemyKind: 'boss' });
  assert.equal(d.hideBack, false);
});

test('目押し：狙った目は CONFIG.DICE_AIM.chance の確率で出る・外れたら普通に振る・狙わなければ今までどおり', () => {
  const start = () => battle();
  // 当たり（最初の乱数が chance より小さい）→ 狙った目
  let s = start();
  let r = E.roll(s, 'player', () => 0, undefined, 5);
  assert.equal(r.ok, true);
  assert.equal(s.dice, 5);
  const ev = r.events.find(e => e.type === 'roll');
  assert.deepEqual([ev.aim, ev.aimHit], [5, true]);
  // 外れ → 次の乱数で普通に振る
  s = start();
  const vals = [0.99, (2 - 1) / 6 + 0.01];
  let k = 0;
  r = E.roll(s, 'player', () => vals[k++], undefined, 5);
  assert.equal(s.dice, 2);
  assert.equal(r.events.find(e => e.type === 'roll').aimHit, false);
  // 狙わない（aim なし・範囲外）は今までどおり
  s = start();
  E.roll(s, 'player', fixed(3), undefined, 9);
  assert.equal(s.dice, 3);
  // 多く振ると、当たりの割合は chance＋外れたときの 1/6
  const rng = E.createRng(7);
  let hit = 0;
  for (let i = 0; i < 3000; i++) { const t = start(); E.roll(t, 'player', rng, undefined, 4); if (t.dice === 4) hit++; }
  const c = E.CONFIG.DICE_AIM.chance, expect = c + (1 - c) / 6;
  assert.ok(Math.abs(hit / 3000 - expect) < 0.04, `狙った目の割合 ${hit / 3000}（目安 ${expect}）`);
});

// 星4「凶夜の鵺」（2026-11-29）：凶兆のスキル（curse）と、狩り場のリーダー（prey）
test('凶夜の鵺：星4で、初期構成が技力の上限内', () => {
  assert.equal(E.starsOf('nue'), 4);
  assert.equal(E.loadoutError('nue', E.defaultLoadout('nue')), null);
});
test('凶夜の鵺：スキルで敵前衛全員にダメージと、攻撃力・回復力ダウン', () => {
  const s = star4Battle(['nue', 'gessen', 'gyakufu', 'kohaku', 'yoiyami', 'ryogen'], null);
  assert.ok(E.roll(s, 'player', fixed(3)).ok);
  const pv = E.previewSkill(s, 'player', 0);
  assert.deepEqual(pv.map(p => p.type), ['damage', 'curse']);
  const hp = s.teams.cpu.map(u => u.hp);
  assert.ok(E.useSkill(s, 'player', 0, null).ok);
  s.teams.cpu.slice(0, 3).forEach((u, i) => {
    assert.ok(u.hp < hp[i]);
    if (u.hp > 0) { assert.deepEqual(u.weakAtk, { percent: 25, turns: 2 }); assert.deepEqual(u.weakHeal, { percent: 25, turns: 2 }); }
  });
  assert.equal(s.teams.cpu[3].weakAtk, undefined, '後衛は対象外');
});
test('凶夜の鵺（リーダー）：弱体・毒の敵には通常技の攻撃が1.2倍', () => {
  const d = [1, 2, 3, 4, 5, 6].find(x => { const m = E.unitMove({ charId: 'gessen', loadout: E.defaultLoadout('gessen') }, x); return m.atk > 0 && !m.fx; });
  const run = (leader, weak) => {
    const s = star4Battle(['gessen', 'nue', 'gyakufu', 'kohaku', 'yoiyami', 'ryogen'], leader);
    if (weak) s.teams.cpu[0].weakHeal = { percent: 10, turns: 2 };
    assert.ok(E.roll(s, 'player', fixed(d)).ok);
    const hp = s.teams.cpu.map(u => u.hp);
    assert.ok(E.useMove(s, 'player', 0).ok);
    return s.teams.cpu.slice(0, 2).map((u, i) => hp[i] - u.hp);
  };
  const base = run(null, true), lead = run(1, true), plain = run(1, false);
  assert.ok(lead[0] > base[0], '弱体の敵には強くなる');
  assert.equal(lead[1], base[1], '弱体でない敵はそのまま');
  assert.deepEqual(plain, base.map((x, i) => i === 0 ? plain[0] : x));
  assert.equal(plain[0], base[0]);
});

// 星4「黒潮の海坊主」（2026-12-02）：船呑みのスキル（engulf）と、引き潮のリーダー（ebb）
test('黒潮の海坊主：星4で、初期構成が技力の上限内', () => {
  assert.equal(E.starsOf('umibozu'), 4);
  assert.equal(E.loadoutError('umibozu', E.defaultLoadout('umibozu')), null);
});
test('黒潮の海坊主：スキルは HP がいちばん少ない敵前衛1体に、結界を無視してダメージ', () => {
  const s = star4Battle(['umibozu', 'gessen', 'gyakufu', 'kohaku', 'yoiyami', 'ryogen'], null);
  s.teams.cpu[1].hp = Math.floor(s.teams.cpu[1].maxHp / 2);
  s.teams.cpu[1].barrier = true;
  assert.ok(E.roll(s, 'player', fixed(3)).ok);
  const pv = E.previewSkill(s, 'player', 0);
  assert.equal(pv[0].type, 'engulf');
  assert.equal(pv[0].targets.length, 1);
  assert.equal(pv[0].targets[0].idx, 1);
  const hp = s.teams.cpu.map(u => u.hp);
  assert.ok(E.useSkill(s, 'player', 0, null).ok);
  const dmg = 24 * E.unitAtk(s.teams.player[0]);
  assert.equal(s.teams.cpu[1].hp, Math.max(0, hp[1] - dmg), '結界でも半減しない');
  assert.equal(s.teams.cpu[1].barrier, true, '結界は消費しない');
  assert.equal(s.teams.cpu[0].hp, hp[0], 'ほかの前衛はそのまま');
  assert.equal(s.teams.cpu[2].hp, hp[2]);
});
test('黒潮の海坊主（リーダー）：敵の通常技の回復が20%減る', () => {
  const ch = E.getChar('gessen');
  const d = [1, 2, 3, 4, 5, 6].find(x => { const m = ch.moves[E.defaultLoadout('gessen')[x - 1]]; return m.heal > 0 && m.atk === 0 && !m.fx; });
  const run = leader => {
    const s = oldScale(E.createBattle(['gessen', 'gyakufu', 'kohaku', 'yoiyami', 'ryogen', 'mukai'], ['umibozu', 'suiju', 'raimei', 'gyakufu', 'kohaku', 'gessen']));
    assert.ok(E.chooseFormation(s, 'player', [0, 1, 2], null).ok);
    assert.ok(E.chooseFormation(s, 'cpu', [0, 1, 2], leader).ok);
    assert.ok(E.rollInitiative(s, playerFirst()).ok);
    s.teams.player.slice(0, 3).forEach(u => { u.hp = 1; });
    assert.ok(E.roll(s, 'player', fixed(d)).ok);
    assert.ok(E.useMove(s, 'player', 0).ok);
    return s.teams.player[0].hp - 1;
  };
  const plain = run(null), ebb = run(0);
  assert.ok(plain > 0);
  assert.equal(ebb, Math.floor(plain * 0.8));
});

// 星4「大江山の酒呑童子」（2026-12-03）：HP が減るほど強いスキル（rampage）と、酒宴のリーダー（carouse）
test('大江山の酒呑童子：星4で、初期構成が技力の上限内', () => {
  assert.equal(E.starsOf('shutendoji'), 4);
  assert.equal(E.loadoutError('shutendoji', E.defaultLoadout('shutendoji')), null);
});
test('大江山の酒呑童子：スキルは敵前衛全員にダメージ、HP が減った1割ごとに数字+1', () => {
  const dealt = hpRate => {
    const s = star4Battle(['shutendoji', 'gessen', 'gyakufu', 'kohaku', 'yoiyami', 'ryogen'], null);
    const u = s.teams.player[0];
    u.hp = Math.ceil(u.maxHp * hpRate);
    assert.ok(E.roll(s, 'player', fixed(3)).ok);
    const pv = E.previewSkill(s, 'player', 0);
    assert.equal(pv[0].type, 'rampage');
    const hp = s.teams.cpu.map(x => x.hp);
    assert.ok(E.useSkill(s, 'player', 0, null).ok);
    pv[0].targets.forEach(t => assert.equal(s.teams.cpu[t.idx].hp, Math.max(0, hp[t.idx] - t.damage), '予測と同じ'));
    return pv[0];
  };
  const full = dealt(1), half = dealt(0.5);
  assert.equal(full.amount, 8);
  assert.equal(half.amount, 13);
  assert.equal(full.targets.length, 3);
});
test('大江山の酒呑童子（リーダー）：味方が固有スキルを使ったターンは、通常技の攻撃の数字+4', () => {
  const s = star4Battle(['gessen', 'shutendoji', 'gyakufu', 'kohaku', 'yoiyami', 'ryogen'], 1);
  assert.ok(E.roll(s, 'player', fixed(3)).ok);
  const before = E.attackBoost(s, 'player', s.teams.player[0]).bonus;
  assert.ok(E.useSkill(s, 'player', 0, null).ok);
  const after = E.attackBoost(s, 'player', s.teams.player[0]).bonus;
  assert.equal(after - before - (s.boost.bonus || 0), 4);
  const s2 = star4Battle(['gessen', 'shutendoji', 'gyakufu', 'kohaku', 'yoiyami', 'ryogen'], null);
  assert.ok(E.roll(s2, 'player', fixed(3)).ok);
  assert.ok(E.useSkill(s2, 'player', 0, null).ok);
  assert.equal(E.attackBoost(s2, 'player', s2.teams.player[0]).bonus, s2.boost.bonus || 0, 'リーダーでなければ増えない');
});

// 星4「瑞光の麒麟」（2026-12-04）：出目が大きいほど強いスキル（auspice）と、ターンの始めに敵前衛を打つリーダー（smite）
test('瑞光の麒麟：星4で、初期構成が技力の上限内', () => {
  assert.equal(E.starsOf('kirin'), 4);
  assert.equal(E.loadoutError('kirin', E.defaultLoadout('kirin')), null);
});
test('瑞光の麒麟：スキルは敵前衛全員にダメージ、数字は4＋出目×2', () => {
  const dealt = d => {
    const s = star4Battle(['kirin', 'gessen', 'gyakufu', 'kohaku', 'yoiyami', 'ryogen'], null);
    assert.ok(E.roll(s, 'player', fixed(d)).ok);
    const pv = E.previewSkill(s, 'player', 0);
    assert.equal(pv[0].type, 'auspice');
    const hp = s.teams.cpu.map(x => x.hp);
    assert.ok(E.useSkill(s, 'player', 0, null).ok);
    pv[0].targets.forEach(t => assert.equal(s.teams.cpu[t.idx].hp, Math.max(0, hp[t.idx] - t.damage), '予測と同じ'));
    return pv[0];
  };
  assert.equal(dealt(1).amount, 6);
  const six = dealt(6);
  assert.equal(six.amount, 16);
  assert.equal(six.targets.length, 3);
});
test('瑞光の麒麟（リーダー）：自分のターンの始めに敵前衛全員へ攻撃力×3（倒れない）', () => {
  const s = oldScale(E.createBattle(['gessen', 'gyakufu', 'kohaku', 'yoiyami', 'ryogen', 'kirin'], ['kirin', 'gessen', 'gyakufu', 'kohaku', 'yoiyami', 'ryogen']));
  assert.ok(E.chooseFormation(s, 'player', [0, 1, 2], null).ok);
  assert.ok(E.chooseFormation(s, 'cpu', [0, 1, 2], 0).ok);
  assert.ok(E.rollInitiative(s, playerFirst()).ok);
  const amount = 3 * E.unitAtk(s.teams.cpu[0]);
  s.teams.player[2].hp = 2;
  assert.ok(E.roll(s, 'player', fixed(6)).ok);
  assert.ok(E.useMove(s, 'player', 0).ok);
  assert.equal(s.turnSide, 'cpu');
  assert.equal(s.teams.player[0].hp, s.teams.player[0].maxHp - amount);
  assert.equal(s.teams.player[1].hp, s.teams.player[1].maxHp - amount);
  assert.equal(s.teams.player[2].hp, 1, 'これでは倒れない');
  assert.equal(s.teams.player[3].hp, s.teams.player[3].maxHp, '後衛には当たらない');
});

// 星4「黒森のクランプス」（2026-12-07）：敵の固有スキルの待ちを増やすスキル（shackle）と、敵が固有スキルを使うと打つリーダー（punish）
test('黒森のクランプス：星4で、初期構成が技力の上限内', () => {
  assert.equal(E.starsOf('krampus'), 4);
  assert.equal(E.loadoutError('krampus', E.defaultLoadout('krampus')), null);
});
test('黒森のクランプス：スキルは敵前衛全員にダメージ＋敵全員（後衛も）の固有スキルの待ち+1（最大まで）', () => {
  const s = star4Battle(['krampus', 'gessen', 'gyakufu', 'kohaku', 'yoiyami', 'ryogen'], null);
  s.teams.cpu[1].cd = 0;
  s.teams.cpu[4].cd = 1;
  s.teams.cpu[5].cd = 4; // 燎原の剣士の固有スキルの待ちの最大は4
  assert.ok(E.roll(s, 'player', fixed(3)).ok);
  const pv = E.previewSkill(s, 'player', 0);
  assert.equal(pv[0].type, 'damage');
  assert.equal(pv[1].type, 'shackle');
  const hp = s.teams.cpu.map(x => x.hp);
  assert.ok(E.useSkill(s, 'player', 0, null).ok);
  pv[0].targets.forEach(t => assert.equal(s.teams.cpu[t.idx].hp, Math.max(0, hp[t.idx] - t.damage), '予測と同じ'));
  assert.equal(s.teams.cpu[1].cd, 1);
  assert.equal(s.teams.cpu[4].cd, 2, '後衛も増える');
  assert.equal(s.teams.cpu[5].cd, 4, '最大より増えない');
  pv[1].targets.forEach(t => assert.equal(s.teams.cpu[t.idx].cd, t.after, '予測と同じ'));
});
test('黒森のクランプス（リーダー）：敵が固有スキルを使うたび、使った敵に攻撃力×5（倒れない）', () => {
  const s = oldScale(E.createBattle(['kohaku', 'gessen', 'gyakufu', 'yoiyami', 'ryogen', 'mukai'], ['krampus', 'gessen', 'gyakufu', 'kohaku', 'yoiyami', 'ryogen']));
  assert.ok(E.chooseFormation(s, 'player', [0, 1, 2], null).ok);
  assert.ok(E.chooseFormation(s, 'cpu', [0, 1, 2], 0).ok);
  assert.ok(E.rollInitiative(s, playerFirst()).ok);
  const amount = 5 * E.unitAtk(s.teams.cpu[0]);
  const s2 = oldScale(E.createBattle(['kohaku', 'gessen', 'gyakufu', 'yoiyami', 'ryogen', 'mukai'], ['krampus', 'gessen', 'gyakufu', 'kohaku', 'yoiyami', 'ryogen']));
  assert.ok(E.chooseFormation(s2, 'player', [0, 1, 2], null).ok);
  assert.ok(E.chooseFormation(s2, 'cpu', [0, 1, 2], 0).ok);
  assert.ok(E.rollInitiative(s2, playerFirst()).ok);
  assert.ok(E.roll(s2, 'player', fixed(3)).ok);
  assert.ok(E.useSkill(s2, 'player', 0, null).ok);   // 琥珀の結界（回復しない）
  assert.equal(s2.teams.player[0].hp, s2.teams.player[0].maxHp - amount);
  const s3 = oldScale(E.createBattle(['kohaku', 'gessen', 'gyakufu', 'yoiyami', 'ryogen', 'mukai'], ['krampus', 'gessen', 'gyakufu', 'kohaku', 'yoiyami', 'ryogen']));
  assert.ok(E.chooseFormation(s3, 'player', [0, 1, 2], null).ok);
  assert.ok(E.chooseFormation(s3, 'cpu', [0, 1, 2], 0).ok);
  assert.ok(E.rollInitiative(s3, playerFirst()).ok);
  s3.teams.player[0].hp = 2;
  assert.ok(E.roll(s3, 'player', fixed(3)).ok);
  assert.ok(E.useSkill(s3, 'player', 0, null).ok);
  assert.equal(s3.teams.player[0].hp, 1, 'これでは倒れない');
  const s4 = star4Battle(['kohaku', 'gessen', 'gyakufu', 'yoiyami', 'ryogen', 'krampus'], null);
  assert.ok(E.roll(s4, 'player', fixed(3)).ok);
  assert.ok(E.useSkill(s4, 'player', 0, null).ok);
  assert.equal(s4.teams.player[0].hp, s4.teams.player[0].maxHp, '相手のリーダーでなければ起きない');
});

// 星4「柊冠の冬王」（2026-12-11）：今の HP の割合のダメージ（frostfall）と、味方の前衛が倒れると回復するリーダー（evergreen）
test('柊冠の冬王：星4で、初期構成が技力の上限内', () => {
  assert.equal(E.starsOf('hollyking'), 4);
  assert.equal(E.loadoutError('hollyking', E.defaultLoadout('hollyking')), null);
});
test('柊冠の冬王：スキルは攻撃力×6のダメージのあと、敵前衛全員に今のHPの8%（倒れない）', () => {
  const s = star4Battle(['hollyking', 'gessen', 'gyakufu', 'kohaku', 'yoiyami', 'ryogen'], null);
  s.teams.cpu[2].hp = 8;   // 攻撃力×6 で残り2 → 8% は 0
  assert.ok(E.roll(s, 'player', fixed(3)).ok);
  const pv = E.previewSkill(s, 'player', 0);
  assert.equal(pv[1].type, 'frostfall');
  assert.equal(pv[1].percent, 8);
  assert.ok(E.useSkill(s, 'player', 0, null).ok);
  const hp0 = s.teams.cpu[0].maxHp - 6;
  assert.equal(s.teams.cpu[0].hp, hp0 - Math.floor(hp0 * 8 / 100));
  assert.equal(s.teams.cpu[2].hp, 2, 'これでは倒れない');
});
test('柊冠の冬王（リーダー）：味方の前衛が倒れると、残った前衛全員を回復力×6回復', () => {
  const make = leader => {
    const s = oldScale(E.createBattle(C, ['hollyking', 'gessen', 'gyakufu', 'kohaku', 'yoiyami', 'ryogen']));
    assert.ok(E.chooseFormation(s, 'player', [0, 1, 2], null).ok);
    assert.ok(E.chooseFormation(s, 'cpu', [0, 1, 2], leader).ok);
    assert.ok(E.rollInitiative(s, playerFirst()).ok);
    s.teams.cpu[0].hp -= 50; s.teams.cpu[1].hp = 1; s.teams.cpu[2].hp -= 50;
    let d = 1;
    while (!(E.unitMove(s.teams.player[0], d).atk > 0)) d++;
    assert.ok(E.roll(s, 'player', fixed(d)).ok);
    assert.ok(E.useMove(s, 'player', 0).ok);
    return s;
  };
  const a = make(0), b = make(null);
  assert.equal(a.teams.cpu[1].hp, 0);
  assert.equal(a.teams.cpu[0].hp - b.teams.cpu[0].hp, 6);
  assert.equal(a.teams.cpu[2].hp - b.teams.cpu[2].hp, 6);
});
