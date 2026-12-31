// SNS 계정 연결 — 공급자별 OAuth 끝점·스코프·토큰 교환·갱신 한 벌 (docs/SNS_PUBLISH_DESIGN.md §5 · DEMO_VIDEO_DESIGN §21.8 비차단 10).
//   끝점은 2026-12-06 공식 문서로 확인했다(아래 출처). 추측한 끝점은 두지 않는다.
//   앱 자격은 .env `SOCIAL_<PROVIDER>_CLIENT_ID` · `SOCIAL_<PROVIDER>_CLIENT_SECRET` — 없으면 configured()=false → 연결 시작 400 not_configured.
//   PKCE: 네 공급자 모두 서버(비밀값 보유) 웹 흐름 문서에 PKCE 가 없다 → state(1회 소비, ephemeralStore)로만 묶는다.
//
// 출처
//   Threads   인가·교환  https://developers.facebook.com/docs/threads/get-started/get-access-tokens-and-permissions
//             장기·갱신  https://developers.facebook.com/docs/threads/get-started/long-lived-tokens
//   Instagram (2026-12-13 · docs/SNS_LANG_CAROUSEL_DESIGN.md §1 — 비즈니스용 Facebook 로그인 + 구성 config_id · IG 프로페셔널 계정이 Facebook 페이지에 연결돼 있어야 함)
//             구성(config_id · scope 안 보냄)  https://developers.facebook.com/docs/facebook-login/facebook-login-for-business
//             대화창·교환  https://developers.facebook.com/docs/facebook-login/guides/advanced/manual-flow
//             IG 계정 찾기(/me/accounts → /{page}?fields=instagram_business_account)  https://developers.facebook.com/docs/instagram-platform/instagram-api-with-facebook-login/get-started
//             앱 자격 = Meta 앱 PlanQ 의 앱 ID·시크릿(SOCIAL_META_APP_ID/SECRET) + 구성 ID(SOCIAL_INSTAGRAM_CONFIG_ID) — 셋 다 있어야 configured
//   Facebook  로그인 대화창·교환  https://developers.facebook.com/docs/facebook-login/guides/advanced/manual-flow
//             장기 사용자 토큰 → 페이지 토큰(만료 없음)  https://developers.facebook.com/docs/facebook-login/guides/access-tokens/get-long-lived
//             영상 게시 권한  https://developers.facebook.com/docs/graph-api/reference/page/videos/ (Requirements — pages_manage_posts·pages_read_engagement·pages_show_list)
//   LinkedIn  인가·교환  https://learn.microsoft.com/en-us/linkedin/shared/authentication/authorization-code-flow
//             갱신(승인된 파트너만)  https://learn.microsoft.com/en-us/linkedin/shared/authentication/programmatic-refresh-tokens
//             회사 페이지 관리자 찾기  https://learn.microsoft.com/en-us/linkedin/marketing/community-management/organizations/organization-access-control-by-role
//   YouTube   (2026-12-12 확인 · docs/SNS_AUTOPILOT_DESIGN.md §0·§2.1)
//             서버 웹 흐름(인가·교환·갱신·access_type=offline·prompt=consent)  https://developers.google.com/youtube/v3/guides/auth/server-side-web-apps
//             채널 찾기  https://developers.google.com/youtube/v3/docs/channels/list  (part=snippet&mine=true)
//             스코프  youtube.upload(올리기) + youtube.readonly(올린 뒤 상태·채널) — 지우기·고치기 권한(youtube·youtube.force-ssl)은 받지 않는다
//             앱 자격은 로그인용 GOOGLE_CLIENT_ID 와 따로(SOCIAL_YOUTUBE_CLIENT_ID/SECRET — 민감 스코프가 로그인·메일 앱 인증에 번지지 않게)
const { request } = require('./socialHttp');
const { appUrl } = require('../../utils/appUrl');

// 바깥 주소 — 시험 스크립트만 가짜 공급자로 바꾼다(운영에서는 거절)
const HOSTS = {
  threadsAuth: 'https://threads.com',
  threadsGraph: 'https://graph.threads.com',
  fbWww: 'https://www.facebook.com',
  fbGraph: 'https://graph.facebook.com',
  fbVideo: 'https://graph-video.facebook.com',
  liWww: 'https://www.linkedin.com',
  liApi: 'https://api.linkedin.com',
  gAuth: 'https://accounts.google.com',
  gToken: 'https://oauth2.googleapis.com',
  gApi: 'https://www.googleapis.com',
};
const DEFAULT_HOSTS = { ...HOSTS };
// 문서 예시 버전(2026-12 기준) — Meta Graph v27.0 · Threads v1.0 · LinkedIn 월 버전 YYYYMM(202601 은 2027-01-15 종료 예고)
const META_VER = 'v27.0';
const THREADS_VER = 'v1.0';
const LI_VERSION = '202611';

function setHostsForTest(over) {
  if (process.env.NODE_ENV === 'production') throw new Error('test_hosts_forbidden');
  Object.assign(HOSTS, over || DEFAULT_HOSTS);
}

const AUTO_PROVIDERS = ['threads', 'instagram', 'facebook', 'linkedin', 'youtube'];

const SCOPES = {
  // threads_manage_replies = 첫 답글 링크(reply_to_id · …/threads/retrieve-and-manage-replies/create-replies). 없으면 답글이 늘 403 → reply_ok 0
  // threads_manage_insights = 내 글의 조회·좋아요·답글 수 읽기(socialMetrics · …/docs/threads/insights). ★ Meta 앱 Threads 사용 사례에 먼저 추가돼 있어야 한다(없으면 연결 화면이 막힌다)
  threads: ['threads_basic', 'threads_content_publish', 'threads_manage_replies', 'threads_manage_insights'],
  // 기록용 — 인가 주소에 싣지 않는다(권한은 Meta «구성» 이 정한다 · §1.1). 화면 안내·주석이 읽는다.
  instagram: ['instagram_basic', 'instagram_content_publish', 'pages_show_list', 'pages_read_engagement', 'business_management'],
  // 페이지 글·사진·영상 게시 = pages_manage_posts + pages_read_engagement + pages_show_list(/me/accounts)
  //   (2026-12-20 Page videos 문서 «Requirements» 확인 — publish_video 는 라이브 방송용이라 요구하지 않음.
  //    넣으면 Meta 가 «Invalid Scopes: publish_video» 로 연결 자체를 막았다)
  facebook: ['pages_show_list', 'pages_read_engagement', 'pages_manage_posts'],
  // 회사 페이지 게시 + 관리자인 회사 찾기(organizationAcls) + 회사 이름
  //   + w_organization_social_feed = 회사 이름 댓글(첫 답글 링크 — Comments API 문서 …/community-management/shares/comments-api · Community Management API 승인 뒤 다시 연결)
  linkedin: ['w_organization_social', 'r_organization_social', 'rw_organization_admin', 'w_organization_social_feed'],
  youtube: ['https://www.googleapis.com/auth/youtube.upload', 'https://www.googleapis.com/auth/youtube.readonly'],
};

function creds(provider) {
  if (provider === 'instagram') {
    return { id: process.env.SOCIAL_META_APP_ID || '', secret: process.env.SOCIAL_META_APP_SECRET || '', configId: process.env.SOCIAL_INSTAGRAM_CONFIG_ID || '' };
  }
  const P = String(provider).toUpperCase();
  return { id: process.env[`SOCIAL_${P}_CLIENT_ID`] || '', secret: process.env[`SOCIAL_${P}_CLIENT_SECRET`] || '' };
}
// 인스타그램은 앱 ID ∧ 시크릿 ∧ 구성 ID 셋 다(§1.1 — 하나라도 없으면 연결 시작 400 not_configured)
function configured(provider) {
  const c = creds(provider);
  return AUTO_PROVIDERS.includes(provider) && !!(c.id && c.secret) && (provider !== 'instagram' || !!c.configId);
}
function redirectUri(provider) { return `${appUrl().replace(/\/+$/, '')}/api/social-oauth/${provider}/callback`; }

/** 공급자 동의 화면 주소 */
function authorizeUrl(provider, state) {
  const c = creds(provider);
  const ru = redirectUri(provider);
  let u;
  if (provider === 'threads') u = new URL(`${HOSTS.threadsAuth}/oauth/authorize`);
  else if (provider === 'facebook' || provider === 'instagram') u = new URL(`${HOSTS.fbWww}/${META_VER}/dialog/oauth`);
  else if (provider === 'linkedin') u = new URL(`${HOSTS.liWww}/oauth/v2/authorization`);
  else if (provider === 'youtube') u = new URL(`${HOSTS.gAuth}/o/oauth2/v2/auth`);
  else throw new Error('unknown_provider');
  u.searchParams.set('client_id', c.id);
  u.searchParams.set('redirect_uri', ru);
  u.searchParams.set('response_type', 'code');
  // Meta 는 쉼표, LinkedIn·구글은 공백 구분(문서대로) · 인스타그램은 scope 대신 config_id(구성이 권한을 정한다 — 문서: scope 는 권하지 않음)
  if (provider === 'instagram') u.searchParams.set('config_id', c.configId);
  else u.searchParams.set('scope', ['linkedin', 'youtube'].includes(provider) ? SCOPES[provider].join(' ') : SCOPES[provider].join(','));
  u.searchParams.set('state', state);
  // 구글: 갱신 토큰을 받으려면 offline + 매번 동의(이미 동의한 계정도 갱신 토큰을 다시 준다) · include_granted_scopes 는 쓰지 않는다
  if (provider === 'youtube') { u.searchParams.set('access_type', 'offline'); u.searchParams.set('prompt', 'consent'); }
  return u.toString();
}

const secToDate = (s) => (Number(s) > 0 ? new Date(Date.now() + Number(s) * 1000) : null);
const liHeaders = (token) => ({ Authorization: `Bearer ${token}`, 'LinkedIn-Version': LI_VERSION, 'X-Restli-Protocol-Version': '2.0.0' });

/**
 * code → 연결할 계정 목록. 각 항목 {external_id, display_name, avatar_url, access_token, refresh_token, token_expires_at}.
 *   Facebook·LinkedIn 은 한 번 동의로 여러 페이지/회사가 나올 수 있다(관리 권한이 있는 것만).
 */
async function exchangeAndList(provider, code) {
  const c = creds(provider);
  const ru = redirectUri(provider);
  if (provider === 'threads') {
    const short = (await request('POST', `${HOSTS.threadsGraph}/oauth/access_token`, { form: { client_id: c.id, client_secret: c.secret, code, grant_type: 'authorization_code', redirect_uri: ru }, step: 'token' })).body;
    const long = (await request('GET', `${HOSTS.threadsGraph}/access_token`, { query: { grant_type: 'th_exchange_token', client_secret: c.secret, access_token: short.access_token }, step: 'long_token' })).body;
    const me = (await request('GET', `${HOSTS.threadsGraph}/${THREADS_VER}/me`, { query: { fields: 'id,username,threads_profile_picture_url', access_token: long.access_token }, step: 'me' })).body;
    return [{ external_id: String(me.id), display_name: me.username ? `@${me.username}` : null, avatar_url: me.threads_profile_picture_url || null, access_token: long.access_token, refresh_token: null, token_expires_at: secToDate(long.expires_in) }];
  }
  if (provider === 'instagram') {
    // ① code → 짧은 사용자 토큰 ② 장기 사용자 토큰 ③ 페이지 목록(페이지 토큰) ④ 페이지마다 연결된 IG 비즈니스 계정 ⑤ IG 이름·사진
    //   저장하는 것은 그 페이지의 페이지 토큰뿐(장기 사용자 토큰에서 나온 페이지 토큰은 만료 없음 → token_expires_at NULL · 사용자 토큰은 버린다)
    const short = (await request('GET', `${HOSTS.fbGraph}/${META_VER}/oauth/access_token`, { query: { client_id: c.id, redirect_uri: ru, client_secret: c.secret, code }, step: 'token' })).body;
    const long = (await request('GET', `${HOSTS.fbGraph}/${META_VER}/oauth/access_token`, { query: { grant_type: 'fb_exchange_token', client_id: c.id, client_secret: c.secret, fb_exchange_token: short.access_token }, step: 'long_token' })).body;
    const pages = (await request('GET', `${HOSTS.fbGraph}/${META_VER}/me/accounts`, { query: { fields: 'id,name,access_token', limit: '100', access_token: long.access_token }, step: 'pages' })).body;
    const out = [];
    const seen = new Set();
    for (const pg of (pages && Array.isArray(pages.data) ? pages.data : [])) {
      if (!pg || !pg.access_token) continue;
      const linked = (await request('GET', `${HOSTS.fbGraph}/${META_VER}/${encodeURIComponent(pg.id)}`, { query: { fields: 'instagram_business_account', access_token: pg.access_token }, step: 'page_ig' })).body;
      const ig = linked && linked.instagram_business_account && linked.instagram_business_account.id;
      if (!ig || seen.has(String(ig))) continue;
      seen.add(String(ig));
      let me = {};
      try { me = (await request('GET', `${HOSTS.fbGraph}/${META_VER}/${encodeURIComponent(ig)}`, { query: { fields: 'username,profile_picture_url', access_token: pg.access_token }, step: 'ig_me' })).body || {}; } catch { /* 이름은 표시용 */ }
      out.push({ external_id: String(ig), display_name: me.username ? `@${me.username}` : (pg.name || null), avatar_url: me.profile_picture_url || null, access_token: pg.access_token, refresh_token: null, token_expires_at: null });
    }
    // IG 계정이 달린 페이지가 0 — 콜백이 no_instagram_account 로 돌려보낸다(프로페셔널 전환·페이지 연결 안내)
    if (!out.length) throw Object.assign(new Error('no_instagram_account'), { code: 'no_instagram_account', step: 'page_ig' });
    return out;
  }
  if (provider === 'facebook') {
    const short = (await request('GET', `${HOSTS.fbGraph}/${META_VER}/oauth/access_token`, { query: { client_id: c.id, redirect_uri: ru, client_secret: c.secret, code }, step: 'token' })).body;
    const long = (await request('GET', `${HOSTS.fbGraph}/${META_VER}/oauth/access_token`, { query: { grant_type: 'fb_exchange_token', client_id: c.id, client_secret: c.secret, fb_exchange_token: short.access_token }, step: 'long_token' })).body;
    const me = (await request('GET', `${HOSTS.fbGraph}/${META_VER}/me`, { query: { fields: 'id', access_token: long.access_token }, step: 'me' })).body;
    const pages = (await request('GET', `${HOSTS.fbGraph}/${META_VER}/${encodeURIComponent(me.id)}/accounts`, { query: { fields: 'id,name,access_token,tasks', access_token: long.access_token }, step: 'pages' })).body;
    // 장기 사용자 토큰으로 받은 페이지 토큰은 만료가 없다(문서) — token_expires_at NULL
    return (pages.data || []).filter((p) => p.access_token && (!Array.isArray(p.tasks) || p.tasks.includes('CREATE_CONTENT')))
      .map((p) => ({ external_id: String(p.id), display_name: p.name || null, avatar_url: null, access_token: p.access_token, refresh_token: null, token_expires_at: null }));
  }
  if (provider === 'linkedin') {
    const tok = (await request('POST', `${HOSTS.liWww}/oauth/v2/accessToken`, { form: { grant_type: 'authorization_code', code, client_id: c.id, client_secret: c.secret, redirect_uri: ru }, step: 'token' })).body;
    const acls = (await request('GET', `${HOSTS.liApi}/rest/organizationAcls`, { query: { q: 'roleAssignee', role: 'ADMINISTRATOR', state: 'APPROVED' }, headers: liHeaders(tok.access_token), step: 'org_acls' })).body;
    const out = [];
    for (const el of (acls.elements || [])) {
      const urn = el.organization || el.organizationTarget;
      const m = /^urn:li:organization:(\d+)$/.exec(String(urn || ''));
      if (!m) continue;
      let name = null;
      try {
        const org = (await request('GET', `${HOSTS.liApi}/rest/organizations/${m[1]}`, { headers: liHeaders(tok.access_token), step: 'org' })).body;
        name = org.localizedName || null;
      } catch { /* 이름은 표시용 — 못 읽어도 연결은 한다 */ }
      out.push({ external_id: m[1], display_name: name, avatar_url: null, access_token: tok.access_token, refresh_token: tok.refresh_token || null, token_expires_at: secToDate(tok.expires_in) });
    }
    return out;
  }
  if (provider === 'youtube') {
    const tok = (await request('POST', `${HOSTS.gToken}/token`, { form: { code, client_id: c.id, client_secret: c.secret, redirect_uri: ru, grant_type: 'authorization_code' }, step: 'token' })).body;
    // 갱신 토큰이 없으면 1시간 뒤 죽는 연결이다 — 연결하지 않는다(화면: 구글 계정 권한에서 PlanQ 를 지우고 다시 연결)
    if (!tok || !tok.refresh_token) throw Object.assign(new Error('no_refresh_token'), { code: 'no_refresh_token', step: 'token' });
    const ch = (await request('GET', `${HOSTS.gApi}/youtube/v3/channels`, { query: { part: 'snippet', mine: 'true' }, headers: { Authorization: `Bearer ${tok.access_token}` }, step: 'channels' })).body;
    return (ch && Array.isArray(ch.items) ? ch.items : []).map((it) => {
      const th = it.snippet && it.snippet.thumbnails;
      return {
        external_id: String(it.id), display_name: (it.snippet && it.snippet.title) || null,
        avatar_url: (th && ((th.default && th.default.url) || (th.medium && th.medium.url))) || null,
        access_token: tok.access_token, refresh_token: tok.refresh_token, token_expires_at: secToDate(tok.expires_in),
      };
    });
  }
  throw new Error('unknown_provider');
}

/**
 * 토큰 갱신 — {access_token, refresh_token?, token_expires_at} 또는 null(이 공급자는 갱신 길 없음).
 *   Threads: 24시간 지난 장기 토큰을 60일로 다시 · Instagram(페이지 토큰): 만료 없음 → null · LinkedIn: 갱신 토큰이 있을 때만(승인 파트너) · Facebook 페이지 토큰: 만료 없음.
 */
async function refresh(provider, { accessToken, refreshToken }) {
  const c = creds(provider);
  if (provider === 'threads') {
    const r = (await request('GET', `${HOSTS.threadsGraph}/refresh_access_token`, { query: { grant_type: 'th_refresh_token', access_token: accessToken }, step: 'refresh' })).body;
    return { access_token: r.access_token, token_expires_at: secToDate(r.expires_in) };
  }
  if (provider === 'youtube' && refreshToken) {
    try {
      const r = (await request('POST', `${HOSTS.gToken}/token`, { form: { grant_type: 'refresh_token', refresh_token: refreshToken, client_id: c.id, client_secret: c.secret }, step: 'refresh' })).body;
      // 구글은 갱신 때 새 갱신 토큰을 주지 않는다(문서) — 옛 것을 그대로 둔다
      return { access_token: r.access_token, refresh_token: r.refresh_token || refreshToken, token_expires_at: secToDate(r.expires_in) };
    } catch (e) {
      // invalid_grant = 갱신 토큰 철회·만료(동의 화면 «테스트» 상태면 7일) → 계정 expired + 알림(기존 길)
      if (e.providerError === 'invalid_grant') e.tokenInvalid = true;
      throw e;
    }
  }
  if (provider === 'linkedin' && refreshToken) {
    const r = (await request('POST', `${HOSTS.liWww}/oauth/v2/accessToken`, { form: { grant_type: 'refresh_token', refresh_token: refreshToken, client_id: c.id, client_secret: c.secret }, step: 'refresh' })).body;
    return { access_token: r.access_token, refresh_token: r.refresh_token || refreshToken, token_expires_at: secToDate(r.expires_in) };
  }
  return null;
}

module.exports = {
  HOSTS, META_VER, THREADS_VER, LI_VERSION, AUTO_PROVIDERS, SCOPES,
  configured, redirectUri, authorizeUrl, exchangeAndList, refresh, liHeaders, setHostsForTest,
};
