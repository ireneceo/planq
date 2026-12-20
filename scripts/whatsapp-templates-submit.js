// WhatsApp 알림 양식 9종(ko·en) 심사 신청 — set-whatsapp-env.sh submit 이 GRAPH_JS_HEAD 뒤에 붙여 대상 서버 node 로 보낸다.
//   문구 정본: docs/messenger-integration/STEP1_OUTBOUND_NOTIFY_DESIGN_v3_DRAFT.md §3 묶음 1 · §8(pay_overdue).
//   빈칸 순서 = dev-backend/services/messenger/templates.js CODES[code].vars 순서({{1}}, {{2}} …) — 바꾸면 둘 다 같이.
//   버튼 = URL 1개 https://planq.kr/{{1}} (꼬리 경로) · verify 는 인증(AUTHENTICATION) 양식 + 코드 복사 버튼.
//   이미 있는 이름·언어는 건너뛴다(다시 실행해도 안전). 고객에게 아무것도 보내지 않는다 — Meta 에 심사 신청만.
const NAME = (c) => 'planq_' + c + '_v1';
const BTN = { ko: 'PlanQ 에서 보기', en: 'View in PlanQ' };
const BTN_PLAN = { ko: '플랜 확인', en: 'View plan' };
const T = {
  generic: {
    ko: '[PlanQ] {{1}} 워크스페이스에서 확인할 알림이 도착했습니다. PlanQ 에서 확인해 주세요.\n\n회원님이 설정한 알림 수신에 따라 발송된 메시지입니다.',
    en: '[PlanQ] You have a new notification in the {{1}} workspace. Please check it in PlanQ.\n\nThis message was sent based on your notification settings.',
    ex: [['워프로랩'], ['Acme']],
  },
  task: {
    ko: '[PlanQ] {{1}} 워크스페이스에서 회원님께 업무 알림이 도착했습니다.\n\n■ 업무: {{2}}\n\n회원님이 설정한 알림 수신에 따라 발송된 메시지입니다.',
    en: '[PlanQ] You have a new task notification in the {{1}} workspace.\n\n■ Task: {{2}}\n\nThis message was sent based on your notification settings.',
    ex: [['워프로랩', '1월 견적서 검토'], ['Acme', 'Review January quote']],
  },
  mention: {
    ko: '[PlanQ] {{1}} 워크스페이스에서 회원님을 언급한 글이 있습니다. PlanQ 에서 내용을 확인해 주세요.\n\n회원님이 설정한 알림 수신에 따라 발송된 메시지입니다.',
    en: '[PlanQ] Someone mentioned you in the {{1}} workspace. Please check it in PlanQ.\n\nThis message was sent based on your notification settings.',
    ex: [['워프로랩'], ['Acme']],
  },
  event: {
    ko: '[PlanQ] {{1}} 워크스페이스의 일정 알림입니다.\n\n■ 일정: {{2}}\n■ 시작: {{3}}\n\n회원님이 설정한 알림 수신에 따라 발송된 메시지입니다.',
    en: '[PlanQ] This is an event reminder from the {{1}} workspace.\n\n■ Event: {{2}}\n■ Starts: {{3}}\n\nThis message was sent based on your notification settings.',
    ex: [['워프로랩', '주간 회의', '1월 5일 오전 10:00'], ['Acme', 'Weekly meeting', 'Jan 5, 10:00 AM']],
  },
  sign: {
    ko: '[PlanQ] {{1}} 워크스페이스에서 서명 관련 알림이 도착했습니다. PlanQ 에서 확인해 주세요.\n\n회원님이 설정한 알림 수신에 따라 발송된 메시지입니다.',
    en: '[PlanQ] You have a signature notification in the {{1}} workspace. Please check it in PlanQ.\n\nThis message was sent based on your notification settings.',
    ex: [['워프로랩'], ['Acme']],
  },
  bundle: {
    ko: '[PlanQ] {{1}} 워크스페이스에서 아직 확인하지 않은 알림이 {{2}}건 있습니다. PlanQ 에서 확인해 주세요.\n\n회원님이 설정한 알림 수신에 따라 발송된 메시지입니다.',
    en: '[PlanQ] You have unread notifications in the {{1}} workspace (count: {{2}}). Please check them in PlanQ.\n\nThis message was sent based on your notification settings.',
    ex: [['워프로랩', '3'], ['Acme', '3']],
  },
  pay_overdue: {
    ko: '[PlanQ] {{1}} 워크스페이스의 {{2}} 이용 기간이 끝났고 결제가 아직 확인되지 않았습니다.\n\n■ 무료 플랜 전환 예정일: {{3}}\n\n그 전에 결제하시면 지금처럼 이어서 쓰실 수 있습니다. 결제 화면에서 확인해 주세요.',
    en: '[PlanQ] The {{2}} plan period for the {{1}} workspace has ended and payment has not been confirmed yet.\n\n■ Scheduled switch to the Free plan: {{3}}\n\nIf you pay before then, you can keep using it as you do now. Please check the billing page.',
    ex: [['워프로랩', '베이직', '2027년 1월 12일'], ['Acme', 'Basic', 'Jan 12, 2027']],
    btn: BTN_PLAN,
  },
  trial_end: {
    ko: '[PlanQ] {{1}} 워크스페이스의 체험 기간이 {{2}}에 종료됩니다.\n\n종료 후에는 무료 플랜으로 전환되며, 일부 기능과 한도가 달라집니다. 이용 중인 플랜 정보를 확인해 주세요.',
    en: '[PlanQ] The trial period for the {{1}} workspace ends on {{2}}.\n\nAfter that, the workspace switches to the Free plan and some features and limits change. Please check your plan details.',
    ex: [['워프로랩', '2027년 1월 12일'], ['Acme', 'Jan 12, 2027']],
    btn: BTN_PLAN,
  },
};
const PATH_EX = { generic: 'notifications', task: 'tasks?task=12', mention: 'notifications', event: 'calendar', sign: 'notifications', bundle: 'notifications', pay_overdue: 'business/settings/plan', trial_end: 'business/settings/plan' };

function body(code, lang) {
  const t = T[code]; const i = lang === 'ko' ? 0 : 1;
  return [
    { type: 'BODY', text: t[lang], example: { body_text: [t.ex[i]] } },
    { type: 'BUTTONS', buttons: [{ type: 'URL', text: (t.btn || BTN)[lang], url: 'https://planq.kr/{{1}}', example: ['https://planq.kr/' + PATH_EX[code]] }] },
  ];
}
function verifyBody() {
  // 인증 양식 문구는 Meta 고정(«{{1}}은(는) 인증 코드입니다» 꼴) — 우리는 보안 문구·유효 시간·복사 버튼만 고른다. 유효 10분 = contacts.js CODE_TTL_MIN.
  return [
    { type: 'BODY', add_security_recommendation: true },
    { type: 'FOOTER', code_expiration_minutes: 10 },
    { type: 'BUTTONS', buttons: [{ type: 'OTP', otp_type: 'COPY_CODE' }] },
  ];
}

(async () => {
  if (!TOKEN || !WABA) { console.log('  ✗ 토큰·WABA(메시징 계정) ID 가 없습니다 — 먼저 keys'); process.exit(1); }
  const have = await graph('GET', WABA + '/message_templates?fields=name,language,status&limit=200');
  if (!have.ok) { console.log('  ✗ 양식 목록 조회 실패 — 신청하지 않았습니다:', err(have)); process.exit(1); }
  const exists = new Set((have.j.data || []).map((x) => x.name + '/' + x.language));
  const codes = ['verify', 'generic', 'task', 'mention', 'event', 'sign', 'bundle', 'trial_end', 'pay_overdue'];
  let made = 0, skip = 0, fail = 0;
  for (const code of codes) {
    for (const lang of ['ko', 'en']) {
      const name = NAME(code);
      if (exists.has(name + '/' + lang)) { skip++; console.log('  · 이미 있음', name + '/' + lang); continue; }
      const payload = code === 'verify'
        ? { name, language: lang, category: 'AUTHENTICATION', components: verifyBody() }
        : { name, language: lang, category: 'UTILITY', components: body(code, lang) };
      const r = await graph('POST', WABA + '/message_templates', payload);
      if (r.ok && r.j.id) { made++; console.log('  ✓ 신청', name + '/' + lang, '→', r.j.status || '?', r.j.category ? '(' + r.j.category + ')' : ''); }
      else { fail++; console.log('  ✗ 실패', name + '/' + lang, '—', err(r)); }
    }
  }
  console.log('  신청 ' + made + ' · 이미 있음 ' + skip + ' · 실패 ' + fail + ' (모두 18 = 9종 × ko·en)');
  process.exit(fail ? 1 : 0);
})();
