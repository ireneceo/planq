// services/mailBrief.js — 메일 한 통을 **읽지 않고도 판단**할 수 있게 만드는 브리프.
//
// Irene 2026-09-08: *"이 번역 옆에 메일 요약 및 검증이 나와서 누르면 번역 처럼 요약내용
//   간략하게 알려주고 실제 메일이 어떤 상황인지 믿어도 되는지 그리고 연결된 프로젝트나
//   고객이 있다면 추가로 어느 순간인지 알려줄 수 있어?"*
//
// ★ **검증은 지어내지 않는다.** "믿어도 되는지" 를 LLM 에게 물으면 그럴듯한 거짓말이 나온다 —
//   그리고 그 거짓말은 사용자가 첨부를 여는 근거가 된다. 신뢰 판정은 **전부 결정적 신호**로만 만든다:
//   발신 이력 · 등록 고객 여부 · 표시이름↔도메인 불일치 · 링크 텍스트↔실제 주소 불일치 ·
//   첨부 확장자 · 대량발송 헤더 · 스팸 점수 · (있으면) 인증 결과 헤더.
//   LLM 은 **요약과 다음 행동 제안**만 쓴다. 두 영역을 섞지 않는 것이 이 파일의 설계다.
//
// 회귀는 `node scripts/e2e/run.js --suite mailbrief` 가 막는다(신호마다 양성/음성 대조군).
const { Op } = require('sequelize');
const {
  EmailThread, EmailMessage, Client, Project, ProjectStage, Invoice, Task,
} = require('../models');

// ─── 신뢰 신호 ────────────────────────────────────────────────
// level 세 단계. 'danger' 하나라도 있으면 전체가 danger, 없고 warn 이 있으면 caution.
const LEVELS = { ok: 0, info: 0, warn: 1, danger: 2 };

/** 실행되면 곤란한 첨부. 이중 확장자(invoice.pdf.exe)도 여기서 걸린다. */
const RISKY_EXT = new Set([
  'exe', 'scr', 'com', 'pif', 'bat', 'cmd', 'js', 'jse', 'vbs', 'vbe', 'wsf', 'wsh',
  'lnk', 'msi', 'jar', 'ps1', 'reg', 'hta', 'cpl', 'iso', 'img',
]);

function domainOf(email) {
  // ★ `Kim <a@b.com>` 형태가 온다. 꺾쇠를 먼저 벗기지 않으면 `@([^>\s]+)$` 가
  //   끝(`>`)에 닿지 못해 **빈 문자열**이 나온다 — 그러면 첫 접촉·사칭 판정이 통째로 죽는다
  //   (카나리 `--suite mailbrief` 가 잡았다).
  const raw = String(email || '').toLowerCase().trim();
  const inAngle = raw.match(/<([^>]+)>/);
  const addr = (inAngle ? inAngle[1] : raw).trim();
  const at = addr.lastIndexOf('@');
  if (at < 0) return '';
  return addr.slice(at + 1).replace(/[>,;\s]+$/, '');
}

/** 앵커 텍스트가 주소처럼 보이는데 실제 링크가 다른 곳으로 가는가 — 피싱의 고전적 신호. */
function findLinkMismatches(html) {
  const out = [];
  if (!html) return out;
  const re = /<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  let scanned = 0;
  while ((m = re.exec(html)) && scanned < 200) {
    scanned += 1;
    const href = m[1];
    const text = String(m[2]).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    // 텍스트가 도메인/URL 처럼 보일 때만 비교한다. 평범한 문구는 원래 주소와 다르다.
    const looksLikeHost = /^(https?:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)+(\/|$)/i.test(text);
    if (!looksLikeHost) continue;
    let realHost = '';
    let shownHost = '';
    try { realHost = new URL(href, 'https://x.invalid').hostname.toLowerCase(); } catch { continue; }
    try { shownHost = new URL(text.startsWith('http') ? text : `https://${text}`).hostname.toLowerCase(); } catch { continue; }
    if (!realHost || !shownHost || realHost === 'x.invalid') continue;
    // 서브도메인 관계는 같은 곳으로 본다 (mail.planq.kr ↔ planq.kr)
    const same = realHost === shownHost
      || realHost.endsWith(`.${shownHost}`) || shownHost.endsWith(`.${realHost}`);
    if (!same) out.push({ shown: shownHost, real: realHost });
    if (out.length >= 3) break;
  }
  return out;
}

/** 헤더에서 인증 결과를 읽는다. 없으면 'unknown' — **모른다와 실패는 다르다.** */
function readAuthResult(headers) {
  const raw = String((headers && (headers['authentication-results'] || headers['received-spf'])) || '');
  if (!raw) return null;
  const low = raw.toLowerCase();
  const grab = (k) => {
    const m = low.match(new RegExp(`${k}=(\\w+)`));
    return m ? m[1] : null;
  };
  return { spf: grab('spf'), dkim: grab('dkim'), dmarc: grab('dmarc'), raw: raw.slice(0, 300) };
}

async function collectTrustSignals({ businessId, thread, message, clientRow }) {
  const signals = [];
  const add = (code, level, detail) => signals.push({ code, level, detail });
  const headers = (message.triage_headers && typeof message.triage_headers === 'object') ? message.triage_headers : {};

  // 우리가 보낸 메일은 검증 대상이 아니다.
  if (message.direction === 'outbound') {
    add('outbound', 'ok', 'our_team');
    return { level: 'ok', signals };
  }

  const from = String(message.from_email || '').toLowerCase();
  const fromDomain = domainOf(from);

  // ① 발신 이력 — 이 주소와 전에 주고받은 적이 있는가. 첫 접촉은 그 자체로 주의 신호다.
  const priorCount = await EmailMessage.count({
    where: {
      business_id: businessId, direction: 'inbound', from_email: from,
      id: { [Op.ne]: message.id },
    },
  });
  if (priorCount > 0) add('sender_history', 'ok', String(priorCount));
  else add('first_contact', 'warn', fromDomain || 'unknown');

  // ② 등록된 고객인가 — 우리 원장에 있는 상대면 신뢰도가 올라간다.
  if (clientRow) add('known_client', 'ok', clientRow.display_name || clientRow.company_name || '');

  // ③ 사칭 신호 — 숨김·방향 제어 문자 · 섞인 문자 체계 · 아는 도메인 흉내 · 표시이름의 다른 도메인(우리 이름 포함).
  //   판정은 services/mailImpersonation **한 함수**다(수집·재판정·스팸 해제와 같은 값). 옛 «표시이름에 우리 이름» 계산은
  //   여기서 지우고 그 함수로 옮겼다(같은 값의 공식 두 벌 금지). 강 = danger · 약 = warn.
  try {
    const IMP = require('./mailImpersonation');
    const ctxImp = await IMP.contextOf(businessId);
    const atts0 = Array.isArray(message.attachments) ? message.attachments : [];
    const r = IMP.assess({
      ...IMP.inputFromStored(message, atts0.map((a) => String(a.filename || a.file_name || ''))),
      ...ctxImp, known: !!clientRow,
    });
    for (const sg of (r ? r.signals : [])) add(`impersonation_${sg.code}`, sg.level === 'strong' ? 'danger' : 'warn', sg.detail);
  } catch (e) { console.warn('[mailBrief] impersonation', e.message); }

  // ④ 링크 텍스트 ↔ 실제 주소
  const mismatches = findLinkMismatches(message.body_html);
  if (mismatches.length) {
    add('link_mismatch', 'danger', mismatches.map((x) => `${x.shown}→${x.real}`).join(', '));
  }

  // ⑤ 첨부 확장자
  const atts = Array.isArray(message.attachments) ? message.attachments : [];
  // EmailAttachment 의 파일명 컬럼은 `filename` 이다(File/TaskAttachment 와 이름이 다르다).
  const risky = atts.map((a) => String(a.filename || a.file_name || ''))
    .filter((n) => RISKY_EXT.has(n.split('.').pop().toLowerCase()));
  if (risky.length) add('attachment_risk', 'danger', risky.join(', '));

  // ⑥ 대량 발송 — 위험은 아니지만 "사람이 나에게 쓴 편지" 가 아니라는 사실이 판단에 필요하다.
  if (headers['list-unsubscribe'] || headers['list-id'] || headers['feedback-id'] || headers['x-sg-eid']) {
    add('bulk_mail', 'info', 'list_headers');
  }

  // ⑦ 외부 스팸 필터 + 우리 자체 판정
  const spamStatus = String(headers['x-spam-status'] || headers['x-spam-flag'] || '');
  if (/^yes\b/i.test(spamStatus)) add('external_spam_flag', 'danger', spamStatus.slice(0, 80));
  if (thread.status === 'spam') add('marked_spam', 'danger', 'thread_status');
  else if (typeof thread.spam_score === 'number' && thread.spam_score >= 0.6) {
    add('spam_score', 'warn', String(thread.spam_score));
  }

  // ⑧ 인증 결과 — **없으면 없다고 말한다.** 모르는 것을 통과로 세지 않는다.
  const auth = readAuthResult(headers);
  if (auth) {
    const bad = ['spf', 'dkim', 'dmarc'].filter((k) => auth[k] && auth[k] !== 'pass' && auth[k] !== 'none');
    if (bad.length) add('auth_fail', 'danger', bad.map((k) => `${k}=${auth[k]}`).join(', '));
    else add('auth_pass', 'ok', ['spf', 'dkim', 'dmarc'].filter((k) => auth[k]).map((k) => `${k}=${auth[k]}`).join(', '));
  } else {
    add('auth_unknown', 'info', 'no_header');
  }

  const worst = signals.reduce((acc, s) => Math.max(acc, LEVELS[s.level] ?? 0), 0);
  return { level: worst === 2 ? 'danger' : worst === 1 ? 'caution' : 'ok', signals };
}

// ─── 연결된 맥락 — "지금 어느 순간인가" ────────────────────────
async function collectLinks({ businessId, thread }) {
  const out = { client: null, project: null, stage: null, next_action: null, invoices: [], tasks: [] };

  if (thread.client_id) {
    const c = await Client.findOne({
      where: { id: thread.client_id, business_id: businessId },
      attributes: ['id', 'display_name', 'company_name'],
    });
    if (c) out.client = { id: c.id, name: c.display_name || c.company_name || '' };
  }

  if (thread.project_id) {
    const p = await Project.findOne({
      where: { id: thread.project_id, business_id: businessId },
      attributes: ['id', 'name', 'status'],
    });
    if (p) {
      out.project = { id: p.id, name: p.name, status: p.status };
      // 거래 시퀀스 — 지금 활성 단계와 다음에 할 일. 엔진이 이미 계산해 둔 값을 그대로 쓴다
      //   (여기서 다시 계산하면 화면과 갈라진다).
      const stages = await ProjectStage.findAll({
        where: { project_id: p.id },
        attributes: ['id', 'kind', 'label', 'status', 'order_index'],
        order: [['order_index', 'ASC']],
      });
      const active = stages.find((s) => s.status === 'active')
        || stages.find((s) => s.status === 'pending');
      if (active) out.stage = { kind: active.kind, label: active.label, status: active.status };
      out.stage_progress = {
        done: stages.filter((s) => s.status === 'completed').length,
        total: stages.length,
      };
      try {
        const engine = require('./projectStageEngine');
        if (typeof engine.computeNextAction === 'function') {
          out.next_action = await engine.computeNextAction(p.id).catch(() => null);
        }
      } catch { /* 엔진이 없어도 브리프는 나와야 한다 */ }
    }
  }

  // 미결제 청구서 — 돈 이야기가 오가는 메일에서 가장 먼저 필요한 사실이다.
  const invWhere = { business_id: businessId, status: { [Op.in]: ['sent', 'overdue', 'partially_paid'] } };
  if (thread.project_id) invWhere.project_id = thread.project_id;
  else if (thread.client_id) invWhere.client_id = thread.client_id;
  if (thread.project_id || thread.client_id) {
    const invs = await Invoice.findAll({
      where: invWhere,
      attributes: ['id', 'invoice_number', 'status', 'grand_total', 'paid_amount', 'currency', 'due_date'],
      order: [['due_date', 'ASC']], limit: 5,
    });
    out.invoices = invs.map((i) => ({
      id: i.id, number: i.invoice_number, status: i.status,
      owed: Number(i.grand_total || 0) - Number(i.paid_amount || 0),
      currency: i.currency || 'KRW', due_date: i.due_date,
    }));
  }

  // 열린 업무 — 이 메일이 어디로 이어지는지
  if (thread.project_id) {
    const tasks = await Task.findAll({
      where: {
        business_id: businessId, project_id: thread.project_id,
        status: { [Op.in]: ['not_started', 'waiting', 'in_progress', 'reviewing', 'revision_requested'] },
        // 브리핑은 보는 사람을 모르고 메일 접근자 모두가 같은 결과를 본다 — 워크스페이스 공개(L3·L4) 업무만 싣는다(2026-10-12 공개 범위).
        vlevel: { [Op.in]: ['L3', 'L4'] },
      },
      attributes: ['id', 'title', 'status', 'due_date'],
      order: [['due_date', 'ASC']], limit: 5,
    });
    out.tasks = tasks.map((t) => ({ id: t.id, title: t.title, status: t.status, due_date: t.due_date }));
  }
  return out;
}

// ─── 상황 — 원장에 있는 사실만 ────────────────────────────────
function collectSituation(thread, messages, message) {
  const last = messages[messages.length - 1];
  const lastAt = last?.sent_at ? new Date(last.sent_at) : null;
  const days = lastAt ? Math.floor((Date.now() - lastAt.getTime()) / 86400000) : null;
  return {
    message_count: messages.length,
    last_direction: thread.last_message_direction || last?.direction || null,
    days_since_last: days,
    reply_needed: !!thread.reply_needed,
    reply_needed_reason: thread.reply_needed_reason || null,
    thread_status: thread.status,
    triage: thread.triage || null,
    // 이 메일이 스레드의 몇 번째인지 — "처음 온 문의" 와 "다섯 번째 재촉" 은 다른 상황이다.
    position: messages.findIndex((m) => m.id === message.id) + 1,
  };
}

/**
 * 브리프 한 건. LLM 이 안 되면 **요약만 비고 나머지는 그대로 준다** —
 * 검증·맥락은 LLM 없이 만들어지므로 AI 가 죽어도 이 기능은 죽지 않는다.
 */
// 저장된 스레드 요약(email_threads.ai_summary)이 지금도 맞는가 — 요약한 뒤로 새 메시지가 안 들어왔으면 맞다.
//   2026-10-30 (Irene: *"매번 ai 토큰 쓰는 거 아니야? … 매번 다시 생성하는 것 중 저장하면 되는 것"*) — 브리프·[요약] 이 같이 쓴다.
//   messages 는 created_at 을 가진 행이어야 한다(가져온 시각 — 옛 날짜 메일이 늦게 들어와도 잡힌다).
// 요약 지시문 판 — 판이 바뀌면 저장본을 다시 만든다(2026-11-18 «내용 요약» 판: 옛 판은 «보냈다» 만 적은 두루뭉술한 요약).
//   @3 (2026-11-24): 받은 질문 메일의 할 일을 «없음 — 답변을 기다림» 으로 뒤집던 것 — 마지막 메일 방향·답장 필요를 넘기고 안전망.
//   ※ 꼬리표 앞부분은 옛 모델 이름이지만 «지시문 판» 표지다 — 2026-12-21 모델을 gpt-6-luna 로 바꿀 때 일부러 그대로 뒀다(바꾸면 저장된 요약 전부를 다시 만든다).
const SUMMARY_MODEL_TAG = 'gpt-4o-mini@3';
const hasSavedSummary = (thread) => !!(thread.ai_summary && thread.ai_summary_at && thread.ai_summary_model === SUMMARY_MODEL_TAG);
function savedSummaryFresh(thread, messages) {
  if (!hasSavedSummary(thread)) return false;
  const at = new Date(thread.ai_summary_at).getTime();
  // ★ attributes 로 고른 created_at 은 인스턴스 속성으로 안 붙는다(m.created_at === undefined) — get() 으로 읽는다.
  //   모르면 «새 메일 있음» 으로 본다(저장본을 잘못 다시 쓰는 것보다 한 번 더 요약하는 쪽이 안전).
  return messages.every((m) => {
    const c = typeof m.get === 'function' ? m.get('created_at') : m.created_at;
    return c != null && new Date(c).getTime() <= at;
  });
}

/**
 * 목록 한 줄용 — 저장된 요약의 첫 줄(스레드 id → 글). **AI 를 부르지 않는다.** 낡은 것(요약 뒤 새 메일)은 싣지 않는다.
 *   판정은 savedSummaryFresh 와 같은 값(메일마다 created_at ≤ 요약 시각 = MAX(created_at) ≤ 요약 시각) — 스레드 수와 무관하게 조회 2번.
 *   ★ 부르는 쪽이 이미 «볼 수 있는 메일함» 으로 거른 id 만 넘긴다.
 */
async function savedSummaryLines(businessId, threadIds) {
  const out = new Map();
  const ids = [...new Set((threadIds || []).map(Number).filter(Boolean))];
  if (!ids.length) return out;
  const threads = await EmailThread.findAll({
    where: { id: { [Op.in]: ids }, business_id: businessId, ai_summary: { [Op.ne]: null }, ai_summary_model: SUMMARY_MODEL_TAG },
    attributes: ['id', 'ai_summary', 'ai_summary_at', 'ai_summary_model'],
  });
  if (!threads.length) return out;
  const { fn, col } = require('sequelize');
  const last = new Map((await EmailMessage.findAll({
    where: { business_id: businessId, thread_id: { [Op.in]: threads.map((t) => t.id) } },
    attributes: ['thread_id', [fn('MAX', col('created_at')), 'last_created']], group: ['thread_id'], raw: true,
  })).map((r) => [Number(r.thread_id), r.last_created]));
  for (const t of threads) {
    if (!savedSummaryFresh(t, [{ created_at: last.get(Number(t.id)) }])) continue;
    const line = summaryLines(t.ai_summary).summary[0];
    if (line) out.set(Number(t.id), line.slice(0, 200));
  }
  return out;
}

/** 요약·이력이 읽는 메일 칸 — ensureThreadSummary·threadSummaryView 가 같이 쓴다 */
const SUMMARY_MSG_ATTRS = ['from_name', 'from_email', 'direction', 'subject', 'body_text', 'body_html', 'created_at'];

/**
 * 스레드 요약 만들기 + 저장 — Q mail [요약] 과 Q sale [Cue 요약] 이 같이 쓴다(2026-12-29).
 *   요약한 뒤로 새 메일이 없으면 저장본을 그대로 준다(AI 안 부름). language 를 주면 그 언어로 다시 만든다.
 *   ★ 저장 시각은 **메일을 읽은 시각**이다 — AI 가 도는 동안 온 메일이 «반영됨» 으로 보이지 않게.
 * @returns {{error:string} | {content:string, at:Date, reused:boolean}}
 */
async function ensureThreadSummary({ businessId, thread, language = null }) {
  const readAt = new Date(); readAt.setMilliseconds(0);   // DB 는 초 단위(반올림) — 내림이면 같은 초에 온 메일은 «새 메일» 쪽(안전한 쪽)
  const messages = await EmailMessage.findAll({
    where: { thread_id: thread.id, business_id: businessId },
    order: [['sent_at', 'ASC'], ['id', 'ASC']], attributes: SUMMARY_MSG_ATTRS,
  });
  if (!messages.length) return { error: 'no_messages' };
  if (!language && savedSummaryFresh(thread, messages)) return { content: thread.ai_summary, at: thread.ai_summary_at, reused: true };
  let lang = language;
  if (!lang) {
    const { Business } = require('../models');
    const biz = await Business.findByPk(businessId, { attributes: ['default_language'] });
    lang = biz?.default_language || 'ko';
  }
  const out = await require('./cue_orchestrator').summarizeThread(businessId, {
    subject: thread.subject, threadText: threadTextFor(messages), language: lang, ...lastTurnOf(messages, thread),
  });
  if (out.error) return { error: out.error };
  await thread.update({ ai_summary: out.content, ai_summary_at: readAt, ai_summary_model: SUMMARY_MODEL_TAG });
  return { content: out.content, at: readAt, reused: false };
}

/** 저장된 요약을 화면 칸으로 — AI 안 부름. 없거나 옛 판이면 has_summary=false, 요약 뒤 새 메일이 있으면 stale. */
async function threadSummaryView(businessId, thread) {
  if (!hasSavedSummary(thread)) return { has_summary: false, summary: [], suggestions: [], at: null, stale: false };
  const messages = await EmailMessage.findAll({ where: { thread_id: thread.id, business_id: businessId }, attributes: ['id', 'created_at'] });
  return { has_summary: true, ...summaryLines(thread.ai_summary), at: thread.ai_summary_at, stale: !savedSummaryFresh(thread, messages) };
}

// 요약 원문 → 화면 칸. 줄 머리(SUMMARY_LABELS)로 가른다 — 옛 코드는 «다음|필요» 글자가 든 줄을 «다음 할 일» 로 옮겨
//   요약 줄이 거기 섞이거나 «다음 차례는 상대입니다» 같은 문장이 할 일로 보였다(2026-11-18 Irene).
//   «할 일 없음» 은 «없음 — 이유» 를 그대로 보여 준다(할 일 칸이 비면 «할 게 있나?» 를 다시 읽게 된다).
const OLD_BALL = /^(다음 차례는 상대입니다\.?|The other side is next to act\.?)$/;
function summaryLines(content) {
  const { SUMMARY_LABELS } = require('./cue_orchestrator');
  const heads = (k) => Object.values(SUMMARY_LABELS).map((l) => l[k]);
  const lines = String(content || '').split('\n').map((l) => l.replace(/^\s*[-•*]\s*/, '').replace(/\*\*/g, '').trim()).filter(Boolean);
  const summary = [];
  const suggestions = [];
  for (const l of lines) {
    const todoHead = heads('todo').find((h) => l.startsWith(`${h}:`));
    if (todoHead) {
      const v = l.slice(todoHead.length + 1).trim();
      if (v && !OLD_BALL.test(v)) suggestions.push(v);
      continue;
    }
    const factHead = heads('facts').find((h) => l.startsWith(`${h}:`));
    if (factHead && /^(없음|none|n\/a)(\b|\s|\.|—|$)/i.test(l.slice(factHead.length + 1).trim())) continue;
    summary.push(l);
  }
  return { summary: summary.slice(0, 8), suggestions: suggestions.slice(0, 2) };
}

// 요약에 넣을 대화 본문 — **최신 메일 우선**. 옛 방식(메일마다 앞 1500자 · 전체 앞 6000자)은 긴 답장 본문이 잘리고
//   총량을 앞에서 잘라 정작 최신 메일이 빠졌다(실측: 11,780자 학교 답장 중 1,500자만 들어가 «설명을 제공함» 만 남았다).
//   인용된 이전 메일(«On … wrote:» 아래 · «>» 줄)은 앞 메일과 겹치므로 뺀다 — 다 지워지면 원문을 쓴다.
function stripQuoted(text) {
  const t = String(text || '');
  const cut = t.search(/^(On .{0,200}wrote:|-{2,}\s*Original Message|20\d\d(년|[.\-/])[\s\S]{0,160}?(님이\s*작성|wrote):|보낸 사람:|From: .+\n(Sent|Date):)/mi);
  const head = (cut > 0 ? t.slice(0, cut) : t).split('\n').filter((l) => !/^\s*>/.test(l)).join('\n');
  return head.trim() || t;
}
function lastFromOf(messages) {
  const m = messages[messages.length - 1];
  if (!m) return null;
  return m.direction === 'outbound' ? '우리 팀' : (m.from_name || m.from_email || '상대');
}
// 마지막 메일의 보낸 쪽·방향·«답장 필요» — 요약의 «우리가 할 일» 주체를 정한다.
//   ★ thread.last_message_direction 은 쓰지 않는다 — 비어 있는 스레드가 있다(9497). 메시지 배열 마지막 행으로.
function lastTurnOf(messages, thread) {
  const m = messages[messages.length - 1];
  if (!m) return { lastFrom: null, lastDirection: null, replyNeeded: false };
  const lastDirection = m.direction === 'outbound' ? 'outbound' : 'inbound';
  return { lastFrom: lastFromOf(messages), lastDirection, replyNeeded: !!(thread && thread.reply_needed) && lastDirection === 'inbound' };
}
/** 메일 한 통의 글자 — 글자판이 비면(HTML 로만 온 메일) HTML 에서 뽑는다. Q sale 메일 이력도 이것을 쓴다. */
function mailBodyText(m) {
  if (String(m.body_text || '').trim()) return m.body_text;
  return String(m.body_html || '').replace(/<(style|script|head)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<br\s*\/?>|<\/(p|div|tr|li|h\d)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&quot;/gi, '"').replace(/&#39;/g, "'").replace(/&amp;/gi, '&')
    .replace(/[ \t]+/g, ' ');
}
function threadTextFor(messages, { latestChars = 8000, otherChars = 1500, total = 14000 } = {}) {
  const parts = [];
  let used = 0;
  for (let i = messages.length - 1; i >= 0 && used < total; i -= 1) {
    const m = messages[i];
    const who = m.direction === 'outbound' ? '우리 팀' : (m.from_name || m.from_email || '상대');
    const body = stripQuoted(mailBodyText(m).trim() || m.subject || '').replace(/\s+/g, ' ').trim();
    const room = Math.min(i === messages.length - 1 ? latestChars : otherChars, total - used);
    const piece = `${who}: ${body.length > room ? `${body.slice(0, room)} …` : body}`;
    parts.unshift(piece);
    used += piece.length;
  }
  return parts.join('\n\n');
}

// reuse=false 면 저장된 요약을 무시한다(호출자가 다른 언어를 요청했을 때 — 저장본은 워크스페이스 기본 언어다).
// 새로 만든 요약은 summary_content 로 돌려준다 — 저장은 라우트가 한다(실시간 알림과 함께).
async function buildBrief({ businessId, thread, language = 'ko', reuse = true }) {
  const messages = await EmailMessage.findAll({
    where: { thread_id: thread.id, business_id: businessId },
    order: [['sent_at', 'ASC'], ['id', 'ASC']],
    attributes: ['id', 'direction', 'from_name', 'from_email', 'subject', 'body_text', 'body_html',
      'sent_at', 'created_at', 'triage_headers'],
    include: [{ association: 'attachments', required: false, attributes: ['id', 'filename'] }],
  });
  if (!messages.length) return { error: 'no_messages' };
  // 검증은 **가장 최근 수신 메일**을 대상으로 한다 — 지금 판단해야 하는 것이 그것이다.
  const target = [...messages].reverse().find((m) => m.direction === 'inbound') || messages[messages.length - 1];

  const clientRow = thread.client_id
    ? await Client.findOne({ where: { id: thread.client_id, business_id: businessId } })
    : null;

  const [trust, links] = await Promise.all([
    collectTrustSignals({ businessId, thread, message: target, clientRow }),
    collectLinks({ businessId, thread }),
  ]);
  const situation = collectSituation(thread, messages, target);

  // 요약·제안만 LLM. 사실 관계는 위에서 이미 다 만들었다.
  let summary = null;
  let suggestions = [];
  let ai_error = null;
  let summary_content = null;
  const reused = reuse && savedSummaryFresh(thread, messages);
  if (reused) ({ summary, suggestions } = summaryLines(thread.ai_summary));
  else try {
    const threadText = threadTextFor(messages);
    const cueOrch = require('./cue_orchestrator');
    const out = await cueOrch.summarizeThread(businessId, {
      subject: thread.subject, threadText, language, ...lastTurnOf(messages, thread),
    });
    if (out.error) ai_error = out.error;
    else { ({ summary, suggestions } = summaryLines(out.content)); summary_content = out.content; }
  } catch (e) {
    ai_error = String(e.message || 'ai_failed').slice(0, 120);
  }

  return {
    thread_id: thread.id,
    message_id: target.id,
    summary, ai_error, summary_reused: reused, summary_content,
    trust, situation, links, suggestions,
    generated_at: new Date().toISOString(),
  };
}

module.exports = {
  ensureThreadSummary, threadSummaryView, savedSummaryLines, mailBodyText,
  buildBrief, savedSummaryFresh, threadTextFor, lastFromOf, lastTurnOf, summaryLines, SUMMARY_MODEL_TAG, collectTrustSignals, collectLinks, collectSituation,
  findLinkMismatches, readAuthResult, domainOf, RISKY_EXT,
};
