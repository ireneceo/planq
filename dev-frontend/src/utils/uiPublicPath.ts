// 앱·로그인·공유 화면에서 공개 페이지(도움말·문의·요금제 등)를 열 때 — 지금 화면 언어의 주소로.
//   공개 주소는 주소가 언어를 정한다(utils/englishPath). '/guide/…' 를 그대로 열면 영어로 쓰는 사람에게 한국어가 뜬다.
import i18n from '../i18n';
import { publicPathFor } from './englishPath';

export const uiPublicPath = (to: string): string => publicPathFor(to, String(i18n.language || '').startsWith('en') ? 'en' : 'ko');
