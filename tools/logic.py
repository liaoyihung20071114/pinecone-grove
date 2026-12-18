"""關卡難度分級（與網頁 src/logic.js 的 grade/deductions 規則相同）。
只用「看得出來」的推理技巧解題，看最難用到哪一種：
  single（只剩一格）→ basic；locked（鎖定）、pair（成對）、common-exclusion（共同排除）→ cross；
  推不下去需要試探 → advanced。
"""


def _row(i, n):
    return i // n


def _col(i, n):
    return i % n


def touches(a, b, n, regions):
    return (_row(a, n) == _row(b, n) or _col(a, n) == _col(b, n) or regions[a] == regions[b]
            or (abs(_row(a, n) - _row(b, n)) <= 1 and abs(_col(a, n) - _col(b, n)) <= 1))


def excluded(n, regions, cats):
    out = set()
    for j in cats:
        for i in range(n * n):
            if i != j and touches(i, j, n, regions):
                out.add(i)
    return out - set(cats)


def _unique(items):
    return list(dict.fromkeys(items))


def _board(n, regions, cats, marks):
    banned, notes = excluded(n, regions, cats), set(marks)
    free = [i for i in range(n * n) if i not in cats and i not in banned and i not in notes]
    groups = []
    for kind in ("row", "column", "region"):
        for k in range(n):
            if kind == "row":
                match = lambda i, k=k: _row(i, n) == k
            elif kind == "column":
                match = lambda i, k=k: _col(i, n) == k
            else:
                match = lambda i, k=k: regions[i] == k
            if any(match(i) for i in cats):
                continue
            groups.append({"type": kind, "key": k, "all": [i for i in range(n * n) if match(i)],
                           "cells": [i for i in free if match(i)]})
    return free, groups


def deductions(n, regions, cats, marks):
    free, groups = _board(n, regions, cats, marks)
    moves = []

    def add(kind, rank, targets=(), cat=None):
        if targets or cat is not None:
            moves.append({"kind": kind, "rank": rank, "targets": _unique(targets), "cat": cat})

    for g in groups:
        if len(g["cells"]) == 1:
            add("single", 1, cat=g["cells"][0])
    for g in groups:
        if len(g["cells"]) < 2:
            continue
        for dim in (("row", "column") if g["type"] == "region" else ("region",)):
            key = lambda i: _row(i, n) if dim == "row" else _col(i, n) if dim == "column" else regions[i]
            keys = _unique(key(i) for i in g["cells"])
            if len(keys) != 1:
                continue
            other = next((x for x in groups if x["type"] == dim and x["key"] == keys[0]), None)
            if other:
                add("locked", 2, [i for i in other["cells"] if i not in g["cells"]])
    regions_left = [g for g in groups if g["type"] == "region"]
    for dim in ("row", "column"):
        key = (lambda i: _row(i, n)) if dim == "row" else (lambda i: _col(i, n))
        for a in range(len(regions_left)):
            for c in range(a + 1, len(regions_left)):
                x, y = regions_left[a], regions_left[c]
                keys = _unique(key(i) for i in x["cells"] + y["cells"])
                if len(keys) != 2 or not x["cells"] or not y["cells"]:
                    continue
                add("pair", 3, [i for i in free if key(i) in keys and regions[i] != x["key"] and regions[i] != y["key"]])
    for g in groups:
        if len(g["cells"]) > 1:
            add("common-exclusion", 3, [i for i in free if i not in g["cells"]
                                        and all(touches(i, j, n, regions) for j in g["cells"])])
    return moves


def grade(n, regions):
    cats, marks, rank, steps = [], [], 1, 0
    while len(cats) < n and steps < n * n * 2:
        steps += 1
        moves = sorted(deductions(n, regions, cats, marks), key=lambda m: m["rank"])
        if not moves:
            return "advanced"
        m = moves[0]
        rank = max(rank, m["rank"])
        if m["cat"] is not None:
            cats.append(m["cat"])
        else:
            marks.extend(i for i in m["targets"] if i not in marks)
    if len(cats) != n:
        return "advanced"
    return "basic" if rank == 1 else "cross"
