#!/usr/bin/env node
// 이미 저장된 PlanQ 인증 메일(로그인 코드·재설정·확인 링크) 내용을 지운다 — 2026-12-29. 메일 행은 남고 안내 글로 바뀐다.
//   node scripts/purge-stored-secret-mail.js           # 세기만(기본 · 쓰지 않는다 · 비밀은 출력하지 않는다)
//   node scripts/purge-stored-secret-mail.js --apply   # 지우기 — 운영은 Irene 승인 뒤에만
//   node scripts/purge-stored-secret-mail.js --apply --mail=1,2 --logs=3,4
//       # 승인받은 번호만 — 적은 번호가 **전부** 아직 대상일 때만 지운다(하나라도 다르면 아무것도 안 지우고 exit 3). 전부 이미 지웠으면 exit 0.
//   ★ 운영은 번호를 적어야 지운다 — 판정 규칙이 승인 때보다 넓게 잡아도 승인받지 않은 메일은 건드리지 않는다.
//   ★ 코드·링크는 되돌릴 수 없게 지워진다(원문은 원래 메일 앱에 그대로 있다). 여러 번 돌려도 같다.
require('dotenv').config({ quiet: true });
const { Op } = require('sequelize');
const fs = require('fs');

(async () => {
  const APPLY = process.argv.includes('--apply');
  const ids = (k) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3).split(',').map(Number) : null; };
  const ONLY = ids('mail'); const ONLY_LOGS = ids('logs');
  if (APPLY && process.env.NODE_ENV === 'production' && !(ONLY && ONLY_LOGS)) { console.error('❌ 운영은 승인받은 번호(--mail= --logs=)를 적어야 지운다'); process.exit(2); }
  if ([...(ONLY || []), ...(ONLY_LOGS || [])].some((n) => !Number.isInteger(n) || n <= 0)) { console.error('❌ 번호를 읽지 못했다'); process.exit(2); }
  const M = require('../models');
  const { sequelize } = require('../config/database');
  const S = require('../services/mailSecretRedact');
  const platform = [...require('../services/mailSentOrigin').platformAddresses()];
  if (!platform.length) { console.error('❌ SMTP_FROM·SMTP_USER 가 비어 있다 — 우리 메일을 알아볼 수 없다'); process.exit(2); }

  // 넓게 뽑고(우리가 보낸 것 ∪ 표식 ∪ 링크) 수신과 같은 판정(isSecretMail)으로 좁힌다
  const [cand] = await sequelize.query(`SELECT id FROM email_messages WHERE LOWER(from_email) IN (:p)
      OR JSON_UNQUOTE(JSON_EXTRACT(triage_headers,'$."x-planq-notice"')) IN (:t)
      OR body_html LIKE '%reset-password%' OR body_text LIKE '%reset-password%' OR body_html LIKE '%verify-email%' OR body_text LIKE '%verify-email%'`,
  { replacements: { p: platform, t: S.SECRET_TEMPLATES } });
  const out = { full: [], partial: [] };
  for (let i = 0; i < cand.length; i += 100) {
    const rows = await M.EmailMessage.findAll({ where: { id: { [Op.in]: cand.slice(i, i + 100).map((x) => x.id) } } });
    for (const m of rows) {
      if (m.triage_headers?.[S.MARK]) continue;
      const head = m.triage_headers?.['x-planq-notice'] ? `X-PlanQ-Notice: ${m.triage_headers['x-planq-notice']}\n` : '';
      const parsed = { subject: m.subject, html: m.body_html, text: m.body_text, attachments: [], from: { value: [{ address: m.from_email }] } };
      if (S.isSecretMail(parsed, head)) out.full.push(m);
      else if (S.LINK_RE.test(`${m.body_html || ''}\n${m.body_text || ''}`)) out.partial.push(m);
      S.LINK_RE.lastIndex = 0;
    }
  }
  let all = [...out.full, ...out.partial];
  const threads = await M.EmailThread.findAll({ where: { id: { [Op.in]: all.map((m) => m.thread_id) } }, attributes: ['id', 'account_id', 'business_id', 'subject', 'last_message_preview', 'ai_summary'] });
  const accs = new Map((await M.EmailAccount.findAll({ where: { id: { [Op.in]: threads.map((t) => t.account_id) } }, attributes: ['id', 'owner_user_id'], raw: true })).map((a) => [a.id, a]));
  const kind = (m) => (accs.get(threads.find((t) => t.id === m.thread_id)?.account_id)?.owner_user_id ? '개인' : '공용');
  let logs = await M.EmailLog.findAll({ where: { template: { [Op.in]: S.SECRET_TEMPLATES }, subject: { [Op.regexp]: '[0-9]{6}' } }, attributes: ['id', 'subject'] });
  console.log(`저장된 인증 메일 ${out.full.length}건(공용 ${out.full.filter((m) => kind(m) === '공용').length} · 개인 ${out.full.filter((m) => kind(m) === '개인').length}) · 링크만 든 전달 ${out.partial.length}건 · 제목에 코드가 남은 발송 기록 ${logs.length}건`);
  for (const m of all) console.log(`  메일 ${m.id} · ws ${m.business_id} · ${kind(m)} · ${m.source_folder} · ${new Date(m.sent_at).toISOString().slice(0, 10)}`);
  if (ONLY && ONLY_LOGS) {
    const more = [all.filter((m) => !ONLY.includes(m.id)).length, logs.filter((l) => !ONLY_LOGS.includes(l.id)).length];
    all = all.filter((m) => ONLY.includes(m.id)); logs = logs.filter((l) => ONLY_LOGS.includes(l.id));
    console.log(`승인받은 번호 — 메일 ${all.length}/${ONLY.length} · 발송 기록 ${logs.length}/${ONLY_LOGS.length} · 승인에 없어 그대로 둘 것 메일 ${more[0]} · 기록 ${more[1]}`);
    const doneMail = (await M.EmailMessage.findAll({ where: { id: { [Op.in]: ONLY } }, attributes: ['id', 'triage_headers'] })).filter((m) => m.triage_headers?.[S.MARK]).length;
    // 끊긴 뒤 다시 돌리면 이미 지운 것은 세고 남은 것만 이어서 한다
    const doneLogs = await M.EmailLog.count({ where: { id: { [Op.in]: ONLY_LOGS }, template: { [Op.in]: S.SECRET_TEMPLATES }, subject: { [Op.like]: '%••••••%' } } });
    if (!all.length && !logs.length && doneMail === ONLY.length && doneLogs === ONLY_LOGS.length) { console.log('이미 다 지웠다 — 할 것 없음'); process.exit(0); }
    if (all.length + doneMail !== ONLY.length || logs.length + doneLogs !== ONLY_LOGS.length) { console.error('❌ 승인 때와 다르다 — 아무것도 지우지 않았다'); process.exit(3); }
  }
  // 같은 스레드에 다른 메일이 있으면 스레드(제목·미리보기·요약)는 건드리지 않는다 — 그건 다른 대화의 내용이다(Fable 12-29)
  const mates = await M.EmailMessage.findAll({ where: { thread_id: { [Op.in]: threads.map((t) => t.id) } }, attributes: ['id', 'thread_id', 'triage_headers'] });
  const alone = (tid) => mates.filter((x) => x.thread_id === tid).every((x) => all.some((m) => m.id === x.id) || x.triage_headers?.[S.MARK]);
  if (!APPLY) { console.log('세기만 했다(쓰기 0). 지우려면 --apply'); process.exit(0); }

  const N = S.NOTE.verified;
  for (const m of all) {
    const full = out.full.includes(m);
    const th = threads.find((t) => t.id === m.thread_id);
    const atts = full ? await M.EmailAttachment.findAll({ where: { message_id: m.id } }) : [];
    await sequelize.transaction(async (transaction) => {
      const mark = { ...(m.triage_headers || {}), [S.MARK]: full ? 'verified' : 'partial' };
      await m.update(full
        ? { subject: N.subject, body_html: null, body_text: N.body, ai_summary: null, translations: null, faq_embedding: null, signature_read: null, triage_headers: mark }
        : { subject: S.maskText(m.subject, false), body_html: S.maskText(m.body_html, false), body_text: S.maskText(m.body_text, false), ai_summary: null, translations: null, faq_embedding: null, triage_headers: mark }, { transaction });
      if (th && alone(th.id)) await th.update({ last_message_preview: full ? N.body.split('\n')[0] : S.maskText(th.last_message_preview, false), subject: full ? N.subject : S.maskText(th.subject, false), ai_summary: null }, { transaction });
      for (const a of atts) await a.destroy({ transaction });
    });
    for (const a of atts) if (a.file_id && await M.EmailAttachment.count({ where: { file_id: a.file_id } }) === 0) {
      const f = await M.File.findByPk(a.file_id); if (f && f.file_path && /message\/rfc822|\.eml$/i.test(`${a.mime_type} ${a.filename}`)) { try { fs.unlinkSync(f.file_path); } catch { /* 외부 보관 */ } await f.destroy({ force: true }); }
    }
  }
  for (const l of logs) await l.update({ subject: l.subject.replace(/\d{6}/g, '••••••') });
  await require('../services/auditService').writeAudit({ action: 'mail.secret_purge', targetType: 'email_message', targetId: null, businessId: null, newValue: { messages: all.map((m) => m.id), logs: logs.length } });
  console.log(`지웠다 — 메일 ${all.length} · 발송 기록 제목 ${logs.length}`);
  process.exit(0);
})().catch((e) => { console.error('❌', e.message); process.exit(1); });
