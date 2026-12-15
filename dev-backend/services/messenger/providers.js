// 메신저 발송 어댑터 두 개 — 카카오 알림톡(딜러: 솔라피) · WhatsApp Cloud API.
//   ★ 키가 없으면 그 채널은 **꺼진 것**(configured=false) — 가짜 발송 모드는 없다(mock 금지).
//   ★ 요청마다 10초 제한 · 재시도 없음(호출부가 failed 로 적는다).
//   딜러·Meta 의 인자 이름은 공식 문서 기준(솔라피 messages v4 · Graph API messages) — 실키로 첫 발송 때 확인(설계 §11 «딜러 확인»).
const crypto = require('crypto');

const TIMEOUT_MS = 10000;
const COST_KRW = { kakao: 13, whatsapp: 16 };   // 추정 — 알림톡 13원(1만 건 미만) · WA utility 약 $0.011

function env(k) { return (process.env[k] || '').trim(); }

const { templateId } = require('./templates');

// 발신 채널(카카오 발신프로필) — 용도마다 고른다. 지금은 PlanQ 채널 하나(A-1·A-2). 고객 알림(B)은 따로 둔다(v3 §2 — 한 업체의 신고가 직원 알림까지 끊지 않게).
//   KAKAO_PFID_BIZ 는 아직 만들지 않는다(솔라피 답 뒤) — 없으면 biz 용도는 «준비 안 됨».
function senderProfile(purpose) {
  if (purpose === 'biz') return env('KAKAO_PFID_BIZ') ? { name: 'planq_biz', pfId: env('KAKAO_PFID_BIZ') } : null;
  return env('KAKAO_PFID') ? { name: 'planq', pfId: env('KAKAO_PFID') } : null;
}

const kakao = {
  // generic 양식(제목 없음)이 있어야 보낼 수 있다 — 다른 양식이 없으면 generic 으로 떨어진다
  configured() { return !!(env('SOLAPI_API_KEY') && env('SOLAPI_API_SECRET') && senderProfile('alert') && templateId('kakao', 'generic')); },
  authHeader() {
    const date = new Date().toISOString();
    const salt = crypto.randomBytes(16).toString('hex');
    const sig = crypto.createHmac('sha256', env('SOLAPI_API_SECRET')).update(date + salt).digest('hex');
    return `HMAC-SHA256 apiKey=${env('SOLAPI_API_KEY')}, date=${date}, salt=${salt}, signature=${sig}`;
  },
  // code: templates.CODES 의 양식 이름 · vars: { '#{워크스페이스}': '…', … } — 템플릿 빈칸 이름 그대로 · purpose: 발신 채널 고르기
  async send({ to, code, vars, purpose = 'alert' }) {
    const tpl = templateId('kakao', code);
    if (!tpl) return { ok: false, ours: true, status: 0, error: `template_missing:${code}` };
    const sender = senderProfile(purpose);
    if (!sender) return { ok: false, ours: true, status: 0, error: `sender_missing:${purpose}` };
    const body = {
      message: {
        to: to.replace(/^\+82/, '0').replace(/^\+/, ''),
        ...(env('SOLAPI_FROM') ? { from: env('SOLAPI_FROM') } : {}),
        type: 'ATA',
        kakaoOptions: { pfId: sender.pfId, templateId: tpl, variables: vars, disableSms: true },   // ★ 문자 대체 끄기 — 요청마다(§11 비차단 8)
      },
    };
    const r = await postJson('https://api.solapi.com/messages/v4/send', body, { Authorization: this.authHeader() }, (j) => j && (j.messageId || j.groupId));
    return { ...r, sender: sender.name };
  },
};

const whatsapp = {
  configured() { return !!(env('WA_PHONE_NUMBER_ID') && env('WA_ACCESS_TOKEN') && templateId('whatsapp', 'generic')); },
  // params: 본문 빈칸 배열(순서대로) · buttonParam: URL 버튼 꼬리(경로) 또는 인증 코드
  async send({ to, code, params, buttonParam, lang, purpose = 'alert' }) {
    if (purpose === 'biz') return { ok: false, ours: true, status: 0, error: 'sender_missing:biz' };   // 고객 알림 WhatsApp 은 보류(v3 §1)
    const name = templateId('whatsapp', code);
    if (!name) return { ok: false, ours: true, status: 0, error: `template_missing:${code}` };
    const components = [{ type: 'body', parameters: params.map((text) => ({ type: 'text', text: String(text) })) }];
    if (buttonParam) components.push({ type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: String(buttonParam) }] });
    const body = {
      messaging_product: 'whatsapp', to: to.replace(/^\+/, ''), type: 'template',
      template: { name, language: { code: lang === 'en' ? 'en' : 'ko' }, components },
    };
    const ver = env('WA_GRAPH_VERSION') || 'v21.0';
    const r = await postJson(`https://graph.facebook.com/${ver}/${env('WA_PHONE_NUMBER_ID')}/messages`, body,
      { Authorization: `Bearer ${env('WA_ACCESS_TOKEN')}` }, (j) => j && j.messages && j.messages[0] && j.messages[0].id);
    return { ...r, sender: 'planq_wa' };
  },
};

// 결과 분류: ours = 우리 설정 문제(인증·템플릿·한도) → 채널 30분 멈춤 · 그 밖 실패 = 받는 쪽/일시 문제
async function postJson(url, body, headers, pickId) {
  // 스테이징(운영 사본) 서버 — 메신저로 내보내지 않는다(utils/stagingSwitches · env 없으면 그대로)
  if (require('../../utils/stagingSwitches').outboundDisabled()) throw new Error('outbound_disabled');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), signal: ctrl.signal });
    let j = null; try { j = await res.json(); } catch { /* 본문 없음 */ }
    if (res.ok) return { ok: true, status: res.status, id: pickId(j) || null };
    const msg = String((j && (j.errorMessage || j.message || (j.error && j.error.message))) || `HTTP ${res.status}`).slice(0, 400);
    const ours = res.status === 401 || res.status === 403 || res.status === 429 || /template|auth|token|permission|pfId|channel/i.test(msg);
    return { ok: false, ours, status: res.status, error: msg };
  } catch (e) {
    return { ok: false, ours: false, status: 0, error: e.name === 'AbortError' ? 'timeout' : String(e.message).slice(0, 400) };
  } finally { clearTimeout(timer); }
}

const PROVIDERS = { kakao, whatsapp };
module.exports = { PROVIDERS, COST_KRW, senderProfile, configured: (ch) => !!PROVIDERS[ch] && PROVIDERS[ch].configured() };
