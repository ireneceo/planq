// 루트 라우트 (`/` · `/en`) — 로그인 여부와 무관하게 항상 홈. 로그인된 사용자는 GNB «내 워크스페이스» 로 들어간다.
//   한국어 홈 = 고객이 겪는 장면(HomeKoPage) · 영어 홈 = 종전 화면(HomePage) — 영어는 한국어 결과를 보고 정한다 (2026-12-30 · docs/HOME_SCENE_DESIGN.md).
//   화면 글자의 언어로 가른다 — 공개 주소에서는 주소가 언어를 정하므로 `/` = 한국어 · `/en` = 영어다.
import { useTranslation } from 'react-i18next';
import HomePage from './HomePage';
import HomeKoPage from './HomeKoPage';

const RootRoute: React.FC = () => {
  const { i18n } = useTranslation('landing');
  return String(i18n.language || '').startsWith('ko') ? <HomeKoPage /> : <HomePage />;
};

export default RootRoute;
