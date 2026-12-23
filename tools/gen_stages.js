/* 第1版の100問を 作る（見直しの もと）:  node tools/gen_stages.js [シード] [書き出す名前]
 * 大きさごとの章（5×5〜8×8）を 生成し、答えが1つだけ（全探索）のものだけを js/stages.js に 固定する。
 * ヒントの数は 章の中で 少しずつ 減らす（はじめは 多め＝やさしい）。 */
'use strict';
const fs = require('fs');
const path = require('path');
const SN = require('../js/sn-logic.js');
function rng(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const SEED = +(process.argv[2] || 20261213);
// [大きさ, 問題数, ヒントの数（はじめ）, ヒントの数（おわり）]
const PLAN = [[5, 25, 11, 5], [6, 25, 14, 7], [7, 25, 17, 9], [8, 25, 20, 11]];
const rnd = rng(SEED);
const out = [];
const seen = new Set();
PLAN.forEach(([n, count, hi, lo], ci) => {
  for (let k = 0; k < count; k++) {
    const target = Math.round(hi + (lo - hi) * k / (count - 1));
    let p;
    do { p = SN.makePuzzle(n, n, rnd, target, 300000); } while (seen.has(p.clue.join(',')));
    seen.add(p.clue.join(','));
    const chk = SN.solve(n, n, p.clue, 2, 1e9);
    if (chk.count !== 1) throw new Error('答えが1つではない');
    out.push(Object.assign({ ch: ci + 1 }, SN.pack(p)));
  }
  console.error(n + '×' + n + ': ' + count + '問');
});
const lines = out.map(p => JSON.stringify(p));
const js = '/* 自動生成（node tools/gen_stages.js ' + SEED + '）。答えが1つだけの問題 ' + out.length + '問。手で書きかえない。\n' +
  ' * c：ヒント（マス順・空きは空文字） s：答えの道（1 から順の マスの番号） */\n' +
  'window.SN_STAGES = [\n' + lines.join(',\n') + '\n];\n';
// 第1版（もとの100問）は tools/data/stages-rev1.js に 残す。ゲームが 読むのは 見直し後の js/stages.js（tools/build_stages.js が 作る）
fs.writeFileSync(path.join(__dirname, 'data', process.argv[3] || 'stages-rev1.js'), js);
console.error('合計 ' + out.length + '問');
