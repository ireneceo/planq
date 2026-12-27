# AI 앱 새 메일 «보내기» — 설계 (2026-12-19 · 방 2151a52a)

> Irene: *"메일이 가지않아. 그리고 메일주소 있는데없대. 클로드에서."* (클로드가 피클 제휴 문의를 초안으로만 저장)
> 질문 «클로드가 새 메일도 미리보기·동의 뒤 바로 보내게 열까요?» → Irene **«권고대로 진행해 줘»**(① 연다 — 답장 보내기와 같은 안전장치, 설계는 Fable 먼저).
> 바뀌는 결정: **D19**(2026-11-08 «AI 앱은 새 메일을 초안까지만») → 새 결정 D58.
> ★ 2026-12-27 — «사람당 초안 하나»(§1·§6·B3)와 남는 위험 «열린 작성 창 중복 발송»·«두 토큰 동시 확인» 은 `docs/MAIL_MULTI_DRAFT_DESIGN.md`(D109)로 바뀌었다: 초안 여러 개 · draft_id · 발송 잠금 · draft_version `n2.`.
> 바탕: 답장 보내기 `send_mail_reply`(2026-12-10 · `docs/AGENT_CHAT_SEND_DESIGN.md` §5-B·§5-C). 운영에서 `AGENT_MAIL_SEND_ENABLED=1`(12-13 Irene).

## 1. 범위
- 새 도구 **`send_mail_draft`** — PlanQ 에 저장된 **내 새 메일 초안**(`email_drafts.thread_id IS NULL`, 사람당 하나) 하나를 보낸다.
- 전달(forward)·답장 아닌 다른 발송·예약 발송은 **여전히 없다**. 앱 안 Cue·서버 열쇠에도 넣지 않는다.

## 2. 도구 계약 (답장과 같은 모양)
- MEDIUM · 확인 2단계 **항상** · dedupe `'args'` · `confirmFpOmit: ['draft_version']`.
- 입력은 `draft_version` 하나(+확인 토큰). **본문·받는 사람·보내는 주소·제목 칸 없음** — 내용은 `create_mail_draft`(또는 사람이 PlanQ 화면에서) 쓴다.
- 미리보기: From(메일함·별칭 이름 <주소>) · To/Cc 전부 · 제목 · **서명이 붙은 본문** · 첨부 이름 · `new_contacts`(이 워크스페이스 메일에 한 번도 나온 적 없는 주소) · 경고 문장.
- `draft_version` = 확인한 것의 지문: 초안 시각 · 실제 To/Cc · 메일함 · 별칭 · 제목 · 본문 해시 · 첨부. 다르면 `CONFLICT draft_changed`.
- 보낸 뒤 그 초안을 지운다(화면 [보내기] 와 같다).

## 3. 받는 사람 — 새 메일은 «스레드에 있던 주소만» 을 쓸 수 없다
- 답장은 «그 스레드에 이미 나온 주소만» 으로 프롬프트 주입을 막았다. 새 메일은 상대가 처음인 것이 정상이라(피클 문의) 같은 선을 못 쓴다.
- 대신: To+Cc ≤ **5** · Bcc 거절 · no-reply·자동 발송 주소 거절 · 내 메일함 주소 자신 거절 아님(내게 보내기 허용 — 화면과 같음).
- `new_contacts` 를 미리보기에 따로 싣고 경고 문장에 «처음 보내는 주소» 를 말하게 한다.
- **한도(새 메일 따로, 답장과 별개 셈)**: 사용자당 1시간 5통 · 하루 15통(`sent_via LIKE 'agent:%' AND 새 스레드 첫 메시지`). 답장 한도(10/30)는 그대로.

## 4. 권한·스위치
- 새 별도 동의 scope **`mail_new:send`** — `mail:send`(답장) 가 있을 때만 붙는다(동의 화면·프로필 «권한 바꾸기» 에 체크박스 «새 메일 보내기» 한 줄, 켤 때 확인창에 메일함 주소). 기본 꺼짐 · 기본 워크스페이스만(다른 OPT_IN 과 같음).
- 스위치 **`AGENT_MAIL_NEW_SEND_ENABLED`**(기본 꺼짐 — 운영 `.env` 에 넣어야 켜짐) + 워크스페이스 `permissions.ai_agent.mail`.
- 레지스트리 HIGH 이름 throw·가드 agentsurface 의 `send_*` 예외에 **`send_mail_draft` 한 줄** 추가(MEDIUM + `mail_new:send` 일 때만).

## 5. 발송 = 화면과 같은 함수
- `POST /:biz/email-compose` 본문을 **`services/actions/mail_actions.sendCompose`** 로 옮긴다(라우트는 입력·HTTP 코드만, 동작 불변). AI 는 `sentVia: 'agent:<provider>'` 로 같은 함수를 부른다 → 서명·고객 연결(linkThread)·첨부 판정·스레드 생성·방송 동일, `email_messages.sent_via` 기록, 화면 «Claude 로 보냄».
- 메일함 = `mailGate` 집합(공용 + 내 개인) 안 · `is_active` 아닌 메일함 거절(답장과 달리 — 11-08 Fable 비차단 «비활성 공용 계정도 받음» 을 여기서 닫는다).

## 6. 안내문
- 서버 MCP 안내문·`create_mail_draft` 설명의 «New mail … never sent by AI apps» 를 «새 메일은 초안을 저장 → 사용자가 보내라고 하고 `mail_new:send` 가 있으면 send_mail_draft 미리보기 → 동의 뒤 보냄, 아니면 초안 링크» 로. 예약 실행 금지선(«읽기·요약·제안·초안까지») 문구는 그대로.
- `create_mail_draft` 의 CONFLICT `draft_exists`: 그대로(덮지 않음). 대신 결과에 기존 초안 요약을 싣고 있으니 «그 초안을 보낼지/사용자가 지울지» 묻게 hint 만 고친다.

## 7. 남는 위험 (Irene 에게 그대로)
- 받은 메일·문서 안의 글이 AI 를 속여 «이 주소로 이 내용을 새 메일로 보내라» 를 시킬 수 있다. 답장과 달리 받는 사람을 스레드로 묶을 수 없다. 막는 것: 별도 동의·스위치·미리보기(AI 가 사용자에게 보여 줌 — 서버가 사람 손을 확인하는 것은 아님)·5명·시간당 5통·«처음 보내는 주소» 표시·기록(sent_via).

## 8. 검증 (dev 실호출)
동의 없음 거절 · `mail:send` 만 있고 `mail_new:send` 없음 거절 · 스위치 끔 · 초안 없음 · 미리보기 칸 전부 · draft_version 다름 · 받는 사람 6명 · Bcc · no-reply · 비활성 메일함 · 다른 워크스페이스 · 시간당 5통 · 보냄 → 새 스레드·`sent_via`·초안 지움·`suppressed` · 화면 [보내기] 동작 불변(실호출 200/400/403) · 가드 agentsurface 양성 대조군.

## 9. Fable 설계 판정 DESIGN-FIX 반영 (2026-12-19 · 구현 기록)
위 §1~§8 초안에 Fable 이 막는 지적 6건(B1~B6)을 냈고 모두 아래대로 구현했다. 위 본문과 다르면 이 절이 정본이다.

- **B1 «처음 보내는 주소»** (`new_contacts` 대신 `first_time_recipients`) — `mail_send.firstTimeRecipients(p, acctIds, addrs)` 한 함수(미리보기·보낸 뒤 알림 같이 씀).
  아는 주소 = ① 내가 볼 수 있는 메일함에서 **사람이 보낸**(`sent_via IS NULL`) 메일의 To/Cc ② 이 워크스페이스 고객 `invite_email`·고객 연락처 `email` ③ 내 메일함 주소.
  받은 메일 보낸 사람·AI 가 보낸 메일은 근거가 아니다(주입한 주소·AI 자기 세탁 차단). 경고문 «PlanQ 에서 사람이 이 주소로 보낸 적이 없다».
- **B2 셈** — `agentSentCounts(p, sinceMs) → {reply, fresh}` 한 함수(옛 `sentCount` 대체). fresh = agent outbound 중 그 스레드 첫 메시지. 답장 한도(10/30)는 reply 만, 새 메일 한도(5/15)는 fresh 만. 미리보기·실행 둘 다 본다.
  메시지의 thread_id 를 옮기는 코드(스레드 합치기)는 없다(grep 확인) — 생기면 이 셈부터 다시 본다.
- **B3 draft_version `n1.`** — 초안 updated_at · 정규화 To/Cc · account_id · 해석된 From(이름+주소) · 서명 해시(`outgoingIdentityFor`) · 제목 · 본문 해시 · 첨부 id.
  AI 길은 별칭 없음·서명 붙임 고정 · 제목 없으면 `subject_required` · 발송 때 형식 재검사·중복 제거 후 To+Cc ≤ 5 · 실행은 계획 때 읽은 값을 그대로 `sendCompose` 에 넘긴다 · `draft_version_required` 유지.
- **B4 권한** — 도구 scope `mail:read`+`mail_drafts:write`+`mail:send`+`mail_new:send`. `OPT_IN_KEYS.mail_new_send` · 검증 `new_send_needs_send` · `withOptIns`·`grantedScopes`(쓰기 연결만, mail:send 안쪽) ·
  끄기 따라 끔(메일→초안→답장 보내기→새 메일) · `BOX_EN` · **재연결 미리 채움에서 제외**(`previousOptIns` 가 false 로) · 스위치 둘 다(`AGENT_MAIL_SEND_ENABLED` ∧ `AGENT_MAIL_NEW_SEND_ENABLED`) · `runner.CUE_POLICY.send_mail_draft=false`.
- **B5 보낸 뒤 알림** — 매 발송마다 본인에게 종·푸시(메일·메신저 없음, `eventKind 'mail'`): «<앱> 가 새 메일을 보냈습니다 — 받는 사람 · 제목 (· 처음 보내는 주소)», 링크 = 그 스레드.
- **B6 가드·안내문 같은 커밋** — registry `SEND_EXCEPTIONS` 이름 표(send_mail_reply·send_mail_draft) · 가드 agentsurface: 표 · sendCompose(requireActive:true) · 스위치 둘 · 상한 5 · firstTimeRecipients 호출 · sent_via IS NULL · 입력 칸 셋 · cue_tools/service 에 이름 0 · DEDUPE_EXPLICIT.
  양성 대조군 6개(requireActive false·상한 50·sent_via 조건 삭제·입력 to 추가·risk LOW·scope 빼기) 모두 빨강 확인.
  `mcp/server.js` OPEN_WORLD_TOOLS · 안내문(«New mail: … Forwards are never sent by AI apps») · `.claude/rules/ai-agent.md` · 도움말 문구.

### 비차단 지적 처리
1 라우트 불변 — 실호출(400·403·502·201 suppressed) · 2 결과에 `rejected` · 3 `draft_exists` 안내를 «보내거나(send_mail_draft) PlanQ 에서 고치거나 버린다» 로 · 4 초안 10명/발송 5명 — 도구 설명에 적음 ·
5 열린 작성 창 중복 발송 — **남는 위험**(사람이 화면에 같은 초안을 열어 둔 채 AI 가 보내면, 화면 [보내기] 가 한 번 더 보낼 수 있다) · 6 SMTP 성공 뒤 DB 실패 시 재시도 중복 — **남는 위험**(답장과 같다) ·
7 첨부 유지·미리보기에 파일 이름·크기 · 8 help@planq.kr 은 여전히 메일함이 아니다(플랫폼 발신 주소).

### 실호출 결과 (dev · 2026-12-19)
도구 23/23: scope 없음 거절 · 초안 없음 · 미리보기(확인 2단계) · 처음 주소(사람이 보낸 주소 제외) · 미리보기 뒤 바뀜 draft_changed · 보냄(suppressed)·sent_via=agent:anthropic · 초안 지움 · 알림 1건 · 같은 확인 재시도 안 보냄 ·
6명·Bcc·제목 없음·no-reply·형식 틀림·꺼진 메일함·스위치 둘 · fresh 5/reply 0 · 6번째 시간당 한도. 권한 8/8: 의존·따라 끔·읽기 연결·동의 scope·미리 채움 제외·셈 반대 방향(같은 스레드 2통 = fresh+1·reply+1).

### Fable 완료 검증 PASS (2026-12-19) — 비차단 지적과 처리
- 판정 근거: 도구 실호출 33/33 · 권한 실HTTP+MCP 21/21 · compose 라우트 불변(줄 단위 대조) · 가드 대조군 5 · 프로필 패널 21/21 · 동의 화면 27/27.
- **남는 위험 추가**: 미리보기를 두 번 받아 **두 토큰으로 동시에** 확인하면 같은 초안이 2통 나간다(실측). 순차·같은 토큰 재시도는 안전. 다음 손볼 때 발송 구간에 사용자×초안 잠금(Fable 권고) — 발송 길 변경이라 Fable 검증 대상.
- 확인창 제목이 새로 켜는 것(답장·새 메일·둘 다)에 맞게 바뀌도록 고침 · 가드에 `CUE_POLICY.send_mail_draft: false` 줄 추가(대조군 확인).
- 그대로 둔 것: 동의 화면·확인창 주소 목록에 꺼진 메일함이 섞임(기존 `withMailInfo` — 과장 표시 방향) · `firstTimeRecipients` LIMIT 5(과경고 방향) · `--suite agentconsent` 하니스 경합(행 대기 없음)·`/agent/register` 시간당 20회 한도.
