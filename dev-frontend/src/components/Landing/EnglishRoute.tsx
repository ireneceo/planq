// 영어 공개 페이지 /en/… (2026-10-04 GEO §7-⑤) — 같은 랜딩 화면을 영어로 연다.
//   검색엔진·AI 는 /en/… 의 미리 만든 영어 HTML(services/seoArtifacts — hreflang 짝)을 읽고,
//   사람이 들어오면 SPA 가 이 래퍼로 언어를 en 으로 바꿔 같은 화면을 그린다. 화면을 새로 만들지 않는다.
// ★ 2026-12-25 — 한국어가 먼저 보였다가 영어로 바뀌지 않게 한다(그사이 누른 소개자료가 한국어 파일이었다).
//   주소로 바로 연 경우는 i18n.ts 가 처음부터 en 으로 시작한다. 여기는 앱 안에서 /en 으로 옮겨 온 경우 —
//   영어가 준비될 때까지 한 번만 기다린다. «언어가 en 이 아니면 계속 가림» 으로 바꾸지 말 것: KO 단추를 누르면 빈 화면이 된다.
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../contexts/AuthContext';
import { isEnglishPublicPath } from '../../utils/englishPath';

const EnglishRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { i18n } = useTranslation();
  const { user } = useAuth();
  const accountLang = useRef<string | null>(null);
  accountLang.current = user?.language ? String(user.language).toLowerCase() : null;
  const [ready, setReady] = useState(() => String(i18n.language || '').startsWith('en'));

  useEffect(() => {
    if (ready) return undefined;
    let alive = true;
    const show = () => { if (alive) setReady(true); };
    i18n.changeLanguage('en').then(show, show);   // 번역을 못 받아도 화면은 그린다
    return () => { alive = false; };
  }, [i18n, ready]);

  // 로그인한 사람이 /en 밖(앱 화면 등)으로 나가면 계정 언어로 되돌린다 — /en 에서는 AuthContext 가 바꾸지 않으므로.
  useEffect(() => () => {
    const lng = accountLang.current;
    if ((lng === 'ko' || lng === 'en') && !isEnglishPublicPath(window.location.pathname) && i18n.language !== lng) void i18n.changeLanguage(lng);
  }, [i18n]);

  return ready ? <>{children}</> : null;
};

export default EnglishRoute;
