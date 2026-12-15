-- 대표·관리자 열람 범위(2026-12-15 docs/ADMIN_VISIBILITY_DESIGN.md) — 배포 전 운영 읽기 전용 숫자. 쓰기 없음.
-- 「특정 멤버」 명단 자료 수 · 그중 명단 밖 대표·관리자가 있어 이번에 닫히는 자료 수(워크스페이스 단위 대략값).
SELECT 'post' AS kind, COUNT(*) AS list_rows FROM posts WHERE vlevel='L2' AND target_member_ids IS NOT NULL AND JSON_LENGTH(target_member_ids) > 0
UNION ALL SELECT 'post_project_and_list', COUNT(*) FROM posts WHERE vlevel='L2' AND project_id IS NOT NULL AND target_member_ids IS NOT NULL AND JSON_LENGTH(target_member_ids) > 0
UNION ALL SELECT 'file', COUNT(*) FROM files WHERE deleted_at IS NULL AND IFNULL(vlevel,visibility)='L2' AND target_member_ids IS NOT NULL AND JSON_LENGTH(target_member_ids) > 0
UNION ALL SELECT 'task', COUNT(*) FROM tasks WHERE vlevel='L2' AND target_member_ids IS NOT NULL AND JSON_LENGTH(target_member_ids) > 0
UNION ALL SELECT 'event', COUNT(*) FROM calendar_events WHERE vlevel='L2' AND target_member_ids IS NOT NULL AND JSON_LENGTH(target_member_ids) > 0
UNION ALL SELECT 'kb', COUNT(*) FROM kb_documents WHERE vlevel='L2' AND scope<>'project' AND target_member_ids IS NOT NULL AND JSON_LENGTH(target_member_ids) > 0;
-- 명단 밖 대표·관리자가 있는 문서(이번에 그 대표·관리자에게 닫힘)
SELECT COUNT(DISTINCT p.id) AS posts_closed_to_some_admin FROM posts p
JOIN business_members bm ON bm.business_id=p.business_id AND bm.role IN ('owner','admin') AND bm.removed_at IS NULL AND bm.user_id IS NOT NULL
WHERE p.vlevel='L2' AND JSON_LENGTH(IFNULL(p.target_member_ids,'[]'))>0 AND bm.user_id<>p.author_id AND NOT JSON_CONTAINS(p.target_member_ids, CAST(bm.user_id AS JSON));
