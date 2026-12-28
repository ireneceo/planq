// 주소가 정한 언어로 화면을 그린다 — ShellApp 의 Routes 를 감싸는 한 곳 (2026-12-28 · 전의 EnglishRoute 를 한국어 주소까지 넓힘).
//   주소로 바로 연 경우는 i18n.ts 가 처음부터 그 언어로 시작한다. 여기는 화면 안에서 옮겨 온 경우:
//   공개 주소로 오면 그 주소의 언어, 언어를 정하지 않는 화면(가입·로그인·앱)으로 나가면 사람의 언어(langPreference)로 되돌린다.
//   번역이 이미 있으면 그리기 직전에 바꾸고(깜빡임 없음), 없으면 받을 때까지 한 번 기다린다 — 못 받아도 화면은 그린다.
//   언어를 저장하지 않는다(rememberLanguage 는 사람이 고른 자리에서만).
import { useLayoutEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../contexts/AuthContext';
import { publicPathLang, type PageLang } from '../../utils/englishPath';
import { preferredLanguage } from '../../utils/langPreference';

const PathLanguage: React.FC<{ children: React.ReactNode; fallback?: React.ReactNode }> = ({ children, fallback = null }) => {
  const { i18n } = useTranslation();
  const { user } = useAuth();
  const { pathname } = useLocation();
  const pathLang = publicPathLang(pathname);
  const forced = useRef(pathLang !== null);
  const [failed, setFailed] = useState<PageLang | null>(null);   // 받아 보았는데 안 바뀐 언어 — 계속 가리지 않는다
  const want = pathLang ?? (forced.current ? preferredLanguage(user?.language) : null);
  const matched = !want || String(i18n.language || '').startsWith(want);

  useLayoutEffect(() => {
    if (matched) { forced.current = pathLang !== null; return undefined; }
    let alive = true;
    const done = () => { if (alive && !String(i18n.language || '').startsWith(want!)) setFailed(want); };
    void i18n.changeLanguage(want!).then(done, done);
    return () => { alive = false; };
  }, [i18n, matched, pathLang, want]);

  const loaded = !want || ((i18n.options.ns || []) as string[]).every((ns) => i18n.hasResourceBundle(want, ns));
  return <>{matched || loaded || failed === want ? children : fallback}</>;
};

export default PathLanguage;
