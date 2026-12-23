/* ナンバーパス（数字つなぎ）：画面と操作 */
(function () {
  'use strict';
  var HM = window.HM, SN = window.SN, $ = HM.$;
  var STAGES = (window.SN_STAGES || []).map(function (q) { var p = SN.unpack(q); p.ch = q.ch; return p; });
  var GID = 'path';
  var CHAPTERS = [{ no: 1, name: '5×5' }, { no: 2, name: '6×6' }, { no: 3, name: '7×7' }, { no: 4, name: '8×8' }];

  /* ---------- 仮決めの数字 ---------- */
  var C = {
    PAR: { 5: 40, 6: 70, 7: 110, 8: 160 }, // 大きさごとの ★3 の目安（秒）。★2 は その3倍まで
    DAILY_SIZE: 7,          // 今日の1問の大きさ
    DAILY_CLUES: 11,        // 今日の1問のヒントの数の目安
    CLEAR_WAIT: 1000        // 解けてから 結果までの間
  };
  var CELL = 60, GAP = 4, PAD = 6; // 盤面の SVG の単位

  function stars(size, t, hints) {
    var par = C.PAR[size] || 120;
    if (hints === 0 && t <= par) return 3;
    if (hints <= 1 && t <= par * 3) return 2;
    return 1;
  }

  /* ---------- 進み具合の保存（extra に 文字で） ---------- */
  function progStr() {
    var s = HM.store.getExtra(GID, 'prog', '');
    if (typeof s !== 'string') s = '';
    s = s.replace(/[^0-3]/g, '0');
    while (s.length < STAGES.length) s += '0';
    return s.slice(0, STAGES.length);
  }
  function starOf(i) { return +progStr()[i] || 0; }
  function setStar(i, v) {
    var s = progStr();
    if (v <= (+s[i] || 0)) return false;
    HM.store.setExtra(GID, 'prog', s.slice(0, i) + v + s.slice(i + 1));
    return true;
  }
  function clearedCount() { var s = progStr(), n = 0; for (var i = 0; i < s.length; i++) if (s[i] !== '0') n++; return n; }
  function starTotal() { var s = progStr(), n = 0; for (var i = 0; i < s.length; i++) n += +s[i]; return n; }
  function star3Count() { var s = progStr(), n = 0; for (var i = 0; i < s.length; i++) if (s[i] === '3') n++; return n; }
  /* 選べる問題：解いた問題・その次・いちばん先まで 解いたところの 手前 全部（見直しで 入った 新しい問題も 選べる）。
   * open：見直しの前に 進んでいた ところ（そこまでは 見直しの後も 選べる） */
  function unlocked(i) { return i === 0 || starOf(i - 1) > 0 || starOf(i) > 0 || i <= progStr().search(/[1-3]0*$/) + 1 || i <= HM.store.stat(GID, 'open'); }
  function firstUnsolved() { var k = progStr().indexOf('0'); return k < 0 ? STAGES.length - 1 : k; }
  function chapterRange(no) {
    var a = -1, b = -1;
    STAGES.forEach(function (p, i) { if (p.ch === no) { if (a < 0) a = i; b = i; } });
    return [a, b];
  }
  function chapterDone(no) { var r = chapterRange(no); if (r[0] < 0) return false; for (var i = r[0]; i <= r[1]; i++) if (!starOf(i)) return false; return true; }

  /* ---------- 問題の見直し（第2版）への 引きつぎ ----------
   * 並びが 変わったので、★を 問題ごとに 新しい場所へ 移す（SN_STAGES_FROM）。入れかえた問題だけ 未クリアに 戻る。
   * 前の記録は 'suuji-tsunagi.archive.rev1' に 残す（1回だけ・上書きしない）。回数・最速・実績・スタンプは そのまま。 */
  var REV = window.SN_STAGES_REV || 1, FROM = window.SN_STAGES_FROM || null;
  var ARCHIVE_KEY = 'suuji-tsunagi.archive.rev1';
  function migrateStages() {
    if (REV < 2 || !FROM || FROM.length !== STAGES.length) return;
    if (HM.store.getExtra(GID, 'rev', 1) === REV) return;
    var old = HM.store.getExtra(GID, 'prog', '');
    if (typeof old !== 'string') old = '';
    old = old.replace(/[^0-3]/g, '0');
    if (/[1-3]/.test(old)) {
      var saved = false;
      try {
        if (window.localStorage.getItem(ARCHIVE_KEY) === null) window.localStorage.setItem(ARCHIVE_KEY, JSON.stringify({ rev: 1, at: HM.today(), prog: old }));
        saved = true;
      } catch (e) { /* 保存できない端末 */ }
      if (!saved) HM.store.setExtra(GID, 'progRev1', old);
      var s = '', moved = {}, lost = 0, i;
      for (i = 0; i < STAGES.length; i++) {
        var f = FROM[i];
        s += f >= 0 ? (+old[f] || 0) : 0;
        if (f >= 0) moved[f] = 1;
      }
      for (i = 0; i < old.length; i++) if (old[i] !== '0' && !moved[i]) lost++;
      HM.store.setExtra(GID, 'prog', s);
      HM.store.setExtra(GID, 'revLost', lost);
      HM.store.setExtra(GID, 'open', Math.min(STAGES.length - 1, old.search(/[1-3]0*$/) + 1));
      HM.store.setExtra(GID, 'revNote', 1);
    }
    HM.store.setExtra(GID, 'rev', REV);
  }
  migrateStages();
  function newCount() { var n = 0; if (FROM) FROM.forEach(function (f) { if (f < 0) n++; }); return n; }

  var cursor = firstUnsolved();
  var playMode = 'stage';
  var P = null, S = null, timerT = 0;

  /* ---------- 盤面の SVG ---------- */
  function cxy(p, cell) {
    var r = (cell / p.w) | 0, c = cell % p.w;
    return { x: PAD + c * (CELL + GAP) + CELL / 2, y: PAD + r * (CELL + GAP) + CELL / 2 };
  }
  /* opts: { path:[セル], hints:{cell:数}, end:true（いまの端を強調）, label, small:true（道の数を出す） } */
  function boardSVG(p, opts) {
    opts = opts || {};
    var W = p.w, H = p.h, path = opts.path || [], hints = opts.hints || {};
    var vw = PAD * 2 + W * CELL + (W - 1) * GAP, vh = PAD * 2 + H * CELL + (H - 1) * GAP;
    var onPath = {};
    path.forEach(function (c, i) { onPath[c] = i + 1; });
    var h = '<svg class="sn-svg' + (opts.cls ? ' ' + opts.cls : '') + '" viewBox="0 0 ' + vw + ' ' + vh + '" role="img" aria-label="' + HM.esc(opts.label || '盤面') + '">';
    var i, q;
    for (i = 0; i < W * H; i++) {
      q = cxy(p, i);
      var cls = 'cell' + (onPath[i] ? ' on' : '') + (opts.end && path.length && path[path.length - 1] === i ? ' end' : '');
      h += '<rect class="' + cls + '" data-c="' + i + '" x="' + (q.x - CELL / 2) + '" y="' + (q.y - CELL / 2) + '" width="' + CELL + '" height="' + CELL + '" rx="9"/>';
    }
    if (path.length > 1) {
      h += '<polyline class="pline" points="' + path.map(function (c) { var o = cxy(p, c); return o.x + ',' + o.y; }).join(' ') + '"/>';
    }
    if (path.length) {
      var e = cxy(p, path[path.length - 1]);
      if (opts.end) h += '<circle class="pend" cx="' + e.x + '" cy="' + e.y + '" r="25"/>';
    }
    for (i = 0; i < W * H; i++) {
      q = cxy(p, i);
      var v = p.clue[i];
      if (v) {
        h += '<circle class="clue-dot' + (onPath[i] ? ' on' : '') + '" cx="' + q.x + '" cy="' + q.y + '" r="21"/>' +
          '<text class="clue" x="' + q.x + '" y="' + (q.y + 1) + '">' + v + '</text>';
      } else if (hints[i]) {
        h += '<circle class="hint-dot" cx="' + q.x + '" cy="' + q.y + '" r="21"/><text class="hint-n" x="' + q.x + '" y="' + (q.y + 1) + '">' + hints[i] + '</text>';
      } else if (onPath[i] && opts.small !== false) {
        h += '<text class="step' + (opts.end && path[path.length - 1] === i ? ' cur' : '') + '" x="' + q.x + '" y="' + (q.y + 1) + '">' + onPath[i] + '</text>';
      }
    }
    return h + '</svg>';
  }

  /* ---------- プレイ ---------- */
  function startPuzzle(p, mode, idx) {
    P = p; playMode = mode;
    var start = p.clue.indexOf(1);
    S = { path: [start], hist: [], hints: 0, hintCells: {}, t0: Date.now(), done: false, idx: idx, stroke: null };
    G.show('scr-play');
    $('#sn-name').textContent = mode === 'daily' ? '今日の1問' : '第' + (idx + 1) + '問';
    $('#sn-chap').textContent = (mode === 'daily' ? HM.shortDate(HM.today()) + '・' : '第' + p.ch + '章・') + p.w + '×' + p.h + '・ヒント' + p.clues + '個';
    $('#sn-par').textContent = '★3 ' + (C.PAR[p.w] || 120) + '秒';
    $('#sn-task').innerHTML = '<b>1</b> から <b>' + p.w * p.h + '</b> まで、全部のマスを1回ずつ';
    status('', '');
    render();
    clearInterval(timerT);
    timerT = setInterval(tick, 250);
    tick();
    HM.sound.bgmStart();
  }
  function elapsed() { return Math.floor(((S.doneAt || Date.now()) - S.t0) / 1000); }
  function fmtT(sec) { return Math.floor(sec / 60) + ':' + (sec % 60 < 10 ? '0' : '') + (sec % 60); }
  function tick() { if (S) $('#sn-time').textContent = fmtT(elapsed()); }

  var svgEl = null;
  function render() {
    $('#sn-board').innerHTML = boardSVG(P, { path: S.path, hints: S.hintCells, end: !S.done, label: '盤面 ' + P.w + '×' + P.h, cls: S.done ? 'solved' : '' });
    svgEl = $('#sn-board svg');
    $('#sn-count').textContent = S.path.length + ' / ' + P.w * P.h;
    $('#sn-hints').textContent = S.hints ? '（' + S.hints + '回）' : '';
    $('#sn-undo').disabled = !S.hist.length || S.done;
    $('#sn-reset').disabled = S.path.length <= 1 || S.done;
  }
  function status(msg, kind) {
    var el = $('#sn-status');
    el.textContent = msg;
    el.className = 'sn-status' + (kind ? ' ' + kind : '');
  }

  /* 道を1マス のばす。だめなら 理由（文字） */
  function canEnter(cell) {
    var path = S.path, end = path[path.length - 1], k = path.length + 1;
    if (!SN.adj(P.w, end, cell)) return 'となりのマスへ';
    if (path.indexOf(cell) >= 0) return '同じマスは 1回だけ';
    var v = P.clue[cell] || S.hintCells[cell];
    if (v && v !== k) return 'ここは ' + v + '（いまは ' + k + ' の番）';
    var fixed = clueCell(k);
    if (fixed >= 0 && fixed !== cell) return k + ' は 決まったマスに';
    return '';
  }
  function clueCell(v) {
    var i = P.clue.indexOf(v);
    if (i >= 0) return i;
    for (var c in S.hintCells) if (S.hintCells[c] === v) return +c;
    return -1;
  }
  function extend(cell) {
    var why = canEnter(cell);
    if (why) return why;
    S.path.push(cell);
    return '';
  }
  /* 指が 指すマスへ（途中のマスも 1つずつ） */
  function goTo(cell) {
    var path = S.path, end = path[path.length - 1];
    if (cell === end) return '';
    var at = path.indexOf(cell);
    if (at >= 0) { // 戻る
      S.path = path.slice(0, at + 1);
      HM.sound.play('back');
      return '';
    }
    var W = P.w, er = (end / W) | 0, ec = end % W, tr = (cell / W) | 0, tc = cell % W;
    if (er !== tr && ec !== tc) {
      // ななめ：近い方の 軸から 1マス
      var step = Math.abs(tr - er) >= Math.abs(tc - ec) ? end + (tr > er ? W : -W) : end + (tc > ec ? 1 : -1);
      var w0 = extend(step);
      if (!w0) HM.sound.play('step');
      return w0;
    }
    var guard = 0;
    while (S.path[S.path.length - 1] !== cell && guard++ < 10) {
      var e2 = S.path[S.path.length - 1], r2 = (e2 / W) | 0, c2 = e2 % W;
      var nx = r2 === tr ? e2 + (tc > c2 ? 1 : -1) : e2 + (tr > r2 ? W : -W);
      var w = extend(nx);
      if (w) return w;
      HM.sound.play('step');
    }
    return '';
  }
  function cellAt(cx, cy) {
    if (!svgEl) return -1;
    var r = svgEl.getBoundingClientRect(), vb = svgEl.viewBox.baseVal;
    var x = (cx - r.left) * vb.width / r.width - PAD, y = (cy - r.top) * vb.height / r.height - PAD;
    var c = Math.floor(x / (CELL + GAP)), rr = Math.floor(y / (CELL + GAP));
    if (c < 0 || rr < 0 || c >= P.w || rr >= P.h) return -1;
    // マスの 内側 だけ（角を かすめたときに となりへ 飛ばない）
    var ix = x - c * (CELL + GAP) - CELL / 2, iy = y - rr * (CELL + GAP) - CELL / 2;
    if (Math.abs(ix) > CELL * 0.46 || Math.abs(iy) > CELL * 0.46) return -2;
    return rr * P.w + c;
  }

  var activePid = null;
  function strokeStart(cell) {
    if (!S || S.done || cell < 0) return;
    var at = S.path.indexOf(cell);
    var before = S.path.slice();
    if (at >= 0) {
      S.stroke = { before: before };
      if (at < S.path.length - 1) { S.path = S.path.slice(0, at + 1); HM.sound.play('back'); }
      else HM.sound.play('pick');
    } else {
      var why = extend(cell);
      if (why) { status(why === 'となりのマスへ' ? '道の先（光っているマス）から なぞります' : why, 'warn'); HM.sound.play('nope'); return; }
      S.stroke = { before: before };
      HM.sound.play('step');
    }
    status('', '');
    render();
  }
  function strokeMove(cell) {
    if (!S || !S.stroke || S.done || cell < 0) return;
    var n0 = S.path.length;
    var why = goTo(cell);
    if (why && why !== 'となりのマスへ') { status(why, 'warn'); if (!S.stroke.nope) HM.sound.play('nope'); S.stroke.nope = 1; }
    else if (S.path.length !== n0) { S.stroke.nope = 0; status('', ''); }
    if (S.path.length !== n0) render();
  }
  function strokeEnd() {
    if (!S || !S.stroke) return;
    var b = S.stroke.before;
    S.stroke = null;
    if (b.join() !== S.path.join()) { S.hist.push(b); }
    render();
    afterMove();
  }
  function afterMove() {
    if (S.path.length === P.w * P.h && SN.checkPath(P, S.path)) solved();
  }

  function solved() {
    S.done = true;
    S.doneAt = Date.now();
    clearInterval(timerT);
    tick();
    render();
    status('完成　' + P.w * P.h + ' マス', 'ok');
    HM.sound.play('solve');
    HM.vibrate([15, 40, 25]);
    setTimeout(finish, C.CLEAR_WAIT);
  }

  function finish() {
    if (!S) return;
    HM.sound.bgmStop();
    var t = elapsed(), st = stars(P.w, t, S.hints);
    var idx = S.idx, mode = playMode;
    var prevStar = mode === 'stage' ? starOf(idx) : 0;
    var improved = false;
    if (mode === 'stage') improved = setStar(idx, st);
    var firstDaily = mode === 'daily' && HM.store.getExtra(GID, 'dailyDone', '') !== HM.today();
    if (firstDaily) { HM.store.setExtra(GID, 'dailyDone', HM.today()); HM.store.addStat(GID, 'dailyCount', 1); }
    HM.store.addStat(GID, 'solved', 1);
    HM.store.addStat(GID, 'cells', P.w * P.h);
    if (!S.hints) HM.store.addStat(GID, 'noHint', 1);
    var bestKey = 'best' + P.w;
    var prevT = HM.store.stat(GID, bestKey);
    if (!prevT || t < prevT) HM.store.setExtra(GID, bestKey, Math.max(1, t));
    var rec = { score: st, time: t, hints: S.hints, stage: mode === 'stage' ? idx + 1 : 0, size: P.w };
    var next = mode === 'stage' ? (idx + 1 < STAGES.length ? idx + 1 : firstUnsolved()) : firstUnsolved();
    cursor = next;
    var starHTML = '<div class="sn-stars" id="res-stars" aria-label="★' + st + '">' + [1, 2, 3].map(function (k) { return '<span class="' + (k <= st ? 'on' : '') + '">' + (k <= st ? '★' : '☆') + '</span>'; }).join('') + '</div>';
    var notes = [];
    if (mode === 'stage' && prevStar && !improved) notes.push('この問題の記録：★' + prevStar + '（更新なし）');
    if (mode === 'stage' && prevStar && improved) notes.push('★' + prevStar + ' → ★' + st + ' に更新');
    if (mode === 'stage' && !prevStar && chapterDone(P.ch) && STAGES[idx + 1] && STAGES[idx + 1].ch !== P.ch) notes.push('第' + P.ch + '章 修了。次は 第' + (P.ch + 1) + '章「' + CHAPTERS[P.ch].name + '」');
    var extra = '<div class="panel sn-res"><h3>' + (mode === 'daily' ? '今日の1問（' + HM.shortDate(HM.today()) + '）' : '第' + (idx + 1) + '問・' + P.w + '×' + P.h) + '</h3>' +
      '<div class="sn-mini">' + boardSVG(P, { path: S.path, label: '解いた道', small: false, cls: 'solved' }) + '</div></div>';
    var share = [(mode === 'daily' ? '今日の1問（' + HM.today() + '）' : '第' + (idx + 1) + '問 ' + P.w + '×' + P.h) + ' ' + '★★★'.slice(0, st) + '☆☆☆'.slice(0, 3 - st) + '　' + fmtT(t) + (S.hints ? '・ヒント' + S.hints + '回' : '・ヒントなし')];
    if (mode === 'stage') share.push('進み ' + clearedCount() + '/' + STAGES.length + '問・★' + starTotal());
    var hints = S.hints, size = P.w + '×' + P.h;
    S = null;
    G.finish({
      rec: rec, mode: mode,
      subHTML: '<div class="sn-sub">' + fmtT(t) + '・' + (hints ? 'ヒント' + hints + '回' : 'ヒントなし') + '</div>',
      extraHTML: extra,
      stats: [[fmtT(t), 'タイム', 'res-time'], [hints + '<small>回</small>', 'ヒント', 'res-hints'],
        [mode === 'stage' ? clearedCount() + '<small>/' + STAGES.length + '</small>' : HM.store.stat(GID, 'dailyCount') + '<small>回</small>', mode === 'stage' ? '解いた問題' : '今日の1問 通算', 'res-prog']],
      notes: notes,
      shareLines: share,
      cardScore: fmtT(t), cardUnit: '', cardStars: st, cardStarMax: 3,
      cardLines: [mode === 'daily' ? '今日の1問（' + size + '）' : '第' + (idx + 1) + '問・' + size, hints ? 'ヒント ' + hints + '回' : 'ヒントなし'],
      afterShow: function () {
        var cmp = $('#res-cmp'); if (cmp) cmp.hidden = true;
        $('#res-num').innerHTML = starHTML;
        var again = $('#again');
        if (mode === 'stage' && clearedCount() >= STAGES.length && idx === STAGES.length - 1) { again.textContent = '第1問から 見直す'; cursor = 0; }
        else again.textContent = '次の問題（第' + (cursor + 1) + '問）';
      }
    });
  }

  function quit() {
    if (!S) return;
    HM.sound.play('tap');
    clearInterval(timerT);
    HM.sound.bgmStop();
    S = null;
    G.paintReady();
    G.show('scr-ready');
  }

  /* ---------- 指の操作（なぞる） ---------- */
  $('#sn-boardwrap').addEventListener('pointerdown', function (e) {
    if (!S || S.done) return;
    e.preventDefault();
    activePid = e.pointerId;
    var c = cellAt(e.clientX, e.clientY);
    strokeStart(c);
    if (!S.stroke) activePid = null;
  });
  window.addEventListener('pointermove', function (e) {
    if (e.pointerId !== activePid) return;
    e.preventDefault();
    strokeMove(cellAt(e.clientX, e.clientY));
  }, { passive: false });
  window.addEventListener('pointerup', function (e) { if (e.pointerId === activePid) { activePid = null; strokeEnd(); } });
  window.addEventListener('pointercancel', function (e) { if (e.pointerId === activePid) { activePid = null; strokeEnd(); } });
  $('#scr-play').addEventListener('touchmove', function (e) { if (activePid !== null) e.preventDefault(); }, { passive: false });

  $('#sn-undo').addEventListener('click', function () {
    if (!S || S.done || !S.hist.length) return;
    S.path = S.hist.pop();
    HM.sound.play('back'); status('1手戻しました', ''); render();
  });
  $('#sn-reset').addEventListener('click', function () {
    if (!S || S.done || S.path.length <= 1) return;
    S.hist.push(S.path.slice()); S.path = [S.path[0]];
    HM.sound.play('back'); status('道を消しました（1手戻すで もとに戻せます）', ''); render();
  });
  /* ヒント：正しいところまで 道を残し、次の1マスの数を 出す */
  $('#sn-hint').addEventListener('click', function () {
    if (!S || S.done) return;
    var k = 0;
    while (k < S.path.length && P.sol[S.path[k]] === k + 1) k++;
    var cut = k < S.path.length;
    if (cut) { S.hist.push(S.path.slice()); S.path = S.path.slice(0, k); }
    var nextV = k + 1, cell = P.sol.indexOf(nextV);
    while (cell >= 0 && (P.clue[cell] || S.hintCells[cell]) && nextV < P.w * P.h) { nextV++; cell = P.sol.indexOf(nextV); }
    if (cell >= 0 && !P.clue[cell]) S.hintCells[cell] = nextV;
    S.hints++;
    status(cut ? k + ' までは 正しい道。その先を 消して、' + nextV + ' のマスを 出しました' : nextV + ' のマスを 出しました', '');
    HM.sound.play('hint');
    render();
  });
  $('#quit').addEventListener('click', quit);

  /* ---------- ステージ一覧 ---------- */
  function stageListHTML() {
    var h = '';
    CHAPTERS.forEach(function (ch) {
      var r = chapterRange(ch.no);
      if (r[0] < 0) return;
      var n = 0, st = 0;
      for (var i = r[0]; i <= r[1]; i++) { if (starOf(i)) n++; st += starOf(i); }
      h += '<div class="panel st-chap"><h3>第' + ch.no + '章　' + ch.name + '<span>' + n + '/' + (r[1] - r[0] + 1) + '問・★' + st + '</span></h3><div class="st-grid">';
      for (var j = r[0]; j <= r[1]; j++) {
        var s = starOf(j), u = unlocked(j);
        h += '<button class="st-btn' + (s ? ' done s' + s : '') + (j === cursor ? ' cur' : '') + '" data-stage="' + j + '"' + (u ? '' : ' disabled aria-label="第' + (j + 1) + '問（まだ解けません）"') + '>' +
          '<b>' + (j + 1) + '</b><small>' + (s ? '★★★'.slice(0, s) : u ? '未' : '—') + '</small></button>';
      }
      h += '</div></div>';
    });
    return h;
  }
  function openStages() {
    HM.sound.play('tap');
    $('#stages-body').innerHTML = stageListHTML();
    HM.openModal('stages');
    var cur = document.querySelector('#stages .st-btn.cur');
    if (cur && cur.scrollIntoView) cur.scrollIntoView({ block: 'center' });
  }
  function startStage(i) {
    if (!STAGES[i]) i = 0;
    cursor = i;
    startPuzzle(STAGES[i], 'stage', i);
  }
  var dailyCache = {};
  /* 今日の1問：日付から 作る（同じ日は どの端末でも 同じ）。答えが1つだけ を 全探索で確かめる */
  function makeDaily(d) {
    var rnd = HM.rng(HM.hash('suuji-tsunagi:' + d));
    var p = SN.makePuzzle(C.DAILY_SIZE, C.DAILY_SIZE, rnd, C.DAILY_CLUES, 300000);
    p.ch = 0;
    return p;
  }
  function daily() {
    var d = HM.today();
    if (!dailyCache[d]) dailyCache[d] = makeDaily(d);
    return dailyCache[d];
  }
  function startDaily() {
    HM.sound.play('tap');
    startPuzzle(daily(), 'daily', -1);
  }

  function heroSVG() {
    var p = STAGES[0];
    var path = [];
    for (var v = 1; v <= 9; v++) path.push(p.sol.indexOf(v));
    return '<div class="sn-hero">' + boardSVG(p, { path: path, end: true, label: '' }).replace('class="sn-svg', 'class="sn-svg hero-svg') + '</div>';
  }

  function recordsExtra() {
    var st = function (k) { return HM.store.stat(GID, k); };
    var row = function (a, b, u) { return '<tr><th>' + a + '</th><td>' + b + (u ? '<small>' + u + '</small>' : '') + '</td></tr>'; };
    var chap = CHAPTERS.map(function (ch) {
      var r = chapterRange(ch.no), n = 0;
      for (var i = r[0]; i <= r[1]; i++) if (starOf(i)) n++;
      var b = st('best' + (ch.no + 4));
      return row('第' + ch.no + '章 ' + ch.name, n + '/' + (r[1] - r[0] + 1) + '<small>問</small>　最速 ' + (b ? fmtT(b) : '—'), '');
    }).join('');
    return '<div class="panel" id="sn-stats"><h3>進み具合と統計</h3><table class="stat-table">' +
      row('解いた問題', clearedCount() + '/' + STAGES.length, '問') + chap +
      row('★の合計', starTotal() + '/' + STAGES.length * 3, '') +
      row('★3つの問題', star3Count(), '問') +
      row('通算で解いた回数', st('solved'), '回') +
      row('通ったマス 通算', st('cells'), 'マス') +
      row('ヒントなしで解いた', st('noHint'), '回') +
      row('今日の1問 通算', st('dailyCount'), '回') +
      '</table></div>';
  }

  /* ---------- お手本（4×4 を なぞって見せる） ---------- */
  var TUT = (function () {
    var path = [0, 1, 2, 3, 7, 6, 5, 4, 8, 9, 10, 11, 15, 14, 13, 12];
    var sol = new Array(16), clue = new Array(16).fill(0);
    path.forEach(function (c, i) { sol[c] = i + 1; });
    clue[0] = 1; clue[6] = 6; clue[10] = 11; clue[12] = 16;
    return { w: 4, h: 4, clue: clue, sol: sol, clues: 4, path: path };
  })();
  function tutorial(G2, stage) {
    var n = 1;
    function draw(k) { stage.querySelector('.tut-board').innerHTML = boardSVG(TUT, { path: TUT.path.slice(0, k), end: true, label: 'お手本 4×4' }); }
    stage.innerHTML = '<div class="tut-board"></div>';
    draw(1);
    var hand = G2.tutHand();
    G2.tutCap('<em>1</em> から順に、となりのマスへ。<em>全部のマスを1回ずつ</em>通って 16 で終わる');
    function cellEl(c) { return stage.querySelector('rect[data-c="' + c + '"]'); }
    G2.tutAt(900, function () { G2.handTo(hand, cellEl(0)); });
    for (var k = 2; k <= 16; k++) {
      (function (k) {
        G2.tutAt(1300 + k * 330, function () {
          draw(k); G2.handTo(hand, cellEl(TUT.path[k - 1])); HM.sound.play('step');
          if (k === 6) G2.tutCap('数字のマスは その番で通る（<em>6</em> は 6番目）');
          if (k === 11) G2.tutCap('戻るときは 来た道を なぞり返す');
        });
      })(k);
    }
    G2.tutAt(1300 + 17 * 330 + 300, function () {
      HM.sound.play('solve');
      stage.querySelector('svg').classList.add('solved');
      G2.tutCap('完成。答えは いつも ひとつだけ。<em>ヒント</em>は 次のマスの数を出す（★が減る）');
      G2.tutDone();
    });
  }

  /* ---------- 外まわり ---------- */
  var G = HM.shell({
    id: GID, tag: 'NUMBER PATH', title: 'ナンバーパス', unit: '★',
    modes: [{ id: 'stage', label: 'ステージ' }, { id: 'daily', label: '今日の1問' }],
    mode: function () { return playMode; },
    catch: '1から順に、全部のマスを一筆で',
    kyuTut: '1から じゅんに、ぜんぶの マスを なぞろう',
    kyuResult: 'おみごと！ 一筆で つながったね',
    hero: heroSVG(),
    startLabel: '続きから',
    readyExtra: '<div class="sn-ready-btns"><button class="btn" id="open-daily"><b>今日の1問</b><small id="daily-sub"></small></button>' +
      '<button class="btn" id="open-stages"><b>ステージ一覧</b><small id="stages-sub"></small></button></div>',
    onPaintReady: function () {
      var nxt = firstUnsolved();
      $('#start').innerHTML = clearedCount() >= STAGES.length ? '全問クリア（第1問から）' : (clearedCount() ? '続きから' : 'はじめる') + '<small class="start-sub">第' + (nxt + 1) + '問・' + STAGES[nxt].w + '×' + STAGES[nxt].h + '</small>';
      $('#best-label').innerHTML = '<span>解いた問題</span><b>' + clearedCount() + '<small>/' + STAGES.length + '</small></b>';
      $('#last-label').innerHTML = '<span>★の合計</span><b>' + starTotal() + '<small>/' + STAGES.length * 3 + '</small></b>';
      var dd = HM.store.getExtra(GID, 'dailyDone', '') === HM.today();
      $('#plays-label').innerHTML = '<span>今日の1問</span><b>' + (dd ? '済' : '未') + '<small>' + HM.shortDate(HM.today()) + '</small></b>';
      $('#daily-sub').textContent = dd ? '解いた（もう一度）' : HM.shortDate(HM.today()) + '・' + C.DAILY_SIZE + '×' + C.DAILY_SIZE;
      $('#stages-sub').textContent = '5×5〜8×8・' + STAGES.length + '問';
    },
    recordsExtra: recordsExtra,
    tutorial: tutorial,
    onStart: function () { startStage(cursor); },
    badgeOK: function (id, rec) {
      var s3 = star3Count();
      switch (id) {
        case 'first': return true;
        case 'ch1': return chapterDone(1);
        case 'ch2': return chapterDone(2);
        case 'ch3': return chapterDone(3);
        case 'ch4': return chapterDone(4);
        case 'star3x10': return s3 >= 10;
        case 'star3x50': return s3 >= 50;
        case 'allstar': return s3 >= STAGES.length;
        case 'fast8': return rec.size === 8 && rec.time <= 120;
        case 'nohint20': return HM.store.stat(GID, 'noHint') >= 20;
        case 'daily1': return HM.store.stat(GID, 'dailyCount') >= 1;
        case 'daily7': return HM.store.stat(GID, 'dailyCount') >= 7;
      }
      return false;
    }
  });
  $('#modals').insertAdjacentHTML('beforeend', '<div class="modal" id="stages" hidden role="dialog" aria-modal="true" aria-labelledby="stages-title"><div class="sheet"><h2 id="stages-title">ステージ一覧</h2><div id="stages-body"></div><button class="btn wide" data-close>閉じる</button></div></div>');
  $('#stages').addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('.st-btn');
    if (!b || b.disabled) return;
    HM.closeModal('stages');
    if (!HM.store.tutorialSeen(GID)) HM.store.setTutorialSeen(GID, true);
    HM.sound.play('tap');
    startStage(+b.getAttribute('data-stage'));
  });
  /* 見直しの お知らせ（記録が あった人に 1回だけ） */
  $('#modals').insertAdjacentHTML('beforeend', '<div class="modal" id="revnote" hidden role="dialog" aria-modal="true" aria-labelledby="revnote-title"><div class="sheet"><h2 id="revnote-title">問題を 見直しました</h2><div id="revnote-body"></div><button class="btn primary wide" id="revnote-ok" data-close>わかった</button></div></div>');
  $('#revnote-ok').addEventListener('click', function () { HM.store.setExtra(GID, 'revNote', 0); });
  function showRevNote() {
    if (HM.store.getExtra(GID, 'revNote', 0) !== 1) return;
    var lost = HM.store.stat(GID, 'revLost');
    $('#revnote-body').innerHTML = '<p class="sn-revp">' + STAGES.length + '問のうち <b>' + newCount() + '問</b>を 新しい問題に 入れかえ、章の中を <b>やさしい順</b>に 並べ直しました（章の終わりに 難関）。</p>' +
      '<p class="sn-revp">解いた問題の ★は そのまま。' + (lost ? '入れかえた問題のうち、解いてあった <b>' + lost + '問</b>だけ 未クリアに 戻りました。' : 'あなたの ★は 1つも 減っていません。') + '回数・最速・実績は 変わりません。</p>' +
      '<p class="sn-revp sn-revs">前の記録は この端末に 残してあります。</p>';
    HM.openModal('revnote');
  }
  var rb = document.querySelector('.sn-ready-btns'), ra = document.querySelector('.ready-actions');
  if (rb && ra) ra.parentNode.insertBefore(rb, ra.nextSibling);
  $('#open-stages').addEventListener('click', openStages);
  $('#open-daily').addEventListener('click', startDaily);
  $('#start').addEventListener('click', function () { cursor = clearedCount() >= STAGES.length ? 0 : firstUnsolved(); }, true);

  HM.sound.addSE({
    pick: function (t, a, tone) { tone(660, t, 0.05, 'sine', 0.05); },
    step: function (t, a, tone) { tone(880 + Math.random() * 60, t, 0.04, 'sine', 0.04); },
    back: function (t, a, tone) { tone(440, t, 0.06, 'sine', 0.05, null, 330); },
    nope: function (t, a, tone) { tone(180, t, 0.12, 'square', 0.04); },
    hint: function (t, a, tone) { tone(880, t, 0.1, 'sine', 0.08); tone(1320, t + 0.08, 0.14, 'sine', 0.06); },
    solve: function (t, a, tone) { [523.25, 659.25, 783.99, 1046.5].forEach(function (f, i) { tone(f, t + i * 0.07, 0.3, 'triangle', 0.1); }); }
  });
  HM.sound.setBgm({ bpm: 72, vol: 0.015, chords: [[220.0, 277.18, 329.63], [246.94, 293.66, 369.99], [196.0, 246.94, 293.66], [185.0, 233.08, 277.18]], pattern: [0, 1, 2, 1, 0, 2, 1, 2] });

  /* ---------- テスト用の窓口（遊びには使わない） ---------- */
  window.__sn = {
    G: G, C: C, STAGES: STAGES,
    state: function () {
      if (!S) return null;
      return { path: S.path.slice(), len: S.path.length, n: P.w * P.h, w: P.w, hints: S.hints, hintCells: S.hintCells, done: S.done, idx: S.idx, mode: playMode, hist: S.hist.length, clues: P.clues };
    },
    sol: function () { var a = []; for (var v = 1; v <= P.w * P.h; v++) a.push(P.sol.indexOf(v)); return a; },
    puzzle: function () { return P ? { w: P.w, h: P.h, clue: P.clue, sol: P.sol } : null; },
    /* マスの 画面の座標 */
    xy: function (cell) {
      var q = cxy(P, cell), r = svgEl.getBoundingClientRect(), k = r.width / svgEl.viewBox.baseVal.width;
      return { x: r.left + q.x * k, y: r.top + q.y * k, cellPx: CELL * k };
    },
    /* なぞる（テスト用：マスの並びを 指で なぞったのと 同じ処理） */
    trace: function (cells) {
      strokeStart(cells[0]);
      var msg = '';
      for (var i = 1; i < cells.length; i++) { strokeMove(cells[i]); if ($('#sn-status').className.indexOf('warn') >= 0) msg = $('#sn-status').textContent; }
      strokeEnd();
      return msg;
    },
    startStage: startStage, startDaily: startDaily, daily: daily, makeDaily: makeDaily,
    stars: stars, progStr: progStr, unlocked: unlocked, REV: REV, FROM: FROM, setT0: function (sec) { if (S) S.t0 = Date.now() - sec * 1000; }
  };
  G.firstTutorial();
  showRevNote();
})();
