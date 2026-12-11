# 단체 서명 — 서명자 명단 칸 · 한꺼번에 넣기 · 링크로 누구나 서명 (2026-12-11 설계, Fable)

> Irene ①: *"서명을 단체로 할 경우 모두 서명 받기, 아니면 지정이 아닌 익명 서명을 받는 경우 기능을 간단히 추가할 수 있어? 편하게."*
> Irene ②(권고를 듣고): *"편집을 편하고 제대로된 ui로 해야 하는게 중요한데"*
> 선행: `SIGNATURE_FIELD_DESIGN.md` · `SIGNATURE_ITEMS_DESIGN.md §9` · `SIGN_VIEW_OTP_DESIGN.md` · `SURVEY_DESIGN.md`. 이 문서는 넓히기만 한다.

## 0. 해석 판정 · 지금 상태(코드 실측)

**해석은 맞다.** 불편의 핵심은 «서명자 1명 = 문서 안 칸 1개» 다. 덧붙일 것 하나 — «편집» 은 서명 요청 창뿐 아니라 **문서 편집기**도 가리킬 수 있으므로, 명단 칸은 두 곳(요청 창 1단계 · 편집기 [서명 항목 ▾])에서 똑같이 넣는다.

| 항목 | 지금 | 앵커 |
|---|---|---|
| 서명자 ↔ 칸 | slot 1개 = 서명자 1명. `injectSignatures` 의 `bySlot` 이 slot 당 1행만 든다(같은 slot 둘이면 뒤엣것만, 나머지는 문서 끝 영역) | `services/signedDocument.js` |
| 보내기 조건 | 서명자 전원의 slot 에 sign 칸 ≥1(`signature_fields_required`) · 한 번에 ≤10명(요청당, 회차 누계는 안 셈) | `signatureItems.planRequiredItems` · `routes/signatures.js:117` |
| 2단계 | 칸마다 사람 1명(멤버 고르기 / 고객·멤버 검색 또는 직접 입력) | `PostSignatureModal.tsx`(797줄 — 800 문턱) · `SignSlotThemInput.tsx` |
| 칸 번호 글자 | `CIRCLED` ①~⑩ | `SignatureSpotsStep.tsx` |
| 메일 한도 | 서명 요청·재알림에 사용자별 한도 없음 | `routes/signatures.js` |
| 진행표 | 행마다 ⋯ 메뉴(재발송·취소). 일괄 재알림 없음 | `SignatureProgressSection.tsx`(788줄) |
| 서명 이미지 | 그리기 ≤200KB · 올리기 ≤7MB(base64) | `signatureItems.readItemImages` |

## 1. 결정 요약

1. **«서명자 명단» 칸** — 문서에 칸 **하나**를 넣으면 그 칸이 N명으로 자란다. 서명본에는 표(번호·이름·서명·서명일)로 그려진다. 1:1 칸(계약서 보내는 쪽·받는 쪽)은 **그대로** 두고 한 문서에 섞을 수 있다(대표 서명 1칸 + 직원 명단 1칸). 명단 칸은 문서당 1개.
2. **한꺼번에 넣기** — 2단계 명단 카드에서 붙여넣기 · 멤버/고객 여러 명 고르기 · «멤버 전원».
3. **단계 수는 그대로 3단계**(서명 자리 › 서명할 사람 › 보내기). 새 단계·새 창 없음.
4. **상한** — 한 회차 살아 있는 서명 행 ≤30(요청당이 아니라 **회차 누계**). 보내는 사람 하루 서명 메일 ≤200 · 워크스페이스 ≤500.
5. **링크로 누구나 서명**은 2차 — 명단 칸에 붙는 스위치. 열린 페이지는 **쓰기만**(본문 없음), 이름+이메일을 넣으면 그 주소로 **기존 개인 서명 링크**가 간다(이메일 소유 증명 = 링크 수신 + 인증번호, 서명 흐름 새로 안 만듦).
6. **완전 익명**은 서명이 아니다 → 설문으로 안내(2차 스위치 아래 한 줄).
7. **1차는 DB 변경 없음.** 2차만 표 1개 + 칸 1개.

## 2. 화면 (와이어)

### 2-1. 1단계 «서명 자리» — `SignatureSpotsStep`
```
(자리가 없을 때)  이 문서에는 서명 자리가 없어 보낼 수 없어요.
  [+ 문서 끝에 서명 자리 추가]          ← 지금 것(보내는 쪽·받는 쪽 2칸)
  [+ 여러 명 서명자 명단 넣기]          ← 새 버튼. 문서 끝에 명단 칸 1개
  [편집에서 직접 넣기]

(자리가 있을 때)
 ① 보내는 쪽 · 대표         사인 ✓ 서명일 ✓
 ② 서명자 명단              여러 명이 이 칸에 서명해요. 사람은 다음 단계에서 넣어요.   [빼기]
 + 서명자 명단 추가 (명단 칸이 아직 없을 때만 보이는 글자 버튼)
```
- 편집기 `[서명 항목 ▾]` 메뉴에 «서명자 명단» 한 줄(같은 노드·같은 속성). 편집 화면 표시: 점선 상자 «② 서명자 명단 — 보낼 때 정한 사람 수만큼 줄이 생겨요».
- 명단 칸에는 서명일·이름 칸을 따로 만들지 않는다(표 안에 있다). 손자리 찾기(`findManualSignatureSpots`)는 명단을 만들지 않는다.
- 번호 글자: `CIRCLED` 를 ⑳까지 늘리고 넘으면 `(21)`. 명단은 slot 1개라 사실상 안 넘는다.

### 2-2. 2단계 «서명할 사람» — 새 조각 `SignRosterInput.tsx`(PostSignatureModal 은 키우지 않는다)
```
① 보내는 쪽   [서명할 멤버 선택 ▾]                         ← 지금 그대로
② 서명자 명단                                              12명 / 최대 30명
   [멤버·고객 검색해 추가 ▾]   [멤버 전원 넣기]
   [이메일 붙여넣기 — 쉼표·줄바꿈·«이름 <메일>» 모두 돼요              ] [추가]
   ──────────────────────────────────────────────
   이디자    member1@…     앱에서 서명(메일 안 감)       ✕
   최고객    client@…      메일로 서명 링크              ✕
   (이름 없음) kim@snk.com  메일로 서명 링크   [이름]     ✕
   ⚠ 주소 형식이 틀려 넣지 못한 2개: abc@ · kim@@x
   ⓘ 이미 명단에 있는 주소 3개는 한 번만 넣었어요.
   [모두 지우기]
```
- 붙여넣기 해석: 구분 = 쉼표·세미콜론·줄바꿈·탭 · `이름 <a@b>` / `a@b 이름` / `a@b` · 소문자·중복 제거 · 엑셀 두 열(이름⇥메일) 복사도 됨. 틀린 것은 넣지 않고 그대로 보여 준다(조용히 버리지 않는다).
- 멤버를 **고르면** 앱 안 서명(party us · 메일 없음 · 알림) — 직원 전원 서약서가 메일 30통 없이 된다. 이메일로 적으면 메일(party them). 줄마다 방식이 글자로 보인다.
- 목록·검색은 기존 `contactOptions`·`memberOptions`·`PlanQSelect`·`signerInputs` 를 쓴다(새 입력 모양 없음). 다중 선택은 고를 때마다 줄에 더하고 선택 칸은 비운다.
- [다음] 비활성 + 이유: 명단 0명 · 30명 초과 · 1:1 칸 미지정.
- 폰(≤640): 줄 = 2줄(이름 / 주소·방식), 붙여넣기 칸 전폭·[추가] 아래, 버튼 하단 고정(지금 규칙). 태블릿·데스크탑: 한 줄. 명단은 창 안에서 스크롤하지 않고 10줄 뒤 «나머지 N명 보기».
- 확인 요청(kind confirm)의 받는 분 목록에도 같은 붙여넣기 조각을 쓴다(같은 컴포넌트, 서버 변화 없음).

### 2-3. 3단계 «보내기» — `SignRecipients`
```
이렇게 보냅니다
 ① 보내는 쪽 — 김오너 (앱에서 서명 — 메일 안 감)
 ② 서명자 명단 — 30명 · 메일 18명 · 앱에서 서명 12명
    메일 나가는 주소: kim@snk.com, shim@snk.com, … (18개 모두 · 6개 넘으면 «모두 보기»)
 오늘 보낼 수 있는 서명 메일 200통 중 18통을 써요.
```
외부 발송 확인 규칙 그대로 — 주소 전부를 볼 수 있어야 한다(접혀 있어도 펼치면 전부).

### 2-4. 서명하는 사람 화면(공개 `/sign/:token` · 앱 안 서명)
- 본문의 명단 표에는 **내 줄만** 보이고 아래 «외 29명 중 11명 서명». 다른 서명자의 이름·서명은 토큰 화면·토큰 PDF 에 싣지 않는다(서로 모르는 사람일 수 있다).
- 명단 서명은 **그리기만**(이미지 올리기 탭 없음) — 30명 × 7MB 가 서명본 PDF 에 들어가지 않게.

### 2-5. 진행표 — `SignatureProgressSection`(새 조각 `SignProgressBulk.tsx` 로 뺀다, 788줄)
```
서명 진행  12 / 30        [안 한 사람 18] [서명함 12] [거절 0]      [안 한 사람에게 다시 알리기] [+ 추가]
(기본 정렬: 안 한 사람 먼저 · 10줄 뒤 «나머지 20명 보기» · 행 ⋯ 메뉴는 그대로)
```
- 일괄 재알림: `ConfirmDialog` «아직 서명하지 않은 18명 중 메일로 받는 11명에게 다시 보냅니다: (주소 전부)». 24시간 안에 다시 알린 사람은 빼고 그 수를 적는다. 앱 서명 멤버는 알림으로.
- [+ 추가] = 요청 창을 2단계부터 열어 명단에 더 넣기(지금 `onAddMore` 그대로, 서버 멱등).

### 2-6. 문구 (qdocs 네임스페이스, ko / en)
| key | ko | en |
|---|---|---|
| sign.spots.addRoster | + 여러 명 서명자 명단 넣기 | + Add a signer list (many people) |
| sign.spots.rosterName | 서명자 명단 | Signer list |
| sign.spots.rosterHint | 여러 명이 이 칸에 서명해요. 사람은 다음 단계에서 넣어요. | Many people sign in this block. Add them in the next step. |
| editor.sigRosterEmpty | 서명자 명단 — 보낼 때 정한 사람 수만큼 줄이 생겨요 | Signer list — one row per signer is added when you send |
| sign.roster.count | {{n}}명 / 최대 {{max}}명 | {{n}} of {{max}} |
| sign.roster.pick | 멤버·고객 검색해 추가 | Search members and clients to add |
| sign.roster.allMembers | 멤버 전원 넣기 | Add all members |
| sign.roster.pastePh | 이메일 붙여넣기 — 쉼표·줄바꿈·«이름 <메일>» 모두 돼요 | Paste emails — commas, new lines, or "Name <email>" |
| sign.roster.add | 추가 | Add |
| sign.roster.inApp | 앱에서 서명(메일 안 감) | Signs in the app (no email) |
| sign.roster.byMail | 메일로 서명 링크 | Signing link by email |
| sign.roster.invalid | 주소 형식이 틀려 넣지 못한 {{n}}개: {{list}} | {{n}} not added — invalid address: {{list}} |
| sign.roster.dupes | 이미 명단에 있는 주소 {{n}}개는 한 번만 넣었어요. | {{n}} duplicate addresses were added only once. |
| sign.roster.clear | 모두 지우기 | Clear all |
| sign.roster.more | 나머지 {{n}}명 보기 | Show {{n}} more |
| sign.roster.needOne | 서명자 명단에 한 명 이상 넣어 주세요. | Add at least one person to the signer list. |
| sign.roster.tooMany | 한 번에 서명 받을 수 있는 사람은 {{max}}명까지예요. | You can collect up to {{max}} signatures per round. |
| sign.recipientsRoster | 서명자 명단 — {{n}}명 · 메일 {{mail}}명 · 앱에서 서명 {{app}}명 | Signer list — {{n}} people · {{mail}} by email · {{app}} in the app |
| sign.mailQuota | 오늘 보낼 수 있는 서명 메일 {{max}}통 중 {{n}}통을 써요. | Uses {{n}} of today's {{max}} signing emails. |
| sign.mailQuotaOver | 오늘 보낼 수 있는 서명 메일({{max}}통)을 넘어요. 내일 보내거나 사람을 줄여 주세요. | This exceeds today's signing email limit ({{max}}). Send tomorrow or remove some people. |
| signProgress.remindAll | 안 한 사람에게 다시 알리기 | Remind everyone who hasn't signed |
| signProgress.remindAllBody | 아직 서명하지 않은 {{n}}명 중 메일로 받는 {{mail}}명에게 다시 보냅니다: {{list}} | Resend to {{mail}} of the {{n}} people who haven't signed: {{list}} |
| signProgress.remindSkipped | 24시간 안에 이미 알린 {{n}}명은 빼요. | {{n}} people reminded in the last 24 hours are skipped. |
| signProgress.filterPending / Signed / Rejected | 안 한 사람 {{n}} / 서명함 {{n}} / 거절 {{n}} | Not signed {{n}} / Signed {{n}} / Declined {{n}} |
| publicSign.rosterOthers | 외 {{total}}명 중 {{signed}}명 서명 | {{signed}} of {{total}} others have signed |
| publicSign.rosterDrawOnly | 명단 서명은 직접 그려 주세요. | Please draw your signature for this list. |
| 서버(LABELS ko/en) | 서명자 명단 · 번호 · 이름 · 서명 · 서명일 · 서명 전 | Signer list · No. · Name · Signature · Date · Not signed |

## 3. 데이터·서버 (1차 — DB 변경 없음)

### 3-1. 문서 노드
`signatureField`(item sign)에 속성 **`group`**(`data-group="1"`) 하나. 새 노드 아님 — `nodeToHtml`·docx·`extractText`·`GUARDED_NODES` 변화 없음(`nodeToHtml` 이 `data-group` 을 내보내는 한 줄만). 읽는 공식은 `utils/signatureFields.ts`(화면)·`signatureItems.signatureItemsBySlot`(서버) 두 곳에 `group` 을 더한다.
- 옛 번들이 이 문서를 편집·저장하면 `group` 이 떨어져 보통 칸이 된다 → 조용히 틀리지 않게 **서버가 막는다**(3-2 ③). 요청이 살아 있는 동안은 문서가 잠겨 있어 못 고친다.

### 3-2. `POST /api/posts/:id/signatures` (판정은 `signatureItems.planRequiredItems` 한 곳)
① 명단 칸(slot 이 group)의 서명자는 여러 명 허용. `required_items = { sign:1, date:false, name:false, roster:true, …meta }`.
② 명단 칸이 있으면 그 slot 서명자 ≥1.
③ **명단이 아닌 slot 에 서명자 2명 이상이면 400 `signature_slot_taken`**(지금은 조용히 문서 끝 영역으로 간다).
④ 상한: `signRoundWhere` 로 센 살아 있는 행 + 이번에 새로 만들 행 ≤ **30** → 400 `too_many_signers`(요청당 10 검사를 이것으로 바꾼다. 확인 요청도 같은 30).
⑤ 하루 메일 한도: 이번에 메일이 나갈 them 행 수 n. `EmailLog`(initiated_by=나 · 서명 요청/재알림 템플릿 · 최근 24시간) + n > **200** 또는 워크스페이스 합 + n > **500** → 429 `signature_mail_daily_limit`(남은 수 동봉). 트랜잭션 **전에** 본다. 판정 함수 `services/signatureMailQuota.js` 한 곳(재알림·일괄 재알림·2차 참여 메일이 같이 쓴다). `GET /api/posts/:id/signature-scope` 응답에 `mail_quota:{max,used}` 를 실어 3단계가 미리 보여 준다.
⑥ 나머지(멱등 재발송·고정본·공개 범위 바닥·view_otp 강제·감사·알림)는 그대로. 메일 발송 루프는 지금처럼 커밋 뒤 순차(30통 — 응답이 길어지면 응답 먼저, 발송은 뒤에서; 실패는 지금처럼 감사 `signatureMailFailureAudit`).

### 3-3. 서명 받기 — `signatureItems.readItemImages`
`required_items.roster` 면 `mode:'image'` 거절(400 `roster_draw_only`) · 그리기 ≤200KB 그대로. 공개 서명·앱 안 서명 두 라우트가 이 함수 한 벌이라 한 곳만 고친다.

### 3-4. 일괄 재알림 — `POST /api/posts/:id/signatures/remind-all`
`canManageRows` · 현재 회차 them ∧ sent/viewed ∧ `last_reminder_at` 24시간 지남 · 3-2 ⑤ 한도 · 행마다 기존 재알림과 같은 메일·감사(`signature.reminder`) · 응답 `{sent, skipped_recent, in_app}`. us 행은 `notifyUsSigners`. `perUserLimiter` 분당 2.

### 3-5. 서명본 조립 — `signedDocument.injectSignatures` 한 곳
- `bySlot` 을 slot → 행 배열로. 태그에 `data-group` 이 있으면 `rosterHtml(rows, L, opts)`:
  표 `pq-sig-roster` — 번호 · 이름(`signer_name` 없으면 이메일 **앞부분만 가린 것**) · 서명(이미지 높이 40px) · 서명일(`signDate`, 요청 때 고정한 표기). 서명 전 «서명 전», 거절 «서명 거절/수정 요청». 줄 순서 = id 순. `break-inside: avoid`(줄 단위).
- `opts.rosterViewer = <sr.id>` 면 그 줄만 + «외 N명 중 M명 서명»(그 줄에만 `data-slot` — 서명 화면의 «내 칸 강조» 가 그대로 잡는다).
  **토큰으로 여는 표면**(공개 GET·토큰 PDF·받은 서명 PDF)은 반드시 `rosterViewer` 를 준다. 멤버 화면·멤버 PDF·«파일로 저장»·문서 공유 링크는 전체 명단(이름·서명·날짜 — 이메일·IP 없음).
- 요청이 없을 때(미리보기) = 빈 상자 «서명자 명단».
- 명단 아닌 칸은 **바이트 단위로 지금과 같다**(대조군).
- 증명서 장(`certificateHtml`)은 이미 서명 행마다 한 줄이라 30줄이 그대로 나온다 — 변화 없음(멤버 PDF 에만).

### 3-6. 완료 판정
지금과 같다 — 회차의 모든 행이 signed. 30명 중 한 명이 안 하면 안 끝난다 → 진행표에서 그 행을 취소하면 끝난다(지금 동작). 청구 조건 초안·단계 진행·«파일로 저장» 변화 없음.

## 4. 2차 — «링크로 누구나 서명»

### 4-1. 켜는 곳
2단계 명단 카드 맨 아래:
```
☐ 명단에 없는 사람도 링크로 서명 받기
    정원 [30 ▾](최대 100)   마감 = 3단계 만료일
    ⓘ 링크를 받은 사람이 이름·이메일을 넣으면 그 주소로 서명 링크가 가요. 본문은 그 메일에서만 열려요.
    ⓘ 이름·이메일 없이 의견만 모으려면 서명이 아니라 설문을 쓰세요.  [설문 만들기]
```
보낸 뒤 진행표 머리에 «참여 링크 [복사] · 서명 7 / 정원 30 · 인증 대기 3 · [받기 마감]». 명단 0명 + 링크만도 된다.
켤 수 없으면 **비활성 + 이유**: 보안등급이 일반이 아님 · 청구 조건이 있는 문서 · 급여 계약서.

문구(ko / en): `sign.open.toggle` 명단에 없는 사람도 링크로 서명 받기 / Also let people outside the list sign via a link · `sign.open.capacity` 정원 / Capacity · `sign.open.how` 링크를 받은 사람이 이름·이메일을 넣으면 그 주소로 서명 링크가 가요. 본문은 그 메일에서만 열려요. / Anyone with the link enters a name and email and gets a personal signing link. The document opens only from that email. · `sign.open.anon` 이름·이메일 없이 의견만 모으려면 서명이 아니라 설문을 쓰세요. / To collect input without names or emails, use a survey instead. · `sign.open.offLevel` 내부·기밀 문서는 링크로 받을 수 없어요. / Internal and confidential documents can't use an open link. · `sign.open.offBilling` 청구 조건이 있는 문서는 지정한 사람에게만 받을 수 있어요. / Documents with billing terms can only be signed by named people. · `signProgress.openLink` 참여 링크 / Join link · `signProgress.openCount` 서명 {{signed}} / 정원 {{cap}} · 인증 대기 {{pending}} / Signed {{signed}} of {{cap}} · {{pending}} awaiting · `signProgress.openClose` 받기 마감 / Stop collecting · 공개 화면 `openSign.title` 서명 참여 / Join to sign · `openSign.submit` 서명 링크 받기 / Send me the signing link · `openSign.sent` 입력한 주소로 서명 링크를 보냈어요. 메일을 확인해 주세요. / We sent a signing link to that address. Check your inbox. · `openSign.closed` 마감된 서명이에요. / This signing is closed. · `openSign.full` 정원이 찼어요. / This signing is full.

### 4-2. DB (2차만)
- 표 `signature_open_links` — id · business_id · post_id · slot · token(64, UNIQUE) · capacity · expires_at · status(`open`/`closed`) · closed_reason(`manual`/`expired`/`full`/`round_closed`) · requester_user_id · view_otp · created_at/updated_at. 문서·회차당 open 1개.
- 칸 `signature_requests.open_link_id INT NULL`(+ index).
- `scripts/migrate-signature-open-link.js` — 멱등 · 배포 슬롯 **PM2 reload 앞**(모델이 칸을 SELECT). 모델 선언을 되돌리지 않는다(alter:true 가 DROP). 롤백 = 코드만(표·칸은 남아도 무해).
- 토큰은 `GET /api/posts/:id/signatures/open-link`(canEditPost)에서만 내린다. 다른 응답·소켓·감사에 싣지 않는다 → `health-check --category=secrets` 한 줄 추가.

### 4-3. 서버 표면 — 새 파일 `routes/signature_open.js`, 접두어 **`/api/sign-open`** (`/api/sign/:token` 과 겹치지 않게), 화면 `/sign-open/:token`
판정은 매 요청 **`services/signatureOpen.resolveOpenLink(token)` 한 함수**(설문 `resolveSurveyToken` 과 같은 틀): 토큰 모양·정확히 일치 · 링크 open · 미만료 · 문서 생존(휴지통 아님) · 워크스페이스 생존(`workspaceAliveParam`) · `!blocksExternalShare(post)`(보낸 뒤 등급을 올리면 닫힌다) · 회차가 살아 있음(superseded 아님) · 청구 조건 없음. 아니면 404(마감·정원만 410 — 비밀이 아니다).

| 문 | 하는 일 |
|---|---|
| `PUT /api/posts/:id/signatures/open-link` (멤버·`canEditPost`) | 켜기·정원·끄기. 조건: 고정본에 명단 칸 · 일반 등급 · 청구 조건 없음 · 급여 계약서 아님. 감사 `signature.open_link_on/off` |
| `GET /api/sign-open/:token` (무인증) | `{ title, sender, closes_at, state }` 만. **본문·명단·수·이메일 없음.** OG 도 제목·보낸 곳만 |
| `POST /api/sign-open/:token/join` (무인증) `{name, email}` | 그 이메일의 살아 있는 행이 없으면 행 생성(party them · slot · `open_link_id` · status sent · 고정본은 회차 기준 행에서 복사 · `required_items.roster` · view_otp = 링크 값) 후 **기존 서명 요청 메일**. 있으면 그 행 링크를 다시(행당 10분 1회 · 하루 3회). **응답은 늘 같은 `{ok:true}`**(명단에 있는지 드러나지 않게, 발송은 응답 뒤) |

- 서명은 **기존** `/sign/:token`(인증번호 → 그리기 → 동의). 새 서명 경로 없음. 증거(동의·IP·UA·해시)는 지금 것.
- 레이트리밋 — 주 키 = 토큰(`guestLimiter`): join 분당 10 · 하루 200 / GET 분당 120. 보조 IP: join 분당 5 · 시간당 30. 메일은 3-2 ⑤ 워크스페이스 한도에 같이 센다(넘으면 join 429 — 주소 폭탄의 천장).
- 정원: **서명한 사람 수**로 센다(가짜 주소가 자리를 못 잡게). 인증 대기 행은 정원+20 까지. 서명 순간 `/sign/:token/sign` 트랜잭션 안에서 `signatureOpen.assertCanSign(sr, t)`(링크 행 `FOR UPDATE` · open · 서명 수 < 정원, 아니면 409 `open_full`/410). 정원이 차면 자동 마감.
- 마감(`받기 마감`·만료 cron·정원·회차 닫기): 링크 closed + 인증 대기 행 → `canceled`(지금 상태값, 새 ENUM 없음) + 완료 후속(`afterSignatureChange`) 1회.
- **완료 판정 한 곳**: 링크가 open 인 동안은 «완료 아님». `signRoundWhere` 를 쓰는 7곳(`signedDocument`·`signedPdfSave`·`postPdf`·`contractBilling`·`projectStageEngine`·`posts.js`·`signature_public.js`)의 «다 서명했나» 를 `signedDocument.roundComplete()` 하나로 모으고 거기에 «open 링크 없음» 을 넣는다(각자 고치지 않는다).
- 명단 표·진행 수에는 링크로 온 사람 중 **서명한 줄만**. 인증 대기는 진행표에 «인증 대기 N명» 한 줄(펼치면 주소, 행 취소 가능).
- view_otp: 링크 행의 값이 참여 행에 그대로 간다. 열린 페이지에는 본문이 없으므로 «본문도 인증번호 뒤에» 와 충돌 없음. 등급을 올리면 링크는 닫히고 이미 만든 행은 `requiresViewOtp` 로 잠긴다(F3 그대로).
- 증명서 장에 «참여» 열(명단 / 링크) 추가.

## 5. 구현 단계

| 차 | 범위 | DB | Fable |
|---|---|---|---|
| **1차** | 명단 칸(노드 속성·1단계 버튼·편집기 메뉴) · `SignRosterInput`(붙여넣기·여러 명·멤버 전원) · 3단계 요약 · 서버 3-2~3-5 · 진행표 필터·일괄 재알림 · 상한 30 · 메일 한도 · ko/en | 없음 | 완료 검증 1회(서명본 조립·외부 발송 한도·생성 라우트) |
| **2차** | 4절 전부 | 표 1 + 칸 1 · 배포 슬롯 | 완료 검증 1회(무인증 새 쓰기 표면) |

1차만으로 Irene 의 «단체 서명·편한 편집» 이 끝난다. 2차는 1차 확인 뒤 같은 방에서 이어 한다(설계는 이 문서).

## 6. 검증 — 무엇을 증명할지

**1차**
1. 실호출(3003): 명단 칸 1개 문서에 30명(멤버 12·이메일 18) → 201 · 행 30 · us 12행 pending(메일 0)·them 18행 sent · `EmailLog` +18.
2. 경계: 31명 400 `too_many_signers` · 20명 보낸 뒤 11명 추가 400(회차 누계) · 명단 아닌 칸에 2명 400 `signature_slot_taken` · 명단 0명 400 · 같은 요청 재전송 = 행 수 불변(멱등).
3. 한도: 한도를 시험값으로 낮춰 429 `signature_mail_daily_limit` + 행 0개 생성(트랜잭션 전 판정) · 앱 서명 멤버만이면 한도와 무관하게 통과.
4. 서명: 명단 행 공개 서명에 `mode:'image'` → 400 `roster_draw_only` · 그리기 → signed · 앱 안 서명도 같은 결과.
5. 서명본: 멤버 `signed-html`·멤버 PDF(`pdftotext`)에 30줄·서명 이미지 수 = 서명한 수 · 증명서 30줄 · 토큰 GET·토큰 PDF 에는 **내 이름만**(다른 29명 이름 문자열 0건 — 응답 원문 검색) + «외 N명».
6. 대조군: 명단 없는 기존 문서(1:1 칸·서명 칸 2개·서명일·이름)의 서명본 HTML 이 변경 전과 **같은 바이트**(`--suite signature` 16검사 + 해시 대조) · 옛 번들이 `group` 을 떨어뜨린 문서로 여러 명 보내기 → 400(조용히 문서 끝 영역으로 안 감).
7. 일괄 재알림: 18명 중 24시간 안 알린 3명 빼고 15통 · 감사 15건 · 다시 누르면 0통 · 권한 없는 멤버 403.
8. 화면 3폭(폰·태블릿·데스크탑): 1단계 새 버튼 · 2단계 붙여넣기 40줄(틀린 것·중복 표시 · 30 초과 시 [다음] 비활성+이유) · «멤버 전원» · 3단계 주소 전부 펼침 · 진행표 30행 필터·«나머지 보기» · 공개 서명 화면 내 줄 강조(`elementFromPoint` 로 보이는지) · 영어 화면 한국어 0.
9. 가드: build(error TS 0) · guard-invariants(i18n·parity·god-file — 두 큰 파일 줄 수 안 늘었는지) · health-check · `--suite signature`·`sigfloor`·`tenant`.

**2차**
1. 무인증 GET 응답 원문에 본문·명단 이름·이메일·서명 수 없음 · 토큰이 다른 API 응답에 없음(secrets).
2. join: 새 주소 → 행 1 + 메일 1 · 같은 주소 재요청 → 행 불변·응답 동일 · 명단에 있는 주소 → 응답 동일(시간 차이도 — 발송은 응답 뒤) · 형식 틀린 주소 400.
3. 닫힘: 마감·등급 올림·문서 휴지통·워크스페이스 삭제·회차 닫기·청구 조건 추가 → join 404/410, 그 뒤 인증 대기 행의 서명 시도 410.
4. 정원 경쟁: 정원 1 에 두 행이 동시에 서명 → 1건만 signed(409 1건) · 정원 참 → 자동 마감 · 인증 대기 행 canceled.
5. 완료: 명단 전원 서명 + 링크 open → `roundComplete` false(단계 진행·파일 저장 안 열림 — 7곳 각각) → 마감 → true · 후속 1회만.
6. 레이트리밋: 토큰 키·IP 키 각각 429 · 워크스페이스 메일 한도 도달 시 join 429.
7. 켜기 거절: 내부·기밀 409 · 청구 조건 문서 409 · 급여 계약서 409 · 명단 칸 없는 문서 400 · 편집 권한 없는 멤버 403.
8. 화면 3폭: 스위치 비활성+이유 · 공개 참여 화면(입력→보냄 안내→마감·정원 상태) · 진행표 링크 줄.

## 7. 범위 밖
서명 순서 강제 · 명단 칸 2개 이상 · 명단 서명에 이미지(도장) 올리기 · CSV 파일 올리기(붙여넣기로 충분) · 공인인증 · 회차 고정본을 행마다 복사하지 않게 줄이기(30행 × 본문 — 지금 구조 그대로, 커지면 따로) · 완전 익명 서명(설문으로).

DESIGN: READY
