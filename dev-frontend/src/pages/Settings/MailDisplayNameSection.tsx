// 보내는 이름(표시 이름) — 공용 메일함 «담당(책임자)» 에게 여는 칸 (2026-12-21 Irene 결정 A).
//   대표·관리자·개인 메일함 주인은 [편집] 폼(MailAccountEditForm)에서 같은 칸을 바꾼다 — 그 폼은 비밀번호·서버 칸이 같이 있어
//   담당에게는 열지 않는다. 서버는 담당이 보낼 수 있는 칸만 받는다(services/mailAccountSteward).
import { useCallback, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import AutoSaveField from '../../components/Common/AutoSaveField';
import { apiFetch } from '../../contexts/AuthContext';

interface Props {
  businessId: number;
  accountId: number;
  initial: string | null;
  onSaved?: (next: string | null) => void;
}

export default function MailDisplayNameSection({ businessId, accountId, initial, onSaved }: Props) {
  const { t } = useTranslation('qmail');
  const [val, setVal] = useState(initial || '');
  const save = useCallback(async () => {
    const next = val.trim() || null;
    const r = await apiFetch(`/api/businesses/${businessId}/email-accounts/${accountId}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ display_name: next }),
    });
    if (!r.ok) throw new Error('save_failed');   // 던져야 ! 배지가 뜬다(저장된 척 금지)
    onSaved?.(next);
  }, [businessId, accountId, val, onSaved]);

  return (
    <Wrap data-testid={`mail-display-name-${accountId}`}>
      <Title>{t('settings.displayNameTitle') as string}</Title>
      <Desc>{t('settings.displayNameDesc') as string}</Desc>
      <AutoSaveField key={`dn-${accountId}`} type="input" onSave={save}>
        <Input
          type="text" value={val} maxLength={100} autoComplete="off"
          onChange={(e) => setVal(e.target.value)}
          aria-label={t('settings.displayNameTitle') as string}
          data-testid={`mail-display-name-input-${accountId}`}
        />
      </AutoSaveField>
    </Wrap>
  );
}

const Wrap = styled.div`
  display: flex; flex-direction: column; gap: 8px;
  margin-top: 14px; padding-top: 14px; border-top: 1px solid #F1F5F9;
`;
const Title = styled.div`font-size: 0.8125rem; font-weight: 700; color: #0F172A;`;
const Desc = styled.p`margin: 0; font-size: 0.75rem; color: #94A3B8; line-height: 1.6;`;
const Input = styled.input`
  width: 100%; max-width: 360px; height: 36px; padding: 0 10px; box-sizing: border-box;
  border: 1px solid #E2E8F0; border-radius: 8px; font-size: 0.875rem; color: #0F172A; background: #fff;
  &:focus { outline: none; border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20, 184, 166, 0.15); }
`;
