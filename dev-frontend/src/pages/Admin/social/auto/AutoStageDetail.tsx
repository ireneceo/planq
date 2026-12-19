// «자동 운영» 단계 상세 — ① 계획(+ 상황판 연결 열쇠 · 글 자동 공개) · ② 제작 · ③ 유튜브 · ④ 도움말(덮임 표 16×2) · ⑥ 성과.
//   ⑤ SNS 는 AutoSnsDetail. 설계 docs/SNS_MARKETING_STRATEGY.md §4 · F4.
import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import AutoSaveField from '../../../../components/Common/AutoSaveField';
import PlanQSelect, { type PlanQSelectOption } from '../../../../components/Common/PlanQSelect';
import ActionButton from '../../../../components/Common/ActionButton';
import ConfirmDialog from '../../../../components/Common/ConfirmDialog';
import StandardModal from '../../../../components/Common/StandardModal';
import { type Overview, type RunView, putSettings, issueKey, revokeKey, kstLabel } from './autoApi';
import { ConfirmSwitch, PlainSwitch, Section, SectionTitle, Line, Label, Hint, SelWrap } from './autoParts';
import PlanWeeks from './PlanWeeks';

type Stages = Overview['stages'];
const TIMES = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);

export function RunLine({ run, testId }: { run: RunView | null; testId?: string }) {
  const { t, i18n } = useTranslation('admin');
  if (!run) return <Hint data-testid={testId}>{t('auto.run.never')}</Hint>;
  const c = run.counts || {};
  const parts = Object.entries(c).filter(([, v]) => typeof v === 'number').map(([k, v]) => t(`auto.count.${k}`, { n: v, defaultValue: `${k} ${v}` }));
  return (
    <Line data-testid={testId}>
      <b>{kstLabel(run.at, i18n.language)}</b>
      <span>{!run.finished ? t('auto.run.running') : run.ok ? t('auto.run.ok') : t('auto.run.failed')}</span>
      {parts.length > 0 && <span>{parts.join(' · ')}</span>}
      {run.message && <Msg>{run.message}</Msg>}
    </Line>
  );
}

function KeyBox({ keys, onChanged, onError }: { keys: Stages['plan']['keys']; onChanged: () => void; onError: (c: string) => void }) {
  const { t, i18n } = useTranslation('admin');
  const [open, setOpen] = useState(false);
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [issued, setIssued] = useState<string | null>(null);
  const [askRevoke, setAskRevoke] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);
  const close = () => { setOpen(false); setPw(''); setIssued(null); setCopied(false); };
  const submit = async () => {
    setBusy(true);
    try { const r = await issueKey(pw); setIssued(r.token); setPw(''); onChanged(); } catch (e) { onError((e as Error).message); } finally { setBusy(false); }
  };
  const live = keys[0];
  return (
    <Section data-testid="auto-key-box">
      <SectionTitle>{t('auto.key.title')} {live ? <Ok>● {t('auto.key.ok')}</Ok> : <Bad>● {t('auto.key.none')}</Bad>}</SectionTitle>
      {keys.map((k) => (
        <Line key={k.id}>
          <span>{k.name}</span>
          <span>{t('auto.key.lastUsed', { at: k.last_used_at ? kstLabel(k.last_used_at, i18n.language) : '—' })}</span>
          <span>{t('auto.key.expires', { at: kstLabel(k.expires_at, i18n.language), days: k.days_left })}</span>
          <ActionButton tone="danger" size="xs" data-testid={`auto-key-revoke-${k.id}`} onClick={() => setAskRevoke(k.id)}>{t('auto.key.revoke')}</ActionButton>
        </Line>
      ))}
      <Line>
        <ActionButton tone={live ? 'secondary' : 'primary'} size="sm" data-testid="auto-key-issue" onClick={() => setOpen(true)}>{t('auto.key.issue')}</ActionButton>
        <Hint>{t('auto.key.hint')}</Hint>
      </Line>
      <StandardModal open={open} onClose={close} title={t('auto.key.issue') as string} size="sm"
        footer={issued ? <ActionButton tone="primary" size="md" onClick={close}>{t('auto.key.done')}</ActionButton> : (
          <>
            <ActionButton tone="secondary" size="md" onClick={close}>{t('auto.key.cancel')}</ActionButton>
            <ActionButton tone="primary" size="md" disabled={!pw || busy} loading={busy} data-testid="auto-key-submit" onClick={() => { void submit(); }}>{t('auto.key.issueGo')}</ActionButton>
          </>
        )}>
        {issued ? (
          <KeyOnce>
            <p>{t('auto.key.once')}</p>
            <code data-testid="auto-key-value">{issued}</code>
            <ActionButton tone="secondary" size="sm" onClick={() => { void navigator.clipboard?.writeText(issued).then(() => setCopied(true)).catch(() => null); }}>
              {copied ? t('auto.key.copied') : t('auto.key.copy')}
            </ActionButton>
            <p>{t('auto.key.command')}</p>
            <code>bash /opt/planq/scripts/set-content-key.sh</code>
          </KeyOnce>
        ) : (
          <KeyOnce>
            <p>{t('auto.key.pwAsk')}</p>
            <input type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} aria-label={t('auto.key.pw') as string} data-testid="auto-key-pw" />
          </KeyOnce>
        )}
      </StandardModal>
      <ConfirmDialog isOpen={askRevoke != null} onClose={() => setAskRevoke(null)} variant="danger"
        title={t('auto.key.revokeTitle') as string} message={t('auto.key.revokeMsg') as string} confirmText={t('auto.key.revoke') as string}
        onConfirm={() => { const id = askRevoke; setAskRevoke(null); if (id) void revokeKey(id).then(onChanged).catch((e) => onError((e as Error).message)); }} />
    </Section>
  );
}

function PlanDetail({ plan, onChanged, onError }: { plan: Stages['plan']; onChanged: () => void; onError: (c: string) => void }) {
  const { t, i18n } = useTranslation('admin');
  const wdRef = useRef(plan.plan_day.weekday);
  const timeRef = useRef(plan.plan_day.time);
  const [reqBusy, setReqBusy] = useState(false);
  const wdOptions: PlanQSelectOption[] = [0, 1, 2, 3, 4, 5, 6].map((d) => ({ value: d, label: t(`auto.wd.${d}`) as string }));
  const timeOptions: PlanQSelectOption[] = TIMES.map((x) => ({ value: x, label: x }));
  const on = plan.switch.kind === 'toggle' && plan.switch.on;
  return (
    <Wrap data-testid="auto-plan-detail">
      <Section>
        <SectionTitle>{t('auto.plan.title')}</SectionTitle>
        <Line>
          <PlainSwitch on={on} label={t('auto.plan.on') as string} testId="auto-plan-toggle" patchFor={(next) => ({ plan: { enabled: next } })} onDone={onChanged} />
          <span>{on ? t('auto.plan.onText') : t('auto.plan.offText')}</span>
        </Line>
        <Line>
          <Label>{t('auto.plan.when')}</Label>
          <SelWrap>
            <AutoSaveField type="select" onSave={async () => { await putSettings({ plan: { weekday: wdRef.current } }); onChanged(); }}>
              <PlanQSelect size="sm" isSearchable={false} options={wdOptions} value={wdOptions.find((o) => o.value === plan.plan_day.weekday)}
                aria-label={t('auto.sns.weekday') as string} onChange={(o) => { wdRef.current = Number((o as PlanQSelectOption).value); }} />
            </AutoSaveField>
          </SelWrap>
          <SelWrap>
            <AutoSaveField type="select" onSave={async () => { await putSettings({ plan: { time: timeRef.current } }); onChanged(); }}>
              <PlanQSelect size="sm" isSearchable={false} options={timeOptions} value={timeOptions.find((o) => o.value === plan.plan_day.time)}
                aria-label={t('auto.sns.time') as string} onChange={(o) => { timeRef.current = String((o as PlanQSelectOption).value); }} />
            </AutoSaveField>
          </SelWrap>
          <Hint>{t('auto.sns.kstHint')}</Hint>
        </Line>
        <Line>
          <ActionButton tone="secondary" size="sm" data-testid="auto-run-request" loading={reqBusy}
            onClick={() => { setReqBusy(true); void putSettings({ run_request: {} }).then(onChanged).catch((e) => onError((e as Error).message)).finally(() => setReqBusy(false)); }}>
            {t('auto.plan.runNow')}
          </ActionButton>
          {plan.run_requested_at && <Hint>{t('auto.plan.requested', { at: kstLabel(plan.run_requested_at, i18n.language) })}</Hint>}
        </Line>
        <Label>{t('auto.lastRunLabel')}</Label>
        <RunLine run={plan.last} testId="auto-plan-last" />
        <Label>{t('auto.plan.attestLast')}</Label>
        <RunLine run={plan.attest_last} />
      </Section>
      <PlanWeeks weeks={plan.weeks || []} />
      <Section>
        <SectionTitle>{t('auto.plan.articleTitle')}</SectionTitle>
        <Line>
          <ConfirmSwitch on={plan.article_auto_publish} settingKey="article_auto_publish" label={t('auto.plan.articleOn') as string} testId="auto-article-toggle"
            title={t('auto.confirm.articleTitle') as string} message={t('auto.confirm.articleMsg') as string}
            confirmText={t('auto.confirm.turnOn') as string} onDone={onChanged} onError={onError} />
          <span>{t('auto.plan.articleOn')}</span>
        </Line>
      </Section>
      <KeyBox keys={plan.keys} onChanged={onChanged} onError={onError} />
    </Wrap>
  );
}

function HelpDetail({ help }: { help: Stages['help'] }) {
  const { t, i18n } = useTranslation('admin');
  return (
    <Wrap data-testid="auto-help-detail">
      <Section>
        <SectionTitle>{t('auto.help.title', { e: help.explainer, s: help.short, total: help.total })}</SectionTitle>
        <Hint>{t('auto.help.desc')}</Hint>
        <TableWrap>
          <table>
            <thead><tr><th>{t('auto.help.feature')}</th><th>{t('auto.help.articles')}</th><th>{t('auto.help.explainer')}</th><th>{t('auto.help.short')}</th></tr></thead>
            <tbody>
              {help.coverage.map((c) => (
                <tr key={c.key} data-testid={`auto-help-row-${c.key}`}>
                  <td>{i18n.language === 'en' ? c.name_en : c.name_ko}</td>
                  <td>{c.articles}</td>
                  <td>{c.explainer ? '✓' : '—'}</td>
                  <td>{c.short ? '✓' : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableWrap>
      </Section>
    </Wrap>
  );
}

export default function AutoStageDetail({ stage, ov, onChanged, onError }: { stage: 'plan' | 'make' | 'youtube' | 'help' | 'report'; ov: Overview; onChanged: () => void; onError: (c: string) => void }) {
  const { t, i18n } = useTranslation('admin');
  const s = ov.stages;
  if (stage === 'plan') return <PlanDetail plan={s.plan} onChanged={onChanged} onError={onError} />;
  if (stage === 'help') return <HelpDetail help={s.help} />;
  if (stage === 'make') {
    const c = s.make.counts;
    return (
      <Wrap data-testid="auto-make-detail">
        <Section>
          <SectionTitle>{t('auto.make.title')}</SectionTitle>
          <Line>{s.make.switch.on ? t('auto.make.scheduleOn') : t('auto.make.scheduleOff')}</Line>
          <Line>{(['planned', 'producing', 'needs_review', 'awaiting_link', 'published'] as const).map((k) => <span key={k}>{t(`auto.make.count.${k}`)} {c[k] || 0}</span>)}</Line>
          <Line>{t('auto.make.worker', { at: s.make.worker_seen_at ? kstLabel(s.make.worker_seen_at, i18n.language) : '—' })}</Line>
          <Line><Link to="/admin/videos" data-testid="auto-make-link">{t('auto.make.open')}</Link></Line>
        </Section>
      </Wrap>
    );
  }
  if (stage === 'youtube') {
    return (
      <Wrap data-testid="auto-youtube-detail">
        <Section>
          <SectionTitle>{t('auto.youtube.title')}</SectionTitle>
          <Line>{t('auto.youtube.today', { n: s.youtube.today, quota: s.youtube.quota })} · {t('auto.youtube.waiting', { n: s.youtube.waiting })}</Line>
          <Line>{s.youtube.switch.on ? t('auto.youtube.readyOn') : t('auto.youtube.readyOff')}</Line>
          <Line><Link to="/admin/social?tab=channels">{t('auto.youtube.openChannels')}</Link></Line>
        </Section>
      </Wrap>
    );
  }
  return (
    <Wrap data-testid="auto-report-detail">
      <Section>
        <SectionTitle>{t('auto.report.title')}</SectionTitle>
        <RunLine run={s.report.last} testId="auto-report-last" />
        <Hint>{t('auto.report.desc')}</Hint>
      </Section>
    </Wrap>
  );
}

const Wrap = styled.div`display: flex; flex-direction: column; gap: 12px; min-width: 0;`;
const Msg = styled.span`flex-basis: 100%; color: #475569; white-space: pre-wrap; overflow-wrap: anywhere;`;
const Ok = styled.span`color: #15803D; font-size: 0.8125rem; font-weight: 600; margin-left: 6px;`;
const Bad = styled.span`color: #BE123C; font-size: 0.8125rem; font-weight: 600; margin-left: 6px;`;
const KeyOnce = styled.div`
  display: flex; flex-direction: column; gap: 10px; font-size: 0.875rem; color: #334155;
  p { margin: 0; line-height: 1.6; }
  code { display: block; padding: 8px 10px; background: #F1F5F9; border-radius: 8px; font-size: 0.8125rem; overflow-wrap: anywhere; user-select: all; }
  input { height: 40px; padding: 0 12px; border: 1px solid #CBD5E1; border-radius: 8px; font: inherit; }
`;
const TableWrap = styled.div`
  overflow-x: auto;
  table { width: 100%; border-collapse: collapse; font-size: 0.8125rem; }
  th, td { padding: 6px 8px; border-bottom: 1px solid #F1F5F9; text-align: left; white-space: nowrap; }
  th { color: #64748B; font-weight: 600; }
`;
