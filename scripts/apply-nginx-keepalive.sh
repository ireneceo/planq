#!/bin/bash
# PlanQ 서버 블록에만 `keepalive_requests 100000;` 을 넣는다 (2026-12-29).
#   sudo bash /opt/planq/scripts/apply-nginx-keepalive.sh                                      # 개발(dev.planq.kr)
#   sudo bash <이 파일> /etc/nginx/sites-enabled/planq.kr                                       # 운영
#
# 왜: nginx 기본값은 HTTP/2 연결 하나를 **1000번째 요청에서 닫는다**(GOAWAY). 그 순간 새로 나가던 요청을 크롬이 버려
#   화면에는 «Failed to fetch»·«불러오지 못했습니다» 로 보였다(메일 초안 링크 14번 중 1번). 메일 한 번 열기가 약 112건이라
#   9번쯤 열 때마다 온다. 대조군: 기본값 12,119번 중 2번 실패 · 100000 이면 12,217번 중 0번.
# 다른 제품(PurpleHere)은 같은 nginx 를 쓰지만 server 블록 값이라 바뀌지 않는다(임시 nginx 로 확인).
# 되돌리기: 출력의 백업 파일을 제자리에 복사 → nginx -t → systemctl reload nginx.
set -e
CONF=${1:-/etc/nginx/sites-enabled/dev.planq.kr}
[ "$(id -u)" = "0" ] || [ -n "$KA_DRY" ] || { echo "sudo 로 실행하세요: sudo bash $0 $*"; exit 1; }
[ -e "$CONF" ] || { echo "설정 파일 없음: $CONF"; exit 1; }
REAL=$(readlink -f "$CONF")
if grep -qE '^[[:space:]]*keepalive_requests' "$REAL"; then echo "이미 들어가 있습니다. 할 일 없음."; exit 0; fi
BAK=$(mktemp "/tmp/$(basename "$CONF").bak.XXXXXX"); cp "$REAL" "$BAK"

python3 - "$REAL" <<'PY'
import re, sys
p = sys.argv[1]; s = open(p).read()
# server 블록을 중괄호로 나눠 «443 을 듣고 /api/ 를 넘기는» 블록 하나만 고른다
hits = []
for m in re.finditer(r'^server\s*\{', s, re.M):
    i = m.end(); d = 1
    while d and i < len(s): d += {'{': 1, '}': -1}.get(s[i], 0); i += 1
    b = s[m.start():i]
    if re.search(r'^\s*listen\s[^;]*443', b, re.M) and re.search(r'location\s+/api/', b): hits.append(m.end())
if len(hits) != 1: sys.exit('PlanQ 443 블록을 하나로 못 가림(%d개) — 아무것도 바꾸지 않았습니다.' % len(hits))
line = '\n    # 연결 하나를 1000번째 요청에서 닫던 것 — 겹친 요청이 «Failed to fetch» (scripts/apply-nginx-keepalive.sh)\n    keepalive_requests 100000;'
open(p, 'w').write(s[:hits[0]] + line + s[hits[0]:])
PY
[ -n "$KA_DRY" ] && { diff "$BAK" "$REAL" || true; exit 0; }
if nginx -t; then
  systemctl reload nginx
  echo "완료 — nginx 다시 읽음. (백업: $BAK)"
else
  cp "$BAK" "$REAL"; echo "문법 오류 → 원래대로 되돌림. 아무것도 바뀌지 않았습니다."; exit 1
fi
