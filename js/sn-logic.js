/* 数字つなぎの しくみ（画面なし）。ブラウザでは window.SN、node では require で使う。
 * 盤面 W×H。マスの番号 = 行×W + 列。となり = 上下左右。
 * 答え：1 から W×H まで、となりのマスを 1回ずつ たどる道（ハミルトン路）。
 * 問題：いくつかのマスに 数字（ヒント）。1 と 最後の数は いつも 見えている。
 * 生成：道を ランダムに作る（バックバイト法）→ ヒントを 1つずつ 消し、答えが1つだけのまま のときだけ 消す（全探索で確かめる）。 */
(function (root) {
  'use strict';
  function nbrs(W, H) {
    var out = [];
    for (var i = 0; i < W * H; i++) {
      var r = (i / W) | 0, c = i % W, a = [];
      if (r > 0) a.push(i - W);
      if (c < W - 1) a.push(i + 1);
      if (r < H - 1) a.push(i + W);
      if (c > 0) a.push(i - 1);
      out.push(a);
    }
    return out;
  }
  var NB = {};
  function nb(W, H) { var k = W + 'x' + H; return NB[k] || (NB[k] = nbrs(W, H)); }
  function adj(W, a, b) { var d = Math.abs(a - b); return d === W || (d === 1 && ((a / W) | 0) === ((b / W) | 0)); }

  /* ランダムな ハミルトン路（ジグザグから始めて バックバイトを くり返す） */
  function randomPath(W, H, rnd) {
    var N = W * H, p = [], i, r, c;
    for (r = 0; r < H; r++) for (c = 0; c < W; c++) p.push(r * W + (r % 2 ? W - 1 - c : c));
    var NBR = nb(W, H), idx = new Array(N);
    var steps = N * N * 4;
    for (var s = 0; s < steps; s++) {
      if (rnd() < 0.5) p.reverse();
      for (i = 0; i < N; i++) idx[p[i]] = i;
      var end = p[0], cand = NBR[end], x = cand[(rnd() * cand.length) | 0], j = idx[x];
      if (j <= 1) continue;
      // p[0..j-1] を 逆にする → p[j-1] が 新しい端
      var head = p.slice(0, j).reverse();
      p = head.concat(p.slice(j));
    }
    if (rnd() < 0.5) p.reverse();
    return p;
  }

  /* 解の数を 数える（limit まで）。clue[cell] = 数（0 は空き）。
   * 返り値 { count, nodes, aborted, sol（最初の解：sol[cell] = 数） } */
  function solve(W, H, clue, limit, maxNodes) {
    var N = W * H, NBR = nb(W, H);
    var pos = new Int32Array(N + 2).fill(-1), i;
    for (i = 0; i < N; i++) if (clue[i]) { if (pos[clue[i]] >= 0) return { count: 0, nodes: 0 }; pos[clue[i]] = i; }
    if (pos[1] < 0 || pos[N] < 0) return { count: 0, nodes: 0, aborted: true };
    var nextClue = new Int32Array(N + 2);
    var nc = N;
    for (var v = N; v >= 1; v--) { nextClue[v] = nc; if (pos[v] >= 0) nc = v; }
    var val = new Int32Array(N); // 0 = まだ
    var count = 0, nodes = 0, aborted = false, sol = null;
    limit = limit || 2; maxNodes = maxNodes || 1e9;
    var stack = new Int32Array(N), seen = new Int32Array(N), stamp = 0;
    var endCell = pos[N];
    function dist(a, b) { return Math.abs(((a / W) | 0) - ((b / W) | 0)) + Math.abs(a % W - b % W); }
    function freeDeg(u, cur) {
      var a = NBR[u], d = 0;
      for (var t = 0; t < a.length; t++) { var w = a[t]; if (!val[w] || w === cur) d++; }
      return d;
    }
    function connected(cur, remain) {
      stamp++;
      var sp = 0, n = 0;
      stack[sp++] = cur; seen[cur] = stamp;
      while (sp) {
        var x = stack[--sp], a = NBR[x];
        for (var t = 0; t < a.length; t++) {
          var w = a[t];
          if (!val[w] && seen[w] !== stamp) { seen[w] = stamp; n++; stack[sp++] = w; }
        }
      }
      return n === remain;
    }
    function rec(cur, k) {
      if (count >= limit || aborted) return;
      if (++nodes > maxNodes) { aborted = true; return; }
      if (k === N) {
        count++;
        if (!sol) sol = Array.prototype.slice.call(val);
        return;
      }
      var nk = k + 1;
      var fixed = pos[nk];
      var a = NBR[cur];
      for (var t = 0; t < a.length; t++) {
        var w = a[t];
        if (val[w]) continue;
        if (fixed >= 0) { if (w !== fixed) continue; }
        else if (clue[w]) continue;
        var ncv = nextClue[nk];
        if (ncv > nk && dist(w, pos[ncv]) > ncv - nk) continue;
        val[w] = nk;
        var ok = true;
        if (nk < N) {
          // 前のマス cur の となりで、行き止まりになる マスは ないか
          var b = NBR[cur];
          for (var s = 0; s < b.length && ok; s++) {
            var u = b[s];
            if (val[u]) continue;
            var dg = freeDeg(u, w);
            if (u === endCell ? dg < 1 : dg < 2) ok = false;
          }
          if (ok) {
            var c2 = NBR[w];
            for (s = 0; s < c2.length && ok; s++) {
              var u2 = c2[s];
              if (val[u2]) continue;
              if (freeDeg(u2, w) < 1) ok = false;
            }
          }
          if (ok && !connected(w, N - nk)) ok = false;
        }
        if (ok) rec(w, nk);
        val[w] = 0;
        if (count >= limit || aborted) return;
      }
    }
    val[pos[1]] = 1;
    rec(pos[1], 1);
    return { count: count, nodes: nodes, aborted: aborted, sol: sol };
  }

  /* 問題を作る。target：ヒントの数の目安（これより減らさない） */
  function makePuzzle(W, H, rnd, target, maxNodes) {
    var N = W * H;
    var path = randomPath(W, H, rnd);
    var sol = new Array(N);
    path.forEach(function (cell, i) { sol[cell] = i + 1; });
    var clue = sol.slice();
    var order = [];
    for (var i = 0; i < N; i++) if (sol[i] !== 1 && sol[i] !== N) order.push(i);
    for (i = order.length - 1; i > 0; i--) { var j = (rnd() * (i + 1)) | 0, t = order[i]; order[i] = order[j]; order[j] = t; }
    var n = N;
    for (i = 0; i < order.length && n > target; i++) {
      var cell = order[i], keep = clue[cell];
      clue[cell] = 0;
      var r = solve(W, H, clue, 2, maxNodes || 200000);
      if (r.aborted || r.count !== 1) clue[cell] = keep; else n--;
    }
    return { w: W, h: H, clue: clue, sol: sol, clues: n };
  }

  /* 盤面の 回転・裏返し（8通り）。答えが1つ であることは 変わらない */
  function transform(p, k) {
    var W = p.w, H = p.h, sq = W === H;
    if (!sq) k = k & 2 ? 2 : 0;
    function map(i) {
      var r = (i / W) | 0, c = i % W, nr = r, nc = c;
      if (k & 4) { var t = nr; nr = nc; nc = t; }         // 転置
      if (k & 1) nc = W - 1 - nc;                          // 左右
      if (k & 2) nr = H - 1 - nr;                          // 上下
      return nr * W + nc;
    }
    var clue = new Array(W * H), sol = new Array(W * H);
    for (var i = 0; i < W * H; i++) { clue[map(i)] = p.clue[i]; sol[map(i)] = p.sol[i]; }
    return { w: W, h: H, clue: clue, sol: sol, clues: p.clues };
  }

  /* 今日の1問：固定の問題集から 日付で 選び、向きも 日付で かえる */
  function dailyPuzzle(dateStr, pool, hash) {
    if (!pool || !pool.length) return null;
    var h = hash('suuji-tsunagi:' + dateStr);
    var p = unpack(pool[h % pool.length]);
    return transform(p, ((h >>> 8) % 8));
  }
  /* 保存の形 { w, h, c: "ヒントを , でつないだ文字", s: "答えの道（マスの番号を . で）" } */
  function pack(p) {
    var path = new Array(p.w * p.h);
    p.sol.forEach(function (v, cell) { path[v - 1] = cell; });
    return { w: p.w, h: p.h, c: p.clue.map(function (v) { return v || ''; }).join(','), s: path.join('.') };
  }
  function unpack(q) {
    var clue = q.c.split(',').map(function (x) { return x ? +x : 0; });
    var path = q.s.split('.').map(Number), sol = new Array(q.w * q.h);
    path.forEach(function (cell, i) { sol[cell] = i + 1; });
    var n = 0; clue.forEach(function (v) { if (v) n++; });
    return { w: q.w, h: q.h, clue: clue, sol: sol, clues: n };
  }
  /* 遊ぶ側の道（マスの並び）が 正しい答えか（ヒントと合い、全マスを1回ずつ、となりどうし） */
  function checkPath(p, path) {
    var N = p.w * p.h;
    if (path.length !== N) return false;
    var used = {};
    for (var i = 0; i < N; i++) {
      var c = path[i];
      if (c < 0 || c >= N || used[c]) return false;
      used[c] = 1;
      if (p.clue[c] && p.clue[c] !== i + 1) return false;
      if (i && !adj(p.w, path[i - 1], c)) return false;
    }
    return true;
  }
  var SN = { nb: nb, adj: adj, randomPath: randomPath, solve: solve, makePuzzle: makePuzzle, transform: transform,
    dailyPuzzle: dailyPuzzle, pack: pack, unpack: unpack, checkPath: checkPath };
  if (typeof module !== 'undefined' && module.exports) module.exports = SN;
  else root.SN = SN;
})(this);
