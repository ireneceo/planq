// «보기 권한 안내» 한 번짜리 — 2026-12-15 ADMIN_VISIBILITY(docs/ADMIN_VISIBILITY_DESIGN.md · Fable 설계 §3·§6).
//   권한 술어(특정 멤버는 대표·관리자에게도 닫힘)와 채팅 «대표·관리자 열람 가능» 표시가 운영에 나간 **직후** 한 번 돌린다.
//   받는 사람 = 살아 있는 워크스페이스의 사람 멤버(대표·관리자·멤버) 전원 — 각자 안내방에 Cue 이름으로 1줄. 고객·게스트·AI 제외.
//   푸시·메일 없음(안내방 배지만). 다시 돌려도 이미 받은 방은 건너뛴다(meta.support_notice 멱등).
//
// 사용:  node scripts/send-visibility-notice.js                         (미리보기 — 사람 수만, 아무것도 안 씀)
//        node scripts/send-visibility-notice.js --send --confirm=<수>    (미리보기의 «대상» 수를 그대로 적어야 쓴다)
//        node scripts/send-visibility-notice.js --send --only-ws=6 --confirm=<수>   (한 워크스페이스만 — 시험용)
//        node scripts/send-visibility-notice.js --deploy                (배포 스크립트용 — 확인 수 없이 쓴다 · 멱등이라 다시 돌아도 0)
require('dotenv').config();
const { Op } = require('sequelize');
const { sequelize } = require('../config/database');
const { BusinessMember, Business } = require('../models');
const NOTICE = 'visibility_rules';
const arg = (k) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : null; };
const DEPLOY = process.argv.includes('--deploy');
const SEND = process.argv.includes('--send') || DEPLOY;
const CONFIRM = Number(arg('confirm'));
const ONLY_WS = Number(arg('only-ws')) || null;

(async () => {
  try {
    const alive = await Business.findAll({ where: { deleted_at: null, ...(ONLY_WS ? { id: ONLY_WS } : {}) }, attributes: ['id'] });
    const ids = alive.map((b) => b.id);
    const rows = ids.length ? await BusinessMember.findAll({
      where: { business_id: { [Op.in]: ids }, role: { [Op.in]: ['owner', 'admin', 'member'] }, user_id: { [Op.ne]: null } },
      attributes: ['business_id', 'user_id'], order: [['business_id', 'ASC'], ['user_id', 'ASC']],
    }) : [];
    console.log(`[visibility-notice] 워크스페이스 ${ids.length} · 대상(사람×워크스페이스) ${rows.length}`);
    if (!SEND) { console.log(`[visibility-notice] 미리보기만 했습니다. 쓰려면 --send --confirm=${rows.length}`); await sequelize.close(); process.exit(0); }
    if (!DEPLOY && CONFIRM !== rows.length) { console.error(`[visibility-notice] --confirm 이 대상 수 ${rows.length} 와 다릅니다 — 쓰지 않았습니다.`); await sequelize.close(); process.exit(1); }
    const { postOnceNotice } = require('../services/supportRoom');
    const tally = {};
    for (const r of rows) {
      const k = await postOnceNotice(r.business_id, r.user_id, NOTICE).catch((e) => { console.warn('  실패', r.business_id, r.user_id, e.message); return 'error'; });
      tally[k] = (tally[k] || 0) + 1;
    }
    console.log('[visibility-notice] 끝 —', JSON.stringify(tally));
    await sequelize.close(); process.exit(tally.error ? 2 : 0);
  } catch (e) { console.error('[visibility-notice] 실패:', e.message); process.exit(1); }
})();
