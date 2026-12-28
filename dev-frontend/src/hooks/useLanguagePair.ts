// 지금 공개 주소의 다른 언어 짝 — 머리줄 KO·EN 과 «다른 언어로 보기» 띠가 같이 쓴다 (2026-12-28).
//   영어 본문이 없는 글은 짝이 없다 → 영어 목록으로 보낸다(없는 주소로 보내지 않는다). 글 화면이 useNoEnglishVersion 으로 알린다.
import { useEffect, useSyncExternalStore } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { publicPathFor, publicPathLang, stripEn, type PageLang } from '../utils/englishPath';
import { rememberLanguage } from '../utils/langPreference';

let noEnglish = false;
const subs = new Set<() => void>();
const setNoEnglish = (v: boolean) => { if (noEnglish !== v) { noEnglish = v; subs.forEach((f) => f()); } };
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

/** 글 화면이 «영어 본문이 없다» 를 알린다 — 화면을 떠나면 풀린다. */
export function useNoEnglishVersion(missing: boolean): void {
  useEffect(() => { setNoEnglish(missing); return () => setNoEnglish(false); }, [missing]);
}

export function useLanguagePair() {
  const { i18n } = useTranslation();
  const { pathname, search, hash } = useLocation();
  const navigate = useNavigate();
  const missingEn = useSyncExternalStore(subscribe, () => noEnglish);
  const pathLang = publicPathLang(pathname);
  const hrefFor = (lang: PageLang): string => {
    if (lang === 'en' && missingEn) return publicPathFor(`/${stripEn(pathname).split('/')[1]}`, 'en');
    return publicPathFor(pathname + search + hash, lang);
  };
  // 고른 언어를 기억하고(가입·앱까지 이어진다), 번역을 먼저 받은 뒤 옮긴다 — 그동안 지금 화면이 그대로 보인다.
  const choose = (lang: PageLang) => {
    rememberLanguage(lang);
    if (!pathLang) { void i18n.changeLanguage(lang); return; }
    if (lang === pathLang) return;
    const to = hrefFor(lang);
    const go = () => navigate(to);
    void i18n.loadLanguages(lang).then(go, go);
  };
  return { pathLang, hrefFor, choose, missingEn };
}
