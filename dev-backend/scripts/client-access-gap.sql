-- 고객 접근이 갈라지는 자리 세기 — 읽기 전용 (2026-12-24 · docs/FABLE_GATE_QUEUE.md). 숫자·번호만, 이름·메일·글은 읽지 않는다.
--   project_gap : 프로젝트에서 뺐지만 그 프로젝트 대화방에 참여자(또는 내 고객 방)로 남은 고객 — 목록·실시간만 열리고 글은 403 이던 사람
--   channel_gap : 프로젝트 고객이 맞는데 고객 채널이 아닌 방에 참여자로 든 사람(같은 모양의 다른 갈래)
--   archived_*  : 보관(비활성)했는데 프로젝트 연결이 남아 화면이 열리는 고객 — 사람이 직접 보관한 것만(멤버로 바뀐 고객은 converted 로 따로)
SET SESSION TRANSACTION READ ONLY;
WITH reach AS (
  SELECT p.user_id, c.id cid, c.business_id ws, c.project_id pid, c.channel_type ch FROM conversation_participants p JOIN conversations c ON c.id=p.conversation_id WHERE p.is_viewer=0
  UNION SELECT cl.user_id, c.id, c.business_id, c.project_id, c.channel_type FROM conversations c JOIN clients cl ON cl.id=c.client_id AND cl.status='active' WHERE cl.user_id IS NOT NULL
), cust AS (
  SELECT r.*, EXISTS(SELECT 1 FROM project_clients pc WHERE pc.project_id=r.pid AND pc.contact_user_id=r.user_id) linked
  FROM reach r JOIN businesses b ON b.id=r.ws AND b.deleted_at IS NULL
  WHERE r.pid IS NOT NULL AND r.ch<>'platform' AND b.owner_id<>r.user_id
    AND NOT EXISTS(SELECT 1 FROM business_members m WHERE m.business_id=r.ws AND m.user_id=r.user_id AND m.removed_at IS NULL)
    AND (EXISTS(SELECT 1 FROM clients x WHERE x.business_id=r.ws AND x.user_id=r.user_id AND x.status='active')
      OR EXISTS(SELECT 1 FROM project_clients pc JOIN projects pj ON pj.id=pc.project_id WHERE pj.business_id=r.ws AND pc.contact_user_id=r.user_id))
)
SELECT 'project_gap' k, COUNT(DISTINCT user_id) people, COUNT(*) n, COUNT(DISTINCT ws) workspaces FROM cust WHERE linked=0
UNION ALL SELECT 'channel_gap', COUNT(DISTINCT user_id), COUNT(*), COUNT(DISTINCT ws) FROM cust WHERE linked=1 AND ch<>'customer';
SELECT 'archived_all' k, COUNT(*) clients, SUM(user_id IS NOT NULL) with_account, SUM(member_converted_at IS NOT NULL) converted, COUNT(DISTINCT business_id) workspaces FROM clients WHERE status='archived';
SELECT 'archived_linked' k, cl.business_id ws, cl.id client_id, (cl.member_converted_at IS NOT NULL) converted, COUNT(DISTINCT pc.project_id) projects, SUM(pc.contact_user_id IS NOT NULL) links_with_login,
  EXISTS(SELECT 1 FROM business_members m WHERE m.business_id=cl.business_id AND m.user_id=cl.user_id AND m.removed_at IS NULL) is_member_now
FROM clients cl JOIN projects pj ON pj.business_id=cl.business_id
JOIN project_clients pc ON pc.project_id=pj.id AND (pc.client_id=cl.id OR pc.contact_user_id=cl.user_id)
WHERE cl.status='archived' GROUP BY cl.id, cl.business_id;
SELECT 'link_no_client' k, COUNT(*) n, COUNT(DISTINCT pc.contact_user_id) people FROM project_clients pc JOIN projects pj ON pj.id=pc.project_id
WHERE pc.contact_user_id IS NOT NULL
  AND NOT EXISTS(SELECT 1 FROM clients c WHERE c.business_id=pj.business_id AND (c.id=pc.client_id OR c.user_id=pc.contact_user_id))
  AND NOT EXISTS(SELECT 1 FROM business_members m WHERE m.business_id=pj.business_id AND m.user_id=pc.contact_user_id AND m.removed_at IS NULL);
-- named_task_gap : 붙어 있지 않은 프로젝트의 업무에 요청·담당·컨펌·참조·작성으로 이름이 남은 고객(2026-12-25 D98) — 배포하면 그 업무가 이 사람에게 닫힌다
SELECT 'named_task_gap' k, COUNT(DISTINCT x.uid) people, COUNT(DISTINCT x.tid, x.uid) pairs, COUNT(DISTINCT x.b) workspaces FROM (
  SELECT id tid, business_id b, project_id p, assignee_id uid FROM tasks UNION SELECT id, business_id, project_id, created_by FROM tasks UNION SELECT id, business_id, project_id, request_by_user_id FROM tasks
  UNION SELECT t.id, t.business_id, t.project_id, r.user_id FROM task_reviewers r JOIN tasks t ON t.id=r.task_id UNION SELECT t.id, t.business_id, t.project_id, w.user_id FROM task_watchers w JOIN tasks t ON t.id=w.task_id
) x JOIN clients c ON c.business_id=x.b AND c.user_id=x.uid AND c.status='active'
WHERE x.p IS NOT NULL AND NOT EXISTS(SELECT 1 FROM business_members m WHERE m.business_id=x.b AND m.user_id=x.uid AND m.removed_at IS NULL)
  AND NOT EXISTS(SELECT 1 FROM project_clients pc LEFT JOIN clients o ON o.id=pc.client_id WHERE pc.project_id=x.p
    AND ((pc.contact_user_id=x.uid AND (o.id IS NULL OR o.status<>'archived')) OR pc.client_id=c.id));
