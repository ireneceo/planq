# 대표·관리자 열람 범위 정리 (2026-12-15)

> Irene: «멤버설정과 나만보기 해놓으면 그 멤버만 보고 나만보는 걸로 해야 하는 것 같아. 그리고 프로젝트 내 채팅에서 관리자는
> 들어있는지 모르게 안보이는데 다 보이는데. 이거 괜찮은 거 맞아? … fable 검토해. 조건 재정리하고 안내나 표시도 정확히 알게.»
> Fable 설계 판정 DESIGN-READY (2026-12-15) — 아래가 그 결정과 구현.

## 1. 규칙 (한 줄씩)
| 범위 | 누가 보나 | 대표·관리자 |
|---|---|---|
| 나만 보기(L1) | 본인 | **못 봄**(10-09 D2 그대로) |
| 특정 멤버(L2 + 명단) | 명단에 든 사람 + 만든 사람 | **명단에 없으면 못 봄**(이번에 바꿈 — 문서·파일·Q info·일정·업무 5개 같은 선) |
| 프로젝트(L2, 명단 없음) | 그 프로젝트 멤버 | 봄 |
| 워크스페이스·외부(L3/L4) | 멤버 전원 | 봄 |
| 프로젝트·고객 대화 | 참여자 | **참여 없이 읽음 — 대신 늘 표시** |
| 팀 대화(프로젝트·고객 없음) | 참여자만 | 참여자가 아니면 못 봄(10-09 D3 그대로) |

- 문서는 «명단이 프로젝트보다 이긴다» — 프로젝트에 걸린 문서라도 명단이 있으면 명단만. 명단은 사용자가 다른 범위를 직접 고를 때만 비운다(`posts.js` visibility PUT).
- 토글(«대표에게도 숨기기») 없음 — 규칙 하나.

## 2. 예외 (Fable)
1. **서명이 살아 있는 문서**는 대표·관리자가 본다(회사 기록 — `signatureVisibilityFloor`). 목록 SQL 은 `postSignatureActiveSql`.
2. **볼 사람 0명**(만든 사람·명단 전원이 워크스페이스를 떠남)인 «특정 멤버» 자료는 **대표만** 연다(`adminListFallback`/`isListOrphan`) — 자료가 영영 갇히지 않게.
   - ★ Fable 은 L1 에도 이 예외를 권했으나 **명단 자료에만 적용**했다. L1 은 10-09 D2 와 퇴사 인계(`memberHandover`)가 따로 다룬다.
3. 볼 수 없는 자료는 관리 행위(이름 바꾸기·삭제·범위 넓히기·프로젝트 옮기기·열람 요청 승인)도 못 한다. 열람 요청은 올린 사람이 없는 요청만 대표·관리자가 결정한다.

## 3. 채팅 표시
- 방 머리(밴드1 이름 옆) 칩 «대표·관리자 열람 가능» — 직원에게, 프로젝트·고객 방만(=`isPrivateConversation` 의 반대, 안내방 제외). 누르면 방 설정.
  고객에겐 «담당 팀 공유»(+ 제목 «이 대화는 {회사} 담당 팀이 함께 봅니다»). 폰(≤640)은 눈 아이콘만.
- 방 설정 › 참여자 아래: 안내 문장 + «열람 가능(참여자 아님): 대표 X · 관리자 Y» — 서버 `GET …/participants` 의 `admin_readable`·`admin_viewers`(직원 요청에만, 표시명).
- 새 대화 창: 프로젝트나 고객을 고르면 같은 안내 문장.
- «누가 열어 봤나» 기록은 두지 않는다. 참여자 아닌 대표가 말하면 참여자가 된다(시스템 줄은 넣지 않음 — CHAT_JOIN_NOTICE 규칙 «말해서 참여자는 안 넣는다» 를 따름; Fable 은 줄을 권했다).

## 4. 한 번 안내
- 배포 직후 `scripts/send-visibility-notice.js --deploy`(deploy-planq.sh) — 사람 멤버 각자 안내방에 Cue 1줄(`supportRoom.postOnceNotice`, notice `visibility_rules`, 멱등). 푸시·메일 없음. 고객 제외.

## 5. 코드 자리
- 술어 `middleware/access_scope.js`(fileLevelAllows·fileListWhereByLevel·postLevelAllows·postListWhereByLevel·canAccessKbDocumentByLevel·kbDocumentsListWhereByLevel·canAccessTask·taskListWhere·calendarListWhere + 도우미 `listRowsForAdminSql`·`adminListFallback`).
- 일정 상세 `routes/calendar.js` · 편집 `services/calendarPermission.canEditEvent` · 파일 쓰기 `routes/files.js canMutateFile` · 문서 범위/삭제 `routes/posts.js` · 옮기기 `services/postAccess` · 업무 실시간 `services/taskRoom.viewerIds` · 열람 요청 `services/accessRequests.canDecide`.
- DB 변경 없음.

## 6. Fable 완료 검증 1차 FAIL 반영 (2026-12-15)
- B1·B2 — 파일 범위(`PUT …/visibility`)·보안등급·옮기기(`folder_actions.canMutateFile` — AI 도구도 같은 함수)·문서 보안등급: 올린 사람/작성자가 아니면 **읽기 술어를 먼저**. 남의 «나만 보기» 파일 범위 넓히기 구멍(10-09 D2 이전부터)도 같이 닫힘.
- B3 — 프로젝트 이력(`event_stream` 문서 블록에 명단 조건) · 캔버스·보고서 산출물(`routes/projects.js readablePostsFor` = 단건 술어) · 보고 스냅샷(`reportUnitSnapshot` 명단 문서 제외).
- 비차단 1 — 일정도 «명단이 프로젝트보다 이긴다»(멤버 목록·상세).
- 남김(비차단 2): 볼 사람 0명 명단 일정은 대표가 열람만 되고 편집·삭제는 안 된다(`canEditEvent` 는 동기 함수 — 옮기려면 호출부 전부). 운영에 해당 일정이 있으면 다음 일로.
