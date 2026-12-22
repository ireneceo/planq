// 고객이 컨펌자인 업무를 목록에서 보낼 때의 확인창 — 받는 사람(고객이면 주소)을 보여 주고 [보내기] 로 확정한다.
//   우리 팀끼리면 이 창 없이 바로 보낸다(useRowSubmit · 2026-12-22 D74). 고객 알림은 밖으로 나가므로 확인을 받는다(D4).
//   남길 말 칸은 없다 — 쓰고 싶은 사람은 업무를 열어 쓴다. 본문도 싣지 않는다(서버에 저장된 결과물이 정답).
import React, { useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { Modal, ModalButton } from '../UI/Modal';
import { apiFetch } from '../../contexts/AuthContext';
import { displayName } from '../../utils/displayName';
import { rowSubmitErrText } from './rowSubmitError';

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

  const send = async () => {
    if (busy) return;
    setBusy(true); setErr(null);
    try {
      const r = await apiFetch(`/api/tasks/${taskId}/submit-review`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      if (!r.ok) {
        const j = await r.json().catch(() => ({}));
        setErr(rowSubmitErrText(t, j?.message));
        return;
      }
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
const ErrLine = styled.div`font-size:0.75rem;color:#DC2626;`;
