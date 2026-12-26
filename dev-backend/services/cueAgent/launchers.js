// Cue 연결 프로그램(launcher) — 짝짓기·깨우기·대기·결과의 한 곳 (docs/cue-agent/STAGE5_DESIGN.md §2)
//
//   ★ 프로그램은 PlanQ 데이터를 읽지 않는다 — 이 열쇠(pqcl_)로 되는 일은 기다리기·결과 알리기·멈추기·짝 끊기뿐.
//     업무·메일·대화는 PC 의 Claude 가 Cue 연결(MCP) 로만 읽는다.
//   ★ 서버는 AI 를 부르지 않는다 — 깨우기는 «PC 야 일어나» 신호(순번 +1)일 뿐이다.
//   ★ 열쇠·코드는 해시만 저장한다. 평문 열쇠는 짝짓기 응답 한 번에만 나간다.
//   ★ 깨우기·중지는 순번(DB 정본) — 프로그램이 ack 로 받은 데까지만 비운다(at-least-once).
'use strict';
const crypto = require('crypto');
const { EventEmitter } = require('events');
const { Op } = require('sequelize');
const flag = require('../cueAgentFlag');

const Launcher = () => require('../../models/CueAgentLauncher');

const TOKEN_PREFIX = 'pqcl_';
const PUBLIC_PREFIX = 'pql_';
const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';   // 32자(0·1·I·O 없음) — 8자 = 40비트
const CODE_TTL_MS = 10 * 60 * 1000;      // 코드 유효 10분
const CONFIRM_TTL_MS = 10 * 60 * 1000;   // 짝지은 뒤 PlanQ 화면 확인까지 10분
const ALIVE_MS = 90 * 1000;              // 마지막 기다림이 90초 안이면 «켜짐»
const WAIT_MAX_MS = 50 * 1000;           // 한 번 기다림 최대 50초
const WAIT_RECHECK_MS = 15 * 1000;       // 기다리는 동안 DB 다시 보기
const WAIT_GLOBAL_CAP = 2000;
const RESULTS = ['ok', 'login_required', 'not_installed', 'connection_required', 'workspace_mismatch', 'unsupported_config', 'key_required', 'key_error', 'timeout', 'stopped', 'other'];   // login_required·not_installed·unsupported_config 는 옛 프로그램(0.1) 것 — 지난 기록을 읽으려고 남긴다
const PLATFORMS = ['mac', 'windows', 'linux', 'other'];
const WAKE_REASONS = ['job', 'requeue', 'device_lost', 'reconnect', 'button'];
const FAIL_BELL_AT = 3;

const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const bus = new EventEmitter();
bus.setMaxListeners(0);

function normalizeCode(raw) {
  const s = String(raw || '').toUpperCase().replace(/[\s-]/g, '');
  if (s.length !== 8) return null;
  for (const ch of s) if (!CODE_ALPHABET.includes(ch)) return null;
  return s;
}
function newCode() {
  const b = crypto.randomBytes(8);
  let s = '';
  for (let i = 0; i < 8; i += 1) s += CODE_ALPHABET[b[i] & 31];
  return s;
}
const formatCode = (s) => `${s.slice(0, 4)}-${s.slice(4)}`;

// ─── 화면에 싣는 모양 — 이 함수만 쓴다(열쇠·코드 해시·순번 없음) ───
function isAlive(l, now = Date.now()) {
  return l.state === 'confirmed' && !!l.last_wait_at && now - new Date(l.last_wait_at).getTime() < ALIVE_MS;
}
function view(l) {
  return {
    id: Number(l.id), state: l.state, platform: l.platform, label: l.label, app_version: l.app_version,
    alive: isAlive(l), running: l.state === 'confirmed' && l.run_state === 'running' && isAlive(l),
    last_seen_at: l.last_wait_at, last_result: l.last_result, last_result_at: l.last_result_at,
    confirm_expires_at: l.state === 'pending' ? l.pair_expires_at : null,
    confirmed_at: l.confirmed_at, created_at: l.createdAt,
  };
}

// ─── 1) 짝짓기 코드 발급 — 한 사람 한 장(새로 받으면 앞 코드는 죽는다) ───
async function issueCode({ businessId, userId }) {
  const L = Launcher();
  // 아직 교환 안 된 앞 코드 행은 지운다(행에 열쇠가 없으니 지워도 되는 것뿐)
  await L.destroy({ where: { business_id: businessId, user_id: userId, state: 'pending', token_hash: null } });
  for (let i = 0; i < 5; i += 1) {
    const code = newCode();
    try {
      const row = await L.create({
        business_id: businessId, user_id: userId, public_id: PUBLIC_PREFIX + crypto.randomBytes(16).toString('hex'),
        state: 'pending', pair_code_hash: sha256(code), pair_expires_at: new Date(Date.now() + CODE_TTL_MS),
      });
      return { code: formatCode(code), expires_at: row.pair_expires_at };
    } catch (e) { if (e.name !== 'SequelizeUniqueConstraintError') throw e; }
  }
  throw new Error('pair_code_collision');
}

// ─── 2) 짝짓기 — 코드 → 확인 전 열쇠(pending) ───
//   실패는 전부 같은 결과(null) — 라우트가 같은 본문을 낸다.
async function exchangeCode({ code, platform, appVersion, label }) {
  const norm = normalizeCode(code);
  if (!norm) return null;
  const L = Launcher();
  const row = await L.findOne({ where: { pair_code_hash: sha256(norm), state: 'pending', token_hash: null, pair_expires_at: { [Op.gt]: new Date() } } });
  if (!row || !flag.isOn(row.business_id)) return null;
  const token = TOKEN_PREFIX + crypto.randomBytes(32).toString('base64url');
  const [n] = await L.update({
    token_hash: sha256(token), pair_code_hash: null, pair_expires_at: new Date(Date.now() + CONFIRM_TTL_MS),
    platform: PLATFORMS.includes(platform) ? platform : 'other',
    app_version: appVersion ? String(appVersion).slice(0, 40) : null, label: label ? String(label).slice(0, 80) : null,
  }, { where: { id: row.id, token_hash: null, state: 'pending' } });
  if (n !== 1) return null;   // 동시에 두 번 — 한쪽만
  const io = global.__planqIo;
  if (io) io.to(`user:${row.user_id}`).emit('cue_agent:launcher_changed', { id: Number(row.id), business_id: row.business_id });
  return { token, public_id: row.public_id, business_id: row.business_id };
}

// ─── 3) 사람 확인 / 거절 ───
async function mine({ businessId, userId, id }) {
  return Launcher().findOne({ where: { id, business_id: businessId, user_id: userId } });
}
async function confirm({ businessId, userId, id }) {
  const L = Launcher();
  const [n] = await L.update({ state: 'confirmed', confirmed_at: new Date(), pair_expires_at: null },
    { where: { id, business_id: businessId, user_id: userId, state: 'pending', token_hash: { [Op.ne]: null }, pair_expires_at: { [Op.gt]: new Date() } } });
  if (n !== 1) return null;
  const row = await L.findByPk(id);
  // 짝지은 순간 기다리는 일감이 있으면 바로 깨운다
  await wakeIfPending({ businessId, userId, reason: 'reconnect' });
  return row;
}
async function revoke({ businessId, userId, id, reason = 'user' }) {
  const L = Launcher();
  const where = { business_id: businessId, state: { [Op.ne]: 'revoked' } };
  if (userId != null) where.user_id = userId;
  if (id != null) where.id = id;
  const rows = await L.findAll({ where, attributes: ['id', 'user_id', 'business_id'] });
  if (!rows.length) return 0;
  await L.update({ state: 'revoked', revoked_at: new Date(), token_hash: null, pair_code_hash: null, pair_expires_at: null, wake_reason: String(reason).slice(0, 20) },
    { where: { id: rows.map((r) => r.id) } });
  const io = global.__planqIo;
  for (const r of rows) {
    bus.emit(`l:${r.id}`);
    if (io) io.to(`user:${r.user_id}`).emit('cue_agent:launcher_changed', { id: Number(r.id), business_id: r.business_id });
  }
  return rows.length;
}

// ─── 4) 열쇠로 신원 — 기다림·결과·멈춤 문이 쓴다 ───
//   멤버십은 매 호출 다시 본다(Cue 연결과 같은 canConnect). 확인 기한을 넘긴 pending 은 이 자리에서 회수.
async function fromToken(raw) {
  const t = String(raw || '');
  if (!t.startsWith(TOKEN_PREFIX) || t.length < 30 || t.length > 100) return null;
  const L = Launcher();
  const row = await L.findOne({ where: { token_hash: sha256(t), state: { [Op.ne]: 'revoked' } } });
  if (!row) return null;
  if (!flag.isOn(row.business_id)) return null;
  if (row.state === 'pending' && (!row.pair_expires_at || new Date(row.pair_expires_at) <= new Date())) {
    await revoke({ businessId: row.business_id, id: row.id, reason: 'unconfirmed' });
    return null;
  }
  const can = await require('../agent_oauth/grants').canConnect(row.user_id, row.business_id);
  if (!can.ok) {
    if (can.code === 'members_only' || can.code === 'workspace_not_found') await revoke({ businessId: row.business_id, id: row.id, reason: 'membership_lost' });
    return null;
  }
  return row;
}

// ─── 5) 깨우기 — 일감이 생기거나 다시 기다리게 되면 그 사람의 확인된 프로그램 전부 순번 +1 ───
async function request({ businessId, userId, reason }) {
  if (!flag.isOn(businessId)) return 0;
  const { sequelize } = require('../../config/database');
  const L = Launcher();
  const why = WAKE_REASONS.includes(reason) ? reason : 'job';
  const [, meta] = await sequelize.query(
    'UPDATE cue_agent_launchers SET wake_seq = wake_seq + 1, wake_reason = ?, updated_at = NOW() WHERE business_id = ? AND user_id = ? AND state = \'confirmed\'',
    { replacements: [why, businessId, userId] });
  const n = Number((meta && (meta.affectedRows ?? meta)) || 0);
  if (n) {
    const rows = await L.findAll({ where: { business_id: businessId, user_id: userId, state: 'confirmed' }, attributes: ['id'] });
    for (const r of rows) bus.emit(`l:${r.id}`);
  }
  return n;
}
// 깨우기 부르는 곳에서 실패해도 본 일은 그대로 — 실패는 기록만
function requestSoft(opts) {
  return request(opts).catch((e) => { console.warn('[cue-launcher wake]', e.message); return 0; });
}
async function wakeIfPending({ businessId, userId, reason }) {
  const CueAgentJob = require('../../models/CueAgentJob');
  const n = await CueAgentJob.count({ where: { business_id: businessId, run_as_user_id: userId, status: { [Op.in]: ['queued', 'waiting_device'] } } });
  return n ? requestSoft({ businessId, userId, reason }) : 0;
}

// 멈춤 신호 — 하는 중인 프로그램을 바로 끊고, 쌓인 깨우기를 비운다
async function requestStop({ businessId, userId }) {
  const { sequelize } = require('../../config/database');
  await sequelize.query(
    'UPDATE cue_agent_launchers SET stop_seq = stop_seq + 1, acked_seq = wake_seq, updated_at = NOW() WHERE business_id = ? AND user_id = ? AND state = \'confirmed\'',
    { replacements: [businessId, userId] });
  const rows = await Launcher().findAll({ where: { business_id: businessId, user_id: userId, state: 'confirmed' }, attributes: ['id'] });
  for (const r of rows) bus.emit(`l:${r.id}`);
}

// ─── 6) 기다리기(long poll) ───
//   ack/stop_ack = 프로그램이 처리한 순번. 그 위가 남아 있으면 바로 답한다. 기다리는 연결은 프로그램당 하나(새 것이 옛 것을 끝낸다).
const waiting = new Map();   // launcherId → finish()
function clampSeq(v, max) {
  const n = /^\d+$/.test(String(v ?? '')) ? Number(v) : null;
  return n == null ? null : Math.min(n, max);
}
function pendingOf(row) {
  const out = {};
  if (row.state === 'pending') out.state = 'pending';
  if (row.stop_seq > row.stop_acked_seq) out.stop = { seq: row.stop_seq };
  if (row.state === 'confirmed' && row.wake_seq > row.acked_seq) out.wake = { seq: row.wake_seq, reason: row.wake_reason || 'job' };
  return out;
}
async function wait(row, { state, ack, stopAck }, { onClose } = {}) {
  const L = Launcher();
  const patch = { last_wait_at: new Date(), run_state: state === 'running' ? 'running' : 'idle' };
  const a = clampSeq(ack, row.wake_seq); if (a != null && a > row.acked_seq) patch.acked_seq = a;
  const s = clampSeq(stopAck, row.stop_seq); if (s != null && s > row.stop_acked_seq) patch.stop_acked_seq = s;
  await L.update(patch, { where: { id: row.id } });
  if (waiting.has(row.id)) waiting.get(row.id)('superseded');
  if (waiting.size >= WAIT_GLOBAL_CAP) return { busy: true, retry_after: 30 };

  const reread = () => L.findByPk(row.id);
  let cur = await reread();
  const now1 = pendingOf(cur);
  if (cur.state === 'revoked') return { revoked: true };
  if (now1.wake || now1.stop) return { ...now1, retry_after: 0 };

  return new Promise((resolve) => {
    let done = false; let tick = null; let timer = null;
    const key = `l:${row.id}`;
    const finish = async (why) => {
      if (done) return; done = true;
      clearInterval(tick); clearTimeout(timer); bus.removeListener(key, onBus);
      if (waiting.get(row.id) === finish) waiting.delete(row.id);
      if (why === 'superseded' || why === 'closed') return resolve({ superseded: true, retry_after: 1 });
      try { cur = await reread(); } catch { return resolve({ retry_after: 5 }); }
      if (!cur || cur.state === 'revoked') return resolve({ revoked: true });
      const p = pendingOf(cur);
      return resolve({ ...p, retry_after: (p.wake || p.stop) ? 0 : 1 });
    };
    const check = async () => {
      try {
        const r = await reread();
        if (!r || r.state === 'revoked') return finish('changed');
        const p = pendingOf(r);
        if (p.wake || p.stop || (cur.state === 'pending' && r.state !== 'pending')) finish('changed');
      } catch { /* 다음 확인에서 */ }
    };
    const onBus = () => { check(); };
    bus.on(key, onBus);
    tick = setInterval(check, WAIT_RECHECK_MS);
    timer = setTimeout(() => finish('timeout'), WAIT_MAX_MS);
    waiting.set(row.id, finish);
    if (onClose) onClose(() => finish('closed'));
  });
}

const RESULT_TEXT = {
  login_required: { ko: 'PC 의 AI 프로그램에 다시 로그인해야 해요', en: 'The AI program on the PC needs you to sign in again' },
  not_installed: { ko: 'PC 에 AI 실행 프로그램이 설치되어 있지 않아요', en: 'The AI program is not installed on the PC' },
  connection_required: { ko: 'PC 프로그램 메뉴에서 «PlanQ 허락받기» 를 눌러 주세요', en: 'Choose “Allow in PlanQ” in the PC app menu' },
  key_required: { ko: 'PC 프로그램에 본인 API 키를 넣어 주세요', en: 'Enter your API key in the PC app' },
  key_error: { ko: 'PC 의 API 키가 거절됐거나 잔액이 없어요', en: 'The API key on the PC was rejected or is out of credit' },
  workspace_mismatch: { ko: '다른 워크스페이스와 연결되어 있어요', en: 'It is connected to a different workspace' },
  unsupported_config: { ko: 'PC 설정 때문에 안전하게 실행할 수 없었어요', en: 'It could not run safely with this PC setup' },
  timeout: { ko: '시간 안에 끝나지 않았어요', en: 'It did not finish in time' },
  other: { ko: '알 수 없는 이유로 실패했어요', en: 'It failed for an unknown reason' },
};
async function bellFailing(row, result) {
  try {
    const { notify } = require('../../routes/notifications');
    const txt = RESULT_TEXT[result] || RESULT_TEXT.other;
    await notify({
      userId: row.user_id, businessId: row.business_id, eventKind: 'task',
      title: (lang) => (lang === 'en' ? 'The Cue app on your PC failed 3 times in a row' : 'Cue PC 프로그램이 연달아 3번 실패했어요'),
      body: (lang) => txt[lang === 'en' ? 'en' : 'ko'],
      link: '/talk?cue=1', tag: `cue-launcher-fail-${Number(row.id)}`,
      entityType: 'cue_agent_launcher', entityId: Number(row.id),
      skipChannels: ['email', 'kakao', 'whatsapp'], suppressEscalation: true,
    });
    const { Notification } = require('../../models');
    await Notification.update({ messenger_escalated_at: new Date() },
      { where: { user_id: row.user_id, entity_type: 'cue_agent_launcher', entity_id: Number(row.id), messenger_escalated_at: null } });
  } catch (e) { console.warn('[cue-launcher bell]', e.message); }
}

// ─── 7) 결과 알리기 — 연달아 3번 실패면 종 한 번 ───
async function recordResult(row, { result, durationS }) {
  if (!RESULTS.includes(result)) return null;
  const L = Launcher();
  const counts = result !== 'ok' && result !== 'stopped';
  const streak = result === 'ok' ? 0 : (counts ? Math.min((row.fail_streak || 0) + 1, 100) : row.fail_streak || 0);
  await L.update({ last_result: result, last_result_at: new Date(), run_state: 'idle', last_wait_at: new Date(), fail_streak: streak }, { where: { id: row.id } });
  if (counts && streak === FAIL_BELL_AT) {
    await bellFailing(row, result);
  }
  return { result, fail_streak: streak, duration_s: Number.isFinite(Number(durationS)) ? Math.max(0, Math.min(86400, Math.round(Number(durationS)))) : null };
}

// ─── 8) MCP 기기 등록이 부르는 묶기 — 머리 X-PlanQ-Launcher 의 공개 id 가 이 사람·이 워크스페이스의 확인된 프로그램이면 묶는다 ───
//   돌려주는 값: { kind:'launcher', launcher } | { kind:'chat' } | { mismatch:true }
async function bindDevice({ publicId, userId, businessId }) {
  const pid = String(publicId || '');
  if (!pid.startsWith(PUBLIC_PREFIX) || pid.length > 40) return { kind: 'chat' };
  const row = await Launcher().findOne({ where: { public_id: pid, user_id: userId, state: 'confirmed' } });
  if (!row) return { kind: 'chat' };
  if (Number(row.business_id) !== Number(businessId)) return { mismatch: true };
  return { kind: 'launcher', launcher: row };
}

// ─── 9) 본인 키로 쓴 양 적기 — 토큰 수만(내용 없음). 회사 사용량에서 빠지지 않는다(charged 0) ───
//   이 프로그램이 묶인 기기가 지금 잡은 일감이어야 한다. 모델은 우리가 준 것만, 숫자는 한 번 호출로 가능한 만큼만 받는다.
const cap = (v, max) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.min(max, Math.floor(n)) : 0; };
async function recordUse(row, b) {
  const cfg = require('../../config/cueAgentRun');
  if (!row.device_id || !Object.values(cfg.MODELS).some((m) => m.id === b.model)) return null;
  const CueAgentJob = require('../../models/CueAgentJob');
  const job = await CueAgentJob.findOne({ where: { id: Number(b.job_id) || 0, business_id: row.business_id, run_as_user_id: row.user_id, exec_place: 'pc', active_device_id: row.device_id, status: ['claimed', 'running'] } });
  if (!job) return null;
  const u = b.usage && typeof b.usage === 'object' ? b.usage : {};
  const usage = { input_tokens: cap(u.input_tokens, 1e6), cache_creation_input_tokens: cap(u.cache_creation_input_tokens, 1e6), cache_read_input_tokens: cap(u.cache_read_input_tokens, 1e6), output_tokens: cap(u.output_tokens, 128000) };
  await require('./agentMeter').record({ job, model: b.model, usage, keySource: 'personal', turn: (Number(job.turns_used) || 0) + 1, requestId: typeof b.request_id === 'string' && /^req_[\w-]{1,70}$/.test(b.request_id) ? b.request_id : null });
  return { recorded: true };
}

function looksLikeLauncherToken(t) { return String(t || '').startsWith(TOKEN_PREFIX); }

module.exports = {
  recordUse,
  TOKEN_PREFIX, PUBLIC_PREFIX, RESULTS, PLATFORMS, WAKE_REASONS, ALIVE_MS,
  normalizeCode, issueCode, exchangeCode, confirm, revoke, mine, fromToken, view, isAlive,
  request, requestSoft, wakeIfPending, requestStop, wait, recordResult, bindDevice, looksLikeLauncherToken,
  _waiting: waiting,
};
