#!/usr/bin/env node
// send-welcome-back — 가입 뒤 멈춘 고객 7곳에 «사람이 한 번 묻는» 메일 (2026-12-22 · D76 · docs/marketing/WINBACK_STRATEGY_2026-12-22.md §9)
//
// Irene 승인 2026-12-22: 견본을 관리자 메일함으로 먼저 보내 보낸 주소가 help@planq.kr 로 찍히는지 확인 → 맞을 때만 고객 발송.
// ★ 자동으로 돌지 않는다(크론·라우트 없음). 대상은 TARGETS 뿐 — 한 곳에 평생 한 번(EmailLog 로 막는다).
// ★ 보내기 직전 다시 본다(skipReason): 계정 상태 · 이메일 확인 · 7일 넘게 안 들어옴 · 주소 차단. 한국 08~21시만.
//
//   node scripts/send-welcome-back.js            # 보기만(기본)
//   node scripts/send-welcome-back.js --sample   # 견본 3통 → SAMPLE_TO(관리자 본인 메일함, 고정)
//   node scripts/send-welcome-back.js --apply    # 고객 발송
require('dotenv').config();

const TEMPLATE = 'welcome_back';
const TARGETS = { 7: 'first', 11: 'first', 12: 'used', 14: 'first', 18: 'first', 23: 'first', 27: 'first' };
const SAMPLE_TO = 'irene@gmate.co.kr';   // 인자로 받지 않는다 — 견본이 고객에게 갈 길을 만들지 않는다
const FROM = 'help@planq.kr';
const IDLE_MS = 7 * 24 * 3600 * 1000;
const GAP_MS = 5000;

/** 보내지 않을 이유(없으면 null). last = 마지막 접속 */
function skipReason({ user, last, now, blocked }) {
  if (!user || user.status !== 'active' || user.deletion_requested_at || user.anonymized_at || user.is_ai || user.is_guest) return '계정 상태';
  if (!user.email_verified_at) return '이메일 미확인';
  if (blocked) return '주소 차단';
  if (!last || now - new Date(last).getTime() < IDLE_MS) return '그 사이 다시 들어옴';
  return null;
}

function kstHour(d) {
  return Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Seoul', hour: '2-digit', hourCycle: 'h23' }).format(d));
}
const inHours = (d) => { const h = kstHour(d); return h >= 8 && h < 21; };

async function main(args) {
  const nodemailer = require('nodemailer');
  const { Business, User, EmailLog } = require('../models');
  const { lastSessionUseMap, laterOf } = require('../services/lastActive');
  const svc = require('../services/emailService');
  const { renderWelcomeBack } = require('../services/welcomeBackMail');
  const APPLY = args.includes('--apply');
  const SAMPLE = args.includes('--sample');
  if (APPLY && SAMPLE) throw new Error('--sample 과 --apply 는 같이 쓰지 않는다');

  const tx = (APPLY || SAMPLE) ? (() => {
    if (svc.emailSendingDisabled() || !process.env.SMTP_HOST || !process.env.SMTP_USER) throw new Error('이 서버는 메일 발송이 꺼져 있다');
    return nodemailer.createTransport({
      host: process.env.SMTP_HOST, port: parseInt(process.env.SMTP_PORT, 10) || 587, secure: false,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD },
      connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 30000,
    });
  })() : null;
  const logo = svc.getLogoAttachment();
  // 사람이 보내고 답장을 받는 글이라 자동발송 헤더를 붙이지 않는다(문의 회신 sendInquiryReplyEmail 과 같은 까닭)
  const send = (to, m) => tx.sendMail({
    from: `"PlanQ" <${FROM}>`, replyTo: FROM, to, subject: m.subject, html: m.html, text: m.text,
    ...(logo ? { attachments: [logo] } : {}),
  });

  if (SAMPLE) {
    for (const [lang, kind] of [['ko', 'first'], ['en', 'first'], ['en', 'used']]) {
      const r = await send(SAMPLE_TO, renderWelcomeBack(lang, kind));
      console.log(`견본 ${lang}/${kind} → ${SAMPLE_TO} · ${r.response}`);
    }
    return;
  }

  const list = await Business.findAll({ where: { id: Object.keys(TARGETS).map(Number), deleted_at: null }, attributes: ['id', 'owner_id'], order: [['id', 'ASC']] });
  let sent = 0;
  for (const b of list) {
    if (APPLY && !inHours(new Date())) { console.log('한국 08~21시 밖 — 여기서 멈춤'); break; }
    const u = await User.findByPk(b.owner_id);   // 한 곳씩 새로 읽는다 — 도는 동안 돌아온 사람을 거른다
    const last = u ? (laterOf(u.last_login_at, (await lastSessionUseMap([u.id])).get(Number(u.id)) || null) || u.created_at || u.createdAt) : null;
    const why = skipReason({ user: u, last, now: Date.now(), blocked: u ? svc.emailBlockReason(u.email) : null });
    if (why) { console.log(`ws ${b.id} 건너뜀 — ${why}`); continue; }
    // 상태와 무관하게 기록이 있으면 안 보낸다 — 나갔는지 모르는 것(중간에 멈춤)을 두 번 보내는 쪽이 더 나쁘다
    if (await EmailLog.count({ where: { template: TEMPLATE, related_entity_type: 'user', related_entity_id: u.id } })) { console.log(`ws ${b.id} 건너뜀 — 이미 보냄`); continue; }
    const lang = u.language === 'en' ? 'en' : 'ko';
    const mail = renderWelcomeBack(lang, TARGETS[b.id]);
    console.log(`ws ${b.id} [${lang}/${TARGETS[b.id]}] ${APPLY ? '' : `${u.email} `}${mail.subject}`);
    if (!APPLY) continue;
    const log = await EmailLog.create({
      to_email: u.email, subject: mail.subject, status: 'failed', error_message: 'sending',
      template: TEMPLATE, related_entity_type: 'user', related_entity_id: u.id,
    });
    try {
      const r = await send(u.email, mail);
      sent += 1;
      console.log(`   보냄 · ${r.response}`);
      await log.update({ status: 'sent', error_message: null });
    } catch (e) {
      console.log(`   실패 — ${e.message}`);
      await log.update({ error_message: String(e.message).slice(0, 1000) }).catch(() => null);
      console.log('첫 실패에서 멈춤 — 나머지 곳을 «실패» 로 잠그지 않는다');
      break;
    }
    await new Promise((r) => setTimeout(r, GAP_MS));
  }
  console.log(APPLY ? `보냄 ${sent}통` : '보기만 — 보내지 않음');
}

module.exports = { skipReason, inHours, TARGETS, SAMPLE_TO, FROM };

if (require.main === module) {
  main(process.argv.slice(2)).then(() => process.exit(0)).catch((e) => { console.error('중단:', e.message); process.exit(1); });
}
