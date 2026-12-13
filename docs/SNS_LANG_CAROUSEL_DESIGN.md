# SNS — 인스타그램 통합 로그인 · 한/영 계정 분리 · 캐러셀 · 글 품질

> [Fable] 설계 판정 2026-12-13 · 구현 [Opus] · 플랫폼 마케팅 도구(business_id 없음 · platform_admin 전용)
> 앞 설계: `docs/SNS_PUBLISH_DESIGN.md`(단계 1·2) · `docs/SNS_AUTOPILOT_DESIGN.md`(단계 3) · 규칙 `.claude/rules/social.md`.
> 이 문서는 그 위에 **얹는 것만** 적는다 — 적지 않은 것은 앞 설계 그대로다(상태를 바꾸는 문은 여전히 `socialTransition` 하나 · 새 status 없음 · 새 큐 없음).
> Irene 지시 4건(12-13): ① 인스타그램을 «비즈니스용 Facebook 로그인 + 구성» 으로 ② 채널마다 한국어·영어 계정 따로 ③ 카드 4장이 1장만 올라감 → 캐러셀 ④ 글 품질 규칙 8개.

## Irene 결정

**1건.** 단계 1~3(글 품질 · 캐러셀 · 인스타그램)과 단계 4 의 «글 채널 한/영 분리» 는 이 결정과 무관하게 바로 구현한다. 이 결정은 **영어 계정에 영상을 무엇으로 올리나** 만 가른다.

### 결정 1 — 영어 계정의 영상(영어 유튜브 · 영어 스레드/인스타/링크드인의 영상 게시물)

확인한 사실: 영상 공방 완성본은 **한국어 화면 녹화 + 한국어 자막·한국어 목소리**뿐이다. `video-engine/` 에는 언어 인자가 없다(`ai/script.js`·`build/storyboard.js`·`lib/voice.js` 어디에도 lang 없음 — 자막은 한국어 대본·한국어 녹음에서 나오고, 화면은 한국어 PlanQ 를 찍는다). 서버가 가진 영어는 제목·요약(`youtube_meta.title_en·summary_en`)뿐이다.

| 선택지 | 결과 |
|---|---|
| **A. 당분간 영어 계정은 «글 채널» 만** (권고) | 영어 스레드·인스타·링크드인에는 인사이트 칼럼 글+카드만 나간다. 영상 게시물과 유튜브는 한국어 계정만. 영어 유튜브 [연결] 은 화면에 «영어 영상 준비 중» 으로 잠가 둔다. 지금 바로 가능 · 되돌릴 것 없음 |
| B. 한국어 영상에 영어 제목·설명만 붙여 영어 유튜브에 올림 | 바로 가능하지만 영어 시청자가 한국어 화면·한국어 음성을 본다. 영어 채널 첫인상이 나빠지고 올린 영상은 채널 기록에 남는다. 영어 자막을 붙이려면 유튜브 권한을 넓혀야 한다(자막 올리기는 `youtube.force-ssl` — 지금은 일부러 안 받는 권한) |
| C. 영어판 영상을 따로 만든다(영어 화면 녹화 + 영어 자막 + 영어 목소리) | 품질은 맞다. 그러나 영상 엔진에 언어 지원을 새로 넣는 큰 일(화면 캡처를 영어 UI 로 · 대본 영어 · 목소리 녹음 또는 합성) — 별도 설계가 필요하고 영상 30편을 다시 만든다 |

**권고: A 로 시작하고, 영어 글 계정에 반응이 붙으면 C 를 별도 설계로.** B 는 권하지 않는다(올린 것을 되돌리기 어렵고 채널 품질을 깎는다).
이 문서는 A 를 기본값으로 짠다 — 영상 계열은 `ko` 전용이고, 그 잠금은 `channels.js` 한 줄(§2.1 `langs`)이라 C 가 되면 그 줄만 푼다.

**영어 계정의 영상은 권고대로 «당분간 글 채널만(A)» 으로 할까요?**

### Irene 이 직접 할 일(결정 아님 — 구현 방이 때가 되면 상황판 카드로 올린다)

| 언제 | 할 일 | 어디 |
|---|---|---|
| 단계 2 배포 뒤 | Threads 이용 사례에 권한 `threads_manage_replies` 추가 → PlanQ 에서 Threads [다시 연결] | Meta 개발자 센터(외부) → SNS 발송 > 채널 |
| 단계 3 전 | 인스타그램 계정을 프로페셔널(비즈니스)로 · **Facebook 페이지에 연결** · «구성 만들기»(§1.2 값 그대로) · 리디렉션 URL 등록 · 구성 ID 를 서버 `.env` 에 | Meta 개발자 센터·인스타그램 앱(외부) → 서버 창 |
| 영어 계정을 만든 뒤 | 채널 카드의 English 줄 [연결] | SNS 발송 > 채널 |

---

## 0. 사실 확인 (2026-12-13 · 공식 문서를 웹 요약 도구로 읽음 — 구현 때 원문을 한 번 더 보고 어댑터 머리 주석에 출처·날짜를 적는다)

| 물은 것 | 확인한 것 | 출처 |
|---|---|---|
| 비즈니스용 Facebook 로그인 «구성» | 앱 대시보드 **Facebook Login for Business > Configurations > + Create configuration** → 이름 → **액세스 토큰 유형**(User access token / System-user access token) · 만료 → **자산**(Pages·Instagram accounts) → **권한** → Create → **Configuration ID**. 로그인 대화창에 `config_id=<ID>` — `scope` 는 «쓸 수 있으나 권하지 않음»(사용자 토큰 구성) | developers.facebook.com/docs/facebook-login/facebook-login-for-business |
| 로그인 대화창·교환 | `https://www.facebook.com/v27.0/dialog/oauth?client_id&redirect_uri&state`(+`response_type=code`) · 교환 `GET https://graph.facebook.com/v27.0/oauth/access_token?client_id&redirect_uri&client_secret&code` · 리디렉션 등록 = 앱 대시보드 로그인 제품 > Settings > Client OAuth Settings > **Valid OAuth Redirect URIs** | …/facebook-login/guides/advanced/manual-flow |
| IG 계정 id 찾기 | `GET /me/accounts`(페이지 목록·페이지 토큰) → `GET /{page-id}?fields=instagram_business_account` → `.id` = IG User id. 문서가 적은 권한 `instagram_basic`·`pages_show_list` | …/instagram-platform/instagram-api-with-facebook-login/get-started |
| Facebook 로그인 방식 IG | 호스트 `graph.facebook.com` · 토큰 = Facebook 사용자 또는 **페이지** 토큰 · **IG 프로페셔널 계정이 Facebook 페이지에 연결돼 있어야 함** · 권한 `instagram_basic`·`instagram_content_publish`·`pages_show_list`·`pages_read_engagement`(+댓글 `instagram_manage_comments`). 내 계정만 쓰면 Standard Access 로 충분(심사 불필요) | …/instagram-platform/overview |
| IG 게시·캐러셀 | `POST /{ig}/media` `image_url`(**JPEG 만**) · 캐러셀: 낱장마다 `is_carousel_item=true` → `media_type=CAROUSEL` + `children`(쉼표로 이은 컨테이너 id · 최대 20) + `caption` → `GET /{container}?fields=status_code` → `POST /{ig}/media_publish creation_id`. 24시간 100건(캐러셀 = 1건. 같은 문서 캐러셀 절에는 50 이라고도 적혀 있다 — 우리 하루 몫 1~5 보다 한참 위) | …/instagram-api-with-facebook-login/content-publishing |
| `business_management` | **읽은 문서들에는 없다.** 페이지가 비즈니스 포트폴리오 소유일 때 `/me/accounts` 가 비는 것을 막는 용도로 통상 넣는다(Irene 지시 목록에 있음) → 구성에 넣되, Meta 가 화면에서 못 고르게 하면 빼고 진행 | (미확인 — 구현 때 `/me/accounts` 실측) |
| Threads 캐러셀 | 낱장 `is_carousel_item=true` + `media_type=IMAGE` + `image_url` → `media_type=CAROUSEL` + `children`(쉼표) + `text` → `threads_publish`. **2~20장** · 캐러셀 = 1건(24시간 250건) | developers.facebook.com/docs/threads/posts |
| Threads 답글 | `POST /{user}/threads` + `reply_to_id` → `threads_publish`. 권한 **`threads_manage_replies`** 필요(+ 내 글에 다는 것이면 충분) | …/threads/retrieve-and-manage-replies/create-replies |
| Threads 링크 | `link_attachment` 는 `media_type=TEXT` 에서만. 글 하나에 링크 5개 이하 | …/threads/posts |
| Threads 팔로워 수 | `GET /{user}/threads_insights?metric=followers_count` — 권한 **`threads_manage_insights`** 가 더 필요 | …/threads/insights |
| IG 팔로워 수 | IG User 필드 `followers_count`(`instagram_basic`·`pages_read_engagement`) | …/instagram-graph-api/reference/ig-user |
| LinkedIn 여러 장 | `POST /rest/posts` `content.multiImage.images[{id: urn:li:image:…, altText}]` — **2~20장** · Images API 로 먼저 올림 · 201 + `x-restli-id` | learn.microsoft.com/…/shares/multiimage-post-api |
| LinkedIn 댓글 | `POST /rest/socialActions/{게시물 URN}/comments` `{actor: urn:li:organization:…, object, message:{text}}` → `x-restli-id`. 문서의 권한 이름은 **`w_organization_social_feed`**(지금 우리는 `w_organization_social`) — 같은 제품에서 같이 나오는지 **구현 때 실측**(§3.5) | …/shares/comments-api |
| Facebook 여러 장 | Pages API 글·피드 문서에서 **여러 사진 게시 절차를 확인하지 못했다** → Facebook 은 **순번 없는 단독 카드 1장** 그대로(이번 범위 밖) | …/pages-api/posts · …/reference/page/feed |

## 1. 인스타그램 — 비즈니스용 Facebook 로그인 + 구성 (지시 1)

### 1.1 서버 (`socialProviders` instagram 갈아 끼우기 — 다른 공급자는 그대로)

| 항목 | 지금 | 바꿈 |
|---|---|---|
| 앱 자격 | `SOCIAL_INSTAGRAM_CLIENT_ID/SECRET`(인스타그램 앱) | **`SOCIAL_META_APP_ID` · `SOCIAL_META_APP_SECRET`**(Meta 앱 PlanQ 의 앱 ID·시크릿 — Threads 는 자기 «Threads 앱 ID» 를 그대로 쓴다) + **`SOCIAL_INSTAGRAM_CONFIG_ID`** |
| `configured('instagram')` | id·secret | 앱 ID ∧ 시크릿 ∧ 구성 ID **셋 다** 있을 때만 true(하나라도 없으면 연결 시작 400 `not_configured`) |
| 인가 주소 | `www.instagram.com/oauth/authorize` + scope | `https://www.facebook.com/v27.0/dialog/oauth?client_id=<앱 ID>&redirect_uri=<콜백>&state=<state>&response_type=code&config_id=<구성 ID>` — **scope 를 보내지 않는다**(권한은 구성이 정한다) |
| 교환 | api.instagram.com → graph.instagram.com | ① `GET graph.facebook.com/v27.0/oauth/access_token`(code) ② 같은 끝점 `grant_type=fb_exchange_token`(장기 사용자 토큰) ③ `GET /me/accounts?fields=id,name,access_token&limit=100` ④ 페이지마다 `GET /{page}?fields=instagram_business_account`(페이지 토큰) ⑤ `GET /{ig}?fields=username,profile_picture_url` |
| 연결되는 계정 | IG 로그인 사용자 | **IG 비즈니스 계정**: `external_id` = IG User id · `display_name` = `@username` · `access_token` = **그 페이지의 페이지 토큰**(장기 사용자 토큰에서 나온 페이지 토큰은 만료 없음 → `token_expires_at` NULL · `refresh()` 는 null) |
| IG 계정이 달린 페이지가 0 | — | 콜백 `connect_error=no_instagram_account`(화면: «인스타그램을 프로페셔널 계정으로 바꾸고 Facebook 페이지에 연결한 뒤 다시») |
| 후보가 2개 이상 | 전부 연결 | **고르기 화면**(§2.3 — 한 자리에 한 계정) |
| 어댑터 호스트 | `graph.instagram.com` | `graph.facebook.com/v27.0` (`HOSTS.fbGraph` — `igAuth·igApi·igGraph` 는 지운다 · 하니스 가짜 공급자도 같이) |
| 토큰 무효 | — | 그대로(Meta 190 → `tokenInvalid` → 계정 expired + 알림) |

- `SCOPES.instagram` 은 **기록용**으로 남긴다(`['instagram_basic','instagram_content_publish','pages_show_list','pages_read_engagement','business_management']` — 화면 안내·주석이 읽는다. 인가 주소에는 안 싣는다).
- 구성 ID 는 **`.env`** 에 둔다(권고대로) — 비밀은 아니지만 앱 ID·시크릿과 한 묶음으로 배포 환경마다 다르고(dev 앱/운영 앱), DB 설정 화면을 새로 만들 이유가 없다. 응답에는 `app_configured` 불리언만 나간다(ID·시크릿·구성 ID 원문 없음 — health-check secrets 에 두 값 추가).
- 옛 «Instagram 로그인» 으로 연결된 계정 행: 운영 0건(새 앱은 그 방식을 못 씀). dev 에 있으면 첫 호출이 토큰 오류 → 기존 길로 expired. 마이그레이션 없음.
- 첫 댓글(링크)은 인스타그램에 **달지 않는다** — 댓글 링크는 눌리지 않고 `instagram_manage_comments` 권한이 더 든다(§4.6).

### 1.2 Meta 쪽에서 Irene 이 넣을 값 (카드에 이대로)

**미리:** 인스타그램 앱 > 설정 > 계정 유형 = 프로페셔널(비즈니스) · Facebook 페이지 하나에 그 인스타그램 계정을 연결(페이지 설정 > 연결된 계정 > Instagram). Irene 의 Facebook 계정이 그 페이지 관리자이고 Meta 앱 PlanQ 의 역할(관리자)이어야 한다.

Meta 개발자 센터 > 앱 PlanQ(1183655357966054) > **비즈니스용 Facebook 로그인 > 구성 > + 구성 만들기**

| 칸 | 값 |
|---|---|
| 이름 | `PlanQ Instagram 게시` |
| 로그인 변형(묻는 경우) | 일반(General) — *문서에서 이 칸을 확인하지 못했다. 다른 이름이면 «Instagram 게시» 에 가장 가까운 기본값* |
| 액세스 토큰 유형 | **사용자 액세스 토큰**(User access token) |
| 토큰 만료 | 기본값(60일) — 서버가 만료 없는 페이지 토큰으로 바꿔 저장한다 |
| 자산 | **페이지** · **Instagram 계정** |
| 권한 | `instagram_basic` · `instagram_content_publish` · `pages_show_list` · `pages_read_engagement` · `business_management` |

만든 뒤 나오는 **구성 ID(숫자)** 를 복사한다.

**리디렉션 URL** — 비즈니스용 Facebook 로그인 > 설정 > 클라이언트 OAuth 설정 > «유효한 OAuth 리디렉션 URI» 에 두 줄:

```
https://planq.kr/api/social-oauth/instagram/callback
https://dev.planq.kr/api/social-oauth/instagram/callback
```

(언어는 주소에 넣지 않는다 — 한/영 구분은 서버 state 에만 싣는다. 주소가 한 글자라도 다르면 Meta 가 거절한다.)

**서버 `.env`(운영·dev 각각)**: `SOCIAL_META_APP_ID=1183655357966054` · `SOCIAL_META_APP_SECRET=<앱 설정 > 기본 설정 > 앱 시크릿>` · `SOCIAL_INSTAGRAM_CONFIG_ID=<구성 ID>` → 백엔드 다시 시작.

연결할 때 Meta 동의 화면에서 **그 페이지와 그 인스타그램 계정 하나만** 고른다(영어 계정은 나중에 English 줄에서 따로).

## 2. 한/영 계정 분리 (지시 2)

### 2.1 원칙 — «자리» = 채널 × 언어

- 자동 채널마다 자리 둘: `ko` · `en`. **한 자리에 active 계정 1개.** 한 외부 계정은 한 자리에만(같은 계정을 두 언어에 못 건다).
- 게시물도 언어를 갖는다. 게시물은 **같은 채널 · 같은 언어 자리의 계정으로만** 나간다. 한쪽 자리만 연결돼 있으면 그 언어만 나가고, 다른 언어 게시물은 approved 로 기다리거나 아예 안 만들어진다(영상).
- 채널이 받는 언어는 `channels.js` 한 벌: 항목마다 `langs`. `threads·instagram·linkedin` = `['ko','en']` · **`youtube` = `['ko']`**(결정 1 의 A — C 가 되면 이 줄만 `['ko','en']`) · `facebook` = `['ko']`(이번 범위 밖 — 지금 동작 그대로) · 반자동(naver·kakao) = `['ko']`.
- **영상 계열은 ko 전용**(결정 1 A): `publishOne`·`previewPublish`·`socialBackfill`·`youtubeUpload` 는 `lang:'ko'` 자리만 본다. 영어 게시물은 인사이트 글 소재(§4)에서만 생긴다.

### 2.2 데이터 — `scripts/migrate-social-lang.js` (멱등 · 배포 슬롯 · **코드보다 먼저** · `migrate-social-autopilot.js` 뒤)

| 표 | 바꿈 | 옛 행 |
|---|---|---|
| `social_accounts` | `lang ENUM('ko','en') NOT NULL DEFAULT 'ko'` | **전부 ko**(운영의 @planq.kr Threads 계정 포함 — DEFAULT 가 곧 백필) |
| | `new_account_mode TINYINT(1) NOT NULL DEFAULT 1` (§4.6) | 전부 1(켜짐) |
| | `reply_ok TINYINT(1) NULL` (첫 답글 권한 — NULL 모름 · 1 됨 · 0 거절됨 · 다시 연결하면 NULL) | NULL |
| `social_posts` | `lang ENUM('ko','en') NOT NULL DEFAULT 'ko'` | **전부 ko**(운영 시험 게시물 포함) |
| | `link_mode ENUM('body','reply','none') NULL` (§4.6 — NULL = 옛 방식 그대로) | NULL |
| | `reply_state ENUM('pending','done','failed') NULL` · `reply_external_id VARCHAR(200) NULL` · `reply_attempts TINYINT NOT NULL DEFAULT 0` · `reply_error VARCHAR(300) NULL` (§3.5) | NULL·0 |
| | `sent_media_count TINYINT NULL` (실제로 나간 카드 장수 — §3.4) | NULL |
| | 유일키 **새로**: `social_posts_video_lang_unique (marketing_video_id, provider, lang, angle)` · `social_posts_upload_lang_unique (video_project_id, provider, lang, angle)` → **그 다음** 옛 `social_posts_video_unique` · `social_posts_upload_unique` DROP | 옛 행은 lang=ko 라 새 키에 그대로 맞는다 |
| | 인덱스 `social_posts_article` → `(article_id, lang, provider)` 로 교체(새로 만들고 옛 것 DROP) | — |
| `social_draft_sets`(새 표) | `id` · `article_id INT NOT NULL` · `lang ENUM('ko','en')` · `angle INT` · `hooks JSON` · `channels JSON`(채널별 hook_index·link_mode·new_account) · `tags JSON` · `self_check JSON` · `prompt_version VARCHAR(20)` · `created_by` · timestamps · UNIQUE `(article_id, lang, angle)` | 없음(옛 소재는 세트 없이 그대로 보인다) |
| `ephemeral_tokens.kind` | ENUM 끝에 `social_oauth_pick` append(옛 순서 유지 — stage2 선례) | — |
| `platform_settings.social_ready` | **DDL 없음.** JSON 모양만 `{threads:true}` → `{threads:{ko:true,en:false}}` — 읽을 때 옛 불리언은 `{ko:그 값, en:false}` 로 읽고(백필 = 읽기 호환), 쓸 때 새 모양 | 운영에서 켜 둔 채널은 ko 로 이어진다 |

- 순서: 칸 추가 → 새 유일키 추가 → 옛 유일키 DROP → 인덱스 교체 → 표 생성 → ENUM append. 단계마다 «이미 있음 — skip»(SHOW COLUMNS / SHOW INDEX / SHOW TABLES).
- 끝에 검증 출력: `SELECT lang, COUNT(*) FROM social_accounts GROUP BY lang` · `social_posts` 같은 것 — 운영에서 en 0 이어야 한다.
- **되돌리기**: 코드 revert 만. 새 칸·표 잔존은 무해. 옛 코드는 lang 을 안 써서 전부 ko 로 들어가고 새 유일키가 옛 키와 같은 일을 한다(ko 안에서 같은 조합 1행). `social_ready` 새 모양을 옛 코드가 읽으면 `객체 === true` 가 거짓 → **전 채널 꺼짐**(안전한 쪽 — 발송이 멈추고, 다시 켜면 옛 모양으로 돌아간다). 배포 문서에 한 줄 적는다.
- 모델: `SocialAccount`·`SocialPost` 칸·인덱스 갱신 · 새 모델 `SocialDraftSet` · `EphemeralToken` kind · `.claude/rules/db-schema.md`·`docs/DATABASE_ERD.md` 한 줄씩.

### 2.3 계정 연결 — 언어 자리로

- `GET /api/social-oauth/:provider/start?lang=ko|en` — **lang 필수**(없거나 그 채널 `langs` 에 없으면 400 `bad_lang`). state 페이로드 `{user_id, provider, lang}`. 리디렉션 주소는 그대로(언어를 주소에 안 싣는다).
- 콜백 → `exchangeAndList` 후보 목록:
  - **1개** → `socialTokens.connectToSlot(provider, lang, 후보, userId)`.
  - **2개 이상**(LinkedIn 은 관리하는 회사 페이지가 전부 나온다 — 한국어 페이지와 영어 페이지를 같은 사람이 관리하면 반드시 이 길) → 후보를 `ephemeralStore` kind `social_oauth_pick` 에 10분 저장(**페이로드는 `encrypt()` 한 암호문** — 토큰이 들어 있다 · 키는 hashSecret) → `/admin/social?pick=<64자 hex>&provider=…&lang=…` 로 돌려보냄 → 화면이 `GET /api/admin/social/connect-pick/:token`(이름·아바타만) 으로 목록을 보여 주고 하나를 고르면 `POST /api/admin/social/connect-pick/:token {external_id}`(1회 소비) → `connectToSlot`.
  - 0개 → 기존 `no_accounts`(인스타그램은 `no_instagram_account`).
- `connectToSlot` 검사(트랜잭션 · 그 provider 행 `FOR UPDATE`):
  1. 같은 `(provider, external_id)` 행이 **다른 lang** 으로 있고 active → 409 `lang_conflict`(화면: «이 계정은 한국어 자리에 연결돼 있어요. 먼저 연결을 해제하세요») — 한국어 계정이 조용히 영어 자리로 옮겨 가지 않게.
  2. 그 자리에 **다른 external_id** 의 active 계정이 있다 → 409 `slot_taken`(먼저 연결 해제).
  3. 통과 → upsert(lang 저장 · `reply_ok` NULL 로 · revoked/expired 였던 같은 계정은 lang 을 새 자리로 바꿔 되살림).
- 감사 `social.connect` newValue 에 lang. 옛 `upsertAccounts`(여러 개 한꺼번에)는 지운다 — 연결은 `connectToSlot` 한 문.
- 옛 데이터에 한 자리 active 2개 이상(dev 의 Facebook 페이지 여러 개)이 있으면 그대로 두고, «정확히 1개» 를 요구하는 곳은 지금처럼 `many_accounts` 로 거절한다.

### 2.4 큐·전이 — 바뀌는 술어 (전부 «같은 언어 자리» 한 조건이 더 붙는다)

| 곳 | 지금 | 바꿈 |
|---|---|---|
| `socialSender.nextCandidate` | `provider: account.provider` | + `lang: account.lang` · «주인 없는 게시물도 집는다» 조건 `nActive === 1` 은 **그 자리(provider, lang)의 active 수** |
| `socialTransition.claimForSend(id, accountId, who, t)` | status·account 조건 | 인자에 `lang` 추가 → 조건부 UPDATE where 에 `lang` (다른 언어 계정이 집으면 0행) |
| `socialSender.recheck` | provider 일치 | + `account.lang !== post.lang` → fail `account_mismatch` |
| `testSend` | provider 일치 | + 언어 불일치 `lang_mismatch`(409) |
| 하루 몫 | 계정 단위(`account_id` 로 셈) | **그대로**(계정이 곧 자리 — 한국어·영어가 각자 몫) · 유튜브 6 도 계정 단위 그대로 |
| 준비됨 스위치 | provider | **provider × lang**: `settings.ready[provider][lang]` · `update({provider, lang, ready})` · 켜는 조건 `provenSlots()` = 그 **provider·lang** 에 `sent ∧ external_post_id` ≥ 1(영어 계정은 영어로 시험 1건을 따로 증명한다 — 토큰·페이지·권한이 다른 계정이다) · `forceOff(provider, lang, reason)` |
| `socialAutoOff` | 계정의 최근 3건 → provider 끔 | 그 계정의 `(provider, lang)` 자리만 끈다 |
| `socialBackfill` | `onlyAccount(provider)` · `targets(provider)` · `lastDateFor(provider, n)` | 전부 `lang` 인자(영상 = `'ko'` 고정으로 부른다) · 수 세기에 `lang` 조건 |
| `youtubeUpload.youtubeAccount()` | active 유튜브 정확히 1 | `youtubeAccount('ko')` — 그 자리에서 정확히 1 · 만든 행 `lang:'ko'` |
| `marketingVideo.publishOne`·`previewPublish` | active 계정 provider→계정 | `lang:'ko'` 계정만 · 만든 행 `lang:'ko'` |
| `adapters/youtube` | `defaultLanguage:'ko'` | `post.lang` |
| 연결 해제 | 그 계정 | 그대로(자리가 빈다 — 준비됨은 그대로 두되 계정이 없으니 안 나간다) |

`socialTransition.record` 감사 newValue 에 `lang` 을 더한다. `postView.serializePost` 에 `lang`·`link_mode`·`reply_state`·`reply_error`·`sent_media_count`(화이트리스트에 한 줄씩).

### 2.5 응답·화면

- `GET /overview`·`/ready`: `channels[].langs` · `auto.providers[]` 를 **자리 단위**로 — `{provider, lang, ready, can_enable, app_configured, redirect_uri}`. `accounts[]` 에 `lang`·`new_account_mode`·`reply_ok`.
- `PUT /ready` body `{provider, lang, ready}` · `PUT /accounts/:id {new_account_mode}`(감사 `social.account_mode`).
- **채널 화면(`SocialChannelsPanel`)**: 채널 카드 안에 언어 줄 둘 — «한국어» · «English». 줄마다 상태(연결됨 `@이름` / 연결 안 됨 / 만료) · [연결]/[다시 연결]/[연결 해제] · 준비됨 토글 · «새 계정 모드» 토글 · (ko 줄만) 백로그 [순서대로 내보내기]. `langs` 에 없는 언어 줄은 그리지 않되, 유튜브 English 줄은 «영어 영상 준비 중» 한 줄(잠금 이유)로 보인다. 고르기 화면은 같은 패널 위 모달(후보 이름 목록 → 하나 선택).
- **글 패널(`SocialArticleDrawer`)**: 언어 탭 [한국어] [English] — 탭마다 [소재 만들기] · 그 언어 게시물 목록. 영어 탭 첫 진입 안내: «번역이 아니라 영어 독자용으로 새로 씁니다».
- 확인 창(시험 1건·백필·유튜브 올리기) 문구에 **계정 이름 + 언어**를 적는다(어디로 나가는지 — 외부 발송 확인 규칙).
- i18n: 새 문구는 전부 `admin` 네임스페이스 `social.*` 에 ko/en 같이(`social.lang.ko/en` · `social.channels.slot*` · `connectErr.lang_conflict/slot_taken/no_instagram_account/bad_lang` · `guide.instagram` 새 문구 · `social.post.linkMode.*` · `social.post.reply.*` · `social.post.lint.*` · `social.draft.hook.*`).

## 3. 캐러셀 · 카드 순번 · 첫 답글 (지시 3 + 지시 4-6 의 발송 쪽)

### 3.1 카드 순번 — 시스템이 붙인다 (두 벌 렌더)

지금: `renderCards` 가 «1 / 4» 를 **그림에 구워서** 저장하고, 보낼 때는 첫 장만 올린다 → «1 / 4» 가 찍힌 카드 한 장이 나갔다.

- `cardRender.renderCards(cards, sizeKey, {lang})` 는 카드마다 **두 벌**: 순번 없는 본(`file`·`jpg` — 기본) + 순번 본(`nfile`·`njpg` — `n / total`). 카드가 1장이면 순번 본을 만들지 않는다.
- `media[i]` 모양: `{ v:2, file, jpg, nfile, njpg, w, h, mime, template, card }`. **이름 없는 쪽(`file`)이 순번 없는 본** — 새 코드가 실수로 기본을 읽어도 순번이 안 찍힌다.
- 고르는 규칙 한 함수 `socialMedia.fileFor(post, {type:'image', index, fmt, numbered})`:
  - **여러 장이 실제로 나갈 때만** `numbered:true`(캐러셀 발송 · 반자동 채널의 «전체 내려받기»).
  - 한 장만 나가면(이미지 채널·캐러셀 미지원 채널·대체 발송) `numbered:false` 의 0번.
- 옛 행(`v` 없음 — `file` 에 순번이 구워져 있다): 캐러셀로 나갈 때는 그대로 쓴다(순번이 맞다). 한 장으로 나가야 하면 **보내지 않는다** — 승인 라우트가 승인 전에 `cardRender.ensureVariants(post)`(저장된 `media[i].card` 로 두 벌을 다시 찍어 `media` 를 v2 로 — draft 에서만 · 전이 문 `socialTransition.replaceMedia`)를 부르고, 이미 승인돼 줄 서 있던 옛 행은 발송 직전 재검사에서 fail `card_rerender_needed`(사람이 다시 승인하면 위 길을 탄다). cron 안에서 브라우저 렌더를 하지 않는다.
- 카드 문구의 «1/4» 금지는 §4.5(글 규칙) · 템플릿의 `pageMark` 는 순번 본에서만 불린다. 템플릿은 `lang` 을 받아 `<html lang>` 과 기본 꼬리표(«이런 적 있나요?»/«Sound familiar?» · «체크리스트»/«Checklist» · «전·후»/«Before·After» · «핵심»/«Key point»)를 고른다.
- 관리자 미리보기 `GET /posts/:id/media/:idx?numbered=1`(기본 = 순번 없는 본).

### 3.2 공개 미디어 주소 — 여러 장

- `socialMedia.issue(post, ref)` 를 카드마다 부른다 — 토큰 1개 = 파일 1개(지금 구조 그대로). 페이로드에 `numbered` 불리언 추가 → `resolve` 가 `fileFor` 에 넘긴다. 열리는 조건(발송 켜짐 ∧ 토큰 2시간 ∧ sending/끝난 뒤 1시간 ∧ 그 게시물의 지금 카드 경로)은 그대로.
- `socialSender.buildMedia`:
  - `kind='carousel'` ∧ 어댑터 `supports` 에 `'carousel'` ∧ 카드 ≥ 2 → `{type:'carousel', items:[{url?, file}…](순번 본), single:{url?, file}(순번 없는 0번)}`.
  - 그 밖(이미지 채널 · Facebook) → `{type:'image', …순번 없는 0번}`.
  - 한 장이라도 파일이 없으면 fail `media_missing`(인스타그램은 `jpg_missing`) — 지금 규칙.

### 3.3 어댑터별 캐러셀

| 채널 | 방법 | 단계 이름(`step`) | `commitSteps` |
|---|---|---|---|
| threads | 낱장 컨테이너 N(`is_carousel_item=true`·`media_type=IMAGE`·`image_url`) → 각 `status` FINISHED 폴링 → 캐러셀 컨테이너(`media_type=CAROUSEL`·`children`=쉼표 id·`text`) → 폴링 → `threads_publish` → permalink | `item` · `item_status` · `container` · `status` · `publish` · `permalink` | `['publish']`(그대로) |
| instagram | 같은 모양(`graph.facebook.com` · JPEG 본 · `caption` 은 캐러셀 컨테이너에) | 같다 | `['publish']` |
| linkedin | Images API 로 N장 올림 → `content.multiImage.images[{id, altText}]`(altText = 카드 제목 120자) → `/rest/posts` | `image_init` · `image_put` · `post` | `['post']` |
| facebook | **안 한다**(문서 미확인) — 순번 없는 단독 1장 | — | 그대로 |
| youtube | 해당 없음 | — | — |

- 어댑터 `supports` 에 `'carousel'` 을 더한다(threads·instagram·linkedin). 낱장마다 `onProgress({step:'item'})` — 시한(10분) 판정이 진행 신호를 본다.
- 캐러셀 = 하루 몫 1건 · 공급자 한도도 1건.

### 3.4 캐러셀 실패 → 순번 없는 1장으로 대체

- 한 곳: `socialSender.publishWithFallback(adapter, args)`.
  ```
  캐러셀로 publish
    성공 → sent_media_count = N
    실패 e → retry.classify(e, adapter) 가 'final' ∧ ¬e.tokenInvalid ∧ e.step ≠ 'compose'
             → 원장에 carousel_fallback(사유) → media.single 로 publish 한 번 → 성공 시 sent_media_count = 1
           그 밖('retry' · 'unknown') → 그대로 던진다(기존 길)
  ```
- 왜 `final` 만인가: 분류 규칙상 `final` = «공급자가 거절했고 밖에 아무것도 안 생겼다» 가 증명된 실패다(확정 앞 단계의 4xx · 확정 단계에서 받은 4xx). **`unknown`(확정 단계 무응답)에서는 절대 대체하지 않는다** — 캐러셀이 올라갔을 수 있어 두 번 게시된다. `retry`(일시 실패)는 캐러셀 그대로 다시 줄 선다(3번) — 일시 장애에 1장짜리를 내보내지 않는다.
- 대체 발송이 또 실패하면 그 오류로 평소 분류.
- `markSent` 가 `sent_media_count` 를 같이 적는다. 화면 결과 줄: «카드 4장» / «1장으로 대체(캐러셀 거절: …)». 알림은 보내지 않는다(게시는 됐다 — 화면 표시만).
- `socialRetry.classify` 는 고치지 않는다. `TRANSIENT_MESSAGES` 도 그대로(낱장 컨테이너의 `container_error` = 재시도).

### 3.5 첫 답글(링크) — 외부 발송 1건 더

`link_mode='reply'` 인 게시물(§4.6)은 본문이 나간 뒤 **그 글의 답글/댓글로 링크**를 단다. 본문 게시와 **다른 외부 발송**으로 다룬다.

- 가능한 채널: **threads**(`reply_to_id` — 권한 `threads_manage_replies`) · **linkedin**(socialActions 댓글 — 회사 이름으로). **instagram 은 안 한다**(댓글 링크가 안 눌린다) · facebook 은 범위 밖 · youtube 해당 없음. 어댑터가 `reply({account, post, accessToken, parentId, text})` 와 `replyCommitSteps` 를 내보낸다(threads `['reply_publish']` · linkedin `['comment']`). `adapter.reply` 가 없으면 그 채널은 `reply` 모드를 못 받는다(소재 만들 때 `none` 으로 — §4.6).
- 상태 — status 는 건드리지 않는다(`sent` 그대로). 칸 `reply_state`:
  - `markSent` 가 같은 트랜잭션에서: `link_mode='reply'` ∧ `first_comment` 있음 → `reply_state='pending'`.
  - 바꾸는 문은 `socialTransition.noteReply(id, state, {external_id, error})` 하나(원장 `reply_done`/`reply_failed` + 감사 `social.reply`).
- 실행 `services/social/socialReply.js` `run(post, account)`:
  1. **점유**: `UPDATE social_posts SET reply_attempts = reply_attempts + 1 WHERE id=? AND status='sent' AND reply_state='pending' AND reply_attempts=<읽은 값>` — 1행일 때만 진행(겹친 실행이 답글을 두 번 달지 않게).
  2. `adapter.reply(…)` → 성공: `noteReply('done', {external_id})` + `account.reply_ok=1`.
  3. 실패 분류 `retry.classify(e, {commitSteps: adapter.replyCommitSteps})`:
     - `retry` ∧ `reply_attempts < 3` → `pending` 그대로(다음 바퀴).
     - `final` → `noteReply('failed', {error})`. 403·권한 오류면 `account.reply_ok=0`(이 자리의 다음 소재는 `reply` 대신 `none` — 권한을 고치고 다시 연결하면 NULL 로 돌아온다) + 알림 1번 «[SNS] 링크 답글을 달 수 없습니다 — 권한 추가 후 다시 연결».
     - `unknown`(확정 단계 무응답) → `noteReply('failed', {error:'reply_unknown: …'})` + 알림(사람이 채널에서 확인).
  4. **본문 게시물은 어떤 경우에도 다시 보내지 않는다.** 답글 실패는 `checkAutoOff`·하루 몫·준비됨에 세지 않는다.
- 부르는 곳 둘: ① `sendClaimed` 가 `markSent` 직후 한 번(Threads 는 문서 권고대로 답글 컨테이너 뒤 폴링) ② `tick` 끝 `socialReply.followUp()` — `reply_state='pending' ∧ sent_at ≤ 지금−10분 ∧ reply_attempts < 3` 최대 20건(프로세스가 죽었거나 일시 실패한 것). 3번을 다 쓴 pending 은 `failed`(`retry_exhausted`).
- 사람 문: `POST /api/admin/social/posts/:id/reply-retry`(`failed` → `pending`·`reply_attempts=0` — `reply_unknown` 이면 화면이 «두 번 달릴 수 있음» 확인 창 먼저) · 화면에 링크 [복사](직접 달기).
- 준비됨·시험 1건: 시험 보내기도 같은 길(답글까지). 확인 창에 «본문 1건 + 링크 답글 1건이 나갑니다» 와 답글 글을 적는다.
- 답글 글은 서버가 짓는다(§4.6) — 사람이 고칠 수 있다(`first_comment`). 자동 승인 길(발행 의사·백필)은 `videoBodyProblem` 이 **`first_comment` 의 주소도** 같은 규칙(planq.kr·그 영상 유튜브)으로 본다.
- LinkedIn 권한 이름 실측: 지금 스코프로 댓글이 403 이면 `SCOPES.linkedin` 에 `w_organization_social_feed` 를 더하고(문서가 적은 이름) 다시 연결을 안내한다 — `reply_ok=0` 길이 그 사이를 받는다.
- 옛 행(`link_mode` NULL · linkedin `first_comment` 만 있던 것)은 지금처럼 답글을 달지 않는다.

## 4. 글 품질 (지시 4 — `socialDraft` 를 판 2 로)

### 4.1 구조

```
draftForArticle(article, {lang, slots})        // slots = 채널별 {new_account, can_reply}
  ① 초안 호출(purpose social_draft · SYSTEM_KO 또는 SYSTEM_EN)
  ② 기계 검사 socialLint.check(draft, source, ctx)          // 순수 함수 — LLM 없이
  ③ 자기검토 호출(purpose social_draft_check · 낮은 온도) — 원문 + 초안 + ②의 위반 목록
       → {checks:{first_line, facts, length, reaction, not_ad}:{ok, note}, revised: 고친 전체 초안 | null}
  ④ revised 가 있으면 그것으로 다시 ②
  ⑤ 아직 기계 위반이 남으면 고쳐 쓰기 1번 더(위반 목록만 주고) → 다시 ②   // 언어당 LLM 최대 3번
  ⑥ 정리(normalize) → 해시태그·링크 붙이기(compose) → 카드 렌더 → social_draft_sets 1행 + 게시물 draft
```

- 끝까지 위반이 남아도 **초안은 만든다**(사람이 승인 전에 고친다) — `self_check.passed=false` 와 남은 위반을 세트에 남기고 화면이 게시물마다 경고로 보여 준다. 승인을 기계로 막지는 않는다(사람이 읽고 판단한 것이 최종) — 기존 승인 조건(본문 있음·길이)은 그대로.
- `social_draft_sets.self_check` = `{passed, rounds, checks, lint_before:[코드], lint_after:[코드]}` · `prompt_version='v2'`.
- 화면의 경고는 **저장된 것이 아니라 지금 본문으로 다시 계산**한다: `serializePost` 가 `lint: socialLint.checkPost(post, set)`(순수 함수)를 싣는다 — 사람이 고치면 경고가 사라진다.
- `services/llm.js` 에 purpose `social_draft_check` 등록(같은 모델 · temperature 0.2 · background). 비용 한도는 기존 `draftLimit`(분 3 · 일 40 — 호출 수가 아니라 «소재 만들기» 횟수).
- 라우트 `POST /articles/:id/drafts` body `{lang}`(없으면 ko) — 언어 하나씩. angle = 그 글·그 언어의 최대 + 1.

### 4.2 지시문 — 한국어(`SYSTEM_KO`). 아래 규칙을 **그대로** 싣는다

1. **hooks 5개, 서로 다른 유형** — `scene`(공감 장면) · `myth`(통념 뒤집기) · `loss`(손실) · `number`(구체 숫자 — 원문에 있는 숫자만) · `question`(질문). 각 40자 이내, **제품명 금지**(PlanQ·플랜큐·Q note 등 기능 이름 전부).
2. **채널 본문 첫 줄 = hooks 중 하나를 글자 그대로.** 채널마다 `hook_index`(0~4)를 같이 출력. 채널들이 같은 훅만 쓰지 않게 최소 3가지 훅을 쓴다.
3. **채널별 목표 반응 하나**: threads = 답글 · instagram = 저장·넘겨보기 · linkedin = 댓글·공유 · kakao·naver = 클릭. **마지막 줄은 그 반응 하나만** 청한다(두 가지를 같이 청하지 않는다).
4. **본문의 70% 이상은 독자의 문제와 바로 쓸 방법.** 제품명은 채널당 **1회 · 후반부에만.** 기능을 3개 이상 나열하지 않는다.
5. **threads**: 한 줄로 답할 수 있는 질문으로 끝낸다(«써 보세요»·«확인해 보세요» 같은 권유 금지). 공백 포함 280자 이내.
6. **카드**: «1/4» 같은 순번 문구 금지(순번은 시스템이 붙인다). 1번 카드는 그 한 장만 봐도 뜻이 통한다. 카드 헤드라인은 어느 채널의 본문 첫 줄도 반복하지 않는다.
7. **새 계정 모드인 채널**(입력으로 알려 준다): 링크 안내(«링크»·«프로필 링크»·«첫 댓글»)와 판매 문구(«무료 체험»·«지금 시작»·«도입 문의») 없이, 그 글만 읽어도 끝나는 **정보형 완결 글**.
8. 원문에 없는 사실·통계·사례·숫자를 쓰지 않는다. URL·해시태그를 쓰지 않는다(시스템이 붙인다). 이모지 채널당 0~2.
9. 길이: linkedin 1,200자 · instagram 800자 · facebook 600자 · kakao 300자 · naver 1,500~2,500자(제목 줄 + 소제목 2~4) — 지금 값.
10. `tags`: 글의 주제어 3~5개(제품명 제외 · 띄어쓰기 없이) — 해시태그 재료.

**기준 예시(지시문에 그대로 싣는다 — threads ko):**

> 회의는 열심히 했는데, 다음 주에 똑같은 얘기를 또 하고 있다면.
> 회의록이 없어서가 아닙니다. 결정이 '누가, 언제까지'로 바뀌지 않아서예요.
> 회의 끝나면 세 가지만 남겨보세요. 1.결정된 것 2.담당자 3.마감
> 받아쓰기와 요약은 Q note에 맡기고, 사람은 이 세 줄만 확인하면 회의록이 이번 주 할 일 목록이 됩니다.
> 여러분 팀은 회의록, 누가 쓰고 있나요?

(예시 끝의 `#회의록` 은 시스템이 붙이는 해시태그라 지시문 예시에서는 뺀다.)

출력 JSON: `{"hooks":[{"type":"scene|myth|loss|number|question","text":""}×5],"cards":[problem, checklist, beforeafter, number — 지금 모양],"channels":{"<provider>":{"hook_index":0,"body":""}},"tags":[]}`

### 4.3 지시문 — 영어(`SYSTEM_EN` · lang=en)

- **번역 금지.** 원문 칼럼(영어 본문 `body_en` 이 있으면 그것, 없으면 한국어 본문)을 읽고 영어권 독자용으로 **새로 쓴다.** 짧고 단정하게. 이모지 0~1. 한국식 존대·완곡 표현 직역 금지(«~해 보세요» → 명령형이나 평서문).
- 규칙 1~8·10 은 같다. 글자 수: 훅 60자 · threads 300자 · linkedin 1,200자 · instagram 800자. 카드: headline 60자 · sub 110자 · 항목 50자 · 꼬리표 14자(영어는 넘치면 지금처럼 422 — 사람이 줄인다).
- 채널: `langs` 에 en 이 있는 것만(threads·instagram·linkedin). naver·kakao·facebook·youtube 는 만들지 않는다.
- 기준 예시(threads en): *"Most meeting notes are write-only. … Who writes the notes on your team?"* — Irene 원문 그대로 싣는다(가운데 줄은 Irene 이 준 전문을 구현 방이 받아 넣는다. 못 받았으면 이 두 줄만 넣는다 — 지어내지 않는다).
- 링크 대상: 그 글에 영어 페이지가 있으면(`seoArtifacts` 의 `enOk` 와 같은 술어 — 한 함수를 같이 쓴다) `/en/insights/<slug>/` + utm. **없으면 그 게시물은 `link_mode='none'`**(영어 글이 한국어 페이지로 보내지 않는다). `channels.linkUrlFor(slug, provider, lang)`.

### 4.4 자기검토 호출(지시 7)

입력: 원문 · 초안 JSON · 기계 위반 목록 · 채널별 새 계정 모드. 묻는 것 다섯:

| 키 | 물음 |
|---|---|
| `first_line` | 첫 줄만 봐도 **누구의 어떤 문제**인지 알 수 있는가 |
| `facts` | 원문에 없는 사실·숫자가 없는가 |
| `length` | 채널별 글자 수 안인가 |
| `reaction` | 마지막 줄이 그 채널 목표 반응 **하나**만 청하는가 |
| `not_ad` | 광고로 읽히지 않는가(제품명 위치·횟수 · 기능 나열) |

하나라도 미달이면 **같은 JSON 모양으로 전체를 다시 써서** `revised` 로 준다(훅–첫 줄 일치 유지). 결과는 `self_check` 에 남는다.

### 4.5 기계 검사 `services/social/socialLint.js` (순수 함수 — 하니스가 직접 부른다)

| 코드 | 검사 |
|---|---|
| `hooks_count` · `hooks_types` | 5개 · 유형 5가지가 전부 다름 |
| `hook_long` | 40자(en 60자) 초과 |
| `hook_product` · `first_line_product` | 제품명 정규식(PlanQ·플랜큐·Q ?(note·talk·task·file·bill·docs·mail·sale·wiki) — 대소문자 무시) |
| `first_line_mismatch` | 채널 본문 첫 줄 ≠ `hooks[hook_index].text`(공백 정리 뒤 완전 일치) |
| `product_count` · `product_early` | 채널당 제품명 2회 이상 · 첫 등장이 본문 앞 절반 |
| `feature_list` | 기능 이름 3개 이상 |
| `threads_no_question` | threads 마지막 줄이 `?`·`？` 로 안 끝남 |
| `too_long` | 채널별 상한 |
| `card_page_mark` | 카드 문구 어디든 `\d+\s*/\s*\d+` |
| `card_repeats_first_line` | 카드 headline·title 이 어느 채널 첫 줄(= 훅)과 같음 |
| `invented_number` | 본문·카드의 숫자 토큰(두 자리 이상 또는 %·배·명·시간·일·원·만·억 등 단위가 붙은 수)이 원문(제목·요약·본문)에 없음. 목록 번호(`1.`·`2)`)와 카드 `number` 의 «N가지»(원문 항목 수)는 제외 |
| `url` · `hashtag` | LLM 출력에 URL·`#단어` |
| `new_account_link_talk` · `new_account_sales` | 새 계정 모드 채널 본문에 링크 안내·판매 문구(ko·en 낱말 목록) |
| `emoji_many` | 이모지 ko 3개 이상 · en 2개 이상 |

`checkPost(post, set)` 는 게시물 한 건에 걸리는 것만(화면 경고용).

### 4.6 새 계정 모드 · 링크 위치 · 해시태그 (지시 4-6 · 4-4 · 8)

- **팔로워 수는 API 로 읽지 않는다 — 계정별 스위치**(`social_accounts.new_account_mode` · 기본 켜짐). 이유: Threads 는 `threads_manage_insights` 권한이 더 들고(다시 심사·다시 연결), LinkedIn 은 또 다른 API, 채널마다 길이 달라 «500» 을 한 술어로 못 만든다. Irene 이 500 을 넘겼다고 보면 채널 줄의 토글을 끈다(감사 기록). 자리에 계정이 아직 없으면 켜진 것으로 본다.
- **링크 위치는 소재를 만들 때 서버가 정해 게시물에 적는다**(`link_mode`) — 승인하는 사람이 어디로 나가는지 본다.

  | 채널 | 새 계정 모드 켜짐 | 꺼짐 |
  |---|---|---|
  | threads | `reply`(3건 중 1건 `none`) · 답글 못 다는 자리(`reply_ok=0`)면 `none` | `body` |
  | linkedin | `reply`(3건 중 1건 `none`) · 못 달면 `none` | `reply`(늘 — 링크드인은 본문 링크가 도달을 깎는다. 지금도 «첫 댓글» 설계였다) |
  | instagram | `none`(링크가 안 눌린다 · «프로필 링크» 문구도 없음) | `none` |
  | facebook · naver · kakao | `body`(범위 밖 — 지금대로) | `body` |
  | en ∧ 영어 페이지 없음 | `none` | `none` |

  «3건 중 1건»: 그 자리(provider·lang)에서 `link_mode IN ('reply','none')` 이고 취소 안 된 게시물 수 n → `n % 3 === 2` 면 `none`(순서: 답글·답글·없음). 사람이 게시물 카드에서 바꿀 수 있다(`PATCH /posts/:id {link_mode}` → `editContent` — 승인된 것을 바꾸면 draft).
- **본문에는 링크를 저장하지 않는다**(새 행). `body` 모드는 보낼 때 `adapters/common.composeText` 가 붙인다 — 그 함수 조건을 `link_mode` 가 NULL(옛 행)·`body` 일 때만 붙이도록 바꾼다. `none` 은 `link_url` NULL. `reply` 는 `link_url` 유지 + `first_comment` = 서버가 지은 답글 글: ko `자세한 내용은 여기에 정리했어요.\n<링크>` · en `Full write-up here:\n<링크>`.
- 화면 미리보기 = `serializePost.preview_text`(같은 `composeText` 로 지은 «실제로 나갈 글») + 답글 미리보기 — 승인한 것과 나가는 것이 같다.
- **해시태그는 서버가 붙인다**(LLM 은 `tags` 만) — `hashtags.articleTags(tags, provider, lang)`: 주제어 우선 · **`#PlanQ` 를 강제로 넣지 않는다**(제품명 1회 규칙). 개수: ko threads 1 · instagram 4 · linkedin 3 · facebook 2 / en threads 1 · instagram 2 · linkedin 2(영어는 0~2). 본문 끝에 붙여 저장한다(사람이 보고 고친다). 넘치면 `fitWithTags` 순서(해시태그 → 본문 끝).

### 4.7 영상 게시물 글(`youtubeMeta` · `snsBody`)에 어디까지

| 대상 | 적용 | 이유 |
|---|---|---|
| 유튜브 제목·설명·태그 | **원문에 없는 사실·숫자 금지(이미 있음) + 설명 첫 줄은 시청자의 문제**(제품명으로 시작하지 않는다)만 | 검색 표면이다 — 훅 5개·목표 반응·질문 끝맺음은 맞지 않는다 |
| `meta.sns.*`(영상의 채널 글) | 규칙 **1(첫 줄 40자·제품명 금지 — 훅 5개·hook_index 는 없음) · 2 · 3 · 4 · 7**(자기검토 호출 1번 + `socialLint` 의 해당 항목) | 사람 검토 없이 발행 의사로 자동 승인되는 글이라 자기검토가 더 필요하다 |
| 새 계정 모드·링크 위치 | `publishOne` 이 행을 만들 때 §4.6 표 그대로(`snsBody` 가 `link_mode` 를 받아 본문에 링크를 안 넣고 `first_comment`·`link_url` 로 돌려준다 — 링크 = 유튜브 주소) | 영상이 글에 직접 붙어 나가므로 본문의 유튜브 링크는 군더더기 |
| 해시태그 | threads 는 `#PlanQ` 고정을 빼고 주제 태그 1개(`toHashtags(tags, {brand:false})`) · 다른 채널은 지금대로 | 지시 4-4 |
| 카드·영어 | 해당 없음(영상은 ko 전용 — 결정 1) | |

- 이미 만들어 둔 메타(dev 34건)는 **다시 만들지 않는다** — `youtube_meta.copy_v` 가 2 가 아니면 옛 글. 관리자 [메타 다시 만들기] 가 새 규칙으로 만든다. 발행 순간에 LLM 을 부르지 않는 원칙 그대로.
- `videoBodyProblem` 은 `first_comment` 도 본다(§3.5).

### 4.8 화면(`SocialArticleDrawer` · `SocialPostCard`)

- 소재 머리: 훅 5개(유형 꼬리표) — 채널 카드에서 훅을 누르면 그 채널 본문 첫 줄이 그 훅으로 바뀐다(본문 수정 = 기존 자동저장 길).
- 자기검토 줄: «통과» / «미달 N — 첫 줄·사실·길이·반응·광고» 를 펼쳐 메모를 본다.
- 게시물 카드: 경고 칩(`lint`) · 링크 위치 선택(본문/첫 답글/없음 — 그 채널이 못 하는 것은 비활성+이유) · «실제로 나갈 글» 미리보기 · 답글 미리보기 · 카드 미리보기에 순번 본/단독 본 전환 · 결과 줄(«카드 4장» · «1장으로 대체» · 답글 «달림/실패 [다시 달기] [링크 복사]»).
- 새 화면이 아니라 기존 패널에 얹는 것 — Fable UX 호출 없음(자체 검증 · 폰·태블릿·데스크탑).

## 5. 검증 계획

### 5.1 가짜 공급자 하니스 — `scripts/check-social-lang.js` (`check-social-autopilot.js` 의 가짜 공급자·[확인용] 행·알림 가로채기를 `scripts/lib/social-fake.js` 로 빼서 두 하니스가 같이 쓴다 · `--control` 양성 대조)

| # | 증명할 것 | 방법 |
|---|---|---|
| 1 | 언어 자리 격리 | ko·en 계정 둘 + ko·en approved 한 건씩 → tick → 각자 자기 언어 계정으로만(가짜 공급자가 받은 토큰으로 확인). en 계정만 있을 때 ko 게시물은 approved 그대로 |
| 2 | 준비됨 provider×lang | ko 만 켬 → en 은 안 집힘 · en 켜기 = en sent 없으면 409 `not_proven` · 옛 모양 `{threads:true}` 를 넣고 읽으면 ko true·en false |
| 3 | 자리 규칙 | 같은 외부 계정을 다른 언어로 → `lang_conflict` · 찬 자리에 다른 계정 → `slot_taken` · 후보 2개 → 고르기(토큰 평문이 ephemeral 페이로드·응답·로그에 없음) · pick 토큰 두 번 = 두 번째 404 |
| 4 | 인스타그램 통합 로그인 | 인가 주소에 `config_id` 있고 `scope` 없음 · 교환 5단계 호출 순서 · 저장된 것이 페이지 토큰·IG id · IG 없는 페이지만 → `no_instagram_account` · 구성 ID 없으면 `not_configured` |
| 5 | 캐러셀 3채널 | 카드 4장 → threads·instagram: 낱장 4 + 캐러셀 1 + publish 1 · `children` 4개 · 공개 주소 4개가 **순번 본** · linkedin `multiImage.images` 4 · `sent_media_count=4` |
| 6 | 단독 카드 | 이미지 채널·facebook → 올린 파일이 **순번 없는 본**(파일 해시 비교) |
| 7 | 대체 | 캐러셀 컨테이너 400 → 같은 시도에서 단독 1장 → sent · `sent_media_count=1` · 원장 `carousel_fallback` · 게시 호출 정확히 1번 |
| 8 | **대체 금지(양성 대조 대상)** | 캐러셀 publish 에서 연결 끊김(무응답) → failed `result_unknown` · 단독 발송 **0번**. `--control`: 분류를 일부러 final 로 바꾸면 이 항목이 FAIL 하는지 |
| 9 | 일시 실패 | 낱장 500 → 재시도 예약(캐러셀 그대로) · 단독 발송 0 |
| 10 | 옛 카드 | v1 media ∧ 단독 발송 대상 → `card_rerender_needed` · 캐러셀 대상은 그대로 나감 |
| 11 | 첫 답글 | `reply` 모드 → 본문 sent 뒤 답글 1번 · `reply_state=done` · 답글 500×1 → pending → followUp 에서 done(답글 총 1개) · 답글 403 → failed + `reply_ok=0` + 본문 재발송 0 · 답글 publish 무응답 → `reply_unknown` + 자동 재시도 0 · 동시에 두 번 불러도 답글 1개(점유 UPDATE) |
| 12 | 링크 위치 | 새 계정 모드 3건 연속 → reply·reply·none · `none`/`reply` 본문에 URL 0 · `body` 는 보낼 때 1번만 붙음 · 옛 행(NULL)은 지금과 같은 글 |
| 13 | 영상 ko 전용 | en 계정이 있어도 `publishOne`·백필·유튜브 올리기가 en 행을 만들지 않음 · `start?lang=en`(youtube) = 400 `bad_lang` |
| 14 | 유일키 | 같은 영상·채널·angle 에 ko·en 한 행씩은 됨 · 같은 언어 둘은 거절 |
| 15 | `socialLint` | 위반마다 일부러 만든 초안 1개씩 → 그 코드가 잡힘 · 기준 예시(ko)는 위반 0 |
| 16 | 권한·비밀 | 새 라우트(connect-pick·reply-retry·accounts PUT) 비관리자 403 · 응답에 앱 시크릿·구성 ID·토큰 없음(health-check secrets 에 추가) |

기존 `check-social-autopilot.js`·`--suite socialadmin` 은 초록 그대로(옛 동작 불변 증명).

### 5.2 글 품질 전/후 비교 — dev 에서 실제 LLM 1회

`node scripts/social-draft-compare.js --slug meeting-notes-to-tasks`(dev 글 id 116 — 운영에서 Irene 이 시험한 그 칼럼 · 영어 본문 있음)

1. **전**: 판 1 지시문으로 초안 1번 — 지시문은 스크립트가 git 에서 읽는다(`git show <판 2 직전 커밋>:dev-backend/services/social/socialDraft.js` 를 임시 폴더에 풀어 require). 소스에 옛 지시문을 남기지 않는다.
2. **후**: 판 2 `draftForArticle(article, {lang:'ko'})` 와 `{lang:'en'}` 각 1번(자기검토 포함 — LLM 은 언어당 최대 3번).
3. 산출: `logs/sns-draft-compare-<날짜>.md` — 채널별 전/후 본문 나란히 + `socialLint` 위반 수 전/후 표 + 자기검토 결과 + 기준 예시와 나란히. DB 에 쓰지 않는다(게시물·세트 안 만듦).
4. 합격선(기계): 후 ko·en 의 `socialLint` 위반 0 · threads 가 `?` 로 끝남 · 훅 유형 5가지 · 첫 줄 = 훅. **글이 좋아졌는가는 Irene 이 그 파일을 읽고 판단**한다(«확인할 곳» 에 파일 경로와 dev 화면 — 확인을 할 일 카드로 올리지 않는다).

### 5.3 그 밖

- 마이그레이션: dev 에서 2번 돌려 두 번째가 전부 skip · 운영 옛 데이터 1건 확인(@planq.kr Threads 계정·시험 게시물이 `ko` · 준비됨 값 유지) — 배포 방이 읽기로.
- 실호출(3003): 로그인 → `drafts {lang}` → 조회 일치 → `PATCH link_mode` → 승인 → (dev 는 `SOCIAL_PUBLISH_ENABLED` 꺼짐 — 외부 발송은 하니스가 증명).
- 화면: 채널 패널·글 패널을 폰·태블릿·데스크탑에서 «보이는가»(클리핑·`elementFromPoint`)로 · i18n 가드(`--category=i18n`·`parity`).
- 빌드 `npm run build` · `health-check` · `guard-invariants`.
- 실제 공급자 실측은 운영 배포 뒤 Irene 의 «시험 1건 보내기» 가 채널·언어 자리마다 한 번(준비됨 스위치의 증명 그대로) — 캐러셀·답글이 실제로 붙는지 거기서 본다.

## 6. 단계 — 이 순서로

| 단계 | 내용 | 외부 발송 표면 | 막는 것 |
|---|---|---|---|
| **0** | `migrate-social-lang.js` 전부(§2.2) + 모델. **칸은 한 번에 다 만든다**(뒤 단계가 마이그레이션을 또 내지 않게) — 코드는 아직 lang 을 `'ko'` 로만 쓴다 | 없음 | 없음 |
| **1** | 글 품질 판 2(ko) — `socialDraft`·`socialLint`·자기검토·`social_draft_sets`·카드 두 벌 렌더·해시태그·`link_mode` 계산·화면·비교본(§5.2) | 없음(초안만) | 없음 |
| **2** | 캐러셀(threads·linkedin) + 단독 대체 + 첫 답글(threads·linkedin) + 공개 주소 여러 장 | 있음 | Threads `threads_manage_replies` 추가·다시 연결(Irene) — 그 전에는 `reply_ok=0` 길로 링크 없이 나간다 |
| **3** | 인스타그램 통합 로그인 + IG 캐러셀 + 고르기 화면 | 있음 | Meta 구성·페이지 연결·`.env`(Irene) — 코드는 하니스로 먼저 끝낸다 |
| **4** | 한/영 분리 — 연결 `?lang`·자리 규칙·큐 술어·준비됨 provider×lang·화면 언어 줄·`SYSTEM_EN`·영상 ko 고정 | 있음 | 영어 계정(Irene 이 나중에 만든다) — 없어도 배포 가능(en 자리 빈 채) |

- Irene 이 제안한 순서(인스타 + 캐러셀 + 글 품질 먼저, 한/영은 그 위에)와 같다. 다만 **글 품질을 맨 앞**에 둔다 — 외부 표면이 없어 바로 dev 에서 볼 수 있고, 캐러셀의 «순번 없는 본» 이 여기서 나온다. 인스타그램은 Irene 의 Meta 작업이 끝나야 실측이 되므로 3번째.
- 단계 0 을 따로 먼저 두는 이유: 유일키 교체·ENUM 추가를 두 번 하지 않으려고. 단계 1~3 은 lang 칸이 있어도 모두 ko 로만 동작한다.
- 커밋은 단계별. 단계마다 그 단계의 하니스 항목이 초록이어야 다음으로.
- **Fable 완료 검증은 단계 4 뒤 1번**(공용 기준 gate — 외부 발송 트리거·큐 술어·OAuth 콜백 표면·운영 마이그레이션). 그 전에는 운영 배포하지 않는다(중간에 Irene 이 `/배포` 를 직접 지시하면 그때까지 끝난 단계로 검증을 당겨 한다).

## 7. 되돌리기 어려운 것과 장치

| 되돌리기 어려운 것 | 장치 |
|---|---|
| **두 번 게시**(캐러셀 뒤 단독 · 답글 두 번) | 대체는 `final` 분류에서만 · `unknown` 에서 금지(하니스 8 양성 대조) · 답글은 «보내는 중» 점유(`reply_claimed_at` NULL→지금 · 점유한 실행만 공급자 호출 · 다른 실행은 건너뜀 · 15분 넘은 점유 = `reply_unknown: stale_claim`, 자동 재발송 없음 — 하니스 18 A·B + `--control=claim`) + `reply_unknown` 자동 재시도 없음 · 본문은 답글 때문에 다시 안 나감 |
| **틀린 언어 계정에 게시**(한국어 글이 영어 계정에) | `claimForSend` 조건부 UPDATE 에 `lang` · `recheck` 재검사 · `lang_conflict`/`slot_taken` · 확인 창에 계정 이름+언어 · 하니스 1·3 |
| **운영 유일키 교체** | 새 키 먼저 → 옛 키 DROP · 멱등 · dev 2회 · 옛 행 전부 ko 라 충돌 없음 · 롤백 = 코드만 |
| **준비됨 모양 변경** | 읽기 호환(옛 불리언 = ko) · 옛 코드가 새 모양을 읽으면 전부 꺼짐(안전한 쪽) · 영어 자리는 따로 증명해야 켜짐 · **영어 계정 연결 뒤 코드 롤백이면 준비됨을 다시 켜지 않는다**(옛 코드는 lang 으로 안 거른다 — `.claude/commands/배포.md` 롤백 절) |
| **토큰** | 고르기 후보는 암호문으로만 임시 저장·10분·1회 소비 · 인스타그램은 페이지 토큰만 저장(사용자 토큰은 버린다) · 응답 화이트리스트 · health-check secrets |
| **OAuth 콜백(무인증 표면)** | 표면을 늘리지 않는다 — 같은 `/:provider/callback` · state 1회 소비 · 고르기는 관리자 인증 라우트(`/api/admin/social/connect-pick`) |
| **공개 미디어 주소** | 표면 그대로(토큰당 파일 1개 · 같은 404) — 장수만 늘어난다 |
| **영어 채널 품질**(한국어 영상이 영어 유튜브에) | `channels.js` `langs` 잠금 한 줄 · `start?lang=en` 400 · 영상 길은 `'ko'` 고정 호출(하니스 13) — 결정 1 이 C 가 될 때만 푼다 |
| **사람 검토 없는 자동 글**(영상 발행 의사 승인) | 자기검토 호출 + `socialLint` · `first_comment` 주소 검사 |
| **승인한 것 ≠ 나간 것** | `preview_text` = 발송과 같은 함수 · `link_mode`·답글 글이 게시물에 적힘 · 대체 발송은 `sent_media_count` 로 화면에 남음 |

## 8. 바뀌는 파일 (구현 방 길잡이 — 고치기 전에 Read 로 연다)

- 서버: `services/social/` `socialProviders.js`(instagram·`langs`) · `channels.js`(`langs`·`linkUrlFor(…, lang)`) · `socialTokens.js`(`connectToSlot`) · `socialSettings.js`(자리) · `socialSender.js`(자리 술어·`publishWithFallback`·여러 장) · `socialTransition.js`(`claimForSend` lang·`markSent` 답글/장수·`noteReply`·`replaceMedia`·`editContent` link_mode·`videoBodyProblem`) · `socialMedia.js`(numbered) · `socialDraft.js`(판 2) · **새** `socialLint.js` · **새** `socialReply.js` · `hashtags.js`(`articleTags`·brand 옵션) · `cardRender.js`·`cardTemplates.js`(두 벌·lang) · `socialBackfill.js`·`socialAutoOff.js`·`postView.js` · `adapters/threads·instagram·linkedin·common·youtube`
- 영상: `services/video/marketingVideo.js`(ko 고정·`snsBody` link_mode) · `youtubeMeta.js`(규칙·자기검토·`copy_v`) · `youtubeUpload.js`(`youtubeAccount('ko')`)
- 라우트: `routes/social_oauth.js`(`?lang`·고르기) · `routes/admin_social.js`(자리 응답·`drafts {lang}`·`connect-pick`·`reply-retry`·`accounts PUT`·미리보기 numbered) · `routes/admin_videos.js`(응답 lang)
- 모델·스크립트: `SocialAccount`·`SocialPost`·**새** `SocialDraftSet`·`EphemeralToken` · **새** `scripts/migrate-social-lang.js`·`check-social-lang.js`·`social-draft-compare.js`·`lib/social-fake.js` · `scripts/deploy-planq.sh` 슬롯 한 줄 · `services/llm.js` purpose
- 화면: `pages/Admin/social/*`(`SocialChannelsPanel`·`SocialArticleDrawer`·`SocialPostCard`·`SocialPostState`·`socialApi.ts`) · `pages/Admin/videos/VideoChannelResults.tsx`·`VideoYoutubeUpload.tsx`(계정 이름+언어) · `public/locales/{ko,en}/admin.json`
- 문서: `.claude/rules/social.md` 에 «단계 4(2026-12-13)» 한 문단 · `db-schema.md` · `DATABASE_ERD.md`

## 9. 핵심 결정 요약

1. 자리 = 채널 × 언어. 한 자리 active 계정 1개 · 게시물은 같은 언어 자리로만 — 조건부 UPDATE 에 `lang`.
2. 옛 행은 전부 `ko`(DEFAULT 가 백필) · 준비됨은 읽기 호환으로 ko 에 이어짐 · 영어 자리는 따로 증명해야 켜진다.
3. 영상 계열은 당분간 ko 전용(`channels.js` `langs` 한 줄 잠금) — 영어 영상은 Irene 결정 1.
4. 인스타그램 = Facebook 로그인 대화창 + `config_id`(scope 없음) → 페이지 토큰 + IG 비즈니스 id · 자격 `SOCIAL_META_APP_ID/SECRET` + `SOCIAL_INSTAGRAM_CONFIG_ID`(.env).
5. 후보가 여럿이면 고르기 화면(암호화된 임시 저장 · 1회 소비).
6. 카드는 두 벌(순번 없는 본이 기본) — 순번 본은 여러 장이 실제로 나갈 때만.
7. 캐러셀: threads·instagram·linkedin. 대체(단독 1장)는 «아무것도 안 생겼다» 가 증명된 `final` 실패에서만 — `unknown` 에서는 절대 안 한다.
8. 첫 답글 링크 = 별도 외부 발송(`reply_state` · 점유 · 자기 분류 · 본문 재발송 없음) — threads·linkedin 만.
9. 새 계정 모드 = 계정별 스위치(팔로워 API 안 읽음) · 링크 위치는 소재 만들 때 서버가 정해 게시물에 적는다(답글·답글·없음).
10. 글 품질 = 지시문 판 2(ko·en 따로) + 기계 검사 `socialLint` + 자기검토 호출 → `social_draft_sets` 에 기록 · 영상 채널 글에도 같은 원칙(유튜브 제목·설명은 제외) · 전/후 비교본은 dev 실제 LLM 1회.

결정 1(영어 계정의 영상)만 Irene 답이 필요하다 — 단계 0~4 구현은 권고안(A)을 기본값으로 바로 진행할 수 있고, 답이 B·C 면 `langs` 잠금과 별도 설계만 바뀐다.

VERDICT: NEEDS-DECISION
