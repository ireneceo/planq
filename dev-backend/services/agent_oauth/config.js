// AI 에이전트 연동(#439) — 주소·scope·provider 허용목록의 **한 곳**.
//   설계 docs/AI_AGENT_INTEGRATION_DESIGN.md §4.
//
//   Resource(MCP)  = {APP_URL}/agent/mcp
//   Issuer(AS)     = {APP_URL}/agent         ← 엔드포인트는 전부 /agent/* 아래(최상위 /register 는 회원가입 화면이라 겹친다)
//   동의 화면       = {APP_URL}/connect/agent?request=<id>
const { appUrl } = require('../../utils/appUrl');
const APP_URL = appUrl().replace(/\/+$/, '');

const ISSUER = `${APP_URL}/agent`;
const RESOURCE = `${APP_URL}/agent/mcp`;
const CONSENT_URL = `${APP_URL}/connect/agent`;

// scope — 툴마다 필요한 scope 한 줄. 동의 화면은 «읽기만 / 읽기+쓰기» 두 묶음으로만 보여준다(설계 §4.4).
// chat:read · chat:write — 2026-12-10 추가(내부 대화방 읽기·글 올리기, docs/AGENT_CHAT_SEND_DESIGN.md). 이미 연결된 앱은 다시 연결해야 생긴다.
const READ_SCOPES = ['tasks:read', 'notes:read', 'clients:read', 'projects:read', 'schedule:read', 'chat:read'];
// docs:write · files:write — 2026-10-05 추가(문서 쓰기·파일 올리기). 이미 연결된 앱의 grant 에는 없다 →
//   **다시 연결해야** 생긴다. 동의 화면 문구가 «업무·메모» 였던 grant 를 조용히 넓히지 않는다.
// projects:write — 2026-10-07 추가(create_project, Fable B 판정 2). 같은 이유로 이미 연결된 앱은 다시 연결해야 생긴다
//   (동의 화면 문구에 «프로젝트를 만든다» 가 들어갔다 — 옛 동의를 조용히 넓히지 않는다).
const WRITE_SCOPES = ['tasks:write', 'notes:write', 'schedule:write', 'docs:write', 'files:write', 'projects:write', 'clients:write', 'chat:write'];
// 별도 동의(opt-in) — 묶음(읽기만/읽기+쓰기)에 **들지 않는다**(설계 docs/AI_AGENT_M3_DESIGN.md §3.1).
//   동의 화면의 체크박스를 켰을 때만 붙는다. 묶음 밖이라 이미 받은 연결(grant)은 자동으로 넓어지지 않는다.
//   mail:read          — 메일 조회(M3-a). 워크스페이스 스위치 permissions.ai_agent.mail 이 꺼지면 호출 때 거절.
//   mail_drafts:write  — 답장 초안(M3-c). mail:read 없이는 붙지 않는다.
//   chat_customer:write — 고객이 있는 대화방에 글 올리기(2026-12-10 · docs/AGENT_CHAT_SEND_DESIGN.md §5-A). chat:write(읽기+쓰기 묶음) 없이는 붙지 않는다.
//   mail:send          — 저장된 답장 초안 보내기(2026-12-10 · 같은 설계 §5-B). mail_drafts:write 없이는 붙지 않는다.
//   mail_new:send      — 저장된 새 메일 초안 보내기(2026-12-19 · docs/AGENT_MAIL_NEW_SEND_DESIGN.md). mail:send 없이는 붙지 않는다(위험의 포함 관계).
const OPT_IN_SCOPES = ['mail:read', 'mail_drafts:write', 'chat_customer:write', 'mail:send', 'mail_new:send'];
const BUNDLE_SCOPES = [...READ_SCOPES, ...WRITE_SCOPES];
// 디스커버리(scopes_supported)에 보여야 하므로 ALL 에는 넣는다 — 부여 판단은 grants.grantedScopes 가 묶음과 체크박스로 한다.
const ALL_SCOPES = [...BUNDLE_SCOPES, ...OPT_IN_SCOPES];

// 나중에 생긴 scope 를 사람 말로 — «다시 연결하면 무엇이 생기나» 안내의 한 곳(2026-10-21, Irene: "어떤 기능을 추가했고
//   다시 연결하는 거 추천한다고 … 자연스럽게"). get_context·권한 거절·프로필 화면이 같은 표를 읽는다.
//   ★ 묶음(READ/WRITE)에 scope 를 새로 더하면 **여기에 한 줄을 같이 더한다** — 없으면 그 scope 이름이 그대로 보인다.
//   en 은 AI 앱이 받는 문장(모델이 사용자 언어로 옮겨 말한다) · 화면 문구는 i18n profile aiApps.ability.<scope>.
const SCOPE_ABILITIES = {
  'docs:write': { since: '2026-10-05', en: 'create and edit documents in Q docs' },
  'files:write': { since: '2026-10-05', en: 'save files and text to PlanQ (including files the AI made), create folders and sort files into them' },
  'projects:write': { since: '2026-10-07', en: 'create projects and their groups (workstreams)' },
  'clients:write': { since: '2026-11-27', en: 'add new clients and inquiries to Q sale' },
  'chat:read': { since: '2026-12-10', en: 'read your Q talk chat rooms and messages' },
  'chat:write': { since: '2026-12-10', en: 'post messages to internal Q talk chat rooms after you confirm' },
};

// provider adapter — **인증 모양과 메타만** 다르다. 툴·정책은 services/agent 레지스트리 한 벌.
//   redirectHosts 밖의 redirect_uri 는 등록(DCR)부터 거절한다 — 인가 코드를 남의 서버로 빼돌리는 문을 닫는다.
const PROVIDERS = {
  openai: { id: 'openai', label: 'ChatGPT', redirectHosts: ['chatgpt.com', 'chat.openai.com'] },
  anthropic: { id: 'anthropic', label: 'Claude', redirectHosts: ['claude.ai', 'claude.com'] },
  // Claude Code·로컬 개발 도구 — loopback 만(포트 무관). https 가 아니어도 되는 유일한 경우.
  local: { id: 'local', label: 'Local app', redirectHosts: ['localhost', '127.0.0.1'], loopback: true },
};

/** redirect_uri 가 어느 provider 의 것인지. 허용 밖이면 null. */
function providerForRedirect(uri) {
  let u;
  try { u = new URL(uri); } catch { return null; }
  for (const p of Object.values(PROVIDERS)) {
    if (!p.redirectHosts.includes(u.hostname)) continue;
    if (p.loopback) { if (u.protocol === 'http:' || u.protocol === 'https:') return p; continue; }
    if (u.protocol === 'https:') return p;
  }
  return null;
}

// 모든 사용자·계정·조직이 **같이 쓰는** 돌아갈 주소 — 이 주소로는 «같은 앱(같은 커넥터)» 을 가를 수 없다(2026-12-06).
//   운영 실측: Irene 의 Claude 연결 둘(기본 워크스페이스 1 / 21)이 둘 다 claude.ai/api/mcp/auth_callback 이라
//   한쪽을 연결할 때마다 다른 쪽을 «같은 앱» 으로 닫았다 — 11-16~12-03 사이 13번 서로 끊음(감사 reason client).
//   ChatGPT 커넥터는 커넥터마다 주소가 다르다(connector/oauth/<id>) — 그쪽은 주소로 묶는 것이 맞다.
//   grants.supersedeSiblings 가 이 목록의 주소면 client_id 가 같을 때만 같은 앱으로 본다.
const SHARED_REDIRECT_URIS = [
  'https://claude.ai/api/mcp/auth_callback',
  'https://claude.com/api/mcp/auth_callback',
  'https://chatgpt.com/connector_platform_oauth_redirect',
];
const isSharedRedirect = (uri) => SHARED_REDIRECT_URIS.includes(String(uri || '').replace(/\/+$/, ''));

const ACCESS_TTL_SEC = 60 * 60;            // 1시간 — 매 호출 grant 를 다시 읽으므로 해제는 즉시 반영된다
const REFRESH_TTL_MS = 90 * 24 * 3600 * 1000;   // 90일 sliding
const AUTHREQ_TTL_MS = 10 * 60 * 1000;     // 동의 화면에서 머무를 수 있는 시간
const CODE_TTL_MS = 2 * 60 * 1000;         // 인가 코드
const CODE_MAX_ATTEMPTS = 5;

const enabled = () => String(process.env.AGENT_ENABLED || '0') === '1';
const writeEnabled = () => String(process.env.AGENT_WRITE_ENABLED || '0') === '1';
// 표면별 스위치 한 곳(docs/CUE_REGISTRY_FOLD_DESIGN.md A) — 외부 AI 앱은 AGENT_*, 앱 안 Cue 는 CUE_TOOLS_ENABLED.
//   외부를 꺼도 Cue 는 살아야 하고, 그 반대도 같다.
const cueEnabled = () => String(process.env.CUE_TOOLS_ENABLED || '1') !== '0';
// Cue 에이전트 서버 실행(p.serverRun — 서버가 만든 신원만)도 PlanQ 안에서 도는 일이라 같은 갈래다
const inApp = (p) => !!p && (p.provider === 'cue' || p.serverRun === true);
const enabledFor = (p) => (inApp(p) ? cueEnabled() : enabled());
const writeEnabledFor = (p) => (inApp(p) ? cueEnabled() : writeEnabled());

function tokenSecret() {
  const s = process.env.AGENT_TOKEN_SECRET;
  // 비밀이 없거나 브라우저 세션 비밀과 같으면 켜지 않는다 — 같은 값이면 에이전트 토큰이 세션 표면에 들어갈 수 있다.
  if (!s || s.length < 32 || s === process.env.JWT_SECRET) return null;
  return s;
}

module.exports = {
  APP_URL, ISSUER, RESOURCE, CONSENT_URL,
  READ_SCOPES, WRITE_SCOPES, OPT_IN_SCOPES, BUNDLE_SCOPES, ALL_SCOPES, SCOPE_ABILITIES, PROVIDERS, providerForRedirect,
  SHARED_REDIRECT_URIS, isSharedRedirect,
  ACCESS_TTL_SEC, REFRESH_TTL_MS, AUTHREQ_TTL_MS, CODE_TTL_MS, CODE_MAX_ATTEMPTS,
  enabled, writeEnabled, enabledFor, writeEnabledFor, cueEnabled, tokenSecret,
};
