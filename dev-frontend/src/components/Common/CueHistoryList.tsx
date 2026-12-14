// Cue·도움말 «지난 대화» — Q helper 드로어/팝아웃 안에서 대화 영역을 목록으로 바꾼다(새 창·모달을 띄우지 않는다).
//   2026-12-14 Irene «cue는 왜 이전 내용 다 날리는 거야? … 이전 대화도 봐야 하고 기본적으로 ai 채팅에 불편함 없게 해야지»
//   · Fable 설계 docs/CUE_HISTORY_SYNC_DESIGN.md §2-2. 드로어가 이미 1450줄이라 목록·머리 버튼·최근 3줄을 여기로 뺐다(god-file 래칫).
//   - 목록: 제목 · 마지막 시각 · [지우기] · 30개씩 더 보기 · 맨 아래 전체 지우기. 지우기는 ConfirmDialog(window.confirm 금지).
//   - 대화는 본인만 본다(서버 user_id) — 맨 위 한 줄로 알린다.
import { useCallback, useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../../contexts/AuthContext';
import { formatTimeAgo } from '../../utils/dateFormat';
import { listRowTitleCss } from '../../theme/tokens';
import ConfirmDialog from './ConfirmDialog';
import { onSocket } from '../../services/socket';
import type { CueThreadSummary, useCueChat } from '../../hooks/useCueChat';

type Chat = ReturnType<typeof useCueChat>;

type Kind = 'workspace' | 'help';

/** 대화 영역 머리 오른쪽 — [새 대화] [지난 대화] 아이콘 버튼 */
export function CueHistoryBar({ onNew, onList, disabled, listOpen }: { onNew: () => void; onList: () => void; disabled?: boolean; listOpen?: boolean }) {
  const { t } = useTranslation('wiki');
  const newLabel = t('history.new', '새 대화') as string;
  const listLabel = t('history.list', '지난 대화') as string;
  return (
    <Bar>
      <IconBtn type="button" onClick={onNew} disabled={disabled} title={newLabel} aria-label={newLabel} data-testid="cue-history-new">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
        </svg>
      </IconBtn>
      <IconBtn type="button" onClick={onList} disabled={disabled} $on={listOpen} title={listLabel} aria-label={listLabel} aria-pressed={!!listOpen} data-testid="cue-history-list">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="9" /><polyline points="12 7 12 12 15 14" />
        </svg>
      </IconBtn>
    </Bar>
  );
}

/** 드로어를 열 때 — 탭마다 처음 한 번 startDrawer(12시간 안 마지막 대화 잇기 · 아니면 새 대화 + 최근 3줄).
 *  다시 열면 다른 기기에서 온 것을 다시 읽는다. 워크스페이스가 바뀌면 Cue 탭은 비우고 그 워크스페이스로 다시 시작(도움말은 사용자 전체라 그대로). */
export function useDrawerHistoryStart({ open, mode, active, bizId, userId, cueChat, helpChat, chat, histKind }: {
  open: boolean; mode: string; active: boolean; bizId: number | null; userId?: number | string;
  cueChat: Chat; helpChat: Chat; chat: Chat; histKind: Kind | null;
}) {
  const started = useRef<{ workspace: number | null | undefined; help: boolean }>({ workspace: undefined, help: false });
  useEffect(() => {
    if (!open || !active) return;
    if (mode === 'workspace' && started.current.workspace !== bizId) {
      if (started.current.workspace !== undefined) cueChat.newThread();   // 다른 워크스페이스 대화를 비운다
      started.current.workspace = bizId;
      cueChat.startDrawer();
    } else if (mode === 'qhelper' && !started.current.help) {
      started.current.help = true;
      helpChat.startDrawer();
    } else if (histKind) {
      chat.refresh();
      chat.loadRecent(3);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mode, bizId, userId, active]);
}

/** 대화 맨 위 «이전 대화 더 보기» */
export const OlderBtn = styled.button`
  display: block; margin: 0 auto 12px; padding: 6px 12px; border: none; background: transparent;
  color: #0F766E; font-size: 0.8125rem; font-weight: 600; cursor: pointer; border-radius: 6px;
  &:hover:not(:disabled) { background: #F0FDFA; }
  &:disabled { opacity: 0.5; }
`;

/** 빈 화면 아래 «최근 대화» 최대 3줄 */
export function CueRecentList({ rows, onOpen, tz }: { rows: CueThreadSummary[]; onOpen: (id: number) => void; tz: string }) {
  const { t, i18n } = useTranslation('wiki');
  const { t: tc } = useTranslation('common');
  if (!rows.length) return null;
  return (
    <Recent data-testid="cue-recent">
      <RecentLabel>{t('history.recent', '최근 대화')}</RecentLabel>
      {rows.slice(0, 3).map((r) => (
        <Row key={r.id} type="button" onClick={() => onOpen(r.id)}>
          <RowTitle>{r.title}</RowTitle>
          <RowTime>{formatTimeAgo(r.last_turn_at, tz, i18n.language, tc as never)}</RowTime>
        </Row>
      ))}
    </Recent>
  );
}

/** 지난 대화 목록 전체 — 대화 영역을 대신한다 */
export function CuePastList({ kind, businessId, tz, currentId, onOpen, onBack, onRemoved }: {
  kind: Kind; businessId: number | null; tz: string; currentId: number | null;
  onOpen: (id: number) => void; onBack: () => void; onRemoved: (id: number | 'all') => void;
}) {
  const { t, i18n } = useTranslation('wiki');
  const { t: tc } = useTranslation('common');
  const [rows, setRows] = useState<CueThreadSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [confirm, setConfirm] = useState<null | { id: number | 'all'; title?: string }>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (more = false) => {
    setLoading(true); setFailed(false);
    try {
      const last = more ? rows[rows.length - 1] : null;
      const q = last ? `&before_at=${encodeURIComponent(last.last_turn_at)}&before_id=${last.id}` : '';
      const r = await apiFetch(`/api/cue/threads?kind=${kind}&limit=30${q}`);
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.success) throw new Error('failed');
      const data = (j.data || []) as CueThreadSummary[];
      setRows((prev) => (more ? [...prev, ...data] : data));
      setHasMore(!!j.pagination?.has_more);
      setTotal(Number(j.pagination?.total || 0));
    } catch { setFailed(true); }
    finally { setLoading(false); }
  }, [kind, rows]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(false); }, [kind, businessId]);
  // 다른 기기에서 묻거나 지우면 첫 쪽을 다시 읽는다
  useEffect(() => onSocket<{ kind: string; business_id: number | null }>('cue:history_changed', (ev) => {
    if (!ev || ev.kind !== kind) return;
    if (kind === 'workspace' && Number(ev.business_id) !== Number(businessId)) return;
    load(false);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [kind, businessId]);

  const doDelete = async () => {
    if (!confirm || busy) return;
    setBusy(true);
    try {
      const url = confirm.id === 'all' ? `/api/cue/threads?kind=${kind}` : `/api/cue/threads/${confirm.id}`;
      const r = await apiFetch(url, { method: 'DELETE' });
      if (r.ok) {
        onRemoved(confirm.id);
        if (confirm.id === 'all') { setRows([]); setTotal(0); setHasMore(false); }
        else { const id = confirm.id; setRows((prev) => prev.filter((x) => x.id !== id)); setTotal((n) => Math.max(0, n - 1)); }
      }
    } finally { setBusy(false); setConfirm(null); }
  };

  return (
    <Past data-testid="cue-past-list">
      <PastHead>
        <BackBtn type="button" onClick={onBack}>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6" /></svg>
          {t('history.back', '대화로 돌아가기')}
        </BackBtn>
      </PastHead>
      <OnlyYou>{t('history.onlyYou', '이 대화는 나만 볼 수 있어요')}</OnlyYou>
      {failed ? (
        <Fail>
          {t('history.loadFailed', '지난 대화를 불러오지 못했어요')}
          <LinkBtn type="button" onClick={() => load(false)}>{t('history.retry', '다시 시도')}</LinkBtn>
        </Fail>
      ) : !loading && rows.length === 0 ? (
        <EmptyLine>{t('history.empty', '아직 지난 대화가 없어요')}</EmptyLine>
      ) : (
        <>
          {rows.map((r) => (
            <PastRow key={r.id} $on={r.id === currentId}>
              <Row type="button" onClick={() => onOpen(r.id)} data-testid="cue-past-row">
                <RowTitle>{r.title}</RowTitle>
                <RowTime>{formatTimeAgo(r.last_turn_at, tz, i18n.language, tc as never)}</RowTime>
              </Row>
              <DelBtn type="button" onClick={() => setConfirm({ id: r.id, title: r.title })} aria-label={t('history.delete', '지우기') as string} title={t('history.delete', '지우기') as string}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /></svg>
              </DelBtn>
            </PastRow>
          ))}
          {hasMore && <LinkBtn type="button" disabled={loading} onClick={() => load(true)}>{t('history.more', '더 보기')}</LinkBtn>}
          {rows.length > 0 && (
            <ClearAll type="button" onClick={() => setConfirm({ id: 'all' })} data-testid="cue-history-clear">{t('history.clearAll', '전체 지우기')}</ClearAll>
          )}
        </>
      )}
      <ConfirmDialog
        isOpen={!!confirm}
        onClose={() => setConfirm(null)}
        onConfirm={doDelete}
        variant="danger"
        title={confirm?.id === 'all'
          ? (kind === 'workspace' ? t('history.clearTitleCue', '이 워크스페이스의 Cue 대화를 모두 지울까요?') : t('history.clearTitleHelp', '도움말 대화를 모두 지울까요?')) as string
          : t('history.deleteTitle', '이 대화를 지울까요?') as string}
        message={confirm?.id === 'all'
          // Cue 전체 지우기는 채팅·메일 옆 패널 대화까지 지운다(목록 개수에는 안 잡힌다) — 개수 대신 범위를 말한다(Fable 12-14 비차단 3)
          ? (kind === 'workspace'
            ? t('history.clearBodyCue', '이 워크스페이스의 Cue 대화가 채팅·메일 옆 Cue 대화까지 모든 기기에서 지워지고 되돌릴 수 없어요.')
            : t('history.clearBody', { count: total, defaultValue: '대화 {{count}}개가 모든 기기에서 지워지고 되돌릴 수 없어요.' })) as string
          : t('history.deleteBody', { title: confirm?.title || '', defaultValue: '«{{title}}» 대화가 모든 기기에서 지워지고 되돌릴 수 없어요.' }) as string}
        confirmText={t('history.delete', '지우기') as string}
      />
    </Past>
  );
}

// ─── styled ───
const Bar = styled.div` display: flex; align-items: center; gap: 2px; margin-left: auto; flex-shrink: 0; `;
const IconBtn = styled.button<{ $on?: boolean }>`
  width: 36px; height: 36px; display: inline-flex; align-items: center; justify-content: center;
  border: none; border-radius: 8px; cursor: pointer;
  background: ${(p) => (p.$on ? '#F1F5F9' : 'transparent')}; color: ${(p) => (p.$on ? '#0F172A' : '#64748B')};
  &:hover:not(:disabled) { background: #F1F5F9; color: #0F172A; }
  &:disabled { opacity: 0.4; cursor: default; }
  @media (max-width: 640px) { width: 40px; height: 40px; }
`;
const Recent = styled.div` margin-top: 16px; width: 100%; text-align: left; `;
const RecentLabel = styled.div` font-size: 0.75rem; font-weight: 600; color: #64748B; margin: 0 0 6px 2px; `;
const Row = styled.button`
  flex: 1; min-width: 0; display: flex; align-items: center; gap: 8px; width: 100%;
  padding: 10px 10px; border: none; background: transparent; border-radius: 8px; cursor: pointer; text-align: left;
  &:hover { background: #F8FAFC; }
`;
const RowTitle = styled.span`
  flex: 1; min-width: 0; color: #0F172A; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  ${listRowTitleCss}
  font-weight: 500;
`;
const RowTime = styled.span` flex-shrink: 0; font-size: 0.75rem; color: #94A3B8; `;
const Past = styled.div` display: flex; flex-direction: column; gap: 2px; `;
const PastHead = styled.div` display: flex; align-items: center; margin-bottom: 4px; `;
const BackBtn = styled.button`
  display: inline-flex; align-items: center; gap: 4px; padding: 6px 8px; border: none; background: transparent;
  color: #0F766E; font-size: 0.8125rem; font-weight: 600; cursor: pointer; border-radius: 6px;
  &:hover { background: #F0FDFA; }
`;
const OnlyYou = styled.div` font-size: 0.75rem; color: #64748B; padding: 0 8px 8px; `;
const PastRow = styled.div<{ $on?: boolean }>`
  display: flex; align-items: center; gap: 2px; border-radius: 8px;
  background: ${(p) => (p.$on ? '#F0FDFA' : 'transparent')};
`;
const DelBtn = styled.button`
  width: 36px; height: 36px; flex-shrink: 0; display: inline-flex; align-items: center; justify-content: center;
  border: none; background: transparent; color: #94A3B8; border-radius: 8px; cursor: pointer;
  &:hover { background: #FEF2F2; color: #DC2626; }
  @media (max-width: 640px) { width: 40px; height: 40px; }
`;
const LinkBtn = styled.button`
  align-self: center; margin-top: 8px; padding: 6px 12px; border: none; background: transparent;
  color: #0F766E; font-size: 0.8125rem; font-weight: 600; cursor: pointer; border-radius: 6px;
  &:hover:not(:disabled) { background: #F0FDFA; }
`;
const ClearAll = styled.button`
  align-self: center; margin-top: 16px; padding: 6px 12px; border: none; background: transparent;
  color: #DC2626; font-size: 0.75rem; cursor: pointer; border-radius: 6px;
  &:hover { background: #FEF2F2; }
`;
const Fail = styled.div` display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 24px 0; font-size: 0.8125rem; color: #64748B; `;
const EmptyLine = styled.div` padding: 24px 0; text-align: center; font-size: 0.8125rem; color: #94A3B8; `;
