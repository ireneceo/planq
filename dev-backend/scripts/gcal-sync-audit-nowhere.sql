-- 구글 어디에도 없는 최근 30일 일정 — 만든 사람에게 개인 구글 연결이 있었나 (읽기 전용 · 제목·메일 없음 · 2026-12-14)
-- 쓰기 없음. 실행: ssh … mysql … planq_prod_db --table < dev-backend/scripts/gcal-sync-audit-nowhere.sql
SELECT e.id, e.business_id, COALESCE(e.created_via, 'screen') via, e.vlevel, e.visibility,
       e.gcal_sync_personal sp, e.created_by, e.created_at, e.updated_at,
       (SELECT COUNT(*) FROM external_connections c WHERE c.user_id = e.created_by AND c.provider = 'google_calendar' AND c.is_active = 1) creator_conns,
       (SELECT MIN(c.created_at) FROM external_connections c WHERE c.user_id = e.created_by AND c.provider = 'google_calendar' AND c.is_active = 1) conn_since,
       (SELECT COUNT(*) FROM audit_logs a WHERE a.target_type = 'calendar_event' AND a.target_id = e.id) audits
FROM calendar_events e
WHERE e.created_at > NOW() - INTERVAL 30 DAY
  AND e.recurrence_parent_id IS NULL AND e.booking_status IS NULL
  AND NOT EXISTS (SELECT 1 FROM calendar_event_gcal_links l WHERE l.event_id = e.id)
ORDER BY e.created_at DESC;
