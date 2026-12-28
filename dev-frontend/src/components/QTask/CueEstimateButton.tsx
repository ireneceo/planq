// «Cue 예측» 단추 + «Cue 예측 2시간 [적용]» 칩 — 업무 목록·상세가 같이 쓴다 (docs/CUE_UNIFY_DESIGN.md 5-4 B4 · 2026-12-24).
//   옛: 답을 받자마자 예측 시간을 덮어 저장했다. 지금: 칩으로 보여 주고 [적용] 을 눌러야 onApply 로 저장한다.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../../contexts/AuthContext';
import CueStar from '../Common/CueStar';
import FloatingMenu from '../Common/FloatingMenu';
import { useIsClientHere } from '../../hooks/useWorkspaceCue';
import { useCueButton } from '../../hooks/useCueCost';
import { formatHours } from '../../utils/hours';

export interface CueEstimateTriggerProps {
  onClick: (e: React.MouseEvent) => void;
  disabled: boolean;
  loading: boolean;
  tip: Record<string, string | undefined>;
}
interface Props {
  taskId: number;
  /** 업무의 워크스페이스 — 지금 보는 곳과 다를 수 있다(상세) */
  businessId?: number | null;
  onApply: (hours: number) => void;
  /** 단추 모양은 화면이 정한다(목록 = 작은 별 · 상세 = 글자 단추) */
  children: (p: CueEstimateTriggerProps) => ReactNode;
}

export default function CueEstimateButton({ taskId, businessId, onApply, children }: Props) {
  const { t } = useTranslation('qtask');
  const [loading, setLoading] = useState(false);
  const [got, setGot] = useState<{ hours: number; reason: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const idRef = useRef(taskId);
  idRef.current = taskId;
  const { tip } = useCueButton({ action: 'task_estimate', title: t('estPreview.button') as string });
  const hidden = useIsClientHere(businessId);   // 담당자인 고객에게도 안 보인다(D124 · 서버 403)
  const open = !!got || failed;
  const close = () => { setGot(null); setFailed(false); };
  useEffect(() => { setGot(null); setFailed(false); setLoading(false); }, [taskId]);   // 다른 업무로 옮기면 앞 업무 답을 남기지 않는다

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e: MouseEvent) => { if (!boxRef.current?.contains(e.target as Node)) close(); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey, true);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey, true); };
  }, [open]);

  const run = async () => {
    if (loading) return;
    const asked = taskId;
    setLoading(true); close();
    try {
      const r = await apiFetch(`/api/tasks/${asked}/estimate/ai`, { method: 'POST', headers: { 'Content-Type': 'application/json' } });
      const j = await r.json().catch(() => ({}));
      if (idRef.current !== asked) return;
      const v = Number(j?.data?.value);
      if (!r.ok || !j.success || !Number.isFinite(v)) setFailed(true);
      else setGot({ hours: v, reason: j.data.reason || '' });
    } catch { if (idRef.current === asked) setFailed(true); }
    finally { if (idRef.current === asked) setLoading(false); }
  };

  if (hidden) return null;
  return (
    <>
      {children({ onClick: (e) => { e.stopPropagation(); void run(); }, disabled: loading, loading, tip })}
      {open && (
        <FloatingMenu align="center" onDismiss={close} contentKey={got?.hours}>
          <Chip ref={boxRef} role={failed ? 'alert' : 'status'} data-testid="cue-estimate-chip" onClick={(e) => e.stopPropagation()}>
            {got ? (
              <>
                <Main>{t('estPreview.value', { h: formatHours(got.hours) })}</Main>
                <Apply type="button" data-testid="cue-estimate-apply" onClick={() => { const h = got.hours; close(); onApply(h); }}>{t('estPreview.apply')}</Apply>
                {got.reason && <Reason>{got.reason}</Reason>}
              </>
            ) : <Main>{t('estPreview.failed')}</Main>}
          </Chip>
        </FloatingMenu>
      )}
    </>
  );
}

/** 값 옆 «Cue 예측» 표지 — Cue 가 채운 값(사람이 아직 확정하지 않음). 사람이 적으면 사라진다 */
export function CueEstimateMark() {
  const { t } = useTranslation('qtask');
  return <Mark data-testid="cue-estimate-mark" title={t('detail.meta.aiEstHint') as string}><CueStar size={10} />{t('detail.meta.aiEstShort')}</Mark>;
}
const Mark = styled.span`
  display: inline-flex; align-items: center; gap: 3px; flex-shrink: 0; white-space: nowrap; font-size: 0.6875rem; font-weight: 600; color: #64748B;
  svg { color: #F43F5E; }
`;

const Chip = styled.div`
  position: fixed; z-index: 9000; max-width: min(300px, calc(100vw - 16px)); box-sizing: border-box;
  display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 8px 8px 8px 12px;
  background: #FFFFFF; border: 1px solid #FECDD3; border-radius: 10px; box-shadow: 0 8px 24px rgba(15, 23, 42, 0.12);
`;
const Main = styled.span`font-size: 0.8125rem; font-weight: 600; color: #0F172A;`;
const Reason = styled.span`flex-basis: 100%; font-size: 0.75rem; line-height: 1.45; color: #64748B;`;
const Apply = styled.button`
  height: 32px; padding: 0 12px; border: none; border-radius: 8px; background: #14B8A6; color: #FFFFFF; font-size: 0.8125rem; font-weight: 600; cursor: pointer;
  &:hover { background: #0D9488; } &:focus-visible { outline: 2px solid #0F766E; outline-offset: 2px; }
  @media (max-width: 640px) { height: 44px; padding: 0 16px; }
`;
