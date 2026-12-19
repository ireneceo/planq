// 자동 운영 설정 — 읽기·쓰기 한 곳 (docs/SNS_MARKETING_STRATEGY.md §3.3 · Fable 판정 F4-1·F1 D2·D3·D9).
//   저장 = platform_settings.content_supply(JSON). **최상위 enabled 는 두지 않는다**(F4-1 — 전체 값 + 단계 값은 정본이 둘이 된다).
//   단계 켜기/끄기는 단계마다: plan(① 계획 — 상황판이 읽고 따른다) · cadence(⑤ SNS 리듬) · auto_approve(품질 통과 자동 승인) · article_auto_publish(글 자동 공개).
//   ③ 유튜브 올리기의 켜기/끄기는 기존 «준비됨»(socialSettings youtube·ko) 그대로 — 여기서 따로 두지 않는다.
//   [모두 멈추기](stopAll) = ① 계획 끔 · ③ 유튜브 준비됨 끔 · ⑤ 리듬 끔 + SNS 자리 «준비됨» 끔(리듬이 꺼지면 옛 동작 = 승인분이 하루 몫대로 나가므로,
//     «멈춤» 이 정말 0 발송이 되게 채널 준비됨도 같이 끈다 — 끄는 쪽만, 확인 없이). 켜기는 단계마다 다시.
//   시각은 모두 한국 시각(KST) 'HH:MM' · 요일 0=일 … 6=토. 상황판(말레이시아 시계)은 이것을 읽어 바꿔 쓴다.
const { PlatformSetting } = require('../../models');

class ContentSettingsError extends Error { constructor(code, status = 400) { super(code); this.code = code; this.status = status; } }

const KINDS = ['video', 'text'];
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const RAMP_WEEKS = 4;          // D3 — 처음 4주 주 3회, 그 뒤 자동으로 주 2회
const MAX_PER_WEEK = 3;        // D3 — 주 4회 이상은 안 한다(계정당 주 상한과 같은 수)

const DEFAULTS = Object.freeze({
  plan: { enabled: false, weekday: 0, time: '21:00' },
  cadence: {
    enabled: false,
    started_on: null,            // 리듬을 처음 켠 날(KST YYYY-MM-DD) — 늘리기 4주의 시작(D3 · 고정 날짜 아님). 한 번 적히면 안 바뀐다
    slots: [{ weekday: 2, time: '10:00', kind: 'video' }, { weekday: 4, time: '10:00', kind: 'text' }],   // D9 화·목 10:00
    ramp: { enabled: true, extra: [{ weekday: 6, time: '10:00', kind: 'video' }] },                         // D3 토 10:00 영상
  },
  auto_approve: { enabled: false },
  article_auto_publish: { enabled: false },
  weekly_cap: { per_account: 3 },
  run_request: { at: null },       // «지금 한 번 돌리기 요청» — 상황판이 다음 확인(1시간 안)에 연다
  stopped: { at: null, by: null },  // 마지막 [모두 멈추기]
});

const clone = (x) => JSON.parse(JSON.stringify(x));

function normSlot(x) {
  const weekday = Number(x && x.weekday);
  const time = String((x && x.time) || '');
  const kind = String((x && x.kind) || '');
  if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) throw new ContentSettingsError('bad_weekday');
  if (!TIME_RE.test(time)) throw new ContentSettingsError('bad_time');
  if (!KINDS.includes(kind)) throw new ContentSettingsError('bad_kind');
  return { weekday, time, kind };
}

/** 저장본 → 모양을 맞춘 값(모르는 칸은 버리고, 빠진 칸은 기본값) — 읽는 곳 전부가 이 모양만 본다 */
function normalize(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const d = clone(DEFAULTS);
  const pick = (o, k) => (o && typeof o === 'object' ? o[k] : undefined);
  const safeSlots = (arr, fallback) => {
    if (!Array.isArray(arr)) return fallback;
    try { return arr.map(normSlot); } catch { return fallback; }
  };
  const p = pick(r, 'plan') || {};
  d.plan.enabled = p.enabled === true;
  if (Number.isInteger(p.weekday) && p.weekday >= 0 && p.weekday <= 6) d.plan.weekday = p.weekday;
  if (TIME_RE.test(String(p.time || ''))) d.plan.time = p.time;
  const c = pick(r, 'cadence') || {};
  d.cadence.enabled = c.enabled === true;
  d.cadence.started_on = /^\d{4}-\d{2}-\d{2}$/.test(String(c.started_on || '')) ? c.started_on : null;
  d.cadence.slots = safeSlots(c.slots, d.cadence.slots);
  const ramp = c.ramp || {};
  d.cadence.ramp.enabled = ramp.enabled !== false;
  d.cadence.ramp.extra = safeSlots(ramp.extra, d.cadence.ramp.extra);
  d.auto_approve.enabled = pick(r, 'auto_approve')?.enabled === true;
  d.article_auto_publish.enabled = pick(r, 'article_auto_publish')?.enabled === true;
  const cap = Number(pick(r, 'weekly_cap')?.per_account);
  if (Number.isInteger(cap) && cap >= 1 && cap <= MAX_PER_WEEK) d.weekly_cap.per_account = cap;
  const at = pick(r, 'run_request')?.at;
  d.run_request.at = at && !Number.isNaN(new Date(at).getTime()) ? new Date(at).toISOString() : null;
  const st = pick(r, 'stopped') || {};
  d.stopped = { at: st.at && !Number.isNaN(new Date(st.at).getTime()) ? new Date(st.at).toISOString() : null, by: Number.isInteger(st.by) ? st.by : null };
  return d;
}

async function row() {
  const r = await PlatformSetting.findOne({ order: [['id', 'ASC']] });
  if (!r) throw new ContentSettingsError('platform_settings_missing', 500);
  return r;
}

async function get() { return normalize((await row()).content_supply); }

const kstDate = (d = new Date()) => new Date(d.getTime() + 9 * 3600_000).toISOString().slice(0, 10);

/** 늘리기(처음 4주)가 끝나는 날(KST, 이 날부터 주 2회) — 리듬을 켠 적이 없으면 null */
function rampUntil(s) {
  if (!s.cadence.started_on || !s.cadence.ramp.enabled) return null;
  const d = new Date(`${s.cadence.started_on}T00:00:00+09:00`);
  return kstDate(new Date(d.getTime() + RAMP_WEEKS * 7 * 86_400_000));
}

/** 주당 자리 수 — 기본 + (늘리기 중이면) 덧자리. 상한 3(D3) */
function slotsPerWeek(slots, extra) { return slots.length + (extra ? extra.length : 0); }

/**
 * 바꾸기(사람 화면 — platform_admin). patch 는 단계별 부분 값. 반환: {before, after}.
 *   켜기 중 «바깥으로 나가는» 것(cadence · auto_approve · article_auto_publish)은 화면이 확인 창을 거친 뒤 confirm:true 로 보낸다(F4-6) —
 *   확인 없이 켜는 요청은 409 confirm_required. 끄기는 확인 없이.
 */
async function update(patch, { userId, confirm = false } = {}) {
  const r = await row();
  const before = normalize(r.content_supply);
  const next = clone(before);
  const p = patch && typeof patch === 'object' ? patch : {};
  const turningOn = (k) => p[k] && p[k].enabled === true && !before[k].enabled;

  if (p.plan) {
    if (p.plan.enabled !== undefined) next.plan.enabled = p.plan.enabled === true;
    if (p.plan.weekday !== undefined) next.plan.weekday = normSlot({ weekday: p.plan.weekday, time: '00:00', kind: 'text' }).weekday;
    if (p.plan.time !== undefined) { if (!TIME_RE.test(String(p.plan.time))) throw new ContentSettingsError('bad_time'); next.plan.time = p.plan.time; }
  }
  if (p.cadence) {
    if (p.cadence.slots !== undefined) {
      if (!Array.isArray(p.cadence.slots) || !p.cadence.slots.length) throw new ContentSettingsError('slots_required');
      next.cadence.slots = p.cadence.slots.map(normSlot);
    }
    if (p.cadence.ramp !== undefined) {
      if (p.cadence.ramp.enabled !== undefined) next.cadence.ramp.enabled = p.cadence.ramp.enabled === true;
      if (p.cadence.ramp.extra !== undefined) next.cadence.ramp.extra = (Array.isArray(p.cadence.ramp.extra) ? p.cadence.ramp.extra : []).map(normSlot);
    }
    const all = [...next.cadence.slots, ...(next.cadence.ramp.enabled ? next.cadence.ramp.extra : [])];
    if (new Set(all.map((x) => `${x.weekday}|${x.time}`)).size !== all.length) throw new ContentSettingsError('duplicate_slot');
    if (slotsPerWeek(next.cadence.slots, next.cadence.ramp.enabled ? next.cadence.ramp.extra : []) > MAX_PER_WEEK) throw new ContentSettingsError('too_many_slots');
    if (!next.cadence.slots.some((x) => x.kind === 'text') || !next.cadence.slots.some((x) => x.kind === 'video')) throw new ContentSettingsError('need_video_and_text');
    if (p.cadence.enabled !== undefined) {
      next.cadence.enabled = p.cadence.enabled === true;
      if (next.cadence.enabled && !next.cadence.started_on) next.cadence.started_on = kstDate();   // 처음 켠 날 — 늘리기 4주의 시작
    }
  }
  if (p.auto_approve && p.auto_approve.enabled !== undefined) next.auto_approve.enabled = p.auto_approve.enabled === true;
  if (p.article_auto_publish && p.article_auto_publish.enabled !== undefined) next.article_auto_publish.enabled = p.article_auto_publish.enabled === true;
  if (p.weekly_cap && p.weekly_cap.per_account !== undefined) {
    const cap = Number(p.weekly_cap.per_account);
    if (!Number.isInteger(cap) || cap < 1 || cap > MAX_PER_WEEK) throw new ContentSettingsError('weekly_cap_range');
    next.weekly_cap.per_account = cap;
  }
  if (p.run_request) next.run_request.at = new Date().toISOString();

  if ((turningOn('cadence') || turningOn('auto_approve') || turningOn('article_auto_publish')) && confirm !== true) throw new ContentSettingsError('confirm_required', 409);
  if (JSON.stringify(next) === JSON.stringify(before)) return { before, after: before, changed: false };
  await r.update({ content_supply: next });
  const { writeAudit } = require('../auditService');
  await writeAudit({ userId: userId || null, businessId: null, action: 'content.settings', targetType: 'platform_settings', targetId: null, oldValue: before, newValue: next });
  return { before, after: next, changed: true };
}

/**
 * [모두 멈추기] — 끄는 쪽만 · 확인 없이(F4-1). ① 계획 · ③ 유튜브 준비됨 · ⑤ 리듬 + SNS 자리 준비됨.
 * @returns {{stopped:{plan, cadence, youtube, sns_slots:string[]}}}
 */
async function stopAll(userId) {
  const socialSettings = require('../social/socialSettings');
  const { AUTO_PROVIDERS } = require('../social/socialProviders');
  const r = await row();
  const before = normalize(r.content_supply);
  const next = clone(before);
  next.plan.enabled = false;
  next.cadence.enabled = false;
  next.stopped = { at: new Date().toISOString(), by: userId || null };
  await r.update({ content_supply: next });
  const ss = await socialSettings.getSettings();
  const turnedOff = [];
  for (const provider of AUTO_PROVIDERS) {
    for (const lang of socialSettings.LANGS) {
      if (!socialSettings.readyOf(ss.ready, provider, lang)) continue;
      await socialSettings.update({ provider, lang, ready: false });
      turnedOff.push(`${provider}:${lang}`);
    }
  }
  const { writeAudit } = require('../auditService');
  const stopped = { plan: before.plan.enabled, cadence: before.cadence.enabled, youtube: turnedOff.includes('youtube:ko'), sns_slots: turnedOff.filter((x) => !x.startsWith('youtube:')) };
  await writeAudit({ userId: userId || null, businessId: null, action: 'content.stop_all', targetType: 'platform_settings', targetId: null, oldValue: { plan: before.plan.enabled, cadence: before.cadence.enabled, ready: turnedOff }, newValue: { plan: false, cadence: false, ready_off: turnedOff } });
  return { stopped };
}

module.exports = { get, update, stopAll, normalize, rampUntil, kstDate, DEFAULTS, KINDS, MAX_PER_WEEK, RAMP_WEEKS, ContentSettingsError };
