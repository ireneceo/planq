// services/postClients.js — 문서 ↔ 고객 이름표를 읽고 쓰는 문 한 곳 (2026-12-29 · D137 · docs/LINK_SUGGEST_DESIGN.md §2.1·2.3)
//   ★ 이름표는 문서를 **열어 주지 않는다**. 목록은 늘 보는 사람의 문서 술어로 거르고, 제목을 어디에도 복사해 두지 않는다.
const { Op } = require('sequelize');
const { postListWhereByLevel, canAccessPostByLevel } = require('../middleware/access_scope');

class PostClientError extends Error {
  constructor(code, status) { super(code); this.code = code; this.status = status; }
}

/** 이 사람이 문서 목록에서 보는 것 — routes/posts 목록과 같은 두 조건(공개 범위 + 남의 임시저장 제외). */
function readableWhere(scope) {
  return { [Op.and]: [postListWhereByLevel(scope), { [Op.or]: [{ status: { [Op.ne]: 'draft' } }, { author_id: scope.userId }] }] };
}

async function listForClient(businessId, clientId, scope) {
  const { Post, PostClient } = require('../models');
  const links = await PostClient.findAll({ where: { business_id: businessId, client_id: clientId }, attributes: ['post_id'], order: [['id', 'DESC']], limit: 500, raw: true });
  if (!links.length) return [];
  const rows = await Post.findAll({
    where: { [Op.and]: [readableWhere(scope), { business_id: businessId, id: { [Op.in]: links.map((l) => l.post_id) } }] },
    attributes: ['id', 'title'],
  });
  const by = new Map(rows.map((r) => [r.id, r]));
  return links.map((l) => by.get(l.post_id)).filter(Boolean).map((p) => ({ id: p.id, title: p.title }));
}

/** 볼 수 있는 문서만 — 못 보는 문서와 없는 문서는 같은 답(404)이다. */
async function readablePost(businessId, postId, scope) {
  const { Post } = require('../models');
  const id = Number(postId);
  const p = Number.isInteger(id) && id > 0 ? await Post.findOne({ where: { id, business_id: businessId } }) : null;
  if (!p || (p.status === 'draft' && Number(p.author_id) !== Number(scope.userId)) || !(await canAccessPostByLevel(scope.userId, p, scope))) {
    throw new PostClientError('post_not_found', 404);
  }
  return p;
}

async function link({ businessId, clientId, postId, scope, via = 'manual' }) {
  const { PostClient } = require('../models');
  const p = await readablePost(businessId, postId, scope);
  const [, created] = await PostClient.findOrCreate({
    where: { post_id: p.id, client_id: clientId },
    defaults: { business_id: businessId, created_by: scope.userId, via: via === 'suggest' ? 'suggest' : 'manual' },
  });
  return { post: p, created };
}

async function unlink({ businessId, clientId, postId, scope }) {
  const { PostClient } = require('../models');
  const p = await readablePost(businessId, postId, scope);
  return { post: p, removed: await PostClient.destroy({ where: { business_id: businessId, client_id: clientId, post_id: p.id } }) };
}

module.exports = { PostClientError, readableWhere, readablePost, listForClient, link, unlink };
