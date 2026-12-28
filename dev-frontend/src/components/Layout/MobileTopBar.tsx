// 폰·태블릿 상단 머리줄 — 2026-12-12 MainLayout 파일 크기 래칫(god-file)으로 옮기면서 메일 바로가기를 더했다.
//   Irene 2026-12-12: «모바일에서 우측 상단 채팅아이콘 옆에 이메일 아이콘도 넣어주고 알림표시랑 바로 가기되게 채팅처럼 해줘»
//
//   왼쪽: 메뉴(햄버거) · 가운데: 로고(녹음 중이면 «● 녹음 중») · 오른쪽: [메일][Q talk]
//   ★ 오른쪽이 두 칸(88px)이 되면서 `space-between` 으로는 로고가 왼쪽으로 22px 밀린다(2026-09-02 «가운데 정렬» 지시).
//     그래서 가운데 칸은 머리줄 정가운데에 따로 세운다(position:absolute) — 양쪽 폭과 상관없이 정확히 가운데다.
//   ★ 배지 숫자는 사이드바 메뉴와 **같은 값**(useInboxCount 의 talk·mail — 배지 계약 «확인 필요 = 메뉴 배지 합»).
//     메일 = «답변 필요» 메일 수. 새로 세지 않는다.
//   ★ 보이는가 = 사이드바와 같은 `show(경로)`. 둘 다 없으면 자리만 남겨 햄버거와 폭을 맞춘다.
//   ★ 2026-12-14 햄버거 옆 «Cue» (Irene «이메일 아이콘 앞에 Cue 빨간 아이콘 넣기 좀 그렇지? 그냥 좌측 메뉴 옆에 아이콘 Cue 라고»
//     · Fable 설계 docs/CUE_HISTORY_SYNC_DESIGN.md §4) — 햄버거와 같은 색(빨강·별표·배지 없음), 누르면 Q helper 드로어(Cue 탭 · 도움말·문의 같이),
//     다시 누르면 닫힘. 360px: 16+44+4+64=128 < 로고 왼쪽 140 · 339px 이하는 글자 숨김(아이콘 44).
//     메뉴 안 Cue · 우하단 버튼 Q helper 는 머리줄이 보이는 동안 숨는다(index.css data-pq-topbar-dup).
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import ChromeLink from '../Tab/ChromeLink';
import RecordingPill from '../QNote/RecordingPill';
import { mediaTablet } from '../../theme/breakpoints';
import { useWorkspaceCue } from '../../hooks/useWorkspaceCue';
import { IconHelpMark, IconHamburger, IconTalkRound, IconMailRound } from './navIcons';
import CueStar from '../Common/CueStar';

interface Props {
  tabMode: boolean;
  onMenu: () => void;
  showCue: boolean;
  onCue: () => void;
  recording: boolean;
  showTalk: boolean;
  showMail: boolean;
  talkCount: number;
  mailCount: number;
}

const fmt = (n: number) => (n > 99 ? '99+' : String(n));

export default function MobileTopBar({ tabMode, onMenu, showCue, onCue, recording, showTalk, showMail, talkCount, mailCount }: Props) {
  const { t } = useTranslation('layout');
  const helpOnly = !useWorkspaceCue();   // 고객 — Cue 가 아니라 «도움말»(D124)
  const cueLabel = (helpOnly ? t('nav.helpShort') : t('nav.cue', 'Cue')) as string;
  const mailLabel = t('nav.qmail', 'Q mail') as string;
  const talkLabel = t('nav.talk') as string;
  return (
    <Bar $tabMode={tabMode} data-pq-mobile-header="">
      <Left>
        <HamburgerButton onClick={onMenu} aria-label={t('nav.expandSidebar')}>
          <IconHamburger />
        </HamburgerButton>
        {showCue && (
          <CueButton type="button" onClick={onCue} data-testid="topbar-cue"
            title={cueLabel} aria-label={cueLabel}>
            {helpOnly ? <IconHelpMark size={18} /> : <CueStar size={18} />}
            <CueText>{cueLabel}</CueText>
          </CueButton>
        )}
      </Left>
      {/* 녹음 중(폰)이면 로고 자리에 «● 녹음 중 12:34» — 누르면 그 노트로(2026-12-08 Fable U4) */}
      <Center>{recording ? <RecordingPill /> : <Logo src="/planQ_white_new.svg" alt="PlanQ" />}</Center>
      <Actions>
        {showMail && (
          <Action to="/mail" data-testid="mobile-header-mail" title={mailLabel}
            aria-label={mailCount > 0 ? `${mailLabel} ${mailCount}` : mailLabel}>
            <IconMailRound />
            {mailCount > 0 && <Badge>{fmt(mailCount)}</Badge>}
          </Action>
        )}
        {/* Q talk 바로가기 — 모바일은 메뉴를 열어야 대화로 갈 수 있어서 왕복이 길었다(Irene).
            주 내비라 새 탭 X(ChromeLink 기본). */}
        {showTalk && (
          <Action to="/talk" data-testid="mobile-header-talk" title={talkLabel}
            aria-label={talkCount > 0 ? `${talkLabel} ${talkCount}` : talkLabel}>
            <IconTalkRound />
            {talkCount > 0 && <Badge>{fmt(talkCount)}</Badge>}
          </Action>
        )}
        {!showMail && !showTalk && <Spacer />}
      </Actions>
    </Bar>
  );
}

const Bar = styled.div<{ $tabMode?: boolean }>`
  display: none; position: fixed; top: 0; left: 0; right: 0;
  /* 상태바(노치) 영역만큼 안쪽으로 밀고, 그만큼 총 높이를 키운다. 웹·PWA 는 safe-area=0 이라 무변경. */
  height: var(--pq-mobile-chrome, 56px);
  padding-top: var(--pq-safe-top, 0px);
  background: #115E59; border-bottom: 1px solid rgba(255, 255, 255, 0.1);
  z-index: 99; padding-left: 16px; padding-right: 16px; align-items: center; justify-content: space-between;
  /* ★ 탭이 켜지면 **탭바가 상단 크롬**이다 — 둘 다 띄우면 56+40=96px 이 된다
     (2026-09-06 실측: 탭 A8 가로 960px 에서 모바일 헤더와 탭바가 동시에 떴다).
     햄버거는 탭바로 옮겼다(TabStrip onMenu). 로고·대화 바로가기는 사이드바에 그대로 있다. */
  ${mediaTablet} { display: ${p => (p.$tabMode ? 'none' : 'flex')}; }
`;

/* 머리줄 정가운데 — 상태바 높이를 뺀 아래 칸 안에서 세로 가운데. 빈 곳은 누름을 통과시킨다. */
const Center = styled.div`
  position: absolute; left: 50%; transform: translateX(-50%);
  top: var(--pq-safe-top, 0px); bottom: 0;
  display: flex; align-items: center; justify-content: center;
  pointer-events: none;
  & > * { pointer-events: auto; }
`;

const Logo = styled.img`
  width: 80px; height: auto; max-height: 32px; object-fit: contain;
  display: block; user-select: none; flex-shrink: 0;
`;

const Left = styled.div`
  display: flex; align-items: center; gap: 4px;
`;

/* 햄버거와 같은 색·같은 높이 — 글자가 붙어 «무엇인지» 읽힌다(아이콘만 늘리지 않는다) */
const CueButton = styled.button`
  background: none; border: none; padding: 0 8px; cursor: pointer;
  display: flex; align-items: center; justify-content: center; gap: 4px;
  color: #CCFBF1; border-radius: 6px;
  min-width: 44px; min-height: 44px;
  &:hover { background: rgba(255, 255, 255, 0.08); color: #FFFFFF; }
  &:focus-visible { outline: 2px solid rgba(94, 234, 212, 0.5); outline-offset: -2px; }
`;
const CueText = styled.span`
  font-size: 0.8125rem; font-weight: 600; line-height: 1;
  @media (max-width: 339px) { display: none; }
`;

const HamburgerButton = styled.button`
  background: none; border: none; padding: 8px; cursor: pointer;
  display: flex; align-items: center; justify-content: center;
  color: #CCFBF1; border-radius: 6px;
  min-width: 44px; min-height: 44px;
  &:hover { background: rgba(255, 255, 255, 0.08); }
`;

const Actions = styled.div`
  display: flex; align-items: center; gap: 0;
  /* 오른쪽 끝 아이콘의 글자가 햄버거와 같은 여백에 서도록 */
  margin-right: -4px;
`;

const Action = styled(ChromeLink)`
  position: relative;
  background: none; border: none; padding: 8px;
  display: flex; align-items: center; justify-content: center;
  color: #CCFBF1; border-radius: 6px; text-decoration: none;
  min-width: 44px; min-height: 44px;
  &:hover { background: rgba(255, 255, 255, 0.08); color: #FFFFFF; }
`;

/* 권한이 없어 아이콘을 못 그릴 때 — 햄버거와 같은 폭을 차지한다 */
const Spacer = styled.div`
  min-width: 44px; min-height: 44px;
`;

const Badge = styled.span`
  position: absolute; top: 4px; right: 2px;
  min-width: 16px; height: 16px; padding: 0 4px;
  border-radius: 8px; background: #F43F5E; color: #fff;
  font-size: 0.625rem; font-weight: 700; line-height: 16px; text-align: center;
`;
