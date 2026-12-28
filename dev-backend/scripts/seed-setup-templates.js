// 세팅 초안용 시스템 틀·양식 — 2026-12-21 · docs/WORKSPACE_SETUP_DRAFT_DESIGN.md §7 (Irene 12-21 «권고대로» 승인한 내용)
//   ① 기존 시스템 틀 9개·양식에 seed_key 를 붙인다(이름으로 찾아 한 번 — 이미 있으면 그대로)
//   ② 새 업무 틀 15개 · 문서 양식 3개를 seed_key 로 멱등 넣는다(있으면 이름·설명·항목을 이 파일 값으로 맞춘다)
//   ③ 추천용 비교 값(embedding)이 빈 시스템 틀을 채운다 — 글이 바뀐 틀은 ②에서 비워 두므로 여기서 다시 계산된다
//   묶음 파일(config/setupBundles)은 이름이 아니라 seed_key 로 찾는다. 매 배포 실행 안전.
//   ★ migrate-setup-draft.js 다음에(seed_key 칸이 있어야 한다). 사용: node scripts/seed-setup-templates.js [--dry]
require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });
const { TaskTemplate, TaskTemplateItem, DocumentTemplate } = require('../models');
const { sequelize } = require('../config/database');
const { buildTemplateText, fillMissingSystemEmbeddings } = require('../services/templateEmbedding');
const DRY = process.argv.includes('--dry');
const TAG = '[seed-setup-templates]';

// ── ① 기존 시스템 행 → seed_key ──
const EXISTING_TASK = {
  'WordPress 블로그 사이트': 'task.wordpress_site',
  'React/Next.js 웹앱': 'task.react_app',
  '마케팅 캠페인 (기획→실행→분석)': 'task.marketing_campaign',
  '콘텐츠 시리즈 (블로그 4편)': 'task.content_series',
  '신규 고객사 온보딩': 'task.client_onboarding',
  '견적·계약·제작·납품': 'task.quote_to_delivery',
  '채용 프로세스': 'task.hiring',
  '분기 회고': 'task.quarterly_retro',
  '쇼핑몰 구축': 'task.shop_build',
};
const EXISTING_DOC = {
  '표준 견적서 (KO)': 'doc.quote_ko',
  '표준 청구서 (KO)': 'doc.invoice_ko',
  '용역 계약서 (Service Agreement)': 'doc.service_contract_ko',
  '비밀유지계약서 (NDA)': 'doc.nda_ko',
  '제안서 (B2B 표준)': 'doc.proposal_ko',
  '작업 명세서 (Statement of Work)': 'doc.sow_ko',
  '회의록 (Q note 자동 변환)': 'doc.meeting_note_ko',
  '표준 근로계약서 (정규직)': 'doc.employment_ko',
  'Freelance Service Agreement': 'doc.freelance_en',
};

// ── ② 새 업무 틀 15개 ── off = 며칠째 시작(0부터), dur = 기간(일), ms = 마일스톤
const NEW_TASK = [
  { key: 'task.brand_design', name: '브랜드 디자인', category: 'design', description: '브리프부터 브랜드 가이드·원본 납품까지 — 약 4주.', items: [
    { t: '브리프 받기·레퍼런스 정리', role: '디자이너', off: 0, dur: 2 },
    { t: '무드보드·방향 3안 작성', role: '디자이너', off: 2, dur: 3 },
    { t: '고객 방향 확인', role: 'PM', off: 5, dur: 2, ms: true },
    { t: '로고 시안 2~3안 작성', role: '디자이너', off: 7, dur: 5 },
    { t: '고객 시안 확인·수정 1차', role: 'PM', off: 12, dur: 3, ms: true },
    { t: '최종 로고·컬러·서체 확정', role: '디자이너', off: 15, dur: 3 },
    { t: '브랜드 가이드 문서 작성', role: '디자이너', off: 18, dur: 4 },
    { t: '원본 파일 납품·청구', role: 'PM', off: 22, dur: 2, ms: true },
  ] },
  { key: 'task.detail_page_design', name: '상세페이지·홍보물 제작', category: 'design', description: '원고·사진을 받아 시안·최종 파일 납품까지 — 약 2주.', items: [
    { t: '원고·사진 자료 받기', role: 'PM', off: 0, dur: 2 },
    { t: '구성안(와이어) 작성', role: '디자이너', off: 2, dur: 2 },
    { t: '구성안 확인', role: 'PM', off: 4, dur: 1, ms: true },
    { t: '디자인 시안 작성', role: '디자이너', off: 5, dur: 4 },
    { t: '시안 확인·수정', role: 'PM', off: 9, dur: 2, ms: true },
    { t: '최종 파일·사이즈별 출력', role: '디자이너', off: 11, dur: 2 },
    { t: '납품·청구', role: 'PM', off: 13, dur: 1, ms: true },
  ] },
  { key: 'task.maintenance_request', name: '유지보수 요청 처리', category: 'web_dev', description: '고객 수정 요청 한 건 — 범위 확인부터 반영·기록까지.', items: [
    { t: '요청 내용·화면 확인', role: 'PM', off: 0, dur: 1 },
    { t: '원인 파악·작업 범위·예상 시간 안내', role: '개발자', off: 0, dur: 1 },
    { t: '고객 범위 확인', role: 'PM', off: 1, dur: 1, ms: true },
    { t: '수정 작업', role: '개발자', off: 1, dur: 2 },
    { t: '테스트 서버 확인', role: '개발자', off: 3, dur: 1 },
    { t: '고객 확인 후 반영', role: 'PM', off: 4, dur: 1, ms: true },
    { t: '작업 내역 기록', role: '개발자', off: 4, dur: 1 },
  ] },
  { key: 'task.monthly_report', name: '월간 성과 보고', category: 'marketing', description: '매달 초 지난달 성과를 정리해 고객에게 보고 — 매달 적용.', items: [
    { t: '지난달 수치 모으기(광고·채널)', role: '마케터', off: 0, dur: 2 },
    { t: '성과 분석 — 잘된 것·아쉬운 것', role: '마케터', off: 2, dur: 1 },
    { t: '다음 달 계획 작성', role: '마케터', off: 3, dur: 1 },
    { t: '월간 성과 보고서 작성', role: '마케터', off: 3, dur: 1 },
    { t: '고객 보고·미팅', role: 'PM', off: 4, dur: 1, ms: true },
  ] },
  { key: 'task.project_kickoff', name: '프로젝트 착수', category: 'consulting', description: '계약 뒤 첫 주 — 착수 미팅·자료 받기·상세 일정 확정.', items: [
    { t: '계약 범위·일정 정리', role: 'PM', off: 0, dur: 1 },
    { t: '착수 미팅 준비(안건·자료 요청 목록)', role: 'PM', off: 1, dur: 1 },
    { t: '착수 미팅·회의록', role: 'PM', off: 2, dur: 1, ms: true },
    { t: '고객 자료 받기', role: 'PM', off: 2, dur: 3 },
    { t: '상세 일정·담당자 확정', role: 'PM', off: 4, dur: 1 },
    { t: '고객 대화방에 일정 공유', role: 'PM', off: 5, dur: 1 },
  ] },
  { key: 'task.weekly_report', name: '주간 진행 보고', category: 'consulting', description: '매주 금요일 고객에게 진행 상황 보고 — 매주 적용.', items: [
    { t: '이번 주 한 일·다음 주 할 일 정리', role: 'PM', off: 0, dur: 1 },
    { t: '막힌 것·고객 확인 필요 정리', role: 'PM', off: 0, dur: 1 },
    { t: '고객에게 보고', role: 'PM', off: 0, dur: 1, ms: true },
  ] },
  { key: 'task.proposal_prep', name: '제안 준비', category: 'sales', description: '문의부터 제안 발표·후속 연락까지 — 약 1주.', items: [
    { t: '문의 내용·요구 정리', role: '영업 담당', off: 0, dur: 1 },
    { t: '사전 미팅', role: '영업 담당', off: 1, dur: 1 },
    { t: '제안 범위·일정·금액 산정', role: '영업 담당', off: 2, dur: 2 },
    { t: '제안서 작성', role: '영업 담당', off: 3, dur: 2 },
    { t: '견적서 작성', role: '영업 담당', off: 4, dur: 1 },
    { t: '제안 발표·발송', role: '영업 담당', off: 5, dur: 1, ms: true },
    { t: '후속 연락', role: '영업 담당', off: 9, dur: 1 },
  ] },
  { key: 'task.monthly_retainer', name: '월 정기 관리', category: 'ops', description: '월 계약 고객 한 달 — 요청 받기·정기 작업·월 보고·청구. 매달 적용.', items: [
    { t: '이번 달 할 일 확인·고객 요청 받기', role: '담당자', off: 0, dur: 2 },
    { t: '정기 작업', role: '담당자', off: 2, dur: 20 },
    { t: '결과 정리', role: '담당자', off: 22, dur: 2 },
    { t: '월 보고', role: '담당자', off: 24, dur: 1, ms: true },
    { t: '정기 청구', role: '대표', off: 24, dur: 1, ms: true },
  ] },
  { key: 'task.tax_monthly', name: '월 기장·신고 일정', category: 'professional', description: '세무 — 증빙 받기·기장·원천세 신고(매달 10일 · 반기 납부 승인 사업장은 1·7월 10일)·결과 안내. 매달 적용. 분기·연 신고는 일정 반복으로 따로.', items: [
    { t: '고객 증빙 자료 요청', role: '담당자', off: 0, dur: 1 },
    { t: '자료 받기·누락 확인', role: '담당자', off: 1, dur: 5 },
    { t: '기장', role: '담당자', off: 6, dur: 2 },
    // 마감 = 시작일 + off + dur — 1일에 시작하면 정확히 10일(법정 기한)
    { t: '원천세 신고·납부', role: '담당자', off: 9, dur: 0, ms: true, priority: 'high' },
    { t: '고객에게 결과 안내', role: '담당자', off: 10, dur: 1 },
  ] },
  { key: 'task.new_engagement', name: '신규 수임', category: 'professional', description: '상담부터 수임 계약·착수금·자료 검토까지 — 약 1주.', items: [
    { t: '상담·업무 내용 정리', role: '담당자', off: 0, dur: 1 },
    { t: '수임 범위·보수 안내', role: '담당자', off: 1, dur: 1 },
    { t: '수임 계약', role: '대표', off: 2, dur: 1, ms: true },
    { t: '착수금 청구', role: '대표', off: 2, dur: 1 },
    { t: '필요 자료 요청', role: '담당자', off: 3, dur: 1 },
    { t: '자료 받기·검토', role: '담당자', off: 4, dur: 3 },
  ] },
  { key: 'task.legal_case', name: '사건 한 건', category: 'professional', description: '법무 — 쟁점 정리부터 서면 제출·결과 안내까지.', items: [
    { t: '사건 내용·쟁점 정리', role: '담당자', off: 0, dur: 3 },
    { t: '자료·증거 정리', role: '담당자', off: 2, dur: 5 },
    { t: '서면 작성', role: '담당자', off: 7, dur: 5 },
    { t: '고객 서면 확인', role: '담당자', off: 12, dur: 2, ms: true },
    { t: '제출·기일', role: '담당자', off: 14, dur: 1, ms: true, priority: 'high' },
    { t: '결과 안내·다음 일정', role: '담당자', off: 15, dur: 1 },
  ] },
  { key: 'task.labor_advisory', name: '자문 계약 월 관리', category: 'professional', description: '노무 — 한 달 자문 요청·변동 확인·월 청구. 매달 적용.', items: [
    { t: '이번 달 자문 요청 정리', role: '담당자', off: 0, dur: 25 },
    { t: '급여·4대보험 변동 확인', role: '담당자', off: 4, dur: 3 },
    { t: '규정·서식 검토 요청 처리', role: '담당자', off: 7, dur: 15 },
    { t: '월 자문 내역 정리·청구', role: '대표', off: 24, dur: 1, ms: true },
  ] },
  { key: 'task.month_end_close', name: '월 마감·정산', category: 'ops', description: '경영지원 — 청구·입금·증빙·지출 정리 후 대표 보고. 매달 적용.', items: [
    { t: '이번 달 청구서 발행 확인', role: '경영지원', off: 0, dur: 2 },
    { t: '입금 확인·미수 정리', role: '경영지원', off: 2, dur: 2 },
    { t: '세금계산서·증빙 정리', role: '경영지원', off: 4, dur: 2 },
    { t: '지출·카드 내역 정리', role: '경영지원', off: 4, dur: 2 },
    { t: '대표 보고', role: '경영지원', off: 6, dur: 1, ms: true },
  ] },
  { key: 'task.new_hire', name: '신규 입사자 맞이', category: 'ops', description: '근로계약부터 첫 주 면담까지 — 약 1주.', items: [
    { t: '근로계약서 작성', role: '경영지원', off: 0, dur: 1 },
    { t: 'PlanQ 초대·역할·팀 지정', role: '경영지원', off: 0, dur: 1 },
    { t: '장비·계정 준비', role: '경영지원', off: 0, dur: 2 },
    { t: '첫날 안내', role: '팀장', off: 2, dur: 1, ms: true },
    { t: '업무 인수', role: '팀장', off: 2, dur: 3 },
    { t: '첫 주 면담', role: '대표', off: 6, dur: 1, ms: true },
  ] },
  { key: 'task.customer_inquiry', name: '고객 문의 처리', category: 'ops', description: '운영·CS — 문의 한 건을 분류·전달·답변·종료하고 자주 묻는 것은 정리.', items: [
    { t: '문의 확인·분류', role: 'CS 담당', off: 0, dur: 1 },
    { t: '담당 부서 전달', role: 'CS 담당', off: 0, dur: 1 },
    { t: '답변·조치', role: 'CS 담당', off: 0, dur: 2 },
    { t: '고객 확인·종료', role: 'CS 담당', off: 2, dur: 1, ms: true },
    { t: '자주 묻는 질문이면 Q info 에 정리', role: 'CS 담당', off: 2, dur: 1 },
  ] },
];

// ── ② 새 문서 양식 3개 ── 변수 치환은 화면 renderTemplateClient (seed-document-templates.js 머리 주석과 같은 변수)
const NEW_DOC = [
  { key: 'doc.monthly_report_ko', kind: 'custom', name: '월간 성과 보고서', locale: 'ko', mode: 'editor', visibility: 'client_shareable',
    description: '기간 · 요약 · 채널별 수치 · 잘된 것/아쉬운 것 · 다음 달 계획 · 요청 사항',
    body_template: `<h1>월간 성과 보고서</h1>
<table><tbody>
<tr><th>고객사</th><td>{{client.name}}</td><th>보고 기간</th><td>{{title}}</td></tr>
<tr><th>작성</th><td>{{business.name}}</td><th>작성일</th><td>{{issued_at}}</td></tr>
</tbody></table>
<h2>1. 이번 달 요약</h2>
<ul><li>—</li><li>—</li><li>—</li></ul>
<h2>2. 채널별 수치</h2>
<table><tbody>
<tr><th>채널</th><th>노출</th><th>클릭</th><th>전환</th><th>비용</th><th>지난달 대비</th></tr>
<tr><td>—</td><td></td><td></td><td></td><td></td><td></td></tr>
<tr><td>—</td><td></td><td></td><td></td><td></td><td></td></tr>
</tbody></table>
<h2>3. 잘된 것</h2><p>—</p>
<h2>4. 아쉬운 것과 원인</h2><p>—</p>
<h2>5. 다음 달 계획</h2>
<table><tbody><tr><th>할 일</th><th>목표</th><th>일정</th></tr><tr><td>—</td><td></td><td></td></tr></tbody></table>
<h2>6. 고객께 요청드릴 것</h2><p>—</p>` },
  { key: 'doc.engagement_contract_ko', kind: 'contract', name: '수임 계약서 (일반 양식)', locale: 'ko', mode: 'editor', visibility: 'client_shareable',
    description: '세무·법무·노무 일반 양식 — 위임 업무 · 보수 · 비용 · 비밀 유지 · 기간·해지 · 서명. 각 협회 표준 서식과 다를 수 있습니다.',
    body_template: `<h1>수 임 계 약 서</h1>
<p>위임인 <strong>{{client.name}}</strong>(이하 "위임인")과 수임인 <strong>{{business.name}}</strong>(이하 "수임인")은 다음과 같이 계약한다.</p>
<h2>제1조 (위임 업무)</h2>
<p>위임인은 수임인에게 아래 업무를 위임하고 수임인은 이를 수임한다.</p>
<ul><li>업무 내용: {{title}}</li><li>업무 범위: —</li><li>제외 업무: —</li></ul>
<h2>제2조 (보수)</h2>
<table><tbody>
<tr><th>착수금</th><td>— 원 (계약 시 지급)</td></tr>
<tr><th>월 보수</th><td>— 원 (매월 —일 지급) / 해당 없음</td></tr>
<tr><th>성공 보수</th><td>— / 해당 없음 (형사사건은 성공보수 약정을 두지 않음)</td></tr>
<tr><th>입금 계좌</th><td>{{business.bank_account}}</td></tr>
</tbody></table>
<p>부가가치세는 별도로 한다.</p>
<h2>제3조 (비용 부담)</h2>
<p>인지대·송달료·공과금·출장비 등 업무 수행에 드는 실비는 위임인이 부담하며, 수임인은 사용 내역을 알린다.</p>
<h2>제4조 (자료 제공과 협조)</h2>
<p>위임인은 업무에 필요한 자료를 정확하고 늦지 않게 제공하며, 자료가 사실과 달라 생긴 결과에 대하여 수임인은 책임지지 않는다.</p>
<h2>제5조 (비밀 유지)</h2>
<p>수임인은 업무상 알게 된 위임인의 정보를 법령에 따른 경우를 제외하고 제3자에게 알리지 않는다. 이 의무는 계약이 끝난 뒤에도 유지된다.</p>
<h2>제6조 (계약 기간과 해지)</h2>
<p>계약 기간은 {{effective_date}}부터 —까지로 한다. 각 당사자는 상대방에게 —일 전에 서면으로 알리고 계약을 해지할 수 있으며, 해지 전까지 수행한 업무의 보수는 정산한다.</p>
<h2>제7조 (기타)</h2>
<p>이 계약에 정하지 않은 사항은 관계 법령과 일반 관례에 따른다.</p>
<table><tbody>
<tr><th>위임인</th><td>{{client.name}} &nbsp; (서명)</td></tr>
<tr><th>수임인</th><td>{{business.name}} 대표 {{business.ceo}} &nbsp; (서명)</td></tr>
<tr><th>계약일</th><td>{{issued_at}}</td></tr>
</tbody></table>` },
  { key: 'doc.cs_sop_ko', kind: 'sop', name: '고객 응대 지침서', locale: 'ko', mode: 'editor', visibility: 'workspace_only',
    description: '응대 시간 · 첫 답 기준 · 문의 종류별 담당 · 자주 묻는 질문 · 넘기는 기준 · 말투 · 환불·교환 기준',
    body_template: `<h1>고객 응대 지침서</h1>
<h2>1. 응대 시간</h2><p>평일 — ~ — (점심 — ~ —) · 주말·공휴일 —</p>
<h2>2. 첫 답 기준</h2><p>문의를 받으면 — 시간 안에 첫 답을 드린다. 바로 답할 수 없으면 «확인 중» 과 답드릴 시각을 먼저 알린다.</p>
<h2>3. 문의 종류별 담당</h2>
<table><tbody><tr><th>문의 종류</th><th>담당</th><th>넘기는 곳</th></tr><tr><td>—</td><td></td><td></td></tr><tr><td>—</td><td></td><td></td></tr></tbody></table>
<h2>4. 자주 묻는 질문</h2>
<table><tbody><tr><th>질문</th><th>답</th></tr><tr><td>—</td><td></td></tr></tbody></table>
<h2>5. 담당자에게 넘기는 기준</h2><ul><li>금액·환불이 걸린 문의</li><li>불만이 두 번째로 온 문의</li><li>—</li></ul>
<h2>6. 말투 원칙</h2><ul><li>고객 이름을 부르고, 먼저 사과할 일이면 먼저 사과한다</li><li>안 되는 것은 이유와 대신 할 수 있는 것을 함께 말한다</li></ul>
<h2>7. 환불·교환 기준</h2><p>—</p>` },
];

async function main() {
  let n = { keyed: 0, created: 0, updated: 0 };
  // ①
  for (const [name, key] of Object.entries(EXISTING_TASK)) {
    const row = await TaskTemplate.findOne({ where: { is_system: true, business_id: null, name } });
    if (!row) { console.log(`${TAG} (없음) 업무 틀 «${name}» — 건너뜀`); continue; }
    if (row.seed_key === key) continue;
    if (!DRY) await row.update({ seed_key: key });
    n.keyed++;
  }
  for (const [name, key] of Object.entries(EXISTING_DOC)) {
    const row = await DocumentTemplate.findOne({ where: { is_system: true, business_id: null, name } });
    if (!row) { console.log(`${TAG} (없음) 문서 양식 «${name}» — 건너뜀`); continue; }
    if (row.seed_key === key) continue;
    if (!DRY) await row.update({ seed_key: key });
    n.keyed++;
  }
  // ② 업무 틀
  for (const p of NEW_TASK) {
    const total = Math.max(...p.items.map((i) => i.off + i.dur));
    const fields = { business_id: null, name: p.name, description: p.description, category: p.category, is_system: true,
      is_default: false, total_duration_days: total, task_count: p.items.length, seed_key: p.key };
    if (DRY) { console.log(`${TAG} (dry) ${p.key} ${p.items.length}개`); continue; }
    await sequelize.transaction(async (transaction) => {
      let tpl = await TaskTemplate.findOne({ where: { seed_key: p.key }, transaction });
      if (tpl) {
        // 이름·설명·항목 글이 바뀌었으면 옛 비교 값을 비운다(③ 이 다시 채운다). 그대로면 두어 매 배포 비용 0.
        const old = await TaskTemplateItem.findAll({ where: { template_id: tpl.id }, order: [['order_index', 'ASC']], transaction });
        const same = buildTemplateText(tpl, old) === buildTemplateText(fields, p.items.map((i) => ({ title: i.t })));
        await tpl.update(same ? fields : { ...fields, embedding: null }, { transaction });
        n.updated++; await TaskTemplateItem.destroy({ where: { template_id: tpl.id }, transaction });
      } else { tpl = await TaskTemplate.create({ ...fields, usage_count: 0 }, { transaction }); n.created++; }
      for (let i = 0; i < p.items.length; i++) {
        const it = p.items[i];
        await TaskTemplateItem.create({ template_id: tpl.id, order_index: i, title: it.t, start_offset_days: it.off,
          duration_days: it.dur, priority: it.priority || 'normal', role_hint: it.role, is_milestone: !!it.ms }, { transaction });
      }
    });
  }
  // ② 문서 양식
  for (const d of NEW_DOC) {
    const { key, ...rest } = d;
    if (DRY) { console.log(`${TAG} (dry) ${key}`); continue; }
    const row = await DocumentTemplate.findOne({ where: { seed_key: key } });
    if (row) { await row.update({ ...rest, is_system: true, business_id: null }); n.updated++; }
    else { await DocumentTemplate.create({ ...rest, seed_key: key, is_system: true, business_id: null }); n.created++; }
  }
  // ③ 비교 값 — 못 채워도 배포는 계속(그 틀은 추천에만 안 나온다). 배포 기록에 이름이 남는다.
  if (!DRY) {
    const e = await fillMissingSystemEmbeddings();
    console.log(`${TAG} 추천 비교 값 채움 ${e.filled}${e.failed.length ? ` · ⚠ 못 채움 ${e.failed.length}: ${e.failed.join(', ')}` : ''}`);
  }
  console.log(`${TAG} OK — 열쇠 붙임 ${n.keyed} · 새로 ${n.created} · 맞춤 ${n.updated} (틀 ${NEW_TASK.length} · 양식 ${NEW_DOC.length})`);
}

module.exports = { NEW_TASK, NEW_DOC, EXISTING_TASK, EXISTING_DOC };
if (require.main === module) {
  main().then(() => sequelize.close()).catch(async (e) => { console.error(TAG, '실패:', e.message); await sequelize.close().catch(() => {}); process.exit(1); });
}
