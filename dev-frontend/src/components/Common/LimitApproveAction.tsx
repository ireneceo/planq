// 한도에 걸린 AI — «승인하고 이어 쓰기»(대표·관리자) · «대표에게 승인 요청»(멤버). 한도 창과 녹음 화면이 같이 쓴다.
//   Irene 2026-12-23 «이제 ai 사용이 멈춘다 승인하라고 알려야지» · 설계 docs/AI_STOP_NOTICE_DESIGN.md §3
//   보일지 말지는 서버(services/limitApproval)만 정한다. 한 번 눌러 결제되는 길은 없다 — 언제나 금액이 적힌 확인창을 지난다.
import React, { useCallback, useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { approveLimit, fetchLimitApproval, requestLimitApproval, type LimitApproval, type LimitKind } from '../../services/plan';
import { canPurchaseInApp } from '../../utils/purchase';
import { formatDay } from '../../utils/dateFormat';
import ConfirmDialog from './ConfirmDialog';
import { useAddonCopy } from './useAddonCopy';

interface Props {
  businessId: number;
  kind: LimitKind;
  /** 승인이 끝나 한도가 늘어난 뒤 */
  onApproved?: () => void;
  /** 다시 채워지는 날을 여기서도 말할지 — 한도 창은 이미 카드로 말한다 */
  showReset?: boolean;
  /** 확인창 층 — 한도 창(9999) 위에서 물을 때 */
  zIndex?: number;
}

const LimitApproveAction: React.FC<Props> = ({ businessId, kind, onApproved, showReset = false, zIndex }) => {
  const { t } = useTranslation('common');
  const { money, confirmMessage } = useAddonCopy();
  const [st, setSt] = useState<LimitApproval | null>(null);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const load = useCallback(async () => {
    try { const d = await fetchLimitApproval(businessId, kind); setSt(d); return d; } catch { setSt(null); return null; }
  }, [businessId, kind]);
  useEffect(() => { void load(); }, [load]);

  if (!st) return null;
  const web = canPurchaseInApp();
  const resetText = showReset ? t(web ? 'limit.approve.reset' : 'limit.approve.reset_native', { date: formatDay(st.resets_at) }) as string : '';

  const approve = async () => {
    if (!st.quote || busy) return;
    setAsking(false); setBusy(true); setNote(null);
    try {
      await approveLimit(businessId, kind, st.quote);
      window.dispatchEvent(new CustomEvent('planq:plan-changed', { detail: { business_id: businessId } }));
      setNote(t('limit.approve.done') as string);
      onApproved?.();
    } catch (e) {
      const code = e instanceof Error ? e.message : '';
      if (code === 'quote_changed') { const d = await load(); setNote(t('limit.approve.quoteChanged') as string); if (d?.approvable) setAsking(true); }
      else if (code === 'addon_request_in_progress') setNote(t('limit.approve.inProgress') as string);
      else { await load(); setNote(t('limit.approve.failed') as string); }
    } finally { setBusy(false); }
  };
  const ask = async () => {
    if (busy) return;
    setBusy(true); setNote(null);
    try {
      const r = await requestLimitApproval(businessId, kind);
      setNote(t(r.already_today ? 'limit.approve.requestedToday' : 'limit.approve.requested') as string);
    } catch (e) {
      setNote(t(e instanceof Error && e.message === 'not_near_limit' ? 'limit.approve.notNear' : 'limit.approve.failed') as string);
    } finally { setBusy(false); }
  };

  // 앱(구매 금지 표면)에서는 승인·가격·플랜을 말하지 않는다 — 멤버가 대표에게 «알리기» 만 남는다
  const reason = st.blocked_reason === 'platform_ai_down' ? t('limit.approve.platformDown')
    : !web ? ''
      : st.blocked_reason === 'trial' ? t('limit.approve.trial')
        : st.blocked_reason === 'exempt' ? t('limit.approve.exempt') : '';
  return (
    <Wrap data-testid="limit-approve" data-reason={st.blocked_reason || 'ok'}>
      {reason && <Text>{reason as string}</Text>}
      {resetText && <Text>{resetText}</Text>}
      {st.approvable && st.quote && web && (
        <Btn type="button" data-testid="limit-approve-btn" disabled={busy} onClick={() => setAsking(true)}>{t('limit.approve.cta')}</Btn>
      )}
      {st.can_request && (
        <Btn type="button" data-testid="limit-request-btn" disabled={busy} onClick={() => { void ask(); }}>
          {t(web ? 'limit.approve.requestCta' : 'limit.approve.requestCta_native')}
        </Btn>
      )}
      {note && <Text role="status" data-testid="limit-approve-note">{note}</Text>}
      {asking && st.quote && (
        <ConfirmDialog
          isOpen
          zIndex={zIndex}
          title={t(`limit.approve.confirmTitle_${kind}`) as string}
          message={`${confirmMessage({ item: { code: st.addon_code }, quantity: st.quote.quantity, quote: st.quote })} ${t('limit.approve.keepNote')}`}
          confirmText={(st.quote.charge_amount > 0
            ? t('limit.approve.okCharge', { amount: money(st.quote.charge_amount, st.quote.currency) })
            : t('limit.approve.ok')) as string}
          variant="info"
          onConfirm={() => { void approve(); }}
          onClose={() => setAsking(false)}
        />
      )}
    </Wrap>
  );
};

export default LimitApproveAction;

const Wrap = styled.div`display: flex; flex-wrap: wrap; align-items: center; gap: 8px; min-width: 0;`;
const Text = styled.span`font-size: 0.8125rem; line-height: 1.5; min-width: 0;`;
const Btn = styled.button`
  min-height: 36px; padding: 0 14px; border-radius: 8px; border: 1px solid #0d9488;
  background: #0d9488; color: #ffffff; font-size: 0.8125rem; font-weight: 600; cursor: pointer;
  &:hover:not(:disabled) { background: #0f766e; }
  &:disabled { opacity: 0.6; cursor: default; }
`;
