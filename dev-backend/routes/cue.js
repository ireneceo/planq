// Cue Help — 컨텍스트 인식 도움말 LLM 챗.
// PlanQ 전체 화면에서 ⌘? / Ctrl+/ 단축키 또는 ⓘ "Cue 에게 묻기" 클릭으로 호출.
// 입력: { question, page_context }, 출력: { answer }
const crypto = require('crypto');
const express = require('express');
const router = express.Router();
const { authenticateToken } = require('../middleware/auth');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { requestScope, staleResponse } = require('../middleware/workspaceContext');

// LLM 호출은 게이트웨이 단일 지점을 지난다 (services/llm.js).
const { callLLM, isEnabled } = require('../services/llm');

// #81 Cue 대화형 실행 — 툴 카탈로그·검증·dispatch (services/cue_tools.js).
//   /help 는 스키마·컨텍스트만 가져가 LLM 에 제안시키고, 실행은 execute-action 에서만.
const cueTools = require('../services/cue_tools'); const cueFiles = require('../services/cueFiles'); const cueTaskList = require('../services/cueTaskList');
// 킬스위치 — 운영 중 오작동 시 CUE_TOOLS_ENABLED=0 + 재시작으로 즉시 옛 동작(답변만)으로 롤백.
const CUE_TOOLS_ENABLED = process.env.CUE_TOOLS_ENABLED !== '0';

// 사이클 P7 — Q helper / Cue 모드 분리 (데이터 격리).
//   mode='qhelper' : PlanQ 매뉴얼 전담. 워크스페이스 컨텍스트 X.
//   mode='workspace' : 현재 활성 워크스페이스 컨텍스트 주입 (Cue 페르소나).
const { SYSTEM_PROMPT_QHELPER, SYSTEM_PROMPT_WORKSPACE, SYSTEM_PROMPT_GUEST, normalizeHistory, historyAnswer, appSafePrompt, isAppBody } = require('../services/cuePrompts');
// 질문 기록·주제 분석(Fable 판정 B5) — 답변 끝줄 분류 태그(추가 LLM 호출 0)·스위치·가명처리는 services/cueQuestionAnalysis.js 한 곳.
const cueQA = require('../services/cueQuestionAnalysis');
const cueStream = require('../services/cueStream'); const { createGuard, cleanText, langOf } = require('../services/cueOutputGuard');   // 내부 이름은 화면으로 안 나간다
const { logHelpQuestion } = cueQA;
// 답이 못 나온 까닭 — 하루 AI 한도 / 그 밖. 코드 이름은 노트 질문(q-note note_asks)과 같다 · 글은 화면 errors.json
const aiFail = (blocked) => (blocked === 'budget' ? ['ai_budget_blocked', 429] : ['ai_unavailable', 503]);

// ─── 메모리 가드 (단일 프로세스) ───
//   Stage 0 트래픽 기준 — 분당 10/IP, 일 50/IP. 충분 + Redis 도입 시점은 트래픽 트리거.
const guestRate = new Map();    // ip -> { minute: [ts...], day: count, dayKey }
const guestCache = new Map();   // hash(question) -> { answer, expiresAt }
const GUEST_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

// 비용폭탄 H-a — trust proxy=1 이므로 req.ip 가 신뢰된 프록시가 보고한 실 클라이언트 IP.
//   클라이언트가 위조한 x-forwarded-for 를 먼저 신뢰하면 게스트 rate-limit 이 스푸핑으로 무력화됨.
function getClientIp(req) {
  return req.ip || req.connection?.remoteAddress || 'unknown';
}

// 전역 일일 서킷브레이커 — IP 로테이션 봇넷이 게스트 IP캡을 우회해도 공개 LLM 호출 합산 상한(2000/일).
const { perUserDaily } = require('../middleware/costGuard');
let publicLlmDay = { key: '', count: 0 };
function publicLlmBudgetOk() {
  const dayKey = new Date().toISOString().slice(0, 10);
  if (publicLlmDay.key !== dayKey) publicLlmDay = { key: dayKey, count: 0 };
  if (publicLlmDay.count >= 2000) return false;
  publicLlmDay.count += 1;
  return true;
}
// qhelper/도움말 챗 per-user rate-limit — 플랜게이트는 걸지 않음(qhelper free 는 P7 제품 결정). 10/분 + 150/일.
const helpLimiter = perUserDaily('cue-help', { perMin: 10, perDay: 150, message: '도움말 요청이 너무 잦습니다. 잠시 후 다시 시도하세요.' });

function checkGuestRate(ip) {
  const now = Date.now();
  const minuteWindow = now - 60_000;
  const dayKey = new Date(now).toISOString().slice(0, 10);
  const cur = guestRate.get(ip) || { minute: [], day: 0, dayKey };
  if (cur.dayKey !== dayKey) { cur.day = 0; cur.dayKey = dayKey; }
  cur.minute = cur.minute.filter(t => t > minuteWindow);
  if (cur.minute.length >= 10) return { ok: false, reason: 'minute' };
  if (cur.day >= 50) return { ok: false, reason: 'day' };
  cur.minute.push(now);
  cur.day += 1;
  guestRate.set(ip, cur);
  return { ok: true };
}

function guestQuestionHash(q) {
  return crypto.createHash('sha256').update(String(q).trim().toLowerCase()).digest('hex').slice(0, 32);
}

// ─── 활성 워크스페이스 결정 (단일 착지점) ───
//   여태 `req.user.active_business_id` 가 authenticateToken 에 실리지 않아 항상 undefined 였고,
//   그래서 Cue 는 **가입 순 첫 멤버십**에 고정돼 있었다(전환해도 옛 워크스페이스를 답함).
//   이제 값이 실리므로 여기서 유효성을 세 겹으로 확인한다 — active 는 사용자가 고른 값일 뿐
//   권한 근거가 아니다(멤버 해제·워크스페이스 삭제로 stale 이 된다).
//     ① 워크스페이스가 살아있을 것 (deleted_at IS NULL)
//        — switch-workspace 는 쓰기 시점만 막고, cue 라우트는 body 에 business_id 를 안 실어
//          authenticateToken 의 workspaceAliveCheck 도 걸리지 않는다. 여기가 유일한 관문.
//     ② 그 워크스페이스에 살아있는 멤버십이 있을 것 — 고객은 안 된다(2026-12-28 D124) → denied
//     (③ 첫 멤버십 폴백은 2026-12-24 에 지웠다 — 창이 워크스페이스를 밝히지 않으면 추측하지 않는다)
// ★ 2026-09-11 (WORKSPACE_SCOPE_DESIGN 단계 5) — 정본을 기본값으로 쓰지 않는다. 창의 워크스페이스(X-Workspace-Id)로
//   채우고, 창이 옛 워크스페이스면 `{ stale }` 을 돌려 호출부가 409 로 답한다(다른 창에서 막 전환했는데
//   이 창의 Cue 가 새 워크스페이스에 업무를 만들고 과금하던 구멍). 클라 business_id 는 여전히 받지 않는다.
// @returns {Promise<{ businessId: number|null, stale?: object, denied?: boolean }>}  denied = 창이 밝힌 워크스페이스를 쓸 수 없다
//   ★ 부르는 쪽은 denied 를 **거절**해야 한다. null 로만 두면 한도 확인을 건너뛰고 문맥 없이 AI 를 부른다.
async function resolveBusinessId(req) {
  // ② 은 대화 기록 저장·읽기와 같은 술어 한 벌(services/cueWorkspaceAccess — 2026-12-14)
  const usable = (bizId) => require('../services/cueWorkspaceAccess').workspaceUsable(req.user.id, bizId);

  const wsScope = requestScope(req, undefined);
  if (wsScope.stale) return { businessId: null, stale: wsScope };
  if (wsScope.businessId && await usable(wsScope.businessId)) return { businessId: wsScope.businessId };
  return { businessId: null, denied: !!wsScope.businessId };
}

router.post('/help-public', async (req, res, next) => {
  try {
    const { question } = req.body || {};
    if (!question || typeof question !== 'string' || !question.trim()) {
      return errorResponse(res, 'question_required', 400);
    }
    const q = question.trim().slice(0, 500);

    const ip = getClientIp(req);
    const rate = checkGuestRate(ip);
    if (!rate.ok) {
      return errorResponse(
        res,
        rate.reason === 'minute' ? 'rate_limit_minute' : 'rate_limit_day',
        429,
      );
    }

    // 캐시 hit — LLM 호출 없이 바로 응답 (마케팅 비용 절감)
    // 앱 답(요금 안내 없음)과 웹 답이 같은 저장 칸을 쓰지 않게 질문 열쇠를 가른다(3.1.3(f))
    const hash = guestQuestionHash(q) + (isAppBody(req.body) ? ':app' : '');
    const cached = guestCache.get(hash);
    if (cached && cached.expiresAt > Date.now()) {
      const logId = await logHelpQuestion({ mode: 'public', question: q, answered: true, lang: 'ko' });
      if (cached.cls) cueQA.recordQuestion({ mode: 'public', businessId: null, question: q, cls: cached.cls, lang: 'ko', answered: true });
      return successResponse(res, { answer: cached.answer, cached: true, log_id: logId });
    }

    if (!isEnabled()) {
      return successResponse(res, {
        answer: 'PlanQ 안내 챗봇 점검 중입니다. 문의 남기기 탭으로 알려주시면 바로 답변드립니다.',
        fallback: true,
      });
    }

    // 비용폭탄 H-a — 전역 일일 상한 초과 시 LLM 호출 없이 fallback (봇넷 IP 로테이션 방어).
    if (!publicLlmBudgetOk()) {
      return successResponse(res, {
        answer: 'PlanQ 안내 챗봇이 잠시 혼잡합니다. 문의 남기기 탭으로 알려주시면 바로 답변드립니다.',
        fallback: true,
      });
    }

    const { content, fallback, blocked } = await callLLM({
      ctx: { platform: true },   // 공개 안내 챗봇 — 회사 없음(PlanQ 몫)
      purpose: 'kb_help',
      messages: [
        { role: 'system', content: (isAppBody(req.body) ? appSafePrompt(SYSTEM_PROMPT_GUEST) : SYSTEM_PROMPT_GUEST) + cueQA.CLASSIFY_INSTRUCTION },
        { role: 'user', content: q },
      ],
      // ★ maxTokens 를 여기서 덮지 않는다 — 상한은 purpose 레지스트리
      //   (services/llm.js kb_answer) 한 곳에서만 정한다. 옛 값(400)을 남겨두면
      //   gpt-5.1 의 길어진 답이 중간에 잘린다(실측 출력 75~487 토큰).
      temperature: 0.3,
      fallback: '',
    });
    if (fallback) return errorResponse(res, ...aiFail(blocked));
    const cls = cueQA.parseClassification(content); const answer = cleanText(cls.answer, q);
    if (answer) {
      guestCache.set(hash, { answer, cls, expiresAt: Date.now() + GUEST_CACHE_TTL_MS });
    }
    const logId = await logHelpQuestion({ mode: 'public', question: q, answered: !!answer, lang: 'ko' });
    cueQA.recordQuestion({ mode: 'public', businessId: null, question: q, cls, lang: 'ko', answered: !!answer });
    return successResponse(res, { answer, cached: false, log_id: logId });
  } catch (e) { next(e); }
});

router.post('/help', authenticateToken, ...helpLimiter, async (req, res, next) => {
  try {
    const { question, page_context, mode } = req.body || {};
    if (!question || typeof question !== 'string' || !question.trim()) {
      return errorResponse(res, 'question_required', 400);
    }
    const q = question.trim().slice(0, 1000);
    const reqStarted = Date.now();
    // 앞선 대화(본인이 본 것, 크기만 묶음) — 없으면 자기가 단 "2번" 도 못 알아듣는다(2026-10-06). 짧은 후속은 직전 질문을 붙여 찾는다.
    const history = normalizeHistory(req.body?.history); const fileIds = cueFiles.parseTurnFileIds(req.body, history); let fileCtx = null;   // 2026-12-07 붙인 파일 — 숫자만, 판정·본문은 cueFiles 가 매 턴(docs/CUE_FILE_ATTACH_DESIGN.md)
    const retrievalQuery = history.length ? `${history[history.length - 1].q}\n${q}` : q;
    let workspaceBizId = null;   // #81 — 툴 제안(로스터 주입·proposed_action)에 재사용
    const panelAllowed = { talk: null, mail: null };   // 대화 기록(우측 패널) 저장은 여기서 권한 확인을 끝낸 대상만 — services/cueHistory.saveTurn

    if (!isEnabled()) {
      return successResponse(res, {
        answer: 'AI 도움말을 위해 OpenAI 키가 필요합니다. 운영자에게 문의해주세요.',
        fallback: true,
      });
    }

    // 플랜 쿼터 — Cue 월간 액션 (workspace 모드에서만 차감, qhelper 는 free)
    //   ★ 여태 bizId 가 항상 undefined 라 이 게이트는 **한 번도 작동한 적이 없다**.
    //     resolveBusinessId 로 실제 워크스페이스를 잡으면서 비로소 작동한다.
    const finalModeForGate = mode === 'workspace' ? 'workspace' : 'qhelper';
    if (finalModeForGate === 'workspace') {
      const { businessId: bizId, stale, denied } = await resolveBusinessId(req);
      if (stale) return staleResponse(res, stale);
      if (denied) return errorResponse(res, 'cue_staff_only', 403);
      // 워크스페이스를 안 밝힌 요청도 거절 — 여태는 한도 확인을 건너뛰고 문맥 없는 AI 를 불렀다(헤더만 빼면 고객도 통과)
      if (!bizId) return errorResponse(res, 'no_workspace', 400);
      const planEngine = require('../services/plan');
      const planCan = await planEngine.can(bizId, 'use_cue', { actions: 1, actionType: 'help' });   // 무게 3 — 기록과 같은 표(config/plans.cueWeight)
      if (!planCan.ok) {
        return res.status(422).json(planEngine.buildQuotaError(planCan, bizId));
      }
    }

    // 사이클 P7 — 모드 분리 (qhelper / workspace)
    const finalMode = mode === 'workspace' ? 'workspace' : 'qhelper';
    const basePrompt = finalMode === 'workspace' ? SYSTEM_PROMPT_WORKSPACE : SYSTEM_PROMPT_QHELPER;
    // 앱에서 온 질문은 요금·체험 안내를 빼고 답한다(App Store 3.1.3(f) · services/cuePrompts.appSafePrompt)
    const inApp = isAppBody(req.body);
    const systemPrompt = inApp ? appSafePrompt(basePrompt) : basePrompt;

    // Q위키 RAG → sources[]. ★ Cue 모드에도(여태 qhelper 만 → 제품 질문에 일반론, 2026-10-06) · 4건(3건이면 정답 글 4위가 빠졌다).
    //   ★ 2026-10-23 «검색창 Cue 가 너무 오래 걸려» — 문맥 수집(아래)과 서로 기대는 것이 없는데 그 **뒤에** 순서대로 돌아
    //     임베딩 왕복(0.15~0.6초)만큼 더 기다렸다. 먼저 띄우고 문맥을 붙인 뒤에 받는다(실패는 안에서 삼켜 빈 결과).
    const wikiP = require('../services/wikiSearch').retrieveForAnswer(retrievalQuery, { limit: 4, app: inApp });

    // 페이지 컨텍스트는 두 모드 모두 공유 (현재 보고 있는 화면)
    let ctxBlock = ''; let toolRulesInPrefix = false;   // toolRulesInPrefix — 도구 고정 규칙을 첫 system(캐시 앞부분)에 실었나
    if (page_context && typeof page_context === 'object') {
      ctxBlock += `현재 페이지: ${page_context.path || '?'}${page_context.section ? ` · 섹션: ${page_context.section}` : ''}`;
    }

    // workspace 모드만 워크스페이스 데이터 컨텍스트 주입 (격리)
    if (finalMode === 'workspace') {
      try {
        // (stale 은 위 쿼터 게이트에서 이미 409 로 끝났다 — 같은 workspace 모드)
        const { businessId } = await resolveBusinessId(req);
        if (businessId) {
          const { buildCueContext } = require('../services/cue_context');
          const { getUserScope } = require('../middleware/access_scope');
          // ★ 프론트는 pathname 과 search 를 **따로** 보낸다(CueHelpDrawer submit).
          //   그래서 여태 `path.match(/\?project=/)` 는 **한 번도 맞은 적이 없다** — 쿼리로 오는
          //   프로젝트·고객 컨텍스트가 통째로 죽어 있었다(`?task=` 만 둘을 이어 붙여 검사해서 살아남았다).
          //   둘을 이어 붙인 것을 정본으로 쓴다.
          const path = page_context?.path || '';
          const loc = String(path) + String(page_context?.search || '');
          const projMatch = loc.match(/\/projects\/p\/(\d+)/) || loc.match(/[?&]project=(\d+)/);
          const clientMatch = loc.match(/[?&]client=(\d+)/);
          // #227 — 채팅방·메일 스레드를 **보면서** 묻는 경우. 화면이 URL 에 싱크해 두는 값을 읽는다
          //   (QTalk `/talk?conv=N` · QMail `?thread=N`). 클라가 준 id 는 아래에서 반드시 재검증한다.
          const convMatch = loc.match(/[?&]conv=(\d+)/);
          const threadMatch = loc.match(/[?&]thread=(\d+)/);
          // #61 — 질문자 권한 scope 계산 → 전방위 검색을 권한 범위 내로 격리
          const scope = await getUserScope(req.user.id, businessId, req.user.platform_role);
          // 지금 보고 있는 노트(/notes/N) — 먼저 띄우고 문맥을 모은 뒤 받는다. 권한은 q-note 가 노트 상세와 같은 문으로 본다.
          const noteP = require('../services/cueNoteContext').noteBlock({ businessId, userId: req.user.id, platformRole: req.user.platform_role, scope, pageContext: page_context, question: retrievalQuery });
          // 워크스페이스 1회 조회 — 정체성(누구의 워크스페이스인가) + 시간대.
          //   여태 businessTimezone 을 안 넘겨 "오늘/다가오는 일정" 표기가 Asia/Seoul 고정이었다.
          const { Business } = require('../models');
          const biz = await Business.findByPk(businessId, {
            attributes: ['id', 'name', 'brand_name', 'brand_tagline', 'legal_name', 'timezone'],
          });
          // ★ 클라가 준 conv/thread id 를 **믿지 않는다.** 화면에서 보이는 것만 Cue 도 본다.
          //   신규 술어를 만들지 않는다 — 화면 목록이 쓰는 것과 **같은 함수**를 쓴다.
          //   (사본을 만들면 화면과 Cue 의 가시성이 갈라져, 못 보는 대화 내용이 답변으로 샌다.)
          let allowedConvId = null;
          if (convMatch) {
            try {
              const { Conversation } = require('../models');
              const { canAccessConversation, isPlatformConversation } = require('../middleware/access_scope');
              const conv = await Conversation.findOne({
                where: { id: Number(convMatch[1]), business_id: businessId },
                attributes: ['id', 'business_id', 'client_id', 'channel_type'],
              });
              // PlanQ 안내방은 워크스페이스 Cue 문맥에 싣지 않는다(PlanQ 팀과의 대화 — 업무 자료가 아니다).
              if (conv && !isPlatformConversation(conv) && await canAccessConversation(req.user.id, conv, scope)) allowedConvId = conv.id;
            } catch (e) { console.warn('[cue] conv 접근검사', e.message); }
          }
          let allowedThreadId = null;
          let threadLink = null;   // 볼 수 있는 메일이 연결된 고객·프로젝트 — 다음 할 일 판단의 근거
          if (threadMatch) {
            try {
              const { EmailThread } = require('../models');
              const { accessibleAccountIds } = require('../services/mailIdentity');
              const th = await EmailThread.findOne({
                where: { id: Number(threadMatch[1]), business_id: businessId },
                attributes: ['id', 'account_id', 'client_id', 'project_id'],
              });
              if (th) {
                const acctIds = await accessibleAccountIds(businessId, req.user.id);
                // 남의 **개인** 메일함(owner_user_id 가 타인)은 구조적으로 제외된다.
                if (acctIds.includes(th.account_id)) {
                  allowedThreadId = th.id;
                  threadLink = { clientId: th.client_id || null, projectId: th.project_id || null };
                }
              }
            } catch (e) { console.warn('[cue] thread 접근검사', e.message); }
          }

          const ctx = await buildCueContext({
            businessId,
            conversationId: allowedConvId,
            emailThreadId: allowedThreadId,
            // 메일을 보며 묻는데 화면 주소에 프로젝트·고객이 없으면 그 메일에 연결된 것을 쓴다(맥락 패널이 보여 주는 것과 같다).
            //   스냅샷은 각자 질문자 scope 로 다시 거른다(프로젝트 fail-closed · 고객 재무는 권한자만).
            projectId: projMatch ? Number(projMatch[1]) : (threadLink?.projectId || null),
            clientId: clientMatch ? Number(clientMatch[1]) : (threadLink?.clientId || null),
            userId: req.user.id,
            query: retrievalQuery,
            businessTimezone: biz?.timezone || null,
            business: biz || null,
            // 내부 화면(Q helper 드로어)에서 본인이 보는 답변 — 스태프 전용 정보 주입 허용.
            // 기본값은 좁은 쪽(client_facing)이라 **여기서만 명시적으로 넓힌다**.
            audience: 'internal',
            // ★ 이 답은 **묻는 사람의 Q helper 드로어에만** 뜬다 — 그래서 개인 자료
            //   (내 Q Note 회의록)를 실을 수 있는 유일한 경로다. 대화방에 게시되는
            //   cue_orchestrator 는 이 값을 넘기지 않는다(기본값 'none' = 안 싣는다).
            personalScope: 'self',
            scope,
            // 이 턴은 읽기 도구 루프가 돈다(아래 useTools 와 같은 조건) — 커버리지 선언이 «못 본다» 대신 «찾아본다» 로 말한다
            readTools: CUE_TOOLS_ENABLED, skipFileTextIds: fileIds.all,   // 붙인 파일은 이름 매칭 발췌에서 뺀다(아래 파일 블록과 중복 방지)
          });
          fileCtx = await cueFiles.loadTurnFiles(req, { businessId, scope, ids: fileIds });   // 질문자 scope · 고객이면 0(Fable B2)
          if (ctx.markdown) ctxBlock += `\n\n# 워크스페이스 현황\n${ctx.markdown}`;
          ctxBlock += await noteP;
          workspaceBizId = businessId;
          panelAllowed.talk = allowedConvId; panelAllowed.mail = allowedThreadId;
          // #81 — 툴 활성 시 오늘/시간대/멤버 로스터 주입 (담당자 이름 정확 해석의 핵심)
          if (CUE_TOOLS_ENABLED) {
            toolRulesInPrefix = true;   // 고정 규칙은 첫 system 으로 — 여기는 날짜·명단만(Fable ② (a), docs/AI_COST_AUDIT_2026-12-05.md §9)
            try { ctxBlock += `\n\n${await cueTools.buildToolSystemContext(businessId, undefined, req.user.id, { withRules: false })}`; }
            catch (e) { console.warn('[cue/help tools ctx]', e.message); }
            // 옮길 수 있는 일정 목록(#id·요일·시각, 일정 얘기일 때만) — 없으면 «목요일 일정 옮겨줘» 를 못 알아듣는다
            try { const ev = await cueTools.buildEventEditContext(businessId, req.user.id, req.user.platform_role, retrievalQuery); if (ev) ctxBlock += `\n\n${ev}`; } catch (e) { console.warn('[cue/help event ctx]', e.message); }
            // 현재 보고 있는 업무(?task=N) 주입 → "이 업무 검토 요청/완료/댓글" 이 대상을 안다
            try {
              const taskMatch = (String(page_context?.path || '') + String(page_context?.search || '')).match(/[?&]task=(\d+)/);
              if (taskMatch) {
                const { Task } = require('../models'), AS = require('../middleware/access_scope');   // 볼 수 있는 업무만(공개 범위 — 남의 «나만 보기» 번호로 제목이 안 샌다)
                const cur = await Task.findOne({ where: { id: Number(taskMatch[1]), business_id: businessId }, attributes: [...new Set(['id', 'title', 'status', ...AS.TASK_VIS_ATTRS])] });
                if (cur && await AS.canAccessTask(req.user.id, cur)) ctxBlock += `\n[현재 업무] #${cur.id} "${cur.title}" (상태: ${require('../services/cueLabels').label('task', cur.status)}) — "이 업무" 는 이걸 가리킨다. submit_review·complete_task·add_task_comment 의 task_id 로 사용.`;
                else ctxBlock += require('../services/cueHelpHints').hiddenTaskLine(taskMatch[1]);   // 못 보는 업무는 «못 본다» (2026-12-20 L1-07b)
              }
            } catch (e) { console.warn('[cue/help task ctx]', e.message); }
          }
        }
      } catch (e) {
        console.warn('[cue/help workspace] context build failed:', e.message);
      }
    }

    // Q위키 검색은 위에서 문맥 수집과 **함께** 띄웠다 — 붙이는 자리(순서)는 종전 그대로 여기다.
    const { wikiSources, wikiTopArticleId, docBlocks: wikiDocBlocks } = await wikiP;
    if (wikiDocBlocks.length) {
      ctxBlock += finalMode === 'qhelper'
        ? `\n\n# 도움말 문서 (이 내용만 근거로 답변)\n${wikiDocBlocks.join('\n\n')}`
        : `\n\n# PlanQ 도움말 문서 (PlanQ 사용법·연동·설정 질문일 때의 근거 — 관련 없으면 무시)\n${wikiDocBlocks.join('\n\n')}`;
    }
    const ctxMs = Date.now() - reqStarted;

    // 흘려 보내기(SSE, docs/CUE_STREAMING_DESIGN.md) — 화면이 Accept: text/event-stream 을 실었을 때만. 위의 모든 거절(400·409·422·429)은
    //   헤더 전이라 지금 JSON 그대로다. 헤더는 문맥을 다 모은 뒤(LLM 직전)에 보낸다.
    const guard = createGuard({ allowText: [q, ...history.map((h) => h.q)], fileText: fileCtx?.fileText, lang: langOf(q) }); if (fileCtx?.reasons) guard.noteToolResult({ reason: fileCtx.reasons });
    const sse = cueStream.wantsStream(req) ? cueStream.openCueStream(res, { guard }) : null;

    // ★ 고정 지시문 / 매번 바뀌는 컨텍스트를 두 메시지로 — 캐시는 같은 앞부분만 적중하고 도구 목록(≈8.2천 토큰)은 첫 system 뒤에 붙는다(실측 1,408 → 9,728 적중).
    const taskDraft = CUE_TOOLS_ENABLED && finalMode === 'workspace' && workspaceBizId ? await cueTaskList.loadDraft(req, { businessId: workspaceBizId, panelAllowed }) : null;   // 아직 추가 전인 업무 목록(P1-A)
    const messages = cueFiles.withFileMessages([
      { role: 'system', content: systemPrompt + cueQA.CLASSIFY_INSTRUCTION + (toolRulesInPrefix ? `\n\n${cueTools.toolRulesText()}` : '') },
      ...(ctxBlock ? [{ role: 'system', content: `[컨텍스트]\n${ctxBlock}` }] : []),
      ...history.flatMap((h) => [{ role: 'user', content: h.q }, { role: 'assistant', content: historyAnswer(h) }]),
      ...cueTaskList.draftMessages(taskDraft), { role: 'user', content: q },
    ], fileCtx);   // 붙인 파일: 블록은 [컨텍스트] 뒤 별도 몫(Fable B3) · 이미지는 질문 바로 앞 · 질문은 문자열 그대로
    messages.splice(-1, 0, ...require('../services/cueHelpHints').englishAnswerMessages(q));   // 영어 질문 = 영어 답 한 줄 더 — 파일 글·지난 대화까지 다 끼운 뒤 질문 바로 앞(2027-01-02)

    // #81 — workspace 모드 + 킬스위치 on 이면 도구를 쓴다. 2026-10-12: 에이전트 카탈로그 위로 접었다(docs/CUE_REGISTRY_FOLD_DESIGN.md) —
    //   읽기는 루프가 실행(상한 라운드 4·읽기 6·12초), 쓰기는 **제안만**(카드). 실행은 execute-action 하나.
    const useTools = CUE_TOOLS_ENABLED && finalMode === 'workspace' && !!workspaceBizId;
    const purpose = finalMode === 'qhelper' ? 'kb_help' : 'kb_answer'; const llmOpts = { ctx: { businessId: workspaceBizId || req.workspaceId }, purpose, temperature: 0.3, fallback: '', cacheKey: `planq-cue-${finalMode}${inApp ? '-app' : ''}`, ...cueFiles.llmOptsFor(fileCtx, purpose) };   // maxTokens 는 덮지 않는다(services/llm.js kb_answer 단일 원천)
    let content; let fallback; let blocked; let usedModel; let input_tokens; let output_tokens; let cached_tokens = 0; let cache_write_tokens = 0; let proposedAction = null; let proposedActions = []; let supersedes = null;
    if (useTools) {
      const conv = await cueTools.converse({ p: await cueTools.principalOf(req.user.id, workspaceBizId, req.user.platform_role), messages, callLLM, llmOpts, guard, draft: taskDraft, canOpen: !!req.body?.can_open,
        ...(sse ? { onEvent: sse.onEvent, isCanceled: sse.gone } : {}) });
      ({ content = '', fallback = false, blocked } = conv); supersedes = conv.supersedes || null; proposedAction = conv.proposal || null; proposedActions = conv.proposals || (proposedAction ? [proposedAction] : []);
      ({ model: usedModel, input_tokens, output_tokens, cached_tokens = 0, cache_write_tokens = 0 } = conv.usage || {});
      console.info(`[cue/help usage] rounds=${conv.usage?.rounds || 0} in=${input_tokens || 0} cached=${conv.usage?.cached_tokens || 0} out=${output_tokens || 0} reads=${conv.reads?.length || 0} cards=${proposedActions.length} ${cueFiles.usageLog(fileCtx)} ctx_ms=${ctxMs} round_ms=${(conv.usage?.round_ms || []).join('/')} total_ms=${Date.now() - reqStarted}`);
      if (conv.reads?.length) require('../services/auditService').logAudit(req, { action: 'cue.help_reads', targetType: 'business', targetId: workspaceBizId, businessId: workspaceBizId, newValue: { reads: conv.reads } });
    } else {
      ({ content, fallback, blocked, model: usedModel, input_tokens, output_tokens, cached_tokens = 0, cache_write_tokens = 0 } = await callLLM({ ...llmOpts, messages,
        ...(sse ? { onDelta: (t) => sse.onEvent('delta', t) } : {}) }));
    }
    if (fallback) {
      const [code, status] = aiFail(blocked);
      if (sse) { sse.send('error', { message: code }); return res.end(); }
      return errorResponse(res, code, status);
    }
    const cls = cueQA.parseClassification(content); const answer = guard.clean(cls.answer);

    // ── 사용량 원장 (2026-09-03, Fable 판정) ────────────────────────────────
    //   여태 이 라우트는 `plan.can('use_cue')` **게이트는 부르면서 recordUsage 는 하지 않았다.**
    //   즉 자기가 늘리지 않는 카운터를 읽고 있었다 — /help 로 아무리 써도 한도가 안 찬다.
    //   2026-07-15 설계(#81)의 "제안 무과금" 은 두 전제 위에 있었다: 답 한 건 $0.001,
    //   그리고 게이트가 사실상 죽어 있었다는 것. 오늘 둘 다 깨졌다 —
    //   gpt-5.1 승격으로 답 한 건이 $0.0095 가 되면서, **제품에서 가장 비싼 단건 LLM 경로가
    //   유일하게 원장 행이 없는 경로**가 됐다. 사용량 화면(PlanSettings '기능별 내역')과
    //   랜딩의 "Cue 월 N 액션" 이 이 원장을 믿는데, 사용자가 Cue 라고 부르는 것이 빠져 있었다.
    //   → workspace 모드만 기록한다. 기록하면 getCueActionsThisMonth 합산에 자동으로 잡혀
    //     쿼터도 따라간다(별도 코드 없음 — 빼려면 오히려 코드를 더 짜야 한다).
    //   qhelper(제품 사용법)와 /help-public(게스트)은 게이트도 안 부르므로 무과금 유지 —
    //     "게이트를 부르는 모드 = 기록하는 모드" 로 대칭을 맞춘다.
    // ★ 2026-10-12 Irene «권고대로»(Fable) — 횟수는 **질문 한 번(턴)** 에 1회, 카드 실행은 0. 0-G «제안 무과금» 을 뒤집었다:
    //   원가(LLM)는 턴에서 나는데 횟수는 실행에 붙어, 카드만 받고 안 누른 턴이 한도 밖이었다(사용자당 월 ≈$45). 실행은 LLM 0.
    //   보통 흐름(질문→카드→실행)은 1회 그대로 · 카드 여러 장·업무 묶음도 1회. 캐시 적중분은 단가 1/10 로 적는다.
    if (finalMode === 'workspace' && workspaceBizId) {
      const { recordUsage } = require('../services/cue_orchestrator');
      recordUsage(workspaceBizId, 'help', usedModel, input_tokens || 0, output_tokens || 0, { cachedTokens: cached_tokens || 0, cacheWriteTokens: cache_write_tokens || 0 }).catch((e) => console.warn('[cue/help usage]', e.message));
    }
    // KNOWLEDGE_LOOP 축2 — qhelper 질문 로그 (workspace 모드는 위키 개선 대상 아님)
    let logId = null;
    if (finalMode === 'qhelper') {
      logId = await logHelpQuestion({
        user_id: req.user.id,
        business_id: requestScope(req, undefined).businessId || null,   // 창의 워크스페이스(추측 안 함) — 로그용이라 stale 이면 비운다
        mode: 'qhelper',
        question: q,
        lang: String(req.body.lang || 'ko').slice(0, 5),
        answered: wikiSources.length > 0,
        top_article_id: wikiTopArticleId,
      });
    }
    // 주제 분석 — 스위치(기본 켬)를 따르고 user/business id 는 저장 안 함. 원문은 qhelper + opt-in 만(함수 안에서 판정).
    cueQA.recordQuestion({ mode: finalMode, businessId: finalMode === 'workspace' ? workspaceBizId : (requestScope(req, undefined).businessId || null),
      question: q, cls, lang: String(req.body.lang || 'ko').slice(0, 5), answered: !!answer || !!proposedAction });
    // 응답 칸은 한 벌 — JSON 이면 그대로, 흘려 보내는 중이면 done 이벤트로(화면은 흘린 글을 이 answer 로 덮는다).
    // 대화 기록(본인만 · CUE_HISTORY_SYNC_DESIGN §1-3) — history_on 일 때만 · 떠나 취소된 답은 저장 안 함 · 실패해도 답은 간다(saved:false)
    const hist = (sse && sse.gone()) ? null : await require('../services/cueHistory').saveTurn(req, { mode: finalMode, businessId: workspaceBizId, panelAllowed, q, answer, sources: wikiSources, proposals: proposedActions, fileIds: fileIds.cur, logId, supersedes });
    const payload = {
      answer, mode: finalMode, sources: wikiSources, log_id: logId, ...(hist || {}),
      // proposed_action = 첫 카드(옛 번들 호환) · proposed_actions = 한 답의 카드 전부(최대 3, 서로 독립 — Fable D2)
      ...(proposedAction ? { proposed_action: proposedAction, proposed_actions: proposedActions } : {}),
    };
    if (sse) { sse.send('done', payload); return res.end(); }
    return successResponse(res, payload);
  } catch (e) {
    if (cueStream.endStreamOnError(res, e)) return;
    next(e);
  }
});

// ═══════════════════════════════════════════════
// #81 POST /api/cue/execute-action — 확인 카드 [추가] → 실행
//   actor = 사용자 본인. cue_tools.executeTool 이 검증 → 행동 계층 dispatch (메뉴 권한·assertAssignable·감사·broadcast).
//   execute-action 은 사용자가 이미 정상 라우트로 할 수 있는 것과 동일한 게이트된 행동을 부르는 대체 입구 —
//   새 권한 상승 경로 0. 그래서 confirm 을 서버에 저장하지 않는다(stateless, 클라 params 는 여기서 재검증).
// ═══════════════════════════════════════════════
router.post('/execute-action', authenticateToken, ...helpLimiter, async (req, res, next) => {
  try {
    if (!CUE_TOOLS_ENABLED) return errorResponse(res, 'tools_disabled', 403);
    const { tool, params } = req.body || {};
    if (!tool || !(cueTools.WRITE_TOOLS.has(tool) || cueTools.isAlias(tool) || cueTools.HIGH_TOOLS.has(tool))) return errorResponse(res, 'unknown_tool', 400);   // HIGH_TOOLS(고객 보관·삭제)는 executeTool 의 별도 갈래 — docs/CUE_HIGH_ACTIONS_DESIGN.md

    // businessId 는 인증 컨텍스트에서 서버가 도출 (클라 business_id 불신). 행동 계층이 멤버십 재검증.
    //   ★ 여태 active 가 안 실려 **첫 멤버십 워크스페이스에 생성·과금**되고 있었다 — 전환해도 그대로.
    const { businessId, stale, denied } = await resolveBusinessId(req);
    if (stale) return staleResponse(res, stale);
    if (denied) return errorResponse(res, 'cue_staff_only', 403);
    if (!businessId) return errorResponse(res, 'no_workspace', 400);

    // 한도는 이 카드를 낸 /help 턴이 이미 1회 셌다(2026-10-12 턴 과금) — 실행은 계량·한도 게이트 없음(executeTool 이 meter:false).

    const actor = { kind: 'user', userId: req.user.id, platformRole: req.user.platform_role, req };
    // 저장된 카드(turn_id·card_idx)면 턴을 잠가 한 번만 · 만료·넘김·두 번 누름을 서버가 판정(CUE_HISTORY_SYNC_DESIGN §1-4). 없으면 null → 종전 그대로.
    const histOut = await require('../services/cueHistory').executeCardFromBody(req, { tool, businessId, run: () => cueTools.executeTool(actor, businessId, tool, params || {}) });
    if (histOut) return res.status(histOut.http).json(histOut.body);
    const r = await cueTools.executeTool(actor, businessId, tool, params || {});
    if (!r.ok) return r.footprint ? res.status(r.http || 409).json({ success: false, message: r.code, footprint: r.footprint }) : errorResponse(res, r.code, r.http || 400);

    // 감사(agent.<tool>, provider cue)는 runTool 이 1행 남긴다 — 여기서 또 쓰면 두 번이 된다(설계 A).
    //   결과: entity_type·entity_id·open_url + 완료 못 간 사유·옮기기 결과·Meet 경고·replayed(두 번 누름). 카드가 안내한다.
    return successResponse(res, r.data, 'executed', 201);
  } catch (e) { next(e); }
});

// KNOWLEDGE_LOOP 축2 — 답변 피드백 (도움됐어요/아니요). 공개 위키챗도 허용 — guest rate 재사용.
router.post('/help-feedback', async (req, res, next) => {
  try {
    const { log_id, feedback } = req.body || {};
    if (!Number.isInteger(log_id) || !['helpful', 'not_helpful'].includes(feedback)) {
      return errorResponse(res, 'invalid_request', 400);
    }
    const rate = checkGuestRate(getClientIp(req));
    if (!rate.ok) return errorResponse(res, 'rate_limit', 429);
    const { HelpQuestionLog } = require('../models');
    const row = await HelpQuestionLog.findByPk(log_id);
    if (!row) return errorResponse(res, 'not_found', 404);
    if (row.feedback) return errorResponse(res, 'already_submitted', 409);
    await row.update({ feedback, feedback_at: new Date() });
    return successResponse(res, { ok: true });
  } catch (e) { next(e); }
});

module.exports = router;
