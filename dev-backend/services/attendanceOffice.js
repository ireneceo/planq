// 근태 «사무실 네트워크 확인» — 판정·설정·제안 한 곳 (docs/ATTENDANCE_OFFICE_NETWORK_DESIGN.md)
//
// Irene 2026-12-11: «출퇴근이 와이파이가 설정된 것에 맞게 하고 싶은데» → «권고대로»(사무실 공인 IP · 기본 표시만 · 사유 필요는 선택).
// 계약(§0): **출근은 언제나 된다.** 출근 요청이 사무실 네트워크에서 왔나를 보고 원장에 office/outside/unknown 을 붙일 뿐이다.
//   · 칸(businesses.attendance_office_* · business_members.attendance_office_*)은 이 파일만 읽고 쓴다.
//   · 주소는 `ipOf` 한 함수로만 얻는다 — 사람이 PlanQ 화면·앱에서 직접 보낸 요청일 때만(AI 앱·자동 작업은 null → unknown · Fable F5).
//   · 원 IP 는 어디에도 저장하지 않는다(Fable F3) — 제안 재료는 서버 키 HMAC(cidr). 감사는 IP 를 안 남기는 createAuditLog.
const crypto = require('crypto');
const net = require('net');
const os = require('os');
const { Op } = require('sequelize');
const {
  Business, BusinessMember, AttendanceOfficeNetwork, AttendanceOfficeSighting, AttendanceOfficeDismissal, AttendanceDay, AttendanceEvent,
} = require('../models');

const MAX_NETWORKS = 20;
const SIGHTING_KEEP_DAYS = 14;
const DISMISS_DAYS = 30;
const REASONS = ['remote', 'field', 'trip'];

class OfficeError extends Error {
  constructor(code, status = 400) { super(code); this.code = code; this.status = status; }
}

// ─── 주소 다루기 ────────────────────────────────────────────────
/** '::ffff:1.2.3.4' → '1.2.3.4'. IP 가 아니면 null. */
function normalizeIp(ip) {
  if (!ip || typeof ip !== 'string') return null;
  let s = ip.trim();
  if (s.startsWith('::ffff:') && net.isIPv4(s.slice(7))) s = s.slice(7);
  if (net.isIPv4(s)) return { v: 4, addr: s };
  if (net.isIPv6(s)) return { v: 6, addr: s.toLowerCase() };
  return null;
}

/** IPv6 를 8마디 전체로 펼친다(대역 계산용). */
function expand6(addr) {
  const [head, tail] = addr.split('::');
  const h = head ? head.split(':') : [];
  const t = tail !== undefined ? (tail ? tail.split(':') : []) : [];
  const fill = tail !== undefined ? 8 - h.length - t.length : 0;
  return [...h, ...Array(fill).fill('0'), ...t].map((x) => parseInt(x || '0', 16));
}
function compress6(groups) { return groups.map((g) => g.toString(16)).join(':').replace(/(^|:)0(:0)+(:|$)/, '::'); }

/** 주소 하나 → 그 주소가 속한 등록 단위 대역(IPv4 /32 · IPv6 /64 — 기기 주소가 자주 바뀐다). */
function cidrOfIp(ip) {
  const n = normalizeIp(ip);
  if (!n) return null;
  if (n.v === 4) return `${n.addr}/32`;
  const g = expand6(n.addr).slice(0, 4).concat([0, 0, 0, 0]);
  return `${compress6(g)}/64`;
}

/** 손으로 넣은 주소·대역을 정규화. IPv4 는 /24 까지만, IPv6 는 /48~/128. */
function parseCidrInput(input) {
  const s = String(input || '').trim();
  const m = s.match(/^([^/]+)(?:\/(\d{1,3}))?$/);
  if (!m) throw new OfficeError('invalid_cidr');
  const n = normalizeIp(m[1]);
  if (!n) throw new OfficeError('invalid_cidr');
  const max = n.v === 4 ? 32 : 128;
  const bits = m[2] === undefined ? (n.v === 4 ? 32 : 64) : Number(m[2]);
  if (!Number.isInteger(bits) || bits > max) throw new OfficeError('invalid_cidr');
  if (bits < (n.v === 4 ? 24 : 48)) throw new OfficeError('cidr_too_wide');
  if (n.v === 4) {
    const parts = n.addr.split('.').map(Number);
    const num = ((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3];
    const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
    const base = (num & mask) >>> 0;
    return { cidr: `${[base >>> 24, (base >> 16) & 255, (base >> 8) & 255, base & 255].join('.')}/${bits}`, addr: n.addr, v: 4 };
  }
  const g = expand6(n.addr);
  const out = g.map((x, i) => {
    const lo = i * 16; const hi = lo + 16;
    if (bits >= hi) return x;
    if (bits <= lo) return 0;
    return x & ((0xffff << (16 - (bits - lo))) & 0xffff);
  });
  return { cidr: `${compress6(out)}/${bits}`, addr: n.addr, v: 6 };
}

// 사설·루프백·공유(CGNAT)·링크로컬·서버 자기 주소 — 등록하면 «전원 사무실» 이 된다(§4.3 · 프록시 겹 수가 틀린 운영을 첫날 드러낸다).
let notPublicList = null;
function notPublic() {
  if (notPublicList) return notPublicList;
  const bl = new net.BlockList();
  [['10.0.0.0', 8], ['172.16.0.0', 12], ['192.168.0.0', 16], ['127.0.0.0', 8], ['100.64.0.0', 10], ['169.254.0.0', 16], ['0.0.0.0', 8]]
    .forEach(([a, b]) => bl.addSubnet(a, b, 'ipv4'));
  [['::1', 128], ['fc00::', 7], ['fe80::', 10], ['::', 128]].forEach(([a, b]) => bl.addSubnet(a, b, 'ipv6'));
  for (const list of Object.values(os.networkInterfaces())) {
    for (const i of list || []) {
      const n = normalizeIp(i.address);
      if (n) bl.addAddress(n.addr, n.v === 4 ? 'ipv4' : 'ipv6');
    }
  }
  String(process.env.SERVER_PUBLIC_IPS || '').split(',').map((x) => normalizeIp(x)).filter(Boolean)
    .forEach((n) => bl.addAddress(n.addr, n.v === 4 ? 'ipv4' : 'ipv6'));
  notPublicList = bl;
  return bl;
}
function isPublicIp(ip) {
  const n = normalizeIp(ip);
  if (!n) return false;
  return !notPublic().check(n.addr, n.v === 4 ? 'ipv4' : 'ipv6');
}

/** 화면에 보일 가린 주소 — 앞 두 마디만. */
function maskCidr(cidr) {
  if (!cidr) return null;
  const [addr, bits] = String(cidr).split('/');
  if (net.isIPv4(addr)) { const p = addr.split('.'); return `${p[0]}.${p[1]}.*.*`; }
  const g = addr.split(':');
  return `${g[0] || '0'}:${g[1] || '0'}:*${bits ? '' : ''}`;
}

function hashCidr(cidr) {
  const key = crypto.createHmac('sha256', process.env.JWT_SECRET || 'planq').update('att-office-v1').digest();
  return crypto.createHmac('sha256', key).update(String(cidr)).digest('hex');
}

/** 대역 목록으로 판정기 — 맞은 네트워크 id 를 돌려준다. */
function matcherOf(networks) {
  const items = [];
  for (const n of networks) {
    try {
      const p = parseCidrInput(n.cidr);
      const bl = new net.BlockList();
      const [addr, bits] = p.cidr.split('/');
      bl.addSubnet(addr, Number(bits), p.v === 4 ? 'ipv4' : 'ipv6');
      items.push({ id: n.id, v: p.v, bl });
    } catch { /* 깨진 행은 판정에서 뺀다 */ }
  }
  return (ip) => {
    const n = normalizeIp(ip);
    if (!n) return null;
    const hit = items.find((it) => it.v === n.v && it.bl.check(n.addr, n.v === 4 ? 'ipv4' : 'ipv6'));
    return hit ? hit.id : null;
  };
}

// ─── 주소 얻기 (Fable F5) ───────────────────────────────────────
/** 지금 요청이 «이 사람이 PlanQ 에서 직접 보낸 것» 이면 그 주소, 아니면 null. */
function ipOf(userId) {
  try {
    // AI 앱·Cue·서버 열쇠·자동 작업은 workEvents 문맥에 주체가 실린다 — 사람 화면이 아니다.
    const we = require('./workEvents');
    const actor = we.currentActor ? we.currentActor(null) : null;
    if (actor && actor.actor_kind !== 'user') return null;
    if (actor && actor.via && actor.via !== 'screen') return null;
    const store = require('./aiUsageContext')._als.getStore();
    const req = store && store.req;
    if (!req || !req.user || Number(req.user.id) !== Number(userId)) return null;
    return normalizeIp(req.ip) ? req.ip : null;
  } catch { return null; }
}
/** 라우트에서 «지금 접속한 곳» — 본인 요청 주소(관리자 등록·제안 카드용). */
function requestIp(req) { return req && normalizeIp(req.ip) ? req.ip : null; }

// ─── 설정 ────────────────────────────────────────────────────────
async function settingsOf(businessId) {
  const b = await Business.findByPk(businessId, { attributes: ['attendance_office_mode', 'attendance_office_scope', 'attendance_office_enabled_at', 'attendance_office_arrival', 'attendance_office_arrival_at'] });
  return {
    mode: b?.attendance_office_mode || 'off',
    scope: b?.attendance_office_scope || 'in',
    enabled_at: b?.attendance_office_enabled_at || null,
    arrival: !!b?.attendance_office_arrival,
    arrival_at: b?.attendance_office_arrival_at || null,
  };
}
async function liveNetworks(businessId) {
  return AttendanceOfficeNetwork.findAll({ where: { business_id: businessId, removed_at: null }, order: [['id', 'ASC']] });
}

/**
 * 판정 — null(판정 안 함: 꺼짐·예외 멤버) 또는 { place, office_network_id, place_reason_due }.
 *   kind: 'in'(출근) | 'out'(퇴근 — scope in_out 일 때만).
 */
async function judge({ businessId, userId, ip, kind = 'in' }) {
  const s = await settingsOf(businessId);
  if (s.mode === 'off') return null;
  if (kind === 'out' && s.scope !== 'in_out') return null;
  const m = await BusinessMember.findOne({
    where: { business_id: businessId, user_id: userId, removed_at: null }, attributes: ['attendance_office_exempt'],
  });
  if (m && m.attendance_office_exempt) return null;
  if (!ip || !normalizeIp(ip)) return { place: 'unknown', office_network_id: null, place_reason_due: false };
  const hit = matcherOf(await liveNetworks(businessId))(ip);
  if (hit) return { place: 'office', office_network_id: hit, place_reason_due: false };
  return { place: 'outside', office_network_id: null, place_reason_due: kind === 'in' && s.mode === 'reason', _cidr: cidrOfIp(ip) };
}
/** 전이 함수가 부른다 — 지금 요청 문맥으로 판정(주소는 밖에 안 나간다). */
async function judgeCurrent({ businessId, userId, kind = 'in' }) {
  return judge({ businessId, userId, ip: ipOf(userId), kind });
}

/** outside 판정이 났을 때 — 제안 재료 한 줄(해시만). 실패해도 출근은 그대로. */
async function recordSighting({ businessId, userId, workDate, cidr }) {
  if (!cidr) return;
  await AttendanceOfficeSighting.findOrCreate({
    where: { business_id: businessId, cidr_hash: hashCidr(cidr), user_id: userId, work_date: workDate },
    defaults: {},
  }).catch((e) => console.warn('[attendanceOffice sighting]', e.message));
}
/** 자동 출근 되돌리기 — 그날 그 사람 흔적도 지운다(Fable 13). */
async function dropSightings({ businessId, userId, workDate }) {
  await AttendanceOfficeSighting.destroy({ where: { business_id: businessId, user_id: userId, work_date: workDate } }).catch(() => null);
}
/** 근태 매시 cron 안 — 14일 지난 재료·지난 «아니에요» 정리(새 cron 없음). */
async function purgeOld() {
  const cutoff = new Date(Date.now() - SIGHTING_KEEP_DAYS * 86400000).toISOString().slice(0, 10);
  await AttendanceOfficeSighting.destroy({ where: { work_date: { [Op.lt]: cutoff } } });
  await AttendanceOfficeDismissal.destroy({ where: { until: { [Op.lt]: new Date() } } });
}

function audit({ action, businessId, userId, oldValue, newValue, targetId }) {
  // IP 를 안 남기는 입구(createAuditLog) — logAudit(req) 는 audit_logs.ip_address 에 남긴다(Fable F3).
  require('./auditService').createAuditLog({
    action, targetType: 'business', targetId: targetId || businessId, userId, businessId, oldValue: oldValue || null, newValue: newValue || null,
  });
}

async function setSettings({ businessId, actorUserId, mode, scope, arrival }) {
  const b = await Business.findByPk(businessId);
  if (!b) throw new OfficeError('not_found', 404);
  const prev = { mode: b.attendance_office_mode, scope: b.attendance_office_scope, arrival: !!b.attendance_office_arrival };
  const patch = {};
  if (mode !== undefined) {
    if (!['off', 'mark', 'reason'].includes(mode)) throw new OfficeError('invalid_mode');
    patch.attendance_office_mode = mode;
    // 끔 → 켬일 때만 «켠 시각» — 직원 안내(1회)의 기준점. mark↔reason 은 다시 안내하지 않는다.
    if (prev.mode === 'off' && mode !== 'off') patch.attendance_office_enabled_at = new Date();
    // 확인을 끄면 도착 알림도 끈다 — 나중에 확인만 다시 켰는데 도착 알림이 말없이 되살아나지 않게(Fable 비차단 1)
    if (mode === 'off') patch.attendance_office_arrival = false;
  }
  if (scope !== undefined) {
    if (!['in', 'in_out'].includes(scope)) throw new OfficeError('invalid_scope');
    patch.attendance_office_scope = scope;
  }
  if (arrival !== undefined) {
    if (typeof arrival !== 'boolean') throw new OfficeError('invalid_arrival');
    // 사무실 확인이 꺼져 있으면 도착을 알 수 없다 — 켜진 척하지 않는다(끄는 것은 언제나 된다)
    if (arrival && (patch.attendance_office_mode || prev.mode) === 'off') throw new OfficeError('office_off');
    patch.attendance_office_arrival = arrival;
    if (arrival && !prev.arrival) patch.attendance_office_arrival_at = new Date();   // 직원에게 넓어진 쓰임을 다시 알린다
  }
  if (Object.keys(patch).length) {
    await b.update(patch);
    audit({ action: 'attendance.office_settings', businessId, userId: actorUserId, oldValue: prev, newValue: { mode: b.attendance_office_mode, scope: b.attendance_office_scope, arrival: !!b.attendance_office_arrival } });
  }
  return settingsOf(businessId);
}

async function addNetwork({ businessId, actorUserId, name, cidr, fromIp }) {
  const nm = String(name || '').trim().slice(0, 60);
  if (!nm) throw new OfficeError('name_required');
  let parsed;
  if (fromIp) {
    if (!normalizeIp(fromIp)) throw new OfficeError('office_ip_not_public');
    parsed = parseCidrInput(cidrOfIp(fromIp));
  } else parsed = parseCidrInput(cidr);
  if (!isPublicIp(parsed.cidr.split('/')[0]) || !isPublicIp(parsed.addr)) throw new OfficeError('office_ip_not_public');
  const live = await liveNetworks(businessId);
  if (live.length >= MAX_NETWORKS) throw new OfficeError('too_many_networks');
  if (live.some((n) => n.cidr === parsed.cidr)) throw new OfficeError('network_exists', 409);
  const row = await AttendanceOfficeNetwork.create({ business_id: businessId, name: nm, cidr: parsed.cidr, created_by: actorUserId });
  audit({ action: 'attendance.office_network_add', businessId, userId: actorUserId, targetId: businessId, newValue: { id: row.id, name: nm, cidr: maskCidr(parsed.cidr) } });
  return row;
}
async function renameNetwork({ businessId, actorUserId, id, name }) {
  const nm = String(name || '').trim().slice(0, 60);
  if (!nm) throw new OfficeError('name_required');
  const row = await AttendanceOfficeNetwork.findOne({ where: { id, business_id: businessId, removed_at: null } });
  if (!row) throw new OfficeError('not_found', 404);
  const old = row.name;
  await row.update({ name: nm });   // 이름만 — cidr 은 바꾸지 않는다(Fable 12)
  audit({ action: 'attendance.office_network_rename', businessId, userId: actorUserId, oldValue: { id, name: old }, newValue: { id, name: nm } });
  return row;
}
async function removeNetwork({ businessId, actorUserId, id }) {
  const row = await AttendanceOfficeNetwork.findOne({ where: { id, business_id: businessId, removed_at: null } });
  if (!row) throw new OfficeError('not_found', 404);
  await row.update({ removed_at: new Date() });
  audit({ action: 'attendance.office_network_remove', businessId, userId: actorUserId, oldValue: { id, name: row.name, cidr: maskCidr(row.cidr) } });
  return row;
}

// ─── «사무실 주소가 바뀐 것 같아요» (§7) ─────────────────────────
async function suggestionFor({ businessId, adminIp, today }) {
  const adminCidr = cidrOfIp(adminIp);
  if (!adminCidr) return null;
  const h = hashCidr(adminCidr);
  if (matcherOf(await liveNetworks(businessId))(adminIp)) return null;   // 관리자가 이미 사무실 네트워크 위
  const dis = await AttendanceOfficeDismissal.findOne({ where: { business_id: businessId, cidr_hash: h, until: { [Op.gt]: new Date() } } });
  if (dis) return null;
  const rows = await AttendanceOfficeSighting.findAll({ where: { business_id: businessId, cidr_hash: h, work_date: today }, attributes: ['user_id'] });
  const users = [...new Set(rows.map((r) => r.user_id))];
  if (users.length < 2) return null;
  // 최근 7일 안에 사무실 출근이 있던 사람만 센다 — 늘 밖에서 일하는 사람끼리 같은 카페에 있었던 것과 구별.
  const since = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
  const regulars = await AttendanceDay.findAll({
    where: { business_id: businessId, user_id: { [Op.in]: users }, place: 'office', work_date: { [Op.gte]: since, [Op.lt]: today } },
    attributes: ['user_id'], group: ['user_id'],
  });
  const n = regulars.length;
  const yesterday = new Date(new Date(`${today}T00:00:00Z`).getTime() - 86400000).toISOString().slice(0, 10);
  const yOffice = await AttendanceDay.count({ where: { business_id: businessId, place: 'office', work_date: yesterday } });
  if (n >= 3 || (n >= 2 && yOffice > 0 && n * 2 > yOffice)) return { hash: h, count: users.length };
  return null;
}
async function acceptSuggestion({ businessId, actorUserId, adminIp, hash, name, today }) {
  const s = await suggestionFor({ businessId, adminIp, today });
  if (!s || s.hash !== hash) throw new OfficeError('suggestion_gone', 409);
  return addNetwork({ businessId, actorUserId, name, fromIp: adminIp });
}
async function dismissSuggestion({ businessId, actorUserId, hash }) {
  if (!/^[0-9a-f]{64}$/.test(String(hash || ''))) throw new OfficeError('invalid_hash');
  const until = new Date(Date.now() + DISMISS_DAYS * 86400000);
  const [row, created] = await AttendanceOfficeDismissal.findOrCreate({
    where: { business_id: businessId, cidr_hash: hash }, defaults: { until, created_by: actorUserId },
  });
  if (!created) await row.update({ until, created_by: actorUserId });
  audit({ action: 'attendance.office_suggest_dismiss', businessId, userId: actorUserId, newValue: { until } });
}

/** 설정 화면 한 벌 — 가린 주소·오늘 사무실 출근 수·지금 내 위치·제안. */
async function overview({ businessId, adminIp, today }) {
  const s = await settingsOf(businessId);
  const nets = await liveNetworks(businessId);
  const counts = new Map();
  if (nets.length) {
    const ev = await AttendanceEvent.findAll({
      // 스코프: business_id 로 고른다. 오늘 살아 있는 사무실 출근 — 네트워크별 사람 수.
      where: { business_id: businessId, kind: 'clock_in', superseded_at: null, place: 'office', office_network_id: { [Op.in]: nets.map((n) => n.id) },
        at: { [Op.gte]: new Date(Date.now() - 36 * 3600000) } },
      attributes: ['office_network_id', 'user_id', 'attendance_day_id'],
    });
    const dayIds = [...new Set(ev.map((e) => e.attendance_day_id))];
    const todays = new Set((dayIds.length ? await AttendanceDay.findAll({ where: { id: { [Op.in]: dayIds }, work_date: today }, attributes: ['id'] }) : []).map((d) => d.id));
    for (const e of ev) {
      if (!todays.has(e.attendance_day_id)) continue;
      if (!counts.has(e.office_network_id)) counts.set(e.office_network_id, new Set());
      counts.get(e.office_network_id).add(e.user_id);
    }
  }
  const { User } = require('../models');
  const ids = [...new Set(nets.map((n) => n.created_by).filter(Boolean))];
  const users = ids.length ? await User.findAll({ where: { id: { [Op.in]: ids } }, attributes: ['id', 'name'] }) : [];
  const ws = await require('./displayName').getMemberNameMap(businessId, ids).catch(() => new Map());
  // 표시명이 있으면 그것(계정 이름을 그대로 내보내지 않는다 — security-detail «사람 이름은 워크스페이스 표시명»)
  const nameOf = new Map(users.map((u) => [u.id, ws.get(u.id)?.name || u.name]));
  const hit = matcherOf(nets)(adminIp);
  const curCidr = cidrOfIp(adminIp);
  return {
    mode: s.mode, scope: s.scope, arrival: s.arrival, enabled_at: s.enabled_at,
    arrival_bg: process.env.ARRIVAL_BG_RELEASED === '1',   // 뒤에서 확인하는 앱이 스토어에 나갔나 — 화면 문구만 가른다(기본 꺼짐)
    networks: nets.map((n) => ({
      id: n.id, name: n.name, masked: maskCidr(n.cidr), today_office: counts.get(n.id)?.size || 0,
      created_by_name: nameOf.get(n.created_by) || null, created_at: n.createdAt,
    })),
    current: { masked: maskCidr(curCidr), is_office: !!hit, network_id: hit, registrable: !!curCidr && isPublicIp(adminIp) },
    suggestion: await suggestionFor({ businessId, adminIp, today }).catch(() => null),
    max_networks: MAX_NETWORKS,
  };
}

// ─── 멤버 ────────────────────────────────────────────────────────
async function setExempt({ businessId, actorUserId, targetUserId, exempt, actorRole }) {
  const m = await BusinessMember.findOne({ where: { business_id: businessId, user_id: targetUserId, removed_at: null } });
  if (!m || !['owner', 'admin', 'member'].includes(m.role)) throw new OfficeError('not_found', 404);
  // 자기 것은 대표만(관리자는 자기 예외를 정하지 못한다 — «출퇴근 안 함» 과 같은 규칙)
  if (Number(targetUserId) === Number(actorUserId) && actorRole !== 'owner' && actorRole !== 'platform_admin') throw new OfficeError('forbidden', 403);
  const prev = !!m.attendance_office_exempt;
  const next = !!exempt;
  if (prev !== next) {
    await m.update({ attendance_office_exempt: next });
    audit({ action: 'attendance.office_exempt', businessId, userId: actorUserId, oldValue: { user_id: targetUserId, exempt: prev }, newValue: { user_id: targetUserId, exempt: next } });
  }
  return next;
}
async function exemptSet(businessId) {
  const rows = await BusinessMember.findAll({ where: { business_id: businessId, removed_at: null, attendance_office_exempt: true }, attributes: ['user_id'] });
  return new Set(rows.map((r) => r.user_id));
}

/** /today 에 붙는 것 — 직원 안내(1회) 필요 여부 · 모드. */
async function todayView(businessId, userId) {
  const s = await settingsOf(businessId);
  if (s.mode === 'off') return { office: { mode: 'off', notice: false, arrival: false } };
  const m = await BusinessMember.findOne({
    where: { business_id: businessId, user_id: userId, removed_at: null }, attributes: ['attendance_office_exempt', 'attendance_office_notice_at'],
  });
  const exempt = !!m?.attendance_office_exempt;
  const seen = m?.attendance_office_notice_at ? new Date(m.attendance_office_notice_at).getTime() : 0;
  const enabled = Math.max(
    s.enabled_at ? new Date(s.enabled_at).getTime() : 0,
    s.arrival && s.arrival_at ? new Date(s.arrival_at).getTime() : 0,
  );
  return { office: { mode: s.mode, exempt, notice: !exempt && seen < enabled, arrival: s.arrival && !exempt } };
}
async function ackNotice({ businessId, userId }) {
  await BusinessMember.update({ attendance_office_notice_at: new Date() }, { where: { business_id: businessId, user_id: userId, removed_at: null } });
}

/** 하루 직렬화에 붙는 칸 — 본인·관리자 전용(serializeDay). 동료 presence 에는 없다. */
function dayFields(day) {
  const due = !!day.place_reason_due;
  return {
    place: day.place || null,
    place_reason: day.place_reason || null,
    place_reason_due: due,
    place_reason_needed: day.place === 'outside' && due && !day.place_reason,
  };
}

/** 월 통계 한 사람 — unknown 은 «밖» 에 합치지 않는다(status-values). */
function statsOf(days, userId) {
  const mine = days.filter((d) => d.user_id === userId && d.place);
  if (!mine.length) return { office_days: null };
  const c = { office_days: 0, outside_days: 0, unknown_days: 0, outside_remote: 0, outside_field: 0, outside_trip: 0, outside_no_reason: 0 };
  for (const d of mine) {
    if (d.place === 'office') c.office_days += 1;
    else if (d.place === 'unknown') c.unknown_days += 1;
    else if (d.place === 'outside') {
      c.outside_days += 1;
      if (d.place_reason) c[`outside_${d.place_reason}`] += 1;
      else if (d.place_reason_due) c.outside_no_reason += 1;
    }
  }
  return c;
}

/**
 * 관리자 정정 창의 장소 고르기 → 원장에 실을 값. override = { place: office|outside|unknown|null, place_reason? }.
 *   undefined 면 원래 값(carry) 그대로. 네트워크 id 는 원래 사무실이었을 때만 남긴다(관리자가 «사무실» 로 고쳐도 어느 네트워크인지는 모른다).
 */
function adminPlace(override, carry) {
  if (override === undefined) return carry;
  if (override === null || override.place === null) return null;
  const place = override.place;
  if (!['office', 'outside', 'unknown'].includes(place)) throw new OfficeError('invalid_place');
  const reason = place === 'outside' && REASONS.includes(override.place_reason) ? override.place_reason : null;
  return {
    place,
    office_network_id: place === 'office' && carry && carry.place === 'office' ? carry.office_network_id : null,
    place_reason: reason,
    place_reason_due: place === 'outside' ? !!(carry && carry.place_reason_due) : false,
  };
}

/** 사유를 고를 수 있는 날인가 — 오늘·어제만 본인(Fable 10). */
function reasonWindowOk(workDate, today) {
  const y = new Date(new Date(`${today}T00:00:00Z`).getTime() - 86400000).toISOString().slice(0, 10);
  const d = String(workDate).slice(0, 10);
  return d === today || d === y;
}

module.exports = {
  OfficeError, REASONS, MAX_NETWORKS,
  normalizeIp, cidrOfIp, parseCidrInput, isPublicIp, maskCidr, hashCidr, matcherOf,
  ipOf, requestIp, settingsOf, judge, judgeCurrent, recordSighting, dropSightings, purgeOld,
  setSettings, addNetwork, renameNetwork, removeNetwork,
  suggestionFor, acceptSuggestion, dismissSuggestion, overview,
  setExempt, exemptSet, todayView, ackNotice, dayFields, statsOf, reasonWindowOk, adminPlace,
};
