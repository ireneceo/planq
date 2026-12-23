// 번역이 빠진 줄 안내 + [다시 번역] — 2026-12-23 (Irene «어떤 문장들은 번역이 안돼. 너무 많아»)
//   AI 를 쓸 수 없던 동안 번역이 빈 채로 «정상» 처럼 남아 까닭도, 채울 길도 없었다.
//   녹음 중에는 버튼을 두지 않는다 — 다시 되면 서버가 저절로 채운다(q-note live._heal_translations).
import React, { useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { retranslateMissing, type RetranslatedRow } from '../../services/qnote';

export const TranslationFailedMark: React.FC<{ spaced?: boolean }> = ({ spaced }) => {
  const { t } = useTranslation('qnote');
  return <Mark data-testid="qnote-translate-failed">{spaced ? ' ' : ''}{t('page.translateFailed')}</Mark>;
};

interface Props {
  sessionId: number;
  count: number;
  recording: boolean;
  aiUnavailable: boolean;
  onRows: (rows: RetranslatedRow[]) => void;
}

const TranslationGapBar: React.FC<Props> = ({ sessionId, count, recording, aiUnavailable, onRows }) => {
  const { t } = useTranslation('qnote');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<'ai_unavailable' | 'failed' | null>(null);

  if (recording) {
    return aiUnavailable
      ? <Bar role="status" data-testid="qnote-translation-gap"><span>{t('page.translationGap.aiUnavailableLive')}</span></Bar>
      : null;
  }
  if (count === 0) return null;

  const run = async () => {
    setBusy(true);
    setResult(null);
    try {
      for (;;) {
        const r = await retranslateMissing(sessionId);
        if (r.rows.length) onRows(r.rows);
        if (r.reason === 'ai_unavailable') { setResult('ai_unavailable'); break; }
        if (r.remaining <= 0) break;
        if (r.done === 0) { setResult('failed'); break; }
      }
    } catch {
      setResult('failed');
    } finally {
      setBusy(false);
    }
  };

  const text = busy ? t('page.translationGap.working', { count })
    : result === 'ai_unavailable' ? t('page.translationGap.aiUnavailable')
      : result === 'failed' ? t('page.translationGap.failed', { count })
        : t('page.translationGap.count', { count });
  return (
    <Bar role="status" data-testid="qnote-translation-gap">
      <span>{text}</span>
      <RetryBtn type="button" data-testid="qnote-retranslate" disabled={busy} onClick={() => { void run(); }}>
        {t('page.translationGap.retry')}
      </RetryBtn>
    </Bar>
  );
};

export default TranslationGapBar;

const Mark = styled.span`
  color: #94a3b8;
  font-style: italic;
`;
export const Bar = styled.div`
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  margin: 12px 32px 0; padding: 10px 14px;
  background: #fffbeb; color: #92400e; border: 1px solid #fde68a; border-radius: 8px;
  font-size: 0.8125rem;
  & > span { min-width: 0; }
  @media (max-width: 768px) { margin: 12px 16px 0; }
`;
export const RetryBtn = styled.button`
  flex-shrink: 0; min-height: 32px; padding: 0 12px;
  background: #ffffff; color: #92400e; border: 1px solid #fcd34d; border-radius: 8px;
  font-size: 0.8125rem; font-weight: 600; cursor: pointer; white-space: nowrap;
  &:hover:not(:disabled) { background: #fef3c7; }
  &:disabled { opacity: 0.6; cursor: default; }
`;
