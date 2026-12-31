// 인사이트 글 SNS 게시물 — 상태를 바꾸는 문은 이 파일 하나다 (docs/SNS_PUBLISH_DESIGN.md §2).
//   단계 1 의 전이: draft →(승인) approved → (반자동 채널) [게시함 표시] sent
//                   승인·예약 뒤 본문을 고치면 draft (승인한 것과 나가는 것이 같아야 한다 — Fable 지적 6)
//                   draft/approved/scheduled →(취소) canceled · canceled →(다시 살리기) draft
//   sending·sent·canceled 수정은 409.
//   단계 2(자동 발송, DEMO_VIDEO_DESIGN §21.8 차단 3): approved →(claimForSend · 조건부 UPDATE 1행) sending → markSent | markFailed
//                   sending →(releaseClaim · 파일만 없음) approved · sending 시한 넘김 →(failStale) failed «결과 확인 안 됨».
//   통합 자동 운영(docs/SNS_AUTOPILOT_DESIGN.md §2.3·§3.3·§3.4, 2026-12-12):
//                   sending →(releaseForRetry · 밖에 아무것도 안 생긴 일시 실패) approved + next_attempt_at · failed →(requeueFailed 사람) approved ·
//                   failed →(resolveSent 사람 «올라가 있었다») sent · (유튜브 올리기) 생성 즉시 approved(createYoutubeUpload) · 손 링크 발행 → 취소(cancelYoutubeUpload) ·
//                   올린 뒤 발행 단계(media.yt.publish_state)는 noteFollowUp 한 문(status 불변).
//   매 전이: social_post_logs(게시물 일대기) + writeAudit(관리자 행위, Fable 지적 9) — 같은 트랜잭션.
const { Op } = require('sequelize');
const { sequelize } = require('../../config/database');
const { SocialPost, SocialPostLog } = require('../../models');
const { writeAudit } = require('../auditService');
const { channelOf, isSemi } = require('./channels');

/** 스레드 장면 글(socialScene) 행인가 — 문은 approveScene 하나 */
const isScene = (p) => require('./socialScene').isScene(p);

class TransitionError extends Error {
  constructor(code, status = 409) { super(code); this.code = code; this.status = status; }
}

const EDITABLE = new Set(['draft', 'approved', 'scheduled', 'failed']);
const CANCELABLE = new Set(['draft', 'approved', 'scheduled']);

async function lockPost(id, t) {
  const post = await SocialPost.findByPk(id, { transaction: t, lock: t.LOCK.UPDATE });
  if (!post) throw new TransitionError('not_found', 404);
  return post;
}

async function record(post, { from, to, action, userId, message }, t) {
  await SocialPostLog.create({ post_id: post.id, from_status: from, to_status: to, action, user_id: userId || null, message: message || null }, { transaction: t });
  await writeAudit({
    userId, businessId: null, action: `social.${action}`, targetType: 'social_post', targetId: post.id,
    oldValue: from ? { status: from } : null, newValue: { status: to, provider: post.provider, lang: post.lang || 'ko', article_id: post.article_id, marketing_video_id: post.marketing_video_id || null },
  }, { transaction: t });
}

const LINK_MODES = ['body', 'reply', 'none'];
/** 이 채널이 이 링크 위치를 받는가(SNS_LANG_CAROUSEL §4.6) — reply 는 첫 답글을 달 수 있는 채널만 · instagram 은 본문 링크가 안 눌려 body 불가 */
function linkModeAllowed(provider, mode) {
  if (mode === 'none') return true;
  const ch = channelOf(provider) || {};
  if (mode === 'reply') return !!ch.replyLink;
  if (mode === 'body') return provider !== 'instagram';
  return false;
}

/**
 * 본문·첫 댓글·링크 위치 수정. 승인·예약된 것을 고치면 draft 로 돌아간다.
 *   link: 라우트가 지은 링크 칸 {link_mode, link_url, first_comment}(화면이 보낸 링크를 그대로 쓰지 않는다 — 서버가 짓는다).
 */
async function editContent(id, patch, userId, { link = null } = {}) {
  return sequelize.transaction(async (t) => {
    const post = await lockPost(id, t);
    if (isScene(post)) throw new TransitionError('scene_locked');   // 장면 글 = Irene 최종본 — 원문 파일에서만 바꾼다
    if (!EDITABLE.has(post.status)) throw new TransitionError(`not_editable_${post.status}`);
    const next = {};
    if (typeof patch.body === 'string') next.body = patch.body.slice(0, Math.max(channelOf(post.provider)?.maxChars || 5000, 1) * 2);
    if (patch.first_comment !== undefined) next.first_comment = patch.first_comment == null ? null : String(patch.first_comment).slice(0, 2000);
    if (link) {
      if (!post.link_mode) throw new TransitionError('legacy_link_mode');   // 옛 행은 본문에 링크가 구워져 있다 — 바꾸면 두 번 붙는다
      if (!LINK_MODES.includes(link.link_mode) || !linkModeAllowed(post.provider, link.link_mode)) throw new TransitionError('bad_link_mode', 400);
      if (link.link_mode !== 'none' && !link.link_url) throw new TransitionError('no_link_target', 409);
      Object.assign(next, { link_mode: link.link_mode, link_url: link.link_mode === 'none' ? null : link.link_url, first_comment: link.link_mode === 'reply' ? link.first_comment : null });
    }
    if (!Object.keys(next).length) return post;
    const changed = Object.keys(next).some((k) => (post[k] ?? null) !== (next[k] ?? null));
    if (!changed) return post;
    const from = post.status;
    if (from !== 'draft') Object.assign(next, { status: 'draft', approved_by: null, approved_at: null, scheduled_at: null });
    // 고치면 품질 기록·리듬 자리도 풀린다(SNS_MARKETING_STRATEGY F3-3 — 통과한 지문이 아니다 · 다시 검사·다시 자리)
    Object.assign(next, { attempt_count: 0, next_attempt_at: null, quality: null, scheduled_at: null });
    await post.update(next, { transaction: t });
    await record(post, { from, to: post.status, action: from === 'draft' ? 'edit' : 'edit_unapprove', userId }, t);
    return post;
  });
}

/**
 * 카드 다시 찍기(옛 v1 → v2, SNS_LANG_CAROUSEL §3.1) — draft(승인 전)·failed([다시 보내기] 전)에서만. 상태는 그대로 · 원장 card_rerender.
 */
async function replaceMedia(id, media, userId) {
  return sequelize.transaction(async (t) => {
    const post = await lockPost(id, t);
    // draft(승인 전) · failed([다시 보내기] 전 — card_rerender_needed 로 멈춘 옛 카드 행). 상태는 그대로
    if (post.status !== 'draft' && post.status !== 'failed') throw new TransitionError(`not_draft_${post.status}`);
    await post.update({ media }, { transaction: t });
    await record(post, { from: post.status, to: post.status, action: 'card_rerender', userId }, t);
    return post;
  });
}

/** 영상 게시물 — 승인 순간의 유튜브 id 를 media 에 남긴다(보내기 직전 «같은 영상인가» 재검사, §21.8 차단 3) */
async function withApprovedYoutube(post, youtubeId, t) {
  if (post.kind !== 'video' || !post.marketing_video_id || !post.media || Array.isArray(post.media)) return post.media;
  let yid = youtubeId;
  if (!yid) {
    const { MarketingVideo } = require('../../models');
    const mv = await MarketingVideo.findByPk(post.marketing_video_id, { attributes: ['youtube_video_id'], transaction: t });
    yid = mv ? mv.youtube_video_id : null;
  }
  return { ...post.media, approved_youtube_id: yid || null };
}

async function approve(id, userId) {
  return sequelize.transaction(async (t) => {
    const post = await lockPost(id, t);
    if (isScene(post)) throw new TransitionError('scene_auto');   // 순서·관문이 있는 줄이라 손으로 앞당기지 않는다
    if (post.status !== 'draft') throw new TransitionError(`not_draft_${post.status}`);
    if (!String(post.body || '').trim()) throw new TransitionError('empty_body', 400);
    // 사람이 직접 승인하면 보류(민감 주제·[이번엔 빼기])가 풀린다 — 사람이 본 것이다(SNS_MARKETING_STRATEGY F3-5)
    await post.update({ status: 'approved', approved_by: userId, approved_at: new Date(), supply_hold: null, media: await withApprovedYoutube(post, null, t) }, { transaction: t });
    await record(post, { from: 'draft', to: 'approved', action: 'approve', userId }, t);
    return post;
  });
}

/** 반자동 채널(네이버·카카오) — 사람이 직접 올린 뒤 «게시함» 을 표시한다. external_url 은 선택(우리 쪽 기록). */
async function markPosted(id, userId, externalUrl) {
  return sequelize.transaction(async (t) => {
    const post = await lockPost(id, t);
    // 반자동 채널 · 또는 자동 연결이 없는 영상 게시물(SNS 단계 2 전 · 계정 미연결) — 사람이 직접 올린 것을 표시
    if (!isSemi(post.provider) && !(post.kind === 'video' && !post.account_id)) throw new TransitionError('not_semi_channel', 400);
    if (post.status !== 'approved') throw new TransitionError(`not_approved_${post.status}`);
    let url = null;
    if (externalUrl) {
      try {
        const u = new URL(String(externalUrl));
        if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('proto');
        url = u.toString().slice(0, 500);
      } catch { throw new TransitionError('bad_url', 400); }
    }
    await post.update({ status: 'sent', sent_at: new Date(), external_url: url }, { transaction: t });
    await record(post, { from: 'approved', to: 'sent', action: 'mark_posted', userId, message: url }, t);
    return post;
  });
}

async function cancel(id, userId) {
  return sequelize.transaction(async (t) => {
    const post = await lockPost(id, t);
    if (!CANCELABLE.has(post.status)) throw new TransitionError(`not_cancelable_${post.status}`);
    const from = post.status;
    await post.update({ status: 'canceled', scheduled_at: null }, { transaction: t });
    await record(post, { from, to: 'canceled', action: 'cancel', userId }, t);
    return post;
  });
}

async function restore(id, userId) {
  return sequelize.transaction(async (t) => {
    const post = await lockPost(id, t);
    if (post.status !== 'canceled') throw new TransitionError(`not_canceled_${post.status}`);
    await post.update({ status: 'draft', approved_by: null, approved_at: null }, { transaction: t });
    await record(post, { from: 'canceled', to: 'draft', action: 'restore', userId }, t);
    return post;
  });
}

/** 소재 만들기로 생긴 게시물 — 생성도 원장에 남긴다. */
async function createDrafts(rows, userId) {
  return sequelize.transaction(async (t) => {
    const out = [];
    for (const r of rows) {
      const post = await SocialPost.create({ ...r, status: 'draft', created_by: userId }, { transaction: t });
      await record(post, { from: null, to: 'draft', action: 'create', userId }, t);
      out.push(post);
    }
    return out;
  });
}

// ── 공개 영상(kind=video) — 링크=발행에서 태어난 게시물 (docs/DEMO_VIDEO_DESIGN.md §20.5 · §21.8 차단 3) ──
const YT_HOSTS = new Set(['www.youtube.com', 'youtube.com', 'youtu.be', 'm.youtube.com']);
/** 자동 승인 전 본문 검사 — 비어 있지 않음 · 채널 상한 · URL 은 그 영상 유튜브 주소와 planq.kr 만 (첫 답글 글도 같은 주소 규칙 — SNS_LANG_CAROUSEL §3.5) */
function videoBodyProblem(post, youtubeId) {
  const body = String(post.body || '').trim();
  if (!body) return 'empty_body';
  const max = channelOf(post.provider)?.maxChars || 500;
  if (body.length > max) return 'too_long';
  return urlProblem(body, youtubeId) || (post.first_comment ? urlProblem(String(post.first_comment), youtubeId) : null);
}

function urlProblem(body, youtubeId) {
  for (const m of body.match(/https?:\/\/[^\s)]+/gi) || []) {
    let u; try { u = new URL(m); } catch { return 'bad_url'; }
    if (u.protocol !== 'https:') return 'foreign_url';
    if (u.hostname === 'planq.kr' || u.hostname === 'www.planq.kr') continue;
    if (YT_HOSTS.has(u.hostname) && youtubeId && m.includes(youtubeId)) continue;
    return 'foreign_url';
  }
  // 스킴 없는 주소(evil.com/x)도 채널이 링크로 바꾼다 — planq.kr·유튜브 도메인 말고는 막는다(Fable 완료 검증 비차단 6)
  const bare = body.replace(/https?:\/\/[^\s)]+/gi, ' ').match(/(?:^|[\s(])((?:[a-z0-9-]+\.)+[a-z]{2,})(?=[/\s)]|$)/gi) || [];
  for (const raw of bare) {
    const host = raw.trim().replace(/^\(/, '').toLowerCase();
    if (host === 'planq.kr' || host === 'www.planq.kr' || YT_HOSTS.has(host)) continue;
    return 'foreign_url';
  }
  return null;
}

/**
 * 발행 의사로 승인 — kind=video ∧ marketing_video_id 있는 draft 만. 승인자 = [발행]을 누른 관리자.
 * 본문 검사에 걸리면 draft 그대로 두고 사유를 돌려준다(사람이 [SNS 발송]에서 고친다). t 를 주면 그 트랜잭션 안에서.
 */
async function approveByPublishIntent(id, userId, youtubeId, t) {
  const run = async (tx) => {
    const post = await lockPost(id, tx);
    if (post.kind !== 'video' || !post.marketing_video_id) throw new TransitionError('not_video_post', 400);
    if (post.status !== 'draft') return { ok: false, reason: `not_draft_${post.status}` };
    const why = videoBodyProblem(post, youtubeId);
    if (why) return { ok: false, reason: why };
    await post.update({ status: 'approved', approved_by: userId, approved_at: new Date(), media: await withApprovedYoutube(post, youtubeId, tx) }, { transaction: tx });
    await record(post, { from: 'draft', to: 'approved', action: 'approve_by_link', userId }, tx);
    return { ok: true };
  };
  return t ? run(t) : sequelize.transaction(run);
}

/**
 * 상황판 품질 통과로 자동 승인 — 문은 이것 하나(docs/SNS_MARKETING_STRATEGY.md F3-4).
 *   조건 전부를 행 잠금 안에서 services/content/supplyGate.verdict 로 다시 본다: 자동 승인 켜짐 ∧ 열쇠 살아 있음 ∧ 서버가 다시 계산한 지문 일치 ∧
 *   기계 검사 0 ∧ 민감 검사 ∧ 주소 검사(planq.kr 만) ∧ 주 몫 ∧ 그 자리 준비됨(+ 글이면 공개됨). 승인자 = 없음(approved_by NULL — 사람으로 꾸미지 않는다).
 *   보류 사유가 나오면 supply_hold 를 적고 자리를 비운다(사람이 보고 직접 승인 가능). 기다릴 사유(주 몫)는 자리만 비운다.
 * @returns {{ok:true} | {ok:false, hold?:string, wait?:string, reason?:string}}
 */
async function approveBySupply(id, { now = new Date() } = {}, t) {
  const run = async (tx) => {
    const post = await lockPost(id, tx);
    if (post.status !== 'draft') return { ok: false, reason: `not_draft_${post.status}` };
    const gate = require('../content/supplyGate');
    const v = await gate.verdict(post, { now, requireAutoApprove: true, t: tx });
    if (v.hold) {
      await post.update({ supply_hold: v.hold.slice(0, 60), scheduled_at: null }, { transaction: tx });
      await record(post, { from: 'draft', to: 'draft', action: 'supply_hold', userId: null, message: v.hold }, tx);
      return { ok: false, hold: v.hold };
    }
    if (v.wait) {
      if (post.scheduled_at) await post.update({ scheduled_at: null }, { transaction: tx });
      return { ok: false, wait: v.wait };
    }
    await post.update({ status: 'approved', approved_by: null, approved_at: now, media: await withApprovedYoutube(post, null, tx) }, { transaction: tx });
    await record(post, { from: 'draft', to: 'approved', action: 'approve_by_supply', userId: null, message: `key ${post.quality && post.quality.key_id}` }, tx);
    await writeAudit({ userId: null, businessId: null, action: 'content.approve_by_supply', targetType: 'social_post', targetId: post.id,
      oldValue: { status: 'draft' }, newValue: { status: 'approved', key_id: post.quality && post.quality.key_id, content_sha256: post.quality && post.quality.content_sha256 } }, { transaction: tx });
    return { ok: true };
  };
  return t ? run(t) : sequelize.transaction(run);
}

/** 장면 글 승인 — 문은 이것 하나. 조건 전부 socialScene.verdict 를 잠금 안에서. 기다릴 사유면 아무것도 안 바꾼다(자리 6시간 동안 다시 본다). 승인자 없음(NULL) */
async function approveScene(id, { now = new Date() } = {}) {
  return sequelize.transaction(async (t) => {
    const post = await lockPost(id, t);
    if (!isScene(post) || post.status !== 'draft') return { ok: false, reason: `not_scene_draft_${post.status}` };
    const v = await require('./socialScene').verdict(post, { now, t });
    if (v.hold) {
      await post.update({ supply_hold: v.hold.slice(0, 60), scheduled_at: null }, { transaction: t });
      await record(post, { from: 'draft', to: 'draft', action: 'supply_hold', userId: null, message: v.hold }, t);
    }
    if (!v.ok) return { ok: false, ...v };
    await post.update({ status: 'approved', approved_by: null, approved_at: now }, { transaction: t });
    await record(post, { from: 'draft', to: 'approved', action: 'approve_by_scene', userId: null, message: post.supply_ref }, t);
    return { ok: true };
  });
}

/** 영상 발행 취소·보관 — 그 영상의 draft·approved·scheduled 를 같은 트랜잭션에서 취소(sent 는 그대로) */
async function cancelForVideo(marketingVideoId, userId, t) {
  const posts = await SocialPost.findAll({ where: { marketing_video_id: marketingVideoId, status: [...CANCELABLE] }, transaction: t, lock: t.LOCK.UPDATE });
  for (const post of posts) {
    const from = post.status;
    await post.update({ status: 'canceled', scheduled_at: null }, { transaction: t });
    await record(post, { from, to: 'canceled', action: 'cancel_by_unpublish', userId }, t);
  }
  return posts.length;
}

/** 생성 원장과 같은 기록을 바깥 트랜잭션 안에서(링크=발행) */
async function createDraftsIn(rows, userId, t) {
  const out = [];
  for (const r of rows) {
    const post = await SocialPost.create({ ...r, status: 'draft', created_by: userId }, { transaction: t });
    await record(post, { from: null, to: 'draft', action: 'create', userId }, t);
    out.push(post);
  }
  return out;
}

// ── 단계 2: 자동 발송 전이 (socialSender 만 부른다) ──────────────────────────────

/**
 * approved → sending 점유. 조건부 UPDATE 1행일 때만 true — 동시에 둘이 와도 하나만 이긴다(이중 게시 방지).
 *   account_id 가 비어 있던 게시물은 이때 그 계정으로 묶는다. t 를 주면 그 트랜잭션(GET_LOCK 잡은) 안에서.
 * @param {{userId?:number|null, by:'cron'|'test'}} who
 */
async function claimForSend(id, accountId, who, t, lang) {
  // 언어 자리(SNS_LANG_CAROUSEL §2.4) — 다른 언어 계정이 집으면 0행. lang 을 안 주면 ko(옛 호출부)
  const L = lang === 'en' ? 'en' : 'ko';
  const run = async (tx) => {
    const now = (who && who.now) || new Date();   // 리듬 시험(check-social-cadence)이 흉내 시각을 넘긴다 — 주 상한이 sending_at 으로 센다
    const [n] = await SocialPost.update(
      { status: 'sending', account_id: accountId, sending_at: now, heartbeat_at: now, error_message: null, next_attempt_at: null },
      { where: { id, status: 'approved', lang: L, [Op.or]: [{ account_id: null }, { account_id: accountId }] }, transaction: tx },
    );
    if (n !== 1) return null;
    const post = await SocialPost.findByPk(id, { transaction: tx });
    await record(post, { from: 'approved', to: 'sending', action: who.by === 'test' ? 'claim_test' : 'claim', userId: who.userId || null }, tx);
    return post;
  };
  return t ? run(t) : sequelize.transaction(run);
}

/** sending 중 진행 신호 — 시한 판정이 본다. 2단계 채널의 컨테이너 id 는 원장에 남긴다. */
async function heartbeat(id, { containerId, step } = {}) {
  await SocialPost.update({ heartbeat_at: new Date() }, { where: { id, status: 'sending' } });
  if (containerId) await SocialPostLog.create({ post_id: id, from_status: 'sending', to_status: 'sending', action: 'container', message: `${step || 'container'}:${String(containerId).slice(0, 300)}` });
}

async function finishSending(id, nextIn, { action, message, statusCode }) {
  return sequelize.transaction(async (t) => {
    const post = await lockPost(id, t);
    if (post.status !== 'sending') throw new TransitionError(`not_sending_${post.status}`);
    const next = typeof nextIn === 'function' ? nextIn(post) : nextIn;
    await post.update(next, { transaction: t });
    await SocialPostLog.create({ post_id: post.id, from_status: 'sending', to_status: post.status, action, status_code: statusCode || null, message: message ? String(message).slice(0, 500) : null, user_id: null }, { transaction: t });
    await writeAudit({
      userId: null, businessId: null, action: `social.${action}`, targetType: 'social_post', targetId: post.id,
      oldValue: { status: 'sending' }, newValue: { status: post.status, provider: post.provider, account_id: post.account_id, external_post_id: post.external_post_id || null, error: next.error_message || null },
    }, { transaction: t });
    return post;
  });
}

/**
 * sending → sent. mediaCount = 실제로 나간 카드 장수(캐러셀 N · 단독 대체 1 — §3.4).
 *   link_mode='reply' ∧ 첫 답글 글이 있으면 같은 트랜잭션에서 reply_state='pending'(§3.5 — 답글은 따로 나가는 외부 발송).
 */
function markSent(id, { external_post_id, external_url }, { mediaCount = null } = {}) {
  let url = null;
  try { if (external_url) { const u = new URL(String(external_url)); if (u.protocol === 'https:') url = u.toString().slice(0, 500); } } catch { url = null; }
  return finishSending(id, (post) => ({
    status: 'sent', sent_at: new Date(), external_post_id: String(external_post_id).slice(0, 200), external_url: url, error_message: null, next_attempt_at: null,
    sent_media_count: mediaCount,
    ...(post.link_mode === 'reply' && String(post.first_comment || '').trim() ? { reply_state: 'pending', reply_attempts: 0, reply_error: null, reply_external_id: null } : {}),
  }), { action: 'sent', message: url });
}

/** 원장에 한 줄(상태 불변) — 캐러셀 대체(carousel_fallback) 같은 발송 중 사건 */
async function noteEvent(id, action, message) {
  const post = await SocialPost.findByPk(id, { attributes: ['id', 'status'] });
  if (!post) return;
  await SocialPostLog.create({ post_id: id, from_status: post.status, to_status: post.status, action, message: message ? String(message).slice(0, 500) : null, user_id: null });
}

// ── 첫 답글(링크) — status 는 sent 그대로, reply_state 만 (SNS_LANG_CAROUSEL §3.5) ──
const REPLY_STATES = ['pending', 'done', 'failed'];
/**
 * reply_state 를 바꾸는 문 하나. sent 게시물만. 원장 reply_<state> + 감사 social.reply.
 *   {external_id} = 답글 외부 id(done) · {error} = 실패 사유(failed). userId 가 있으면 사람 행위(다시 달기).
 */
async function noteReply(id, state, { external_id = null, error = null, userId = null, resetAttempts = false, claim = undefined, expectFrom = null } = {}) {
  if (!REPLY_STATES.includes(state)) throw new TransitionError('bad_reply_state', 400);
  return sequelize.transaction(async (t) => {
    const post = await lockPost(id, t);
    if (post.status !== 'sent') throw new TransitionError(`not_sent_${post.status}`);
    if (!post.reply_state) throw new TransitionError('no_reply');
    // expectFrom — 잠근 뒤 다시 본다(락 밖에서 읽은 낡은 값으로 진행 중인 점유를 풀지 않게 · Fable 재검증 비차단 1)
    if (expectFrom && post.reply_state !== expectFrom) throw new TransitionError(`reply_not_${expectFrom}_${post.reply_state}`);
    // claim(Date) = «이 점유를 가진 실행의 결과» — 그 사이 점유가 바뀌었으면(오래된 점유로 정리됨·다시 달기) 아무것도 안 바꾼다
    if (claim !== undefined) {
      const cur = post.reply_claimed_at ? new Date(post.reply_claimed_at).getTime() : null;
      if (post.reply_state !== 'pending' || cur !== (claim ? new Date(claim).getTime() : null)) { post.claimLost = true; return post; }
    }
    const from = post.reply_state;
    // 어느 상태로 가든 «보내는 중» 점유는 풀린다(done·failed = 끝 · pending = 다음 실행이 다시 점유)
    const next = { reply_state: state, reply_error: error ? String(error).slice(0, 300) : null, reply_claimed_at: null };
    if (state === 'done') next.reply_external_id = String(external_id || '').slice(0, 200) || null;
    if (resetAttempts) next.reply_attempts = 0;
    await post.update(next, { transaction: t });
    await SocialPostLog.create({ post_id: post.id, from_status: 'sent', to_status: 'sent', action: `reply_${state}`, message: (error || external_id) ? String(error || external_id).slice(0, 500) : null, user_id: userId }, { transaction: t });
    await writeAudit({
      userId, businessId: null, action: userId ? 'social.reply_requeue' : 'social.reply', targetType: 'social_post', targetId: post.id,
      oldValue: { reply_state: from }, newValue: { reply_state: state, provider: post.provider, lang: post.lang || 'ko', reply_external_id: next.reply_external_id || null, error: next.reply_error },
    }, { transaction: t });
    return post;
  });
}

/** 사람이 [다시 달기] — failed → pending · 횟수 0 */
async function requeueReply(id, userId) {
  const post = await SocialPost.findByPk(id, { attributes: ['id', 'reply_state'] });
  if (!post) throw new TransitionError('not_found', 404);
  if (post.reply_state !== 'failed') throw new TransitionError(`reply_not_failed_${post.reply_state || 'none'}`);
  return noteReply(id, 'pending', { userId, resetAttempts: true, expectFrom: 'failed' });
}

function markFailed(id, message, statusCode) {
  const msg = String(message || 'failed').slice(0, 500);
  return finishSending(id, { status: 'failed', error_message: msg }, { action: 'send_failed', message: msg, statusCode });
}

/** 보내기 직전 재검사에서 «파일만 없음» — approved 로 돌려놓는다(하루 몫에 세지 않게 sending_at 도 비움). */
function releaseClaim(id, reason) {
  return finishSending(id, { status: 'approved', sending_at: null, heartbeat_at: null, error_message: String(reason || '').slice(0, 500) }, { action: 'release', message: reason });
}

/** 시한 넘긴 sending → failed «결과 확인 안 됨»(result_unknown). 다시 보내 두 번 게시되는 것보다 사람이 채널에서 확인하는 쪽 — 자동 재시도 없음. */
async function failStale(id) {
  try { return await markFailed(id, 'result_unknown'); } catch (e) { if (e instanceof TransitionError) return null; throw e; }
}

// ── 통합 자동 운영 (docs/SNS_AUTOPILOT_DESIGN.md) ──────────────────────────────

/**
 * §3.3 — 밖에 아무것도 안 생긴 일시 실패: sending → approved · 하루 몫에 안 센다(sending_at·heartbeat_at NULL) · 횟수 +1 · 다음 시각.
 *   알림 없음(원장 retry_scheduled 에만).
 */
function releaseForRetry(id, reason, nextAt, statusCode) {
  return sequelize.transaction(async (t) => {
    const post = await lockPost(id, t);
    if (post.status !== 'sending') throw new TransitionError(`not_sending_${post.status}`);
    const msg = `retry: ${String(reason || '').slice(0, 480)}`;
    await post.update({ status: 'approved', sending_at: null, heartbeat_at: null, attempt_count: (post.attempt_count || 0) + 1, next_attempt_at: nextAt, error_message: msg }, { transaction: t });
    await SocialPostLog.create({ post_id: post.id, from_status: 'sending', to_status: 'approved', action: 'retry_scheduled', status_code: statusCode || null, message: msg, user_id: null }, { transaction: t });
    await writeAudit({
      userId: null, businessId: null, action: 'social.retry_scheduled', targetType: 'social_post', targetId: post.id,
      oldValue: { status: 'sending' }, newValue: { status: 'approved', provider: post.provider, attempt_count: post.attempt_count, next_attempt_at: nextAt, error: msg },
    }, { transaction: t });
    return post;
  });
}

/** §3.4 — 사람이 [다시 보내기]: failed → approved. 영상 게시물은 본문 검사를, 유튜브 올리기는 올리기 검사를 다시 본다. */
async function requeueFailed(id, userId) {
  return sequelize.transaction(async (t) => {
    const post = await lockPost(id, t);
    if (post.status !== 'failed') throw new TransitionError(`not_failed_${post.status}`);
    if (post.provider === 'youtube' && post.video_project_id) {
      const why = await require('../video/youtubeUpload').uploadProblemFor(post.video_project_id, t);
      if (why) throw new TransitionError(why);
    } else if (post.kind === 'video' && post.marketing_video_id) {
      const m = post.media && !Array.isArray(post.media) ? post.media : {};
      const why = videoBodyProblem(post, m.approved_youtube_id || null);
      if (why) throw new TransitionError(why);
    }
    const prev = post.error_message;
    await post.update({ status: 'approved', approved_by: userId, approved_at: new Date(), attempt_count: 0, next_attempt_at: null, error_message: null, sending_at: null, heartbeat_at: null }, { transaction: t });
    await record(post, { from: 'failed', to: 'approved', action: 'requeue', userId, message: prev }, t);
    return post;
  });
}

/**
 * §3.4 — 사람이 «올라가 있었다» 표시: failed → sent. external_url(https) 필수.
 *   external_post_id 는 채우지 않는다(준비됨 스위치 증명에 세지 않는다) — 단 유튜브는 주소에서 영상 id 를 뽑아 넣는다(올린 뒤 발행이 이어간다).
 */
async function resolveSent(id, userId, externalUrl) {
  let u;
  try { u = new URL(String(externalUrl || '')); } catch { throw new TransitionError('bad_url', 400); }
  if (u.protocol !== 'https:') throw new TransitionError('bad_url', 400);
  const url = u.toString().slice(0, 500);
  return sequelize.transaction(async (t) => {
    const post = await lockPost(id, t);
    if (post.status !== 'failed') throw new TransitionError(`not_failed_${post.status}`);
    const next = { status: 'sent', sent_at: new Date(), external_url: url, error_message: null, next_attempt_at: null };
    if (post.provider === 'youtube') {
      const yid = require('../video/marketingVideo').parseYoutubeId(url);
      if (!yid) throw new TransitionError('bad_link', 400);
      next.external_post_id = yid;
    }
    await post.update(next, { transaction: t });
    await record(post, { from: 'failed', to: 'sent', action: 'resolve_sent', userId, message: url }, t);
    return post;
  });
}

/** §2.3 — 유튜브 올리기 = 발행 의사. 바깥 트랜잭션(요청 잠금) 안에서 1행을 만들고 바로 승인(원장 create + approve_upload). */
async function createYoutubeUpload(row, userId, t) {
  const post = await SocialPost.create({ ...row, provider: 'youtube', lang: 'ko', kind: 'video', status: 'draft', created_by: userId }, { transaction: t });
  await record(post, { from: null, to: 'draft', action: 'create', userId }, t);
  await post.update({ status: 'approved', approved_by: userId, approved_at: row.approved_at || new Date() }, { transaction: t });
  await record(post, { from: 'draft', to: 'approved', action: 'approve_upload', userId }, t);
  return post;
}

/** §2.6 — 손으로 링크를 넣어 발행: 아직 안 올린 유튜브 게시물(draft·approved)을 취소 */
async function cancelYoutubeUpload(post, userId, t) {
  if (!['draft', 'approved', 'scheduled'].includes(post.status)) throw new TransitionError(`not_cancelable_${post.status}`);
  const from = post.status;
  await post.update({ status: 'canceled', scheduled_at: null, next_attempt_at: null }, { transaction: t });
  await record(post, { from, to: 'canceled', action: 'cancel_by_link', userId }, t);
  return post;
}

const PUBLISH_STATES = ['pending', 'done', 'locked_private', 'rejected', 'gave_up', 'publish_failed'];
/**
 * §2.5 — 올린 뒤 발행 단계 바꾸기(status 불변). pending 인 줄만 바뀐다(아니면 false — 두 번 불려도 한 번).
 *   patch: 같이 채울 칸(marketing_video_id). t 를 주면 그 트랜잭션 안에서.
 */
async function noteFollowUp(id, state, message, { patch = {}, t } = {}) {
  if (!PUBLISH_STATES.includes(state)) throw new TransitionError('bad_publish_state', 400);
  const run = async (tx) => {
    const post = await lockPost(id, tx);
    const m = post.media && !Array.isArray(post.media) ? post.media : {};
    if (!m.yt || m.yt.publish_state !== 'pending') return false;
    await post.update({ ...patch, media: { ...m, yt: { ...m.yt, publish_state: state } } }, { transaction: tx });
    const msg = message ? String(message).slice(0, 500) : null;
    await SocialPostLog.create({ post_id: post.id, from_status: post.status, to_status: post.status, action: `follow_${state}`, message: msg, user_id: null }, { transaction: tx });
    await writeAudit({
      userId: null, businessId: null, action: 'social.follow_up', targetType: 'social_post', targetId: post.id,
      oldValue: { publish_state: 'pending' }, newValue: { publish_state: state, provider: post.provider, video_project_id: post.video_project_id, marketing_video_id: post.marketing_video_id || null, message: msg },
    }, { transaction: tx });
    return true;
  };
  return t ? run(t) : sequelize.transaction(run);
}

module.exports = {
  claimForSend, heartbeat, markSent, markFailed, noteEvent, noteReply, requeueReply, replaceMedia, linkModeAllowed, LINK_MODES, releaseClaim, failStale, editContent, approve, markPosted, cancel, restore, createDrafts, createDraftsIn,
  approveByPublishIntent, approveBySupply, approveScene, urlProblem, cancelForVideo, videoBodyProblem, TransitionError,
  releaseForRetry, requeueFailed, resolveSent, createYoutubeUpload, cancelYoutubeUpload, noteFollowUp, PUBLISH_STATES,
};
