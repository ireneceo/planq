#!/bin/bash
# 운영 planq.kr — ① 없는 글 주소에 404 ② www 를 한 번에 https://planq.kr 로 (2027-01-02 · SEO 2단계 2-6·2-8)
#   sudo bash /opt/planq/scripts/apply-nginx-missing-page.sh            # 운영(기본 /etc/nginx/sites-enabled/planq.kr)
#
# 왜: /insights/<글>/ · /guide/a/<글>/ · /compare/<글>/ (+ /en/) 아래는 아무 주소나 200 + 홈 본문이었다(구글이 «가짜 200» 으로 본다).
#   www 는 https://www → http://planq.kr → https://planq.kr 로 두 번 옮겨 다녔다.
# 하는 일(PlanQ 설정 파일과 새 map 파일만 — 같은 서버의 PurpleHere 설정은 읽지도 고치지도 않는다):
#   ① 443 블록의 `location / {` 본문(보안 헤더·미리보기 봇·no-cache)을 그대로 베껴 글 주소 전용 블록을 만든다. 파일이 있으면 200,
#      없으면 404 상태로 index.html 을 준다 — 앱이 떠서 «없는 페이지» 나 로그인해야 보이는 도움말을 그린다.
#   ★ 안드로이드 앱(웹뷰)에는 종전대로 200 — Capacitor 는 첫 문서가 404 면 본문을 버리고 오프라인 화면으로 갈아끼운다
#     (BridgeWebViewClient.onReceivedHttpError + errorPath). 아이폰·데스크탑 앱은 404 본문을 그대로 그린다.
#   ② www 블록의 이동 주소만 https://planq.kr 로 바꾼다.
# 먼저 확인: 글을 내면 검색용 페이지를 바로 만드는 코드가 이 서버에 배포돼 있어야 한다(아니면 새 글이 자정까지 404) — 없으면 멈춘다.
# 끝나고 스스로 잰다: 있는 글 200 · 없는 글 404 · 앱 화면 200 · www 한 번. 하나라도 틀리면 원래대로 되돌린다.
# 되돌리기: 마지막에 찍히는 한 줄. (T_* 는 시험용 — sudo 는 환경변수를 지우므로 운영에서는 안 걸린다)
set -e
CONF=${1:-/etc/nginx/sites-enabled/planq.kr}
ETC=${T_ETC:-/etc/nginx}
BACKEND=${T_BACKEND:-/opt/planq/backend}
MAP=$ETC/conf.d/planq-missing-page.conf
ngx() { if [ -n "$T_NGINX" ]; then $T_NGINX "$@"; else nginx "$@"; fi; }
reload() { if [ -n "$T_NGINX" ]; then $T_NGINX -s reload; else systemctl reload nginx; fi; sleep 2; }

[ "$(id -u)" = "0" ] || [ -n "$T_NGINX" ] || { echo "sudo 로 실행하세요: sudo bash $0 $*"; exit 1; }
[ -e "$CONF" ] || { echo "설정 파일 없음: $CONF"; exit 1; }
REAL=$(readlink -f "$CONF")
if grep -q 'planq-missing-page' "$REAL"; then echo "이미 들어가 있습니다. 할 일 없음."; exit 0; fi
if ! grep -q 'seoSoon' "$BACKEND/routes/admin_wiki.js" 2>/dev/null || ! grep -q 'generateSeoArtifacts' "$BACKEND/scripts/publish-release-note.js" 2>/dev/null; then
  echo "아직 켜면 안 됩니다 — «글을 내면 검색용 페이지를 바로 만드는» 코드가 이 서버에 없습니다. 배포한 뒤 다시 실행하세요. 아무것도 바꾸지 않았습니다."; exit 2
fi
ngx -t 2>/dev/null || { echo "고치기 전부터 nginx 설정 검사가 실패합니다 — 중단. 아무것도 바꾸지 않았습니다."; ngx -t || true; exit 1; }

# 백업은 sites-enabled 밖에 (안에 두면 nginx 가 그것까지 읽어 listen 이 겹친다)
mkdir -p "$ETC/backups"
BAK="$ETC/backups/$(basename "$CONF").missing-page.$(date +%Y%m%d%H%M%S)"
cp -p "$REAL" "$BAK"
restore() { cat "$BAK" > "$REAL"; rm -f "$MAP"; }
# 중간에 예상 못 한 곳에서 멈추면(끊김 포함) 원래대로 돌려놓고 나간다
LIVE=0; DONE=0
trap '[ "$DONE" = 1 ] || { restore; [ "$LIVE" = 0 ] || { ngx -t 2>/dev/null && reload; }; echo "중간에 멈춰 원래대로 되돌렸습니다."; }' EXIT
bye() { restore; [ "$LIVE" = 0 ] || { ngx -t 2>/dev/null && reload; }; DONE=1; echo "$1"; exit 1; }

cat > "$MAP" <<'NGX'
# PlanQ — 없는 글 주소(404)에서 안드로이드 앱 웹뷰만 200 으로. scripts/apply-nginx-missing-page.sh 가 관리한다.
#   맞으면 index.html(200), 아니면 있을 수 없는 파일 이름이라 다음 칸(=404)으로 넘어간다.
map $http_user_agent $planq_app_index {
    default "/.planq-missing-page";
    "~*; wv\)" "/index.html";
}
NGX
chmod 644 "$MAP"

OUT=$(python3 - "$REAL" <<'PY'
import re, sys
p = sys.argv[1]; s = open(p).read()
def end(s, i):                       # i = '{' 다음 자리 → 짝이 되는 '}' 다음 자리
    d = 1
    while d:
        if i >= len(s): sys.exit('중괄호 짝이 안 맞음')
        c = s[i]
        if c == '#':                 # 주석 속 괄호는 세지 않는다
            i = s.find('\n', i); i = len(s) if i < 0 else i; continue
        d += {'{': 1, '}': -1}.get(c, 0); i += 1
    return i
def servers(s): return [(m.start(), end(s, m.end())) for m in re.finditer(r'^[ \t]*server\s*\{', s, re.M)]
names = lambda b: ' '.join(re.findall(r'^\s*server_name\s+([^;]+);', b, re.M)).split()

# ① 글 주소
main = [(a, z) for a, z in servers(s) if re.search(r'^\s*listen\s[^;]*443', s[a:z], re.M) and re.search(r'^\s*location\s+/api/', s[a:z], re.M)]
if len(main) != 1: sys.exit('PlanQ 443 블록을 하나로 못 가림(%d개)' % len(main))
a, z = main[0]
loc = re.search(r'^([ \t]*)location / \{', s[a:z], re.M)
if not loc: sys.exit('location / 를 못 찾음')
ind, i0 = loc.group(1), a + loc.end(); i1 = end(s, i0) - 1
body = s[i0:i1].rstrip().lstrip('\n')
tries = re.findall(r'^[ \t]*try_files[^;]*;', body, re.M)
if len(tries) != 1 or '/index.html' not in tries[0]: sys.exit('location / 의 try_files 가 예상과 다름')
t = ind + '    '
art = body.replace(tries[0], t + 'error_page 404 @planq_missing;\n' + t + 'try_files ${uri}index.html $planq_app_index =404;')
# 404 쪽에는 미리보기 봇이 오지 않는다(위 블록이 먼저 백엔드로 넘긴다) — if 블록은 뺀다
miss = re.sub(r'^[ \t]*if\s*\([^\n]*\{[^{}]*\}[ \t]*\n?', '', body, flags=re.M).replace(tries[0], t + 'try_files /index.html =404;')
blk = (ind + '# planq-missing-page 시작 — 글 주소: 파일이 없으면 404 상태 + 앱 화면 (scripts/apply-nginx-missing-page.sh)\n'
     + ind + 'location ~ ^/(?:en/)?(?:insights|guide/a|compare)/[^/]+/$ {\n' + art + '\n' + ind + '}\n'
     + ind + 'location @planq_missing {\n' + miss + '\n' + ind + '}\n'
     + ind + '# planq-missing-page 끝\n\n')
at = a + loc.start()
s = s[:at] + blk + s[at:]

# ② www — 이름이 www 뿐인 블록은 통째로, 섞인 블록은 `if ($host = www.planq.kr) { … }` 안만
n = 0
def fix(b):
    global n
    b, k = re.subn(r'(return\s+30[128]\s+)(?:http://planq\.kr|\$scheme://planq\.kr|https?://\$(?:host|server_name))(?=[$/;\s])', r'\1https://planq.kr', b); n += k
    return b
for a, z in reversed(servers(s)):
    b = s[a:z]; nm = names(b)
    if 'www.planq.kr' not in nm: continue
    if set(nm) == {'www.planq.kr'}: b = fix(b)
    else: b = re.sub(r'if\s*\(\s*\$host\s*=\s*"?www\.planq\.kr"?\s*\)\s*\{[^{}]*\}', lambda m: fix(m.group(0)), b)
    s = s[:a] + b + s[z:]
open(p, 'w').write(s)
print('www 이동 주소 %d곳 고침' % n if n else '⚠ www 이동 줄을 이 파일에서 못 찾음 — www 는 그대로')
PY
) || bye "설정 모양이 예상과 달라 중단 — 원래대로. 아무것도 바뀌지 않았습니다."
echo "$OUT"
echo "── 바뀐 곳 ──"; diff "$BAK" "$REAL" || true; echo "─────────"

ngx -t || bye "문법 오류 → 원래대로 되돌림. 아무것도 바뀌지 않았습니다."
LIVE=1; reload

# 이 서버에 직접 묻는다(바깥 DNS 를 거치지 않는다)
TO=${T_PORT:-443}; FAIL=0
ask() { curl -sk -o /dev/null --max-time 10 --connect-to "::127.0.0.1:$TO" -A "${2:-Mozilla/5.0}" -w '%{http_code} %{redirect_url}' "https://$1" | sed "s#planq.kr:$TO/#planq.kr/#"; }
want() { local g; g=$(ask "$2" "$4"); if [ "${g% }" = "$3" ]; then echo "✓ $1 — ${g% }"; else echo "✗ $1 — ${g% } (바라는 값 $3)"; FAIL=1; fi; }
ROOT=$(python3 -c 'import re,sys; s=open(sys.argv[1]).read(); print(re.findall(r"^\s*root\s+([^;]+);", s, re.M)[0])' "$REAL")
ONE=$(ls -d "$ROOT"/insights/*/ | head -1); ONE=$(basename "$ONE")
WV='Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/UQ1A; wv) AppleWebKit/537.36 Version/4.0 Chrome/130.0 Mobile Safari/537.36'
want "홈" planq.kr/ 200
want "앱 화면" planq.kr/tasks 200
want "있는 글" "planq.kr/insights/$ONE/" 200
want "끝 / 없는 주소 → /" planq.kr/compare "301 https://planq.kr/compare/"
for p in insights guide/a compare en/insights en/guide/a en/compare; do want "없는 글 /$p/" "planq.kr/$p/zz-no-such-page/" 404; done
want "없는 글 · 안드로이드 앱" planq.kr/insights/zz-no-such-page/ 200 "$WV"
case "$OUT" in *못\ 찾음*) ;; *) want "www 한 번에" "www.planq.kr/a?b=1" "301 https://planq.kr/a?b=1" ;; esac
[ "$FAIL" = 0 ] || bye "검사에서 틀린 것이 있어 원래대로 되돌렸습니다."
DONE=1
echo "완료."
echo "되돌리기: sudo sh -c 'cat $BAK > $REAL && rm -f $MAP && nginx -t && systemctl reload nginx'"
