// 다른 프로젝트에서 가져올 때만 보이는 줄 — 완료 업무 빼기 + 빠지거나 날짜 없이 들어가는 업무 수 (2026-12-29).
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

export interface ProjectSourceInfo { undated: number; privateSkipped: number; }

export default function TemplateProjectOptions({ info, excludeDone, onExcludeDone, empty }: {
  info: ProjectSourceInfo | null; excludeDone: boolean; onExcludeDone: (v: boolean) => void; empty: boolean;
}) {
  const { t } = useTranslation('qtask');
  return (
    <Wrap data-testid="tpl-project-options">
      <CheckLabel>
        {/* autosave-exempt: [추가] 와 함께 보내는 선택 — 따로 저장하지 않는다 */}
        <input type="checkbox" data-testid="tpl-project-exclude-done" checked={excludeDone} disabled={!info} onChange={(e) => onExcludeDone(e.target.checked)} />
        {t('tpl.projExcludeDone')}
      </CheckLabel>
      {info && empty && <Note>{t('tpl.projNoItems')}</Note>}
      {info && info.undated > 0 && <Note>{t('tpl.projUndated', { n: info.undated })}</Note>}
      {info && info.privateSkipped > 0 && <Note>{t('tpl.projPrivate', { n: info.privateSkipped })}</Note>}
    </Wrap>
  );
}

const Wrap = styled.div`display: flex; flex-direction: column; gap: 4px;`;
const CheckLabel = styled.label`
  display: inline-flex; align-items: center; gap: 6px; align-self: flex-start; min-height: 36px;
  font-size: 0.8125rem; font-weight: 500; color: #334155; cursor: pointer;
  input { width: 16px; height: 16px; accent-color: #14B8A6; cursor: pointer; }
`;
const Note = styled.div`font-size: 0.75rem; color: #64748B; line-height: 1.5;`;
