// 시험용 1회용 워크스페이스 — 만들고 끝나면(실패해도) 딸린 행까지 지운다. 개발 DB 에서만 돈다.
const M = require('../../models'); const { sequelize } = require('../../config/database');

async function drop(id) {
  await sequelize.transaction(async (t) => {
    const q = (sql, rep = []) => sequelize.query(sql, { replacements: rep, transaction: t });
    await q('SET FOREIGN_KEY_CHECKS = 0');
    const [cols] = await q(`SELECT c.TABLE_NAME t FROM information_schema.COLUMNS c JOIN information_schema.TABLES tb USING (TABLE_SCHEMA, TABLE_NAME)
      WHERE c.TABLE_SCHEMA = DATABASE() AND c.COLUMN_NAME = 'business_id' AND tb.TABLE_TYPE = 'BASE TABLE'`);
    for (const { t: tb } of cols) await q(`DELETE FROM \`${tb}\` WHERE business_id = ?`, [id]);
    await q('DELETE FROM businesses WHERE id = ?', [id]);
    await q('SET FOREIGN_KEY_CHECKS = 1');
  });
}

async function withTempBiz(fn) {
  if (process.env.NODE_ENV === 'production' || !/dev/.test(sequelize.config.database)) throw new Error('개발 DB 에서만');
  const owner = await M.User.findOne({ where: { email: 'owner@test.planq.kr' } });
  const made = []; const stamp = `${Date.now().toString(36)}${process.pid}`;
  const make = async (attrs = {}) => {
    const b = await M.Business.create({ name: `[check] ${stamp}`, slug: `chk-${stamp}-${made.length}`, owner_id: owner.id, plan: 'basic', subscription_status: 'active', ...attrs });
    made.push(b.id);
    await M.BusinessMember.create({ business_id: b.id, user_id: owner.id, role: 'owner' });
    return b;
  };
  try { return await fn(make, { owner, stamp }); } finally { for (const id of made) await drop(id).catch((e) => console.warn('[tempBiz] 정리 실패', id, e.message)); }
}
module.exports = { withTempBiz };
