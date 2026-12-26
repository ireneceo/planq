/** 설정 › Cue 맨 위 한 줄 — Cue 에이전트 설정·사용량으로 가는 문(에이전트가 켜진 워크스페이스만). */
import { useNavigate } from 'react-router-dom';
import styled from 'styled-components';
import ActionButton from '../../Common/ActionButton';
import { useCueAgentMe } from '../../../hooks/useCueAgentMe';
import { useCueT, won, CUE_SETTINGS_PATH } from '../common';
import { Card, H, Desc } from './shell';

export default function SettingsLink({ businessId }: { businessId: number }) {
  const { t, ready } = useCueT();
  const { me } = useCueAgentMe(businessId);
  const navigate = useNavigate();
  if (!ready || !me) return null;
  const line = me.can_run ? t('room.leftToday', { won: won(me.today_left_won) }) : t(`error.${me.reason}`, { defaultValue: t('error.agent_off') });
  return (
    <Card data-testid="cue-agent-link">
      <Line>
        <div><H>{t('name')}</H><Desc style={{ margin: 0 }}>{t('set.intro')} {line}</Desc></div>
        <ActionButton tone={!me.setup_done && me.can_manage ? 'primary' : 'secondary'} size="sm" data-testid="cue-agent-link-open" onClick={() => navigate(CUE_SETTINGS_PATH)}>
          {t(!me.setup_done && me.can_manage ? 'handoff.setup' : 'handoff.keySettings')}
        </ActionButton>
      </Line>
    </Card>
  );
}
const Line = styled.div`display: flex; align-items: center; justify-content: space-between; gap: 16px; > div { min-width: 0; } @media (max-width: 640px) { flex-direction: column; align-items: stretch; }`;
