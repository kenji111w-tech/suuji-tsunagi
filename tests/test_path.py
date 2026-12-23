"""ナンバーパス（数字つなぎ）の通しテスト（Playwright / python）
使い方:  python3 tests/test_path.py [--no-shots] [名前の一部]"""
import json
import sys
import time

from playwright.sync_api import sync_playwright
from helpers import (BROKEN, NO_STORAGE, check, new_page, no_overflow, page_errors, pwa_checks,
                     shot, start_server, stored, common_checks)
import helpers
helpers.KEY = "suuji-tsunagi.v1"

R = "suuji-tsunagi/"
QUIET = {"tutorial": {"path": True}, "settings": {"se": False, "bgm": False}}


def st(pg):
    return pg.evaluate("__sn.state()")


def wait_result(pg):
    pg.wait_for_selector("#scr-result:not([hidden])", timeout=6000)
    pg.wait_for_timeout(550)


def mouse_trace(pg, cells):
    """本物の マウス操作で マスを順に なぞる"""
    a = pg.evaluate("__sn.xy(%d)" % cells[0])
    pg.mouse.move(a["x"], a["y"])
    pg.mouse.down()
    for c in cells[1:]:
        b = pg.evaluate("__sn.xy(%d)" % c)
        pg.mouse.move(b["x"], b["y"], steps=3)
    pg.mouse.up()


def touch_trace(pg, cells):
    cdp = pg.context.new_cdp_session(pg)
    a = pg.evaluate("__sn.xy(%d)" % cells[0])
    cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": a["x"], "y": a["y"]}]})
    px, py = a["x"], a["y"]
    for c in cells[1:]:
        b = pg.evaluate("__sn.xy(%d)" % c)
        for k in (1, 2, 3):
            cdp.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [{"x": px + (b["x"] - px) * k / 3, "y": py + (b["y"] - py) * k / 3}]})
        px, py = b["x"], b["y"]
    cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
    cdp.detach()


# ---------- 自前の 全探索（ゲームの js とは 別に 書いた もの） ----------
def py_count(W, H, clue, limit=2):
    N = W * H
    nb = []
    for i in range(N):
        r, c = divmod(i, W)
        a = []
        if r > 0: a.append(i - W)
        if r < H - 1: a.append(i + W)
        if c > 0: a.append(i - 1)
        if c < W - 1: a.append(i + 1)
        nb.append(a)
    pos = {v: i for i, v in enumerate(clue) if v}
    if 1 not in pos or N not in pos:
        return 0, None
    clued = sorted(pos)
    nxt = {}
    j = 0
    for v in range(1, N + 1):
        while j < len(clued) and clued[j] <= v:
            j += 1
        nxt[v] = clued[j] if j < len(clued) else None
    used = [False] * N
    order = [0] * (N + 1)
    res = {"n": 0, "sol": None}

    def md(a, b):
        return abs(a // W - b // W) + abs(a % W - b % W)

    def reach_all(cur, remain):
        seen = {cur}
        st_ = [cur]
        n = 0
        while st_:
            x = st_.pop()
            for y in nb[x]:
                if not used[y] and y not in seen:
                    seen.add(y)
                    n += 1
                    st_.append(y)
        return n == remain

    def rec(cur, k):
        if res["n"] >= limit:
            return
        if k == N:
            res["n"] += 1
            if res["sol"] is None:
                res["sol"] = order[1:N + 1]
            return
        want = pos.get(k + 1)
        for y in nb[cur]:
            if used[y]:
                continue
            if want is not None and y != want:
                continue
            if want is None and clue[y]:
                continue
            nv = nxt[k + 1]
            if nv is not None and md(y, pos[nv]) > nv - (k + 1):
                continue
            used[y] = True
            order[k + 1] = y
            if reach_all(y, N - k - 1):
                rec(y, k + 1)
            used[y] = False

    s = pos[1]
    used[s] = True
    order[1] = s
    rec(s, 1)
    return res["n"], res["sol"]


def unpack(q):
    clue = [int(x) if x else 0 for x in q["c"].split(",")]
    path = [int(x) for x in q["s"].split(".")]
    return clue, path


def valid_path(W, H, clue, path):
    N = W * H
    if sorted(path) != list(range(N)):
        return False
    for i, c in enumerate(path):
        if clue[c] and clue[c] != i + 1:
            return False
        if i:
            a, b = path[i - 1], c
            if abs(a // W - b // W) + abs(a % W - b % W) != 1:
                return False
    return True


def test_first_play(browser, base):
    print("[1] お手本 → 第1問（指でなぞる）→ 結果・記録・スタンプ・実績 → 次の問題")
    ctx, pg = new_page(browser, base, storage=json.dumps({"settings": {"se": False, "bgm": False}}))
    pg.goto(base + R)
    check("最初の1回は お手本が出る", pg.is_visible("#tut"))
    pg.wait_for_selector("#tut-actions:not([hidden])", timeout=15000)
    check("お手本：4×4 を なぞり終える", pg.locator("#tut-stage svg.solved").count() == 1)
    pg.click("#tut-skip")
    shot(pg, "suuji-tsunagi-start.png")
    check("タイトル：解いた問題 0/100", "0/100" in pg.inner_text("#best-label").replace("\n", ""))
    pg.click("#start")
    check("お手本を見たことを保存", stored(pg)["tutorial"].get("path") is True)
    s = st(pg)
    check("第1問（5×5）・道は 1 のマスだけ", s["idx"] == 0 and s["len"] == 1 and s["w"] == 5 and s["mode"] == "stage", s)
    sol = pg.evaluate("__sn.sol()")
    mouse_trace(pg, sol[:13])
    check("指でなぞると 道がのびる（13マス）", st(pg)["len"] == 13, st(pg)["len"])
    check("道の先が わかる（点線の丸）・数が出る", pg.locator("#sn-board .pend").count() == 1 and "13 / 25" in pg.inner_text("#sn-count"))
    shot(pg, "suuji-tsunagi-play.png")
    mouse_trace(pg, sol[12:])
    s = st(pg)
    check("全マスを通ると 完成", s["done"] and s["len"] == 25, s)
    check("完成の表示", "完成" in pg.inner_text("#sn-status"))
    wait_result(pg)
    d = stored(pg)
    check("★3（ヒントなし・早い）", pg.locator("#res-num .sn-stars .on").count() == 3)
    check("進みを保存（第1問 ★3）", d["games"]["path"]["extra"]["prog"].startswith("3"), d["games"]["path"]["extra"])
    check("スタンプ", len(d["stamps"]) == 1)
    check("実績：最初の1問", "first" in d["badges"]["path"])
    check("結果に 解いた道の図", pg.locator(".sn-res .sn-svg .pline").count() == 1)
    shot(pg, "suuji-tsunagi-result.png", full=True)
    check("「次の問題（第2問）」", "第2問" in pg.inner_text("#again"))
    pg.click("#again")
    check("第2問が始まる", st(pg)["idx"] == 1)
    touch_trace(pg, pg.evaluate("__sn.sol()"))
    check("タッチ操作で 解ける", st(pg)["done"], st(pg)["len"])
    wait_result(pg)
    pg.click("#res-ready")
    check("タイトル：続きから 第3問", "第3問" in pg.inner_text("#start"))
    common_checks(pg, "ナンバーパス")
    ctx.close()


def test_all_unique(browser, base):
    print("[2] 全ステージ：答えは ちょうど1つ・通り道が正しい（別に書いた全探索で確かめる）")
    ctx, pg = new_page(browser, base, storage=json.dumps(QUIET))
    pg.goto(base + R)
    S = pg.evaluate("window.SN_STAGES")
    check("100問（%d問）" % len(S), len(S) == 100)
    sizes = {}
    for q in S:
        sizes[q["w"]] = sizes.get(q["w"], 0) + 1
    check("5×5〜8×8 の4章（各25問）", sizes == {5: 25, 6: 25, 7: 25, 8: 25} and all(q["w"] == q["h"] and q["ch"] == q["w"] - 4 for q in S), sizes)
    bad = []
    t0 = time.time()
    for i, q in enumerate(S):
        clue, path = unpack(q)
        W, H = q["w"], q["h"]
        if not valid_path(W, H, clue, path):
            bad.append((i, "答えの道が正しくない"))
            continue
        if clue[path[0]] != 1 or clue[path[-1]] != W * H:
            bad.append((i, "1 と 最後の数が 見えていない"))
        n, sol = py_count(W, H, clue)
        if n != 1 or sol != path:
            bad.append((i, "答えの数 %d" % n))
    check("全%d問：答えは ちょうど1つ・答えの道と一致（python の全探索 %.1f秒）" % (len(S), time.time() - t0), not bad, bad[:5])
    check("同じ問題がない", len(set(q["c"] for q in S)) == len(S))
    clues = [sum(1 for x in q["c"].split(",") if x) for q in S]
    check("ヒントの数は 章の中で 減っていく（はじめ ＞ おわり）", all(clues[c * 25] > clues[c * 25 + 24] for c in range(4)), clues)
    check("ゲームの js の検査でも 全問 答えは1つ", pg.evaluate("__sn.STAGES.every(function(p){return SN.solve(p.w,p.h,p.clue,2).count===1})"))
    days = pg.evaluate("""(function(){var out=[];for(var i=0;i<20;i++){var d=HM.addDays('2026-12-13',i);var p=__sn.makeDaily(d);
        out.push({w:p.w,h:p.h,clue:p.clue,sol:p.sol});}return out;})()""")
    badd = []
    for i, p in enumerate(days):
        n, sol = py_count(p["w"], p["h"], p["clue"])
        path = [p["sol"].index(v) for v in range(1, p["w"] * p["h"] + 1)]
        if n != 1 or sol != path:
            badd.append(i)
    check("今日の1問（20日ぶん）も 答えは1つだけ", not badd, badd)
    check("今日の1問は 日付で決まる（同じ日は同じ・次の日は別）",
          pg.evaluate("JSON.stringify(__sn.makeDaily('2026-12-13').clue)==JSON.stringify(__sn.makeDaily('2026-12-13').clue)")
          and days[0]["clue"] != days[1]["clue"])
    ctx.close()


def test_rules(browser, base):
    print("[3] 決まり：となりだけ・数字のマスは その番だけ・戻る・1手戻す・消す・ヒント")
    ctx, pg = new_page(browser, base, storage=json.dumps(QUIET))
    pg.goto(base + R)
    # 道の6マス目より先で、ちがう番の 数字のマスが となりに来る 問題を えらぶ（第31問から 順に さがす）
    for idx in range(30, 100):
        pg.evaluate("__sn.startStage(%d)" % idx)
        p = pg.evaluate("__sn.puzzle()")
        sol = pg.evaluate("__sn.sol()")
        W = p["w"]
        nbs = pg.evaluate("SN.nb(%d,%d)" % (W, W))
        ks = [i for i in range(1, len(sol)) if not p["clue"][sol[i]] and any(p["clue"][n] and p["clue"][n] != i + 1 and n not in sol[:i] for n in nbs[sol[i - 1]])]
        if ks and ks[0] >= 6:
            break
    start = sol[0]
    # となりでない マスへは 行けない
    far = [c for c in range(W * W) if abs(c // W - start // W) + abs(c % W - start % W) >= 3 and not p["clue"][c]][0]
    pg.evaluate("__sn.trace([%d])" % far)   # はなれたマスを 押す（1 のマスから なぞると 途中のマスを 1つずつ 進むので、押すだけで 確かめる）
    check("となりでない マスへは 飛べない（道は 1マスのまま）", st(pg)["len"] == 1, st(pg))
    # 数字のマスは その番でしか 入れない
    k = next(i for i in range(1, len(sol)) if not p["clue"][sol[i]] and any(p["clue"][n] and p["clue"][n] != i + 1 and n not in sol[:i] for n in pg.evaluate("SN.nb(%d,%d)[%d]" % (W, W, sol[i - 1]))))
    wrong = next(n for n in pg.evaluate("SN.nb(%d,%d)[%d]" % (W, W, sol[k - 1])) if p["clue"][n] and p["clue"][n] != k + 1 and n not in sol[:k])
    msg = pg.evaluate("__sn.trace(%s)" % json.dumps(sol[:k] + [wrong]))
    check("数字のマスは その番でないと 入れない（理由を表示）", st(pg)["len"] == k and ("の番" in msg or "決まった" in msg), (st(pg)["len"], k, msg))
    # 戻る：来た道を なぞり返す
    pg.evaluate("__sn.trace(%s)" % json.dumps(sol[k - 1:k - 4:-1]))
    check("来た道を なぞり返すと 戻る", st(pg)["len"] == k - 2, st(pg)["len"])
    # 道の途中を 押すと そこまでに
    pg.evaluate("__sn.trace([%d])" % sol[2])
    check("道の途中から なぞり直せる（そこまでに縮む）", st(pg)["len"] == 3)
    h = st(pg)["hist"]
    pg.click("#sn-undo")
    check("1手戻す", st(pg)["len"] == k - 2 and st(pg)["hist"] == h - 1, st(pg))
    pg.click("#sn-reset")
    check("消す（1 のマスだけ）", st(pg)["len"] == 1)
    pg.click("#sn-undo")
    check("消すも 1手戻せる", st(pg)["len"] == k - 2)
    # ヒント：まちがった道を 消して 次のマスを出す
    pg.click("#sn-reset")
    nb = pg.evaluate("SN.nb(%d,%d)[%d]" % (W, W, start))
    wrong1 = [n for n in nb if n != sol[1] and not p["clue"][n]]
    if wrong1:
        pg.evaluate("__sn.trace([%d,%d])" % (start, wrong1[0]))
    before = st(pg)["len"]
    pg.click("#sn-hint")
    s = st(pg)
    check("ヒント：正しいところまで残し、次のマスの数を出す",
          s["hints"] == 1 and s["len"] == 1 and len(s["hintCells"]) == 1 and pg.locator("#sn-board .hint-dot").count() == 1, (before, s))
    hc = int(list(s["hintCells"].keys())[0])
    check("ヒントの数は 正しい答えの数", s["hintCells"][str(hc)] == sol.index(hc) + 1)
    pg.evaluate("__sn.trace(%s)" % json.dumps(sol))
    wait_result(pg)
    check("ヒント1回 → ★2", pg.locator("#res-num .sn-stars .on").count() == 2)
    check("★はタイムとヒントで（仮決め）", pg.evaluate("[__sn.stars(5,10,0),__sn.stars(5,41,0),__sn.stars(8,150,1),__sn.stars(8,500,1),__sn.stars(6,5,2)]") == [3, 2, 2, 1, 1])
    ctx.close()


def test_stages_daily(browser, base):
    print("[4] ステージ一覧（順に解く）・今日の1問（日付）")
    ctx, pg = new_page(browser, base, storage=json.dumps(QUIET), init="window.HM={_fakeToday:'2026-12-20'};")
    pg.goto(base + R)
    pg.click("#open-stages")
    n = pg.locator("#stages .st-btn").count()
    check("ステージ一覧に 全問（%d）・4章" % n, n == 100 and pg.locator("#stages .st-chap").count() == 4)
    check("まだ解いていない先は 選べない", pg.locator("#stages .st-btn:disabled").count() == n - 1)
    pg.click('#stages .st-btn[data-stage="0"]')
    pg.evaluate("__sn.trace(__sn.sol())")
    wait_result(pg)
    pg.click("#res-ready")
    pg.click("#open-stages")
    check("1問解くと 次が選べる", pg.locator("#stages .st-btn:disabled").count() == n - 2)
    check("一覧に ★", "★★★" in pg.inner_text('#stages .st-btn[data-stage="0"]'))
    pg.click("#stages [data-close]")
    pg.click("#open-daily")
    s = st(pg)
    check("今日の1問が 始まる（7×7）", s["mode"] == "daily" and s["w"] == 7 and pg.inner_text("#sn-name") == "今日の1問", s)
    c1 = pg.evaluate("__sn.puzzle().clue")
    pg.evaluate("__sn.trace(__sn.sol())")
    wait_result(pg)
    d = stored(pg)
    check("今日の1問の記録（モード別）", d["games"]["path"]["modes"]["daily"]["plays"] == 1 and d["games"]["path"]["extra"]["dailyDone"] == "2026-12-20")
    check("実績：今日の1問", "daily1" in d["badges"]["path"])
    pg.click("#res-ready")
    check("タイトルに 今日の1問 済", "済" in pg.inner_text("#plays-label"))
    ctx.close()
    ctx, pg = new_page(browser, base, storage=json.dumps(QUIET), init="window.HM={_fakeToday:'2026-12-20'};")
    pg.goto(base + R)
    pg.click("#open-daily")
    check("同じ日は 同じ問題（別の端末でも）", pg.evaluate("__sn.puzzle().clue") == c1)
    ctx.close()
    ctx, pg = new_page(browser, base, storage=json.dumps(QUIET), init="window.HM={_fakeToday:'2026-12-21'};")
    pg.goto(base + R)
    pg.click("#open-daily")
    check("次の日は 別の問題", pg.evaluate("__sn.puzzle().clue") != c1)
    ctx.close()


def test_broken_storage(browser, base):
    print("[5] localStorage が空・壊れている・使えない")
    cases = dict(BROKEN)
    cases["空"] = None
    cases["進みが変"] = json.dumps({"games": {"path": {"extra": {"prog": "9x3", "best5": "a"}}}})
    for name, raw in cases.items():
        ctx, pg = new_page(browser, base, storage=raw)
        pg.goto(base + R)
        if pg.is_visible("#tut"):
            pg.click("#tut-skip")
        if pg.is_visible("#revnote"):   # 第1版の記録と みなされたときの「問題を見直しました」
            pg.click("#revnote-ok")
        pg.click("#start")
        pg.evaluate("__sn.trace(__sn.sol())")
        wait_result(pg)
        d = stored(pg)
        check("記録が %s でも 遊べて 保存できる" % name, d["games"]["path"]["modes"]["stage"]["plays"] == 1 and "3" in d["games"]["path"]["extra"]["prog"])
        ctx.close()
    ctx, pg = new_page(browser, base, init=NO_STORAGE)
    pg.goto(base + R)
    pg.click("#tut-skip")
    pg.click("#start")
    pg.evaluate("__sn.trace(__sn.sol())")
    wait_result(pg)
    check("localStorage が使えなくても 遊べる", pg.is_visible("#res-num"))
    ctx.close()


def test_widths(browser, base):
    print("[6] 幅 320 / 390 / 430：はみ出さない・8×8 のマスが 指で なぞれる大きさ")
    for w, h in ((320, 568), (390, 844), (430, 932)):
        ctx, pg = new_page(browser, base, width=w, height=h, storage=json.dumps(QUIET))
        pg.goto(base + R)
        ok_ready = no_overflow(pg)
        pg.evaluate("__sn.startStage(99)")
        ok_play = no_overflow(pg)
        px = pg.evaluate("__sn.xy(0).cellPx")
        bottom = pg.locator(".sn-ctrl").bounding_box()
        ok_fit = bottom["y"] + bottom["height"] <= h + 1
        mouse_trace(pg, pg.evaluate("__sn.sol()"))
        ok_solve = st(pg)["done"]
        wait_result(pg)
        ok_res = no_overflow(pg)
        pg.click("#res-ready")
        pg.click("#open-stages")
        ok_list = no_overflow(pg)
        check("幅 %d：はじめ・プレイ・結果・一覧で はみ出さない・ボタンが画面内・8×8 のマス %.0fpx・なぞって解ける" % (w, px),
              ok_ready and ok_play and ok_res and ok_list and ok_fit and px >= 30 and ok_solve, (ok_ready, ok_play, ok_res, ok_list, ok_fit, px, ok_solve))
        ctx.close()


def test_settings_pwa(browser, base):
    print("[7] 設定・ホーム画面用・テーマ・「ほかのゲーム」の場所")
    ctx, pg = new_page(browser, base, storage=json.dumps({"tutorial": {"path": True}}))
    pg.goto(base + R)
    pg.click("#start")
    pg.wait_for_timeout(200)
    check("BGM が鳴る（設定 ON）", pg.evaluate("HM.sound.isBgmPlaying()"))
    pg.click("#quit")
    check("中断で BGM が止まり タイトルへ", not pg.evaluate("HM.sound.isBgmPlaying()") and pg.is_visible("#scr-ready"))
    pg.click("#open-settings")
    for k in ("se", "bgm", "cvd", "vibe"):
        pg.click('[data-setting="%s"]' % k)
    s = stored(pg)["settings"]
    check("設定を保存", s == {"se": False, "bgm": False, "cvd": True, "vibe": False}, s)
    pg.click("#settings [data-close]")
    pg.click("#open-records")
    check("記録：進み具合と統計", pg.is_visible("#sn-stats") and "8×8" in pg.inner_text("#sn-stats"))
    pg.click("#records [data-close]")
    pg.click("#open-badges")
    check("実績 12個", pg.locator("#badges .badge-item").count() == 12)
    pg.click("#badges [data-close]")
    pwa_checks(pg, R)
    check("テーマは css/theme.css（色の変数）", pg.evaluate("fetch('css/theme.css').then(r=>r.status)") == 200
          and pg.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--path').trim()") != "")
    check("「ほかのゲーム」の場所（タイトル画面の一番上・キュッポ工房キットの帯）", pg.locator("#scr-ready > #other-games-slot:first-child + .bar").count() == 1)
    ctx.close()


def main():
    srv, base = start_server()
    t0 = time.time()
    only = [a for a in sys.argv[1:] if not a.startswith("--")]
    tests = [test_first_play, test_all_unique, test_rules, test_stages_daily, test_broken_storage, test_widths, test_settings_pwa]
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
