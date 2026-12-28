// 새 안내 — ① 받는 사람 → ② 내용 → ③ 미리보기·보낼 주소 전부 → 확인창 → 보내기.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import ActionButton from '../Common/ActionButton';
import ConfirmDialog from '../Common/ConfirmDialog';
import FormDraftNote from '../Common/FormDraftNote';
import RecipientPicker, { pickedRecipients, Label, SearchInput, Area, AddrList, Err, type RecipientClient } from '../Common/RecipientPicker';
import { SegmentedToggle, SegmentedBtn } from '../Common/segmentedToggle';
import MailAiBar from '../../pages/QMail/MailAiBar';
import { useLocalDraft, useDraftKey } from '../../hooks/useLocalDraft';
import { formatDayTime } from '../../utils/dateFormat';
import { canPurchaseInApp } from '../../utils/purchase';
import NoticeButtonsEditor from './NoticeButtonsEditor';
import { useNoticeError } from './noticeText';
import {
  draftNoticeWithAi, fetchNoticeSetup, NoticeApiError, previewNotice, sendNotice,
  type NoticeButton, type NoticeDraft, type NoticePreview, type NoticeSetup,
} from '../../services/clientNotice';

type Step = 'to' | 'write' | 'check';
interface Content { subject: string; body: string; lang: 'ko' | 'en'; buttons: NoticeButton[] }
interface Props { businessId: number; setup: NoticeSetup; onFooter: (n: React.ReactNode) => void; onClose: () => void; onSent: (id: number) => void }

const newKey = () => `n-${Date.now().toString(36)}-${Array.from(crypto.getRandomValues(new Uint8Array(12)), (x) => x.toString(16).padStart(2, '0')).join('')}`;

const NoticeCompose: React.FC<Props> = ({ businessId, setup, onFooter, onClose, onSent }) => {
  const { t } = useTranslation('clientNotice');
  const navigate = useNavigate();
  const errorText = useNoticeError();
  const empty: Content = { subject: '', body: '', lang: setup.default_lang, buttons: [] };

  const [step, setStep] = useState<Step>('to');
  const [projectId, setProjectId] = useState<number | null>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [emails, setEmails] = useState<string[]>([]);
  // 쓰던 내용(받는 사람은 남기지 않는다 — 옛 명단으로 잘못 보내지 않게)
  const draftKey = useDraftKey('client-notice', 'new', businessId) || '';
  const restoredRef = useRef<Content | null>(null);
  const [content, setContent] = useState<Content>(empty);
  const draft = useLocalDraft<Content>({ key: draftKey, value: content, enabled: !!draftKey, isEmpty: (v) => !v.subject.trim() && !v.body.trim() && !v.buttons.length });
  const [showRestored, setShowRestored] = useState(false);
  useEffect(() => {
    if (!draft.restored || restoredRef.current) return;
    restoredRef.current = draft.restored.value;
    setContent({ ...empty, ...draft.restored.value }); setShowRestored(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [ask, setAsk] = useState('');
  const [aiLabel, setAiLabel] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiNote, setAiNote] = useState<string | null>(null);
  const [preview, setPreview] = useState<NoticePreview | null>(null);
  const [ack, setAck] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [badProject, setBadProject] = useState<{ ids: number[]; emails: string[] } | null>(null);
  const keyRef = useRef('');

  const clients: RecipientClient[] = useMemo(() => setup.clients.map((c) => ({
    id: c.id, name: c.name, company: c.company, email: c.email, blockedText: c.opted_out ? (t('to.optedOut') as string) : null,
  })), [setup.clients, t]);
  // 프로젝트를 고르면 그 프로젝트 고객으로 채운다
  const [projectClients, setProjectClients] = useState<Set<number> | null>(null);
  const pickProject = (id: number | null) => {
    setProjectId(id); setErr(null);
    if (!id) { setProjectClients(null); return; }
    fetchNoticeSetup(businessId, id).then((r) => {
      setProjectClients(new Set(r.clients.map((c) => c.id)));
      setPicked(new Set(r.clients.filter((c) => c.email && !c.opted_out).map((c) => c.id)));
    }).catch((e) => setErr(errorText(e)));
  };
  const shownClients = projectClients ? clients.filter((c) => projectClients.has(c.id) || picked.has(c.id)) : clients;
  const to = useMemo(() => pickedRecipients(clients, picked, emails), [clients, picked, emails]);
  const n = to.length;
  const left = Math.max(0, setup.quota.month_limit - setup.quota.month_used);
  const tooMany = n > setup.quota.per_send_max;
  const overMonth = n > left;
  const overDay = n > setup.quota.day_left;
  const limitText = tooMany ? t('to.overSend', { max: setup.quota.per_send_max }) : overMonth ? t('to.overMonth', { left }) : overDay ? t('to.overDay', { left: setup.quota.day_left }) : null;
  const set = (p: Partial<Content>) => setContent((c) => ({ ...c, ...p }));

  const runAi = async () => {
    const instruction = ask.trim(); if (!instruction || aiBusy) return;
    setAiBusy(true); setErr(null); setAiNote(null);
    try {
      const r = await draftNoticeWithAi(businessId, {
        instruction, lang: content.lang, ...(content.subject || content.body ? { current: { subject: content.subject, body: content.body } } : {}),
      });
      set({ subject: r.subject, body: r.body }); setAiLabel(r.button_label || ''); setAsk('');
      setAiNote(t(r.promo_removed ? 'write.promoRemoved' : 'write.aiDone') as string);
    } catch (e) { setErr(errorText(e)); } finally { setAiBusy(false); }
  };

  const body = (over?: { clients?: Set<number>; emails?: string[]; buttons?: NoticeButton[] }): NoticeDraft => ({
    ...content, buttons: over?.buttons ?? content.buttons, client_ids: [...(over?.clients ?? picked)], emails: over?.emails ?? emails,
  });
  const openPreview = async (over?: Parameters<typeof body>[0]) => {
    if (busy) return;
    setBusy(true); setErr(null); setBadProject(null);
    try {
      setPreview(await previewNotice(businessId, body(over)));
      keyRef.current = newKey(); setAck(false); setStep('check');
    } catch (e) {
      if (e instanceof NoticeApiError && e.code === 'project_button_recipients') {
        const d = e.data as { not_linked?: number[]; no_account?: number[]; direct?: string[] };
        setBadProject({ ids: [...(d.not_linked || []), ...(d.no_account || [])], emails: d.direct || [] });
      } else setErr(errorText(e));
    } finally { setBusy(false); }
  };
  const dropBad = () => {
    if (!badProject) return;
    const nextIds = new Set([...picked].filter((id) => !badProject.ids.includes(id)));
    const nextEmails = emails.filter((x) => !badProject.emails.some((b) => b.toLowerCase() === x.toLowerCase()));
    setPicked(nextIds); setEmails(nextEmails); setBadProject(null);
    if (!nextIds.size && !nextEmails.length) { setStep('to'); setErr(t('err.no_recipients') as string); return; }
    void openPreview({ clients: nextIds, emails: nextEmails });
  };
  const dropProjectButton = () => {
    const buttons = content.buttons.filter((b) => b.kind !== 'project');
    set({ buttons }); void openPreview({ buttons });
  };
  const doSend = async () => {
    setConfirm(false);
    if (busy) return;
    setBusy(true); setErr(null);
    try {
      const r = await sendNotice(businessId, { ...body(), idempotency_key: keyRef.current, promo_ack: ack });
      setContent(empty); draft.clear();
      onSent(r.notice.id);
    } catch (e) { setErr(errorText(e)); } finally { setBusy(false); }
  };

  const incomplete = !content.subject.trim() || !content.body.trim()
    || content.buttons.some((b) => !b.label.trim() || (b.kind === 'url' ? !b.url?.trim() : !b.ref_id));
  const blocked = setup.blocked;
  const sendable = !!preview && (!preview.promo.flag || ack);

  // 버튼 줄은 창의 바닥에 — 폰에서 껍데기가 함께 굴린다
  const footer = blocked ? null : step === 'to' ? (
    <>
      <ActionButton tone="secondary" size="md" onClick={onClose}>{t('cancel')}</ActionButton>
      <ActionButton tone="primary" size="md" disabled={!n || !!limitText || !setup.quota.platform_ok} onClick={() => { setErr(null); setStep('write'); }} data-testid="notice-next-write">{t('to.next', { n })}</ActionButton>
    </>
  ) : step === 'write' ? (
    <>
      <ActionButton tone="secondary" size="md" onClick={() => { setErr(null); setStep('to'); }}>{t('back')}</ActionButton>
      <ActionButton tone="primary" size="md" loading={busy} disabled={incomplete || aiBusy} onClick={() => void openPreview()} data-testid="notice-next-check">{t('write.next')}</ActionButton>
    </>
  ) : (
    <>
      <ActionButton tone="secondary" size="md" disabled={busy} onClick={() => { setErr(null); setStep('write'); }}>{t('back')}</ActionButton>
      <ActionButton tone="primary" size="md" loading={busy} disabled={!sendable} onClick={() => setConfirm(true)} data-testid="notice-send">{t('check.send', { n: preview?.recipients.length || 0 })}</ActionButton>
    </>
  );
  useEffect(() => { onFooter(footer); });   // eslint-disable-line react-hooks/exhaustive-deps

  if (blocked) {
    const go = blocked === 'free' ? '/business/settings/plan' : blocked === 'reply_to' ? '/business/settings/email' : null;
    return (
      <Gate data-testid={`notice-blocked-${blocked}`}>
        <span>{t(`blocked.${blocked}`)}</span>
        {/* App Store 3.1.1 — 앱 안에서는 요금제로 보내지 않는다 */}
        {go && (blocked !== 'free' || canPurchaseInApp()) && <ActionButton tone="primary" size="sm" onClick={() => { onClose(); navigate(go); }}>{t(`blocked.${blocked}Go`)}</ActionButton>}
      </Gate>
    );
  }

  return (
    <>
      <Steps aria-label={t('steps') as string}>{(['to', 'write', 'check'] as Step[]).map((s, i) => <li key={s} data-on={s === step || undefined} aria-current={s === step ? 'step' : undefined}>{i + 1}. {t(`step.${s}`)}</li>)}</Steps>
      {err && <Err role="alert" data-testid="notice-error">{err}</Err>}

      {step === 'to' && (
        <>
          <Quota $over={!!limitText || !setup.quota.platform_ok} data-testid="notice-quota">
            {!setup.quota.platform_ok ? t('err.platform_busy') : limitText || t('to.quota', { left, limit: setup.quota.month_limit })}
          </Quota>
          <RecipientPicker clients={shownClients} projects={setup.projects} projectId={projectId} onProjectId={pickProject} picked={picked} onPicked={setPicked}
            emails={emails} onEmails={setEmails} onError={setErr} allowDirect={setup.direct_allowed} directNote={t('to.trialNoDirect') as string} showSelectAll listTestId="notice-clients" />
        </>
      )}

      {step === 'write' && (
        <>
          <Info>{t('write.onlyNotice')}</Info>
          {showRestored && draft.restored && (
            <FormDraftNote savedAt={draft.restored.savedAt} testId="notice-draft" onDiscard={() => { draft.clear(); setContent(empty); setShowRestored(false); }} />
          )}
          {badProject && (
            <Warn role="alert" data-testid="notice-bad-project">
              <span>{t('write.badProject', { list: [...badProject.ids.map((id) => setup.clients.find((c) => c.id === id)?.name || `#${id}`), ...badProject.emails].join(', ') })}</span>
              <div>
                <ActionButton tone="secondary" size="xs" onClick={dropBad}>{t('write.dropPeople')}</ActionButton>
                <ActionButton tone="secondary" size="xs" onClick={dropProjectButton}>{t('write.dropButton')}</ActionButton>
              </div>
            </Warn>
          )}
          <SegmentedToggle role="radiogroup" aria-label={t('write.lang') as string} style={{ alignSelf: 'flex-start' }}>
            {(['ko', 'en'] as const).map((l) => <SegmentedBtn key={l} type="button" role="radio" aria-checked={content.lang === l} $active={content.lang === l} onClick={() => set({ lang: l })}>{t(`write.${l}`)}</SegmentedBtn>)}
          </SegmentedToggle>
          <MailAiBar value={ask} onChange={setAsk} onSubmit={() => void runAi()} busy={aiBusy} placeholder={t(content.body ? 'write.aiAgain' : 'write.aiPh') as string}
            ariaLabel={t('write.aiPh') as string} sendLabel={t('write.aiSend') as string} testId="notice-ai" cueAction="email_compose" />
          {aiNote && <Hint role="status">{aiNote}</Hint>}
          <Label>{t('write.subject')}</Label>
          <SearchInput value={content.subject} maxLength={120} onChange={(e) => set({ subject: e.target.value })} aria-label={t('write.subject') as string} data-testid="notice-subject" />
          <Label>{t('write.body')}</Label>
          <Area rows={9} value={content.body} maxLength={3000} onChange={(e) => set({ body: e.target.value })} aria-label={t('write.body') as string} data-testid="notice-body" />
          <NoticeButtonsEditor businessId={businessId} buttons={content.buttons} projects={setup.projects} suggestedLabel={aiLabel} onChange={(buttons) => { setBadProject(null); set({ buttons }); }} />
        </>
      )}

      {step === 'check' && preview && (
        <>
          <Meta><b>{t('check.from')}</b> {setup.sender.from_name} · {t('check.replyTo')} {setup.sender.reply_to}</Meta>
          <Meta><b>{t('write.subject')}</b> {preview.subject}</Meta>
          <Frame title={t('check.preview') as string} sandbox="" srcDoc={preview.html} data-testid="notice-preview" />
          {preview.notes.map((x) => <Hint key={`${x.code}${x.label}`}>{t(`check.${x.code}`, { label: x.label, at: x.at ? formatDayTime(new Date(x.at)) : '' })}</Hint>)}
          <Label>{t('check.addresses', { n: preview.recipients.length })}</Label>
          <AddrList data-testid="notice-addresses">{preview.recipients.map((r) => <li key={r.email}>{r.name ? <><b>{r.name}</b> · </> : null}{r.email}</li>)}</AddrList>
          {preview.excluded.length > 0 && <Hint>{t('check.excluded', { list: preview.excluded.map((r) => r.email).join(', ') })}</Hint>}
          {preview.promo.flag && (
            <Warn data-testid="notice-promo">
              <span>{t('check.promo', { list: preview.promo.words.join(', ') })}</span>
              <Ack><input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} data-testid="notice-promo-ack" />{t('check.promoAck')}</Ack>
            </Warn>
          )}
        </>
      )}

      <ConfirmDialog isOpen={confirm} onClose={() => setConfirm(false)} onConfirm={() => void doSend()} title={t('confirm.title') as string}
        confirmText={t('check.send', { n: preview?.recipients.length || 0 }) as string}
        message={t((preview?.recipients.length || 0) > 5 ? 'confirm.messageMore' : 'confirm.message', {
          n: preview?.recipients.length || 0, list: (preview?.recipients || []).slice(0, 5).map((r) => r.email).join('\n'), more: Math.max(0, (preview?.recipients.length || 0) - 5),
        }) as string} />
    </>
  );
};

export default NoticeCompose;

const Steps = styled.ol`
  margin: 0; padding: 0; list-style: none; display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: 0.8125rem; color: #64748B;
  li[data-on] { color: #0F766E; font-weight: 700; }
`;
const Quota = styled.div<{ $over: boolean }>`font-size: 0.8125rem; color: ${(p) => (p.$over ? '#B91C1C' : '#64748B')};`;
const Info = styled.div`font-size: 0.8125rem; line-height: 1.5; color: #475569; background: #F8FAFC; border-radius: 8px; padding: 8px 10px;`;
const Hint = styled.div`font-size: 0.8125rem; color: #64748B; line-height: 1.5; word-break: break-word;`;
const Meta = styled.div`font-size: 0.8125rem; color: #475569; word-break: break-word; b { color: #0F172A; margin-right: 6px; }`;
const Frame = styled.iframe`width: 100%; height: min(420px, 56vh); flex-shrink: 0; border: 1px solid #E2E8F0; border-radius: 10px; background: #fff;`;
const Warn = styled.div`
  display: flex; flex-direction: column; gap: 8px; padding: 10px 12px; border-radius: 8px; background: #FFFBEB; color: #92400E; font-size: 0.8125rem; line-height: 1.5;
  div { display: flex; gap: 8px; flex-wrap: wrap; }
`;
const Ack = styled.label`display: flex; align-items: center; gap: 8px; min-height: 40px; font-weight: 600; cursor: pointer;`;
const Gate = styled.div`display: flex; flex-direction: column; align-items: flex-start; gap: 12px; padding: 12px 0; font-size: 0.875rem; line-height: 1.6; color: #334155;`;
