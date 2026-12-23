// 파일 → 문서 카드의 결과 줄 (2026-12-23) — 다음 일([서명 받기])과 대조할 원본, 못 옮긴 것을 같이 보인다.
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import type { CueActionResult } from './CueActionCard';

export default function CueConvertResult({ result, onOpen }: { result: CueActionResult; onOpen: (r: CueActionResult) => void }) {
  const { t } = useTranslation('common');
  const go = (open_url: string, r: Partial<CueActionResult> = {}) => onOpen({ ...result, ...r, open_url });
  return (
    <Box data-testid="cue-convert-result">
      <Row>
        {result.for_signature && <Btn type="button" data-testid="cue-convert-sign" onClick={() => go(`/docs?post=${result.entity_id}&action=sign`)}>{t('qhelper.action.askSign', '서명 받기')}</Btn>}
        <Btn type="button" data-testid="cue-convert-source" onClick={() => go(`/files?file=${result.source_file_id}`, { entity_type: 'file', entity_id: result.source_file_id ?? null })}>{t('qhelper.action.openSource', '원본 열기')}</Btn>
      </Row>
      {(result.notes || []).map((n) => <Note key={n.key}>{t(`qhelper.note.${n.key}`, { count: n.count ?? 0, names: n.names || '', defaultValue: '' }) as string}</Note>)}
      <Note>{t('qhelper.note.convert_check', '서명 요청 전에 원본과 한 번 대조해 주세요.')}</Note>
    </Box>
  );
}
const Box = styled.div`margin-top: 6px; display: flex; flex-direction: column; gap: 4px;`;
const Row = styled.div`display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 2px;`;
const Btn = styled.button`
  min-height: 32px; padding: 0 12px; border: 1px solid #99F6E4; border-radius: 8px; background: #FFFFFF; color: #0F766E;
  font-size: 0.75rem; font-weight: 700; font-family: inherit; cursor: pointer;
  &:hover { background: #F0FDFA; }
`;
const Note = styled.div`font-size: 0.75rem; color: #475569; line-height: 1.5;`;
