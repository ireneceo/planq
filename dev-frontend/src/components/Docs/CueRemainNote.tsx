// 문서 Cue 창의 «이번 달 남은 Cue» 한 줄 — 한도가 있는 플랜에서만. 이번에 쓰는 횟수(cost)는 서버 값.
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { purchaseCopyKeys } from '../../utils/purchase';

interface Props { used: number; limit: number; remaining: number | null; near: boolean; over: boolean; cost: string | null }

export default function CueRemainNote({ used, limit, remaining, near, over, cost }: Props) {
  const { t } = useTranslation('qdocs');
  return (
    <CueRemain $danger={over} $warn={near && !over}>
      {over
        ? t(purchaseCopyKeys('ai.cueOver'), { defaultValue: 'Cue 한도 초과 — 플랜을 업그레이드해야 진행할 수 있어요.' }) as string
        : near
          ? `${cost ? `${cost} · ` : ''}${t('ai.cueNear', { remaining, defaultValue: '잔여 {{remaining}}회 — 진행 시 확인 모달이 뜹니다.' })}`
          : t('ai.cueNormal', { cost: cost || 'Cue', used, limit, defaultValue: '{{cost}} (이번 달 {{used}}/{{limit}})' }) as string}
    </CueRemain>
  );
}

const CueRemain = styled.div<{ $danger?: boolean; $warn?: boolean }>`
  margin-top: 8px;
  padding: 8px 12px;
  background: ${p => p.$danger ? '#FEF2F2' : p.$warn ? '#FFFBEB' : '#F0FDFA'};
  border: 1px solid ${p => p.$danger ? '#FECACA' : p.$warn ? '#FDE68A' : '#99F6E4'};
  color: ${p => p.$danger ? '#991B1B' : p.$warn ? '#78350F' : '#0F766E'};
  border-radius: 8px;
  font-size: 0.75rem; font-weight: 500;
`;
