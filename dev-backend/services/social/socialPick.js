// 계정 고르기 — OAuth 콜백에서 후보가 2개 이상일 때(LinkedIn 회사 페이지 여러 개 · Facebook 페이지 여러 개 · IG 계정이 달린 페이지 여러 개)
//   (docs/SNS_LANG_CAROUSEL_DESIGN.md §2.3). 한 자리(provider × lang)에는 한 계정만 — 사람이 하나를 고른다.
//   ★ 후보에는 토큰이 들어 있다 → ephemeralStore 에 **encrypt() 한 암호문**으로만 10분 · 키는 hashSecret(평문 토큰은 주소에만, DB 에 없음).
//   ★ 화면에는 이름·사진·외부 id 만(peek) · 고르기는 1회 소비(take — 두 번째는 null → 404).
//   ★ 시작한 관리자 본인만 열고 고른다(다른 관리자가 주소를 얻어도 404).
const crypto = require('crypto');
const ephemeral = require('../ephemeralStore');
const { encrypt, decrypt } = require('../encryption');

const KIND = 'social_oauth_pick';
const TTL = 10 * 60 * 1000;
const TOKEN_RE = /^[0-9a-f]{64}$/;
const keyOf = (token) => ephemeral.hashSecret(KIND, token);

/** 후보 목록 저장 → 64자 hex 토큰(주소에 싣는다) */
async function save(list, { userId, provider, lang }) {
  const token = crypto.randomBytes(32).toString('hex');
  await ephemeral.set(KIND, keyOf(token), { user_id: userId, provider, lang, enc: encrypt(JSON.stringify(list)) }, TTL);
  return token;
}

async function load(token, userId) {
  if (!TOKEN_RE.test(String(token || ''))) return null;
  const row = await ephemeral.get(KIND, keyOf(token));
  const p = row && row.payload;
  if (!p || Number(p.user_id) !== Number(userId)) return null;
  let list;
  try { list = JSON.parse(decrypt(p.enc)); } catch { return null; }
  return { provider: p.provider, lang: p.lang, list: Array.isArray(list) ? list : [] };
}

/** 화면용 — 이름·사진·외부 id 만(토큰 없음) */
async function peek(token, userId) {
  const r = await load(token, userId);
  if (!r) return null;
  return { provider: r.provider, lang: r.lang, candidates: r.list.map((a) => ({ external_id: String(a.external_id), display_name: a.display_name || null, avatar_url: a.avatar_url || null })) };
}

/** 하나 고르기 — 1회 소비. 없는 id·이미 쓴 토큰·남의 토큰이면 null */
async function take(token, userId, externalId) {
  const r = await load(token, userId);
  if (!r) return null;
  const cand = r.list.find((a) => String(a.external_id) === String(externalId));
  if (!cand) return { error: 'not_a_candidate' };
  if ((await ephemeral.consume(KIND, keyOf(token))) !== 1) return null;
  return { provider: r.provider, lang: r.lang, account: cand };
}

module.exports = { save, peek, take, KIND };
