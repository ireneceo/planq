#!/usr/bin/env node
// 사용 통계 회귀 검사 — 실제 HTTP(3003) + dev DB (docs/ADMIN_USAGE_ANALYTICS_DESIGN.md «검증 사례» 1~12 · «2차» 검증 사례 1~9 = 여기 21~29)
//
// 시험 계정(ws 6 owner·member1·member2·client / admin) — dev-login 서명 코드.
// 만드는 것은 전부 2030년 날짜(현재 숫자와 섞이지 않게) — 끝에 지운다. 시각을 넣어야 하는 사례는 서비스 함수를 직접 부른다(같은 함수를 라우트가 부른다).
// 4차(메뉴별 사용량 · menu_work_daily) 검증 사례 = 여기 41~48 (설계 문서 «4차» 검증 사례) · 49 업무 흐름(2026-12-22).
// 제외 규칙(면제 워크스페이스 + 플랫폼 관리자 «사람» · 2026-12-27) = 여기 51~58.
// 사용: node scripts/check-usage-stats.js [--control]   (--control = 양성 대조: 안내방·면제 제외를 뺀 계산이 숫자를 뒤집는지)
require('dotenv').config({ quiet: true });
const crypto = require('crypto');
const { QueryTypes } = require('sequelize');
const { sequelize } = require('../config/database');
const { recordPing, _clearCache } = require('../services/usageAnalytics/ping');
const { closeDay, DOMAIN_SQL, tzGroups, runAiWorkRollup } = require('../services/usageAnalytics/aiWork');
const { deleteUserUsage, deleteWorkspaceUsage, pruneUsage } = require('../services/usageAnalytics/retention');
const { localDate, dayRangeUtc } = require('../services/usageAnalytics/tz');
const report = require('../services/usageAnalytics/report');
const online = require('../services/usageAnalytics/online');
const menuWork = require('../services/usageAnalytics/menuWork');

const BASE = process.env.API_BASE || 'http://127.0.0.1:3003';
const WS = 6; const OWNER = 15; const M1 = 16; const M2 = 17; const CLIENT = 18;
const TZ = 'Asia/Seoul';
let fail = 0; let pass = 0;
function check(name, ok, detail) {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail !== undefined ? ' — ' + detail : ''}`);
  if (ok) pass += 1; else fail += 1;
}
const q = (sql, replacements = {}) => sequelize.query(sql, { replacements, type: QueryTypes.SELECT });
const kst = (s) => new Date(`${s}+09:00`);
function devCode(as, ws) {
  const S = process.env.DEV_LOGIN_SECRET;
  const b64u = (b) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const payload = b64u(JSON.stringify({ as, scope: ws ? { ws } : {}, exp: Date.now() + 60000, n: crypto.randomBytes(8).toString('hex'), next: '/' }));
  return `v1.${payload}.${b64u(crypto.createHmac('sha256', S).update(payload).digest())}`;
}
async function api(tok, m, p, b) {
  const r = await fetch(BASE + p, { method: m, headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: `Bearer ${tok}` } : {}) }, body: b ? JSON.stringify(b) : undefined });
  const text = await r.text(); let j = null; try { j = JSON.parse(text); } catch { /* */ }
  return [r.status, j, text];
}
async function login(as, ws) {
  const [s, j] = await api(null, 'POST', '/api/auth/dev-login', { code: devCode(as, ws) });
  if (s !== 200) throw new Error(`dev-login ${as} ${s}`);
  return j.data.access_token || j.data.accessToken || j.data.token;
}
async function usageRows(uid, from = '2030-01-01') {
  return q('SELECT DATE_FORMAT(usage_date, "%Y-%m-%d") d, platform, visits FROM usage_daily WHERE user_id = :uid AND business_id = :biz AND usage_date >= :from ORDER BY usage_date, platform', { uid, biz: WS, from });
}
async function cleanup() {
  await sequelize.query("DELETE FROM usage_daily WHERE usage_date >= '2030-01-01' OR usage_date < '2010-01-01'");
  await sequelize.query("DELETE FROM usage_menu_daily WHERE usage_date >= '2030-01-01' OR usage_date < '2010-01-01'");
  await sequelize.query("DELETE FROM usage_hourly WHERE usage_date >= '2030-01-01' OR usage_date < '2012-01-01' OR user_id = 999999998");
  await sequelize.query("DELETE FROM ai_work_daily WHERE usage_date >= '2030-01-01' OR usage_date < '2010-01-01'");
  await sequelize.query("DELETE FROM usage_rollup_days WHERE usage_date >= '2030-01-01' AND rollup = 'ai_work'");
  await sequelize.query("DELETE FROM tasks WHERE business_id = :biz AND created_at >= '2030-01-01'", { replacements: { biz: WS } });
  await sequelize.query("DELETE FROM messages WHERE created_at >= '2030-01-01' AND content LIKE '[확인용 usage]%'");
  await sequelize.query('DELETE FROM adoption_milestones WHERE business_id = 999999999 OR user_id = 999999998');
  // 4차 — 2030 시험 행
  await sequelize.query("DELETE FROM menu_work_daily WHERE usage_date >= '2030-01-01'");
  await sequelize.query("DELETE FROM usage_rollup_days WHERE usage_date >= '2030-01-01' AND rollup = 'menu_work'");
  await sequelize.query("DELETE FROM audit_logs WHERE business_id = :biz AND created_at >= '2030-01-01'", { replacements: { biz: WS } });
  await sequelize.query("DELETE FROM business_members WHERE created_at = '2030-06-01 00:00:00' AND user_id IN (14, :m1, :m2)", { replacements: { m1: M1, m2: M2 } }); // 51~58 이 심은 멤버(표시 = 만든 시각)
  await sequelize.query("DELETE FROM attendance_events WHERE business_id = :biz AND at >= '2030-01-01'", { replacements: { biz: WS } });
  await sequelize.query("DELETE FROM attendance_days WHERE business_id = :biz AND work_date >= '2030-01-01'", { replacements: { biz: WS } });
}

async function main() {
  await cleanup();
  _clearCache();

  // ── 1. 방문 30분 규칙 · 자정 넘김
  for (const t of ['2030-01-02T09:00:00', '2030-01-02T09:20:00', '2030-01-02T09:55:00', '2030-01-02T23:50:00', '2030-01-03T00:10:00']) {
    await recordPing({ userId: M1, businessId: WS, clientKind: 'web', now: kst(t) });
  }
  let r = await usageRows(M1);
  check('1 첫날 방문 3', r[0] && r[0].d === '2030-01-02' && Number(r[0].visits) === 3, JSON.stringify(r));
  check('1 다음 날 줄 visits 0 · 접속일 2', r.length === 2 && r[1].d === '2030-01-03' && Number(r[1].visits) === 0);
  await recordPing({ userId: M2, businessId: WS, clientKind: 'web', now: kst('2030-01-05T09:00:00') });
  await recordPing({ userId: M2, businessId: WS, clientKind: 'web', now: kst('2030-01-05T09:30:00') });
  r = await usageRows(M2);
  check('1 정확히 30분 = 같은 방문(1)', r.length === 1 && Number(r[0].visits) === 1, JSON.stringify(r));
  await recordPing({ userId: M2, businessId: WS, clientKind: 'web', now: kst('2030-01-06T09:00:00') });
  await recordPing({ userId: M2, businessId: WS, clientKind: 'web', now: new Date(kst('2030-01-06T09:30:00').getTime() + 1000) });
  r = await usageRows(M2, '2030-01-06');
  check('1 30분 1초 = 새 방문(2)', r.length === 1 && Number(r[0].visits) === 2, JSON.stringify(r));

  // ── 2. 날짜 경계: UTC 2030-01-10 23:30 → KST 2030-01-11
  await recordPing({ userId: OWNER, businessId: WS, clientKind: 'web', now: new Date('2030-01-10T23:30:00Z') });
  r = await usageRows(OWNER);
  check('2 UTC 23:30 → 워크스페이스 날짜 다음 날', r.length === 1 && r[0].d === '2030-01-11', JSON.stringify(r));

  // ── 3. 버리는 신호
  const before = (await q("SELECT COUNT(*) n FROM usage_daily WHERE usage_date >= '2030-01-20'"))[0].n;
  await recordPing({ userId: M1, businessId: WS, now: kst('2030-01-20T10:00:00'), impersonator: 14 });
  await recordPing({ userId: CLIENT, businessId: WS, now: kst('2030-01-20T10:00:00') });
  await recordPing({ userId: 19, businessId: WS, now: kst('2030-01-20T10:00:00') }); // AI 계정(role ai)
  await recordPing({ userId: M1, businessId: 7, now: kst('2030-01-20T10:00:00') });   // 속하지 않은 워크스페이스
  const after = (await q("SELECT COUNT(*) n FROM usage_daily WHERE usage_date >= '2030-01-20'"))[0].n;
  check('3 대리 로그인·고객·AI·남의 워크스페이스 → 줄 0', Number(after) === Number(before), `${before}→${after}`);
  await recordPing({ userId: M1, businessId: WS, now: kst('2030-01-21T10:00:00'), menu: '/tasks/123' });
  const menuBad = await q("SELECT COUNT(*) n FROM usage_menu_daily WHERE user_id = :u AND usage_date = '2030-01-21'", { u: M1 });
  const dayRow = await q("SELECT COUNT(*) n FROM usage_daily WHERE user_id = :u AND usage_date = '2030-01-21'", { u: M1 });
  check('3 사전 밖 메뉴 키 → 메뉴 0 · 접속 줄 1', Number(menuBad[0].n) === 0 && Number(dayRow[0].n) === 1);
  await recordPing({ userId: M1, businessId: WS, now: kst('2026-12-20T10:00:00'), menu: 'task' });
  const early = await q("SELECT COUNT(*) n FROM usage_menu_daily WHERE user_id = :u AND usage_date = '2026-12-20'", { u: M1 });
  check('3 시행일 전 메뉴 키 → 버림', Number(early[0].n) === 0);
  await sequelize.query("DELETE FROM usage_daily WHERE user_id = :u AND usage_date = '2026-12-20'", { replacements: { u: M1 } });
  await recordPing({ userId: M1, businessId: WS, now: kst('2030-01-21T10:05:00'), menu: 'task' });
  await recordPing({ userId: M1, businessId: WS, now: kst('2030-01-21T10:06:00'), menu: 'task' });
  const ok = await q("SELECT opens FROM usage_menu_daily WHERE user_id = :u AND usage_date = '2030-01-21' AND menu_key = 'task'", { u: M1 });
  check('3 시행일 뒤 사전 안 메뉴 → 열기 2', ok[0] && Number(ok[0].opens) === 2, JSON.stringify(ok));

  // ── 4. 같은 날 웹 + 앱
  await recordPing({ userId: OWNER, businessId: WS, clientKind: 'web', now: kst('2030-01-25T09:00:00') });
  await recordPing({ userId: OWNER, businessId: WS, clientKind: 'ios', now: kst('2030-01-25T09:05:00') });
  r = await usageRows(OWNER, '2030-01-25');
  check('4 웹+앱 = 줄 2(기기별 방문 1씩)', r.length === 2 && r.every((x) => Number(x.visits) === 1), JSON.stringify(r));

  // HTTP — 핑은 언제나 204
  const tokM1 = await login('member', WS);
  const tokOwner = await login('owner', WS);
  const tokAdmin = await login('admin', null);
  const tokClient = await login('client', WS);
  const [s1] = await api(tokM1, 'POST', '/api/usage/ping', { business_id: WS, client_kind: 'web', menu: 'task' });
  const [s2] = await api(tokM1, 'POST', '/api/usage/ping', { business_id: 'x', menu: '<script>' });
  const [s3] = await api(tokClient, 'POST', '/api/usage/ping', { business_id: WS });
  const [s4] = await api(null, 'POST', '/api/usage/ping', { business_id: WS });
  check('HTTP 핑 204 · 엉터리 204 · 고객 204 · 로그인 없음 401', s1 === 204 && s2 === 204 && s3 === 204 && s4 === 401, `${s1} ${s2} ${s3} ${s4}`);
  const today = localDate(new Date(), TZ);
  const todayRow = await q('SELECT visits FROM usage_daily WHERE user_id = :u AND business_id = :b AND usage_date = :d', { u: M1, b: WS, d: today });
  check('HTTP 핑 → 오늘 줄 생김(member1 ws6)', todayRow.length >= 1);
  const clientRow = await q('SELECT COUNT(*) n FROM usage_daily WHERE user_id = :u', { u: CLIENT });
  check('HTTP 고객 핑 → 줄 0', Number(clientRow[0].n) === 0);

  // ── 5. 업무 AI 비율 — 2030-02-01 KST 에 10건
  const { from } = dayRangeUtc('2030-02-01', TZ);
  const at = new Date(from.getTime() + 3600 * 1000);
  const mk = async (via, extra = {}) => {
    const [id] = await sequelize.query(
      `INSERT INTO tasks (business_id, title, created_by, status, created_via, from_candidate_id, recurrence_parent_id, created_at, updated_at)
       VALUES (:biz, '[확인용 usage] 비율', :me, 'not_started', :via, :cand, :rec, :at, :at)`,
      { replacements: { biz: WS, me: M1, via, cand: extra.cand || null, rec: extra.rec || null, at } });
    return id;
  };
  const anyTask = (await q('SELECT id FROM tasks WHERE business_id = :b ORDER BY id LIMIT 1', { b: WS }))[0].id;
  const anyCand = (await q('SELECT id FROM task_candidates ORDER BY id LIMIT 1'))[0];
  const ids = [];
  for (let i = 0; i < 5; i += 1) ids.push(await mk(null));
  ids.push(await mk('ai_draft')); ids.push(await mk('ai_draft'));
  ids.push(await mk(null, { cand: anyCand ? anyCand.id : 1 }));
  ids.push(await mk('agent'));
  ids.push(await mk(null, { rec: anyTask }));
  await closeDay('2030-02-01', TZ, [WS]);
  const t5 = await q("SELECT by_kind k, SUM(n) n FROM ai_work_daily WHERE usage_date = '2030-02-01' AND business_id = :b AND domain = 'task' GROUP BY by_kind", { b: WS });
  const c5 = Object.fromEntries(t5.map((x) => [x.k, Number(x.n)]));
  check('5 업무 통 human5 · assisted3 · external1 · system1 · auto0', c5.human === 5 && c5.ai_assisted === 3 && c5.external_ai === 1 && c5.system === 1 && !c5.ai_auto, JSON.stringify(c5));
  const sum5 = report.aiSummary(t5.map((x) => ({ domain: 'task', kind: x.k, n: x.n })));
  check('5 AI 비율 4÷9 = 44.4%', sum5.total.ratio === 44.4, String(sum5.total.ratio));
  const src5 = (await q('SELECT COUNT(*) n FROM tasks WHERE business_id = :b AND created_at >= :f AND created_at < :t', { b: WS, ...dayRangeUtc('2030-02-01', TZ), f: from, t: dayRangeUtc('2030-02-01', TZ).to }))[0].n;
  check('5 다섯 통 합 = 원천 건수', Object.values(c5).reduce((a, b) => a + b, 0) === Number(src5), `${Object.values(c5).reduce((a, b) => a + b, 0)} vs ${src5}`);

  // ── 9. 닫힌 날 불변 — 그 날 업무 1건 지우고 다시 닫아도 숫자 그대로 · 같은 날 재실행 멱등
  await sequelize.query('DELETE FROM tasks WHERE id = :id', { replacements: { id: ids[0] } });
  const again = await closeDay('2030-02-01', TZ, [WS]);
  const t9 = await q("SELECT SUM(n) n FROM ai_work_daily WHERE usage_date = '2030-02-01' AND business_id = :b AND domain = 'task'", { b: WS });
  check('9 닫힌 날 다시 닫기 = 0줄 · 합 10 그대로', again.rows === 0 && Number(t9[0].n) === 10, `${again.rows} ${t9[0].n}`);

  // ── 6. 채팅 AI 비율 — 팀방 + 안내방 2030-02-02
  const team = (await q("SELECT id FROM conversations WHERE business_id = :b AND channel_type = 'internal' ORDER BY id LIMIT 1", { b: WS }))[0];
  const plat = (await q("SELECT id FROM conversations WHERE business_id = :b AND channel_type = 'platform' ORDER BY id LIMIT 1", { b: WS }))[0];
  const aiUser = (await q('SELECT id FROM users WHERE is_ai = 1 ORDER BY id LIMIT 1'))[0];
  const d6 = dayRangeUtc('2030-02-02', TZ); const at6 = new Date(d6.from.getTime() + 3600 * 1000);
  const msg = async (conv, sender, o = {}) => sequelize.query(
    `INSERT INTO messages (conversation_id, sender_id, content, kind, is_ai, ai_mode_used, ai_draft_approved, meta, created_at, updated_at)
     VALUES (:conv, :sender, '[확인용 usage] 글', 'text', :ai, :mode, :appr, :meta, :at, :at)`,
    { replacements: { conv, sender, ai: o.ai ? 1 : 0, mode: o.mode || null, appr: o.appr === undefined ? null : o.appr, meta: o.meta ? JSON.stringify(o.meta) : null, at: at6 } });
  if (team && plat && aiUser) {
    for (let i = 0; i < 12; i += 1) await msg(team.id, M1);
    await msg(team.id, M1, { meta: { via: { agent: 'anthropic' } } });
    for (let i = 0; i < 3; i += 1) await msg(team.id, aiUser.id, { ai: true, mode: 'draft', appr: 1 });
    for (let i = 0; i < 2; i += 1) await msg(team.id, aiUser.id, { ai: true, mode: 'auto' });
    for (let i = 0; i < 2; i += 1) await msg(team.id, aiUser.id, { ai: true, mode: 'draft', appr: 0 });
    for (let i = 0; i < 5; i += 1) await msg(plat.id, aiUser.id, { ai: true, mode: 'auto' });
    await closeDay('2030-02-02', TZ, [WS]);
    const t6 = await q("SELECT by_kind k, SUM(n) n FROM ai_work_daily WHERE usage_date = '2030-02-02' AND business_id = :b AND domain = 'chat' GROUP BY by_kind", { b: WS });
    const c6 = Object.fromEntries(t6.map((x) => [x.k, Number(x.n)]));
    check('6 채팅 human12 · external1 · assisted3 · auto2 (안내방·미승인 제외)', c6.human === 12 && c6.external_ai === 1 && c6.ai_assisted === 3 && c6.ai_auto === 2, JSON.stringify(c6));
    const s6 = report.aiSummary(t6.map((x) => ({ domain: 'chat', kind: x.k, n: x.n })));
    check('6 AI 비율 6÷18 = 33.3%', s6.total.ratio === 33.3, String(s6.total.ratio));
    if (process.argv.includes('--control')) {
      const noPlat = DOMAIN_SQL.chat.replace("AND c.channel_type <> 'platform'", '');
      const ctl = await q(noPlat, { ids: [WS], from: d6.from, to: d6.to });
      const auto = ctl.filter((x) => x.kind === 'ai_auto').reduce((a, x) => a + Number(x.n), 0);
      check('11 대조: 안내방 제외를 빼면 ai_auto 2 → 7', auto === 7, String(auto));
    }
  } else check('6 채팅 사례 준비(팀방·안내방·AI 계정)', false, JSON.stringify({ team, plat, aiUser }));

  // ── 8. 흐름 — dev 실데이터 손 SQL 대조(14일 안 첫 업무)
  const now = new Date();
  const f = await report.funnel({ from: '2026-09-01', to: localDate(now, 'UTC'), now });
  const ex = new Set((await require('../services/billingExemptView').exemptBusinessIds()).map(Number)); // 관리자 소유는 빼지 않는다(12-27)
  const coh = (await q("SELECT id, created_at FROM businesses WHERE created_at >= '2026-09-01'")).filter((b) => !ex.has(Number(b.id)));
  const mature = coh.filter((b) => now - new Date(b.created_at) >= 14 * 86400000);
  const ft = new Map((await q("SELECT business_id b, reached_at at FROM adoption_milestones WHERE user_id = 0 AND milestone_key = 'first_task'")).map((x) => [Number(x.b), new Date(x.at)]));
  const reached = mature.filter((b) => ft.has(Number(b.id)) && ft.get(Number(b.id)) - new Date(b.created_at) <= 14 * 86400000).length;
  const step = f.steps.find((s) => s.key === 'first_task');
  check('8 코호트 = 면제만 뺀 수(관리자 소유 포함)', f.cohort === coh.length, `${f.cohort} vs ${coh.length} (제외 ${f.excluded})`);
  check('8 첫 업무 14일 분모·도달 = 손 SQL', step.d14.denom === mature.length && step.d14.reached === reached, `${step.d14.denom}/${step.d14.reached} vs ${mature.length}/${reached}`);
  check('8 분모 10 미만이면 비율 null', f.steps.every((s) => ['d7', 'd14', 'd30'].every((w) => s[w].denom >= 10 || s[w].rate === null)));

  // ── 10. 삭제·보관
  await sequelize.query("INSERT INTO usage_daily (usage_date, business_id, user_id, platform, visits, first_at, last_at) VALUES ('2030-03-01', 999999999, 999999998, 'web', 1, NOW(), NOW())");
  await sequelize.query("INSERT INTO usage_menu_daily (usage_date, business_id, user_id, menu_key, opens) VALUES ('2030-03-01', 999999999, 999999998, 'task', 1)");
  await sequelize.query("INSERT INTO adoption_milestones (business_id, user_id, milestone_key, reached_at) VALUES (999999999, 0, 'first_task', NOW()), (999999999, 999999998, 'first_task', NOW())");
  await deleteUserUsage(999999998);
  const left = await q("SELECT (SELECT COUNT(*) FROM usage_daily WHERE user_id = 999999998) a, (SELECT COUNT(*) FROM usage_menu_daily WHERE user_id = 999999998) b, (SELECT COUNT(*) FROM adoption_milestones WHERE user_id = 999999998) c, (SELECT COUNT(*) FROM adoption_milestones WHERE business_id = 999999999 AND user_id = 0) d");
  check('10 계정 삭제 → 그 사람 줄 0 · 워크스페이스 표지 남음', Number(left[0].a) + Number(left[0].b) + Number(left[0].c) === 0 && Number(left[0].d) === 1, JSON.stringify(left[0]));
  await sequelize.query("INSERT INTO usage_daily (usage_date, business_id, user_id, platform, visits, first_at, last_at) VALUES ('2030-03-02', 999999999, 999999997, 'web', 1, NOW(), NOW())");
  await deleteWorkspaceUsage(999999999);
  const left2 = await q('SELECT (SELECT COUNT(*) FROM usage_daily WHERE business_id = 999999999) a, (SELECT COUNT(*) FROM adoption_milestones WHERE business_id = 999999999 AND user_id = 0) d');
  check('10 워크스페이스 정리 → 줄 0 · user 0 표지는 남김', Number(left2[0].a) === 0 && Number(left2[0].d) === 1, JSON.stringify(left2[0]));
  await sequelize.query("INSERT INTO usage_daily (usage_date, business_id, user_id, platform, visits, first_at, last_at) VALUES ('2009-01-01', 999999999, 999999996, 'web', 1, NOW(), NOW())");
  await pruneUsage();
  const old = await q("SELECT COUNT(*) n FROM usage_daily WHERE usage_date = '2009-01-01'");
  check('10 13개월 넘은 줄 정리 → 0', Number(old[0].n) === 0);

  // ── 13. (Fable 완료 검증 차단 2) 탈퇴한 사람 몫은 사람 칸 0 으로 · 영구 정리된 워크스페이스는 집계 대상 밖
  const anon = (await q('SELECT id FROM users WHERE anonymized_at IS NOT NULL ORDER BY id LIMIT 1'))[0];
  if (anon) {
    const d13 = dayRangeUtc('2030-02-03', TZ);
    await sequelize.query(`INSERT INTO tasks (business_id, title, created_by, status, created_at, updated_at)
       VALUES (:biz, '[확인용 usage] 탈퇴자', :u, 'not_started', :at, :at)`, { replacements: { biz: WS, u: anon.id, at: new Date(d13.from.getTime() + 3600000) } });
    await closeDay('2030-02-03', TZ, [WS]);
    const r13 = await q("SELECT user_id u, n FROM ai_work_daily WHERE usage_date = '2030-02-03' AND business_id = :b AND domain = 'task'", { b: WS });
    check('13 탈퇴한 사람의 업무 → 사람 칸 0 · 그 사람 줄 0', r13.length === 1 && Number(r13[0].u) === 0 && Number(r13[0].n) === 1, JSON.stringify(r13));
  } else check('13 탈퇴 사용자 준비', false, '익명화된 사용자가 dev 에 없음');
  const purged = (await q('SELECT id FROM businesses WHERE purged_at IS NOT NULL ORDER BY id LIMIT 1'))[0];
  const groups = await tzGroups(null);
  const allIds = new Set([...groups.values()].flat());
  check('13 영구 정리된 워크스페이스는 집계 대상 밖 · 살아 있는 ws6 은 안', (!purged || !allIds.has(Number(purged.id))) && allIds.has(WS), purged ? String(purged.id) : 'none');

  // ── 14. (차단 1) 첫 실행 표시가 없으면 AI_WORK_FROM 부터 저절로 되메우고 표시를 남긴다 · 표시가 있으면 최근 3일만
  const hadInit = (await q("SELECT done_at FROM usage_rollup_days WHERE rollup = 'ai_work_init' AND business_id = 0"))[0];
  await sequelize.query("DELETE FROM usage_rollup_days WHERE rollup = 'ai_work_init' AND business_id = 0");
  const r14a = await runAiWorkRollup();
  const init14 = (await q("SELECT COUNT(*) n FROM usage_rollup_days WHERE rollup = 'ai_work_init' AND business_id = 0"))[0].n;
  const r14b = await runAiWorkRollup();
  check('14 표시 없음 → 되메움(첫날부터) · 표시 생김 · 다음 실행은 3일만', r14a.backfill === true && Number(init14) === 1 && r14b.backfill === false && r14b.days < r14a.days,
    `${r14a.days}일 → ${r14b.days}일`);
  if (hadInit) await sequelize.query("UPDATE usage_rollup_days SET done_at = :t WHERE rollup = 'ai_work_init' AND business_id = 0", { replacements: { t: hadInit.done_at } });

  // ── 15. (차단 3) 단계 끝 줄의 7·14·30일 분모 = init 뒤에 만든 곳만(그 전 곳은 «처음 본 날» 이라 시각을 모른다)
  const initRow = (await q("SELECT done_at FROM usage_rollup_days WHERE rollup = 'milestones_init' AND business_id = 0"))[0];
  const st1 = f.steps.find((x) => x.key === 'stage_1_done');
  const timedMature = initRow ? coh.filter((b) => new Date(b.created_at) >= new Date(initRow.done_at) && now - new Date(b.created_at) >= 14 * 86400000).length : -1;
  check('15 단계 끝 14일 분모 = init 뒤 만든 곳(성숙)', st1 && st1.d14.denom === timedMature, `${st1 && st1.d14.denom} vs ${timedMature}`);
  const st1Set = new Set((await q("SELECT business_id b FROM adoption_milestones WHERE user_id = 0 AND milestone_key = 'stage_1_done'")).map((x) => Number(x.b)));
  const s1Hand = coh.filter((b) => st1Set.has(Number(b.id))).length;
  check('15 단계 끝 지금까지 도달 = 손 SQL(옛 곳 포함)', st1 && st1.reached_total === s1Hand, `${st1 && st1.reached_total} vs ${s1Hand}`);

  // 15 대조: 처음 채운 날을 2026-09-01 로 옮기면 분모가 그 뒤 만든 성숙 코호트로 늘어난다(판정이 init 을 실제로 본다)
  if (initRow) {
    await sequelize.query("UPDATE usage_rollup_days SET done_at = '2026-09-01 00:00:00' WHERE rollup = 'milestones_init' AND business_id = 0");
    const f2 = await report.funnel({ from: '2026-09-01', to: localDate(now, 'UTC'), now });
    await sequelize.query("UPDATE usage_rollup_days SET done_at = :t WHERE rollup = 'milestones_init' AND business_id = 0", { replacements: { t: initRow.done_at } });
    const want = coh.filter((b) => new Date(b.created_at) >= new Date('2026-09-01T00:00:00Z') && now - new Date(b.created_at) >= 14 * 86400000).length;
    const got = f2.steps.find((x) => x.key === 'stage_1_done').d14.denom;
    check('15 대조: init 을 앞당기면 단계 분모가 따라 늘어남', want > 0 && got === want, `${got} vs ${want}`);
  }

  // ── 12. 관리자 문 · 응답에 본문 없음
  const [so] = await api(tokOwner, 'GET', '/api/admin/usage-stats/workspaces');
  const [sa, ja] = await api(tokAdmin, 'GET', '/api/admin/usage-stats/workspaces?days=30&include_excluded=1');
  check('12 대표 403 · 관리자 200', so === 403 && sa === 200, `${so} ${sa}`);
  const [sw, , tw] = await api(tokAdmin, 'GET', `/api/admin/usage-stats/workspaces/${WS}?days=400`);
  const title = (await q("SELECT title FROM tasks WHERE business_id = :b AND title NOT LIKE '[확인용 usage]%' ORDER BY id DESC LIMIT 1", { b: WS }))[0];
  const room = (await q("SELECT title name FROM conversations WHERE business_id = :b AND title IS NOT NULL AND title <> '' AND (SELECT CONCAT_WS(' ', name, brand_name) FROM businesses WHERE id = :b) NOT LIKE CONCAT('%', title, '%') ORDER BY id DESC LIMIT 1", { b: WS }))[0]; // 워크스페이스 이름과 겹치는 방 이름은 헛빨강
  check('12 멤버 화면 200 · 업무 제목·방 이름 없음', sw === 200 && !(title && tw.includes(title.title)) && !(room && tw.includes(room.name)), `${sw}`);
  const ws6 = ja && ja.data && ja.data.rows.find((x) => x.business_id === WS);
  check('12 워크스페이스 표에 ws6 접속일 ≥ 1', ws6 && ws6.active_days >= 1, ws6 ? JSON.stringify({ d: ws6.active_days, v: ws6.visits, j: ws6.members_joined }) : 'none');
  const [sf, jf] = await api(tokAdmin, 'GET', '/api/admin/usage-stats/funnel?from=2026-09-01');
  const [sai, jai] = await api(tokAdmin, 'GET', '/api/admin/usage-stats/ai?days=90');
  check('12 흐름·AI 200', sf === 200 && sai === 200 && jf.data.steps.length === 12 && jai.data.domains.length === 4, `${sf} ${sai}`);
  const [sbad] = await api(tokAdmin, 'GET', '/api/admin/usage-stats/funnel?from=2026-12-10&to=2026-12-01');
  check('12 거꾸로 기간 400', sbad === 400, String(sbad));
  const [sbad2] = await api(tokAdmin, 'GET', '/api/admin/usage-stats/funnel?from=2026-02-30');
  check('12 없는 날짜 400', sbad2 === 400, String(sbad2));
  const [, jt] = await api(tokAdmin, 'GET', '/api/admin/usage-stats/workspaces');
  check('12 기록 시작일 YYYY-MM-DD', /^\d{4}-\d{2}-\d{2}$/.test(String(jt.data.tracking_started)), String(jt.data.tracking_started));

  // ── 21~29. 2차 — 활동 시간(usage_hourly) · 지금 접속중(online.js) (설계 문서 «2차» 검증 사례 1~9)
  const hourly = async (uid, d) => Object.fromEntries((await q('SELECT hour, active_seconds s FROM usage_hourly WHERE user_id = :uid AND business_id = :biz AND usage_date = :d', { uid, biz: WS, d }))
    .map((x) => [Number(x.hour), Number(x.s)]));
  const ping = (uid, t, kind = 'web', extra = {}) => recordPing({ userId: uid, businessId: WS, clientKind: kind, now: kst(t), ...extra });
  for (const t of ['09:00:00', '09:02:00', '09:04:00', '09:40:00']) await ping(M2, `2030-03-01T${t}`);
  let h = await hourly(M2, '2030-03-01'); r = await usageRows(M2, '2030-03-01');
  check('21 09:00·09:02·09:04·09:40 → 9시 240초 · 방문 2', h[9] === 240 && Object.keys(h).length === 1 && Number(r[0].visits) === 2, JSON.stringify(h));
  await ping(M2, '2030-03-02T09:00:00'); await ping(M2, '2030-03-02T09:05:00');
  await ping(M2, '2030-03-03T09:00:00'); await ping(M2, '2030-03-03T09:05:01');
  const h2a = await hourly(M2, '2030-03-02'); const h2b = await hourly(M2, '2030-03-03');
  check('22 틈 300초 = 300 · 301초 = 0(잘라 더하지 않음)', h2a[9] === 300 && !h2b[9], `${JSON.stringify(h2a)} ${JSON.stringify(h2b)}`);
  await ping(M2, '2030-03-04T09:58:00'); await ping(M2, '2030-03-04T10:01:00');
  h = await hourly(M2, '2030-03-04');
  check('23 09:58·10:01 → 9시 120 · 10시 60', h[9] === 120 && h[10] === 60, JSON.stringify(h));
  await ping(M2, '2030-03-05T23:58:00'); await ping(M2, '2030-03-06T00:01:00');
  const h4a = await hourly(M2, '2030-03-05'); const h4b = await hourly(M2, '2030-03-06');
  r = await usageRows(M2, '2030-03-05');
  check('24 자정 23:58·00:01 → 23시 120 · 다음 날 0시 60 · 방문 1·0',
    h4a[23] === 120 && h4b[0] === 60 && r.length === 2 && Number(r[0].visits) === 1 && Number(r[1].visits) === 0, `${JSON.stringify(h4a)} ${JSON.stringify(h4b)} ${JSON.stringify(r)}`);
  await ping(M2, '2030-03-07T09:00:00', 'web'); await ping(M2, '2030-03-07T09:01:00', 'desktop');
  await ping(M2, '2030-03-07T09:02:00', 'web'); await ping(M2, '2030-03-07T09:03:00', 'desktop');
  h = await hourly(M2, '2030-03-07'); r = await usageRows(M2, '2030-03-07');
  // 기준점을 기기별로 되돌리면 같은 신호가 240 이 된다(2026-12-16 손 대조로 FAIL 확인) — 180 이 합집합의 판별
  check('25 웹·데스크탑 번갈아 → 180(합집합) · 기기별 방문 1·1', h[9] === 180 && r.length === 2 && r.every((x) => Number(x.visits) === 1), JSON.stringify(h));
  online._clear();
  await ping(M2, '2030-03-08T09:00:00');
  await ping(M2, '2030-03-08T09:02:00', 'web', { idle: true });
  const st = (t, uid = M2) => { const x = online.snapshot(kst(t).getTime()).find((o) => o.user_id === uid && o.business_id === WS); return x ? x.state : 'off'; };
  const s259 = st('2030-03-08T09:02:59'); const s301 = st('2030-03-08T09:03:01');
  const lastIdle = (await q("SELECT DATE_FORMAT(last_at, '%H:%i') t FROM usage_daily WHERE user_id = :u AND business_id = :b AND usage_date = '2030-03-08'", { u: M2, b: WS }))[0];
  await ping(M2, '2030-03-08T09:04:00', 'web', { idle: true });
  await ping(M2, '2030-03-08T09:06:00');
  h = await hourly(M2, '2030-03-08');
  await ping(OWNER, '2030-03-08T09:00:00');
  const sOff = st('2030-03-08T09:03:01', OWNER);
  check('26 idle 은 DB 안 씀(last_at 00:00 UTC 그대로) · 적립 0', lastIdle && lastIdle.t === '00:00' && !h[9], `${lastIdle && lastIdle.t} ${JSON.stringify(h)}`);
  check('26 상태 09:02:59 접속중 · 09:03:01 자리 비움 · idle 없으면 꺼짐', s259 === 'active' && s301 === 'idle' && sOff === 'off', `${s259} ${s301} ${sOff}`);
  await ping(M1, '2026-12-21T10:00:00'); await ping(M1, '2026-12-21T10:02:00');
  const pre = await q("SELECT COUNT(*) n FROM usage_hourly WHERE user_id = :u AND usage_date = '2026-12-21'", { u: M1 });
  const preDaily = await q("SELECT COUNT(*) n FROM usage_daily WHERE user_id = :u AND business_id = :b AND usage_date = '2026-12-21'", { u: M1, b: WS });
  check('27 시행일 전 날짜 → usage_hourly 0줄 · usage_daily 생김', Number(pre[0].n) === 0 && Number(preDaily[0].n) === 1);
  await sequelize.query("DELETE FROM usage_daily WHERE user_id = :u AND usage_date = '2026-12-21'", { replacements: { u: M1 } });
  online._clear();
  await recordPing({ userId: M2, businessId: WS, clientKind: 'web', impersonator: 14 });
  await recordPing({ userId: CLIENT, businessId: WS, clientKind: 'web' });
  check('28 대리 로그인·고객 핑 → 접속 상태 없음', online.snapshot().length === 0, String(online.snapshot().length));
  const [sOn, jOn, tOn] = await api(tokAdmin, 'GET', '/api/admin/usage-stats/online');
  const [sOnOwner] = await api(tokOwner, 'GET', '/api/admin/usage-stats/online');
  const m1On = jOn && jOn.data.workspaces.find((w) => w.business_id === WS);
  const m1p = m1On && m1On.people.find((p) => p.user_id === M1);
  check('28 HTTP 핑 뒤 /online 에 member1 접속중 · 고객 없음 · 대표 403', sOn === 200 && sOnOwner === 403 && m1p && m1p.state === 'active' && !m1On.people.find((p) => p.user_id === CLIENT),
    `${sOn} ${sOnOwner} ${m1p ? m1p.state : 'none'}`);
  const menus = new Set(require('../config/usageMenus').MENU_KEYS);
  check('28 /online 응답 메뉴는 사전 값·null 만 · 경로 없음', jOn.data.workspaces.every((w) => w.people.every((p) => p.menu === null || menus.has(p.menu))) && !tOn.includes('/tasks/'), '');
  const [sMd, jMd] = await api(tokAdmin, 'GET', `/api/admin/usage-stats/workspaces/${WS}/members/${M1}?days=7`);
  const [sMdO] = await api(tokOwner, 'GET', `/api/admin/usage-stats/workspaces/${WS}/members/${M1}?days=7`);
  const [sTr, jTr] = await api(tokAdmin, 'GET', '/api/admin/usage-stats/trend?days=30');
  check('28 날별 상세·흐름 200 · 대표 403', sMd === 200 && sMdO === 403 && Array.isArray(jMd.data.rows) && sTr === 200 && jTr.data.daily.length === 30 && jTr.data.heatmap.length === 7, `${sMd} ${sMdO} ${sTr}`);
  const md = await require('../services/usageAnalytics/activity').memberDays(WS, M2, { days: 30, now: kst('2030-03-08T12:00:00') });
  const d4 = md.rows.find((x) => x.date === '2030-03-04');
  check('28 날별 상세 2030-03-04 활동 180 · 9시 120 · 10시 60', d4 && d4.active_seconds === 180 && d4.hours[9] === 120 && d4.hours[10] === 60, d4 ? JSON.stringify({ a: d4.active_seconds }) : 'none');
  const wm = await report.workspaceMembers(WS, { days: 8, now: kst('2030-03-08T12:00:00') });
  const wm2 = wm.members.find((m) => m.user_id === M2);
  // 03-01~03-08 M2: 240+300+0+180+120+60+180+0 = 1080 · 접속일 8 → 하루 평균 135
  check('28 멤버 하루 평균 = 기간 합 ÷ 접속일 (1080÷8 = 135)', wm2 && wm2.active_seconds === 1080 && wm2.active_days_since === 8 && wm2.avg_active_seconds === 135,
    wm2 ? JSON.stringify({ s: wm2.active_seconds, d: wm2.active_days_since, a: wm2.avg_active_seconds }) : 'none');
  await sequelize.query("INSERT INTO usage_hourly (usage_date, business_id, user_id, hour, active_seconds) VALUES ('2030-03-09', :b, 999999998, 9, 60), ('2011-01-01', :b, 999999997, 9, 60)", { replacements: { b: WS } });
  await deleteUserUsage(999999998);
  await pruneUsage();
  const gone = await q("SELECT COUNT(*) n FROM usage_hourly WHERE user_id IN (999999998, 999999997)");
  check('29 탈퇴·13개월 정리 → usage_hourly 0줄', Number(gone[0].n) === 0, String(gone[0].n));

  // ── 41~48. 4차 — 메뉴별 사용량(menu_work_daily) (설계 문서 «4차» 검증 사례)
  const mwOf = async (d, menu) => Object.fromEntries((await q('SELECT CONCAT(measure, ".", by_kind) k, n FROM menu_work_daily WHERE usage_date = :d AND business_id = :b AND menu_key = :m',
    { d, b: WS, m: menu })).map((x) => [x.k, Number(x.n)]));
  const liveOf = async (d, menu) => Object.fromEntries((await menuWork.computeDay(d, TZ, [WS], { live: true }))
    .filter((x) => x.menu === menu).map((x) => [`${x.measure}.${x.kind}`, x.n]));
  const audit = async (d, rows) => {
    const at = new Date(dayRangeUtc(d, TZ).from.getTime() + 3 * 3600 * 1000);
    for (const [uid, action, tt, tid] of rows) {
      await sequelize.query('INSERT INTO audit_logs (user_id, business_id, action, target_type, target_id, created_at) VALUES (:uid, :b, :action, :tt, :tid, :at)',
        { replacements: { uid, b: WS, action, tt, tid, at } });
    }
  };
  // 41. 대상 수 — 문서 A 에 create 1 + visibility 1 + update 7, 문서 B 에 update 1 → 손댄 것 2 (행 수 10 이 아니다)
  await audit('2030-04-01', [[M1, 'post.create', 'post', 990001], [M1, 'post.visibility_change', 'post', 990001],
    ...Array.from({ length: 7 }, () => [M1, 'post.update', 'post', 990001]), [M2, 'post.update', 'post', 990002]]);
  await menuWork.closeDay('2030-04-01', TZ, [WS]);
  const d41 = await mwOf('2030-04-01', 'docs');
  check('41 문서 손댄 것 = 대상 2(행 10 아님) · 쓴 사람 2', d41['touched.human'] === 2 && d41['people.human'] === 2, JSON.stringify(d41));
  // 41b. (Fable 완료 검증 B1) 같은 문서를 'post'·'Post' 로 적어도 대상 1 · 대조: id 가 다르면 2 · (N4) target_id 없는 일괄 행 2개 = 그 행동 1
  await audit('2030-04-07', [[M1, 'post.update', 'post', 990031], [M1, 'signature.request', 'Post', 990031],
    [M1, 'file.bulk_delete', 'file', null], [M1, 'file.bulk_delete', 'file', null]]);
  const d41b = await liveOf('2030-04-07', 'docs');
  const f41b = await liveOf('2030-04-07', 'files');
  check('41b 대소문자 다른 같은 대상 = 1 · id 없는 같은 일괄 행동 = 1', d41b['touched.human'] === 1 && f41b['touched.human'] === 1, `${JSON.stringify(d41b)} ${JSON.stringify(f41b)}`);
  await audit('2030-04-08', [[M1, 'post.update', 'post', 990031], [M1, 'signature.request', 'Post', 990032]]);
  const c41b = await liveOf('2030-04-08', 'docs');
  check('41b 대조: 대상 id 가 다르면 2', c41b['touched.human'] === 2, JSON.stringify(c41b));
  // 42. 빼는 목록 — 열람·내보내기·자동·알림 부수·외부 AI 조회·사람 없는 행 → 어느 메뉴도 0
  await audit('2030-04-02', [[M1, 'kb.secret_reveal', 'KbDocument', 990010], [OWNER, 'payroll.bank_account_view', 'payroll', 990011],
    [M1, 'file.purge', 'file', 990012], [M1, 'event.change_notified', 'calendar_event', 990013], [OWNER, 'agent.search_mail', 'business', WS],
    [null, 'mail.auto_ack_sent', 'email_message', 990014], [M1, 'auth.login', 'user', M1], [M1, 'create', 'conversation', 990015], [OWNER, 'workspace.invoice_defaults_auto', 'business', WS]]);
  const d42 = (await menuWork.computeDay('2030-04-02', TZ, [WS], { live: true })).filter((x) => x.measure === 'touched');
  check('42 빼는 목록 → 손댄 것 0(other 포함)', d42.length === 0, JSON.stringify(d42));
  // 43. AI 한 통 — T1 에 agent.create_task(task) + 사람 task.create + agent(business), T2 에 사람 task.update → ai 1 · human 1
  await audit('2030-04-03', [[OWNER, 'agent.create_task', 'task', 990021], [M1, 'task.create', 'task', 990021],
    [OWNER, 'agent.create_task', 'business', WS], [M2, 'task.update', 'task', 990022]]);
  const d43 = await liveOf('2030-04-03', 'task');
  check('43 같은 대상에 AI 가 닿으면 AI 한 통 — ai 1 · human 1', d43['touched.ai'] === 1 && d43['touched.human'] === 1, JSON.stringify(d43));
  // 43 대조: 같은 행에서 agent 행만 빼면 T1 이 사람 몫으로 돌아와 human 2 (한 통 규칙이 실제로 판정을 가른다)
  await audit('2030-04-04', [[M1, 'task.create', 'task', 990021], [M2, 'task.update', 'task', 990022]]);
  const c43 = await liveOf('2030-04-04', 'task');
  check('43 대조: AI 행이 없으면 human 2', c43['touched.human'] === 2 && !c43['touched.ai'], JSON.stringify(c43));
  // 44. 닫힌 날 불변 — 업무 4건 → 닫은 뒤 1건 지움 → 다시 닫아도 4 · 대조: 그때 세면 3
  const { from: f44 } = dayRangeUtc('2030-04-05', TZ);
  const t44 = [];
  for (let i = 0; i < 4; i += 1) {
    const [id] = await sequelize.query(`INSERT INTO tasks (business_id, title, created_by, status, created_at, updated_at)
      VALUES (:b, '[확인용 usage] 메뉴', :me, 'not_started', :at, :at)`, { replacements: { b: WS, me: M1, at: new Date(f44.getTime() + 3600000) } });
    t44.push(id);
  }
  await menuWork.closeDay('2030-04-05', TZ, [WS]);
  await sequelize.query('DELETE FROM tasks WHERE id = :id', { replacements: { id: t44[0] } });
  const again44 = await menuWork.closeDay('2030-04-05', TZ, [WS]);
  const d44 = await mwOf('2030-04-05', 'task');
  const l44 = await liveOf('2030-04-05', 'task');
  check('44 닫힌 날 다시 닫기 0줄 · 업무 만든 것 4 그대로', again44.rows === 0 && d44['made.human'] === 4, `${again44.rows} ${JSON.stringify(d44)}`);
  check('44 대조: 닫힘을 건너뛰고 그때 세면 3', l44['made.human'] === 3, JSON.stringify(l44));
  const aw44 = (await q("SELECT SUM(n) n FROM ai_work_daily WHERE usage_date = '2030-04-05' AND business_id = :b AND domain = 'task'", { b: WS }))[0].n;
  check('44 업무 만든 것 합 = ai_work_daily 합', Number(aw44) === 4, String(aw44));
  // 45. 출퇴근 — 직접 누름 1 · auto_focus 만 1 · admin_fix 만 1 → human 1 · system 2 · 쓴 사람 1
  const att = async (uid, source) => {
    const at = new Date('2030-04-06T00:30:00Z');
    const [dayId] = await sequelize.query(`INSERT INTO attendance_days (business_id, user_id, work_date, clock_in_at, created_at, updated_at)
      VALUES (:b, :uid, '2030-04-06', :at, :at, :at)`, { replacements: { b: WS, uid, at } });
    await sequelize.query(`INSERT INTO attendance_events (business_id, user_id, attendance_day_id, kind, at, source, actor_user_id, created_at, updated_at)
      VALUES (:b, :uid, :dayId, 'clock_in', :at, :source, :uid, :at, :at)`, { replacements: { b: WS, uid, dayId, at, source } });
  };
  await att(M1, 'user'); await att(M2, 'auto_focus'); await att(OWNER, 'admin_fix');
  const d45 = await liveOf('2030-04-06', 'attendance');
  check('45 근태 human 1 · system 2 · 쓴 사람 1 · 손댄 것 없음', d45['made.human'] === 1 && d45['made.system'] === 2 && d45['people.human'] === 1
    && !Object.keys(d45).some((k) => k.startsWith('touched')), JSON.stringify(d45));
  // 46. dev 전체 대조 — 닫힌 날 업무·대화·일정·보낸 메일 «만든 것» 합 = ai_work_daily 같은 날 합
  //   데모 워크스페이스(onmuni-demo)는 뺀다 — 도움말 그림을 찍을 때마다(매일 · scripts/wiki-shots.js --seed) 자료를 «지난 날짜» 로 다시 심어
  //   두 집계가 닫힌 시각이 다르면 어긋난다(2026-12-22 실측 15건 전부 이곳). 제품에서는 지난 날짜 자료가 새로 생기지 않는다.
  const [demo46] = await q("SELECT id FROM businesses WHERE slug = 'onmuni-demo'"); const x46 = demo46 ? demo46.id : 0;
  const s46 = await q(`SELECT (SELECT COALESCE(SUM(n),0) FROM menu_work_daily WHERE measure = 'made' AND usage_date < '2030-01-01' AND business_id <> :x46
      AND (menu_key IN ('task','talk','calendar') OR (menu_key = 'mail' AND by_kind IN ('human','ai')))) m,
    (SELECT COALESCE(SUM(a.n),0) FROM ai_work_daily a WHERE a.usage_date < '2030-01-01' AND a.business_id <> :x46 AND EXISTS (SELECT 1 FROM usage_rollup_days r
      WHERE r.rollup = 'menu_work' AND r.usage_date = a.usage_date AND r.business_id = a.business_id)) w`, { x46 });
  check('46 dev 닫힌 날 네 영역 만든 것 합 = ai_work_daily 합', Number(s46[0].m) === Number(s46[0].w) && Number(s46[0].m) > 0, `${s46[0].m} vs ${s46[0].w}`);
  // 47. 관리자 문 · 응답에 사람·대상 번호·근태 시각 없음
  const [s47o] = await api(tokOwner, 'GET', '/api/admin/usage-stats/menus');
  const [s47, j47, t47] = await api(tokAdmin, 'GET', `/api/admin/usage-stats/menus?days=30&business_id=${WS}`);
  check('47 대표 403 · 관리자 200 · 메뉴 17줄', s47o === 403 && s47 === 200 && j47.data.menus.length === 17, `${s47o} ${s47} ${j47 && j47.data && j47.data.menus.length}`);
  check('47 응답에 user_id·target_id·출근 시각·이름 칸 없음', !/"user_id"|"target_id"|"clock_in_at"|"work_total_sec"|"display_name"/.test(t47));
  const [s47b] = await api(tokAdmin, 'GET', '/api/admin/usage-stats/menus?business_id=abc');
  check('47 잘못된 워크스페이스 번호 400', s47b === 400, String(s47b));
  // 49. 업무 흐름(2026-12-22) — tasks 직접 센 값과 같다 · 제목·사람 번호 없음
  const tf = j47.data.task_flow || {};
  const sinceUtc = new Date(Date.parse(`${j47.data.since}T00:00:00+09:00`));
  const untilUtc = new Date(Date.parse(`${j47.data.until}T00:00:00+09:00`) + 86400000);
  const [d49] = await sequelize.query(`SELECT SUM(created_at >= :s AND created_at < :u) c, SUM(created_at >= :s AND created_at < :u AND assignee_id IS NOT NULL AND assignee_id <> created_by) o,
      SUM(status IS NULL OR status NOT IN ('completed','canceled')) op FROM tasks WHERE business_id = :b`, { replacements: { s: sinceUtc, u: untilUtc, b: WS }, type: QueryTypes.SELECT });
  check('49 업무 흐름 = 직접 센 값(새 업무·맡김·열린 것)', tf.created === Number(d49.c || 0) && tf.to_others === Number(d49.o || 0) && tf.open_now === Number(d49.op || 0), `${JSON.stringify(tf)} vs ${JSON.stringify(d49)}`);
  check('49 업무 흐름 칸 7개 · 숫자만', Object.keys(tf).length === 7 && Object.values(tf).every((v) => Number.isInteger(v)), JSON.stringify(tf));
  // 50. «오늘 접속한 사람» — 제외한 곳에서만 온 사람 수(2026-12-22): 실고객 + 빠진 사람 = 전체(사람 단위) · 전체·날짜별 표에는 0
  // 사례를 심는다(없으면 0+0 으로 헛통과) — 제외한 곳에만 온 사람 1 + 실고객 쪽(ws6)에도 온 member1 1. 이미 있는 줄은 건드리지 않는다.
  const ex50 = [...(await require('../services/usageAnalytics/report').excludedMap()).keys()];
  const [only50] = await q(`SELECT u.id FROM users u WHERE u.is_ai = 0 AND u.platform_role <> 'platform_admin' AND NOT EXISTS (SELECT 1 FROM usage_daily d WHERE d.user_id = u.id AND d.usage_date = :d) LIMIT 1`, { d: today });
  await recordPing({ userId: M1, businessId: WS });
  const [b50] = await q('SELECT id FROM businesses WHERE id IN (:ex) AND id NOT IN (SELECT business_id FROM usage_daily WHERE usage_date = :d) LIMIT 1', { ex: [...ex50, 0], d: today });
  const [, z50] = await api(tokAdmin, 'GET', '/api/admin/usage-stats/people?days=7&today_only=1');
  if (b50 && only50) await sequelize.query(`INSERT INTO usage_daily (usage_date, business_id, user_id, platform, visits, first_at, last_at) VALUES (:d, :b, :u, 'app', 1, NOW(), NOW()), (:d, :b, :m, 'app', 1, NOW(), NOW())`,
    { replacements: { d: today, b: b50.id, u: only50.id, m: M1 } });
  const P50 = '/api/admin/usage-stats/people?days=7';
  const [, r50] = await api(tokAdmin, 'GET', `${P50}&today_only=1`);
  const [, a50] = await api(tokAdmin, 'GET', `${P50}&today_only=1&scope=all`);
  const [, d50] = await api(tokAdmin, 'GET', P50);
  check('50 실고객 오늘 + 빠진 사람 = 전체 오늘', r50.data.counts.today + r50.data.counts.excluded_today === a50.data.counts.today, `${r50.data.counts.today}+${r50.data.counts.excluded_today} vs ${a50.data.counts.today}`);
  check('50 심은 두 명 중 제외한 곳에만 온 1명만 셈', !!(b50 && only50) && r50.data.counts.excluded_today === z50.data.counts.excluded_today + 1, `${z50.data.counts.excluded_today} → ${r50.data.counts.excluded_today}`);
  if (b50 && only50) await sequelize.query("DELETE FROM usage_daily WHERE usage_date = :d AND business_id = :b AND user_id IN (:us) AND platform = 'app'", { replacements: { d: today, b: b50.id, us: [only50.id, M1] } });
  check('50 전체·날짜별 표에는 빠진 사람 0', a50.data.counts.excluded_today === 0 && d50.data.counts.excluded_today === 0);
  await excludeRule();
  // 48. 탈퇴 연결 없음(사람 칸 없음) · 워크스페이스 정리·13개월 정리는 지운다
  await sequelize.query("INSERT INTO menu_work_daily (usage_date, business_id, menu_key, measure, by_kind, n) VALUES ('2011-01-01', :b, 'task', 'made', 'human', 1), ('2030-05-01', 999999999, 'task', 'made', 'human', 1)", { replacements: { b: WS } });
  await deleteWorkspaceUsage(999999999);
  await pruneUsage();
  const g48 = await q("SELECT COUNT(*) n FROM menu_work_daily WHERE usage_date = '2011-01-01' OR business_id = 999999999");
  check('48 워크스페이스 정리·13개월 정리 → menu_work_daily 0줄', Number(g48[0].n) === 0, String(g48[0].n));
  await sequelize.query('DELETE FROM tasks WHERE id IN (:ids)', { replacements: { ids: t44 } });

  await cleanup();
  console.log(`\n${pass} PASS · ${fail} FAIL`);
}

// ── 51~58. 제외 규칙(2026-12-27 · 지메이트 재현) — 2030-06-15 에 심고 그 날을 «오늘» 로 읽는다(그 창에는 심은 줄뿐이라 숫자가 정확히 정해진다)
//   A = 주인이 관리자 · 면제 아님(지메이트형) · B = 남의 실고객 곳에 관리자가 멤버 · X = 면제한 곳
async function excludeRule() {
  const { peopleDays } = require('../services/usageAnalytics/people');
  const { trend } = require('../services/usageAnalytics/trend');
  const { menuVolume } = require('../services/usageAnalytics/menuVolume');
  const activity = require('../services/usageAnalytics/activity');
  const D = '2030-06-15'; const Y = '2030-06-14'; const now = kst(`${D}T12:00:00`);
  const exempt = [...(await report.excludedMap()).keys()];
  const [a] = await q(`SELECT b.id, b.owner_id FROM businesses b JOIN users u ON u.id = b.owner_id WHERE u.platform_role = 'platform_admin' AND b.deleted_at IS NULL
      AND b.owner_id NOT IN (:us) AND b.id NOT IN (:ex) AND NOT EXISTS (SELECT 1 FROM business_members m WHERE m.business_id = b.id AND m.user_id IN (:us)) ORDER BY b.id DESC LIMIT 1`, { ex: [...exempt, 0], us: [OWNER, M1, M2, 14] });
  const [x] = await q('SELECT id FROM businesses WHERE id IN (:ex) AND deleted_at IS NULL LIMIT 1', { ex: [...exempt, 0] });
  const admins = await report.adminUserIds();
  if (!a || !x || !admins.includes(14) || [OWNER, M1, M2].some((u) => admins.includes(u))) { check('51 사례 준비(관리자 소유·면제 아닌 곳 · 면제한 곳)', false, JSON.stringify({ a, x })); return; }
  const A = Number(a.id); const BOSS = Number(a.owner_id); const B = 7; const X = Number(x.id); const ADM = 14;
  const base = (await report.workspaceTable({ days: 7, includeExcluded: true, now })).rows.find((w) => w.business_id === A);
  for (const uid of [ADM, M1, M2]) await sequelize.query("INSERT INTO business_members (business_id, user_id, role, joined_at, created_at, updated_at) VALUES (:b, :u, 'member', '2030-06-01', '2030-06-01', '2030-06-01')", { replacements: { b: A, u: uid } });
  // [날, 곳, 사람, 방문, 활동 초]
  const seed = [[D, A, BOSS, 3, 100], [D, A, M1, 2, 200], [D, A, M2, 1, 300], [D, B, OWNER, 4, 400], [D, B, ADM, 5, 500], [Y, B, ADM, 1, 50], [D, X, M1, 7, 700], [D, X, ADM, 6, 600]];
  for (const [d, b, u, v, sec] of seed) {
    await sequelize.query("INSERT INTO usage_daily (usage_date, business_id, user_id, platform, visits, first_at, last_at) VALUES (:d, :b, :u, 'web', :v, :at, :at)", { replacements: { d, b, u, v, at: kst(`${d}T${u === ADM ? '11' : '09'}:00:00`) } });
    await sequelize.query('INSERT INTO usage_hourly (usage_date, business_id, user_id, hour, active_seconds) VALUES (:d, :b, :u, 9, :s)', { replacements: { d, b, u, s: sec } });
  }
  await sequelize.query("INSERT INTO usage_menu_daily (usage_date, business_id, user_id, menu_key, opens) VALUES (:y, :b, :boss, 'task', 1), (:d, :b, :m, 'task', 1)", { replacements: { y: Y, d: D, b: A, boss: BOSS, m: M1 } });
  await sequelize.query("INSERT INTO ai_work_daily (usage_date, business_id, user_id, domain, by_kind, n) VALUES (:d, :b, :boss, 'task', 'external_ai', 5), (:d, :b, :m, 'task', 'human', 5)", { replacements: { d: D, b: A, boss: BOSS, m: M1 } });

  const SC = { real: {}, all: { includeExcluded: true }, excluded: { onlyExcluded: true } };
  const each = async (fn) => ({ real: await fn(SC.real), all: await fn(SC.all), excluded: await fn(SC.excluded) });
  const P = await each((o) => peopleDays({ days: 7, todayOnly: true, now, ...o }));
  const T = await each((o) => trend({ days: 7, now, ...o }));
  const W = await each((o) => report.workspaceTable({ days: 7, now, ...o }));
  const keys = (p) => p.people.map((r) => `${r.business_id}:${r.user_id}${r.excluded ? '/' + r.excluded : ''}`).sort().join(' ');
  const want = (arr) => arr.sort().join(' ');
  check('51 지메이트형 실고객만 = 멤버 2명(+B 주인) · 관리자 0', keys(P.real) === want([`${A}:${M1}`, `${A}:${M2}`, `${B}:${OWNER}`]), keys(P.real));
  check('51 제외한 기록만 = 관리자 사람 + 면제한 곳(면제 까닭이 먼저)', keys(P.excluded) === want([`${A}:${BOSS}/platform_admin`, `${B}:${ADM}/platform_admin`, `${X}:${M1}/exempt`, `${X}:${ADM}/exempt`]), keys(P.excluded));
  const last = (t) => t.daily[t.daily.length - 1]; const prev = (t) => t.daily[t.daily.length - 2];
  check('51 추이 DAU 실고객 3 · 전체 5', last(T.real).dau === 3 && last(T.all).dau === 5, `${last(T.real).dau} ${last(T.all).dau}`);
  const row = (w, b) => w.rows.find((r) => r.business_id === b);
  const pick = (r) => r && [r.active_people, r.visits, r.active_days, r.active_seconds, r.person_days].join('/');
  check('51 표에 관리자 소유 곳이 나오고 멤버 몫만(2명·방문 3·500초)', pick(row(W.real, A)) === '2/3/1/500/2' && row(W.real, A).excluded === null, pick(row(W.real, A)));
  check('52 실고객 곳의 관리자 몫이 빠짐(B 1명·방문 4·1일·400초) · 전체는 들어감', pick(row(W.real, B)) === '1/4/1/400/1' && pick(row(W.all, B)) === '2/10/2/950/3', `${pick(row(W.real, B))} ${pick(row(W.all, B))}`);
  check('52 마지막 접속도 관리자 것이 아님 · 관리자만 온 날은 0', new Date(row(W.real, B).last_seen_at).getTime() === kst(`${D}T09:00:00`).getTime() && prev(T.real).dau === 0 && prev(T.real).workspaces === 0 && prev(T.all).workspaces === 1, `${prev(T.real).workspaces} ${prev(T.all).workspaces}`);
  check('53 면제한 곳은 실고객 표에 없고 제외 표에만 · 제외 표에 A·B 없음', !row(W.real, X) && !!row(W.excluded, X) && !row(W.excluded, A) && !row(W.excluded, B) && W.excluded.rows.every((r) => r.excluded === 'exempt'));
  const sum = (f) => [f('real'), f('excluded'), f('all')];
  const adds = ([r1, e1, a1]) => r1 + e1 === a1 && r1 > 0 && e1 > 0;
  const c1 = sum((k) => P[k].counts.rows); const c2 = sum((k) => last(T[k]).visits); const c3 = sum((k) => last(T[k]).active_seconds);
  check('54 줄 수·방문·활동 초: 실고객 + 제외 = 전체', adds(c1) && adds(c2) && adds(c3), JSON.stringify([c1, c2, c3]));
  check('54 오늘 사람: 실고객 3 + 빠진 2 = 전체 5 · 전체·제외 보기의 빠진 수 0', P.real.counts.today === 3 && P.real.counts.excluded_today === 2 && P.all.counts.today === 5 && !P.all.counts.excluded_today && !P.excluded.counts.excluded_today, `${P.real.counts.today}+${P.real.counts.excluded_today} vs ${P.all.counts.today}`);
  check('55 팀원 수에서 관리자 멤버를 빼고 7일 팀원 ≤ 팀원', row(W.real, A).members_joined === row(W.all, A).members_joined - 1 && row(W.all, A).members_joined === base.members_joined + 3 && row(W.real, A).members_active_7d === 2, `${row(W.real, A).members_joined} ${row(W.all, A).members_joined} ${row(W.real, A).members_active_7d}`);
  const ai = await report.aiOverview({ days: 7, now });
  check('56 관리자가 AI 로 만든 일은 그대로 셈(AI 탭·표 50%)', ai.total.ratio === 50 && row(W.real, A).ai_ratio === 50, `${ai.total.ratio} ${row(W.real, A).ai_ratio}`);
  const mv = await each((o) => menuVolume({ days: 7, businessId: A, now, ...o }));
  const od = (k) => mv[k].menus.find((m) => m.menu === 'task').opened_days;
  check('56 메뉴 연 날은 관리자만 연 날이 빠짐(1) · 전체 2', od('real') === 1 && od('all') === 2, `${od('real')} ${od('all')}`);
  // 57. 빈 목록 — 관리자 0 · 면제 0 이어도 오류 없이
  const none = { excluded: new Map(), admins: [], now, days: 7 };
  const e0 = await each((o) => peopleDays({ ...none, todayOnly: true, ...o })); const t0 = await each((o) => trend({ ...none, ...o }));
  check('57 빈 목록 → 실고객 = 전체 7줄 · 제외 0줄', e0.real.counts.rows === 7 && e0.all.counts.rows === 7 && e0.excluded.counts.rows === 0 && last(t0.real).dau === 5 && last(t0.excluded).dau === 0, `${e0.real.counts.rows} ${e0.excluded.counts.rows}`);
  const e1 = await peopleDays({ ...none, admins, todayOnly: true });
  check('57 면제 0 · 관리자만 있어도 빠진 사람 2', e1.counts.excluded_today === 2, String(e1.counts.excluded_today));
  // 57 대조 — 옛 규칙(관리자 소유 곳 통째 제외)이면 A 멤버가 사라지고, 사람 거르기를 빼면 관리자가 섞인다
  const old = await peopleDays({ days: 7, todayOnly: true, now, excluded: new Map([...exempt.map((i) => [i, 'exempt']), [A, 'x']]) });
  const nof = await peopleDays({ days: 7, todayOnly: true, now, admins: [] });
  check('57 대조: 옛 규칙이면 A 0줄 · 사람 거르기 없으면 관리자 2줄', !old.people.some((r) => r.business_id === A) && nof.people.filter((r) => [BOSS, ADM].includes(r.user_id)).length === 2);
  // 58. 지금 접속중·상세 — 숫자는 그대로, 사람 꼬리표만
  online._clear();
  for (const u of [BOSS, M1]) online.touch({ userId: u, businessId: A, platform: 'web', menu: null, active: true, nowMs: now.getTime() });
  const on = await activity.onlineNow({ now, excluded: await report.excludedMap(), admins });
  const w58 = on.workspaces.find((w) => w.business_id === A);
  check('58 지금 접속중 합계 2 그대로 · 관리자 사람만 꼬리표', on.active === 2 && w58.excluded === null && w58.people.find((p) => p.user_id === BOSS).excluded === 'platform_admin' && w58.people.find((p) => p.user_id === M1).excluded === null);
  const wm = await report.workspaceMembers(A, { days: 7, now });
  const g = (u) => wm.members.find((m) => m.user_id === u);
  check('58 상세는 관리자 숫자도 보이고 꼬리표', g(M1).platform_admin === false && g(ADM).platform_admin === true && (!g(BOSS) || (g(BOSS).platform_admin === true && g(BOSS).visits === 3)), JSON.stringify(wm.members.map((m) => [m.user_id, m.platform_admin, m.visits])));
  online._clear();
}

main().then(() => sequelize.close().then(() => process.exit(fail ? 1 : 0)))
  .catch(async (e) => { console.error(e); await cleanup().catch(() => {}); process.exit(1); });
