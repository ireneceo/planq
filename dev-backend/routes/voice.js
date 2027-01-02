// routes/voice.js — 말로 추가 (음성 → 의도 분류 → 미리보기)
//
// 설계: docs/MAIL_ALIAS_AND_VOICE_DESIGN.md §B
//   마이크(우측 하단 퀵버튼) → 30초 이내 발화 → STT(Deepgram) → 의도 분류(LLM 1회)
//   → **미리보기 카드** → 사람이 확인해야 저장된다.
//
// 자동 저장하지 않는 이유: 잘못 들은 말이 그대로 업무가 되면 그 기능은 두 번 다시 안 쓴다.
// 이 라우트는 "무엇을 만들지 제안" 까지만 하고, 실제 생성은 기존 경로(tasks/ai-create, calendar 등)가 한다.
//
// 오디오는 저장하지 않는다 — 전사 후 즉시 폐기 (개인정보 최소 수집).
const express = require('express');
const multer = require('multer');
const router = express.Router();

const { authenticateToken, checkBusinessAccess } = require('../middleware/auth');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { perUserDaily } = require('../middleware/costGuard');
const { callLLM } = require('../services/llm');
const { todayInTz, addDaysStr } = require('../utils/datetime');
const { correctWhenStart, calendarHint } = require('../services/relativeDate');
const plan = require('../services/plan');
const { Business, BusinessMember, User, Project, Client, TaskTag } = require('../models');
// #458 — 결과를 Cue 와 같게: 같은 툴 카탈로그·멤버 로스터·제안 해석·확인 카드(CueActionCard)·실행 문(/api/cue/execute-action).
//   음성 전용 분류기를 따로 키우면 Cue 와 결과가 갈라진다(Irene: "Cue랑 결과를 같게 가져올 수 없어?").
const cueTools = require('../services/cue_tools');
const { cleanText } = require('../services/cueOutputGuard');   // 메모 제목·설명은 화면에 그대로 뜬다
const { recordUsage } = require('../services/cue_orchestrator');
// Cue 와 같은 킬스위치 — 꺼져 있으면 실행 문(execute-action)도 403 이므로 옛 분류(의도 → 폼 착지)로 떨어진다.
const CUE_TOOLS_ENABLED = process.env.CUE_TOOLS_ENABLED !== '0';
// 말로는 '만들기' 만 제안한다 — 기존 업무 전이(검토 요청·완료·댓글)는 대상 업무가 화면 맥락에서 와야 해서 뺀다.
const VOICE_TOOLS = new Set(['create_task', 'create_event', 'create_document']);
// Q note 와 같은 인식 엔진 — nova-3 + keyterm(이름 힌트). 여태 nova-2 · 힌트 없음이라 이름을 자주 틀렸다.
const VOICE_STT_MODEL = process.env.DEEPGRAM_VOICE_MODEL || 'nova-3';

const DEEPGRAM_API_KEY = process.env.DEEPGRAM_API_KEY;
const MAX_AUDIO_BYTES = 3 * 1024 * 1024;   // 30초 opus ≈ 300KB. 3MB 면 넉넉하고 폭주는 막는다

// 메모리 저장 — 디스크에 남기지 않는다
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_AUDIO_BYTES, files: 1 },
});

// 외부 quota·비용이 드는 라우트 → per-user rate-limit 필수 (운영 안정성 1번, costGuard 공유 헬퍼)
const voiceGuards = perUserDaily('voice', { perMin: 5, perDay: 100 });

// 사용량 기록 — 다른 AI 기능과 같은 한 곳(recordUsage)이 횟수·실비를 적는다.
//   여태 여기서 직접 더하며 cost_usd 를 0 으로 적어, 쓴 돈이 워크스페이스 장부에 안 보였다(2026-12-23 비용 점검).
async function recordVoiceUsage(businessId, u) {
  await recordUsage(businessId, 'voice_capture', u.model, u.input_tokens || 0, u.output_tokens || 0, { cachedTokens: u.cached_tokens || 0, cacheWriteTokens: u.cache_write_tokens || 0 });
}

// ── STT (Deepgram prerecorded) — 짧은 발화는 실시간 WS 보다 싸고 단순하다
async function transcribe(buffer, mimeType, keyterms = []) {
  if (!DEEPGRAM_API_KEY) return { text: '', unavailable: true };
  const params = new URLSearchParams({
    model: VOICE_STT_MODEL,
    language: 'ko',            // 한국어 우선 (영어 섞여도 처리)
    smart_format: 'true',
    punctuate: 'true',
  });
  // 이름 힌트 — Q note(q-note/services/deepgram_service.py)와 같은 정책: nova-3 는 keyterm, 그 이하는 keywords
  const useKeyterm = VOICE_STT_MODEL.startsWith('nova-3');
  for (const kw of keyterms.slice(0, 50)) {
    if (!kw || kw.length > 60) continue;
    if (useKeyterm) params.append('keyterm', kw);
    else params.append('keywords', `${kw}:2`);
  }
  const r = await fetch(`https://api.deepgram.com/v1/listen?${params}`, {
    method: 'POST',
    headers: {
      Authorization: `Token ${DEEPGRAM_API_KEY}`,
      'Content-Type': mimeType || 'audio/webm',
    },
    body: buffer,
    signal: AbortSignal.timeout(30_000),
  });
  if (!r.ok) {
    const body = (await r.text()).slice(0, 200);
    console.warn('[voice] deepgram', r.status, body);
    return { text: '', error: `stt_${r.status}` };
  }
  const j = await r.json();
  const text = j?.results?.channels?.[0]?.alternatives?.[0]?.transcript || '';
  return { text: String(text).trim() };
}

// ── 인식 힌트 — 이 워크스페이스에서 말로 부를 고유명사(멤버·프로젝트·고객). business_id 스코프라 남의 이름은 안 섞인다.
async function voiceKeyterms(businessId) {
  const out = new Set();
  const add = (v) => { const s = String(v || '').trim(); if (s && s.length <= 60) out.add(s); };
  try {
    const bms = await BusinessMember.findAll({
      where: { business_id: businessId, removed_at: null },
      attributes: ['user_id', 'name', 'role'],
      include: [{ model: User, as: 'user', attributes: ['id', 'name'] }],
    });
    for (const m of bms) { if (m.role === 'ai') continue; add(m.name); add(m.user?.name); }
    const projects = await Project.findAll({ where: { business_id: businessId }, attributes: ['name'], order: [['updated_at', 'DESC']], limit: 15 });
    projects.forEach((p) => add(p.name));
    const clients = await Client.findAll({ where: { business_id: businessId }, attributes: ['display_name', 'company_name'], order: [['updated_at', 'DESC']], limit: 15 });
    clients.forEach((c) => { add(c.display_name); add(c.company_name); });
    // 업무 태그 — 업무 말에 자주 나오는 이 워크스페이스 고유 낱말(2026-11-18 «발음 인식이 안돼»). 사람·프로젝트·고객 다음 자리.
    const tags = await TaskTag.findAll({ where: { business_id: businessId }, attributes: ['name'], order: [['updated_at', 'DESC']], limit: 15 });
    tags.forEach((g) => add(g.name));
  } catch (e) { console.warn('[voice] keyterms', e.message); }
  // 시험용 이름(«[확인용] …»)·기호뿐인 이름은 힌트가 아니라 잡음이다
  return [...out].filter((s) => !/^\[/.test(s) && /[가-힣A-Za-z]/.test(s)).slice(0, 50);
}

// 이 워크스페이스 멤버 이름(표시명·계정 이름) — «요청 대상» 을 남길지 가를 때만 쓴다.
//   [{ id, names }] — 모델이 고른 담당자가 말한 이름과 닮았는지 가를 때도 쓴다.
async function memberNameList(businessId) {
  try {
    const bms = await BusinessMember.findAll({
      where: { business_id: businessId, removed_at: null },
      attributes: ['user_id', 'name', 'role'],
      include: [{ model: User, as: 'user', attributes: ['name'] }],
    });
    return bms.filter((m) => m.role !== 'ai' && m.user_id)
      .map((m) => ({ id: m.user_id, names: [m.name, m.user?.name].filter(Boolean).map(String) }));
  } catch { return []; }
}

// 말한 이름 ↔ 멤버 이름이 «받아쓰기 오차» 안에서 닮았나 — 포함 관계이거나, 글자(음절) 하나 차이이거나, 절반 이상 같은 글자.
//   실측: «루아님께 … 요청해줘» 에 모델이 전혀 다른 «이디자» 를 담당자로 골랐다(프롬프트의 «발음이 가장 가까운 이름» 이 너무 넓다).
//   잘못 배정하면 남에게 알림이 간다 — 닮지 않았으면 담당자를 비우고 사람이 카드에서 고르게 한다.
function namesLookAlike(spoken, name) {
  const a = String(spoken || '').replace(/\s+/g, '').replace(/(님|씨)$/, '');
  const b = String(name || '').replace(/\s+/g, '');
  if (!a || !b) return false;
  if (a === b || b.includes(a) || a.includes(b)) return true;
  const A = [...a]; const B = [...b];
  if (A.length === B.length && A.length >= 2 && A.filter((ch, i) => ch !== B[i]).length <= 1) return true;
  const shared = A.filter((ch) => B.includes(ch)).length;
  return A.length >= 2 && shared >= Math.ceil(A.length / 2);
}

// ── 제목에 남은 «업무 추가해» 류 명령 말 걷어내기 — 프롬프트만 믿지 않는다(모델이 가끔 그대로 둔다).
//   업무·할 일을 가리키는 말 + 추가·등록·넣어 + «해·줘» 로 시키는 꼴만 지운다(«상품 추가» 같은 업무 내용은 건드리지 않는다).
const FILLER_RE = /^(?:(?:어+|음+|그+|저기?|뭐|아+|자)[\s,.…]+)+/;
const LEAD_CMD_RE = /^(?:(?:새\s*)?(?:업무|할\s*일|일|태스크|작업)\s*(?:하나\s*)?(?:로|를|에|좀)?\s*(?:하나\s*)?(?:추가|등록|넣어|만들어|생성)\s*(?:해\s*(?:줘|주세요|줄래)?|하자|줘|주세요)[\s,.!:~]*)+/;
const TAIL_CMD_RE = /[\s,.]*(?:(?:거|것)\s*)?(?:(?:업무|할\s*일|태스크|작업)\s*(?:로|를|에|좀)?\s*(?:하나\s*)?(?:추가|등록|넣어|만들어|생성)\s*(?:해\s*(?:줘|주세요|줄래)?|하자|줘|주세요)|(?:추가|등록|넣어)\s*(?:해\s*(?:줘|주세요)|줘|주세요))[\s.!~]*$/;
function cleanVoiceTitle(title) {
  const orig = String(title || '').trim();
  let t = orig;
  for (let i = 0; i < 2; i += 1) t = t.replace(FILLER_RE, '').replace(LEAD_CMD_RE, '').replace(FILLER_RE, '');
  t = t.replace(TAIL_CMD_RE, '').replace(/\s*(?:하는|할)\s*$/, '').trim();
  return t.length >= 2 ? t : orig;
}
// ── «누구에게 ~ 요청해줘» 꼴 — Irene 2026-11-18 «누구에게 요청 넣으라는데 이 문장을 그대로 넣어».
//   실측(고치기 전): 제목 «경쟁사 비교표 요청» · 설명 «루아님께 경쟁사 비교표를 이번 주까지 요청» — 받는 사람이 볼 업무에
//   시키는 사람의 명령 문장이 그대로 들어갔고, 멤버 목록에 없는 이름(루아)은 담당자도 못 되고 어디에도 안 남았다.
//   → 제목 끝 «요청/부탁(하기)» 는 뗀다(받는 사람에게는 할 일이 제목이다) · 명령 문장을 되풀이한 설명은 버린다 ·
//     못 찾은 이름은 설명 맨 앞 «요청 대상: OO» 로 남긴다(담당자는 사람이 카드에서 고른다).
const REQ_TARGET_RE = /^\s*(?:(?:어+|음+|그+|저기?|뭐|아+|자)[\s,.…]+)*([가-힣A-Za-z][가-힣A-Za-z0-9]{0,11}?)\s*(?:님|씨)?\s*(?:께서?|에게|한테|더러)\s/;
const REQ_VERB_RE = /(?:요청|부탁)\s*(?:좀\s*)?(?:해|하|드려|넣어|드리)|달라고|시켜|맡겨/;
const TITLE_REQ_TAIL_RE = /\s*(?:(?:을|를)\s*)?(?:요청|부탁)\s*(?:하기|드리기|넣기)?\s*$/;
function requestTargetName(text) {
  const m = REQ_TARGET_RE.exec(String(text || ''));
  if (!m || !REQ_VERB_RE.test(text)) return null;
  return m[1];
}
function cleanCallTitle(tc, text = '', members = []) {
  if (tc?.function?.name !== 'create_task') return tc;
  let args;
  try { args = JSON.parse(tc.function.arguments || '{}'); } catch { return tc; }
  if (!args.title) return tc;
  const next = { ...args, title: cleanVoiceTitle(args.title) };
  const target = requestTargetName(text);
  if (target) {
    // 제목 앞 «OO님께/에게» · 끝 «요청» — 남는 말이 2자 이상일 때만(«요청» 자체가 업무 내용인 짧은 제목은 둔다)
    const lead = new RegExp(`^${target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*(?:님|씨)?\\s*(?:께서?|에게|한테|더러)\\s*`);
    const stripped = next.title.replace(lead, '').replace(TITLE_REQ_TAIL_RE, '').trim();
    if (stripped.length >= 2) next.title = stripped;
    // 설명이 «OO님께 … 요청/부탁/달라고» 를 되풀이한 것뿐이면 버린다 — 말한 세부(색·수량 등)는 그 꼴이 아니라 남는다
    const desc = String(next.description || '').trim();
    if (desc && REQ_TARGET_RE.test(`${desc} `) && /요청|부탁|달라고|시켜|맡겨/.test(desc)) delete next.description;
    // 담당자를 못 찾았으면 이름을 잃지 않게 설명 맨 앞에 남긴다
    // 모델이 고른 담당자가 말한 이름과 닮지 않았으면 비운다(엉뚱한 사람에게 알림이 가지 않게)
    if (next.assignee_user_id) {
      const m = members.find((x) => Number(x.id) === Number(next.assignee_user_id));
      if (!m || !m.names.some((n) => namesLookAlike(target, n))) delete next.assignee_user_id;
    }
    if (next.assignee_name && !namesLookAlike(target, next.assignee_name)) delete next.assignee_name;
    const known = members.some((x) => x.names.some((n) => namesLookAlike(target, n)));
    if (!next.assignee_user_id && !known) {
      const lead = `요청 대상: ${target}`;
      next.description = next.description ? `${lead}\n${next.description}` : lead;
    }
  }
  if (JSON.stringify(next) === JSON.stringify(args)) return tc;
  return { ...tc, function: { ...tc.function, arguments: JSON.stringify(next) } };
}

// ── Cue 와 같은 제안 — 만들 것이면 Cue 툴 하나를 고르게 하고, 아니면(메모·메일 답장) JSON 으로 종류만.
//   한 번의 LLM 호출로 끝낸다(memory feedback_ai_minimal_usage). 모델도 Cue 와 같은 kb_answer.
async function proposeLikeCue(text, businessId, userId = null, platformRole = null) {
  const members = await memberNameList(businessId);
  const ctx = await cueTools.buildToolSystemContext(businessId, undefined, userId);
  const system = `너는 PlanQ 의 Cue 다. 사용자가 말로 한 요청을 받아쓴 문장을 읽고 무엇을 만들지 제안한다. 실행은 사람이 확인한 뒤에 한다.
- 할 일·요청이면 create_task, 시각이 있는 약속·회의면 create_event, 회의록·제안서 같은 문서면 create_document 툴을(content 는 빈 문자열) **하나만** 호출한다.
  단 할 일을 **여러 개** 말했으면 말한 항목마다 create_task 를 하나씩 전부 부른다(합치거나 빼지 않는다 — 화면이 한 목록으로 묶는다).
  같은 일을 말을 바꿔 **다시 말한 것**(«앞치마 … 그리고 업무의 상품 추가, 앞치마»)은 여러 개가 아니다 — 하나로 만든다.
- 받아쓴 문장이라 이름이 조금 틀렸을 수 있다 — [멤버] 목록에 **한두 글자만 다른** 이름이 있으면 그 이름으로 맞춘다(«이디지» → «이디자»).
  글자가 거의 다른 이름(«루아» ↔ «이디자»)으로 바꾸지 않는다 — 그때는 assignee_name 에 **말한 이름 그대로** 넣는다(못 찾으면 사람이 고른다).
- "누구에게 ~해 달라고 요청해줘 / 시켜줘 / 부탁해줘" 는 **업무**다(create_task, 그 사람이 담당). 메일이 아니다.
  그 이름이 [멤버] 목록에 없어도 **업무다** — assignee_name 만 비우고 create_task 를 호출한다(메모로 바꾸지 않는다).
  ★ 이 업무는 **받는 사람이 읽는다** — title 은 그 사람이 할 일(«경쟁사 비교표 작성»)이다. «요청·부탁·요청하기» 를 제목에 붙이지 않는다.
    «OO님께 … 요청해줘» 문장을 description 에 다시 쓰지 않는다(이름·요청 동사는 담당자·요청 표시가 맡는다). 말한 세부만 description 에.
  ★ as_request: «요청해줘·부탁해줘·~해 달라고 해줘» 처럼 **요청·부탁을 직접 말했고** 담당자가 말한 사람 자신이 아니면 true. «시켜줘·맡겨줘·배정해줘» 는 넣지 않는다(배정 업무).
  예) «루아님께 경쟁사 비교표 이번 주까지 요청해줘» → title «경쟁사 비교표 작성», assignee_name «루아», due_date 이번 주 금요일, as_request true, description 없음
  예) «박개발한테 로그인 버그 확인 시켜줘» → title «로그인 버그 확인», assignee_name «박개발», description 없음
- 메일(mail)은 "메일·답장·회신" 을 **직접 말했을 때만**이다.
- 만들 것이 아니면(기록해 둘 사실·메모, 메일 답장·발송) 툴을 부르지 말고 아래 JSON 한 줄만 출력한다:
  {"kind":"memo"|"mail","title":"한 줄 제목","detail":"부가 설명"}
- 제목·설명에는 **사용자가 말한 내용만** 쓴다. 조언·추측·말하지 않은 항목을 덧붙이지 않는다(덧붙일 게 없으면 설명은 빈 문자열).
- 받아쓴 말을 **그대로 제목에 넣지 않는다.** title 은 무엇을 하는지 짧은 한 줄(30자 안팎, «~하기/~추가» 같은 명사형)로 뽑는다.
  말버릇·감탄사(어, 음, 뭐, 그러니까)·같은 말 반복·«해줘/넣어줘/되네» 같은 꼬리는 뺀다.
- 제목에 다 담기지 않는 **말한 세부**(품목·수량·조건·이유·참고)는 description(메모·메일은 detail)에 짧은 문장으로 정리해 넣는다.
- «업무 추가해 / 할 일 넣어줘 / 업무로 등록해» 는 **무엇을 만들지 고르는 말**이다 — 제목·설명에 넣지 않는다. 그 뒤(또는 앞)에 말한 것이 업무 내용이다.
  말한 단어를 바꾸거나 없는 말을 지어내지 않는다(«앞치마» 만 말했으면 제목은 «앞치마» 다).
  예) «업무 추가해 앞치마 샘플 주문» → title «앞치마 샘플 주문»
  예) «음 할 일 넣어줘 다음 주까지 로고 시안 세 개, 색은 파란 계열로» → title «로고 시안 세 개 만들기», description «색은 파란 계열», due_date 다음 주

${ctx}`;
  const r = await callLLM({
    ctx: { businessId },
    purpose: 'kb_answer',
    temperature: 0.2,
    fallback: '',
    tools: cueTools.TOOL_SCHEMAS.filter((s) => VOICE_TOOLS.has(s.function.name)),
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: text.slice(0, 1000) },
    ],
  });
  const tokens = { usage: { model: r.model, input_tokens: r.input_tokens || 0, output_tokens: r.output_tokens || 0, cached_tokens: r.cached_tokens || 0, cache_write_tokens: r.cache_write_tokens || 0 } };
  if (r.fallback) return { failed: true, ...tokens };
  let rawCalls = (Array.isArray(r.tool_calls) ? r.tool_calls : []).filter((tc) => VOICE_TOOLS.has(tc?.function?.name));
  // «OO님께 ~ 요청해줘» 는 업무다(프롬프트에 적었지만 모델이 가끔 메모로 답한다 — 실측 10문장 중 2). 코드가 업무로 되돌린다.
  //   메일을 직접 말했으면(메일·답장·회신) 그대로 둔다.
  if (!rawCalls.length && requestTargetName(text) && !/메일|답장|회신/.test(text)) {
    let title = text;
    try { const m = String(r.content || '').match(/\{[\s\S]*\}/); const j = m ? JSON.parse(m[0]) : null; if (j?.title) title = String(j.title); } catch { /* 받아쓴 말 */ }
    rawCalls = [{ type: 'function', function: { name: 'create_task', arguments: JSON.stringify({ title: title.slice(0, 200), as_request: true }) } }];
  }
  const calls = rawCalls.map((tc) => cleanCallTitle(tc, text, members));
  if (calls.length) {
    const proposed = await cueTools.buildProposedAction(businessId, calls, userId, platformRole, text);   // 말한 문장으로 담당자를 맞춘다(memberMention)
    if (proposed) return { proposed_action: proposed, ...tokens };
  }
  // 툴 없음 → 메모/메일. JSON 이 깨졌으면 메모(가장 안전)로.
  let kind = 'memo'; let title = text.slice(0, 200); let detail = '';
  try {
    const m = String(r.content || '').match(/\{[\s\S]*\}/);
    const j = m ? JSON.parse(m[0]) : null;
    if (j && ['memo', 'mail'].includes(j.kind)) kind = j.kind;
    if (j?.title) title = cleanText(String(j.title), text).slice(0, 200);
    if (j?.detail) detail = cleanText(String(j.detail), text).slice(0, 1000);
  } catch { /* 메모로 */ }
  return {
    intent: { kind, title, detail, assignee_name: null, assignee_user_id: null, assignee_display_name: null, when: null, when_start: null, when_all_day: false, confidence: 0.6 },
    ...tokens,
  };
}

// ── 의도 분류 — 무엇을 만들지 사람이 먼저 고르지 않는다. 말하면 AI 가 판단하고 사람이 확인한다.
//
// 해석(담당자·시각)은 **여기 서버에서 이 한 번의 호출로** 끝낸다. 프론트에서 한국어 상대날짜를
// 다시 파싱하거나 두 번째 LLM 을 부르지 않는다 (memory feedback_ai_minimal_usage).
function intentSystemPrompt(todayLocal, tz) {
  return `너는 업무 비서다. 사용자가 말한 한 문장을 읽고 무엇을 만들려는지 판단한다.
반드시 아래 JSON 만 출력한다.

오늘은 ${todayLocal} (타임존 ${tz}) 이다. 상대적 날짜 표현은 이 날짜를 기준으로 계산한다.
한 주는 월요일에 시작한다. 날짜는 아래 달력에서 찾아 쓴다(직접 더하지 않는다):
${calendarHint(todayLocal)}

{
  "kind": "task" | "event" | "memo" | "mail",
  "title": "무엇을 하는지 짧은 한 줄(30자 안팎). 받아쓴 말을 통째로 넣지 않고 말버릇·반복·'해줘' 꼬리는 뺀다",
  "detail": "제목에 안 담긴 말한 세부(품목·수량·조건·이유)를 정리한 설명 (없으면 빈 문자열)",
  "assignee_name": "사용자가 특정 사람을 지목했으면 그 이름, 아니면 null",
  "when": "날짜/시간 표현이 있으면 원문 그대로 (예: '다음 주 화요일 3시'), 없으면 null",
  "when_start": "when 을 계산한 결과. 'YYYY-MM-DDTHH:mm' 형식. 시각 표현이 없으면 null",
  "when_all_day": true | false,
  "confidence": 0.0~1.0
}

when_start 규칙:
- 타임존 표기(Z, +09:00)를 **붙이지 않는다**. 위 타임존의 벽시계 시각 그대로 쓴다.
- 날짜만 있고 시각이 없으면 (예: "내일", "다음 주 금요일") 시각은 09:00, when_all_day 는 true
- 시각이 있으면 (예: "3시", "오후 2시 반") when_all_day 는 false. "3시" 처럼 오전/오후가 없으면 업무 시간대로 해석한다
- 과거를 가리키는 표현("어제 회의에서")은 기록이지 예정이 아니다 — when_start 를 null 로 둔다

판단 기준:
- task: 누가 무엇을 해야 함 ("~하기", "~요청해줘", "~까지 정리")
- event: 시각이 있는 약속·회의 ("3시 미팅", "내일 방문")
- memo: 기록해 둘 사실·정보 ("~라고 하더라", "예산이 빠듯함")
- mail: 메일 답장·발송 의도 ("~라고 답장해줘", "메일 보내줘")
애매하면 memo 로 한다 — 잘못된 업무를 만드는 것보다 메모가 안전하다.`;
}

// LLM 날짜 산술은 틀릴 수 있다. 착지점이 전부 사람이 보고 저장하는 폼이라 조용한 오생성은 없지만,
// 명백히 쓸 수 없는 값(형식 불량·과거·1년 초과)은 여기서 버린다 — 폼에 이상한 날짜를 심지 않는다.
function sanitizeWhenStart(raw, todayLocal) {
  if (!raw) return null;
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})$/.exec(String(raw).trim());
  if (!m) return null;
  const [, dateStr, hh, mm] = m;
  if (Number(hh) > 23 || Number(mm) > 59) return null;
  // 문자열 비교로 충분하다 — 둘 다 워크스페이스 tz 기준 'YYYY-MM-DD'
  if (dateStr < todayLocal) return null;
  if (dateStr > addDaysStr(todayLocal, 365)) return null;
  return `${dateStr}T${hh}:${mm}`;
}

async function classifyIntent(text, opts = {}) {
  const todayLocal = opts.todayLocal || todayInTz('Asia/Seoul');
  const tz = opts.tz || 'Asia/Seoul';
  const r = await callLLM({
    ctx: { businessId: opts.businessId },
    purpose: 'task_plan',
    json: true,
    // 이 호출의 출력은 짧은 JSON 한 덩어리다 — task_plan 의 기본 상한(업무 분해용, 2000)을 물려받지 않는다.
    //   레지스트리 기본값이 바뀌어도 여기 비용 상한은 흔들리지 않게 명시한다.
    maxTokens: 380,
    messages: [
      { role: 'system', content: intentSystemPrompt(todayLocal, tz) },
      { role: 'user', content: text.slice(0, 1000) },
    ],
    fallback: JSON.stringify({ kind: 'memo', title: text.slice(0, 80), detail: '', assignee_name: null, when: null, when_start: null, when_all_day: false, confidence: 0.3 }),
  });
  // 사용량 원장(cue_usage)이 여태 0 으로만 기록되던 원인 — 이 반환에 토큰이 안 실려 있었다.
  const tokens = { usage: { model: r.model, input_tokens: r.input_tokens || 0, output_tokens: r.output_tokens || 0, cached_tokens: r.cached_tokens || 0, cache_write_tokens: r.cache_write_tokens || 0 } };
  try {
    const j = JSON.parse(r.content);
    const kind = ['task', 'event', 'memo', 'mail'].includes(j.kind) ? j.kind : 'memo';
    return {
      kind,
      title: cleanVoiceTitle(j.title || text).slice(0, 200),
      detail: String(j.detail || '').slice(0, 1000),
      assignee_name: j.assignee_name ? String(j.assignee_name).slice(0, 50) : null,
      when: j.when ? String(j.when).slice(0, 60) : null,
      // 날짜 산술은 코드가 바로잡는다(services/relativeDate) — LLM 이 요일을 틀린 실측이 있다
      when_start: sanitizeWhenStart(correctWhenStart(sanitizeWhenStart(j.when_start, todayLocal), j.when, todayLocal, j.when_all_day === true), todayLocal),
      when_all_day: j.when_all_day === true,
      confidence: Number(j.confidence) || 0.5,
      fallback: r.fallback,
      ...tokens,
    };
  } catch {
    return { kind: 'memo', title: text.slice(0, 200), detail: '', assignee_name: null, when: null, when_start: null, when_all_day: false, confidence: 0.3, fallback: true, ...tokens };
  }
}

// ── 담당자 해석 — 지목된 이름을 워크스페이스 멤버로 확정한다.
//
// ★ 정확 일치만 쓴다(exactOnly). aiTaskPlanner 의 2단계 포함 일치는 여기서 위험하다 —
//   멤버 '김지원' 이 있는 워크스페이스에서 LLM 이 assignee_name 을 '지원' 으로 뽑으면
//   포함 일치가 김지원으로 확정하고, 업무 생성이 그 사람에게 알림까지 쏜다.
//   음성은 사용자가 오타를 눈으로 고칠 기회가 없는 입력이라 부분 일치의 편의보다 오배정 비용이 크다.
//
// 메뉴 권한(requireMenu) 은 여기서 보지 않는다 — 이 라우트는 "무엇을 만들지 제안" 만 하고
//   실제 생성은 착지 화면의 기존 라우트가 각자 자기 권한으로 막는다. 권한 없는 멤버가
//   해당 화면에 착지하면 그 화면의 기존 안내를 그대로 본다(이 라우트가 판단을 앞당기지 않는다).
async function resolveAssignee(assigneeName, businessId) {
  if (!assigneeName) return { assignee_user_id: null, assignee_display_name: null };
  // 2026-11-27 — 업무 담당자 이름 해석은 services/memberMention 한 벌(Cue·Cue 업무 바와 같은 규칙).
  //   그 함수도 포함 일치(«지원팀» → 김지원)는 하지 않는다 — 호칭·직함을 뗀 이름·성 뺀 이름·한 글자 오차만, 한 명일 때만.
  const mm = require('../services/memberMention');
  const pool = await mm.memberPool(businessId);
  const r = mm.resolveSaid(assigneeName, pool, {});
  if (r.status !== 'matched') return { assignee_user_id: null, assignee_display_name: null };
  return { assignee_user_id: r.userId, assignee_display_name: pool.find((m) => m.user_id === r.userId)?.display_name || null };
}

// ── 받아쓴 말 → 제안(Cue 카드) 또는 옛 의도. 녹음(/capture)과 고친 문장 다시 해석(/interpret)이 같은 한 벌을 쓴다.
async function interpretText(text, businessId, user) {
  // #458 — Cue 와 같은 제안. 제안이 실패하면(LLM 오류) 아래 옛 분류로 떨어진다 — 받아쓴 말을 버리지 않는다.
  if (CUE_TOOLS_ENABLED) {
    const p = await proposeLikeCue(text, businessId, user.id, user.platform_role);
    if (!p.failed) {
      try { await recordVoiceUsage(businessId, p.usage); } catch (e) { console.warn('[voice] usage', e.message); }
      return { text, ...(p.proposed_action ? { proposed_action: p.proposed_action } : { intent: p.intent }) };
    }
  }
  // 상대 날짜의 기준은 워크스페이스 타임존이다 (/api/tasks/ai-create 와 동일 규칙)
  const biz = await Business.findByPk(businessId, { attributes: ['timezone'] });
  const tz = biz?.timezone || 'Asia/Seoul';
  const { usage, ...intent } = await classifyIntent(text, { todayLocal: todayInTz(tz), tz, businessId });
  // 지목된 이름 → 멤버 확정. 멤버 풀은 이 business_id 스코프라 타 워크스페이스 이름은 매칭되지 않는다.
  const resolved = await resolveAssignee(intent.assignee_name, businessId);
  intent.assignee_user_id = resolved.assignee_user_id;
  // 미리보기 카드가 "누구로 해석됐는지" 를 보여줄 수 있게 확정된 표시명을 같이 준다 — 사용자가 확인 전에 오배정을 잡을 유일한 지점이다.
  intent.assignee_display_name = resolved.assignee_display_name;
  try { await recordVoiceUsage(businessId, usage); } catch (e) { console.warn('[voice] usage', e.message); }
  return { text, intent };
}

// ─────────────────────────────────────────────
// POST /api/voice/capture — 오디오 → 전사 → 의도 (저장하지 않는다)
//   multipart: audio (file), business_id, context(json, 선택)
// ─────────────────────────────────────────────
router.post('/capture',
  authenticateToken,
  ...voiceGuards,
  // ★ multer 를 격리 게이트보다 **먼저** 태운다 — checkBusinessAccess 는 `req.body.business_id` 를 읽는데
  //   multipart 는 파싱 전까지 req.body 가 비어 있어, 순서를 뒤집으면 모든 정상 호출이 400 이 된다.
  upload.single('audio'),
  // 멤버십 격리 — 여태 plan.can 만 있었다. 남의 워크스페이스 id 로도 호출이 통했고,
  //   이번에 담당자 해석(assignee_user_id)이 붙으면서 그 구멍이 사용자 식별자 노출이 된다.
  checkBusinessAccess,
  async (req, res, next) => {
    try {
      const businessId = Number(req.body.business_id);
      if (!Number.isFinite(businessId)) return errorResponse(res, 'business_id required', 400);
      if (!req.file || !req.file.buffer?.length) return errorResponse(res, 'audio required', 400);

      // 플랜 게이트 — LLM/STT 는 비용이다 (운영 안정성 1번: rate-limit + plan.can + 입력 캡 3종 세트)
      const can = await plan.can(businessId, 'use_cue');
      if (!can.ok) return res.status(422).json(plan.buildQuotaError(can, businessId));

      const keyterms = await voiceKeyterms(businessId);
      const stt = await transcribe(req.file.buffer, req.file.mimetype, keyterms);
      if (stt.unavailable) return errorResponse(res, 'stt_unavailable', 503);
      if (!stt.text) {
        // 무음·잡음 — 빈 업무를 만들지 않는다. 사용자에게 다시 말하라고만 한다.
        return successResponse(res, { text: '', intent: null, empty: true });
      }

      return successResponse(res, await interpretText(stt.text, businessId, req.user));
    } catch (err) {
      if (err.code === 'LIMIT_FILE_SIZE') return errorResponse(res, 'audio_too_large', 413);
      next(err);
    }
  }
);

// ─────────────────────────────────────────────
// POST /api/voice/interpret — 받아쓴 문장을 사람이 고친 뒤 다시 해석 (오디오 없음 · 저장하지 않는다)
//   Irene 2026-11-18 «발음 인식이 안돼» — 받아쓰기가 틀리면 여태 «다시 말하기» 뿐이었다. 고쳐서 다시 보낸다.
//   body: { business_id, text } · 같은 가드(분·일 상한 + 멤버십 + plan.can) · 입력 1000자 캡.
// ─────────────────────────────────────────────
// audit-exempt: 아무것도 저장하지 않는 해석(제안만) — 실제 생성은 /api/cue/execute-action 이 감사한다
router.post('/interpret',
  authenticateToken,
  ...voiceGuards,
  checkBusinessAccess,
  async (req, res, next) => {
    try {
      const businessId = Number(req.body.business_id);
      if (!Number.isFinite(businessId)) return errorResponse(res, 'business_id required', 400);
      const text = String(req.body.text || '').trim();
      if (!text) return errorResponse(res, 'text required', 400);
      if (text.length > 1000) return errorResponse(res, 'text_too_long', 413);
      const can = await plan.can(businessId, 'use_cue');
      if (!can.ok) return res.status(422).json(plan.buildQuotaError(can, businessId));
      return successResponse(res, await interpretText(text, businessId, req.user));
    } catch (err) { next(err); }
  }
);

module.exports = router;
// 검증·재사용용 export (라우터는 default)
module.exports.classifyIntent = classifyIntent;
module.exports.transcribe = transcribe;
module.exports.sanitizeWhenStart = sanitizeWhenStart;
module.exports.resolveAssignee = resolveAssignee;
module.exports.proposeLikeCue = proposeLikeCue;
module.exports.voiceKeyterms = voiceKeyterms;
module.exports.cleanVoiceTitle = cleanVoiceTitle;
module.exports.cleanCallTitle = cleanCallTitle;
module.exports.requestTargetName = requestTargetName;
module.exports.namesLookAlike = namesLookAlike;
