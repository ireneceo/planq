// 메일 발신자 규칙 — 학습·적용 단일 원천. LLM 0 (feedback_ai_minimal_usage).
//
// 흐름:
//   [적용] emailTriage.triageInbound 이 판정하기 전에 규칙을 먼저 본다 (규칙 > 휴리스틱).
//   [학습] 같은 발신자 2회 "답변 완료"(dismiss) → no_reply 규칙 + 그 발신자 미처리 건 일괄 정리
//          같은 발신자 2회 "스팸으로" → 도메인 spam 규칙
//          같은 도메인의 주소 3개가 no_reply → 도메인 no_reply 로 승격
//   [해제] 그 발신자에게 답장을 보내면 → 규칙 즉시 삭제 (사람이 대응한다 = 더 강한 신호)
//
// 안전장치:
//   - 규칙은 원본 메일을 지우지 않는다. 분류만 바꾼다 → 규칙 삭제 시 즉시 원상복구.
//   - 워크스페이스 격리 (business_id 필수).
//   - 학습 근거(evidence)를 남겨 사용자가 "왜 이렇게 분류됐는지" 볼 수 있게 한다.
const { Op } = require('sequelize');
const { MailSenderRule, EmailThread, EmailMessage } = require('../models');

const DISMISS_THRESHOLD = 2;      // 같은 발신자 N회 "답변 완료" → no_reply 학습
const SPAM_THRESHOLD = 2;         // 같은 발신자 N회 "스팸" → 도메인 spam 학습
const DOMAIN_PROMOTE_THRESHOLD = 3; // 같은 도메인의 주소 N개가 no_reply → 도메인 승격

function normalizeEmail(v) {
  const s = String(v || '').trim().toLowerCase();
  const m = s.match(/<([^>]+)>/);          // "이름 <a@b.com>" 형태 대응
  const addr = (m ? m[1] : s).trim();
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(addr) ? addr : null;
}

function domainOf(email) {
  const e = normalizeEmail(email);
  return e ? e.split('@')[1] : null;
}

/**
 * 이 발신자에 적용되는 규칙 (주소 규칙 우선, 없으면 도메인 규칙).
 * @returns {Promise<MailSenderRule|null>}
 */
async function findRuleFor(businessId, fromEmail, ctx = {}) {
  if (!businessId) return null;
  const addr = normalizeEmail(fromEmail);
  const dom = addr ? domainOf(addr) : null;

  // 주소·도메인 규칙과 문구 규칙을 한 번에 읽는다(#344).
  //   문구 규칙은 pattern 이 주소가 아니라 **찾을 말**이라 DB 로 못 좁힌다 — 워크스페이스 규칙은
  //   많아야 수십 개라 전부 읽어 여기서 판정하는 편이 단순하고 빠르다.
  // ctx.rules — 미리 읽어 둔 이 워크스페이스 규칙 전부(재판정이 수천 통을 돌 때 메일마다 묻지 않게). 같은 술어로 거른다.
  const rules = Array.isArray(ctx.rules)
    ? ctx.rules.filter((r) => (r.pattern_type === 'address' && r.pattern === addr)
      || (r.pattern_type === 'domain' && r.pattern === dom) || r.pattern_type === 'keyword')
    : await MailSenderRule.findAll({
      where: {
        business_id: businessId,
        [Op.or]: [
          ...(addr ? [{ pattern_type: 'address', pattern: addr }] : []),
          ...(dom ? [{ pattern_type: 'domain', pattern: dom }] : []),
          { pattern_type: 'keyword' },
        ],
      },
    });
  if (rules.length === 0) return null;

  const subject = String(ctx.subject || '').toLowerCase();
  const body = String(ctx.bodyText || '').toLowerCase();
  const hitsKeyword = (r) => {
    const needle = String(r.pattern || '').toLowerCase().trim();
    if (!needle) return false;
    switch (r.match_field) {
      case 'subject': return subject.includes(needle);
      case 'body': return body.includes(needle);
      case 'any': return subject.includes(needle) || body.includes(needle);
      // from 인데 keyword 타입 — 주소 문자열 안에 그 말이 들어가는가(예: 'noreply')
      default: return String(fromEmail || '').toLowerCase().includes(needle);
    }
  };

  // 구체적인 것이 먼저다: 주소 → 문구 → 도메인.
  //   문구가 도메인보다 앞인 이유는, 도메인 규칙은 "이 회사 메일 전반" 이라는 넓은 붓이고
  //   문구는 사용자가 콕 집어 지정한 것이기 때문이다(#344 "무조건 중요하게").
  const byAddr = rules.find((r) => r.pattern_type === 'address');
  if (byAddr) return byAddr;
  const byKeyword = rules.filter((r) => r.pattern_type === 'keyword').find(hitsKeyword);
  if (byKeyword) return byKeyword;
  return rules.find((r) => r.pattern_type === 'domain') || null;
}

/** 규칙 적중 기록 (통계·투명성용, best-effort) */
async function recordHit(rule) {
  try {
    await rule.update({ hit_count: (rule.hit_count || 0) + 1, last_hit_at: new Date() });
  } catch { /* 통계 실패가 메일 수신을 막으면 안 된다 */ }
}

/**
 * 규칙을 triage 결과에 적용. 규칙이 없으면 원본 그대로 반환.
 * @param {object} triaged - emailTriage.triageInbound 결과
 * @returns {Promise<object>} { ...triaged, rule_applied?: {id, pattern, verdict} }
 */
async function applyRules(businessId, fromEmail, triaged, ctx = {}) {
  // 규칙 조회가 실패해도 기본 분류(휴리스틱)는 살려야 한다 — 규칙만 skip (fail-open).
  //   옛 구조는 여기서 throw 하면 cron 의 catch 가 triage 결과를 통째로 버려, 규칙 DB 오류 하나가
  //   메일 분류 전체를 무효화했다 (Fable 경고 4).
  let rule = null;
  try {
    rule = await findRuleFor(businessId, fromEmail, ctx);
  } catch (e) {
    console.warn('[mailSenderRules] 규칙 조회 실패 — 기본 분류 유지:', e.message);
    return triaged;
  }
  if (!rule) return triaged;

  const out = { ...triaged, criterion: 'rule', rule_applied: { id: rule.id, pattern: rule.pattern, verdict: rule.verdict } };
  // #344 — 중요 표시는 분류와 별개 축이다. 표시는 기존 별표(is_starred)를 그대로 쓴다.
  if (rule.mark_important) out.mark_important = true;
  switch (rule.verdict) {
    case 'no_reply':
      out.triage = triaged.triage === 'spam' ? 'spam' : 'automated';
      out.reply_needed = false;
      break;
    case 'always_reply':
      // 자동화 헤더가 붙어 있어도 사람이 챙겨야 하는 발신자 (예: 자동발송이지만 대응 필요한 고객사 시스템)
      out.triage = 'human';
      out.reply_needed = out.status === 'open' || out.status === 'uncertain';
      break;
    case 'marketing':
      out.triage = 'marketing';
      out.reply_needed = false;
      break;
    case 'spam':
      out.triage = 'spam';
      out.status = 'spam';
      out.reply_needed = false;
      break;
    case 'review':
      // #344 — "확인 권장에 오게". 답장까지 요구하지는 않지만 눈으로 봐야 하는 것.
      out.triage = out.triage === 'spam' ? 'uncertain' : out.triage;
      out.status = 'uncertain';
      out.reply_needed = false;
      out.uncertain_reason = 'rule';
      break;
    default:
      break;
  }
  if (!ctx.noRecord) await recordHit(rule);   // 미리보기(세기만)는 적중 수를 올리지 않는다
  return out;
}

/** 이 워크스페이스에서 그 발신자가 보낸 스레드들 (마지막 inbound 발신자 기준) */
async function threadsFromSender(businessId, addr) {
  const msgs = await EmailMessage.findAll({
    where: { business_id: businessId, direction: 'inbound', from_email: addr },
    attributes: ['thread_id'],
    group: ['thread_id'],
  });
  return msgs.map((m) => m.thread_id).filter(Boolean);
}

/**
 * 학습 신호 — 사용자가 "답변 완료"(dismiss) 를 눌렀다.
 * 같은 발신자를 DISMISS_THRESHOLD 회 이상 눌렀으면 no_reply 규칙을 만든다.
 * @returns {Promise<{learned: boolean, rule?: object, cleaned?: number}>}
 */
async function onDismissReply({ businessId, fromEmail, threadId, subject, userId, confirm = false }) {
  const addr = normalizeEmail(fromEmail);
  if (!businessId || !addr) return { learned: false };

  // 이미 규칙이 있으면 학습 불필요 — 단 **반대 규칙**(항상 답변 필요·확인 권장)이면 세어서 갈아 끼운다(2026-10-15).
  //   여태 어떤 규칙이든 있으면 멈춰서, «답변 필요로» 학습된 주소는 두 번 «답변 불필요» 해도 되돌릴 길이 없었다.
  const existing = await findRuleFor(businessId, addr);
  if (existing && !(existing.pattern_type === 'address' && OPPOSITE.no_reply.includes(existing.verdict))) {
    return { learned: false, rule: existing.toJSON() };
  }

  // ★ 2026-10-22 (Fable) — **아는 상대**(고객·멤버·우리가 메일 보낸 적 있음·우리 메시지에 회신함)는 배우지 않는다.
  //   이 버튼은 «밖에서 답했다» 가 기본 뜻이라, 아는 상대에게서 «앞으로 안 묻는다» 를 배우면 정반대가 된다
  //   (운영 ws17: 진행 중 사건의 고객 corkworld@ 를 «답변 완료» 두 번에 답장 불필요로 배워 다음 메일부터 답변 필요에서 빠졌다).
  //   판정이 실패하면 배우지 않는다 — 규칙 생성이 되돌리기 어려운 쪽이다. 아는 상대의 자동 안내는 설정의 명시 규칙으로 막는다.
  try {
    if (await require('./emailImapCron').isKnownContact(businessId, addr, { strict: true })) {
      return { learned: false, reason: 'known_contact' };
    }
  } catch (e) {
    console.warn('[mailSenderRules] known-contact check failed — 학습 안 함:', e.message);
    return { learned: false, reason: 'known_check_failed' };
  }

  // 이 발신자의 dismiss 이력 — reply_needed_reason='dismissed' 인 스레드 수로 센다
  const senderThreadIds = await threadsFromSender(businessId, addr);
  if (senderThreadIds.length === 0) return { learned: false };

  const dismissedCount = await EmailThread.count({
    where: {
      business_id: businessId,
      id: { [Op.in]: senderThreadIds },
      reply_needed_reason: 'dismissed',
    },
  });
  if (dismissedCount < DISMISS_THRESHOLD) return { learned: false, progress: dismissedCount };
  // ★ 2026-12-08 (Irene «이런 짓은 하기 전에 자동으로 적용한다고 물어봐야지») — 문턱에 닿아도 **묻기만** 한다.
  //   규칙은 사람이 «앞으로도 그렇게» 를 눌렀을 때(confirm) 만든다. 묻는 줄에 옮겨질 수를 같이 싣는다.
  if (!confirm) {
    const wouldMove = await EmailThread.count({ where: { business_id: businessId, id: { [Op.in]: senderThreadIds }, reply_needed: true } });
    return { learned: false, ready: true, progress: dismissedCount, threshold: DISMISS_THRESHOLD, would_move: wouldMove };
  }

  // 학습 — no_reply 규칙 생성
  const dismissedThreads = await EmailThread.findAll({
    where: { business_id: businessId, id: { [Op.in]: senderThreadIds }, reply_needed_reason: 'dismissed' },
    attributes: ['id', 'subject'],
    limit: 5,
  });
  if (existing) await removeRules(businessId, [existing]);
  const rule = await MailSenderRule.create({
    business_id: businessId,
    pattern: addr,
    pattern_type: 'address',
    verdict: 'no_reply',
    source: 'learned',
    created_by: userId || null,
    evidence: {
      signal: `dismiss_x${dismissedCount}`,
      thread_ids: dismissedThreads.map((t) => t.id),
      subjects: dismissedThreads.map((t) => String(t.subject || '').slice(0, 80)),
      learned_at: new Date().toISOString(),
    },
  });

  // 그 발신자의 남은 "답변 필요" 일괄 정리 (원본은 그대로 — 분류만 해제)
  //   ★ rule_id 를 반드시 함께 찍는다 — 이게 없으면 (a) "규칙으로 자동 분류됨" 뱃지가 안 붙어
  //     사용자는 자기가 챙기던 문의가 이유 없이 사라진 것으로 보이고, (b) 규칙 삭제 시 복구
  //     대상으로 찾을 수조차 없다 (Fable BLOCK 1·2).
  const [cleaned] = await EmailThread.update(
    { reply_needed: false, reply_needed_at: null, reply_needed_reason: 'rule', rule_id: rule.id },
    { where: { business_id: businessId, id: { [Op.in]: senderThreadIds }, reply_needed: true } }
  );

  // 같은 도메인의 주소가 여럿 no_reply 면 도메인으로 승격
  await maybePromoteDomain(businessId, addr, userId);

  return { learned: true, rule: rule.toJSON(), cleaned: cleaned || 0 };
}

/** 같은 도메인 주소 N개가 no_reply → 도메인 규칙으로 승격 (개별 주소 규칙은 유지) */
async function maybePromoteDomain(businessId, addr, userId) {
  const dom = domainOf(addr);
  if (!dom) return null;
  const already = await MailSenderRule.findOne({
    where: { business_id: businessId, pattern: dom, pattern_type: 'domain' },
  });
  if (already) return null;

  const sameDomain = await MailSenderRule.findAll({
    where: {
      business_id: businessId,
      pattern_type: 'address',
      verdict: 'no_reply',
      pattern: { [Op.like]: `%@${dom}` },
    },
    attributes: ['id', 'pattern'],
  });
  if (sameDomain.length < DOMAIN_PROMOTE_THRESHOLD) return null;

  return MailSenderRule.create({
    business_id: businessId,
    pattern: dom,
    pattern_type: 'domain',
    verdict: 'no_reply',
    source: 'learned',
    created_by: userId || null,
    evidence: {
      signal: `domain_promote_from_${sameDomain.length}_addresses`,
      addresses: sameDomain.map((r) => r.pattern),
      learned_at: new Date().toISOString(),
    },
  });
}


/**
 * 규칙 해제 시 원상복구 — 이 규칙 때문에 분류가 바뀐 스레드를 되돌린다.
 *
 * "규칙을 지우면 원래대로 돌아갑니다" 는 사용자에게 한 약속이다. rule_id 만 지우면
 * reply_needed=false 가 그대로 남아 그 메일들은 영영 "답변 필요" 로 안 돌아온다 (Fable BLOCK 2·3).
 * 삭제 경로(DELETE 라우트)와 답장 경로(onReplySent) 가 반드시 이 함수를 공유해야 한다.
 *
 * @returns {Promise<number>} 복구된 스레드 수
 */
async function restoreThreadsForRule(businessId, ruleId, verdict) {
  if (!businessId || !ruleId) return 0;

  // ★ 2026-09-10 — 되돌리기는 **규칙이 한 일의 반대**여야 한다.
  //   여태 verdict 와 무관하게 전부 `reply_needed = true` 로 올렸다. 숨긴 규칙(no_reply·marketing·
  //   spam)에는 맞지만, **확인 권장으로 올린 규칙(review)** 을 지우면 답변 필요가 아니었던 메일이
  //   답변 필요로 새로 켜진다 — 지우는 행동이 목록을 늘리는 꼴이다(숫자 배지 계약도 깨진다).
  //   소급 적용(applyRuleToExisting)이 생겨 review 규칙이 수백 건에 rule_id 를 남기므로,
  //   이 구분 없이는 규칙 하나를 지웠다가 답변 필요가 폭증한다.
  const hidWork = ['no_reply', 'marketing', 'spam'].includes(verdict);
  let restored = 0;
  if (hidWork) {
    // 규칙이 "답장 불필요/마케팅/스팸" 으로 숨겼던 것 → 다시 답변 필요로 되돌린다
    const [n] = await EmailThread.update(
      { reply_needed: true, reply_needed_reason: 'rule_removed', rule_id: null },
      {
        where: {
          business_id: businessId,
          rule_id: ruleId,
          reply_needed_reason: 'rule',
          status: { [Op.notIn]: ['spam', 'archived'] },
        },
      }
    );
    restored = n || 0;
  } else {
    // 올린 규칙(review·always_reply) → 올린 것만 내린다. 답변 필요를 새로 켜지 않는다.
    // ★ 2026-12-08 — always_reply 는 **답변 필요만** 켰다(폴더 상태는 그대로 두고, 스팸만 open 으로 꺼냈다).
    //   그런데 되돌리기가 review 와 같이 status 'open'·uncertain_reason null 로 덮어 확인 권장 메일이 자동 폴더로 떨어졌다
    //   (운영 ws1 help@ 652건 실측). 한 일의 반대만 한다 — 이 규칙이 켠 답변 필요만 끈다(소급 때 스팸함·이미 답변 필요는 표시하지 않는다).
    if (verdict === 'always_reply') {
      // 이 규칙이 켠 것(reason 'rule')만 끈다. 상태(확인 권장·스팸 등)는 규칙이 바꾸지 않았으니 그대로 둔다.
      const [a] = await EmailThread.update(
        { reply_needed: false, reply_needed_at: null, reply_needed_reason: null, rule_id: null },
        { where: { business_id: businessId, rule_id: ruleId, reply_needed_reason: 'rule' } }
      );
      await EmailThread.update({ rule_id: null }, { where: { business_id: businessId, rule_id: ruleId } });
      return a || 0;
    }
    const [n] = await EmailThread.update(
      { status: 'open', uncertain_reason: null, reply_needed: false, reply_needed_reason: 'rule_removed', rule_id: null },
      {
        where: {
          business_id: businessId,
          rule_id: ruleId,
          reply_needed_reason: 'rule',
          status: { [Op.notIn]: ['spam', 'archived'] },
        },
      }
    );
    restored = n || 0;
  }

  // 스팸 규칙이 스팸함으로 보낸 것 → 인박스로 되돌린다
  if (verdict === 'spam') {
    await EmailThread.update(
      { status: 'open', rule_id: null },
      { where: { business_id: businessId, rule_id: ruleId, status: 'spam' } }
    );
  }

  // 남은 표시(뱃지)는 전부 정리 — 없는 규칙을 가리키는 뱃지가 남으면 안 된다
  await EmailThread.update(
    { rule_id: null },
    { where: { business_id: businessId, rule_id: ruleId } }
  );

  return restored || 0;
}

/**
 * 이 규칙에 **걸리는 기존 스레드**를 찾는다 (미리보기·소급 적용 공용).
 *
 * ★ 2026-09-10 (Irene): "메일이 자동발송이어도 실제 운영하고 있는 에어비앤비 알림메일이나
 *   우리가 운영중인 곳의 문의메일 알림 … [확인권장]에 넣어줘야지."
 *   규칙을 만들 수는 있었지만 **이미 받은 메일에는 아무 일도 일어나지 않았다** — 삭제할 때는
 *   되돌리는데(restoreThreadsForRule) 추가할 때는 소급이 없었다. 그래서 규칙을 만들어도
 *   에어비앤비 알림은 자동·마케팅 폴더에 그대로 있었다. 만드는 문과 되돌리는 문을 대칭으로 만든다.
 *
 * ★ 사람이 이미 판단한 것은 건드리지 않는다 — "답변 완료"(dismissed)·"확인 완료"(handled)·
 *   보관(archived). 재판정 스크립트(scripts/retriage-mail.js)와 같은 기준이다.
 */
async function threadsMatchingRule(businessId, rule, { limit = 1000, accountIds = null } = {}) {
  if (!businessId || !rule || !rule.pattern) return [];
  // accountIds — 이 메일함들 안에서만(미리보기·소급 적용을 행위자가 볼 수 있는 메일함으로 좁힐 때 · 2026-12-21 ⑬). null = 워크스페이스 전체.
  if (Array.isArray(accountIds) && !accountIds.length) return [];
  const pattern = String(rule.pattern).toLowerCase();
  const type = rule.pattern_type || 'address';
  const field = rule.match_field || (type === 'keyword' ? 'any' : 'from');

  // ★ 2026-10-15 (Fable 게이트 ②) — **손으로 옮긴 것(manual)도 뺀다.** 학습 규칙이 사람이 두 번 올린 바로 그
  //   스레드에 rule_id 를 박으면, 규칙을 지울 때(«되돌리기») 그 스레드까지 자동 폴더로 떨어져 사람의 행동이 지워졌다.
  //   재판정의 제외 술어(services/mailRetriage.eligibleWhere)와 같은 뜻이다.
  const threadWhere = {
    business_id: businessId,
    ...(Array.isArray(accountIds) ? { account_id: { [Op.in]: accountIds.map(Number) } } : {}),
    status: { [Op.notIn]: ['archived'] },
    [Op.and]: [
      { [Op.or]: [
        { reply_needed_reason: null },
        { reply_needed_reason: { [Op.notIn]: ['dismissed', 'handled', 'manual'] } },
      ] },
      { [Op.or]: [{ uncertain_reason: null }, { uncertain_reason: { [Op.ne]: 'manual' } }] },
    ],
  };

  // 문구 규칙이 제목만 볼 때는 스레드 제목으로 바로 좁힌다(메시지 조인 불필요).
  const like = `%${pattern}%`;
  let msgWhere = { direction: 'inbound' };
  if (type === 'address') msgWhere.from_email = pattern;
  else if (type === 'domain') msgWhere.from_email = { [Op.like]: `%@${pattern}` };
  else if (field === 'from') msgWhere.from_email = { [Op.like]: like };
  else if (field === 'subject') msgWhere.subject = { [Op.like]: like };
  else if (field === 'body') msgWhere.body_text = { [Op.like]: like };
  else msgWhere[Op.or] = [{ subject: { [Op.like]: like } }, { body_text: { [Op.like]: like } }, { from_email: { [Op.like]: like } }];

  const rows = await EmailThread.findAll({
    where: threadWhere,
    include: [{ model: EmailMessage, as: 'messages', required: true, where: msgWhere, attributes: [] }],
    attributes: ['id', 'subject', 'status', 'reply_needed', 'reply_needed_reason', 'uncertain_reason', 'triage', 'rule_id'],
    order: [['last_message_at', 'DESC']],
    limit,
    subQuery: false,
    group: ['EmailThread.id'],
  });
  return rows;
}

/**
 * 규칙이 스레드에 남기는 **결과 필드**. applyRules(신규 메일)의 switch 와 같은 뜻을 스레드 컬럼으로 옮긴 것.
 *   두 곳이 갈라지면 "새로 온 메일과 이미 있던 메일이 다른 폴더에 있는" 상태가 된다.
 */
function threadFieldsForVerdict(verdict, thread, ruleId) {
  const base = { rule_id: ruleId };
  switch (verdict) {
    case 'review':      // 확인 권장으로 올린다 — 답장 상대는 없지만 눈으로 봐야 하는 것
      // ★ 2026-12-08 — 이미 확인 권장·스팸함·답변 필요인 것은 건드리지 않는다. 표시하면 되돌릴 때(open·답변 끔) 원래 상태를 잃는다.
      if (thread.status === 'uncertain' || thread.status === 'spam' || thread.reply_needed) return null;
      return { ...base, status: 'uncertain', uncertain_reason: 'rule', reply_needed: false, reply_needed_reason: 'rule' };
    case 'always_reply':
      // ★ 2026-12-08 (Fable 차단 B-1·B-2) — **이 규칙이 켤 것만** 표시한다. 이미 답변 필요인 것에 'rule' 을 덮으면
      //   규칙을 지울 때 원래 답변 필요까지 꺼졌다. 스팸함 메일은 꺼내지 않는다(새로 온 메일의 applyRules 도 상태를 안 바꾼다) —
      //   꺼내면 되돌릴 때 «규칙이 꺼낸 것» 과 «사람이 스팸 해제한 것» 을 가를 수 없다.
      if (thread.reply_needed || thread.status === 'spam') return null;
      return { ...base, reply_needed: true, reply_needed_reason: 'rule' };
    case 'no_reply':
      // ★ 2026-12-08 — 답변 필요였던 것만 끈다. 원래 답변 필요가 아니던 것에 'rule' 을 찍으면 규칙을 지울 때 전부 답변 필요로 켜진다.
      if (!thread.reply_needed) return null;
      return { ...base, reply_needed: false, reply_needed_reason: 'rule', triage: thread.triage === 'spam' ? 'spam' : 'automated' };
    case 'marketing':
      return { ...base, triage: 'marketing', status: 'open', reply_needed: false, reply_needed_reason: 'rule', uncertain_reason: null };
    case 'spam':
      return { ...base, status: 'spam', reply_needed: false, reply_needed_reason: 'rule' };
    default:
      return null;
  }
}

/** 소급 적용이 **바꿀** 스레드 수 — applyRuleToExisting 과 같은 대상·같은 «이미 같으면 건너뜀» (쓰기 없음). */
async function countWouldApply(businessId, ruleLike) {
  const rows = await threadsMatchingRule(businessId, ruleLike);
  let n = 0;
  for (const th of rows) {
    const fields = threadFieldsForVerdict(ruleLike.verdict, th, null);
    if (!fields) continue;
    delete fields.rule_id;
    if (!Object.entries(fields).every(([k, v]) => th[k] === v)) n++;
  }
  return n;
}

/** 규칙을 **이미 받은 메일에 소급 적용**한다. @returns {{matched:number, changed:number}} */
async function applyRuleToExisting(businessId, rule, { accountIds = null } = {}) {
  const rows = await threadsMatchingRule(businessId, rule, { accountIds });
  let changed = 0;
  for (const th of rows) {
    const fields = threadFieldsForVerdict(rule.verdict, th, rule.id);
    if (!fields) continue;
    if (rule.mark_important) fields.is_starred = true;
    // 이미 같은 상태면 건드리지 않는다(멱등) — 갱신 시각만 흔들리면 목록 정렬이 이유 없이 바뀐다.
    const same = Object.entries(fields).every(([k, v]) => th[k] === v || (k === 'rule_id' && th.rule_id === v));
    if (same) continue;
    await th.update(fields);
    changed++;
  }
  return { matched: rows.length, changed };
}

// ── 학습 확대 (2026-10-15, docs/MAIL_CRITERIA_DESIGN.md §5) ──
//   «답변 필요로» 2회 → 그 주소 always_reply · «확인 권장으로» 2회 → 그 주소 review.
//   **주소만** 배운다(도메인 승격 없음 — 역할 주소가 많은 회사 도메인 전체를 답변 필요로 만들면 950건 문제가 돌아온다).
//   새 규칙이 생기면 그 주소의 **반대 규칙**(숨기는 규칙)은 지운다 — 지우는 것은 삭제 라우트와 같은 복구를 거친다.
const MARK_THRESHOLD = 2;
const OPPOSITE = {
  no_reply: ['always_reply', 'review'],
  always_reply: ['no_reply', 'marketing', 'spam'],
  review: ['no_reply', 'marketing'],
};

/** 규칙들을 지운다 — 삭제 라우트·답장 경로와 같은 복구(restoreThreadsForRule)를 거친다. */
async function removeRules(businessId, rules) {
  let restored = 0;
  for (const r of rules) restored += await restoreThreadsForRule(businessId, r.id, r.verdict);
  if (rules.length) await MailSenderRule.destroy({ where: { id: rules.map((r) => r.id), business_id: businessId } });
  return restored;
}

/**
 * 사람이 손으로 폴더를 옮긴 것에서 배운다 — 같은 보낸 사람을 MARK_THRESHOLD 회 옮기면 주소 규칙.
 * @param {'always_reply'|'review'} verdict
 * @returns {Promise<{learned:boolean, progress?:number, threshold:number, rule?:object, removed?:number, applied?:object}>}
 */
async function learnFromMark({ businessId, fromEmail, userId, verdict, confirm = false }) {
  const addr = normalizeEmail(fromEmail);
  if (!businessId || !addr || !OPPOSITE[verdict]) return { learned: false, threshold: MARK_THRESHOLD };
  const dom = domainOf(addr);

  const mine = await MailSenderRule.findOne({ where: { business_id: businessId, pattern_type: 'address', pattern: addr } });
  if (mine && mine.verdict === verdict) return { learned: false, threshold: MARK_THRESHOLD, rule: mine.toJSON() };

  const senderThreadIds = await threadsFromSender(businessId, addr);
  if (senderThreadIds.length === 0) return { learned: false, progress: 0, threshold: MARK_THRESHOLD };
  const markWhere = verdict === 'always_reply'
    ? { reply_needed_reason: 'manual' }
    : { uncertain_reason: 'manual' };
  const count = await EmailThread.count({ where: { business_id: businessId, id: { [Op.in]: senderThreadIds }, ...markWhere } });
  if (count < MARK_THRESHOLD) return { learned: false, progress: count, threshold: MARK_THRESHOLD };
  // ★ 2026-12-08 (Irene: 자동메일 하나를 두 번 «답변 필요로» 올렸더니 묻지도 않고 그 주소 메일 652건이 답변 필요로 쏟아졌다 —
  //   «이런 짓은 하기 전에 자동으로 적용한다고 물어봐야지») — 문턱에 닿으면 **묻기만** 하고, 사람이 «앞으로도 그렇게» 를
  //   눌렀을 때(confirm) 규칙을 만들고 이미 받은 메일에 적용한다. 묻는 줄에 옮겨질 수를 그대로 싣는다(미리보기 수 = 옮긴 수).
  if (!confirm) {
    const wouldMove = await countWouldApply(businessId, { pattern: addr, pattern_type: 'address', verdict });
    return { learned: false, ready: true, progress: count, threshold: MARK_THRESHOLD, would_move: wouldMove };
  }

  // 반대 규칙(이 주소 · 숨기는 쪽이면 이 도메인도) 해제 + 이 주소에 다른 판정 규칙이 있으면 그것도 갈아 끼운다
  //   (주소 규칙은 (business_id, pattern) 이 유일하다 — 남겨 두면 새 규칙 생성이 중복으로 실패한다. Fable 비차단 지적).
  const opp = await MailSenderRule.findAll({
    where: {
      business_id: businessId,
      verdict: { [Op.in]: OPPOSITE[verdict] },
      [Op.or]: [
        { pattern_type: 'address', pattern: addr },
        ...(dom ? [{ pattern_type: 'domain', pattern: dom }] : []),
      ],
    },
  });
  if (mine && !opp.some((r) => r.id === mine.id)) opp.push(mine);
  const removed = opp.length;
  await removeRules(businessId, opp);

  const marked = await EmailThread.findAll({
    where: { business_id: businessId, id: { [Op.in]: senderThreadIds }, ...markWhere },
    attributes: ['id', 'subject'], limit: 5,
  });
  const rule = await MailSenderRule.create({
    business_id: businessId,
    pattern: addr,
    pattern_type: 'address',
    verdict,
    source: 'learned',
    created_by: userId || null,
    evidence: {
      signal: `${verdict === 'always_reply' ? 'mark_reply' : 'mark_review'}_x${count}`,
      thread_ids: marked.map((t) => t.id),
      subjects: marked.map((t) => String(t.subject || '').slice(0, 80)),
      learned_at: new Date().toISOString(),
    },
  });
  // 이미 받은 그 주소의 열린 메일에도 적용(사람이 판단한 것은 제외 — applyRuleToExisting 의 기준).
  const applied = await applyRuleToExisting(businessId, rule).catch(() => ({ matched: 0, changed: 0 }));
  return { learned: true, threshold: MARK_THRESHOLD, rule: rule.toJSON(), removed, applied };
}

/** 학습 신호 — "스팸으로" 2회 → 도메인 spam 규칙 */
async function onMarkSpam({ businessId, fromEmail, userId, confirm = false }) {
  const addr = normalizeEmail(fromEmail);
  const dom = domainOf(addr);
  if (!businessId || !addr || !dom) return { learned: false };

  const existing = await MailSenderRule.findOne({
    where: { business_id: businessId, pattern: dom, pattern_type: 'domain', verdict: 'spam' },
  });
  if (existing) return { learned: false, rule: existing.toJSON() };

  const spamCount = await EmailThread.count({
    where: { business_id: businessId, status: 'spam' },
    include: [{
      model: EmailMessage, as: 'messages', required: true,
      where: { direction: 'inbound', from_email: { [Op.like]: `%@${dom}` } },
      attributes: [],
    }],
    distinct: true,
  });
  if (spamCount < SPAM_THRESHOLD) return { learned: false, progress: spamCount };
  // 2026-12-08 — 도메인 전체가 앞으로 스팸함으로 가는 규칙이다. 다른 학습과 같이 **묻고** 만든다(Fable 비차단 1).
  if (!confirm) return { learned: false, ready: true, progress: spamCount, threshold: SPAM_THRESHOLD, would_move: 0, domain: dom };

  const rule = await MailSenderRule.create({
    business_id: businessId,
    pattern: dom,
    pattern_type: 'domain',
    verdict: 'spam',
    source: 'learned',
    created_by: userId || null,
    evidence: { signal: `spam_x${spamCount}`, learned_at: new Date().toISOString() },
  });
  return { learned: true, rule: rule.toJSON() };
}

/**
 * 반대 신호 — 그 발신자에게 답장을 보냈다.
 * 사람이 직접 대응한다는 뜻이므로 no_reply/marketing/spam 규칙을 즉시 해제한다 (학습보다 강한 신호).
 * @returns {Promise<{removed: number}>}
 */
async function onReplySent({ businessId, toEmails }) {
  const addrs = (Array.isArray(toEmails) ? toEmails : [toEmails])
    .map(normalizeEmail).filter(Boolean);
  if (!businessId || addrs.length === 0) return { removed: 0, restored: 0 };
  const doms = [...new Set(addrs.map(domainOf).filter(Boolean))];

  const targets = await MailSenderRule.findAll({
    where: {
      business_id: businessId,
      verdict: { [Op.in]: ['no_reply', 'marketing', 'spam'] },
      [Op.or]: [
        { pattern_type: 'address', pattern: { [Op.in]: addrs } },
        { pattern_type: 'domain', pattern: { [Op.in]: doms } },
      ],
    },
  });
  if (targets.length === 0) return { removed: 0, restored: 0 };

  // 삭제 경로와 같은 복구를 거친다 — 뱃지 고아·영구 숨김 방지 (Fable BLOCK 3)
  let restored = 0;
  for (const r of targets) {
    restored += await restoreThreadsForRule(businessId, r.id, r.verdict);
  }
  const removed = await MailSenderRule.destroy({ where: { id: targets.map((r) => r.id) } });
  return { removed, restored, rules: targets.map((r) => ({ id: r.id, pattern: r.pattern, pattern_type: r.pattern_type, verdict: r.verdict, source: r.source || null })) };
}

module.exports = {
  learnFromMark,
  countWouldApply,
  removeRules,
  MARK_THRESHOLD,
  findRuleFor,
  restoreThreadsForRule,
  threadsMatchingRule,
  applyRuleToExisting,
  threadFieldsForVerdict,
  applyRules,
  onDismissReply,
  onMarkSpam,
  onReplySent,
  normalizeEmail,
  domainOf,
  DISMISS_THRESHOLD,
  SPAM_THRESHOLD,
  DOMAIN_PROMOTE_THRESHOLD,
};
