// 메일 서버 «막힘» — 기록·알림·풀림 한 곳 (2027-01-02 · docs/MAIL_BLOCK_GUIDE_DESIGN.md)
//
//   막힘 = 메일 서버가 우리 서버의 연결에 **아무 답도 하지 않음**(mailRoute.isUnreachable — imap_unreachable·smtp_unreachable).
//   비밀번호 틀림·거절·주소 없음은 막힘이 아니다(호스팅 업체에 허용을 요청해도 안 풀린다).
//
//   부르는 곳: 등록 실패 registrationBlocked · 등록 성공 registrationDone · 저장된 계정 report
//     (연결 테스트·편집 저장·받기 성공) · 받기 실패 syncFailed(3번 연속 뒤) · 받기 작업 tick 의 reprobe.
//
//   ★ 알림 계약
//     - 처음 감지하면 1건, 같은 계정에는 하루 1번까지(notified_at). 풀리면 «다시 연결됐어요» 1건 — 막혔다고 알린 적이 있을 때만.
//     - 받는 사람: 회사 공용 = 대표·관리자 + 그 메일함 담당 · 개인 메일 = 주인만(관리자에게 개인 메일 주소를 알리지 않는다 — 설정 목록과 같은 선).
//       아직 등록 못 한 주소 = 시도한 사람만.
//     - PlanQ 가 호스팅 업체에 메일을 보내지 않는다 — 초안만 만들고 고객이 본인 메일로 보낸다.
//   ★ 우리 서버 쪽 인터넷이 끊겨도 모든 계정이 «응답 없음» 이 된다 → 받기 실패는 바깥이 살아 있을 때만 막힘으로 적는다(outboundAlive).
const net = require('net');
const { Op } = require('sequelize');

const SYNC_FAILS_BEFORE_BLOCK = 3;                 // 받던 계정은 한두 번 끊긴 것으로 알리지 않는다(약 9분)
const NOTICE_EVERY_MS = 24 * 3600 * 1000;
const REPROBE_EVERY_MS = 6 * 3600 * 1000;          // 받기 작업이 다시 재지 않는 것(등록 못 한 주소·보내기만 막힘)
const REPROBE_PER_TICK = 3;
const REPROBE_REGISTRATION_DAYS = 14;
const KEEP_DAYS = 90;
const TCP_TIMEOUT_MS = 8000;

// 누구나 쓰는 메일 서비스는 특정 서버를 «허용 목록» 에 넣어 달라고 요청할 곳이 없다 — 막힘 안내를 내지 않는다.
const PUBLIC_MAIL_RE = /(^|\.)(gmail|googlemail|office365|outlook|naver|daum|kakao|me)\.(com|net)$/i;
const isPublicMail = (host) => PUBLIC_MAIL_RE.test(String(host || '').trim());

const KIND = { imap_unreachable: 'imap', smtp_unreachable: 'smtp' };
const kindOfCode = (code) => KIND[code] || null;

const M = () => require('../models');
const smtpHostOf = (o) => o.smtp_host || require('./emailSend').deriveSmtpHost(o.imap_host);
const serversOf = (o) => ({
  imap_host: o.imap_host || null, imap_port: Number(o.imap_port) || 993,
  smtp_host: smtpHostOf(o) || null, smtp_port: Number(o.smtp_port) || 587,
});
const regSlot = (businessId, userId, email) => `r:${businessId}:${userId}:${String(email).toLowerCase()}`.slice(0, 300);

// ── 바깥 확인 ──

function tcpOpen(address, port, timeoutMs = TCP_TIMEOUT_MS) {
  return new Promise((resolve) => {
    const s = net.connect({ host: address, port: Number(port) });
    const done = (ok) => { try { s.destroy(); } catch { /* */ } resolve(ok); };
    s.setTimeout(timeoutMs, () => done(false));
    s.once('connect', () => done(true));
    s.once('error', () => done(false));
  });
}
/** 로그인 없이 «문이 열렸나» 만 본다 — 상대 서버의 로그인 실패 횟수를 늘리지 않는다. */
async function serverOpen(host, port) {
  const g = await require('../utils/netGuard').assertOutboundHostAllowed(host, Number(port));
  if (!g.ok) return false;
  const a = g.addresses.slice().sort((x, y) => (x.family === 4 ? 0 : 1) - (y.family === 4 ? 0 : 1))[0];
  return tcpOpen(a.address, port);
}
// 등록·테스트와 같은 규칙(587 무응답 → 465) — 둘을 같이 재서 받기 작업을 오래 붙잡지 않는다
const smtpOpen = async (row) => (await Promise.all([...new Set([Number(row.smtp_port) || 587, 465])].map((p) => serverOpen(row.smtp_host, p)))).some(Boolean);

let alive = { at: 0, ok: true };
/** 우리 서버가 바깥 메일 서버에 닿는가(1분 기억) */
async function outboundAlive() {
  if (Date.now() - alive.at < 60000) return alive.ok;
  const ok = (await Promise.all(['imap.gmail.com', 'imap.naver.com'].map((h) => tcpOpen(h, 993, 4000)))).some(Boolean);
  alive = { at: Date.now(), ok };
  return ok;
}

// ── 알림·신호 ──

function signal(businessId) {
  const io = global.__planqIo;
  if (io) require('./mailBroadcast').broadcastMail({ app: { get: () => io } }, businessId, 'mail:updated', { blocked_changed: true });
}

async function recipients(row, account) {
  if (!account) return row.user_id ? [row.user_id] : [];
  if (account.owner_user_id) return [account.owner_user_id];
  const admins = await M().BusinessMember.findAll({
    where: { business_id: row.business_id, role: ['owner', 'admin'], removed_at: null, user_id: { [Op.ne]: null } }, attributes: ['user_id'],
  });
  return [...new Set([...admins.map((m) => m.user_id), account.responsible_user_id].filter(Boolean))];
}

const linkOf = (row) => `/business/settings/mail-accounts?${row.scope === 'personal' ? 'scope=personal&' : ''}blocked=${row.id}`;

async function send(row, account, title, body) {
  const { notify } = require('../routes/notifications');
  for (const userId of await recipients(row, account)) {
    await notify({
      userId, businessId: row.business_id, eventKind: 'system', title, body, link: linkOf(row),
      skipChannels: ['email'],   // 막힌 바로 그 메일함으로 안내가 갈 수 있다 — 종·푸시만(재연결 알림과 같은 규칙)
      ioApp: global.__planqIo,
    }).catch((e) => console.warn('[mailBlocks] notify', e.message));
  }
}

async function noticeBlocked(row, account) {
  const [n] = await M().MailServerBlock.update({ notice_open: true, notified_at: new Date() }, {
    where: {
      id: row.id, notice_open: false, resolved_at: null,
      [Op.or]: [{ notified_at: null }, { notified_at: { [Op.lt]: new Date(Date.now() - NOTICE_EVERY_MS) } }],
    },
  });
  if (!n) return;   // 이미 알렸거나 하루가 안 지났다(동시에 두 곳이 불러도 한 건)
  const { tr } = require('./notifyCopy');
  const body = !account
    ? tr('메일 서버가 해외에서 오는 접속을 막고 있어 아직 연결하지 못했어요. 눌러서 조치 방법을 확인해 주세요.', 'The mail server is blocking connections from abroad, so this mailbox isn’t connected yet. Tap to see what to do.')
    : row.imap_blocked
      ? tr('메일 서버가 PlanQ 의 접속에 답하지 않아 지금 메일을 받지 못하고 있어요. 눌러서 조치 방법을 확인해 주세요.', 'The mail server isn’t answering PlanQ, so new mail isn’t coming in. Tap to see what to do.')
      : tr('메일 서버가 PlanQ 의 접속에 답하지 않아 지금 메일을 보내지 못해요. 눌러서 조치 방법을 확인해 주세요.', 'The mail server isn’t answering PlanQ, so mail can’t be sent. Tap to see what to do.');
  await send(row, account, tr(`메일 서버가 막혀 있어요 — ${row.email}`, `Mail server is blocking PlanQ — ${row.email}`), body);
}

/** 막힘을 닫는다. quiet = 알리지 않음(연결은 닿았지만 비밀번호가 틀린 경우 등 «다시 연결됐어요» 가 거짓인 때). */
async function close(row, account, { quiet = false } = {}) {
  const { MailServerBlock } = M();
  const told = !!(await MailServerBlock.update({ notice_open: false }, { where: { id: row.id, notice_open: true } }))[0];
  await MailServerBlock.update({ imap_blocked: false, smtp_blocked: false, resolved_at: new Date(), last_tried_at: new Date() }, { where: { id: row.id, resolved_at: null } });
  signal(row.business_id);
  if (!told || quiet) return;
  const { tr } = require('./notifyCopy');
  if (account) await send(row, account, tr(`다시 연결됐어요 — ${row.email}`, `Connected again — ${row.email}`),
    tr('메일 서버가 다시 응답해요. 따로 하실 일은 없어요.', 'The mail server is answering again. Nothing else to do.'));
  else await send(row, null, tr(`이제 연결할 수 있어요 — ${row.email}`, `Ready to connect — ${row.email}`),
    tr('메일 서버가 접속을 허용했어요. 눌러서 메일 계정을 다시 등록해 주세요.', 'The mail server now accepts PlanQ. Tap to add the mailbox again.'));
}

// ── 기록 ──

async function open(slot, base, kinds, account) {
  const { MailServerBlock } = M();
  const now = new Date();
  const [row, created] = await MailServerBlock.findOrCreate({
    where: { slot },
    defaults: { slot, ...base, imap_blocked: kinds.includes('imap'), smtp_blocked: kinds.includes('smtp'), first_detected_at: now, last_tried_at: now },
  });
  const fresh = created || !!row.resolved_at;
  if (!created) {
    await row.update({
      ...base, last_tried_at: now,
      imap_blocked: kinds.includes('imap') || (!fresh && row.imap_blocked),
      smtp_blocked: kinds.includes('smtp') || (!fresh && row.smtp_blocked),
      ...(fresh ? { first_detected_at: now, resolved_at: null, notice_open: false } : {}),
    });
  }
  if (fresh) signal(base.business_id);
  await noticeBlocked(row, account);
  return row;
}

/**
 * 저장된 계정의 확인 결과. imap·smtp 는 각각
 *   'blocked' 응답 없음 · 'ok' 연결·로그인됨 · 'reached' 서버에는 닿음(로그인은 안 됨) · null 모름/안 봄
 */
async function report(account, { imap = null, smtp = null }) {
  try {
    if (!account || !account.id || !account.is_active) return;
    const { MailServerBlock } = M();
    const slot = `a:${account.id}`;
    const servers = serversOf(account);
    const kinds = [imap === 'blocked' && !isPublicMail(servers.imap_host) && 'imap', smtp === 'blocked' && !isPublicMail(servers.smtp_host) && 'smtp'].filter(Boolean);
    const up = (v) => v === 'ok' || v === 'reached';
    let row = null;
    if (kinds.length) {
      row = await open(slot, { business_id: account.business_id, email_account_id: account.id, email: account.email, scope: account.owner_user_id ? 'personal' : 'team', ...servers }, kinds, account);
    } else {
      if (!up(imap) && !up(smtp)) return;
      row = await MailServerBlock.findOne({ where: { slot, resolved_at: null } });
    }
    if (!row) return;
    let imapBlocked = row.imap_blocked && !up(imap);
    let smtpBlocked = row.smtp_blocked && !up(smtp);
    // 받기가 풀렸는데 보내기를 안 쟀으면 지금 한 번 잰다 — 허용은 보통 둘이 같이 된다
    if (row.imap_blocked && !imapBlocked && smtpBlocked && smtp == null && await smtpOpen(row)) smtpBlocked = false;
    if (!imapBlocked && !smtpBlocked) { await close(row, account, { quiet: imap === 'reached' || smtp === 'reached' }); return; }
    if (imapBlocked !== row.imap_blocked || smtpBlocked !== row.smtp_blocked) {
      await row.update({ imap_blocked: imapBlocked, smtp_blocked: smtpBlocked, last_tried_at: new Date() });
      signal(row.business_id);
    }
  } catch (e) { console.warn('[mailBlocks] report', e.message); }   // 기록 실패로 메일 받기·설정이 멈추지 않는다
}

/** 받기 작업의 실패 — 3번 연속 응답 없음이고 우리 쪽 인터넷이 살아 있을 때만 막힘. */
async function syncFailed(account, err, failCount) {
  try {
    if (require('./mailRoute').isUnreachable(err)) {
      if (failCount >= SYNC_FAILS_BEFORE_BLOCK && await outboundAlive()) await report(account, { imap: 'blocked' });
    } else if (err?.code === 'ECONNREFUSED' || require('./emailAccountHealth').needsReauth(err)) await report(account, { imap: 'reached' });
  } catch (e) { console.warn('[mailBlocks] syncFailed', e.message); }
}

/** [연결 테스트] 결과 — 기록하고, 실패로 쉬고 있던 계정이 연결되면 기다리지 않고 바로 다시 받는다(재시도 간격이 6시간까지 늘어나 있다). */
async function tested(account, { imapOk, imapCode, smtpOk, smtpCode }) {
  const blockedNow = (!imapOk && kindOfCode(imapCode)) || (!smtpOk && kindOfCode(smtpCode));
  if (blockedNow && !(await outboundAlive())) return;   // 우리 쪽 인터넷이 끊긴 순간 — 상대 서버 탓으로 알리지 않는다
  const v = (ok, code) => (ok ? 'ok' : kindOfCode(code) ? 'blocked' : /auth|password/.test(String(code || '')) ? 'reached' : null);
  await report(account, { imap: v(imapOk, imapCode), smtp: smtpOk == null && !smtpCode ? null : v(smtpOk, smtpCode) });
  if (!imapOk || !account.is_active || !account.fail_count) return;
  await account.update({ fail_count: 0, last_sync_error: null });
  require('./emailImapCron').startIdleForAccount(account).catch((e) => console.error('[mailBlocks] resume', e.message));
}

/** 등록 실패 — 막힘 코드일 때만 적는다. body = 실제로 검사한 서버 값 */
async function registrationBlocked({ businessId, userId, scope, email, body, code }) {
  try {
    const kind = kindOfCode(code);
    const servers = serversOf(body);
    if (!kind || isPublicMail(kind === 'imap' ? servers.imap_host : servers.smtp_host)) return;
    if (!(await outboundAlive())) return;
    await open(regSlot(businessId, userId, email), { business_id: businessId, user_id: userId, email, scope, ...servers }, [kind], null);
  } catch (e) { console.warn('[mailBlocks] registration', e.message); }
}
/** 등록 성공 — 그 주소의 «아직 못 연결함» 줄을 지운다. */
async function registrationDone(businessId, email) {
  try {
    if (await M().MailServerBlock.destroy({ where: { business_id: businessId, email_account_id: null, email } })) signal(businessId);
  } catch (e) { console.warn('[mailBlocks] registrationDone', e.message); }
}

/** 받기 작업이 다시 재지 않는 것을 6시간마다 문만 두드린다(로그인 없음) — 등록 못 한 주소(14일) · 보내기만 막힌 계정. */
let probing = false;
async function reprobe() {
  if (probing) return;   // 앞 차례가 아직 재는 중
  probing = true;
  try {
    const { MailServerBlock, EmailAccount } = M();
    const rows = await MailServerBlock.findAll({
      where: {
        resolved_at: null, last_tried_at: { [Op.lt]: new Date(Date.now() - REPROBE_EVERY_MS) },
        [Op.or]: [
          { email_account_id: null, first_detected_at: { [Op.gt]: new Date(Date.now() - REPROBE_REGISTRATION_DAYS * 86400000) } },
          { email_account_id: { [Op.ne]: null }, imap_blocked: false },
        ],
      },
      order: [['last_tried_at', 'ASC']], limit: REPROBE_PER_TICK,
    });
    for (const row of rows) {
      await row.update({ last_tried_at: new Date() });
      const account = row.email_account_id ? await EmailAccount.findByPk(row.email_account_id) : null;
      if (row.email_account_id && !(account && account.is_active)) continue;
      const open1 = !row.imap_blocked || await serverOpen(row.imap_host, row.imap_port);
      if (open1 && (!row.smtp_blocked || await smtpOpen(row))) await close(row, account);
    }
  } catch (e) { console.warn('[mailBlocks] reprobe', e.message); } finally { probing = false; }
}

/** 풀린 지·마지막 시도가 90일 지난 줄, 껐거나 지운 메일함의 막힘 줄을 치운다(쓰는 메일함의 막힘은 남긴다 — 다시 켜면 다시 감지한다). */
async function purge(now = new Date()) {
  const old = new Date(now.getTime() - KEEP_DAYS * 86400000);
  const { MailServerBlock, EmailAccount } = M();
  const held = (await MailServerBlock.findAll({ where: { resolved_at: null, email_account_id: { [Op.ne]: null } }, attributes: ['email_account_id'], raw: true })).map((r) => r.email_account_id);
  const off = held.length ? (await EmailAccount.findAll({ where: { id: held, is_active: false }, attributes: ['id'], raw: true })).map((a) => a.id) : [];
  if (off.length) await MailServerBlock.destroy({ where: { email_account_id: off, resolved_at: null } });
  return MailServerBlock.destroy({ where: { [Op.or]: [{ resolved_at: { [Op.lt]: old } }, { email_account_id: null, last_tried_at: { [Op.lt]: old } }] } });
}

// ── 읽기 ──

/** 이 사람이 보는 «지금 막힘» — 볼 수 있는 메일함 + 대표·관리자가 관리하는 공용 + 내가 등록하다 막힌 주소. */
async function listFor(businessId, userId, { admin = false } = {}) {
  const { MailServerBlock, EmailAccount } = M();
  const rows = await MailServerBlock.findAll({ where: { business_id: businessId, resolved_at: null }, order: [['first_detected_at', 'DESC']], limit: 200 });
  if (!rows.length) return [];
  const viewable = new Set(await require('./mailViewers').viewableAccountIds(businessId, userId, { activeOnly: true }));
  const ids = rows.map((r) => r.email_account_id).filter(Boolean);
  const accounts = new Map((ids.length ? await EmailAccount.findAll({ where: { id: ids, business_id: businessId, is_active: true }, attributes: ['id', 'owner_user_id'] }) : []).map((a) => [a.id, a]));
  return rows.filter((r) => {
    if (!r.email_account_id) return Number(r.user_id) === Number(userId);
    const a = accounts.get(r.email_account_id);
    return !!a && (viewable.has(a.id) || (admin && a.owner_user_id == null));
  }).map((r) => ({
    id: r.id, account_id: r.email_account_id, email: r.email, scope: r.scope,
    imap_host: r.imap_host, imap_port: r.imap_port, smtp_host: r.smtp_host, smtp_port: r.smtp_port,
    imap_blocked: !!r.imap_blocked, smtp_blocked: !!r.smtp_blocked,
    can_view: r.email_account_id ? viewable.has(r.email_account_id) : true,
    first_detected_at: r.first_detected_at, last_tried_at: r.last_tried_at,
  }));
}

module.exports = {
  report, syncFailed, tested, registrationBlocked, registrationDone, reprobe, purge, listFor, isPublicMail, kindOfCode,
  SYNC_FAILS_BEFORE_BLOCK, REPROBE_EVERY_MS, NOTICE_EVERY_MS, KEEP_DAYS, __resetAlive: (v) => { alive = v; },
};
