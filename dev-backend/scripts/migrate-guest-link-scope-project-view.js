#!/usr/bin/env node
// guest_links.scope ENUM 끝에 'project_view' append — 프로젝트 «보기 전용» 외부 링크(고객 지정 없음, 대화 탭 없음). 멱등.
//
//   Irene 2026-12-05 «프로젝트 링크 생성이 왜 고객사 이름으로만 만들 수 있어? 보기만 되는 거 원래 되지 않아?» → «권고대로»
//   Fable 설계 판정(2026-12-05 DESIGN-READY): 종류는 **새 scope 값**으로 가른다 — conversation_id NULL 에 뜻을 싣지 않는다
//   (resolveGuestToken 의 «workspace 가 아닌데 방이 없으면 닫는다» fail-closed 를 지키려고).
//
// ★ **코드 배포 전에** 돌린다. ENUM 값이 없는 상태로 새 코드가 올라가 보기 전용을 발급하면 1265 로 죽는다.
// ★ **끝에 붙인다** — MySQL ENUM 은 순서 = 정수. 기본값 'conversation' 그대로(이미 나간 링크는 한 줄도 안 바뀐다).
// ★ conversation_id NULL 허용은 migrate-guest-link-scope-workspace.js 가 이미 했다 — 그것이 먼저 돌아 있어야 한다.
//
// 사용:  node scripts/migrate-guest-link-scope-project-view.js         (적용)
//        node scripts/migrate-guest-link-scope-project-view.js --dry   (무엇을 할지만 출력)
require('dotenv').config();
const { sequelize } = require('../config/database');

const DRY = process.argv.includes('--dry');
const log = (...a) => console.log('[guest-link-project-view]', ...a);

(async () => {
  try {
    const [[col]] = await sequelize.query("SHOW COLUMNS FROM guest_links WHERE Field = 'scope'");
    if (!col || !/'workspace'/.test(String(col.Type))) {
      console.error('[guest-link-project-view] 실패: scope 에 workspace 가 없다 — migrate-guest-link-scope-workspace.js 를 먼저 돌려라');
      process.exit(1);
    }
    const [[convCol]] = await sequelize.query("SHOW COLUMNS FROM guest_links WHERE Field = 'conversation_id'");
    if (!convCol || String(convCol.Null).toUpperCase() !== 'YES') {
      console.error('[guest-link-project-view] 실패: conversation_id 가 NULL 불가 — migrate-guest-link-scope-workspace.js 를 먼저 돌려라');
      process.exit(1);
    }
    // 대화방 FK 의 삭제 규칙을 기록한다(Fable — SET NULL 이면 방이 지워질 때 다른 링크가 «방 없음» 이 된다. 지금 판정은 scope 로 가르므로 영향은 없다).
    const [fk] = await sequelize.query(
      "SELECT rc.CONSTRAINT_NAME, rc.DELETE_RULE FROM information_schema.REFERENTIAL_CONSTRAINTS rc "
      + "JOIN information_schema.KEY_COLUMN_USAGE k ON k.CONSTRAINT_NAME = rc.CONSTRAINT_NAME AND k.CONSTRAINT_SCHEMA = rc.CONSTRAINT_SCHEMA "
      + "WHERE rc.CONSTRAINT_SCHEMA = DATABASE() AND k.TABLE_NAME = 'guest_links' AND k.COLUMN_NAME = 'conversation_id'"
    );
    log('conversation_id FK 삭제 규칙:', JSON.stringify(fk));

    if (/'project_view'/.test(String(col.Type))) {
      log('이미 적용됨 — 하는 일 없음 · scope:', JSON.stringify(col.Type));
      const [dist] = await sequelize.query('SELECT scope, kind, COUNT(*) n FROM guest_links GROUP BY scope, kind');
      log('현재 분포:', JSON.stringify(dist));
      process.exit(0);
    }
    const sql = "ALTER TABLE guest_links MODIFY COLUMN scope "
      + "ENUM('conversation','project','workspace','project_view') NOT NULL DEFAULT 'conversation'";
    if (DRY) { log('--dry — 실행할 것:', sql); process.exit(0); }

    const [before] = await sequelize.query('SELECT scope, COUNT(*) n FROM guest_links GROUP BY scope ORDER BY scope');
    await sequelize.query(sql);
    const [after] = await sequelize.query('SELECT scope, COUNT(*) n FROM guest_links GROUP BY scope ORDER BY scope');
    log('적용 완료 · 전:', JSON.stringify(before), '· 후:', JSON.stringify(after));
    if (JSON.stringify(before) !== JSON.stringify(after)) {
      console.error('[guest-link-project-view] 경고: 분포가 바뀌었다 — 확인 필요');
      process.exit(2);
    }
    process.exit(0);
  } catch (e) {
    console.error('[guest-link-project-view] 실패:', e.message);
    process.exit(1);
  }
})();
