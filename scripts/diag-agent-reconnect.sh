#!/usr/bin/env bash
# AI 앱(Claude·ChatGPT) «다시 연결» 반복 원인 진단 — 운영 **읽기 전용**.
#   DB 는 SELECT 만, 로그는 grep 만. 토큰·해시·비밀 칸은 내보내지 않는다.
#   쓰임: bash scripts/diag-agent-reconnect.sh [user_id=1] [days=14]
set -euo pipefail
U="${1:-1}"; D="${2:-14}"
ssh irene@87.106.78.146 "U=$U D=$D bash -s" <<'REMOTE'
set -u
PW=$(grep '^DB_PASSWORD=' /opt/planq/backend/.env | cut -d= -f2-)
q() { mysql -h localhost -u planq_admin -p"$PW" planq_prod_db --batch -e "$1" 2>/dev/null; }
echo "== 1. 이 사람의 AI 앱 연결 (최근 ${D}일 + 살아 있는 것) =="
q "SELECT g.id, g.provider, LEFT(g.client_id,8) client, LEFT(c.client_name,30) app, LEFT(CAST(c.redirect_uris AS CHAR),70) redirect,
          g.business_id ws, g.created_at, g.activated_at, g.last_used_at, g.revoked_at, g.revoked_reason,
          JSON_LENGTH(g.scopes) n_scopes, g.refresh_expires_at
   FROM agent_grants g LEFT JOIN agent_clients c ON c.client_id=g.client_id
   WHERE g.user_id=$U AND g.provider<>'service' AND (g.revoked_at IS NULL OR g.created_at >= NOW()-INTERVAL $D DAY OR g.revoked_at >= NOW()-INTERVAL $D DAY)
   ORDER BY g.id;"
echo "== 2. 연결이 닫힌 까닭 (감사 · 최근 ${D}일) =="
q "SELECT a.created_at, a.target_id grant_id, JSON_UNQUOTE(JSON_EXTRACT(a.new_value,'$.reason')) reason,
          JSON_EXTRACT(a.new_value,'$.replaced_by') replaced_by, JSON_UNQUOTE(JSON_EXTRACT(a.new_value,'$.provider')) provider
   FROM audit_logs a WHERE a.action='agent_grant.revoke' AND a.user_id=$U
     AND JSON_UNQUOTE(JSON_EXTRACT(a.new_value,'$.role'))='default' AND a.created_at >= NOW()-INTERVAL $D DAY ORDER BY a.id;"
echo "== 3. 전체 사용자 닫힌 까닭 합계 (최근 ${D}일) =="
q "SELECT provider, revoked_reason, COUNT(*) n FROM agent_grants WHERE provider<>'service' AND revoked_at >= NOW()-INTERVAL $D DAY GROUP BY 1,2 ORDER BY n DESC;"
echo "== 4. MCP 요청 로그 — 401·429·토큰 응답 (남아 있는 로그 전부) =="
L=$(ls ~/.pm2/logs/planq-prod-mcp-out*.log 2>/dev/null | tr '\n' ' ')
if [ -n "$L" ]; then
  echo "-- 로그 파일 수: $(echo $L | wc -w)"
  echo "-- /agent/mcp 상태별:"; grep -h '\[agent-req\] POST /agent/mcp' $L | grep -oE -- '-> [0-9]+( \([a-z_]+\))?|ua="[^"]{0,20}' | paste - -  | sort | uniq -c | sort -rn
  echo "-- /agent/token 상태별:"; grep -h '\[agent-req\] POST /agent/token' $L | grep -oE -- '-> [0-9]+' | sort | uniq -c
  echo "-- /agent/register·authorize:"; grep -hE '\[agent-req\] (POST|GET) /agent/(register|authorize)' $L | grep -oE -- '/agent/[a-z]+ -> [0-9]+' | sort | uniq -c
  echo "-- 유예 재응답(replay):"; cat ~/.pm2/logs/planq-prod-mcp-out*.log | grep -c 'refresh replay within grace' || true
  echo "-- 401 마지막 15줄:"; grep -h '\[agent-req\].* -> 401' $L | tail -15
  echo "-- 400(토큰) 마지막 10줄:"; grep -h '\[agent-req\] POST /agent/token -> 4' $L | tail -10
else
  echo "MCP 로그 파일을 못 찾음: ~/.pm2/logs/planq-prod-mcp-out*.log"
fi
echo "-- MCP 오류 로그 마지막 10줄:"; tail -10 ~/.pm2/logs/planq-prod-mcp-error*.log 2>/dev/null | cut -c1-200
REMOTE
