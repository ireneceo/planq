// 업무 템플릿 임베딩 — AI 추천 매칭용.
// name + description + 모든 item title 을 한 문자열로 text-embedding-3-small 임베딩.
// Q Note / KB 와 동일 엔진 (services/kb_service.embedText) 재사용 (memory project_kb_engine_reuse).
const { TaskTemplate, TaskTemplateItem } = require('../models');
const { embedText } = require('./kb_service');  // embedText 는 이미 BLOB(Buffer) 반환

// 템플릿 → 매칭용 텍스트
function buildTemplateText(tpl, items) {
  const parts = [];
  if (tpl.name) parts.push(String(tpl.name));
  if (tpl.description) parts.push(String(tpl.description));
  if (tpl.category) parts.push(String(tpl.category));
  (items || []).forEach((it) => { if (it.title) parts.push(String(it.title)); });
  return parts.join('. ').slice(0, 4000);
}

// 단일 템플릿 임베딩 재계산 + 저장 (best-effort — 실패해도 throw 안 함)
async function recomputeTemplateEmbedding(templateId) {
  try {
    const tpl = await TaskTemplate.findByPk(templateId, {
      include: [{ model: TaskTemplateItem, as: 'items', attributes: ['title'] }],
    });
    if (!tpl) return false;
    const text = buildTemplateText(tpl, tpl.items || []);
    if (!text.trim()) return false;
    // 시스템 틀(business_id 없음)은 PlanQ 자체 작업 — 장부에 pf_embed 로 적힌다(«회사 확인 안 됨» 이 아니라)
    const blob = await embedText(text, tpl.business_id ? { businessId: tpl.business_id } : { platform: true });         // OPENAI 없거나 실패 시 null, 성공 시 BLOB
    if (!blob) return false;
    await tpl.update({ embedding: blob });
    return true;
  } catch (e) {
    console.warn('[templateEmbedding] recompute failed', templateId, e.message);
    return false;
  }
}

// 시스템 틀 중 비교 값이 빈 것만 채운다 — 시드(scripts/seed-setup-templates.js)가 매 배포 끝에 부른다.
//   비어 있으면 추천에서 조용히 빠지고 엉뚱한 틀이 1등이 된다(2026-12-28 새 틀 15개). 실패한 것은 다음 배포가 다시 채운다.
async function fillMissingSystemEmbeddings() {
  const rows = await TaskTemplate.findAll({ where: { is_system: true, business_id: null, embedding: null }, attributes: ['id', 'name'] });
  const failed = [];
  for (const r of rows) if (!(await recomputeTemplateEmbedding(r.id))) failed.push(r.name);
  return { filled: rows.length - failed.length, failed };
}

module.exports = { buildTemplateText, recomputeTemplateEmbedding, fillMissingSystemEmbeddings };
