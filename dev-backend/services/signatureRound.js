// 서명 회차 — 닫기 · 자동 새 회차 (2026-10-22, Fable 설계 PASS · docs/SIGNATURE_REVISE_ROUND_DESIGN.md)
//
// 회차 = 한 문서의 서명 요청 중 아직 닫히지 않은 것(kind=sign ∧ status ∉ {canceled, superseded}).
//   서명본·잠금·진행·거래 단계가 이 회차만 본다. 닫힌 회차의 행은 status 'superseded' 로 기록에만 남는다
//   (서명 이미지·시각·IP·해시는 지우지 않는다 — 감사 증거).
//
// 닫을 수 있는 때 = 받는 쪽(them) 서명이 0. Irene: «다른 사람 서명 전에는 수정 가능, 이후는 안 되는 거고».
//   받는 쪽이 한 명이라도 서명했으면 문서는 그대로 잠기고, 고치려면 복사본으로 새로 보낸다.
// 닫는 문은 여기 하나다 — 사람이 누르는 [고쳐서 다시 보내기](closeRound) 와 새 요청 때의 자동 정리(autoSupersede) 가
//   같은 함수(supersedeRows)를 쓴다.
const { Op } = require('sequelize');
const { SignatureRequest } = require('../models');
const { createAuditLog } = require('../middleware/audit');

const CLOSED = ['canceled', 'superseded'];
const OPEN = ['pending', 'sent', 'viewed'];

/** 문서의 현재 회차 행 — lock 이면 FOR UPDATE(닫기와 서명이 엇갈리지 않게) */
async function roundRows(postId, { transaction = null, lock = false } = {}) {
  return SignatureRequest.findAll({
    where: { entity_type: 'post', entity_id: Number(postId), kind: 'sign', status: { [Op.notIn]: CLOSED } },
    order: [['id', 'ASC']],
    ...(transaction ? { transaction } : {}),
    ...(transaction && lock ? { lock: transaction.LOCK.UPDATE } : {}),
  });
}

/** 받는 쪽 서명 0 ∧ 행 1개 이상 */
function canCloseRows(rows) {
  return rows.length > 0 && !rows.some((r) => (r.party || 'them') === 'them' && r.status === 'signed');
}

async function supersedeRows(rows, { transaction, now = new Date() }) {
  const ids = rows.map((r) => r.id);
  if (!ids.length) return { ids, now };
  await SignatureRequest.update(
    { status: 'superseded', superseded_at: now },
    { where: { id: { [Op.in]: ids }, status: { [Op.notIn]: CLOSED } }, transaction },
  );
  return { ids, now };
}

/**
 * [고쳐서 다시 보내기] — 사람이 누른다. 권한(요청자 ∨ 문서 편집 가능)은 라우트가 먼저 본다.
 * @returns {{ok:true, ids:number[]} | {ok:false, code:string, status:number}}
 */
async function closeRound({ postId, businessId, userId, reason = null, transaction }) {
  const rows = await roundRows(postId, { transaction, lock: true });
  if (!rows.length) return { ok: false, code: 'no_open_round', status: 409 };
  if (!canCloseRows(rows)) return { ok: false, code: 'round_has_counterparty_signature', status: 409 };
  const { ids } = await supersedeRows(rows, { transaction });
  const frozen = rows.find((r) => r.content_hash);
  createAuditLog({
    userId, businessId, action: 'signature.round_closed',
    targetType: 'Post', targetId: Number(postId),
    metadata: { ids, frozen_content_hash: frozen ? frozen.content_hash : null, reason: reason ? String(reason).slice(0, 500) : null },
  });
  return { ok: true, ids };
}

/**
 * 새 서명 요청 직전 — 회차에 열린 행·서명 행이 하나도 없으면(거절·만료만 남음) 그 회차를 닫고 새로 시작한다(D5).
 * 안 그러면 옛 거절 행이 회차에 남아 고정본이 «고치기 전 본문» 이 된다.
 */
async function autoSupersedeStale({ postId, businessId, userId, transaction }) {
  const rows = await roundRows(postId, { transaction, lock: true });
  if (!rows.length) return { ids: [] };
  // 기간이 지난 열린 행은 «열림» 이 아니다(만료 문자열은 열람 때만 붙는다 — isExpiredNow 한 원천)
  const { isExpiredNow } = require('./signatureCore');
  if (rows.some((r) => r.status === 'signed' || (OPEN.includes(r.status) && !isExpiredNow(r)))) return { ids: [] };
  const { ids } = await supersedeRows(rows, { transaction });
  createAuditLog({
    userId, businessId, action: 'signature.round_closed',
    targetType: 'Post', targetId: Number(postId),
    metadata: { ids, auto: true },
  });
  return { ids };
}

// 단체 서명 상한 · 서명 메일 하루 한도 (2026-12-11 docs/SIGN_GROUP_DESIGN.md §3-2 ④⑤) — 요청 생성 트랜잭션 **전에** 본다.
//   상한은 요청당이 아니라 회차 누계(살아 있는 행 + 이번에 새로 생길 행). 확인 요청도 같은 30.
//   메일 수 = 받는 쪽(them) 행 수 — 새 행이든 재발송이든 메일이 한 통씩 나간다. 보내는 쪽(us)은 앱 알림이라 세지 않는다.
const MAX_SIGNERS = 30;
async function checkSignerCap({ post, signers, kind, userId }) {
  const { SignatureRequest, User } = require('../models');
  const list = Array.isArray(signers) ? signers : [];
  if (list.length > MAX_SIGNERS) return { ok: false, status: 400, code: 'too_many_signers', extra: { max: MAX_SIGNERS } };
  // 한 요청 안에 같은 사람이 두 번(대표 칸 + 명단 · 멤버 + 그 멤버 이메일) — 행은 (문서, 이메일, 종류) 하나라
  //   뒤엣것이 앞 칸을 덮어 대표 칸이 조용히 비었다(Fable 2026-12-11 B1). 막고 누구인지 알린다.
  const usOf = new Map((await User.findAll({ where: { id: list.filter((x) => x.party === 'us').map((x) => Number(x.user_id) || userId) }, attributes: ['id', 'email'] }))
    .map((u) => [u.id, String(u.email).toLowerCase()]));
  const seen = new Set();
  for (const x of list) {
    const e = x.party === 'us' ? usOf.get(Number(x.user_id) || userId) : String(x.email || '').trim().toLowerCase();
    if (!e) continue;
    if (seen.has(e)) return { ok: false, status: 400, code: 'signer_duplicate', extra: { email: e } };
    seen.add(e);
  }
  const live = await SignatureRequest.findAll({
    where: kind === 'sign'
      ? require('./signedDocument').signRoundWhere('post', post.id)
      : { entity_type: 'post', entity_id: post.id, kind: 'confirm', status: { [Op.notIn]: ['canceled', 'superseded'] } },
    attributes: ['signer_email', 'status'],
  });
  const open = new Set(live.filter((r) => ['pending', 'sent', 'viewed'].includes(r.status)).map((r) => String(r.signer_email).toLowerCase()));
  const usIds = list.filter((x) => x.party === 'us').map((x) => Number(x.user_id) || userId);
  const usEmails = usIds.length ? (await User.findAll({ where: { id: usIds }, attributes: ['id', 'email'] })).map((u) => String(u.email).toLowerCase()) : [];
  const emails = new Set([...list.filter((x) => x.party !== 'us').map((x) => String(x.email || '').trim().toLowerCase()), ...usEmails]);
  const fresh = [...emails].filter((e) => !open.has(e)).length;
  if (live.length + fresh > MAX_SIGNERS) return { ok: false, status: 400, code: 'too_many_signers', extra: { max: MAX_SIGNERS, current: live.length } };
  const mails = list.filter((x) => x.party !== 'us').length;
  if (mails) {
    const q = await require('./signatureMailQuota').check(post.business_id, userId, mails);
    if (!q.ok) return { ok: false, status: 429, code: 'signature_mail_daily_limit', extra: { remaining: q.remaining, max: q.max } };
  }
  return { ok: true };
}

/** 명단 칸마다 서명자 ≥1 — 이번 요청 + 회차에 살아 있는 행(나중에 [+ 추가] 로 보낼 때 이미 있는 사람도 센다). 설계 §3-2 ② */
async function rosterFilled({ post, signers, bySlot }) {
  const groups = [...(bySlot || new Map())].filter(([, it]) => it && it.group).map(([slot]) => slot);
  if (!groups.length) return true;
  const inReq = new Set((signers || []).map((x) => Number(x.slot)));
  const need = groups.filter((g) => !inReq.has(g));
  if (!need.length) return true;
  const { SignatureRequest } = require('../models');
  const rows = await SignatureRequest.findAll({ where: { ...require('./signedDocument').signRoundWhere('post', post.id), slot: need, status: { [Op.in]: ['pending', 'sent', 'viewed', 'signed'] } }, attributes: ['slot'] });
  const have = new Set(rows.map((r) => Number(r.slot)));
  return need.every((g) => have.has(g));
}

module.exports = { rosterFilled, roundRows, canCloseRows, closeRound, autoSupersedeStale, checkSignerCap, MAX_SIGNERS, CLOSED_STATUSES: CLOSED };
