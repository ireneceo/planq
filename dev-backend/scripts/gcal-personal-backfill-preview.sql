-- 개인 구글 백필 미리보기 — 읽기 전용 (docs/CALENDAR_DEFAULT_DEST_DESIGN.md 2단계 · 2026-12-15 · Fable 완료 검증 비차단 4)
-- 배포 **전** 운영에서 «배포 뒤 첫 연결·청소가 사람별로 몇 건을 개인 구글에 올리나» 를 실제 후보 술어로 센다.
-- 술어는 services/calendarPersonalBackfill.eligibleEvents 와 같게 둔다(바꾸면 둘 다). 묘비 칸은 배포 전이라 없으므로 보지 않는다
--   (배포 전에는 묘비 0 — 배포 뒤 첫 실행과 같은 조건).
-- 제목·메일 주소 없음. 숫자만. 쓰기 없음. ★ 근사 — 쓰기 권한은 scope LIKE 로 본다(코드는 googleScopes). 실제 건수와 조금 다를 수 있다.
-- 실행: ssh irene@87.106.78.146 "PW=…; mysql … planq_prod_db --table" < dev-backend/scripts/gcal-personal-backfill-preview.sql

-- ① 사람 × 워크스페이스별 후보 수 (개인 구글 쓰기 연결이 살아 있는 사람만 — 없는 사람은 연결할 때 올라간다)
SELECT e.created_by user_id, e.business_id,
       COUNT(*) candidates,
       SUM(e.start_at >= NOW()) future,
       SUM(e.created_at < NOW() - INTERVAL 30 DAY) made_over_30d_ago,
       SUM(e.rrule IS NOT NULL) recurring_master,
       MIN(e.start_at) first_start, MAX(e.start_at) last_start
FROM calendar_events e
JOIN business_members m ON m.user_id = e.created_by AND m.business_id = e.business_id AND m.removed_at IS NULL
JOIN businesses b ON b.id = e.business_id AND b.deleted_at IS NULL
WHERE e.gcal_sync_personal <> 0
  AND e.recurrence_parent_id IS NULL AND e.booking_status IS NULL
  AND e.start_at >= NOW() - INTERVAL 30 DAY
  AND e.created_at < NOW() - INTERVAL 2 MINUTE
  AND NOT EXISTS (SELECT 1 FROM calendar_event_gcal_links l WHERE l.event_id = e.id AND l.target = 'personal')
  AND EXISTS (SELECT 1 FROM external_connections c
               WHERE c.user_id = e.created_by AND c.owner_scope = 'user' AND c.provider = 'google_calendar'
                 AND c.is_active <> 0 AND c.sync_enabled <> 0
                 AND (c.scope LIKE '%calendar.events%' OR c.scope LIKE '%auth/calendar %' OR c.scope LIKE '%auth/calendar'))
GROUP BY e.created_by, e.business_id
ORDER BY candidates DESC;

-- ② 전체 합
SELECT COUNT(*) total_candidates
FROM calendar_events e
JOIN business_members m ON m.user_id = e.created_by AND m.business_id = e.business_id AND m.removed_at IS NULL
JOIN businesses b ON b.id = e.business_id AND b.deleted_at IS NULL
WHERE e.gcal_sync_personal <> 0
  AND e.recurrence_parent_id IS NULL AND e.booking_status IS NULL
  AND e.start_at >= NOW() - INTERVAL 30 DAY
  AND e.created_at < NOW() - INTERVAL 2 MINUTE
  AND NOT EXISTS (SELECT 1 FROM calendar_event_gcal_links l WHERE l.event_id = e.id AND l.target = 'personal')
  AND EXISTS (SELECT 1 FROM external_connections c
               WHERE c.user_id = e.created_by AND c.owner_scope = 'user' AND c.provider = 'google_calendar'
                 AND c.is_active <> 0 AND c.sync_enabled <> 0
                 AND (c.scope LIKE '%calendar.events%' OR c.scope LIKE '%auth/calendar %' OR c.scope LIKE '%auth/calendar'));
