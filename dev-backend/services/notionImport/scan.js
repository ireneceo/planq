// 찾기 — 노션에 무엇이 있는지 세고 «옮겨짐/모양 바뀜/못 옮김» 을 정한다 (docs/NOTION_IMPORT_DESIGN.md §5)
//   검색은 전체 목록을 보장하지 않는다(노션 문서) → 검색으로 시작하고 **안에서 아래로 따라 내려가** 빠진 것을 채운다.
//   한 걸음 = 항목 하나. 상태가 전부 원장에 있어 어디서 끊겨도 그 다음 항목부터 이어진다.
const { Op } = require('sequelize');
const { sequelize } = require('../../config/database');
const { ImportItem } = require('../../models');
const { looksSecret } = require('../../utils/secretPatterns');
const { NotionError } = require('./client');
const { convertPage, isEmptyDoc, fileRefOf, plain, FILE_TYPES } = require('./blocks');
const table = require('./table');
const files = require('./files');

const OLD_MS = 365 * 86400000;
const MAX_DEPTH = 12;
const GONE = new Set(['object_not_found', 'restricted_resource', 'validation_error', 'invalid_request_url']);
const isGone = (e) => e instanceof NotionError && GONE.has(e.code);
const cut = (s, n) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);
const parentIdOf = (p) => (p ? p[p.type] : null);
const isId = (v) => typeof v === 'string';

/** 한 페이지의 블록을 끝까지(접힌 것·단·동기 블록 안까지). 하위 페이지·표는 여기서 내려가지 않는다. */
async function loadBlocks(client, id, depth = 0) {
  const out = [];
  for await (const b of client.children(id)) {
    if (b.has_children && b.type !== 'child_page' && b.type !== 'child_database' && depth < MAX_DEPTH) {
      try { b.children = await loadBlocks(client, b.id, depth + 1); } catch (e) { if (!isGone(e)) throw e; }
    }
    out.push(b);
  }
  return out;
}
function* walk(blocks) { for (const b of blocks || []) { yield b; yield* walk(b.children); } }
const textOf = (doc) => { const o = []; const w = (n) => { if (n.type === 'text') o.push(n.text); (n.content || []).forEach(w); if (n.type === 'paragraph' || n.type === 'heading') o.push('\n'); }; w(doc); return o.join(''); };

async function put(job, row) {
  const [it, created] = await ImportItem.findOrCreate({
    where: { job_id: job.id, kind: row.kind, source_id: row.source_id },
    defaults: { business_id: job.business_id, ...row, title: cut(row.title, 300) },
  });
  if (!created) {
    const patch = {};
    for (const k of ['parent_source_id', 'alt_id', 'last_edited_at', 'title']) if (!it[k] && row[k]) patch[k] = k === 'title' ? cut(row[k], 300) : row[k];
    if (row.in_table && !it.in_table) patch.in_table = true;
    if (Object.keys(patch).length) await it.update(patch);
  }
  return it;
}

async function seed(job, client) {
  for await (const p of client.search('page')) {
    if (p.in_trash || p.archived) continue;
    const pt = p.parent?.type;
    const inTable = pt === 'data_source_id' || pt === 'database_id';
    await put(job, { kind: 'page', source_id: p.id, title: table.titleOfRow(p), last_edited_at: p.last_edited_time, in_table: inTable, parent_source_id: inTable || pt === 'page_id' ? parentIdOf(p.parent) : null });
  }
  for await (const d of client.search('data_source')) {
    if (d.in_trash || d.archived) continue;
    const dp = d.database_parent;
    await put(job, { kind: 'table', source_id: d.id, title: plain(d.title), last_edited_at: d.last_edited_time, alt_id: d.parent?.database_id || null, parent_source_id: dp?.type === 'page_id' ? dp.page_id : null });
  }
}

/** 파일 하나를 원장에 — 크기를 재고, 받을 수 없는 까닭을 미리 정한다 */
async function putFile(job, limits, parentId, sourceId, ref, blockType) {
  const kind = files.kindOf(ref.name, blockType);
  const size = kind ? await files.probeSize(ref.url) : null;
  const why = !kind ? 'file_type' : (size && limits.file_size_max_bytes !== Infinity && size > limits.file_size_max_bytes) ? 'file_too_large' : null;
  await put(job, { kind: 'file', source_id: sourceId, parent_source_id: parentId, title: ref.name, size, scanned: true, verdict: why ? 'cannot' : 'as_is', reasons: why ? { [why]: 1 } : null });
}

async function scanPage(job, client, item, limits) {
  let blocks;
  try { blocks = await loadBlocks(client, item.source_id); } catch (e) {
    if (!isGone(e)) throw e;
    return item.update({ scanned: true, verdict: 'cannot', reasons: { no_access: 1 } });
  }
  const { doc, reasons } = convertPage(blocks);
  // 표의 줄은 표가 옮긴다 — 본문이 있는 줄만 문서가 된다. 줄 제목은 다른 표의 «관계» 칸이 이름을 찾는 데 써서 남겨 둔다(hold 'row' = 세지 않음)
  if (item.in_table && isEmptyDoc(doc)) return item.update({ scanned: true, hold: 'row', selected: false });
  for (const b of walk(blocks)) {
    if (b.type === 'child_page') await put(job, { kind: 'page', source_id: b.id, title: b.child_page?.title, parent_source_id: item.source_id });
    else if (b.type === 'child_database') await scanChildDatabase(job, client, item, b);
    else if (FILE_TYPES.has(b.type)) {
      const ref = fileRefOf(b[b.type]);
      if (ref && !ref.external) await putFile(job, limits, item.source_id, b.id, ref, b.type);
    }
  }
  const secret = looksSecret(textOf(doc)) || looksSecret(item.title);
  const old = item.last_edited_at && Date.now() - new Date(item.last_edited_at).getTime() > OLD_MS;
  const hold = secret ? 'secret' : isEmptyDoc(doc) ? 'empty' : old && !item.in_table ? 'old' : null;
  return item.update({ scanned: true, hold, selected: !hold, reasons: Object.keys(reasons).length ? reasons : null, verdict: Object.keys(reasons).length ? 'changed' : 'as_is' });
}

async function scanChildDatabase(job, client, item, b) {
  let sources = [];
  try { sources = (await client.database(b.id)).data_sources || []; } catch (e) { if (!isGone(e)) throw e; }
  // 다른 곳 표를 보여 주기만 하는 «연결된 보기» 는 노션이 내주지 않는다
  if (!sources.length) { await put(job, { kind: 'table', source_id: b.id, title: b.child_database?.title, parent_source_id: item.source_id, scanned: true, verdict: 'cannot', reasons: { no_access: 1 }, selected: false }); return; }
  for (const s of sources) {
    const base = b.child_database?.title || s.name;
    await put(job, { kind: 'table', source_id: s.id, alt_id: b.id, title: sources.length > 1 && s.name && s.name !== base ? `${base} / ${s.name}` : base, parent_source_id: item.source_id });
  }
}

async function scanTable(job, client, item, limits) {
  let ds;
  try { ds = await client.dataSource(item.source_id); } catch (e) {
    if (!isGone(e)) throw e;
    return item.update({ scanned: true, verdict: 'cannot', reasons: { no_access: 1 }, selected: false });
  }
  const { props, reasons } = table.columnsOf(ds.properties, () => 'x');
  const dateProps = props.filter((p) => p.type === 'date');
  let n = 0; let secret = false; const wide = new Set();
  for await (const r of client.rows(item.source_id, table.MAX_ROWS + 1)) {
    if (n >= table.MAX_ROWS) { reasons.rows_capped = 1; break; }
    n += 1;
    await put(job, { kind: 'page', source_id: r.id, title: table.titleOfRow(r), last_edited_at: r.last_edited_time, in_table: true, parent_source_id: item.source_id });
    for (const p of dateProps) if (table.isWideDate(r.properties?.[p.name]?.date)) wide.add(p.id);
    for (const p of props) {
      const v = r.properties?.[p.name];
      if (p.type === 'files') {
        let i = 0;
        for (const ref of table.filesOf(v)) { i += 1; if (!ref.external) await putFile(job, limits, item.source_id, `${r.id}:${p.id}:${i}`.slice(0, 120), ref, 'file'); }
      } else if (!secret && (looksSecret(table.asText(v, () => '')) || looksSecret(`${p.name}: ${table.asText(v, () => '')}`))) secret = true;
    }
  }
  if (wide.size) reasons.date_text = wide.size;
  const old = item.last_edited_at && Date.now() - new Date(item.last_edited_at).getTime() > OLD_MS;
  const hold = secret ? 'secret' : n === 0 ? 'empty' : old ? 'old' : null;
  const patch = { scanned: true, row_count: n, hold, selected: !hold, reasons: Object.keys(reasons).length ? reasons : null, verdict: Object.keys(reasons).length ? 'changed' : 'as_is' };
  if (!item.title) patch.title = cut(plain(ds.title), 300);
  return item.update(patch);
}

/** 다 읽은 뒤 — 맨 위 페이지 이름·깊이, 표에 딸린 것의 고르기를 맞춘다 */
async function finalize(job) {
  const rows = await ImportItem.findAll({ where: { job_id: job.id }, attributes: ['id', 'kind', 'source_id', 'parent_source_id', 'alt_id', 'title', 'in_table'], raw: true });
  const by = new Map();
  for (const r of rows) if (r.kind !== 'file') { by.set(r.source_id, r); if (r.alt_id) by.set(r.alt_id, r); }
  for (const r of rows) {
    const parent = by.get(r.parent_source_id);
    const inTable = !!r.in_table && parent?.kind === 'table';   // 표를 못 찾은 줄은 혼자 선 문서다
    let top = r; let depth = 0; const seen = new Set([r.source_id]);
    for (let p = parent; p && !seen.has(p.source_id); p = by.get(p.parent_source_id)) { seen.add(p.source_id); top = p; depth += 1; }
    await ImportItem.update({ root_title: cut(top.title, 200) || null, depth, in_table: inTable }, { where: { id: r.id }, silent: true });
  }
  await syncChildren(job.id);
}

/** 표에 딸린 문서·문서에 딸린 파일은 부모를 따라간다 — 사람은 문서와 표만 고른다. 비밀번호 글이 있는 줄 문서는 표만 넣어도 빠진 채다. */
async function syncChildren(jobId, transaction) {
  await sequelize.query(
    `UPDATE import_items c JOIN import_items p ON p.job_id = c.job_id AND p.source_id = c.parent_source_id AND p.kind = 'table'
        SET c.selected = IF(p.selected = 1 AND c.verdict <> 'cannot' AND (c.hold IS NULL OR c.selected = 1), 1, 0)
      WHERE c.job_id = ? AND c.kind = 'page' AND c.in_table = 1`, { replacements: [jobId], transaction });
  await sequelize.query(
    `UPDATE import_items c JOIN import_items p ON p.job_id = c.job_id AND p.source_id = c.parent_source_id AND p.kind <> 'file'
        SET c.selected = IF(p.selected = 1 AND c.verdict <> 'cannot', 1, 0) WHERE c.job_id = ? AND c.kind = 'file'`, { replacements: [jobId], transaction });
}

/** 한 걸음. @returns 'more' | 'done' */
async function step(job, client, limits) {
  if (!job.options?.seeded) {
    await seed(job, client);
    await job.update({ options: { ...(job.options || {}), seeded: true } });
    return 'more';
  }
  const item = await ImportItem.findOne({ where: { job_id: job.id, scanned: false, kind: { [Op.ne]: 'file' } }, order: [[sequelize.literal("kind = 'table'"), 'DESC'], ['id', 'ASC']] });
  if (!item) { await finalize(job); return 'done'; }
  if (item.kind === 'table') await scanTable(job, client, item, limits); else await scanPage(job, client, item, limits);
  return 'more';
}

module.exports = { step, loadBlocks, walk, textOf, syncChildren, isGone };
