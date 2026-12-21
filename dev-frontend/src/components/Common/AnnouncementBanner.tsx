// 서비스 알림 띠(옛 이름 «운영 공지» — «공지» 는 워크스페이스 «전체» 방 공지에만 쓴다 · 2026-12-17 docs/NOTICE_FATIGUE_DESIGN.md §2.3) — 본문 영역 맨 위(MainLayout, 결제 안내 줄 아래). /me 의 platform.announcement_text 사용.
// 점검 모드 알림은 별도 미들웨어가 503 응답 → 점검 시 사용자는 페이지에 못 들어옴, 이 배너는 평시 공지용.
// ★ 띠가 보이는 동안 body[data-service-notice-visible] — 알림 켜기 띠·앱 설치 카드가 양보한다(띠는 한 번에 하나).
// ★ 운영 공지가 비어 있으면 약관·처리방침 개정 공지(config/policyNotices)를 저절로 띄운다 — 시행일 다음 날 사라진다.
import React, { useState, useEffect } from 'react';
import { dynamicPolicyNotices, livePolicyNotices, type PolicyNotice } from '../../config/policyNotices';
import styled from 'styled-components';
import { useAuth } from '../../contexts/AuthContext';
import { useTranslation } from 'react-i18next';
import { BodyFlagMark } from '../../hooks/useBodyFlag';
import { formatDay } from '../../utils/dateFormat';

const DISMISS_KEY_PREFIX = 'planq_announce_dismissed:';

const AnnouncementBanner: React.FC = () => {
  const { i18n, t } = useTranslation('common');
  // 사용자 언어로 공지를 고른다 — 영어 공지가 비어 있으면 한국어로 폴백한다(빈 배너 방지).
  //   여태 한 언어만 있어서 영어권 사용자도 한국어 배너를 봤다(2026-08-25 Irene).
  const pickText = (a: { announcement_text: string | null; announcement_text_en?: string | null } | null | undefined) => {
    if (!a) return null;
    const en = (a.announcement_text_en || '').trim();
    return (i18n.language || '').startsWith('en') && en ? en : (a.announcement_text || null);
  };
  const { user } = useAuth();
  const ann = user?.platform;
  const [dismissed, setDismissed] = useState(false);
  // 개정 공지(자동) — 운영 공지가 없을 때만. 닫기는 공지 id 로 기억한다.
  //   살아 있는 공지 중 «닫지 않았고 · 공지 뒤 동의한 사람이 아닌» 첫 하나 — 닫으면 다음 것(시행일이 겹치는 개정이 가려지지 않게).
  const policyKeyOf = (n: PolicyNotice) => `${DISMISS_KEY_PREFIX}policy:${n.id}`;
  const isDismissed = (n: PolicyNotice) => { try { return window.localStorage.getItem(policyKeyOf(n)) === '1'; } catch { return false; } };

  useEffect(() => {
    if (!pickText(ann)) { setDismissed(false); return; }
    // 같은 공지 텍스트에 대해 이전에 dismiss 했는지 확인 (텍스트 변경되면 다시 보임)
    const key = DISMISS_KEY_PREFIX + hashString(pickText(ann) || '');
    if (window.localStorage.getItem(key) === '1') setDismissed(true);
    else setDismissed(false);
  }, [ann?.announcement_text, ann?.announcement_text_en, i18n.language]);

  const handleDismiss = () => {
    if (!pickText(ann)) return;
    const key = DISMISS_KEY_PREFIX + hashString(pickText(ann) || '');
    window.localStorage.setItem(key, '1');
    setDismissed(true);
  };

  const text = pickText(ann);
  // 개정 공지는 **개정 전에 가입·동의한 사람**에게 알리는 것이다 — 공지가 뜬 뒤(시행 7일 전부터) 처리방침에 동의하고
  //   가입한 사람은 이미 새 본문에 동의했다. 그 사람의 첫 화면에 «바뀝니다» 띠를 띄우면 무엇이 바뀌었는지 모를 소식으로
  //   첫 화면을 한 줄 먹는다(2026-11-03 신규 가입 첫 길 점검).
  const acceptedAfterNotice = (n: PolicyNotice) => {
    if (!user?.privacy_accepted_at) return false;
    const [y, m, d] = n.effective.split('-').map(Number);
    return new Date(user.privacy_accepted_at) >= new Date(y, m - 1, d - 7);
  };
  const [sessionClosed, setSessionClosed] = useState<string[]>([]);   // 저장이 안 되는 브라우저도 이번 화면에선 닫힌다
  // ★ 살아 있는 개정 공지를 **한 띠에 모두** 싣고, 닫기 한 번에 지금 보이는 것을 모두 닫는다(2026-12-21 Irene
  //   «상단 공지가 너무 여러 개 떠. 한 3번 닫은 것 같아»). 예전(12-20)엔 하나를 닫으면 다음 것이 떠서 개정 3건
  //   (ChatGPT 픽셀 · 1.6 · 1.7)이 줄줄이 세 번 닫아야 했다. 겹친 개정이 가려지지 않는다는 목적은 «한 띠에 다» 로 지킨다.
  const policies = user
    ? livePolicyNotices(new Date(), dynamicPolicyNotices(user.platform))
      .filter((n) => !isDismissed(n) && !sessionClosed.includes(n.id) && !acceptedAfterNotice(n))
    : [];
  const dateLocale = (i18n.language || '').startsWith('en') ? 'en-US' : 'ko-KR';
  // 날짜가 서버에서 오는 공지는 문구에 날짜를 보간한다(고정 공지 문구는 날짜가 문장에 들어 있다)
  const policyDateOf = (n: PolicyNotice) => formatDay(n.effective, { year: 'always', month: 'long', locale: dateLocale });
  if (!text && policies.length > 0 && user) {
    const first = policies[0];
    const dismissPolicy = () => {
      try { policies.forEach((n) => window.localStorage.setItem(policyKeyOf(n), '1')); } catch { /* 저장 안 돼도 이번 화면에선 닫는다 */ }
      setSessionClosed((prev) => [...prev, ...policies.map((n) => n.id)]);
    };
    // 여럿이면 «언제 · 무엇» 짧은 꼴로 한 줄에 모은다(긴 문장 여럿을 쌓으면 띠가 화면을 먹는다).
    const body = policies.length === 1
      ? t(`policyNotice.${first.id}`, { date: policyDateOf(first) })
      : t('policyNotice.multi', {
        items: policies
          .map((n) => t('policyNotice.item', { date: formatDay(n.effective, { month: 'long', locale: dateLocale }), what: t(`policyNoticeShort.${n.id}`) }))
          .join(t('policyNotice.sep', ' · ')),
      });
    return (
      <Banner $sev="info" data-testid="policy-notice-banner" data-policy-count={policies.length} data-pq-writing-hide="">
        <BodyFlagMark name="serviceNoticeVisible" />
        <BannerIcon $sev="info">ⓘ</BannerIcon>
        <BannerText>
          {body}{' '}
          <PolicyLink href={first.path} target="_blank" rel="noopener noreferrer">{t('policyNotice.details', '자세히 보기')}</PolicyLink>
        </BannerText>
        <DismissBtn type="button" onClick={dismissPolicy} aria-label={t('policyNotice.dismiss', '닫기') as string}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>
        </DismissBtn>
      </Banner>
    );
  }
  // ★ text 가 있으면 ann 도 있다는 걸 타입이 모른다 — 두 조건을 함께 좁혀 준다.
  if (!ann || !text || dismissed) return null;

  return (
    <Banner $sev={ann.announcement_severity} data-pq-writing-hide="" data-testid="service-notice-banner">
      <BodyFlagMark name="serviceNoticeVisible" />
      <BannerIcon $sev={ann.announcement_severity}>
        {ann.announcement_severity === 'critical' ? '⚠' : ann.announcement_severity === 'warn' ? '!' : 'ⓘ'}
      </BannerIcon>
      <BannerText>{text}</BannerText>
      {ann.announcement_dismissible && (
        <DismissBtn type="button" onClick={handleDismiss} aria-label="Dismiss">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>
        </DismissBtn>
      )}
    </Banner>
  );
};

function hashString(s: string): string {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0;
  return Math.abs(h).toString(36);
}

export default AnnouncementBanner;

const Banner = styled.div<{ $sev: 'info'|'warn'|'critical' }>`
  display: flex; align-items: center; gap: 10px;
  flex-shrink: 0;   /* 앱 셸 flex column — 본문(PageScroll)이 줄어들고 배너는 제 높이를 지킨다 */
  padding: 10px 16px;
  background: ${p => p.$sev === 'critical' ? '#FEF2F2' : p.$sev === 'warn' ? '#FEF3C7' : '#F0FDFA'};
  border-bottom: 1px solid ${p => p.$sev === 'critical' ? '#FECACA' : p.$sev === 'warn' ? '#FDE68A' : '#99F6E4'};
  font-size: 0.8125rem; line-height: 1.5;
  color: ${p => p.$sev === 'critical' ? '#B91C1C' : p.$sev === 'warn' ? '#92400E' : '#0F766E'};
`;
const BannerIcon = styled.span<{ $sev: 'info'|'warn'|'critical' }>`
  display: inline-flex; align-items: center; justify-content: center;
  width: 22px; height: 22px; flex-shrink: 0;
  background: ${p => p.$sev === 'critical' ? '#FEE2E2' : p.$sev === 'warn' ? '#FDE68A' : '#CCFBF1'};
  border-radius: 50%; font-weight: 700; font-size: 0.75rem;
`;
const BannerText = styled.span`flex: 1; font-weight: 500;`;
const PolicyLink = styled.a`color: inherit; font-weight: 700; text-decoration: underline; white-space: nowrap;`;
const DismissBtn = styled.button`
  display: inline-flex; align-items: center; justify-content: center;
  width: 24px; height: 24px;
  background: transparent; border: none; border-radius: 6px; cursor: pointer;
  color: inherit; opacity: 0.6;
  &:hover { opacity: 1; background: rgba(0,0,0,0.05); }
`;
