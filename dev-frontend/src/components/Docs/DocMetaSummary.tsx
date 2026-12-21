// components/Docs/DocMetaSummary.tsx — 문서 편집 «분류·연결» 요약 토글 (2026-12-21 PostsPage 에서 뺌)
// 누르면 아래 MetaRow(분류·프로젝트·공개·업무 연결 칸)가 펴진다 — 접어도 MetaRow 는 언마운트하지 않는다(업무 연결 칸이 못 건 업무를 들고 있다).
//   phone — 밴드1 아래 한 줄(폰 · 2026-10-20) / head — 넓은 폭 머리 2줄(DetailHead · 2026-12-21 Fable 설계 C2)
import { useTranslation } from 'react-i18next';
import { MetaSummaryBtn, MetaSummaryLabel, MetaSummaryValue, MetaSummaryChevron } from './PostsPage.styles';
import { DetailHeadSummaryBtn } from '../Layout/DetailHead';

export default function DocMetaSummary({ variant, open, onToggle, value }: {
  variant: 'phone' | 'head'; open: boolean; onToggle: () => void; value: string;
}) {
  const { t } = useTranslation('qdocs');
  const label = t('metaSummary.label', '분류·연결');
  const chevron = (
    <MetaSummaryChevron $open={open} aria-hidden="true">
      <svg width={variant === 'head' ? 12 : 14} height={variant === 'head' ? 12 : 14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
    </MetaSummaryChevron>
  );
  if (variant === 'head') return (
    <DetailHeadSummaryBtn type="button" data-testid="docs-meta-summary" data-pq-writing-hide="" aria-expanded={open} onClick={onToggle}>
      <b>{label}</b><span>{value}</span>{chevron}
    </DetailHeadSummaryBtn>
  );
  return (
    <MetaSummaryBtn type="button" data-testid="docs-meta-summary" data-pq-writing-hide="" aria-expanded={open} onClick={onToggle}>
      <MetaSummaryLabel>{label}</MetaSummaryLabel>
      <MetaSummaryValue>{value}</MetaSummaryValue>
      {chevron}
    </MetaSummaryBtn>
  );
}
