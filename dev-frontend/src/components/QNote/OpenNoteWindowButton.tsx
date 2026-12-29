// OpenNoteWindowButton — 노트를 새 창으로 (2026-12-11 · Irene «새창으로 열기 기능 … 열어두고 다른 곳 가는 건 본체 앱을 쓰게»)
//   노트 머리줄 아이콘 버튼. 여는 규칙(자리·계단·이미 열린 창 재사용)은 utils/pinHost.openPopout 한 곳.
//   ★ 같은 노트 창이 이미 열려 있으면 **다시 불러오지 않고 앞으로만** 가져온다 — 다시 불러오면 그 창 녹음이 끊긴다.
//   ★ 폰·앱 안은 창이 없다 — 렌더하지 않는다(OpenTaskPopoutButton 과 같은 판단).
//   이 창에서 녹음 중이면 확인창으로 알린다: 녹음은 창 사이로 옮겨지지 않고, 새 창의 [이 창으로 옮겨 녹음] 으로 넘긴다.
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { openPopout, focusPopoutWindow, isPopoutOpen } from '../../utils/pinHost';
import { canOpenSeparateWindow } from '../../utils/popout';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { getRecorderState } from '../../services/qnoteRecorder';
import ConfirmDialog from '../Common/ConfirmDialog';

export const noteWindowName = (sid: number) => `pq-qnote-${sid}`;
const NOTE_WINDOW_SIZE = { width: 760, height: 860 };

export function openNoteWindow(sessionId: number) {
  const name = noteWindowName(sessionId);
  // 이미 열린 창이면 앞으로만(주소를 다시 넣으면 새로 불러와 녹음이 끊긴다).
  //   ★ window.open('', name) 으로 먼저 떠보지 않는다 — 창이 없으면 빈 창이 하나 생기고, 클릭 한 번의 팝업 허용을 써 버려 진짜 창이 막힌다.
  if (isPopoutOpen(name)) { focusPopoutWindow(name); return; }
  openPopout('qnote', { url: `/note-popout/${sessionId}`, name, size: NOTE_WINDOW_SIZE });
}

const OpenNoteWindowButton: React.FC<{ sessionId: number; as: React.ElementType }> = ({ sessionId, as: Btn }) => {
  const { t } = useTranslation('qnote');
  const isPhone = useMediaQuery('(max-width: 768px)');
  const [ask, setAsk] = useState(false);
  if (isPhone || !canOpenSeparateWindow()) return null;
  const label = t('window.open', '새 창으로 열기') as string;
  const onClick = () => {
    if (getRecorderState()?.sessionId === sessionId) { setAsk(true); return; }
    openNoteWindow(sessionId);
  };
  return (
    <>
      <Btn type="button" data-testid="qnote-open-window" onClick={onClick} title={label} aria-label={label}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /><polyline points="15 3 21 3 21 9" /><line x1="10" y1="14" x2="21" y2="3" />
        </svg>
      </Btn>
      <ConfirmDialog
        isOpen={ask}
        onClose={() => setAsk(false)}
        onConfirm={() => { setAsk(false); openNoteWindow(sessionId); }}
        title={t('window.recordingTitle', '새 창으로 열까요?') as string}
        message={t('window.recordingMessage', '받아쓰기는 지금 이 창에서 계속돼요. 새 창에서 받아쓰려면 새 창의 [이 창으로 옮겨 받아쓰기] 를 누르세요 — 이 창 받아쓰기는 그때 멈춰요.') as string}
        confirmText={t('window.open', '새 창으로 열기') as string}
      />
    </>
  );
};

export default OpenNoteWindowButton;
