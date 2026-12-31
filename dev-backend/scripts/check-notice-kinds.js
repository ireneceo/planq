#!/usr/bin/env node
// 알림 피로 2단계 회귀 — 종류×채널 · 잠금 칸 · 백필 · 중요 공지 · 안내방 스위치 · PlanQ 푸시 상한 (docs/NOTICE_FATIGUE_DESIGN.md §2.6 · D54~D56)
//   dev DB + 실제 HTTP(3003) + 실제 notify()(푸시·메일 보내는 함수만 가로채 센다). 1회용 워크스페이스를 만들고 끝나면 지운다.
//   실행: cd dev-backend && node scripts/check-notice-kinds.js
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env'), quiet: true });
const M = require('../models');
const { sequelize } = require('../config/database');
const { withTempBiz } = require('./lib/tempBiz');
const { generateAccessToken } = require('../services/authTokens');
const BASE = process.env.API_BASE || 'http://127.0.0.1:3003';
if (process.env.NODE_ENV === 'production') { console.error('개발서버에서만'); process.exit(2); }

const sent = { push: [], mail: [], digest: [] };
require('../services/push_service').sendPushToUser = async (uid, p) => { sent.push.push({ uid, title: p.title }); return { sent: 1 }; };
const mailer = require('../services/emailService');
mailer.sendNotificationEmail = async (a) => { sent.mail.push(a); return true; };
mailer.sendUnreadNotificationEmail = async (a) => { sent.digest.push(a); return true; };
const { notify } = require('../routes/notifications');
const prefs = require('../services/notificationPrefs');
const cap = require('../services/planqPushCap');
const support = require('../services/supportRoom');
const release = require('../services/notifyWorkHoursRelease');
const cron = require('../services/unreadEscalationCron');
cap.quietNow = async () => false;   // 기본은 낮 — 밤 줄에서만 바꾼다

let pass = 0; let fail = 0;
const ok = (n, c, x) => { if (c) pass += 1; else fail += 1; console.log(`${c ? '  ✅' : '  ❌'} ${n}${!c && x !== undefined ? ` ${JSON.stringify(x)}` : ''}`); };
const q = async (sql, r) => (await sequelize.query(sql, { replacements: r }))[0];
async function api(u, m, p, b) {
  const r = await fetch(BASE + p, { method: m, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${generateAccessToken(u)}` }, body: b ? JSON.stringify(b) : undefined });
  return { s: r.status, j: await r.json().catch(() => null) };
}

withTempBiz(async (make) => {
  // 받는 사람은 새로 만든다 — 시험 계정에 남은 근무시간 설정·상한 기록에 흔들리지 않게(끝에 지운다)
  const member = await M.User.create({ email: `notice-kinds-${Date.now()}@test.planq.kr`, password_hash: 'x', name: '[확인용] 알림', status: 'active', language: 'ko', email_verified_at: new Date() });
  // 대표도 새로 만든다 — 공지 한도(사람당 분 5)가 앞선 실행과 섞이면 429 로 헛빨강
  const owner = await M.User.create({ email: `notice-kinds-o-${Date.now()}@test.planq.kr`, password_hash: 'x', name: '[확인용] 대표', status: 'active', language: 'ko', email_verified_at: new Date() });
  const outsider = await M.User.findOne({ where: { email: 'client@test.planq.kr' } });
  const biz = await make({ owner_id: owner.id }); const B = biz.id; const U = member.id;
  await M.BusinessMember.create({ business_id: B, user_id: U, role: 'member' });
  await M.BusinessMember.create({ business_id: B, user_id: owner.id, role: 'owner' });
  const setPref = (kind, channel, enabled) => api(member, 'PUT', '/api/notifications/prefs', { business_id: B, event_kind: kind, channel, enabled });
  const fire = async (kind, extra = {}) => {
    sent.push.length = 0; sent.mail.length = 0;
    const r = await notify({ userId: U, businessId: B, eventKind: kind, title: `[확인용] ${kind}`, body: 'x', link: '/dashboard', ...extra });
    return { inbox: r.inbox, push: sent.push.length, mail: sent.mail.length };
  };
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const convs = [];
  try {
    console.log('① 기본값');
    let g = (await api(member, 'GET', `/api/notifications/prefs?business_id=${B}`)).j.data;
    ok('공지 메일은 처음부터 꺼짐 · 푸시·종 켜짐', eq(['inbox', 'push', 'email'].map((c) => g.matrix.workspace_notice[c]), [true, true, false]), g.matrix.workspace_notice);
    ok('응답에 못 끄는 칸(공지·결제·시스템)', eq(g.locked, { payment: ['inbox', 'chat', 'email'], subscription: ['inbox', 'chat', 'email'], trial: ['inbox', 'chat', 'email'], system: ['inbox', 'chat'], workspace_notice: ['inbox', 'chat'] }), g.locked);
    ok('광고(planq_promo)는 어느 길도 없다', eq(await fire('planq_promo'), { inbox: false, push: 0, mail: 0 }));

    console.log('② 종류×채널 — 끄면 그 길만 0, 앱 안은 남는다');
    for (const [kind, expOn] of [['workspace_notice', { inbox: true, push: 1, mail: 0 }], ['planq_support', { inbox: true, push: 1, mail: 1 }], ['system', { inbox: true, push: 1, mail: 1 }], ['message', { inbox: true, push: 1, mail: 1 }]]) {
      const on = await fire(kind); ok(`${kind} 켜짐`, eq(on, expOn), on);
      ok(`${kind} 푸시·메일 끄기 저장`, (await setPref(kind, 'push', false)).s === 200 && (await setPref(kind, 'email', false)).s === 200);
      const off = await fire(kind); ok(`${kind} 끈 뒤 푸시·메일 0 · 종 남음`, eq(off, { inbox: true, push: 0, mail: 0 }), off);
    }
    const dr = await fire('digest_report'); ok('digest_report 는 앱 안만', eq(dr, { inbox: true, push: 0, mail: 0 }), dr);
    ok('digest_report 메일 칸은 켤 수 없다', (await setPref('digest_report', 'email', true)).j.message === 'channel_not_supported');

    console.log('③ 못 끄는 칸 — API 로 꺼도 거절 · 행이 꺼져 있어도 발송');
    for (const [k, c] of [['workspace_notice', 'inbox'], ['subscription', 'email'], ['trial', 'inbox'], ['payment', 'email'], ['system', 'inbox']]) {
      const r = await setPref(k, c, false); ok(`${k}.${c} 끄기 → channel_locked`, r.s === 400 && r.j.message === 'channel_locked', r);
    }
    for (const k of ['subscription', 'payment', 'trial']) await M.NotificationPref.bulkCreate(['inbox', 'email'].map((channel) => ({ user_id: U, business_id: B, event_kind: k, channel, enabled: false })));
    for (const k of ['subscription', 'payment', 'trial']) { const r = await fire(k); ok(`${k} — DB 행이 꺼짐이어도 종·메일 나감`, r.inbox && r.mail === 1, r); }
    const keep = prefs.LOCKED.subscription; prefs.LOCKED.subscription = [];   // 양성 대조군 — 잠금을 빼면 정말 안 가야 위 판정이 뜻이 있다
    const broken = await fire('subscription'); prefs.LOCKED.subscription = keep;
    ok('(대조) 잠금을 빼면 종·메일이 0 이 된다', !broken.inbox && broken.mail === 0, broken);
    ok('계정·결제 푸시는 끌 수 있고 한 줄이 셋을 대표', (await setPref('subscription', 'push', false)).s === 200 && (await fire('trial')).push === 0 && (await fire('payment')).push === 0);
    const bulk = await api(member, 'PUT', '/api/notifications/prefs/bulk', { business_id: B, channel: 'inbox', enabled: false });
    ok('«종 모두 끄기» 뒤에도 못 끄는 칸은 켜짐', bulk.s === 200 && bulk.j.data.matrix.workspace_notice.inbox && bulk.j.data.matrix.trial.inbox && !bulk.j.data.matrix.task.inbox);
    ok('업무는 실제로 종이 꺼졌다(음성 대조)', (await fire('task', { skipChannels: ['push', 'email'] })).inbox === false);
    await api(member, 'PUT', '/api/notifications/prefs/bulk', { business_id: B, channel: 'inbox', enabled: true });
    await api(member, 'PUT', '/api/notifications/prefs/bulk', { business_id: B, channel: 'push', enabled: true });
    await api(member, 'PUT', '/api/notifications/prefs/bulk', { business_id: B, channel: 'email', enabled: true });

    console.log('④ 5분 안 읽음 메일 — 공지는 메일을 켠 사람만 · 문의 답은 두 번 가지 않는다');
    const row = (event_kind, entity_type) => ({ event_kind, entity_type });
    const all = [row('workspace_notice', 'conversation'), row('planq_support', 'conversation'), row('planq_support', 'feedback_item'), row('message', 'conversation')];
    ok('메일을 켰으면 공지도 재알림 대상', eq((await cron.selectEscalatable(U, B, all)).map((r) => r.event_kind + r.entity_type), ['workspace_noticeconversation', 'planq_supportconversation', 'messageconversation']));
    await q("DELETE FROM notification_prefs WHERE business_id=? AND user_id=? AND event_kind='workspace_notice'", [B, U]);
    ok('기본값이면 공지는 빠진다', eq((await cron.selectEscalatable(U, B, all)).map((r) => r.event_kind), ['planq_support', 'message']));
    ok('공지 본문은 메일에 싣지 않는다', !JSON.stringify(cron.toMailItems([{ event_kind: 'workspace_notice', title: 't', body: '비밀본문', link: '/x' }])).includes('비밀본문'));

    console.log('⑤ 대표 «중요» 공지 — 7일 2번 · 푸시 끔을 넘음');
    const post = (u, important) => api(u, 'POST', `/api/team-channel/${B}/announcements`, { title: '[확인용] 공지', body: '내용', important });
    const tc = await api(owner, 'GET', `/api/team-channel/${B}`); convs.push(tc.j.data.conversation_id);
    ok('대표에게 남은 횟수 2 · 멤버에게는 칸 없음', tc.j.data.important_left === 2 && (await api(member, 'GET', `/api/team-channel/${B}`)).j.data.important_left === undefined, tc.j.data);
    const two = await Promise.all([post(owner, true), post(owner, true), post(owner, true)]);   // 동시에 셋
    ok('동시에 셋을 올려도 중요는 둘', two.filter((r) => r.s === 201 && r.j.data.important).length === 2 && two.every((r) => r.s === 201), two.map((r) => [r.s, r.j && r.j.data && r.j.data.important]));
    await q('UPDATE messages SET is_deleted=1 WHERE conversation_id=?', [convs[0]]);
    ok('지우고 다시 올려도 보통 공지', (await post(owner, true)).j.data.important === false);
    ok('일반 멤버는 공지를 못 올린다', (await post(member, true)).s === 403);
    await M.BusinessMember.update({ role: 'admin' }, { where: { business_id: B, user_id: U } });
    await q("UPDATE messages SET created_at=DATE_SUB(NOW(), INTERVAL 8 DAY) WHERE conversation_id=?", [convs[0]]);
    ok('8일이 지나면 다시 2번', (await api(owner, 'GET', `/api/team-channel/${B}`)).j.data.important_left === 2);
    const adm = await post(member, true); ok('관리자는 올리되 중요는 못 붙인다', adm.s === 201 && adm.j.data.important === false, adm);
    await M.BusinessMember.update({ role: 'member' }, { where: { business_id: B, user_id: U } });
    const fp = await q("SELECT event_kind, force_push, title FROM notifications WHERE business_id=? AND user_id=? AND event_kind='workspace_notice' AND entity_id=? ORDER BY id", [B, U, convs[0]]);
    ok('공지 알림이 새 종류로 · 중요 두 건만 force_push', fp.filter((r) => r.force_push).length === 2 && fp.length === 4, fp);
    await setPref('workspace_notice', 'push', false);
    ok('푸시를 꺼도 중요 공지는 푸시 · 메일은 그대로 없음', eq(await fire('workspace_notice', { forcePush: true, skipChannels: ['email'] }), { inbox: true, push: 1, mail: 0 }));
    ok('푸시를 끄면 보통 공지는 푸시 0', (await fire('workspace_notice', { skipChannels: ['email'] })).push === 0);

    console.log('⑥ 안내방 — 알림 끄기 · 기능 안내 한 스위치');
    const guideOff = async () => (await q('SELECT nudges_off_at FROM support_rooms WHERE business_id=? AND user_id=?', [B, U]))[0]?.nudges_off_at;
    ok('방이 없을 때 설정에서 «기능 안내» 끄기', (await setPref('planq_guide', 'inbox', false)).s === 200);
    let sr = (await api(member, 'GET', `/api/support-room?business_id=${B}`)).j.data; convs.push(sr.conversation_id);
    ok('방이 생기면 꺼진 채 · 첫 말 걸기 없음', sr.tour_off === true && !!(await guideOff()) && !(await q("SELECT id FROM messages WHERE conversation_id=? AND meta LIKE '%tour_intro%'", [sr.conversation_id])).length, sr);
    ok('일괄 안내는 꺼진 사람에게 안 쓴다', (await support.postOnceNotice(B, U, Object.keys(support.NOTICE_TEXT.ko)[0])) === 'off');
    await api(member, 'POST', '/api/support-room/tour', { business_id: B, off: false });
    ok('안내방에서 켜면 설정 화면도 켜짐', (await api(member, 'GET', `/api/notifications/prefs?business_id=${B}`)).j.data.matrix.planq_guide.inbox === true && !(await guideOff()));
    await setPref('planq_guide', 'inbox', false); ok('설정에서 끄면 안내방도 꺼짐', !!(await guideOff()));
    const nf = await api(member, 'POST', '/api/support-room/notify', { business_id: B, off: true });
    g = (await api(member, 'GET', `/api/notifications/prefs?business_id=${B}`)).j.data.matrix.planq_support;
    ok('안내방 [알림 끄기] = 설정의 PlanQ 팀 줄(종은 남음)', nf.s === 200 && !g.push && !g.email && !g.chat && g.inbox, g);
    ok('GET 도 notify_off', (await api(member, 'GET', `/api/support-room?business_id=${B}`)).j.data.notify_off === true);
    ok('남(고객)은 403', (await api(outsider, 'POST', '/api/support-room/notify', { business_id: B, off: true })).s === 403);
    await api(member, 'POST', '/api/support-room/notify', { business_id: B, off: false });

    console.log('⑦ PlanQ 가 먼저 거는 푸시 상한 — 하루 1 · 주 2 · 밤');
    const admin = await M.User.findOne({ where: { email: 'admin@test.planq.kr' } });
    const staff = async (extra = {}) => { sent.push.length = 0; sent.mail.length = 0; await support.postStaffMessage({ businessId: B, userId: U, adminUser: admin, content: '[확인용] 안녕하세요', io: null, ...extra }); return sent.push.length; };
    const last = async () => (await q("SELECT * FROM notifications WHERE business_id=? AND user_id=? AND event_kind='planq_support' ORDER BY id DESC LIMIT 1", [B, U]))[0];
    const back = (h) => q('UPDATE planq_push_caps SET last_at=DATE_SUB(last_at, INTERVAL ? HOUR), prev_at=DATE_SUB(prev_at, INTERVAL ? HOUR) WHERE user_id=?', [h, h, U]);
    ok('묻지 않은 사람에게 첫 푸시', (await staff()) === 1);
    ok('같은 날 두 번째 푸시는 막힘', (await staff()) === 0);
    let r1 = await last(); ok('푸시가 막혀도 종에 남고 5분 메일 대상이다(D76 — 사람이 쓴 1:1 글)', !!r1 && !r1.email_escalated_at && !r1.held_at && !sent.mail.length, r1 && [r1.email_escalated_at, r1.held_at]);
    ok('막은 기록이 남는다(planq_cap)', (await q("SELECT id FROM push_logs WHERE user_id=? AND error_message='planq_cap' AND created_at > DATE_SUB(NOW(), INTERVAL 1 MINUTE)", [U])).length > 0);
    ok('안내·소식 종류는 5분 메일도 없음', !!(await (async () => { await setPref('planq_guide', 'inbox', true); await fire('planq_guide'); return (await q("SELECT email_escalated_at e FROM notifications WHERE user_id=? AND event_kind='planq_guide' ORDER BY id DESC LIMIT 1", [U]))[0]; })())?.e);
    ok('광고 종류는 «중요» 표시를 붙여도 푸시 0', (await fire('planq_promo', { forcePush: true })).push === 0);
    await back(25); ok('다음 날 두 번째', (await staff()) === 1);
    await back(25); ok('같은 주 세 번째는 막힘', (await staff()) === 0);
    await back(24 * 6); ok('첫 번째가 7일 지나면 다시', (await staff()) === 1);
    ok('업무 알림은 상한과 무관', (await fire('task')).push === 1 && (await fire('task')).push === 1);
    await M.Message.create({ conversation_id: sr.conversation_id, sender_id: U, content: '[확인용] 질문', kind: 'text' });
    ok('내가 물은 것의 답은 상한과 무관(두 번 다 감)', (await staff()) === 1 && (await staff()) === 1);
    r1 = await last(); ok('답은 5분 재알림 대상으로 남는다', !r1.email_escalated_at);
    ok('팔로업 규칙 글은 물은 사람에게도 상한', (await staff({ ruleKey: 'x' })) === 0);
    await q('DELETE FROM planq_push_caps WHERE user_id=?', [U]);
    const race = await Promise.all([1, 2, 3, 4].map(() => cap.claim(U))); ok('동시에 넷이어도 하나만', race.filter(Boolean).length === 1, race);
    await q('DELETE FROM planq_push_caps WHERE user_id=?', [U]);
    cap.quietNow = async () => true;
    ok('밤에는 바로 안 간다', (await staff({ ruleKey: 'x' })) === 0); r1 = await last();
    ok('잡아 둔다(held)', !!r1.held_at && !r1.released_at);
    sent.push.length = 0; await release.runOnce(); ok('밤에는 풀지도 않는다', sent.push.filter((p) => p.uid === U).length === 0 && !(await last()).released_at);
    await q('UPDATE planq_push_caps SET last_at=DATE_SUB(last_at, INTERVAL 10 HOUR) WHERE user_id=?', [U]);
    cap.quietNow = async () => false; sent.digest.length = 0; await release.runOnce();
    ok('아침에 한 번 푼다 · 안 읽은 사람 글은 메일 한 통(D76)', sent.push.filter((p) => p.uid === U).length === 1 && sent.digest.length === 1 && !!(await last()).released_at, sent);
    ok('상한 시각은 실제로 나간 때로', (await q('SELECT TIMESTAMPDIFF(MINUTE, last_at, NOW()) d FROM planq_push_caps WHERE user_id=?', [U]))[0].d < 2);
    // 근무 밖 + 푸시 끔 + 중요 공지 → 풀 때 나간다
    await setPref('workspace_notice', 'push', false);
    const mk = (force_push) => M.Notification.create({ user_id: U, business_id: B, event_kind: 'workspace_notice', title: '[확인용]', held_at: new Date(), force_push });
    await mk(false); sent.push.length = 0; await release.runOnce(); ok('푸시 끈 보통 공지 — 풀 때도 0', sent.push.filter((p) => p.uid === U).length === 0);
    await mk(true); sent.push.length = 0; await release.runOnce(); ok('중요 공지 — 풀 때 나간다', sent.push.filter((p) => p.uid === U).length === 1);

    console.log('⑧ 새 소식 숫자');
    const seen = (await q('SELECT whats_new_seen_at s FROM users WHERE id=?', [U]))[0].s;
    await q('UPDATE users SET whats_new_seen_at=NULL WHERE id=?', [U]);
    const n1 = (await api(member, 'GET', `/api/whats-new?business_id=${B}`)).j.data; await setPref('planq_news', 'inbox', false);
    const n2 = (await api(member, 'GET', `/api/whats-new?business_id=${B}`)).j.data; await q('UPDATE users SET whats_new_seen_at=? WHERE id=?', [seen, U]);
    ok('끄면 숫자만 0 · 목록·새 글 표시는 그대로', n1.unread_count > 0 && n2.unread_count === 0 && n2.items.filter((i) => i.is_new).length === n1.unread_count, [n1.unread_count, n2.unread_count]);

    console.log('⑨ 백필 — 끈 사람은 꺼진 채 · 두 번 돌려도 그대로');
    const { copyOff, copyGuideOff } = require('./migrate-notice-kinds');
    await q('DELETE FROM notification_prefs WHERE business_id=?', [B]);
    const pr = (user_id, event_kind, channel, enabled) => M.NotificationPref.create({ user_id, business_id: B, event_kind, channel, enabled });
    await pr(U, 'message', 'push', false); await pr(U, 'message', 'email', false); await pr(owner.id, 'message', 'push', true);
    await pr(U, 'system', 'inbox', false); await pr(U, 'payment', 'push', false); await pr(U, 'trial', 'email', false);
    await q('UPDATE support_rooms SET nudges_off_at=NOW() WHERE business_id=? AND user_id=?', [B, U]);
    const t = await sequelize.transaction();
    try {
      const src = [['workspace_notice', ['message'], ['push']], ['planq_support', ['message', 'feedback'], ['inbox', 'chat', 'push', 'email']], ['digest_report', ['system'], ['inbox', 'chat']], ['subscription', ['payment', 'trial'], ['push']]];
      for (const s of src) await copyOff(...s, t);
      await copyGuideOff(t);
      const get = async () => (await sequelize.query("SELECT user_id, event_kind k, channel c, enabled e FROM notification_prefs WHERE business_id=? AND (event_kind LIKE '%\\_%' OR event_kind='subscription') ORDER BY 1,2,3", { replacements: [B], transaction: t }))[0].map((x) => `${x.user_id === U ? 'm' : 'o'}:${x.k}:${x.c}:${x.e}`);
      const a = await get();
      ok('끈 사람만 옮겨진다 — 공지·PlanQ 팀·점검 결과·계정 결제·기능 안내', eq([...a].sort(), ['m:digest_report:inbox:0', 'm:planq_guide:inbox:0', 'm:planq_support:email:0', 'm:planq_support:push:0', 'm:subscription:push:0', 'm:workspace_notice:push:0']), a);
      await sequelize.query("UPDATE notification_prefs SET enabled=1 WHERE business_id=? AND event_kind='workspace_notice'", { replacements: [B], transaction: t });
      for (const s of src) await copyOff(...s, t);
      ok('다시 돌려도 사람이 켠 값을 덮지 않는다', (await get()).includes('m:workspace_notice:push:1'));
    } finally { await t.rollback(); }
    ok('실제로 공지 메일도 꺼진 채(기본값)', !(await prefs.isAllowed(U, B, 'workspace_notice', 'email')));
  } finally {
    if (convs.length) await q('DELETE FROM messages WHERE conversation_id IN (?)', [convs]);
    await q('DELETE FROM planq_push_caps WHERE user_id=?', [U]);
    for (const t of ['notifications', 'notification_prefs', 'push_logs', 'support_rooms', 'conversation_participants', 'business_members', 'audit_logs']) await q(`DELETE FROM ${t} WHERE user_id IN (?,?)`, [U, owner.id]);
    await q('UPDATE businesses SET owner_id=(SELECT id FROM users WHERE email=\'owner@test.planq.kr\') WHERE id=?', [B]);
    await q('DELETE FROM users WHERE id IN (?,?)', [U, owner.id]);
  }
}).catch((e) => { fail += 1; console.error('예외', e); }).then(() => { console.log(`\n결과 ${pass} 통과 / ${fail} 실패`); process.exit(fail ? 1 : 0); });
