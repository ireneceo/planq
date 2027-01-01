// middleware/errorLocale.js — 서버가 돌려주는 «실패 문구» 를 영어 사용자에게 영어로 (2026-12-08).
//
// 왜: 라우트 30여 곳이 한국어 문장을 그대로 message 에 실어 보냈다(약 120건 — 태그·저장공간·권한·청구·요청 과다).
//   화면은 그 문장을 그대로 띄우므로 영어 화면 한가운데 한국어가 떴다(docs/FOREIGN_USER_AUDIT_2026-12-08.md P2).
//   문장마다 라우트를 고치면 새 라우트에서 또 샌다 → **응답 한 곳**에서 바꾼다.
//
// 규칙
//   - 바꾸는 것은 실패 응답(success:false)의 message 뿐. 성공 응답·code·다른 칸은 건드리지 않는다.
//   - 언어 = 로그인했으면 users.language(req.user.language), 아니면 브라우저 Accept-Language 첫 언어.
//   - 응답이 이미 message_en 을 실었으면(plan.js 한도 오류) 그것을 쓴다.
//   - 표에 없는 한국어 문장은 그대로 두고 로그 한 줄(같은 문장 한 번) — 표에 더할 거리.
//   - 새 한국어 실패 문구를 라우트에 쓰면 아래 표에 영어 한 줄을 같이 더한다(검사: scripts/check-error-locale.js).

const HANGUL = /[가-힣]/;

// [한국어 문장(정규식, 처음부터 끝까지), 영어(캡처 $1…)]
//   템플릿 값(${…})은 (.+?) 로 받는다. 순서 = 먼저 맞는 것.
const RAW = [
  // ── 요청 과다(costGuard·limiter) ──
  ['요청이 너무 잦습니다\\. 잠시 후 다시 시도(하세요|해 주세요)\\.', 'Too many requests. Please try again in a moment.'],
  ['(.+?)(?:을|를|이|가) 너무 (?:자주 호출했습니다|자주 보냈습니다|잦습니다)\\. 잠시 후 다시 시도(?:하세요|해 주세요)\\.', 'Too many requests. Please try again in a moment.'],
  ['push test 너무 자주 호출했습니다\\. 1분 후 다시 시도하세요\\.', 'Too many test notifications. Please try again in a minute.'],
  ['시스템 점검 중입니다\\. 잠시 후 다시 시도해주세요\\.', 'PlanQ is under maintenance. Please try again shortly.'],

  // ── 파일·저장공간 ──
  ['워크스페이스 저장 용량을 초과했어요\\. 파일을 정리하거나 플랜을 올려주세요\\.', 'Workspace storage is full. Remove some files or upgrade your plan.'],
  ['파일이 너무 큽니다 \\(최대 5GB\\)\\.', 'The file is too large (max 5 GB).'],
  ['파일이 너무 큽니다\\. 현재 플랜에서 (.+?)MB 까지 가능 — 큰 파일은 Google Drive 를 연결해 주세요\\.', 'The file is too large. Your plan allows up to $1 MB — connect Google Drive for larger files.'],
  ['파일이 너무 큽니다\\. 현재 플랜에서 (.+?)MB 까지 가능해요 \\(Google Drive 업로드 실패로 로컬 저장\\)\\.', 'The file is too large. Your plan allows up to $1 MB (Google Drive upload failed, so it was stored locally).'],
  ['파일이 너무 큽니다\\. 현재 플랜에서 (.+?)MB 까지 가능해요\\.', 'The file is too large. Your plan allows up to $1 MB.'],
  ['업로드 실패', 'Upload failed.'],
  ['S3 업로드 실패: (.*)', 'S3 upload failed: $1'],
  ['본인 업로드 · 오너 · 프로젝트 PM 만 (복구|영구 삭제|이동|삭제)할 수 있습니다', (m) => `Only the uploader, the owner or the project PM can ${({ 복구: 'restore', '영구 삭제': 'permanently delete', 이동: 'move', 삭제: 'delete' })[m[1]]} this file.`],
  ['파일 #(\\d+) 에 대한 삭제 권한이 없습니다 \\(본인 업로드 · 오너 · 프로젝트 PM 만 가능\\)', 'You cannot delete file #$1 (only the uploader, the owner or the project PM can).'],

  // ── 업무 태그 ──
  ['태그 이름을 입력하세요', 'Enter a tag name.'],
  ['태그 이름은 30자 이내입니다', 'Tag names can be up to 30 characters.'],
  ['color 는 #RRGGBB 형식이어야 합니다', 'Color must be in #RRGGBB format.'],
  ['워크스페이스 태그는 최대 (\\d+)개입니다', 'A workspace can have up to $1 tags.'],
  ['같은 이름의 태그가 이미 있습니다', 'A tag with this name already exists.'],
  ['이 워크스페이스에 없는 태그가 포함됐습니다', 'Some tags do not belong to this workspace.'],
  ['업무당 태그는 최대 (\\d+)개입니다', 'A task can have up to $1 tags.'],
  ['priority_order 는 /api/tasks/priority/toggle 로만 변경할 수 있습니다', 'priority_order can only be changed via /api/tasks/priority/toggle.'],

  // ── 권한 ──
  ['이 액션은 프로젝트 PM 또는 오너만 수행할 수 있습니다 \\((.+?)\\)', 'Only the project PM or the owner can do this ($1).'],
  ['이 액션은 워크스페이스 오너만 수행할 수 있습니다', 'Only the workspace owner can do this.'],
  ['클라우드 연동은 워크스페이스 오너만 가능합니다', 'Only the workspace owner can connect cloud storage.'],
  ['프로젝트 멤버 관리는 워크스페이스 대표·관리자만 가능합니다', 'Only the workspace owner or admins can manage project members.'],
  ['작성자 또는 오너만 문서를 삭제할 수 있습니다', 'Only the author or the owner can delete this document.'],
  ['오너 또는 작성자만 삭제할 수 있습니다', 'Only the owner or the author can delete this.'],
  ['forbidden_delete — owner/admin 또는 작성자만 삭제할 수 있습니다\\.', 'Only the owner, admins or the author can delete this.'],

  // ── 문서·Q info ──
  ['다른 사람이 이 문서를 수정했습니다\\. 새로고침 후 이어서 작성해 주세요\\.', 'Someone else edited this document. Refresh, then continue writing.'],
  ['화면이 옛 버전이라 이 문서를 저장할 수 없습니다\\. 새로고침 후 다시 편집해 주세요\\.', 'This page is out of date and cannot save the document. Refresh and edit again.'],
  ['표에 컬럼/데이터가 있습니다\\. 문서로 변경 시 모두 사라집니다\\. 확인 후 다시 시도해주세요\\. \\(force_kind_change=true\\)', 'The table has columns or data that will be lost if you convert it to a document. Confirm and try again. (force_kind_change=true)'],
  ['본문이 비어있어 Q info 에 보낼 수 없습니다\\.', 'The content is empty, so it cannot be sent to Q info.'],
  ['서명 요청을 보낸 문서라 고칠 수 없습니다\\.(.*)', 'This document was sent for signature and cannot be edited. If no one has signed yet, use [Edit and resend] in the signature progress.'],
  ['완료된 프로젝트의 보관된 대화예요\\. 이어서 논의하려면 대화를 다시 열어 주세요\\.', 'This conversation was archived with its completed project. Reopen it to continue.'],

  // ── 청구 ──
  ['no_email — 본인 이메일이 없어 미리보기를 보낼 수 없습니다', 'Your account has no email address, so the preview cannot be sent.'],
  ['use_installment_unmark — 분할 청구서는 회차별로 결제 취소하세요', 'For split invoices, undo payment per installment.'],
  ['receipt_issue_once — 한 번에\\(총액 1장\\) 발행으로 정한 청구서입니다', 'This invoice is set to issue one receipt for the full amount.'],
  ['invoice_tax_issued — 청구서 단위 세금계산서가 이미 발행됐습니다', 'A tax invoice for the whole invoice has already been issued.'],
  ['receipt_issue_per_installment — 분할 청구서는 회차마다 발행합니다', 'Split invoices issue a receipt per installment.'],
  ['use_installment_mark_paid — split invoice 는 회차별로 결제 처리하세요', 'For split invoices, mark payment per installment.'],
  ['invoice_not_payable — draft/canceled 는 결제할 수 없습니다', 'Draft or canceled invoices cannot be paid.'],
  ['cannot_change_paid — 결제된 청구서는 되돌리기/취소 전 회차별 unmark-paid 가 필요합니다', 'A paid invoice needs each installment unmarked as paid before it can be reverted or canceled.'],
  ['not_applicable — 분할 \\+ 세금계산서 청구서만 고를 수 있습니다', 'Only available for split invoices with a Korean tax invoice.'],
  ['not_applicable — 세금계산서 대상 청구서만 고를 수 있습니다', 'Only available for invoices that get a Korean tax invoice.'],
  ['admin_only — 애드온 결제 확인은 관리자 입금 확인 후 처리됩니다 \\(구독과 동일\\)', 'Add-on payments are confirmed by PlanQ after the transfer is checked (same as subscriptions).'],
  ['결제 기한은 0~365일 범위', 'Payment terms must be 0–365 days.'],
  ['VAT 은 0~1 범위·소수 4자리까지 \\(10% = 0\\.1\\)', 'VAT must be between 0 and 1 with up to 4 decimals (10% = 0.1).'],
  ['지원되지 않는 통화', 'Unsupported currency.'],
  ['정기청구 모드 값 오류', 'Invalid recurring billing mode.'],
  ['청구일은 1~31', 'Billing day must be 1–31.'],
  ['장기 연체 기준은 1~60일', 'Long-overdue threshold must be 1–60 days.'],

  // ── 워크스페이스·연동·계정 ──
  ['유효한 이메일 주소가 아닙니다', 'This is not a valid email address.'],
  ['s3_not_verified — 먼저 연결 테스트를 통과하세요', 'Pass the connection test first.'],
  ['no_config — 먼저 S3 설정을 저장하세요', 'Save the S3 settings first.'],
  ['encryption_key_required: EMAIL_ENCRYPTION_KEY 를 설정해야 결제 시크릿을 저장할 수 있습니다\\.', 'EMAIL_ENCRYPTION_KEY must be set before payment secrets can be saved.'],
  ['gcal_not_connected — 워크스페이스 Google Calendar 연동이 필요합니다', 'Connect Google Calendar for this workspace first.'],
  ['gcal_scope_missing — Google 캘린더 쓰기 권한이 없습니다\\. 설정에서 다시 연결해 주세요', 'PlanQ does not have permission to write to Google Calendar. Reconnect it in Settings.'],
  ['삭제할 항목을 선택해 주세요', 'Select items to delete.'],
  ['정리할 수 없습니다: (.*)', 'Cannot clean up: $1'],
  ['oauth_otp_required — OAuth 계정은 이메일 OTP 확인이 필요합니다', 'Accounts that sign in with Google or Apple must confirm with an email code.'],
  ['(.+?) 로그인을 마치지 못했습니다\\. 앱에서 다시 시도해 주세요\\.', 'Could not finish signing in with $1. Please try again in the app.'],

  // ── 플랫폼 관리(관리자 화면) ──
  ['커밋 해시 형식이 아닙니다', 'Not a valid commit hash.'],
  ['해당 배포 기록이 없습니다', 'No deployment record found.'],
  ['title_ko/title_en 필수', 'title_ko and title_en are required.'],
  ['title_ko/title_en/category_id 필수', 'title_ko, title_en and category_id are required.'],
  ['article 이 있는 카테고리는 삭제 불가', 'A category with articles cannot be deleted.'],
  ['카테고리 없음', 'Category not found.'],
  ['linked_route 가 없어 캡처할 수 없습니다', 'No linked_route, so a screenshot cannot be taken.'],
  ['(.+?)_invalid \\(10자 영문 대문자·숫자\\)', '$1_invalid (10 uppercase letters or digits)'],

  // ── plan.js 한도(이미 message_en 이 있지만 옛 응답 모양 대비) ──
  ['워크스페이스 저장소가 가득 찼어요\\. Google Drive 를 연결하면 자체 용량과 무관하게 보관됩니다\\.', 'Workspace storage is full. Connect Google Drive to bypass the local quota.'],
];
const TABLE = RAW.map(([ko, en]) => [new RegExp(`^${ko}$`), en]);

function translateKo(msg) {
  const s = String(msg);
  for (const [re, en] of TABLE) {
    const m = re.exec(s);
    if (m) return typeof en === 'function' ? en(m) : s.replace(re, en);
  }
  return null;
}

function wantsEnglish(req) {
  const ul = req && req.user && req.user.language;
  if (ul) return /^en\b/i.test(String(ul));
  const al = String((req && req.headers && req.headers['accept-language']) || '').split(',')[0].trim();
  return /^en\b/i.test(al);
}

const sealed = require('../services/sealedAttrs');
const reported = new Set();
function localizeBody(req, body) {
  if (!body || typeof body !== 'object' || body.success !== false) return body;
  if (typeof body.message !== 'string' || !HANGUL.test(body.message)) return body;
  if (!wantsEnglish(req)) return body;
  const en = (typeof body.message_en === 'string' && body.message_en) || translateKo(body.message);
  if (en) return { ...body, message: en };
  if (!reported.has(body.message) && reported.size < 500) {
    reported.add(body.message);
    console.warn('[errlocale] missing en:', body.message.slice(0, 160), req && req.originalUrl ? `(${req.method} ${req.originalUrl.split('?')[0]})` : '');
  }
  return body;
}

function errorLocaleMiddleware(req, res, next) {
  const orig = res.json.bind(res);
  res.json = (body) => orig(localizeBody(req, body));
  // 암호문이 응답에 섞였는지(raw SQL 로 잠긴 칸을 읽은 곳) — 결과에서 잡는다. 개발은 500, 운영은 기록(services/sealedAttrs)
  const send = res.send.bind(res);
  res.send = (body) => {
    if (sealed.leaks(body) && sealed.onLeak(`${req.method} ${String(req.originalUrl || '').split('?')[0]}`)) {
      res.status(500);
      return send(JSON.stringify({ success: false, message: 'sealed_value_in_response' }));
    }
    return send(body);
  };
  next();
}

module.exports = { errorLocaleMiddleware, translateKo, localizeBody, wantsEnglish, TABLE };
