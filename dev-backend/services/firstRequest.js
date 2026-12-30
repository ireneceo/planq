// 첫날 3단계(/first) 상태 — 쓰는 문 한 곳 (docs/FIRST_DAY_DESIGN.md §3)
//   NULL = 옛 워크스페이스(절대 안 뜬다) · pending = 새로 만든 곳 · done = 첫 부탁이 할 일이 됨 · skipped = «나중에»
const { Op } = require('sequelize');

/** 사람이 만든 업무가 하나라도 있나 — Cue·시스템 계정이 만든 것은 첫 부탁이 아니다 */
async function hasHumanTask(businessId) {
  const { Task, User } = require('../models');
  const row = await Task.findOne({
    where: { business_id: businessId }, attributes: ['id'],
    include: [{ model: User, as: 'creator', attributes: [], required: true, where: { is_ai: { [Op.not]: true } } }],
  });
  return !!row;
}

async function markDone(businessId) {
  const { Business } = require('../models');
  const [n] = await Business.update({ first_request: 'done' }, { where: { id: businessId, first_request: { [Op.in]: ['pending', 'skipped'] } } });
  return n > 0;
}

async function skip(businessId) {
  const { Business } = require('../models');
  const [n] = await Business.update({ first_request: 'skipped' }, { where: { id: businessId, first_request: 'pending' } });
  return n > 0;
}

/** 지금 상태 — 다른 길로 이미 업무를 만들었으면 done 으로 맞춘다 */
async function state(businessId) {
  const { Business } = require('../models');
  const biz = await Business.findByPk(businessId, { attributes: ['id', 'first_request'] });
  if (!biz) return null;
  if (['pending', 'skipped'].includes(biz.first_request) && await hasHumanTask(businessId)) { await markDone(businessId); return 'done'; }
  return biz.first_request || null;
}

module.exports = { state, skip, markDone, hasHumanTask };
