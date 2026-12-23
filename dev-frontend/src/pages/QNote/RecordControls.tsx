// pages/QNote/RecordControls.tsx — 노트 머리줄의 녹음 버튼 · «시작 못 함» 줄 · «녹음 준비 중» 알림 (2026-12-23)
//   Irene: «녹음버튼도 바로 녹음시작하지 않으니 혼란 … 마이크 누르려는데 작고 눌러도 바로 반응 안해서 또 눌렀더니 꺼졌어»
//   - 누르는 즉시 «시작하는 중…» 으로 바뀌고 다시 눌리지 않는다(여는 중 중복은 엔진 services/qnoteRecorder 도 막는다).
//   - 켜진 직후에는 [중지]·[종료] 가 같은 자리에 나온다 → 늦게 온 두 번째 누름이 녹음을 끄지 않게 잠깐 받아넘긴다.
//   - 폰(≤640px)은 높이 44px 에 글자까지 보인다. 넓은 화면은 종전 그대로(3컬럼이라 1100px 이하에서 글자를 접는다).
import styled, { css, keyframes } from 'styled-components';
import { useTranslation } from 'react-i18next';
import { MicIcon, StopIcon, PowerIcon, CloseIcon } from '../../components/Common/Icons';
import { getRecorderState } from '../../services/qnoteRecorder';

/** 녹음이 켜지고 이 시간 안의 [중지] 는 «늦은 두 번째 누름» 으로 본다 */
const LATE_TAP_MS = 800;

export default function RecordControls({ phase, starting, lockedByOther, onStart, onPause, onEnd }: {
  phase: string;
  starting: boolean;
  /** 다른 기기가 녹음 중이면 시작·이어하기·종료를 숨긴다 — 입구는 RecorderLockBar [이 기기로 옮겨 녹음] 하나(확인창 뒤).
   *  옛날엔 disabled 만 걸어 켜진 색 그대로 보였고, 종료는 남의 녹음을 끝난 노트로 바꿔 버렸다 (2026-12-10) */
  lockedByOther: boolean;
  onStart: () => void;
  onPause: () => void;
  onEnd: () => void;
}) {
  const { t } = useTranslation('qnote');
  const startLabel = (starting ? t('page.controls.starting') : phase === 'paused' ? t('page.controls.resume') : t('page.controls.startRecording')) as string;
  // [시작] 이 있던 자리에는 폭에 따라 [중지] 도 [종료] 도 온다 — 둘 다 받아넘긴다(태블릿 시험에서 [종료] 가 눌려 회의가 끝났다)
  const notLateTap = (run: () => void) => () => {
    const at = phase === 'recording' ? getRecorderState()?.startedAt : null;
    if (at && Date.now() - at < LATE_TAP_MS) return;
    run();
  };
  return (
    <>
      {(phase === 'prepared' || phase === 'paused') && !lockedByOther && (
        <PrimaryBtn type="button" data-testid="qnote-record-start" onClick={onStart} disabled={starting} aria-busy={starting} title={startLabel} aria-label={startLabel}>
          {starting ? <Spinner aria-hidden="true" /> : <MicIcon size={14} />}
          <BtnLabel>{startLabel}</BtnLabel>
        </PrimaryBtn>
      )}
      {phase === 'recording' && (
        <>
          {/* «녹음 중» 글자는 제목 옆 상태 칩이 이미 말한다 — 여기는 깜빡이는 점만 */}
          <RecordingIndicator title={t('page.controls.recordingNow')} aria-label={t('page.controls.recordingNow')}>
            <RecordDot />
          </RecordingIndicator>
          <PauseBtn type="button" data-testid="qnote-record-pause" onClick={notLateTap(onPause)} title={t('page.controls.pause')} aria-label={t('page.controls.pause')}>
            <StopIcon size={14} />
            <BtnLabel>{t('page.controls.pause')}</BtnLabel>
          </PauseBtn>
        </>
      )}
      {(phase === 'recording' || (phase === 'paused' && !lockedByOther)) && (
        <HeaderIconBtn type="button" $danger data-testid="qnote-end" onClick={notLateTap(onEnd)} title={t('page.controls.endMeeting')} aria-label={t('page.controls.endMeeting')}>
          <PowerIcon size={16} />
        </HeaderIconBtn>
      )}
    </>
  );
}

/** 녹음을 못 켰다 — 까닭 한 줄 + 크게 누르는 버튼. 노트는 그대로 남아 있다 */
export function RecordStartFailedBar({ text, resume, starting, onStart }: { text: string; resume: boolean; starting: boolean; onStart: () => void }) {
  const { t } = useTranslation('qnote');
  return (
    <FailBar role="alert" data-testid="qnote-start-failed">
      <span>{text}</span>
      <FailBtn type="button" onClick={onStart} disabled={starting} data-testid="qnote-start-retry">
        <MicIcon size={16} />
        {resume ? t('page.controls.resume') : t('page.controls.startRecording')}
      </FailBtn>
    </FailBar>
  );
}

/** 노트를 만들고 자료를 올리는 동안 — 창이 닫힌 뒤 아무 표시가 없던 자리. 실패하면 같은 자리에서 까닭을 말한다 */
export function RecordPreparing({ error, record, onClose }: { error: string | null; record: boolean; onClose: () => void }) {
  const { t } = useTranslation('qnote');
  return (
    <Toast role={error ? 'alert' : 'status'} $error={!!error} data-testid="qnote-record-preparing">
      {!error && <Spinner aria-hidden="true" />}
      <span>{error || (record ? t('page.start.preparing') : t('page.start.creating'))}</span>
      {error && <ToastClose type="button" onClick={onClose} aria-label={t('page.start.close') as string}><CloseIcon size={14} /></ToastClose>}
    </Toast>
  );
}

// ── styled ──
const PHONE = '@media (max-width: 640px)';
const spin = keyframes`to { transform: rotate(360deg); }`;
const Spinner = styled.span`
  flex-shrink: 0; width: 14px; height: 14px; border-radius: 50%;
  border: 2px solid currentColor; border-right-color: transparent;
  animation: ${spin} 0.8s linear infinite;
`;

const BtnLabel = styled.span`
  /* ★ 2026-09-07 — 접히는 폭을 768 → 1100 으로 올렸다. Irene: "버튼들 아이콘으로만 써서
     공간확보하던지 아래에 배치해야 하는지 판단해서 제목 잘리지 않게 보완해줘."
     3컬럼 레이아웃이라 이 패널은 1440px 화면에서도 실폭 600~700px 이다 —
     라벨 3개(재개·일시정지·종료)가 200px 넘게 먹어 제목 칸을 짜부라뜨린다.
     아이콘에는 title·aria-label 이 그대로 붙어 있어 뜻은 사라지지 않는다.
     폰(≤640)은 머리줄이 2행이라 제목 폭을 뺏지 않는다 — 글자를 보인다(2026-12-23). */
  @media (min-width: 641px) and (max-width: 1100px) { display: none; }
`;

const recordBtn = css`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 36px;
  border-radius: 8px;
  font-size: 0.8125rem;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
  @media (min-width: 641px) and (max-width: 768px) { width: 36px; padding: 0; gap: 0; }
  ${PHONE} { height: 44px; padding: 0 16px; font-size: 0.875rem; touch-action: manipulation; }
`;
const PrimaryBtn = styled.button`
  padding: 0 18px;
  background: #14b8a6;
  color: #ffffff;
  border: none;
  &:hover:not(:disabled) { background: #0d9488; }
  &:disabled { background: #0d9488; cursor: progress; }
  ${recordBtn}
`;
const PauseBtn = styled.button`
  padding: 0 16px;
  background: #ffffff;
  color: #0d9488;
  border: 1px solid #e2e8f0;
  &:hover { background: #f0fdfa; border-color: #14b8a6; }
  ${recordBtn}
`;
const RecordingIndicator = styled.div`
  /* 2026-10-04 — 점만. «녹음 중» 글자는 제목 옆 상태 칩이 말한다(제목 자리를 돌려준다) */
  display: inline-flex; align-items: center; justify-content: center;
  width: 20px; height: 32px; flex-shrink: 0;
`;
const pulse = keyframes`
  0%, 100% { opacity: 1; transform: scale(1); }
  50% { opacity: 0.4; transform: scale(0.85); }
`;
const RecordDot = styled.span`
  width: 8px; height: 8px; border-radius: 50%; background: #0d9488;
  animation: ${pulse} 1.6s ease-in-out infinite;
`;
export const IconBtn = styled.button<{ $primary?: boolean; $danger?: boolean }>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  padding: 0;
  background: ${(p) => p.$primary ? '#14b8a6' : '#ffffff'};
  color: ${(p) => p.$primary ? '#ffffff' : p.$danger ? '#9f1239' : '#475569'};
  border: 1px solid ${(p) => p.$primary ? 'transparent' : p.$danger ? '#fecdd3' : '#e2e8f0'};
  border-radius: 8px;
  cursor: pointer;
  &:hover {
    background: ${(p) => p.$primary ? '#0d9488' : p.$danger ? '#fff1f2' : '#f0fdfa'};
    border-color: ${(p) => p.$primary ? 'transparent' : p.$danger ? '#f43f5e' : '#14b8a6'};
    color: ${(p) => p.$primary ? '#ffffff' : p.$danger ? '#9f1239' : '#0d9488'};
  }
`;

// 녹음 화면 머리줄의 아이콘 버튼 — 같은 줄의 글자 버튼과 높이를 맞춘다(한 줄 안 컨트롤은 같은 높이 · 넓은 화면 36 / 폰 44)
export const HeaderIconBtn = styled(IconBtn)`
  width: 36px;
  height: 36px;
  flex-shrink: 0;
  ${PHONE} { width: 44px; height: 44px; }
`;

const FailBar = styled.div`
  display: flex; align-items: center; gap: 12px; flex-wrap: wrap;
  margin: 12px 32px 0; padding: 12px 14px;
  background: #fff1f2; color: #9f1239; border: 1px solid #fecdd3; border-radius: 8px;
  font-size: 0.8125rem; line-height: 1.5;
  > span { flex: 1 1 220px; min-width: 0; }
  ${PHONE} { margin: 12px 12px 0; }
`;
const FailBtn = styled.button`
  display: inline-flex; align-items: center; justify-content: center; gap: 8px;
  height: 48px; padding: 0 22px;
  background: #14b8a6; color: #ffffff; border: none; border-radius: 10px;
  font-size: 0.9375rem; font-weight: 700; cursor: pointer; white-space: nowrap;
  &:hover:not(:disabled) { background: #0d9488; }
  &:disabled { opacity: 0.6; cursor: progress; }
  ${PHONE} { width: 100%; }
`;
const Toast = styled.div<{ $error: boolean }>`
  position: fixed; z-index: 1050;
  top: calc(var(--pq-popup-top, 0px) + 72px); left: 50%; transform: translateX(-50%);
  display: inline-flex; align-items: center; gap: 10px;
  max-width: calc(100vw - 32px); padding: 12px 18px; border-radius: 12px;
  background: ${(p) => (p.$error ? '#fff1f2' : '#0f766e')};
  color: ${(p) => (p.$error ? '#9f1239' : '#ffffff')};
  border: 1px solid ${(p) => (p.$error ? '#fecdd3' : '#0f766e')};
  box-shadow: 0 8px 24px rgba(15, 23, 42, 0.18);
  font-size: 0.875rem; font-weight: 600;
`;
const ToastClose = styled.button`
  display: inline-flex; align-items: center; justify-content: center;
  width: 32px; height: 32px; margin: -6px -8px -6px 0;
  background: transparent; border: none; border-radius: 6px; color: inherit; cursor: pointer;
`;
