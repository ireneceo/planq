// 통계 «PDF 보고서» 버튼 — 페이지 머리(기간 선택 옆) 한 개. 탭 전체를 보고서 한 부로 만든다(Fable 설계 2026-12-15).
//   섹션 CSV 버튼과 역할이 다르다: CSV = 그 표의 원자료, PDF = 남에게 건넬 보고서.
//   만드는 동안 비활성 + «만드는 중…», 실패는 버튼 옆 붉은 한 줄(toast·alert 금지). 폰 폭에선 아이콘만.
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import styled from 'styled-components';
import { fetchStatsPdf, type PdfTab, type RangePreset, type StatsSegment, type TasksFilter } from '../../services/insights';
import { downloadBlob } from '../../utils/download';

interface Props {
  businessId: number;
  tab: PdfTab;
  range: RangePreset;
  segment: StatsSegment;
  tasksFilter?: TasksFilter | null;
}

const PdfReportButton: React.FC<Props> = ({ businessId, tab, range, segment, tasksFilter }) => {
  const { t } = useTranslation('insights');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const run = async () => {
    if (busy) return;
    setBusy(true); setErr(null);
    try {
      const { blob, filename } = await fetchStatsPdf(businessId, tab, range, segment, tasksFilter);
      await downloadBlob(blob, filename);
    } catch (e) {
      const msg = e instanceof Error && e.message === 'too_many'
        ? t('download.pdfTooMany', '잠시 뒤 다시 눌러 주세요 — 1분에 10번까지 만들 수 있어요')
        : t('download.pdfFailed', 'PDF 를 만들지 못했어요. 다시 눌러 주세요');
      setErr(msg as string);
    } finally {
      setBusy(false);
    }
  };

  const label = busy ? t('download.pdfBusy', 'PDF 만드는 중…') : t('download.pdf', 'PDF 보고서');
  return (
    <Wrap>
      {err && <ErrText role="alert">{err}</ErrText>}
      <Btn type="button" onClick={run} disabled={busy} aria-busy={busy} aria-label={label as string} title={label as string} data-testid="stats-pdf-report">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /><path d="M12 12v6" /><polyline points="9 15 12 18 15 15" />
        </svg>
        <BtnText>{label}</BtnText>
      </Btn>
    </Wrap>
  );
};

const Wrap = styled.div`display: inline-flex; align-items: center; gap: 8px; min-width: 0;`;
const Btn = styled.button`
  display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  height: 32px; min-width: 36px; padding: 0 12px; border-radius: 8px;
  background: #FFFFFF; border: 1px solid #CBD5E1; color: #0F172A;
  font: inherit; font-size: 0.8125rem; font-weight: 600; cursor: pointer; white-space: nowrap;
  &:hover:not(:disabled) { border-color: #14B8A6; color: #0F766E; background: #F0FDFA; }
  &:disabled { opacity: 0.6; cursor: progress; }
  &:focus-visible { outline: none; box-shadow: 0 0 0 3px rgba(20, 184, 166, 0.3); }
  @media (max-width: 640px) { padding: 0; width: 36px; height: 36px; }
`;
const BtnText = styled.span`@media (max-width: 640px) { display: none; }`;
const ErrText = styled.span`
  font-size: 0.75rem; color: #B91C1C; max-width: 260px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  @media (max-width: 640px) { max-width: 140px; }
`;

export default PdfReportButton;
