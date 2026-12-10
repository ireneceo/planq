// 서명·확인 요청 창 — «받는 사람이 이메일 인증번호를 넣어야 본문을 볼 수 있게» (2026-12-10, docs/SIGN_VIEW_OTP_DESIGN.md)
//   내부·기밀 문서는 서버가 강제로 켠다 — 여기서도 켜진 채 잠그고 까닭을 한 줄 적는다(화면과 서버가 같은 것을 말하게).
//   보낼 때만 쓰는 선택이라 자동저장 대상이 아니다(보내기 버튼이 함께 보낸다).
//   PostSignatureModal 이 800줄을 넘지 않게 따로 둔다(god-file 래칫).
import React from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

interface Props { securityLevel?: string | null; value: boolean; onChange: (v: boolean) => void; disabled?: boolean; }

const SignViewOtpToggle: React.FC<Props> = ({ securityLevel, value, onChange, disabled }) => {
  const { t } = useTranslation('qdocs');
  const forced = !!securityLevel && securityLevel !== 'general';
  return (
    <Wrap>
      <Row data-testid="sign-view-otp">
        <input type="checkbox" checked={forced || value} disabled={forced || disabled}
          onChange={(e) => onChange(e.target.checked)} />
        <span>{t('sign.viewOtp.label', { defaultValue: '받는 사람이 이메일 인증번호를 넣어야 문서를 볼 수 있게' }) as string}</span>
      </Row>
      <Hint>{(forced
        ? t('sign.viewOtp.forced', { defaultValue: '내부·기밀 문서는 늘 켜집니다. 링크가 전달돼도 인증번호 없이는 제목·본문이 보이지 않습니다.' })
        : t('sign.viewOtp.hint', { defaultValue: '중요한 문서에 켜세요. 링크가 전달돼도 받는 사람 메일로 온 번호 없이는 열리지 않고, 본문에 받는 사람 이메일이 옅게 찍힙니다.' })) as string}</Hint>
    </Wrap>
  );
};

export default SignViewOtpToggle;

const Wrap = styled.div`display: flex; flex-direction: column; gap: 4px;`;
const Row = styled.label`
  display: flex; align-items: center; gap: 8px;
  padding: 8px 10px; border: 1px solid #E2E8F0; border-radius: 8px;
  font-size: 0.8125rem; color: #334155; cursor: pointer;
  &:hover { background: #F8FAFC; border-color: #CBD5E1; }
  & input:disabled + span { color: #0F766E; }
`;
const Hint = styled.p`margin: 0; font-size: 0.75rem; color: #64748B; line-height: 1.5;`;
