// 알림 prefs 라우트 (Phase E4)
// GET /api/notifications/prefs — 내 워크스페이스의 prefs 매트릭스 (없으면 기본 ON)
// PUT /api/notifications/prefs — 매트릭스 업데이트 (off 만 row 생성)
// 알림 발송 시점에 isAllowed(userId, businessId, eventKind, channel) 로 차단 검사

const express = require('express');
const router = express.Router();
const { NotificationPref } = require('../models');
const { authenticateToken } = require('../middleware/auth');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const prefsSvc = require('../services/notificationPrefs');

// ★ 목록은 모델 한 곳(NotificationPref.EVENT_KINDS — DB ENUM 과 같은 배열)이다 (2026-10-08 0-H).
//   여기 따로 두었더니 `leave`·`survey` 가 빠져 PUT /prefs 가 거절 = 끌 수 없는 알림이었다.
//   (옛 목록의 «sale 이 빠져 설정 화면이 통째로 크래시» 2026-09-14 도 같은 두 벌 결함이었다.)
const EVENT_KINDS = NotificationPref.EVENT_KINDS;
const CHANNELS = prefsSvc.CHANNELS; // 사이클 J4 — push 채널 추가 (목록은 services/notificationPrefs 한 곳)

// GET /api/notifications/prefs?business_id=X
router.get('/prefs', authenticateToken, async (req, res, next) => {
  try {
    const businessId = req.query.business_id ? Number(req.query.business_id) : null;
    // business_id 미지정 = 전역(platform-wide, NULL row 만) — 사용자 cross-workspace 매트릭스 mix 방지
    const matrix = await prefsSvc.buildMatrix(req.user.id, businessId);
    return successResponse(res, { matrix, unsupported: prefsSvc.unsupportedMap(), business_id: businessId });
  } catch (err) { next(err); }
});

// PUT /api/notifications/prefs — body: { business_id?, event_kind, channel, enabled }
router.put('/prefs', authenticateToken, async (req, res, next) => {
  try {
    const businessId = req.body?.business_id ? Number(req.body.business_id) : null;
    const eventKind = String(req.body?.event_kind || '');
    const channel = String(req.body?.channel || '');
    const enabled = !!req.body?.enabled;
    if (!EVENT_KINDS.includes(eventKind)) return errorResponse(res, 'invalid_event_kind', 400);
    if (!CHANNELS.includes(channel)) return errorResponse(res, 'invalid_channel', 400);
    if (!prefsSvc.kindSupportsChannel(eventKind, channel)) return errorResponse(res, 'channel_not_supported', 400);   // 매일 아침 요약 = 종·푸시만
    const optErr = await prefsSvc.optInWriteError(req.user.id, eventKind, channel, enabled); if (optErr) return errorResponse(res, optErr.code, optErr.status); // 메신저(§11 B1)

    const [row] = await NotificationPref.findOrCreate({
      where: {
        user_id: req.user.id,
        business_id: businessId,
        event_kind: eventKind,
        channel,
      },
      defaults: { enabled },
    });
    if (row.enabled !== enabled) await row.update({ enabled });
    return successResponse(res, { event_kind: eventKind, channel, enabled, business_id: businessId });
  } catch (err) { next(err); }
});

// PUT /prefs/bulk { business_id?, channel, enabled } — 한 채널(열)을 전 종류에 (services/notificationPrefs)
// audit-exempt: 본인 알림 수신 설정(한 칸 PUT /prefs 와 같은 수준) — 타인·워크스페이스 데이터 변경 아님
router.put('/prefs/bulk', authenticateToken, async (req, res, next) => {
  try {
    const businessId = req.body?.business_id ? Number(req.body.business_id) : null;
    const channel = String(req.body?.channel || ''), enabled = !!req.body?.enabled;
    if (!CHANNELS.includes(channel)) return errorResponse(res, 'invalid_channel', 400);
    const optErr = await prefsSvc.optInWriteError(req.user.id, null, channel, enabled); if (optErr) return errorResponse(res, optErr.code, optErr.status);
    const matrix = await prefsSvc.setChannelForAll(req.user.id, businessId, channel, enabled);
    return successResponse(res, { channel, enabled, matrix, unsupported: prefsSvc.unsupportedMap(), business_id: businessId });
  } catch (err) { next(err); }
});
// 알림 발송 시점 helper — false 면 차단 · 메신저 채널은 «행 없으면 켜짐» 이 아님(isOptedIn)
async function isAllowed(userId, businessId, eventKind, channel) {
  if (!prefsSvc.kindSupportsChannel(eventKind, channel)) return false;   // 그 종류에 없는 칸(매일 아침 요약 메일 등) — 이중 잠금
  if (prefsSvc.isOptInChannel(channel)) return !!(await prefsSvc.isOptedIn(userId, businessId, eventKind, channel));
  try {
    const row = await NotificationPref.findOne({
      where: {
        user_id: userId,
        business_id: businessId || null,
        event_kind: eventKind,
        channel,
      },
    });
    if (!row) return true; // 기본 ON
    return !!row.enabled;
  } catch { return true; }
}

router.isAllowed = isAllowed;

// 사이클 J4 — 통합 알림 헬퍼
//   notify({ userId, businessId, eventKind, title, body, link, ctaLabel, workspaceName })
//     - inbox: TodoList 가 별도 fetch (별도 처리 X)
//     - email: isAllowed('email') 통과 시 sendNotificationEmail
//     - push:  isAllowed('push')  통과 시 web push
//
// 외부 client (NotificationPref 가 없는 사람) 메일 발송은 매트릭스와 무관 —
//   전용 helper (sendInvoiceEmail / sendSignatureRequestEmail / sendPostShareEmail) 사용.
//
// 시스템 메일 (인증 OTP, 비밀번호 재설정) 도 매트릭스 무관 —
//   전용 helper (sendVerificationCodeEmail / sendSignatureOtpEmail) 사용.
// 운영 #281 — `titleSpec: { feature, action, subject }` 을 주면 제목 규약
//   (`Q Mail · 답변 필요 · 홍길동`)으로 **수신자 언어에 맞춰** 여기서 만든다.
//   왜 여기인가: notifyMany 는 여러 명에게 같은 제목을 보내므로 호출부에서는 수신자별 언어를
//   맞출 수 없다. notifyMany 가 notify 를 1인씩 부르므로 이 지점이 유일한 공통 착지점이다.
//   ★ title 은 notifications.title 에 문자열로 박제되고 push payload 로 그대로 나간다 —
//     프론트 t() 로는 번역할 수 없어서 발송 시점 해석이 유일한 방법이다.
//   titleSpec 없이 title 만 주는 옛 호출부는 그대로 동작한다(점진 전환).
/**
 * @param {'internal_only'|'excerpt'|undefined} previewPolicy
 *   ★ 2026-09-17 (#407) — **사람이 쓴 자유 텍스트는 우리 울타리 밖으로 내보내지 않는다.**
 *
 *   Irene: *"채팅에서 비번과 같은 중요내용 보내면 어떻게 보안처리 해?
 *            절대 공유되서 문제되는 일 없게 개발된 거 맞아? 확인하고 말해줘."*
 *   확인 결과 **아니었다**(운영 실측): 채팅 본문 140자가
 *     ① 알림 행(DB) ② **푸시 payload → Apple/Google 서버** ③ **알림 메일 HTML 본문·프리헤더**
 *   로 그대로 나갔다. 운영 푸시 5,422건 발송 · 알림 행 1,795건이 본문을 보관 중이었다.
 *   잠금화면 미리보기로도 보인다.
 *
 *   `previewPolicy: 'internal_only'` 를 주면 **인앱(알림 목록)에만** 본문을 남기고
 *   메일·푸시에는 «무슨 일이 있었는지» 만 보낸다. 제목·링크는 그대로라 도달성은 안 떨어진다.
 *   ★ 이것은 «가리기» 가 아니라 **경로를 좁히는 것**이다 — 우리 DB 의 평문 저장은 별건이다.
 */
async function notify({ userId, businessId, eventKind, title, titleSpec, body, link, ctaLabel, workspaceName, tag, actorUserId, entityType, entityId, ioApp, skipChannels, previewPolicy, suppressEscalation, urgent, ignoreMute, bypassQuiet, emailExtra }) {
  if (!userId || !eventKind) return { inbox: false, email: false, push: false };
  // ★ 삭제된 워크스페이스로는 아무것도 발송하지 않는다 (Fable 중요 — 중앙 fan-out 무검사).
  //   여기 한 곳이 알림·메일·푸시의 공통 착지점이라, 여기서 막으면 발송 계열이 전부 닫힌다.
  //   businessId 가 없는 플랫폼 알림(가입·문의 등)은 대상이 아니므로 통과.
  if (businessId) {
    try {
      const { Business } = require('../models');
      const alive = await Business.findOne({ where: { id: businessId, deleted_at: null }, attributes: ['id'] });
      if (!alive) return { inbox: false, email: false, push: false, skipped: 'workspace_deleted' };
    } catch (e) { console.warn('[notify workspace check]', e.message); }
    // ★ 받는 사람이 **지금** 그 워크스페이스 사람인가 (2026-10-22 Fable 조직 0단계 차단 2).
    //   업무 사건 수신자는 request_by_user_id || created_by 라, 나간 멤버가 만든 업무의 상태 변경·댓글·컨펌 알림
    //   (제목 포함)이 그 사람 인박스·푸시·메일로 계속 갔다(dev 실측: 해제 멤버에게 간 알림 138건).
    //   활성 멤버(removed_at NULL) 또는 계정이 붙은 고객(보관 아님)만 통과 — 확인 실패도 막는다(fail-closed).
    // ★ 고객에게 가는 업무 알림은 그 업무를 지금 열 수 있을 때만(2026-12-25 D98) — 문이 열 곳이 넘어 여기 한 곳에서. 직원은 안 탄다.
    const refused = await require('../services/notifyRecipient').refuse(userId, businessId, { entityType, entityId, link });
    if (refused) return { inbox: false, email: false, push: false, skipped: refused };
  }
  const results = { inbox: false, email: false, push: false };
  // #259 — 게스트 그림자 계정에는 **어느 채널로도 보내지 않는다.**
  //   메일만 막았더니 in-app Notification row 가 영영 미읽음으로 쌓이고,
  //   미읽음 에스컬레이션 cron 이 그걸 집어 메일을 시도해 skipped 로그만 남았다(Fable 실측).
  //   게스트에게 가는 알림은 별도 경로(대화 알림 메일 · Client.invite_email)가 담당한다.
  try {
    const { User: _U } = require('../models');
    const _u = await _U.findByPk(userId, { attributes: ['is_guest'] });
    if (_u && _u.is_guest) return { inbox: false, email: false, push: false, skipped: 'guest_shadow_account' };
    // (Fable 관찰) 바로 뒤 email 분기가 같은 행을 PK 로 또 읽는다 — fan-out 당 쿼리 1건.
    //   지금은 7ms 라 미룬다. 합치려면 두 곳이 같은 attributes 를 쓰게 해야 하는데,
    //   그 김에 email 분기의 조건이 바뀌면 여기와 갈라진다 — 별건으로 다룬다.
  } catch { /* 조회 실패로 알림 전체를 막지 않는다 */ }
  // ★ 대화방 알림 끄기 (2026-11-13 · docs/QTALK_MUTE_DESIGN.md §3-3 · Fable DESIGN-READY) — 이 사람이 끈 방의
  //   **보통 메시지**(eventKind 'message')는 어느 채널로도 보내지 않는다. 알림 행이 안 생기므로 5분 뒤 재알림 메일도 없다.
  //   @멘션·담당 배정은 'mention' 이라 그대로 온다. 게스트 계정 요청처럼 처리할 일은 호출부가 ignoreMute 로 통과시킨다.
  //   entityType 은 호출부마다 대소문자가 달라(guest 쪽 'Conversation') 소문자로 맞춘다.
  //   조회 실패는 **보낸다** — 끄기는 편의 기능이고, 실패로 알림을 삼키는 쪽이 더 나쁘다.
  if (eventKind === 'message' && !ignoreMute && entityId && String(entityType || '').toLowerCase() === 'conversation') {
    try {
      const [own] = await require('../services/convParticipants').ownRows(userId, [Number(entityId)], ['muted_at']);
      if (own && own.muted_at) return { inbox: false, email: false, push: false, skipped: 'conv_muted' };
    } catch (e) { console.warn('[notify conv mute]', e.message); }
  }
  // 수신자 언어는 한 번만 읽고 제목·본문·버튼이 같이 쓴다.
  //   `body`/`ctaLabel` 을 **함수**로 주면 언어를 받아 만든다 — notifyMany 로 여러 명에게 보낼 때
  //   각자의 언어로 나간다(문자열로 주면 종전대로 그대로 쓴다, 옛 호출부 무변경).
  //   Fable 게이트 2026-09-05: 일정 알림 본문 "1일 전"·버튼 "일정 보기" 가 수신자 언어와 무관하게
  //   한국어로 나갔다 — 제목만 현지화되어 한 알림 안에서 언어가 섞였다.
  let _lang = null;
  const langOf = async () => {
    if (_lang === null) {
      try { _lang = await require('../services/notifyTitle').recipientLang(userId); }
      catch { _lang = 'ko'; }
    }
    return _lang;
  };
  // 제목도 같은 규칙 — 피드백 회신처럼 titleSpec 표에 없는 알림이 영어 사용자에게 한국어 제목으로 갔다(#457 운영 실측).
  if (typeof title === 'function') title = title(await langOf());
  if (typeof body === 'function') body = body(await langOf());
  if (typeof ctaLabel === 'function') ctaLabel = ctaLabel(await langOf());

  // 울타리 밖(메일·푸시)으로 나갈 본문.
  //   · 기본        — 그대로
  //   · internal_only — 중립 문구 (본문은 우리 울타리 안에만)
  //   · excerpt     — **앞 40자만** (2026-09-20)
  //
  // ★ 2026-09-20 (Irene: *"채팅은 바로 내용을 알려야지 … 모바일에서는 메시지를 확인하라고 나오고
  //   내용 안나와."* → 셋 중 «앞 40자만» 을 골랐다 — *"보통 3번 아니야?"*) —
  //   #407 은 «비밀번호 한 줄이 Apple/Google 푸시 서버와 잠금화면에 평문으로 남는다» 는 이유로
  //   채팅 본문을 통째로 가렸다. 그 걱정은 **긴 내용·붙여넣은 값**에 대한 것이고,
  //   «누가 무슨 얘기인지» 까지 가리면 알림이 쓸모를 잃는다. 앞 40자는 그 둘의 가운데다.
  //   ★ 줄바꿈을 공백으로 눕힌다 — 잠금화면은 한 줄이라 개행이 있으면 뒷부분이 통째로 안 보인다.
  let outsideBody = body;
  if (previewPolicy === 'internal_only' || previewPolicy === 'excerpt') {
    outsideBody = require('../services/outsidePreview').outsideBodyFor(body, previewPolicy, await langOf());
  }
  if (titleSpec && titleSpec.feature && titleSpec.action) {
    try {
      const { buildTitle, FEATURES, ACTIONS } = require('../services/notifyTitle');
      // ★ buildTitle 은 미지 feature/action 에 **throw 하지 않고 빈 문자열**을 돌려준다.
      //   그대로 대입하면 오타 하나로 제목 없는 알림이 조용히 나간다(catch 로는 못 잡는다).
      //   그래서 ① 표에 있는지 먼저 확인하고 ② 결과가 비면 기존 title 을 지키고 ③ 오타를 로그로 드러낸다.
      if (!FEATURES[titleSpec.feature] || !ACTIONS[titleSpec.action]) {
        // ★ 둘 중 하나만 미등록이어도 대입하지 않는다. feature 만 맞으면 buildTitle 이
        //   `Q Task · 대상` 처럼 **행위 라벨이 빠진 열화 제목**을 돌려주는데, 비어 있지 않아서
        //   `if (built)` 가드는 이걸 통과시킨다 — 폴백 title 이 열화본에 덮인다(Fable 실측).
        //   비었는지가 아니라 **키가 등록됐는지**로 판정해야 폴백 보장이 성립한다.
        console.warn('[notify titleSpec] 미등록 키 — services/notifyTitle.js 표에 추가할 것:',
          titleSpec.feature, titleSpec.action, '→ 기존 title 유지');
      } else {
        const built = buildTitle({ ...titleSpec, lang: await langOf() });
        if (built && built.trim()) title = built;
      }
    } catch (e) { console.warn('[notify titleSpec]', e.message); }   // 실패해도 기존 title 로 진행
  }
  // #203 — 호출자가 특정 채널만 끌 수 있다(사용자 설정과 별개). 메일 알림은 '확인 권장' 을
  //   이메일로 보내지 않는다 — 하루 수십 건이 메일함으로 되돌아오면 그게 스팸이다.
  const skip = new Set(Array.isArray(skipChannels) ? skipChannels : []);

  // Cue AI 팀원(is_ai)은 사람이 아니므로 어떤 채널도 알림 대상이 아니다.
  // Cue 는 합성 주소(cue+{businessId}@system.planq.kr)라 email 발송 시 바운스
  // ("Address not found") + 발신평판 훼손 → 태스크 배정·채팅 참여로 notify 가 호출돼도 skip.
  try {
    const { User } = require('../models');
    const target = await User.findByPk(userId, { attributes: ['is_ai'] });
    if (target?.is_ai) return results;
  } catch { /* 조회 실패 시 정상 흐름 유지 (기존 채널 로직이 개별 가드) */ }

  // N+63 — inbox 채널 실 처리 (알림 feed, Activity Feed). 옛 hardcoded true → 실 Notification.create.
  // NotificationPref event_kind × channel='inbox' 토글로 사용자가 받을 종류 선택 (기본 ON).
  // socket emit 'notification:new' → 좌측 사이드바 종 모양 즉시 +1.
  // N+73 — link 자동 생성 (호출자가 link 미전달 시 entity_type+entity_id 매핑)
  // N+74-D — 호출자가 절대 URL 전달 시 path 로 정규화 (옛 코드의 'https://planq.kr/...' 차단)
  const { buildLink, normalizeLink, withWorkspace } = require('../services/notification_link');
  const normalizedFromCaller = normalizeLink(link);
  const resolvedLink = normalizedFromCaller || buildLink({ entity_type: entityType, entity_id: entityId, event_kind: eventKind });
  if (businessId) { const hid = await require('../services/notifyMenuGate').menuSkip(userId, businessId, resolvedLink); if (hid) return hid; }   // ★ 그 화면 메뉴가 숨김인 멤버에겐 안 보냄(2026-10-23)
  // 앱 안 알림 행 번호 — 푸시에도 싣는다. 데스크탑에서 PlanQ 창을 보고 있으면 앱 안 카드가 이미 같은 알림을
  //   띄웠으므로 sw.js 가 이 번호로 창에 물어 OS 알림을 한 번 더 띄우지 않는다(2026-10-21 «긴급 알림이 두 번»).
  // ★ 근무 시간 맞춤 알림 (2026-12-11 · docs/WORK_HOURS_NOTIFY_DESIGN.md §3-1) — 받는 사람이 «근무 시간에만» 을 켰고 지금 근무 밖이면
  //   알림 행(종)은 만들되 푸시·메일은 잡아 둔다(held_at). 근무 시작에 services/notifyWorkHoursRelease 가 묶어서 한 번 알린다.
  //   통과: 긴급(urgent) · 내 일정 시작(bypassQuiet 'reminder') · 결제·구독·체험 · 잠금 안내(bypassQuiet 'always'). 판정 오류는 보내는 쪽.
  const wh = await require('../services/notifyWorkHours').gate({ userId, businessId, eventKind, urgent, bypassQuiet });
  const heldMail = wh.held && !skip.has('email') && await isAllowed(userId, businessId, eventKind, 'email');
  let inboxRowId = null;
  if (await isAllowed(userId, businessId, eventKind, 'inbox')) {
    try {
      const { Notification } = require('../models');
      const row = await Notification.create({
        user_id: userId,
        business_id: businessId || null,
        event_kind: eventKind,
        title: title || '(no title)',
        body: body || null,
        link: resolvedLink,
        cta_label: ctaLabel || null,
        actor_user_id: actorUserId || null,
        entity_type: entityType || null,
        entity_id: entityId || null,
        // ★ 정책을 **행에 적는다** (Fable 13차 차단1). 이 행을 나중에 읽는 쪽
        //   (미읽음 에스컬레이션 크론)이 종류를 추측하지 않고 이 값을 따른다.
        // ★ ENUM('default','internal_only') — 운영 ENUM 을 늘리지 않는다. 인앱 화면은 이 칸을 안 읽는다
        //   (인앱엔 원문이 그대로 보인다). 읽는 곳은 재알림 메일 크론 하나뿐이다.
        // ★ excerpt 도 «원문을 밖으로 내보내지 않는다» 로 저장한다 — 이 칸을 읽는 곳(unreadEscalationCron 의
        //   재알림 메일)이 'default' 를 보면 본문 140자를 통째로 싣는다. 업무 댓글은 kind 가 'task' 라
        //   FREE_TEXT_KINDS 로도 안 걸러진다(2026-10-05 댓글 미리보기 전환 때 실측).
        preview_policy: (previewPolicy === 'internal_only' || previewPolicy === 'excerpt') ? 'internal_only' : 'default',
        // ★ 미읽음 재알림 메일을 처음부터 끈다(2026-10-15 초대 인앱 알림 — Fable 판정).
        //   `skipChannels:['email']` 는 지금 보내는 메일만 끈다 — 5분 뒤 unreadEscalationCron 은 이 행을 보고
        //   메일을 **또** 보낸다(초대 메일이 따로 나가는 알림이면 두 통). 크론은 이 칸이 비어 있는 행만 집는다.
        //   skipChannels 의 뜻은 바꾸지 않는다 — 채팅 안전망이 «지금 메일 끄고 나중에 재알림» 에 기댄다.
        email_escalated_at: suppressEscalation ? new Date() : null,
        // 잡힌 행은 메신저로 다시 보내지 않는다(근무 시작에 메신저가 쏟아지지 않게 만들 때 못 박는다 — 설계 §1-3)
        messenger_escalated_at: (suppressEscalation || wh.held) ? new Date() : null,
        ...(wh.held ? { held_at: new Date(), held_mail: heldMail } : {}),
        ...(wh.pass ? { offhours_pass: wh.pass } : {}),
      });
      results.inbox = !!row.id;
      inboxRowId = row.id || null;
      // N+73 — multi-device sync. socket emit 에 full row 포함 (옛: { id, kind } 만).
      //   Toaster 가 받으면 notification_id 까지 알아 닫기 시 mark-read 호출 가능.
      //   Dropdown 은 refresh API 호출로 갱신 — 이 payload 도 옵티미스틱 prepend 에 사용 가능.
      try {
        const io = ioApp || global.__planqIo || null;
        if (io) io.to(`user:${userId}`).emit('notification:new', {
          id: row.id,
          event_kind: eventKind,
          title: row.title,
          body: row.body,
          link: row.link,
          entity_type: row.entity_type,
          entity_id: row.entity_id,
          business_id: row.business_id,
          created_at: row.createdAt || row.created_at,
          // 긴급 업무요청(services/urgentTaskNotify) — 앱 안 토스트가 빨간 띠로 강조한다. 행에는 칸이 없다(소켓 신호만).
          ...(urgent ? { urgent: true } : {}),
          // 근무 밖이라 잡아 둔 알림 — 앱 안 카드·소리·데스크탑 OS 알림을 띄우지 않는다(종 숫자는 그대로 오른다)
          ...(wh.held ? { quiet: true } : {}),
        });
      } catch { /* socket emit 실패해도 row 는 저장됨 */ }
    } catch (e) {
      console.error('[notify inbox]', e.message);
    }
  }

  // 근무 밖 — 메일·푸시 건너뜀(푸시 켠 사람은 PushLog «건너뜀» 한 줄) · services/notifyWorkHours.finishHeld
  if (wh.held) return require('../services/notifyWorkHours').finishHeld({ results, userId, businessId, eventKind, title, skip, isAllowed });

  // email 채널
  if (!skip.has('email') && await isAllowed(userId, businessId, eventKind, 'email')) {
    try {
      const { User } = require('../models');
      const user = await User.findByPk(userId, { attributes: ['email', 'is_guest', 'language'] });
      // ★ #259 — **게스트 그림자 계정에는 메일을 보내지 않는다.**
      //   그림자 주소(guest+cN@guest.planq.kr)는 실재하지 않는다. 그리로 보내면 전부 반송되고
      //   발신 평판이 깎인다. 게스트에게 가는 알림은 별도 경로(대화 알림 메일)가
      //   Client.invite_email 로 **링크를 실어** 보낸다 — 여기서 흉내내면 링크 없는 메일이 나간다.
      //   그리고 그 메일에 내부 메모 미리보기가 실리면 그게 곧 유출이다. 두 방향 다 막는다.
      if (user?.is_guest) {
        results.email = { skipped: 'guest_shadow_account' };
      } else if (user?.email) {
        const { sendNotificationEmail } = require('../services/emailService');
        results.email = await sendNotificationEmail({
          to: user.email,
          // 메일함에는 모든 워크스페이스 알림이 온다 — 링크에 워크스페이스를 싣는다(notification_link.withWorkspace)
          // emailExtra(lang) — 메일에만 붙는 줄(예: 일정 초대의 화상 회의 주소 · 잠금화면·푸시에는 싣지 않는다).
          title, body: (typeof emailExtra === 'function' && emailExtra(user.language)) ? `${outsideBody || ''}\n${emailExtra(user.language)}` : outsideBody,
          link: require('../services/notification_link').withWorkspace(link, businessId), ctaLabel, workspaceName,
          businessId, eventKind, recipientUserId: userId, lang: user.language,
        });
      }
    } catch (e) {
      console.error('[notify email]', e.message);
    }
  }

  // push 채널 — tag 로 OS 알림 그룹핑 (같은 대화방 연속 메시지는 마지막 것으로 대체)
  if (!skip.has('push') && await isAllowed(userId, businessId, eventKind, 'push')) {
    // 같은 사람이 다른 기기에서 **이 대화방을 보고 있으면** 채팅 푸시는 생략한다(Fable 행 15).
    //   인앱 행·소켓 알림은 위에서 이미 갔다 — 보고 있는 기기는 그것으로 안다. 생략도 PushLog 에 남긴다.
    const ioSrv = (ioApp && typeof ioApp.get === 'function' && ioApp.get('io')) || global.__planqIo || null;
    if (entityType === 'conversation' && (eventKind === 'message' || eventKind === 'mention')
        && require('../services/presence').isViewingConversation(ioSrv, userId, entityId)) {
      try {
        const { PushLog } = require('../models');
        await PushLog.create({ user_id: userId, status: 'skipped', error_message: 'viewer_active', category: eventKind, payload_title: title || null });
      } catch { /* 기록 실패해도 생략은 유지 */ }
      results.push = { sent: 0, skipped: 'viewer_active' };
      return results;
    }
    try {
      const { sendPushToUser } = require('../services/push_service');
      // badge — 인박스(확인 필요) + 채팅 unread 합산. frontend useGlobalBadge 와 동일 정의.
      // 모든 알림 위치(dock 뱃지·사이드바·인박스 페이지) 가 이 합산값으로 통일.
      // 실패해도 push 는 발송 (badge 는 활성 클라이언트가 정확하게 덮어씀).
      let badge;
      try {
        if (businessId) {
          const chatUnread = await require('../services/chatBadge').chatUnreadForBadge(userId, businessId);   // 목록과 같은 술어
          // 2. 인박스 total — /api/dashboard/todo 와 같은 정의 (cross-workspace 합산)
          //    여기선 single biz 컨텍스트라 그 biz 의 인박스 항목만 fetch.
          let inboxTotal = 0;
          try {
            // dashboard 의 todo endpoint 호출 — 같은 backend 라 localhost loopback.
            // **timeout 1.5s 강제** — hang 시 push 발송 전체가 지연되던 회귀 차단.
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), 1500);
            try {
              const fetchRes = await fetch(`http://localhost:${process.env.PORT || 3003}/api/dashboard/todo?business_id=${businessId}`, {
                signal: controller.signal,
                headers: { Authorization: `Bearer ${require('jsonwebtoken').sign({id:userId,email:'sys@planq',platform_role:'business_member'}, process.env.JWT_SECRET, {expiresIn:'10s'})}` }
              });
              const j = await fetchRes.json();
              if (j.success) inboxTotal = Number(j.data?.total || 0);
            } finally {
              clearTimeout(timer);
            }
          } catch (e) { /* timeout / fetch 실패 — chatUnread 만 사용 */ }
          badge = chatUnread + inboxTotal;
        }
      } catch { /* badge 계산 실패해도 push 자체는 보냄 */ }
      const r = await sendPushToUser(userId, {
        title: title || 'PlanQ',
        body: outsideBody || '',
        // N+73 — inbox 채널과 같은 link (호출자 미전달 시 buildLink 적용됨)
        //   + 워크스페이스(?ws=) — 한 기기에 모든 워크스페이스 알림이 온다. 누르면 그 워크스페이스로 먼저 전환(2026-10-13)
        link: withWorkspace(resolvedLink, businessId),
        tag: tag || `${eventKind}:${userId}`,
        ...(badge !== undefined ? { badge } : {}),
        // 긴급 — sw.js(닫을 때까지 남김)·APNs(time-sensitive)·FCM(최고 우선순위)이 이 값을 읽는다
        ...(urgent ? { urgent: true } : {}),
        ...(inboxRowId ? { notification_id: inboxRowId } : {}),
      });
      results.push = r;
    } catch (e) {
      console.error('[notify push]', e.message);
    }
  }
  return results;
}

// 멀티 수신자용 (워크스페이스 멤버 N 명에게 한 번에)
async function notifyMany({ userIds, businessId, eventKind, title, titleSpec, body, link, ctaLabel, workspaceName, excludeUserId, tag, actorUserId, entityType, entityId, ioApp, skipChannels, previewPolicy, suppressEscalation, urgent, ignoreMute, bypassQuiet, emailExtra }) {
  const filtered = (userIds || []).filter((id) => id && id !== excludeUserId);
  const results = await Promise.all(
    filtered.map((uid) => notify({ userId: uid, businessId, eventKind, title, titleSpec, body, link, ctaLabel, workspaceName, tag, actorUserId, entityType, entityId, ioApp, skipChannels, previewPolicy, suppressEscalation, urgent, ignoreMute, bypassQuiet, emailExtra }))
  );
  return results;
}

// ─────────────────────────────────────────────
// N+63 — 인앱 알림 feed 라우트 (Notification 테이블)
// ─────────────────────────────────────────────

// 범위 판정(현재 워크스페이스 + 플랫폼 공지) — services/notificationScope 한 함수(세 라우트 공용)
const { notificationScope } = require('../services/notificationScope');
const scopeError = (res, status) => errorResponse(res, status === 403 ? 'forbidden' : 'invalid business_id', status);

// GET /api/notifications?business_id=X&unread_only=true&limit=20&before=ISO
router.get('/', authenticateToken, async (req, res, next) => {
  try {
    const { Notification, User } = require('../models');
    const limit = Math.min(Number(req.query.limit) || 30, 100);
    const sc = await notificationScope(req);
    if (sc.status) return scopeError(res, sc.status);
    const where = sc.where;
    if (String(req.query.unread_only) === 'true') where.read_at = null;
    if (req.query.before) {
      const d = new Date(req.query.before);
      if (!isNaN(d.getTime())) where.created_at = { [require('sequelize').Op.lt]: d };
    }
    const rows = await Notification.findAll({
      where,
      include: [{ model: User, as: 'actor', attributes: ['id', 'name', 'name_localized'], required: false }],
      order: [['created_at', 'DESC']],
      limit,
    });
    const out = rows.map(r => r.toJSON());
    await require('../services/notificationTargets').markGoneTargets(out);
    return successResponse(res, out);
  } catch (err) { next(err); }
});

// GET /api/notifications/unread-count?business_id=X
router.get('/unread-count', authenticateToken, async (req, res, next) => {
  try {
    const { Notification } = require('../models');
    const sc = await notificationScope(req);
    if (sc.status) return scopeError(res, sc.status);
    const n = await Notification.count({ where: { ...sc.where, read_at: null } });
    // 범위 인자가 없으면(관리자 범위·옛 번들) others 를 싣지 않는다 — 가장 좁은 쪽.
    const others = sc.businessId ? await require('../services/notificationOthers').otherWorkspaceUnread(req.user.id, sc.businessId) : undefined;
    return successResponse(res, others ? { count: n, others } : { count: n });
  } catch (err) { next(err); }
});

// audit-exempt: 읽기만 한다 — 휴대폰 알림창에 남은 것 중 이미 읽은 것 고르기(services/notificationTray)
router.post('/tray-check', authenticateToken, require('../services/notificationTray').trayCheck);

// PATCH /api/notifications/:id/read
router.patch('/:id/read', authenticateToken, async (req, res, next) => {
  try {
    const { Notification } = require('../models');
    const row = await Notification.findOne({ where: { id: req.params.id, user_id: req.user.id } });
    if (!row) return errorResponse(res, 'not_found', 404);
    if (!row.read_at) {
      await row.update({ read_at: new Date() });
      // multi-device 동기화 — 다른 디바이스 즉시 -1
      try {
        const io = req.app.get('io');
        if (io) io.to(`user:${req.user.id}`).emit('notification:read', { id: row.id });
      } catch { /* skip */ }
    }
    return successResponse(res, { id: row.id, read_at: row.read_at });
  } catch (err) { next(err); }
});

// POST /api/notifications/read-all?business_id=X — 그 범위(현재 워크스페이스 + 플랫폼 공지)만 읽음
router.post('/read-all', authenticateToken, async (req, res, next) => {
  try {
    const { Notification } = require('../models');
    const sc = await notificationScope(req);
    if (sc.status) return scopeError(res, sc.status);
    const [affected] = await Notification.update(
      { read_at: new Date() },
      { where: { ...sc.where, read_at: null } }
    );
    try {
      // 범위를 싣는다 — 받는 창은 숫자를 0 으로 만들지 않고 자기 범위로 다시 센다(다른 워크스페이스 창을 0 으로 덮지 않게).
      const io = req.app.get('io');
      if (io) io.to(`user:${req.user.id}`).emit('notification:read-all', { business_id: sc.businessId });
    } catch { /* skip */ }
    return successResponse(res, { affected });
  } catch (err) { next(err); }
});

module.exports = router;
module.exports.isAllowed = isAllowed;
module.exports.notify = notify;
module.exports.notifyMany = notifyMany;
