// LLM 게이트웨이 — PlanQ 의 모든 LLM/임베딩 호출은 여기 하나를 지난다.
//
// 왜 필요한가: 여태 13곳이 각자 `fetch('https://api.openai.com/...')` 를 복붙했다. 그래서
//   - 429(레이트리밋)·502 를 아무도 재시도하지 않았다 → 답변 초안·번역·추출이 조용히 실패
//   - 타임아웃·모델·temperature 가 파일마다 달랐고, 모델을 바꾸려면 13곳을 고쳐야 했다
//   - 한 달에 LLM 을 몇 번 불렀고 몇 번 실패했는지 아무도 몰랐다 (운영 관측 0)
//   - 입력 크기 상한이 없는 호출이 섞여 있었다 (비용 폭탄 — memory: project_cost_guard_audit)
//
// 이 파일이 책임지는 것: 키 확인 · 모델 레지스트리 · 입력 상한 · 타임아웃 · 재시도(백오프) ·
//   실패 시 호출부가 준 fallback 반환(throw 하지 않음 — LLM 은 있으면 좋은 것이지 없으면 죽는 게 아니다) ·
//   토큰/지연/실패 통계.
//
// 이 파일이 책임지지 않는 것 (호출부의 몫): 권한(위임자 principal), 플랜 게이트(plan.can('use_cue')),
//   사용량 차감(recordCueAction), rate-limit(costGuard). 게이트웨이는 "어떻게 부르는가" 만 안다.
//   누가 부를 자격이 있는가는 도메인이 안다 — memory: project_agent_permission_model.
const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
const API_BASE = process.env.OPENAI_API_BASE || 'https://api.openai.com/v1';
// 실비 장부·일일 브레이크(services/aiBudget) + «누구 몫»(services/aiUsageContext) — 모든 호출이 여기를 지나므로 장부에서 빠지는 호출이 없다.
const secretMask = require('./secretMask');
const aiBudget = require('./aiBudget');
// 우리 쪽 문제(선불 잔액 소진·키 오류)로 멈춘 것을 관리자에게 긴급으로 — 실제 거절을 여기서 본다(services/aiOutage)
const aiOutage = require('./aiOutage');
const { currentOwner, markBudgetBlocked, inRequest } = require('./aiUsageContext');

// 용도별 모델·기본값 레지스트리. 모델 교체는 여기 한 줄 (또는 env LLM_MODEL_<PURPOSE>).
//   maxInputChars — 프롬프트 총량 상한. 넘으면 잘라서 보낸다(요금은 입력 토큰에도 붙는다).
//   ※ 아래 값은 **옛 호출부의 실제 값과 1:1** 이다 (게이트웨이 이관은 동작 무변경 리팩터 — Fable D-1).
//     레지스트리가 실제와 다르면 그건 문서가 아니라 거짓말이다. 값을 바꾸려면 여기서 의도적으로 바꾼다.
const PURPOSES = {
  // ★ 2026-12-21 옛 gpt-4o-mini(24 용도)·gpt-4.1-mini(bizreg_read·kb_help) → gpt-6-luna (OpenAI 2027-01-14 종료 · Irene «권고대로» ·
  //   docs/OPENAI_MODEL_RETIREMENT_2027-01.md). 아래 주석의 «4o-mini»·«4.1-mini» 실측은 그때 모델 기준 기록이다.
  // ── Cue 답변 계열 — gpt-5.1 (2026-09-03, Irene 결정) ──────────────────────
  //   Irene: "cue가 너무 성능이 낮아 … 딴 소리 하거나 도움 안되면 안되거든."
  //   같은 프롬프트·같은 질문("plesk용")으로 A/B 실측한 결과가 근거다:
  //     gpt-4o-mini → "제가 아직 그 영역은 못 봅니다. Q docs 메뉴에서 확인하세요" (회피)
  //     gpt-5.1     → 무엇을 찾는지 세 갈래로 되물으며 우리 워크스페이스 맥락으로 좁힘
  //   ★ maxTokens 를 함께 올린 이유 (Fable 실측으로 한 번 정정됨 — 2026-09-03):
  //     gpt-5.1 은 **우리 호출 형태에서는 추론 토큰을 쓰지 않는다**(reasoning_tokens=0).
  //     그래도 상한을 올린 것은 답이 실제로 길어졌기 때문이다 — 4o-mini 는 21~32 토큰짜리
  //     회피 한 줄을 냈고 gpt-5.1 은 75~487 토큰으로 근거와 선택지를 준다. 옛 상한(400)이면
  //     그 답이 중간에 잘린다. 상한은 천장이지 목표가 아니라 짧은 답에서는 비용이 그대로다.
  //   ※ `reasoning_effort` 를 붙이는 순간 이야기가 달라진다 — 그때는 추론 토큰이 이 예산을
  //     먼저 먹고, **gpt-5.1 도 temperature 0.3 을 400 으로 거부한다**(실측). 그 옵션을 쓸
  //     거면 modelCaps 에 그 조합을 먼저 기록할 것.
  cue_reply:      { model: 'gpt-5.1', temperature: 0.3, maxTokens: 1500, timeoutMs: 45_000, maxInputChars: 24_000 },
  cue_task:       { model: 'gpt-5.1', temperature: 0.3, maxTokens: 2400, timeoutMs: 45_000, maxInputChars: 32_000 },
  task_extract:   { model: 'gpt-6-luna', temperature: 0.1, maxTokens: 1500, timeoutMs: 45_000, maxInputChars: 32_000 },
  // Q sale 문의 추출 — 전화 메모·메일 본문 한 덩어리에서 이름·회사·연락처를 **뽑기만** 한다.
  //   생성이 아니라 추출이라 temperature 0, 출력이 짧다(필드 6개 + 한 줄 요약). 입력 캡은 긴 메일 본문 기준.
  sale_extract:   { model: 'gpt-6-luna', temperature: 0, maxTokens: 500, timeoutMs: 30_000, maxInputChars: 12_000 },
  task_plan:      { model: 'gpt-6-luna', temperature: 0.2, maxTokens: 2000, timeoutMs: 45_000, maxInputChars: 16_000 },
  // 2026-10-12 — Cue 바에 업무를 8개 넘게 나열하면 2,000토큰에서 JSON 이 잘려 전량 유실됐다(422).
  //   같은 분해에 출력 상한만 넓힌다(상한은 천장 — 짧은 답의 비용은 그대로). aiTaskPlanner 가 나열 수로 고른다.
  task_plan_list: { model: 'gpt-6-luna', temperature: 0.2, maxTokens: 8000, timeoutMs: 90_000, maxInputChars: 16_000 },
  // 공개 홈 «직접 눌러 보는 칸»(2026-12-31 · docs/HOME_TRY_DESIGN.md) — 비회원 글이라 sensitive: 실패 기록에 제공사 오류 본문을 싣지 않고 store:false 를 못 박는다. 다시 부르지 않는다.
  home_try:       { model: 'gpt-6-luna', temperature: 0.2, maxTokens: 1000, timeoutMs: 12_000, maxInputChars: 6_000, tier: 'background', maxAttempts: 1, sensitive: true },
  // 2026-11-16 — 프로젝트 «전체 업무 일정» 만들기(프로젝트 화면 AI 업무추가, 나열·재생성 지시 없음).
  //   Irene «너무 조금 생성돼 … 체계적인 제대로 된 프로페셔널한 일정». 4o-mini 는 5~15 범위 하단(6~9건)으로 몰리고
  //   단계 구조·기간 배치를 지키지 못했다. Cue 답·문서 수정처럼 판단 품질이 곧 기능인 곳이라 gpt-5.1.
  //   업무 30건 × 한 문장 설명 ≈ 5~7천 토큰 — 상한 14,000 은 천장(짧은 답의 비용은 그대로). 가끔 쓰는 기능이라 비용 영향 작다.
  project_plan:   { model: 'gpt-5.1', temperature: 0.2, maxTokens: 14_000, timeoutMs: 150_000, maxInputChars: 24_000 },
  // #354 루틴 설계 모드 — 같은 분해라도 **출력 부피가 다른 일**이라 task_plan 과 나눠 둔다.
  //   업무 16건 × 지침 500~1,500자면 task_plan 의 2,000토큰에서 JSON 이 중간에 잘리고,
  //   잘린 JSON 은 parse 실패로 **전량 유실**된다(부분 복구 경로가 없다). 12,000 은
  //   4o-mini 출력 상한(16,384) 안에서 그 최악을 담는 값이다. 지침이 길어 90초로는
  //   모자랄 수 있어 timeout 도 함께 올린다.
  routine_plan:   { model: 'gpt-6-luna', temperature: 0.2, maxTokens: 12_000, timeoutMs: 120_000, maxInputChars: 24_000 },
  // Cue 학습 — 고객방 초안 고침 묶음(주 1회·워크스페이스당 1회) → «답장 방식» 제안 카드 최대 3장(services/cueReplyStyleLearn)
  cue_learn:      { model: 'gpt-6-luna', temperature: 0.2, maxTokens: 900,  timeoutMs: 45_000, maxInputChars: 14_000 },
  task_estimate:  { model: 'gpt-6-luna', temperature: 0.2, maxTokens: 100,  timeoutMs: 20_000, maxInputChars: 12_000 },
  mail_reply:     { model: 'gpt-6-luna', temperature: 0.3, maxTokens: 800,  timeoutMs: 45_000, maxInputChars: 24_000 },
  // 플랫폼 관리자 피드백·문의 답변 초안(services/adminReplyDraft) — 저장·발송 없음, 비용은 플랫폼 몫
  //   2026-11-02 gpt-4o-mini → gpt-5.1: mini 는 관리자 지시(«보완했으니 확인해 보라고»)를 무시하고 접수 때 조사(«기능 없음»)를
  //   매번 같은 말로 따랐다(Irene «내가 입력한 거 참고도 안 하고 멋대로 같은 말»). 관리자 전용·하루 100회 한도라 비용은 작다.
  admin_reply:    { model: 'gpt-5.1', temperature: 0.3, maxTokens: 1200, timeoutMs: 45_000, maxInputChars: 16_000, tier: 'background' },
  mail_summary:   { model: 'gpt-6-luna', temperature: 0.2, maxTokens: 500,  timeoutMs: 45_000, maxInputChars: 24_000 },
  // Q sale 히스토리 요약 (docs/Q_SALE_DESIGN.md §10) — 입력은 타임라인 전 채널이고 출력은
  //   문장마다 **근거 인덱스(refs)** 를 단 JSON 이다. 근거를 요구하면 답이 길어지므로 mail_summary 보다 넉넉히.
  //   입력 상한은 설계의 capText(8000자)보다 크게 둔다 — 자르는 책임은 생성기(saleSummary)가 지고,
  //   게이트웨이 상한에서 **꼬리가 조용히 잘리면** 최근 접점이 사라진 요약이 나온다.
  sale_summary:   { model: 'gpt-6-luna', temperature: 0.2, maxTokens: 1200, timeoutMs: 60_000, maxInputChars: 12_000 },
  // 명함 사진 읽기(docs/NAME_CARD_V3_STRATEGY.md 9절 결정 3) — 이미지 1장(≤1024px, detail low)에서 칸 10개만 뽑는다.
  //   추출이라 temperature 0 · 출력이 짧다. 글자 부분 상한(maxInputChars)은 callLLMImage 가 직접 본다.
  card_read:      { model: 'gpt-6-luna', temperature: 0, maxTokens: 400, timeoutMs: 30_000, maxInputChars: 4_000 },
  // 사업자등록증 읽기(2026-10-23 Fable 설계) — 이미지 1장(≤1600px, detail high)에서 사업자 칸 6개 + 문서 종류만.
  //   모델은 실측으로 4.1-mini — 같은 합성 등록증에서 4o-mini 는 주소를 틀리고(월드컵북로→월드컵로) 입력 25,545 토큰,
  //   4.1-mini 는 정확 + 3,122 토큰(≈$0.0013/장), 4o 는 정확 + 809 토큰(≈$0.002/장).
  bizreg_read:    { model: 'gpt-6-luna', temperature: 0, maxTokens: 400, timeoutMs: 45_000, maxInputChars: 4_000 },
  // 인사이트 글 SNS 소재(2026-10-22, docs/SNS_PUBLISH_DESIGN.md §6) — 채널 6곳 본문 + 훅 5개 + 카드 4장 문구 JSON.
  //   Irene «마케팅 탁월하게» — 회피·밋밋한 문장이 곧 결함이라 Cue 답과 같은 gpt-5.1. 출력이 길어 상한 넉넉히.
  //   비용은 플랫폼 몫(cue_usage 에 안 센다) · 관리자 perUserLimiter 가 막는다.
  release_note:   { model: 'gpt-5.1', temperature: 0.3, maxTokens: 6000, timeoutMs: 120_000, maxInputChars: 60_000, tier: 'background' },
  // 기능 영상 유튜브 제목·설명·태그 + 영문 제목·요약 + SNS 채널 본문 — 한 번에(§21.8 비차단 4·11). 영상 1편당 1회.
  video_youtube_meta: { model: 'gpt-5.1', temperature: 0.5, maxTokens: 5000, timeoutMs: 120_000, maxInputChars: 16_000, tier: 'background' },
  social_draft:   { model: 'gpt-5.1', temperature: 0.6, maxTokens: 6000, timeoutMs: 120_000, maxInputChars: 20_000, tier: 'background' },
  // SNS 소재 자기검토(2026-12-13, docs/SNS_LANG_CAROUSEL_DESIGN.md §4.4) — 원문 + 초안 + 기계 위반 → 다섯 물음 판정 + 고친 전체 초안. 낮은 온도.
  social_draft_check: { model: 'gpt-5.1', temperature: 0.2, maxTokens: 7000, timeoutMs: 150_000, maxInputChars: 40_000, tier: 'background' },
  translation:    { model: 'gpt-6-luna', temperature: 0.1, maxTokens: 2000, timeoutMs: 20_000, maxInputChars: 16_000 },
  // 메일 본문 번역 — 채팅 한 줄과 달리 수천 자다. 20초/2000토큰이면 JSON 이 중간에서 잘려
  // 재시도까지 겹쳐 2분 대기 후 실패했다(#197). 다른 mail_* 와 같은 45초로 정렬.
  translation_long: { model: 'gpt-6-luna', temperature: 0.1, maxTokens: 4000, timeoutMs: 45_000, maxInputChars: 24_000 },
  // 사람이 누르고 Cue 1회로 세는 일이라 뒷일 등급이 아니다(2026-12-24 · Fable) — 아래 report 도 같다
  // kb_extract — 원문을 거의 그대로 돌려줘 답이 원문만큼 길다. 한 조각은 12,000자(services/kbIngest splitForIngest) — 4,000 이면 8천 자 회의록이 잘려 502 였다(2026-12-30).
  kb_extract:     { model: 'gpt-6-luna', temperature: 0.1, maxTokens: 14_000, timeoutMs: 120_000, maxInputChars: 32_000 },
  // kb_tags — 옛 호출부는 temperature 를 아예 안 줬다(= API 기본 1.0). 키워드 추출에 1.0 은 실수에 가깝다
  //   (같은 문서에서 매번 다른 태그가 나온다). **의도적으로** 0.3 으로 낮춘다 — 이 한 줄만 1:1 이 아니다.
  kb_tags:        { model: 'gpt-6-luna', temperature: 0.3, maxTokens: 200,  timeoutMs: 45_000, maxInputChars: 8_000, tier: 'background' },
  // #379/Cue 확장 — 문서·파일·메일·개인일정·고객이력을 실으면 최악 컨텍스트가 ~31K chars 로
  //   32K 상한에 딱 붙는다. 상한에 걸리면 **꼬리(KB 블록)부터 조용히 잘려** 답이 나빠지는데
  //   어디서 잘렸는지 화면에 안 나온다. 여유를 준다(호출당 비용 증가는 $0.001 미만).
  //   ★ Cue 검색창·Q helper·게스트 안내가 전부 이 purpose 로 온다 — 사용자가 Cue 라고 부르는 것의 본체.
  kb_answer:      { model: 'gpt-5.1', temperature: 0.2, maxTokens: 2000, timeoutMs: 45_000, maxInputChars: 40_000 },
  // kb_help — 제품 사용법 안내(Q helper 모드·/help-public 게스트·고객지원방 Q helper)만. 도구·내 데이터 없이 도움말 문서로 답한다.
  //   2026-12-05 Fable 판정(docs/AI_COST_AUDIT_2026-12-05.md §11) + 20문항 비교: 4.1-mini 가 5.1 과 같은 수준(틀린 문항은 둘 다 검색 탓) · 원가 약 −70%.
  //   Cue 모드(내 데이터·작업)는 kb_answer(5.1) 그대로 — 4.1-mini 오답 실측. 되돌리기: LLM_MODEL_KB_HELP=gpt-5.1
  kb_help:        { model: 'gpt-6-luna', temperature: 0.2, maxTokens: 2000, timeoutMs: 45_000, maxInputChars: 40_000 },
  // 문서 AI 수정(docs/DOC_AI_EDIT_DESIGN.md) — 칸 목록을 읽고 «어느 칸을 어떻게» 만 JSON 으로 낸다.
  //   «소고기 가격» 처럼 표의 행·열머리를 맞춰 칸을 골라야 해 판단이 필요하다 → 답변 계열과 같은 모델.
  //   출력은 바뀐 칸만이라 짧지만, 문서 전체 칸을 바꾸는 지시(번역·높임말)를 대비해 상한을 넉넉히.
  //   ★ 입력 상한에서 꼬리가 잘리면 뒤쪽 칸이 «바꿀 곳 없음» 으로 조용히 빠진다 — 라우트가 이 상한 전에 400 으로 막는다(DOC_TEXT_CAP).
  doc_edit:       { model: 'gpt-5.1', temperature: 0.2, maxTokens: 12_000, timeoutMs: 120_000, maxInputChars: 90_000 },
  docs_generate:  { model: 'gpt-6-luna', temperature: 0.4, maxTokens: 3000, timeoutMs: 90_000, maxInputChars: 24_000 },
  // brief — 옛 호출부가 자료를 100,000자까지 보냈다(자료 여러 건을 합쳐 요약하는 기능). 상한을 그 아래로
  //   내리면 요약이 조용히 일부 자료를 빠뜨린다. 옛 값을 존중하되 천장은 둔다.
  brief:          { model: 'gpt-6-luna', temperature: 0.2, maxTokens: 4000, timeoutMs: 45_000, maxInputChars: 110_000 },
  // report — 옛 호출부가 데이터를 40,000자로 잘라 보냈다. 게이트웨이 상한을 그보다 낮추면 리포트가
  //   조용히 짧아진다(동작 변경). 옛 값을 그대로 존중한다.
  report:         { model: 'gpt-6-luna', temperature: 0.3, maxTokens: 1200, timeoutMs: 45_000, maxInputChars: 44_000 },
  wiki_cluster:   { model: 'gpt-6-luna', temperature: 0.3, maxTokens: 1500, timeoutMs: 45_000, maxInputChars: 24_000, tier: 'background' },
  template:       { model: 'gpt-6-luna', temperature: 0.2, maxTokens: 1500, timeoutMs: 45_000, maxInputChars: 16_000 },
  // 급여(docs/PAYROLL_DESIGN.md §7) — 항목 틀 제안(사람·금액 안 보냄) · PDF 대장 → 표(주민번호·계좌 모양을 가린 본문만)
  payroll_preset: { model: 'gpt-6-luna', temperature: 0.2, maxTokens: 1500, timeoutMs: 45_000, maxInputChars: 4_000 },
  payroll_extract: { model: 'gpt-6-luna', temperature: 0, maxTokens: 8000, timeoutMs: 90_000, maxInputChars: 32_000 },
  // invoice_draft — 청구서 AI 작성(services/invoiceExtract.js). 등록이 없어 generic(출력 800·입력 16,000자)으로 떨어지고 있었다 —
  //   재료는 24,000자 + 지시 ~1,500자까지, 품목 30줄 JSON 은 800 토큰을 넘을 수 있다. 모델은 그대로(금액 뽑기 상향은 일치율 시험 뒤).
  invoice_draft:  { model: 'gpt-6-luna', temperature: 0, maxTokens: 4000, timeoutMs: 60_000, maxInputChars: 28_000 },
  generic:        { model: 'gpt-6-luna', temperature: 0.3, maxTokens: 800,  timeoutMs: 45_000, maxInputChars: 16_000 },
};

const EMBED_MODEL = process.env.EMBED_MODEL || 'text-embedding-3-small';
const EMBED_TIMEOUT_MS = 30_000;
const EMBED_MAX_CHARS = 8_000;

// ─────────────────────────────────────────────────────────────
// 모델 능력표 — **모델마다 받는 파라미터가 다르다**
// ─────────────────────────────────────────────────────────────
//   2026-09-03 실측. 같은 body 를 모델만 바꿔 보냈을 때:
//     gpt-4o-mini : max_tokens ✅  temperature 0.3 ✅
//     gpt-5.1     : max_tokens ❌ ("Use 'max_completion_tokens' instead")  temperature 0.3 ✅
//     gpt-5.2     : 위와 같음
//     gpt-5-mini · 5.5 · 5.6 : max_tokens ❌ · temperature ❌ (기본값 1 만 허용)
//
//   ★ 왜 표가 필요한가: 400 은 RETRYABLE 이 아니라 곧장 fallback 으로 떨어진다.
//     즉 **모델 문자열만 바꾸면 Cue 가 빈 답을 내며 조용히 죽는다** — 로그를 안 보면 모른다.
//     "모델 교체는 여기 한 줄" 이라는 약속을 지키려면 능력 차이를 게이트웨이가 흡수해야 한다.
//     (memory: feedback_column_reference_must_exist — 없는 것을 참조하면 조용히 죽는다)
//
//   판정은 접두어로 한다. 새 모델이 나와도 계열이 같으면 자동으로 맞고, 예외만 EXCEPTIONS 에 적는다.
// OpenAI 종료 모델 — env 덮어쓰기로도 쓰지 않는다(resolve). 4.1-nano 는 2026-10-23, 나머지는 2027-01-14 종료.
const RETIRED_MODELS = new Set(['gpt-4o', 'gpt-4o-mini', 'gpt-4.1', 'gpt-4.1-mini', 'gpt-4.1-nano']);
const MODEL_EXCEPTIONS = {
  // 모델명: { maxTokensParam, temperature: true(자유) | false(기본값만) }
};
function modelCaps(model) {
  const m = String(model || '');
  if (MODEL_EXCEPTIONS[m]) return MODEL_EXCEPTIONS[m];
  // gpt-6 계열 (2026-12-21 실측 gpt-6-luna · gpt-4o/4.1 계열 종료 2027-01-14 의 공식 대체) —
  //   max_tokens ❌ · 기본 추론(medium)이라 «Apple» 한 단어에 추론 73토큰 → 짧은 상한이면 본문 0자.
  //   reasoning_effort 'none' 이면 추론 0 · temperature 0~0.6 받음(none 이 아니면 temperature 는 1 만 → 400).
  //   'minimal' 은 거절(400). 그래서 이 계열은 늘 'none' 을 보내고 temperature 를 같이 보낸다(옛 4o-mini 와 같은 «추론 없는» 동작).
  if (/^gpt-6/.test(m)) return { maxTokensParam: 'max_completion_tokens', temperature: true, reasoningEffort: 'none', longCache: false };
  // gpt-5 계열 · o 시리즈(추론 모델) — 토큰 상한 파라미터 이름이 다르다
  const isNewGen = /^(gpt-5|o[1-9])/.test(m);
  if (!isNewGen) return { maxTokensParam: 'max_tokens', temperature: true };
  // 그 안에서도 temperature 를 받는 것과 기본값만 받는 것이 갈린다.
  //   받는 것: gpt-5.1 · gpt-5.2 (실측). 나머지(mini·nano·5.5·5.6·o 시리즈)는 기본값만.
  const acceptsTemp = /^gpt-5\.(1|2)(-|$|\d)/.test(m) && !/-(mini|nano)/.test(m);
  // 공급자 프롬프트 캐시 24시간 보존 — gpt-5.1 실측으로 받는 것만(모르는 모델에 보내면 400 → 조용한 fallback).
  const longCache = /^gpt-5\.1(-|$)/.test(m) && !/-(mini|nano)/.test(m);
  return { maxTokensParam: 'max_completion_tokens', temperature: acceptsTemp, longCache };
}

// 재시도 — 429(레이트리밋)와 5xx(일시 장애)만. 4xx(잘못된 요청)는 다시 보내도 같은 답이다.
const MAX_ATTEMPTS = 3;
const RETRYABLE = new Set([408, 409, 429, 500, 502, 503, 504]);

/** 실패 응답이 잔액 소진·키 오류면 사건으로 보고하고 true(다시 해도 같은 답 — 재시도하지 않는다). */
function noteOutage(status, body) {
  let err = {};
  try { err = JSON.parse(body).error || {}; } catch { /* 본문이 JSON 이 아니면 상태 코드만 본다 */ }
  const kind = aiOutage.classify('openai', status, err.code, err.type);
  if (!kind) return false;
  aiOutage.reportFail({ provider: 'openai', kind, keyFp: aiOutage.OPENAI_FP, source: 'backend', message: `${status} ${err.code || err.type || ''}` });
  return true;
}

const stats = {
  calls: 0, ok: 0, failed: 0, fallback: 0, retries: 0,
  input_tokens: 0, output_tokens: 0, total_ms: 0,
  by_purpose: {},   // purpose → { calls, ok, failed, ms }
  last_error: null, // { at, purpose, status, message }
};

function isEnabled() { return !!OPENAI_API_KEY; }

function resolve(purpose, opts = {}) {
  const base = PURPOSES[purpose] || PURPOSES.generic;
  let envModel = process.env[`LLM_MODEL_${String(purpose).toUpperCase()}`];
  // OpenAI 가 끈 모델이 env 에 남아 있으면 쓰지 않는다(2026-12-21 — 404 → 조용한 fallback 이 된다). 기본값으로.
  if (envModel && RETIRED_MODELS.has(envModel)) envModel = null;
  return {
    model: opts.model || envModel || base.model,
    temperature: opts.temperature ?? base.temperature,
    maxTokens: opts.maxTokens || base.maxTokens,
    timeoutMs: opts.timeoutMs || base.timeoutMs,
    maxInputChars: opts.maxInputChars || base.maxInputChars,
    // 일일 브레이크 등급 — 'background'(뒷일) 는 1차 한도에서 멈추고, 나머지(사람이 누른 일)는 2차에서만 멈춘다(services/aiBudget)
    tier: base.tier || 'interactive',
    maxAttempts: base.maxAttempts || MAX_ATTEMPTS,
    sensitive: !!base.sensitive,   // 원문을 어디에도 남기면 안 되는 용도 — 실패 기록은 상태 코드만, store:false
  };
}

// 입력 총량 상한 — 마지막 메시지(보통 실제 내용)부터 자른다. 시스템 프롬프트는 보존.
function capMessages(messages, maxChars) {
  const total = messages.reduce((n, m) => n + String(m.content || '').length, 0);
  if (total <= maxChars) return { messages, truncated: false };
  const out = messages.map((m) => ({ ...m }));
  let over = total - maxChars;
  for (let i = out.length - 1; i >= 0 && over > 0; i--) {
    if (out[i].role === 'system') continue;
    const c = String(out[i].content || '');
    if (c.length <= 200) continue;
    const keep = Math.max(200, c.length - over);
    over -= (c.length - keep);
    out[i].content = c.slice(0, keep) + '\n…(입력이 길어 일부 생략됨)';
  }
  return { messages: out, truncated: true };
}

function bump(purpose, field, n = 1) {
  const p = stats.by_purpose[purpose] || (stats.by_purpose[purpose] = { calls: 0, ok: 0, failed: 0, ms: 0 });
  p[field] = (p[field] || 0) + n;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * LLM 호출 (chat completions).
 *
 * @param {object} p
 * @param {string} p.purpose   PURPOSES 키 (모델·상한·타임아웃 결정). 없으면 'generic'
 * @param {Array}  p.messages  [{ role, content }]
 * @param {boolean} [p.json]   JSON 모드 (response_format: json_object)
 * @param {Array} [p.tools]    OpenAI function-calling 툴 목록. 주면 tool_calls 를 그대로 돌려준다.
 *                             ※ 게이트웨이는 **툴을 실행하지 않는다** — 무엇을 부를지 제안만 받는다.
 *                             실행은 행동 계층(services/taskTransition.js 계열)이 권한 검사를 거쳐서 한다.
 *                             "데이터가 바뀌는 것은 사람이 누른 뒤에만" (docs/AI_NATIVE_IMPLEMENTATION_PLAN.md D-2.5).
 * @param {string|object} [p.toolChoice]  'auto' | 'none' | { type:'function', function:{name} } | { type:'allowed_tools', … }
 * @param {string} [p.cacheKey]  공급자 프롬프트 캐시 키 — 앞부분이 같은 호출끼리 같은 값(응답의 cached_tokens 로 적중을 잰다)
 * @param {*} [p.fallback]     실패 시 content 로 돌려줄 값 (LLM 은 없으면 못 쓰는 게 아니라 덜 똑똑해질 뿐)
 * @returns {{content, tool_calls, input_tokens, output_tokens, fallback, model, ms, attempts, truncated}}
 */
/** 흘려 받을 때 자리표(⟦S1⟧)가 조각 사이에 걸리면 모았다가 되돌려 보낸다 */
function slotStream(restore, onDelta) {
  let hold = '';
  return (d) => {
    hold += d;
    const i = hold.lastIndexOf('\u27e6');
    const cut = i >= 0 && !hold.slice(i).includes('\u27e7') && hold.length - i < 8 ? i : hold.length;
    const out = restore(hold.slice(0, cut)); hold = hold.slice(cut);
    if (out) onDelta(out);
  };
}

async function callLLM({ purpose = 'generic', messages, json = false, tools = null, toolChoice = undefined, cacheKey = null, fallback = '', onDelta = null, onToolStart = null, ctx = null, ...opts }) {
  const cfg = resolve(purpose, opts);
  const started = Date.now();
  stats.calls++; bump(purpose, 'calls');

  if (!isEnabled()) {
    stats.fallback++; bump(purpose, 'failed');
    // 관찰성 — 키 미설정으로 LLM 이 조용히 안 도는 상태를 /health 에 남긴다(#179 추출 무반응 근본).
    stats.last_error = { at: new Date().toISOString(), purpose, status: 0, message: 'llm_disabled_no_api_key' };
    return { content: fallback, tool_calls: [], finish_reason: null, input_tokens: 0, output_tokens: 0, fallback: true, model: cfg.model, ms: 0, attempts: 0, truncated: false };
  }

  // 일일 지출 브레이크 — 막으면 OpenAI 를 부르지 않고 기존 실패 모양 그대로(fallback:true) + blocked:'budget'.
  //   호출부는 실패와 같은 길로 가되, Cue·노트 질문은 blocked 를 보고 «오늘은 더 쓸 수 없어요» 로 가른다(2026-12-24). 장부엔 blocked_calls 로 남긴다.
  const owner = currentOwner(ctx);
  const blocked = aiBudget.check(cfg.tier);
  if (blocked) {
    stats.fallback++; stats.blocked = (stats.blocked || 0) + 1; bump(purpose, 'failed');
    stats.last_error = { at: new Date().toISOString(), purpose, status: 0, message: `budget_${blocked}` };
    markBudgetBlocked();
    aiBudget.record({ source: 'backend', businessId: owner.businessId, userId: owner.userId, purpose: owner.ledgerName(purpose), model: cfg.model, calls: 0, blockedCalls: 1 });
    return { content: fallback, tool_calls: [], finish_reason: null, input_tokens: 0, output_tokens: 0, fallback: true, blocked: 'budget', model: cfg.model, ms: 0, attempts: 0, truncated: false };
  }

  // 비밀번호·키는 밖으로 내보내지 않는다 — 모든 OpenAI 호출이 지나는 한 곳(services/secretMask · D165). 자르기 전에 가린다(반만 남은 값 방지).
  const guard = secretMask.maskMessages(messages, { restore: secretMask.RESTORE_PURPOSES.has(purpose) });
  const capped = capMessages(guard.messages, cfg.maxInputChars);
  if (capped.truncated) console.warn(`[llm] ${purpose} 입력 상한 초과 → 잘라서 호출 (max ${cfg.maxInputChars}자)`);
  const caps = modelCaps(cfg.model);

  let lastStatus = 0;
  let lastMessage = '';
  for (let attempt = 1; attempt <= cfg.maxAttempts; attempt++) {
    try {
      const r = await fetch(`${API_BASE}/chat/completions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: cfg.model,
          messages: capped.messages,
          ...(cfg.sensitive ? { store: false } : {}),
          // ★ 파라미터 이름·지원 여부는 모델마다 다르다 (modelCaps). 틀리면 400 → 조용한 fallback.
          ...(caps.temperature ? { temperature: cfg.temperature } : {}),
          [caps.maxTokensParam]: cfg.maxTokens,
          ...(caps.reasoningEffort ? { reasoning_effort: caps.reasoningEffort } : {}),
          ...(json ? { response_format: { type: 'json_object' } } : {}),
          ...(tools && tools.length ? { tools, ...(toolChoice ? { tool_choice: toolChoice } : {}) } : {}),
          // 프롬프트 캐시 — 같은 앞부분(고정 지시문 + 도구 목록)을 쓰는 호출을 한 키로 묶는다. 캐시 적중분은 입력 단가 1/10.
          ...(cacheKey ? { prompt_cache_key: String(cacheKey).slice(0, 64), ...(caps.longCache ? { prompt_cache_retention: '24h' } : {}) } : {}),
          // 흘려 받기 — onDelta 를 준 호출만(Cue 답, docs/CUE_STREAMING_DESIGN.md). 마지막 조각에 usage 가 온다.
          ...(onDelta ? { stream: true, stream_options: { include_usage: true } } : {}),
        }),
        signal: AbortSignal.timeout(cfg.timeoutMs),
      });

      if (!r.ok) {
        lastStatus = r.status;
        const errBody = await r.text();
        lastMessage = errBody.slice(0, 300);
        if (noteOutage(r.status, errBody)) break;
        if (RETRYABLE.has(r.status) && attempt < cfg.maxAttempts) {
          // Retry-After 를 존중한다 — 무시하고 두드리면 레이트리밋이 더 길어진다
          const ra = Number(r.headers.get('retry-after'));
          const backoff = Number.isFinite(ra) && ra > 0 ? ra * 1000 : 400 * Math.pow(2, attempt - 1);
          stats.retries++;
          console.warn(`[llm] ${purpose} ${r.status} → ${backoff}ms 후 재시도 (${attempt}/${cfg.maxAttempts - 1})`);
          await sleep(Math.min(backoff, 8_000));
          continue;
        }
        break;
      }

      // ★ 분기는 이 한 줄 — readSseBody 는 r.json() 과 같은 모양을 돌려줘 아래 통계·경고·반환이 그대로다.
      aiOutage.reportOk('openai', aiOutage.OPENAI_FP);
      const data = onDelta ? await readSseBody(r, { onDelta: guard.values.length ? slotStream(guard.restore, onDelta) : onDelta, onToolStart }) : await r.json();
      const ms = Date.now() - started;
      const inTok = data.usage?.prompt_tokens || 0;
      const outTok = data.usage?.completion_tokens || 0;
      stats.ok++; stats.input_tokens += inTok; stats.output_tokens += outTok; stats.total_ms += ms;
      bump(purpose, 'ok'); bump(purpose, 'ms', ms);
      // ★ 추론을 켠 모델은 답을 쓰기 전에 추론 토큰을 먼저 태운다. 상한이 빠듯하면
      //   **200 인데 본문이 빈 문자열**로 온다 — 실패가 아니라 성공으로 세어져 화면에는
      //   "답이 안 나온다" 로만 보인다. (실측: gpt-5-mini maxTokens=16 → finish=length,
      //   reasoning=16/16, 본문 0자. gpt-5.1 은 우리 호출에선 reasoning=0 이라 해당 없음.)
      //   상한을 올리라고 로그와 stats.last_error 에 남긴다.
      const _raw = data.choices?.[0]?.message?.content || '';
      const _content = json ? secretMask.restoreJson(_raw, guard.values) : guard.restore(_raw);
      const _tools = data.choices?.[0]?.message?.tool_calls || [];
      if (!_content && !_tools.length) {
        const reasoned = data.usage?.completion_tokens_details?.reasoning_tokens || 0;
        stats.last_error = {
          at: new Date().toISOString(), purpose, status: 200,
          message: `empty_content model=${cfg.model} finish=${data.choices?.[0]?.finish_reason} reasoning_tokens=${reasoned} maxTokens=${cfg.maxTokens}`,
        };
        console.warn(`[llm] ${purpose} 응답 본문이 비었다 — model=${cfg.model} finish=${data.choices?.[0]?.finish_reason} reasoning=${reasoned}/${cfg.maxTokens}`);
      }
      // 실비 장부 — 성공한 호출만 금액이 생긴다(실패는 OpenAI 가 과금하지 않음). 기다리지 않는다.
      aiBudget.record({
        source: 'backend', businessId: owner.businessId, userId: owner.userId, purpose: owner.ledgerName(purpose), model: cfg.model,
        tokensIn: inTok, tokensCached: data.usage?.prompt_tokens_details?.cached_tokens || 0,
        tokensCacheWrite: data.usage?.prompt_tokens_details?.cache_write_tokens || 0, tokensOut: outTok,
      });
      return {
        content: _content,
        // 툴 제안 (실행 아님). tools 를 안 준 호출은 항상 빈 배열이라 기존 호출부에 영향 0.
        tool_calls: _tools,
        // 'length' 면 maxTokens 상한에서 잘린 응답 — 호출부가 "반쪽 결과 성공 처리" 를 막을 수 있다
        finish_reason: data.choices?.[0]?.finish_reason || null,
        input_tokens: inTok,
        // 입력 중 공급자 프롬프트 캐시에서 읽은 몫(단가 1/10) — 원장이 실비를 셀 때 쓴다
        cached_tokens: data.usage?.prompt_tokens_details?.cached_tokens || 0,
        // 입력 중 캐시에 새로 쓴 몫(gpt-6 계열 단가 1.25배)
        cache_write_tokens: data.usage?.prompt_tokens_details?.cache_write_tokens || 0,
        output_tokens: outTok,
        fallback: false,
        model: cfg.model,
        ms,
        attempts: attempt,
        truncated: capped.truncated,
      };
    } catch (err) {
      lastMessage = err.message || String(err);
      // 조각을 이미 화면에 흘렸으면 다시 보내지 않는다 — 같은 글이 두 번 흐른다.
      if (err.streamed) break;
      const timedOut = err.name === 'TimeoutError' || /abort/i.test(lastMessage);
      if (timedOut && attempt < cfg.maxAttempts) {
        stats.retries++;
        console.warn(`[llm] ${purpose} 타임아웃(${cfg.timeoutMs}ms) → 재시도 (${attempt}/${cfg.maxAttempts - 1})`);
        continue;
      }
      break;
    }
  }

  const ms = Date.now() - started;
  if (cfg.sensitive) lastMessage = '(내용 숨김)';
  stats.failed++; stats.fallback++; stats.total_ms += ms;
  bump(purpose, 'failed'); bump(purpose, 'ms', ms);
  stats.last_error = { at: new Date().toISOString(), purpose, status: lastStatus, message: lastMessage.slice(0, 200) };
  console.warn(`[llm] ${purpose} 실패 (${lastStatus || 'exception'}): ${lastMessage.slice(0, 200)}`);
  return { content: fallback, tool_calls: [], input_tokens: 0, output_tokens: 0, fallback: true, model: cfg.model, ms, attempts: cfg.maxAttempts, truncated: capped.truncated };
}

/**
 * 흘려 받은 본문(SSE) → chat completions 응답과 **같은 모양** `{ choices:[{ message:{content, tool_calls}, finish_reason }], usage }`.
 *   content 조각마다 onDelta(text) · 도구 조각이 처음 보일 때 도구마다 onToolStart(name) 한 번.
 *   tool_calls 는 index 별로 모은다(id·name 은 첫 조각에만, arguments 는 이어 붙인다).
 *   조각을 하나라도 내보낸 뒤 끊기면 err.streamed=true 로 던진다(호출부가 재시도하지 않게).
 */
async function readSseBody(r, { onDelta, onToolStart } = {}) {
  let content = ''; let finish = null; let usage = null; let emitted = false;
  const tools = [];
  const started = new Set();
  const handle = (line) => {
    if (!line.startsWith('data:')) return;
    const payload = line.slice(5).trim();
    if (!payload || payload === '[DONE]') return;
    let j; try { j = JSON.parse(payload); } catch { return; }
    if (j.usage) usage = j.usage;
    const ch = j.choices?.[0];
    if (!ch) return;
    if (ch.finish_reason) finish = ch.finish_reason;
    const d = ch.delta || {};
    if (typeof d.content === 'string' && d.content) {
      content += d.content; emitted = true;
      try { onDelta?.(d.content); } catch (e) { console.warn('[llm] onDelta', e.message); }
    }
    for (const tc of (Array.isArray(d.tool_calls) ? d.tool_calls : [])) {
      const i = Number.isInteger(tc.index) ? tc.index : tools.length;
      const cur = tools[i] || (tools[i] = { id: '', type: 'function', function: { name: '', arguments: '' } });
      if (tc.id) cur.id = tc.id;
      if (tc.function?.name) cur.function.name += tc.function.name;
      if (tc.function?.arguments) cur.function.arguments += tc.function.arguments;
      if (cur.function.name && !started.has(i)) {
        started.add(i); emitted = true;
        try { onToolStart?.(cur.function.name); } catch (e) { console.warn('[llm] onToolStart', e.message); }
      }
    }
  };
  try {
    const decoder = new TextDecoder();
    let buf = '';
    for await (const chunk of r.body) {
      buf += decoder.decode(chunk, { stream: true });
      let nl;
      while ((nl = buf.indexOf('\n')) >= 0) { handle(buf.slice(0, nl).replace(/\r$/, '')); buf = buf.slice(nl + 1); }
    }
    if (buf) handle(buf.trim());
  } catch (err) {
    if (emitted) err.streamed = true;
    throw err;
  }
  const toolCalls = tools.filter(Boolean);
  return {
    choices: [{ message: { content, ...(toolCalls.length ? { tool_calls: toolCalls } : {}) }, finish_reason: finish }],
    usage: usage || {},
  };
}

/**
 * 이미지 1장 + 지시문 — 명함 읽기 전용 경로(Fable 2026-10-22: capMessages 를 고치지 말고 따로 둔다).
 *   글자 부분만 상한을 직접 본다(넘으면 부르지 않는다). 이미지는 data URL(JPEG) 로 싣고 detail 은 low(비용 고정).
 *   detail 기본 low — 사업자등록증(글자가 작다)만 'high'(bizRegRead, Fable 2026-10-23).
 *   그 뒤는 callLLM 그대로(재시도·통계·fallback) — 배열 content 는 capMessages 가 길이를 세지 못해 건드리지 않는다.
 */
async function callLLMImage({ purpose = 'card_read', system, text = '', imageJpegBuf, json = true, fallback = '', detail = 'low', ctx = null }) {
  const cfg = resolve(purpose);
  if (String(system || '').length + String(text || '').length > cfg.maxInputChars) {
    return { content: fallback, tool_calls: [], input_tokens: 0, output_tokens: 0, fallback: true, model: cfg.model, ms: 0, attempts: 0, truncated: true };
  }
  if (!Buffer.isBuffer(imageJpegBuf) || !imageJpegBuf.length) {
    return { content: fallback, tool_calls: [], input_tokens: 0, output_tokens: 0, fallback: true, model: cfg.model, ms: 0, attempts: 0, truncated: false };
  }
  const content = [
    ...(text ? [{ type: 'text', text: String(text) }] : []),
    { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${imageJpegBuf.toString('base64')}`, detail: detail === 'high' ? 'high' : 'low' } },
  ];
  return callLLM({ ctx, purpose, json, fallback, messages: [{ role: 'system', content: String(system || '') }, { role: 'user', content }] });
}

/** 임베딩 — 실패 시 null (호출부가 키워드 검색으로 폴백한다) */
async function embed(text, { model = EMBED_MODEL, ctx = null } = {}) {
  const t = secretMask.maskPrecise(String(text || '')).text.slice(0, EMBED_MAX_CHARS).trim();
  if (!t || !isEnabled()) return null;
  // 일일 브레이크 — 요청 문맥 없는 임베딩(색인 작업·cron)은 뒷일, 사람이 검색할 때는 사람이 누른 일(Fable 12). 막히면 null(호출부가 키워드 검색으로 폴백).
  const owner = currentOwner(ctx);
  const blocked = aiBudget.check(inRequest() ? 'interactive' : 'background');
  if (blocked) {
    stats.blocked = (stats.blocked || 0) + 1; bump('embed', 'failed');
    markBudgetBlocked();
    aiBudget.record({ source: 'backend', businessId: owner.businessId, userId: owner.userId, purpose: owner.ledgerName('embed'), model, calls: 0, blockedCalls: 1 });
    return null;
  }
  const started = Date.now();
  stats.calls++; bump('embed', 'calls');

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const r = await fetch(`${API_BASE}/embeddings`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, input: t }),
        signal: AbortSignal.timeout(EMBED_TIMEOUT_MS),
      });
      if (!r.ok) {
        const errBody = await r.text();
        if (!noteOutage(r.status, errBody) && RETRYABLE.has(r.status) && attempt < MAX_ATTEMPTS) {
          stats.retries++;
          await sleep(400 * Math.pow(2, attempt - 1));
          continue;
        }
        const body = errBody.slice(0, 200);
        stats.failed++; bump('embed', 'failed');
        stats.last_error = { at: new Date().toISOString(), purpose: 'embed', status: r.status, message: body };
        console.warn('[llm] embed 실패', r.status, body);
        return null;
      }
      aiOutage.reportOk('openai', aiOutage.OPENAI_FP);
      // 임베딩은 흘려 받지 않는다 — 2026-10-23 callLLM 의 흘려 받기 분기가 여기에도 복사돼 onDelta 미정의로 모든 임베딩이 null 이었다.
      const data = await r.json();
      const ms = Date.now() - started;
      stats.ok++; stats.total_ms += ms;
      stats.input_tokens += data.usage?.prompt_tokens || 0;
      bump('embed', 'ok'); bump('embed', 'ms', ms);
      aiBudget.record({ source: 'backend', businessId: owner.businessId, userId: owner.userId, purpose: owner.ledgerName('embed'), model, tokensIn: data.usage?.prompt_tokens || 0 });
      return data.data?.[0]?.embedding || null;
    } catch (err) {
      if (attempt < MAX_ATTEMPTS) { stats.retries++; continue; }
      stats.failed++; bump('embed', 'failed');
      stats.last_error = { at: new Date().toISOString(), purpose: 'embed', status: 0, message: String(err.message).slice(0, 200) };
      console.warn('[llm] embed 예외', err.message);
      return null;
    }
  }
  return null;
}

/** 멈춘 사건이 열려 있을 때만 부르는 확인 호출(1토큰 임베딩) — 결과는 aiOutage 에 스스로 보고한다. 일일 브레이크와 무관하게 부른다. */
async function probe() {
  if (!isEnabled()) return;
  try {
    const r = await fetch(`${API_BASE}/embeddings`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: EMBED_MODEL, input: 'ping' }),
      signal: AbortSignal.timeout(EMBED_TIMEOUT_MS),
    });
    if (r.ok) await aiOutage.reportOk('openai', aiOutage.OPENAI_FP, 'probe');
    else noteOutage(r.status, await r.text());
  } catch (e) { console.warn('[llm] probe', e.message); }
}

/** 운영 관측 — /api/health 와 admin 에서 읽는다.
 *  ※ 스냅샷이다 — 중첩 객체(by_purpose)까지 복사한다. 얕은 복사로 돌려주면 호출부가 "이전 값" 으로
 *    들고 있던 스냅샷이 원본과 함께 변해서, 전후 비교가 **항상 같다고 나온다** (검증이 눈을 감는다). */
function getStats() {
  const avg = stats.ok > 0 ? Math.round(stats.total_ms / stats.ok) : 0;
  return {
    enabled: isEnabled(),
    ...stats,
    by_purpose: JSON.parse(JSON.stringify(stats.by_purpose)),
    last_error: stats.last_error ? { ...stats.last_error } : null,
    avg_ms: avg,
    fail_rate: stats.calls > 0 ? Number((stats.failed / stats.calls).toFixed(3)) : 0,
  };
}

/** 이 용도가 실제로 쓰는 모델 이름 (env override 반영) — 응답에 모델을 표기하는 호출부용 */
function modelFor(purpose) { return resolve(purpose).model; }

module.exports = { callLLM, callLLMImage, readSseBody, embed, probe, getStats, isEnabled, modelFor, PURPOSES, EMBED_MODEL };
