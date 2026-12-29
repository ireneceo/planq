// canary-onboarding — 시작 안내 체크리스트 (M3-d, docs/AI_AGENT_M3_DESIGN.md §3.3 · §9 #18)
//
//   서버 (실 HTTP · 새 워크스페이스 픽스처):
//     ① owner = 두 묶음(workspace 4 · me 4) · member = me 묶음만 · client = 403 · 옛 `steps` 평면 배열 유지
//     ② 단계별 양성/음성 — 데이터를 넣었다 지우며 done 이 뒤집히는가
//        connect_mail(활성 메일 계정 / 비활성은 아님) · connect_calendar(활성 개인 캘린더 / 비활성은 아님) ·
//        install_app(네이티브 구독 or 앱 세션 / 웹 구독·웹 세션은 아님) · connect_ai_app(동의 끝난 연결 / 미활성·끊은 것은 아님)
//     ③ 닫기 — 개인 닫기는 사람별(owner 가 닫아도 member 는 그대로) · member 는 워크스페이스 묶음 못 닫음(403) ·
//        옛 번들(scope 없음) = 워크스페이스 묶음만 · 잘못된 scope 400
//   화면 (폰 390 · 태블릿 820 · 데스크탑 1440):
//     ④ 대시보드·설정 첫 화면 최상단에 **같은 컴포넌트**(data-testid) 가 보인다(elementFromPoint)
//     ⑤ 행 버튼 위치 — 폰은 제목 아래로 감김 · 그 외는 같은 줄 오른쪽 · 데스크탑 행 높이 ≤ 37
//     ⑥ [사용법] 은 위키 글이 있는 단계에만 · member 에게는 «나» 묶음만
//     ⑦ 접기가 새로고침 뒤에도 유지 · 닫으면 사라지고 새로고침 뒤에도 없다(서버)
//   ★ 만든 사용자·워크스페이스·행은 판정 뒤 **create() 가 돌려준 id 로만** 지운다. 외부 발송 없음.
const bcrypt = require('/opt/planq/dev-backend/node_modules/bcryptjs');
const b = require('./lib/browser');
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env' });
const { sequelize } = require('/opt/planq/dev-backend/config/database');
const M = require('/opt/planq/dev-backend/models');

const API = 'http://127.0.0.1:3003';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const VPS = [
  { key: '폰 390', vp: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, touch: true, phone: true },
  { key: '태블릿 820', vp: { width: 820, height: 1180, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, touch: true, phone: false },
  { key: '데스크탑 1440', vp: { width: 1440, height: 900 }, touch: false, phone: false },
];
// connect_ai_app: 2026-10-04 부터 [연결](내 외부 연동 «연결된 AI 앱» 칸) + [사용법](connect-chatgpt-claude) 둘 다
// 팀 적응 단계 줄(2026-10-09)은 전부 위키 글이 있다(OnboardingChecklist STEP_META hasWiki).
const WIKI_STEPS = new Set(['invite_client', 'start_conversation', 'create_task', 'connect_mail', 'connect_calendar', 'connect_ai_app',
  'invite_team', 'request_task', 'project_task', 'ai_task', 'team_chat', 'create_event', 'record_meeting', 'upload_file',
  'create_document', 'client_chat', 'issue_invoice']);
const PASSWORD = 'Onboarding2026!';

async function api(token, method, path, body) {
  const r = await fetch(API + path, {
    method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  let j = null; try { j = await r.json(); } catch { /* */ }
  return { status: r.status, data: j?.data, j };
}
async function login(email) {
  const r = await fetch(API + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: PASSWORD }) });
  const j = await r.json();
  if (!j?.data?.token) throw new Error('login failed ' + email + ' ' + r.status);
  return j.data.token;
}
const stageStep = (state, key) => state?.stages?.steps?.find((s) => s.key === key);
const stepDone = (state, scope, key) => state?.groups?.find((g) => g.scope === scope)?.steps.find((s) => s.key === key)?.done;

const fs = require('fs');

async function run() {
  const results = [];
  const push = (name, ok, msg, extra = {}) => results.push({ name, fail: ok ? 0 : 1, details: [String(msg ?? '')], ...extra });
  const made = { users: [], biz: null, members: [], clients: [], mail: [], conns: [], push: [], rts: [], grants: [], tasks: [], convs: [], perms: [] };
  let browser = null;
  try {
    // ── 픽스처: 새 워크스페이스 + owner·member·client ──
    const [ps] = await sequelize.query('SELECT terms_version, privacy_version FROM platform_settings LIMIT 1');
    const tv = ps[0]?.terms_version || '1.0';
    const pv = ps[0]?.privacy_version || '1.0';
    const stamp = Date.now();
    const hash = await bcrypt.hash(PASSWORD, 12);
    const mkUser = async (tag) => {
      const u = await M.User.create({
        email: `onb-${tag}-${stamp}@test.planq.kr`, username: `onb${tag}${stamp}`, password_hash: hash, name: `Onb ${tag}`,
        platform_role: 'user', terms_accepted_at: new Date(), terms_version: tv, privacy_accepted_at: new Date(), privacy_version: pv,
      });
      made.users.push(u.id);
      return u;
    };
    const owner = await mkUser('owner');
    const member = await mkUser('member');
    const clientU = await mkUser('client');
    const biz = await M.Business.create({ name: `Onb Canary ${stamp}`, slug: `onb-canary-${stamp}`, owner_id: owner.id });
    made.biz = biz.id;
    for (const [u, role] of [[owner, 'owner'], [member, 'member']]) {
      const m = await M.BusinessMember.create({ business_id: biz.id, user_id: u.id, role, joined_at: new Date() });
      made.members.push(m.id);
    }
    await M.User.update({ active_business_id: biz.id }, { where: { id: [owner.id, member.id, clientU.id] } });
    const tOwner = await login(owner.email);
    const tMember = await login(member.email);
    const P = `/api/businesses/${biz.id}/onboarding`;
    const get = async (t) => (await api(t, 'GET', P)).data;

    // ── ① 자격·모양 ──
    let so = await get(tOwner);
    const sm = await get(tMember);
    const scopesO = (so?.groups || []).map((g) => `${g.scope}:${g.steps.map((s) => s.key).join(',')}`);
    push('① owner — workspace 4 · me 4',
      JSON.stringify(scopesO) === JSON.stringify(['workspace:invite_client,start_conversation,create_task,connect_mail', 'me:enable_notifications,connect_calendar,install_app,connect_ai_app']),
      JSON.stringify(scopesO));
    push('① owner — 옛 steps 평면 4개 유지(key·순서)',
      (so?.steps || []).map((s) => s.key).join(',') === 'invite_client,start_conversation,create_task,enable_notifications' && so.total === 4 && so.dismissed === false,
      JSON.stringify({ steps: so?.steps, total: so?.total, dismissed: so?.dismissed }));
    push('① member — me 묶음만 · 옛 steps 비어 있음(옛 카드 안 뜸)',
      (sm?.groups || []).map((g) => g.scope).join(',') === 'me' && Array.isArray(sm.steps) && sm.steps.length === 0 && sm.total === 0,
      JSON.stringify({ groups: (sm?.groups || []).map((g) => g.scope), steps: sm?.steps }));
    push('① 새 워크스페이스 — 모든 단계 done=false(음성 기준선)',
      [...(so?.groups || []), ...(sm?.groups || [])].every((g) => g.steps.every((s) => !s.done)),
      JSON.stringify(so?.groups?.map((g) => g.steps)));

    // client — 고객 행을 만들면 invite_client 의 양성도 된다
    const cl = await M.Client.create({ business_id: biz.id, user_id: clientU.id, display_name: 'Onb Client', status: 'active' });
    made.clients.push(cl.id);
    const tClient = await login(clientU.email);
    const sc = await api(tClient, 'GET', P);
    push('① client — 403 (카드 없음)', sc.status === 403 || (sc.status === 200 && sc.data === null), `status ${sc.status}`);
    so = await get(tOwner);
    push('② invite_client — 고객 1명 → done', stepDone(so, 'workspace', 'invite_client') === true, JSON.stringify(so?.groups?.[0]?.steps));

    // ── ② connect_mail ──
    const mailOff = await M.EmailAccount.create({ business_id: biz.id, email: `onb-off-${stamp}@example.com`, is_active: false, imap_host: 'imap.invalid', imap_username: 'onb' });
    made.mail.push(mailOff.id);
    so = await get(tOwner);
    push('② connect_mail 음성 — 비활성 계정만 → false', stepDone(so, 'workspace', 'connect_mail') === false, String(stepDone(so, 'workspace', 'connect_mail')));
    // 활성 계정은 IMAP 동기화가 집을 수 있으므로 판정 직후 바로 지운다(잘못된 호스트 — 외부로 나가는 것은 없다).
    const mailOn = await M.EmailAccount.create({ business_id: biz.id, email: `onb-on-${stamp}@example.com`, is_active: true, imap_host: 'imap.invalid', imap_username: 'onb' });
    made.mail.push(mailOn.id);
    so = await get(tOwner);
    const mailOnDone = stepDone(so, 'workspace', 'connect_mail');
    await M.EmailAccount.destroy({ where: { id: mailOn.id } });
    made.mail = made.mail.filter((x) => x !== mailOn.id);
    push('② connect_mail 양성 — 활성 계정 → true', mailOnDone === true, String(mailOnDone));
    so = await get(tOwner);
    push('② connect_mail 지우면 다시 false', stepDone(so, 'workspace', 'connect_mail') === false, String(stepDone(so, 'workspace', 'connect_mail')));

    // ── ② connect_calendar (member 기준 — 개인 묶음은 모든 멤버) ──
    const calOff = await M.ExternalConnection.create({ owner_scope: 'user', business_id: biz.id, user_id: member.id, provider: 'google_calendar', auth_type: 'oauth', account_email: `onb-cal-${stamp}@example.com`, is_active: false });
    made.conns.push(calOff.id);
    let s2 = await get(tMember);
    push('② connect_calendar 음성 — 비활성 연결 → false', stepDone(s2, 'me', 'connect_calendar') === false, String(stepDone(s2, 'me', 'connect_calendar')));
    await M.ExternalConnection.update({ is_active: true }, { where: { id: calOff.id } });
    s2 = await get(tMember);
    const so2 = await get(tOwner);
    push('② connect_calendar 양성 — 활성 개인 캘린더 → true · 남(owner)에게는 false',
      stepDone(s2, 'me', 'connect_calendar') === true && stepDone(so2, 'me', 'connect_calendar') === false,
      JSON.stringify({ member: stepDone(s2, 'me', 'connect_calendar'), owner: stepDone(so2, 'me', 'connect_calendar') }));
    const drive = await M.ExternalConnection.create({ owner_scope: 'user', business_id: biz.id, user_id: owner.id, provider: 'google_drive', auth_type: 'oauth', account_email: `onb-drv-${stamp}@example.com`, is_active: true });
    made.conns.push(drive.id);
    push('② connect_calendar 음성 — 드라이브 연결은 캘린더 아님', stepDone(await get(tOwner), 'me', 'connect_calendar') === false, '');

    // ── ② enable_notifications / install_app ──
    const web = await M.PushSubscription.create({ user_id: member.id, kind: 'webpush', endpoint: `https://fcm.googleapis.com/onb-${stamp}`, p256dh: 'x'.repeat(88), auth: 'y'.repeat(22) });
    made.push.push(web.id);
    s2 = await get(tMember);
    push('② 웹 푸시 구독 → 알림 true · 앱 설치 false(음성)',
      stepDone(s2, 'me', 'enable_notifications') === true && stepDone(s2, 'me', 'install_app') === false,
      JSON.stringify({ n: stepDone(s2, 'me', 'enable_notifications'), app: stepDone(s2, 'me', 'install_app') }));
    const apns = await M.PushSubscription.create({ user_id: member.id, kind: 'apns', endpoint: `apns:onb-${stamp}`, device_token: `onb-${stamp}` });
    made.push.push(apns.id);
    s2 = await get(tMember);
    push('② install_app 양성 — 네이티브(apns) 구독 → true', stepDone(s2, 'me', 'install_app') === true, String(stepDone(s2, 'me', 'install_app')));
    await M.PushSubscription.update({ expired_at: new Date() }, { where: { id: apns.id } });
    s2 = await get(tMember);
    push('② install_app — 만료된 네이티브 구독은 false', stepDone(s2, 'me', 'install_app') === false, String(stepDone(s2, 'me', 'install_app')));
    // 로그인으로 생긴 세션은 'web' 이다 → 이미 위에서 false. 앱 세션(pwa)을 만들면 true.
    const rt = await M.RefreshToken.create({ user_id: member.id, token_hash: `onb-${stamp}-${Math.random()}`, client_kind: 'pwa', expires_at: new Date(Date.now() + 86400000) });
    made.rts.push(rt.id);
    s2 = await get(tMember);
    push('② install_app 양성 — 앱(pwa) 세션 → true', stepDone(s2, 'me', 'install_app') === true, String(stepDone(s2, 'me', 'install_app')));
    await M.RefreshToken.update({ revoked_at: new Date() }, { where: { id: rt.id } });
    s2 = await get(tMember);
    push('② install_app — 끊긴 앱 세션은 false', stepDone(s2, 'me', 'install_app') === false, String(stepDone(s2, 'me', 'install_app')));

    // ── ② connect_ai_app ──
    const g = await M.AgentGrant.create({ user_id: member.id, business_id: biz.id, client_id: `onb-canary-${stamp}`, scopes: ['tasks:read'] });
    made.grants.push(g.id);
    s2 = await get(tMember);
    push('② connect_ai_app 음성 — 동의 전(activated_at 없음) → false', stepDone(s2, 'me', 'connect_ai_app') === false, String(stepDone(s2, 'me', 'connect_ai_app')));
    await M.AgentGrant.update({ activated_at: new Date() }, { where: { id: g.id } });
    s2 = await get(tMember);
    push('② connect_ai_app 양성 — 연결 끝 → true', stepDone(s2, 'me', 'connect_ai_app') === true, String(stepDone(s2, 'me', 'connect_ai_app')));
    await M.AgentGrant.update({ revoked_at: new Date() }, { where: { id: g.id } });
    s2 = await get(tMember);
    push('② connect_ai_app — 끊은 연결은 false', stepDone(s2, 'me', 'connect_ai_app') === false, String(stepDone(s2, 'me', 'connect_ai_app')));

    // ── ③ 닫기 ──
    const D = `${P}/dismiss`;
    let r = await api(tOwner, 'PUT', D, { dismissed: true, scope: 'me' });
    so = await get(tOwner); s2 = await get(tMember);
    push('③ owner 개인 닫기 → owner me 닫힘 · workspace 그대로 · member me 그대로',
      r.status === 200 && so.groups.find((x) => x.scope === 'me').dismissed && !so.groups.find((x) => x.scope === 'workspace').dismissed && !s2.groups[0].dismissed,
      JSON.stringify({ st: r.status, o: so.groups.map((x) => [x.scope, x.dismissed]), m: s2.groups.map((x) => [x.scope, x.dismissed]) }));
    r = await api(tMember, 'PUT', D, { dismissed: true, scope: 'workspace' });
    push('③ member 워크스페이스 묶음 닫기 → 403', r.status === 403, `status ${r.status}`);
    r = await api(tMember, 'PUT', D, { dismissed: true, scope: 'all' });
    so = await get(tOwner); s2 = await get(tMember);
    push('③ member «전부» 닫기 → 자기 me 만 · owner workspace 그대로',
      r.status === 200 && s2.groups[0].dismissed && !so.groups.find((x) => x.scope === 'workspace').dismissed,
      JSON.stringify({ st: r.status, m: s2.groups[0].dismissed, ow: so.groups.find((x) => x.scope === 'workspace').dismissed }));
    r = await api(tOwner, 'PUT', D, { dismissed: true, scope: 'bogus' });
    push('③ 잘못된 scope → 400', r.status === 400, `status ${r.status}`);
    r = await api(tOwner, 'PUT', D, { dismissed: false, scope: 'all' });
    r = await api(tOwner, 'PUT', D, { dismissed: true });   // 옛 번들 — scope 없음
    so = await get(tOwner);
    push('③ 옛 번들(scope 없음) → 워크스페이스 묶음만 닫힘 · 최상위 dismissed true',
      r.status === 200 && so.dismissed === true && so.groups.find((x) => x.scope === 'workspace').dismissed && !so.groups.find((x) => x.scope === 'me').dismissed,
      JSON.stringify({ top: so.dismissed, g: so.groups.map((x) => [x.scope, x.dismissed]) }));
    // ── ⑧ 팀 적응 단계 (2026-10-09, docs/TEAM_ADOPTION_STAGES_DESIGN.md) ──
    {
      await api(tOwner, 'PUT', D, { dismissed: false, scope: 'all' });
      await api(tMember, 'PUT', D, { dismissed: false, scope: 'all' });
      let o = await get(tOwner); let m = await get(tMember);
      const keysO = (o?.stages?.steps || []).map((x) => x.key);
      const keysM = (m?.stages?.steps || []).map((x) => x.key);
      const OWNER_ONLY = ['invite_team', 'invite_client', 'issue_invoice'];
      push('⑧ 단계 모양 — owner 14줄 · member 는 owner 전용 3줄 없음 · 5단계 · 둘 다 1단계부터',
        keysO.length === 14 && OWNER_ONLY.every((k) => keysO.includes(k) && !keysM.includes(k)) && keysM.length === 11
          && o.stages.stage_count === 5 && o.stages.current === 1 && m.stages.current === 1 && o.stages.dismissed === false,
        JSON.stringify({ o: keysO, m: keysM, cur: [o?.stages?.current, m?.stages?.current] }));
      push('⑧ invite_team — 사람 멤버가 있으니 owner done(Cue AI 멤버는 세지 않는다)', stageStep(o, 'invite_team')?.done === true, JSON.stringify(stageStep(o, 'invite_team')));
      push('⑧ 선택 줄 — project_task·ai_task 는 core 아님 · 멤버 메일·고객대화도 선택 · owner 메일은 core',
        stageStep(o, 'project_task')?.core === false && stageStep(o, 'ai_task')?.core === false && stageStep(m, 'connect_mail')?.core === false
          && stageStep(m, 'client_chat')?.core === false && stageStep(o, 'connect_mail')?.core === true,
        JSON.stringify([stageStep(o, 'project_task'), stageStep(m, 'connect_mail'), stageStep(o, 'connect_mail')]));
      // 업무 요청 — owner 가 member 에게(요청 = 담당자가 사람 동료). member 는 받은 요청을 확인해야 켜진다.
      const t1 = await M.Task.create({ business_id: biz.id, title: 'onb 요청', created_by: owner.id, assignee_id: member.id, request_by_user_id: owner.id });
      made.tasks.push(t1.id);
      o = await get(tOwner); m = await get(tMember);
      push('⑧ request_task 양성 — owner 가 동료에게 맡김 → owner true · 확인 전 member false',
        stageStep(o, 'request_task')?.done === true && stageStep(m, 'request_task')?.done === false && stageStep(o, 'create_task')?.done === true,
        JSON.stringify({ o: stageStep(o, 'request_task'), m: stageStep(m, 'request_task') }));
      push('⑧ 선택 줄은 단계를 막지 않는다 — 1단계 core 끝 → owner current 2 (project_task·ai_task 는 false 인 채)',
        o.stages.current === 2 && stageStep(o, 'project_task')?.done === false && stageStep(o, 'ai_task')?.done === false,
        JSON.stringify({ cur: o.stages.current }));
      await M.Task.update({ request_ack_at: new Date() }, { where: { id: t1.id } });
      m = await get(tMember);
      push('⑧ request_task — 받은 요청을 확인(ack)하면 member 도 true', stageStep(m, 'request_task')?.done === true, JSON.stringify(stageStep(m, 'request_task')));
      // 남에게 맡긴 것이 Cue(AI 멤버)면 요청이 아니다 — 음성 대조군
      const aiU = await mkUser('ai');
      const aiM = await M.BusinessMember.create({ business_id: biz.id, user_id: aiU.id, role: 'ai', joined_at: new Date() });
      made.members.push(aiM.id);
      const t2 = await M.Task.create({ business_id: biz.id, title: 'onb ai', created_by: member.id, assignee_id: aiU.id });
      made.tasks.push(t2.id);
      m = await get(tMember);
      // member 의 request_task 는 이미 ack 로 true — t1 ack 를 되돌려 AI 담당만 남긴다
      await M.Task.update({ request_ack_at: null }, { where: { id: t1.id } });
      m = await get(tMember);
      push('⑧ request_task 음성 — AI 멤버에게 맡긴 것은 요청이 아니다', stageStep(m, 'request_task')?.done === false, JSON.stringify(stageStep(m, 'request_task')));
      // 팀 대화 vs 고객 대화 — 같은 메시지 모양, 방만 다르다
      const cTeam = await M.Conversation.create({ business_id: biz.id, title: 'onb team', channel_type: 'internal' });
      const cCli = await M.Conversation.create({ business_id: biz.id, title: 'onb client', client_id: cl.id, channel_type: 'customer' });
      made.convs.push(cTeam.id, cCli.id);
      await M.Message.create({ conversation_id: cCli.id, sender_id: owner.id, content: 'onb', kind: 'text' });
      o = await get(tOwner);
      push('⑧ 고객 대화방 메시지 → client_chat true · team_chat false(음성)',
        stageStep(o, 'client_chat')?.done === true && stageStep(o, 'team_chat')?.done === false,
        JSON.stringify([stageStep(o, 'client_chat'), stageStep(o, 'team_chat')]));
      await M.Message.create({ conversation_id: cTeam.id, sender_id: owner.id, content: 'onb', kind: 'text' });
      o = await get(tOwner);
      push('⑧ 팀 대화방 메시지 → team_chat true', stageStep(o, 'team_chat')?.done === true, JSON.stringify(stageStep(o, 'team_chat')));
      // 메뉴 권한 none 이면 그 줄을 보여주지 않는다(누르면 403 으로 가는 줄을 두지 않는다)
      const perm = await M.BusinessMemberPermission.create({ business_id: biz.id, user_id: member.id, menu_key: 'qmail', level: 'none' });
      made.perms.push(perm.id);
      m = await get(tMember);
      push('⑧ 메뉴 권한 none(qmail) → member 에게 connect_mail 줄 없음', !stageStep(m, 'connect_mail'), JSON.stringify((m?.stages?.steps || []).map((x) => x.key)));
      await M.BusinessMemberPermission.destroy({ where: { id: perm.id } });
      made.perms = [];
      // 닫기 — 단계가 나오기 전(옛 카드)에 닫은 것은 단계에 먹지 않는다 · 지금 닫으면 단계도 닫힌다
      await M.BusinessMember.update({ onboarding_dismissed_at: new Date('2026-10-01T00:00:00Z') }, { where: { business_id: biz.id, user_id: member.id } });
      m = await get(tMember);
      push('⑧ 옛 닫기(단계 출시 전) → 단계는 보임 · «내 설정» 은 닫힌 채',
        m.stages.dismissed === false && m.groups.find((x) => x.scope === 'me').dismissed === true,
        JSON.stringify({ st: m.stages.dismissed, me: m.groups.find((x) => x.scope === 'me').dismissed }));
      await api(tMember, 'PUT', D, { dismissed: true, scope: 'all' });
      m = await get(tMember);
      push('⑧ 지금 닫기(all) → 단계도 닫힘', m.stages.dismissed === true, JSON.stringify(m.stages.dismissed));
      // 세 표면이 같은 다섯 단계인가 — 서버 단계 수 · 대시보드 stage.1~5 · 랜딩 startPage.stages s1~s5 (ko/en)
      for (const lang of ['ko', 'en']) {
        const dash = JSON.parse(fs.readFileSync(`/opt/planq/dev-frontend/public/locales/${lang}/dashboard.json`, 'utf8')).onboarding;
        const land = JSON.parse(fs.readFileSync(`/opt/planq/dev-frontend/public/locales/${lang}/landing.json`, 'utf8')).startPage;
        const dk = Object.keys(dash.stage || {}).join(',');
        const lk = Object.keys(land.stages || {}).join(',');
        const names = [1, 2, 3, 4, 5].every((n) => dash.stage[n]?.name && dash.stage[n].name === land.stages[`s${n}`]?.name);
        const labels = (o.stages.steps || []).every((x) => dash.step[x.key]?.label && dash.step[x.key]?.why);
        push(`⑧ ${lang} — 단계 키·이름이 카드와 랜딩에서 같다 · 서버 줄마다 문구 있음`,
          dk === '1,2,3,4,5' && lk === 's1,s2,s3,s4,s5' && names && labels && o.stages.stage_count === 5, JSON.stringify({ dk, lk, names, labels }));
      }
      // 화면 검사는 깨끗한 기준으로 — 만든 행을 지우고 닫기 원복
      await M.Message.destroy({ where: { conversation_id: made.convs } });
      await M.Conversation.destroy({ where: { id: made.convs } }); made.convs = [];
      await sequelize.query('DELETE FROM task_status_history WHERE task_id IN (?)', { replacements: [made.tasks] }).catch(() => {});
      await M.Task.destroy({ where: { id: made.tasks }, force: true }); made.tasks = [];
    }

    // 화면 검사를 위해 원복
    await api(tOwner, 'PUT', D, { dismissed: false, scope: 'all' });
    await api(tMember, 'PUT', D, { dismissed: false, scope: 'all' });

    // 위키 검색어가 실제 글에 닿는가 (사용법 버튼이 가리키는 곳)
    for (const lang of ['ko', 'en']) {
      const dict = JSON.parse(fs.readFileSync(`/opt/planq/dev-frontend/public/locales/${lang}/dashboard.json`, 'utf8')).onboarding.step;
      const want = { connect_mail: 'connect-mail', connect_calendar: 'google-calendar-meet', connect_ai_app: 'connect-chatgpt-claude' };
      for (const [k, slug] of Object.entries(want)) {
        const q = dict[k]?.wikiQuery;
        const w = await fetch(`${API}/api/wiki/articles?q=${encodeURIComponent(q || '')}&limit=5&lang=${lang}`, { headers: { Authorization: `Bearer ${tOwner}`, 'Accept-Language': lang } }).then((x) => x.json()).catch(() => null);
        const slugs = (w?.data || []).map((a) => a.slug);
        push(`위키 ${lang} · ${k} 검색어가 «${slug}» 글을 찾는다`, slugs.slice(0, 3).includes(slug), JSON.stringify({ q, top: slugs.slice(0, 3) }));
      }
    }

    // ── 화면 ──
    browser = (await b.launch()).browser;
    // ★ 데스크탑 탭 모드는 keep-alive 라 앞 화면(대시보드)의 카드가 숨은 채 DOM 에 남는다 —
    //   자리(variant)로 골라야 지금 보는 화면의 카드를 잰다.
    const SEL = (variant) => `[data-testid="onboarding-checklist"][data-variant="${variant}"]`;
    const openCard = async (page, path, variant) => {
      await page.goto(b.BASE + path, { waitUntil: 'domcontentloaded' });
      for (let i = 0; i < 24; i++) { await sleep(500); if (await page.$(SEL(variant))) break; }
      await sleep(400);
    };
    const cardInfo = (page, variant) => page.evaluate((sel) => {
      const el = document.querySelector(sel);
      if (!el) return { found: false };
      el.scrollIntoView({ block: 'start' });
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + Math.min(40, r.width / 2), r.top + 12);
      const rows = [...el.querySelectorAll('[data-testid^="onboarding-step-"]')].map((row) => {
        const key = row.dataset.testid.replace('onboarding-step-', '');
        const lab = row.children[1]?.firstElementChild;   // Texts > Label
        const go = row.querySelector(`[data-testid="onboarding-go-${key}"]`);
        const rr = row.getBoundingClientRect();
        const lr = lab?.getBoundingClientRect();
        const gr = go?.getBoundingClientRect();
        return { key, done: row.dataset.done === '1', h: Math.round(rr.height), wiki: !!row.querySelector(`[data-testid="onboarding-wiki-${key}"]`),
          lab: lr && { l: lr.left, r: lr.right, t: lr.top, b: lr.bottom }, go: gr && { l: gr.left, r: gr.right, t: gr.top, b: gr.bottom, h: gr.height },
          rowR: rr.right };
      });
      // 최상단 — 본문(PageShell Body)에서 카드보다 위에 보이는 형제가 없다
      const parent = el.parentElement;
      const before = parent ? [...parent.children].slice(0, [...parent.children].indexOf(el)).filter((c) => c.getBoundingClientRect().height > 0) : [];
      return { found: true, vis: !!hit && el.contains(hit), w: Math.round(r.width), variant: el.dataset.variant,
        groups: [...el.querySelectorAll('[data-testid^="onboarding-group-"]')].map((x) => x.dataset.testid.replace('onboarding-group-', '')),
        rows, beforeCount: before.length, bannerUp: document.body.dataset.pushPromptVisible === '1',
        stages: (() => { const s = el.querySelector('[data-testid="onboarding-stages"]'); if (!s) return null;
          const nm = s.querySelector('[data-testid="onboarding-stage-name"]'); const nr = nm && nm.getBoundingClientRect();
          const hitN = nr && document.elementFromPoint(nr.left + 4, nr.top + nr.height / 2);
          return { current: s.dataset.current, view: s.dataset.view, dots: s.querySelectorAll('[data-testid^="onboarding-stage-dot-"]').length,
            nameVis: !!hitN && nm.contains(hitN), progress: (el.querySelector('[data-testid="onboarding-progress"]') || {}).textContent }; })() };
    }, SEL(variant));
    const judgeRows = (v, info, label) => {
      const undone = info.rows.filter((x) => !x.done);
      const posOk = undone.every((x) => {
        if (!x.go || !x.lab) return false;
        return v.phone ? x.go.t >= x.lab.b - 1 : (x.go.l > x.lab.r && Math.abs((x.go.t + x.go.b) / 2 - (x.lab.t + x.lab.b) / 2) < 12);
      });
      // 버튼 높이 — ActionButton sm = 36, 폰은 공용 규칙으로 터치 44(ActionButton.tsx @media ≤640)
      const wantH = v.phone ? 44 : 36;
      push(`${v.key} · ${label} ⑤ 버튼 위치(${v.phone ? '제목 아래' : '같은 줄 오른쪽'}) · 버튼 ${wantH}px`,
        undone.length > 0 && posOk && undone.every((x) => Math.round(x.go.h) === wantH),
        JSON.stringify(undone.map((x) => ({ k: x.key, lab: x.lab && [Math.round(x.lab.r), Math.round(x.lab.b)], go: x.go && [Math.round(x.go.l), Math.round(x.go.t)] }))));
      if (!v.phone) push(`${v.key} · ${label} ⑤ 행 높이 ≤ 37`, info.rows.every((x) => x.h <= 37), JSON.stringify(info.rows.map((x) => x.h)));
      const wikiOk = undone.every((x) => x.wiki === WIKI_STEPS.has(x.key));
      push(`${v.key} · ${label} ⑥ [사용법] 은 위키 글 있는 단계에만`, wikiOk, JSON.stringify(undone.map((x) => [x.key, x.wiki])));
    };

    for (const v of VPS) {
      for (const who of [{ u: owner, label: 'owner' }, { u: member, label: 'member' }]) {
        const ctx = await browser.createBrowserContext();
        const page = await ctx.newPage();
        try {
          await page.setViewport(v.vp);
          if (v.touch) await page.setUserAgent(UA);
          await b.login(page, { email: who.u.email, password: PASSWORD });
          // /inbox(확인 필요) — 로그인하면 오는 화면이라 처음 온 사람이 여기서 단계를 봐야 한다(2026-10-11 Irene)
          // ★ 2026-11-04 902a347a(«첫 길» Fable 설계) — 확인 필요(/inbox)의 시작 체크리스트는 **접힌 채 시작**한다.
          //   펼침은 사람이 누른 기록(localStorage planq.onboarding.inboxExpanded=1)이 있을 때만. 접힘을 먼저 재고(음성 대조),
          //   펼친 기록을 심은 뒤 아래 ⑤⑥ 을 잰다(이 검사는 그 전 설계로 묶음·버튼을 재서 11-04 부터 빨강이었다).
          {
            await openCard(page, '/inbox', 'inbox');
            const c0 = await cardInfo(page, 'inbox');
            push(`${v.key} · ${who.label} · inbox ⓪ 처음엔 접힌 채(단계 묶음 안 보임)`, c0.found && c0.vis && (c0.groups || []).length === 0,
              JSON.stringify({ found: c0.found, vis: c0.vis, g: c0.groups }));
            await page.evaluate(() => { try { localStorage.setItem('planq.onboarding.inboxExpanded', '1'); } catch { /* */ } });
          }
          for (const [path, variant] of [['/inbox', 'inbox'], ['/dashboard', 'dashboard'], ['/business/settings', 'settings']]) {
            await openCard(page, path, variant);
            const info = await cardInfo(page, variant);
            // 2026-10-09 — «워크스페이스» 묶음 자리는 팀 적응 단계가 대신한다(둘 다 같은 줄을 시키므로).
            const expectGroups = 'me';
            push(`${v.key} · ${who.label} · ${variant} ④ 카드 보임(elementFromPoint) · 같은 컴포넌트 · 최상단`,
              info.found && info.vis && info.variant === variant && (variant !== 'settings' || info.beforeCount === 0),
              JSON.stringify({ found: info.found, vis: info.vis, variant: info.variant, before: info.beforeCount }));
            push(`${v.key} · ${who.label} · ${variant} ⑥ 묶음 = 단계 + ${expectGroups}`, (info.groups || []).join(',') === expectGroups && info.stages && info.stages.view === info.stages.current, JSON.stringify({ g: info.groups, st: info.stages }));
            if (info.found) judgeRows(v, info, `${who.label}·${variant}`);
            // ⑨ 단계 점 — 다른 단계를 누르면 그 단계를 들여다보고(보이는 이름), 지금 단계를 다시 누르면 돌아온다 · 진행 수는 «n/5»
            if (variant === 'dashboard' && info.stages) {
              const sel = SEL(variant);
              const other = info.stages.current === '1' ? 2 : 1;
              await page.click(`${sel} [data-testid="onboarding-stage-dot-${other}"]`);
              await sleep(250);
              const peek = await cardInfo(page, variant);
              await page.click(`${sel} [data-testid="onboarding-stage-dot-${info.stages.current}"]`);
              await sleep(250);
              const back = await cardInfo(page, variant);
              push(`${v.key} · ${who.label} ⑨ 점 ${other} → 그 단계(이름 보임) · 지금 단계로 복귀 · 점 5개 · 진행 «n/5»`,
                peek.stages?.view === String(other) && peek.stages?.nameVis && back.stages?.view === info.stages.current
                  && info.stages.dots === 5 && /\/5/.test(info.stages.progress || ''),
                JSON.stringify({ peek: peek.stages, back: back.stages?.view, prog: info.stages.progress }));
            }
          }
          // ⑦ 접기 유지 (owner 만 · 설정 화면)
          if (who.label === 'owner') {
            const sset = SEL('settings');
            await page.click(`${sset} [data-testid="onboarding-collapse"]`);
            await sleep(300);
            await page.reload({ waitUntil: 'domcontentloaded' });
            for (let i = 0; i < 20; i++) { await sleep(500); if (await page.$(sset)) break; }
            await sleep(300);
            const after = await cardInfo(page, 'settings');
            push(`${v.key} · ⑦ 접기 → 새로고침 뒤에도 접힘(묶음 0 · 카드는 보임)`, after.found && after.vis && after.groups.length === 0, JSON.stringify({ found: after.found, groups: after.groups }));
            await page.click(`${sset} [data-testid="onboarding-collapse"]`);
            await sleep(300);
            const again = await cardInfo(page, 'settings');
            push(`${v.key} · ⑦ 펼치기 → 단계·«내 설정» 다시 보임`, (again.groups || []).length === 1 && !!again.stages, JSON.stringify({ g: again.groups, st: !!again.stages }));
            if (v.key === '데스크탑 1440') {
              await page.click(`${sset} [data-testid="onboarding-dismiss"]`);
              await sleep(800);
              const gone = await page.$(sset);
              await page.reload({ waitUntil: 'domcontentloaded' });
              await sleep(5000);
              const gone2 = await page.$('[data-testid="onboarding-checklist"]');   // 어느 자리든 없어야 한다
              const st = await get(tOwner);
              const sMem = await get(tMember);
              push('⑦ 닫기 → 사라짐 · 새로고침 뒤에도 없음 · 서버 owner 두 묶음 닫힘 · member 는 그대로',
                !gone && !gone2 && st.groups.every((x) => x.dismissed) && !sMem.groups[0].dismissed,
                JSON.stringify({ gone: !gone, gone2: !gone2, owner: st.groups.map((x) => x.dismissed), member: sMem.groups[0].dismissed }));
            }
          }
        } catch (e) {
          push(`${v.key} · ${who.label} 오류`, false, e.message.slice(0, 200));
        } finally { await page.close().catch(() => {}); await ctx.close().catch(() => {}); }
      }
    }
    // ── ⑩ 랜딩 /start — 비로그인 3폭: 다섯 단계 행이 보이고 가로로 넘치지 않는다 ──
    for (const v of VPS) {
      const ctx = await browser.createBrowserContext();
      const page = await ctx.newPage();
      try {
        await page.setViewport(v.vp);
        if (v.touch) await page.setUserAgent(UA);
        await page.goto(b.BASE + '/start', { waitUntil: 'domcontentloaded' });
        for (let i = 0; i < 20; i++) { await sleep(500); if (await page.$('[data-testid="start-stage-5"]')) break; }
        await sleep(500);
        const r = await page.evaluate(async () => {
          const out = [];
          for (let n = 1; n <= 5; n++) {
            const el = document.querySelector(`[data-testid="start-stage-${n}"]`);
            if (!el) { out.push({ n, found: false }); continue; }
            el.scrollIntoView({ block: 'center' });
            await new Promise((ok) => setTimeout(ok, 120));
            const rr = el.getBoundingClientRect();
            const hit = document.elementFromPoint(rr.left + 30, rr.top + 30);
            out.push({ n, found: true, vis: !!hit && el.contains(hit), text: (el.textContent || '').length });
          }
          return { rows: out, overflow: document.documentElement.scrollWidth - window.innerWidth, h1: (document.querySelector('h1') || {}).textContent };
        });
        // 상단에서 «시작 가이드» 에 닿는다 (2026-10-12 GNB 정리 — 데스크탑은 «리소스» 묶음 안, 폰·태블릿은 메뉴 시트 안)
        const visibleStart = () => page.evaluate(() => {
          const a = [...document.querySelectorAll('header a[href="/start/"]')].find((x) => { const r = x.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
          if (!a) return false; const r = a.getBoundingClientRect(); const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!h && a.contains(h);
        });
        let how = null; let ok = false;
        const res = await page.$('[data-testid="landing-gnb-resources"]');
        const resVisible = res ? await res.evaluate((x) => x.getBoundingClientRect().width > 0) : false;
        if (resVisible) { await res.click(); await sleep(300); how = 'resources'; ok = await visibleStart(); }
        else {
          const btn = await page.$('header button[aria-label]');
          if (btn) { await btn.click(); await sleep(400); how = 'sheet'; ok = await visibleStart(); }
        }
        push(`${v.key} · ⑩ 랜딩 상단에서 «시작 가이드» 에 닿음(${how})`, ok, JSON.stringify({ how, ok }));
        push(`${v.key} · ⑩ 랜딩 /start 다섯 단계 보임 · 가로 넘침 없음`,
          r.rows.every((x) => x.found && x.vis && x.text > 40) && r.overflow <= 0 && !!r.h1, JSON.stringify(r));
      } catch (e) {
        push(`${v.key} · ⑩ 랜딩 오류`, false, e.message.slice(0, 200));
      } finally { await page.close().catch(() => {}); await ctx.close().catch(() => {}); }
    }
    // ⑪ 데스크탑 GNB 경계 폭 — 메뉴 6개 + 리소스 묶음 + 우측 [문의][로그인][무료로 시작]이 한 줄, 숨는 항목 없음
    for (const w of [1024, 1100, 1280]) {   // 1023 이하는 메뉴 시트(⑩ 태블릿이 잰다)
      const ctx = await browser.createBrowserContext();
      const page = await ctx.newPage();
      try {
        await page.setViewport({ width: w, height: 800 });
        await page.goto(b.BASE + '/features', { waitUntil: 'domcontentloaded' });
        for (let i = 0; i < 20; i++) { await sleep(400); if (await page.$('[data-testid="landing-gnb-resources"]')) break; }
        await sleep(400);
        const g = await page.evaluate(() => {
          const navEl = document.querySelector('header nav');
          if (!navEl) return { found: false };
          const header = navEl.closest('header');
          const items = [...header.querySelectorAll('nav a, nav button, [data-testid="landing-gnb-contact"], a[href="/login"], a[href="/register"]')].filter((x) => x.getBoundingClientRect().width > 0);
          const hrefs = [...navEl.querySelectorAll('a')].filter((x) => x.getBoundingClientRect().width > 0).map((x) => x.getAttribute('href'));
          const hr = header.getBoundingClientRect();
          const mids = items.map((x) => { const q = x.getBoundingClientRect(); return Math.round(q.top + q.height / 2); });
          const clipped = items.filter((x) => { const q = x.getBoundingClientRect(); return q.right > hr.right + 1 || q.left < hr.left - 1; }).length;
          const hidden = items.filter((x) => { const q = x.getBoundingClientRect(); const h = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2); return !h || !x.contains(h); }).length;
          return { found: true, hrefs, n: items.length, oneLine: Math.max(...mids) - Math.min(...mids) <= 2, clipped, hidden, docOverflow: document.documentElement.scrollWidth - window.innerWidth,
            nowrap: items.every((x) => x.getBoundingClientRect().height <= 37) };
        });
        // 2026-12-29 D144 — «컨설팅»(/service)은 푸터로 옮김. 상단은 이 여섯 개 그대로여야 한다(canary-landing-gnb ① 과 같은 목록)
        const want = '/features/,/security/,/pricing/,/insights/,/about/,/app/';
        push(`${w}px · ⑪ GNB 한 줄 · 메뉴 6개+리소스 · 문의 버튼 · 잘림·가림·가로 넘침 없음`,
          g.found && g.hrefs.join(',') === want && g.n >= 8 && g.oneLine && g.clipped === 0 && g.hidden === 0 && g.docOverflow <= 0 && g.nowrap, JSON.stringify(g));
      } catch (e) {
        push(`${w}px · ⑪ 오류`, false, e.message.slice(0, 200));
      } finally { await page.close().catch(() => {}); await ctx.close().catch(() => {}); }
    }
  } catch (e) {
    push('오류', false, e.message.slice(0, 300));
  } finally {
    if (browser) await browser.close().catch(() => {});
    const del = (model, ids) => (ids.length ? model.destroy({ where: { id: ids }, force: true }).catch((e) => console.warn('cleanup', e.message)) : null);
    if (made.convs.length) await M.Message.destroy({ where: { conversation_id: made.convs } }).catch(() => {});
    await del(M.Conversation, made.convs);
    if (made.tasks.length) await sequelize.query('DELETE FROM task_status_history WHERE task_id IN (?)', { replacements: [made.tasks] }).catch(() => {});
    await del(M.Task, made.tasks);
    await del(M.BusinessMemberPermission, made.perms);
    await del(M.AgentGrant, made.grants);
    await del(M.RefreshToken, made.rts);
    await del(M.PushSubscription, made.push);
    await del(M.ExternalConnection, made.conns);
    await del(M.EmailAccount, made.mail);
    await del(M.Client, made.clients);
    if (made.users.length) await M.RefreshToken.destroy({ where: { user_id: made.users } }).catch(() => {});
    if (made.biz) {
      await sequelize.query('UPDATE users SET active_business_id = NULL WHERE id IN (?)', { replacements: [made.users] }).catch(() => {});
      await M.BusinessMember.unscoped().destroy({ where: { id: made.members } }).catch((e) => console.warn('cleanup bm', e.message));
      // 감사 행을 먼저 — 워크스페이스를 지우면 FK(SET NULL)가 business_id 를 비워 health-check [retention] 고아 행이 된다(2026-12-15)
      await sequelize.query('DELETE FROM audit_logs WHERE business_id = ?', { replacements: [made.biz] }).catch((e) => console.warn('cleanup audit', e.message));
      await M.Business.destroy({ where: { id: made.biz } }).catch((e) => console.warn('cleanup biz', e.message));
    }
    await del(M.User, made.users);
  }
  return results;
}

module.exports = { name: '시작 안내 체크리스트 (M3-d) + 팀 적응 단계 — 묶음·자격·단계 양성/음성·사람별 닫기 · 대시보드/설정 3폭 · 랜딩 /start', run };
