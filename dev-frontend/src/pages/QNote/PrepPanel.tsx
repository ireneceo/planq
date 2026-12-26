// 미팅 준비 패널 — 사전 메모(메모 / 물어볼 것) · 자료 (2026-12-14 · Fable DESIGN-READY · docs/QNOTE_MEETING_PREP_DESIGN.md)
//
// Irene: «미팅이나 상담을 위해 미리 녹음 준비하면서 내용을 입력해두거나 문서를 연결하면 미팅하면서 보게 … 채팅을 사전메모로».
//
// 한 벌을 껍데기만 바꿔 쓴다 — 준비 화면 본문(가운데) · 녹음 중 데스크탑 옆 패널 · 태블릿/폰 DetailDrawer 안.
// 나만 본다(생성자만 — 서버 prep_notes 라우트). 자료는 새로 붙이지 않고 설정 창의 자료 카드(onAddMaterial)를 연다.
import React, { useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { isEnterAction } from '../../utils/imeKey';
import { SegmentedToggle, SegmentedBtn } from '../../components/Common/segmentedToggle';
import OverflowMenu, { type OverflowItem } from '../../components/Common/OverflowMenu';
import { getDocumentText, openDocumentOriginal, type PrepDocText, type PrepItem, type PrepKind } from '../../services/qnotePrep';
import type { QNoteSession, QNoteDocument } from '../../services/qnote';
import type { PrepNotesApi } from './usePrepNotes';
import { tabStore } from '../../stores/tabStore';
import { useDraftKey, useDraftText } from '../../hooks/useDraftText';

export type PrepTab = 'notes' | 'materials';

interface Props {
  api: PrepNotesApi;
  session: QNoteSession;
  /** prepare = 녹음 전 가운데 본문 · live = 녹음 중 옆 패널/드로어 */
  variant: 'prepare' | 'live';
  /** 녹음 중 적은 항목에 붙일 녹음 경과 초(지금까지의 마지막 발화 끝) — 녹음 전이면 null */
  nowSeconds?: () => number | null;
  /** «12:40 에 적음» 을 누르면 그 시각 발화로 */
  onJumpToSeconds?: (sec: number) => void;
  onAddMaterial?: () => void;
  /** 드로어·옆 패널 닫기 — 있으면 머리 오른쪽에 ✕ */
  onClose?: () => void;
}

const fmtSec = (s: number) => {
  const m = Math.floor(s / 60);
  const ss = Math.floor(s % 60);
  return `${m}:${String(ss).padStart(2, '0')}`;
};

const ERR: Record<string, string> = {
  limit_reached: 'prep.limit',
  text_too_long: 'prep.tooLong',
};

const PrepPanel: React.FC<Props> = ({ api, session, variant, nowSeconds, onJumpToSeconds, onAddMaterial, onClose }) => {
  const { t } = useTranslation('qnote');
  const [tab, setTab] = useState<PrepTab>('notes');
  const [kind, setKind] = useState<PrepKind>('ask');
  const draft = useDraftText(useDraftKey('qnote-prep-input', session.id, session.business_id));
  const value = draft.text;
  const [sending, setSending] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editValue, setEditValue] = useState('');
  const listRef = useRef<HTMLDivElement>(null);
  const { list, error, setError } = api;
  const items = list.items;
  const docs: QNoteDocument[] = session.documents || [];
  const pasted = (session.pasted_context || '').trim();
  const brief = (session.brief || '').trim();
  const materialsCount = docs.length + (pasted ? 1 : 0) + (brief ? 1 : 0);

  // 새 항목은 맨 아래 — 보이게 내린다
  const lastId = items.length ? items[items.length - 1].id : null;
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lastId]);

  const submit = async () => {
    const text = value.trim();
    if (!text || sending) return;
    setSending(true);
    const ok = await api.add(kind, text, variant === 'live' ? (nowSeconds?.() ?? null) : null);
    setSending(false);
    if (ok) draft.clear();   // 저장 성공에만 비운다
  };

  const saveEdit = async (it: PrepItem) => {
    const text = editValue.trim();
    if (!text) { setEditingId(null); return; }
    if (text !== it.text) await api.update(it.id, { text });
    setEditingId(null);
  };

  const menuFor = (it: PrepItem, idx: number): OverflowItem[] => [
    {
      key: 'kind',
      label: it.kind === 'ask' ? t('prep.item.toNote') : t('prep.item.toAsk'),
      onClick: () => { void api.update(it.id, { kind: it.kind === 'ask' ? 'note' : 'ask' }); },
    },
    { key: 'edit', label: t('prep.item.edit'), onClick: () => { setEditingId(it.id); setEditValue(it.text); } },
    { key: 'up', label: t('prep.item.moveUp'), disabled: idx === 0, onClick: () => { void api.move(it.id, -1); } },
    { key: 'down', label: t('prep.item.moveDown'), disabled: idx === items.length - 1, onClick: () => { void api.move(it.id, 1); } },
    { key: 'del', label: t('prep.item.delete'), danger: true, dividerBefore: true, onClick: () => { void api.remove(it.id); } },
  ];

  const placeholder = variant === 'live' ? t('prep.input.placeholderLive') : t('prep.input.placeholderBefore');

  return (
    <Wrap data-testid="qnote-prep-panel" data-variant={variant}>
      <Head>
        <SegmentedToggle role="tablist">
          <SegmentedBtn type="button" role="tab" $active={tab === 'notes'} aria-selected={tab === 'notes'}
            data-testid="qnote-prep-tab-notes" onClick={() => setTab('notes')}>
            {t('prep.tab.notes', { count: items.length })}
          </SegmentedBtn>
          <SegmentedBtn type="button" role="tab" $active={tab === 'materials'} aria-selected={tab === 'materials'}
            data-testid="qnote-prep-tab-materials" onClick={() => setTab('materials')}>
            {t('prep.tab.materials', { count: materialsCount })}
          </SegmentedBtn>
        </SegmentedToggle>
        <Private title={t('prep.privateHint') as string}>
          <LockIcon aria-hidden="true" />
          {t('prep.private')}
        </Private>
        {onClose && (
          <CloseBtn type="button" onClick={onClose} aria-label={t('prep.close') as string} title={t('prep.close') as string}
            data-testid="qnote-prep-close">✕</CloseBtn>
        )}
      </Head>

      {tab === 'notes' && (
        <>
          <List ref={listRef} data-testid="qnote-prep-list">
            {items.length === 0 && api.loaded && (
              <Empty>
                <EmptyTitle>{t('prep.empty.title')}</EmptyTitle>
                <EmptyBody>{t('prep.empty.body')}</EmptyBody>
              </Empty>
            )}
            {items.map((it, idx) => (
              <Item key={it.id} data-testid="qnote-prep-item" data-kind={it.kind} $checked={it.kind === 'ask' && it.checked}>
                {it.kind === 'ask' ? (
                  <Check type="checkbox" checked={it.checked} data-testid="qnote-prep-check"
                    aria-label={t('prep.item.checkAria', { text: it.text }) as string}
                    onChange={(e) => { void api.update(it.id, { checked: e.target.checked }); }} />
                ) : (
                  <Dot aria-hidden="true">·</Dot>
                )}
                <ItemBody>
                  {editingId === it.id ? (
                    // draft-exempt: 한 줄 고치기 — 칸을 떠나면(blur) 바로 저장한다
                    <EditInput autoFocus value={editValue} maxLength={2000}
                      onChange={(e) => setEditValue(e.target.value)}
                      onBlur={() => { void saveEdit(it); }}
                      onKeyDown={(e) => {
                        if (isEnterAction(e)) { e.preventDefault(); void saveEdit(it); }
                        if (e.key === 'Escape') setEditingId(null);
                      }} />
                  ) : (
                    <ItemText onDoubleClick={() => { setEditingId(it.id); setEditValue(it.text); }}>{it.text}</ItemText>
                  )}
                  <ItemMeta>
                    <KindTag $ask={it.kind === 'ask'}>{it.kind === 'ask' ? t('prep.kind.ask') : t('prep.kind.note')}</KindTag>
                    {it.at_seconds != null && (
                      <AtChip type="button" disabled={!onJumpToSeconds}
                        onClick={() => onJumpToSeconds?.(it.at_seconds as number)}>
                        {t('prep.addedAt', { time: fmtSec(it.at_seconds) })}
                      </AtChip>
                    )}
                  </ItemMeta>
                </ItemBody>
                <OverflowMenu label={t('prep.item.more') as string} items={menuFor(it, idx)} />
              </Item>
            ))}
          </List>
          {error && (
            <ErrRow role="alert">
              {t(ERR[error] || 'prep.failed')}
              <ErrClose type="button" onClick={() => setError(null)} aria-label={t('prep.close') as string}>✕</ErrClose>
            </ErrRow>
          )}
          <InputBar data-testid="qnote-prep-input">
            <KindToggle>
              <SegmentedBtn type="button" $active={kind === 'ask'} onClick={() => setKind('ask')} data-testid="qnote-prep-kind-ask">
                {t('prep.kind.ask')}
              </SegmentedBtn>
              <SegmentedBtn type="button" $active={kind === 'note'} onClick={() => setKind('note')} data-testid="qnote-prep-kind-note">
                {t('prep.kind.note')}
              </SegmentedBtn>
            </KindToggle>
            <Input {...draft.bind} maxLength={2000} placeholder={placeholder as string}
              data-testid="qnote-prep-text"
              onKeyDown={(e) => { if (isEnterAction(e)) { e.preventDefault(); void submit(); } }} />
            <SendBtn type="button" disabled={!value.trim() || sending} onClick={() => { void submit(); }} data-testid="qnote-prep-send">
              {t('prep.send')}
            </SendBtn>
          </InputBar>
        </>
      )}

      {tab === 'materials' && (
        <Materials session={session} docs={docs} pasted={pasted} brief={brief} onAddMaterial={onAddMaterial} />
      )}
    </Wrap>
  );
};

// ─── 자료 탭 ───
const Materials: React.FC<{
  session: QNoteSession; docs: QNoteDocument[]; pasted: string; brief: string; onAddMaterial?: () => void;
}> = ({ session, docs, pasted, brief, onAddMaterial }) => {
  const { t } = useTranslation('qnote');
  const [open, setOpen] = useState<string | null>(null);
  const [text, setText] = useState<PrepDocText | null>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'error' | 'not_indexed'>('idle');

  const openDoc = async (d: QNoteDocument) => {
    const key = `d${d.id}`;
    if (open === key) { setOpen(null); return; }
    setOpen(key); setText(null); setState('loading');
    try {
      setText(await getDocumentText(session.id, d.id));
      setState('idle');
    } catch (e) {
      setState((e as { code?: string }).code === 'not_indexed' ? 'not_indexed' : 'error');
    }
  };

  const openOriginal = (d: QNoteDocument) => {
    if (d.source_type === 'url' && d.source_url) { window.open(d.source_url, '_blank', 'noopener'); return; }
    // Q file 원본은 Q file 미리보기(보는 사람 권한으로 다시 판정) — 탭 모드면 새 탭, 녹음 탭은 그대로 남는다
    if (d.workspace_file_id) { tabStore.openInNewTab(`/files?file=${d.workspace_file_id}`); return; }
    void openDocumentOriginal(session.id, d.id).catch(() => setState('error'));
  };

  return (
    <MatWrap data-testid="qnote-prep-materials">
      {onAddMaterial && (
        <AddMatBtn type="button" onClick={onAddMaterial} data-testid="qnote-prep-add-material">＋ {t('prep.materials.add')}</AddMatBtn>
      )}
      {brief && (
        <MatItem>
          <MatRow type="button" onClick={() => setOpen(open === 'brief' ? null : 'brief')}>
            <MatName>{t('prep.materials.brief')}</MatName>
          </MatRow>
          {open === 'brief' && <MatText>{brief}</MatText>}
        </MatItem>
      )}
      {pasted && (
        <MatItem>
          <MatRow type="button" onClick={() => setOpen(open === 'pasted' ? null : 'pasted')}>
            <MatName>{t('prep.materials.pasted')}</MatName>
          </MatRow>
          {open === 'pasted' && <MatText>{pasted}</MatText>}
        </MatItem>
      )}
      {docs.map((d) => (
        <MatItem key={d.id} data-testid="qnote-prep-doc">
          <MatRow type="button" onClick={() => { void openDoc(d); }}>
            <MatName>{d.title || d.original_filename || d.source_url}</MatName>
            {d.status !== 'indexed' && d.status !== 'failed' && <MatState>{t('prep.materials.indexing')}</MatState>}
          </MatRow>
          <MatActions>
            <LinkBtn type="button" onClick={() => { void openDoc(d); }}>{t('prep.materials.viewText')}</LinkBtn>
            <LinkBtn type="button" onClick={() => openOriginal(d)} data-testid="qnote-prep-doc-original">{t('prep.materials.openOriginal')}</LinkBtn>
          </MatActions>
          {open === `d${d.id}` && (
            state === 'loading' ? <MatHint>…</MatHint>
              : state === 'not_indexed' ? <MatHint>{t('prep.materials.indexing')}</MatHint>
              : state === 'error' ? <MatHint>{t('prep.materials.noText')}</MatHint>
              : text ? <MatText data-testid="qnote-prep-doc-text">{text.text || t('prep.materials.noText')}</MatText> : null
          )}
        </MatItem>
      ))}
      {docs.length === 0 && !pasted && !brief && <Empty><EmptyBody>{t('prep.materials.empty')}</EmptyBody></Empty>}
    </MatWrap>
  );
};

export default PrepPanel;

// ─── 모양 ───
const Wrap = styled.div`
  display: flex;
  flex-direction: column;
  min-height: 0;
  flex: 1;
  background: #ffffff;
`;
const Head = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 16px;
  border-bottom: 1px solid #f1f5f9;
  flex-shrink: 0;
`;
const Private = styled.span`
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 0.75rem;
  color: #64748b;
  white-space: nowrap;
`;
const LockIcon = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" />
  </svg>
);
const CloseBtn = styled.button`
  width: 36px;
  height: 36px;
  border: none;
  background: transparent;
  color: #64748b;
  border-radius: 8px;
  cursor: pointer;
  &:hover { background: #f1f5f9; }
`;
const List = styled.div`
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 8px 12px;
  display: flex;
  flex-direction: column;
  gap: 2px;
`;
const Empty = styled.div`
  margin: auto;
  padding: 24px 16px;
  text-align: center;
  max-width: 420px;
`;
const EmptyTitle = styled.div`
  font-size: 0.875rem;
  font-weight: 600;
  color: #0f172a;
  margin-bottom: 6px;
`;
const EmptyBody = styled.div`
  font-size: 0.8125rem;
  color: #64748b;
  line-height: 1.5;
`;
const Item = styled.div<{ $checked?: boolean }>`
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 8px 6px;
  border-radius: 8px;
  &:hover { background: #f8fafc; }
  ${(p) => p.$checked ? 'opacity: 0.6;' : ''}
`;
// 체크 칸 — 기본 체크박스를 키워 쓴다(높이 숫자를 따로 박지 않는다)
const Check = styled.input.attrs({ type: 'checkbox' })`
  flex-shrink: 0;
  margin: 4px;
  padding: 0;
  transform: scale(1.3);
  accent-color: #F43F5E;
  cursor: pointer;
`;
const Dot = styled.span`
  width: 18px;
  text-align: center;
  flex-shrink: 0;
  color: #94a3b8;
  font-weight: 700;
`;
const ItemBody = styled.div`
  flex: 1;
  min-width: 0;
`;
const ItemText = styled.div`
  font-size: 0.875rem;
  color: #0f172a;
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-word;
`;
const EditInput = styled.input`
  width: 100%;
  font-size: 0.875rem;
  padding: 4px 8px;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  outline: none;
  &:focus { border-color: #F43F5E; }
`;
const ItemMeta = styled.div`
  display: flex;
  gap: 6px;
  margin-top: 3px;
  align-items: center;
`;
const KindTag = styled.span<{ $ask?: boolean }>`
  font-size: 0.6875rem;
  color: ${(p) => (p.$ask ? '#be123c' : '#64748b')};
`;
const AtChip = styled.button`
  font-size: 0.6875rem;
  color: #475569;
  background: #f1f5f9;
  border: none;
  border-radius: 999px;
  padding: 1px 8px;
  cursor: pointer;
  &:disabled { cursor: default; }
`;
const ErrRow = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 12px 6px;
  padding: 6px 10px;
  font-size: 0.75rem;
  color: #b91c1c;
  background: #fef2f2;
  border-radius: 6px;
`;
const ErrClose = styled.button`
  margin-left: auto;
  border: none;
  background: transparent;
  color: inherit;
  cursor: pointer;
`;
const InputBar = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  margin: 0 12px 12px;
  margin-bottom: calc(12px + var(--pq-safe-bottom, 0px));
  /* 데스크탑 우하단 대화 버튼(FAB)이 [넣기] 를 덮었다(2026-12-14 실측 1280 — 누르면 FAB 가 눌림).
     ≤1024 는 노트 상세에서 FAB 가 숨는다(RightDock onBottomBarScreen). 노트에게 묻기·질문 입력줄과 같은 계약 */
  @media (min-width: 1025px) { margin-right: var(--pq-fab-clearance, 88px); }
  padding: 8px 10px;
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  flex-shrink: 0;
`;
const KindToggle = styled(SegmentedToggle)`
  @media (max-width: 640px) {
    flex-basis: 100%;
    & > button { flex: 1; }
  }
`;
const Input = styled.input`
  flex: 1 1 120px;
  min-width: 120px;  /* 알약·[넣기] 옆에 자리가 없으면 아랫줄로 — 0 이면 16px 로 눌렸다(2026-12-25) */
  border: none;
  outline: none;
  font-size: 0.875rem;
  padding: 8px 6px;
  color: #0f172a;
  background: transparent;
  &::placeholder { color: #94a3b8; }
`;
const SendBtn = styled.button`
  padding: 8px 14px;
  font-size: 0.8125rem;
  font-weight: 600;
  color: #ffffff;
  background: #F43F5E;
  border: none;
  border-radius: 6px;
  cursor: pointer;
  white-space: nowrap;
  &:hover:not(:disabled) { background: #E11D48; }
  &:disabled { opacity: 0.45; cursor: default; }
`;
const MatWrap = styled.div`
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
`;
const AddMatBtn = styled.button`
  align-self: flex-start;
  padding: 6px 12px;
  font-size: 0.8125rem;
  color: #0f172a;
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 6px;
  cursor: pointer;
  &:hover { background: #f8fafc; }
`;
const MatItem = styled.div`
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  padding: 8px 10px;
`;
const MatRow = styled.button`
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  border: none;
  background: transparent;
  padding: 0;
  text-align: left;
  cursor: pointer;
`;
const MatName = styled.span`
  flex: 1;
  min-width: 0;
  font-size: 0.8125rem;
  font-weight: 600;
  color: #0f172a;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;
const MatState = styled.span`
  font-size: 0.6875rem;
  color: #64748b;
`;
const MatActions = styled.div`
  display: flex;
  gap: 12px;
  margin-top: 4px;
`;
const LinkBtn = styled.button`
  border: none;
  background: transparent;
  padding: 0;
  font-size: 0.75rem;
  color: #475569;
  text-decoration: underline;
  cursor: pointer;
`;
const MatText = styled.div`
  margin-top: 8px;
  max-height: 50vh;
  overflow-y: auto;
  font-size: 0.8125rem;
  line-height: 1.6;
  color: #334155;
  white-space: pre-wrap;
  word-break: break-word;
  background: #f8fafc;
  border-radius: 6px;
  padding: 8px 10px;
`;
const MatHint = styled.div`
  margin-top: 6px;
  font-size: 0.75rem;
  color: #64748b;
`;
