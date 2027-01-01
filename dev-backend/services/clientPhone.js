// services/clientPhone.js — 고객 전화로 찾기 (전화 칸이 암호화돼 SQL LIKE 가 안 된다 · D165)
'use strict';

const { Op } = require('sequelize');
const { indexCandidates } = require('./sealedAttrs');

const MAX = 5000;
const digits = (v) => String(v || '').replace(/\D/g, '');

/** 검색어가 전화 조각이면 그 고객 id 들, 아니면 []. 숫자 3자 이상이고 숫자·+-(). 뿐일 때만 — 그 회사 행을 풀어 거른다. */
async function idsByPhoneFragment(businessId, q) {
  const text = String(q || '').trim();
  const want = digits(text);
  if (want.length < 3 || !/^[\d+\-(). ]+$/.test(text)) return [];
  const { Client } = require('../models');
  const rows = await Client.findAll({ where: { business_id: businessId, phone: { [Op.ne]: null } }, attributes: ['id', 'phone'], order: [['id', 'DESC']], limit: MAX + 1 });
  if (rows.length > MAX) {
    console.warn(`[clientPhone] 워크스페이스 ${businessId}: 전화 있는 고객이 ${MAX} 초과 — 번호 전체 일치로만 찾는다`);
    const hit = await Client.findAll({ where: { business_id: businessId, phone_bidx: { [Op.in]: indexCandidates('clients.phone', text) } }, attributes: ['id'] });
    return hit.map((r) => r.id);
  }
  return rows.filter((r) => digits(r.phone).includes(want)).map((r) => r.id);
}

/** 같은 번호의 고객 — 가장 오래된 한 명 */
async function findClientByPhone(businessId, phone) {
  const { Client } = require('../models');
  return Client.findOne({ where: { business_id: businessId, phone_bidx: { [Op.in]: indexCandidates('clients.phone', phone) } }, order: [['id', 'ASC']] });
}

/** 담당자(휴대폰·전화)가 같은 번호인 고객 id 들 */
async function clientIdsByContactPhone(businessId, phone) {
  const { ClientContact } = require('../models');
  const rows = await ClientContact.findAll({
    where: { business_id: businessId, [Op.or]: [
      { mobile_bidx: { [Op.in]: indexCandidates('client_contacts.mobile', phone) } },
      { phone_bidx: { [Op.in]: indexCandidates('client_contacts.phone', phone) } },
    ] },
    attributes: ['client_id'], raw: true,
  });
  return [...new Set(rows.map((r) => Number(r.client_id)))];
}

module.exports = { idsByPhoneFragment, findClientByPhone, clientIdsByContactPhone };
