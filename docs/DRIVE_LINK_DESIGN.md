# 드라이브 «원본 연결» — 골라 붙이기를 사본 대신 원본으로 (2026-12-30 · 방 77f9ba43 · 설계만)

> Irene 2026-12-29 20:07 «구글 드라이브는 우리 걸로 옮기면 안되고 공존해야 하는 서비스잖아»
> 상태: **설계 — 코드는 바꾸지 않았다.** 개발은 Irene 승인 뒤. Fable 설계 판정 DESIGN-FIX → 차단 7건 반영(§7) = 개발 가능.
> 그림: `docs/mockups/drive-link/pc.png` · `phone.png`

## 1. 한 장 요약
| 말 | 뜻 | 어디에 |
|---|---|---|
| **옮기기** | 가져오고 원래 것은 그만 쓴다 | 노션 (`docs/NOTION_IMPORT_DESIGN.md` §1 A) |
| **원본 연결** | 원본은 드라이브에 그대로 있고 계속 같이 쓴다. PlanQ 저장공간을 쓰지 않는다 | 구글 드라이브 (같은 문서 §1 B) |
| **지금 내용 보관** | 고른 순간의 내용을 PlanQ 에 따로 남긴다. 원본을 고쳐도 안 바뀐다 | 계약·증빙·서명처럼 그때 내용이 필요할 때 |

드라이브에는 «옮기기»·«가져오기» 라는 말을 쓰지 않는다. 지금 화면의 «회사 Drive 에서 가져오기» 는 «회사 Drive 에서 붙이기» 가 된다.

### 물어보신 것 여섯 가지 — 짧은 답
1. **보이는 모양**: 이름·종류·«구글에서 고친 날» 이 목록에 보이고, 구글에서 이름을 바꾸면 따라 바뀐다. 지금 권한으로 된다(§2). → §3-4
2. **팀원·고객이 못 여는 문제**: 붙이는 창에 «누가 볼 수 있나요?» 를 늘 보인다. 팀원은 PlanQ 안에서 보거나, 구글 권한 있는 사람만 보게 고른다. PlanQ 는 구글 공유 설정을 바꾸지 않는다. 고객에게는 이름과 날짜만. → §3-2·3-3
3. **개인 Drive**: 내용은 본인에게만. 회사 자리·검색·Cue 로 나가지 않는다. → §3-6 · 정할 것 2
4. **사본이 맞는 경우**: 메일·청구서·서명·급여는 늘 «지금 내용 보관»(고르기 없음). 고객이 있는 대화방은 «보관» 이 미리 골라져 있다. 나머지는 «원본 연결». → §3-3
5. **지워지거나 끊기면**: 이름은 남고 까닭을 한 줄로 말한다. Cue 는 팀원 모두가 볼 수 있게 한 것만 읽고, 고치면 다시 읽는다. → §3-5·3-7
6. **이미 붙인 사본**: 그대로 둔다. 자동으로 바꾸지 않는다. → §3-10

PlanQ 에서 연결을 지워도 드라이브 원본은 지워지지 않는다.

## 2. 실제 파일로 확인한 것 (2026-12-30 · 개발서버 · 권한은 지금 그대로 `drive.file` 하나)
| | 구글 문서 | PDF | 구글 시트 | 엑셀(.xlsx) |
|---|---|---|---|---|
| 시험한 파일 | 사람이 직접 고른 실제 파일 | 사람이 직접 고른 실제 파일 | PlanQ 가 만든 시험 파일 | PlanQ 가 만든 시험 파일 |
| 이름·종류·바뀐 날짜 | ✅ 0.3초 | ✅ 0.3초 | ✅ | ✅ |
| 고친 뒤 새 이름·날짜·내용 | 고치지 않음(실제 파일이라) | 고치지 않음 | ✅ 100 → 999 | ✅ 새 내용과 한 글자도 안 다름 |
| 미리보기 재료 | PDF 로 5.5MB · 2.5초 | 원본 0.8~1.0초 | PDF · 0.8초 | 원본 0.8초 |
| Cue 가 읽을 글 | ✅ 57,004자 · 1.0초 | ✅ 원본을 받음 | ✅ | ✅ 원본을 받음 |
| 누구와 공유됐는지 | ✅ «링크 있는 누구나 보기» | ✅ 주인 + 1명 | ✅ 주인만 | ✅ 주인만 |
| 로그인 안 한 사람이 구글 주소를 열면 | 열림(그렇게 공유된 문서) | **막힘**(401) | **막힘**(401) | **막힘**(401) |
| 휴지통에 넣으면 | — | — | «휴지통» 으로 보임 | «휴지통» 으로 보임 |
| 완전히 지우면 | — | — | «없음»(404) | «없음»(404) |

- **된다**: 유료 심사 없이 지금 권한으로 이름·바뀐 날짜·미리보기·내용·공유 상태를 다 읽는다. 남이 주인인 파일(사진 1개)도 고르면 똑같이 읽혔다.
- **조심**: 구글이 주는 «썸네일 주소» 는 **비공개 파일인데도 로그인 없이 열렸다**(PDF·시트·엑셀 모두 200). 화면에 그 주소를 그대로 넘기면 내용이 샌다 → 서버가 받아 권한을 본 뒤 내준다.
- 변경 알림 목록(changes)에 시험 파일 둘의 이름 바꿈·휴지통이 모두 떴다.
- **확인 못 함**: 사람이 고른 파일의 변경 알림(실제 파일을 고칠 수 없어서) · 사람이 고른 엑셀/시트(고른 적이 없음) · «보기만» 받은 파일과 공유 드라이브 파일에서 공유 상태가 보이는지(구글 설명으로는 공유할 수 있는 사람에게만 보인다).

## 3. 결정 문장 (화면·문구·자리·끊김·Cue)
### 3-1 말 (노션 §1 과 같은 말)
- 드라이브는 «연결» 이다. 늘 붙는 한 줄: **«원본은 드라이브에 그대로 있습니다.»**
- «옮기기»·«가져오기» 는 드라이브에 쓰지 않는다. 메뉴 이름은 «회사 Drive 에서 붙이기» / «내 Drive 에서 붙이기».

### 3-2 붙이는 창
```
이 파일을 어떻게 붙일까요?
 (•) 원본 연결            원본은 드라이브에 그대로 있습니다. 구글에서 고치면 여기에도 새 내용이 보입니다.
                          PlanQ 저장공간을 쓰지 않습니다.
 ( ) 지금 내용 보관        지금 내용을 PlanQ 에 따로 남깁니다. 원본을 고쳐도 바뀌지 않습니다.

누가 볼 수 있나요?                         ← 원본 연결일 때만
 (•) 프로젝트 «○○» 팀원 6명               PlanQ 안에서 내용을 볼 수 있습니다.
 ( ) 구글에서 권한이 있는 사람만            다른 사람에게는 이름과 날짜만 보입니다.
 구글 공유 상태: 주인 외 1명 · PlanQ 는 구글 드라이브의 공유 설정을 바꾸지 않습니다.
 (고객이 있는 자리) 고객에게는 이름과 날짜만 보입니다. 내용을 보여 주려면 «지금 내용 보관» 을 고르세요.
                                            [취소] [붙이기]
```
| 키(`common:attach.drive.*`) | 한국어 | English |
|---|---|---|
| title / titlePersonal | 회사 Drive 에서 붙이기 / 내 Drive 에서 붙이기 | Attach from company Drive / Attach from my Drive |
| how | 이 파일을 어떻게 붙일까요? | How do you want to attach this file? |
| link | 원본 연결 | Link the original |
| linkDesc | 원본은 드라이브에 그대로 있습니다. 구글에서 고치면 여기에도 새 내용이 보입니다. PlanQ 저장공간을 쓰지 않습니다. | The original stays in Drive. Edits made in Google show up here. It doesn't use PlanQ storage. |
| keep | 지금 내용 보관 | Keep a copy of the current version |
| keepDesc | 지금 내용을 PlanQ 에 따로 남깁니다. 원본을 고쳐도 바뀌지 않습니다. | Saves the current content in PlanQ. Later edits to the original won't change it. |
| who | 누가 볼 수 있나요? | Who can see it? |
| whoPlanq | {{place}} 팀원 {{n}}명 — PlanQ 안에서 내용을 볼 수 있습니다. | {{n}} teammates in {{place}} — can view the content inside PlanQ. |
| whoGoogle | 구글에서 권한이 있는 사람만 — 다른 사람에게는 이름과 날짜만 보입니다. | Only people who already have access in Google — others see just the name and date. |
| noShareChange | PlanQ 는 구글 드라이브의 공유 설정을 바꾸지 않습니다. | PlanQ never changes sharing settings in Google Drive. |
| shareState | 구글 공유 상태: {{state}} (링크 있는 누구나 / 주인 외 {{n}}명 / 주인만 / 확인 못 함) | Google sharing: {{state}} (Anyone with the link / Owner + {{n}} / Owner only / Couldn't check) |
| clientNote | 고객에게는 이름과 날짜만 보입니다. 내용을 보여 주려면 «지금 내용 보관» 을 고르세요. | Clients see only the name and date. To show them the content, choose "Keep a copy of the current version". |
| keepOnly | 이 자리는 지금 내용을 보관합니다 — 보낸(넣은) 그대로 남아야 하기 때문입니다. | Files here are saved as they are now, so what you sent stays unchanged. |
| otherAccount | 회사 Drive 와 다른 구글 계정입니다. 원본 연결은 쓸 수 없어 지금 내용을 «내 파일» 에 보관합니다. | This is a different Google account from the company Drive. Linking isn't available, so a copy is saved to My files. |
| personalOnly | 내 Drive 의 파일은 나만 볼 수 있습니다. | Files from my Drive are visible only to me. |

### 3-3 자리별 표
«연결 허가» = 이 표의 «내용을 볼 수 있는 사람». 고객·게스트·공유 링크는 어느 줄에서도 내용을 못 본다.

| 자리 | 고르기 | 기본(붙이는 방법) | (가)를 고르면 내용을 보는 사람 = 창에 적는 말 | Cue 색인 |
|---|---|---|---|---|
| 프로젝트 파일함 · 프로젝트 업무 · 프로젝트 문서 | 연결/보관 | 원본 연결 | 프로젝트 «○○» 팀원 N명 | 프로젝트 범위 |
| Q file 공용 · 프로젝트 없는 업무·문서 | 연결/보관 | 원본 연결 | 워크스페이스 팀원 전체 N명 | 워크스페이스 범위 |
| 대화방(팀만) | 연결/보관 | 원본 연결 | 이 대화방 팀원 N명 | 안 함 |
| 대화방(고객·게스트 있음) | 연결/보관 | **지금 내용 보관** | 이 대화방 팀원 N명 + `clientNote` | 안 함 |
| 일정 자료 | 연결/보관 | 원본 연결 | 이 일정의 팀원 N명 (고객 초대 메일에는 안 실림) | 안 함 |
| «내 파일» · 개인 Drive | 연결/보관 | 원본 연결 | 나만 (고르기 줄 없음) | 안 함 |
| 메일 첨부 · 청구서(첨부·AI 초안) · 서명 문서 · 급여 · Q info 넣기 · Cue 에 넣는 자리(도움·문서 AI) · Q Note 회의 자료 | 없음 | 늘 보관 | — (`keepOnly` 한 줄) | 지금과 같음 |
| 자리 값을 안 넘긴 화면 | 없음 | 늘 보관 | — | — |

- 「누가 볼 수 있나」의 기본((가)/(나))은 **결정 1**.
- 프로젝트 없는 대화방·일정의 연결 행은 «특정 멤버»(L2 + 명단, `target_member_ids`)로 만든다. 그 등급은 `fileIndex.indexability` 가 이미 색인하지 않는다.
- 설정을 바꿀 수 있는 사람은 붙인 사람과 대표·관리자다. 바꿀 때 같은 창을 다시 보인다.

### 3-4 붙은 뒤 표시 (질문 ①)
- **목록 한 줄**: 종류 아이콘 + 드라이브 표시 · **이름**(구글에서 바꾸면 따라 바뀜) · 꼬리표 «원본 연결» · «구글에서 고친 날 12월 30일 14:20». 크기는 안 적는다(구글 문서는 크기가 없다). 붙인 뒤 고쳐졌으면 «붙인 뒤 고쳐짐». 행 끝 버튼은 내려받기 대신 [Google 에서 열기].
- **미리보기**: 머리에 «원본은 드라이브에 그대로 있습니다 · 마지막으로 고친 때 …» 와 [Google 에서 열기].
  - (가): 서버가 읽어 보여 준다. 구글 문서·시트·슬라이드는 PDF 로 바꾼 것, PDF·그림·오피스는 원본.
  - (나): «구글에서 권한이 있는 사람만 볼 수 있습니다. [Google 에서 열기]» — "Only people with access in Google can view this. [Open in Google]"
- **[Google 에서 열기]** 는 주소만 연다. 권한이 없으면 구글이 «액세스 요청» 을 띄운다. PlanQ 는 연결 파일에 `permissions.create` 를 부르지 않고, «편집 열기»(`drive-edit`)는 연결 행에 열지 않는다.
- 꼬리표·버튼 영어: Linked original / Edited in Google {{date}} / Edited since attached / Open in Google.

### 3-5 끊김·삭제·휴지통·권한 회수 문구
| 상태(`link_status`) | 한국어 | English | 버튼 |
|---|---|---|---|
| trashed | 원본이 구글 드라이브 휴지통에 있습니다. 거기서 되살리면 다시 보입니다. | The original is in the Google Drive trash. Restore it there to see it here again. | Google 에서 열기 |
| no_access | 원본이 지워졌거나 공유가 풀려 더 읽을 수 없습니다. 이름만 남아 있습니다. | The original was deleted or is no longer shared. Only the name remains. | Google 에서 열기 · 연결 지우기 |
| reconnect (회사) | 회사 Drive 연결이 끊겨 확인하지 못했습니다. 대표가 다시 연결하면 돌아옵니다. | The company Drive is disconnected. It will come back once the owner reconnects. | — |
| reconnect (개인) | 내 Drive 연결이 끊겼습니다. 내 프로필 › 외부 연동에서 다시 연결해 주세요. | Your Drive is disconnected. Reconnect it in Profile › Integrations. | — |
| PlanQ 에서 지울 때 | 연결만 지웁니다. 구글 드라이브의 원본은 지워지지 않습니다. | This removes only the link. The original in Google Drive is not deleted. | 연결 지우기 |
| 회사 Drive 계정 바꾸기(설정) | 연결 계정을 바꾸면 원본 연결 {{n}}개가 보이지 않을 수 있습니다. | Changing the connected account may hide {{n}} linked files. | — |

- PlanQ 에서 지운 연결은 휴지통에 그대로 간다(`trashFile` — 색인 회수·채팅 첨부 숨김이 같이 돈다). 되살리면 다시 연결된다. 영구 삭제도 원본을 건드리지 않는다.
- 구글 쪽 휴지통·삭제는 PlanQ 휴지통으로 보내지 않고 상태만 바꾼다. 이름 한 줄은 남는다.
- 팀원이 프로젝트·대화방에서 빠지면 자리 판정이 바로 막는다. 회사 연결 계정이 구글에서 그 파일의 권한을 잃으면 늦어도 1분 뒤에 여는 사람부터 안 보인다(3-8).
- 구글은 «지워짐» 과 «권한 없음» 에 똑같이 404 를 준다(§2 실측 · 구글 설명). 그래서 둘을 한 문구로 말하고 «지워졌다» 고 단정하지 않는다.

### 3-6 개인 Drive·다른 계정 (질문 ③)
- 개인 Drive(`ExternalConnection`)의 연결은 «내 파일» 자리에 나만(L1)이고, 프로젝트·팀 자리에는 못 붙인다. 지금 규칙 그대로다. 팀 자리에 붙이게 할지는 **결정 2**.
- 개인 토큰으로 읽은 내용은 붙인 본인에게만 나간다. 등급·설정이 무엇이든 허가 함수가 `viewer.id === uploader_id` 를 본다. 색인·Cue 워크스페이스 답에는 넣지 않는다.
- «새 창에서 고르기» 로 다른 계정이 고르면 토큰이 남지 않아 원본 연결을 못 한다. 지금처럼 «내 파일» 에 보관하고 `otherAccount` 문구를 보인다.

### 3-7 Cue·검색 (질문 ⑤)
- 색인하는 것: (가) + 회사 연결 + 프로젝트·워크스페이스 범위 자리 + 상태 ok. 그 밖은 이름·날짜만 검색되고 내용은 읽지 않는다.
- Cue 가 파일을 그 자리에서 읽을 때(`cue_context`·`agent/tools/file_content`)도 묻는 사람이 연결 허가를 통과해야 한다. 미리보기와 같은 함수를 쓴다.
- 원본이 바뀌면 다시 색인한다(파일당 10분에 한 번까지).
- (나)로 바꾸거나 상태가 ok 가 아니게 되거나 휴지통에 가면 색인을 걷는다. 규칙은 `fileIndex.indexability` 한 곳에 넣는다.

### 3-8 다시 읽는 때·캐시
| 때 | 하는 일 |
|---|---|
| 목록 | DB 값만 쓴다. 구글을 부르지 않는다. |
| 열 때(미리보기·Cue 읽기) | 마지막 확인이 60초 넘었으면 `files.get`(이름·고친 때·md5·휴지통) → 행 갱신. 실패하면 상태만 바꾸고 내용은 내주지 않는다. |
| 회사 연결 변경 알림 | 같은 Drive id 의 연결 행 전부에 이름·날짜·상태를 반영하고 다시 색인을 예약한다. |
| 하루 한 번(3단계) | 24시간 넘게 확인 안 한 연결을 한도 안에서 훑는다. |
- 캐시 키 = 계정 구분(`ws` / `u<사용자>`) + Drive id + 고친 때 + 모양(원본 / PDF). 크기 비교는 쓰지 않는다. 고친 때가 바뀌거나 상태가 ok 가 아니면 옛 캐시를 지운다.
- 글 캐시(`fileText`) 키와 색인 문서(`custom_values.link_rev`)에도 고친 때를 넣는다.

### 3-9 공유 링크·게스트·전체 내려받기·메일
| 길 | 연결 파일 |
|---|---|
| 파일·폴더 공유 링크, 업무 공개 공유 | 들어가지 않는다. 단건 버튼은 꺼짐 + «연결 파일은 구글 드라이브에서 공유합니다». 폴더는 «연결 파일 n개는 빠집니다». |
| 게스트·고객 화면 | 이름·날짜·[Google 에서 열기] 만. 바이트·미리보기·썸네일 없음. |
| 전체 내려받기(zip) · 워크스페이스 내보내기 | 건너뛴다(zip 이 실패하지 않게). 누르기 전에 «연결 파일 n개는 빠집니다» 를 보이고, 내보내기에는 이름·주소 목록만 넣는다. |
| 메일 첨부·전달, 청구서, 서명, Q info | 서버가 거절한다. «연결 파일은 넣을 수 없습니다. [지금 내용 보관으로 바꾸기]» |
| 메시지 전달 · 업무 복제 · AI 가 붙이기 | 연결 행은 건너뛰고 «연결 파일 n개는 따라가지 않았습니다» 를 보인다. |
| 공개 이미지 · OG · Drive 미러 · 끌어내기 · 편집 열기 | 지금 코드가 `'gdrive'`/`'planq'` 만 받아 이미 닫혀 있다. 그대로 둔다. |
- 이 설계가 보내는 메일·푸시는 0건이다.

### 3-10 이미 붙인 사본 (질문 ⑥)
- 기존 사본은 그대로 두고 자동으로 연결로 바꾸지 않는다. 마이그레이션은 칸만 더한다.
- 연결 → 보관은 [지금 내용 보관으로 바꾸기] 로 사람이 한다(기존 `importDriveFile` 로 받아 자리를 바꿈). 반대 방향은 없다.
- `.claude/rules/qfile.md` 2026-09-07 «바이트를 우리가 쥔다 …» 는 «보관은 바이트를 우리가 쥔다 · 연결은 원본이 드라이브에 있고 PlanQ 는 허가된 팀원에게 읽어서 보여 주기만 한다 · 어느 쪽도 `permissions.create` 를 부르지 않는다» 로 바꾼다. `docs/DECISIONS.md` 에 새 항목을 넣는다.

## 4. 만드는 법 (개발용)
### 4-1 칸·값 (`scripts/migrate-drive-link.js` · 멱등 · 배포 슬롯)
| 표 | 바꿈 |
|---|---|
| `files`·`task_attachments`·`message_attachments` | `storage_provider` ENUM 끝에 `'gdrive_link'` 추가. 코드보다 먼저 돌아야 한다. |
| `files` | `link_audience` ENUM('planq','google') NULL · `link_account` ENUM('workspace','personal') NULL · `link_status` ENUM('ok','trashed','no_access','reconnect') NULL · `link_modified_at` DATETIME NULL · `link_checked_at` DATETIME NULL |
| `task_attachments` | `file_id` INT NULL — 모델에 이 칸이 없어, 업무 첨부에서 연결 행의 설정·상태로 돌아갈 길이 없다. |
- 연결 행의 값: `storage_provider='gdrive_link'` · `origin_provider='gdrive'` · `external_id`=Drive id · `external_url`=webViewLink · `file_path='gdrive-link:<id>'`(NOT NULL 칸 채움, 경로로 쓰지 않음) · `file_size`=구글이 준 값 또는 0 · `content_hash` NULL · `drive_md5` 재사용. 저장공간에는 더하지 않는다.
- 한 번 붙이기 = 연결 행 하나. dedup 키에 자리와 `link_audience` 를 넣는다.
- 연결 행은 «기존 파일 검색해서 추가» 에 나오지 않는다. 다시 붙이려면 드라이브에서 다시 고른다.

### 4-2 손댈 곳
| 곳 | 할 일 |
|---|---|
| `services/fileOrigin.js` | `isDriveLink` · `ownsDriveBytes`(= 'gdrive' 만) · `readsFromDrive` 세 술어. `guard-invariants` 에 «새 `storage_provider === 'gdrive'` 직접 비교» 래칫을 넣는다. |
| 새 `services/driveLink.js` | `attach()`(연결 행을 만드는 유일한 길) · `authorize(row, viewer, place)` → 허가 객체 · `refresh(row)` · `onDriveChange()` · `rejectLinks(fileIds, purpose)` · `toCopy()` |
| `attachmentStorage.readAttachmentBody` | `gdrive_link` 분기: 허가 객체가 없으면 `{ok:false, 409, 'drive_link_not_served'}` 를 돌려주고, 맨 끝 `external_url` 302 는 타지 않는다. 토큰은 `link_account` 로 고른다. |
| `filePurge.js` · `routes/task_attachments.js`(삭제) | `ownsDriveBytes` 로 바꾼다. 연결 첨부는 else(쿼터 반환)를 타지 않는다. |
| `services/gdrive.js deleteFile` | 그물: 그 id 를 가리키는 `gdrive_link` 행이 있거나 «우리가 가진 것» 증거(`'gdrive'` 행·미러 id)가 없으면 지우지 않고 기록한다. |
| `gdriveApply.applyChange` | `findLocal` 앞에서 연결 행을 `driveLink.onDriveChange` 로 넘긴다(모든 연결 행, 상태만 바꿈). |
| `driveCache`·`fileText`·`fileIndex` | 3-8 의 키, `indexability` 의 연결 규칙, `already` 지름길에 고친 때 비교. |
| `taskAttachmentLink`·`messageForward`·`actions/chat_actions`·복제 | 연결 행을 건너뛰고 건너뛴 수를 돌려준다. |
| 메일·청구서·서명·급여·Q info·Q Note 쓰기 라우트 | `rejectLinks` 를 부른다. |
| `routes/personal_drive.js` | `POST /api/drive/link`(mode·place·audience). `/drive/import` 는 «보관» 으로 남긴다. |
| 화면 | `AttachmentField` 에 `attachPlace` 칸(없으면 보관만) · `DriveImportSection` 고르기 · `AttachmentList`·미리보기의 연결 표시와 상태 문구 · ko/en. |

### 4-3 단계 (완료 검증은 Fable 대상 — 삭제·권한·공개 표면)
| 단계 | 내용 | 규모 |
|---|---|---|
| 1 뼈대·안전 | 마이그레이션 · 술어 · 읽기 분기(거절 기본) · 삭제 그물 · 쿼터 · 변경 반영 가로채기 · 건너뛰기 · 서버 거절 · 래칫. 화면 변화 없음 | 대 (약 15파일) |
| 2 붙이기·보기 | 연결 API · 자리 칸 · 붙이는 창 · 목록·미리보기·상태 문구 · 폰·태블릿·PC | 대 |
| 3 따라가기 | 열 때 확인 · 변경 알림 · 캐시 키 · Cue 색인·다시 색인 · 하루 훑기 | 중 |
| 4 주변 | 보관으로 바꾸기 · 공유·zip·내보내기 안내 · 계정 바꾸기 경고 · 규칙·결정 문서 | 중 |
- Fable 은 설계 1(이번) + 4단계 끝 완료 검증 1.

### 4-4 완료 때 증명할 것 (실제 HTTP · 음성 대조군 포함)
| # | 증명 | 대조군 |
|---|---|---|
| 1 | 연결 행을 지움 → 휴지통 → 영구 삭제, 업무 첨부 삭제 뒤에도 Drive 원본이 그대로 있다(시험 파일 `files.get` 200) | 같은 절차를 `'gdrive'` 저장 파일에 하면 원본이 지워진다. `deleteFile` 그물을 끄면 판정이 뒤집힌다. |
| 2 | 연결 붙이기·지우기 전후로 `business_storage_usage` 가 그대로다 | 보관은 늘고 준다. |
| 3 | (가): 자리 안 팀원 200 · 자리 밖 팀원 403 · 고객 403 · 게스트 403 · 공유 링크 미포함 · zip 미포함 · 공개 이미지 404 | 같은 요청을 보관 파일에 하면 지금 규칙대로 열린다. |
| 4 | (나): 붙인 본인 포함 모든 사람에게 바이트·미리보기·글이 0이고 응답에 `thumbnailLink` 가 없다 | (가)로 바꾸면 팀원에게 열린다. |
| 5 | 허가 객체 없이 `readAttachmentBody` 를 부르면 409 이고 302 가 아니다 | 분기를 빼면 302 가 나온다. |
| 6 | 개인 연결: 본인 200 · 대표·관리자 403 · 색인 문서 0 · 같은 Drive id 의 회사 연결 행이 개인 캐시를 못 쓴다 | — |
| 7 | 원본을 크기가 같게 고침 → 60초 뒤 미리보기와 Cue 답이 새 내용이다(엑셀 2099 사례) | 캐시 키에서 고친 때를 빼면 옛 내용이 나온다. |
| 8 | 원본 휴지통·삭제·공유 해제 → 상태 문구가 뜨고 내용은 0, 색인이 걷히고 PlanQ 행은 휴지통에 안 간다 | — |
| 9 | Cue: 프로젝트 밖 팀원 질문에 연결 내용이 안 나온다. 대화방 연결은 색인 문서가 0이다 | 프로젝트 팀원에게는 나온다. |
| 10 | 메일·청구서·서명에 연결 `file_id` 를 넣으면 서버가 400 이다 | 보관 파일은 된다. |
| 11 | 전달·복제·AI 붙이기 뒤 새 자리에 `gdrive_link` 첨부 행이 0이다 | — |
| 12 | 연결 붙이기 전후로 구글 권한 목록이 같고 발송 기록이 0이다 | — |
| 13 | 마이그레이션 전후로 기존 사본 행(`storage_provider`·바이트·해시)의 diff 가 0이고 두 번 돌려도 같다 | — |
| 14 | 폰·태블릿·PC 에서 붙이는 창의 두 고르기가 실제로 보이고 눌린다(`elementFromPoint` + 스크린샷) | — |

## 5. Irene 이 정할 것 3개
**결정 1 — 팀 자리에서 「누가 볼 수 있나」의 기본값을 무엇으로 할까요?**
| 선택 | 결과 |
|---|---|
| (가) 이 자리 팀원이 PlanQ 안에서 보기 **← 권고** | 지금 사본과 똑같이 팀원이 바로 본다. 구글 공유는 안 바뀐다. 붙이는 창에 «프로젝트 ○○ 팀원 6명» 이 늘 보인다. |
| (나) 구글에서 권한 있는 사람만 | 가장 조심스럽다. 대신 팀원 대부분이 «이름만 보이고 안 열린다» 를 겪는다(2026-09-03 공유 링크가 죽었을 때와 같은 불만). |
권고 까닭: 회사 Drive 로 읽히는 파일은 이미 회사 자료이고, 누가 보는지는 창에 적혀 있어 «몰래» 가 아니다.

**결정 2 — 팀원이 자기 구글 계정의 파일을 팀 자리에 붙일 수 있게 할까요?** (9월 «개인 구글드라이브는 개인 것만» 과 닿는다. 이 결정은 `docs/DECISIONS.md` 에 없고 메모리 `project_gdrive_policy` 에만 있다.)
| 선택 | 결과 |
|---|---|
| 지금 그대로 — 나만 보기 | 9월 결정 그대로다. 팀원은 자기 문서를 팀 자리에 연결로 못 붙이고, 구글 주소를 글로 붙여야 한다. |
| «구글에서 권한 있는 사람만» 방식으로만 허용 **← 권고** | 팀 자리에는 이름·날짜·[Google 에서 열기] 만 보인다. PlanQ 는 내용을 읽지도 보여 주지도 색인하지도 않아 회사로 새는 것은 파일 이름뿐이다. 계정이 여럿인 팀에서 «공존» 이 실제로 쓰인다. |
권고대로면 9월 결정 문장을 «개인 Drive 의 내용은 본인만 — 팀 자리에는 이름과 구글 주소만» 으로 고쳐 적는다. 개발은 3단계 뒤에 붙인다.

**결정 3 — ✅ 정함(Irene 2026-12-30): 고객에게는 이름과 날짜만.** 내용을 보여 줄 때는 «지금 내용 보관». 고객 칸은 만들지 않는다.
| 선택 | 결과 |
|---|---|
| 두지 않는다 — 고객에게는 이름만, 보여 주려면 «지금 내용 보관» **← 권고** | 고객은 붙인 그때의 내용만 본다. 나중에 문서에 적은 내부 메모가 고객에게 바로 보일 일이 없다. 게스트·공유 링크 쪽을 전부 닫아 둘 수 있어 개발과 검증이 작다. |
| 고객 칸(기본 꺼짐)을 둔다 | 고객이 늘 최신 내용을 본다. 대신 «고친 내용이 고객에게 바로 보인다» 를 붙이는 사람이 매번 기억해야 하고, 고객·게스트 화면을 여는 검증이 늘어난다. |

## 6. 확인 못 한 것
- **회사 Drive 고르기 창**: `GET /api/drive/picker-token` 은 워크스페이스 멤버 누구에게나 회사 연결 계정의 토큰을 준다(코드 확인). 그 창에서 팀원이 대표 계정의 드라이브 전체를 훑을 수 있는지는 실제로 열어 보지 않았다. 지금 사본에도 있는 길이지만, 연결이 기본이 되면 더 자주 쓰이니 개발 1단계 전에 실측할 것.
- «보기만» 받은 파일과 공유 드라이브 파일에서 공유 상태가 읽히는지(§2 에 이미 적힌 것). 안 읽히면 «확인 못 함» 한 줄로 떨어진다.
- 사람이 고른 파일의 변경 알림이 오는지. 그래서 «열 때 확인» 을 기준으로 삼았고 알림은 빠르게 하는 용도로만 썼다.
- 큰 구글 문서의 PDF 변환 한도(구글 설명상 10MB 안팎). 실측은 5.5MB 한 건뿐이다. 넘으면 «미리보기를 만들 수 없습니다 — Google 에서 열기» 가 필요하다.
- `target_member_ids`(L2 + 명단)를 가져오기 길에서 쓰는 코드는 읽지 않았다(판정 쪽 `access_scope` 만 봄).
- `'gdrive'` 분기 전수는 하지 않았다(grep 118줄). 삭제·읽기·쿼터·색인·변경 반영·복사 길만 따라갔다. 게스트 라우트·`bulk-download`·`exportJobWorker`·`messageForward`·`imageViewer`·`gdriveMirror`·`storageUsage`·`cue_context` 는 해당 줄만 봤다. 1단계에서 래칫을 넣을 때 전수 목록이 나온다.
- 범위 밖이지만 본 것: `routes/task_attachments.js:444` 는 지금도 `'gdrive'` 저장 파일을 «기존 파일 연결» 로 업무에 붙였다가 그 첨부만 지우면 Drive 파일을 지울 수 있어 보인다(`taskAttachmentLink` 가 `external_id` 를 베끼고, 삭제 쪽에 산 참조 확인이 없다). 실행해 보지는 않았다. `ownsDriveBytes` 로 모을 때 같이 봐야 한다.

## 7. Fable 설계 판정 (2026-12-30 · DESIGN-FIX → 위에 반영)
### 차단 — 초안에서 바꿀 것
| # | 초안 | 바꿀 것 | 까닭 (코드에서 본 것) |
|---|---|---|---|
| B1 | 새 값 `gdrive_link` 이면 기존 분기가 «전부 닫힌 쪽» | 방향은 맞다. 다만 닫히지 않는 곳이 네 군데라 명시 분기가 필요하다 | ① `attachmentStorage.readAttachmentBody` 맨 끝은 모르는 값이면 `external_url` 로 302 를 준다. 게스트·공유 링크·공개 이미지 등 모든 바이트 길이 구글 주소로 넘어가고, 원본이 «링크 있는 누구나» 면 실제로 열린다. ② `routes/task_attachments.js:444` 는 gdrive 가 아니면 else(자체 저장)로 가서 `releasePlanqUpload` 로 저장공간 숫자를 깎을 수 있다. ③ `fileText.extractFileText` 캐시 키가 `content_hash \|\| file_path` 라 연결 행은 옛 글을 영영 준다. ④ `gdriveApply` 는 `origin_provider='gdrive'` 행이 Drive 휴지통에 가면 `deleted_at` 을 바로 찍고, `findLocal` 은 한 행만 집는다(연결은 같은 Drive id 에 행이 여럿). |
| B2 | 삭제 두 곳(`filePurge:67`·`task_attachments:444`)만 피하면 됨 | 판정을 `services/fileOrigin.js` 한 곳으로 모으고, `gdrive.deleteFile` 앞에 마지막 그물을 둔다 | `=== 'gdrive'` 가 흩어져 있어, 새 삭제 길이 생기면 남의 원본을 지운다. 되돌릴 수 없는 쪽이라 두 겹이 필요하다. |
| B3 | (가) «이 자리 사람에게 PlanQ 안에서 보기» | 연결 바이트는 «자리 판정 ∧ 연결 허가» 둘 다 통과해야 나간다. 허가 없이 부르면 거절이 기본이다. 복사·전달·AI 붙이기는 연결 행을 건너뛴다 | 업무·채팅 첨부는 복사 방식이라 `taskAttachmentLink`·`messageForward`·`actions/chat_actions` 가 `storage_provider` 를 그대로 베낀다. 전달 한 번에 «N명에게 보인다» 는 약속 밖으로 나간다. |
| B4 | 개인 Drive = 나만 보기 | «개인 토큰으로 읽은 내용은 붙인 본인에게만» 을 허가 함수에 못 박는다. 캐시도 계정별로 가른다 | `driveCache` 키가 워크스페이스 + Drive id 뿐이다. 같은 파일을 개인·회사 두 길로 붙이면 개인 토큰으로 받은 바이트가 회사 행으로 나갈 수 있다. |
| B5 | (가)면 색인 | 색인 범위가 약속한 범위보다 넓으면 색인하지 않는다 | `fileIndex.scopeForFile` 은 프로젝트·워크스페이스 둘뿐이다. 대화방·일정에서 붙인 것을 색인하면 방 밖 팀원에게 답으로 나간다. «물리 파일 불변» 전제(`already` 지름길)도 연결에는 틀리다. |
| B6 | 보관 전용 자리는 화면에서 고르기를 뺀다 | 서버가 거절한다(화면만 막으면 뚫린다) | `AttachmentField` 의 «기존 파일 검색해서 추가» 로 연결 행을 메일·청구서·서명에 붙일 수 있다. `AttachmentField` 에는 «어느 자리인지» 를 받는 칸이 없다(`projectId`·`driveScope` 뿐). |
| B7 | 캐시는 그대로 | 캐시 키에 «고친 때» 를 넣고, 내주기 전에 원본 상태를 확인한다 | `driveCache.lookup` 은 크기로만 무효화한다(엑셀 실측: 내용이 바뀌어도 2099 그대로). 권한이 끊겨도 캐시본이 14일 남는다. |

### 비차단 — 고치기를 권하는 것
- **«n명 열 수 있음 / m명 없음» 대조는 뺀다.** PlanQ 이메일은 구글 계정과 다를 수 있고, 그룹·도메인 공유는 펼칠 수 없고, «보기만» 받은 파일은 공유 목록이 안 보일 수 있다(§2 확인 못 함). 틀린 «모두 볼 수 있음» 은 없는 것보다 나쁘다. 대신 구글 공유 상태를 읽힌 그대로 한 줄로 적는다(«링크 있는 누구나» / «주인 외 1명» / «주인만» / «확인 못 함»).
- **(나)에서는 PlanQ 가 내용을 한 글자도 내주지 않는다.** 붙인 사람도 [Google 에서 열기] 로 본다. 불변식이 하나라 음성 대조군이 쉽다.
- **1단계에서 연결 파일은 목록 썸네일도 내려받기도 없다.** 종류 아이콘 + 드라이브 표시만 두고, 미리보기는 열 때 만든다. `thumbnailLink` 는 로그인 없이 200 이라 화면에 절대 넘기지 않는다.
- **PlanQ 가 회사 Drive 에 올려 둔 파일을 고르면 연결을 만들지 않는다.** 그 PlanQ 파일을 그대로 돌려준다(`storage_provider='gdrive'` 또는 `gdrive_mirror_id` 와 같은 id). 안 그러면 «우리 것» 과 «남의 원본» 이 한 id 에 섞여 삭제 그물이 우리 파일도 못 지운다.
- **초안의 고객 칸(따로 켜는 칸)는 1단계에서 빼기를 권한다** — 결정 3.
