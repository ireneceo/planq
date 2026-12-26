#!/usr/bin/env bash
# soniox_all.sh <작업폴더> — Soniox 전부 한 번에(동시 · 실시간 속도라 가장 긴 소리 약 9분) → 채점. 비용 약 $0.1.
set -uo pipefail
W="$1"; cd "$(dirname "$0")"; PY=/opt/planq/q-note/venv/bin/python
r() { timeout 900 "$PY" run.py "$W" "$@" 2>&1 | tail -n 1; }
r soniox S3 ko | tee "$W/first.txt"; grep -q 조각 "$W/first.txt" || { echo "✗ 첫 소리부터 막힘 — 나머지 안 돌림"; exit 1; }
r soniox real ko & r soniox real_noise ko & r soniox S1 ko,en & r soniox S4 ko & r soniox S2 ko,en 0 & r soniox S2 ko,en 1 &
sleep 100
r soniox-noep S1 ko,en & r soniox-noep S3 ko & r soniox-noep S4 ko &
wait
for s in S1 S2 S3 S4; do "$PY" to_multilang.py "$W" $s soniox; done; for s in S1 S3 S4; do "$PY" to_multilang.py "$W" $s soniox-noep; done
mkdir -p "$W/fl"; cp "$W"/out_real*.json "$W"/real*.truth.json "$W/fl/"; "$PY" score.py "$W/fl"
(cd "$W/ml" && python3 score.py); "$PY" speakers.py "$W/ml"
