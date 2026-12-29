// MailViewersSection — 회사 공용 메일함 «볼 수 있는 사람» (2026-12-19 · Irene «회사 공용메일로 해도 보기도 권한 주는 사람만 봐야» ·
//   Fable 설계 docs/MAIL_VIEWER_LIST_DESIGN.md §5).
//
//   - «모든 멤버» / «고른 사람만». 고른 사람 밖은 대표·관리자도 이 메일함의 메일·검색·알림·첨부를 못 본다(서버 services/mailViewers).
//   - «누가 보나» 가 «누가 맡나»(MailResponsibleSection) 보다 먼저라 그 바로 위에 둔다. 개인 메일함에는 안 그린다(부르는 쪽).
//   - 더하기만 하면 바로 저장(✓). 사람을 **빼는** 것·«모든 멤버» 로 넓히는 것은 확인창을 거친다 — 빼는 쪽은 서버 미리보기
//     (`/viewers/preview`)가 센 담당 건수를 그대로 적는다(미리보기 수 = 저장 수, qmail ④).
//   - 확인창에서 취소하면 저장하지 않고 화면을 되돌린다(실패가 아니므로 ! 를 띄우지 않는다).
//   - 사람 고르기는 공개 범위 «특정 멤버» 와 같은 PlanQSelect 다중 선택(새로 그리지 않는다).
import { useCallback, useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { apiFetch, useAuth } from '../../contexts/AuthContext';
import AutoSaveField, { type AutoSaveHandle } from '../../components/Common/AutoSaveField';
import PlanQSelect, { type PlanQSelectOption } from '../../components/Common/PlanQSelect';
import ConfirmDialog from '../../components/Common/ConfirmDialog';
import { SegmentedToggle, SegmentedBtn } from '../../components/Common/segmentedToggle';
import { onSocket } from '../../services/socket';
import type { MailMemberOption } from './MailResponsibleSection';

type Mode = 'all' | 'list';
interface Viewer { user_id: number; name: string | null }
/** 이 주소로 PlanQ 에 로그인하는 사람 — 서버 services/mailLoginOwner */
interface LoginOwner { me: boolean; names: string[]; other: boolean }
interface Props {
  businessId: number;
  accountId: number;
  members: MailMemberOption[];
  canEdit: boolean;
  /** 저장 뒤 지금 볼 수 있는 사람 id(책임자 후보 좁히기·«내게는 안 보임» 표시) · 책임자가 비워졌는가 */
  onChanged?: (state: { mode: Mode; viewerIds: number[]; responsibleCleared: boolean; fromSave: boolean }) => void;
}
interface Pending { mode: Mode; ids: number[]; title: string; message: string; resolve: (ok: boolean) => void }

export default function MailViewersSection({ businessId, accountId, members, canEdit, onChanged }: Props) {
  const { t } = useTranslation('qmail');
  const { user } = useAuth();
  const base = `/api/businesses/${businessId}/email-accounts/${accountId}/viewers`;
  const [mode, setMode] = useState<Mode>('all');
  const [ids, setIds] = useState<number[]>([]);
  const [loaded, setLoaded] = useState(false);
  const saved = useRef<{ mode: Mode; ids: number[] }>({ mode: 'all', ids: [] });   // 서버에 있는 값
  const want = useRef<{ mode: Mode; ids: number[] }>({ mode: 'all', ids: [] });    // 화면이 바라는 값(저장 직전)
  const [pending, setPending] = useState<Pending | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loginOwner, setLoginOwner] = useState<LoginOwner | null>(null);
  // 래퍼는 바로 아래 자식의 onChange 만 감싼다 — 이 칸은 단추 둘 + 고르기 칸이라 손잡이로 저장을 건다
  const saveRef = useRef<AutoSaveHandle>(null);
  // 부르는 쪽이 매 렌더 새 함수를 넘겨도 다시 읽기가 돌지 않게 ref 로 든다
  const changedRef = useRef(onChanged);
  changedRef.current = onChanged;

  const load = useCallback(async () => {
    try {
      const j = await apiFetch(base).then((r) => r.json());
      if (!j.success) return;
      const m: Mode = j.data.mode === 'list' ? 'list' : 'all';
      const v = ((j.data.viewers || []) as Viewer[]).map((x) => Number(x.user_id));
      // «모든 멤버» 일 때 서버가 주는 명단은 «지금 보는 사람 전원» — 고르기 칸의 초깃값은 비워 둔다(고르면 그 사람들만)
      const listIds = m === 'list' ? v : [];
      saved.current = { mode: m, ids: listIds };
      want.current = { mode: m, ids: listIds };
      setMode(m); setIds(listIds); setLoaded(true); setLoginOwner(j.data.login_owner || null);
      changedRef.current?.({ mode: m, viewerIds: v, responsibleCleared: false, fromSave: false });
    } catch { /* 명단 없이도 설정 화면은 돈다 */ }
  }, [base]);
  useEffect(() => { void load(); }, [load]);
  // 다른 창(다른 관리자)이 바꾸면 다시 읽는다 — 신호만 온다(mailBroadcast viewers_changed)
  useEffect(() => {
    const off = onSocket<{ viewers_changed?: boolean; business_id?: number }>('mail:updated', (p) => {
      if (p && p.viewers_changed && Number(p.business_id) === Number(businessId)) void load();
    });
    return off;
  }, [businessId, load]);

  const ask = (p: Omit<Pending, 'resolve'>) => new Promise<boolean>((resolve) => setPending({ ...p, resolve }));
  const nameOf = (uid: number) => members.find((m) => m.user_id === uid)?.name || `#${uid}`;

  // 이 주소가 누군가의 로그인 이메일이면 — 늘 보이는 안내이자, 볼 사람을 늘릴 때 확인창에 붙는 글
  const loginNote = loginOwner ? [
    loginOwner.me ? t('viewers.loginOwnerMe') : null,
    loginOwner.names.length ? t('viewers.loginOwnerNamed', { names: loginOwner.names.join(', ') }) : null,
    loginOwner.other && !loginOwner.names.length ? t('viewers.loginOwnerOther') : null,
    t('viewers.loginOwnerBody'),
  ].filter(Boolean).join(' ') : '';
  const withNote = (message: string) => (loginNote ? `${message}\n\n${loginNote}` : message);

  const persist = async () => {
    const next = want.current;
    const prev = saved.current;
    if (next.mode === prev.mode && next.mode === 'all') return;
    if (next.mode === 'list' && next.ids.length === 0) {
      setErr(t('viewers.errorEmpty') as string);
      throw new Error('viewers_required');
    }
    setErr(null);
    const body = { mode: next.mode, user_ids: next.ids };
    // 넓히기(고른 사람만 → 모든 멤버) — 지난 메일까지 전원에게 열린다
    if (prev.mode === 'list' && next.mode === 'all') {
      const ok = await ask({ mode: 'all', ids: [], title: t('viewers.modeAll') as string, message: withNote(t('viewers.toAllConfirmBody') as string) });
      if (!ok) { revert(); return; }
    } else {
      // 빼는 사람이 있으면 서버 미리보기 숫자로 확인창
      const pv = await apiFetch(`${base}/preview`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json());
      if (!pv.success) throw new Error(pv.message || 'preview_failed');
      const removed = (pv.data.removed || []) as Viewer[];
      if (removed.length > 0) {
        const names = removed.map((r) => r.name || nameOf(r.user_id)).join(', ');
        let message = t('viewers.removeConfirmBody', { names, count: pv.data.cleared.assigned }) as string;
        if (pv.data.cleared.responsible) message += `\n${t('viewers.removeResponsibleNote') as string}`;
        const ok = await ask({ mode: next.mode, ids: next.ids, title: t('viewers.removeConfirmTitle') as string, message });
        if (!ok) { revert(); return; }
      }
      // 로그인 이메일인 메일함은 사람을 더할 때도 묻는다
      const added = next.mode === 'list' && prev.mode === 'list' ? next.ids.filter((x) => !prev.ids.includes(x)) : [];
      if (loginNote && added.length > 0) {
        const ok = await ask({ mode: next.mode, ids: next.ids, title: t('viewers.addConfirmTitle') as string, message: withNote(t('viewers.addConfirmBody', { names: added.map(nameOf).join(', ') }) as string) });
        if (!ok) { revert(); return; }
      }
    }
    const r = await apiFetch(base, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j || !j.success) { revert(); throw new Error((j && j.message) || 'save_failed'); }
    saved.current = { mode: next.mode, ids: next.ids };
    // 실제로 볼 수 있는 사람 — «모든 멤버» 면 다시 읽어 전원을 받는다
    const cleared = !!(j.data.cleared && j.data.cleared.responsible);
    if (next.mode === 'all') { await load(); changedRef.current?.({ mode: 'all', viewerIds: members.map((m) => m.user_id), responsibleCleared: cleared, fromSave: true }); }
    else changedRef.current?.({ mode: 'list', viewerIds: next.ids, responsibleCleared: cleared, fromSave: true });
  };
  const revert = () => {
    want.current = { ...saved.current };
    setMode(saved.current.mode); setIds(saved.current.ids);
  };

  const pickMode = (m: Mode) => {
    if (!canEdit || m === mode) return;
    // 처음 «고른 사람만» 으로 갈 때 칸이 비어 있으면 아직 저장하지 않는다(사람을 고르면 그때 저장)
    want.current = { mode: m, ids: m === 'list' ? ids : [] };
    setMode(m);
    if (m === 'all' || ids.length > 0) saveRef.current?.triggerSave();
  };
  const options: PlanQSelectOption[] = members.map((m) => ({ value: String(m.user_id), label: m.name }));
  const value = ids.map((id) => ({ value: String(id), label: nameOf(id) }));

  if (!loaded) return null;
  return (
    <Wrap data-testid={`mail-viewers-${accountId}`}>
      <Title>{t('viewers.title') as string}</Title>
      <Desc>{t('viewers.help') as string}</Desc>
      {loginNote && <Notice role="note" data-testid={`mail-viewers-login-owner-${accountId}`}>{loginNote}</Notice>}
      {canEdit ? (
        <AutoSaveField ref={saveRef} key={`mail-viewers-${accountId}`} type="select" onSave={persist}>
          <Body>
            <SegmentedToggle role="radiogroup" aria-label={t('viewers.title') as string}>
              <SegmentedBtn type="button" role="radio" aria-checked={mode === 'all'} $active={mode === 'all'}
                data-testid={`mail-viewers-mode-all-${accountId}`} onClick={() => pickMode('all')}>
                {t('viewers.modeAll') as string}
              </SegmentedBtn>
              <SegmentedBtn type="button" role="radio" aria-checked={mode === 'list'} $active={mode === 'list'}
                data-testid={`mail-viewers-mode-list-${accountId}`} onClick={() => pickMode('list')}>
                {t('viewers.modeList') as string}
              </SegmentedBtn>
            </SegmentedToggle>
            {mode === 'list' && (
              <SelectWrap data-testid={`mail-viewers-pick-${accountId}`}>
                <PlanQSelect
                  size="sm" isSearchable isMulti menuPlacement="auto"
                  placeholder={t('viewers.title') as string}
                  value={value}
                  options={options}
                  onChange={(opts) => {
                    const next: number[] = [];
                    if (Array.isArray(opts)) for (const o of opts) { const n = Number((o as PlanQSelectOption).value); if (n) next.push(n); }
                    want.current = { mode: 'list', ids: next };
                    setIds(next);
                    saveRef.current?.triggerSave();
                  }}
                />
              </SelectWrap>
            )}
          </Body>
        </AutoSaveField>
      ) : (
        <ReadOnly>
          {mode === 'all' ? t('viewers.modeAll') as string : `${t('viewers.modeList') as string} · ${ids.map(nameOf).join(', ')}`}
        </ReadOnly>
      )}
      {/* 새 공용 메일함은 «연결한 사람 1명» 으로 시작한다 — 그 상태를 알려 함께 볼 사람을 더하게 한다 */}
      {mode === 'list' && ids.length === 1 && user && Number(ids[0]) === Number(user.id) && <Desc>{t('viewers.newDefault') as string}</Desc>}
      {err && <ErrLine role="alert">{err}</ErrLine>}
      <ConfirmDialog
        isOpen={!!pending}
        title={pending?.title || ''}
        message={pending?.message || ''}
        variant="warning"
        onClose={() => { const p = pending; setPending(null); p?.resolve(false); }}
        onConfirm={() => { const p = pending; setPending(null); p?.resolve(true); }}
      />
    </Wrap>
  );
}

const Wrap = styled.div`
  display: flex; flex-direction: column; gap: 8px;
  margin-top: 14px; padding-top: 14px; border-top: 1px solid #F1F5F9;
`;
const Title = styled.div`font-size: 0.8125rem; font-weight: 700; color: #0F172A;`;
const Desc = styled.p`margin: 0; font-size: 0.75rem; color: #94A3B8; line-height: 1.6;`;
const Notice = styled.p`margin: 0; padding: 10px 12px; border-radius: 8px; background: #FFFBEB; border: 1px solid #FDE68A; font-size: 0.8125rem; color: #92400E; line-height: 1.6;`;
const Body = styled.div`display: flex; flex-direction: column; gap: 8px; align-items: flex-start; width: 100%;`;
const SelectWrap = styled.div`max-width: 480px; width: 100%;`;
const ReadOnly = styled.div`font-size: 0.8125rem; font-weight: 600; color: #334155;`;
const ErrLine = styled.div`font-size: 0.75rem; color: #DC2626;`;
