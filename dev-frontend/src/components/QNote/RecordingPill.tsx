// components/QNote/RecordingPill.tsx — 폰 머리줄 «● 녹음 중 12:34» (2026-12-08 · Fable 설계 U4)
//   Irene: «다른 메뉴를 가도 모바일은 계속 듣는 거지? 그럼 녹음중이라고 표시가 되어야 해.»
//   녹음 엔진(services/qnoteRecorder)이 미러 모드(폰)에서 녹음 중일 때만 로고 자리에 뜬다 — 누르면 그 노트로.
//   탭 모드(데스크탑·태블릿 가로)는 탭의 빨간 점이 같은 일을 한다(알약을 두 번 띄우지 않는다).
//   ★ 크롬(MainLayout 아래)이라 react-router 훅 금지 — 이동은 ChromeLink 로만.
import { useEffect, useState, useSyncExternalStore } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import ChromeLink from '../Tab/ChromeLink';
import { getRecorderState, subscribeRecorder } from '../../services/qnoteRecorder';

function fmt(ms: number): string {
  const sec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(sec / 60);
  const h = Math.floor(m / 60);
  return h > 0 ? `${h}:${String(m % 60).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}` : `${m}:${String(sec % 60).padStart(2, '0')}`;
}

/** 폰(미러 모드)에서 녹음 중인가 — 머리줄이 로고 대신 알약을 그릴지 */
export function useMirrorRecording() {
  const st = useSyncExternalStore(subscribeRecorder, getRecorderState, getRecorderState);
  return st && st.tabId === null ? st : null;
}

export default function RecordingPill() {
  const { t } = useTranslation('qnote');
  const st = useMirrorRecording();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!st) return;
    const iv = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(iv);
  }, [st]);
  if (!st) return null;
  const reconnecting = st.status === 'reconnecting';
  const label = reconnecting ? t('recorderBar.pillReconnecting', '다시 잇는 중') : t('recorderBar.pill', '녹음 중');
  return (
    <Pill to={`/notes/${st.sessionId}`} data-testid="recording-pill" aria-label={`${label} ${fmt(now - st.startedAt)}`} $warn={reconnecting}>
      <Dot aria-hidden $warn={reconnecting} />
      <span>{label}</span>
      <Time>{fmt(now - st.startedAt)}</Time>
    </Pill>
  );
}

const Pill = styled(ChromeLink)<{ $warn?: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 12px;
  border-radius: 999px;
  background: ${(p) => (p.$warn ? '#fef3c7' : '#fee2e2')};
  color: ${(p) => (p.$warn ? '#92400e' : '#b91c1c')};
  font-size: 0.8125rem;
  font-weight: 700;
  text-decoration: none;
  white-space: nowrap;
  flex-shrink: 0;
`;
const Dot = styled.span<{ $warn?: boolean }>`
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: ${(p) => (p.$warn ? '#d97706' : '#dc2626')};
  animation: pqPillBlink 1.4s ease-in-out infinite;
  @keyframes pqPillBlink { 50% { opacity: 0.35; } }
`;
const Time = styled.span`
  font-variant-numeric: tabular-nums;
  font-weight: 600;
`;
