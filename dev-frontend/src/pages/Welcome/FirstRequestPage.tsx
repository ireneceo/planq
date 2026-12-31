// 첫날 3단계 /first — 고객사 이름 → 부탁한 말 붙여 넣기 → 담당과 마감 (2026-12-30 · docs/FIRST_DAY_DESIGN.md §3)
//   새로 만든 워크스페이스의 대표에게만 저절로 뜬다(판정 utils/firstGate). 문구는 Irene 확정 원본 — 고치지 않는다.
//   ★ 고객·할 일은 기존 문으로 만든다(/api/clients/:biz/managed · /api/tasks/ai-create). 저장은 3단계에서 한 번에.
//   ★ 붙여 넣은 글을 AI 가 못 읽어도(한도·장애·잡담) 막지 않는다 — 첫 줄을 제목으로 두고 그대로 간다.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import styled from 'styled-components';
import { useAuth, apiFetch } from '../../contexts/AuthContext';
import PlanQSelect from '../../components/Common/PlanQSelect';
import SingleDateField from '../../components/Common/SingleDateField';
import ClientLinkLine from '../../components/QTask/ClientLinkLine';
import DelegateByEmail, { type DelegateResult } from '../../components/QTask/DelegateByEmail';
import NotionMove from '../../components/Landing/NotionMove';
import StuckHelp from '../../components/Common/StuckHelp';
import { listMembersShared } from '../../services/workspace';
import { recordOnboarding } from '../../services/onboardingEvents';
import { draftFromPaste, registerPaste, type PasteDraft } from '../../services/taskPaste';
import { isEnterAction } from '../../utils/imeKey';
import { holdFirst, needsPick, PICK_PATH } from '../../utils/firstGate';
import {
  Page, TopBar, Brand, TopBtn, StepText, Main, Title, Sub, Card, CardTitle, FieldLabel, TextInput, TextArea, Row, Actions,
  PrimaryBtn, SecondaryBtn, ErrText, OkText, Hint,
} from './setupDraftStyles';

type Step = 1 | 2 | 3 | 4;
interface ClientRow { id: number; display_name: string | null; company_name: string | null; status?: string }
const norm = (s: string | null | undefined) => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();
const firstLine = (s: string) => (s.split(/\r?\n/).map((l) => l.trim()).find(Boolean) || '').slice(0, 100);

const FirstRequestPage: React.FC = () => {
  const { t, i18n } = useTranslation('first');
  const { user } = useAuth();
  const bizId = Number(user?.business_id) || 0;
  const [ready, setReady] = useState(false);
  const [loadErr, setLoadErr] = useState(false);
  const [step, setStep] = useState<Step>(1);
  const [today, setToday] = useState('');
  const [client, setClient] = useState('');
  const [text, setText] = useState('');
  const [drafts, setDrafts] = useState<PasteDraft[]>([]);
  const [people, setPeople] = useState<{ value: number; label: string }[]>([]);
  const [unread, setUnread] = useState(false);      // 부탁을 못 찾았거나 AI 를 못 불렀다
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [made, setMade] = useState<{ id: number; title: string }[]>([]);
  const [clientId, setClientId] = useState<number | null>(null);
  const [inviting, setInviting] = useState(false);
  const [handed, setHanded] = useState<DelegateResult | null>(null);
  const pastedAt = useRef(0);

  const load = useCallback(async () => {
    if (!bizId) return;
    setLoadErr(false);
    try {
      const r = await apiFetch(`/api/businesses/${bizId}/first-request`);
      const j = await r.json().catch(() => null);
      // 대표가 아니거나 · 옛 워크스페이스거나 · 이미 첫 할 일이 있으면 여기 있을 까닭이 없다
      if (r.status === 403 || (j?.success && (!j.data.status || j.data.status === 'done'))) { window.location.replace('/dashboard'); return; }
      if (!r.ok || !j?.success) throw new Error('load');
      setToday(j.data.today); setReady(true);
    } catch { setLoadErr(true); }
  }, [bizId]);
  // 쓸 기능 고르기가 먼저다 — 옛 주소로 바로 열어도 그리로
  const pickFirst = needsPick(user);
  useEffect(() => { if (pickFirst) window.location.replace(PICK_PATH); else void load(); }, [load, pickFirst]);
  useEffect(() => {
    if (!bizId) return;
    listMembersShared(bizId).then((rows) => setPeople(rows
      .filter((m) => m.user_id && m.role !== 'ai' && !m.user?.is_ai)
      .map((m) => ({ value: Number(m.user_id), label: m.user?.display_name || m.user?.name || '' })).filter((m) => m.label)))
      .catch(() => { /* 못 읽으면 «나» 만 */ });
  }, [bizId]);
  useEffect(() => { if (ready && step <= 3) recordOnboarding('first_view', { n: step }, bizId); window.scrollTo?.(0, 0); }, [ready, step, bizId]);

  const myId = Number(user?.id) || 0;
  const options = useMemo(() => {
    const others = people.filter((p) => p.value !== myId);
    return [{ value: myId, label: t('s3.me', { name: user?.name || '' }) as string }, ...others];
  }, [people, myId, t, user?.name]);

  const later = async () => {
    if (busy) return;
    setBusy(true);
    recordOnboarding('first_skip', { n: step }, bizId);
    try {
      const r = await apiFetch(`/api/businesses/${bizId}/first-request`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'skipped' }) });
      if (!r.ok) holdFirst();
    } catch { holdFirst(); /* 못 남겨도 나간다 — 다음에 앱을 열 때 다시 뜬다 */ }
    window.location.assign('/dashboard');
  };

  const toPaste = () => { if (!client.trim()) { setErr(t('s1.required') as string); return; } setErr(''); setStep(2); };
  const toAssign = async () => {
    const v = text.trim();
    if (!v) { setErr(t('s2.required') as string); return; }
    if (busy) return;
    setBusy(true); setErr('');
    pastedAt.current = pastedAt.current || Date.now();
    const r = await draftFromPaste(bizId, v, i18n.language?.startsWith('en') ? 'en' : 'ko');
    setBusy(false);
    if (r.today) setToday(r.today);
    setUnread(!r.drafts.length);
    setDrafts((r.drafts.length ? r.drafts : [{ key: 'self', title: firstLine(v), source_excerpt: v, client_id: null, assignee_user_id: null, due: '' }])
      .map((d) => ({ ...d, assignee_user_id: d.assignee_user_id || myId })));
    setStep(3);
  };
  const patch = (key: string, p: Partial<PasteDraft>) => setDrafts((l) => l.map((d) => (d.key === key ? { ...d, ...p } : d)));

  /** 같은 이름의 고객이 있으면 그 고객, 없으면 새로. 다시 눌러도 두 번 만들지 않는다. */
  const ensureClient = async (): Promise<number | null> => {
    if (clientId) return clientId;
    const want = norm(client);
    const lr = await apiFetch(`/api/clients/${bizId}`);
    const lj = await lr.json().catch(() => null);
    const hit = ((lj?.data || []) as ClientRow[]).find((c) => c.status !== 'archived' && (norm(c.company_name) === want || norm(c.display_name) === want));
    let id = hit?.id || null;
    if (!id) {
      const r = await apiFetch(`/api/clients/${bizId}/managed`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ company_name: client.trim() }) });
      const j = await r.json().catch(() => null);
      id = r.ok && j?.success ? Number(j.data.id) : null;
    }
    if (id) setClientId(id);
    return id;
  };
  const save = async () => {
    if (busy) return;
    if (drafts.some((d) => !d.title.trim())) { setErr(t('s3.titleRequired') as string); return; }
    setBusy(true); setErr('');
    try {
      const cid = await ensureClient();
      if (!cid) { setErr(t('saveFailed') as string); return; }
      const created = await registerPaste(bizId, today, drafts.map((d) => ({ ...d, client_id: cid })));
      if (!created || !created.length) { setErr(t('saveFailed') as string); return; }
      setMade(created);
      recordOnboarding('paste_done', { count: created.length, ms: Date.now() - pastedAt.current }, bizId);
      recordOnboarding('first_done', undefined, bizId);
      setStep(4);
    } catch { setErr(t('saveFailed') as string); } finally { setBusy(false); }
  };

  const head = (
    <TopBar>
      <Brand>Plan<span>Q</span></Brand>
      <Row>
        {ready && step < 4 && <StepText data-testid="first-step">{t('step', { n: step })}</StepText>}
        {ready && step < 4 && <TopBtn type="button" onClick={() => { void later(); }} disabled={busy} data-testid="first-later">{t('later')}</TopBtn>}
      </Row>
    </TopBar>
  );
  if (!ready) {
    return (
      <Page data-testid="first-page">{head}<Main>
        {!loadErr ? <Hint>{t('loading')}</Hint> : (
          <Card><ErrText role="alert">{t('loadFailed')}</ErrText>
            <Actions>
              <SecondaryBtn type="button" onClick={() => { void load(); }}>{t('retry')}</SecondaryBtn>
              <PrimaryBtn type="button" onClick={() => window.location.assign('/dashboard')}>{t('goDashboard')}</PrimaryBtn>
            </Actions></Card>
        )}
      </Main></Page>
    );
  }

  return (
    <Page data-testid="first-page">
      {head}
      <Main>
        {step === 1 && <>
          <Title>{t('title')}</Title>
          <Sub>{t('desc')}</Sub>
          <Card data-testid="first-s1">
            <CardTitle as="label" htmlFor="first-client">{t('s1.title')}</CardTitle>
            {/* draft-exempt: 이름 한 줄 — 3단계 안에서만 쓰고 바로 저장한다 */}
            <TextInput id="first-client" value={client} maxLength={200} autoFocus autoComplete="off"
              onChange={(e) => { setClient(e.target.value); setClientId(null); setErr(''); }}
              onKeyDown={(e) => { if (isEnterAction(e)) { e.preventDefault(); toPaste(); } }} data-testid="first-client" />
            {err && <ErrText role="alert">{err}</ErrText>}
            <Actions><PrimaryBtn type="button" onClick={toPaste} data-testid="first-next">{t('next')}</PrimaryBtn></Actions>
          </Card>
        </>}

        {step === 2 && (
          <Card data-testid="first-s2">
            <CardTitle as="label" htmlFor="first-text">{t('s2.title')}</CardTitle>
            {/* draft-exempt: 고객의 말 — 기기에 남기지 않는다. 바로 다음 장에서 저장한다 */}
            <TextArea id="first-text" value={text} maxLength={4000} autoFocus placeholder={t('s2.example') as string}
              onPaste={() => { pastedAt.current = Date.now(); }}
              onChange={(e) => { setText(e.target.value); setErr(''); if (!pastedAt.current) pastedAt.current = Date.now(); }} data-testid="first-text" />
            <Hint>{t('s2.privacy')}</Hint>
            {err && <ErrText role="alert">{err}</ErrText>}
            <Actions>
              <SecondaryBtn type="button" onClick={() => { setErr(''); setStep(1); }} disabled={busy}>{t('back')}</SecondaryBtn>
              <PrimaryBtn type="button" onClick={() => { void toAssign(); }} disabled={busy} data-testid="first-next">{busy ? t('s2.reading') : t('next')}</PrimaryBtn>
            </Actions>
          </Card>
        )}

        {step === 3 && (
          <Card data-testid="first-s3">
            <CardTitle>{t('s3.title')}</CardTitle>
            {unread && <Hint data-testid="first-unread">{t('s3.unread')}</Hint>}
            {drafts.map((d) => (
              <Item key={d.key} data-testid="first-item">
                <FieldLabel as="label" htmlFor={`first-title-${d.key}`}>{t('s3.task')}</FieldLabel>
                {/* draft-exempt: 붙여 넣은 글에서 온 제목 고치기 — 이 장에서 바로 저장한다 */}
                <TextInput id={`first-title-${d.key}`} value={d.title} maxLength={200} onChange={(e) => { patch(d.key, { title: e.target.value }); setErr(''); }} data-testid="first-title" />
                <Pair>
                  <Cell data-testid="first-assignee">
                    <FieldLabel>{t('s3.who')}</FieldLabel>
                    <PlanQSelect size="md" options={options} value={options.find((o) => o.value === d.assignee_user_id) || options[0]}
                      onChange={(o) => patch(d.key, { assignee_user_id: Number((o as { value: number } | null)?.value) || myId })} aria-label={t('s3.who') as string} />
                  </Cell>
                  <Cell data-testid="first-due">
                    <FieldLabel>{t('s3.when')}</FieldLabel>
                    <SingleDateField size="md" width="100%" value={d.due} minDate={today} placeholder={t('s3.noDue') as string} onChange={(v) => patch(d.key, { due: v })} />
                  </Cell>
                </Pair>
                {drafts.length > 1 && <Drop type="button" onClick={() => setDrafts((l) => l.filter((x) => x.key !== d.key))}>{t('s3.drop')}</Drop>}
              </Item>
            ))}
            {err && <ErrText role="alert">{err}</ErrText>}
            <Actions>
              <SecondaryBtn type="button" onClick={() => { setErr(''); setStep(2); }} disabled={busy}>{t('back')}</SecondaryBtn>
              <PrimaryBtn type="button" onClick={() => { void save(); }} disabled={busy} data-testid="first-save">{t('s3.save')}</PrimaryBtn>
            </Actions>
          </Card>
        )}

        {step === 4 && (
          <Card data-testid="first-done">
            <CardTitle>{t('done.title')}</CardTitle>
            <MadeList>{made.map((m) => <li key={m.id}>{m.title}</li>)}</MadeList>
            {handed ? <OkText role="status" data-testid="first-done-handed">{t(handed.result === 'assigned' ? 'done.assigned' : 'done.waiting', { email: handed.email, interpolation: { escapeValue: false } })}</OkText>
              : inviting ? <DelegateByEmail tasks={made} workspaceName={user?.business_name || ''} autoFocus onDone={setHanded} />
                : <BigBtn type="button" onClick={() => setInviting(true)} data-testid="first-done-invite">{t('done.invite')}</BigBtn>}
            <Links>
              {clientId ? <ClientLinkLine businessId={bizId} clientId={clientId} /> : null}
              <Hint>{t('done.clientHint')}</Hint>
              <TextLink href={`/tasks?task=${made[0]?.id}`} data-testid="first-done-task">{t('done.task')}</TextLink>
            </Links>
            <NotionMove place="first" />
          </Card>
        )}
        {step < 4 && <StuckHelp screen="first" businessId={bizId} />}
      </Main>
    </Page>
  );
};

export default FirstRequestPage;

const Item = styled.div`
  display: flex; flex-direction: column; gap: 8px; padding-top: 12px; border-top: 1px solid #F1F5F9;
  &:first-of-type { border-top: none; padding-top: 0; }
`;
const Pair = styled.div`display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 10px;`;
const Cell = styled.div`display: flex; flex-direction: column; gap: 6px; min-width: 0;`;
const Drop = styled.button`
  align-self: flex-start; background: none; border: none; padding: 0; min-height: 36px; cursor: pointer;
  font-size: 0.8125rem; font-weight: 600; color: #64748B; &:hover { color: #DC2626; }
`;
const MadeList = styled.ul`margin: 0; padding: 0 0 0 18px; font-size: 0.875rem; color: #334155; line-height: 1.7; overflow-wrap: anywhere;`;
const BigBtn = styled(PrimaryBtn)`min-height: 48px; font-size: 0.9375rem;`;
const Links = styled.div`display: flex; flex-direction: column; align-items: flex-start; gap: 2px;`;
const TextLink = styled.a`
  display: inline-flex; align-items: center; min-height: 40px; font-size: 0.8125rem; font-weight: 600; color: #0F766E; text-decoration: none;
  &:hover { text-decoration: underline; }
`;
