// SNS 리듬 회귀 하니스 (docs/SNS_MARKETING_STRATEGY.md S2 · Fable 판정 F5 증명 항목).
//   흉내 시각으로 cadence.tick(now) → socialSender.claimRound({now}) → markSent 를 30분 간격으로 돌린다(공급자를 부르지 않는다 — 점유까지만 재고 결과는 직접 적는다).
//   ★ 진짜 Meta·구글·LinkedIn 을 부르지 않는다(어댑터·토큰 갱신을 타지 않음). 시험 계정·게시물·영상은 «[확인용]» — 끝나면 지운다.
//   ★ 공용 글 자리 규칙은 facebook ko 로 잰다 — 스레드 ko 는 장면 글 자리라 check-social-scene.js 가 따로. 신청 화면 관문은 닿지 않는 주소로 막는다(진짜 planq.kr 을 부르지 않게).
//   ★ 2026-12-31 D150 — 영상 자리는 없다(설정에 남은 화요일 영상 자리는 버린다). 영상 게시물은 섞어 두고 0건인지 본다.
//   ★ dev 에 facebook ko 승인 게시물이 0 인 것을 전제로 한다(있으면 시작에서 멈춘다 — 남의 행에 자리를 넣지 않게).
//
//   사용: cd dev-backend && node scripts/check-social-cadence.js [--control]
//     --control = 양성 대조: 발송 조건(sendableWhere)을 {} 로 바꿔(리듬 무시) 항목 2 «자리 밖 발송 0» 이 FAIL 하는지 본다 → 그 항목이 FAIL 이면 대조 성공 exit 0.
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
process.env.SOCIAL_PUBLISH_ENABLED = '1';
const crypto = require('crypto');
const { Op } = require('sequelize');
const M = require('../models');
const { sequelize } = require('../config/database');
const { encrypt } = require('../services/encryption');
const sender = require('../services/social/socialSender');
const T = require('../services/social/socialTransition');
const cadence = require('../services/social/socialCadence');
const CS = require('../services/content/contentSettings');
const { channelOf } = require('../services/social/channels');
const { BLOG_WHERE } = require('../services/publicContent');
const { contentHash } = require('../services/social/socialQuality');
const machineKeys = require('../services/content/machineKeys');
const supplyPlan = require('../services/content/supplyPlan');

const PROV = 'facebook';
require('../services/social/socialScene').setSiteForTest('http://127.0.0.1:9');
const CONTROL = process.argv.includes('--control');
//   --control=plan = 양성 대조: 리듬이 계획을 못 읽게(ContentPlan.findOne → null) 해 항목 23 이 FAIL 하는지 본다
const CONTROL_PLAN = process.argv.includes('--control=plan');
const TAG = '[확인용]';
const ADMIN_ID = 14;
const DAY = 86_400_000;
const STEP = 30 * 60_000;
const results = [];
function ok(item, name, cond, detail) { results.push({ item, name, pass: !!cond }); console.log(`${cond ? 'PASS' : 'FAIL'} [${item}] ${name}${detail !== undefined ? ` — ${typeof detail === 'string' ? detail : JSON.stringify(detail)}` : ''}`); }
require('../services/platformNotify').notifyPlatformAdmins = async () => ({ sent: 0 });

if (CONTROL) cadence.sendableWhere = () => ({});
if (CONTROL_PLAN) M.ContentPlan.findOne = async () => null;

const made = { accounts: [], posts: [], videos: [], plans: [] };
let ART = null;
let ACC = null;
let orig = null;
let angle = 3000;
let KEY = null;

/** 다음 다음 주 월요일 00:00 KST — 지금 시각과 겹치지 않게 */
function simMonday() {
  const ws = cadence.weekStart(new Date());
  return new Date(ws.getTime() + 14 * DAY);
}
const at = (mon, d, hh, mm = 0) => new Date(mon.getTime() + d * DAY + (hh * 60 + mm) * 60_000);
const dayStr = (d) => cadence.kstDay(d);

async function setSupply(patch) {
  const ps = await M.PlatformSetting.findOne({ order: [['id', 'ASC']] });
  const base = CS.normalize(null);
  const next = { ...base, ...patch, cadence: { ...base.cadence, ...(patch.cadence || {}) } };
  await ps.update({ content_supply: next });
}
async function setReady(on) {
  const ps = await M.PlatformSetting.findOne({ order: [['id', 'ASC']] });
  const cur = ps.social_ready && typeof ps.social_ready === 'object' ? ps.social_ready : {};
  await ps.update({ social_ready: { ...cur, [PROV]: { ...(cur[PROV] && typeof cur[PROV] === 'object' ? cur[PROV] : {}), ko: on } }, social_daily_quota: 5 });
}

async function wipePosts() {
  if (!made.posts.length) return;
  await M.SocialPostLog.destroy({ where: { post_id: made.posts } });
  await M.SocialPost.destroy({ where: { id: made.posts } });
  made.posts = [];
}
async function textPost({ status = 'approved', hold = null, approvedAt = null } = {}) {
  angle += 1;
  const p = await M.SocialPost.create({
    article_id: ART, provider: PROV, lang: 'ko', kind: 'text', angle, body: `${TAG} 리듬 글 ${angle}`, status,
    approved_by: status === 'approved' ? ADMIN_ID : null, approved_at: status === 'approved' ? (approvedAt || new Date(Date.now() - 3600_000 + angle)) : null,
    created_by: ADMIN_ID, supply_hold: hold,
  });
  made.posts.push(p.id);
  return p;
}
async function videoPost(mv) {
  angle += 1;
  const p = await M.SocialPost.create({
    marketing_video_id: mv.id, provider: PROV, lang: 'ko', kind: 'video', angle, body: `${TAG} 리듬 영상 ${angle}`, status: 'approved',
    approved_by: ADMIN_ID, approved_at: new Date(Date.now() - 3600_000 + angle), created_by: ADMIN_ID, media: {},
  });
  made.posts.push(p.id);
  // D5 — 영상 게시물은 품질 기록(통과 ∧ 지금 지문 ∧ 살아 있는 열쇠)이 있어야 자리에 든다(supplyGate). 시험 열쇠로 통과 기록을 단다.
  await p.update({ quality: { verdict: 'pass', content_sha256: contentHash(p), key_id: KEY.id, by: 'board' } });
  return p;
}

/** 흉내 시각으로 [from, to) 를 돈다 — 보낸 것 [{id, at}] */
async function simulate(from, to, { onTick } = {}) {
  const sent = [];
  for (let now = new Date(from); now < to; now = new Date(now.getTime() + STEP)) {
    if (onTick) await onTick(now);
    await cadence.tick(now);
    const { claimed } = await sender.claimRound({ now });
    for (const { post } of claimed) {
      await T.markSent(post.id, { external_post_id: `chk-${post.id}`, external_url: null });
      sent.push({ id: post.id, at: now.getTime(), kind: post.kind, mv: post.marketing_video_id });
    }
  }
  return sent;
}

async function main() {
  const [[busy]] = await sequelize.query("SELECT COUNT(*) n FROM social_posts WHERE provider='facebook' AND lang='ko' AND status IN ('approved','sending')");
  if (Number(busy.n)) throw new Error(`dev 에 facebook ko 승인 게시물 ${busy.n}건 — 남의 행에 자리를 넣지 않으려고 멈춘다`);
  const [[accN]] = await sequelize.query("SELECT COUNT(*) n FROM social_accounts WHERE status='active' AND provider <> 'youtube'");
  if (Number(accN.n)) throw new Error(`dev 에 active SNS 계정 ${accN.n}개 — 시험이 그 계정 자리를 건드리지 않게 멈춘다`);
  const art = await M.HelpArticle.findOne({ where: BLOG_WHERE, attributes: ['id'], order: [['id', 'ASC']] });
  if (!art) throw new Error('공개 인사이트 글 없음');
  ART = art.id;
  const ps = await M.PlatformSetting.findOne({ order: [['id', 'ASC']] });
  orig = { social_ready: ps.social_ready, social_daily_quota: ps.social_daily_quota, content_supply: ps.content_supply };

  ACC = await M.SocialAccount.create({
    provider: PROV, lang: 'ko', external_id: `${TAG}${PROV}-${crypto.randomBytes(4).toString('hex')}`, display_name: `${TAG} 리듬`,
    access_token_enc: encrypt('tok-cadence'), status: 'active', connected_by: ADMIN_ID, connected_at: new Date(),
  });
  made.accounts.push(ACC.id);
  KEY = await machineKeys.issue({ userId: ADMIN_ID, name: `${TAG} 리듬 열쇠`, allowIps: ['127.0.0.1'] });
  await setReady(true);
  const FC = require('../services/video/featureCatalog');
  const keys = FC.FEATURES.slice(0, 4).map((f) => f.key);
  for (const [i, variant] of ['short', 'explainer', 'short', 'explainer'].entries()) {
    const mv = await M.MarketingVideo.create({
      title_ko: `${TAG} 리듬 영상 ${i}`, youtube_video_id: `chk${crypto.randomBytes(4).toString('hex')}`.slice(0, 11), feature_key: keys[i], variant,
      aspect: variant === 'short' ? 'portrait' : 'landscape', published: true, published_at: new Date(),
    });
    made.videos.push(mv);
  }
  const MON = simMonday();

  // ── 1. 리듬 꺼짐 = 옛 동작(승인 순 · 바로) ─────────────────
  await setSupply({ cadence: { enabled: false } });
  const a1 = await textPost({ approvedAt: new Date(Date.now() - 5 * 3600_000) });
  await textPost();
  const r1 = await cadence.tick(at(MON, 0, 3, 17));
  const c1 = await sender.claimRound({ now: at(MON, 0, 3, 17) });
  const sch1 = await M.SocialPost.count({ where: { id: made.posts, scheduled_at: { [Op.ne]: null } } });
  ok(1, '리듬 꺼짐 — 월 03:17 에 가장 오래 승인된 1건을 바로 점유 · 자리 0', r1.skipped === 'cadence_off' && c1.claimed.length === 1 && c1.claimed[0].post.id === a1.id && sch1 === 0,
    { tick: r1, claimed: c1.claimed.map((x) => x.post.id), first: a1.id, scheduled: sch1 });
  for (const x of c1.claimed) await T.markSent(x.post.id, { external_post_id: 'chk', external_url: null });
  await wipePosts();

  // ── 2. 리듬 켜짐(늘리기 끔) 2주 · 승인 30건 → 자리 수만큼만 ─────────
  await setSupply({ cadence: { enabled: true, started_on: dayStr(MON), ramp: { enabled: false, extra: [] } } });
  for (let i = 0; i < 20; i++) await textPost();
  for (let i = 0; i < 10; i++) await videoPost(made.videos[i % 4]);
  const s2 = await simulate(MON, at(MON, 14, 0));
  const slots2 = cadence.slotsBetween(await CS.get(), MON, at(MON, 14, 0)).map((x) => x.at.getTime());
  const outside = s2.filter((x) => !slots2.includes(x.at));
  ok(2, '2주 승인 30건 → 보낸 수 = 자리 수(2) · 자리 밖 발송 0', slots2.length === 2 && s2.length === slots2.length && outside.length === 0, { sent: s2.length, slots: slots2.length, outside: outside.length });
  const perSlot = new Map(); for (const x of s2) perSlot.set(x.at, (perSlot.get(x.at) || 0) + 1);
  ok(3, '한 자리 1건(같은 자리 두 번 0)', [...perSlot.values()].every((n) => n === 1), [...perSlot.values()]);
  const kinds = s2.map((x) => `${new Date(x.at + 9 * 3600_000).getUTCDay()}:${x.kind}`);
  ok(4, '전부 목요일 글', s2.every((x) => new Date(x.at + 9 * 3600_000).getUTCDay() === 4 && x.kind === 'text'), kinds);
  const vslot = await M.SocialPost.count({ where: { id: made.posts, kind: 'video', [Op.or]: [{ scheduled_at: { [Op.ne]: null } }, { status: { [Op.ne]: 'approved' } }] } });
  ok(5, '승인된 영상 10건 — 자리 0 · 발송 0', vslot === 0 && s2.every((x) => x.kind === 'text'), { touched: vslot });
  const [dbl] = await sequelize.query(`SELECT post_id, COUNT(*) n FROM social_post_logs WHERE action='slot_assign' AND post_id IN (${made.posts.join(',')}) GROUP BY post_id HAVING n > 1`);
  ok(6, '같은 게시물 두 자리 0(자리 넣기 원장)', dbl.length === 0, { doubled: dbl.length });
  const sentIds = new Set(s2.map((x) => x.id));
  ok(7, '같은 게시물 두 번 발송 0', sentIds.size === s2.length, { sent: s2.length, unique: sentIds.size });
  const week = (mon) => s2.filter((x) => x.at >= mon.getTime() && x.at < mon.getTime() + 7 * DAY).length;
  ok(8, '주당 1건', week(MON) === 1 && week(at(MON, 7, 0)) === 1, { w1: week(MON), w2: week(at(MON, 7, 0)) });
  await wipePosts();

  // ── 9. 늘리기(처음 4주) — 덧자리는 글만(저장된 영상 덧자리는 버린다) ─────────
  await setSupply({ cadence: { enabled: true, started_on: dayStr(MON), ramp: { enabled: true, extra: [{ weekday: 6, time: '10:00', kind: 'text' }] } } });
  for (let i = 0; i < 6; i++) await textPost();
  await videoPost(made.videos[0]);
  const s9 = await simulate(MON, at(MON, 7, 0));
  ok(9, '늘리기 주 — 목·토 글 2건 · 영상 0', s9.length === 2 && s9.some((x) => x.at === at(MON, 5, 10).getTime()) && s9.every((x) => x.kind === 'text'), { sent: s9.length });
  // 4주 뒤엔 덧자리 없음
  const after = cadence.slotsBetween(await CS.get(), at(MON, 28, 0), at(MON, 35, 0));
  ok(10, '4주 지나면 주 1자리(덧자리 끝)', after.length === 1, after.map((x) => x.at.toISOString()));
  await wipePosts();

  // ── 11. 6시간 넘게 멈춘 뒤 — 몰아 보내기 0 · 자리 비움 원장 ─────────
  await setSupply({ cadence: { enabled: true, started_on: dayStr(MON), ramp: { enabled: false, extra: [] } } });
  for (let i = 0; i < 3; i++) await textPost();
  await cadence.tick(at(MON, 0, 0));                               // 월 00:00 자리 넣기
  const late = at(MON, 3, 17);                                      // 목 10:00 자리 + 7시간(서버가 멈췄다가 돌아옴)
  await cadence.tick(late);
  const c11 = await sender.claimRound({ now: late });
  const [[miss]] = await sequelize.query(`SELECT COUNT(*) n FROM social_post_logs WHERE action='slot_missed' AND post_id IN (${made.posts.join(',')})`);
  ok(11, '7시간 늦게 돌아옴 → 그 자리 발송 0 · slot_missed 1', c11.claimed.length === 0 && Number(miss.n) === 1, { claimed: c11.claimed.length, missed: Number(miss.n) });
  // 5시간 늦음(6시간 안) → 보낸다
  await wipePosts();
  for (let i = 0; i < 2; i++) await textPost();
  await cadence.tick(at(MON, 7, 0));
  const ok5 = at(MON, 10, 15);                                       // 다음 주 목 10:00 + 5시간
  await cadence.tick(ok5);
  const c11b = await sender.claimRound({ now: ok5 });
  ok(12, '5시간 늦음(6시간 안) → 1건 보냄', c11b.claimed.length === 1, { claimed: c11b.claimed.length });
  for (const x of c11b.claimed) await T.markSent(x.post.id, { external_post_id: 'chk', external_url: null });
  // 재시도 예약(attempt_count > 0)은 6시간 넘어도 그대로
  await wipePosts();
  const rp = await textPost();
  await M.SocialPost.update({ scheduled_at: at(MON, 1, 10), attempt_count: 1, next_attempt_at: at(MON, 1, 11) }, { where: { id: rp.id } });
  const c13 = await sender.claimRound({ now: at(MON, 1, 20) });
  ok(13, '재시도 예약은 6시간 지나도 집는다(재시도 규칙 그대로)', c13.claimed.length === 1 && c13.claimed[0].post.id === rp.id, { claimed: c13.claimed.map((x) => x.post.id) });
  for (const x of c13.claimed) await T.markSent(x.post.id, { external_post_id: 'chk', external_url: null });
  await wipePosts();

  // ── 14. 계정당 주 상한 1 → 2자리여도 1건 ─────────
  await setSupply({ cadence: { enabled: true, started_on: dayStr(MON), slots: [{ weekday: 2, time: '10:00', kind: 'text' }, { weekday: 4, time: '10:00', kind: 'text' }], ramp: { enabled: false, extra: [] } }, weekly_cap: { per_account: 1 } });
  for (let i = 0; i < 4; i++) await textPost();
  const s14 = await simulate(MON, at(MON, 7, 0));
  ok(14, '주 상한 1 → 그 주 1건(넘침 0)', s14.length === 1, { sent: s14.length });
  await wipePosts();

  // ── 15. 사람 승인 → 다음 빈 자리 ─────────
  await setSupply({ cadence: { enabled: true, started_on: dayStr(MON), ramp: { enabled: false, extra: [] } } });
  const d15 = await textPost({ status: 'draft' });
  const want = await cadence.nextFreeSlot(PROV, 'ko', 'text', at(MON, 0, 9));
  await T.approve(d15.id, ADMIN_ID);
  await cadence.tick(at(MON, 0, 9));
  const g15 = await M.SocialPost.findByPk(d15.id);
  ok(15, '사람 승인 → 다음 빈 글 자리(목 10:00)에 들어감 · 미리 알려 준 시각과 같음', want && g15.scheduled_at && new Date(g15.scheduled_at).getTime() === want.getTime() && want.getTime() === at(MON, 3, 10).getTime(),
    { predicted: want && want.toISOString(), assigned: g15.scheduled_at && new Date(g15.scheduled_at).toISOString() });
  // 고치면 자리·품질이 풀린다
  await T.editContent(d15.id, { body: `${TAG} 리듬 글 고침` }, ADMIN_ID);
  const e15 = await M.SocialPost.findByPk(d15.id);
  ok(16, '승인 뒤 사람이 고치면 draft · 자리 비움', e15.status === 'draft' && e15.scheduled_at === null, { status: e15.status, scheduled_at: e15.scheduled_at });
  await wipePosts();

  // ── 17. 보류 · [이번엔 빼기] · 풀기 ─────────
  const h1 = await textPost({ hold: 'sensitive:politics' });
  await cadence.tick(at(MON, 0, 9));
  const gh = await M.SocialPost.findByPk(h1.id);
  const ch = await sender.claimRound({ now: at(MON, 3, 10) });
  ok(17, '보류 게시물 — 자리 0 · 점유 0', gh.scheduled_at === null && ch.claimed.length === 0, { scheduled: gh.scheduled_at, claimed: ch.claimed.length });
  await cadence.unholdPost(h1.id, ADMIN_ID);
  await cadence.tick(at(MON, 0, 9, 30));
  const gu = await M.SocialPost.findByPk(h1.id);
  const sk = await cadence.skipPost(h1.id, ADMIN_ID);
  const gs = await M.SocialPost.findByPk(h1.id);
  const ck = await sender.claimRound({ now: at(MON, 3, 10) });
  ok(18, '풀면 자리 들어감 → [이번엔 빼기] 하면 자리 비움·보류 · 그 시각 점유 0', !!gu.scheduled_at && sk.ok && gs.scheduled_at === null && gs.supply_hold === 'skipped_by_admin' && ck.claimed.length === 0,
    { afterUnhold: !!gu.scheduled_at, skip: sk.ok, hold: gs.supply_hold, claimed: ck.claimed.length });
  await wipePosts();

  // ── 19. [모두 멈추기] → 다음 바퀴 발송 0 ─────────
  for (let i = 0; i < 2; i++) await textPost();
  for (let i = 0; i < 2; i++) await videoPost(made.videos[i % 4]);
  await cadence.tick(at(MON, 0, 0));
  const [[asg]] = await sequelize.query(`SELECT COUNT(*) n FROM social_posts WHERE scheduled_at IS NOT NULL AND id IN (${made.posts.join(',')})`);
  const stop = await CS.stopAll(ADMIN_ID);
  const s19 = await simulate(at(MON, 1, 9), at(MON, 4, 12));     // 화·목 자리 시각을 지나도
  const csAfter = await CS.get();
  ok(19, '[모두 멈추기] → 화·목 자리 지나도 발송 0 · 리듬 꺼짐 · 그 채널 준비됨 꺼짐', Number(asg.n) > 0 && s19.length === 0 && !csAfter.cadence.enabled && stop.stopped.sns_slots.includes(`${PROV}:ko`),
    { assignedBefore: Number(asg.n), sent: s19.length, stopped: stop.stopped });
  const [[aud]] = await sequelize.query("SELECT COUNT(*) n FROM audit_logs WHERE action='content.stop_all' AND created_at >= NOW() - INTERVAL 5 MINUTE");
  ok(20, '[모두 멈추기] 감사 1행', Number(aud.n) >= 1, { audit: Number(aud.n) });
  await wipePosts();

  // ── 23. 주간 계획 — 계획이 고른 게시물이 그 자리에 · 계획 없으면 기본 순서(오래 승인된 것부터) ─────────
  //   계획은 열쇠 문과 같은 서비스(supplyPlan.save — 모양·자리 시각·채널·닿는 행 검증)로 넣고, 리듬은 socialCadence.plannedIds 로 읽는다.
  await setSupply({ cadence: { enabled: true, started_on: dayStr(MON), ramp: { enabled: false, extra: [] } } });
  await setReady(true);   // 19 의 [모두 멈추기] 가 준비됨을 껐다
  const t23 = [];
  for (let i = 0; i < 3; i++) t23.push(await textPost({ approvedAt: new Date(Date.now() - (10 - i) * 3600_000) }));
  const THU = at(MON, 3, 10);
  const s23 = await CS.get();
  await cadence.assignUpcoming(at(MON, 0, 0), s23);
  const def = await M.SocialPost.findOne({ where: { id: t23.map((p) => p.id), scheduled_at: THU }, attributes: ['id'] });
  await M.SocialPost.update({ scheduled_at: null }, { where: { id: made.posts } });
  const chosen = t23[2];
  await M.SocialPost.update({ supply_key_id: KEY.id }, { where: { id: chosen.id } });   // 열쇠가 닿는 게시물(자기 글 게시물)
  const plan23 = await supplyPlan.save(KEY.id, { week_start: dayStr(MON), items: [{ slot_at: THU.toISOString(), provider: PROV, kind: 'text', ref: { post_id: chosen.id }, hook_type: 'scene' }] });
  made.plans.push(plan23.row.id);
  await cadence.assignUpcoming(at(MON, 0, 0), s23);
  const got = await M.SocialPost.findOne({ where: { id: t23.map((p) => p.id), scheduled_at: THU }, attributes: ['id'] });
  ok(23, '계획 없음 = 기본 순서(가장 오래 승인된 글) · 계획이 고른 게시물(가장 늦은 것)이 목 10:00 자리에 듦',
    def && def.id === t23[0].id && got && got.id === chosen.id, { default: def && def.id, oldest: t23[0].id, planned: chosen.id, got: got && got.id });
  await M.ContentPlan.destroy({ where: { id: made.plans } });
  made.plans = [];
  await wipePosts();

  // ── 21. 유튜브는 리듬 밖(하루 6편 그대로) ─────────
  const sw = cadence.sendableWhere({ provider: 'youtube' }, new Date(), await (async () => { await setSupply({ cadence: { enabled: true } }); return CS.get(); })());
  ok(21, '유튜브 발송 조건 = 리듬 없음 · 하루 몫 6', Object.keys(sw).length === 0 && Object.getOwnPropertySymbols(sw).length === 0 && channelOf('youtube').dailyQuota === 6, { keys: Object.keys(sw).length, quota: channelOf('youtube').dailyQuota });

  // ── 22. 설정 검사 — 주 4자리 이상 · 같은 자리 두 번 · 확인 없이 켜기 거절 ─────────
  await setSupply({ cadence: { enabled: false } });
  const err = async (fn) => { try { await fn(); return null; } catch (e) { return e.code; } };
  const e1 = await err(() => CS.update({ cadence: { slots: [{ weekday: 1, time: '10:00', kind: 'video' }, { weekday: 2, time: '10:00', kind: 'text' }, { weekday: 3, time: '10:00', kind: 'text' }], ramp: { enabled: true } } }, { userId: ADMIN_ID }));
  const e2 = await err(() => CS.update({ cadence: { slots: [{ weekday: 2, time: '10:00', kind: 'video' }, { weekday: 2, time: '10:00', kind: 'text' }] } }, { userId: ADMIN_ID }));
  const e3 = await err(() => CS.update({ cadence: { enabled: true } }, { userId: ADMIN_ID }));
  const e5 = await err(() => CS.update({ cadence: { slots: [{ weekday: 2, time: '10:00', kind: 'video' }] } }, { userId: ADMIN_ID }));
  const e4 = await err(() => CS.update({ weekly_cap: { per_account: 4 } }, { userId: ADMIN_ID }));
  ok(22, '설정 거절 — 주 4자리·같은 자리·확인 없이 켜기·상한 4·글 자리 없음', e1 === 'too_many_slots' && e2 === 'duplicate_slot' && e3 === 'confirm_required' && e4 === 'weekly_cap_range' && e5 === 'need_text', { e1, e2, e3, e4, e5 });
}

(async () => {
  let code = 1;
  try {
    await main();
  } catch (e) {
    console.error('하니스 오류:', e.stack || e.message);
    results.push({ item: 0, name: 'harness', pass: false });
  } finally {
    try {
      await wipePosts();
      if (made.accounts.length) await M.SocialAccount.destroy({ where: { id: made.accounts } });
      if (made.videos.length) await M.MarketingVideo.destroy({ where: { id: made.videos.map((v) => v.id) } });
      if (made.plans.length) await M.ContentPlan.destroy({ where: { id: made.plans } });
      if (KEY) await M.MachineKey.destroy({ where: { id: KEY.id } });
      if (orig) { const ps = await M.PlatformSetting.findOne({ order: [['id', 'ASC']] }); await ps.update(orig); }
      const [[left]] = await sequelize.query(`SELECT (SELECT COUNT(*) FROM social_posts WHERE body LIKE '${TAG} 리듬%') + (SELECT COUNT(*) FROM social_accounts WHERE display_name LIKE '${TAG} 리듬%') + (SELECT COUNT(*) FROM marketing_videos WHERE title_ko LIKE '${TAG} 리듬%') n`);
      ok(99, '정리 — 남은 [확인용] 리듬 행 0', Number(left.n) === 0, { left: Number(left.n) });
    } catch (e) { console.error('정리 오류:', e.message); }
    const fails = results.filter((r) => !r.pass);
    console.log(`\n${results.length - fails.length}/${results.length} PASS`);
    if (CONTROL_PLAN) {
      const caught = fails.some((r) => r.item === 23);
      console.log(caught ? '양성 대조 성공 — 리듬이 계획을 못 읽으면 항목 23 이 FAIL' : '양성 대조 실패 — 계획을 못 읽어도 항목 23 이 통과(검사가 죽었다)');
      code = caught ? 0 : 1;
    } else if (CONTROL) {
      const caught = fails.some((r) => r.item === 2);
      console.log(caught ? '양성 대조 성공 — 리듬을 무시하면 항목 2 가 FAIL' : '양성 대조 실패 — 리듬을 무시해도 항목 2 가 통과(검사가 죽었다)');
      code = caught ? 0 : 1;
    } else code = fails.length ? 1 : 0;
    process.exit(code);
  }
})();
