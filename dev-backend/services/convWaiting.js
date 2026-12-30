// 고객 문의가 «답을 기다리는가» — 단일 판정 (2026-12-30 · Fable 설계 docs/QTALK_CARE_DESIGN.md «답했으면 빠진다»).
//
// 왜: «확인 필요»·«답할 문의» 가 응대 상태(open)와 담당만 봐서, 답한 문의가 계속 남고 하루 뒤부터 늘 «긴급» 이었다
//   (날짜를 open 이 된 날로 셌다). 이제 **마지막 직원 답 뒤에 온 첫 고객 글** 이 있을 때만 기다리는 문의다.
//
//   직원 답 = 고객에게 보이는 글 ∧ 안내줄 아님 ∧ (고객 쪽 아닌 사람이 쓴 글 ∨ 사람이 승인한 Cue 초안 — 승인 시각이 답한 시각)
//             내부 메모·지운 글·직원 전용 카드·Cue 자동 답은 답이 아니다. 나간 멤버의 옛 답은 답으로 남는다.
//   고객 글 = 고객에게 보이는 글 ∧ 고객 쪽(convCare.isCustomerSender 와 같은 뜻 — 긍정 판정)이 쓴 글.
//   하한    = 고객 글이 문의를 다시 열었으면(state_changed_by NULL) 그 글부터 센다 — «감사합니다» → 해결 → 새 글에서
//             옛 «감사합니다» 가 첫 글로 잡혀 바로 «긴급» 이 되지 않게. 직원이 손으로 열었으면 하한 없음.
'use strict';

const { Op, QueryTypes } = require('sequelize');
const { countedSql } = require('../utils/messageVisibility');

/** 여러 사람을 한 번에 가른다 — { customers, ignored(보관된 고객 등 — 어느 쪽도 아님) }. 멤버가 고객을 이긴다. */
async function classifySenders(businessId, userIds) {
  const ids = [...new Set(userIds.map(Number).filter(Boolean))];
  const customers = new Set();
  const ignored = new Set();
  if (!ids.length) return { customers, ignored };
  const { User, BusinessMember, Business, Client } = require('../models');
  const [users, members, biz, clients] = await Promise.all([
    User.findAll({ where: { id: { [Op.in]: ids } }, attributes: ['id', 'is_guest', 'is_ai'], raw: true }),
    BusinessMember.unscoped().findAll({ where: { business_id: businessId, user_id: { [Op.in]: ids } }, attributes: ['user_id', 'removed_at'], raw: true }),
    Business.findByPk(businessId, { attributes: ['owner_id'], raw: true }),
    Client.findAll({ where: { business_id: businessId, user_id: { [Op.in]: ids } }, attributes: ['user_id', 'status'], raw: true }),
  ]);
  const active = new Set(members.filter((m) => !m.removed_at).map((m) => Number(m.user_id)));
  const ever = new Set(members.map((m) => Number(m.user_id)));
  if (biz && biz.owner_id) { active.add(Number(biz.owner_id)); ever.add(Number(biz.owner_id)); }
  const liveClient = new Set(clients.filter((c) => c.status === 'active').map((c) => Number(c.user_id)));
  const anyClient = new Set(clients.map((c) => Number(c.user_id)));
  const { liveProjectLinks } = require('./clientAccess');
  for (const u of users) {
    const id = Number(u.id);
    if (u.is_guest) { customers.add(id); continue; }
    if (u.is_ai) { ignored.add(id); continue; }   // Cue 이름의 인사·자동 글 — 승인된 초안은 아래 SQL 이 따로 센다
    if (active.has(id)) continue;
    if (liveClient.has(id) || (await liveProjectLinks({ userId: id, businessId })).length) { customers.add(id); continue; }
    if (anyClient.has(id) && !ever.has(id)) ignored.add(id);
  }
  return { customers, ignored };
}

/**
 * @param {Array} rows conversation_care 행(raw) — open 이 아닌 행은 건너뛴다
 * @returns {Promise<Map<number, Date>>} 방 id → 기다리기 시작한 시각. 기다리지 않는 방은 없다.
 */
async function waitingSince(rows) {
  const out = new Map();
  const open = (rows || []).filter((r) => r && r.state === 'open');
  if (!open.length) return out;
  const { sequelize } = require('../config/database');
  const q = (sql, replacements) => sequelize.query(sql, { replacements, type: QueryTypes.SELECT });
  const seen = countedSql('m', { client: true });   // 고객에게 보이는 글 ∧ 안내줄 아님
  const byBiz = new Map();
  for (const r of open) byBiz.set(Number(r.business_id), [...(byBiz.get(Number(r.business_id)) || []), Number(r.conversation_id)]);

  for (const [biz, cids] of byBiz) {
    const senders = await q('SELECT DISTINCT m.sender_id AS id FROM messages m WHERE m.conversation_id IN (:cids)', { cids });
    const { customers, ignored } = await classifySenders(biz, senders.map((s) => s.id));
    if (!customers.size) continue;
    const cust = [...customers];
    const found = await q(
      `SELECT m.conversation_id AS cid, MIN(m.created_at) AS since
         FROM messages m
         JOIN conversation_care cc ON cc.conversation_id = m.conversation_id
         LEFT JOIN (
           SELECT m.conversation_id AS cid,
                  MAX(CASE WHEN COALESCE(m.is_ai, 0) = 0 AND m.sender_id NOT IN (:notStaff) THEN m.id END) AS staff_id,
                  MAX(CASE WHEN m.is_ai = 1 AND m.ai_mode_used = 'draft' AND m.ai_draft_approved = 1 AND m.ai_draft_approved_by IS NOT NULL
                           THEN m.ai_draft_approved_at END) AS approved_at
             FROM messages m WHERE m.conversation_id IN (:cids) AND ${seen}
            GROUP BY m.conversation_id
         ) a ON a.cid = m.conversation_id
         LEFT JOIN (
           /* 문의를 연 고객 글 — 글 시각은 반올림, 상태 시각(NOW)은 버림이라 2초 여유 */
           SELECT m.conversation_id AS cid, MAX(m.id) AS opener_id
             FROM messages m JOIN conversation_care c2 ON c2.conversation_id = m.conversation_id
            WHERE m.conversation_id IN (:cids) AND m.sender_id IN (:cust) AND COALESCE(m.is_ai, 0) = 0
              AND c2.state_changed_by IS NULL AND m.created_at <= c2.state_changed_at + INTERVAL 2 SECOND AND ${seen}
            GROUP BY m.conversation_id
         ) o ON o.cid = m.conversation_id
        WHERE m.conversation_id IN (:cids) AND cc.state = 'open' AND m.sender_id IN (:cust) AND COALESCE(m.is_ai, 0) = 0
          AND ${seen}
          AND m.id > COALESCE(a.staff_id, 0)
          AND (a.approved_at IS NULL OR m.created_at > a.approved_at)
          AND m.id >= COALESCE(o.opener_id, 0)
        GROUP BY m.conversation_id`,
      { cids, cust, notStaff: [...cust, ...ignored] },
    );
    for (const f of found) out.set(Number(f.cid), f.since);
  }
  return out;
}

module.exports = { waitingSince, classifySenders };
