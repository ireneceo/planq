# 민감 정보 목록 — 저장 상태 실측 (2026-12-14 · [Opus] 조사)

> Irene: *"우리가 보안을 하는 기준을 고객설정인 기밀/일반 … 과 다르게 자체 솔루션 보안에 대한 기준도 설계 … 개인정보라고 판단되는 모든 것,
> 서버접속이나 기타 주요 계정이라고 판단되는 모든 것 저장시 암호화 가능해? … 보안에 예민한 키워드들 및 정보기준을 찾아서 리스트업하고
> 그 다음 암호화 과정이 가능한지 알려줘. 그 후 설계해서 보완하자. fable이 해."*
>
> 이 문서 = 사실(조사). 판단·설계는 `docs/PLATFORM_SECURITY_DESIGN.md`(Fable).
> 방법: `dev-backend/models/*.js` 214개 칸 이름을 예민 낱말(아래 0절)로 훑고, 걸린 칸마다 저장 코드에서 암호화 여부를 확인. dev DB 건수는 실측.
> 한계: 칸 이름으로 못 잡는 «자유 글 안의 비밀»(업무·채팅·문서 본문)은 4절에 따로. Q note 는 별도 저장소(SQLite)라 5절.

## 0. 예민 낱말(정보 기준) — 이 낱말이 칸 이름·라벨·입력 글에 있으면 예민 정보로 본다
| 등급 | 무엇 | 낱말(칸 이름·라벨·글) |
|---|---|---|
| S1 접속 열쇠 | 그것만 있으면 남의 계정·서버·돈에 들어갈 수 있다 | password·passwd·비밀번호·비번·암호·secret·api_key·private_key·token(access/refresh)·client_secret·webhook_secret·ssh·서버 접속·root·DB 접속·인증서·OTP 비밀·복구 코드·카드 번호·CVC |
| S2 고유 식별·돈 | 유출되면 바꿀 수 없거나 금전 피해 | 주민번호(rrn·resident)·여권·운전면허·외국인등록·계좌번호(account_no·bank_account)·사업자번호(tax_id·biz_no)·급여(salary)·카드·생체(목소리 지문·얼굴)·서명 이미지 |
| S3 연락·위치 개인정보 | 개인정보보호법상 개인정보 | 휴대폰·전화(phone·mobile)·이메일·주소(address·zip)·생일·IP·기기 정보(user_agent)·위치(lat/lng)·와이파이 |
| S4 업무 본문 | 고객이 맡긴 내용 | 채팅·메일 본문·문서·업무·회의 녹취·파일 |

## 1. 이미 암호화해 저장하는 것 (AES-256-GCM · `services/encryption.js` 한 키 `EMAIL_ENCRYPTION_KEY`)
| 테이블.칸 | 무엇 |
|---|---|
| email_accounts.imap/smtp_password_encrypted · oauth_access/refresh_token_encrypted | 메일 앱 비밀번호·구글 메일 토큰 |
| external_connections.access/refresh_token_encrypted · password_encrypted | 개인 외부 연결 |
| business_cloud_tokens.access/refresh_token | 워크스페이스 구글 토큰(지연 백필 `cloudTokenCrypto`) |
| businesses.stripe_secret_enc · stripe_webhook_secret_enc / platform_settings 같은 칸 · apple_private_key_enc | 결제·애플 비밀값 |
| social_accounts.access/refresh_token_enc | SNS 토큰 |
| workspace_storage_configs.secret_key_enc | 고객 S3 열쇠 |
| agent_clients.client_secret_enc | AI 앱 클라이언트 비밀 |
| payroll_people.bank_account_enc · payments.refund_account_enc | 급여 계좌·환불 계좌 |

## 1-B. 해시(되돌릴 수 없게)로만 저장 — 올바름
users.password_hash(bcrypt 12) · password_reset_token/email_verify_token(해시) · refresh_tokens.token_hash · agent_grants.refresh_token_hash · api_tokens/widget_tokens/guest_links.token_hash · 각종 share_password_hash · otp_hash 들 · ephemeral_tokens · 근태 사무실 IP(`cidr_hash` HMAC, 원 IP 없음, 14일 삭제) · messenger_contacts.phone_hash.

## 2. ★ 평문으로 남은 S1·S2 (보완 대상)
| 테이블.칸 | 등급 | 상태 | dev 건수 |
|---|---|---|---|
| **businesses.portone_api_secret · portone_webhook_secret · popbill_secret_key** | S1 | **평문**(응답에서만 `SECRET_HASH_KEYS` 로 뺌) | 0 |
| platform_settings.portone_webhook_secret | S1 | 평문 | — |
| **q_record_rows 의 `secret` 타입 칸 값(Q info «비밀» 항목)** | S1 | **평문** — 모델 주석 «평문 저장 후 권한별 마스킹 (1차 — 향후 KMS)». `secretMask.js` 가 «진짜 비밀은 Q info secret 에 둔다» 고 안내하는 바로 그 자리 | 행 565(타입별 미집계) |
| users.refresh_token (옛 칸) | S1 | 평문 칸 남음 | 9 |
| business_members.invite_token · clients.invite_token · project_clients.invite_token · 각 share_token · survey token · signature_requests.token · name_cards.public_token | S1(링크 열쇠) | 평문 — 주소에 들어가는 열쇠라 조회용으로 평문 비교 | 다수 |
| businesses.bank_account_number · bank_account_name · swift_code · tax_id | S2 | 평문(청구서에 찍히는 값) | 1·2 |
| platform_settings.bank_account_number · biz_registration_no | S2 | 평문(우리 회사 값 — 공개 청구서 표시용) | — |
| clients.biz_tax_id · invoices.recipient_business_number · invoices.bank_snapshot · payments.tax_invoice_data | S2 | 평문 | — |
| **business_members.monthly_salary** | S2 | 평문 | 0 |
| **signature_requests.signature_image_b64 · documents.signature_data · quotes.signature_url** | S2(서명) | 평문 | 104 |
| q-note `voice_fingerprints` · `speaker_embeddings` (목소리 지문) | S2(생체) | SQLite 평문 BLOB | — |

## 3. 평문 S3 (연락·위치 개인정보)
users.email·phone·secondary_email · clients.phone·invite_email·billing_contact_*·tax_invoice_email · client_contacts.email·mobile·phone·address(11) · name_cards.mobile·phone·email·address · contact_inquiries.from_email·from_phone · workspace_inquiries.email·phone · messenger_contacts.phone_e164 · payroll_people.email · diagnosis_responses.email · survey_recipients.email · email_* 의 주소 칸 · audit_logs.ip_address · refresh_tokens.ip_address·user_agent · signature_requests.signed_ip · guest_links.last_used_ip · feedback_items.user_agent · push_subscriptions.user_agent · calendar_events.location.
- 이메일은 로그인·초대 매칭·메일 수신 분류에서 **같음 비교·검색**에 쓰인다(예: `me_invites.js` `lowerIn(invite_email, addrs)`).

## 4. 자유 글 안의 비밀 (칸 이름으로 못 잡음)
- 업무·채팅(messages 1,587)·문서·메모·메일 본문(email_messages 12,487)·업무 노트 — 사용자가 «서버 비번: …» 을 적으면 **평문 저장, 워크스페이스 멤버가 읽음**.
- 현재 장치: `services/secretMask.js` — **외부 AI 프롬프트로 나갈 때만** 가림(저장은 평문, 스스로 «보관소가 아니다» 라고 적어 둠). 서술형·이미지·첨부는 못 잡음.
- 번역 캐시(`messages.translations`·`email_messages.translations`)·임베딩(`kb_chunks.embedding`·`email_messages.faq_embedding`)은 원문 사본이다.
- **Cue 대화 기록(`cue_turns.q`·`a` — 2026-12-14 추가)** — S4. 질문과 답(답에는 업무·메일·채팅 내용이 요약돼 들어간다)을 평문으로 둔다. 읽는 사람은 **본인뿐**(대표·관리자·대리 로그인 못 봄), 멤버에서 빠지면 바로 닫히고 30일 뒤 지움 · 본인이 한 대화/전체 지우기. 붙인 파일은 번호·이름만(본문 없음). 개인정보 처리방침에 «AI 대화 보관» 문구가 필요한지 운영 반영 전 확인(설계 §6 끝).

## 5. 저장소 단위
| 저장소 | 상태 |
|---|---|
| MySQL planq_dev_db / 운영 DB | 칸 단위 암호화는 1절만. 디스크(볼륨) 암호화 없음(`lsblk` LUKS 0) |
| 업로드 파일 `dev-backend/uploads` (dev 1.2G) | 평문 파일. 고객이 S3 를 고르면 그쪽 설정 |
| Q note `q-note/data/qnote.db` (SQLite) + `uploads`(녹음) | 평문(녹취·요약·목소리 지문) |
| **운영 DB 백업** `scripts/backup-planq-prod-db.sh` | `mysqldump | gzip` **평문 압축** → `scp` 로 **dev 서버** `/home/irene/backups/cross-backup/prod-planq/` 에 복사. 즉 운영 고객 데이터 전체가 dev 서버에 평문으로 있다 |
| 암호화 키 | `EMAIL_ENCRYPTION_KEY` 하나가 모든 S1 을 푼다 · 같은 `.env` 파일(같은 서버)에 있다 · 회전 스크립트 `scripts/reencrypt-secrets.js` 있음 |

## 6. 고객에게 이미 말하고 있는 것 (`/security` · `SecurityPage.tsx` · landing.json `securityPage.*`)
- «민감 정보 암호화 저장 — 메일 앱 비밀번호·외부 연결 토큰·**결제 연동 비밀값**·환불 계좌는 AES-256 으로 암호화해 저장»
  → **결제 연동 비밀값 중 포트원·팝빌 3칸은 평문**(2절). Stripe 만 맞다. 지금 문구가 사실보다 넓다.
- «2FA·SSO·ISMS 아직 없음» 은 정직하게 적혀 있다.
