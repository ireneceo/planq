---
paths:
  - "dev-backend/routes/admin_social.js"
  - "dev-backend/routes/social_oauth.js"
  - "dev-backend/routes/social_media.js"
  - "dev-backend/routes/insight_og.js"
  - "dev-backend/services/social/**"
  - "dev-backend/services/ogSources.js"
  - "dev-frontend/src/pages/Admin/**"
---

<!-- CLAUDE.md 에서 옮긴 규칙 (2026-10-23). 이 경로의 파일을 읽거나 고칠 때 자동으로 실린다. 문장은 옮기기만 했다. -->
# SNS 발송(플랫폼 마케팅 도구)

**SNS 발송 (3, 2026-10-22 · 플랫폼 마케팅 도구 — business_id 없음, platform_admin 전용):** social_accounts · social_posts · social_post_logs + `help_articles.og_image_path`. 설계 docs/SNS_PUBLISH_DESIGN.md
- **대상 글 = `publicContent.BLOG_WHERE`**(랜딩 /insights 와 같은 술어 — how-to 제외). 화면 플랫폼 관리자 > SNS 발송(`/admin/social`, 서버 `routes/admin_social.js`).
- **글별 링크 미리보기 이미지의 공개 문은 `GET /api/insights/:slug/og.jpg` 하나**(`routes/insight_og.js`, `publishedInsightWhere` 아니면 404 · uploads 를 통째로 열지 않는다). 주소는 `ogSources.insightOgImageUrl` 한 함수 — 봇 응답(ogMeta)·정적 페이지(seoArtifacts)가 같이 쓴다.
- **게시물 상태를 바꾸는 문은 `services/social/socialTransition` 하나**(승인 뒤 고치면 draft · 게시함/취소는 수정 409 · 전이마다 social_post_logs + writeAudit). 채널 목록은 `services/social/channels` 한 벌(Threads 포함 · 네이버·카카오 = 반자동).
- 카드 렌더는 PDF 브라우저를 빌린다(`retainBrowser` 를 newPage 앞에서) · 글자가 넘치면 저장하지 않고 422. AI 초안 목적 `social_draft`.
- **단계 1 = 외부 발송 없음.** OAuth·예약 cron·공개 미디어 주소는 단계 2(설계 §3~5, Fable 지적 2~8). 운영 `migrate-social.js`(배포 슬롯, 코드보다 먼저). 회귀 `--suite socialadmin` · health-check secrets «SNS 연결 계정».
- **단계 2 (2026-12-06 · DEMO_VIDEO_DESIGN §21.8 차단 3·4)** — 계정 연결 `routes/social_oauth.js`(/api/social-oauth, 시작=platform_admin · 콜백=state 1회 소비만 · 끝점·스코프는 `services/social/socialProviders` 한 벌, 출처 주석) ·
  토큰 `socialTokens`(*_enc, 운영 fallback 키면 거절) · 발송 `socialSender`(`SOCIAL_PUBLISH_ENABLED=1` 일 때만 2분 cron · GET_LOCK('social_send') 안에서 `claimForSend` · 보내기 직전 재검사 · 자동 재시도 없음) ·
  채널별 «자동 발송 준비됨» `socialSettings`(platform_settings.social_ready — 켜기는 그 provider 에 외부 id 있는 sent ≥1, 아니면 409 not_proven) ·
  공개 미디어 `routes/social_media.js`(/api/social-media/:token — 판정은 `socialMedia.resolve` 한 함수, 모든 실패 = 같은 404) · 어댑터 `services/social/adapters/*`(같은 모양 publish).
  **status 를 바꾸는 문은 여전히 socialTransition 하나**(claimForSend·markSent·markFailed·releaseClaim·failStale 포함). 운영 `migrate-social-stage2.js`(배포 슬롯, 코드보다 먼저).
- **단계 3 (2026-12-12 · 통합 자동 운영 · docs/SNS_AUTOPILOT_DESIGN.md)** — 새 큐·새 상태 없음, status 를 바꾸는 문은 여전히 socialTransition 하나(releaseForRetry·requeueFailed·resolveSent·createYoutubeUpload·cancelYoutubeUpload·noteFollowUp 추가).
  **유튜브** = 공급자(`socialProviders` youtube · 스코프 올리기+읽기만 · 앱 자격 `SOCIAL_YOUTUBE_CLIENT_*` 로그인용과 따로) · 보내기 직전 토큰 갱신 `socialTokens.freshAccessToken`(6시간 sweep 은 유튜브 제외) · 어댑터 `adapters/youtube`(재개형 조각 올리기 · 세션 주소는 원장·로그에 안 적음) ·
  [유튜브에 올리기] = 발행 의사 `services/video/youtubeUpload`(`POST /api/admin/videos/youtube-upload` · 승인 순간 제목·설명·태그를 media.yt 에 찍음 · 하루 6편 = channels youtube dailyQuota) · 올린 뒤 `followUp`(tick 끝 · 유튜브 API 로 공개 상태를 읽어 요청값과 같을 때만 `publishOne` · pending 한 번만 · 발행 취소 뒤 자동 재발행 없음) · 손 링크 발행과의 충돌은 `publishOne` 안(sending 409 youtube_uploading · 안 올린 것은 취소).
  **자동 재시도** = 분류 한 함수 `socialRetry.classify`(어댑터 `commitSteps` — 확정 앞 단계의 일시 실패만 retry · 확정 단계 무응답 = unknown → failed `result_unknown: …`) · 3번(10분·1시간·6시간) · 사람 문 `POST /api/admin/social/posts/:id/(retry|resolve-sent)` · 연속 3건 final 실패면 채널 자동 꺼짐 `socialAutoOff`(감사 social.ready_auto_off).
  **해시태그** = 서버 규칙 `social/hashtags`(LLM 지시문에서 해시태그 뺌 · 옛 메타는 끝 해시태그를 걷어내고 다시 붙임). **나중 연결 채널** = `socialBackfill`(overview `backlog` · `POST /api/admin/social/backfill` 확인 창 뒤 승인). **결과 기록** = `services/social/postView` 한 벌 모양 · 영상 공방 상세 `channels` · 목록 `sns`(`services/video/videoChannels`).
  준비됨 스위치(첫 발송 증명)는 유튜브에도 그대로 — 재시도·백필·자동 발행 어느 것도 우회하지 않는다. 운영 `migrate-social-autopilot.js`(배포 슬롯). 회귀 `node dev-backend/scripts/check-social-autopilot.js`(가짜 공급자 · `--control` 양성 대조) · health-check secrets «SNS 연결 계정»(유튜브 갱신 토큰 포함).
- **한/영·캐러셀 단계 0~2 (2026-12-13 · docs/SNS_LANG_CAROUSEL_DESIGN.md)** — 칸 `social_accounts.lang·new_account_mode·reply_ok` · `social_posts.lang·link_mode·reply_*·sent_media_count` · 표 `social_draft_sets`(운영 `migrate-social-lang.js` 배포 슬롯 · 유일키 `…, lang, angle`).
  **글 품질 판 2** = `socialDraft`(ko/en 지시문 — 번역 아님 · 훅 5종 · 자기검토 `social_draft_check`) + 기계 검사 `socialLint` 한 벌(초안·카드 경고 칩 같이) + 저장 `socialDraftSave`(링크 위치 표 §4.6 — 새 계정 모드는 답글·답글·없음).
  **카드 두 벌** — 순번 없는 본(file·jpg) 기본 · 여러 장일 때만 순번 본(nfile·njpg). 고르는 함수 `socialMedia.cardPath` 하나 · 옛 v1 카드는 승인 때 `cardVariants` 가 다시 그린다(1장으로 나갈 옛 카드는 `card_rerender_needed` — [다시 보내기]도 같은 길로 다시 그린 뒤 줄 세운다 · 이 실패는 연속 실패 자동 꺼짐에 안 센다).
  **캐러셀**(threads·instagram·linkedin) = `socialCarousel.buildCardMedia`·`publishWithFallback` — 1장 대체는 분류 `final` 에서만(unknown·retry 금지 — 두 번 게시) · facebook 은 1장.
  **첫 답글 링크** = 본문과 다른 외부 발송 `socialReply`(점유 UPDATE · reply_unknown 자동 재시도 없음 · 본문 재발송 없음 · 자동 꺼짐·하루 몫에 안 셈) · 사람 문 `POST /posts/:id/reply-retry`. reply_state 를 바꾸는 문은 `socialTransition.noteReply` 하나.
  ★ **답글 «보내는 중» 점유** (2026-12-13 Fable 완료 검증 1 — 옛 «시도 횟수 비교» 점유는 [다시 달기] 즉시 실행 + 2분 followUp 이 겹치면 두 번 달았다) — `social_posts.reply_claimed_at`(NULL→지금 조건부 UPDATE)을 잡은 실행만 공급자를 부르고, 다른 실행(발송 직후·다시 달기·followUp)은 건너뛴다.
  결과는 `noteReply(…, {claim})` — 점유가 바뀌었으면 안 적는다 · noteReply 는 어느 상태로 가든 점유를 비운다 · 15분 넘은 점유 = `reply_unknown: stale_claim`(자동 재발송 없음 · 알림). 답글을 보내는 새 길을 만들면 `socialReply.run` 을 부른다(점유를 건너뛰는 직접 호출 금지).
  **답글 권한 스코프** — Threads `threads_manage_replies`(없으면 늘 403 → reply_ok 0) · LinkedIn 회사 댓글 `w_organization_social_feed`(Comments API 문서 · Community Management API 승인 뒤 다시 연결). 스코프를 바꾸면 이미 연결된 계정은 [다시 연결]해야 새 권한이 붙는다.
  LinkedIn 댓글 `message.text` 는 평문 — little 이스케이프는 게시물 commentary 에만(댓글에 하면 주소가 `utm\_source` 로 나간다).
  발송은 계정 언어 = 게시물 언어만(nextCandidate·recheck·testSend). 회귀 `node dev-backend/scripts/check-social-lang.js`(`--control` · `--control=lang` · `--control=claim` 양성 대조) + 기존 check-social-autopilot.
- **단계 3 (2026-12-13 · 인스타그램 통합 로그인)** — 인스타그램은 비즈니스용 Facebook 로그인 + 구성(`config_id` · scope 안 보냄) · 자격 `.env` `SOCIAL_META_APP_ID`·`SOCIAL_META_APP_SECRET`·`SOCIAL_INSTAGRAM_CONFIG_ID`(셋 다 있어야 configured · 넣기 `scripts/set-social-env.sh instagram`) ·
  교환 = 사용자 토큰 → 장기 → `/me/accounts` → 페이지의 `instagram_business_account` → **페이지 토큰만 저장**(만료 없음) · IG 없는 페이지만이면 `no_instagram_account` · 어댑터 호스트 `graph.facebook.com`.
  연결은 `socialTokens.connectToSlot` 한 문(자리 = provider × lang · `lang_conflict` · `slot_taken` · 다시 연결하면 `reply_ok` NULL) · 후보 2개 이상이면 고르기 `socialPick`(암호문 10분 · 본인만 · 1회 소비) → 관리자 라우트 `GET/POST /api/admin/social/connect-pick/:token`.
- **단계 4 (2026-12-13 · 한/영 계정 분리)** — 자리 = provider × lang. 준비됨 `platform_settings.social_ready` = `{provider:{ko,en}}`(옛 불리언 = ko · 읽기 `socialSettings.readyOf` 한 함수) · 켜기 증명·자동 꺼짐도 자리 단위(`provenSlots`·`forceOff(provider, lang)`) ·
  점유 `claimForSend(…, lang)` 이 lang 조건(다른 언어 계정이 집으면 0행) · 주인 없는 게시물은 그 자리 active 1개일 때만 · 연결 시작 `?lang=` 필수(채널 `langs` 에 없으면 400 bad_lang).
  **영상 계열은 ko 자리만**(Irene 결정 1 = A — 유튜브 langs ['ko'] · 백필·유튜브 올리기·발행 `publishOne` 이 lang ko 계정만 본다). 화면: 채널 카드 안 «한국어 / English» 줄(연결·준비됨·새 계정 모드 줄마다 · 백필은 한국어 줄) · 고르기 창 `?pick=`.
- **영상 게시물 글 판 2 (§4.7)** — `youtubeMeta` 가 SNS 글에 규칙 1·2·3·4·7 + 자기검토 1번 + `socialLint.videoTextIssues` · `copy_v: 2`. **copy_v 2 메타만** 발행 때 링크 위치(`link_mode`·`first_comment` — 링크 = 그 영상 유튜브 주소, threads 해시태그 #PlanQ 빼고 1개) · 옛 메타는 [메타 다시 만들기] 전까지 종전대로. 유튜브 제목·설명·태그는 «설명 첫 줄 = 시청자의 문제» 만.
  소재·영상 글 모두 마크다운(`**`·`__`·`#` 제목)은 정리가 걷고 남으면 `markdown` 위반 · 길이만 넘는 채널은 문장째 줄이기 LLM 1번(첫 줄·threads 끝 질문 유지 · 더 짧을 때만 받음 · 기계로 자르지 않는다).
- **자동 운영 S1~S4 (2026-12-19 · docs/SNS_MARKETING_STRATEGY.md · Fable 설계 DESIGN-READY F1~F5)** — 설정 `platform_settings.content_supply`(읽기·쓰기 `services/content/contentSettings` 한 곳 · **최상위 enabled 없음** — 단계마다: plan·cadence·auto_approve·article_auto_publish · 켜기 확인 409 `confirm_required`) · 화면 «SNS 발송 > 자동 운영»(맨 앞 탭 `?tab=auto` · `pages/Admin/social/auto/*` · 개요 `GET /api/admin/content-supply/overview` = `services/content/autoOverview` 한 벌).
  **리듬** = `socialCadence`(새 칸 `slot_at` 없음 — `scheduled_at` · 발송 조건은 `sendableWhere` 한 함수 · 놓친 자리 6시간 넘으면 안 몰아 보냄 `slot_missed` · 주 상한 KST 월~일 `sending_at` · 첫 4주 토 영상 덧자리 · 유튜브는 리듬 밖). [모두 멈추기] = 계획·리듬 끔 + 모든 SNS·유튜브 준비됨 끔(리듬만 끄면 옛 FIFO 로 나가므로) · [이번엔 빼기] = `supply_hold 'skipped_by_admin'`.
  **상황판 열쇠** = `machine_keys`(sha256 만 · 90일 · IP = `utils/workerAuth.normIp` · 실패 전부 같은 401 · 범위 403 · 분 60·하루 쓰기 500) — 발급·끊기는 관리자 화면(비밀번호 다시) · 문 `routes/content_supply.js`(/api/content-supply — 무인증 아님). 열쇠는 자기 것(`supply_key_id`)·안 나간 영상 게시물만, 사람이 고친 것·남의 것은 404 · 링크·해시태그·계정·시각·상태·공개는 서버가.
  **지문** `socialQuality.contentHash` 한 곳(본문·첫 답글·링크·링크 방식·카드 글 전부·영상 판) — 통과 보고(`attest`)는 그 값을 되돌려야 받고(24시간 안 자기 실행) **자동 승인 문은 `socialTransition.approveBySupply` 하나**(판정 `services/content/supplyGate.verdict` — 자동 승인 켜짐·열쇠 살아 있음·지문·기계 검사·민감·본문 주소·주 몫·준비됨 · 승인자 NULL). D5: 영상 게시물은 품질 기록이 있어야 자리 후보(`supplyGate.eligible`).
  **민감** `socialSensitive.check`(11묶음 + `@` — 걸리면 보류, 넓히기는 바로·좁히기는 Fable) · **글 자동 공개** `services/content/supplyArticles`(insights 초안만 · 블록 text·heading·step · HTML·주소 0(게시물과 같은 `urlProblem` + planq.kr 도) · sources 필수 · 새 글 주 1편 · 공개는 자리 하루 전 서버가 · 공개 뒤 열쇠 수정 409). **글 칸 불변식은 `checkFields` 한 함수** — 만들기·고치기(합친 결과)·발행 의사·공개 재검사가 같이 쓴다(2026-12-19 Fable 완료 검증 FAIL: 고치기로 빈 본문·빈 제목이 들어가 공개될 수 있었다).
  **주간 계획** `services/content/supplyPlan`(§3.3 모양 `{slot_at, provider?, kind, ref:{post_id|article_id|video_project_id}}` · slot_at 은 그 주 실제 리듬 자리만 · ref 는 열쇠가 닿는 행만 · 사람·다른 열쇠 계획은 못 덮음) → 읽는 곳 `socialCadence.plannedIds` 하나 · 화면 «① 계획 > 주간 계획» 표 = `weeksView`. 지표 `supplyMetrics`(숫자·우리 채널/other·캠페인 정규식만).
  운영 `migrate-content-supply.js`(배포 슬롯). 회귀 `node dev-backend/scripts/check-social-cadence.js`(`--control`) · `check-content-supply.js`(`--control=stale|revoked|sensitive`) · `check-help-links.js` · e2e `--suite autoops`(`E2E_AO_CONTROL=1`) · health-check secrets «상황판 열쇠». 상황판 쪽 `scripts/content-supply/`(README · `supply.js due` 매시) · 열쇠 넣기 `scripts/set-content-key.sh`.

## 스레드 장면 글 · 영상은 유튜브에만 (2026-12-31 · D150 2단계 · Fable 설계 `docs/marketing/scene/STAGE2_DESIGN.md`) — 위의 «영상 자리·글 자리 대체·백필·첫 4주 덧자리» 는 이 절로 바뀜
- **한국어 영상은 유튜브에만.** 리듬에 영상 자리가 없고(설정에 남은 video 칸은 무시), `socialSender.nextCandidate` 가 유튜브 밖 영상을 집지 않으며, 백필은 409 `video_spread_off`, 영상 발행(`channelsForPublish`)은 다른 채널 게시물을 만들지 않는다.
- **장면 글** = `services/social/socialScene` 한 곳. 원문은 `dev-backend/config/scenePosts.json`(글자 그대로 — 고치면 하니스 지문이 FAIL) · 행 `supply_ref 'scene:NN'`. 월·수·금 10:00, 맨 앞 하나만 자리를 갖는다. 앞 글이 실패·결과 모름·링크 답글 미완이면 줄이 선다.
  승인 문은 `socialTransition.approveScene` 하나 — 사람 승인·시험 발송 409 `scene_auto`, 고치기 409 `scene_locked`. 민감 검사 예외는 «대행사 대표님들» 한 구절뿐(넓히기는 Fable).
- **관문 둘(닫힌 쪽)** — 상담 신청 화면의 canonical 이 `/start-call/` + 시간 목록 API 성공, 그리고 답글 권한(`reply_ok` 또는 debug_token scopes). 하나라도 모르면 안 나간다.
- **한국어 글 링크는 상담 신청**(`channels.linkUrlFor(…,'ko')` · utm_source 채널별 · 첫 답글은 주소 한 줄). 이미 만든 글은 화면 관문이 열린 뒤 `rewriteKoLinks` 가 바꾸고, 지문이 맞던 것만 품질 기록을 잇는다. 영어는 종전대로.
- **자리를 비우는 문은 셋뿐** — 놓친 자리 · 한국어 영상 · 장면 글이 남은 동안의 스레드 다른 글. 남의 자리를 비우는 새 코드를 넣지 않는다.
- 반응 숫자 `socialMetrics`(스레드만 · 6시간마다 · 받은 칸만 저장, 못 받으면 비워 둔다) → 금요일 보고 `scripts/content-supply/friday.js`.
- 회귀 `cd dev-backend && node scripts/check-social-scene.js`(가짜 서버로 실제 발송 길 끝까지 · `--control` 11개). 중간에 끊지 않는다 — 끊기면 시험 행·설정이 남는다.
