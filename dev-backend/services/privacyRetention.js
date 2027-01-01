// services/privacyRetention.js — 처리방침에 적은 보관기간이 지난 것을 지우거나 비운다 (2027-01-01 · 개인정보 점검 2단계)
//   숫자·시행일·5년 남기는 메일 목록 = config/privacyRetention.js. 로그인 기록은 services/loginRecordPurge.
// ★ 시행일 전에는 **세기만** 한다(처리방침 제10조 — 7일 전 공지). 시행일부터 스스로 지운다. PRIVACY_PURGE_OFF=1 이면 멈춘다(급할 때).
// ★ 04:00 UTC 정리 회차 안에서 돈다 — 03:30 백업이 그날 지울 행을 품는다.
// cronalive-exempt: 날짜 기준 보관기간 정리 — 지운 워크스페이스의 기록도 기간이 지나면 지워야 한다.
const { sequelize } = require('../config/database');
const C = require('../config/privacyRetention');

const DAY = 86400000;
const BATCH = 1000;
const PAUSE_MS = 50;
const LOCK_NAME = 'planq_privacy_retention';

/** 시행일(한국 시간 0시)이 됐고 멈춤 스위치가 없을 때만 지운다 */
function applies(now = new Date()) {
  return process.env.PRIVACY_PURGE_OFF !== '1' && now >= new Date(`${C.FROM}T00:00:00+09:00`);
}

/** 세기와 지우기가 같은 조건을 쓴다 — 두 벌이면 세어 본 숫자가 삭제를 대변하지 못한다. */
function rules(now) {
  const ago = (d) => new Date(now.getTime() - d * DAY);
  const years5 = new Date(now); years5.setUTCFullYear(years5.getUTCFullYear() - C.EVIDENCE_YEARS);
  return [
    { key: 'mail', table: 'email_logs', where: "created_at < :t AND (template IS NULL OR template NOT REGEXP :ev)", repl: { t: ago(C.MAIL_DAYS), ev: C.EVIDENCE_TEMPLATES } },
    { key: 'mail_evidence', table: 'email_logs', where: 'created_at < :t', repl: { t: years5 } },
    { key: 'push_log', table: 'push_logs', where: 'created_at < :t', repl: { t: ago(C.PUSH_LOG_DAYS) } },
    { key: 'push_sub', table: 'push_subscriptions', where: 'expired_at IS NOT NULL AND expired_at < :t', repl: { t: ago(C.PUSH_SUB_DAYS) } },
    // 답을 주고받는 중이면 마지막 답에서 센다. 답글(contact_inquiry_replies)은 FK 로 같이 지워진다.
    { key: 'inquiry', table: 'contact_inquiries', where: 'created_at < :t AND NOT EXISTS (SELECT 1 FROM contact_inquiry_replies r WHERE r.inquiry_id = contact_inquiries.id AND r.created_at >= :t)', repl: { t: ago(C.INQUIRY_DAYS) } },
    // 비우기 — 행은 남긴다
    { key: 'guest_ip', table: 'guest_links', set: 'last_used_ip = NULL', where: 'last_used_ip IS NOT NULL AND (revoked_at IS NOT NULL OR expires_at < :now)', repl: { now } },
    { key: 'feedback_ua', table: 'feedback_items', set: 'user_agent = NULL', where: "user_agent IS NOT NULL AND status IN ('done','wontfix') AND COALESCE(responded_at, updated_at) < :t", repl: { t: ago(C.FEEDBACK_UA_DAYS) } },
  ];
}

/** @param {{now?: Date, apply?: boolean, budgetMs?: number, scope?: Record<string, number[]>}} [opts] scope — 검사가 자기 행만 만지게(키별 id 목록). cron 은 안 넘긴다. */
async function runPrivacyRetention({ now = new Date(), apply = applies(now), budgetMs = 120_000, scope = null } = {}) {
  const started = Date.now();
  const out = { mode: apply ? 'apply' : 'report', lock: 'acquired', from: C.FROM, found: {}, done: {}, truncated: false };
  return sequelize.transaction(async (lockTx) => {   // GET_LOCK 은 연결에 묶인다 — loginRecordPurge 와 같은 방식
    const [[got]] = await sequelize.query(`SELECT GET_LOCK('${LOCK_NAME}', 0) AS got`, { transaction: lockTx });
    if (Number(got?.got) !== 1) return { ...out, lock: 'busy' };
    try {
      for (const r of rules(now)) {
        if (scope && !(scope[r.key] || []).length) continue;
        const where = scope ? `${r.where} AND id IN (:ids)` : r.where;
        const replacements = { ...r.repl, ids: scope ? scope[r.key] : undefined };
        const [[c]] = await sequelize.query(`SELECT COUNT(*) n FROM ${r.table} WHERE ${where}`, { replacements });
        out.found[r.key] = Number(c.n);
        if (!apply || !out.found[r.key]) continue;
        // 비우기는 updated_at 을 건드리지 않는다(원문 UPDATE) — 처리 시각처럼 읽는 화면이 있다
        const sql = r.set ? `UPDATE ${r.table} SET ${r.set} WHERE ${where} LIMIT ${BATCH}` : `DELETE FROM ${r.table} WHERE ${where} LIMIT ${BATCH}`;
        out.done[r.key] = 0;
        for (;;) {
          if (Date.now() - started > budgetMs) { out.truncated = true; break; }
          const [res] = await sequelize.query(sql, { replacements });
          const n = Number(res?.affectedRows || 0);
          out.done[r.key] += n;
          if (n < BATCH) break;
          await new Promise((ok) => setTimeout(ok, PAUSE_MS));
        }
      }
      return out;
    } finally {
      await sequelize.query(`SELECT RELEASE_LOCK('${LOCK_NAME}')`, { transaction: lockTx }).catch(() => {});
    }
  });
}

module.exports = { runPrivacyRetention, applies };
