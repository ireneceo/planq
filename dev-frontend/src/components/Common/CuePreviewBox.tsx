// «먼저 보여 주고 [적용] 때만 저장» — Cue 가 있던 내용을 바꾸는 자리의 한 가지 모양 (docs/CUE_UNIFY_DESIGN.md 5-4 · 2026-12-24).
//   쓰는 곳: 보고서 요약(전·후 비교) · 프로젝트 캔버스 채우기(넣을 칸 목록 = children).
//   저장은 부르는 쪽 onApply 에서만 한다. [버리기] 는 아무것도 바꾸지 않는다.
import { useEffect, useRef, type ReactNode } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import ActionButton from './ActionButton';
import CueStar from './CueStar';

interface Props {
  title?: string;
  /** 지금 있는 글 — 있으면 «지금 내용 / Cue 가 쓴 내용» 두 칸, 비어 있으면 새 글만 */
  before?: string | null;
  after?: string;
  children?: ReactNode;
  busy?: boolean;
  error?: string | null;
  onApply: () => void;
  onDiscard: () => void;
  testId?: string;
}

export default function CuePreviewBox({ title, before, after, children, busy, error, onApply, onDiscard, testId = 'cue-preview' }: Props) {
  const { t } = useTranslation('common');
  const ref = useRef<HTMLDivElement>(null);
  const had = !!(before && before.trim());
  // 만든 글이 화면 밖에 생기면 «아무 일도 안 일어남» 으로 읽힌다 — 나타날 때 한 번 보이는 자리로
  useEffect(() => { ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, []);
  return (
    <Box ref={ref} role="region" aria-label={title || (t('cuePreview.made') as string)} data-testid={testId}>
      {title && <Head><CueStar size={12} />{title}</Head>}
      {after !== undefined && (
        <Cols $two={had}>
          {had && <Col><Label>{t('cuePreview.now')}</Label><Text data-testid={`${testId}-before`}>{before}</Text></Col>}
          <Col $new><Label>{t('cuePreview.made')}</Label><Text data-testid={`${testId}-after`}>{after}</Text></Col>
        </Cols>
      )}
      {children}
      {error && <Err role="alert">{error}</Err>}
      <Foot>
        <Note>{t('cuePreview.keepNote')}</Note>
        <ActionButton tone="secondary" size="sm" disabled={busy} onClick={onDiscard} data-testid={`${testId}-discard`}>{t('cuePreview.discard')}</ActionButton>
        <ActionButton tone="primary" size="sm" loading={busy} disabled={busy} onClick={onApply} data-testid={`${testId}-apply`}>{t('cuePreview.apply')}</ActionButton>
      </Foot>
    </Box>
  );
}

const Box = styled.div`
  border: 1px solid #FECDD3; background: #FFF9FA; border-radius: 10px; padding: 12px;
  display: flex; flex-direction: column; gap: 10px; margin-bottom: 10px;
`;
const Head = styled.div`
  display: flex; align-items: center; gap: 6px; font-size: 0.8125rem; font-weight: 700; color: #0F172A;
  svg { color: #F43F5E; }
`;
const Cols = styled.div<{ $two: boolean }>`
  display: grid; gap: 10px; grid-template-columns: ${(p) => (p.$two ? 'minmax(0,1fr) minmax(0,1fr)' : 'minmax(0,1fr)')};
  @media (max-width: 768px) { grid-template-columns: minmax(0,1fr); }
`;
const Col = styled.div<{ $new?: boolean }>`
  min-width: 0; background: #FFFFFF; border: 1px solid ${(p) => (p.$new ? '#99F6E4' : '#E2E8F0')}; border-radius: 8px; padding: 10px 12px;
`;
const Label = styled.div`font-size: 0.75rem; font-weight: 700; color: #64748B; margin-bottom: 4px;`;
const Text = styled.div`
  font-size: 0.8125rem; line-height: 1.6; color: #334155; white-space: pre-wrap; overflow-wrap: anywhere;
  max-height: 320px; overflow-y: auto;
`;
const Err = styled.div`font-size: 0.8125rem; color: #B91C1C;`;
const Foot = styled.div`display: flex; align-items: center; justify-content: flex-end; gap: 8px; flex-wrap: wrap;`;
const Note = styled.span`flex: 1 1 160px; min-width: 0; font-size: 0.75rem; color: #64748B; @media (max-width: 640px) { flex-basis: 100%; }`;
