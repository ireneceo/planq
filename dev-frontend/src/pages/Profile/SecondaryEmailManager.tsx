// 예비(보조) 이메일 한 줄 — 추가·변경·인증·제거. 내 프로필과 «보안» 화면이 같이 쓴다.
import { useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { apiFetch, type User } from '../../contexts/AuthContext';
import EmailChangeModal from './EmailChangeModal';

export default function SecondaryEmailManager({
  user,
  updateUser,
}: {
  user: { id?: number; secondary_email?: string | null; secondary_email_verified_at?: string | null } | null;
  updateUser?: (patch: Partial<User>) => void;
}) {
  const { t } = useTranslation('profile');
  const [modalOpen, setModalOpen] = useState(false);
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [removing, setRemoving] = useState(false);

  const has = !!user?.secondary_email;
  const verified = !!user?.secondary_email_verified_at;

  const handleRemove = async () => {
    if (!user?.id || removing) return;
    setRemoving(true);
    try {
      const res = await apiFetch(`/api/users/${user.id}/secondary-email`, { method: 'DELETE' });
      const data = await res.json();
      if (res.ok && data.success && updateUser) {
        updateUser({ secondary_email: null, secondary_email_verified_at: null } as Partial<User>);
      }
    } finally {
      setRemoving(false);
    }
  };

  const handleChanged = (newEmail: string) => {
    if (updateUser) {
      updateUser({ secondary_email: newEmail, secondary_email_verified_at: new Date().toISOString() } as Partial<User>);
    }
  };

  return (
    <>
      <EmailRow>
        <ReadOnly style={{ flex: 1 }}>{has ? user.secondary_email : t('basic.secondaryEmailEmpty', '등록되지 않음')}</ReadOnly>
        {has && (verified
          ? <VerifyBadge $ok>{t('basic.verified', '인증됨')}</VerifyBadge>
          : <VerifyBadge>{t('basic.notVerified', '미인증')}</VerifyBadge>)}
        {has && !verified && (
          <SecondaryBtn type="button" onClick={() => setVerifyOpen(true)}>
            {t('basic.emailVerify', '인증')}
          </SecondaryBtn>
        )}
        <SecondaryBtn type="button" onClick={() => setModalOpen(true)}>
          {has ? t('basic.emailChange', '변경') : t('basic.secondaryEmailAdd', '추가')}
        </SecondaryBtn>
        {has && (
          <SecondaryBtn type="button" onClick={handleRemove} disabled={removing}>
            {t('basic.secondaryEmailRemove', '제거')}
          </SecondaryBtn>
        )}
      </EmailRow>
      <EmailChangeModal
        open={modalOpen}
        userId={user?.id || ''}
        currentEmail={user?.secondary_email || ''}
        kind="secondary"
        onClose={() => setModalOpen(false)}
        onChanged={handleChanged}
      />
      <EmailChangeModal
        open={verifyOpen}
        userId={user?.id || ''}
        currentEmail={user?.secondary_email || ''}
        kind="verify-secondary"
        onClose={() => setVerifyOpen(false)}
        onChanged={() => {
          if (updateUser) updateUser({ secondary_email_verified_at: new Date().toISOString() } as Partial<User>);
        }}
      />
    </>
  );
}

const EmailRow = styled.div`
  display: flex;
  gap: 8px;
  align-items: center;
  flex-wrap: wrap;
`;

const ReadOnly = styled.div`
  flex: 1;
  padding: 8px 12px;
  font-size: 0.875rem;
  color: #0f172a;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
`;

const VerifyBadge = styled.span<{ $ok?: boolean }>`
  flex-shrink: 0;
  padding: 3px 10px;
  border-radius: 999px;
  font-size: 0.6875rem;
  font-weight: 600;
  ${p => p.$ok
    ? 'background: #F0FDFA; color: #0F766E; border: 1px solid #99F6E4;'
    : 'background: #FFFBEB; color: #B45309; border: 1px solid #FDE68A;'}
`;

const SecondaryBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 12px;
  font-size: 0.75rem;
  font-weight: 600;
  background: #fff;
  color: #475569;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  cursor: pointer;
  &:hover:not(:disabled) { background: #f8fafc; border-color: #94a3b8; }
  &:disabled { opacity: 0.5; cursor: not-allowed; }
`;
