// 관리자 목록 끝 «더 보기 (남은 수)» — useAdminPagedList 와 짝. 문구는 신규 고객 목록과 같은 키를 쓴다.
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import ActionButton from '../Common/ActionButton';

export default function AdminMoreRow({ remaining, loading, onMore, testId }: { remaining: number; loading: boolean; onMore: () => void; testId: string }) {
  const { t } = useTranslation('admin');
  if (remaining <= 0) return null;
  return (
    <More>
      <ActionButton tone="secondary" size="md" loading={loading} onClick={onMore} data-testid={testId}>
        {t('followup.more', { count: remaining, defaultValue: '더 보기 ({{count}})' })}
      </ActionButton>
    </More>
  );
}

const More = styled.div`display: flex; justify-content: center; padding: 16px 0;`;
