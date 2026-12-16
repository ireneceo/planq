// 업무 상세 «드문 속성» — 값이 있을 때만 보이고, 없으면 «+ 항목 추가» 메뉴에서 꺼낸다.
//   2026-12-16 Irene «업무 상세 우측패널 정리를 좀 더 잘할 수 없을까? 정신이 없는데. 거의 사용안하는 건
//   추가로 원할 때 쓰게 하거나» → Fable 설계(DESIGN-READY): 매일 보는 7칸(담당자·기간·프로젝트·중요도·예측·실제·진행)은
//   고정, 아래 8종은 «보임 = 값 있음 ∨ 이번에 꺼냄». 사람별 기억은 두지 않는다(같은 업무가 사람마다 다르게 보이면 고장으로 읽힌다).
//   - 이 업무를 열어 둔 동안 한 번 보인 칸은 값을 지워도 남는다(지우는 순간 칸이 사라지면 고장으로 읽힌다).
//   - 다른 업무로 바꾸면 비운다. 권한 판정은 새로 만들지 않는다 — 호출부가 기존 술어(canAddReviewer 등)를 넘긴다.
import { useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import styled from 'styled-components';
import OverflowMenu, { type OverflowItem } from '../Common/OverflowMenu';

export type OptKey = 'collaborators' | 'reviewers' | 'watchers' | 'tags' | 'reminder' | 'milestone' | 'security' | 'recur';
/** 메뉴·화면에 놓이는 순서(고른 순서가 아니라 정해진 자리) */
/** 꺼내면 바로 고르기를 여는 칸(사람·태그·알림 셀렉트) + 반복 체크박스(포커스만 — 누르기 전엔 저장 안 함) */
const FOCUS_KEYS: OptKey[] = ['collaborators', 'reviewers', 'watchers', 'tags', 'reminder', 'recur'];
export const OPT_ORDER: OptKey[] = ['collaborators', 'reviewers', 'watchers', 'tags', 'reminder', 'milestone', 'security', 'recur'];

/** «보임 = 값 있음 ∨ 이번 업무에서 꺼냄 ∨ 이번 업무에서 값이 있었음» — 업무가 바뀌면 비운다 */
export function useOptionalFields(taskId: number | null | undefined) {
  const ref = useRef<{ taskId: number | null | undefined; shown: Set<OptKey> }>({ taskId, shown: new Set() });
  if (ref.current.taskId !== taskId) ref.current = { taskId, shown: new Set() };
  const [justRevealed, setJustRevealed] = useState<{ taskId: number | null | undefined; key: OptKey } | null>(null);
  const isShown = (key: OptKey, hasValue: boolean): boolean => {
    if (hasValue) ref.current.shown.add(key);   // 값이 한 번 있었으면 지워도 이 열림 동안은 남는다
    return ref.current.shown.has(key);
  };
  /** focus = 마우스 기기 — 그 칸의 고르기 칸에 커서를 넣어 메뉴를 연다(openMenuOnFocus).
   *  ★ autoFocus 로 하면 안 된다: «+ 항목 추가» 메뉴가 닫히며 포커스를 자기 버튼으로 되돌려(popoverAnchor) 방금 연 메뉴가 바로 닫힌다.
   *    그래서 메뉴가 닫힌 다음 틀(rAF → 0ms)에서 넣는다. 터치는 커서를 넣지 않는다(키보드가 올라와 폼을 덮는다). */
  const reveal = useCallback((key: OptKey, focus = false) => {
    ref.current.shown.add(key);
    setJustRevealed({ taskId: ref.current.taskId, key });
    window.requestAnimationFrame(() => {
      const el = document.querySelector<HTMLElement>(`[data-opt-key="${key}"]`);
      el?.scrollIntoView({ block: 'nearest' });
      if (focus && FOCUS_KEYS.includes(key)) window.setTimeout(() => { el?.querySelector<HTMLInputElement>('input:not([disabled])')?.focus(); }, 0);
    });
  }, []);
  /** 방금 메뉴에서 꺼낸 칸인가 — 그 칸의 고르기 메뉴를 바로 여는 데 쓴다(마우스 기기만) */
  const autoOpenFor = (key: OptKey): boolean => !!justRevealed && justRevealed.taskId === taskId && justRevealed.key === key;
  return { isShown, reveal, autoOpenFor };
}

export function AddFieldMenu({ keys, onPick }: { keys: OptKey[]; onPick: (k: OptKey) => void }) {
  const { t } = useTranslation('qtask');
  const items: OverflowItem[] = OPT_ORDER.filter((k) => keys.includes(k)).map((k) => ({
    key: k,
    label: t(`detail.meta.add.${k}`) as string,
    testId: `task-detail-add-${k}`,
    onClick: () => onPick(k),
  }));
  if (!items.length) return null;   // 꺼낼 것이 없으면 버튼도 없다(권한 없는 사람·고객)
  return (
    <AddRow>
      <OverflowMenu items={items} align="start" triggerVariant="text"
        label={t('detail.meta.addFieldAria') as string}
        triggerLabel={t('detail.meta.addField') as string}
        triggerIcon={<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>}
        data-testid="task-detail-add-field" />
    </AddRow>
  );
}

const AddRow = styled.div`margin-top: 6px;`;
