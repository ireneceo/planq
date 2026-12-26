// Cue 에이전트 — 맡긴 사람에게 «볼 차례» 알림 (4단계 B8 · Q4-1)
//   기존 'task' 종류(새 ENUM 없음 — 값 목록이 모든 사용자의 알림 설정 표를 그려 꺼짐 불변이 깨진다).
//   종·푸시만: 메일·카카오·왓츠앱 끔 + 푸시 실패 메일 재알림 끔. 제목·본문은 고정 문장 + 업무 제목까지 —
//   AI 가 쓴 글(질문·이유)은 싣지 않는다. 같은 일감은 tag 하나로 한 장에 접힌다. 링크는 Cue 방 그 카드.
//   부르는 곳: MCP pcTools(질문·승인 요청·못 함) · 백엔드 스윕(failed). 꺼진 워크스페이스면 아무것도 안 한다.
'use strict';
const flag = require('../cueAgentFlag');

const TEXT = {
  question: { ko: '내 AI — 물어볼 것이 있어요', en: 'My AI has a question' },
  approval: { ko: '내 AI — 승인이 필요해요', en: 'My AI needs your approval' },
  declined: { ko: '내 AI — 못 한 일이 있어요', en: 'My AI couldn\u2019t do a task' },
  review: { ko: 'Cue — 결과를 확인해 주세요', en: 'Cue finished — please check' },
  limit: { ko: 'Cue — 작업이 멈췄어요', en: 'Cue stopped a job' },
  failed_server: { ko: 'Cue — 작업을 끝내지 못했어요', en: 'Cue couldn\u2019t finish a job' },
  failed: { ko: '내 AI — 연결이 끊겨 멈췄어요', en: 'My AI stopped (connection lost)' },
};

async function notifyPerson(job, kind) {
  try {
    if (!flag.isOn(job.business_id) || !TEXT[kind]) return;
    const { Task } = require('../../models');
    const t = job.task_id ? await Task.findOne({ where: { id: job.task_id, business_id: job.business_id }, attributes: ['id', 'title'] }) : null;
    const subject = t && t.title ? String(t.title).slice(0, 80) : null;
    const { notify } = require('../../routes/notifications');
    await notify({
      userId: job.run_as_user_id, businessId: job.business_id, eventKind: 'task',
      title: (lang) => TEXT[kind][lang === 'en' ? 'en' : 'ko'],
      body: subject,
      link: `/talk?cue=1&job=${Number(job.id)}`,
      tag: `cue-agent-job-${Number(job.id)}`,
      entityType: 'cue_agent_job', entityId: Number(job.id),
      skipChannels: ['email', 'kakao', 'whatsapp'], suppressEscalation: true,
    });
    // 메신저(카카오·왓츠앱)는 notify 가 아니라 크론(services/messenger/escalation)이 알림 행을 다시 읽어 보낸다 —
    //   skipChannels 로는 안 막힌다. 그 크론이 «이미 잡은 행» 으로 보게 먼저 찍는다(유료 발송 0).
    const { Notification } = require('../../models');
    await Notification.update({ messenger_escalated_at: new Date() },
      { where: { user_id: job.run_as_user_id, entity_type: 'cue_agent_job', entity_id: Number(job.id), messenger_escalated_at: null } });
  } catch (e) { console.warn('[cueAgent notify]', e.message); }
}

module.exports = { notifyPerson, TEXT };
