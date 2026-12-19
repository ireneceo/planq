// 메신저 업무 알림 — 이 워크스페이스에서 쓸지(선택 기능 · 기본 꺼짐 · 대표만 켬) · 이 달 포함량·크레딧 · 이 달 발송 수(대표)
//   설계 docs/messenger-integration/STEP1_CREDITS_DESIGN.md §3-1·8·12 — 서버 GET/PUT /api/messenger/workspace/:biz 하나만 읽는다(숫자를 화면이 계산하지 않는다).
//   ★ 기능은 모두에게 보인다(존재를 알게 — Irene 정책 2). 켜기는 비용이 생기는 동의라 ConfirmDialog 1회, 끄기는 바로.
import React, { useCallback, useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../../contexts/AuthContext';
import ConfirmDialog from '../../components/Common/ConfirmDialog';
import { Switch, SwitchKnob } from '../../components/Common/switchShell';
import { onSocket } from '../../services/socket';
import { useVisibilityRefresh } from '../../hooks/useVisibilityRefresh';
import { useTimeFormat } from '../../hooks/useTimeFormat';
import MessengerTopup, { type TopupView } from './MessengerTopup';

type Ch = 'kakao' | 'whatsapp';
interface WsView {
  enabled: boolean;
  is_owner: boolean;
  paid: boolean;
  blocked_reason: string | null;
  credits: { period: string; included_total: number; included_remaining: number; paid_remaining: number; paid_expires_at: string | null; remaining: number };
  tier_credits: Record<string, number>;
  my_numbers: Partial<Record<Ch, { supported: boolean; credits_per_alert?: number; country?: string }>>;
  topup?: TopupView;   // 대표에게만 — 충전 묶음·열린 주문(S2)
  month?: { sent: number; credits: number; by_channel: Partial<Record<Ch, number>>; members: Array<{ user_id: number; name: string | null; sent: number; credits: number }> };
}

const MessengerWorkspaceCard: React.FC<{ businessId: number }> = ({ businessId }) => {
  const { t, i18n } = useTranslation('settings');
  const [v, setV] = useState<WsView | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [askOn, setAskOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const { formatDate } = useTimeFormat();

  const load = useCallback(async () => {
    try {
      const r = await apiFetch(`/api/messenger/workspace/${businessId}`);
      const j = await r.json();
      if (!j.success) throw new Error(j.message || 'load_failed');
      setV(j.data as WsView); setErr(null);
    } catch (e) { setErr((e as Error).message); }
  }, [businessId]);
  useEffect(() => { void load(); }, [load]);
  useVisibilityRefresh(load);
  useEffect(() => onSocket('messenger:workspace', (p: { business_id?: number }) => { if (!p || p.business_id === businessId) void load(); }), [load, businessId]);

  // autosave-exempt: 켜기는 비용 동의 게이트(확인 창) — 누르는 것 자체가 결과다
  const save = async (enabled: boolean) => {
    setBusy(true);
    try {
      const r = await apiFetch(`/api/messenger/workspace/${businessId}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled }) });
      const j = await r.json();
      if (!j.success) { setErr(t(`notifications.messenger.ws.err.${j.message}`, { defaultValue: t('notifications.messenger.err.generic') as string }) as string); return; }
      setV(j.data as WsView); setErr(null);
    } finally { setBusy(false); }
  };

  if (!v) return err ? <ErrorLine role="alert">{err}</ErrorLine> : null;
  const c = v.credits;
  const num = (n: number) => n.toLocaleString(i18n.language === 'en' ? 'en-US' : 'ko-KR');
  const chName = (ch: Ch) => t(`notifications.messenger.ch.${ch}`) as string;

  return (
    <Card data-testid="messenger-ws-card">
      <Head>
        <div>
          <Title>{t('notifications.messenger.ws.title')}</Title>
          <Desc>{t('notifications.messenger.ws.desc')}</Desc>
        </div>
        {v.is_owner ? (
          <Switch type="button" role="switch" aria-checked={v.enabled} $on={v.enabled} disabled={busy}
            aria-label={t('notifications.messenger.ws.title') as string} data-testid="messenger-ws-toggle"
            onClick={() => { if (v.enabled) void save(false); else setAskOn(true); }}>
            <SwitchKnob $on={v.enabled} />
          </Switch>
        ) : (
          <StateChip $on={v.enabled} data-testid="messenger-ws-state">{t(v.enabled ? 'notifications.messenger.ws.on' : 'notifications.messenger.ws.off')}</StateChip>
        )}
      </Head>
      {err && <ErrorLine role="alert">{err}</ErrorLine>}

      {!v.paid && <Note data-testid="messenger-ws-blocked">{t('notifications.messenger.ws.blocked')}</Note>}
      {v.paid && !v.enabled && !v.is_owner && <Note>{t('notifications.messenger.ws.ownerOnly')}</Note>}

      {v.paid && (
        <Stats data-testid="messenger-ws-credits">
          <Stat>
            <StatLabel>{t('notifications.messenger.ws.included')}</StatLabel>
            <StatNum>{t('notifications.messenger.ws.includedValue', { left: num(c.included_remaining), total: num(c.included_total) })}</StatNum>
          </Stat>
          <Stat>
            <StatLabel>{t('notifications.messenger.ws.paid')}</StatLabel>
            <StatNum>{num(c.paid_remaining)}</StatNum>
            <StatSub>{c.paid_expires_at && c.paid_remaining > 0 ? t('notifications.messenger.ws.expires', { date: formatDate(c.paid_expires_at) }) : t('notifications.messenger.ws.noPaid')}</StatSub>
          </Stat>
          {v.month && (
            <Stat>
              <StatLabel>{t('notifications.messenger.ws.monthSent')}</StatLabel>
              <StatNum data-testid="messenger-ws-month">{t('notifications.messenger.ws.monthValue', { sent: num(v.month.sent), credits: num(v.month.credits) })}</StatNum>
              <StatSub>{(['kakao', 'whatsapp'] as Ch[]).map((ch) => `${chName(ch)} ${num(v.month?.by_channel[ch] || 0)}`).join(' · ')}</StatSub>
            </Stat>
          )}
        </Stats>
      )}
      {v.is_owner && v.topup && <MessengerTopup businessId={businessId} topup={v.topup} onChanged={() => void load()} />}
      {v.paid && v.enabled && c.remaining <= 0 && <Warn data-testid="messenger-ws-empty">{t('notifications.messenger.ws.empty')}</Warn>}

      {v.month && v.month.members.length > 0 && (
        <Members data-testid="messenger-ws-members">
          {v.month.members.map((m) => (
            <MemberRow key={m.user_id}><span>{m.name || t('notifications.messenger.ws.unknownMember')}</span><span>{t('notifications.messenger.ws.memberValue', { sent: num(m.sent), credits: num(m.credits) })}</span></MemberRow>
          ))}
        </Members>
      )}

      {(Object.keys(v.my_numbers) as Ch[]).map((ch) => {
        const n = v.my_numbers[ch];
        if (!n) return null;
        return (
          <Note key={ch} data-testid={`messenger-ws-rate-${ch}`}>
            {n.supported
              ? t('notifications.messenger.ws.rate', { ch: chName(ch), n: n.credits_per_alert })
              : t('notifications.messenger.ws.unsupported', { ch: chName(ch) })}
          </Note>
        );
      })}
      <Note>{t('notifications.messenger.ws.tiers', { t1: v.tier_credits.T1, t2: v.tier_credits.T2, t3: v.tier_credits.T3 })}</Note>

      <ConfirmDialog
        isOpen={askOn}
        onClose={() => setAskOn(false)}
        onConfirm={() => { setAskOn(false); void save(true); }}
        title={t('notifications.messenger.ws.confirmTitle') as string}
        message={t('notifications.messenger.ws.confirmMsg', { total: num(c.included_total) }) as string}
        confirmText={t('notifications.messenger.ws.confirmOk') as string}
        variant="info"
      />
    </Card>
  );
};

export default MessengerWorkspaceCard;

const Card = styled.div`display: flex; flex-direction: column; gap: 10px; padding: 12px; border: 1px solid #E2E8F0; border-radius: 10px; background: #FFFFFF;`;
const Head = styled.div`display: flex; align-items: flex-start; justify-content: space-between; gap: 12px;`;
const Title = styled.div`font-size: 0.8125rem; font-weight: 700; color: #0F172A;`;
const Desc = styled.div`margin-top: 2px; font-size: 0.75rem; color: #64748B; line-height: 1.5;`;
const StateChip = styled.span<{ $on: boolean }>`
  flex-shrink: 0; padding: 2px 8px; border-radius: 999px; font-size: 0.6875rem; font-weight: 700;
  background: ${(p) => (p.$on ? '#F0FDFA' : '#F1F5F9')}; color: ${(p) => (p.$on ? '#0F766E' : '#64748B')};
`;
const Stats = styled.div`display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 8px;`;
const Stat = styled.div`padding: 8px 10px; border-radius: 8px; background: #F8FAFC; min-width: 0;`;
const StatLabel = styled.div`font-size: 0.6875rem; color: #64748B;`;
const StatNum = styled.div`margin-top: 2px; font-size: 0.875rem; font-weight: 700; color: #0F172A; font-variant-numeric: tabular-nums;`;
const StatSub = styled.div`margin-top: 2px; font-size: 0.6875rem; color: #94A3B8;`;
const Members = styled.div`display: flex; flex-direction: column; border-top: 1px solid #F1F5F9; padding-top: 6px;`;
const MemberRow = styled.div`display: flex; justify-content: space-between; gap: 8px; font-size: 0.75rem; color: #334155; padding: 3px 0; span:last-child { color: #64748B; font-variant-numeric: tabular-nums; }`;
const Note = styled.div`font-size: 0.75rem; color: #64748B; line-height: 1.5;`;
const Warn = styled.div`font-size: 0.75rem; color: #B45309; line-height: 1.5;`;
const ErrorLine = styled.div`padding: 8px 12px; background: #FEF2F2; border: 1px solid #FECACA; color: #991B1B; border-radius: 8px; font-size: 0.75rem;`;
