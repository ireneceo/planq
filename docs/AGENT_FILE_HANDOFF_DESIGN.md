# 외부 AI(Claude) 가 만든 파일을 PlanQ 에 넣기 + 채팅에 파일 붙이기 — 설계 판정

> [Fable] 2026-12-10 · kind: design · 구현은 Opus · 조사 시점 HEAD `513fd073c`
> Irene 원문(2026-12-10): *"이건 다 왜 안되는 거야?"* — Claude 가 한 답: ① 만든 PDF(10쪽·그림 위주)를 프로젝트 파일함에 못 넣었다 ② 채팅방에 못 올렸다.
> 상위 설계: `docs/AI_AGENT_INTEGRATION_DESIGN.md` §6~§9 · `docs/AGENT_CHAT_SEND_DESIGN.md` · 규칙 `.claude/rules/ai-agent.md`

## 0. 왜 안 됐나 — 그리고 판정

| # | 무엇 | 왜 안 됐나 | 판정 |
|---|---|---|---|
| 1 | Claude 가 만든 파일을 PlanQ 에 넣기 | `upload_file` 은 ChatGPT 가 주는 «첨부 주소» 만 받는다. Claude 연결(MCP)에는 파일 바이트를 넘기는 길이 없다. base64 로 글자에 실어 보내면 3MB PDF 가 100만 토큰이 넘어 못 쓴다(11-18 판정 그대로 — **base64 는 계속 두지 않는다**) | **연다 — «한 번 쓰는 올리기 주소»**(§1). Claude 가 자기 작업 공간에서 `curl` 로 파일을 직접 PlanQ 에 올린다 |
| 2 | 채팅에 파일 붙이기 | `post_chat_message` 가 글만 받는다 | **연다 — `file_ids`**(§2). 이미 PlanQ 에 있는 파일(방금 올린 것 포함)을 글에 붙인다 |
| 3 | 채팅 자체가 안 된 것 | Irene 연결이 채팅 권한(12-10 신설)보다 먼저 맺어졌다 → **다시 연결** 하면 된다(설계대로). 고객 대화방은 별도 체크 + 서버 스위치(운영 미배포) | 바꾸지 않는다 |
| 4 | 주소로 가져오기 · 서버가 PDF 만들기 · Drive 거쳐 넣기 | — | **안 한다**(§4) |

**정직하게 남기는 것 하나** — §1 은 «Claude 의 작업 공간이 planq.kr 로 나갈 수 있어야» 된다. claude.ai 의 코드 실행 공간은 기본값이 바깥 접속 제한이고,
사용자가 Claude 설정에서 planq.kr 을 허용해야 할 수 있다(**미실측** — 우리 서버에서 잴 수 없다). 서버 쪽은 dev 에서 전부 증명할 수 있지만
«Claude 에서 실제로 됐다» 는 Irene 이 한 번 해 봐야 안다. 막혀 있으면 도구가 «설정에서 planq.kr 허용» 안내 + 지금처럼 «PlanQ 에서 올리기» 링크로 떨어진다(§1.5).
보고에는 «서버 증명됨 · Claude 실사용 확인 못 함» 으로 쓴다.

## 1. 한 번 쓰는 올리기 주소

### 1.1 흐름
1. Claude 가 `create_upload_link`(붙일 곳·폴더·파일 이름) 을 부른다 → 서버가 **붙일 곳을 그 자리에서 판정**하고 1회용 열쇠를 준다.
2. Claude 가 작업 공간에서 `curl -sS -X POST -H "Authorization: Bearer pqu_…" -F "file=@기획서.pdf" https://planq.kr/agent/upload` 를 실행한다.
3. 서버가 열쇠를 태우고(1회) → 연결·권한·붙일 곳을 **다시 판정** → 받기 → 저장·붙이기(`storeAndAttach` — ChatGPT `upload_file` 과 같은 함수) → `file_id`·링크를 JSON 으로 답한다.
4. 채팅에도 올리려면 그 `file_id` 로 `post_chat_message(file_ids)` (§2).

### 1.2 도구 `create_upload_link`
| 항목 | 값 |
|---|---|
| 등급·scope | **LOW** · `files:write`(있던 scope — **재연결 불필요**) · `write:true` |
| dedupe | **`'state'`** + 입력에 `idempotency_key` **없음** — 부를 때마다 새 열쇠가 나와야 한다(10분 replay 가 «이미 태운 열쇠» 를 성공처럼 돌려주면 거짓). 가드 `DEDUPE_EXPLICIT.create_upload_link='state'` 에 이유와 함께 적는다(이름이 `create_` 라 규칙상 args 로 잡힌다) |
| 입력 | `file_name`(필수 · 확장자 포함 · ≤255) · `size_bytes?`(알면 — 요금제 한도를 미리 본다) · `folder_id?` · `attach_to?{kind: document\|task\|project, id}` — `upload_file` 과 같은 칸, `.strict()` |
| 판정(발급 때) | `assertMenu(qfile, write)` → 확장자 `driveImport.ALLOWED_EXT` → `resolveTarget(p, a, actor)`(공개 링크 폴더·공유 중 문서·못 보는 대상 거절 — 지금 함수 그대로) → `size_bytes` 가 오면 `plan.can('upload_file')` → 살아 있는 열쇠 수 한도 |
| 출력 | `upload{ method:'POST', url, header:'Authorization: Bearer pqu_…', field:'file', command(그대로 실행할 curl 한 줄 — 파일 경로만 `<LOCAL_FILE_PATH>`), expires_in_sec:900, single_use:true, max_bytes }` · `will_save_as{ name, folder, attached_to, visibility }` · `manual_upload_url`(사람이 올리는 화면 — task/document 는 기존 `uploadUrl`, project 는 `/projects/p/<id>?tab=docs`, 없으면 `/files`) · `note` |
| 등급이 LOW 인 이유 | `upload_file` 과 같다 — 새 파일이 사용자가 고른 자리에 들어가고, 공개 범위는 붙일 곳을 따른다. 아무에게도 보내지 않는다 |
| 누구에게 보이나 | 레지스트리 한 벌이라 ChatGPT 에도 보인다. 설명에 «바깥으로 HTTP 요청을 보낼 수 있는 AI 앱용(Claude 코드 실행 등). 못 보내면 부르지 말 것 — ChatGPT 는 사용자가 붙인 파일에 `upload_file`» 을 적는다. provider 분기를 새로 만들지 않는다 |
| 두지 않는 곳 | 앱 안 Cue(`cue_tools.js`) · 서버 열쇠(`SERVICE_TOOL_ARGS`) |

### 1.3 열쇠
- 32바이트 난수 base64url, 앞에 `pqu_`. **해시(sha256)만 저장** — `services/ephemeralStore` kind `agent_upload`(새 표 없음 · 두 프로세스가 같은 DB).
  ★ [구현 정정 2026-12-10 Opus] `ephemeral_tokens.kind` 는 ENUM 이라 `agent_upload`·`agent_upload_rate`(시간 한도 칸) 두 값을 모델과 `scripts/migrate-agent-oauth.js`(이미 배포 슬롯) 에 더했다 — «마이그레이션 없음» 은 틀렸다(dev 실측 `Data truncated for column 'kind'`). 연결 재판정 함수 이름은 `principalFromGrantRow`.
- 묶이는 것(payload): `grant` · `user` · `business`(그 호출이 해석한 워크스페이스) · `provider` · `args{file_name, folder_id, attach_to}` · `max_bytes`.
- 수명 15분 · **1회용**. 연결당 살아 있는 열쇠 5개·1시간 20개까지(`RATE_LIMITED`).
- **열쇠는 주소가 아니라 `Authorization` 헤더로 받는다.** 이유: ① 주소에 실으면 nginx 접근 기록·`[agent-req]` 한 줄 기록(경로를 찍는다)에 남는다 ② 헤더는 브라우저 폼이 못 붙이므로 다른 사이트가 사용자를 시켜 올리게 할 수 없다(쿠키를 안 쓰니 CSRF 표면 0). 주소는 고정 `/agent/upload`.
- 열쇠는 도구 응답에만 있다. 감사·멱등 저장소에 남지 않는다(dedupe `'state'` + 키 없음 = 결과를 기억하지 않는다 · `maskArgs` 는 입력만 본다). `console.log` 에 열쇠·헤더를 찍지 않는다.

### 1.4 받는 문 `POST /agent/upload` — **새 무인증(열쇠) 표면**
**어디에**: MCP 프로세스(`mcp/server.js`, :3005). 이유: nginx `location /agent/` 가 이미 있다(nginx 를 안 고쳐도 돈다) · `AGENT_ENABLED` 가 꺼지면 같이 404(`agentOn`) ·
`storeAndAttach` 가 이미 이 프로세스에서 돈다(실시간 신호 `global.__planqIo`) · 메인 백엔드의 공개 라우트 목록·마운트 순서를 건드리지 않는다.
본체는 새 파일 `dev-backend/mcp/upload_route.js`(server.js 는 마운트 한 줄 — `/agent/mcp` 보다 앞, `[agent-req]` 기록 미들웨어보다 뒤).

순서(위에서 아래로 — **몸통을 읽기 전에 판정을 끝낸다**):
1. `agentOn` · 스위치 `AGENT_UPLOAD_LINK_ENABLED`(기본 켜짐 — `0` 이면 이 문은 404, 도구는 `PERMISSION_DENIED upload_link_disabled` + `manual_upload_url`).
2. IP 한도 — 10분 30회(`express-rate-limit` + `ipKeyGenerator`, `trust proxy` 는 이미 1). 넘으면 429.
3. `Content-Length` 가 `max_bytes + 1MB` 를 넘으면 413 — **열쇠를 태우지 않는다**(Claude 가 줄여서 다시 보낼 수 있다). 헤더가 없으면(청크 전송) 통과시키고 multer 한도가 막는다.
4. 열쇠 찾기 — 없거나 만료면 **전부 같은 404 본문**(`{ok:false,error:{code:'NOT_FOUND',message:'upload_link_invalid'}}`). 있다/없다를 가르지 않는다.
5. **태우기** — `store.consume` 이 1 을 돌려줄 때만 계속(동시에 두 번 와도 하나만). 이 뒤의 실패는 열쇠를 되살리지 않는다 — 새 주소를 받게 한다.
6. 연결 다시 판정 — **새 함수 `grants.principalFromGrant(grantId, businessId)`**: `principalFromAccess` 의 JWT 검증 뒤 몸통(grant 생존·활성 · `canConnect` · 기본 워크스페이스 규칙)을 **떼어 같이 쓰고**(사본 금지), `resolveWorkspace` 로 그 워크스페이스가 아직 허용인지 본다. 서버 열쇠(service) 연결은 거절. `files:write` scope 가 아직 있는가 · `cfg.enabledFor`·`writeEnabledFor`. 하나라도 아니면 404(같은 본문).
   → 연결을 끊거나(Irene 이 «연결 해제») 멤버에서 빠지면 **이미 나간 열쇠도 그 순간 죽는다**. 열쇠를 따로 지울 필요가 없다.
7. 붙일 곳 다시 판정 — `assertMenu(qfile, write)` + `resolveTarget(p, payload.args, actor)`. 15분 사이 폴더에 공개 링크가 걸렸거나 업무를 못 보게 됐으면 여기서 거절(403/404 + 도구와 같은 오류 봉투 — 열쇠 주인에게는 이유를 말한다).
8. 받기 — multer `single('file')` · 디스크 임시 경로 `driveImport.uploadPathFor(businessId)` · `limits{ fileSize: max_bytes, files:1, fields:0 }`. `max_bytes` = `min(HARD_MAX_BYTES(100MB), 요금제 파일당 한도)`. 넘으면 413 + 임시 파일 삭제.
9. 이름·형식은 **발급 때 정한 것**만 쓴다(멀티파트의 파일 이름·mime 은 버린다). mime 은 확장자에서(`filePreview.effectiveMimeType`).
10. 앞머리 검사(작다 — 처음 8바이트): pdf=`%PDF-` · png · jpg · gif · docx/xlsx/pptx/hwpx/zip=`PK`. 어긋나면 422 `content_mismatch` + 삭제(오류 페이지를 .pdf 로 저장하는 사고를 막는다). 나머지 확장자는 건너뛴다.
11. `storeAndAttach(p, actor, tgt, temp, { name, mimeType, auditValue:{ source:'agent_upload_link', provider, grant_id } })` — 요금제 한도·저장 용량·dedup·붙이기·Drive 사본 전부 기존 함수. **`files_write.js` 에서 `resolveTarget`·`storeAndAttach` 를 export 만 한다(몸통 불변).**
12. 감사 `agent.upload_via_link`(`execute.js` 의 audit 과 같은 `acting_for` 모양 — 그 함수를 export 해 쓴다) — 성공·거절(6·7·8·10 단계) 모두. 계량은 없다(발급 도구가 1회 셌다).
13. 답 — `upload_file` 결과와 같은 모양 `{ ok:true, file{file_id,name,size_bytes,mime_type,visibility,url}, folder, attached_to, workspace }`. `Cache-Control: no-store`. CORS 헤더 없음.

`[agent-req]` 기록은 경로(`/agent/upload`)·상태·ms 만 남는다(지금 코드 그대로 — 본문이 JSON 이 아니라 rpc 칸은 비어 있다). **구현 뒤 pm2 로그에서 `pqu_` 0건을 grep 으로 잰다.**

nginx(권고 · 비차단): `scripts/nginx-agent.conf` 에 `location = /agent/upload { client_max_body_size 110m; proxy_request_buffering off; …같은 proxy 줄 }` 을 더한다 —
열쇠 없는 요청의 큰 몸통을 nginx 가 디스크에 다 받기 전에 앱이 끊는다. 없어도 돈다(dev 는 서버 한도 50M 라 그보다 큰 파일은 413 — dev 시험은 50MB 아래로). reload 는 sudo 라 다음 배포·점검 때.

### 1.5 못 나갈 때(Claude 작업 공간이 막힘)
도구 `note`·서버 안내문에 적는다: «요청이 네트워크·프록시 오류로 실패하면(호스트 불허 등) 올라간 것이 아니다. 사용자에게 ① Claude 설정 › 기능 › 코드 실행의 네트워크 허용에 planq.kr 을 넣으면 다음부터 된다 ② 지금은 `manual_upload_url` 에서 직접 올리면 된다 — 둘을 말할 것. **HTTP 답이 `ok:true` + `file.file_id` 일 때만 올렸다고 말할 것.**»

## 2. 채팅에 파일 붙이기 — `post_chat_message.file_ids`

| 항목 | 값 |
|---|---|
| 입력 | `file_ids?` — 정수 배열 · 최대 10. `content` 는 계속 필수(글 없이 파일만은 두지 않는다) |
| scope | 그대로 `chat:write` + 핸들러에서 `projects:read` 확인(`files_attach.assertFilesReadScope` — id 를 찍어 «쓰기로 읽기» 우회 금지, `create_task.file_ids` 와 같은 선) |
| 파일 판정 | `files_attach.loadFilesStrict`(같은 워크스페이스 · 휴지통 아님 · 본인이 볼 수 있음 `canUserSeeFile` · 하나라도 아니면 통째 거절) — `planPost` 안에서, **글을 만들기 전에** |
| 청중이 넓어지는 것 | **허용 + 확인**. 이미 항상 MEDIUM 2단계다. 미리보기에 `files[{file_id,name,visibility_now,security_level}]` 와 «이 방 사람 전원이 내려받을 수 있다» 를 싣는다. 사람이 화면에서 하는 것과 같은 일이고, 막으면 «방금 올린 프로젝트 파일을 그 프로젝트 방에 올리기» 만 남아 쓸모가 반이 된다 |
| 고객 방 | `chat_customer:write` + 스위치(기존 그대로) **그리고 보안등급 일반(general) 파일만** — 아니면 `PERMISSION_DENIED file_security_level_blocks_client`(고객이 볼 업무에 붙이기와 같은 선 · «기밀은 팀 밖 어디에도 안 나감»). 미리보기 `visible_to_customer` 경고에 파일 이름이 같이 보인다 |
| 내부 방 | 보안등급으로 막지 않는다(멤버에게 등급은 읽기 축이 아니다 — 화면과 같다). 미리보기에 등급을 보여 준다 |
| 실행 순서 | `planPost`(방·글·파일 전부 판정) → `postChatMessage`(글) → `attachExistingFiles`(파일) — 화면 순서(글 만들고 → 파일마다 link-existing)와 같다. 방송도 같다: `message:new` 뒤 파일마다 `message:attachment` |
| 글은 올라갔는데 붙이기 실패(경합) | 글은 남기고 `files_failed[{file_id,reason}]` + hint «다시 올리지 말 것 — 글은 올라갔고 파일만 빠졌다고 말하고 방 url 을 줄 것». 성공은 `attached_files[{file_id,name}]` |
| 멱등·한도 | 그대로(인자 지문에 `file_ids` 가 들어간다 · 사용자당 1시간 30건 / 고객 방 10건) |
| 감사 | 파일마다 `message.attach_existing`(기존 행동 이름) + `via: agent:<provider>` |

### 2.1 행동 계층 — `chat_actions.attachExistingFiles` (신설 · 화면과 한 벌)
`routes/message_attachments.js` `POST /:conversationId/:messageId/link-existing` 의 몸통을 옮긴다:
파일 찾기(`business_id` + `deleted_at null`) → `canUserSeeFile` → 경로 정규화 → `MessageAttachment.create` → 감사 → `att_trashed` 깃발 다시 맞춤 → 방송(`isVisibleToClient` 로 `conv:<id>` / `:staff`).
- 시그니처 `attachExistingFiles(actor, { conv, msg, fileIds, io, req, via, clientSafe })` → `{ ok, data:{ attached[], } }` / `fail('file_not_found', 404)`·`fail('forbidden', 403)`(보낸 사람 ≠ actor).
- 라우트는 입력 읽기·HTTP 코드만 남기고 이 함수를 `fileIds:[file_id]` 로 부른다. **화면 동작 불변**(응답 모양·상태 코드·방송 그대로 — 회귀로 잰다).
- `clientSafe:true`(AI 가 고객 방에 붙일 때만) 면 일반 밖 등급 거절. 화면 길은 지금처럼 안 본다 — **화면에서 직원이 기밀 파일을 고객 방에 붙일 수 있는 것은 별건**(지금도 그렇다. 사람 동작을 이 작업에서 조용히 바꾸지 않는다 → 보고에 한 줄, Irene 이 원하면 따로).
- `tools/chat.js` 는 모델을 직접 쓰지 않는다 — 가드 정규식을 `Message(Attachment)?\.(create|update|destroy)` 로 넓힌다.

## 3. 안내문·설명 고칠 곳 (영문 — AI 가 읽는 글)
- `mcp/server.js` `AGENT_INSTRUCTIONS` 파일 문단: «…a file the user attached in this ChatGPT conversation goes in with upload_file. **A file you created yourself (pdf, docx, images): if you can run a shell command with network access, call create_upload_link and POST the file with the returned command; say it is uploaded only when that HTTP response has ok:true and file.file_id. If the request cannot reach PlanQ, give manual_upload_url.** …» · 채팅 문단: «To share a PlanQ file in a chat room pass file_ids to post_chat_message; the preview lists the files — show them to the user.»
- `files_write.UPLOAD_HINT` · `files_attach.FILES_HINT` · `upload_file` 설명 · `create_text_file` 설명의 «만든 파일은 못 넘긴다» 문장 → «`create_upload_link` 를 쓸 것, 안 되면 upload_url».
- `post_chat_message` 설명 끝 «Text only … no files» → «Optionally attach up to 10 files already in PlanQ (file_ids)…».
- `config.SCOPE_ABILITIES['files:write'].en` + i18n `profile.aiApps.ability.files_write`(ko/en) 문구에 «AI 가 만든 파일 올리기» 를 더한다(`since` 는 그대로 — 재연결 안내가 뜨면 안 된다).
- 화면 글자는 그 한 줄뿐(ko/en). 새 화면 없음 · mock 없음.

## 4. 하지 않는 것
- **base64 입력** — 11-18 판정 유지(토큰·크기).
- **주소를 주면 서버가 받아 오기** — Claude 작업 공간 파일에는 공개 주소가 없고, 임의 주소 받기는 SSRF 표면이다.
- **서버가 PDF 를 만들어 주기**(Markdown→PDF) — 그림 위주 PDF 는 못 만든다. 새 렌더러는 요청 밖.
- **Google Drive 거쳐 넣기** — Drive 연결도 바이트를 못 받는 것은 같다.
- 글 없이 파일만 올리기 · 이미 올린 글에 파일 더 붙이기 · 채팅 첨부를 AI 가 읽기/내려받기 · 파일 삭제·공개 범위 바꾸기 — 화면에서.
- ChatGPT 전용 분기 — ChatGPT 는 `upload_file`(사용자가 붙인 파일) 그대로.

## 5. 같이 고칠 문서·가드
- `docs/AI_AGENT_INTEGRATION_DESIGN.md` §6.3·§7 표에 한 줄(«한 번 쓰는 올리기 주소 · 채팅 파일 붙이기 (2026-12-10)») + 11-18 «Q file 폴더» 줄의 «클로드는 바이트를 못 넘긴다» 옆에 «→ 12-10 `create_upload_link`».
- `.claude/rules/ai-agent.md` 에 박제 한 문단 · `docs/FABLE_GATE_QUEUE.md` 맨 위에 이 판정.
- `scripts/guard-invariants.js` agentsurface: ① `DEDUPE_EXPLICIT.create_upload_link='state'` ② `create_upload_link` 는 `files:write` + 입력에 `idempotency_key` 없음 ③ `mcp/upload_route.js` 에 `principalFromGrant(`·`resolveTarget(`·`consume(` 가 있다(셋 중 하나라도 빠지면 «열쇠만 맞으면 통과» 가 된다) ④ 같은 파일에 `File.create`·`MessageAttachment.create` 0(저장은 `storeAndAttach` 만) ⑤ `cue_tools.js`·`service.js` 에 이름 0 ⑥ chat.js 정규식 확대(§2.1). 가드를 고쳤으면 **양성 대조군**(조건을 되살려 빨강이 되는지)을 잰다.
- 운영 `.env` 변경 없음(스위치 기본 켜짐) · DB = ENUM 값 2개 추가(`migrate-agent-oauth.js`, 배포 슬롯에 이미 있음 — 구현 정정). 운영 반영 뒤 pm2 `planq-mcp` 재시작이 필요하다(배포 스크립트가 하는지 확인).

## 6. 구현 순서
1. `grants.principalFromGrant` — `principalFromAccess` 몸통을 떼어 같이 쓰기(동작 불변 — OAuth 왕복 스크립트로 회귀).
2. `files_write.js` — `resolveTarget`·`storeAndAttach` export · `createUploadLink` 핸들러(발급) · 문구.
3. `registry.js` — `create_upload_link` 등록 · `upload_file`/`create_text_file`/`post_chat_message` 설명 · `post_chat_message.file_ids`.
4. `mcp/upload_route.js` + `mcp/server.js` 마운트 · `execute.js` audit export.
5. `chat_actions.attachExistingFiles` + `routes/message_attachments.js` link-existing 을 그 함수로 · `tools/chat.js`(planPost·미리보기·실행).
6. 안내문·`SCOPE_ABILITIES`·i18n ko/en · 가드 · 설계서 표 · 규칙 박제 · `scripts/nginx-agent.conf` 블록(파일만 — reload 는 나중).
7. 검증(§7) → 이 변경은 **새 공개 표면**이라 완료 검증도 Fable 대상이다(`/fable-검증` 1회 — 묶어서).

## 7. 검증 — 실제 HTTP 로 증명할 것 (dev · 시험 워크스페이스 ws 6 · 왕복 스크립트는 커밋 안 함)
**올리기 주소 — 되는 것**
1. `create_upload_link`(attach_to project + 그 프로젝트 folder_id, `x.pdf`) → `curl -F file=@진짜.pdf`(수 MB) → 200 `ok:true` · DB `files` 행(project_id·folder_id·L2·uploader=연결한 사람) · 저장 용량 증가 · 화면 프로젝트 › 파일에 보임 · 감사 2행(`agent.create_upload_link`·`agent.upload_via_link`) + 파일 감사의 `source:'agent_upload_link'`.
2. attach_to task / document / 없음(워크스페이스 L3) 각 1회 — 붙었는지 재조회.
3. 다른 워크스페이스(`workspace_id`)로 발급 → 그 워크스페이스에 들어감(응답 `workspace`).

**올리기 주소 — 안 되는 것(전부 파일 0건·임시 파일 0개를 같이 잰다)**
4. 같은 열쇠 두 번째 → 404 · 동시에 두 번 → 하나만 200.
5. 16분 뒤(또는 DB 로 만료 시각 당김) → 404 · 없는 열쇠·헤더 없음·`?token=` 주소로 줌 → 같은 404 본문(바이트 대조).
6. 발급 뒤 **연결 해제** → 404 · 발급 뒤 멤버에서 빠짐 → 404 · `AGENT_WRITE_ENABLED=0` → 404 · `AGENT_UPLOAD_LINK_ENABLED=0` → 문 404 + 도구 거절.
7. 발급 뒤 폴더에 공개 링크를 검 → 403 `folder_shared_publicly` · 발급 뒤 업무를 나만 보기(남의 것)로 바꿈 → 404.
8. 한도 넘는 크기(Content-Length) → 413 이고 **열쇠는 살아 있다**(같은 열쇠로 작은 파일 → 200) · 청크 전송으로 한도 초과 → 413.
9. `x.pdf` 로 발급하고 HTML 을 보냄 → 422 · 발급 때 `x.exe` → `extension_not_allowed` · 멀티파트 파일 이름을 `evil.html` 로 → 저장 이름은 발급 때 이름.
10. 발급 때 판정: 못 보는 프로젝트 → NOT_FOUND · 읽기 전용 연결 → scope 거절 · 살아 있는 열쇠 6번째 → RATE_LIMITED · 서버 열쇠·앱 안 Cue 에서 → 없는 도구.
11. IP 31번째 → 429 · 브라우저 출처에서 `fetch`(Origin 헤더) → CORS 헤더 없음.
12. `pm2 logs planq-mcp`·`audit_logs`·`ephemeral_tokens` 에서 `pqu_` 원문 **0건**(해시만).
13. 같은 인자로 `create_upload_link` 두 번 → 서로 다른 열쇠 둘, 둘 다 쓸 수 있다(replay 아님).

**채팅 파일**
14. 내부 방: 미리보기에 파일 이름·범위 → 확인 → 글 1 + 첨부 n · 다른 멤버 화면(소켓)에서 새로고침 없이 첨부가 보이고 내려받아진다 · `message.attach_existing` 감사에 via.
15. 못 보는 파일(남의 L1)·휴지통 파일·다른 워크스페이스 파일·11개 → 통째 거절이고 **글도 안 올라간다**.
16. 고객 방(스위치 켬 + 별도 동의): 일반 파일 → 미리보기 `visible_to_customer` + 파일 → 올라가고 고객 계정으로 내려받아짐 · internal/confidential 파일 → 거절·글 0.
17. `projects:read` 없는 연결로 `file_ids` → scope 거절 · `file_ids` 없이 → 종전과 같은 결과(회귀).
18. 화면 회귀: Q talk 에서 «기존 파일 붙이기»(link-existing) — 응답 모양·방송·감사가 옮기기 전과 같다(옮기기 전 응답을 떠 두고 대조). 폰·태블릿·데스크탑에서 첨부가 **보이는지**.
19. 가드 전체 · `npm run build` · `health-check` · `--suite tenant` · OAuth 왕복 스크립트(1번 회귀).

**확인 못 하는 것(보고에 그대로)** — claude.ai 작업 공간에서 `curl` 이 planq.kr 에 닿는지. 운영 반영 뒤 Irene 이 Claude 에 «이 PDF 프로젝트 파일함에 넣어 줘» 를 한 번 시켜 봐야 안다. 안 닿으면 §1.5 안내가 나온다.

## 8. 비차단 메모
- 올리기 문의 앞머리 검사는 화면 업로드에는 없다(화면은 확장자만) — 화면까지 넓히는 것은 별건.
- 채팅 첨부를 AI 가 읽는 길(`get_chat_messages` 는 개수만)은 요청이 오면 따로.
- 운영에서 `agent.upload_via_link` 거절 사유 분포를 한 주 보고 한도(15분·5개·100MB)를 다시 본다.
