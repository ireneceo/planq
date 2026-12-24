// «Cue N회» 한 줄 — 실행 단추 옆·창 발치에 늘 보이는 자리의 한 가지 모양 (docs/CUE_UNIFY_DESIGN.md 5-4).
//   숫자는 서버가 준다(hooks/useCueCost). 화면에서 «Cue 1회» 를 글자로 적지 않는다 — 가드 cuename.
//   lead 는 그 자리의 짧은 설명(«Enter 로 보내기» 등) — 숫자를 아직 못 읽었으면 설명만 보인다.
import type { ReactNode } from 'react';
import styled from 'styled-components';
import { useCueCost, useCueCostText, type CueUnit } from '../../hooks/useCueCost';

interface Props {
  action?: string | null;
  unit?: CueUnit;
  lead?: ReactNode;
  className?: string;
  testId?: string;
}

export default function CueHint({ action, unit, lead, className, testId }: Props) {
  const text = useCueCostText(action, unit);
  const cost = useCueCost(unit === 'recording' ? null : action);
  if (!text && !lead) return null;
  return (
    <Line className={className} data-testid={testId} data-cue-hint={action || undefined} data-cue-cost={cost ?? undefined}>
      {lead}{lead && text ? ' · ' : ''}{text && <Cost>{text}</Cost>}
    </Line>
  );
}

const Line = styled.span`
  font-size: 0.75rem; line-height: 1.45; color: #64748B; min-width: 0;
`;
const Cost = styled.span`font-weight: 600; color: #475569;`;
