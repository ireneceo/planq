# 새 메일 초안 여러 개 — 설계 (2026-12-27 · 방 ce64e495)

> Irene 원문: «AI가 PlanQ로 메일을 못 보내는 문제» — ① 새 메일 초안을 여러 개. create_mail_draft 는 기존 초안이 있어도 항상 새 초안 + draft_id
> ② send_mail_draft 는 draft_id 로 고름. 미리보기 → 확인 토큰 → 발송은 그대로 ③ 사용자가 쓰던 초안은 AI 가 덮거나 지우지 않음
> ④ 메일함 화면에 초안 목록, AI 가 만든 초안에 표시.
> 확인 기준: 사용자 초안이 있는 상태에서 AI 가 생성 → 미리보기 → 발송 성공 · 그 뒤 사용자 초안 그대로.
> 바뀌는 것: `docs/AGENT_MAIL_NEW_SEND_DESIGN.md` 의 «사람당 하나». 받는 사람·한도·권한·스위치(D58)는 그대로.

## 0. 지금 사실
- `email_drafts` 에 유일 색인이 없다. «한 칸» 은 코드 약속(thread_id NULL 하나로 findOne/findOrCreate/destroy).
- **destroy(thread_id NULL) 은 NULL 행을 전부 지운다** — AI 발송 뒤(`mail_send.sendMailDraft`)·화면 발송 뒤·[지우고 새로 쓰기] 세 곳.
- 화면(MailPage): [+ 새 메일] = 그 하나를 복원. 1.5초 자동저장 PUT, 떠날 때 flush·pagehide keepalive. 보낸 뒤 DELETE. 늦은 PUT 이 보낸 초안을 되살린 전적(11-08).
- AI 링크는 `/mail?compose=1`. 옛 화면(열어 둔 탭·앱)은 배포 뒤에도 한동안 옛 길(`/email-drafts` thread_id 없음)을 부른다.
- 남는 위험 둘(§9 정본): 두 토큰 동시 확인 = 2통 · 사람이 같은 초안을 화면에 열어 둔 채 AI 가 보내면 화면이 한 번 더 보냄.
- 답장 초안(스레드당 하나)은 범위 밖. dev 행: 새 메일 초안 3, 답장 35.

## 1. DB — `email_drafts` 칸 추가(전부 NULL 허용, 백필 없음, 멱등 이관 · PM2 reload 앞)
- `created_via VARCHAR(20) NULL` — 'agent:<provider>'(email_messages.sent_via 와 같은 말). 사람 = NULL. 사람이 고쳐도 유지(누가 만들었나).
- `client_key VARCHAR(40) NULL` + 유일 색인(business_id,user_id,client_key) — 화면이 새 폼마다 uuid 를 만든다. 첫 저장이 겹쳐도(자동저장 + pagehide) 한 행.
- `sending_at DATETIME NULL` — 발송 잠금(§3).

## 2. 서버 — `services/mailDrafts` 한 벌 + 새 주소
- 모든 새 메일 초안 읽기·쓰기·지우기는 **id(또는 client_key) + business_id + user_id + thread_id NULL**.
- `GET /:biz/compose-drafts`(목록 최신순 100, 빈 것 제외) · `GET|PUT|DELETE /:biz/compose-drafts/:ref` (ref = 숫자 id 또는 `k-<uuid>`).
  PUT 은 key 면 upsert, id 면 있을 때만(없으면 404 `draft_gone` — 보낸 초안이 되살아나지 않는다), 발송 중이면 409.
- 옛 주소(thread_id 없는 `/email-drafts`)는 **옛 화면용**으로 남긴다: «가장 최근에 고친, 사람이 만든(created_via NULL) 새 메일 초안» 하나만 읽고·쓰고·지운다. NULL 전부 지우기는 없앤다.
- 한 사람 상한 100개 — 넘으면 AI 는 `too_many_drafts`, 화면은 저장 실패 안내.

## 3. 발송 잠금 — 초안 한 개는 한 번만 나간다
- `claimDraft(id)`: `UPDATE … SET sending_at=NOW() WHERE id AND 본인 AND sending_at IS NULL`(updated_at 은 안 바꿈) 1행이어야 진행. 실패 = `draft_already_sending`.
- AI: 계획·한도 확인 → claim → **claim 뒤 초안을 다시 읽어 지문 비교** → sendCompose → 성공이면 그 id 만 지움, 실패(SMTP 거절)면 sending_at 비움.
- 화면: `POST /email-compose` 가 `draft_ref` 를 받아 같은 잠금을 쓰고, 성공하면 서버가 그 행을 지운다. 이미 없으면(AI 가 보냈거나 다른 기기에서 지움) 409 → 화면이 «이미 보냈거나 지운 초안» 을 알리고, 다시 누르면 새 글로 보낸다. 한 번도 저장 안 된 폼은 잠금 없이 보낸다.
- 프로세스가 발송 중 죽어 sending_at 이 남으면: 자동으로 풀지 않으면 초안이 갇히고, 풀면 2통 위험. 안 = 15분 뒤 사람 화면에서만 다시 열림(목록에 «발송 확인 안 됨» 표시), AI 에는 계속 막힘.

## 4. AI 도구
- `create_mail_draft`: 항상 새 행. 결과 `draft_id`, url `/mail?compose=1&draft=<id>`. `draft_exists` 없앰. `create_mail_reply_draft` 는 그대로(스레드당 하나·CONFLICT) + created_via 기록.
- `send_mail_draft`: 입력에 `draft_id` 추가. 없으면 — 보낼 수 있는 새 메일 초안이 정확히 하나면 그것, 둘 이상이면 `VALIDATION_ERROR draft_id_required` + 후보(id·제목·받는 사람·시각·누가 만들었나). 도구 모양을 캐시한 기존 연결이 재연결 없이도 돌게 하려는 것.
- 확인 토큰 지문에는 draft_id 가 들어간다(confirmFpOmit 아님). draft_version `n2.` 지문에 draft_id 추가. 미리보기에 draft_id·누가 만들었나.
- Cue 승인(runner PINS)은 args.draft_id 로 계획 → 다른 초안이 생겨도 승인한 것만.
- 사람이 쓴 초안을 AI 가 보내는 것은 지금처럼 허용(D58) — 보낸 그 하나만 지워진다.

## 5. 화면
- 폴더 탭에 «임시저장» (보낸메일 다음, 개수). 고르면 목록 칸에 초안 줄(받는 사람·제목·한 줄·시각·[Claude 가 작성] 배지·지우기(확인)). 누르면 작성 폼이 그 초안으로 열린다.
- [+ 새 메일] = **빈 새 글**(옛 복원 대신). 임시저장이 있으면 폼 위에 «임시저장 N개 · 보기» 한 줄. «이 주소로 새 메일» 의 «남아 있다» 안내도 같은 줄로 합친다.
- `?compose=1&draft=<id>` = 그 초안. 없으면 «이미 보냈거나 지운 초안» 안내 + 빈 폼.
- 열어 둔 초안을 AI 가 보내면 다음 자동저장이 404 → 상태줄이 말하고 저장을 멈춘다.
- 답장 초안도 같은 목록에 넣을지는 Fable 판단(지금 안: 넣지 않음, 새 메일만).

## 6. 같이 고칠 곳
mcp/server.js 안내문 · registry 설명 · guard agentsurface(입력 칸 넷 · id 없이 지우기 금지 새 검사) · rules/ai-agent.md·qmail.md · DECISIONS(새 번호, D58 보완) · 도움말 · `scripts/cue-staging/*` · `scripts/e2e/canary-leave-save.js` · 배포 이관 슬롯.

## 7. Fable 설계 판정 — DESIGN: FIX (2026-12-27) · 위 본문과 다르면 이 절이 정본
- **B1 옛 주소 = 고정 한 칸** — `client_key='legacy'` 행만 읽고·쓰고·지운다(«최근 것» 이면 옛 화면이 다른 초안을 덮는다). `legacy` 는 서버 전용.
  이관이 (사업체,사람)마다 thread_id NULL 중 최신 1행에 legacy 를 단다(멱등).
- **B2 key 는 첫 저장 응답 전까지만** — 그 뒤 PUT·DELETE·draft_ref 는 숫자 id. draft_ref: id 인데 행 없음 = 409 `draft_gone` · 잠김 = 409 `draft_sending` ·
  key 인데 행 없음 = 저장 안 된 폼(잠금 없이) · key 행 있음 = 잠금. 화면은 보내기 전에 날아가는 PUT 을 기다리고, 보낸 뒤 DELETE 를 부르지 않는다. 색인 충돌은 다시 읽어 update.
- **B3 `mailDrafts.withSendLock` 한 함수(AI·화면)** — `{ok:false}`·지문 불일치 = 잠금 해제 · 예외(나갔는지 모름) = 잠금 유지 · 성공 = 그 id 만 삭제(1회 재시도, 실패면 잠금 유지). updated_at 불변, 시각은 DB NOW().
- **B4 상한 따로** — AI 가 만든 것 30(`too_many_drafts`) · 사람 것 100. 빈 행 제외.
- (a) 자동 해제·cron 없음. AI 는 `sending_at IS NULL` 만(`draft_send_unconfirmed`). 사람은 15분 뒤 열기·고치기·보내기·지우기 + «발송 확인 안 됨». 사람이 저장하면 잠금이 풀린다. 15분 안에는 사람도 409. (구현 때 10 → **15분**: 메일 서버 연결 2분 + 인사 30초 + 소켓 10분이 겹치면 10분을 넘겨 아직 나가는 중인 메일을 풀어 줄 수 있다)
- (b) `k-<uuid v4>` 형식만 · (c) B1 · (d) draft_id 생략은 비지 않은 것이 정확히 1개일 때만, 아니면 `draft_id_required`+후보 10. **draft_id 는 confirmFpOmit** — 묶는 것은 draft_version `n2`(draft_id 포함).
- (e) [+ 새 메일] = 빈 글 + «임시저장 N개 · 보기» · (f) 답장 초안은 목록에 넣지 않는다.
- 남는 위험: 옛 화면에 legacy 초안을 열어 둔 채 AI 가 그것을 보내면 옛 화면이 한 번 더 보낼 수 있다(새로고침 전까지) · 서로 다른 초안 둘을 동시에 확인하면 시간당 한도를 1통 넘을 수 있다.
