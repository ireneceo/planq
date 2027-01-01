// 플랫폼(=PlanQ 자체) 운영 정보 — 단일 row 테이블 (id=1 고정).
// 메일 푸터·법적 표기·지원 메일·로고 같이 자주 안 변하지만 .env 직접 수정 대신 관리자 UI 에서.
// emailService 가 5분 캐시로 조회. 첫 row 가 없으면 .env 또는 hard-coded fallback.

const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');
const { sealedSetter } = require('../services/credentialFields');

class PlatformSetting extends Model {}

PlatformSetting.init({
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true,
  },
  brand: {
    type: DataTypes.STRING(100),
    allowNull: false,
    defaultValue: 'PlanQ',
  },
  tagline: {
    type: DataTypes.STRING(300),
    allowNull: true,
  },
  website: {
    type: DataTypes.STRING(300),
    allowNull: true,
  },
  support_email: {
    type: DataTypes.STRING(200),
    allowNull: true,
  },
  legal_entity: {
    type: DataTypes.STRING(100),
    allowNull: true,
  },
  // ─── 사업자 정보 (전자상거래법 §10 표시의무 — 랜딩 푸터·PG 심사) ───
  // legal_entity = 상호(법인명). 아래는 등록번호·대표자·연락처·주소. 관리자 UI 에서 입력.
  biz_registration_no: { type: DataTypes.STRING(20), allowNull: true },   // 사업자등록번호
  mail_order_no: { type: DataTypes.STRING(60), allowNull: true },          // 통신판매업 신고번호 (있으면)
  representative_name: { type: DataTypes.STRING(80), allowNull: true },    // 대표자명
  company_phone: { type: DataTypes.STRING(40), allowNull: true },          // 유선(고객센터) 번호
  company_email: { type: DataTypes.STRING(200), allowNull: true },         // 전자상거래 표시용 이메일 (전송용 support_email 과 별개)
  company_address: { type: DataTypes.STRING(300), allowNull: true },       // 사업장 주소
  email_logo_url: {
    type: DataTypes.STRING(500),
    allowNull: true,
  },
  // ─── 결제 설정 (이전: .env → DB+관리자 UI) ───
  // 자체 결제 (계좌이체) — 청구서·결제 안내 메일에 자동 노출
  bank_name: { type: DataTypes.STRING(100), allowNull: true },
  bank_account_number: { type: DataTypes.STRING(50), allowNull: true },
  bank_account_holder: { type: DataTypes.STRING(100), allowNull: true },
  // 영문 표기 (영어권 고객용) + 해외 송금. Q Bill Business.* 와 동일 패턴. 값은 워프로랩((주)아이린엔컴퍼니) 것과 동일.
  bank_name_en: { type: DataTypes.STRING(200), allowNull: true, comment: '영문 은행명 (예: Kookmin Bank)' },
  bank_account_holder_en: { type: DataTypes.STRING(200), allowNull: true, comment: '영문 예금주명 (법인 영문명)' },
  swift_code: { type: DataTypes.STRING(20), allowNull: true, comment: 'SWIFT/BIC (해외 송금)' },
  // Stripe (카드 PG) — platform=말레이시아 법인 Stripe(KRW). secret/webhook 은 AES-256-GCM 암호화 저장.
  //   publishable 는 공개키라 평문. "설정하면 켜짐" — secret 있으면 활성. (UNIFIED_PAYMENT_ARCHITECTURE.md §2③)
  stripe_publishable_key: { type: DataTypes.STRING(255), allowNull: true },
  stripe_secret_enc: { type: DataTypes.TEXT, allowNull: true },
  stripe_webhook_secret_enc: { type: DataTypes.TEXT, allowNull: true },
  // ★ 2026-09-15 — 카드 결제 **사용 스위치** (Irene: *"사용할지 말지 토글로 열어야 하는 거 아니야?"*)
  //   여태 활성 여부가 **키가 있느냐로만** 정해졌다. 그래서 키를 넣는 순간 결제가 켜지고,
  //   잠시 끄려면 키를 지우는 수밖에 없었다(다시 켤 때 Stripe 에서 새로 발급받아야 한다).
  //   법인·약관 정리가 끝날 때까지 키는 두고 결제만 닫아 두는 것이 실제로 필요하다.
  //   기본 true — 이 칸이 생기기 전 동작(키가 있으면 켜짐)을 그대로 유지한다.
  stripe_card_enabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
  // Sign in with Apple (2026-09-21) — App Store 심사 4.8(구글 로그인이 있으면 애플도).
  //   Services ID·Team ID·Key ID 는 비밀이 아니라 평문. .p8 개인키만 AES-256-GCM 으로(*_enc 는 응답에서 자동 제거).
  //   "넷 다 있으면 켜짐" — 로그인 화면의 [Apple 로 계속] 은 이 값으로 노출된다(services/apple_oauth_login.js).
  apple_services_id: { type: DataTypes.STRING(200), allowNull: true },
  apple_team_id: { type: DataTypes.STRING(20), allowNull: true },
  apple_key_id: { type: DataTypes.STRING(20), allowNull: true },
  apple_private_key_enc: { type: DataTypes.TEXT, allowNull: true },
  // PortOne (폐기 — Stripe 로 대체. 컬럼은 호환 유지)
  portone_store_id: { type: DataTypes.STRING(100), allowNull: true },
  portone_channel_key: { type: DataTypes.STRING(200), allowNull: true },
  portone_channel_key_billing: { type: DataTypes.STRING(200), allowNull: true },
  portone_webhook_secret: { type: DataTypes.STRING(200), allowNull: true, set: sealedSetter('platform_settings', 'portone_webhook_secret') },   // 저장 시 암호화
  // 결제 정책
  default_vat_rate: { type: DataTypes.DECIMAL(4, 3), allowNull: false, defaultValue: 0.100 }, // 10%
  default_due_days: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 7 },
  // ─── 약관 현재 버전 (2026-05-05) — User 가 다른 버전 동의 시 재동의 모달 트리거 ───
  terms_version: { type: DataTypes.STRING(20), allowNull: false, defaultValue: '1.0' },
  privacy_version: { type: DataTypes.STRING(20), allowNull: false, defaultValue: '1.0' },
  // ─── 점검 모드 + 운영 공지 배너 (2026-05-05) ───
  // maintenance_mode=true 면 platform_admin 외 모든 요청 503. message 가 사용자에게 표시.
  maintenance_mode: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  // 이미지 보안 Stage 2a(개인 L1 이미지 게이트) **끄는 시각**. NULL/과거 = 켬, 미래 = 그때까지 끔(24h 자동 복귀 용도).
  //   ★ 불리언이 아니라 시각이다 — 무기한 꺼 둔 채 잊는 스위치를 만들지 않는다(docs/IMAGE_STAGE2_DECISIONS.md §4).
  image_gate_l1_off_until: { type: DataTypes.DATE, allowNull: true, defaultValue: null },
  // #259 — 플랫폼 전체 킬스위치 (maintenance_mode 와 같은 자리).
  //   ★ 기본값은 **닫힘**이다. 인증 없는 공개 쓰기 표면이라 "켜는 것" 이 의식적 결정이어야 한다.
  //     처음엔 true 로 뒀다가 배포 때 실제로 4분간 열려 있었다 — sync-database 가 모델 선언대로
  //     DEFAULT 1 로 컬럼을 만들었고, 그 뒤에야 손으로 껐다(링크 0건이라 실노출은 없었다).
  //     기본값이 열림이면 **새 운영 DB·컬럼 재생성 때마다 같은 창이 열린다.**
  guest_links_enabled: {
    type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false,
    comment: '#259 platform kill switch (default CLOSED - opening is a deliberate decision)',
  },
  // 공개 페이지(/w/·회사 찾기·공개 문의) 전체 끄기 — 사고 때 한 번에 닫는 문(2026-11-20, scripts/migrate-public-page.js)
  public_pages_enabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
  maintenance_message: { type: DataTypes.STRING(500), allowNull: true },
  // 사이드바 상단 공지 배너 — 운영자 일괄 안내 (점검 일정·신규 기능·약관 변경 등)
  announcement_text: { type: DataTypes.STRING(500), allowNull: true },
  // 영어 공지 — 비우면 announcement_text(한국어)로 폴백한다. 한 언어만 쓰면 영어권 사용자가
  //   한국어 배너를 그대로 보게 된다(2026-08-25 Irene 지적).
  announcement_text_en: { type: DataTypes.STRING(500), allowNull: true },
  announcement_dismissible: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
  announcement_severity: { type: DataTypes.ENUM('info', 'warn', 'critical'), allowNull: false, defaultValue: 'info' },
  // ─── SEO / SNS 공유 메타 (사이클 N+23, 2026-05-18) ───
  // SNS 공유 시 썸네일/제목/설명. PublicPostPage 같은 페이지별 라우트는 자기 컨텐츠 (post.title/summary) 우선,
  // fallback 으로 platform_settings 의 seo_* 사용. og_image_url 은 1200x630 권장 (Open Graph 표준).
  seo_title: { type: DataTypes.STRING(255), allowNull: true },
  seo_description: { type: DataTypes.STRING(500), allowNull: true },
  seo_keywords: { type: DataTypes.STRING(500), allowNull: true },
  og_image_url: { type: DataTypes.STRING(500), allowNull: true },
  // 모바일 앱 다운로드 URL — /app 다운로드 페이지가 환경별로 노출. 앱 출시 시 관리자가 채움.
  //   iOS: App Store 또는 TestFlight 초대 링크 / Android: Play Store 또는 직접 APK URL.
  app_ios_url: { type: DataTypes.STRING(500), allowNull: true },
  app_android_url: { type: DataTypes.STRING(500), allowNull: true },
  // 데스크탑 앱(윈도우 설치 파일 · 맥 dmg) 받기 주소 — 2026-11-07 docs/DESKTOP_APP_DESIGN.md §3-9.
  //   운영 칸은 scripts/migrate-desktop-app-urls.js(배포 슬롯). 비우면 /app 화면이 그 버튼을 숨긴다.
  app_windows_url: { type: DataTypes.STRING(500), allowNull: true },
  app_mac_url: { type: DataTypes.STRING(500), allowNull: true },
  // 마케팅 측정 GTM 컨테이너 ID (2026-10-17, docs/MARKETING_TRACKING_DESIGN.md) — 비우면 꺼짐.
  //   서버별 DB 라 dev 는 비워 두면 운영 통계에 시험 방문이 섞이지 않는다. 공개 값(페이지 소스에 보이는 값)이다.
  gtm_container_id: { type: DataTypes.STRING(20), allowNull: true },
  // 광고 성과 판정 결정값 (2026-12-14 · docs/marketing/AD_MEASUREMENT_DESIGN.md §2) — Irene 결정값을 관리자 화면에서 넣는다.
  //   { retention_months, contribution_margin, target_multiple, internal_email_domains[] } — 읽기·검증은 services/adPerformanceStats.settingsOf 한 곳.
  ad_measurement_settings: { type: DataTypes.JSON, allowNull: true },
  // OpenAI(ChatGPT 광고) 측정 픽셀 (2026-12-20 · §7 B1) — ID 가 있고 공지 시작 + 7일(한국 날짜)이 지나야 켜진다.
  //   판정은 services/openaiPixel 한 곳 · 칸은 scripts/migrate-openai-pixel.js(배포 슬롯) · 공지 시작은 배포 post_restart 가 한 번 적는다.
  openai_pixel_id: { type: DataTypes.STRING(40), allowNull: true },
  openai_pixel_notice_at: { type: DataTypes.DATE, allowNull: true },
  // 사용자 피드백 승인 체계가 이 서버에 처음 생긴 시각 (2026-10-22, scripts/migrate-feedback-approval.js 가 비어 있을 때 한 번만 적는다).
  //   배포 닫기가 이 시각 전에 «고쳤지만 배포 전» 으로 단 옛 검토중만 옛 규칙대로 닫는다(services/feedbackStatus.approvalSince).
  //   ★ 칸 설명(COMMENT)에 두던 첫 구현은 sync-database(alter)가 배포마다 지워 운영에서 한 번도 안 먹었다(Fable 게이트 FAIL 실측).
  feedback_approval_since: { type: DataTypes.DATE, allowNull: true },
  // SNS 발송 단계 2 (docs/DEMO_VIDEO_DESIGN.md §21.8 차단 4) — 채널별 «자동 발송 준비됨». 켜진 provider 만 cron 이 집는다.
  //   읽기·쓰기는 services/social/socialSettings 한 곳. {threads:false,instagram:false,facebook:false,linkedin:false}
  social_ready: { type: DataTypes.JSON, allowNull: true },
  // 계정당 하루(KST) 자동 발송 몫 — 기본 1(도배 방지, §21.4). 1~5.
  social_daily_quota: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },
  // 자동 운영(콘텐츠 공급·리듬 — docs/SNS_MARKETING_STRATEGY.md §3.3 · F4-1 최상위 enabled 없음). 읽기·쓰기는 services/content/contentSettings 한 곳.
  content_supply: { type: DataTypes.JSON, allowNull: true },
  // 마음 날씨 기본값 — 따로 정하지 않은 워크스페이스가 따른다. 처음은 «사용 안 함». 읽기 services/mindWeather/flag · 쓰기 routes/admin_mind_weather 한 곳씩.
  mind_weather_default: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  updated_by_user_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: { model: 'users', key: 'id' },
  },
}, {
  sequelize,
  tableName: 'platform_settings',
  timestamps: true,
  underscored: true,
});

module.exports = PlatformSetting;
