// Q sale 고객 탭의 빈 화면 — 버튼은 머리줄 «고객 추가» 와 같은 문. 만들 수 없는 사람(멤버)에게는 버튼도 권하는 말도 없다.
import React from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { SALE_STAGES } from '../../services/sale';
import EmptyState from '../Common/EmptyState';
import FilteredEmpty from '../Common/FilteredEmpty';

const SaleClientsEmpty: React.FC<{ filtered: boolean; onClearFilter: () => void; onAdd?: () => void }> = ({ filtered, onClearFilter, onAdd }) => {
  const { t } = useTranslation('qsale');
  return (
    <Box data-testid="sale-clients-empty">
      {filtered ? <FilteredEmpty onClear={onClearFilter} /> : (
        <>
          <EmptyState
            title={t('empty.title')}
            description={t(onAdd ? 'empty.body' : 'empty.bodyMember')}
            ctaLabel={onAdd ? t('clients:addClient') as string : undefined}
            onCta={onAdd}
            ctaTestId="sale-empty-add-client"
          />
          <Guide>
            {SALE_STAGES.filter((s) => s !== 'none').map((s) => (
              <GuideRow key={s}><GuideName>{t(`stage.${s}`) as string}</GuideName><GuideHint>{t(`stage.${s}_hint`) as string}</GuideHint></GuideRow>
            ))}
          </Guide>
        </>
      )}
    </Box>
  );
};

export default SaleClientsEmpty;

const Box = styled.div`display: flex; flex-direction: column; align-items: center; padding: 16px 24px 40px; background: #fff; border: 1px solid #E2E8F0; border-radius: 12px;`;
const Guide = styled.div`display: flex; flex-direction: column; gap: 4px; width: 100%; max-width: 420px;`;
const GuideRow = styled.div`display: flex; gap: 10px; font-size: 0.75rem;`;
const GuideName = styled.span`width: 60px; flex-shrink: 0; font-weight: 700; color: #475569;`;
const GuideHint = styled.span`color: #94A3B8;`;
