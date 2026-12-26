// Cue 에이전트 — 실행 기록에 남은 «읽은 자료» 번호에 지금 이름을 단다 (6단계 설계 §5-4 · Fable 6-4 지적 B2)
//   기록에는 종류·번호만 있다(제목 사본 금지) → 볼 때마다 «보는 사람» 의 읽기 판정을 거쳐 이름을 읽는다.
//   ★ 판정은 각 화면과 같은 함수만 부른다(여기 새 술어를 만들지 않는다). 못 보면 name = null — «볼 수 없는 자료».
'use strict';
const { Op } = require('sequelize');

const cut = (s) => { const v = String(s || '').trim(); return v ? v.slice(0, 120) : null; };

/** items: [{kind, id}] → Map('kind:id' → 이름|null) */
async function namesFor({ businessId, userId, platformRole, items }) {
  const M = require('../../models');
  const A = require('../../middleware/access_scope');
  const out = new Map();
  const by = new Map();
  for (const x of items) { const id = Number(x.id); if (Number.isInteger(id) && id > 0) { if (!by.has(x.kind)) by.set(x.kind, new Set()); by.get(x.kind).add(id); } }
  if (!by.size) return out;
  const scope = await A.getUserScope(userId, businessId, platformRole);
  const where = (kind) => ({ id: [...by.get(kind)], business_id: businessId });
  const each = async (kind, rows, can, name) => { for (const r of rows) if (await can(r)) out.set(`${kind}:${Number(r.id)}`, cut(name(r))); };

  if (by.has('task')) await each('task', await M.Task.findAll({ where: where('task') }), (r) => A.canAccessTask(userId, r, scope), (r) => r.title);
  if (by.has('project')) await each('project', await M.Project.findAll({ where: where('project') }), (r) => A.canAccessProject(userId, r, scope), (r) => r.name);
  if (by.has('client')) await each('client', A.isWorkspaceAdmin(scope) ? await M.Client.findAll({ where: where('client'), attributes: ['id', 'display_name', 'company_name'] }) : [], () => true, (r) => r.display_name || r.company_name);
  if (by.has('document')) { const { canReadPost } = require('../postAccess'); await each('document', await M.Post.findAll({ where: where('document') }), (r) => canReadPost({ id: userId, platform_role: platformRole }, r), (r) => r.title); }
  if (by.has('knowledge')) await each('knowledge', await M.KbDocument.findAll({ where: where('knowledge') }), (r) => A.canAccessKbDocumentByLevel(userId, r, scope), (r) => r.title);
  if (by.has('file')) await each('file', await M.File.findAll({ where: { ...where('file'), deleted_at: null } }), (r) => A.canAccessFileByLevel(userId, r, scope), (r) => r.file_name);
  if (by.has('event')) {
    const may = await A.calendarListWhere(userId, businessId, scope);
    if (may) await each('event', await M.CalendarEvent.findAll({ where: { [Op.and]: [may, where('event')] }, attributes: ['id', 'title'] }), () => true, (r) => r.title);
  }
  // platformroom-exempt: 세지 않는다 — 이미 읽은 번호의 이름을 canAccessConversation 으로 거른다
  if (by.has('chat_room')) await each('chat_room', await M.Conversation.findAll({ where: where('chat_room') }), (r) => A.canAccessConversation(userId, r, scope), (r) => r.title);
  if (by.has('mail_thread') || by.has('mail_message')) {
    const accounts = await require('../mailIdentity').accessibleAccountIds(businessId, userId);
    const msgs = by.has('mail_message') ? await M.EmailMessage.findAll({ where: where('mail_message'), attributes: ['id', 'thread_id'] }) : [];
    const want = [...(by.get('mail_thread') || []), ...msgs.map((m) => Number(m.thread_id))];
    const threads = accounts.length && want.length ? await M.EmailThread.findAll({ where: { id: want, business_id: businessId, account_id: { [Op.in]: accounts } }, attributes: ['id', 'subject'] }) : [];
    const subj = new Map(threads.map((t) => [Number(t.id), cut(t.subject)]));
    for (const id of by.get('mail_thread') || []) if (subj.has(id)) out.set(`mail_thread:${id}`, subj.get(id));
    for (const m of msgs) if (subj.has(Number(m.thread_id))) out.set(`mail_message:${Number(m.id)}`, subj.get(Number(m.thread_id)));
  }
  if (by.has('meeting_note')) {
    const { readNote } = require('../qnoteContext');   // 다른 프로그램(q-note)에 묻는다 — 한 화면에서 많아야 10건
    await Promise.all([...by.get('meeting_note')].slice(0, 10).map(async (id) => {
      const r = await readNote({ businessId, userId, sessionId: id, maxChars: 100 });
      if (r.status === 'ok') out.set(`meeting_note:${id}`, cut(r.note.title));
    }));
  }
  return out;
}

module.exports = { namesFor };
