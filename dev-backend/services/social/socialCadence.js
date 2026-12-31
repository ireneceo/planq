// SNS 리듬 — 요일·시각 자리에 게시물을 하나씩 (docs/SNS_MARKETING_STRATEGY.md §3.6 · Fable 판정 F5 · F1 D3·D4·D6·D9). AI 없음.
//   ★ 새 칸·새 상태 없음 — 자리 시각은 있는 social_posts.scheduled_at(고치면·취소하면 socialTransition 이 이미 비운다). 승인된 것이 시각을 기다릴 뿐.
//   ★ 발송기 조건은 한 함수 sendableWhere(account, now, s) — nextCandidate 에 흩지 않는다:
//       리듬 켜진 SNS 자리 = scheduled_at <= now ∧ (첫 시도면 scheduled_at > now − 6시간) · 재시도 예약(attempt_count > 0)은 그대로 ·
//       리듬 꺼지면 {} = 지금 동작(승인 순 · 하루 몫). 유튜브는 리듬 밖(하루 6편 그대로).
//   ★ 놓친 자리(6시간 넘게 지난 첫 시도)는 몰아서 내보내지 않는다 — scheduled_at 을 비우고(원장 slot_missed) 다음 자리 후보로.
//   ★ 같은 게시물 두 자리 0 — 자리 넣기는 조건부 UPDATE(scheduled_at IS NULL) 1행일 때만.
//   주 상한 = KST 월~일, sending_at 으로 센다(하루 몫과 같은 기준) + 그 주에 이미 넣은 자리. 자리마다 계정(자리 = provider × lang) 하나에 1건.
//   ★ 영상은 자리에 넣지 않는다(2026-12-31 · D150 «기능 설명 영상은 유튜브에 두고 다른 채널에 자동으로 퍼뜨리지 않는다») — 설정에 남은 영상 자리는 slotsBetween 이 버린다.
//   ★ 자리는 채널마다 slotsFor 한 함수 — 스레드 ko = 월·수·금 10:00(장면 글 8편 먼저 · socialScene) · 그 밖 = 설정의 글 자리.
//   후보 고르기: 그 주 계획(content_plans)이 정한 것 먼저 → 오래 승인된 글 먼저. 낼 글이 없으면 비운다.
//   보류(supply_hold)는 자리에 넣지 않고 발송기도 집지 않는다 — 사람이 풀면(또는 직접 승인) NULL.
//   cronalive-exempt: 플랫폼 마케팅 도구 — business_id 없는 표(social_*·content_*)만 고른다.
const { Op } = require('sequelize');
const { SocialAccount, SocialPost, SocialPostLog, HelpArticle, ContentPlan } = require('../../models');
const { BLOG_WHERE } = require('../publicContent');
const contentSettings = require('../content/contentSettings');

const LOOKAHEAD_DAYS = 14;
const MISSED_MS = 6 * 3600_000;
const DAY = 86_400_000;
const KST = 9 * 3600_000;
const TEXT_KINDS = ['image', 'carousel', 'text'];
const OPEN_STATUSES = ['draft', 'approved'];
const SENT_STATUSES = ['sending', 'sent', 'failed'];

/** 리듬을 타는 채널 — 자동 발송 채널 중 유튜브(하루 6편 · 리듬 밖) 빼고 */
const CADENCE_PROVIDERS = require('./socialProviders').AUTO_PROVIDERS.filter((p) => p !== 'youtube');
const isCadenceProvider = (provider) => CADENCE_PROVIDERS.includes(provider);
const scene = () => require('./socialScene');

const kstDay = (d) => new Date(d.getTime() + KST).toISOString().slice(0, 10);
const kstWeekday = (d) => new Date(d.getTime() + KST).getUTCDay();
function atKst(day, time) { return new Date(`${day}T${time}:00+09:00`); }
/** 그 시각이 든 주의 월요일 00:00 KST */
function weekStart(d) {
  const day = kstDay(d);
  const wd = kstWeekday(d);
  const back = (wd + 6) % 7;
  return new Date(atKst(day, '00:00').getTime() - back * DAY);
}

/**
 * 설정의 공용 글 자리 [from, to) — [{at, kind:'text', extra}] 시각 순. 영상 자리는 여기 한 곳에서 버린다. 늘리기 덧자리는 리듬을 처음 켠 날 + 4주 전까지만(D3).
 */
function slotsBetween(s, from, to) {
  const rampEnd = contentSettings.rampUntil(s);
  const base = s.cadence.slots.map((x) => ({ ...x, extra: false }));
  const extra = s.cadence.ramp.enabled ? s.cadence.ramp.extra.map((x) => ({ ...x, extra: true })) : [];
  return expand([...base, ...extra].filter((x) => x.kind === 'text'), rampEnd, from, to);
}

/** 채널 자리 — 스레드 ko 는 장면 글 자리(월·수·금) · 그 밖은 공용 글 자리. 자리를 묻는 곳은 전부 이 함수 */
function slotsFor(provider, lang, s, from, to) {
  if (scene().isSceneSlotAccount({ provider, lang })) return expand(scene().SCENE_SLOTS.map((x) => ({ ...x, kind: 'text', extra: false })), null, from, to);
  return slotsBetween(s, from, to);
}

function expand(list, rampEnd, from, to) {
  const out = [];
  for (let t = new Date(atKst(kstDay(from), '00:00')); t < to; t = new Date(t.getTime() + DAY)) {
    const day = kstDay(t);
    const wd = kstWeekday(t);
    for (const sl of list) {
      if (sl.weekday !== wd) continue;
      if (sl.extra && !(rampEnd && day < rampEnd)) continue;
      const at = atKst(day, sl.time);
      if (at >= from && at < to) out.push({ at, kind: sl.kind, extra: sl.extra });
    }
  }
  return out.sort((a, b) => a.at - b.at);
}

/**
 * 발송기 조건 한 곳 — nextCandidate 가 Op.and 에 넣는다. 리듬이 꺼졌거나 리듬 밖 채널이면 {}(지금 동작).
 * @param {{provider:string}} account
 */
function sendableWhere(account, now, s) {
  if (!s || !s.cadence.enabled || !isCadenceProvider(account.provider)) return {};
  return {
    scheduled_at: { [Op.ne]: null, [Op.lte]: now },
    [Op.or]: [{ attempt_count: { [Op.gt]: 0 } }, { scheduled_at: { [Op.gt]: new Date(now.getTime() - MISSED_MS) } }],
  };
}

/** 주 상한에 닿았나 — 그 계정 자리(provider × lang)의 이번 주(KST 월~일) 시도 수(sending_at) */
async function weekUsed(provider, lang, now, t) {
  const ws = weekStart(now);
  return SocialPost.count({ where: { provider, lang, sending_at: { [Op.gte]: ws, [Op.lt]: new Date(ws.getTime() + 7 * DAY) }, status: SENT_STATUSES }, transaction: t });
}

/** 그 주에 이미 쓴(보냄) + 넣어 둔(아직 안 나감) 자리 수 */
async function weekLoad(provider, lang, at) {
  const ws = weekStart(at);
  const we = new Date(ws.getTime() + 7 * DAY);
  return SocialPost.count({
    where: {
      provider, lang,
      [Op.or]: [
        { status: SENT_STATUSES, sending_at: { [Op.gte]: ws, [Op.lt]: we } },
        { status: OPEN_STATUSES, scheduled_at: { [Op.gte]: ws, [Op.lt]: we } },
      ],
    },
  });
}

async function logSlot(postId, action, message) {
  const p = await SocialPost.findByPk(postId, { attributes: ['id', 'status'] });
  await SocialPostLog.create({ post_id: postId, from_status: p ? p.status : null, to_status: p ? p.status : null, action, message: message ? String(message).slice(0, 500) : null, user_id: null });
}

/** 놓친 자리 — 6시간 넘게 지난 첫 시도는 자리를 비운다(몰아 보내기 0). 비운 수 */
async function releaseMissed(now) {
  const rows = await SocialPost.findAll({
    where: { status: OPEN_STATUSES, attempt_count: 0, scheduled_at: { [Op.ne]: null, [Op.lte]: new Date(now.getTime() - MISSED_MS) } },
    attributes: ['id', 'provider', 'scheduled_at'],
  });
  let n = 0;
  for (const r of rows) {
    if (!isCadenceProvider(r.provider)) continue;
    const [u] = await SocialPost.update({ scheduled_at: null }, { where: { id: r.id, scheduled_at: r.scheduled_at, attempt_count: 0 } });
    if (u === 1) { n += 1; await logSlot(r.id, 'slot_missed', `missed ${new Date(r.scheduled_at).toISOString()}`); }
  }
  return n;
}

// ── 후보 ─────────────────────────────────────────────
// 후보 거르기 고리 — S4(supplyGate)가 «품질 기록이 있어야 하는 것» 을 더한다. 기본 = 사람·발행 의사로 승인된 것.
const filters = { eligible: async (posts) => posts.filter((p) => p.status === 'approved'), draftsAllowed: async () => false };
function setCandidateFilter(fn, { draftsAllowed } = {}) { filters.eligible = fn; if (draftsAllowed) filters.draftsAllowed = draftsAllowed; }

function ownershipWhere(account, singleOfSlot) {
  return singleOfSlot ? { [Op.or]: [{ account_id: account.id }, { account_id: null }] } : { account_id: account.id };
}

async function textCandidates(account, single) {
  const statuses = (await filters.draftsAllowed()) ? OPEN_STATUSES : ['approved'];
  const posts = await SocialPost.findAll({
    where: { provider: account.provider, lang: account.lang || 'ko', kind: TEXT_KINDS, status: statuses, scheduled_at: null, supply_hold: null, article_id: { [Op.ne]: null }, [Op.and]: [ownershipWhere(account, single)] },
    order: [['approved_at', 'ASC'], ['id', 'ASC']], limit: 300,
  });
  if (!posts.length) return [];
  // 공개된 글이거나(BLOG_WHERE) · 상황판 글로 공개 예약이 있는 것(S4 — 슬롯 하루 전 서버가 공개)
  const arts = await HelpArticle.findAll({ where: { id: [...new Set(posts.map((p) => p.article_id))] }, attributes: ['id', 'is_published', 'visibility', 'blog_published_at', 'blog_category', 'supply_meta'] });
  const pub = new Set((await HelpArticle.findAll({ where: { ...BLOG_WHERE, id: arts.map((a) => a.id) }, attributes: ['id'] })).map((a) => a.id));
  const intent = new Set(arts.filter((a) => a.supply_meta && a.supply_meta.publish_intent && !pub.has(a.id)).map((a) => a.id));
  const live = posts.filter((p) => pub.has(p.article_id) || (intent.has(p.article_id) && p.status === 'draft'));
  const ok = new Set((await filters.eligible(live)).map((p) => p.id));
  return live.filter((p) => ok.has(p.id));
}

/** 그 주 계획이 이 자리에 정해 둔 게시물 id 들(post_id · article_id → 그 글의 이 자리 게시물) */
async function plannedIds(account, slot) {
  const ws = kstDay(weekStart(slot.at));
  const plan = await ContentPlan.findOne({ where: { week_start: ws }, attributes: ['items'] });
  const items = plan && Array.isArray(plan.items) ? plan.items : [];
  const out = { posts: [], articles: [], projects: [] };
  // 모양 = services/content/supplyPlan.save 가 검증해 저장한 것({slot_at, provider?, kind, ref:{post_id|article_id|video_project_id}}) — 한 곳에서만 만든다
  for (const it of items) {
    if (!it || !it.slot_at || new Date(it.slot_at).getTime() !== slot.at.getTime()) continue;
    if (it.kind && it.kind !== slot.kind) continue;
    if (it.provider && it.provider !== account.provider) continue;
    const ref = it.ref || {};
    if (Number.isInteger(ref.post_id)) out.posts.push(ref.post_id);
    if (Number.isInteger(ref.article_id)) out.articles.push(ref.article_id);
    if (Number.isInteger(ref.video_project_id)) out.projects.push(ref.video_project_id);
  }
  return out;
}

/** 자리 하나의 후보 — 계획이 정한 것 먼저, 없으면 오래 승인된 것 · 없으면 null(영상으로 채우지 않는다 — D150) */
async function pickFor(account, slot, single) {
  const texts = await textCandidates(account, single);
  if (!texts.length) return null;
  const planned = await plannedIds(account, slot);
  return texts.find((x) => planned.posts.includes(x.id) || planned.articles.includes(x.article_id)) || texts[0];
}

/** 리듬을 타는 계정들 — 자리(provider × lang)가 준비됨 ∧ active ∧ 토큰 있음. [{account, single}] */
async function cadenceAccounts() {
  const socialSettings = require('./socialSettings');
  const ss = await socialSettings.getSettings();
  const accs = await SocialAccount.findAll({ where: { status: 'active' }, order: [['id', 'ASC']] });
  const out = [];
  for (const a of accs) {
    const lang = a.lang || 'ko';
    if (!isCadenceProvider(a.provider) || !socialSettings.readyOf(ss.ready, a.provider, lang) || !a.getDataValue('access_token_enc')) continue;
    const n = accs.filter((x) => x.provider === a.provider && (x.lang || 'ko') === lang).length;
    out.push({ account: a, single: n === 1 });
  }
  return out;
}

/** 앞으로 14일 자리에 후보 넣기 — 넣은 수 · 빈 자리 수 */
async function assignUpcoming(now, s) {
  const accounts = await cadenceAccounts();
  let assigned = 0; let empty = 0; let capped = 0;
  for (const { account, single } of accounts) {
    const lang = account.lang || 'ko';
    // 장면 글이 남아 있는 동안 스레드 ko 자리는 장면 글만 — 관문에 막혀 비어도 다른 글로 채우지 않는다
    if (scene().isSceneSlotAccount(account) && (await scene().state()).remaining) { assigned += await scene().assignHead(account, now, s); continue; }
    const slots = slotsFor(account.provider, lang, s, now, new Date(now.getTime() + LOOKAHEAD_DAYS * DAY));
    const taken = await SocialPost.findAll({ where: { provider: account.provider, lang, scheduled_at: slots.map((x) => x.at), status: { [Op.ne]: 'canceled' } }, attributes: ['scheduled_at'] });
    const takenAt = new Set(taken.map((x) => new Date(x.scheduled_at).getTime()));
    for (const slot of slots) {
      if (takenAt.has(slot.at.getTime())) continue;
      if ((await weekLoad(account.provider, lang, slot.at)) >= s.weekly_cap.per_account) { capped += 1; continue; }
      const c = await pickFor(account, slot, single);
      if (!c) { empty += 1; continue; }
      const [n] = await SocialPost.update({ scheduled_at: slot.at }, { where: { id: c.id, scheduled_at: null, status: c.status, supply_hold: null } });
      if (n === 1) {
        assigned += 1; takenAt.add(slot.at.getTime());
        await logSlot(c.id, 'slot_assign', `${slot.kind} ${slot.at.toISOString()}`);
      }
    }
  }
  return { assigned, empty, capped };
}

// 자리 시각이 된 게시물 처리 고리 — S4(supplyGate)가 draft 를 approveBySupply 로 · 품질로 들어온 승인분을 다시 검사한다
const dueHooks = [];
function onDue(fn) { dueHooks.push(fn); }

/**
 * 한 바퀴(발송기 tick 앞에서) — 놓친 자리 비우기 → 장면 글·영상 자리 정리와 관문(socialScene.prepare) → 시각이 된 자리 처리 → 앞으로 14일 자리 넣기.
 * @returns {{skipped?:string, missed, due, assigned, empty, capped}}
 */
async function tick(now = new Date()) {
  const s = await contentSettings.get();
  if (!s.cadence.enabled) return { skipped: 'cadence_off' };
  const missed = await releaseMissed(now);
  const sceneRun = await scene().prepare(now, await cadenceAccounts());
  let due = 0;
  for (const fn of dueHooks) due += (await fn(now, s)) || 0;
  const r = await assignUpcoming(now, s);
  return { missed, due, ...r, scene: sceneRun };
}

/** 사람이 승인하면 나갈 시각(F4-7) — 그 자리(provider·lang·종류)의 다음 빈 자리. 리듬 꺼짐 = null(지금처럼 바로) */
async function nextFreeSlot(provider, lang, kind, now = new Date()) {
  const s = await contentSettings.get();
  if (!s.cadence.enabled || !isCadenceProvider(provider) || kind === 'video') return null;
  // 장면 글이 남은 스레드 ko 는 언제 비는지 모른다 — 지킬 수 없는 시각을 알려 주지 않는다
  if (scene().isSceneSlotAccount({ provider, lang }) && (await scene().state()).remaining) return null;
  const slots = slotsFor(provider, lang, s, now, new Date(now.getTime() + 8 * 7 * DAY));
  if (!slots.length) return null;
  const taken = await SocialPost.findAll({ where: { provider, lang, scheduled_at: slots.map((x) => x.at), status: { [Op.ne]: 'canceled' } }, attributes: ['scheduled_at'] });
  const takenAt = new Set(taken.map((x) => new Date(x.scheduled_at).getTime()));
  for (const sl of slots) {
    if (takenAt.has(sl.at.getTime())) continue;
    if ((await weekLoad(provider, lang, sl.at)) >= s.weekly_cap.per_account) continue;
    return sl.at;
  }
  return null;
}

/** [이번엔 빼기] — 확인 없이 · 그 게시물만 보류(자리 비움 → 다음 바퀴에 다음 후보가 채움). 사람 행위 감사 */
async function skipPost(id, userId, reason = 'skipped_by_admin') {
  const post = await SocialPost.findByPk(id, { attributes: ['id', 'status', 'scheduled_at', 'supply_hold', 'provider'] });
  if (!post) return { ok: false, code: 'not_found', status: 404 };
  if (!OPEN_STATUSES.includes(post.status)) return { ok: false, code: `not_skippable_${post.status}`, status: 409 };
  const [n] = await SocialPost.update({ scheduled_at: null, supply_hold: String(reason).slice(0, 60) }, { where: { id, status: post.status } });
  if (n !== 1) return { ok: false, code: 'changed', status: 409 };
  await logSlot(id, 'slot_skip', reason);
  const { writeAudit } = require('../auditService');
  await writeAudit({ userId, businessId: null, action: 'content.skip_post', targetType: 'social_post', targetId: id, oldValue: { scheduled_at: post.scheduled_at, supply_hold: post.supply_hold }, newValue: { scheduled_at: null, supply_hold: reason } });
  return { ok: true };
}

/** 보류 풀기 — 다음 빈 자리 후보로 돌아간다 */
async function unholdPost(id, userId) {
  const post = await SocialPost.findByPk(id, { attributes: ['id', 'status', 'supply_hold'] });
  if (!post) return { ok: false, code: 'not_found', status: 404 };
  if (!post.supply_hold) return { ok: true, unchanged: true };
  await SocialPost.update({ supply_hold: null }, { where: { id } });
  await logSlot(id, 'hold_release', post.supply_hold);
  const { writeAudit } = require('../auditService');
  await writeAudit({ userId, businessId: null, action: 'content.unhold_post', targetType: 'social_post', targetId: id, oldValue: { supply_hold: post.supply_hold }, newValue: { supply_hold: null } });
  return { ok: true };
}

module.exports = {
  tick, sendableWhere, plannedIds, weekUsed, weekLoad, weekStart, slotsBetween, slotsFor, nextFreeSlot, skipPost, unholdPost, releaseMissed, assignUpcoming,
  isCadenceProvider, CADENCE_PROVIDERS, setCandidateFilter, onDue, cadenceAccounts, kstDay, MISSED_MS, LOOKAHEAD_DAYS, TEXT_KINDS, OPEN_STATUSES,
};
