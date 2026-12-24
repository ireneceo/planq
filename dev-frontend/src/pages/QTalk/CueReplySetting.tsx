// 대화방별 Cue 답변 방식 — 채팅 설정 «Cue 답변» 절 + 채팅 밴드2 «Cue 꺼짐/한도» 칩 (2026-12-09 · Fable 설계 «Cue 답변 설정»)
//   Irene: «채팅에서 Cue가 대답하고 안하고 설정하는 거 원래 있었는데 안보여 … 답변을 확실히 할지 말지 제대로 좀 선택하게 해줄래?»
//   ★ 직원 화면 · 고객 방만 — 부르는 쪽(ChatSettingsModal·ChatPanel)이 고객 방 ∧ 직원일 때만 놓는다. 서버도 고객은 403.
//   ★ 4택(따름·바로 답변·초안만·답하지 않음)은 고르는 즉시 저장(AutoSaveField list) — 저장 버튼과 따로.
//   판정·문구의 정본은 서버 services/cueReplyMode — 여기는 GET 결과를 그리기만 한다.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import styled from 'styled-components';
import AutoSaveField from '../../components/Common/AutoSaveField';
import ChipPopover from '../../components/Common/ChipPopover';
import { PickerList, PickerItem } from '../../components/Common/pickerList';
import { Switch, SwitchKnob } from '../../components/Common/switchShell';
import { onSocket } from '../../services/socket';
import {
  getConversationCue, setConversationCue,
  type ConversationCueState, type CueRoomMode,
} from '../../services/qtalk';

const CUE_CHANGED = 'qtalk:cue-changed';
const ROOM_CHOICES: CueRoomMode[] = ['inherit', 'auto', 'draft', 'off'];

function useConversationCue(businessId: number, conversationId: number) {
  const [state, setState] = useState<ConversationCueState | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    getConversationCue(businessId, conversationId)
      .then((s) => { setState(s); setFailed(false); })
      .catch(() => setFailed(true));
  }, [businessId, conversationId]);
  useEffect(() => {
    setState(null);
    load();
    // 같은 창(설정을 바꾼 곳)·다른 직원 창(서버 conversation:updated — 직원 방만) 모두 다시 읽는다
    const onLocal = (e: Event) => {
      const d = (e as CustomEvent<{ conversation_id: number }>).detail;
      if (!d || d.conversation_id === conversationId) load();
    };
    window.addEventListener(CUE_CHANGED, onLocal);
    const off = onSocket<{ id?: number; conversation_id?: number }>('conversation:updated', (d) => {
      if (Number(d?.conversation_id ?? d?.id) === conversationId) load();
    });
    return () => { window.removeEventListener(CUE_CHANGED, onLocal); off(); };
  }, [conversationId, load]);
  return { state, setState, failed };
}

function useModeLabel() {
  const { t } = useTranslation('qtalk');
  return (m: 'auto' | 'draft') => (m === 'draft'
    ? t('settings.cue.modeDraft', '초안만 — 확인하고 보냄')
    : t('settings.cue.modeAuto', '바로 답변')) as string;
}

// ─── 채팅 설정 안 «Cue 답변» 절 ───
interface SettingProps {
  businessId: number;
  conversationId: number;
  /** 대표·관리자면 워크스페이스 설정으로 가는 문을 보인다 */
  canEditWorkspace: boolean;
  onOpenWorkspaceSettings?: () => void;
  /** 저장 결과를 목록 상태(convsRaw)에 합친다 */
  onSaved?: (patch: { cue_enabled: boolean; cue_reply_mode: 'auto' | 'draft' | null }) => void;
}

// 라디오 묶음 — AutoSaveField 가 onChange 를 감싸 저장을 부른다
const RadioGroup: React.FC<{ value: CueRoomMode; onChange: (v: CueRoomMode) => void; disabled: boolean; labels: Record<CueRoomMode, { title: string; hint: string }> }> = ({ value, onChange, disabled, labels }) => (
  <Choices role="radiogroup">
    {ROOM_CHOICES.map((m) => (
      <Choice key={m} $active={value === m} data-testid={`chat-settings-cue-${m}`}>
        <input type="radio" name="cue-room-mode" value={m} checked={value === m} disabled={disabled}
          onChange={() => onChange(m)} />
        <ChoiceBody>
          <ChoiceTitle>{labels[m].title}</ChoiceTitle>
          <ChoiceHint>{labels[m].hint}</ChoiceHint>
        </ChoiceBody>
      </Choice>
    ))}
  </Choices>
);

export const CueReplySetting: React.FC<SettingProps> = ({ businessId, conversationId, canEditWorkspace, onOpenWorkspaceSettings, onSaved }) => {
  const { t } = useTranslation('qtalk');
  const modeLabel = useModeLabel();
  const { state, setState, failed } = useConversationCue(businessId, conversationId);
  const [value, setValue] = useState<CueRoomMode>('inherit');
  const valueRef = useRef<CueRoomMode>('inherit');
  useEffect(() => { if (state) { setValue(state.room_mode); valueRef.current = state.room_mode; } }, [state?.room_mode]); // eslint-disable-line react-hooks/exhaustive-deps

  if (failed && !state) return <Section data-testid="chat-settings-cue"><Title>{t('settings.cue.title', 'Cue 답변')}</Title><Hint>{t('settings.cue.loadFailed', 'Cue 설정을 불러오지 못했어요. 창을 닫았다 다시 열어 주세요.')}</Hint></Section>;
  if (!state) return null;

  const labels: Record<CueRoomMode, { title: string; hint: string }> = {
    inherit: {
      title: t('settings.cue.inherit', { mode: modeLabel(state.workspace_mode), defaultValue: '워크스페이스 설정 따름 (지금: {{mode}})' }) as string,
      hint: t('settings.cue.inheritHint', '워크스페이스 Cue 설정이 바뀌면 이 방도 같이 바뀝니다.') as string,
    },
    auto: {
      title: modeLabel('auto'),
      hint: t('settings.cue.modeAutoHint', '자료와 대화에 답이 있으면 Cue 가 바로 보냅니다. 답을 모르면 아무것도 보내지 않고 담당자에게 넘깁니다. 환불·계약·큰 금액은 초안으로 남깁니다.') as string,
    },
    draft: {
      title: modeLabel('draft'),
      hint: t('settings.cue.modeDraftHint', 'Cue 가 쓴 답은 직원에게만 보이고, 승인해야 고객에게 갑니다.') as string,
    },
    off: {
      title: t('settings.cue.off', '답하지 않음') as string,
      hint: t('settings.cue.offHint', '이 방에서는 Cue 가 답도 초안도 쓰지 않습니다.') as string,
    },
  };

  const save = async () => {
    const mode = valueRef.current;
    const next = await setConversationCue(businessId, conversationId, mode);   // 실패는 던진다 → ! 배지
    // savemerge-exempt: PUT 응답이 곧 GET 과 같은 «이 방 Cue 상태» 전체(서버 statePayload 한 벌) — 합칠 옛 값이 없다
    setState(next);
    onSaved?.({ cue_enabled: mode !== 'off', cue_reply_mode: mode === 'auto' || mode === 'draft' ? mode : null });
    window.dispatchEvent(new CustomEvent(CUE_CHANGED, { detail: { conversation_id: conversationId } }));
  };

  return (
    <Section data-testid="chat-settings-cue">
      <Title>{t('settings.cue.title', 'Cue 답변')}</Title>
      {state.blocked === 'workspace_paused' && (
        <Warn role="status" data-testid="chat-settings-cue-blocked">
          {t('settings.cue.blockedPaused', '워크스페이스 전체에서 Cue 가 멈춰 있어 이 방에서도 답하지 않습니다.')}
          {canEditWorkspace && onOpenWorkspaceSettings && <LinkBtn type="button" onClick={onOpenWorkspaceSettings}>{t('settings.cue.openWorkspace', 'Cue 설정 열기')}</LinkBtn>}
        </Warn>
      )}
      {state.blocked === 'usage_limit' && (
        <Warn role="status" data-testid="chat-settings-cue-blocked">
          {t('settings.cue.blockedUsage', { total: state.usage?.total ?? 0, limit: state.usage?.limit ?? 0, defaultValue: '이번 달 Cue 사용량을 다 썼습니다 ({{total}}/{{limit}}) — 다음 달까지 답하지 않습니다.' })}
          {canEditWorkspace && onOpenWorkspaceSettings && <LinkBtn type="button" onClick={onOpenWorkspaceSettings}>{t('settings.cue.openWorkspace', 'Cue 설정 열기')}</LinkBtn>}
        </Warn>
      )}
      <AutoSaveField type="list" onSave={save}>
        <RadioGroup value={value} labels={labels} disabled={false}
          onChange={(v) => { valueRef.current = v; setValue(v); }} />
      </AutoSaveField>
      <Hint>{t('settings.cue.scopeHint', 'Cue 는 고객이 보낸 글에만 답합니다. 인사·감사처럼 답할 필요가 없는 글에는 말하지 않습니다.')}</Hint>
    </Section>
  );
};

// ─── 채팅 밴드2 Cue 칩 — 늘 보이고, 눌러서 바로 켜고 끈다 (2026-12-15 Irene «채팅에서 설정을 키고 닫고 바로 알아야 해. 쉽게.») ───
//   옛 칩은 «못 답할 때만» 보여 켜져 있을 때는 채팅 화면 어디에도 Cue 상태가 없었다 → 늘 보인다.
//   스위치 하나: 켜기 = «워크스페이스 설정 따름»(지금 방식 그대로) · 끄기 = «답하지 않음». 같은 PUT(설정 창과 한 벌) · 낙관 갱신 → 실패면 되돌리고 «!».
//   바로 답변/초안만은 같은 팝오버에서 고른다. 자세한 설명은 «자세히» → 채팅 설정.
export const CueStatusChip: React.FC<{ businessId: number; conversationId: number; onOpen?: () => void }> = ({ businessId, conversationId, onOpen }) => {
  const { t } = useTranslation('qtalk');
  const modeLabel = useModeLabel();
  const { state, setState } = useConversationCue(businessId, conversationId);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState(false);
  if (!state) return null;
  const roomOn = state.room_mode !== 'off';
  const label = state.blocked === 'usage_limit' ? t('chat.cueChipUsage', 'Cue 한도 초과')
    : state.blocked === 'workspace_paused' ? t('chat.cueChipPaused', 'Cue 멈춤')
    : state.effective === 'off' ? t('chat.cueChipOff', 'Cue 꺼짐')
    : state.effective === 'draft' ? t('chat.cueChipDraft', 'Cue 켜짐 · 초안만')
    : t('chat.cueChipAuto', 'Cue 켜짐 · 바로 답변');
  const save = async (mode: CueRoomMode) => {
    if (saving || mode === state.room_mode) return;
    const prev = state;
    setSaving(true); setErr(false);
    setState({ ...state, room_mode: mode, effective: mode === 'off' ? 'off' : mode === 'inherit' ? state.workspace_mode : mode, blocked: mode === 'off' ? 'room_off' : (state.blocked === 'room_off' ? null : state.blocked) });
    try {
      // savemerge-exempt: PUT 응답이 곧 GET 과 같은 «이 방 Cue 상태» 전체(서버 statePayload 한 벌)
      setState(await setConversationCue(businessId, conversationId, mode));
      window.dispatchEvent(new CustomEvent(CUE_CHANGED, { detail: { conversation_id: conversationId } }));
    } catch { setState(prev); setErr(true); } finally { setSaving(false); }
  };
  const pick = (mode: CueRoomMode) => { void save(mode); };
  return (
    <CueChipWrap $off={state.effective === 'off' || !!state.blocked}>
      <ChipPopover data-testid="chat-cue-chip" label={(err ? '! ' : '') + label} active={state.effective !== 'off' && !state.blocked}
        ariaLabel={t('chat.cueChipAria', '이 방 Cue 답변') as string} width={280}>
        {() => (
          <PopBody>
            <SwitchRow>
              <span>{t('chat.cueSwitch', '이 방에서 Cue 가 고객에게 답하기')}</span>
              <Switch type="button" role="switch" aria-checked={roomOn} $on={roomOn} disabled={saving}
                data-testid="chat-cue-switch" onClick={() => pick(roomOn ? 'off' : 'inherit')}>
                <SwitchKnob $on={roomOn} />
              </Switch>
            </SwitchRow>
            {roomOn && (
              <PickerList>
                {(['inherit', 'auto', 'draft'] as CueRoomMode[]).map((m) => (
                  <PickerItem key={m} type="button" $on={state.room_mode === m} disabled={saving}
                    data-testid={`chat-cue-opt-${m}`} onClick={() => pick(m)}>
                    {m === 'inherit'
                      ? t('settings.cue.inherit', { mode: modeLabel(state.workspace_mode), defaultValue: '워크스페이스 설정 따름 (지금: {{mode}})' })
                      : modeLabel(m as 'auto' | 'draft')}
                  </PickerItem>
                ))}
              </PickerList>
            )}
            {state.blocked === 'workspace_paused' && <PopWarn role="status">{t('settings.cue.blockedPaused', '워크스페이스 전체에서 Cue 가 멈춰 있어 이 방에서도 답하지 않습니다.')}</PopWarn>}
            {state.blocked === 'usage_limit' && <PopWarn role="status">{t('settings.cue.blockedUsage', { total: state.usage?.total ?? 0, limit: state.usage?.limit ?? 0, defaultValue: '이번 달 Cue 사용량을 다 썼습니다 ({{total}}/{{limit}}) — 다음 달까지 답하지 않습니다.' })}</PopWarn>}
            {err && <PopWarn role="alert">{t('chat.cueSaveFailed', '저장하지 못했어요. 다시 눌러 주세요.')}</PopWarn>}
            <PopHint>{t('settings.cue.scopeHint', 'Cue 는 고객이 보낸 글에만 답합니다. 인사·감사처럼 답할 필요가 없는 글에는 말하지 않습니다.')}</PopHint>
            {onOpen && <LinkBtn type="button" onClick={onOpen}>{t('chat.cueMore', '자세히 설정')}</LinkBtn>}
          </PopBody>
        )}
      </ChipPopover>
    </CueChipWrap>
  );
};

// ─── styled — ChatSettingsModal 의 절·힌트 규격과 같다 ───
const Section = styled.section`display:flex;flex-direction:column;gap:8px;`;
const Title = styled.h3`font-size:0.8125rem;font-weight:700;color:#0F172A;margin:0 0 4px;`;
const Hint = styled.div`font-size:0.6875rem;color:#94A3B8;line-height:1.5;`;
const Warn = styled.div`
  font-size:0.75rem;color:#9A3412;background:#FFF7ED;border:1px solid #FED7AA;border-radius:8px;padding:8px 10px;line-height:1.5;
  display:flex;flex-wrap:wrap;align-items:center;gap:6px;
`;
const LinkBtn = styled.button`
  background:none;border:none;padding:0;color:#0F766E;font-size:0.75rem;font-weight:600;cursor:pointer;text-decoration:underline;
  @media (max-width: 640px) { min-height: 44px; }
`;
const Choices = styled.div`display:flex;flex-direction:column;gap:6px;`;
const Choice = styled.label<{ $active: boolean }>`
  display:flex;align-items:flex-start;gap:10px;padding:10px 12px;border-radius:8px;cursor:pointer;
  border:1px solid ${(p) => (p.$active ? '#14B8A6' : '#E2E8F0')};
  background:${(p) => (p.$active ? '#F0FDFA' : '#fff')};
  input { margin-top:2px; accent-color:#14B8A6; }
  &:hover { border-color:#5EEAD4; }
`;
const ChoiceBody = styled.div`display:flex;flex-direction:column;gap:2px;min-width:0;`;
const ChoiceTitle = styled.div`font-size:0.8125rem;font-weight:600;color:#0F172A;`;
const ChoiceHint = styled.div`font-size:0.6875rem;color:#64748B;line-height:1.5;`;
// 꺼짐·멈춤·한도는 주황으로 — 켜짐은 ChipPopover 의 active(민트)
const CueChipWrap = styled.span<{ $off: boolean }>`
  display:inline-flex;flex-shrink:0;
  ${(p) => (p.$off ? '& > span > button, & > div > button { border-color:#FED7AA; background:#FFF7ED; color:#9A3412; }' : '')}
`;
const PopBody = styled.div`display:flex;flex-direction:column;gap:8px;padding:4px 2px;`;
const SwitchRow = styled.div`display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:0.8125rem;font-weight:600;color:#0F172A;`;
const PopWarn = styled.div`font-size:0.75rem;color:#9A3412;background:#FFF7ED;border:1px solid #FED7AA;border-radius:8px;padding:6px 8px;line-height:1.5;`;
const PopHint = styled.div`font-size:0.6875rem;color:#94A3B8;line-height:1.5;`;
