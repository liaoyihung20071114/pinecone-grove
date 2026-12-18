/* 松果森林求解器（C 版）
 * 規則：每行、每列各一隻松鼠；同一色塊最多一隻（色塊數 = n 時每色正好一隻）；
 *       任兩隻松鼠不能相鄰（包含斜角）。
 * 演算法：回溯搜尋 + MRV（每次挑「可放位置最少」的行）+ 位元遮罩剪枝。
 * 同一份原始碼有兩種編譯方式：
 *   1. clang --target=wasm32 → WebAssembly，給網頁呼叫（src/engine.js）
 *   2. gcc -shared → 共享函式庫，給 Python 透過 ctypes 呼叫（tools/、tests/）
 */
#define MAXN 12
#define MAXCELLS (MAXN * MAXN)
#define MAXSOL 8192

#ifdef __wasm__
#define EXPORT(name) __attribute__((export_name(#name)))
#define DATA /* 資料緩衝區以 wasm-ld --export 匯出 */
__attribute__((import_module("env"), import_name("now_ms"))) extern double now_ms(void);
void *memset(void *d, int v, unsigned long n) { unsigned char *p = d; while (n--) *p++ = (unsigned char)v; return d; }
#else
#define EXPORT(name) __attribute__((visibility("default")))
#define DATA __attribute__((visibility("default")))
#include <time.h>
static double now_ms(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec * 1000.0 + t.tv_nsec / 1e6; }
#endif

/* ---- 與呼叫端交換資料的緩衝區 ---- */
DATA int in_regions[MAXCELLS];   /* 每格的色塊編號 0..15 */
DATA int in_fixed[MAXCELLS];     /* 已放松鼠的格子 */
DATA int in_blocked[MAXCELLS];   /* 打叉（不能放）的格子 */
DATA int out_solutions[MAXSOL * MAXN]; /* 每個解：第 r 行放在第幾列 */
DATA int out_trace[MAXN * 3];    /* 第一個解的推理步驟：row, col, candidates */
DATA double out_info[4];         /* 解數, 節點數, 步驟數, 耗時(ms) */

/* ---- 搜尋狀態 ---- */
static int n, all, used, must_use_all, limit, max_nodes, stop, nsol, nodes, depth_trace, first_len;
static double start, timeout;
static unsigned char banned[MAXCELLS];
static int region[MAXCELLS], assigned[MAXN], buf[MAXCELLS], trace[MAXN * 3];

enum { STOP_NONE = 0, STOP_LIMIT = 1, STOP_NODES = 2, STOP_TIMEOUT = 3 };

/* 第 r 行第 c 列能不能放：沒被排除、列和色塊沒用過、不和上下兩行的松鼠相鄰 */
static int ok(int r, int c, int cols, int gs, int up, int down) {
  int i = r * n + c;
  if (banned[i] || (cols >> c) & 1 || (gs >> region[i]) & 1) return 0;
  if (up >= 0 && c - up <= 1 && up - c <= 1) return 0;
  if (down >= 0 && c - down <= 1 && down - c <= 1) return 0;
  return 1;
}

static void search(int depth, int cols, int gs) {
  if (stop) return;
  if (++nodes > max_nodes) { stop = STOP_NODES; return; }
  if ((nodes & 127) == 0 && now_ms() - start > timeout) { stop = STOP_TIMEOUT; return; }
  if (depth == n) {                      /* 每行都放好了：記錄一個解 */
    for (int r = 0; r < n; r++) out_solutions[nsol * n + r] = assigned[r];
    if (++nsol == 1) { for (int k = 0; k < depth_trace * 3; k++) out_trace[k] = trace[k]; first_len = depth_trace; }
    if (nsol >= limit) stop = STOP_LIMIT;
    return;
  }
  /* MRV：找出可放位置最少的行；順便統計還能用到哪些列與色塊 */
  int row = -1, best = n + 1, col_seen = 0, color_seen = 0;
  for (int r = 0; r < n; r++) {
    if (assigned[r] >= 0) continue;
    int up = r > 0 ? assigned[r - 1] : -1, down = r < n - 1 ? assigned[r + 1] : -1, count = 0;
    for (int c = 0; c < n; c++)
      if (ok(r, c, cols, gs, up, down)) { count++; col_seen |= 1 << c; color_seen |= 1 << region[r * n + c]; }
    if (!count) return;                  /* 某行完全沒位置 → 死路 */
    if (count < best) { best = count; row = r; }
  }
  /* 剪枝：還有列放不到松鼠；或色塊數 = n 時還有色塊放不到 */
  if (((cols | col_seen) & all) != all) return;
  if (must_use_all && ((gs | color_seen) & used) != used) return;

  int up = row > 0 ? assigned[row - 1] : -1, down = row < n - 1 ? assigned[row + 1] : -1, base = depth * n, k = 0;
  for (int c = 0; c < n; c++) if (ok(row, c, cols, gs, up, down)) buf[base + k++] = c;
  for (int j = 0; j < k; j++) {
    int col = buf[base + j];
    assigned[row] = col;
    trace[depth_trace * 3] = row; trace[depth_trace * 3 + 1] = col; trace[depth_trace * 3 + 2] = k; depth_trace++;
    search(depth + 1, cols | (1 << col), gs | (1 << region[row * n + col]));
    depth_trace--;
    assigned[row] = -1;
    if (stop) break;
  }
}

/* 主入口：輸入先寫進 in_* 緩衝區；回傳停止原因（0 = 完整搜尋完畢） */
EXPORT(solve) int solve(int size, int nfixed, int nblocked, int lim, int maxn, double tmo) {
  n = size; limit = lim < 1 ? 1 : lim > MAXSOL ? MAXSOL : lim; max_nodes = maxn; timeout = tmo;
  start = now_ms(); stop = STOP_NONE; nsol = nodes = depth_trace = first_len = 0;
  all = (1 << n) - 1; used = 0;
  int colors_count = 0;
  for (int i = 0; i < n * n; i++) { region[i] = in_regions[i]; banned[i] = 0; if (!((used >> region[i]) & 1)) colors_count++; used |= 1 << region[i]; }
  must_use_all = colors_count == n;
  for (int r = 0; r < n; r++) assigned[r] = -1;
  for (int k = 0; k < nblocked; k++) banned[in_blocked[k]] = 1;
  int cols = 0, gs = 0;
  for (int k = 0; k < nfixed; k++) { int i = in_fixed[k]; assigned[i / n] = i % n; cols |= 1 << (i % n); gs |= 1 << region[i]; }
  search(nfixed, cols, gs);
  out_info[0] = nsol; out_info[1] = nodes; out_info[2] = first_len; out_info[3] = now_ms() - start;
  return stop;
}
