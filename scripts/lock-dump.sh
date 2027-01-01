#!/bin/bash
# DB 덤프를 «잠가서» 쓴다 — 매일 백업·배포 직전 백업·개발→운영 사본이 같이 쓰는 한 벌 (2027-01-01 · docs/BACKUP_RESTORE.md)
#   mysqldump … | lock-dump.sh <잠그는 열쇠(공개)> <나갈 파일.sql.gz.gpg>
# 평문은 디스크에 한 번도 닿지 않는다(관으로 바로 압축 → 잠금). 풀 수 없는 서버에서는 잠근 뒤 속을 못 보므로
#   덤프 끝맺음 줄(-- Dump completed on …)을 **지나가는 동안** 확인하고, 옆에 <파일>.json(끝난 시각·크기·지문·열쇠 번호)을 남긴다.
# 끝맺음 줄이 없거나 도중에 실패하면 아무 파일도 안 바꾸고 종료 1 — mysqldump 자체의 종료 코드는 부르는 쪽이 본다.
# 푸는 법: gpg --homedir <열쇠 폴더> -d <파일> | gunzip
set -euo pipefail
umask 077
PUB=${1:?잠그는 열쇠}; OUT=${2:?나갈 파일}
T=$(mktemp -d); trap 'rm -rf "$T" "$OUT.part" "$OUT.json.part"' EXIT
K=$(gpg --homedir "$T" --batch --with-colons --show-keys "$PUB" 2>/dev/null)
! grep -q '^sec' <<< "$K" || { echo "lock-dump: 잠그는 열쇠 자리에 푸는 열쇠가 있다" >&2; exit 1; }
FPR=$(awk -F: '/^fpr/{print $10; exit}' <<< "$K"); [ -n "$FPR" ] || { echo "lock-dump: 잠그는 열쇠를 읽지 못함 ($PUB)" >&2; exit 1; }
mkfifo "$T/f"; tail -c 200 < "$T/f" > "$T/tail" & TP=$!
tee "$T/f" | gzip | gpg --homedir "$T" --batch --yes --no-tty --quiet --trust-model always --compress-algo none --recipient-file "$PUB" -o "$OUT.part" -e
wait $TP
AT=$(sed -nE 's/^-- Dump completed on ([0-9]{4}-[0-9]{2}-[0-9]{2}) +([0-9:]+).*/\1 \2/p' "$T/tail" | tail -1)
[ -n "$AT" ] || { echo "lock-dump: 덤프 끝맺음 줄 없음(도중에 끊김)" >&2; exit 1; }
printf '{"completed":"%s","size":%s,"sha256":"%s","key":"%s"}\n' "$AT" "$(stat -c %s "$OUT.part")" "$(sha256sum "$OUT.part" | cut -d' ' -f1)" "${FPR: -16}" > "$OUT.json.part"
mv -f "$OUT.part" "$OUT"; mv -f "$OUT.json.part" "$OUT.json"
