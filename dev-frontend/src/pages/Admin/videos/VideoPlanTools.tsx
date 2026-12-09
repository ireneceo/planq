// 영상 공방 > 계획표 머리 — [+ 요청] · [전 기능 영상 계획 넣기](기능 목록 정본 = 서버 featureCatalog, 없는 것만 추가 · 멱등).
//   설계 docs/DEMO_VIDEO_DESIGN.md §21.1.
import { useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import ConfirmDialog from '../../../components/Common/ConfirmDialog';
import { VIDEO_API, videoCall, jsonInit } from './videoApi';
import { PrimaryBtn, SecondaryBtn } from './videoForm';

interface Preview { to_add: number; existing: number; missing_scenes: string[] }
interface Props { onNew: () => void; onChanged: () => void; onError: (code: string) => void }

export default function VideoPlanTools({ onNew, onChanged, onError }: Props) {
  const { t } = useTranslation('admin');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<number | null>(null);

  const ask = async () => {
    if (busy) return;
    setBusy(true);
    try { setPreview(await videoCall<Preview>(`${VIDEO_API}/projects/plan-features?dry=1`, jsonInit('POST', {}))); } catch (e) { onError((e as Error).message); } finally { setBusy(false); }
  };
  const run = async () => {
    setPreview(null); setBusy(true);
    try {
      const r = await videoCall<{ added: number }>(`${VIDEO_API}/projects/plan-features`, jsonInit('POST', {}));
      setDone(r.added); onChanged();
    } catch (e) { onError((e as Error).message); } finally { setBusy(false); }
  };

  return (
    <Bar>
      <PrimaryBtn type="button" onClick={onNew} data-testid="video-new">{t('video.new')}</PrimaryBtn>
      <SecondaryBtn type="button" onClick={() => { void ask(); }} disabled={busy} data-testid="video-plan-features">{t('video.planFeatures.button')}</SecondaryBtn>
      {done != null && <Done>{t('video.planFeatures.done', { n: done })}</Done>}
      <ConfirmDialog isOpen={!!preview} onClose={() => setPreview(null)} onConfirm={() => { void run(); }}
        title={t('video.planFeatures.title')}
        message={preview ? [
          t('video.planFeatures.msg', { add: preview.to_add, existing: preview.existing }),
          preview.missing_scenes.length ? t('video.planFeatures.missing', { list: preview.missing_scenes.join(', ') }) : '',
          preview.to_add > 0 ? t('video.planFeatures.next') : '',
        ].filter(Boolean).join('\n\n') : ''}
        confirmText={t('video.planFeatures.confirm', { n: preview?.to_add || 0 }) as string} variant="info" />
    </Bar>
  );
}

const Bar = styled.div`display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 12px;`;
const Done = styled.span`font-size: 0.8125rem; color: #0F766E;`;
