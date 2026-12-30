// services/loginDevicePurge.js — 끝난 로그인 기기(login_devices) 행 90일 정리 (docs/ACCOUNT_SECURITY_DESIGN.md 5절)
//   지우는 것 = 끊은 지 90일 · 또는 90일 넘게 안 쓰였고 살아 있는 로그인이 하나도 없는 기기. 살아 있는 로그인(앱은 365일)이 달린 기기는 안 건드린다.
//   끝난 로그인 기록(loginRecordPurge)과 같은 스위치 — 기본은 세기만, LOGIN_RECORD_PURGE_APPLY=1 일 때만 지운다.
// cronalive-exempt: 사람 단위 로그인 기기의 날짜 기준 정리 — 워크스페이스와 무관하다.
'use strict';
const { sequelize } = require('../config/database');

const WHERE = `COALESCE(d.revoked_at, d.last_seen_at) < DATE_SUB(:now, INTERVAL 90 DAY)
  AND (d.revoked_at IS NOT NULL OR NOT EXISTS (SELECT 1 FROM refresh_tokens rt WHERE rt.user_id = d.user_id AND rt.login_device_id = d.id AND rt.revoked_at IS NULL AND rt.expires_at > :now))`;

/** @param {{ now?: Date, apply?: boolean, onlyUserIds?: number[] }} [o] onlyUserIds — 검사가 자기 시험 계정만 지우게 좁힌다 */
async function runLoginDevicePurge({ now = new Date(), apply = process.env.LOGIN_RECORD_PURGE_APPLY === '1', onlyUserIds = null } = {}) {
  const scope = onlyUserIds ? ' AND d.user_id IN (:uids)' : '';
  const replacements = { now, uids: onlyUserIds && onlyUserIds.length ? onlyUserIds : [0] };
  const [rows] = await sequelize.query(`SELECT d.id FROM login_devices d WHERE ${WHERE}${scope} ORDER BY d.id LIMIT 5000`, { replacements });
  const out = { mode: apply ? 'apply' : 'report', candidates: rows.length, deleted: 0 };
  if (apply && rows.length) {
    const [res] = await sequelize.query(`DELETE d FROM login_devices d WHERE d.id IN (:ids) AND ${WHERE}`, { replacements: { ...replacements, ids: rows.map((r) => r.id) } });
    out.deleted = Number(res?.affectedRows ?? 0);
  }
  return out;
}

module.exports = { runLoginDevicePurge };
