// saleMailRows — 미등록 메일 스레드 → 목록 한 줄. **상담 탭과 문의 후보 탭이 같이 쓴다**(2026-12-26 saleInbox 에서 옮김).
//   두 탭이 각자 줄을 만들면 이유 칩·회사 추정·답할 차례가 갈라진다. 판정은 saleInbox.classifyMailThreads 가 준 meta 를 읽기만 한다.
const { Op, literal } = require('sequelize');
const { EmailThread } = require('../models');

const clean = (s, n = 140) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);

/** 이메일 도메인으로 회사를 **추정**한다 — 무료메일은 제외(그건 개인 주소지 회사가 아니다).
 *
 * ★ 추정값이므로 화면은 이것을 **입력된 회사와 구분해서** 보여줘야 한다(estimated 플래그).
 *   도메인 목록은 services/emailTriage 의 FREE_MAIL_DOMAIN 단일 원천을 쓴다 — 베끼면 한쪽만 늘어난다.
 */
function companyFromEmail(email) {
  const addr = String(email || '').toLowerCase();
  const [local, dom] = addr.split('@');
  if (!dom || dom.length < 4) return null;
  const { FREE_MAIL_DOMAIN } = require('./emailTriage');
  if (FREE_MAIL_DOMAIN.test(dom)) return null;
  // ★ 발송 전용 주소는 회사가 아니다. 실측으로 잡았다 — no_reply@email.apple.com 을
  //   "회사: email.apple.com" 으로 내놓고 있었다. 추정이 거짓이면 안 하느니만 못하다.
  if (/^(no-?reply|donotreply|do-not-reply|mailer|bounce|postmaster|notification?s?|alerts?|news|info|admin)(\b|[-_.])/.test(local || '')) return null;
  if (/^(email|mail|mailer|notifications?|bounce|reply|em|mg|smtp)\./.test(dom)) return null;
  return { name: dom.replace(/^www\./, ''), estimated: true };
}

/** @param ids 스레드 id  @param meta classifyMailThreads().meta  → 스레드마다 한 줄(묶기는 saleMailBundle.bundleItems) */
async function buildMailRows(ids, meta, { userId = null } = {}) {
  if (!ids.length) return [];
  const { isAutomatedSenderAddress } = require('./emailTriage');
  const threads = await EmailThread.findAll({
    where: { id: { [Op.in]: ids } }, order: [['last_message_at', 'DESC']],
    // unread_count = 보는 사람 기준 0/1(services/mailRead — 화면이 같은 키를 읽는다)
    attributes: ['id', 'subject', 'last_message_at', 'last_message_preview', 'last_message_direction',
      (userId ? require('./mailRead').unreadAttribute(userId) : [literal('0'), 'unread_count']),
      'reply_needed', 'reply_needed_reason', 'created_at', 'business_id'],
  });
  // 저장된 Cue 요약의 첫 줄(있고 낡지 않은 것만) — 여기서 AI 를 부르지 않는다
  const lines = threads.length ? await require('./mailBrief').savedSummaryLines(threads[0].business_id, threads.map((t) => t.id)) : new Map();
  return threads.map((t) => {
    const m = meta.get(t.id);
    // ★ #449 D5 — 웹폼 릴레이(no-reply@…)로 온 문의를 올리면 **상대 = 릴레이 주소**로 보였다.
    //   릴레이는 사람이 아니다 — 이름·주소를 비우고 «(웹폼) 제목» 으로 보인다. 등록은 문의 추가 폼으로.
    const relay = !!(m && m.outside && m.outside.email && isAutomatedSenderAddress(m.outside.email));
    const outside = relay ? null : (m ? m.outside : null);
    return {
      source: 'email',
      id: `email:${t.id}`,
      ref: { kind: 'email_thread', id: t.id },
      who: outside?.name || outside?.email || null,
      email: outside?.email || null,
      company: companyFromEmail(outside?.email),
      title: t.subject || null,
      preview: clean(t.last_message_preview),
      at: t.last_message_at || t.created_at,
      // 확인완료한 건은 답할 차례가 아니다(meta 와 같은 판정 — 두 벌로 쓰지 않는다).
      needs_reply: !!(m && m.reply_needed),
      handled: !!(m && m.handled),
      meta: {
        unread_count: t.unread_count, direction: t.last_message_direction,
        reason: t.reply_needed_reason,
        // 왜 이 칸에 있는지 — 화면이 기준을 한 줄로 알려줄 근거다(feedback_rules_must_be_explained_briefly)
        verdict: m ? (relay ? 'webform' : m.verdict.reason) : null,
        webform: relay,
        // 메일 폴더 축(«지금 내 차례인가») — 이유 칩이 «답장함 · 상대 차례» 를 말할 근거(#450)
        mail_folder: m ? m.mail_folder : null,
        ...(lines.has(Number(t.id)) ? { ai_summary_line: lines.get(Number(t.id)) } : {}),
      },
      open_path: `/mail?thread=${t.id}`,
    };
  });
}

module.exports = { clean, companyFromEmail, buildMailRows };
