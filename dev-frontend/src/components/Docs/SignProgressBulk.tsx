// 서명 진행표 — 여러 명일 때 (2026-12-11, docs/SIGN_GROUP_DESIGN.md §2-5)
//   필터 칩(안 한 사람·서명함·거절) · 안 한 사람 먼저 · 10줄 뒤 «나머지 보기» · «안 한 사람에게 다시 알리기»(주소를 적은 확인창).
//   SignatureProgressSection(800줄 문턱)을 키우지 않으려고 훅 하나로 뺐다 — 표는 그쪽 것을 그대로 쓰고, 줄 고르기·도구 줄만 여기.
//   서명자가 BULK_FROM 명 미만이면 아무것도 바꾸지 않는다(계약서 2~3명 화면은 예전 그대로).
import { useMemo, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../../contexts/AuthContext';
import ConfirmDialog from '../Common/ConfirmDialog';
import { mailProblemText } from '../../services/mailSender';
import type { SignatureRequest } from '../../services/posts';

const BULK_FROM = 6;
const SHOW = 10;
const DAY = 24 * 3600 * 1000;
type Filter = 'all' | 'pending' | 'signed' | 'rejected';
const isPending = (r: SignatureRequest) => ['pending', 'sent', 'viewed'].includes(r.status);

export function useSignProgressBulk(postId: number, visible: SignatureRequest[], onDone: () => void) {
  const { t } = useTranslation('qdocs');
  const [filter, setFilter] = useState<Filter>('all');
  const [showAll, setShowAll] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const bulk = visible.length >= BULK_FROM;

  const counts = useMemo(() => ({
    pending: visible.filter(isPending).length,
    signed: visible.filter((r) => r.status === 'signed').length,
    rejected: visible.filter((r) => r.status === 'rejected').length,
  }), [visible]);
  const ordered = useMemo(() => {
    if (!bulk) return visible;
    const f = visible.filter((r) => filter === 'all' || (filter === 'pending' ? isPending(r) : r.status === filter));
    return [...f.filter(isPending), ...f.filter((r) => !isPending(r))];
  }, [visible, filter, bulk]);
  const rows = bulk && !showAll ? ordered.slice(0, SHOW) : ordered;

  // 서버 remind-all 과 같은 대상 — 받는 쪽 ∧ 보냄/열어봄 ∧ 24시간 안에 안 알림. 우리 쪽 미서명은 앱 알림
  const now = Date.now();
  const pendingThem = visible.filter((r) => (r.party || 'them') === 'them' && (r.status === 'sent' || r.status === 'viewed'));
  const due = pendingThem.filter((r) => !r.last_reminder_at || now - new Date(r.last_reminder_at).getTime() >= DAY);
  const usPending = visible.filter((r) => r.party === 'us' && r.status === 'pending');
  const canRemind = due.length + usPending.length > 0;

  const remindAll = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = await apiFetch(`/api/posts/${postId}/signatures/remind-all`, { method: 'POST' });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.success) {
        setMsg(j?.message === 'signature_mail_daily_limit'
          ? t('sign.mailQuotaOver', { max: j?.max ?? '', defaultValue: '오늘 보낼 수 있는 서명 메일({{max}}통)을 넘어요. 내일 보내거나 사람을 줄여 주세요.' }) as string
          : t('signProgress.remindAllFail', { defaultValue: '다시 알리지 못했어요. 잠시 뒤 다시 해 주세요.' }) as string);
      } else {
        // 실제로 나간 수만 센다 — 못 나간 주소는 이어서 적는다
        const n = j.data.sent + j.data.in_app;
        setMsg([
          n > 0 ? t('signProgress.remindAllDone', { n, defaultValue: '{{n}}명에게 다시 알렸어요.' }) : '',
          mailProblemText(t, j.data.mail),
        ].filter(Boolean).join(' '));
        onDone();
      }
    } finally { setBusy(false); setConfirmOpen(false); }
  };

  const chip = (key: Filter, label: string) => (
    <Chip key={key} type="button" $on={filter === key} data-testid={`sign-filter-${key}`} aria-pressed={filter === key}
      onClick={() => { setFilter(filter === key ? 'all' : key); setShowAll(false); }}>{label}</Chip>
  );

  const bar = bulk ? (
    <Bar data-testid="sign-bulk-bar">
      <Chips>
        {chip('pending', t('signProgress.filterPending', { n: counts.pending, defaultValue: '안 한 사람 {{n}}' }) as string)}
        {chip('signed', t('signProgress.filterSigned', { n: counts.signed, defaultValue: '서명함 {{n}}' }) as string)}
        {counts.rejected > 0 && chip('rejected', t('signProgress.filterRejected', { n: counts.rejected, defaultValue: '거절 {{n}}' }) as string)}
      </Chips>
      {canRemind && (
        <RemindBtn type="button" data-testid="sign-remind-all" disabled={busy} onClick={() => setConfirmOpen(true)}>
          {t('signProgress.remindAll', { defaultValue: '안 한 사람에게 다시 알리기' })}
        </RemindBtn>
      )}
      {msg && <Msg data-testid="sign-remind-all-msg">{msg}</Msg>}
      <ConfirmDialog
        isOpen={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={() => { void remindAll(); }}
        title={t('signProgress.remindAll', { defaultValue: '안 한 사람에게 다시 알리기' }) as string}
        message={[
          due.length > 0
            ? t('signProgress.remindAllBody', { n: counts.pending, mail: due.length, list: due.map((r) => r.signer_email).join(', '), defaultValue: '아직 서명하지 않은 {{n}}명 중 메일로 받는 {{mail}}명에게 다시 보냅니다: {{list}}' })
            : '',
          usPending.length > 0 ? t('signProgress.remindAllApp', { n: usPending.length, defaultValue: '앱에서 서명할 멤버 {{n}}명에게는 앱 알림을 보냅니다.' }) : '',
          pendingThem.length - due.length > 0 ? t('signProgress.remindSkipped', { n: pendingThem.length - due.length, defaultValue: '24시간 안에 이미 알린 {{n}}명은 빼요.' }) : '',
        ].filter(Boolean).join('\n') as string}
        confirmText={t('signProgress.remindAllOk', { defaultValue: '다시 알리기' }) as string}
        cancelText={t('signProgress.remindAllCancel', { defaultValue: '취소' }) as string}
      />
    </Bar>
  ) : null;

  const more = bulk && !showAll && ordered.length > SHOW ? (
    <MoreBtn type="button" data-testid="sign-progress-more" onClick={() => setShowAll(true)}>
      {t('sign.roster.more', { n: ordered.length - SHOW, defaultValue: '나머지 {{n}}명 보기' })}
    </MoreBtn>
  ) : null;

  return { rows, bar, more };
}

const Bar = styled.div`display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin: 4px 0 8px;`;
const Chips = styled.div`display: flex; gap: 6px; flex-wrap: wrap;`;
const Chip = styled.button<{ $on: boolean }>`
  height: 32px; padding: 0 10px; border-radius: 999px; font-size: 0.75rem; font-weight: 600; cursor: pointer;
  border: 1px solid ${(p) => (p.$on ? '#14B8A6' : '#E2E8F0')}; background: ${(p) => (p.$on ? '#F0FDFA' : '#fff')};
  color: ${(p) => (p.$on ? '#0F766E' : '#334155')};
  @media (max-width: 640px) { height: 36px; }
`;
const RemindBtn = styled.button`
  margin-left: auto; height: 32px; padding: 0 12px; border: 1px solid #14B8A6; border-radius: 8px; background: #fff; color: #0F766E;
  font-size: 0.75rem; font-weight: 600; cursor: pointer;
  &:hover:not(:disabled) { background: #F0FDFA; }
  &:disabled { opacity: 0.5; cursor: not-allowed; }
  @media (max-width: 640px) { margin-left: 0; height: 40px; }
`;
const Msg = styled.span`font-size: 0.75rem; color: #334155; width: 100%;`;
const MoreBtn = styled.button`
  border: none; background: none; padding: 8px 0; color: #0F766E; font-size: 0.75rem; font-weight: 600; cursor: pointer;
  &:hover { text-decoration: underline; }
`;
