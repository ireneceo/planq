// PlanQ 구독 플랜 정의 — 단일 원천 (Single Source of Truth)
// 이 파일이 모든 플랜 관련 로직의 기준. 가격·쿼터 변경 시 이 파일만 수정.

const MB = 1024 * 1024;
const GB = 1024 * MB;

const PLANS = {
  // 무료 플랜 — 2026-05-05 폐지 → 2026-11-25 다시 엶 (Irene «권고대로» · Fable 권고 docs/FREE_PLAN_PROPOSAL_2026-11-25.md).
  //   «혼자 + 작은 규모(고객 3·프로젝트 2)» 까지 무료. 체험이 끝나거나 유료 미결제면 잠그지 않고 여기로 내려온다.
  //   ★ 1곳당 월 외부 원가 상한 약 600원(Q Note 60분 ≈ 460원 + Cue 20회 ≈ 50원 + 저장·메일). 한도는 올리기는 쉽고 내리기는 어렵다.
  //   ★ «평생 무료» 를 약속하지 않는다 — 요금표에 «무료 한도는 조정될 수 있음».
  free: {
    code: 'free',
    name: 'Free',
    name_ko: '무료',
    price_monthly: { KRW: 0, USD: 0 },
    price_yearly:  { KRW: 0, USD: 0 },
    target: 'Solo · freelancers and invited clients',
    target_ko: '혼자 시작 · 1인 사업자·초대받은 고객',
    limits: {
      members_max: 1,
      clients_max: 3,
      // Q sale 문의 고객(prospect) 별도 상한 — 정식 고객 한도의 3배. 계산식이 아니라 값으로 둔다(한 곳만 고치게)
      prospects_max: 9,
      projects_max: 2,            // 진행 중(active·paused)만 센다 — 끝난 프로젝트는 안 셈
      conversations_max: 5,       // 고객 3 + 여유 2
      storage_bytes: 500 * MB,
      file_size_max_bytes: 25 * MB,
      cue_actions_monthly: 30,      // 2026-12-06 20→30 (Cue 횟수 무게 도입 · docs/AI_COST_AUDIT_2026-12-05.md §10)
      qnote_minutes_monthly: 60,  // 회의 한 번을 끝까지 담는 최소(클로바 300분은 따라가지 않는다)
      // 설문 발송 월 한도(받는 사람 1명 = 1건) — Fable «설문 월 3개» × 고객 3명 ≈ 10건
      survey_sends_monthly: 10,
      client_notice_monthly: 0,   // 고객 안내 메일(받는 사람 1명 = 1통) — 체험 중은 services/clientNoticeQuota 가 30 으로 낮춘다
      trash_retention_days: 30,   // 0-D: 휴지통 하한 30일(services/retentionPolicy TRASH_MIN_DAYS 래칫과 두 겹)
      audit_log_retention_days: 30,
    },
    features: {
      external_cloud: true,
      data_export: true,          // «들어오기 쉽고 나가기 쉽다» — 무료도 내 기록은 내려받는다
      api_access: false,
      sso: false,
      priority_support: false,
    },
    support: 'community',
    sla: null,
  },

  starter: {
    code: 'starter',
    name: 'Starter',
    name_ko: '스타터',
    price_monthly: { KRW: 9_900,  USD: 9 },
    price_yearly:  { KRW: 99_000, USD: 90 },  // 2달 무료
    target: 'Solo professionals and small teams (1–3 people)',
    target_ko: '1인 사업자·작은 팀 (1~3명)',
    // 2026-11-25 무료 재도입과 함께 가격 그대로 한도만 올림(고객 5→10 · 프로젝트 5→10 · Q Note 60→180분 · PlanQ 표시 없음).
    //   올리지 않으면 무료와의 차이가 고객 2명뿐이라 살 이유가 사라진다.
    // 2026-12-28 1~3명이 답답하지 않게(D115 · Fable 설계 판정 docs/STARTER_TEAM_DESIGN.md): 프로젝트·대화방 무제한 · Cue 150→300.
    //   끝까지 쓴 원가 = 순수입의 월 60→68% · 연 72→82%(2027-02-13 Deepgram 할인 끝 뒤). 멤버 추가는 ADDONS.member.plan_terms.starter.
    limits: {
      members_max: 1,
      clients_max: 10,
      prospects_max: 30,
      projects_max: Infinity,
      conversations_max: Infinity,
      storage_bytes: 2 * GB,
      file_size_max_bytes: 100 * MB,
      cue_actions_monthly: 300,     // 2026-12-28 150→300 (D115) · 2026-12-06 50→150 (무게 도입)
      qnote_minutes_monthly: 180,
      // 설문 발송 월 한도(받는 사람 1명 = 1건, 수동·자동 공통 — 2026-10-12 Irene «권고대로», docs/SURVEY_V2_DESIGN.md §7.4)
      survey_sends_monthly: 20,
      client_notice_monthly: 100,   // 고객 안내 메일(받는 사람 1명 = 1통) — 체험 중은 services/clientNoticeQuota 가 30 으로 낮춘다
      trash_retention_days: 30,   // 0-D: 하한 30일
      audit_log_retention_days: 90,
    },
    features: {
      external_cloud: true,
      data_export: true,
      api_access: false,
      sso: false,
      priority_support: false,
    },
    support: 'email_48h',
    sla: null,
  },

  basic: {
    code: 'basic',
    name: 'Basic',
    name_ko: '베이직',
    // 2026-07-11 인상 (29,000 → 39,000). 근거: 한도를 다 쓰는 베이직 고객의 외부 원가(Q Note STT
    //   스테레오 2배 과금 15h + Cue 1,500 액션)가 29,000원의 절반에 육박 → 원가율 50%. 39,000원이면 40% 아래.
    //   인당으로는 5명 기준 7,800원 (잔디·Slack·Notion 대비 여전히 저렴, AI 포함).
    //   프로(79,000)와 정확히 2배 간격 → 업그레이드 설득선 정리.
    price_monthly: { KRW: 39_000,  USD: 39 },
    price_yearly:  { KRW: 390_000, USD: 390 },  // 2달 무료
    target: 'Small teams (1–5 people)',
    target_ko: '소상공인·팀 (1~5명)',
    limits: {
      members_max: 5,
      clients_max: 20,
      prospects_max: 60,
      projects_max: Infinity,
      conversations_max: Infinity,
      storage_bytes: 5 * GB,
      file_size_max_bytes: 250 * MB,
      cue_actions_monthly: 1_500,
      qnote_minutes_monthly: 15 * 60,
      // 설문 발송 월 한도(받는 사람 1명 = 1건, 수동·자동 공통 — 2026-10-12 Irene «권고대로», docs/SURVEY_V2_DESIGN.md §7.4)
      survey_sends_monthly: 100,
      client_notice_monthly: 300,   // 고객 안내 메일(받는 사람 1명 = 1통) — 체험 중은 services/clientNoticeQuota 가 30 으로 낮춘다
      trash_retention_days: 30,
      audit_log_retention_days: 365,
    },
    features: {
      external_cloud: true,
      data_export: true,
      api_access: false,
      sso: false,
      priority_support: false,
    },
    support: 'email_24h',
    sla: '99.0',
  },

  pro: {
    code: 'pro',
    name: 'Pro',
    name_ko: '프로',
    price_monthly: { KRW: 79_000,  USD: 79 },
    price_yearly:  { KRW: 790_000, USD: 790 },
    target: 'Agencies and studios (5–10 people)',
    target_ko: '에이전시·스튜디오 (5~10명)',
    limits: {
      members_max: 10,
      clients_max: 100,
      prospects_max: 300,
      projects_max: Infinity,
      conversations_max: Infinity,
      storage_bytes: 20 * GB,
      file_size_max_bytes: 500 * MB,
      cue_actions_monthly: 3_000,   // 2026-12-06 7,500→3,000 (무게 도입 · 최악 원가 213%→37% · Irene «권고대로»)
      qnote_minutes_monthly: 30 * 60,     // 2026-12-24 60→30시간 (끝까지 쓰면 원가가 순수입의 110% → 76% · Irene «다 바꿔. 권고대로» · D90)
      // 설문 발송 월 한도(받는 사람 1명 = 1건, 수동·자동 공통 — 2026-10-12 Irene «권고대로», docs/SURVEY_V2_DESIGN.md §7.4)
      survey_sends_monthly: 500,
      client_notice_monthly: 1000,   // 고객 안내 메일(받는 사람 1명 = 1통) — 체험 중은 services/clientNoticeQuota 가 30 으로 낮춘다
      trash_retention_days: 90,
      audit_log_retention_days: 3 * 365,
    },
    features: {
      external_cloud: true,
      data_export: true,
      api_access: true,
      sso: false,
      priority_support: true,
    },
    support: 'chat_4h',
    sla: '99.5',
  },

  enterprise: {
    code: 'enterprise',
    name: 'Enterprise',
    name_ko: '엔터프라이즈',
    price_monthly: { KRW: null, USD: null },  // 문의
    price_yearly:  { KRW: null, USD: null },
    target: 'Large organizations (50+ people)',
    target_ko: '대규모 조직 (50명+)',
    limits: {
      members_max: Infinity,
      clients_max: Infinity,
      prospects_max: Infinity,
      projects_max: Infinity,
      conversations_max: Infinity,
      storage_bytes: Infinity,           // 맞춤 (기본 100GB)
      file_size_max_bytes: 1 * GB,
      cue_actions_monthly: Infinity,     // 맞춤
      qnote_minutes_monthly: Infinity,
      // 설문 발송 월 한도(받는 사람 1명 = 1건, 수동·자동 공통 — 2026-10-12 Irene «권고대로», docs/SURVEY_V2_DESIGN.md §7.4)
      survey_sends_monthly: Infinity,
      client_notice_monthly: 3000,   // 고객 안내 메일(받는 사람 1명 = 1통) — 체험 중은 services/clientNoticeQuota 가 30 으로 낮춘다
      trash_retention_days: 365,
      audit_log_retention_days: 7 * 365,
    },
    features: {
      external_cloud: true,
      data_export: true,
      api_access: true,
      sso: false,
      priority_support: true,
    },
    support: 'dedicated_manager',
    sla: '99.9',
  },
};

// ─── Cue 횟수 무게 — 단일 원천 (2026-12-06, Irene «권고대로» · Fable 계산 docs/AI_COST_AUDIT_2026-12-05.md §10) ───
// 기능마다 원가가 달라 «1번 = 1회» 로 세면 비싼 기능만 쓰는 곳이 요금보다 원가가 컸다(Pro 최악 213%).
// 무게 = 올림(그 기능 1번 최대 원가 ÷ $0.007). 표에 없는 기능 = 1.
//   ★ 기록(cue_orchestrator.recordUsage 의 기본 count)과 사전 검사(plan.can('use_cue', { actionType }))가 이 함수 하나를 읽는다.
//   ★ 지난 기록은 다시 세지 않는다 — action_count 에 이미 적힌 값 그대로.
//   사용법 안내(Q helper)·손님 안내는 원래 기록 자체를 안 한다(무료 — routes/cue.js).
const CUE_ACTION_WEIGHTS = {
  help: 3,          // Cue 에게 묻기(내 데이터·작업) — 도구 왕복 포함 최대 약 $0.016
  docs_edit: 2,     // 문서 AI 고치기 — 최대 약 $0.010
  project_plan: 8,  // 프로젝트 전체 일정 만들기(gpt-5.1 · 다시 부르기 포함) — 최대 약 $0.056 (2026-12-24 · D90). 부를지 판정은 aiTaskPlanner.usesProjectPlan 하나
  kb_embed: 0,      // 지식 문서 넣기(임베딩) — 원가 ≈ 0
  task_estimate: 0, // 업무 예측 시간 — 기록도 count 0(실비만). 화면이 «Cue 횟수 안 씀» 으로 읽는다
  cue_learn: 0,     // 고객 답장 방식 배우기(주 1회 제안) — 기록도 count 0
  agent_tool: 0,    // 외부 AI 앱(ChatGPT·Claude 연결) 도구 호출 — LLM 원가는 그 앱 쪽
};
function cueWeight(actionType) {
  const w = CUE_ACTION_WEIGHTS[actionType];
  return Number.isInteger(w) && w >= 0 ? w : 1;
}

// 2026-11-25 free 다시 카탈로그에 — 무료가 맨 앞(planAtLeast 순서의 바닥).
const PLAN_ORDER = ['free', 'starter', 'basic', 'pro', 'enterprise'];

// ─── Add-on 카탈로그 ───
// 워크스페이스가 plan.limits 위에 추가 슬롯·시간을 구매하는 단위. quota 검사 시 plan.limits + addon 합산.
// 가격은 월 단위 (1개월분). 자동 갱신/차감은 별도 cron (현재는 수동 적용 + 추후 자동화).
//
// 단가 책정 원칙:
//   - 멤버 1인 추가: Basic ₩4,900/월 · Pro ₩3,900/월(2026-12-28 D116) · Starter ₩6,900/월(AI 몫 포함, 최대 2명)
//   - 고객 슬롯 10명: ₩2,900/월 (인당 ₩290)
//   - Q Note 10시간·Cue 200회: 2026-12-24 부터 매달 갱신형으로 팔지 않는다(sellable:false) → 아래 TOPUPS 한 번 충전. 이미 가진 곳은 해지할 때까지 그대로 청구·적용
//   - Cue 액션 1,000회: ₩25,000/월 (최악 원가 약 ₩9,800 — 2026-12-06 ₩4,900 에서 올림, §10)
//   - 스토리지 5GB: ₩4,900/월
const ADDONS = {
  member: {
    code: 'member',
    name_ko: '멤버 추가 (1명)',
    name_en: 'Extra member (1 seat)',
    price_monthly: { KRW: 4_900, USD: 5 },
    unit: 1,                          // 1 회 구매 = 1명 추가
    field: 'addon_members',           // Business 컬럼명
    available_in: ['starter', 'basic', 'pro'],
    // 요금제마다 다른 조건 — ★ 상품·칸을 새로 만들지 않는다(칸 하나에 파는 것 하나 — 둘이면 갱신 때 두 번 청구된다).
    //   단가는 price_monthly 를 직접 읽지 말고 **addonUnitPrice(addon, 플랜, 통화)** 로 읽는다(가드 guard-plan-copy «단가 직접 읽기»).
    //   Starter: 2026-12-28 Irene «1~3명» 결정(D115) — 2026-11-29 «Starter 는 혼자» 를 바꿨다. 최대 2명이라 11-29 에 막으려던
    //     «Starter + 4명(29,500) < Basic 5명(39,000)» 은 생기지 않는다(4명째는 Basic). AI 몫은 칸에 쓰지 않고 plan.getEffectiveLimits 가 계산한다.
    plan_terms: {
      starter: {
        price_monthly: { KRW: 6_900, USD: 7 },
        max_units: 2,
        ai_per_unit: { cue_actions_monthly: 150, qnote_minutes_monthly: 60 },
        cancel_needs_free_seat: true,   // 쓰는 중인 자리는 해지하지 못한다 — 며칠치만 내고 초대한 뒤 해지해 9,900원으로 3명이 쓰는 길
        paid_only: true,                // 체험 Starter 는 혼자
      },
      // 11명째부터 — 2026-12-28 Irene «프로는 3900원» · Fable «그대로 진행»(D116). 자리는 AI·녹음·저장 한도를 늘리지 않아 한도 기준 원가 0
      pro: { price_monthly: { KRW: 3_900, USD: 4 } },
    },
  },
  clients_10: {
    code: 'clients_10',
    name_ko: '고객 슬롯 추가 (10명)',
    name_en: 'Extra client slots (10)',
    price_monthly: { KRW: 2_900, USD: 3 },
    unit: 10,
    field: 'addon_clients',
    available_in: ['starter', 'basic', 'pro'],
  },
  qnote_10h: {
    code: 'qnote_10h',
    sellable: false,   // 2026-12-24 한 번 충전(TOPUPS)으로 바뀜 — 가진 곳은 해지 전까지 그대로
    name_ko: 'Q Note 시간 추가 (10시간)',
    name_en: 'Extra Q Note hours (10h)',
    price_monthly: { KRW: 9_900, USD: 10 },
    unit: 10 * 60,                    // 분 단위 — 600분
    field: 'addon_qnote_minutes',
    available_in: ['starter', 'basic', 'pro'],
  },
  cue_200: {
    code: 'cue_200',
    sellable: false,   // 2026-12-24 한 번 충전(TOPUPS)으로 바뀜 — 가진 곳은 해지 전까지 그대로
    name_ko: 'Cue AI 액션 추가 (200회)',
    name_en: 'Extra Cue actions (200)',
    // 2026-12-15 Irene «권고대로» · Fable 설계 DESIGN-READY(옵션 B) — 한도에 걸린 분이 «최소한만» 결제할 수 있게 200회 단위로 판다.
    //   200회 최악 원가 $1.40 → ₩5,000 의 39.2%·$5 의 28%(40% 규칙 통과). ₩4,900 은 40.0% 여유 0 + 5묶음이 ₩24,500 으로 옛 ₩25,000 보다 싸져 기각.
    //   옛 1,000회 묶음 = 이 묶음 5개(₩25,000 그대로). 옛 코드 cue_1000 은 LEGACY_ADDONS(아래) — 팔지 않고 옛 결제·환불만 읽는다.
    price_monthly: { KRW: 5_000, USD: 5 },
    unit: 200,
    field: 'addon_cue_actions',
    available_in: ['starter', 'basic', 'pro'],
  },
  storage_5gb: {
    code: 'storage_5gb',
    name_ko: '스토리지 추가 (5GB)',
    name_en: 'Extra storage (5GB)',
    price_monthly: { KRW: 4_900, USD: 5 },
    unit: 5 * GB,
    field: 'addon_storage_bytes',
    available_in: ['starter', 'basic', 'pro'],
  },
};

// 필요한 만큼 한 번 충전 — 녹음 시간·Cue 횟수 (2026-12-24 · D90 · docs/AI_USAGE_CONTROL_DESIGN.md A · 계산·신청은 services/usageTopup 한 곳)
//   일회성 · 정가 전액 · 자동 갱신 없음 · 산 달의 다음 달 말일까지. Business 칸이 아니라 usage_topups 장부에 쌓인다.
//   녹음 5시간 최악 원가 ₩4,116 = 순수입의 91%(지금) · Deepgram 할인이 끝나는 2027-02-13 부터 ₩5,334 = 117%.
//   ★ 2027-01-31 까지 더 싼 받아쓰기(Soniox) 시험이 통과하지 못하면 02-13 부터 5시간 ₩6,500 으로 올린다(D90 ⑦).
const TOPUPS = {
  qnote_5h: {
    code: 'qnote_5h', kind: 'qnote',
    name_ko: 'Q Note 녹음 5시간 충전', name_en: 'Q Note recording top-up (5 hours)',
    price: { KRW: 5_000, USD: 5 }, units: 5 * 60,   // 분
    available_in: ['starter', 'basic', 'pro'],
  },
  cue_200_once: {
    code: 'cue_200_once', kind: 'cue',
    name_ko: 'Cue 200회 충전', name_en: 'Cue top-up (200 actions)',
    price: { KRW: 5_000, USD: 5 }, units: 200,
    available_in: ['starter', 'basic', 'pro'],
  },
};
// Cue 에이전트(서버 실행) — 원 단위 회사 사용량 (docs/cue-agent/STAGE6_DESIGN.md §4 · 기본량은 6-5 실측 뒤 확정 = 잠정)
//   PLANS.limits 에 넣지 않는다 — 기능이 꺼진 워크스페이스의 응답·한도표가 한 글자도 바뀌지 않아야 한다(켜진 곳만 plan.getEffectiveLimits 가 더한다).
TOPUPS.agent_10k = {
  code: 'agent_10k', kind: 'agent',
  name_ko: 'Cue 에이전트 사용량 10,000원 충전', name_en: 'Cue agent usage top-up ($10)',
  price: { KRW: 10_000, USD: 10 }, units: 10_000,   // 원(장부는 언제나 원)
  available_in: ['starter', 'basic', 'pro'],
};
const AGENT_WON_MONTHLY = { free: 0, starter: 500, basic: 2_000, pro: 4_000, enterprise: 4_000 };
const AGENT_WON_TRIAL = 500;
const TOPUP_MAX_PER_MONTH = 4;   // 종류마다 스스로 살 수 있는 묶음 — 더 필요하면 문의(입금 전에 한도가 열리므로)
function getTopup(code) { return Object.prototype.hasOwnProperty.call(TOPUPS, code) ? TOPUPS[code] : null; }

// 팔지 않는 옛 추가 구매 — 옛 결제(payments.addon_code)·환불·해지·입금 확인·영수증 이름만 읽는다(getAddon 이 둘 다 찾는다).
//   ★ ADDONS 를 도는 곳(갱신 청구·살 수 없는 칸·카탈로그·프롬프트)은 «칸 하나에 추가 구매 하나» 여야 한다 — 같은 칸이 둘이면 갱신 때 두 번 청구된다.
//     그래서 옛 정의를 ADDONS 에 두지 않는다(검사 scripts/health-money.js «칸 하나에 하나»).
const LEGACY_ADDONS = {
  cue_1000: {
    code: 'cue_1000',
    name_ko: 'Cue AI 액션 추가 (1,000회)',
    name_en: 'Extra Cue actions (1,000)',
    price_monthly: { KRW: 25_000, USD: 25 },
    unit: 1000,
    field: 'addon_cue_actions',
    available_in: ['starter', 'basic', 'pro'],
    legacy: true,
  },
};

// 그 플랜에서 살 수 없는 추가 구매를 가지고 있나 — 플랜을 내릴 때(체험 플랜 바꾸기·내리기 예약) 본다.
//   예: Basic 에서 산 멤버 추가를 들고 Starter(혼자)로 내려가면 «살 수 없는 좌석» 이 한도·갱신 청구에 남는다(2026-11-29).
//   trial — 그 플랜으로 «체험» 할 때(체험 Starter 는 혼자라 멤버 추가가 없다)
function unavailableAddonFields(biz, planCode, { trial = false } = {}) {
  if (!biz) return [];
  return Object.values(ADDONS)
    .filter((a) => Number(biz[a.field] || 0) > 0 && (!a.available_in.includes(planCode) || (trial && !!addonTerms(a, planCode).paid_only)))
    .map((a) => a.field);
}

// ─── 추가 구매 조건 읽기 — 단가·상한·AI 몫은 요금제마다 다를 수 있다. 읽는 곳은 전부 이 셋을 쓴다 (2026-12-28 D115) ───
function addonTerms(addon, planCode) {
  const t = addon && addon.plan_terms;
  return (t && Object.prototype.hasOwnProperty.call(t, planCode) && t[planCode]) || {};
}
/** 월 단가 — 없으면 0 */
function addonUnitPrice(addon, planCode, currency = 'KRW') {
  const p = addonTerms(addon, planCode).price_monthly || (addon && addon.price_monthly);
  return (p && p[currency]) ?? 0;
}
/** 살 수 있는 총 수(이미 산 것 포함) — null = 상한 없음 */
function addonMaxUnits(addon, planCode) {
  const m = addonTerms(addon, planCode).max_units;
  return Number.isInteger(m) ? m : null;
}
/** 추가 인원에 딸린 AI 몫 — 몫이 없는 요금제(Basic·Pro)는 0 */
function memberSeatAi(planCode, units) {
  const t = addonTerms(ADDONS.member, planCode);
  const n = Math.max(0, Math.min(Number(units) || 0, t.max_units ?? Infinity));
  const ai = t.ai_per_unit || {};
  return { cue: n * (ai.cue_actions_monthly || 0), qnote: n * (ai.qnote_minutes_monthly || 0) };
}

function getAddon(code) {
  return ADDONS[code] || LEGACY_ADDONS[code] || null;
}
// 지금 파는 추가 구매만 — 신청·미리보기는 이것으로 고른다(옛 묶음 신청은 invalid_addon_code)
function getSellableAddon(code) {
  const a = ADDONS[code];
  return a && a.sellable !== false ? a : null;
}
function listAddonsForPlan(planCode) {
  return Object.values(ADDONS).filter((a) => a.sellable !== false && a.available_in.includes(planCode));
}

/**
 * 플랜 코드 → 플랜 객체
 */
function getPlan(code) {
  return PLANS[code] || PLANS.starter;
}

/**
 * 플랜 간 비교 (min 충족 여부)
 */
function planAtLeast(code, minCode) {
  return PLAN_ORDER.indexOf(code) >= PLAN_ORDER.indexOf(minCode);
}

/**
 * 사용자 노출용 안전 객체 (Infinity → null 변환, 민감 X)
 */
// ─────────────────────────────────────────────────────────────
// LLM 프롬프트에 싣는 플랜 요약 — **손으로 적지 않는다**
// ─────────────────────────────────────────────────────────────
//   2026-09-03 Fable 이 잡았다: services/cuePrompts.js 의 SYSTEM_PROMPT_GUEST 가
//   플랜 표를 손으로 적어 두고 낡아 있었다. 가입 전 방문자에게 **틀린 가격표를**
//   또박또박 읽어 주고 있었다 —
//     Basic  프롬프트 "고객 30 · 50GB · Cue 300회"  ↔ 실제 고객 20 · 5GB · Cue 1,500회
//     Pro    프롬프트 "멤버 15 · 500GB · Cue 1,000회" ↔ 실제 멤버 10 · 20GB · Cue 7,500회
//   cueMenus 와 같은 병(같은 값을 두 벌 손으로 적음)이라 같은 처방을 쓴다: 여기서 생성한다.
//   ★ 한도 없음은 이 저장소에서 null 과 Infinity 두 가지로 표현된다(projects_max 는 Infinity).
//     Infinity.toLocaleString('ko-KR') 은 '∞' 라 그대로 두면 프롬프트에 수학 기호가 실린다.
function isUnlimited(n) { return n === null || n === undefined || !Number.isFinite(n); }
function fmtLimit(n, unit = '') {
  if (isUnlimited(n)) return '무제한';
  return `${n.toLocaleString('ko-KR')}${unit}`;
}
function fmtBytes(n) {
  if (isUnlimited(n)) return '무제한';
  const gb = n / (1024 ** 3);
  return `${gb % 1 === 0 ? gb : gb.toFixed(1)}GB`;
}
/** "• Starter — 월 9,900원 · 멤버 1 · 고객 5 · …" 형태의 여러 줄 */
function planSummaryForPrompt() {
  return PLAN_ORDER.map((code) => {
    const p = PLANS[code];
    const L = p.limits;
    const krw = p.price_monthly?.KRW;
    const price = krw == null ? '맞춤 견적' : (krw === 0 ? '무료' : `월 ${krw.toLocaleString('ko-KR')}원`);
    if (krw == null) return `• ${p.name} — ${price}`;
    return `• ${p.name} — ${price} · 멤버 ${fmtLimit(L.members_max)} · 고객 ${fmtLimit(L.clients_max)}`
      + ` · 프로젝트 ${fmtLimit(L.projects_max)} · Cue ${fmtLimit(L.cue_actions_monthly)}회/월`
      + ` · 저장공간 ${fmtBytes(L.storage_bytes)}`;
  }).join('\n')
    // 세는 법도 같은 표에서 만든다(손으로 적지 않는다 — 위 2026-09-03 교훈)
    + `\n• Cue 횟수 세는 법 — Cue 에게 내 일·데이터 묻기 1번 = ${cueWeight('help')}회 · 문서 AI 고치기 1번 = ${cueWeight('docs_edit')}회 · 프로젝트 전체 일정 만들기 1번 = ${cueWeight('project_plan')}회 · 업무 뽑기·번역·요약·메일 답 초안 같은 다른 AI 기능 1번 = 1회 · 사용법 안내(Q helper) 질문·지식 문서 넣기·외부 AI 앱 연결 = 0회(세지 않음)`;
}

// ─── 가입 체험 선택지 (2026-09-23, Irene 지시) ─────────────────────────────
// 「무료 14일」 과 「지금 결제하면 1개월 추가」 중 고른다.
//
// ★ 보너스 개월 수는 **여기 하나**가 정본이다. 프론트가 보낸 숫자를 그대로 쓰면
//   요청 본문에 12 를 적어 1년을 공짜로 가져갈 수 있다 — 라우트는 «어느 선택지냐»(문자열)
//   만 받고 개월 수는 서버가 이 표에서 읽는다.
// ★ 선불 상품이라 결제 수단과 무관하다(카드·계좌이체 동일). 자동청구는 이 안에 없다 —
//   2개월 뒤 기존 갱신 흐름(ensureRenewalPayment)이 그대로 청구를 만든다.
const TRIAL_OPTIONS = {
  // 현행 — 결제 없이 14일. 결제가 없으므로 보너스도 없다.
  trial_14d: { code: 'trial_14d', trial_days: 14, bonus_months: 0, requires_payment: false },
  // 지금 1개월치를 결제하고 1개월을 더 받는다 → 첫 기간 2개월, 다음 결제는 2개월 후.
  prepay_1m_bonus: { code: 'prepay_1m_bonus', trial_days: 0, bonus_months: 1, requires_payment: true },
};
const DEFAULT_TRIAL_OPTION = 'trial_14d';

function getTrialOption(code) {
  return TRIAL_OPTIONS[code] || TRIAL_OPTIONS[DEFAULT_TRIAL_OPTION];
}

/** 선택지 코드 → 보너스 개월. 모르는 코드는 0(보너스 없음)으로 떨어진다 — fail-closed. */
function bonusMonthsForTrialOption(code) {
  const o = TRIAL_OPTIONS[code];
  return o ? o.bonus_months : 0;
}

// ─── 체험 플랜 고르기 (2026-10-09, Irene: "처음에 혼자 쓸지 말지 선택 가능한거 아니야? 플랜마다 다른 거잖아") ──
// 가입 때 혼자(Starter)·팀(Basic)·큰 팀(Pro) 중 고른 플랜으로 14일 체험한다. 체험 중에는 결제 없이 바꿀 수 있다.
// ★ 새 워크스페이스의 체험 필드는 **newTrialBusinessFields 하나**가 만든다 — 생성 지점(가입·구글/애플·
//   두 번째 워크스페이스·옛 free 이관)이 'starter'·14 를 따로 적으면 한쪽만 고쳐진다(가드 trialplan).
// ★ 모르는 값은 starter(가장 좁은 쪽)로 떨어진다 — fail-closed. enterprise·free 는 체험 대상이 아니다.
// ★ 체험 중 외부 비용이 드는 한도(Cue·Q note 녹음)는 고른 플랜과 무관하게 아래 캡을 쓴다.
//   멤버·고객·프로젝트·저장소는 고른 플랜 그대로 — 체험의 목적이 «팀으로 써 보기» 다. 결제가 확정되면(active) 풀린다.
const TRIAL_PLAN_CODES = ['starter', 'basic', 'pro'];
// 체험 기간 — 혼자(Starter) 14일 · 팀(Basic·Pro) 30일 (2026-11-25 «30일 팀 체험», Fable: 협업 도구는 혼자서 14일 만에 평가할 수 없다).
const TRIAL_DAYS_BY_PLAN = { starter: 14, basic: 30, pro: 30 };
const TRIAL_DAYS = TRIAL_DAYS_BY_PLAN.starter;   // 옛 이름 — «가장 짧은 체험» 으로 남긴다
// 화면(TrialPlanPicker DEFAULT_TRIAL_PLAN)의 처음 선택과 맞추는 표시용 값 — 서버는 읽지 않는다.
//   plan_code 가 없는 요청(옛 화면·API)은 basic 이 아니라 starter(가장 좁은 쪽)로 떨어진다.
const DEFAULT_SIGNUP_PLAN = 'basic';
// 체험 중 외부 비용 캡 — 혼자 체험은 종전 그대로, 팀 체험은 Q Note 5시간·Cue 300회(다 써도 1회 약 3,000원).
//   상한 없이 Basic 을 그대로 풀면 원가가 최대 요금의 절반 가까이 든다.
const TRIAL_COST_CAPS_BY_PLAN = {
  starter: { cue_actions_monthly: 150, qnote_minutes_monthly: 60 },   // 2026-12-06 50→150. 2026-12-28 정가가 300 이 됐지만 체험은 150 그대로(결제하면 300 — 결제할 이유 · 최악 $1.64/14일 · D115)
  basic:   { cue_actions_monthly: 300, qnote_minutes_monthly: 300 },
  pro:     { cue_actions_monthly: 300, qnote_minutes_monthly: 300 },
};
const TRIAL_COST_CAPS = TRIAL_COST_CAPS_BY_PLAN.starter;   // 옛 이름(가장 좁은 캡) — 새 코드는 trialCostCaps(plan)
function trialCostCaps(planCode) {
  return TRIAL_COST_CAPS_BY_PLAN[planCode] || TRIAL_COST_CAPS_BY_PLAN.starter;
}
// 팀 체험 = Basic·Pro 로 하는 체험. 무료로 내려온 워크스페이스가 한 번 더 받을 수 있는 것은 이것뿐이다(planEngine.teamTrialAvailability).
const TEAM_TRIAL_PLAN_CODES = ['basic', 'pro'];

function resolveTrialPlan(code) {
  return TRIAL_PLAN_CODES.includes(code) ? code : 'starter';
}

function trialDaysFor(planCode) {
  return TRIAL_DAYS_BY_PLAN[resolveTrialPlan(planCode)];
}

function newTrialBusinessFields(code, now = new Date()) {
  const plan = resolveTrialPlan(code);
  return {
    plan,
    subscription_status: 'trialing',
    trial_ends_at: new Date(now.getTime() + TRIAL_DAYS_BY_PLAN[plan] * 24 * 60 * 60 * 1000),
  };
}

// 추가 구매 한 줄 — 같은 단가인 요금제끼리 묶고, 상한·AI 몫이 있으면 적는다(표에서 생성)
function addonLineForPrompt(a) {
  const groups = new Map();
  for (const c of a.available_in) {
    const t = addonTerms(a, c); const ai = t.ai_per_unit;
    const extra = [t.max_units ? `최대 ${t.max_units}개` : '', ai ? `1개마다 Cue ${ai.cue_actions_monthly}회·녹음 ${ai.qnote_minutes_monthly}분 포함` : ''].filter(Boolean).join(', ');
    const k = `${addonUnitPrice(a, c, 'KRW').toLocaleString('ko-KR')}원|${extra}`;
    groups.set(k, [...(groups.get(k) || []), PLANS[c].name]);
  }
  return `${a.name_ko} ` + [...groups].map(([k, names]) => { const [won, extra] = k.split('|'); return `월 ${won}(${names.join('·')}${extra ? ` — ${extra}` : ''})`; }).join(', ');
}

// LLM 프롬프트용 체험·무료 안내 — 손으로 적지 않는다(planSummaryForPrompt 와 같은 이유: 2026-11-29 «Starter 14일 자동 적용» 이 낡아 있었다).
function trialSummaryForPrompt() {
  const solo = TRIAL_COST_CAPS_BY_PLAN.starter;
  const team = TRIAL_COST_CAPS_BY_PLAN.basic;
  return `• 체험 — 워크스페이스를 만들 때 고른 플랜으로: 혼자(Starter) ${TRIAL_DAYS_BY_PLAN.starter}일 · 팀(Basic·Pro) ${TRIAL_DAYS_BY_PLAN.basic}일. 신용카드 필요 없음.`
    + `\n• 체험 중 한도 — 혼자 Cue ${solo.cue_actions_monthly}회·녹음 ${solo.qnote_minutes_monthly}분 / 팀 Cue ${team.cue_actions_monthly}회·녹음 ${team.qnote_minutes_monthly}분 (결제하면 그 플랜 한도)`
    + '\n• 체험이 끝나고 결제하지 않으면 잠기지 않고 무료 플랜으로 바뀜. 체험 중에 결제했다면 체험이 끝나기 전 해지하면 전액 환불.'
    + '\n• 추가 구매(매달) — ' + Object.values(ADDONS).filter((a) => a.sellable !== false).map(addonLineForPrompt).join(' · ')
    + '\n• 한 번 충전(자동 갱신 없음) — ' + ['qnote_5h', 'cue_200_once'].map((c) => `${TOPUPS[c].name_ko} ${TOPUPS[c].price.KRW.toLocaleString('ko-KR')}원`).join(' · ');
}

function toPublicJson(code) {
  const p = getPlan(code);
  const convert = v => v === Infinity ? null : v;
  return {
    code: p.code,
    name: p.name,
    name_ko: p.name_ko,
    price_monthly: p.price_monthly,
    price_yearly: p.price_yearly,
    target: p.target,
    target_ko: p.target_ko,
    limits: Object.fromEntries(Object.entries(p.limits).map(([k, v]) => [k, convert(v)])),
    features: p.features,
    support: p.support,
    sla: p.sla,
    // 기본 인원을 넘는 1명당 월 요금 — 요금제 비교표가 읽는다(D116). 팔지 않는 요금제는 null
    extra_member: ADDONS.member.available_in.includes(p.code) ? {
      price_monthly: { KRW: addonUnitPrice(ADDONS.member, p.code, 'KRW'), USD: addonUnitPrice(ADDONS.member, p.code, 'USD') },
      max_units: addonMaxUnits(ADDONS.member, p.code),
    } : null,
  };
}

// ─── 리퍼럴(추천) 정책 — 단일 원천 (2026-12-08 Irene «앞으로 1년 20% 하고, 신규 가입자 한달 무료» ·
//     제안서 docs/REFERRAL_PROPOSAL_2026-12-08.md §6) ───
//   ★ 숫자는 여기 한 곳. services/referral.js · billing.buildRenewalLines · /status 가 이 표를 읽는다.
//   ★ 신규 «한 달 무료» 는 **첫 결제 때** 붙는 보너스 개월이다(0원 시작 아님 — 체험+무료달을 안 내고 쓰고 떠나는 구멍).
//     기존 «지금 결제하면 1개월 더»(prepay_1m_bonus)와 **더하지 않는다** — 둘 다 해당해도 최대 invitee_bonus_months.
//   ★ 추천한 쪽 20% 는 추천받은 곳이 월 결제 qualify_monthly_payments 번(연간은 1번) + qualify_hold_days 일 뒤 시작.
//     여러 건이면 % 를 더하지 않고 1건당 referrer_discount_months 개월씩 늘린다(지금부터 최대 referrer_max_months_ahead).
// 관리자 할인 상한 — 정기 청구서의 90% 까지(0원 청구는 결제 면제로 · 계산 services/adminDiscount · D122)
const ADMIN_DISCOUNT_POLICY = { max_pct: 90 };
const REFERRAL_POLICY = {
  referrer_discount_pct: 20,
  referrer_discount_months: 12,
  referrer_max_months_ahead: 36,
  invitee_bonus_months: 1,
  invitee_offer_months: 12,        // 귀속 뒤 이 안에 첫 결제해야 신규 혜택 · 지나면 추천 무효
  qualify_monthly_payments: 2,
  qualify_hold_days: 14,
};

// ─── 가입 설문 혜택 — 단일 원천 (2026-12-15 Irene «답하면 첫달 20% 할인» → «권고대로» ·
//     설계 docs/marketing/SIGNUP_SURVEY_OFFER_DESIGN.md §9 · Fable 설계 검토) ───
//   ★ 첫 플랜 결제의 «1개월 정가» × pct (연간이어도 1개월치) — 판정·금액은 services/signupSurvey.js 한 곳.
//   ★ 보너스 달(선결제·추천 중 하나, 최대 1개월)과는 겹친다 · % 할인끼리(추천한 곳 20%)는 겹치지 않는다.
//   ★ 기한은 «청구서를 만든 시각» 기준 — 만든 뒤 입금이 늦어도 그 청구의 할인은 유지.
const SIGNUP_SURVEY_POLICY = {
  offer_pct: 20,
  offer_valid_days: 90,
  remind_days_before: 7,
};

// ─── 원가 경보 — 결제 고객 한 곳의 이번 달 원가가 순수입의 60%·100% 를 넘으면 플랫폼 관리자에게 (2026-12-24 · D90 · services/marginAlert) ───
//   단가는 docs/AI_COST_AUDIT_2026-12-05.md §14 와 같은 값. Deepgram 할인이 끝나는 날(2027-02-13)부터 비싼 단가로 센다.
//   recording_usd_per_min = 받아쓰기 + 그 뒤 AI 다듬기. Q note 의 AI 비용은 장부에 고객별로 안 갈려 녹음 분에 얹는다.
const MARGIN_POLICY = {
  stages: [60, 100],
  krw_per_usd: 1400,
  krw_vat_divisor: 1.1,
  recording_usd_per_min: [
    { from: '2000-01-01', usd: 0.0098 },
    { from: '2027-02-13', usd: 0.0127 },
  ],
};

module.exports = {
  PLANS,
  TOPUPS,
  TOPUP_MAX_PER_MONTH,
  AGENT_WON_MONTHLY,
  AGENT_WON_TRIAL,
  getTopup,
  MARGIN_POLICY,
  REFERRAL_POLICY,
  ADMIN_DISCOUNT_POLICY,
  SIGNUP_SURVEY_POLICY,
  CUE_ACTION_WEIGHTS,
  cueWeight,
  unavailableAddonFields,
  addonTerms,
  addonUnitPrice,
  addonMaxUnits,
  memberSeatAi,
  trialSummaryForPrompt,
  PLAN_ORDER,
  ADDONS,
  LEGACY_ADDONS,
  getSellableAddon,
  TRIAL_OPTIONS,
  DEFAULT_TRIAL_OPTION,
  getTrialOption,
  bonusMonthsForTrialOption,
  TRIAL_PLAN_CODES,
  TEAM_TRIAL_PLAN_CODES,
  TRIAL_DAYS,
  TRIAL_DAYS_BY_PLAN,
  trialDaysFor,
  TRIAL_COST_CAPS_BY_PLAN,
  trialCostCaps,
  DEFAULT_SIGNUP_PLAN,
  TRIAL_COST_CAPS,
  resolveTrialPlan,
  newTrialBusinessFields,
  getPlan,
  getAddon,
  listAddonsForPlan,
  planAtLeast,
  toPublicJson,
  planSummaryForPrompt,
};
