#!/bin/bash
# PlanQ 백업 열쇠 한 쌍 만들기 (구축형 A4 · 2026-12-25) — 절차 docs/BACKUP_RESTORE.md
#   잠그는 열쇠(공개) → scripts/backup-public.asc (저장소에 있어도 된다 — 이것으로는 풀지 못한다)
#   푸는 열쇠         → **어느 서버에도 남기지 않는다.** 화면에 한 번 보여 주고, 사람이 두 곳에 보관했는지 되받아 확인한 뒤 지운다.
#
#   사용: scripts/backup-key.sh          사람이 자기 터미널(서버 창)에서. 작업방·상황판에서는 돌지 않는다(대화 기록에 열쇠가 남는다).
#         scripts/backup-key.sh drill <폴더>   복구 연습용 임시 쌍 — <폴더>/home 과 <폴더>/public.asc 에 만든다. 진짜로 쓰지 않는다.
set -euo pipefail
umask 077
PUB="$(cd "$(dirname "$0")" && pwd)/backup-public.asc"
MARK=PLANQ-BACKUP-KEY:

gen() { # gpg 폴더
  mkdir -p "$1"; chmod 700 "$1"
  gpg --homedir "$1" --batch --quiet --passphrase '' --pinentry-mode loopback --quick-generate-key "$2" future-default default never 2>/dev/null
}

if [ "${1:-}" = drill ]; then
  D=${2:?폴더}; gen "$D/home" "PlanQ restore drill (throwaway)"
  gpg --homedir "$D/home" --batch --armor --export > "$D/public.asc"; exit 0
fi

if [ -n "${CLAUDECODE:-}${CLAUDE_JOB_DIR:-}" ] || ! [ -t 0 ] || ! [ -t 1 ]; then
  echo "이 명령은 사람이 자기 터미널(서버 창)에서만 — 작업방에서 돌리면 푸는 열쇠가 대화 기록에 남는다."; exit 1
fi
if [ -s "$PUB" ]; then
  echo "이미 열쇠가 있다: $PUB"
  echo "새로 만들면 다음 백업부터 새 열쇠로 잠그고 첨부 전체를 다시 보낸다. 옛 백업은 옛 열쇠로만 풀린다."
  read -rp "정말 새로 만들까요? (새로 만들기 / 엔터=그만): " a; [ "$a" = "새로 만들기" ] || exit 0
fi

W=$(mktemp -d /dev/shm/pqk.XXXXXX)   # 메모리 위 — 디스크에 쓰지 않는다
wipe() { gpgconf --homedir "$W/a" --kill all 2>/dev/null || true; gpgconf --homedir "$W/b" --kill all 2>/dev/null || true; rm -rf "$W"; }
trap wipe EXIT
trap 'exit 130' INT TERM

gen "$W/a" "PlanQ backup $(date +%Y-%m-%d)"
gpg --homedir "$W/a" --batch --armor --export > "$W/public.asc"

clear
echo "아래 한 줄 전체가 «푸는 열쇠» 입니다. 서버에는 남지 않습니다 — 이것을 잃으면 백업을 풀 수 없습니다."
echo
echo "$MARK$(gpg --homedir "$W/a" --batch --pinentry-mode loopback --passphrase '' --export-secret-keys | base64 -w0)"
echo
echo "1) Irene 님 비밀번호 앱에 저장  2) lua 님 비밀번호 앱에도 저장(메신저·메일로 보내지 말 것)"
read -rp "두 곳에 저장했으면 엔터 (화면을 지웁니다): " _
clear; printf '\033[3J'

for i in 1 2 3; do
  echo "저장한 곳에서 다시 복사해 붙여 넣고 엔터 (화면에는 안 보입니다):"
  IFS= read -rs back; back="${back//[[:space:]]/}"
  rm -rf "$W/b"; mkdir -p "$W/b"
  if [[ "$back" == "$MARK"* ]] && printf '%s' "${back#"$MARK"}" | base64 -d 2>/dev/null | gpg --homedir "$W/b" --batch --quiet --import 2>/dev/null \
     && [ "$(echo planq-ok | gpg --homedir "$W/a" --batch --quiet --trust-model always --recipient-file "$W/public.asc" -e | gpg --homedir "$W/b" --batch --quiet -d 2>/dev/null)" = planq-ok ]; then
    unset back
    install -m 644 "$W/public.asc" "$PUB"
    echo "✅ 확인됨 — 저장해 둔 열쇠로 실제로 풀렸습니다. 잠그는 열쇠: $PUB"
    exit 0
  fi
  echo "❌ 맞지 않습니다 (한 줄 전체인지 확인 · $i/3)"
done
echo "확인하지 못해 아무것도 바꾸지 않았습니다. 처음부터 다시 해 주세요."; exit 1
