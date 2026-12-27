// 메일 임시저장(Draft) — 본인 작성 중 메일. 쓰기는 services/mailDrafts 한 벌(AI 앱의 초안 도구도 같은 함수).
//   설계 docs/MAIL_MULTI_DRAFT_DESIGN.md. 초안은 개인 칸 — 모든 줄이 business_id + 본인 user_id 로 묶인다.
//
// 새 메일(여러 개) — ref = 숫자 id 또는 화면이 만든 k-<uuid>(첫 저장 전까지만)
//   GET    /:biz/compose-drafts        → 목록(본문은 한 줄만)
//   GET    /:biz/compose-drafts/:ref   → 1건 (없으면 404 draft_gone)
//   PUT    /:biz/compose-drafts/:ref   → 저장
//   DELETE /:biz/compose-drafts/:ref   → 그 하나만
// 답장(스레드당 하나) — GET·PUT·DELETE /:biz/email-drafts?thread_id=
//   thread_id 없이 부르는 것은 배포 전에 열어 둔 옛 화면뿐이다 → 고정 한 칸(client_key 'legacy')만 읽고 쓴다.
const express = require('express');
const router = express.Router();
const { authenticateToken, checkBusinessAccess } = require('../middleware/auth');
const { requireMenu } = require('../middleware/menu_permission');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const drafts = require('../services/mailDrafts');

const gate = [authenticateToken, checkBusinessAccess, requireMenu('qmail', 'write')];
const ownerOf = (req) => ({ businessId: Number(req.params.businessId), userId: req.user.id });
const LEGACY = { key: drafts.LEGACY_KEY };

function fieldsOf(body) {
  const { account_id, in_reply_to_message_id, to_emails, cc_emails, bcc_emails, subject, body_html, attachment_file_ids } = body || {};
  return {
    account_id: account_id || null,
    in_reply_to_message_id: in_reply_to_message_id || null,
    to_emails: Array.isArray(to_emails) ? to_emails : null,
    cc_emails: Array.isArray(cc_emails) ? cc_emails : null,
    bcc_emails: Array.isArray(bcc_emails) ? bcc_emails : null,
    subject: subject != null ? String(subject).slice(0, 500) : null,
    body_html: body_html != null ? String(body_html) : null,
    attachment_file_ids: Array.isArray(attachment_file_ids) ? attachment_file_ids : null,
  };
}
const view = (d) => ({
  id: d.id, account_id: d.account_id, to_emails: d.to_emails, cc_emails: d.cc_emails, bcc_emails: d.bcc_emails, subject: d.subject,
  attachment_file_ids: d.attachment_file_ids, created_via: d.created_via || null, updated_at: d.updatedAt || d.get('updated_at'), send_state: d.lock || null,
});
const textOf = (html) => String(html || '').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]*>?/g, ' ')
  .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim().slice(0, 160);

router.get('/:businessId/compose-drafts', ...gate, async (req, res, next) => {
  try {
    const rows = await drafts.listComposeDrafts(ownerOf(req));
    return successResponse(res, rows.map((d) => ({ ...view(d), preview: textOf(d.body_html) })));
  } catch (err) { next(err); }
});
router.get('/:businessId/compose-drafts/:ref', ...gate, async (req, res, next) => {
  try {
    const ref = drafts.parseDraftRef(req.params.ref);
    const d = ref && await drafts.getComposeDraft(ownerOf(req), ref);
    if (!d) return errorResponse(res, 'draft_gone', 404);
    return successResponse(res, { ...view(d), body_html: d.body_html });
  } catch (err) { next(err); }
});
router.put('/:businessId/compose-drafts/:ref', // audit-exempt: 본인 작성 중 초안 자동저장(user_id 행) — 발송은 email_messages 가 원장
  ...gate, async (req, res, next) => {
    try {
      const ref = drafts.parseDraftRef(req.params.ref);
      if (!ref) return errorResponse(res, 'invalid_draft_ref', 400);
      const r = await drafts.saveComposeDraft(ownerOf(req), ref, fieldsOf(req.body));
      if (!r.ok) return errorResponse(res, r.code, r.http);
      return successResponse(res, view(r.draft));
    } catch (err) { next(err); }
  });
router.delete('/:businessId/compose-drafts/:ref', // audit-exempt: 본인 작성 중 초안 정리(user_id 행) — 발송·수신 메일 무변경
  ...gate, async (req, res, next) => {
    try {
      const ref = drafts.parseDraftRef(req.params.ref);
      if (!ref) return errorResponse(res, 'invalid_draft_ref', 400);
      const r = await drafts.deleteComposeDraft(ownerOf(req), ref);
      if (!r.ok) return errorResponse(res, r.code, r.http);
      return successResponse(res, { deleted: r.deleted });
    } catch (err) { next(err); }
  });

router.get('/:businessId/email-drafts', ...gate, async (req, res, next) => {
  try {
    const threadId = drafts.draftThreadKey(req.query.thread_id);
    const d = threadId ? await drafts.findDraft({ ...ownerOf(req), threadId }) : await drafts.getComposeDraft(ownerOf(req), LEGACY);
    return successResponse(res, d || null);
  } catch (err) { next(err); }
});
router.put('/:businessId/email-drafts', // audit-exempt: 본인 작성 중 초안 자동저장(user_id 행) — 발송은 email_messages 가 원장
  ...gate, async (req, res, next) => {
    try {
      const threadId = drafts.draftThreadKey(req.body?.thread_id);
      const fields = fieldsOf(req.body);
      if (threadId) return successResponse(res, await drafts.upsertDraft({ ...ownerOf(req), threadId, fields }));
      const r = await drafts.saveComposeDraft(ownerOf(req), LEGACY, fields);
      if (!r.ok) return errorResponse(res, r.code, r.http);
      return successResponse(res, r.draft);
    } catch (err) { next(err); }
  });
router.delete('/:businessId/email-drafts', // audit-exempt: 본인 작성 중 초안 정리(user_id 행) — 발송·수신 메일 무변경
  ...gate, async (req, res, next) => {
    try {
      const threadId = drafts.draftThreadKey(req.query.thread_id);
      if (threadId) return successResponse(res, { deleted: await drafts.deleteDraft({ ...ownerOf(req), threadId }) });
      const r = await drafts.deleteComposeDraft(ownerOf(req), LEGACY);
      if (!r.ok) return errorResponse(res, r.code, r.http);
      return successResponse(res, { deleted: r.deleted });
    } catch (err) { next(err); }
  });

module.exports = router;
