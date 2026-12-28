---
paths:
  - "dev-frontend/src/**"
  - "dev-frontend/UI_DESIGN_GUIDE.md"
  - "scripts/e2e/**"
---

<!-- CLAUDE.md 에서 옮긴 규칙 (2026-10-23). 이 경로의 파일을 읽거나 고칠 때 자동으로 실린다. 문장은 옮기기만 했다. -->
# 화면 — 기존 것을 찾아 쓴다·껍데기 공유·액션 버튼

## 새로 만들지 않는다 — **기존 것을 찾아서 쓴다** (2026-09-12 박제)

> Irene: *"업무추가 팝업이 왜 새거야? 기존 업무추가 항목들하고 기능하고 다르고?"*
> *"뭘 개발해도 새로운거 새로운 디자인. 기능형태 ui/ux 마음대로 생성하지마. 동기화도 다 되어야 해."*

**같은 일을 하는 화면이 이미 있으면 그것을 쓴다. 새로 그리지 않는다.**
새로 그리는 순간 필드가 갈리고(한쪽엔 담당자·마감이 있고 다른 쪽엔 없다), 동작이 갈리고,
고칠 때 한 곳만 고쳐진다. 사용자는 같은 기능이 자리마다 다른 것을 **고장으로 읽는다.**

### 절차 (구현 전에)
1. **먼저 찾는다** — `grep -rn "<기능명>" src/` 로 같은 일을 하는 컴포넌트가 있는지.
   있으면 그것을 쓴다. 인라인이라 재사용이 안 되면 **공용으로 빼서** 둘이 같이 쓰게 한다.
2. **껍데기도 이미 있다** — 우측 생성 폼은 `components/Common/CreateDrawer`,
   가운데 모달은 `StandardModal`, 상세 우측 패널은 `components/Common/DetailDrawer`,
   드롭다운 껍데기는 `components/Common/dropdownShell`, 첨부는 `AttachmentField`.
   이걸 두고 `styled.div` 로 새로 그리면 규격이 갈라진다.
3. **새로 만들어야 한다면 그 이유를 코드에 적는다.** "없어서" 가 아니라 "기존 것이 X 때문에 안 맞아서".
4. **동기화** — 같은 자료를 두 화면이 보여주면 **응답 한 곳**을 정본으로 쓴다.
   화면마다 따로 모으면 반드시 갈라진다(2026-09-12 고객 정보: 설정·Q sale·상세·패널 네 벌이 될 뻔했다).

### 2026-09-12 실사례 — 내가 틀린 방식
- 상담에서 "업무 추가" 를 누르면 열리는 창을 **`StandardModal` 로 새로 짰다**(제목+설명 2칸).
  기존 업무 추가(`CreateDrawer` + `QTaskPage` 의 `PanelAddForm`)에는 **프로젝트·담당자·마감**이 있다.
  → 같은 "업무 추가" 인데 어디서 여느냐에 따라 넣을 수 있는 것이 달라졌다.
- 옳은 길: `CreateDrawer` 를 쓰고, QTaskPage 안에 인라인으로 있는 폼을 **공용으로 빼서** 둘이 공유한다.
- AI 생성도 마찬가지 — `components/QTask/AiTaskCreateModal.tsx` 가 이미 있다. 새로 짜지 않는다.

### 2026-09-13 실사례 — 탭 안에 얹는 것도 같은 규칙이다
> Irene: *"프로젝트 > 노트 탭은 문서 랑 완전히 똑같이 해서 Q note 기능 그대로 구현해."*

프로젝트 **문서** 탭은 `<PostsPage scope={{type:'project',…}} />` 로 Q docs 본체를 그대로 얹는다.
그런데 **노트** 탭은 목록만 베껴 그렸다 — 그래서 프로젝트 안에서는 회의록을 만들 수도 고칠 수도 없었다.
같은 기능이 자리마다 다른 것을 사용자는 **고장으로 읽는다.**
→ `QNotePage` 에 `scope` prop 을 넣어 **같은 컴포넌트**를 얹었다. 새 탭에 기능을 넣을 때도 같다:
  **본체에 scope 를 받게 하고 얹는다. 목록을 다시 그리지 않는다.**
- embedded 모드에서 바꿔야 하는 것은 넷뿐이다 — ①선택을 URL 대신 내부 state 로 ②목록 범위
  ③새로 만드는 것의 기본 연결 ④`useTabTitle(…, enabled=false)`(끄지 않고 `undefined` 를 넘기면
  **빈 문자열로 주인의 탭 이름을 지운다**).
- ★ **언마운트가 곧 중단인 기능**(녹음·업로드)은 탭을 옮겨도 트리를 살려 둔다(`$hidden` 으로 감추기).
- **핀으로 올린 문서 탭(doc-:id)도 같다** (2026-10-06, Irene: *"탭메뉴를 누르면 나오는 건 상세페이지야. 버튼도 그대로 나와야지"*).
  본문만 베낀 축소판이라 표 설명·서명본·첨부·버튼이 빠지고 [편집] 이 문서 목록으로 튕겼다 →
  `<PostsPage scope=project pinnedPostId={id} key={tab} />`(고정 모드: 목록 복귀 없음 · `?post` 주소 안 건드림).

---

## 껍데기는 **빼서 같이 쓴다** — 베끼면 갈라진다 (2026-09-14 박제)

> Irene: *"Q sale UI를 Q task 처럼 해줘. … 색상이나 디자인 막 바꾸지 말고 배치를 맞춰봐."* ·
> *"별표 아이콘 들어가는 거라 입력할 때 빨간 라인 들어가는 거 모두 완전히 스타일 기능 완벽히 똑같이."*

2026-09-13 에 Q sale 의 Cue 바 머리말에는 **"모양·자리는 CueTaskBar 와 같다"** 고 적혀 있었는데
실제로는 민트 배경 vs 흰 배경으로 **갈라져 있었다**(memory `feedback_comment_lies_predicate_drifts`).
주석은 사실을 보증하지 않는다. 그래서 이번엔 **값을 옮겨 한 곳에 두었다**:

| 껍데기 | 파일 | 쓰는 곳 |
|---|---|---|
| Cue 바(별표·빨간 테두리·드롭·점 세 개) | `components/Common/cueBarShell.tsx` | Q task · Q sale |
| 연회색 알약 탭 | `components/Common/segmentedToggle.tsx` | Q task(내 업무/전체) · Q sale(상담/고객) |
| 검색 + 라벨 붙은 필터 한 줄 | `components/Common/filterBar.tsx` | Q sale(두 탭) · 신규 목록 화면 |
| 목록 정렬(최신 작성·오래된·최근 수정·이름) + `sortRows` | `components/Common/ListSortSelect.tsx` | Q docs(워크스페이스·프로젝트) · Q info · 프로젝트>정보 |
| «집중 보기» 판(화면 전체 덮기 `focusFullCss` + 44px 줄 `FocusBar` · 나가기 `useFocusShellExit`) — 크게 보기·전체 화면·크게 쓰기 | `components/Common/focusShell.tsx` · 칸을 그 자리에서 띄우는 `FocusBlock.tsx` (2026-10-25 · 12-21 가운데 판 → 화면 전체, 옛 막·판 조각 삭제) | 메일 크게 보기 · 문서 전체 화면 · 업무 설명·결과물 · Q note 메모 · 메일 답장 |
| 떠 있는 메뉴의 자리(아래 모자라면 위로 · 둘 다 모자라면 높이 맞춰 안 스크롤 · 화면 안) | `components/Common/popoverAnchor.placeFloating` 한 함수 — 트리거가 여닫으면 `usePopoverAnchor`(OverflowMenu·ChipPopover) · 목록이 열림을 쥐면 `useFloatingPanel` · 칸 안 메뉴는 `FloatingMenu` 로 감싸 body 에 띄운다 (2026-10-27, Irene «맨 아래 업무에서 드롭다운이 잘려») | 업무 목록 상태·담당자·그룹 · 행 ⋮ · 카드 ⋯ · 대화방 ⋮ · 화자 · 분류 · 문서 글자색. 칸 안 `position:absolute; top:100%` 새 메뉴는 가드 `--category=dropdownclip` 이 막는다 · 손으로 `rect.bottom + N` 자리를 계산하는 새 코드는 가드 `--category=floatplace` 가 막는다(2026-11-23, Irene «아이디 누르면 프로필이 아래 잘려 … 클릭 후 뜨는 화면들 잘리는 일 없게 통합» — 사람 카드·도움말·표 행 메뉴·«/» 명령·달력·메일 주소 메뉴·Cue? 도 이 함수로. `useFloatingPanel` 은 내용이 늦게 차 커지면 다시 잰다) |

- **목록 기본 정렬은 작성일 최신순이다**(2026-10-06 Irene: *"수정될 때 리스트 순서가 바뀌니까 이상해"*). 서버 order 도
  `created_at DESC` — 수정일 순은 사람이 «최근 수정순» 을 고를 때만. 새 목록 화면은 이 셀렉트를 쓴다(«최근 순» 이
  곳마다 수정일/작성일 다른 뜻이던 세 벌을 모았다).

- **옮길 때 값을 바꾸지 않는다.** 색·높이·그림자를 그대로 가져와야 "같게 해 달라" 가 지켜진다.
- **필터 축 이름은 셀렉트 밖에 붙인다** — 안에 넣으면 값을 고르는 순간 축 이름이 사라지고,
  고르기 전에는 **"전체" 세 개**가 되어 무슨 축인지 알 수 없다(Irene: *"전체 전체 전체 이렇게 나오게 하지 말고"*).
- **한 줄 안의 컨트롤은 같은 높이(36px)** 다. 하나라도 다르면 줄이 들쭉날쭉해진다(실측으로 집합이 `{36}` 인지 잰다).
- **우측 정렬은 빈 칸막이(spacer)가 아니라 `margin-left:auto`** — 칸막이로 밀면 줄이 바뀔 때
  버튼이 **새 줄의 왼쪽**으로 떨어진다(1024px 실측 left 20 → 수정 후 right 1004).

### 화면 속 AI 의 이름은 «Cue», 그림은 별 하나 (2026-12-24 · D92 · `docs/CUE_UNIFY_DESIGN.md`)
- 단추 이름 = «Cue + 하는 일»(요약·초안·수정·다듬기·채우기·예측·업무 추가·추가). 이미 뜻이 분명한 이름(업무 추출·번역하기·말로 추가·메일 내용 요약)은 그대로 두고 별만 붙인다.
- 그림은 `components/Common/CueStar.tsx` 하나. ✨ 글자·말풍선·체크박스·새 SVG 를 만들지 않는다(`AiActionButton`·`AiAssistButton` 은 별을 스스로 그린다).
- 한글에서 «Cue 가 · Cue 에게» 처럼 띄어 쓴다. «AI» 는 사용량·한도, 연결된 AI 앱, 동의·약관, 랜딩, 관리자에만.
- «Cue N회» 는 `CueHint`(창·입력줄)·`cueAction` prop(`AiActionButton`·`AiAssistButton`)·`useCueButton` 으로만 — 숫자는 서버가 준다. 새 Cue 기능은 서버 기록 이름과 같은 action 을 넘긴다. MainLayout 없는 새 창에는 `<TitleHoverTip />` 를 둔다(말풍선이 거기서 그려진다).
- 있던 내용을 바꾸는 Cue 는 **먼저 보여 주고 [적용] 때만 저장** — `CuePreviewBox`(글)·`CueEstimateButton`(예측 칩). 만들기 라우트는 저장하지 않는다.
- **«Cue 에게 맡기기» 는 시험 워크스페이스에서만 보인다**(2026-12-28 Irene «지금 기능이 완전하지 않으면 가려» · D113 · 판정 `useCueHandoff` 한 곳 = 서버 허용 목록 `cue_agent`). 업무 상세 담당자 칸에는 두지 않는다. 다시 열려면 — 업무 내용을 보고 **할 수 있는 일일 때만** 하나를 권하고(종류 고르기 없음), 못 하는 일은 단추가 없고, 결과가 진행 100% 로 둔갑하지 않아야 한다. 검사 `run.js --suite cuehidden`.
- «Cue 에게 맡기기» 입구를 더할 때는 `useCueHandoff` 의 `can`·`open`·`dialog` 를 쓴다(보임 판정을 새로 적지 않는다). «Cue 에이전트» 는 그 창의 둘째 선택지다 — 따로 맡기는 단추·창을 만들지 않는다.
- 사람이 누르지 않아도 도는 Cue 일을 새로 만들면 설정 › Cue «Cue 가 알아서 하는 일» 표(`CueAutomationsSection`)에 한 줄 더하고, 그 스위치 옆에 `CueAutomationsLink` 를 둔다.
- 가드 `node scripts/guard-invariants.js --category=cuename`(양성 대조 포함) — 남길 까닭이 있는 문구는 그 허용 목록에 자리로 더한다.

### 이름 앞 아이콘은 한 모양이다
공용 `LetterAvatar`(라운드 박스, 크기×0.28)가 30곳에서 쓰이는데 손으로 만든 아바타 **12곳이 원형**이었다 —
같은 사람이 화면마다 다른 모양이었다. 전부 라운드 박스로 모으고 **가드 `--category=avatarshape`** 로 못을 박았다.
공용 컴포넌트가 있다고 강제되지 않는다(memory `feedback_shared_wrapper_is_not_enforcement`).

---

## 터치에서 고르기는 키보드를 올리지 않는다 (2026-12-23 · Irene «언어 셀렉트할 때 키보드가 올라와 … 모든 셀렉트»)

- **예외 없음** — 셀렉트를 여는 것만으로는 안 올라온다. 규칙은 `PlanQSelect` `resolveSearch` 한 곳(호출부 `isSearchable` 보다 이긴다). 긴 목록(15개 넘음)·새로 만들기·서버 검색 목록은 맨 위 «검색» 줄을 **눌렀을 때만** 키보드.
- 직접 만든 고르기 창(후보가 먼저 보이는 것)의 찾기 칸은 `autoFocus={!isTouchPrimary()}`. 글자를 쳐야만 후보가 나오는 창은 그대로 둔다. 검사 `--suite selectkb`.

---

## UI 규칙 — 액션 버튼 / 중복 제출 / URL 싱크

- **액션 버튼 3톤** (Primary / Secondary / Danger)만 사용. 상태 색을 버튼 배경에 칠하지 말 것. `UI_DESIGN_GUIDE.md` 섹션 1.7.
- **생성/추가/승인 액션은 중복 제출 가드 필수** — `submitting` state + 버튼 `disabled`. Enter 단독 저장 금지 (Ctrl/Cmd+Enter 만 허용) — 예외: 채팅형 한 칸 · **한 칸 + 옆 버튼 한 줄**(Enter = 그 버튼, 2026-11-11). 엔터 판정은 `utils/imeKey` 만(가드 `--category=enterime`). 섹션 1.8.
- **상세/드로어 패널은 URL 싱크** — `?task=:id`, `?client=:id` 등 단수형 쿼리로 싱크. 새로고침·공유 시 컨텍스트 유지. 섹션 1.9.

---

---

## 글 본문 서식은 한 벌이다 — `styles/richTextCss` (2026-12-27 박제)

> Irene: *"메일 보내기 받기 여러 작성폼에서 문서 다른 에디터 다 글의 제목표시 줄간격 등이 통일된 상태에 가독성있게 되어 있어야 하는데 제대로 정돈되어 있지 않은 곳이 너무 많아."*

- **기준**: 본문 0.875rem · 줄간격 1.65 · 문단 사이 0.75em · 제목 2 / 1.5 / 1.25em · 제목은 아래 글에 더 붙는다. 문서 편집기에서 정해 둔 값(10-29 · 11-04)을 전체로 넓혔다.
- 편집기(PostEditor·RichEditor)는 `richTextCss`, 저장된 글 보기 화면은 `richTextViewCss` + `richHtmlForView()`(정화 + 표 스크롤 상자), 서명본은 `signedBodyCss`. 화면은 상자 여백·배경만 적는다.
- 조각은 **글 블록의 바로 위 부모**에 붙인다(간격이 `> * + *`).
- 짝(숫자를 바꾸면 넷을 같이): 화면 `styles/richTextCss.ts` · 받은 메일 `QMail/mailSrcDoc.ts` · 보내는 메일 `services/emailHtmlInline.inlineMailTextStyles` · PDF `utils/richTextCss.js`. 가드 `--category=richtext`.
- 보내는 메일에는 **우리 편집기로 쓴 글과 서명에만** 인라인을 입힌다 — 전달 원문·인용문·완성 문서(뉴스레터)는 손대지 않는다. 글자색은 싣지 않는다(받는 쪽 어두운 화면).

---

## 빈 화면의 만들기 버튼은 ＋ 메뉴와 같은 표에서 나온다 (2026-12-28 박제)

> Irene: *"이거 지금 메뉴에 맞지 않아. 버튼이 … 다른 페이지들도 이 형태 부분 다 옛날 기준이라 기능에 맞게 수정 안된 거 있을거야."*

- 빈 화면에 만들기 버튼을 **따로 적지 않는다** — ＋ 메뉴 표를 그대로 쓴다(`components/QNote/newNoteMenu` `useNewNoteChoices` · `components/Docs/newDocMenu` `DocsEmpty`). 종류가 여럿이면 `EmptyState choices`(카드), 하나면 `ctaLabel`.
- **자료가 없는 것과 검색 결과 0건은 다르다** — 0건이면 `Common/FilteredEmpty`(«검색·필터 지우기»). 목록을 받기 전에는 «없다» 를 그리지 않는다.
- 만들 수 없는 사람(고객·읽기 전용)에게는 만들기 버튼을 보이지 않는다.
