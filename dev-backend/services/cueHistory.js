// Cue·도움말 대화 기록 — 본인만 보는 사적 기록 (2026-12-14 · Fable 설계 docs/CUE_HISTORY_SYNC_DESIGN.md)
//   Irene: «cue는 왜 이전 내용 다 날리는 거야? 모바일이랑 아이디랑 워크스페이스 같아도 내용 동기화도 안되고 있어 …
//           도움말이나 문의 히스토리는 전체 동기화되어야 하지 않아?»
//
//   - 저장은 /api/cue/help 가 답을 끝낼 때 **여기 한 곳**(saveTurn). 화면이 따로 저장하지 않는다(D3).
//   - kind workspace = 사용자 × 워크스페이스 · kind help = 사용자(business_id 항상 NULL — 워크스페이스 무관).
//   - 읽기 판정: 주인 ∧ (workspace 면 **지금** 그 워크스페이스를 쓸 수 있음 — cueWorkspaceAccess 한 벌)
//     ∧ (패널 대화면 그 대화방/메일을 지금 볼 수 있음 — /help 와 같은 함수). 아니면 404(있는지도 안 알림).
//   - 대리 로그인(impersonator) 은 저장도 조회도 안 한다(D7).
//   - 분석·위키 개선·관리자 통계·에이전트는 이 표를 읽지 않는다(§1-6 경계).
const { Op } = require('sequelize');
const { sequelize } = require('../config/database');
const { workspaceUsable } = require('./cueWorkspaceAccess');
const { cleanText } = require('./cueOutputGuard');

const SURFACES = new Set(['drawer', 'talk', 'mail']);
const CARD_TTL_MS = 24 * 3600 * 1000;      // 저장된 «안 누른 카드» 는 24시간까지(D5)
const CARD_TTL_HIGH_MS = 10 * 60 * 1000;   // 위험 카드(HIGH_TOOLS — 고객 보관·삭제)는 10분
const REMOVED_KEEP_DAYS = 30;              // 멤버에서 빠진 뒤 30일 지나면 그 워크스페이스 대화를 지운다(D8)

const M = () => require('../models');
const kindOfMode = (mode) => (mode === 'workspace' ? 'workspace' : 'help');
const isImpersonating = (req) => !!(req && req.user && req.user.impersonator);

/** 대화 제목 = 첫 질문 앞 60자(줄바꿈·연속 공백 한 칸). AI 로 짓지 않는다(§1-1). */
function titleOf(q) {
  const one = String(q || '').replace(/\s+/g, ' ').trim();
  return (one.length > 60 ? `${one.slice(0, 60)}…` : one) || '—';
}

function highTools() {
  try { return require('./cue_tools').HIGH_TOOLS || new Set(); } catch { return new Set(); }
}

/** 카드 만료 — 판정은 서버 한 곳(화면은 시계를 계산하지 않는다 · §1-4). */
// 턴 시각 — 모델 인스턴스는 createdAt, 날 SQL 행은 created_at. 한쪽만 읽으면 NaN 이 되어 «만료 안 됨» 으로 조용히 떨어진다(2026-12-14 실측).
function turnTime(t) {
  const v = (t && (t.createdAt || t.created_at || (t.get && t.get('createdAt')))) || null;
  return v ? new Date(v).getTime() : NaN;
}

function cardExpired(turn, card, now = Date.now()) {
  if (!turn || !card || card.status !== 'pending') return false;
  const tool = card.proposal && card.proposal.tool;
  if (tool === 'open_screen') return false;   // 실행이 아니라 화면 이동 — 오래돼도 누르면 열린다(권한은 그 화면이 다시 본다)
  const ttl = highTools().has(tool) ? CARD_TTL_HIGH_MS : CARD_TTL_MS;
  const at = turnTime(turn);
  if (!Number.isFinite(at)) return true;   // 시각을 모르면 실행 쪽으로 열지 않는다
  return now - at > ttl;
}

function serializeTurn(t, now = Date.now()) {
  const actions = Array.isArray(t.actions) ? t.actions : [];
  return {
    id: Number(t.id),
    q: t.q,
    a: cleanText(t.a, t.q),   // 막기 전에 저장된 답의 내부 이름도 보이지 않게(행은 고치지 않는다)
    sources: Array.isArray(t.sources) ? t.sources : [],
    actions: actions.map((c) => ({ ...c, expired: cardExpired(t, c, now) })),
    files: Array.isArray(t.files) ? t.files : [],
    log_id: t.log_id || null,
    feedback: t.feedback || null,
    correction: t.correction || null,
    created_at: Number.isFinite(turnTime(t)) ? new Date(turnTime(t)).toISOString() : null,
  };
}

function serializeThread(th) {
  return {
    id: Number(th.id), kind: th.kind, business_id: th.business_id || null, surface: th.surface,
    subject_id: th.subject_id || null, title: th.title, turn_count: th.turn_count, last_turn_at: th.last_turn_at,
  };
}

/** 소켓 «바뀜» 신호 — 번호만(내용 0). 받은 기기가 HTTP 로 다시 읽어 권한 확인이 매번 돈다(§3). */
function emitChanged(req, userId, payload) {
  try {
    const io = req && req.app && req.app.get('io');
    if (io) io.to(`user:${userId}`).emit('cue:history_changed', payload);
  } catch (e) { console.warn('[cueHistory] emit', e.message); }
}

/** 패널 대상(대화방·메일 스레드)을 지금 볼 수 있나 — /help 와 같은 함수(새 술어 X). */
async function panelSubjectAccessible(userId, platformRole, businessId, surface, subjectId) {
  if (!subjectId) return false;
  try {
    if (surface === 'talk') {
      const { Conversation } = M();
      const AS = require('../middleware/access_scope');
      const conv = await Conversation.findOne({ where: { id: subjectId, business_id: businessId }, attributes: ['id', 'business_id', 'client_id', 'channel_type'] });
      if (!conv || AS.isPlatformConversation(conv)) return false;
      const scope = await AS.getUserScope(userId, businessId, platformRole);
      return !!(await AS.canAccessConversation(userId, conv, scope));
    }
    if (surface === 'mail') {
      const { EmailThread } = M();
      const { accessibleAccountIds } = require('./mailIdentity');
      const th = await EmailThread.findOne({ where: { id: subjectId, business_id: businessId }, attributes: ['id', 'account_id'] });
      if (!th) return false;
      return (await accessibleAccountIds(businessId, userId)).includes(th.account_id);
    }
  } catch (e) { console.warn('[cueHistory] panel access', e.message); }
  return false;
}

/** 이 대화를 지금 이 사람이 읽어도 되나(주인 · 워크스페이스 · 패널 대상). */
async function threadReadable(req, th) {
  if (!th || Number(th.user_id) !== Number(req.user.id)) return false;
  if (th.kind === 'help') return !th.business_id;
  if (!th.business_id || !(await workspaceUsable(req.user.id, th.business_id))) return false;
  if (th.surface === 'talk' || th.surface === 'mail') {
    return panelSubjectAccessible(req.user.id, req.user.platform_role, th.business_id, th.surface, th.subject_id);
  }
  return true;
}

/** 저장할 요청인가 — 새 화면 표시(history_on) · 로그인 · 대리 로그인 아님. */
function wantsSave(req) {
  const b = req.body || {};
  return !!(b.history_on && req.user && req.user.id && !isImpersonating(req));
}

/**
 * /api/cue/help 끝에서 한 턴을 저장한다. 실패는 던지지 않고 { saved:false } — 답은 그대로 나간다(§1-3 ⑤).
 * @param {object} o
 * @param {'workspace'|'qhelper'} o.mode
 * @param {number|null} o.businessId   workspace 모드에서 서버가 정한 워크스페이스(workspaceBizId)
 * @param {{talk:number|null, mail:number|null}} o.panelAllowed  /help 가 이미 권한 확인을 끝낸 대상 id
 * @returns {Promise<null | {saved:boolean, thread_id?:number, turn_id?:number, thread_title?:string}>} null = 저장 대상 아님
 */
async function saveTurn(req, o) {
  if (!wantsSave(req)) return null;
  const b = req.body || {};
  const kind = kindOfMode(o.mode);
  const bizId = kind === 'workspace' ? (o.businessId || null) : null;
  if (kind === 'workspace' && !bizId) return null;
  if (!o.answer && !(o.proposals && o.proposals.length)) return null;
  const surface = SURFACES.has(b.surface) ? b.surface : 'drawer';
  let subjectId = null;
  if (surface !== 'drawer') {
    // 패널: 서버가 이미 확인한 대상과 같을 때만(새 술어 X · §1-3 ②). 도움말은 패널이 없다.
    subjectId = Number(b.subject_id);
    const allowed = surface === 'talk' ? o.panelAllowed?.talk : o.panelAllowed?.mail;
    if (kind !== 'workspace' || !Number.isInteger(subjectId) || !allowed || Number(allowed) !== subjectId) return null;
  }
  const { CueThread, CueTurn } = M();
  const userId = req.user.id;
  const curIds = Array.isArray(o.fileIds) ? o.fileIds : [];
  const meta = Array.isArray(b.file_meta) ? b.file_meta : [];
  const files = curIds.map((id) => {
    const m = meta.find((x) => Number(x && x.id) === Number(id));
    return { id: Number(id), name: String((m && m.name) || `#${id}`).slice(0, 200) };
  });
  const actions = (o.proposals || []).slice(0, 5).map((p) => ({ proposal: p, status: 'pending' }));
  try {
    let created = false;
    const out = await sequelize.transaction(async (t) => {
      let th = null;
      if (surface !== 'drawer') {
        const where = { user_id: userId, business_id: bizId, surface, subject_id: subjectId };
        th = await CueThread.findOne({ where, transaction: t });
        if (!th) {
          try { th = await CueThread.create({ ...where, kind, title: titleOf(o.q), turn_count: 0, last_turn_at: new Date() }, { transaction: t }); created = true; }
          catch (e) {
            if (e.name !== 'SequelizeUniqueConstraintError') throw e;
            th = await CueThread.findOne({ where });   // 다른 기기가 막 만들었다 — 그것을 쓴다
          }
        }
      } else {
        const tid = Number(b.thread_id);
        if (Number.isInteger(tid) && tid > 0) {
          // 남의 대화·다른 워크스페이스·다른 종류의 번호면 버리고 새 대화(절대 붙이지 않는다 · §1-3 ②)
          th = await CueThread.findOne({ where: { id: tid, user_id: userId, kind, business_id: bizId, surface: 'drawer' }, transaction: t });
        }
        if (!th) {
          th = await CueThread.create({ user_id: userId, kind, business_id: bizId, surface: 'drawer', subject_id: null, title: titleOf(o.q), turn_count: 0, last_turn_at: new Date() }, { transaction: t });
          created = true;
        }
      }
      const turn = await CueTurn.create({
        thread_id: th.id, user_id: userId, business_id: bizId,
        q: String(o.q || ''), a: String(o.answer || ''),
        sources: o.sources && o.sources.length ? o.sources : null,
        actions: actions.length ? actions : null,
        files: files.length ? files : null,
        log_id: o.logId || null,
      }, { transaction: t });
      // 새 목록이 앞 초안을 대신한다 — 두 카드가 같이 살아 있으면 같은 업무를 두 번 만든다(P1-A)
      if (o.supersedes) {
        const old = await CueTurn.findOne({ where: { id: o.supersedes.turnId, user_id: userId, thread_id: th.id }, transaction: t, lock: t.LOCK.UPDATE });
        const acts = old && Array.isArray(old.actions) ? old.actions.map((c) => ({ ...c })) : []; const c = acts[o.supersedes.cardIdx];
        if (c && c.status === 'pending') { acts[o.supersedes.cardIdx] = { ...c, status: 'dismissed', superseded: true }; await old.update({ actions: acts }, { transaction: t }); }
      }
      await CueThread.update({ turn_count: sequelize.literal('turn_count + 1'), last_turn_at: new Date() }, { where: { id: th.id }, transaction: t });
      return { thread_id: Number(th.id), turn_id: Number(turn.id), title: th.title };
    });
    emitChanged(req, userId, { kind, business_id: bizId, thread_id: out.thread_id, turn_id: out.turn_id, change: 'turn', surface, subject_id: subjectId });
    return { saved: true, thread_id: out.thread_id, turn_id: out.turn_id, ...(created ? { thread_title: out.title } : {}) };
  } catch (e) {
    console.warn('[cueHistory] save failed', e.message);
    return { saved: false };
  }
}

/**
 * 저장된 카드 실행 — 턴 행을 잠가 두 기기에서 눌러도 한 번만(§1-4). run() 은 실제 실행(executeTool).
 * @returns {Promise<{http:number, body:object}>}
 */
async function executeCard(req, { turnId, cardIdx, tool, businessId, run }) {
  const { CueTurn } = M();
  const t = await sequelize.transaction();
  try {
    const turn = await CueTurn.findOne({ where: { id: turnId, user_id: req.user.id }, transaction: t, lock: t.LOCK.UPDATE });
    if (!turn) { await t.rollback(); return { http: 404, body: { success: false, message: 'not_found' } }; }
    if (turn.business_id && Number(turn.business_id) !== Number(businessId)) { await t.rollback(); return { http: 409, body: { success: false, message: 'card_other_workspace' } }; }
    const actions = Array.isArray(turn.actions) ? turn.actions.map((c) => ({ ...c })) : [];
    const card = actions[cardIdx];
    if (!card) { await t.rollback(); return { http: 404, body: { success: false, message: 'not_found' } }; }
    if (!card.proposal || card.proposal.tool !== tool) { await t.rollback(); return { http: 400, body: { success: false, message: 'card_mismatch' } }; }
    if (card.status === 'done') { await t.rollback(); return { http: 200, body: { success: true, data: { ...(card.result || {}), replayed: true }, message: 'replayed' } }; }
    if (card.status === 'dismissed') { await t.rollback(); return { http: 409, body: { success: false, message: 'card_dismissed' } }; }
    if (cardExpired(turn, card)) { await t.rollback(); return { http: 410, body: { success: false, message: 'card_expired' } }; }
    const r = await run();
    if (!r.ok) {
      await t.rollback();
      return { http: r.http || 400, body: r.footprint ? { success: false, message: r.code, footprint: r.footprint } : { success: false, message: r.code } };
    }
    actions[cardIdx] = { ...card, status: 'done', result: r.data };
    await turn.update({ actions }, { transaction: t });
    await t.commit();
    emitChanged(req, req.user.id, { kind: turn.business_id ? 'workspace' : 'help', business_id: turn.business_id || null, thread_id: Number(turn.thread_id), turn_id: Number(turn.id), change: 'card' });
    return { http: 201, body: { success: true, data: r.data, message: 'executed' } };
  } catch (e) {
    await t.rollback().catch(() => {});
    throw e;
  }
}

/** 하루 정리 — 멤버에서 빠진 지 30일 지난 (사용자, 워크스페이스) 의 workspace 대화. 다시 들어왔거나 활성 고객이면 남긴다. 멱등. */
// cronalive-exempt: 지운 워크스페이스의 기록도 30일 지나면 지우는 쪽이 맞다(사적 기록 — 남길 까닭이 없다). 워크스페이스 정리(workspacePurge)도 따로 지운다
async function purgeRemovedMembers(now = new Date()) {
  const cutoff = new Date(now.getTime() - REMOVED_KEEP_DAYS * 86400000);
  const [rows] = await sequelize.query(`
    SELECT DISTINCT ct.id FROM cue_threads ct
      JOIN business_members bm ON bm.user_id = ct.user_id AND bm.business_id = ct.business_id
     WHERE ct.kind = 'workspace' AND bm.removed_at IS NOT NULL AND bm.removed_at < :cutoff
       AND NOT EXISTS (SELECT 1 FROM business_members b2 WHERE b2.user_id = ct.user_id AND b2.business_id = ct.business_id AND b2.removed_at IS NULL)
       AND NOT EXISTS (SELECT 1 FROM clients c WHERE c.user_id = ct.user_id AND c.business_id = ct.business_id AND c.status = 'active')
     LIMIT 5000`, { replacements: { cutoff } });
  const ids = rows.map((r) => r.id);
  if (!ids.length) return { threads: 0, turns: 0 };
  const { CueThread, CueTurn } = M();
  const turns = await CueTurn.destroy({ where: { thread_id: { [Op.in]: ids } } });
  const threads = await CueThread.destroy({ where: { id: { [Op.in]: ids } } });
  return { threads, turns };
}

/** 라우트용 — 본문에 turn_id·card_idx 가 있으면 executeCard, 없으면 null(종전 실행 경로) */
async function executeCardFromBody(req, o) {
  // 대리 로그인은 본인 기록을 읽지도 적지도 않는다(D7) — 종전(기록 없는) 실행 경로로 보낸다(Fable 2026-12-14 지적)
  if (isImpersonating(req)) return null;
  const turnId = Number(req.body && req.body.turn_id); const cardIdx = Number(req.body && req.body.card_idx);
  if (!(Number.isInteger(turnId) && turnId > 0 && Number.isInteger(cardIdx) && cardIdx >= 0)) return null;
  return executeCard(req, { ...o, turnId, cardIdx });
}

module.exports = {
  executeCardFromBody,
  titleOf, cardExpired, serializeTurn, serializeThread, emitChanged, threadReadable, panelSubjectAccessible,
  wantsSave, saveTurn, executeCard, purgeRemovedMembers, kindOfMode, isImpersonating,
  CARD_TTL_MS, CARD_TTL_HIGH_MS,
};
