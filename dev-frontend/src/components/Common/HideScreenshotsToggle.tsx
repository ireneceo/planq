// «스크린샷 가리기» 체크 — Q file(/files)·프로젝트 > 파일(같은 DocsTab)이 쓴다.
//   2026-12-15 Irene «불필요한 스크린샷들이 지저분하다 … 체크해두고 디폴트 … 대신 검색하거나 하면 같이 나오게. 그냥 볼 때 가리는 거야.»
//   기본 켜짐. 검색어가 있으면 거르지 않는다(부르는 쪽 DocsTab 이 그렇게 쓴다). 무엇이 스크린샷인지는 docs/fileSource.isScreenshotLike 한 곳.
// autosave-exempt: 저장하지 않는 보기 조건(화면 상태)이다 — 이 기기·이 계정에만 기억한다(scopedStorage).
import React, { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { scopedStorage } from '../../services/accounts';
import { Label, Box } from './IncludeMailToggle';

const KEY = 'planq.files.hideShots';

function readPref(): boolean {
  try { return scopedStorage.get(KEY) !== '0'; } catch { return true; }
}

/** [켜짐, 바꾸기] — 기본 켜짐, 끈 것만 이 브라우저에 기억한다. */
export function useHideScreenshots(): [boolean, (v: boolean) => void] {
  const [on, setOn] = useState<boolean>(readPref);
  const set = useCallback((v: boolean) => {
    setOn(v);
    try { scopedStorage.set(KEY, v ? '1' : '0'); } catch { /* 저장 못 해도 화면은 동작 */ }
  }, []);
  return [on, set];
}

interface Props {
  checked: boolean;
  onChange: (v: boolean) => void;
  count: number;   // 지금 칸에서 스크린샷으로 보는 파일 수(가렸거나 가릴 것)
  testId?: string;
}

const HideScreenshotsToggle: React.FC<Props> = ({ checked, onChange, count, testId }) => {
  const { t } = useTranslation('common');
  return (
    <Label data-testid={testId} title={t('search.hideScreenshotsHint', '붙여 넣은 그림·화면 캡처를 목록에서 가립니다. 검색하면 같이 나옵니다.') as string}>
      <Box type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{t('search.hideScreenshots', { count, defaultValue: '스크린샷 가리기 ({{count}})' }) as string}</span>
    </Label>
  );
};

export default HideScreenshotsToggle;
