// services/canvasDraftApply.js — 캔버스 «Cue 채우기» 의 미리보기·적용 (2026-12-24 · docs/CUE_UNIFY_DESIGN.md 5-4 K1)
//
// 옛: 만들자마자 저장했다 → 사람이 못 본 글이 프로젝트에 들어갔다.
// 지금: ① 미리보기 = 빈 칸에 넣을 것만 골라 돌려준다(저장 0) ② [적용] = 그때 **아직 빈 칸만** 다시 골라 저장한다.
//   사람이 그사이 채운 칸은 덮지 않는다. 저장분은 source='ai'(화면의 «자동 생성» 표시 — 손대면 manual 로 바뀐다).
const { sequelize } = require('../config/database');
const { Project, ProjectWorkstream } = require('../models');

const STRATEGY_KEYS = ['context', 'key_question', 'goal', 'governing_thought', 'approach'];
const text = (v, n) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim().slice(0, n) : '');
const isBlank = (v) => v == null || String(v).trim() === '';

/** 빈 자리 — 전략 칸 이름들 · 지표가 없나 · 추진과제가 없나 */
async function emptySlots(project, transaction) {
  const wsCount = await ProjectWorkstream.count({ where: { project_id: project.id }, transaction });
  return {
    strategy: STRATEGY_KEYS.filter((k) => isBlank(project[`strategy_${k}`])),
    metrics: !(Array.isArray(project.success_metrics) && project.success_metrics.length > 0),
    workstreams: wsCount === 0,
  };
}
const hasRoom = (slots) => slots.strategy.length > 0 || slots.metrics || slots.workstreams;

/** 화면·LLM 에서 온 초안을 길이·개수로 자르고 빈 자리에 맞는 것만 남긴다(미리보기와 적용이 같은 함수) */
function fitDraft(raw, slots) {
  const d = raw && typeof raw === 'object' ? raw : {};
  const strategy = {};
  for (const k of slots.strategy) {
    const v = text(d.strategy?.[k], 2000);
    if (v) strategy[k] = v;
  }
  const metrics = slots.metrics && Array.isArray(d.metrics)
    ? d.metrics.map((m) => ({ label: text(m?.label, 120), target: text(m?.target, 60), current: '', unit: text(m?.unit, 20) })).filter((m) => m.label).slice(0, 6)
    : [];
  const workstreams = slots.workstreams && Array.isArray(d.workstreams)
    ? d.workstreams.map((w) => ({ title: text(w?.title, 200), description: text(w?.description, 1000) })).filter((w) => w.title).slice(0, 6)
    : [];
  return { strategy, metrics, workstreams };
}
const isEmptyDraft = (d) => Object.keys(d.strategy).length === 0 && d.metrics.length === 0 && d.workstreams.length === 0;

/** [적용] — 프로젝트 행을 잠그고 아직 빈 칸만 저장(두 번 눌러도 추진과제가 겹치지 않게) */
async function applyDraft(projectId, raw, userId) {
  return sequelize.transaction(async (transaction) => {
    const project = await Project.findByPk(projectId, { transaction, lock: transaction.LOCK.UPDATE });
    const fit = fitDraft(raw, await emptySlots(project, transaction));
    const updates = {};
    const keys = Object.keys(fit.strategy);
    if (keys.length) {
      const src = (project.strategy_sources && typeof project.strategy_sources === 'object') ? { ...project.strategy_sources } : {};
      for (const k of keys) { updates[`strategy_${k}`] = fit.strategy[k]; src[k] = 'ai'; }
      updates.strategy_sources = src;
    }
    if (fit.metrics.length) updates.success_metrics = fit.metrics.map((m, i) => ({ id: `m_${Date.now()}_${i}`, ...m, source: 'ai' }));
    if (Object.keys(updates).length) await project.update(updates, { transaction });
    for (let i = 0; i < fit.workstreams.length; i++) {
      const w = fit.workstreams[i];
      await ProjectWorkstream.create({
        business_id: project.business_id, project_id: project.id, title: w.title, description: w.description || null,
        order_index: i, status: 'active', created_by: userId, source: 'ai',
      }, { transaction });
    }
    return { strategy_filled: keys.length, metrics_filled: fit.metrics.length, workstreams_created: fit.workstreams.length };
  });
}

module.exports = { emptySlots, hasRoom, fitDraft, isEmptyDraft, applyDraft };
