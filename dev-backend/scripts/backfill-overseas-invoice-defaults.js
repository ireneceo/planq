#!/usr/bin/env node
// 이미 있는 해외 워크스페이스의 청구서 기본값(원화·부가세 10%)을 해외 값(USD·세금 없음)으로 — 좁게 (2026-12-09 Fable 설계 · services/invoiceDefaults)
//   대상(모두): 삭제 안 됨 · 해외 판정 · invoice_defaults_set_at NULL · 다섯 칸이 모델 기본값 그대로 · 발행물(청구서·구독·견적·문서 청구 조건·월정액 프로젝트) 0
//   기본은 읽기만(dry-run). --apply 로만 쓴다 · 대상 50곳 넘으면 --apply 여도 안 쓴다(exit 1) · 멱등 · 워크스페이스마다 감사(old→new)
//   순서: migrate-invoice-defaults-set-at.js 다음.
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const APPLY = process.argv.includes('--apply');
const CAP = 50;
(async () => {
  const { Business, AuditLog } = require('../models');
  const { sequelize } = require('../config/database');
  const D = require('../services/invoiceDefaults');
  // ★ 한 번만 — 배포마다 돌면 나중에 시간대를 해외로 바꾼 한국 워크스페이스가 다음 배포 때 조용히 바뀐다(Fable 완료 검증 비차단).
  //   --apply 가 끝나면 완료 표시(감사 workspace.invoice_defaults_backfill_done) 를 남기고, 그 뒤 실행은 아무것도 안 한다.
  const done = await AuditLog.count({ where: { action: 'workspace.invoice_defaults_backfill_done' } });
  if (done && !process.argv.includes('--force')) {
    console.log('[backfill-overseas-invoice-defaults] 이미 한 번 적용됨 — 할 일 없음(--force 로만 다시)');
    await sequelize.close(); return;
  }
  const rows = await Business.findAll({
    where: { invoice_defaults_set_at: null, deleted_at: null },
    attributes: ['id', 'name', 'default_language', 'timezone', 'billing_country', 'invoice_defaults_set_at', ...D.FIELDS],
  });
  const targets = [];
  for (const b of rows) {
    if (!D.isOverseas(b) || !D.isModelDefault(b)) continue;
    if (await D.hasBillingArtifacts(b.id)) { console.log(`  건너뜀 #${b.id} ${b.name} — 발행물 있음`); continue; }
    targets.push(b);
  }
  console.log(`[backfill-overseas-invoice-defaults] 대상 ${targets.length}곳${APPLY ? '' : ' (읽기만 — --apply 로 적용)'}`);
  for (const b of targets) console.log(`  #${b.id} ${b.name} · ${b.default_language} · ${b.timezone} · 나라 ${b.billing_country || '-'} · KRW/10%/켬 → USD/0%/끔`);
  if (APPLY && targets.length > CAP) { console.error(`대상 ${targets.length}곳 > 상한 ${CAP} — 쓰지 않음(사람이 확인)`); process.exit(1); }
  if (APPLY) {
    let n = 0;
    for (const b of targets) {
      await sequelize.transaction(async (t) => {
        const want = D.invoiceDefaultsFor(b);
        const from = Object.fromEntries(D.FIELDS.map((k) => [k, b[k]]));
        const [cnt] = await Business.update(want, { where: { id: b.id, invoice_defaults_set_at: null }, transaction: t });
        if (!cnt) return;
        await require('../services/auditService').writeAudit({ businessId: b.id, action: 'workspace.invoice_defaults_backfill', targetType: 'business', targetId: b.id, oldValue: from, newValue: want }, { transaction: t });
        n += 1;
      });
    }
    await require('../services/auditService').writeAudit({ action: 'workspace.invoice_defaults_backfill_done', targetType: 'platform', newValue: { applied: n, targets: targets.map((b) => b.id) } });
    console.log(`[backfill-overseas-invoice-defaults] 적용 ${n}곳 · 완료 표시`);
  }
  await sequelize.close();
})().catch((e) => { console.error(e); process.exit(1); });
