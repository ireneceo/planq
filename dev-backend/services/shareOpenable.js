// services/shareOpenable.js — 공개 공유 링크가 **지금 열리는가** 를 판정하는 단일 술어.
//
//   왜 한 곳인가: 카드(채팅에 붙은 자료)는 "열어보기" 를 그릴지 말지 정해야 하고,
//   공개 라우트는 실제로 열지 말지 정해야 한다. **두 판정이 갈리면 화면이 거짓말한다** —
//   "열어보기" 를 눌렀는데 만료 페이지가 뜬다.
//
//   실제로 갈려 있었다 (2026-09-02 Fable 실증):
//     · `share_expires_at` 과거  → 카드 state=ok / 공개 API 410
//     · post `status='draft'`    → 카드 state=ok / 공개 API 404
//   카드 쪽이 `deleted_at`·`security_level`·토큰 유무만 보고 나머지를 안 봤다.
//
//   그래서 **양쪽이 이 함수를 부른다.** 주석으로 "같은 술어" 라고 쓰면 다음 사람이 확인하지
//   않는다 (memory feedback_comment_lies_predicate_drifts) — 같은 함수를 부르게 한다.
//
//   ★ 보안등급 — 2026-12-01 부터 **여기서 본다**(Irene «기밀은 팀 밖 어디에도 안 나감» · docs/CONFIDENTIAL_TIGHTEN_DESIGN.md §6).
//     옛 전제는 «등급을 올리면 토큰을 끊으니 열 때는 안 봐도 된다» 였는데, 끊지 않고 등급이 바뀌는 길이 있었다
//     (상속·옮기기 승계·스크립트·수동 수정). 등급 칸이 있는 종류는 칸을 안 읽었으면 닫는다(fail-closed —
//     attributes 로 좁혀 읽는 호출부는 security_level 을 같이 읽는다). 서명 링크(/sign/:token)는 이 함수를 쓰지 않는다(서명은 막지 않음).

const { isDriveLink } = require('./fileOrigin');

/**
 * 자원 종류별 "발행/유효" 규칙.
 *
 * 여기 없는 종류(task·file·kb_document)는 **공개 라우트를 읽어 확인한 결과** 토큰·만료·비밀번호
 * 외에 추가 조건이 없다 (2026-09-02 전수 확인: `tasks.js:2548` · `files.js:151`(deleted_at) ·
 * `kb.js:1612`(paranoid)). 새 공개 라우트를 만들면 **여기부터 확인**할 것 —
 * 조건을 라우트에만 두면 카드가 "열어보기" 를 그려 놓고 404 가 뜬다.
 */
const OPEN_RULES = {
  // 초안·비공개 글은 공개 라우트가 404 를 낸다 (`routes/posts.js` where status:'published')
  post: (e) => (e.status !== 'published' ? 'not_published' : null),
  // 발행 전(draft)·취소된 청구서는 공개 결제 페이지가 404 (`routes/invoices.js:132`)
  invoice: (e) => (e.status === 'draft' || e.status === 'canceled' ? 'not_issued' : null),
  // #104 방어심층 — 개인(L1)·팀 비공개(L2)로 전환됐거나 레거시 토큰이 남은 일정은 공개 미제공.
  //   이 규칙이 여기 없어서 카드가 L1 일정에 "열어보기" 를 그리고 누르면 404 였다
  //   (Fable 실증 2026-09-02: vlevel=L1 → 카드 ok / 공개 404).
  calendar_event: (e) => (e.vlevel === 'L1' || e.vlevel === 'L2' || e.visibility === 'personal'
    ? 'not_published' : null),
};

/**
 * @param {string} kind  'post' | 'invoice' | 'file' | 'task' | 'kb_document' | 'calendar_event'
 * @param {object|null} entity
 * @returns {null|'missing'|'deleted'|'no_token'|'expired'|'security_blocked'|'not_published'|'not_issued'}
 *   null 이면 **열린다**. 그 외는 왜 못 여는지.
 */
const LEVELED = new Set(['post', 'file', 'kb_document', 'document', 'task']);
function shareOpenReason(kind, entity) {
  if (!entity) return 'missing';
  if (entity.deleted_at) return 'deleted';
  if (!entity.share_token) return 'no_token';
  if (entity.share_expires_at && new Date(entity.share_expires_at) < new Date()) return 'expired';
  if (LEVELED.has(kind)) {
    if (entity.security_level === undefined) return 'security_blocked';   // 칸을 안 읽었으면 닫는다
    if (require('./securityLevel').blocksExternalShare(entity)) return 'security_blocked';
  }
  const rule = OPEN_RULES[kind];
  return rule ? rule(entity) : null;
}

/**
 * 공개 링크에 **실어도 되는 파일**인가 — 외부 공개(L4)로 표시된 파일만.
 *   문서 공유(목록·다운로드)와 업무 공유가 **이 함수 하나**를 쓴다. 전에는 posts.js 두 곳에
 *   같은 식이 따로 적혀 있었다(한쪽만 고치면 목록과 다운로드가 갈라진다).
 *   ★ 판정은 원본 File 인스턴스로 한다 — 직렬화본은 vlevel 을 빼서 "전부 비공개" 로 읽힌다.
 */
function isPublicFile(f) {
  if (!f) return false;
  // 휴지통에 넣은 파일은 어느 공개 문으로도 나가지 않는다(2026-11-25 — L4 인 채 지운 첨부가 공개 문서 링크로 이름·내려받기가 남았다)
  if (f.deleted_at || f.purged_at) return false;
  if (isDriveLink(f)) return false;   // 드라이브 원본 연결은 어느 공개 문으로도 나가지 않는다
  // 보안등급(internal·confidential)은 L4 여도 밖으로 내보내지 않는다 — L4 인 채로 등급만 올린 파일이
  //   문서·업무 공개 첨부로 무인증 다운로드되던 구멍(2026-09-27 점검).
  if (f.security_level && f.security_level !== 'general') return false;
  return f.vlevel === 'L4' || (!f.vlevel && f.visibility === 'L4');
}

/**
 * 폴더 공유 링크(#469)에서 이 파일이 **빠지는 이유** — null 이면 실린다. 발급자 기준
 * (Fable 설계 판정 1 + 정정 2026-10-29, docs/FOLDER_SHARE_DESIGN.md §4).
 *   'drive_link'   — 드라이브 원본 연결(바이트가 PlanQ 것이 아니다).
 *   'confidential' — 보안등급 internal·confidential(규칙 4).
 *   'private'      — L1(나만 보기). 발급자 본인 것도 빠진다: «나만 보기는 owner/admin 에게도 닫힌다»(10-09 D2) 보다
 *                    살아 있는 공개 링크가 넓어지면 안 된다 — 뒤에 L3→L1 로 좁혀도 링크에서 계속 보이게 된다.
 *   'targeted'     — L2 중 **지정 멤버**(target_member_ids 있음). 사람이 일부러 좁힌 값이다 — 발급자가 그 목록에 있어도 빠진다.
 *                    L2 중 **프로젝트 한정**(project_id 있음 ∧ 지정 멤버 없음)은 프로젝트 폴더 업로드의 기본값이라 실린다
 *                    (그 프로젝트 고객은 이미 canDownloadFile 로 같은 파일을 받는다 — 고객 화면보다 넓어지지 않는다).
 *                    프로젝트도 지정 멤버도 없는 L2 는 볼 사람이 정해지지 않은 값이라 같이 뺀다.
 *   'no_access'    — 발급자가 지금 못 읽는다 — 단건 파일 공유 발급과 **같은 함수**(`canAccessFileByLevel`, 규칙 1).
 *   ★ 위 `isPublicFile`(L4 만)과 폭이 다른 것은 의도다 — 그쪽은 문서·업무에 «딸려 가는» 첨부이고,
 *     폴더 링크는 파일이 곧 내용이라 단건 파일 공유와 같은 선(L3)이 맞다. 두 술어를 섞지 않는다.
 *   NULL 범위는 `fileListWhereByLevel` 이 멤버 전원에게 보이므로 L3 로 본다.
 */
async function folderLinkExcludeReason(f, issuerScope) {
  if (!f || f.deleted_at) return 'no_access';
  if (isDriveLink(f)) return 'drive_link';
  if (f.security_level && f.security_level !== 'general') return 'confidential';
  const lv = f.vlevel || f.visibility || null;
  if (lv === 'L1') return 'private';
  if (lv === 'L2') {
    const targets = Array.isArray(f.target_member_ids) ? f.target_member_ids : [];
    if (targets.length > 0 || !f.project_id) return 'targeted';
  }
  // 발급자의 **원래 권한**만 — 열람 요청 승인은 읽기 전용이라 남에게 내보내는 근거가 못 된다(access_scope.canShareFile)
  const { canShareFile } = require('../middleware/access_scope');
  return (await canShareFile(issuerScope, issuerScope.userId, f)) ? null : 'no_access';
}
async function isFolderLinkFile(f, issuerScope) {
  return (await folderLinkExcludeReason(f, issuerScope)) === null;
}

/**
 * 공개 링크의 **워크스페이스가 살아 있는가** — router.param('token') 에 거는 문 (2026-10-09 보안점검).
 *
 *   왜: 워크스페이스가 지워져도(계정 탈퇴 → 혼자 쓰던 워크스페이스 삭제) 그 안의 공유 링크가 계속 열렸다.
 *   로그인 경로는 middleware/auth 의 workspaceAliveCheck 가 막지만 공개 경로는 인증을 안 탄다.
 *   토큰을 지우지 않고 **열 때 보는** 이유: 탈퇴는 30일 안에 되돌릴 수 있다 — 되돌리면 링크도 돌아와야 한다.
 *   router.param 이라 그 라우터의 :token 하위 주소(PDF·다운로드·첨부·결제)가 전부 같은 문을 지난다.
 *
 * @param {Array<[Model, string]>} sources  [모델, 토큰 칼럼] — 먼저 찾은 행의 business_id 로 판정
 */
function workspaceAliveParam(sources) {
  return async (req, res, next, token) => {
    try {
      const t = String(token || '').trim();
      if (!t) return next();
      for (const [Model, col] of sources) {
        const row = await require('./sealedAttrs').findByToken(Model, col, t, { attributes: ['business_id'] });
        if (!row) continue;
        if (!row.business_id) return next();
        const { Business } = require('../models');
        const alive = await Business.findOne({ where: { id: row.business_id, deleted_at: null }, attributes: ['id'] });
        if (!alive) return res.status(404).json({ success: false, message: 'not_found' });
        return next();
      }
      return next();   // 못 찾으면 라우트가 원래대로 404 를 낸다
    } catch (e) { return next(e); }
  };
}

module.exports = { OPEN_RULES, shareOpenReason, isPublicFile, isFolderLinkFile, folderLinkExcludeReason, workspaceAliveParam };
