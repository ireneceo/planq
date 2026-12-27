# UI/UX 통합 디자인 가이드

> **이 문서는 모든 새 기능 개발 시 반드시 참조해야 합니다.**
> 기준 페이지: PlanQ Pages (DashboardPage, BusinessPage, MembersPage)
> **색상 사용:** `COLOR_GUIDE.md` 참조 — 허용된 색상만 사용. 이모지 아이콘 사용 금지.

---

## 0-A. 통합 기준 페이지와 우선순위 (2026-09-16)

PlanQ 프론트엔드의 시각적 통일 기준 페이지는 **Q Task, Q Talk, Q Docs**다. 신규 화면이나 기존 화면을 정비할 때 이 세 영역에서 실제 사용량이 높고 완성도가 높은 구현을 기준으로 삼는다.

기준이 서로 다르면 다음 순서로 결정한다.

1. 같은 목적의 공통 컴포넌트 중 **가장 많이 사용되는 구현**
2. 같은 사용 목적이라면 **완성도 높은 페이지(Q Task·Q Talk·Q Docs)의 구현**
3. 그래도 다르면 PlanQ 공통 컴포넌트와 이 가이드의 토큰
4. 그래도 판단되지 않으면 새 변형을 만들지 말고 사용자 또는 Fable의 결정을 받는다

### 통일 대상

- 페이지 셸, 패널 헤더, 목록·상세 레이아웃과 반응형 전환
- 버튼 톤·크기·높이·간격·로딩 상태
- 모달, ConfirmDialog, 드로어, 모바일 bottom sheet 등 오버레이
- 입력·셀렉트·탭·필터·검색·빈 상태·에러 상태
- 제목·본문·메타 텍스트, 배지, 아이콘, 여백과 정렬
- hover/focus/pressed/disabled 상태, 키보드 조작, 닫기 방식

### 구현 원칙

- 시각적 차이만 있는 로컬 styled 컴포넌트·팝업·버튼을 새로 만들지 않는다. 기존 공통 컴포넌트와 토큰을 우선 사용한다.
- 같은 역할의 구현이 여러 개면 새 구현을 기준으로 삼지 말고, 기준 구현에 맞춰 통일한다.
- 공통 컴포넌트의 동작·접근성·권한 계약은 바꾸지 않고 시각 규칙만 통일한다.
- `alert`, `window.confirm`, 임의 토스트, 페이지별 커스텀 팝업, 임의 버튼 색상·높이는 금지한다.
- 데스크톱만 맞추지 말고 모바일·태블릿에서도 같은 기준이 유지되는지 확인한다.
- 디자인 통일 작업은 소스·DB·API·배포 설정을 변경하지 않는다.
### 디자인 작업의 자동 마무리

디자인 범위로 수행한 작업은 Codex가 자기 변경을 직접 검증한 뒤 저장·개발완료까지 자동 처리한다. 개발 기능이나 구조 변경이 없으면 별도 승인 대기로 작업 섹션을 열어 두지 않는다.

- 프론트엔드 빌드와 변경 범위 검증을 실행한다.
- 작업 주체별 변경 기록과 검증 결과를 남긴다.
- 커밋·푸시·백업까지 처리한다.
- 배포는 하지 않는다. 배포는 Claude Code가 별도 지시와 절차에 따라 수행한다.
- 검증에서 발견된 기존 시스템 문제는 임의 수정하지 않고 완료 보고에 분리 기록한다.

### 검토 체크

각 화면을 검토할 때 기준 페이지와 나란히 비교하고 다음을 기록한다.

- 기준 컴포넌트와 다른 점
- 기준으로 선택한 근거(사용량 또는 완성도)
- 수정한 시각 요소
- 모바일·태블릿·데스크톱 확인 결과
- 동작 변경 없음 여부

## 0. 글자 크기는 rem 이다 (2026-08-30 — px 금지)

**`font-size` 를 px 로 쓰지 않는다.** 앱 전체가 rem 이고, 루트 배율 하나가 글자만 키운다.

```css
/* ❌ 금지 — 이 요소만 배율을 안 따라간다 */
font-size: 13px;

/* ✅ */
font-size: 0.8125rem;    /* 13px */
```

- 배율 정의: `dev-frontend/src/index.css` → `html { font-size: calc(16px * var(--planq-font-scale, 1)) }`
- 적용 단일 착지점: `services/fontScale.ts` (설정: 내 프로필 > 글씨 크기, 기기별 localStorage)
- **신규 코드는 `theme/tokens.ts` 의 `TYPE` 을 쓴다** — caption 0.6875 / meta 0.75 / body 0.8125 /
  bodyLg 0.875 / title 1 / pageTitle 1.125 rem
- **가드 `fontpx` 가 fail-closed 로 막는다**(베이스 0). styled 선언·JSX 인라인·중괄호·동적
  보간·`font:` 축약형 5형태 모두 잡는다 — 반증 완료.
- 아이콘·여백·고정 px 높이는 **안 커진다**(의도) — 그것까지 키우는 것은 화면 확대이고
  좁은 폰에서 유효 가로폭을 깎는다.
- **폰 입력칸은 최소 1rem(16px)** — iOS 가 16px 미만 입력칸 포커스 시 화면을 자동 확대한다.
  `textarea`·`select` 는 `:not()` 3연쇄로 특이도를 맞춰야 styled 클래스를 이긴다.

> 아래 예시 코드에 남아 있는 `font-size: NNpx` 표기는 **옛 문서**다. 실제 코드는 전부 rem 이며,
> 새로 쓸 때는 위 규칙을 따른다.

---

## 0-B. 상세는 못 불러오면 **말을 한다** (2026-08-30)

상세 로드 실패(404·403·429·500·네트워크 순단)를 조용히 삼키지 않는다. 침묵은 사용자에게
**"눌렀는데 아무 일도 안 일어났다"** 로 보인다.

```tsx
import DetailFallback from 'components/Common/DetailFallback';
import { useDetailResource } from 'hooks/useDetailResource';
import { isOtherWorkspace } from 'utils/workspaceMatch';
// status: 'loading' | 'ready' | 'not_found' | 'forbidden' | 'error' | 'other_workspace'
<DetailFallback status={status} onRetry={retry} onBack={close} />

// 2026-09-11 — id 로 불러온 항목이 지금 워크스페이스 것이 아니면 **내용을 그리지 않고** 전환 안내
if (isOtherWorkspace(entity.business_id, user.business_id)) { setOtherBiz(entity.business_id); setStatus('other_workspace'); return; }
<DetailFallback status="other_workspace" businessId={otherBiz} />   // 소속이면 "○○(으)로 전환해서 열기"
```

- **`apiFetch` 는 throw 하지 않는다** — 반드시 `r.status` 를 본다
- 상세 URL 파라미터는 `hooks/useDetailParam` 하나로 — 화면마다 만들면 갈라지고,
  안 만든 화면은 **딥링크가 죽는다**(실제로 파일·고객이 그랬다)
- 카나리 `node scripts/e2e/run.js --suite detailopen` 가 지킨다 — **침묵이 실패**
- **다른 워크스페이스 항목은 배너를 얹지 말고 내용 자체를 안 그린다** — 한 화면 한 워크스페이스(CLAUDE.md 워크스페이스 단일 정본 계약).
  적용: 업무 드로어 · 프로젝트 · 문서 · Q Note · 메모 · Q Talk · 자료정리. 새 상세 화면도 같은 두 줄
- **URL 에 현재 워크스페이스를 넣어 부르는 상세는 404 가 온다** — 그때 "찾을 수 없음" 전에 한 번 묻는다:
  ```tsx
  if (r.status === 404) { const other = await findOtherWorkspaceOf('invoice', id, bizId); setStatus(other ? 'other_workspace' : 'not_found'); }
  // 목록에서 골라 여는 화면(캘린더·청구서)은 한 벌로:
  const direct = useDirectDetail<ApiInvoice>('invoice', selectedId, url, bizId, loading || !!listed);
  <DetailFallbackDrawer state={direct} onClose={close} />
  ```
  적용: 캘린더 · 메일 · Q info · 파일 · 청구서 · 고객. 서버 판정은 `/api/entity-workspace/:kind/:id` 한 곳(내용 없이 business_id 만)

## 0-B-2. 검색 결과는 **왜 떴는지** 보여준다 (2026-09-11)

Irene: *"검색된 단어 키워드 색상 표시해서 알게 해줘. 모든 검색 결과에서 동일하게 적용해."*

```tsx
import HighlightText from 'components/Common/HighlightText';   // <mark> — dangerouslySetInnerHTML 금지
import MatchReason from 'components/Common/MatchReason';       // "본문에서 찾음 · …발췌…" 한 줄
import { pickMatch } from 'utils/searchMatch';                 // 서버와 같은 매칭 규칙(NFC·공백무시·토큰 ≤4)

<Title><HighlightText text={row.title} query={q} /></Title>
{(() => { const hit = pickMatch([{ field: 'title', text: row.title, shown: true }, { field: 'body', text: row.body }], q);
  return hit && !hit.shown ? <MatchReason field={hit.field} snippet={hit.snippet} query={q} /> : null; })()}
```

- 행에 **보이는 칸**은 강조만, **안 보이는 칸**(본문·발신자·태그·프로젝트명)에서 맞았으면 `MatchReason`
- 서버 검색은 `match: { field, snippet }` 을 준다 — 본문 원문·secret 값은 절대 싣지 않는다
- 매칭 규칙을 화면에서 따로 만들지 않는다 — 서버와 어긋나면 결과는 떴는데 아무것도 안 칠해진다

---

## 0-C. 배경 갱신은 **화면을 바꾸지 않는다** (2026-09-01)

소켓 broadcast·visibility 복귀로 도는 갱신은 **데이터만** 새로 받는다. 그 갱신이 화면을
로딩으로 덮거나 지우면, 그 안에서 하던 일(편집·스크롤·열어둔 패널)이 **언마운트로 사라진다.**

```tsx
const load = useCallback(async (opts?: { silent?: boolean }) => {
  const silent = opts?.silent === true;
  if (!silent) setLoading(true);           // ① 배경 갱신은 loading 을 건드리지 않는다
  ...
  const failed = (st: DetailStatus) => { if (!silent) { setDetailStatus(st); setProject(null); } };
  ...                                      // ② 배경 갱신 실패는 화면을 지우지 않는다
} finally { if (!silent) setLoading(false); }
}, [id]);

useVisibilityRefresh(useCallback(() => { void load({ silent: true }); }, [load]));
onSocket('x:updated', () => void load({ silent: true }));

// ③ 로딩 화면은 보여줄 것이 없을 때만
if (loading && !project) return <PageShell title="로드 중..."><Empty>로드 중...</Empty></PageShell>;
```

- **④ 안 쓰는 이벤트는 듣지 않는다.** 화면이 렌더하지 않는 자원의 이벤트로 전체를 재조회하면
  낭비이자 사고다. 실측: 프로젝트 상세가 `post:*` 마다 전체를 다시 불러 글 쓰는 중 **130건/분**
  (제거 후 30건/분), 그 재조회가 곧 **편집창을 죽인 반응**이었다.
- 실사례 — Irene "프로젝트>문서에서 편집이 임시저장된 다음 닫혀버려": 기존 문서 자동저장 PUT →
  `post:updated` 방송 → 부모(`QProjectDetailPage`)가 자기 재조회 → `if (loading) return <로드 중…>` →
  `PostsPage` 언마운트. **내 저장이 내 편집창을 죽였다.** 신규 초안은 방송을 안 해
  (`routes/posts.js:903`) "기존 문서만" 이라는 경계가 생겼고, 그 경계가 원인의 경계였다.
- 판정은 **실브라우저로** — 정적 검사로는 안 잡힌다. 옛 코드 240 표본 중 231회 닫힘 → 0회.

---

## 1. 필수 규칙

### 1.1 브라우저 alert() 절대 금지

```javascript
// ❌ 절대 금지
alert('Success!');
window.alert('Something');

// ❌ 성공 메시지도 표시하지 않음
if (response.success) {
  alert('Saved successfully'); // 금지
}
```

### 1.2 성공 메시지 처리

```javascript
// ✅ 올바른 방법: 성공 시 알림 없이 처리
if (response.success) {
  setShowModal(false);  // 모달 닫기
  fetchData();          // 데이터 리프레시
  // 끝. 성공 메시지 표시 안함
}
```

### 1.3 에러 메시지 처리

```javascript
const [formError, setFormError] = useState<string | null>(null);

if (!response.success) {
  setFormError(response.message || 'Failed to save');
  return;
}
setFormError(null);
```

```jsx
{formError && <ErrorMessage>{formError}</ErrorMessage>}
<Button variant="primary" onClick={handleSubmit}>Save</Button>
```

### 1.4 삭제 확인

```javascript
// ✅ ConfirmDialog 컴포넌트 사용 (window.confirm 금지)
```

### 1.4-B 권한 부재 — "읽기 전용" 뱃지 (2026-05-10 사이클 N+5)

권한 분기로 편집 막힌 필드는 **회색 pill 뱃지로 시각화** + RichEditor/Input `readOnly`. disabled 처럼 보이는 것보다 명확.

```tsx
{!canEditBody && <ReadOnlyHint>{t('detail.readOnly', '읽기 전용')}</ReadOnlyHint>}
<RichEditor value={...} readOnly={!canEditBody} ... />

const ReadOnlyHint = styled.span`
  font-size:11px; font-weight:500;
  color:#94A3B8;            /* Text Tertiary */
  background:#F1F5F9;       /* Slate 100 */
  border-radius:10px;
  padding:2px 8px;
`;
```

본문 안 링크는 `RichEditor` 의 `Link.openOnClick: true + target='_blank'` 정책으로 **편집 권한 무관 항상 새 탭**. 권한 매트릭스는 `docs/PERMISSION_MATRIX.md` 참조.

### 1.4-C 자동값 vs 사용자값 시각 구분 — 회색 italic vs 검정 (2026-05-11 사이클 N+6)

시스템이 자동 채운 값 (AI 예측, 자동 누적 등) 과 사용자 직접 입력값을 시각적으로 구분.

```tsx
const NumInput = styled.input<{$ai?: boolean}>`
  color: ${p => p.$ai ? '#94A3B8' : '#0F172A'};
  font-style: ${p => p.$ai ? 'italic' : 'normal'};
  &:focus { color: #0F172A; font-style: normal; /* 편집 진입 = 즉시 검정 = 확정 시그널 */ }
`;
<NumInput $ai={source === 'ai' || source === 'auto'} ... />
```

규칙:
- 회색 italic = 시스템 자동값 (사용자 미확정)
- 검정 normal = 사용자 명시 입력 (확정)
- 사용자가 input 클릭하면 자동 검정 톤 전환 (별도 "확정" 버튼 X — 마찰 회피)
- tooltip: `"AI 자동 예측 — 직접 입력하면 확정됩니다"` 또는 `"진행 시작·완료 시 자동 누적 — 직접 입력하면 확정됩니다"`

적용처: Q Task 의 estimated_hours (`latest_estimation_source`) / actual_hours (`actual_source`).

### 1.4-D 라이브 dot indicator — 진행 중 시그널 (2026-05-11)

작업 중 status (in_progress 등) 일 때 라벨 옆 작은 ● dot + pulse 애니메이션 (Apple Watch 스톱워치 패턴). actual_hours 같은 시간 누적 필드에 의미.

```tsx
const InProgressDot = styled.span`
  display:inline-flex; align-items:center; gap:4px;
  font-size:10px; font-weight:600; color:#DC2626;
  > span { width:6px; height:6px; border-radius:50%; background:#DC2626; animation: pulse 1.4s ease-in-out infinite; }
  @keyframes pulse { 0%,100% { opacity:1; transform:scale(1); } 50% { opacity:0.4; transform:scale(0.8); } }
`;
```

위치 원칙: input row 안이 아니라 **라벨 옆** (input row 폭 영향 0, 인접 셀 wrap 차단).

### 1.4-E 자동 작동 안내 상시 노출 (2026-05-11)

자동으로 작동하는 기능 (시간 누적, AI 예측, status 자동 전환) 의 안내는 **tooltip 의존 금지** (모바일/터치 환경에서 발견 불가). caption 박스로 상시 inline 노출.

```tsx
const TimeAutoHint = styled.div`
  display:flex; align-items:center; gap:6px;
  margin-top:8px; padding:6px 10px;
  background:#F8FAFC; border:1px solid #F1F5F9; border-radius:6px;
  font-size:11px; color:#64748B; line-height:1.4;
`;
// 예: "진행 시작·완료 시 실제 시간이 자동 누적됩니다 (직접 입력하면 확정)"
```

조건부 강조 (예: 100% 도달 + reviewer 있음) 안내는 Primary teal 톤 (`#F0FDFA` bg + `#0F766E` text + `#5EEAD4` border) — 강조이지만 경고 아님.

### 1.4-F 모바일 bottom sheet — 풀스크린 모달 대체 (2026-05-11)

모바일 (≤640px) 에서 모달/picker 가 풀스크린이면 답답. **75vh bottom sheet** (Slack/Apple 정석) 사용.

```tsx
const Backdrop = styled.div`
  /* desktop: center modal */
  display:flex; align-items:center; justify-content:center; padding:20px;
  /* mobile: bottom sheet */
  @media (max-width: 640px) {
    align-items: flex-end; justify-content: stretch; padding: 0;
  }
`;
const Dialog = styled.div`
  border-radius:14px; max-width:560px; max-height:90vh;
  @media (max-width: 640px) {
    max-height: 75vh; height: auto;
    border-radius: 16px 16px 0 0;
    padding-bottom: env(safe-area-inset-bottom);
    animation: pq-sheet-up 0.22s ease-out;
  }
  @keyframes pq-sheet-up {
    from { transform: translateY(100%); }
    to   { transform: translateY(0); }
  }
`;
```

이점: 작업 영역만 75% 차지 + 위쪽 컨텍스트 25% 살짝 보여 사용자가 "어디서 호출했는지" 인지 유지. iPhone 노치 safe-area 보정.

### 1.4-G 모바일에서 hover-only 패턴 금지 (2026-05-11)

`opacity:0` + `parent:hover & { opacity:1 }` 같은 hover 등장 패턴은 **모바일에서 영영 안 보임**. 모바일 분기 필수.

```tsx
const ActionBtn = styled.button<{$active?: boolean}>`
  opacity: ${p => p.$active ? 1 : 0};
  ${ParentRow}:hover & { opacity: 1; }
  /* 모바일/터치: hover 없으니 항상 노출 */
  @media (hover: none), (max-width: 1024px) { opacity: 1; }
`;
```

적용 사례: QTalk LeftPanel PinBtn (즐겨찾기 별표) — 데스크탑은 hover-only 노이즈 최소화 / 모바일은 outline 별표 항상 노출.

### 1.5 이모지/아이콘 금지

- 페이지 내 안내 메시지에 이모지 사용 금지
- 국기 이모지(🇰🇷 🇺🇸 등) 사용 금지 — 언어는 텍스트("한국어", "English")로
- 아이콘 필요 시: `components/Common/Icons.tsx` (Feather-style stroke SVG, 사이드바와 동일 디자인 시스템)
- 텍스트만으로 명확하게 전달

### 1.6 셀렉트(드롭다운) — PlanQSelect 강제

- 모든 셀렉트는 `components/Common/PlanQSelect.tsx` 사용
- raw `<select>`, styled `select`, react-select 직접 import 금지 — 헬스체크 린트가 차단
- 검색 가능, 멀티 셀렉트, 아이콘/설명 옵션 지원
- **옵션이 많은 리스트 (시간, 50+ 항목)**: `density="compact"` prop 추가해 옵션 패딩 절반 (10px 12px → 5px 10px)

### 1.6-A 체크박스·라디오 — 전역 한 벌 (2026-10-07, 운영 #459)

- 네이티브 `<input type="checkbox|radio">` 는 `src/index.css` 의 `:where(...)` 규칙이 **우리 모양**으로 그린다
  (16px 둥근 사각 · 회색 `#CBD5E1` 테두리 → 체크 시 민트 `#14B8A6` 채움 + 흰 체크 · focus 링 · disabled 0.5).
- 화면마다 `accent-color` 나 크기를 다시 적지 않는다. 특별한 모양이 필요하면 그 화면에서 직접 그린다 —
  `:where()` 는 우선순위 0 이라 화면 스타일이 항상 이긴다(문서 할 일 목록 `editorChecklist` 선례).
- 켜고 끄는 **설정**은 체크박스가 아니라 스위치(`switchShell`)다.

### 1.6-B 한 줄 안의 컨트롤 높이 — **머리줄 32 / 필터줄 36** (2026-09-14 실측 박제)

> Irene: *"머리줄 버튼 통일."*

**한 줄에 나란히 선 컨트롤은 높이가 같아야 한다.** 그런데 이 저장소에는 **줄이 두 종류**이고
기준값이 다르다 — 섞으면 줄이 들쭉날쭉해진다.

| 줄 | 높이 | 쓰는 것 |
|---|---|---|
| **머리줄** (`PanelHeader` 액션 칸 · 주 액션이 선 줄) | **32px** | `components/Common/headerCta.tsx` (`HeaderCta`) · `SegmentedToggle` · `ActionButton size="xs"` · `AiActionButton size="sm"` |
| **필터줄** (`components/Common/filterBar.tsx`) | **36px** | `SearchBox` · `FilterSlot` 셀렉트 · `CheckFilter` |

- **`HeaderCta` 에 높이 prop 은 없다.** 폭 prop 을 없앤 `DetailDrawer` 와 같은 처방이다 —
  호출부가 규격을 정하면 반드시 갈라진다.
- **36 으로 올리는 길은 이미 재 봤고 깨진다** — `AiActionButton` 의 `sm` 을 36 으로 올리면
  현재 `{32}` 인 /docs 머리줄과 /knowledge 데스크탑이 갈라진다. 머리줄 정본은 32 다.
- **알약 탭(`SegmentedToggle`)은 높이를 명시한다.** 높이를 안 적고 padding 만 주면 글자 줄높이가
  높이를 정해 **37px**(폰에서 글자를 숨기면 30px)이 된다 — 옆 버튼과 5px 어긋났던 실제 원인이다.
- **베끼지 말고 상속한다** — 프로젝트의 `ViewTabs` 는 `styled(SegmentedToggle)` 로 상속하고
  활성 글자색만 덮는다.
- 회귀는 기계가 막는다: `node scripts/e2e/run.js --suite headerrow`
  (3화면 × 3폭 × 4항목 — CSS 가 합쳐진 뒤에만 존재하는 값이라 정적 검사로는 못 잡는다).

### 1.7 액션 버튼 3톤 규칙 (필수 — 2026-04-19 표준화)

**버튼은 딱 3종류만 사용한다. 상태 색(단계별 색상)을 버튼 배경으로 쓰지 말 것.**

| 톤 | 용도 | 스타일 |
|------|------|--------|
| **Primary** | 긍정 CTA (확인/저장/승인/완료/Ack/진행 시작 등) | 배경 `#14B8A6` (Primary 500), 호버 `#0D9488` (Primary 600), 흰 글자 |
| **Secondary** | 취소/닫기/보조 액션 (Cancel review 등) | 흰 배경 + `#CBD5E1` outline + `#334155` 글자 |
| **Danger** | 파괴적/부정 액션 (수정 요청, 결정 취소, 삭제) | 흰 배경 + `#FECACA` outline + `#DC2626` 글자, 호버 시 `#FEF2F2` 배경 |

**상태 색상(Teal/Blue/Coral/Gray)은 뱃지·진행바·드롭다운 옵션 같은 읽기 전용 UI에만 사용.**

**근거**: 다양한 상태 색으로 버튼을 칠하면 한 화면에 6~7색 버튼이 섞여 디자인이 난잡해지고, 브랜드 톤(Teal/Coral)이 희석됨. Phase C 초기 구현 후 Irene 피드백으로 통일.

### 1.8 중복 제출 방지

모든 "생성/추가/승인" 성격의 액션은 연타·중복 실행을 막아야 한다.

```tsx
const [submitting, setSubmitting] = useState(false);
const submit = async () => {
  if (submitting) return;                    // 가드 1
  setSubmitting(true);
  try { /* POST */ } finally { setSubmitting(false); }
};

<Btn onClick={submit} disabled={submitting}>  {/* 가드 2 */}
  {submitting ? '저장 중...' : '저장'}
</Btn>
```

**Enter 키로 저장 트리거 금지.** 멀티필드 폼에서 Enter는 오타·연타·IME 조합 과정에 쉽게 발화 → 의도치 않은 조기 제출. 필요한 경우 **Ctrl/Cmd+Enter**만 허용.

#### 예외 — **채팅형 한 칸 입력은 Enter 로 보낸다** (2026-09-14, Irene 지시)

> Irene: *"입력란 + Enter 전송. 모든 곳 동일한 형태야. 다른 곳도 찾아서 수정해."*

위 금지는 **여러 칸을 채워 한 번 제출하는 폼**의 규칙이다. 칸이 하나뿐이고, 짧은 글을 여러 번
보내며, **보낸 뒤 본인이 바로 지울 수 있는** 입력은 성격이 다르다 — 거기서 ⌘+Enter 를 요구하면
"보내는 방법을 모르는 칸" 이 된다. 해당하는 것: **메모·이슈 스레드**(`components/Common/NoteThread`)
· Cue 바(`CuePanelSection`) · 채팅 입력.

이 예외를 쓸 때 지켜야 할 것:
- **줄바꿈은 Shift+Enter** (채팅 표준). 줄바꿈 길이 아예 없으면 안 된다.
- **IME 가드는 필수** — `utils/imeKey.isEnterAction`. 한글은 Enter 가 마지막 음절을 확정하는
  키이기도 해서, 가드가 없으면 "안녕하세" 까지 쓴 글이 전송된다
  (memory `feedback_ime_enter_needs_guard`).
- **안내 문구가 동작과 같아야 한다** — 칸의 placeholder 에 "Enter 저장 · Shift+Enter 줄바꿈".
  2026-09-03 에 동작은 Enter 인데 안내만 ⌘/Ctrl+Enter 로 남아 있던 전례가 있다.
- **폼의 제출 버튼에는 적용하지 않는다.** 되돌리기 어려운 것(승인·발송·결제·삭제)은 종전대로.

#### 한 칸 + 바로 옆 버튼 한 줄은 Enter = 그 버튼 (2026-11-11, Irene «버튼 엔터값 모두»)

칸 하나(또는 «주소 + 선택 이름» 처럼 한 줄에 붙은 칸)와 그 옆 버튼 하나뿐인 줄 — 목록에 하나 더하기·
이름 고쳐 저장·진단 실행·폴더 만들기 — 은 Enter 가 그 버튼과 같다. 버튼이 비활성인 조건(빈 칸·처리 중)을
Enter 도 똑같이 지킨다. 되돌릴 수 있는 것만(외부 발송·결제·삭제·워크스페이스 생성처럼 여러 단계가 붙은 것은 제외).
적용: 메일 도메인 규칙 추가·고치기 · 보내는 주소 추가·고치기 · 공유 받기 새 폴더 · Drive 폴더 이름 · API 토큰 발급 · 메일 인증 진단.

**엔터 판정은 `utils/imeKey` 한 곳** — `e.key === 'Enter'`·`nativeEvent.isComposing` 직접 비교는
가드 `node scripts/guard-invariants.js --category=enterime` 이 막는다(2026-11-11, 0건에서 시작).

### 1.9 상세/드로어 패널은 URL 싱크

"리스트 클릭 → 우측 상세" 같은 패널은 새로고침 시 상태가 사라지면 안 됨. URL 쿼리로 싱크:

```tsx
// 열기
const sp = new URLSearchParams(location.search);
sp.set('task', String(taskId));
navigate(`${location.pathname}?${sp}`, { replace: true });

// mount 시 복원
const initialId = new URLSearchParams(location.search).get('task');
```

- 파라미터명: 단수형 엔티티 (task, client, project …)
- 닫기 시 파라미터 제거
- `replace: true` 로 뒤로가기 스택 오염 방지
- **폰(≤640)에서 상세 패널은 앱 헤더를 덮는 전면**이다(2026-10-05). 상단 기준선은 `--pq-panel-top`(`theme/layout.panelTop`) —
  폰 = 상태바 아래, 태블릿·데스크탑 = 크롬 아래. 닫기·돌아가기는 패널 머리에 두고, 뒤로 가기는 `useBackToClose` 로 패널만 닫는다.
  앱 헤더(z 100)보다 낮은 패널은 폰에서 `--pq-z-overlay` 로 올린다. 가운데 모달·드롭다운은 이 규칙 밖(크롬 아래).
- **«이 사람에게 서명시키는» 링크는 서명 창까지 연다** — 문서만 열고 끝내지 않는다(`?sign=<요청 id>`, `SignatureProgressSection` 이 버튼과 같은 판정으로 연다).

### 1.10 메시지·발화 번역 표시 (Q note 패턴 — 2026-04-28)

대화/회의 등에서 양 언어 동시 표시가 필요할 때 — 원문 위, 번역 아래 옅은 회색 박스.

```tsx
<MessageText>{m.body}</MessageText>
{translated && <TranslatedText>{translated}</TranslatedText>}
```

표준 styled (Q talk `ChatPanel`, Q note 의 transcript 동일 톤):

```tsx
const TranslatedText = styled.div`
  margin-top: 4px;
  padding: 6px 10px;
  font-size: 13px;          /* 원문보다 1px 작게 */
  color: #64748B;           /* Text Subtle */
  background: #F8FAFC;      /* BG Secondary */
  border-left: 2px solid #CBD5E1;  /* Border Strong */
  border-radius: 6px;
  line-height: 1.5;
  white-space: pre-wrap;    /* 줄바꿈 보존 필수 */
`;
```

규칙:
- **`white-space: pre-wrap` + `word-break: break-word` 필수** — 번역에 줄바꿈/들여쓰기 보존
- **원문 자체에도 `white-space: pre-wrap`** — 사용자 입력 줄바꿈 보존 (`Shift+Enter`)
- 토글 OFF 면 번역 박스 자체 미렌더 (원문만)
- 빈 번역 ("" 또는 원문과 동일) 은 표시 X — robust filter

번역 데이터 정책:
- 메시지 발송 시 백엔드 비동기 LLM 호출 → DB 저장 → Socket.IO `message:translated` 이벤트 push
- 클라는 message:new 즉시 표시 (translations null) → message:translated 도착 시 갱신
- 폴링 fallback: 메시지 발송 4초 후 GET /messages 1회 — Socket.IO 못 받았을 때 보장
- 진입 시 GET 응답에 이미 translations 들어있으면 즉시 양 언어 표시

스크롤 정책:
- 채팅방 진입 → 무조건 마지막 메시지 (localStorage 위치 복원 X)
- 본인 메시지 발송 → 무조건 sticky-to-bottom (거리 무시)
- 타인 메시지 도착 → 거리 120px 이내면 따라감
- 번역 도착 (메시지 카드 높이 증가) → 200px 이내면 따라감 (가려지지 않게)

---

### 1.11 문서 본문의 **표는 기본으로 폭을 채운다** (2026-09-13)

> Irene: *"문서에 표가 왜 내용까지만 테두리가 생기고 좌우 열이 자동 맞춤이 안되는 거야?
> 기본 반응형 안잡아줘?"* · *"표를 좌우로 맞추면 열이 잘 나눠져야 하는데 우측이 빈 여백이 되어 버리는데?"*

| 상황 | 계약 |
|---|---|
| 표를 넣었을 때 | **본문 폭을 채우고 열이 고르게** 나뉜다. 아무것도 안 눌러도 그래야 한다 |
| 열이 많아 다 못 들어갈 때 | 눌러 넣지 않고 **래퍼 안에서 가로 스크롤**(글자가 잘리는 것보다 낫다) |
| [폭 맞춤] 을 눌렀을 때 | 지금 **본문 폭**을 열 수로 나눈다. 고정 px 을 넣지 않는다 |

- **`width: 100%` 를 쓰지 않는다** — 넓은 표를 강제로 끼워 넣어 **우측이 잘린다**(옛 회귀).
  `width: max-content` + `min-width: 100%` 가 맞는 조합이다.
- ★ **그 `min-width: 100%` 는 `!important` 여야 한다** — prosemirror-tables 가 표 DOM 에
  **인라인으로** min-width(열 합계 px)를 쓴다. 인라인이 스타일시트를 이기므로, 그것 없이는
  우리가 적은 100% 가 **한 번도 적용되지 않는다**(실측: 새 3열 표가 872px 본문 안에서 290px).
- **하한은 96px** — 보기 화면(`styles/postContentView`)·읽기 전용 규칙과 같은 값. 더 좁히면 글이
  세로로 붕괴한다. 나눈 나머지 픽셀은 **마지막 열**에 넣어 합이 정확히 본문 폭이 되게 한다
  (안 그러면 1~3px 틈이 오른쪽에 실선 자국처럼 남는다).
### 읽기 전용(저장 후 보기)은 **표를 블록으로 만들지 않는다**

> Irene: *"에디터에서는 제대로 나오는데 저장하고 나면 이상해."* · *"표가 우측 잘리고 테두리 중간에 없어지는 거"*

편집 화면에는 TipTap 이 만드는 `.tableWrapper` 가 있어 그것이 스크롤을 맡는다. **읽기 전용에는 그 래퍼가 없다.**
그래서 예전엔 표 자신을 스크롤 컨테이너로 만들었는데(`display: block`), 그러면 안쪽에 **익명 테이블 박스**가
생기고 그 폭은 shrink-to-fit 인데 **테두리·배경·둥근모서리는 바깥 블록에 그려진다.**

실측(운영 문서 구조 복제, 1440px): 표 22개 중 **21개**가 바깥 872px / 안쪽 격자 726px —
**146px 구간에 셀 테두리가 없다.** `td:last-child { border-right: none }` 까지 겹쳐 "오른쪽이 잘린" 것처럼 보인다.

| 상황 | 계약 |
|---|---|
| 보통 표 | `display: table` + `width: 100%` + `table-layout: fixed` — 폭을 채우고 **저장된 열 폭은 비율로 보존**(실측 420:160 → 630:240) |
| 열 9개 이상 | 종전대로 `display: block; overflow-x: auto` — 눌러 넣지 않고 표 안에서 가로 스크롤 |

- 임계값 9는 본문 폭 872 ÷ 칸 하한 96 에서 나온 값이다. `:has(colgroup col:nth-child(9))` 로 센다
  (`CSS.supports('selector(:has(a))')` === true 실측).
- **tbody 를 table 로 만드는 방법은 쓰지 않는다** — `colgroup` 이 무시돼 저장된 열 폭이 뒤집힌다(실측 420:160 → 115:755).
- 회귀는 카나리 `--suite tablefit` ⑦ 이 막는다 — **저장된 문서의 보기 화면**에서 행 폭 == 표 폭 인지 잰다.
  (이 경로가 여태 계측 밖이라 "에디터는 멀쩡한데 저장하면 이상" 을 못 잡았다.)

- 적용처: `components/Docs/PostEditor.tsx` · `components/Common/RichEditor.tsx` ·
  HTML 로 그리는 본문은 `styles/postContentView.ts` 한 벌.
- 회귀는 카나리가 막는다: `node scripts/e2e/run.js --suite tablefit`
  (기본값 · [폭 맞춤] 후 · 좁은 폭 3가지를 픽셀로 잰다).

### 1.12 한 줄 말줄임(«…»)은 **글자를 감싼 자식**에 건다 (2026-12-03)

> Irene: *"제목이 길다고 그냥 잘려버리는데 원래 ... 붙이고 끝나지 않아?"* (메일 목록 a811fec22)

`display:flex` 줄에 글자를 맨몸으로 넣으면 글자가 **익명 flex 항목**이 되어 `text-overflow: ellipsis` 가 먹지 않고 그냥 잘린다.
글자를 span 으로 감싸고 그 span 에 `min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis` 를 건다.
잘릴 수 있는 제목에는 `title` 로 전체 글자를 같이 둔다.

### 글 본문 서식 — 한 벌 (2026-12-27)

사용자가 쓴 글(문서·업무 설명·메일·지식·공개 화면)은 `styles/richTextCss` 조각만 붙인다. 화면에서 `h1`·`p` 크기나 간격을 다시 적지 않는다.

| 본문 | 줄간격 | 문단 사이 | 제목 1 / 2 / 3 |
|---|---|---|---|
| 0.875rem | 1.65 | 0.75em | 2 / 1.5 / 1.25em |

메일·PDF 의 짝 파일과 붙이는 자리는 `.claude/rules/ui-components.md` «글 본문 서식은 한 벌이다».

## 2. 페이지 레이아웃 (필수 — 2026-04-17 표준화)

**모든 신규 페이지는 아래 2가지 레이아웃 중 하나만 사용한다. 페이지 루트에 직접 styled `<Page>`/`<Header>` 선언 금지.**

### 2.1 단일 컬럼 페이지 — `PageShell`

설정·프로필·목록(고객/업무/문서) 페이지에 사용.

```tsx
import PageShell from '../../components/Layout/PageShell';

<PageShell
  title={t('page.title')}
  count={items.length}                 // 제목 옆 카운트 (선택)
  actions={<><SearchInput/><Btn/></>}  // 헤더 우측 (선택)
>
  {/* 본문 */}
</PageShell>
```

잠긴 표준값:
- 헤더 `min-height: 60px`, `padding: 14px 20px`, 배경 `#fff`, border-bottom `#e2e8f0`
- 제목 `18px / 700 / -0.2px`
- 페이지 배경 `#f8fafc`, Body padding 20px

### 2.2 멀티 컬럼(패널) 페이지 — `PanelHeader`

Q Talk/Note/Task 3컬럼. 모든 패널 `min-height: 60px` → 가로 border-bottom 수평 연결.

```tsx
import PanelHeader, { PanelTitle, PanelSubTitle, PanelMetaTitle }
  from '../../components/Layout/PanelHeader';

<PanelHeader><PanelTitle>Q talk</PanelTitle></PanelHeader>        // 앱 타이틀 18px
<PanelHeader><PanelSubTitle>{chat.name}</PanelSubTitle></PanelHeader> // 항목명 16px
<PanelHeader><PanelMetaTitle>프로젝트 작업대</PanelMetaTitle></PanelHeader> // 섹션 13px
```

### 2.3 금지
- 헤더에 부제목을 **아래줄로** 쌓기 금지 (메타는 제목 옆 인라인)
- 헤더 높이·padding·폰트 커스터마이즈 금지
- 페이지마다 `<Page>`/`<Header>` styled 따로 선언 금지

### 2.4 관리 리스트/섹션 — 헤더 + 검색 + 추가 버튼 공통 패턴 (필수 — 2026-04-22)

고객·멤버·프로젝트 고객·파일 등 **"조회 + 검색 + 추가(초대)" 3요소**를 가진 리스트 페이지/섹션은 아래 구조 고정.

**A. 페이지 전체가 리스트인 경우** — `PageShell` actions 슬롯 사용 (고객 관리 `/business/clients` 기준)
```tsx
<PageShell
  title={t('page.title')}
  count={filtered.length}
  actions={<>
    <SearchBox value={q} onChange={setQ} placeholder="..." width={240} />
    <FilterSeg>...</FilterSeg>               {/* 선택 */}
    {isAdmin && <InviteBtn onClick={...}>＋ 초대</InviteBtn>}
  </>}
>
  {/* 본문 — Table 또는 Card List */}
</PageShell>
```

**B. 설정 탭 내 리스트 섹션인 경우** — `Card` 상단 `SectionHeaderRow` 사용 (워크스페이스 설정 멤버 섹션 기준)
```tsx
<Card>
  <SectionHeaderRow>
    <div>
      <SectionTitle>...</SectionTitle>
      <SectionDesc>...</SectionDesc>
    </div>
    {isAdmin && <InvitePrimaryBtn>＋ 초대</InvitePrimaryBtn>}
  </SectionHeaderRow>
  {/* 인라인 초대 박스 또는 모달 */}
  {/* 리스트 */}
</Card>
```

**잠긴 표준값 — 초대 버튼 (InviteBtn / InvitePrimaryBtn):**
- `display:inline-flex; align-items:center; gap:6px`
- `height:32px; padding:0 14px`
- 배경 `#14B8A6` (Primary 500) / hover `#0D9488`
- `color:#FFF; font-size:13px; font-weight:700; border-radius:8px`
- **아이콘 + 텍스트** — SVG `+` 14×14px, strokeWidth 2.2

**초대 UX — 입력 필드 개수로 분기:**
- 필드 **1개 (이메일만)** → **인라인 박스** (Card 내부 `InviteBox` 펼침/접기)
- 필드 **2개 이상** → **모달** (고객 초대: 이름·이메일·회사명)

**검색 — 리스트 항목 수에 따라:**
- 평균 20개 미만이면 생략 가능 (멤버처럼 소규모)
- 20개 이상 가능성이 있으면 `SearchBox` 추가 (고객처럼 중규모)

**금지:**
- 페이지/섹션마다 InviteBtn 스타일 따로 정의 금지 — 반드시 위 표준값 준수
- 인라인 박스 vs 모달 혼용 금지 — 필드 수 기준으로 선택

### 2.3 상세 액션 줄 — 헤더 아래 한 줄 (2026-09-05)

> Irene: *"서브헤더에 버튼이 너무 많아. 제목이 보이지도 않아. 좌측 검색창 가로라인 맞춰서 헤더 2줄로 가야 하는 거 아니야?"*

패널 헤더(60px)는 **제목 자리**다. 상세 화면의 액션이 서너 개를 넘으면 헤더에 밀어넣지 않는다.

**실측(Q docs 상세, 1440px) — 고치기 전:** 헤더 920px 중 액션 10개가 534px, 제목 칸 304px(33%).
1440px 에서도 제목이 3분의 1이라, 노트북 폭이나 긴 제목에서는 바로 잘렸다.

```
┌ PanelHeader 60px ────────────┬  좌측 리스트 헤더와 같은 줄
│ 제목                          │
├ DetailActionBar ─────────────┼  좌측 **검색줄과 같은 밴드**
│ [편집][공유][서명 받기]    ⋯  │
└──────────────────────────────┴
```

**밴드 값(좌측 `SearchWrap` 과 한 벌 — 한쪽만 바꾸면 밑줄이 어긋난다):**
- `padding: 12px 20px 8px` · 내용 높이 36px → `min-height: 56px` (box-sizing: border-box)
- `border-bottom: 1px solid #F1F5F9` · 배경 `#FFFFFF`

**규칙:**
- 왼쪽 = 자주 쓰는 액션 **3개 이내**, 글자 버튼(3톤 §1.7)
- 오른쪽 = 나머지는 `components/Common/OverflowMenu.tsx` **⋯ 하나**로. 메뉴 항목은 **글자 라벨**
- 보기/편집 모드 **둘 다** 같은 구조 — 한쪽만 2줄이면 모드 전환 때 가로 실선이 튄다
- **아이콘 전용 버튼 4개 이상 나열 금지** — 자리는 먹으면서 뜻은 hover 해야 아는 최악의 조합

---

## 3. 공통 컴포넌트 사용

### 3.1 필수 Import

```typescript
import {
  Container, Header, Title, ActionSection, Content, Button
} from '../../components/UI';

import {
  StatsGrid, StatCard, StatValue, StatLabel, StatDescription
} from '../../components/UI';

import { FilterBar, SearchInput, FilterSelect } from '../../components/Common/FilterComponents';

import {
  Modal, ModalWarning, FormRow, FormGroup, FormLabel,
  FormInput, FormSelect, FormTextArea, ModalButton
} from '../../components/UI';

import {
  Table, TableHeader, TableRow, EmptyState
} from '../../components/UI';
```

### 2.2 페이지 구조

```jsx
<MainLayout>
  <Container>
    <Header>
      <Title>Page Title</Title>
      <ActionSection>
        <Button variant="primary" onClick={handleAdd}>Add New</Button>
      </ActionSection>
    </Header>
    <Content>
      <StatsGrid><StatCard>...</StatCard></StatsGrid>
      <FilterBar>
        <SearchInput placeholder="Search..." />
        <FilterSelect>...</FilterSelect>
      </FilterBar>
      <Table>...</Table>
    </Content>
  </Container>
</MainLayout>
```

---

## 3. 컬러 팔레트

> **전체 색상 체계는 `COLOR_GUIDE.md` 참조.** 아래는 핵심 요약.

| 용도 | 색상 코드 | 사용처 |
|------|-----------|--------|
| Primary | `#14B8A6` | 주요 버튼, 포커스 링, 입력 포커스 보더 |
| Primary Hover | `#0D9488` | 버튼 호버, 텍스트 링크 |
| Primary Press | `#0F766E` | 버튼 프레스, 사이드바 활성 메뉴 |
| Text Primary | `#0F172A` | 제목, 본문 |
| Text Secondary | `#475569` | 부제목, 라벨 |
| Text Tertiary | `#94A3B8` | 힌트, 플레이스홀더 |
| Border | `#E2E8F0` | 테두리, 구분선 |
| Background | `#F8FAFC` | 페이지 배경 |
| Card Background | `#FFFFFF` | 카드, 모달 |

### 3.2 상태 색상

| 상태 | Background | Text Color |
|------|------------|------------|
| Success | `#F0FDF4` | `#16A34A` |
| Error | `#FEF2F2` | `#DC2626` |
| Warning | `#FFFBEB` | `#D97706` |
| Info | `#F0F9FF` | `#0284C7` |

---

## 4. 버튼 스타일

```jsx
<Button variant="primary">Save</Button>
<Button variant="secondary">Cancel</Button>
<Button variant="danger">Delete</Button>
```

| Size | padding |
|------|---------|
| small | 8px 14px |
| medium | 12px 20px (기본) |
| large | 16px 28px |

---

## 5. 모달 사용

```jsx
<Modal isOpen={showModal} onClose={() => setShowModal(false)} title="Modal Title" size="medium"
  footer={<>
    <ModalButton variant="secondary" onClick={() => setShowModal(false)}>Cancel</ModalButton>
    <ModalButton variant="primary" onClick={handleSubmit} disabled={saving}>
      {saving ? 'Saving...' : 'Save'}
    </ModalButton>
  </>}>
  <FormGroup>
    <FormLabel>Field Name</FormLabel>
    <FormInput value={value} onChange={handleChange} />
  </FormGroup>
  {formError && <ModalWarning>{formError}</ModalWarning>}
</Modal>
```

| Size | Max Width |
|------|-----------|
| small | 400px |
| medium | 600px |
| large | 800px |

---

## 6. 금지 사항 체크리스트

### 절대 하지 말 것

- alert() 사용
- 성공 메시지 팝업/토스트 표시
- 이모지를 UI 텍스트에 사용
- 공통 컴포넌트 무시하고 직접 스타일 작성

### 반드시 할 것

- 에러 메시지는 버튼 근처에 인라인으로 표시
- 성공 시 모달 닫기 + 데이터 리프레시만
- 공통 UI 컴포넌트 import해서 사용
- 삭제 확인은 ConfirmDialog 사용

---

## 7. 자동저장 (AutoSaveField) — 필수 적용

### 7.1 핵심 규칙

**PlanQ의 모든 입력 폼에서 저장이 필요한 곳은 AutoSaveField를 사용한다.**
- 저장 버튼 없음 → 입력하면 자동 저장
- 성공 시 ✓ 뱃지만 잠깐 표시, 팝업/토스트 없음
- 에러 시 ! 뱃지 표시 (4초 후 자동 사라짐)

### 7.2 적용 대상

| 페이지 | 자동저장 적용 필드 |
|--------|-----------------|
| 설정 (Settings) | 모든 설정 필드 (이름, 로고, 토글 등) |
| 고객 상세 (Client Detail) | 표시이름, 회사명, 메모 |
| 할일 상세 (Task Detail) | 제목, 설명, 담당자, 마감일, 우선순위 |
| 청구서 작성 (Bill Create) | **예외: 저장 버튼 사용** (항목 추가/삭제가 복잡) |
| 프로필 (Profile) | 이름, 전화번호, 아바타, **Q Note 프로필**(회사/직책/전문분야/자기소개) |

### 7.3 Debounce 타이밍

| 필드 타입 | Debounce | 이유 |
|----------|----------|------|
| input (텍스트) | 2000ms | 타이핑 완료 대기 |
| select (드롭다운) | 300ms | 클릭 즉시 반영 |
| toggle (스위치) | 300ms | 클릭 즉시 반영 |
| image (이미지) | 300ms | 업로드 즉시 반영 |
| list (목록) | 300ms | 추가/삭제 즉시 반영 |

### 7.4 사용법

```typescript
import AutoSaveField, { AutoSaveHandle } from '../../components/Common/AutoSaveField';

// 기본 사용 (input — onChange 자동 감지)
<AutoSaveField onSave={handleSave}>
  <FormInput value={name} onChange={(e) => setName(e.target.value)} />
</AutoSaveField>

// Select
<AutoSaveField type="select" onSave={handleSave}>
  <FormSelect value={status} onChange={(e) => setStatus(e.target.value)}>
    <option value="active">Active</option>
  </FormSelect>
</AutoSaveField>

// Toggle — 래퍼가 click 을 받는다. ref·triggerSave 불필요.
<AutoSaveField type="toggle" onSave={handleSave}>
  <Switch type="button" role="switch" aria-checked={enabled}
    data-testid="myscreen-toggle-enabled"
    onClick={() => setEnabled(!enabled)}>
    <SwitchKnob $on={enabled} />
  </Switch>
</AutoSaveField>
```

> ⚠️ **toggle 래퍼 안에는 저장 대상 컨트롤만 둔다.** 저장과 무관한 클릭 요소가 필요하면 래퍼 밖에.
>
> **옛 문서는 `ref` + `triggerSave()` 를 수동으로 부르라고 했는데, 실제 사용처 5곳이 전부
> 그것을 빠뜨려 눌러도 저장이 안 됐다** — 운영 **점검 모드** 스위치 포함(2026-09-02).
> 원인은 `AutoSaveField` 가 자식의 `onChange` 만 감쌌던 것이다. 토글은 전부 `<button onClick>`
> 이거나 안쪽에 input 을 감싼 `<label>` 이라 직접 자식에 `onChange` 가 없다.
> 지금은 `type="toggle"` 이면 **Wrapper 가 onClick 을 받는다** — click 이 버블링하므로
> button·checkbox·안쪽 버튼 무엇이든 닿고, 키보드(Space/Enter)도 같다.
> 회귀는 `node scripts/e2e/run.js --suite toggles` 가 **눌러서** 잡는다.

### 7.5 뱃지 위치

| 타입 | 위치 |
|------|------|
| input | 입력 필드 오른쪽 내부 |
| select | 오른쪽 상단 코너 (-6px) |
| toggle | 토글 오른쪽 중앙 |
| image | 오른쪽 하단 (12px) |
| list | 오른쪽 상단 코너 (-8px) |

### 7.6 상태 표시

| 상태 | 아이콘 | 색상 | 지속시간 |
|------|--------|------|---------|
| saving | 스피너 | #E6EBF1 / #8898AA | 저장 완료까지 |
| saved | ✓ 원형 | #D1FAE5 bg / #065F46 text | 2초 후 페이드아웃 |
| error | ! 원형 | #EF4444 bg / white text | 4초 후 페이드아웃 |

---

**마지막 업데이트:** 2026-04-08
**기준:** PlanQ 공통 컴포넌트 (POS 구조 기반)
