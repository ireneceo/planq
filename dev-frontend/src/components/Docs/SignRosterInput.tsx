// 서명 요청 2단계 — «서명자 명단» 칸에 여러 명 넣기 (2026-12-11, docs/SIGN_GROUP_DESIGN.md §2-2)
//
// Irene: *"편집을 편하고 제대로된 ui로 해야 하는게 중요한데"* — 30명이면 문서에 칸 30개를 넣고 칸마다 한 명씩 고르던 것을,
//   칸 하나 + 이 목록 하나로. 넣는 길은 셋: 멤버·고객 검색(고를 때마다 한 줄) · 이메일 붙여넣기(엑셀 두 열도) · 멤버 전원.
//   멤버를 **고르면** 앱 안 서명(메일 없음), 이메일로 적으면 메일. 줄마다 방식이 글자로 보인다.
//   틀린 주소는 넣지 않고 그대로 보여 준다(조용히 버리지 않는다) · 중복은 한 번만.
// PostSignatureModal(800줄 문턱)을 키우지 않으려고 따로 둔다 — 목록 상태는 창이 들고, 이 조각은 그리고 바꾸기만 한다.
import React, { useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import PlanQSelect, { type PlanQSelectOption } from '../Common/PlanQSelect';

export interface RosterEntry { key: string; email: string; name: string; userId: number | null }
export const ROSTER_MAX = 30;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SHOW = 10;

const keyOf = (e: { email: string; userId: number | null }) => (e.userId ? `u:${e.userId}` : `e:${e.email.trim().toLowerCase()}`);

/** 붙여넣은 글 → 이메일 목록. 구분 = 쉼표·세미콜론·줄바꿈·탭 · «이름 <a@b>» / «a@b 이름» / «이름⇥a@b» */
export function parseRosterPaste(text: string): { valid: Array<{ email: string; name: string }>; invalid: string[] } {
  const valid: Array<{ email: string; name: string }> = [];
  const invalid: string[] = [];
  // 줄 단위로 먼저 — 엑셀 두 열(이름⇥메일)은 한 줄이 한 사람이다
  for (const line of String(text || '').split(/\r?\n/)) {
    const parts = /\t/.test(line) && !/[,;]/.test(line) ? [line.replace(/\t+/g, ' ')] : line.split(/[,;\t]/);
    for (const raw of parts) {
      const s = raw.trim();
      if (!s) continue;
      const angle = /^(.*?)<\s*([^>\s]+)\s*>\s*$/.exec(s);
      let email = '';
      let name = '';
      if (angle) { name = angle[1].replace(/["']/g, '').trim(); email = angle[2]; } else {
        const m = /(\S+@\S+)/.exec(s);
        if (m) { email = m[1]; name = s.replace(m[1], '').replace(/["']/g, '').trim(); } else { invalid.push(s); continue; }
      }
      email = email.replace(/^mailto:/i, '').trim().toLowerCase();
      if (EMAIL_RE.test(email)) valid.push({ email, name: name.slice(0, 100) }); else invalid.push(s);
    }
  }
  return { valid, invalid };
}

/** 서버로 보내는 모양 — 멤버는 앱 안 서명(us), 이메일은 메일(them). 같은 칸 번호 */
export function rosterSignerPayload(slot: number, entries: RosterEntry[]) {
  return entries.map((e) => (e.userId
    ? { slot, party: 'us' as const, user_id: e.userId, email: '', name: e.name.trim() || undefined }
    : { slot, party: 'them' as const, email: e.email.trim().toLowerCase(), name: e.name.trim() || undefined }));
}

interface Props {
  slot: number;
  label: string | null;
  entries: RosterEntry[];
  onChange: (next: RosterEntry[]) => void;
  /** 멤버·고객 검색 목록 — 창이 이미 불러 둔 것(value 가 «m-<user_id>» 면 멤버) */
  contacts: Array<PlanQSelectOption & { email: string; name: string }>;
  members: Array<PlanQSelectOption & { userId: number; name: string }>;
  max: number;
  circled: string;
  /** 다른(1:1) 서명 칸에 이미 고른 사람 — 명단에 또 넣으면 서버가 400 signer_duplicate(한 사람 = 한 칸). 넣지 않고 알린다 */
  taken?: Array<{ email: string; userId: number | null }>;
}

const SignRosterInput: React.FC<Props> = ({ slot, label, entries, onChange, contacts, members, max, circled, taken = [] }) => {
  const { t } = useTranslation('qdocs');
  const [paste, setPaste] = useState('');
  const [invalid, setInvalid] = useState<string[]>([]);
  // 알림은 «어느 동작의 결과인지» 따로 든다 — 붙여넣기 결과를 뒤이은 검색·«멤버 전원» 이 0 으로 덮어 중복 알림이 사라졌다(2026-12-12)
  type Note = { inList: number; inBatch: number; elsewhere: number };
  const NONE: Note = { inList: 0, inBatch: 0, elsewhere: 0 };
  const [pasteNote, setPasteNote] = useState<Note>(NONE);
  const [pickNote, setPickNote] = useState<Note>(NONE);
  const [showAll, setShowAll] = useState(false);

  // 같은 사람을 두 키로 — 멤버(u:id)와 그 멤버의 이메일(e:mail)은 한 사람이다(서버는 이메일 하나로 한 행)
  const memberEmail = new Map(contacts.filter((c) => String(c.value).startsWith('m-')).map((c) => [Number(String(c.value).slice(2)), String(c.email || '').toLowerCase()]));
  const keysOf = (e: { email: string; userId: number | null }) => {
    const mail = (e.userId ? memberEmail.get(e.userId) : e.email.trim().toLowerCase()) || '';
    return [e.userId ? `u:${e.userId}` : '', mail ? `e:${mail}` : ''].filter(Boolean);
  };
  // 중복은 둘로 센다 — 이미 명단에 있던 사람(inList) / 이번에 넣은 것 안에서 두 번 나온 사람(inBatch)
  const add = (items: RosterEntry[]): Note => {
    const seen = new Set(entries.flatMap(keysOf));
    const batch = new Set<string>();
    const other = new Set(taken.flatMap(keysOf));
    const n: Note = { inList: 0, inBatch: 0, elsewhere: 0 };
    const next = [...entries];
    for (const it of items) {
      const ks = keysOf(it);
      if (ks.some((k) => other.has(k))) { n.elsewhere += 1; continue; }
      if (ks.some((k) => seen.has(k))) { n.inList += 1; continue; }
      if (ks.some((k) => batch.has(k))) { n.inBatch += 1; continue; }
      ks.forEach((k) => batch.add(k));
      next.push({ ...it, key: keyOf(it) });
    }
    onChange(next);
    return n;
  };
  const addPaste = () => {
    const r = parseRosterPaste(paste);
    setInvalid(r.invalid);
    setPasteNote(add(r.valid.map((v) => ({ key: '', email: v.email, name: v.name, userId: null }))));
    setPaste('');
  };
  const pickContact = (opt: unknown) => {
    const o = opt as (Props['contacts'][number]) | null;
    if (!o) return;
    const mid = String(o.value).startsWith('m-') ? Number(String(o.value).slice(2)) : null;
    setPickNote(add([{ key: '', email: o.email, name: o.name, userId: mid && Number.isFinite(mid) ? mid : null }]));
  };
  const addAllMembers = () => setPickNote(add(members.map((m) => ({ key: '', email: '', name: m.name, userId: m.userId }))));
  const inList = pasteNote.inList + pickNote.inList;
  const inBatch = pasteNote.inBatch + pickNote.inBatch;
  const elsewhere = pasteNote.elsewhere + pickNote.elsewhere;

  const over = entries.length > max;
  const visible = showAll ? entries : entries.slice(0, SHOW);

  return (
    <Card data-testid="sign-roster" data-slot={slot} $invalid={over}>
      <Head>
        <Title><No>{circled}</No>{label || t('sign.spots.rosterName', { defaultValue: '서명자 명단' })}</Title>
        <Count $over={over} data-testid="sign-roster-count">{t('sign.roster.count', { n: entries.length, max, defaultValue: '{{n}}명 / 최대 {{max}}명' })}</Count>
      </Head>
      <Tools>
        <PickWrap>
          <PlanQSelect size="sm" options={contacts} value={null} onChange={pickContact} isSearchable isClearable
            placeholder={t('sign.roster.pick', { defaultValue: '멤버·고객 검색해 추가' }) as string} />
        </PickWrap>
        {members.length > 0 && (
          <Ghost type="button" data-testid="sign-roster-all-members" onClick={addAllMembers}>
            {t('sign.roster.allMembers', { defaultValue: '멤버 전원 넣기' })}
          </Ghost>
        )}
      </Tools>
      <PasteRow>
        {/* draft-exempt: 붙여넣고 바로 [추가] 하는 칸 — 넣은 주소는 곧 명단 줄이 되고 남길 글이 아니다 */}
        <PasteArea data-testid="sign-roster-paste" value={paste} rows={2} onChange={(e) => setPaste(e.target.value)}
          placeholder={t('sign.roster.pastePh', { defaultValue: '이메일 붙여넣기 — 쉼표·줄바꿈·«이름 <메일>» 모두 돼요' }) as string}
          aria-label={t('sign.roster.pastePh', { defaultValue: '이메일 붙여넣기 — 쉼표·줄바꿈·«이름 <메일>» 모두 돼요' }) as string} />
        <Ghost type="button" data-testid="sign-roster-paste-add" disabled={!paste.trim()} onClick={addPaste}>
          {t('sign.roster.add', { defaultValue: '추가' })}
        </Ghost>
      </PasteRow>
      {invalid.length > 0 && (
        <Warn data-testid="sign-roster-invalid">
          {t('sign.roster.invalid', { n: invalid.length, list: invalid.slice(0, 10).join(' · '), defaultValue: '주소 형식이 틀려 넣지 못한 {{n}}개: {{list}}' })}
        </Warn>
      )}
      {inBatch > 0 && <Info data-testid="sign-roster-dupes-batch">{t('sign.roster.dupesBatch', { n: inBatch, defaultValue: '두 번 적힌 주소 {{n}}개는 한 번만 넣었어요.' })}</Info>}
      {inList > 0 && <Info data-testid="sign-roster-dupes">{t('sign.roster.dupes', { n: inList, defaultValue: '이미 명단에 있는 주소 {{n}}개는 한 번만 넣었어요.' })}</Info>}
      {elsewhere > 0 && <Info data-testid="sign-roster-elsewhere">{t('sign.roster.elsewhere', { n: elsewhere, defaultValue: '다른 서명 칸에 이미 있는 {{n}}명은 넣지 않았어요 — 한 사람은 한 칸에만 서명해요.' })}</Info>}
      {over && <Warn>{t('sign.roster.tooMany', { max, defaultValue: '한 번에 서명 받을 수 있는 사람은 {{max}}명까지예요.' })}</Warn>}

      {entries.length > 0 && (
        <List data-testid="sign-roster-list">
          {visible.map((e) => (
            <Line key={e.key}>
              <Who>
                <Name>{e.name || (e.userId ? '' : t('sign.roster.noName', { defaultValue: '(이름 없음)' }))}</Name>
                {!e.userId && <Email>{e.email}</Email>}
              </Who>
              <How $app={!!e.userId}>{e.userId
                ? t('sign.roster.inApp', { defaultValue: '앱에서 서명(메일 안 감)' })
                : t('sign.roster.byMail', { defaultValue: '메일로 서명 링크' })}</How>
              <Remove type="button" aria-label={t('sign.remove', { defaultValue: '제거' }) as string}
                onClick={() => onChange(entries.filter((x) => x.key !== e.key))}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M18 6L6 18M6 6l12 12" /></svg>
              </Remove>
            </Line>
          ))}
        </List>
      )}
      <Foot>
        {entries.length > SHOW && !showAll && (
          <Link type="button" data-testid="sign-roster-more" onClick={() => setShowAll(true)}>
            {t('sign.roster.more', { n: entries.length - SHOW, defaultValue: '나머지 {{n}}명 보기' })}
          </Link>
        )}
        {entries.length > 0 && (
          <Link type="button" data-testid="sign-roster-clear" onClick={() => { onChange([]); setInvalid([]); setPasteNote(NONE); setPickNote(NONE); }}>
            {t('sign.roster.clear', { defaultValue: '모두 지우기' })}
          </Link>
        )}
      </Foot>
      {entries.length === 0 && <Info>{t('sign.roster.needOne', { defaultValue: '서명자 명단에 한 명 이상 넣어 주세요.' })}</Info>}
    </Card>
  );
};

export default SignRosterInput;

const Card = styled.div<{ $invalid: boolean }>`
  border: 1px solid ${(p) => (p.$invalid ? '#FCA5A5' : '#E2E8F0')}; border-radius: 10px; padding: 10px 12px; background: #fff;
  display: flex; flex-direction: column; gap: 8px;
`;
const Head = styled.div`display: flex; align-items: center; justify-content: space-between; gap: 8px;`;
const Title = styled.div`font-size: 0.875rem; font-weight: 700; color: #0F172A; display: inline-flex; align-items: center; gap: 6px; min-width: 0;`;
const No = styled.span`color: #0F766E;`;
const Count = styled.span<{ $over: boolean }>`font-size: 0.75rem; font-weight: 600; color: ${(p) => (p.$over ? '#B91C1C' : '#64748B')}; flex-shrink: 0;`;
const Tools = styled.div`display: flex; gap: 8px; align-items: center; flex-wrap: wrap;`;
const PickWrap = styled.div`flex: 1 1 220px; min-width: 0;`;
const PasteRow = styled.div`
  display: flex; gap: 8px; align-items: flex-start;
  @media (max-width: 640px) { flex-direction: column; align-items: stretch; }
`;
const PasteArea = styled.textarea`
  flex: 1; min-width: 0; min-height: 56px; resize: vertical; padding: 8px 10px; border: 1px solid #CBD5E1; border-radius: 8px;
  font-size: 0.8125rem; color: #0F172A; font-family: inherit; line-height: 1.5;
  &:focus { outline: none; border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20, 184, 166, 0.15); }
`;
const Ghost = styled.button`
  height: 36px; padding: 0 12px; border: 1px solid #CBD5E1; border-radius: 8px; background: #fff; color: #0F172A;
  font-size: 0.8125rem; font-weight: 600; cursor: pointer; white-space: nowrap; flex-shrink: 0;
  &:hover:not(:disabled) { border-color: #14B8A6; color: #0F766E; }
  &:disabled { opacity: 0.5; cursor: not-allowed; }
  @media (max-width: 640px) { height: 40px; }
`;
const Warn = styled.div`font-size: 0.75rem; color: #B91C1C; line-height: 1.5; word-break: break-all;`;
const Info = styled.div`font-size: 0.75rem; color: #64748B; line-height: 1.5;`;
const List = styled.ul`list-style: none; margin: 0; padding: 0; border-top: 1px solid #F1F5F9;`;
const Line = styled.li`
  display: grid; grid-template-columns: minmax(0, 1fr) auto 32px; align-items: center; gap: 8px;
  padding: 6px 0; border-bottom: 1px solid #F1F5F9;
  @media (max-width: 640px) { grid-template-columns: minmax(0, 1fr) 32px; grid-template-areas: 'who rm' 'how rm'; row-gap: 2px; }
`;
const Who = styled.div`
  min-width: 0; display: flex; gap: 8px; align-items: baseline;
  @media (max-width: 640px) { grid-area: who; flex-direction: column; gap: 0; }
`;
const Name = styled.span`font-size: 0.8125rem; font-weight: 600; color: #0F172A; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;`;
const Email = styled.span`font-size: 0.75rem; color: #475569; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;`;
const How = styled.span<{ $app: boolean }>`
  font-size: 0.6875rem; font-weight: 600; border-radius: 4px; padding: 2px 6px; white-space: nowrap;
  color: ${(p) => (p.$app ? '#0F766E' : '#334155')}; background: ${(p) => (p.$app ? '#F0FDFA' : '#F1F5F9')};
  @media (max-width: 640px) { grid-area: how; justify-self: start; }
`;
const Remove = styled.button`
  width: 32px; height: 32px; border: none; background: none; color: #94A3B8; border-radius: 6px; cursor: pointer;
  display: inline-flex; align-items: center; justify-content: center;
  &:hover { background: #FEF2F2; color: #B91C1C; }
  @media (max-width: 640px) { grid-area: rm; }
`;
const Foot = styled.div`display: flex; gap: 12px; flex-wrap: wrap;`;
const Link = styled.button`
  border: none; background: none; padding: 0; color: #0F766E; font-size: 0.75rem; font-weight: 600; cursor: pointer;
  &:hover { text-decoration: underline; }
`;
