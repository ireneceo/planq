# 채팅 «비밀값으로 보내기» 설계 (초안 · 2026-12-17)

> Irene 2026-12-17: «채팅에서 api키나 비번 같은 거 올려도 암호화 돼? 기밀내용이나 안보이게 하기 기능 넣을까?» → 권고 B «권고대로 진행해 줘».
> 상위 설계: `docs/PLATFORM_SECURITY_DESIGN.md` §5 ②(비밀 조각) · §6 14번 · §8 5단계 · §9 결정 3(B).
> 앞 단계(끝남): 82bb1eb88 — 보내기 전 안내창(`pages/QTalk/useSecretSendGuard`) · 규칙 한 벌 `dev-backend/utils/secretPatterns.js`.
> 상태: [Opus] 조사·초안 → **[Fable] 설계 판정 대기**.

## 1. 기능 정의

| 항목 | 내용 |
|---|---|
| 목적 | 대화로 비밀번호·API 키를 주고받는 습관은 그대로 두고, **값만** 암호화 금고에 넣어 대화 기록·검색·번역·알림·AI·내보내기 어디에도 평문이 남지 않게 한다 |
| 사용자 | 직원(대표·관리자·멤버) 보내기·보기 · 고객은 보낸 사람이 허용한 값만 보기 · 고객도 직원에게 보낼 수 있음(→ 7절 결정 ③) |
| 진입 | ① 보내기 전 안내창(비밀처럼 보일 때)에 [비밀값으로 보내기] ② 입력칸 «+» 메뉴 «비밀값 보내기»(안내 없이 직접) |
| 메시지 모양 | 보이는 글(설명, 선택 · 예 «서버 관리자 비밀번호») + 자물쇠 조각 «비밀값 · 눌러서 보기». 값은 누를 때만, 볼 때마다 기록 |
| 성공 기준 | 비밀값 평문이 `messages` 행·방송·알림·번역 요청·검색 색인·Cue/외부 AI·내보내기 ZIP·감사 행 어디에도 0건(표지 값으로 실측) · 볼 수 있는 사람만 200, 나머지 403/404 · 볼 때마다 감사 1행 |
| 비범위 | 업무 댓글·문서·메일(다음 단계 — 같은 표·같은 문을 재사용할 수 있게만 만든다) · 영지식(우리도 못 여는) 금고(§9 결정 1 = 별도) · 이미 보낸 평문 글을 나중에 비밀로 바꾸기 · 게스트 링크(7절 결정 ④) |

## 2. 데이터 (DB)

새 표 **`message_secrets`** — 암호문을 `messages` 에 두지 않는다(메시지 행은 통째 직렬화·방송·내보내기·AI 문맥으로 흘러 다닌다. 칸 하나 더하면 열거식 차단이 필요해진다).

| 칸 | 형 | 뜻 |
|---|---|---|
| id | INT PK | |
| business_id | INT NOT NULL FK businesses | 격리 |
| conversation_id | INT NOT NULL FK conversations CASCADE | |
| message_id | INT NOT NULL UNIQUE FK messages CASCADE | 메시지 1 : 비밀 1 |
| sender_id | INT NOT NULL FK users | |
| value_enc | TEXT NULL | `keyring.seal(value,'vault', aad)` · aad = `message_secrets|b<biz>|c<conv>|m<msg>` · NULL = 지워짐 |
| client_visible | TINYINT(1) NOT NULL DEFAULT 0 | 고객 방에서 고객도 열 수 있나(보낸 사람이 정함) |
| erased_at | DATETIME NULL | 값을 지운 시각(보낸 사람 «값 지우기»·메시지 삭제·보관 만료) |
| erased_by | INT NULL | |
| expires_at | DATETIME NULL | (결정 ⑤) 자동 지움 시각 |
| created_at | DATETIME | |

- 메시지 행: `kind='text'`, `content` = 보이는 설명(평문, 비밀 아님 — 비면 빈 문자열), `meta.secret = 1` 표지(값·암호문 없음).
- 모델 toJSON 전역 차단 목록(`models/index.js` SECRET 키)에 `value_enc` 를 더한다(혹시 통째로 내보내도 안 나간다).
- 운영 `dev-backend/scripts/migrate-message-secrets.js`(멱등, 배포 슬롯, reload 전) · 백필 없음 · 데이터 분류 `config/dataClassification.js` 에 S1-a(vault) 한 줄.

## 3. API

| 문 | 누가 | 하는 일 |
|---|---|---|
| `POST /api/conversations/:businessId/:id/secret-messages` `{label?, value, client_visible?, reply_to_message_id?}` | 그 방에 글을 쓸 수 있는 사람(`prepareChatPost` 같은 판정) | value 1~2,000자 · label 0~200자 · `chat_actions.postChatMessage(prep,{content:label, secret:{value, client_visible}})` — **만들기·잠그기·방송을 한 함수 안에서**, 비밀 행을 방송 전에 만든다. 내부 메모(is_internal)면 client_visible 무시 |
| `POST /api/conversations/:businessId/:id/messages/:messageId/secret/reveal` | 그 메시지를 볼 수 있는 사람(목록과 같은 술어 — `canAccessConversation` + 고객이면 `isVisibleToClient` + `client_visible` 또는 본인이 보낸 것) | 풀어서 `{value}` · `Cache-Control: no-store` · 감사 `chat.secret_reveal`(값 없음) · 사용자당 분당 30회 · 지워진 값 410 `secret_erased` |
| `GET …/secret/views` | 보낸 사람 · 대표·관리자 | 열람 기록(누가·언제) — 감사 행에서 읽는다 |
| `POST …/secret/erase` | 보낸 사람 · 대표·관리자 | 값 지우기(value_enc NULL·erased_at) · 메시지는 «비밀값 지워짐» 으로 남음 · 방송 `message:updated`(표지만) |

- 기존 문 바꾸는 곳: 메시지 수정 = 비밀 메시지는 설명만 고칠 수 있고 값은 못 바꾼다(지우고 다시 보내기) · 메시지 삭제 = 값도 지운다(같은 트랜잭션) · 전달(ForwardFlow) = 비밀 메시지는 409 `secret_not_forwardable`(값 사본이 다른 방에 생기면 열람 범위가 바뀐다) · 답장 인용 = 설명만.
- 읽기 길(목록·검색·번역·알림·Cue·외부 AI `get_chat_messages`·내보내기)은 **고칠 것이 거의 없다** — 값이 `messages` 에 없으므로. 할 일은 «비밀 메시지» 표시만: 알림 미리보기 = «🔒 비밀값» (+설명), 외부 AI 응답 = `secret: true`, 내보내기 = 설명 + «[비밀값 — 내보내지 않음]».
- 외부 AI(MCP)·Cue 는 비밀 메시지를 만들지도 열지도 못한다(도구 없음 — HIGH 와 같은 선).

## 4. 화면

| 자리 | 모양 |
|---|---|
| 안내창(`useSecretSendGuard`) | 버튼 셋: [고치기] [그대로 보내기] [**비밀값으로 보내기**](주 버튼) → 작은 창으로 넘어감 |
| «비밀값 보내기» 창(StandardModal) | ① 설명(보이는 글) ② 비밀값(가린 입력 + 보기 눈) ③ 고객 방이면 «고객도 볼 수 있게» 스위치(기본 끔) ④ 안내 한 줄 «값은 암호화해 따로 보관하고, 누가 열어 봤는지 기록이 남습니다». 안내창에서 왔으면 `secretPatterns.splitSecret(text)` 로 설명·값을 미리 나눠 채운다(못 나누면 값 칸에 전체) |
| 메시지 거품 | 설명 + 자물쇠 조각 [🔒 비밀값 · 눌러서 보기] → 누르면 값 + [복사] · 30초 뒤 다시 가림 · 보낸 사람·대표에게 ⋯ «열람 기록»·«값 지우기» · 지워진 값 = «비밀값 지워짐» |
| «+» 메뉴 | «비밀값 보내기» 한 줄(직원·고객 둘 다 — 결정 ③) |
| 폰·태블릿·데스크탑 | 같은 컴포넌트, 창은 StandardModal 폰 규칙(머리줄 아래·버튼 줄 고정 안 함) |
| i18n | qtalk `secret.*` ko/en |

## 5. 실시간

- 방송은 기존 `message:new`/`message:updated` 그대로(표지 `meta.secret` 만). 값은 소켓으로 절대 안 보낸다 — 받는 화면은 누를 때 reveal 문으로 읽는다.

## 6. 검증 계획

- 표지 값 `PQSECRET-<rand>` 로 보낸 뒤 DB 전 표 grep(messages·audit_logs·notifications·push_logs·kb_chunks·번역 캐시) 0건 · 방송 수신 페이로드 0건 · 외부 AI get_chat_messages 0건 · 내보내기 ZIP 0건.
- 권한: 같은 방 직원 200 · 다른 워크스페이스 404 · 사적 방 비참여 멤버 403 · 고객 client_visible=0 → 403 / =1 → 200 · 내부 메모 비밀 → 고객 404 · 지운 값 410.
- 감사: reveal 1번 = 감사 1행(값 없음) · 열람 기록 화면 일치.
- 암호문 옮겨 붙이기(다른 메시지 행으로 value_enc 복사) → 안 풀림(AAD).
- 실브라우저 3폭: 안내창 → 비밀값으로 보내기 → 거품 → 보기·복사·다시 가림 · 고객 계정 화면.

## 7. Fable 이 정할 것

① **표 분리 vs messages 칸** — 초안은 새 표(위 까닭). 
② **누가 열 수 있나** — 초안: 메시지를 볼 수 있는 모든 사람(그 방 직원 전원, 대표·관리자 포함 — 대표·관리자가 고객·프로젝트 방을 읽는 지금 규칙 그대로) + 고객은 client_visible. «받는 사람 지정»(특정 멤버만) 은 v1 에 넣지 않음.
③ **고객도 비밀값을 보낼 수 있나** — 초안: 예(고객이 계정 정보를 넘겨주는 일이 실제로 많다). 고객이 보낸 값은 그 방 직원이 열 수 있고 고객 본인도 다시 열 수 있다.
④ **게스트 링크(무인증 손님 채팅)** — 초안: v1 제외. 게스트에게 비밀 메시지는 «앱에서만 볼 수 있는 비밀값» 으로 보이고 열 수 없음, 게스트는 보낼 수 없음.
⑤ **자동 지움(보관 기간)** — 초안: 기본 없음(보낸 사람이 지우기). 선택지: 보낼 때 «7일 뒤 지우기» 칸.
⑥ **열람 기록을 누가 보나** — 초안: 보낸 사람 + 대표·관리자.
⑦ 기존 문(수정·삭제·전달·인용) 처리 — 3절 초안.
⑧ 이 단계에 Fable 게이트: 설계 1 + 완료 검증 1(권한·암호화·새 문 표면).

---

## 8. [Fable] 설계 판정 — DESIGN-FIX (2026-12-17 · 재판정 불필요, 완료 검증 때 FIX 반영 확인)

**v1 넣음**: 보내기(안내창·«+»)·열기·값 지우기·열람 기록·직원↔고객 양방향·내부 메모 비밀. **뺌**: 게스트(보내기·열기)·받는 사람 지정·자동 만료·평문→비밀 변환·첨부·전달·외부 AI/Cue 쓰기·열기·업무 댓글/문서/메일.

결정: ① 새 표 `message_secrets` ② 열 수 있는 사람 = 그 메시지를 볼 수 있는 사람과 **정확히 같게** — `client_visible` 칸 **없앰**, 직원만 = 내부 메모(is_internal) ③ 고객도 보냄(본인 재열람·본인 값 지우기) ④ 게스트 v1 제외(표지는 내림) ⑤ 자동 지움 없음 · `expires_at` 칸 만들지 않음 ⑥ 열람 기록 = 직원인 보낸 사람 + 대표·관리자(고객이 보낸 값이어도 고객엔 목록 안 줌) ⑦ 수정=설명만 · 삭제=값도 같은 트랜잭션 · 전달 409 · 인용=설명만 ⑧ 설계 1 + 완료 검증 1.

FIX:
1. [차단] `middleware/security.js sqlInjectionProtection` 이 body 문자열을 검사·로그(50자) → secret 문의 `value` 는 검사·로그에서 빼기. 검증: `a' or '1` 값 → 200 · 로그 grep 0.
2. 만들기 한 트랜잭션(메시지 → 봉인(AAD 에 msg id) → 비밀 행) · 커밋 뒤 방송 · 실패하면 메시지도 롤백 · value 는 감사·오류 응답에 싣지 않음.
3. `client_visible` 빼기 · reveal = `canAccessConversation` + (고객이면) `isVisibleToClient(msg)` + `!is_deleted` · 고객이 들을 수 있는 방이면 창에 «고객 포함 / 직원만(내부 메모)» 필수 선택.
4. reveal·views·erase 는 사람 로그인만 — 대리 로그인 403 · 에이전트 자격 403 · 다른 워크스페이스 404 · 안내방(PLATFORM_CHANNEL) 보내기 막음 · 감사 `chat.secret_create/reveal/erase`(값 없음).
5. `meta.secret = { v:1, state:'active'|'erased' }` · 지우기·삭제 때 meta 병합 갱신 + `message:updated` · 지워짐/삭제 reveal 410.
6. 읽기 길 화이트리스트(meta 안 나감) — `secretPreview(msg, lang)` 한 벌: 알림 미리보기 · 목록 last_message_preview · 게스트 serializeMessage·guest_notify(`secret:true`) · MCP get_chat_messages · 내보내기 · 핀·검색·답장 인용.
7. Cue 자동 응답·supportRoom.afterMessageSoon·업무 자동 추출 건너뜀 · cue_context 엔 «[비밀값]» · 설명 번역은 허용.
8. 전달 판정(`services/messageForward.js`)에 meta.secret → 409 · 수정된 설명에 서버 `looksSecret` → 400.
9. 설명 칸 상시 경고 «설명에는 비밀값을 적지 마세요 — 모두에게 보입니다» · 화면·서버 `looksSecret(label)` 참이면 400 `label_looks_secret`.
10. 화면: 비밀 창 값은 입력 초안 저장에 안 넣음 · 안내창에서 왔으면 입력칸 원문 초안 즉시 지움 · 연 값은 컴포넌트 state 만, 30초·방 이동·탭 숨김 때 폐기 · reveal 응답 no-store·SW 캐시 제외.
11. `splitSecret` 새로 만들기(못 나누면 전체를 값으로).
12. 비밀 메시지에는 첨부 없음.
13. 검증 추가: PM2 로그·방송(:staff·emitConvWide)·게스트 API·푸시 본문 표지 grep 0 · 대리 로그인 403 · 내부 메모 비밀 고객 404·소켓 0 · 삭제 뒤 value_enc NULL · 방 하드 삭제 CASCADE · dataClassification 가드.

비차단: `value_enc` 는 `_enc` 접미사로 전역 차단됨 · 감사 `(action,target_id)` 인덱스 확인 · 창 문구 «이 방을 볼 수 있는 사람은 열 수 있고 기록이 남습니다» · 내부 메모 비밀 삭제가 직원 화면에 반영되는지(`message:deleted` 는 conv: 방만) 확인.
