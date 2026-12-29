// components/QNote/RecordingPill.tsx — 폰 머리줄 «● 녹음 중 12:34» (2026-12-08 · Fable 설계 U4)
//   Irene: «다른 메뉴를 가도 모바일은 계속 듣는 거지? 그럼 녹음중이라고 표시가 되어야 해.»
//   녹음 엔진(services/qnoteRecorder)이 미러 모드(폰)에서 녹음 중일 때만 로고 자리에 뜬다 — 누르면 그 노트로.
//   ★ 2026-12-11 (Irene «위에 녹음중 표시가 명확히 나와야 … 자꾸 까먹어. 우측 상단에 … 아니면 좌측 메뉴 큐노트 옆에»):
//     탭의 빨간 점(6px)만으로는 안 보였다 → 탭 모드는 탭바 오른쪽 끝에 같은 알약(TabStripRecordingPill),
//     좌측 메뉴 Q note 옆에는 «● 녹음» 표시(NoteNavRecording). 노트를 새 창에서 녹음해도 본 창에 같이 뜬다
//     (services/recordingPresence — 창끼리 알림). 누르면 녹음하는 탭으로 가거나 그 창을 앞으로 가져온다.
//   ★ 크롬(MainLayout 아래)이라 react-router 훅 금지 — 이동은 ChromeLink·tabStore 로만.
import { useEffect, useState, useSyncExternalStore } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import ChromeLink from '../Tab/ChromeLink';
import { getRecorderState, subscribeRecorder } from '../../services/qnoteRecorder';
import type { RecorderState } from '../../services/qnoteRecorder';
import { useRemoteRecording } from '../../services/recordingPresence';
import type { RemoteRecording } from '../../services/recordingPresence';
import { tabStore } from '../../stores/tabStore';
import { focusPopoutWindow } from '../../utils/pinHost';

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

/** 이 창 또는 같은 브라우저의 다른 창(노트 새 창)에서 녹음 중인 것 — 이 창 것이 먼저 */
export function useAnyRecording(): { local: RecorderState | null; remote: RemoteRecording | null } | null {
  const local = useSyncExternalStore(subscribeRecorder, getRecorderState, getRecorderState);
  const remote = useRemoteRecording();
  return local || remote ? { local, remote: local ? null : remote } : null;
}

function useTick(on: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    setNow(Date.now());
    const iv = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(iv);
  }, [on]);
  return now;
}

export default function RecordingPill() {
  const { t } = useTranslation('qnote');
  const st = useMirrorRecording();
  const now = useTick(!!st);
  if (!st) return null;
  const reconnecting = st.status === 'reconnecting';
  const label = reconnecting ? t('recorderBar.pillReconnecting', '다시 잇는 중') : t('recorderBar.pill', '받아쓰는 중');
  return (
    <Pill to={`/notes/${st.sessionId}`} data-testid="recording-pill" aria-label={`${label} ${fmt(now - st.startedAt)}`} $warn={reconnecting}>
      <Dot aria-hidden $warn={reconnecting} />
      <span>{label}</span>
      <Time>{fmt(now - st.startedAt)}</Time>
    </Pill>
  );
}

/** 탭 모드 — 탭바 오른쪽 끝(뒤로 가기 앞). 이 창의 녹음 탭이면 그 탭으로, 새 창 녹음이면 그 창을 앞으로 */
export function TabStripRecordingPill() {
  const { t } = useTranslation('qnote');
  const any = useAnyRecording();
  const now = useTick(!!any);
  if (!any) return null;
  const rec = any.local ?? any.remote!;
  const reconnecting = rec.status === 'reconnecting';
  const inWindow = !!any.remote;
  const label = reconnecting ? t('recorderBar.pillReconnecting', '다시 잇는 중')
    : inWindow ? t('recorderBar.pillWindow', '새 창에서 받아쓰는 중') : t('recorderBar.pill', '받아쓰는 중');
  const go = () => {
    if (any.remote?.winName) { focusPopoutWindow(any.remote.winName); return; }
    const tid = any.local?.tabId;
    if (tid && tabStore.getSnapshot().tabs.some((x) => x.id === tid)) tabStore.setActive(tid);
    else tabStore.navigateActive(`/notes/${rec.sessionId}`);
  };
  return (
    <StripPill type="button" onClick={go} data-testid="tabstrip-recording" $warn={reconnecting}
      aria-label={`${label} ${fmt(now - rec.startedAt)}`} title={t('recorderBar.pillGo', '받아쓰는 중인 노트로 가기') as string}>
      <Dot aria-hidden $warn={reconnecting} />
      <span>{label}</span>
      <Time>{fmt(now - rec.startedAt)}</Time>
    </StripPill>
  );
}

/** 좌측 메뉴 Q note 옆 «● 녹음» — 접힌 메뉴에서는 아이콘 위 빨간 점 */
export function NoteNavRecording({ collapsed }: { collapsed: boolean }) {
  const { t } = useTranslation('qnote');
  const any = useAnyRecording();
  if (!any) return null;
  const label = t('recorderBar.navChip', '받아쓰기') as string;
  return (
    <NavRec data-testid="nav-note-recording" $collapsed={collapsed} aria-label={t('recorderBar.pill', '받아쓰는 중') as string}>
      <Dot aria-hidden />
      {!collapsed && <span>{label}</span>}
    </NavRec>
  );
}

const StripPill = styled.button<{ $warn?: boolean }>`
  -webkit-tap-highlight-color: transparent; touch-action: manipulation;
  display: inline-flex; align-items: center; gap: 6px; align-self: center; flex-shrink: 0;
  padding: 5px 10px; margin: 0 6px; line-height: 1.35;
  border: none; border-radius: 999px; cursor: pointer; font-family: inherit;
  background: ${(p) => (p.$warn ? '#fef3c7' : '#fee2e2')};
  color: ${(p) => (p.$warn ? '#92400e' : '#b91c1c')};
  font-size: 0.75rem; font-weight: 700; white-space: nowrap;
  &:hover { filter: brightness(0.97); }
  &:focus-visible { outline: 2px solid #fff; outline-offset: 1px; }
`;
const NavRec = styled.span<{ $collapsed: boolean }>`
  margin-left: auto; flex-shrink: 0;
  display: inline-flex; align-items: center; gap: 4px;
  padding: 4px 7px; border-radius: 999px;
  background: #fee2e2; color: #b91c1c;
  font-size: 0.625rem; font-weight: 700; line-height: 1; white-space: nowrap;
  pointer-events: none;
  ${(p) => p.$collapsed && `
    position: absolute; top: 4px; right: 6px; margin-left: 0;
    padding: 0; background: transparent;
  `}
`;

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
