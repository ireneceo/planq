// scripts/e2e/lib/fixture-api.js — 서버만 재는 카나리의 시험 계정·워크스페이스 (2027-01-01)
//   주소 꼴은 lib/purge-fixture 가 지울 수 있는 모양이다. ★ 끝에서 purge() 를 부른다(못 지우면 빨강).
const bcrypt = require('/opt/planq/dev-backend/node_modules/bcryptjs');
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env' });
const { sequelize } = require('/opt/planq/dev-backend/config/database');
const M = require('/opt/planq/dev-backend/models');
const { purgeFixture } = require('./purge-fixture');

const API = 'http://127.0.0.1:3003';
const PASSWORD = 'FirstDay2026!';

async function fixture(prefix) {
  const made = [];
  const [ps] = await sequelize.query('SELECT terms_version, privacy_version FROM platform_settings LIMIT 1');
  const hash = await bcrypt.hash(PASSWORD, 12);
  const stamp = Date.now();
  const call = async (tok, method, path, body) => {
    const r = await fetch(`${API}${path}`, { method, headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: `Bearer ${tok}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  const mkUser = async (tag, extra = {}) => {
    const u = await M.User.create({
      email: `${prefix}-${tag}-${stamp}@handoff.example`, username: `${prefix}${tag}${stamp}`, password_hash: hash, name: '[확인용] 시험', language: 'ko', platform_role: 'user',
      email_verified_at: new Date(), terms_accepted_at: new Date(), terms_version: ps[0].terms_version, privacy_accepted_at: new Date(), privacy_version: ps[0].privacy_version, ...extra,
    });
    made.push(u.id); return u;
  };
  const tokenOf = async (u) => {
    const r = await call(null, 'POST', '/api/auth/login', { email: u.email, password: PASSWORD });
    if (!r.body?.data?.token) throw new Error(`로그인 실패 ${r.status}`);
    return r.body.data.token;
  };
  const mkBiz = async (tok, n, patch = {}) => {
    const r = await call(tok, 'POST', '/api/businesses', { brand_name: `[확인용] ${prefix} ${n}`, industry: 'design', plan_code: 'pro', default_language: 'ko', timezone: 'Asia/Seoul' });
    if (!r.body?.data?.id) throw new Error(`워크스페이스 실패 ${r.status}`);
    await M.Business.update({ setup_prompt: null, ...patch }, { where: { id: r.body.data.id } });
    return r.body.data.id;
  };
  const join = (biz, u, role = 'member') => M.BusinessMember.create({ business_id: biz, user_id: u.id, role, joined_at: new Date() });
  const purge = async () => { const r = await purgeFixture(made); return { ok: r.users === made.length, r }; };
  return { M, sequelize, stamp, call, mkUser, tokenOf, mkBiz, join, purge, PASSWORD, made };
}
module.exports = { fixture, API, PASSWORD };
