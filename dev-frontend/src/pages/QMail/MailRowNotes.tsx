// Q mail 목록 위 안내 한 줄 두 가지 — MailPage.tsx 에서 떼어 냈다(god-file 래칫).
//   ① 학습 안내(MailLearnBar) — 손으로 옮긴 결과 · **문턱에 닿으면 묻는다** · 학습됨 · 되돌림.
//   ② 업무 등록 안내(useMailRowTask) — 목록 행에서 바로 «업무로» 등록한 결과.
//
// ★ 2026-12-08 (Irene: 자동메일을 두 번 «답변 필요로» 올렸더니 묻지도 않고 그 주소 메일 652건이 답변 필요로 쏟아졌다 —
//   *"이런 짓은 하기 전에 자동으로 적용한다고 물어봐야지"*) — 서버는 문턱(2회)에 닿아도 규칙을 만들지 않고 `ready` 만 준다.
//   이 줄이 «앞으로도 그렇게 할까요? 이미 받은 N건도 옮겨집니다» 를 묻고, [앞으로도 그렇게] 를 눌러야 learn-confirm 이 규칙을 만든다.
//   아무것도 안 누르면(닫기·이번만) 아무 규칙도 생기지 않는다 — 묻지 않은 쪽이 안전한 쪽이다.
// ★ 같은 날 Irene: *"메일에서 추가확인할 업무로 리스트에서 바로 업무등록하면 좋겠어. 체크하는 것도 나중에 할 업무인데."*
//   등록은 기존 업무 등록 문(POST /api/tasks/ai-create/confirm + context.email_thread_id — 메일 작업대 «한 줄 업무 등록» 과 같은 문)을 쓴다.
//   담당 = 나 · 제목 = «메일 확인: 제목». 마감·담당 변경은 열어서 고친다.
import React, { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiFetch, useAuth } from '../../contexts/AuthContext';
import { goMainOr } from '../../components/Common/PopoutBridge';
import { tabStore } from '../../stores/tabStore';
import { confirmMailLearn, deleteMailRule, type MailMarkLearning } from '../../services/mail';
import { LearnBar, LearnText, LearnLink, LearnClose } from './MailPage.styles';

export type LearnNote = MailMarkLearning & { undone?: boolean; thread_id?: number; declined?: boolean };

const whereKey = (v: MailMarkLearning['verdict']) =>
  v === 'always_reply' ? 'learnBar.whereReply' : v === 'review' ? 'learnBar.whereReview' : v === 'spam' ? 'learnBar.whereSpam' : 'learnBar.whereNoReply';

interface LearnProps {
  businessId: number | null;
  note: LearnNote | null;
  setNote: (n: LearnNote | null) => void;
  onApplied: () => void;
  onSettings: () => void;
}

export function MailLearnBar({ businessId, note, setNote, onApplied, onSettings }: LearnProps) {
  const { t } = useTranslation('qmail');
  const [busy, setBusy] = useState(false);
  const accept = useCallback(async () => {
    if (!businessId || !note?.thread_id || busy) return;
    setBusy(true);
    try {
      const d = await confirmMailLearn(businessId, note.thread_id, note.verdict);
      // 답변 불필요 학습은 결과에 진행 수를 싣지 않는다 — 줄이 사라지지 않게 앞의 수를 유지한다
      setNote({ ...d, progress: Math.max(d.progress || 0, note.progress), thread_id: note.thread_id });
      if (d.learned) onApplied();
    } catch { /* 줄은 그대로 — 다시 누를 수 있다 */ }
    finally { setBusy(false); }
  }, [businessId, note, busy, setNote, onApplied]);
  const undo = useCallback(async () => {
    if (!businessId || !note?.rule_id) return;
    try {
      await deleteMailRule(businessId, note.rule_id);
      setNote({ ...note, undone: true });
      onApplied();
    } catch { /* 설정에서 지울 수 있다 — 줄은 그대로 둔다 */ }
  }, [businessId, note, setNote, onApplied]);

  if (!note || !(note.progress > 0)) return null;
  const where = t(whereKey(note.verdict)) as string;
  const asking = !!note.ready && !note.learned && !note.undone && !note.declined;
  let text: string;
  if (note.undone) text = t('learnBar.undone', { email: note.email, defaultValue: '«{{email}}» 학습을 되돌렸어요.' }) as string;
  else if (note.declined) text = t('learnBar.declined', { email: note.email, defaultValue: '«{{email}}» 는 이번만 옮겼어요. 규칙은 만들지 않았어요.' }) as string;
  else if (note.learned) text = t('learnBar.learned', { email: note.email, where, defaultValue: '앞으로 «{{email}}» 메일은 «{{where}}» 에 둡니다.' }) as string;
  else if (asking && note.verdict === 'spam') text = t('learnBar.askSpam', { email: note.email, defaultValue: '«{{email}}» 에서 온 메일을 두 번 스팸 처리했어요. 앞으로 이 도메인 메일을 늘 스팸함에 둘까요?' }) as string;
  else if (asking && !note.would_move) text = t('learnBar.askNoMove', { email: note.email, where, defaultValue: '«{{email}}» 메일을 두 번 같은 곳으로 옮겼어요. 앞으로 이 주소 메일을 늘 «{{where}}» 에 둘까요?' }) as string;
  else if (asking) text = t('learnBar.ask', { email: note.email, where, n: note.would_move || 0, defaultValue: '«{{email}}» 메일을 두 번 같은 곳으로 옮겼어요. 앞으로 이 주소 메일을 늘 «{{where}}» 에 둘까요? 이미 받은 {{n}}건도 같이 옮겨집니다.' }) as string;
  else text = t('learnBar.progress', { email: note.email, where, defaultValue: '«{{email}}» 을(를) 한 번 더 같은 곳으로 옮기면, 앞으로도 «{{where}}» 에 둘지 물어볼게요.' }) as string;

  return (
    <LearnBar role="status" data-testid="mail-learn-bar">
      <LearnText>{text}</LearnText>
      {asking && (
        <>
          <LearnLink type="button" data-testid="mail-learn-accept" disabled={busy} onClick={() => { void accept(); }}>
            {t('learnBar.accept', { defaultValue: '앞으로도 그렇게' }) as string}
          </LearnLink>
          <LearnLink type="button" data-testid="mail-learn-decline" onClick={() => setNote({ ...note, declined: true })}>
            {t('learnBar.decline', { defaultValue: '이번만' }) as string}
          </LearnLink>
        </>
      )}
      {note.learned && !note.undone && (
        <>
          <LearnLink type="button" onClick={onSettings}>{t('learnBar.settings', { defaultValue: '설정에서 보기' }) as string}</LearnLink>
          <LearnLink type="button" data-testid="mail-learn-undo" onClick={() => { void undo(); }}>{t('learnBar.undo', { defaultValue: '되돌리기' }) as string}</LearnLink>
        </>
      )}
      <LearnClose type="button" aria-label={t('learnBar.close', { defaultValue: '닫기' }) as string} onClick={() => setNote(null)}>×</LearnClose>
    </LearnBar>
  );
}

/** 목록 행에서 바로 업무 등록 — 등록 함수 + 결과 안내 줄. */
export function useMailRowTask(businessId: number | null) {
  const { t } = useTranslation('qmail');
  const { user } = useAuth();
  const [busyId, setBusyId] = useState<number | null>(null);
  const [done, setDone] = useState<{ threadId: number; taskId: number; title: string } | null>(null);
  const [failed, setFailed] = useState(false);

  const createTask = useCallback(async (e: React.MouseEvent, threadId: number, subject: string | null) => {
    e.stopPropagation();
    if (!businessId || busyId) return;
    setBusyId(threadId);
    setFailed(false);
    const title = t('rowTask.title', { subject: (subject || '').trim() || (t('rowTask.noSubject', { defaultValue: '(제목 없음)' }) as string), defaultValue: '메일 확인: {{subject}}' }) as string;
    try {
      const r = await apiFetch('/api/tasks/ai-create/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          business_id: businessId,
          candidates: [{ title: title.slice(0, 300), assignee_user_id: user?.id || null, selected: true }],
          context: { email_thread_id: threadId },
        }),
      });
      const j = await r.json().catch(() => null);
      const created = j?.data?.created?.[0];
      if (!r.ok || !j?.success || !created?.id) throw new Error('task_create_failed');
      setDone({ threadId, taskId: created.id, title });
    } catch { setFailed(true); }
    finally { setBusyId(null); }
  }, [businessId, busyId, user?.id, t]);

  const bar = (done || failed) ? (
    <LearnBar role="status" data-testid="mail-row-task-note">
      <LearnText>
        {failed
          ? t('rowTask.failed', { defaultValue: '업무를 등록하지 못했어요. 다시 눌러 주세요.' }) as string
          : t('rowTask.done', { title: done?.title, defaultValue: '«{{title}}» 업무로 등록했어요. 마감·담당은 열어서 바꿀 수 있어요.' }) as string}
      </LearnText>
      {done && !failed && (
        <LearnLink type="button" data-testid="mail-row-task-open"
          onClick={() => goMainOr(`/tasks?task=${done.taskId}`, (x) => tabStore.openInNewTab(x))}>
          {t('rowTask.open', { defaultValue: '업무 열기' }) as string}
        </LearnLink>
      )}
      <LearnClose type="button" aria-label={t('learnBar.close', { defaultValue: '닫기' }) as string} onClick={() => { setDone(null); setFailed(false); }}>×</LearnClose>
    </LearnBar>
  ) : null;

  return { createTask, busyId, bar };
}
