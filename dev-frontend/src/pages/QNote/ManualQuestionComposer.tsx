// Q note 녹음·노트 화면 아래 «직접 질문» 입력줄.
//
// 2026-12-08 Irene «녹음하면서 노트에 입력하다가 자꾸 멈춰 … 그냥 안되기만 하니까 괴로워» —
//   ① 입력 글자를 QNotePage 최상위 state 로 들고 있어 **글자 하나 칠 때마다 화면 전체가 다시 그려졌다** → 글자를 이 칸 안에 둔다.
//   ② 질문을 보내면 입력칸이 «처리 중» 으로 잠겨 번역·답 찾기가 끝날 때까지(시간 제한 없음) 아무것도 못 쳤다
//      → 입력칸은 잠그지 않는다. 단추만 보내는 동안 잠깐 비활성(중복 제출 가드). 답은 카드가 따로 기다린다.
// 녹음 화면·끝난 노트 화면 두 곳이 같은 컴포넌트를 쓴다(옛 복사본 두 벌).
import React, { useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import CueStar from '../../components/Common/CueStar';
import { isEnterAction } from '../../utils/imeKey';
import { SegmentedToggle, SegmentedBtn } from '../../components/Common/segmentedToggle';

/** say = «말할 답»(대신 답해 준다 — find-answer) · ask = «노트에게 묻기»(노트에서 찾아 근거와 함께 — note_asks). 둘 다 이 노트 전체를 본다. 2026-12-24 Fable */
export type ComposerMode = 'say' | 'ask';

interface Props {
  /** 받아들였으면 true — 그때만 칸을 비운다 */
  onSubmit: (text: string) => boolean;
  busy: boolean;
  /** «듣는 쪽» 노트는 «궁금한 것을 AI에게 물어보세요» — 같은 칸, 안내만 다르다(2026-12-08 Fable) */
  placeholder?: string;
  /** «말할 답» 탭 이름 바꾸기 — 듣는 쪽 노트는 «AI 설명»(말할 답이 없다 — Fable 완성 점검 8) */
  sayLabel?: string;
  /** say 단추 이름 — 듣는 쪽은 «설명 받기» */
  saySubmitLabel?: string;
  /** 주면 칸 앞에 두 모드 알약이 선다(생성자만 — NoteAskDock). 안 주면 옛 «말할 답» 한 가지 */
  mode?: ComposerMode;
  onModeChange?: (m: ComposerMode) => void;
  /** 노트 밖 궁금증은 Cue 로 — 방식(알약)이 아니라 나가는 문이다. 치던 글을 옮겨 간다(Fable 2026-12-24) */
  onCue: (text: string) => void;
}

const ManualQuestionComposer: React.FC<Props> = ({ onSubmit, busy, placeholder, mode, onModeChange, sayLabel, saySubmitLabel, onCue }) => {
  const { t } = useTranslation('qnote');
  const [value, setValue] = useState('');
  const submit = () => {
    const raw = value.trim();
    if (!raw || busy) return;
    if (onSubmit(raw)) setValue('');
  };
  return (
    <Bar data-testid="qnote-manual-question" data-mode={mode || 'say'}>
      {mode && onModeChange && (
        <ModeToggle role="tablist" aria-label={t('page.noteAsk.modeLabel', '질문 방식') as string}>
          <SegmentedBtn type="button" role="tab" aria-selected={mode === 'say'} $active={mode === 'say'}
            data-testid="qnote-mode-say" onClick={() => onModeChange('say')}>
            {sayLabel || t('page.noteAsk.modeSay', '말할 답')}
          </SegmentedBtn>
          <SegmentedBtn type="button" role="tab" aria-selected={mode === 'ask'} $active={mode === 'ask'}
            data-testid="qnote-mode-ask" onClick={() => onModeChange('ask')}>
            {t('page.noteAsk.modeAsk', '노트에게 묻기')}
          </SegmentedBtn>
        </ModeToggle>
      )}
      <Input
        placeholder={placeholder || t('page.manualQuestion.placeholder', '직접 질문을 입력하세요 (어떤 언어든 OK — 회의언어로 자동 번역됩니다)') as string}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          // nativeEvent.isComposing 으로 IME 조합 중 Enter 무시 (한글/일본어 입력)
          if (isEnterAction(e) && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            submit();
          }
        }}
      />
      <SubmitBtn onClick={submit} disabled={!value.trim() || busy} data-testid="qnote-manual-submit">
        {busy ? t('page.manualQuestion.submitting', '처리 중...')
          : mode === 'ask' ? t('page.noteAsk.submit', '묻기') : saySubmitLabel || t('page.manualQuestion.submit', '답변 생성')}
      </SubmitBtn>
      <CueBtn type="button" onClick={() => { onCue(value.trim()); setValue(''); }} data-testid="qnote-ask-cue"
        title={t('page.noteAsk.cueTitle', '노트 밖의 것까지 Cue 에게 묻기') as string} aria-label={t('page.noteAsk.askCue', 'Cue 에게 묻기') as string}>
        <CueStar size={16} />
        <span>Cue</span>
      </CueBtn>
    </Bar>
  );
};

export default ManualQuestionComposer;

// 폰은 아이콘만(44px) — 글자까지 넣으면 입력칸이 줄어든다
const CueBtn = styled.button`
  display: inline-flex; align-items: center; justify-content: center; gap: 5px;
  padding: 8px 12px; font-size: 0.8125rem; font-weight: 600; font-family: inherit;
  color: #0f766e; background: #ffffff; border: 1px solid #99f6e4; border-radius: 6px; cursor: pointer; white-space: nowrap;
  &:hover { background: #f0fdfa; }
  @media (max-width: 640px) { width: 44px; min-height: 44px; padding: 0; & > span { display: none; } }
  @container qnask (max-width: 700px) { width: 44px; padding: 0; & > span { display: none; } }
`;

const Bar = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: stretch;
  margin: 0 32px 16px;
  /* 하단 고정 UI 는 자신이 안전영역을 존중한다(앱 셸이 대신 비켜주지 않는다 — MainLayout 주석). */
  @media (max-width: 1024px) { margin: 0 16px calc(16px + var(--pq-safe-bottom, 0px)); }
  /* 데스크탑 우하단 대화 버튼(FAB)이 오른쪽 끝 단추를 덮었다(2026-12-08 실측 1440 — 누르면 FAB 메뉴가 열림). 그 자리만큼 비운다 */
  @media (min-width: 1025px) { margin-right: var(--pq-fab-clearance, 88px); }
  padding: 10px 12px;
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  box-shadow: 0 2px 8px rgba(15, 23, 42, 0.04);
`;

// 폰(≤640)은 알약을 입력칸 윗줄에 전체 폭으로, 그 아래 입력·단추 한 줄(Fable).
//   컴퓨터에서도 옆 칸(목록·준비)이 열려 **이 줄이** 좁으면 같다 — 입력칸이 33px 로 눌려 «이 노트(» 만 보였다(2026-12-25).
const ModeToggle = styled(SegmentedToggle)`
  align-self: center;
  @media (max-width: 640px) {
    flex-basis: 100%;
    & > button { flex: 1; }
  }
  @container qnask (max-width: 700px) {
    flex-basis: 100%;
    & > button { flex: 1; }
  }
`;

const Input = styled.input`
  flex: 1;
  min-width: 0;
  border: none;
  outline: none;
  font-size: 0.8125rem;
  padding: 8px 10px;
  color: #0f172a;
  background: transparent;
  &::placeholder { color: #94a3b8; }
  &:disabled { opacity: 0.6; }
`;

const SubmitBtn = styled.button`
  padding: 8px 16px;
  font-size: 0.8125rem;
  font-weight: 600;
  color: #ffffff;
  background: #F43F5E;
  border: none;
  border-radius: 6px;
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.15s ease;
  &:hover:not(:disabled) { background: #E11D48; }
  &:disabled {
    background: #cbd5e1;
    cursor: not-allowed;
  }
`;
