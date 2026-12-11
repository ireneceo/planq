#!/usr/bin/env node
// 안내방 «기능 안내» 회귀 — 실제 HTTP(3003) + dev DB (docs/GUIDE_ROOM_FEATURE_TOUR_DESIGN.md §6 · Fable DESIGN-FIX 검증 항목)
// 시험 계정(owner·member1·client, ws 6) — dev-login 서명 코드. ws 6 은 오래된 워크스페이스라 «새로 온» 조건을 시험 동안만
//   만든다(워크스페이스 생성일·대표/멤버 합류일을 오늘로) — 끝에 원래 값으로 되돌린다. 안내방에 쓴 Cue 글은 남긴다(확인할 곳에서 보인다).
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
  const missing = HIGHLIGHTS.filter((h) => !detailIds.has(h.key)).map((h) => h.key);
  check('서버 자랑 목록 key 가 전부 랜딩 디테일 id', missing.length === 0, missing.join(',') || `${HIGHLIGHTS.length}개`);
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
  const biz = await M.Business.findByPk(WS, { attributes: ['id', 'created_at', 'cue_user_id'], raw: true });
  const bms = await M.BusinessMember.findAll({ where: { business_id: WS, user_id: [owner.id, member.id, member2.id], removed_at: null }, attributes: ['id', 'user_id', 'joined_at'], raw: true });
  if (!biz.created_at) throw new Error('원래 생성일을 못 읽음 — 시험 중단(되돌릴 값 없음)');
  const orig = { bizCreated: biz.created_at, joined: new Map(bms.map((b) => [b.id, b.joined_at])) };
  let room = await M.SupportRoom.findOne({ where: { business_id: WS } });
  const origRoom = room ? { human: room.human_requested_at, muted: room.cue_muted_until, off: room.nudges_off_at } : null;
  console.log(`(되돌릴 값) ws 생성일 ${biz.created_at} · 합류일 ${bms.map((b) => `${b.id}:${b.joined_at}`).join(' ')}`);
  const startedAt = new Date(Date.now() - 1000);
  try {
    await sequelize.query('UPDATE businesses SET created_at = NOW() WHERE id = ?', { replacements: [WS] });
    await sequelize.query('UPDATE business_members SET joined_at = NOW() WHERE id IN (?)', { replacements: [bms.map((b) => b.id)] });
    if (room) await room.update({ tour_intro_at: null, last_tip_at: null, tour_tips_sent: null, nudges_off_at: null, cue_muted_until: null, human_requested_at: null });

    // ① 첫 말 걸기 — 대표가 네 창에서 동시에 열어도 1줄(차단 4)
    const g = await Promise.all([1, 2, 3, 4].map(() => api(owner.tok, 'GET', `/api/support-room?business_id=${WS}`)));
    check('대표 GET 200 ×4', g.every(([s]) => s === 200));
    room = await M.SupportRoom.findOne({ where: { business_id: WS } });
    const convId = room.conversation_id;
    const tourMsgs = async (since) => M.Message.findAll({ where: { conversation_id: convId, created_at: { [Op.gte]: since }, is_ai: true }, attributes: ['id', 'content', 'meta'], order: [['id', 'ASC']] });
    const intros = (await tourMsgs(startedAt)).filter((m) => (m.meta || {}).support_notice === 'tour_intro');
    check('동시 4회 열기 → 첫 말 걸기 정확히 1줄', intros.length === 1, `${intros.length}줄`);
    check('첫 말 걸기에 두 질문(하는 일 · 자랑 기능)', intros[0] && /어떤 일을/.test(intros[0].content) && /«네»/.test(intros[0].content));
    check('응답에 tour_off=false', g[0][1].data.tour_off === false);

    // ② 같은 날 — 메뉴 팁 0(첫 말 걸기가 그날의 1줄)
    const [s2, j2] = await seen(owner, 'task');
    check('같은 날 seen → later, 팁 0', s2 === 200 && j2.data.status === 'later', `${s2} ${JSON.stringify(j2)}`);

    // ③ 다음 날 — 두 탭(대표·다른 메뉴)이 동시에 → 1줄만(차단 1·4)
    await room.update({ last_tip_at: HOURS(21) });
    const before3 = new Date();
    const r3 = await Promise.all([seen(owner, 'task'), seen(owner, 'mail'), seen(owner, 'note')]);
    const sent3 = r3.filter(([, j]) => j && j.data && j.data.status === 'sent').length;
    const tips3 = (await tourMsgs(before3)).filter((m) => (m.meta || {}).tour_tip);
    check('동시 3메뉴 → sent 1 · 팁 메시지 1줄', sent3 === 1 && tips3.length === 1, `sent ${sent3} · 메시지 ${tips3.length}`);
    const tip = tips3[0];
    check('팁 문구에 이름 없음(차단 2)', tip && !/김오너|이디자|owner@/.test(tip.content), tip && tip.content.split('\n')[0]);
    check('첫 팁에 «하루 한 번 · 끄기» 꼬리', tip && /하루 한 번/.test(tip.content) && /기능 안내 끄기/.test(tip.content));
    check('팁에 도움말 주소', tip && /\/guide\/a\//.test(tip.content));
    room = await M.SupportRoom.findOne({ where: { business_id: WS } });
    check('방 기록엔 팁 키만(사람 없음)', Array.isArray(room.tour_tips_sent) && room.tour_tips_sent.length === 1 && typeof room.tour_tips_sent[0] === 'string', JSON.stringify(room.tour_tips_sent));
    const sentMenu = room.tour_tips_sent[0];

    // ④ 같은 메뉴는 방에 다시 안 감 — 다른 사람(멤버)이 열어도(차단 1)
    await room.update({ last_tip_at: HOURS(21) });
    const [, j4] = await seen(owner, sentMenu);
    check('보낸 메뉴 다시 → never', j4.data.status === 'never', j4.data.status);
    // 양성 대조 — 하루 문이 열린 채 새 메뉴면 나간다
    const other = ['task', 'mail', 'note'].find((k) => k !== sentMenu);
    const [, j4b] = await seen(owner, other);
    check('양성 대조: 다음 날 새 메뉴 → sent', j4b.data.status === 'sent', j4b.data.status);
    const [, j4c] = await seen(owner, 'docs');
    check('같은 날 둘째 메뉴 → later', j4c.data.status === 'later', j4c.data.status);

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

    // ⑥ 미참여 멤버 — 0줄 · 참여자 행 안 생김
    const isPart = async (uid) => !!(await M.ConversationParticipant.findOne({ where: { conversation_id: convId, user_id: uid } }));
    const outsider = [member, member2].find((u) => true) && (await isPart(member.id) ? (await isPart(member2.id) ? null : member2) : member);
    if (outsider) {
      await room.update({ last_tip_at: HOURS(21) });
      const [, j6] = await seen(outsider, 'bill');
      check('미참여 멤버 seen → later · 참여자 행 0', j6.data.status === 'later' && !(await isPart(outsider.id)), j6.data.status);
      const [s6] = await api(outsider.tok, 'POST', '/api/support-room/tour', { business_id: WS, off: true });
      check('미참여 멤버 끄기 403', s6 === 403, `status ${s6}`);
    } else {
      check('미참여 멤버 시험 — 시험 멤버 둘 다 참여자라 건너뜀', true);
    }

    // ⑦ 끄기 → 다음 날이어도 0 · 다시 켜기 → 나감 · 감사 2행
    const auditBefore = await M.AuditLog.count({ where: { business_id: WS, action: ['support.tour_off', 'support.tour_on'] } });
    const [s7, j7] = await api(owner.tok, 'POST', '/api/support-room/tour', { business_id: WS, off: true });
    check('끄기 200', s7 === 200 && j7.data.tour_off === true);
    await room.update({ last_tip_at: HOURS(21) });
    const [, j7b] = await seen(owner, 'bill');
    check('끈 뒤 seen → later(기기에 영구 기록 안 함)', j7b.data.status === 'later', j7b.data.status);
    const [, g7] = await api(owner.tok, 'GET', `/api/support-room?business_id=${WS}`);
    check('GET tour_off=true', g7.data.tour_off === true);
    await api(owner.tok, 'POST', '/api/support-room/tour', { business_id: WS, off: false });
    const [, j7c] = await seen(owner, 'bill');
    check('다시 켠 뒤 → sent', j7c.data.status === 'sent', j7c.data.status);
    const auditAfter = await M.AuditLog.count({ where: { business_id: WS, action: ['support.tour_off', 'support.tour_on'] } });
    check('끄기·켜기 감사 2행', auditAfter - auditBefore === 2, `${auditAfter - auditBefore}`);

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

    // ⑩ «네» → 확인된 목록에서 다음 묶음(LLM 없음) · 이미 소개한 것 빼기 · 질문 기록 0 · 사람 연결 불변(차단 6)
    const logBefore = await M.HelpQuestionLog.count({ where: { business_id: WS, mode: 'support_room' } });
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
    // 사람(PlanQ 팀·다른 멤버) 글 뒤의 «네» 는 투어 턴이 아니다 — 목록 답 0
    const humanU = await M.User.findOne({ where: { email: 'member2@test.planq.kr' }, attributes: ['id'] });
    await M.Message.create({ conversation_id: convId, sender_id: humanU.id, content: '[확인용] 사람 글', kind: 'text', is_ai: false, is_internal: false, meta: {} });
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
      const logQ = await M.HelpQuestionLog.count({ where: { business_id: WS, mode: 'support_room' } });
      check('사용법 질문은 질문 기록 +1', logQ === logBefore + 1, `${logQ - logBefore}`);
    } else console.log('SKIP 업종 답(LLM) 시험(--no-llm)');
    const logAfter = await M.HelpQuestionLog.count({ where: { business_id: WS, mode: 'support_room' } });
    check('목록 답(«네»·업종)은 질문 기록 0', logAfter - logBefore === (NO_LLM ? 0 : 1), `${logAfter - logBefore}`);
    const r10 = await M.SupportRoom.findOne({ where: { business_id: WS } });
    check('사람 연결 요청 그대로(null)', !r10.human_requested_at);
  } finally {
    await sequelize.query('UPDATE businesses SET created_at = ? WHERE id = ?', { replacements: [orig.bizCreated, WS] });
    for (const [id, j] of orig.joined) await sequelize.query('UPDATE business_members SET joined_at = ? WHERE id = ?', { replacements: [j, id] });
    if (origRoom) await M.SupportRoom.update({ human_requested_at: origRoom.human, cue_muted_until: origRoom.muted, nudges_off_at: origRoom.off }, { where: { business_id: WS } });
  }

  console.log(`\n결과: PASS ${pass} · FAIL ${fail}`);
  await sequelize.close();
  process.exit(fail ? 1 : 0);
})().catch(async (e) => { console.error('FATAL', e); try { await sequelize.close(); } catch { /* */ } process.exit(1); });
