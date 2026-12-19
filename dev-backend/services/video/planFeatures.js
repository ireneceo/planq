// 기능 영상 계획 넣기 — 한 곳(관리자 [기능 영상 계획] · 상황판 POST /api/content-supply/video-plan 이 같이 쓴다).
//   routes/admin_videos.js plan-features 에서 옮김(동작 그대로). 카탈로그에 장면이 없는 기능은 넣지 않는다(missing_scenes).
//   이미 있는 기능×판은 다시 넣지 않는다(삭제된 것 포함 — paranoid:false). 감사 행위자 = userId(사람) 또는 keyId(열쇠).
const fs = require('fs');
const path = require('path');
const { Op } = require('sequelize');
const { sequelize } = require('../../config/database');
const { VideoProject } = require('../../models');
const { writeAudit } = require('../auditService');
const { videoSignal } = require('./videoSignal');
const FC = require('./featureCatalog');

function catalogIds() {
  try { return JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', '..', 'video-engine', 'capture', 'catalog.json'), 'utf8')).map((c) => c.id); } catch { /* 운영 */ }
  try { return JSON.parse(fs.readFileSync(path.join(__dirname, 'recordedScenes.json'), 'utf8')); } catch { return null; }
}

/** only = [{feature_key, variant}] 정리 — 잘못된 항목은 버린다. 주었는데 다 버려지면 빈 Set */
function onlySet(list) {
  if (!Array.isArray(list) || !list.length) return null;
  return new Set(list.filter((o) => o && FC.isFeatureKey(o.feature_key) && FC.isVariant(o.variant)).map((o) => `${o.feature_key}|${o.variant}`));
}

async function planFeatures({ only = null, dry = false, userId = null, keyId = null, max = null } = {}) {
  const ids = catalogIds();
  const missing = ids ? FC.FEATURES.filter((f) => f.scenes && !FC.allowedScenes(f.key, ids).length).map((f) => f.key) : [];
  return sequelize.transaction(async (t) => {
    const have = await VideoProject.findAll({ where: { feature_key: { [Op.ne]: null } }, attributes: ['id', 'feature_key', 'variant'], paranoid: false, transaction: t, lock: t.LOCK.UPDATE });
    const taken = new Set(have.map((r) => `${r.feature_key}|${r.variant}`));
    let todo = [];
    for (const variant of FC.VARIANT_KEYS) {            // 설명 영상 먼저, 그다음 쇼츠
      for (const f of FC.FEATURES) {
        if (missing.includes(f.key) || taken.has(`${f.key}|${variant}`)) continue;
        if (only && !only.has(`${f.key}|${variant}`)) continue;
        todo.push(FC.projectFields(f, variant));
      }
    }
    if (max != null) todo = todo.slice(0, max);
    if (dry) return { to_add: todo.length, existing: taken.size, missing_scenes: missing };
    const top = await VideoProject.max('plan_order', { where: { status: 'planned' }, transaction: t });
    let order = Number.isFinite(top) ? top : 0;
    const created = [];
    for (const f of todo) created.push(await VideoProject.create({ ...f, status: 'planned', plan_order: ++order, created_by: userId }, { transaction: t }));
    await writeAudit({ userId, businessId: null, action: 'video.plan_features', targetType: 'video_project', targetId: null, newValue: { added: created.map((p) => p.id), missing_scenes: missing, ...(keyId ? { key_id: keyId } : {}) } }, { transaction: t });
    if (created.length) videoSignal({ planned: created.length }, t);
    return { added: created.length, added_ids: created.map((p) => p.id), missing_scenes: missing };
  });
}

module.exports = { planFeatures, onlySet, catalogIds };
