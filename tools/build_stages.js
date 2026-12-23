/* 見直し（第2版）の ステージを 組む:  node tools/build_stages.js 候補.jsonl [--write]
 *   もとの100問（tools/data/stages-rev1.js）を 測り、弱い問題（かんたんすぎ・同じ道・試すしかない所がある・わなだらけ）を
 *   tools/design.js の 候補（ヒントが 対称・答えが1つ・深い わな は 必ず 読める）から 役わりに 合うもので 入れかえ、
 *   章の中を やさしい順に 並べ直す（章の終わりに 難関）。js/stages.js と tools/data/stages-rev2.json（入れかえの 記録）を 書く。
 *   いちど 決めた 第2版は tools/data/stages-rev2.json に 残るので、ふつうは もう 動かさない。 */
'use strict';
const fs = require('fs'), path = require('path');
const SN = require('../js/sn-logic.js'), HU = require('./sn-human.js');
const ROOT = path.join(__dirname, '..');
global.window = {};
require('./data/stages-rev1.js');
const OLD = window.SN_STAGES;
const pool = fs.readFileSync(process.argv[2], 'utf8').trim().split('\n').map(JSON.parse);

function measure(q) {
  const p = SN.unpack(q), N = p.w * p.h;
  const t = HU.traps(SN, p.w, p.h, p.clue, p.sol), a = HU.analyze(p.w, p.h, p.clue, { maxRounds: 3 });
  const big = t.list.slice().sort((x, y) => y.trap - x.trap)[0] || null;
  return { q: q, w: p.w, n: p.clues, score: t.score, keys: t.keys, guess: t.guess, max: t.trapMax, sum: t.trapSum, bp: t.bp, wrong: t.wrong, rounds: a.rounds, base: a.base,
    big: big, ck: HU.canon(p.w, p.h, p.clue, N, true), sk: HU.canon(p.w, p.h, p.sol, N, true),
    idea: big && big.trap >= 6 ? HU.explain(p.w, p.h, p.clue, p.sol, big) : '' };
}
const old = OLD.map((q, i) => Object.assign(measure(q), { old: i }));

/* ---- 弱い問題（入れかえる） ---- */
const KEEP_INTRO = [0, 1, 3];                 // 第1章の 入り口（かんたんで よい）
const FLOOR = { 5: 2.5, 6: 6, 7: 8, 8: 16 };  // これより やさしい問題は 章の 中身として 弱い
const SLOG = [58, 70, 73, 90, 96, 97];        // わなだらけ（深い わな が 多く、合計も 大きい）：第59・71・74・91・97・98問
const seenSol = {};
const why = {};
old.forEach(o => {
  const r = [];
  if (seenSol[o.sk] !== undefined) r.push('第' + (seenSol[o.sk] + 1) + '問と 同じ道（向きちがい）');
  else seenSol[o.sk] = o.old;
  if (o.guess) r.push('試すしかない 深い わな が ' + o.guess + 'つ');
  if (o.score < FLOOR[o.w] && KEEP_INTRO.indexOf(o.old) < 0) r.push('かんたんすぎ（難しさ ' + o.score + '）');
  if (SLOG.indexOf(o.old) >= 0) r.push('わなだらけ（深い わな ' + o.keys + 'つ・合計 ' + o.sum + '手）');
  if (r.length) why[o.old] = r.join('／');
});

/* ---- 新しい問題の 役わり（章ごと） ---- */
// [名前, 数, 条件]
const dom = x => x.big ? x.big.trap / Math.max(1, x.sum) : 0;
const ROLES = {
  5: [['気づき', 5, x => x.keys === 1 && x.max >= 6 && x.max <= 14 && x.score >= 4 && x.score <= 9 && x.n >= 7 && x.n <= 10 && dom(x) >= 0.6],
      ['中', 1, x => x.keys >= 1 && x.keys <= 2 && x.score >= 9 && x.score <= 13 && x.n >= 6 && x.n <= 8 && dom(x) >= 0.5]],
  6: [['気づき', 5, x => x.keys === 1 && x.max >= 6 && x.max <= 16 && x.score >= 6 && x.score <= 10 && x.n >= 10 && x.n <= 14 && dom(x) >= 0.55],
      ['中', 3, x => x.keys >= 1 && x.keys <= 2 && x.score >= 10 && x.score <= 16 && x.n >= 9 && x.n <= 12 && dom(x) >= 0.5],
      ['難関', 1, x => x.keys >= 3 && x.keys <= 4 && x.score >= 27 && x.score <= 36 && x.max >= 40 && x.max <= 130 && x.n <= 9]],
  7: [['気づき', 3, x => x.keys >= 1 && x.keys <= 2 && x.max >= 8 && x.max <= 25 && x.score >= 8 && x.score <= 14 && x.n >= 13 && x.n <= 17 && dom(x) >= 0.5],
      ['中', 1, x => x.keys >= 2 && x.keys <= 3 && x.score >= 20 && x.score <= 28 && x.max <= 200 && x.n >= 11 && x.n <= 14 && dom(x) >= 0.45],
      ['難関', 3, x => x.keys >= 4 && x.keys <= 6 && x.keys <= 5 && x.score >= 38 && x.score <= 47 && x.max >= 60 && x.sum <= 400 && x.n <= 11]],
  8: [['気づき', 2, x => x.keys >= 1 && x.keys <= 2 && x.max >= 10 && x.max <= 40 && x.score >= 16 && x.score <= 21 && x.n >= 16 && x.n <= 20 && dom(x) >= 0.45],
      ['中', 1, x => x.keys >= 3 && x.keys <= 4 && x.score >= 30 && x.score <= 40 && x.max <= 200 && x.n >= 13 && x.n <= 16 && dom(x) >= 0.4],
      ['難関', 5, x => x.keys >= 4 && x.keys <= 6 && x.score >= 46 && x.score <= 56 && x.max >= 60 && x.sum <= 550 && x.n <= 14]]
};
const out = [], log = [];
[5, 6, 7, 8].forEach((w, ci) => {
  const kept = old.filter(o => o.w === w && !why[o.old]);
  const gone = old.filter(o => o.w === w && why[o.old]);
  const usedC = new Set(kept.map(o => o.ck)), usedS = new Set(kept.map(o => o.sk));
  const need = ROLES[w].reduce((s, r) => s + r[1], 0);
  if (need !== gone.length) throw new Error(w + ': 入れかえる数 ' + gone.length + ' と 役わりの数 ' + need + ' が 合わない');
  const fresh = [];
  ROLES[w].forEach(([name, cnt, ok]) => {
    // 候補：条件に 合い、読めない わな が なく、読みは 1段まで。いちばん 深い わな が はっきり 1つ（割合が大きい）ものから
    const cands = pool.filter(x => x.w === w && x.guess === 0 && x.rounds <= 1 && ok(x))
      .sort((a, b) => (name === '難関' ? b.score - a.score : dom(b) - dom(a)) || a.big.k - b.big.k);
    let got = 0;
    for (const x of cands) {
      if (got >= cnt) break;
      const m = measure(x.q);
      if (usedC.has(m.ck) || usedS.has(m.sk) || m.guess || m.rounds > 1) continue;
      // 同じ役わりの中で 対称の 種類が かたよらないように
      if (fresh.filter(f => f.role === name && f.sym === x.sym).length >= Math.ceil(cnt / 2)) continue;
      usedC.add(m.ck); usedS.add(m.sk);
      fresh.push(Object.assign(m, { old: -1, role: name, sym: x.sym }));
      got++;
    }
    if (got < cnt) throw new Error(w + ' ' + name + ': 候補が 足りない（' + got + '/' + cnt + '）');
  });
  // 章の中を やさしい順に。まん中に 小さな 山（18番目を 13番目へ）、終わりに 難関
  const all = kept.concat(fresh).sort((a, b) => a.score - b.score || b.n - a.n || a.old - b.old);
  const peak = all.splice(17, 1)[0];
  all.splice(12, 0, peak);
  all.forEach((m, j) => {
    const q = { ch: ci + 1, w: m.q.w, h: m.q.h, c: m.q.c, s: m.q.s };
    if (m.old < 0) q.t = m.role;
    out.push(q);
    log.push({ no: out.length, old: m.old, role: m.role || '', sym: m.sym || '', n: m.n, score: m.score, keys: m.keys, max: m.max, sum: m.sum, idea: m.idea });
  });
  console.error(w + '×' + w + ': 残す ' + kept.length + '・新しい ' + fresh.length + '　難しさ ' + all.map(m => Math.round(m.score)).join(' '));
});
const from = log.map(l => l.old);
const removed = old.filter(o => why[o.old]).map(o => ({ old: o.old + 1, w: o.w, n: o.n, score: o.score, keys: o.keys, guess: o.guess, sum: o.sum, why: why[o.old] }));
if (process.argv.indexOf('--write') >= 0) {
  const js = '/* 第2版（見直し）。もとの100問（自動生成 node tools/gen_stages.js 20261213）のうち ' + removed.length + '問を 入れかえ、章の中を やさしい順に 並べ直した。\n' +
    ' * 作り方と 検査は docs/stages-audit.md、tools/build_stages.js、tools/audit.js。手で書きかえない。\n' +
    ' * c：ヒント（マス順・空きは空文字） s：答えの道（1 から順の マスの番号） t：見直しで 入れた問題の 役わり\n' +
    ' * SN_STAGES_FROM：いまの 第n問が 第1版の 何問目だったか（0 から。-1 は 新しい問題）。記録の 引きつぎに 使う */\n' +
    'window.SN_STAGES_REV = 2;\n' +
    'window.SN_STAGES_FROM = ' + JSON.stringify(from) + ';\n' +
    'window.SN_STAGES = [\n' + out.map(p => JSON.stringify(p)).join(',\n') + '\n];\n';
  fs.writeFileSync(path.join(ROOT, 'js', 'stages.js'), js);
  fs.writeFileSync(path.join(__dirname, 'data', 'stages-rev2.json'), JSON.stringify({ from: from, removed: removed, stages: log }, null, 1));
  console.error('書いた：js/stages.js・tools/data/stages-rev2.json');
}
console.error('入れかえ ' + removed.length + '問: ' + removed.map(r => r.old).join(' '));
