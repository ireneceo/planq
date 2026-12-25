import { useCallback, useState } from 'react';
import type { ReactNode } from 'react';
import styled, { css } from 'styled-components';

/**
 * PanelHeader — 멀티 컬럼 레이아웃(Q Talk / Q Note / Q Task 등)에서
 * 각 패널(좌/중/우) 상단에 들어가는 헤더.
 *
 * 표준값 (모든 패널 동일):
 *  - 데스크탑 height 60px → 가로 구분선이 y=60 에서 수평 연결 (좌우 패널 밑줄이 이어진다)
 *  - 폰(≤640) min-height 56px → **하한만** 두고 제목이 길면 헤더가 같이 자란다
 *  - padding 14px 20px
 *  - border-bottom #e2e8f0
 *
 * 타이틀 크기는 패널 성격에 따라 다름 (앱 타이틀 18px, 메타/섹션 13~16px).
 * → `PanelTitle`(18px) / `PanelSubTitle`(16px) / `PanelMetaTitle`(13px) 중 선택.
 */
type Props = {
  children: ReactNode;
  className?: string;
  /**
   * 뒤로 가기 — 좁은 화면(드릴다운)에서 상세·보조 패널에 표준으로 붙는다.
   * ★ 페이지마다 각자 만든 뒤로 버튼을 여기로 모은다 — 어떤 화면은 있고 어떤 화면은 없어서
   *   "채팅은 돌아가는 게 안 된다" 같은 차이가 났다(Irene, 2026-08-25).
   *   usePanelStack().canGoBack 과 짝으로 쓴다.
   */
  onBack?: () => void;
  /** 데스크탑에서도 뒤로가기 화살표를 보인다.
   *
   *  ★ 2026-09-13 (Irene: *"고객 프로필 전체보기 갔을 때 프로젝트 상세처럼 뒤로가기 화살표 넣어줘."*)
   *    기본값이 "폰·태블릿에서만" 이라, 데스크탑에서는 `onBack` 을 줘도 **아무것도 안 그려졌다.**
   *  ★ 그렇다고 전역으로 켜지 않는다 — `onBack` 을 **다른 뜻으로** 쓰는 곳이 있다:
   *    Q mail 은 사이드바 펼치기(`sidebarCollapsed ? expand : undefined`)에 쓴다. 거기서
   *    ← 화살표가 데스크탑에 뜨면 "뒤로" 로 읽혀 엉뚱한 안내가 된다.
   *    그래서 "뒤로가기가 맞는 화면" 만 이 값을 켠다. */
  backOnDesktop?: boolean;
  backLabel?: string;
};

export default function PanelHeader({ children, className, onBack, backLabel, backOnDesktop }: Props) {
  return (
    <PanelHeaderBar className={className} data-testid="panel-header">
      {onBack && (
        <BackBtn type="button" $always={!!backOnDesktop} onClick={onBack} aria-label={backLabel || '뒤로'} title={backLabel || '뒤로'}>
          <BackChevron />
        </BackBtn>
      )}
      {children}
    </PanelHeaderBar>
  );
}

/**
 * 헤더 밴드 자체 — 자식 계약(제목 칸은 줄어들 수 있고 액션 칸은 줄어들지 않는다)이 여기 있다.
 * ★ 각자 다시 만들지 말고 이것을 상속한다(`styled(PanelHeaderBar)`). Q Note 가 이 규격을
 *   베껴 만들었다가 2026-08-25·08-30 두 번의 수리를 못 받아 폰에서 헤더가 갈라졌다
 *   (memory feedback_copied_component_drifts_extract_shell).
 * ★ 자식은 **정확히 둘**(제목 칸 / 액션 칸)이어야 한다. 셋째를 넣으면 `:last-child` 계약이
 *   그쪽으로 옮겨가 액션 칸이 flex-shrink 를 잃는다 — position:absolute 인 손잡이라도
 *   선택자에는 걸린다. 그런 장식은 밴드 **밖**(감싸는 relative 요소)에 둔다.
 */
export const PanelHeaderBar = styled.div`
  height: 60px;            /* 좌측메뉴·콘텐츠 헤더와 픽셀 동일 — 헤더 밑줄(회색 라인) 정렬 */
  padding: 14px 20px;
  border-bottom: 1px solid #e2e8f0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-shrink: 0;
  background: #ffffff;
  @media (max-width: 640px) {
    /* ★ 한 줄 유지 (2026-08-25 Irene: "버튼 2개뿐인데 2줄"). 옛 규칙은 column 이라
       제목과 액션이 무조건 위아래로 쌓여 패널 헤더가 두 줄이 됐고, 좌우 패널의
       밑줄(회색 라인)이 서로 어긋났다 — 60px 정렬 계약이 모바일에서만 깨져 있었다.
       좁으면 제목이 두 줄까지 접히고(PanelSubTitle) 액션은 그대로 오른쪽에 남는다. */
    flex-direction: row;
    align-items: center;
    /* ★ 높이는 **하한**이지 상한이 아니다 (2026-08-30).
       옛 height:56px 은 제목이 두 줄 이상이 되면 헤더 밖으로 흘러 아래 액션 줄을
       덮었다 — 120자 메일 제목 실측: 제목 112px / 헤더 56px → 27px 겹침, 제목의
       앞부분은 헤더 위로 잘리고 끝부분은 아래로 잘려 **가운데 세 줄만** 보였다.
       (Irene 2026-08-30: "모바일에서 메일 제목이 길면 다 안나와")
       60px 고정의 원래 목적은 좌우 패널 밑줄을 수평으로 잇는 것인데, 폰은
       PANEL_BP.drilldown(1024) 아래라 패널이 한 번에 하나만 보여 **이을 옆 패널이 없다**.
       2026-08-25 결정("버튼 2개뿐인데 2줄")의 본질은 아래 flex-direction: row 이지
       56 이라는 숫자가 아니다 — 한 줄 배치는 그대로 유지된다. */
    height: auto;
    min-height: 56px;
    padding: 10px 14px;
    gap: 8px;
    /* ★ 액션이 한 줄에 안 들어가면 **접어 내린다** (2026-08-30).
       Q docs 상세는 액션이 8개라 그 줄만으로 375px 를 다 먹고 flex-shrink:0 이라
       양보하지 않는다. 그 결과 제목 칸이 **0px** 로 짜부라져 제목이 한 글자씩
       세로로 쌓였다 (실측: 제목 폭 15px / 높이 202px — 11자짜리 제목이 9줄).
       wrap 은 **기준 크기 합이 넘칠 때만** 발동한다 — 제목의 flex-basis 는 0 이라
       액션이 작으면(예: 메일 상세의 스팸 버튼) 종전대로 한 줄에 같이 남는다.
       2026-08-25 "버튼 2개뿐인데 2줄" 은 flex-direction: column 이 원인이었고,
       그것은 위에서 row 로 되돌린 채 유지된다. */
    flex-wrap: wrap;
    > *:first-child { min-width: 0; flex-shrink: 1; }
    /* ★ 제목 칸의 **기준 크기를 0 으로** 고정한다 (버튼이면 제외 — 뒤로가기가 늘어나면 안 된다).
       wrap 은 기준 크기의 합으로 발동하는데, 메일 상세의 제목 칸은 flex: 1 1 auto 라
       기준 크기가 **제목 길이만큼** 커서 제 혼자 줄을 넘겨 버렸다 — 스팸 버튼이 세 번째
       줄로 밀려 헤더가 66px → 154px 이 됐다(실측·캡처 확인). 기준 0 으로 두면 제목은
       남는 자리를 채울 뿐 줄을 넘기지 않고, **액션이 실제로 안 들어갈 때만** 접힌다.
       ★ :first-child 로 잡으면 안 된다 — 메일 상세는 onBack 을 써서 **첫 자식이 뒤로가기
       버튼**이다. 버튼을 빼고, 마지막(액션 칸)도 빼고 남는 것이 제목 칸이다. */
    > *:not(button):not(:last-child) { flex: 1 1 0; }
    /* ★ 액션 칸은 줄 높이에 34px 까지만 차지한다(위아래 -5px) — 터치 영역(⋯·버튼 44px)은 그대로 두고
       패딩 안으로 겹쳐 그린다. 안 그러면 폰 밴드1 이 목록 56px · 상세 65px 로 화면마다 갈렸다
       (2026-09-30 실측: 문서·고객·채팅 상세 65, 목록 56~57). 제목이 두 줄이면 제목이 밴드를 키운다. */
    > *:last-child { flex-shrink: 0; margin-top: -5px; margin-bottom: -5px; }
  }
`;

export const PanelTitle = styled.h1`
  font-size: 1.125rem;
  font-weight: 700;
  color: #0f172a;
  margin: 0;
  letter-spacing: -0.2px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`;

const SubTitleH2 = styled.h2<{ $expanded: boolean; $clamp: boolean }>`
  font-size: 1rem;
  font-weight: 700;
  color: #0f172a;
  margin: 0;
  letter-spacing: -0.2px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  /* 폰: 한 줄 말줄임 대신 **두 줄까지** 보여주고, 그래도 넘치면 탭해서 전체를 편다.
     무제한 줄바꿈은 오답이다 — 120자 제목이면 헤더가 화면 1/3 을 잠식한다.
     펼침/접힘 어느 쪽이든 헤더(min-height)가 같이 자라므로 아래 줄과 겹치지 않는다. */
  @media (max-width: 640px) {
    white-space: normal;
    overflow-wrap: anywhere;
    text-overflow: clip;
    line-height: 1.4;
    ${p => (p.$clamp && !p.$expanded)
      ? css`
          cursor: pointer;
          display: -webkit-box;
          -webkit-box-orient: vertical;
          -webkit-line-clamp: 2;
          overflow: hidden;
        `
      : css`
          cursor: ${p.$clamp ? 'pointer' : 'default'};
          display: block;
          overflow: visible;
        `}
  }
`;

/**
 * 패널 상세 제목 — 선택된 항목명(16px).
 * 폰에서는 두 줄까지 보이고, 잘렸으면 **탭해서 전체를 편다**. 데스크탑은 종전대로 한 줄 말줄임
 * (패널 폭이 넓어 잘리는 일이 드물고, 헤더 60px 정렬 계약을 지켜야 한다).
 */
export function PanelSubTitle({ children, className, ...rest }: {
  children: ReactNode; className?: string; [key: string]: unknown;
}) {
  const [expanded, setExpanded] = useState(false);
  /* ★ 제목이 **순수 문자열일 때만** 접는다.
     Q docs 상세는 제목 안에 고정 표시와 "자료정리에서 파생" **링크**를 같이 넣는다
     (PostsPage.tsx). 두 줄로 자르면 제목이 긴 문서에서 그 링크가 잘려 나가 모바일에서
     영영 누를 수 없게 된다 — 접기가 기능을 죽이는 셈이다.
     문자열이 아니면 전부 펼쳐 두고, 대신 위 Bar 의 min-height 가 헤더를 같이 늘려
     아래 줄과 겹치지 않게 한다(겹침이 원래 문제였다). */
  const clampable = typeof children === 'string';
  const toggle = useCallback(() => {
    if (!clampable) return;
    // 데스크탑은 한 줄 말줄임이라 펼칠 것이 없다 — 죽은 클릭을 만들지 않는다.
    if (typeof window !== 'undefined' && !window.matchMedia('(max-width: 640px)').matches) return;
    setExpanded(v => !v);
  }, [clampable]);
  return (
    <SubTitleH2
      {...rest}
      className={className}
      $expanded={expanded}
      $clamp={clampable}
      onClick={toggle}
      aria-expanded={clampable ? expanded : undefined}
      title={clampable ? (children as string) : undefined}
    >
      {children}
    </SubTitleH2>
  );
}

export const PanelMetaTitle = styled.h2`
  font-size: 0.8125rem;
  font-weight: 700;
  color: #0f172a;
  margin: 0;
  letter-spacing: -0.1px;
`;

/**
 * 표준 뒤로 버튼의 **모양** — 폰 터치 타깃 44 (theme/tokens CONTROL.touchMin).
 * ★ 2026-10-19 Irene: *"문의 인박스가면 상세에서 뒤로가기 화살표가 혼자 달라. 모바일에서. 모두 같은 형태여야 해."*
 *   공용 우측 패널(DetailDrawer)·PageShell·문서·업무·위키 편집이 각자 크기(28·32·36·40)·색(#475569·#64748B)·
 *   선 굵기(2)를 따로 적어 화면마다 화살표가 달랐다. 모양은 여기 한 곳 — 보이는 조건(폭)만 각자 정한다.
 */
export const backButtonLook = css`
  flex-shrink: 0;
  width: 40px; height: 40px; padding: 0;
  margin-left: -8px; margin-right: 2px;
  align-items: center; justify-content: center;
  background: none; border: none; border-radius: 8px;
  color: #334155; cursor: pointer;
  svg { width: 20px; height: 20px; }
  &:hover { background: #F1F5F9; color: #0F172A; }
  &:focus-visible { outline: 2px solid rgba(20,184,166,0.4); outline-offset: 2px; }
  /* 터치 영역은 44 로 두되 줄 높이에는 36 만 차지한다(위아래 -4px) — 44 그대로면 폰 밴드1 이
     목록 화면 56px 과 달리 상세 화면만 65px 로 커졌다(2026-09-30 실측: 채팅·문서·고객·메일 상세). */
  @media (max-width: 640px) { width: 44px; height: 44px; margin-top: -5px; margin-bottom: -5px; }
`;

/** 표준 뒤로 화살표(‹) — 모든 뒤로 버튼이 이 글리프를 쓴다. 크기는 backButtonLook 이 정한다. */
export function BackChevron() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points="15 18 9 12 15 6" />
    </svg>
  );
}

/** 표준 뒤로 버튼 — 데스크탑에서는 숨긴다(always 면 항상). */
const BackBtn = styled.button<{ $always?: boolean }>`
  ${backButtonLook}
  display: ${(p) => (p.$always ? 'inline-flex' : 'none')};
  @media (max-width: 1024px) { display: inline-flex; }
`;

/**
 * 자체 헤더를 쓰는 화면(Q Note·Q Talk 등)이 **같은 뒤로가기**를 붙일 수 있게 따로 내보낸다.
 * 헤더 마크업 통일은 점진적으로 하되, 동작(뒤로 가기)은 지금 당장 같아야 한다 —
 * "어떤 화면은 되고 어떤 화면은 안 되는" 것이 사용자에겐 가장 큰 차이다.
 */
export function PanelBackButton(
  { onClick, label, always }: { onClick: () => void; label?: string; always?: boolean },
) {
  // ★ always — 넓은 화면에서도 보여야 하는 자리가 있다. 탭 안에 얹은 화면(프로젝트 > 노트)은
  //   목록과 상세가 **같은 칸을 번갈아 쓰므로**, 데스크탑이라고 뒤로를 감추면 목록으로
  //   돌아올 길이 없다(Fable 2026-09-18 실측: 1440·820 에서 뒤로 0건. 같은 자리의 문서 탭은 있다).
  return (
    <BackBtn type="button" $always={always} onClick={onClick} aria-label={label || '뒤로'} title={label || '뒤로'}>
      <BackChevron />
    </BackBtn>
  );
}

/**
 * DetailMetaBar — 상세 화면의 **두 번째 밴드**. 제목 헤더(60px) 바로 아래 한 줄.
 *
 * Irene 2026-09-05 "서브헤더에 버튼이 너무 많아. 제목이 보이지도 않아."
 * Irene 2026-09-06 "이 영역의 모든 게 잘 정돈되어서 2줄에서 끝날 방법 없어?"
 *
 * 계약 — 상세 화면은 **밴드 2개로 끝낸다**:
 *   밴드1 = PanelHeader(60px) — 제목(자르지 않는다) + ⋯ 하나
 *   밴드2 = DetailMetaBar     — 좌: 메타·상태 칩 / 우: 자주 쓰는 액션 3개 이내 + ⋯
 *   그 아래부터 본문.
 *
 * ★ 세로 밴드는 좌측 리스트의 **검색줄과 같게** 둔다 — padding 12px 20px 8px + 내용 36px
 *   (= min-height 56px) + border-bottom #F1F5F9. 그래야 좌우 패널의 옅은 밑줄이 같은 y 에서
 *   이어진다(헤더 60px 계약과 같은 이유).
 * ★ 보기 모드와 편집 모드를 **둘 다** 이 구조로 만든다. 한쪽만 밴드 수가 다르면 모드를
 *   오갈 때 가로 실선이 튄다.
 * ★ 액션이 서너 개를 넘으면 헤더에 밀어넣지 말고 OverflowMenu(⋯) 로 접는다.
 *   아이콘 전용 버튼을 늘리는 것은 자리를 먹으면서 뜻은 안 알려주는 최악의 조합이다.
 */
export const DetailMetaBar = styled.div<{ $phoneOneLine?: boolean }>`
  display: flex;
  align-items: center;
  justify-content: space-between;
  /* ★ 2026-10-07 — **모든 폭에서 감긴다**(예전엔 폰만). Irene: *"상단에 버튼많고 길어지면 2줄로 정돈되는
       반응형이 안되어 있고"*. 태블릿·데스크탑은 좌측 칩을 가로 스크롤로 흘리고 끝을 흐리게 했는데,
       그 흐림이 마지막 칩(공유 중)을 덮어 «흐릿하다» 로 보였고, 넘친 칩은 아예 안 보였다.
       들어가면 한 줄, 안 들어가면 액션 묶음이 다음 줄 오른쪽으로 — 폰에서 이미 쓰던 규칙이다.
       'flex-wrap' 은 폭이 모자라면 줄을 넘길 뿐 짜부라뜨리지 않는다. 두 칸에 'flex-shrink: 0'.
       (2026-09-06 «공/유/중» 음절 분해는 space-between + shrink 경쟁이 원인 — 그것은 계속 막는다.) */
  flex-wrap: wrap;
  gap: 8px 12px;
  > * { flex-shrink: 0; }
  box-sizing: border-box;
  /* 12(위) + 36(좌측 검색 박스) + 8(아래) + 1(밑줄) = 57. 실측으로 맞춘 값 —
     border-box 라 밑줄 1px 이 높이에 포함된다. 56 으로 두면 좌측 줄보다 1px 위에 선다.
     숫자를 바꾸려면 좌측 리스트의 검색줄과 **함께** 바꿔야 한다. 두 줄이 되면 그만큼 자란다. */
  min-height: 57px;
  padding: 12px 20px 8px;
  background: #ffffff;
  border-bottom: 1px solid #f1f5f9;
  flex-shrink: 0;
  @media (max-width: 640px) {
    min-height: 0;
    padding: 10px 14px 8px;
    gap: 8px;
  }
  /* ★ 2026-11-27 폰 한 줄 (Irene «상단에 버튼들이 너무 많아서 보기가 어려운데» · Fable 설계) — 액션을 글자 버튼 1개 +
     «크게 보기» 아이콘까지로 줄인 화면만 켠다($phoneOneLine). 왼쪽 메타는 감지 않고 가로로 흘리고(누르는 칩은 숨기지 않는다),
     오른쪽 액션은 줄지 않는다. 액션을 아직 안 줄인 화면은 종전대로 감긴다(켜면 버튼이 화면 밖으로 밀린다). */
  ${(p) => p.$phoneOneLine ? `
  @media (max-width: 640px) {
    flex-wrap: nowrap;
    > :first-child {
      flex: 1 1 auto; min-width: 0; flex-wrap: nowrap;
      overflow-x: auto; overflow-y: hidden; scrollbar-width: none;
      &::-webkit-scrollbar { display: none; }
      /* 가로로 흘린 칩이 «잘린 것» 이 아니라 «더 있다» 로 읽히게 오른쪽 끝을 흐린다 · 가로로 밀 때 뒤로 가기 스와이프와 싸우지 않게
         (Fable 검증 2026-11-28 S2) */
      padding-right: 16px;
      -webkit-mask-image: linear-gradient(to right, #000 calc(100% - 20px), transparent);
      mask-image: linear-gradient(to right, #000 calc(100% - 20px), transparent);
      overscroll-behavior-x: contain;
    }
    > :last-child { flex-wrap: nowrap; margin-left: 0; }
  }` : ''}
`;

/** 밴드2 좌측 — 메타·상태 칩. 남는 폭만 차지하고, 넘치면 칩끼리 줄을 넘긴다(잘라 숨기지 않는다). */
export const DetailMetaLeft = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  min-width: 0;
  flex: 0 1 auto;
  > * { flex-shrink: 0; white-space: nowrap; }
`;

/** 밴드2 우측 — 자주 쓰는 액션 3개 이내 + ⋯. 줄어들지 않는다. */
export const DetailMetaRight = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
  max-width: 100%;
  /* 한 줄에 안 들어가면 **통째로 다음 줄 오른쪽으로** 내려간다(밴드가 wrap 이므로 — 모든 폭). */
  margin-left: auto;
  /* 폰: 안에서 또 감기는 것도 허용한다 — 액션이 4개 이상이면 그쪽이 낫다. */
  @media (max-width: 640px) {
    flex-wrap: wrap;
    justify-content: flex-end;
  }
`;
