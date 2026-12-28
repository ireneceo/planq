// 서버가 돌려준 까닭(code) → 화면 문장. 숫자·명단은 응답의 값을 그대로 끼운다.
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { NoticeApiError } from '../../services/clientNotice';

export function useNoticeError(): (e: unknown) => string {
  const { t } = useTranslation('clientNotice');
  return useCallback((e: unknown) => {
    if (!(e instanceof NoticeApiError)) return t('err.generic') as string;
    const d = e.data;
    const list = Array.isArray(d.emails) ? d.emails : Array.isArray(d.words) ? d.words : [];
    const code = e.code === 'post_not_openable' && d.reason === 'security_blocked' ? 'post_security' : e.code;
    return t([`err.${code}`, 'err.generic'], { ...d, list: list.join(', ') }) as string;
  }, [t]);
}
