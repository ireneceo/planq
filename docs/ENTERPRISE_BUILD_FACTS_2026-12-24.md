# 구축형 설계용 사실 (2026-12-24, HEAD ed7b3ea0e, [Opus] 실측). «확인 못 함» 은 그대로 둔다.
## 지금 코드 (옛 문서와 다른 것은 ★)
- 설치: Dockerfile·compose·설치 스크립트 0. Node 20.20.2 · Python 3.12.3 · MySQL 8.0.46. 크기: backend node_modules 578M · q-note venv 1.5G · puppeteer 크롬 1.9G. 첫 플랫폼 관리자 생성 도구 없음(create-test-accounts.js 뿐). prod-ecosystem.config.js 는 낡음(3002/8001, /opt/planq/prod-*). PDF·Word 내보내기는 puppeteer.
- 빈 DB 설치 실측: 확인 못 함 — dev DB 계정은 새 DB 를 못 만들고, 개인 mysqld 는 서버 보안설정(AppArmor)이 막음. 그래서 «빈 DB 에서 처음부터 서는가» 는 한 번도 증명된 적 없음.
- ★DB 변경: scripts/migrate-*.js 214개, deploy-planq.sh(2158줄)가 207종을 인라인 호출 + backfill/seed/fix 13종. 순서가 sync-database.js(alter:true, 모델에 없는 컬럼 DROP) 앞/뒤/재시작 뒤 세 자리로 갈리고 순서가 틀려 사고 난 기록이 주석에 여럿. 적용 기록 표(schema_migrations) 없음 — 매 배포마다 전부 다시 돌림(멱등 가정). 일부는 --apply 인자. dev-backend/migrations 폴더에 2026-05 파일 2개(미사용). scripts/schema-snapshot.json 261표(dump-schema.js), dev DB 263표 924MB.
- 자동 롤백 없음(create_backup 은 .env 사본·코드 등, 되돌리기는 안내 문구). 점검 모드 middleware/maintenance.js 있음.
- ★로그인 감사: 있음 — services/authAudit.js(login 성공/실패/logout/refresh 재사용, dev 원장 login 58,295·실패 298). business_id NULL 이라 플랫폼 관리자 화면(AdminAuditLogsPage, GET /api/admin/audit-logs)에서만 보임. «없는 이메일» 실패는 일부러 행을 안 만듦. 가드 auditcover 래칫: 감사 없는 변경 라우트 84(attendance 8, guest_subscribe 4, calendar_sync 3, conversations 3, cue 3 …), auditentry 0. 회사 관리자용 감사 화면·내보내기 없음(확인한 범위).
- 감사 보관: 플랫폼 행 7년(enterprise 값) · 지우기는 RETENTION_PURGE_APPLY=1 일 때만.
- 우리 직원 접근: 대리 로그인 POST /api/admin/users/:id/impersonate — 30분, 감사 강제 기록. 사유 입력·고객 승인·고객이 보는 기록 없음. 2FA 없음(코드 0건). SSO 없음(saml/oidc/ldap 0). 외부 로그인은 Google·Apple(oauth/core.js 공용 상태, Apple 은 id_token/JWKS 검증 코드 있음). 이메일 코드 로그인 auth_login_code.js.
- 비밀 열쇠: EMAIL_ENCRYPTION_KEY(메일 계정·비밀 칸 암호화) — .env 를 잃으면 백업해도 못 푼다. 비밀 생성은 generate-prod-secrets.sh.
- ★가입: 가입 = 계정만, 워크스페이스는 «시작하기» 에서 따로(services/workspaceCreate). 공개 가입 끄는 스위치 없음. 참여 신청·승인(joinPolicy) 있음.
- 결제·체험: services/plan.js getBusinessPlan 의 결제 면제 분기(billing_exempt, exempt_plan, until) — active=true 로 모든 게이트 통과. 자정 cron 체인이 결제·체험·리퍼럴·원가 알림·SEO·랜딩 방문 등 전부 한 함수에 묶임(server.js 820-980), 끄는 것은 PLANQ_CRON_DISABLED=1 «전부 끔» 하나(스테이징용) — 업무 스냅샷·반복 업무까지 같이 꺼짐. PLANQ_OUTBOUND_DISABLED=1 도 있음. 둘 다 운영 .env 에 있으면 배포가 멈춤.
- 스위치: *_ENABLED env 가 흩어짐(17종). «이 설치에서 되는 기능» 을 알려 주는 API 한 곳 없음.
- ★주소: utils/appUrl.js 한 곳 + 가드 appurl 로 APP_URL 폴백 65곳 정리 끝. 남은 planq.kr 문자열 백엔드 107줄(메일 주소·OG·알림 링크 SAME_DOMAINS 등)·프론트 26파일. VAPID_SUBJECT 는 env 가능.
- 시간대 Asia/Seoul 160줄(9월 81). Google Fonts CDN(index.html, CSP). CSP connect-src https: wss: 전체 허용.
- 파일: 로컬 uploads 경로 고정(코드 20여 곳 path.join(__dirname,'..','uploads')), 경로 env 없음. s3Storage.assertSafeEndpoint 가 https 필수·사설 IP 차단 → 사내 MinIO 불가.
- 백업: 저장소의 운영 백업 스크립트는 DB 덤프만(매일 + dev 서버로 복사). 첨부(uploads)·Q Note(q-note/data: SQLite qnote.db + data/uploads 음성·문서)·.env 는 백업 범위에 없음. 운영 서버에 별도 백업이 있는지는 확인 못 함. 복구 리허설 기록 못 찾음.
- AI: services/llm.js 한 곳 + OPENAI_API_BASE 로 교체 가능, 임베딩도 같은 base. q-note 는 openai SDK. 키 없으면: routes/cue.js:127 «안내 챗봇 점검 중입니다» 라는 사실과 다른 문구 여전, 번역은 fallback:true reason llm_disabled, 화면이 «AI 연결 안 됨» 을 말하는 공통 처리 없음. D91: AI 는 우리가 계속 제공(고객 구독·키 연결 옵션 지금 안 만듦. 다시 볼 때 = 고객이 «우리 회사 AI 계정으로만» 실제 요구).
- 받아쓰기: q-note/services/deepgram_service.py·deepgram_prerecorded.py + dev-backend/routes/voice.js 가 Deepgram 주소 고정. 제공자 추상화 없음. Soniox 와 품질 비교 시험 스크립트 있음(q-note/scripts/stt_vendor_bench).
- Deepgram 자체 설치(공식 문서): NVIDIA GPU, 라이선스 서버와 통신(License Proxy) 필요 — 완전 폐쇄망은 담당자 문의. 한국어 모델 자체설치 지원·가격은 확인 못 함.
- 푸시: 웹 푸시(VAPID, 스스로 발급 가능, 서버가 fcm/mozilla/apple 푸시 서버로 나가야 함) · 네이티브 apns_sender/fcm_sender 는 PlanQ 의 APNs .p8·FCM 키 필요 → 고객 서버에 우리 키를 두면 안 됨. 토큰은 앱(번들 app.planq) 소유자 키로만 보낼 수 있음.
- 모바일 앱: Capacitor 7 원격 껍데기. server.url 빌드 때 고정(CAP_SERVER_URL), allowNavigation 없음, 오프라인 화면(errorPath)도 서버 주소를 빌드 때 박음, iOS associated domains·Android assetlinks host 는 planq.kr 고정, 구글/애플 로그인 돌아오기도 planq.kr 전제, 위젯·공유받기·도착확인 플러그인도 서버 주소 사용. 앱 최소 iOS 15. 앱은 이미 스토어에 나가 있거나 심사 중(1.0.1 심사 관련 카드 열려 있음).
- 데스크탑 앱(Electron 1.2.2): origin.json 빌드 때 고정, 자동 업데이트 주소도 같은 출처.
- 선례: Mattermost 는 스토어 앱 하나 + 서버 주소 입력, 스토어 앱 푸시는 회사가 운영하는 푸시 중계(HPNS) 로만 감. 알림에 메시지 ID 만 싣고 앱이 고객 서버에서 본문을 받는 «ID only» 방식 제공. 폰이 고객 서버에 닿아야 함.
- Apple 지침(요약으로 확인, 원문 글자 대조는 못 함): 2.1 심사용 살아 있는 데모 계정·서버 필요 · 4.3(a) 같은 앱을 여러 번들로 내지 말 것(고객별 앱 복제 불리) · 4.2.6 · 4.8 기존 기업 계정으로 로그인하는 업무 앱은 다른 로그인 제공 의무 예외 · 3.1.3(c) 조직에 직접 판매하는 기업 서비스는 앱 밖 구매분 접근 허용 · 5.1.1(v) 앱에서 계정 만들기를 하면 앱 안 삭제 필요.
- 웹 설치(PWA): 지금도 됨(HTTPS 필요). iOS 웹 푸시는 홈 화면 설치 + 푸시 서버로 나갈 수 있어야 함.
- 헬스체크 scripts/health-check.js 2246줄은 시험 계정·워크스페이스를 만든다 → 고객 서버에 그대로 못 줌. prod-diagnose.sh 53줄 환경 진단만.
- 데이터 내보내기: routes/export.js(회사 전체 zip — 관리자, 파일+문서, 개인 L1 제외). 업무·대화·고객·청구 데이터까지 담는지는 화면/코드 머리말상 «파일+문서» 로 보임.
- CUE 스테이징(scripts/cue-staging.sh) = 별도 DB·포트로 같은 코드를 띄우는 선례 있음.
- 사람: Irene(CEO/기획) + lua(PM/개발) + AI. 운영 유료 고객 수는 확인 안 함. 옛 문서 «인력 1명, 5×8 + 2영업일 이상 못 지킴».
- 지난 한 달 커밋 1,132개(11-26 이후) — 제품이 매일 여러 번 바뀜.
- 모바일/데스크탑/서버 버전이 어긋날 때의 최소 버전 협상(앱↔서버)은 못 찾음.
## Enterprise 문구 (운영 planq.kr 에 실제로 나가 있음을 curl 로 확인)
- config/plans.js:182 sso:true, :186 sla '99.9', :185 dedicated_manager; basic sla '99.0', pro '99.5'.
- 설정 > 플랜 비교표: enterprise 는 표에서 제외되지만(PlanSettings.tsx:116), 표의 «SSO (SAML)» 줄은 전부 «—», «SLA» 줄은 Basic 99.0%·Pro 99.5% 로 고객에게 보임. 아래 Enterprise 카드(:755-770)는 «SLA 99.9%+ 보장 · 전담 도입 매니저 · 24/7 지원 · SSO · 데이터 지역 선택 · 감사 로그 · 커스텀 통합» 을 로그인한 고객 모두(앱 제외)에게 보임. 데이터 지역 선택 기능 없음, 24/7 못 지킴.
- 이용약관 제8조(legal.json ko/en :211, 공개 페이지): «서비스 플랜별 SLA (Basic 99.0% / Pro 99.5% / Enterprise 99.9%) 가용성을 보장합니다.» — 측정 장치·보상 규정은 못 찾음(가동률 감시 장치 없음).
- 반대로 공개 보안 페이지(landing.json notYet)는 «2FA·SSO·ISMS 는 아직 없습니다» 라고 맞게 말함 → 서로 모순. 요금 페이지 FAQ 는 «50명 넘으면 따로 협의» 만.
- 약관 변경은 고지 기간 규칙이 있음(scripts/check-policy-notice-lead.js).
## 옛 문서 할 일 전부 (반드시 새 문서 번호로 옮기거나 «안 함+이유», 이미 «끝» 은 근거)
O = docs/ONPREM_DESIGN.md, R = docs/CUSTOM_WORKSPACE_ONPREM_REVIEW_2026-11-26.md
O0-1 마이그레이션 원장화(미착수) · O0-2 감사 구멍 + 가드(대부분 끝: 로그인·가드 있음, 잔여 84) · O0-3 기능 스위치 API + 꺼짐 문구(미착수) · O0-4 도메인·브랜드 하드코딩(APP_URL 끝, planq.kr 107줄 잔여)
O1-1 라이선스 · O1-2 Docker 이미지·오프라인 번들 · O1-3 설치 스크립트·사람용 가이드·첫 관리자 CLI · O1-4 업데이트 번들+자동 롤백 · O1-5 진단 번들·온프렘 헬스체크 · O1-6 백업/복구 셋 + 리허설 · O1-7 온프렘 버전 브랜치·릴리스노트
O2-1 SSO(OIDC, SAML 요구 시, LDAP 안 받음) · O2-2 STT 어댑터 · O2-3 LLM 연결 검증 키트 · O2-4 네이티브(비컨테이너) 설치 · O2-5 S3 호환 저장소 검증(사설 주소 허용)
O5.1 감사 기록이 지워짐(보관 무기한/고객 정책값) · O5.2 sync alter 금지 · O5.3a VAPID_SUBJECT · O5.3b 시간대 하드코딩 env · O5.3c 폰트 동봉 · O5.3d CSP 조이기 · O5.4a 설치 절차서 다시 쓰기 · O5.4b 첫 관리자 · O5.4c 시드 순서(위키·platform_settings·양식) · O5.5a 메일 발송 기본 꺼짐 후 SMTP 확인하고 켜기 · O5.5b 흩어진 env 스위치 모으기 · O5.6 헬스체크 부작용 · O5.7 카탈로그 거짓말 · O5.8 앱 못 씀 고지 · O5.9 백업 범위 · O5.10 운영 규모 측정(미측정)
O2.2 구축형에서 숨길 것: 랜딩·요금제·블로그·SEO 생성, 소셜 로그인·구글 연동, 결제 링크, 게스트 링크 기본 OFF, 위키 캡처, 푸시 열 · O3.2 시계 되돌리기 방어(경고만) · O6 가격·계약 구조와 받지 말 조건 · O1장 계약 경계 문장 · O부록A 서버 사양
RA(기존 SaaS 회사별 맞춤 표): RA1 정적 격리 검사 잔여 17건 · RA2 설문 응답→사건·업무(끝: docs/INTAKE_AUTO_CASE_DESIGN.md 구현·intake_cases) · RA3 공개 문의 폼 설문 열 재사용 · RA4 사용자 정의 필드 · RA5 회사별 처리 단계 층(b안) · RA6 유형별 기본 컨펌자 · RA7 역할 묶음(models/MemberRole 가 생김 — 확인할 것) · RA8 색 테마 · RA9 로그인 화면 브랜딩 · RA10 고객사 도메인 · RA11 회사 메일 주소로 발송
RB: RB1 프로세스 구성 설치용 하나로(포트·경로 env, prod-ecosystem 낡음) · RB2 설치판 스위치로 결제·체험·SEO cron 끄기 · RB3 DB 원장+빈 DB 설치 검증 · RB4 UPLOAD_DIR env + 사설 주소 S3 · RB5 컨테이너·설치기 · RB6 소셜 버튼 숨김 · RB7 메일 주소·브랜드 env/DB · RB8 사내 LLM 검증 · RB9 받아쓰기 끄기 스위치/어댑터 · RB10 앱 푸시 중계 또는 키 · RB11 결제·플랜 스위치+라이선스 · RB12 폰트 동봉·태그 끄기 · RB13 진단 묶음 · RB14 주소 하드코딩+가드(끝: appurl) · RB15 사내망 http secure 쿠키 확인 · RB16 폰 앱 서버 고르기 · RB17 데스크탑 앱 · RB18 첫 관리자·공개 가입 막기 · RB19 업데이트·롤백 · RB20 백업·복구 · RB21 같은 코드·스위치 하나
R 파일럿 조건: RP1 인터넷 끊은 시험 서버 실측(로그인→접수→업무→첨부→재시작 유지) · RP2~RP6(스위치/주소·메일/백업 리허설/원장+라이선스/계약서 문구+의향서) · RP7 문의 오면 전용 클라우드 먼저 제안(→ 지금 Irene 이 «구축형 하나 + 선택 2개» 로 통일) · RP8 데스크탑 앱 공개 안내 보류(서명 후)
