// 서명 메일 하루 한도 — 한 곳에서 판정한다 (docs/SIGN_GROUP_DESIGN.md §3-2 ⑤, 2026-12-11)
//   단체 서명(최대 30명)·일괄 재알림이 생기며 «보내는 사람 한 명이 하루에 메일 수백 통» 이 가능해졌다.
//   서명 요청·재알림·(2차) 링크 참여 메일이 같은 함수를 쓴다 — 한도가 문마다 갈라지지 않게.
//   세는 곳은 EmailLog(template 'signature_request' — 요청·재알림 둘 다 이 템플릿) 최근 24시간. failed 도 센다(시도한 발송) · skipped 는 안 센다.
const { Op } = require('sequelize');

const PER_USER = Number(process.env.SIGN_MAIL_DAILY_USER || 200);
const PER_WORKSPACE = Number(process.env.SIGN_MAIL_DAILY_WS || 500);
const TEMPLATES = ['signature_request'];

async function usage(businessId, userId) {
  const { EmailLog } = require('../models');
  const since = new Date(Date.now() - 24 * 3600 * 1000);
  const base = { template: { [Op.in]: TEMPLATES }, status: { [Op.ne]: 'skipped' }, created_at: { [Op.gte]: since } };   // skipped = 발송 꺼짐(개발·시험) — 나간 메일이 아니다
  const [user, ws] = await Promise.all([
    userId ? EmailLog.count({ where: { ...base, initiated_by: userId } }) : 0,
    businessId ? EmailLog.count({ where: { ...base, business_id: businessId } }) : 0,
  ]);
  return { user, ws };
}

/** 이번에 n 통을 더 보내도 되나. ok=false 면 남은 수(remaining)를 같이 준다. */
async function check(businessId, userId, n) {
  const u = await usage(businessId, userId);
  const remaining = Math.max(0, Math.min(PER_USER - u.user, PER_WORKSPACE - u.ws));
  return { ok: n <= remaining, remaining, max: PER_USER, used: u.user };
}

module.exports = { check, usage, PER_USER, PER_WORKSPACE };
