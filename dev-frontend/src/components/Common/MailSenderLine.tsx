// 보내기 전에 «누구 이름으로 나가고 답장은 어디로 오는지» 한 줄 — 서명 받기·공유 창이 같이 쓴다 (2026-12-28).
//   회신 주소가 비어 있어도 보내기를 막지 않는다. 자동으로 채우지도 않는다(남의 주소를 대신 정하지 않는다).
import React, { useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../contexts/AuthContext';
import { fetchMailSender, type MailSender } from '../../services/mailSender';
import { tabStore } from '../../stores/tabStore';

export function useMailSender(businessId: number | null | undefined, enabled = true): MailSender | null {
  const [sender, setSender] = useState<MailSender | null>(null);
  useEffect(() => {
    if (!businessId || !enabled) return undefined;
    let alive = true;
    fetchMailSender(businessId).then((s) => { if (alive) setSender(s); }).catch(() => { /* 안내 줄은 보조 — 못 읽으면 그리지 않는다 */ });
    return () => { alive = false; };
  }, [businessId, enabled]);
  return sender;
}

const MailSenderLine: React.FC<{ businessId: number | null | undefined }> = ({ businessId }) => {
  const { t } = useTranslation('common');
  const { user } = useAuth();
  const s = useMailSender(businessId);
  if (!s) return null;
  const isOwner = user?.business_role === 'owner' && Number(user?.business_id) === Number(businessId);
  return (
    <Wrap data-testid="mail-sender-line">
      <div>
        {t('mailSender.from', { name: s.from_name || 'PlanQ', defaultValue: '보내는 이름: {{name}}' })}
        {s.reply_to && <> · {t('mailSender.reply', { email: s.reply_to, defaultValue: '답장 받는 곳: {{email}}' })}</>}
      </div>
      <Sub>{t('mailSender.via', { defaultValue: 'PlanQ 가 대신 보내요. 회사 메일함을 연결하지 않아도 나갑니다.' })}</Sub>
      {!s.reply_to && (
        <Warn data-testid="mail-sender-noreply">
          {t('mailSender.noReply', { defaultValue: '답장 받을 주소가 없어요. 고객이 답장해도 우리 회사로 오지 않습니다.' })}{' '}
          {isOwner
            ? <LinkBtn type="button" onClick={() => tabStore.openInNewTab('/business/settings/email')}>{t('mailSender.setReply', { defaultValue: '회신 주소 정하기' })}</LinkBtn>
            : t('mailSender.askOwner', { defaultValue: '대표가 설정 > 자동 발송 메일에서 정할 수 있어요.' })}
        </Warn>
      )}
    </Wrap>
  );
};

export default MailSenderLine;

const Wrap = styled.div`margin-bottom: 14px; font-size: 0.75rem; color: #334155; line-height: 1.6; overflow-wrap: anywhere;`;
const Sub = styled.div`color: #64748B;`;
const Warn = styled.div`margin-top: 4px; padding: 6px 8px; border-radius: 6px; background: #FFFBEB; color: #92400E;`;
const LinkBtn = styled.button`
  border: none; background: none; padding: 4px 0; color: #0F766E; font-size: 0.75rem; font-weight: 600; cursor: pointer; text-decoration: underline;
`;
