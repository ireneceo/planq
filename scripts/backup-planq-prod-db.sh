#!/bin/bash
# PlanQ 운영 DB 자동 백업 스크립트 (production)
# 실행: 매일 새벽 3:30 (POS 운영 03:00 와 30분 offset)
# 결과: /opt/planq/backups-db/daily/db_YYYY-MM-DD.sql.gz (7일 보관)
#       (sudo 불필요 — irene 권한 디렉토리. dev 는 /var/backups/planq-db/ 사용)
# 크로스: scp → dev 서버 87.106.11.184:/home/irene/backups/cross-backup/prod-planq/
#         (POS 보강 핵심 — 운영 → dev 단방향이 빠져있던 부분)

# 2026-12-25 (구축형 A4 구멍 ①) — 덤프가 실패해도 «성공» 으로 적히던 것을 막는다.
#   옛 판정은 `mysqldump | gzip` 뒤의 $? = **gzip 의 결과**만 봤다. 비밀번호가 틀려도 20바이트짜리 빈 압축이 «OK» 였다.
#   이제 ① 덤프·압축 종료 코드 둘 다 0 ② gzip -t ③ 덤프 끝맺음 줄(-- Dump completed on) 이 모두 맞을 때만 바꿔 넣는다.
#   '.part' 에 쓰고 mv — 실패해도 앞서 받은 좋은 사본은 그대로다. 실패면 종료 코드 1(옛 사본 정리도 하지 않는다).
#   종료 코드: 0 = 덤프·보내기 다 됨 · 1 = 덤프 실패 · 3 = 덤프는 됐는데 개발 서버로 못 보냄
#
# 시험용 값(PLANQ_BK_*)은 복구 연습·검사에서만 준다 — crontab 은 아무것도 주지 않는다.

ENV_FILE="${PLANQ_BK_ENV:-/opt/planq/backend/.env}"
PASS_FILE="${PLANQ_BK_PASS_FILE:-/opt/planq/.db-password}"
BACKUP_DIR="${PLANQ_BK_DIR:-/opt/planq/backups-db}"
LOG_FILE="${PLANQ_BK_LOG:-/opt/planq/logs/backup-planq-prod.log}"
CROSS_BACKUP_DIR="${PLANQ_BK_CROSS:-irene@87.106.11.184:/home/irene/backups/cross-backup/prod-planq}"

# .env 파일에서 DB 정보 로드 (운영은 password 별도 파일)
if [ -f "$ENV_FILE" ] && [ -f "$PASS_FILE" ]; then
    source <(grep -E "^DB_(NAME|USER|HOST)" "$ENV_FILE" | sed 's/^/export /')
    DB_PASS=$(cat "$PASS_FILE")
else
    echo "Error: $ENV_FILE or $PASS_FILE not found"
    exit 1
fi

# 설정
DATE=$(date +%Y-%m-%d)

# 백업 디렉토리 생성
mkdir -p $BACKUP_DIR/daily
mkdir -p $BACKUP_DIR/weekly
mkdir -p "$(dirname "$LOG_FILE")"

echo "==================================================" >> $LOG_FILE
echo "$(date '+%Y-%m-%d %H:%M:%S') - Starting PlanQ prod DB backup..." >> $LOG_FILE

# 데이터베이스 백업 (압축)
BACKUP_FILE="$BACKUP_DIR/daily/db_${DATE}.sql.gz"

mysqldump -u $DB_USER -p$DB_PASS \
  --single-transaction \
  --quick \
  --lock-tables=false \
  --routines \
  --triggers \
  --no-tablespaces \
  $DB_NAME | gzip > "$BACKUP_FILE.part"
RCS=("${PIPESTATUS[@]}")   # 바로 다음 줄에서 받아야 한다 — 사이에 명령이 끼면 사라진다

# 백업 성공 여부 확인 — 셋 다 맞아야 한다
WHY=""
[ "${RCS[0]}" -eq 0 ] && [ "${RCS[1]}" -eq 0 ] || WHY="mysqldump=${RCS[0]} gzip=${RCS[1]}"
[ -n "$WHY" ] || gzip -t "$BACKUP_FILE.part" 2>/dev/null || WHY="압축이 깨짐"
[ -n "$WHY" ] || gunzip -c "$BACKUP_FILE.part" | tail -c 200 | grep -q '^-- Dump completed on ' || WHY="덤프 끝맺음 줄 없음(도중에 끊김)"
if [ -z "$WHY" ] && mv -f "$BACKUP_FILE.part" "$BACKUP_FILE"; then
    BACKUP_SIZE=$(du -h $BACKUP_FILE | cut -f1)
    echo "$(date '+%Y-%m-%d %H:%M:%S') - OK Backup successful: $BACKUP_FILE ($BACKUP_SIZE)" >> $LOG_FILE
else
    echo "$(date '+%Y-%m-%d %H:%M:%S') - FAIL Backup failed! (${WHY:-mv 실패}) — 앞선 사본은 그대로" >> $LOG_FILE
    rm -f "$BACKUP_FILE.part"
    echo "FAIL PlanQ prod DB backup: ${WHY:-mv 실패}" >&2
    exit 1
fi

# 7일 이상 된 일간 백업 삭제 (운영 = 짧게 보관, dev 가 복사본 보유)
find $BACKUP_DIR/daily/ -name "db_*.sql.gz" -mtime +7 -delete
# dev 가 push 한 dev-planq cleanup (14일)
find /home/irene/backups/cross-backup/dev-planq/ -name "dev_db_*.sql.gz" -mtime +14 -delete 2>/dev/null
echo "$(date '+%Y-%m-%d %H:%M:%S') - Cleaned up backups older than retention" >> $LOG_FILE

# 일요일이면 주간 백업 복사 (4주 보관)
if [ $(date +%u) -eq 7 ]; then
    WEEK=$(date +%Y-W%V)
    cp $BACKUP_FILE "$BACKUP_DIR/weekly/db_${WEEK}.sql.gz"
    echo "$(date '+%Y-%m-%d %H:%M:%S') - Weekly backup created: db_${WEEK}.sql.gz" >> $LOG_FILE
    find $BACKUP_DIR/weekly/ -name "db_*.sql.gz" -mtime +28 -delete
fi

# 백업 디렉토리 총 용량
TOTAL_SIZE=$(du -sh $BACKUP_DIR | cut -f1)
echo "$(date '+%Y-%m-%d %H:%M:%S') - Total backup size: $TOTAL_SIZE" >> $LOG_FILE

# 디스크 사용량 체크 (80% 이상이면 경고)
DISK_USAGE=$(df -h /var | tail -1 | awk '{print $5}' | sed 's/%//')
if [ $DISK_USAGE -gt 80 ]; then
    echo "$(date '+%Y-%m-%d %H:%M:%S') - WARN Disk usage is ${DISK_USAGE}%!" >> $LOG_FILE
fi

# 크로스 백업: 운영 DB 백업을 dev 서버로 전송 (POS 보강 핵심)
# 2026-11-08 — 오류 내용을 버리지 않는다(옛 `2>/dev/null` 은 «failed» 한 줄만 남겨 왜 실패했는지 알 길이 없었다).
# 받는 쪽에서도 '.part' 로 받아 다 온 뒤에 이름을 바꾼다 — 도중에 끊긴 반쪽 파일이 «오늘 사본» 으로 보이지 않게.
CROSS_HOST="${CROSS_BACKUP_DIR%%:*}"; CROSS_PATH="${CROSS_BACKUP_DIR#*:}"; FNAME=$(basename "$BACKUP_FILE")
SCP_ERR=$( { scp -o ConnectTimeout=10 -o BatchMode=yes -q "$BACKUP_FILE" "$CROSS_BACKUP_DIR/$FNAME.part" \
  && ssh -o ConnectTimeout=10 -o BatchMode=yes "$CROSS_HOST" "mv -f '$CROSS_PATH/$FNAME.part' '$CROSS_PATH/$FNAME'"; } 2>&1 )
SCP_RC=$?
if [ $SCP_RC -eq 0 ]; then
    echo "$(date '+%Y-%m-%d %H:%M:%S') - OK Cross-backup sent to dev server" >> $LOG_FILE
else
    echo "$(date '+%Y-%m-%d %H:%M:%S') - WARN Cross-backup to dev server failed (exit $SCP_RC): $(echo "$SCP_ERR" | tr '\n' ' ' | cut -c1-300)" >> $LOG_FILE
fi

echo "$(date '+%Y-%m-%d %H:%M:%S') - PlanQ prod DB backup completed!" >> $LOG_FILE
[ $SCP_RC -eq 0 ] || exit 3
exit 0
