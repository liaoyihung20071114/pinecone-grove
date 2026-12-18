"""用暴力窮舉檢查 C 求解器（透過 ctypes）。執行：python3 tests/test_solver.py"""
import itertools, pathlib, random, sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent / "tools"))
from solver import solve  # noqa: E402


def brute(n, regions, fixed=(), blocked=()):
    """列出所有排列，逐一檢查規則（慢但一定正確）"""
    out = []
    for perm in itertools.permutations(range(n)):
        cells = [r * n + c for r, c in enumerate(perm)]
        if any(abs(perm[r] - perm[r + 1]) <= 1 for r in range(n - 1)):
            continue  # 上下相鄰
        if len({regions[i] for i in cells}) != n:
            continue  # 同色塊兩隻
        if any(i in blocked for i in cells) or any(i not in cells for i in fixed):
            continue
        out.append(list(perm))
    return out


def check(rnd, n, colors, cases):
    for _ in range(cases):
        regions = [rnd.randrange(colors) for _ in range(n * n)]
        if len(set(regions)) < n:
            continue
        expect = brute(n, regions)
        got = solve(n, regions, limit=100000)
        assert got["complete"], got["stop_reason"]
        assert sorted(got["solutions"]) == sorted(expect), (n, regions)
        if expect:
            # 加上已知松鼠與打叉，結果仍要和暴力法一致
            sol = rnd.choice(expect)
            fixed = [sol[0]]  # 第 0 行的松鼠
            blocked = rnd.sample([i for i in range(n * n) if i != sol[0]], n)
            assert sorted(solve(n, regions, fixed=fixed, blocked=blocked, limit=100000)["solutions"]) == \
                sorted(brute(n, regions, fixed, blocked))
            first = got["solutions"][0]
            # 推理軌跡：每一步都落在第一個解上，且數量等於行數
            assert len(got["trace"]) == n and all(first[r] == c and k >= 1 for r, c, k in got["trace"])


def main():
    rnd = random.Random(2026)
    check(rnd, 5, 5, 300)     # 色塊數 = 行數
    check(rnd, 6, 6, 150)
    check(rnd, 6, 9, 150)     # 色塊比行數多
    check(rnd, 7, 12, 60)
    # 上限、節點數限制
    r = solve(6, [i % 6 for i in range(36)], limit=1)
    assert r["stop_reason"] in ("limit", None)
    r = solve(8, [(i * 7) % 11 for i in range(64)], max_nodes=5)
    assert r["stop_reason"] == "nodes" and not r["complete"]
    try:
        solve(5, [i % 4 for i in range(25)])
        raise AssertionError("色塊不足時應該報錯")
    except ValueError:
        pass
    print("PASS solver.py: C 求解器（ctypes）與暴力窮舉結果相同，含已知松鼠、打叉、色塊多於行數、上限與錯誤處理")


if __name__ == "__main__":
    main()
