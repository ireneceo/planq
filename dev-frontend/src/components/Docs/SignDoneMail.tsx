// 서명 요청을 보낸 뒤 «메일이 실제로 몇 명에게 나갔나» — 못 나간 주소는 숨기지 않고 적는다 (2026-12-28).
//   PostSignatureModal 이 800줄 문턱이라 따로 둔다.
import React from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { mailProblemText, type MailResult } from '../../services/mailSender';

export interface SignDoneInfo { mail: MailResult; inApp: number; viaChat: boolean; convId: number | null }

/** 못 나간 메일이 하나라도 있으면 초록 체크 대신 주황 느낌표. */
export const SignDoneCircle: React.FC<{ mail: MailResult }> = ({ mail }) => {
  const { t } = useTranslation('qdocs');
  const warn = !!mailProblemText(t, mail);
  return (
    <DoneCircle $warn={warn} data-testid="sign-done-circle" data-tone={warn ? 'warn' : 'ok'}>
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
        {warn ? <path d="M12 5v9M12 19h.01" /> : <polyline points="20 6 9 17 4 12" />}
      </svg>
    </DoneCircle>
  );
};

/** 한 통도 못 나갔으면 «보냈습니다» 라고 하지 않는다. */
export const SignDoneHeadline: React.FC<{ mail: MailResult }> = ({ mail }) => {
  const { t } = useTranslation('qdocs');
  return <>{mail.sent === 0 && mailProblemText(t, mail)
    ? t('sign.doneTitleNoMail', '요청은 만들었지만 메일은 나가지 않았어요')
    : t('sign.doneTitle', '서명 요청을 보냈습니다')}</>;
};

// 메일이 나가는 것은 받는 쪽뿐이다 — 보내는 쪽(우리)은 앱 안에서 서명한다. 전체 수로 세면 «3명에게 메일» 이 거짓이 된다(2026-10-05 실측).
const SignDoneMail: React.FC<{ mail: MailResult; inApp: number }> = ({ mail, inApp }) => {
  const { t } = useTranslation('qdocs');
  const problem = mailProblemText(t, mail);
  return (
    <>
      {mail.sent > 0 && <li data-testid="sign-done-sent">{t('sign.doneEmail', '{{n}}명에게 이메일을 발송했습니다', { n: mail.sent })}</li>}
      {inApp > 0 && <li>{t('sign.doneInApp', '보내는 쪽 {{n}}명은 메일 없이 이 문서에서 서명합니다(확인 필요에도 뜹니다)', { n: inApp })}</li>}
      {problem && <Bad role="alert" data-testid="sign-done-problem">{problem}</Bad>}
    </>
  );
};
export default SignDoneMail;

const Bad = styled.li`color: #B45309; overflow-wrap: anywhere;`;
const DoneCircle = styled.div<{ $warn: boolean }>`
  width: 56px; height: 56px; border-radius: 50%;
  display: inline-flex; align-items: center; justify-content: center;
  background: #F0FDFA; color: #0F766E;
  border: 1px solid #14B8A6;
  animation: pop 0.3s cubic-bezier(0.34, 1.56, 0.64, 1);
  @keyframes pop { 0% { transform: scale(0.6); opacity: 0; } 100% { transform: scale(1); opacity: 1; } }
  ${(p) => (p.$warn ? 'background: #FFFBEB; color: #B45309; border-color: #FCD34D;' : '')}
`;
