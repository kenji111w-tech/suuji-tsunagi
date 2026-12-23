/* 人が解くときの 考え方に 近い 解き方（画面なし・検査用。ゲームでは 読みこまない）。
 * ゲームの 全探索（js/sn-logic.js の solve）とは 別の しくみ：
 *   ・マスごとに「入りうる数」、辺（となりどうし）ごとに「道が通る／通らない／まだ」を持つ。
 *   ・きまり（たしかめ）だけで 決まるところを 全部 決める：
 *       数 v のとなりに v-1 と v+1 がいる／マスに入る数が1つ／数の置き場が1つ／
 *       どのマスも 出入り口は ちょうど2つ（1 と 最後の数は 1つ）／輪を作らない。
 *   ・それで 止まったら「もし こう進むと…行きづまる」（仮定を1つ→きまりだけで矛盾）を さがす。これが 1段の「読み」。
 * 返すもの：
 *   base   … きまりだけで 決まる マスの数
 *   rounds … 読みが 何段 いるか（0 = きまりだけで解ける／99 = 1手の読みでは 解けない）
 *   elims  … 段ごとの 読みの数
 *   key    … 1つ見つけるだけで いちばん 先へ進む 読み（その後に 決まるマスの数 gain つき）
 */
'use strict';

function build(W, H) {
  var N = W * H, edges = [], cellE = [];
  for (var i = 0; i < N; i++) cellE.push([]);
  for (i = 0; i < N; i++) {
    var r = (i / W) | 0, c = i % W;
    if (c < W - 1) { cellE[i].push([edges.length, i + 1]); cellE[i + 1].push([edges.length, i]); edges.push([i, i + 1]); }
    if (r < H - 1) { cellE[i].push([edges.length, i + W]); cellE[i + W].push([edges.length, i]); edges.push([i, i + W]); }
  }
  return { W: W, H: H, N: N, edges: edges, cellE: cellE };
}
var GEO = {};
function geo(W, H) { var k = W + 'x' + H; return GEO[k] || (GEO[k] = build(W, H)); }

function init(W, H, clue) {
  var g = geo(W, H), N = g.N;
  var cand = new Uint8Array((N + 2) * N), es = new Uint8Array(g.edges.length);
  var isClue = new Uint8Array(N + 2), i, v;
  for (i = 0; i < N; i++) if (clue[i]) isClue[clue[i]] = 1;
  for (i = 0; i < N; i++) {
    if (clue[i]) cand[clue[i] * N + i] = 1;
    else for (v = 1; v <= N; v++) if (!isClue[v]) cand[v * N + i] = 1;
  }
  return { g: g, cand: cand, es: es, p1: clue.indexOf(1), pN: clue.indexOf(N) };
}
function copy(s) { return { g: s.g, cand: s.cand.slice(), es: s.es.slice(), p1: s.p1, pN: s.pN }; }

/* きまりだけで 決まるところまで。矛盾なら 理由の文字、なければ '' */
function propagate(s) {
  var g = s.g, N = g.N, cand = s.cand, es = s.es, cellE = g.cellE, edges = g.edges, E = edges.length;
  var uf = new Int32Array(N);
  function find(x) { while (uf[x] !== x) { uf[x] = uf[uf[x]]; x = uf[x]; } return x; }
  var changed = true, v, c, t, e, d, k;
  while (changed) {
    changed = false;
    // 数のとなり（辺が「通らない」でない となりに v-1・v+1 が いるか）
    for (v = 1; v <= N; v++) {
      var base = v * N, lo = (v - 1) * N, hi = (v + 1) * N;
      for (c = 0; c < N; c++) {
        if (!cand[base + c]) continue;
        var ce = cellE[c], okLo = v === 1, okHi = v === N, loCell = -1, hiCell = -1, nLo = 0, nHi = 0, ok = true;
        for (t = 0; t < ce.length; t++) {
          e = ce[t][0]; d = ce[t][1];
          var st = es[e];
          if (st === 2) continue;
          var hasLo = v > 1 && cand[lo + d], hasHi = v < N && cand[hi + d];
          if (st === 1 && !hasLo && !hasHi) { ok = false; break; }
          if (hasLo) { okLo = true; nLo++; loCell = d; }
          if (hasHi) { okHi = true; nHi++; hiCell = d; }
        }
        if (ok && (!okLo || !okHi)) ok = false;
        if (ok && v > 1 && v < N && nLo === 1 && nHi === 1 && loCell === hiCell) ok = false;
        if (!ok) { cand[base + c] = 0; changed = true; }
      }
    }
    // 数の置き場
    for (v = 1; v <= N; v++) {
      var n = 0, at = -1;
      for (c = 0; c < N; c++) if (cand[v * N + c]) { n++; at = c; }
      if (n === 0) { s.fail = v; return 'val'; }
      if (n === 1) for (k = 1; k <= N; k++) if (k !== v && cand[k * N + at]) { cand[k * N + at] = 0; changed = true; }
    }
    // マスに入る数
    for (c = 0; c < N; c++) {
      n = 0; at = -1;
      for (v = 1; v <= N; v++) if (cand[v * N + c]) { n++; at = v; }
      if (n === 0) { s.fail = c; return 'cell'; }
      if (n === 1) for (k = 0; k < N; k++) if (k !== c && cand[at * N + k]) { cand[at * N + k] = 0; changed = true; }
    }
    // 辺：通れるか／続きの数どうしなら 通る
    for (e = 0; e < E; e++) {
      if (es[e] === 2) continue;
      var a = edges[e][0], b = edges[e][1], feas = false, na = 0, nb2 = 0, va = 0, vb = 0;
      for (v = 1; v <= N; v++) {
        if (cand[v * N + a]) { na++; va = v; if ((v < N && cand[(v + 1) * N + b]) || (v > 1 && cand[(v - 1) * N + b])) feas = true; }
        if (cand[v * N + b]) { nb2++; vb = v; }
      }
      if (!feas) { if (es[e] === 1) { s.fail = a; return 'edge'; } es[e] = 2; changed = true; continue; }
      if (es[e] === 0 && na === 1 && nb2 === 1 && Math.abs(va - vb) === 1) { es[e] = 1; changed = true; }
    }
    // 出入り口の数
    for (c = 0; c < N; c++) {
      var need = (c === s.p1 || c === s.pN) ? 1 : 2, on = 0, un = 0;
      ce = cellE[c];
      for (t = 0; t < ce.length; t++) { if (es[ce[t][0]] === 1) on++; else if (es[ce[t][0]] === 0) un++; }
      if (on > need || on + un < need) { s.fail = c; s.over = on > need; return 'deg'; }
      if (un && on + un === need) { for (t = 0; t < ce.length; t++) if (es[ce[t][0]] === 0) es[ce[t][0]] = 1; changed = true; }
      else if (un && on === need) { for (t = 0; t < ce.length; t++) if (es[ce[t][0]] === 0) es[ce[t][0]] = 2; changed = true; }
    }
    // 輪を作らない
    for (c = 0; c < N; c++) uf[c] = c;
    var onCount = 0;
    for (e = 0; e < E; e++) if (es[e] === 1) {
      var ra = find(edges[e][0]), rb = find(edges[e][1]);
      if (ra === rb) { s.fail = edges[e][0]; return 'loop'; }
      uf[ra] = rb; onCount++;
    }
    if (onCount < N - 1) for (e = 0; e < E; e++) if (es[e] === 0 && find(edges[e][0]) === find(edges[e][1])) { es[e] = 2; changed = true; }
  }
  return '';
}
function fixedCount(s) {
  var N = s.g.N, f = 0;
  for (var c = 0; c < N; c++) { var n = 0; for (var v = 1; v <= N; v++) if (s.cand[v * N + c]) n++; if (n === 1) f++; }
  return f;
}
function cellValue(s, c) { var N = s.g.N, n = 0, at = 0; for (var v = 1; v <= N; v++) if (s.cand[v * N + c]) { n++; at = v; } return n === 1 ? at : 0; }

/* 1段の読みを 全部 さがす（いまの状態から、仮定1つ → きまりだけで 矛盾 になるもの） */
function findElims(s, withValues) {
  var g = s.g, N = g.N, E = g.edges.length, out = [], e, t, why;
  for (e = 0; e < E; e++) {
    if (s.es[e] !== 0) continue;
    for (var st = 1; st <= 2; st++) {
      t = copy(s); t.es[e] = st;
      why = propagate(t);
      if (why) { out.push({ kind: 'edge', e: e, not: st, why: why }); break; }
    }
  }
  if (out.length || !withValues) return out;
  for (var c = 0; c < N; c++) {
    var vs = [];
    for (var v = 1; v <= N; v++) if (s.cand[v * N + c]) vs.push(v);
    if (vs.length < 2) continue;
    for (var i = 0; i < vs.length; i++) {
      t = copy(s);
      for (var k = 0; k < vs.length; k++) if (k !== i) t.cand[vs[k] * N + c] = 0;
      why = propagate(t);
      if (why) out.push({ kind: 'val', c: c, v: vs[i], why: why });
    }
  }
  return out;
}
function applyElim(s, el) {
  if (el.kind === 'edge') s.es[el.e] = el.not === 1 ? 2 : 1;
  else s.cand[el.v * s.g.N + el.c] = 0;
}

function analyze(W, H, clue, opts) {
  opts = opts || {};
  var s = init(W, H, clue), N = W * H;
  if (propagate(s)) return { bad: true };
  var base = fixedCount(s), rounds = 0, elims = [], prof = [base], key = null, valRounds = 0;
  while (fixedCount(s) < N) {
    if (rounds >= (opts.maxRounds || 12)) { rounds = 99; break; }
    var els = findElims(s, opts.values !== false);
    if (!els.length) { rounds = 99; break; }
    rounds++;
    if (els[0].kind === 'val') valRounds++;
    // いちばん 効く 読み（1つだけで どこまで 決まるか）
    var f0 = fixedCount(s), bestGain = -1, best = null;
    for (var i = 0; i < els.length; i++) {
      var t = copy(s); applyElim(t, els[i]);
      if (propagate(t)) continue;
      var gain = fixedCount(t) - f0;
      if (gain > bestGain) { bestGain = gain; best = els[i]; }
    }
    if (best && (!key || bestGain > key.gain)) {
      key = { round: rounds, gain: bestGain, from: f0, kind: best.kind, why: best.why, not: best.not };
      if (best.kind === 'edge') {
        var ed = s.g.edges[best.e];
        key.a = ed[0]; key.b = ed[1]; key.va = cellValue(s, ed[0]); key.vb = cellValue(s, ed[1]);
      } else { key.c = best.c; key.v = best.v; }
    }
    for (i = 0; i < els.length; i++) applyElim(s, els[i]);
    if (propagate(s)) return { bad: true };
    elims.push(els.length);
    prof.push(fixedCount(s));
  }
  return { base: base, rounds: rounds, valRounds: valRounds, elims: elims, prof: prof, key: key, solved: fixedCount(s) === N };
}

/* 「1 から 順に なぞるだけ」の人が 迷う 分かれ道の数（次のヒントまでの 歩数だけ 見る） */
function forwardBranches(W, H, clue, sol) {
  var N = W * H, pos = new Array(N + 2).fill(-1), i;
  for (i = 0; i < N; i++) if (clue[i]) pos[clue[i]] = i;
  var path = new Array(N);
  for (i = 0; i < N; i++) path[sol[i] - 1] = i;
  var used = new Uint8Array(N), bp = 0, maxOpt = 0;
  function dist(a, b) { return Math.abs(((a / W) | 0) - ((b / W) | 0)) + Math.abs(a % W - b % W); }
  for (var k = 1; k < N; k++) {
    var cur = path[k - 1]; used[cur] = 1;
    var r = (cur / W) | 0, c = cur % W, nb = [];
    if (r > 0) nb.push(cur - W); if (c < W - 1) nb.push(cur + 1); if (r < H - 1) nb.push(cur + W); if (c > 0) nb.push(cur - 1);
    var nk = k + 1, nc = nk; while (pos[nc] < 0) nc++;
    var opt = 0;
    for (i = 0; i < nb.length; i++) {
      var w = nb[i];
      if (used[w]) continue;
      if (pos[nk] >= 0 ? w !== pos[nk] : clue[w]) continue;
      var dd = dist(w, pos[nc]);
      if (dd > nc - nk || ((nc - nk - dd) & 1)) continue;
      opt++;
    }
    if (opt > 1) bp++;
    if (opt > maxOpt) maxOpt = opt;
  }
  return bp;
}
/* 道の 形：曲がる回数・いちばん長い まっすぐ */
function shape(W, H, sol) {
  var N = W * H, path = new Array(N), i;
  for (i = 0; i < N; i++) path[sol[i] - 1] = i;
  var turns = 0, run = 1, maxRun = 1;
  for (i = 2; i < N; i++) {
    if (path[i] - path[i - 1] !== path[i - 1] - path[i - 2]) { turns++; run = 1; } else { run++; if (run > maxRun) maxRun = run; }
  }
  return { turns: turns, maxRun: maxRun + 1 };
}
/* 8つの向き ＋ 数の逆順で 同じ問題か を 見るための 代表の文字 */
function canon(W, H, arr, N, reverseToo) {
  var best = null;
  for (var k = 0; k < 8; k++) for (var rv = 0; rv < (reverseToo ? 2 : 1); rv++) {
    var out = new Array(W * H);
    for (var i = 0; i < W * H; i++) {
      var r = (i / W) | 0, c = i % W, nr = r, nc = c, t;
      if (k & 4) { t = nr; nr = nc; nc = t; }
      if (k & 1) nc = W - 1 - nc;
      if (k & 2) nr = H - 1 - nr;
      out[nr * W + nc] = arr[i] ? (rv ? N + 1 - arr[i] : arr[i]) : 0;
    }
    var sx = out.join(',');
    if (best === null || sx < best) best = sx;
  }
  return best;
}
module.exports = { analyze: analyze, forwardBranches: forwardBranches, shape: shape, canon: canon, init: init, propagate: propagate, fixedCount: fixedCount };

/* 分かれ道ごとの「まちがった道」を しらべる。
 * 正しい道を k まで なぞった ところで、次に 入れそうな まちがいのマス（次のヒントまでの 歩数は 合う）ごとに：
 *   trap  … ためしに 進むと 行きづまるまでに どれだけ 迷うか（ゲームの全探索の 手数）
 *   logic … きまりだけで「だめ」と わかるか（わかる＝読める／わからない＝試すしかない）
 * 返す：bp 分かれ道の数、wrong まちがいの数、trapSum・trapMax、keys（深い わな で 読めるもの）、guess（深い わな で 読めないもの）、score */
function traps(SN, W, H, clue, sol, deep) {
  var N = W * H, pos = new Array(N + 2).fill(-1), i;
  for (i = 0; i < N; i++) if (clue[i]) pos[clue[i]] = i;
  var path = new Array(N);
  for (i = 0; i < N; i++) path[sol[i] - 1] = i;
  var used = new Uint8Array(N), out = { bp: 0, wrong: 0, trapSum: 0, trapMax: 0, keys: 0, guess: 0, score: 0, list: [] };
  deep = deep || 6;
  function dist(a, b) { return Math.abs(((a / W) | 0) - ((b / W) | 0)) + Math.abs(a % W - b % W); }
  var cl = clue.slice();
  for (var k = 1; k < N; k++) {
    var cur = path[k - 1]; used[cur] = 1; cl[cur] = k;
    var nk = k + 1;
    if (pos[nk] >= 0) continue;
    var r = (cur / W) | 0, c = cur % W, nb = [];
    if (r > 0) nb.push(cur - W); if (c < W - 1) nb.push(cur + 1); if (r < H - 1) nb.push(cur + W); if (c > 0) nb.push(cur - 1);
    var nc = nk; while (pos[nc] < 0) nc++;
    var any = false;
    for (i = 0; i < nb.length; i++) {
      var w = nb[i];
      if (used[w] || clue[w] || w === path[k]) continue;
      var dd = dist(w, pos[nc]);
      if (dd > nc - nk || ((nc - nk - dd) & 1)) continue;
      any = true; out.wrong++;
      var c2 = cl.slice(); c2[w] = nk;
      var rr = SN.solve(W, H, c2, 1, 2e6);
      var trap = rr.nodes - k; if (trap < 0) trap = 0;
      var st = init(W, H, c2), logic = !!propagate(st);
      out.trapSum += trap; if (trap > out.trapMax) out.trapMax = trap;
      out.score += Math.log(1 + trap) / Math.LN2 * (logic ? 1 : 2);
      if (trap >= deep) { if (logic) out.keys++; else out.guess++; }
      out.list.push({ k: k, cell: w, trap: trap, logic: logic });
    }
    if (any) out.bp++;
  }
  out.score = Math.round(out.score * 10) / 10;
  return out;
}
module.exports.traps = traps;

/* いちばん 深い わな を 文にする（見直しの 記録用） */
function explain(W, H, clue, sol, item) {
  var N = W * H, cl = clue.slice(), i, cur = -1, right = -1;
  for (i = 0; i < N; i++) { if (sol[i] <= item.k) cl[i] = sol[i]; if (sol[i] === item.k) cur = i; if (sol[i] === item.k + 1) right = i; }
  cl[item.cell] = item.k + 1;
  var st = init(W, H, cl), why = propagate(st);
  function dir(a, b) { return b === a - W ? '上' : b === a + W ? '下' : b === a + 1 ? '右' : '左'; }
  function rc(c) { return '（' + (((c / W) | 0) + 1) + '行' + (c % W + 1) + '列）'; }
  var t = item.k + ' のあと ' + dir(cur, item.cell) + 'へ 行きたくなるが、';
  if (why === 'val') t += 'そうすると ' + st.fail + ' の置き場が なくなる';
  else if (why === 'cell') t += 'そうすると ' + rc(st.fail) + 'に 入る数が なくなる（取り残し）';
  else if (why === 'deg') t += 'そうすると ' + rc(st.fail) + (st.over ? 'に 道が 3本 集まる' : 'が 行き止まりになる');
  else if (why === 'loop') t += 'そうすると 道が 輪になる';
  else if (why === 'edge') t += 'そうすると ' + rc(st.fail) + 'の先が つながらない';
  else t += '先で 行きづまる（読みが もう1段 いる）';
  return t + ' → ' + (item.k + 1) + ' は ' + dir(cur, right);
}
module.exports.explain = explain;
