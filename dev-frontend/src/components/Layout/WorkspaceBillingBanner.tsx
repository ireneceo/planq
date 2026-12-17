// 워크스페이스 결제 상태 배너 — past_due / grace / demoted
//
// 표시 조건:
//   subscription_status === 'past_due'  → 노랑 (D-day, 결제일 지남, 그러나 cron 전)
//   subscription.status === 'grace'     → 빨강 (D+1 ~ D+7, 강등 임박)
//   plan === 'free' && 직전이 paid 였음 → 회색 (이미 강등됨, 데이터 보존, 결제 시 즉시 복구)
//
// 클릭 → /business/settings/plan (결제 페이지)

import { useEffect, useState, useCallback } from 'react';
import { useChromeLocation, useChromeNav } from '../../hooks/useChromeNav';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../contexts/AuthContext';
import { fetchStatus, type PlanStatus } from '../../services/plan';
import { canPurchaseInApp, purchaseCopyKeys } from '../../utils/purchase';
import { isEnterAction } from '../../utils/imeKey';
import { useTimeFormat } from '../../hooks/useTimeFormat';

type BannerKind = 'past_due' | 'grace' | 'demoted' | 'renewal_due' | null;

// renewal_due — 기간 안에 갱신 청구가 미리 나왔다(서버 stage 'upcoming' · docs/RENEWAL_EARLY_BILL_DESIGN.md).
//   연체가 아니므로 중립색·«연체» 낱말 없음 · 대표에게만(isOwner).
function pickBanner(status: PlanStatus | null, isOwner = false): BannerKind {
  if (!status) return null;
  // 결제 면제 워크스페이스(내부·테스터)에는 결제 배너를 띄우지 않는다 (운영 #275).
  // 백엔드 plan 엔진의 단일 판정을 그대로 따른다 — 여기서 plan/status 조합으로 다시 판정하지 말 것.
  if (status.exempt) return null;
  // grace: subscription.status='grace' 또는 subscription_status='past_due'
  if (status.subscription?.status === 'grace') return 'grace';
  if (status.subscription?.status === 'past_due') return 'past_due';
  if (status.subscription_status === 'past_due') return 'past_due';
  if (status.subscription?.status === 'demoted') return 'demoted';
  if (isOwner && status.pending_payment?.stage === 'upcoming' && !status.pending_payment.notify_paid_at) return 'renewal_due';
  return null;
}

function daysLeft(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const ms = new Date(iso).getTime() - Date.now();
  return Math.max(0, Math.ceil(ms / 86400000));
}

export default function WorkspaceBillingBanner() {
  const { t } = useTranslation('plan');
  const { formatDate } = useTimeFormat();   // 사용자 날짜 형식 설정을 따른다(가드 datefmt)
  const { user } = useAuth();
  const navigate = useChromeNav();
  const location = useChromeLocation();
  const [status, setStatus] = useState<PlanStatus | null>(null);
  const [dismissed, setDismissed] = useState(false);

  // #39 — 플랫폼 관리자 영역(/admin/*)에선 워크스페이스 빌링 배너 숨김 (다른 컨텍스트라 혼동 방지).
  const onPlatformAdmin = location.pathname.startsWith('/admin');

  const load = useCallback(() => {
    if (!user?.business_id || user.business_role === 'client') { setStatus(null); return; }
    fetchStatus(Number(user.business_id)).then(setStatus).catch(() => setStatus(null));
  }, [user?.business_id, user?.business_role]);

  useEffect(() => { load(); }, [load]);

  // #40 — 결제·입금확인이 페이지 열린 채 일어나면 mount 1회 조회론 stale. focus/visibility 복귀 시
  //   재조회해 active 전환을 즉시 반영(배너 자동 소멸). 새로고침 불필요.
  useEffect(() => {
    const onFocus = () => load();
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') load(); });
    return () => { window.removeEventListener('focus', onFocus); };
  }, [load]);

  const kind = pickBanner(status, user?.business_role === 'owner');
  if (!kind || dismissed || onPlatformAdmin) return null;
  // App Store 3.1.3(f) — 앱 안에서는 미결제·유예·무료 전환 띠를 띄우지 않는다(구독 상태 = 결제 깔때기로 읽힌다).
  //   잠긴 워크스페이스는 TrialStatusBanner 가 중립 문구로 알린다. 2026-11-29 Fable 판정 가)
  if (!canPurchaseInApp()) return null;

  const graceEndsIn = kind === 'grace' ? daysLeft(status?.subscription?.grace_ends_at || null) : null;
  const periodEndedAt = status?.subscription?.current_period_end || null;

  // grace/past_due 는 미결제 청구가 있으므로 ?pay=1 로 진입 → 결제 모달(청구 내역+입금 안내) 자동 오픈.
  // demoted(이미 free 강등) 는 미결제 건 없이 재구독이라 플랜 선택 화면 그대로.
  // App Store 3.1.1 — 네이티브 앱에선 결제 진입을 막는다. 다만 배너 자체는 남긴다:
  // 미결제·유예·강등은 사용자가 알아야 할 계정 상태 정보이고, 정보 표시는 규정 위반이 아니다.
  // 클릭 액션만 제거해 비대화형 안내로 렌더한다 (결제 유도 CTA 라벨도 같이 숨김).
  const payEnabled = canPurchaseInApp();
  const handleClick = () => {
    if (!payEnabled) return;
    const hasPending = !!status?.pending_payment;
    navigate(hasPending && kind !== 'demoted' ? '/business/settings/plan?pay=1' : '/business/settings/plan');
  };

  return (
    <Wrap $kind={kind}>
      <Content
        onClick={payEnabled ? handleClick : undefined}
        role={payEnabled ? 'button' : undefined}
        tabIndex={payEnabled ? 0 : undefined}
        $static={!payEnabled}
        onKeyDown={payEnabled ? ((e) => { if (isEnterAction(e)) handleClick(); }) : undefined}>
        <Icon $kind={kind}>
          {kind === 'renewal_due' ? (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>
            </svg>
          ) : kind === 'demoted' ? (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="10"/><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"/>
            </svg>
          ) : (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/>
              <line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>
            </svg>
          )}
        </Icon>
        <Body>
          <Title>
            {kind === 'past_due' && t('banner.pastDue.title')}
            {kind === 'grace' && t('banner.grace.title', { days: graceEndsIn ?? 7 })}
            {kind === 'demoted' && t('banner.demoted.title')}
            {kind === 'renewal_due' && t('banner.renewalDue.title')}
          </Title>
          <Desc>
            {kind === 'past_due' && periodEndedAt && t('banner.pastDue.desc', { date: new Date(periodEndedAt).toISOString().slice(0, 10) })}
            {kind === 'grace' && t('banner.grace.desc')}
            {kind === 'demoted' && t(purchaseCopyKeys('banner.demoted.desc'))}
            {kind === 'renewal_due' && status?.pending_payment?.due_at && t('banner.renewalDue.desc', { date: formatDate(status.pending_payment.due_at) })}
          </Desc>
        </Body>
        {payEnabled && <CTA>{t('banner.cta')}</CTA>}
      </Content>
      <CloseBtn type="button" onClick={() => setDismissed(true)} aria-label={t('banner.dismiss')}>×</CloseBtn>
    </Wrap>
  );
}

const KIND_BG: Record<Exclude<BannerKind, null>, string> = {
  past_due: '#FEF3C7',
  grace: '#FEE2E2',
  demoted: '#F1F5F9',
  renewal_due: '#F0F9FF',
};
const KIND_BORDER: Record<Exclude<BannerKind, null>, string> = {
  past_due: '#F59E0B',
  grace: '#EF4444',
  demoted: '#CBD5E1',
  renewal_due: '#BAE6FD',
};
const KIND_FG: Record<Exclude<BannerKind, null>, string> = {
  past_due: '#92400E',
  grace: '#B91C1C',
  demoted: '#475569',
  renewal_due: '#0C4A6E',
};

const Wrap = styled.div<{ $kind: Exclude<BannerKind, null> }>`
  position: relative;
  flex-shrink: 0;
  display: flex; align-items: center;
  background: ${p => KIND_BG[p.$kind]};
  border-bottom: 1px solid ${p => KIND_BORDER[p.$kind]};
  color: ${p => KIND_FG[p.$kind]};
`;
const Content = styled.div<{ $static?: boolean }>`
  flex: 1; display: flex; align-items: center; gap: 12px;
  padding: 10px 16px;
  /* $static — 네이티브 앱(구매 표면 봉쇄)에선 클릭 액션이 없으므로 커서·hover 도 제거 */
  cursor: ${p => (p.$static ? 'default' : 'pointer')};
  &:hover { background: ${p => (p.$static ? 'transparent' : 'rgba(0,0,0,0.04)')}; }
  /* 모바일: 1단 흐름 */
  @media (max-width: 640px) {
    flex-direction: column;
    align-items: flex-start;
    gap: 4px;
  }
`;
const Icon = styled.div<{ $kind: Exclude<BannerKind, null> }>`
  display: inline-flex; flex-shrink: 0; color: ${p => KIND_FG[p.$kind]};
  /* 모바일: 아이콘 숨김 */
  @media (max-width: 640px) { display: none; }
`;
const Body = styled.div`
  flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px;
  /* 모바일: 인라인 흐름 */
  @media (max-width: 640px) {
    display: inline;
  }
`;
const Title = styled.span`
  font-size: 0.8125rem; font-weight: 700; line-height: 1.4;
  display: block;
  /* 모바일: 인라인 */
  @media (max-width: 640px) { display: inline; }
`;
const Desc = styled.span`
  font-size: 0.75rem; opacity: 0.9; line-height: 1.4;
  display: block;
  /* 모바일: 인라인, 제목 뒤 줄바꿈 */
  @media (max-width: 640px) { display: block; margin-top: 2px; }
`;
const CTA = styled.span`
  font-size: 0.75rem; font-weight: 700;
  padding: 6px 12px; background: rgba(255,255,255,0.6);
  border-radius: 999px; flex-shrink: 0;
  text-decoration: underline;
  /* 모바일: 인라인 링크 스타일 */
  @media (max-width: 640px) {
    padding: 0;
    background: none;
    margin-top: 4px;
    /* 화살표는 i18n banner.cta 문구 끝에 이미 있다 — 여기서 덧붙이면 폰에서 «→ →» 두 번 (2026-12-17) */
  }
`;
const CloseBtn = styled.button`
  /* touch-target-44: 폰 터치 타깃 (theme/tokens CONTROL.touchMin). 데스크탑 크기는 그대로. */
  @media (max-width: 640px) { min-width: 44px; min-height: 44px; }

  background: transparent; border: none; cursor: pointer; color: inherit;
  font-size: 1.125rem; padding: 6px 14px;
  &:hover { opacity: 0.7; }
  /* 모바일: 우상단 고정 */
  @media (max-width: 640px) {
    position: absolute;
    top: 4px;
    right: 4px;
  }
`;
