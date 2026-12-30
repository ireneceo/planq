const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');
const { sealedSetter } = require('../services/credentialFields');

class Business extends Model {}

Business.init({
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true
  },
  // Legacy 호환 (brand_name 로 이전 중, 아직 일부 코드가 name 사용)
  name: {
    type: DataTypes.STRING(200),
    allowNull: true
  },
  // 사이클 N+61 — column-level unique 제거. indexes 배열 명시 (sync 중복 누적 차단)
  slug: {
    type: DataTypes.STRING(200),
    allowNull: false,
  },
  logo_url: {
    type: DataTypes.STRING(500),
    allowNull: true
  },
  owner_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: { model: 'users', key: 'id' }
  },
  // ─── 기본 언어 (가입 시 선택: ko/en) ───
  default_language: {
    type: DataTypes.STRING(2),
    allowNull: false,
    defaultValue: 'ko'
  },
  // ─── 브랜드 (사용자 표기 BI — 일상 UI·마케팅·대화 헤더) ───
  brand_name: {
    type: DataTypes.STRING(200),
    allowNull: true
  },
  brand_name_en: {
    type: DataTypes.STRING(200),
    allowNull: true
  },
  brand_tagline: {
    type: DataTypes.STRING(500),
    allowNull: true
  },
  brand_tagline_en: {
    type: DataTypes.STRING(500),
    allowNull: true
  },
  brand_logo_url: {
    type: DataTypes.STRING(500),
    allowNull: true
  },
  brand_color: {
    type: DataTypes.STRING(20),
    allowNull: true
  },
  // ─── 법인 정보 (공식 문서·청구서·계약서용) ───
  legal_name: {
    type: DataTypes.STRING(200),
    allowNull: true
  },
  legal_name_en: {
    type: DataTypes.STRING(200),
    allowNull: true
  },
  legal_entity_type: {
    type: DataTypes.ENUM('corporation', 'individual', 'llc', 'other'),
    allowNull: true
  },
  tax_id: {
    type: DataTypes.STRING(50),
    allowNull: true
  },
  representative: {
    type: DataTypes.STRING(100),
    allowNull: true
  },
  representative_en: {
    type: DataTypes.STRING(100),
    allowNull: true
  },
  address: {
    type: DataTypes.STRING(500),
    allowNull: true
  },
  address_en: {
    type: DataTypes.STRING(500),
    allowNull: true
  },
  // 한국 세금계산서 공급자 필수 항목 (운영 #32)
  biz_type: { type: DataTypes.STRING(100), allowNull: true, comment: '업태' },
  biz_item: { type: DataTypes.STRING(100), allowNull: true, comment: '종목' },
  // 업종 코드(config/industries.js) — 새 워크스페이스는 필수(사업자 전용 판매 · App Store 3.1.1, 2026-11-16). 옛 워크스페이스는 NULL
  industry: { type: DataTypes.STRING(30), allowNull: true, comment: '업종 코드' },
  phone: {
    type: DataTypes.STRING(50),
    allowNull: true
  },
  email: {
    type: DataTypes.STRING(200),
    allowNull: true
  },
  website: {
    type: DataTypes.STRING(500),
    allowNull: true
  },
  // ─── 타임존·근무시간 ───
  timezone: {
    type: DataTypes.STRING(50),
    allowNull: true,
    defaultValue: 'Asia/Seoul'
  },
  // 청구 국가(2글자) — KR 이면 원화(계좌이체·카드), 그 밖은 달러(카드). 화면 언어가 아니다.
  //   2026-12-08 docs/OVERSEAS_USD_BILLING_DESIGN.md · 판정은 services/billingCurrency.resolveBilling 한 곳.
  billing_country: {
    type: DataTypes.CHAR(2),
    allowNull: true,
  },
  // 사업자등록(세무 등록)을 한 나라(2글자) — 한국 증빙(세금계산서·현금영수증) 대상인지 가른다. NULL = 모름 = 한국 기준.
  //   설립한 나라도, 구독료 결제 나라(billing_country)도 아니다. 판정 services/receiptCountry · 2026-12-30 docs/TAX_COUNTRY_DESIGN.md
  tax_country: {
    type: DataTypes.CHAR(2),
    allowNull: true,
  },
  // 워크스페이스 참조 타임존 배열 (문자열 배열 JSON)
  reference_timezones: {
    type: DataTypes.JSON,
    allowNull: true
  },
  work_hours: {
    type: DataTypes.JSON,
    allowNull: true
  },
  // #424 — 국가 공휴일 데이터셋 키(ISO-2). NULL = 자동 공휴일 안 씀(기본).
  //   timezone 으로 추측하지 않는다 — 켜지 않은 워크스페이스의 가용시간이 조용히 바뀌면 안 된다.
  holiday_country: {
    type: DataTypes.STRING(2),
    allowNull: true
  },
  // ─── 구독 ───
  plan: {
    type: DataTypes.ENUM('free', 'starter', 'basic', 'pro', 'enterprise'),
    defaultValue: 'free'
  },
  plan_expires_at: {
    type: DataTypes.DATE,
    allowNull: true
  },
  // 체험 14일 종료 시각 (Starter 이상 체험 적용)
  trial_ends_at: {
    type: DataTypes.DATE,
    allowNull: true
  },
  // 결제 실패 grace period (7일) 또는 다운그레이드 grace (30일 read-only) 종료 시각
  grace_ends_at: {
    type: DataTypes.DATE,
    allowNull: true
  },
  // 다음 결제주기 말 적용 예정 다운그레이드 플랜
  scheduled_plan: {
    type: DataTypes.ENUM('free', 'starter', 'basic', 'pro', 'enterprise'),
    allowNull: true
  },
  subscription_status: {
    type: DataTypes.ENUM('active', 'past_due', 'canceled', 'trialing'),
    defaultValue: 'active'
  },
  // ─── 결제 면제 (운영 #275) ───
  // 내부 워크스페이스·테스터 고객은 구독료를 청구하지 않는다. 판정 단일 착지점은
  // services/plan.js getBusinessPlan() 하나뿐 — 라우트·컴포넌트가 따로 판정하지 말 것.
  // 설계: docs/BILLING_EXEMPTION_DESIGN.md
  billing_exempt: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false
  },
  billing_exempt_kind: {
    type: DataTypes.ENUM('internal', 'tester', 'partner'),
    allowNull: true
  },
  // 면제 중 부여할 플랜 코드. null 이면 현재 plan 유지.
  billing_exempt_plan: {
    type: DataTypes.STRING(32),
    allowNull: true
  },
  // null = 무기한(내부). 날짜 지정 시 그 이후 자동으로 일반 구독 사이클 복귀.
  billing_exempt_until: {
    type: DataTypes.DATE,
    allowNull: true
  },
  billing_exempt_note: {
    type: DataTypes.STRING(255),
    allowNull: true
  },
  billing_exempt_set_by: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: { model: 'users', key: 'id' }
  },
  billing_exempt_set_at: {
    type: DataTypes.DATE,
    allowNull: true
  },
  // 워크스페이스 soft-delete — 소유자 탈퇴 시 데이터 없는 솔로 워크스페이스 동반 삭제 (ACCOUNT_DELETION_DESIGN 🔴A).
  deleted_at: { type: DataTypes.DATE, allowNull: true },
  // 워크스페이스 삭제(2026-10-29 WORKSPACE_DELETION_DESIGN ⑥) — 사유가 갈라야 계정 복구·워크스페이스 복구가 서로를 되살리지 않는다.
  deletion_reason: { type: DataTypes.ENUM('account_deletion', 'owner_request'), allowNull: true },
  deleted_by: { type: DataTypes.INTEGER, allowNull: true },
  purge_after: { type: DataTypes.DATE, allowNull: true },   // 이 뒤 정리 cron 이 파일·연결을 지운다(owner_request 만 채운다)
  purged_at: { type: DataTypes.DATE, allowNull: true },
  // ─── 참여 신청(2026-11-06 · docs/SIGNUP_START_JOIN_DESIGN.md §6 — 대표만 켠다) ───
  //   열림 판정은 services/joinPolicy.domainJoinOpen 한 곳(저장값만 믿지 않는다 — 대표의 인증된 회사 메일 도메인과 다시 맞춘다).
  join_by_domain: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  join_domain: { type: DataTypes.STRING(120), allowNull: true },
  // 응답 비밀값(models/index SECRET_HASH_KEYS) — GET …/join-settings 만 내보낸다
  join_code: { type: DataTypes.STRING(12), allowNull: true, unique: 'uq_businesses_join_code' },
  join_code_rotated_at: { type: DataTypes.DATE, allowNull: true },
  // ─── 리퍼럴(추천) — 추천한 워크스페이스의 요금 할인 끝 시각 (2026-12-08 · services/referral.js 만 쓴다) ───
  //   billing.buildRenewalLines 가 «청구를 만드는 지금 < 이 값» 이면 플랜 줄에 할인 줄(config REFERRAL_POLICY %)을 단다.
  referral_discount_until: { type: DataTypes.DATE, allowNull: true },
  // ─── 관리자 할인 (2026-12-28 · 계산 services/adminDiscount · 쓰는 문 services/adminBilling.setDiscount 하나) ───
  admin_discount_type: { type: DataTypes.ENUM('percent', 'amount'), allowNull: true },
  admin_discount_value: { type: DataTypes.DECIMAL(12, 2), allowNull: true },        // % 또는 월 금액
  admin_discount_currency: { type: DataTypes.CHAR(3), allowNull: true },             // 금액형만
  admin_discount_until: { type: DataTypes.DATE, allowNull: true },                   // NULL = 무기한
  admin_discount_note: { type: DataTypes.STRING(255), allowNull: true },             // 관리자 메모 — 고객 응답에서 뺀다(models/index)
  admin_discount_set_by: { type: DataTypes.INTEGER, allowNull: true },
  admin_discount_set_at: { type: DataTypes.DATE, allowNull: true },
  // ─── Cue 설정 ───
  // 'smart' 는 옛 값 — 2026-12-09 부터 'auto' 로 읽는다(services/cueReplyMode.normalizeWorkspaceMode · ENUM·데이터 그대로).
  cue_mode: {
    type: DataTypes.ENUM('smart', 'auto', 'draft'),
    defaultValue: 'auto'
  },
  cue_user_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: { model: 'users', key: 'id' }
  },
  // 워크스페이스 «전체» 대화방 — 멤버 전원이 들어가는 방 1개 + 공지(2026-11-16 Fable 설계 B · services/team_channel.js 한 곳).
  team_conversation_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  cue_paused: {
    type: DataTypes.BOOLEAN,
    defaultValue: false
  },
  // ─── 스토리지 ───
  storage_used_bytes: {
    type: DataTypes.BIGINT,
    defaultValue: 0
  },
  storage_limit_bytes: {
    type: DataTypes.BIGINT,
    defaultValue: 1073741824 // 1GB
  },
  // ─── Q Bill (Phase 0) — 발행자 정보 · 은행 · PG · 세금계산서 ───
  biz_registration_img: { type: DataTypes.STRING(500), allowNull: true },
  bank_name: { type: DataTypes.STRING(100), allowNull: true },
  bank_account_name: { type: DataTypes.STRING(100), allowNull: true },
  bank_account_number: { type: DataTypes.STRING(50), allowNull: true },
  // 해외 송금용 — 외화 청구서 공개 결제 페이지에 자동 노출
  swift_code: { type: DataTypes.STRING(20), allowNull: true, comment: 'SWIFT/BIC 은행 식별 코드 (해외 송금)' },
  bank_name_en: { type: DataTypes.STRING(200), allowNull: true, comment: '영문 은행명 (해외 송금)' },
  bank_account_name_en: { type: DataTypes.STRING(200), allowNull: true, comment: '영문 예금주명 (해외 송금)' },

  // Q Bill 워크스페이스 카드결제 (Stripe workspace merchant) — 각 워크스페이스가 자기 Stripe 계정 키 보유.
  //   publishable 평문 / secret·webhook 은 AES-256-GCM 암호화. platform_settings 의 stripe_* 미러(merchant='workspace').
  //   분리 canonical: docs/SAAS_BILLING_VS_QBILL_SEPARATION.md — 여기 키는 Q Bill 고객결제 수취용(구독료 platform 과 별개).
  stripe_publishable_key: { type: DataTypes.STRING(255), allowNull: true, comment: 'Stripe Publishable Key (평문)' },
  stripe_secret_enc: { type: DataTypes.TEXT, allowNull: true, comment: 'Stripe Secret Key (AES-256-GCM 암호화)' },
  stripe_webhook_secret_enc: { type: DataTypes.TEXT, allowNull: true, comment: 'Stripe Webhook Signing Secret (AES-256-GCM 암호화)' },
  // 카드 결제 «대금 받는 곳» — 결제 수단별 { stripe:{name,reg_no}, link:{name,reg_no} } (2026-10-15).
  //   정규화·고객 화면 표시는 services/cardPayLink 한 곳. 운영 migrate-card-pay-link.js.
  card_payees: { type: DataTypes.JSON, allowNull: true, comment: '카드 결제 대금 받는 곳(수단별)' },

  // 메일 발송 설정 (Phase E2/E3) — 사용자에게 보낼 이메일의 발신 표시이름과 회신 주소
  mail_from_name: { type: DataTypes.STRING(100), allowNull: true, comment: '메일 발신 표시이름 (예: "워프로랩 청구팀")' },
  // 워크스페이스 공통 메일 서명 — 계정 서명이 비어 있으면 이걸 쓴다(팀 공통이 기본).
  //   우선순위: 별칭 서명 > 계정 서명 > 이 값 > 없음. services/emailSend.appendSignature 참조.
  mail_signature_html: { type: DataTypes.TEXT, allowNull: true, comment: '워크스페이스 공통 메일 서명 (HTML)' },
  // 언어별 공통 서명 — 비우면 mail_signature_html 을 쓴다 (2026-09-18)
  mail_signature_html_en: { type: DataTypes.TEXT, allowNull: true, comment: '워크스페이스 공통 메일 서명 — 영문 (비우면 기본 서명)' },
  mail_reply_to: { type: DataTypes.STRING(200), allowNull: true, comment: '회신 주소 (Reply-To 헤더, 비우면 발신 주소 사용)' },
  tax_invoice_email: { type: DataTypes.STRING(200), allowNull: true },
  // 포트원 V2 — 비밀값은 저장 때 pq1 암호문으로(플랫폼 보안 기준 S1-a · 2026-12-14)
  portone_store_id: { type: DataTypes.STRING(100), allowNull: true },
  portone_api_secret: { type: DataTypes.STRING(500), allowNull: true, set: sealedSetter('businesses', 'portone_api_secret') },   // 저장 시 암호화(services/credentialFields)
  portone_channel_domestic: { type: DataTypes.STRING(100), allowNull: true },
  portone_channel_overseas: { type: DataTypes.STRING(100), allowNull: true },
  portone_webhook_secret: { type: DataTypes.STRING(500), allowNull: true, set: sealedSetter('businesses', 'portone_webhook_secret') },   // 저장 시 암호화(services/credentialFields)
  // 팝빌 (세금계산서)
  popbill_link_id: { type: DataTypes.STRING(100), allowNull: true },
  popbill_secret_key: { type: DataTypes.STRING(500), allowNull: true, set: sealedSetter('businesses', 'popbill_secret_key') },   // 저장 시 암호화(services/credentialFields)
  // 기본 부가세율 (국내 10%)
  default_vat_rate: { type: DataTypes.DECIMAL(5, 4), defaultValue: 0.100 },   // 분수(0.0825 = 8.25%). 2026-10-24 4,3→5,4 (scripts/migrate-tax-mode.js)
  // 세금 설정 (2026-10-24, docs/TAX_SETTINGS_DESIGN.md) — 끄면 새로 만드는 것의 기본 세율 0. 이미 있는 구독·청구서·월정액 세율은 안 바뀐다(스냅샷)
  tax_enabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
  tax_label: { type: DataTypes.STRING(20), allowNull: true, comment: '세금 이름(부가세·VAT·GST…) — NULL 이면 화면 언어 기본' },
  default_tax_mode: { type: DataTypes.ENUM('exclusive', 'inclusive'), allowNull: false, defaultValue: 'exclusive', comment: '금액을 적을 때 기본 기준 — 세금 별도/포함' },
  // 청구서 기본 결제 기한 (발행일 + N일)
  default_due_days: { type: DataTypes.INTEGER, defaultValue: 14, comment: '청구서 기본 결제 기한 (일)' },
  // 온보딩 안내 카드를 사용자가 직접 닫은 시각. NULL = 아직 안 닫음.
  // ★ 단계별 '완료' 는 여기 저장하지 않는다 — 실제 데이터(고객·대화·업무·알림)로 매번 판정한다.
  //   완료 플래그를 따로 들면 데이터와 갈라져서, 고객을 지웠는데도 완료로 남는다.
  //   저장이 필요한 것은 "안 할래" 라는 사람의 의사 하나뿐이다.
  onboarding_dismissed_at: { type: DataTypes.DATE, allowNull: true, comment: '온보딩 카드 닫은 시각' },
  // #259 — 워크스페이스 킬스위치. 끄면 이 워크스페이스의 유효 게스트 링크가 전부 404.
  guest_links_enabled: {
    type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true,
    comment: '#259 workspace kill switch',
  },
  // R3 단위 보고서 통합 — 통합확정 단계 사용 여부 / 월간 미확정 자동확정 ON/OFF (설계 §5.1)
  report_integrated_confirm: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false, comment: 'ON: 대표가 통합 확정 1회' },
  monthly_finalize_enabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true, comment: '월간 마감 시 미확정 자동확정' },
  // 청구서 기본 통화
  default_currency: { type: DataTypes.STRING(3), defaultValue: 'KRW', comment: '청구서 기본 통화' },
  // 사람이 Q Bill 설정에서 청구서 기본값(통화·세금 다섯 칸)을 정한 시각 — NULL 이면 추정값(services/invoiceDefaults).
  //   자동 맞춤(결제창 나라 변경·백필)은 NULL 일 때만 움직이고, 이 칸을 찍지 않는다(2026-12-09 Fable 설계).
  invoice_defaults_set_at: { type: DataTypes.DATE, allowNull: true, comment: '청구서 기본값을 사람이 정한 시각(NULL=추정값)' },
  // 신규 파일 업로드 저장 위치 (운영 #29) — planq 자체 / gdrive / s3 독립서버
  default_storage_provider: { type: DataTypes.ENUM('planq', 'gdrive', 's3'), defaultValue: 'planq', comment: '신규 파일 저장소' },
  // ─── 정기 청구 기본값 (워크스페이스 단위 — 프로젝트가 override 가능) ───
  auto_invoice_default_mode: {
    type: DataTypes.ENUM('auto', 'draft_review'),
    allowNull: false, defaultValue: 'draft_review',
    comment: '신규 정기 프로젝트 기본 모드',
  },
  auto_invoice_default_billing_day: {
    type: DataTypes.TINYINT, allowNull: false, defaultValue: 1,
    comment: '신규 정기 프로젝트 기본 청구일',
  },
  // ─── 연체 정책 ───
  overdue_grace_days: {
    type: DataTypes.INTEGER, allowNull: false, defaultValue: 7,
    comment: '연체 첫 알림 후 자동 정지까지 일수 (1~30 권장)',
  },
  // ─── Add-on 슬롯 (plan.limits 위에 추가 구매 — 결제 마킹 시 증가) ───
  addon_members: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  addon_clients: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  addon_qnote_minutes: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  addon_cue_actions: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  addon_storage_bytes: { type: DataTypes.BIGINT, allowNull: false, defaultValue: 0 },
  // ─── 메신저(카카오톡·WhatsApp) 업무 알림 — 선택 기능, 기본 꺼짐 · 대표만 켠다 (docs/messenger-integration/STEP1_CREDITS_DESIGN.md §3-1) ───
  messenger_alerts_enabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  messenger_alerts_enabled_by: { type: DataTypes.INTEGER, allowNull: true },
  messenger_alerts_enabled_at: { type: DataTypes.DATE, allowNull: true },
  // ─── 권한 토글 (PERMISSION_MATRIX §4) ───
  // financial / schedule / client_info — 기본값 모두 "all" (열린 문화).
  // 값이 "pm" 이면 해당 카테고리 액션은 프로젝트 PM 또는 오너만.
  permissions: {
    type: DataTypes.JSON,
    allowNull: true,
    defaultValue: { financial: 'all', schedule: 'all', client_info: 'all' },
  },
  // 워크스페이스 기능 켜기/끄기 (2026-10-15 — docs/PAYROLL_DESIGN.md §2). 모양 { payroll: bool, attendance: bool }.
  //   키가 없으면 services/modules.MODULE_DEFAULTS. ★ 이 칸을 직접 읽지 말고 services/modules.moduleOn 을 쓴다.
  modules: { type: DataTypes.JSON, allowNull: true },
  // Q Mail 라벨 마스터 (M3-B) — [{ name, color }] (KbCategory 패턴, 별도 테이블 X)
  email_labels: {
    type: DataTypes.JSON,
    allowNull: true,
    defaultValue: null,
  },
  // 사이클 N+21 — 새 청구서 발행 시 owner_user_id 기본값 (PERMISSION_MATRIX §5 Layer 4).
  // Q Bill write 권한자 (owner/admin 또는 명시 write member) 중 선택.
  default_billing_owner_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  // ─── 주간 보고 자동 확정 시각 — 사이클 N+26 ───
  // 워크스페이스 단위 일괄 설정. timezone 은 Business.timezone 기준.
  weekly_finalize_dow: { type: DataTypes.TINYINT, allowNull: false, defaultValue: 1, comment: '자동 확정 요일 (0=일~6=토). default 1=월요일' },
  weekly_finalize_hour: { type: DataTypes.TINYINT, allowNull: false, defaultValue: 0, comment: '자동 확정 시각 (0-23). default 0 (자정 직후)' },
  weekly_finalize_enabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true, comment: '자동 확정 ON/OFF' },
  // 공개 페이지 P3 (2026-11-20 · docs/WORKSPACE_PUBLIC_PAGE_DESIGN.md §3·§4) — 운영 적용 scripts/migrate-public-page.js(배포 슬롯)
  //   «공개인가» 판정은 services/workspacePage.isPubliclyListed **한 술어**(이 칸을 다른 곳에서 직접 읽어 판정하지 않는다).
  //   off(기본) · pending(공개 신청, PlanQ 승인 대기) · public · blocked(PlanQ 가 내림 — 주인이 다시 못 켠다)
  public_page_status: { type: DataTypes.ENUM('off', 'pending', 'public', 'blocked'), allowNull: false, defaultValue: 'off' },
  // 세팅 초안 첫 화면(2026-12-21 · docs/WORKSPACE_SETUP_DRAFT_DESIGN.md §3-4) — NULL = 옛 워크스페이스(첫 화면 없음).
  //   createWorkspace 가 'pending' 으로 만든다 · 적용 done · «나중에» skipped. 쓰는 문은 services/setupDraft 하나.
  setup_prompt: { type: DataTypes.ENUM('pending', 'done', 'skipped'), allowNull: true },
  // 첫날 3단계(2026-12-29 · docs/FIRST_DAY_DESIGN.md §3) — NULL = 옛 워크스페이스(안 뜬다). 쓰는 문은 services/firstRequest 하나 · migrate-first-request.js
  first_request: { type: DataTypes.ENUM('pending', 'done', 'skipped'), allowNull: true },
  public_category: { type: DataTypes.STRING(32), allowNull: true },
  public_region: { type: DataTypes.STRING(32), allowNull: true },
  public_published_at: { type: DataTypes.DATE, allowNull: true },
  public_block_reason: { type: DataTypes.STRING(255), allowNull: true },
  // 근태 — 본인 시각 수정을 관리자 승인 뒤에 반영할지(기본 끔 = 바로 반영 + «확인함» 체크만, #392). docs/ATTENDANCE_CHECKIN_PROMPT_DESIGN.md §6
  attendance_fix_approval: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  // 근태 — 사무실 네트워크 확인(off 기본 · mark 표시만 · reason 사무실 밖이면 사유 묻기). 출근은 막지 않는다.
  //   읽기·쓰기는 services/attendanceOffice 한 곳. docs/ATTENDANCE_OFFICE_NETWORK_DESIGN.md §2.2
  attendance_office_mode: { type: DataTypes.ENUM('off', 'mark', 'reason'), allowNull: false, defaultValue: 'off' },
  attendance_office_scope: { type: DataTypes.ENUM('in', 'in_out'), allowNull: false, defaultValue: 'in' },
  attendance_office_enabled_at: { type: DataTypes.DATE, allowNull: true },
  // 사무실 도착 알림(기본 끔) · 켠 시각 = 직원 재안내 기준 — docs/ATTENDANCE_ARRIVAL_DESIGN.md
  attendance_office_arrival: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  attendance_office_arrival_at: { type: DataTypes.DATE, allowNull: true },
  // «기준 초과» 계산 설정 (2026-12-15 §13 · 읽기·저장 services/attendanceOtSettings 한 곳 · 운영 migrate-attendance-ot-settings.js)
  attendance_ot_hours: { type: DataTypes.DECIMAL(3, 1), allowNull: true },          // NULL = 근무 일정에 맞춤 · 값 = 모두 하루 N시간
  attendance_ot_break_min: { type: DataTypes.SMALLINT, allowNull: true },           // 고정 일정 없는 날 간주 휴게 · NULL = 자동
  attendance_ot_early: { type: DataTypes.STRING(10), allowNull: false, defaultValue: 'count' }, // count|skip — 일정 시작 전 근무
}, {
  sequelize,
  tableName: 'businesses',
  timestamps: true,
  underscored: true,
  indexes: [
    { unique: true, fields: ['slug'], name: 'businesses_slug_unique' },
    { fields: ['public_page_status', 'public_category'], name: 'businesses_public_status_cat' },
  ],
});

// 공개 페이지 P3 (2026-11-20 · Fable 완료 검증 B1) — 공개 중인 워크스페이스의 정보·창구 설정이 바뀌면
//   미리 만든 회사 HTML·JSON-LD 를 **그 자리에서 지우고**(가린 항목·지운 전화가 다음 0시까지 남지 않게) 곧 다시 만든다.
//   지운 사이에는 nginx 가 앱 화면(index.html)으로 떨어져 API 로 그린다 — 화면은 끊기지 않는다.
//   ★ 판정 축은 services/workspacePage.PUBLIC_ATTRS(공개 화면이 읽는 칸) — 칸을 늘리면 거기에 더한다.
function publicFieldsTouched(fields) {
  const { PUBLIC_ATTRS } = require('../services/workspacePage');
  // 요금제·구독 상태도 본다 — 노출 자격(유료+체험)을 잃으면 그날 0시 정리를 기다리지 않고 회사 HTML 을 내린다(Fable N5)
  const watch = new Set([...PUBLIC_ATTRS, 'permissions', 'public_page_status', 'plan', 'subscription_status', 'trial_ends_at', 'billing_exempt']);
  // 시각·식별자는 내용이 아니다 — 저장할 때마다 붙는 updatedAt 으로 매번 다시 만들지 않는다
  for (const k of ['id', 'updatedAt', 'updated_at', 'public_published_at']) watch.delete(k);
  return Array.isArray(fields) && fields.some((f) => watch.has(f));
}
Business.addHook('afterUpdate', (inst, opts) => {
  try {
    if (!publicFieldsTouched(opts && opts.fields)) return;
    const prevStatus = inst.previous ? inst.previous('public_page_status') : null;
    if (inst.public_page_status !== 'public' && prevStatus !== 'public') return;
    // 요금제가 바뀌었으면 자격 캐시(30초)를 먼저 비운다 — 아니면 2초 뒤 재생성이 옛 자격으로 HTML 을 다시 만든다(Fable 재검증 N5)
    try { require('../services/plan').invalidateBusinessCache(inst.id); } catch { /* 캐시만 */ }
    const seo = require('../services/seoWorkspacePages');
    seo.removeWorkspacePageFiles(inst.slug);
    const prevSlug = inst.previous ? inst.previous('slug') : null;
    if (prevSlug && prevSlug !== inst.slug) seo.removeWorkspacePageFiles(prevSlug);
    seo.regenerateSoon();
  } catch (e) { console.warn('[business] public page refresh 실패', e.message); }
});
Business.addHook('afterBulkUpdate', (opts) => {
  try {
    const fields = (opts && opts.fields) || Object.keys((opts && opts.attributes) || {});
    if (publicFieldsTouched(fields)) require('../services/seoWorkspacePages').regenerateSoon();
  } catch { /* 다음 0시 생성이 맞춘다 */ }
});

module.exports = Business;
