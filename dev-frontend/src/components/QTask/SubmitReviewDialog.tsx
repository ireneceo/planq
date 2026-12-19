// 목록 행에서 «확인 요청 보내기» — 작은 확인창 (2026-12-19, Irene «우측패널을 매번 안눌러도 처리되게» · Fable 설계
//   docs/TASK_ROW_QUICK_REVIEW_DESIGN.md §2). 운영 #280(«패널 열고 보내면»)을 알고 바꾼 것 — DECISIONS D63.
//   ★ 한 번 클릭에 바로 보내지 않는다 — 보내면 컨펌자에게 알림이 가고, 받아 둔 승인이 초기화되며, 고객 컨펌자면 밖으로 나간다.
//     그래서 «누구에게 가는지»(이름·고객이면 주소)를 보여 주고 [보내기] 로 확정한다.
//   본문(body)은 싣지 않는다 — 목록에서는 편집기가 열려 있지 않으니 서버에 저장된 결과물이 정답이다.
//     같은 업무의 상세가 열려 있으면 호출부가 이 창 대신 상세의 보내기로 넘긴다(입력 중인 글이 빠지지 않게).
//   «남길 말» 은 상세의 확인요청 칸과 **같은 초안**(task-submit-note)을 쓴다 — 어느 쪽에서 쓰다 말아도 이어진다.
import React, { useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { Modal, ModalButton } from '../UI/Modal';
import { apiFetch, useAuth } from '../../contexts/AuthContext';
import { useDraftText, useDraftKey } from '../../hooks/useDraftText';
import { displayName } from '../../utils/displayName';

interface ReviewerRow { user_id: number; is_client?: boolean; user?: { id: number; name?: string | null; display_name?: string | null; email?: string | null } | null }

interface Props {
  taskId: number | null;
  taskTitle?: string;
  /** 다시 보내기(수정요청 뒤)인가 — 버튼·제목 글만 바꾼다 */
  resubmit?: boolean;
  onClose: () => void;
  /** 보내기 성공 뒤(목록 다시 읽기 등) */
  onSent: (taskId: number) => void;
}

const SubmitReviewDialog: React.FC<Props> = ({ taskId, taskTitle, resubmit = false, onClose, onSent }) => {
  const { t, i18n } = useTranslation('qtask');
  const { user } = useAuth();
  const bizId = user?.business_id ? Number(user.business_id) : null;
  const draft = useDraftText(useDraftKey('task-submit-note', taskId, bizId));
  const [reviewers, setReviewers] = useState<ReviewerRow[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    setReviewers(null); setErr(null);
    if (!taskId) return;
    let alive = true;
    (async () => {
      try {
        const r = await apiFetch(`/api/tasks/${taskId}/workflow`);
        const j = await r.json().catch(() => ({}));
        if (alive) setReviewers(r.ok && Array.isArray(j?.data?.reviewers) ? j.data.reviewers : []);
      } catch { if (alive) setReviewers([]); }
    })();
    return () => { alive = false; };
  }, [taskId]);

  if (!taskId) return null;

  const errText = (code: string) => {
    const map: Record<string, string> = {
      only_assignee: t('popout.act.errOnlyAssignee', '담당자만 처리할 수 있습니다'),
      task_closed: t('popout.act.errClosed', '이미 종료된 업무입니다'),
      task_on_hold: t('popout.act.errOnHold', '보류 중인 업무입니다'),
      no_reviewers_add_first: t('popout.act.errNoReviewers', '컨펌자를 먼저 지정하세요'),
    };
    return map[code] || t('popout.act.errGeneric', '처리하지 못했습니다');
  };

  const send = async () => {
    if (busy) return;
    setBusy(true); setErr(null);
    try {
      const note = draft.text.trim();
      const r = await apiFetch(`/api/tasks/${taskId}/submit-review`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(note ? { note } : {}),
      });
      if (!r.ok) {
        const j = await r.json().catch(() => ({}));
        setErr(errText(String(j?.message || '').split(' ')[0]));
        return;
      }
      draft.clear();
      try { window.dispatchEvent(new CustomEvent('inbox:refresh')); } catch { /* noop */ }
      onSent(taskId);
      onClose();
    } catch {
      setErr(t('popout.act.errNetwork', '연결에 실패했습니다'));
    } finally { setBusy(false); }
  };

  const noReviewers = reviewers !== null && reviewers.length === 0;
  const footer = (
    <>
      <ModalButton variant="secondary" onClick={onClose} disabled={busy}>{t('rowSubmit.cancel', '취소')}</ModalButton>
      <ModalButton variant="primary" onClick={send} disabled={busy || reviewers === null || noReviewers}
        data-testid="task-row-submit-confirm">
        {busy ? '…' : t('rowSubmit.send', '보내기')}
      </ModalButton>
    </>
  );

  return (
    <Modal isOpen onClose={onClose} size="small" footer={footer}
      title={resubmit ? t('rowSubmit.titleResubmit', '다시 확인 요청 보내기') : t('rowSubmit.title', '확인 요청 보내기')}>
      <Wrap data-testid="task-row-submit-dialog">
        {taskTitle && <TaskName title={taskTitle}>{taskTitle}</TaskName>}
        <Label>{t('rowSubmit.to', '받는 컨펌자')}</Label>
        {reviewers === null
          ? <Muted>{t('rowSubmit.loading', '불러오는 중…')}</Muted>
          : noReviewers
            ? <ErrLine role="alert">{t('popout.act.errNoReviewers', '컨펌자를 먼저 지정하세요')}</ErrLine>
            : (
              <People data-testid="task-row-submit-reviewers">
                {reviewers.map((rv) => {
                  const name = rv.user ? displayName(rv.user, i18n.language) : `#${rv.user_id}`;
                  return (
                    <li key={rv.user_id}>
                      {name}
                      {rv.is_client && (
                        <ClientTag>{rv.user?.email
                          ? t('rowSubmit.clientWithMail', '고객 · {{email}}', { email: rv.user.email })
                          : t('rowSubmit.client', '고객')}</ClientTag>
                      )}
                    </li>
                  );
                })}
              </People>
            )}
        <Hint>{t('rowSubmit.hint', '보내면 컨펌자에게 알림이 가고, 이미 받은 승인은 처음부터 다시 받습니다.')}</Hint>
        <Label htmlFor="task-row-submit-note">{t('rowSubmit.noteLabel', '남길 말 (선택)')}</Label>
        <Note id="task-row-submit-note" data-testid="task-row-submit-note" maxLength={2000}
          placeholder={t('detail.actions.submitNotePlaceholder', '컨펌자에게 남길 말이 있나요? (선택 — 댓글로도 남습니다)') as string}
          {...draft.bind} />
        {err && <ErrLine role="alert">{err}</ErrLine>}
      </Wrap>
    </Modal>
  );
};

export default SubmitReviewDialog;

const Wrap = styled.div`display:flex;flex-direction:column;gap:8px;padding:4px 0;`;
const TaskName = styled.div`font-size:0.875rem;font-weight:600;color:#0F172A;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;`;
const Label = styled.label`font-size:0.75rem;font-weight:600;color:#475569;margin-top:4px;`;
const People = styled.ul`margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:4px;font-size:0.875rem;color:#0F172A;
  li{display:flex;align-items:center;gap:6px;flex-wrap:wrap;}`;
const ClientTag = styled.span`font-size:0.6875rem;color:#9A3412;background:#FFF7ED;border:1px solid #FED7AA;border-radius:4px;padding:1px 6px;word-break:break-all;`;
const Muted = styled.div`font-size:0.8125rem;color:#94A3B8;`;
const Hint = styled.div`font-size:0.75rem;color:#64748B;line-height:1.5;`;
const Note = styled.textarea`width:100%;min-height:72px;padding:8px 10px;border:1px solid #E2E8F0;border-radius:8px;font-size:0.8125rem;color:#0F172A;resize:vertical;font-family:inherit;box-sizing:border-box;&:focus{outline:none;border-color:#14B8A6;}`;
const ErrLine = styled.div`font-size:0.75rem;color:#DC2626;`;
