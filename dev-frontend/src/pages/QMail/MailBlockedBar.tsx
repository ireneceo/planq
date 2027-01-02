// Q mail 목록 위 노란 안내줄 — 메일 서버가 막혀 지금 받지 못하는 메일함 (2027-01-02 · docs/MAIL_BLOCK_GUIDE_DESIGN.md)
//   풀리면 서버 신호로 저절로 사라진다. 닫기 단추는 두지 않는다 — 새 메일이 안 오는 까닭을 숨기게 된다.
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useMailBlocks } from '../../hooks/useMailBlocks';
import { mailBlockLink } from '../../services/mail';

export default function MailBlockedBar({ businessId, accountId, onOpen }: { businessId: number | null; accountId: number | null; onOpen: (path: string) => void }) {
  const { t } = useTranslation('qmail');
  const { rows } = useMailBlocks(businessId);
  const list = rows.filter((r) => r.account_id && r.imap_blocked && r.can_view && (!accountId || r.account_id === accountId));
  if (!list.length) return null;
  const names = list.map((r) => r.email).join(', ');
  return (
    <Bar role="status" data-testid="mail-blocked-bar">
      <Text>
        {(list.length > 1 ? t('blocked.barMany', { n: list.length }) : t('blocked.bar')) as string}
        <Who title={names}>{names}</Who>
      </Text>
      <Action type="button" data-testid="mail-blocked-open" onClick={() => onOpen(mailBlockLink(list[0]))}>{t('blocked.how') as string}</Action>
    </Bar>
  );
}

const Bar = styled.div`
  display: flex; align-items: center; gap: 8px 10px; flex-wrap: wrap;
  margin: 4px 12px 8px; padding: 8px 12px;
  background: #FFFBEB; border: 1px solid #FDE68A; border-radius: 8px;
`;
const Text = styled.div`flex: 1 1 180px; min-width: 0; font-size: 0.75rem; font-weight: 600; line-height: 1.5; color: #92400E;`;
const Who = styled.div`font-size: 0.6875rem; font-weight: 400; color: #B45309; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;`;
const Action = styled.button`
  flex-shrink: 0; min-height: 32px; padding: 0 12px; border-radius: 6px; cursor: pointer;
  background: #FFFFFF; border: 1px solid #FCD34D; font-size: 0.75rem; font-weight: 600; color: #92400E;
  &:hover { background: #FEF3C7; }
  &:focus-visible { outline: 2px solid #FCD34D; outline-offset: 2px; }
`;
