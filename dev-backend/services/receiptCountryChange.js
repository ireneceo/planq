// 회사·고객의 나라를 바꾸는 문 — 증빙 판정은 읽을 때 정해지므로 지난 청구서까지 한꺼번에 바뀐다 (2026-12-30 · Fable 설계 고칠 점 6).
//   ① 홈택스 파일에 담겨 번호를 기다리는 줄이 있으면 한국 → 해외를 막는다(409 in_hometax_file)
//   ② «발행 필요» 에서 빠지는 건·새로 오르는 건이 있으면 그 수를 알리고(409 receipt_impact) 화면이 확인한 수와 같을 때만 저장한다.
const { Op } = require('sequelize');
const { outsideKr, attachSellerCountry } = require('./receiptCountry');

const pendingKeys = (rows) => new Set(rows.filter((r) => r.status === 'pending' && r.effective === 'pending').map((r) => `${r.invoice_id}:${r.installment_id || 0}:${r.kind}`));

/** 바꾸면 «발행 필요» 가 어떻게 달라지나. seller·client 중 바꾸는 쪽만 준다 */
async function impactOf({ businessId, clientId, sellerCountry, clientPatch }) {
  const models = require('../models');
  const { buildReceiptRows } = require('./receiptsDue');
  const invoices = await models.Invoice.findAll({
    where: { business_id: businessId, status: { [Op.notIn]: ['draft', 'canceled'] }, ...(clientId ? { client_id: clientId } : {}) },
    include: [{ model: models.Client, required: false }, { model: models.InvoiceInstallment, as: 'installments', separate: true, order: [['installment_no', 'ASC']] }],
  });
  await attachSellerCountry(invoices);
  const before = pendingKeys(buildReceiptRows(invoices));
  for (const inv of invoices) {
    if (sellerCountry !== undefined) inv.sellerCountry = sellerCountry;
    if (clientPatch && inv.Client) for (const [k, v] of Object.entries(clientPatch)) inv.Client.setDataValue(k, v);   // 메모리에서만 — save 안 함
  }
  const after = pendingKeys(buildReceiptRows(invoices));
  return { removed: [...before].filter((k) => !after.has(k)).length, added: [...after].filter((k) => !before.has(k)).length };
}

/** 이 워크스페이스(또는 이 고객)의 홈택스 파일 «번호 대기» 줄 수 */
async function openHometaxLines(businessId, clientId) {
  const { TaxInvoiceExport, Invoice } = require('../models');
  const where = { business_id: businessId, open_key: { [Op.ne]: null } };
  if (clientId) {
    const ids = await Invoice.findAll({ where: { business_id: businessId, client_id: clientId }, attributes: ['id'], raw: true });
    where.invoice_id = { [Op.in]: ids.map((i) => i.id) };
  }
  return TaxInvoiceExport.count({ where });
}

/**
 * 저장 전에 부른다. null = 저장해도 된다. 아니면 409 로 그대로 내보낼 본문.
 * @param {{ removed:number, added:number }|undefined} confirmed 화면이 보고 확인한 수
 */
async function changeBlock({ businessId, clientId, from, to, sellerCountry, clientPatch, confirmed }) {
  const leaving = !outsideKr(from) && outsideKr(to);
  if (!leaving && !(outsideKr(from) && !outsideKr(to))) return null;   // 한국 기준이 그대로면 판정도 그대로(NULL ↔ KR · 해외 ↔ 해외)
  if (leaving && await openHometaxLines(businessId, clientId) > 0) return { code: 'in_hometax_file', message: 'in_hometax_file' };
  const impact = await impactOf({ businessId, clientId, sellerCountry, clientPatch });
  if (!impact.removed && !impact.added) return null;
  if (confirmed && Number(confirmed.removed) === impact.removed && Number(confirmed.added) === impact.added) return null;
  return { code: 'receipt_impact', message: 'receipt_impact', impact };
}

/** 고객 저장 문(PUT /api/clients)용 — 나라를 바꾸거나 사업자 → 개인일 때. null = 저장해도 된다 */
async function clientChangeBlock(client, patch, confirmed) {
  const businessId = Number(client.business_id);
  if (patch.country !== undefined) {
    const clientPatch = { country: patch.country, ...(patch.is_business !== undefined ? { is_business: patch.is_business } : {}) };
    const stop = await changeBlock({ businessId, clientId: client.id, from: client.country, to: patch.country, clientPatch, confirmed });
    if (stop) return stop;
  }
  // 사업자 → 개인도 홈택스 파일에 담긴 줄을 목록에서 뺄 수 있다
  if (patch.is_business === false && await openHometaxLines(businessId, client.id) > 0) return { code: 'in_hometax_file', message: 'in_hometax_file' };
  return null;
}

/** 저장 뒤 — 증빙 목록·배지와 프로젝트 단계를 다시 계산하게 한다(선발행 기본값 변경과 같은 신호) */
async function afterChange(req, businessId, clientId) {
  const io = req.app.get('io');
  if (io) io.to(`business:${businessId}`).emit('inbox:refresh', { reason: 'receipt_country', client_id: clientId || null });
  const { Invoice } = require('../models');
  const rows = await Invoice.findAll({ where: { business_id: businessId, project_id: { [Op.ne]: null }, ...(clientId ? { client_id: clientId } : {}) }, attributes: ['id', 'project_id'], raw: true });
  const engine = require('./projectStageEngine');
  for (const id of new Map(rows.map((r) => [r.project_id, r.id])).values()) await engine.onInvoiceChanged(id).catch((e) => console.warn('[receipt country] stage', e.message));
}

module.exports = { impactOf, openHometaxLines, changeBlock, clientChangeBlock, afterChange };
