# SNS 통합 자동 운영 — 유튜브 자동 올리기 · 재시도 · 해시태그 · 나중 연결 채널 · 결과 기록

> [Fable] 설계 판정 2026-12-12 · 구현 [Opus] · 플랫폼 마케팅 도구(business_id 없음 · platform_admin 전용)
> Irene 원문(12-12): «스레드·링크드인·유튜브·인스타를 PlanQ 서버에서 한 곳에서 통합 자동 운영되게 만들어 줘(영상 공방 발행 → 각 채널 게시 → 결과 주소를 PlanQ 에 기록, 실패 시 재시도·알림, 채널별 문구 길이·해시태그 맞춤). … 이 셋이 준비되는 순서대로 바로 붙일 수 있게 서버 쪽(채널 연결 화면·토큰 저장·게시 큐·결과 기록)을 먼저 만들고, Fable 설계 거쳐서 진행. 결정 필요한 것만 질문으로.»
> 앞 설계: `docs/SNS_PUBLISH_DESIGN.md`(단계 1·2) · `docs/DEMO_VIDEO_DESIGN.md` §20.5·§21.8(링크=발행·발송 규칙). 이 문서는 그 위에 **얹는 것만** 적는다 — 적지 않은 것은 앞 설계 그대로다.

## Irene 결정

**없음.** 되돌리기 어려운 선택(유튜브 공개 올리기·채널로 내보내기)은 전부 화면의 확인 창에서 Irene 이 그 순간 고른다(§2.3·§5). 아래는 Fable 이 정한 기본값이고 나중에 바꿀 수 있다 — 보고에 한 줄로만 알린다.

| 정한 것 | 값 | 바꾸는 곳 |
|---|---|---|
| 유튜브 공개 범위 | 확인 창 기본 «공개»(일부공개로 바꿔 올릴 수 있음) | 올릴 때 확인 창 |
| 유튜브 하루 올리는 수 | 6편(30편 = 5일) | `channels.js` youtube `dailyQuota` |
| SNS 채널 하루 몫 | 기존 그대로(계정당 1~5 · 기본 1) | SNS 발송 > 채널 |
| 자동 재시도 | 최대 3번(10분 → 1시간 → 6시간) | `socialRetry.js` 상수 |
| 구글 앱 | 로그인·메일용과 **따로** 새 구글 클라우드 프로젝트 | Irene 할 일 카드(§9) |

## 0. 사실 확인 (2026-12-12 · 공식 문서를 웹 요약 도구로 읽음 — 구현 때 원문을 한 번 더 보고 어댑터 머리 주석에 출처·날짜를 적는다)

| 물은 것 | 확인한 것 | 출처 |
|---|---|---|
| 미검증 API 프로젝트 = 비공개 고정? | **풀렸다고 적혀 있다.** 개정 이력 2026-11-02: 미검증 프로젝트로 올린 영상이 «no longer restricted to private viewing mode» · «reverses the policy announced on July 28, 2020». 공개 범위를 안 주면 기본 public | developers.google.com/youtube/v3/revision_history |
| videos.insert 할당량 | **1,600 단위가 아니다.** 2025-12-04 약 100 단위로 내림 → 2026-06-01 올리기 전용 몫으로 분리. 지금 문서: 호출당 1 · **프로젝트당 하루 100편**·분당 100 | 같은 이력 · /youtube/v3/docs/videos/insert · /determine_quota_cost |
| 스코프 | `youtube.upload`(올리기) — 올린 뒤 상태 읽기·채널 찾기는 `youtube.readonly` | videos/insert |
| OAuth 끝점 | 인가 `https://accounts.google.com/o/oauth2/v2/auth` · 토큰 `https://oauth2.googleapis.com/token` · `access_type=offline` + `prompt=consent` 로 갱신 토큰 | /youtube/v3/guides/auth/server-side-web-apps |
| 감사(audit) | 하루 몫을 **늘릴 때만** 필요(2021-07-01 항목). 30편·하루 6편에는 필요 없다 → 감사 신청 카드 **만들지 않는다** | 이력 |

**확인 못 함**(설계가 어느 쪽이어도 안전하게 짰다):
1. 위 두 변경이 요약 도구가 읽은 대로인지 **실측** — 첫 1편을 올린 뒤 `videos.list` 로 실제 공개 상태를 읽는다. 요청과 다르면(비공개로 잠김) 자동 발행을 하지 않고 알린다(§2.5).
2. 구글 동의 화면이 «테스트» 상태면 갱신 토큰이 7일 뒤 죽는다는 것(문서가 잘려 못 읽음 · 알려진 동작) → 카드에 «프로덕션으로 게시» 단계를 넣는다. 미인증 앱 경고 화면은 Irene 본인 계정이라 «고급 > 이동» 으로 지나간다.
3. 본인 확인 전 새 채널의 하루 업로드 한도 · `status.containsSyntheticMedia`(화면 녹화 + 합성 음성에 표시가 필요한가) — 구현 때 문서 확인, 필요 없으면 넣지 않는다.
4. Meta 앱이 개발 모드일 때 본인 계정(앱 역할)으로 Threads·Instagram 게시가 되는지 · LinkedIn Community Management 개발 등급의 게시 가능 여부 — 채널마다 «시험 1건» 실호출로 증명한다(준비됨 스위치가 그 장치).

## 1. 한눈에 — 무엇이 바뀌나

```
[영상 공방 · 링크 대기]                                  [SNS 발송 큐 — 기존 socialSender]
 ① [유튜브에 올리기](확인 창)  ─▶ social_posts(provider=youtube, approved)
                                      │ cron: 점유 → 서버 디스크 mp4 조각 올리기 → sent(유튜브 주소)
 ② 처리 끝·공개 확인(cron)  ◀──────────┘
      └▶ 기존 publishOne(링크=발행) 자동 호출 ─▶ 채널별 게시물(연결된 채널 approved · 아니면 draft)
                                                    │ cron: 계정별 하루 몫 → 게시 → sent + external_url
 ③ 실패: 밖에 아무것도 안 생긴 실패만 자동 재시도(3번) · 그 밖은 failed + 알림
 ④ 나중에 연결된 채널: [순서대로 내보내기](확인 창) → 쌓인 draft 를 approved 로
 ⑤ 영상 공방 상세 «채널 결과» 에 채널별 상태·주소
```

- **새 큐·새 상태 기계를 만들지 않는다.** 유튜브 올리기도 `social_posts` 한 줄 — 점유·시한·원장·감사·하루 몫·준비됨 스위치를 그대로 쓴다. status 를 바꾸는 문은 여전히 `socialTransition` 하나.
- **손으로 링크 붙여 넣기(기존)는 그대로 둔다** — 유튜브 연결 전에도, 자동 올리기가 막혀도 같은 발행 문(`publishOne`)으로 간다.
- ★ **순서의 사실**: 채널 게시물은 유튜브 주소가 있어야 태어난다(본문 링크·보내기 직전 «같은 영상인가» 재검사). LinkedIn 이 먼저 연결돼도 30편의 LinkedIn 게시는 **유튜브에 올라간 뒤**에 흐른다. 그 전에 LinkedIn 으로 나갈 수 있는 것은 인사이트 글 게시물(단계 1 흐름)과 Irene 이 손으로 올려 링크를 넣은 영상뿐이다. 유튜브 링크 없이 채널에 먼저 올리는 길은 만들지 않는다(§10).

## 2. 유튜브

### 2.1 공급자 (`services/social/socialProviders.js`)
- `HOSTS` 에 `gAuth: 'https://accounts.google.com'` · `gToken: 'https://oauth2.googleapis.com'` · `gApi: 'https://www.googleapis.com'`.
- `AUTO_PROVIDERS` 에 `'youtube'` · `SCOPES.youtube = ['https://www.googleapis.com/auth/youtube.upload', 'https://www.googleapis.com/auth/youtube.readonly']`(공백 구분). **지우기·고치기 권한(`youtube`·`youtube.force-ssl`)은 받지 않는다** — 토큰이 새도 영상을 지우거나 바꿀 수 없다.
- 자격 `.env SOCIAL_YOUTUBE_CLIENT_ID` · `SOCIAL_YOUTUBE_CLIENT_SECRET`(로그인용 `GOOGLE_CLIENT_ID` 와 섞지 않는다 — 민감 스코프 추가가 로그인·메일 앱 인증에 번지지 않게).
- `authorizeUrl`: `${gAuth}/o/oauth2/v2/auth` + `access_type=offline` · `prompt=consent` · `include_granted_scopes` 안 씀.
- `exchangeAndList`: `POST ${gToken}/token`(authorization_code) → `GET ${gApi}/youtube/v3/channels?part=snippet&mine=true` → 채널마다 `{external_id: 채널 id, display_name: 채널 이름, avatar_url, access_token, refresh_token, token_expires_at}`. **갱신 토큰이 안 오면 연결 실패 `no_refresh_token`**(화면: «구글 계정 권한에서 PlanQ 를 지우고 다시 연결») · 채널 0개면 기존 `no_accounts`.
- `refresh`: `POST ${gToken}/token`(refresh_token). 응답 `error=invalid_grant` 는 `SocialApiError({tokenInvalid:true})` 로 바꾼다(계정 expired + 알림 — 기존 길).
- `routes/social_oauth.js` 의 `PROVIDER_RE` 는 `AUTO_PROVIDERS` 에서 만든다(목록 두 벌 금지). 콜백 표면의 모양(무인증 · state 1회 소비)은 그대로 — 새 공개 라우트 없음.
- 콜백에서 공급자가 `error=unauthorized_scope_error`(LinkedIn 제품 승인 전)를 주면 `connect_error=scope_not_approved` 로 돌려보낸다(지금은 전부 `denied` 라 이유를 알 수 없다).

### 2.2 토큰 (`socialTokens.js`)
- 구글 접근 토큰은 1시간짜리다. **보내기 직전에 갱신**: `freshAccessToken(account)` — 갱신 토큰이 있고 만료가 5분 안이면(또는 만료 시각 없음) `providers.refresh` 후 저장하고 그 값을 준다. `socialSender.sendClaimed` 는 `accessTokenOf` 대신 이것을 부른다(다른 공급자는 갱신 토큰이 없으니 지금과 같은 값).
- `refreshExpiring`(7일 창 · 6시간마다)은 `youtube` 를 건너뛴다 — 안 그러면 늘 «곧 만료» 로 잡힌다.
- 갱신 토큰은 기존 `refresh_token_enc`(암호문 · 전역 toJSON 이 내림 · 운영 fallback 키면 저장 거절) 그대로.

### 2.3 올리기 = 발행 의사 (`routes/admin_videos.js` + `services/video/youtubeUpload.js` 새 파일)
- `POST /api/admin/videos/youtube-upload` `{ project_ids: [..최대 40], privacy: 'public'|'unlisted' }` · `?dry=1` 은 세기만(확인 창 문구용: 채널 이름 · N편 · 하루 6편 → 마지막 올라가는 날 · 줄별 거절 사유).
- 한 편씩 트랜잭션(한 줄 실패가 나머지를 막지 않는다 — `publish` 와 같은 모양). `videoTransition.lockProject` 안에서:
  1. `status === 'awaiting_link'` 아니면 `status_<x>` · 승인된 판에 그 종류의 파일(쇼츠 = portrait · 설명 = landscape)이 없으면 `file_missing` · `youtube_meta.title`/`description` 없으면 `meta_missing`(→ [유튜브 글 만들기] 먼저).
  2. active 유튜브 계정이 정확히 1개가 아니면 `youtube_not_connected` / `youtube_many_accounts`.
  3. 그 요청의 유튜브 게시물이 이미 있으면: `draft·approved·sending` → `already_queued` · `sent` → `already_uploaded`(응답에 그 주소 — 화면이 «이 주소로 발행» 으로 안내. 같은 영상을 유튜브에 두 편 만들지 않는다) · `failed` → `use_retry`(§3.4 의 다시 보내기).
  4. `social_posts` 1행을 **approved** 로 만든다(`socialTransition.createYoutubeUpload` 새 문 — 원장 `create` + `approve_upload`, 감사 포함):
     `provider:'youtube'` · `kind:'video'` · `video_project_id: p.id`(새 칸 §7) · `account_id: 그 계정` · `angle: 그 요청의 유튜브 게시물 최대 angle + 1` · `approved_by: 누른 관리자`
     · `body: 설명`(§4 의 유튜브 규칙으로 지은 것) · `link_url: null`
     · `media: { aspect, video_project_id, version_id: p.approved_version_id, yt: { title, tags, privacy, publish_state: 'pending' } }` — **제목·설명·태그를 승인 순간에 찍어 둔다**(승인한 것과 나가는 것이 같아야 한다. 뒤에 메타를 다시 만들어도 이 줄은 안 바뀐다).
- 화면 확인 창(외부 공개 — CLAUDE.md «확인을 받는다»): «유튜브 채널 **{채널 이름}** 에 **N편**을 **{공개|일부공개}** 로 올립니다. 하루 6편씩, 마지막은 ○월 ○일. **올라가서 처리가 끝나면 자동으로 발행됩니다** — 랜딩·도움말·블로그에 영상이 붙고, 연결된 채널(…)에 게시물이 순서대로 나갑니다.» 이 확인이 `publishOne` 의 «[발행]을 누른 관리자» 다.
- 일괄 순서: 기능 목록 순서로 한 기능의 설명 → 쇼츠(하루에 두 종류가 섞이게). `approved_at` 이 같으니 id 순 = 만든 순.

### 2.4 어댑터 (`services/social/adapters/youtube.js` · `needsFile: true` · `supports: ['video']`)
1. `POST ${gApi}/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status&notifySubscribers=true` — 본문 `{ snippet: { title, description, tags, categoryId: '28', defaultLanguage: 'ko' }, status: { privacyStatus, selfDeclaredMadeForKids: false, embeddable: true } }` · 헤더 `X-Upload-Content-Type: video/mp4` · `X-Upload-Content-Length`. 응답 `Location` = 세션 주소. step `yt_init`.
   - 세션 주소는 그 자체가 올리기 권한이다 — **원장·로그에 적지 않는다**(`onProgress({step:'yt_init'})` 만).
   - 세션 주소의 host 가 `HOSTS.gApi` 의 host(또는 `*.googleapis.com`)가 아니면 실패(토큰·바이트가 다른 곳으로 안 가게 — LinkedIn `isLinkedInHost` 선례).
2. 8MB 조각(256KB 배수)으로 `PUT 세션` + `Content-Range: bytes a-b/총` — `308` = 다음 조각 · 마지막 조각 `200/201` = 영상 자원. 조각마다 `onProgress({step:'yt_part'})`. step 은 마지막 조각만 `yt_commit`, 그 앞은 `yt_put`.
   - `socialHttp.request` 에 `accept: [308]` 옵션을 더한다(지금은 2xx 밖이면 던진다). 다른 호출부 동작 불변.
3. 반환 `{ external_post_id: 영상 id, external_url: 쇼츠면 https://youtube.com/shorts/<id> 아니면 https://www.youtube.com/watch?v=<id> }`.
- 제목 100자 · 설명 5,000바이트 · 태그 합 500자 — 넘으면 자르지 않고 `too_long`(compose 단계 실패 · 승인본 불변 원칙). `composeText` 를 쓰지 않는다(유튜브 전용 검사).
- `channels.js` 에 `{ provider:'youtube', mode:'auto', maxChars:5000, kind:'video', linkInBody:false, videoOnly:true, dailyQuota:6 }` — **채널 카드가 이 목록으로 그려져 유튜브 카드가 생긴다.** `socialDraft.js:93` 의 인사이트 글 소재 만들기는 `videoOnly` 를 건너뛴다(글 게시물에 유튜브 줄이 생기면 안 된다). `CHANNELS` 를 도는 다른 곳도 구현 때 전수 확인(status-values 규칙).
- `socialSender`:
  - `recheck` 맨 앞 유튜브 가지: 요청 `awaiting_link` ∧ `approved_version_id === media.version_id` ∧ 그 요청에 공개 `marketing_videos` 없음 → 아니면 failed `video_state_changed` · 파일만 없으면 기존 `releaseClaim(file_missing)`. 제목은 `media.yt.title`.
  - `nextCandidate` 의 하루 몫: `channelOf(provider).dailyQuota || settings.daily_quota`.
  - 영상 시한 30분(진행 신호 기준)은 그대로 — 조각마다 신호가 간다.

### 2.5 올린 뒤 — 공개 확인 → 자동 발행 (`youtubeUpload.followUp()` · `socialSender.tick` 끝에서 한 번)
- 대상 술어(한 함수): `provider='youtube' ∧ status='sent' ∧ external_post_id 있음 ∧ media.yt.publish_state='pending'`.
- 줄마다 `GET ${gApi}/youtube/v3/videos?part=status,processingDetails&id=<id>`(1단위):
  | 읽은 것 | 하는 일 | publish_state |
  |---|---|---|
  | `uploadStatus='processed'` ∧ `privacyStatus` = 요청값(`public`/`unlisted`) | 요청이 아직 `awaiting_link` 면 `marketingVideo.publishOne({project_id, youtube_video_id}, post.approved_by)` → 성공 시 게시물에 `marketing_video_id` 를 채운다 · SEO 산출물 다시 만들기(기존 `publish` 라우트와 같은 뒷일) · `video:changed`·`social:changed` 신호 | `done` |
  | `privacyStatus='private'`(요청과 다름 = 구글이 잠금) | **발행 안 함.** 알림 1번 «유튜브가 영상을 비공개로 잠갔습니다 — 스튜디오에서 공개로 바꾼 뒤 [이 주소로 발행]» | `locked_private` |
  | `uploadStatus` `rejected`·`failed`·`deleted` 또는 항목 없음 | 발행 안 함 · 알림 1번(사유 `rejectionReason`/`failureReason`) | `rejected` |
  | 아직 처리 중 | 그대로 둔다. 올린 지 24시간 넘으면 알림 1번 | `gave_up` |
  | 요청이 `awaiting_link` 가 아님(그 사이 손으로 발행·보관) | 아무것도 안 함 | `done` |
  | `publishOne` 이 409(`duplicate_link` 등) | 알림 1번(코드 포함) | `publish_failed` |
- `publish_state` 는 `socialTransition.noteFollowUp(id, state, message)` 한 문으로만 바꾼다(status 불변 · 원장 1줄 · 감사). **`pending` 이 아닌 줄은 다시 보지 않는다** → 발행 취소로 `awaiting_link` 로 돌아와도 자동으로 다시 발행하지 않는다.
- 겹침: `publishOne` 자체가 요청 잠금 + `awaiting_link` 검사라 두 번 불려도 한 번만 된다. followUp 은 tick 의 `running` 가드 안.
- 자동 발행에는 `oembedCheck` 를 따로 부르지 않는다(위 API 읽기가 더 정확하다 — 본인 영상의 실제 상태).

### 2.6 손 링크와의 충돌 (`marketingVideo.publishOne` 안 · 같은 트랜잭션)
- 그 요청의 유튜브 게시물이 `sending` → 409 `youtube_uploading`(올리는 중에 다른 링크로 발행 금지).
- `draft·approved` → `socialTransition.cancelYoutubeUpload`(action `cancel_by_link`)로 취소 — 손으로 이미 올렸는데 서버가 또 올리는 것을 막는다.
- `sent ∧ pending` 인데 붙여 넣은 id 가 같으면 그대로 진행하고 `done` 으로(사람이 먼저 누른 것).
- `unpublishInTx` 는 유튜브 게시물을 건드리지 않는다(올라간 영상은 유튜브에 그대로 있다 — 우리는 지울 권한이 없다. 화면 안내 문구에 한 줄).

## 3. 실패 — 재시도·알림

### 3.1 원칙 (앞 설계 «자동 재시도 없음» 을 이렇게 바꾼다)
**«밖에 보이는 것을 아무것도 만들지 않았다» 가 증명되는 실패만 자동으로 다시 보낸다. 증명이 안 되면 지금처럼 사람이 채널에서 확인한다.** 두 번 게시되는 것이 한 번 늦는 것보다 나쁘다.

### 3.2 분류 — 한 함수 `services/social/socialRetry.classify(err, adapter)` → `'retry' | 'final' | 'unknown'`
어댑터마다 **확정 단계**(그 호출이 성공하면 게시물이 밖에 보이는 호출)를 `commitSteps` 로 내보낸다:

| 어댑터 | commitSteps | 그 앞 단계(밖에 안 보임) |
|---|---|---|
| threads | `publish` | container · status |
| instagram | `publish` | container · status |
| facebook | `video` · `photo` · `feed`(호출 하나가 곧 게시) | 없음 |
| linkedin | `post` | image_init · image_put · video_init · video_put · video_finalize · video_status |
| youtube | `yt_commit`(마지막 조각) | yt_init · yt_put |

| 실패 모양 | 판정 |
|---|---|
| `tokenInvalid`(Meta 190 · 401 · invalid_grant) | `final` — 계정 expired + 알림(기존). 다시 연결 뒤 [다시 보내기] |
| 확정 **앞** 단계 + 일시적(네트워크·timeout·HTTP 429·5xx·`processing_timeout`·`container_error`/`container_expired`) | `retry` |
| 확정 **앞** 단계 + 그 밖 4xx · `compose` 단계(`too_long`·`empty_body`·`text_not_supported`) · `video_processing_failed` · `no_adapter` · 재검사 실패 사유 | `final` |
| 확정 단계 + HTTP 4xx 응답을 **받음**(공급자가 거절했다 = 안 만들어졌다): 429 → `retry` · 그 밖 → `final` | |
| 확정 단계 + 네트워크·timeout·5xx(받았는지 모른다) · `no_post_id` | `unknown` |
| 확정 **뒤**(permalink 읽기 실패) | 실패가 아니다 — 어댑터가 이미 삼킨다(sent · 주소만 없음) |
| 시한 넘김(프로세스가 죽음 — 어느 단계였는지 모른다) | `unknown`(기존 `failStale` 그대로 `result_unknown`) |

- 확정 단계에 오류가 났는데 판정이 애매하면 `unknown` 으로 떨어뜨린다(기본값 = 안전한 쪽).
- 유튜브 `yt_commit` 의 `unknown` 은 세션에 상태를 물어 풀 수 있지만(Content-Range `*/총`) 이번에는 하지 않는다 — 사람이 채널에서 본다.

### 3.3 재시도 방식 (새 status 없음)
- `social_posts` 새 칸 `attempt_count TINYINT NOT NULL DEFAULT 0` · `next_attempt_at DATETIME NULL`(§7).
- `sendClaimed` 의 catch: `classify` 가 `retry` ∧ `attempt_count < 3` → `socialTransition.releaseForRetry(id, 사유, nextAt)`:
  sending → **approved** · `sending_at`·`heartbeat_at` NULL(하루 몫에 안 센다 — 밖에 아무것도 안 나갔다) · `attempt_count + 1` · `next_attempt_at` · `error_message='retry: <사유>'` · 원장 action `retry_scheduled`(status_code 포함) + 감사.
- 간격: 1번째 10분 · 2번째 1시간 · 3번째 6시간. 429 에 `Retry-After` 가 있으면 그것과 비교해 긴 쪽(상한 24시간) — `SocialApiError` 에 `retryAfter` 를 싣는다(`socialHttp.request` 가 헤더를 읽음).
- `nextCandidate` 의 where 에 `next_attempt_at IS NULL OR next_attempt_at <= now` 한 줄. 기존 `file_missing` 1시간 쉼 조건은 **건드리지 않는다**.
- 3번을 다 쓰면 `markFailed('retry_exhausted: <마지막 사유>')`.
- `claimForSend`·`markSent` 는 `next_attempt_at` 를 NULL 로. `editContent`(본문 수정 → draft)·`requeueFailed` 는 `attempt_count=0`.
- 시험 1건 보내기(testSend)도 같은 분류를 탄다(재시도로 풀리면 approved 로 돌아가고, 준비됨이 꺼져 있으면 cron 이 안 집으니 사람이 다시 누른다 — 화면에 «다시 시도 예정 ○시» 가 아니라 «일시 오류 — 다시 눌러 주세요»).

### 3.4 사람이 푸는 두 문 (`socialTransition` 새 전이 · 라우트 `POST /api/admin/social/posts/:id/(retry|resolve-sent)`)
- `requeueFailed(id, userId)` — failed → approved(`approved_by=userId` · `approved_at=now` · `attempt_count=0` · `next_attempt_at=NULL` · error 비움). 지금은 failed 를 본문을 고치지 않고는 다시 보낼 길이 없다.
  - 영상 게시물이면 `videoBodyProblem` 을 다시 본다 · 유튜브 게시물이면 §2.3 의 1번 검사를 다시 본다.
  - `error_message` 가 `result_unknown` 이면 화면 확인 창: «**{채널}** 에 실제로 안 올라간 것을 확인했나요? 올라가 있으면 **두 번 게시**됩니다.»
- `resolveSent(id, userId, externalUrl)` — failed → sent(«올라가 있었다»). `external_url` 필수(https). `external_post_id` 는 채우지 않는다(준비됨 스위치의 «증명» 에 세지 않는다) — **단 유튜브 게시물은 주소에서 영상 id 를 뽑아(`parseYoutubeId`) `external_post_id` 로 넣는다**(아니면 400 `bad_link`) → §2.5 가 이어서 발행한다.
- 기존 `markPosted`(approved → sent)는 그대로.

### 3.5 연속 실패 자동 꺼짐 (메일 자동 회신 규칙 16 과 같은 모양)
- `markFailed` 뒤 그 계정의 최근 끝난 3건(sent·failed, `updated_at` 순)이 모두 failed 이고 `result_unknown` 이 아니면 → `socialSettings.forceOff(provider, reason)`(준비됨 끔 · 감사 `social.ready_auto_off`) + 알림. 권한이 빠진 채널이 하루 한 건씩 30편을 전부 failed 로 만드는 것을 막는다. 다시 켜기는 사람(이미 증명된 채널이라 스위치가 켜진다).

### 3.6 알림 (`notifyPlatformAdmins` · 링크 `/admin/social`)
| 때 | 알림 |
|---|---|
| 재시도 예약 | **없음**(원장에만) |
| `final` 실패 · 재시도 소진 | 즉시 1번 — 채널·제목·사유 |
| `result_unknown` | 즉시(기존) |
| 토큰 무효 · 만료 임박 | 기존 그대로 |
| 연속 3건 실패로 자동 꺼짐 | 즉시 |
| 유튜브 잠김·거절·24시간 처리 안 끝남·자동 발행 실패 | 즉시 1번(§2.5) |
| 성공 | 없음(화면 «채널 결과» 에서 본다) |

## 4. 채널별 문구·해시태그

- **만드는 곳은 그대로**: 글 = `youtubeMeta.js`(LLM 한 번, 영상이 링크 대기가 될 때) · 채널 본문 조립 = `marketingVideo.snsBody`(발행 순간, LLM 안 부름). 해시태그·길이는 **서버가 규칙으로** 붙인다 — 새 파일 `services/social/hashtags.js`(순수 함수 2개: `toHashtags(tags)` · `stripTrailingHashtags(text)`).
- 해시태그 재료 = `youtube_meta.tags`. `toHashtags`: 맨 앞에 `#PlanQ` 고정 → 태그마다 공백·문장부호 제거(글자·숫자·`_` 만, 한글 유지) · 30자 넘으면 버림 · 대소문자 무시 중복 제거.
- LLM 지시문(`youtubeMeta.SYSTEM`)에서 인스타그램의 «+ 3-6 hashtags» 를 빼고 «SNS texts must NOT contain hashtags or URLs — the server appends them» 으로. **이미 만들어 둔 30편의 글은 다시 만들지 않는다** — `stripTrailingHashtags` 가 본문 끝의 해시태그 줄을 걷어낸 뒤 서버 규칙으로 다시 붙인다.

| 채널 | 상한(기존 maxChars) | 조립 순서 | 해시태그 수 | 링크 |
|---|---|---|---|---|
| YouTube 제목 | 100 | 메타 제목(쇼츠는 끝에 ` #Shorts` — 기존) | — | — |
| YouTube 설명 | 5,000 | 메타 설명(끝 줄 `https://planq.kr` — 기존) + 빈 줄 + 해시태그 | 3(유튜브가 제목 위에 앞 3개를 보여 준다) | planq.kr |
| YouTube 태그 | 합 500 | `meta.tags` 그대로(넘으면 뒤에서 버림) | — | — |
| LinkedIn | 3,000 | 본문 + 빈 줄 + 유튜브 링크 + 빈 줄 + 해시태그 | 3 | 본문 안 |
| Facebook | 5,000 | LinkedIn 과 같음 | 2 | 본문 안 |
| Threads | 500 | 본문 + 빈 줄 + 유튜브 링크 + 빈 줄 + 해시태그 | 1 | 본문 안 |
| Instagram | 2,200 | 본문 + 빈 줄 + 해시태그(링크 없음 — 누를 수 없다) | 5 | 없음 |

- 길이가 넘칠 때 버리는 순서: **해시태그(뒤에서부터) → 본문 끝**. 링크는 끝까지 남긴다. 본문을 자를 때는 마지막 공백·줄바꿈에서 끊고 `…` 를 붙인다(지금은 글자 중간에서 잘린다).
- `videoBodyProblem` 은 그대로 통과해야 한다(해시태그에 점·주소가 없다) — 구현 때 30편 메타 전부로 `snsBody` → `videoBodyProblem` null 을 센다(§8).
- LinkedIn 은 `littleEscape` 가 `#단어` 를 살린다(기존). 인사이트 글 게시물(`socialDraft`)의 문구 규칙은 이번에 건드리지 않는다.

## 5. 나중에 연결되는 채널 — 순서대로 내보내기

- 발행 때 연결 안 된 채널은 지금처럼 **draft(사유 not_connected)** 로 태어난다(본문·해시태그는 그때 지어짐). 연결하는 순간 자동으로 내보내지 않는다 — 외부 발송은 어디로·몇 건이 가는지 확인을 받는다.
- `GET /api/admin/social/overview` 의 채널별 값에 `backlog`(그 채널의 «공개 중인 영상 ∧ 최신 angle ∧ kind=video ∧ draft» 수 — 술어 한 함수 `socialBackfill.where(provider)`)를 싣는다.
- 채널 카드: 계정이 연결돼 있고 `backlog > 0` 이면 «아직 안 나간 발행 영상 N편 · [순서대로 내보내기]».
- `POST /api/admin/social/backfill` `{ provider }` (`?dry=1` = 세기):
  - active 계정이 정확히 1개여야 한다(아니면 409) · 대상마다 `approveByPublishIntent(post.id, req.user.id, mv.youtube_video_id)`(본문 검사 통과분만 approved · 걸린 것은 draft 로 남기고 사유를 돌려준다). 발행 순서(게시물 id 순)로 승인.
  - 확인 창: «**{계정 이름}** 으로 **N건**이 나갑니다. 하루 {몫}건씩, 마지막 게시 ○월 ○일.{준비됨이 꺼져 있으면: ‹자동 발송 준비됨› 을 켜기 전에는 나가지 않습니다 — 먼저 시험 1건.}»
  - 감사 `social.backfill`(provider·건수·게시물 id).
- 그 뒤는 기존 큐: 계정별 하루 몫(기본 1 · 1~5) · 가장 오래 승인된 것부터 · 인사이트 글 게시물과 같은 줄.
- 연결 **뒤**에 발행되는 영상은 지금처럼 `publishOne` 이 바로 approved 로 만든다(백필 불필요).

## 6. 결과 기록 — 영상 공방에서 보이게

- `GET /api/admin/videos/projects/:id` 응답에 `channels: [{ provider, status, external_url, error_message, sent_at, attempt_count, next_attempt_at, publish_state? }]` — 유튜브 게시물(`video_project_id`)의 최신 angle 1줄 + 그 요청의 `marketing_videos` 에 달린 채널 게시물 중 채널별 최신 angle. 모양은 `routes/admin_social.js serializePost` 를 `services/social/postView.js` 로 옮겨 **한 벌**로 쓴다(토큰·경로 없음 — 기존 화이트리스트에 `attempt_count`·`next_attempt_at`·`video_project_id`·`publish_state` 추가).
- `GET /api/admin/videos/projects`(목록)에는 요청마다 `sns: { sent, total, failed }` 만(쿼리 2번으로 묶어 센다 — 줄마다 조회 금지).
- 화면 `VideoProjectDrawer` «채널 결과» 칸: 채널 이름 · 상태 칩(대기/보내는 중/게시됨/실패/다시 시도 예정 ○시/결과 확인 안 됨) · 게시됨이면 주소 링크(새 탭) · 실패면 사유 + [SNS 발송에서 열기]. 목록 줄에는 `게시 3/4` 칩(실패 있으면 빨강).
- 실시간: `socialSender.signal` 이 이미 `marketing_video_id` 를 싣는다 → 유튜브 게시물은 `video_project_id` 도 싣고, `AdminVideosPage` 가 `social:changed` 를 듣고 다시 읽는다(기존 `video:changed` 옆 · 250ms 묶기 · `useVisibilityRefresh` 는 이미 있음).
- 상태 칩은 모르는 값을 기본값으로 떨어뜨리지 않는다(`status-values` 규칙) — `publish_state` 6값·status 7값 전부 문구(ko/en).

## 7. 데이터 — 운영 마이그레이션 `dev-backend/scripts/migrate-social-autopilot.js` (멱등 · 배포 슬롯, 코드보다 먼저)

| 표 | 바꿈 | 왜 |
|---|---|---|
| `social_posts` | `attempt_count TINYINT NOT NULL DEFAULT 0` | 자동 재시도 횟수 |
| `social_posts` | `next_attempt_at DATETIME NULL` | 다음 시도 시각 |
| `social_posts` | `video_project_id INT NULL` + UNIQUE `social_posts_upload_unique (video_project_id, provider, angle)` | 유튜브 올리기 게시물의 대상 요청(다른 게시물은 NULL — UNIQUE 에 안 걸린다). 같은 요청을 두 번 줄 세우지 못하게 |

- ENUM 은 안 바꾼다 — `social_accounts.provider`·`social_posts.provider` 에 `'youtube'` 가 처음부터 들어 있다(`migrate-social.js` 실측).
- `platform_settings.social_ready` 는 JSON 이라 `youtube` 키가 그냥 들어간다(`normalizeReady` 가 `AUTO_PROVIDERS` 로 만든다).
- 롤백: 코드 되돌리기만. 칸·인덱스 잔존 무해. 모델(`SocialPost.js`)·`db-schema.md` 같이 고친다.

## 8. 단계 — 준비되는 순서대로 붙는다

**P0 공통(채널 자격 없이 지금 다 만든다)** — §3 재시도·두 문·자동 꺼짐 · §4 해시태그 · §5 백필 · §6 결과 · §7 마이그레이션 · §9 자격 넣기 스크립트 · 시험 하니스.
**P1 유튜브 코드** — §2 전부(공급자·토큰·올리기·어댑터·올린 뒤·충돌) + 화면(유튜브 카드 · 링크 대기 [유튜브에 올리기]/[N편 전부]).
→ P0+P1 을 한 묶음으로 dev 에서 끝내고 **Fable 완료 검증 1회**(외부 발송 규칙 변경 + 새 토큰 — 공용 기준 gate) → 운영 반영은 다음 배포 때.

그 뒤는 **Irene 쪽 준비가 끝나는 채널부터**, 채널마다 같은 다섯 걸음(코드 변경 없음):
1. 자격 넣기(§9 스크립트) → 2. 채널 카드 [연결] → 3. approved 게시물 1건으로 [시험 1건 보내기](실제 게시 — 확인 창) → 4. «자동 발송 준비됨» 켜기 → 5. (쌓인 것이 있으면) [순서대로 내보내기].
- **LinkedIn**(가장 먼저 준비됨): 3 의 시험감은 인사이트 글 게시물 1건(영상 게시물은 유튜브 뒤에야 생긴다 — §1 ★) 또는 Irene 이 손으로 올린 영상 1편.
- **YouTube**(채널 본인 확인 뒤): 3 = 링크 대기 1편을 [유튜브에 올리기] → SNS 발송 화면의 그 게시물에서 [시험 1건 보내기] → 올라간 뒤 §0 «확인 못 함 1» 을 실측(공개 상태) → 4 → 나머지 29편 [전부 올리기].
- **Meta**(앱 생긴 뒤): Threads → Instagram 순. 공개 미디어 주소(`/api/social-media`)를 Meta 가 가져가므로 운영에서만 시험이 된다.

**검증(P0+P1 · 자체 검증은 실제로 돌려 숫자로)** — 새 스크립트 `dev-backend/scripts/check-social-autopilot.js`: 로컬 가짜 공급자 서버(127.0.0.1 임의 포트)를 띄우고 `setHostsForTest` 로 주소를 돌린 뒤 `socialSender.tick({adapter:{pollMs:0}})`·`testSend`·`followUp` 을 직접 부른다. 시험 행은 `[확인용]` 계정·게시물, 끝나면 지운다. 최소 항목:
1. 분류표 전 칸(§3.2) — 어댑터 5개 × (앞 단계 5xx · 앞 단계 400 · 확정 단계 timeout · 확정 단계 400 · 확정 단계 429) → retry/final/unknown 기대값과 일치.
2. 재시도: 앞 단계 503 두 번 뒤 성공 → sent 1건 · 가짜 서버의 확정 호출 **정확히 1번** · attempt_count 2 · 하루 몫 1만 소모. 3번 소진 → failed `retry_exhausted` + 알림 1.
3. ★ 중복 없음 양성 대조: 확정 단계 timeout → failed `result_unknown` · 그 뒤 tick 10번 돌려도 확정 호출 수 그대로. (분류를 일부러 `retry` 로 바꾸면 확정 호출이 2가 되어 **검사가 FAIL** 하는지 한 번 확인.)
4. 유튜브: 308 조각 3개 → 201 → sent · 세션 주소가 원장·로그 문자열에 없음 · 갱신 토큰으로 접근 토큰 갱신 1번 · `invalid_grant` → 계정 expired.
5. 올린 뒤: processed+public → `publishOne` 1번(요청 published · 채널 게시물 생성 · 게시물에 marketing_video_id) · followUp 을 동시에 2번 불러도 발행 1번 · private → 발행 0 + `locked_private` + 알림 1 · 발행 취소 뒤 followUp → 다시 발행 **안 함**.
6. 충돌: 유튜브 게시물 approved 인 요청에 손 링크 발행 → 그 게시물 canceled · sending 이면 409.
7. 백필: 연결 전 발행 3편 → draft 3 · 연결 후 backfill → approved 3(id 순) · 하루 몫 1 로 tick → 1건만 · 두 번 눌러도 3.
8. 해시태그: 운영 30편과 같은 모양의 메타(dev 의 기능 영상 메타 전부)로 채널 4개 `snsBody` → 길이 ≤ 상한 · 해시태그 수 = 표 · 링크 보존 · `videoBodyProblem` null 전부.
9. 사람 문: failed → retry → approved → sent · result_unknown → resolve-sent(주소) → sent · 유튜브 resolve-sent 는 id 를 뽑아 followUp 이 이어감.
10. 자동 꺼짐: 연속 final 3건 → 준비됨 false + 감사 + 알림 · unknown 이 섞이면 안 꺼짐.
11. 권한·비밀: 새 라우트 4개 비관리자 403 · `health-check --category=secrets` «SNS 연결 계정» 에 유튜브 계정(갱신 토큰 포함) 추가 → 응답 원문에 토큰 0.
12. 화면 3폭(폰·태블릿·데스크탑): 유튜브 채널 카드 · [유튜브에 올리기] 확인 창 문구(채널 이름·편수·날짜) · «채널 결과» 칩·링크 — 보이는가까지(`elementFromPoint`). `--suite socialadmin`·`videoadmin` 에 더한다.
13. 가드: `npm run build` · `guard-invariants`(i18n·parity·duproute) · `health-check`.
- **실호출 숫자는 채널마다 따로**(운영 · Irene 이 누른 시험 1건): 게시물 주소가 `external_url` 에 기록됐는가 · 채널에서 실제로 보이는가. 이 숫자가 없는 채널은 «붙었다» 고 보고하지 않는다(§21.8 차단 4 그대로).

## 9. 자격 넣기 — 값이 채팅을 지나지 않게 (LinkedIn 부터)

**리디렉션 주소**(`socialProviders.redirectUri` = `APP_URL + /api/social-oauth/<provider>/callback` · 채널 카드에도 같은 값이 보인다 — 등록할 때는 **카드에 보이는 값을 그대로 복사**):
- 운영 `https://planq.kr/api/social-oauth/linkedin/callback` · 개발 `https://dev.planq.kr/api/social-oauth/linkedin/callback` — 둘 다 등록(LinkedIn 앱 > Auth > Authorized redirect URLs).
- 유튜브 `…/api/social-oauth/youtube/callback` · Threads `…/threads/callback` · Instagram `…/instagram/callback`.
- 운영 `.env` 의 `APP_URL` 이 `https://planq.kr` 인지는 **확인 못 함**(운영을 읽지 않았다) — 아래 스크립트가 넣은 뒤 계산된 리디렉션 주소를 출력한다.

**새 스크립트 `scripts/set-social-env.sh <linkedin|youtube|threads|instagram|facebook> [--dev]`** (`setup-prod-fcm.sh` 선례 · 멱등):
1. Client ID 를 묻고(`read -r`), Secret 을 **안 보이게** 묻는다(`read -rs`). 인자·환경변수로 받지 않는다(명령 기록·`ps` 에 남는다).
2. 값은 **표준입력으로만** 운영에 보낸다: `printf '%s\n%s\n' "$ID" "$SECRET" | ssh irene@87.106.78.146 'node -e "<stdin 두 줄을 읽어 .env 의 SOCIAL_<P>_CLIENT_ID/SECRET 줄을 바꾸거나 더하는 짧은 스크립트>"'` — 먼저 `.env.bak.<시각>` 사본 · 권한 640 유지 · 값은 따옴표·`$` 가 있어도 깨지지 않게 node 가 쓴다(sed 치환 금지).
3. `SOCIAL_PUBLISH_ENABLED=1` 이 없으면 «자동 발송 기능을 켤까요? (채널별 ‹준비됨› 스위치가 꺼져 있는 동안은 아무것도 안 나갑니다) [Y/n]» 을 묻고 넣는다(시험 1건 보내기도 이 값이 있어야 된다).
4. `pm2 restart planq-prod-backend --update-env` → 확인은 **값 없이**: `configured: true` · `encryption key: ok|fallback(연결이 거절됨)` · `redirect_uri: …` 세 줄만 출력.
5. `--dev` 는 같은 일을 `/opt/planq/dev-backend/.env` + `planq-dev-backend` 에.
- 대화형이라 방 안 «!» 로는 못 돌린다 → 상황판 `act` 질문의 `"terminal":["bash /opt/planq/scripts/set-social-env.sh linkedin"]`(«!» 없이 = 서버 창에서 하기). 굵은 질문: «**서버 창에서 위 명령을 실행하고 «했어요» 라고 답해 주실래요?**» → 답이 오면 방이 운영 `overview` 의 `app_configured` 를 읽기로 확인하고 이어서 «채널 카드 [연결] 을 눌러 주세요».
- 비밀값을 로그·감사·응답에 싣지 않는다(기존 `scrub`). 운영 `.env` 에 `DEV_LOGIN_SECRET` 을 넣지 않는 규칙과 무관.

**Irene 이 밖에서 할 일(따로 카드 — 외부 서비스 화면 · 구현 방이 `/api/todos` 로 하나씩 · steps 4줄 이하)**
| 카드 | 순서 요지 | then(다 했어요 뒤) |
|---|---|---|
| LinkedIn 앱 마무리 | 업무 이메일 인증 코드 입력 → Products 에서 Community Management API 승인 확인 → Auth 탭에 리디렉션 주소 2개 등록 → Client ID·Secret 화면을 열어 둔 채 서버 창 명령 | 자격 확인 → [연결] 안내 → 시험 1건 |
| 구글 클라우드(유튜브) | 새 프로젝트 «PlanQ YouTube» → YouTube Data API v3 사용 → OAuth 동의 화면(외부 · **프로덕션으로 게시**) → OAuth 클라이언트(웹) + 리디렉션 주소 2개 | 서버 창 명령(youtube) → [연결](PlanQ 채널 선택) |
| 유튜브 채널 본인 확인 | 대기 중(Irene) — `waitFor` 없이 따로 | 확인되면 첫 1편 올리기 |
| Meta 앱 | developers.facebook.com 로그인 → 앱 만들기(Threads 사용 사례 · Instagram 로그인) → 각 리디렉션 주소 → Threads·Instagram 각각의 앱 ID·시크릿 | 서버 창 명령(threads · instagram) |
- Threads·Instagram 은 Meta 앱 안에서도 **각자 다른 앱 ID·시크릿**을 준다(알려진 동작 · 확인 못 함 — 대시보드에서 보이는 대로) → 스크립트를 채널마다 한 번씩.

## 10. 되돌리기 어려운 것과 안전장치

| 되돌리기 어려운 것 | 장치 |
|---|---|
| 유튜브에 공개로 올라감 | 확인 창(채널 이름·편수·공개 범위) · 승인 순간 제목·설명 스냅숏 · 하루 6편 · **준비됨 스위치(첫 1편은 사람이 누르는 시험 1건)** · 같은 요청 두 번 줄 세우기 금지(UNIQUE + 요청 잠금) · 올리기 전 재검사 |
| 자동 발행(랜딩·블로그·채널 게시물이 사람 클릭 없이 생김) | 그 클릭이 올리기 확인 창이다(문구에 명시 · `approved_by` 가 발행자) · 요청 공개 상태를 API 로 읽어 요청값과 같을 때만 · `pending` 한 번만 · 발행 취소 뒤 자동 재발행 없음 |
| 채널에 두 번 게시 | 재시도는 «확정 앞 단계 + 일시적» 만(§3.2) · 모르면 unknown · 사람 [다시 보내기] 에 경고 · 점유는 기존 조건부 UPDATE + GET_LOCK · 양성 대조 검증(§8-3) |
| 잘못된 채널로 30편 | 백필 확인 창(계정 이름·건수·마지막 날) · 계정 1개일 때만 · 연속 3건 실패 자동 꺼짐 |
| 토큰(유튜브 갱신 토큰 = 오래 사는 올리기 권한) | 스코프 최소(올리기 + 읽기 — 지우기·고치기 없음) · `*_enc` · 운영 fallback 키면 저장 거절 · 응답·로그·원장에 없음(세션 주소 포함) · 연결 해제 = 토큰 삭제 |
| 공개 표면 | **새 무인증 라우트 없음.** OAuth 콜백이 유튜브를 받는 것뿐(같은 state 1회 소비) · 공개 미디어 주소는 유튜브에 쓰지 않는다(바이트를 우리가 올린다) |
| 전체 정지 | `.env SOCIAL_PUBLISH_ENABLED` 빼고 재시작(전부 멈춤) · 채널별 준비됨 끄기(즉시 · 확인 없이) |

**«준비됨 스위치(첫 발송 증명)» 규칙과의 관계** — 그대로 지키고 유튜브에도 똑같이 건다. cron 은 준비됨이 켜진 채널만 집고, 켜기는 그 채널에 외부 id 가 있는 sent ≥ 1(= 사람이 누른 시험 1건)이 있어야 한다. 자동 재시도·백필·자동 발행 어느 것도 이 스위치를 우회하지 않는다(재시도는 approved 로 돌아가 같은 술어를 다시 통과해야 한다). `resolveSent` 로 사람이 «올라갔다» 고 표시한 것은 증명에 세지 않는다(유튜브만 예외 — 영상 id 를 실제로 넣으므로 센다).

**하지 않는 것(이번)** — 유튜브 링크 없이 채널에 먼저 올리기 · 유튜브 영상 고치기·지우기·썸네일 올리기 · `result_unknown` 자동 판별(공급자 조회) · 인사이트 글 게시물의 문구 규칙 변경 · X·TikTok · 성과 읽기(단계 3) · 감사(audit) 신청 · 앱 자격을 DB 에 넣는 화면(Irene 지시 = .env).

## 11. 구현 메모 (Opus 가 그대로 따라 할 순서)
1. `migrate-social-autopilot.js` + 모델 3칸 → dev 적용.
2. `socialHttp`(accept·retryAfter) → `socialRetry.js` → 어댑터 `commitSteps` → `socialTransition`(releaseForRetry·requeueFailed·resolveSent·createYoutubeUpload·cancelYoutubeUpload·noteFollowUp) → `socialSender`(catch 분류·next_attempt_at·dailyQuota·freshAccessToken·유튜브 recheck·followUp 호출·자동 꺼짐) → `socialSettings.forceOff`.
3. `hashtags.js` → `snsBody`·`youtubeMeta.SYSTEM` · 유튜브 설명 조립.
4. `socialProviders`(youtube) → `socialTokens`(freshAccessToken·sweep 제외) → `adapters/youtube.js`·`index.js` → `channels.js` → `youtubeUpload.js` → `marketingVideo.publishOne` 충돌 처리.
5. 라우트: `admin_videos`(youtube-upload · projects 응답 channels/sns) · `admin_social`(retry · resolve-sent · backfill · overview backlog) · `social_oauth`(PROVIDER_RE · scope 오류 코드) · `postView.js`. 새 라우트는 전이 함수가 감사를 남긴다(`audit-exempt` 주석 관례).
6. 화면(i18n `admin` ko/en 같이): `SocialChannelsPanel`(유튜브 카드 문구·안내 · backlog 줄) · `SocialPostCard`(실패 두 단추 · 다시 시도 예정 · 결과 확인 안 됨 경고) · `AdminVideosPage`/`VideoBulkPublish`/`VideoPublishBox`(올리기 단추·확인 창 · 연결 없으면 비활성 + 이유) · `VideoProjectDrawer`(채널 결과). 기존 컴포넌트(ConfirmDialog·ActionButton·칩)를 쓴다.
7. `scripts/set-social-env.sh` · `check-social-autopilot.js` · e2e 보강 · `.claude/rules/social.md` 에 «단계 3 (2026-12-12)» 한 문단 · `db-schema.md`.
8. `socialSender.js` 가 500줄을 넘지 않게 — followUp·자동 꺼짐은 각자 파일에 둔다(god-file 래칫).

VERDICT: DESIGN-READY
