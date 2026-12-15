// PlanQ 안내방 머리 띠의 [기능 안내 끄기]/[다시 받기] (2026-12-11, docs/GUIDE_ROOM_FEATURE_TOUR_DESIGN.md).
//   Cue 가 먼저 거는 말(첫 말 걸기·메뉴 팁 — 방당 하루 1줄)을 방 단위로 끄고 켠다. 서버 POST /api/support-room/tour(감사 support.tour_off/on).
//   상태는 GET /api/support-room 의 tour_off 가 정본 — 다른 참여자가 바꾼 것은 방을 다시 열 때 따라온다.
// autosave-exempt: 누르는 순간 서버에 반영되는 액션 버튼(입력란 아님) — 실패하면 원래 값으로 되돌린다
import { useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../../contexts/AuthContext';

export default function SupportTourToggle({ businessId }: { businessId: number }) {
  const { t } = useTranslation('qtalk');
  const [off, setOff] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    apiFetch(`/api/support-room?business_id=${businessId}`).then((r) => r.json())
      .then((j) => { if (alive && j?.success) setOff(!!j.data?.tour_off); }).catch(() => {});
    return () => { alive = false; };
  }, [businessId]);

  if (off === null) return null;
  const flip = async () => {
    if (busy) return;
    const next = !off;
    setBusy(true); setOff(next);
    try {
      const r = await apiFetch('/api/support-room/tour', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ business_id: businessId, off: next }) });
      const j = await r.json();
      if (!j?.success) setOff(!next);
    } catch { setOff(!next); } finally { setBusy(false); }
  };
  return (
    <Btn type="button" data-testid="chat-support-tour-toggle" aria-pressed={off} disabled={busy} onClick={() => void flip()}
      title={t('supportRoom.tourHint', 'Cue 가 새로 온 분께 하루 한 번까지 기능을 알려 드려요 — 끄면 나에게만 적용돼요') as string}>
      {off ? t('supportRoom.tourOn', '기능 안내 다시 받기') : t('supportRoom.tourOff', '기능 안내 끄기')}
    </Btn>
  );
}

const Btn = styled.button`
  height: 32px; padding: 0 12px; flex-shrink: 0;
  background: #FFFFFF; color: #475569; border: 1px solid #CBD5E1; border-radius: 12px;
  font-size: 0.6875rem; font-weight: 600; cursor: pointer; white-space: nowrap;
  &:hover:not(:disabled) { border-color: #14B8A6; color: #0F766E; }
  &:disabled { opacity: 0.6; cursor: default; }
`;
