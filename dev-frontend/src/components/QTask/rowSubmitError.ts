// 행에서 보낸 확인요청이 거절됐을 때의 글 — 바로 보내기(useRowSubmit)와 고객 컨펌자 확인창(SubmitReviewDialog)이 같이 쓴다.
import type { TFunction } from 'i18next';

export function rowSubmitErrText(t: TFunction, message?: unknown): string {
  // 서버는 오류 코드를 message 로 보낸다(뒤에 설명이 붙을 수 있다)
  const code = String(message || '').split(' ')[0];
  const map: Record<string, string> = {
    only_assignee: t('popout.act.errOnlyAssignee', '담당자만 처리할 수 있습니다'),
    task_closed: t('popout.act.errClosed', '이미 종료된 업무입니다'),
    task_on_hold: t('popout.act.errOnHold', '보류 중인 업무입니다'),
    no_reviewers_add_first: t('popout.act.errNoReviewers', '컨펌자를 먼저 지정하세요'),
  };
  return map[code] || t('popout.act.errGeneric', '처리하지 못했습니다');
}
