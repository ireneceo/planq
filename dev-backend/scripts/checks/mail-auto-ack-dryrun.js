// 받은 메일 «접수 확인» 자동 회신 — 마른 실행(읽기 전용 · docs/MAIL_AUTOACK_DESIGN.md §10.3)
//
// 실행: cd dev-backend && node scripts/checks/mail-auto-ack-dryrun.js [--days=30] [--biz=<id>]
//   최근 N일 받은 메일 중 «스레드 첫 메일 · 받은편지함» 에 판정(decide)을 저장된 값으로 돌려
//   «모든 메일함을 켰다면 나갔을 통수» 와 이유 코드별 분포, 나갈 뻔한 것의 표본 20건(보낸 도메인·제목 앞 30자)을 낸다.
//   ★ 쓰기 없음 · 발송 없음. 빈도(같은 상대 24시간)·상한은 판정 뒤 장부 단계라 여기서는 상대 수로 따로 센다.
//   ★ 저장된 헤더(triage_headers)에는 X-Loop·List-Post 가 없다 — 수집 때보다 약간 느슨하게 센다(나갈 뻔한 수가 실제보다 크거나 같다).
require('dotenv').config({ path: require('path').join(__dirname, '../../.env') });
const db = require('../../config/database'); const s = db.sequelize || db;
const AA = require('../../services/mailAutoAck');

const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.split('=')[1] : d; };
const DAYS = Number(arg('days', 30));
const BIZ = arg('biz', null);

const parseJ = (v) => { if (!v) return null; if (typeof v === 'object') return v; try { return JSON.parse(v); } catch { return null; } };
const addrs = (v) => (parseJ(v) || []).map((x) => String((x && (x.email || x.address)) || x || '').toLowerCase()).filter(Boolean);
const rpOf = (h) => {
  if (!h || h['return-path'] == null) return 'absent';
  let v = String(h['return-path']);
  try { const j = JSON.parse(v); v = (j && j.value && j.value[0] && j.value[0].address) || j.text || v; } catch { /* 문자열 */ }
  return v.trim().replace(/^<|>$/g, '').trim().toLowerCase();
};
const rtOf = (h) => {
  if (!h || !h['reply-to']) return '';
  let v = String(h['reply-to']);
  try { const j = JSON.parse(v); v = (j && j.value && j.value[0] && j.value[0].address) || j.text || v; } catch { /* 문자열 */ }
  const m = v.match(/[^\s<>"',;]+@[^\s<>"',;]+/); return m ? m[0].toLowerCase() : '';
};

(async () => {
  const T = require('../../services/emailTriage');
  const { selfEmailsForAccount } = require('../../services/emailAddress');
  const { EmailAccount } = require('../../models');
  const [rows] = await s.query(`
    SELECT m.id, m.business_id, m.thread_id, m.from_email, m.subject, m.body_text, m.to_emails, m.cc_emails, m.triage_headers, m.sent_at, m.message_id,
           t.account_id, t.triage, t.status, t.impersonation
      FROM email_messages m
      JOIN email_threads t ON t.id = m.thread_id
     WHERE m.direction = 'inbound' AND (m.source_folder IS NULL OR m.source_folder = 'inbox')
       AND m.sent_at > DATE_SUB(NOW(), INTERVAL :d DAY)
       ${BIZ ? 'AND m.business_id = :b' : ''}
       -- 검사 스크립트가 남긴 시험 행([확인용] · acktest 도메인)은 뺀다 — 실데이터만 센다(Fable 2026-12-11)
       AND (m.subject IS NULL OR m.subject NOT LIKE '%[확인용]%') AND m.from_email NOT LIKE '%acktest%'
       AND m.id = (SELECT MIN(m2.id) FROM email_messages m2 WHERE m2.thread_id = m.thread_id)`,
  { replacements: { d: DAYS, b: BIZ } });
  const acctCache = new Map(); const ourCache = new Map(); const domCache = new Map();
  const byCode = {}; const send = []; const perAcct = {}; let total = 0;
  for (const m of rows) {
    total += 1;
    if (!acctCache.has(m.account_id)) {
      const acc = await EmailAccount.findByPk(m.account_id);
      acctCache.set(m.account_id, acc ? { acc, self: acc ? [...(await selfEmailsForAccount(acc))].map((x) => String(x).toLowerCase()) : [] } : null);
    }
    const a = acctCache.get(m.account_id);
    if (!a) { byCode.no_account = (byCode.no_account || 0) + 1; continue; }
    if (!ourCache.has(m.business_id)) ourCache.set(m.business_id, await AA.ourAddressesFor(m.business_id));
    if (!domCache.has(m.business_id)) domCache.set(m.business_id, ((await T.buildOwnAddressMatcher(m.business_id)).domains || []).map((x) => String(x).toLowerCase()));
    const h = parseJ(m.triage_headers) || {};
    const imp = parseJ(m.impersonation);
    const arrived = m.sent_at ? new Date(m.sent_at) : null;
    const facts = {
      accountId: m.account_id, businessId: m.business_id, autoAckEnabled: true, role: 'inbox', isBackfill: false, ownCopy: false, spammy: m.status === 'spam',
      isNew: true, triage: m.triage, status: m.status,
      impersonated: !!(imp && ((Array.isArray(imp.signals) && imp.signals.length) || (imp.level && imp.level !== 'none'))),
      fromEmail: String(m.from_email || '').toLowerCase(), replyToEmail: rtOf(h), returnPath: rpOf(h),
      toEmails: addrs(m.to_emails), ccEmails: addrs(m.cc_emails), selfEmails: a.self, ownDomains: domCache.get(m.business_id),
      ourAddresses: ourCache.get(m.business_id), headers: h, subject: m.subject || '', bodyText: String(m.body_text || '').slice(0, 4000),
      arrivedAt: arrived ? arrived.toISOString() : null,
    };
    const d = AA.decide(facts, { now: arrived ? new Date(arrived.getTime() + 60000) : new Date() });
    const code = d.ok ? 'WOULD_SEND' : d.code;
    byCode[code] = (byCode[code] || 0) + 1;
    if (d.ok) {
      send.push({ acct: m.account_id, to: facts.fromEmail, status: m.status, subject: String(m.subject || '').slice(0, 30), domain: facts.fromEmail.split('@')[1] });
      perAcct[m.account_id] = (perAcct[m.account_id] || 0) + 1;
    }
  }
  const uniq = new Set(send.map((x) => `${x.acct}|${x.to}`)).size;
  console.log(`[마른 실행] 최근 ${DAYS}일 · 스레드 첫 받은 메일 ${total}통${BIZ ? ` · ws ${BIZ}` : ''}`);
  console.log('이유 코드 분포:', JSON.stringify(Object.entries(byCode).sort((x, y) => y[1] - x[1])));
  console.log(`켰다면 나갔을 통수(빈도 전): ${send.length} · 같은 상대 24시간 1통을 적용하면 최대 ${uniq}`);
  console.log(`  그중 status=open ${send.filter((x) => x.status === 'open').length} · uncertain ${send.filter((x) => x.status === 'uncertain').length}`);
  console.log('메일함별:', JSON.stringify(perAcct));
  console.log('표본(최대 20 · 보낸 도메인 · 상태 · 제목 앞 30자):');
  for (const x of send.slice(-20)) console.log(`  - ${x.domain} · ${x.status} · ${x.subject}`);
  process.exit(0);
})().catch((e) => { console.error('FATAL', e.message); process.exit(1); });
