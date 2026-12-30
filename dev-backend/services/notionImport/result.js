// 이사 견적·맞춰 보기·고르기·팀에 열기 — 화면이 보는 숫자는 전부 여기서 센다 (docs/NOTION_IMPORT_DESIGN.md §5·§7)
//   ★ 맞춰 보기는 옮길 때의 계수기가 아니라 **지금 DB 에 살아 있는 것**을 다시 센다.
const { Op } = require('sequelize');
const { sequelize } = require('../../config/database');
const { ImportItem, ImportJob, Post, PostCategory, QRecord, File } = require('../../models');
const { syncChildren } = require('./scan');

const q = async (sql, replacements, transaction) => (await sequelize.query(sql, { replacements, transaction }))[0];
// 세는 대상 — 본문 없는 표 줄(hold 'row')은 표의 줄 수로만 센다
const COUNTED = "(hold IS NULL OR hold <> 'row')";
const GOOD = "state IN ('done','already')";

async function estimate(job) {
  const id = job.id;
  const kinds = await q(`SELECT kind, verdict, COUNT(*) n, SUM(selected) sel, SUM(COALESCE(row_count,0)) \`rows\`, SUM(COALESCE(size,0)) bytes, SUM(IF(selected=1,COALESCE(size,0),0)) sel_bytes
    FROM import_items WHERE job_id = ? AND ${COUNTED} GROUP BY kind, verdict`, [id]);
  const out = { page: 0, table: 0, file: 0, rows: 0, bytes: 0, as_is: 0, changed: 0, cannot: 0, selected: 0, selected_files: 0, selected_bytes: 0 };
  for (const k of kinds) {
    const n = Number(k.n); out[k.kind] += n; out[k.verdict] += n;
    out.rows += Number(k.rows); out.bytes += Number(k.bytes); out.selected_bytes += Number(k.sel_bytes);
    if (k.kind === 'file') out.selected_files += Number(k.sel); else out.selected += Number(k.sel);
  }
  const holds = {};
  for (const h of await q(`SELECT hold, COUNT(*) n, SUM(selected) sel FROM import_items WHERE job_id = ? AND hold IS NOT NULL AND hold <> 'row' GROUP BY hold`, [id])) holds[h.hold] = { n: Number(h.n), selected: Number(h.sel) };
  const reasons = { changed: {}, cannot: {} };
  for (const r of await q(`SELECT verdict, reasons FROM import_items WHERE job_id = ? AND reasons IS NOT NULL AND ${COUNTED}`, [id])) {
    const o = typeof r.reasons === 'string' ? JSON.parse(r.reasons) : r.reasons;
    const box = reasons[r.verdict]; if (!box) continue;
    for (const k of Object.keys(o || {})) box[k] = (box[k] || 0) + 1;
  }
  // 저장공간 — 옮기는 순서대로 담아 보아 몇 개가 안 들어가는지
  const planEngine = require('../plan');
  const [limit, usage] = [await planEngine.getLimit(job.business_id, 'storage_bytes'), await planEngine.getUsage(job.business_id)];
  const free = limit === Infinity ? null : Math.max(0, Number(limit) - Number(usage.storage_bytes || 0));
  let over = 0; let overBytes = 0;
  if (free !== null && out.selected_bytes > free) {
    let left = free;
    for (const f of await q("SELECT size FROM import_items WHERE job_id = ? AND kind = 'file' AND selected = 1 ORDER BY id", [id])) {
      const s = Number(f.size || 0);
      if (s > left) { over += 1; overBytes += s; } else left -= s;
    }
  }
  return { ...out, holds, reasons, storage: { free, need: out.selected_bytes, over_files: over, over_bytes: overBytes } };
}

async function progress(job) {
  if (job.status === 'scanning' || (job.status === 'failed' && job.phase === 'scan')) {
    const [r] = await q("SELECT COUNT(*) n, SUM(scanned) done, SUM(kind='page' AND in_table=0) pages, SUM(kind='table') tables, SUM(kind='file') files FROM import_items WHERE job_id = ?", [job.id]);
    return { found: Number(r.n), read: Number(r.done || 0), pages: Number(r.pages || 0), tables: Number(r.tables || 0), files: Number(r.files || 0) };
  }
  const states = job.phase === 'undo' ? "state IN ('undone','kept')" : "state <> 'pending'";
  const base = job.phase === 'undo' ? "target_id IS NOT NULL AND state IN ('done','undone','kept')" : `selected = 1 AND verdict <> 'cannot' AND kind <> 'file'`;
  const [r] = await q(`SELECT COUNT(*) n, SUM(${states}) done FROM import_items WHERE job_id = ? AND ${base}`, [job.id]);
  return { total: Number(r.n), done: Number(r.done || 0) };
}

// 살아 있는 대상만 — 휴지통에 간 것은 «있음» 이 아니다
const LIVE = `LEFT JOIN posts p ON i.target_type = 'post' AND p.id = i.target_id AND p.business_id = i.business_id AND p.deleted_at IS NULL
  LEFT JOIN files f ON i.target_type = 'file' AND f.id = i.target_id AND f.business_id = i.business_id AND f.deleted_at IS NULL`;
const PICKED = "i.job_id = ? AND i.selected = 1 AND i.verdict <> 'cannot'";

async function reconcile(job) {
  const rows = await q(`SELECT i.kind, COUNT(*) picked, SUM(${GOOD.replace('state', 'i.state')} AND (p.id IS NOT NULL OR f.id IS NOT NULL)) moved, SUM(i.state = 'already') already,
      SUM(IF(i.kind = 'table' AND i.state = 'done', COALESCE(i.row_count,0), 0)) rows_picked
    FROM import_items i ${LIVE} WHERE ${PICKED} GROUP BY i.kind`, [job.id]);
  const out = {}; for (const k of ['page', 'table', 'file']) out[k] = { picked: 0, moved: 0, already: 0 };
  let rowsPicked = 0;
  for (const r of rows) { out[r.kind] = { picked: Number(r.picked), moved: Number(r.moved || 0), already: Number(r.already || 0) }; rowsPicked += Number(r.rows_picked || 0); }
  const [rr] = await q(`SELECT COUNT(rr.id) n FROM import_items i JOIN posts p ON p.id = i.target_id AND p.deleted_at IS NULL JOIN q_record_rows rr ON rr.q_record_id = p.q_record_id
    WHERE i.job_id = ? AND i.kind = 'table' AND i.state = 'done'`, [job.id]);
  out.rows = { picked: rowsPicked, moved: Number(rr.n) };
  const total = ['page', 'table', 'file'].reduce((a, k) => ({ picked: a.picked + out[k].picked, moved: a.moved + out[k].moved }), { picked: 0, moved: 0 });
  const missing = {};
  for (const m of await q(`SELECT COALESCE(i.error_code, IF(i.target_id IS NULL, 'not_moved', 'removed')) code, COUNT(*) n FROM import_items i ${LIVE}
      WHERE ${PICKED} AND NOT (${GOOD.replace('state', 'i.state')} AND (p.id IS NOT NULL OR f.id IS NOT NULL)) GROUP BY code`, [job.id])) missing[m.code] = Number(m.n);
  const [x] = await q("SELECT SUM(links_state = 'kept') links_kept, SUM(state = 'kept') kept, SUM(state = 'undone') undone, SUM(state = 'failed') failed FROM import_items WHERE job_id = ?", [job.id]);
  const [priv] = await q(`SELECT COUNT(*) n, SUM(i.hold <=> 'secret') secret FROM import_items i JOIN posts p ON p.id = i.target_id AND p.deleted_at IS NULL WHERE i.job_id = ? AND i.state = 'done' AND i.target_type = 'post' AND p.vlevel = 'L1'`, [job.id]);
  return { ...out, total, missing, links_kept: Number(x.links_kept || 0), kept: Number(x.kept || 0), undone: Number(x.undone || 0), failed: Number(x.failed || 0), private_docs: Number(priv.n) - Number(priv.secret || 0), private_secret: Number(priv.secret || 0) };
}

const FILTERS = {
  as_is: "i.verdict = 'as_is' AND i.hold IS NULL", changed: "i.verdict = 'changed'", cannot: "i.verdict = 'cannot'",
  old: "i.hold = 'old'", empty: "i.hold = 'empty'", secret: "i.hold = 'secret'",
  missing: `${PICKED.replace('i.job_id = ? AND ', '')} AND NOT (i.state IN ('done','already') AND (p.id IS NOT NULL OR f.id IS NOT NULL))`,
  moved: "i.state IN ('done','already') AND i.target_type = 'post' AND p.id IS NOT NULL",
  kept: "i.state = 'kept'",
};
async function list(job, filter, offset = 0, limit = 50) {
  const where = FILTERS[filter];
  if (!where) return null;
  const [{ n }] = await q(`SELECT COUNT(*) n FROM import_items i ${LIVE} WHERE i.job_id = ? AND (i.hold IS NULL OR i.hold <> 'row') AND ${where}`, [job.id]);
  const rows = await q(`SELECT i.id, i.kind, i.title, i.root_title, i.depth, i.in_table, i.row_count, i.size, i.verdict, i.reasons, i.hold, i.selected, i.state, i.error_code, i.target_type,
      IF(p.id IS NULL AND f.id IS NULL, NULL, i.target_id) target_id, p.title post_title
    FROM import_items i ${LIVE} WHERE i.job_id = ? AND (i.hold IS NULL OR i.hold <> 'row') AND ${where} ORDER BY i.kind = 'file', i.id LIMIT ? OFFSET ?`, [job.id, limit, offset]);
  return {
    total: Number(n),
    rows: rows.map((r) => ({ ...r, id: Number(r.id), title: r.title || r.post_title || '', post_title: undefined, in_table: !!r.in_table, selected: !!r.selected, size: r.size == null ? null : Number(r.size), reasons: typeof r.reasons === 'string' ? JSON.parse(r.reasons) : r.reasons })),
  };
}

/** 고르기 — 묶음(hold) 또는 하나씩. 파일과 표 줄 글은 부모를 따라간다. */
async function select(job, { ids, hold, selected }) {
  const where = { job_id: job.id, kind: { [Op.ne]: 'file' }, verdict: { [Op.ne]: 'cannot' } };
  if (hold) where.hold = hold; else where.id = ids;
  await sequelize.transaction(async (t) => {
    await ImportItem.update({ selected: !!selected }, { where, transaction: t });
    await syncChildren(job.id, t);
  });
}

/** 팀 모두 보기로 — 문서·표·파일·그림을 **한 거래**로. 문서만 넓히면 팀원에게 그림이 깨진다. 비밀번호 글은 그대로 둔다. */
async function widen(job) {
  const moved = await sequelize.transaction(async (t) => {
    const posts = await q(`SELECT p.id, p.q_record_id, p.category, p.content_json, i.source_id FROM import_items i JOIN posts p ON p.id = i.target_id AND p.deleted_at IS NULL AND p.business_id = i.business_id
      WHERE i.job_id = ? AND i.state = 'done' AND i.target_type = 'post' AND p.vlevel = 'L1' AND p.author_id = ? AND NOT (i.hold <=> 'secret') FOR UPDATE`, [job.id, job.user_id], t);
    if (!posts.length) return { posts: [], files: [] };
    const ids = posts.map((p) => p.id); const recs = posts.map((p) => p.q_record_id).filter(Boolean);
    await Post.update({ vlevel: 'L3', visibility: 'internal' }, { where: { id: ids }, transaction: t });
    if (recs.length) await QRecord.update({ vlevel: 'L3', read_policy: 'all' }, { where: { id: recs, business_id: job.business_id }, transaction: t });
    // 연 글에 딸린 파일 + 연 글의 본문이 쓰는 파일(동기화된 블록은 다른 글에 딸린 파일을 같이 쓴다)
    const parents = new Set(posts.map((p) => p.source_id)); const body = posts.map((p) => p.content_json || '').join('\n');
    const files = (await q(`SELECT f.id, f.file_path, i.parent_source_id FROM import_items i JOIN files f ON f.id = i.target_id AND f.deleted_at IS NULL AND f.business_id = i.business_id
      WHERE i.job_id = ? AND i.kind = 'file' AND i.state = 'done' AND f.vlevel = 'L1'`, [job.id], t))
      .filter((f) => parents.has(f.parent_source_id) || body.includes(`/files?file=${f.id}"`) || body.includes(`editor-image/${require('path').basename(f.file_path || '-')}`));
    if (files.length) await File.update({ vlevel: 'L3', visibility: 'L3' }, { where: { id: files.map((f) => f.id) }, transaction: t });
    for (const name of new Set(posts.map((p) => p.category).filter(Boolean))) {
      const where = { business_id: job.business_id, project_id: null, name };
      if (!(await PostCategory.findOne({ where, transaction: t }))) await PostCategory.create({ ...where, sort_order: 0 }, { transaction: t });
    }
    return { posts: ids, files: files.map((f) => f.id) };
  });
  for (const id of moved.files) setImmediate(() => { require('../gdriveMirror').mirrorOnUpload(id, job.business_id); require('../fileIndex').indexOnUpload(id); });
  return moved;
}

/** 빠진 것 다시 — 못 옮긴 글·표, 그리고 파일이 빠진 채 옮겨진 글·표(같은 문서를 그 자리에서 다시 채운다 — 주소가 안 바뀐다) */
async function requeue(job) {
  await sequelize.transaction(async (t) => {
    await sequelize.query(`UPDATE import_items p JOIN import_items c ON c.job_id = p.job_id AND c.parent_source_id = p.source_id AND c.kind = 'file' AND c.state = 'failed' AND c.selected = 1 AND c.verdict <> 'cannot'
        SET p.state = 'pending', p.links_state = NULL WHERE p.job_id = ? AND p.kind <> 'file' AND p.state = 'done'`, { replacements: [job.id], transaction: t });
    await ImportItem.update({ state: 'pending', error_code: null }, { where: { job_id: job.id, selected: true, state: 'failed' }, transaction: t });
  });
}
/** 옮기다 멈춤 — 다시 채우던 중인 글은 이미 있는 문서다 */
const settle = (job) => ImportItem.update({ state: 'done', links_state: 'pending' }, { where: { job_id: job.id, state: 'pending', kind: { [Op.ne]: 'file' }, target_id: { [Op.ne]: null } } });

/** 이사를 닫는다 — 이미 옮긴 것이 있으면 «끝남» 으로 남겨 되돌릴 수 있게, 없으면 목록까지 지운다. 상태가 그 사이 바뀌었으면 null */
async function retire(job) {
  const moved = await ImportItem.count({ where: { job_id: job.id, target_id: { [Op.ne]: null }, state: { [Op.in]: ['done', 'pending'] } } });
  const free = { lease_key: null, lease_until: null, revoke_at: null };
  const [n] = await ImportJob.update(moved ? { ...free, status: 'done', finished_at: new Date() } : { ...free, status: 'closed' }, { where: { id: job.id, status: job.status } });
  if (!n) return null;
  await require('./auth').disconnect(job);
  if (moved) await settle(job); else await ImportItem.destroy({ where: { job_id: job.id, target_id: null } });
  return { moved };
}
/** 지금 이사보다 앞서 끝난 이사 — 30일 안에는 여기서도 되돌릴 수 있어야 한다 */
async function past(job, days) {
  const rows = await q(`SELECT j.id, j.source_workspace_name name, j.finished_at, COUNT(i.id) n FROM import_jobs j JOIN import_items i ON i.job_id = j.id AND i.state = 'done' AND i.target_id IS NOT NULL
    WHERE j.business_id = ? AND j.user_id = ? AND j.source = ? AND j.status = 'done' AND j.id <> ? AND j.finished_at > ? GROUP BY j.id ORDER BY j.id DESC LIMIT 5`, [job.business_id, job.user_id, job.source, job.id, new Date(Date.now() - days * 86400000)]);
  return rows.map((r) => ({ id: Number(r.id), workspace_name: r.name || '', finished_at: r.finished_at, moved: Number(r.n) }));
}

module.exports = { retire, past, requeue, settle, estimate, progress, reconcile, list, select, widen };
