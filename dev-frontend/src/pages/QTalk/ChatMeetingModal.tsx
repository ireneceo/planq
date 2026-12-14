// 채팅 «+ → 화상 미팅 만들기» (2026-12-14, Irene «채팅에서 +버튼에 화상미팅 만들기 … 바로 구글화상 생성 … 공용/개인 …
//   디폴트 공용, 없으면 개인, 둘다면 묻기 … 채팅창에 바로 일정이랑 링크» · Fable 설계 docs/CHAT_MEETING_DESIGN.md).
//   작은 창 하나: 제목 · 시작(지금/시간 고르기) · 길이 · (팀·내 구글 둘 다 연결됐을 때만) 어느 계정으로.
//   [올리기] 한 번 = 서버가 Meet + 일정(L3) + 방에 카드 1건(POST /api/calendar/invite/:biz/chat-meeting).
//   ★ 계정이 하나도 없으면 단추를 막고 이유 + 연결 링크(«아무 일도 안 일어남» 금지).
//   ★ 고객 방이면 «고객에게 보여요» 줄 + 서버가 customer_ack 를 본다.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import StandardModal from '../../components/Common/StandardModal';
import Button from '../../components/Common/Button';
import { SegmentedToggle, SegmentedBtn } from '../../components/Common/segmentedToggle';
import { scopedStorage } from '../../services/accounts';
import { getChatMeetingOptions, createChatMeeting, type ChatMeetingOptions } from '../../services/calendar';

type Source = 'workspace' | 'personal';
const LAST_SOURCE_KEY = 'pq.chatMeeting.source';

// 지난 선택은 사람마다(scopedStorage — 한 기기 여러 계정)
function readLastSource(): Source | null {
  try { const v = scopedStorage.get(LAST_SOURCE_KEY); return v === 'workspace' || v === 'personal' ? v : null; } catch { return null; }
}
function saveLastSource(v: Source) { try { scopedStorage.set(LAST_SOURCE_KEY, v); } catch { /* 저장 못 해도 동작 */ } }
function newKey(): string {
  const a = new Uint8Array(12);
  try { window.crypto.getRandomValues(a); } catch { for (let i = 0; i < a.length; i++) a[i] = Math.floor(Math.random() * 256); }
  return 'cm' + Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('');
}
/** datetime-local 기본값 — 다음 정각(기기 시간). */
function nextHourLocal(): string {
  const d = new Date(); d.setMinutes(0, 0, 0); d.setHours(d.getHours() + 1);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

interface Props {
  businessId: number;
  conversationId: number;
  onClose: () => void;
}

const ChatMeetingModal: React.FC<Props> = ({ businessId, conversationId, onClose }) => {
  const { t } = useTranslation('qtalk');
  const [opts, setOpts] = useState<ChatMeetingOptions | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [titleTouched, setTitleTouched] = useState(false);
  const [startMode, setStartMode] = useState<'now' | 'pick'>('now');
  const [startLocal, setStartLocal] = useState<string>(nextHourLocal());
  const [duration, setDuration] = useState<number>(60);
  const [source, setSource] = useState<Source | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [postFailed, setPostFailed] = useState(false);
  const keyRef = useRef<string>(newKey());

  useEffect(() => {
    let alive = true;
    getChatMeetingOptions(businessId, conversationId)
      .then((o) => {
        if (!alive) return;
        setOpts(o);
        const ws = o.sources.workspace.available; const ps = o.sources.personal.available;
        if (ws && ps) setSource(readLastSource() || 'workspace');
        else if (ws) setSource('workspace');
        else if (ps) setSource('personal');
      })
      .catch((e: Error & { status?: number }) => {
        if (!alive) return;
        setLoadErr(e?.status === 403
          ? t('chat.meeting.noPermission', '일정을 만들 권한이 없어 이 방에서 화상 미팅을 만들 수 없어요.') as string
          : t('chat.meeting.loadFailed', '화상 미팅 정보를 불러오지 못했어요.') as string);
      });
    return () => { alive = false; };
  }, [businessId, conversationId, t]);

  const defaultTitle = useMemo(() => {
    if (!opts) return '';
    return opts.room_title
      ? t('chat.meeting.defaultTitle', { room: opts.room_title, defaultValue: '{{room}} 화상 미팅' }) as string
      : t('chat.meeting.defaultTitleNoRoom', '화상 미팅') as string;
  }, [opts, t]);
  useEffect(() => { if (!titleTouched) setTitle(defaultTitle); }, [defaultTitle, titleTouched]);

  const ws = !!opts?.sources.workspace.available;
  const ps = !!opts?.sources.personal.available;
  const both = ws && ps;
  const none = !!opts && !ws && !ps;
  const roomName = opts?.room_title || (t('chat.meeting.thisRoom', '이 대화방') as string);

  const errText = (code: string): string => {
    switch (code) {
      case 'meet_source_required': return t('chat.meeting.errSourceRequired', '어느 계정으로 만들지 골라 주세요.') as string;
      case 'meet_source_unavailable': return t('chat.meeting.errSourceUnavailable', '고른 계정의 연결이 끊겼어요. 다시 골라 주세요.') as string;
      case 'gcal_scope_missing': return t('chat.meeting.errScope', '구글 캘린더 권한이 부족해요. 다시 연결해 주세요.') as string;
      case 'gcal_not_connected': return t('chat.meeting.noSource', '구글 캘린더를 연결해야 화상 미팅을 만들 수 있어요.') as string;
      case 'in_progress': return t('chat.meeting.errInProgress', '이미 만드는 중이에요.') as string;
      case 'start_in_past': return t('chat.meeting.errPastTime', '지난 시간에는 만들 수 없어요.') as string;
      case 'conversation_archived': case 'archived_conversation':
        return t('chat.meeting.errArchived', '보관된 대화방에는 올릴 수 없어요.') as string;
      default: return t('chat.meeting.errCreate', '구글에서 회의를 만들지 못했어요. 잠시 뒤 다시 해 주세요. 일정은 만들지 않았어요.') as string;
    }
  };

  const submit = async () => {
    if (!opts || busy) return;
    if (!title.trim()) return;
    if (both && !source) { setErr(errText('meet_source_required')); return; }
    let startIso: string | null = null;
    if (startMode === 'pick') {
      const d = new Date(startLocal);
      if (isNaN(d.getTime())) return;
      if (d.getTime() < Date.now() - 5 * 60 * 1000) { setErr(errText('start_in_past')); return; }
      startIso = d.toISOString();
    }
    setBusy(true); setErr(null);
    try {
      const r = await createChatMeeting(businessId, {
        conversation_id: conversationId, request_key: keyRef.current, title: title.trim(), start_at: startIso,
        duration_min: duration, ...(both && source ? { meet_source: source } : {}),
        ...(opts.customer_room ? { customer_ack: true } : {}),
      });
      if (both && source) saveLastSource(source);
      if (!r.chat_posted) { setPostFailed(true); setErr(t('chat.meeting.errPostFailed', '일정과 링크는 만들었지만 방에 올리지 못했어요.') as string); return; }
      onClose();
    } catch (e) {
      const err = e as Error & { status?: number };
      const code = err.message || '';
      // 일정을 안 만든 실패만 새 열쇠로 — «다시 올리기»(일정은 이미 있음) 중이면 같은 열쇠를 지켜야 일정이 두 개가 안 된다
      if (code !== 'in_progress' && !postFailed && err.status !== 429) keyRef.current = newKey();
      setErr(err.status === 429 ? t('chat.meeting.errRate', '너무 자주 만들었어요. 1분 뒤 다시 해 주세요.') as string : errText(code));
    } finally { setBusy(false); }
  };

  const footer = (
    <>
      <CancelBtn variant="secondary" onClick={onClose} data-testid="chat-meeting-cancel">{t('chat.meeting.cancel', '취소')}</CancelBtn>
      <SubmitBtn onClick={() => void submit()} loading={busy} disabled={!opts || none || !title.trim() || (both && !source)}
        data-testid="chat-meeting-submit">
        <SubmitLabel>{postFailed ? t('chat.meeting.retryPost', '다시 올리기')
          : busy ? t('chat.meeting.creating', '만드는 중…')
          : t('chat.meeting.submit', { room: roomName, defaultValue: '{{room}}에 올리기' })}</SubmitLabel>
      </SubmitBtn>
    </>
  );

  return (
    <StandardModal open onClose={onClose} title={t('chat.meeting.title', '화상 미팅 만들기') as string} size="sm" footer={footer}>
      <Body data-testid="chat-meeting-modal">
        {loadErr && <Err role="alert">{loadErr}</Err>}
        {!opts && !loadErr && <Muted aria-busy="true">…</Muted>}
        {opts && none && (
          <Notice data-testid="chat-meeting-no-source">
            {opts.sources.scope_missing ? t('chat.meeting.errScope', '구글 캘린더 권한이 부족해요. 다시 연결해 주세요.') : t('chat.meeting.noSource', '구글 캘린더를 연결해야 화상 미팅을 만들 수 있어요.')}
            {' '}<a href="/profile/integrations" data-testid="chat-meeting-connect">{t('chat.meeting.connectLink', '연결하러 가기')}</a>
          </Notice>
        )}
        {opts && !none && (
          <>
            <Field>
              <Label htmlFor="chat-meeting-title">{t('chat.meeting.fieldTitle', '제목')}</Label>
              {/* draft-exempt: 기본값이 채워진 짧은 제목 — 창을 닫으면 버리는 일회성 입력 */}
              <Input id="chat-meeting-title" value={title} maxLength={200} data-testid="chat-meeting-title"
                onChange={(e) => { setTitle(e.target.value); setTitleTouched(true); }} />
            </Field>
            <Field>
              <Label as="span">{t('chat.meeting.start', '시작')}</Label>
              <Row>
                <SegmentedToggle>
                  <SegmentedBtn type="button" $active={startMode === 'now'} aria-pressed={startMode === 'now'} onClick={() => setStartMode('now')} data-testid="chat-meeting-now">{t('chat.meeting.startNow', '지금')}</SegmentedBtn>
                  <SegmentedBtn type="button" $active={startMode === 'pick'} aria-pressed={startMode === 'pick'} onClick={() => setStartMode('pick')} data-testid="chat-meeting-pick">{t('chat.meeting.startPick', '시간 고르기')}</SegmentedBtn>
                </SegmentedToggle>
                {startMode === 'pick' && (
                  <Input type="datetime-local" value={startLocal} onChange={(e) => setStartLocal(e.target.value)}
                    aria-label={t('chat.meeting.startPick', '시간 고르기') as string} data-testid="chat-meeting-start" $auto />
                )}
              </Row>
            </Field>
            <Field>
              <Label as="span">{t('chat.meeting.duration', '길이')}</Label>
              <SegmentedToggle>
                {[30, 60, 120].map((m) => (
                  <SegmentedBtn key={m} type="button" $active={duration === m} aria-pressed={duration === m} onClick={() => setDuration(m)} data-testid={`chat-meeting-d${m}`}>
                    {t(`chat.meeting.d${m}`, m === 30 ? '30분' : m === 60 ? '1시간' : '2시간')}
                  </SegmentedBtn>
                ))}
              </SegmentedToggle>
            </Field>
            {both ? (
              <Field role="radiogroup" aria-label={t('chat.meeting.sourceLabel', '어느 구글 계정으로 만들까요?') as string}>
                <Label as="span">{t('chat.meeting.sourceLabel', '어느 구글 계정으로 만들까요?')}</Label>
                {(['workspace', 'personal'] as Source[]).map((s) => (
                  <Radio key={s} data-testid={`chat-meeting-source-${s}`}>
                    <input type="radio" name="chat-meeting-source" checked={source === s} onChange={() => setSource(s)} />
                    <span>{s === 'workspace'
                      ? t('chat.meeting.sourceWorkspace', { email: opts.sources.workspace.account_email || '', defaultValue: '팀 캘린더 ({{email}}) — 이 계정이 회의 호스트가 됩니다' })
                      : t('chat.meeting.sourcePersonal', { email: opts.sources.personal.account_email || '', defaultValue: '내 구글 캘린더 ({{email}}) — 내가 회의 호스트가 됩니다' })}</span>
                  </Radio>
                ))}
              </Field>
            ) : (
              <Muted data-testid="chat-meeting-source-only">
                {ws ? t('chat.meeting.sourceOnlyWorkspace', { email: opts.sources.workspace.account_email || '', defaultValue: '팀 캘린더({{email}})로 만들어요.' })
                  : t('chat.meeting.sourceOnlyPersonal', { email: opts.sources.personal.account_email || '', defaultValue: '내 구글 캘린더({{email}})로 만들어요.' })}
              </Muted>
            )}
            <Muted>{t('chat.meeting.visibilityNote', '일정은 팀 캘린더에 팀 전체가 볼 수 있게 올라가요.')}</Muted>
            {opts.customer_room && (
              <Notice $warn data-testid="chat-meeting-customer-note">{t('chat.meeting.customerNote', '이 방에는 고객이 있어요 — 제목·시간·링크가 고객에게 보여요.')}</Notice>
            )}
          </>
        )}
        {err && <Err role="alert" data-testid="chat-meeting-error">{err}</Err>}
      </Body>
    </StandardModal>
  );
};
export default ChatMeetingModal;

const Body = styled.div`display:flex; flex-direction:column; gap:14px;`;
const Field = styled.div`display:flex; flex-direction:column; gap:6px;`;
const Row = styled.div`display:flex; align-items:center; gap:8px; flex-wrap:wrap;`;
const Label = styled.label`font-size:0.75rem; font-weight:600; color:#475569;`;
const Input = styled.input<{ $auto?: boolean }>`
  width:${(p) => (p.$auto ? 'auto' : '100%')}; min-width:0; height:36px; box-sizing:border-box; padding:0 12px;
  border:1px solid #E2E8F0; border-radius:8px; font-size:1rem; color:#0F172A; background:#FFFFFF; font-family:inherit;
  &:focus{ outline:none; border-color:#14B8A6; box-shadow:0 0 0 3px rgba(20,184,166,0.2); }
`;
const Radio = styled.label`
  display:flex; align-items:flex-start; gap:8px; font-size:0.8125rem; color:#0F172A; cursor:pointer; line-height:1.4;
  input{ margin-top:3px; accent-color:#14B8A6; flex-shrink:0; }
  span{ overflow-wrap:anywhere; }
`;
const Muted = styled.div`font-size:0.75rem; color:#64748B; overflow-wrap:anywhere;`;
const Notice = styled.div<{ $warn?: boolean }>`
  font-size:0.78125rem; border-radius:8px; padding:8px 12px; overflow-wrap:anywhere;
  color:${(p) => (p.$warn ? '#9A3412' : '#0F766E')}; background:${(p) => (p.$warn ? '#FFF7ED' : '#F0FDFA')};
  border:1px solid ${(p) => (p.$warn ? '#FED7AA' : '#CCFBF1')};
  a{ color:inherit; font-weight:600; }
`;
// ★ 2026-12-14 — 긴 방 이름이 «…에 올리기» 단추를 키워 폰(390)에서 [취소] 가 창 왼쪽 밖으로 밀렸다.
//   Button 은 white-space:nowrap 이라 줄지 않는다 → 올리기 단추만 줄어들며 말줄임, 취소는 줄지 않음.
const CancelBtn = styled(Button)`flex-shrink:0;`;
const SubmitBtn = styled(Button)`
  min-width:0; flex:0 1 auto; max-width:100%;
  & > span{ min-width:0; max-width:100%; }
`;
const SubmitLabel = styled.span`display:block; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;`;
const Err = styled.div`font-size:0.8125rem; color:#B91C1C;`;
