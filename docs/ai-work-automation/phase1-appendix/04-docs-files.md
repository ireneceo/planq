# 04 — 문서·공유/발송·전자서명·설문·보고서·파일·폴더·Drive·지식·견적서

> 읽기 전용 감사 · 2026-12-07 · [Opus] · dev DB(planq_dev_db) SELECT 만.
> 주의: dev 행 대부분은 e2e 시험(서버 IP 87.106.11.184)이 만든 것이다. «쌓이는가»(경로가 살아 있나)는 판정할 수 있지만 실사용 분포로 읽으면 안 된다.

## 1. 조사 범위

**본 파일**
- 라우트: `routes/posts.js`(공유·메일·채팅 카드·공개 열람·PDF) · `post_revisions/post_ai_edit/post_comments/post_editors/post_billing_terms.js` · `docs.js`(옛 Document) · `share.js` · `signatures.js`·`signature_public.js`·`signature_internal.js`·`signature_reject.js`·`signature_confirm.js`·`signature_round.js`·`signatures_sent.js` · `survey_public.js`·`survey_manage.js` · `reports.js`(목록만) · `files.js`·`file_trash.js`·`file_folders.js`·`folder_share.js`·`project_files.js`·`workspace_files.js`·`cloud.js` · `kb.js`(감사 지점만) · `cue_knowledge.js`(감사 지점만) · `task_attachments.js`
- 서비스: `actions/post_actions.js`(createPost·applyAiEdit·attachFiles 감사) · `postRevisions.js` · `signatureCore.js`·`signatureHooks.js`·`signatureRound.js` · `taskAttachmentLink.js` · `gdriveMirror.js` · `emailService.js`(deliverEmail·각 발송 함수 로그 인자) · `auditService.js` · `agent/execute.js`(외부 AI 감사) · `event_stream.js`(합쳐 읽는 원천) · `projectStageEngine.js`(견적 단계 판정)
- 모델/표: posts · post_revisions · post_attachments · post_comments · post_billing_terms · signature_requests · documents · document_shares · quotes · quote_items · bill_events · files · file_folders · task_attachments · survey_issues · survey_recipients · q_record_audits · reports · report_shares · kb_documents · gdrive_sync_logs · email_logs · audit_logs · task_output_kinds/_links · task_deliverable_versions · project_refs

**조사 못 한 범위**
- `kb.js`·`cue_knowledge.js` 를 줄 단위로 따라가지는 않았다(감사 action 이 쌓이는지만 DB 로 봄).
- `reports.js`·`report_generator.js`·`reportUnitCron.js` 생성 실패 경로 · `gdriveIngest/gdriveMirrorSync` 내부 분기 · `surveyIssue.js` 발송 내부 · `contentTrash/filePurge/fileRetention` cron 의 감사 위치(DB 상 `file.purge` user_id 가 다 채워져 있어 사람 삭제분만 보이는지 확인 못 함).
- 운영 DB 는 보지 않았다(지시대로).

## 2. 기능 목록

| 메뉴/화면 | 백엔드 |
|---|---|
| Q docs 문서(일반·표·설문·브리프) 만들기/수정/자동저장/버전/복사/후속문서/삭제·복구 | `/api/posts`(posts.js · post_actions) · `/api/posts/:id/revisions` |
| 문서 공유 링크·비밀번호·만료·회수 · 메일로 보내기 · 채팅방 카드 · 공개 열람/PDF | `POST/DELETE /api/posts/:id/share` · `/share/email` · `/share-to-chat` · `GET /api/posts/public/:token` |
| AI 고쳐쓰기 | `/api/posts/:id/ai-edit/apply` → `post_actions.applyAiEdit` |
| 댓글·공동편집자·청구 조건 | post_comments / post_editors / post_billing_terms |
| 전자서명·확인 요청(보내기·재알림·취소·회차 닫기 · 외부 열람·OTP·서명·거절·코멘트 · 내부 로그인 서명) | signatures*.js · signature_*.js |
| 서명 완료 → 파일 저장 / 청구서 초안 | `/save-signed-pdf`(signedPdfSave) · `contractBilling`(signatureHooks) |
| 설문(표 문서 응답받기, 회차 발송) | `/api/survey/:token`(무인증) · `/api/surveys`(회차·보내기) |
| 견적서 | **별도 기능 없음** — Q docs 문서의 `category` 가 `quote`/`견적서` 인 글. (옛 `quotes` 표·`documents` 표는 아래 참조) |
| 옛 Document(양식 문서) | `/api/docs/documents`(화면에서 라우팅 안 됨 — `dev-frontend/src/services/docs.ts:7` 주석) |
| 보고서(월간 자동·통합 보고서 공유) | `/api/reports` · reportUnitCron |
| Q file 파일 업로드·이동·범위·보안등급·이름·삭제·휴지통·복구·영구삭제·공유 링크 | `/api/files` · file_trash.js |
| 폴더 만들기·이름·삭제·순서·폴더 공유 | `/api/folders` |
| 업무 첨부(직접 올리기·기존 파일/문서 연결·삭제) | `/api/tasks/:id/attachments` · `/attachments/link` |
| Google Drive 연결·미러·파인더 변경 반영 | `/api/cloud` · gdriveMirror · gdriveMirrorSync |
| Q info(지식, KB) · Cue 지식 카드 | `/api/…/kb` · `/api/businesses/:id/cue-knowledge` |
| 외부 AI 앱(MCP)·Cue 의 문서/파일/지식 도구 | `services/agent/execute.js` + tools(docs_write·content 등) |

## 3. 이벤트 인벤토리

열 약어: **주체** = 사람/Cue/외부 AI/시스템 구분 가능? · **전후** = 변경 전후 값 · **연결** = 업무(T)/프로젝트(P)/고객(C)

### 3-A. 사례 A — 견적서 발송 흐름 (꼭 답할 것)

| 기능 | 행동/동작 | 필요 이벤트 | 상태 | 기록 위치 | 주체 | 전후 | 연결 | 자동화 활용 | 문제점 | 개선안 | 근거 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 견적서 | 견적서 «생성» | quote.created (+어느 업무 결과물인지) | **불완전** | `audit_logs post.create`(post_actions.js:28 `audit()`), `posts` 행 | 사람/Cue/외부 AI 는 new_value.via(`user`/`cue`/`agent:<provider>`)로 구분 | 생성값(title·category·project_id) | P 만(posts.project_id). **T 없음 · C 없음**(posts 에 task_id·client_id 칸이 없다) | 견적 단계 진척 · 신규 업무 발견 | 견적서는 별도 개체가 아니라 `category` 문자열 — dev 에 `quote` 7·`견적서` 9 두 표기가 섞임. «어느 업무의 결과물인가» 를 알 길이 없다 | posts 에 task 연결(또는 task_attachments.post_id 를 «산출물» 로 승격) + client 연결. category 정규화 | posts 컬럼 실측 · `SELECT category,…` → quote 7 / 견적서 9 |
| 견적서 | 수정(버전) | post.updated + revision | **정상(사람)/불완전(AI)** | `post_revisions`(source autosave/manual/restore, editor_user_id) · `audit post.update`(posts.js:1038, 자동저장은 감사 안 함) | revision 에는 AI 표시가 없다 — AI 고쳐쓰기·외부 AI update_document 도 `manual` + 지시한 사람 id | 감사엔 메타 전후(본문 제외), 본문 전후는 revision | P | 진행 근거 | 자동저장은 감사 0(버전만, 합쳐짐). revision 으로 «AI 가 고쳤다» 못 가름 | revision.source 에 `ai_edit`/`agent` 추가 | post_revisions: autosave 25·manual 119·restore 14, editor NULL 0 |
| 견적서 | 발행(draft→published) | quote.published | **정상** | `audit post.create`(승격 시점, posts.js:1016·1039) | 사람 | status | P | `projectStageEngine` 이 «published 견적 = 견적 완료» 로 본다 | **발행 ≠ 발송.** 고객에게 안 보내도 견적 단계가 끝난 것으로 판정 | 단계 판정 근거를 발송/열람/수락으로 | projectStageEngine.js:368-381 |
| 견적서 | 공유 링크 생성 | share.created | **정상** | `audit post.share_create`(posts.js:1507) — 토큰 없음, 잠금·만료만 | 사람(외부 AI 도구엔 공유 없음) | 새 값만 | 대상 post | 대기(고객 회신 대기 시작) | 회수는 `post.share_revoke` 있음 | — | 90일 354 / revoke 4 |
| 견적서 | 메일로 보내기(외부 발송) | share.email.sent / failed (받는 주소별) | **불완전** | `audit post.share_email`(posts.js:1633 — 받는 주소·성공 수) · `email_logs template=post_share` | 사람 | — | audit 는 post id 있음. **email_logs 행은 related_entity_id·business_id·initiated_by 모두 NULL**(emailService.js:573 이 안 넘김) | 발송 완료 근거 | 메일 원장에서 어느 문서·누가 보냈는지 못 찾음. 실패 사유(error_message)는 email_logs 에만 있고 audit 와 이어지지 않음 | sendPostShareEmail 에 businessId·postId·initiatedBy 전달 | email_logs post_share 7행 전부 NULL 3칸 |
| 견적서 | 채팅방 카드로 보내기 | share.chat | **정상(코드)/검증 필요(실행)** | `audit post.share_chat`(posts.js:1688) + 메시지 행 | 사람 | — | conversation_id·message_id | 발송 근거 | dev 90일 0건 — 실행 확인 못 함 | — | audit 0 |
| 견적서 | **고객 열람(공유 링크)** | doc.viewed(시각·횟수·첫 열람) | **미기록(시각)** | `posts.view_count += 1`(posts.js:1871)만 | 구분 불가 | — | — | 회신 대기→«읽음» 판단, 후속 연락 시점 | **열람 시각이 없다.** view_count 는 멤버 상세 열람(posts.js:380)과 같은 칸이라 고객이 봤는지조차 못 가름. 봇 필터 없음 | 공개 열람 첫/마지막 시각 칸(또는 이벤트 행), 봇 제외(옛 docs.js 처럼 `botUa`) | posts 에 viewed_at 칸 없음 |
| 견적서 | 수락/거절 | quote.accepted / rejected | **미기록(전용 흐름 없음)** | 대용: 서명 «확인 요청»(kind=confirm) → `signature.confirm`·`signature.reject` | 외부(user_id NULL) | 상태 | 서명 요청 → post id | 완료 근거 · 계약 단계로 | Q docs 견적서에 «수락» 버튼이 없다. 확인 요청을 써야만 남는다 — dev 견적서 16건 중 서명/확인 요청 1건 | 견적서용 수락 흐름 = 확인 요청을 기본 동선으로 | signature_requests JOIN: quote 0 · 견적서 1 |
| 견적서(옛) | `quotes`/`quote_items` 표 · `bill_events(entity_type='quote')` | — | **기록 불필요(죽은 표) — 단 정리 필요** | 쓰는 라우트 없음. `event_stream.js:124` 만 읽음 | — | — | quotes 는 client·project 칸이 있으나 0행 | — | 모델·표·이벤트 원장이 «있는 척». 자동화가 이 표를 보면 영원히 0 | 자동화 설계에서 제외 명시 or 삭제 | quotes 0 · quote_items 0 · bill_events quote 0 |
| 옛 Document | 생성·공유·열람·서명 | — | **불완전(사용 안 됨)** | `audit document.*` · documents.viewed_at(첫 열람만) · `document_shares.viewed_at` 은 갱신 코드 없음 | 사람 | — | documents 는 task_id·client_id·quote_id 칸이 있다(posts 엔 없다) | — | 화면에서 안 쓰는데 시험이 계속 만든다(document.create 90일 74) | 자동화 범위 밖으로 표시 | document_shares viewed 0/15 |

### 3-B. 전자서명

| 기능 | 행동 | 필요 이벤트 | 상태 | 기록 위치 | 주체 | 전후 | 연결 | 자동화 활용 | 문제점 | 개선안 | 근거 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 서명 | 요청 보내기 | signature.requested(서명자별) | **불완전** | `signature_requests` 행(요청자·서명자·만료·고정본 해시) · `audit signature.request`(signatures.js:280, target **Post**, 서명자 이메일 목록) | 사람 | 고정본 | post id → P(문서 경유). T·C 직접 없음 | 대기(서명 대기)·지연(만료 임박) | 메일 실패를 삼킨다 — `sendSignatureRequestEmail(...).catch(()=>null)`(signatures.js:241-250), 결과와 무관하게 행 status='sent' | 메일 결과를 행에 기록(email_log_id 칸) · 실패면 sent 로 두지 않기 | email_logs signature_request 4834행 전부 entity·biz·initiated_by NULL |
| 서명 | 재발송(같은 서명자) | signature.resent | **불완전** | 같은 행 `reminder_count+1`, `last_reminder_at` · 감사는 `signature.request` 로 또 남음 | 사람 | — | 〃 | 재촉 횟수 | 재발송과 첫 요청이 같은 action | — | signatures.js:191-205 |
| 서명 | 재알림 | signature.reminder | 정상 | `audit signature.reminder`(signatures.js:391) | 사람 | — | SignatureRequest id | 지연 대응 | — | — | 90일 107 |
| 서명 | 외부 열람 | signature.viewed | **불완전** | `signature_requests.viewed_at` + status sent→viewed(signature_public.js:34) | 외부 | — | 〃 | 회신 대기 판단 | **첫 열람만**, 감사 없음 · 봇/메일 스캐너 열람 필터 없음(옛 docs.js 엔 있음) | botUa 필터 · 마지막 열람 시각 | viewed_at 있는 행 47/258 |
| 서명 | 서명 완료(외부) | signature.signed | **정상** | 행(signed_at·IP·UA·consent·signed_content_hash) · `audit signature.sign`(signatures.js:636) | 외부(user_id NULL — 서명자 이메일은 행에) | 상태 | 〃 + `signatureHooks` → 프로젝트 단계·급여계약·청구서 초안 | **완료 근거로 바로 사용 가능** | — | — | 90일 207 |
| 서명 | 내부 로그인 서명 | signature.sign_internal | 정상 | `audit signature.sign_internal`(signature_internal.js:84) | 사람 | 상태 | 〃 | 〃 | — | — | 90일 374 |
| 서명 | 거절(수정 요청/거절) | signature.rejected | 정상 | 행 rejected_at·reason·rejected_kind · `audit signature.reject` | 외부 | 상태 | 〃 | 신규 업무 발견(수정 요청) | — | 거절(revise) → 업무 후보 생성 고려 | 90일 115 |
| 서명 | 확인/코멘트 | signature.confirmed / commented | 정상 | `audit signature.confirm`·`signature.comment` | 외부 | 상태 | 〃 | 수락 근거 | 사용이 적음(confirm 2) | — | |
| 서명 | 취소·회차 닫기 | canceled / superseded | 정상 | `signature.cancel` · `signature.round_closed`(signatureRound.js:53) | 사람 | — | 〃 | — | — | — | 89 / 17 |
| 서명 | 만료 | signature.expired | **불완전** | 누가 링크를 열 때만 status=expired 로 바꿈(signature_public.js:27-30) · cron 없음 · 감사 없음 | 시스템 | — | — | **지연 판단** | 아무도 안 열면 영원히 sent/viewed. 목록은 expires_at 으로 계산(signatures_sent.js:32) | 만료 판정을 술어 한 곳으로 · 만료 이벤트 남기기 | expired 3 |
| 서명 | 서명 링크 메일 요청 | signature.link_requested | 정상 | `audit`(signature_public.js:281, userId=요청자로 기록) | 외부인데 user_id=요청자 → **주체 혼동** | — | — | — | 외부 행동이 요청자 이름으로 남음 | userId NULL + 메타에 서명자 | 90일 95 |
| 서명 | OTP 메일 | otp.sent | 불완전 | email_logs signature_otp(엔티티 NULL) · 행 otp_sent_at | 외부 | — | — | — | 메일 원장 연결 없음 | — | 120행 전부 NULL |
| 서명 | 서명본 파일 저장 | file.ingest(source signed_pdf) | 정상 | `audit file.ingest` · files.source_key | 사람 | — | P(문서 프로젝트) | 계약 완료 산출물 | — | — | 90일 93 |

### 3-C. 문서 일반

| 기능 | 행동 | 필요 이벤트 | 상태 | 기록 위치 | 주체 | 전후 | 연결 | 자동화 | 문제점 | 개선안 | 근거 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 문서 | 생성(사람·Cue·외부 AI) | post.created | 정상(주체는 via) / **기록 오류 의심** | `audit post.create` | via 로 구분. 외부 AI 는 따로 `agent.create_document`(execute.js:34 — acting_for JSON) | 새 값 | P·대화방 | 신규 업무 산출물 | **post.create 199행 user_id NULL**(biz 5·6, 승격 경로 모양의 키, 문서는 이미 영구삭제) — 경로 확인 못 함 | 원인 조사 | 90일 4614 중 NULL 199 |
| 문서 | 자동저장 | revision(autosave) | 정상(감사는 의도적 제외) | post_revisions | 사람 | 본문 | — | 진행 신호(작성 중) | 합쳐짐 | — | |
| 문서 | 범위/보안등급/편집자/첨부/연결 | post.visibility_change·security_level_change·editors_update·attachment_add/remove·links | 정상 | posts.js 1128·1572 등 | 사람/외부 AI(attachment_add 의 via) | 전후 있음 | — | — | — | — | 797·38·448·99/64·11 |
| 문서 | 삭제·복구·영구삭제 | post.delete/restore/purge | 정상 | audit | purge 10/26 user_id NULL(=cron) | — | — | — | — | — | |
| 문서 | 복사·후속 문서 | post.duplicate · follow-up | 정상 | audit(posts.js:625·695) · parent_post_id | 사람 | — | 부모 문서 | 업무 흐름 잇기 | — | — | duplicate 102 |
| 문서 | 댓글 | post.comment_create/delete | 정상 | audit + post_comments | 사람 | — | post | 피드백 근거 | — | — | 79/13 |
| 문서 | 청구 조건 | post.billing_terms_* | 정상 | audit + post_billing_terms(client_id 있음) | 사람 | — | **C 는 여기만** | 계약→청구 | 청구 조건을 적은 문서만 고객이 이어진다 | — | 250/7 |
| 문서 | 멤버 열람 | (기록 불필요) | 기록 불필요 | view_count | — | — | — | — | 고객 열람과 같은 칸을 올려 고객 열람 신호를 오염 | 분리 | posts.js:380 |
| 외부 AI | 문서 도구 호출 | agent.<tool> | **불완전** | `audit agent.*`(execute.js:34) | new_value.acting_for(provider·grant) 로 구분 | args(긴 글은 길이) | **target_type 이 business/task_comment 로 섞임**(문서 결과인데 post 아닌 행 다수) | — | `acting_for_user_id` 칸은 이 영역 전체 0건 — 위임 정보는 JSON 안에만 | 결과 target 을 실제 개체로 · 칸 채우기 | agent.create_document: post 19·business 12·task_comment 4 |

### 3-D. 업무와 문서·파일 연결

| 기능 | 행동 | 필요 이벤트 | 상태 | 기록 위치 | 주체 | 연결 | 자동화 | 문제점 | 개선안 | 근거 |
|---|---|---|---|---|---|---|---|---|---|---|
| 업무 | 문서/파일을 업무에 연결 | task.attachment_link | 정상 | `audit task.attachment_link`(taskAttachmentLink.js:102, via) · task_attachments.post_id | 사람/AI(via) | T ✔ | **유일한 «업무↔문서» 연결** | 첨부일 뿐 «산출물/결과물» 뜻이 아님 | 결과물 지정 | 90일 38 · post_id 있는 행 2 |
| 업무 | 업무에 파일 **직접 올리기** | task.attachment_added | **미기록** | task_attachments 행만(task_attachments.js:197) — 감사·실시간 방송 없음 | uploaded_by | T ✔ | 진행 근거(작업물 올림) | 삭제(`task_attachment.delete`)는 감사가 있는데 추가는 없다 | 추가 감사 | 삭제 90일 71 / 추가 0 |
| 업무 | 산출물 종류(견적서 등) | output_kind 지정 | 정상(값) | task_output_kind_links | — | T | «견적서 만들 것» 선언 | 선언된 산출물과 실제 문서를 잇는 칸이 없다 | 산출물↔문서 연결 | links 0행 |
| 업무 | 결과물 회차 제출 | deliverable version | (업무 영역) | task_deliverable_versions.attachment_ids | — | T | 완료 근거 | 문서(post)를 담는 칸 없음 | — | 1행 |
| 프로젝트 연결 | project_refs | 정상 | project_refs | — | P | — | — | — | 24 |

### 3-E. 파일·폴더·Drive

| 기능 | 행동 | 필요 이벤트 | 상태 | 기록 위치 | 주체 | 전후 | 연결 | 자동화 | 문제점 | 개선안 | 근거 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 파일 | 업로드 | file.uploaded | 정상 | `audit file.upload`(files.js:947) · files.uploader_id | 사람(via 없음 — 외부 AI 는 `agent.upload_file` 따로) | 새 값 | P·C(files.client_id) — T 없음 | 진행 근거 | `via` 가 대부분 NULL | via 통일 | 90일 4295 |
| 파일 | **교체(새 판)** | file.replaced | **미기록(기능 없음)** | PlanQ 안 교체 기능 없음. Drive 에서 고친 것만 옛 판을 휴지통 행(deleted_via=gdrive_edit)으로 | 시스템(Drive) | 옛 판 보관 | — | — | 같은 파일의 새 판 = 새 업로드 → 둘을 잇는 키 없음 | — | gdrive_edit 1 |
| 파일 | 이동·범위·보안·메타 | file.move·visibility_change·security_level_change·meta_update | 정상 | audit | 사람 | 전후 | P | — | — | — | 421·180·41·5 |
| 파일 | 삭제(휴지통) | file.deleted | 정상/불완전 | `audit file.delete` · files.deleted_by·deleted_via | 사람 | — | — | — | 삭제된 4864행 중 deleted_via NULL 4862 · deleted_by NULL 1305(옛 행) — **어느 길로 지웠는지 행엔 거의 없음** | — | |
| 파일 | 복구·영구삭제·비우기 | restore/purge/trash_empty | 정상 | file_trash.js:143·178·211 | 사람 | 스냅숏 | — | — | 보존기간 자동 영구삭제 감사 위치 확인 못 함 | — | 106/2536 |
| 파일 | 공유 링크·폴더 공유 | file.share_*·file_folder.share_* | 정상 | audit | 사람 | — | — | — | 공개 다운로드·폴더 열람 기록 없음 | — | |
| 파일 | 공개 링크 다운로드/열람 | file.viewed | **미기록** | 없음 | — | — | — | 고객이 자료를 받았는지 | — | — | |
| 폴더 | 만들기·이름·삭제·순서 | file_folder.* | 정상(순서는 의도적 제외) | `logFolderAudit` | 사람/외부 AI(`agent.create_folder`) | 전후 | P | — | — | — | 1063·364·646 |
| Drive | 미러 올리기(PlanQ→Drive) | mirror.ok/failed | **불완전** | 성공만 files.gdrive_mirrored_at · 실패는 `console.warn`(gdriveMirror.js:196) | 시스템 | — | — | — | gdrive_sync_logs 에 planq_to_drive 방향 0행 | 실패 기록 | 90일 planq_to_drive 0 |
| Drive | 파인더 변경 반영(이름·휴지통·고침·건너뜀) | drive.* | 정상 | gdrive_sync_logs(drive_to_planq) · files.drive_sync_issue | 시스템 | detail JSON | file_id | — | skip 가 대부분(ingest_scope_missing 859·unknown_file 836) | — | |
| Drive | 연결·해제·감시 | cloud.* | 정상 | audit cloud.disconnect·watch_start/stop | 사람 | — | — | — | — | — | |

### 3-F. 설문·보고서·지식

| 기능 | 행동 | 필요 이벤트 | 상태 | 기록 위치 | 주체 | 연결 | 자동화 | 문제점 | 근거 |
|---|---|---|---|---|---|---|---|---|---|
| 설문 | 켜기/설정/끄기 | record.survey_* | 정상 | audit | 사람 | 표 문서 | — | — | 791·147·1 |
| 설문 | 회차 발송·재발송·회수 | survey.issue_send·resend·recipient_revoke | **정상** | audit + survey_recipients(sent_at·**email_log_id**·client_id) | 사람 | C ✔(5/16) | 회신 대기 | 이 영역에서 메일 원장과 제대로 이어진 유일한 발송 | email_logs survey_invite 15행 엔티티 채움 |
| 설문 | 외부 열람·응답 | opened/responded | 정상 | survey_recipients.opened_at·responded_at · q_record_audits row.survey | 외부 | 회차 | 완료 근거 | — | responded 8 |
| 보고서 | 월간 자동 생성 | report.generated / failed | 불완전 | reports 행(generated_by NULL=cron, status·error_message) · 감사 없음 | 시스템 | 워크스페이스 | — | failed 행 0 — 실패 경로 실측 불가 | monthly 134 |
| 보고서 | 통합 보고서 공유 | report_integrated.share/unshare · last_viewed_at | 정상 | audit + report_shares | 사람 | — | — | report_shares 0행 | |
| Q info | 만들기·수정·삭제·가져오기·보안·공유 | kb.* | 정상 | audit(kb.js) — via(user/agent:…/cue) | 구분 가능 | project_id·client_id(kb_documents) | 지식 근거 | — | create 520·update 223·delete 269 |
| Cue 지식 카드 | create/update/delete | cue_knowledge.* | 정상 | audit | 사람 | — | — | — | 35·6·7 |

## 4. dev DB 실측 요약

```sql
-- 이 영역 감사 action 분포(90일)
SELECT target_type, action, COUNT(*) n, MAX(created_at) latest, SUM(acting_for_user_id IS NOT NULL) acting
FROM audit_logs WHERE created_at>=NOW()-INTERVAL 90 DAY
 AND (target_type REGEXP 'post|doc|sign|survey|report|file|folder|drive|kb|quote|share|record|attach|knowledge'
   OR action REGEXP 'post|doc|sign|survey|report|file|folder|drive|kb|quote|share|record|attach|knowledge')
GROUP BY target_type, action;
```
주요 결과(최신 시각은 대부분 2026-12-06~07): post.create 4614 · post.update 1876 · post.delete 1346 · post.share_create 354 · post.share_email 3 · **post.share_chat 0** · signature.request 1405 · signature.sign 207 · sign_internal 374 · reject 115 · reminder 107 · cancel 89 · confirm 2 · file.upload 4295 · file.delete 2603 · file.purge 2536 · file.move 421 · file_folder.create 1063 · kb.document_create 520 · survey.issue_send 806 · task.attachment_link 38 · task_attachment.delete 71 · **acting_for_user_id 채워진 행 0**.

```sql
SELECT template, related_entity_type, COUNT(*), SUM(related_entity_id IS NULL), SUM(business_id IS NULL), SUM(initiated_by IS NULL)
FROM email_logs WHERE template IN ('post_share','signature_request','signature_otp','notify:signature','survey_invite','entity_share') GROUP BY 1,2;
```
post_share 7/7/7/7 · signature_request 4834/4834/4834/4834 · signature_otp 120 전부 NULL · entity_share(task·file·kb·event·invoice) 22 전부 NULL · notify:signature 989 엔티티 NULL · **survey_invite 15 — 0 NULL(정상)**. (dev 는 발송 정지라 status 전부 skipped)

```sql
SELECT status, COUNT(*), SUM(viewed_at IS NOT NULL), SUM(signed_at IS NOT NULL) FROM signature_requests GROUP BY status;
```
pending 16 · sent 26 · viewed 13 · signed 108 · rejected 7 · expired 3 · canceled 50 · confirmed 2 · superseded 26 (최신 2026-12-01).

```sql
SELECT p.category, COUNT(DISTINCT p.id), COUNT(DISTINCT sr.id) FROM posts p LEFT JOIN signature_requests sr
 ON sr.entity_type='post' AND sr.entity_id=p.id WHERE p.category IN ('quote','견적서','contract','계약서') GROUP BY 1;
```
quote 7/0 · 견적서 9/1 · contract 127/148 · 계약서 29/19.

기타: quotes 0 · quote_items 0 · bill_events(entity_type='quote') 0 · documents 26(최신 2026-12-01) · document_shares 15(viewed 0) · post_revisions autosave 25/manual 119/restore 14 · task_attachments 4행(post_id 2) · task_output_kind_links 0 · files 살아 있는 4539(project 72·client 14·Drive 미러 55) · 삭제된 files deleted_via NULL 4862/4864 · gdrive_sync_logs 90일 planq_to_drive 0 · survey_recipients 16(email_log_id 15) · reports monthly 134(generated_by NULL 132) · report_shares 0.

## 5. 결론

### 문제점 상위 5
1. **문서(견적서 포함)가 업무·고객과 이어지지 않는다** — posts 에 task_id·client_id 가 없다. 업무↔문서는 «첨부»(task_attachments.post_id, dev 2행)뿐이고, 업무 «산출물 종류(견적서)» 선언과 실제 문서를 잇는 칸이 없다. → «이 업무의 견적서가 발송됐다 = 완료 근거» 를 계산할 수 없다.
2. **고객 열람 시각이 안 남는다** — 공유 링크 열람은 `view_count+1` 뿐이고 멤버 열람과 같은 칸. 서명 요청만 viewed_at(첫 열람, 봇 필터 없음)이 있다.
3. **외부 발송의 성공/실패가 문서와 이어지지 않는다** — post_share·signature_request·OTP·entity_share 메일 로그가 엔티티·워크스페이스·보낸 사람 모두 NULL. 서명 요청은 메일 실패를 `.catch(()=>null)` 로 삼키고 행을 `sent` 로 둔다.
4. **견적서는 «기능» 이 아니라 category 글자**(`quote`/`견적서` 혼재)이고 수락 흐름이 없다. 프로젝트 단계 엔진은 «발행(published)» 을 견적 완료로 본다(발송·수락이 아님). 옛 quotes/bill_events(quote) 원장은 0행인 죽은 표.
5. **주체 기록이 갈라져 있다** — 외부 AI 위임 정보는 new_value JSON 안에만(acting_for_user_id 칸 0건), agent.* 행 target_type 이 business/task_comment 로 섞이고, 버전 표(post_revisions)는 AI 수정도 `manual`. 업무에 파일 직접 올리기는 감사가 없다(삭제만 있음). post.create 199행 user_id NULL(원인 미확인).

### 자동화에 바로 쓸 수 있는 데이터
- 서명 완료/거절/확인(`signature_requests` 상태·시각 + audit signature.*) — 계약·확인 완료 근거로 즉시 사용 가능, post id → project 연결.
- 설문 회차 발송·열람·응답(`survey_recipients` sent/opened/responded + email_log_id + client_id).
- 문서 생성·발행·공유 링크 생성·메일 발송(audit post.*: post id·성공 수·via).
- 파일 업로드·이동·삭제(audit file.*, project_id).
- Q info 생성·수정(audit kb.*, via).

### 추가 수집 필요 데이터
- 문서 ↔ 업무(결과물/산출물) 연결 키, 문서 ↔ 고객 키.
- 공개 링크 열람 이벤트(첫·마지막 시각, 봇 제외) — 문서·파일·폴더 공유.
- 메일 로그에 related_entity_id·business_id·initiated_by (post_share·signature_request·OTP·entity_share).
- 서명 요청 행에 메일 발송 결과(email_log_id) · 만료 이벤트.
- 견적 수락 이벤트(확인 요청을 견적서 기본 동선으로).
- 업무 직접 첨부 추가 감사 · Drive 미러 실패 기록 · revision.source 에 AI 구분.

### 개선 우선순위
| 우선 | 항목 | 난이도 | 위험 |
|---|---|---|---|
| 높 | 메일 로그 엔티티·워크스페이스·보낸 사람 채우기(emailService 발송 함수 인자 4곳) | 낮 | 낮(로그만) |
| 높 | 서명 요청 메일 실패를 행에 남기고 sent 로 두지 않기 | 낮~중 | 중(상태 의미 변경 — 화면 라벨 전수) |
| 높 | 문서 ↔ 업무/고객 연결 키 설계 | 중~높 | 높(DB 구조·권한·고객 노출 — Fable 설계 대상) |
| 중 | 공개 링크 열람 시각 기록(봇 필터) | 중 | 중(무인증 표면 쓰기 — 레이트리밋) |
| 중 | 견적 단계 판정을 발행→발송/수락으로 · category 정규화 | 중 | 중 |
| 중 | 업무 직접 첨부 추가 감사 · agent.* target 정리 · acting_for_user_id 채우기 | 낮 | 낮 |
| 낮 | 서명 만료 이벤트(cron 또는 판정 한 곳) · Drive 미러 실패 로그 · revision AI 구분 | 낮 | 낮 |
| 낮 | 죽은 quotes/quote_items/bill_events(quote)·옛 documents 를 자동화 범위 밖으로 명시 | 낮 | 낮 |

## 6. 검증 못 한 항목과 이유
- **post.create user_id NULL 199행** — 해당 문서가 이미 영구삭제돼 경로를 역추적 못 함(키 모양은 PUT 승격 경로). 검증 필요.
- **post.share_chat** — dev 90일 0건이라 실제 기록을 못 봄(코드만 확인).
- **실제 메일 발송 성공/실패** — dev 는 발송 정지(전부 skipped). 실패 행(error_message) 모양은 운영에서만 확인 가능.
- **보고서 생성 실패·KB/Cue 지식 상세 경로·보존기간 자동 영구삭제 감사 주체** — 시간 관계로 코드 끝까지 안 따라감(DB 분포만).
- **외부 AI 가 문서 수정 시 post_revisions 가 남는지** — post_actions 가 recordRevision(manual)을 부르는 것은 확인, dev 행과 대조는 안 함.
- 운영 데이터 분포 — 지시상 접속 안 함.
