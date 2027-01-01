#!/bin/bash
# PlanQ 개발 DB 자동 백업 스크립트 (dev)
# 실행: 매일 새벽 4:30 (POS dev 04:00 와 30분 offset)
# 결과: /var/backups/planq-db/daily/dev_db_YYYY-MM-DD.sql.gz (14일 보관)
# 크로스: scp → 운영서버 87.106.78.146:/home/irene/backups/cross-backup/dev-planq/

# .env 파일에서 DB 정보 로드
if [ -f "/opt/planq/dev-backend/.env" ]; then
    source <(grep -E "^DB_" /opt/planq/dev-backend/.env | sed 's/^/export /')
    DB_USER=$DB_USER
    DB_PASS=$DB_PASSWORD
    DB_NAME=$DB_NAME
else
    echo "Error: /opt/planq/dev-backend/.env not found"
    exit 1
fi

# 설정
BACKUP_DIR="/var/backups/planq-db"
DATE=$(date +%Y-%m-%d)
LOG_FILE="/opt/planq/logs/backup-planq-dev.log"

# 백업 디렉토리 생성
umask 077   # 개발 DB 에도 실제 메일·대화가 있다 — 다른 계정은 못 읽게
mkdir -p $BACKUP_DIR/daily
chmod 700 $BACKUP_DIR $BACKUP_DIR/daily
mkdir -p /opt/planq/logs

echo "==================================================" >> $LOG_FILE
echo "$(date '+%Y-%m-%d %H:%M:%S') - Starting PlanQ dev DB backup..." >> $LOG_FILE

# 데이터베이스 백업 (압축)
BACKUP_FILE="$BACKUP_DIR/daily/dev_db_${DATE}.sql.gz"

# 오늘 사본은 바로 덮어쓰지 않는다 (2026-11-18 — 상황판 «지금 백업» 으로 하루 두 번 돌 수 있음).
# '.part' 에 쓰고 덤프 성공 + 크기 0 아님 + gzip -t 통과일 때만 mv 로 바꿔 넣는다 — 도중 실패해도 오늘의 좋은 사본은 그대로.
mysqldump -u $DB_USER -p$DB_PASS \
  --single-transaction \
  --quick \
  --lock-tables=false \
  --routines \
  --triggers \
  --no-tablespaces \
  $DB_NAME | gzip > "$BACKUP_FILE.part"
RCS=("${PIPESTATUS[@]}")
DUMP_RC=${RCS[0]}
GZIP_RC=${RCS[1]}

# 백업 성공 여부 확인
if [ "$DUMP_RC" -eq 0 ] && [ "$GZIP_RC" -eq 0 ] && [ -s "$BACKUP_FILE.part" ] && gzip -t "$BACKUP_FILE.part" 2>/dev/null; then
    mv -f "$BACKUP_FILE.part" "$BACKUP_FILE"
    BACKUP_SIZE=$(du -h $BACKUP_FILE | cut -f1)
    echo "$(date '+%Y-%m-%d %H:%M:%S') - OK Backup successful: $BACKUP_FILE ($BACKUP_SIZE)" >> $LOG_FILE
else
    rm -f "$BACKUP_FILE.part"
    echo "$(date '+%Y-%m-%d %H:%M:%S') - FAIL Backup failed! (mysqldump=$DUMP_RC gzip=$GZIP_RC) — 기존 사본은 그대로" >> $LOG_FILE
    exit 1
fi

# 14일 이상 된 백업 삭제
find $BACKUP_DIR/daily/ -name "dev_db_*.sql.gz" -mtime +14 -delete
# 운영이 push 한 prod-planq cleanup (14일)
find /home/irene/backups/cross-backup/prod-planq/ -name "db_*.sql.gz*" -mtime +14 -delete 2>/dev/null
echo "$(date '+%Y-%m-%d %H:%M:%S') - Cleaned up backups older than 14 days" >> $LOG_FILE

# 백업 디렉토리 총 용량
TOTAL_SIZE=$(du -sh $BACKUP_DIR | cut -f1)
echo "$(date '+%Y-%m-%d %H:%M:%S') - Total backup size: $TOTAL_SIZE" >> $LOG_FILE

# 크로스 백업: dev DB 백업을 운영서버로 전송
CROSS_BACKUP_DIR="irene@87.106.78.146:/home/irene/backups/cross-backup/dev-planq"
# 서버를 떠나는 사본은 잠근다(2027-01-01) — 이 서버 안의 것은 되돌리기(/복원)가 바로 쓰므로 그대로 두고 권한만 닫는다.
LOCKDIR=$(mktemp -d); trap 'rm -rf "$LOCKDIR"' EXIT
LOCKED="$LOCKDIR/$(basename "$BACKUP_FILE").gpg"
if (set -o pipefail; gunzip -c "$BACKUP_FILE" | bash /opt/planq/scripts/lock-dump.sh /opt/planq/scripts/backup-public.asc "$LOCKED") 2>> $LOG_FILE \
   && scp -o ConnectTimeout=10 -o BatchMode=yes -pq "$LOCKED" "$LOCKED.json" $CROSS_BACKUP_DIR/ 2>> $LOG_FILE; then
    echo "$(date '+%Y-%m-%d %H:%M:%S') - OK Cross-backup sent to production server" >> $LOG_FILE
else
    echo "$(date '+%Y-%m-%d %H:%M:%S') - WARN Cross-backup to production server failed" >> $LOG_FILE
fi

echo "$(date '+%Y-%m-%d %H:%M:%S') - PlanQ dev DB backup completed!" >> $LOG_FILE
