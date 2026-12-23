/* 見直し用の 問題づくり:  node tools/design.js 大きさ 試す数 シード [ヒントの数の下限] > 候補.jsonl
 * ヒントの置き方を 左右・上下・回転の 対称にして（手で作った問題らしい 形）、答えが1つだけのものを作り、
 * tools/sn-human.js で「分かれ道・わな・読めるか」を 測って 1行ずつ 出す。えらぶのは tools/build_stages.js。 */
'use strict';
const SN = require('../js/sn-logic.js');
const HU = require('./sn-human.js');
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
const W = +process.argv[2], TRIES = +process.argv[3], SEED = +process.argv[4], LO = +(process.argv[5] || 0);
const N = W * W, rnd = rng(SEED);
const SYMS = {
  rot: i => N - 1 - i,
  lr: i => ((i / W) | 0) * W + (W - 1 - i % W),
  ud: i => (W - 1 - ((i / W) | 0)) * W + i % W,
  diag: i => (i % W) * W + ((i / W) | 0),
  anti: i => (W - 1 - i % W) * W + (W - 1 - ((i / W) | 0))
};
const names = Object.keys(SYMS);
for (let t = 0; t < TRIES; t++) {
  const path = SN.randomPath(W, W, rnd);
  const sol = new Array(N);
  path.forEach((cell, i) => { sol[cell] = i + 1; });
  const sname = names[(rnd() * names.length) | 0], sym = SYMS[sname];
  const clue = sol.slice();
  const keep = new Set([path[0], path[N - 1], sym(path[0]), sym(path[N - 1])]);
  const order = [];
  for (let i = 0; i < N; i++) if (!keep.has(i) && sym(i) >= i) order.push(i);
  for (let i = order.length - 1; i > 0; i--) { const j = (rnd() * (i + 1)) | 0, x = order[i]; order[i] = order[j]; order[j] = x; }
  let n = N;
  const target = LO ? LO + ((rnd() * 4) | 0) : 0;
  for (const c of order) {
    if (n <= target) break;
    const d = sym(c), a = clue[c], b = clue[d];
    clue[c] = 0; clue[d] = 0;
    const r = SN.solve(W, W, clue, 2, 60000);
    if (r.aborted || r.count !== 1) { clue[c] = a; clue[d] = b; } else n -= (c === d ? 1 : 2);
  }
  const chk = SN.solve(W, W, clue, 2, 1e7);
  if (chk.count !== 1 || chk.aborted) continue;
  const tr = HU.traps(SN, W, W, clue, sol);
  const an = HU.analyze(W, W, clue, { maxRounds: 3 });
  const sh = HU.shape(W, W, sol);
  const big = tr.list.slice().sort((x, y) => y.trap - x.trap)[0] || null;
  console.log(JSON.stringify({ w: W, sym: sname, n: n, q: SN.pack({ w: W, h: W, clue: clue, sol: sol }),
    bp: tr.bp, wrong: tr.wrong, sum: tr.trapSum, max: tr.trapMax, keys: tr.keys, guess: tr.guess, score: tr.score,
    base: an.base, rounds: an.rounds, turns: sh.turns, run: sh.maxRun, big: big, nodes: chk.nodes }));
}
