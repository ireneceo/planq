// 캔버스 «Cue 채우기» 미리보기 — 빈 칸에 들어갈 글을 칸 이름과 함께 보여 준다. 저장은 [적용] 에서만(부르는 쪽).
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import CuePreviewBox from '../../../components/Common/CuePreviewBox';
import type { CanvasDraft, StrategyKey } from '../../../services/projectCanvas';

const FIELDS: { key: StrategyKey; label: string }[] = [
  { key: 'context', label: 'canvas.context.label' }, { key: 'goal', label: 'canvas.goal.label' }, { key: 'key_question', label: 'canvas.keyQuestion.label' },
  { key: 'governing_thought', label: 'canvas.governing.label' }, { key: 'approach', label: 'canvas.approach.label' },
];

export default function CanvasDraftPreview({ draft, busy, error, onApply, onDiscard }: { draft: CanvasDraft; busy: boolean; error: string | null; onApply: () => void; onDiscard: () => void }) {
  const { t } = useTranslation('qproject');
  return (
    <CuePreviewBox title={t('canvas.ai.previewTitle') as string} busy={busy} error={error} onApply={onApply} onDiscard={onDiscard} testId="canvas-cue-preview">
      <List>
        {FIELDS.filter((f) => draft.strategy[f.key]).map((f) => (
          <Row key={f.key}><Name>{t(f.label)}</Name><Val>{draft.strategy[f.key]}</Val></Row>
        ))}
        {draft.metrics.length > 0 && (
          <Row><Name>{t('canvas.metrics.title')}</Name><Val as="ul">{draft.metrics.map((m, i) => <li key={i}>{m.label}{m.target ? ` — ${m.target}${m.unit || ''}` : ''}</li>)}</Val></Row>
        )}
        {draft.workstreams.length > 0 && (
          <Row><Name>{t('canvas.workstreams.title')}</Name><Val as="ul">{draft.workstreams.map((w, i) => <li key={i}><strong>{w.title}</strong>{w.description ? ` — ${w.description}` : ''}</li>)}</Val></Row>
        )}
      </List>
    </CuePreviewBox>
  );
}

const List = styled.div`display: flex; flex-direction: column; background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 8px; max-height: 420px; overflow-y: auto;`;
const Row = styled.div`
  display: grid; grid-template-columns: 110px minmax(0, 1fr); gap: 10px; padding: 10px 12px;
  & + & { border-top: 1px solid #F1F5F9; }
  @media (max-width: 640px) { grid-template-columns: minmax(0, 1fr); gap: 2px; }
`;
const Name = styled.div`font-size: 0.75rem; font-weight: 700; color: #64748B; line-height: 1.7;`;
const Val = styled.div`margin: 0; font-size: 0.8125rem; line-height: 1.6; color: #334155; white-space: pre-wrap; overflow-wrap: anywhere; &:is(ul) { padding-left: 16px; }`;
