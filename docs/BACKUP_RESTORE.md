# PlanQ 운영 백업·복구 (한 장)

> 2026-12-25 · 설계 `docs/ENTERPRISE_BUILD_PLAN.md` 2.3·A4. 바꾸면 이 문서도 같이.

## 무엇이 어디에
| 묶음 | 언제 | 어디로 | 잠김 | 보관 |
|---|---|---|---|---|
| DB | 매일 03:30 (UTC) | 운영 `/opt/planq/backups-db/daily` + 개발 `~/backups/cross-backup/prod-planq` | **예** (`.sql.gz.gpg` + 표시 `.json`) | 7일(+주간 4주) / 14일 |
| 첨부 · Q note · 설정·열쇠 | 매일 03:45 | 개발 `~/backups/cross-backup/prod-planq-files` | **예** | 14일(최소 3벌) |
| 배포 직전 | 배포 때 | 운영 `/opt/planq/backups/<시각>` | DB 만 **예** · 코드·화면 묶음은 아니오 | 14벌 · DB 는 30일까지 |

- 첨부는 바뀐 것만 보내지만 하루치 하나하나가 완전한 복구 지점이다.
- 배포 백업은 첨부 매일 백업이 **7일 연속** 온전할 때만 첨부를 뺀다. 끊기면 저절로 다시 담는다.
- DB 덤프가 실패하면 배포가 멈춘다.
- 잠그는 일은 `scripts/lock-dump.sh` 한 벌이 한다(평문은 디스크에 닿지 않는다 · 끝맺음 줄이 없으면 실패). 배포 백업에는 `.env`·`secrets` 를 담지 않는다 — 설정은 매일 묶음에만 있다.
- 개발 DB: 개발 서버 안의 것은 잠그지 않고(폴더 700), 운영으로 보내는 사본은 잠근다.
- ★ 운영의 백업 스크립트(`/opt/planq/scripts/backup-planq-prod-*`)는 **배포가 올리지 않는다.** 저장소에서 고치면 `scripts/install-prod-backup.sh --apply`(운영 변경 — Irene 승인)로 놓아야 바뀐다. 2026-12-26: 둘 다 놓음.

## 푸는 열쇠
- `PLANQ-BACKUP-KEY:` 로 시작하는 한 줄. **Irene · lua 두 사람의 비밀번호 앱에만** 둔다. 서버·저장소·대화에는 두지 않는다.
- 지금 쓰는 열쇠: 끝 16자리 `30321A0C08EF13BA`(2026-12-26). ★ 2026-12-26 현재 Irene 쪽에만 있다 — lua 사본은 아직. 그날 처음 만든 열쇠는 채팅에 노출돼 확인 전에 버렸고 한 번도 쓰지 않았다.
- 둘 다 잃으면 첨부·설정 백업은 아무도 못 연다. 한 사람이 잃거나 바뀌면 `scripts/backup-key.sh` 로 새로 만든다(옛 백업은 옛 열쇠로만 풀리니 14일은 옛것도 둔다).
- 운영 `secrets/keyring.json`(지금 쓰는 열쇠 1번)과 `.env` 의 `EMAIL_ENCRYPTION_KEY`(옛 백업용 0번)가 없으면 DB 를 되살려도 메일 계정·비밀 칸은 못 푼다 — 그래서 설정 묶음이 있다.

## 잘 오고 있나
`python3 scripts/check-planq-backups.py` — 도착한 것의 속을 본다. 개발 서버 crontab 이 하루 네 번(05:10·11:10·17:10·23:10 UTC, `--notify --prune`) 돌리고, 24시간 넘게 안 오거나 빠진 것이 있으면 상황판 맨 위에 뜬다.
경고 길만 시험: `--notify-test` · 14일 정리도 이 예약이 한다. 이 줄이 crontab 에서 빠지면 경고도 정리도 멈춘다.
기록: 개발 `/opt/planq/logs/check-planq-backups.log` · 운영 `/opt/planq/logs/backup-planq-prod.log` · `backup-planq-prod-files.log`

## 운영 서버가 죽었을 때 (새 서버에)
1. 새 서버에 MySQL 8.0 · Node · Python · nginx, 폴더 `/opt/planq/{backend,q-note,frontend-build,logs,secrets,backups}`.
2. 개발 서버에서 열쇠를 메모리에만 올린다(사람 터미널에서 · 붙여 넣은 뒤 엔터):
   ```bash
   mkdir -m 700 /dev/shm/k && read -rs K && printf %s "${K#PLANQ-BACKUP-KEY:}" | base64 -d | gpg --homedir /dev/shm/k --batch --import; unset K
   ```
3. 풀기: `scripts/restore-planq-files.py --recv ~/backups/cross-backup/prod-planq-files --gpg-home /dev/shm/k --out ~/backups/restore`
   → `files/`(첨부·Q note) · `conf/planq/`(`.env`·secrets·`.db-password`) · `conf/system/`(crontab)
   4번까지 끝나면 `gpgconf --homedir /dev/shm/k --kill all; rm -rf /dev/shm/k`
4. DB: 새 서버에 `planq_prod_db` · `planq_admin`(비밀번호 = 풀린 `.db-password`)을 만들고 `gpg --homedir /dev/shm/k -d db_<날짜>.sql.gz.gpg | gunzip | mysql planq_prod_db`(열쇠 폴더는 이 뒤에 지운다)
5. 풀린 `files/`·`conf/planq/` 를 `/opt/planq/` 로 rsync(권한 유지). crontab 은 `conf/system/crontab.txt` 를 보고 손으로. **nginx 설정·인증서는 백업에 없다**(운영에서 root 만 읽는다) — `scripts/nginx-planq.kr.conf`·`scripts/apply-nginx-*.sh` 로 다시 만들고 인증서는 새로 받는다.
6. 코드: `scripts/deploy-planq.sh` 의 운영 주소를 새 서버로 바꿔 배포. **DNS 를 옮기기 전에** 로그인·첨부 열기·메일 계정 연결을 본다.
7. 옛 서버가 살아 있으면 PM2·crontab 을 먼저 멈춘다 — 메일·예약 작업이 두 곳에서 나간다.
- 하루치를 잃을 수 있다(마지막 03:30 이후).

## 한 가지만 되돌릴 때
- 첨부 몇 개: 3번으로 풀어 그 파일만. · DB 몇 행: 따로 띄운 DB 에 부어(`scripts/restore-drill.sh` 의 [5]) 그 행만 옮긴다. 운영 DB 를 통째로 덮지 않는다.
- 배포 되돌리기: 배포 끝 화면의 Rollback 줄.

## 복구 연습
```bash
scripts/restore-drill.sh fetch ~/backups/drill/d1
~/dev-server/bin/mem-slot run planq-restore-drill 1200 -- scripts/restore-drill.sh restore ~/backups/drill/d1
scripts/restore-drill.sh clean ~/backups/drill/d1     # 고객 자료다 — 꼭 지운다
```
연습은 임시 열쇠로 새로 떠서 하고, 공용 MySQL·PlanQ 서버를 쓰지 않는다. 진짜 열쇠가 맞는지는 열쇠를 만들 때 되받아 확인한다.

### 연습 기록
| 날짜 | 결과 |
|---|---|
| 2027-01-01 | 통과(DB 도 잠근 첫 연습 · 새 열쇠 1번 뒤) — 표 288·행 343,320 같음 · 첨부·Q note 4,770개 내용 일치 · 메일 비밀번호 전부 풀림 · DB·첨부 모두 열쇠 없이는 실패 |
| 2026-12-25 | 통과 — 표 259·행 320,702 같음 · 첨부 4,391 + Q note 7 + Q note DB 내용 일치(무작위 50/50 은 운영 지금 것과) · 메일 계정 1건 풀림 · 열쇠 없이/틀린 열쇠는 실패 · 평문 열쇠 0. 뜨기·보내기 70초, 되살리기 139초(첨부 66 · DB 54). 두 번째 보내기는 바뀐 것만 |

## 바깥 응답 감시 (2026-12-26)
- 개발서버 crontab 이 1분마다 `scripts/check-planq-uptime.py` 로 planq.kr 첫 화면과 `/api/health` 를 연다(읽기만). 기록 `logs/uptime/YYYY-MM.jsonl`.
- 3번 이어서 실패하면 상황판 맨 위에 뜨고, 30분 뒤 저절로 사라진다(안 풀리면 20분마다 다시). 인증서가 14일 안에 끝나도 알린다.
- 월 가동률: `scripts/check-planq-uptime.py --report 2026-12`
- 개발서버가 꺼져 있으면 감시도 쉰다 — 기록이 빈 시간은 «정상» 이 아니라 «안 잼» 이다.
- 부품 취약점은 매주 월요일 `scripts/check-deps-audit.js` 가 새로 생긴 것만 알린다(파이썬 Q note 는 안 잰다).
