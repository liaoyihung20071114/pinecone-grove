"""Python 端呼叫 C 求解器（c/solver.c）的介面，透過 ctypes 載入 build/libsolver.so。
網頁版呼叫的是同一份 C 原始碼編譯成的 WebAssembly，所以兩邊的結果完全一致。
"""
import ctypes, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
LIB_PATH = ROOT / "build" / "libsolver.so"
STOP = [None, "limit", "nodes", "timeout"]


def _load():
    src = ROOT / "c" / "solver.c"
    if not LIB_PATH.exists() or LIB_PATH.stat().st_mtime < src.stat().st_mtime:
        from embed_wasm import build_shared  # 需要時自動用 gcc 重新編譯
        build_shared()
    lib = ctypes.CDLL(str(LIB_PATH))
    lib.solve.argtypes = [ctypes.c_int] * 5 + [ctypes.c_double]
    lib.solve.restype = ctypes.c_int
    return lib


_lib = _load()
_regions = (ctypes.c_int * 144).in_dll(_lib, "in_regions")
_fixed = (ctypes.c_int * 144).in_dll(_lib, "in_fixed")
_blocked = (ctypes.c_int * 144).in_dll(_lib, "in_blocked")
_solutions = (ctypes.c_int * (8192 * 12)).in_dll(_lib, "out_solutions")
_trace = (ctypes.c_int * 36).in_dll(_lib, "out_trace")
_info = (ctypes.c_double * 4).in_dll(_lib, "out_info")


def solve(n, regions, fixed=(), blocked=(), limit=50, max_nodes=2_000_000, timeout=5000):
    """回傳 dict：solutions（每個解是「第 r 行的松鼠在第幾列」）、complete、stop_reason、nodes、trace。"""
    if not 4 <= n <= 12 or len(regions) != n * n:
        raise ValueError("棋盤大小須為 4–12 格，且每格都要有色塊")
    if len(set(regions)) < n:
        raise ValueError(f"至少需要 {n} 種色塊")
    for k, g in enumerate(regions):
        _regions[k] = g
    for k, i in enumerate(fixed):
        _fixed[k] = i
    for k, i in enumerate(blocked):
        _blocked[k] = i
    stop = STOP[_lib.solve(n, len(fixed), len(blocked), limit, max_nodes, timeout)]
    count, nodes, steps = int(_info[0]), int(_info[1]), int(_info[2])
    return {
        "solutions": [list(_solutions[s * n:s * n + n]) for s in range(count)],
        "complete": stop is None,
        "stop_reason": stop,
        "nodes": nodes,
        "trace": [tuple(_trace[k * 3:k * 3 + 3]) for k in range(steps)],
    }
