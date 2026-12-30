// 관리자 문의함 — 무료 시작 상담 한 건의 상태·회의 링크·처리 버튼 (docs/START_CALL_DESIGN.md B⑦).
//   판정·일정·메일은 서버 services/startCall 한 곳. 신청자에게 메일이 나가는 처리는 받는 주소를 적은 확인창을 거친다.
// autosave-exempt: 저장 칸이 아니라 처리 버튼 — 결과를 아래 한 줄로 말한다(메일이 나갔는지 포함)
import React, { useCallback, useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../../contexts/AuthContext';
import ConfirmDialog from '../../components/Common/ConfirmDialog';
import PlanQSelect, { type PlanQSelectOption } from '../../components/Common/PlanQSelect';
import { StartCallSlotPicker } from '../../components/Common/StartCallParts';
import { callWhenText } from '../../utils/startCallTime';
import { mapApiError } from '../../utils/apiError';

export type CallStatus = 'booked' | 'done' | 'no_show' | 'canceled';
export interface StartCallDetails { mode?: 'slot' | 'request'; start_at?: string; call_status?: CallStatus; meet?: 'created' | 'failed' | 'none'; linked_business_id?: number | null }
type Action = 'done' | 'no_show' | 'cancel' | 'reschedule' | 'remake_meet';
interface Info { meeting_url: string | null; event_exists: boolean; candidates: { id: number; name: string; owner_email: string }[] }

const KNOWN: CallStatus[] = ['booked', 'done', 'no_show', 'canceled'];
/** 상태 칩 글자 열쇠 — 모르는 값은 null(부르는 쪽이 원래 값을 그대로 보인다). 아직 시간이 없는 신청은 waiting. */
export function callStatusKey(d: StartCallDetails | null | undefined): string | null {
  if (!d?.call_status) return 'waiting';
  return KNOWN.includes(d.call_status) ? d.call_status : null;
}
export const StartCallChip: React.FC<{ details?: StartCallDetails | null }> = ({ details }) => {
  const { t } = useTranslation('common');
  const k = callStatusKey(details);
  return <Chip $tone={details?.call_status || 'waiting'} data-testid="admin-call-chip">{k ? t(`adminInq.call.statusLabel.${k}`) : details?.call_status}</Chip>;
};

/** 자동으로 시간이 잡히는 중이 아닐 때만 까닭 한 줄 — 조용히 꺼져 있지 않게. */
export const StartCallEngineNote: React.FC = () => {
  const { t } = useTranslation('common');
  const [reason, setReason] = useState<string | null>(null);
  useEffect(() => {
    void apiFetch('/api/inquiries/admin/start-call/status').then((r) => r.json()).then((j) => { if (j?.success) setReason(j.data.mode === 'request' ? j.data.reason : (j.data.google_connected ? null : 'no_google')); }).catch(() => {});
  }, []);
  if (!reason) return null;
  return <Note data-testid="admin-call-engine">{t(`adminInq.call.engine.${reason}`, { defaultValue: reason })}</Note>;
};

const AdminStartCallPanel: React.FC<{ inquiryId: number; email: string; details: StartCallDetails; onChanged: (row: Record<string, unknown>) => void }> = ({ inquiryId, email, details, onChanged }) => {
  const { t, i18n } = useTranslation('common');
  const { t: tErr } = useTranslation('errors');
  const T = (k: string, o?: Record<string, unknown>) => t(`adminInq.call.${k}`, o) as string;
  const [info, setInfo] = useState<Info | null>(null);
  const [busy, setBusy] = useState<Action | null>(null);
  const [ask, setAsk] = useState<'cancel' | 'reschedule' | 'remake_meet' | null>(null);
  const [slots, setSlots] = useState<{ slots: string[]; reason: string | null } | null>(null);
  const [picking, setPicking] = useState(false);
  const [next, setNext] = useState('');
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [linked, setLinked] = useState<number | null>(details.linked_business_id ?? null);
  const idRef = useRef(inquiryId); idRef.current = inquiryId;

  const load = useCallback(async () => {
    const r = await apiFetch(`/api/inquiries/admin/${inquiryId}/call`);
    const j = await r.json().catch(() => null);
    if (j?.success && idRef.current === inquiryId) setInfo(j.data);
  }, [inquiryId]);
  useEffect(() => { void load().catch(() => {}); }, [load, details.start_at, details.call_status, details.meet]);

  const run = async (action: Action, extra: Record<string, unknown> = {}) => {
    if (busy) return;
    setAsk(null); setBusy(action); setNote(null);
    try {
      const r = await apiFetch(`/api/inquiries/admin/${inquiryId}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ call_action: action, ...extra }),
      });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.success) throw new Error(j?.message || `HTTP ${r.status}`);
      if (idRef.current !== inquiryId) return;
      const { call_mail: mail, call_meet: meet, ...row } = j.data;
      if (action === 'remake_meet' && meet !== 'created') setNote({ ok: false, text: T('result.meetFailed') });
      else if (mail === false) setNote({ ok: false, text: T('result.mailFailed', { email }) });
      else setNote({ ok: true, text: mail ? T('result.mailSent', { email }) : T('result.saved') });
      setPicking(false); setNext('');
      onChanged(row);
    } catch (e) { setNote({ ok: false, text: mapApiError(e, tErr) }); } finally { setBusy(null); }
  };
  const openPicker = async () => {
    if (picking) { setPicking(false); return; }
    setPicking(true); setSlots(null); setNext('');
    try {
      const r = await apiFetch(`/api/inquiries/admin/${inquiryId}/call-slots`);
      const j = await r.json();
      if (!r.ok || !j.success) throw new Error(j.message);
      setSlots(j.data);
    } catch (e) { setPicking(false); setNote({ ok: false, text: mapApiError(e, tErr) }); }
  };

  const st = details.call_status;
  const slot = details.mode === 'slot' && !!details.start_at;
  const passed = slot && new Date(details.start_at as string).getTime() <= Date.now();
  const upcoming = slot && st === 'booked' && !passed;
  const when = slot ? callWhenText(details.start_at as string, t, i18n.language) : '';
  const open = !st || st === 'booked';
  const linkOptions: PlanQSelectOption[] = [{ value: '', label: T('linkNone') }, ...(info?.candidates || []).map((c) => ({ value: String(c.id), label: `${c.name} · ${c.owner_email}` }))];
  const withLink = info && info.candidates.length > 0 ? { linked_business_id: linked } : {};

  return (
    <Box data-testid="admin-call-panel">
      <Row><Key>{T('status')}</Key><StartCallChip details={details} /></Row>
      {slot && <Row><Key>{T('when')}</Key><span data-testid="admin-call-when">{when}</span></Row>}
      {slot && st !== 'canceled' && (
        <Row><Key>{T('meet')}</Key>{info?.meeting_url ? <a href={info.meeting_url} target="_blank" rel="noopener noreferrer">{info.meeting_url}</a> : <Dim>{info ? T('meetMissing') : '…'}</Dim>}</Row>
      )}
      {st !== 'canceled' && info && info.candidates.length > 0 && (
        <>
          <Row><Key>{T('link')}</Key>
            <Sel><PlanQSelect size="sm" isSearchable={false} value={linkOptions.find((o) => o.value === String(linked ?? '')) || linkOptions[0]} options={linkOptions}
              onChange={(o) => setLinked(Number((o as PlanQSelectOption | null)?.value) || null)} /></Sel>
          </Row>
          <Hint>{T('linkHint')}</Hint>
        </>
      )}
      <Btns>
        {open && (!slot || passed) && <Btn type="button" $primary disabled={!!busy} data-testid="admin-call-done" onClick={() => void run('done', withLink)}>{busy === 'done' ? T('act.working') : T('act.done')}</Btn>}
        {st === 'done' && (details.linked_business_id ?? null) !== linked && <Btn type="button" $primary disabled={!!busy} data-testid="admin-call-link" onClick={() => void run('done', { linked_business_id: linked })}>{T('linkSave')}</Btn>}
        {open && (!slot || passed) && <Btn type="button" disabled={!!busy} data-testid="admin-call-noshow" onClick={() => void run('no_show')}>{T('act.no_show')}</Btn>}
        {(upcoming || (slot && st === 'no_show') || (slot && passed && st === 'booked')) && <Btn type="button" disabled={!!busy} aria-expanded={picking} data-testid="admin-call-reschedule" onClick={() => void openPicker()}>{T('act.reschedule')}</Btn>}
        {upcoming && info?.event_exists && !info.meeting_url && <Btn type="button" disabled={!!busy} data-testid="admin-call-remake" onClick={() => setAsk('remake_meet')}>{busy === 'remake_meet' ? T('act.working') : T('act.remake')}</Btn>}
        {upcoming && <Btn type="button" $danger disabled={!!busy} data-testid="admin-call-cancel" onClick={() => setAsk('cancel')}>{busy === 'cancel' ? T('act.working') : T('act.cancel')}</Btn>}
      </Btns>
      {picking && (
        <Pick>
          <Key>{T('pickTitle')}</Key>
          {!slots ? <Dim>{t('onboardingCall.slot.loading')}</Dim>
            : slots.slots.length === 0 ? <Dim>{slots.reason && slots.reason !== 'no_free_time' ? T(`engine.${slots.reason}`) : T('pickEmpty')}</Dim>
              : <StartCallSlotPicker slots={slots.slots} value={next} onChange={setNext} idPrefix="admin-call" />}
          {!!slots?.slots.length && <Btns><Btn type="button" $primary disabled={!next || !!busy} data-testid="admin-call-pick" onClick={() => setAsk('reschedule')}>{busy === 'reschedule' ? T('act.working') : T('pickNext')}</Btn></Btns>}
        </Pick>
      )}
      {note && <Result $ok={note.ok} role="status" data-testid="admin-call-note">{note.text}</Result>}
      <ConfirmDialog isOpen={ask === 'cancel'} onClose={() => setAsk(null)} onConfirm={() => void run('cancel')} variant="danger" cancelText={T('confirm.keep')}
        title={T('confirm.cancelTitle')} message={T('confirm.cancelBody', { when, email })} confirmText={T('confirm.cancelOk')} />
      <ConfirmDialog isOpen={ask === 'reschedule'} onClose={() => setAsk(null)} onConfirm={() => void run('reschedule', { start_at: next })} cancelText={T('confirm.keep')}
        title={T('confirm.rescheduleTitle')} message={next ? T('confirm.rescheduleBody', { from: when, to: callWhenText(next, t, i18n.language), email }) : ''} confirmText={T('confirm.rescheduleOk')} />
      <ConfirmDialog isOpen={ask === 'remake_meet'} onClose={() => setAsk(null)} onConfirm={() => void run('remake_meet')} cancelText={T('confirm.keep')}
        title={T('confirm.remakeTitle')} message={T('confirm.remakeBody', { email })} confirmText={T('confirm.remakeOk')} />
    </Box>
  );
};
export default AdminStartCallPanel;

const Box = styled.div`display: flex; flex-direction: column; gap: 8px; margin-top: 12px; padding: 12px 14px; border: 1px solid #E2E8F0; border-radius: 8px; font-size: 0.8125rem; color: #0F172A;`;
const Row = styled.div`display: flex; align-items: center; gap: 12px; min-width: 0; a { color: #0D9488; overflow-wrap: anywhere; }`;
const Key = styled.span`flex: 0 0 100px; font-weight: 600; color: #64748B;`;
const Sel = styled.div`flex: 1; min-width: 0;`;
const Dim = styled.span`color: #94A3B8;`;
const Hint = styled.div`font-size: 0.6875rem; color: #94A3B8; line-height: 1.5;`;
const Btns = styled.div`display: flex; flex-wrap: wrap; gap: 8px; margin-top: 4px;`;
const Btn = styled.button<{ $primary?: boolean; $danger?: boolean }>`
  min-height: 36px; padding: 0 14px; border-radius: 8px; font-size: 0.8125rem; font-weight: 600; cursor: pointer;
  background: ${(p) => (p.$primary ? '#14B8A6' : '#FFFFFF')}; color: ${(p) => (p.$primary ? '#FFFFFF' : p.$danger ? '#B91C1C' : '#334155')};
  border: 1px solid ${(p) => (p.$primary ? '#14B8A6' : p.$danger ? '#FECACA' : '#CBD5E1')};
  &:hover:not(:disabled) { background: ${(p) => (p.$primary ? '#0D9488' : p.$danger ? '#FEF2F2' : '#F8FAFC')}; }
  &:disabled { opacity: 0.5; cursor: not-allowed; }
  @media (max-width: 640px) { min-height: 40px; }
`;
const Pick = styled.div`display: flex; flex-direction: column; gap: 10px; padding-top: 10px; border-top: 1px solid #F1F5F9;`;
const Result = styled.div<{ $ok: boolean }>`font-size: 0.75rem; font-weight: 600; line-height: 1.5; color: ${(p) => (p.$ok ? '#0F766E' : '#B91C1C')};`;
const Note = styled.div`margin-bottom: 12px; padding: 10px 14px; border-radius: 8px; background: #FFFBEB; border: 1px solid #FDE68A; font-size: 0.75rem; line-height: 1.5; color: #92400E;`;
const TONE: Record<string, [string, string]> = { waiting: ['#FEF3C7', '#92400E'], booked: ['#CCFBF1', '#0F766E'], done: ['#E2E8F0', '#334155'], no_show: ['#FEE2E2', '#B91C1C'], canceled: ['#F1F5F9', '#64748B'] };
const Chip = styled.span<{ $tone: string }>`
  display: inline-flex; padding: 2px 8px; border-radius: 999px; font-size: 0.6875rem; font-weight: 700; white-space: nowrap;
  background: ${(p) => (TONE[p.$tone] || TONE.canceled)[0]}; color: ${(p) => (TONE[p.$tone] || TONE.canceled)[1]};
`;
