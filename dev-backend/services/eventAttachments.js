// 일정 미팅자료(#411) — **붙일 수 있는가** 를 판정하는 한 곳.
//
// 일정 생성(services/actions/event_actions.js)과 상세에서 붙이기(routes/calendar_materials.js)가
// 같은 함수를 부른다. 베껴 두면 한쪽만 고쳐진다 — 2026-09-27 점검에서 «붙이는 사람이 볼 수 있는 것만»
// 을 생성 쪽에만 넣었다면, 상세에서 붙이는 문이 남의 «나만 보기» 자료를 참석자에게 흘리는 통로가 된다.
//
// 규칙
//   - 워크스페이스 축을 DB 에 되묻는다(id 를 받았다고 붙이지 않는다).
//   - **붙이는 사람이 읽을 수 있는 것만**(공유·참조 다섯 규칙 ⑤ — 읽기와 같은 술어).
//   - 파일·문서 **정확히 하나**. 둘 다이거나 둘 다 아니면 버린다(반쪽 행을 만들지 않는다).
//   - 같은 자료를 두 번 붙이지 않는다(이미 붙은 것은 `existing` 으로 넘겨 거른다).
const as = require('../middleware/access_scope');

/**
 * @param {object} p
 * @param {Array<{file_id?:number, post_id?:number}>} p.atts
 * @param {number} p.businessId
 * @param {number} p.userId        붙이는 사람
 * @param {number} p.eventId
 * @param {Set<string>} [p.existing] 이미 붙은 키(`f12` / `p7`)
 * @param {number} [p.startOrder]
 * @param {object} [p.transaction]
 * @returns {Promise<Array<object>>} bulkCreate 할 행
 */
async function attachableRows({ atts, businessId, userId, eventId, existing, startOrder = 0, transaction }) {
  const list = Array.isArray(atts) ? atts : [];
  if (!list.length) return [];
  const { File, Post } = require('../models');
  const wantFiles = list.map((a) => Number(a.file_id)).filter(Boolean);
  const wantPosts = list.map((a) => Number(a.post_id)).filter(Boolean);
  const scope = await as.getUserScope(userId, businessId);
  const okFiles = new Set();
  for (const f of (wantFiles.length ? await File.findAll({ where: { business_id: businessId, id: wantFiles, deleted_at: null }, transaction }) : [])) {
    // 드라이브 «원본 연결» 은 다른 자리에서 데려오지 않는다 — 일정에 연결을 붙이는 길은 driveLink.attach 가 만든 새 행뿐이다
    if (!require('./fileOrigin').isDriveLink(f) && await as.canDownloadFile(scope, userId, f)) okFiles.add(f.id);
  }
  const okPosts = new Set();
  for (const p of (wantPosts.length ? await Post.findAll({ where: { business_id: businessId, id: wantPosts }, transaction }) : [])) {
    const readable = scope.isClient ? await as.canAccessPost(userId, p, scope) : await as.canAccessPostByLevel(userId, p, scope);
    if (readable) okPosts.add(p.id);
  }
  const seen = new Set(existing || []);
  const rows = [];
  list.forEach((a, i) => {
    const fid = Number(a.file_id) || null;
    const pid = Number(a.post_id) || null;
    if (!!fid === !!pid) return;
    const key = fid ? `f${fid}` : `p${pid}`;
    if (seen.has(key)) return;
    seen.add(key);
    if (fid && !okFiles.has(fid)) return;
    if (pid && !okPosts.has(pid)) return;
    rows.push({ business_id: businessId, event_id: eventId, file_id: fid, post_id: pid,
      sort_order: startOrder + i, created_by: userId });
  });
  return rows;
}

/** 자료 목록(JSON)의 그림에 미리보기 주소를 붙인다(저장 경로는 싣지 않는다). ★ 보는 사람 판정이 없다 — stripMaterials 만 부른다. */
async function withPreviews(attachments) {
  const ids = [...new Set((attachments || []).map((a) => a.file && a.file_id).filter(Boolean))];
  if (!ids.length) return attachments;
  const { File } = require('../models');
  const { previewUrlForFile } = require('./filePreview');
  const rows = await File.findAll({ where: { id: ids }, attributes: ['id', 'file_name', 'mime_type', 'file_path', 'external_id', 'storage_provider'] });
  const url = new Map(rows.map((f) => [f.id, previewUrlForFile(f)]));
  for (const a of attachments) if (a.file && url.get(a.file_id)) a.file.preview_url = url.get(a.file_id);
  return attachments;
}

// 고객 참석자에게는 **열 수 있는 미팅자료만** 보인다(2026-09-27 점검 — 고객에게 내부 문서 제목·파일명이 보였다).
//   멤버 참석자는 그대로다: 미팅자료는 참석자에게 보여 주려고 붙이는 것이고, 붙일 때 이미 붙이는 사람의 권한을 본다.
//   ★ 2026-11-25 — 멤버에게도 같은 술어(docs/FILE_USAGE_DESIGN.md §11): 붙인 뒤 «나만 보기»로 바뀌었거나 휴지통에 넣은 파일은
//     이름은 보이고 열면 막히는 자리였다. 볼 수 없는 자료는 뺀다.
//   ★ 2027-01-01 — 붙이기·떼기 응답도 이것을 지난다(Fable 지적: 명단 밖 멤버에게 숨은 파일의 이름과 그림 주소가 나갔다).
async function stripMaterials(eventsJson, userId, scope) {
  if (!scope) return eventsJson;
  const { File: FileM, Post: PostM } = require('../models');
  const memo = new Map();
  const can = async (kind, id) => {
    const k = kind + id;
    if (memo.has(k)) return memo.get(k);
    let ok = false;
    if (kind === 'f') { const f = await FileM.findByPk(id); ok = !!f && !f.deleted_at && await as.canDownloadFile(scope, userId, f); }
    else { const p = await PostM.findByPk(id); ok = !!p && (scope.isClient ? await as.canAccessPost(userId, p, scope) : await as.canAccessPostByLevel(userId, p, scope)); }
    memo.set(k, ok);
    return ok;
  };
  for (const ev of eventsJson) {
    if (!Array.isArray(ev.attachments)) continue;
    const kept = [];
    for (const a of ev.attachments) {
      if (a.file_id ? await can('f', a.file_id) : a.post_id ? await can('p', a.post_id) : false) kept.push(a);
    }
    ev.attachments = kept;
  }
  await withPreviews(eventsJson.flatMap((ev) => ev.attachments || []));
  return eventsJson;
}

const keyOf = (row) => (row.file_id ? `f${row.file_id}` : `p${row.post_id}`);

module.exports = { attachableRows, stripMaterials, keyOf };
