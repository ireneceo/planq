// MailSummaryBox — 메일 스레드 하나의 Cue 요약. **목록 펼침과 우측 패널이 같이 쓴다** (2026-12-29)
//
// Irene: *"메일내용을 요약해서 볼 수 있게 해야 하는데 … 요약보기 버튼이라도 두던지.
//          메일 제목이랑 어설픈 상단 문구만 좀 보고 아무것도 활용할 수 없었어."*
//   저장된 요약이 있으면 바로 보이고, 없으면 [Cue 요약] 을 눌러 만든다. **열기만 해서는 Cue 를 쓰지 않는다.**
//   요약은 Q mail 과 한 벌(email_threads.ai_summary)이라 어느 쪽에서 만들었든 양쪽에 보인다.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import AiAssistButton from '../Common/AiAssistButton';
import { useTimeFormat } from '../../hooks/useTimeFormat';
import { onSocket } from '../../services/socket';
import { getThreadSummary, makeThreadSummary, type ThreadSummaryView } from '../../services/sale';

interface Props { businessId: number; threadId: number }

const MailSummaryBox: React.FC<Props> = ({ businessId, threadId }) => {
  const { t } = useTranslation('qsale');
  const { formatDateTime } = useTimeFormat();
  const [view, setView] = useState<ThreadSummaryView | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  // 지금 보는 스레드 — 늦게 온 앞 스레드의 응답이 이 자리에 그려지지 않게
  const keyRef = useRef('');
  const key = `${businessId}:${threadId}`;
  keyRef.current = key;

  const load = useCallback(async () => {
    try {
      const v = await getThreadSummary(businessId, threadId);
      if (keyRef.current === key) { setView(v); setLoadFailed(false); }
    } catch { if (keyRef.current === key) setLoadFailed(true); }
  }, [businessId, threadId, key]);

  useEffect(() => {
    setView(null); setMsg(null); setBusy(false); setLoadFailed(false);
    void load();
  }, [load]);

  // 새 메일이 오거나 Q mail 에서 요약하면 따라간다 — 신호에 스레드가 적혀 있으면 이 스레드 것만
  useEffect(() => {
    let timer: number | null = null;
    const hit = (p?: { thread_id?: number }) => {
      if (p?.thread_id && Number(p.thread_id) !== threadId) return;
      if (timer) return;
      timer = window.setTimeout(() => { timer = null; void load(); }, 250);
    };
    const offs = ['mail:new', 'mail:updated'].map((ev) => onSocket(ev, hit));
    return () => { if (timer) window.clearTimeout(timer); offs.forEach((off) => off()); };
  }, [load, threadId]);

  const make = async () => {
    if (busy) return;
    setBusy(true); setMsg(null);
    try {
      const v = await makeThreadSummary(businessId, threadId);
      if (keyRef.current === key) { setView(v); setLoadFailed(false); }
    } catch (e) {
      if (keyRef.current !== key) return;
      const m = (e as Error).message;
      setMsg((m === 'cue_usage_limit_exceeded' ? t('summary.usageLimit')
        : m === 'ai_unavailable' ? t('summary.unavailable') : t('mailSummary.failed')) as string);
    } finally { if (keyRef.current === key) setBusy(false); }
  };

  const has = !!view?.has_summary;
  const canMake = !!view && (!has || view.stale);
  return (
    <Box data-testid="mail-summary-box" data-state={!view ? (loadFailed ? 'error' : 'loading') : has ? (view.stale ? 'stale' : 'ready') : 'none'}>
      <Head>
        <Title>{t('mailSummary.title') as string}</Title>
        {has && view?.at && <Dim>{t('summary.asOf', { date: formatDateTime(view.at) }) as string}</Dim>}
        {canMake && (
          <Right>
            <AiAssistButton testId="mail-summary-make" onClick={() => { void make(); }} loading={busy}
              cueAction="thread_summary" cueUnit="saved"
              label={(busy ? t('summary.refreshing') : has ? t('mailSummary.remake') : t('summary.refresh')) as string} />
          </Right>
        )}
      </Head>
      {!view && <Dim>{(loadFailed ? t('error.loadFailed') : t('timeline.loading')) as string}</Dim>}
      {view && !has && !msg && <Dim>{t('mailSummary.empty') as string}</Dim>}
      {has && view?.stale && <Stale>{t('mailSummary.stale') as string}</Stale>}
      {has && !!view?.summary.length && (
        <Lines data-testid="mail-summary-lines">{view.summary.map((l, i) => <li key={i}>{l}</li>)}</Lines>
      )}
      {has && !!view?.suggestions.length && (
        <Todo data-testid="mail-summary-todo">
          <TodoLabel>{t('mailSummary.todo') as string}</TodoLabel>
          {view.suggestions.map((l, i) => <div key={i}>{l}</div>)}
        </Todo>
      )}
      {msg && <Err role="alert">{msg}</Err>}
    </Box>
  );
};

export default MailSummaryBox;

const Box = styled.section`
  display: flex; flex-direction: column; gap: 8px; padding: 12px; box-sizing: border-box; width: 100%;
  background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 10px;
`;
const Head = styled.div`display: flex; align-items: center; gap: 8px; flex-wrap: wrap;`;
const Title = styled.div`font-size: 0.8125rem; font-weight: 700; color: #334155;`;
const Right = styled.div`margin-left: auto;`;
const Dim = styled.div`font-size: 0.75rem; line-height: 1.5; color: #64748B;`;
const Stale = styled.div`font-size: 0.75rem; line-height: 1.5; color: #B45309;`;
const Lines = styled.ul`
  margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 4px;
  font-size: 0.8125rem; line-height: 1.6; color: #0F172A; overflow-wrap: anywhere;
`;
const Todo = styled.div`
  padding: 8px 10px; border-radius: 8px; background: #F0FDFA;
  font-size: 0.8125rem; line-height: 1.6; color: #0F172A; overflow-wrap: anywhere;
`;
const TodoLabel = styled.div`font-size: 0.75rem; font-weight: 700; color: #0F766E;`;
const Err = styled.div`font-size: 0.75rem; line-height: 1.5; color: #B91C1C;`;
