// Cue 에이전트 — 미리보기 없는 쓰기 도구의 «무엇에 하는가» (4단계 설계 §7 B6)
//
//   승인 카드는 «task_id: 812» 같은 인자 표로는 승인이 아니다 — 사람이 대상을 이름으로 봐야 한다.
//   인자에 있는 id 를 **맡긴 사람의 Cue 연결(principal)로 그 순간 다시 읽어** 이름을 단다.
//   읽기는 기존 읽기 도구 핸들러를 그대로 부른다(권한 판정 사본 없음 — get_task·get_document·get_project·get_client·list_folders).
//   하나라도 못 풀면 unresolved → 카드는 잠긴다(본 것 없이 승인하지 않는다).
//   이름은 저장하지 않는다(카드를 열 때마다 다시 — 제목 사본 금지).
'use strict';

// 미리보기 함수가 없는데 승인이 필요한 도구(runner.CUE_POLICY false) — 2026-12-20 레지스트리 실측 12개
const NO_PREVIEW_TOOLS = new Set([
  'link_tasks_in_order', 'add_client_interaction', 'add_project_note', 'append_to_document', 'link_documents',
  'create_folder', 'move_files_to_folder', 'create_text_file', 'create_workstream', 'create_knowledge_item',
  'set_task_workstream', 'append_to_task',
]);

const TASK_KEYS = ['task_id', 'prev_task_id', 'next_task_id'];
const DOC_KEYS = ['document_id', 'post_id'];
const FOLDER_KEYS = ['folder_id', 'parent_folder_id'];

function handler(name) {
  const { byName } = require('../agent/registry');
  const t = byName.get(name);
  return t && typeof t.handler === 'function' ? t.handler : null;
}

async function readOne(p, tool, args, pick) {
  const h = handler(tool);
  if (!h) return null;
  try { return pick(await h(p, args)) || null; } catch (_) { return null; }
}

const ids = (v) => (Array.isArray(v) ? v : [v]).map(Number).filter((n) => Number.isInteger(n) && n > 0);

async function resolve(p, args) {
  const a = args || {};
  const items = [];
  let unresolved = false;
  const add = (kind, id, title) => { if (title) items.push({ kind, id, title: String(title).slice(0, 200) }); else unresolved = true; };

  for (const k of TASK_KEYS) for (const id of a[k] != null ? ids(a[k]) : []) add('task', id, await readOne(p, 'get_task', { task_id: id }, (r) => r?.task?.title));
  for (const k of DOC_KEYS) for (const id of a[k] != null ? ids(a[k]) : []) add('document', id, await readOne(p, 'get_document', { post_id: id }, (r) => r?.document?.title || r?.title));
  if (a.project_id != null) for (const id of ids(a.project_id)) add('project', id, await readOne(p, 'get_project', { project_id: id }, (r) => r?.project?.name));
  if (a.client_id != null) for (const id of ids(a.client_id)) add('client', id, await readOne(p, 'get_client', { client_id: id }, (r) => r?.client?.name || r?.client?.display_name));
  if (Array.isArray(a.client_ids)) for (const id of ids(a.client_ids)) add('client', id, await readOne(p, 'get_client', { client_id: id }, (r) => r?.client?.name || r?.client?.display_name));
  for (const k of FOLDER_KEYS) {
    for (const id of a[k] != null ? ids(a[k]) : []) {
      add('folder', id, await readOne(p, 'list_folders', a.project_id ? { project_id: a.project_id } : {}, (r) => (r?.items || []).find((f) => Number(f.folder_id) === id)?.path));
    }
  }
  if (a.file_ids != null) {
    const want = ids(a.file_ids);
    if (want.length) {
      const { File } = require('../../models');
      const { getUserScope, canAccessFileByLevel } = require('../../middleware/access_scope');
      const scope = await getUserScope(p.userId, p.businessId, p.platformRole);
      const rows = await File.findAll({ where: { id: want, business_id: p.businessId, deleted_at: null } });
      const ok = new Map();
      for (const f of rows) if (await canAccessFileByLevel(p.userId, f, scope)) ok.set(Number(f.id), f.file_name);
      for (const id of want) add('file', id, ok.get(id));
    }
  }
  if (a.workstream_id != null && Number(a.workstream_id) > 0) {
    const { ProjectWorkstream } = require('../../models');
    const w = await ProjectWorkstream.findOne({ where: { id: Number(a.workstream_id) }, attributes: ['id', 'project_id'] });
    const title = w ? await readOne(p, 'get_project', { project_id: w.project_id }, (r) => (r?.workstreams || r?.project?.workstreams || []).find((x) => Number(x.workstream_id) === Number(w.id))?.title) : null;
    add('workstream', Number(a.workstream_id), title);
  }
  if (a.attach_to && typeof a.attach_to === 'object') {
    const kind = String(a.attach_to.kind || '');
    const id = Number(a.attach_to.id);
    if (kind === 'task') add('task', id, await readOne(p, 'get_task', { task_id: id }, (r) => r?.task?.title));
    else if (kind === 'document') add('document', id, await readOne(p, 'get_document', { post_id: id }, (r) => r?.document?.title || r?.title));
    else if (kind === 'project') add('project', id, await readOne(p, 'get_project', { project_id: id }, (r) => r?.project?.name));
    else unresolved = true;
  }
  return { items, unresolved };
}

module.exports = { NO_PREVIEW_TOOLS, resolve };
