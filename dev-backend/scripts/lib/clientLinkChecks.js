// 고객 ↔ 프로젝트 ↔ 고객 채널 정합 검사 — health-check(clientlink)와 백필 스크립트가 **같은 쿼리**를 쓴다.
//   (쿼리를 두 곳에 베껴 두면 한쪽만 바뀐다 — 2026-10-07 채널 축을 «프로젝트 × 고객» 으로 바꾸며 한 곳에 모았다)
//
//   unlinked        계정 고객인데 contact_user_id 가 빈 연결 행 → 고객 화면에서 프로젝트·방이 통째로 사라진다
//   clientAsMember  고객이 member 로 들어간 참여자 → 내부 메시지 알림 제외(role==='client')를 빠져나간다
//   danglingJoinRoom 골라 둔 방(project_clients.join_conversation_id)이 같은 프로젝트의 고객방이 아니다
//   (2026-12-14 지움 — docs/CUSTOMER_ROOM_CREATION_DESIGN.md §8-7) notJoined «자기 방에 없음» 은 이제 정상(방은 사람이 고른다) ·
//     crossClient «다른 고객과 같은 방» 은 사람이 이름을 보고 고른 공용 방이면 정상. 청구서 카드는 «그 고객만 있는 방» 에만 간다.
const SQL = {
  unlinked: `SELECT pc.id FROM project_clients pc JOIN clients c ON c.id = pc.client_id
    WHERE pc.contact_user_id IS NULL AND c.user_id IS NOT NULL AND c.status = 'active'`,
  clientAsMember: `SELECT cp.id FROM conversation_participants cp JOIN conversations cv ON cv.id = cp.conversation_id
    JOIN clients c ON c.user_id = cp.user_id AND c.business_id = cv.business_id
    LEFT JOIN business_members bm ON bm.user_id = cp.user_id AND bm.business_id = cv.business_id AND bm.removed_at IS NULL
    WHERE cp.role <> 'client' AND bm.id IS NULL`,
  danglingJoinRoom: `SELECT pc.id FROM project_clients pc LEFT JOIN conversations cv ON cv.id = pc.join_conversation_id
    WHERE pc.join_conversation_id IS NOT NULL
      AND (cv.id IS NULL OR cv.project_id <> pc.project_id OR cv.channel_type <> 'customer')`,
};

async function runChecks(sequelize) {
  const out = {};
  for (const [k, q] of Object.entries(SQL)) {
    const [rows] = await sequelize.query(q);
    out[k] = rows;
  }
  return out;
}

module.exports = { SQL, runChecks };

// health-check 가 별도 프로세스로 부른다: node scripts/lib/clientLinkChecks.js → "@@{...}"
if (require.main === module) {
  require('dotenv').config();
  const { sequelize } = require('../../config/database');
  runChecks(sequelize)
    .then(async (r) => {
      const ids = Object.fromEntries(Object.entries(r).map(([k, rows]) => [k, rows.map((x) => x.id)]));
      console.log('@@' + JSON.stringify(ids));
      await sequelize.close(); process.exit(0);
    })
    .catch((e) => { console.error(e.message); process.exit(1); });
}
