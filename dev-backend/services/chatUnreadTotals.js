// 내 안 읽은 채팅 메시지 수 — 워크스페이스별. `GET /api/conversations/me/unread-total-all` 과 앱 아이콘 숫자(services/appBadge)가 같이 부른다.
//   공식을 두 벌로 두지 않는다 — 옛 푸시 숫자(chatBadge)는 LEFT JOIN 이라 참여하지 않은 방까지 세어 화면과 갈라졌다(2026-12-31).
// platformroom-exempt: 배지는 목록과 같은 범위(안내방 포함 — 목록에 보이고 안읽음도 센다)를 센다
'use strict';
const { sequelize } = require('../config/database');
const { unreadSql } = require('../utils/messageVisibility');

/** @returns {Promise<{ total:number, by_business:Object<number, number> }>} */
async function unreadByBusiness(userId) {
  const { conversationListWhere, getUserScope } = require('../middleware/access_scope');
  const { Conversation } = require('../models');
  const uid = Number(userId);
  // 1) 사용자가 접근 가능한 모든 워크스페이스 — 4 경로 합집합
  //    (a) BusinessMember row
  //    (b) clients.user_id (Client 가입형)
  //    (c) clients.invite_email = user.email (이메일 초대형)
  //    (d) project_members → projects.business_id (멤버 아닌데 프로젝트 참여)
  const [bizRows] = await sequelize.query(
    `SELECT business_id FROM business_members WHERE user_id = :uid
     UNION
     SELECT business_id FROM clients WHERE user_id = :uid
     UNION
     SELECT business_id FROM clients WHERE invite_email = (SELECT email FROM users WHERE id = :uid)
     UNION
     SELECT DISTINCT p.business_id FROM project_members pm
       INNER JOIN projects p ON p.id = pm.project_id
      WHERE pm.user_id = :uid`,
    { replacements: { uid } }
  );
  const bizIds = bizRows.map((r) => r.business_id).filter(Boolean);

  // 2) 각 워크스페이스마다 conversationListWhere(권한 필터) 적용 → conv id 수집
  const byBiz = {};
  let total = 0;
  for (const bizId of bizIds) {
    // scope 인자 생략 → getUserScope() 자동 호출 (BusinessMember 자동 인식)
    const baseWhere = await conversationListWhere(uid, bizId);
    if (!baseWhere) continue;
    // 고객에게 안 보이는 글(내부 메모·미승인 초안·삭제)은 **세지도 않는다** —
    //   안 그러면 뱃지에 2가 뜨는데 열면 1건이라 "어디 있는지 모를 안읽음" 이 된다.
    const viewerScope = await getUserScope(uid, bizId).catch(() => null);
    const visSql = viewerScope?.isClient
      ? `AND ${unreadSql('m', { client: true })}`
      : `AND ${unreadSql('m')}`;
    const convs = await Conversation.findAll({
      where: { ...baseWhere, status: 'active', archived_at: null },
      attributes: ['id'],
    });
    const convIds = convs.map((c) => c.id);
    if (convIds.length === 0) { byBiz[bizId] = 0; continue; }
    // 안 읽음 = "내가 참여한 대화방의 새 메시지". 참여하지 않은 방(오너라서 보이기만 하는 방)까지
    // LEFT JOIN 으로 세면 last_read_at 이 없어 그 방의 모든 과거 메시지가 안 읽음으로 잡힌다
    // → 배지는 35 인데 채팅 리스트엔 표시가 없어 "어느 방을 봐야 하는지" 알 수 없었다. INNER JOIN 으로 고정.
    const [rows] = await sequelize.query(
      `SELECT COUNT(m.id) AS cnt
         FROM messages m
         INNER JOIN conversation_participants cp /* own-row: viewer 포함 — 내 읽음 커서로 내 안읽음을 센다 */
           ON cp.conversation_id = m.conversation_id AND cp.user_id = :uid
        WHERE m.conversation_id IN (:cids)
          AND m.sender_id != :uid
          ${visSql}
          AND (cp.last_read_at IS NULL OR m.created_at > cp.last_read_at)
          AND cp.muted_at IS NULL /* 알림 끈 방은 합계에서 뺀다(docs/QTALK_MUTE_DESIGN.md §3-4) */`,
      { replacements: { uid, cids: convIds } }
    );
    const cnt = Number(rows[0]?.cnt || 0);
    byBiz[bizId] = cnt;
    total += cnt;
  }
  return { total, by_business: byBiz };
}

module.exports = { unreadByBusiness };
