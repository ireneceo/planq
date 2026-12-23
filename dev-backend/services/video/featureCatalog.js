// 기능 영상 목록 정본 — 도움말 카테고리 slug 하나 = 기능 하나 (docs/DEMO_VIDEO_DESIGN.md §21.1 · §21.8 차단 1).
//   기능마다 2편: explainer(설명 · 가로 중심 60~90초 · 도움말/블로그/기능 페이지) · short(쇼츠 · 세로 20~30초 · SNS).
//   scenes = 그 기능 영상의 대본이 쓸 수 있는 녹화 장면 id(video-engine/capture/catalog.json) — 다른 기능 장면으로 메우지 않게(비차단 2).
//   «시작하기» 는 전체 흐름 장면(시작·대화·업무·프로젝트·청구). 장면이 catalog 에 하나도 없으면 계획 넣기에서 빼고 «장면 없음» 으로 알린다(지금 Q mail — mail-d 미녹화: 활성 메일 계정이 실제 IMAP 접속을 시도해 데모 시드로 못 만든다).
//   shots = 그 기능 화면이 바뀌었는지 보는 도움말 그림 key(services/wikiShots.SHOTS · §22-A). 빈 배열 = 자동으로 안 봄(손 실행만).
//   ※ id 가 아니라 slug — dev·운영 도움말 카테고리 id 가 다르다.
const FEATURES = [
  { key: 'getting-started', ko: 'PlanQ 한눈에 보기', en: 'PlanQ at a glance', scenes: ['start-d', 'talk-d', 'task-d', 'project-d', 'bill-d'], shots: ['dashboard'],
    brief: '고객 대화·업무·문서·청구가 한곳에 모이는 PlanQ 전체 흐름. 고객 대화에서 요청이 업무가 되고, 프로젝트로 모이고, 청구까지 이어진다.' },
  { key: 'qtalk', ko: 'Q talk — 고객 대화가 곧 업무', en: 'Q talk — conversations become work', scenes: ['talk-d', 'talk-m', 'client-d'], shots: ['talk'],
    brief: '고객과 팀이 같은 대화방에서 이야기하고, 대화 속 요청을 AI 가 업무 후보로 찾아 준다. 고객은 링크 하나로 앱 설치 없이 들어온다.' },
  { key: 'qtask', ko: 'Q task — 팀 업무를 한눈에', en: 'Q task — your team’s work at a glance', scenes: ['task-d', 'task-m'], shots: ['tasks'],
    brief: '팀 전체 업무를 담당자·마감·진행률로 보고, 업무를 열어 담당·일정·진행을 확인한다. 휴대폰에서도 내 업무를 본다.' },
  { key: 'qproject', ko: 'Q project — 고객별 작업대', en: 'Q project — a workbench per client', scenes: ['project-d'], shots: ['projects'],
    brief: '프로젝트마다 고객·진행률·기간을 보고, 열면 대화·업무·문서가 한 작업대에 모여 있다.' },
  { key: 'qnote', ko: 'Q note — 회의를 기록하고 요약', en: 'Q note — record and summarize meetings', scenes: ['note-d'], shots: ['notes'],
    brief: '회의를 기록하면 AI 가 요약하고, 회의 중 받은 질문을 따로 표시해 놓친 것이 없게 한다.' },
  { key: 'qdocs', ko: 'Q docs — 문서·계약을 한곳에', en: 'Q docs — documents in one place', scenes: ['docs-d'], shots: ['docs'],
    brief: '견적·계약·회의록 같은 문서를 프로젝트와 함께 만들고 보관한다.' },
  { key: 'qfile', ko: 'Q file — 자료를 프로젝트별로', en: 'Q file — files by project', scenes: ['file-d'], shots: ['files'],
    brief: '시안·가이드 같은 자료가 프로젝트·고객별 폴더로 정리된다.' },
  { key: 'qcalendar', ko: 'Q calendar — 일정과 업무를 함께', en: 'Q calendar — schedule with your work', scenes: ['calendar-d'], shots: ['calendar'],
    brief: '팀 일정과 마감을 달력에서 함께 보고, 일정을 열어 내용을 확인한다.' },
  { key: 'qmail', ko: 'Q mail — 메일도 업무로', en: 'Q mail — email becomes work', scenes: ['mail-d'], shots: [],
    brief: '받은 메일을 PlanQ 안에서 읽고, AI 요약과 업무 추출로 할 일을 바로 만든다.' },
  { key: 'qbill', ko: 'Q bill — 청구와 수금 관리', en: 'Q bill — invoices and payments', scenes: ['bill-d'], shots: ['bills'],
    brief: '이번 달 청구·수금·미수금을 카드로 보고, 월별 매출 흐름을 그래프로 본다.' },
  { key: 'qsale', ko: 'Q sales — 상담부터 고객까지', en: 'Q sales — from consultation to client', scenes: ['sale-d'], shots: ['sale'],
    brief: '상담 기록과 고객을 한곳에서 관리해 상담이 고객과 프로젝트로 이어진다.' },
  { key: 'qinfo', ko: 'Q info — 팀이 아는 것을 한곳에', en: 'Q info — your team’s knowledge base', scenes: ['info-d'], shots: ['info'],
    brief: '팀이 자주 찾는 정보를 정리해 두고 필요할 때 바로 찾는다.' },
  { key: 'attendance', ko: '근태 — 출퇴근과 휴가', en: 'Attendance & leave', scenes: ['attendance-d'], shots: ['attendance'],
    brief: '오늘 누가 출근했는지, 이번 주 근무 기록과 휴가를 한 화면에서 본다.' },
  { key: 'cue', ko: 'Cue — 함께 일하는 AI 팀원', en: 'Cue — your AI teammate', scenes: ['cue-d'], shots: [],
    brief: 'AI 팀원 Cue 가 대화와 업무 맥락을 알고 답하고 정리를 돕는다.' },
  { key: 'insights', ko: 'Insights — 팀의 일을 숫자로', en: 'Insights — your work in numbers', scenes: ['insights-d'], shots: ['stats', 'profit'],
    brief: '업무·프로젝트·매출 흐름을 그래프로 보고 팀의 일을 숫자로 확인한다.' },
  { key: 'settings', ko: '설정·권한 — 팀과 고객을 안전하게', en: 'Settings & permissions', scenes: ['settings-d'], shots: ['members'],
    brief: '멤버를 초대하고 역할과 메뉴 권한을 정해 팀과 고객이 볼 수 있는 범위를 나눈다.' },
];

const VARIANTS = {
  explainer: { suffix_ko: '', suffix_en: '', template: 'calm-lecture', seconds: 75, aspects: ['landscape', 'portrait'],
    brief_ko: '설명 영상(도움말·블로그용, 차분한 강의형). 처음 보는 사람이 이 기능으로 무엇을 할 수 있는지 순서대로 보여 준다.' },
  short: { suffix_ko: ' (쇼츠)', suffix_en: ' (Shorts)', template: 'fast-shorts', seconds: 25, aspects: ['portrait', 'landscape'],
    brief_ko: '쇼츠(SNS용, 빠른 호흡). 첫 2초에 «대상 + 고통» 훅, 이 기능 하나의 핵심 장면만.' },
};
const VARIANT_KEYS = Object.keys(VARIANTS);

const byKey = Object.fromEntries(FEATURES.map((f) => [f.key, f]));
const isFeatureKey = (k) => Object.prototype.hasOwnProperty.call(byKey, k);
const isVariant = (v) => VARIANT_KEYS.includes(v);

/** 계획표에 넣을 요청 한 건(모델 칸) — 대본 울타리용 허용 장면은 claim 때 allowedScenes 로 다시 푼다 */
function projectFields(f, variant) {
  const v = VARIANTS[variant];
  return {
    title: `${f.ko}${v.suffix_ko}`,
    mode: 'instruction',
    brief: `${f.brief}\n\n${v.brief_ko}`,
    target_seconds: v.seconds,
    aspects: v.aspects,
    template: v.template,
    feature_key: f.key,
    variant,
    auto_approve: true,
  };
}

/** 그 기능 영상이 쓸 수 있는 장면 id — null = 전체. catalogIds 에 없는 장면은 뺀다. */
function allowedScenes(featureKey, catalogIds) {
  const f = byKey[featureKey];
  if (!f) return null;
  if (!f.scenes) return null;
  const have = new Set(catalogIds || []);
  return f.scenes.filter((s) => have.has(s));
}

module.exports = { FEATURES, VARIANTS, VARIANT_KEYS, byKey, isFeatureKey, isVariant, projectFields, allowedScenes };
