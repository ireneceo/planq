// 세팅 초안 4장 — 다음 할 일 (2026-12-21 · docs/WORKSPACE_SETUP_DRAFT_DESIGN.md §5-1 [4/4])
//   혼자 = 첫 고객·첫 프로젝트·메일 연결 링크 / 51명+ = 세팅 상담 안내 / 그 밖 = 여러 명 초대.
//   초대는 새 API 없이 기존 POST /:biz/members/invite(services/workspace.inviteMembersBulk) — (역할, 팀) 같은 줄끼리 묶어 부른다.
//   ★ 외부 발송 확인(CLAUDE.md «외부 발송은 확인을 받는다») — dry_run 으로 받은 «보낼 주소» 를 ConfirmDialog 문구에 전부 적고, 확인 뒤에만 보낸다.
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import ConfirmDialog from '../../components/Common/ConfirmDialog';
import PlanQSelect from '../../components/Common/PlanQSelect';
import { inviteMembersBulk, type BulkInviteRow } from '../../services/workspace';
import { listDepartments, type OrgDepartment } from '../../services/org';
import { fetchMemberRoles, type MemberRoleEntry } from '../../components/MemberRole/memberRoleApi';
import type { SetupSize } from './setupDraftApi';
import {
  Card, CardTitle, Hint, TextArea, Actions, PrimaryBtn, SecondaryBtn, LinkBtn, ErrText, OkText,
  InviteRow, Email, Tags, Tag, Notice,
} from './setupDraftStyles';

const MAX_BULK = 20;   // 서버 services/memberInvite MAX_BULK 와 같다
const EMAIL_RE = /[^\s,;<>()]+@[^\s,;<>()]+\.[^\s,;<>()]+/g;

interface Line { email: string; role: string; unit: string }   // unit = '' | 'd:<id>' | 't:<id>'
interface Group { role: string; unit: string; emails: string[] }
interface Pending { groups: Group[]; send: string[]; skip: BulkInviteRow[] }

function groupKey(l: Line) { return `${l.role}\u0001${l.unit}`; }
function unitBody(unit: string): { department_id?: number; team_id?: number } {
  if (unit.startsWith('t:')) return { team_id: Number(unit.slice(2)) };
  if (unit.startsWith('d:')) return { department_id: Number(unit.slice(2)) };
  return {};
}

const SetupNextStep: React.FC<{ businessId: number; size: SetupSize; suggestedRoles: string[]; onFinish: () => void }> = ({ businessId, size, suggestedRoles, onFinish }) => {
  const { t } = useTranslation('setup');
  const [raw, setRaw] = useState('');
  const [lines, setLines] = useState<Line[]>([]);
  const [roles, setRoles] = useState<MemberRoleEntry[]>([]);
  const [depts, setDepts] = useState<OrgDepartment[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState<BulkInviteRow[] | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const invites = size !== 'solo' && size !== 's51';

  useEffect(() => {
    if (!invites) return;
    void fetchMemberRoles(businessId).then((r) => setRoles(r || []));
    void listDepartments(businessId).then((d) => setDepts(Array.isArray(d) ? d : [])).catch(() => setDepts([]));
  }, [businessId, invites]);

  // 역할 — 이번 초안에서 만든 것을 앞에(설계 «미리보기에서 만든 것 중 추천»)
  const roleOpts = useMemo(() => {
    const names = roles.map((r) => r.name);
    const first = suggestedRoles.filter((n) => names.some((x) => x.toLowerCase() === n.toLowerCase()));
    const rest = names.filter((n) => !first.some((x) => x.toLowerCase() === n.toLowerCase()));
    return [{ value: '', label: t('done.none') as string }, ...[...first, ...rest].map((n) => ({ value: n, label: n }))];
  }, [roles, suggestedRoles, t]);
  const unitOpts = useMemo(() => {
    const out: Array<{ value: string; label: string }> = [{ value: '', label: t('done.none') as string }];
    for (const d of depts) {
      out.push({ value: `d:${d.id}`, label: d.name });
      for (const tm of d.teams || []) out.push({ value: `t:${tm.id}`, label: `${d.name} › ${tm.name}` });
    }
    return out;
  }, [depts, t]);

  const readEmails = () => {
    const found = (raw.match(EMAIL_RE) || []).map((e) => e.toLowerCase());
    const uniq = [...new Set(found)].slice(0, MAX_BULK);
    setLines((prev) => uniq.map((email) => prev.find((l) => l.email === email) || { email, role: '', unit: '' }));
    setErr(''); setDone(null);
  };
  const setLine = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  const groups = (): Group[] => {
    const m = new Map<string, Group>();
    for (const l of lines) {
      const k = groupKey(l);
      if (!m.has(k)) m.set(k, { role: l.role, unit: l.unit, emails: [] });
      m.get(k)!.emails.push(l.email);
    }
    return [...m.values()];
  };

  // 1) 미리 보기(dry_run) — 줄별 판정만, 발송 0
  const check = async () => {
    if (busy || !lines.length) return;
    setBusy(true); setErr('');
    try {
      const gs = groups();
      const ok: BulkInviteRow[] = []; const skip: BulkInviteRow[] = [];
      let remaining: number | null = null;
      for (const g of gs) {
        const r = await inviteMembersBulk(businessId, { emails: g.emails, default_role: g.role || undefined, ...unitBody(g.unit), dry_run: true });
        for (const row of r.results) (row.status === 'ok' ? ok : skip).push(row);
        if (typeof r.remaining === 'number') remaining = r.remaining;
      }
      const sendList = ok;
      if (!sendList.length) { setErr(t('done.nothingToSend') as string); return; }
      if (remaining !== null && sendList.length > remaining) { setErr(t('done.quota', { n: remaining }) as string); return; }
      setPending({ groups: gs.map((g) => ({ ...g, emails: g.emails.filter((e) => sendList.some((s) => s.email === e)) })).filter((g) => g.emails.length),
        send: sendList.map((s) => s.email), skip });
    } catch { setErr(t('done.inviteFailed') as string); }
    finally { setBusy(false); }
  };

  // 2) 확인 뒤 실제 발송 — 확인창이 말한 주소만
  const send = async () => {
    if (!pending || busy) return;
    const p = pending;
    setPending(null); setBusy(true); setErr('');
    const out: BulkInviteRow[] = [...p.skip];
    try {
      for (const g of p.groups) {
        const r = await inviteMembersBulk(businessId, { emails: g.emails, default_role: g.role || undefined, ...unitBody(g.unit) });
        if (r.status === 422) { setErr(t('done.quota', { n: r.remaining ?? 0 }) as string); break; }
        out.push(...r.results);
      }
      setDone(out);
      setLines([]); setRaw('');
    } catch { setErr(t('done.inviteFailed') as string); }
    finally { setBusy(false); }
  };

  const confirmMsg = pending
    ? (t('done.confirmMsg', { n: pending.send.length, list: pending.send.join('\n') }) as string)
      + (pending.skip.length ? t('done.confirmSkipped', { n: pending.skip.length, list: pending.skip.map((s) => s.email).join(', ') }) as string : '')
    : '';

  return (
    <>
      {size === 'solo' && (
        <Card data-testid="setup-next-solo">
          <CardTitle>{t('done.soloTitle')}</CardTitle>
          <LinkBtn href="/sale?tab=clients&new=1">{t('done.firstClient')}</LinkBtn>
          <LinkBtn href="/projects?new=1">{t('done.firstProject')}</LinkBtn>
          <LinkBtn href="/business/settings/mail-accounts">{t('done.mail')}</LinkBtn>
        </Card>
      )}
      {size === 's51' && (
        <Card data-testid="setup-next-big">
          <Notice>{t('done.big')}</Notice>
          <LinkBtn href="/contact">{t('done.bigLink')}</LinkBtn>
          <LinkBtn href="/business/settings/mail-accounts">{t('done.mail')}</LinkBtn>
        </Card>
      )}
      {invites && (
        <Card data-testid="setup-next-invite">
          <CardTitle>{t('done.inviteTitle')}</CardTitle>
          <Hint>{t('done.inviteSub')}</Hint>
          {/* draft-exempt: 붙여 넣는 주소 목록 — [주소 정리하기] 로 바로 줄로 옮기고 그 자리에서 보낸다(남겨 둘 글이 아니다) */}
          <TextArea value={raw} onChange={(e) => setRaw(e.target.value)} placeholder={t('done.invitePlaceholder') as string}
            data-testid="setup-invite-emails" aria-label={t('done.inviteTitle') as string} />
          <Actions><SecondaryBtn type="button" onClick={readEmails} disabled={!raw.trim()} data-testid="setup-invite-read">{t('done.readEmails')}</SecondaryBtn></Actions>
          {lines.map((l, i) => (
            <InviteRow key={l.email} data-testid="setup-invite-row">
              <Email>{l.email}</Email>
              <PlanQSelect size="sm" aria-label={t('done.role') as string} placeholder={t('done.role') as string}
                value={roleOpts.find((o) => o.value === l.role) || null} options={roleOpts}
                onChange={(o) => setLine(i, { role: (o as { value: string } | null)?.value ?? '' })} />
              <PlanQSelect size="sm" aria-label={t('done.team') as string} placeholder={t('done.team') as string}
                value={unitOpts.find((o) => o.value === l.unit) || null} options={unitOpts}
                onChange={(o) => setLine(i, { unit: (o as { value: string } | null)?.value ?? '' })} />
            </InviteRow>
          ))}
          {err && <ErrText role="alert">{err}</ErrText>}
          {done && (
            <>
              <OkText>{t('done.invited', { n: done.filter((r) => r.status === 'invited').length })}</OkText>
              <Tags>{done.map((r) => <Tag key={r.email} $tone={r.status === 'invited' ? 'grey' : 'amber'}>{r.email} · {t(`done.status.${r.status}`, r.status)}</Tag>)}</Tags>
            </>
          )}
          <Actions>
            <SecondaryBtn type="button" onClick={() => { window.location.assign('/business/settings/mail-accounts'); }}>{t('done.mail')}</SecondaryBtn>
            <PrimaryBtn type="button" onClick={() => { void check(); }} disabled={busy || !lines.length} data-testid="setup-invite-check">{t('done.inviteCheck')}</PrimaryBtn>
          </Actions>
        </Card>
      )}
      <Actions>
        <PrimaryBtn type="button" onClick={onFinish} data-testid="setup-finish">{t('done.finish')}</PrimaryBtn>
      </Actions>
      <ConfirmDialog
        isOpen={!!pending}
        onClose={() => setPending(null)}
        onConfirm={() => { void send(); }}
        title={t('done.confirmTitle') as string}
        message={confirmMsg}
        confirmText={t('done.confirmBtn') as string}
        variant="warning"
      />
    </>
  );
};

export default SetupNextStep;
