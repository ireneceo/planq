# dev-backend/scripts/archive — 끝난 한 번용 백필·수정·이관 스크립트 (점검 amxwo9ctp1a-8 · 2026-12-21)

운영·dev 에서 이미 돌렸고 이제 아무 곳(코드·package.json·배포/백업 스크립트·crontab·PM2·nginx)에서도 부르지 않는 것.
지우지 않고 기록으로 옮겨 두었다. 안의 상대 경로(`require('../../models')` · `__dirname`)는 **이 폴더 기준**으로 맞춰 두었다
(2026-12-22 — 옮기기만 하고 경로를 안 고쳐 배포 사본 검사 `check-deploy-snapshot.js` 가 «커밋에 없는 require» 100건으로 배포를 멈췄다).
그래서 여기서 실행하면 **실제로 돈다** — 끝난 일회용이니 그냥 돌리지 않는다. 다시 써야 하면 `dev-backend/` 에서
`node scripts/archive/<파일>` (파일 머리말의 `scripts/…` 는 옛 자리). 여기로 새로 옮길 때는 경로를 고치고
`node scripts/check-deploy-snapshot.js /opt/planq` (저장소 맨 위에서)로 0건을 확인한다.

| 파일 | 마지막 수정 | 처음 커밋 |
|---|---|---|
| backfill-actual-hours-drop-status-fallback.js | 2026-07-31 | fix(qtask): actual_hours 에서 status 경과시간 자동 누적 폐기 — 자동값은 포커스 실측만 |
| backfill-audit-retention.js | 2026-09-04 | feat(보관기간): 방침이 약속한 기간을 코드가 지킨다 — 1단계는 삭제 0 |
| backfill-conversation-titles.js | 2026-07-14 | wip: auto-save 2026-07-14 10:18 (idle 44m) |
| backfill-file-index.js | 2026-09-08 | feat(cue): 파일을 내용으로 찾아 답한다 — 이름이 겹칠 때만 읽던 것을 색인으로 |
| backfill-file-vlevel.js | 2026-07-23 | fix(files): 개인(L1)·팀(L2) 파일이 전 멤버에게 노출되던 격리 결함 |
| backfill-focus-actual-hours.js | 2026-07-31 | fix(#94): 주간 진척 그래프 실제시간 비현실값(187h) 차단 — 포커스 방치 세션 캡 |
| backfill-gcal-links.js | 2026-08-08 | fix(feedback): 운영 신고 5건 — 죽은 SPA 라우트·보류 버튼 정렬·업무명 압사·AI 초안 게이트 |
| backfill-gdrive-mirror.js | 2026-11-18 | feat(files): GDrive 미러 — 워크스페이스 파일 전체를 연결 Drive에 사본 동기화 |
| backfill-invoice-recurring.js | 2026-06-22 | feat(qbill): #92 구독 청구서에 정기 발송 기준 표시 |
| backfill-orphan-editor-images.js | 2026-08-30 | fix(파일): 본문 이미지가 파일 메뉴에 영영 안 잡히던 것 — 쓰기측 봉쇄 + 옛 것 되살리기 (#378) |
| backfill-recurring-receipt-type.js | 2026-08-03 | wip: auto-save 2026-08-03 13:00 (idle 61m) |
| backfill-report-progress-series.js | 2026-07-14 | fix(feedback): 운영 피드백 8건 — 자동저장·프로젝트명 전파·입력 버튼·마크다운·알림 문구·개요 정합 |
| backfill-task-attach-444.js | 2026-10-02 | chore(#444): 운영 백필 — 업무 추가 창 첨부 5개(업무 4건)를 업무 소유로 재저장 |
| backfill-thread-participants.js | 2026-07-25 | wip: auto-save 2026-07-25 15:19 (idle 1142m) |
| backfill-trash-purge-after.js | 2026-09-04 | feat(보관기간): 방침이 약속한 기간을 코드가 지킨다 — 1단계는 삭제 0 |
| backfill_notification_link.js | 2026-05-27 | fix(N+74-D hotfix): 알림 클릭 deep link 회귀 — 절대 URL → path 정규화 |
| backfill_vlevel.js | 2026-05-27 | feat(N+74-B): 외부 공유 만료 임박 알림 + legacy visibility → vlevel 백필 |
| cleanup-dup-name-only-clients.js | 2026-10-23 | fix(고객 중복 등록): 고객 삭제가 이름이 같은 다른 고객의 프로젝트 연결까지 지우던 것 — 연결 판정 projectLin… |
| cleanup-duplicate-indexes.sql | 2026-05-24 | chore(N+60): DB 중복 인덱스 정리 SQL 박제 (운영 적용 가이드) |
| cleanup-logo-files.js | 2026-08-22 | fix(qmail,storage): 매일 쌓이던 3건 — 자기발신 재수집·로고 File·카운터 불일치 (#370 #371 #3… |
| fix-filename-mojibake.js | 2026-05-18 | feat(n22): 사이클 N+22 누적 패키지 — 채팅/프로필/Q Task/파일/뱃지 |
| fix-kb-documents-fk-drift.js | 2026-07-31 | fix(kb): kb_documents 스키마 드리프트 정합 — project_id INT→BIGINT + 누락 FK 2개 |
| fix-self-referencing-recurrence.js | 2026-08-30 | fix(정기업무): 지난 회차 자동 정리가 생성 대상에만 돌던 것 + 자기참조 죽은 시리즈 |
| fix-series-miss-policy.js | 2026-09-28 | feat(landing): 기능 페이지에 실제로 있는데 빠져 있던 5가지 추가 + 반복업무 정리 스크립트 |
| migrate-drive-folder-tree.js | 2026-09-08 | fix(file): 채팅 첨부가 안 열리던 두 원인 · 출처는 배타적 폴더가 아니라 태그 |
| migrate-free-to-starter.js | 2026-05-05 | chore: Q-R 사이클 박제 — Free 폐지 + Starter 14일 trial + Addon 자체결제 + 세금계산서 +… |
| migrate-mail-auto-extract.js | 2026-08-29 | fix(qmail): 메일 업무추출이 운영에서만 500 으로 죽던 것 (스키마 드리프트) |
| migrate-project-kind.js | 2026-07-06 | feat(insights): 내부 vs 고객 프로젝트 구분 — 수익성 통계 분리 (3-Layer) |
| migrate-username.js | 2026-04-29 | chore: Auto-commit 2026-04-29 — Q Task overdue 버그 + dashboard todo 보안 |
| phase0-migrate.js | 2026-04-14 | feat: Phase 0 기초 정비 + Phase 5 Q Talk 백엔드 + UI 목업 |
| qbill-phase0-backfill.js | 2026-04-24 | feat(phase-0): Q Bill·리포트 DB 스키마 확장 — 5 테이블 +37 컬럼 · 7 신규 테이블 |
| promote-editor-images-l3.js | 2026-05-18 | feat(n22): 사이클 N+22 누적 패키지 — 채팅/프로필/Q Task/파일/뱃지 |
| purge-empty-deliverable-versions.js | 2026-09-08 | chore(scripts): 결과물 없는 회차를 걷는다 (Irene: "잘못 들어간 건 지워") |
| repair-stuck-review.js | 2026-09-08 | fix(qtask): 확인 요청은 어느 문으로 들어와도 같아야 한다 — 갇힌 컨펌 라운드 |
| revert-card-refund-record.js | 2026-11-03 | feat(환불 처리): 카드 결제를 Stripe 에서 직접 환불하는 순서를 처리 창 안에 — 그 결제를 여는 Stripe 링크… |
| gc-orphan-post-files.js | 2026-08-29 | feat(docs): 버전이 참조하는 파일 보존 + 고아 파일 회수(GC) — 정석 모델 완성 |
| describe-drive-move.js | 2026-09-08 | chore(scripts): Drive 이관 dry-run 로그의 폴더 id 를 이름·경로로 풀어 준다 |
| svg-to-png-ratio.js | 2026-05-01 | chore: Auto-commit 2026-05-01 — N+ 운영 진입 사이클 (cron 4종·Reports 자동·요금제 A… |
| check-cue-question-analysis.js | 2026-10-07 | feat(Cue 질문 분석): 주제 통계(누가·어디서 없이) + 가명 원문 30일 opt-in + 질문 로그 90일 소급 보존… |

## 백엔드 맨 위 폴더에서 옮긴 것 (점검 amxwo9ctp1a-10 · 2026-12-21)

원래 자리는 `dev-backend/` 였다. 안의 경로는 위와 같이 이 폴더 기준으로 고쳐 두었다.

| 파일 | 마지막 수정 | 처음 커밋 |
|---|---|---|
| add-invoice-idempotency.js | 2026-07-11 | fix(qbill): 정기청구 멱등키 — 동시 실행 시 청구서 2장 발행되던 것 차단 |
| add-mail-sender-rules.js | 2026-07-12 | wip: auto-save 2026-07-12 13:20 (idle 157m) |
| add-message-reactions.js | 2026-07-11 | feat(#138 리액션) + fix(#125a 네이티브 OAuth 복귀) |
| add-taskattachment-s3-enum.js | 2026-07-11 | fix(#134): 업무 첨부 저장소(provider) 무인지 — Drive 저장 이미지가 410 으로 깨지던 근본원인 |
| backfill-email-triage.js | 2026-06-03 | wip: auto-save 2026-06-03 04:40 (idle 30m) |
| backfill-mail-selfnotify.js | 2026-07-12 | fix(qmail): 발신자 표시 오류 + 답변 필요 자가 오염 (Fable 설계 검토 반영) |
| backfill-template-embeddings.js | 2026-06-21 | wip: auto-save 2026-06-21 15:20 (idle 33m) |
| migrate-billing-exemption.js | 2026-08-17 | feat(billing,notify): #275 내부 워크스페이스 결제 면제 + 내부결제 매출 분리 · #278·#281·#2… |
| seed-changelog.js | 2026-07-21 | feat(whatsnew): 제품 공지/체인지로그 시스템 — 인앱 새 소식 + /changelog (#194) |
| setup-qnote-billing-schema.js | 2026-07-03 | wip(cost-guard C1): q-note STT 실분 과금 + 보안 하드닝 (트랙B 코드 완료, 트랙A·검증 미완) |
