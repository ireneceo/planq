const User = require('./User');
const Business = require('./Business');
const BusinessMember = require('./BusinessMember');
const Client = require('./Client');
const Conversation = require('./Conversation');
const ConversationParticipant = require('./ConversationParticipant');
const Message = require('./Message');
const MessageAttachment = require('./MessageAttachment');
const MessageReaction = require('./MessageReaction');
const MailSenderRule = require('./MailSenderRule');   // 메일 발신자 분류 규칙(학습)
const Task = require('./Task');
const File = require('./File');
const Invoice = require('./Invoice');
const InvoiceItem = require('./InvoiceItem');
const InvoiceNumberCounter = require('./InvoiceNumberCounter');
const AuditLog = require('./AuditLog');
const KbDocument = require('./KbDocument');
const KbShareBundle = require('./KbShareBundle');
const KbChunk = require('./KbChunk');
const KbPinnedFaq = require('./KbPinnedFaq');
const KbCategory = require('./KbCategory');
const CueUsage = require('./CueUsage');
const CueThread = require('./CueThread');
const CueTurn = require('./CueTurn');
const Project = require('./Project');
const ProjectMember = require('./ProjectMember');
const ProjectClient = require('./ProjectClient');
const ProjectNote = require('./ProjectNote');
const ProjectIssue = require('./ProjectIssue');
// 사람이 직접 적는 프로젝트 히스토리(주요 이슈) — 2026-09-13
const ProjectHistoryEntry = require('./ProjectHistoryEntry');
const HistoryOverride = require('./HistoryOverride');
const TaskCandidate = require('./TaskCandidate');
const WorkEvent = require('./WorkEvent');
const TaskComment = require('./TaskComment');
const TaskDailyProgress = require('./TaskDailyProgress');
const TaskReviewer = require('./TaskReviewer');
const TaskWatcher = require('./TaskWatcher');
const TaskUserHours = require('./TaskUserHours');
const TaskEstimation = require('./TaskEstimation');
const TaskTemplate = require('./TaskTemplate');
const TaskTemplateItem = require('./TaskTemplateItem');
const PushSubscription = require('./PushSubscription');
const PushLog = require('./PushLog');
const FeedbackItem = require('./FeedbackItem');
const FeedbackReply = require('./FeedbackReply');
const DevStatusReport = require('./DevStatusReport');
const ExportJob = require('./ExportJob');
const TaskStatusHistory = require('./TaskStatusHistory');
const TaskDeliverableVersion = require('./TaskDeliverableVersion');
// 근태·휴가 (#208·#285) — docs/ATTENDANCE_LEAVE_DESIGN.md
const AttendanceDay = require('./AttendanceDay');
const AttendanceEvent = require('./AttendanceEvent');
const AttendanceFixRequest = require('./AttendanceFixRequest');
const AttendanceActivity = require('./AttendanceActivity');
const AttendanceSchedule = require('./AttendanceSchedule');   // 고정 근무 일정 이력 — docs/ATTENDANCE_FIXED_SCHEDULE_DESIGN.md
const AttendanceException = require('./AttendanceException');   // 지각·미출근 사유·인정
const AttendanceOfficeNetwork = require('./AttendanceOfficeNetwork');   // 사무실 네트워크 — docs/ATTENDANCE_OFFICE_NETWORK_DESIGN.md
const AttendanceOfficeSighting = require('./AttendanceOfficeSighting');
const AttendanceOfficeDismissal = require('./AttendanceOfficeDismissal');
const LeaveGrant = require('./LeaveGrant');
const LeaveRequest = require('./LeaveRequest');
const LeaveType = require('./LeaveType');
const WorkspaceHoliday = require('./WorkspaceHoliday');
const ApprovalApprover = require('./ApprovalApprover');   // 결재자 지정(2026-12-07)
const TaskAttachment = require('./TaskAttachment');
const TaskLink = require('./TaskLink');
const TaskBatonLink = require('./TaskBatonLink');
const TaskBatonState = require('./TaskBatonState');
const TaskActionItem = require('./TaskActionItem');
const TaskUserOrder = require('./TaskUserOrder');
const TaskTag = require('./TaskTag');
const TaskTagLink = require('./TaskTagLink');
const TaskOutputKind = require('./TaskOutputKind');
const TaskOutputKindLink = require('./TaskOutputKindLink');
const MemberRole = require('./MemberRole');
const WorkspaceJoinRequest = require('./WorkspaceJoinRequest');
const ProjectStatusOption = require('./ProjectStatusOption');
const ProjectStage = require('./ProjectStage');
const ProjectPinnedDoc = require('./ProjectPinnedDoc');
const ProjectRef = require('./ProjectRef');
const UserEntityPref = require('./UserEntityPref');
const ProjectWorkstream = require('./ProjectWorkstream');
const ProjectLink = require('./ProjectLink');
const ProjectProcessColumn = require('./ProjectProcessColumn');
const ProjectProcessPart = require('./ProjectProcessPart');
const CalendarEvent = require('./CalendarEvent');
const CalendarCategory = require('./CalendarCategory');
const CalendarEventAttendee = require('./CalendarEventAttendee');
const CalendarEventAttachment = require('./CalendarEventAttachment');
const InvoiceAttachment = require('./InvoiceAttachment');
const AccessRequest = require('./AccessRequest');
const IntakeCase = require('./IntakeCase');
const FileFolder = require('./FileFolder');
const BusinessStorageUsage = require('./BusinessStorageUsage');
const OpsCapacityLog = require('./OpsCapacityLog');
const GdriveSyncLog = require('./GdriveSyncLog');
const BusinessCloudToken = require('./BusinessCloudToken');
const QnoteUsage = require('./QnoteUsage');
const QnoteUsageEvent = require('./QnoteUsageEvent');
const ProviderCredit = require('./ProviderCredit');   // 외부 API 선불 크레딧 잔액 추적
const BusinessPlanHistory = require('./BusinessPlanHistory');
const Post = require('./Post');
const PostComment = require('./PostComment');
const PostEditor = require('./PostEditor');
const PostBillingTerms = require('./PostBillingTerms');
const NameCard = require('./NameCard');
const SavedNameCard = require('./SavedNameCard');
const Brand = require('./Brand');
const NameCardBrand = require('./NameCardBrand');
const ClientContact = require('./ClientContact');
const PostAttachment = require('./PostAttachment');
const PostCategory = require('./PostCategory');
// 급여·계약 (docs/PAYROLL_DESIGN.md)
const PayrollPerson = require('./PayrollPerson');
const EmploymentContract = require('./EmploymentContract');
const PayItem = require('./PayItem');
const ContractPayLine = require('./ContractPayLine');
const PayrollRun = require('./PayrollRun');
const PayrollEntry = require('./PayrollEntry');
const PayrollEntryLine = require('./PayrollEntryLine');
const PayrollStatusHistory = require('./PayrollStatusHistory');
// ─── Q Bill Phase 0 ───
const Quote = require('./Quote');
const QuoteItem = require('./QuoteItem');
const InvoicePayment = require('./InvoicePayment');
const InvoiceInstallment = require('./InvoiceInstallment');
// ─── 자체 결제 / 구독 (P-2) ───
const Subscription = require('./Subscription');
const Payment = require('./Payment');
const ReferralCode = require('./ReferralCode');
const Referral = require('./Referral');
const SignupSurvey = require('./SignupSurvey');
// 세팅 초안(2026-12-21 · docs/WORKSPACE_SETUP_DRAFT_DESIGN.md) — 쓰는 문은 services/setupDraft.js 하나
const WorkspaceSetupRun = require('./WorkspaceSetupRun');
const WorkspaceSetupItem = require('./WorkspaceSetupItem');
const WorkspaceTemplatePick = require('./WorkspaceTemplatePick');
const BillEvent = require('./BillEvent');
const OverheadItem = require('./OverheadItem');
const ProjectExpense = require('./ProjectExpense');
const Expense = require('./Expense');   // 나간 돈 한 건 — project_expenses 를 대신한다(2026-12-28)
const Report = require('./Report');
const ReportShare = require('./ReportShare');
// ─── 플랫폼 문의 ───
const ContactInquiry = require('./ContactInquiry');
const ContactInquiryReply = require('./ContactInquiryReply');
const NotificationPref = require('./NotificationPref');
const NotificationWorkHours = require('./NotificationWorkHours');
const Notification = require('./Notification');
const MessengerContact = require('./MessengerContact');
const MessengerSetting = require('./MessengerSetting');
const MessengerLog = require('./MessengerLog');
const MessengerVerifyLog = require('./MessengerVerifyLog');
const MessengerCreditBalance = require('./MessengerCreditBalance');
const MessengerCreditLedger = require('./MessengerCreditLedger');
const EmailLog = require('./EmailLog');
const PlatformSetting = require('./PlatformSetting');
// ─── Q docs (문서·템플릿 통합 시스템) ───
const DocumentTemplate = require('./DocumentTemplate');
const Document = require('./Document');
const DocumentRevision = require('./DocumentRevision');
const PostRevision = require('./PostRevision');
const DocumentShare = require('./DocumentShare');
const SignatureRequest = require('./SignatureRequest');
const GuestLink = require('./GuestLink');   // #259 무로그인 게스트 링크
const WorkspaceInquiry = require('./WorkspaceInquiry');   // 공개 페이지·창구 문의 건 (2026-11-20)
// ─── 표 (Q docs 문서 안의 동적 테이블 — Notion DB 패턴) ───
//     ⚠️ Q info(kb_documents)와 다른 물건. models/QRecord.js 주석 참조.
const QRecord = require('./QRecord');
const QRecordRow = require('./QRecordRow');
// 설문 v2 — 회차·받는 사람·자동 규칙(docs/SURVEY_V2_DESIGN.md)
const SurveyIssue = require('./SurveyIssue');
const SurveyRecipient = require('./SurveyRecipient');
// 고객 안내 메일(docs/CLIENT_NOTICE_MAIL_DESIGN.md)
const ClientNotice = require('./ClientNotice');
const ClientNoticeRecipient = require('./ClientNoticeRecipient');
const ClientNoticeOptout = require('./ClientNoticeOptout');
const PostClient = require('./PostClient');
const LinkSuggestDismissal = require('./LinkSuggestDismissal');
const SurveyRule = require('./SurveyRule');
const QRecordAudit = require('./QRecordAudit');
// ─── 주간 보고 (Weekly Review) ───
const WeeklyReview = require('./WeeklyReview');
const WeeklyReviewSetting = require('./WeeklyReviewSetting');
// ─── 워크스페이스 통합 주간 보고서 (사이클 N+18) ───
const BusinessWeeklyReport = require('./BusinessWeeklyReport');
// ─── 책임 기반 단위 보고서 (R2 — 프로젝트/부서 자동초안→확정) ───
const ReportUnit = require('./ReportUnit');
// ─── OAuth Connections (N+70 Task 62) ───
const OauthConnection = require('./OauthConnection');
// ─── External Connections Phase 1 (2026-05-26) — 통합 외부 연동 ───
const ExternalConnection = require('./ExternalConnection');
const WorkspaceStorageConfig = require('./WorkspaceStorageConfig');
// ─── Q위키 (Q Wiki) — 제품 도움말 ───
const HelpCategory = require('./HelpCategory');
const HelpArticle = require('./HelpArticle');
const LandingVisit = require('./LandingVisit');
const LandingVisitor = require('./LandingVisitor');
// 광고 성과측정 (2026-12-14 · docs/marketing/AD_MEASUREMENT_DESIGN.md)
const SignupAttribution = require('./SignupAttribution');
const LeadAttribution = require('./LeadAttribution');
const LandingAdVisit = require('./LandingAdVisit');
const LandingAdVisitor = require('./LandingAdVisitor');
const AdCampaign = require('./AdCampaign');
const AdSpend = require('./AdSpend');
const AdKeyword = require('./AdKeyword');
const AdKeywordStat = require('./AdKeywordStat');
const LandingAdEvent = require('./LandingAdEvent');
const SocialAccount = require('./SocialAccount');
const SocialPost = require('./SocialPost');
const SocialPostLog = require('./SocialPostLog');
const SocialDraftSet = require('./SocialDraftSet');
// 콘텐츠 자동 공급(2026-12-19 · docs/SNS_MARKETING_STRATEGY.md) — 기계 열쇠 · 실행 보고 · 주간 계획
const MachineKey = require('./MachineKey');
const ContentRun = require('./ContentRun');
const ContentPlan = require('./ContentPlan');
const VideoProject = require('./VideoProject');
const MarketingVideo = require('./MarketingVideo');
const VideoVersion = require('./VideoVersion');
const VideoJob = require('./VideoJob');
const VideoSetting = require('./VideoSetting');
const HelpQuestionLog = require('./HelpQuestionLog');
const SupportRoom = require('./SupportRoom');
const CueQuestionTopic = require('./CueQuestionTopic');
const CueQuestionRaw = require('./CueQuestionRaw');
const CueKnowledge = require('./CueKnowledge');
const CueCorrection = require('./CueCorrection');
// ─── Q Mail (Phase 9 — M1) ───
const EmailAccount = require('./EmailAccount');
const EmailAccountAlias = require('./EmailAccountAlias');
const EmailAccountNotifyPref = require('./EmailAccountNotifyPref');
const EmailAccountViewer = require('./EmailAccountViewer');
const MailServerBlock = require('./MailServerBlock'); // 메일 서버 «막힘» 기록 (2027-01-02)
const EmailDomainRule = require('./EmailDomainRule');
const EmailThread = require('./EmailThread');
const EmailMessage = require('./EmailMessage');
const EmailAttachment = require('./EmailAttachment');
const EmailThreadParticipant = require('./EmailThreadParticipant');
const EmailDraft = require('./EmailDraft');
const EmailFaqSuggestion = require('./EmailFaqSuggestion'); // Q Mail M4
const EmailAccountFolder = require('./EmailAccountFolder'); // 업체 보낸편지함·스팸함 커서 (2026-10-07)
const AutoMail = require('./AutoMail'); // 자동 결제 메일 — 공휴일 미루기·자동 독촉·문구 (2027-01-02)
const MailAutoAck = require('./MailAutoAck'); // 받은 메일 «접수 확인» 자동 회신 장부 (2026-12-11)
const DailyBriefSend = require('./DailyBriefSend'); // 매일 아침 요약 알림 장부 (2026-12-14)
const OnboardingEvent = require('./OnboardingEvent'); // 첫날 기록 (2026-12-29)
const ImportJob = require('./ImportJob'); // 이사 도우미 (2026-12-30)
const ImportItem = require('./ImportItem');
const TaskSource = require('./TaskSource'); // 붙여 넣은 부탁의 원문 (2026-12-29)
const TaskPendingAssign = require('./TaskPendingAssign'); // 초대를 수락하면 넘겨줄 할 일 (2026-12-30)
const WorkCheckSnapshot = require('./WorkCheckSnapshot'); // 무료 «내 업무 점검» 결과 (2026-12-11)
// ─── Q조직 D1 — 부서/팀 ───
const Department = require('./Department');
const Team = require('./Team');
// ─── 멤버 권한 + 상태 전이 히스토리 (사이클 N+21) ───
const BusinessMemberPermission = require('./BusinessMemberPermission');
const ProjectStatusHistory = require('./ProjectStatusHistory');
const CalendarEventGcalLink = require('./CalendarEventGcalLink');
const InvoiceStatusHistory = require('./InvoiceStatusHistory');
const ReceiptCorrection = require('./ReceiptCorrection');
const TaxInvoiceExport = require('./TaxInvoiceExport');   // 홈택스 일괄발급 파일에 담은 줄(2026-12-28)
const ClientSubscription = require('./ClientSubscription');
// ─── Q sale (docs/Q_SALE_DESIGN.md §3.2·§3.3) ───
const ClientStageHistory = require('./ClientStageHistory');
const ClientInteraction = require('./ClientInteraction');
// ─── Refresh Token (다중 디바이스 세션) ───
const RefreshToken = require('./RefreshToken');
const EphemeralToken = require('./EphemeralToken');
const LoginCode = require('./LoginCode');
const LoginDevice = require('./LoginDevice');
const AccountSecurityToken = require('./AccountSecurityToken');
const StepUpAttempt = require('./StepUpAttempt');
const UserPasskey = require('./UserPasskey');
const UserTotp = require('./UserTotp');
const MindWeatherEntry = require('./MindWeatherEntry');   // 본인 전용 — services/mindWeather 밖에서 쓰지 않는다
const MindWeatherPref = require('./MindWeatherPref');
const MindWeatherWorkspace = require('./MindWeatherWorkspace');
const CityWeatherDay = require('./CityWeatherDay');
const UserRecoveryCode = require('./UserRecoveryCode');
const UserBackupEmail = require('./UserBackupEmail');
const AccountRecoveryRequest = require('./AccountRecoveryRequest');
const SecondFactorAttempt = require('./SecondFactorAttempt');
const MessageSecret = require('./MessageSecret');   // 채팅 비밀값 금고(2026-12-17)
const ApiToken = require('./ApiToken');
const WidgetToken = require('./WidgetToken');
const AgentClient = require('./AgentClient');
const AgentGrant = require('./AgentGrant');
const DiagnosisResponse = require('./DiagnosisResponse');
const FocusSession = require('./FocusSession');
const ScheduleBatch = require('./ScheduleBatch');

// ============================================
// 글로벌 toJSON override — createdAt/updatedAt → created_at/updated_at
// 모든 모델이 underscored:true + timestamps:true 라 instance attribute 는 camelCase
// 이지만 DB 컬럼·API 응답·프론트는 snake_case 일관 사용. 이 override 가 없으면
// `model.toJSON()` 결과에 `created_at: undefined` 가 박혀 프론트의 new Date()
// 가 Invalid Date 를 표시함. 단일 라인으로 모든 admin 라우트 일괄 해결.
// ============================================
const { Sequelize } = require('sequelize');
const _origToJSON = Sequelize.Model.prototype.toJSON;
// 응답에 절대 싣지 않는 칸 — 해시·일회용 토큰·평문으로 남은 결제 비밀값(2026-10-09 보안점검).
const SECRET_HASH_KEYS = new Set([
  'password_hash', 'share_password_hash', 'refresh_token_hash', 'prev_refresh_token_hash',
  'password_reset_token', 'email_verify_token', 'reset_token',
  // 아이폰 위젯 열쇠 해시(widget_tokens · 2026-12-08) — 내보내는 라우트는 없지만 생기면 여기서 막힌다
  'token_hash',
  // 브라우저 표식(login_devices · 2026-12-30) — 쿠키 pq_dev 의 값. 화면은 기기 행 id 만 쓴다
  'browser_id',
  // 2단계 인증(2027-01-01) — 누가 2단계를 안 켰는지도 공격자에게는 정보다. 본인 화면은 services/twoFactor.summary 가 따로 만든다
  'credential_id', 'public_key', 'code_hmac', 'two_factor_on_at',
  'portone_api_secret', 'portone_webhook_secret', 'popbill_secret_key',
  // 워크스페이스 참여 코드 — 알면 참여 신청을 낼 수 있는 열쇠. 읽는 문은 GET …/join-settings(대표) 하나(2026-11-06)
  'join_code',
  // 플랫폼 관리자 메모 — 고객 응답(GET /businesses/:id 는 행을 통째로 낸다)에 싣지 않는다. 관리자 화면은 직접 골라 담는다(2026-12-28)
  'admin_discount_note', 'admin_discount_set_by', 'billing_exempt_note', 'billing_exempt_set_by',
  // 파일 출처 열쇠(서명 완료 사본 'signed-post:<문서>:<회차 지문>') — 서버 내부 판정용. 문서 id·회차를 고객 응답에 싣지 않는다(2026-11-27 Fable 지적)
  'source_key',
  // 가입 나라·가입 출처(users) — 관리자 집계(GET /api/landing-visits/admin)가 SQL 로만 읽는다. 사람 응답(멤버 목록·프로필·/me)에
  //   싣지 않는다(2026-12-08 Fable 설계 판정 — 화면이 쓰는 곳 0).
  'signup_country', 'signup_source',
  // Cue 연결 프로그램 짝짓기 코드 해시(cue_agent_launchers · 2026-12-20) — token_hash 는 위에서 이미 막힌다
  'pair_code_hash',
]);
Sequelize.Model.prototype.toJSON = function () {
  const obj = _origToJSON.call(this);
  if (obj.createdAt !== undefined && obj.created_at === undefined) {
    obj.created_at = obj.createdAt;
    delete obj.createdAt;
  }
  if (obj.updatedAt !== undefined && obj.updated_at === undefined) {
    obj.updated_at = obj.updatedAt;
    delete obj.updatedAt;
  }
  // 보안: 암호화 시크릿 컬럼(*_enc)은 API 응답(JSON)에 절대 노출하지 않는다.
  //   대신 설정 여부만 boolean(*_set)으로 노출. 서버 내부의 복호화는 instance 속성 직접 접근이라 영향 없음.
  //   (stripe_secret_enc / stripe_webhook_secret_enc / access_key_enc / secret_key_enc …)
  //   auditService 의 SENSITIVE_KEYS `_enc` 마스킹과 동일 철학 — 단일 지점에서 전 모델 일괄 차단.
  for (const k of Object.keys(obj)) {
    if (k.endsWith('_enc')) {
      obj[k.slice(0, -4) + '_set'] = !!obj[k];
      delete obj[k];
    } else if (SECRET_HASH_KEYS.has(k) || k.endsWith('_otp_hash') || k.endsWith('_encrypted') || k.endsWith('_bidx') || k.endsWith('_token_hash')) {
      // 비밀번호·OTP 해시도 같은 자리에서 내린다 — 업무·일정은 행을 통째로 내보내는 곳이 많아
      //   공유 비밀번호 bcrypt 해시가 고객 화면·프로젝트 방송까지 갔다(2026-10-09 보안점검).
      //   해시는 서버 안에서 인스턴스 속성으로만 읽는다(이 함수는 응답 직렬화 전용).
      if (k === 'share_password_hash') obj.share_password_set = !!obj[k];
      delete obj[k];
    }
  }
  return obj;
};

// ============================================
// Associations
// ============================================

// Business
Business.belongsTo(User, { as: 'owner', foreignKey: 'owner_id' });
User.hasMany(Business, { as: 'ownedBusinesses', foreignKey: 'owner_id' });

// BusinessMember
BusinessMember.belongsTo(Business, { foreignKey: 'business_id' });
BusinessMember.belongsTo(User, { as: 'user', foreignKey: 'user_id' });
BusinessMember.belongsTo(User, { as: 'inviter', foreignKey: 'invited_by' });
Business.hasMany(BusinessMember, { as: 'members', foreignKey: 'business_id' });
User.hasMany(BusinessMember, { as: 'memberships', foreignKey: 'user_id' });

// ─── Q조직 D1 — 부서/팀 association ───
Business.hasMany(Department, { as: 'departments', foreignKey: 'business_id' });
Department.belongsTo(Business, { foreignKey: 'business_id' });
Department.belongsTo(User, { as: 'lead', foreignKey: 'lead_user_id' });
Department.hasMany(Team, { as: 'teams', foreignKey: 'department_id' });
Team.belongsTo(Department, { as: 'department', foreignKey: 'department_id' });
Team.belongsTo(User, { as: 'lead', foreignKey: 'lead_user_id' });
Department.hasMany(BusinessMember, { as: 'deptMembers', foreignKey: 'department_id' });
BusinessMember.belongsTo(Department, { as: 'department', foreignKey: 'department_id' });
BusinessMember.belongsTo(Team, { as: 'team', foreignKey: 'team_id' });

// Client
Client.belongsTo(Business, { foreignKey: 'business_id' });
Client.belongsTo(User, { as: 'user', foreignKey: 'user_id' });
Client.belongsTo(User, { as: 'inviter', foreignKey: 'invited_by' });
Business.hasMany(Client, { as: 'clients', foreignKey: 'business_id' });
User.hasMany(Client, { as: 'clientProfiles', foreignKey: 'user_id' });
// ClientSubscription (사업자→고객 정기 구독청구)
ClientSubscription.belongsTo(Business, { foreignKey: 'business_id' });
ClientSubscription.belongsTo(Client, { foreignKey: 'client_id' });
ClientSubscription.belongsTo(User, { as: 'creator', foreignKey: 'created_by' });
Client.hasMany(ClientSubscription, { as: 'subscriptions', foreignKey: 'client_id' });

// Conversation
Conversation.belongsTo(Business, { foreignKey: 'business_id' });
Conversation.belongsTo(Client, { foreignKey: 'client_id' });
Conversation.belongsTo(User, { as: 'archivedBy', foreignKey: 'archived_by_user_id' });
Business.hasMany(Conversation, { as: 'conversations', foreignKey: 'business_id' });
Client.hasMany(Conversation, { as: 'conversations', foreignKey: 'client_id' });

// ConversationParticipant
ConversationParticipant.belongsTo(Conversation, { foreignKey: 'conversation_id' });
ConversationParticipant.belongsTo(User, { foreignKey: 'user_id' });
Conversation.hasMany(ConversationParticipant, { as: 'participants', foreignKey: 'conversation_id' });
User.hasMany(ConversationParticipant, { as: 'participations', foreignKey: 'user_id' });

// Message
Message.belongsTo(Conversation, { foreignKey: 'conversation_id' });
Message.belongsTo(User, { as: 'sender', foreignKey: 'sender_id' });
Message.belongsTo(Task, { foreignKey: 'task_id' });
Conversation.hasMany(Message, { as: 'messages', foreignKey: 'conversation_id' });
User.hasMany(Message, { as: 'messages', foreignKey: 'sender_id' });

// MailSenderRule — 메일 발신자 분류 규칙 (워크스페이스 격리)
MailSenderRule.belongsTo(Business, { foreignKey: 'business_id', onDelete: 'CASCADE' });
Business.hasMany(MailSenderRule, { as: 'mailSenderRules', foreignKey: 'business_id' });

// MessageReaction (#138) — 메시지 이모지 리액션
MessageReaction.belongsTo(Message, { foreignKey: 'message_id', onDelete: 'CASCADE' });
Message.hasMany(MessageReaction, { as: 'reactions', foreignKey: 'message_id', onDelete: 'CASCADE' });
MessageReaction.belongsTo(User, { as: 'user', foreignKey: 'user_id', onDelete: 'CASCADE' });

// MessageAttachment
MessageAttachment.belongsTo(Message, { foreignKey: 'message_id' });
Message.hasMany(MessageAttachment, { as: 'attachments', foreignKey: 'message_id' });

// Task
Task.belongsTo(Business, { foreignKey: 'business_id' });
Task.belongsTo(Conversation, { foreignKey: 'conversation_id' });
Task.belongsTo(Message, { as: 'sourceMessage', foreignKey: 'source_message_id' });
Task.belongsTo(User, { as: 'assignee', foreignKey: 'assignee_id' });
Task.belongsTo(Client, { foreignKey: 'client_id' });
Task.belongsTo(User, { as: 'creator', foreignKey: 'created_by' });
Business.hasMany(Task, { as: 'tasks', foreignKey: 'business_id' });
Conversation.hasMany(Task, { as: 'tasks', foreignKey: 'conversation_id' });

// File
File.belongsTo(Business, { foreignKey: 'business_id' });
File.belongsTo(Project, { foreignKey: 'project_id' });
File.belongsTo(FileFolder, { as: 'folder', foreignKey: 'folder_id' });
File.belongsTo(Client, { foreignKey: 'client_id' });
File.belongsTo(User, { as: 'uploader', foreignKey: 'uploader_id' });
// 휴지통 — 누가 지웠는지 화면에 보여준다. 옛 행은 deleted_by 가 NULL 이라 null 로 온다.
File.belongsTo(User, { as: 'deleter', foreignKey: 'deleted_by' });
Business.hasMany(File, { as: 'files', foreignKey: 'business_id' });
Client.hasMany(File, { as: 'files', foreignKey: 'client_id' });

// FileFolder
FileFolder.belongsTo(Business, { foreignKey: 'business_id' });
FileFolder.belongsTo(Project, { foreignKey: 'project_id' });
FileFolder.belongsTo(FileFolder, { as: 'parent', foreignKey: 'parent_id' });
FileFolder.hasMany(FileFolder, { as: 'children', foreignKey: 'parent_id' });
FileFolder.belongsTo(User, { as: 'creator', foreignKey: 'created_by' });
FileFolder.hasMany(File, { as: 'files', foreignKey: 'folder_id' });
Project.hasMany(FileFolder, { as: 'fileFolders', foreignKey: 'project_id' });

// BusinessStorageUsage
BusinessStorageUsage.belongsTo(Business, { foreignKey: 'business_id' });
Business.hasOne(BusinessStorageUsage, { as: 'storageUsage', foreignKey: 'business_id' });

// BusinessCloudToken
BusinessCloudToken.belongsTo(Business, { foreignKey: 'business_id' });
BusinessCloudToken.belongsTo(User, { as: 'connector', foreignKey: 'connected_by' });
Business.hasMany(BusinessCloudToken, { as: 'cloudTokens', foreignKey: 'business_id' });

// QnoteUsage
QnoteUsage.belongsTo(Business, { foreignKey: 'business_id' });
Business.hasMany(QnoteUsage, { as: 'qnoteUsage', foreignKey: 'business_id' });

// QnoteUsageEvent (STT 과금 멱등 원장)
QnoteUsageEvent.belongsTo(Business, { foreignKey: 'business_id' });
Business.hasMany(QnoteUsageEvent, { as: 'qnoteUsageEvents', foreignKey: 'business_id' });

// BusinessPlanHistory
BusinessPlanHistory.belongsTo(Business, { foreignKey: 'business_id' });
BusinessPlanHistory.belongsTo(User, { as: 'changer', foreignKey: 'changed_by' });
Business.hasMany(BusinessPlanHistory, { as: 'planHistory', foreignKey: 'business_id' });

// Post + PostAttachment
Post.belongsTo(Business, { foreignKey: 'business_id' });
Post.belongsTo(Project, { foreignKey: 'project_id' });
Post.belongsTo(Conversation, { foreignKey: 'conversation_id' });
Post.belongsTo(User, { as: 'author', foreignKey: 'author_id' });
Post.belongsTo(User, { as: 'editor', foreignKey: 'editor_id' });
Business.hasMany(Post, { as: 'posts', foreignKey: 'business_id' });
Project.hasMany(Post, { as: 'posts', foreignKey: 'project_id' });
Conversation.hasMany(Post, { as: 'posts', foreignKey: 'conversation_id' });
PostAttachment.belongsTo(Post, { foreignKey: 'post_id', onDelete: 'CASCADE' });
PostAttachment.belongsTo(File, { as: 'file', foreignKey: 'file_id' });
Post.hasMany(PostAttachment, { as: 'attachments', foreignKey: 'post_id' });
// 문서 댓글 (2026-10-15, docs/DOC_COMMENTS_DESIGN.md)
Post.hasMany(PostComment, { as: 'comments', foreignKey: 'post_id' });
PostComment.belongsTo(Post, { foreignKey: 'post_id' });
PostComment.belongsTo(User, { as: 'author', foreignKey: 'user_id' });
// 문서 공동 편집자 (2026-10-23, docs/DOC_COEDITORS_DESIGN.md)
Post.hasMany(PostEditor, { as: 'coEditors', foreignKey: 'post_id' });
PostEditor.belongsTo(Post, { foreignKey: 'post_id' });
PostEditor.belongsTo(User, { as: 'user', foreignKey: 'user_id' });
// 문서 «청구 조건»(2026-10-23) — 서명이 끝나면 이대로 청구서 초안(services/contractBilling)
Post.hasOne(PostBillingTerms, { as: 'billingTerms', foreignKey: 'post_id' });
PostBillingTerms.belongsTo(Post, { foreignKey: 'post_id' });
// 내 명함 — 계정 소유(docs/BUSINESS_CARD_DESIGN.md)
NameCard.belongsTo(User, { as: 'owner', foreignKey: 'user_id' });
SavedNameCard.belongsTo(NameCard, { as: 'source', foreignKey: 'source_card_id' });
// 브랜드(docs/NAME_CARD_V2_DESIGN.md 6절) — 연결표만 관계로 둔다. 판정은 services/brands.js
NameCardBrand.belongsTo(Brand, { as: 'brand', foreignKey: 'brand_id' });
PostCategory.belongsTo(Business, { foreignKey: 'business_id' });
// 급여·계약 — 사람 1:N 계약 1:N 금액줄 N:1 항목
PayrollPerson.hasMany(EmploymentContract, { foreignKey: 'person_id', as: 'contracts' });
EmploymentContract.belongsTo(PayrollPerson, { foreignKey: 'person_id', as: 'person' });
EmploymentContract.hasMany(ContractPayLine, { foreignKey: 'contract_id', as: 'lines' });
ContractPayLine.belongsTo(EmploymentContract, { foreignKey: 'contract_id' });
ContractPayLine.belongsTo(PayItem, { foreignKey: 'pay_item_id', as: 'item' });
PayrollPerson.belongsTo(User, { foreignKey: 'user_id', as: 'user', constraints: false });
PayrollRun.hasMany(PayrollEntry, { foreignKey: 'run_id', as: 'entries' });
PayrollEntry.belongsTo(PayrollRun, { foreignKey: 'run_id', as: 'run' });
PayrollEntry.belongsTo(PayrollPerson, { foreignKey: 'person_id', as: 'person' });
PayrollEntry.hasMany(PayrollEntryLine, { foreignKey: 'entry_id', as: 'lines' });
PayrollEntryLine.belongsTo(PayrollEntry, { foreignKey: 'entry_id', as: 'entry' });
PayrollEntryLine.belongsTo(PayItem, { foreignKey: 'pay_item_id', as: 'item' });
PayrollRun.hasMany(PayrollStatusHistory, { foreignKey: 'run_id', as: 'history' });
PostCategory.belongsTo(Project, { foreignKey: 'project_id' });

// Invoice
Invoice.belongsTo(Business, { foreignKey: 'business_id' });
Invoice.belongsTo(Client, { foreignKey: 'client_id' });
Invoice.belongsTo(User, { as: 'creator', foreignKey: 'created_by' });
Invoice.belongsTo(Post, { as: 'sourcePost', foreignKey: 'source_post_id' });
Post.hasMany(Invoice, { as: 'invoicesFromSource', foreignKey: 'source_post_id' });
Business.hasMany(Invoice, { as: 'invoices', foreignKey: 'business_id' });
Client.hasMany(Invoice, { as: 'invoices', foreignKey: 'client_id' });

// InvoiceItem
InvoiceItem.belongsTo(Invoice, { foreignKey: 'invoice_id' });
Invoice.hasMany(InvoiceItem, { as: 'items', foreignKey: 'invoice_id' });

// AuditLog
AuditLog.belongsTo(User, { foreignKey: 'user_id' });
AuditLog.belongsTo(Business, { foreignKey: 'business_id' });

// ─── Cue 전용 관계 ───
Business.belongsTo(User, { as: 'cueUser', foreignKey: 'cue_user_id' });

// Message 확장 관계
Message.belongsTo(Invoice, { foreignKey: 'invoice_id' });

// Client 담당 멤버
Client.belongsTo(User, { as: 'assignedMember', foreignKey: 'assigned_member_id' });

// Q sale — 단계 이력 · 상담 원장 (FK 제약은 두지 않는다: 이력은 고객 삭제 뒤에도 감사용으로 남는다)
ClientStageHistory.belongsTo(Client, { foreignKey: 'client_id', constraints: false });
ClientStageHistory.belongsTo(User, { as: 'changer', foreignKey: 'changed_by', constraints: false });
Client.hasMany(ClientStageHistory, { as: 'stageHistory', foreignKey: 'client_id', constraints: false });
ClientInteraction.belongsTo(Client, { foreignKey: 'client_id', constraints: false });
ClientInteraction.belongsTo(User, { as: 'creator', foreignKey: 'created_by', constraints: false });
Client.hasMany(ClientInteraction, { as: 'interactions', foreignKey: 'client_id', constraints: false });
// 고객 담당자(추가 담당자 주소록 — docs/NAME_CARD_V3_STRATEGY.md 9절 결정 2). 읽고 쓰는 문은 services/clientContacts.js
Client.hasMany(ClientContact, { as: 'contacts', foreignKey: 'client_id' });
ClientContact.belongsTo(Client, { as: 'client', foreignKey: 'client_id' });

// KbDocument
KbDocument.belongsTo(Business, { foreignKey: 'business_id' });
KbDocument.belongsTo(User, { as: 'uploader', foreignKey: 'uploaded_by' });
KbDocument.belongsTo(Project, { foreignKey: 'project_id' });
KbDocument.belongsTo(Client, { foreignKey: 'client_id' });
Business.hasMany(KbDocument, { as: 'kbDocuments', foreignKey: 'business_id' });

// KbCategory — N+64 (Q info 카테고리 마스터)
KbCategory.belongsTo(Business, { foreignKey: 'business_id', onDelete: 'CASCADE' });
Business.hasMany(KbCategory, { as: 'kbCategories', foreignKey: 'business_id' });

// KbChunk
KbChunk.belongsTo(KbDocument, { foreignKey: 'kb_document_id', onDelete: 'CASCADE' });
KbChunk.belongsTo(Business, { foreignKey: 'business_id' });
KbDocument.hasMany(KbChunk, { as: 'chunks', foreignKey: 'kb_document_id', onDelete: 'CASCADE' });
Business.hasMany(KbChunk, { as: 'kbChunks', foreignKey: 'business_id' });

// KbPinnedFaq
KbPinnedFaq.belongsTo(Business, { foreignKey: 'business_id' });
KbPinnedFaq.belongsTo(User, { as: 'creator', foreignKey: 'created_by' });
Business.hasMany(KbPinnedFaq, { as: 'kbPinnedFaqs', foreignKey: 'business_id' });

// CueThread / CueTurn — 본인만 보는 Cue·도움말 대화 기록(docs/CUE_HISTORY_SYNC_DESIGN.md)
CueThread.hasMany(CueTurn, { as: 'turns', foreignKey: 'thread_id', onDelete: 'CASCADE' });
CueTurn.belongsTo(CueThread, { foreignKey: 'thread_id' });

// CueUsage
CueUsage.belongsTo(Business, { foreignKey: 'business_id' });
Business.hasMany(CueUsage, { as: 'cueUsage', foreignKey: 'business_id' });

// Project
Project.belongsTo(Business, { foreignKey: 'business_id' });
Project.belongsTo(User, { as: 'owner', foreignKey: 'owner_user_id' });
Project.belongsTo(User, { as: 'defaultAssignee', foreignKey: 'default_assignee_user_id' });
Business.hasMany(Project, { as: 'projects', foreignKey: 'business_id' });

ProjectMember.belongsTo(Project, { foreignKey: 'project_id', onDelete: 'CASCADE' });
ProjectMember.belongsTo(User, { foreignKey: 'user_id' });
Project.hasMany(ProjectMember, { as: 'projectMembers', foreignKey: 'project_id' });

ProjectClient.belongsTo(Project, { foreignKey: 'project_id', onDelete: 'CASCADE' });
ProjectClient.belongsTo(Client, { foreignKey: 'client_id' });
ProjectClient.belongsTo(User, { as: 'contactUser', foreignKey: 'contact_user_id' });
Project.hasMany(ProjectClient, { as: 'projectClients', foreignKey: 'project_id' });

// ProjectPinnedDoc — 프로젝트 상세에 사람이 올려둔 문서 탭 (2026-09-07, localStorage → 서버)
ProjectPinnedDoc.belongsTo(Project, { foreignKey: 'project_id', onDelete: 'CASCADE' });
ProjectPinnedDoc.belongsTo(User, { foreignKey: 'user_id', onDelete: 'CASCADE' });
ProjectPinnedDoc.belongsTo(Post, { as: 'post', foreignKey: 'post_id', onDelete: 'CASCADE' });
// ProjectRef — 문서·파일을 다른 프로젝트에도 «연결»(소속은 그대로, 2026-10-27 docs/PROJECT_REFS_DESIGN.md)
ProjectRef.belongsTo(Project, { foreignKey: 'project_id', onDelete: 'CASCADE' });
//   소속을 옮기면 새 소속 프로젝트로 걸려 있던 연결은 지운다 — 같은 항목이 «소속» 과 «연결됨» 으로 두 번 서지 않게.
//   옮기는 문(문서 PUT·공개 범위·파일 이동·AI move_document_to_project)이 모두 인스턴스 update 라 훅 한 곳이 다 받는다.
//   (읽을 때도 소속 = 대상 프로젝트인 행은 빼므로, 훅이 빠지는 문이 생겨도 중복은 화면에 안 선다.)
for (const [M, type] of [[Post, 'post'], [File, 'file'], [KbDocument, 'kb']]) {
  M.addHook('afterUpdate', (row, opts) => {
    if (!row.changed || !row.changed('project_id') || !row.project_id) return null;
    return ProjectRef.destroy({
      where: { project_id: row.project_id, entity_type: type, entity_id: row.id },
      transaction: opts && opts.transaction,
    });
  });
}

// ProjectStage — 거래 시퀀스 (Phase D+1)
ProjectStage.belongsTo(Project, { foreignKey: 'project_id', onDelete: 'CASCADE' });
Project.hasMany(ProjectStage, { as: 'stages', foreignKey: 'project_id' });

// ProjectWorkstream — D3 #65 캔버스 핵심 추진과제. task 가 워크스트림에 귀속.
ProjectWorkstream.belongsTo(Project, { foreignKey: 'project_id', onDelete: 'CASCADE' });
ProjectWorkstream.belongsTo(User, { as: 'creator', foreignKey: 'created_by' });
Project.hasMany(ProjectWorkstream, { as: 'workstreams', foreignKey: 'project_id' });
ProjectWorkstream.hasMany(Task, { as: 'tasks', foreignKey: 'workstream_id' });
Task.belongsTo(ProjectWorkstream, { as: 'workstream', foreignKey: 'workstream_id' });

// ProjectLink — R1 관련 프로젝트 (양방향). a/b 양쪽 Project 조인.
ProjectLink.belongsTo(Project, { as: 'projectA', foreignKey: 'project_a_id', onDelete: 'CASCADE' });
ProjectLink.belongsTo(Project, { as: 'projectB', foreignKey: 'project_b_id', onDelete: 'CASCADE' });

// ProjectNote / ProjectIssue / TaskCandidate
ProjectNote.belongsTo(Project, { foreignKey: 'project_id', onDelete: 'CASCADE' });
ProjectNote.belongsTo(User, { as: 'author', foreignKey: 'author_user_id' });
Project.hasMany(ProjectNote, { as: 'notes', foreignKey: 'project_id' });

ProjectIssue.belongsTo(Project, { foreignKey: 'project_id', onDelete: 'CASCADE' });
ProjectHistoryEntry.belongsTo(Project, { foreignKey: 'project_id', onDelete: 'CASCADE' });
ProjectHistoryEntry.belongsTo(User, { as: 'author', foreignKey: 'created_by' });
HistoryOverride.belongsTo(User, { as: 'editor', foreignKey: 'edited_by', constraints: false });
ProjectIssue.belongsTo(User, { as: 'author', foreignKey: 'author_user_id' });
Project.hasMany(ProjectIssue, { as: 'issues', foreignKey: 'project_id' });

TaskCandidate.belongsTo(Project, { foreignKey: 'project_id', onDelete: 'CASCADE' });
TaskCandidate.belongsTo(Conversation, { foreignKey: 'conversation_id' });
// #235 — 메일에서 뽑은 후보. 전역 인박스가 이 연관으로 스레드 제목·상태를 읽는다.
//   (없으면 include 가 런타임에 던진다 — 문법 검사로는 안 잡힌다)
TaskCandidate.belongsTo(EmailThread, { foreignKey: 'email_thread_id' });
TaskCandidate.belongsTo(User, { as: 'guessedAssignee', foreignKey: 'guessed_assignee_user_id' });
Project.hasMany(TaskCandidate, { as: 'taskCandidates', foreignKey: 'project_id' });

// Project ↔ Conversation
Conversation.belongsTo(Project, { foreignKey: 'project_id' });
Project.hasMany(Conversation, { as: 'conversations', foreignKey: 'project_id' });

// Project ↔ Task
Task.belongsTo(Project, { foreignKey: 'project_id' });
Project.hasMany(Task, { as: 'tasks', foreignKey: 'project_id' });

// Task 확장 — 요청자
Task.belongsTo(User, { as: 'requester', foreignKey: 'request_by_user_id' });

// TaskReviewer (멀티 컨펌자)
TaskReviewer.belongsTo(Task, { foreignKey: 'task_id', onDelete: 'CASCADE' });
TaskReviewer.belongsTo(User, { as: 'user', foreignKey: 'user_id' });
Task.hasMany(TaskReviewer, { as: 'reviewers', foreignKey: 'task_id' });
// TaskWatcher (참조자 — 상태 없음, 2026-10-27)
TaskWatcher.belongsTo(Task, { foreignKey: 'task_id', onDelete: 'CASCADE' });
TaskWatcher.belongsTo(User, { as: 'user', foreignKey: 'user_id' });
Task.hasMany(TaskWatcher, { as: 'watchers', foreignKey: 'task_id' });

// TaskUserHours (역할별 시간) — task당 (담당자/요청자/컨펌자 N) 각자의 예측·실제 시간
TaskUserHours.belongsTo(Task, { foreignKey: 'task_id', onDelete: 'CASCADE' });
TaskUserHours.belongsTo(User, { as: 'user', foreignKey: 'user_id' });
Task.hasMany(TaskUserHours, { as: 'userHours', foreignKey: 'task_id' });

// TaskEstimation (예측시간 이력 — AI 추천 + 사용자 확정)
TaskEstimation.belongsTo(Task, { foreignKey: 'task_id', onDelete: 'CASCADE' });
TaskEstimation.belongsTo(User, { as: 'createdBy', foreignKey: 'created_by_user_id' });
Task.hasMany(TaskEstimation, { as: 'estimations', foreignKey: 'task_id' });

// TaskTemplate / TaskTemplateItem (사이클 N+1 — 업무 템플릿)
TaskTemplate.belongsTo(Business, { foreignKey: 'business_id' });
TaskTemplate.belongsTo(User, { as: 'creator', foreignKey: 'created_by' });
TaskTemplate.hasMany(TaskTemplateItem, { as: 'items', foreignKey: 'template_id', onDelete: 'CASCADE' });
TaskTemplateItem.belongsTo(TaskTemplate, { as: 'template', foreignKey: 'template_id' });

// PushSubscription (Web Push — 사이클 J)
PushSubscription.belongsTo(User, { foreignKey: 'user_id' });
PushSubscription.belongsTo(Business, { foreignKey: 'business_id' });

// PushLog — admin 모니터링용 (사이클 N+3)
PushLog.belongsTo(User, { foreignKey: 'user_id', as: 'user' });

// 근태·휴가 (#208·#285)
AttendanceDay.belongsTo(Business, { foreignKey: 'business_id' });
AttendanceDay.belongsTo(User, { foreignKey: 'user_id' });
AttendanceDay.hasMany(AttendanceEvent, { as: 'events', foreignKey: 'attendance_day_id' });
AttendanceEvent.belongsTo(AttendanceDay, { as: 'day', foreignKey: 'attendance_day_id', onDelete: 'CASCADE' });
AttendanceEvent.belongsTo(User, { as: 'actor', foreignKey: 'actor_user_id' });
LeaveGrant.belongsTo(Business, { foreignKey: 'business_id' });
LeaveGrant.belongsTo(User, { foreignKey: 'user_id' });
LeaveGrant.belongsTo(User, { as: 'granter', foreignKey: 'granted_by' });
LeaveType.belongsTo(Business, { foreignKey: 'business_id' });
LeaveGrant.belongsTo(LeaveType, { as: 'type', foreignKey: 'leave_type_id' });
LeaveRequest.belongsTo(LeaveType, { as: 'type', foreignKey: 'leave_type_id' });
LeaveRequest.belongsTo(Business, { foreignKey: 'business_id' });
WorkspaceHoliday.belongsTo(Business, { foreignKey: 'business_id' });
ApprovalApprover.belongsTo(Business, { foreignKey: 'business_id' });
ApprovalApprover.belongsTo(User, { as: 'user', foreignKey: 'user_id' });
LeaveRequest.belongsTo(User, { foreignKey: 'user_id' });
LeaveRequest.belongsTo(User, { as: 'decider', foreignKey: 'decided_by' });

// TaskDeliverableVersion (#271·#307) — 회차별 결과물 박제
TaskDeliverableVersion.belongsTo(Task, { foreignKey: 'task_id', onDelete: 'CASCADE' });
Task.hasMany(TaskDeliverableVersion, { as: 'deliverableVersions', foreignKey: 'task_id' });
TaskDeliverableVersion.belongsTo(User, { as: 'submitter', foreignKey: 'submitted_by' });

// TaskStatusHistory
TaskStatusHistory.belongsTo(Task, { foreignKey: 'task_id', onDelete: 'CASCADE' });
TaskStatusHistory.belongsTo(User, { as: 'actor', foreignKey: 'actor_user_id' });
TaskStatusHistory.belongsTo(User, { as: 'target', foreignKey: 'target_user_id' });
Task.hasMany(TaskStatusHistory, { as: 'history', foreignKey: 'task_id' });
// (2026-07-31 — actual_hours 재계산 afterCreate 훅 삭제. status 경과시간 누적을 폐기해 근거가 사라졌고,
//  이 훅 자체가 지뢰였다: hold/resume/review_submit/completed 는 tasks 행 X-lock 을 쥔 트랜잭션 안에서
//  history 를 create 하는데, 훅이 그 밖의 커넥션으로 같은 행을 UPDATE 하러 들어가 락 대기가 걸렸다.
//  잔여 갱신 경로는 services/focusSync.js 와 routes/focus.js 가 전담한다.)

// TaskAttachment
TaskAttachment.belongsTo(Task, { foreignKey: 'task_id', onDelete: 'CASCADE' });
TaskAttachment.belongsTo(TaskComment, { foreignKey: 'comment_id', onDelete: 'CASCADE' });
TaskAttachment.belongsTo(User, { as: 'uploader', foreignKey: 'uploaded_by' });
Task.hasMany(TaskAttachment, { as: 'attachments', foreignKey: 'task_id' });
TaskComment.hasMany(TaskAttachment, { as: 'attachments', foreignKey: 'comment_id' });

// TaskLink (관련 업무 양방향 링크)
TaskLink.belongsTo(Task, { as: 'taskA', foreignKey: 'task_a_id', onDelete: 'CASCADE' });
TaskLink.belongsTo(Task, { as: 'taskB', foreignKey: 'task_b_id', onDelete: 'CASCADE' });
TaskLink.belongsTo(User, { as: 'creator', foreignKey: 'created_by' });
// TaskBatonLink (이어지는 업무 «앞 → 다음» — docs/TASK_BATON_DESIGN.md)
TaskBatonLink.belongsTo(Task, { as: 'prevTask', foreignKey: 'prev_task_id', onDelete: 'CASCADE' });
TaskBatonLink.belongsTo(Task, { as: 'nextTask', foreignKey: 'next_task_id', onDelete: 'CASCADE' });

// TaskActionItem (업무 «결과물 액션» — docs/TASK_ACTIONS_DESIGN.md)
TaskActionItem.belongsTo(Task, { foreignKey: 'task_id', onDelete: 'CASCADE' });
Task.hasMany(TaskActionItem, { as: 'actionItems', foreignKey: 'task_id' });

// TaskTag / TaskTagLink (#250 ③청크 — 업무 태그 M:N)
//   ★ belongsToMany 를 **선언하지 않는다**. 선언해 두면 다음 사람이 all-tasks(pagination 라우트)에
//     include 로 끼워 넣어 findAndCountAll 의 count 를 조인 행 수로 오염시킨다.
//     조회는 routes/task_tags.js `attachTagsTo()` 의 배치 2차 쿼리 하나로만 한다.
TaskTagLink.belongsTo(Task, { foreignKey: 'task_id', onDelete: 'CASCADE' });
TaskTagLink.belongsTo(TaskTag, { as: 'tag', foreignKey: 'tag_id', onDelete: 'CASCADE' });
TaskTag.hasMany(TaskTagLink, { as: 'links', foreignKey: 'tag_id', onDelete: 'CASCADE' });
TaskTag.belongsTo(User, { as: 'creator', foreignKey: 'created_by' });

// TaskOutputKind / TaskOutputKindLink (업무 «산출물» — docs/TASK_DELIVERABLES_DESIGN.md). belongsToMany 선언 안 함(태그와 같은 이유).
TaskOutputKindLink.belongsTo(Task, { foreignKey: 'task_id', onDelete: 'CASCADE' });
TaskOutputKindLink.belongsTo(TaskOutputKind, { as: 'kind', foreignKey: 'output_kind_id', onDelete: 'CASCADE' });
TaskOutputKind.hasMany(TaskOutputKindLink, { as: 'links', foreignKey: 'output_kind_id', onDelete: 'CASCADE' });

// MemberRole — 역할 사전(docs/MEMBER_ROLES_DESIGN.md). 새 워크스페이스는 만들 때 공통 기본 세트를 받는다.
//   ★ 생성 문이 셋(가입·두 번째 워크스페이스·OAuth)이라 훅 한 곳에서 시드한다. 같은 트랜잭션에 묶는다.
MemberRole.belongsTo(Business, { foreignKey: 'business_id', onDelete: 'CASCADE' });
// 세팅 초안 — 워크스페이스가 지워지면 같이 지운다(설정 기록일 뿐)
WorkspaceSetupRun.belongsTo(Business, { foreignKey: 'business_id', onDelete: 'CASCADE' });
WorkspaceSetupItem.belongsTo(WorkspaceSetupRun, { foreignKey: 'run_id', as: 'run', onDelete: 'CASCADE' });
WorkspaceSetupRun.hasMany(WorkspaceSetupItem, { foreignKey: 'run_id', as: 'items' });
WorkspaceTemplatePick.belongsTo(Business, { foreignKey: 'business_id', onDelete: 'CASCADE' });
// 워크스페이스 참여 신청(docs/SIGNUP_START_JOIN_DESIGN.md §5)
WorkspaceJoinRequest.belongsTo(Business, { foreignKey: 'business_id', onDelete: 'CASCADE' });
WorkspaceJoinRequest.belongsTo(User, { foreignKey: 'user_id', as: 'requester', onDelete: 'CASCADE' });
Business.addHook('afterCreate', 'seedMemberRoles', async (biz, options) => {
  await require('../services/memberRoles').seedDefaults(biz.id, {
    lang: biz.default_language, userId: biz.owner_id || null, transaction: options?.transaction,
  });
});
// 브랜드 — 새 워크스페이스는 만들 때 기본 브랜드 1행(옛 brand_* 칸에서). 정본은 brands, 옛 칸은 사본(docs/NAME_CARD_V2_DESIGN.md 결정 2)
Business.addHook('afterCreate', 'seedDefaultBrand', async (biz, options) => {
  await require('../services/brands').seedDefaultBrand(biz, { transaction: options?.transaction });
});

// FeedbackItem (P6 — 사용자 → 운영팀 피드백)
FeedbackItem.belongsTo(User, { as: 'user', foreignKey: 'user_id' });
FeedbackItem.belongsTo(User, { as: 'responder', foreignKey: 'responded_by' });
// #70 — 추가 문의 스레드 (self-FK, 1단계)
// DevStatusReport — 배포별 개발 현황(platform_admin 전용). business_id 없는 플랫폼 공통 테이블.
DevStatusReport.belongsTo(User, { as: 'author', foreignKey: 'author_id', onDelete: 'SET NULL' });

FeedbackItem.belongsTo(FeedbackItem, { as: 'parent', foreignKey: 'parent_id' });
FeedbackItem.hasMany(FeedbackItem, { as: 'replies', foreignKey: 'parent_id' });
// 보낸 답 기록(2026-12-15) — 답을 덮어쓰지 않는다. 쓰는 문 services/feedbackRespond 하나.
FeedbackItem.hasMany(FeedbackReply, { as: 'responses', foreignKey: 'feedback_item_id' });
FeedbackReply.belongsTo(FeedbackItem, { as: 'item', foreignKey: 'feedback_item_id' });
FeedbackReply.belongsTo(User, { as: 'sender', foreignKey: 'sent_by' });

// #63 Phase 3 — 자료 이동/내보내기 비동기 작업
ExportJob.belongsTo(User, { as: 'user', foreignKey: 'user_id' });
ExportJob.belongsTo(Business, { as: 'business', foreignKey: 'business_id' });
ExportJob.belongsTo(Business, { as: 'targetBusiness', foreignKey: 'target_business_id' });

EmailAccount.hasMany(EmailAccountAlias, { foreignKey: 'account_id', as: 'aliases', onDelete: 'CASCADE' });
EmailAccountAlias.belongsTo(EmailAccount, { foreignKey: 'account_id', as: 'account' });
EmailAccount.hasMany(EmailAccountNotifyPref, { foreignKey: 'email_account_id', as: 'notifyPrefs', onDelete: 'CASCADE' });
EmailAccount.hasMany(EmailAccountViewer, { foreignKey: 'email_account_id', as: 'viewers', onDelete: 'CASCADE' });
EmailAccount.hasMany(EmailAccountFolder, { foreignKey: 'account_id', as: 'extraFolders', onDelete: 'CASCADE' });
EmailAccountFolder.belongsTo(EmailAccount, { foreignKey: 'account_id', as: 'account' });

// ─── 업무 사건 기록(work_events) — 업무·후보 원본 행이 생기고 바뀔 때 같은 트랜잭션(저장점)에서 (Phase 2 ①) ───
//   길마다 부르지 않고 모델 훅 한 곳 — 화면·Cue·외부 AI·자동 작업 어느 길로 만들어도 빠지지 않게. services/workEvents.
require('../services/workEvents').registerHooks({ Task, TaskStatusHistory, TaskCandidate });
// 이어지는 업무(바통) — 상태가 바뀐 저장을 모델 훅 한 곳에서 잡는다(길마다 부르지 않는다). docs/TASK_BATON_DESIGN.md §4-3
require('../services/taskBaton/hooks').register({ Task });

module.exports = {
  ReferralCode, Referral, SignupSurvey,
  WorkspaceSetupRun, WorkspaceSetupItem, WorkspaceTemplatePick,
  WorkEvent,
  PayrollPerson, EmploymentContract, PayItem, ContractPayLine,
  PayrollRun, PayrollEntry, PayrollEntryLine, PayrollStatusHistory,
  LandingVisit, LandingVisitor,
  SignupAttribution, LeadAttribution, LandingAdVisit, LandingAdVisitor, AdCampaign, AdSpend, AdKeyword, AdKeywordStat, LandingAdEvent,
  SocialAccount, SocialPost, SocialPostLog, SocialDraftSet, MachineKey, ContentRun, ContentPlan,
  VideoProject, VideoVersion, VideoJob, VideoSetting, MarketingVideo,
  ProjectHistoryEntry,
  HistoryOverride,
  ProviderCredit,
  AttendanceDay, AttendanceEvent, AttendanceFixRequest, AttendanceActivity, AttendanceSchedule, AttendanceException, AttendanceOfficeNetwork, AttendanceOfficeSighting, AttendanceOfficeDismissal, LeaveGrant, LeaveRequest, LeaveType, WorkspaceHoliday, ApprovalApprover,
  TaskDeliverableVersion,
  EmailAccountAlias,
  EmailAccountNotifyPref,
  EmailAccountViewer, MailServerBlock,
  EmailDomainRule,
  MessageReaction,
  MailSenderRule,
  User,
  Business,
  BusinessMember,
  Department,
  Team,
  KbShareBundle,
  Client,
  Conversation,
  ConversationParticipant,
  Message,
  MessageAttachment,
  Task,
  File,
  Invoice,
  ClientSubscription,
  ClientStageHistory,
  ClientInteraction,
  InvoiceItem,
  InvoiceNumberCounter,
  AuditLog,
  KbDocument,
  KbChunk,
  KbPinnedFaq,
  KbCategory,
  CueUsage,
  CueThread,
  CueTurn,
  Project,
  ProjectMember,
  ProjectClient,
  ProjectNote,
  ProjectIssue,
  TaskCandidate,
  TaskComment,
  TaskDailyProgress,
  TaskReviewer,
  TaskWatcher,
  TaskUserHours,
  TaskEstimation,
  TaskTemplate,
  TaskTemplateItem,
  PushSubscription,
  PushLog,
  TaskStatusHistory,
  TaskAttachment,
  TaskLink,
  TaskBatonLink,
  TaskBatonState,
  TaskActionItem,
  TaskUserOrder,
  TaskTag,
  TaskTagLink,
  TaskOutputKind,
  TaskOutputKindLink,
  MemberRole,
  WorkspaceJoinRequest,
  ProjectStatusOption,
  ProjectStage,
  ProjectPinnedDoc,
  ProjectRef,
  UserEntityPref,
  ProjectWorkstream,
  ProjectLink,
  ProjectProcessColumn,
  ProjectProcessPart,
  CalendarEvent,
  CalendarCategory,
  CalendarEventAttendee,
  CalendarEventAttachment,
  InvoiceAttachment,
  AccessRequest,
  IntakeCase,
  FileFolder,
  BusinessStorageUsage,
  OpsCapacityLog,
  GdriveSyncLog,
  BusinessCloudToken,
  QnoteUsage,
  QnoteUsageEvent,
  BusinessPlanHistory,
  Post,
  PostComment,
  PostEditor,
  PostBillingTerms,
  NameCard, SavedNameCard, Brand, NameCardBrand, ClientContact,
  PostAttachment,
  PostCategory,
  // Q Bill Phase 0
  Quote,
  QuoteItem,
  InvoicePayment,
  InvoiceInstallment,
  Subscription,
  Payment,
  BillEvent,
  OverheadItem,
  ProjectExpense,
  Expense,
  Report,
  ReportShare,
  // 플랫폼 문의
  ContactInquiry,
  ContactInquiryReply,
  NotificationPref,
  NotificationWorkHours,
  Notification,
  MessengerContact,
  MessengerSetting,
  MessengerLog,
  MessengerVerifyLog,
  MessengerCreditBalance,
  MessengerCreditLedger,
  EmailLog,
  PlatformSetting,
  // OAuth Connections (N+70)
  OauthConnection,
  // External Connections Phase 1 (2026-05-26)
  ExternalConnection,
  WorkspaceStorageConfig,
  // Q위키 (Q Wiki)
  HelpCategory,
  HelpArticle,
  HelpQuestionLog,
  SupportRoom,
  CueQuestionTopic,
  CueQuestionRaw,
  CueKnowledge,
  CueCorrection,
  // Q Mail (Phase 9 M1)
  EmailAccount,
  EmailThread,
  EmailMessage,
  EmailAttachment,
  EmailThreadParticipant,
  EmailDraft,
  EmailFaqSuggestion,
  EmailAccountFolder,
  MailAutoAck,
  ...AutoMail,
  DailyBriefSend,
  WorkCheckSnapshot, OnboardingEvent, ImportJob, ImportItem, TaskSource, TaskPendingAssign,
  // Q docs
  DocumentTemplate,
  Document,
  DocumentRevision,
  PostRevision,
  DocumentShare,
  SignatureRequest,
  GuestLink,
  WorkspaceInquiry,
  // Q record
  QRecord,
  QRecordRow,
  SurveyIssue,
  SurveyRecipient,
  ClientNotice,
  ClientNoticeRecipient,
  ClientNoticeOptout,
  PostClient,
  LinkSuggestDismissal,
  SurveyRule,
  QRecordAudit,
  // P6 — 사용자 피드백
  FeedbackItem,
  FeedbackReply,
  DevStatusReport,
  ExportJob,
  // 주간 보고
  WeeklyReview,
  WeeklyReviewSetting,
  BusinessWeeklyReport,
  ReportUnit,
  BusinessMemberPermission,
  ProjectStatusHistory,
  CalendarEventGcalLink,
  InvoiceStatusHistory,
  ReceiptCorrection,
  TaxInvoiceExport,
  RefreshToken,
  EphemeralToken,
  LoginCode,
  LoginDevice,
  AccountSecurityToken,
  StepUpAttempt,
  UserPasskey,
  UserTotp,
  MindWeatherEntry,
  MindWeatherPref,
  MindWeatherWorkspace,
  CityWeatherDay,
  UserRecoveryCode,
  UserBackupEmail,
  AccountRecoveryRequest,
  SecondFactorAttempt,
  MessageSecret,
  ApiToken,
  WidgetToken,
  AgentClient,
  AgentGrant,
  DiagnosisResponse,
  FocusSession,
  ScheduleBatch,
};

// Q record associations
QRecord.belongsTo(Business, { foreignKey: 'business_id' });
QRecord.belongsTo(Project, { foreignKey: 'project_id' });
QRecord.belongsTo(User, { as: 'creator', foreignKey: 'created_by' });
QRecord.hasMany(QRecordRow, { as: 'rows', foreignKey: 'q_record_id', onDelete: 'CASCADE' });
SurveyIssue.belongsTo(QRecord, { foreignKey: 'q_record_id' });
SurveyIssue.hasMany(SurveyRecipient, { as: 'recipients', foreignKey: 'issue_id' });
SurveyRecipient.belongsTo(SurveyIssue, { as: 'issue', foreignKey: 'issue_id' });
ClientNotice.hasMany(ClientNoticeRecipient, { as: 'recipients', foreignKey: 'notice_id' });
ClientNoticeRecipient.belongsTo(ClientNotice, { as: 'notice', foreignKey: 'notice_id' });
SurveyRule.belongsTo(QRecord, { foreignKey: 'q_record_id' });
// Post (kind='table') ↔ QRecord 1:1
Post.belongsTo(QRecord, { as: 'qrecord', foreignKey: 'q_record_id' });
QRecord.hasOne(Post, { as: 'post', foreignKey: 'q_record_id' });
QRecordRow.belongsTo(QRecord, { foreignKey: 'q_record_id' });
QRecordRow.belongsTo(User, { as: 'creator', foreignKey: 'created_by' });
QRecordRow.belongsTo(User, { as: 'editor', foreignKey: 'updated_by' });
QRecordAudit.belongsTo(QRecord, { foreignKey: 'q_record_id' });
QRecordAudit.belongsTo(QRecordRow, { foreignKey: 'q_record_row_id' });
QRecordAudit.belongsTo(User, { foreignKey: 'user_id' });

// Q docs associations
DocumentTemplate.belongsTo(Business, { foreignKey: 'business_id' });
DocumentTemplate.belongsTo(User, { as: 'creator', foreignKey: 'created_by' });
Business.hasMany(DocumentTemplate, { as: 'documentTemplates', foreignKey: 'business_id' });

Document.belongsTo(Business, { foreignKey: 'business_id' });
Document.belongsTo(DocumentTemplate, { foreignKey: 'template_id' });
Document.belongsTo(Client, { foreignKey: 'client_id' });
Document.belongsTo(Project, { foreignKey: 'project_id' });
Document.belongsTo(Conversation, { foreignKey: 'conversation_id' });
Document.belongsTo(Quote, { foreignKey: 'quote_id' });
Document.belongsTo(Invoice, { foreignKey: 'invoice_id' });
Document.belongsTo(User, { as: 'creator', foreignKey: 'created_by' });
Document.belongsTo(User, { as: 'updater', foreignKey: 'updated_by' });
Document.hasMany(DocumentRevision, { as: 'revisions', foreignKey: 'document_id', onDelete: 'CASCADE' });
// 포스트 버전 기록 — 글이 지워지면 이력도 함께 사라진다(보존할 이유가 없다).
Post.hasMany(PostRevision, { as: 'revisions', foreignKey: 'post_id', onDelete: 'CASCADE' });
PostRevision.belongsTo(Post, { foreignKey: 'post_id' });
PostRevision.belongsTo(User, { as: 'editor', foreignKey: 'editor_user_id' });
Document.hasMany(DocumentShare, { as: 'shares', foreignKey: 'document_id', onDelete: 'CASCADE' });
Business.hasMany(Document, { as: 'documents', foreignKey: 'business_id' });
Quote.hasOne(Document, { as: 'document', foreignKey: 'quote_id' });
Invoice.hasOne(Document, { as: 'document', foreignKey: 'invoice_id' });

DocumentRevision.belongsTo(Document, { foreignKey: 'document_id' });
DocumentRevision.belongsTo(User, { as: 'changer', foreignKey: 'changed_by' });
DocumentShare.belongsTo(Document, { foreignKey: 'document_id' });
DocumentShare.belongsTo(User, { as: 'sharer', foreignKey: 'shared_by' });

// SignatureRequest — polymorphic (entity_type='post'|'document', entity_id)
SignatureRequest.belongsTo(Business, { foreignKey: 'business_id' });
SignatureRequest.belongsTo(User, { as: 'requester', foreignKey: 'requester_user_id' });
Business.hasMany(SignatureRequest, { as: 'signatureRequests', foreignKey: 'business_id' });

// CalendarEvent
CalendarEvent.belongsTo(Business, { foreignKey: 'business_id' });
CalendarCategory.belongsTo(Business, { foreignKey: 'business_id' });
CalendarEvent.belongsTo(Project, { foreignKey: 'project_id' });
CalendarEvent.belongsTo(User, { as: 'creator', foreignKey: 'created_by' });
Business.hasMany(CalendarEvent, { as: 'calendarEvents', foreignKey: 'business_id' });
Project.hasMany(CalendarEvent, { as: 'calendarEvents', foreignKey: 'project_id' });

CalendarEventAttendee.belongsTo(CalendarEvent, { foreignKey: 'event_id', onDelete: 'CASCADE' });
CalendarEventAttendee.belongsTo(User, { as: 'user', foreignKey: 'user_id' });
CalendarEventAttendee.belongsTo(Client, { as: 'client', foreignKey: 'client_id' });
CalendarEvent.hasMany(CalendarEventAttendee, { as: 'attendees', foreignKey: 'event_id', onDelete: 'CASCADE' });

// #411 미팅자료 — 바이트를 복사하지 않고 **가리키기만** 한다. 원본이 지워지면 이 행도 사라진다.
CalendarEventAttachment.belongsTo(CalendarEvent, { foreignKey: 'event_id', onDelete: 'CASCADE' });
CalendarEventAttachment.belongsTo(File, { as: 'file', foreignKey: 'file_id', onDelete: 'CASCADE' });
CalendarEventAttachment.belongsTo(Post, { as: 'post', foreignKey: 'post_id', onDelete: 'CASCADE' });
CalendarEvent.hasMany(CalendarEventAttachment, { as: 'attachments', foreignKey: 'event_id', onDelete: 'CASCADE' });
// 청구서 첨부 — 가리키기만 한다(CASCADE). 설계 docs/INVOICE_ATTACHMENTS_DESIGN.md
InvoiceAttachment.belongsTo(Invoice, { foreignKey: 'invoice_id', onDelete: 'CASCADE' });
InvoiceAttachment.belongsTo(File, { as: 'file', foreignKey: 'file_id', onDelete: 'CASCADE' });
InvoiceAttachment.belongsTo(Post, { as: 'post', foreignKey: 'post_id', onDelete: 'CASCADE' });
Invoice.hasMany(InvoiceAttachment, { as: 'attachments', foreignKey: 'invoice_id', onDelete: 'CASCADE' });
// 역방향 동기화(#242 ②) — 링크 테이블에는 테넌트 축이 없다. business_id 는 CalendarEvent 에만 있으므로
//   워크스페이스 링크를 business 로 좁히려면 이 조인이 필요하다(격리 없이 세면 남의 링크까지 센다).
CalendarEventGcalLink.belongsTo(CalendarEvent, { as: 'event', foreignKey: 'event_id', onDelete: 'CASCADE' });
CalendarEvent.hasMany(CalendarEventGcalLink, { as: 'gcalLinks', foreignKey: 'event_id', onDelete: 'CASCADE' });

ProjectStatusOption.belongsTo(Project, { foreignKey: 'project_id', onDelete: 'CASCADE' });
Project.hasMany(ProjectStatusOption, { as: 'status_options', foreignKey: 'project_id' });
ProjectProcessColumn.belongsTo(Project, { foreignKey: 'project_id', onDelete: 'CASCADE' });
Project.hasMany(ProjectProcessColumn, { as: 'process_columns', foreignKey: 'project_id' });
ProjectProcessPart.belongsTo(Project, { foreignKey: 'project_id', onDelete: 'CASCADE' });
Project.hasMany(ProjectProcessPart, { as: 'process_parts', foreignKey: 'project_id' });

TaskDailyProgress.belongsTo(Task, { foreignKey: 'task_id' });
Task.hasMany(TaskDailyProgress, { as: 'daily_progress', foreignKey: 'task_id' });

// TaskComment associations
TaskComment.belongsTo(Task, { foreignKey: 'task_id' });
TaskComment.belongsTo(User, { as: 'author', foreignKey: 'user_id' });
Task.hasMany(TaskComment, { as: 'comments', foreignKey: 'task_id' });

// WeeklyReview associations
WeeklyReview.belongsTo(Business, { foreignKey: 'business_id' });
WeeklyReview.belongsTo(User, { as: 'user', foreignKey: 'user_id' });
Business.hasMany(WeeklyReview, { as: 'weeklyReviews', foreignKey: 'business_id' });
User.hasMany(WeeklyReview, { as: 'weeklyReviews', foreignKey: 'user_id' });

// BusinessWeeklyReport — 워크스페이스 통합 주간 보고서 (사이클 N+18)
BusinessWeeklyReport.belongsTo(Business, { foreignKey: 'business_id' });
BusinessWeeklyReport.belongsTo(User, { as: 'finalizer', foreignKey: 'finalized_by_user_id' });
// 책임 기반 단위 보고서 (R2)
ReportUnit.belongsTo(Business, { foreignKey: 'business_id' });
ReportUnit.belongsTo(User, { as: 'confirmer', foreignKey: 'confirmed_by' });
Business.hasMany(ReportUnit, { as: 'reportUnits', foreignKey: 'business_id' });
Business.hasMany(BusinessWeeklyReport, { as: 'workspaceWeeklyReports', foreignKey: 'business_id' });

// BusinessMemberPermission — 멤버 메뉴 권한 (사이클 N+21)
BusinessMemberPermission.belongsTo(Business, { foreignKey: 'business_id' });
BusinessMemberPermission.belongsTo(User, { foreignKey: 'user_id' });
BusinessMemberPermission.belongsTo(User, { as: 'updater', foreignKey: 'updated_by' });
Business.hasMany(BusinessMemberPermission, { as: 'memberPermissions', foreignKey: 'business_id' });
User.hasMany(BusinessMemberPermission, { as: 'menuPermissions', foreignKey: 'user_id' });

// ProjectStatusHistory + InvoiceStatusHistory (사이클 N+21)
ProjectStatusHistory.belongsTo(Project, { foreignKey: 'project_id' });
ProjectStatusHistory.belongsTo(User, { as: 'changer', foreignKey: 'changed_by' });
Project.hasMany(ProjectStatusHistory, { as: 'statusHistory', foreignKey: 'project_id' });
InvoiceStatusHistory.belongsTo(Invoice, { foreignKey: 'invoice_id' });
InvoiceStatusHistory.belongsTo(User, { as: 'changer', foreignKey: 'changed_by' });
Invoice.hasMany(InvoiceStatusHistory, { as: 'statusHistory', foreignKey: 'invoice_id' });
Invoice.hasMany(ReceiptCorrection, { as: 'receiptCorrections', foreignKey: 'invoice_id' });
ReceiptCorrection.belongsTo(Invoice, { foreignKey: 'invoice_id' });
ReceiptCorrection.belongsTo(User, { as: 'marker', foreignKey: 'marked_by' });

// RefreshToken — 다중 디바이스 세션
RefreshToken.belongsTo(User, { foreignKey: 'user_id', onDelete: 'CASCADE' });
User.hasMany(RefreshToken, { as: 'refreshTokens', foreignKey: 'user_id' });

// ApiToken — MCP 읽기 서버용 워크스페이스 스코프 토큰 (#D-4)
ApiToken.belongsTo(User, { foreignKey: 'user_id', onDelete: 'CASCADE' });
ApiToken.belongsTo(Business, { foreignKey: 'business_id', onDelete: 'CASCADE' });
User.hasMany(ApiToken, { as: 'apiTokens', foreignKey: 'user_id' });
// WidgetToken — 아이폰 위젯 열쇠 (2026-12-08 · services/widgetTokens.js)
WidgetToken.belongsTo(User, { foreignKey: 'user_id', onDelete: 'CASCADE' });
WidgetToken.belongsTo(Business, { foreignKey: 'business_id', onDelete: 'CASCADE' });

// FocusSession — 업무 흐름 (개인 시간 추적)
FocusSession.belongsTo(User, { foreignKey: 'user_id', onDelete: 'CASCADE' });
FocusSession.belongsTo(Business, { foreignKey: 'business_id' });
FocusSession.belongsTo(Task, { foreignKey: 'task_id', onDelete: 'SET NULL' });
// ScheduleBatch — 일정 일괄 수정의 되돌리기 원장(2026-09-10).
//   프로젝트가 지워지면 그 원장도 의미가 없다 → CASCADE.
ScheduleBatch.belongsTo(Project, { foreignKey: 'project_id', onDelete: 'CASCADE' });
ScheduleBatch.belongsTo(User, { as: 'creator', foreignKey: 'created_by' });
Project.hasMany(ScheduleBatch, { as: 'scheduleBatches', foreignKey: 'project_id' });

User.hasMany(FocusSession, { as: 'focusSessions', foreignKey: 'user_id' });
Task.hasMany(FocusSession, { as: 'focusSessions', foreignKey: 'task_id' });

WeeklyReviewSetting.belongsTo(Business, { foreignKey: 'business_id' });
WeeklyReviewSetting.belongsTo(User, { foreignKey: 'user_id' });

// ═══════════════════════════════════════════════════════════
// Q Bill Phase 0 — Associations
// ═══════════════════════════════════════════════════════════

// Quote
Quote.belongsTo(Business, { foreignKey: 'business_id' });
Quote.belongsTo(Client, { foreignKey: 'client_id' });
Quote.belongsTo(Project, { foreignKey: 'project_id' });
Quote.belongsTo(User, { as: 'creator', foreignKey: 'created_by' });
Quote.belongsTo(Invoice, { as: 'convertedInvoice', foreignKey: 'converted_invoice_id' });
Business.hasMany(Quote, { as: 'quotes', foreignKey: 'business_id' });
Client.hasMany(Quote, { as: 'quotes', foreignKey: 'client_id' });
Project.hasMany(Quote, { as: 'quotes', foreignKey: 'project_id' });

// QuoteItem — Quote 삭제 시 CASCADE
QuoteItem.belongsTo(Quote, { foreignKey: 'quote_id', onDelete: 'CASCADE' });
Quote.hasMany(QuoteItem, { as: 'items', foreignKey: 'quote_id', onDelete: 'CASCADE' });

// Invoice ↔ Quote (견적서 → 청구서 전환 연결)
Invoice.belongsTo(Quote, { foreignKey: 'quote_id' });
// Invoice ↔ Project (프로젝트 Bill 탭·수익성 계산)
Invoice.belongsTo(Project, { foreignKey: 'project_id' });
Project.hasMany(Invoice, { as: 'invoices', foreignKey: 'project_id' });

// InvoicePayment — Invoice 삭제 시 CASCADE (결제 기록도 같이)
InvoicePayment.belongsTo(Invoice, { foreignKey: 'invoice_id', onDelete: 'CASCADE' });
InvoicePayment.belongsTo(User, { as: 'recorder', foreignKey: 'recorded_by' });
Invoice.hasMany(InvoicePayment, { as: 'payments', foreignKey: 'invoice_id', onDelete: 'CASCADE' });
// 회차 결제 — 회차 재생성 시 SET NULL (받은 돈 기록은 보존). QBILL_PAYMENT_LEDGER_FIX D1.
InvoicePayment.belongsTo(InvoiceInstallment, { as: 'installment', foreignKey: 'installment_id', onDelete: 'SET NULL' });
InvoiceInstallment.hasMany(InvoicePayment, { as: 'payments', foreignKey: 'installment_id', onDelete: 'SET NULL' });

// InvoiceInstallment — Invoice 삭제 시 CASCADE
InvoiceInstallment.belongsTo(Invoice, { foreignKey: 'invoice_id', onDelete: 'CASCADE' });
InvoiceInstallment.belongsTo(User, { as: 'paymentMarker', foreignKey: 'marked_by_user_id' });
InvoiceInstallment.belongsTo(User, { as: 'taxMarker', foreignKey: 'tax_invoice_marked_by' });
Invoice.hasMany(InvoiceInstallment, { as: 'installments', foreignKey: 'invoice_id', onDelete: 'CASCADE' });

// Subscription / Payment (P-2 자체 결제)
Subscription.belongsTo(Business, { foreignKey: 'business_id' });
Subscription.belongsTo(User, { as: 'creator', foreignKey: 'created_by' });
Business.hasMany(Subscription, { foreignKey: 'business_id' });

Payment.belongsTo(Business, { foreignKey: 'business_id' });
Payment.belongsTo(Subscription, { foreignKey: 'subscription_id', onDelete: 'CASCADE' });
Payment.belongsTo(User, { as: 'marker', foreignKey: 'marked_by' });
Payment.belongsTo(User, { as: 'creator', foreignKey: 'created_by' });
Subscription.hasMany(Payment, { as: 'payments', foreignKey: 'subscription_id', onDelete: 'CASCADE' });
Business.hasMany(Payment, { foreignKey: 'business_id' });

// BillEvent — polymorphic (entity_type + entity_id). actor 관계만 설정.
BillEvent.belongsTo(User, { as: 'actor', foreignKey: 'actor_user_id' });

// OverheadItem — 고정비 (리포트)
OverheadItem.belongsTo(Business, { foreignKey: 'business_id' });
Business.hasMany(OverheadItem, { as: 'overheadItems', foreignKey: 'business_id' });

// ProjectExpense — 직접비 (프로젝트 수익성)
ProjectExpense.belongsTo(Project, { foreignKey: 'project_id', onDelete: 'CASCADE' });
ProjectExpense.belongsTo(User, { as: 'creator', foreignKey: 'created_by' });
Project.hasMany(ProjectExpense, { as: 'expenses', foreignKey: 'project_id' });

// Expense — 비용(프로젝트 없으면 공통). 프로젝트를 지워도 쓴 돈은 남는다(공통으로)
Expense.belongsTo(Business, { foreignKey: 'business_id' });
Expense.belongsTo(Project, { foreignKey: 'project_id', onDelete: 'SET NULL' });

// Report — 시점 고정 경영 보고서
Report.belongsTo(Business, { foreignKey: 'business_id' });
Report.belongsTo(User, { as: 'generator', foreignKey: 'generated_by' });
Business.hasMany(Report, { as: 'reports', foreignKey: 'business_id' });

// ContactInquiry — 플랫폼 문의
ContactInquiry.belongsTo(User, { as: 'fromUser', foreignKey: 'from_user_id' });
ContactInquiry.belongsTo(User, { as: 'repliedBy', foreignKey: 'replied_by_user_id' });
ContactInquiry.belongsTo(Business, { foreignKey: 'business_id' });
// 문의에 PlanQ 가 직접 보낸 회신(2026-11-15 · services/inquiryReply)
ContactInquiry.hasMany(ContactInquiryReply, { as: 'replies', foreignKey: 'inquiry_id', onDelete: 'CASCADE' });
ContactInquiryReply.belongsTo(ContactInquiry, { as: 'inquiry', foreignKey: 'inquiry_id' });
ContactInquiryReply.belongsTo(User, { as: 'sentBy', foreignKey: 'sent_by_user_id' });

// NotificationPref — 사용자별 알림 채널 prefs (Phase E4)
NotificationPref.belongsTo(User, { foreignKey: 'user_id', onDelete: 'CASCADE' });
NotificationPref.belongsTo(Business, { foreignKey: 'business_id', onDelete: 'CASCADE' });
User.hasMany(NotificationPref, { as: 'notificationPrefs', foreignKey: 'user_id' });

// N+63 — Notification (인앱 알림 feed). dashboard/todo (확인 필요) 와 분리.
Notification.belongsTo(User, { foreignKey: 'user_id', onDelete: 'CASCADE' });
Notification.belongsTo(User, { as: 'actor', foreignKey: 'actor_user_id', onDelete: 'SET NULL' });
Notification.belongsTo(Business, { foreignKey: 'business_id', onDelete: 'CASCADE' });

// EmailLog — 메일 발송 모니터링
EmailLog.belongsTo(User, { foreignKey: 'initiated_by', as: 'initiator' });
EmailLog.belongsTo(Business, { foreignKey: 'business_id' });

// ─── Q Mail (Phase 9 M1) — associations ─────────────────────────────
EmailAccount.belongsTo(Business, { foreignKey: 'business_id', onDelete: 'CASCADE' });
Business.hasMany(EmailAccount, { as: 'emailAccounts', foreignKey: 'business_id' });

EmailThread.belongsTo(Business, { foreignKey: 'business_id', onDelete: 'CASCADE' });
EmailThread.belongsTo(EmailAccount, { foreignKey: 'account_id', onDelete: 'CASCADE' });
EmailThread.belongsTo(Client, { foreignKey: 'client_id', onDelete: 'SET NULL' });
EmailThread.belongsTo(Project, { foreignKey: 'project_id', onDelete: 'SET NULL' });
EmailAccount.hasMany(EmailThread, { as: 'threads', foreignKey: 'account_id' });
Business.hasMany(EmailThread, { as: 'emailThreads', foreignKey: 'business_id' });
Client.hasMany(EmailThread, { as: 'emailThreads', foreignKey: 'client_id' });

EmailMessage.belongsTo(EmailThread, { foreignKey: 'thread_id', onDelete: 'CASCADE' });
EmailMessage.belongsTo(Business, { foreignKey: 'business_id' });
EmailMessage.belongsTo(User, { as: 'sender', foreignKey: 'sent_by_user_id', onDelete: 'SET NULL' });
EmailThread.hasMany(EmailMessage, { as: 'messages', foreignKey: 'thread_id', onDelete: 'CASCADE' });

EmailAttachment.belongsTo(EmailMessage, { foreignKey: 'message_id', onDelete: 'CASCADE' });
EmailAttachment.belongsTo(File, { foreignKey: 'file_id', onDelete: 'SET NULL' });
EmailMessage.hasMany(EmailAttachment, { as: 'attachments', foreignKey: 'message_id', onDelete: 'CASCADE' });

EmailThreadParticipant.belongsTo(EmailThread, { foreignKey: 'thread_id', onDelete: 'CASCADE' });
EmailThreadParticipant.belongsTo(User, { foreignKey: 'user_id', onDelete: 'CASCADE' });
EmailThread.hasMany(EmailThreadParticipant, { as: 'participantsLinks', foreignKey: 'thread_id', onDelete: 'CASCADE' });

EmailDraft.belongsTo(EmailThread, { foreignKey: 'thread_id', onDelete: 'CASCADE' });
EmailDraft.belongsTo(Business, { foreignKey: 'business_id' });
// Q Mail M4 — FAQ 제안
EmailFaqSuggestion.belongsTo(Business, { foreignKey: 'business_id', onDelete: 'CASCADE' });
EmailFaqSuggestion.belongsTo(KbDocument, { foreignKey: 'kb_document_id', onDelete: 'SET NULL' });
EmailDraft.belongsTo(User, { foreignKey: 'user_id', onDelete: 'CASCADE' });
EmailDraft.belongsTo(EmailAccount, { foreignKey: 'account_id', onDelete: 'SET NULL' });
EmailDraft.belongsTo(EmailMessage, { as: 'inReplyTo', foreignKey: 'in_reply_to_message_id', onDelete: 'SET NULL' });

// OauthConnection (N+70 Task 62) — external provider 연결
OauthConnection.belongsTo(User, { foreignKey: 'user_id', onDelete: 'CASCADE' });
User.hasMany(OauthConnection, { as: 'oauthConnections', foreignKey: 'user_id' });

// ExternalConnection (Phase 1) — 통합 외부 연동
ExternalConnection.belongsTo(Business, { foreignKey: 'business_id', onDelete: 'CASCADE' });
ExternalConnection.belongsTo(User, { foreignKey: 'user_id', onDelete: 'CASCADE' });
Business.hasMany(ExternalConnection, { as: 'externalConnections', foreignKey: 'business_id' });
User.hasMany(ExternalConnection, { as: 'externalConnections', foreignKey: 'user_id' });

// WorkspaceStorageConfig (운영 #29) — 독립 서버(S3) 파일 저장 설정
WorkspaceStorageConfig.belongsTo(Business, { foreignKey: 'business_id', onDelete: 'CASCADE' });
Business.hasOne(WorkspaceStorageConfig, { as: 'storageConfig', foreignKey: 'business_id' });

// ─── 진척 스냅샷 — 같은 날 정정 반영 훅 (2026-08-24) ────────────────────────
//   D 일자 행을 "D 00:00 의 사진" 이 아니라 "D 에 대해 알려진 최신 상태" 로 유지한다.
//   상세 이유는 services/task_snapshot.js 의 touchTodaySnapshot 주석 참조.
require('../services/task_snapshot').registerTaskSnapshotHook(Task);

// ─── Q위키 (Q Wiki) — associations ──────────────────────────────────
HelpArticle.belongsTo(HelpCategory, { as: 'category', foreignKey: 'category_id', onDelete: 'CASCADE' });
HelpCategory.hasMany(HelpArticle, { as: 'articles', foreignKey: 'category_id', onDelete: 'CASCADE' });
// SNS 발송 (2026-10-22) — 글 1 : 게시물 N · 계정 1 : 게시물 N · 게시물 1 : 원장 N
SocialPost.belongsTo(HelpArticle, { as: 'article', foreignKey: 'article_id', onDelete: 'CASCADE' });
HelpArticle.hasMany(SocialPost, { as: 'socialPosts', foreignKey: 'article_id', onDelete: 'CASCADE' });
SocialPost.belongsTo(SocialAccount, { as: 'account', foreignKey: 'account_id', onDelete: 'SET NULL' });
SocialPost.hasMany(SocialPostLog, { as: 'logs', foreignKey: 'post_id', onDelete: 'CASCADE' });
VideoProject.hasMany(VideoVersion, { as: 'versions', foreignKey: 'project_id' });
VideoVersion.belongsTo(VideoProject, { as: 'project', foreignKey: 'project_id' });
VideoProject.hasMany(VideoJob, { as: 'jobs', foreignKey: 'project_id' });
VideoJob.belongsTo(VideoProject, { as: 'project', foreignKey: 'project_id' });

// 예민 칸 잠그기·풀기 — 모델·관계가 다 만들어진 뒤 (docs/PRIVACY_ENCRYPTION_DESIGN.md)
require('../services/sealedAttrs').install(require('../config/database').sequelize);
