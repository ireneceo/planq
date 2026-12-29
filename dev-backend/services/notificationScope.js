// 알림(종) 범위 — 목록·안읽음 수·모두 읽음 세 라우트가 같이 쓰는 한 함수 (routes/notifications.js 에서 옮김, 2026-12-11 · 동작 불변)
// ★ Q7 (Irene 2026-09-11) — 알림(종) 목록·안읽음 수·모두 읽음 = **현재 워크스페이스 + 플랫폼 공지**(business_id NULL).
//   옛 코드는 user_id 만 걸어 같은 사람의 **다른 워크스페이스 알림이 한 종에 섞였다**(한 창 한 워크스페이스 계약 위반).
//   범위는 부르는 쪽이 `business_id` 로 넘긴다 — 서버는 추측하지 않는다(docs/WORKSPACE_SCOPE_DESIGN.md C5).
//   넘기지 않으면 **플랫폼 공지만**: 가장 좁은 쪽으로 떨어진다. 옛 번들은 새로고침 전까지 덜 보일 뿐 섞이지 않고,
//   워크스페이스가 없는 플랫폼 관리자도 이 모드다. 세 라우트가 이 함수 **하나**를 쓴다(수와 목록이 갈라지지 않게).
//   단건 읽음(PATCH /:id/read)은 id+user_id 로 주소되는 요청이라 범위를 보지 않는다(설계 C3).
// 메일 알림(보낸 사람·제목이 실린다)은 활성 멤버에게만 — 멤버였다가 고객이 된 사람의 종에 회사 메일 제목이 남아 있었다(2026-12-29 · D118).
//   행은 지우지 않는다(다시 멤버가 되면 돌아온다). services/notificationOthers 도 이 목록을 쓴다 — 수와 목록이 갈라지지 않게.
const MAIL_KINDS = ['mail', 'mail_followup'];
async function notificationScope(req) {
  const { Op } = require('sequelize');
  const { assertWorkspaceAccess } = require('../middleware/access_scope');
  const raw = req.query.business_id != null ? req.query.business_id : req.body?.business_id;
  if (raw == null || raw === '') return { where: { user_id: req.user.id, business_id: null }, businessId: null };
  const businessId = Number(raw);
  if (!Number.isInteger(businessId) || businessId <= 0) return { status: 400 };
  if (!(await assertWorkspaceAccess(req.user.id, businessId, req.user.platform_role))) return { status: 403 };
  const where = { user_id: req.user.id, [Op.or]: [{ business_id: businessId }, { business_id: null }] };
  // 꺼진 기능의 알림은 빼고 센다 — 켜면 돌아온다(지우지 않는다). docs/PAYROLL_DESIGN.md §2.2
  const { moduleOnFor } = require('./modules');
  const hidden = [];
  if (!(await moduleOnFor(businessId, 'payroll'))) hidden.push('payroll');
  if (!(await moduleOnFor(businessId, 'attendance'))) hidden.push('leave', 'attendance');
  const { getMemberMenuLevels } = require('../middleware/menu_permission');
  if (!(await getMemberMenuLevels(businessId, req.user.id))) hidden.push(...MAIL_KINDS);
  if (hidden.length) where.event_kind = { [Op.notIn]: hidden };
  return { where, businessId };
}
module.exports = { notificationScope, MAIL_KINDS };
