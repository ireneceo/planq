// 사이드바 맨 아래 «가린 메뉴 N개 · 다시 켜기» + 처음 한 번 말풍선 (2026-12-31 · docs/FIRST_DAY_DESIGN.md §6-2)
//   첫날 흐름이 있는 워크스페이스(first_request 있음)의 직원에게, 가린 것이 있는 동안만. 이미 쓰던 곳은 화면이 그대로다.
//   누르면 협업·개인 두 칸의 «메뉴 편집» 이 함께 열린다. 접힌 사이드바에는 그리지 않는다(부르는 쪽이 가른다 — 편집할 자리가 없다).
import React, { useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../contexts/AuthContext';
import { useNavPrefsSave } from '../../hooks/useNavPrefsSave';
import { useEscapeStack } from '../../hooks/useEscapeStack';
import { inFirstDayWorkspace } from '../../utils/firstGate';
import { hiddenCount } from '../../config/firstMenuPick';
import type { NavMenuEntry } from '../../config/navMenus';
import { mediaTablet } from '../../theme/breakpoints';
import { NAV_EDIT_OPEN } from './EditableNavSection';

const HiddenNavRow: React.FC<{ visible: NavMenuEntry[] }> = ({ visible }) => {
  const { t } = useTranslation('layout');
  const { user } = useAuth();
  const save = useNavPrefsSave();
  const saveRef = useRef(save); saveRef.current = save;
  const n = inFirstDayWorkspace(user) ? hiddenCount(user?.nav_prefs, visible) : 0;
  const wantTip = n > 0 && user?.nav_prefs?.tip === true;
  const [tip, setTip] = useState(false);
  const rowRef = useRef<HTMLButtonElement | null>(null);

  // 줄이 실제로 화면에 보인 때 한 번 — 폰은 서랍을 처음 연 때다. 뜬 순간 «봤음» 을 남긴다(새로 고침·다른 기기에서 다시 안 뜬다)
  useEffect(() => {
    const el = rowRef.current;
    if (!wantTip || !el || typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver((es) => {
      if (!es.some((e) => e.isIntersecting)) return;
      io.disconnect();
      setTip(true);
      saveRef.current((cur) => { if (!cur) return cur; const next = { ...cur }; delete next.tip; return next; }).catch(() => { /* 못 남기면 다음에 한 번 더 뜬다 */ });
    }, { threshold: 0.9 });
    io.observe(el);
    return () => io.disconnect();
  }, [wantTip]);
  useEffect(() => {
    if (!tip) return undefined;
    const close = () => setTip(false);
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [tip]);
  useEscapeStack(tip, () => setTip(false));

  if (!n) return null;
  return (
    <Wrap>
      {tip && <Tip role="status" data-testid="nav-hidden-tip">{t('nav.hiddenTip')}</Tip>}
      <RowBtn ref={rowRef} type="button" data-testid="nav-hidden-row" onClick={() => { setTip(false); window.dispatchEvent(new Event(NAV_EDIT_OPEN)); }}>
        {t('nav.hiddenRow', { count: n })}
      </RowBtn>
    </Wrap>
  );
};

export default HiddenNavRow;

const Wrap = styled.div`margin-bottom: 6px;`;
const RowBtn = styled.button`
  display: flex; align-items: center; width: 100%; min-height: 32px; padding: 0; text-align: left;
  background: none; border: none; border-radius: 6px; cursor: pointer;
  font-size: 0.75rem; font-weight: 600; color: #5EEAD4;
  &:hover { text-decoration: underline; text-underline-offset: 3px; }
  &:focus-visible { outline: 2px solid #5EEAD4; outline-offset: 2px; }
  ${mediaTablet} { min-height: 40px; font-size: 0.8125rem; }
`;
/* 띄우지 않고 줄 바로 위에 자리를 잡는다 — 메뉴를 덮거나 서랍 밖으로 잘리지 않게 */
const Tip = styled.div`
  margin: 2px 0 10px;
  padding: 10px 12px; border-radius: 10px; background: #FFFFFF; color: #0F172A;
  font-size: 0.8125rem; font-weight: 600; line-height: 1.5;
  &::after { content: ''; display: block; width: 12px; aspect-ratio: 1; margin: 2px 0 -16px 8px; background: #FFFFFF; transform: rotate(45deg); }
`;
