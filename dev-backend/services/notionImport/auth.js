// 노션 연결 — 주소 만들기·콜백 확인·토큰 보관/갱신/끊기 (docs/NOTION_IMPORT_DESIGN.md §3·§11)
//   콜백은 로그인 없는 주소다: 서명된 state(10분) ∧ **시작한 브라우저의 쿠키** 둘 다 맞아야 한다.
//   쿠키가 없으면 남이 만든 연결 주소를 눌러 내 노션이 남의 이사에 붙는다.
const crypto = require('crypto');
const { sequelize } = require('../../config/database');
const { ImportJob } = require('../../models');
const { encrypt, decrypt } = require('../encryption');
const { oauthCall, apiBase, NotionError } = require('./client');

const STATE_TTL_MS = 10 * 60 * 1000;
const COOKIE = 'pq_nimp';
const CALLBACK_PATH = '/api/notion-import/callback';

const isConfigured = () => !!(process.env.NOTION_CLIENT_ID && process.env.NOTION_CLIENT_SECRET && origin());
function origin() {
  try { return new URL(process.env.APP_URL || process.env.GOOGLE_REDIRECT_URI).origin; } catch { return null; }
}
const redirectUri = () => `${origin()}${CALLBACK_PATH}`;
/** 공개 버튼까지 여는 스위치 — 열쇠가 있고 NOTION_IMPORT_OPEN=1 일 때만 */
const isOpen = () => isConfigured() && process.env.NOTION_IMPORT_OPEN === '1';

function sign(s) {
  if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET not configured');
  return crypto.createHmac('sha256', process.env.JWT_SECRET).update(`notion-import:${s}`).digest('base64url');
}
function begin({ userId, businessId }) {
  const nonce = crypto.randomBytes(18).toString('base64url');
  const body = Buffer.from(JSON.stringify({ u: userId, b: businessId, n: crypto.createHash('sha256').update(nonce).digest('hex'), t: Date.now() })).toString('base64url');
  const state = `${body}.${sign(body)}`;
  const q = new URLSearchParams({ client_id: process.env.NOTION_CLIENT_ID, redirect_uri: redirectUri(), response_type: 'code', owner: 'user', state });
  return { url: `${apiBase()}/v1/oauth/authorize?${q}`, nonce };
}
function verify(state, nonce) {
  try {
    const [body, sig] = String(state || '').split('.');
    const a = Buffer.from(sign(body)); const b = Buffer.from(String(sig || ''));
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const p = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (Date.now() - p.t > STATE_TTL_MS || !nonce) return null;
    if (crypto.createHash('sha256').update(String(nonce)).digest('hex') !== p.n) return null;
    return { userId: Number(p.u), businessId: Number(p.b) };
  } catch { return null; }
}

async function exchange(code) {
  const t = await oauthCall('token', { grant_type: 'authorization_code', code: String(code), redirect_uri: redirectUri() });
  if (!t.access_token) throw new NotionError('no_token');
  return t;
}
const tokenFields = (t) => ({ access_token_encrypted: encrypt(t.access_token), refresh_token_encrypted: t.refresh_token ? encrypt(t.refresh_token) : null });

/** 일꾼이 쓰는 토큰 — 갱신은 이사 줄을 잠근 채 한 곳에서만(갱신 열쇠는 쓸 때마다 바뀐다) */
function sessionFor(job) {
  let token = job.access_token_encrypted ? decrypt(job.access_token_encrypted) : null;
  return {
    getToken: () => token,
    async refresh() {
      return sequelize.transaction(async (t) => {
        const row = await ImportJob.findByPk(job.id, { transaction: t, lock: t.LOCK.UPDATE });
        if (!row || !row.access_token_encrypted) return false;
        const cur = decrypt(row.access_token_encrypted);
        if (cur !== token) { token = cur; return true; }
        if (!row.refresh_token_encrypted) return false;
        let next;
        try { next = await oauthCall('token', { grant_type: 'refresh_token', refresh_token: decrypt(row.refresh_token_encrypted) }); } catch (e) {
          if (e.code === 'network' || e.status >= 500) throw e;   // 잠깐 끊긴 것을 «다시 연결하세요» 로 말하지 않는다
          return false;
        }
        await row.update({ access_token_encrypted: encrypt(next.access_token), ...(next.refresh_token ? { refresh_token_encrypted: encrypt(next.refresh_token) } : {}) }, { transaction: t });
        token = next.access_token;
        return true;
      });
    },
  };
}

/** 노션 연결을 끊고 우리 쪽 토큰도 지운다. 저쪽이 답하지 않아도 우리 것은 지운다. */
async function disconnect(job) {
  const row = await ImportJob.findByPk(job.id);
  if (!row || !row.access_token_encrypted) return;
  try { await oauthCall('revoke', { token: decrypt(row.access_token_encrypted) }); } catch (e) { console.warn('[notionImport] revoke', job.id, e.code || 'error'); }
  await row.update({ access_token_encrypted: null, refresh_token_encrypted: null, revoke_at: null });
}

module.exports = { isConfigured, isOpen, begin, verify, exchange, tokenFields, sessionFor, disconnect, COOKIE, CALLBACK_PATH, STATE_TTL_MS, redirectUri };
