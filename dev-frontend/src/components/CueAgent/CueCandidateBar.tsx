/**
 * F1 — 업무 후보 카드 위 내 AI 줄: «내 AI — <낸 사람>» + 의견 한 줄 · 고객이 쓴 글이면 표시.
 *   맡기는 단추는 여기 없다 — 카드의 «Cue 에게 맡기기» 창 하나가 등록·맡기기를 다 한다(D93 · hooks/useCueHandoff).
 */
import styled from 'styled-components';
import { useCueT } from './common';

interface Props {
  candidateId: number;
  suggestion?: { opinion: string | null; user_name: string | null } | null;
  fromClient?: boolean;
}

export default function CueCandidateBar({ candidateId, suggestion, fromClient }: Props) {
  const { t, ready } = useCueT();
  if (!ready || (!suggestion && !fromClient)) return null;
  return (
    <Bar data-testid="candidate-cue-bar" data-candidate-id={candidateId}>
      {suggestion && (
        <Line>
          <Badge>{t('candidate.badge', { name: suggestion.user_name || '' })}</Badge>
          {suggestion.opinion && <Opinion title={suggestion.opinion}>{suggestion.opinion}</Opinion>}
        </Line>
      )}
      {fromClient && <ClientChip>{t('candidate.client')}</ClientChip>}
    </Bar>
  );
}

const Bar = styled.div`display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin: 4px 0 2px; min-width: 0;`;
const Line = styled.div`display: flex; align-items: center; gap: 6px; min-width: 0; flex: 1 1 200px;`;
const Badge = styled.span`
  flex-shrink: 0; padding: 2px 8px; line-height: 1.33; border-radius: 999px; display: inline-flex; align-items: center;
  font-size: 0.75rem; font-weight: 700; background: #FFF1F2; color: #9F1239; border: 1px solid #FECDD3;
`;
const Opinion = styled.span`font-size: 0.75rem; color: #475569; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0;`;
const ClientChip = styled.span`
  padding: 2px 8px; line-height: 1.33; border-radius: 999px; display: inline-flex; align-items: center;
  font-size: 0.75rem; font-weight: 600; background: #EFF6FF; color: #1E40AF; border: 1px solid #BFDBFE;
`;
