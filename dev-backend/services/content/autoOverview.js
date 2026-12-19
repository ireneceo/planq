// «자동 운영» 화면 한 벌 응답 (docs/SNS_MARKETING_STRATEGY.md §4 · Fable 판정 F4).
//   여섯 칸(① 계획 · ② 제작 · ③ 유튜브 · ④ 도움말 · ⑤ SNS · ⑥ 성과)이 같은 다섯 줄(누가 · 지금 상태 · 마지막 실행 · 다음 실행 · 켜기/끄기 또는 까닭)을
//   그리도록 칸마다 같은 모양 {who, status, last, next_at, switch} 을 준다. 빨강·노랑 안내(F4-3)는 코드 + 숫자만 — 문구는 화면 i18n.
//   상태값은 닫힌 목록(화면이 모르는 값은 «알 수 없음(값)» 으로 — 상태값 규약).
//   cronalive-exempt: 플랫폼 마케팅 도구 — business_id 없는 표만 읽는다.
const { Op } = require('sequelize');
const { sequelize } = require('../../config/database');
const M = require('../../models');
const contentSettings = require('./contentSettings');
const cadence = require('../social/socialCadence');
const socialSettings = require('../social/socialSettings');
const FC = require('../video/featureCatalog');

const DAY = 86_400_000;
const PLAN_STALE_DAYS = 8;
const KEY_WARN_DAYS = 14;

function nextWeekly(weekday, time, now) {
  for (let i = 0; i < 8; i++) {
    const d = new Date(now.getTime() + i * DAY);
    const day = cadence.kstDay(d);
    const at = new Date(`${day}T${time}:00+09:00`);
    if (new Date(at.getTime() + 9 * 3600_000).getUTCDay() === weekday && at > now) return at;
  }
  return null;
}

const runView = (r) => (r ? { id: r.id, at: r.finished_at || r.started_at, started_at: r.started_at, finished: !!r.finished_at, ok: r.ok === null ? null : !!r.ok, counts: r.counts || {}, message: r.message ? String(r.message).slice(0, 300) : null } : null);

/** 살아 있는 열쇠(끊기지 않음 ∧ 만료 전) — 화면은 이름·마지막 사용·만료만. 값·해시는 싣지 않는다 */
async function liveKeys(now) {
  const rows = await M.MachineKey.findAll({ where: { revoked_at: null, expires_at: { [Op.gt]: now } }, order: [['id', 'DESC']], attributes: ['id', 'name', 'scopes', 'expires_at', 'last_used_at', 'created_at'] });
  return rows.map((k) => ({ id: k.id, name: k.name, scopes: k.scopes, expires_at: k.expires_at, last_used_at: k.last_used_at, created_at: k.created_at, days_left: Math.max(0, Math.ceil((new Date(k.expires_at) - now) / DAY)) }));
}

async function snsBlock(s, now) {
  const accounts = await cadence.cadenceAccounts();
  const ss = await socialSettings.getSettings();
  const ws = cadence.weekStart(now);
  const we = new Date(ws.getTime() + 7 * DAY);
  const weekSlots = cadence.slotsBetween(s, ws, we);
  let slotCount = 0;
  for (const { account } of accounts) slotCount += weekSlots.filter((x) => cadence.kindsForLang(account.lang || 'ko').includes(x.kind)).length;
  const providers = accounts.map((a) => a.account.provider);
  const weekSent = providers.length ? await M.SocialPost.count({ where: { provider: [...new Set(providers)], status: ['sending', 'sent', 'failed'], sending_at: { [Op.gte]: ws, [Op.lt]: we } } }) : 0;

  // 채널 자리(자동 채널 중 유튜브 빼고) — 연결·준비됨
  const all = await M.SocialAccount.findAll({ where: { status: 'active' }, attributes: ['id', 'provider', 'lang', 'display_name'] });
  const channels = [];
  for (const provider of ['threads', 'instagram', 'facebook', 'linkedin']) {
    for (const lang of socialSettings.LANGS) {
      const acc = all.find((a) => a.provider === provider && (a.lang || 'ko') === lang);
      const { acceptsLang } = require('../social/channels');
      if (!acceptsLang(provider, lang)) continue;
      channels.push({ provider, lang, connected: !!acc, name: acc ? acc.display_name || null : null, ready: socialSettings.readyOf(ss.ready, provider, lang) });
    }
  }

  // 다음에 나갈 것 — 자리 시각이 정해진 열린 게시물(전문 · [이번엔 빼기])
  const upcomingRows = await M.SocialPost.findAll({
    where: { status: ['draft', 'approved'], scheduled_at: { [Op.gte]: new Date(now.getTime() - cadence.MISSED_MS) } },
    order: [['scheduled_at', 'ASC'], ['id', 'ASC']], limit: 30,
    attributes: ['id', 'provider', 'lang', 'kind', 'status', 'body', 'first_comment', 'link_url', 'link_mode', 'scheduled_at', 'article_id', 'marketing_video_id', 'quality', 'supply_key_id'],
  });
  const slotKind = (at) => { const hit = cadence.slotsBetween(s, new Date(at.getTime() - 60_000), new Date(at.getTime() + 60_000))[0]; return hit ? hit.kind : null; };
  const upcoming = upcomingRows.map((p) => {
    const sk = slotKind(new Date(p.scheduled_at));
    const isVideo = p.kind === 'video';
    return {
      id: p.id, provider: p.provider, lang: p.lang || 'ko', kind: p.kind, status: p.status, at: p.scheduled_at,
      body: p.body, first_comment: p.first_comment, link_url: p.link_url, link_mode: p.link_mode,
      slot_kind: sk, fallback: sk === 'text' && isVideo,   // D4 대체 — 글 자리에 영상
      by_board: !!p.supply_key_id, quality: p.quality ? { verdict: p.quality.verdict || null, checked_at: p.quality.checked_at || null } : null,
    };
  });

  // 보류
  const heldRows = await M.SocialPost.findAll({ where: { status: ['draft', 'approved'], supply_hold: { [Op.ne]: null } }, order: [['id', 'DESC']], limit: 30, attributes: ['id', 'provider', 'lang', 'kind', 'status', 'supply_hold', 'body', 'article_id', 'marketing_video_id'] });
  const held = heldRows.map((p) => ({ id: p.id, provider: p.provider, lang: p.lang || 'ko', kind: p.kind, status: p.status, reason: p.supply_hold, body: p.body, article_id: p.article_id }));

  // 낼 것이 없는 자리(앞으로 14일 · 리듬 켜짐일 때만)
  const empty = [];
  if (s.cadence.enabled) {
    const slots = cadence.slotsBetween(s, now, new Date(now.getTime() + cadence.LOOKAHEAD_DAYS * DAY));
    for (const { account } of accounts) {
      const lang = account.lang || 'ko';
      const mine = slots.filter((x) => cadence.kindsForLang(lang).includes(x.kind));
      if (!mine.length) continue;
      const taken = await M.SocialPost.findAll({ where: { provider: account.provider, lang, scheduled_at: mine.map((x) => x.at), status: { [Op.ne]: 'canceled' } }, attributes: ['scheduled_at'] });
      const t = new Set(taken.map((x) => new Date(x.scheduled_at).getTime()));
      for (const x of mine) {
        if (t.has(x.at.getTime())) continue;
        if ((await cadence.weekLoad(account.provider, lang, x.at)) >= s.weekly_cap.per_account) continue;   // 주 상한이 막은 자리는 «없음» 이 아니다
        empty.push({ at: x.at, kind: x.kind, provider: account.provider, lang });
      }
    }
  }
  const nextSlot = cadence.slotsBetween(s, now, new Date(now.getTime() + 8 * DAY))[0] || null;
  const autoOff = await M.AuditLog.findAll({ where: { action: 'social.ready_auto_off', created_at: { [Op.gte]: new Date(now.getTime() - 7 * DAY) } }, attributes: ['new_value', 'old_value', 'created_at'], order: [['id', 'DESC']], limit: 20 });
  const offSlots = [];
  for (const a of autoOff) {
    const v = a.new_value || a.old_value || {};
    const provider = v.provider; const lang = v.lang || 'ko';
    if (provider && !offSlots.some((x) => x.provider === provider && x.lang === lang) && !socialSettings.readyOf(ss.ready, provider, lang)) offSlots.push({ provider, lang, at: a.created_at });
  }
  return {
    enabled: s.cadence.enabled, week_sent: weekSent, week_slots: slotCount, next_slot: nextSlot ? { at: nextSlot.at, kind: nextSlot.kind } : null,
    ramp_until: contentSettings.rampUntil(s), daily_quota: ss.daily_quota, channels, upcoming, held, empty, auto_off: offSlots,
  };
}

async function helpBlock() {
  const vids = await M.MarketingVideo.findAll({ where: { published: true, published_at: { [Op.ne]: null } }, attributes: ['feature_key', 'variant'] });
  const cats = await M.HelpCategory.findAll({ attributes: ['id', 'slug'] });
  const catIds = new Map(cats.map((c) => [c.slug, c.id]));
  const [counts] = await sequelize.query("SELECT category_id, COUNT(*) n FROM help_articles WHERE is_published = 1 AND visibility = 'public' GROUP BY category_id");
  const byCat = new Map(counts.map((r) => [Number(r.category_id), Number(r.n)]));
  const coverage = FC.FEATURES.map((f) => ({
    key: f.key, name_ko: f.ko, name_en: f.en,
    articles: byCat.get(catIds.get(f.key)) || 0,
    explainer: vids.some((v) => v.feature_key === f.key && v.variant === 'explainer'),
    short: vids.some((v) => v.feature_key === f.key && v.variant === 'short'),
  }));
  return { total: coverage.length, explainer: coverage.filter((c) => c.explainer).length, short: coverage.filter((c) => c.short).length, coverage };
}

async function build(now = new Date()) {
  const s = await contentSettings.get();
  const ss = await socialSettings.getSettings();
  const lastOf = async (kind) => runView(await M.ContentRun.findOne({ where: { kind }, order: [['started_at', 'DESC'], ['id', 'DESC']] }));
  const [planLast, reportLast, attestLast, keys, planWeeks] = await Promise.all([lastOf('plan'), lastOf('report'), lastOf('attest'), liveKeys(now), require('./supplyPlan').weeksView(now)]);

  // ① 계획
  const planAge = planLast ? Math.floor((now - new Date(planLast.at)) / DAY) : null;
  const planStatus = !s.plan.enabled ? 'off' : !planLast ? 'never' : planLast.finished && planLast.ok === false ? 'failed' : planAge > PLAN_STALE_DAYS ? 'stale' : !planLast.finished ? 'running' : 'ok';
  // ② 제작 — 영상 공방 일정(기존 스위치) · 상태별 수
  const vs = await M.VideoSetting.findByPk(1);
  const vcounts = {};
  for (const r of await M.VideoProject.findAll({ attributes: ['status', [sequelize.fn('COUNT', sequelize.col('id')), 'n']], group: ['status'], raw: true })) vcounts[r.status] = Number(r.n);
  const schedOn = !!(vs && vs.schedule && vs.schedule.enabled);
  const makeStatus = !schedOn ? 'off' : (vcounts.producing || 0) > 0 ? 'working' : 'idle';
  // ③ 유튜브
  const ytReady = socialSettings.readyOf(ss.ready, 'youtube', 'ko');
  const kstMid = new Date(`${cadence.kstDay(now)}T00:00:00+09:00`);
  const ytToday = await M.SocialPost.count({ where: { provider: 'youtube', status: ['sending', 'sent', 'failed'], sending_at: { [Op.gte]: kstMid } } });
  const ytWaiting = await M.SocialPost.count({ where: { provider: 'youtube', status: 'approved' } });
  const ytSending = await M.SocialPost.count({ where: { provider: 'youtube', status: 'sending' } });
  // ④ 도움말 · ⑤ SNS
  const help = await helpBlock();
  const sns = await snsBlock(s, now);

  const stages = {
    plan: { who: 'board', status: planStatus, last: planLast, next_at: s.plan.enabled ? nextWeekly(s.plan.weekday, s.plan.time, now) : null, switch: { kind: 'toggle', key: 'plan', on: s.plan.enabled }, run_requested_at: s.run_request.at, attest_last: attestLast, keys, article_auto_publish: s.article_auto_publish.enabled, plan_day: { weekday: s.plan.weekday, time: s.plan.time }, weeks: planWeeks },
    make: { who: 'worker', status: makeStatus, last: null, next_at: null, switch: { kind: 'reason', reason: 'video_schedule', on: schedOn }, counts: vcounts, worker_seen_at: vs ? vs.worker_seen_at : null },
    youtube: { who: 'server', status: ytSending ? 'uploading' : ytReady ? 'on' : 'off', last: null, next_at: null, switch: { kind: 'reason', reason: 'youtube_ready', on: ytReady }, today: ytToday, quota: 6, waiting: ytWaiting },
    help: { who: 'server', status: 'auto', last: null, next_at: null, switch: { kind: 'reason', reason: 'auto_on_publish' }, ...help },
    sns: { who: 'server', status: !s.cadence.enabled ? 'off' : sns.held.length || sns.empty.length ? 'attention' : 'on', last: null, next_at: sns.next_slot && s.cadence.enabled ? sns.next_slot.at : null, switch: { kind: 'toggle', key: 'cadence', on: s.cadence.enabled }, ...sns, auto_approve: s.auto_approve.enabled, weekly_cap: s.weekly_cap.per_account, slots: s.cadence.slots, ramp: s.cadence.ramp, started_on: s.cadence.started_on },
    report: { who: 'board', status: !reportLast ? 'never' : reportLast.ok === false ? 'failed' : 'ok', last: reportLast, next_at: null, switch: { kind: 'reason', reason: 'with_plan' } },
  };
  const switchable = [s.plan.enabled, schedOn, ytReady, s.cadence.enabled];

  // 빨강·노랑 안내(F4-3) — 코드 + 숫자만
  const guidance = [];
  if (s.plan.enabled && (planStatus === 'stale' || planStatus === 'never')) guidance.push({ level: 'red', code: 'plan_stale', params: { days: planAge == null ? PLAN_STALE_DAYS : planAge } });
  if (s.plan.enabled && planStatus === 'failed') guidance.push({ level: 'red', code: 'plan_failed', params: {} });
  if (s.plan.enabled && !keys.length) guidance.push({ level: 'red', code: 'key_missing', params: {} });
  for (const k of keys) if (k.days_left <= KEY_WARN_DAYS) guidance.push({ level: 'yellow', code: 'key_expiring', params: { days: k.days_left } });
  const waiting = attestLast && attestLast.counts && Number(attestLast.counts.fable_waiting) > 0 ? Number(attestLast.counts.fable_waiting) : 0;
  if (waiting) guidance.push({ level: 'yellow', code: 'fable_wait', params: { n: waiting, weeks: Number(attestLast.counts.stock_weeks) || 0 } });
  for (const h of sns.held) guidance.push({ level: 'yellow', code: 'held', params: { id: h.id, reason: h.reason, provider: h.provider } });
  for (const e of sns.empty.slice(0, 6)) guidance.push({ level: 'yellow', code: 'empty', params: { at: e.at, kind: e.kind, provider: e.provider, lang: e.lang } });
  for (const o of sns.auto_off) guidance.push({ level: 'red', code: 'channel_off', params: { provider: o.provider, lang: o.lang } });

  return { now, settings: s, summary: { on: switchable.filter(Boolean).length, total: switchable.length }, stages, guidance, stopped: s.stopped };
}

module.exports = { build };
