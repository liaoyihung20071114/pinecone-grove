"""檢查 src/levels.json 的 24 關：唯一解、答案正確、色塊相連、難度符合產生器的規劃。
執行：python3 tests/test_levels.py"""
import json, pathlib, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
from solver import solve  # noqa: E402
from logic import grade  # noqa: E402
from generate_levels import PLAN, connected  # noqa: E402


def main():
    levels = json.loads((ROOT / "src" / "levels.json").read_text(encoding="utf-8"))
    assert len(levels) == 24
    for level in levels:
        n, regions = level["n"], level["regions"]
        r = solve(n, regions, limit=2)
        assert r["complete"] and r["solutions"] == [level["solution"]], level["id"]
        assert all(connected(regions, n, g) for g in range(n)), level["id"]
        index = int(level["id"].split("-")[1]) - 1
        assert grade(n, regions) == PLAN[n][index], (level["id"], grade(n, regions))
    print("PASS levels.py: 24 關皆唯一解、色塊相連、難度與規劃相符")


if __name__ == "__main__":
    main()
