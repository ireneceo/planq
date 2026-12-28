// 받는 사람 고르기 — 고객 목록(찾기·전체 선택·프로젝트로 채우기) + 이메일 직접 추가. 설문 보내기와 고객 안내 메일이 같은 한 벌을 쓴다.
//   ★ 보낼 수 없는 고객은 고를 수 없게 회색 + 이유 — 눌리게 두고 서버가 거절하면 «아무 일도 안 일어남» 이 된다.
import { useMemo, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import ActionButton from './ActionButton';
import PlanQSelect, { type PlanQSelectOption } from './PlanQSelect';
import { isEnterAction } from '../../utils/imeKey';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface RecipientClient { id: number; name: string; company: string | null; email: string | null; /** 이메일이 있어도 못 고르는 까닭 */ blockedText?: string | null }
export interface PickedRecipient { key: string; name: string | null; email: string }
const canPick = (c: RecipientClient) => !!c.email && !c.blockedText;

/** 받는 주소 — 고른 고객 + 직접 적은 주소(겹치면 하나) */
export function pickedRecipients(clients: RecipientClient[], picked: Set<number>, emails: string[]): PickedRecipient[] {
  const out: PickedRecipient[] = []; const seen = new Set<string>();
  const add = (key: string, name: string | null, email: string) => { const k = email.toLowerCase(); if (!seen.has(k)) { seen.add(k); out.push({ key, name, email }); } };
  for (const c of clients) if (picked.has(c.id) && canPick(c)) add(`c${c.id}`, c.name, c.email as string);
  for (const e of emails) add(`e${e}`, null, e);
  return out;
}

interface Props {
  clients: RecipientClient[];
  projects: { id: number; name: string }[];
  projectId: number | null;
  onProjectId: (id: number | null) => void;
  picked: Set<number>;
  onPicked: (next: Set<number>) => void;
  emails: string[];
  onEmails: (next: string[]) => void;
  onError: (message: string | null) => void;
  /** false = 등록된 고객에게만(직접 추가 칸 대신 directNote) */
  allowDirect?: boolean;
  directNote?: string;
  showSelectAll?: boolean;
  listTestId?: string;
}

const RecipientPicker: React.FC<Props> = ({
  clients, projects, projectId, onProjectId, picked, onPicked, emails, onEmails, onError, allowDirect = true, directNote, showSelectAll, listTestId,
}) => {
  const { t } = useTranslation('qdocs');
  const [q, setQ] = useState('');
  const [emailDraft, setEmailDraft] = useState('');
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? clients.filter((c) => `${c.name} ${c.company || ''} ${c.email || ''}`.toLowerCase().includes(s)) : clients;
  }, [clients, q]);
  const pickable = shown.filter(canPick);
  const allOn = pickable.length > 0 && pickable.every((c) => picked.has(c.id));

  const toggle = (c: RecipientClient) => { const nx = new Set(picked); if (nx.has(c.id)) nx.delete(c.id); else nx.add(c.id); onPicked(nx); };
  const toggleAll = () => { const nx = new Set(picked); pickable.forEach((c) => (allOn ? nx.delete(c.id) : nx.add(c.id))); onPicked(nx); };
  const addEmail = () => {
    const parts = emailDraft.split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean);
    const bad = parts.filter((x) => !EMAIL_RE.test(x));
    if (bad.length) { onError(t('survey.invalidEmail', { defaultValue: '이메일 형식이 아니에요: {{v}}', v: bad[0] }) as string); return; }
    onEmails([...emails, ...parts.filter((x, i) => !emails.includes(x) && parts.indexOf(x) === i)]); setEmailDraft(''); onError(null);
  };
  const projOpts: PlanQSelectOption[] = projects.map((p) => ({ value: String(p.id), label: p.name }));

  return (
    <>
      <Label>{t('survey.recipients', '받는 사람')}</Label>
      <Row>
        <Grow><SearchInput value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('survey.searchClient', '고객 이름·회사·이메일로 찾기') as string} aria-label={t('survey.searchClient', '고객 이름·회사·이메일로 찾기') as string} /></Grow>
        <ProjBox>
          <PlanQSelect size="sm" isClearable isSearchable options={projOpts} placeholder={t('survey.pickProject', '프로젝트 고객으로 채우기') as string}
            value={projOpts.find((o) => o.value === String(projectId)) || null}
            onChange={(o) => onProjectId((o as PlanQSelectOption | null)?.value ? Number((o as PlanQSelectOption).value) : null)} />
        </ProjBox>
      </Row>
      <ClientList data-testid={listTestId}>
        {showSelectAll && pickable.length > 0 && (
          <ClientRow $disabled={false}>
            <input type="checkbox" checked={allOn} onChange={toggleAll} aria-label={t('survey.selectAll', { defaultValue: '모두 고르기 ({{n}}명)', n: pickable.length }) as string} />
            <span className="nm">{t('survey.selectAll', { defaultValue: '모두 고르기 ({{n}}명)', n: pickable.length }) as string}</span>
          </ClientRow>
        )}
        {shown.length === 0 && <Empty>{allowDirect ? t('survey.noClients', '고객이 없어요. 아래에 이메일을 직접 적을 수 있어요.') : t('survey.noClientsOnly', '고객이 없어요.')}</Empty>}
        {shown.map((c) => (
          <ClientRow key={c.id} $disabled={!canPick(c)}>
            <input type="checkbox" checked={picked.has(c.id) && canPick(c)} disabled={!canPick(c)} onChange={() => toggle(c)} aria-label={c.name} />
            <span className="nm">{c.name}{c.company && c.company !== c.name ? <small> · {c.company}</small> : null}</span>
            <span className="em">{c.blockedText || c.email || t('survey.noEmail', '이메일 없음 — 보낼 수 없어요')}</span>
          </ClientRow>
        ))}
      </ClientList>
      {allowDirect ? (
        <>
          <Label>{t('survey.addEmail', '이메일 직접 추가')}</Label>
          <Row>
            <Grow><SearchInput value={emailDraft} onChange={(e) => setEmailDraft(e.target.value)} placeholder="name@company.com"
              onKeyDown={(e) => { if (isEnterAction(e)) { e.preventDefault(); addEmail(); } }} aria-label={t('survey.addEmail', '이메일 직접 추가') as string} /></Grow>
            <ActionButton tone="secondary" size="sm" onClick={addEmail} disabled={!emailDraft.trim()}>{t('survey.add', '추가')}</ActionButton>
          </Row>
        </>
      ) : directNote ? <Note>{directNote}</Note> : null}
      {emails.length > 0 && (
        <Chips>{emails.map((e) => <EmailChip key={e}>{e}<button type="button" aria-label={t('survey.remove', '빼기') as string} onClick={() => onEmails(emails.filter((x) => x !== e))}>×</button></EmailChip>)}</Chips>
      )}
    </>
  );
};

export default RecipientPicker;

export const Label = styled.div`font-size: 0.75rem; font-weight: 700; color: #475569;`;
const Row = styled.div`display: flex; gap: 8px; align-items: center; flex-wrap: wrap;`;
const Grow = styled.div`flex: 1 1 220px; min-width: 0;`;
const ProjBox = styled.div`flex: 1 1 200px; min-width: 0;`;
export const SearchInput = styled.input`
  width: 100%; height: 36px; padding: 0 10px; border: 1px solid #E2E8F0; border-radius: 8px; font-size: 0.875rem;
  &:focus { outline: none; border-color: #14B8A6; }
  @media (max-width: 640px) { height: 40px; font-size: 1rem; }
`;
export const Area = styled.textarea`
  width: 100%; padding: 8px 10px; border: 1px solid #E2E8F0; border-radius: 8px; font-size: 0.875rem; font-family: inherit; resize: vertical;
  &:focus { outline: none; border-color: #14B8A6; }
  @media (max-width: 640px) { font-size: 1rem; }
`;
/** 보낼 주소 전부 — 접지 않는다(외부 발송 확인 · CLAUDE.md) */
export const AddrList = styled.ul`
  margin: 0; padding: 10px 12px 10px 28px; max-height: 260px; overflow: auto; border: 1px solid #E2E8F0; border-radius: 10px; background: #F8FAFC;
  font-size: 0.875rem; color: #0F172A; display: flex; flex-direction: column; gap: 4px; li { word-break: break-all; }
`;
export const Err = styled.div`font-size: 0.8125rem; color: #B91C1C; background: #FEF2F2; border-radius: 8px; padding: 8px 10px;`;
const Note = styled.div`font-size: 0.8125rem; color: #64748B;`;
const ClientList = styled.div`max-height: 240px; overflow: auto; border: 1px solid #E2E8F0; border-radius: 10px;`;
const ClientRow = styled.label<{ $disabled: boolean }>`
  display: grid; grid-template-columns: auto minmax(0, 1fr) minmax(0, 1fr); gap: 8px; align-items: center;
  min-height: 40px; padding: 4px 12px; border-bottom: 1px solid #F1F5F9; cursor: ${(p) => (p.$disabled ? 'not-allowed' : 'pointer')};
  font-size: 0.8125rem; color: ${(p) => (p.$disabled ? '#94A3B8' : '#0F172A')};
  .nm { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; small { font-weight: 400; color: #94A3B8; } }
  .em { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: ${(p) => (p.$disabled ? '#94A3B8' : '#64748B')}; }
  &:last-child { border-bottom: 0; }
  @media (max-width: 640px) { grid-template-columns: auto minmax(0, 1fr); .em { grid-column: 2; } min-height: 48px; }
`;
const Chips = styled.div`display: flex; flex-wrap: wrap; gap: 6px;`;
const EmailChip = styled.span`
  display: inline-flex; align-items: center; gap: 4px; height: 32px; padding: 0 4px 0 10px; border-radius: 999px; background: #F1F5F9; font-size: 0.8125rem; color: #334155;
  button { width: 28px; aspect-ratio: 1; border: 0; background: transparent; cursor: pointer; color: #64748B; border-radius: 50%; }
`;
const Empty = styled.div`padding: 16px; text-align: center; font-size: 0.8125rem; color: #94A3B8;`;
