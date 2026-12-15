// PlanQ 안내방 — 워크스페이스 하나 → 사람마다 하나(2026-12-15, docs/GUIDE_ROOM_PER_USER_DESIGN.md · Fable PER-USER · Irene «권고대로»). 멱등.
//   1) support_rooms.user_id 칸 추가(NULL 허용)
//   2) 옛 방(user_id NULL)의 주인을 정한다 — 메시지는 옮기지도 지우지도 않는다
//      · 워크스페이스 사람이 한 명만 쓴 방 → 그 사람(아직 활성 사람 멤버일 때)
//      · 아무도 안 썼거나 2명 이상 쓴 방 → 대표(owner_id · 활성 사람 멤버가 아니면 첫 대표/관리자)
//      · 주인이 아닌 참여자 행(열어 봄 포함)은 뺀다 — 뺀 행은 감사 support.room_split(old_value)에 남겨 되돌릴 수 있다
//        (그 사람들은 다음에 Q talk 을 열 때 자기 빈 방을 새로 받는다)
//      · 주인을 못 정한 방(사람 멤버 0)은 NULL 로 둔다 — 화면·관리자 목록이 찾지 않는다. 개수만 출력.
//   3) UNIQUE (business_id) → (business_id, user_id). 모델이 user_id 를 SELECT 하므로 PM2 reload 전.
//   2-b) 매번: 주인이 정해진 방의 주인 아닌 참여자 행을 치운다(감사 support.room_prune) — 배포 중 reload 전 창에서 옛 코드
//        (joinManagers)가 대표·관리자를 다시 넣은 것을 지운다. 그래서 배포 스크립트가 reload **뒤에 한 번 더** 돌린다(Fable 완료 검증 차단 1).
//   ★ 그 사람에게 이미 방이 있으면(옛 코드가 reload 전 만든 NULL 방 · 주인 없던 방에 사람이 돌아옴) 그 방은 NULL 로 두고
//     참여자만 비운다 — 예외로 죽어 배포를 세우지 않는다(차단 2). 주인 없는 방은 access_scope 가 아무에게도 열지 않는다.
//   --dry 면 무엇을 할지만 출력한다. 재조회로 판정, 미충족이면 exit 1.
//   롤백: 코드만 되돌리면 안 된다 — 옛 코드는 business_id 로 방 하나를 아무거나 잡아 joinManagers 로 대표·관리자를 **멤버 방에** 넣는다.
//         되돌리려면 먼저 멤버 방(대표 방이 아닌 것)을 user_id NULL 로 두고 참여자를 비운 뒤(멤버 글은 남는다), 대표 방만 user_id 를 NULL 로 → 옛 UNIQUE → 코드.
require('dotenv').config();
const { sequelize } = require('../config/database');
const { writeAudit } = require('../services/auditService');

const DRY = process.argv.includes('--dry');
const TAG = '[migrate-support-room-per-user]';
const q = (sql, replacements = {}) => sequelize.query(sql, { replacements, type: sequelize.QueryTypes.SELECT });

async function hasCol(col) {
  const r = await q(`SELECT COUNT(*) n FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'support_rooms' AND COLUMN_NAME = :col`, { col });
  return Number(r[0].n) > 0;
}
async function hasIndex(name) {
  const r = await q(`SELECT COUNT(*) n FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'support_rooms' AND INDEX_NAME = :name`, { name });
  return Number(r[0].n) > 0;
}

/** 활성 사람 멤버(대표·관리자·멤버)인가 */
async function activeHuman(bizId, userId) {
  if (!userId) return false;
  const r = await q(`SELECT bm.role FROM business_members bm JOIN users u ON u.id = bm.user_id AND u.is_ai = 0
    WHERE bm.business_id = :b AND bm.user_id = :u AND bm.removed_at IS NULL AND bm.role IN ('owner','admin','member') LIMIT 1`, { b: bizId, u: userId });
  return r.length > 0;
}

async function ownerOf(bizId) {
  const b = await q('SELECT owner_id FROM businesses WHERE id = :b', { b: bizId });
  const ownerId = b[0] && b[0].owner_id;
  if (ownerId && await activeHuman(bizId, ownerId)) return Number(ownerId);
  const r = await q(`SELECT bm.user_id FROM business_members bm JOIN users u ON u.id = bm.user_id AND u.is_ai = 0
    WHERE bm.business_id = :b AND bm.removed_at IS NULL AND bm.role IN ('owner','admin')
    ORDER BY bm.role = 'owner' DESC, bm.id ASC LIMIT 1`, { b: bizId });
  return r[0] ? Number(r[0].user_id) : null;
}

(async () => {
  try {
    // 1) 칸
    if (!(await hasCol('user_id'))) {
      if (DRY) console.log(`${TAG} (dry) support_rooms.user_id 추가 예정`);
      else { await sequelize.query('ALTER TABLE support_rooms ADD COLUMN user_id INT NULL AFTER business_id'); console.log(`${TAG} support_rooms.user_id 추가`); }
    } else console.log(`${TAG} user_id 이미 있음 — skip`);

    // 2) 주인 정하기 (user_id NULL 인 방만 — 두 번 돌려도 같다)
    const rooms = (await hasCol('user_id'))
      ? await q('SELECT id, business_id, conversation_id FROM support_rooms WHERE user_id IS NULL ORDER BY id')
      : await q('SELECT id, business_id, conversation_id FROM support_rooms ORDER BY id');
    const stat = { single: 0, owner_empty: 0, owner_shared: 0, unowned: 0, skipped_has_room: 0, removed_rows: 0, pruned_rows: 0 };
    for (const room of rooms) {
      const senders = (await q(`SELECT DISTINCT m.sender_id FROM messages m JOIN users u ON u.id = m.sender_id AND u.is_ai = 0
          WHERE m.conversation_id = :c AND m.is_ai = 0 AND m.kind = 'text'
            AND (m.meta IS NULL OR JSON_EXTRACT(m.meta, '$.platform_staff') IS NULL)`, { c: room.conversation_id }))
        .map((r) => Number(r.sender_id));
      let userId = null; let why;
      if (senders.length === 1 && await activeHuman(room.business_id, senders[0])) { userId = senders[0]; why = 'single'; }
      else { userId = await ownerOf(room.business_id); why = senders.length >= 2 ? 'owner_shared' : 'owner_empty'; }
      if (!userId) { stat.unowned += 1; console.log(`${TAG} 방 ${room.id}(ws ${room.business_id}) 주인 못 정함 — NULL 유지`); continue; }
      // 그 사람에게 이미 방이 있다 → 이 방은 주인 없이 두고 참여자만 비운다(예외 금지 — 차단 2)
      if (await hasCol('user_id')) {
        const taken = (await q('SELECT id FROM support_rooms WHERE business_id = :b AND user_id = :u', { b: room.business_id, u: userId }))[0];
        if (taken) {
          stat.skipped_has_room += 1;
          const parts = await q('SELECT id, user_id, role, is_viewer FROM conversation_participants WHERE conversation_id = :c', { c: room.conversation_id });
          console.log(`${TAG} 방 ${room.id}(ws ${room.business_id}) → 사람 ${userId} 는 이미 방 ${taken.id} 가 있음 — NULL 유지 · 참여자 ${parts.length}행 비움`);
          if (!DRY && parts.length) {
            await sequelize.transaction(async (transaction) => {
              await sequelize.query('DELETE FROM conversation_participants WHERE conversation_id = :c', { replacements: { c: room.conversation_id }, transaction });
              await writeAudit({ businessId: room.business_id, action: 'support.room_split', targetType: 'support_room', targetId: room.id,
                oldValue: { conversation_id: room.conversation_id, removed_participants: parts }, newValue: { user_id: null, why: 'has_room', existing_room_id: taken.id } }, { transaction });
            });
            stat.removed_rows += parts.length;
          }
          continue;
        }
      }
      stat[why] += 1;
      const others = await q(`SELECT id, user_id, role, is_viewer FROM conversation_participants
        WHERE conversation_id = :c AND user_id <> :u`, { c: room.conversation_id, u: userId });
      const hasOwnerRow = (await q(`SELECT id, is_viewer FROM conversation_participants WHERE conversation_id = :c AND user_id = :u`,
        { c: room.conversation_id, u: userId }))[0];
      console.log(`${TAG} 방 ${room.id}(ws ${room.business_id}) → 사람 ${userId} (${why} · 쓴 사람 ${senders.length} · 뺄 참여자 ${others.length})`);
      if (DRY) continue;
      await sequelize.transaction(async (transaction) => {
        if (others.length) {
          await sequelize.query('DELETE FROM conversation_participants WHERE conversation_id = :c AND user_id <> :u',
            { replacements: { c: room.conversation_id, u: userId }, transaction });
          // 감사 행은 공용 입구로(보관 스탬프 retain_until · 마스킹) — 같은 트랜잭션 안
          await writeAudit({ businessId: room.business_id, action: 'support.room_split', targetType: 'support_room', targetId: room.id,
            oldValue: { conversation_id: room.conversation_id, removed_participants: others }, newValue: { user_id: userId, why } }, { transaction });
          stat.removed_rows += others.length;
        }
        // 주인은 참여자여야 한다(열어 봄 행이면 참여자로 올린다 · 없으면 만든다)
        if (!hasOwnerRow) {
          await sequelize.query(`INSERT INTO conversation_participants (conversation_id, user_id, role, is_viewer, joined_at, created_at)
              VALUES (:c, :u, 'member', 0, NOW(), NOW())`, { replacements: { c: room.conversation_id, u: userId }, transaction });
        } else if (Number(hasOwnerRow.is_viewer) === 1) {
          await sequelize.query('UPDATE conversation_participants SET is_viewer = 0 WHERE id = :id', { replacements: { id: hasOwnerRow.id }, transaction });
        }
        await sequelize.query('UPDATE support_rooms SET user_id = :u WHERE id = :id AND user_id IS NULL', { replacements: { u: userId, id: room.id }, transaction });
      });
    }
    console.log(`${TAG} 방 ${rooms.length}개 — 한 사람 ${stat.single} · 빈 방→대표 ${stat.owner_empty} · 여럿이 쓴 방→대표 ${stat.owner_shared} · 주인 없음 ${stat.unowned} · 이미 방 있어 건너뜀 ${stat.skipped_has_room} · 뺀 참여자 행 ${stat.removed_rows}`);

    // 2-b) 주인 정해진 방의 주인 아닌 참여자 — 매번 치운다(reload 전 옛 코드가 넣은 행)
    if (await hasCol('user_id')) {
      const strays = await q(`SELECT sr.id room_id, sr.business_id, sr.conversation_id, sr.user_id owner_id, p.id, p.user_id, p.role, p.is_viewer
          FROM support_rooms sr JOIN conversation_participants p ON p.conversation_id = sr.conversation_id
         WHERE sr.user_id IS NOT NULL AND p.user_id <> sr.user_id ORDER BY sr.id`);
      const byRoom = new Map();
      for (const r of strays) { if (!byRoom.has(r.room_id)) byRoom.set(r.room_id, []); byRoom.get(r.room_id).push(r); }
      for (const [roomId, rows] of byRoom) {
        const r0 = rows[0];
        console.log(`${TAG} 방 ${roomId}(ws ${r0.business_id}) 주인 ${r0.owner_id} 아닌 참여자 ${rows.length}행 치움`);
        if (DRY) continue;
        await sequelize.transaction(async (transaction) => {
          await sequelize.query('DELETE FROM conversation_participants WHERE id IN (:ids)', { replacements: { ids: rows.map((x) => x.id) }, transaction });
          await writeAudit({ businessId: r0.business_id, action: 'support.room_prune', targetType: 'support_room', targetId: roomId,
            oldValue: { conversation_id: r0.conversation_id, removed_participants: rows.map(({ id, user_id, role, is_viewer }) => ({ id, user_id, role, is_viewer })) },
            newValue: { user_id: r0.owner_id } }, { transaction });
        });
        stat.pruned_rows += rows.length;
      }
    }
    console.log(`${TAG} 주인 아닌 참여자 치움 ${stat.pruned_rows}행`);
    if (DRY) { await sequelize.close(); process.exit(0); }

    // 3) UNIQUE 바꾸기 — 새것 먼저(그 사이에도 한 사람 한 방), 옛것 제거
    if (!(await hasIndex('uq_support_rooms_business_user'))) {
      await sequelize.query('ALTER TABLE support_rooms ADD UNIQUE INDEX uq_support_rooms_business_user (business_id, user_id)');
      console.log(`${TAG} UNIQUE (business_id, user_id) 추가`);
    }
    if (await hasIndex('uq_support_rooms_business')) {
      await sequelize.query('ALTER TABLE support_rooms DROP INDEX uq_support_rooms_business');
      console.log(`${TAG} 옛 UNIQUE (business_id) 제거`);
    }

    // 검증
    const nulls = await q('SELECT COUNT(*) n FROM support_rooms WHERE user_id IS NULL');
    const extra = await q(`SELECT COUNT(*) n FROM support_rooms sr JOIN conversation_participants p ON p.conversation_id = sr.conversation_id
      WHERE sr.user_id IS NOT NULL AND p.user_id <> sr.user_id`);
    const ok = (await hasCol('user_id')) && (await hasIndex('uq_support_rooms_business_user')) && !(await hasIndex('uq_support_rooms_business'))
      && Number(extra[0].n) === 0 && Number(nulls[0].n) === stat.unowned + stat.skipped_has_room;
    console.log(`${TAG} 주인 없는 방 ${nulls[0].n} · 주인 아닌 참여자 ${extra[0].n}`);
    if (!ok) { console.error(`${TAG} 검증 실패`); process.exit(1); }
    console.log(`${TAG} OK`);
    await sequelize.close(); process.exit(0);
  } catch (e) { console.error(`${TAG} 실패:`, e.message); process.exit(1); }
})();
