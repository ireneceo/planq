// 한 번 충전(녹음 5시간 · Cue 200회) 확인창 — 쓴 양·속도·권장 수량을 보이고 수량과 금액을 고르게 한다.
//   Irene 2026-12-24 «워크스페이스가 사용하는 양을 알려주고 적절하게 결제하게» · 설계 docs/AI_USAGE_CONTROL_DESIGN.md A(D90)
//   설정 «충전» 카드 · 한도 창 · 녹음 화면 띠 · 알림 메일 링크가 모두 이 창 하나를 연다. 숫자는 서버(usageTopup.quote)만 계산한다.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { approveLimit, fetchLimitApproval, type LimitApproval, type LimitKind, type TopupQuote } from '../../services/plan';
import { formatDay } from '../../utils/dateFormat';
import { Modal, ModalButton } from '../UI/Modal';
import { useTopupCopy } from './useTopupCopy';

interface Props {
  businessId: number;
  kind: LimitKind;
  onClose: () => void;
  /** 충전이 끝나 한도가 늘어난 뒤 — 결과 한 줄을 부른 쪽이 보여 준다 */
  onDone: (message: string) => void;
  zIndex?: number;
}

const TopupDialog: React.FC<Props> = ({ businessId, kind, onClose, onDone, zIndex }) => {
  const { t } = useTranslation('common');
  const { amountOf, packOf, money, blockedText } = useTopupCopy();
  const [st, setSt] = useState<LimitApproval | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const seq = useRef(0);   // 수량을 빨리 바꾸면 늦게 온 옛 금액이 새 금액을 덮지 않게

  const load = useCallback(async (quantity?: number) => {
    const mine = ++seq.current;
    setBusy(true);
    try { const d = await fetchLimitApproval(businessId, kind, quantity); if (mine === seq.current) { setSt(d); setFailed(false); } }
    catch { if (mine === seq.current) setFailed(true); }
    finally { if (mine === seq.current) setBusy(false); }
  }, [businessId, kind]);
  useEffect(() => { void load(); }, [load]);

  const q = st?.approvable ? st.quote : null;
  const setQty = (n: number) => { if (q && n >= 1 && n <= q.max_quantity) { setNote(''); void load(n); } };
  const pay = async () => {
    if (!q || busy) return;
    setBusy(true); setNote('');
    try {
      const r = await approveLimit(businessId, kind, q);
      window.dispatchEvent(new CustomEvent('planq:plan-changed', { detail: { business_id: businessId } }));
      onDone(t('limit.topup.done', { units: amountOf(kind, q.units), amount: money(r.charge_amount, r.currency) }) as string);
    } catch (e) {
      const code = e instanceof Error ? e.message : '';
      await load(q.quantity);
      setNote(t(code === 'quote_changed' ? 'limit.approve.quoteChanged' : code === 'addon_request_in_progress' ? 'limit.approve.inProgress' : 'limit.approve.failed') as string);
    } finally { setBusy(false); }
  };

  const advice = (x: TopupQuote) => {
    const u = x.usage;
    const vars = { short: amountOf(kind, u.short), pack: packOf(kind, x.pack_units), n: x.recommended.packs, amount: money(x.recommended.amount, x.currency) };
    if (u.short > 0) return t('limit.topup.short', vars);
    if (u.limit != null && u.used >= u.limit) return t('limit.topup.reached', vars);
    return t(u.early ? 'limit.topup.early' : 'limit.topup.enough', vars);
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      zIndex={zIndex}
      maxWidth="480px"
      title={t(`limit.topup.title_${kind}`) as string}
      footer={(
        <>
          <ModalButton variant="secondary" onClick={onClose}>{t(q ? 'button.cancel' : 'limit.close')}</ModalButton>
          {q && <ModalButton variant="primary" disabled={busy} data-testid="topup-pay" onClick={() => { void pay(); }}>{t('limit.topup.pay', { amount: money(q.charge_amount, q.currency) })}</ModalButton>}
        </>
      )}
    >
      <Body data-testid="topup-dialog" data-reason={st?.blocked_reason || (q ? 'ok' : '')}>
        {!st && !failed && <Line>{t('limit.topup.loading')}</Line>}
        {failed && !q && <Line role="alert">{t('limit.approve.failed')}</Line>}
        {st && !q && <Line role="status" data-testid="topup-blocked">{blockedText(st.blocked_reason)}</Line>}
        {q && (
          <>
            <Used data-testid="topup-used">{t('limit.topup.used', { used: amountOf(kind, q.usage.used), perDay: amountOf(kind, q.usage.per_day) })}</Used>
            <Line data-testid="topup-advice">{advice(q)}</Line>
            <QtyRow>
              <QtyLabel>{packOf(kind, q.pack_units)} · {money(q.unit_price, q.currency)}</QtyLabel>
              <Stepper role="group" aria-label={t('limit.topup.qty') as string}>
                <StepBtn type="button" aria-label={t('limit.topup.less') as string} data-testid="topup-less" disabled={busy || q.quantity <= 1} onClick={() => setQty(q.quantity - 1)}>−</StepBtn>
                <StepNum aria-live="polite" data-testid="topup-qty">{q.quantity}</StepNum>
                <StepBtn type="button" aria-label={t('limit.topup.more') as string} data-testid="topup-more" disabled={busy || q.quantity >= q.max_quantity} onClick={() => setQty(q.quantity + 1)}>+</StepBtn>
              </Stepper>
            </QtyRow>
            <Line data-testid="topup-until">{t('limit.topup.until', { date: formatDay(q.last_day) })}</Line>
            <Small>{t(q.currency === 'KRW' ? 'limit.topup.payNote' : 'limit.topup.payNoteCard')} {t('limit.topup.max', { n: q.max_quantity })}</Small>
            {q.often && <Small data-testid="topup-often">{t('limit.topup.often')}</Small>}
          </>
        )}
        {note && <Note role="status" data-testid="topup-note">{note}</Note>}
      </Body>
    </Modal>
  );
};

export default TopupDialog;

const Body = styled.div`display: flex; flex-direction: column; gap: 12px; color: #334155;`;
const Used = styled.div`font-size: 0.9375rem; font-weight: 700; color: #0f172a; line-height: 1.5;`;
const Line = styled.div`font-size: 0.875rem; line-height: 1.6;`;
const Small = styled.div`font-size: 0.75rem; line-height: 1.6; color: #64748b;`;
const Note = styled.div`font-size: 0.8125rem; line-height: 1.5; color: #92400e;`;
const QtyRow = styled.div`
  display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;
  padding: 12px 14px; border: 1px solid #ccfbf1; border-radius: 10px; background: #f0fdfa;
`;
const QtyLabel = styled.div`font-size: 0.875rem; font-weight: 600; color: #0f172a;`;
const Stepper = styled.div`display: flex; align-items: center; gap: 4px;`;
const StepNum = styled.span`min-width: 32px; text-align: center; font-size: 1rem; font-weight: 700; color: #0f172a; font-variant-numeric: tabular-nums;`;
const StepBtn = styled.button`
  width: 36px; height: 36px; border: 1px solid #14b8a6; border-radius: 8px; background: #ffffff; color: #0f766e;
  font-size: 1.125rem; font-weight: 600; cursor: pointer;
  &:hover:not(:disabled) { background: #f0fdfa; }
  &:disabled { border-color: #e2e8f0; color: #cbd5e1; cursor: default; }
  @media (max-width: 640px) { width: 44px; height: 44px; }
`;
