// services/taskAttachmentLink.js — 이미 있는 PlanQ 파일을 업무에 붙인다(메타만 복사 · 물리 파일은 원본 File 과 공유).
//   업무 화면 «기존 파일 연결»(routes/task_attachments POST /:taskId/attachments/link)과
//   AI 에이전트 upload_file(대상=업무)이 **같은 함수**를 부른다(2026-10-05 라우트에서 떼어 냄, 동작 무변경).
//   호출자 책임: 업무 접근 판정(canAccessTask) · 파일 가시성(canUserSeeFile) · 같은 워크스페이스 파일만 넘기기.
const { TaskAttachment } = require('../models');

async function linkFilesToTask(task, files, userId, { context = 'task', commentId = null, dedupe = false, skipped = null } = {}) {
  const created = [];
  // 드라이브 «원본 연결» 은 따라가지 않는다 — 사본이 생기면 «이 자리 사람만» 이라는 약속 밖으로 나간다(docs/DRIVE_LINK_DESIGN.md B3)
  for (const f of require('./driveLink').splitLinks(files).files) {
    // dedupe — 같은 자리(업무·context·같은 물리 파일·이름)에 이미 붙어 있으면 건너뛴다(AI 재시도가 사본을 늘리지 않게, 2026-11-19 Fable 차단 5).
    //   화면 기본값은 종전대로(false).
    if (dedupe) {
      const dup = await TaskAttachment.findOne({ where: { task_id: task.id, context, file_path: f.file_path, original_name: f.file_name, ...(commentId ? { comment_id: commentId } : {}) }, attributes: ['id'] });
      if (dup) { if (skipped) skipped.push(f); continue; }
    }
    const att = await TaskAttachment.create({
      business_id: task.business_id,
      task_id: task.id,
      comment_id: commentId,
      context,
      original_name: f.file_name,
      stored_name: f.file_path.split('/').pop() || f.file_name,
      file_path: f.file_path,
      file_size: f.file_size,
      mime_type: f.mime_type,
      uploaded_by: userId,
      storage_provider: f.storage_provider,
      external_id: f.external_id,
      external_url: f.external_url,
    });
    created.push(att);
  }
  return created;
}

// 문서(post) 첨부 행을 파일과 구별하는 표식 — 화면이 이 값으로 아이콘·링크를 가른다(routes/task_attachments 와 같은 값).
const POST_MIME = 'application/vnd.planq.post';

/**
 * 문서(post)를 업무에 붙인다 — 물리 파일이 없다. NOT NULL 칸은 값으로 채운다(스키마 nullability 에 기대지 않는다).
 *   업무 화면 «문서 연결»(routes/task_attachments POST /:taskId/attachments/link)과 업무 «결과물 액션»
 *   (services/taskActionItems.fulfill)이 **같은 함수**를 부른다(2026-10-12 라우트에서 떼어 냄, 동작 무변경).
 *   같은 문서를 같은 자리에 두 번 붙이지 않는다 — 이미 있으면 건너뛰고 `created` 에 넣지 않는다.
 *   호출자 책임: 업무 접근 판정 · 문서 읽기 판정(canReadPost) · 같은 워크스페이스 문서만 넘기기.
 * @returns [{ att, post }] — 이번에 새로 만든 행만
 */
async function linkPostsToTask(task, posts, userId, { context = 'task', commentId = null, transaction } = {}) {
  const created = [];
  for (const p of posts) {
    const dup = await TaskAttachment.findOne({
      where: { task_id: task.id, post_id: p.id, context, ...(commentId ? { comment_id: commentId } : {}) },
      transaction,
    });
    if (dup) continue;
    const att = await TaskAttachment.create({
      business_id: task.business_id,
      task_id: task.id,
      comment_id: commentId,
      context,
      post_id: p.id,
      original_name: String(p.title || '(제목 없음)').slice(0, 500),
      stored_name: '',
      file_path: '',
      file_size: 0,
      mime_type: POST_MIME,
      uploaded_by: userId,
    }, { transaction });
    created.push({ att, post: p });
  }
  return created;
}

// 업무 첨부를 떼어 낼 수 있는 사람 — 올린 사람 본인 · 워크스페이스 owner · 플랫폼 관리자 (client 도 본인 것은 된다).
//   삭제 라우트(routes/task_attachments DELETE /attachments/:id)와 문서 쪽 «업무 연결» 해제 표시(taskActionItems.linkedTasksOf)가
//   같은 함수를 쓴다(2026-10-15) — 화면이 × 를 보여 줬는데 서버가 403 이면 «눌러도 안 된다» 가 된다.
//   호출자 책임: 업무 접근 판정(canAccessTask)은 따로 본다.
function canRemoveTaskAttachment(att, userId, scope) {
  return att.uploaded_by === userId || !!scope?.isOwner || !!scope?.isPlatformAdmin;
}

/**
 * 이미 있는 PlanQ 파일을 업무에 붙이는 **판정 + 실행 한 벌** — 화면 POST /:taskId/attachments/link(파일 부분)와
 *   AI 도구(attach_files_to_task · create_task.file_ids)가 같이 부른다(2026-11-19 Fable 설계).
 *   판정: 같은 워크스페이스·지우지 않은 파일 · 하나라도 못 보면(canUserSeeFile) 통째 거절.
 *   strict(AI): 못 찾은 id 가 하나라도 있으면 거절(화면은 종전대로 건너뜀). dedupe(AI): 이미 붙은 것은 건너뛰고 skipped 로.
 *   호출자 책임: 업무 접근 판정(canAccessTask) — 업무는 business_id 로 묶어 찾은 것을 넘긴다.
 * @returns {{ ok:true, created, skipped, skippedLinks:number } | { ok:false, code, missing? }}
 */
async function linkExistingFilesToTask(task, fileIds, { userId, platformRole = null, context = 'task', commentId = null, strict = false, dedupe = false, via = 'user', req = null } = {}) {
  const { File } = require('../models');
  const ids = [...new Set((fileIds || []).map(Number).filter(Boolean))];
  const files = ids.length ? await File.findAll({ where: { id: ids, business_id: task.business_id, deleted_at: null } }) : [];
  if (strict && files.length !== ids.length) {
    const have = new Set(files.map((f) => Number(f.id)));
    return { ok: false, code: 'file_not_found', missing: ids.filter((x) => !have.has(x)) };
  }
  const { canUserSeeFile } = require('../middleware/imageViewer');
  for (const f of files) if (!(await canUserSeeFile(userId, platformRole, f))) return { ok: false, code: 'file_not_found', missing: [Number(f.id)] }; // ★ 남의 L1 이 사본으로 퍼진다 — 통째로 거절
  const skipped = [];
  const links = require('./driveLink').splitLinks(files);
  const created = await linkFilesToTask(task, links.files, userId, { context, commentId, dedupe, skipped });
  if (created.length) {
    require('./auditService').logAudit(req, { userId, action: 'task.attachment_link', targetType: 'task', targetId: task.id, businessId: task.business_id,
      newValue: { file_ids: links.files.filter((f) => !skipped.includes(f)).slice(0, 50).map((f) => f.id), count: created.length, context, via } });
  }
  return { ok: true, created, skipped, files: links.files, skippedLinks: links.skipped };
}

module.exports = { linkFilesToTask, linkExistingFilesToTask, linkPostsToTask, canRemoveTaskAttachment, POST_MIME };
