// 고객 안내 메일 — 검증·만들기·다시 보내기·기록. 설계 docs/CLIENT_NOTICE_MAIL_DESIGN.md
//   ★ 여기서는 **한 통도 보내지 않는다** — 줄(queued)만 만들고 services/clientNoticeWorker 가 보낸다.
//   ★ 미리보기와 만들기가 같은 validateDraft 를 지난다(미리보기에서 통과한 것이 보내기에서 떨어지지 않게).
//   ★ 받는 사람 조건이 어긋나면 조용히 빼지 않고 명단과 함께 거절한다.
const { sequelize } = require('../config/database');
const { RecipientError, resolveRecipients } = require('./recipientResolve');
const quota = require('./clientNoticeQuota');
const optout = require('./clientNoticeOptout');
const { detectPromo } = require('./clientNoticePromo');
const { parseButtonUrl, guestTokenOf, looksLikeUrl, MAX_LABEL } = require('./clientNoticeUrl');
const { resolveHref, renderNotice } = require('./clientNoticeMail');
const { workspaceSender, SENDER_ATTRIBUTES } = require('./workspaceSender');

const MAX_SUBJECT = 120;
const MAX_BODY = 3000;
const MAX_BUTTONS = 2;
const MAX_ATTEMPT = 3;

class NoticeError extends Error {
  constructor(code, status = 400, extra = null) { super(code); this.code = code; this.status = status; this.extra = extra; }
}
const norm = (e) => String(e || '').trim().toLowerCase();
// eslint-disable-next-line no-control-regex
const oneLine = (v) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').replace(/\s+/g, ' ').trim();
// eslint-disable-next-line no-control-regex
const multiLine = (v) => String(v == null ? '' : v).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim();

async function loadBusiness(businessId) {
  const { Business } = require('../models');
  return Business.findByPk(businessId, { attributes: [...SENDER_ATTRIBUTES, 'default_language'] });
}

/** 이 워크스페이스가 지금 안내 메일을 쓸 수 있는가 — 까닭 코드 또는 null */
async function blockedReason(businessId, business) {
  if (quota.disabled()) return 'disabled';
  if (quota.wsBlocked(businessId)) return 'blocked';
  if ((await quota.limitsOf(businessId)).monthly <= 0) return 'free';
  if (!workspaceSender(business).replyTo) return 'reply_to';
  return null;
}
async function assertUsable(businessId, business) {
  if (!optout.hasSecret()) throw new NoticeError('notice_secret_missing', 500);
  const why = await blockedReason(businessId, business);
  if (why === 'disabled') throw new NoticeError('notice_disabled', 503);
  if (why === 'blocked') throw new NoticeError('notice_blocked', 403);
  if (why === 'free') throw new NoticeError('plan_required', 403);
  if (why === 'reply_to') throw new NoticeError('reply_to_required', 409);
}

/** 버튼 1개 검증 → 저장할 모양 {kind,label,ref_id?,url?} */
async function checkButton(user, businessId, raw, recipients) {
  const kind = raw && raw.kind;
  const label = oneLine(raw && raw.label);
  if (!['post', 'project', 'url'].includes(kind)) throw new NoticeError('button_invalid');
  if (!label) throw new NoticeError('button_label_required');
  if (Array.from(label).length > MAX_LABEL) throw new NoticeError('button_label_too_long', 400, { max: MAX_LABEL });
  if (looksLikeUrl(label)) throw new NoticeError('button_label_looks_like_url');

  if (kind === 'url') {
    const u = parseButtonUrl(raw.url);
    if (!u) throw new NoticeError('button_url_invalid');
    const token = guestTokenOf(u);
    if (token) {
      const { link } = (await require('./guest_link').resolveGuestToken(token)) || {};
      if (!link || Number(link.business_id) !== Number(businessId)) throw new NoticeError('guest_link_invalid');
      // 고객 한 사람의 방이 달린 링크를 여럿에게 뿌리지 않는다
      if (!['project_view', 'workspace'].includes(link.scope) && recipients.length > 1) throw new NoticeError('guest_link_personal');
    }
    return { kind, label, url: u.href };
  }

  const refId = Number(raw.ref_id);
  if (!Number.isInteger(refId) || refId <= 0) throw new NoticeError('button_invalid');
  if (kind === 'post') {
    const { Post } = require('../models');
    const post = await Post.findOne({ where: { id: refId, business_id: businessId } });
    if (!post || post.deleted_at) throw new NoticeError('post_not_found', 404);
    if (!(await require('./postAccess').canSharePost(user, post))) throw new NoticeError('post_forbidden', 403);
    const why = require('./shareOpenable').shareOpenReason('post', post);   // 공유 링크를 대신 만들지 않는다 — 사람이 문서 공유에서 만든다
    if (why) throw new NoticeError('post_not_openable', 409, { reason: why });
    return { kind, label, ref_id: refId, _post: post };
  }

  // project — 로그인해서 여는 앱 주소. 받는 사람 **전원**이 그 프로젝트에 연결되고 계정이 있어야 한다.
  const { Project, Client } = require('../models');
  const p = await Project.findOne({ where: { id: refId, business_id: businessId }, attributes: ['id', 'status'] });
  const visible = p && await require('../middleware/access_scope').userCanSeeProject(user.id, businessId, p.id, user.platform_role);
  if (!p || !visible) throw new NoticeError('project_not_found', 404);
  if (p.status === 'closed') throw new NoticeError('project_closed');
  const links = await require('./clientAccess').liveProjectLinks({ projectId: p.id, businessId });
  const byClient = new Set(links.map((l) => Number(l.client_id)).filter(Boolean));
  const byUser = new Set(links.map((l) => Number(l.contact_user_id)).filter(Boolean));
  const ids = recipients.map((r) => r.client_id).filter(Boolean);
  const clients = ids.length ? await Client.findAll({ where: { id: ids, business_id: businessId }, attributes: ['id', 'user_id'], raw: true }) : [];
  const userOf = new Map(clients.map((c) => [Number(c.id), Number(c.user_id) || null]));
  const bad = { not_linked: [], no_account: [], direct: [] };
  for (const r of recipients) {
    const cid = Number(r.client_id) || null;
    if (!cid) { bad.direct.push(r.email); continue; }
    const uid = userOf.get(cid);
    if (!uid) bad.no_account.push(cid);
    else if (!byUser.has(uid) && !byClient.has(cid)) bad.not_linked.push(cid);
  }
  if (bad.not_linked.length || bad.no_account.length || bad.direct.length) throw new NoticeError('project_button_recipients', 400, bad);
  return { kind, label, ref_id: refId };
}

/** 받는 사람 → 검증된 목록. 거절: 다른 워크스페이스·주소 없음·보관·막힌 주소·수신 거부·직접 주소 불가·너무 많음 */
async function checkRecipients(businessId, { client_ids: clientIds, emails }) {
  const lim = await quota.limitsOf(businessId);
  const direct = Array.isArray(emails) ? emails.filter((e) => String(e || '').trim()) : [];
  if (direct.length && !lim.directAllowed) throw new NoticeError('direct_not_allowed');
  let list;
  try {
    list = await resolveRecipients(businessId, { clientIds, emails: direct });
  } catch (e) {
    if (e instanceof RecipientError) throw new NoticeError(e.code, e.status, e.extra);
    throw e;
  }
  if (list.length > lim.perSend) throw new NoticeError('too_many_recipients', 400, { max: lim.perSend });
  const { Client } = require('../models');
  const ids = list.map((r) => r.client_id).filter(Boolean);
  if (ids.length) {
    const archived = await Client.findAll({ where: { id: ids, status: 'archived' }, attributes: ['id'], raw: true });
    if (archived.length) throw new NoticeError('client_archived', 400, { client_ids: archived.map((c) => c.id) });
  }
  const { emailBlockReason, isSingleAddress } = require('./emailService');
  const unusable = list.filter((r) => !isSingleAddress(norm(r.email)) || emailBlockReason(r.email));
  if (unusable.length) throw new NoticeError('invalid_email', 400, { emails: unusable.map((r) => r.email) });
  const stopped = await optout.optedOutSet(businessId, list.map((r) => norm(r.email)));
  if (stopped.size) throw new NoticeError('recipient_opted_out', 400, { emails: list.filter((r) => stopped.has(norm(r.email))).map((r) => r.email) });
  return list.map((r) => ({ ...r, email_norm: norm(r.email) }));
}

/** 미리보기·만들기 공통 검증 */
async function validateDraft(user, businessId, body) {
  const b = body || {};
  const business = await loadBusiness(businessId);
  if (!business) throw new NoticeError('not_found', 404);
  await assertUsable(businessId, business);

  const subject = oneLine(b.subject);
  const text = multiLine(b.body);
  if (!subject) throw new NoticeError('subject_required');
  if (Array.from(subject).length > MAX_SUBJECT) throw new NoticeError('subject_too_long', 400, { max: MAX_SUBJECT });
  // 앞의 기호·공백만 건너뛴다 — \W 는 한글도 포함해 «안내: PlanQ 사용 방법» 까지 막았다(Fable 2026-12-28)
  if (/^[^\p{L}\p{N}]*planq/iu.test(subject)) throw new NoticeError('subject_reserved');   // 플랫폼 공지인 척 막기
  if (!text) throw new NoticeError('body_required');
  if (Array.from(text).length > MAX_BODY) throw new NoticeError('body_too_long', 400, { max: MAX_BODY });
  const lang = ['ko', 'en'].includes(b.lang) ? b.lang : (business.default_language === 'en' ? 'en' : 'ko');

  const recipients = await checkRecipients(businessId, b);
  const rawButtons = Array.isArray(b.buttons) ? b.buttons : [];
  if (rawButtons.length > MAX_BUTTONS) throw new NoticeError('too_many_buttons', 400, { max: MAX_BUTTONS });
  const buttons = []; const hrefs = []; const notes = [];
  for (const raw of rawButtons) {
    // eslint-disable-next-line no-await-in-loop
    const { _post, ...btn } = await checkButton(user, businessId, raw, recipients);
    // eslint-disable-next-line no-await-in-loop
    const href = await resolveHref(btn, businessId);
    if (!href) throw new NoticeError('button_invalid');
    buttons.push(btn); hrefs.push({ ...btn, ...href });
    if (_post && _post.share_expires_at) notes.push({ code: 'post_expires', label: btn.label, at: _post.share_expires_at });
    if (_post && _post.share_password_hash) notes.push({ code: 'post_password', label: btn.label });
  }
  const frequent = await quota.tooFrequent(recipients.map((r) => r.email_norm));
  return {
    business, subject, body: text, lang, buttons, hrefs, notes,
    recipients: recipients.filter((r) => !frequent.has(r.email_norm)),
    excluded: recipients.filter((r) => frequent.has(r.email_norm)).map((r) => ({ ...r, reason: 'too_frequent' })),
    promo: detectPromo(subject, text, ...buttons.map((x) => x.label)),
  };
}

function assertQuota(snap, count) {
  const v = quota.verdict(snap, count);
  if (v) throw new NoticeError(v.code, v.status, v.extra || null);
}

async function preview(user, businessId, body) {
  const d = await validateDraft(user, businessId, body);
  if (!d.recipients.length) throw new NoticeError('no_recipients', 400, { excluded: d.excluded.map((r) => ({ email: r.email, reason: r.reason })) });
  assertQuota(await quota.snapshot(businessId), d.recipients.length);
  return {
    // 거부 열쇠 자리만 견본 — 나머지는 작업자가 보내는 것과 같은 함수
    //   로고만 화면용 주소로 — 메일 안 그림(cid:)은 브라우저가 못 연다
    html: renderNotice({ notice: { ...d, buttons: d.hrefs }, business: d.business, stopUrl: optout.pageUrl('preview') })
      .replace(`cid:${require('./emailService').LOGO_CID}`, '/email-logo.png'),
    subject: d.subject,
    recipients: d.recipients.map((r) => ({ email: r.email, name: r.display_name, client_id: r.client_id })),
    excluded: d.excluded.map((r) => ({ email: r.email, reason: r.reason })),
    buttons: d.hrefs.map((b) => ({ kind: b.kind, label: b.label, host: b.host || null })),
    promo: d.promo, notes: d.notes,
  };
}

/** @returns {Promise<{notice, created:boolean, draft?}>} */
async function create(user, businessId, body) {
  const { ClientNotice, ClientNoticeRecipient } = require('../models');
  const idem = String((body || {}).idempotency_key || '');
  if (!/^[\w-]{8,64}$/.test(idem)) throw new NoticeError('idempotency_key_required');
  const same = async () => {
    const n = await ClientNotice.findOne({ where: { idempotency_key: idem } });
    if (n && Number(n.business_id) !== Number(businessId)) throw new NoticeError('idempotency_key_required');
    return n;
  };
  const had = await same();
  if (had) return { notice: had, created: false };

  const d = await validateDraft(user, businessId, body);
  if (!d.recipients.length) throw new NoticeError('no_recipients', 400, { excluded: d.excluded.map((r) => ({ email: r.email, reason: r.reason })) });
  if (d.promo.flag && (body || {}).promo_ack !== true) throw new NoticeError('promo_ack_required', 400, { words: d.promo.words });

  try {
    const notice = await sequelize.transaction(async (transaction) => {
      // 한도 판정과 줄 만들기를 한 줄로 세운다(동시에 두 번 눌러 한도를 넘지 않게)
      await sequelize.query('SELECT id FROM businesses WHERE id = ? FOR UPDATE', { replacements: [businessId], transaction });
      assertQuota(await quota.snapshot(businessId), d.recipients.length);
      const now = new Date();
      const n = await ClientNotice.create({
        business_id: businessId, created_by: user.id, idempotency_key: idem, subject: d.subject, body: d.body, buttons: d.buttons,
        lang: d.lang, status: 'sending', recipient_count: d.recipients.length + d.excluded.length, promo_flag: d.promo.flag,
      }, { transaction });
      const row = (r, status, reason) => ({
        notice_id: n.id, business_id: businessId, client_id: r.client_id, email: r.email, email_norm: r.email_norm,
        display_name: r.display_name, status, reason, queued_at: now,
      });
      await ClientNoticeRecipient.bulkCreate([
        ...d.recipients.map((r) => row(r, 'queued', null)), ...d.excluded.map((r) => row(r, 'skipped', r.reason)),
      ], { transaction });
      return n;
    });
    return { notice, created: true, draft: d };
  } catch (e) {
    if (e.name === 'SequelizeUniqueConstraintError') { const n = await same(); if (n) return { notice: n, created: false }; }
    throw e;
  }
}

/** 다시 보내기 — 고르지 않으면 실패 전부. unknown(확인 못 함)은 id 로 고른 것만. */
async function resend(user, businessId, noticeId, recipientIds) {
  const { ClientNoticeRecipient, ClientNotice } = require('../models');
  const notice = await ClientNotice.findOne({ where: { id: Number(noticeId) || 0, business_id: businessId } });
  if (!notice) throw new NoticeError('not_found', 404);
  await assertUsable(businessId, await loadBusiness(businessId));
  const ids = Array.isArray(recipientIds) ? [...new Set(recipientIds.map(Number).filter((n) => Number.isInteger(n) && n > 0))] : null;
  const count = await sequelize.transaction(async (transaction) => {
    await sequelize.query('SELECT id FROM businesses WHERE id = ? FOR UPDATE', { replacements: [businessId], transaction });
    const rows = await ClientNoticeRecipient.findAll({
      where: { notice_id: notice.id, business_id: businessId, status: ids ? ['failed', 'unknown'] : 'failed', ...(ids ? { id: ids } : {}) },
      transaction, lock: transaction.LOCK.UPDATE,
    });
    if (!rows.length) throw new NoticeError('no_recipients', 400);
    if (rows.some((r) => r.attempt >= MAX_ATTEMPT)) throw new NoticeError('attempt_limit', 409, { max: MAX_ATTEMPT });
    const stopped = await optout.optedOutSet(businessId, rows.map((r) => r.email_norm));
    if (stopped.size) throw new NoticeError('recipient_opted_out', 400, { emails: rows.filter((r) => stopped.has(r.email_norm)).map((r) => r.email) });
    const frequent = await quota.tooFrequent(rows.map((r) => r.email_norm));
    if (frequent.size) throw new NoticeError('too_frequent', 409, { emails: rows.filter((r) => frequent.has(r.email_norm)).map((r) => r.email) });
    assertQuota(await quota.snapshot(businessId), rows.length);
    await ClientNoticeRecipient.update({ status: 'queued', reason: null, queued_at: new Date(), claimed_at: null },
      { where: { id: rows.map((r) => r.id), status: ['failed', 'unknown'] }, transaction });
    await notice.update({ status: 'sending', stop_reason: null, finished_at: null }, { transaction });
    return rows.length;
  });
  return { notice, count };
}

const STATUSES = ['queued', 'sending', 'sent', 'failed', 'unknown', 'skipped'];
async function countsOf(noticeIds) {
  const out = new Map(noticeIds.map((id) => [Number(id), { total: 0, ...Object.fromEntries(STATUSES.map((s) => [s, 0])) }]));
  if (!noticeIds.length) return out;
  const [rows] = await sequelize.query('SELECT notice_id, status, COUNT(*) n FROM client_notice_recipients WHERE notice_id IN (:ids) GROUP BY notice_id, status', { replacements: { ids: noticeIds } });
  for (const r of rows) { const c = out.get(Number(r.notice_id)); c[r.status] = Number(r.n); c.total += Number(r.n); }
  return out;
}

async function list(businessId, { limit, offset }) {
  const { ClientNotice, User } = require('../models');
  const { rows, count } = await ClientNotice.findAndCountAll({ where: { business_id: businessId }, order: [['id', 'DESC']], limit, offset });
  const counts = await countsOf(rows.map((n) => n.id));
  const uids = [...new Set(rows.map((n) => n.created_by))];
  const users = uids.length ? await User.findAll({ where: { id: uids }, attributes: ['id', 'name'], raw: true }) : [];
  const { getMemberDisplayName } = require('./displayName');
  const names = new Map();
  for (const u of users) {
    // eslint-disable-next-line no-await-in-loop
    names.set(u.id, (await getMemberDisplayName(businessId, u.id, u.name)).name || u.name);
  }
  return {
    count,
    items: rows.map((n) => ({
      id: n.id, subject: n.subject, status: n.status, stop_reason: n.stop_reason, created_at: n.createdAt,
      created_by_name: names.get(n.created_by) || null, counts: counts.get(n.id),
    })),
  };
}

async function detail(businessId, id) {
  const { ClientNotice, ClientNoticeRecipient } = require('../models');
  const n = await ClientNotice.findOne({ where: { id: Number(id) || 0, business_id: businessId } });
  if (!n) throw new NoticeError('not_found', 404);
  const rs = await ClientNoticeRecipient.findAll({ where: { notice_id: n.id }, order: [['id', 'ASC']] });
  return {
    id: n.id, subject: n.subject, status: n.status, stop_reason: n.stop_reason, created_at: n.createdAt, body: n.body, lang: n.lang,
    buttons: n.buttons, counts: (await countsOf([n.id])).get(n.id),
    recipients: rs.map((r) => ({
      id: r.id, email: r.email, display_name: r.display_name, status: r.status, reason: r.reason, sent_at: r.sent_at, can_resend: r.attempt < MAX_ATTEMPT,
    })),
  };
}

async function candidates(user, businessId, projectId) {
  const r = await require('./recipientCandidates').listRecipientCandidates(user, businessId, projectId);
  if (!r) throw new NoticeError('project_not_found', 404);
  const business = await loadBusiness(businessId);
  const { emailBlockReason } = require('./emailService');
  const stopped = await optout.optedOutSet(businessId, null);
  const snap = await quota.snapshot(businessId);
  const s = workspaceSender(business);
  return {
    clients: r.clients.map((c) => {
      const email = c.email && !emailBlockReason(c.email) ? c.email : null;   // 게스트 가짜 주소 등 못 보내는 주소는 «이메일 없음»
      return { id: c.id, name: c.name, company: c.company, email, has_account: c.has_account, opted_out: !!email && stopped.has(norm(email)) };
    }),
    projects: r.projects,
    quota: { month_limit: snap.monthly, month_used: snap.monthUsed, day_left: snap.dayLeft, per_send_max: snap.perSend, platform_ok: snap.platformLeft > 0 },
    direct_allowed: snap.directAllowed,
    sender: { from_name: s.fromName || null, reply_to: s.replyTo || null },
    default_lang: business.default_language === 'en' ? 'en' : 'ko',
    blocked: await blockedReason(businessId, business),
  };
}

module.exports = { NoticeError, validateDraft, preview, create, resend, list, detail, candidates, assertUsable, loadBusiness };
