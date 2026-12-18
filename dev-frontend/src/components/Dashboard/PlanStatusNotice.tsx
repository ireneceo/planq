import React from 'react';
import { useTranslation } from 'react-i18next';
import ConfirmDialog from '../Common/ConfirmDialog';
import type { TodoItem } from '../../services/dashboard';

/**
 * 앱 안(네이티브)의 PlanQ 구독 항목을 눌렀을 때 뜨는 안내 (2026-12-18, Irene «모바일에서 구독상태 확인필요 클릭이 안돼»).
 *
 * App Store 3.1.1 — 앱 안에서는 구독 항목의 금액·결제 문구·플랜 화면 링크를 지운다(`services/dashboard.fetchTodo`,
 * 플랜 탭도 앱에선 숨김). 그래서 링크가 없어 눌러도 아무 일이 없었다 → 고장으로 읽힌다.
 * 여기서는 결제·웹으로 가라는 말 없이 «확인할 것이 있다 · 이 앱에서 관리하지 않는다» 만 알린다.
 */
export const isPlanStatusNotice = (it: Pick<TodoItem, 'type' | 'link'>): boolean =>
  it.type === 'planq_subscription' && !it.link;

const PlanStatusNotice: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const { t } = useTranslation('dashboard');
  return (
    <ConfirmDialog
      isOpen={open}
      onClose={onClose}
      onConfirm={onClose}
      hideCancel
      title={t('todo.planStatusNotice.title')}
      message={t('todo.planStatusNotice.body')}
      confirmText={t('todo.planStatusNotice.ok')}
    />
  );
};

export default PlanStatusNotice;
