import { useLayoutEffect, useRef, type ReactNode } from 'react';
import styled from 'styled-components';
import { useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import UserChip from './UserChip';
import { backButtonLook, BackChevron } from './PanelHeader';
import { useMediaQuery } from '../../hooks/useMediaQuery';

/**
 * PageShell — 단일 컬럼 페이지의 표준 레이아웃.
 *
 * 사용처: /profile, /business/settings, /business/members 등.
 * 좌측 리스트 + 우측 패널 같은 멀티 컬럼 페이지는 `PanelHeader` 사용.
 *
 * 표준값 (절대 바꾸지 말 것):
 *  - 헤더 min-height 60px (모든 페이지 헤더 동일)
 *  - 헤더 padding 14px 20px
 *  - 제목 font 18px / 700 / -0.2px
 *  - Body padding 20px
 *  - 배경 #f8fafc, 헤더 #ffffff
 */
type Props = {
  title: string;
  count?: number | string;          // 제목 우측에 보여줄 카운트 배지 (선택)
  helpDot?: ReactNode;              // 제목 옆 도움말 ⓘ (HelpDot 컴포넌트 권장)
  actions?: ReactNode;              // 헤더 우측 영역 (검색·버튼 등)
  /** 폰(≤640)에서 머리줄 오른쪽에 둘 것(⋮ 하나 등). 주면 폰에서는 actions 대신 이것을 그리고, 액션 줄로 내리지 않는다
   *  (2026-12-21 프로젝트 상세 — 액션 줄 하나가 본문을 70px 밀었다). 같은 문이 두 곳에 서지 않게 호출부가 폭별로 나눠 준다. */
  phoneActions?: ReactNode;
  /** 제목 바로 오른쪽 — 같은 줄에 붙는 짧은 상태 줄(프로젝트 «업무 흐름» · 2026-12-07). 머리줄 높이를 바꾸지 않는다(한 줄 · 넘치면 줄어든다). */
  titleAside?: ReactNode;
  /**
   * 뒤로 가기 — 제목 **왼쪽**에 붙는 표준 화살표. PanelHeader.onBack 과 같은 자리·같은 모양.
   * ★ 2026-09-07 (Irene: "프로젝트 들어간 다음 뒤로가기 안나와" · "우측패널은 돌아가기 있고
   *   닫기도 나온다. 이게 좋겠네. 다 통일하는 거.")
   *   여태 각 페이지가 "← 목록" 버튼을 **액션 줄 맨 끝**에 달았다. 폰에서는 그 줄이 가로로
   *   흘러서 맨 끝이 화면 밖으로 나간다 — 돌아갈 문이 사라진 것처럼 보인다.
   *   제목 왼쪽은 어떤 폭에서도 잘리지 않는 자리다.
   */
  onBack?: () => void;
  backLabel?: string;
  children: ReactNode;
  bodyPadding?: string;             // 본문 padding 커스터마이즈가 필요할 때만
  /** 머리줄(제목·액션)을 그리지 않는다 — 프로젝트 문서 편집 중 접기(2026-10-25). 본문은 그대로. */
  hideHeader?: boolean;
  embedded?: boolean;               // N+30 — PageShell-in-PageShell 회귀 차단. true 면 헤더/Page wrap 없이 children 만 렌더. PersonalVaultPage 같은 부모 PageShell 안에서 KnowledgePage 등 자체 PageShell 컴포넌트 마운트 시 사용.
};

export default function PageShell({
  title,
  count,
  helpDot,
  actions,
  phoneActions,
  titleAside,
  onBack,
  backLabel,
  children,
  bodyPadding,
  hideHeader,
  embedded,
}: Props) {
  // 운영 #391 — "내 문의 및 피드백 모바일에서 상단 잘림."
  //   헤더는 `flex-wrap: nowrap` 으로 한 줄을 지킨다(2026-08-25 결정: "버튼 2개뿐인데 2줄로 나온다").
  //   그런데 액션이 검색창(200px)+셀렉트 2개(130px×2) 처럼 넓으면 폰 375px 에서 **화면 밖으로
  //   밀려 통째로 사라진다** — 헤더가 두 줄이 되지 않는 대신 액션이 없어진 것이다.
  //   그래서 폰에서는 액션을 헤더 **아래 자기 줄**로 내린다. 헤더는 여전히 한 줄이고(제목+계정),
  //   액션은 다시 손이 닿는다. PageShell 을 쓰는 모든 화면에 한 번에 적용된다
  //   (Irene: "비슷한 문제디자인 없는지 다 찾아야 해").
  //   ★ DOM 을 양쪽에 두고 CSS 로 숨기지 않는다 — 숨은 쪽의 입력·testid 를 검사기와 사용자가
  //     집을 수 있어 "눌러도 아무 일 없는" 유령이 생긴다. 한 곳에만 렌더한다.
  const isPhone = useMediaQuery('(max-width: 640px)');
  const { t } = useTranslation('common');

  // 운영 #397 — "모바일에서 비용재무에 들어가면 위에부터 열리는게 아니라 아래에 열려."
  //   스크롤은 body 가 아니라 아래 Body 가 가진다. 그런데 /stats/profit → /stats/finance 처럼
  //   **같은 페이지 컴포넌트가 마운트를 유지한 채 내용만 바뀌면** 이 스크롤이 그대로 남는다 —
  //   앞 화면에서 내려 본 만큼 다음 화면이 중간에서 열린다(실측 384px).
  //   경로가 바뀌면 위에서부터 연다. 쿼리만 바뀌는 경우(?item= 같은 상세 열기)는 대상이 아니다.
  //   ★ useLayoutEffect 로 즉시 — RAF 로 미루면 첫 페인트가 옛 위치로 그려졌다가 튄다.
  const bodyRef = useRef<HTMLDivElement>(null);
  const { pathname } = useLocation();
  useLayoutEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
  }, [pathname]);
  // N+30 — embedded 모드: 부모 PageShell 안에서 마운트되는 경우 헤더 + Page wrapping skip.
  // PersonalVaultPage 안의 KnowledgePage 같은 케이스. 부모가 헤더/스크롤 영역 이미 제공.
  if (embedded) return <>{children}</>;
  return (
    <Page>
      {/* 검사 하니스 손잡이(CLAUDE.md §17) — 휴리스틱으로 머리줄을 찾으면 알림 배너를 집는다
          (2026-09-15 실측: "디바이스 알림이 차단되어 있습니다" 를 머리줄로 판정했다). */}
      {!hideHeader && <Header data-testid="page-header">
        <HeaderLeft>
          {onBack && (
            <BackArrow type="button" onClick={onBack}
              aria-label={backLabel || (t('back', { defaultValue: '뒤로' }) as string)}
              title={backLabel || (t('back', { defaultValue: '뒤로' }) as string)}>
              <BackChevron />
            </BackArrow>
          )}
          <TitleGroup>
            <Title>{title}</Title>
            {helpDot}
          </TitleGroup>
          {count !== undefined && count !== '' && <Count>{count}</Count>}
          {/* 폰은 제목 줄이 좁아 셋(제목·칸·다음)이 다 잘렸다(390 실측) — 폰에서는 아래 액션 줄 맨 앞으로 내린다(한 곳에만 렌더) */}
          {!isPhone && titleAside}
        </HeaderLeft>
        <HeaderRight>
          {!isPhone ? actions : phoneActions}
          <UserChip />
        </HeaderRight>
      </Header>}
      {!hideHeader && isPhone && ((phoneActions === undefined && actions) || titleAside) && (
        <PhoneActionRow>{titleAside}{phoneActions === undefined && actions}</PhoneActionRow>
      )}
      <Body ref={bodyRef} data-testid="page-body" style={bodyPadding ? { padding: bodyPadding } : undefined}>
        {children}
      </Body>
    </Page>
  );
}

// ─────────────────────────────────────────────
/** 제목 왼쪽 뒤로가기 — PanelHeader 뒤로 버튼과 **같은 모양 조각**(backButtonLook)을 쓴다.
 *  ★ 2026-10-19 — 손으로 다시 적었던 값(옅은 #64748B·폰 40)이 다른 상세와 달라 «화살표가 혼자 다르다» 로 보였다. */
const BackArrow = styled.button`
  ${backButtonLook}
  display: inline-flex;
`;

const Page = styled.div`
  display: flex;
  flex-direction: column;
  background: #f8fafc;
  /* N+29 — 모바일 viewport 안정성. 부모(MainContent) 안에서 height:100% 차지 + 헤더 고정 + Body 만 스크롤.
     min-height:calc(100vh-64px) 옛 정책은 iOS toolbar hide/show 시 100vh 변동 → 페이지 흔들림 회귀. */
  height: 100%;
  min-height: 0;
  /* ★ 우측 하단 떠 있는 버튼(RightDock FAB · Cue FAB)이 비켜 서야 할 높이 — **토큰 하나**.
     2026-09-07 에 Body 에 88px 를 박아 해결했는데, bodyPadding 을 넘기는 페이지(3곳)는
     인라인 padding 이 그 값을 **통째로 지운다**. 그리고 안쪽에서 따로 스크롤하는 패널
     (문의 상세·청구서 목록·위키)은 애초에 Body 의 여백이 닿지 않는다 —
     Irene 2026-09-16 #416: *"우측 하단 버튼이 채팅창이랑 겹쳐."* 그 자리가 여기다.
     숫자를 각자 적지 말고 이 토큰을 쓴다. */
  --pq-fab-clearance: 88px;
  @media (max-width: 640px) { --pq-fab-clearance: calc(88px + var(--pq-safe-bottom, 0px)); }
`;

const Header = styled.div`
  /* ★ 2026-09-15 — PageShell 은 «머리줄 고정 + Body 만 스크롤» 이 계약인데, 그것은 이 껍데기가
     **확정 높이 슬롯** 안에 있을 때만 성립한다(Page 가 height:100%). /guide 처럼 문서 전체가
     스크롤하는 랜딩 셸 안에 놓이면 Page 가 내용 높이로 자라고 머리줄이 통째로 딸려 올라간다
     (실측: 폰 500px · 태블릿 318px · 데스크탑 228px — 검색창이 든 줄이 사라졌다).
     그런 셸은 «--pq-page-header-top» 을 **자기 상단 크롬 높이**로 내려준다. 값이 없으면
     (= 앱 셸 안) sticky 가 할 일이 없어 종전과 똑같이 동작한다.
     ★ 숫자를 여기 적지 않는다 — 기준선은 감싸는 쪽이 정한다(CLAUDE.md "상단 기준선"). */
  position: sticky;
  top: var(--pq-page-header-top, 0px);
  z-index: 20;
  height: 60px;            /* 좌측메뉴·2뎁스 헤더와 픽셀 동일 — 헤더 밑줄(회색 라인) 정렬 */
  padding: 14px 20px;
  background: #ffffff;
  border-bottom: 1px solid #e2e8f0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-shrink: 0;
  @media (max-width: 640px) {
    /* ★ 한 줄을 유지한다 (2026-08-25 Irene: "버튼 2개뿐인데 2줄로 나온다").
       옛 규칙은 wrap 이라 제목이 조금만 길어도 액션이 다음 줄로 내려가 헤더가 두 줄이 됐다.
       대신 제목이 줄어들며 말줄임(…)되게 한다 — 아래 HeaderLeft 의 flex-shrink 와 한 쌍이다. */
    flex-wrap: nowrap;
    gap: 8px;
    height: 56px;
    padding: 10px 14px;
  }
`;

const HeaderLeft = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  flex-shrink: 0;
  @media (max-width: 640px) {
    /* 좁은 화면에서는 제목 쪽이 양보한다 — 안 그러면 액션이 다음 줄로 밀려 헤더가 두 줄이 된다.
       Title 에 이미 ellipsis 가 있어 줄어들면 말줄임으로 처리된다. */
    flex-shrink: 1;
    min-width: 0;
  }
`;

// 제목과 helpDot 은 한 묶음 — 제목 끝나면 바로 helpDot 붙음 (사용자 요청)
const TitleGroup = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
`;

const Title = styled.h1`
  font-size: 1.125rem;
  font-weight: 700;
  color: #0f172a;
  margin: 0;
  letter-spacing: -0.2px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`;

/* 폰 전용 — 헤더에서 내려온 액션 줄. 가로로 넘치면 스크롤되게 두어(숨기지 않고) 전부 닿게 한다.
   헤더와 같은 흰 배경·같은 좌우 여백이라 시각적으로는 헤더의 둘째 줄로 읽힌다. */
const PhoneActionRow = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 14px;
  background: #ffffff;
  /* ★ **내용이 없으면 줄을 그리지 않는다** (2026-09-17, Irene: "헤더아래에 흰여백이 더 있어").
     이 줄은 배경(흰색)과 상하 8px 여백을 가지므로, 안의 컨트롤이 폰에서 빠지면
     **아무것도 없는 흰 띠**만 남는다. 화면마다 «폰에서 액션이 있나» 를 호출부가 따지게 하면
     반드시 한 곳이 빠진다 — 껍데기가 한 번 막는다.
     ★ :empty 가 먹으려면 자식이 **DOM 에서 빠져야** 한다. display:none 으로 숨긴 자식은
       여전히 자식이라 이 규칙에 안 걸린다(그래서 OpenTaskPopoutButton 은 null 을 반환한다).
     ★ 이 주석에 백틱을 쓰지 말 것 — styled 템플릿이 거기서 끊긴다
       (memory feedback_styled_comment_backtick · 2026-09-17 실제로 밟았다). */
  &:empty { display: none; }
  border-bottom: 1px solid #e2e8f0;
  flex-shrink: 0;
  overflow-x: auto;
  scrollbar-width: none;
  &::-webkit-scrollbar { display: none; }
  /* 안쪽 요소가 스스로 줄어들어 사라지지 않게 — 넘치면 줄 전체가 스크롤된다 */
  > * { flex-shrink: 0; }
`;

const Count = styled.span`
  font-size: 0.75rem;
  color: #64748b;
  background: #f1f5f9;
  padding: 2px 8px;
  border-radius: 10px;
  font-weight: 600;
  flex-shrink: 0;
`;

const HeaderRight = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
  @media (max-width: 640px) {
    /* 액션은 줄바꿈하지 않고 한 줄에 남는다 — 줄이 필요한 쪽은 제목(HeaderLeft)이다. */
    flex-wrap: nowrap;
    gap: 6px;
    flex-shrink: 0;
  }
`;

// ★ 본문 폭 캡(maxContentWidth)을 두었다가 걷어냈다 (2026-08-19).
//   "좌측으로 쏠린다" 는 신고의 실제 원인은 설정 카드 **내부** 구조였고(긴 섹션이 좌우 2단 헤더의
//   왼쪽 칸에 갇혀 있었다) 그건 따로 고쳤다. 캡은 그 원인이 아니었고, 오히려 설정만 920px 로
//   좁아져 다른 화면(고객 목록 1440px·Q docs 1700px)과 어긋났다 —
//   Irene: "모든 설정페이지들이 레이아웃이 좌우가 왜 여백이 넓게 남아?"
//   폭 제한이 다시 필요해지면 원인을 먼저 확인할 것. 여백은 Body padding 20px 하나로 통일한다.

const Body = styled.div`
  padding: 20px;
  /* ★ 우측 하단 떠 있는 버튼(RightDock FAB · Cue FAB)이 **마지막 줄을 덮지 않게** 자리를 비운다.
     Irene 2026-09-07: "우측 하단 채팅아이콘 때문에 버튼 글자 보지도 못하고 누르지도 못해."
     FAB 은 52px + 아래 여백 16px 이므로 그보다 넉넉히 둔다. 페이지마다 따로 주면 반드시 빠지는
     화면이 생기므로 **여기 한 곳**에서 준다(스크롤 여유일 뿐 시각적 부작용은 없다). */
  padding-bottom: var(--pq-fab-clearance, 88px);
  /* 폰 — 본문 여백을 줄여 가로 공간을 확보한다. 탭바처럼 음수 마진으로 이 여백을 상쇄하는
     자식들이 있으므로(QProjectDetailPage.styles TabBar) 값이 갈라지면 레이아웃이 밖으로 밀린다.
     여기와 그 음수 마진은 항상 같은 값이어야 한다. */
  /* 폰 — 스크롤 콘텐츠 자체는 인디케이터 밑까지 흐르되, 마지막 항목이 그 밑에 깔려 안 읽히지 않도록
     스크롤 여유만 인셋만큼 더 준다(앱 셸이 자리를 비우는 방식과 다르다 — MainLayout 주석 참조). */
  @media (max-width: 640px) { padding: 14px; padding-bottom: var(--pq-fab-clearance, 88px); }
  flex: 1;
  min-width: 0;
  /* N+29 — 본문만 스크롤. flex 자식 안에서 overflow-y:auto 가 동작하려면 min-height:0 필수 (flex hack). */
  min-height: 0;
  overflow-y: auto;
`;
