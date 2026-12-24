// 한도에 걸린 AI — «승인하고 이어 쓰기»(대표·관리자) · «대표에게 승인 요청»(멤버). 한도 창과 녹음 화면이 같이 쓴다.
//   Irene 2026-12-23 «이제 ai 사용이 멈춘다 승인하라고 알려야지» · 설계 docs/AI_STOP_NOTICE_DESIGN.md §3
//   보일지 말지는 서버(services/limitApproval)만 정한다. 한 번 눌러 결제되는 길은 없다 — 언제나 쓴 양·수량·금액이 적힌 충전 창(TopupDialog)을 지난다.
import React, { useCallback, useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { fetchLimitApproval, requestLimitApproval, type LimitApproval, type LimitKind } from '../../services/plan';
import { canPurchaseInApp } from '../../utils/purchase';
import { formatDay } from '../../utils/dateFormat';
import TopupDialog from './TopupDialog';
import { useTopupCopy } from './useTopupCopy';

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
  const { blockedText } = useTopupCopy();
  const [st, setSt] = useState<LimitApproval | null>(null);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [done, setDone] = useState(false);   // 방금 충전했다 — 결과 한 줄만 남긴다(«미결제 충전이 있어요» 를 겹쳐 말하지 않게)

  const load = useCallback(async () => {
    try { setSt(await fetchLimitApproval(businessId, kind)); } catch { setSt(null); }
  }, [businessId, kind]);
  useEffect(() => { void load(); }, [load]);

  if (!st) return null;
  const web = canPurchaseInApp();
  const resetText = showReset ? t(web ? 'limit.approve.reset' : 'limit.approve.reset_native', { date: formatDay(st.resets_at) }) as string : '';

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
    : web && ['trial', 'exempt', 'topup_unpaid', 'topup_month_limit'].includes(st.blocked_reason || '') ? blockedText(st.blocked_reason) : '';
  if (done) return <Wrap data-testid="limit-approve" data-reason="done"><Text role="status" data-testid="limit-approve-note">{note}</Text></Wrap>;
  return (
    <Wrap data-testid="limit-approve" data-reason={st.blocked_reason || 'ok'}>
      {reason && <Text>{reason as string}</Text>}
      {resetText && <Text>{resetText}</Text>}
      {st.approvable && st.quote && web && (
        <Btn type="button" data-testid="limit-approve-btn" onClick={() => { setNote(null); setAsking(true); }}>{t('limit.approve.cta')}</Btn>
      )}
      {st.can_request && (
        <Btn type="button" data-testid="limit-request-btn" disabled={busy} onClick={() => { void ask(); }}>
          {t(web ? 'limit.approve.requestCta' : 'limit.approve.requestCta_native')}
        </Btn>
      )}
      {note && <Text role="status" data-testid="limit-approve-note">{note}</Text>}
      {asking && (
        <TopupDialog
          businessId={businessId}
          kind={kind}
          zIndex={zIndex}
          onClose={() => { setAsking(false); void load(); }}
          onDone={(msg) => { setAsking(false); setNote(msg); setDone(true); onApproved?.(); }}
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
