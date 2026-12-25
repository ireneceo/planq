/**
 * «Cue 에게 맡기기» 창에 둘째 선택지 «내 AI 로 실행» 을 얹는다 (docs/CUE_UNIFY_DESIGN.md 5-3 · D93). 창은 CueHandoffDialog 한 벌.
 *   에이전트가 켜진 곳에서만 실린다(lazy.tsx) — 꺼지면 문구·요청·조각이 0.
 * ★ 지시 = 고른 틀 키 + 사람이 친 글뿐(원칙 4). 업무·후보의 제목·본문을 지시로 보내지 않는다.
 * 맡길 수 있나는 서버 한 함수(delegateError)가 정한다 — 화면이 미리 흐리게 하는 것은 이미 아는 셋(담당 아님·이미 맡김·PC 없음)뿐, 나머지는 서버 답(code)을 옮긴다.
 */
import CueHandoffDialog, { type CueHandoffProps, type HandoffAgent } from '../QTask/CueHandoffDialog';
import { useChromeNav } from '../../hooks/useChromeNav';
import { useCueAgentJobs, cueAgentStore } from '../../hooks/useCueAgentJobs';
import { cueAgentApi, type CueTemplate } from '../../services/cueAgent';
import { useCueT, errorText, cueRoomJobPath, ACTIVE_STATUSES } from './common';

export default function CueHandoffWithAgent(props: CueHandoffProps) {
  const { businessId, target } = props;
  const { t, ready } = useCueT();
  const snap = useCueAgentJobs(businessId);
  const nav = useChromeNav();
  if (!ready || !snap.loaded) return null;
  const line = target.taskId ? snap.byTask.get(target.taskId) : undefined;
  const noDevice = !snap.error && !snap.status?.device;
  const off = !target.candidateId && !target.mine ? t('error.not_assignee')
    : line && ACTIVE_STATUSES.includes(line.status) ? t('error.active_job_exists')
      : snap.error ? t('room.loadError')
        : noDevice ? t('handoff.noDevice') : null;
  const templates: CueTemplate[] = [target.candidateId ? 'from_candidate' : 'do_task', 'summarize', 'draft_reply'];
  const agent: HandoffAgent = {
    name: t('handoff.name'),
    desc: t(target.candidateId ? 'handoff.descCandidate' : 'handoff.desc'),
    off,
    connect: noDevice && off === t('handoff.noDevice') ? { label: t('handoff.connect'), run: () => nav('/profile/integrations?focus=ai') } : undefined,
    kinds: templates.map((k) => ({ key: k, label: t(`delegate.tpl.${k}`) })),
    submit: async (taskId, kind, text) => {
      try {
        const job = await cueAgentApi.create(businessId, {
          task_id: taskId, instruction_template: kind as CueTemplate,
          ...(target.candidateId ? { candidate_id: target.candidateId } : {}), ...(text ? { instruction: text } : {}),
        });
        cueAgentStore.refresh();
        return { jobId: Number(job.id) };
      } catch (e) { return { error: errorText(t, e) }; }
    },
    doneText: `${t('handoff.done')} ${t('room.waitTrigger')}`,
    openRoom: { label: t('handoff.openRoom'), run: (jobId) => nav(cueRoomJobPath(jobId)) },
  };
  return <CueHandoffDialog {...props} agent={agent} />;
}
