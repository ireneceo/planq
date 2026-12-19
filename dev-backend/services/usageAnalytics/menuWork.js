// 사용 통계 4차 — 메뉴별 사용량 하루 집계(menu_work_daily) (docs/ADMIN_USAGE_ANALYTICS_DESIGN.md «4차 최종 지표 정의» · Fable DESIGN-FIX 7건)
//
//   measure made    = 그 날 새로 생긴 원 표 행 수(정보량). by_kind human | ai | system | unsplit(출처 칸 없음 — 추정으로 가르지 않는다)
//   measure touched = 그 날 손댄 «대상 수»(audit_logs (target_type, target_id) 중복 제거). by_kind human | ai — 한 대상은 하루 한 통(AI 행이 하나라도 있으면 ai)
//   measure people  = 그 날 그 메뉴에서 사람 몫을 만든·손댄 사람의 고유 수(by_kind human). 누구인지는 저장하지 않는다 — user_id 칸 없음.
//
// ★ 닫힌 날은 다시 계산하지 않는다(usage_rollup_days rollup='menu_work') — 원 표는 지운 것이 빠지고(업무 hard delete),
//   감사 기록은 무료 플랜이 30일만 남는다. 어제 것을 밤에 닫아 두면 90일 창 앞쪽이 «안 씀» 으로 보이지 않는다.
// ★ 업무·대화·일정·보낸 메일의 «만든 것» 은 ai_work_daily 에서 옮긴다(술어 한 곳 — 합이 같아야 한다). 열린 날은 같은 SQL(DOMAIN_SQL)로 그때 센다.
// ★ 대화·Q Note·출퇴근의 «손댄 것» 은 세지 않는다(«—»). 출퇴근은 워크스페이스 단위 건수만 — 사람별 시각·근무시간·장소는 읽지도 않는다.
// cronalive-exempt: 지난 날 집계는 그날 살아 있던 워크스페이스 몫이라 지금 지웠어도 남긴다(닫힌 날 불변). 숫자 행만 쓰고 외부로 아무것도 보내지 않는다.
const { QueryTypes } = require('sequelize');
const { sequelize } = require('../../config/database');
const { localDate, addDays, dayRangeUtc } = require('./tz');
const aiWork = require('./aiWork');
const { isExcludedAction, isAgentWrite, menuOfAction, menuOfAgentTarget, targetKey } = require('../../config/menuActions');

const q = (sql, replacements = {}) => sequelize.query(sql, { replacements, type: QueryTypes.SELECT });
const INIT_DAYS = 30; // 처음 되메움 — 모든 플랜의 감사 최소 보관(30일)이라 플랜끼리 고르게 나온다
const DOMAIN_MENU = { task: 'task', chat: 'talk', event: 'calendar', mail: 'mail' };
const AI_KIND = { external_ai: 'ai', ai_auto: 'ai', ai_assisted: 'ai', system: 'system', human: 'human' };
// 손댄 것을 세지 않는 메뉴(정본이 원 표이거나 근태 내용이라)
const NO_TOUCH = new Set(['talk', 'note', 'attendance']);

// 원 표 «만든 것» — 출처 칸이 없어 unsplit. uid = 만든 사람 칸(없으면 NULL — 쓴 사람 수에 못 넣는다)
const UNSPLIT_SQL = {
  docs: 'SELECT business_id biz, author_id uid, COUNT(*) n FROM posts WHERE business_id IN (:ids) AND created_at >= :from AND created_at < :to GROUP BY biz, uid',
  info: 'SELECT business_id biz, uploaded_by uid, COUNT(*) n FROM kb_documents WHERE business_id IN (:ids) AND created_at >= :from AND created_at < :to GROUP BY biz, uid',
  files: 'SELECT business_id biz, uploader_id uid, COUNT(*) n FROM files WHERE business_id IN (:ids) AND created_at >= :from AND created_at < :to GROUP BY biz, uid',
  bill: 'SELECT business_id biz, created_by uid, COUNT(*) n FROM invoices WHERE business_id IN (:ids) AND created_at >= :from AND created_at < :to GROUP BY biz, uid',
  sale: 'SELECT business_id biz, invited_by uid, COUNT(*) n FROM clients WHERE business_id IN (:ids) AND created_at >= :from AND created_at < :to GROUP BY biz, uid',
  project: 'SELECT business_id biz, NULL uid, COUNT(*) n FROM projects WHERE business_id IN (:ids) AND created_at >= :from AND created_at < :to GROUP BY biz',
  // 녹음 세션 = 그 날 «처음» 나온 session_id
  note: `SELECT biz, uid, COUNT(*) n FROM (SELECT business_id biz, MIN(user_id) uid, session_id, MIN(created_at) first_at
      FROM qnote_usage_events WHERE business_id IN (:ids) AND created_at < :to GROUP BY business_id, session_id) s
    WHERE first_at >= :from GROUP BY biz, uid`,
};

/**
 * 한 시간대 묶음 × 한 날짜의 숫자를 센다(저장하지 않음).
 * @returns {Array<{biz:number, menu:string, measure:string, kind:string, n:number}>}
 */
async function computeDay(ymd, tz, ids, { live = false } = {}) {
  if (!ids.length) return [];
  const { from, to } = dayRangeUtc(ymd, tz);
  const acc = new Map(); // biz|menu|measure|kind → n
  const people = new Map(); // biz|menu → Set(uid)
  const add = (biz, menu, measure, kind, n) => {
    if (!n) return;
    const k = `${biz}|${menu}|${measure}|${kind}`;
    acc.set(k, (acc.get(k) || 0) + Number(n));
  };
  // 팀(owner·admin·member, 사람) — 쓴 사람 수 · 손댄 것 사람 몫의 술어
  const team = new Set((await q(`SELECT bm.business_id biz, bm.user_id uid FROM business_members bm JOIN users u ON u.id = bm.user_id
      WHERE bm.business_id IN (:ids) AND bm.role IN ('owner','admin','member') AND u.is_ai = 0`, { ids })).map((r) => `${r.biz}|${r.uid}`));
  const person = (biz, menu, uid) => {
    if (!uid || !team.has(`${biz}|${uid}`)) return;
    const k = `${biz}|${menu}`;
    if (!people.has(k)) people.set(k, new Set());
    people.get(k).add(Number(uid));
  };

  // ① 만든 것 — 업무·대화·일정·보낸 메일 (닫힌 날 = ai_work_daily, 열린 날 = 같은 SQL)
  let domainRows;
  if (live) {
    domainRows = [];
    for (const d of aiWork.DOMAINS) for (const r of await q(aiWork.DOMAIN_SQL[d], { ids, from, to })) domainRows.push({ ...r, domain: d });
  } else {
    await aiWork.closeDay(ymd, tz, ids); // 아직 안 닫혔으면 먼저 닫는다(닫힌 곳은 건너뜀)
    domainRows = await q(`SELECT business_id biz, user_id uid, domain, by_kind kind, SUM(n) n FROM ai_work_daily
        WHERE usage_date = :d AND business_id IN (:ids) GROUP BY business_id, user_id, domain, by_kind`, { d: ymd, ids });
  }
  for (const r of domainRows) {
    const menu = DOMAIN_MENU[r.domain]; const kind = AI_KIND[r.kind];
    if (!menu || !kind) continue;
    add(Number(r.biz), menu, 'made', kind, r.n);
    if (kind === 'human') person(Number(r.biz), menu, Number(r.uid));
  }
  // 받은 메일 — 정보량(system). 사람 사용이 아니다
  for (const r of await q(`SELECT business_id biz, COUNT(*) n FROM email_messages WHERE business_id IN (:ids) AND direction = 'inbound'
      AND created_at >= :from AND created_at < :to GROUP BY business_id`, { ids, from, to })) add(Number(r.biz), 'mail', 'made', 'system', r.n);
  // 그 밖의 원 표 — unsplit
  for (const [menu, sql] of Object.entries(UNSPLIT_SQL)) {
    for (const r of await q(sql, { ids, from, to })) {
      add(Number(r.biz), menu, 'made', 'unsplit', r.n);
      person(Number(r.biz), menu, Number(r.uid));
    }
  }
  // 출퇴근 — 출근 기록이 있는 사람·날. 직접 누름(source='user', 대체 안 됨)이 있으면 human, 자동·관리자 수정만이면 system
  for (const r of await q(`SELECT d.business_id biz, d.user_id uid,
        EXISTS(SELECT 1 FROM attendance_events e WHERE e.attendance_day_id = d.id AND e.source = 'user' AND e.superseded_at IS NULL) direct
      FROM attendance_days d WHERE d.business_id IN (:ids) AND d.work_date = :d AND d.clock_in_at IS NOT NULL`, { ids, d: ymd })) {
    const human = Number(r.direct) === 1;
    add(Number(r.biz), 'attendance', 'made', human ? 'human' : 'system', 1);
    if (human) person(Number(r.biz), 'attendance', Number(r.uid));
  }

  // ② 손댄 것 — 감사 기록의 대상 수
  const rows = await q(`SELECT a.id, a.business_id biz, a.user_id uid, a.action, a.target_type tt, a.target_id tid, u.is_ai
      FROM audit_logs a JOIN users u ON u.id = a.user_id
      WHERE a.business_id IN (:ids) AND a.created_at >= :from AND a.created_at < :to`, { ids, from, to });
  const targets = new Map(); // biz|menu|target → { ai:boolean }
  for (const r of rows) {
    const biz = Number(r.biz);
    let menu = null; let ai = false;
    if (isAgentWrite(r.action)) {
      if (r.tt === 'business') continue;
      menu = menuOfAgentTarget(r.tt); ai = true;
    } else {
      if (isExcludedAction(r.action)) continue;
      menu = menuOfAction(r.action);
      if (!menu) continue;
      if (Number(r.is_ai) === 1) ai = true;
      else if (!team.has(`${biz}|${r.uid}`)) continue; // 고객·게스트·지금 팀 아닌 사람
    }
    if (!menu || NO_TOUCH.has(menu)) continue;
    const key = `${biz}|${menu}|${targetKey(r.tt, r.tid, r.action)}`;
    const cur = targets.get(key) || { ai: false };
    cur.ai = cur.ai || ai;
    targets.set(key, cur);
    if (!ai) person(biz, menu, Number(r.uid));
  }
  for (const [key, v] of targets) {
    const [biz, menu] = key.split('|');
    add(Number(biz), menu, 'touched', v.ai ? 'ai' : 'human', 1);
  }
  for (const [k, set] of people) {
    const [biz, menu] = k.split('|');
    add(Number(biz), menu, 'people', 'human', set.size);
  }
  return [...acc.entries()].map(([k, n]) => {
    const [biz, menu, measure, kind] = k.split('|');
    return { biz: Number(biz), menu, measure, kind, n };
  });
}

/** 한 시간대 묶음 × 한 날짜를 닫는다. 이미 닫힌 워크스페이스는 건너뛴다. 같은 날 재실행은 같은 값(덮어쓰기). */
async function closeDay(ymd, tz, bizIds) {
  if (!bizIds.length) return { rows: 0, closed: 0 };
  const done = await q("SELECT business_id biz FROM usage_rollup_days WHERE rollup = 'menu_work' AND usage_date = :d AND business_id IN (:ids)", { d: ymd, ids: bizIds });
  const closed = new Set(done.map((r) => Number(r.biz)));
  const ids = bizIds.filter((b) => !closed.has(b));
  if (!ids.length) return { rows: 0, closed: 0 };
  const rows = await computeDay(ymd, tz, ids);
  // 건수가 0 인 워크스페이스도 닫는다 — 안 닫으면 읽을 때마다 «진행 중» 으로 다시 센다(지난 날은 새 행이 생기지 않는다)
  const touched = ids;
  await sequelize.transaction(async (t) => {
    for (let i = 0; i < rows.length; i += 500) {
      const chunk = rows.slice(i, i + 500);
      await sequelize.query(
        `INSERT INTO menu_work_daily (usage_date, business_id, menu_key, measure, by_kind, n) VALUES ${chunk.map(() => '(?,?,?,?,?,?)').join(',')}
         ON DUPLICATE KEY UPDATE n = VALUES(n)`,
        { replacements: chunk.flatMap((r) => [ymd, r.biz, r.menu, r.measure, r.kind, r.n]), transaction: t });
    }
    await sequelize.query(
      `INSERT IGNORE INTO usage_rollup_days (rollup, usage_date, business_id) VALUES ${touched.map(() => "('menu_work', ?, ?)").join(',')}`,
      { replacements: touched.flatMap((b) => [ymd, b]), transaction: t });
  });
  return { rows: rows.length, closed: touched.length };
}

/** 기록 시작일(처음 되메운 첫 날) · 되메운 날(그 날까지는 «지운 것은 빠짐») — 아직 안 돌았으면 null */
async function initInfo() {
  const r = (await q("SELECT DATE_FORMAT(usage_date, '%Y-%m-%d') d, done_at FROM usage_rollup_days WHERE rollup = 'menu_work_init' AND business_id = 0 ORDER BY usage_date LIMIT 1"))[0];
  return r ? { from: r.d, backfilledAt: r.done_at } : null;
}

/** 밤 크론 — 각 시간대 «어제» 까지 최근 3일을 닫는다. 첫 실행은 30일 되메움(표시 'menu_work_init'). */
async function runMenuWorkRollup(opts = {}) {
  const now = opts.now instanceof Date ? opts.now : new Date();
  const only = Array.isArray(opts.businessIds) && opts.businessIds.length ? new Set(opts.businessIds.map(Number)) : null;
  const out = { days: 0, rows: 0, closed: 0, backfill: false };
  const init = only ? null : await initInfo();
  let fromDate = opts.fromDate || null;
  const initial = !only && !fromDate && !init;
  if (initial) { fromDate = addDays(localDate(now, 'Asia/Seoul'), -INIT_DAYS); out.backfill = true; }
  const floor = init ? init.from : fromDate;
  for (const [tz, ids] of await aiWork.tzGroups(only)) {
    const last = addDays(localDate(now, tz), -1);
    let d = fromDate || addDays(last, -2);
    if (floor && d < floor) d = floor;
    for (; d <= last; d = addDays(d, 1)) {
      const r = await closeDay(d, tz, ids);
      out.days += 1; out.rows += r.rows; out.closed += r.closed;
    }
  }
  if (initial) {
    await sequelize.query("INSERT IGNORE INTO usage_rollup_days (rollup, usage_date, business_id, done_at) VALUES ('menu_work_init', :d, 0, :now)",
      { replacements: { d: fromDate, now } });
  }
  return out;
}

module.exports = { computeDay, closeDay, runMenuWorkRollup, initInfo, INIT_DAYS, NO_TOUCH, DOMAIN_MENU };
