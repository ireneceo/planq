#!/usr/bin/env node
// 옛 AI 고객 요약 비우기 (2026-12-26 D104) — 무엇으로 만들었는지 적혀 있지 않은 요약(만든 사람만 보던 대화가 섞였을 수 있다).
//   코드가 이미 아무에게도 주지 않으므로 급하지 않다. 사람이 직접 고친 요약(summary_manual)은 건드리지 않고 건수만 센다.
//   옛 값은 감사(client.summary_cleared) old_value 에 남긴다 — 고객 이력 화면은 이 값을 내보내지 않는다(routes/clients.js).
//   node scripts/clear-legacy-sale-summary.js            세기만(기본)
//   node scripts/clear-legacy-sale-summary.js --apply    비우기(여러 번 돌려도 같다)
'use strict';
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env'), quiet: true });
const { Op } = require('sequelize');
const { sequelize } = require('../config/database');
const { Client } = require('../models');
const { writeAudit } = require('../services/auditService');   // 보관 도장(retain_until)이 붙는 한 문

const legacyWhere = {
  summary_manual: { [Op.not]: true },
  [Op.and]: [
    { [Op.or]: [{ summary: { [Op.ne]: null } }, sequelize.literal("(summary_json IS NOT NULL AND JSON_TYPE(summary_json) <> 'NULL')")] },
    sequelize.literal("COALESCE(JSON_UNQUOTE(JSON_EXTRACT(summary_json, '$.v')), '') <> '2'"),
  ],
};

(async () => {
  const apply = process.argv.includes('--apply');
  const rows = await Client.findAll({ where: legacyWhere, attributes: ['id', 'business_id'] });
  const manual = await Client.count({ where: { summary_manual: true } });
  console.log(`옛 AI 요약 ${rows.length}건 · 사람이 고친 요약 ${manual}건(그대로 둠)`);
  if (apply) {
    let done = 0;
    for (const { id } of rows) {
      await sequelize.transaction(async (transaction) => {
        const c = await Client.findOne({ where: { id, ...legacyWhere }, transaction, lock: transaction.LOCK.UPDATE });
        if (!c) return;
        await writeAudit({
          business_id: c.business_id, user_id: null, action: 'client.summary_cleared', target_type: 'client', target_id: c.id,
          old_value: { summary: c.summary, summary_json: c.summary_json, summary_as_of: c.summary_as_of }, new_value: { reason: 'legacy_no_sources' },
        }, { transaction });
        await c.update({ summary: null, summary_json: null, summary_as_of: null, summary_item_count: null, summary_model: null }, { transaction, silent: true });
        done += 1;
      });
    }
    console.log(`비움 ${done}건 · 남은 것 ${await Client.count({ where: legacyWhere })}건`);
  } else console.log('세기만 했다 — 비우려면 --apply');
  await sequelize.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
