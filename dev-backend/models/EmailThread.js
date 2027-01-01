// EmailThread — 메일 스레드 (Q Mail M1)
// 같은 In-Reply-To 또는 Subject+참여자 set 으로 클러스터링.
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class EmailThread extends Model {}

EmailThread.init({
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  business_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'businesses', key: 'id' } },
  account_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'email_accounts', key: 'id' } },
  subject: { type: DataTypes.STRING(500), allowNull: true },
  // 자동 매칭
  client_id: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'clients', key: 'id' } },
  project_id: { type: DataTypes.BIGINT, allowNull: true, references: { model: 'projects', key: 'id' } },
  // 상태
  status: {
    type: DataTypes.ENUM('open', 'spam', 'uncertain', 'archived'),
    allowNull: false, defaultValue: 'open',
  },
  // 답변 필요 (★ 사용자 호소 #3)
  reply_needed: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  reply_needed_reason: { type: DataTypes.STRING(200), allowNull: true },
  reply_needed_at: { type: DataTypes.DATE, allowNull: true },
  // 학습된 발신자 규칙으로 분류된 경우 그 규칙 id (투명성 — 화면에 "규칙으로 자동 분류됨" + 근거 표시)
  rule_id: { type: DataTypes.BIGINT, allowNull: true },
  // Uncertain (★ 사용자 호소 #6)
  uncertain_reason: { type: DataTypes.STRING(200), allowNull: true },
  // 2026-10-15 — 이 폴더를 **정한** 판정 기준 id(services/mailCriteriaCatalog.js · 'rule' · 'manual'). NULL = 옛 판정.
  //   설정 «메일 분류 기준» 의 적중 수와 기준 끄기의 소급 근거. 운영 컬럼은 scripts/migrate-mail-criteria.js.
  triage_criterion: { type: DataTypes.STRING(40), allowNull: true },
  spam_score: { type: DataTypes.FLOAT, allowNull: true },
  // Inbound 트리아지 (사이클 N+83) — human(답장필요) / automated(자동알림) / marketing(벌크) / spam / unknown(미분류)
  //   인박스 노이즈 분리 + reply_needed 자동 판정 근거. emailTriage.js 가 IMAP 수집 시 계산.
  triage: { type: DataTypes.STRING(20), allowNull: true, defaultValue: 'unknown' },
  // AI 스레드 요약 (N+87 Phase C) — on-demand 생성. 긴 스레드 빠른 파악.
  ai_summary: { type: DataTypes.TEXT, allowNull: true },
  ai_summary_at: { type: DataTypes.DATE, allowNull: true },
  ai_summary_model: { type: DataTypes.STRING(50), allowNull: true },
  // 핀
  is_starred: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  // 라벨
  labels: { type: DataTypes.JSON, allowNull: true, defaultValue: null },
  // 메타
  message_count: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  unread_count: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  // 2026-10-22 멤버별 읽음 (docs/MAIL_MEMBER_READ_AND_REPLY_OWNER_DESIGN.md §7) — 판정은 services/mailRead.js 한 곳.
  //   unread_count 는 «아무도 안 읽음» 사본으로 계속 쓰기만 한다(되돌리기용 — 읽지 않는다, 가드 mailread).
  //   last_inbound_message_id: 마지막 받은 메일(우리 사본 제외, 순서 역전 제외) — 크론 한 곳이 쓴다.
  //   read_floor_message_id: 배포 때 한 번 «옛 공용 읽음» 을 모두의 읽음으로 이은 바닥. 그 뒤 안 쓴다.
  //   reply_task_id: 이 메일의 답변 업무(services/mailReplyTask). FK 없음 — 없는 업무 = 없음.
  last_inbound_message_id: { type: DataTypes.INTEGER, allowNull: true },
  read_floor_message_id: { type: DataTypes.INTEGER, allowNull: true },
  reply_task_id: { type: DataTypes.INTEGER, allowNull: true },
  last_message_at: { type: DataTypes.DATE, allowNull: true },
  last_message_direction: { type: DataTypes.ENUM('inbound', 'outbound'), allowNull: true },
  // 이 대화가 **우리 쪽 어느 주소**로 들어왔는가 (계정 본주소 또는 별칭).
  //   별칭이 여러 개인 메일함에서 "support@ 로 온 것만 보기" 같은 필터의 기반이 된다.
  //   매 조회마다 to_emails JSON 을 스캔하는 건 오답이라 수신 시점에 한 번 박아둔다.
  // #384 — 이 대화의 후속 알림 기간(일). NULL=기본 3일 · 0=끔 · N=N일.
  //   판정은 services/mailFollowUp.thresholdFor() 하나만 읽는다.
  // #235 — 자동추출이 어디까지 봤는지. 없으면 수신할 때마다 스레드 전체를 다시 추출한다.
  last_extracted_email_message_id: { type: DataTypes.INTEGER, allowNull: true },
  follow_up_days: { type: DataTypes.INTEGER, allowNull: true, defaultValue: null },
  received_at_email: { type: DataTypes.STRING(255), allowNull: true },
  last_message_preview: { type: DataTypes.STRING(500), allowNull: true },
  participants: { type: DataTypes.JSON, allowNull: true, defaultValue: null },
  // visibility 4단계 통일
  vlevel: { type: DataTypes.ENUM('L1', 'L2', 'L3', 'L4'), allowNull: true, defaultValue: 'L3' },
  target_member_ids: { type: DataTypes.JSON, allowNull: true, defaultValue: null },
  // 공유
  share_token: { type: DataTypes.STRING(255), allowNull: true },
  share_token_hash: { type: DataTypes.STRING(80), allowNull: true },   // 링크 찾기용 지문(services/sealedAttrs)
  shared_at: { type: DataTypes.DATE, allowNull: true },
  share_expires_at: { type: DataTypes.DATE, allowNull: true },
  // 업체 스팸함에서 가져온 스레드면 'provider'. 사용자가 받은편지함에서 스팸 표시한 것은 NULL.
  //   ★ 30일 영구 삭제는 **provider 출신만** 대상이다(Fable 판정 ④) — 사용자가 고른 스팸은 지우지 않는다.
  //   [스팸 아님] 은 이 값을 NULL 로 돌린다(= 삭제 대상에서 빠진다).
  // 'impersonation' — PlanQ 가 사칭 근거로 격리(services/mailImpersonation, 2026-10-15). ENUM 은 끝에 append.
  spam_origin: { type: DataTypes.ENUM('provider', 'impersonation'), allowNull: true, defaultValue: null },
  spam_since: { type: DataTypes.DATE, allowNull: true },
  // 사칭 판정 결과 — { level:'warn'|'quarantine', signals:[{code,level,detail}], assessed_at, released_at? }. 원문은 담지 않는다.
  impersonation: { type: DataTypes.JSON, allowNull: true },
}, {
  sequelize, tableName: 'email_threads', timestamps: true, underscored: true,
  indexes: [
    { unique: true, fields: ['share_token_hash'], name: 'email_threads_share_token_hash_unique' },
    
    { fields: ['business_id', 'status', 'last_message_at'], name: 'email_threads_biz_status_time' },
    { fields: ['business_id', 'reply_needed', 'last_message_at'], name: 'email_threads_biz_reply' },
    { fields: ['business_id', 'triage', 'last_message_at'], name: 'email_threads_biz_triage' },
    { fields: ['business_id', 'client_id'], name: 'email_threads_biz_client' },
    { fields: ['business_id', 'project_id'], name: 'email_threads_biz_project' },
    { fields: ['business_id', 'vlevel'], name: 'email_threads_biz_vlevel' },
    { unique: true, fields: ['share_token'], name: 'email_threads_share_token_unique' },
    { fields: ['business_id', 'account_id', 'last_inbound_message_id'], name: 'email_threads_biz_acct_inbound' },
  ],
});

module.exports = EmailThread;
