// 프로젝트 업무 목록 — 업무 이름 옆 «관계» 칩(요청자 / 내가 맡긴 담당 / 남의 담당). 이름은 사람 카드로 열린다(PersonName).
//   ProjectTaskList 가 800줄을 넘어 이 칩 하나를 떼어 냈다(2026-12-06 — 이름 → 사람 카드 연동).
import React from 'react';
import PersonName from '../../components/Common/PersonName';
import { NameChip } from './ProjectTaskList.styles';

interface RelTask {
  assignee_id: number | null; assignee?: { id: number; name: string } | null;
  requester?: { id: number; name: string } | null;
  source?: string; request_by_user_id?: number | null; created_by?: number;
}

const ProjectTaskRelationChip: React.FC<{ task: RelTask; myId: number | null | undefined; businessId: number; assigneeColShown: boolean }> = ({ task, myId, businessId, assigneeColShown }) => {
  if (task.assignee_id === myId && (task.source === 'internal_request' || task.source === 'qtalk_extract') && task.requester?.name)
    return <NameChip $type="from"><PersonName userId={task.requester.id || task.request_by_user_id} bizId={businessId} name={task.requester.name} /></NameChip>;
  if (assigneeColShown) return null; // 담당자 칸과 같은 말 — 업무 이름 자리만 먹는다(12-05)
  if ((task.request_by_user_id === myId || task.created_by === myId) && task.assignee?.name && task.assignee_id !== myId)
    return <NameChip $type="to"><PersonName userId={task.assignee_id} bizId={businessId} name={task.assignee.name} /></NameChip>;
  if (task.assignee?.name && task.assignee_id !== myId)
    return <NameChip $type="observer"><PersonName userId={task.assignee_id} bizId={businessId} name={task.assignee.name} /></NameChip>;
  return null;
};

export default ProjectTaskRelationChip;
