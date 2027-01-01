// 가드 두 개 — 계정 보안 (docs/ACCOUNT_SECURITY_DESIGN.md · 2026-12-30). guard-invariants.js 가 부른다.
//   loginfunnel : 로그인을 여는 곳(createRefreshTokenRow)·사람 단위로 끊는 곳(RefreshToken.update revoked)·접속 토큰을 확인/발급하는 곳이 정해진 파일뿐인가
//   stepup      : «중요한 일» 문마다 본인 확인이 걸려 있는가 · AI 도구 목록에 그런 일이 없는가
'use strict';

const strip = (s) => s.replace(/^\s*\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/([^:'"`])\/\/ .*$/gm, '$1');

function loginFunnel({ ROOT, walk, read, rel, report }) {
  const bad = []; let seen = 0;
  const OPEN_OK = ['services/loginSession.js', 'services/authTokens.js', 'routes/auth.js'];   // auth.js = /refresh 회전
  const CLOSE_OK = ['services/deviceRevoke.js', 'services/deviceAccounts.js', 'services/refreshRotation.js', 'routes/auth.js'];
  // JWT_SECRET 을 직접 쓰는 곳 — 접속 토큰이 아닌 것만(까닭)
  const SECRET_OK = {
    'services/accessToken.js': '발급·확인 한 곳',
    'middleware/security.js': '요청 한도 나누기 열쇠(허가가 아니다)',
    'routes/admin.js': '관리자 대리 로그인 발급(30분 · 기기 없음)',
    'routes/oauth/core.js': '앱 복귀 일회용 코드 발급', 'routes/oauth/login.js': '앱 복귀 코드 확인', 'routes/oauth/pairing.js': '앱 복귀 코드 확인',
  };
  for (const f of ['routes', 'services', 'middleware'].flatMap((d) => walk(`${ROOT}/dev-backend/${d}`, ['.js'])).concat(`${ROOT}/dev-backend/server.js`)) {
    const src = strip(read(f)); const r = rel(f).replace(/^dev-backend\//, '');
    if (/(?<!function )\bcreateRefreshTokenRow\(/.test(src)) { seen += 1; if (!OPEN_OK.includes(r)) bad.push(`${r} — 로그인을 직접 연다. services/loginSession.openSession 을 부를 것(새 기기 알림·기기 목록에서 빠진다)`); }
    if (/RefreshToken\.update\(\s*\{[^}]*revoked_at/.test(src)) { seen += 1; if (!CLOSE_OK.includes(r)) bad.push(`${r} — 로그인을 직접 끊는다. services/deviceRevoke 를 부를 것(접속 토큰·음성 노트·푸시가 남는다)`); }
    if (/jwt'?\)?\.(verify|sign)\([\s\S]{0,300}?process\.env\.JWT_SECRET\b/.test(src)) { seen += 1; if (!SECRET_OK[r]) bad.push(`${r} — 접속 토큰을 직접 확인·발급한다. services/accessToken 의 verifyAccess·signAccess 를 쓸 것(끊긴 기기가 통과한다)`); }
  }
  // 두 번째 확인 — 로그인을 여는 한 곳이 문(gate)을 먼저 지나고, «통과했다» 증표(mint)는 두 파일만 만든다
  const ls = strip(read(`${ROOT}/dev-backend/services/loginSession.js`)); const g = ls.search(/secondFactor\.gate\(/); const o = ls.search(/(?<!function )\bcreateRefreshTokenRow\(/);
  if (g < 0 || o < 0 || g > o) bad.push('services/loginSession.js — 로그인을 열기 전에 secondFactor.gate 를 지나지 않는다(2단계 인증을 켠 사람이 비밀번호만으로 들어간다)');
  for (const f of ['routes', 'services', 'middleware'].flatMap((d) => walk(`${ROOT}/dev-backend/${d}`, ['.js']))) {
    const r = rel(f).replace(/^dev-backend\//, '');
    if (/\bmint\(/.test(strip(read(f))) && !['services/secondFactor.js', 'routes/second_factor.js'].includes(r)) bad.push(`${r} — 두 번째 확인 증표(mint)를 만든다. 확인한 곳(services/secondFactor)만 만들 수 있다`);
  }
  if (seen < 6) bad.push(`찾은 곳 ${seen} — 검사 패턴이 낡았다`);
  report('loginfunnel', `로그인을 여는·끊는·확인하는 문이 한 곳씩 (하드 게이트 · ${seen}곳)`, bad.length === 0, bad);
}

// 문 목록 — [파일, 라우트 머리(그 줄부터 다음 router. 까지 본다), 까닭]
const GATES = [
  ['routes/export.js', "router.post('/:businessId/me',"], ['routes/export.js', "router.post('/:businessId/workspace',"], ['routes/export.js', "router.post('/:businessId/me/transfer',"],
  ['routes/export.js', "router.post('/:businessId/me/transfer-job',"], ['routes/export.js', "router.post('/:businessId/me/export-job',"], ['routes/export.js', "router.get('/:businessId/me/jobs/:jobId/download',"],
  ['routes/businesses.js', "router.put('/:businessId/billing',"], ['routes/businesses.js', "router.patch('/:id/members/:memberId/role',"], ['routes/businesses.js', "router.post('/:id/transfer-ownership',"],
  ['routes/member_permissions.js', "router.put('/:businessId/members/:userId/role',"],
  ['routes/users.js', "router.post('/:id/email-change-request',"], ['routes/users.js', "router.post('/:id/email-change-verify',"], ['routes/users.js', "router.post('/:id/secondary-email-verify-request',"],
  ['routes/users.js', "router.post('/:id/secondary-email-verify-confirm',"], ['routes/users.js', "router.post('/:id/secondary-email-change-request',"], ['routes/users.js', "router.post('/:id/secondary-email-change-verify',"], ['routes/users.js', "router.delete('/:id/secondary-email',"],
  ['routes/account_security.js', "router.post('/password/change',"],
  ...['post(\'/security/passkeys/options\'', 'post(\'/security/passkeys\'', 'delete(\'/security/passkeys/:id\'', 'post(\'/security/totp/start\'', 'post(\'/security/totp/confirm\'', 'delete(\'/security/totp\'', 'post(\'/security/recovery-codes\'', 'post(\'/security/recovery-codes/saved\'',
    'post(\'/security/two-factor/on\'', 'post(\'/security/two-factor/off\'', 'post(\'/security/backup-emails\'', 'post(\'/security/backup-emails/confirm\'', 'delete(\'/security/backup-emails/:id\'', 'post(\'/security/recovery-asks/:id/approve\''].map((h) => ['routes/account_second_factor.js', `router.${h},`]),
  ['routes/oauth/connections.js', "router.post('/oauth-connections/google/initiate',"], ['routes/oauth/connections.js', "router.delete('/oauth-connections/:id',"],
  ['routes/agent_oauth.js', "router.post('/oauth/consent',"], ['routes/agent_oauth.js', "router.patch('/grants/:id/permissions',"], ['routes/api_tokens.js', "router.post('/',"], ['routes/agent_service_key.js', "router.post('/service-key/:id',"],
  ['routes/email_account_viewers.js', "router.put('/:businessId/email-accounts/:id/viewers',"],
  ['routes/workspace_deletion.js', "deleteRouter.post('/:id/delete',"], ['routes/account_deletion.js', "router.post('/me/deletion-request',"],
];
function stepUp({ ROOT, read, report }) {
  const bad = [];
  for (const [f, head] of GATES) {
    const src = strip(read(`${ROOT}/dev-backend/${f}`)); const i = src.indexOf(head);
    if (i < 0) { bad.push(`${f} ${head} — 문을 못 찾음(이름이 바뀌었으면 목록도 고칠 것)`); continue; }
    const next = src.slice(i + 10).search(/^\w*[rR]outer\.\w+\(/m); const body = src.slice(i, next < 0 ? undefined : i + 10 + next);
    if (!/requireStepUp\(|stepUp'?\)?\.guard\(|bankStepUp'\)\(/.test(body)) bad.push(`${f} ${head} — 본인 확인(services/stepUp)이 없다`);
  }
  const reg = strip(read(`${ROOT}/dev-backend/services/agent/registry.js`));
  const danger = reg.match(/name:\s*'[^']*(export_workspace|export_all|bank_account|transfer_owner|change_email|change_password|delete_workspace|delete_account|create_api_token)[^']*'/g);
  if (danger) bad.push(`services/agent/registry.js — 본인 확인이 필요한 일이 AI 도구에 있다: ${danger.join(', ')}`);
  report('stepup', `중요한 일 앞에 본인 확인 (하드 게이트 · 문 ${GATES.length}개)`, bad.length === 0, bad);
}

module.exports = { loginFunnel, stepUp };
