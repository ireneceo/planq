// 받은 메일 «접수 확인» 자동 회신 — 메일함마다 켠다 (docs/MAIL_AUTOACK_DESIGN.md §8.1).
//
// ★ 외부 발송이다 — **켜는 순간이 확인이다**(CLAUDE.md «외부 발송은 확인을 받는다»). 켤 때만 ConfirmDialog 를 띄우고
//   «어느 주소로 온 메일에 · 처음 보낸 분에게 · 어떤 글이» 나가는지 **저장된 글 전문**을 적는다. 끄기는 확인 없이 즉시.
//   판정(누구에게 보내나)은 서버 services/mailAutoAck 한 곳 — 화면은 규칙을 다시 계산하지 않고 설명만 한다.
// ★ 권한 — 서버 canManageAccount 와 같다(공용 = 대표·관리자 · 개인 = 주인). 관리 권한이 없으면 서버가
//   { enabled } 만 준다(body_ko 없음) → 이 섹션은 읽기 전용 한 줄로 그린다.
import { useCallback, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import AutoSaveField from '../../components/Common/AutoSaveField';
import ConfirmDialog from '../../components/Common/ConfirmDialog';
import { apiFetch } from '../../contexts/AuthContext';
import { Switch as Toggle, SwitchKnob as Knob } from '../../components/Common/switchShell';
import { formatDayTime } from '../../utils/dateFormat';
import type { MailAutoAckSettings } from '../../services/mail';

interface Props {
  businessId: number;
  accountId: number;
  accountEmail: string;
  initial: MailAutoAckSettings | undefined;
  /** 켠 사람 이름 — 화면이 멤버 목록으로 매핑(서버는 id 만 준다 · 표시명 규칙) */
  nameOf: (uid?: number | null) => string | undefined;
  /** 꺼진 메일함·재연결이 필요한 메일함은 켤 수 없다(서버와 같은 조건 — 눌러서 400 을 받기 전에 이유를 보인다) */
  accountActive?: boolean;
  needsReconnect?: boolean;
  onChanged?: (next: MailAutoAckSettings) => void;
  /** 공용 메일함 담당 — 켜기·문구는 대표·관리자만, 켜져 있으면 끄기만 할 수 있다(2026-12-21 결정 B · 서버 mailAccountSteward 와 같은 선) */
  offOnly?: boolean;
}

const OFF_REASONS = ['cap_hour', 'cap_day', 'send_fail', 'account_off'];

export default function MailAutoAckSection({ businessId, accountId, accountEmail, initial, nameOf, onChanged, accountActive = true, needsReconnect = false, offOnly = false }: Props) {
  const { t } = useTranslation('qmail');
  const manage = !!initial && initial.body_ko !== undefined;
  const [state, setState] = useState<MailAutoAckSettings>(initial || { enabled: false });
  const [ko, setKo] = useState(initial?.body_ko || initial?.default_body_ko || '');
  const [en, setEn] = useState(initial?.body_en || '');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const koRef = useRef(ko); koRef.current = ko;
  const enRef = useRef(en); enRef.current = en;

  const put = useCallback(async (patch: Record<string, unknown>) => {
    const r = await apiFetch(`/api/businesses/${businessId}/email-accounts/${accountId}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch),
    });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j?.success) throw new Error(j?.message || 'save_failed');
    const next = j.data?.auto_ack as MailAutoAckSettings | undefined;
    if (next) { setState(next); onChanged?.(next); }
    return next;
  }, [businessId, accountId, onChanged]);

  const saveKo = useCallback(async () => { await put({ auto_ack_body_ko: koRef.current }); }, [put]);
  const saveEn = useCallback(async () => { await put({ auto_ack_body_en: enRef.current }); }, [put]);

  const errText = (code: string) => t(`autoAck.err.${code}`, { defaultValue: t('autoAck.err.save_failed') as string }) as string;

  const turnOff = async () => {
    setBusy(true); setErr(null);
    try { await put({ auto_ack_enabled: false }); } catch (e) { setErr(errText((e as Error).message)); } finally { setBusy(false); }
  };
  const turnOn = async () => {
    setConfirmOpen(false); setBusy(true); setErr(null);
    // ★ 칸의 글을 켜기와 **한 요청**으로 보낸다(Fable 완료 검증 B2) — 기본 문구로 미리 채운 칸은 고치지 않으면
    //   저장되지 않아(자동저장은 입력 때만) 스위치가 영영 «먼저 저장» 이었다. 확인창이 보여 준 글이 그대로 저장·발송된다.
    try {
      await put({ auto_ack_body_ko: ko, auto_ack_body_en: en, auto_ack_enabled: true });
    } catch (e) { setErr(errText((e as Error).message)); } finally { setBusy(false); }
  };

  if (!manage) {
    // 관리 권한 없음 — 켜짐 여부만 보인다
    return (
      <Wrap data-testid={`mail-autoack-${accountId}`}>
        <Head><Title>{t('autoAck.title') as string}</Title>
          <StateText $on={state.enabled}>{state.enabled ? t('autoAck.on') as string : t('autoAck.off') as string}</StateText></Head>
        <Desc>{(offOnly ? t('autoAck.offOnly') : t('autoAck.noPermission')) as string}</Desc>
        {offOnly && state.enabled && (
          // autosave-exempt: 액션 버튼(끄기 — 누르는 것이 곧 결과 · 확인 없이 즉시가 외부 발송 규칙)
          <OffBtn type="button" disabled={busy} onClick={turnOff} data-testid={`mail-autoack-off-${accountId}`}>{t('autoAck.turnOff') as string}</OffBtn>
        )}
        {err && <Desc>{err}</Desc>}
      </Wrap>
    );
  }

  const emptyKo = !ko.trim();
  const blockReason = !state.enabled
    ? (!accountActive ? t('autoAck.err.auto_ack_account_inactive') as string
      : needsReconnect ? t('autoAck.err.auto_ack_account_reconnect') as string
        : emptyKo ? t('autoAck.needBody') as string : null)
    : null;
  const max = state.body_max || 2000;
  const fmt = (v?: string | null) => (v ? formatDayTime(v) : '');

  return (
    <Wrap data-testid={`mail-autoack-${accountId}`}>
      <Head>
        <Title>{t('autoAck.title') as string}</Title>
        <Right>
          {/* autosave-exempt: 켜기는 확인창(외부 발송 확인)을 거쳐 저장한다 — 누르는 즉시 저장하는 래퍼를 씌우면 확인 전에 나간다 */}
          <Toggle
            type="button" role="switch" aria-checked={state.enabled} $on={state.enabled}
            disabled={busy || !!blockReason}
            title={blockReason || undefined}
            data-testid={`mail-autoack-toggle-${accountId}`}
            onClick={() => { if (state.enabled) turnOff(); else setConfirmOpen(true); }}
          >
            <Knob $on={state.enabled} />
          </Toggle>
          <ToggleText>{state.enabled ? t('autoAck.on') as string : t('autoAck.off') as string}</ToggleText>
        </Right>
      </Head>
      <Desc>{t('autoAck.desc') as string}</Desc>
      {blockReason && <Hint>{blockReason}</Hint>}
      {err && <ErrLine role="alert">{err}</ErrLine>}

      {state.off_reason && !state.enabled && (
        <Warn role="status" data-testid={`mail-autoack-offwarn-${accountId}`}>
          <strong>{t(`autoAck.offReason.${OFF_REASONS.includes(state.off_reason) ? state.off_reason : 'unknown'}`, { reason: state.off_reason }) as string}</strong>
          {state.off_at ? ` (${fmt(state.off_at)})` : ''}
          {state.off_reason !== 'account_off' && <div>{t('autoAck.offAgain') as string}</div>}
        </Warn>
      )}

      <FieldHead>
        <Label>{t('autoAck.bodyKo') as string} *</Label>
        <Count $over={ko.length > max}>{ko.length} / {max}</Count>
      </FieldHead>
      <AutoSaveField key={`aa-ko-${accountId}`} type="input" onSave={saveKo}>
        <Area value={ko} rows={4} maxLength={max} onChange={(e) => setKo(e.target.value)}
          data-testid={`mail-autoack-ko-${accountId}`} aria-label={t('autoAck.bodyKo') as string} />
      </AutoSaveField>

      <FieldHead>
        <Label>{t('autoAck.bodyEn') as string}</Label>
        <Count $over={en.length > max}>{en.length} / {max}</Count>
      </FieldHead>
      <AutoSaveField key={`aa-en-${accountId}`} type="input" onSave={saveEn}>
        <Area value={en} rows={3} maxLength={max} onChange={(e) => setEn(e.target.value)}
          placeholder={state.default_body_en || ''} data-testid={`mail-autoack-en-${accountId}`} aria-label={t('autoAck.bodyEn') as string} />
      </AutoSaveField>
      <Note>{t('autoAck.tailNote', { tail: state.tail_ko || '' }) as string}</Note>
      {state.enabled && <Note>{t('autoAck.nextMail') as string}</Note>}

      <Details>
        <summary>{t('autoAck.excludeTitle') as string}</summary>
        <ul>
          {['notice', 'ads', 'thread', 'freq', 'direct', 'ours', 'backfill'].map((k) => <li key={k}>{t(`autoAck.exclude.${k}`) as string}</li>)}
        </ul>
      </Details>
      <Note>ⓘ {t('autoAck.notReply') as string}</Note>
      <Note>ⓘ {t('autoAck.gmailNote') as string}</Note>
      {state.sending_disabled && <Note>ⓘ {t('autoAck.devServer') as string}</Note>}
      {state.enabled && (
        <Meta data-testid={`mail-autoack-meta-${accountId}`}>
          {t('autoAck.meta', { n: state.sent_24h ?? 0 }) as string}
          {state.enabled_at ? ` · ${t('autoAck.metaBy', { who: nameOf(state.enabled_by) || '—', at: fmt(state.enabled_at) }) as string}` : ''}
        </Meta>
      )}

      <ConfirmDialog
        isOpen={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={turnOn}
        variant="warning"
        title={t('autoAck.confirmTitle') as string}
        message={t('autoAck.confirmBody', { email: accountEmail, body: ko.trim(), tail: state.tail_ko || '' }) as string}
        confirmText={t('autoAck.confirmOk') as string}
      />
    </Wrap>
  );
}

const Wrap = styled.div`
  display: flex; flex-direction: column; gap: 8px;
  margin-top: 14px; padding-top: 14px; border-top: 1px solid #F1F5F9;
`;
const Head = styled.div`display: flex; align-items: center; justify-content: space-between; gap: 12px;`;
const Title = styled.div`font-size: 0.8125rem; font-weight: 700; color: #0F172A;`;
const Right = styled.div`display: flex; align-items: center; gap: 8px;`;
const ToggleText = styled.span`font-size: 0.6875rem; color: #64748B;`;
const StateText = styled.span<{ $on: boolean }>`font-size: 0.75rem; font-weight: 600; color: ${(p) => (p.$on ? '#0F766E' : '#64748B')};`;
const Desc = styled.p`margin: 0; font-size: 0.75rem; color: #94A3B8; line-height: 1.6;`;
const Hint = styled.p`margin: 0; font-size: 0.75rem; color: #B45309; line-height: 1.5;`;
const ErrLine = styled.p`margin: 0; font-size: 0.75rem; color: #DC2626; line-height: 1.5;`;
const Warn = styled.div`
  padding: 8px 10px; border-radius: 8px; background: #FFFBEB; border: 1px solid #FDE68A;
  font-size: 0.75rem; color: #92400E; line-height: 1.6;
`;
const FieldHead = styled.div`display: flex; align-items: baseline; justify-content: space-between; gap: 8px; margin-top: 4px;`;
const Label = styled.span`font-size: 0.75rem; font-weight: 600; color: #334155;`;
const Count = styled.span<{ $over: boolean }>`font-size: 0.6875rem; color: ${(p) => (p.$over ? '#DC2626' : '#94A3B8')};`;
const Area = styled.textarea`
  width: 100%; box-sizing: border-box; resize: vertical; min-height: 72px;
  padding: 8px 10px; border: 1px solid #E2E8F0; border-radius: 8px;
  font: inherit; font-size: 0.8125rem; line-height: 1.6; color: #0F172A;
  &:focus { outline: none; border-color: #14B8A6; box-shadow: 0 0 0 2px rgba(20,184,166,0.15); }
`;
const Note = styled.p`margin: 0; font-size: 0.6875rem; color: #64748B; line-height: 1.6;`;
const Meta = styled.p`margin: 0; font-size: 0.6875rem; color: #0F766E; line-height: 1.6;`;
const Details = styled.details`
  font-size: 0.75rem; color: #475569; line-height: 1.6;
  summary { cursor: pointer; font-weight: 600; color: #334155; }
  ul { margin: 4px 0 0; padding-left: 18px; }
`;
const OffBtn = styled.button`
  align-self: flex-start; height: 36px; padding: 0 14px; border-radius: 8px; cursor: pointer;
  border: 1px solid #E2E8F0; background: #fff; color: #334155; font-size: 0.8125rem; font-weight: 600;
  &:hover:not(:disabled) { background: #F8FAFC; }
  &:disabled { opacity: 0.5; cursor: default; }
`;
