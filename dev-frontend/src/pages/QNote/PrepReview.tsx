// 끝난 노트 «준비한 것 점검» (2026-12-14 · docs/QNOTE_MEETING_PREP_DESIGN.md §2.5·§3.4)
//   물어볼 것 × 녹취 → 다룸 / 일부 / 안 다룸 + 근거 칩. 사람이 누른 체크와 AI 판정은 따로 보인다.
//   판정은 손으로 고칠 수 있고(다시 점검해도 안 덮음), 모르는 판정 값은 칩 없이 그린다(상태값 규약).
//   요약 프롬프트는 건드리지 않는다 — 내 메모는 요약·문서·공개 링크에 섞이지 않는다.
import React, { useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import OverflowMenu from '../../components/Common/OverflowMenu';
import type { PrepNotesApi } from './usePrepNotes';
import type { PrepAiStatus } from '../../services/qnotePrep';

interface Props {
  api: PrepNotesApi;
  /** 녹취 블록으로 가는 함수 — 화면에 없으면 null(칩은 글로만) */
  resolveJump: (utteranceId: number) => (() => void) | null;
  /** 요약이 있는가 — 있고 아직 점검 전이면 한 번 저절로 점검한다 */
  hasSummary: boolean;
  /** 사전 메모·자료 묶음을 펼쳐 볼 때(패널) */
  renderPanel: () => React.ReactNode;
}

const KNOWN: PrepAiStatus[] = ['covered', 'partial', 'missed'];
const ERR: Record<string, string> = {
  empty_transcript: 'prep.review.errEmpty',
  ai_budget_blocked: 'prep.review.errBudget',
  rate_limited: 'prep.review.errRate',
  rate_limited_daily: 'prep.review.errRate',
};

const PrepReview: React.FC<Props> = ({ api, resolveJump, hasSummary, renderPanel }) => {
  const { t } = useTranslation('qnote');
  const [open, setOpen] = useState(true);
  const [showPanel, setShowPanel] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const autoRan = useRef(false);
  const asks = api.list.items.filter((i) => i.kind === 'ask');
  const notesCount = api.list.items.length - asks.length;
  const unchecked = asks.filter((a) => !a.ai_status && !a.ai_edited);

  // 요약이 생긴 뒤 아직 판정 없는 물어볼 것이 있으면 한 번만 저절로(요약과 같이 돈다 — 설계 §2.5)
  useEffect(() => {
    if (autoRan.current || !api.loaded || !hasSummary || unchecked.length === 0 || api.checking) return;
    autoRan.current = true;
    void api.check().then((code) => { if (code) setErr(code); });
  }, [api, hasSummary, unchecked.length]);

  if (!api.loaded || api.list.items.length === 0) return null;

  const count = (s: PrepAiStatus) => asks.filter((a) => a.ai_status === s).length;
  const run = async () => { setErr(null); const code = await api.check(); if (code) setErr(code); };
  const copyMissed = async () => {
    const txt = asks.filter((a) => a.ai_status === 'missed').map((a) => `- ${a.text}`).join('\n');
    try { await navigator.clipboard.writeText(txt); setCopied(true); window.setTimeout(() => setCopied(false), 1500); } catch { /* 복사 불가 기기 */ }
  };

  return (
    <Box data-testid="qnote-prep-review">
      <HeadBtn type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        <Chevron $open={open}>▸</Chevron>
        <Title>{t('prep.review.title')}</Title>
        {asks.length > 0 && (
          <Counts>{t('prep.review.counts', { total: asks.length, covered: count('covered'), partial: count('partial'), missed: count('missed') })}</Counts>
        )}
        <Private>{t('prep.private')}</Private>
      </HeadBtn>
      {open && (
        <Body>
          {asks.length > 0 && (
            <>
              {asks.map((a) => {
                const st = KNOWN.includes(a.ai_status as PrepAiStatus) ? (a.ai_status as PrepAiStatus) : null;
                return (
                  <Row key={a.id} data-testid="qnote-prep-review-item" data-status={st || ''}>
                    <Check type="checkbox" checked={a.checked} aria-label={t('prep.item.checkAria', { text: a.text }) as string}
                      onChange={(e) => { void api.update(a.id, { checked: e.target.checked }); }} />
                    <RowBody>
                      <RowTop>
                        <RowText>{a.text}</RowText>
                        {st && <StatusChip $s={st} data-testid="qnote-prep-status">{t(`prep.review.${st}`)}</StatusChip>}
                        {a.ai_edited && <Edited>{t('prep.review.edited')}</Edited>}
                        <OverflowMenu label={t('prep.review.fix') as string} items={[
                          ...KNOWN.map((s) => ({
                            key: s, label: t(`prep.review.${s}`) as string, checked: st === s, groupLabel: s === 'covered' ? (t('prep.review.fix') as string) : undefined,
                            onClick: () => { void api.update(a.id, { ai_status: s }); },
                          })),
                          { key: 'clear', label: t('prep.review.clear') as string, dividerBefore: true, onClick: () => { void api.update(a.id, { ai_status: '' }); } },
                        ]} />
                      </RowTop>
                      {a.ai_citations.length > 0 && (
                        <Cites>
                          {a.ai_citations.map((c) => {
                            const jump = resolveJump(c.utterance_id);
                            const label = `${c.speaker}${c.time ? ` · ${c.time}` : ''}${c.quote ? ` — “${c.quote}”` : ''}`;
                            return jump
                              ? <Cite key={c.utterance_id} as="button" type="button" $link onClick={jump}>{label}</Cite>
                              : <Cite key={c.utterance_id}>{label}</Cite>;
                          })}
                        </Cites>
                      )}
                    </RowBody>
                  </Row>
                );
              })}
              <Foot>
                <SmallBtn type="button" disabled={api.checking} onClick={() => { void run(); }} data-testid="qnote-prep-run-check">
                  {api.checking ? t('prep.review.running') : t('prep.review.run')}
                </SmallBtn>
                {count('missed') > 0 && (
                  <SmallBtn type="button" onClick={() => { void copyMissed(); }}>
                    {copied ? t('prep.review.copied') : t('prep.review.copyMissed')}
                  </SmallBtn>
                )}
                {err && <Err role="alert">{t(ERR[err] || 'prep.review.failed')}</Err>}
              </Foot>
            </>
          )}
          <MoreBtn type="button" onClick={() => setShowPanel((v) => !v)} aria-expanded={showPanel} data-testid="qnote-prep-review-more">
            {showPanel ? '▾' : '▸'} {t('prep.review.notesMaterials', { notes: notesCount })}
          </MoreBtn>
          {showPanel && <PanelBox>{renderPanel()}</PanelBox>}
        </Body>
      )}
    </Box>
  );
};

export default PrepReview;

const Box = styled.section`
  margin: 12px 32px 0;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  background: #ffffff;
  @media (max-width: 1024px) { margin: 12px 16px 0; }
`;
const HeadBtn = styled.button`
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 10px 14px;
  border: none;
  background: transparent;
  text-align: left;
  cursor: pointer;
  flex-wrap: wrap;
`;
const Chevron = styled.span<{ $open: boolean }>`
  display: inline-block;
  color: #64748b;
  transform: rotate(${(p) => (p.$open ? '90deg' : '0deg')});
  transition: transform 0.15s ease;
`;
const Title = styled.span`
  font-size: 0.875rem;
  font-weight: 700;
  color: #0f172a;
`;
const Counts = styled.span`
  font-size: 0.75rem;
  color: #475569;
`;
const Private = styled.span`
  margin-left: auto;
  font-size: 0.6875rem;
  color: #64748b;
`;
const Body = styled.div`
  padding: 0 14px 12px;
  display: flex;
  flex-direction: column;
  gap: 6px;
`;
const Row = styled.div`
  display: flex;
  gap: 8px;
  align-items: flex-start;
  padding: 6px 0;
  border-top: 1px solid #f1f5f9;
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
const RowBody = styled.div`
  flex: 1;
  min-width: 0;
`;
const RowTop = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
`;
const RowText = styled.span`
  flex: 1;
  min-width: 140px;
  font-size: 0.8125rem;
  color: #0f172a;
  word-break: break-word;
`;
const STATUS_COLOR: Record<PrepAiStatus, [string, string]> = {
  covered: ['#ecfdf5', '#047857'],
  partial: ['#fffbeb', '#b45309'],
  missed: ['#f1f5f9', '#475569'],
};
const StatusChip = styled.span<{ $s: PrepAiStatus }>`
  font-size: 0.6875rem;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 999px;
  background: ${(p) => STATUS_COLOR[p.$s][0]};
  color: ${(p) => STATUS_COLOR[p.$s][1]};
  white-space: nowrap;
`;
const Edited = styled.span`
  font-size: 0.6875rem;
  color: #94a3b8;
`;
const Cites = styled.div`
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-top: 4px;
`;
const Cite = styled.span<{ $link?: boolean }>`
  font-size: 0.75rem;
  color: #475569;
  background: none;
  border: none;
  padding: 0;
  text-align: left;
  cursor: ${(p) => (p.$link ? 'pointer' : 'default')};
  ${(p) => (p.$link ? '&:hover { text-decoration: underline; }' : '')}
`;
const Foot = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  padding-top: 6px;
`;
const SmallBtn = styled.button`
  padding: 6px 12px;
  font-size: 0.75rem;
  color: #0f172a;
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 6px;
  cursor: pointer;
  &:hover:not(:disabled) { background: #f8fafc; }
  &:disabled { opacity: 0.6; cursor: default; }
`;
const Err = styled.span`
  font-size: 0.75rem;
  color: #b91c1c;
`;
const MoreBtn = styled.button`
  align-self: flex-start;
  border: none;
  background: transparent;
  padding: 4px 0;
  font-size: 0.75rem;
  color: #475569;
  cursor: pointer;
`;
const PanelBox = styled.div`
  display: flex;
  flex-direction: column;
  height: 420px;
  max-height: 60vh;
  border: 1px solid #f1f5f9;
  border-radius: 8px;
  overflow: hidden;
`;
