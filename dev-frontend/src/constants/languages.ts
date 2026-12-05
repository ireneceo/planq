import i18n from '../i18n';
/**
 * 지원 언어 목록 — Q Note 회의 언어 + 사용자 번역 언어 공통.
 *
 * code: ISO 639-1 (2자) — 백엔드 DB 저장 + Deepgram language 파라미터로 사용
 * label: 화면 언어에 맞춘 표시명 — 한국어 화면이면 한국어, 그 밖이면 영어(labelEn).
 *        (2026-12-05 영어 화면에 «한국어·영어·일본어» 가 그대로 나오던 것 — 쓰는 곳 10여 곳을 바꾸지 않고 여기서 고른다)
 * native: 해당 언어 원어민 표기 (드롭다운 부가 정보)
 *
 * Deepgram Nova-3 지원 여부:
 *   - 'nova3' → Nova-3 단일 언어 모드 지원
 *   - 'multi' → 코드스위칭 multi 모드 (한·영 등)
 *   - false   → STT 미지원 (번역 대상으로만 사용 가능)
 */

export interface LanguageOption {
  code: string;
  label: string;
  native: string;
  deepgram: 'nova3' | 'multi' | false;
  popular?: boolean;
}

const RAW_LANGUAGES: (Omit<LanguageOption, 'label'> & { label: string; labelEn: string })[] = [
  // ── 인기 (한국 사용자 기준) ──
  // 메인 언어를 2개 이상 선택하면 자동으로 Deepgram 코드스위칭(multi) 모드로 처리됨
  { code: 'ko', label: '한국어', labelEn: 'Korean', native: '한국어', deepgram: 'nova3', popular: true },
  { code: 'en', label: '영어', labelEn: 'English', native: 'English', deepgram: 'nova3', popular: true },
  { code: 'ja', label: '일본어', labelEn: 'Japanese', native: '日本語', deepgram: 'nova3', popular: true },
  { code: 'zh', label: '중국어 (간체)', labelEn: 'Chinese (Simplified)', native: '中文 (简体)', deepgram: 'nova3', popular: true },

  // ── 유럽 ──
  { code: 'es', label: '스페인어', labelEn: 'Spanish', native: 'Español', deepgram: 'nova3' },
  { code: 'fr', label: '프랑스어', labelEn: 'French', native: 'Français', deepgram: 'nova3' },
  { code: 'de', label: '독일어', labelEn: 'German', native: 'Deutsch', deepgram: 'nova3' },
  { code: 'it', label: '이탈리아어', labelEn: 'Italian', native: 'Italiano', deepgram: 'nova3' },
  { code: 'pt', label: '포르투갈어', labelEn: 'Portuguese', native: 'Português', deepgram: 'nova3' },
  { code: 'nl', label: '네덜란드어', labelEn: 'Dutch', native: 'Nederlands', deepgram: 'nova3' },
  { code: 'ru', label: '러시아어', labelEn: 'Russian', native: 'Русский', deepgram: 'nova3' },
  { code: 'pl', label: '폴란드어', labelEn: 'Polish', native: 'Polski', deepgram: 'nova3' },
  { code: 'sv', label: '스웨덴어', labelEn: 'Swedish', native: 'Svenska', deepgram: 'nova3' },
  { code: 'tr', label: '터키어', labelEn: 'Turkish', native: 'Türkçe', deepgram: 'nova3' },
  { code: 'uk', label: '우크라이나어', labelEn: 'Ukrainian', native: 'Українська', deepgram: 'nova3' },

  // ── 아시아 ──
  { code: 'hi', label: '힌디어', labelEn: 'Hindi', native: 'हिन्दी', deepgram: 'nova3' },
  { code: 'id', label: '인도네시아어', labelEn: 'Indonesian', native: 'Bahasa Indonesia', deepgram: 'nova3' },
  { code: 'th', label: '태국어', labelEn: 'Thai', native: 'ไทย', deepgram: 'nova3' },
  { code: 'vi', label: '베트남어', labelEn: 'Vietnamese', native: 'Tiếng Việt', deepgram: 'nova3' },
  { code: 'ms', label: '말레이어', labelEn: 'Malay', native: 'Bahasa Melayu', deepgram: 'nova3' },

  // ── 중동 ──
  { code: 'ar', label: '아랍어', labelEn: 'Arabic', native: 'العربية', deepgram: 'nova3' },
  { code: 'he', label: '히브리어', labelEn: 'Hebrew', native: 'עברית', deepgram: 'nova3' },
];

const uiIsKorean = () => /^ko\b/.test(String(i18n.language || 'ko'));

export const LANGUAGES: LanguageOption[] = RAW_LANGUAGES.map(({ label: ko, labelEn, ...rest }) => {
  const o = { ...rest } as LanguageOption;
  Object.defineProperty(o, 'label', { enumerable: true, get: () => (uiIsKorean() ? ko : labelEn) });
  return o;
});

/** 코드로 언어 정보 lookup */
export function getLanguageByCode(code: string): LanguageOption | undefined {
  return LANGUAGES.find((l) => l.code === code);
}

/** 브라우저 언어 → 지원 코드로 매핑 */
export function getDefaultLanguageFromBrowser(): string {
  if (typeof navigator === 'undefined') return 'ko';
  const browserLang = (navigator.language || 'ko').toLowerCase().split('-')[0];
  const found = LANGUAGES.find((l) => l.code === browserLang);
  return found ? browserLang : 'ko';
}
