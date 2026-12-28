// 플랜 비교표 — 플랜을 늘 옆으로 나란히 둔다(아래로 쌓으면 비교가 안 된다). 좁으면 항목 이름을 한 번만 쓴다.
//   접히는 기준은 화면이 아니라 이 표가 놓인 칸의 폭(@container plancmp) — 사이드바·설정 메뉴 때문에 칸이 화면보다 500px 좁다.
//   1000px 이상 = 카드 · 560~999 = 왼쪽 이름 칸 + 값 · 560 미만(폰) = 이름 띠 아래 값. DOM 은 한 벌, 모양만 CSS subgrid 로 바꾼다.
import React from 'react';
import styled, { css } from 'styled-components';
import { useTranslation } from 'react-i18next';
import {
  formatPrice, formatLimit, formatBytes, formatMinutes, planDisplayName,
  type PlanDef, type PlanCode, type BillingCycle, type Currency,
} from '../../services/plan';
import { CheckIcon } from '../../components/Common/Icons';
import { mediaPhone } from '../../theme/breakpoints';

interface Props {
  plans: PlanDef[];
  currentCode: PlanCode;
  scheduledCode?: PlanCode | null;
  cycle: BillingCycle;
  currency: Currency;
  renderCta: (p: PlanDef) => React.ReactNode;
}

interface Row {
  key: string;
  label: string;
  value: (p: PlanDef) => React.ReactNode;
  hl?: boolean;
  nowrap?: boolean;
  testId?: (p: PlanDef) => string;
}

type Vars = React.CSSProperties & Record<`--${string}`, number>;

const PlanCompareTable: React.FC<Props> = ({ plans, currentCode, scheduledCode, cycle, currency, renderCta }) => {
  const { t, i18n } = useTranslation('plan');
  const flag = (on: boolean) => (on ? <CheckIcon size={14} /> : '—');
  const rows: Row[] = [
    { key: 'members', label: t('features.members'), value: p => formatLimit(p.limits.members_max) },
    { key: 'extraMember', label: t('features.extraMember', '1명 추가마다'), testId: p => `plan-extra-member-${p.code}`,
      value: p => (p.extra_member ? <><NoWrap>{t('features.extraMemberValue', { price: formatPrice(p.extra_member.price_monthly[currency], currency) })}</NoWrap>{p.extra_member.max_units ? <> <Cap>{t('features.extraMemberCap', { max: p.extra_member.max_units })}</Cap></> : null}</> : '—') },
    { key: 'clients', label: t('features.clients'), value: p => formatLimit(p.limits.clients_max) },
    { key: 'projects', label: t('features.projects'), value: p => formatLimit(p.limits.projects_max) },
    { key: 'conversations', label: t('features.conversations'), value: p => formatLimit(p.limits.conversations_max) },
    { key: 'storage', label: t('features.storage'), hl: true, value: p => formatBytes(p.limits.storage_bytes) },
    { key: 'fileSize', label: t('features.fileSize'), value: p => formatBytes(p.limits.file_size_max_bytes) },
    { key: 'cue', label: t('features.cue'), hl: true, value: p => formatLimit(p.limits.cue_actions_monthly) },
    { key: 'qnote', label: t('features.qnote'), hl: true, value: p => formatMinutes(p.limits.qnote_minutes_monthly) },
    { key: 'externalCloud', label: t('features.externalCloud'), value: p => flag(!!p.features.external_cloud) },
    { key: 'dataExport', label: t('features.dataExport'), value: p => flag(!!p.features.data_export) },
    { key: 'apiAccess', label: t('features.apiAccess'), value: p => flag(!!p.features.api_access) },
    { key: 'retention', label: t('features.retention'), value: p => `${p.limits.trash_retention_days} ${t('features.days')}` },
    { key: 'support', label: t('features.support'), value: p => t(`support.${p.support}`) },
    { key: 'sla', label: t('features.sla'), value: p => (p.sla ? `${p.sla}%` : '—') },
  ];
  const isEn = (i18n.language || '').startsWith('en');

  return (
    <Wrap>
      <PlanGrid $count={plans.length} $rows={rows.length} data-testid="plan-compare-grid">
        {plans.map((p, c) => {
          const isCurrent = p.code === currentCode;
          const isScheduled = !!scheduledCode && p.code === scheduledCode;
          const price = cycle === 'yearly' ? p.price_yearly[currency] : p.price_monthly[currency];
          return (
            <PlanCol key={p.code} $current={isCurrent} data-plan={p.code} style={{ '--c': c + 1 } as Vars}>
              {isCurrent && <TopRibbon>{t('comparison.current')}</TopRibbon>}
              {isScheduled && <TopRibbon $warn>{t('comparison.scheduled')}</TopRibbon>}
              <PlanColHead>
                <PlanName>{planDisplayName(p)}</PlanName>
                <PlanEn>{p.name}</PlanEn>
                <ColPriceRow>
                  {p.code === 'enterprise' ? (
                    <ColPrice>{t('comparison.contact')}</ColPrice>
                  ) : price === 0 ? (
                    <ColPrice>{t('comparison.free')}</ColPrice>
                  ) : (
                    <>
                      <ColPrice>{formatPrice(price, currency)}</ColPrice>
                      <ColPriceUnit>/ {cycle === 'yearly' ? t('comparison.year') : t('comparison.month')}</ColPriceUnit>
                    </>
                  )}
                </ColPriceRow>
                {price !== 0 && p.code !== 'enterprise' && <VatText>{currency === 'KRW' ? t('comparison.vat') : t('comparison.vatUsd', 'USD · VAT 별도 없음')}</VatText>}
                <PlanTarget>{isEn ? (p.target || p.target_ko) : p.target_ko}</PlanTarget>
              </PlanColHead>
              <FeatureList>
                {rows.map((r, i) => (
                  <FeatItem key={r.key} $hl={r.hl} data-row={r.key} data-testid={r.testId?.(p)} style={{ '--i': i } as Vars}>
                    <FK>{r.label}</FK><FV $nowrap={r.nowrap}>{r.value(p)}</FV>
                  </FeatItem>
                ))}
              </FeatureList>
              <ColCta>{renderCta(p)}</ColCta>
            </PlanCol>
          );
        })}
        {/* 좁을 때만 보이는 이름 한 벌 — 화면 낭독기는 칸 안의 이름을 읽는다 */}
        {rows.map((r, i) => (
          <RowLabel key={r.key} aria-hidden="true" $hl={r.hl} data-row-label={r.key} style={{ '--i': i } as Vars}>{r.label}</RowLabel>
        ))}
      </PlanGrid>
    </Wrap>
  );
};

export default PlanCompareTable;

const TABLE = '@container plancmp (max-width: 999px)';
const PHONE = '@container plancmp (max-width: 559px)';
/** 표 모양(이름 한 번만) — subgrid 를 모르는 옛 브라우저는 카드 2칸·1칸으로 남는다. */
const compact = (inner: ReturnType<typeof css>) => css`@supports (grid-template-rows: subgrid) { ${TABLE} { ${inner} } }`;
const phone = (inner: ReturnType<typeof css>) => css`@supports (grid-template-rows: subgrid) { ${PHONE} { ${inner} } }`;

const Wrap = styled.div`
  container: plancmp / inline-size;
  ${mediaPhone} { margin: 0 -12px; }
`;
/** 추가 상한 — 칸이 좁으면 금액 아래 줄로 통째로 내려간다 */
const NoWrap = styled.span`white-space:nowrap;`;
const Cap = styled.span`display:inline-block;white-space:nowrap;font-size:0.92em;font-weight:500;color:#64748B;`;
const PlanGrid = styled.div<{ $count: number; $rows: number }>`
  display:grid;grid-template-columns:repeat(${p => p.$count}, minmax(0, 1fr));gap:14px;
  ${TABLE} { grid-template-columns:repeat(2, minmax(0, 1fr)); }
  ${PHONE} { grid-template-columns:1fr; }
  ${p => compact(css`
    gap:0;grid-template-columns:minmax(112px, 1.2fr) repeat(${p.$count}, minmax(0, 1fr));
    grid-template-rows:repeat(${p.$rows + 2}, auto);
  `)}
  ${p => phone(css`
    grid-template-columns:repeat(${p.$count}, minmax(0, 1fr));
    grid-template-rows:repeat(${p.$rows * 2 + 2}, auto);
  `)}
`;
const PlanCol = styled.div<{ $current: boolean }>`
  position:relative;display:flex;flex-direction:column;min-width:0;
  background:#fff;border:${p => p.$current ? '2px solid #14B8A6' : '1px solid #E2E8F0'};
  border-radius:14px;padding:20px 16px;gap:12px;
  ${p => p.$current ? 'box-shadow:0 4px 12px rgba(20,184,166,0.08);' : ''}
  ${p => compact(css`
    display:grid;grid-template-rows:subgrid;grid-template-columns:minmax(0, 1fr);
    grid-column:calc(var(--c) + 1);grid-row:1 / -1;
    gap:0;padding:0;border:none;box-shadow:none;border-radius:10px;
    background:${p.$current ? '#F0FDFA' : 'transparent'};
  `)}
  ${phone(css`grid-column:var(--c);`)}
`;
const TopRibbon = styled.div<{ $warn?: boolean }>`
  position:absolute;top:-10px;left:50%;transform:translateX(-50%);white-space:nowrap;
  padding:3px 12px;background:${p => p.$warn ? '#F59E0B' : '#14B8A6'};color:#fff;
  border-radius:999px;font-size:0.625rem;font-weight:700;letter-spacing:0.2px;
  ${compact(css`top:6px;padding:2px 8px;`)}
  ${phone(css`padding:2px 6px;letter-spacing:0;`)}
`;
const PlanColHead = styled.div`
  text-align:center;padding-bottom:12px;border-bottom:1px solid #F1F5F9;
  ${compact(css`grid-row:1;padding:30px 6px 12px;border-bottom-color:#E2E8F0;`)}
  ${phone(css`padding:30px 3px 10px;border-bottom:none;`)}
`;
const PlanName = styled.div`font-size:1rem;font-weight:700;color:#0F172A;${phone(css`font-size:0.875rem;`)}`;
const PlanEn = styled.div`font-size:0.6875rem;color:#94A3B8;letter-spacing:0.3px;text-transform:uppercase;margin-top:2px;`;
const ColPriceRow = styled.div`
  margin-top:12px;display:flex;align-items:baseline;justify-content:center;gap:4px;min-height:32px;
  ${compact(css`flex-direction:column;align-items:center;justify-content:flex-start;gap:0;min-height:0;margin-top:8px;`)}
`;
const ColPrice = styled.div`
  font-size:1.375rem;font-weight:800;color:#0F172A;white-space:nowrap;
  ${compact(css`font-size:min(1.25rem, 3.2cqi);`)}
  ${phone(css`font-size:min(1rem, 4.4cqi);`)}
`;
const ColPriceUnit = styled.div`font-size:0.75rem;color:#64748B;`;
const VatText = styled.div`font-size:0.625rem;color:#94A3B8;margin-top:2px;`;
const PlanTarget = styled.div`
  font-size:0.75rem;color:#64748B;margin-top:8px;line-height:1.4;word-break:keep-all;overflow-wrap:anywhere;
  ${phone(css`font-size:0.6875rem;margin-top:6px;`)}
`;
const FeatureList = styled.div`
  display:flex;flex-direction:column;gap:6px;flex:1;
  ${compact(css`display:contents;`)}
`;
const FeatItem = styled.div<{ $hl?: boolean }>`
  position:relative;display:flex;justify-content:space-between;gap:8px;font-size:0.75rem;align-items:center;
  ${p => p.$hl
    ? 'background:#F8FAFC;padding:8px 10px;border-radius:6px;margin:2px 0;'
    : 'padding:2px 10px;'}
  ${p => compact(css`
    grid-row:calc(var(--i) + 2);justify-content:center;text-align:center;
    margin:0;padding:5px 4px;border-radius:0;border-bottom:1px solid #F1F5F9;
    background:${p.$hl ? 'rgba(15,23,42,0.03)' : 'transparent'};
  `)}
  ${phone(css`grid-row:calc(var(--i) * 2 + 3);padding:5px 2px;border-bottom:none;background:transparent;`)}
`;
const FK = styled.span`
  color:#64748B;
  ${compact(css`position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;`)}
`;
const FV = styled.span<{ $nowrap?: boolean }>`
  color:#0F172A;font-weight:600;word-break:keep-all;overflow-wrap:anywhere;min-width:0;
  ${p => p.$nowrap ? 'white-space:nowrap;' : ''}
  ${phone(css`font-size:min(0.75rem, 4cqi);`)}
`;
const RowLabel = styled.div<{ $hl?: boolean }>`
  display:none;
  ${p => compact(css`
    display:flex;align-items:center;grid-column:1;grid-row:calc(var(--i) + 2);
    padding:5px 8px;font-size:0.75rem;color:#475569;word-break:keep-all;
    border-bottom:1px solid #F1F5F9;
    ${p.$hl ? 'background:rgba(15,23,42,0.03);font-weight:600;color:#0F172A;' : ''}
  `)}
  ${phone(css`
    grid-column:1 / -1;grid-row:calc(var(--i) * 2 + 2);position:relative;z-index:1;
    padding:3px 8px;font-size:0.6875rem;background:#F1F5F9;border-bottom:none;
  `)}
`;
const ColCta = styled.div`
  display:flex;flex-direction:column;gap:6px;padding-top:8px;
  ${compact(css`
    grid-row:-2;padding:10px 6px;
    button{height:auto;min-height:36px;padding:6px 4px;line-height:1.25;white-space:normal;word-break:keep-all;}
  `)}
  ${phone(css`padding:10px 3px;button{min-height:44px;padding:6px 0;font-size:min(0.75rem, 3.9cqi);}`)}
`;
