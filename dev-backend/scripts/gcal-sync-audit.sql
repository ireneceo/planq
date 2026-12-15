-- 구글 캘린더 반영 점검 — 읽기 전용 (docs/CALENDAR_DEFAULT_DEST_DESIGN.md §7 · 2026-12-14)
-- 토큰·메일 주소·제목은 조회문에 없다. 숫자·상태만. 쓰기 없음(--apply 없음 — 고칠 일은 숫자를 보고 따로 정한다).
-- ③④ 는 반복 회차(recurrence_parent_id — 마스터와 같은 구글 일정)·상담 예약(booking_status — 담당 멤버 개인 구글만)을 뺀다. 구글→PlanQ 역동기화는 링크만 만들고 일정 행을 만들지 않는다.
-- 실행: ssh irene@87.106.78.146 "PW=…; mysql … planq_prod_db --table" < dev-backend/scripts/gcal-sync-audit.sql

-- ① 팀 구글 연결 (워크스페이스별)
SELECT t.business_id, b.name ws, t.sync_enabled,
       (t.scope LIKE '%auth/calendar%') has_cal_scope,
       (t.refresh_token IS NOT NULL) has_refresh,
       LEFT(t.last_error, 120) last_error, t.last_error_at, t.updated_at
FROM business_cloud_tokens t JOIN businesses b ON b.id = t.business_id
WHERE t.provider = 'gcal' AND b.deleted_at IS NULL;

-- ② 개인 구글 캘린더 연결
SELECT c.id, c.business_id, c.user_id, c.is_active, c.sync_enabled, c.is_default,
       (c.scope LIKE '%calendar.events%' OR c.scope LIKE '%auth/calendar %' OR c.scope LIKE '%auth/calendar') can_write,
       c.fail_count, LEFT(c.last_sync_error, 120) last_sync_error, c.last_sync_at
FROM external_connections c
WHERE c.provider = 'google_calendar';

-- ③ 최근 30일 일정 — 입구·공개범위·구글 체크별 링크 유무
SELECT e.business_id, COALESCE(e.created_via, 'screen') via, e.vlevel,
       e.gcal_sync_workspace sw, e.gcal_sync_personal sp,
       COUNT(*) n,
       SUM(EXISTS(SELECT 1 FROM calendar_event_gcal_links l WHERE l.event_id = e.id AND l.target = 'workspace')) to_team,
       SUM(EXISTS(SELECT 1 FROM calendar_event_gcal_links l WHERE l.event_id = e.id AND l.target = 'personal')) to_personal,
       SUM(NOT EXISTS(SELECT 1 FROM calendar_event_gcal_links l WHERE l.event_id = e.id)) nowhere
FROM calendar_events e
WHERE e.created_at > NOW() - INTERVAL 30 DAY
  AND e.recurrence_parent_id IS NULL AND e.booking_status IS NULL
GROUP BY e.business_id, via, e.vlevel, sw, sp
ORDER BY e.business_id, n DESC;

-- ④ 최근 30일, 공개(L3/L4) + 팀 체크 ON 인데 팀 구글에 없는 일정 (팀 연결이 살아 있는 워크스페이스만)
SELECT e.business_id, e.id, COALESCE(e.created_via, 'screen') via, e.vlevel, e.created_at, e.created_by
FROM calendar_events e
JOIN business_cloud_tokens t ON t.business_id = e.business_id AND t.provider = 'gcal' AND t.sync_enabled <> 0
WHERE e.created_at > NOW() - INTERVAL 30 DAY
  AND e.recurrence_parent_id IS NULL AND e.booking_status IS NULL
  AND e.vlevel IN ('L3', 'L4') AND e.gcal_sync_workspace <> 0
  AND NOT EXISTS (SELECT 1 FROM calendar_event_gcal_links l WHERE l.event_id = e.id AND l.target = 'workspace')
ORDER BY e.created_at DESC LIMIT 40;

-- ⑤ (2026-12-15 개인 백필 배포 뒤에만 — 칸이 없으면 여기서 멈춘다. 위 ①~④ 는 이미 나왔다)
--    개인 구글 증거: 백필 요약 · push 실패 · 구글 쪽에서 지워져 링크 회수 (최근 30일, 코드·건수만)
SELECT a.business_id, a.action,
       JSON_UNQUOTE(JSON_EXTRACT(a.new_value, '$.target')) target,
       COALESCE(JSON_UNQUOTE(JSON_EXTRACT(a.new_value, '$.reason')), JSON_UNQUOTE(JSON_EXTRACT(a.new_value, '$.trigger')), JSON_UNQUOTE(JSON_EXTRACT(a.new_value, '$.code'))) why,
       COUNT(*) n, MAX(a.created_at) last_at
FROM audit_logs a
WHERE a.action IN ('calendar.gcal_personal_backfill', 'calendar.gcal_push_failed', 'calendar.gcal_link_dropped')
  AND a.created_at > NOW() - INTERVAL 30 DAY
GROUP BY a.business_id, a.action, target, why
ORDER BY a.business_id, a.action;

-- ⑥ 묘비(개인 구글에서 지워져 다시 안 올리는 일정) 수 — 워크스페이스별
SELECT e.business_id, COUNT(*) tombstoned, MAX(e.gcal_personal_removed_at) last_at
FROM calendar_events e WHERE e.gcal_personal_removed_at IS NOT NULL
GROUP BY e.business_id;
