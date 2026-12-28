# Phase 2 · 2-C «확인 필요» 업무 후보 — 구현 설계 (Fable design+ux DESIGN-FIX 반영, 2026-12-07)

> Irene: «업무후보를 할일필요에 같이 나오게 하면 혼란스러울 것 같은데… 당장 할일 / 업무 후보 이렇게 상단에 표시한다는 거야?» → «fable이 체크 완벽히 해서 제대로 알게 해»
> 앞 결정: PHASE2_WORK_EVENT_DESIGN.md §7-1(정리 책임자 한 줄기) · §7-3(맨 위 두 갈래). 이 문서가 구현 정본이다. 설계 재검토 없음 — 완료 때 권한 검증 1 + 화면 점검 1.

> ★ 2026-12-28 바뀜 — R3 책임자 단계 · R5 처리 권한 · R9 사유 · R10 버리기 메뉴 · R13 «버리기 되돌리기 없음» 은 `docs/CANDIDATE_OWNER_DESIGN.md`(D117)가 정본이다.

## 0. 배지 — 합산 (Fable 결정)
- 사이드바 «확인 필요» = 당장 할 일 + «내가 정리할 것» 후보. Q task 배지에도 같은 후보 수.
- 이유: 후보 = 아직 아무도 업무로 안 잡은 고객 요청. 운영 42% 무시 = 노출 문제. 후보 푸시 없음 → 숫자가 유일한 통로. 유입 30일 12건/24곳.
- 조건: ① 같은 M 이 알약·머리줄·Q task 인박스·사이드바에 (한 함수) ② 처리 못 하는 후보는 내 숫자에 없음 ③ 처리하면 모두 즉시 빠짐 ④ 2-D 전 «대표 1인당 대기 수» 재확인(5건↑ 재판단).
- 배지 모양·색 변경 없음.

## R1. 술어 한 곳 — `services/candidateAccess.js`
noteCandidateAccess · task_candidates_merge.sourceAccessError 흡수. todo·Q task 인박스·출처 패널·처리 라우트 전부 이것만.
`visibleWhere` · `actError(user,cand)` · `triageOwners(cands,bizId)` · `mineFor` · `listFor({scope,source 필터,includeHidden})`. 출처 판정 순서 mail > note > chat > project(workEvents.candidateSource 와 같게).

## R2. 볼 수 있다 (기존 술어 재사용, 넓히지 않음)
- 공통: pending ∧ hidden_at NULL · 멤버 이상(고객 0).
- 대화: conversationListWhere ∧ conv.business_id ∧ archived_at NULL ∧ 플랫폼 안내방 제외. 프로젝트 없는 방 포함.
- 메일: qmail read ∧ thread.account_id ∈ accessibleAccountIds ∧ 스레드 archived·spam 아님.
- 노트: extracted_by = me ∨ owner_user_id = me (노트 축 우선).
- 프로젝트만 달린 후보: canSeeProject.
- 범위는 출처로 건다(business_id 는 대화 행이 비어 있음 — 노트만 직접). 백필 안 함.
- 대화 후보 원문 메시지가 전부 삭제면 목록·숫자에서 뺀다.

## R3. 정리 책임자 `triageOwners`
각 단계 사람 = 볼 수 있음 ∧ 처리할 수 있음(R5) ∧ 활성 멤버 ∧ AI 아님, 비면 다음 단계.
0) 추정 담당(못 보거나·못 쓰거나·떠남·Cue → 담당 미정 취급, 카드 추정 표시는 유지)
노트: extracted_by ?? owner_user_id · 메일: 개인=주인, 공용=responsible_user_id(활성) → 대표·관리자 · 프로젝트 대화: PM(project_members.is_pm) → 대표·관리자 · 고객방(프로젝트 없음): 대표·관리자 · 사적 대화: 뽑은 사람이 참여자면 그 사람 → 참여자 전원 · 마지막: 볼 수 있고 처리할 수 있는 전원.
mine(u,c) = visible(u,c) ∧ u ∈ owners(c). 남의 가시성은 canAccessConversation 로(요청 안 메모). 대표·관리자 단계는 여러 명 — 각자 1, 한 명 처리하면 모두 빠짐.

## R4. 숫자 공식 — `routes/dashboard.js` todo 한 곳
collectCandidates → candidateAccess.mineFor(). `all` 에 type:'task_candidate'.
total = all.length · candidateCount = filter(task_candidate) · taskCount = filter(task) + candidateCount · actionCount = total − candidateCount.
items·counts·shown·hidden 은 후보를 뺀 «당장 할 일» 만(서버가 가른다 — 옛 화면·위젯에 섞일 길 차단). mine 판정 전에 SQL limit 금지 — 안전 상한 500 + 경고 로그.

## R5. 쓰기 권한 — `actError` 한 곳
메일 qmail write · 노트 canHandle + qtask write · 독립 대화 loadStandaloneConvOrForbidden · 프로젝트 대화 프로젝트 문(고객 403) + canAccessConversation.
정리 책임자는 배정이지 권한이 아니다(볼 수·쓸 수 있으면 누구나 처리). 목록 응답 `can_act`, false 면 버튼 숨김.
통합 라우트(새 파일): `GET /api/task-candidates?business_id&scope=mine|all&conversation_id|email_thread_id|qnote_session_id` · `POST /api/task-candidates/:id/register|reject|merge-into`. 옛 라우트는 같은 게이트로 위임. projects.js·tasks.js·dashboard.js·QTaskPage 는 키우지 않는다(래칫).

## R6. 지금 구멍 — 2-C 에서 닫음
- 프로젝트 후보 문이 대화방 참여를 안 봄(member1 × 대화 3676 — 16건) → R1.
- projects.js:3340 수동 추출 방송이 후보 본문을 프로젝트 방 전체로 → 신호만, R7 문으로.
- Q task 인박스에 프로젝트 없는 대화 후보가 안 나옴(dev 42 중 24, 운영 열린 11 중 8 추정) → R1.

## R7. 신호 — `services/candidateSignal.js` `emitCandidate(io, cand, event)`
내용 {id, business_id, source, status}만(제목 없음) + 같은 대상에 inbox:refresh.
대상: 대화 emitConvWide · 메일 개인 user:<주인> / 공용 활성 멤버(고객 제외) 각자 user: · 노트 user:<뽑은 사람>·user:<owner>.
쏘는 곳: 등록·합쳐 등록·기존 업무 합치기·버리기·30일 숨김(cron)·대화방 삭제·새 추출. mailAutoExtract:139 · qnote_bridge:66 의 candidate:new, email_candidate:created(broadcastMail)도 이 문으로. 가드 broadcast 에 후보 사건 추가.

## R8. 기존 업무에 합치기
버튼 조건: similar_task_id 가 있고 같은 워크스페이스 ∧ canAccessTask ∧ 삭제 아님 — 서버가 similar_task:{id,title,status} 또는 null. 사실상 프로젝트 대화 후보만.
설명에 덧붙이지 않는다 — taskActions.createComment(visibility:'internal'). 고객 공개 댓글 금지.

## R9. 버리기 사유·재료 (DB)
task_candidates.reject_reason VARCHAR(20) NULL (done/not_task/duplicate/other 화이트리스트) · edited_fields VARCHAR(60) NULL (title,assignee,due — 추정과 달라진 칸).
workEvents candidate.sent 메타에 edited 추가(+ 가드). 마이그레이션 scripts/migrate-candidate-triage.js(멱등) + 배포 슬롯 + db-schema.md. «처음 본 시각» 은 뺀다.

## R10. 화면
- 맨 위 두 갈래 = 공용 segmentedToggle · URL ?seg=candidates · 기본 당장 할 일 · 폰 50/50 · 터치 44px · 카테고리 탭은 그 아래.
- 고객 역할은 갈래 없음.
- TodoPage TYPE_TO_TAB 의 task_candidate 제거.
- 후보 갈래 = 공용 TaskCandidateCard(인라인 편집) + 출처 줄(아이콘·방/메일 제목·경과일) + «원문 보기». 버리기 = FloatingMenu 4사유, 고르면 즉시. 되돌리기 없음.
- CandidateActionModal 제거(TodoPage·Dashboard TodoList — 메일·노트 못 처리).
- 대시보드 위젯·PopoutInboxBand: 후보 줄 없음, candidateCount>0 이면 맨 아래 한 줄 «업무 후보 N건 정리하기 →».
- Q task 인박스 scope=mine 같은 M, 대표·관리자만 [전체 보기]. 출처 패널은 «그 출처에서 내가 볼 수 있는 전부» 유지.
- 대표 «전체 T» = 대표가 볼 수 있는 전체. 남의 것에 «정리: OOO».
- 상태: 로딩 스켈레톤 3 · 빈 EmptyState · 오류는 직전 목록 유지 + 다시 시도 · 처리 실패 카드 유지 + reportSaveFail · 409 already_resolved 는 카드 제거 + «다른 사람이 먼저 처리했어요».

## R11. 와이어 고침
근거 문장은 AI 가 쓴 description — 따옴표 없이, 비면 생략. 원문은 «원문 보기». «비슷한 업무» 는 프로젝트 대화 후보만.

## R12. i18n
dashboard `todo.seg.action` 당장 할 일/To do now · `todo.seg.candidates` 업무 후보/Suggestions · `todo.candSummary` 업무 후보 {{n}}건 정리하기/Review {{n}} suggestions ·
common `candidate.triagedBy` 정리: {{name}}/Owner: {{name}} · `candidate.viewSource` 원문 보기/View source · `candidate.takenByOther` 다른 사람이 먼저 처리했어요/Already handled by someone else · `candidate.mergedAsComment` 기존 업무에 댓글로 붙였어요/Added to the task as a comment · `candidate.showAll` 전체 보기/Show all · 출처 대화/메일/회의 · + PHASE2 §7-2 목록.

## R13. 하지 않는 것
추출 기본 켬(2-D) · 출처 간 중복 묶음 · 숨김 7일 전 다시 올리기 · 처음 본 시각 · 버리기 되돌리기 · 임의 업무에 합치기 · 고객방 응대 담당 연동 · business_id 백필 · 후보 생성 푸시 · 배지 모양·색 변경.

## R14. 검사
e2e inboxcount 에 후보 축(양성·음성) · 가드: 목록 라우트에서 TaskCandidate.findAll 직접 호출 금지 래칫(candidateAccess 밖).

## 완료 검증 (실호출 3003 · ws 6 · [확인용])
1. 배지 = 목록: owner·member1·member2 각각 candidateCount == scope=mine 길이 == 알약 == Q task 인박스 머리 · total == actionCount + candidateCount · taskCount == Q task 배지 · 무인자 1회.
2. 양성 대조: member1 담당 추정 후보 1건 → member1 만 +1(owner 는 전체만) · 버리면 다른 세션도 새로고침 없이 0 · mine 조건 풀면 e2e 빨강.
3. 권한 음성(목록·숫자·처리·소켓): 사적 1:1 비참여 대표 0·404 · 프로젝트 방 비참여 멤버 0·404 · 남의 개인 메일 0·404 · 메일 읽기 전용 can_act=false·403·숫자 없음 · 남의 노트 0·404 · 고객 403/0 · 다른 ws 404 · 소켓 대상 밖 0회·제목 없음.
4. 책임자 단계: PM 있음/없음/비참여 · 추정 담당 떠남/Cue · 공용 메일 책임자 있음/없음 · 대기 후보마다 owners ≥ 1 SQL 전수.
5. 처리: 등록 edited 메타 · 버리기 4사유(틀린 코드 400) · 합치기 내부 댓글·설명 불변·고객에 안 보임 · 동시 409 · 삭제 메시지 후보 숨김 · 30일 숨김 후 감소.
6. 화면 3폭(390·1024·1440): 보이는가(elementFromPoint+스크린샷) · 44px · 넘침 0 · 당장 할 일 «전체»·위젯·팝아웃 띠 후보 줄 0 · 고객 갈래 없음 · 빈/로딩/오류.
7. 가드: build · health · guard(i18n·parity·workevents·broadcast) · e2e tenant + inboxcount · 마이그레이션 멱등 · 배포 슬롯.
8. 운영 읽기: 열린 11건에 새 술어 → 책임자 0명 행 없음.
