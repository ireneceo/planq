// Cue «○○ 열어 줘» 의 답 — 여는 단추 하나. 방금 받은 답이면 저절로 한 번 열어 본다(utils/cueOpenTarget).
//   별도 창은 브라우저가 «사람이 방금 누른 직후» 에만 허락한다 — 답이 늦으면 막히므로 단추가 남아 있어야 한다.
import { useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../contexts/AuthContext';
import type { CueActionResult } from './CueActionCard';
import { CUE_POPOUTS, claimAutoOpen, cueMenuTarget, cueOpensWindow, openCuePopout } from '../../utils/cueOpenTarget';

interface Props { target: string; autoAt?: number; onOpen: (r: CueActionResult) => void }

export default function CueOpenCard({ target, autoAt, onOpen }: Props) {
  const { t } = useTranslation('common');
  const { t: tNav } = useTranslation('layout');
  const { user } = useAuth();
  const [state, setState] = useState<'idle' | 'opened' | 'blocked'>('idle');
  const tool = CUE_POPOUTS[target];
  const menu = tool ? null : cueMenuTarget(target, {
    businessRole: user?.business_role, isPlatformAdmin: user?.platform_role === 'platform_admin',
    menuLevels: user?.menu_levels, modules: user?.modules, canManagePayroll: user?.can_manage_payroll, accountSecurity: user?.account_security,
  });
  const open = () => {
    if (tool) setState(openCuePopout(tool) ? 'opened' : 'blocked');
    else if (menu) { setState('opened'); onOpen({ tool: 'open_screen', entity_type: 'screen', entity_id: null, open_url: menu.to }); }
  };
  useEffect(() => {
    if (!claimAutoOpen(autoAt)) return;
    if (tool && cueOpensWindow() && !navigator.userActivation?.isActive) { setState('blocked'); return; }   // 지금 열면 막힌다 — 누르게 한다
    open();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoAt]);

  if (!tool && !menu) return <Note data-testid="cue-open-unavailable">{t('qhelper.open.unavailable')}</Note>;
  const name = tool ? t(`qhelper.open.${target}`) : tNav(menu!.labelKey);
  return (
    <Row>
      <OpenBtn type="button" data-testid="cue-open-btn" data-state={state} onClick={open}>
        {t(state === 'opened' ? 'qhelper.open.again' : 'qhelper.open.button', { name })} ↗
      </OpenBtn>
      {state === 'blocked' && <Note role="status">{t('qhelper.open.blocked')}</Note>}
    </Row>
  );
}

const Row = styled.div`margin-top: 8px; display: flex; flex-wrap: wrap; align-items: center; gap: 8px;`;
const OpenBtn = styled.button`
  min-height: 36px; padding: 0 14px; border: none; border-radius: 8px; background: #14B8A6; color: #FFFFFF;
  font-size: 0.8125rem; font-weight: 700; cursor: pointer;
  &:hover { background: #0D9488; }
  &:focus-visible { outline: 2px solid #0D9488; outline-offset: 2px; }
  @media (max-width: 640px) { min-height: 44px; }
`;
const Note = styled.div`font-size: 0.75rem; line-height: 1.5; color: #64748B;`;
