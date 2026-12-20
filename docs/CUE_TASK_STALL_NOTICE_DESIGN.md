# Cue 에게 맡긴 업무 — «진행하지 못함» 안내 (2026-12-20)

**[Fable] design 1회 · VERDICT: DESIGN-READY** · 구현·자체 검증 [Opus] · 출처: Cue 품질 검증 D11(`docs/CUE_QUALITY_FABLE_DECISION_2026-12-20.md`) — «맡겼는데 아무 일도 안 일어남».

## 문제
`services/cue_task_executor.js` 는 진행하지 못하고 끝날 때 감사 기록만 남겼다(또는 아무것도). 맡긴 사람에게는 알림도 패널 표시도 없었다. 권한 거부는 `cue_kind` 를 세우기 전에 끝나 업무 상세에 Cue 칸조차 안 떴다. 패널의 «건너뜀» 은 사유가 없었고, `cue.task_failed` 의 서버 예외 문장(`detail.error`)이 응답에 실려 나갔다.

## 결정 (Fable)
- **종·푸시 알림 1건 + Cue 패널 사유 줄.** Cue 댓글은 쓰지 않는다(영구 기록·고객 공개 범위·댓글 배지 — 채팅 넘김 `cue.no_reply` 선례와 같이 행을 만들지 않는다).
- **알림은 실행기 한 곳** — 종료 지점마다 `services/cueTaskNotice.reportStall`. 생성·재배정·댓글·수정요청·복구 스윕이 모두 같은 길.
- **고객은 받지 않는다**(사유가 한도·권한 같은 내부 사정). 고객 응답에는 `cue_meta` 자체가 없다(`utils/taskClientView` BLOCKED_FIELDS — 설계의 «고객 한 줄» 보다 좁은 쪽, 그대로 둠).
- **문구는 고정 사유 코드 → 묶음 → 문구**만. `err.message`·AI 글은 알림·패널 어디에도 안 싣는다.
- **업무 상태는 바꾸지 않는다** — «Cue 가 못 함» 은 상태가 아니라 실행 사건. 새 칸·새 상태값 없음.

| 묶음 | 사유 코드 | 알림 | 받는 사람 |
|---|---|---|---|
| none | task_not_found · assignee_not_cue · agent_job_active | 안 함(패널도 없음) | — |
| principal | no_principal · principal_not_found · principal_is_ai · principal_scope_unavailable · principal_not_in_workspace · principal_cannot_access_task | 함 | 부른 사람 + 만든 사람(내부) → 0명이면 대표 |
| limit | usage_limit_exceeded | 함(워크스페이스당 24시간 1통) | 부른 사람·위임자(내부) + 대표 |
| no_content | no_content_to_summarize | 함 | 부른 사람 + 위임자(내부) → 0명이면 대표 |
| no_conversation | conversation_id_required · no_messages | 함 | 〃 |
| conversation_access | conversation_not_in_workspace · principal_cannot_access_conversation | 함(대화 이름 안 적음) | 〃 |
| temporary | execution_failed · backup_failed · unknown_kind · 그 밖의 전이 거절 · **목록 밖 사유** | 함 | 〃 |
| closed | task_closed | 안 함(패널만) | — |

- 내부 = 활성 멤버(owner·admin·member) 또는 owner_id · AI·게스트·고객 아님. 최대 2명(+한도면 대표).
- 채널: `notify({eventKind:'task', titleSpec task_cue_stalled, skipChannels:['email'], suppressEscalation:true, previewPolicy:'internal_only'})` — 메일·재알림 메일 없음. 본문·버튼은 받는 사람 언어(`body(lang)`).
- 중복: 감사 `cue.stall_notified {reason_code, group, recipients}` 를 **보내기 전에** 쓰고 조회 — 같은 업무 × 묶음 24시간 1통 · 한도는 워크스페이스 24시간 1통 · 같은 프로세스 동시 실행은 열쇠 잠금.
- **[다시 실행]** 은 `silent` — 화면이 422 `{reason_code, group}` 을 바로 보여 준다(감사·패널은 남음). 문은 «담당이 Cue 인가» 로 판정(권한 거부 업무도 요청자를 고친 뒤 다시 실행).
- 패널: `last_event` 가 denied·skipped_limit·transition_blocked 도 읽고 `{action, at, reason_code(화이트리스트), group}` 만 낸다(옛 `detail` 원문 제거). 패널 조건 = `cue_kind ∨ 담당 = Cue`.
- `unknown_kind` 에 감사 `cue.task_skipped` 를 더했다(옛: 감사 없음).

## 바꾼 파일
`services/cueTaskNotice.js`(신규) · `services/cue_task_executor.js` · `services/notifyTitle.js` · `routes/tasks.js`(buildCueMeta·패널 조건·rerun) · `TaskDetailDrawer.tsx` · `locales/{ko,en}/qtask.json`(`detail.cue.reason.*`·`lastEvent.*`·`kindPending`) · `docs/CUE_QUALITY_VERIFY_DESIGN.md`(L5-05) · `docs/DECISIONS.md` D67 · `.claude/rules/ops-backend.md` 18.

## 검증
- 회귀 `node dev-backend/scripts/check-cue-stall-notice.js`(실 HTTP 3003 · AI 호출 0) — 재료 없음·권한 거부·한도 중복·고객 응답 **27/27**.
- 양성 대조: 실행기의 알림 호출을 끄면 **FAIL 5**(알림 0·stall 감사 0) → 되돌려 27/27.
- 화면: 업무 상세 사유 줄 390·820·1440 — 잘림 0 · elementFromPoint 자기 자신.

## 남은 위험 (Fable)
1. 대표가 멤버가 아니면(notify 가 거름) 아무도 못 받는다 — 패널만. 수용.
2. 권한 거부 업무는 복구 스윕이 영구 제외 — 요청자를 고쳐도 자동 재시도 없음, [다시 실행]만.
3. 알림 트리거 신설 — 완료 시 Fable gate 1회 대상(받는 사람 격리·고객 미수신·중복 상한).
