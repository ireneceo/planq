// Cue 에이전트 — PC 의 AI 가 찾은 업무 후보 받기 (cue_submit_candidates · docs/cue-agent/STAGE3_DESIGN.md §2)
//
//   ★ 서버는 AI 를 부르지 않는다 — PC 의 AI 가 기존 읽기 도구로 읽고 글 + 출처 id 를 낸다. 서버는 출처를 판정하고 저장만 한다.
//   ★ 새 판정을 만들지 않는다:
//     · 제출 자격 = candidateAccess.canSubmitFor(제출자가 그 후보의 정리 자격자 · 살아 있는 출처 · 정리 책임 = 제출자 한 사람)
//     · 채팅 메시지 = task_extractor.extractableMessageWhere ∧ tools/chat.STAFF_READABLE_WHERE
//     · 메일 = tools/mail.mailGate(스위치·메뉴·메일함 집합)
//   ★ 결과는 대기(pending) 후보뿐 — 밖에 닿지 않고, 사람이 등록·무시하기 전엔 업무가 아니다. 그래서 일감 없이 된다(cueOnly).
//   ★ 상한 둘(하루 30 · 대기 잔량 30)은 사람 단위 잠금(business_members 행 FOR UPDATE) 안에서 센다 — 동시 호출에도 넘지 않는다.
//   ★ 돌려주는 것은 항목별 상태와 후보 id 뿐 — 제목·원문은 돌려주지 않는다.
'use strict';
const { Op } = require('sequelize');
const { err } = require('../agent/errors');
const runner = require('./runner');

const DAILY_CAP = 30;
const BACKLOG_CAP = 30;
const CueAgentCandidateMark = () => require('../../models/CueAgentCandidateMark');

function jsonHas(col, id) {
  const { literal } = require('sequelize');
  const n = Number(id);
  return literal(`(JSON_CONTAINS(${col}, '${n}') OR JSON_CONTAINS(${col}, '"${n}"'))`);
}

async function dayStartUtc(businessId) {
  const { Business } = require('../../models');
  const { todayInTz } = require('../../utils/datetime');
  const { startOfDayUtc } = require('../todayBrief');
  const biz = await Business.findByPk(businessId, { attributes: ['id', 'timezone'] });
  const tz = (biz && biz.timezone) || 'Asia/Seoul';
  return startOfDayUtc(todayInTz(tz), tz);
}

// 출처 메시지 → { thread|conv, message } 또는 null(없는 것과 같은 모양)
async function loadSource(p, src) {
  const { EmailMessage, Message } = require('../../models');
  if (src.kind === 'mail') {
    if (!(p.scopes || []).includes('mail:read')) return null;
    let acctIds;
    try { acctIds = (await require('../agent/tools/mail').mailGate(p)).map(Number); } catch { return null; }
    const m = await EmailMessage.findOne({ where: { id: Number(src.message_id), business_id: p.businessId }, attributes: ['id', 'thread_id', 'direction'], raw: true });
    if (!m) return null;
    return { kind: 'mail', message: m, threadId: m.thread_id, acctIds };
  }
  if (src.kind === 'chat') {
    if (!(p.scopes || []).includes('chat:read')) return null;
    const { menuAllows } = require('../../middleware/menu_permission');
    if (!(await menuAllows(p.businessId, { id: p.userId, platform_role: p.platformRole || null }, 'qtalk', 'read'))) return null;
    const m0 = await Message.findOne({ where: { id: Number(src.message_id) }, attributes: ['id', 'conversation_id'], raw: true });
    if (!m0) return null;
    const { extractableMessageWhere } = require('../task_extractor');
    const { STAFF_READABLE_WHERE } = require('../agent/tools/chat');
    const m = await Message.findOne({ where: { [Op.and]: [{ id: m0.id }, extractableMessageWhere(m0.conversation_id), STAFF_READABLE_WHERE] }, attributes: ['id', 'conversation_id'], raw: true });
    if (!m) return null;
    return { kind: 'chat', message: m, convId: m.conversation_id };
  }
  return null;
}

async function isDuplicate(src, title, t) {
  const { TaskCandidate, Task } = require('../../models');
  const { titleKey } = require('../task_extractor');
  const key = titleKey(title);
  if (src.kind === 'mail') {
    const mid = src.message.id;
    if (await TaskCandidate.count({ where: { [Op.and]: [{ email_thread_id: src.threadId }, jsonHas('source_email_message_ids', mid)] }, transaction: t })) return true;
    if (await Task.count({ where: { source_email_message_id: mid }, transaction: t })) return true;
    const pend = await TaskCandidate.findAll({ where: { email_thread_id: src.threadId, status: 'pending' }, attributes: ['title'], transaction: t });
    return !!key && pend.some((c) => titleKey(c.title) === key);
  }
  const mid = src.message.id;
  if (await TaskCandidate.count({ where: { [Op.and]: [{ conversation_id: src.convId }, jsonHas('source_message_ids', mid)] }, transaction: t })) return true;
  if (await Task.count({ where: { source_message_id: mid }, transaction: t })) return true;
  const pend = await TaskCandidate.findAll({ where: { conversation_id: src.convId, status: 'pending' }, attributes: ['title'], transaction: t });
  return !!key && pend.some((c) => titleKey(c.title) === key);
}

async function submitCandidates(p, a) {
  const { sequelize } = require('../../config/database');
  const { TaskCandidate, BusinessMember } = require('../../models');
  const ca = require('../candidateAccess');
  const { sanitizeTitle } = require('../task_extractor');
  // gateWrite 밖(cueOnly)이라 이미지 꼴을 여기서 직접 거절한다
  if (runner.binaryish(a.items)) throw err('VALIDATION_ERROR', 'cue_binary_rejected', { hint: 'Text only — images and binary data are not accepted.' });
  if (!(await runner.deviceOf(p))) throw err('PERMISSION_DENIED', 'cue_device_not_registered', { hint: 'Call cue_register_device first.' });
  const user = { id: p.userId, platform_role: p.platformRole || null };
  const since = await dayStartUtc(p.businessId);
  const results = [];
  const created = [];
  const memo = ca.newMemo();

  const t = await sequelize.transaction();
  try {
    // 사람 단위 잠금 — 상한 셈과 저장이 동시 호출에서 겹치지 않게
    await BusinessMember.findOne({ where: { business_id: p.businessId, user_id: p.userId }, lock: t.LOCK.UPDATE, transaction: t });
    const Mark = CueAgentCandidateMark();
    let today = await Mark.count({ where: { business_id: p.businessId, user_id: p.userId, submitted_at: { [Op.gte]: since } }, transaction: t });
    const [[bk]] = await sequelize.query(
      `SELECT COUNT(*) n FROM cue_agent_candidate_marks m JOIN task_candidates c ON c.id = m.candidate_id
        WHERE m.business_id = ? AND m.user_id = ? AND c.status = 'pending'`, { replacements: [p.businessId, p.userId], transaction: t });
    let backlog = Number(bk.n);

    for (let i = 0; i < a.items.length; i += 1) {
      const it = a.items[i];
      if (today >= DAILY_CAP) { results.push({ index: i, status: 'daily_cap' }); continue; }
      if (backlog >= BACKLOG_CAP) { results.push({ index: i, status: 'backlog_cap' }); continue; }
      const src = await loadSource(p, it.source);
      if (!src) { results.push({ index: i, status: 'no_access' }); continue; }
      const gate = await ca.canSubmitFor(user, p.businessId,
        src.kind === 'mail' ? { kind: 'mail', email_thread_id: src.threadId } : { kind: 'chat', conversation_id: src.convId }, memo);
      if (!gate.ok) { results.push({ index: i, status: 'no_access' }); continue; }
      if (src.kind === 'mail' && !src.acctIds.includes(Number(gate.thread.account_id))) { results.push({ index: i, status: 'no_access' }); continue; }
      // 자동 추출이 켜진 출처는 그 길이 맡는다 — 두 길이 다른 제목으로 같은 일을 두 번 내지 않게
      const auto = src.kind === 'chat' ? !!gate.conv.auto_extract_enabled : ((gate.acct && gate.acct.auto_extract_scope) || 'off') !== 'off';
      if (auto) { results.push({ index: i, status: 'covered_by_auto' }); continue; }
      // 같은 출처에 두 제출·자동 추출이 겹치지 않게 출처 행을 잡는다(살아 있는 출처 조건 그대로 — candidateAccess 한 벌)
      // platformroom-exempt: 세는 곳이 아니라 잠금 — 조건은 candidateAccess.liveConvWhere(안내방 제외 포함)
      const { Conversation, EmailThread } = require('../../models');
      const held = src.kind === 'mail'
        ? await EmailThread.findOne({ where: ca.liveThreadWhere(p.businessId, src.threadId), attributes: ['id'], lock: t.LOCK.UPDATE, transaction: t })
        : await Conversation.findOne({ where: ca.liveConvWhere(p.businessId, src.convId), attributes: ['id'], lock: t.LOCK.UPDATE, transaction: t });
      if (!held) { results.push({ index: i, status: 'no_access' }); continue; }
      const title = sanitizeTitle(it.title);
      if (!title) { results.push({ index: i, status: 'invalid' }); continue; }
      if (await isDuplicate(src, title, t)) { results.push({ index: i, status: 'duplicate' }); continue; }
      const row = await TaskCandidate.create({
        project_id: gate.project_id || null,
        conversation_id: src.kind === 'chat' ? src.convId : null,
        email_thread_id: src.kind === 'mail' ? src.threadId : null,
        business_id: p.businessId,
        extracted_at: new Date(),
        extracted_by_user_id: p.userId,
        source_message_ids: src.kind === 'chat' ? [src.message.id] : null,
        source_email_message_ids: src.kind === 'mail' ? [src.message.id] : null,
        title,
        description: it.description ? String(it.description).slice(0, 500) : null,
        guessed_assignee_user_id: p.userId,
        guessed_due_date: it.due_date || null,
        status: 'pending',
      }, { transaction: t });
      await Mark.create({ business_id: p.businessId, candidate_id: row.id, user_id: p.userId, opinion: it.opinion ? String(it.opinion).slice(0, 300) : null, submitted_at: new Date() }, { transaction: t });
      today += 1; backlog += 1;
      created.push(row);
      results.push({ index: i, status: 'created', candidate_id: Number(row.id) });
    }
    await t.commit();
  } catch (e) { await t.rollback(); throw e; }

  if (created.length) {
    await require('../candidateSignal').emitCandidates(global.__planqIo || null, created, 'candidate:new').catch((e) => console.warn('[cue-agent] candidate signal', e.message));
  }
  return {
    results,
    created_count: created.length,   // «created» 는 멱등 재생 봉투가 덮는 이름이라 쓰지 않는다(Fable 3단계 비차단 1)
    limits: { daily: DAILY_CAP, backlog: BACKLOG_CAP },
    note: 'Saved as pending task candidates in PlanQ. The person decides whether each becomes a task. Write titles from the source message only.',
  };
}

module.exports = { submitCandidates, DAILY_CAP, BACKLOG_CAP };
