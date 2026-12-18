"""全新關卡產生器（Python 版）：
隨機擺好答案 → 從答案格長出相連色塊 → 用 C 求解器檢查唯一解 → 依推理技巧分級 → 每種尺寸排出由易到難的 8 關。
用法：python3 tools/generate_levels.py [種子] [--old 舊關卡.json]
輸出：src/levels.js、src/levels.json
"""
import argparse, json, math, pathlib, sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from solver import solve  # noqa: E402
from logic import grade  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
PLAN = {
    5: ["basic", "basic", "basic", "cross", "cross", "cross", "cross", "cross"],
    7: ["basic", "basic", "cross", "cross", "cross", "cross", "advanced", "advanced"],
    9: ["basic", "cross", "cross", "cross", "cross", "advanced", "advanced", "advanced"],
}


class Random:
    """線性同餘亂數（與舊版 JavaScript 產生器相同，同一個種子得到同一批關卡）"""

    def __init__(self, seed):
        self.seed = seed & 0xFFFFFFFF

    def __call__(self):
        self.seed = (self.seed * 1664525 + 1013904223) & 0xFFFFFFFF
        return self.seed / 4294967296

    def shuffle(self, items):
        for i in range(len(items) - 1, 0, -1):
            j = math.floor(self() * (i + 1))
            items[i], items[j] = items[j], items[i]
        return items


def neighbors(i, n):
    r, c = divmod(i, n)
    for rr, cc in ((r - 1, c), (r + 1, c), (r, c - 1), (r, c + 1)):
        if 0 <= rr < n and 0 <= cc < n:
            yield rr * n + cc


def connected(regions, n, g):
    cells = [i for i, x in enumerate(regions) if x == g]
    if not cells:
        return False
    seen, todo = {cells[0]}, [cells[0]]
    while todo:
        for j in neighbors(todo.pop(), n):
            if regions[j] == g and j not in seen:
                seen.add(j)
                todo.append(j)
    return len(seen) == len(cells)


def board(n, rnd):
    cols = rnd.shuffle(list(range(n)))
    if any(r and abs(c - cols[r - 1]) <= 1 for r, c in enumerate(cols)):
        return None  # 答案的松鼠不能相鄰
    regions = [-1] * (n * n)
    seeds = {r * n + c for r, c in enumerate(cols)}
    for r, c in enumerate(cols):
        regions[r * n + c] = r
    weight = [.3 + rnd() * 1.4 for _ in range(n)]
    # 從答案格向外長出色塊，權重大的色塊長得比較快
    while -1 in regions:
        edges = [(j, g) for i, g in enumerate(regions) if g >= 0 for j in neighbors(i, n) if regions[j] < 0]
        t = rnd() * sum(weight[g] for _, g in edges)
        k = 0
        while True:
            t -= weight[edges[k][1]]
            if not t > 0:
                break
            k += 1
        regions[edges[k][0]] = edges[k][1]
    # 修補：還有第二組解時，把那組解的一隻松鼠所在格子改劃給相鄰色塊，讓那組解失效
    for _ in range(300):
        r = solve(n, regions, limit=2, max_nodes=200_000)
        if not r["complete"] and r["stop_reason"] != "limit":
            return None
        if len(r["solutions"]) == 1:
            break
        other = next(s for s in r["solutions"] if any(row * n + c not in seeds for row, c in enumerate(s)))
        cand = rnd.shuffle([row * n + c for row, c in enumerate(other) if row * n + c not in seeds])
        moved = False
        for i in cand:
            g = regions[i]
            nb = rnd.shuffle([regions[j] for j in neighbors(i, n) if regions[j] != g])
            for h in nb:
                regions[i] = h
                if connected(regions, n, g):
                    moved = True
                    break
                regions[i] = g
            if moved:
                break
        if not moved:
            return None
    sizes = [regions.count(g) for g in range(n)]
    if sum(s == 1 for s in sizes) > 2 or max(sizes) > math.floor(n * 2.2 + .5):
        return None  # 色塊大小要平均一點
    mapping = {}
    return [mapping.setdefault(g, len(mapping)) for g in regions]


def generate(seed, old):
    rnd, levels = Random(seed), []
    for n, want in PLAN.items():
        pool = {"basic": [], "cross": [], "advanced": []}
        need = {g: want.count(g) for g in pool}
        tries = 0
        while any(len(pool[g]) < need[g] for g in pool):
            tries += 1
            if tries > 40000:
                raise RuntimeError(f"generation limit {n}")
            regions = board(n, rnd)
            if not regions or tuple(regions) in old:
                continue
            r = solve(n, regions, limit=2)
            if not r["complete"] or len(r["solutions"]) != 1:
                continue
            g = grade(n, regions)
            if len(pool[g]) >= need[g] or any(p["regions"] == regions for p in pool[g]):
                continue
            pool[g].append({"regions": regions, "solution": r["solutions"][0], "nodes": r["nodes"]})
        for g in pool:
            pool[g].sort(key=lambda p: p["nodes"])
        used = dict.fromkeys(pool, 0)
        for i, g in enumerate(want):
            p = pool[g][used[g]]
            used[g] += 1
            levels.append({"n": n, "id": f"{n}-{i + 1}", "regions": p["regions"], "solution": p["solution"]})
        print(f"{n}×{n}: {' '.join(want)} ({tries} boards tried)")
    return levels


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("seed", nargs="?", type=int, default=20261218)
    ap.add_argument("--old", default=str(ROOT / "src" / "levels.json"), help="要避開的舊關卡")
    ap.add_argument("--out", default=str(ROOT / "src"), help="輸出資料夾")
    args = ap.parse_args()
    old = {tuple(p["regions"]) for p in json.loads(pathlib.Path(args.old).read_text(encoding="utf-8"))}
    levels = generate(args.seed, old)
    text = json.dumps(levels, separators=(",", ":"), ensure_ascii=False)
    out = pathlib.Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    (out / "levels.js").write_text("window.CAT_LEVELS=" + text + ";\n", encoding="utf-8")
    (out / "levels.json").write_text(text, encoding="utf-8")
    print(f"Generated {len(levels)} new unique connected levels")


if __name__ == "__main__":
    main()
