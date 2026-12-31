// 청구서 발행일(invoices.issued_at) 저장값 — 한 곳 (2026-12-31 · docs/INVOICE_DATE_EDIT_DESIGN.md «발송 때 발행일»)
//
//   발행일은 «날짜» 인데 칸은 시각(DATETIME)이다. 읽는 곳이 목록·PDF·통계는 UTC 날짜로, 회계용 엑셀은 한국 날짜로 자른다.
//   보낸 순간을 그대로 넣으면 한국 00~09시 발송분이 앞쪽에서 하루 이르게 나온다.
//   → 워크스페이스 시간대의 그 날짜 + UTC 정오로 저장한다. 어느 쪽으로 잘라도 같은 날짜다.
//   ★ 실제로 보낸 시각이 필요하면 sent_at 을 읽는다(issued_at 은 그날 저녁까지 «미래» 시각일 수 있다).
//   ★ 이미 있는 값은 고쳐 쓰지 않는다 — 옛 새벽 발송분은 그대로 둔다(증빙이 나간 건은 발행일 불변).
const { dateStrInTz } = require('../utils/datetime');

const DEFAULT_TZ = 'Asia/Seoul';

/** 그 시각의 워크스페이스 날짜 'YYYY-MM-DD' — 시간대가 비었거나 잘못됐으면 한국 */
function dayInTz(at, tz) {
  try { return dateStrInTz(at, tz || DEFAULT_TZ); } catch { return dateStrInTz(at, DEFAULT_TZ); }
}

/** 'YYYY-MM-DD' → 저장값(UTC 정오) */
const issuedAtOfDay = (ymd) => new Date(`${ymd}T12:00:00Z`);

/** 시각 + 시간대 → 저장값 */
const issuedAtFor = (at, tz) => issuedAtOfDay(dayInTz(at, tz));

async function businessTz(businessId, transaction) {
  if (!businessId) return DEFAULT_TZ;
  const { Business } = require('../models');
  const biz = await Business.findByPk(businessId, { attributes: ['timezone'], transaction });
  return (biz && biz.timezone) || DEFAULT_TZ;
}

/** 워크스페이스를 읽어 저장값을 만든다 */
async function issuedAtForBusiness(businessId, at = new Date(), { transaction } = {}) {
  return issuedAtFor(at, await businessTz(businessId, transaction));
}

const SAME_SEND_MS = 14 * 3600 * 1000;
/**
 * 시간순으로 늘어놓을 때 쓸 시각. 보낸 날 = 발행일이면 실제 보낸 시각, 발행일을 손으로 고쳤으면 고친 날짜.
 * 지금보다 뒤로는 가지 않는다(정오 저장이라 오늘 날짜가 몇 시간 미래로 보일 수 있다).
 */
function invoiceEventAt(inv, now = new Date()) {
  const issued = inv.issued_at ? new Date(inv.issued_at) : null;
  const sent = inv.sent_at ? new Date(inv.sent_at) : null;
  const at = issued && sent && Math.abs(sent - issued) <= SAME_SEND_MS ? sent : (issued || inv.createdAt || inv.created_at);
  return at && new Date(at) > now ? now : at;
}

module.exports = { dayInTz, issuedAtOfDay, issuedAtFor, issuedAtForBusiness, businessTz, invoiceEventAt };
