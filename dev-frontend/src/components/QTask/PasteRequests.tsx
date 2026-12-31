// 붙여 넣기 — 받은 부탁을 붙여 넣으면 할 일로 (docs/FIRST_DAY_DESIGN.md §5). 대시보드 카드(폰)와 «Cue 업무 추가» 창의 탭이 같이 쓴다.
//   규칙(부탁 하나 = 할 일 하나 · 고객사 맞추기 · 날짜)은 서버 한 곳(services/taskPaste). AI 가 못 읽어도 막지 않는다 — 첫 줄이 제목이 된다.
//   카카오톡과 이어진 것처럼 쓰지 않는다(D147) — 사람이 복사해서 붙여 넣는 칸이다.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { apiFetch, useAuth } from '../../contexts/AuthContext';
import { listMembersShared } from '../../services/workspace';
import { recordOnboarding } from '../../services/onboardingEvents';
import { draftFromPaste, registerPaste, type PasteDraft } from '../../services/taskPaste';
import { detectBrowserTz, todayInTz } from '../../utils/timezones';
import PlanQSelect from '../Common/PlanQSelect';
import SingleDateField from '../Common/SingleDateField';
import ActionButton from '../Common/ActionButton';
import CueHint from '../Common/CueHint';

type Draft = PasteDraft & { on: boolean };
interface Opt { value: number; label: string }
interface ClientRow { id: number; display_name: string | null; company_name: string | null; status?: string }
const firstLine = (s: string) => (s.split(/\r?\n/).map((l) => l.trim()).find(Boolean) || '').slice(0, 100);

interface Props {
  businessId: number;
  /** 고객 상세처럼 이미 고객이 정해진 자리 */
  clientId?: number | null;
  /** 프로젝트 안에서 열었을 때 */
  projectId?: number | null;
  /** 있으면 등록 뒤를 부른 쪽이 맡는다(창 닫기·목록에 보여 주기). 없으면 이 칸이 «등록했습니다» 를 말한다 */
  onCreated?: (created: { id: number; title: string }[]) => void;
}

const PasteRequests: React.FC<Props> = ({ businessId, clientId = null, projectId = null, onCreated }) => {
  const { t, i18n } = useTranslation('qtask');
  const { user } = useAuth();
  const myId = Number(user?.id) || 0;
  const [text, setText] = useState('');
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [today, setToday] = useState('');
  const [unread, setUnread] = useState(false);
  const [busy, setBusy] = useState<'read' | 'save' | null>(null);
  const [err, setErr] = useState('');
  const [done, setDone] = useState<{ id: number; title: string }[] | null>(null);
  const [people, setPeople] = useState<Opt[]>([]);
  const [clients, setClients] = useState<Opt[]>([]);
  const pastedAt = useRef(0);
  const opened = useRef(false);

  // 담당·고객 목록은 결과가 나온 뒤에만 읽는다 — 붙여 넣지 않는 날에는 요청이 없다
  const editing = drafts.length > 0;
  useEffect(() => {
    if (!editing) return;
    let dead = false;
    listMembersShared(businessId).then((rows) => { if (!dead) setPeople(rows
      .filter((m) => m.user_id && m.role !== 'ai' && !m.user?.is_ai)
      .map((m) => ({ value: Number(m.user_id), label: m.user?.display_name || m.user?.name || '' })).filter((m) => m.label)); })
      .catch(() => { /* 못 읽으면 «나» 만 */ });
    apiFetch(`/api/clients/${businessId}`).then((r) => (r.ok ? r.json() : null)).then((j) => { if (!dead) setClients(((j?.data || []) as ClientRow[])
      .filter((c) => c.status !== 'archived').map((c) => ({ value: c.id, label: c.company_name || c.display_name || '' })).filter((c) => c.label)); })
      .catch(() => { /* 고객을 못 보는 사람 — 고객 칸을 그리지 않는다 */ });
    return () => { dead = true; };
  }, [editing, businessId]);

  const who = useMemo(() => [{ value: myId, label: t('paste.me', { name: user?.name || '' }) as string }, ...people.filter((p) => p.value !== myId)], [people, myId, t, user?.name]);
  const touch = () => { if (!opened.current) { opened.current = true; recordOnboarding('paste_open', undefined, businessId); } };
  const patch = (key: string, p: Partial<Draft>) => { setErr(''); setDrafts((l) => l.map((d) => (d.key === key ? { ...d, ...p } : d))); };
  const picked = drafts.filter((d) => d.on);

  const read = async () => {
    const v = text.trim();
    if (busy) return;
    if (!v) { setErr(t('paste.empty') as string); return; }
    setBusy('read'); setErr('');
    pastedAt.current = pastedAt.current || Date.now();
    const r = await draftFromPaste(businessId, v, i18n.language?.startsWith('en') ? 'en' : 'ko');
    setBusy(null);
    setToday(r.today || todayInTz(user?.workspace_timezone || detectBrowserTz()));
    setUnread(!r.drafts.length);
    const list = r.drafts.length ? r.drafts : [{ key: 'self', title: firstLine(v), source_excerpt: v, client_id: null, assignee_user_id: null, due: '' }];
    setDrafts(list.map((d) => ({ ...d, on: true, client_id: clientId || d.client_id, assignee_user_id: d.assignee_user_id || myId })));
  };
  const save = async () => {
    if (busy || !picked.length) return;
    if (picked.some((d) => !d.title.trim())) { setErr(t('paste.titleRequired') as string); return; }
    setBusy('save'); setErr('');
    const made = await registerPaste(businessId, today, picked, projectId);
    setBusy(null);
    if (!made?.length) { setErr(t('paste.failed') as string); return; }
    recordOnboarding('paste_done', { count: made.length, ms: Date.now() - pastedAt.current }, businessId);
    setText(''); setDrafts([]); setUnread(false); pastedAt.current = 0;
    if (onCreated) onCreated(made); else setDone(made);
  };

  if (!editing) {
    return (
      <Wrap data-testid="paste-box" data-form-dirty={text.trim() ? '1' : undefined}>
        {done && (
          <Done role="status" data-testid="paste-done">
            {t('paste.done', { n: done.length })} <Link to={`/tasks?task=${done[0].id}`}>{t('paste.see')}</Link>
          </Done>
        )}
        {/* draft-exempt: 고객의 말 — 기기에 남기지 않는다(docs/FIRST_DAY_DESIGN.md §5) */}
        <Area value={text} maxLength={4000} rows={4} aria-label={t('paste.label') as string} placeholder={t('paste.example') as string}
          onFocus={touch} onPaste={() => { pastedAt.current = Date.now(); }}
          onChange={(e) => { touch(); setText(e.target.value); setErr(''); setDone(null); if (!pastedAt.current) pastedAt.current = Date.now(); }} data-testid="paste-text" />
        <Note>{t('paste.privacy')}</Note>
        {err && <Err role="alert">{err}</Err>}
        <Foot>
          <CueHint action="ai_task_create" />
          <ActionButton tone="primary" size="md" onClick={() => { void read(); }} disabled={!!busy || !text.trim()} loading={busy === 'read'} data-testid="paste-read">
            {t(busy === 'read' ? 'paste.reading' : 'paste.read')}
          </ActionButton>
        </Foot>
      </Wrap>
    );
  }
  return (
    <Wrap data-testid="paste-result" data-form-dirty="1">
      {unread && <Note data-testid="paste-unread">{t('paste.unread')}</Note>}
      {drafts.map((d) => (
        <Item key={d.key} data-testid="paste-item" $off={!d.on}>
          <Head>
            {drafts.length > 1 && (
              <Check><input type="checkbox" checked={d.on} onChange={(e) => patch(d.key, { on: e.target.checked })} aria-label={t('paste.pick', { title: d.title }) as string} data-testid="paste-check" /></Check>
            )}
            {/* draft-exempt: 붙여 넣은 글에서 온 제목 고치기 — 바로 등록한다 */}
            <TitleInput value={d.title} maxLength={200} aria-label={t('paste.task') as string} onChange={(e) => patch(d.key, { title: e.target.value })} data-testid="paste-title" />
          </Head>
          <Fields>
            {clients.length > 0 && !clientId && (
              <Cell data-testid="paste-client"><Label>{t('paste.client')}</Label>
                <PlanQSelect size="sm" isClearable options={clients} value={clients.find((o) => o.value === d.client_id) || null} placeholder={t('paste.clientNone') as string}
                  onChange={(o) => patch(d.key, { client_id: Number((o as Opt | null)?.value) || null })} aria-label={t('paste.client') as string} />
              </Cell>
            )}
            <Cell data-testid="paste-who"><Label>{t('paste.who')}</Label>
              <PlanQSelect size="sm" options={who} value={who.find((o) => o.value === d.assignee_user_id) || who[0]}
                onChange={(o) => patch(d.key, { assignee_user_id: Number((o as Opt | null)?.value) || myId })} aria-label={t('paste.who') as string} />
            </Cell>
            <Cell data-testid="paste-due"><Label>{t('paste.when')}</Label>
              <SingleDateField size="sm" width="100%" value={d.due} minDate={today} placeholder={t('paste.noDue') as string} onChange={(v) => patch(d.key, { due: v })} />
            </Cell>
          </Fields>
        </Item>
      ))}
      {err && <Err role="alert">{err}</Err>}
      <Foot>
        <ActionButton tone="secondary" size="md" onClick={() => { setDrafts([]); setErr(''); }} disabled={!!busy} data-testid="paste-back">{t('paste.back')}</ActionButton>
        <ActionButton tone="primary" size="md" onClick={() => { void save(); }} disabled={!!busy || !picked.length} loading={busy === 'save'} data-testid="paste-save">
          {drafts.length > 1 ? t('paste.saveN', { n: picked.length }) : t('paste.save')}
        </ActionButton>
      </Foot>
    </Wrap>
  );
};
export default PasteRequests;

const Wrap = styled.div`display: flex; flex-direction: column; gap: 10px; min-width: 0;`;
const Area = styled.textarea`
  width: 100%; box-sizing: border-box; padding: 10px 12px; min-height: 96px; resize: vertical; font-family: inherit;
  font-size: 0.875rem; line-height: 1.6; color: #0F172A; background: #FFFFFF; border: 1px solid #CBD5E1; border-radius: 8px; outline: none;
  &:focus { border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20,184,166,0.18); }
  &::placeholder { color: #94A3B8; }
`;
const Note = styled.div`font-size: 0.75rem; color: #64748B; line-height: 1.5;`;
const Err = styled.div`font-size: 0.8125rem; color: #DC2626;`;
const Done = styled.div`
  font-size: 0.8125rem; color: #0F766E; line-height: 1.6;
  a { font-weight: 700; color: #0F766E; text-decoration: underline; text-underline-offset: 3px; }
`;
const Foot = styled.div`display: flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: 8px; & > span:first-child { margin-right: auto; }`;
const Item = styled.div<{ $off: boolean }>`
  display: flex; flex-direction: column; gap: 8px; padding: 10px; border: 1px solid #E2E8F0; border-radius: 10px; min-width: 0;
  opacity: ${(p) => (p.$off ? 0.5 : 1)};
`;
const Head = styled.div`display: flex; align-items: center; gap: 4px; min-width: 0;`;
const Check = styled.label`
  flex-shrink: 0; display: inline-flex; align-items: center; justify-content: center; width: 36px; height: 40px; cursor: pointer;
  input { accent-color: #0D9488; cursor: pointer; }
`;
const TitleInput = styled.input`
  flex: 1; min-width: 0; box-sizing: border-box; height: 40px; padding: 0 12px; font-size: 0.875rem; font-weight: 600; color: #0F172A;
  border: 1px solid #CBD5E1; border-radius: 8px; outline: none; background: #FFFFFF;
  &:focus { border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20,184,166,0.18); }
`;
const Fields = styled.div`display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 8px;`;
const Cell = styled.div`display: flex; flex-direction: column; gap: 4px; min-width: 0;`;
const Label = styled.span`font-size: 0.75rem; font-weight: 600; color: #475569;`;
