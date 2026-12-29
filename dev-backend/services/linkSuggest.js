// services/linkSuggest.js — «연결 제안» 판정 한 곳 (2026-12-29 · D137 · docs/LINK_SUGGEST_DESIGN.md §2.2 · Fable 설계)
//
// Irene: *"연결해버리면 다 공유되니까 안되지만 물어보는 건 가능하지 않아? 고객이랑 문서랑 이름이 같고 그러면..."*
//
// ★ 여기는 **판정만** 한다(쓰기 없음). 자동으로 붙이는 것은 mailLink 의 «주소 완전일치» 하나뿐이고, 이름·회사 도메인은 **묻기만** 한다.
// ★ 저장하지 않고 열 때 계산한다 — 보는 사람마다 볼 수 있는 메일함·문서가 달라, 저장한 후보는 건수만으로도 샌다.
// ★ 메일 **제목·본문으로는 대조하지 않는다** — 국세청 메일·PlanQ 알림이 걸리는 원인이 그것이다.
// ★ 단서·문턱을 바꾸는 것은 판정 조건 변경이다(Fable design/decision).
const { Op } = require('sequelize');
const { sequelize } = require('../config/database');

const MAIL_DAYS = 180;
const MAX_ROWS = 20;
const BODY_HITS = 2;
const PREFILTER = 200;

// ─── 이름 열쇠 ───────────────────────────────────────────────
const CORP = /\(주\)|\(유\)|\(재\)|\(사\)|㈜|㈔|주식회사|유한회사|유한책임회사|(?<=[\s,.])(?:inc|co|ltd|llc|corp|corporation|limited|pte|sdn|bhd|gmbh)(?=[\s,.]|$)[.,]*/gi;
// 이것만으로 된 이름은 열쇠가 아니다 — 어느 문서에나 나온다
const GENERIC = ['비즈니스', '스튜디오', '컨설팅', '마케팅', '서비스', '디자인', '코리아', '글로벌', '그룹', '컴퍼니', '센터', '운영', '관리', '회사', '개발', '교육',
  'company', 'business', 'marketing', 'consulting', 'services', 'service', 'design', 'global', 'studio', 'center', 'group', 'korea', 'office', 'team', 'the'];
const SURNAMES = '김이박최정강조윤장임한오서신권황안송류유홍전고문양손배백허남심노하곽성차주우구민진지엄채원천방공현함변염여추도소석선설마길연위표명기왕금옥육인맹탁국';
const HONORIFIC = /\s*(님|씨|대표님?|이사님?|부장님?|과장님?|차장님?|대리님?|팀장님?|실장님?|원장님?|사장님?|선생님?)$/;
const isLatin = (s) => /^[\x00-\x7f]+$/.test(s);
const nfc = (s) => String(s || '').normalize('NFC');

/** 비교용 정규화 — 법인 표기·공백·끝 숫자를 뺀 소문자. */
function normName(s) {
  return nfc(s).toLowerCase().replace(CORP, ' ').replace(/[\s"'“”‘’]+/g, '').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '').replace(/\d+$/, '');
}

/** 사람 이름 모양인가 — 헷갈리면 사람으로 본다(열쇠 없음 = 묻지 않음). */
function looksPerson(name) {
  const s = nfc(name).trim().replace(HONORIFIC, '').trim();
  if (!s) return true;
  if (/^[가-힣]{2,3}$/.test(s)) return SURNAMES.includes(s[0]);
  if (/^(남궁|황보|제갈|선우|독고|사공|서문)[가-힣]{1,2}$/.test(s)) return true;
  // 로마자 표시명은 법인 표기가 있을 때만 회사로 본다(«Bluebird» 와 «Suran» 은 글자로 갈리지 않는다)
  if (isLatin(s)) { CORP.lastIndex = 0; return !CORP.test(s); }
  return false;
}

function usableKey(raw) {
  const k = normName(raw);
  if (!k) return null;
  if (/[가-힣]/.test(k) ? [...k].length < 3 : [...k].length < 4) return null;
  let rest = k;
  for (const g of GENERIC) rest = rest.split(g).join('');
  return rest ? k : null;
}

function rawKeyOf(client) {
  if (nfc(client.company_name).trim()) return usableKey(client.company_name);
  const dn = nfc(client.display_name).trim();
  return dn && !looksPerson(dn) ? usableKey(dn) : null;
}

const overlap = (a, b) => a.includes(b) || b.includes(a);
const domainOf = (a) => String(a || '').toLowerCase().trim().split('@')[1] || '';
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** 글 안에서 열쇠 찾기 — 띄어쓰기는 무시, 로마자는 낱말 경계를 지킨다(«tara» 가 «guitarannual» 에 안 걸리게). */
function countKey(text, key, cap = BODY_HITS) {
  if (!text || !key) return 0;
  const body = [...key].map(esc).join('\\s*');
  const re = new RegExp(isLatin(key) ? `(?<![a-z0-9])${body}(?![a-z0-9])` : body, 'gi');
  let n = 0;
  const s = nfc(text);
  while (n < cap && re.exec(s)) n += 1;
  return n;
}
function hasAddress(text, addr) {
  if (!text || !addr) return false;
  return new RegExp(`(?<![a-z0-9._%+-])${esc(addr)}(?![a-z0-9-]|\\.[a-z0-9])`, 'i').test(nfc(text));
}

/** 문서 한 건 ↔ 고객 한 명의 단서. @returns {'title'|'address'|'body'|null} */
function postReason(post, key, addrs) {
  if (key && countKey(post.title, key, 1)) return 'title';
  if ((addrs || []).some((a) => hasAddress(post.content_text, a))) return 'address';
  if (key && countKey(post.content_text, key) >= BODY_HITS) return 'body';
  return null;
}

// ─── 워크스페이스 색인(고객 열쇠·도메인 주인) ────────────
//   캐시하지 않는다 — 작은 조회 네 개뿐이고, 묵은 색인이면 방금 등록한 고객에게 제안이 안 떠 «등록 → 계약서 연결» 이 끊긴다.

async function buildIndex(businessId) {
  const { Client, ClientContact, Business } = require('../models');
  const biz = Number(businessId);
  const [clients, contacts, b, members] = await Promise.all([
    Client.findAll({ where: { business_id: biz, status: { [Op.ne]: 'archived' } },
      attributes: ['id', 'display_name', 'company_name', 'invite_email', 'billing_contact_email', 'email_aliases'], raw: true }),
    ClientContact.findAll({ where: { business_id: biz, email: { [Op.ne]: null } }, attributes: ['client_id', 'email'], raw: true }),
    Business.findByPk(biz, { attributes: ['name', 'brand_name', 'brand_name_en', 'legal_name', 'legal_name_en'], raw: true }),
    sequelize.query(`SELECT LOWER(TRIM(u.email)) e FROM business_members bm JOIN users u ON u.id = bm.user_id
      WHERE bm.business_id = ? AND bm.removed_at IS NULL AND u.email IS NOT NULL`, { replacements: [biz], type: sequelize.QueryTypes.SELECT }),
  ]);
  const { FREE_MAIL_DOMAIN } = require('./emailTriage');
  const mailLink = require('./mailLink');
  const own = new Set([...(await mailLink.ownAddressSet(biz)), ...members.map((m) => m.e)]);
  const ownDomains = new Set([...own].map(domainOf).filter(Boolean));
  const ownNames = b ? Object.values(b).map(normName).filter((k) => k.length >= 2) : [];

  const byId = new Map();
  const jsonList = (v) => { if (Array.isArray(v)) return v; try { const p = JSON.parse(v || '[]'); return Array.isArray(p) ? p : []; } catch { return []; } };
  for (const c of clients) {
    byId.set(c.id, {
      id: c.id, name: c.display_name || c.company_name || null, company: c.company_name || null, key: rawKeyOf(c),
      addrs: mailLink.normalizeAddresses([c.invite_email, c.billing_contact_email, ...jsonList(c.email_aliases)]),
    });
  }
  for (const r of contacts) {
    const c = byId.get(Number(r.client_id));
    if (c) c.addrs = mailLink.normalizeAddresses([...c.addrs, r.email]);
  }
  const all = [...byId.values()];
  // 자기 회사 이름 · 주인이 둘인 이름은 열쇠가 아니다
  const raw = all.filter((c) => c.key).map((c) => ({ id: c.id, key: c.key }));
  for (const c of all) {
    if (!c.key) continue;
    if (ownNames.some((o) => overlap(o, c.key)) || raw.some((r) => r.id !== c.id && overlap(r.key, c.key))) c.key = null;
  }
  const domains = new Map();
  for (const c of all) {
    // 우리 주소와 같은 고객 주소는 단서가 아니다
    c.addrs = c.addrs.filter((a) => !own.has(a));
    for (const d of new Set(c.addrs.map(domainOf))) {
      if (!d || FREE_MAIL_DOMAIN.test(d) || ownDomains.has(d)) continue;
      if (!domains.has(d)) domains.set(d, new Set());
      domains.get(d).add(c.id);
    }
  }
  return { byId, domains, own, ownDomains };
}

/** 보낸 사람(주소·이름) → 물어볼 고객 하나. 도메인과 이름이 서로 다른 고객을 가리키면 묻지 않는다. */
function senderMatch(idx, email, fromName) {
  const a = String(email || '').toLowerCase().trim();
  if (!a.includes('@') || idx.own.has(a) || idx.ownDomains.has(domainOf(a))) return null;
  if (require('./emailTriage').isAutomatedSenderAddress(a)) return null;
  const owners = idx.domains.get(domainOf(a));
  const byDomain = owners && owners.size === 1 ? [...owners][0] : null;
  const n = normName(fromName);
  const named = n ? [...idx.byId.values()].filter((c) => c.key && c.key === n) : [];
  const byName = named.length === 1 ? named[0].id : null;
  if (byDomain && byName && byDomain !== byName) return null;
  const id = byDomain || byName;
  return id ? { clientId: id, reason: byDomain ? 'domain' : 'name' } : null;
}

/** 이미 어느 고객의 주소로 등록돼 있으면 묻지 않는다(주소가 이미 답이거나, 사람이 일부러 뗀 것이다). */
async function addressTaken(businessId, email) {
  return (await require('./mailLink').claimantsOfAddress(businessId, email)).ids.length > 0;
}

/** 이 고객에 대해 [아니요] 한 메일의 보낸 주소들 — 같은 사람의 다른 메일로 다시 묻지 않는다. */
async function dismissedAddresses(businessId, clientId) {
  const rows = await sequelize.query(
    `SELECT DISTINCT LOWER(TRIM(m.from_email)) e FROM link_suggest_dismissals d
       JOIN email_messages m ON m.thread_id = d.source_id AND m.business_id = d.business_id AND m.direction = 'inbound'
      WHERE d.business_id = :b AND d.client_id = :c AND d.source_type = 'email_thread'`,
    { replacements: { b: Number(businessId), c: Number(clientId) }, type: sequelize.QueryTypes.SELECT });
  return new Set(rows.map((r) => r.e));
}

/** 메일 한 통(스레드) → 제안 최대 1건. 메일함을 볼 수 있나·Q sale 메뉴는 부르는 쪽(라우트)이 먼저 본다. */
async function forThread(businessId, thread) {
  if (!thread || thread.client_id || thread.status === 'spam') return null;
  if (!thread.last_message_at || new Date(thread.last_message_at).getTime() < Date.now() - MAIL_DAYS * 86400000) return null;
  const { EmailMessage, LinkSuggestDismissal } = require('../models');
  if (await LinkSuggestDismissal.count({ where: { business_id: businessId, source_type: 'email_thread', source_id: thread.id } })) return null;
  const last = await EmailMessage.findOne({
    where: { business_id: businessId, thread_id: thread.id, direction: 'inbound' },
    attributes: ['from_email', 'from_name'], order: [['sent_at', 'DESC'], ['id', 'DESC']], raw: true,
  });
  if (!last || !last.from_email) return null;
  const idx = await buildIndex(businessId);
  const m = senderMatch(idx, last.from_email, last.from_name);
  if (!m) return null;
  const email = String(last.from_email).toLowerCase().trim();
  if (await addressTaken(businessId, email)) return null;
  if ((await dismissedAddresses(businessId, m.clientId)).has(email)) return null;
  const c = idx.byId.get(m.clientId);
  return { client: { id: c.id, name: c.name || c.company, company: c.company }, reason: m.reason, address: email, from_name: last.from_name || null };
}

/** 고객 상세 — 아직 안 붙은 메일(보낸 주소 단위 한 줄). accountIds = 보는 사람이 볼 수 있는 메일함. */
async function mailsForClient(businessId, clientId, accountIds, idx) {
  if (!accountIds || !accountIds.length) return [];
  const c = idx.byId.get(Number(clientId));
  if (!c) return [];
  const doms = [...idx.domains].filter(([, s]) => s.size === 1 && s.has(c.id)).map(([d]) => d);
  if (!doms.length && !c.key) return [];
  const conds = [];
  if (doms.length) conds.push("LOWER(SUBSTRING_INDEX(m.from_email, '@', -1)) IN (:doms)");
  if (c.key) conds.push("REPLACE(m.from_name, ' ', '') LIKE :like");
  const rows = await sequelize.query(
    `SELECT t.id thread_id, t.subject, t.last_message_at at, LOWER(TRIM(m.from_email)) email, m.from_name
       FROM email_messages m JOIN email_threads t ON t.id = m.thread_id
      WHERE t.business_id = :b AND m.business_id = :b AND t.client_id IS NULL AND t.status <> 'spam'
        AND t.account_id IN (:accts) AND t.last_message_at >= :since AND m.direction = 'inbound' AND (${conds.join(' OR ')})
      ORDER BY t.last_message_at DESC, m.id DESC LIMIT 1000`,
    { replacements: { b: Number(businessId), accts: accountIds, since: new Date(Date.now() - MAIL_DAYS * 86400000), doms,
      like: `%${String(c.key || '').replace(/[\\%_]/g, (x) => `\\${x}`)}%` }, type: sequelize.QueryTypes.SELECT });
  const no = await dismissedAddresses(businessId, c.id);
  const seen = new Map();
  for (const r of rows) {
    if (!r.email || seen.has(r.email) || no.has(r.email)) continue;
    const m = senderMatch(idx, r.email, r.from_name);
    if (!m || m.clientId !== c.id) continue;
    if (await addressTaken(businessId, r.email)) { seen.set(r.email, null); continue; }
    seen.set(r.email, { thread_id: r.thread_id, address: r.email, from_name: r.from_name || null, subject: r.subject || null, at: r.at, reason: m.reason });
    if ([...seen.values()].filter(Boolean).length >= MAX_ROWS) break;
  }
  return [...seen.values()].filter(Boolean);
}

/** 고객 상세 — 이름·주소가 든 문서. scope 가 볼 수 있는 것만(문서 목록과 같은 술어). */
async function postsForClient(businessId, clientId, scope, idx) {
  const { Post, PostClient, LinkSuggestDismissal } = require('../models');
  const c = idx.byId.get(Number(clientId));
  if (!c || (!c.key && !c.addrs.length)) return [];
  const flat = (col) => sequelize.fn('REPLACE', sequelize.fn('REPLACE', sequelize.col(col), ' ', ''), '\n', '');
  const like = (s) => `%${s.replace(/[\\%_]/g, (x) => `\\${x}`)}%`;
  const or = c.addrs.slice(0, 20).map((a) => ({ content_text: { [Op.like]: like(a) } }));
  if (c.key) or.push(sequelize.where(flat('title'), { [Op.like]: like(c.key) }), sequelize.where(flat('content_text'), { [Op.like]: like(c.key) }));
  const [done, no] = await Promise.all([
    PostClient.findAll({ where: { business_id: businessId, client_id: c.id }, attributes: ['post_id'], raw: true }),
    LinkSuggestDismissal.findAll({ where: { business_id: businessId, client_id: c.id, source_type: 'post' }, attributes: ['source_id'], raw: true }),
  ]);
  const skip = [...done.map((r) => r.post_id), ...no.map((r) => r.source_id)];
  const rows = await Post.findAll({
    where: { [Op.and]: [
      require('./postClients').readableWhere(scope),
      { business_id: businessId, kind: { [Op.in]: ['doc', 'table'] } },
      ...(skip.length ? [{ id: { [Op.notIn]: skip } }] : []),
      { [Op.or]: or },
    ] },
    attributes: ['id', 'title', 'content_text', 'updatedAt'], order: [['updated_at', 'DESC']], limit: PREFILTER,
  });
  const out = [];
  for (const p of rows) {
    const reason = postReason(p, c.key, c.addrs);
    if (reason) out.push({ id: p.id, title: p.title, reason });
    if (out.length >= MAX_ROWS) break;
  }
  return out;
}

module.exports = { normName, looksPerson, usableKey, countKey, hasAddress, postReason, senderMatch, buildIndex, forThread, mailsForClient, postsForClient, MAIL_DAYS };
