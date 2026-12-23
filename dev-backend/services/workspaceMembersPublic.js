// services/workspaceMembersPublic.js — 공개 페이지·창구 «멤버 소개» (docs/WORKSPACE_PUBLIC_PAGE_DESIGN.md §12 · Fable 설계 2026-12-23)
//
// ★ 보이는 조건은 **여기 한 술어**다 — 읽을 때마다 계산한다(캐시·스냅샷 없음):
//     대표가 «멤버 소개» 를 켬(customer_entry.show_members) ∧ 활성 멤버(owner/admin/member)
//     ∧ 본인이 그 명함을 올림(business_members.public_card_id) ∧ 그 명함이 본인 것 ∧ 명함 링크가 열려 있음(nameCard.closedReason).
//   퇴사·명함 공개 끔·명함 삭제·계정 비활성은 다음 요청부터 빠진다.
// ★ 기본 명함(default_card_id)을 쓰지 않는다 — 그것은 «동료에게 보이는» 명함이라, 바꾸면 인터넷에 나가는 명함이 조용히 바뀐다.
// ★ 응답은 화이트리스트 8개 — 전화·이메일·주소·회사·링크·사람 id 는 싣지 않는다. 연락처는 명함(/c/<토큰>, 검색 차단)에서 본다.
// ★ 검색용 HTML·JSON-LD(seoWorkspacePages)에는 사람을 싣지 않는다 — publicView 에도 넣지 않는다(그러면 따라 들어간다).
const { Op } = require('sequelize');
const nc = require('./nameCard');
const { savedEntryOf } = require('./workspacePage');
const { successResponse } = require('../middleware/errorHandler');

const ROLES = ['owner', 'admin', 'member'];
const MAX = 60;

const membersShown = (biz) => { const e = savedEntryOf(biz); return !!(e && e.show_members === true); };

/** 올린 명함 중 지금 열린 것(순서 = 대표·관리자·멤버, 합류일). 대표 스위치는 보지 않는다 — 설정 화면이 «올린 사람» 수를 센다. */
async function consentedCards(businessId) {
  const { BusinessMember, NameCard, User } = require('../models');
  const ms = await BusinessMember.findAll({
    where: { business_id: businessId, removed_at: null, role: ROLES, user_id: { [Op.ne]: null }, public_card_id: { [Op.ne]: null } },
    attributes: ['id', 'user_id', 'role', 'joined_at', 'public_card_id'], limit: 500, raw: true,
  });
  if (!ms.length) return [];
  const [cards, users] = await Promise.all([
    NameCard.findAll({ where: { id: ms.map((m) => m.public_card_id) }, limit: 500 }),
    User.findAll({ where: { id: ms.map((m) => m.user_id) }, attributes: nc.OWNER_ATTRS, limit: 500 }),
  ]);
  const cardById = new Map(cards.map((c) => [c.id, c]));
  const userById = new Map(users.map((u) => [u.id, u]));
  const at = (m) => (m.joined_at ? new Date(m.joined_at).getTime() : Number.MAX_SAFE_INTEGER);
  return ms
    .sort((a, b) => ROLES.indexOf(a.role) - ROLES.indexOf(b.role) || at(a) - at(b) || a.id - b.id)
    .map((m) => ({ m, card: cardById.get(m.public_card_id) }))
    .filter(({ m, card }) => card && card.user_id === m.user_id && !nc.closedReason(card, userById.get(m.user_id)))
    .map(({ card }) => card);
}

/** 본인 명함 올리기 — `member`·`card` 는 부르는 쪽이 **본인 것**으로 찾은 행. 대표가 켠 곳 ∧ 링크가 열린 명함만. */
async function publishCard(member, card, owner) {
  const biz = await require('../models').Business.findByPk(member.business_id, { attributes: ['id', 'permissions'] });
  if (!membersShown(biz)) throw new nc.CardError('members_off', 400);
  if (nc.closedReason(card, owner)) throw new nc.CardError('card_not_public', 400);
  await member.update({ public_card_id: card.id, public_card_at: new Date() });
}

function publicMemberView(card) {
  return {
    name: card.name,
    name_en: card.name_en || null,
    job_title: card.job_title || null,
    department: card.department || null,
    intro: card.intro || null,
    has_photo: !!card.has_photo,
    photo_ver: card.photo_ver || 0,
    card_token: card.public_token,
  };
}

/** 밖에 보일 멤버 — `biz` 는 permissions 가 실린 Business 행. */
async function listPublicMembers(biz) {
  if (!biz || !membersShown(biz)) return [];
  return (await consentedCards(biz.id)).slice(0, MAX).map(publicMemberView);
}

/** 네 문(창구·공개 주소·고객 홈·설정)이 같은 헤더로 답한다 — 사람 정보라 저장·색인 금지. */
async function sendMembers(res, biz, extra = {}) {
  const items = await listPublicMembers(biz);
  res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' });
  return successResponse(res, { items, ...extra });
}

module.exports = { membersShown, consentedCards, listPublicMembers, sendMembers, publishCard };
