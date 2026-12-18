# 松果森林：C（求解器）＋ Python（關卡產生、測試）＋ HTML/CSS/JS（介面）
.PHONY: all wasm levels test web
all: wasm web

wasm:      ## 編譯 c/solver.c → WebAssembly（嵌入 src/engine.js）與 build/libsolver.so
	python3 tools/embed_wasm.py

levels:    ## 用 Python 產生新關卡
	python3 tools/generate_levels.py

web:       ## 打包成單一 HTML（index.html、dist/index.html）
	node build.mjs

test: wasm
	python3 tests/test_solver.py
	python3 tests/test_levels.py
	node tests/test-wasm.cjs
	node tests/test-engine.cjs
	node tests/test-colors.cjs
	node tests/test-logic.cjs
	node tests/test-app.cjs
