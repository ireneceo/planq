#!/usr/bin/env node
// 안내방 «기능 안내» 회귀 — 실제 HTTP(3003) + dev DB (docs/GUIDE_ROOM_FEATURE_TOUR_DESIGN.md §6 · Fable DESIGN-FIX 검증 항목)
// 시험 계정(owner·member1·client·admin, ws 6) — dev-login 서명 코드. ws 6 은 오래된 워크스페이스라 «새로 온» 조건을 시험 동안만
//   만든다(대표/멤버 합류일을 오늘로 · 2026-12-15 사람마다 안내방 — docs/GUIDE_ROOM_PER_USER_DESIGN.md) — 끝에 원래 값으로 되돌린다. 안내방에 쓴 Cue 글은 남긴다(확인할 곳에서 보인다).
// 사용: node scripts/check-feature-tour.js [--no-llm]   (--no-llm: «네» 답 시험을 건너뛴다 — LLM 비용 0)
require('dotenv').config({ quiet: true });
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Op } = require('sequelize');
const M = require('../models');
const { sequelize } = require('../config/database');
const { HIGHLIGHTS, MENU_TIPS } = require('../config/featureHighlights');

const BASE = process.env.API_BASE || 'http://127.0.0.1:3003';
const WS = 6;
const NO_LLM = process.argv.includes('--no-llm');
let fail = 0; let pass = 0;
function check(name, ok, detail) {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
  if (ok) pass += 1; else fail += 1;
}
function devCode(as, ws) {
  const S = process.env.DEV_LOGIN_SECRET;
  const b64u = (b) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const payload = b64u(JSON.stringify({ as, scope: ws ? { ws } : {}, exp: Date.now() + 60000, n: crypto.randomBytes(8).toString('hex'), next: '/' }));
  return `v1.${payload}.${b64u(crypto.createHmac('sha256', S).update(payload).digest())}`;
}
async function api(tok, m, p, b) {
  const r = await fetch(BASE + p, {
    method: m,
    headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: `Bearer ${tok}` } : {}) },
    body: b ? JSON.stringify(b) : undefined,
  });
  return [r.status, await r.json().catch(() => null)];
}
async function login(as, ws) {
  const [s, j] = await api(null, 'POST', '/api/auth/dev-login', { code: devCode(as, ws) });
  if (s !== 200) throw new Error(`dev-login ${as} ${s} ${JSON.stringify(j)}`);
  const d = j.data;
  return { tok: d.access_token || d.accessToken || d.token, id: Number((d.user || d.userData || {}).id) };
}
const seen = (u, menu) => api(u.tok, 'POST', '/api/support-room/seen', { business_id: WS, menu });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const HOURS = (h) => new Date(Date.now() - h * 3600 * 1000);

(async () => {
  // ── 0. 목록 정합(정적) — 서버 자랑 목록 ⊂ 랜딩 디테일 · 메뉴 키 = 화면 경로 표 · 위키 글 존재
  const FE = path.join(__dirname, '../../dev-frontend/src');
  const details = fs.readFileSync(path.join(FE, 'components/Landing/details.ts'), 'utf8');
  const detailIds = new Set([...details.matchAll(/id: '([A-Za-z]+)'/g)].map((m) => m[1]));
  const missing = HIGHLIGHTS.filter((h) => !h.appOnly && !detailIds.has(h.key)).map((h) => h.key);
  check('서버 자랑 목록 key 가 전부 랜딩 디테일 id(앱 전용 표시 빼고)', missing.length === 0, missing.join(',') || `${HIGHLIGHTS.length}개`);
  const home = (details.match(/HOME_DETAIL_IDS = \[([\s\S]*?)\]/) || [])[1] || '';
  const homeIds = [...home.matchAll(/'([A-Za-z]+)'/g)].map((m) => m[1]);
  check('홈 자랑 12장이 전부 서버 목록에 있다', homeIds.length === 12 && homeIds.every((id) => HIGHLIGHTS.some((h) => h.key === id)), homeIds.join(','));
  const reporter = fs.readFileSync(path.join(FE, 'components/Common/FeatureTourReporter.tsx'), 'utf8');
  const feMenus = new Set([...reporter.matchAll(/\['\/[^']*', '([a-z]+)'\]/g)].map((m) => m[1]));
  const beMenus = new Set(Object.keys(MENU_TIPS));
  check('화면 경로 표 메뉴 키 = 서버 MENU_TIPS', feMenus.size === beMenus.size && [...feMenus].every((k) => beMenus.has(k)), `화면 ${[...feMenus]} · 서버 ${[...beMenus]}`);
  const slugs = [...new Set(HIGHLIGHTS.map((h) => h.wiki).concat(['planq-highlights', 'urgent-request']))];
  const arts = await M.HelpArticle.findAll({ where: { slug: slugs, is_published: true }, attributes: ['slug'], raw: true });
  const noArt = slugs.filter((s) => !arts.some((a) => a.slug === s));
  check('자랑 목록 위키 글이 dev 에 다 있다', noArt.length === 0, noArt.join(',') || `${slugs.length}편`);

  const owner = await login('owner', WS);
  const member = await login('member', WS);
  const member2 = await login('member2', WS);
  const client = await login('client', WS);

  // ── 시험 준비 — «새로 온» 상태를 잠시 만든다(끝에 되돌림)
  //   ★ 2026-12-15 안내방은 사람마다 하나(docs/GUIDE_ROOM_PER_USER_DESIGN.md) — «새로 온» = 그 사람 합류일 30일.
  const biz = await M.Business.findByPk(WS, { attributes: ['id', 'created_at', 'cue_user_id'], raw: true });
  const bms = await M.BusinessMember.findAll({ where: { business_id: WS, user_id: [owner.id, member.id, member2.id], removed_at: null }, attributes: ['id', 'user_id', 'joined_at'], raw: true });
  const orig = { joined: new Map(bms.map((b) => [b.id, b.joined_at])) };
  const roomOf = (u) => M.SupportRoom.findOne({ where: { business_id: WS, user_id: u.id } });
  const origRooms = new Map();
  for (const u of [owner, member]) {
    const r = await roomOf(u);
    if (r) origRooms.set(u.id, { human: r.human_requested_at, muted: r.cue_muted_until, off: r.nudges_off_at });
  }
  console.log(`(되돌릴 값) 합류일 ${bms.map((b) => `${b.id}:${b.joined_at}`).join(' ')}`);
  const startedAt = new Date(Date.now() - 1000);
  const reset = { tour_intro_at: null, last_tip_at: null, tour_tips_sent: null, nudges_off_at: null, cue_muted_until: null, human_requested_at: null };
  try {
    await sequelize.query('UPDATE business_members SET joined_at = NOW() WHERE id IN (?)', { replacements: [bms.map((b) => b.id)] });
    for (const u of [owner, member]) { const r = await roomOf(u); if (r) await r.update(reset); }

    // ① 첫 말 걸기 — 대표가 네 창에서 동시에 열어도 1줄(차단 4)
    const g = await Promise.all([1, 2, 3, 4].map(() => api(owner.tok, 'GET', `/api/support-room?business_id=${WS}`)));
    check('대표 GET 200 ×4', g.every(([s]) => s === 200));
    let room = await roomOf(owner);
    const convId = room.conversation_id;
    // «하루가 지났다» — 하루 문을 열고, 2026-12-17 주 2줄·안 읽음 문(docs/NOTICE_FATIGUE_DESIGN.md §2.5-8)이 앞 시험의 팁에 막히지 않게
    //   이 방의 지난 팁을 8일 전으로 미루고 읽음 커서를 지금으로 둔다. 주·안 읽음 문은 ⑦-b 에서 따로 잰다.
    const nextDay = async (r, cid, uid) => {
      await r.update({ last_tip_at: HOURS(21) });
      await sequelize.query("UPDATE messages SET created_at = DATE_SUB(created_at, INTERVAL 8 DAY) WHERE conversation_id = ? AND is_ai = 1 AND JSON_EXTRACT(meta, '$.tour_tip') IS NOT NULL AND created_at > DATE_SUB(NOW(), INTERVAL 8 DAY)", { replacements: [cid] });
      await sequelize.query('UPDATE conversation_participants SET last_read_at = ? WHERE conversation_id = ? AND user_id = ?', { replacements: [new Date(), cid, uid] });
    };
    const tourMsgs = async (since, cid = convId) => M.Message.findAll({ where: { conversation_id: cid, created_at: { [Op.gte]: since }, is_ai: true }, attributes: ['id', 'content', 'meta'], order: [['id', 'ASC']] });
    const intros = (await tourMsgs(startedAt)).filter((m) => (m.meta || {}).support_notice === 'tour_intro');
    check('동시 4회 열기 → 첫 말 걸기 정확히 1줄', intros.length === 1, `${intros.length}줄`);
    check('첫 말 걸기에 두 질문(하는 일 · 자랑 기능)', intros[0] && /어떤 일을/.test(intros[0].content) && /«네»/.test(intros[0].content));
    check('응답에 tour_off=false · joined=true', g[0][1].data.tour_off === false && g[0][1].data.joined === true);

    // ①-b 사람마다 방 — 멤버는 자기 방(대표 방과 다른 대화방) · 참여자 = 자기 한 명
    const [sm, gm] = await api(member.tok, 'GET', `/api/support-room?business_id=${WS}`);
    const mRoom = await roomOf(member);
    const mConv = mRoom && mRoom.conversation_id;
    check('멤버 GET 200 · 자기 방(대표 방과 다름)', sm === 200 && gm.data.conversation_id === mConv && mConv !== convId, `${sm} 멤버 ${mConv} · 대표 ${convId}`);
    const partsOf = async (cid) => (await M.ConversationParticipant.findAll({ where: { conversation_id: cid }, attributes: ['user_id'], raw: true })).map((p) => Number(p.user_id));
    const pOwner = await partsOf(convId); const pMember = await partsOf(mConv);
    check('대표 방 참여자 = 대표 한 명', pOwner.length === 1 && pOwner[0] === owner.id, JSON.stringify(pOwner));
    check('멤버 방 참여자 = 멤버 한 명', pMember.length === 1 && pMember[0] === member.id, JSON.stringify(pMember));
    const mIntros = (await tourMsgs(startedAt, mConv)).filter((m) => (m.meta || {}).support_notice === 'tour_intro');
    check('멤버도 자기 방에 첫 말 걸기 1줄(나중에 온 사람도 받는다)', mIntros.length === 1, `${mIntros.length}줄`);

    // ①-c 대표는 멤버 안내방을 어느 길로도 못 연다(본인 + PlanQ 팀만) · 음성 대조: 멤버 자신은 연다
    const [sr1] = await api(owner.tok, 'GET', `/api/projects/conversations/${mConv}/messages`);
    check('대표 → 멤버 안내방 메시지 읽기 막힘', sr1 === 403 || sr1 === 404, `status ${sr1}`);
    const [sr1b] = await api(member.tok, 'GET', `/api/projects/conversations/${mConv}/messages`);
    check('양성 대조: 멤버 본인은 자기 방 읽기 200', sr1b === 200, `status ${sr1b}`);
    const [sr2] = await api(owner.tok, 'POST', `/api/projects/conversations/${mConv}/messages`, { content: '[확인용] 남의 안내방에 쓰기' });
    check('대표 → 멤버 안내방 쓰기 막힘', sr2 === 403 || sr2 === 404, `status ${sr2}`);
    const [sr3] = await api(owner.tok, 'POST', `/api/conversations/${WS}/${mConv}/participants`, { user_id: owner.id });
    check('대표가 자기를 멤버 안내방 참여자로 넣기 막힘', sr3 === 404 || sr3 === 409, `status ${sr3}`);
    const [sr3b] = await api(member.tok, 'POST', `/api/conversations/${WS}/${mConv}/participants`, { user_id: owner.id });
    check('멤버가 자기 안내방에 대표를 넣기도 막힘(409)', sr3b === 409, `status ${sr3b}`);
    const [sr4] = await api(owner.tok, 'DELETE', `/api/conversations/${WS}/${mConv}`);
    check('대표 → 멤버 안내방 삭제 막힘', sr4 === 403 || sr4 === 404 || sr4 === 409, `status ${sr4}`);
    const [sr4b] = await api(owner.tok, 'DELETE', `/api/conversations/${WS}/${mConv}/participants/${member.id}`);
    check('대표 → 멤버를 그 안내방에서 내보내기 막힘', sr4b === 403 || sr4b === 404 || sr4b === 409, `status ${sr4b}`);
    const [, lst] = await api(owner.tok, 'GET', `/api/conversations/${WS}`);
    const ownerSees = ((lst && lst.data) || []).map((c) => Number(c.id));
    check('대표 대화 목록에 멤버 안내방 없음 · 자기 방은 있음', !ownerSees.includes(mConv) && ownerSees.includes(convId), `목록 ${ownerSees.length}개`);
    // ①-d 플랫폼 관리자 계정도 Q talk 에선 남의 안내방을 못 본다 — 관리자 화면(/api/admin/support/*)으로만 (2026-12-16 Irene «안내 채팅 4개 · 에러»)
    const adm = await login('admin');
    const [pa0, la] = await api(adm.tok, 'GET', `/api/conversations/${WS}`);
    const admSees = ((la && la.data) || []).map((c) => Number(c.id));
    const admOwn = await roomOf(adm);   // 관리자에게도 자기 안내방은 하나 있다 — 남의 방만 센다
    const admPlatform = ((la && la.data) || []).filter((c) => c.channel_type === 'platform' && Number(c.id) !== Number(admOwn && admOwn.conversation_id)).length;
    check('플랫폼 관리자 대화 목록에 남의 안내방 0', pa0 === 200 && admPlatform === 0 && !admSees.includes(mConv) && !admSees.includes(convId), `${pa0} 안내방 ${admPlatform}개 · 목록 ${admSees.length}개`);
    check('양성 대조: 플랫폼 관리자 목록에 다른 방은 있다', admSees.length > 0, `${admSees.length}개`);
    const [pa2] = await api(adm.tok, 'GET', `/api/conversations/${WS}/${mConv}`);
    check('플랫폼 관리자 → 멤버 안내방 상세 막힘', pa2 === 403 || pa2 === 404, `status ${pa2}`);
    const [pa3] = await api(adm.tok, 'PUT', `/api/conversations/${WS}/${mConv}/read`);
    check('플랫폼 관리자 → 멤버 안내방 읽음 표시(참여자 행 만들기) 막힘', pa3 === 403 || pa3 === 404, `status ${pa3}`);
    const [pa4] = await api(adm.tok, 'GET', `/api/admin/support/rooms/${WS}?user=${member.id}`);
    check('관리자 화면 길은 그대로 200', pa4 === 200, `status ${pa4}`);
    // 검색 — 멤버 방에만 있는 낱말
    const secret = `확인용멤버비밀${Date.now() % 100000}`;
    const [sw] = await api(member.tok, 'POST', `/api/projects/conversations/${mConv}/messages`, { content: `[확인용] ${secret}` });
    check('멤버가 자기 안내방에 쓰기 200', sw === 200 || sw === 201, `status ${sw}`);
    await sleep(1500);
    const [, so] = await api(owner.tok, 'GET', `/api/search?business_id=${WS}&q=${encodeURIComponent(secret)}`);
    check('대표 검색에 멤버 안내방 글 0', !JSON.stringify(so || {}).includes(secret), JSON.stringify(so || {}).slice(0, 80));
    const ownerMsgsInMember = await M.Message.count({ where: { conversation_id: mConv, sender_id: owner.id } });
    check('멤버 방에 대표 글 0(Cue 문맥 섞임 없음)', ownerMsgsInMember === 0, `${ownerMsgsInMember}`);

    // ② 같은 날 — 메뉴 팁 0(첫 말 걸기가 그날의 1줄)
    const [s2, j2] = await seen(owner, 'task');
    check('같은 날 seen → later, 팁 0', s2 === 200 && j2.data.status === 'later', `${s2} ${JSON.stringify(j2)}`);

    // ③ 다음 날 — 세 메뉴가 동시에 → 1줄만(차단 4)
    await nextDay(room, convId, owner.id);
    const before3 = new Date();
    const r3 = await Promise.all([seen(owner, 'task'), seen(owner, 'mail'), seen(owner, 'note')]);
    const sent3 = r3.filter(([, j]) => j && j.data && j.data.status === 'sent').length;
    const tips3 = (await tourMsgs(before3)).filter((m) => (m.meta || {}).tour_tip);
    check('동시 3메뉴 → sent 1 · 팁 메시지 1줄', sent3 === 1 && tips3.length === 1, `sent ${sent3} · 메시지 ${tips3.length} · ${r3.map(([, j]) => JSON.stringify(j && j.data)).join(' ')}`);
    const tip = tips3[0];
    const ownerName = (await require('../services/displayName').getMemberDisplayNameByUser(WS, owner.id)).name;
    check('팁 문구에 그 사람 이름(본인만 보는 방)', tip && !!ownerName && tip.content.startsWith(`${ownerName} 님,`), tip && tip.content.split('\n')[0]);
    check('첫 팁에 «일주일에 두 번 · 끄기» 꼬리', tip && /일주일에 두 번/.test(tip.content) && /기능 안내 끄기/.test(tip.content));
    check('팁에 도움말 주소', tip && /\/guide\/a\//.test(tip.content));
    room = await roomOf(owner);
    check('방 기록엔 팁 키만', Array.isArray(room.tour_tips_sent) && room.tour_tips_sent.length === 1 && typeof room.tour_tips_sent[0] === 'string', JSON.stringify(room.tour_tips_sent));
    const sentMenu = room.tour_tips_sent[0];

    // ④ 같은 메뉴는 그 사람에게 다시 안 감 · 다른 사람에겐 따로(사람 단위)
    await nextDay(room, convId, owner.id);
    const [, j4] = await seen(owner, sentMenu);
    check('보낸 메뉴 다시 → never', j4.data.status === 'never', j4.data.status);
    const other = ['task', 'mail', 'note'].find((k) => k !== sentMenu);
    const [, j4b] = await seen(owner, other);
    check('양성 대조: 다음 날 새 메뉴 → sent', j4b.data.status === 'sent', j4b.data.status);
    const [, j4c] = await seen(owner, 'docs');
    check('같은 날 둘째 메뉴 → later', j4c.data.status === 'later', j4c.data.status);
    const mr = await roomOf(member);
    await nextDay(mr, mConv, member.id);
    const [, j4d] = await seen(member, sentMenu);
    check('대표가 받은 메뉴도 멤버에겐 따로 → sent(멤버 방에)', j4d.data.status === 'sent', j4d.data.status);
    const mTip = (await tourMsgs(before3, mConv)).filter((m) => (m.meta || {}).tour_tip === sentMenu);
    // 대표 방은 번호로 센다 — nextDay 가 지난 팁의 시각을 8일 전으로 미뤄 «before3 이후» 로는 못 센다
    const ownerSame = (await M.Message.findAll({ where: { conversation_id: convId, is_ai: true, id: { [Op.gte]: tip.id } }, attributes: ['meta'] })).filter((m) => (m.meta || {}).tour_tip === sentMenu).length;
    check('멤버 팁은 멤버 방에만 1줄', mTip.length === 1 && ownerSame === 1, `${mTip.length} · 대표 방 ${ownerSame}`);

    // ⑤ 모르는 메뉴 200 never · 고객 403
    const [s5, j5] = await seen(owner, 'nope');
    check('모르는 메뉴 200 never', s5 === 200 && j5.data.status === 'never');
    for (const k of ['constructor', '__proto__', 'toString']) {
      const [sk, jk] = await seen(owner, k);
      check(`이상한 메뉴 키 «${k}» 200 never`, sk === 200 && jk.data.status === 'never', `${sk}`);
    }
    const [s5b] = await seen(client, 'task');
    check('고객 seen 403', s5b === 403, `status ${s5b}`);
    const [s5c] = await api(client.tok, 'POST', '/api/support-room/tour', { business_id: WS, off: true });
    check('고객 끄기 403', s5c === 403, `status ${s5c}`);
    const [s5d] = await api(client.tok, 'GET', `/api/support-room?business_id=${WS}`);
    check('고객 안내방 GET 403', s5d === 403, `status ${s5d}`);

    // ⑦ 끄기는 내 방만 — 대표가 꺼도 멤버는 받는다(양성/음성 쌍) · 다시 켜기 → 나감 · 감사 2행
    const auditBefore = await M.AuditLog.count({ where: { business_id: WS, action: ['support.tour_off', 'support.tour_on'] } });
    const [s7, j7] = await api(owner.tok, 'POST', '/api/support-room/tour', { business_id: WS, off: true });
    check('끄기 200', s7 === 200 && j7.data.tour_off === true);
    await nextDay(room, convId, owner.id);
    const [, j7b] = await seen(owner, 'bill');
    check('끈 사람(대표) seen → later', j7b.data.status === 'later', j7b.data.status);
    await nextDay(mr, mConv, member.id);
    const [, j7m] = await seen(member, 'bill');
    check('대표가 꺼도 멤버는 받는다 → sent', j7m.data.status === 'sent', j7m.data.status);
    const [, gm7] = await api(member.tok, 'GET', `/api/support-room?business_id=${WS}`);
    check('멤버 GET tour_off=false(대표 끄기와 무관)', gm7.data.tour_off === false);
    const [, g7] = await api(owner.tok, 'GET', `/api/support-room?business_id=${WS}`);
    check('대표 GET tour_off=true', g7.data.tour_off === true);
    await api(owner.tok, 'POST', '/api/support-room/tour', { business_id: WS, off: false });
    const [, j7c] = await seen(owner, 'bill');
    check('다시 켠 뒤 → sent', j7c.data.status === 'sent', j7c.data.status);
    const auditAfter = await M.AuditLog.count({ where: { business_id: WS, action: ['support.tour_off', 'support.tour_on'] } });
    check('끄기·켜기 감사 2행', auditAfter - auditBefore === 2, `${auditAfter - auditBefore}`);

    // ⑦-b 주 2줄 · 3줄 연속 안 읽으면 멈춤 (2026-12-17 · docs/NOTICE_FATIGUE_DESIGN.md §2.5-8)
    {
      const fatigue = require('../services/supportTour')._tipFatigue;
      await nextDay(mr, mConv, member.id);
      const [, w1] = await seen(member, 'docs');
      await mr.update({ last_tip_at: HOURS(21) });   // 하루만 지남(지난 팁은 이번 주 그대로)
      const [, w2] = await seen(member, 'project');
      check('양성 대조: 이번 주 1줄 뒤 다음 날 → sent', w1.data.status === 'sent' && w2.data.status === 'sent', `${w1.data.status}/${w2.data.status}`);
      await mr.update({ last_tip_at: HOURS(21) });
      const [, w3] = await seen(member, 'note');
      check('이번 주 2줄 → 셋째 날 later(week_gate)', w3.data.status === 'later' && (await fatigue(mConv, member.id, new Date())) === 'week_gate', `${w3.data.status}`);
      // 안 읽음: 최근 3줄을 이번 주 밖(8·9·10일 전)으로 두고 읽음 커서를 그 앞에 → 멈춤 / 읽으면 다시 열림
      const last3 = await sequelize.query("SELECT id FROM messages WHERE conversation_id = ? AND is_ai = 1 AND JSON_EXTRACT(meta, '$.tour_tip') IS NOT NULL ORDER BY id DESC LIMIT 3", { replacements: [mConv], type: sequelize.QueryTypes.SELECT });
      check('안 읽음 시험 재료: 멤버 방 팁 3줄 이상', last3.length === 3, `${last3.length}`);
      for (let i = 0; i < last3.length; i += 1) {
        await sequelize.query('UPDATE messages SET created_at = DATE_SUB(NOW(), INTERVAL ? DAY) WHERE id = ?', { replacements: [8 + i, last3[i].id] });
      }
      await sequelize.query('UPDATE conversation_participants SET last_read_at = DATE_SUB(NOW(), INTERVAL 30 DAY) WHERE conversation_id = ? AND user_id = ?', { replacements: [mConv, member.id] });
      await mr.update({ last_tip_at: HOURS(21) });
      const [, u1] = await seen(member, 'note');
      check('3줄 연속 안 읽음 → later(unread_stop)', u1.data.status === 'later' && (await fatigue(mConv, member.id, new Date())) === 'unread_stop', u1.data.status);
      await sequelize.query('UPDATE conversation_participants SET last_read_at = ? WHERE conversation_id = ? AND user_id = ?', { replacements: [new Date(), mConv, member.id] });
      const [, u2] = await seen(member, 'note');
      check('양성 대조: 읽은 뒤 → sent', u2.data.status === 'sent', u2.data.status);
    }

    // ⑧ PlanQ 팀 답 기다리는 중이면 later
    await room.update({ last_tip_at: HOURS(21), human_requested_at: new Date() });
    const [, j8] = await seen(owner, 'project');
    check('사람 답 기다리는 중 → later', j8.data.status === 'later', j8.data.status);
    await room.update({ human_requested_at: null });

    // ⑨ 새로 온 지 30일 넘은 사람 → never
    await sequelize.query('UPDATE business_members SET joined_at = ? WHERE id IN (?)', { replacements: [HOURS(24 * 40), bms.map((b) => b.id)] });
    const [, j9] = await seen(owner, 'project');
    check('합류 40일 → never', j9.data.status === 'never', j9.data.status);
    await sequelize.query('UPDATE business_members SET joined_at = NOW() WHERE id IN (?)', { replacements: [bms.map((b) => b.id)] });

    // ⑪ 관리자 받은편지함 — 줄 = 워크스페이스 · 사람 · user_id 로 그 사람 방 · 없으면 대표 방 · 멤버 아닌 사람 404
    const admin = await login('admin', null);
    const [sa, ja] = await api(admin.tok, 'GET', '/api/admin/support/rooms?limit=200');
    const wsRows = ((ja && ja.data) || []).filter((r) => r.business_id === WS);
    check('관리자 목록 200 · ws 6 줄에 대표·멤버 따로', sa === 200 && wsRows.some((r) => r.user_id === owner.id) && wsRows.some((r) => r.user_id === member.id), wsRows.map((r) => `${r.user_id}:${r.user_name}`).join(','));
    const [, ao] = await api(admin.tok, 'GET', `/api/admin/support/rooms/${WS}?user_id=${member.id}`);
    check('관리자 user_id=멤버 → 멤버 방', ao && ao.data && ao.data.conversation_id === mConv && ao.data.user_id === member.id, ao && ao.data && `${ao.data.conversation_id}`);
    const [, ad] = await api(admin.tok, 'GET', `/api/admin/support/rooms/${WS}`);
    check('관리자 user_id 없음 → 대표 방', ad && ad.data && ad.data.conversation_id === convId, ad && ad.data && `${ad.data.conversation_id}`);
    const [sx] = await api(admin.tok, 'GET', `/api/admin/support/rooms/${WS}?user_id=${client.id}`);
    check('관리자 user_id=고객 → 404', sx === 404, `status ${sx}`);
    const [sbad] = await api(admin.tok, 'GET', `/api/admin/support/rooms/${WS}?user_id=abc`);
    check('관리자 user_id=abc → 400', sbad === 400, `status ${sbad}`);
    const [sowner] = await api(owner.tok, 'GET', `/api/admin/support/rooms/${WS}?user_id=${member.id}`);
    check('대표가 관리자 길로 멤버 방 → 403', sowner === 403, `status ${sowner}`);

    // ⑩ «네» → 확인된 목록에서 다음 묶음(LLM 없음) · 이미 소개한 것 빼기 · 질문 기록 0 · 사람 연결 불변(차단 6)
    const logBefore = await M.HelpQuestionLog.count({ where: { business_id: WS, user_id: owner.id, mode: 'support_room' } });
    const say = async (text) => {
      const [st, jj] = await api(owner.tok, 'POST', `/api/projects/conversations/${convId}/messages`, { content: text });
      const myId = jj && jj.data && jj.data.id;
      let rep = null;
      for (let i = 0; i < 45 && !rep; i += 1) {
        await sleep(1000);
        rep = await M.Message.findOne({ where: { conversation_id: convId, is_ai: true, id: { [Op.gt]: myId || 0 } }, order: [['id', 'ASC']] });
      }
      return [st, rep];
    };
    const tipped = new Set();
    const tipRows = await M.Message.findAll({ where: { conversation_id: convId, is_ai: true, created_at: { [Op.gte]: startedAt } }, attributes: ['meta'] });
    tipRows.forEach((m) => { const t = (m.meta || {}).tour_tip; if (t) MENU_TIPS[t].keys.forEach((k) => tipped.add(k)); });
    const [s10, y1] = await say('네');
    check('«네» 보내기 200', s10 === 200 || s10 === 201, `status ${s10}`);
    const k1 = (y1 && (y1.meta || {}).tour_keys) || [];
    check('«네» → 목록 답(tour_list · 5개)', y1 && y1.meta.tour_reply === true && y1.meta.ai_mode_used === 'tour_list' && k1.length === 5, y1 ? `${y1.meta.ai_mode_used} ${k1}` : '답 없음');
    check('«네» 답에 이미 팁으로 소개한 기능 없음', k1.every((k) => !tipped.has(k)), `팁 ${[...tipped]} · 답 ${k1}`);
    check('«네» 답 문장 = 목록 문장', k1.every((k) => y1.content.includes(HIGHLIGHTS.find((h) => h.key === k).ko)));
    const [, y2] = await say('네 알려주세요');
    const k2 = (y2 && (y2.meta || {}).tour_keys) || [];
    check('두 번째 «네 알려주세요» → 겹치지 않는 다음 묶음', k2.length > 0 && k2.every((k) => !k1.includes(k) && !tipped.has(k)), `${k2}`);
    // PlanQ 팀(사람) 글 뒤의 «네» 는 투어 턴이 아니다 — 목록 답 0 (사람 글은 시험용으로 직접 넣고 지운다)
    const humanU = await M.User.findOne({ where: { email: 'admin@test.planq.kr' }, attributes: ['id'] });
    await M.Message.create({ conversation_id: convId, sender_id: humanU.id, content: '[확인용] 사람 글', kind: 'text', is_ai: false, is_internal: false, meta: { support_room: true, platform_staff: true } });
    const sr = require('../services/supportTour');
    const lastMsg = await M.Message.findOne({ where: { conversation_id: convId }, order: [['id', 'DESC']] });
    const tt = await sr.tourTurnOf(convId, lastMsg.id + 1, owner.id);
    check('사람 글 뒤 «네» → 투어 턴 아님', tt === null);
    const ttMine = await sr.tourTurnOf(convId, lastMsg.id + 1, humanU.id);
    check('양성 대조: 그 사람 자신이 «네» 하면 앞의 Cue 목록 답 기준 → 투어 턴', ttMine !== null);
    await lastMsg.destroy();
    // 승낙 판정
    const Y = ['네', '네 알려주세요', '네, 보여주세요', '응 알려줘', 'yes please', 'Sure, show me more'];
    const Nn = ['인테리어 회사예요', '네 근데 메일은 어떻게 연결해요?', '아니요 괜찮아요', '네 저희는 법률 사무소예요'];
    check('승낙 변형 6개 → 목록 길', Y.every((x) => sr.isYes(x)), Y.filter((x) => !sr.isYes(x)).join('|'));
    check('승낙 아닌 4개 → 목록 길 아님', Nn.every((x) => !sr.isYes(x)), Nn.filter((x) => sr.isYes(x)).join('|'));
    if (!NO_LLM) {
      const [, b1] = await say('인테리어 디자인 회사예요');
      check('업종 답 → 목록에서 고른 답(tour_list · 키 2~4)', b1 && b1.meta.tour_reply === true && b1.meta.ai_mode_used === 'tour_list' && (b1.meta.tour_keys || []).length >= 2, b1 ? b1.content.slice(0, 90).replace(/\n/g, ' ') : '답 없음');
      const bullets = b1 ? b1.content.split('\n').filter((l) => /^\s*[•\-*]/.test(l)) : [];
      check('업종 답 bullet 2~4개', bullets.length >= 2 && bullets.length <= 4, `${bullets.length}개`);
      const grounded = bullets.filter((l) => HIGHLIGHTS.some((h) => l.includes(h.ko.slice(0, 18))));
      check('업종 답 bullet 마다 목록 문장(지어낸 설명 0)', bullets.length > 0 && grounded.length === bullets.length, `${grounded.length}/${bullets.length}`);
      const en = await sr.pickForWork('I run a small law firm', 'en');
      const enText = en ? en.content : '';
      check('영어 화면 업종 답 — 한글 0', !!en && !/[가-힣]/.test(enText), enText.slice(0, 80).replace(/\n/g, ' '));
      console.log('    (업종 답 전문)\n' + (b1 ? b1.content.split('\n').map((l) => '      ' + l).join('\n') : ''));
      const [, q1] = await say('메일은 어떻게 연결해요?');
      check('투어 중 사용법 질문 → 평소 Cue 답(qhelper)', q1 && q1.meta.ai_mode_used === 'qhelper' && !q1.meta.tour_keys, q1 ? q1.content.slice(0, 60).replace(/\n/g, ' ') : '답 없음');
      const logQ = await M.HelpQuestionLog.count({ where: { business_id: WS, user_id: owner.id, mode: 'support_room' } });
      check('사용법 질문은 질문 기록 +1', logQ === logBefore + 1, `${logQ - logBefore}`);
    } else console.log('SKIP 업종 답(LLM) 시험(--no-llm)');
    const logAfter = await M.HelpQuestionLog.count({ where: { business_id: WS, user_id: owner.id, mode: 'support_room' } });
    check('목록 답(«네»·업종)은 질문 기록 0', logAfter - logBefore === (NO_LLM ? 0 : 1), `${logAfter - logBefore}`);
    const r10 = await roomOf(owner);
    check('사람 연결 요청 그대로(null)', !r10.human_requested_at);
  } finally {
    for (const [id, j] of orig.joined) await sequelize.query('UPDATE business_members SET joined_at = ? WHERE id = ?', { replacements: [j, id] });
    for (const [uid, o] of origRooms) await M.SupportRoom.update({ human_requested_at: o.human, cue_muted_until: o.muted, nudges_off_at: o.off }, { where: { business_id: WS, user_id: uid } });
    void biz;
  }

  console.log(`\n결과: PASS ${pass} · FAIL ${fail}`);
  await sequelize.close();
  process.exit(fail ? 1 : 0);
})().catch(async (e) => { console.error('FATAL', e); try { await sequelize.close(); } catch { /* */ } process.exit(1); });
