// 되돌리기 — 이 이사가 만든 것만 휴지통으로 (docs/NOTION_IMPORT_DESIGN.md §6)
//   남기는 것: 옮긴 뒤 **사람이 고친** 문서·표(지문이 다르다) · 서명이 걸린 문서 · 다른 곳에서 쓰고 있는 파일.
const { Op } = require('sequelize');
const { sequelize } = require('../../config/database');
const { ImportItem, Post, File } = require('../../models');
const { hashOf } = require('./move');

const FILE_USERS = ['post_attachments', 'message_attachments', 'calendar_event_attachments', 'invoice_attachments', 'email_attachments'];

async function undoPost(job, item) {
  const { isPostSignatureLocked } = require('../signatureCore');
  const { stampFor } = require('../retentionPolicy');
  const purge = await stampFor(job.business_id, 'trash').catch(() => null);
  return sequelize.transaction(async (t) => {
    const post = await Post.findOne({ where: { id: item.target_id, business_id: job.business_id }, transaction: t, lock: t.LOCK.UPDATE });
    if (!post) return item.update({ state: 'undone' }, { transaction: t });   // 사람이 이미 지웠다
    if (await hashOf(post, t) !== item.target_hash || await isPostSignatureLocked(post.id)) return item.update({ state: 'kept' }, { transaction: t });
    if (purge) await post.update({ purge_after: purge }, { transaction: t });
    await post.destroy({ transaction: t });
    return item.update({ state: 'undone' }, { transaction: t });
  });
}

async function inUse(job, file) {
  for (const tbl of FILE_USERS) {
    const [r] = await sequelize.query(tbl === 'post_attachments'
      ? 'SELECT 1 FROM post_attachments a JOIN posts p ON p.id = a.post_id AND p.deleted_at IS NULL WHERE a.file_id = ? LIMIT 1'
      : `SELECT 1 FROM ${tbl} WHERE file_id = ? LIMIT 1`, { replacements: [file.id] });
    if (r.length) return true;
  }
  const name = require('path').basename(file.file_path || '');
  const [p] = await sequelize.query('SELECT 1 FROM posts WHERE business_id = ? AND deleted_at IS NULL AND (content_json LIKE ? OR content_json LIKE ?) LIMIT 1',
    { replacements: [job.business_id, `%/files?file=${file.id}"%`, `%editor-image/${name}%`] });
  if (p.length) return true;
  // 표의 첨부 칸 — 남긴 표가 쓰는 파일
  const [c] = await sequelize.query(`SELECT 1 FROM import_items i JOIN posts p ON p.id = i.target_id AND p.deleted_at IS NULL JOIN q_record_rows r ON r.q_record_id = p.q_record_id
    WHERE i.job_id = ? AND i.kind = 'table' AND CAST(r.\`values\` AS CHAR) LIKE ? LIMIT 1`, { replacements: [job.id, `%"id": ${file.id},%`] });
  return c.length > 0;
}

async function undoFile(job, item) {
  const file = await File.findOne({ where: { id: item.target_id, business_id: job.business_id, deleted_at: null } });
  if (!file) return item.update({ state: 'undone' });
  if (await inUse(job, file)) return item.update({ state: 'kept' });
  const { trashFile, flushMirrorRecalls } = require('../../routes/files');
  const queue = [];
  await sequelize.transaction(async (t) => {
    await trashFile(file, { user: { id: job.user_id } }, t, queue);
    await item.update({ state: 'undone' }, { transaction: t });
  });
  await flushMirrorRecalls(queue);
  return null;
}

/** 한 걸음 — 문서·표 먼저, 그다음 파일(남긴 문서가 쓰는지 봐야 한다). @returns 'more' | 'done' */
async function step(job) {
  const base = { job_id: job.id, state: 'done', target_id: { [Op.ne]: null } };
  const item = await ImportItem.findOne({ where: { ...base, target_type: 'post' }, order: [['id', 'ASC']] })
    || await ImportItem.findOne({ where: { ...base, target_type: 'file' }, order: [['id', 'ASC']] });
  if (!item) return 'done';
  await (item.target_type === 'post' ? undoPost(job, item) : undoFile(job, item));
  return 'more';
}

module.exports = { step };
