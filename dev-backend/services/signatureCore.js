const crypto = require('crypto');
// signatureCore — 서명/확인이 **함께 쓰는 판정·발송 조각**의 단일 원천.
//
// 왜 갈라졌나: #239(문서 외부 확인)로 라우트가 늘면서 routes/signatures.js 가 803줄이 되어
// god-file 래칫에 걸렸다. 절단면은 "서명 전용 로직"과 "서명·확인 공용 조각"의 경계다.
// 공용 조각을 여기 두면 routes/signatures.js(서명)와 routes/signature_confirm.js(확인)가
// **같은 판정을 두 벌로 갖지 않는다** — 이 저장소가 반복해서 당한 실패 계열이다.
const rateLimit = require('express-rate-limit');
const { ipKeyGenerator } = require('express-rate-limit');
const { SignatureRequest, PostAttachment, File, Post, Document, Project, Business, BusinessMember } = require('../models');
const { errorResponse } = require('../middleware/errorHandler');

async function loadByToken(token) {
  if (!token || typeof token !== 'string' || token.length !== 64) return null;
  return require('./sealedAttrs').findByToken(SignatureRequest, 'token', token);
}

// 운영 #239 — 확인(confirm) 공개 액션용 limiter. 서명 OTP 와 같은 키(token+IP)·같은 창.
const confirmLimiter = rateLimit({
  windowMs: 5 * 60_000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `${req.params.token || ''}:${ipKeyGenerator(req.ip)}`,
  message: { success: false, message: 'rate_limit_confirm' },
});

// 킬스위치 — 사고 시 코드 배포 없이 끌 수 있어야 한다(공개 무인증 표면).
const docConfirmEnabled = () => String(process.env.FEATURE_DOC_CONFIRM || 'on').toLowerCase() !== 'off';

// kind 가드 — **양방향**이다.
//   서명 라우트(/otp,/verify,/sign,/reject)에 confirm row 가 들어오면 안 되고,
//   확인 라우트(/confirm,/comment)에 sign row 가 들어와도 안 된다.
//   옛 행은 DEFAULT 'sign' 이므로 기존 플로우는 무변화.
function assertKind(sr, expected, res) {
  const k = sr.kind || 'sign';
  if (k !== expected) { errorResponse(res, 'wrong_kind', 400); return false; }
  return true;
}

// 만료 판정 **단일 원천**.
// `status='expired'` 문자열은 GET(열람) 시점에 마킹된다 — 즉 **GET 을 거치지 않으면 영영 안 붙는다.**
// 그래서 status 만 보는 라우트는 만료 토큰에 바로 POST 하면 통과한다(Fable 실측: 만료된 확인 토큰이
// 200 confirmed 로 처리됨). 공개 무인증 표면에서 만료는 유일한 회수 수단이라 이게 뚫리면 회수가 무력해진다.
// → **문자열과 날짜를 항상 함께** 본다. 만료 검사가 필요한 곳은 전부 이 함수를 쓴다(공식 2벌 금지).
function isExpiredNow(sr) {
  if (!sr) return false;
  if (sr.status === 'expired') return true;
  return !!(sr.expires_at && new Date(sr.expires_at) < new Date());
}

// 워크스페이스 멤버에 진행 알림.
// ★ 두 번째 인자는 **일어난 사건**이지 `sr.kind`(sign|confirm)가 아니다. 이름이 겹쳐 혼동한 전례가 있어
//   `event` 로 부른다. #239 로 confirmed/commented 가 추가됐는데 문구가 2분기(signed/rejected)뿐이라
//   **확인했는데 "서명 거절됨" 이 발송되던** 오보를 Fable 이 실측으로 잡았다.
//   사건을 늘리면 이 표도 같이 늘린다 — 표에 없는 사건은 아래에서 발송 자체를 중단한다(거짓 문구 금지).
// 사건별 문구 — 받는 사람의 언어로(2026-10-22 Fable N1). 제목만 바뀌던 옛 표는 ko 고정이라 영어 사용자에게 한국어가 갔다.
//   'revised' = 받는 쪽 «수정 요청»(rejected + rejected_kind='revise'). 'rejected' = «서명 안 함»(decline·옛 행).
const SIGNATURE_EVENT_COPY = {
  signed: { ko: ['서명 완료', '님이 서명을 완료했습니다.'], en: ['Signed', ' signed the document.'] },
  rejected: { ko: ['서명 거절됨', '님이 서명을 거절했습니다.'], en: ['Signature declined', ' declined to sign.'] },
  revised: { ko: ['수정 요청 받음', '님이 문서 수정을 요청했습니다.'], en: ['Revision requested', ' requested changes to the document.'] },
  confirmed: { ko: ['문서 확인 완료', '님이 문서를 확인했습니다.'], en: ['Document confirmed', ' confirmed the document.'] },
  commented: { ko: ['문서 의견 등록', '님이 문서에 의견을 남겼습니다.'], en: ['Comment on document', ' left a comment on the document.'] },
};
/** 거절 행의 사건 이름 — 수정 요청이면 'revised'. 알림·확인 필요가 같은 판정을 쓴다 */
function rejectEventOf(sr) { return sr && sr.rejected_kind === 'revise' ? 'revised' : 'rejected'; }
/** 사유 첫 줄 80자 — 알림 본문 둘째 줄(D10). 없으면 null */
function reasonLine(reason) {
  const first = String(reason || '').split(/\r?\n/).map((x) => x.trim()).find(Boolean);
  if (!first) return null;
  return first.length > 80 ? `${first.slice(0, 80)}…` : first;
}
// ★ D9(2026-10-22) — 옛 코드는 요청자를 «자기 행동» 이라며 빼서, 서명을 보낸 본인이 수정 요청·거절·서명 완료를 못 받았다
//   (dev 실측: 7명 중 요청자 0건). 행동한 사람은 받는 쪽이다. 뺄 사람은 «앱 안에서 직접 서명한 우리 멤버» 하나뿐 —
//   호출부가 opts.excludeUserId 로 넘긴다.
async function notifyWorkspaceMembersOnSignature(sr, event, signerName, opts = {}) {
  const copy = SIGNATURE_EVENT_COPY[event];
  // 모르는 사건에 아무 문구나 붙이지 않는다. 틀린 알림은 알림 없음보다 나쁘다.
  if (!copy) { console.warn('[notify signature] 미정의 event:', event); return; }
  const { Business, Post } = require('../models');
  // ★ routes/ 에서 옮겨온 코드다. 상대경로가 그대로면 services/ 기준으로 어긋난다.
  //   호출부가 fire-and-forget(.catch)라 이 실패는 200 뒤에 조용히 묻힌다 — 실제로 그렇게 묻혔다.
  const { notifyMany } = require('../routes/notifications');
  const biz = await Business.findByPk(sr.business_id, { attributes: ['name', 'brand_name'] });
  const wsName = biz?.brand_name || biz?.name || null;
  let entityTitle = '';
  if (sr.entity_type === 'post') {
    const p = await Post.findByPk(sr.entity_id, { attributes: ['title'] });
    entityTitle = p?.title || '';
  }
  // ★ 2026-10-23 — 받는 사람은 «관련자 + 관리자» 이고 문서를 읽을 수 있는 사람만(services/notifyAudience 한 곳).
  //   옛 코드는 활성 멤버 전원이었다(Irene: "그냥 멤버인데 알림이 온대" — 읽을 수 없는 문서 제목까지 갔다).
  const userIds = await require('./notifyAudience').signatureAudience(sr);
  if (!userIds.length) return;
  const who = signerName || sr.signer_email;
  const reason = (event === 'rejected' || event === 'revised') ? reasonLine(sr.rejected_reason) : null;
  const L = (lang) => (lang === 'en' ? copy.en : copy.ko);
  const body = (lang) => {
    const en = lang === 'en';
    const lines = [en ? `${who}${L(lang)[1]}` : `${who} ${L(lang)[1]}`];
    if (reason) lines.push(`${en ? 'Reason' : '사유'}: ${reason}`);
    if (entityTitle) lines.push(`${en ? 'Document' : '문서'}: ${entityTitle}`);
    return lines.join('\n');
  };
  // ★ 2026-10-15 — 옛 링크 `/posts/:id`·`/docs/:id` 는 **화면에 없는 주소**였다(누르면 홈으로 튕김, dev 428건 전부).
  //   정본은 services/notification_link.js 의 post 매핑(`/docs?post=`). 옛 행은 프론트 normalizeLink 가 옮겨 읽는다.
  const link = sr.entity_type === 'post' ? `/docs?post=${sr.entity_id}` : '/docs';
  await notifyMany({
    userIds, businessId: sr.business_id, eventKind: 'signature',
    title: (lang) => L(lang)[0], body, link, ctaLabel: (lang) => (lang === 'en' ? 'Open' : '확인하기'),
    workspaceName: wsName, excludeUserId: opts.excludeUserId || null,
  });
}


// 보내는 쪽(우리 멤버) 서명자에게 **앱 알림** (2026-10-15).
//   요청 라우트는 이 칸에 메일을 건너뛰기만 하고 다른 알림이 없어 확인필요에만 뜨고 종·푸시는 0 이었다
//   (Irene: "받은 서명에 알림이 안나오는 것 같아"). 받는 사람은 그 칸에 박힌 본인(signer_user_id) 하나뿐 —
//   요청한 본인이면 이미 아는 일이라 건너뛴다. 메일 채널은 끈다(앱 안에서 서명한다 — 서명 링크를 메일로 내보내지 않는 기존 결정 그대로).
function notifyUsSigners(rows, { post, docTitle, senderName, business, actorUserId }) {
  const { notify } = require('../routes/notifications');
  const en = (lang) => lang === 'en';
  for (const row of rows) {
    if (row.party !== 'us' || !row.signer_user_id || row.signer_user_id === actorUserId) continue;
    const isConfirm = row.kind === 'confirm';
    notify({
      userId: row.signer_user_id, businessId: post.business_id, eventKind: 'signature',
      // 받는 사람의 언어로 — notify 가 함수에 수신자 언어를 넘긴다(feedbackRespond 와 같은 방식)
      title: (lang) => (en(lang) ? (isConfirm ? 'Document confirmation requested' : 'Signature requested')
        : (isConfirm ? '문서 확인 요청' : '서명 요청')),
      body: (lang) => (en(lang)
        ? `${senderName ? `${senderName} requested ` : 'Requested '}${isConfirm ? 'your confirmation' : 'your signature'}.\nDocument: ${docTitle}`
        : `${senderName ? `${senderName} 님이 ` : ''}${isConfirm ? '문서 확인을 요청했습니다.' : '서명을 요청했습니다.'}\n문서: ${docTitle}`),
      link: `/sign/${row.token}`,
      ctaLabel: (lang) => (en(lang) ? (isConfirm ? 'Confirm' : 'Sign') : (isConfirm ? '확인하기' : '서명하기')),
      workspaceName: business?.brand_name || business?.name || null,
      // 5분 뒤 «안 읽은 알림» 재알림 메일도 끈다 — 안 끄면 그 메일이 서명 링크를 싣는다(Fable 2026-10-15 비차단 지적)
      actorUserId, skipChannels: ['email'], suppressEscalation: true,
    }).catch((e) => console.warn('[signature] us 서명자 알림 실패', e?.message));
  }
}


// ── 서명 잠금 · 대상 동결 (2026-08-27 추가) ──────────────────────────
// 정책(Fable 설계 게이트): **서명 요청이 살아 있는 동안 본문·제목·별첨을 잠근다.**
//   - 술어: kind='sign' 이면서 status 가 pending/sent/viewed/signed 중 하나.
//     완료(signed)만 막으면 부족하다 — 서명자는 **동결분**을 보고 서명하는데 그 사이 원본이 바뀌면
//     워크스페이스 사본과 서명본이 갈라진 상태가 일상이 된다. fail-closed 로 간다.
//   - 진행 중 문서를 고쳐야 하면 요청을 취소(DELETE /signatures/:id)하면 잠금이 풀린다.
//   - 확인 요청(kind='confirm')은 잠그지 않는다. 서명이 아니다.
//   - 여태 routes/posts.js 에는 SignatureRequest 참조가 **한 건도 없었다** — 자동저장이 서명된
//     계약서를 조용히 덮어쓸 수 있었다(운영 첫 실사용 직전 발견).

// 살아 있는 서명 요청 — 잠금과 공개 범위 바닥이 **같은 집합**을 쓴다(canceled·rejected·superseded·expired 만 남으면 풀린다).
const SIGNATURE_ACTIVE_STATUSES = ['pending', 'sent', 'viewed', 'signed'];

/** 이 post 가 서명으로 잠겼는가 (완료된 서명이 1건이라도 있는가) */
async function isPostSignatureLocked(postId, opts = {}) {
  const { Op } = require('sequelize');
  const n = await SignatureRequest.count({
    where: {
      entity_type: 'post', entity_id: Number(postId), kind: 'sign',
      status: { [Op.in]: SIGNATURE_ACTIVE_STATUSES },
    },
    ...(opts.transaction ? { transaction: opts.transaction } : {}),
  });
  return n > 0;
}

// ── 서명 문서의 공개 범위 바닥 (2026-10-23, Fable 설계 DESIGN-CHANGE) ──────────────
//   Irene: «팀 계약인데 나만이라고 공개가 나오는게 맞아? 서명을 회사이름으로 하면 개인이 마음대로 나만으로 하면 안되는 것 같은데.»
//   서명·확인 요청이 살아 있는 문서(party·kind 불문)는 회사 이름으로 나가는 회사 기록이다 → **L1(나만 보기) 금지, 바닥 L2.**
//   L1 이면 우리 쪽 서명자도 문서를 못 열고, 설정 › 서명 관리에서 대표에게 «비공개 문서» 로 가려진다.
//   · 보낼 때: 막지 않고 같은 트랜잭션에서 L2 로 올린다(raisePostToSignatureFloor). 소속(project_id)은 그대로 —
//     프로젝트 문서 = 프로젝트 멤버(+그 프로젝트 고객) / 프로젝트 없음 = 특정 멤버(작성자 ∪ 우리 쪽 서명자, owner/admin 은 L2 를 다 본다).
//   · 보낸 뒤: L1 로 좁히기는 누구도 못 한다(작성자·owner·admin·platform_admin 모두 409 signature_visibility_floor).
//   · 판정은 이 함수 하나 — 보내기·PUT /posts/:id/visibility·PUT /posts/:id vlevel·GET 상세·옛 행 스크립트가 같이 쓴다.
async function signatureVisibilityFloor(post, opts = {}) {
  const { Op } = require('sequelize');
  const rows = await SignatureRequest.findAll({
    where: { entity_type: 'post', entity_id: Number(post.id), status: { [Op.in]: SIGNATURE_ACTIVE_STATUSES } },
    attributes: ['party', 'signer_user_id'],
    ...(opts.transaction ? { transaction: opts.transaction } : {}),
  });
  if (rows.length === 0) return { floor: null, audience: null, requiredTargetIds: [], activeCount: 0 };
  const ids = new Set([Number(post.author_id)].filter(Boolean));
  for (const r of rows) if (r.party === 'us' && r.signer_user_id) ids.add(Number(r.signer_user_id));
  return { floor: 'L2', audience: post.project_id ? 'project' : 'members', requiredTargetIds: [...ids], activeCount: rows.length };
}

/** 바닥 아래로 내리는가 — 지금 바닥은 L2 하나라 L1 만 아래다. */
function belowSignatureFloor(level, floor) { return !!floor && level === 'L1'; }

/**
 * 보내기 직후(같은 트랜잭션) — 바닥 아래면 L2 로 올리고, 프로젝트 없는 L2 «특정 멤버» 문서면 우리 쪽 서명자를 명단에 합친다.
 * 돌려주는 값: 올렸으면 { from, to, audience } (감사·응답용), 아니면 null.
 */
async function raisePostToSignatureFloor(post, opts = {}) {
  const f = await signatureVisibilityFloor(post, opts);
  if (!f.floor) return null;
  const from = post.vlevel || null;
  const patch = {};
  if (belowSignatureFloor(post.vlevel, f.floor)) patch.vlevel = 'L2';
  const level = patch.vlevel || post.vlevel;
  const cur = Array.isArray(post.target_member_ids) ? post.target_member_ids.map(Number) : [];
  // 프로젝트 문서라도 명단이 있으면 명단이 청중이다 — 우리 쪽 서명자가 빠지면 자기 서명할 문서를 못 연다.
  if (level === 'L2' && (!post.project_id || cur.length > 0)) {
    // 옛 L2(명단 없음 = 워크스페이스 전체)는 이미 더 넓다 — 명단을 새로 만들어 좁히지 않는다.
    if (patch.vlevel || cur.length > 0) {
      const merged = [...new Set([...cur, ...f.requiredTargetIds])];
      if (merged.length !== cur.length) patch.target_member_ids = merged;
    }
  }
  if (Object.keys(patch).length === 0) return null;
  // silent — 본문 저장이 아니다(공개 범위 라우트와 같은 이유: 편집 중인 사람의 낙관적 잠금을 건드리지 않는다).
  await post.update(patch, { silent: true, ...(opts.transaction ? { transaction: opts.transaction } : {}) });
  return patch.vlevel ? { from, to: patch.vlevel, audience: f.audience } : null;
}

/**
 * 문서 L2 «특정 멤버» 명단 — 프로젝트 문서도 된다(명단이 있으면 명단이 이긴다 — access_scope.postLevelAllows · 2027-01-02).
 *   2026-10-23 전엔 공개 범위 창이 «특정 멤버» 를 내놓고 서버가 project_id_required 400 으로 거절했다.
 *   이 워크스페이스 멤버 이상(내보낸 사람·고객·AI 제외)만 · 서명 바닥이면 작성자·우리 쪽 서명자를 합친다(거절하지 않음).
 *   돌려주는 값: 명단 배열, 잘못된 id 가 있으면 null.
 */
async function planPostL2Members(post, rawIds) {
  const ids = [...new Set((rawIds || []).map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 200);
  if (ids.length === 0) return null;
  const n = await BusinessMember.count({ where: { business_id: post.business_id, user_id: ids, role: ['owner', 'admin', 'member'] } });
  if (n !== ids.length) return null;
  const f = await signatureVisibilityFloor(post);
  return [...new Set([...ids, ...f.requiredTargetIds])];
}

/** 좁히기 가드 — 바닥 아래면 409 를 응답하고 true(호출부는 즉시 return). */
async function blockIfBelowSignatureFloor(res, post, level) {
  if (level !== 'L1') return false;
  const f = await signatureVisibilityFloor(post);
  if (!belowSignatureFloor(level, f.floor)) return false;
  res.status(409).json({
    success: false, code: 'signature_visibility_floor', floor: f.floor, active_requests: f.activeCount,
    message: 'signature_visibility_floor',
  });
  return true;
}

/**
 * 라우트 가드 — 잠겨 있으면 409 를 응답하고 true 를 돌려준다(호출부는 즉시 return).
 * 409 를 쓰는 이유: 권한 문제(403)가 아니라 **문서 상태**의 문제다.
 */
async function blockIfSigned(res, postId, opts = {}) {
  if (!(await isPostSignatureLocked(postId, opts))) return false;
  res.status(409).json({
    success: false,
    code: 'post_locked_by_signature',
    // 2026-10-22 — 받는 쪽 서명 전이면 [고쳐서 다시 보내기](services/signatureRound) 로 풀 수 있다. 화면은 i18n autosave.signatureLocked 를 쓴다
    message: '서명 요청을 보낸 문서라 고칠 수 없습니다. 받는 분이 아직 서명하지 않았으면 서명 진행에서 [고쳐서 다시 보내기] 를 누르세요. 이미 서명받았다면 문서를 복사해 새로 보내 주세요.',
  });
  return true;
}

function parseMaybeJson(v) {
  if (v == null) return null;
  if (typeof v !== 'string') return v;
  try { return JSON.parse(v); } catch { return null; }
}

// ── 서명 요청과 함께 «밖으로 나가는 것» — 판정 한 곳 (2026-10-05) ──
//   요청 동결(buildEntitySnapshot)·요청 창 미리보기(GET /posts/:id/signature-scope)·서명자 화면이 같은 결과를 쓴다.
//   - 첨부 파일: 보안등급 internal·confidential 은 보내지 않는다(CLAUDE.md 공유 규칙 4 — 밖으로 나가는 모든 문).
//   - 연결 문서(«관련 문서», 양방향): **요청자가 읽을 수 있는 것만** 목록에 오른다(못 보는 문서는 제목도 정보다).
//     보안등급이 general 이 아니면 목록에는 «보내지 않음» 으로만 남는다. 보내는 것은 본문을 그 시점으로 동결한다.
//   user 가 없으면(서명 시점 해시 대조) 연결 문서는 계산하지 않는다 — 그 경로는 content_hash 만 쓴다.
const { isDriveLink } = require('./fileOrigin');
async function planOutboundScope(post, { user = null, transaction = null } = {}) {
  const tx = transaction ? { transaction } : {};
  const rows = await PostAttachment.findAll({
    where: { post_id: post.id },
    include: [{ model: File, as: 'file' }],
    order: [['sort_order', 'ASC']],
    ...tx,
  });
  const files = rows.filter((a) => a.file && !a.file.deleted_at).map((a) => {
    const lv = a.file.security_level || 'general';
    return {
      file_id: a.file_id,
      name: a.file.file_name || null,
      size: a.file.file_size || null,
      mime: a.file.mime_type || null,
      content_hash: a.file.content_hash || null,
      security_level: lv,
      included: lv === 'general' && !isDriveLink(a.file),
      ...(isDriveLink(a.file) ? { drive_link: true } : {}),
    };
  });
  const docs = [];
  if (user) {
    const { canReadPost } = require('../routes/posts');
    const ids = await require('./postLinks').effectiveLinkIds(post);
    const linked = ids.length ? await Post.findAll({ where: { id: ids, business_id: post.business_id }, ...tx }) : [];
    const byId = new Map(linked.map((p) => [p.id, p]));
    for (const id of ids) {
      const lp = byId.get(id);
      if (!lp || !(await canReadPost(user, lp))) continue;
      const lv = lp.security_level || 'general';
      docs.push({ post: lp, post_id: lp.id, title: lp.title || '', security_level: lv, included: lv === 'general' });
    }
  }
  return { files, docs };
}

async function buildEntitySnapshot(entityType, entity, t, opts = {}) {
  const raw = entityType === 'post'
    ? (typeof entity.content_json === 'string' ? entity.content_json : JSON.stringify(entity.content_json ?? null))
    : JSON.stringify(entity.content ?? entity.content_json ?? null);
  const title = String(entity.title || '');
  // ★ 해시 공식은 여기 한 곳에서만 계산한다. 같은 값의 공식이 두 벌이 되면 이미 갈라진 것이고,
  //   해시는 한 번 바꾸면 **기존 행과 영영 비교 불가**가 된다. 제목까지 포함한다 — 계약서 제목
  //   ("…ver.01")은 서명 대상의 일부다.
  const content_hash = crypto.createHash('sha256').update(`${title}\n${String(raw || '')}`).digest('hex');
  let attachments_snapshot = [];
  if (entityType === 'post') {
    // 무엇이 나가는지는 planOutboundScope 한 곳이 정한다. 파일 행 모양은 옛 요청과 같다(kind 없음 = 파일).
    //   연결 문서는 kind:'post' 행 — 제목·본문을 지금 값으로 동결한다(이후 원본이 바뀌어도 서명 대상은 불변).
    const scope = await planOutboundScope(entity, { user: opts.user || null, transaction: t || null });
    // 드라이브 «원본 연결» 첨부가 있으면 새 요청을 만들지 않는다 — 서명 대상은 그 시점 그대로 남아야 한다(user 있음 = 요청 만들기)
    if (opts.user && scope.files.some((f) => f.drive_link)) throw Object.assign(new Error('drive_link_not_allowed'), { statusCode: 400, code: 'drive_link_not_allowed' });
    attachments_snapshot = [
      ...scope.files.filter((f) => f.included).map((f) => ({
        file_id: f.file_id, name: f.name, size: f.size, mime: f.mime, content_hash: f.content_hash,
      })),
      ...scope.docs.filter((d) => d.included).map((d) => {
        const body = typeof d.post.content_json === 'string' ? d.post.content_json : JSON.stringify(d.post.content_json ?? null);
        return {
          kind: 'post', post_id: d.post_id, title: d.title, content_snapshot: body,
          content_hash: crypto.createHash('sha256').update(`${d.title}\n${String(body || '')}`).digest('hex'),
        };
      }),
    ];
  }
  return { title_snapshot: title, content_snapshot: raw, content_hash, attachments_snapshot, snapshot_at: new Date() };
}


// ─── 공개 서명 경로 공유 헬퍼 (routes/signatures.js 에서 이관 — god-file 분리) ───
async function loadEntity(entity_type, entity_id) {
  // 서명 페이지에 프로젝트 컨텍스트 노출 — post 의 연결된 프로젝트(있으면) 같이 fetch
  if (entity_type === 'post') {
    return await Post.findByPk(entity_id, {
      include: [{ model: Project, attributes: ['id', 'name'], required: false }],
    });
  }
  if (entity_type === 'document') return await Document.findByPk(entity_id);
  return null;
}

async function maybeUpdateEntityStatus(/* entity_type, entity_id, business_id, t */) {
  // no-op (의도)
}

// ─── 서명 멤버 라우트의 문서 술어 (0-C C-1) ───
//   멤버 라우트는 워크스페이스 멤버만이 아니라 **그 문서를 읽을/고칠 수 있는가** 를 본다. 새 술어를 만들지 않는다 —
//   본문 조회(services/postAccess.canReadPost)·편집(services/postAccess.canEditPost)과 같은 함수. 라우트는 지연 require(순환 회피).
function canReadPostFn() { return require('./postAccess').canReadPost; }
function canEditPostFn() { return require('./postAccess').canEditPost; }
/** sr → 그 문서. entity_type 이 'post' 가 아니면 null(옛 Document 서명은 멤버 라우트에서 404). */
async function postOfRequest(sr) { return sr.entity_type === 'post' ? Post.findByPk(sr.entity_id) : null; }
/** 취소·재발송 — 판정은 services/signatureList.canManageRows 한 곳(회차 닫기도 같은 함수, 2026-10-23 Fable).
 *  요청자 ∨ 문서를 고칠 수 있는 사람 ∨ (owner/admin ∧ 그 문서를 읽을 수 있음). */
async function canManageRequest(req, sr) {
  const post = await postOfRequest(sr);
  return require('./signatureList').canManageRows(req.user, post, [sr]);
}

/** 같은 워크스페이스 멤버(또는 소유자·플랫폼 관리자). 서명 멤버 라우트들이 같이 쓴다 —
 *  2026-10-16 signatures.js 에서 옮겼다(이미지 라우트 분리 · 판정은 그대로). */
async function assertMember(userId, businessId, isPlatformAdmin) {
  if (isPlatformAdmin) return true;
  const bm = await BusinessMember.findOne({ where: { user_id: userId, business_id: businessId } });
  if (bm) return true;
  const biz = await Business.findOne({ where: { id: businessId, owner_id: userId } });
  return !!biz;
}

module.exports = {
  assertMember,
  canReadPostFn, canEditPostFn, postOfRequest, canManageRequest,
  isPostSignatureLocked, blockIfSigned, SIGNATURE_ACTIVE_STATUSES,
  signatureVisibilityFloor, belowSignatureFloor, raisePostToSignatureFloor, blockIfBelowSignatureFloor, planPostL2Members, parseMaybeJson, buildEntitySnapshot, planOutboundScope, loadEntity, maybeUpdateEntityStatus,
  loadByToken, confirmLimiter, docConfirmEnabled, assertKind,
  isExpiredNow, SIGNATURE_EVENT_COPY, notifyWorkspaceMembersOnSignature, notifyUsSigners, rejectEventOf, reasonLine,
};
