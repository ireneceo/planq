---
paths:
  - "dev-backend/routes/files.js"
  - "dev-backend/routes/file_*.js"
  - "dev-backend/routes/personal_drive.js"
  - "dev-backend/routes/personal_vault.js"
  - "dev-backend/routes/task_attachments*.js"
  - "dev-backend/routes/message_attachments.js"
  - "dev-backend/services/file*"
  - "dev-backend/services/drive*"
  - "dev-backend/services/gdrive*"
  - "dev-backend/services/googleShortcut.js"
  - "dev-backend/services/imageResize.js"
  - "dev-backend/services/imageInline.js"
  - "dev-backend/services/filePreview.js"
  - "dev-backend/services/attachment*"
  - "dev-backend/services/storage*"
  - "dev-backend/services/upload*"
  - "dev-backend/services/taskAttachment*"
  - "dev-frontend/src/pages/QFile/**"
  - "dev-frontend/src/pages/QProject/**"
  - "dev-frontend/src/components/Common/Attachment*"
  - "dev-frontend/src/components/Common/AttachThumb*"
  - "dev-frontend/src/components/Common/FilePicker*"
  - "dev-frontend/src/components/Common/DriveImport*"
  - "dev-frontend/src/components/Common/DrivePick*"
  - "dev-frontend/src/hooks/useDrivePickWindow.ts"
  - "dev-frontend/src/components/Common/DownloadAll*"
  - "dev-frontend/src/pages/PersonalVault/**"
  - "scripts/ops-capacity-check.js"
  - "docs/FILE_SYSTEM_DESIGN.md"
---

<!-- CLAUDE.md 에서 옮긴 규칙 (2026-10-23). 이 경로의 파일을 읽거나 고칠 때 자동으로 실린다. 문장은 옮기기만 했다. -->
# 파일 저장·첨부·Q file 트리

## 파일 저장

- 경로: `/opt/planq/dev-backend/uploads/{business_id}/{yyyy-mm}/`
- 파일명: UUID로 변환 (원본 파일명은 DB에 저장)
- **파일당 용량 제한:** Free 10MB, Basic 30MB, Pro 50MB
- **플랜별 총 스토리지 쿼터:** Free 1GB / Basic 50GB / Pro 500GB (운영 기준)
- 허용 확장자 정본은 `services/uploadPolicy.js` **하나**(2026-12-29) — 채팅·업무 첨부 `ATTACHMENT_EXT`, Drive 가져오기·AI 앱 `IMPORT_EXT`(같은 목록에서 구글 바로가기만 뺌). 파일함·문서·메일 업로드(`routes/files.js`)는 형식 제한 없음. 다른 곳에 목록을 또 만들지 않는다. **두 번 누르면 실행되는 형식(exe·bat·js·apk 등)은 넣지 않는다** · 게스트 링크는 사진·PDF 만

### SHA-256 dedup
- 업로드 시 `content_hash` 계산 → 동일 해시 존재하면 물리 파일 1개만 보관, `ref_count` 증가
- 삭제는 소프트 삭제 (`deleted_at`) + `ref_count` 감소. 0 도달 시 물리 파일 제거
- 외부 클라우드(gdrive) 연동 시 dedup 비활성 (외부 정책 위임)

### 원격(Drive·S3) 원본을 지우는 문은 하나다 (2026-12-31)
- 업무에서 첨부를 떼면 Q file 의 Drive 원본까지 사라졌다(운영 유실 확인 — Drive 삭제는 휴지통을 안 거쳐 되돌릴 수 없다). 바이트를 지우는 새 자리는 `gdrive.deleteFile` 을 직접 부르지 않고
  `services/filePurge.deleteRemoteIfUnused(행)` 를 부른다 — 산 파일·휴지통에서 복구할 수 있는 파일·업무/채팅 첨부·문서 버전 기록이 있으면 남기고, **판정이 실패해도 남긴다**. 주체 행을 **먼저** 없앤 뒤 부른다.
- «같은 바이트» 조건은 `fileRefs.sameBytesWhere` 한 곳(원격은 external_id·file_path 둘 다). planq 행의 external_id 는 «들여온 출처» 라 바이트 열쇠가 아니다.
- 워크스페이스째 정리만 `wholeWorkspace` 로 참조를 무시한다. 회귀 `--suite drivemirror` «원격원본/…».

### 파일 시스템 문서
- **설계:** `docs/FILE_SYSTEM_DESIGN.md` (스키마·API·UI·외부 연동 전 10섹션)
- **운영 로드맵:** `docs/OPS_ROADMAP.md` (Stage 0~4 임계치, 자동 경보 스크립트)
- **OPS 체크:** `scripts/ops-capacity-check.js` (주 1회, 가입자·용량 집계 + Stage 전환 감지)
- **UI 컴포넌트:** `pages/QProject/DocsTab.tsx` — scope prop 으로 프로젝트/워크스페이스 재사용

---

## 파일 첨부는 **통합 컴포넌트 한 곳**에 넣는다 (2026-09-07 박제)

> Irene: *"파일첨부할 때 구글드라이브에서 가져와서 첨부하게 노션처럼도 기능 추가해 달라고 했는데
> 이것도 파일첨부 통합 컨포넌트에 다 추가 못해?"*

첨부 입력은 `components/Common/AttachmentField.tsx` **하나**다(`FilePicker` 도 이것을 감싼다).
새 공급원(드라이브·클립보드·URL 등)은 여기 한 곳에 넣는다 — 화면마다 붙이면 업무엔 있고 메일엔 없는
상태가 된다. 현재 붙어 있는 것: 로컬 업로드 · 워크스페이스 기존 파일/문서 검색 ·
**개인 Google Drive 가져오기**(`DriveImportSection`).

- **Drive 에서 들인 것은 곧 PlanQ 파일이다** — 결과가 `existingFileIds` 에 그대로 들어가므로
  호출부는 아무것도 안 바꿔도 된다. 미리보기·공유·보존이 자체 업로드와 완전히 같아진다.
- ★ **바뀔 예정(D159 · 2026-12-31)** — 골라 붙이기는 «원본 연결» 이 기본이 된다. 정본 `docs/DRIVE_LINK_DESIGN.md`. 아래 «바이트를 우리가 쥔다» 는 개발 2단계가 끝날 때까지의 지금 동작이고, 그 뒤로는 «지금 내용 보관» 에만 맞는다.
- **바이트를 우리가 쥔다.** `external_url`(Drive 링크)은 **연결한 구글 계정 본인에게만** 열린다
  (우리는 `permissions.create` 를 한 번도 부르지 않는다). 링크로 때우면 팀원에게는 안 열린다 —
  2026-09-03 에 공유 링크가 죽은 원인이 정확히 이것이다.
- **들이는 구현은 `services/driveImport.js` 하나다.** 워크스페이스 미러(`gdriveIngest`)와
  개인 첨부(`POST /me/drive/import`)가 같은 함수를 부른다. 베껴 두면 쿼터·dedup·감사 로그·
  실시간 브로드캐스트가 한쪽에만 남는다. 허용 확장자는 `uploadPolicy` 를 쓴다.
- **drive.file scope** — PlanQ 가 만들었거나 사용자가 PlanQ 로 연 파일만 보인다. "내 드라이브에 있는데
  여기 없다" 가 정상이므로 **화면이 그 이유를 말한다**(빈 목록에 안내 문구).

### 붙은 첨부를 **보여주는** 것도 한 벌이다 (2026-10-02)
> Irene: *"이미지 누르면 이미지가 열리는데 리스트 누르면 우측 팝업이 또 뜨네 … 다운로드 링크가 리스트에 있어야지 …
> 전체 다운로드 버튼도 … 이미지 전체로 보다가 닫으면 팝업이든 우측패널이든 없어져. 안돼."*

- 목록은 `components/Common/AttachmentList.tsx`(`layout="rows"|"chips"`) — 이미지는 썸네일·이름 **어디를 눌러도 이미지 보기**,
  문서는 문서 미리보기, 그 외는 `AttachmentPreviewDrawer`. **행마다 내려받기**, 둘 이상이면 **「전체 다운로드」**.
  말풍선처럼 모양이 다른 곳(채팅·메일)은 `DownloadAllButton` 만 가져다 쓴다. 고객에게는 그리지 않는다(라우트가 멤버 이상).
- 「전체 다운로드」는 새 API 없이 `POST /api/files/:biz/bulk-download`(`task-`·`chat-`·`direct-` id).
  ★ 이 라우트는 **항목마다 단건과 같은 술어**를 본다(canDownloadFile·canAccessConversation·canAccessTask) — 2026-10-02 전까지
  business_id 만 봐서 남의 L1·남의 대화방 첨부가 zip 으로 나갔다(음성 대조군으로 확인). 저장소는 `readAttachmentBody`(Drive 포함),
  항목 스트림은 PassThrough 로 감싼다(열린 뒤 터지는 스트림이 zip 을 영영 안 끝냈다).
- **위에 뜬 창(이미지 보기·모달)을 닫는 Esc 는 아래 패널을 닫지 않는다** — 공용 `useEscapeStack` 만 쓴다. 스택이 처리한 Esc 는
  `escapeConsumedByOverlay(e)` 가 참이 되므로, 창(window)에서 Esc 를 따로 듣는 화면은 **그 함수를 먼저 부른다**(QTaskPage 선례).
- 업무에 올리는 새 파일은 **업무 첨부 라우트로 직접** 올린다(`/api/tasks/:id/attachments`). `/api/files` 로 올려 연결하면
  «올린 사람 L1» 원본 등급으로 판정돼 담당자에게도 이미지가 404 다(운영 #444).

## Q file 의 좌측 트리·썸네일·분류 (2026-09-20 박제)

### 트리는 **한 벌**이다
Q file(`ProjectGroups`)과 프로젝트>파일(`FolderTree`)은 **같은 행**을 쓴다 —
`docs/TreeRow.tsx`(구조) + `docs/treeStyles.ts`(규격) + `docs/folderDrop.ts`(드롭).
> Irene: *"이런 건 고치면 양쪽 다 제대로 통일해. 왜 각각 고쳐?"*

- **정렬 계약**: 전체 · 프로젝트(기본 폴더) · 채팅 · 업무 · 회의 · 문서 · 메일이 **같은 왼쪽 기준**.
  들여쓰는 것은 **사람이 만든 폴더뿐**이다. 회귀 `--suite filetree`.
- **액션은 칸이 아니라 겹침**이다(absolute). 칸으로 두면 고정폭은 넘치고 auto 는 숫자 열을 민다.
  **겹치는 순간 숫자는 물러난다** — 안 그러면 세 자리 숫자 알약이 버튼 왼쪽으로 삐져나온다
  (2026-09-20 실측 22px. 파일 129개인 프로젝트에서만 보여 «왜 거기만?» 이 된다).
- **행 안 버튼은 32px**(폰 40). 공용 `OverflowMenu` 트리거는 36px 이라 30px 행에서 부푼다 —
  `FolderActions` 안에서만 눌러 담는다. ★ 분기 조건을 `(hover: none)` 으로 잡지 말 것:
  **헤드리스가 hover:none 으로 뜨고 CDP 로도 안 뒤집힌다** → 그 분기는 영원히 미측정이 된다. 폭으로 가른다.

### 출처는 **태그**다 — 합이 전체와 다른 것이 정상
한 파일이 채팅·업무 양쪽에 걸리면 **양쪽에서 다 센다**(2026-09-07 결정).
운영 실측: 직접 126 + 채팅 9 + 업무 6 + 문서 1 = **142**, 전체는 고유 파일 **133**.
차이 9 는 «채팅에 올렸고 파일로도 잡힌» 같은 파일이다. **합을 맞추려면 태그를 배타 폴더로
바꿔야 하고, 그것은 다른 결정이다.** 숫자를 손보기 전에 이 차이를 먼저 설명할 것.

### 메일 첨부는 **빼지 말고 분류한다**
빼면 어디에도 안 보여 «없어졌다» 가 되고, 그냥 섞으면 «쓸데없는 파일이 너무 많아» 가 된다.
→ **«메일» 칸**에 둔다. 단, 첨부를 **고르는** 화면(`routes/files.js` 목록)에서는 계속 뺀다 —
거기엔 출처 칸이 없어 수백~수천 건이 쏟아진다(dev 실측 2,660건). **두 곳이 다른 것은 의도**이고
그 이유가 코드에 적혀 있어야 한다.

### 썸네일 — 서버가 빠른 것과 **화면이 빠른 것**은 다르다
`?w=` 리사이즈가 **로컬 파일에만** 걸려 있었다. Drive 저장분은 원본이 통째로 나갔다 —
운영 실측 **7.9MB → 8.1MB 전송·첫 바이트 0.84초**(같은 크기 로컬은 23KB·0.04초),
이미지 371장 중 **154장이 Drive**. 목록 한 번이 수백 MB 였다.
- **스트림도 리사이즈+디스크 캐시**한다(`imageResize.resizeStreamAndServe`).
- ★ **캐시가 있으면 바이트를 가지러 가기 전에 끝낸다**(`serveCachedIfPresent`) —
  Drive 왕복 자체가 0.8~1.0초라 캐시가 있어도 다녀오면 그 시간이 그대로 대기다.
- 배포 후 실측 **32KB · 0.039초(250배 감소)**.
- 화면 쪽: 전부 `loading="lazy"` 면 **화면 안에 있어도 낮은 우선순위**로 받는다.
  첫 화면 몫만 `eager`+`fetchPriority=high`. 운영 nginx 가 **HTTP/1.1**(연결 6개)이라 더 크게 걸린다.

### `.gdoc` 은 문서가 아니라 **172바이트 링크**다
> Irene: *"오픈을 하면 No preview available. 내가 공유한 아이디가 같은 드라이브인데 왜 이래?"*

접근 권한 문제가 아니다. 맥/윈도우 드라이브 폴더에서 끌어온 `.gdoc` 은 본문이 아니라 JSON 링크다.
그 «링크 파일» 의 Drive 주소를 열면 Drive 가 172바이트 JSON 을 미리보기하려다 실패한다.
- `services/googleShortcut.js` 가 안의 문서 id 를 읽고 **주소는 우리가 조립한다** —
  파일 안의 `url` 을 그대로 쓰면 **꾸며 넣은 임의 사이트로 보내는 링크**가 된다(음성 대조군 필수).
- 여는 문은 **하나**다(`docs/useFileOpen.ts`) — 헤더 [새 탭에서 열기] 와 미리보기 영역 클릭이
  같은 함수를 쓴다. 따로 열면 «버튼은 문서로 가는데 영역은 Drive 로 간다» 가 된다.
- "다운로드 후 확인" 은 여기서 **거짓말**이다(내려받아도 172바이트 JSON 이다).
- **읽는 문은 셋이고 함수는 하나다** (2026-10-25) — 파일함 `/api/files/:biz/:id/shortcut` · 업무 첨부 `/api/tasks/attachments/:id/shortcut` · 채팅 첨부 `/api/message-attachments/:id/shortcut` 가 모두 `googleShortcut.readShortcutFrom`(권한은 각자 내려받기와 같은 술어). 화면은 `PreviewArea` 가 주소를 안 받으면 스스로 읽는다 — 첨부 미리보기·크게 보기는 **내려받기 주소로 출처를 가른다**(`shortcutEndpointOf`, 첨부 미리보기 id 는 업무·채팅 모두 `task-`). 업무·채팅 첨부 허용 확장자에 `.gdoc` 등 5종(`uploadPolicy`).

### 끌기 — **우리 파일을 끄는 것은 업로드가 아니다**
페이지 껍데기가 **모든** 드래그에 업로드 오버레이를 띄우면, 오버레이가 안쪽을 덮어
**좌측 폴더가 드롭을 못 받는다**(이동 기능은 멀쩡한데 «아무 반응 없음» 으로 보인다).
`Files` 가 있고 전용 MIME 이 **없을 때만** 업로드다.
- 끌기 시작하면 놓을 수 있는 폴더에 **점선**(`body[data-pq-dragfile]`). 단 **옮길 수 있는 파일일 때만** —
  못 옮기는 파일에 점선을 켜면 거짓말이다.
- 놓으면 그 폴더가 **0.7초 반짝인다**(성공 토스트 금지의 대안 — 목적지가 말한다).
- **로컬 파일을 폴더 위에 바로** 올릴 수 있다(`useFolderDrop(onDropFiles, onDropExternal)`).
- ★ 좌측에서 **드롭을 받는 것은 폴더뿐**이다. 프로젝트 줄은 폴더 아이콘이지만 받지 않는다
  (파일→프로젝트는 `project_id` 변경 = **가시성 확대**라 Fable 판단 대기).

---


## Drive(파인더)에서 지우기·고치기 → PlanQ 반영 (2026-11-18 박제)

> Irene: *"지금 구글드라이브에 파일이 올라가기만 하고 삭제도 수정도 해당 파인더에서 할 수가 없으니 사실 무용지물인 상태야."*
> → «지움은 PlanQ 휴지통까지만, 고침은 새 내용·옛 판 보관» (권고대로) · Fable 설계 DESIGN-READY · 정본 `docs/GDRIVE_FINDER_EDIT_SYNC_DESIGN.md` §4

- **drive.file 로도 «PlanQ 가 올린 사본» 의 지움·고침은 보인다** — 반영하지 않던 것은 정책이었다. 새로 넣은 파일 들이기만 유료 심사(범위 밖).
- 판정·안전판은 `services/gdriveMirrorSync.js` **한 곳**. 지움 분기표(처음 맞는 것): removed → 미러 해제(접근 상실과 못 가름) ·
  산 행 ≥2(쌍둥이)·문서 본문 그림 → 미러 해제 · 폴더째 지움(`explicitlyTrashed≠true`) → 보류 `trash_held` · 10분 100건 → 보류 + 대표 알림 ·
  **고친 뒤 지움 → 고침 먼저, 못 받으면 보류(Drive 사본 = 안 받은 바이트의 유일본이라 안 지운다)** · 그 밖 → `trashFile` + Drive 사본 영구 삭제(커밋 뒤).
- 고침: 비교 기준은 `files.drive_md5`(미러 때 기록, 옛 행은 로컬 바이트 md5 — **NULL 을 «바뀜» 으로 읽지 않는다**). 새 바이트는 **항상 새 경로**(dedup 제자리 덮어쓰기 금지),
  옛 판 = 휴지통 행(`deleted_via='gdrive_edit'`, **하루 1판**). 쌍둥이·문서 그림·증빙(청구·급여·서명 스냅샷·메일 첨부)은 반영 안 함(`edit_not_applied`).
- 못 반영한 이유는 `files.drive_sync_issue` → 파일 목록 «Drive 와 다름» 태그. 지운 곳은 `files.deleted_via` → 휴지통 «Google Drive 에서 지움». 복구가 둘 다 지운다.
- **커서 → 변경 → 적용 → 커서 저장은 워크스페이스당 한 줄**(`services/gdriveSyncRun`) — 웹훅·크론이 같은 함수. 커서는 적용 **뒤** 저장. 프로세스 안 잠금이라 PM2 를 여러 개로 늘리면 DB 잠금으로 옮긴다.
- **이 줄에서 부르는 Drive 호출에는 전부 시간 제한을 건다**(`services/driveStall` — 2026-12-30). 한 줄이라 멈춘 호출 하나가 그 워크스페이스 전체를 세운다. 다시 시도할 표시는 `RETRY_ISSUES`(`edit_download_failed`·`trash_retry`) 한 곳.
- 끄는 스위치 `GDRIVE_FINDER_TRASH=0`(지움만 종전 미러 해제로). 회귀 `node scripts/health-check.js --category=drivesync`.
- ★ PlanQ 에 파일 바이트를 고치는 길을 새로 만들면 충돌 판정(§4.2 B-7)을 다시 연다.

## 파일 «연결된 곳» — 옮기면 안 끊기고, 끊기는 일은 알린다 (2026-11-25 박제)

> Irene: *"파일 위치를 이동하거나 해도 연결해둔 문서에서 끊기지 않게 하거나 꼭 구조상 끊어야 하면 알려줘야 할 것 같아 … 서로 어디에 연결되어 있는지 제대로 다 알게 통합적인 UI"* · Fable 설계 · 정본 `docs/FILE_USAGE_DESIGN.md`

- **사용처는 `services/fileUsage.js` 한 곳**(파일 상세 «연결된 곳» · 확인창 요약 · 감사 숫자). live(원본을 거쳐 열림: 문서 첨부·본문 그림·일정 미팅자료·project_refs·청구 증빙·연락처 사진) / copy(업무·채팅 첨부 — 경로 복사라 지워도 열림). **파일을 가리키는 새 칸을 만들면 여기 한 줄 더한다** — 안 그러면 지울 때 «0곳» 이라고 거짓말한다.
- 경로 비교는 `fileRefs.pathVariants`(두 표기). 본문 그림은 `imageCtx.bodyHasImage` 로 확정.
- **지우기·범위 좁히기는 막지 않고 알린다** — 확인창이 `UsageWarning`(단건·여러 개·폴더째)·`useNarrowConfirm`. 서버 409 를 넣지 않는다(Drive 동기화·폴더 삭제·내보내기가 같은 `trashFile` 을 쓴다).
- **문서 첨부 응답은 보는 사람 기준**(`services/postAttachmentView`) — 휴지통 = `state:'trashed'`, 못 읽음 = 빼고 멤버에게만 숫자, 고객은 흔적 없음. 첨부를 싣는 새 문서 응답은 이 함수를 부른다.
- 파일 삭제·범위 쓰기 AI 도구를 더하면 결과에 `fileUsage.summarize` 를 싣는다.
- 휴지통 파일은 어느 공개 문으로도 안 나간다(`shareOpenable.isPublicFile`).
- ★ **채팅에 올린 그림의 미리보기 판정 = 내려받기 판정** (2026-12-29 · D135) — 원본이 개인(L1)이어도 그 첨부가 붙은 산 메시지를 읽을 수 있으면 `message-attachments/public` 이 연다(`conversationAllowsCopy` · 게스트·익명·대외비 제외). 다른 이미지 주소는 안 넓힌다. 화면 실패는 `ChatAttachImage`(세션 갱신 뒤 한 번 더 → 카드 → 미리보기 창). 검사 `run.js --suite chatimage`.
- ★ **채팅 첨부는 원본을 따라간다** (2026-12-08, Irene «파일 삭제해도 채팅에 남았다고 메뉴들 없어지고 그대로 남아. 모든 곳에서 삭제해야 하는 거 아니야?» · Fable 설계 qmxee0csz — 11-25 «채팅 = 사본» 을 채팅만 뒤집음, 업무 첨부는 사본 유지).
  원본을 휴지통에 넣으면 `trashFile` 이 같은 트랜잭션에서 그 첨부를 숨기고(`services/chatAttachmentTrash`, `deleted_via_file_id`), 복구하면 **그 삭제가 숨긴 것만** 되살린다.
  순서 계약: 휴지통 = 숨김 → 쿼터 판정 / 복구 = 쿼터 판정 → 되살림. 직원 말풍선 = «삭제된 파일 N개»(이름 없음 · `removed_attachment_count`) · 고객·게스트 = 흔적 없음(본문 없던 메시지는 메시지째).
  내려받기·미리보기·전달·목록·Cue 는 모델 defaultScope 로 따라간다. 신호 `message:attachment_removed`/`_restored`(커밋 뒤 · conv / :staff). 확인창 «채팅 N곳에서도 사라집니다 · 업무 사본 M곳은 그대로»(`chat_places`·`task_places`).
  첫 출시에서 뺀 것: 업무 첨부 연동 · 고객이 올린 채팅 전용 첨부를 Q file 에서 지우기 · 대화 목록 안 읽음 수 재계산 · 백필된 영구삭제분 바이트 회수.
- ★ **채팅 첨부는 하나씩·한꺼번에 뺄 수 있다** (2026-12-14, Irene «파일을 한번에 올려도 하나씩 삭제되어야 하고 한번에 삭제도 되어야») —
  `DELETE /api/conversations/:biz/:id/messages/:msgId/attachments {attachment_ids}`(`routes/conversation_attachments.js`) → `chatAttachmentTrash.removeFromMessage` 한 곳.
  같은 숨김 칸을 쓰되 **`deleted_via_file_id` 는 비운다** — 원본 복구가 사람이 뺀 첨부를 되살리지 않는다. 권한 = 메시지 삭제와 같은 선(보낸 사람·관리자). Q file 원본은 그대로.
  화면 `pages/QTalk/ChatAttachRemove`(파일마다 × · 2개 이상이면 [파일 N개 모두 삭제] · 본문 없는 메시지의 «모두» 는 메시지째 삭제). 회귀 `--suite chatattachremove`.

## 첨부 그림은 모든 자리에서 그 자리에 보인다 (2027-01-01 박제 · D169)

> 최종 컨펌자: *"채팅 등 이미지 첨부가 되는 모든 창에 모두 png가 미리보기 안되고 다운로드로 됩니다"*

- **그림을 내보내는 문은 `services/imageInline.sendImagePreview` 한 곳** — 파일 앞부분으로 형식을 확인하고 진짜 그림만 그 형식 + inline, 아니면 `octet-stream` + attachment. 새 이미지 문도 이것을 부른다(저장된 mime 을 믿고 inline 으로 보내지 않는다).
- **판정 두 개를 섞지 않는다**(`services/filePreview`) — `isRenderableImage` = 미리보기 주소를 줄까(SVG 제외) · `isServableImage` = 본문 `<img>` 로 내보낼까(SVG 포함). 화면 쪽은 `services/files.isImage` 한 곳, 서버와 같은 규칙.
- **첨부를 싣는 새 응답에는 `preview_url` 을 같이 준다**(그림일 때만). 화면은 주소를 만들지 않고 받은 것만 그린다 — 목록은 `AttachmentList`, 줄 모양이 정해진 곳은 줄 앞에 `AttachThumb`(받기 단추는 그대로 따로).
- **권한 = 내려받기** — 업무 첨부는 `taskAttachmentAccess.attachmentAccess` 를 받기와 같이 쓴다. 같은 저장 파일이 여러 곳에 붙었으면 볼 수 있는 자리가 하나라도 있으면 열린다. 공개 링크는 받기 주소 + `inline=1`(비밀번호·만료가 그대로 걸린다).
- 회귀 `node scripts/e2e/run.js --suite attachpreview`(서버만 `ATTPV_HTTP=1` · 일부 화면 `ATTPV_ONLY=문서,일정`).

## 파일 공개 범위 ≠ 프로젝트 소속 — 범위를 바꿔도 소속은 남는다 (2026-11-27 박제)

> Irene: *"파일을 특정프로젝트에서 특정멤버로 바꿨다가 다시 특정프로젝트로 옮기면 제대로 적용을 할 수가 없고 프로젝트 연결이 다시 안돼. 연결된 프로젝트는 그래도 끊기면 안되는데 끊겨 버리고"* · Fable 설계 A~D

- `vlevel` = 누가 보나 / `project_id` = 어디 소속(문서 2026-08-28 과 같은 원칙). `PUT /api/files/:biz/:id/visibility` 는 **명시한 `project_id` 로만** 소속을 바꾼다(null = 빼기 · 같은 워크스페이스 + 볼 수 있는 프로젝트만).
  L1/L3/L4 로 바꿔도 소속 유지. L2 에 대상이 없으면 소속이 있으면 그 프로젝트 L2, 없으면 «청중 없는 L2»(#378).
- **«특정 멤버»(L2 + `target_member_ids`)는 소속이 있어도 명단이 이긴다** — 판정 5곳이 같이 간다: 단건 `fileLevelAllows`(숨은 프로젝트 판정보다 먼저) · 목록 `fileListWhereByLevel`(프로젝트 L2 줄에 «명단 없음», 명단 줄은 `scopedOr` 밖) ·
  고객 `clientFileReadable`/`clientFileListWhere`(명단 L2 제외) · Drive 미러 `isEligible`(명단 L2 는 소속 무관 제외) · 색인 `fileIndex.indexability`(명단 L2 색인 안 함). 프로젝트 이력(`event_stream`)도 명단·올린 사람에게만. 명단 읽기는 `access_scope.fileMemberList` 한 함수.
  명단은 그 워크스페이스 활성 멤버만(고객 400).
- 화면(`DocsTab` 파일 상세): 라디오를 누르는 것만으로는 저장하지 않는다 — «특정 멤버» 는 1명 이상, «특정 프로젝트» 는 프로젝트가 정해졌을 때(소속이 있으면 바로 그 프로젝트). 저장 뒤 값은 서버 응답으로. 공용 `VisibilityField.applyVariant` 는 바꾸지 않았다(문서·업무가 같이 쓴다).
- 옛 버그로 빠진 소속: `node dev-backend/scripts/restore-file-project-from-audit.js`(읽기만 기본 · `--apply` 는 L1 만, 나머지는 목록 — 소속을 되돌리면 그 프로젝트 고객에게 열린다). 운영 `--apply` 는 Irene 지시 뒤.
- 회귀 = dev 왕복 스크립트(34항목, 커밋 안 함) + 양성 대조군(옛 access_scope 로 바꾸면 명단 밖 프로젝트 멤버가 보임으로 뒤집힘).

## 오래된 파일 한 번에 정리 — 기간으로 휴지통 (2026-12-15 · Irene «오래된 파일 한번에 지워드려요. 기간 선택해 주시면» · Fable 설계 `docs/LIMIT_HELP_DESIGN.md` §5)
- 문 `GET /api/files/:biz/cleanup-preview` · `POST /api/files/:biz/cleanup`(`routes/file_cleanup.js`, files.js 앞에 마운트) — **대표만**(플랫폼 관리자 아님) · 판정·실행 `services/fileCleanup.js` 한 곳.
- 후보 = SQL 술어 하나(fileUsage.summarize 아님 — 200건 상한) · 대표가 읽을 수 있는 것만(`fileListWhereByLevel`, 남의 «나만 보기» 는 수만 센다) · `storage_provider='planq'`.
- **증빙은 늘 빠진다** — `services/evidenceFiles` 한 벌(Drive 고치기 판정 `gdriveMirrorSync.isEvidenceBound` 도 같이 씀). 증빙 칸이 늘면 여기 한 곳에 더한다.
- 살아 있는 연결(글 첨부·본문 그림·일정 첨부·project_refs·연락처 사진)도 빠진다. 채팅 첨부는 포함하되 숫자로 경고(«채팅 파일은 남기기» 체크).
- NULL 칸에 `LIKE` 를 그대로 쓰지 않는다 — `NOT (… LIKE …)` 가 NULL 이 되어 **모든 파일이 빠졌다**(실측). COALESCE 로 감싼다.
- 30일 하한(워크스페이스 시간대) · 한 번에 500개 한 트랜잭션 · `expected_count` 다르면 409 · 실제 돌려받은 양 = bytes_used 차이 · 감사 `file.cleanup_by_age` 묶음마다 · Drive 회수는 응답 뒤.
- 화면 `components/Common/FileCleanupModal` — 한도 창(`LimitReachedDialog`)·사용량 경고 카드가 `planq:file-cleanup-open` 신호로 연다.

---

## Drive 에서 찾아보기 — 화면 안 창은 컴퓨터 크롬만, 나머지는 새 창 (2026-12-23 · Fable DESIGN-FIX)

> Irene: *"구글드라이브 첨부 누르면 모바일에서 … Google 계정에 액세스 할 수 없습니다 … 모든 경로 디바이스별로 체크해야 해."*

- 구글 Picker iframe 은 제3자 쿠키를 막는 곳(아이폰·아이패드·앱·맥 사파리·파이어폭스)에서 그 문구만 뜬다. 여는 방식 판정은 `hooks/useDrivePickWindow.canUseEmbeddedPicker` **한 곳, 허용 목록**(컴퓨터 크롬 계열 브라우저 탭만). 구글 화면을 새로 iframe 으로 끼우지 않는다.
- 새 창 방식 = 동의 주소 + `trigger_onepick=true`(구글 공식 폰·앱용). scope 는 `drive.file` 하나만. 콜백은 연결과 같은 `/api/cloud/callback/gdrive` 지만 **맨 앞에서 갈라** 연결 행을 건드리지 않는다. state 서명 문맥이 다르다.
- **돌아왔다 ≠ 시작한 사람이 받았다** — 시작한 브라우저 쿠키가 있으면 바로, 없으면 고른 화면의 6자리(앱은 planq:// claim)를 시작한 계정이 내야 한다(주소를 남에게 보내 파일을 가져가는 길 차단).
- 가져오기는 고를 때 로그인한 구글 계정의 토큰으로만 읽는다(연결 토큰으로 안 떨어진다). **연결 계정과 다르면 개인 Drive 와 같게**: 나만 보기(L1)·프로젝트 불가. 넓히는 것은 Irene 결정.
- 토큰은 프로세스 메모리에만(재시작하면 «다시 골라 주세요»). 완료는 창이 닫혔는지로 보지 않고 서버에 되묻는다.
- 회귀 `node dev-backend/scripts/check-drive-pick.js`(서버) · `node scripts/e2e/run.js --suite drivepick`(기기·앱 13가지).
- **화면 안 창에는 우리 쪽 닫기가 있다**(2026-12-26 Irene «이 화면이 뜨고 닫을 수도 없어») — 구글 오류 화면은 닫기도 취소 신호도 없다. 버튼·Esc·바깥·뒤로 넷이 `utils/googlePicker` 의 같은 `finish` 로 끝난다.
- **앱 판정이 «남의 앱 안» 판정보다 먼저** — 안드로이드 PlanQ 앱 UA 에도 `; wv)` 가 있다. `usesSystemBrowserAuth()` 를 보고 나서 `detectInAppBrowser()`.
- **회사 Drive 목록은 PlanQ 사본을 뺀다**(`services/driveImportList`) — `drive.file` 로 보이는 범위는 «구글 계정 × 앱» 이라 같은 계정을 연결한 다른 워크스페이스·개발서버 파일까지 섞였다(559개 중 558개). 부모가 보이는 폴더면 PlanQ 사본. Drive 파일은 건드리지 않는다. ws6 에 올리는 카나리는 올린 파일을 스스로 치운다.
- **끊긴 연결(invalid_grant)은 `{connected:false, reason:'…_drive_reconnect'}`** — 판정은 `personal_drive.resolveDrive` 한 곳(목록·화면 안 창·새 창·가져오기 공통). «잠시 후 다시» 로 말하지 않는다(2026-12-26 — ws 3 이 12-12 이전부터 끊겨 있었는데 화면이 숨겼다). 사람에게 시험을 부탁하기 전에 **그 사람이 쓸 워크스페이스**의 연결이 산 것인지 먼저 잰다.
- **회사 Drive 전체는 연결한 사람·대표·관리자만**(D159 · 2027-01-01) — 판정은 `services/driveAccess.companyDriveAccess` **한 곳**. 일반 팀원은 고르기 토큰 403, 목록·`file_id` 가져오기는 «PlanQ 에서 볼 수 있고(열람 승인 제외) 보안등급 일반이며 남이 들여온» 파일만, 바로가기·.gdoc 이 가리키는 문서도 같은 술어. 못 보는 파일은 없는 파일과 같은 404. **회사 연결 토큰으로 Drive 를 읽어 사람에게 돌려주는 새 길은 이 함수를 먼저 지난다.** 화면은 `can_browse` 로 가른다 — 팀원은 새 창에서 자기 구글 계정.
- **고르기는 3시간까지 기다린다**(2026-12-26 — 88분 뒤에 고른 것이 버려졌다). 6자리 숫자는 10분 그대로. 지나면 큰 버튼이 «다시 고르기» 가 되어 한 번에 새 창이 다시 열린다. 화면이 따로 시간을 재지 않는다(서버 404 가 정본).
- **첨부 칸은 파일 번호를 보이지 않는다**(Irene «무슨 번호냐») — 가져온 파일 이름은 `DriveImportSection.onImported(id, meta)` → `AttachmentField` → `FilePicker.existingFileMeta` 로 같이 넘긴다. 모르면 «파일». 더할 때는 누른 순간이 아니라 **들어온 순간의 목록**에 더한다(안 그러면 여러 개 골라도 마지막만 남는다).
- **폰·앱 확인 답은 어느 서버의 답인지 기록부터 읽는다** — 앱은 운영만 연다. `drive_picker_token_issued` = 옛 화면 안 창 · `drive_pick_started` = 새 창. «폰 확인 전 배포 금지» 로 두면 앱 사용자는 영영 확인할 수 없다(12-23~26 두 번 헛돌았다).

## 드라이브 «원본 연결» (`storage_provider='gdrive_link'` · D159 · 2027-01-01 · 설계 `docs/DRIVE_LINK_DESIGN.md`)
PlanQ 안에 바이트가 없다 — 구글 원본을 가리키는 행이다. 그래서 **기본이 거절**이다.
- **내용은 허가 객체가 있어야 나간다.** 허가는 `services/driveLink.authorize` 만 만든다. 새 읽기 길이 허가 없이 `readAttachmentBody` 를 부르면 409 — 통과시키려고 분기를 빼지 않는다. 구글 주소로 302 하지 않는다.
- 보는 사람 = **지금** 그 자리 팀원 ∧ 연결 설정. 고객·게스트·공유 링크·zip·공개 그림은 어떤 설정에서도 0. 개인 연결의 내용은 붙인 본인이 «나만 보기» 자리에서만 — 팀 자리의 개인 연결은 늘 «구글에서만».
- **만드는 길은 `driveLinkAttach.attach` 하나.** 한 번 붙이기 = 행 하나. PlanQ 가 올려 둔 파일을 고르면 연결하지 않고 그 파일을 돌려준다.
- **원본을 지우지 않는다** — `gdrive.deleteFile` 은 연결이 가리키거나 «PlanQ 가 올렸다» 는 행이 없으면 지우지 않고 false. 부르는 쪽은 `{ ownRow }`(폴더는 `{ folder: true }`)를 넘긴다. 구글 공유 설정도 바꾸지 않는다(`permissions.create` 금지). `thumbnailLink` 를 화면에 넘기지 않는다(로그인 없이 열린다).
- 저장공간에 더하지도 빼지도 않는다. 구글 쪽 변화는 이름·날짜·`link_status` 만 바꾸고 PlanQ 휴지통으로 보내지 않는다.
- 내용을 못 보여 주게 되는 순간 받아 둔 내용과 색인을 같이 걷는다 — `driveLink.clearContent`, 연결이 끊기거나 계정이 바뀌면 `onAccountGone`.
- 복사·전달·복제·AI 붙이기는 연결을 **건너뛰고 수를 알린다**(`splitLinks`). 메일·청구서·서명·Q info·Q Note 처럼 보낸 그대로 남아야 하는 자리는 400 `drive_link_not_allowed`(`rejectLinks`).
- «구글에 있는 바이트인가» 는 `fileOrigin.readsFromDrive`/`isDriveLink` — `storage_provider === 'gdrive'` 직접 비교를 새로 늘리지 않는다(가드 `drivelink` 래칫).
- 회귀 `node dev-backend/scripts/check-drive-link.js`(실제 구글 파일 3개를 만들고 지운다 · 20초).
