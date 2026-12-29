// pages/QNote/RecorderLockBar.tsx — «다른 기기에서 녹음 중» 배너 한 곳 (2026-12-08 · Fable 설계 A-4·A-5)
//   Irene: «데스크탑에서도 모바일에서 녹음중이 뜨고 텍스트 저장되는 건 실시간 보여줄 수 없어?» ·
//          «누른 곳에서 제대로 작동하게 하고 가능하면 한쪽은 보여주기만 하면 되는 거 아냐?»
//   - 어느 기기에서 · 언제부터 녹음 중인지 + 실시간으로 받아쓰기를 받는 중인지(보는 기기).
//   - [이 기기로 옮겨 녹음] — 확인창 뒤 이 기기 마이크 → 잠금 넘겨받기 → 그 기기 연결은 서버가 닫는다(겹쳐 녹음 없음).
//   안내는 이 배너 한 곳만(오류 줄에 같은 문장을 또 띄우지 않는다 — Irene «안내도 두번씩»).
import { useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import ConfirmDialog from '../../components/Common/ConfirmDialog';
import type { RecorderLockInfo } from '../../services/qnote';

function elapsed(startedAt: string | null | undefined, now: number): string | null {
  if (!startedAt) return null;
  const t = Date.parse(startedAt.includes('T') || startedAt.endsWith('Z') ? startedAt : `${startedAt.replace(' ', 'T')}Z`);
  if (Number.isNaN(t)) return null;
  const sec = Math.max(0, Math.floor((now - t) / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  const h = Math.floor(m / 60);
  return h > 0 ? `${h}:${String(m % 60).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}

export default function RecorderLockBar({ lock, watching, onTakeover }: {
  lock: RecorderLockInfo;
  watching: boolean;
  onTakeover: () => void;
}) {
  const { t } = useTranslation('qnote');
  const [now, setNow] = useState(() => Date.now());
  const [ask, setAsk] = useState(false);
  useEffect(() => {
    const iv = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(iv);
  }, []);

  const kind = lock.same_device ? 'sameDevice' : (lock.device_kind || 'unknown');
  const where = t(`recorderDevice.${kind}`, { defaultValue: t('recorderDevice.unknown', '다른 기기') as string }) as string;
  const platform = !lock.same_device && lock.platform && lock.platform !== 'web'
    ? t(`recorderDevice.platform.${lock.platform}`, { defaultValue: '' }) as string
    : '';
  const label = platform ? `${where}(${platform})` : where;
  const time = elapsed(lock.started_at, now);

  return (
    <Bar role="status" data-testid="qnote-recorder-lockbar">
      <Dot aria-hidden />
      <Text>
        <strong>{t('recorderBar.recordingOn', { defaultValue: '{{where}}에서 받아쓰는 중', where: label }) as string}</strong>
        {time && <Time>{time}</Time>}
        <Sub>
          {watching
            ? t('recorderBar.watching', '받아쓰기가 이 화면에도 실시간으로 보여요.')
            : t('recorderBar.notWatching', '같은 노트는 한 곳에서만 받아쓸 수 있어요.')}
        </Sub>
      </Text>
      <TakeBtn type="button" onClick={() => setAsk(true)} data-testid="qnote-recorder-takeover">
        {/* 같은 기기(본 창 ↔ 노트 새 창)면 «이 창으로» — 2026-12-11 새 창 열기 */}
        {lock.same_device ? t('recorderBar.takeoverHere', '이 창으로 옮겨 받아쓰기') : t('recorderBar.takeover', '이 기기로 옮겨 받아쓰기')}
      </TakeBtn>
      <ConfirmDialog
        isOpen={ask}
        onClose={() => setAsk(false)}
        onConfirm={() => { setAsk(false); onTakeover(); }}
        variant="warning"
        title={t('recorderBar.takeoverTitle', '이 기기로 옮겨 받아쓸까요?') as string}
        message={t('recorderBar.takeoverMessage', { defaultValue: '{{where}}의 받아쓰기를 멈추고 이 기기에서 이어서 받아써요. 옮기는 1~2초 동안은 받아쓰지 못해요.', where: label }) as string}
        confirmText={t('recorderBar.takeoverConfirm', '옮겨서 받아쓰기') as string}
      />
    </Bar>
  );
}

const Bar = styled.div`
  margin: 12px 32px 0;
  padding: 10px 14px;
  background: #fef3c7;
  color: #92400e;
  border: 1px solid #fde68a;
  border-radius: 8px;
  font-size: 0.8125rem;
  display: flex;
  align-items: center;
  gap: 10px;
  @media (max-width: 640px) {
    margin: 10px 12px 0;
    flex-wrap: wrap;
  }
`;
const Dot = styled.span`
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #dc2626;
  flex-shrink: 0;
  animation: pqRecBlink 1.4s ease-in-out infinite;
  @keyframes pqRecBlink { 50% { opacity: 0.35; } }
`;
const Text = styled.div`
  flex: 1;
  min-width: 0;
  line-height: 1.45;
`;
const Time = styled.span`
  margin-left: 8px;
  font-variant-numeric: tabular-nums;
`;
const Sub = styled.div`
  font-size: 0.75rem;
  color: #a16207;
`;
const TakeBtn = styled.button`
  flex-shrink: 0;
  height: 36px;
  padding: 0 12px;
  border-radius: 8px;
  border: 1px solid #fcd34d;
  background: #fff;
  color: #92400e;
  font-size: 0.8125rem;
  font-weight: 600;
  cursor: pointer;
  &:hover { background: #fffbeb; }
  @media (max-width: 640px) {
    width: 100%;
    height: 40px;
  }
`;
