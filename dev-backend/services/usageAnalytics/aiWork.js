// 사용 통계 — AI 업무 비율 하루 집계(ai_work_daily) (docs/ADMIN_USAGE_ANALYTICS_DESIGN.md «최종 지표 정의 — AI 비율» · Fable 차단 1·2·3·4)
//
//   단위 = «만들어지거나 보낸 건» 하나, 위에서부터 처음 맞는 통 하나에만:
//     external_ai(Claude·ChatGPT 연결) → ai_auto(Cue 자동) → ai_assisted(AI 초안·후보를 사람이 확인) → system(반복·예약·메일 답변 업무 등) → human
//   AI 비율 = (external_ai + ai_auto + ai_assisted) ÷ (전체 − system).
//   영역: task · chat · event · mail. 메일은 사람/외부 AI 두 통만(AI 초안 표시 칸이 없다 — 추정으로 채우지 않는다). 문서는 측정 안 함.
//
// ★ 닫힌 날은 다시 계산하지 않는다 — 업무는 hard delete 라 옛 날짜를 다시 쓰면 숫자가 줄어든다(usage_rollup_days 'ai_work').
// ★ 날짜 = 워크스페이스 시간대. 기록 시작 = 2026-10-09(업무 ai_draft 표시가 찍히기 시작한 날) — 그 전은 «기록 시작 전».
// ★ work_events.actor_kind 를 «만든 주체» 판정에 쓰지 않는다(ai_draft 업무도 user/screen · 되메움은 system/cron 이다).
// cronalive-exempt: 지난 날 집계는 그날 살아 있던 워크스페이스 몫이라 지금 지웠어도 남긴다(닫힌 날 불변). 숫자 행만 쓰고 외부로 아무것도 보내지 않는다. 정리는 retention.deleteWorkspaceUsage.
const { QueryTypes } = require('sequelize');
const { sequelize } = require('../../config/database');
const { localDate, addDays, dayRangeUtc, safeTz } = require('./tz');

const AI_WORK_FROM = '2026-10-09';
const DOMAINS = ['task', 'chat', 'event', 'mail'];
const KINDS = ['external_ai', 'ai_auto', 'ai_assisted', 'system', 'human'];
const AI_KINDS = ['external_ai', 'ai_auto', 'ai_assisted'];

const q = (sql, replacements = {}) => sequelize.query(sql, { replacements, type: QueryTypes.SELECT });

// 영역별 SQL — 결과 칸 biz, uid, kind, n. :ids · :from · :to (UTC, [from, to))
const DOMAIN_SQL = {
  task: `SELECT t.business_id biz, t.created_by uid,
      CASE WHEN t.created_via = 'agent' THEN 'external_ai'
           WHEN t.created_via = 'cue' THEN 'ai_auto'
           WHEN t.created_via = 'ai_draft' OR t.from_candidate_id IS NOT NULL THEN 'ai_assisted'
           WHEN t.created_via IN ('mail_reply','booking','payroll') OR t.recurrence_parent_id IS NOT NULL THEN 'system'
           ELSE 'human' END kind, COUNT(*) n
    FROM tasks t WHERE t.business_id IN (:ids) AND t.created_at >= :from AND t.created_at < :to
    GROUP BY biz, uid, kind`,
  // 안내방(platform) 제외 · 나가지 않은 초안(draft 미승인) 제외 · 사람 글은 그 워크스페이스 사람 멤버가 쓴 것만(고객·게스트 글은 우리 업무가 아니다)
  chat: `SELECT biz, uid, kind, COUNT(*) n FROM (SELECT c.business_id biz,
      CASE WHEN m.is_ai = 1 AND (m.ai_mode_used IS NULL OR m.ai_mode_used <> 'draft') AND JSON_EXTRACT(m.meta, '$.via.agent') IS NULL THEN 0
           WHEN m.is_ai = 1 AND m.ai_mode_used = 'draft' THEN COALESCE(m.ai_draft_approved_by, 0)
           ELSE m.sender_id END uid,
      CASE WHEN JSON_EXTRACT(m.meta, '$.via.agent') IS NOT NULL THEN 'external_ai'
           WHEN m.is_ai = 1 AND (m.ai_mode_used IS NULL OR m.ai_mode_used <> 'draft') THEN 'ai_auto'
           WHEN m.is_ai = 1 THEN 'ai_assisted'
           ELSE 'human' END kind
    FROM messages m JOIN conversations c ON c.id = m.conversation_id
    WHERE c.business_id IN (:ids) AND m.created_at >= :from AND m.created_at < :to
      AND m.kind = 'text' AND c.channel_type <> 'platform'
      AND NOT (m.is_ai = 1 AND m.ai_mode_used = 'draft' AND COALESCE(m.ai_draft_approved, 0) = 0)
      AND (m.is_ai = 1 OR JSON_EXTRACT(m.meta, '$.via.agent') IS NOT NULL OR EXISTS (
        SELECT 1 FROM business_members bm WHERE bm.business_id = c.business_id AND bm.user_id = m.sender_id
          AND bm.role IN ('owner','admin','member')))) x
    GROUP BY biz, uid, kind`,
  event: `SELECT e.business_id biz, e.created_by uid,
      CASE WHEN e.created_via = 'agent' THEN 'external_ai'
           WHEN e.created_via = 'cue' THEN 'ai_auto'
           WHEN e.booking_status IS NOT NULL OR e.created_via = 'booking' THEN 'system'
           ELSE 'human' END kind, COUNT(*) n
    FROM calendar_events e WHERE e.business_id IN (:ids) AND e.created_at >= :from AND e.created_at < :to
    GROUP BY biz, uid, kind`,
  mail: `SELECT em.business_id biz, em.sent_by_user_id uid,
      CASE WHEN em.sent_via LIKE 'agent:%' THEN 'external_ai' ELSE 'human' END kind, COUNT(*) n
    FROM email_messages em WHERE em.business_id IN (:ids) AND em.direction = 'outbound' AND em.sent_by_user_id IS NOT NULL
      AND em.sent_at >= :from AND em.sent_at < :to
    GROUP BY biz, uid, kind`,
};

/** 한 시간대 묶음 × 한 날짜를 닫는다. 이미 닫힌 워크스페이스는 건너뛴다. */
async function closeDay(ymd, tz, bizIds) {
  if (!bizIds.length || ymd < AI_WORK_FROM) return { rows: 0, closed: 0 };
  const done = await q("SELECT business_id biz FROM usage_rollup_days WHERE rollup = 'ai_work' AND usage_date = :d AND business_id IN (:ids)",
    { d: ymd, ids: bizIds });
  const closed = new Set(done.map((r) => Number(r.biz)));
  const ids = bizIds.filter((b) => !closed.has(b));
  if (!ids.length) return { rows: 0, closed: 0 };
  const { from, to } = dayRangeUtc(ymd, tz);
  // 탈퇴(익명화)한 사람의 몫은 사람 칸 0 으로 접는다 — 처리방침 제4조 «탈퇴 시 그 사람의 기록 삭제»(Fable 완료 검증 차단 2).
  //   원천(업무·글)은 남으므로 되메움이 그 사람 줄을 다시 만들면 약속이 깨진다. 워크스페이스 몫 건수는 그대로 센다.
  const raw = [];
  for (const domain of DOMAINS) {
    for (const r of await q(DOMAIN_SQL[domain], { ids, from, to })) raw.push({ domain, r });
  }
  const uids = [...new Set(raw.map(({ r }) => Number(r.uid) || 0).filter(Boolean))];
  const gone = new Set(uids.length ? (await q('SELECT id FROM users WHERE id IN (:uids) AND anonymized_at IS NOT NULL', { uids })).map((x) => Number(x.id)) : []);
  const acc = new Map();
  for (const { domain, r } of raw) {
    const uid = gone.has(Number(r.uid)) ? 0 : (Number(r.uid) || 0);
    const k = [ymd, Number(r.biz), uid, domain, r.kind].join('|');
    acc.set(k, (acc.get(k) || 0) + Number(r.n));
  }
  const rows = [...acc.entries()].map(([k, n]) => { const [d, b, u, dom, kind] = k.split('|'); return [d, Number(b), Number(u), dom, kind, n]; });
  const touched = [...new Set(rows.map((r) => r[1]))];
  if (!touched.length) return { rows: 0, closed: 0 };
  await sequelize.transaction(async (t) => {
    for (let i = 0; i < rows.length; i += 500) {
      const chunk = rows.slice(i, i + 500);
      // 같은 (날·워크스페이스·사람·영역·통) 이 두 SQL 줄에서 나올 일은 없지만, 재실행 경합 대비로 덮어쓴다(더하지 않는다).
      await sequelize.query(
        `INSERT INTO ai_work_daily (usage_date, business_id, user_id, domain, by_kind, n) VALUES ${chunk.map(() => '(?,?,?,?,?,?)').join(',')}
         ON DUPLICATE KEY UPDATE n = VALUES(n)`,
        { replacements: chunk.flat(), transaction: t });
    }
    await sequelize.query(
      `INSERT IGNORE INTO usage_rollup_days (rollup, usage_date, business_id) VALUES ${touched.map(() => "('ai_work', ?, ?)").join(',')}`,
      { replacements: touched.flatMap((b) => [ymd, b]), transaction: t });
  });
  return { rows: rows.length, closed: touched.length };
}

async function tzGroups(onlyIds) {
  // 영구 정리(purged_at)된 워크스페이스는 집계하지 않는다 — 정리 훅이 통계를 지운 뒤 되메움이 다시 만들면 안 된다(Fable 차단 2).
  //   지웠지만 아직 정리 전(30일 유예)인 곳은 센다(복구될 수 있고, 정리 때 deleteWorkspaceUsage 가 지운다).
  const rows = await q('SELECT id, timezone FROM businesses WHERE purged_at IS NULL');
  const groups = new Map();
  for (const r of rows) {
    if (onlyIds && !onlyIds.has(Number(r.id))) continue;
    const tz = safeTz(r.timezone);
    if (!groups.has(tz)) groups.set(tz, []);
    groups.get(tz).push(Number(r.id));
  }
  return groups;
}

/**
 * 닫힌 날(각 시간대의 «어제» 까지)을 집계한다. 매일 cron 은 최근 3일(놓친 날 대비) · 되메움은 from 을 준다.
 * @param {{ now?: Date, fromDate?: string, businessIds?: number[] }} opts
 */
async function runAiWorkRollup(opts = {}) {
  const now = opts.now instanceof Date ? opts.now : new Date();
  const only = Array.isArray(opts.businessIds) && opts.businessIds.length ? new Set(opts.businessIds.map(Number)) : null;
  const out = { days: 0, rows: 0, closed: 0, backfill: false };
  // 첫 실행(표시 'ai_work_init' 없음)은 AI_WORK_FROM 부터 되메운다 — 운영 배포 뒤 첫 밤에 저절로(Fable 차단 1).
  //   손으로 돌릴 일을 남기지 않는다. 표시는 끝까지 돈 뒤에만 남긴다(도중에 죽으면 다음 밤 다시 처음부터 — 닫힌 날은 건너뛰므로 안전).
  let fromDate = opts.fromDate || null;
  const initial = !only && !fromDate
    && !(await q("SELECT 1 FROM usage_rollup_days WHERE rollup = 'ai_work_init' AND business_id = 0 LIMIT 1")).length;
  if (initial) { fromDate = AI_WORK_FROM; out.backfill = true; }
  for (const [tz, ids] of await tzGroups(only)) {
    const last = addDays(localDate(now, tz), -1);
    let d = fromDate || addDays(last, -2);
    if (d < AI_WORK_FROM) d = AI_WORK_FROM;
    for (; d <= last; d = addDays(d, 1)) {
      const r = await closeDay(d, tz, ids);
      out.days += 1; out.rows += r.rows; out.closed += r.closed;
    }
  }
  if (initial) {
    await sequelize.query("INSERT IGNORE INTO usage_rollup_days (rollup, usage_date, business_id, done_at) VALUES ('ai_work_init', :d, 0, :now)",
      { replacements: { d: localDate(now, 'UTC'), now } });
  }
  return out;
}

module.exports = { runAiWorkRollup, closeDay, tzGroups, AI_WORK_FROM, DOMAINS, KINDS, AI_KINDS, DOMAIN_SQL };
