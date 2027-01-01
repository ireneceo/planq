// services/loginRecordPurge.js — 끝난 로그인 기록(refresh_tokens) 정리 (2026-12-26)
//
// 왜: 세션 갱신(15분)마다 새 행이 생기는데 지우는 코드가 없어 끝없이 늘었다(운영 11.9만 행 중 6.4만이 끝난 지 90일 넘음).
//   보관 90일은 docs/PLATFORM_SECURITY_DESIGN.md S3 «로그인 기록의 IP·기기 정보는 토큰이 끝난 뒤 90일».
//
// 지우는 것 = **끝난 지 90일** 넘은 행. 끝난 때 = 회수 시각, 회수가 없으면 만료 시각.
// 남기는 것
//   · 살아 있는 세션 전부(아직 안 끝남)
//   · ★ 사람마다 **마지막으로 쓴 행** — «마지막 접속»(services/lastActive · followupSummary · admin_journey)이
//     MAX(last_used_at) 를 읽는다. 다 지우면 오래 쉰 사람의 접속일이 마지막 로그인 날로 뒷걸음친다.
//     남기되 접속 IP·기기 정보는 비운다(아래 blanked) — 90일 뒤에 남는 것은 마지막 접속 시각뿐이다(2027-01-01).
//   · 남는 행이 후속(replaced_by_id, FK NO ACTION)으로 가리키는 행 — 지우면 묶음 전체가 FK 로 실패한다.
// 재사용 감지: 치유 72시간·유예 15분은 90일보다 훨씬 짧다. 90일 넘은 옛 토큰을 다시 내밀면 전에는 401 stale_reuse,
//   이제는 401 no_row — 둘 다 거절이고, 달라지는 것은 감사 행(auth.refresh_reuse)이 안 남는 것뿐이다.
//
// ★ 기본은 **리포트**(세기만). `LOGIN_RECORD_PURGE_APPLY=1` 일 때만 지운다 — 되돌릴 수 없는 삭제라 첫 회차는 숫자를 먼저 본다
//   (services/contentTrash 와 같은 이유로 RETENTION_PURGE_APPLY 와 묶지 않는다).
// ★ 스케줄은 04:00 UTC 정리 회차 안(services/retentionPurge) — 03:30 백업이 그날 지울 행을 품는다.
// cronalive-exempt: 사람 단위 로그인 기록의 날짜 기준 정리 — 워크스페이스와 무관하다.
const { sequelize } = require('../config/database');
const { lastSessionUseMap } = require('./lastActive');

const KEEP_DAYS = 90;
const BATCH = 1000;
const BATCH_PAUSE_MS = 100;
const LOCK_NAME = 'planq_login_record_purge';

const ENDED = 'COALESCE(rt.revoked_at, rt.expires_at) < DATE_SUB(:now, INTERVAL :days DAY)';

/**
 * 사람마다 마지막으로 쓴 행(같은 시각이면 다 · 쓴 때를 모르는 행도)을 뺀다.
 *   상관 서브쿼리로 한 문장에 넣으면 행마다 그 사람 행 전부를 읽는다(개발 실측 1만 행 152초) — 묶음의 사람들만 한 번에 읽는다.
 */
async function dropLastUsed(rows) {
  const last = await lastSessionUseMap(rows.map((r) => r.user_id));
  return rows.filter((r) => {
    const top = last.get(Number(r.user_id));
    return r.last_used_at && top && new Date(r.last_used_at) < top;
  }).map((r) => Number(r.id));
}

/**
 * 남는 행이 후속으로 가리키는 id 를 뺀다. 빼면 그 행의 후속도 «남는 행이 가리키는» 것이 되므로 더 빠질 게 없을 때까지.
 *   가리키는 행은 한 번만 읽고 가르기는 여기서 한다 — `IN (1000개) AND id NOT IN (1000개)` 는 실행 계획 세우기만 3.6초였다.
 */
async function dropReferenced(ids) {
  if (!ids.length) return ids;
  const [refs] = await sequelize.query(
    'SELECT id, replaced_by_id FROM refresh_tokens WHERE replaced_by_id IN (:ids)', { replacements: { ids } });
  const del = new Set(ids);
  for (let changed = true; changed;) {
    changed = false;
    for (const r of refs) {
      if (!del.has(Number(r.id)) && del.delete(Number(r.replaced_by_id))) changed = true;
    }
  }
  return [...del];
}

/**
 * @param {{ now?: Date, apply?: boolean, budgetMs?: number, onlyUserIds?: number[] }} [opts]
 *   apply 를 명시하면 플래그보다 우선(검사·수동 실행용). onlyUserIds — 검사가 자기 시험 계정만 지우게 좁힌다. cron 은 안 넘긴다.
 */
async function runLoginRecordPurge({
  now = new Date(),
  apply = process.env.LOGIN_RECORD_PURGE_APPLY === '1',
  budgetMs = 120_000,
  onlyUserIds = null,
} = {}) {
  const startedAt = Date.now();
  const out = { mode: apply ? 'apply' : 'report', lock: 'acquired', days: KEEP_DAYS, candidates: 0, deleted: 0, held: 0, blanked: 0, failed: 0, truncated: false, duration_ms: 0 };
  // GET_LOCK 은 연결에 묶인다 — 풀에서 다른 연결로 풀면 안 풀린다. 트랜잭션 하나로 같은 연결을 쥔다(지우기는 밖에서 묶음마다 확정).
  return sequelize.transaction(async (lockTx) => {
    const [[lockRow]] = await sequelize.query(`SELECT GET_LOCK('${LOCK_NAME}', 0) AS got`, { transaction: lockTx });
    if (!lockRow || Number(lockRow.got) !== 1) return { ...out, lock: 'busy' };
    try {
      const scope = Array.isArray(onlyUserIds) ? 'AND rt.user_id IN (:uids)' : '';
      const repl = { now, days: KEEP_DAYS, uids: Array.isArray(onlyUserIds) && onlyUserIds.length ? onlyUserIds : [0] };
      let after = 0;
      for (;;) {
        if (Date.now() - startedAt > budgetMs) { out.truncated = true; break; }
        const [rows] = await sequelize.query(
          `SELECT rt.id, rt.user_id, rt.last_used_at FROM refresh_tokens rt WHERE rt.id > :after AND ${ENDED} ${scope} ORDER BY rt.id LIMIT ${BATCH}`,
          { replacements: { ...repl, after } });
        if (!rows.length) break;
        after = Number(rows[rows.length - 1].id);
        const ids = await dropLastUsed(rows);
        out.candidates += ids.length;
        if (apply) {
          const del = await dropReferenced(ids);
          out.held += ids.length - del.length;
          if (del.length) {
            // FK(NO ACTION)는 행마다 바로 검사한다 — 지울 행끼리의 연결을 먼저 끊어 순서와 무관하게 한다(한 트랜잭션)
            //   한 묶음이 실패해도(그 사이 새로 연결됨 등) 그 묶음만 건너뛴다 — 다음 회차가 같은 조건으로 다시 집는다
            out.deleted += await sequelize.transaction(async (transaction) => {
              await sequelize.query('UPDATE refresh_tokens SET replaced_by_id = NULL WHERE id IN (:del)', { replacements: { del }, transaction });
              const [res] = await sequelize.query(
                `DELETE rt FROM refresh_tokens rt WHERE rt.id IN (:del) AND ${ENDED}`, { replacements: { ...repl, del }, transaction });
              return Number(res?.affectedRows ?? 0);
            }).catch((e) => { out.failed += del.length; console.warn('[login-record purge] 묶음 실패', e.message); return 0; });
          }
          await new Promise((r) => setTimeout(r, BATCH_PAUSE_MS));
        }
        if (rows.length < BATCH) break;
      }
      // 지우지 않고 남긴 끝난 행 — IP·기기 정보만 비운다. 세기 모드에서는 지울 행도 포함해 센다(아직 안 지웠으므로).
      const HAS = '(rt.ip_address IS NOT NULL OR rt.user_agent IS NOT NULL)';
      if (!apply) {
        const [[c]] = await sequelize.query(`SELECT COUNT(*) n FROM refresh_tokens rt WHERE ${ENDED} AND ${HAS} ${scope}`, { replacements: repl });
        out.blanked = Number(c.n);
      } else {
        for (after = 0; ;) {
          if (Date.now() - startedAt > budgetMs) { out.truncated = true; break; }
          const [rows] = await sequelize.query(
            `SELECT rt.id FROM refresh_tokens rt WHERE rt.id > :after AND ${ENDED} AND ${HAS} ${scope} ORDER BY rt.id LIMIT ${BATCH}`, { replacements: { ...repl, after } });
          if (!rows.length) break;
          after = Number(rows[rows.length - 1].id);
          const [res] = await sequelize.query('UPDATE refresh_tokens SET ip_address = NULL, user_agent = NULL WHERE id IN (:ids)', { replacements: { ids: rows.map((r) => Number(r.id)) } });
          out.blanked += Number(res?.affectedRows || 0);
          if (rows.length < BATCH) break;
        }
      }
      out.duration_ms = Date.now() - startedAt;
      return out;
    } finally {
      await sequelize.query(`SELECT RELEASE_LOCK('${LOCK_NAME}')`, { transaction: lockTx }).catch(() => {});
    }
  });
}

module.exports = { runLoginRecordPurge, KEEP_DAYS };
