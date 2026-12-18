"""編譯 c/solver.c：
  1. 用 clang 編成 WebAssembly，把 base64 填進 src/engine.js 給網頁使用；
  2. 用 gcc 編成共享函式庫 build/libsolver.so 給 Python（ctypes）使用。
用法：python3 tools/embed_wasm.py
"""
import base64, pathlib, re, subprocess, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "c" / "solver.c"
BUILD = ROOT / "build"
EXPORTS = ["in_regions", "in_fixed", "in_blocked", "out_solutions", "out_trace", "out_info"]


def build_wasm() -> bytes:
    BUILD.mkdir(exist_ok=True)
    out = BUILD / "solver.wasm"
    cmd = ["clang", "--target=wasm32", "-nostdlib", "-Oz", "-Wl,--no-entry",
           "-Wl,--allow-undefined", "-Wl,--strip-all", *[f"-Wl,--export={e}" for e in EXPORTS],
           "-o", str(out), str(SRC)]
    subprocess.run(cmd, check=True)
    data = out.read_bytes()
    # Chrome 只允許主執行緒同步編譯 4KB 以內的模組
    if len(data) > 4096:
        sys.exit(f"solver.wasm 有 {len(data)} bytes，超過 4KB 同步編譯上限")
    return data


def build_shared() -> pathlib.Path:
    BUILD.mkdir(exist_ok=True)
    lib = BUILD / "libsolver.so"
    subprocess.run(["gcc", "-O2", "-Wall", "-shared", "-fPIC", "-o", str(lib), str(SRC)], check=True)
    return lib


def embed(data: bytes) -> None:
    engine = ROOT / "src" / "engine.js"
    text = engine.read_text(encoding="utf-8")
    b64 = base64.b64encode(data).decode()
    new, count = re.subn(r"/\*WASM-BEGIN\*/'[^']*'/\*WASM-END\*/", f"/*WASM-BEGIN*/'{b64}'/*WASM-END*/", text)
    if count != 1:
        sys.exit("src/engine.js 找不到 WASM 標記")
    engine.write_text(new, encoding="utf-8")


if __name__ == "__main__":
    wasm = build_wasm()
    embed(wasm)
    lib = build_shared()
    print(f"solver.wasm {len(wasm)} bytes → src/engine.js；{lib.relative_to(ROOT)}")
