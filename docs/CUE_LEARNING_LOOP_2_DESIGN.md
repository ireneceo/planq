# Cue 학습 루프 2단계 설계 (CUE_LEARNING_LOOP_2)

> 2026-12-05 · Irene «권고대로»(5가지를 Fable 설계 1회로 묶어 시작) · 작성 [Opus] · 상태: **Fable 설계 판정 대기**
> 앞 설계: `docs/KNOWLEDGE_LOOP_DESIGN.md`(2026-07-02 승인 — 공통 원칙 «자동은 제안까지, 확정은 사람» · AI 최소 사용)
> 조사: `.claude/plans/qmx958iu2.md` · 작은 고침 3건은 커밋 8dcea2ad9 로 끝남.

## 0. 왜 — 실측 (개발 DB, 2026-12-04~05)
- 지식 카드(`cue_knowledge`) **0장**. 자동 채굴 조건(완료 업무 `actual_hours>0` 카테고리별 5건) 맞는 업무 54건 중 1건 → 영원히 0장.
- 고객방 Cue 초안 76건 · 승인 11 · **고쳐서 승인 0 기록 가능** — 승인 라우트가 `content` 를 덮어써 **원문이 사라진다**(`routes/projects.js` approve-draft). 거절 7(사람) · 자동 정리 27.
- Q helper workspace 모드 답에는 피드백 버튼이 없다(qhelper 모드만, 7건 중 피드백 0). Q talk 👍/👎(`cue_rating`) 0건.
- «기억해 둬» 를 남길 길 없음. `create_knowledge_item` 은 Q info 항목(사람이 읽는 정보 DB)이지 Cue 지식 카드가 아니다.
- 사람별 선호 기억 없음.

## 1. 공통 계약 (5가지 모두)
1. **확정은 사람** — 자동 경로는 `status='pending'` 까지만. pending 은 프롬프트에 안 실린다.
2. **확정 권한** — 워크스페이스 카드: owner/admin 이 만들거나 수락하면 active, 멤버가 만들면 pending(대표·관리자 수락 대기). **개인 카드: 본인만 만들고 본인에게만 실린다**(즉시 active, 남은 못 봄·못 고침 — owner 도 못 봄).
3. **주입 범위** — 워크스페이스 카드는 지금처럼 **내부 화면(audience internal)에서만**(2026-10-16 Fable 판정 A 유지). 개인 카드는 **그 사람이 묻는 Q helper(personalScope self)** 에서만.
4. **카드 한 장 = 짧은 사실 한 줄**(제목 200 · 본문 2000 상한 그대로). 프롬프트 상한: 워크스페이스 10 + 개인 5 장(질문 관련순 — 8dcea2ad9).
5. **비밀값 금지** — 비밀번호·토큰·키 모양(기존 `create_knowledge_item` 거절 규칙과 같은 검사)은 카드로 못 만든다.
6. **감사** — 만들기·수락·거절·삭제 모두 `cue_knowledge.*` (본문은 싣지 않음, 제목만).

## 2. DB 변경 (마이그레이션 1개, 멱등)
`cue_knowledge` 칸 추가
| 칸 | 타입 | 뜻 |
|---|---|---|
| `scope` | ENUM('workspace','personal') NOT NULL DEFAULT 'workspace' | 개인 카드 구분 |
| `user_id` | INT NULL | scope=personal 일 때 주인(필수). workspace 면 NULL |
| `source` | ENUM 확장: 'auto_mined','user' + **'cue_chat','correction','feedback'** | 어디서 왔나 |
| `kind` | ENUM 확장: + **'preference'**(개인 선호) · **'reply_style'**(답장 말투·형식) | |
INDEX(business_id, scope, user_id, status).

새 테이블 `cue_corrections` (고침 원재료 — 보관 기한 있음)
| 칸 | 뜻 |
|---|---|
| id, business_id(INDEX) | |
| source_type ENUM('chat_draft') | v1 은 고객방 초안만(메일 초안·카드 수정은 2차 — 아래 6절) |
| source_id INT | messages.id |
| action ENUM('edited','rejected') | |
| original_text TEXT | Cue 가 쓴 원문(최대 2000자) |
| final_text TEXT NULL | 사람이 고쳐 보낸 글(거절이면 NULL) |
| user_id | 고친 사람 |
| mined_at DATETIME NULL | 묶음 처리에 쓰인 시각 |
| created_at | INDEX |
**보관: 만든 지 60일 지나면 매일 지운다**(카드로 요약된 것과 무관 — 원문은 학습 재료일 뿐 기록이 아니다). 메시지 원문은 `messages` 에 그대로 있으므로 잃는 것 없음.

## 3. 다섯 가지

### ① «기억해 둬» → 카드 (Cue 대화)
- 쓰기 도구 **`remember_for_cue`**(레지스트리 한 벌 — `services/agent/registry.js`): 입력 `{ title, body, kind: terminology|decision|client_trait|reply_style|custom|preference, scope: workspace|personal }`.
  - Cue 가 «기억해/앞으로는/우리는 항상 ~해» 류 말에 **카드(제안)** 를 낸다 → 사람이 [실행] → 위 1-2 규칙대로 active/pending.
  - 실행 결과 줄: «워크스페이스 지식에 저장됨» / «대표·관리자 확인 뒤 적용» / «내 Cue 기억에 저장됨».
- ★ 외부 AI 앱(ChatGPT·Claude) 에도 같은 도구가 열린다(카탈로그 한 벌 원칙). scope `docs:write` 재사용 vs 새 scope — **Fable 판단 요청 (Q1)**.
- risk LOW · dedupe args · idempotency 기존 그대로.

### ② 고침에서 배우기 (고객방 초안)
- 수집: approve-draft 에서 `edited_content` 가 원문과 다르면, reject-draft(사람 거절)면 `cue_corrections` 1행(본문 2000자 자름). 자동 정리(supersede)는 안 모은다(사람 판단이 아님).
- 묶음: 주 1회(월 05:40 KST, 기존 `initCueKnowledgeCron` 에 붙임) 워크스페이스별 `mined_at IS NULL` 행이 **3건 이상**이면 gpt-4o-mini 1회 — «이 워크스페이스 사람들이 Cue 초안을 어떻게 고치는가» 를 **최대 3장** `kind='reply_style', source='correction', status='pending'` 카드로 제안. 처리한 행 `mined_at` 표시. 입력 상한 20건·건당 600자.
  - 프롬프트: 고객 이름·연락처·금액 같은 **개별 사실은 카드에 넣지 말고 말투·형식·순서 규칙만** 쓰라고 지시 + 결과에서 이메일·전화 패턴 제거(서버).
- ★ **reply_style 카드의 주입 범위 — Fable 판단 요청 (Q2)**: 효과를 보려면 고객방 초안을 쓰는 경로(`cue_orchestrator`, audience client_facing)에 실려야 한다. 지금 계약(Fable 판정 A)은 «고객 대화방 답변에는 카드를 싣지 않는다». 제안: **kind='reply_style' 이고 active 인 카드만** 고객방 경로에 «답장 쓰는 방식» 섹션으로 싣는다(사실이 아니라 형식 규칙 · 대표·관리자가 수락한 것만). 다른 kind 는 지금처럼 내부만.

### ③ 자동 채굴 넓히기 (SQL 만, LLM 0)
지금 `mineWorkPatterns`(실측 시간) 하나뿐이고 조건이 안 맞는다. 더한다:
- **a. 확정 추정 기반 업무 시간** — `task_estimations source='user'` 카테고리별 표본 ≥5(최근 180일) → `work_pattern` pending «○○ 분류 업무는 보통 N시간(사람이 정한 추정 중앙값, 표본 M건)». 실측 카드가 이미 있으면 그 분류는 건너뜀.
- **b. 분류별 주 담당** — 완료 업무 분류별 표본 ≥5 이고 한 사람 비중 ≥60% → `work_pattern` pending «○○ 분류는 주로 △△ 님이 맡는다(최근 180일 N건 중 M건)». (사람 이름 — 내부 전용 카드라 기존 주입 범위 안)
- 같은 근거(meta.key)로 이미 pending/active/rejected 카드가 있으면 다시 안 만든다(rejected 면 90일 뒤에만 다시). 수치가 크게 바뀌면(±30%) pending 갱신 카드.
- 문턱(표본 5·비중 60%·180일) = **판정 기준 → Fable 확인 (Q3)**.

### ④ 개인 기억 (사람별 선호)
- `scope='personal', user_id=본인, kind='preference'`. 만드는 길: ① 의 도구(scope personal) + 설정 화면 «내 Cue 기억» 칸(본인 목록·추가·수정·삭제).
- 주입: Q helper(`routes/cue.js` /help, personalScope self)에서만 `# 내 선호 (이 사람에게만)` 섹션, 최대 5장. 고객방·남의 질문엔 절대 안 실림.
- API: `GET/POST/PUT/DELETE /api/businesses/:bid/cue-knowledge/mine` — where `user_id = req.user.id AND scope='personal'` 고정. 워크스페이스 목록 API(GET)는 **scope='workspace' 만** 돌려준다(지금 GET 은 business 전체 — 개인 카드가 대표에게 새지 않게 술어를 고친다).

### ⑤ 답 피드백 → 워크스페이스
- Q helper workspace 모드 답 아래 «틀렸어요» 한 버튼 → 한 줄 입력(«맞는 내용») → `POST /api/cue/correction { question, answer_excerpt, correct }` → `source='feedback'` 카드(owner/admin 이면 active, 멤버면 pending · kind custom). meta 에 질문 200자.
- 기존 qhelper 모드 도움됨/아님(위키 개선)은 그대로.

## 4. 화면
- 설정 > Cue > 워크스페이스 지식(`CueKnowledgeSection.tsx`): pending 위에 «확인 기다림 N» · 카드마다 출처 표시(직접/대화에서/고침에서/피드백/자동) · 기존 수락·거절 그대로.
- 같은 화면 아래 **«내 Cue 기억»**(본인만 보이는 목록).
- Q helper 답 말풍선: «틀렸어요» 버튼 + 한 줄 입력(i18n ko/en).
- 카드 결과 줄 문구(①).
- 배지: pending 카드는 **배지 안 만든다**(배지 계약 «확인 필요 = 메뉴 배지 합» 에 새 원천 추가 = 큰 변경 — 2차).

## 5. 검증 계획 (구현 뒤 자체 → Fable 완료 검증 1회)
- 격리: 개인 카드 — 다른 멤버·owner 의 GET(워크스페이스 목록·mine)·프롬프트에 0건(양성 대조: 술어 빼면 보임).
- 권한: 멤버 remember → pending · owner → active · 멤버 PUT 수락 403.
- 고침 수집: 초안 고쳐 승인 → corrections 1행(원문≠최종) · 고치지 않고 승인 → 0행 · 사람 거절 → 1행 · 자동 정리 → 0행 · 60일 지난 행 정리.
- 묶음: 시드 3건 → pending reply_style 카드 ≤3 · 결과에 이메일·전화 없음 · 2건이면 안 돎.
- 채굴: 시드로 a·b 문턱 경계(4건/5건, 59%/60%) · 중복 안 만듦.
- 주입: active 만 · pending 0 · 고객방 경로엔 (Q2 판정대로) reply_style 만.
- 실LLM 표본: «앞으로 견적서엔 VAT 별도라고 써» → remember 카드 · 실행 후 다음 질문 «견적서 쓸 때 주의할 거?» 답에 반영.
- 가드: health · guard-invariants · build · e2e tenant.

## 6. 범위 밖 (2차)
- 메일 AI 답장 초안·Cue 카드 «고쳐서 실행» 의 고침 수집 · Q talk 👍/👎 연결 · pending 배지.
- 집계 도구(누가 지연 많나) — Irene 권고 확정: 대표·관리자 전체 / 멤버 본인 것만. 이 설계 다음 차례.
- 의미 검색(임베딩)·모델 상향 — 별도 결정.

## 7. Fable 에게 묻는 것
- **Q1** `remember_for_cue` 를 외부 AI 앱에도 여는가, 여는 scope 는?
- **Q2** reply_style 카드만 고객방 초안 경로에 싣는 예외가 안전한가(조건·형식)?
- **Q3** 채굴 문턱(5건·60%·180일·rejected 90일) 적절한가?
- **Q4** `cue_corrections` 보관 60일 · 고객 원문 저장 자체가 괜찮은가(대안: 원문 대신 diff 만)?
- 그 밖에 빠진 격리·권한 구멍.

---

## 8. Fable 설계 판정 (2026-12-05) — DESIGN-FIX → 아래를 반영해 구현
**Q1** v1 은 외부 AI 앱에 열지 않는다(앱 안 Cue 전용). 레지스트리에 «앱 안 전용» 표시를 두고 가드와 같은 커밋에서 만든다(이름만 빼서 숨기지 않음). 외부 공개는 별도 차례(새 scope·MEDIUM 2단계·외부 경로는 pending 고정).
**Q2** 조건부 허용 — 전용 조회 `business_id=? AND scope='workspace' AND kind='reply_style' AND status='active' AND decided_by IS NOT NULL`(buildKnowledgeBlock 재사용 금지) · 최대 3장·장당 300자 · 섹션 «말투·형식·순서만. 사실·가격·일정·약속 근거 아님. 위 규칙 우선», 기존 Rules 뒤 · 이메일·전화·URL·금액 패턴 검사는 reply_style 로 저장·수락·kind 변경되는 모든 길에서 서버 400 · reply_style 은 누가 만들든 pending 시작 · 수락·kind 변경 때 화면 ConfirmDialog «고객에게 가는 답에 쓰입니다» · 감사 customer_facing:true.
**Q3** 5건·180일·rejected 90일 유지. 주 담당(b)은 `표본 ≥8 AND 그 사람 ≥5 AND 비중 ≥60%` + 활성 사람 멤버 ≥2 인 워크스페이스만 · 나간 멤버로 카드 안 만듦 · active 본문 조용히 안 바꿈, 근거 key 당 pending 갱신 최대 1장 · 기존 mineWorkPatterns 도 meta.key + rejected 90일(매주 재제안 결함).
**Q4** 원문·최종문 저장, 60일 상한 허용(diff 안 기각).
**차단**
1. `/help` 카드 주입 술어 = `audience==='internal' && internalAsker`(고객이 workspace 모드로 카드를 받는 길) · 개인 카드는 + `personalScope==='self' && userId` · correction·remember 핸들러는 멤버 이상만.
2. `scope` 술어를 cue_knowledge 읽고 쓰는 모든 곳에 — getActiveCards·PUT/DELETE·채굴 중복 = `scope='workspace'` · 개인 = `scope='personal' AND user_id=:me AND business_id=:bid` · 불변식 personal ⇔ user_id NOT NULL ⇔ kind='preference'(모델 validate + 핸들러).
3. active/pending 판정은 서버가 역할로 — 도구 입력에 status 없음 · 판정 함수는 `services/actions/` 한 곳 · 제안 카드는 제목·본문 전문.
5. cue_corrections 수집 = `ai_mode_used='draft'` + 고객 채널 + 사적 방 아님 · 원문은 update 전에 · edited = trim 다름.
6. 대화 영구 삭제·워크스페이스 정리 때 corrections·개인 카드 같이 지움 · mined_at 찍힌 행은 다음 일일 정리에서 삭제, 미처리만 60일 · 읽기 API·화면·도구 없음 · 묶음 LLM 워크스페이스별 1회, deleted_at IS NULL, cue_usage·한도 안.
7. 비밀값 검사 새로 정의(이름 패턴 뒤 값 · sk-·Bearer·JWT · 긴 무작위열) + 양성·음성 대조.
**비차단** 개인 카드 «대표도 못 봄» UI 문구 · correction 카드 본문 = correct 만(question·answer 는 meta 200자, 프롬프트 X) · helpLimiter · 개인 블록 «이 사람의 선호 — 사실 아님» 분리 · 검증에 client /help 0건·대표 개인 id PUT/DELETE 404·auto 고객방 reply_style 외 0·사적 방 고침 0·대화 삭제 뒤 0.
**순서** ① 마이그레이션+차단1·2 커밋 ② 개인 기억+remember(앱 안) ③ 피드백 ④ 채굴 ⑤ 수집·삭제 연동 ⑥ 묶음 LLM+reply_style 고객방 → Fable 완료 검증 1회.
