// 가짜 노션 이사(source='notion-test')가 dev 시험 워크스페이스(ws 6)에 남긴 것만 치운다 — notion-import.js · notion-serve.js 가 같이 쓴다
const M = require('../../models');
const { sequelize } = require('../../config/database');

async function clean(userIds) {
  if (process.env.NODE_ENV === 'production') throw new Error('개발에서만 돈다');
  const [all] = await sequelize.query("SELECT id FROM import_jobs WHERE source = 'notion-test'"); const ids = all.map((x) => x.id);
  if (ids.length) {
    const [t] = await sequelize.query("SELECT target_type t, target_id id FROM import_items WHERE job_id IN (?) AND target_id IS NOT NULL", { replacements: [ids] });
    const posts = [...new Set(t.filter((x) => x.t === 'post').map((x) => x.id))]; const files = [...new Set(t.filter((x) => x.t === 'file').map((x) => x.id))];
    if (posts.length) { const recs = (await M.Post.findAll({ where: { id: posts }, paranoid: false, attributes: ['q_record_id'], raw: true })).map((x) => x.q_record_id).filter(Boolean); await M.PostAttachment.destroy({ where: { post_id: posts } }); await M.Post.destroy({ where: { id: posts }, force: true }); if (recs.length) { await M.QRecordRow.destroy({ where: { q_record_id: recs } }); await M.QRecord.destroy({ where: { id: recs } }); } }
    for (const f of await M.File.findAll({ where: { id: files } , paranoid: false })) { try { require('fs').unlinkSync(f.file_path); } catch { /* 없음 */ } await f.destroy({ force: true }); }
    await M.ImportJob.destroy({ where: { id: ids } });
  }
  await sequelize.query("DELETE FROM post_categories WHERE business_id = 6 AND name = '회사 위키'");
  await sequelize.query("DELETE FROM file_folders WHERE business_id = 6 AND name IN ('노션에서 옮긴 파일','Moved from Notion')");
  await sequelize.query("DELETE FROM onboarding_events WHERE kind LIKE 'import%' AND user_id IN (?)", { replacements: [userIds] });
  await sequelize.query("DELETE FROM notifications WHERE entity_type = 'import_job' AND business_id = 6").catch(() => {});
}
module.exports = { clean };
