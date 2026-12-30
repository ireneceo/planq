// services/refreshRotation.js — /api/auth/refresh 가 쓰는 두 판정 (docs/ACCOUNT_SECURITY_DESIGN.md FIX-5·8 · 2026-12-30)
'use strict';
const { sequelize } = require('../config/database');
const { RefreshToken } = require('../models');

// 사람·관리자가 일부러 끊은 이유 — 회전·수령실패로 닫힌 것과 다르다
const CUT_REASONS = ['device_revoked', 'admin'];
const isCutRow = (r) => !!(r && r.revoked_at && CUT_REASONS.includes(r.revoked_reason));

/**
 * 새로고침이 도는 사이에 끊겼나 — 그렇다면 방금 만든 새 행을 닫고 true.
 *   끊기는 «살아 있는 행» 을 닫는다. 읽은 뒤 새 행을 넣는 사이에 끼면 새 행만 살아남아 끊은 기기가 계속 들어온다.
 *   그래서 새 행을 넣은 **뒤에** 옛 행(또는 후속 행)을 다시 본다: 끊기가 먼저였으면 여기서 잡히고, 나중이었으면 새 행도 같이 닫힌다.
 */
async function cutMeanwhile(rowId, newRow = null) {
  const r = await RefreshToken.findByPk(rowId, { attributes: ['id', 'revoked_at', 'revoked_reason'] });
  if (r && !isCutRow(r)) return false;
  if (newRow) await newRow.update({ revoked_at: new Date(), revoked_reason: 'device_revoked' });
  return true;
}

/** 옛 행을 «회전됨» 으로 닫는다. 그사이 끊겼으면 false(새 행도 닫혀 있다). */
async function markRotated(row, successor) {
  const patch = { revoked_at: new Date(), revoked_reason: 'rotated', replaced_by_id: successor.id };
  const [n] = await RefreshToken.update(patch, { where: { id: row.id, revoked_at: null } });
  if (!n) {
    if (await cutMeanwhile(row.id, successor)) return false;
    await row.update({ replaced_by_id: successor.id });   // 다른 창이 먼저 회전했다 — 종전처럼 마지막 것을 후속으로
  }
  return true;
}

/**
 * 같은 기기에 쌓인 «한 번도 안 쓰인 72시간 넘은» 형제 행을 닫는다. 본경로(회전)에서만 부른다.
 *   ★ 제시된 행·방금 만든 행은 뺀다 — 4일 쉬었다 온 사람의 행은 first_used_at 이 비어 있을 수 있다.
 *   ★ 기기가 안 붙은 행은 절대 건드리지 않는다. 시각은 SQL 로만 본다(underscored 인스턴스 속성 함정).
 */
async function closeUndeliveredSiblings(userId, did, keepIds) {
  if (!did) return;
  try {
    await sequelize.query(
      `UPDATE refresh_tokens SET revoked_at = NOW(), revoked_reason = 'superseded_undelivered'
        WHERE user_id = :userId AND login_device_id = :did AND revoked_at IS NULL AND first_used_at IS NULL
          AND created_at < NOW() - INTERVAL 72 HOUR AND id NOT IN (:keepIds)`,
      { replacements: { userId, did, keepIds } });
  } catch (e) { console.warn('[refresh] siblings', e.message); }
}

module.exports = { isCutRow, cutMeanwhile, markRotated, closeUndeliveredSiblings };
