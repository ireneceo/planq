/**
 * F12 — 프로필 «연결된 AI 앱» 의 Cue 연결 줄: «Cue 연결 프로그램» + 권한 문장. 연결 끊기는 그 줄의 기존 버튼(끊으면 쥔 일감도 놓는다 — 2단계 onGrantRevoked).
 */
import styled from 'styled-components';
import { useCueT } from './common';

export default function CueProfileLine() {
  const { t, ready } = useCueT();
  if (!ready) return null;
  return (
    <Box data-testid="ai-app-cue-line">
      <b>{t('profile.line')}</b>
      <span>{t('profile.desc')}</span>
    </Box>
  );
}

const Box = styled.div`
  display: flex; flex-direction: column; gap: 2px; margin-top: 4px; padding: 6px 8px; border-radius: 8px;
  background: #FFF1F2; border: 1px solid #FECDD3; font-size: 0.75rem; color: #475569; line-height: 1.5;
  b { color: #9F1239; font-weight: 700; }
`;
