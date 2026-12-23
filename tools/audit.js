/* 全問の 検査:  node tools/audit.js [--json] [--check] [stages.js の場所]
 *   答えの数（全探索）・ヒントの数・分かれ道・わな（試すと どれだけ 迷うか）・読めるか（きまりだけで まちがいと わかるか）・
 *   同じ問題（向きちがい・逆順も）を 1問ずつ 出す。--check は 見直し後の 約束を 守っているか（だめなら 終了コード 1）。 */
'use strict';
const path = require('path');
const SN = require('../js/sn-logic.js');
const HU = require('./sn-human.js');
const args = process.argv.slice(2);
const file = args.filter(a => a[0] !== '-')[0] || path.join(__dirname, '..', 'js', 'stages.js');
global.window = {};
require(path.resolve(file));
const S = window.SN_STAGES;
const rows = [], seenClue = {}, seenSol = {};
S.forEach((q, i) => {
  const p = SN.unpack(q), N = p.w * p.h;
  const r = SN.solve(p.w, p.h, p.clue, 2, 1e9);
  const t = HU.traps(SN, p.w, p.h, p.clue, p.sol);
  const a = HU.analyze(p.w, p.h, p.clue, { maxRounds: 3 });
  const sh = HU.shape(p.w, p.h, p.sol);
  const ck = HU.canon(p.w, p.h, p.clue, N, true), sk = HU.canon(p.w, p.h, p.sol, N, true);
  const row = { no: i + 1, ch: q.ch, w: p.w, clues: p.clues, count: r.count, solOK: !!r.sol && r.sol.join() === p.sol.join(), nodes: r.nodes,
    bp: t.bp, wrong: t.wrong, trapSum: t.trapSum, trapMax: t.trapMax, keys: t.keys, guess: t.guess, score: t.score,
    base: a.base, rounds: a.rounds, turns: sh.turns, run: sh.maxRun,
    dupClue: seenClue[ck] || 0, dupSol: seenSol[sk] || 0, tag: q.t || '' };
  seenClue[ck] = seenClue[ck] || i + 1; seenSol[sk] = seenSol[sk] || i + 1;
  const big = t.list.slice().sort((x, y) => y.trap - x.trap)[0];
  row.idea = big && big.trap >= 6 ? HU.explain(p.w, p.h, p.clue, p.sol, big) : '';
  rows.push(row);
});
if (args.indexOf('--json') >= 0) { console.log(JSON.stringify(rows)); process.exit(0); }
if (args.indexOf('--check') >= 0) {
  const bad = [];
  rows.forEach(r => {
    if (r.count !== 1 || !r.solOK) bad.push(r.no + ': 答えが1つでない');
    if (r.guess) bad.push(r.no + ': 読めない 深い わな（試すしかない）が ある');
    if (r.dupClue || r.dupSol) bad.push(r.no + ': 同じ問題・同じ道');
    if (r.rounds > 1) bad.push(r.no + ': 読みが 2段より 深い');
  });
  for (let c = 0; c < 4; c++) {
    const ch = rows.slice(c * 25, c * 25 + 25);
    const first = ch.slice(0, 5).reduce((s, r) => s + r.score, 0) / 5, last = ch.slice(20).reduce((s, r) => s + r.score, 0) / 5;
    if (!(last > first * 2)) bad.push('第' + (c + 1) + '章: 終わりが はじめより 難しくない');
    const top = ch.slice().sort((x, y) => y.score - x.score)[0];
    if (top.no < c * 25 + 20) bad.push('第' + (c + 1) + '章: いちばんの 難関が 章の終わりに ない');
  }
  console.log(bad.length ? 'NG\n' + bad.join('\n') : 'OK ' + rows.length + '問');
  process.exit(bad.length ? 1 : 0);
}
console.log('| 問 | 大きさ | ヒント | 答えの数 | 分かれ道 | わな合計 | わな最大 | 読む所 | 試すしかない所 | 難しさ | きまりだけで決まるマス | しるし |');
console.log('|---|---|---|---|---|---|---|---|---|---|---|---|');
rows.forEach(r => console.log('| ' + [r.no, r.w + '×' + r.w, r.clues, r.count, r.bp, r.trapSum, r.trapMax, r.keys, r.guess, r.score, r.base + '/' + r.w * r.w, r.tag].join(' | ') + ' |'));
