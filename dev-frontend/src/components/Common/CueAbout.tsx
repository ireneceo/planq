// Cue 창의 «보고 있는 것: …» — askCue(…, about) 로 넘겨받은 화면을 그 대화에 싣는다 (2026-12-24 · Fable DESIGN-READY).
//   왜 주소를 따로 드나: 분리 창(/help-popout)의 주소는 자기 것이라 «무엇을 보며 묻나» 를 모른다.
//   빠지는 때 — × · 새 대화 · (본 창) 다른 화면으로 옮김. 안 빠지면 무관한 질문에 그 노트가 계속 실린다.
import { useEffect, useMemo, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { parseTabPath } from '../../hooks/useChromeNav';
import type { CueAbout } from '../../utils/cueAsk';

/** about 이 있으면 그 주소를, 없으면 지금 화면 주소를 돌려준다 */
export function useCueAbout(location: { pathname: string; search: string }) {
  const [about, setAbout] = useState<CueAbout | null>(null);
  useEffect(() => { setAbout(null); }, [location.pathname]);
  const path = about?.path;
  const askLocation = useMemo(() => (path ? parseTabPath(path) : { pathname: location.pathname, search: location.search }),
    [path, location.pathname, location.search]);
  return { about, setAbout, askLocation };
}

export function CueAboutLine({ about, onClear }: { about: CueAbout | null; onClear: () => void }) {
  const { t } = useTranslation('common');
  const { t: tq } = useTranslation('qnote');
  if (!about) return null;
  const clear = tq('page.noteAsk.cueAboutClear', '이 노트 빼고 묻기') as string;
  return (
    <Line data-testid="cue-about">
      <span title={about.label}>{t('cuePanel.looking', { what: about.label, defaultValue: '보고 있는 것: {{what}}' }) as string}</span>
      <button type="button" onClick={onClear} title={clear} aria-label={clear} data-testid="cue-about-clear">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
      </button>
    </Line>
  );
}
const Line = styled.div`
  flex-shrink: 0; display: flex; align-items: center; gap: 4px; padding: 0 6px 0 14px;
  border-top: 1px solid #E2E8F0; background: #F8FAFC; font-size: 0.75rem; color: #64748B;
  & > span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  & > button {
    flex-shrink: 0; width: 32px; height: 32px; display: inline-flex; align-items: center; justify-content: center;
    background: none; border: none; border-radius: 6px; color: #64748B; cursor: pointer;
    &:hover { background: #E2E8F0; }
  }
  @media (max-width: 1024px) { & > button { width: 40px; height: 40px; } }
`;
