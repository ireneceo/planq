// 보낸편지함 메일이 «사람이 쓴 것» 인가 — 플랫폼 발송에 쓰는 메일함의 보낸편지함을 가져올 때 거르는 곳 (한 벌).
//
// 왜 (Irene 2026-12-27 «보낸메일에 왜 우리 플랫폼(PlanQ)에서 보낸 것만 나오는 거야?»)
//   플랫폼 발송 주소(SMTP_FROM·SMTP_USER)와 같은 메일함은 다른 워크스페이스로 간 초대·청구서·비밀번호 메일이 섞여 있어
//   2026-10-07 부터 보낸편지함을 **통째로** 안 가져왔다. 별칭 하나가 같아도 막혀 Irene 이 직접 보낸 메일까지 안 보였다.
//   → 통째로 막지 않고 메일마다 가른다(설계·판정: docs/MAIL_SENT_SPAM_SYNC_DESIGN.md «2026-12-27» 절).
//
// ★ 모르면 가져오지 않는다. 같은 메일함을 POS·Plesk·WordPress 도 쓰는데 그쪽엔 표식이 없다(Auto-Submitted 도 없음) —
//   그래서 «자동 메일 목록» 이 아니라 «사람이 썼다는 증거» 를 요구한다.
// ★ 허용 근거는 실측한 것만 둔다(2026-12-27 두 메일함 180일 8,670통). 새 메일 앱은 실측 뒤 더한다.
const { Op } = require('sequelize');
const { hget } = require('./emailHeaders');

const SCAN_CHUNK = 500;          // 증분 한 번에 훑는 헤더 수 — 나머지는 다음 회차
const SCAN_BACKFILL_MAX = 5000;  // 첫 가져오기에서 훑는 상한
const HUMAN_MAILER = /^(Apple Mail|iPhone Mail|iPad Mail) \(/;
const HUMAN_MSGID = /@mail\.gmail\.com>?$/i;   // Gmail 웹·앱 (API 로 보내는 프로그램도 이 도메인이라 X-Mailer 를 먼저 본다)

/** 헤더 한 개 — node-imap(배열)·mailparser(Map)·평문 객체를 같은 문자열로. 두 단계(헤더 훑기·본문 저장)가 같이 쓴다. */
function headerOf(headers, key) {
  if (!headers) return '';
  let raw = typeof headers.get === 'function' ? headers.get(key) : headers[key];
  if (Array.isArray(raw)) [raw] = raw;
  const v = typeof raw === 'string' ? raw : hget(headers, key);
  return String(v || '').replace(/\s+/g, ' ').trim();
}

/** 자동 발송 표식이 있는가 */
function hasAutomatedMark(headers) {
  const h = (k) => headerOf(headers, k);
  if (h('x-planq-notice') || h('x-planq-auto-ack') || h('x-auto-response-suppress')) return true;
  if (h('list-unsubscribe') || h('list-id')) return true;
  const auto = h('auto-submitted');
  if (auto && !/^no\b/i.test(auto)) return true;
  return /^(bulk|list|junk)\b/i.test(h('precedence'));
}

/** 사람이 메일 앱에서 쓴 메일인가 — 증거가 있을 때만 참. */
function isPersonWritten(headers) {
  if (hasAutomatedMark(headers)) return false;
  const mailer = headerOf(headers, 'x-mailer') || headerOf(headers, 'user-agent');
  if (mailer) return HUMAN_MAILER.test(mailer);
  return HUMAN_MSGID.test(headerOf(headers, 'message-id'));
}

function addrOf(v) {
  const m = /<([^>]+)>/.exec(String(v || ''));
  return String(m ? m[1] : v || '').trim().toLowerCase();
}
let warnedEmpty = false;
function platformAddresses() {
  const set = new Set([addrOf(process.env.SMTP_FROM), addrOf(process.env.SMTP_USER)].filter(Boolean));
  if (!set.size && !warnedEmpty) { warnedEmpty = true; console.warn('[mailSentOrigin] SMTP_FROM·SMTP_USER 가 비어 있다 — 플랫폼 발송 메일함을 알아볼 수 없다'); }
  return set;
}

/** 이 계정이 플랫폼 메일을 보내는 주소인가 — 계정 주소 또는 별칭. 별칭을 못 읽으면 참(엄격한 쪽). */
async function isPlatformSenderAccount(account) {
  const platform = platformAddresses();
  if (!platform.size || !account) return false;
  if (platform.has(addrOf(account.email))) return true;
  try {
    const { EmailAccountAlias } = require('../models');
    const aliases = await EmailAccountAlias.findAll({ where: { account_id: account.id }, attributes: ['email'] });
    return aliases.some((a) => platform.has(addrOf(a.email)));
  } catch (e) { console.warn('[mailSentOrigin] aliases', e.message); return true; }
}

/** 플랫폼 발송 기록(email_logs)에 같은 메일이 있는가 — 표식 헤더가 없는 PlanQ 발송(문의 회신 등)을 헤더와 무관하게 잡는다. */
async function isPlatformLogged({ subject, toEmails, sentAt }) {
  const at = sentAt ? new Date(sentAt) : null;
  const to = (toEmails || []).map((x) => addrOf(x && (x.email || x))).filter(Boolean);
  if (!at || Number.isNaN(at.getTime()) || !to.length) return false;
  const { EmailLog } = require('../models');
  const rows = await EmailLog.findAll({
    where: { status: 'sent', created_at: { [Op.between]: [new Date(at.getTime() - 120000), new Date(at.getTime() + 120000)] } },
    attributes: ['to_email', 'subject'], raw: true,
  });
  const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 500);
  const subj = norm(subject);
  return rows.some((r) => norm(r.subject) === subj
    && String(r.to_email || '').split(',').some((e) => to.includes(addrOf(e))));
}

/**
 * 업체 보낸편지함(role sent) 메일을 «보낸메일» 로 들일 것인가.
 *   플랫폼 메일함이거나 보낸 주소가 플랫폼 주소면 사람이 쓴 증거를 요구하고, 그 밖의 메일함은 PlanQ 알림 표식만 뺀다.
 */
async function acceptSentCopy({ account, headers, fromEmail, subject, toEmails, sentAt, platformSender }) {
  if (headerOf(headers, 'x-planq-notice')) return false;
  const strict = platformSender === true || platformAddresses().has(addrOf(fromEmail))
    || (platformSender === undefined && await isPlatformSenderAccount(account));
  if (!strict) return true;
  return isPersonWritten(headers) && !(await isPlatformLogged({ subject, toEmails, sentAt }));
}

/**
 * 받은편지함으로 돌아온 «우리가 보낸 사본» 이 사실은 플랫폼이 보낸 메일인가.
 *   ★ 여기서는 **플랫폼 메일로 확인된 것만** 막는다 — PlanQ 에서 쓴 답장(uuid@)의 사본이 이 길로 오므로 사람 증거를 요구하면
 *     내가 보낸 답장이 다시 «안읽음» 이 된다(운영 실측 4건 전부 사람 답장).
 */
async function isPlatformMail({ headers, fromEmail, subject, toEmails, sentAt }) {
  if (headerOf(headers, 'x-planq-notice')) return true;
  if (!platformAddresses().has(addrOf(fromEmail))) return false;   // 다른 회사가 자기 주소로 보낸 메일은 종전 그대로
  return hasAutomatedMark(headers) || isPlatformLogged({ subject, toEmails, sentAt });
}

/** 이어진 uid 끼리 묶는다 — node-imap 은 쉼표 목록에 한 통만 돌려주고(2026-10-07 실측), 넓은 범위는 자동 메일 본문까지 다 받는다. */
function uidRuns(uids) {
  const runs = [];
  for (const u of uids) {
    const last = runs[runs.length - 1];
    if (last && u === last[1] + 1) last[1] = u; else runs.push([u, u]);
  }
  return runs;
}

/**
 * 플랫폼 메일함의 보낸편지함 — 헤더만 먼저 훑어 사람이 쓴 것을 고른 뒤 그 본문만 받는다.
 *   한도(limit)는 **거른 뒤** 센다 — 먼저 자르면 자동 메일이 자리를 다 차지한다.
 *   반환 ceiling = 이 uid 이하는 전부 «걸러짐 또는 results 에 있음». 호출부는 저장이 다 끝났을 때만 여기까지 커서를 올린다.
 * @param uids 오름차순
 */
async function fetchPersonSent(conn, uids, { isBackfill, limit }) {
  const scan = isBackfill ? uids.slice(-SCAN_BACKFILL_MAX) : uids.slice(0, SCAN_CHUNK);
  const person = [];
  const seen = new Set();   // 헤더가 실제로 온 uid — 안 온 것을 «사람 아님» 으로 치면 그 메일이 영영 빠진다
  for (let i = 0; i < scan.length; i += SCAN_CHUNK) {
    const chunk = scan.slice(i, i + SCAN_CHUNK);
    const want = new Set(chunk);
    const heads = await conn.search([['UID', `${chunk[0]}:${chunk[chunk.length - 1]}`]], { bodies: ['HEADER'], markSeen: false });
    for (const r of heads) {
      const uid = Number(r.attributes.uid);
      const part = (r.parts || []).find((p) => p.which === 'HEADER');
      if (!want.has(uid) || !part) continue;
      seen.add(uid);
      if (isPersonWritten(part.body)) person.push(uid);
    }
  }
  person.sort((a, b) => a - b);
  const picked = isBackfill ? person.slice(-limit) : person.slice(0, limit);
  let ceiling = scan.length ? scan[scan.length - 1] : 0;
  if (!isBackfill && person.length > picked.length) ceiling = person[picked.length] - 1;
  const byUid = new Map();
  for (const [a, b] of uidRuns(picked)) {
    const got = await conn.search([['UID', `${a}:${b}`]], { bodies: [''], markSeen: false, struct: true });
    for (const r of got) byUid.set(Number(r.attributes.uid), r);
  }
  // 헤더나 본문이 안 온 uid 가 있으면 그 앞까지만 — 다음 회차가 다시 본다(정말 지워진 메일이면 그때 헤더에도 없다).
  const missing = Math.min(...scan.filter((u) => !seen.has(u)), ...picked.filter((u) => !byUid.has(u)));
  if (missing !== Infinity && !isBackfill) ceiling = Math.min(ceiling, missing - 1);
  const results = picked.filter((u) => byUid.has(u) && (isBackfill || u <= ceiling)).map((u) => byUid.get(u));
  return { results, ceiling, scanned: scan.length, person: person.length, complete: missing === Infinity };
}

module.exports = {
  headerOf, hasAutomatedMark, isPersonWritten, isPlatformSenderAccount, isPlatformLogged,
  acceptSentCopy, isPlatformMail, platformAddresses, uidRuns, fetchPersonSent, SCAN_CHUNK,
};
