# 장면 글 2단계 — 스레드 자동 발송 · 영상 퍼뜨리기 끄기 · 반응 숫자 (방 7878e1fe · 2026-12-31)

## 0. 확인한 사실
- 운영 설정: 리듬 켜짐 · 자리 화 10시 영상 + 목 10시 글(모든 채널·언어 공용) · 늘리기 꺼짐 · 주 상한 계정당 3 · 하루 몫 1 · 자동 승인 켜짐. 준비됨: threads·facebook ko, instagram·linkedin ko/en, youtube ko.
- 운영에서 자리가 잡힌 것: ko 영상 53·60·61·62(1/5) · 59(1/7) · 43·69·70(1/12) — 모두 품질 «탈락» / ko 글 164(facebook)·165(instagram)·168(linkedin) = 1/7 10시 · 158(threads) = 1/14 10시 / en 글 163(instagram)·169(linkedin) = 1/7 10시. 166(threads ko 글)은 통과했으나 자리 없음.
- **운영 threads 계정은 12/12 17:55Z 에 연결됐고, 답글 권한(threads_manage_replies)은 12/13 07:55Z 에 코드에 들어갔다.** 답글이 한 번도 나간 적 없다(모든 게시물 reply_state NULL, reply_ok NULL). 지금 토큰으로는 답글이 403 일 것이다(추정 — 실제 호출 안 함) → 본문만 나가고 링크가 없다. 다시 연결해야 한다.
- threads 권한 문서: 반응 숫자 GET /{media}/insights = threads_basic + **threads_manage_insights**(지금 스코프에 없음). 지표 views·likes·replies·reposts·quotes·shares. 응답 data[].{name,values[0].value}.
- 인스타: instagram_basic + instagram_manage_insights + pages_read_engagement(권한은 Meta «구성» 에서 정함). 페이스북: 글의 reactions·comments summary=total_count(권한 표 확인 못 함). 링크드인: organizationalEntityShareStatistics, rw_organization_admin(이미 받음), ugcPosts/shares 별 likeCount·commentCount·impressionCount.
- 운영 `/start-call/` 은 200 이지만 title·canonical 이 홈(`https://planq.kr/`)이다. 개발은 title «무료 시작 상담 30분», canonical `https://planq.kr/start-call/`. API `GET /api/inquiries/start-call/slots` 도 새 코드에만 있다. 신청 화면과 이 발송 코드는 같은 다음 배포로 나간다.
- 배포는 dev-backend 만 운영에 싣는다(docs·scripts 없음).
- `composeText`: link_mode 'reply' 면 본문에 링크를 안 붙인다. 답글은 first_comment 글을 그대로 단다(socialReply — 점유·재시도·알림 기존 길).
- 영상 발행 `marketingVideo.publishOne` 이 채널마다 ko SNS 게시물을 만들고 곧바로 승인한다. `socialBackfill` 도 승인한다. 리듬이 꺼지면 승인 순으로 바로 나간다.
- 유튜브 게시물 9·31 설명: 앱 스코프는 올리기+읽기뿐이라 서버가 고칠 수 없다 — 사람이 유튜브 스튜디오에서 고친다.

## 1. 작업 모델 초안 (Fable 이 고친다)
1. **원문 한 벌**: `dev-backend/config/scenePosts.json`(지금 posts.json 을 옮김) · `docs/marketing/scene/posts.json` 은 그 파일로 가는 심볼릭 링크.
2. **장면 글 행**: kind text · article_id NULL · provider threads · lang ko · supply_ref `scene:01`…`scene:08`(UNIQUE = 1벌, 열쇠 ref 는 `<숫자>:` 라 안 겹침) · link_mode reply · link_url·first_comment = 링크 한 줄만. 리듬 tick 이 없으면 만들고 승인한다 — 승인은 socialTransition 의 새 문 `approveScene`(승인자 NULL, 원장 `approve_by_scene`, 조건: 파일과 글자·링크 동일 ∧ 장면 전용 검사 통과). `isScene(post)` 한 함수.
3. **장면 전용 검사**: 막음 = 빈 글·500자 초과·주소·해시태그·마크다운·@ 언급·가격 숫자·README 2절 3의 쓰지 않는 말·카톡이 «저절로/자동으로» 할 일이 된다는 표현·민감 묶음(단 real_name 의 «대행사 대표님들» 오탐은 장면 글에서만 뺀다). 요구 안 함 = 끝 질문·첫 줄 길이·카드·훅 5개.
4. **자리**: 리듬에 `slotsFor(account)` 한 함수 — en 은 종전 그대로 · ko 인스타·페이스북·링크드인 = 글 자리(목)만 · ko 스레드 = 장면 자리 주 3개(월·수·금 10시). 영상 자리와 글 자리의 영상 대체는 없앤다. 장면이 다 나가면 스레드 글(158·166)이 그 자리를 쓴다.
5. **순서**: tick 마다 아직 안 나간 장면을 번호순으로 앞 자리부터 다시 맞춘다(놓친 자리가 생겨도 1→8 유지). 앞 번호가 보류·실패면 그것만 빼고 다음 번호.
6. **관문**(장면이 자리에 들어가는 조건, 보내기 직전에도 다시): ① 신청 화면이 진짜 — 링크 주소를 GET 해서 canonical 이 `/start-call/` ② 계정이 답글을 달 수 있음 — 새 스코프로 다시 연결된 뒤. 하나라도 아니면 장면은 자리를 받지 않고 화면에 까닭을 보인다.
7. **영상**: ko 영상 게시물은 유튜브 말고 cron 이 집지 않는다(nextCandidate) · 발행 때 다른 채널 게시물을 만들지 않는다 · 백필 막음 · 이미 잡힌 자리(53·60·61·62·59·43·69·70)는 tick 이 비운다. 유튜브 올리기는 그대로.
8. **링크**: ko 글 게시물 링크는 `/start-call/?utm_source=<채널>&utm_medium=social&utm_campaign=…`, 첫 답글 앞 문장도 맞게 바꿈(지금 «자세한 내용은 여기에 정리했어요.» 는 인사이트 글용). 운영 164·168 은 링크가 이미 적혀 있고 지문이 링크를 포함한다 — 바꾸면 stale_content 로 보류된다 → 배포 때 멱등 스크립트가 링크·첫 답글만 바꾸고 지문을 다시 적는다(본문은 안 건드림).
9. **반응 숫자**: `socialMetrics` — 최근 30일 sent 를 6시간마다 읽어 `metrics` = {views, likes, replies, reposts, quotes, shares} 중 받은 것만 + metrics_at. 권한 거절이면 아무것도 안 적고 계정마다 까닭만. friday.js 는 숫자가 있는 글끼리만, 없으면 «아직 못 읽음». threads 스코프에 threads_manage_insights 추가.
10. 설정 검사 need_video_and_text → 글 자리만 필수.

## 2. Fable 설계 판정 — READY (2026-12-31 · 1절을 이것으로 확정)
1. 원문 = 파일 한 벌, 지문은 하니스에 고정값으로. 초안 행만 `ensure` 가 만들고 승인 문은 `approveScene` 하나.
2. 장면 검사의 민감 예외는 «대행사 대표님들» 한 구절뿐(민감 검사 자체는 그대로).
3. 자리 월·수·금 10:00 은 코드 상수. **맨 앞 한 편만** 자리를 갖는다. 자리를 비우는 문은 셋 — 놓친 자리 · 리듬 채널의 한국어 영상 · 장면이 남은 동안의 스레드 ko 다른 글. 그 밖의 자리(1/7 의 164·165·168·163·169)는 지킨다.
4. 앞 글이 실패·보류면 건너뛰지 않고 줄이 선다(1절 5 를 바꿈). 앞 글의 링크 답글이 안 끝나도 다음 글이 안 나간다. 건너뛰는 것은 사람이 «이번엔 빼기» 했을 때만.
5. 관문은 리듬 tick 에서 확인하고 10분 동안 믿는다. 모르면 닫힘. 답글 권한은 `reply_ok` → debug_token scopes(성공 6시간 · 실패 10분 · 토큰이 바뀌면 다시).
6. 링크 바꾸기는 배포 스크립트가 아니라 신청 화면 관문이 열린 뒤 서버가 한다(1절 8 을 바꿈). 지문이 맞던 것만 품질 기록을 잇고, 어긋난 것·영어·옛 행(link_mode NULL)·나간 글은 그대로.
7. 반응 숫자는 스레드만. 열은 이미 있어 DB 변경 없음. 금요일 순위 = 48시간 지난 글끼리 · 합계(좋아요+답글+다시 올림+인용+공유), 같으면 조회 수 · 3편 미만이면 순위 없음.
8. 사람 손: 고치기 409 `scene_locked` · 승인·시험 발송 409 `scene_auto`. 리듬이 꺼지면 장면은 안 나간다.
9. 증명: `dev-backend/scripts/check-social-scene.js`(가짜 서버 · 3주 흉내 · 되돌림 대조 11개).

## 3. 운영 결과 (2027-01-01 읽기)
- 1번이 1/1(금) 10:00 에 나가고 첫 답글도 달렸다. 0절의 «지금 토큰으로는 답글이 403 일 것» 이라는 추정은 틀렸다 — 다시 연결 없이 됐다. 반응 숫자는 아직 0건(다시 연결 필요).
