"""ナンバーパス：問題の見直し（第2版）のテスト（Playwright / python ＋ node）
使い方:  python3 tests/test_review.py [--no-shots] [名前の一部]
  ・全100問：答えが1つ・試すしかない 深い わな が ない・同じ問題がない・章の終わりに 難関（tools/audit.js --check）
  ・ゲームは 正しい道なら どれでも 受けつける（＝答えは1つなので その道だけ）・まちがった道は 受けつけない
  ・入れかえた問題は 3つの 画面の大きさで 本物の マウス操作で 解ける
  ・前の記録の 引きつぎ（★は 問題ごとに 移る・入れかえた問題だけ 未クリア・前の記録を 残す・お知らせは 1回）"""
import json
import os
import re
import subprocess
import sys
import time

from playwright.sync_api import sync_playwright
from helpers import check, new_page, no_overflow, start_server, stored, NO_STORAGE
import helpers
from test_path import py_count, unpack, valid_path, st, wait_result, touch_trace
helpers.KEY = "suuji-tsunagi.v1"

R = "suuji-tsunagi/"
QUIET = {"tutorial": {"path": True}, "settings": {"se": False, "bgm": False}}
ARCHIVE = "suuji-tsunagi.archive.rev1"
REVIEW_SHOTS = os.path.join(helpers.REPO, "shots", "review")
SIZES = ((320, 568), (390, 844), (430, 932))


def rev1_stages():
    src = open(os.path.join(helpers.REPO, "tools", "data", "stages-rev1.js"), encoding="utf8").read()
    return [json.loads(line.rstrip(",")) for line in src.splitlines() if line.startswith("{")]


def fast_mouse_trace(pg, cells):
    """本物の マウス操作（座標を まとめて 取ってから なぞる）"""
    pts = pg.evaluate("(function(a){return a.map(function(c){return __sn.xy(c)})})(%s)" % json.dumps(cells))
    pg.mouse.move(pts[0]["x"], pts[0]["y"])
    pg.mouse.down()
    for b in pts[1:]:
        pg.mouse.move(b["x"], b["y"], steps=2)
    pg.mouse.up()


def shot(pg, name):
    if helpers.TAKE_SHOTS:
        os.makedirs(REVIEW_SHOTS, exist_ok=True)
        pg.screenshot(path=os.path.join(REVIEW_SHOTS, name))


def test_audit(browser, base):
    print("[1] 全100問の 検査（node tools/audit.js --check：答えが1つ・読めない わな なし・同じ問題なし・章の終わりに 難関）")
    r = subprocess.run(["node", os.path.join(helpers.REPO, "tools", "audit.js"), "--check"], capture_output=True, text=True, timeout=600)
    check("検査 OK", r.returncode == 0 and r.stdout.startswith("OK 100"), (r.stdout + r.stderr)[:400])
    ctx, pg = new_page(browser, base, storage=json.dumps(QUIET))
    pg.goto(base + R)
    S = pg.evaluate("window.SN_STAGES")
    FROM = pg.evaluate("window.SN_STAGES_FROM")
    old = rev1_stages()
    check("第1版の100問が 残っている（引きつぎの もと）", len(old) == 100)
    kept = [f for f in FROM if f >= 0]
    check("引きつぎの表：100個・新しい問題 30・残した 70（重なりなし）", len(FROM) == 100 and FROM.count(-1) == 30 and len(set(kept)) == 70 and pg.evaluate("window.SN_STAGES_REV") == 2, (len(FROM), FROM.count(-1)))
    check("残した問題は 第1版と まったく同じ（ヒントも 道も）・同じ章", all(S[i]["c"] == old[f]["c"] and S[i]["s"] == old[f]["s"] and S[i]["ch"] == old[f]["ch"] for i, f in enumerate(FROM) if f >= 0))
    oldc = set(q["c"] for q in old)
    check("新しい問題は 第1版に ない・役わりの しるしつき", all((S[i]["c"] not in oldc) and S[i].get("t") in ("気づき", "中", "難関") for i, f in enumerate(FROM) if f < 0))

    def symmetric(q):
        W = q["w"]
        cl = [1 if x else 0 for x in q["c"].split(",")]
        maps = [lambda r, c: (W - 1 - r, W - 1 - c), lambda r, c: (r, W - 1 - c), lambda r, c: (W - 1 - r, c), lambda r, c: (c, r), lambda r, c: (W - 1 - c, W - 1 - r)]
        return any(all(cl[r * W + c] == cl[m(r, c)[0] * W + m(r, c)[1]] for r in range(W) for c in range(W)) for m in maps)
    check("新しい問題の ヒントは 対称に 置いてある", all(symmetric(S[i]) for i, f in enumerate(FROM) if f < 0))

    # ゲームの 判定：別に書いた 全探索の答え（＝ただ1つの 正しい道）を 受けつけ、まちがった道は 受けつけない
    bad = []
    for i, q in enumerate(S):
        clue, path = unpack(q)
        W = q["w"]
        n, sol = py_count(W, W, clue)
        if n != 1 or not valid_path(W, W, clue, sol):
            bad.append((i, "答え %d" % n))
            continue
        snake = [r * W + (c if r % 2 == 0 else W - 1 - c) for r in range(W) for c in range(W)]
        wrong = [list(reversed(sol)), sol[:-1], sol[:-2] + [sol[-1], sol[-2]], snake]
        res = pg.evaluate("(function(a){var p=__sn.STAGES[a.i];return [SN.checkPath(p,a.sol)].concat(a.wrong.map(function(w){return SN.checkPath(p,w)}))})(%s)"
                          % json.dumps({"i": i, "sol": sol, "wrong": wrong}))
        if res[0] is not True or any(res[1:]):
            bad.append((i, res))
    check("全100問：正しい道は 受けつける・逆順／1マス足りない／最後を入れかえ／ジグザグは 受けつけない", not bad, bad[:5])
    ctx.close()


def test_new_stages_ui(browser, base):
    print("[2] 入れかえた30問を 3つの 画面の大きさで 本物の マウス操作で 解く")
    for w, h in SIZES:
        ctx, pg = new_page(browser, base, width=w, height=h, storage=json.dumps(QUIET), touch=False)
        pg.goto(base + R)
        FROM = pg.evaluate("__sn.FROM")
        new = [i for i, f in enumerate(FROM) if f < 0]
        bad = []
        for n, i in enumerate(new):
            pg.evaluate("__sn.startStage(%d)" % i)
            s0 = st(pg)
            ok_over = no_overflow(pg)
            box = pg.locator(".sn-ctrl").bounding_box()
            ok_fit = box["y"] + box["height"] <= h + 1
            if w == 390 and n in (1, 8, 14, 21, 29):
                shot(pg, "new-%03d-start.png" % (i + 1))
            sol = pg.evaluate("__sn.sol()")
            fast_mouse_trace(pg, sol)
            s = st(pg)
            if not (s0["len"] == 1 and s["done"] and s["len"] == s["n"] and ok_over and ok_fit):
                bad.append((i + 1, s0["len"], s["len"], ok_over, ok_fit))
                continue
            wait_result(pg)
            if pg.locator("#res-num .sn-stars .on").count() != 3 or not no_overflow(pg):
                bad.append((i + 1, "結果"))
            if w == 390 and n in (1, 14, 29):
                shot(pg, "new-%03d-solved.png" % (i + 1))
            pg.click("#res-ready")
        prog = stored(pg)["games"]["path"]["extra"]["prog"]
        check("幅 %d：新しい %d問 全部 なぞって解ける・はみ出さない・ボタンが画面内・★3 を 保存" % (w, len(new)),
              not bad and len(new) == 30 and all(prog[i] == "3" for i in new) and prog.count("3") == 30, bad[:5])
        ctx.close()
    ctx, pg = new_page(browser, base, storage=json.dumps(QUIET))
    pg.goto(base + R)
    i = pg.evaluate("__sn.FROM.lastIndexOf(-1)")
    pg.evaluate("__sn.startStage(%d)" % i)
    touch_trace(pg, pg.evaluate("__sn.sol()"))
    check("タッチ操作でも 解ける（最後の 難関 第%d問）" % (i + 1), st(pg)["done"])
    ctx.close()


def test_migration(browser, base):
    print("[3] 前の記録の 引きつぎ（★は 問題ごとに 移る・入れかえた問題だけ 未クリア・前の記録を 残す・お知らせは 1回）")
    old_prog = ("3231" * 10) + "2" + "0" * 59          # 第1版で 第41問まで 解いた人
    extra = {"prog": old_prog, "solved": 55, "cells": 1500, "noHint": 30, "best5": 21, "best6": 44, "dailyCount": 3}
    seed = dict(QUIET, games={"path": {"modes": {"stage": {"plays": 55, "best": 3}}, "extra": extra}},
                badges={"path": {"first": "2026-12-14", "ch1": "2026-12-15"}}, stamps={"2026-12-14": ["path"]})
    ctx, pg = new_page(browser, base, storage=json.dumps(seed))
    pg.goto(base + R)
    FROM = pg.evaluate("__sn.FROM")
    d = stored(pg)
    ex = d["games"]["path"]["extra"]
    want = "".join(old_prog[f] if f >= 0 else "0" for f in FROM)
    lost = sum(1 for i, ch in enumerate(old_prog) if ch != "0" and i not in FROM)
    check("★は 問題ごとに 新しい場所へ（入れかえた問題は 未クリア）", ex["prog"] == want and ex["rev"] == 2, ex)
    check("入れかえで 未クリアに 戻ったのは 解いてあった %d問 だけ" % lost, lost > 0 and sum(1 for c in want if c != "0") == 41 - lost and ex["revLost"] == lost)
    arc = stored(pg, ARCHIVE)
    check("前の記録を 残す（%s）" % ARCHIVE, arc and arc["prog"] == old_prog and arc["rev"] == 1, arc)
    keys = pg.evaluate("Object.keys(localStorage)")
    check("保存のキーは すべて suuji-tsunagi. で始まる", all(k.startswith("suuji-tsunagi.") for k in keys), keys)
    check("回数・最速・実績・スタンプは そのまま", all(ex[k] == v for k, v in extra.items() if k != "prog") and d["badges"]["path"] == seed["badges"]["path"]
          and d["stamps"] == seed["stamps"] and d["games"]["path"]["modes"]["stage"]["plays"] == 55, ex)
    txt = pg.inner_text("#revnote")
    check("お知らせが 出る（30問・戻った数）", pg.is_visible("#revnote") and "30問" in txt and ("%d問" % lost) in txt and "見直しました" in txt, txt)
    check("お知らせに 答えの 手がかりは ない", not re.search(r"[0-9]+ のあと|行き止まり|取り残", txt))
    check("お知らせ：はみ出さない", no_overflow(pg))
    shot(pg, "notice-390.png")
    pg.click("#revnote-ok")
    check("「わかった」で 閉じる", not pg.is_visible("#revnote") and stored(pg)["games"]["path"]["extra"]["revNote"] == 0)
    first0 = want.index("0")
    check("「続きから」は 最初の 未クリア（新しい問題 第%d問）" % (first0 + 1), ("第%d問" % (first0 + 1)) in pg.inner_text("#start") and FROM[first0] == -1)
    pg.click("#open-stages")
    last = max(i for i, c in enumerate(want) if c != "0")
    dis = pg.evaluate("Array.prototype.map.call(document.querySelectorAll('#stages .st-btn'),function(b){return b.disabled})")
    check("いままで 進んだところまでは 全部 選べる（その先は まだ）", not any(dis[:last + 2]) and all(dis[last + 2:]), (last, dis.count(True)))
    shot(pg, "stages-after-migration.png")
    pg.click('#stages .st-btn[data-stage="%d"]' % first0)
    pg.evaluate("__sn.trace(__sn.sol())")
    wait_result(pg)
    p2 = stored(pg)["games"]["path"]["extra"]["prog"]
    check("新しい問題を 解くと ★がつく（ほかは 変わらない）", p2[first0] == "3" and p2[:first0] + "0" + p2[first0 + 1:] == want)
    pg.reload()
    check("読み直しても もう 移さない・お知らせも 出ない・前の記録も そのまま",
          stored(pg)["games"]["path"]["extra"]["prog"] == p2 and not pg.is_visible("#revnote") and stored(pg, ARCHIVE)["prog"] == old_prog)
    ctx.close()

    for w, h in SIZES:
        ctx, pg = new_page(browser, base, width=w, height=h, storage=json.dumps(seed))
        pg.goto(base + R)
        box = pg.locator("#revnote .sheet").bounding_box()
        btn = pg.locator("#revnote-ok").bounding_box()
        check("幅 %d：お知らせが 画面に 収まる・ボタンが 押せる" % w, pg.is_visible("#revnote") and no_overflow(pg) and box["x"] >= 0 and box["x"] + box["width"] <= w + 0.5
              and btn["y"] + btn["height"] <= h + 0.5 and btn["height"] >= 44, (box, btn))
        if w == 320:
            shot(pg, "notice-320.png")
        ctx.close()

    # はじめての人・全部 解いた人・解いた問題が 1つも 入れかわっていない人
    ctx, pg = new_page(browser, base, storage=json.dumps(QUIET))
    pg.goto(base + R)
    check("はじめての人：お知らせなし・前の記録の 置き場も 作らない", not pg.is_visible("#revnote") and stored(pg, ARCHIVE) is None and stored(pg)["games"]["path"]["extra"]["rev"] == 2)
    ctx.close()
    full = dict(QUIET, games={"path": {"extra": {"prog": "3" * 100}}})
    ctx, pg = new_page(browser, base, storage=json.dumps(full))
    pg.goto(base + R)
    p = stored(pg)["games"]["path"]["extra"]
    check("全部 解いた人：70問は ★3 のまま・新しい 30問が 未クリア・全部 選べる", p["prog"].count("3") == 70 and p["prog"].count("0") == 30 and p["revLost"] == 30
          and pg.evaluate("__sn.STAGES.every(function(_,i){return __sn.unlocked(i)})"))
    ctx.close()
    one = dict(QUIET, games={"path": {"extra": {"prog": "32" + "0" * 98}}})
    ctx, pg = new_page(browser, base, storage=json.dumps(one))
    pg.goto(base + R)
    p = stored(pg)["games"]["path"]["extra"]
    check("解いた問題が 入れかわっていない人：★は 1つも 減らない と 知らせる", p["revLost"] == 0 and sum(int(c) for c in p["prog"]) == 5 and "減っていません" in pg.inner_text("#revnote"))
    ctx.close()
    # 第2版で 遊んでいる人（rev=2）は 何も しない
    cur = dict(QUIET, games={"path": {"extra": {"prog": "3" * 12 + "0" * 88, "rev": 2}}})
    ctx, pg = new_page(browser, base, storage=json.dumps(cur))
    pg.goto(base + R)
    pg.click("#open-stages")
    check("第2版の記録は そのまま（移さない・お知らせなし）", stored(pg, ARCHIVE) is None and pg.evaluate("__sn.progStr()") == "3" * 12 + "0" * 88 and not pg.is_visible("#revnote")
          and pg.locator("#stages .st-btn:disabled").count() == 87)
    ctx.close()
    # 保存できない端末・こわれた記録
    ctx, pg = new_page(browser, base, init=NO_STORAGE)
    pg.goto(base + R)
    pg.click("#tut-skip")
    pg.click("#start")
    pg.evaluate("__sn.trace(__sn.sol())")
    wait_result(pg)
    check("保存できない端末でも 遊べる", pg.is_visible("#res-num"))
    ctx.close()
    for name, prog in (("文字が変", "9x3"), ("数", 12345), ("長すぎ", "3" * 300)):
        raw = dict(QUIET, games={"path": {"extra": {"prog": prog, "rev": "x"}}})
        ctx, pg = new_page(browser, base, storage=json.dumps(raw))
        pg.goto(base + R)
        if pg.is_visible("#revnote"):
            pg.click("#revnote-ok")
        pg.click("#start")
        pg.evaluate("__sn.trace(__sn.sol())")
        wait_result(pg)
        e = stored(pg)["games"]["path"]["extra"]
        check("進みの記録が おかしい（%s）ときも 遊べて 保存できる" % name, re.fullmatch(r"[0-3]{100}", e["prog"]) is not None and e["rev"] == 2, e)
        ctx.close()


def main():
    srv, base = start_server()
    t0 = time.time()
    only = [a for a in sys.argv[1:] if not a.startswith("--")]
    tests = [test_audit, test_new_stages_ui, test_migration]
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for t in tests:
            if only and not any(o in t.__name__ for o in only):
                continue
            t(browser, base)
        browser.close()
    srv.shutdown()
    sys.exit(helpers.summary(t0))


if __name__ == "__main__":
    main()
