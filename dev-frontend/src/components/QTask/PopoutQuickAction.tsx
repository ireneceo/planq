// 팝아웃 행의 **퀵액션** (요청 확인 / 완료 체크 / 되돌리기 / 확인요청 보내기 / 확인 중)
//   TaskPopoutView 에서 뺐다 — 그 파일이 god-file 선(800줄)을 넘었고, 이 조각은 그 자체로 완결이다.
//   동작·문구·주석은 옮기기 전과 같다(행동 무변경 리팩터).
import React from 'react';
import { useTranslation } from 'react-i18next';
import type { QuickAction } from './popoutQuickAction';
import { Slot, Spin, CheckBtn, CheckIcon, SubmitBtn, SendIcon, WaitDot, AckBtn, AckIcon } from './TaskPopoutView.styles';

interface Props {
  taskId: number;
  qa: QuickAction;
  busy: boolean;
  /** 워크플로 액션 실행 — **이름만** 넘긴다(경로 조립은 호출부).
   *  여기 '/complete' 같은 문자열을 두면 SPA 라우트 링크 검사기가 죽은 링크로 읽는다. */
  onAction: (taskId: number, action: 'complete' | 'revert-status' | 'ack') => void;
  /** 확인요청 — 누르면 바로 보낸다(useRowSubmit · 고객 컨펌자면 확인창). DECISIONS D74. */
  onSubmit: (taskId: number) => void;
}

const PopoutQuickAction: React.FC<Props> = ({ taskId, qa, busy, onAction, onSubmit }) => {
  const { t } = useTranslation('qtask');
    // 체크/해제는 낙관적으로 이미 뒤집혀 있다 — 스피너로 덮으면 **즉시 반영을 도로 감춘다**.
    //   나머지(제출 등)는 서버 판정을 기다려야 하므로 종전대로 스피너를 보인다.
    if (busy && qa !== 'complete' && qa !== 'uncheck') return <Slot aria-hidden="true"><Spin /></Slot>;
    // 중복 제출 가드 (UI_DESIGN_GUIDE §1.8) — 처리 중엔 다른 행의 퀵액션도 잠근다.
    // 이 행만 잠근다. 옛 전역 잠금은 한 행을 누르면 목록 전체가 굳어 버렸고,
    //   그것이 느리다는 체감의 절반이었다.
    const locked = busy;
    switch (qa) {
      case 'complete':
        return (
          <CheckBtn
            type="button" role="checkbox" aria-checked={false} disabled={locked}
            data-testid="task-popout-check"
            aria-label={t('popout.act.complete', '완료 처리')}
            title={t('popout.act.complete', '완료 처리')}
            onClick={() => onAction(taskId, 'complete')}
          />
        );
      case 'uncheck':
        return (
          <CheckBtn
            type="button" role="checkbox" aria-checked $checked disabled={locked}
            data-testid="task-popout-uncheck"
            aria-label={t('popout.act.uncheck', '완료 되돌리기')}
            title={t('popout.act.uncheck', '완료 되돌리기')}
            onClick={() => onAction(taskId, 'revert-status')}
          ><CheckIcon /></CheckBtn>
        );
      case 'checked_locked':
        return (
          <CheckBtn
            as="span" $checked $locked role="img"
            data-testid="task-popout-check-locked"
            aria-label={t('popout.act.locked', '컨펌으로 완료됨')}
            title={t('popout.act.lockedTip', '컨펌으로 완료됨 — 되돌리기는 상세에서')}
          ><CheckIcon /></CheckBtn>
        );
      case 'ack':
        // 받은 요청 «확인했어요» — 한 번에 처리(되돌릴 것이 없고 요청자에게 앱 알림만 간다 · 설계 §1).
        return (
          <AckBtn
            type="button" disabled={locked}
            data-testid="task-row-ack"
            aria-label={t('rowAck.label', '요청 확인 — 눌러서 확인했다고 알리기')}
            title={t('rowAck.label', '요청 확인 — 눌러서 확인했다고 알리기')}
            onClick={() => onAction(taskId, 'ack')}
          ><AckIcon /></AckBtn>
        );
      case 'submit':
        // ★ 2026-12-19 — 상세를 열지 않고 보낸다(Irene «우측패널을 매번 안눌러도»). 2026-12-22 — 확인창 없이 바로(D74).
        //   옛 #280 «패널 열고 보내면» 의 걱정은 «팝아웃에만 있는 기능» 이었다 → 메인 표·폰 행에도 같은 아이콘.
        return (
          <SubmitBtn
            type="button" disabled={locked}
            data-testid="task-popout-submit-review"
            aria-label={t('rowSubmit.iconLabel', '다 했어요 — 누르면 바로 확인 요청이 갑니다')}
            title={t('rowSubmit.iconLabel', '다 했어요 — 누르면 바로 확인 요청이 갑니다')}
            onClick={() => onSubmit(taskId)}
          ><SendIcon /></SubmitBtn>
        );
      case 'reviewing':
        return (
          <Slot
            role="img"
            data-testid="task-popout-reviewing"
            aria-label={t('popout.act.reviewing', '확인 중')}
            title={t('popout.act.reviewingTip', '확인 중 — 컨펌자 응답을 기다리는 중입니다')}
          ><WaitDot /></Slot>
        );
      default:
        return <Slot aria-hidden="true" />;
    }
};

export default PopoutQuickAction;
