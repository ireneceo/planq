// 메일 계정 IMAP 자격 검증 — 라우트에서 분리 (routes/email_accounts.js god-file 해소)
//
// 두 가지 책임만 담는다:
//   1) normalizeImapPassword — provider 별 비밀번호 정규화 (앱비밀번호 공백 문제, #198)
//   2) verifyImapCredentials — 등록/수정 전 실제 IMAP 접속 검증 + 원인별 안내 코드 분류

// IMAP 자격 실검증 — 등록/수정 전 강제. 실패 원인을 provider 별 안내 코드로 분류.
// 앱 비밀번호를 쓰는 provider — Google/Naver/Apple/MS 는 화면에 4자 4묶음(예: 'abcd efgh ijkl mnop')으로
// 보여줘서 사용자가 공백째 붙여넣는다. 그대로 IMAP AUTH 하면 실패 → "일반 비밀번호를 넣었다" 로 오진된다.
const APP_PASSWORD_HOSTS = ['gmail', 'googlemail', 'naver', 'icloud', 'me.com', 'office365', 'outlook', 'hotmail'];
function normalizeImapPassword(host, password) {
  if (password === undefined || password === null) return password;
  const raw = String(password);
  const h = String(host || '').toLowerCase();
  // 앱비밀번호 provider: 모든 공백류(일반/NBSP) 제거. 그 외: 앞뒤 공백만 (중간 공백이 유효한 비밀번호일 수 있음)
  return APP_PASSWORD_HOSTS.some((x) => h.includes(x))
    ? raw.replace(/[\s\u00A0]/g, '')
    : raw.trim();
}

// 응답 없음 판정·길 고르기는 services/mailRoute 한 곳(2026-11-17 한국 중계 — docs/MAIL_KR_RELAY_DESIGN.md).
const mailRoute = require('./mailRoute');
const { isUnreachable } = mailRoute;

// 중계를 탈 수도 있을 때만 검사한 주소를 구한다(중계는 그 IP 로만 CONNECT).
async function relayAddresses(host, port, tls, authType) {
  if (!mailRoute.relayAllowed({ port, tls, authType })) return null;
  const { assertOutboundHostAllowed } = require('../utils/netGuard');
  const g = await assertOutboundHostAllowed(host, port);
  return g.ok ? g.addresses : null;
}

// ★ 2026-12-02 — PlanQ 는 받기를 **IMAP 으로만** 한다(폴더·보낸편지함·실시간 IDLE 이 IMAP 에만 있다).
//   업체 메일(gmate 등) 안내문이 «POP3 995» 를 주면 사용자는 그대로 넣고, 우리는 POP3 서버에 IMAP 으로 말을 걸어
//   10초 뒤 «서버 연결 실패» 만 보였다(2026-12-01 운영 재현). 같은 서버가 IMAP(993)도 여는 경우가 대부분이라
//   POP3 포트가 들어오면 **같은 서버의 IMAP 993 으로 바꿔** 검사하고, 되면 993 으로 저장한다.
//   호스트가 pop./pop3. 로 시작하면 imap. 이름이 있을 때 그쪽을 쓴다.
const POP3_PORTS = new Set([995, 110]);
// ★ 2026-12-02 — 받기 서버를 몰라도 붙는다. 화면은 직접 입력 도메인에 «imap.<도메인>» 을 넣는데
//   gmate.co.kr 처럼 그런 이름이 없는 회사가 많다(실제 서버는 mail.gmate.co.kr = 그 도메인의 메일 서버(MX)).
//   적은 이름이 DNS 에 없으면 imap.<d> → mail.<d> → 메일 서버(MX, 큰 회사 MX 는 그 회사 IMAP 주소로) → <d> 순으로
//   **이름이 있는 첫 곳**을 쓴다. 연결 검사는 그다음 한 번 — 후보마다 붙어 보지 않는다(10초씩 쌓인다).
const MX_TO_IMAP = [[/(^|\.)google(mail)?\.com$/i, 'imap.gmail.com'], [/(^|\.)(outlook|office365)\.com$/i, 'outlook.office365.com'],
  [/(^|\.)naver\.com$/i, 'imap.naver.com'], [/(^|\.)daum\.net$/i, 'imap.daum.net'], [/(^|\.)worksmobile\.com$/i, 'imap.worksmobile.com']];
async function resolvable(h) {
  try { const r = await require('dns').promises.lookup(h); return !!(r && r.address); } catch { return false; }
}
async function findImapHost(host, email) {
  const h = String(host || '').trim().toLowerCase();
  if (h && await resolvable(h)) return h;
  const d = String(email || '').split('@')[1] || h.replace(/^(imap|pop3?|mail)\./, '');
  if (!d || !d.includes('.')) return h;
  const cands = [`imap.${d}`, `mail.${d}`];
  try {
    const mx = (await require('dns').promises.resolveMx(d)).sort((a, b) => a.priority - b.priority).map((m) => m.exchange.toLowerCase());
    for (const m of mx) { const hit = MX_TO_IMAP.find(([re]) => re.test(m)); cands.push(hit ? hit[1] : m); }
  } catch { /* MX 없음 */ }
  cands.push(d);
  for (const c of cands) if (c !== h && await resolvable(c)) return c;
  return h;
}
// POP3 포트가 들어오면 같은 서버의 IMAP 993 으로 바꾼다(위 머리말). 호스트가 pop./pop3. 로 시작하면 imap. 이름이 있을 때 그쪽.
async function imapEndpointFromPop3({ host, port, tls, email }) {
  const p = Number(port) || 993;
  let h = await findImapHost(host, email);
  if (!POP3_PORTS.has(p)) return { host: h, port: p, tls, switchedFromPop3: false };
  const m = h.match(/^pop3?\.(.+)$/i);
  if (m && await resolvable(`imap.${m[1]}`)) h = `imap.${m[1]}`;
  return { host: h, port: 993, tls: true, switchedFromPop3: true };
}

// 받기 검사 — POP3 포트면 같은 서버 IMAP 993 으로 바꿔 검사한다(등록·수정 라우트가 부른다).
//   바꾼 뒤 실패는 «서버 연결 실패» 대신 «PlanQ 는 IMAP 으로 받아요» 로 안내한다. 로그인 거절은 따로:
//   비밀번호가 맞다면 그 메일함에 IMAP 이 꺼져 있을 가능성이 크다. 응답 없음(해외 차단)은 그 안내(허용 요청서)를 그대로 둔다.
async function verifyImapAllowingPop3(args) {
  const ep = await imapEndpointFromPop3(args);
  // 목적지 검사(내부망 차단)는 실제로 붙을 호스트·포트로 — 라우트가 따로 하지 않는다
  const { assertOutboundHostAllowed } = require('../utils/netGuard');
  const g = await assertOutboundHostAllowed(ep.host, ep.port);
  if (!g.ok) return { ep, verify: { ok: false, code: g.code } };
  const { email: _e, ...rest } = args;
  const verify = await verifyImapCredentials({ ...rest, host: ep.host, port: ep.port, tls: ep.tls });
  if (!verify.ok && ep.switchedFromPop3) {
    if (verify.code === 'imap_auth_failed') verify.code = 'imap_pop3_auth_failed';
    else if (verify.code === 'imap_connect_failed') verify.code = 'imap_pop3_no_imap';
  }
  return { ep, verify };
}

// 결과의 `route`(direct|relay)는 등록·수정이 계정에 저장한다. `account` 를 주면 mailRoute 가 직접 기억한다.
async function verifyImapCredentials({ host, port, tls, username, password, folder, account = null, authType = 'password' }) {
  let addresses = null;
  try {
    addresses = await relayAddresses(host, port, tls, authType);
    const imapConfig = { user: username, password, host, port, tls, authTimeout: 10000, tlsOptions: { rejectUnauthorized: false } };
    const run = addresses
      ? mailRoute.connectImap(account, imapConfig, { addresses, authType })
      : require('imap-simple').connect({ imap: imapConfig }).then((conn) => ({ conn, route: 'direct' }));
    const { conn, route } = await run;
    await conn.openBox(folder || 'INBOX');
    await conn.end();
    return { ok: true, route };
  } catch (e) {
    if (e && e.pqCode === 'relay_unavailable') return { ok: false, code: 'relay_unavailable', detail: e.message };
    if (e && e.pqCode === 'cert') return { ok: false, code: 'imap_cert_invalid', detail: e.message };
    const msg = String((e && e.message) || e);
    const h = String(host || '').toLowerCase();
    // 서버가 돌려준 거절 문구 원문을 서버 로그에만 남긴다(응답에는 code 만 — 보안감사 H-5). 비밀번호는 싣지 않는다.
    //   2026-12-02 gmate: 맥 메일은 되는데 PlanQ 는 «아이디·비밀번호 틀림» — 원문이 없어 원인을 가를 수 없었다.
    console.warn('[mail-verify] imap', `${h}:${port}`, `user=${String(username || '').replace(/^(.{2}).*(@.*)$/, '$1***$2')}`, `source=${(e && e.source) || '-'}`, msg.slice(0, 200));
    if (/invalid credentials|authenticat|login fail|auth|application-specific password/i.test(msg)) {
      // 구글은 두 갈래로 거절한다 — 화면 안내가 달라야 한다(2단계 인증 꺼진 사람이 «앱 비밀번호 만들기» 로 가면 막힌다).
      //   ① 2단계 인증 켜짐 + 계정 비밀번호 → «Application-specific password required» → 앱 비밀번호를 만들면 된다
      //   ② 그 밖(2단계 인증 꺼짐 + 계정 비밀번호 · 앱 비밀번호 오타) → «Invalid credentials» → 2단계 인증부터 / 다시 붙여넣기
      if (h.includes('gmail') || h.includes('googlemail')) {
        if (/application-specific password required/i.test(msg)) return { ok: false, code: 'gmail_app_password_required', detail: msg };
        return { ok: false, code: 'gmail_auth_invalid', detail: msg };
      }
      if (h.includes('naver')) return { ok: false, code: 'naver_app_password_required', detail: msg };
      if (h.includes('office365') || h.includes('outlook')) return { ok: false, code: 'ms_app_password_required', detail: msg };
      return { ok: false, code: 'imap_auth_failed', detail: msg };
    }
    if (/enotfound|getaddrinfo/i.test(msg)) return { ok: false, code: 'imap_host_not_found', detail: msg };
    // 응답 없음(타임아웃) ≠ 주소·포트 틀림 — 2026-11-16 gmate.co.kr 실측: 한국 회사 메일 서버가 해외(우리 서버 DE)
    //   접속을 말없이 버려 «주소·포트 확인» 안내가 거짓이었다(같은 값으로 맥 메일은 연결됨).
    // 한국 중계까지 거쳤는데도 응답 없음 — «해외 차단» 이 아니라 주소·포트·서버 쪽 문제다(안내가 다르다)
    if (isUnreachable(e, msg)) return { ok: false, code: addresses ? 'imap_unreachable_relay' : 'imap_unreachable', detail: msg };
    return { ok: false, code: 'imap_connect_failed', detail: msg };
  }
}

// SMTP(보내기) 자격 실검증 — 로그인만 하고 메일은 보내지 않는다(nodemailer verify = EHLO + AUTH).
//
// ★ 2026-09-21 — 여태 연결·수정은 **IMAP(받기)만** 검사했다. 운영의 네이버 계정이 받기는 되는데
//   보내기는 535 로 거절되고 있었다 — 추가 화면이 이메일 칸 **첫 글자**를 보내기 아이디로 복사해
//   `smtp_username` 이 한 글자로 저장됐다. 받기는 멀쩡해서 아무도 몰랐고, 보내는 순간에야 실패한다.
//   발송 코드(emailSend.buildTransport)와 **같은 규칙**으로 호스트·포트·아이디를 정한다 — 검사와 실제가
//   다르면 검사가 초록이어도 발송은 실패한다.
//   `preferRoute` = 받기의 길(계정 connect_route 또는 방금 받기 검사가 성공한 길) — 보내기 길은 이것으로만 정한다.
async function verifySmtpCredentials({ host, port, username, password, tls, preferRoute = null, authType = 'password' }) {
  const p = Number(port) || 587;
  // 길은 실제 발송(emailSend.buildTransport → mailRoute.smtpViaRelay)과 같은 함수로 정한다 — 검사와 발송이 다른 길이면
  //   검사는 초록인데 발송은 전부 실패한다(Fable 완료 검증 A). 보내기만 따로 중계로 넘어가지 않는다.
  const route = mailRoute.smtpRouteFor(preferRoute, { port: p, tls, authType });
  const addresses = route === 'relay' ? await relayAddresses(host, p, tls, authType) : null;
  if (route === 'relay' && !addresses) return { ok: false, code: 'smtp_host_not_found' };
  const res = await verifySmtpOnce({ host, port: p, username, password, tls, route, addresses, fallback: false });
  if (!res.ok && res.code === 'smtp_unreachable' && route === 'relay') return { ...res, code: 'smtp_unreachable_relay' };
  // 587 이 아무 응답이 없으면 같은 서버의 465(SSL)로 한 번 더 — 2026-12-01 gmate 실측: 587 무응답 · 465 정상.
  //   되면 결과에 `port: 465` 를 실어 등록·수정이 그 포트로 저장한다(발송도 저장된 포트를 쓴다).
  if (!res.ok && res.code === 'smtp_unreachable' && route === 'direct' && p === 587) {
    const r465 = await verifySmtpOnce({ host, port: 465, username, password, tls, route, addresses, fallback: false });
    if (r465.ok) return { ...r465, port: 465 };
    if (r465.code !== 'smtp_unreachable') return { ...r465, port: 465 };
  }
  return res;
}

async function verifySmtpOnce({ host, port: p, username, password, tls, route, addresses, fallback }) {
  const nodemailer = require('nodemailer');
  const tr = nodemailer.createTransport({
    host, port: p, secure: p === 465,
    auth: { user: username, pass: password },
    requireTLS: tls !== false && p !== 465,
    connectionTimeout: fallback ? mailRoute.DIRECT_TIMEOUT_WITH_FALLBACK_MS : 10000, greetingTimeout: 10000, socketTimeout: 15000,
    ...(route === 'relay' ? mailRoute.smtpRelayOptions(host, addresses) : {}),
  });
  try {
    await tr.verify();
    return { ok: true, route };
  } catch (e) {
    if (e && e.pqCode === 'relay_unavailable') return { ok: false, code: 'relay_unavailable', detail: e.message };
    if (route === 'relay' && mailRoute.isCertError(e)) return { ok: false, code: 'smtp_cert_invalid', detail: String(e.message) };
    const msg = String((e && e.message) || e);
    const h = String(host || '').toLowerCase();
    if (e && (e.code === 'EAUTH' || /535|534|auth/i.test(msg))) {
      if (h.includes('gmail') || h.includes('googlemail')) return { ok: false, code: 'gmail_smtp_auth_failed', detail: msg };
      if (h.includes('naver')) return { ok: false, code: 'naver_smtp_auth_failed', detail: msg };
      if (h.includes('office365') || h.includes('outlook')) return { ok: false, code: 'ms_smtp_auth_failed', detail: msg };
      return { ok: false, code: 'smtp_auth_failed', detail: msg };
    }
    if (/enotfound|getaddrinfo/i.test(msg)) return { ok: false, code: 'smtp_host_not_found', detail: msg };
    if (isUnreachable(e, msg)) return { ok: false, code: 'smtp_unreachable', detail: msg };
    return { ok: false, code: 'smtp_connect_failed', detail: msg };
  } finally {
    try { tr.close(); } catch { /* noop */ }
  }
}

module.exports = {
  APP_PASSWORD_HOSTS,
  POP3_PORTS,
  MX_TO_IMAP,
  imapEndpointFromPop3,
  findImapHost,
  verifyImapAllowingPop3,
  normalizeImapPassword,
  verifyImapCredentials,
  verifySmtpCredentials,
};
