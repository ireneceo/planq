// 오래된 파일 한 번에 정리 (2026-12-15 · Irene «오래된 파일 한번에 지워드려요. 기간 선택해 주시면 삭제해 드릴게요»)
// 설계·판정 docs/LIMIT_HELP_DESIGN.md §2·§5 — 후보·숫자는 서버(services/fileCleanup)만 정한다. 화면은 고르고 보여 주고 반복만 한다.
//   ① 기간(6개월·1년·2년·날짜 직접) → ② 미리보기(개수·실제로 돌아올 용량·큰 순 20개·남겨 두는 파일·채팅 영향)
//   → ③ 확인창(영구 삭제 날짜) → ④ 500개씩 반복(진행 표시) → 결과 줄(토스트 아님).
// 대표만 연다(서버도 403). 연 곳: 한도 창 «오래된 파일 정리» · 대시보드 저장 공간 경고 카드(planq:file-cleanup-open 신호).
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import StandardModal from './StandardModal';
import ActionButton from './ActionButton';
import ConfirmDialog from './ConfirmDialog';
import { apiFetch } from '../../contexts/AuthContext';
import { formatBytes } from '../../services/files';
import { formatDay } from '../../utils/dateFormat';

interface Preview {
  before: string; latest: string; count: number; bytes: number; freed_bytes: number;
  sample: Array<{ id: number; file_name: string; file_size: number; created_at: string }>;
  excluded: { private: number; evidence: number; linked: number; chat_kept: number };
  chat: { files: number; rooms: number; customer_rooms: number };
  purge_after: string | null; batch: number;
}

type Preset = '6m' | '1y' | '2y' | 'custom';

function ymdMinusMonths(months: number): string {
  const d = new Date();
  d.setMonth(d.getMonth() - months);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

interface Props { open: boolean; onClose: () => void; businessId: number }

const FileCleanupModal: React.FC<Props> = ({ open, onClose, businessId }) => {
  const { t } = useTranslation('common');
  const [preset, setPreset] = useState<Preset>('1y');
  const [custom, setCustom] = useState('');
  const [keepChat, setKeepChat] = useState(false);
  const [pv, setPv] = useState<Preview | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<{ moved: number; total: number; freed: number } | null>(null);
  const [done, setDone] = useState<{ moved: number; freed: number } | null>(null);

  const before = useMemo(() => {
    if (preset === '6m') return ymdMinusMonths(6);
    if (preset === '1y') return ymdMinusMonths(12);
    if (preset === '2y') return ymdMinusMonths(24);
    return custom;
  }, [preset, custom]);

  useEffect(() => {
    if (!open) return;
    setPreset('1y'); setCustom(''); setKeepChat(false); setPv(null); setErr(''); setProgress(null); setDone(null);
  }, [open]);

  const load = useCallback(async () => {
    if (!open || !/^\d{4}-\d{2}-\d{2}$/.test(before)) { setPv(null); return; }
    setLoading(true); setErr('');
    try {
      const r = await apiFetch(`/api/files/${businessId}/cleanup-preview?before=${before}${keepChat ? '&keep_chat=1' : ''}`);
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.success) {
        setPv(null);
        setErr(j?.code === 'before_too_recent'
          ? t('cleanup.tooRecent', { date: j.latest }) as string
          : t('cleanup.loadError') as string);
        return;
      }
      setPv(j.data as Preview);
    } catch { setPv(null); setErr(t('cleanup.loadError') as string); }
    finally { setLoading(false); }
  }, [open, before, keepChat, businessId, t]);

  useEffect(() => { void load(); }, [load]);

  const fmtDate = (iso: string | null) => formatDay(iso);

  const run = async () => {
    if (!pv || running) return;
    setConfirmOpen(false); setRunning(true); setErr('');
    let expected = pv.count; let moved = 0; let freed = 0;
    setProgress({ moved: 0, total: pv.count, freed: 0 });
    try {
      // 500개씩 — 서버가 매번 다시 고르고, 남은 수가 다르면 409(그 사이 누가 바꿨다) → 멈추고 다시 미리보기
      for (let guard = 0; guard < 200 && expected > 0; guard += 1) {
        const r = await apiFetch(`/api/files/${businessId}/cleanup`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ before, expected_count: expected, keep_chat: keepChat }),
        });
        const j = await r.json().catch(() => null);
        if (!r.ok || !j?.success) {
          setErr((j?.code === 'changed' ? t('cleanup.changed') : t('cleanup.runError')) as string);
          break;
        }
        moved += j.data.moved; freed += j.data.freed_bytes; expected = j.data.remaining;
        setProgress({ moved, total: pv.count, freed });
        if (!j.data.moved) break;
      }
      setDone({ moved, freed });
      window.dispatchEvent(new CustomEvent('planq:plan-changed', { detail: { business_id: businessId } }));
      void load();
    } finally { setRunning(false); setProgress(null); }
  };

  const canRun = !!pv && pv.count > 0 && !loading && !running;
  const keptTotal = pv ? pv.excluded.evidence + pv.excluded.linked + pv.excluded.chat_kept : 0;

  return (
    <>
      <StandardModal open={open} onClose={running ? () => undefined : onClose} title={t('cleanup.title') as string} size="md"
        closeOnBackdrop={!running} closeOnEscape={!running}
        footer={(
          <>
            <ActionButton tone="secondary" size="md" onClick={onClose} disabled={running}>{t('cleanup.close')}</ActionButton>
            <ActionButton tone="danger" size="md" data-testid="cleanup-run" disabled={!canRun} loading={running}
              onClick={() => setConfirmOpen(true)}>
              {pv && pv.count > 0 ? t('cleanup.runCount', { count: pv.count }) : t('cleanup.run')}
            </ActionButton>
          </>
        )}>
        <Lead>{t('cleanup.lead')}</Lead>
        <Label>{t('cleanup.periodLabel')}</Label>
        <Chips role="radiogroup">
          {(['6m', '1y', '2y', 'custom'] as Preset[]).map((p) => (
            <Chip key={p} type="button" role="radio" aria-checked={preset === p} $on={preset === p}
              data-testid={`cleanup-preset-${p}`} disabled={running} onClick={() => setPreset(p)}>
              {t(`cleanup.preset.${p}`)}
            </Chip>
          ))}
        </Chips>
        {preset === 'custom' && (
          <DateInput type="date" value={custom} max={pv?.latest || undefined} disabled={running}
            aria-label={t('cleanup.preset.custom') as string} onChange={(e) => setCustom(e.target.value)} />
        )}
        {before && <Hint>{t('cleanup.beforeHint', { date: before })}</Hint>}
        <CheckRow>
          <input type="checkbox" checked={keepChat} disabled={running} onChange={(e) => setKeepChat(e.target.checked)} data-testid="cleanup-keep-chat" />
          <span>{t('cleanup.keepChat')}</span>
        </CheckRow>

        {loading && <Hint>{t('cleanup.loading')}</Hint>}
        {err && <ErrLine role="alert">{err}</ErrLine>}
        {done && <DoneLine data-testid="cleanup-done">{t('cleanup.done', { count: done.moved, size: formatBytes(done.freed) })}</DoneLine>}
        {progress && <Hint>{t('cleanup.progress', { moved: progress.moved, total: progress.total })}</Hint>}

        {pv && !loading && (
          pv.count === 0 ? (
            <Summary data-testid="cleanup-empty">{t('cleanup.none')}</Summary>
          ) : (
            <>
              <Summary data-testid="cleanup-summary">
                <b>{t('cleanup.summary', { count: pv.count, size: formatBytes(pv.bytes) })}</b>
                <span>{t('cleanup.freed', { size: formatBytes(pv.freed_bytes) })}</span>
                {pv.freed_bytes < pv.bytes && <small>{t('cleanup.freedWhy')}</small>}
              </Summary>
              {pv.chat.files > 0 && (
                <Warn data-testid="cleanup-chat-warn">
                  {pv.chat.customer_rooms > 0
                    ? t('cleanup.chatWarnCustomer', { count: pv.chat.files, rooms: pv.chat.rooms, customer: pv.chat.customer_rooms })
                    : t('cleanup.chatWarn', { count: pv.chat.files, rooms: pv.chat.rooms })}
                </Warn>
              )}
              <SampleList>
                {pv.sample.map((f) => (
                  <li key={f.id}><Name title={f.file_name}>{f.file_name}</Name><Meta>{formatBytes(f.file_size)} · {fmtDate(f.created_at)}</Meta></li>
                ))}
              </SampleList>
              {pv.count > pv.sample.length && <Hint>{t('cleanup.more', { count: pv.count - pv.sample.length })}</Hint>}
            </>
          )
        )}
        {pv && !loading && (keptTotal > 0 || pv.excluded.private > 0) && (
          <Kept data-testid="cleanup-kept">
            {keptTotal > 0 && <div>{t('cleanup.kept', { count: keptTotal })}</div>}
            {pv.excluded.private > 0 && <div>{t('cleanup.private', { count: pv.excluded.private })}</div>}
          </Kept>
        )}
        {pv && pv.count > 0 && <Hint>{t('cleanup.restoreHint', { date: fmtDate(pv.purge_after) })}</Hint>}
      </StandardModal>
      <ConfirmDialog isOpen={confirmOpen} onClose={() => setConfirmOpen(false)} onConfirm={run} variant="danger" zIndex={10100}
        title={t('cleanup.confirmTitle') as string}
        message={pv ? t('cleanup.confirmMsg', {
          count: pv.count, size: formatBytes(pv.freed_bytes), date: fmtDate(pv.purge_after),
          chat: pv.chat.files > 0 ? t('cleanup.confirmChat', { rooms: pv.chat.rooms }) : '',
        }) as string : ''}
        confirmText={t('cleanup.confirmOk') as string} />
    </>
  );
};

export default FileCleanupModal;

const Lead = styled.div` font-size: 0.875rem; color: #334155; line-height: 1.6; `;
const Label = styled.div` font-size: 0.8125rem; font-weight: 600; color: #0F172A; `;
const Chips = styled.div` display: flex; flex-wrap: wrap; gap: 8px; `;
const Chip = styled.button<{ $on: boolean }>`
  height: 36px; padding: 0 14px; border-radius: 18px; font-size: 0.8125rem; cursor: pointer;
  border: 1px solid ${(p) => (p.$on ? '#14B8A6' : '#CBD5E1')};
  background: ${(p) => (p.$on ? '#F0FDFA' : '#FFFFFF')}; color: ${(p) => (p.$on ? '#0F766E' : '#334155')};
  font-weight: ${(p) => (p.$on ? 600 : 500)};
  &:disabled { opacity: 0.6; cursor: not-allowed; }
`;
const DateInput = styled.input`
  height: 36px; padding: 0 10px; border: 1px solid #CBD5E1; border-radius: 8px; font-size: 0.875rem; max-width: 220px;
`;
const Hint = styled.div` font-size: 0.8125rem; color: #64748B; line-height: 1.5; `;
const CheckRow = styled.label`
  display: flex; align-items: center; gap: 8px; font-size: 0.8125rem; color: #334155; cursor: pointer;
  input { width: 16px; height: 16px; }
`;
const Summary = styled.div`
  display: flex; flex-direction: column; gap: 4px; padding: 12px; border-radius: 8px; background: #F8FAFC;
  font-size: 0.875rem; color: #334155;
  b { color: #0F172A; } small { color: #64748B; font-size: 0.75rem; }
`;
const Warn = styled.div`
  font-size: 0.8125rem; color: #9A3412; background: #FFF7ED; border: 1px solid #FED7AA; padding: 10px 12px; border-radius: 8px; line-height: 1.5;
`;
const Kept = styled.div` font-size: 0.8125rem; color: #475569; line-height: 1.6; `;
const SampleList = styled.ul`
  list-style: none; margin: 0; padding: 0; max-height: 220px; overflow-y: auto; border: 1px solid #E2E8F0; border-radius: 8px;
  li { display: flex; justify-content: space-between; gap: 12px; padding: 8px 12px; border-top: 1px solid #F1F5F9; font-size: 0.8125rem; }
  li:first-child { border-top: 0; }
`;
const Name = styled.span` min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #0F172A; `;
const Meta = styled.span` flex-shrink: 0; color: #64748B; `;
const ErrLine = styled.div` font-size: 0.8125rem; color: #B91C1C; `;
const DoneLine = styled.div`
  font-size: 0.875rem; color: #0F766E; background: #F0FDFA; border: 1px solid #99F6E4; padding: 10px 12px; border-radius: 8px;
`;
