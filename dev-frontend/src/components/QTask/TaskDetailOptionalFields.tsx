// 업무 상세 «드문 속성» 7종 — 속성 칸 맨 아래에 이름을 모두 나열하고, 눌러서 넣고 다시 눌러 뺀다. 핀을 누르면 고정.
//   2026-12-16 Irene «거의 사용안하는 건 추가로 원할 때» → 매일 보는 7칸(담당자·기간·프로젝트·중요도·예측·실제·진행)은 늘 보이고 아래는 따로.
//   2026-12-22 Irene «뭐뭐있는지는 그냥 나열하고 클릭하면 들어가면 … 다시 클릭하면 다시 없어져야지 … 고정표시를 누르면 고정» → Fable 설계(D78):
//   2026-12-28 Irene — 태그는 계속 쓰는 것이라 여기서 빼고 늘 보이는 칸으로. 칩은 한 줄에 들어가게 짧은 이름·좁은 간격.
//   보임 = 이번에 접지 않음 ∧ (값 있음 ∨ 이번에 꺼냄 ∨ 이번에 값이 있었음 ∨ (고정 ∧ 편집 권한))
//   - 접어도 값은 건드리지 않는다(칩에 개수·점이 남는다). 접음·꺼냄은 이 업무를 열어 둔 동안만 — 저장하는 것은 고정뿐이다.
//   - 값 있는 칸은 업무를 열 때 누구에게나 보인다 — 고정은 빈 칸을 더할 뿐이라 «같은 업무가 사람마다 다르게» 숨지 않는다.
//   - 권한 판정은 새로 만들지 않는다 — 호출부가 기존 술어(canAddReviewer 등)를 넘긴다.
import { useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import styled from 'styled-components';
import { apiFetch, useAuth } from '../../contexts/AuthContext';
import { localTablePrefsStore, type TablePrefs } from '../Common/DataTable/columns';

export type OptKey = 'collaborators' | 'reviewers' | 'watchers' | 'reminder' | 'milestone' | 'security' | 'recur';
/** 칩·화면에 놓이는 순서(누른 순서가 아니라 정해진 자리) */
export const OPT_ORDER: OptKey[] = ['collaborators', 'reviewers', 'watchers', 'reminder', 'milestone', 'security', 'recur'];
/** 꺼내면 바로 고르기를 여는 칸(사람·알림 셀렉트) + 반복 체크박스(포커스만 — 누르기 전엔 저장 안 함) */
const FOCUS_KEYS: OptKey[] = ['collaborators', 'reviewers', 'watchers', 'reminder', 'recur'];
/** 칩 이름 = 그 칸 라벨과 같은 글자 */
const LABEL_KEY: Record<OptKey, string> = {
  collaborators: 'collab.label', reviewers: 'add.reviewers', watchers: 'watchers.label',
  reminder: 'reminder.label', milestone: 'detail.meta.milestone', security: 'detail.meta.chip.security', recur: 'detail.meta.chip.recur',
};
export type OptValues = Record<OptKey, number | boolean>;
export type OptFlags = Record<OptKey, boolean>;

/** 고정 — 사람 × 워크스페이스. 표 열 설정과 같은 칸(table_prefs)에 둔다(서버·DB 변경 없음).
 *  ★ useTablePrefsStore().save 를 쓰지 않는다 — 400ms 모아 보내다 화면이 닫히면 버려서, 핀 누르고 바로 닫으면 안 남는다. */
const PIN_ID = 'task-detail-fields';
function usePinnedFields(): { pinned: OptKey[]; setPinned: (next: OptKey[]) => void } {
  const { user, updateUser } = useAuth();
  const bizId = user?.business_id ?? null;
  const server = !!bizId && user?.business_role !== 'client';
  const [, redraw] = useState(0);
  const chain = useRef<Promise<void>>(Promise.resolve());
  const seq = useRef(0);
  const saved = server ? user?.table_prefs?.tables?.[PIN_ID] : localTablePrefsStore.load(PIN_ID);
  const pinned = OPT_ORDER.filter((k) => (saved as { order?: string[] } | null | undefined)?.order?.includes(k));
  const setPinned = (next: OptKey[]) => {
    const prefs: TablePrefs<string> | null = next.length ? { v: 1, order: next, widths: {}, hidden: [] } : null;
    if (!server) { localTablePrefsStore.save(PIN_ID, prefs); redraw((n) => n + 1); return; }
    const before = user?.table_prefs ?? null;
    const tables = { ...(before?.tables || {}) };
    if (prefs) tables[PIN_ID] = { order: prefs.order, widths: {}, hidden: [] }; else delete tables[PIN_ID];
    updateUser({ table_prefs: Object.keys(tables).length ? { v: 1, tables } : null });
    const mine = ++seq.current;
    // 빨리 두 번 눌러도 누른 순서대로 저장되게 줄을 세운다. 화면은 마지막 응답으로만 맞춘다.
    chain.current = chain.current.then(async () => {
      try {
        const res = await apiFetch(`/api/businesses/${bizId}/me/table-prefs`, {
          method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ table_id: PIN_ID, prefs }),
        });
        const j = await res.json().catch(() => null);
        if (!res.ok || !j?.success) throw new Error(String(res.status));
        if (mine === seq.current) updateUser({ table_prefs: j.data?.table_prefs ?? null });
      } catch (e) {
        console.warn('[task-detail-fields] 고정 저장 실패', e);
        if (mine === seq.current) updateUser({ table_prefs: before });
      }
    });
  };
  return { pinned, setPinned };
}

/** 업무 상세 = 업무 번호 · 업무 추가 폼 = 여는 번호(`create:…`). 바뀌면 꺼냄·접음을 비운다. */
type SessionKey = number | string | null | undefined;
type Session = { taskId: SessionKey; shown: Set<OptKey>; folded: Set<OptKey> };

export function useOptionalFields(taskId: SessionKey) {
  const ref = useRef<Session>({ taskId, shown: new Set(), folded: new Set() });
  if (ref.current.taskId !== taskId) ref.current = { taskId, shown: new Set(), folded: new Set() };   // 다른 업무로 바꾸면 비운다
  const [justRevealed, setJustRevealed] = useState<{ taskId: SessionKey; key: OptKey | null } | null>(null);
  const { pinned, setPinned } = usePinnedFields();

  /** force = 접었어도 펴야 하는 칸(확인 중 컨펌자 추가 경고가 떠 있을 때) */
  const shownMap = (has: OptValues, canEdit: OptFlags, force: OptKey | null): OptFlags => {
    const s = ref.current;
    return Object.fromEntries(OPT_ORDER.map((k) => {
      if (has[k]) s.shown.add(k);   // 값이 한 번 있었으면 지워도 이 열림 동안은 남는다(지우는 순간 칸이 사라지면 고장으로 읽힌다)
      const on = s.shown.has(k) || (pinned.includes(k) && canEdit[k]);
      return [k, k === force || (on && !s.folded.has(k))];
    })) as OptFlags;
  };
  /** focus = 마우스 기기 — 꺼낸 칸의 고르기에 커서를 넣어 메뉴를 연다(openMenuOnFocus).
   *  터치는 커서를 넣지 않는다(키보드가 올라와 폼을 덮는다). */
  const toggle = useCallback((key: OptKey, isOn: boolean, focus: boolean, scope?: Element | null) => {
    const s = ref.current;
    if (isOn) {
      // 나가며 저장하는 입력(내가 쓴 시간 등)이 있을 수 있다 — 커서를 먼저 빼고 다음 틀에서 접는다
      const act = document.activeElement;
      if (act instanceof HTMLElement && act.closest(`[data-opt-key="${key}"]`)) act.blur();
      window.requestAnimationFrame(() => { s.folded.add(key); s.shown.delete(key); setJustRevealed({ taskId: s.taskId, key: null }); });
      return;
    }
    s.folded.delete(key); s.shown.add(key);
    setJustRevealed({ taskId: s.taskId, key });
    window.requestAnimationFrame(() => {
      const el = (scope || document).querySelector<HTMLElement>(`[data-opt-key="${key}"]`);   // 상세 위에 추가 폼이 뜨면 같은 칸이 둘이다
      el?.scrollIntoView({ block: 'nearest' });
      if (focus && FOCUS_KEYS.includes(key)) window.setTimeout(() => { el?.querySelector<HTMLInputElement>('input:not([disabled])')?.focus(); }, 0);
    });
  }, []);
  /** 저장이 거절됐을 때 — 접어 둔 칸 안에 까닭이 있을 수 있어 값 있는 칸을 다시 편다 */
  const unfoldAll = useCallback(() => { ref.current.folded.clear(); setJustRevealed({ taskId: ref.current.taskId, key: null }); }, []);
  /** 고정을 풀어도 지금 보이는 칸은 이 업무에서 그대로 둔다 */
  const togglePin = (key: OptKey, isOn: boolean) => {
    if (isOn) ref.current.shown.add(key);
    setPinned(pinned.includes(key) ? pinned.filter((k) => k !== key) : [...pinned, key]);
  };
  /** 방금 꺼낸 칸인가 — 그 칸의 고르기 메뉴를 바로 여는 데 쓴다(마우스 기기만) */
  const autoOpenFor = (key: OptKey): boolean => !!justRevealed && justRevealed.taskId === taskId && justRevealed.key === key;
  return { shownMap, toggle, togglePin, pinned, autoOpenFor, unfoldAll };
}

/** 드문 속성 이름 나열 — 누르면 칸이 들어가고 다시 누르면 빠진다. 핀은 켜진 칩·고정된 칩에만(마우스·터치 같은 동작). */
export function OptionalFieldChips({ fields, has, canEdit, shown, finePointer }: {
  fields: ReturnType<typeof useOptionalFields>; has: OptValues; canEdit: OptFlags; shown: OptFlags; finePointer: boolean;
}) {
  const { t } = useTranslation('qtask');
  const keys = OPT_ORDER.filter((k) => canEdit[k] || has[k]);   // 권한 없는 사람·고객에게 빈 칸 칩은 없다
  if (!keys.length) return null;
  return (
    <Chips role="group" aria-label={t('detail.meta.chipsAria') as string} data-testid="task-detail-field-chips">
      {keys.map((k) => {
        const on = shown[k];
        const pinned = fields.pinned.includes(k);
        const name = t(LABEL_KEY[k]) as string;
        const pinLabel = t('detail.meta.pinAria', { name }) as string;
        const v = has[k];
        return (
          <Pill key={k} $on={on} data-testid={`task-detail-chip-${k}`}>
            <ChipBtn type="button" $on={on} aria-pressed={on} title={t(`detail.meta.add.${k}`) as string}
              onClick={(e) => fields.toggle(k, on, finePointer, e.currentTarget.closest('[data-opt-scope]'))}>
              {name}
              {!on && !!v && (typeof v === 'number' ? <Count>{v}</Count> : <Dot />)}
            </ChipBtn>
            {canEdit[k] && (on || pinned) && (
              <PinBtn type="button" $pinned={pinned} aria-pressed={pinned} aria-label={pinLabel} title={pinLabel}
                data-testid={`task-detail-pin-${k}`} onClick={() => fields.togglePin(k, on)}>
                <svg width="13" height="13" viewBox="0 0 24 24" fill={pinned ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 17v5" /><path d="M9 3h6l-1 7 4 4v3H6v-3l4-4-1-7z" />
                </svg>
              </PinBtn>
            )}
          </Pill>
        );
      })}
    </Chips>
  );
}

const Chips = styled.div`
  display: flex; flex-wrap: wrap; gap: 4px; margin-top: 8px;
  @media (pointer: coarse) { gap: 0 6px; margin-top: 2px; }
`;
// 보이는 알약(::before)과 누르는 자리(단추)를 나눈다 — 터치는 알약 30px · 누르는 자리 44px.
const Pill = styled.span<{ $on: boolean }>`
  position: relative; display: inline-flex; align-items: stretch;
  &::before {
    content: ''; position: absolute; inset: 0; border-radius: 999px; box-sizing: border-box; pointer-events: none;
    background: ${(p) => (p.$on ? '#F0FDFA' : '#FFFFFF')}; border: 1px solid ${(p) => (p.$on ? '#99F6E4' : '#E2E8F0')};
  }
  &:hover::before { border-color: #14B8A6; }
  @media (pointer: coarse) { height: 44px; &::before { inset: 7px 0; } }
`;
const ChipBtn = styled.button<{ $on: boolean }>`
  position: relative; display: inline-flex; align-items: center; gap: 4px; padding: 4px 8px; margin: 0; line-height: 1rem;
  border: none; background: none; border-radius: 999px; cursor: pointer; font-family: inherit; white-space: nowrap;
  font-size: 0.75rem; font-weight: ${(p) => (p.$on ? 600 : 500)}; color: ${(p) => (p.$on ? '#0F766E' : '#64748B')};
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: 1px; }
  @media (pointer: coarse) { min-width: 44px; justify-content: center; }
`;
const Count = styled.span`font-weight: 700; color: #0F766E;`;
const Dot = styled.span`width: 5px; height: 5px; border-radius: 50%; background: #0F766E;`;
const PinBtn = styled.button<{ $pinned: boolean }>`
  position: relative; display: inline-flex; align-items: center; justify-content: center; width: 20px; padding: 0; margin: 0 3px 0 -6px;
  border: none; background: none; border-radius: 999px; cursor: pointer; color: ${(p) => (p.$pinned ? '#0F766E' : '#94A3B8')};
  &:hover { color: #0F766E; }
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: 1px; }
  @media (pointer: coarse) { width: 44px; margin: 0; }
`;
