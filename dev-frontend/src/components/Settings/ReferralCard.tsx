// 요금제 화면 «추천하고 할인 받기» 카드 (2026-12-08 · 제안서 docs/REFERRAL_PROPOSAL_2026-12-08.md §6)
//   내 추천 링크(복사) · 현황(건수만 — 추천받은 곳 이름·플랜은 서버가 안 준다) · 지금 받는 할인 기간 ·
//   이 워크스페이스가 추천받아 왔으면 «첫 결제 때 1개월 더» 안내.
//   숫자(20%·12개월·1개월·두 번째 결제)는 서버 응답 policy 를 그대로 쓴다 — 화면이 따로 적으면 갈라진다.
//   대표·관리자만(서버 403). 요금제 카드와 같은 모양(Section 크기·색)을 쓴다.
import React, { useCallback, useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { uiPublicPath } from '../../utils/uiPublicPath';
import { apiFetch } from '../../contexts/AuthContext';
import { formatDay } from '../../utils/dateFormat';
import { useVisibilityRefresh } from '../../hooks/useVisibilityRefresh';

interface ReferralSummary {
  code: string;
  path: string;
  policy: { referrer_discount_pct: number; referrer_discount_months: number; invitee_bonus_months: number; qualify_monthly_payments: number };
  counts: { signed_up: number; qualifying: number; rewarded: number };
  discount_until: string | null;
  invitee_offer: { available: boolean; bonus_months?: number; offer_until?: string };
}

const ReferralCard: React.FC<{ businessId: number }> = ({ businessId }) => {
  const { t } = useTranslation('plan');
  const [data, setData] = useState<ReferralSummary | null>(null);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState<'' | 'link' | 'message'>('');

  const load = useCallback(async () => {
    try {
      const r = await apiFetch(`/api/plan/${businessId}/referral`);
      if (r.status === 403) { setData(null); return; }   // 멤버 — 카드를 안 그린다
      const j = await r.json();
      if (!r.ok || !j?.success) throw new Error('load');
      setData(j.data); setFailed(false);
    } catch { setFailed(true); }
  }, [businessId]);
  useEffect(() => { void load(); }, [load]);
  useVisibilityRefresh(() => { void load(); });

  if (failed) return <Card data-testid="referral-card"><Err>{t('referral.loadFailed', '추천 정보를 불러오지 못했습니다.')}</Err></Card>;
  if (!data) return null;

  const link = `${window.location.origin}${data.path}`;
  const p = data.policy;
  // 카톡·메일에 그대로 붙일 소개 문구(링크 포함) — 받는 사람이 혜택을 바로 알게
  const message = t('referral.shareText', {
    bonus: p.invitee_bonus_months, link,
    defaultValue: '요즘 고객 일·업무 정리를 PlanQ 로 하고 있어요. 이 링크로 가입하면 첫 결제 때 {{bonus}}개월을 무료로 더 받아요.\n{{link}}',
  });
  const copy = async (what: 'link' | 'message') => {
    try {
      await navigator.clipboard.writeText(what === 'link' ? link : message);
      setCopied(what); window.setTimeout(() => setCopied(''), 2000);
    } catch { setCopied(''); }
  };
  // 폰 공유 시트(되는 기기만) — 취소는 조용히
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const share = async () => {
    try { await navigator.share({ title: 'PlanQ', text: message }); } catch { /* 취소 */ }
  };

  return (
    <Card data-testid="referral-card">
      <Title>{t('referral.title', '추천하고 할인 받기')}</Title>
      <Desc>
        {t('referral.desc', {
          pct: p.referrer_discount_pct, months: p.referrer_discount_months, bonus: p.invitee_bonus_months, n: p.qualify_monthly_payments,
          defaultValue: '아는 업체에 PlanQ 를 소개해 주세요. 소개받은 곳은 첫 결제 때 {{bonus}}개월을 무료로 더 받고, 그곳이 {{n}}번째 결제를 하면 우리 요금이 {{months}}개월 동안 {{pct}}% 할인됩니다.',
        })}
      </Desc>
      <LinkRow>
        <LinkBox data-testid="referral-link" title={link}>{link}</LinkBox>
        <CopyBtn type="button" onClick={() => { void copy('link'); }} data-testid="referral-copy">
          {copied === 'link' ? t('referral.copied', '복사됨') : t('referral.copy', '링크 복사')}
        </CopyBtn>
      </LinkRow>
      <ShareRow>
        <SubBtn type="button" onClick={() => { void copy('message'); }} data-testid="referral-copy-message">
          {copied === 'message' ? t('referral.copied', '복사됨') : t('referral.copyMessage', '소개 문구 복사')}
        </SubBtn>
        {canShare && (
          <SubBtn type="button" onClick={() => { void share(); }} data-testid="referral-share">{t('referral.share', '공유')}</SubBtn>
        )}
        <TermsLink href={uiPublicPath('/pricing#referral')} target="_blank" rel="noopener noreferrer" data-testid="referral-terms">{t('referral.terms', '조건 보기')}</TermsLink>
      </ShareRow>
      <Hint>{t('referral.codeHint', { code: data.code, defaultValue: '추천 코드 {{code}} — 시작하기 화면의 «추천 코드» 칸에 넣어도 됩니다.' })}</Hint>
      <Stats data-testid="referral-stats">
        <Stat><b>{data.counts.signed_up}</b><span>{t('referral.statSignedUp', '가입')}</span></Stat>
        <Stat><b>{data.counts.qualifying}</b><span>{t('referral.statQualifying', '확인 중')}</span></Stat>
        <Stat><b>{data.counts.rewarded}</b><span>{t('referral.statRewarded', '할인 받음')}</span></Stat>
      </Stats>
      {data.discount_until && (
        <Active data-testid="referral-active">
          {t('referral.active', { pct: p.referrer_discount_pct, date: formatDay(data.discount_until), defaultValue: '추천 할인 적용 중 — {{date}} 까지 요금 {{pct}}% 할인' })}
        </Active>
      )}
      {data.invitee_offer.available && (
        <Active data-testid="referral-invitee-offer">
          {t('referral.inviteeOffer', { months: data.invitee_offer.bonus_months || 1, defaultValue: '추천으로 오셨어요 — 첫 결제 때 {{months}}개월을 무료로 더 드려요.' })}
        </Active>
      )}
    </Card>
  );
};

export default ReferralCard;

// 요금제 화면 Section 과 같은 크기·테두리(PlanSettings Section)
const Card = styled.div`background:#fff;border:1px solid #E2E8F0;border-radius:14px;padding:20px 24px;display:flex;flex-direction:column;gap:10px;`;
const Title = styled.h3`margin:0;font-size:0.875rem;font-weight:700;color:#0F172A;`;
const Desc = styled.p`margin:0;font-size:0.8125rem;line-height:1.6;color:#334155;`;
const LinkRow = styled.div`display:flex;gap:8px;align-items:center;`;
const LinkBox = styled.div`
  flex:1;min-width:0;min-height:36px;display:flex;align-items:center;padding:0 12px;
  border:1px solid #CBD5E1;border-radius:8px;background:#F8FAFC;
  font-size:0.8125rem;color:#0F172A;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
`;
const CopyBtn = styled.button`
  flex-shrink:0;min-height:36px;padding:0 14px;font-size:0.8125rem;font-weight:700;color:#fff;
  background:#0D9488;border:none;border-radius:8px;cursor:pointer;
  &:hover{background:#0F766E;}
`;
const ShareRow = styled.div`display:flex;gap:8px;align-items:center;flex-wrap:wrap;`;
const SubBtn = styled.button`
  min-height:32px;padding:0 12px;font-size:0.75rem;font-weight:600;color:#0F766E;
  background:#fff;border:1px solid #99F6E4;border-radius:8px;cursor:pointer;
  &:hover{background:#F0FDFA;}
`;
const TermsLink = styled.a`font-size:0.75rem;font-weight:600;color:#64748B;text-decoration:underline;margin-left:auto;&:hover{color:#0F766E;}`;
const Hint = styled.span`font-size:0.75rem;color:#64748B;`;
const Stats = styled.div`display:flex;gap:24px;flex-wrap:wrap;`;
const Stat = styled.div`
  display:flex;align-items:baseline;gap:6px;
  b{font-size:1.125rem;font-weight:800;color:#0F172A;font-variant-numeric:tabular-nums;}
  span{font-size:0.75rem;color:#64748B;}
`;
const Active = styled.div`font-size:0.8125rem;font-weight:600;color:#0F766E;background:#F0FDFA;border:1px solid #99F6E4;border-radius:8px;padding:8px 12px;`;
const Err = styled.div`font-size:0.8125rem;color:#DC2626;`;
