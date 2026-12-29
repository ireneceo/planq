#!/usr/bin/env node
// 회사 메일은 멤버에게만 — 고객·나간 멤버에게는 공용 메일함이 «모든 멤버» 여도 닫힌다 (2026-12-28 · D118)
//   멤버를 고객으로 바꾼 뒤 «확인 필요» 에 회사 메일이 25건 떴다(운영 ws17). 판정이 «모든 멤버» 메일함에서 멤버인지 보지 않았다.
//   실행: cd dev-backend && node scripts/check-mail-members-only.js   (1회용 워크스페이스 — 끝나면 지운다 · 서버 3003 필요)
//   대조군: 고치기 전 코드로 돌리면 고객·나간 멤버 줄이 빨강이다.
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const M = require('../models');
const { withTempBiz } = require('./lib/tempBiz');
const { generateAccessToken } = require('../services/authTokens');
const { sequelize } = require('../config/database');
const API = process.env.API_BASE || 'http://127.0.0.1:3003';
let fail = 0; let n = 0;
const eq = (got, want, msg) => { n++; const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) fail++; console.log(`${ok ? '✓' : '✗'} ${msg} — ${JSON.stringify(got)}${ok ? '' : ` (기대 ${JSON.stringify(want)})`}`); };

(async () => {
  await withTempBiz(async (make, { owner }) => {
    const [m1, m2, cl] = await Promise.all(['member1', 'member2', 'client'].map((k) => M.User.findOne({ where: { email: `${k}@test.planq.kr` } })));
    const MV = require('../services/mailViewers');
    const b = await make({ plan: 'basic' });
    await M.BusinessMember.create({ business_id: b.id, user_id: m1.id, role: 'member' });
    await M.BusinessMember.create({ business_id: b.id, user_id: m2.id, role: 'member', removed_at: new Date() });   // 나간 멤버
    await M.Client.create({ business_id: b.id, user_id: cl.id, display_name: '고객', status: 'active' });
    const box = (over) => M.EmailAccount.create({ business_id: b.id, email: `t${Date.now()}${Math.random().toString(36).slice(2, 6)}@example.invalid`, imap_host: 'x.invalid', imap_username: 'x', imap_password_encrypted: 'x', smtp_host: 'x.invalid', smtp_username: 'x', smtp_password_encrypted: 'x', is_active: true, owner_user_id: null, viewer_mode: 'all', ...over });
    const all = await box();
    const list = await box({ viewer_mode: 'list' });
    await M.EmailAccountViewer.create({ business_id: b.id, email_account_id: list.id, user_id: m1.id });
    const own = await box({ owner_user_id: cl.id });   // 멤버일 때 붙인 개인 메일함이 남은 고객
    for (const a of [all, list, own]) {
      await M.EmailThread.create({ business_id: b.id, account_id: a.id, subject: '[확인용] 비밀 제목', from_email: 'a@example.invalid', status: 'open', reply_needed: true, reply_needed_at: new Date(), last_message_at: new Date(), last_message_preview: '비밀 본문' });
    }
    // 진행 프로젝트 3개 중 고객이 붙은 것은 1개
    const P = await Promise.all([1, 2, 3].map((i) => M.Project.create({ business_id: b.id, name: `[확인용] ${i}`, status: 'active', owner_user_id: owner.id })));
    const cRow = await M.Client.findOne({ where: { business_id: b.id, user_id: cl.id } });
    await M.ProjectClient.create({ project_id: P[0].id, client_id: cRow.id, contact_user_id: cl.id });
    const get = async (u, p) => {
      const r = await fetch(API + p, { headers: { Authorization: `Bearer ${generateAccessToken(u)}`, 'X-Workspace-Id': String(b.id) } });
      const text = await r.text(); let j = null; try { j = JSON.parse(text); } catch { /* 숫자만 */ }
      return { s: r.status, text, d: j && j.data };
    };
    const sql = async (u) => (await sequelize.query(`SELECT id FROM email_accounts WHERE business_id = :b AND ${MV.viewableAccountSql(':me', 'email_accounts')} ORDER BY id`, { replacements: { b: b.id, me: u.id }, type: sequelize.QueryTypes.SELECT })).map((r) => r.id);
    // [이름, 사람, 볼 수 있는 메일함, 확인 필요 메일 수, 메일 화면 상태]
    const T = [['대표', owner, [all.id], 1, 200], ['멤버(명단 안)', m1, [all.id, list.id], 2, 200], ['고객', cl, [own.id], 0, 403], ['나간 멤버', m2, [], 0, 403]];
    for (const [name, u, boxes, todo, st] of T) {
      eq((await MV.viewableAccountIds(b.id, u.id)).sort((x, y) => x - y), boxes, `${name}: 볼 수 있는 메일함`);
      eq(await sql(u), boxes, `${name}: SQL 판정도 같다`);
      eq(await MV.canViewAccount({ id: all.id, business_id: b.id, owner_user_id: null, viewer_mode: 'all' }, u.id), boxes.includes(all.id), `${name}: 한 메일함 판정`);
      if (name !== '나간 멤버') {
        const r = await get(u, `/api/dashboard/todo?business_id=${b.id}`);
        eq([r.s, (r.d.items || []).filter((i) => i.type === 'email').length, r.text.includes('비밀')], [200, todo, todo > 0], `${name}: 확인 필요 메일·글자`);
        const t = await get(u, `/api/dashboard/today-review?business_id=${b.id}`);
        eq([t.s, t.text.includes('비밀')], [200, todo > 0], `${name}: 오늘 리뷰에 메일`);
        eq(t.d.counts.projects_active, name === '고객' ? 1 : 3, `${name}: 오늘 리뷰 진행 프로젝트 수`);
      }
      eq((await get(u, `/api/businesses/${b.id}/email-threads`)).s, st, `${name}: 메일 목록`);
    }
    // 멤버일 때 받은 메일 알림은 멤버가 아니면 종 목록·숫자·다른 워크스페이스 숫자에서 빠진다. 다른 알림은 그대로 · 멤버는 그대로
    const { otherWorkspaceUnread } = require('../services/notificationOthers');
    for (const [name, u, want] of [['멤버', m1, 2], ['고객', cl, 1]]) {
      for (const [k, t] of [['mail', '비밀 알림'], ['task', '업무 알림']]) await M.Notification.create({ user_id: u.id, business_id: b.id, event_kind: k, title: t });
      const l = await get(u, `/api/notifications?business_id=${b.id}&limit=100`);
      const mineRows = (l.d || []).filter((r) => Number(r.business_id) === b.id);
      eq([l.s, mineRows.length, l.text.includes('비밀')], [200, want, want === 2], `${name}: 종 목록에 메일 알림`);
      eq(((await otherWorkspaceUnread(u.id, 0)).find((o) => o.business_id === b.id) || {}).unread, want, `${name}: 다른 워크스페이스에서 본 안 읽은 수`);
    }
    // 메일 첨부가 고객 프로젝트에 놓여도 «최근» 에 이름이 안 뜬다
    const thF = await M.EmailThread.findOne({ where: { account_id: all.id } });
    const f = await M.File.create({ business_id: b.id, project_id: P[0].id, uploader_id: owner.id, file_name: '비밀.pdf', file_path: '/x/비밀.pdf', file_size: 99999, mime_type: 'application/pdf', storage_provider: 'planq', visibility: 'L3' });
    const msg = await M.EmailMessage.create({ thread_id: thF.id, business_id: b.id, direction: 'inbound', message_id: `<${Date.now()}@example.invalid>`, from_email: 'a@example.invalid', to_emails: [], sent_at: new Date() });
    await M.EmailAttachment.create({ message_id: msg.id, file_id: f.id, filename: '비밀.pdf' });
    for (const [name, u, want] of [['대표', owner, true], ['고객', cl, false]]) {
      const r = await get(u, `/api/search/recent?business_id=${b.id}&limit=10`);
      eq([r.s, r.text.includes('비밀.pdf')], [200, want], `${name}: 최근 파일에 메일 첨부`);
    }
    // 메일에서 온 업무가 고객에게 지정되면 — 업무는 보이되 메일 제목·링크는 안 나간다
    const th = await M.EmailThread.findOne({ where: { account_id: all.id } });
    const task = await M.Task.create({ business_id: b.id, title: '[확인용] 업무', status: 'not_started', assignee_id: cl.id, created_by: owner.id, email_thread_id: th.id });
    const d = await get(cl, `/api/tasks/${task.id}/detail`);
    eq([d.s, d.text.includes('비밀')], [200, false], '고객: 메일에서 온 업무 상세에 메일 제목');
  });
  console.log(fail ? `FAIL ${fail}/${n}` : `PASS ${n}/${n}`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
