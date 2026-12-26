/**
 * «Cue 에게 맡기기» 창에 둘째 선택지 «Cue 에이전트» 를 얹는다 (docs/CUE_UNIFY_DESIGN.md 5-3 · docs/cue-agent/STAGE6_DESIGN.md §5-3). 창은 CueHandoffDialog 한 벌.
 *   에이전트가 켜진 곳에서만 실린다(lazy.tsx) — 꺼지면 문구·요청·조각이 0.
 * ★ 지시 = 고른 틀 키 + 사람이 친 글뿐(원칙 4). 업무·후보의 제목·본문을 지시로 보내지 않는다.
 * 쓸 수 있나는 서버(GET agent/me)가, 맡길 수 있나는 서버(POST jobs)가 정한다 — 화면은 그 답(code)을 옮긴다.
 *   못 쓰는 사람에게는 [관리자에게 사용 요청] 하나 · 처음 쓰는 사람에게는 전송 안내 동의 한 번.
 */
import { useState } from 'react';
import CueHandoffDialog, { type CueHandoffProps, type HandoffAgent } from '../QTask/CueHandoffDialog';
import { useChromeNav } from '../../hooks/useChromeNav';
import { useCueAgentJobs, cueAgentStore } from '../../hooks/useCueAgentJobs';
import { useCueAgentMe } from '../../hooks/useCueAgentMe';
import { useCueLaunchers } from '../../hooks/useCueLaunchers';
import { cueAgentApi, type CueTemplate } from '../../services/cueAgent';
import { cueAgentAdminApi } from '../../services/cueAgentAdmin';
import { useCueT, errorText, cueRoomJobPath, won, ACTIVE_STATUSES, CUE_SETTINGS_PATH } from './common';

/** 충전·한도 올리기로 풀리는 까닭 — [관리자에게 더 요청](서버 limit-request 와 같은 갈래) */
const MORE = /^agent_(member_(daily|monthly|jobs)|company_cap|pool_exceeded)$/;
/** 관리자가 켜 주면 풀리는 까닭 — [관리자에게 사용 요청] */
const ASKABLE = ['agent_member_not_enabled', 'agent_setup_required'];

export default function CueHandoffWithAgent(props: CueHandoffProps) {
  const { businessId, target } = props;
  const { t, ready } = useCueT();
  const snap = useCueAgentJobs(businessId);
  const { me, error: meErr, reload } = useCueAgentMe(businessId);
  const launchers = useCueLaunchers(businessId);
  const nav = useChromeNav();
  const [asked, setAsked] = useState<string | null>(null);
  const [agreed, setAgreed] = useState(false);
  const [pc, setPc] = useState(false);
  if (!ready || !snap.loaded || (!me && !meErr)) return null;

  const line = target.taskId ? snap.byTask.get(target.taskId) : undefined;
  const server = !!me?.server_run;
  const hasPc = (launchers.items || []).some((l) => l.state === 'confirmed');
  const limited = server && me?.can_run ? me.limit_reason : null;   // 켜진 사람이지만 한도가 참 — PC 가 있으면 PC(본인 키)로는 맡길 수 있다
  const noDevice = !server && !snap.error && !snap.status?.device;
  const notMine = !target.candidateId && !target.mine;
  const off = notMine ? t('error.not_assignee')
    : line && ACTIVE_STATUSES.includes(line.status) ? t('error.active_job_exists')
      : snap.error || !me ? t('room.loadError')
        : !me.can_run ? t(`error.${me.reason}`, { defaultValue: t('error.agent_off') })
          : limited && !hasPc ? t(`error.${limited}`, { defaultValue: t('error.agent_off') })
            : noDevice ? t('handoff.noDevice') : null;

  const ask = async () => {
    try { const r = await (limited ? cueAgentAdminApi.requestLimit : cueAgentAdminApi.requestAccess)(businessId); setAsked(t(r.already_today ? 'handoff.requestedToday' : 'handoff.requested')); }
    catch (e) { setAsked(errorText(t, e)); void reload(); }
  };
  const blocked = !notMine && !!me && !me.can_run ? me.reason || '' : '';
  const connect: HandoffAgent['connect'] = blocked
    ? (me?.can_manage && (ASKABLE.includes(blocked) || blocked === 'agent_key_invalid')
      ? { label: t(me.setup_done ? 'handoff.keySettings' : 'handoff.setup'), run: () => nav(blocked === 'agent_member_not_enabled' ? `${CUE_SETTINGS_PATH}?tab=members` : CUE_SETTINGS_PATH) }
      : ASKABLE.includes(blocked) ? { label: asked || t('handoff.request'), run: ask, stay: true, done: !!asked } : undefined)
    : limited && !hasPc && !notMine && MORE.test(limited)
      ? (me?.can_manage ? { label: t('handoff.keySettings'), run: () => nav(CUE_SETTINGS_PATH) } : { label: asked || t('card.askMore'), run: ask, stay: true, done: !!asked })
    : noDevice && off === t('handoff.noDevice') ? { label: t('handoff.connect'), run: () => nav('/profile/integrations?focus=ai') } : undefined;

  const templates: CueTemplate[] = [target.candidateId ? 'from_candidate' : 'do_task', 'summarize', 'draft_reply'];
  const usePc = !server || (hasPc && (pc || !!limited));
  const needConsent = server && !usePc && !!me && !me.consented;
  const agent: HandoffAgent = {
    name: t('handoff.name'),
    desc: t(target.candidateId ? 'handoff.descCandidate' : 'handoff.desc'),
    cost: !me?.can_run ? null : usePc ? t('handoff.costPc') : t(me.key_source === 'workspace' ? 'handoff.costKey' : 'handoff.costPlanq', { won: won(me.today_left_won) }),
    off, connect,
    kinds: templates.map((k) => ({ key: k, label: t(`delegate.tpl.${k}`) })),
    checks: [
      ...(server && hasPc ? [{ id: 'pc', label: t('handoff.usePc'), hint: limited ? t(`error.${limited}`, { defaultValue: '' }) : t('handoff.usePcHint'), on: usePc, set: setPc, required: false }] : []),
      ...(needConsent ? [{ id: 'consent', label: t('consent.agree'), hint: t('consent.text'), on: agreed, set: setAgreed, required: true }] : []),
    ],
    submit: async (taskId, kind, text) => {
      try {
        if (needConsent && me) { await cueAgentAdminApi.consent(businessId, me.consent_version); await reload(); }
        const job = await cueAgentApi.create(businessId, {
          task_id: taskId, instruction_template: kind as CueTemplate, ...(server ? { exec_place: usePc ? 'pc' as const : 'server' as const } : {}),
          ...(target.candidateId ? { candidate_id: target.candidateId } : {}), ...(text ? { instruction: text } : {}),
        });
        cueAgentStore.refresh();
        return { jobId: Number(job.id) };
      } catch (e) { void reload(); return { error: errorText(t, e) }; }
    },
    doneText: `${t('handoff.done')} ${t(!usePc ? 'room.waitServer' : hasPc ? 'status.waiting_device' : 'room.waitTrigger')}`,
    openRoom: { label: t('handoff.openRoom'), run: (jobId) => nav(cueRoomJobPath(jobId)) },
  };
  return <CueHandoffDialog {...props} agent={agent} />;
}
