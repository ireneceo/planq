// 한도 경고 카드 — DashboardPage 에 노출. 닳는 것(스토리지·Cue·Q Note)은 80%+, 자리(멤버·고객·프로젝트)는 넘쳤을 때만.
// 빨간 한도 도달 모달과 별도 — 이건 노란색 사전 안내.
//
// 2026-05-05 도입.
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { purchaseCopyKeys } from '../../utils/purchase';
import { fetchStatus } from '../../services/plan';
import { canPurchaseInApp } from '../../utils/purchase';
import { useAuth } from '../../contexts/AuthContext';

interface UsageBlock {
  members: number;
  clients: number;
  projects: number;
  conversations: number;
  storage_bytes: number;
  cue_actions_this_month: number;
  qnote_minutes_this_month: number;
}

interface PlanLimits {
  members_max: number | null;
  clients_max: number | null;
  projects_max: number | null;
  conversations_max: number | null;
  storage_bytes: number | null;
  cue_actions_monthly: number | null;
  qnote_minutes_monthly: number | null;
}

const WARN_THRESHOLD = 0.8;

interface Props {
  businessId: number | null;
}

const UsageWarningCard: React.FC<Props> = ({ businessId }) => {
  const { t } = useTranslation('common');
  const { user } = useAuth();
  const role = user?.business_role;
  const [usage, setUsage] = useState<UsageBlock | null>(null);
  const [limits, setLimits] = useState<PlanLimits | null>(null);
  // 결제 면제 (운영 #275) — 면제 워크스페이스는 체크아웃이 400 이라 업그레이드 CTA 가 막다른 길.
  const [exempt, setExempt] = useState(false);

  useEffect(() => {
    if (!businessId) return;
    let mounted = true;
    fetchStatus<{ usage: UsageBlock; plan?: { limits?: PlanLimits }; effective_limits?: Partial<PlanLimits> | null; exempt?: boolean }>(businessId)
      .then(d => {
        if (!mounted || !d) return;
        setUsage(d.usage);
        // 실제 적용 한도(체험 중 Cue·녹음 캡, add-on 포함) 우선 — 정가 한도로 경고하면 체험 중 50회 캡을 넘어도 조용하다
        setLimits({ ...(d.plan?.limits || {}), ...(d.effective_limits || {}) } as PlanLimits);
        setExempt(!!d.exempt);
      })
      .catch(() => {});
    return () => { mounted = false; };
  }, [businessId]);

  if (!usage || !limits) return null;

  const items: { key: string; label: string; current: number; limit: number; pct: number; format?: (n: number) => string }[] = [];
  // seat=true — 멤버·고객·프로젝트처럼 «정해서 쓰는 자리». 6명 쓰려고 6자리를 샀으면 6/6 이 정상이다.
  //   ★ 2026-11-17 Irene: *"멤버 6명 하려고 6명으로 했으니 한도 도달하지. 이 안내가 계속 나오면 이상한거 아니야?"*
  //   → 자리는 **넘쳤을 때(current > limit)만** 알린다. 더 추가하려는 순간엔 LimitReachedDialog 가 안내한다.
  //   쓰면 닳는 것(스토리지·Cue·Q Note)은 모르는 새 차서 기능이 멈추므로 80% 부터 미리 알린다.
  const push = (key: string, labelKey: string, current: number, limit: number | null, seat: boolean, fmt?: (n: number) => string) => {
    if (limit == null || limit === 0) return;
    const pct = current / limit;
    if (seat ? current <= limit : pct < WARN_THRESHOLD) return;
    items.push({ key, label: t(labelKey), current, limit, pct, format: fmt });
  };

  push('members',  'usageWarn.members',  usage.members,                  limits.members_max,          true);
  push('clients',  'usageWarn.clients',  usage.clients,                  limits.clients_max,          true);
  push('projects', 'usageWarn.projects', usage.projects,                 limits.projects_max,         true);
  push('storage',  'usageWarn.storage',  usage.storage_bytes,            limits.storage_bytes,        false, fmtBytes);
  push('cue',      'usageWarn.cue',      usage.cue_actions_this_month,   limits.cue_actions_monthly,  false);
  push('qnote',    'usageWarn.qnote',    usage.qnote_minutes_this_month, limits.qnote_minutes_monthly, false, fmtMinutes);

  if (items.length === 0) return null;

  // 실제로 넘친 항목(current > limit)이 있으면 "초과" 톤 — 빨강. 딱 찬 것(current == limit)은 «한도 도달» — 노랑.
  //   ★ 2026-10-09 새 팀 첫 길 점검 — 가입 직후 1인 워크스페이스가 멤버 1/1 을 «한도를 초과한 항목이 있어요 · 100%+» 빨강으로
  //     받았다. 넘친 것이 아니다. 한도에 닿으면 더 추가할 수 없다는 것만 알리면 된다.
  const anyOver = items.some(it => it.current > it.limit);
  const anyFull = !anyOver && items.some(it => it.pct >= 1);

  return (
    <Wrap role="alert" $over={anyOver}>
      <Header>
        <TitleArea>
          <Title $over={anyOver}>
            {anyOver
              ? t('usageWarn.titleOver', '한도를 초과한 항목이 있어요')
              : anyFull
                ? t('usageWarn.titleFull', '한도에 도달한 항목이 있어요')
                : t('usageWarn.title', '한도가 거의 찼습니다')}
          </Title>
          {anyFull && (
            <Subtitle>
              {exempt
                ? t('usageWarn.subtitleFullExempt', '더 쓰려면 한도를 늘려야 합니다. 플랫폼 관리자에게 문의해 주세요.')
                : t(purchaseCopyKeys('usageWarn.subtitleFull'), '더 쓰려면 플랜을 올리거나 추가 용량을 사세요.')}  {/* App Store 3.1.1 — 앱은 _native 중립 문구 */}
            </Subtitle>
          )}
          {anyOver && (
            <Subtitle>
              {exempt
                ? t('usageWarn.subtitleOverExempt', '초과 상태에선 신규 추가가 차단됩니다. 한도 조정은 플랫폼 관리자에게 문의해 주세요.')
                : t(purchaseCopyKeys('usageWarn.subtitleOver'), '초과 상태에선 신규 추가가 차단됩니다. 플랜을 올리거나 기존 항목을 정리하세요.')}
            </Subtitle>
          )}
        </TitleArea>
        <CtaGroup>
          {/* 앱에는 플랜 화면이 없다(3.1.3(f) · 2026-11-29) — 갈 곳 없는 링크를 두지 않는다 */}
          {canPurchaseInApp() && <CtaLink to="/business/settings/plan#usage">{t('usageWarn.detail', '사용량 자세히')}</CtaLink>}
          {/* App Store 3.1.1 — 네이티브에선 구매 유도 CTA 숨김. 사용량 확인 링크는 정보라 유지.
              결제 면제 워크스페이스도 같이 숨긴다 — 눌러도 체크아웃이 400 billing_exempt 다. */}
          {canPurchaseInApp() && !exempt && (
            <CtaPrimary to="/business/settings/plan" $danger={anyOver}>
              {anyOver
                ? t('usageWarn.ctaUpgrade', '지금 업그레이드')
                : t('usageWarn.cta', '플랜·Add-on')}
            </CtaPrimary>
          )}
        </CtaGroup>
      </Header>
      <List>
        {items.map(it => {
          const over = it.current > it.limit;
          // 표시 정책: percent cap 100%+ (160% 같은 부풀린 수치 노출 X), 실제 초과량 별도 라벨. 딱 찬 것은 100%.
          const pctLabel = over ? '100%+' : `${Math.min(100, Math.round(it.pct * 100))}%`;
          const overBy = over ? Math.max(0, it.current - it.limit) : 0;
          return (
            <Row key={it.key} $danger={over}>
              <RowLabel>{it.label}</RowLabel>
              <RowMeta>
                {(it.format ? it.format(it.current) : it.current.toLocaleString())} / {it.format ? it.format(it.limit) : it.limit.toLocaleString()}
                <Pct $over={over}>{pctLabel}</Pct>
                {over && overBy > 0 && !it.format && (
                  <OverBy>{t('usageWarn.overBy', { count: overBy, defaultValue: '({{count}} 초과)' })}</OverBy>
                )}
              </RowMeta>
              <Bar>
                <BarFill style={{ width: `${Math.min(100, it.pct * 100)}%` }} $danger={over} />
              </Bar>
              {/* 저장 공간은 막히기 전에 돈 안 드는 길 두 개를 같이 보인다(2026-12-15 · Fable §5-22 — AI 안내는 막혔을 때만) */}
              {it.key === 'storage' && (role === 'owner' || role === 'admin') && (
                <StorageHelp data-testid="usagewarn-storage-help">
                  {role === 'owner' && (
                    <HelpLinkBtn type="button" data-testid="usagewarn-cleanup"
                      onClick={() => window.dispatchEvent(new CustomEvent('planq:file-cleanup-open'))}>
                      {t('usageWarn.cleanup')}
                    </HelpLinkBtn>
                  )}
                  <HelpLink to="/business/settings/storage">{t('usageWarn.drive')}</HelpLink>
                </StorageHelp>
              )}
            </Row>
          );
        })}
      </List>
    </Wrap>
  );
};

export default UsageWarningCard;

function fmtBytes(n: number) {
  if (n >= 1024 ** 3) return `${(n / (1024 ** 3)).toFixed(1)}GB`;
  if (n >= 1024 ** 2) return `${(n / (1024 ** 2)).toFixed(0)}MB`;
  return `${(n / 1024).toFixed(0)}KB`;
}
function fmtMinutes(n: number) {
  if (n >= 60) return `${(n / 60).toFixed(1)}h`;
  return `${n}m`;
}

// 초과 상태일 때는 빨간 톤 (Error), 아니면 노란 톤 (Warning).
const Wrap = styled.div<{ $over?: boolean }>`
  background: ${p => p.$over ? '#FEF2F2' : '#FFFBEB'};
  border: 1px solid ${p => p.$over ? '#FECACA' : '#FDE68A'};
  border-radius: 10px;
  padding: 14px 16px 16px;
  margin-bottom: 16px;
`;
const Header = styled.div`
  display: flex; align-items: flex-start; justify-content: space-between;
  gap: 12px;
  margin-bottom: 10px;
  flex-wrap: wrap;
`;
const TitleArea = styled.div`
  display: flex; flex-direction: column; gap: 2px;
  flex: 1; min-width: 200px;
`;
const Title = styled.div<{ $over?: boolean }>`
  font-size: 0.875rem; font-weight: 700;
  color: ${p => p.$over ? '#991B1B' : '#78350F'};
`;
const Subtitle = styled.div`
  font-size: 0.75rem; color: #991B1B; line-height: 1.5;
`;
const CtaGroup = styled.div`
  display: flex; align-items: center; gap: 8px; flex-shrink: 0;
`;
const CtaLink = styled(Link)`
  font-size: 0.8125rem; font-weight: 600;
  color: #64748B; text-decoration: underline;
  &:hover { color: #334155; }
`;
// 사이클 N+20 — 초과 상태일 때 Primary 강조 (Danger red), 경고만일 때 amber.
const CtaPrimary = styled(Link)<{ $danger?: boolean }>`
  display: inline-flex; align-items: center;
  height: 36px; padding: 0 14px;
  font-size: 0.8125rem; font-weight: 600;
  color: #FFFFFF;
  background: ${p => p.$danger ? '#DC2626' : '#B45309'};
  border-radius: 8px;
  text-decoration: none;
  transition: background 0.15s;
  &:hover { background: ${p => p.$danger ? '#B91C1C' : '#92400E'}; }
`;
const OverBy = styled.span`
  font-size: 0.6875rem;
  color: #B91C1C;
  font-weight: 600;
  margin-left: 4px;
`;
const List = styled.div` display: flex; flex-direction: column; gap: 8px; `;
const Row = styled.div<{ $danger: boolean }>`
  display: grid;
  grid-template-columns: 1fr auto;
  grid-template-rows: auto auto;
  column-gap: 12px;
  align-items: baseline;
`;
const RowLabel = styled.div` font-size: 0.8125rem; color: #78350F; font-weight: 600; `;
const RowMeta = styled.div`
  font-size: 0.75rem; color: #92400E;
  display: flex; gap: 8px; align-items: baseline;
`;
const Pct = styled.span<{ $over?: boolean }>`
  font-weight: 700;
  color: ${p => p.$over ? '#B91C1C' : 'inherit'};
`;
const Bar = styled.div`
  grid-column: 1 / -1;
  height: 4px; border-radius: 2px;
  background: #FEF3C7; overflow: hidden;
`;
const BarFill = styled.div<{ $danger: boolean }>`
  height: 100%;
  background: ${p => p.$danger ? '#DC2626' : '#D97706'};
  transition: width 0.4s ease-out;
`;

const StorageHelp = styled.div`
  grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: 6px 14px; margin-top: 2px;
`;
const HelpLinkBtn = styled.button`
  background: none; border: 0; padding: 4px 0; min-height: 32px; cursor: pointer;
  color: #0F766E; font-size: 0.8125rem; font-weight: 600; text-decoration: underline;
`;
const HelpLink = styled(Link)`
  padding: 4px 0; min-height: 32px; display: inline-flex; align-items: center;
  color: #0F766E; font-size: 0.8125rem; font-weight: 600; text-decoration: underline;
`;
