// services/signViewKey.js — 서명·확인 링크 «본문도 인증번호 뒤에» 의 판정 한 곳 (2026-12-10, docs/SIGN_VIEW_OTP_DESIGN.md · Fable 설계 FIX 반영)
//
// 잠금 대상 = requiresViewOtp(sr): 행 칸 view_otp(보낼 때 고름) **또는 문서의 지금 보안등급이 일반 밖**(F3 — 보낸 뒤 기밀로 올려도 옛 링크가 잠긴다).
// 통과 = gate(sr, req):
//   ① 잠금 대상 아님 → 통과(옛 동작)
//   ② 헤더 X-Sign-View 의 열람 열쇠가 맞음(인증번호로 받은 것)
//   ③ 보내는 쪽(us) 행 — 로그인한 본인(req.user.id == signer_user_id) (F2 · 라우트가 optionalAuth 를 단다)
//   ④ <a href> 하위 주소(별첨·PDF)는 용도 박힌 짧은 표 ?dl= (F4 — 긴 열쇠를 주소에 싣지 않는다)
// 열쇠는 **소지자 열쇠**다(브라우저에 묶이지 않는다 · F5). 묶이는 것: 행 id·토큰·받는 이메일·그 인증 회차(otp_sent_at).
//   번호를 다시 받으면(otp_sent_at 바뀜) 옛 열쇠는 죽는다. 비밀은 JWT_SECRET 에서 용도를 갈라 파생한다.
// GET·별첨·연결 문서·PDF·확인/의견·서명·거절·본문 이미지(imageCtx)가 전부 gate/requiresViewOtp 만 부른다 — view_otp 칸을 직접 읽지 않는다.
const crypto = require('crypto');

const VIEW_TTL_MS = 2 * 60 * 60 * 1000;   // 2시간 — 지나면 다시 인증번호(F5)
const DL_TTL_MS = 5 * 60 * 1000;          // 내려받기 표 5분
const DONE_STATES = ['signed', 'rejected', 'confirmed', 'commented'];

const secret = (use) => {
  const s = process.env.JWT_SECRET;
  if (!s) throw new Error('JWT_SECRET missing');
  return crypto.createHash('sha256').update(`${s}:planq-signview-v1:${use}`).digest();
};
const round = (sr) => (sr.otp_sent_at ? new Date(sr.otp_sent_at).getTime() : 0);
const mac = (use, sr, exp, extra = '') => crypto.createHmac('sha256', secret(use))
  .update(`${sr.id}:${sr.token}:${String(sr.signer_email || '').toLowerCase()}:${round(sr)}:${exp}:${extra}`)
  .digest('base64url');

function check(use, sr, raw, ttl, extra) {
  const m = /^(\d{10,16})\.([A-Za-z0-9_-]{20,64})$/.exec(String(raw || ''));
  if (!m) return false;
  const exp = Number(m[1]);
  const now = Date.now();
  if (!Number.isFinite(exp) || exp <= now || exp > now + ttl + 60_000) return false;
  const want = Buffer.from(mac(use, sr, exp, extra));
  const got = Buffer.from(m[2]);
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}

/** 인증번호 확인 뒤 내려주는 열람 열쇠 — 화면이 헤더 X-Sign-View 로만 싣는다. */
function issue(sr) {
  const exp = Date.now() + VIEW_TTL_MS;
  return { view_key: `${exp}.${mac('view', sr, exp)}`, view_key_expires_at: new Date(exp).toISOString() };
}
function validView(sr, raw) { try { return check('view', sr, raw, VIEW_TTL_MS); } catch { return false; } }

/** 하위 주소용 짧은 표 — what = 'att:<fileId>' | 'pdf'. 그 용도에서만 통한다. */
function issueDl(sr, what) {
  const exp = Date.now() + DL_TTL_MS;
  return `${exp}.${mac('dl', sr, exp, what)}`;
}
function validDl(sr, what, raw) { try { return check('dl', sr, raw, DL_TTL_MS, what); } catch { return false; } }

/** 잠금 대상인가 — 행 칸 OR 문서의 지금 보안등급. post 를 이미 읽었으면 넘긴다(한 번 더 읽지 않게). */
async function requiresViewOtp(sr, post = undefined) {
  if (!sr) return false;
  if (sr.view_otp) return true;
  if (sr.entity_type !== 'post') return false;
  let p = post;
  if (p === undefined) {
    const { Post } = require('../models');
    p = await Post.findByPk(sr.entity_id, { attributes: ['id', 'security_level'] });
  }
  return !!(p && p.security_level && p.security_level !== 'general');
}

/** 통과 판정 한 곳. dlWhat 을 주면 그 용도의 ?dl= 표도 받는다(별첨·PDF). */
async function gate(sr, req, { dlWhat = null, post = undefined } = {}) {
  if (!(await requiresViewOtp(sr, post))) return true;
  if (validView(sr, req.get ? req.get('X-Sign-View') : null)) return true;
  if (sr.party === 'us' && req.user && sr.signer_user_id && Number(req.user.id) === Number(sr.signer_user_id)) return true;
  if (dlWhat && validDl(sr, dlWhat, req.query ? req.query.dl : null)) return true;
  return false;
}

/**
 * 서명·거절을 할 수 있는 접속인가 (2027-01-01, docs/ESIGN_LEGAL_AUDIT_2026-12-31.md ①).
 *   받는 쪽(them)은 본문이 잠긴 문서든 아니든 **인증번호를 넣고 받은 열쇠**가 있어야 한다 — otp_verified_at 만 보면
 *   본인이 인증한 뒤 같은 링크를 연 다른 사람이 번호 없이 서명했다(실측 200). 열람(gate)은 그대로다.
 *   보내는 쪽(us)은 공개 서명 길을 쓰지 않는다(인증번호를 못 받는다 · sign-internal 이 로그인으로 확인).
 */
function signingProof(sr, req) {
  return !!sr.otp_verified_at && validView(sr, req.get ? req.get('X-Sign-View') : null);
}

/** 잠긴 응답에 쓰는 가린 이메일 — 링크를 전달받은 사람에게 받는 사람 주소를 통째로 알려 주지 않는다. */
function maskEmail(email) {
  const [u, d] = String(email || '').split('@');
  if (!d) return '';
  const head = u.slice(0, Math.min(2, u.length));
  return `${head}${'*'.repeat(Math.max(1, Math.min(6, u.length - head.length)))}@${d}`;
}

/** 열람 기록(F9) — 행 안에 최근 50건. 보낸 쪽 진행표가 «열람(인증) 일시» 로 읽는다. */
async function recordUnlock(sr, req, how) {
  try {
    const list = Array.isArray(sr.view_unlocks) ? sr.view_unlocks.slice() : [];
    list.push({ at: new Date().toISOString(), ip: req.ip || null, how });
    await sr.update({ view_unlocks: list.slice(-50) });
  } catch (e) { console.warn('[signView] 열람 기록 실패', e.message); }
}

module.exports = {
  issue, validView, issueDl, validDl, requiresViewOtp, gate, signingProof, maskEmail, recordUnlock,
  VIEW_TTL_MS, DL_TTL_MS, DONE_STATES,
};
