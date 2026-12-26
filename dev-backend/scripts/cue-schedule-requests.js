#!/usr/bin/env node
// 아직 안 되는 예약 요청 세기 — 읽기만 (docs/CUSTOMER_AI_OUTCOME_PLAN.md 6-7 · 5건 또는 고객 2곳이면 N1 을 볼지 정한다)
//   같은 회사·같은 종류는 하루 1건. 우리 회사·시험 워크스페이스는 따로 센다. 말한 원문·사람은 애초에 저장하지 않는다.
//   cd dev-backend && node scripts/cue-schedule-requests.js [--since 2026-12-26]
'use strict';
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env'), quiet: true });
const { Op } = require('sequelize');
const { AuditLog, Business, User } = require('../models');
const { ACTION } = require('../services/cueScheduleRequest');
const { TEST_SLUGS, loadSettings } = require('../services/adPerformanceStats');   // 광고 성과 표 «내부» 와 같은 선
const KO = { receivables: '미수금', late_tasks: '늦은 업무', needs_attention: '확인 필요', other: '그 밖' };
(async () => {
  const i = process.argv.indexOf('--since'); const since = i > 0 ? new Date(`${process.argv[i + 1]}T00:00:00Z`) : null;
  const rows = await AuditLog.findAll({ where: { action: ACTION, ...(since ? { created_at: { [Op.gte]: since } } : {}) }, attributes: ['business_id', 'new_value'] });
  const biz = new Map((await Business.findAll({ where: { id: [...new Set(rows.map((r) => r.business_id))] }, attributes: ['id', 'slug', 'billing_exempt', 'owner_id'] })).map((b) => [b.id, b]));
  const owners = new Map((await User.findAll({ where: { id: [...biz.values()].map((b) => b.owner_id).filter(Boolean) }, attributes: ['id', 'email'] })).map((u) => [u.id, u.email || '']));
  const domains = (await loadSettings()).internal_email_domains;
  const own = (id) => { const b = biz.get(id); return !b || TEST_SLUGS.includes(b.slug) || !!b.billing_exempt || domains.some((d) => String(owners.get(b.owner_id) || '').toLowerCase().endsWith(`@${d}`)); };
  const out = { customer: { total: 0, workspaces: new Set(), kinds: {} }, ours: { total: 0, workspaces: new Set(), kinds: {} } }; const seen = new Set();
  for (const r of rows) {
    const v = (typeof r.new_value === 'string' ? JSON.parse(r.new_value) : r.new_value) || {}; const key = `${r.business_id}|${v.kind}|${v.date}`;
    if (seen.has(key)) continue; seen.add(key);   // 같은 순간 두 번 적힌 것도 하루 1건으로
    const o = out[own(r.business_id) ? 'ours' : 'customer']; o.total += 1; o.workspaces.add(r.business_id); o.kinds[KO[v.kind] || '알 수 없음'] = (o.kinds[KO[v.kind] || '알 수 없음'] || 0) + 1;
  }
  for (const [n, o] of [['고객', out.customer], ['우리·시험', out.ours]]) console.log(`${n}: ${o.total}건 · ${o.workspaces.size}곳 ${JSON.stringify(o.kinds)}`);
  console.log(out.customer.total >= 5 || out.customer.workspaces.size >= 2 ? '→ 기준(5건 또는 고객 2곳)을 넘었다 — N1 을 볼 때' : '→ 아직 기준(5건 또는 고객 2곳) 아래');
  process.exit(0);
})().catch((e) => { console.error(e.message); process.exit(1); });
