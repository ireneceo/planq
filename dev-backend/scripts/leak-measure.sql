-- 업무 누수 3종 운영 측정 — 읽기 전용 (2026-12-11, docs/diagnosis/README.md)
-- 답 안 한 메일(«답변 필요» 열린 채) · 기한 지난 청구 · 멈춘 서명 + 유료 워크스페이스 목록(첫 진단 대상 고르기)
-- 숫자·워크스페이스 이름만 — 메일 제목·본문·고객 이름은 읽지 않는다.
SET SESSION TRANSACTION READ ONLY;
SELECT 'mail' k, t.business_id ws,
  SUM(t.reply_needed=1 AND t.last_message_direction='inbound') need_open,
  SUM(t.reply_needed=1 AND t.last_message_direction='inbound' AND t.last_message_at < NOW()-INTERVAL 1 DAY) over1d,
  SUM(t.reply_needed=1 AND t.last_message_direction='inbound' AND t.last_message_at < NOW()-INTERVAL 3 DAY) over3d,
  SUM(t.reply_needed=1 AND t.last_message_direction='inbound' AND t.last_message_at < NOW()-INTERVAL 3 DAY AND t.client_id IS NOT NULL) over3d_client,
  SUM(t.reply_needed=1 AND t.last_message_at > NOW()-INTERVAL 30 DAY) need_30d
FROM email_threads t JOIN businesses b ON b.id=t.business_id AND b.deleted_at IS NULL
WHERE t.status='open' GROUP BY t.business_id HAVING need_open>0 OR need_30d>0;
-- 기한은 services/invoiceOverdue.openDueUnits 와 같은 규칙: 분할은 안 낸 회차의 기한, 기한 없는 회차는 연체 아님
--   (단 한 회차도 안 냈고 가장 앞 미결제 회차면 청구서 기한을 따른다)
SELECT 'inv' k, u.business_id ws, u.currency cur, COUNT(DISTINCT u.id) n, ROUND(SUM(u.amount)) outstanding, ROUND(AVG(DATEDIFF(UTC_DATE(), u.due))) avg_days_late
FROM (
  SELECT i.id, i.business_id, i.currency, i.due_date due, i.grand_total-COALESCE(i.paid_amount,0) amount
  FROM invoices i WHERE i.status IN ('sent','partially_paid','overdue')
    AND NOT (i.installment_mode='split' AND EXISTS (SELECT 1 FROM invoice_installments x WHERE x.invoice_id=i.id))
  UNION ALL
  SELECT i.id, i.business_id, i.currency,
    COALESCE(x.due_date, IF(NOT EXISTS (SELECT 1 FROM invoice_installments p WHERE p.invoice_id=i.id AND p.status='paid')
      AND x.installment_no=(SELECT MIN(f.installment_no) FROM invoice_installments f WHERE f.invoice_id=i.id AND f.status NOT IN ('paid','canceled')), i.due_date, NULL)) due,
    x.amount
  FROM invoices i JOIN invoice_installments x ON x.invoice_id=i.id AND x.status NOT IN ('paid','canceled')
  WHERE i.status IN ('sent','partially_paid','overdue') AND i.installment_mode='split'
) u JOIN businesses b ON b.id=u.business_id AND b.deleted_at IS NULL
WHERE u.due < UTC_DATE() AND u.amount > 0
GROUP BY u.business_id, u.currency;
SELECT 'sig' k, s.business_id ws,
  SUM(s.status='sent' AND s.created_at < NOW()-INTERVAL 3 DAY AND (s.expires_at IS NULL OR s.expires_at > NOW())) unopened3d,
  SUM(s.status='viewed' AND s.created_at < NOW()-INTERVAL 3 DAY AND (s.expires_at IS NULL OR s.expires_at > NOW())) opened_not_signed3d,
  SUM(s.status IN ('sent','viewed')) open_total,
  SUM((s.status='expired' OR (s.status IN ('sent','viewed') AND s.expires_at <= NOW())) AND s.updated_at > NOW()-INTERVAL 90 DAY) expired90d
FROM signature_requests s JOIN businesses b ON b.id=s.business_id AND b.deleted_at IS NULL
GROUP BY s.business_id HAVING open_total>0 OR expired90d>0;
SELECT 'ws' k, COUNT(*) live FROM businesses WHERE deleted_at IS NULL;
SELECT 'paid' k, b.id ws, b.name, b.plan, b.subscription_status,
  (SELECT COUNT(*) FROM business_members bm WHERE bm.business_id=b.id) members,
  (SELECT COUNT(*) FROM email_accounts a WHERE a.business_id=b.id) mail_accounts
FROM businesses b WHERE b.deleted_at IS NULL AND b.subscription_status = 'active' AND b.plan NOT IN ('free','trial') AND COALESCE(b.billing_exempt,0)=0
ORDER BY b.id;
