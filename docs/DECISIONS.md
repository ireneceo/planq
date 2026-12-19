# 정책 결정 목록 — PlanQ (COLLAB_GUARD_PLAN.md 4단계 · 2026-12-16 시작)

> 갈림길에서 **고른 것만** 적는다(Irene 지시·Fable 판정으로 정한 동작·정책 · 살아 있는 것 50개 안쪽 · 모든 고침을 적지 않음).
> 새 지시가 아래 «살아 있음» 항목과 반대이면 **고치기 전에 먼저 짚는다** — «N번 결정(날짜·정한 사람)과 반대입니다».
>   옛 결정을 알고 바꾸는 지시가 분명하면 그대로 진행하고, 같은 커밋에서 옛 항목 상태를 «바뀜→새 번호» 로 고친다. 모르고 한 지시 같으면 ⏸ 질문 하나.
> 형식: 번호 · 날짜 · 정한 사람 · 결정 · 까닭 · 지키는 곳 · 상태 · 출처. 근거(날짜·원문)가 있는 것만 적는다 — 자세한 계약은 «지키는 곳» 의 규칙 파일이 정본이다.
> 씨앗(2026-12-16): `.claude/rules/*.md` 의 Irene 지시·«권고대로»·Fable 판정 박제 + `docs/FABLE_GATE_QUEUE.md` + 커밋 e0bf272f5.

| # | 날짜 | 정한 사람 | 결정 | 까닭 | 지키는 곳 | 상태 | 출처 |
|---|---|---|---|---|---|---|---|
| D1 | 2026-08-29 | Fable(Irene 신고) | Q note 실시간 번역은 부분 번역을 따로 쏘지 않고, 발화 commit 을 앞당겨(구두점+50자·200자·10초) 한 벌 파이프라인으로 번역한다 | 같은 글 두 번 번역·화면 글자 튐·공식 2벌 | q-note 실시간 commit 술어 → `_enrich_and_persist` | 일부 바뀜→D41 | 커밋 e0bf272f5 · Irene «긴 말 다 할때까지 계속 번역 안나와서» |
| D2 | 2026-09-07 | Irene | 업무 의뢰 명세(description)는 작성자만, 결과물(body)은 담당자만 고친다 — owner·admin 도 예외 없음 | «owner든 admin이든 누구든 그 기준이 맞는 거 아냐?» | `.claude/rules/qtask.md` 필드 권한 | 살아 있음 | rules/qtask.md |
| D3 | 2026-09-12 | Irene | 승인·컨펌을 다 받으면 바로 완료가 아니라 «승인완료»(done_feedback) 단계를 완료 앞에 둔다 | «담당자가 확인을 못하잖아» | `.claude/rules/qtask.md` | 살아 있음 | rules/qtask.md (09-12 부활) |
| D4 | 2026-09-13 | Irene | 고객·외부로 메일이 나가는 버튼은 ConfirmDialog 로 **보낼 주소를 적어** 묻는다 · 주소가 없으면 비활성+이유 | «확인을 받아» — 어디로 가는지 모르면 확인이 아니다 | CLAUDE.md «외부 발송은 확인을 받는다» | 살아 있음 | CLAUDE.md |
| D5 | 2026-09-23 | Irene | «지금 결제하고 1개월 추가» 는 선불 상품 — 첫 기간만 2개월, 카드 자동구독 불필요 | «자동구독이 중요한게 아니라 결제를 시키는 것이 중요» | `.claude/rules/billing.md` | 살아 있음 | rules/billing.md |
| D6 | 2026-10-09 | Irene(«권고대로» D2) | «나만 보기» 는 owner/admin 에게도 닫힌다 — 문서·파일·Q info·일정·업무 같은 선 | 관리 행위 중 볼 수 없는 것은 수정·삭제도 못 한다 | `.claude/rules/security-detail.md` | 살아 있음 | rules/security-detail.md |
| D7 | 2026-10-09 | Irene | 체험 플랜은 가입 때 고른다(혼자 Starter · 팀 Basic · 큰 팀 Pro) · 모르는 값은 starter | «처음에 혼자 쓸지 말지 선택 가능한거 아니야?» | `config/plans.newTrialBusinessFields` · 가드 trialplan | 살아 있음 | rules/billing.md |
| D8 | 2026-10-09 | Irene(«권고대로» A)·Fable 설계 | 체험 중 결제는 체험 끝나기 전에 해지하면 전액 환불(워크스페이스당 1회) | «체험기간엔 환불 가능» 으로 결제 유도 | `billing.trialRefundability` · docs/TRIAL_REFUND_DESIGN.md | 살아 있음 | rules/billing.md |
| D9 | 2026-10-12 | Irene | 업무도 문서와 같은 공개 범위·보안등급을 쓴다 | «기존 기능 그대로 반영해야지» | `tasks.vlevel`·`security_level` · rules/security-detail.md | 살아 있음 | rules/security-detail.md |
| D10 | 2026-10-16 | Irene·Fable 판정 | Cue 가 고객 대화방에 답할 때 재료는 그 고객에 연결된 것뿐 | «고객은 연결된 곳만 보이는 거야» | `.claude/rules/security-detail.md` | 살아 있음 | rules/security-detail.md |
| D11 | 2026-10-16 | Irene·Fable | 관리자 아닌 멤버는 참여한 프로젝트 ∪ «전체 공개» 프로젝트만 본다 | «관리자 아닌데 모든 프로젝트가 나오고 있어» | `access_scope` · rules/security-detail.md | 살아 있음 | rules/security-detail.md |
| D12 | 2026-10-16 | Irene | 고객이 같은 계정으로 멤버가 되면 «멤버가 이긴다» | «멤버 가입했는데 그대로 고객이야» | `services/clientToMember.promoteClientToMember` | 살아 있음 | rules/security-detail.md |
| D13 | 2026-10-22 | Irene·Fable 설계 | 피드백·문의는 플랫폼관리자 승인(진행대기)을 거쳐야 개발에 들어간다 | «검토중을 무조건 거쳐야 해» | `services/feedbackStatus` | 바뀜→D46 | rules/org-feedback.md |
| D14 | 2026-10-23 | Irene | 응답에 싣는 사람 이름은 워크스페이스 표시명이다(실명 아님) | «담당이 실명이 나와 … 다시는 이런 요청 안하게» | `.claude/rules/security-detail.md` | 살아 있음 | rules/security-detail.md |
| D15 | 2026-10-23 | Irene·Fable 설계 | 서명·확인 요청이 살아 있는 문서는 «나만 보기»(L1)가 될 수 없다 — 바닥 L2 | «회사이름으로 서명하면 개인이 마음대로 나만으로 하면 안되는» | `.claude/rules/qdocs.md` | 살아 있음 | rules/qdocs.md |
| D16 | 2026-10-23 | Irene·Fable 설계 A+D | 서명 완료 계약서 → 청구서 초안은 «청구 조건» 이 적혀 있을 때만 (AI 가 본문을 읽지 않음) | «매번 ai가 살펴보지 않고» | `post_billing_terms` · rules/qdocs.md | 살아 있음 | rules/qdocs.md |
| D17 | 2026-10-29 | Irene(«권고대로»)·Fable 설계 | 피드백이 접수되면 AI 가 원인·고칠 방법만 조사해 관리자 상세 칸에 붙인다 — 그 칸 운영 쓰기 상시 승인 | 처리 속도 · 알림·답장은 사람 몫 | `scripts/feedback-triage.js` · docs/FEEDBACK_AI_TRIAGE_DESIGN.md | 살아 있음 | rules/org-feedback.md |
| D18 | 2026-11-06 | Irene·Fable | 대화방 목록·접근: owner/admin 은 프로젝트·고객 방 전부, 멤버는 참여한 방만 | 멤버에게 남의 방이 보임 | `access_scope.participantOnlyScope` | 살아 있음 | rules/security-detail.md |
| D19 | 2026-11-08 | Irene·Fable decision C 중 A | AI 앱은 새 메일을 «초안» 까지만 만든다 — 실제 발송은 Irene 정책 승인 + Fable 설계 뒤 | 외부 발송은 되돌릴 수 없다 | `create_mail_draft` · rules/ai-agent.md | 바뀜→D58 | rules/ai-agent.md |
| D20 | 2026-11-10 | Irene | 반복 설정을 바꾸면 오늘까지의 회차는 건드리지 않고, 바꾸는 즉시 새 회차를 만든다 | «과거 지연된 업무들 다 없어졌어» | `.claude/rules/qtask.md` | 살아 있음 | rules/qtask.md |
| D21 | 2026-11-10 | Irene·Fable | 메일 «답변 필요» 폴더는 귀속(할 일) 축 — 담당 아닌 사람에게는 안 나온다 | «주소에 담당자 넣으면 … 담당아닌 사람은 안나와야» | `.claude/rules/qmail.md` ⑨ | 살아 있음 | rules/qmail.md |
| D22 | 2026-11-15 | Fable 결정 B | 윈도우 앱 공개는 Microsoft Store(MSIX) — 무서명 설치본은 비공개 파일럿 링크만 | 인증서 없이 공개 배포 경로 확보 | `.claude/rules/desktop-app.md` | 살아 있음 | rules/desktop-app.md |
| D23 | 2026-11-15 | Irene·Fable | 고객 한도 = 초대를 받아 입장한 고객만(정보만 넣은 고객은 안 셈) | «Q sales에 나오는 고객은 DB일 뿐인데» | `services/clientQuota.js` | 살아 있음 | rules/qsale.md |
| D24 | 2026-11-15 | Irene(«권고대로» ①)·Fable 설계 | 문의·피드백에는 고정 문구 접수 확인만 자동 — AI 답 자동 발송은 만들지 않는다 | 사람 확인 없는 외부 발송 막기 | `.claude/rules/org-feedback.md` | 살아 있음 | rules/org-feedback.md |
| D25 | 2026-11-17 | Irene(«권고대로»)·Fable 설계 | 메일 팝아웃은 연 워크스페이스에 고정된다(워크스페이스 단일 정본의 예외 ①) — 다른 팝아웃은 같이 바뀜 | «옆에 두고 봐야 하는 일이 자꾸 생기는데» | `.claude/rules/workspace.md` | 살아 있음 | rules/workspace.md |
| D26 | 2026-11-18 | Irene(«권고대로»)·Fable 설계 | Drive(파인더)에서 지우면 PlanQ 휴지통까지만, 고치면 새 내용 + 옛 판 보관 | «올라가기만 하고 … 무용지물» | docs/GDRIVE_FINDER_EDIT_SYNC_DESIGN.md §4 · rules/qfile.md | 살아 있음 | rules/qfile.md |
| D27 | 2026-11-18 | Irene(«권고대로» B)·Fable 설계 | 업무가 «요청» 인지는 만든 사람의 뜻으로 정한다 | «일정 짜느라 업무를 다 추가하면 … 다 요청으로 들어가» | docs/TASK_REQUEST_INTENT_DESIGN.md §4 · rules/qtask.md | 살아 있음 | rules/qtask.md |
| D28 | 2026-11-18 | Fable 판정 A | AI 앱은 업무 참조(watcher)를 더할 수만 있고 빼기는 화면에서만 — 남의 볼 권한 회수 = HIGH | 권한 회수는 사람이 | `services/agent/registry.js` · rules/ai-agent.md | 살아 있음 | rules/ai-agent.md |
| D29 | 2026-11-24 | Irene·Fable 설계 | 프로젝트 대화방의 «프로젝트 멤버 자동 참여» 는 방마다 따로 정한다 | «같은 프로젝트여도 채팅방에 막 다 들어가면 안돼» | `.claude/rules/security-detail.md` | 살아 있음 | rules/security-detail.md |
| D30 | 2026-11-25 | Irene(«권고대로»)·Fable 설계 | 업무·채팅 첨부는 경로 사본(copy) — 원본을 지워도 열리고, 삭제 경고 숫자는 live 만 센다 | 첨부가 원본에 묶여 끊기지 않게 | docs/FILE_USAGE_DESIGN.md 결정 1·8·12 · `services/fileUsage.js` | 일부 바뀜(채팅)→D40 | docs/FILE_USAGE_DESIGN.md |
| D31 | 2026-11-25 | Irene(«권고대로» ①)·Fable 2회 | 무료 플랜 재도입(혼자+작은 규모) · 체험이 끝나면 잠그지 않고 무료로 · 무료 숫자를 내리는 것은 Irene 결정 | «우리도 무료로 사용하기가 필요한 것 같아» | `config/plans.js` free · `services/trial.expireTrialToFree` | 살아 있음 | rules/billing.md · docs/FREE_PLAN_PROPOSAL_2026-11-25.md |
| D32 | 2026-11-27 | Irene·Fable 설계 | 폰(≤640px) 상세 밴드2 는 한 줄 — 글자 버튼 1개 + 크게 보기 아이콘 1개, 나머지는 ⋯ (옛 «감기게» 를 바꿈) | «상단에 버튼들이 너무 많아서 보기가 어려운데» | `.claude/rules/ui-layout.md` | 살아 있음 | rules/ui-layout.md |
| D33 | 2026-11-27 | Irene | Cue 에게 맡긴 업무의 담당자 = 사용자가 한 말(말 안 하면 요청한 사람) | «누구한테 요청 넣어 달라고 하면 그 사람이 담당» | `.claude/rules/qtask.md` | 살아 있음 | rules/qtask.md |
| D34 | 2026-12-01 | Irene·Fable 설계 | 기밀은 팀 밖 어디에도 안 나간다 — 고객·게스트는 앱 안에서도 일반 밖 자료를 못 본다 | «기밀은 팀 밖 어디에도 안 나감» | docs/CONFIDENTIAL_TIGHTEN_DESIGN.md · rules/security-detail.md | 살아 있음 | rules/security-detail.md |
| D35 | 2026-12-05 | Irene(«권고대로»)·Fable 설계 | 업무 담당은 대표 1명 + 함께 하는 사람 N명(권한이 다름) | «모든 권한 같으면 이상해?» | docs/TASK_COLLABORATORS_DESIGN.md · rules/qtask.md | 살아 있음 | rules/qtask.md |
| D36 | 2026-12-07 | Irene(«권고대로»)·Fable 판정 | 확인요청·수정요청 뒤 «열어봄» 은 단계가 아니라 표시(고객 컨펌자 포함) | «단계 추가하면 불필요하겠지?» | docs/TASK_REVIEW_SEEN_DESIGN.md · rules/qtask.md | 살아 있음 | rules/qtask.md |
| D37 | 2026-12-07 | Irene(«권고대로» B)·Fable 설계 | 세금계산서 «결제 전 발행»(선발행)은 표시한 건만 발행 목록에 | «결제완료 전에도 세금계산서 발행 항목으로» | docs/TAX_INVOICE_PRE_ISSUE_DESIGN.md §6 · rules/qbill.md | 살아 있음 | rules/qbill.md |
| D38 | 2026-12-07 | Irene(«권고대로» B)·Fable 설계 v2 | 고객 보관·삭제 같은 고위험은 외부 AI 레지스트리 밖, 앱 안 Cue 전용 | «Cue 에게 사용자 권한만큼» | `services/cue_high_actions.js` · docs/CUE_HIGH_ACTIONS_DESIGN.md | 살아 있음 | rules/ai-agent.md |
| D39 | 2026-12-08 | Irene | 추천: 추천한 곳 1년 20% · 새 곳 첫 결제 1개월 더 · 요금제가 달라도 같은 처리 | «그냥 앞으로 1년 20% … 이렇게 하자» · «같은 프로세스로 가» | `config/plans.js REFERRAL_POLICY` · docs/REFERRAL_PROPOSAL_2026-12-08.md §6 | 살아 있음 | rules/billing.md |
| D40 | 2026-12-08 | Irene·Fable 설계 | 채팅 첨부는 원본을 따라간다(원본 휴지통 → 숨김, 복구 → 되살림) — 업무 첨부는 사본 그대로 | «모든 곳에서 삭제해야 하는 거 아니야?» | `services/chatAttachmentTrash` · rules/qfile.md | 살아 있음 | rules/qfile.md · D30 의 채팅만 뒤집음 |
| D41 | 2026-12-08 | Irene·Fable 설계 | 말하는 중에는 화면 전용 임시 번역을 보이고, 최종 번역·저장은 commit 한 벌 그대로 | «바로 바로 인지되게 나오다가 최종본은 마지막에서 수정» | `interim_translation` · rules/qnote.md | 살아 있음 | rules/qnote.md · D1 을 부분만 뒤집음 |
| D42 | 2026-12-08 | Irene(«권고대로») | 다국어 회의는 언어 2개 = 녹음 시간 1.5배 차감 | 스트림 수만큼 원가가 든다 | `billing_client.LANG_STREAM_QUOTA_FACTOR` | 살아 있음 | rules/qnote.md |
| D43 | 2026-12-08 | Irene | 메일 분류 학습은 적용 전에 묻는다(몇 건 옮겨지는지 보이고 «예» 해야 적용) | «하기 전에 자동으로 적용한다고 물어봐야지» | `.claude/rules/qmail.md` ⑦ | 살아 있음 | rules/qmail.md |
| D44 | 2026-12-11 | Irene(«권고대로»)·Fable 설계 | 사람 없이 규칙으로 나가는 자동 발송은 «켜는 순간» 이 확인 — 켤 때 전문을 보이고, 켜짐 상시 표시·한 번에 끔 | 메일마다 묻지 않되 모르고 나가지 않게 | CLAUDE.md «외부 발송» · docs/MAIL_AUTOACK_DESIGN.md | 살아 있음 | CLAUDE.md |
| D45 | 2026-12-14 | Irene·Fable 설계 | 고객방은 사람이 만든다 — 고객 추가·수락은 대화방을 만들지 않는다 | «고객은 그냥 통합해서 관리하는 경우가 많고, 1:1 필요하면 따로» | docs/CUSTOMER_ROOM_CREATION_DESIGN.md | 살아 있음 | rules/security-detail.md |
| D46 | 2026-12-15 | Irene·Fable 설계 | 피드백·문의 승인은 상황판 «끝까지 자동» 방이 AI 승인으로 한다(`approved_via='ai'`) | «알아서 승인하고 위 요청대로 해줘» | `scripts/feedback-ai-approve.js` · docs/FEEDBACK_APPROVAL_DESIGN.md §12 | 살아 있음 | rules/org-feedback.md · D13 을 바꿈 |
| D47 | 2026-12-15 | Irene·Fable 설계 | «특정 멤버»(L2+명단)도 명단 밖 owner/admin 에게 닫힌다 | 대표·관리자 열람 범위 | docs/ADMIN_VISIBILITY_DESIGN.md | 살아 있음 | rules/security-detail.md |
| D48 | 2026-12-15 | Irene(«권고대로»)·Fable 설계 | 다른 워크스페이스 링크(`?ws=`)는 그 브라우저 탭만 고정 — 데스크탑 앱은 옮기지 않는다(예외 ②) | «링크로 접속하면 데스크탑에서는 이동 안하는게 맞지 않아?» | `.claude/rules/workspace.md` | 살아 있음 | rules/workspace.md |
| D49 | 2026-12-15 | Irene·Fable 설계 | 업무 마감 알림은 업무 한 건에 설정 하나, 기본 꺼짐 | «중요한 건 일정처럼» | docs/TASK_REMINDER_DESIGN.md · rules/qtask.md | 살아 있음 | rules/qtask.md |
| D50 | 2026-12-15 | Irene(«권고대로»)·Fable 설계 | 가입 설문에 답하면 첫 결제 1개월분 20% 할인 | «답하면 첫달 20% 할인» | docs/marketing/SIGNUP_SURVEY_OFFER_DESIGN.md §9 | 살아 있음 | rules/billing.md |
| D51 | 2026-12-16 | Irene(«권고대로»)·Fable 설계 | 이메일 6자리 코드 로그인을 «추가» — 비번·구글·애플 유지, 링크 방식 아님, 패스키는 다음 | «비번 쓰는 방식 말고 이메일로 … 코드를 보내는 방식» | docs/EMAIL_CODE_LOGIN_DESIGN.md · rules/auth.md | 살아 있음 | rules/auth.md |
| D52 | 2026-10-11 | Irene | 카톡·WhatsApp «대화 내보내기» 파일은 파일 그대로 보관 — 대화를 Q talk 메시지로 풀거나 동기화하지 않는다 | «그냥 내보내기 기능만 할까? 앱들 편하게 이용하게» | `dev-frontend/src/utils/chatExport.ts` · 공유 받기 | 살아 있음 | 커밋 c9011e967 |
| D53 | 2026-12-17 | Irene(«Cue 겹침 확인하고 진행»)·Fable 설계 | 메신저 대화 → 업무는 사람이 내보낸 대화 파일에서 **후보만** 뽑는다(자동 등록·자동 완료 없음 · 메신저 자동 읽기 없음 · 파싱한 대화는 저장 안 함) — D52 위에 얹음 · 후보는 뽑은 사람만 봄 · 업무 추출은 모든 출처에서 원문을 «자료 울타리» 안에만 | 외부 글이 업무를 조종하지 못하게 · 상대방 대화 노출 최소 | docs/messenger-integration/STEP2_INBOUND_FOUNDATION_DESIGN.md §11 · `services/task_extractor.buildExtractionMessages` | 살아 있음 | 2차 검토 PHASE2_INBOUND_AGENT_REVIEW.md |
| D54 | 2026-12-17 | Irene(«권고대로»)·Fable 설계 | 푸시 허락 띠는 닫으면 기기에 영구 저장 — 14일 뒤 한 번 더, 두 번 닫으면 끝(옛 «보급 위해 새 탭마다 다시» 를 바꿈). 대신 맥락 권유 | 새 탭마다 다시 뜨는 띠가 가장 큰 짜증 | `PushPromptBanner.tsx` · docs/NOTICE_FATIGUE_DESIGN.md §2.5 | 살아 있음 | docs/NOTICE_FATIGUE_DESIGN.md |
| D55 | 2026-12-17 | Irene(«권고대로»)·Fable 설계 | «전체» 방 공지: 방 음소거를 넘는 것은 유지, 직원은 공지의 푸시·메일만 끌 수 있고 앱 안 기록은 남는다. 대표가 «중요» 를 붙인 공지(워크스페이스당 주 2회)는 개인 끔을 넘는다 | 직원은 조용히 · 대표는 꼭 알릴 길 | docs/NOTICE_FATIGUE_DESIGN.md §2.2 (2단계 구현) | 살아 있음 | docs/NOTICE_FATIGUE_DESIGN.md |
| D56 | 2026-12-17 | Irene(«권고대로»)·Fable 설계 | 광고성 수신 동의 칸은 지금 만들지 않는다 — 대신 «광고성 글은 푸시·메일·메신저로 보내지 않는다 · 거래 고지에 권유 문장을 섞지 않는다» 를 규칙으로. 광고 발송 계획이 서면 그때 3단계(동의·2년 재확인·(광고)·수신거부) | 보낼 광고 없이 묻는 것 자체가 귀찮음 + 동의 받으면 재확인 의무 | docs/NOTICE_FATIGUE_DESIGN.md §2.4 | 살아 있음 | docs/NOTICE_FATIGUE_DESIGN.md |
| D57 | 2026-12-17 | Irene(«Fable 체크해»)·Fable 판정 A | 갱신도 기간 끝 7일(연간 14일) 전에 청구서를 미리 만들고 안내(앱·메일 · D-1 · 기간 끝) — 자동 결제는 아니다(D5 그대로). 예약 플랜 변경이 걸린 곳은 미리 청구하지 않고 안내만 | 카드로 냈어도 기간이 끊긴 뒤에야 계좌 안내만 가던 것(지메이트 12-17) | docs/RENEWAL_EARLY_BILL_DESIGN.md · services/renewalEarly.js | 살아 있음 | rules/billing.md |
| D58 | 2026-12-19 | Irene(«권고대로»)·Fable 설계 | AI 앱이 저장된 새 메일 초안을 보낼 수 있다 — 별도 동의(`mail_new:send`)·스위치·미리보기 후 동의·받는 사람 수·시간당 한도. 전달은 여전히 초안만 | «메일이 가지 않아» — 안 열면 AI 가 다른 메일 연결로 보내 기록이 안 남는다 | docs/AGENT_MAIL_NEW_SEND_DESIGN.md · rules/ai-agent.md | 살아 있음 | 방 2151a52a |
| D59 | 2026-12-19 | Irene(«권고대로» 가·가·가)·Fable 설계 | 이어지는 업무(바통): 업무 상태(`status`)는 건드리지 않고 «앞 업무 대기 중/시작 가능/순서 어긋남» 은 서버가 계산하는 칩으로 · 확인자 있는 앞 업무는 승인완료(done_feedback) 때 넘긴다 · 앞이 안 끝나도 다음 업무 시작은 막지 않는다(경고만) · 알림은 다음 담당자 한 사람에게 한 통 | 지금 `waiting` 은 «요청 확인 뒤 시작 전» 뜻이라 «막힘» 을 얹으면 확인필요·목록이 갈라진다 · «바로바로 알아야 해 — 누가 끝냈다고» | docs/TASK_BATON_DESIGN.md · services/taskBaton/ · rules/qtask.md «이어지는 업무» | 살아 있음 | 방 cfbfe573 |
| D60 | 2026-12-19 | Irene(과금 정책 확정)·Fable 설계·계산 | 카카오톡·WhatsApp 업무 알림은 **선택 기능·기본 꺼짐**(대표가 켠 워크스페이스 + 번호 연결한 사람만 · 5분 안 읽은 중요 알림만) · 유료 플랜 월 포함량 + 충전식 알림 크레딧(1크레딧 = 기준 1통, 나라별 1/3/6, 표에 없는 나라는 안 보냄) · 소진 시 메신저만 멈추고 푸시·메일 그대로 · 체험·무료 0통 · 결제·체험 안내는 우리 비용(차감 없음) · 숫자는 Fable 제안 → Irene 확인 | 무제한 포함은 비용 천장 없음 · 단일 단가는 고가국 역마진 | `config/messengerRates.js` · `services/messenger/credits.js` · `services/messenger/creditPurchase.js` · `.claude/rules/db-schema.md` 메신저 알림 크레딧 | 살아 있음(숫자 12-19 Irene «권고대로» 확정 — 포함량 30/150/400/1,000 · 300=12,000원/$12 · 1,000=36,000원/$36 · 12개월 · 7일·미사용 전액 환불 · 판매는 스위치 `MESSENGER_CREDIT_SALES` 기본 꺼짐 — 약관 조항(12-19 Irene «권고대로» 문안: 제3조 2줄·제4조 1줄, «판매 시작일부터 적용»)이 운영에 나간 뒤 **7일 이상 지나고**(제13조) Irene 확인·실발송 준비(S3) 뒤 운영에서 켬) | docs/messenger-integration/STEP1_CREDITS_DESIGN.md |
| D61 | 2026-12-19 | Irene(«권고대로»)·Fable 설계 | 공용 메일함도 «볼 수 있는 사람» 을 고른다(`email_accounts.viewer_mode` all/list + `email_account_viewers`). 명단 밖이면 대표·관리자도 메일·검색·알림·첨부·읽음 표시 대상에서 빠진다(관리 화면에는 «내게는 안 보임» 으로 남음) · 플랫폼 관리자 통과 없음 · 사람 0명이면 대표 · 새 공용 메일함은 «연결한 사람 1명» 으로 시작 · 옛 메일함은 «모든 멤버» 그대로 | «회사 공용메일로 해도 보기도 권한 주는 사람만 … 읽음표시도 보기권한 있는 사람만» | docs/MAIL_VIEWER_LIST_DESIGN.md · services/mailViewers.js · rules/qmail.md ⑬ | 살아 있음 | 방 24e26d8b |
| D62 | 2026-12-19 | Irene(«권고대로»)·Fable 설계 | 플랫폼 관리자도 자기가 멤버(또는 활성 고객)로 들어가 있는 워크스페이스에서는 그 역할만 따른다 — 요청 동안 `platform_role` 을 내리고(`platform_staff` 표시), /api/admin 과 멤버가 아닌 워크스페이스는 종전 통과 · 플랫폼 업무 문은 `isPlatformStaff` | 역할을 member 로 바꿔도 플랫폼 관리자 통과로 전부 보이던 것(운영 기율법률 12-19) | docs/MAIL_VIEWER_LIST_DESIGN.md §6 · services/platformRole.js · 가드 platformrole | 살아 있음 | 방 24e26d8b |
