// 보관기간 정리(services/privacyRetention) 검사 — 개발 DB 에서만, 자기가 만든 행만 만지고 지운다. 사용: node scripts/check-privacy-retention.js
require('dotenv').config({ quiet: true });
if (process.env.NODE_ENV === 'production') { console.error('운영에서는 돌리지 않는다'); process.exit(1); }
const { sequelize } = require('../config/database');
const { runPrivacyRetention, applies } = require('../services/privacyRetention');

const DAY = 86400000;
const ago = (d) => new Date(Date.now() - d * DAY);
let fail = 0;
const ok = (n, c, x = '') => { if (!c) fail += 1; console.log(`${c ? 'PASS' : 'FAIL'} ${n} ${x}`); };
const ins = async (table, f) => {
  const row = { updated_at: f.created_at || new Date(), created_at: new Date(), ...f };
  const k = Object.keys(row);
  const [id] = await sequelize.query(`INSERT INTO ${table} (${k.map((c) => `\`${c}\``).join(',')}) VALUES (${k.map((c) => `:${c}`).join(',')})`, { replacements: row });
  return id;
};
const has = async (table, id) => (await sequelize.query(`SELECT * FROM ${table} WHERE id = ?`, { replacements: [id] }))[0][0];

(async () => {
  const made = { email_logs: [], push_logs: [], push_subscriptions: [], contact_inquiries: [], guest_links: [], feedback_items: [] };
  const add = async (t, f) => { const id = await ins(t, f); made[t].push(id); return id; };
  try {
    ok('시행일 전날은 안 지움 · 시행일부터 지움 · 멈춤 스위치', !applies(new Date('2027-01-17T14:59:59Z')) && applies(new Date('2027-01-17T15:00:00Z')));
    process.env.PRIVACY_PURGE_OFF = '1'; ok('PRIVACY_PURGE_OFF=1 이면 안 지움', !applies(new Date('2028-01-01'))); delete process.env.PRIVACY_PURGE_OFF;
    const [[u]] = await sequelize.query('SELECT id FROM users ORDER BY id LIMIT 1');
    const mail = (template, d) => add('email_logs', { to_email: 'retention@test.planq.kr', subject: '[확인용] retention', status: 'sent', template, created_at: ago(d), retry_count: 0 });
    const gone = { m181: await mail('unread_escalation', 181), mNull: await mail(null, 181), ev6y: await mail('invoice', 365 * 6) };
    const kept = { m179: await mail('unread_escalation', 179) };
    for (const t of ['invoice', 'receipt_issued', 'signature_request', 'signature_otp', 'terms_notice_1_3', 'policy_notice_2026_10', 'mailbox_notice_2026_12', 'welcome_back', 'plan_renewal_overdue', 'notify:tax_invoice', 'notify:trial_pre_bill']) kept[t] = await mail(t, 400);
    const pl = (d) => add('push_logs', { user_id: u.id, status: 'sent', created_at: ago(d) });
    const p91 = await pl(91); const p89 = await pl(89);
    const sub = (n, expired) => add('push_subscriptions', { user_id: u.id, kind: 'webpush', endpoint: `https://retention.test/${Date.now()}-${n}`, expired_at: expired, last_used_at: ago(400) });
    const s91 = await sub(1, ago(91)); const s89 = await sub(2, ago(89)); const sLive = await sub(3, null);
    const inq = (d) => add('contact_inquiries', { kind: 'general', from_name: '[확인용]', from_email: 'retention@test.planq.kr', message: 'x', status: 'resolved', created_at: ago(d) });
    const i366 = await inq(366); const i364 = await inq(364); const iReply = await inq(366);
    await ins('contact_inquiry_replies', { inquiry_id: iReply, to_email: 'a@test.planq.kr', subject: 's', body: 'b', status: 'sent', created_at: ago(10) });
    await ins('contact_inquiry_replies', { inquiry_id: i366, to_email: 'a@test.planq.kr', subject: 's', body: 'b', status: 'sent', created_at: ago(366) });
    // 게스트 링크·피드백은 필수 칸이 많다 — 있는 행을 베껴 만든다
    const clone = async (t, over) => {
      const [[src]] = await sequelize.query(`SELECT * FROM ${t} ORDER BY id DESC LIMIT 1`);
      if (!src) return null;
      const f = {}; for (const [k, v] of Object.entries(src)) if (k !== 'id') f[k] = v && typeof v === 'object' && !(v instanceof Date) ? JSON.stringify(v) : v;
      return add(t, { ...f, ...over });
    };
    const gl = (n, o) => clone('guest_links', { token_hash: require('crypto').randomBytes(32).toString('hex'), last_used_ip: '203.0.113.9', revoked_at: null, expires_at: ago(-5), ...o });
    const gLive = await gl(1, {}); const gExp = await gl(2, { expires_at: ago(1) }); const gRev = await gl(3, { revoked_at: ago(1) });
    const fb = (o) => clone('feedback_items', { user_agent: 'ua-test', ...o });
    const fOpen = await fb({ status: 'pending', responded_at: ago(200) }); const f91 = await fb({ status: 'done', responded_at: ago(91) }); const f89 = await fb({ status: 'done', responded_at: ago(89) });

    const scope = { mail: made.email_logs, mail_evidence: made.email_logs, push_log: made.push_logs, push_sub: made.push_subscriptions, inquiry: made.contact_inquiries, guest_ip: made.guest_links, feedback_ua: made.feedback_items };
    const rep = await runPrivacyRetention({ apply: false, scope });
    ok('세기만 하면 그대로', !!(await has('email_logs', gone.m181)) && !Object.keys(rep.done).length, JSON.stringify(rep.found));
    const res = await runPrivacyRetention({ apply: true, scope });
    ok('지운 수 = 센 수', JSON.stringify(Object.entries(rep.found).filter(([, n]) => n)) === JSON.stringify(Object.entries(res.done)), JSON.stringify(res.done));
    for (const [k, id] of Object.entries(gone)) ok(`메일 지움 ${k}`, !(await has('email_logs', id)));
    for (const [k, id] of Object.entries(kept)) ok(`메일 남김 ${k}`, !!(await has('email_logs', id)));
    ok('푸시 기록 91 지움 · 89 남김', !(await has('push_logs', p91)) && !!(await has('push_logs', p89)));
    ok('푸시 구독 끝난 91 지움 · 89·산 것 남김', !(await has('push_subscriptions', s91)) && !!(await has('push_subscriptions', s89)) && !!(await has('push_subscriptions', sLive)));
    const [[rp]] = await sequelize.query('SELECT COUNT(*) n FROM contact_inquiry_replies WHERE inquiry_id = ?', { replacements: [i366] });
    ok('문의 1년 지움(답글 포함) · 364일·최근 답글 있는 것 남김', !(await has('contact_inquiries', i366)) && !Number(rp.n) && !!(await has('contact_inquiries', i364)) && !!(await has('contact_inquiries', iReply)));
    ok('게스트 IP 끝난 링크만 비움', (await has('guest_links', gLive)).last_used_ip && !(await has('guest_links', gExp)).last_used_ip && !(await has('guest_links', gRev)).last_used_ip);
    ok('피드백 기기 정보 처리 91일만 비움', (await has('feedback_items', fOpen)).user_agent && !(await has('feedback_items', f91)).user_agent && (await has('feedback_items', f89)).user_agent);
    const all = await runPrivacyRetention({ apply: false });
    ok('전체 세기가 돈다', Object.keys(all.found).length === 7, JSON.stringify(all.found));
  } finally {
    for (const [t, ids] of Object.entries(made)) if (ids.length) await sequelize.query(`DELETE FROM ${t} WHERE id IN (:ids)`, { replacements: { ids: ids.filter(Boolean) } });
  }
  console.log(fail ? `실패 ${fail}` : '모두 통과');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
