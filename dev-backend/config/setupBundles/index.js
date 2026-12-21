// 세팅 초안 묶음 데이터 — 2026-12-21 · docs/WORKSPACE_SETUP_MATCHING_DESIGN.md(Fable) · docs/WORKSPACE_SETUP_DRAFT_DESIGN.md §2
//   ★ 계산 없는 데이터만. 읽는 쪽은 services/setupDraft.js 하나. 내용을 고치면 BUNDLE_VERSION 을 올린다
//     (적용 기록에 판 번호가 남는다 · 이미 만든 워크스페이스는 건드리지 않는다).
//   ★ 이름은 만든 행의 글자(워크스페이스 언어 하나로 만든다) — i18n 키가 아니다. 화면 문구는 setup 네임스페이스.
//   ★ 틀·양식은 이름이 아니라 seed_key 로 찾는다(scripts/seed-setup-templates.js).
//   Irene 12-21 결정: ① 깊게 = 혼자 + 업종 5개(agency·design·it·consulting·professional) ② 2~5명은 역할만 ③ 6명+ 재무 좁히기 미리 체크.
const BUNDLE_VERSION = 1;

const SIZES = ['solo', 's2_5', 's6_15', 's16_50', 's51'];
const WORKSTYLES = ['project', 'retainer', 'consult', 'sell', 'field', 'internal'];

// 크기 뼈대 — org: none(조직 안 보임)·roles(역할만)·teams(최상위 단위 = 팀)·depts(부서 → 팀)
//   ★ PlanQ 조직은 «부서 → 팀» 이고 팀은 부서가 있어야 한다(teams.department_id NOT NULL). 그래서 6~15명의
//     «팀(부서 없음)» 은 최상위 단위(departments)를 «○○팀» 이름으로 만든다.
const SKELETON = {
  solo:   { org: 'none',  roleCap: 0, unitCap: 0, leaveKeep: null, attendanceOff: true,  payrollOffer: false, financeNarrow: false, roleCleanup: false, tplCap: 2 },
  s2_5:   { org: 'roles', roleCap: 5, unitCap: 0, leaveKeep: ['annual', 'sick'], attendanceOff: true, payrollOffer: false, financeNarrow: false, roleCleanup: true, tplCap: 3 },
  s6_15:  { org: 'teams', roleCap: 8, unitCap: 5, leaveKeep: ['annual', 'sick', 'family'], attendanceOff: false, payrollOffer: false, financeNarrow: true, roleCleanup: true, tplCap: 3 },
  s16_50: { org: 'depts', roleCap: 8, unitCap: 8, leaveKeep: null, attendanceOff: false, payrollOffer: true, financeNarrow: true, roleCleanup: true, tplCap: 3 },
  s51:    { org: 'depts', roleCap: 8, unitCap: 8, leaveKeep: null, attendanceOff: false, payrollOffer: true, financeNarrow: true, roleCleanup: true, tplCap: 3 },
};
const DOC_CAP = 5;

const LEAD_ROLES = {
  team: { key: 'role.team_lead', ko: '팀장', en: 'Team Lead' },
  dept: { key: 'role.dept_head', ko: '부서장', en: 'Head of Department' },
};

// 부서 블록 — roles 앞 것이 2~5명용(첫 역할만). team = 16명+ 에서 부서 아래 만드는 팀 / 6~15명의 최상위 단위 이름.
const DEPARTMENTS = {
  mgmt:       { ko: '경영지원', en: 'Management Support', team: { ko: '경영지원팀', en: 'Management Support Team' },
    roles: [{ key: 'role.admin_support', ko: '경영지원', en: 'Operations Admin' }, { key: 'role.accountant', ko: '회계 담당', en: 'Accountant' }],
    tasks: ['task.month_end_close', 'task.new_hire', 'task.hiring'], docs: ['doc.employment_ko', 'doc.invoice_ko'] },
  sales:      { ko: '영업', en: 'Sales', team: { ko: '영업팀', en: 'Sales Team' },
    roles: [{ key: 'role.sales', ko: '영업 담당', en: 'Sales Rep' }, { key: 'role.sales_manager', ko: '영업 관리자', en: 'Sales Manager' }],
    tasks: ['task.proposal_prep', 'task.client_onboarding', 'task.quote_to_delivery'], docs: ['doc.quote_ko', 'doc.proposal_ko', 'doc.service_contract_ko', 'doc.nda_ko'] },
  marketing:  { ko: '마케팅', en: 'Marketing', team: { ko: '마케팅팀', en: 'Marketing Team' },
    roles: [{ key: 'role.marketer', ko: '마케터', en: 'Marketer' }, { key: 'role.content', ko: '콘텐츠 담당', en: 'Content Manager' }],
    tasks: ['task.marketing_campaign', 'task.content_series', 'task.monthly_report'], docs: ['doc.proposal_ko', 'doc.monthly_report_ko'] },
  pm:         { ko: '기획', en: 'Planning', team: { ko: '기획팀', en: 'Planning Team' },
    roles: [{ key: 'role.pm', ko: 'PM', en: 'PM' }, { key: 'role.planner', ko: '기획자', en: 'Planner' }],
    tasks: ['task.project_kickoff', 'task.weekly_report', 'task.quarterly_retro'], docs: ['doc.sow_ko', 'doc.meeting_note_ko'] },
  design:     { ko: '디자인', en: 'Design', team: { ko: '디자인팀', en: 'Design Team' },
    roles: [{ key: 'role.designer', ko: '디자이너', en: 'Designer' }, { key: 'role.art_director', ko: '아트 디렉터', en: 'Art Director' }],
    tasks: ['task.brand_design', 'task.detail_page_design'], docs: ['doc.quote_ko', 'doc.sow_ko'] },
  dev:        { ko: '개발', en: 'Development', team: { ko: '개발팀', en: 'Development Team' },
    roles: [{ key: 'role.developer', ko: '개발자', en: 'Developer' }, { key: 'role.tech_lead', ko: '테크 리드', en: 'Tech Lead' }],
    tasks: ['task.react_app', 'task.wordpress_site', 'task.maintenance_request'], docs: ['doc.sow_ko', 'doc.service_contract_ko'] },
  cs:         { ko: '운영', en: 'Operations', team: { ko: '운영팀', en: 'Operations Team' },
    roles: [{ key: 'role.cs', ko: 'CS 담당', en: 'CS Agent' }, { key: 'role.ops_manager', ko: '운영 매니저', en: 'Operations Manager' }],
    tasks: ['task.customer_inquiry'], docs: ['doc.cs_sop_ko'] },
  production: { ko: '생산', en: 'Production', team: { ko: '생산팀', en: 'Production Team' },
    roles: [{ key: 'role.production', ko: '생산 담당', en: 'Production Staff' }, { key: 'role.quality', ko: '품질 담당', en: 'Quality Control' }],
    tasks: ['task.quote_to_delivery'], docs: ['doc.quote_ko'] },
  field:      { ko: '현장', en: 'Field', team: { ko: '현장팀', en: 'Field Team' },
    roles: [{ key: 'role.site_manager', ko: '현장 소장', en: 'Site Manager' }, { key: 'role.field_tech', ko: '시공 담당', en: 'Field Technician' }],
    tasks: ['task.quote_to_delivery'], docs: ['doc.quote_ko'] },
  education:  { ko: '교육', en: 'Education', team: { ko: '교육팀', en: 'Education Team' },
    roles: [{ key: 'role.instructor', ko: '강사', en: 'Instructor' }, { key: 'role.edu_manager', ko: '교육 매니저', en: 'Education Manager' }],
    tasks: [], docs: ['doc.proposal_ko'] },
  practice:   { ko: '실무', en: 'Practice', team: { ko: '실무팀', en: 'Practice Team' },
    roles: [{ key: 'role.associate', ko: '담당자', en: 'Associate' }, { key: 'role.office_assistant', ko: '사무 지원', en: 'Office Assistant' }],
    tasks: ['task.new_engagement'], docs: ['doc.engagement_contract_ko'] },
};
// 화면 칩 순서 — practice 는 전문서비스에서만 보인다
const DEPT_ORDER = ['pm', 'design', 'dev', 'marketing', 'sales', 'cs', 'mgmt', 'production', 'field', 'education', 'practice'];

// 업종 덧씌움 — deep=true 만 틀·양식·페이지 초안까지(Irene ①). 나머지는 미리 체크 부서만.
//   depts: { small: 2~5명 미리 체크, mid: 6~15명, big: 16명+ }
//   rename: 블록 열쇠 → 이 업종 이름(role.* · unit.<dept> 최상위 단위 · team.<dept> 16명+ 팀)
const INDUSTRIES = {
  agency: { deep: true, workstyles: ['project', 'retainer'],
    depts: { small: ['pm', 'marketing', 'design'], mid: ['pm', 'marketing', 'design'], big: ['pm', 'marketing', 'design', 'sales', 'mgmt'] },
    tasks: ['task.marketing_campaign', 'task.monthly_report', 'task.client_onboarding'],
    docs: ['doc.proposal_ko', 'doc.quote_ko', 'doc.service_contract_ko', 'doc.monthly_report_ko'],
    services: [{ ko: '광고 운영', en: 'Ad operations' }, { ko: '콘텐츠 제작', en: 'Content production' }, { ko: '월간 관리', en: 'Monthly management' }] },
  design: { deep: true, workstyles: ['project'],
    depts: { small: ['design', 'pm'], mid: ['design', 'pm'], big: ['design', 'pm', 'sales', 'mgmt'] },
    tasks: ['task.brand_design', 'task.detail_page_design'],
    docs: ['doc.quote_ko', 'doc.service_contract_ko', 'doc.sow_ko'],
    services: [{ ko: '로고·브랜드', en: 'Logo & branding' }, { ko: '패키지', en: 'Packaging' }, { ko: '웹 디자인', en: 'Web design' }] },
  it: { deep: true, workstyles: ['project', 'retainer'],
    depts: { small: ['dev', 'pm', 'design'], mid: ['dev', 'pm', 'design'], big: ['dev', 'pm', 'design', 'sales', 'cs', 'mgmt'] },
    tasks: ['task.react_app', 'task.maintenance_request', 'task.wordpress_site'],
    docs: ['doc.sow_ko', 'doc.service_contract_ko', 'doc.nda_ko', 'doc.quote_ko'],
    services: [{ ko: '웹·앱 개발', en: 'Web & app development' }, { ko: '유지보수', en: 'Maintenance' }, { ko: '기술 자문', en: 'Technical advisory' }] },
  consulting: { deep: true, workstyles: ['project', 'consult'],
    depts: { small: ['pm', 'sales'], mid: ['pm', 'sales'], big: ['pm', 'sales', 'mgmt'] },
    rename: { 'role.pm': { ko: '컨설턴트', en: 'Consultant' }, 'role.planner': { ko: '리서처', en: 'Researcher' },
      'unit.pm': { ko: '컨설팅', en: 'Consulting' }, 'team.pm': { ko: '컨설팅팀', en: 'Consulting Team' } },
    tasks: ['task.project_kickoff', 'task.weekly_report', 'task.proposal_prep'],
    docs: ['doc.proposal_ko', 'doc.service_contract_ko', 'doc.nda_ko', 'doc.meeting_note_ko'],
    services: [{ ko: '진단', en: 'Assessment' }, { ko: '자문', en: 'Advisory' }, { ko: '교육', en: 'Training' }] },
  professional: { deep: true, workstyles: ['retainer', 'consult'], sub: true, noteKey: 'privacy_internal',
    depts: { small: ['practice'], mid: ['practice', 'mgmt'], big: ['practice', 'mgmt', 'sales'] },
    tasks: ['task.new_engagement', 'task.monthly_retainer'],
    docs: ['doc.engagement_contract_ko', 'doc.quote_ko', 'doc.invoice_ko'],
    services: [{ ko: '상담', en: 'Consultation' }, { ko: '정기 관리', en: 'Ongoing service' }, { ko: '건별 업무', en: 'Per-case service' }] },
  // ── 아래 7개는 1단계에서 미리 체크 부서만(틀·양식은 공통 GENERIC) ──
  education: { deep: false, workstyles: ['consult', 'project'], depts: { small: ['education', 'cs'], mid: ['education', 'cs'], big: ['education', 'cs', 'sales', 'mgmt'] } },
  media: { deep: false, workstyles: ['project'], depts: { small: ['design', 'pm'], mid: ['design', 'pm'], big: ['design', 'pm', 'sales', 'mgmt'] } },
  commerce: { deep: false, workstyles: ['sell'], depts: { small: ['cs', 'marketing'], mid: ['cs', 'marketing'], big: ['cs', 'marketing', 'design', 'mgmt'] } },
  manufacturing: { deep: false, workstyles: ['project', 'sell'], depts: { small: ['production', 'sales'], mid: ['production', 'sales'], big: ['production', 'sales', 'mgmt', 'cs'] } },
  construction: { deep: false, workstyles: ['project', 'field'], depts: { small: ['field', 'design', 'sales'], mid: ['field', 'design', 'sales'], big: ['field', 'design', 'sales', 'mgmt'] } },
  health: { deep: false, workstyles: ['consult'], noteKey: 'no_health_records', depts: { small: ['cs', 'education'], mid: ['cs', 'education'], big: ['cs', 'education', 'mgmt', 'marketing'] } },
  other: { deep: false, workstyles: [], depts: { small: [], mid: [], big: [] } },
};
const GENERIC = { tasks: ['task.quote_to_delivery', 'task.client_onboarding'], docs: ['doc.quote_ko', 'doc.service_contract_ko', 'doc.invoice_ko'] };

// 전문서비스 세부 — 틀·페이지 서비스·실무 단위·역할 이름을 바꾼다
const SUB_INDUSTRIES = {
  professional: {
    tax:   { tasks: ['task.tax_monthly', 'task.new_engagement'], unit: { ko: '세무', en: 'Tax' }, team: { ko: '세무팀', en: 'Tax Team' }, role: { ko: '세무 담당', en: 'Tax Accountant' },
      services: [{ ko: '기장 대리', en: 'Bookkeeping' }, { ko: '세무 신고', en: 'Tax filing' }, { ko: '세무 상담', en: 'Tax consultation' }] },
    legal: { tasks: ['task.legal_case', 'task.new_engagement'], unit: { ko: '법무', en: 'Legal' }, team: { ko: '법무팀', en: 'Legal Team' }, role: { ko: '법무 담당', en: 'Legal Associate' },
      services: [{ ko: '법률 상담', en: 'Legal consultation' }, { ko: '소송', en: 'Litigation' }, { ko: '계약 검토', en: 'Contract review' }] },
    labor: { tasks: ['task.labor_advisory', 'task.new_engagement'], unit: { ko: '노무', en: 'Labor' }, team: { ko: '노무팀', en: 'Labor Team' }, role: { ko: '노무 담당', en: 'Labor Consultant' },
      services: [{ ko: '노무 자문', en: 'Labor advisory' }, { ko: '급여 아웃소싱', en: 'Payroll outsourcing' }, { ko: '노무 상담', en: 'Labor consultation' }] },
    other: { tasks: ['task.new_engagement', 'task.monthly_retainer'] },
  },
};

// 일하는 방식 — 월 틀 더하기 · 고객 양식 빼기 · 페이지 초안 빼기
const MONTHLY_TASKS = ['task.monthly_report', 'task.tax_monthly', 'task.labor_advisory', 'task.monthly_retainer'];
const CLIENT_DOC_KEYS = ['doc.quote_ko', 'doc.service_contract_ko', 'doc.proposal_ko', 'doc.nda_ko', 'doc.sow_ko', 'doc.engagement_contract_ko', 'doc.monthly_report_ko'];
const SALES_DOC_KEYS = ['doc.quote_ko', 'doc.service_contract_ko', 'doc.proposal_ko', 'doc.nda_ko', 'doc.sow_ko'];

const DEFAULT_WORK_HOURS = { sun: null, mon: [9, 18], tue: [9, 18], wed: [9, 18], thu: [9, 18], fri: [9, 18], sat: null };

module.exports = {
  BUNDLE_VERSION, SIZES, WORKSTYLES, SKELETON, DOC_CAP, LEAD_ROLES, DEPARTMENTS, DEPT_ORDER,
  INDUSTRIES, GENERIC, SUB_INDUSTRIES, MONTHLY_TASKS, CLIENT_DOC_KEYS, SALES_DOC_KEYS, DEFAULT_WORK_HOURS,
};
