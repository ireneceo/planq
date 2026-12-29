// InquiryCandidateList — Q sales «문의 후보» 탭 (2026-12-26 · D107 · docs/SALES_INTAKE_DESIGN.md §10 · Fable 설계)
//
// Irene: *"실제로는 실고객리스트만 나오고 고객으로 예상되는 리스트 쉽게 보고 확인하게 하는 거어때? 업무 후보 처럼 문의후보를 두는거지."*
//
// 한 줄 = 한 사람(바깥 주소). 줄마다 세 갈래로 정리한다 — [고객으로 등록] · [상담으로 보내기] · [문의 아님].
// ★ 줄 모양·이유 칩·우측 패널·등록 드로어는 상담 탭과 같은 것을 쓴다(saleRowStyles·SaleInboxBits·ClientPanel·ClientAddDrawer).
// ★ [문의 아님] 은 메일을 건드리지 않는다(서버 from:'candidate') — 후보는 우리가 답장한 실제 사람들이다.
// ★ 처리는 줄에 묶인 메일 전부에 한다(forEachInboxThread). 끝나면 성공·실패와 상관없이 다시 읽는다.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useTimeFormat } from '../../hooks/useTimeFormat';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { BP } from '../../theme/breakpoints';
import { tabStore } from '../../stores/tabStore';
import { inquiryViewOf } from '../../utils/saleInquiryView';
import {
  dismissInboxItem, forEachInboxThread, listSaleCandidates, promoteInboxItem, restoreInboxItem,
  type CandidateCounts, type SaleInboxItem,
} from '../../services/sale';
import ActionButton from '../Common/ActionButton';
import ConfirmDialog from '../Common/ConfirmDialog';
import HighlightText from '../Common/HighlightText';
import LetterAvatar from '../Common/LetterAvatar';
import OverflowMenu from '../Common/OverflowMenu';
import ClientAddDrawer from '../Clients/ClientAddDrawer';
import { BulkBar, BulkBarLeft, BulkBarRight, BulkBtn, SelectToggle } from '../../pages/QProject/docs/bulkBarStyles';
import ClientPanel from './ClientPanel';
import { BulkCheck } from './SaleInboxBulk';
import MailSummaryBox from './MailSummaryBox';
import { InboxPreviewLine, InboxWhyTag, ThreadCountTag } from './SaleInboxBits';
import { useCandidateSignals } from './useCandidateCounts';
import {
  At, Center, EmptyBox, EmptyDesc, EmptyTitle, ErrorBar, List, ReplyTag, Row, RowActions, RowBody, RowPane, RowMain, RowTop, RowWrap, Title, Who,
} from './saleRowStyles';

const PAGE = 100;
type Act = 'promote' | 'dismiss';
type Done = { act: Act; items: SaleInboxItem[] } | { act: 'registered'; items: SaleInboxItem[]; clientId: number };
interface Slice { items: SaleInboxItem[]; more: boolean; limit: number }
const EMPTY: Slice = { items: [], more: false, limit: PAGE };

interface Props {
  businessId: number;
  q: string;
  onCounts: (c: CandidateCounts) => void;
  onRegistered: () => void;
  onOpenInbox: () => void;
}

const InquiryCandidateList: React.FC<Props> = ({ businessId, q, onCounts, onRegistered, onOpenInbox }) => {
  const { t } = useTranslation('qsale');
  const { formatDateTime, formatTimeAgo } = useTimeFormat();
  const isPhone = useMediaQuery(`(max-width: ${BP.phone}px)`);

  const [recent, setRecent] = useState<Slice>(EMPTY);
  const [old, setOld] = useState<Slice>(EMPTY);
  const [oldOpen, setOldOpen] = useState(false);          // 펼침은 기억하지 않는다
  const [counts, setCounts] = useState<CandidateCounts>({ recent: 0, old: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);    // 방금 한 일 — 다음 동작까지 남는다
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<SaleInboxItem | null>(null);
  const [registerFor, setRegisterFor] = useState<SaleInboxItem | null>(null);
  const [selectMode, setSelectMode] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [ask, setAsk] = useState<Act | null>(null);
  const [sumFor, setSumFor] = useState<string | null>(null);   // 메일 요약을 펼친 줄(한 번에 하나)

  // 최신 값은 ref 로 — 소켓 신호로 다시 읽을 때 옛 검색어·옛 펼침에 굳지 않게
  const argsRef = useRef({ q, oldOpen, recentLimit: recent.limit, oldLimit: old.limit });
  argsRef.current = { q, oldOpen, recentLimit: recent.limit, oldLimit: old.limit };
  const seq = useRef(0);
  const load = useCallback(async (opts: { silent?: boolean; recentLimit?: number; oldLimit?: number } = {}) => {
    const my = ++seq.current;
    const a = argsRef.current;
    const rl = opts.recentLimit ?? a.recentLimit;
    const ol = opts.oldLimit ?? a.oldLimit;
    if (!opts.silent) setLoading(true);
    try {
      const [r, o] = await Promise.all([
        listSaleCandidates(businessId, { q: a.q, limit: rl }),
        a.oldOpen ? listSaleCandidates(businessId, { q: a.q, old: true, limit: ol }) : Promise.resolve(null),
      ]);
      if (my !== seq.current) return;                      // 늦게 온 옛 응답이 새 목록을 덮지 않게
      setRecent({ items: r.items, more: r.has_more, limit: rl });
      setOld(o ? { items: o.items, more: o.has_more, limit: ol } : EMPTY);
      setCounts(r.counts);
      onCounts(r.counts);
      setError(false);
    } catch {
      if (my === seq.current) setError(true);
    } finally {
      if (my === seq.current) setLoading(false);
    }
  }, [businessId, onCounts]);

  useEffect(() => {
    const h = window.setTimeout(() => { void load(); }, q ? 300 : 0);
    return () => window.clearTimeout(h);
  }, [q, load]);
  useEffect(() => { if (oldOpen) void load({ silent: true }); }, [oldOpen, load]);
  const silent = useCallback(() => { void load({ silent: true }); }, [load]);
  useCandidateSignals(businessId, true, silent);

  const visible = oldOpen ? [...recent.items, ...old.items] : recent.items;
  const pickedItems = visible.filter((it) => picked.has(it.id));   // 보이는 줄만 — 사라진 줄은 저절로 빠진다
  const whoOf = (it: SaleInboxItem) => it.who || it.email || it.title || (t('inbox.unknownWho') as string);

  const run = async (act: Act, items: SaleInboxItem[]) => {
    if (busy || !items.length) return;
    setBusy(true); setActionError(null); setDone(null);
    const ok: SaleInboxItem[] = []; const failed: SaleInboxItem[] = [];
    for (const it of items) {
      try {
        await forEachInboxThread(it, (id) => (act === 'promote'
          ? promoteInboxItem(businessId, 'email_thread', id)
          : dismissInboxItem(businessId, 'email_thread', id, { from: 'candidate' })));
        ok.push(it);
      } catch { failed.push(it); }
    }
    if (ok.length) setDone({ act, items: ok });
    if (failed.length) {
      setActionError(t('candidate.partialFail', { total: items.length, ok: ok.length, failed: failed.length }) as string);
    }
    setPicked(new Set(failed.map((it) => it.id)));
    if (!failed.length) setSelectMode(false);
    if (ok.some((it) => it.id === selected?.id)) setSelected(null);
    await load({ silent: true });
    setBusy(false);
  };

  const undo = async () => {
    if (busy || !done || done.act !== 'dismiss') return;
    setBusy(true); setActionError(null);
    let failed = 0;
    for (const it of done.items) {
      try { await forEachInboxThread(it, (id) => restoreInboxItem(businessId, 'email_thread', id, { to: 'candidate' })); } catch { failed += 1; }
    }
    setDone(null);
    if (failed) setActionError(t('candidate.undoFail') as string);
    await load({ silent: true });
    setBusy(false);
  };

  const toggle = (id: string) => setPicked((prev) => {
    const n = new Set(prev);
    if (n.has(id)) n.delete(id); else n.add(id);
    return n;
  });
  const openRegister = (it: SaleInboxItem) => { setActionError(null); setRegisterFor(it); };

  const renderRow = (it: SaleInboxItem) => {
    const who = whoOf(it);
    const showEmail = !!it.email && it.email !== who;
    // 추정 회사는 대개 주소의 도메인 그대로다 — 주소에 이미 보이는 말은 또 적지 않는다
    const company = it.company && !(it.email || '').includes(it.company.name) ? it.company.name : null;
    const promote = () => { void run('promote', [it]); };
    const dismiss = () => { void run('dismiss', [it]); };
    const toggleSum = () => setSumFor((v) => (v === it.id ? null : it.id));
    return (
      <RowWrap key={it.id}>
        <Row data-testid={`sale-candidate-row-${it.ref.id}`}>
          {selectMode && <BulkCheck id={it.id} who={who} checked={picked.has(it.id)} onToggle={toggle} />}
          <RowMain type="button" $sel={selected?.id === it.id} aria-pressed={selected?.id === it.id}
            onClick={() => { if (selectMode) toggle(it.id); else setSelected((v) => (v?.id === it.id ? null : it)); }}>
            <LetterAvatar name={who} size={32} variant="neutral" />
            <RowBody>
              <RowTop>
                <Who><HighlightText text={who} query={q} /></Who>
                {it.needs_reply && <ReplyTag>{t('inbox.needsReply') as string}</ReplyTag>}
                <InboxWhyTag it={it} /><ThreadCountTag it={it} />
                {!!it.note_count && <NoteTag>{t('candidate.notes', { n: it.note_count }) as string}</NoteTag>}
                <At title={it.at ? formatDateTime(it.at) : ''}>{it.at ? formatTimeAgo(it.at) : '—'}</At>
              </RowTop>
              {(showEmail || company) && (
                <Addr>
                  {showEmail && <HighlightText text={it.email || ''} query={q} />}
                  {company && <span>{showEmail ? ' · ' : ''}{company}</span>}
                </Addr>
              )}
              {it.title && <Title><HighlightText text={it.title} query={q} /></Title>}
              <InboxPreviewLine it={it} q={q} />
            </RowBody>
          </RowMain>
          {!selectMode && (
            <Acts>
              <ActionButton tone="primary" size="xs" disabled={busy} data-testid={`sale-candidate-register-${it.ref.id}`}
                onClick={() => openRegister(it)}>{t('action.registerClient') as string}</ActionButton>
              {isPhone ? (
                <OverflowMenu label={t('candidate.more') as string} data-testid={`sale-candidate-more-${it.ref.id}`} items={[
                  { key: 'summary', label: t('mailSummary.title') as string, onClick: toggleSum, testId: 'sale-candidate-summary' },
                  { key: 'promote', label: t('candidate.promote') as string, onClick: promote, disabled: busy, testId: 'sale-candidate-promote' },
                  { key: 'dismiss', label: t('action.notInquiry') as string, onClick: dismiss, disabled: busy, testId: 'sale-candidate-dismiss' },
                ]} />
              ) : (
                <>
                  <ActionButton tone="secondary" size="xs" aria-expanded={sumFor === it.id} data-testid={`sale-candidate-summary-${it.ref.id}`}
                    title={t('mailSummary.openHint') as string} onClick={toggleSum}>{t('mailSummary.open') as string}</ActionButton>
                  <ActionButton tone="secondary" size="xs" disabled={busy} data-testid={`sale-candidate-promote-${it.ref.id}`}
                    onClick={promote}>{t('candidate.promote') as string}</ActionButton>
                  <ActionButton tone="secondary" size="xs" disabled={busy} data-testid={`sale-candidate-dismiss-${it.ref.id}`}
                    title={t('candidate.dismissHint') as string} onClick={dismiss}>{t('action.notInquiry') as string}</ActionButton>
                </>
              )}
            </Acts>
          )}
        </Row>
        {sumFor === it.id && (
          <RowPane data-testid={`sale-candidate-summary-pane-${it.ref.id}`}><MailSummaryBox businessId={businessId} threadId={it.ref.id} /></RowPane>
        )}
      </RowWrap>
    );
  };

  const doneText = done && (done.items.length > 1
    ? t(`candidate.done.${done.act}Many`, { n: done.items.length })
    : t(`candidate.done.${done.act}`, { who: whoOf(done.items[0]) })) as string;

  return (
    <>
      <HeadRow>
        <Hint>{t('candidate.hint') as string}</Hint>
        {visible.length > 0 && (
          <SelectToggle type="button" $on={selectMode} data-testid="sale-candidate-select"
            onClick={() => { setSelectMode((v) => !v); setPicked(new Set()); }}>
            {t(selectMode ? 'inbox.bulk.exit' : 'inbox.bulk.enter') as string}
          </SelectToggle>
        )}
      </HeadRow>

      {actionError && <ErrorBar role="alert">{actionError}</ErrorBar>}
      {done && (
        <DoneBar role="status" data-testid="sale-candidate-done">
          <span>{doneText}</span>
          {done.act === 'dismiss' && <LinkBtn type="button" disabled={busy} data-testid="sale-candidate-undo" onClick={() => { void undo(); }}>{t('candidate.undo') as string}</LinkBtn>}
          {done.act === 'promote' && <LinkBtn type="button" data-testid="sale-candidate-see-inbox" onClick={onOpenInbox}>{t('candidate.seeInbox') as string}</LinkBtn>}
          {done.act === 'registered' && <LinkBtn type="button" onClick={() => tabStore.openInNewTab(`/sale/${done.clientId}`)}>{t('candidate.seeClient') as string}</LinkBtn>}
        </DoneBar>
      )}
      {selectMode && (
        <BarWrap><BulkBar data-testid="sale-candidate-bulkbar">
          <BulkBarLeft>
            <strong>{t('inbox.bulk.selected', { n: pickedItems.length }) as string}</strong>
          </BulkBarLeft>
          <BulkBarRight>
            <BulkBtn type="button" disabled={busy} data-testid="sale-candidate-all"
              onClick={() => setPicked(pickedItems.length === visible.length ? new Set() : new Set(visible.map((it) => it.id)))}>
              {t(pickedItems.length === visible.length ? 'inbox.bulk.clear' : 'inbox.bulk.selectAll') as string}
            </BulkBtn>
            <BulkBtn type="button" $primary disabled={busy || !pickedItems.length} data-testid="sale-candidate-bulk-promote"
              onClick={() => setAsk('promote')}>{t('candidate.promote') as string}</BulkBtn>
            <BulkBtn type="button" disabled={busy || !pickedItems.length} data-testid="sale-candidate-bulk-dismiss"
              onClick={() => setAsk('dismiss')}>{t('action.notInquiry') as string}</BulkBtn>
          </BulkBarRight>
        </BulkBar></BarWrap>
      )}

      {loading && !recent.items.length ? (
        <Center>{t('timeline.loading') as string}</Center>
      ) : error && !visible.length ? (
        <EmptyBox data-testid="sale-candidate-error">
          <EmptyTitle>{t('error.loadFailed') as string}</EmptyTitle>
          <Cta><ActionButton tone="secondary" size="sm" onClick={() => { void load(); }}>{t('action.retry') as string}</ActionButton></Cta>
        </EmptyBox>
      ) : (
        <>
          {recent.items.length === 0 ? (
            <EmptyBox data-testid="sale-candidate-empty">
              <EmptyTitle>{t(q ? 'candidate.empty.searchTitle' : 'candidate.empty.title') as string}</EmptyTitle>
              <EmptyDesc>{t(q ? 'candidate.empty.searchBody' : 'candidate.empty.body') as string}</EmptyDesc>
            </EmptyBox>
          ) : (
            <List data-testid="sale-candidate-list">{recent.items.map(renderRow)}</List>
          )}
          {recent.more && <MoreBtn type="button" onClick={() => { void load({ silent: true, recentLimit: recent.limit + PAGE }); }}>{t('candidate.loadMore') as string}</MoreBtn>}
          {counts.old > 0 && (
            <MoreBtn type="button" aria-expanded={oldOpen} data-testid="sale-candidate-old-toggle" onClick={() => setOldOpen((v) => !v)}>
              {t(oldOpen ? 'candidate.oldHide' : 'candidate.oldShow', { n: counts.old }) as string}
            </MoreBtn>
          )}
          {oldOpen && (old.items.length > 0
            ? <List data-testid="sale-candidate-old-list">{old.items.map(renderRow)}</List>
            : q ? <Center>{t('candidate.empty.searchTitle') as string}</Center> : null)}
          {oldOpen && old.more && <MoreBtn type="button" onClick={() => { void load({ silent: true, oldLimit: old.limit + PAGE }); }}>{t('candidate.loadMore') as string}</MoreBtn>}
        </>
      )}

      <ConfirmDialog
        isOpen={!!ask}
        title={t(ask === 'promote' ? 'candidate.bulkPromoteTitle' : 'candidate.bulkDismissTitle', { n: pickedItems.length }) as string}
        message={t(ask === 'promote' ? 'candidate.bulkPromoteBody' : 'candidate.dismissHint') as string}
        confirmText={t(ask === 'promote' ? 'candidate.promote' : 'action.notInquiry') as string}
        cancelText={t('inquiry.cancel') as string}
        variant="info"
        onClose={() => setAsk(null)}
        onConfirm={() => { const a = ask; setAsk(null); if (a) void run(a, pickedItems); }}
      />
      <ClientPanel
        businessId={businessId}
        clientId={selected?.client_id ?? null}
        inquiry={selected ? inquiryViewOf(selected) : null}
        onClose={() => setSelected(null)}
        onChanged={() => { silent(); onRegistered(); }}
        onRegister={() => { if (selected) openRegister(selected); }}
      />
      {/* 등록 드로어는 패널 뒤에 그린다 — 같은 층이라 DOM 순서가 위아래를 정한다 */}
      <ClientAddDrawer
        open={!!registerFor}
        onClose={() => setRegisterFor(null)}
        businessId={businessId}
        prefill={registerFor ? { name: registerFor.who || undefined, email: registerFor.email || undefined, company: registerFor.company?.name || undefined } : null}
        source={registerFor ? { kind: 'email_thread', id: registerFor.ref.id } : null}
        onDone={(cid) => {
          const it = registerFor;
          if (it && cid) {
            setDone({ act: 'registered', items: [it], clientId: cid });
            setSelected((v) => (v && v.id === it.id ? { ...v, client_id: cid } : v));
          }
          silent(); onRegistered();
        }}
        onOpenExisting={(cid) => tabStore.openInNewTab(`/sale/${cid}`)}
      />
    </>
  );
};

export default InquiryCandidateList;

const HeadRow = styled.div`display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 0 0 10px;`;
const Hint = styled.div`flex: 1; min-width: 0; font-size: 0.75rem; line-height: 1.5; color: #64748B;`;
const BarWrap = styled.div`margin-bottom: 10px;`;
const Acts = styled(RowActions)`flex-shrink: 0; align-self: center; @media (max-width: 640px) { align-self: stretch; }`;
const Addr = styled.div`margin-top: 1px; font-size: 0.75rem; color: #64748B; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;`;
const NoteTag = styled.span`font-size: 0.6875rem; font-weight: 600; color: #0D9488;`;
const Cta = styled.div`margin-top: 14px; display: flex; justify-content: center;`;
const DoneBar = styled.div`
  display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 10px; padding: 8px 12px; border-radius: 8px;
  background: #F0FDFA; border: 1px solid #CCFBF1; color: #115E59; font-size: 0.8125rem; line-height: 1.5;
`;
const LinkBtn = styled.button`
  border: none; background: none; padding: 6px 4px; color: #0F766E; font: inherit; font-weight: 700; cursor: pointer;
  &:hover { text-decoration: underline; }
  &:disabled { opacity: 0.5; cursor: default; }
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: 1px; border-radius: 4px; }
`;
const MoreBtn = styled.button`
  display: block; width: 100%; min-height: 40px; margin: 10px 0; border: 1px dashed #CBD5E1; border-radius: 10px;
  background: transparent; color: #475569; font: inherit; font-size: 0.8125rem; font-weight: 600; cursor: pointer;
  &:hover { background: #F8FAFC; }
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: 1px; }
`;
