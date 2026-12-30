// 옮기기 — 글은 Q docs 문서, 노션 표는 Q docs 표, 파일은 파일함 (docs/NOTION_IMPORT_DESIGN.md §6)
//   ★ 두 벌 방지: 파일은 files.source_key(노션 워크스페이스:블록)로 먼저 찾고, 문서·표는 **만들기와 원장 «끝남» 이 한 거래**다.
//   ★ 순서: 글(그 글의 파일 포함) → 표(줄 본문 글이 먼저 있어야 칸에 걸 수 있다) → 문서 안 링크 바꾸기.
const crypto = require('crypto');
const { Op } = require('sequelize');
const { sequelize } = require('../../config/database');
const { ImportItem, ImportJob, Post, PostAttachment, QRecord, QRecordRow, File, FileFolder } = require('../../models');
const { createPost } = require('../actions/post_actions');
const { ingestDownloadedFile, uploadPathFor } = require('../driveImport');
const { storeEditorImage } = require('../editorImage');
const { assertMemberOrAbove } = require('../../middleware/access_scope');
const { looksSecret } = require('../../utils/secretPatterns');
const { convertPage, relink, compactId, notionUrl } = require('./blocks');
const table = require('./table');
const files = require('./files');
const { loadBlocks, isGone, textOf } = require('./scan');

const FOLDER = { ko: '노션에서 옮긴 파일', en: 'Moved from Notion' };
const PLACE = { ko: '원래 자리', en: 'Original location' };
const MISSING = { ko: '옮기지 못한 파일', en: 'file not moved' };
const BODY_COL = { ko: '본문', en: 'Page' };
const UNTITLED = { ko: '제목 없음', en: 'Untitled' };
const MAX_FILE = 5 * 1024 * 1024 * 1024;

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
/** 문서 지문 — DB 에 든 글자 그대로(제목 포함) */
const postHash = (post) => sha(`${post.title}\n${post.content_json || ''}`);
/** 표 지문 — 제목 · 칸 · 줄 전체를 DB 에서 읽어 잰다 */
async function recordHash(post, transaction) {
  const [[r]] = await sequelize.query('SELECT CAST(`columns` AS CHAR) c FROM q_records WHERE id = ?', { replacements: [post.q_record_id], transaction });
  const [rows] = await sequelize.query('SELECT CAST(`values` AS CHAR) v FROM q_record_rows WHERE q_record_id = ? ORDER BY position, id', { replacements: [post.q_record_id], transaction });
  const h = crypto.createHash('sha256').update(`${post.title}\n${r?.c || ''}`);
  for (const x of rows) h.update(`\n${x.v}`);
  return h.digest('hex');
}
const hashOf = (post, transaction) => (post.kind === 'table' && post.q_record_id ? recordHash(post, transaction) : postHash(post));

/** 전에 옮긴 것이 살아 있고 이 사람이 읽을 수 있으면 그 문서 */
async function alreadyMoved(job, item, transaction) {
  const rows = await ImportItem.findAll({
    where: { business_id: job.business_id, source_id: item.source_id, kind: item.kind, target_type: 'post', state: { [Op.in]: ['done', 'kept'] }, job_id: { [Op.ne]: job.id } },
    order: [['id', 'DESC']], limit: 5, transaction,
  });
  for (const r of rows) {
    const from = await ImportJob.findOne({ where: { id: r.job_id, source: job.source, source_workspace_id: job.source_workspace_id }, attributes: ['id'], transaction });
    if (!from) continue;
    const post = await Post.findOne({ where: { id: r.target_id, business_id: job.business_id }, transaction });
    if (post && await require('../postAccess').canReadPost({ id: job.user_id, platform_role: null }, post)) return post;
  }
  return null;
}

/** 그 이사 전체가 쓰는 것 — 사람 언어·폴더·관계 이름. 한 번 도는 동안만 산다. */
async function context(job, client) {
  const { User, Business } = require('../../models');
  const [u, b] = await Promise.all([User.findByPk(job.user_id, { attributes: ['language'] }), Business.findByPk(job.business_id, { attributes: ['timezone'] })]);
  const lang = String(u?.language || '').startsWith('en') ? 'en' : 'ko';
  const titles = new Map();
  let folderId;
  return {
    job, client, lang, tz: b?.timezone || 'Asia/Seoul', vlevel: 'L1',   // 항목마다 정한다(levelOf)
    async folder() {
      if (folderId === undefined) {
        const where = { business_id: job.business_id, project_id: null, parent_id: null, name: FOLDER[lang] };
        const f = await FileFolder.findOne({ where }) || await FileFolder.create({ ...where, created_by: job.user_id });
        folderId = f.id;
      }
      return folderId;
    },
    async titleOf(id) {
      if (titles.has(id)) return titles.get(id);
      const it = await ImportItem.findOne({ where: { job_id: job.id, source_id: id }, attributes: ['title'] });
      let t = it?.title || '';
      if (!t) { try { t = table.titleOfRow(await client.page(id)); } catch (e) { if (!isGone(e)) throw e; } }
      titles.set(id, t || notionUrl(id));   // 이름을 못 찾으면 주소라도 남긴다 — 조용히 비우지 않는다
      return titles.get(id);
    },
  };
}

/** 비밀번호처럼 보이는 글이 있으면 무엇을 골랐든 «나만 보기» 로만 옮긴다 */
async function levelOf(job, item) {
  if (item.hold === 'secret') return 'L1';
  // 이미 있는 문서를 다시 채울 때는 **지금 그 문서의** 범위 — 끝난 뒤 «팀 모두 보기로» 를 눌렀으면 처음 고른 값과 다르다
  if (item.target_id) { const p = await Post.findOne({ where: { id: item.target_id, business_id: job.business_id }, attributes: ['vlevel'] }); if (p) return p.vlevel === 'L3' ? 'L3' : 'L1'; }
  return job.options?.vlevel === 'L3' ? 'L3' : 'L1';
}

/** 파일 하나 들이기 — 이미 들였으면 그것. @returns { file, url? } | null */
async function bringFile(ctx, sourceId, ref, blockType) {
  const { job } = ctx;
  const item = await ImportItem.findOne({ where: { job_id: job.id, kind: 'file', source_id: sourceId } })
    || await ImportItem.create({ job_id: job.id, business_id: job.business_id, kind: 'file', source_id: sourceId, parent_source_id: ctx.item.source_id, title: ref.name, scanned: true, selected: true });
  if (item.verdict === 'cannot') return null;   // 견적에서 못 옮긴다고 알린 것 — 다시 받아 보지 않는다
  const fail = async (code) => { await item.update({ state: 'failed', error_code: code, selected: true }); return null; };
  const kind = files.kindOf(ref.name, blockType);
  if (!kind) { await item.update({ verdict: 'cannot', reasons: { file_type: 1 }, selected: false }); return null; }
  const key = `notion:${compactId(job.source_workspace_id).slice(0, 32)}:${sha(sourceId).slice(0, 40)}`;
  const shape = (file) => ({ file, url: kind === 'image' ? `/api/posts/editor-image/${require('path').basename(file.file_path)}?w=1600` : null });
  // 이 이사가 이미 들인 파일이면 그것을 쓴다. 문서가 그 사이 팀에 열렸으면 파일도 같이 연다(새로 받으면 두 벌 + 옛것이 원장에서 빠진다).
  const own = item.target_id && await File.findOne({ where: { id: item.target_id, business_id: job.business_id, uploader_id: job.user_id, deleted_at: null } });
  if (own) {
    if (ctx.vlevel === 'L3' && own.vlevel === 'L1') await own.update({ vlevel: 'L3', visibility: 'L3' });
    if (item.state !== 'done') await item.update({ state: 'done', error_code: null });
    return shape(own);
  }
  const have = await File.findOne({ where: { business_id: job.business_id, source_key: key, uploader_id: job.user_id, vlevel: ctx.vlevel, deleted_at: null } });
  if (have) {
    if (item.state === 'pending' || item.state === 'failed') await item.update({ state: 'done', target_type: 'file', target_id: have.id, error_code: null });
    return shape(have);
  }
  const planEngine = require('../plan');
  const perFile = await planEngine.getLimit(job.business_id, 'file_size_max_bytes');
  if (item.size) {
    const q = await planEngine.can(job.business_id, 'upload_file', { size: Number(item.size) });
    if (q && q.ok === false) return fail(q.reason === 'file_size_exceeded' ? 'file_too_large' : 'storage_full');
  }
  const temp = uploadPathFor(job.business_id);
  const got = await files.download(ref.url, temp, Math.min(MAX_FILE, perFile || MAX_FILE));
  if (!got.ok) return fail(got.reason);
  const base = { fileName: ref.name, mimeType: files.mimeOf(ref.name), sourceKey: key, auditValue: { source: 'notion_import', job_id: job.id } };
  const r = kind === 'image'
    ? await storeEditorImage({ businessId: job.business_id, uploaderId: job.user_id }, temp, { ...base, vlevel: ctx.vlevel })
    : await ingestDownloadedFile({ businessId: job.business_id, uploaderId: job.user_id }, temp, { ...base, visibility: ctx.vlevel, folderId: await ctx.folder() });
  if (!r.ok) return fail(r.reason === 'storage_quota_exceeded' ? 'storage_full' : r.reason === 'file_type' ? 'file_type' : 'download_failed');
  const [kept] = await ImportItem.update({ state: 'done', target_type: 'file', target_id: r.file.id, size: r.file.file_size, error_code: null }, { where: { id: item.id } });
  if (!kept) {   // 받는 사이 사람이 그만뒀다(원장이 지워짐) — 주인 없는 파일을 남기지 않는다
    const { trashFile, flushMirrorRecalls } = require('../../routes/files'); const queue = [];
    await sequelize.transaction((t) => trashFile(r.file, { user: { id: job.user_id } }, t, queue)); await flushMirrorRecalls(queue);
    return null;
  }
  // 파일함 사본(연결된 드라이브)은 지금 올리기와 같은 규칙 — «나만 보기» 는 스스로 거른다
  setImmediate(() => require('../gdriveMirror').mirrorOnUpload(r.file.id, job.business_id));
  return shape(r.file);
}

/** 문서 한 줄을 원장과 같은 거래로 만든다. build(t) 가 Post 를 만든다. */
async function commitPost(ctx, item, build) {
  return sequelize.transaction(async (t) => {
    const row = await ImportItem.findByPk(item.id, { transaction: t, lock: t.LOCK.UPDATE });
    if (!row || !['pending', 'failed'].includes(row.state)) return null;
    // 파일이 빠졌던 글을 다시 채우는 중 — 같은 문서를 고친다. 그 사이 사람이 고쳤거나 지웠으면 그대로 둔다.
    let mineNow = null;
    if (row.target_id) {
      mineNow = await Post.findOne({ where: { id: row.target_id, business_id: ctx.job.business_id }, transaction: t, lock: t.LOCK.UPDATE });
      if (!mineNow || await hashOf(mineNow, t) !== row.target_hash) { await row.update({ state: 'done', links_state: 'kept' }, { transaction: t }); return null; }
    }
    const old = mineNow ? null : await alreadyMoved(ctx.job, row, t);
    if (old) { await row.update({ state: 'already', target_type: 'post', target_id: old.id, error_code: null }, { transaction: t }); return null; }
    const post = await build(t, mineNow);
    await post.reload({ transaction: t });
    await row.update({ state: 'done', target_type: 'post', target_id: post.id, target_hash: await hashOf(post, t), links_state: 'pending', error_code: null }, { transaction: t });
    return post;
  });
}
async function make(ctx, params, t) {
  const r = await createPost({ kind: 'user', userId: ctx.job.user_id }, { businessId: ctx.job.business_id, vlevel: ctx.vlevel, ...params, transaction: t, quiet: true });
  if (!r.ok) throw Object.assign(new Error(r.code), { code: r.code });
  return r.data.post;
}

/** 원래 자리 — Q docs 에는 폴더가 없어 잃는 단계를 글 첫 줄에 남긴다(두 단계보다 깊을 때만) */
async function placeOf(ctx, item) {
  const names = []; const seen = new Set();
  let pid = item.parent_source_id;
  while (pid && !seen.has(pid) && names.length < 10) {
    seen.add(pid);
    const p = await ImportItem.findOne({ where: { job_id: ctx.job.id, [Op.or]: [{ source_id: pid }, { alt_id: pid }] }, attributes: ['title', 'parent_source_id'] });
    if (!p) break;
    names.unshift(p.title || UNTITLED[ctx.lang]); pid = p.parent_source_id;
  }
  return names.length >= 2 ? `${PLACE[ctx.lang]}: ${names.join(' › ')}` : null;
}

/** 이미 옮긴 글을 건너뛸 때 — 딸린 파일도 전에 옮긴 것으로 센다(그때 못 옮긴 파일은 고른 것에서 뺀다) */
async function skipAlready(job, item, post) {
  await item.update({ state: 'already', target_type: 'post', target_id: post.id, error_code: null });
  for (const c of await ImportItem.findAll({ where: { job_id: job.id, kind: 'file', parent_source_id: item.source_id, state: 'pending' } })) {
    const was = await ImportItem.findOne({ where: { business_id: job.business_id, kind: 'file', source_id: c.source_id, state: { [Op.in]: ['done', 'kept'] }, target_id: { [Op.ne]: null }, job_id: { [Op.ne]: job.id } }, order: [['id', 'DESC']] });
    const live = was && await File.findOne({ where: { id: was.target_id, business_id: job.business_id, deleted_at: null }, attributes: ['id'] });
    await c.update(live ? { state: 'already', target_type: 'file', target_id: live.id } : { selected: false });
  }
}

async function movePage(ctx, item) {
  const old = item.target_id ? null : await alreadyMoved(ctx.job, item);
  if (old) return skipAlready(ctx.job, item, old);
  let blocks;
  try { blocks = await loadBlocks(ctx.client, item.source_id); } catch (e) {
    if (!isGone(e)) throw e;
    return item.update({ state: 'failed', error_code: 'no_access' });
  }
  // 1) 파일부터(멱등) 2) 변환 3) 문서 + 원장
  const refs = [];
  const opts = { untitled: UNTITLED[ctx.lang], missingFile: MISSING[ctx.lang] };
  convertPage(blocks, { ...opts, file: (r) => { refs.push(r); return null; } });
  const got = new Map(); const attach = [];
  for (const r of refs) {
    const f = await bringFile(ctx, r.sourceId, r, r.blockType);
    if (!f) continue;
    got.set(r.sourceId, f.url ? { image: f.url } : { href: `/files?file=${f.file.id}`, label: f.file.file_name });
    if (!f.url) attach.push(f.file.id);
  }
  const { doc } = convertPage(blocks, { ...opts, file: (r) => got.get(r.sourceId) || null });
  // 견적 뒤에 비밀번호가 새로 적힌 글 — 알리지 않은 채 옮기지 않는다
  if (item.hold !== 'secret' && looksSecret(textOf(doc))) return item.update({ state: 'failed', error_code: 'secret_new', hold: 'secret' });
  const place = await placeOf(ctx, item);
  if (place) doc.content.unshift({ type: 'paragraph', content: [{ type: 'text', text: place, marks: [{ type: 'textStyle', attrs: { color: '#64748B' } }] }] });
  return commitPost(ctx, item, async (t, now) => {
    if (now) {
      await now.update({ content_json: JSON.stringify(doc), content_text: require('../../routes/posts').extractText(doc) }, { transaction: t });
      for (const f of attach) await PostAttachment.findOrCreate({ where: { post_id: now.id, file_id: f }, defaults: { sort_order: 99 }, transaction: t });
      return now;
    }
    const post = await make(ctx, { title: item.title || UNTITLED[ctx.lang], contentJson: doc, category: (item.root_title || '').slice(0, 40) || null }, t);
    for (let i = 0; i < attach.length; i += 1) await PostAttachment.create({ post_id: post.id, file_id: attach[i], sort_order: i }, { transaction: t });
    return post;
  });
}

/** 한 칸에 25개까지만 오는 값(관계·사람·글)을 끝까지 읽는다 */
async function fullValue(ctx, rowId, v) {
  if (!v || !['relation', 'people', 'rich_text', 'title'].includes(v.type)) return v;
  const cur = v[v.type];
  if (!Array.isArray(cur) || !(v.has_more || cur.length >= 25)) return v;
  const all = [];
  for await (const x of ctx.client.property(rowId, v.id)) all.push(x[x.type]);
  return { ...v, [v.type]: all, has_more: false };
}

async function moveTable(ctx, item) {
  const old = item.target_id ? null : await alreadyMoved(ctx.job, item);
  if (old) return skipAlready(ctx.job, item, old);
  const rows = []; let ds;
  try {
    ds = await ctx.client.dataSource(item.source_id);
    for await (const r of ctx.client.rows(item.source_id, table.MAX_ROWS)) rows.push({ id: r.id, properties: r.properties });
  } catch (e) {
    if (!isGone(e)) throw e;
    return item.update({ state: 'failed', error_code: 'no_access' });
  }
  const { columns, props } = table.columnsOf(ds.properties, () => `c${crypto.randomBytes(5).toString('hex')}`);
  for (const p of props) if (p.type === 'date' && rows.some((r) => table.isWideDate(r.properties?.[p.name]?.date))) p.col.type = 'text';
  // 줄에 딸린 본문 글 — 옮겨진 것만 칸에 건다
  const bodies = new Map((await ImportItem.findAll({ where: { job_id: ctx.job.id, kind: 'page', in_table: true, parent_source_id: item.source_id, state: { [Op.in]: ['done', 'already'] } }, attributes: ['source_id', 'target_id', 'title'], raw: true })).map((x) => [x.source_id, x]));
  const bodyCol = bodies.size ? { id: `c${crypto.randomBytes(5).toString('hex')}`, name: BODY_COL[ctx.lang], type: 'attach', order: columns.length } : null;
  if (bodyCol) columns.push(bodyCol);
  const out = [];
  for (const r of rows) {
    const values = {};
    for (const p of props) {
      const v = await fullValue(ctx, r.id, r.properties?.[p.name]);
      if (p.type === 'files') {
        const cell = []; let i = 0;
        for (const ref of table.filesOf(v)) {
          i += 1;
          if (ref.external) { cell.push({ kind: 'link', ref }); continue; }
          const f = await bringFile(ctx, `${r.id}:${p.id}:${i}`.slice(0, 120), ref, 'file');
          if (f) cell.push({ kind: 'file', id: f.file.id, label: f.file.file_name });
        }
        values[p.col.id] = cell;
        continue;
      }
      const names = new Map();
      for (const x of relationIds(v)) names.set(x, await ctx.titleOf(x));
      const c = table.cellOf(p, v, (id) => names.get(id), ctx.tz);
      if (c !== undefined) values[p.col.id] = c;
    }
    const b = bodies.get(r.id);
    if (b) values[bodyCol.id] = [{ kind: 'post', id: b.target_id, label: b.title || UNTITLED[ctx.lang] }];
    out.push(values);
  }
  splitExternalLinks(columns, props, out, ctx.lang);
  // 상태·선택 값 중 정의에 없는 것(지운 선택지)이 있으면 선택지에 더한다 — 값이 빈칸으로 보이지 않게
  for (const col of columns) {
    if (!col.options) continue;
    const seen = new Set(col.options);
    for (const v of out) for (const x of [].concat(v[col.id] ?? [])) if (typeof x === 'string' && x && !seen.has(x)) { seen.add(x); col.options.push(x); }
  }
  const title = item.title || UNTITLED[ctx.lang];
  return commitPost(ctx, item, async (t, now) => {
    if (now) { await QRecordRow.destroy({ where: { q_record_id: now.q_record_id }, transaction: t }); await QRecord.update({ columns }, { where: { id: now.q_record_id }, transaction: t }); }
    const rec = now ? { id: now.q_record_id } : await QRecord.create({ business_id: ctx.job.business_id, name: title.slice(0, 200), columns, vlevel: ctx.vlevel, created_by: ctx.job.user_id }, { transaction: t });
    for (let i = 0; i < out.length; i += 500) {
      await QRecordRow.bulkCreate(out.slice(i, i + 500).map((values, k) => ({ q_record_id: rec.id, values, position: i + k, created_by: ctx.job.user_id })), { transaction: t });
    }
    const post = now || await make(ctx, { title, kind: 'table', qRecordId: rec.id, category: (item.root_title || '').slice(0, 40) || null }, t);
    await ImportItem.update({ row_count: out.length }, { where: { id: item.id }, transaction: t });
    return post;
  });
}
function relationIds(v) {
  if (!v) return [];
  if (v.type === 'relation') return (v.relation || []).map((x) => x.id);
  if (v.type === 'rollup' && v.rollup?.type === 'array') return v.rollup.array.flatMap(relationIds);
  return [];
}
/** 파일 칸에 섞인 바깥 링크(구글 드라이브 등)는 받지 않는다 → 옆에 글자 칸을 하나 두고 주소를 그대로 적는다 */
function splitExternalLinks(columns, props, out, lang) {
  for (const p of props) {
    if (p.type !== 'files') continue;
    const has = out.some((v) => (v[p.col.id] || []).some((x) => x.kind === 'link'));
    const linkCol = has ? { id: `c${crypto.randomBytes(5).toString('hex')}`, name: `${p.col.name} (${lang === 'en' ? 'links' : '링크'})`.slice(0, 100), type: 'longtext', order: columns.length } : null;
    if (linkCol) columns.push(linkCol);
    for (const v of out) {
      const cell = v[p.col.id] || [];
      const links = cell.filter((x) => x.kind === 'link').map((x) => x.ref.url);
      const kept = cell.filter((x) => x.kind !== 'link');
      if (links.length) v[linkCol.id] = links.join('\n');
      if (kept.length) v[p.col.id] = kept; else delete v[p.col.id];
    }
  }
}

/** 문서 안 노션 링크 → 옮긴 문서. 그 사이 사람이 고친 문서는 건드리지 않는다(노션 링크 유지). */
async function linkOne(ctx, item, map) {
  return sequelize.transaction(async (t) => {
    const post = await Post.findOne({ where: { id: item.target_id, business_id: ctx.job.business_id }, transaction: t, lock: t.LOCK.UPDATE });
    if (!post || post.kind === 'table') return item.update({ links_state: 'done' }, { transaction: t });
    if (postHash(post) !== item.target_hash) return item.update({ links_state: 'kept' }, { transaction: t });
    const doc = JSON.parse(post.content_json || 'null');
    if (doc && relink(doc, map)) {
      await post.update({ content_json: JSON.stringify(doc), content_text: require('../../routes/posts').extractText(doc) }, { transaction: t });
      await post.reload({ transaction: t });
      return item.update({ links_state: 'done', target_hash: postHash(post) }, { transaction: t });
    }
    return item.update({ links_state: 'done' }, { transaction: t });
  });
}
async function linkMap(job) {
  const m = new Map();
  for (const x of await ImportItem.findAll({ where: { job_id: job.id, target_type: 'post', state: { [Op.in]: ['done', 'already'] } }, attributes: ['source_id', 'alt_id', 'target_id'], raw: true })) {
    m.set(compactId(x.source_id), `/docs?post=${x.target_id}`);
    if (x.alt_id && !m.has(compactId(x.alt_id))) m.set(compactId(x.alt_id), `/docs?post=${x.target_id}`);
  }
  return m;
}

/** 한 걸음. @returns 'more' | 'done' */
async function step(ctx) {
  const { job } = ctx;
  if (job.phase === 'move') {
    if (!(await assertMemberOrAbove(job.user_id, job.business_id, null))) throw Object.assign(new Error('forbidden'), { code: 'not_member' });
    const item = await ImportItem.findOne({
      where: { job_id: job.id, selected: true, state: 'pending', kind: { [Op.in]: ['page', 'table'] }, verdict: { [Op.ne]: 'cannot' } },
      order: [['kind', 'ASC'], ['id', 'ASC']],   // page < table — 줄 본문 글이 표보다 먼저
    });
    if (item) {
      ctx.vlevel = await levelOf(job, item); ctx.item = item;
      try { await (item.kind === 'table' ? moveTable(ctx, item) : movePage(ctx, item)); } catch (e) {
        if (e.name === 'NotionError' || e.constructor?.name === 'NotionError') throw e;
        console.error('[notionImport] move', job.id, item.id, e.message);
        await item.update({ state: 'failed', error_code: 'internal' });
      }
      return 'more';
    }
    await job.update({ phase: 'links' });
    return 'more';
  }
  const items = await ImportItem.findAll({ where: { job_id: job.id, state: 'done', target_type: 'post', links_state: 'pending' }, order: [['id', 'ASC']], limit: 50 });
  if (!items.length) return 'done';
  const map = await linkMap(job);
  for (const it of items) await linkOne(ctx, it, map);
  return 'more';
}

module.exports = { step, context, hashOf, recordHash };
