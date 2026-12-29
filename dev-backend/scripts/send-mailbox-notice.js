// 공용 메일함 주소 = 로그인 이메일 안내 — 한 번짜리(2026-12-29 Irene «배포 뒤 보내기» · 상황판 askmy8ok6afd5).
//   받는 사람 = 정해 둔 세 워크스페이스의 살아 있는 대표. 지금도 해당하는 곳만(그 사이 연결을 끊었으면 안 보낸다). 다른 곳으로 넓히지 않는다.
//   다시 돌려도 이미 받은 주소·**사람**은 건너뛴다(email_logs status sent) — 안내대로 로그인 이메일을 바꾼 사람에게 또 가지 않게.
//   2027-01-31 뒤에는 안 보낸다 — 배포 단계가 남아 있어도 나중에 생긴 대표에게 옛 안내가 가지 않게.
// 사용:  node scripts/send-mailbox-notice.js            (미리보기 — 워크스페이스·수만)
//        node scripts/send-mailbox-notice.js --deploy   (배포 스크립트용 — 정상 확인 뒤에)
//        시험: --ws=6 (개발 DB 에서만)
require('dotenv').config({ quiet: true });
const { QueryTypes } = require('sequelize');
const { sequelize } = require('../config/database');
const { EmailLog, PlatformSetting } = require('../models');
const mail = require('../services/emailService');

const TEMPLATE = 'mailbox_notice_2026_12';
const UNTIL = Date.parse('2027-01-31T15:00:00Z');
const LOCK = 'planq_mailbox_notice';
const wsArg = (process.argv.find((x) => x.startsWith('--ws=')) || '').slice(5);
const WS = wsArg && process.env.NODE_ENV !== 'production' ? [Number(wsArg)] : [1, 5, 17];
const SEND = process.argv.includes('--deploy');
const log = (...a) => console.log('[mailbox-notice]', ...a);

const SUBJECT = '공용 메일함과 로그인 이메일이 같은 주소입니다';
const p = (t) => `<p style="margin:12px 0 0;font-size:14px;color:#334155;line-height:1.7;">${mail.escapeHtml(t)}</p>`;
const html = () => mail.emailWrap({
  title: SUBJECT, lang: 'ko',
  body: `${p('안녕하세요, PlanQ입니다.')}
    ${p('Q mail에 연결한 회사 공용 메일함 주소가 PlanQ 로그인 이메일로도 쓰이고 있어 안내드립니다.')}
    ${p('메일함 보안을 강화했습니다. 이제 PlanQ가 보내는 로그인 코드와 비밀번호 재설정 메일은 Q mail에 내용이 보이지 않습니다. 필요할 때는 원래 쓰시던 메일 앱에서 확인해 주세요.')}
    ${p('두 가지를 권해 드립니다.')}
    ${p('1. 로그인 이메일을 본인만 보는 주소로 바꿔 주세요. (프로필 > 이메일)')}
    ${p('2. 설정 > 회사 메일함 > 볼 수 있는 사람에서 꼭 필요한 분만 골라 주세요. 다른 회사에서 온 인증 메일은 이 메일함을 보는 분 모두에게 보입니다.')}
    ${p('궁금한 점은 이 메일에 답장해 주세요.')}`,
});

(async () => {
  let code = 0;
  try {
    const rows = await sequelize.query(
      `SELECT DISTINCT b.id ws, u.id uid, LOWER(TRIM(u.email)) email FROM businesses b
         JOIN business_members m ON m.business_id = b.id AND m.role = 'owner' AND m.removed_at IS NULL
         JOIN users u ON u.id = m.user_id AND u.status = 'active' AND u.is_ai = 0 AND u.is_guest = 0
        WHERE b.id IN (:ws) AND b.deleted_at IS NULL AND EXISTS (
          SELECT 1 FROM email_accounts a JOIN users x ON x.email = a.email AND x.status = 'active'
           WHERE a.business_id = b.id AND a.owner_user_id IS NULL AND a.is_active = 1)
        ORDER BY b.id, u.id`, { replacements: { ws: WS }, type: QueryTypes.SELECT });
    if (SEND) {
      if (Date.now() > UNTIL) { log('기한이 지나 보내지 않음'); process.exit(0); }
      const [[lock]] = await sequelize.query('SELECT GET_LOCK(?, 0) ok', { replacements: [LOCK] });
      if (!Number(lock.ok)) { log('다른 실행이 보내는 중 — 보내지 않음'); process.exit(1); }
    }
    const done = await EmailLog.findAll({ where: { template: TEMPLATE, status: 'sent' }, attributes: ['to_email', 'related_entity_id'], raw: true });
    const got = (r) => done.some((d) => String(d.to_email).toLowerCase() === r.email || Number(d.related_entity_id) === Number(r.uid));
    const seen = new Set();
    const targets = rows.filter((r) => !got(r) && !seen.has(r.email) && seen.add(r.email) && !mail.emailBlockReason(r.email));
    log(`대표 ${rows.length}명 · 이미 받음 ${rows.filter(got).length} · 보낼 사람 ${targets.length} (워크스페이스 ${[...new Set(targets.map((t) => t.ws))].join(',') || '없음'})`);
    if (targets.length > 10) { log('10명이 넘는다 — 예상과 달라 보내지 않음'); process.exit(1); }
    if (!SEND) { log('미리보기만 함'); process.exit(0); }
    // 안내 내용이 참이어야 보낸다 — 가리기가 들어간 코드가 여기 있는가
    if (!require('fs').readFileSync(require.resolve('../services/emailImapCron'), 'utf8').includes('redactParsed(parsed')) { log('가리기 코드가 없다 — 보내지 않음'); process.exit(1); }
    const ps = await PlatformSetting.findOne({ attributes: ['support_email'], raw: true });   // «답장해 주세요» 가 닿는 곳 = 고객지원 주소
    const replyTo = (ps && ps.support_email) || undefined;
    let ok = 0;
    for (const t of targets) {
      const r = await mail.sendEmail({ to: t.email, subject: SUBJECT, html: html(), replyTo, template: TEMPLATE, relatedEntityType: 'user', relatedEntityId: t.uid });
      if (r) ok += 1; else code = 2;
    }
    log(`끝 — 보냄 ${ok} · 실패 ${targets.length - ok}`);
  } catch (e) { log('실패:', e.message); code = 1; }
  process.exit(code);
})();
