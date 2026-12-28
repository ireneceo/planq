-- Starter 멤버 추가(D115) 배포 전 확인 — 읽기만. docs/STARTER_TEAM_DESIGN.md §6
-- c1 은 0줄이어야 하고, c2·c3 은 seats 가 2 이상인 줄이 없어야 한다. 끝의 done 줄이 보여야 실제로 잰 것이다.
SET SESSION TRANSACTION READ ONLY;
SELECT 'c1' k, id, plan, billing_exempt_plan, subscription_status st, addon_members FROM businesses
 WHERE (plan='starter' OR billing_exempt_plan='starter') AND addon_members>0;
SELECT 'c2' k, b.id, b.plan, (SELECT COUNT(*) FROM business_members m WHERE m.business_id=b.id AND m.removed_at IS NULL AND m.role<>'ai') seats
 FROM businesses b WHERE b.scheduled_plan='starter';
SELECT 'c3' k, p.id pay, p.business_id, p.amount, b.plan, (SELECT COUNT(*) FROM business_members m WHERE m.business_id=b.id AND m.removed_at IS NULL AND m.role<>'ai') seats
 FROM payments p JOIN subscriptions s ON s.id=p.subscription_id JOIN businesses b ON b.id=p.business_id
 WHERE p.status='pending' AND s.plan_code='starter' AND b.plan<>'starter';
SELECT 'done' k, COUNT(*) starters FROM businesses WHERE plan='starter';
