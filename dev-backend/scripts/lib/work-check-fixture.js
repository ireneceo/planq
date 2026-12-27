// «내 업무 점검» 검사용 메일 — 답이 필요했는데 «답변 필요» 표시가 꺼진 지난 메일(첫 가져오기 모양) 한 통을 ws 6 공용 메일함에 둔다.
//   한 통만 둔다 — 28일 안의 것이 있으면 다시 쓴다(cleanup-check-data.js 는 메일을 치우지 않는다).
//   쓰는 곳: scripts/check-work-check.js · scripts/e2e/canary-work-check.js (개발 DB 에서만)
const { Op } = require('sequelize');
const SUBJECT = '[확인용] 지난달 견적 문의 — 답한 기록 없음';
async function ensureOlder(M, ws = 6) {
  if (process.env.NODE_ENV !== 'development') throw new Error('개발 DB 에서만');
  const now = Date.now();
  const shape = { status: 'open', triage: 'human', reply_needed: false, reply_needed_at: null, reply_needed_reason: 'backfill', triage_criterion: 'known_contact', rule_id: null };
  const have = await M.EmailThread.findOne({ where: { business_id: ws, subject: SUBJECT, last_message_at: { [Op.gte]: new Date(now - 28 * 86400e3) } }, order: [['id', 'DESC']] });
  if (have) { await have.update(shape); return have.id; }
  const acc = await M.EmailAccount.findOne({ where: { business_id: ws, owner_user_id: null }, order: [['id', 'ASC']] });
  const at = new Date(now - 18 * 86400e3);
  const th = await M.EmailThread.create({ business_id: ws, account_id: acc.id, subject: SUBJECT, message_count: 1, last_message_at: at, last_message_direction: 'inbound', ...shape });
  await M.EmailMessage.create({ business_id: ws, thread_id: th.id, direction: 'inbound', message_id: `<wc-older-${now}@test.planq.kr>`, from_email: 'check@example.com', from_name: '확인용 고객', to_emails: [{ email: acc.email }], subject: SUBJECT, body_text: '지난달에 여쭌 견적은 언제쯤 받을 수 있을까요?', sent_at: at });
  return th.id;
}
module.exports = { ensureOlder };
