// PlanQ 안내방 «기능 안내»(2026-12-11, docs/GUIDE_ROOM_FEATURE_TOUR_DESIGN.md · Fable DESIGN-FIX) — 멱등.
//   support_rooms 에 칸 3개(NULL 허용 · 백필 없음):
//     tour_intro_at  — 첫 말 걸기(어떤 일 하세요? / 자랑 기능 볼까요?)를 쓴 시각. 조건부 UPDATE 로 한 번만(여러 탭 동시 열기)
//     last_tip_at    — 방이 마지막으로 Cue 기능 안내 한 줄을 받은 시각. 방당 하루 1줄의 원자적 문
//     tour_tips_sent — 이미 보낸 메뉴 팁 키 JSON 배열(방 단위 — 누가 열었는지는 남기지 않는다)
//   모델이 SELECT 하므로 PM2 reload 전. 재조회로 판정, 미충족이면 exit 1. 롤백: 코드만 되돌린다(칸은 남겨도 무해).
require('dotenv').config();
const { sequelize } = require('../config/database');

async function hasCol(col) {
  const [r] = await sequelize.query(`SELECT COUNT(*) n FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'support_rooms' AND COLUMN_NAME = ?`, { replacements: [col] });
  return Number(r[0].n) > 0;
}

(async () => {
  try {
    const cols = [
      ['tour_intro_at', 'DATETIME NULL'],
      ['last_tip_at', 'DATETIME NULL'],
      ['tour_tips_sent', 'JSON NULL'],
    ];
    for (const [c, def] of cols) {
      if (await hasCol(c)) { console.log(`[migrate-support-room-tour] ${c} 이미 있음 — skip`); continue; }
      await sequelize.query(`ALTER TABLE support_rooms ADD COLUMN ${c} ${def}`);
      console.log(`[migrate-support-room-tour] support_rooms.${c} 추가`);
    }
    for (const [c] of cols) if (!(await hasCol(c))) { console.error('[migrate-support-room-tour] 검증 실패', c); process.exit(1); }
    console.log('[migrate-support-room-tour] OK');
    await sequelize.close(); process.exit(0);
  } catch (e) { console.error('[migrate-support-room-tour] 실패:', e.message); process.exit(1); }
})();
