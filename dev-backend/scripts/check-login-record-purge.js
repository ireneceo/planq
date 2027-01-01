// 끝난 로그인 기록 정리(services/loginRecordPurge) 검사 — 개발 DB 에서만, 자기 시험 계정 행만 만들고 지운다.
//   사용: node scripts/check-login-record-purge.js   (종료 코드 0 = 통과)
require('dotenv').config({ quiet: true });
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { Op } = require('sequelize');
if (process.env.NODE_ENV === 'production') { console.error('운영에서는 돌리지 않는다'); process.exit(1); }
const { sequelize } = require('../config/database');
const { RefreshToken, User } = require('../models');
const { runLoginRecordPurge } = require('../services/loginRecordPurge');
const { lastSessionUseMap } = require('../services/lastActive');
const { installedApps } = require('../services/installedApps');
const { hasOpenLinksDesktop } = require('../services/desktopOpenLinks');

const DAY = 86400e3;
const ago = (d) => new Date(Math.floor(Date.now() / 1000) * 1000 - d * DAY);
let fail = 0;
const ok = (name, cond, extra = '') => { if (!cond) fail += 1; console.log(`${cond ? 'PASS' : 'FAIL'} ${name} ${extra}`); };

(async () => {
  const stamp = Date.now();
  const users = [];
  try {
    for (const k of ['active', 'dormant', 'chain', 'fail']) {
      users.push(await User.create({ name: `purge-${k}`, email: `purge-${k}-${stamp}@test.planq.kr`, password_hash: 'x', status: 'active' }));
    }
    const [A, D, C, F] = users.map((u) => u.id);
    const raws = {};
    const mk = async (key, user_id, f) => {
      const raw = jwt.sign({ userId: user_id, n: crypto.randomUUID() }, process.env.JWT_REFRESH_SECRET, { expiresIn: '365d' });
      raws[key] = raw;
      return RefreshToken.create({ user_id, token_hash: crypto.createHash('sha256').update(raw).digest('hex'), client_kind: 'web', ip_address: '203.0.113.9', user_agent: 'purge-test', ...f });
    };
    const row = {};
    // 살아 있는 세션 — 200일째 안 쓴 앱이라도 남는다
    row.live = await mk('live', A, { client_kind: 'desktop', open_links: true, expires_at: ago(-100), last_used_at: ago(200) });
    row.now = await mk('now', A, { expires_at: ago(-30), last_used_at: ago(0) });
    // 경계 89일 / 91일
    row.r89 = await mk('r89', A, { expires_at: ago(-200), revoked_at: ago(89), revoked_reason: 'logout', last_used_at: ago(89) });
    row.r91 = await mk('r91', A, { expires_at: ago(-200), revoked_at: ago(91), revoked_reason: 'logout', last_used_at: ago(91) });
    row.e91 = await mk('e91', A, { expires_at: ago(91), last_used_at: ago(121) });
    row.e89 = await mk('e89', A, { expires_at: ago(89), last_used_at: ago(119) });
    // 회전 사슬 c1→c2→c3 전부 옛것
    row.c3 = await mk('c3', A, { expires_at: ago(-200), revoked_at: ago(100), revoked_reason: 'logout', last_used_at: ago(101) });
    row.c2 = await mk('c2', A, { expires_at: ago(-200), revoked_at: ago(101), revoked_reason: 'rotated', replaced_by_id: row.c3.id, last_used_at: ago(102) });
    row.c1 = await mk('c1', A, { expires_at: ago(-200), revoked_at: ago(102), revoked_reason: 'rotated', replaced_by_id: row.c2.id, last_used_at: ago(103) });
    // 남는 행(h0 — 89일)이 옛 행(h1→h2)을 가리킴 — 둘 다 남아야 한다(FK)
    row.h2 = await mk('h2', A, { expires_at: ago(-200), revoked_at: ago(95), revoked_reason: 'logout', last_used_at: ago(96) });
    row.h1 = await mk('h1', A, { expires_at: ago(-200), revoked_at: ago(96), revoked_reason: 'rotated', replaced_by_id: row.h2.id, last_used_at: ago(97) });
    row.h0 = await mk('h0', A, { expires_at: ago(-200), revoked_at: ago(89), revoked_reason: 'rotated', replaced_by_id: row.h1.id, last_used_at: ago(98) });
    // 오래 쉰 사람 — 전부 끝난 지 오래. 마지막으로 쓴 행 하나는 남는다
    row.d1 = await mk('d1', D, { expires_at: ago(170), last_used_at: ago(200) });
    row.d2 = await mk('d2', D, { expires_at: ago(120), last_used_at: ago(150) });

    const snap = async () => JSON.stringify([
      [...await lastSessionUseMap([A, D])].sort(), await installedApps(A), await installedApps(A, { recentDays: 60 }), await installedApps(D),
      await hasOpenLinksDesktop(A), await hasOpenLinksDesktop(D)]);
    const before = await snap();
    const left = async () => (await RefreshToken.findAll({ where: { user_id: [A, D] }, attributes: ['id'], raw: true })).map((r) => r.id);
    const nAll = (await left()).length;

    const rep = await runLoginRecordPurge({ apply: false, onlyUserIds: [A, D] });
    ok('리포트는 한 행도 안 지움', (await left()).length === nAll && rep.deleted === 0, JSON.stringify(rep));
    const res = await runLoginRecordPurge({ apply: true, onlyUserIds: [A, D] });
    ok('후보 수 = 리포트 수', res.candidates === rep.candidates && res.candidates === res.deleted + res.held, JSON.stringify(res));
    const ids = new Set(await left());
    const gone = Object.keys(row).filter((k) => !ids.has(row[k].id)).sort().join(',');
    ok('지운 것 = r91·e91·사슬 3·쉰 사람 옛 행', gone === 'c1,c2,c3,d1,e91,r91', gone);
    ok('남는 행이 가리키는 사슬 2개는 남김', res.held === 2);
    ok('마지막 접속·설치 앱·링크 열기 값 그대로', before === await snap());
    const ipOf = async (k) => { const r = await RefreshToken.findByPk(row[k].id, { raw: true }); return !!(r.ip_address || r.user_agent); };
    ok('끝난 지 90일 넘어 남긴 행은 IP·기기 정보가 비고, 산 세션·89일은 그대로', !(await ipOf('h1')) && !(await ipOf('h2')) && !(await ipOf('d2'))
      && await ipOf('live') && await ipOf('now') && await ipOf('r89') && await ipOf('e89') && await ipOf('h0') && res.blanked === 3 && rep.blanked === 9, `${res.blanked}/${rep.blanked}`);
    const again = await runLoginRecordPurge({ apply: true, onlyUserIds: [A, D] });
    ok('다시 돌려도 더 안 지움', again.deleted === 0);

    // 묶음(1,000행) 경계 — 2,500행이 한 줄로 이어진 사슬(실제처럼 앞 행이 뒤 행을 가리킴) + 살아 있는 끝 행
    const N = 2500;
    await RefreshToken.bulkCreate(Array.from({ length: N }, (_, i) => ({
      user_id: C, token_hash: `purge-chain-${stamp}-${i}`, client_kind: 'pwa', expires_at: ago(-200),
      revoked_at: ago(150 - i / 100), revoked_reason: 'rotated', last_used_at: ago(150.01 - i / 100) })));
    const tail = await mk('tail', C, { client_kind: 'pwa', expires_at: ago(-300), last_used_at: ago(0) });
    await sequelize.query(`UPDATE refresh_tokens a JOIN (SELECT id, LEAD(id) OVER (ORDER BY id) nx FROM refresh_tokens WHERE user_id = :c) b ON b.id = a.id
                              SET a.replaced_by_id = b.nx WHERE a.user_id = :c`, { replacements: { c: C } });
    const linked = await RefreshToken.count({ where: { user_id: C, replaced_by_id: { [Op.ne]: null } } });
    const big = await runLoginRecordPurge({ apply: true, onlyUserIds: [C] });
    const rest = await RefreshToken.findAll({ where: { user_id: C }, attributes: ['id'], raw: true });
    ok('묶음을 넘는 사슬 2,500행을 한 회차에 다 지우고 산 행만 남김', linked === N && big.deleted === N && big.held === 0 && big.failed === 0 && !big.truncated
      && rest.length === 1 && rest[0].id === tail.id, JSON.stringify(big));

    // 묶음 하나가 실패해도 다음 묶음은 이어진다 — 고른 뒤 지우기 전에 산 행이 첫 묶음의 행을 가리키게 해 DB 가 진짜로(FK) 거절하게 한다
    await RefreshToken.bulkCreate(Array.from({ length: N }, (_, i) => ({
      user_id: F, token_hash: `purge-fail-${stamp}-${i}`, client_kind: 'web', expires_at: ago(120), last_used_at: ago(150), ip_address: '203.0.113.9', user_agent: 'purge-test' })));
    await mk('ftail', F, { expires_at: ago(-30), last_used_at: ago(0) });
    const realQuery = sequelize.query;
    let blocker = null;
    sequelize.query = async function patched(sql, o) {
      if (!blocker && /^UPDATE refresh_tokens SET replaced_by_id = NULL/.test(String(sql))) {
        blocker = {}; // 아래 create 도 query 를 지난다 — 한 번만
        blocker = await mk('blocker', F, { expires_at: ago(-30), last_used_at: ago(1), replaced_by_id: o.replacements.del[0] });
      }
      return realQuery.apply(this, arguments);
    };
    let part;
    try { part = await runLoginRecordPurge({ apply: true, onlyUserIds: [F] }); } finally { sequelize.query = realQuery; }
    const fLeft = await RefreshToken.findAll({ where: { user_id: F }, raw: true });
    const fOld = fLeft.filter((r) => r.expires_at < new Date());
    ok('첫 묶음이 실패해도 나머지 묶음은 지움 · 실패한 묶음은 그대로 남음', part.failed === 1000 && part.deleted === N - 1000 && !part.truncated
      && fOld.length === 1000 && fLeft.length === 1002, JSON.stringify(part));
    ok('실패해서 남은 행도 IP·기기 정보는 비고 산 행 둘은 그대로', part.blanked === 1000 && fOld.every((r) => !r.ip_address && !r.user_agent)
      && fLeft.filter((r) => r.ip_address && r.user_agent).length === 2);
    await RefreshToken.destroy({ where: { id: blocker.id } });
    const retry = await runLoginRecordPurge({ apply: true, onlyUserIds: [F] });
    ok('다음 회차가 실패한 묶음을 다시 집어 지움', retry.deleted === 1000 && retry.failed === 0
      && (await RefreshToken.count({ where: { user_id: F } })) === 1, JSON.stringify(retry));

    // 갱신 — 진짜 HTTP
    const refresh = async (key, uid) => {
      const r = await fetch('http://localhost:3003/api/auth/refresh', { method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'https://dev.planq.kr', Cookie: `refresh_token=${raws[key]}; rt_${uid}=${raws[key]}; rt_last=${uid}` }, body: '{}' });
      const j = await r.json().catch(() => ({}));
      return `${r.status}:${j.code || 'ok'}`;
    };
    const g = await refresh('r91', A); const k = await refresh('r89', A); const live = await refresh('now', A);
    ok('지워진 옛 토큰 401 · 남은 옛 토큰 401 · 산 토큰 200', g === '401:no_row' && k === '401:stale_reuse' && live === '200:ok', `${g} ${k} ${live}`);
  } finally {
    const uids = users.map((u) => u.id);
    if (uids.length) {
      await new Promise((r) => setTimeout(r, 500)); // 재사용 감사 행(fire-and-forget)이 앉을 틈
      await sequelize.query('UPDATE refresh_tokens SET replaced_by_id = NULL WHERE user_id IN (:u)', { replacements: { u: uids } });
      await RefreshToken.destroy({ where: { user_id: uids } });
      await sequelize.query('DELETE FROM audit_logs WHERE user_id IN (:u)', { replacements: { u: uids } });
      await User.destroy({ where: { id: uids }, force: true });
    }
  }
  console.log(fail ? `실패 ${fail}` : '모두 통과');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
