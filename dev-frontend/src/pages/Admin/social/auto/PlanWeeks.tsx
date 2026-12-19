// «① 계획» 상세의 주간 계획 표 — 상황판이 보낸 계획(content_plans)이 어느 자리에 무엇을 정했고, 실제로 그 자리에 들었는지.
//   서버 한 벌 services/content/supplyPlan.weeksView(개요 응답 stages.plan.weeks) — 화면이 따로 모으지 않는다.
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { type PlanWeek, kstLabel } from './autoApi';
import { Section, SectionTitle, Hint } from './autoParts';
import { formatDay } from '../../../../utils/dateFormat';

export default function PlanWeeks({ weeks }: { weeks: PlanWeek[] }) {
  const { t, i18n } = useTranslation('admin');
  const locale = i18n.language === 'en' ? 'en-US' : 'ko-KR';
  const channel = (p: string | null) => (p ? (t(`social.provider.${p}`) as string) : (t('auto.plan.anyChannel') as string));
  return (
    <Section data-testid="auto-plan-weeks">
      <SectionTitle>{t('auto.plan.weeksTitle')}</SectionTitle>
      {!weeks.length && <Hint data-testid="auto-plan-weeks-empty">{t('auto.plan.weeksEmpty')}</Hint>}
      {weeks.map((w) => (
        <div key={w.week_start} data-testid={`auto-plan-week-${w.week_start}`}>
          <WeekHead>{t('auto.plan.weekOf', { date: formatDay(w.week_start, { locale }) })}{!w.by_board && <Hint as="span"> · {t('auto.plan.weeksByPerson')}</Hint>}</WeekHead>
          <Table>
            <table>
              <thead><tr><th>{t('auto.plan.colSlot')}</th><th>{t('auto.plan.colKind')}</th><th>{t('auto.plan.colWhat')}</th><th>{t('auto.plan.colChannel')}</th><th>{t('auto.plan.colPlaced')}</th></tr></thead>
              <tbody>
                {w.items.map((it, i) => (
                  <tr key={`${it.slot_at}-${i}`} data-testid={`auto-plan-item-${it.ref_type}-${it.ref_id}`}>
                    <td>{kstLabel(it.slot_at, i18n.language)}</td>
                    <td>{t(`auto.kind.${it.kind}`)}</td>
                    <td>{it.label || t('auto.plan.refMissing', { id: it.ref_id })}</td>
                    <td>{channel(it.provider)}</td>
                    <td>{it.placed.length ? it.placed.map((p) => `${channel(p)} ✓`).join(' · ') : t('auto.plan.placedNone')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Table>
        </div>
      ))}
    </Section>
  );
}

const WeekHead = styled.div`font-size: 0.8125rem; font-weight: 600; color: #334155; margin: 4px 0;`;
const Table = styled.div`
  overflow-x: auto;
  table { width: 100%; border-collapse: collapse; font-size: 0.8125rem; color: #334155; }
  th, td { text-align: left; padding: 6px 8px; border-bottom: 1px solid #E2E8F0; vertical-align: top; }
  th { color: #64748B; font-weight: 600; white-space: nowrap; }
  td { overflow-wrap: anywhere; }
`;
