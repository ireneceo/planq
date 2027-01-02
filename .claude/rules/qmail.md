---
paths:
  - "dev-backend/routes/email*.js"
  - "dev-backend/routes/mail_*.js"
  - "dev-backend/services/email*"
  - "dev-backend/services/mail*"
  - "dev-backend/scripts/*mail*"
  - "dev-frontend/src/pages/QMail/**"
  - "dev-frontend/src/components/Mail/**"
  - "dev-frontend/src/pages/Settings/*Mail*"
  - "dev-frontend/src/pages/Settings/Email*"
---

<!-- CLAUDE.md 에서 옮긴 규칙 (2026-10-23). 이 경로의 파일을 읽거나 고칠 때 자동으로 실린다. 문장은 옮기기만 했다. -->
# Q mail — 메일 계정·폴더·배지·분류 기준·알림 계약

> **메일 계정은 받기와 보내기를 둘 다 잰다.** 연결·수정·[연결 테스트]가 IMAP 만 봐서, 보내기 아이디가 한 글자로
> 저장된 운영 네이버 계정이 «연결됨» 인 채 모든 발송이 535 였다. `services/email_credentials.verifySmtpCredentials` 는
> 발송(`emailSend.buildTransport`)과 **같은 규칙**(호스트 추정·포트·아이디 대체)으로 로그인만 한다 — 검사와 실제가 다르면
> 검사가 초록이어도 발송은 실패한다.

> **Q mail 폴더·배지 계약 (2026-09-17 박제)**
>
> ① **사람이 명시적으로 건 표시는 «확인 완료» 로 지워지지 않는다.** `following`·`assigned` 폴더는
>   `status != 'spam'` 하나만 본다(`services/mailFolders.js`, **두 폴더가 한 줄을 공유한다**).
>   Irene: *"내가 팔로우 해놨던 메일리스트가 없어졌어."* — 데이터는 멀쩡했고 폴더 조건이 `archived` 를
>   걸러 냈다(운영 실측 3건 전부, 2건은 **같은 초**에 = [모두 확인완료] 한 번). 팔로우·담당은 «내가 계속
>   보겠다/맡는다» 이고 확인완료는 «지금 처리했다» 다 — **다른 축**이다. 끄는 문은 팔로우 해제·담당 해제 하나.
>   한쪽만 고치면 같은 판정이 두 벌이 되어 다음 신고가 «담당 목록이 없어졌어» 로 똑같이 온다.
>
> ② **같은 글자를 상태와 행위에 같이 쓰지 않는다.** 빨간 「답변 필요」(뱃지 = 사실)와 회색 버튼
>   (= 눌러서 만들어라)의 글자가 같아 목록이 «같은 표시가 두 번» 으로 읽혔다. **상태는 명사, 행위는 동사**
>   (「답변 필요로 표시」). 한 행에 둘이 같이 뜨지 않아도 **목록 전체가 한 장면**이다.
>
> ③ **배지는 자기 축을 말한다.** 「답변 필요 50」·「확인 권장 3051」은 그 폴더 건수인데 「전체 3475」만
>   **미읽음**이다(`tabBadge('all') → allUnread`). `title`·`aria-label` 은 **터치 기기에서 안 뜬다** —
>   폰까지 닿게 하려면 **보이는 글자**가 필요하다. 그래서 그 탭의 **일괄 버튼에 건수**를 적는다
>   (「모두 읽음 (3475)」). 숫자·색·크기·자리는 건드리지 않는다(memory `feedback_fix_the_number_not_the_look`).
>
> ④ **버튼이 수를 적는 순간 그 수는 약속이 된다.** 라벨·확인 문구·실제 처리량이 **모두 같아야** 한다.
>   2026-09-17 실측 — 라벨 3475 / 확인 3522(`folderCounts` 를 읽는 다른 공식) / 실행 **499**
>   (`resolveBulkTargetIds` 의 `limit:500` 이 조용히 잘랐다). 「모두 읽음」이 모두가 아니었던 것은
>   **문구가 생기기 전부터의 결함**이고, 사용자에게는 "눌렀는데 안 없어진다" 로 보인다.
>   → 캡 제거(`BULK_CHUNK` 500씩 끝까지) · 상한 `BULK_MAX` 에 닿으면 `capped` 로 **화면이 말한다** ·
>     계정 필터(`account_id`)를 실행에도 싣되 **접근 가능한 계정 안에서만 좁힌다**(넓히면 권한 우회다).
>
> ⑤ **일괄 처리는 «id 를 거를 때» 범위를 건다.** 사용자가 준 `thread_ids` 를 그대로 쓰면 주 테이블의
>   `UPDATE … WHERE id IN (…) AND business_id = ?` 는 0건으로 막혀도 **딸린 테이블**
>   (`email_messages … WHERE thread_id IN (…)`)에는 막을 것이 없다. 2026-09-17 실측 —
>   **`200 {"updated":0}` 이라고 답하면서 남의 워크스페이스 메시지 3행이 읽음으로 바뀌었다**
>   (남의 사적 계정 스레드 16행도 같은 방식). 응답에 흔적이 없어 오래 안 보였다.
>   → `resolveBulkTargetIds` **한 곳**에서 `business_id` + 접근 가능 계정으로 **SELECT 를 통과한 id 만**
>     돌려주고, 그 뒤로는 주 테이블도 딸린 테이블도 그 id 만 쓴다.
>   → `body.account_id` 처럼 **좁히는 인자**는 접근 가능 집합 안에서만 교집합을 낸다 — 넣은 값을 그대로
>     쓰면 좁히는 인자가 **넓히는 문**이 된다.
>   → 상한(`BULK_MAX`)에 닿는 경우, 후보 SELECT 에 **«아직 안 된 것» 술어**를 걸지 않으면 매번 같은
>     첫 N개를 다시 집어 `updated:0` 이 되고 "다시 누르면 이어서" 가 거짓말이 된다(실측 `1000 → 0`).
>   memory `feedback_bulk_scope_on_ids_not_only_rows`.
>
> ⑥ **답장 발신 주소 = «받은 주소»** — `services/mailIdentity.receivedAddressesOf`(마지막 inbound 의 **To 다음 Cc**) 한 함수를
>   답장 발송·미리보기가 같이 쓰고, `emailSend.resolveSender ②` 가 그 순서로 **처음 나오는 우리 주소**(별칭·계정 본주소)를 고른다.
>   답장 화면 자동 선택도 같은 규칙. 미등록 주소로는 보낼 수 없다 → 화면이 «별칭으로 등록» 을 안내한다(2026-10-01).
>   ★ **우리 주소가 To·Cc 에 없으면(숨은참조) 보낸 사람 본인·같은 도메인 주소는 «받은 주소» 후보가 아니다** (2026-11-03, Irene *"보낸 사람 이메일이 왜 우리 보내는 주소로 …"*) —
>   To 첫 주소가 고객 자신이라 화면이 «고객 주소를 보내는 주소에 추가» 를 권했다. 후보가 없으면 안내·확인창 없이 서버 규칙(③④)대로. 문구는 «X 에서 보내기»(보내는 쪽) — «X 로» 는 받는 사람으로 읽힌다.
>   남은 것(Fable 설계 몫): 실제 배달 주소 헤더(Delivered-To) 저장 · 별칭 추가 API 가 남의 도메인 주소도 받는 것.
>
> ⑦ **분류 기준은 카탈로그 한 벌이다** (2026-10-15, Irene *"상세 조건들을 모두 설정에 나오게 하고 … 투명하게 공개하자"*) —
>   `services/mailCriteriaCatalog.js` 가 기준 id·폴더·끌 수 있는지·**찾는 말**을 들고, 판정 엔진(emailTriage)과 설정 화면
>   (`GET /mail-criteria` → `MailCriteriaSection`·공용 `components/Common/CriteriaList`)이 **같은 목록**을 읽는다. 설명을 따로 쓰지 않는다
>   (설명은 id → i18n `qmail:criteria.<id>`). 폴더를 정한 기준은 `email_threads.triage_criterion` 에 남는다.
>   끄기는 `businesses.permissions.mail_criteria.off` (owner/admin) — 미리보기·소급은 `services/mailRetriage.criterionImpact` **한 함수**(미리보기 수 = 옮긴 수).
>   새 기준: `inbound_action`(새 주문·문의·답변 도착 → 자동이어도 **답변 필요**) · `auto_ack`(자동응답·접수 확인 → 확인 권장 —
>   `Precedence: bulk` 는 `Auto-Submitted` 가 없을 때만 광고 증거) · `spam_rescue`(스팸이지만 아는 상대 → 확인 권장) · `platform_notice`(PlanQ 알림 분리).
>   역할 주소(info@·help@)의 안내는 **확인 권장 유지**(Fable 결정 ④ — 뒤집으면 dev 950건) — 꼭 받을 곳은 «답변 필요로» 2회 학습·규칙.
>   학습 확대: «답변 필요로» 2회 → 주소 `always_reply` · «확인 권장으로»(`POST …/mark-review`) 2회 → 주소 `review` · 반대 규칙은 갈아 끼운다.
>   ★ **학습은 묻고 만든다** (2026-12-08, Irene *"이런 짓은 하기 전에 자동으로 적용한다고 물어봐야지"* — 자동메일 2통 «답변 필요로» → 묻지 않고 운영 652건 소급) —
>   문턱(2회)에 닿으면 `learnFromMark`·`onDismissReply`·`onMarkSpam` 은 `ready`+`would_move` 만 준다. 목록 위 줄(`MailRowNotes.MailLearnBar`) [앞으로도 그렇게] → `POST …/email-threads/learn-confirm` 이 다시 세고 만든다(미리보기 수 = 옮긴 수).
>   소급(`threadFieldsForVerdict`)은 **규칙이 바꿀 것만 표시**한다 — always_reply 는 이미 답변 필요·스팸함 제외(상태 불변) · review 는 확인 권장·스팸함·답변 필요 제외 · no_reply 는 답변 필요인 것만. 그래야 규칙 삭제(«되돌리기»)가 한 일의 반대만 한다(Fable 재검증: 삭제 전후 차이 0행). 설정에서 손으로 만든 규칙도 같은 함수다.
>   행 «업무로»(`useMailRowTask`) = 기존 `ai-create/confirm` + `context.email_thread_id`(담당 나).
>   Q sale 도 같은 목록 컴포넌트 — `sales_intake.off`(replied·personal) · `domains.always/never`(키워드·자동 학습 없음).
>   설계 `docs/MAIL_CRITERIA_DESIGN.md` · 운영 `migrate-mail-criteria.js`(배포 슬롯) · 옛 메일은 `retriage-mail.js --promote-only --promote-reply-criterion=inbound_action`(+ `--fill-criterion`) 수동.
>   **모르는 상대 ④ 는 두 단이다** (2026-11-03, Irene *"이런 메일이 답변필요에 안갔어. 말이 돼?"* · Fable 판정) — 에이비씨마트 견적 문의가
>   To=본인 · Cc=동료 · **우리는 숨은참조** + 한 토막 회사 주소(`kimsoryeong@`)라 두 문에 다 걸렸다.
>   1단 To **또는 Cc** 에 우리 주소 → 요청·물음표(`direct_request`) · 2단 어디에도 없음(=숨은참조) → **분명한 요청만**(`bcc_request`, 끌 수 있음 · `direct_request` 를 끄면 같이 꺼짐).
>   «사람인가» 는 `contactRelation.isPersonalSender(email, fromName)` 한 곳 — 한 토막 회사 주소도 **표시 이름과 주소가 같은 사람**이면 개인
>   (한글 3음절 성씨+둘째 음절 초성 · 라틴 2~4토큰, 숫자·도메인 낱말이 든 이름은 브랜드). 이름 증거로만 사람이 된 주소는 **물음표로는 안 올린다**(실명 모양 영업 메일).
>   남는 콜드메일(«견적» 을 말하며 우리에게 직접 온 영업 메일, dev 2769)은 낱말·이름 규칙을 깎지 말고 **발신 도메인 학습·대량 발송 신호** 축으로 거른다(Fable 완료 판정).
>   `fromName` 을 안 넘기는 Q sales 는 종전 그대로(dev 발신 주소 591개 단일 인자 결과 HEAD 와 차이 0). 수집·재판정·스팸 해제 세 경로가 `fromName`·Cc 를 같이 넘긴다. 회귀 `--suite mail`(카나리 8검사).
>
> ⑧ **메일 알림 범위는 «메일함 기본값 + 사람별 덮어쓰기»** (2026-10-22, Irene *"회사 건 받고 개인 거 안 받거나 … 반대도"* · Fable 설계) —
>   `email_account_notify_prefs`(사람 × 메일함, `off|reply_only|recommended|all`, **행 없음 = 메일함 기본값** — ENUM 에 default 없음).
>   판정은 `services/mailNotify` 한 곳: 수신자 집합(`mailViewers.viewerIdsOf` — 개인=주인·공용=볼 수 있는 사람, ⑬)은 그대로 두고 **좁히기만** 한다 · `off` 는 답변 필요도 끈다 ·
>   전원 거절이면 시간당 캡을 쓰기 **전에** 끝 · 중복 표시(`seenRecently`)는 **실제로 알릴 사람만** 찍는다(끈 메일함이 켠 메일함 알림을 «중복» 으로 버리던 순서).
>   본인 설정 API `routes/email_account_notify.js`(GET my-notify · PUT :id/my-notify, 볼 수 있는 메일함만 — 남의 개인 계정 404) · 화면 설정 > 알림 «메일 주소별 알림».
>   채널 매트릭스(mail × 채널)와는 독립 축. 운영 `migrate-mail-notify-per-user.js`(배포 슬롯, 코드보다 먼저). 설계 `docs/MAIL_NOTIFY_PER_ADDRESS_DESIGN.md`.
>
> ⑨ **«답변 필요» 폴더는 귀속(할 일) 축이다** (2026-11-10, Irene *"주소에 담당자 넣으면 답변필요에 담당아닌 사람은 안나와야"* · Fable DESIGN-READY) —
>   답변 담당 > 공용 메일함 책임자(활성 멤버 ∧ 그 메일함을 볼 수 있는 사람 — ⑬) > 볼 수 있는 전원(대표도 같음). 목록·탭 수·«모두 답변 불필요»(all+folder) 가 `services/mailTodoWhere.folderOwnershipWhere`
>   **한 함수**를 부른다(확인필요·메뉴 배지와 같은 빌더). 전체·검색·상세·확인 권장은 그대로(보는 권한 불변). 책임자 바뀌면 `responsible_changed` 방송.
>   «모두 답변 불필요/확인완료» 는 메일 자체 상태라 공용이면 전원에게 바뀐다 → 확인 단계에 `bulk.sharedNote`(공용 메일함이 섞일 때만). 읽음만 사람별.
>
> ⑩ **«안 읽음으로 표시» 는 사람별 표시 칸이다** (2026-11-13, 빈칸 점검 ② · Fable DESIGN-READY) — `email_thread_participants.marked_unread`.
>   판정은 `services/mailRead` 한 곳(`unreadExpr` 의 OR · `isUnreadFor(thread, 내 행)` · `isMarkedUnread`)이고 읽음 쓰기(`markReadFor`)가 내린다 —
>   열기·모두 읽음·확인 완료가 저절로 푼다. 커서·바닥·«읽음 n/m» 명단(`openedLatest`)은 건드리지 않는다. 칸 이름을 다른 파일에서 쓰면 가드 `mailread` 가 막는다.
>   화면은 표시한 메일을 **새로 열 때만** 자동 읽음(같은 메일 신호 재조회는 안 푼다). 설계 `docs/QMAIL_MARK_UNREAD_DESIGN.md` · 운영 `migrate-mail-mark-unread.js`(배포 슬롯).
>
> 회귀: `node scripts/e2e/run.js --suite maillabel` (16검사 — 폴더 술어 · i18n 원천 ko/en · 실화면 문구 ·
> 배지 축 · **폰(375) 가시 단서** · 누르기 전후 수 일치).
> ★ **빌드된 locales 는 `gzip_static`** 이다 — 대조군으로 문구를 되돌릴 때 평문 `.json` 만 바꾸면
>   브라우저는 옛 `.json.gz` 를 받아 **아무 변화가 없다.** 둘을 같이 바꾼다(이것 때문에 "검사기가
>   빨간불을 못 켠다" 로 잘못 결론 낼 뻔했다 — 적용이 안 됐던 것이다).

> ⑪ **메일 ↔ 고객 연결 판정 (2026-11-27 · Fable 설계 P3·P4)** — 주소 주인은 `mailLink.claimantsOfAddress` 단계(대표·청구 → 담당자 → 별칭, 앞 단계에서 끝)로 모으고
>   `matchClientByAddresses` 가 **주인이 하나일 때만** 고른다(여럿이면 안 붙임 · 다음 주소로 넘어가지 않음). 중복 판정(`findExistingByContact`)만 `{ambiguous:'first'}`(가장 오래된 고객).
>   **우리 메일함 주소·별칭은 매칭에서 뺀다**(`ownAddressSet`, 60초 캐시) — 고객 주소가 우리 주소와 같으면 그 메일함 메일이 전부 붙었다.
>   판정과 쓰기는 갈렸다 — `resolveLink`(쓰기 없음) / `linkThread`(인스턴스에만 쓴다). 미리보기·시험 판정은 `resolveLink`.

> ⑫ **자동 접수 확인 계약 (2026-12-11, Irene «메일 잘 왔다고 답 하겠다 … 보통» → «권고대로» · Fable 설계 `docs/MAIL_AUTOACK_DESIGN.md`)** —
>   메일함마다 켜는 고정 글 «잘 받았습니다» 자동 회신. AI 가 쓴 답·부재중 회신은 범위 밖이다.
>   - **판정은 `services/mailAutoAck.js` 한 곳** — 순수 `decide(facts)`(이유 코드 순서 표 §2.2) → `claim`(메일함 행 잠금 · 같은 상대 24시간 1통 · 상한 1시간 20/하루 100 → 자동 꺼짐) → 잠금 밖에서 한 번 발송.
>     수신 경로(`emailImapCron.ingestMessage`)는 «받은편지함·백필 아님·사본 아님·스팸 아님·새 스레드 첫 메일·켜짐» 일 때만 부른다.
>   - **기록은 `mail_auto_acks` 한 표다 — `email_messages` outbound 행을 만들지 않는다.** 스레드·메시지를 쓰지 않으므로 답변 필요·응답 없음·배지·건수가 그대로다.
>     스레드 상세는 `auto_acks`(장부에서 읽음)로 받은 메일 아래 한 줄을 그린다(`MailAutoAckLine`, 상태값 모르는 값은 그대로).
>   - **보낸편지함 사본은 `isOwnAckCopy` 가 건너뛴다**(헤더 id → Message-ID → 받는 곳·제목·±2분·**고정 꼬리 줄** — 꼬리 없는 사람 답장은 삼키지 않는다).
>   - **분류 기준을 꺼도 안전장치는 안 꺼진다** — 자동 발송 헤더·대량 헤더·Return-Path·Reply-To 문은 triage 와 별개로 다시 본다.
>   - 보내는 헤더는 `emailSend.sanitizeExtraHeaders` 허용 목록 4개뿐(Auto-Submitted·Precedence·X-Auto-Response-Suppress·X-PlanQ-Auto-Ack).
>   - **판정 조건(§2.2 표·`LIMITS`·보낼 상태 `SEND_STATUSES`)을 바꾸는 것은 Fable `design`/`decision`** — 작업 모델이 바꾸지 않는다.
>     보낼 상태는 **«답변 필요»(open) 만**이다(2026-12-11 Fable 완료 검증 — «확인 권장» 은 대부분 서비스 공지·홍보였다).
>   - 회귀 `node dev-backend/scripts/checks/mail-auto-ack.js`(진짜 수신 함수에 원문 MIME · `--mutate=<코드>` 로 문 하나를 빼면 그 대조군이 빨강) · 마른 실행 `mail-auto-ack-dryrun.js --days=30`(읽기만).

> ⑬ **공용 메일함 «볼 수 있는 사람» (2026-12-19, Irene *"회사 공용메일로 해도 보기도 권한 주는 사람만 봐야 … 그래서 그 읽음표시도 보기권한 있는 사람만"* · Fable 설계 `docs/MAIL_VIEWER_LIST_DESIGN.md` · D61)** —
>   `email_accounts.viewer_mode`('all' 옛 메일함 그대로 / 'list') + `email_account_viewers`. **판정은 `services/mailViewers.js` 한 곳** —
>   `viewableAccountIds(In)`·`canViewAccount`·`viewableWhere`·`viewableAccountSql`(SQL)·`viewerIdsOf`(읽음 n/m·새 메일 알림·업무 후보 알림 대상)·`attachmentGateSql`/`canViewMailFile`(첨부).
>   «공용 ∪ 내 개인» 술어를 손으로 다시 쓰지 않는다 — 가드 `--category=mailviewers`(옛 손 복사 7곳을 모았다).
>   - **공용은 «모든 멤버» 여도 활성 멤버만** (2026-12-28 · D118) — 고객·나간 멤버·들어가 있지 않은 플랫폼 관리자는 판정이 닫는다. 멤버십 문이 없는 문(확인 필요·오늘 리뷰)으로 고객에게 회사 메일 제목이 나갔다. 검사 `dev-backend/scripts/check-mail-members-only.js`. 멤버였다가 고객이 된 사람의 종에 남은 메일 알림(`services/notificationScope` `MAIL_KINDS`)과 «최근 파일» 의 메일 첨부 이름도 같이 닫는다(12-29).
>   - 명단 밖이면 **대표·관리자도** 메일·검색·알림·첨부·«읽음 n/m» 분모에서 빠진다. 대표·관리자는 설정에서 명단을 바꾸고(감사 `email_account.viewers`), 설정 목록에 «내게는 안 보임»(`can_view:false`)으로 남는다. 플랫폼 관리자 통과 없음.
>   - 명단의 활성 사람이 0이면 활성 대표(아무도 못 보는 메일함 없음). 새 공용 메일함·개인→공용 전환은 «연결한 사람 1명» 으로 시작(`startAsList`).
>   - **빼면 내려간다** — `setViewers` 한 트랜잭션에서 그 사람의 이 메일함 답변 담당·보는 중·쓰는 중을 내리고, 책임자가 빠지면 비운다. 읽음·팔로우 행은 남긴다. 확인창 숫자 = `removalImpact`(미리보기 수 = 저장 수, ④).
>   - 책임자·답변 담당은 명단 안에서만(`not_a_viewer` · `assignee_cannot_see_mail`). FAQ 재료(`emailFaqCluster`)는 «모든 멤버» 메일함만.
>   - **메일 제목을 싣는 다른 자료도 같은 선** (2026-12-19 Fable 게이트 FAIL 차단 2) — 답변 업무(«메일 답변: 제목»)는 «고른 사람만» 메일함이면 «나만 보기»(L1, 개인 메일함과 같은 규칙 · `mailViewers.isClosedAccount`) ·
>     명단을 저장하면 `mailReplyTask.afterViewersChanged` 가 그 메일함 답변 업무를 L1 로 좁히고(넓히지 않는다) 빠진 사람이 담당인 열린 답변 업무의 담당을 비운다(답변 담당 정본 = 업무) ·
>     업무 상세 출처 링크(`routes/tasks.js buildSourceRef`)는 그 메일함을 볼 수 있는 사람에게만 · «답장 없음» 팔로우 알림은 보내기 직전 `viewerIdsOf` 교집합(`mailFollowUpCron`).
>     업무 화면으로 답변 업무 담당을 바꿔도 같은 계약(`mailReplyTask.replyAssigneeBlocked` — PUT 업무·`task_actions.reassign` · 명단 밖 400 `assignee_cannot_see_mail`).
>     **명단에서 빠진 사람이 그 답변 업무의 만든 사람·요청자·컨펌자·참조자면 남긴다**(그 사람이 볼 수 있을 때 이미 본 제목 · 새로 보이는 것은 진행 상태뿐 — Fable 재판정 비차단 N1, 담당만 푼다).
>     메일 제목을 내보내는 새 자료를 만들면 이 넷과 같은 판정을 단다. 남은 것(Fable 비차단): 옛 FAQ 제안·후보 등록 업무·AI 고객 요약·연결 업무 조회·명단 밖 새 초안.
>   - **첨부 판정은 Q file 지름길보다 앞**(올린 사람 = 대표로 저장된다 — 뒤에 두면 명단 밖 대표가 본다). 목록 조각은 «고른 사람만» 메일함에서 출발하는 묶인 부분 질의(GROUP BY 로 한 번만 계산 — 파일마다 거슬러 오르면 6배 느렸다).
>   - ★ SQL 에서 `owner_user_id = :me` 대신 `<=>` — 공용 메일함은 NULL 이라 `NOT(…)` 으로 감싼 첨부 판정이 통째로 열렸다(실측).
>   - 화면: 설정 카드 `MailViewersSection`(책임자 칸 바로 위 · 빼기·넓히기 확인창) · 신호 `mail:updated {viewers_changed}` → Q mail 은 기존 신호 처리로 다시 읽는다.
>   - API `routes/email_account_viewers.js`(GET · POST preview · PUT) · 운영 `migrate-mail-viewers.js`(배포 슬롯, 코드보다 먼저).
>   - 회귀 `node dev-backend/scripts/checks/mail-viewers.js`(31 · 대조군 포함 · A5 답변 업무 · A6 업무 화면 담당) · `--suite mailviewers`(3폭 · MV_CONTROL=1).

> ⑭ **메일 설정 권한·메뉴 «없음» (2026-12-21, Irene *"관리자가 아니게 되었는데 회사메일함 설정을 할 수가 있어 … 메뉴는 없는데 설정은 나오고 확인필요에 알림은 오는데"* · Fable 판정 DESIGN-NEEDS-DECISION — 결함 5건 먼저)** —
>   - **Q mail 메뉴 «없음» = 모든 공용 메일함 밖** — `mailViewers` 의 판정(`viewableAccountIdsIn`·`canViewAccount`·SQL `viewableAccountSql`)이 같이 본다(`qmailOffBusinessIds`·`qmailOffSql` — JS·SQL 같은 규칙: 따로 정한 칸 → 워크스페이스 멤버 기본값 → write · 역할 NULL 도 멤버처럼). 개인 메일함은 주인 것 그대로.
>     ★ **첨부(Q file) 판정은 메뉴를 보지 않는다**(`attachmentGateSql`·`canViewMailFile` 은 `{ menu:false }`) — 발신 첨부는 기존 Q file 파일 id 를 그대로 걸어서, 메뉴 «없음» 멤버에게 자기가 올린 파일까지 403 이 됐다(Fable 게이트 FAIL 실측 200→403). 메일 화면 쪽 첨부는 `requireMenu` 가 막는다.
>     ★ **2027-01-01 (D167) 바뀜 — 회사 메일로 «들어온» 첨부는 메뉴를 본다**(`services/mailAttachmentFiles.mailGateOk` ← `access_scope.fileLevelAllows`): 받은 메일·보낸편지함 수집분만(`isReceivedMailFile`), PlanQ 에서 보낸 메일에 건 기존 Q file 은 위 그대로. 올린 사람·대표·관리자 통과 · 읽을 수 있는 자리(업무·문서·채팅·일정·프로젝트·Q info·청구서·연락처)에 이미 붙어 있으면 연다(`fileUsage.placedWhereReadable`).
>     확인필요·메뉴 배지(`mailTodoScope`)·오늘 리뷰는 메뉴 «없음» 이면 메일 0건(개인 포함 — 열 수 없는 항목).
>   - **메뉴 «없음» 이면 «회사 메일함» 설정도 없다** (2027-01-02, D71 «설정에 권한 자체가 없어야지») — 메뉴 표 `navMenus` `ws-company-mail` 의 `permKey: 'qmail'` 한 곳이 사이드바·검색·탭 +·주소 직접 진입을 같이 닫는다(거울 `services/cueOpenScreen`). 서버 읽기(우리 도메인·인증 진단·발신자 규칙)도 `requireMenu('qmail','read')`.
>     **내 메일 계정(`?scope=personal`)은 닫지 않는다** — 주인 것 그대로. 두 화면이 같은 경로라 `permKeyForPath` 에는 쿼리까지 넘긴다. 다른 화면의 «메일 계정» 링크는 `mailAccountsLink()`. 멤버에게 «첫 계정 등록» 은 회사 쪽에서 안 보인다(`canAddAccount`). 회귀 `MV_PART=menu --suite mailviewers` ⑤.
>   - **설정 화면은 서버 `can.*` 만 읽는다** — `services/emailAccountView.accountCan`(라우트 게이트와 같은 값) → 목록 응답 `can`. 화면에서 `isAdmin` 으로 메일함 조작부를 따로 가르지 않는다(보기만 하는 사람에게 [편집]·서명·별칭이 눌리게 보였다가 403).
>   - **발신자 규칙 미리보기·멤버 소급은 행위자가 볼 수 있는 메일함 안에서만** — `threadsMatchingRule({accountIds})`. 대표·관리자 소급은 전 메일함, 미리보기는 볼 수 없는 쪽 `hidden_matched`(건수만, 제목 없음).
>   - **담당(책임자) = 그 메일함 일부만** (D71 · 2026-12-21 Irene «권고대로») — 판정·허용 칸은 `services/mailAccountSteward` 한 곳(공용 ∧ 책임자 = 나 ∧ 지금 볼 수 있음 — 메뉴 «없음»·명단 밖이면 담당 아님).
>     열림: 표시 이름·서명·추가 폴더·기본 알림·자동 추출·테스트·지금 동기화 · 자동 접수 확인은 **끄기만**(`auto_ack_off`). 닫힘: 자격·서버·명단·책임자·별칭·기본 메일함·공용↔개인·비활성화·옛 메일 가져오기·자동 접수 확인 켜기/문구.
>     PUT 본문에 닫힌 칸이 하나라도 있으면 **통째로 403**(저장 0). 폴더 라우터는 `canTendAccount`(async — await 빠지면 전원에게 열린다, 회귀가 보기 멤버 403 으로 잰다). 화면: 담당은 [편집] 폼 대신 `MailDisplayNameSection` · 자동 접수 확인은 [끄기] 단추만.
>   - **발신자 규칙 만들기·지우기 = 대표·관리자만** (D71 C) — `mail-rules` POST/DELETE · `learn-confirm` 403 · 멤버에게는 «앞으로도 그렇게» 를 묻지 않는다(`ready` 내림). 목록은 멤버도 본다(`MailRulesSection canEdit`). 답장 발송 때 no_reply 규칙 자동 해제는 사람 판단이 아니라 그대로.

> **메일함 끄기·다시 켜기 (2026-12-30, fb#485 · Irene *"메일을 설정했지만 안쓰고 싶다는 거야 … 고객 니즈는 해결해주되 장기적인 업무관리로 추천은 하자"* · D152)** — 규칙은 `services/mailAccountPower.js` 한 곳.
> - **꺼 둔 메일함은 할 일이 아니다** — 확인필요·메뉴 배지·Q mail «답변 필요»(목록·탭 수·일괄) · «답장 없음» 알림에서 빠진다. 지난 메일은 «전체»·검색·상세에 남는다(보는 권한 불변).
>   `mailTodoWhere.ownershipWhereFor` 는 켜진 메일함이 0개면 «조건 없음» 이 아니라 «0건» 을 준다.
> - **다시 켜면 꺼진 동안 온 메일은 «지난 메일»** — 커서를 0 으로 되돌려 첫 연결과 같은 길(30일·300통·알림 없음·14일 안만 답변 필요). 진행 중이던 대화에 온 답장도 14일 재판정 대상(`ingestMessage` 가 이유를 `backfill` 로).
> - 화면은 `MailPowerSection`(끄기 확인창 = 멈추는 것 → 끄지 않는 두 길 → Q mail 이 하는 일 · 꺼진 카드의 [다시 켜기]) · Q mail 빈 화면은 `MailNoAccount` 가 «연결 안 함 / 꺼 둠» 을 가른다. 추천은 읽을거리일 뿐 끄기를 막거나 한 번 더 묻지 않는다.
> - 새 메일 **알림**은 책임자를 정해도 볼 수 있는 사람 모두에게 간다(⑧ 사람별 «받지 않음» 으로 끈다). 책임자만 받게 하는 것은 정하지 않았다. 회귀 `node dev-backend/scripts/checks/mail-power.js`.

> **플랫폼 발송 메일함의 보낸편지함은 «사람이 쓴 증거» 가 있는 것만 들인다 (2026-12-27).** 판정은 `services/mailSentOrigin.js` 한 곳 —
> 계정째 막지 않는다(별칭 하나로 Irene 이 직접 보낸 메일까지 53일 안 보였다). 자동 메일 목록으로 거르지도 않는다(POS·Plesk·WordPress 는 표식이 없다).
> 새 메일 앱 허용은 실제 헤더를 재 본 뒤 `HUMAN_MAILER`/`HUMAN_MSGID` 에 더한다(이미 걸러진 지난 메일은 그 폴더 커서를 되돌려야 들어온다). 고치면 `node scripts/checks/mail-sent-origin.js`. 설계 `docs/MAIL_SENT_SPAM_SYNC_DESIGN.md` «2026-12-27».

## 새 메일 임시저장은 여러 개 (2026-12-27 · D109 · Fable design · `docs/MAIL_MULTI_DRAFT_DESIGN.md`)
- 읽기·쓰기·지우기는 `services/mailDrafts.js` 한 곳. 답장 초안(스레드 × 사람 한 칸)과 새 메일 초안(여러 개)은 함수가 갈린다 — thread_id 없이 답장 함수를 부르면 throw.
- 화면은 `useComposeDraft.ts` 하나: 첫 저장만 `k-<uuid>`, 응답 뒤로는 **숫자 id 로 «있을 때만 고친다»**(보낸 뒤 늦은 저장이 되살리지 못함). 열기만 해서는 저장하지 않는다. 못 불러온 초안은 덮지도, 보내며 지우지도 않는다.
- 보내기는 `email-compose` 에 `draft_ref` — 서버가 잠그고(`withSendLock`) 보낸 그 초안만 지운다. 화면이 따로 DELETE 하지 않는다. 잠금은 실패(`ok:false`)면 풀고, 나갔는지 모르는 예외면 유지(사람은 15분 뒤 이어받기, AI 는 계속 막힘).
- **옛 주소 `/email-drafts`(thread_id 없음)는 `client_key='legacy'` 칸만** 본다 — 새로고침 안 한 옛 화면용. 새 코드가 쓰지 않는다.
- «임시저장» 탭은 스레드 폴더가 아니다 — `FOLDERS` 에 넣지 않는다(스레드 조회·집계 대상이 된다). 회귀: `dev-backend/scripts/checks/mail-multi-draft.js` · `scripts/e2e/canary-mail-drafts.js`

> **고객에게 나가는 메일은 두 길이다 — 섞어 말하지 않는다 (2026-12-28, D126)**
>
> Irene: *"고객에게 메일을 보내고 서명을 보낼 때 워크스페이스 설정메일 쓰는 거야? 고객이 메일서버 연결을 안했을 때 어떻게 되는지 혼란없이 잘 정돈되게"*
>
> ① **PlanQ 가 대신 보내는 메일**(서명 요청·인증번호·청구서·독촉·공유·초대·예약·안내) = PlanQ 메일 서버 · 이름은 회사 · 답장은 «회신 주소». 메일함 연결과 **무관**.
>   ② **Q mail**(사람이 쓰는 메일·답장·접수 확인 자동 회신) = 연결한 메일함. 없으면 못 보낸다.
> - 보내는 화면의 «누구 이름 · 답장은 어디로» 는 `components/Common/MailSenderLine`(글자만 받는 확인창은 `services/mailSender.mailSenderText`) 한 벌. 값은 서버
>   `workspaceSender.mailSettingsView().sender` — 화면이 이름 대체 순서나 보내는 주소를 다시 적지 않는다(미리보기가 `noreply@planq.kr`·`[PlanQ]` 로 거짓을 말했다).
> - 회신 주소가 비면 **막지 않고 말한다. 자동으로 채우지 않는다.**
> - **«보냈습니다» 는 실제로 나간 수만.** 발송 함수는 실패를 던지지 않고 `false`/`{status}` 로 돌려준다 — `.then(() => true)`·`await` 만 하고 성공으로 답하면 거짓이다
>   (서명 요청·재알림·인증번호·초대 재발송이 그랬다). 서명 메일은 `services/signatureMailResult`, «발송을 끈 서버» 는 `emailService.mailSendingOff()` 로 실패와 가른다.
> - 검사: `node dev-backend/scripts/check-mail-result.js`(가짜 전송기 — 실제 발송 0) · `run.js --suite mailsender`(회신 있음/없음 대조).

## 연결 제안 (2026-12-29 · D137 · `docs/LINK_SUGGEST_DESIGN.md`)
- 메일·문서를 고객에 **자동으로 붙이는 것은 메일 주소 완전일치(`mailLink`)뿐**이다. 이름·회사 도메인 단서는 `services/linkSuggest.js` 한 곳에서 판정하고 **묻기만** 한다. 단서·문턱 변경은 Fable.
- 문서↔고객(`post_clients`, 문 `services/postClients.js`)은 이름표다 — 고객·멤버에게 문서를 열어 주는 데 쓰지 않는다. 검사 `check-link-suggest.js` · e2e `linksuggest`.

## PlanQ 인증 메일은 저장하지 않는다 (2026-12-29 · D143)
- 로그인 코드·비밀번호 재설정·이메일 확인·게스트/서명 확인 코드 메일은 **내용을 저장하지 않고 안내 글로 바꿔 넣는다.** 판정·가리기는 `services/mailSecretRedact.js` 한 곳, 자리는 `emailImapCron.ingestMessage` 하나(사칭 검사 뒤·스레드 만들기 앞). 읽는 길(화면·검색·알림·AI·Cue)마다 따로 막지 않는다 — 저장이 없으면 샐 것도 없다.
- 표식 헤더는 누구나 붙일 수 있다 → **가리는 쪽으로만** 쓴다. «PlanQ 가 보냈다» 는 발송 기록(보낸 주소·종류·제목·받는 주소·±10분)과 맞을 때만 말한다(`x-planq-redacted` = verified / unverified / partial).
- 표식이 떨어진 사본·첨부로 통째 전달·반송 원문·바꿔 쓴 링크도 가린다. 사람이 옮겨 적은 전달은 코드·링크만 가리고 글은 둔다. **다른 회사의 인증 메일은 건드리지 않는다**(AI 연결에도 그대로 나간다 — 바꾸려면 따로 결정).
- **새 시스템 메일을 만들면** `SECRET_TEMPLATES`/`OPEN_TEMPLATES` 중 하나에 적는다. **제목에 코드를 넣지 않는다**(발송 기록·폰 알림에 남는다). 메일 원문을 푸는 곳을 새로 만들지 않는다. 가드 `--category=mailsecret`.
- 공용 메일함 주소(별칭 포함)가 누군가의 로그인 이메일이면 «볼 수 있는 사람» 칸이 늘 알리고, 볼 사람을 늘릴 때 확인창을 띄운다(`services/mailLoginOwner.js`). 막지는 않는다.
- **같이 보는 회사 메일 주소로 로그인하는 것은 정상 사용이다** (2027-01-01, Irene *"본인만 보는 주소로 바꿔 쓸 수 없고 같이 봐야 하는 경우들 있는데 어쩌라는 거야?"*) — 안내에서 «바꿔 주세요» 라고 하지 않는다. «그대로 써도 된다» 를 먼저 쓰고, 바꾸는 것은 선택으로(로그인 이메일을 바꿔도 메일함 연결·같이 보기는 그대로). 안내는 그 주소로 로그인하는 사람에게만 보낸다(대표라는 이유로 보내지 않는다).
- 회귀 `node dev-backend/scripts/checks/mail-secret-redact.js`(`--mutate=off` 는 빨강이어야 한다) · 옛 저장분 `scripts/purge-stored-secret-mail.js`(기본 세기만, 운영 `--apply` 는 Irene 승인).

> **답장창은 «원문을 보면서 쓰는 칸» 이다 (2026-12-30, Irene *"메일 내용을 보면서 답장을 쓸 수가 없어 … 필요할 때 열면 되는데 다 입력란이 되어 있어서"*)** —
>   주소 칸은 `ReplyAddressBar` 한 줄로 접혀 있고 누르면 펼친다. 받는 사람이 비었거나 형식이 틀리면 저절로 펼치고, 참조·숨은참조는 접힌 줄에 수를 적는다(숨긴 주소로 모르고 보내지 않게).
>   첨부 단추와 Cue 바는 한 줄(`AttachCueRow`), «Cue N회» 는 바 안. 메일 머리는 보낸 사람 한 줄 + 주소 한 줄(`MessageAddrLine`, ▾ 로 전부) — 칸 폭(`MSG_HEAD_NARROW`)으로 가른다.
>   답장창에 늘 보이는 줄을 새로 더하지 않는다 — 데스크탑 글칸 앞 94px(전엔 310). 새 줄이 필요하면 접힌 칸이나 버튼 줄 안으로.

> **[업무 추출] 은 «실제로 뽑아 둔 것» 이 있을 때만 다시 안 부른다 (2026-12-31, Irene «업무추출 안되고 이미 업무를 뽑았다는 이상한 안내»)** —
>   커서(`last_extracted_email_message_id`)는 «봤다» 일 뿐이라 0건이던 메일이 «이미 뽑았어요» 로 영영 막혔다. 판정은 `task_extractor.hasExtractedFromLatest` 한 곳(후보·업무가 마지막 받은 메일을 근거로 있는가).
>   AI 를 못 부른 것(한도·불가·깨진 답)은 커서를 남기지 않는다. 안내는 셋으로 가른다 — 아래에 있음 · 이미 등록하거나 버림 · 못 찾음.
>   사람이 보낸 «바뀐 점» 안내(서버 이전·새 포털)에서 우리가 할 단계는 결과물이 없어도 업무다(메일 전용 규칙) — 자동 비밀번호 재설정·로그인 알림은 그대로 뺀다.

---

## 메일 서버가 막혔을 때 — 안내는 한 벌, 판정은 한 곳 (2027-01-02 박제)

- 막힘 = 우리 연결에 **아무 답도 없음**뿐(비밀번호·거절·주소 없음 아님). 판정·기록·알림·풀림은 `services/mailBlocks` 한 곳, 표 `mail_server_blocks`. 설계 `docs/MAIL_BLOCK_GUIDE_DESIGN.md`.
- 안내 문구·주소·요청 메일은 `Settings/MailAllowlistRequest` 한 벌. 우리 서버 주소는 `services/mailEgress` — 화면에 적지 않는다.
- **PlanQ 가 호스팅 업체에 보내지 않는다** — 임시저장·복사까지만. 개인 메일 막힘은 주인에게만 알린다.
- 공개 메일 목록은 서버 `isPublicMail` · 화면 `isPublicMailHost` 둘이 짝이다.
- 회귀 `node dev-backend/scripts/checks/mail-blocks.js` · `--suite mailblocked`. 시험에 고객 메일 서버를 쓰지 않는다(`example.com:993`).
