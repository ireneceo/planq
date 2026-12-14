// 메신저 메시지 양식(카카오 알림톡 템플릿 · WhatsApp 템플릿) 한 곳 — v3 초안 §3 묶음 1 · §7-1(Fable DESIGN-FIX).
//   ★ 양식은 «고정 사실 문장 + 빈칸 몇 개» — 빈칸만 있는 양식은 심사에서 반려된다(옛 planq_alert_v1 을 이걸로 바꿈).
//   ★ 양식이 서버에 없으면(키 미설정·심사 반려) 제목 없는 generic 으로 떨어진다 — 제목 빈칸이 든 양식이 반려돼도 보낼 수 있게(§6-5).
//   카카오 빈칸 이름 = 템플릿에 등록한 #{이름} 그대로 · WhatsApp = 본문 빈칸 순서({{1}}, {{2}} …) + URL 버튼 꼬리 1개.
//   환경값: KAKAO_TPL_<CODE 대문자>(템플릿 id) · WA_TPL_<CODE 대문자>(템플릿 이름).
const CODES = {
  generic:     { purpose: 'alert',   vars: ['워크스페이스'], button: true },
  task:        { purpose: 'alert',   vars: ['워크스페이스', '제목'], button: true, titled: true },
  mention:     { purpose: 'alert',   vars: ['워크스페이스'], button: true },
  event:       { purpose: 'alert',   vars: ['워크스페이스', '제목', '시각'], button: true, titled: true },
  sign:        { purpose: 'alert',   vars: ['워크스페이스'], button: true },
  bundle:      { purpose: 'alert',   vars: ['워크스페이스', '건수'], button: true },
  verify:      { purpose: 'verify',  vars: ['인증번호'], button: false },
  pay_overdue: { purpose: 'account', vars: ['워크스페이스', '플랜', '종료일'], button: true },
  trial_end:   { purpose: 'account', vars: ['워크스페이스', '종료일'], button: true },
};

// 알림 종류 → 양식. 알림 행에는 «컨펌 요청» 같은 세부 종류 칸이 없어 업무는 task 하나로 보낸다(review 양식은 두지 않음 — 문서 §7 기록).
const BY_KIND = { task: 'task', mention: 'mention', comment_mention: 'mention', event: 'event', signature: 'sign', leave: 'generic' };

const env = (k) => (process.env[k] || '').trim();
function templateId(channel, code) {
  return env(`${channel === 'kakao' ? 'KAKAO_TPL_' : 'WA_TPL_'}${String(code).toUpperCase()}`);
}

/** 알림 한 통의 양식 — 가린 제목·양식 없음이면 generic. 돌려주는 값 { code, titled } */
function pickAlertTemplate(channel, { eventKind, titleMasked, bundle }) {
  if (bundle) return templateId(channel, 'bundle') ? 'bundle' : 'generic';
  const code = BY_KIND[eventKind] || 'generic';
  if (CODES[code].titled && titleMasked) return 'generic';
  return templateId(channel, code) ? code : 'generic';
}

/** 빈칸 값 — values 는 { 워크스페이스, 제목, 시각, 건수, 인증번호, 플랜, 종료일 } · path 는 버튼 꼬리(앞 / 없음) */
function buildVars(channel, code, values, path) {
  const spec = CODES[code];
  if (!spec) throw new Error(`unknown template ${code}`);
  const vals = spec.vars.map((k) => String(values[k] == null ? '' : values[k]).slice(0, k === '제목' ? 60 : 40));
  if (channel === 'kakao') {
    const out = {};
    spec.vars.forEach((k, i) => { out[`#{${k}}`] = vals[i]; });
    if (spec.button) out['#{경로}'] = path || 'notifications';
    return { vars: out };
  }
  return { params: vals, buttonParam: spec.button ? (path || 'notifications') : (code === 'verify' ? vals[0] : null) };
}

module.exports = { CODES, BY_KIND, templateId, pickAlertTemplate, buildVars };
