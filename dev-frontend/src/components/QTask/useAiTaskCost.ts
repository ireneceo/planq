// «Cue 업무 만들기» 창의 횟수 — 누르기 전에 보이는 기능 이름과 프로젝트 안내 한 줄.
//   프로젝트 안에서 한 줄이면 전체 일정(project_plan), 여러 줄이면 목록 — 서버 aiTaskPlanner.usesProjectPlan 과 같은 갈래.
//   번호·쉼표 나열처럼 화면이 못 가르는 것은 큰 쪽으로 보인다(쓴 것보다 적게 말하지 않는다).
import { useTranslation } from 'react-i18next';
import { useCueCost } from '../../hooks/useCueCost';

export function useAiTaskCost({ routine, inProject, prompt }: { routine: boolean; inProject: boolean; prompt: string }) {
  const { t } = useTranslation('qtask');
  const plan = useCueCost('project_plan');
  const list = useCueCost('ai_task_create');
  const oneLine = prompt.split('\n').filter((l) => l.trim()).length < 2;
  const action = routine ? 'ai_routine_plan' : inProject && oneLine ? 'project_plan' : 'ai_task_create';
  const planNote = !routine && inProject && plan !== null && list !== null ? ` ${t('ai.projectPlanCost', { plan, list })}` : '';
  return { action, planNote };
}
