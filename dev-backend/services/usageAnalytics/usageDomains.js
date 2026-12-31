// AI 실비 장부(ai_usage_daily.purpose) → 업무 영역 사전 한 곳 (docs/ADMIN_USAGE_ANALYTICS_DESIGN.md «AI 비용» · Fable)
//   건수 비율(ai_work_daily)과 합치지 않고 **옆에** 보인다 — 호출 1번은 업무 1건이 아니다.
//   사전에 없는 purpose 는 'other'(기타) — 조용히 버리지 않는다. 새 purpose 를 만들면 여기 한 줄.
const EXACT = {
  task_estimate: 'task', task_extract: 'task', task_plan: 'task', cue_task: 'task', brief: 'task', report: 'task',
  cue_reply: 'chat', chat_compose: 'chat', translation: 'chat', translation_long: 'chat',
  home_try: 'platform', admin_reply: 'platform', social_draft: 'platform', social_draft_check: 'platform', video_youtube_meta: 'platform', wiki_cluster: 'platform', alert: 'platform', release_note: 'platform', thinking_studio_bench: 'platform',
  doc_edit: 'doc', invoice_draft: 'bill', bizreg_read: 'bill',
  kb_answer: 'knowledge', kb_tags: 'knowledge', kb_extract: 'knowledge', kb_help: 'knowledge', embed: 'knowledge', cue_learn: 'knowledge',
  sale_extract: 'client', sale_summary: 'client', card_read: 'client',
  payroll_extract: 'payroll', payroll_preset: 'payroll', income_deduction: 'payroll',
};
const PREFIX = [['pf_', 'platform'], ['qn_', 'note'], ['mail_', 'mail'], ['task_', 'task'], ['kb_', 'knowledge'], ['social_', 'platform'], ['video_', 'platform'], ['chat_', 'chat']];

function domainOfPurpose(purpose) {
  const p = String(purpose || '').split('@')[0];   // 용도@시험이름(개발) — 앞만 본다
  if (EXACT[p]) return EXACT[p];
  for (const [pre, d] of PREFIX) if (p.startsWith(pre)) return d;
  return 'other';
}

/** PlanQ 자체 작업(ctx.platform)의 장부 이름 — 고객도 쓰는 용도(kb_help·embed…)는 pf_ 를 붙여 가른다. 모델 설정용 purpose 는 그대로다. */
function platformPurpose(purpose) { return domainOfPurpose(purpose) === 'platform' ? purpose : `pf_${purpose}`; }

module.exports = { domainOfPurpose, platformPurpose };
