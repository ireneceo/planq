// 감사 기록에 남은 예민 칸 값 가리기 (D165). check(기본, 읽기만) · --apply 는 **되돌릴 수 없다** — 마지막 단계(P7)에서만.
require('dotenv').config({ quiet: true });
const { sequelize } = require('../config/database');
const { redactAudit } = require('../services/auditRedact');
const APPLY = process.argv.includes('--apply');
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
(async () => {
  let id = 0; let seen = 0; let hit = 0; let wrote = 0; const by = {};
  for (;;) {
    const [rows] = await sequelize.query('SELECT id, action, target_type t, old_value o, new_value n FROM audit_logs WHERE id > :id ORDER BY id LIMIT 2000', { replacements: { id } });
    if (!rows.length) break;
    id = rows[rows.length - 1].id; seen += rows.length;
    for (const r of rows) {
      const o = redactAudit(r.t, r.action, r.o); const n = redactAudit(r.t, r.action, r.n);
      if (same(o, r.o) && same(n, r.n)) continue;
      hit += 1; by[`${r.t} · ${r.action}`] = (by[`${r.t} · ${r.action}`] || 0) + 1;
      if (APPLY) {
        await sequelize.query('UPDATE audit_logs SET old_value = :o, new_value = :n WHERE id = :id', { replacements: { id: r.id, o: o == null ? null : JSON.stringify(o), n: n == null ? null : JSON.stringify(n) } });
        wrote += 1;
      }
    }
  }
  for (const [k, n] of Object.entries(by).sort()) console.log(`- ${k}: ${n}`);
  console.log(`[redact-audit] 읽음 ${seen} · 값이 남은 기록 ${hit} · 가림 ${wrote}`);
  process.exit(hit && !APPLY ? 1 : 0);
})().catch((e) => { console.error(e.message); process.exit(2); });
