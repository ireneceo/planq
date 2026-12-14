// services/chatAttachmentTrash.js — 원본 파일 휴지통을 채팅 첨부가 따라간다 (2026-12-08, Fable 설계 qmxee0csz).
//
// Irene: «파일 삭제해도 채팅에 남았다고 메뉴들 없어지고 그대로 남아. 모든 곳에서 삭제해야 하는 거 아니야?»
//   11-25 설계(docs/FILE_USAGE_DESIGN.md 결정 1·8·12)는 채팅 첨부를 «사본» 으로 두어 원본을 지워도 열렸다.
//   그래서 Q file 목록에서 짝(File 행)이 빠지고 채팅 행만 남아 «메뉴 없는 줄» 로 보였다 → 채팅만 뒤집는다(업무 첨부는 사본 유지).
//
// 계약
//   · 숨김 = message_attachments.deleted_at/deleted_by/deleted_via_file_id. 행은 지우지 않는다(영구삭제 뒤에도 — 감사).
//   · 읽는 곳은 모델 defaultScope 가 숨긴다. 여기·복구·자리표시 개수·백필만 unscoped().
//   · 대상: file_id = 원본 · 또는 file_id 없는 옛 행 중 경로 완전일치(두 표기) + 같은 워크스페이스 대화방 + 그 경로의 산 File 형제 0
//     (형제가 살아 있으면 옛 행이 누구 것인지 모른다 → 안 숨기는 쪽). 고객 업로드(File 없음)는 경로가 달라 안 걸린다.
//   · 순서: 휴지통 = ① 숨김 → ② isLastLiveRef 쿼터 반환 / 복구 = ① isLastLiveRef 쿼터 재충전 → ② 되살림 (routes/files.js · file_trash.js).
//   · 본문 없이 첨부가 전부 숨겨진 메시지는 고객·게스트에게 메시지째 안 보인다 — meta.att_trashed='1'
//     (utils/messageVisibility 술어 한 곳이 읽는다). 복구로 산 첨부가 돌아오면 지운다.
//   · 신호는 커밋 뒤(t.afterCommit) — 롤백되면 안 나간다. 방은 conv:<id>, 고객에게 안 보이는 메시지면 :staff.
const { Op } = require('sequelize');
const { pathVariants } = require('./fileRefs');

function getIO() { return global.__planqIo || null; }

/** 원본 file 이 휴지통에 들어갈 때 — 같은 트랜잭션에서 부른다. 숨긴 행 수를 돌려준다. */
async function hideForTrashedFile(file, deletedBy, transaction) {
  if (!file || !file.id) return 0;
  const { MessageAttachment, File } = require('../models');
  const { sequelize } = require('../config/database');
  const variants = pathVariants(file.file_path);

  const byId = await MessageAttachment.unscoped().findAll({
    where: { file_id: file.id, deleted_at: null }, attributes: ['id', 'message_id'], transaction,
  });
  let legacy = [];
  if (variants.length && file.business_id) {
    // 그 경로의 산 File 형제가 있으면 옛 행을 건드리지 않는다(원본은 이미 deleted_at 이 찍힌 뒤라 자기 자신은 안 센다)
    const liveSibling = await File.count({
      where: { file_path: { [Op.in]: variants }, deleted_at: null, id: { [Op.ne]: file.id } }, transaction,
    });
    if (!liveSibling) {
      const [rows] = await sequelize.query(
        `SELECT ma.id, ma.message_id FROM message_attachments ma
           JOIN messages m ON m.id = ma.message_id JOIN conversations c ON c.id = m.conversation_id
          WHERE ma.file_id IS NULL AND ma.deleted_at IS NULL AND ma.file_path IN (:v) AND c.business_id = :b`,
        { replacements: { v: variants, b: file.business_id }, transaction });
      legacy = rows;
    }
  }
  const rows = [...byId.map((r) => ({ id: r.id, message_id: r.message_id })), ...legacy];
  if (!rows.length) return 0;
  const ids = [...new Set(rows.map((r) => r.id))];
  await MessageAttachment.unscoped().update(
    { deleted_at: new Date(), deleted_by: deletedBy ?? null, deleted_via_file_id: file.id },
    { where: { id: { [Op.in]: ids } }, transaction });

  const byMsg = groupByMessage(rows);
  await refreshMessageFlags([...byMsg.keys()], transaction);
  afterCommit(transaction, () => emitRemoved(byMsg));
  return ids.length;
}

/** 원본 file 을 복구할 때 — 그 삭제가 숨긴 것만 되살린다. 되살린 행 수를 돌려준다. */
async function restoreForFile(file, transaction) {
  if (!file || !file.id) return 0;
  const { MessageAttachment } = require('../models');
  const rows = await MessageAttachment.unscoped().findAll({
    where: { deleted_via_file_id: file.id, deleted_at: { [Op.ne]: null } }, transaction,
  });
  if (!rows.length) return 0;
  await MessageAttachment.unscoped().update(
    { deleted_at: null, deleted_by: null, deleted_via_file_id: null },
    { where: { id: { [Op.in]: rows.map((r) => r.id) } }, transaction });
  for (const r of rows) { r.deleted_at = null; r.deleted_by = null; r.deleted_via_file_id = null; }
  const byMsg = new Map();
  for (const r of rows) { if (!byMsg.has(r.message_id)) byMsg.set(r.message_id, []); byMsg.get(r.message_id).push(r); }
  await refreshMessageFlags([...byMsg.keys()], transaction);
  afterCommit(transaction, () => emitRestored(byMsg));
  return rows.length;
}

/** 메시지별 «본문 없음 + 산 첨부 0 + 숨긴 첨부 ≥1» → meta.att_trashed='1', 아니면 지운다. */
async function refreshMessageFlags(messageIds, transaction) {
  if (!messageIds.length) return;
  const { sequelize } = require('../config/database');
  await sequelize.query(
    `UPDATE messages m SET m.meta = JSON_SET(COALESCE(m.meta, JSON_OBJECT()), '$.att_trashed', '1')
      WHERE m.id IN (:ids) AND (m.content IS NULL OR TRIM(m.content) = '')
        AND EXISTS (SELECT 1 FROM message_attachments a WHERE a.message_id = m.id AND a.deleted_at IS NOT NULL)
        AND NOT EXISTS (SELECT 1 FROM message_attachments a WHERE a.message_id = m.id AND a.deleted_at IS NULL)`,
    { replacements: { ids: messageIds }, transaction });
  await sequelize.query(
    `UPDATE messages m SET m.meta = JSON_REMOVE(m.meta, '$.att_trashed')
      WHERE m.id IN (:ids) AND JSON_EXTRACT(m.meta, '$.att_trashed') IS NOT NULL
        AND (TRIM(COALESCE(m.content, '')) <> ''
             OR EXISTS (SELECT 1 FROM message_attachments a WHERE a.message_id = m.id AND a.deleted_at IS NULL))`,
    { replacements: { ids: messageIds }, transaction });
}

/** 직원에게 줄 «삭제된 파일» 자리표시 개수 — { message_id: n }. 고객·게스트 응답에는 부르지 않는다. */
async function removedCounts(messageIds) {
  const out = {};
  if (!messageIds || !messageIds.length) return out;
  const { MessageAttachment } = require('../models');
  const { sequelize } = require('../config/database');
  const rows = await MessageAttachment.unscoped().findAll({
    attributes: ['message_id', [sequelize.fn('COUNT', sequelize.col('id')), 'n']],
    where: { message_id: { [Op.in]: messageIds }, deleted_at: { [Op.ne]: null } },
    group: ['message_id'], raw: true,
  });
  for (const r of rows) out[r.message_id] = Number(r.n) || 0;
  return out;
}

/** 메시지 배열에 removed_attachment_count 를 붙인다(0 이면 키 없음). 삭제된 메시지(is_deleted)는 건너뛴다 — 자리만 남긴다. */
async function attachRemovedCounts(messages) {
  if (!Array.isArray(messages) || !messages.length) return messages;
  const counts = await removedCounts(messages.filter((m) => m && !m.is_deleted).map((m) => m.id));
  for (const m of messages) if (m && counts[m.id]) m.removed_attachment_count = counts[m.id];
  return messages;
}

function groupByMessage(rows) {
  const m = new Map();
  for (const r of rows) { if (!m.has(r.message_id)) m.set(r.message_id, []); m.get(r.message_id).push(r.id); }
  return m;
}

function afterCommit(transaction, fn) {
  const run = () => { Promise.resolve().then(fn).catch((e) => console.warn('[chatAttachmentTrash] 신호 실패', e.message)); };
  if (transaction && typeof transaction.afterCommit === 'function') transaction.afterCommit(run);
  else run();
}

async function messageRooms(messageIds) {
  const { Message } = require('../models');
  const { isVisibleToClient } = require('../utils/messageVisibility');
  const msgs = await Message.findAll({
    where: { id: { [Op.in]: messageIds } },
    attributes: ['id', 'conversation_id', 'is_deleted', 'is_internal', 'is_ai', 'ai_mode_used', 'ai_draft_approved', 'kind', 'meta'],
  });
  return msgs.map((m) => {
    const j = m.toJSON();
    // 판정은 숨김 깃발을 뺀 원래 공개 여부로 — 고객이 보던 메시지면 고객 방에도 «빠졌다» 를 알린다
    const pre = { ...j, meta: j.meta && typeof j.meta === 'object' ? { ...j.meta, att_trashed: undefined } : j.meta };
    const flagged = !!(j.meta && j.meta.att_trashed);
    return { id: j.id, conversation_id: j.conversation_id, toClient: isVisibleToClient(pre), flagged };
  });
}

async function emitRemoved(byMsg) {
  const io = getIO();
  if (!io || !byMsg.size) return;
  for (const m of await messageRooms([...byMsg.keys()])) {
    const room = m.toClient ? `conv:${m.conversation_id}` : `conv:${m.conversation_id}:staff`;
    io.to(room).emit('message:attachment_removed', {
      conversation_id: m.conversation_id, message_id: m.id, attachment_ids: byMsg.get(m.id),
      hidden_for_client: m.flagged || undefined,
    });
  }
}

async function emitRestored(byMsg) {
  const io = getIO();
  if (!io || !byMsg.size) return;
  const { serializeMessageAttachment } = require('./filePreview');
  for (const m of await messageRooms([...byMsg.keys()])) {
    const room = m.toClient ? `conv:${m.conversation_id}` : `conv:${m.conversation_id}:staff`;
    for (const a of byMsg.get(m.id)) {
      io.to(room).emit('message:attachment_restored', {
        conversation_id: m.conversation_id, message_id: m.id, attachment: serializeMessageAttachment(a),
      });
    }
  }
}

/**
 * 채팅에서 첨부를 하나씩(또는 몇 개) 빼기 (2026-12-14, Irene «파일을 한번에 올려도 하나씩 삭제되어야 하고 한번에 삭제도 되어야»).
 *   같은 숨김 칸을 쓰되 deleted_via_file_id 는 비운다 — 원본 파일 복구(restoreForFile)가 사람이 뺀 첨부를 되살리지 않게.
 *   Q file 원본은 건드리지 않는다(메시지 삭제와 같은 선 — 채팅 자리에서만 빠진다).
 *   ids 중 이 메시지의 산 첨부만 뺀다. 뺀 id 배열을 돌려준다.
 */
async function removeFromMessage(messageId, attachmentIds, deletedBy) {
  const { MessageAttachment } = require('../models');
  const { sequelize } = require('../config/database');
  const want = [...new Set((attachmentIds || []).map(Number).filter(Boolean))];
  if (!messageId || !want.length) return [];
  return sequelize.transaction(async (t) => {
    const rows = await MessageAttachment.findAll({
      where: { message_id: messageId, id: { [Op.in]: want } }, attributes: ['id'], transaction: t,
    });
    const ids = rows.map((r) => r.id);
    if (!ids.length) return [];
    await MessageAttachment.unscoped().update(
      { deleted_at: new Date(), deleted_by: deletedBy ?? null, deleted_via_file_id: null },
      { where: { id: { [Op.in]: ids } }, transaction: t });
    await refreshMessageFlags([messageId], t);
    afterCommit(t, () => emitRemoved(new Map([[messageId, ids]])));
    return ids;
  });
}

module.exports = { hideForTrashedFile, restoreForFile, removedCounts, attachRemovedCounts, refreshMessageFlags, removeFromMessage };
