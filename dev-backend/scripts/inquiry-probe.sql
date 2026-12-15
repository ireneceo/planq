-- 상황판 «문의 끝까지 자동» 알아채기 — scripts/inquiry-probe.js 의 운영 조회 (읽기 전용 · 2026-12-15)
-- 한 줄에 JSON 하나(mysql -N -r). ★ 고객 글(제목·본문)·이름·메일·전화 칸을 읽지 않는다 — 번호·상태·시각만.
--   (검사: inquiry-probe.selftest.js 가 이 파일에 그 칸 이름이 없는지 본다.)
-- 시각은 UTC(DB 세션 SYSTEM = UTC, Sequelize timezone +00:00) — ISO 'Z' 로 낸다.
-- 고객 마지막 글 = 최상위 접수 시각 · 추가 문의(자식) 접수 시각 중 늦은 것.
-- 우리 마지막 글 = 답글(admin_response)이 있는 행의 responded_at 중 늦은 것(부모·자식). 상태만 바꾼 회신은 답글이 비어 있으면 세지 않는다.
-- 대상 피드백: 열린 최상위(접수·검토중·진행대기·반영중) + 닫힌 최상위라도 닫힌 뒤 60일 안에 답 없는 추가 문의가 붙은 것.
SELECT JSON_OBJECT(
  'src', 'fb', 'id', t.id, 'kind', t.kind, 'status', t.status, 'uid', t.user_id,
  'at', DATE_FORMAT(t.created_at, '%Y-%m-%dT%H:%i:%sZ'),
  'cust', DATE_FORMAT(GREATEST(t.created_at, COALESCE(t.child_last, t.created_at)), '%Y-%m-%dT%H:%i:%sZ'),
  'staff', DATE_FORMAT(GREATEST(COALESCE(t.own_resp, '1970-01-01'), COALESCE(t.child_resp, '1970-01-01')), '%Y-%m-%dT%H:%i:%sZ'),
  'approved', t.approved_at IS NOT NULL
)
FROM (
  SELECT fi.id, fi.kind, fi.status, fi.user_id, fi.created_at, fi.approved_at,
    IF(fi.admin_response IS NOT NULL AND fi.admin_response <> '', fi.responded_at, NULL) own_resp,
    (SELECT MAX(c.created_at) FROM feedback_items c WHERE c.parent_id = fi.id) child_last,
    (SELECT MAX(c.responded_at) FROM feedback_items c WHERE c.parent_id = fi.id
        AND c.admin_response IS NOT NULL AND c.admin_response <> '') child_resp,
    (SELECT COUNT(*) FROM feedback_items c WHERE c.parent_id = fi.id
        AND (c.admin_response IS NULL OR c.admin_response = '')
        AND c.created_at > COALESCE(fi.responded_at, fi.created_at)
        AND c.created_at > UTC_TIMESTAMP() - INTERVAL 60 DAY) open_children
  FROM feedback_items fi
  WHERE fi.parent_id IS NULL
) t
WHERE t.status IN ('pending', 'reviewing', 'queued', 'in_progress') OR t.open_children > 0
ORDER BY t.id;
SELECT JSON_OBJECT(
  'src', 'landing', 'id', ci.id, 'kind', ci.kind, 'status', ci.status, 'uid', ci.from_user_id, 'bid', ci.business_id,
  'at', DATE_FORMAT(ci.created_at, '%Y-%m-%dT%H:%i:%sZ'),
  'cust', DATE_FORMAT(ci.created_at, '%Y-%m-%dT%H:%i:%sZ'),
  'staff', DATE_FORMAT((SELECT MAX(r.sent_at) FROM contact_inquiry_replies r WHERE r.inquiry_id = ci.id AND r.status = 'sent'), '%Y-%m-%dT%H:%i:%sZ')
)
FROM contact_inquiries ci
WHERE ci.status IN ('new', 'in_progress')
ORDER BY ci.id;
