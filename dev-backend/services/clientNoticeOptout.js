// 안내 메일 «더 받지 않기» 열쇠와 판정 — 설계 docs/CLIENT_NOTICE_MAIL_DESIGN.md §5
//   열쇠는 저장하지 않는 파생값(받는 사람 줄 번호 + 주소의 HMAC). 시크릿이 없으면 안내 메일을 보내지 않는다(거부 못 하는 메일 금지).
const crypto = require('crypto');
const { appUrl } = require('../utils/appUrl');

function key() {
  const secret = process.env.GUEST_LINK_SECRET;
  return secret ? crypto.createHmac('sha256', secret).update('client-notice-unsub-v1').digest() : null;
}
const hasSecret = () => !!process.env.GUEST_LINK_SECRET;
const macOf = (k, id, emailNorm) => crypto.createHmac('sha256', k).update(`unsub:${id}:${emailNorm}`).digest('hex').slice(0, 32);

function tokenFor(recipient) {
  const k = key();
  if (!k) throw new Error('notice_secret_missing');
  return `${Buffer.from(String(recipient.id)).toString('base64url')}.${macOf(k, recipient.id, recipient.email_norm)}`;
}
const pageUrl = (token) => `${appUrl()}/notice/stop/${token}`;
const oneClickUrl = (token) => `${appUrl()}/api/notice-optout/${token}/one-click`;

/** 열쇠 → {recipient, business} — 무엇이 틀렸든 null 하나(밖에서 까닭을 구별할 수 없게) */
async function resolve(raw) {
  const k = key();
  const m = typeof raw === 'string' && raw.length <= 80 ? raw.match(/^([A-Za-z0-9_-]{1,24})\.([0-9a-f]{32})$/) : null;
  if (!k || !m) return null;
  const idText = Buffer.from(m[1], 'base64url').toString('utf8');
  if (!/^[1-9]\d{0,9}$/.test(idText) || Buffer.from(idText).toString('base64url') !== m[1]) return null;
  const { ClientNoticeRecipient, Business } = require('../models');
  const r = await ClientNoticeRecipient.findByPk(Number(idText), { attributes: ['id', 'business_id', 'email_norm'] });
  const want = Buffer.from(macOf(k, Number(idText), r ? r.email_norm : ''), 'utf8');
  const same = crypto.timingSafeEqual(want, Buffer.from(m[2], 'utf8'));
  if (!r || !same) return null;
  const business = await Business.findOne({ where: { id: r.business_id, deleted_at: null }, attributes: ['id', 'name', 'brand_name'] });
  return business ? { recipient: r, business } : null;
}

/** 이 주소들 중 지금 거부 중인 것(email_norm 집합) */
async function optedOutSet(businessId, emailNorms, { transaction } = {}) {
  if (emailNorms && !emailNorms.length) return new Set();
  const { ClientNoticeOptout } = require('../models');
  const rows = await ClientNoticeOptout.findAll({
    where: { business_id: businessId, cleared_at: null, ...(emailNorms ? { email_norm: emailNorms } : {}) },
    attributes: ['email_norm'], raw: true, transaction,
  });
  return new Set(rows.map((x) => x.email_norm));
}

/** 멈추기/다시 받기 — 멱등 */
async function setStopped(businessId, emailNorm, stopped, source) {
  const { sequelize } = require('../config/database');
  if (stopped) {
    await sequelize.query(
      `INSERT INTO client_notice_optouts (business_id, email_norm, source, cleared_at, created_at, updated_at)
       VALUES (:b, :e, :s, NULL, UTC_TIMESTAMP(), UTC_TIMESTAMP())
       ON DUPLICATE KEY UPDATE source = VALUES(source), cleared_at = NULL, updated_at = UTC_TIMESTAMP()`,
      { replacements: { b: businessId, e: emailNorm, s: source } });
  } else {
    const { ClientNoticeOptout } = require('../models');
    await ClientNoticeOptout.update({ cleared_at: new Date() }, { where: { business_id: businessId, email_norm: emailNorm, cleared_at: null } });
  }
}

module.exports = { hasSecret, tokenFor, pageUrl, oneClickUrl, resolve, optedOutSet, setStopped };
