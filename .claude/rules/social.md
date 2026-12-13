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
  **카드 두 벌** — 순번 없는 본(file·jpg) 기본 · 여러 장일 때만 순번 본(nfile·njpg). 고르는 함수 `socialMedia.cardPath` 하나 · 옛 v1 카드는 승인 때 `cardVariants` 가 다시 그린다(1장으로 나갈 옛 카드는 `card_rerender_needed`).
  **캐러셀**(threads·instagram·linkedin) = `socialCarousel.buildCardMedia`·`publishWithFallback` — 1장 대체는 분류 `final` 에서만(unknown·retry 금지 — 두 번 게시) · facebook 은 1장.
  **첫 답글 링크** = 본문과 다른 외부 발송 `socialReply`(점유 UPDATE · reply_unknown 자동 재시도 없음 · 본문 재발송 없음 · 자동 꺼짐·하루 몫에 안 셈) · 사람 문 `POST /posts/:id/reply-retry`. reply_state 를 바꾸는 문은 `socialTransition.noteReply` 하나.
  발송은 계정 언어 = 게시물 언어만(nextCandidate·recheck·testSend). 회귀 `node dev-backend/scripts/check-social-lang.js`(`--control` 양성 대조) + 기존 check-social-autopilot.
- **단계 3 (2026-12-13 · 인스타그램 통합 로그인)** — 인스타그램은 비즈니스용 Facebook 로그인 + 구성(`config_id` · scope 안 보냄) · 자격 `.env` `SOCIAL_META_APP_ID`·`SOCIAL_META_APP_SECRET`·`SOCIAL_INSTAGRAM_CONFIG_ID`(셋 다 있어야 configured · 넣기 `scripts/set-social-env.sh instagram`) ·
  교환 = 사용자 토큰 → 장기 → `/me/accounts` → 페이지의 `instagram_business_account` → **페이지 토큰만 저장**(만료 없음) · IG 없는 페이지만이면 `no_instagram_account` · 어댑터 호스트 `graph.facebook.com`.
  연결은 `socialTokens.connectToSlot` 한 문(자리 = provider × lang · `lang_conflict` · `slot_taken` · 다시 연결하면 `reply_ok` NULL) · 후보 2개 이상이면 고르기 `socialPick`(암호문 10분 · 본인만 · 1회 소비) → 관리자 라우트 `GET/POST /api/admin/social/connect-pick/:token`.
