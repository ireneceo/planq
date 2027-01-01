// Q mail 화면 스타일 — MailPage.tsx 에서 분리 (god-file 가드: 컴포넌트 파일 800줄 상한).
// 동작 코드와 표현을 나눠 두면 화면 로직을 읽을 때 스타일 400줄을 스크롤하지 않아도 된다.
import styled, { keyframes } from 'styled-components';
import { listRowTitleCss } from '../../theme/tokens';
import { mediaPhone } from '../../theme/breakpoints';

// ─────────────────────────────────────────────
// styles
// ─────────────────────────────────────────────
// Q Talk 의 Layout 과 동일 — flex row, full-bleed (PageShell·카드 X)
// 컨테이너·패널은 공통 components/Layout/PanelLayout 의 PanelLayout/Panel 사용 (통일)
// M4 — FAQ 자동 클러스터링 제안 (좌측 패널, 폴더 아래)
export const FaqSuggestBox = styled.div`
  border-bottom: 1px solid #E2E8F0; background: rgba(244, 63, 94, 0.04);
  padding: 10px 12px 12px; display: flex; flex-direction: column; gap: 8px;
`;
export const FaqSuggestHead = styled.div`
  display: flex; align-items: center; gap: 6px;
  font-size: 0.75rem; font-weight: 700; color: #F43F5E;
`;
export const FaqCount = styled.span`
  margin-left: auto; min-width: 18px; height: 18px; padding: 0 6px;
  border-radius: 8px; background: rgba(244, 63, 94, 0.15); color: #F43F5E;
  font-size: 0.6875rem; font-weight: 700; display: inline-flex; align-items: center; justify-content: center;
`;
export const FaqItem = styled.div`
  background: #FFFFFF; border: 1px solid rgba(244, 63, 94, 0.22); border-radius: 10px;
  padding: 8px 10px; display: flex; flex-direction: column; gap: 6px;
`;
export const FaqQ = styled.button`
  all: unset; cursor: pointer; display: flex; align-items: flex-start; gap: 6px;
`;
export const FaqQText = styled.span`
  flex: 1; min-width: 0; font-size: 0.75rem; font-weight: 600; color: #0F172A;
  line-height: 1.4; overflow: hidden; text-overflow: ellipsis; display: -webkit-box;
  -webkit-line-clamp: 2; -webkit-box-orient: vertical;
`;
export const FaqOcc = styled.span`flex-shrink: 0; font-size: 0.6875rem; font-weight: 700; color: #F43F5E;`;
export const FaqAnswer = styled.div`
  font-size: 0.75rem; color: #475569; line-height: 1.5; white-space: pre-wrap;
  overflow-wrap: anywhere; background: #F8FAFC; border-radius: 6px; padding: 8px 10px;
  max-height: 160px; overflow-y: auto;
`;
export const FaqActions = styled.div`display: flex; gap: 6px;`;
export const FaqRegisterBtn = styled.button`
  flex: 1; height: 30px; border-radius: 6px; border: none; cursor: pointer;
  background: #0D9488; color: #FFFFFF; font-size: 0.75rem; font-weight: 600;
  &:hover:not(:disabled) { background: #0F766E; }
  &:disabled { opacity: 0.5; cursor: not-allowed; }
`;
export const FaqDismissBtn = styled.button`
  flex: 1; height: 30px; border-radius: 6px; cursor: pointer;
  background: #FFFFFF; color: #64748B; border: 1px solid #E2E8F0; font-size: 0.75rem; font-weight: 600;
  &:hover:not(:disabled) { background: #F1F5F9; color: #0F172A; }
  &:disabled { opacity: 0.5; cursor: not-allowed; }
`;
// M4 — AI 답변이 등록 FAQ 를 활용했을 때 배지 (컴포저)
export const FaqUsedBadge = styled.div`
  display: inline-flex; align-items: center; gap: 4px; align-self: flex-start;
  margin: 0 0 8px; padding: 4px 10px; border-radius: 999px;
  background: rgba(244, 63, 94, 0.08); color: #F43F5E;
  font-size: 0.6875rem; font-weight: 700; max-width: 100%;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
`;
// 폴더 탭 (답변필요/인박스/내담당/팔로우/스팸/보관) — 좌측 상단 가로 탭
export const FolderTabs = styled.div`
  display: flex; gap: 2px;
  box-sizing: border-box;
  padding: 4px 6px 0;
  border-bottom: 1px solid #E2E8F0;
  overflow-x: auto;
  flex-shrink: 0;
  scrollbar-width: none;
  &::-webkit-scrollbar { display: none; }
  /* ★ 넘쳤다는 신호 — 스크롤바를 숨겼으므로 오른쪽 끝을 흐린다.
     2026-09-06 Fable 관찰: 1440px 에서 탭 줄(299px)에 609px 어치가 들어 있어
     보낸메일·내담당·팔로우·스팸·보관 탭이 **아무 표시 없이** 숨어 있었다.
     밴드2(DetailMetaLeft)와 같은 방식이라 두 곳의 넘침이 같은 모양으로 보인다. */
  mask-image: linear-gradient(to right, #000 calc(100% - 24px), transparent 100%);
  -webkit-mask-image: linear-gradient(to right, #000 calc(100% - 24px), transparent 100%);
  /* ★ 데스크탑에서만 57px — 우측 상세의 밴드2(DetailMetaBar)와 **같은 y** 에서 밑줄이 만난다.
     실측(1440px, 2026-09-06): 이 줄이 43px 이라 좌 233 / 우 247 로 14px 어긋나 있었다.
     탭은 기본 stretch 라 늘어난 높이를 채우고, 활성 표시 2px 은 밴드 밑줄 바로 위에 선다.
     ★ 폰·태블릿에는 주지 않는다 — 패널이 하나씩만 보여 **이을 상대가 없고**, 여기서 높이를
     키우면 2026-09-03 에 고친 "상단이 화면의 48%"(#406) 가 그대로 돌아온다.
     같은 이유로 PanelHeader 도 폰에서만 60px 고정을 푼다. */
  @media (min-width: 1025px) { min-height: 57px; }
`;
export const FolderTab = styled.button<{ $active: boolean }>`
  display: inline-flex; align-items: center; gap: 5px;
  flex-shrink: 0;
  padding: 8px 10px 9px;
  border: none; background: transparent;
  font-size: 0.8125rem; font-weight: ${p => p.$active ? 700 : 500};
  color: ${p => p.$active ? '#0F766E' : '#64748B'};
  border-bottom: 2px solid ${p => p.$active ? '#14B8A6' : 'transparent'};
  cursor: pointer; white-space: nowrap;
  transition: color 0.12s;
  &:hover { color: #0F766E; }
`;
export const TabCount = styled.span<{ $active: boolean }>`
  min-width: 16px; padding: 0 5px;
  background: ${p => p.$active ? '#14B8A6' : '#E2E8F0'};
  color: ${p => p.$active ? '#FFFFFF' : '#64748B'};
  font-size: 0.625rem; font-weight: 700;
  border-radius: 999px; text-align: center;
`;
// 계정 필터 칩 (회사/개인) — 탭 아래
// 메일 검색창
export const SearchRow = styled.div`
  display: flex; align-items: center; gap: 6px;
  margin: 8px 16px; padding: 0 10px;
  background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px;
  flex-shrink: 0;
  &:focus-within { border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20,184,166,0.1); }
`;
// 리스트 헤더 우측 액션 묶음 — ⚙계정관리 + 새메일(+). 제목 옆 우측 정렬.
export const HeaderActions = styled.div`
  display: flex; align-items: center; gap: 6px; margin-left: auto;
`;
// 계정관리 — 톱니 아이콘 (헤더 + 앞). 기존 dashed "계정 관리" 텍스트 칩 대체.
export const AcctManageIcon = styled.button`
  flex-shrink: 0;
  display: inline-flex; align-items: center; justify-content: center;
  width: 32px; height: 32px; padding: 0;
  border: 1px solid #E2E8F0; border-radius: 8px; background: #FFFFFF;
  color: #64748B; cursor: pointer;
  transition: color 0.15s, border-color 0.15s;
  &:hover { color: #0F766E; border-color: #14B8A6; }
  &:focus-visible { outline: 2px solid #5EEAD4; outline-offset: 2px; }
`;
export const SearchIcon = styled.svg`width: 15px; height: 15px; color: #94A3B8; flex-shrink: 0;`;
export const SearchInput = styled.input`
  flex: 1; min-width: 0; border: none; background: transparent; outline: none;
  height: 34px; font-size: 0.8125rem; color: #0F172A; font-family: inherit;
  &::placeholder { color: #94A3B8; }
`;
export const SearchClear = styled.button`
  flex-shrink: 0; border: none; background: transparent; cursor: pointer;
  color: #94A3B8; font-size: 1.125rem; line-height: 1; padding: 0 2px;
  &:hover { color: #0F172A; }
`;
// 운영 #213 — 필터 접기 토글 줄. 일괄 액션은 필터가 아니므로 접힘 밖인 이 줄에 함께 둔다.
export const FilterToggleRow = styled.div`
  display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
  padding: 4px 12px 6px;
`;
/** 폰에서 **검색 줄 + 필터 줄을 한 줄로** 묶는 껍데기 (#406).
 *
 *  Irene 2026-09-03: "메일 상세 상단엔 필터들이 세줄이나 차지해서 정작 중요한 메일 내용
 *  나오는 영역이 좁아." 375×667 실측 — 폴더 탭(y190) · 검색(y241) · 필터(y285) 세 줄을 지나
 *  **첫 메일이 y=323**, 즉 화면의 48% 를 상단이 먹었다.
 *
 *  데스크탑은 세로로 쌓던 그대로다(`display: contents` — 이 껍데기가 레이아웃에 끼어들지
 *  않아 자식이 원래 부모의 자식처럼 배치된다). 폰에서만 가로 한 줄이 된다. */
export const ListControls = styled.div`
  display: contents;
  ${mediaPhone} {
    display: flex;
    align-items: center;
    gap: 6px;
    padding-right: 12px;
    /* 검색칸이 남는 폭을 먹고 필터 버튼은 제 크기를 지킨다 — flex-wrap 은 쓰지 않는다
       (감싸면 두 줄로 되돌아가 고치려던 것이 그대로 남는다). */
    > *:first-child { flex: 1 1 auto; min-width: 0; margin: 8px 0 8px 16px; }
    > *:last-child { flex: 0 0 auto; padding: 0; }
  }
`;
export const FilterToggleBtn = styled.button`
  display: inline-flex; align-items: center; gap: 5px;
  min-height: 28px; padding: 4px 9px;
  background: transparent; border: 1px solid #E2E8F0; border-radius: 7px;
  font-size: 0.75rem; font-weight: 600; color: #64748B; cursor: pointer;
  &:hover { border-color: #CBD5E1; color: #475569; }
  &:focus-visible { outline: 2px solid rgba(15,118,110,0.5); outline-offset: 2px; }
`;
export const FilterChevron = styled.svg<{ $open: boolean }>`
  width: 13px; height: 13px;
  transition: transform 0.15s;
  transform: rotate(${p => (p.$open ? 90 : 0)}deg);
`;
export const FilterCount = styled.span`
  display: inline-flex; align-items: center; justify-content: center;
  min-width: 16px; height: 16px; padding: 0 4px;
  background: #0D9488; color: #fff; border-radius: 8px;
  font-size: 0.625rem; font-weight: 700;
`;
export const AcctFilterRow = styled.div`
  display: flex; align-items: center; gap: 8px;
  padding: 0 16px 10px;
`;
export const AcctSelectWrap = styled.div`flex: 1; min-width: 0;`;
// 회사 공용 / 개인 구분 배지 — 한 인박스에 두 성격이 섞이므로 칩에서 바로 구분되어야 한다
// 운영 #55 — 계정 관리(설정) 진입 칩 (dashed, 보조 액션)
export const AcctManageChip = styled.button`
  padding: 3px 10px; border-radius: 999px;
  font-size: 0.6875rem; font-weight: 600; cursor: pointer;
  border: 1px dashed #CBD5E1; background: transparent; color: #64748B;
  margin-left: auto;
  &:hover { border-color: #14B8A6; color: #0F766E; }
`;
// 운영 #55 — 계정 미연결 빈 상태
export const NoAcctHint = styled.div`
  font-size: 0.75rem; color: #64748B; line-height: 1.6;
  max-width: 320px; text-align: center; margin-top: 6px;
`;
export const NoAcctBtn = styled.button`
  margin-top: 16px; padding: 0 18px; height: 40px;
  background: #14B8A6; color: #FFFFFF; border: none; border-radius: 8px;
  font-size: 0.8125rem; font-weight: 700; cursor: pointer;
  &:hover { background: #0D9488; }
`;
// 새 메일 작성 버튼 — Q Talk NewChatBtn 과 동일값
export const ExpandBtn = styled.button`
  position: absolute; top: 16px; left: 12px; z-index: 5;
  display: inline-flex; align-items: center; justify-content: center;
  width: 28px; height: 28px; padding: 0; border-radius: 8px;
  border: 1px solid #E2E8F0; background: #fff; color: #64748B; cursor: pointer;
  box-shadow: 0 1px 2px rgba(15,23,42,.05);
  &:hover { background: #F8FAFC; color: #0F172A; }
  @media (min-width: 1025px) { display: none; }
`;
export const ComposeBtn = styled.button`
  width: 32px; height: 32px;
  display: inline-flex; align-items: center; justify-content: center;
  background: #14B8A6; border: none; border-radius: 8px;
  color: #FFFFFF; cursor: pointer;
  transition: background 0.15s; flex-shrink: 0;
  &:hover { background: #0D9488; }
  &:focus-visible { outline: 2px solid rgba(20, 184, 166, 0.3); outline-offset: 2px; }
`;
// 새 메일 작성 모달
export const ComposeOverlay = styled.div`
  position: fixed; inset: var(--pq-popup-top, 0px) 0 0; z-index: 1000;
  background: rgba(15, 23, 42, 0.45);
  display: flex; align-items: center; justify-content: center;
  padding: 20px;
  @media (max-width: 640px) {
    height: calc(var(--vvh, 100vh) - var(--pq-popup-top, 0px)); bottom: auto; padding: 0; align-items: stretch;
  }
`;
export const ComposeModal = styled.div`
  width: min(680px, 100%); max-height: 90vh;
  background: #FFFFFF; border-radius: 14px;
  box-shadow: 0 4px 12px rgba(15,23,42,0.06), 0 12px 40px rgba(15,23,42,0.18);
  display: flex; flex-direction: column; overflow: hidden;
  /* 모바일: 키보드가 올라오면 visual viewport(--vvh)로 줄인다 — 레이아웃 뷰포트(100vh)는
     키보드를 무시해서 그 아래를 키보드가 덮는다. StandardModal 과 같은 계약. */
  @media (max-width: 640px) {
    border-radius: 0; max-height: 100%; height: 100%;  /* 감싼 막이 vvh − 머리줄 높이를 이미 가진다 (2026-10-19) */
  }
`;
export const ComposeHead = styled.div`
  min-height: 60px; padding: 14px 20px;
  border-bottom: 1px solid #E2E8F0;
  display: flex; align-items: center; justify-content: space-between;
  flex-shrink: 0;
`;
export const ComposeTitle = styled.h2`
  margin: 0; font-size: 1.125rem; font-weight: 700; color: #0F172A; letter-spacing: -0.2px;
`;
export const CloseBtn = styled.button`
  width: 30px; height: 30px; border: none; background: transparent;
  color: #94A3B8; font-size: 1rem; cursor: pointer; border-radius: 8px;
  &:hover { background: #F1F5F9; color: #0F172A; }
`;
export const FwdAttachHint = styled.div`font-size: 0.75rem; color: #0F766E; background: #F0FDFA; border: 1px solid #CCFBF1; border-radius: 8px; padding: 8px 12px;`;

// 전달 원문 미리보기 — 운영 신고 "전달버튼 누르면 빈화면 돼".
//   원문을 에디터에 넣으면 표·인라인 스타일·cid: 가 깨지므로, 읽기 전용으로 **보여주기만** 한다.
export const FwdPreview = styled.div`
  border: 1px solid #E2E8F0; border-radius: 10px; overflow: hidden; background: #FFFFFF;
  /* ★ 컴포저 본문이 flex 컬럼이라 이 상자가 **2px(테두리만)로 찌그러져** 있었다 —
     렌더는 되는데 화면에는 안 보이는 상태. flex 자식은 기본으로 줄어든다. */
  flex-shrink: 0;
`;
export const FwdPreviewHead = styled.button`
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  width: 100%; padding: 10px 12px; background: #F8FAFC; border: none; cursor: pointer;
  font-size: 0.75rem; font-weight: 600; color: #334155; text-align: left;
  &:hover { background: #F1F5F9; }
`;
export const FwdChevron = styled.svg<{ $open: boolean }>`
  width: 16px; aspect-ratio: 1; color: #94A3B8; flex-shrink: 0;
  transition: transform 0.15s; transform: rotate(${p => (p.$open ? 180 : 0)}deg);
`;
export const FwdPreviewBody = styled.div`
  border-top: 1px solid #F1F5F9; padding: 10px 12px;
  /* 원문이 길어도 컴포저를 삼키지 않게 — 안에서 스크롤한다 */
  max-height: 320px; overflow-y: auto; flex-shrink: 0;
`;
export const FwdPreviewMeta = styled.div`
  font-size: 0.6875rem; color: #94A3B8; margin-bottom: 8px;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
`;
/* 메일 작성 — 센터모달 폐기, 중앙 패널을 채우는 풀페이지 저작(Q docs 예외군과 동일, Fable 승인).
   좌측 리스트 유지 · 우측 맥락패널 숨김 · 헤더/본문/푸터 세로 스택. */
export const ComposeFull = styled.div`
  position: absolute; inset: 0;
  display: flex; flex-direction: column;
  background: #fff;
`;
export const ComposeBody = styled.div`
  padding: 14px 20px; overflow-y: auto;
  display: flex; flex-direction: column; gap: 8px;
  flex: 1; min-height: 0;
`;
/** 주소 칸 앞 라벨 폭 — 보내는 사람·받는 사람·참조·제목이 같은 줄에서 시작하게 */
export const ADDR_LABEL_W = 64;
/* 2026-12-30 — 라벨을 칸 위에서 앞으로(칸마다 한 줄을 더 먹었다). 답장창의 주소 칸과 같은 모양이다. */
export const ComposeField = styled.div`
  display: flex; align-items: center; gap: 8px;
  & > *:not(label) { flex: 1; min-width: 0; }
`;
export const ComposeLabel = styled.label`
  font-size: 0.75rem; font-weight: 600; color: #64748B; flex-shrink: 0; min-width: ${ADDR_LABEL_W}px;
`;
export const ComposeInput = styled.input`
  height: 40px; padding: 0 12px;
  border: 1px solid #E2E8F0; border-radius: 8px;
  font-size: 0.875rem; color: #0F172A;
  &::placeholder { color: #94A3B8; }
  &:focus { outline: none; border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20,184,166,0.12); }
`;
// 버튼 자리는 **좌측 고정** — 답장 컴포저(ComposerActions)와 같은 규칙이다.
//   우측 끝에 두면 전역 채팅(Cue) 플로팅 버튼이 그 위에 깔려 보내기 버튼을 가린다(Irene 신고).
//   FAB 을 숨기거나 z-index 를 만지는 건 전역 도구를 훼손하는 임시방편이라 하지 않는다.
export const ComposeFoot = styled.div`
  padding: 12px 20px; border-top: 1px solid #E2E8F0;
  display: flex; align-items: center; justify-content: flex-start; gap: 8px;
  flex-shrink: 0;
`;
// Q Talk ChatList 와 동일 — 둥근 행이 측면 여백 갖도록 padding
export const ListMoreRow = styled.div`
  display: flex; justify-content: center; align-items: center; padding: 12px 0;
`;
export const ThreadList = styled.div`
  flex: 1; overflow-y: auto;
  padding: 6px 6px 12px;
  &::-webkit-scrollbar { width: 6px; }
  &::-webkit-scrollbar-thumb { background: #E2E8F0; border-radius: 3px; }
`;
// Q Talk ChatRow 정확값 — 둥근 행, active=#F0FDFA + inset 3px 0 0 #0D9488, hover #F8FAFC
export const ThreadItem = styled.button<{ $active: boolean; $unread: boolean; $handled?: boolean }>`
  display: block; width: 100%;
  opacity: ${(p) => (p.$handled ? 0.5 : 1)};   /* 처리됨 — 자리는 지키고 조용히 물러난다 */
  transition: opacity 0.15s ease;
  padding: 10px 10px;
  margin: 2px 0;
  border-radius: 10px;
  border: none;
  background: ${p => p.$active ? '#F0FDFA' : 'transparent'};
  ${p => p.$active && 'box-shadow: inset 3px 0 0 #0D9488;'}
  text-align: left;
  cursor: pointer;
  transition: background 0.1s;
  &:hover { ${p => !p.$active && 'background: #F8FAFC;'} }
  /* 운영 #283 — "메일은 모바일 리스트가 문서랑 다르게 스타일 안맞고".
     Q docs 의 RowItem(components/Docs/PostsPage.tsx)이 정본이다: padding 10px **12px**.
     메일만 좌우 10px 이라 폰에서 두 리스트를 오가면 들여쓰기가 어긋나 보였다.
     ★ ≤640px 에서만 맞춘다 — 데스크탑 값은 건드리지 않아 회귀 표면을 만들지 않는다. */
  @media (max-width: 640px) { padding: 10px 12px; }
`;
export const ThreadRow1 = styled.div`
  display: flex; justify-content: space-between; align-items: baseline;
  margin-bottom: 4px;
`;
export const ThreadSender = styled.span`
  font-size: 0.8125rem; font-weight: 600; color: #0F172A;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  max-width: 70%;
  /* #283 — 폰에서는 발신자를 **메타 톤**으로 내린다. Q docs 행은 "제목(진한 검정) → 미리보기" 라
     한 눈에 제목이 먼저 읽히는데, 메일만 발신자가 제일 진하고 제목이 흐려 위계가 반대로 보였다.
     정보는 그대로 두고 **강조만** 문서 쪽 규칙에 맞춘다. */
  @media (max-width: 640px) { font-size: 0.75rem; font-weight: 600; color: #64748B; }
`;
export const ThreadTime = styled.span`
  font-size: 0.6875rem; color: #94A3B8; flex-shrink: 0;
`;
export const ThreadSubject = styled.div<{ $unread: boolean }>`
  display: flex; align-items: center; gap: 6px;
  /* 규격: theme/tokens.listRowTitleCss. 굵기만 덮어쓴다(안 읽은 메일 700). */
  ${listRowTitleCss}
  font-weight: ${p => p.$unread ? 700 : 600};
  color: #0F172A;
  margin-bottom: 2px;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  @media (max-width: 640px) {
    font-size: 0.9375rem;
  }
`;
// 제목 글자 — 부모(ThreadSubject)가 flex 라 글자를 직접 두면 익명 flex 항목이 되어
// 말줄임(…) 없이 잘린다(2026-12-03 Irene «원래 ... 붙이고 끝나지 않아?»). 글자 칸이 말줄임을 진다. 한 줄 유지.
export const ThreadSubjectText = styled.span`
  flex: 1 1 auto; min-width: 0;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
`;
export const UnreadDot = styled.span`
  display: inline-block; flex-shrink: 0;
  width: 8px; height: 8px; border-radius: 50%;
  background: #14B8A6;
`;
export const ThreadPreview = styled.div`
  font-size: 0.75rem; color: #64748B;
  line-height: 1.4;
  overflow: hidden; text-overflow: ellipsis;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  /* #283 — Q docs RowPreview 정본값(margin-top 4px / line-height 1.5 / 2줄 clamp). */
  @media (max-width: 640px) { margin-top: 4px; line-height: 1.5; }
`;
// M3-B — 행 별표 + 라벨 칩
export const ThreadRow1Right = styled.span`
  display: inline-flex; align-items: center; gap: 6px; flex-shrink: 0;
`;
export const RowLabels = styled.div`
  display: flex; flex-wrap: wrap; gap: 4px; margin-top: 4px;
`;
// M5 — Uncertain(확인 권장) 사유 배지 (Warning amber)
// (ReplyRow 는 2026-12-10 MailThreadRow.styles RowMeta·RowActions 로 바뀜)
export const OverdueChip = styled.span`
  font-size: 0.625rem; font-weight: 700; color: #B91C1C; background: #FEF2F2;
  border: 1px solid #FECACA; border-radius: 999px; padding: 1px 7px;
`;
// 리스트 행의 처리 버튼 — 확인 완료 · 스팸 · 답변 불필요. 높이·정렬을 하나로 고정한다.
// 「답변 필요로 →」 의 화살표. 장식이라 height 를 적지 않는다(UI 규격 가드가 컨트롤 높이로 센다).
export const SendArrow = styled.svg`width: 11px; margin-left: 3px; flex-shrink: 0;`;

export const RowBtn = styled.button<{ $danger?: boolean }>`
  height: 24px; padding: 0 8px; flex-shrink: 0;
  display: inline-flex; align-items: center; justify-content: center;
  font-size: 0.6875rem; font-weight: 600; line-height: 1;
  color: ${(p) => (p.$danger ? '#94A3B8' : '#64748B')};
  background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 6px;
  cursor: pointer;
  &:first-of-type { margin-left: auto; }   /* 뱃지가 없으면 버튼 묶음이 우측으로 */
  &:hover:not(:disabled) {
    ${(p) => (p.$danger
      ? 'border-color: #FECACA; color: #B91C1C; background: #FEF2F2;'
      : 'border-color: #14B8A6; color: #0F766E; background: #F0FDFA;')}
  }
  &:disabled { opacity: 0.5; cursor: wait; }
`;
// 검토 권장 — 처리 버튼과 같은 줄 (높이 24px 로 버튼과 시각 정렬)
export const UncertainInline = styled.span`
  height: 24px; padding: 0 8px; margin-right: auto;
  display: inline-flex; align-items: center; gap: 3px;
  border-radius: 999px; background: rgba(245, 158, 11, 0.13); color: #92400E;
  font-size: 0.6875rem; font-weight: 700; line-height: 1;
`;
export const RuleBadge = styled.span`
  display: inline-flex; align-items: center; align-self: flex-start;
  margin-top: 4px; padding: 2px 8px; border-radius: 999px;
  background: #F1F5F9; color: #64748B; font-size: 0.6875rem; font-weight: 600;
`;
export const UncertainBadge = styled.span`
  display: inline-flex; align-items: center; gap: 3px; align-self: flex-start;
  margin-top: 4px; padding: 2px 8px; border-radius: 999px;
  background: rgba(245, 158, 11, 0.13); color: #92400E;
  font-size: 0.6875rem; font-weight: 700;
  /* 알약은 쪼개지지 않는다 — 목록 칸이 좁아지면 "⚠ 자동/업무 / 관련" 처럼 두 줄로 찢어졌다.
     문구를 줄이는 것만으로는 부족하다(더 좁아지면 또 찢어진다). */
  white-space: nowrap;
`;
// #221 — 확인 권장 뱃지의 대칭. 여태 리스트에는 '확인 권장' 만 있고 '답변 필요' 표시가 없어서,
//   다른 탭(전체·내 담당 등)에서 보면 그 메일이 답변 대기 중인지 알 수 없었다.
//   Irene: "그리고 답변필요도 표시해줘야지." 톤만 다르고 자리·형태는 UncertainBadge 와 동일하다.
export const ReplyNeededBadge = styled.span`
  display: inline-flex; align-items: center; gap: 3px; align-self: flex-start;
  margin-top: 4px; padding: 2px 8px; border-radius: 999px;
  background: rgba(244, 63, 94, 0.12); color: #9F1239;
  font-size: 0.6875rem; font-weight: 700;
`;

/* 「문의」 — Q sale 상담 기준에 드는 메일(#421, 2026-09-20).
   규격은 답변 필요·임시답변 뱃지와 **같다**(패딩·라운드·글자 크기·굵기). 색만 다르다 —
   같은 줄에 서는 표시들이 규격을 각자 쓰면 줄이 들쭉날쭉해진다.
   붉은색(답변 필요)·노란색(임시답변)과 구별되는 남색 계열: 「해야 할 일」이 아니라 **분류**다. */
export const InquiryBadge = styled.span<{ $candidate?: boolean }>`
  display: inline-flex; align-items: center; gap: 4px;
  padding: 1px 7px; border-radius: 999px;
  /* 문의 후보(#449)는 같은 모양 · 테두리만 — 아직 상담이 아니라는 것을 색 세기로 말한다 */
  background: ${(p) => (p.$candidate ? '#FFFFFF' : '#E0E7FF')}; color: #3730A3;
  border: ${(p) => (p.$candidate ? '1px dashed #A5B4FC' : '1px solid transparent')};
  font-size: 0.6875rem; font-weight: 700; white-space: nowrap;
`;
// #449 — 「문의 후보만」 필터가 걸려 있음을 목록 위에서 말한다(걸린 줄 모르면 «메일이 사라졌다» 로 읽힌다).
export const InquiryFilterBar = styled.div`
  display: flex; align-items: center; gap: 8px; padding: 6px 14px;
  background: #EEF2FF; color: #3730A3; font-size: 0.75rem; font-weight: 600;
  border-bottom: 1px solid #E0E7FF;
`;
// 보낸메일함 «어디서 보냈나» 줄 (2026-10-12) — 알약 탭 + 지금 보는 범위를 한 줄로 말한다.
export const SentViaBar = styled.div`
  display: flex; align-items: center; gap: 10px; padding: 8px 14px;
  border-bottom: 1px solid #E2E8F0; background: #FFFFFF;
  overflow-x: auto;
`;
export const SentViaHint = styled.span`
  font-size: 0.75rem; color: #64748B; white-space: nowrap;
`;
export const InquiryFilterClear = styled.button`
  border: none; background: none; padding: 4px 6px; margin-left: auto;
  color: #4338CA; font-size: 0.75rem; font-weight: 600; cursor: pointer; border-radius: 6px;
  &:hover { background: #E0E7FF; }
`;

/* 임시답변 — 답장은 보냈지만 본 답변이 남아 있다는 표시(2026-09-10). 답변 필요 뱃지와 같은 규격. */
export const HoldingBadge = styled.span`
  display: inline-flex; align-items: center; gap: 4px;
  padding: 1px 7px; border-radius: 999px;
  background: #FEF3C7; color: #92400E;
  font-size: 0.6875rem; font-weight: 700; white-space: nowrap;
`;
// #186 — '보낸' 태그 (제목 앞 인라인). 받은 메일과 즉시 구분.
export const SentTag = styled.span`
  display: inline-flex; align-items: center; flex-shrink: 0;
  margin-right: 5px; padding: 1px 6px; border-radius: 4px;
  background: rgba(20, 184, 166, 0.14); color: #0F766E;
  font-size: 0.625rem; font-weight: 700; vertical-align: middle;
`;
// #449 D1 — [상담으로 보내기] 실패 사유. 상태(명사) 칩과 같은 크기, 위험 색.
export const PromoteErrTag = styled.span`
  display: inline-flex; align-items: center; flex-shrink: 1; min-width: 0;
  margin-right: 5px; padding: 1px 6px; border-radius: 4px;
  background: #FEF2F2; color: #B91C1C;
  font-size: 0.6875rem; font-weight: 600; vertical-align: middle;
`;
// #184 — 번역 컨트롤 바 + 번역 본문
// 아래 여백 10px — HTML 메일 본문(iframe)은 자기 여백이 0 이라 없으면 버튼 줄 바로 밑에 붙는다(2026-10-22).
export const TransBar = styled.div`
  display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
  margin: 4px 0 10px;
  ${mediaPhone} { gap: 6px; margin: 2px 0 8px; }
`;
export const TransSelect = styled.select`
  height: 28px; padding: 0 6px; border: 1px solid #E2E8F0; border-radius: 6px;
  background: #FFF; color: #334155; font-size: 0.75rem; cursor: pointer;
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: -1px; }
  /* 폰은 본문을 가리지 않게 작게 — Irene 2026-10-22 «모바일에서는 더 작게 해서 내용 보는데 불편함 없게» (터치 40 규칙보다 지시 우선) */
  @media (max-width: 640px) { height: 32px; font-size: 0.6875rem; }
`;
export const TransBtn = styled.button`
  display: inline-flex; align-items: center; gap: 4px;
  height: 28px; padding: 0 12px; border: 1px solid #14B8A6; border-radius: 6px;
  background: rgba(20, 184, 166, 0.08); color: #0F766E;
  font-size: 0.75rem; font-weight: 600; cursor: pointer;
  &:hover:not(:disabled) { background: rgba(20, 184, 166, 0.16); }
  &:disabled { opacity: 0.6; cursor: default; }
  @media (max-width: 640px) { height: 32px; padding: 0 10px; font-size: 0.6875rem; }
`;
// 번역문 머리 — 무엇으로 번역했는지. 닫기는 바로 위 번역 줄의 [번역 닫기] 하나(2026-10-22 — 줄이 머리 밑으로 와 ✕ 는 두 벌이었다)
export const TransHead = styled.div`
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  margin: -2px 0 6px; color: #0F766E; font-size: 0.75rem; font-weight: 600; white-space: normal;
`;
export const TransErr = styled.span`
  color: #DC2626; font-size: 0.75rem;
`;
// #202 — 번역 중 표시. 버튼은 "취소" 로 바뀌므로 진행 상태를 별도 텍스트로 남긴다.
export const TransLoading = styled.span`
  color: #0F766E; font-size: 0.75rem;
`;
export const TransBody = styled.div`
  margin: 4px 0 10px; padding: 10px 12px; border-radius: 8px; scroll-margin-top: 12px;
  background: #F8FAFC; border: 1px solid #E2E8F0;
  color: #1E293B; font-size: 0.8125rem; line-height: 1.6; white-space: pre-wrap; word-break: break-word;
`;
export const LabelChip = styled.span<{ $color: string; $clickable?: boolean }>`
  display: inline-flex; align-items: center; gap: 3px;
  padding: 1px 8px; border-radius: 999px;
  font-size: 0.6875rem; font-weight: 600;
  color: ${p => p.$color};
  background: ${p => p.$color}1A;
  border: 1px solid ${p => p.$color}55;
  cursor: ${p => p.$clickable ? 'pointer' : 'default'};
`;
/* 검색이 폴더를 넘을 때 «이 결과는 어디 것인가» (2026-09-15).
   ★ 규격을 다시 적지 않는다 — LabelChip 을 **상속**한다. 처음엔 고정 높이·padding·둥글기를
     새로 박았는데, 그 순간 UI 규격 래칫이 636→637 로 올랐다. 베끼면 갈라지고 가드가 바로 잡는다
     (memory feedback_copied_component_drifts_extract_shell).
   ★ 주석에 컨트롤 크기를 **숫자와 단위로 적지 말 것** — 가드는 주석 글자도 센다.
     그것 때문에 상속으로 고친 뒤에도 래칫이 안 내려가 한 바퀴 더 돌았다.
   색만 중립으로 덮는다 — 사용자가 붙인 라벨과 섞여 보이면 안 된다. */
export const FolderChip = styled(LabelChip)`
  background: #F1F5F9;
  border-color: #E2E8F0;
  white-space: nowrap;
`;
// 메일함 책임자(«책임 이름») — 폴더 칩 모양 그대로. 폰은 행이 두 줄로 밀리므로 감춘다(Fable 설계 2026-11-06).
export const ResponsibleChip = styled(FolderChip)`
  @media (max-width: 640px) { display: none; }
`;
// 상세 헤더 좌측 (목록 열기 + 제목) — PanelHeader 안 왼쪽 슬롯.
//   운영 #283 — 목록 열기 버튼이 absolute 로 제목 위에 겹쳐 "상단이 잘린" 것처럼 보였다.
//   ★ PanelHeader 는 ≤640px 에서 flex-direction:column 이라, 버튼과 제목을 이 Row 로 묶지 않으면
//     폰에서 버튼이 제목 **위에 한 줄**로 쌓인다.
export const DetailHeaderLeft = styled.div`
  display: flex; align-items: center; gap: 8px;
  min-width: 0;   /* 제목 ellipsis 가 살아나려면 필요 */
  flex: 1 1 auto;
`;
// 인라인 목록 열기 — 겹치지 않고 자리를 차지한다.
//   ★ 시각 크기는 32px 이다. PanelHeader 는 641~1024px 에서 height:60px 고정 + padding:14px 라
//     콘텐츠 박스가 32px 뿐이어서 40px 버튼은 헤더를 넘친다. 터치 타겟은 pseudo-element 로
//     40×40 까지 넓혀 반응형 원칙(최소 터치 40)을 시각 정렬을 깨지 않고 만족시킨다.
export const ExpandBtnInline = styled.button`
  position: relative;
  display: inline-flex; align-items: center; justify-content: center;
  width: 32px; height: 32px; padding: 0; border-radius: 8px; flex-shrink: 0;
  border: 1px solid #E2E8F0; background: #fff; color: #64748B; cursor: pointer;
  &::after { content: ''; position: absolute; top: 50%; left: 50%;
    width: 40px; height: 40px; transform: translate(-50%, -50%); }
  &:hover { background: #F8FAFC; color: #0F172A; }
  &:focus-visible { outline: 2px solid #5EEAD4; outline-offset: 2px; }
  @media (min-width: 1025px) { display: none; }
`;
// 상세 헤더 우측 (메시지 수·고객 칩 + 스팸) — PanelHeader 안 오른쪽 슬롯
export const DetailHeaderRight = styled.div`
  display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
  flex-shrink: 0;
`;
// 맥락 패널 좌측 리사이즈 핸들 (Q Task 패턴 통일)
export const CtxResizeHandle = styled.div`
  position: absolute; top: 0; left: -3px; width: 6px; height: 100%;
  cursor: col-resize; z-index: 5;
  &:hover { background: rgba(20,184,166,0.2); }
  &:active { background: rgba(20,184,166,0.4); }
  @media (max-width: 1024px) { display: none; }
`;
// 밴드2 우측의 자주 쓰는 액션 (별표·팔로우·업무추출) — 알약 버튼.
export const CtrlBtn = styled.button<{ $on: boolean; $primary?: boolean }>`
  height: 28px; padding: 0 12px;
  border-radius: 999px;
  font-size: 0.75rem; font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
  border: 1px solid ${p => p.$primary ? '#14B8A6' : p.$on ? '#5EEAD4' : '#E2E8F0'};
  background: ${p => p.$primary ? '#14B8A6' : p.$on ? '#F0FDFA' : '#FFFFFF'};
  color: ${p => p.$primary ? '#FFFFFF' : p.$on ? '#0F766E' : '#64748B'};
  transition: background 0.12s, border-color 0.12s;
  &:hover { border-color: #5EEAD4; }
  &:focus-visible { outline: 2px solid #5EEAD4; outline-offset: 2px; }
  /* 폰 터치 타깃. ★ 2026-09-07 (Irene: "셀렉트나 선택버튼이 왜 이렇게 글자크기에 안맞게 커?
     높이도 높고") — 높이만 40 으로 올리고 글자는 12px 로 둬서 **칩 안이 텅 비어** 보였다.
     높이를 반응형 원칙의 현재 타깃(36)으로 낮추고 글자를 13px 로 올려 비율을 맞춘다.
     둘 중 하나만 고치면 같은 어긋남이 반대쪽으로 남는다. */
  @media (max-width: 640px) { height: 36px; padding: 0 12px; font-size: 0.8125rem; }
`;
export const MetaChip = styled.span<{ $hidePhone?: boolean }>`
  padding: 2px 8px;
  background: #F1F5F9; color: #475569;
  font-size: 0.6875rem; font-weight: 500;
  border-radius: 999px;
  /* 좁은 폰에서 밴드2 를 한 줄로 지키기 위해 자리를 내주는 칩. 정보는 아래 메시지 목록이 대신한다. */
  ${p => p.$hidePhone ? '@media (max-width: 420px) { display: none; }' : ''}
`;
// 2026-11-27 — 등록된 고객의 메일 표시(밴드2). 누르면 고객 상세. «고객» 글자 + 이름 + 영업 단계.
export const ClientBadge = styled.button`
  display: inline-flex; align-items: center; gap: 6px; flex-shrink: 0; max-width: 260px;
  padding: 2px 9px 2px 3px; border-radius: 999px;
  border: 1px solid #99F6E4; background: #F0FDFA; color: #0F766E;
  font-size: 0.6875rem; font-weight: 600; cursor: pointer; white-space: nowrap;
  &:hover { border-color: #14B8A6; }
  &:focus-visible { outline: 2px solid #5EEAD4; outline-offset: 2px; }
  /* 폰 한 줄 밴드 — 고객 배지가 폭을 다 먹어 담당·읽음·태그 칩(누르는 것)이 화면 밖이었다. 이름은 말줄임,
     영업 단계는 고객 상세에서 본다(Fable 검증 2026-11-28 S2). */
  @media (max-width: 640px) { max-width: 55%; }
`;
export const ClientBadgeKind = styled.span`
  padding: 1px 7px; border-radius: 999px; background: #14B8A6; color: #FFFFFF; font-weight: 700;
`;
export const ClientBadgeName = styled.span`
  min-width: 0; overflow: hidden; text-overflow: ellipsis;
`;
export const ClientBadgeStage = styled.span`
  color: #0D9488; font-weight: 500;
  @media (max-width: 640px) { display: none; }
  &::before { content: '·'; margin-right: 6px; color: #5EEAD4; }
`;
// 목록 행 — 고객에 연결된 메일 표시(제목 앞). SentTag 와 같은 규격, 채운 색으로 가른다.
export const ClientTag = styled.span`
  display: inline-flex; align-items: center; flex-shrink: 0;
  margin-right: 5px; padding: 1px 6px; border-radius: 4px;
  background: #14B8A6; color: #FFFFFF;
  font-size: 0.625rem; font-weight: 700; vertical-align: middle;
`;
export const AddLabelChip = styled.button<{ $color: string }>`
  padding: 2px 10px; border-radius: 999px;
  font-size: 0.6875rem; font-weight: 600;
  cursor: pointer;
  color: ${p => p.$color};
  background: #FFFFFF;
  border: 1px dashed ${p => p.$color}88;
  &:hover { background: ${p => p.$color}12; }
`;

// 라벨 붙이기 팝오버 안의 후보 목록 — 여기서는 감싸도 된다(밴드가 아니라 팝오버라 자라도 무해).
export const LabelPickList = styled.div`
  display: flex; flex-wrap: wrap; gap: 6px;
  max-height: 200px; overflow-y: auto;
`;
export const LabelPickEmpty = styled.div`
  font-size: 0.75rem; color: #94A3B8; padding: 2px 2px 4px;
`;

// 팝오버 안의 고르기 목록 — 공용 components/Common/pickerList 한 벌(문서 공동 편집자도 쓴다)
export { PickerFilter, PickerList, PickerItem, PickerHint } from '../../components/Common/pickerList';

// 팝오버 안에서만 쓰인다 — 폭은 팝오버를 채운다(96px 고정은 툴바에 서 있던 시절의 값).
export const NewLabelInput = styled.input`
  height: 28px; padding: 0 10px;
  border: 1px dashed #CBD5E1; border-radius: 999px;
  font-size: 0.6875rem; color: #334155;
  width: 100%; box-sizing: border-box;
  &::placeholder { color: #94A3B8; }
  &:focus { outline: none; border-color: #14B8A6; border-style: solid; }
  &:disabled { opacity: 0.5; }
`;
// 메일 본문은 상세 패널(이미 카드) 안에서 또 카드로 감싸지 않는다 — 읽는 화면은 넓고 평평해야 한다.
// 메시지끼리는 구분선으로만 나누고, 내가 보낸 메일은 좌측 민트 라인 + 옅은 배경으로만 구분한다.
// 본문 iframe 은 내용 높이만큼 늘어나고, 길어지면 이 스크롤러가 끝까지 스크롤한다.
/* 상세 본문 칸 — 원문(MessagesScroll)과 답장 줄(DetailFooter)을 감싼다.
   ★ 폰(≤640)에서는 버튼 줄을 화면에 고정하지 않는다 (2026-10-22, Irene: "이메일도 푸터가 모바일에서 이상해. 상세가.
     제대로 푸터 공백이 안없어지고" — 같은 날 «모바일에서는 모든 고정푸터 다 고정 안해야» 규칙의 메일 상세 몫).
     옛 폰 화면: 답장 줄이 바닥에 붙어 두 줄 125px 을 늘 먹고 채팅 버튼이 그 위를 덮었다 · 답장을 열면 아래 55%(464px)가
     따로 스크롤하는 상자가 되어 원문이 눌렸다. 이제 폰에서는 이 칸 하나가 원문 → 답장 줄 → 답장 창을 차례로 굴린다
     (머리·메타 두 밴드는 그대로 위에 남는다). 내용이 짧으면 답장 줄은 바닥(margin-top:auto).
     태블릿·데스크탑은 display:contents 라 종전 그대로(원문만 스크롤 + 답장 줄 바닥 고정). */
export const DetailScroll = styled.div`
  display: contents;
  @media (max-width: 640px) {
    display: flex; flex-direction: column;
    flex: 1; min-height: 0; overflow-y: auto;
    overscroll-behavior: contain;
    background: #FFFFFF;
  }
`;
export const MessagesScroll = styled.div`
  flex: 1; min-height: 0; overflow-y: auto;
  padding: 0 24px 24px;
  background: #FFFFFF;
  @media (max-width: 640px) { padding: 0 16px 16px; flex: none; min-height: auto; overflow: visible; }
`;
export const MessageCard = styled.div<{ $outbound: boolean }>`
  background: ${p => p.$outbound ? '#F8FDFC' : 'transparent'};
  border-left: ${p => p.$outbound ? '3px solid #5EEAD4' : 'none'};
  /* ★ 2026-08-24 (Irene) — "답변한 거 우측 여백은 박스 안으로 안 잡혀. 끝까지 붙어서 이상해."
     보낸 메일은 배경색이 달라 박스로 읽힌다. 그런데 안쪽 여백이 왼쪽에만 있어서
     글이 박스 오른쪽 벽에 그대로 닿았다. 색이 있는 영역은 **양쪽 대칭**이어야 박스로 보인다.
     받은 메일(투명)은 여백을 주지 않는다 — 배경이 없어 들여쓰기만 생겨 어긋나 보인다. */
  padding-left: ${p => p.$outbound ? '13px' : '0'};
  padding-right: ${p => p.$outbound ? '13px' : '0'};
  border-radius: ${p => p.$outbound ? '0 8px 8px 0' : '0'};
  border-bottom: 1px solid #E2E8F0;
  padding-bottom: 12px;
  &:last-child { border-bottom: none; padding-bottom: 0; }
`;
/** 메일 머리 칸이 이 폭 이하이면 두 줄 배치(①보낸 사람·시간 ②받은 주소·아이콘) — 화면 폭이 아니라 칸 폭으로 가른다 */
export const MSG_HEAD_NARROW = 480;
/* 옆 칸을 모두 연 노트북(1025~1100)에서는 머리가 136~212px 까지 준다 — 이름·주소를 위아래로, 받은 주소와 단추도 줄을 나눈다 (2026-12-31) */
export const MSG_HEAD_TINY = 260;
export const MessageHeader = styled.div<{ $clickable?: boolean }>`
  /* 2026-12-30 (Irene: "이 영역이 너무 쓸데없이 높아 … 3행이 되는 경우가 일반적이야") — 보낸 사람·주소가 글자로 이어져
     좁은 칸에서 주소마다 줄이 갈렸다. 이제 보낸 사람 한 줄 + 주소 한 줄이고 넘치면 말줄임, 펼치기는 MessageAddrLine.
     (2026-09-09 «한자씩 엔터쳐지니 이상하고» 의 원인이던 줄바꿈 자체가 없다.) */
  container-type: inline-size;
  padding: 10px 0 4px;
  background: transparent;
  ${p => p.$clickable && `
    cursor: pointer;
    &:hover { background: #F8FAFC; }
    &:focus-visible { outline: 2px solid #F43F5E; outline-offset: -2px; border-radius: 6px; }
  `}
`;
export const MsgHead = styled.div`
  display: flex; flex-wrap: wrap; align-items: center; column-gap: 10px;
  @container (max-width: ${MSG_HEAD_NARROW}px) { flex-direction: column; flex-wrap: nowrap; align-items: stretch; }
`;
/* 넓은 칸에서는 두 묶음이 풀려(contents) 보낸 사람·시간·아이콘이 한 줄, 주소가 다음 줄이다 */
export const MsgHeadRow = styled.div`
  display: contents;
  @container (max-width: ${MSG_HEAD_NARROW}px) { display: flex; align-items: center; gap: 8px; min-width: 0; }
  @container (max-width: ${MSG_HEAD_TINY}px) { flex-wrap: wrap; gap: 0 8px; }
`;
export const MsgHeadMeta = styled.div`
  order: 2; display: flex; align-items: center; gap: 10px; flex-shrink: 0;
`;
export const MsgHeadTools = styled.div`
  order: 3; display: flex; align-items: center; gap: 4px; flex-shrink: 0; margin-left: auto;
  @container (max-width: ${MSG_HEAD_NARROW}px) { gap: 0; }
`;

// 접힌 메시지의 한 줄 미리보기 (#262 M2) — 스레드를 열면 최신만 펼쳐지고 과거는 이 줄로 남는다.
export const MsgCollapsedPreview = styled.div`
  /* #272 — 옛 스타일은 회색 한 줄뿐이라 "본문이 잘린 것"처럼 보였다.
     옅은 카드로 감싸 "이건 접힌 요약" 이라고 형태로 말한다. */
  margin: 0 0 12px;
  padding: 7px 10px;
  background: #F8FAFC;
  border: 1px solid #EEF2F6;
  border-radius: 8px;
  font-size: 0.8125rem; line-height: 1.5;
  color: #94A3B8;
  cursor: pointer;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  &:hover { color: #64748B; background: #F1F5F9; }
`;

// 접힘/펼침 표시 — 헤더 우측. 펼치면 180도 회전.
export const MsgChevron = styled.span<{ $open: boolean }>`
  display: inline-flex; align-items: center; justify-content: center;
  color: #94A3B8; flex-shrink: 0;
  transform: rotate(${p => (p.$open ? '180deg' : '0deg')});
  transition: transform 0.18s ease;
  @media (prefers-reduced-motion: reduce) { transition: none; }
`;

// 후속 조치 칩 — 스레드 목록에서 "답이 안 왔다 / 애초에 안 나갔다" 를 알린다.
export const FollowUpChip = styled.span<{ $tone: 'warn' | 'err' }>`
  display: inline-flex; align-items: center; align-self: flex-start;
  margin-top: 4px; padding: 2px 8px; border-radius: 10px;
  font-size: 0.6875rem; font-weight: 600; white-space: nowrap;
  background: ${p => (p.$tone === 'warn' ? '#FFFBEB' : '#FEF2F2')};
  color: ${p => (p.$tone === 'warn' ? '#D97706' : '#DC2626')};
  border: 1px solid ${p => (p.$tone === 'warn' ? '#FDE68A' : '#FECACA')};
`;

// 발송 상태 칩 — 읽기 전용 상태 표시(버튼 아님)라 상태 색을 쓴다. UI_DESIGN_GUIDE §1.7 3톤 규칙은 액션 버튼 한정.
// 2R-2 — 'info' 는 낙관 반영 중인 "발송 중…" 카드용. 아직 실패가 아니므로 빨강/노랑을 쓰지 않는다.
const CHIP_TONE = {
  warn: { bg: '#FFFBEB', fg: '#D97706', bd: '#FDE68A' },
  err: { bg: '#FEF2F2', fg: '#DC2626', bd: '#FECACA' },
  info: { bg: '#F1F5F9', fg: '#475569', bd: '#CBD5E1' },
} as const;
export const DeliveryChip = styled.span<{ $tone: 'warn' | 'err' | 'info' }>`
  display: inline-flex; align-items: center;
  padding: 2px 8px; border-radius: 10px;
  font-size: 0.6875rem; font-weight: 600; white-space: nowrap;
  background: ${p => CHIP_TONE[p.$tone].bg};
  color: ${p => CHIP_TONE[p.$tone].fg};
  border: 1px solid ${p => CHIP_TONE[p.$tone].bd};
`;
export const MsgForwardBtn = styled.button`
  background: transparent; border: 1px solid #E2E8F0; color: #475569;
  padding: 3px 10px; border-radius: 6px; font-size: 0.6875rem; font-weight: 600; cursor: pointer;
  transition: background 0.15s, border-color 0.15s;
  &:hover { background: #F0FDFA; border-color: #99F6E4; color: #0F766E; }
`;
// ★ 2026-09-09 — 메시지 헤더의 액션 3개(내용 복사·새 창·전달)를 아이콘으로 접는다.
//   Irene: "우측에 내용 접는 아이콘부터 시간표시, 내용복사 전체보기 전달도 반응형이 제대로
//           안되고 있어" → "적합한 아이콘이라면 그렇게 하자."
//   글자 버튼 3개는 ~200px 를 상시 먹어 좁은 폭에서 시간·상태 칩과 자리를 다퉜다.
//   셋 다 메일 클라이언트/웹의 **정착된 아이콘**이 있어 뜻을 잃지 않는다(판정 근거는 호출부 주석).
//   36×36 — CLAUDE.md 반응형 원칙 2(아이콘 버튼 최소 36×36) + UISPEC 가드 토큰(36/40/44).
//   글리프는 16px 이고 나머지는 터치 여백이다.
export const MsgIconBtn = styled.button<{ $tone?: 'ok' | 'err' }>`
  width: 36px; height: 36px; flex-shrink: 0;
  display: inline-flex; align-items: center; justify-content: center;
  background: transparent; border: none; border-radius: 8px; cursor: pointer;
  color: ${p => (p.$tone === 'ok' ? '#0F766E' : p.$tone === 'err' ? '#DC2626' : '#64748B')};
  transition: background 0.15s, color 0.15s;
  /* 결과 색(성공 teal · 실패 red)은 hover 가 덮지 않는다 — 덮으면 마우스를 올린 채
     누른 사람에게는 결과 색이 안 보인다(실측: 복사 직후 색이 hover 값으로 나왔다). */
  &:hover { background: #F1F5F9; color: ${p => (p.$tone === 'ok' ? '#0F766E' : p.$tone === 'err' ? '#DC2626' : '#0F172A')}; }
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: -2px; }
`;
export const MessageFrom = styled.div`
  order: 1; flex: 1 1 0; min-width: 0;
  display: flex; align-items: center; gap: 4px;
  font-size: 0.8125rem; font-weight: 600; color: #0F172A;
  white-space: nowrap; overflow: hidden;
  /* 밑폭 110px — 오래된 메일은 시간이 날짜(93px)라 136px 칸에서 이름이 35px 로 눌렸다. 안 들어가면 날짜가 다음 줄로 간다 (2027-01-01) */
  @container (max-width: ${MSG_HEAD_TINY}px) { flex: 1 1 110px; flex-direction: column; align-items: flex-start; gap: 0; }
`;
export const SenderName = styled.span`flex: 0 1 auto; min-width: 0; max-width: 100%; overflow: hidden; text-overflow: ellipsis;`;
/* 꺾쇠와 주소가 떨어지지 않게 한 묶음 — 주소 메뉴 버튼이 스스로 줄어들며 말줄임한다 */
export const SenderAddr = styled.span`
  display: flex; flex: 0 1 auto; min-width: 0; max-width: 100%;
  & > span { min-width: 0; }
  & > span > button { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
`;
export const MessageTime = styled.div`
  font-size: 0.6875rem; color: #94A3B8;
`;
export const MessageBodyFrame = styled.iframe`
  width: 100%;
  min-height: 40px;   /* 짧은 답장은 짧게 — 아래가 비어 늘어지지 않는다 */
  border: none;
  display: block;
  background: transparent;
`;
export const MessageBodyText = styled.div`
  padding: 4px 0 8px;
  font-size: 0.875rem; color: #334155;
  /* ★ pre-wrap 은 **긴 낱말을 끊지 않는다** — 끊을 자리 없는 URL 하나가 칸을 밀어
     모바일에서 본문이 좌우로 흔들리던 원인(Irene 2026-09-09). 폭을 못 넘게 잠근다. */
  max-width: 100%;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
  font-family: -apple-system, sans-serif;
  line-height: 1.65;
`;
export const Attachments = styled.div`
  padding: 10px 0 2px;
  border-top: 1px solid #F1F5F9;
  display: flex; flex-wrap: wrap; align-items: flex-start; gap: 6px;
`;
export const Attachment = styled.div`
  display: inline-flex; align-items: center; gap: 6px;
  font-size: 0.75rem; color: #475569; font-family: inherit;
  padding: 5px 10px; border: 1px solid #E2E8F0; border-radius: 8px; background: #F8FAFC;
  cursor: pointer; transition: border-color 0.12s, color 0.12s, background 0.12s;
  & > svg { width: 13px; height: 13px; flex-shrink: 0; }
  &:hover:not(:disabled) { border-color: #14B8A6; color: #0F766E; background: #F0FDFA; }
  &:disabled { cursor: default; opacity: 0.7; }
`;
// #215-I — 스레드 리스트 1행 우측 메타의 첨부 클립. 정보성 아이콘이라 ThreadTime 과 같은 slate 톤,
//   강조 칩(하단 위계)과 섞지 않는다. flex-shrink:0 이라 좁은 폭에서도 제목 줄을 먹지 않는다.
export const ListClip = styled.span`
  display: inline-flex; align-items: center; flex-shrink: 0;
  color: #94A3B8;
  & > svg { width: 13px; height: 13px; }
`;
// #215 — 첨부 칩 + 내려받기 아이콘을 한 덩어리로 묶는다 (칩 본체 = 미리보기, 아이콘 = 내려받기).
export const AttachmentGroup = styled.div`
  display: inline-flex; align-items: center; gap: 4px;
`;
export const AttachDownloadBtn = styled.button`
  display: inline-flex; align-items: center; justify-content: center;
  width: 28px; height: 28px; padding: 0;
  border: 1px solid #E2E8F0; border-radius: 8px; background: #F8FAFC;
  color: #64748B; cursor: pointer; transition: border-color 0.12s, color 0.12s, background 0.12s;
  & > svg { width: 13px; height: 13px; }
  &:hover { border-color: #14B8A6; color: #0F766E; background: #F0FDFA; }
  /* 터치 환경에서 타겟 확보 — 반응형 원칙 2 (아이콘 버튼 최소 36) */
  @media (hover: none), (max-width: 640px) { width: 36px; height: 36px; }
`;
/* 진행률은 아이콘 자리 안에 들어간다 — 버튼 크기를 바꾸면 첨부 줄이 흔들린다. */
export const AttachDlPct = styled.span`
  font-size: 0.625rem; font-weight: 700; color: #0D9488; line-height: 1;
`;
export const AttachErr = styled.span`
  font-size: 0.6875rem; font-weight: 500; color: #B91C1C;
`;
// 하단 액션 영역 — 본문과 같은 흰 바탕. 회색/흰 박스를 겹쳐 띄우지 않는다(박스 속 박스 금지).
export const DetailFooter = styled.div`
  padding: 14px 24px;
  border-top: 1px solid #E2E8F0;
  background: #FFFFFF;
  /* ★ 55vh 만 쓰면 아이폰에서 거짓이다 — vh 는 키보드가 올라와도 줄지 않아(844 기준 464px)
     답장 칸이 보이는 영역(약 500)을 다 먹고 원문이 0 으로 눌렸다(#436). 보이는 높이(--vvh)로도 상한을 건다.
     --vvh 가 없는 환경(데스크탑 등)에서는 100vh 로 떨어져 종전과 같다. */
  max-height: min(55vh, calc(var(--vvh, 100vh) * 0.55));
  overflow-y: auto;
  /* ★ 2026-08-24 (Irene: "에디터 영역 위로 비어서 스크롤 내리면 내용이 지저분하게 비치잖아.
     스티키할 때 위로 바짝 붙여") — sticky 의 기준선은 스크롤 컨테이너의 **콘텐츠 박스**라
     위 padding 만큼 아래에서 멈춘다. 그 틈으로 본문이 지나가 비쳤다.
     padding 만큼 음수를 주면 위에 바짝 붙는다 (Q docs PostsPage 가 쓰는 것과 같은 방식). */
  --pq-sticky-top: -14px;
  /* 폰 — 제 상자로 스크롤하지 않고 위 DetailScroll 의 흐름에 놓인다(높이 상한·안쪽 스크롤 없음).
     아래 여백은 우하단 대화 버튼(FAB)이 마지막 버튼을 덮지 않을 만큼(--pq-fab-clearance 계약) — 키보드가 뜨면 FAB 가
     없으므로 14px 로 돌아간다. 에디터 도구줄 sticky 기준도 바깥 칸(여백 없음)이라 0. */
  @media (max-width: 640px) {
    max-height: none; overflow: visible; flex-shrink: 0;
    margin-top: auto;
    padding-bottom: var(--pq-fab-clearance, calc(88px + var(--pq-safe-bottom, 0px)));
    --pq-sticky-top: 0px;
    body[data-keyboard-up='1'] & { padding-bottom: 14px; }
  }
`;
export const ReplyBar = styled.div`
  display: flex; align-items: center; justify-content: flex-start; gap: 8px; flex-wrap: wrap;
  padding: 0; border: none; background: transparent;
`;
export const Composer = styled.div`
  display: flex; flex-direction: column; gap: 8px;
  /* ★ 에디터는 좌우 풀 폭 (Irene 2026-08-24 "에디터는 그냥 좌우 풀로 넣어야 하는 거 아니야?").
     메일 본문은 넓게 쓰는 영역인데 컴포저 여백에 눌려 있었다. 에디터만 DetailFooter 여백을 되민다. */
  & > .pq-rich-editor { margin-left: -24px; margin-right: -24px; border-radius: 0; border-left: 0; border-right: 0; }
`;
export const ComposerTo = styled.div`
  font-size: 0.75rem; color: #64748B;
  strong { color: #0F172A; font-weight: 600; }
`;
/* 답장 받는 사람 줄 · 답장 범위 줄 · 참조/숨은참조 «추가» 줄 (2026-11-13) — 라벨은 CcField 와 같은 글자(0.75rem/600) */
export const ReplyAddrLabel = styled.label`
  font-size: 0.75rem; font-weight: 600; color: #64748B; flex-shrink: 0; min-width: ${ADDR_LABEL_W}px;
`;
export const ReplyToRow = styled.div`
  display: flex; align-items: center; gap: 8px;
`;
export const ReplyToGrow = styled.div`
  flex: 1; min-width: 0;
`;
export const AddrAddRow = styled.div`
  display: flex; align-items: center; gap: 4px 16px; flex-wrap: wrap;
`;
/* AI 진행 줄 — **쓰는 자리 바로 위**에서 말한다 (2026-09-16).
   답장창 맨 아래 버튼의 스피너만으로는 본문이 긴 메일에서 화면 밖이라 보이지 않았다.
   포인트색 계열이되 에러(붉은 박스)와 구별되게 옅은 배경으로 둔다. */
export const AiWorkingLine = styled.div`
  display: flex; align-items: center; gap: 8px;
  padding: 8px 10px; margin-bottom: 6px;
  background: #FFF1F2; color: #9F1239;
  border: 1px solid #FECDD3; border-radius: 8px;
  font-size: 0.75rem; font-weight: 600;
`;

const aiPulse = keyframes`
  0%, 100% { opacity: 1; transform: scale(1); }
  50% { opacity: 0.35; transform: scale(0.8); }
`;

export const AiDot = styled.span`
  width: 8px; height: 8px; flex-shrink: 0; border-radius: 50%;
  background: linear-gradient(135deg, #F43F5E 0%, #BE185D 100%);
  animation: ${aiPulse} 1.1s ease-in-out infinite;
  @media (prefers-reduced-motion: reduce) { animation: none; }
`;

export const ComposerError = styled.div`
  padding: 8px 10px;
  background: #FEF2F2; color: #B91C1C;
  border: 1px solid #FECACA; border-radius: 8px;
  font-size: 0.75rem;
`;
// 좌측 정렬 고정 — [보내기] [AI] [취소]. 버튼이 좌우로 튀지 않게 space-between 을 쓰지 않는다.
// ★ 2026-08-24 (Irene: "보내기 버튼 있는 곳만 푸터로 붙어야 하지 않아? 버튼 안보여서 한참 헤맸어")
//   본문이 길어지면 이 줄이 화면 밖으로 밀려 보내기 버튼을 찾을 수 없었다 — 버튼을 못 찾으면
//   기능이 없는 것과 같다. 스크롤 컨테이너 바닥에 붙여 항상 보이게 한다.
//   배경을 불투명하게 깔지 않으면 본문이 버튼 뒤로 비쳐 지저분해진다.
/* 임시 답변 체크 — 보내기 버튼 줄 안(2026-12-30, 따로 한 줄 40px 을 먹었다). 줄이 좁으면 아래로 감긴다. 라벨 클릭으로도 토글. */
export const KeepNeededRow = styled.div`
  display: flex; align-items: center; gap: 6px;
  min-height: 40px; margin-left: 4px;
  font-size: 0.75rem; color: #475569;
  /* 네이티브 체크박스 — 크기를 손으로 적지 않는다(장식 높이가 UISPEC 래칫을 올린다). */
  input { accent-color: #0D9488; cursor: pointer; }
  label { cursor: pointer; line-height: 1.5; }
`;

export const ComposerActions = styled.div`
  display: flex; align-items: center; justify-content: flex-start; gap: 8px;
  flex-wrap: wrap;
  position: sticky; z-index: 6;   /* 편집기 도구줄(5)보다 위 — 첨부를 펼쳐 칸이 길어지면 도구줄이 보내기 버튼을 덮었다 */
  /* ★ 2026-10-20 (Irene: "하단 버튼 아래에 빈 공간이 있어서 뒷 내용이 보여") — sticky 의 기준선은
     스크롤 상자의 콘텐츠 박스라 bottom 0 이면 DetailFooter 아래 padding(14px) 만큼 위에서 멈춘다.
     그 틈으로 본문이 지나가 비쳤다. 위쪽 --pq-sticky-top 과 같은 방식으로 padding 만큼 음수를 준다.
     DetailFooter 의 padding 숫자와 같아야 한다 — 바꿀 땐 둘을 같이. */
  bottom: -14px;
  background: #FFFFFF;
  border-top: 1px solid #E2E8F0;
  /* 스크롤 컨테이너는 DetailFooter (padding 14px 24px) — 그 여백을 되밀어 끝까지 덮는다.
     안 덮으면 좌우 틈으로 본문이 비쳐 지저분하다. 아래도 -14px 로 바닥에 정확히 붙인다.
     ★ 그러려면 이 줄이 Composer 의 **마지막 자식**이어야 한다 — 뒤에 형제가 있으면 끝까지 내렸을 때
     그 형제가 버튼 줄 아래에 빈 띠로 남는다(단축키 안내가 그랬다 → 이 줄 안으로 옮김). */
  margin: 4px -24px -14px;
  /* ★ 원시 env() 를 쓰면 안 된다 — 단일 원천은 --pq-safe-bottom 이고,
     index.css 가 키보드 up 시 body[data-keyboard-up='1'] 로 그것을 0 으로 내린다.
     env() 는 키보드가 홈 인디케이터를 덮은 뒤에도 34px 를 계속 보고하므로 그 override 를
     통과해 버려, 키보드 위에 아무것도 없는 빈 띠가 남는다
     (Irene 2026-08-28 "키보드 올라간 상태에서 넓게 잡혀서 이상한 여백" 과 같은 계열).
     ※ 이 주석에 백틱을 쓰지 말 것 — styled 템플릿 리터럴이 그 자리에서 끊긴다. */
  padding: 10px 24px calc(14px + var(--pq-safe-bottom, 0px));
  /* 폰에서 키보드가 올라오면 버튼 줄은 **따라 올라오지 않는다** (#436 — "키보드 올라오면 버튼이 꼭 같이
     올라와야 해?"). 붙박이로 두면 키보드 바로 위 69px 을 늘 차지해 쓰는 칸이 그만큼 준다.
     본문 끝에 두면 다 쓴 뒤 내려서 누른다. 키보드를 내리면 다시 바닥에 붙는다. */
  @media (max-width: 768px) {
    body[data-keyboard-up='1'] & { position: static; margin-bottom: 0; }
  }
  /* 폰은 고정하지 않는다(위 DetailScroll 주석) — 답장 창 끝, 내용 뒤에 놓인다. 바닥 되밀기·안전영역도 필요 없다
     (DetailFooter 아래 여백이 FAB·안전영역 몫을 맡는다). */
  @media (max-width: 640px) {
    position: static; margin-bottom: 0; padding-bottom: 0;
  }
`;
/* 버튼 줄 안 오른쪽 끝 — 줄이 좁으면 아래로 감긴다. 단축키는 키보드가 있는 폭에서만 뜻이 있다. */
export const ComposerHint = styled.span`
  margin-left: auto;
  font-size: 0.6875rem; color: #94A3B8;
  @media (max-width: 640px) { display: none; }
`;
// AI 답변 제안 — Coral 강조 (AI 감지/액션 컬러)
// 자동·마케팅 메일 — AI 답변 비노출 안내 (게이트)
export const Loading = styled.div`
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  padding: 60px 24px;
  font-size: 0.8125rem; color: #94A3B8;
  gap: 12px;
`;
export const Spinner = styled.div`
  width: 24px; height: 24px;
  border: 2px solid #E2E8F0;
  border-top-color: #14B8A6;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
  @keyframes spin { to { transform: rotate(360deg); } }
`;
export const ErrorBar = styled.div`
  margin: 12px 16px;
  padding: 10px 12px;
  background: #FEF2F2; color: #B91C1C;
  border: 1px solid #FECACA; border-radius: 8px;
  font-size: 0.75rem;
`;
export const EmptyList = styled.div`
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  flex: 1; padding: 48px 24px; gap: 12px;
`;
export const EmptyIcon = styled.svg`
  width: 48px; height: 48px;
  color: #CBD5E1;
`;
export const EmptyText = styled.div`
  font-size: 0.8125rem; color: #64748B;
`;
export const Empty = styled.div`
  padding: 60px 24px; text-align: center;
  font-size: 0.8125rem; color: #64748B;
`;
// 첨부 아이콘 — 이모지(📎) 대신 SVG (플랫폼 아이콘 통일, 폰트 의존 제거)
export const ClipIcon = styled.svg`
  width: 13px; height: 13px; flex-shrink: 0; vertical-align: -2px; color: #64748B;
`;
// 작업대 오버레이 뒤 dim (태블릿·폰)
export const CtxBackdrop = styled.div`
  position: fixed; inset: 0; z-index: 40;
  background: rgba(15, 23, 42, 0.35);
  @media (min-width: 1025px) { display: none; }
`;
// 보내는 사람(Send-as) — 주소가 2개 이상일 때만 뜬다
// ★ 운영 #451 (2026-10-02, Irene: *"메일 답장할 때 모바일에서 보내는 사람 칸이 다 망가져. 좁게."*)
//   한 줄에 라벨 · 주소 선택 · 도움말 · [주소로 보내기(등록)] 이 다 서 있어 폰(폭 ~360)에서 주소 칸이
//   100px 남짓으로 눌렸다. 폰에서는 줄을 바꾸고 **주소 칸이 남는 폭을 다 쓴다** — 보조 버튼은 다음 줄로.
export const ComposerFrom = styled.div`
  display: flex; align-items: center; gap: 8px;
  @media (max-width: 640px) { flex-wrap: wrap; row-gap: 6px; }
`;
export const FromLbl = styled.span`font-size: 0.75rem; font-weight: 600; color: #64748B; flex-shrink: 0; min-width: ${ADDR_LABEL_W}px;`;
export const FromSelect = styled.div`
  flex: 1; min-width: 0; max-width: 320px;
  @media (max-width: 640px) { flex: 1 1 calc(100% - 120px); max-width: none; }
`;
// 처리됨 — 그 자리에 남되 조용히 물러난다 (행을 지우면 아래가 위로 밀려 읽던 자리가 흔들린다)
export const HandledBadge = styled.span`
  height: 24px; padding: 0 8px; margin-left: auto;
  display: inline-flex; align-items: center;
  border-radius: 999px; background: #F1F5F9; color: #94A3B8;
  font-size: 0.6875rem; font-weight: 700; line-height: 1;
`;
// 보내는 주소가 하나뿐일 때 — 설정으로 가는 길
export const FromManage = styled.button`
  flex-shrink: 0; border: none; background: none; padding: 0 2px; cursor: pointer;
  font-size: 0.6875rem; font-weight: 600; color: #0F766E;
  &:hover { text-decoration: underline; }
  /* 폰 — 주소 칸 아래 자기 줄로, 긴 주소는 줄바꿈(#451) */
  @media (max-width: 640px) { flex-basis: 100%; text-align: left; white-space: normal; overflow-wrap: anywhere; padding: 6px 2px; }
`;

// 폴더 맥락 일괄 액션 버튼 — Secondary(ghost). $confirm 이면 2단계 확인(Coral 강조).
// 운영 #308 — "모두 읽음 버튼이 혼자 큰데... 회색 버튼으로 하거나 뭔가 조치를 취해서 버튼 역할이라고
//   알 수 있게만 하고 사이즈는 필터랑 같게." 같은 줄에 선 FilterToggleBtn 은 28px/7px/투명인데
//   이것만 36px/8px/흰배경이라 줄이 어그러져 보였다. 치수는 필터와 **같은 값**을 쓰고
//   (min-height 28 · padding 4px 9px · radius 7 · font 12/600), 대신 배경을 회색으로 채워
//   "누를 수 있는 것" 임을 형태로 알린다(필터 토글은 투명 — 둘이 구분된다).
/** 일괄 처리가 **상한에 걸려 일부만** 처리됐다는 줄 (2026-09-17).
 *  조용히 자르면 사용자는 "눌렀는데 안 없어진다" 로 읽는다 — 남은 것이 있다는 사실을 말한다.
 *  버튼이 아니라 알림이므로 액션 3톤 규칙 밖이다(읽기 전용 상태 표시). */
export const BulkCappedNote = styled.div`
  flex-basis: 100%;
  margin-top: 2px; padding: 0 2px;
  color: #92400E; font-size: 0.6875rem; font-weight: 600; line-height: 1.4;
`;
export const BulkSharedNote = styled.div`
  flex-basis: 100%;
  margin-top: 2px; padding: 0 2px;
  color: #475569; font-size: 0.6875rem; font-weight: 600; line-height: 1.4;
`;
export const BulkAction = styled.button<{ $confirm?: boolean }>`
  flex-shrink: 0; align-self: center;
  display: inline-flex; align-items: center; gap: 5px;
  min-height: 28px; padding: 4px 9px; margin-left: auto;
  border-radius: 7px; font-size: 0.75rem; font-weight: 600; cursor: pointer;
  white-space: nowrap;
  & > svg { flex-shrink: 0; }
  background: ${(p) => (p.$confirm ? '#FFF1F2' : '#F1F5F9')};
  color: ${(p) => (p.$confirm ? '#E11D48' : '#475569')};
  border: 1px solid ${(p) => (p.$confirm ? '#FDA4AF' : '#E2E8F0')};
  transition: background 0.15s, color 0.15s, border-color 0.15s;
  &:hover:not(:disabled) {
    background: ${(p) => (p.$confirm ? '#FFE4E6' : '#E2E8F0')};
    border-color: ${(p) => (p.$confirm ? '#FB7185' : '#CBD5E1')};
    color: ${(p) => (p.$confirm ? '#BE123C' : '#0F172A')};
  }
  &:disabled { opacity: 0.55; cursor: not-allowed; }
  &:focus-visible { outline: 2px solid #5EEAD4; outline-offset: 2px; }
`;

// 2R-1 — 스레드 전환 스켈레톤. 옛 스레드 내용을 즉시 지우고 이 고스트를 띄운다
//   (Irene: "리스트 클릭해도 상세내용이 너무 늦게 나와"). 스피너 하나보다 "무엇이 올지"가 보여
//   체감 대기가 짧다. 실제 카드와 같은 여백을 써서 도착 시 레이아웃이 튀지 않는다.
export const DetailSkeleton = styled.div`
  padding: 16px 20px;
  display: flex; flex-direction: column; gap: 14px;
`;
export const SkelLine = styled.div<{ $w?: string; $h?: number }>`
  width: ${(p) => p.$w || '100%'};
  height: ${(p) => p.$h || 12}px;
  border-radius: 6px;
  background: linear-gradient(90deg, #F1F5F9 25%, #E2E8F0 37%, #F1F5F9 63%);
  background-size: 400% 100%;
  animation: pqShimmer 1.2s ease-in-out infinite;
  @keyframes pqShimmer { 0% { background-position: 100% 50%; } 100% { background-position: 0 50%; } }
`;
export const SkelCard = styled.div`
  border: 1px solid #E2E8F0; border-radius: 10px; background: #fff;
  padding: 14px 16px;
  display: flex; flex-direction: column; gap: 10px;
`;

// #261 — 주소 모드 배너. 지금 무엇을 보고 있는지와 **빠져나가는 길**을 같이 보여준다.
//   들어가는 길만 있고 나오는 길이 없으면 사용자는 갇힌 것으로 느낀다.
export const AddressBanner = styled.div`
  display: flex; align-items: center; gap: 10px;
  margin: 0 0 8px; padding: 8px 12px;
  background: #EEF2FF; border: 1px solid #C7D2FE; border-radius: 8px;
`;
export const AddressBannerText = styled.div`
  flex: 1; min-width: 0;
  font-size: 0.75rem; font-weight: 600; color: #3730A3;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
`;
export const AddressBannerHint = styled.div`
  font-size: 0.6875rem; font-weight: 400; color: #6366F1; margin-top: 1px;
`;
export const AddressBannerClose = styled.button`
  flex-shrink: 0; padding: 4px 10px; min-height: 28px;
  background: #fff; border: 1px solid #C7D2FE; border-radius: 6px; cursor: pointer;
  font-size: 0.75rem; font-weight: 600; color: #4338CA;
  &:hover { background: #E0E7FF; }
`;

// "이 주소로 새 메일" 로 열었을 때 — 손대지 않고 남겨 둔 임시저장이 있다는 알림.
//   경고가 아니라 안심시키는 문장이므로 중립 톤(회색)이다.
export const KeptDraftNote = styled.div`
  margin: 0 0 10px;
  padding: 8px 12px;
  background: #F8FAFC;
  border: 1px solid #E2E8F0;
  border-radius: 8px;
  font-size: 0.75rem;
  line-height: 1.5;
  color: #475569;
`;

// 초안 자동저장 상태줄 — 폼 전체가 저장 대상이라 ✓ 뱃지 대신 줄로 말한다.
//   실패는 **무엇을 해야 하는지**까지 말한다(내용 복사) — "실패" 만 띄우면 사용자가 할 일이 없다.
export const DraftStatusLine = styled.span<{ $err?: boolean }>`
  display: inline-flex; align-items: center;
  margin-right: auto;
  font-size: 0.6875rem; line-height: 1.4;
  color: ${p => (p.$err ? '#B45309' : '#94A3B8')};
  font-weight: ${p => (p.$err ? 600 : 500)};
`;

// 초안을 못 불러왔을 때 상태줄 안의 «다시 불러오기»
export const DraftReloadBtn = styled.button`
  margin-left: 6px; padding: 4px 2px; border: 0; background: none; cursor: pointer; white-space: nowrap;
  font: inherit; color: #0F766E; text-decoration: underline;
`;

// 새 메일 아래줄의 상태줄 — [보내기][취소] 뒤에 붙는다. auto 여백을 쓰면 줄이 넘칠 때 버튼을 밀 수 있어 끈다.
// 불러온 새 메일 임시저장 — KeptDraftNote 와 같은 상자 + 오른쪽 [지우고 새로 쓰기] 글자 버튼
export const RestoredDraftNote = styled(KeptDraftNote)`
  display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;
`;
export const RestoredDraftDiscard = styled.button`
  border: none; background: none; padding: 4px 2px; min-height: 32px; cursor: pointer;
  font-size: 0.75rem; font-weight: 600; color: #0F766E; white-space: nowrap;
  &:hover { text-decoration: underline; }
`;

export const ComposeDraftStatus = styled(DraftStatusLine)`
  margin-right: 0; margin-left: 4px; min-width: 0;
`;

// 업체 스팸함 안내 — 스팸 탭 목록 위($inList) · 스팸 상세 본문 위. (docs/MAIL_SENT_SPAM_SYNC_DESIGN.md)
//   폰에서 입력 중(검색창)에는 접는다 — 부가 안내가 목록 높이를 먹지 않게(CLAUDE.md «모바일 입력» 절).
export const SpamProviderNote = styled.p<{ $inList?: boolean }>`
  margin: ${(p) => (p.$inList ? '0 16px 10px' : '12px 16px 0')};
  padding: 8px 12px; border-radius: 8px;
  background: #FFFBEB; border: 1px solid #FDE68A;
  font-size: 0.75rem; line-height: 1.6; color: #92400E;
  @media (max-width: 768px) {
    body[data-keyboard-up='1'] & { display: none; }
  }
`;

// 학습 안내 한 줄 (2026-10-15, docs/MAIL_CRITERIA_DESIGN.md §5) — 손으로 옮긴 결과를 목록 위에 알린다(토스트 금지).
//   폰에서 입력 중에는 접는다(CLAUDE.md «모바일 입력» 절).
export const LearnBar = styled.div`
  margin: 0 16px 10px; padding: 6px 8px 6px 12px; border-radius: 8px;
  background: #F0FDFA; border: 1px solid #99F6E4;
  display: flex; align-items: center; gap: 4px; flex-wrap: wrap;
  @media (max-width: 768px) {
    body[data-keyboard-up='1'] & { display: none; }
  }
`;
export const LearnText = styled.span`flex: 1 1 200px; min-width: 0; font-size: 0.75rem; line-height: 1.5; color: #0F766E;`;
export const LearnLink = styled.button`
  background: none; border: none; padding: 0 6px; min-height: 32px; cursor: pointer;
  font-size: 0.75rem; font-weight: 600; color: #0F766E; text-decoration: underline;
`;
export const LearnClose = styled.button`
  background: none; border: none; width: 32px; height: 32px; flex-shrink: 0; cursor: pointer;
  font-size: 1rem; color: #64748B; border-radius: 6px;
  &:hover { background: #CCFBF1; }
`;

// 사칭 의심 (2026-10-15, docs/MAIL_IMPERSONATION_DESIGN.md §3) — 자리·형태는 UncertainBadge 와 같고 톤만 위험(빨강).
//   폰은 title 이 안 뜬다 → 글자를 늘 보인다.
export const ImpersonationBadge = styled(UncertainBadge)`
  background: #FEE2E2; color: #B91C1C;
`;
// 스팸 폴더의 «왜 여기 왔나» — 회색 알약(RuleBadge 와 같은 모양).
export const SpamReasonBadge = styled(RuleBadge)``;
// 사칭 의심 안내 줄 — 상세 본문 위(SpamProviderNote 와 같은 자리·모양, 위험 톤).
export const ImpersonationNote = styled(SpamProviderNote)`
  background: #FEF2F2; border-color: #FECACA; color: #991B1B;
  ul { margin: 4px 0 0; padding-left: 18px; }
`;
// 첨부 칸 자리(본문 위) — 첨부 머리줄·칩 + 전달 원본 첨부 안내를 한 묶음으로(2026-12-15).
export const ComposeAttachSlot = styled.div`
  display: flex; flex-direction: column; gap: 8px;
`;
/* 첨부 단추 + Cue 요청 바 한 줄 (2026-12-30) — 둘 다 본문 바로 위 자리를 지키되 줄을 나눠 쓴다.
   첨부를 펼쳤거나 붙은 파일이 있으면 첨부가 한 줄을 다 쓰고, 칸이 좁으면(폰) Cue 바가 다음 줄로 감긴다. */
export const AttachCueRow = styled.div`
  display: flex; flex-wrap: wrap; align-items: stretch; gap: 8px;
  & > ${ComposeAttachSlot} { flex: 0 0 auto; max-width: 100%; }
  & > ${ComposeAttachSlot} > div { display: flex; flex-direction: column; flex: 1; }
  & > ${ComposeAttachSlot} [data-testid='attach-toggle'] { flex: 1 0 auto; }
  & > ${ComposeAttachSlot}:has([aria-expanded='true'], [data-testid='attach-chips']) { flex: 1 0 100%; min-width: 0; }
`;
export const CueBarSlot = styled.div`flex: 1 1 260px; min-width: 0;`;
