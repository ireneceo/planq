// config/dataClassification.js — PlanQ 자체 보안 기준표 (단일 정본 · docs/PLATFORM_SECURITY_DESIGN.md 2절)
//
// 고객이 고르는 공개 범위·보안등급(일반·내부·기밀)과 **별개**다. 여기는 «정보의 종류마다 PlanQ 가 어떻게 저장하나».
// 고객 설정은 이 기준을 낮추지 못한다.
//
// 등급  S1a 다시 써야 하는 열쇠(암호화) · S1b 맞는지만 보는 열쇠(해시) · S2 바꿀 수 없는 정보·개인 돈 · S3 연락·식별 · S4 맡긴 본문
// store enc   = pq1 암호문(services/keyring). how 가 잠그는 길:
//                 'encryption'  services/encryption.js (용도 cred · 추가 인증 값 '') — 옛 형식 암호문도 읽는다
//                 'credField'   services/credentialFields (용도 cred · 추가 인증 값 '<table>.<column>') — 옛 평문 행도 읽는다
//                 'cells'       services/secretCells (용도 vault) — JSON 안 «비밀» 칸만
//                 'msgSecret'   services/chatSecret (용도 vault · AAD 에 워크스페이스·대화·메시지) — 채팅 비밀값
//       hash  = 되돌릴 수 없는 해시
//       plain = 평문. S1a·S2 인데 plain 이면 `phase`(몇 단계에서 바꾸나)와 `why` 필수 — 가드가 그 수를 늘지 못하게 막는다.
//
// 이 표를 읽는 곳: scripts/guard-invariants.js --category=dataclass · scripts/seal-secrets.js(잠그기·회전·검사)
'use strict';

const enc = (grade, how, extra = {}) => ({ grade, store: 'enc', how, ...extra });
const hash = (why) => ({ grade: 'S1b', store: 'hash', why });
const plain = (grade, why, extra = {}) => ({ grade, store: 'plain', why, ...extra });

const COLUMNS = {
  // ── S1a 외부 서비스 연결값 ──
  'email_accounts.imap_password_encrypted': enc('S1a', 'encryption'),
  'email_accounts.smtp_password_encrypted': enc('S1a', 'encryption'),
  'email_accounts.oauth_access_token_encrypted': enc('S1a', 'encryption'),
  'email_accounts.oauth_refresh_token_encrypted': enc('S1a', 'encryption'),
  'external_connections.access_token_encrypted': enc('S1a', 'encryption'),
  'external_connections.refresh_token_encrypted': enc('S1a', 'encryption'),
  'external_connections.password_encrypted': enc('S1a', 'encryption'),
  'import_jobs.access_token_encrypted': enc('S1a', 'encryption'),
  'import_jobs.refresh_token_encrypted': enc('S1a', 'encryption'),
  'business_cloud_tokens.access_token': enc('S1a', 'encryption', { legacyPlain: /^(ya29\.|1\/\/)/ }),
  'business_cloud_tokens.refresh_token': enc('S1a', 'encryption', { legacyPlain: /^(ya29\.|1\/\/)/ }),
  'businesses.stripe_secret_enc': enc('S1a', 'encryption'),
  'businesses.stripe_webhook_secret_enc': enc('S1a', 'encryption'),
  'platform_settings.stripe_secret_enc': enc('S1a', 'encryption'),
  'platform_settings.stripe_webhook_secret_enc': enc('S1a', 'encryption'),
  'platform_settings.apple_private_key_enc': enc('S1a', 'encryption'),
  'social_accounts.access_token_enc': enc('S1a', 'encryption'),
  'social_accounts.refresh_token_enc': enc('S1a', 'encryption'),
  'workspace_storage_configs.access_key_enc': enc('S1a', 'encryption'),
  'workspace_storage_configs.secret_key_enc': enc('S1a', 'encryption'),
  'agent_clients.client_secret_enc': enc('S1a', 'encryption'),
  'cue_agent_settings.api_key_enc': enc('S1a', 'encryption'),
  'businesses.portone_api_secret': enc('S1a', 'credField', { legacyPlain: true }),
  'businesses.portone_webhook_secret': enc('S1a', 'credField', { legacyPlain: true }),
  'businesses.popbill_secret_key': enc('S1a', 'credField', { legacyPlain: true }),
  'platform_settings.portone_webhook_secret': enc('S1a', 'credField', { legacyPlain: true }),

  // ── S1a 고객이 넣은 «비밀» 칸 (JSON 안) ──
  'kb_documents.custom_values': enc('S1a', 'cells', { cells: 'kb', columnsFrom: 'custom_columns' }),
  'q_record_rows.values': enc('S1a', 'cells', { cells: 'record', columnsFrom: 'q_records.columns' }),
  // 채팅 «비밀값으로 보내기»(2026-12-17 · docs/CHAT_SECRET_MESSAGE_DESIGN.md) — 용도 vault · AAD message_secrets|b|c|m(services/chatSecret)
  'message_secrets.value_enc': enc('S1a', 'msgSecret'),

  // ── S2 개인 돈 ──
  'payroll_people.bank_account_enc': enc('S2', 'encryption'),
  'payments.refund_account_enc': enc('S2', 'encryption'),
  'business_members.monthly_salary': plain('S2', '급여 → 시간당 원가 계산 경로가 읽는다', { phase: 3 }),
  'signature_requests.signature_image_b64': plain('S2', '서명 이미지 — 서명 완료 문서·PDF 가 그린다', { phase: 3 }),
  'documents.signature_data': plain('S2', '서명 이미지 — 문서 서명', { phase: 3 }),

  // ── S1b 해시 ──
  'users.password_hash': hash('bcrypt 12'),
  'users.password_reset_token': hash('sha256 — 메일 링크와 대조'),
  'users.email_verify_token': hash('sha256'),
  'users.email_change_otp_hash': hash('OTP'),
  'users.secondary_email_otp_hash': hash('OTP'),
  'agent_grants.refresh_token_hash': hash('AI 앱 연결'),
  'agent_grants.prev_refresh_token_hash': hash('AI 앱 연결'),
  'api_tokens.token_hash': hash('API 토큰'),
  'refresh_tokens.token_hash': hash('로그인 유지'),
  'account_security_tokens.token_hash': hash('sha256 — 보안 메일 링크(내가 아닙니다·이메일 되돌리기)와 대조 · 7일'),
  'widget_tokens.token_hash': hash('아이폰 위젯·폰 도착 확인'),
  'machine_keys.token_hash': hash('상황판 콘텐츠 공급 열쇠'),
  'guest_links.token_hash': hash('게스트 링크'),
  'guest_links.otp_hash': hash('OTP'),
  'signature_requests.otp_code_hash': hash('OTP'),
  'calendar_events.share_password_hash': hash('공유 비밀번호'),
  'file_folders.share_password_hash': hash('공유 비밀번호'),
  'files.share_password_hash': hash('공유 비밀번호'),
  'kb_documents.share_password_hash': hash('공유 비밀번호'),
  'posts.share_password_hash': hash('공유 비밀번호'),
  'tasks.share_password_hash': hash('공유 비밀번호'),
  'ephemeral_tokens.token_key': hash('services/ephemeralStore hashSecret'),
  'cue_agent_jobs.claim_token_hash': hash('Cue 에이전트 잡기 열쇠 — PC 에 한 번만 평문'),
  'cue_agent_launchers.token_hash': hash('Cue 연결 프로그램 열쇠(pqcl_) — 짝지을 때 프로그램에 한 번만 평문'),
  'cue_agent_launchers.pair_code_hash': hash('Cue 연결 프로그램 짝 코드 — 사람 화면에 한 번만 평문 · 10분'),

  // ── S1b 인데 아직 평문 — 주소에 들어가는 링크 열쇠(4단계: 해시 + 다시 보여줄 것만 암호화) ──
  ...Object.fromEntries([
    'business_members.invite_token', 'clients.invite_token', 'project_clients.invite_token',
    'calendar_events.share_token', 'document_shares.share_token', 'documents.share_token', 'email_threads.share_token',
    'file_folders.share_token', 'files.share_token', 'invoices.share_token', 'kb_documents.share_token', 'kb_share_bundles.token',
    'name_cards.public_token', 'posts.share_token', 'q_records.survey_token', 'quotes.share_token', 'report_shares.token',
    'reports.share_token', 'signature_requests.token', 'survey_recipients.token', 'tasks.share_token', 'export_jobs.download_token',
  ].map((k) => [k, plain('S1b', '공개 링크 열쇠 — 주소로 찾는다', { phase: 4 })])),
  'users.refresh_token': plain('S1b', '옛 칸 — 읽는 코드 없음(refresh_tokens 표로 옮김). 비우고 지울 대상', { phase: 1.5 }),
  'users.reset_token': plain('S1b', '옛 칸 — 읽는 코드 확인 뒤 지울 대상', { phase: 1.5 }),
  'signature_requests.view_otp': plain('S3', '켜짐/꺼짐 표시(불리언) — 비밀값 아님'),

  // ── 비밀이 아닌데 이름에 걸리는 칸 ──
  'cue_usage.token_input': plain('S3', 'AI 사용량 숫자'),
  'cue_usage.token_output': plain('S3', 'AI 사용량 숫자'),
  'cue_agent_settings.api_key_last4': plain('S3', '회사 AI 키 끝 4자리 — 화면 표시용'),
  'cue_agent_settings.api_key_status': plain('S3', '회사 AI 키 상태(없음/정상/거절)'),
  'cue_agent_settings.api_key_set_by_user_id': plain('S3', '회사 AI 키를 넣은 사람 번호'),
  'cue_agent_usage.input_tokens': plain('S3', 'AI 사용량 숫자'),
  'cue_agent_usage.cache_write_tokens': plain('S3', 'AI 사용량 숫자'),
  'cue_agent_usage.cache_read_tokens': plain('S3', 'AI 사용량 숫자'),
  'cue_agent_usage.output_tokens': plain('S3', 'AI 사용량 숫자'),
  'business_cloud_tokens.gcal_sync_token': plain('S3', '구글 동기화 위치 표시 — 그것만으로 접속 불가'),
  'business_cloud_tokens.watch_page_token': plain('S3', '구글 변경 감시 위치 표시'),
  'external_connections.gcal_sync_token': plain('S3', '구글 동기화 위치 표시'),
  'push_subscriptions.device_token': plain('S3', '푸시 주소 — 우리 발송 열쇠 없이는 쓸 수 없다'),

  // ── S3 청구서에 찍어 내보내는 사업자 정보 (설계 2-2: 밖으로 내보내려고 받는 값) ──
  'businesses.bank_account_number': plain('S3', '청구서·공개 결제 페이지에 찍는 사업자 계좌'),
  'businesses.bank_account_name': plain('S3', '청구서에 찍는 예금주'),
  'businesses.bank_account_name_en': plain('S3', '청구서에 찍는 예금주'),
  'platform_settings.bank_account_number': plain('S3', 'PlanQ 입금 계좌 — 청구서에 찍는다'),
  'platform_settings.bank_account_holder': plain('S3', 'PlanQ 예금주'),
  'platform_settings.bank_account_holder_en': plain('S3', 'PlanQ 예금주'),
};

// 모델 칸 이름을 훑을 예민 낱말 (S1·S2). 걸린 칸은 위 표에 있어야 한다.
const SENSITIVE_NAME = /(password|passwd|secret|token|api_?key|private_?key|credential|salary|bank_account|account_number|refund_account|rrn|resident|passport|signature_image|signature_data|card_number|cvc|otp_code|_otp\b|otp_hash)/i;
const NAME_EXEMPT_SUFFIX = /(_at|_expires|_until|_attempts|_count|_hint|_kind|_method|_set|_enabled|expires)$/;

// 받지 않는 정보 — 이런 칸을 만들지 않는다(필요하면 Fable 설계부터).
const FORBIDDEN_NAME = /(rrn|resident_no|resident_number|jumin|passport_no|card_number|cvc|cvv)/i;

module.exports = { COLUMNS, SENSITIVE_NAME, NAME_EXEMPT_SUFFIX, FORBIDDEN_NAME };
