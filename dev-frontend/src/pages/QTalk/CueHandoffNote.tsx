// «Cue 가 답하지 않고 넘김 — 사유» — 직원 전용 한 줄 (2026-12-15 · Fable 원인 판정 docs/CUE_SILENCE_CAUSE_2026-12-15.md 2번)
//   넘김은 메시지가 아니다(Message 행 없음 · 안읽음·미리보기 0). 서버가 직원 응답에만 cue_handoff 를 싣고
//   (services/cueHandoff), 실시간은 conv:<id>:staff 의 `cue:handoff` 신호. 고객에게는 그리지 않는다.
//   사유는 고정 목록 — 목록 밖(옛 자유 문구)은 «기타» 로 보이게 둔다(status-values 규약).
import React from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

export const CUE_HANDOFF_REASONS = ['no_source', 'needs_person_action', 'needs_promise', 'sensitive', 'unparsed', 'llm_failed'] as const;

const CueHandoffNote: React.FC<{ handoff?: { reason: string; at?: string } | null }> = ({ handoff }) => {
  const { t } = useTranslation('qtalk');
  if (!handoff) return null;
  const known = (CUE_HANDOFF_REASONS as readonly string[]).includes(handoff.reason);
  const reason = known
    ? t(`chat.cueHandoff.reason.${handoff.reason}`)
    : t('chat.cueHandoff.reason.other', '기타');
  return (
    <Note data-testid="chat-cue-handoff" data-reason={handoff.reason} title={t('chat.cueHandoff.hint', '직원에게만 보여요. 고객에게는 아무것도 보내지 않았어요.')}>
      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M15 10l5 5-5 5" /><path d="M4 4v7a4 4 0 0 0 4 4h12" />
      </svg>
      <span>{t('chat.cueHandoff.label', { reason, defaultValue: 'Cue 가 답하지 않고 넘김 — {{reason}}' })}</span>
    </Note>
  );
};

// RemovedAttachNote 와 같은 결의 직원 전용 자리표시(점선 칩) — 색만 Cue 주황 계열로 구분.
const Note = styled.div`
  display: inline-flex; align-items: center; gap: 6px; margin-top: 6px; max-width: 100%;
  padding: 6px 10px; border: 1px dashed #FDBA74; border-radius: 8px;
  color: #9A3412; font-size: 0.75rem; background: #FFF7ED;
  span { overflow-wrap: anywhere; }
`;

export default CueHandoffNote;
