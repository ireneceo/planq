// /admin/referrals — 추천(리퍼럴) 관리 (2026-12-08 · 제안서 docs/REFERRAL_PROPOSAL_2026-12-08.md §6)
//   상태별 목록 · 보류(held — 같은 입금자 등)를 사람이 보고 [할인 주기]/[무효]. 보상은 서버 grantReward 한 문(금액 동기화·감사 포함).
//   보통 흐름은 매일 cron 이 처리한다 — 여기는 «보류» 와 예외를 위한 화면이다.
import React, { useCallback, useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import PageShell from '../../components/Layout/PageShell';
import EmptyState from '../../components/Common/EmptyState';
import ConfirmDialog from '../../components/Common/ConfirmDialog';
import { SegmentedToggle, SegmentedBtn } from '../../components/Common/segmentedToggle';
import { apiFetch } from '../../contexts/AuthContext';
import { useVisibilityRefresh } from '../../hooks/useVisibilityRefresh';
import { formatDay } from '../../utils/dateFormat';
import { SecondaryBtn } from './adminModalKit';

type RefStatus = 'signed_up' | 'qualifying' | 'rewarded' | 'held' | 'void';
const STATUSES: RefStatus[] = ['held', 'qualifying', 'signed_up', 'rewarded', 'void'];

interface BizView { id: number; name: string | null; plan?: string; deleted?: boolean; referral_discount_until?: string | null }
interface RefRow {
  id: number; status: RefStatus; source: 'link' | 'code' | 'client_invite';
  referrer: BizView; invitee: BizView;
  qualify_at: string | null; rewarded_at: string | null; reward_until: string | null;
  hold_reason: string | null; void_reason: string | null; created_at: string;
}

const AdminReferralsPage: React.FC = () => {
  const { t } = useTranslation('admin');
  const [status, setStatus] = useState<RefStatus | 'all'>('held');
  const [rows, setRows] = useState<RefRow[] | null>(null);
  const [counts, setCounts] = useState<Partial<Record<RefStatus, number>>>({});
  const [err, setErr] = useState('');
  const [ask, setAsk] = useState<{ kind: 'approve' | 'void' | 'revoke'; row: RefRow } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await apiFetch(`/api/admin/referrals${status === 'all' ? '' : `?status=${status}`}`);
      const j = await r.json();
      if (!r.ok || !j?.success) throw new Error('load');
      setRows(j.data.rows || []); setCounts(j.data.counts || {}); setErr('');
    } catch { setErr(t('referrals.loadFailed', '목록을 불러오지 못했습니다.') as string); }
  }, [status, t]);
  useEffect(() => { void load(); }, [load]);
  useVisibilityRefresh(() => { void load(); });

  const act = async () => {
    if (!ask || busy) return;
    setBusy(true);
    try {
      const r = await apiFetch(`/api/admin/referrals/${ask.row.id}/${ask.kind}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(ask.kind === 'void' ? { reason: 'admin' } : {}),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j?.success) {
        const code = String(j?.message || r.status);
        setErr(t('referrals.actFailed', { reason: t(`referrals.err.${code}`, code), defaultValue: '처리하지 못했습니다 ({{reason}})' }) as string);
      } else setErr('');
    } catch { setErr(t('referrals.actFailed', { reason: 'network', defaultValue: '처리하지 못했습니다 ({{reason}})' }) as string); }
    finally { setBusy(false); setAsk(null); void load(); }
  };

  const statusLabel = (s: RefStatus) => t(`referrals.status.${s}`, s);
  const sourceLabel = (s: RefRow['source']) => t(`referrals.source.${s}`, s);
  const bizName = (b: BizView) => b.name || t('referrals.gone', '(없음)');

  return (
    <PageShell title={t('referrals.title', '추천 관리')} count={rows?.length}>
      <Bar>
        <SegmentedToggle>
          {STATUSES.map((s) => (
            <SegmentedBtn key={s} type="button" $active={status === s} onClick={() => setStatus(s)} data-testid={`admin-referrals-tab-${s}`}>
              {statusLabel(s)} {counts[s] ? `(${counts[s]})` : ''}
            </SegmentedBtn>
          ))}
          <SegmentedBtn type="button" $active={status === 'all'} onClick={() => setStatus('all')}>{t('referrals.all', '전체')}</SegmentedBtn>
        </SegmentedToggle>
      </Bar>
      <Hint>{t('referrals.hint', '보통은 매일 자동으로 처리됩니다. «보류» 는 사람이 확인해야 하는 건입니다 — 입금자명이 같거나, 추천받은 곳 플랜이 추천한 곳보다 쌀 때.')}</Hint>
      {err && <Err>{err}</Err>}
      {rows && rows.length === 0 && <EmptyState title={t('referrals.empty', '해당하는 추천이 없습니다.') as string} />}
      <List>
        {(rows || []).map((r) => (
          <Row key={r.id} data-testid="admin-referral-row">
            <Main>
              <Names>
                <b>{bizName(r.referrer)}</b>
                <Arrow aria-hidden>→</Arrow>
                <b>{bizName(r.invitee)}</b>
                <Chip $s={r.status}>{statusLabel(r.status)}</Chip>
              </Names>
              <Meta>
                <span>{sourceLabel(r.source)}</span>
                <span>{t('referrals.created', { date: formatDay(r.created_at), defaultValue: '가입 {{date}}' })}</span>
                {r.qualify_at && r.status === 'qualifying' && <span>{t('referrals.qualifyAt', { date: formatDay(r.qualify_at), defaultValue: '할인 예정 {{date}}' })}</span>}
                {r.reward_until && <span>{t('referrals.until', { date: formatDay(r.reward_until), defaultValue: '할인 {{date}} 까지' })}</span>}
                {r.hold_reason && <span>{t(`referrals.reason.${r.hold_reason}`, r.hold_reason)}</span>}
                {r.void_reason && <span>{t(`referrals.reason.${r.void_reason}`, r.void_reason)}</span>}
              </Meta>
            </Main>
            {(r.status === 'held' || r.status === 'qualifying') && (
              <Actions>
                <PrimaryBtn type="button" disabled={busy} onClick={() => setAsk({ kind: 'approve', row: r })} data-testid="admin-referral-approve">
                  {t('referrals.approve', '할인 주기')}
                </PrimaryBtn>
                <SecondaryBtn type="button" disabled={busy} onClick={() => setAsk({ kind: 'void', row: r })} data-testid="admin-referral-void">
                  {t('referrals.void', '무효')}
                </SecondaryBtn>
              </Actions>
            )}
            {r.status === 'rewarded' && (
              <Actions>
                <SecondaryBtn type="button" disabled={busy} onClick={() => setAsk({ kind: 'revoke', row: r })} data-testid="admin-referral-revoke">
                  {t('referrals.revoke', '지급 취소')}
                </SecondaryBtn>
              </Actions>
            )}
            {r.status === 'signed_up' && (
              <Actions>
                <SecondaryBtn type="button" disabled={busy} onClick={() => setAsk({ kind: 'void', row: r })} data-testid="admin-referral-void">
                  {t('referrals.void', '무효')}
                </SecondaryBtn>
              </Actions>
            )}
          </Row>
        ))}
      </List>
      <ConfirmDialog
        isOpen={!!ask}
        onClose={() => setAsk(null)}
        onConfirm={() => { void act(); }}
        variant={ask?.kind === 'approve' ? 'info' : 'danger'}
        title={ask?.kind === 'void' ? t('referrals.voidTitle', '추천을 무효로 할까요?') : ask?.kind === 'revoke' ? t('referrals.revokeTitle', '준 할인을 취소할까요?') : t('referrals.approveTitle', '추천 할인을 줄까요?')}
        message={ask ? (ask.kind === 'void'
          ? t('referrals.voidMsg', { referrer: bizName(ask.row.referrer), invitee: bizName(ask.row.invitee), defaultValue: '{{referrer}} → {{invitee}} 추천을 무효로 합니다. 할인은 생기지 않습니다.' })
          : ask.kind === 'revoke'
          ? t('referrals.revokeMsg', { referrer: bizName(ask.row.referrer), defaultValue: '{{referrer}} 의 할인 끝 날짜를 12개월 당깁니다(오늘보다 앞이면 할인이 없어집니다). 아직 입금 안 한 청구서 금액도 바로 맞춰집니다.' })
          : t('referrals.approveMsg', { referrer: bizName(ask.row.referrer), defaultValue: '{{referrer}} 의 요금이 12개월 동안 20% 할인됩니다(이미 받고 있으면 12개월 늘어남, 최대 36개월). 앱 안 알림만 갑니다.' })) : ''}
        confirmText={ask?.kind === 'void' ? t('referrals.void', '무효') : ask?.kind === 'revoke' ? t('referrals.revoke', '지급 취소') : t('referrals.approve', '할인 주기')}
      />
    </PageShell>
  );
};

export default AdminReferralsPage;

const Bar = styled.div`display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px;overflow-x:auto;`;
const Hint = styled.p`margin:0 0 12px;font-size:0.75rem;color:#64748B;`;
const Err = styled.div`font-size:0.8125rem;color:#DC2626;margin-bottom:10px;`;
const List = styled.div`display:flex;flex-direction:column;gap:8px;`;
const Row = styled.div`
  background:#fff;border:1px solid #E2E8F0;border-radius:12px;padding:14px 16px;
  display:flex;align-items:center;gap:12px;flex-wrap:wrap;
`;
const Main = styled.div`flex:1;min-width:220px;display:flex;flex-direction:column;gap:4px;`;
const Names = styled.div`
  display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:0.875rem;color:#0F172A;
  b{font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:240px;}
`;
const Arrow = styled.span`color:#94A3B8;`;
const CHIP: Record<RefStatus, [string, string]> = {
  signed_up: ['#F1F5F9', '#475569'], qualifying: ['#EFF6FF', '#1D4ED8'], rewarded: ['#F0FDFA', '#0F766E'],
  held: ['#FFF7ED', '#C2410C'], void: ['#F8FAFC', '#94A3B8'],
};
const Chip = styled.span<{ $s: RefStatus }>`
  font-size:0.6875rem;font-weight:700;border-radius:999px;padding:1px 8px;
  background:${(p) => (CHIP[p.$s] || CHIP.signed_up)[0]};color:${(p) => (CHIP[p.$s] || CHIP.signed_up)[1]};
`;
const Meta = styled.div`display:flex;flex-wrap:wrap;gap:4px 12px;font-size:0.75rem;color:#64748B;`;
const Actions = styled.div`display:flex;gap:8px;flex-shrink:0;`;
const PrimaryBtn = styled.button`
  min-height:36px;padding:0 14px;font-size:0.8125rem;font-weight:700;color:#fff;background:#0D9488;border:none;border-radius:8px;cursor:pointer;
  &:hover:not(:disabled){background:#0F766E;} &:disabled{background:#CBD5E1;cursor:not-allowed;}
`;
