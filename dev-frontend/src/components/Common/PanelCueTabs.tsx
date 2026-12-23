// 채팅·메일 우측 패널의 [정보 | Cue] 탭 (2026-12-23 · docs/CUE_SIGN_DOC_AND_CHAT_DESIGN.md §5 안 A)
//   Irene: *"여기 저기에 큐에게 묻기가 아니라 큐라고만 쓰고 챗지피티나 클로드처럼 실제 소통을 제대로 하는 형태로"*
//   접이식 칸(대화 320px + 스크롤 두 겹)이던 Cue 를 패널 한 면 전체로 — 대화 스크롤 하나 · 입력줄은 바닥.
//   탭 상태는 모듈 범위: 메일 패널은 접으면 언마운트되고, 답장 줄 [Cue] 버튼은 패널이 뜨기 **전에** 탭을 고른다(#377 계열).
import { useState, useSyncExternalStore, type ReactNode } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { SegmentedToggle, SegmentedBtn } from './segmentedToggle';

export type PanelTab = 'info' | 'cue';
type Surface = 'qmail' | 'qtalk';
const tabs: Record<Surface, PanelTab> = { qmail: 'info', qtalk: 'info' };
const subs = new Set<() => void>();
export function setPanelTab(surface: Surface, tab: PanelTab) {
  if (tabs[surface] === tab) return;
  tabs[surface] = tab; subs.forEach((f) => f());
}
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const usePanelTab = (surface: Surface) => useSyncExternalStore(subscribe, () => tabs[surface]);

/** 패널 머리에 놓는 알약 탭 */
export function PanelCueToggle({ surface }: { surface: Surface }) {
  const { t } = useTranslation('common');
  const tab = usePanelTab(surface);
  return (
    <SegmentedToggle role="tablist" data-testid={`${surface}-panel-tabs`}>
      <SegmentedBtn type="button" role="tab" aria-selected={tab === 'info'} $active={tab === 'info'} onClick={() => setPanelTab(surface, 'info')}>{t('cuePanel.tabInfo', '정보')}</SegmentedBtn>
      <SegmentedBtn type="button" role="tab" aria-selected={tab === 'cue'} $active={tab === 'cue'} data-testid={`${surface}-panel-tab-cue`} onClick={() => setPanelTab(surface, 'cue')}>{t('cuePanel.tabCue', 'Cue')}</SegmentedBtn>
    </SegmentedToggle>
  );
}

/** 두 면 — 정보는 숨기기만(쓰던 메모가 안 사라진다), Cue 는 이 대상에서 한 번 열었을 때부터 띄운다(메일을 열 때마다 기록을 읽지 않게) */
export function PanelCueBody({ surface, subjectId, cue, children }: { surface: Surface; subjectId: number | null; cue: ReactNode; children: ReactNode }) {
  const tab = usePanelTab(surface);
  const [seen, setSeen] = useState<number | null>(null);
  if (tab === 'cue' && seen !== subjectId) setSeen(subjectId);
  return (
    <>
      <Side $hide={tab !== 'info'}>{children}</Side>
      {(tab === 'cue' || seen === subjectId) && <Side $hide={tab !== 'cue'}>{cue}</Side>}
    </>
  );
}
const Side = styled.div<{ $hide: boolean }>`
  flex: 1; min-height: 0; flex-direction: column;
  display: ${(p) => (p.$hide ? 'none' : 'flex')};
`;
