// 질문 카드의 번역 한 줄(답·고친 질문) — 보이는데 번역이 없으면 **스스로** 부른다 (2026-12-27).
//   옛 코드는 글이 생기는 길마다 번역을 따로 불렀다. 저장된 답을 다시 여는 길 · 저장된 «고친 질문» 이 빠져
//   «번역 중...» 이 영영 남았고, 부른 길에서도 실패를 삼켜 똑같이 멈췄다. 부르는 곳을 보여 주는 곳 하나로 모은다.
//   서버는 AI 실패를 빈 글로 돌려준다 — 빈 글도 실패로 말하고 [다시 번역] 을 준다.
import React, { useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { translateAnswer } from '../../services/qnote';
import { withTimeout, MANUAL_TRANSLATE_TIMEOUT_MS } from './manualQuestionTimeout';

interface Props {
  sessionId: number | null | undefined;
  /** 번역할 글 — 바뀌면 다시 부른다 */
  text: string;
  translation?: string;
  /** 이 세션이 번역을 쓰는가(translateOn). 꺼져 있으면 부르지도, 기다리는 표시도 하지 않는다(#241) */
  enabled: boolean;
  /** 받은 번역 — text 는 번역한 원문(그사이 글이 바뀌었으면 부모가 버린다) */
  onTranslated: (text: string, translation: string) => void;
  /** 자리마다 글자 모양이 다르다(답 / 질문) */
  as: React.ElementType;
}

const CardTranslation: React.FC<Props> = ({ sessionId, text, translation, enabled, onTranslated, as: Line }) => {
  const { t } = useTranslation('qnote');
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const onTranslatedRef = useRef(onTranslated);
  onTranslatedRef.current = onTranslated;
  const wanted = enabled && !!sessionId && !!text.trim() && !translation;

  useEffect(() => {
    if (!wanted || !sessionId) return;
    let alive = true;
    setFailed(false);
    withTimeout(MANUAL_TRANSLATE_TIMEOUT_MS, (signal) => translateAnswer(sessionId, text, undefined, signal))
      .then((res) => {
        // 접은 사이 도착한 번역도 버리지 않는다 — 다시 펼칠 때 또 부르지 않게
        if (res.translation) onTranslatedRef.current(text, res.translation);
        else if (alive) setFailed(true);
      })
      .catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [wanted, sessionId, text, attempt]);

  if (translation) return <Line data-testid="qnote-card-translation">{translation}</Line>;
  if (!wanted) return null;
  if (failed) {
    return (
      <Line data-testid="qnote-card-translation-failed">
        <FailedRow>
          <span role="status">{t('page.translateFailed')}</span>
          <RetryBtn type="button" onClick={() => setAttempt((n) => n + 1)}>{t('page.translationGap.retry')}</RetryBtn>
        </FailedRow>
      </Line>
    );
  }
  return <Line data-testid="qnote-card-translation-pending"><Pending>{t('page.question.translating')}</Pending></Line>;
};

export default CardTranslation;

const Pending = styled.span`
  font-style: italic;
  color: #94a3b8;
`;
const FailedRow = styled.span`
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  color: #94a3b8;
`;
const RetryBtn = styled.button`
  padding: 4px 10px;
  font-size: 0.75rem;
  font-weight: 600;
  color: #334155;
  background: #ffffff;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  cursor: pointer;
  &:hover { background: #f8fafc; }
`;
