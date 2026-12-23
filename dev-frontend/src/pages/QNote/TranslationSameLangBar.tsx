// 회의 언어 = 번역 언어로 저장된 노트 — 서버는 번역하지 않는다(q-note live._want_translate). 까닭을 말하고 한 번에 고친다.
//   2026-12-23 운영 119·122(안드로이드 태블릿): «번역 언어 영어 · 답변 언어 한국어» 로 반대로 골라 번역이 끝내 안 나왔다.
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getLanguageByCode, getDefaultLanguageFromBrowser } from '../../constants/languages';
import { Bar, RetryBtn } from './TranslationGapBar';

interface SessionLangs {
  translate_enabled?: boolean | number | null;
  translation_language?: string | null;
  answer_language?: string | null;
  meeting_languages?: string[] | null;
}

/** 번역이 켜져 있는데 회의 언어 하나와 번역 언어가 같은가 */
export function isSameLangTranslation(s: SessionLangs | null | undefined): boolean {
  const langs = s?.meeting_languages || [];
  return !!s?.translate_enabled && langs.length === 1 && !!s.translation_language && langs[0] === s.translation_language;
}

/** 대신 번역할 언어 — 내 언어, 그것도 회의 언어와 같으면 고른 답변 언어. 없으면 null(설정 창에서 직접 고른다) */
export function suggestTranslationLang(meetingLang: string, userLang?: string | null, answerLang?: string | null): string | null {
  return [userLang || getDefaultLanguageFromBrowser(), answerLang].find((l) => !!l && l !== meetingLang && !!getLanguageByCode(l)) || null;
}

interface Props {
  session: SessionLangs;
  userLanguage?: string | null;
  onPick: (lang: string) => Promise<void>;
  onOpenSettings: () => void;
}

const TranslationSameLangBar: React.FC<Props> = ({ session, userLanguage, onPick, onOpenSettings }) => {
  const { t } = useTranslation('qnote');
  const [busy, setBusy] = useState(false);
  if (!isSameLangTranslation(session)) return null;
  const meeting = session.meeting_languages![0];
  const next = suggestTranslationLang(meeting, userLanguage, session.answer_language);
  const label = (c: string) => getLanguageByCode(c)?.label || c;
  const run = async () => {
    if (!next) { onOpenSettings(); return; }
    setBusy(true);
    try { await onPick(next); } finally { setBusy(false); }
  };
  return (
    <Bar role="status" data-testid="qnote-same-lang-bar">
      <span>{t('page.sameLang.text', { lang: label(meeting) })}</span>
      <RetryBtn type="button" data-testid="qnote-same-lang-fix" disabled={busy} onClick={() => { void run(); }}>
        {next ? t('page.sameLang.fix', { lang: label(next) }) : t('page.sameLang.pick')}
      </RetryBtn>
    </Bar>
  );
};

export default TranslationSameLangBar;
