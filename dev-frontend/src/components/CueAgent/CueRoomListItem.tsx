/**
 * F9 — Q talk 왼쪽 목록 맨 위 «Cue» 항목. 숫자 = status.needs_me(내 확인) — Q talk 안읽음 배지에 더하지 않는다(B5).
 */
import styled from 'styled-components';
import { useCueAgentBusinessId } from '../../hooks/useCueAgentEnabled';
import { useCueAgentJobs } from '../../hooks/useCueAgentJobs';
import { useCueT } from './common';

export default function CueRoomListItem({ active, onClick }: { active: boolean; onClick: () => void }) {
  const { t, ready } = useCueT();
  const biz = useCueAgentBusinessId();
  const snap = useCueAgentJobs(biz);
  if (!ready || !biz) return null;
  const need = snap.status?.needs_me || 0;
  const working = snap.status?.working || 0;
  return (
    <Row type="button" $active={active} onClick={onClick} data-testid="qtalk-cue-room" aria-current={active ? 'true' : undefined}>
      <Avatar aria-hidden>Q</Avatar>
      <Text>
        <Name>{t('room.title')}</Name>
        <Sub>{working > 0 ? t('sidebar.working', { count: working }) : t('room.subtitle')}</Sub>
      </Text>
      {need > 0 && <Badge aria-label={t('sidebar.needsMe', { count: need })}>{need}</Badge>}
    </Row>
  );
}

const Row = styled.button<{ $active: boolean }>`
  width: 100%; display: flex; align-items: center; gap: 10px; text-align: left; cursor: pointer;
  padding: 10px 16px; border: none; border-bottom: 1px solid #F1F5F9;
  background: ${(p) => (p.$active ? '#F0FDFA' : '#FFFFFF')};
  &:hover { background: ${(p) => (p.$active ? '#F0FDFA' : '#F8FAFC')}; }
`;
const Avatar = styled.span`
  width: 36px; height: 36px; flex-shrink: 0; border-radius: 10px; display: inline-flex; align-items: center; justify-content: center;
  background: #FFF1F2; color: #F43F5E; font-weight: 800; font-size: 0.875rem;
`;
const Text = styled.span`display: flex; flex-direction: column; min-width: 0; flex: 1;`;
const Name = styled.span`font-size: 0.875rem; font-weight: 600; color: #0F172A;`;
const Sub = styled.span`font-size: 0.75rem; color: #64748B; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;`;
const Badge = styled.span`
  min-width: 20px; padding: 2px 6px; line-height: 1.33; border-radius: 999px; background: #F43F5E; color: #FFFFFF;
  font-size: 0.75rem; font-weight: 700; display: inline-flex; align-items: center; justify-content: center;
`;
