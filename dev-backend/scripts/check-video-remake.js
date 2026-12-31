// 기능 영상 «다시 만들기» 회귀 하니스 — docs/DEMO_VIDEO_DESIGN.md §22-시험 1~7.
//   개발 DB 에서만. 가짜 기능 키(chkremake)를 이 프로세스에서만 끼워 실제 기능 영상·글을 건드리지 않는다. 시험 행은 «[확인용]» — 끝나면 지운다.
//   ★ 진짜 유튜브·SNS 를 부르지 않는다(유튜브 상태 읽기는 가로챔) · 관리자 알림도 가로챈다.
//   사용: cd dev-backend && node scripts/check-video-remake.js [--control=sns|--control=rev]
//     --control=sns = 교체 판정을 꺼서 보통 발행으로 흘리면 2번(SNS 게시물 수 불변·행 하나)이 FAIL 하는지
//     --control=rev = 완성본의 rev 를 지우면(옛 작업자가 적던 모양) 5번이 FAIL 하는지
//   끝 코드 0 = 전부 통과(대조군이면 «잡아냄») · 1 = 실패
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env'), quiet: true });
if (process.env.NODE_ENV === 'production') { console.error('개발 DB 에서만'); process.exit(1); }
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const http = require('http');
const express = require('express');
const sharp = require('sharp');
const { Op } = require('sequelize');

const CONTROL = (process.argv.find((a) => a.startsWith('--control=')) || '').split('=')[1] || null;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'chk-remake-'));
process.env.VIDEO_FEATURE_DIR = path.join(TMP, 'features');
const yt = {};
require('../services/social/socialHttp').request = async (m, url, { query }) => ({ body: { items: [{ id: query.id, status: yt[query.id] || { uploadStatus: 'processed', privacyStatus: 'public' } }] } });
require('../services/social/socialTokens').freshAccessToken = async () => 'chk';
const notes = [];
require('../services/platformNotify').notifyPlatformAdmins = async (n) => { notes.push(n); return { sent: 0 }; };

const FC = require('../services/video/featureCatalog');
const KEY = 'chkremake';
const F = { key: KEY, ko: '[확인용] 다시 만들기', en: '[check] remake', scenes: ['start-d'], shots: ['chka'], brief: '[확인용]' };
FC.FEATURES.push(F); FC.byKey[KEY] = F;

const M = require('../models');
const { sequelize } = require('../config/database');
const R = require('../services/video/remake');
const MV = require('../services/video/marketingVideo');
const YU = require('../services/video/youtubeUpload');
const VT = require('../services/video/videoTransition');
const machineKeys = require('../services/content/machineKeys');
const VR = require('../../scripts/video-refresh');

const results = [];
function ok(item, name, cond, detail) { results.push({ item, pass: !!cond }); console.log(`${cond ? 'PASS' : 'FAIL'} [${item}] ${name}${detail === undefined ? '' : ` — ${JSON.stringify(detail)}`}`); }
const yid = () => `chk${crypto.randomBytes(8).toString('hex')}`.slice(0, 11);
const rev = () => `20261222-${crypto.randomBytes(3).toString('hex')}`;
const code = async (fn) => { try { await fn(); return null; } catch (e) { return e.code || e.message; } };
const META = { title: '[확인용] 새 영상', description: '첫 줄\n설명\nhttps://planq.kr', tags: ['PlanQ'], summary_ko: '요약', sns: { linkedin: '링크드인 글', facebook: '페이스북 글', threads: '스레드 글', instagram: '인스타 글' } };
let ADMIN; let FILE; const keyIds = []; let accId = null;

async function finish(p) {   // 작업자가 끝낸 모양
  const v = await M.VideoVersion.create({ project_id: p.id, version_no: 1, script: '{"scenes":[]}', source: 'auto', status: 'rendered', approved_at: new Date(), outputs: [{ aspect: 'portrait', file: FILE, bytes: 1, seconds: 21 }, { aspect: 'landscape', file: FILE, bytes: 1, seconds: 71 }] });
  await p.update({ status: 'awaiting_link', approved_version_id: v.id, current_version_id: v.id, youtube_meta: META });
  return p;
}
const original = async (variant) => finish(await M.VideoProject.create({ ...FC.projectFields(F, variant), status: 'planned', created_by: ADMIN }));
const plan = (variant, r, o = {}) => R.planRemake({ items: [{ feature_key: KEY, variant, rev: r }], ...o });
const posts = (mvId) => M.SocialPost.count({ where: { marketing_video_id: mvId, provider: { [Op.ne]: 'youtube' } } });
const sendAll = (mvId) => M.SocialPost.update({ status: 'sent', sent_at: new Date() }, { where: { marketing_video_id: mvId, provider: { [Op.ne]: 'youtube' } } });
/** [유튜브에 올리기] → 올라감 → 공개 확인 → 자동 발행 까지 실제 길 */
async function upload(p) {
  const up = await YU.uploadProjects({ project_ids: [p.id] }, ADMIN);
  if (!up.rows[0].ok) return up.rows[0];
  const id = yid();
  await M.SocialPost.update({ status: 'sent', external_post_id: id, sent_at: new Date() }, { where: { id: up.rows[0].post_id } });
  await YU.followUp({ seo: false });
  const post = await M.SocialPost.findByPk(up.rows[0].post_id);
  return { ...up.rows[0], youtube: id, state: post.media.yt.publish_state, post };
}
async function publicFeature(base) { const r = await fetch(`${base}/pub?feature=${KEY}&variant=explainer`); return (await r.json()).data; }
async function unpublish(id) {
  await sequelize.transaction(async (t) => { const row = await VT.lockProject(id, t); await MV.unpublishInTx(id, ADMIN, t); await VT.move(row, 'awaiting_link', { userId: ADMIN, reason: 'unpublish', patch: { youtube_url: null, youtube_video_id: null } }, t); });
}

async function dbItems(base) {
  // 1 — 요청 넣기
  const o = await original('explainer');
  const r1 = rev();
  ok(1, '미발행 원본 → not_published', (await plan('explainer', r1)).rows[0].error === 'not_published');
  const first = await upload(o);   // 보통 발행(교체 아님)
  await o.reload();
  const mv = await M.MarketingVideo.findOne({ where: { video_project_id: o.id } });
  const blog = await M.HelpArticle.findOne({ where: { slug: `video-${KEY}` } });
  ok(8, '보통 발행 그대로 — 행·블로그 글 · 다른 채널 게시물 0(D150)', first.state === 'done' && o.status === 'published' && mv && blog && (await posts(mv.id)) === 0, { sns: await posts(mv.id) });
  // 12-31 앞에 만들어진 영상 게시물 흉내 — 교체가 그것들을 어떻게 다루는지는 그대로 본다
  for (const provider of ['linkedin', 'facebook']) await M.SocialPost.create({ marketing_video_id: mv.id, provider, lang: 'ko', kind: 'video', angle: 1, body: '[확인용] 옛 영상 게시물', status: 'approved', approved_at: new Date(), created_by: ADMIN, media: { video_project_id: o.id } });
  const n0 = await M.VideoProject.count({ where: { feature_key: KEY } });
  const dry = await plan('explainer', r1, { dry: true });
  ok(1, 'dry → 된다고 답하고 쓰기 0', dry.rows[0].ok && dry.rows[0].replaces === o.id && (await M.VideoProject.count({ where: { feature_key: KEY } })) === n0);
  const made = await plan('explainer', r1);
  const p = await M.VideoProject.findByPk(made.rows[0].project_id);
  ok(1, '요청 생성 — remake_of_id·rev·planned·대본부터', p.remake_of_id === o.id && p.remake_rev === r1 && p.status === 'planned' && p.stage_from === 'script');
  const again = await plan('explainer', rev()); const same = await plan('explainer', r1);
  ok(1, '두 번째 호출 0건(remake_open) · 같은 rev 는 있던 것', again.added === 0 && again.rows[0].error === 'remake_open' && same.added === 0 && same.rows[0].project_id === p.id);
  ok(1, '모양 틀린 입력은 400', (await code(() => R.planRemake({ items: [{ feature_key: 'nope', variant: 'short', rev: r1 }] }))) === 'bad_remake' && (await code(() => plan('explainer', 'x'))) === 'bad_remake');
  await finish(p);
  // 3 — 옛 영상의 SNS 게시물이 안 나갔으면 막는다
  ok(3, '미발송 SNS → 올리기 remake_sns_pending · 발행 409 · 아무것도 안 바뀜', (await upload(p)).error === 'remake_sns_pending' && (await code(() => MV.publishOne({ project_id: p.id, youtube_video_id: yid() }, ADMIN))) === 'remake_sns_pending' && (await M.VideoProject.findByPk(p.id)).status === 'awaiting_link' && (await M.VideoProject.findByPk(o.id)).status === 'published');
  // 2 — 교체
  await sendAll(mv.id);
  await mv.reload(); await blog.reload();
  const before = { sns: await posts(mv.id), pub: +mv.published_at, title: mv.title_ko, blogAt: +blog.blog_published_at, yt: mv.youtube_video_id };
  if (CONTROL === 'sns') R.replacement = async () => null;
  const up = await upload(p);
  await Promise.all([mv.reload(), blog.reload(), p.reload(), o.reload()]);
  ok(2, '같은 행의 유튜브 id 만 바뀜 · 앞 id·바꾼 때 남음 · 공개일·제목 그대로', up.state === 'done' && mv.youtube_video_id === up.youtube && mv.video_project_id === p.id && mv.prev_youtube_video_id === before.yt && mv.replaced_at && +mv.published_at === before.pub && mv.title_ko === before.title, { state: up.state, msg: up.error });
  ok(2, '옛 요청 보관 · 새 요청 발행', o.status === 'archived' && p.status === 'published', { o: o.status, p: p.status });
  ok(2, '블로그 글 같은 글·발행일 그대로', blog.is_published && +blog.blog_published_at === before.blogAt && blog.marketing_video_id === mv.id);
  const total = await M.SocialPost.count({ where: { provider: { [Op.ne]: 'youtube' }, marketing_video_id: (await M.MarketingVideo.findAll({ where: { feature_key: KEY }, attributes: ['id'] })).map((x) => x.id) } });
  ok(2, 'SNS 게시물 수 불변', total === before.sns, { before: before.sns, after: total });
  const pub = await publicFeature(base);
  ok(2, '공개 API — 새 id 1건만', pub.length === 1 && pub[0].youtube_video_id === up.youtube, { n: pub.length });
  ok(2, '관리자 알림에 옛 영상 스튜디오 주소', notes.some((n) => n.body.includes(`studio.youtube.com/video/${before.yt}/edit`)));
  ok(2, '감사 video.replace', !!(await M.AuditLog.findOne({ where: { action: 'video.replace', target_id: mv.id } })));
  if (CONTROL === 'sns') return;
  // 연달아 두 번째 교체 — 유튜브 게시물 번호가 겹치지 않는다
  const p2 = await finish(await M.VideoProject.findByPk((await plan('explainer', rev())).rows[0].project_id));
  const up2 = await upload(p2); await mv.reload();
  ok(2, '두 번째 교체도 됨(유튜브 게시물 번호 이어 셈)', up2.state === 'done' && mv.youtube_video_id === up2.youtube && mv.prev_youtube_video_id === up.youtube, { state: up2.state, angle: up2.post && up2.post.angle });
  // 4 — 교체 뒤 발행 취소 → 다시 발행
  await unpublish(p2.id); await Promise.all([mv.reload(), blog.reload()]);
  ok(4, '교체 뒤 발행 취소 → 비공개 · 글 내림 · 공개 API 0건', !mv.published && !blog.is_published && (await publicFeature(base)).length === 0);
  const re = await code(() => MV.publishOne({ project_id: p2.id, youtube_video_id: yid() }, ADMIN)); await mv.reload();
  ok(4, '취소 뒤 다시 발행은 보통 길(같은 행)', re === null && mv.published && mv.video_project_id === p2.id, { err: re });
  // 줄 서 있는 사이 옛 영상이 내려감
  await sendAll(mv.id);
  const p3 = await finish(await M.VideoProject.findByPk((await plan('explainer', rev())).rows[0].project_id));
  await unpublish(p2.id);
  ok(3, '바꿀 영상이 내려갔으면 올리지 않는다', (await upload(p3)).error === 'remake_target_gone' && (await code(() => MV.publishOne({ project_id: p3.id, youtube_video_id: yid() }, ADMIN))) === 'remake_target_gone');
  // 개발서버 갈래
  const d = await original('short'); const rd = rev();
  const dv = await plan('short', rd, { requirePublished: false }); await d.reload();
  const dp = await M.VideoProject.findByPk(dv.rows[0].project_id);
  ok(1, '개발서버 — 발행 없이 됨 · 옛 링크 대기 요청 보관', dv.added === 1 && d.status === 'archived' && dp.remake_of_id === d.id);
  ok(1, '개발서버 — 만드는 중이면 remake_open · 끝났으면 다시 됨', (await plan('short', rev(), { requirePublished: false })).rows[0].error === 'remake_open' && (await finish(dp)) && (await plan('short', rev(), { requirePublished: false, dry: true })).rows[0].ok);
  // 열쇠 문
  const k = await machineKeys.issue({ userId: ADMIN, name: '[확인용]', scopes: ['plan:write'], allowIps: ['127.0.0.1'] }); keyIds.push(k.id);
  const k2 = await machineKeys.issue({ userId: ADMIN, name: '[확인용]2', scopes: ['supply:read'], allowIps: ['127.0.0.1'] }); keyIds.push(k2.id);
  const call = async (b, tk) => { const r = await fetch(`${b}/video-plan`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(tk ? { Authorization: `Bearer ${tk}` } : {}) }, body: JSON.stringify({ remake: [{ feature_key: 'qmail', variant: 'short', rev: rev() }], dry: true }) }); return { s: r.status, j: await r.json() }; };
  const http3003 = 'http://127.0.0.1:3003/api/content-supply';
  const [c1, c2, c3] = [await call(http3003, k.token), await call(http3003, k2.token), await call(http3003, null)];
  ok(1, '실서버 열쇠 문 — dry not_published 200 · 범위 밖 403 · 열쇠 없음 401', c1.s === 200 && c1.j.data.rows[0].error === 'not_published' && c1.j.data.added === 0 && c2.s === 403 && c3.s === 401, { c1: c1.s, row: c1.j.data && c1.j.data.rows, c2: c2.s, c3: c3.s });
}

// 5 — 작업자: 완성본 넘기기 판정
async function workerItems() {
  const engine = path.join(__dirname, '..', '..', 'video-engine');
  const ai = require.resolve(path.join(engine, 'ai', 'script.js'));
  require.cache[ai] = { id: ai, filename: ai, loaded: true, exports: { generate: async () => { throw Object.assign(new Error('render'), { code: 'RENDER' }); } } };
  const W = require(path.join(engine, 'worker.js'));
  const src = path.join(TMP, 'a.mp4'); fs.writeFileSync(src, 'x');
  const proj = (id, r) => ({ id, feature_key: KEY, variant: 'short', aspects: ['portrait'], remake_rev: r, title: 't' });
  W.saveFeatureResult(proj(7, 'R1'), { scenes: [] }, [{ aspect: 'portrait', out: src, seconds: 1, bytes: 1 }]);
  const rj = path.join(process.env.VIDEO_FEATURE_DIR, `${KEY}--short`, 'result.json');
  ok(5, '완성본에 rev 를 적는다', JSON.parse(fs.readFileSync(rj, 'utf8')).rev === 'R1');
  if (CONTROL === 'rev') { const j = JSON.parse(fs.readFileSync(rj, 'utf8')); delete j.rev; fs.writeFileSync(rj, JSON.stringify(j)); }
  const remote = { call: async () => ({ version_id: 1, approved: true }), uploadFile: async () => ({ upload_id: 'u' }) };
  const go = async (p, only) => {
    if (only) process.env.VIDEO_REPLAY_ONLY = '1'; else delete process.env.VIDEO_REPLAY_ONLY;
    try { const r = await W.produce({ job: { id: 1, payload: {} }, project: p, version: null }, { remote, stage: () => {}, log: () => {} }); return r.outputs ? 'replay' : '?'; } catch (e) { return e.code; } finally { delete process.env.VIDEO_REPLAY_ONLY; }
  };
  const t = { dev_diff: await go(proj(8, 'R2')), dev_null: await go(proj(8, null)), dev_same: await go(proj(8, 'R1')), prod_diff: await go(proj(8, 'R2'), true), prod_same: await go(proj(8, 'R1'), true), prod_same_id: await go(proj(7, 'R1'), true) };
  ok(5, 'rev 다르면 개발=렌더·운영=no_dev_copy · 같으면 넘김 · 번호가 우연히 같아도 운영은 넘김', t.dev_diff === 'RENDER' && t.dev_null === 'RENDER' && t.dev_same === 'replay' && t.prod_diff === 'no_dev_copy' && t.prod_same === 'replay' && t.prod_same_id === 'replay', t);
}

// 6 — 알아차리기(임시 폴더 · 가짜 운영·가짜 녹화)
async function detectItems() {
  const P = { shots: path.join(TMP, 's'), taken: path.join(TMP, 'taken.json'), refs: path.join(TMP, 'refs'), state: path.join(TMP, 'state.json'), features: path.join(TMP, 'f6'), rec: path.join(TMP, 'rec'), log: path.join(TMP, 'log') };
  fs.mkdirSync(P.shots, { recursive: true });
  const img = async (share) => sharp({ create: { width: 1440, height: 900, channels: 3, background: '#fff' } }).composite(share ? [{ input: { create: { width: 1440, height: Math.round(900 * share), channels: 3, background: '#000' } }, top: 0, left: 0 }] : []).webp().toBuffer();
  const calls = { prod: [], rec: 0, plan: 0 };
  let nextId = 100; const rows = {}; let prodSays = { ok: true };
  const deps = {
    prod: (items, { dry }) => { calls.prod.push({ dry, items }); return prodSays.ok ? { ok: true, rows: items.map((i) => ({ ...i, ok: !prodSays.err, error: prodSays.err })) } : prodSays; },
    record: async () => { calls.rec += 1; if (deps.recFail) throw new Error('녹화 실패'); },
    planRemake: async ({ items, dry }) => { if (dry) return { rows: items.map((i) => ({ ...i, ok: true })) }; calls.plan += 1; return { rows: items.map((i) => { nextId += 1; rows[nextId] = { id: nextId, ...i, remake_rev: i.rev, status: 'planned' }; return { ...i, ok: true, project_id: nextId }; }) }; },
    projects: async (ids) => ids.map((i) => rows[i]), producing: async () => 0, workerProblem: () => deps.oldWorker || null,
  };
  const D = (n) => new Date(Date.UTC(2027, 0, n, 6));
  const run = async (n, share, o = {}) => { fs.writeFileSync(path.join(P.shots, 'shot-chka-ko.webp'), await img(share)); if (!o.stale) fs.writeFileSync(P.taken, JSON.stringify({ date: D(n).toISOString().slice(0, 10), shots: { chka: 0.01 } })); return VR.run({ P, deps, now: D(n), auto: o.auto !== false }); };
  const c = (r) => (r.cand.find((x) => x.key === KEY) || { why: '후보 아님' }).why;
  const a = await run(1, 0); const five = await run(2, 0.05); const d1 = await run(3, 0.15); const d1b = await run(3, 0.15);
  ok(6, '같은 그림·5% 는 후보 아님 · 15% 첫날은 «하루째»(같은 날 두 번 돌아도)', c(a) === '후보 아님' && c(five) === '후보 아님' && c(d1) === '하루째' && c(d1b) === '하루째', { five: five.ratios.chka, d1: d1.ratios.chka });
  const noShot = await run(4, 0.15, { stale: true });
  ok(6, '안 찍은 날은 세지 않는다', c(noShot) === '하루째');
  const off = await run(5, 0.15, { auto: false });
  ok(6, '이틀째 후보 · AUTO=0 이면 아무것도 안 만듦', c(off) === null && calls.rec === 0 && calls.plan === 0 && calls.prod.length === 0);
  fs.mkdirSync(path.join(P.features, `${KEY}--short`), { recursive: true });
  const res = (n) => fs.writeFileSync(path.join(P.features, `${KEY}--short`, 'result.json'), JSON.stringify({ saved_at: D(n).toISOString() }));
  res(-10); const cool = await run(6, 0.15); res(-60);
  ok(6, '만든 지 30일 안이면 아님', c(cool) === '만든 지 30일 안' && calls.rec === 0);
  prodSays = { ok: true, err: 'not_published' }; await run(7, 0.15); prodSays = { ok: false, unsupported: true }; await run(8, 0.15);
  ok(6, '운영이 거절·대답 없음 → 안 만듦', calls.rec === 0 && calls.plan === 0);
  prodSays = { ok: true }; deps.oldWorker = '옛 코드'; await run(8, 0.15); deps.oldWorker = null;
  ok(6, '작업자가 옛 코드로 떠 있으면 안 만듦', calls.rec === 0 && calls.plan === 0);
  deps.recFail = true; const ref0 = fs.readFileSync(path.join(P.refs, 'chka.webp'));
  const failMsg = await code(() => run(9, 0.15)); deps.recFail = false;
  ok(6, '녹화 실패 → 요청 0 · 기준 그림 그대로', failMsg === '녹화 실패' && calls.plan === 0 && ref0.equals(fs.readFileSync(path.join(P.refs, 'chka.webp'))));
  const realPlan = deps.planRemake; deps.planRemake = async (x) => { if (x.dry) return realPlan(x); throw new Error('요청 실패'); };
  const planFail = await code(() => run(9, 0.15)); deps.planRemake = realPlan;
  ok(6, '녹화 뒤 요청 넣기가 실패해도 기준 그림 그대로(다음 날 다시 잡힘)', planFail === '요청 실패' && ref0.equals(fs.readFileSync(path.join(P.refs, 'chka.webp'))));
  const go = await run(10, 0.15); const again = await run(10, 0.15);
  ok(6, '조건 다 차면 두 판 만들고 기준 그림 갱신 · 같은 날 또 안 만듦', calls.plan === 1 && go.state.inflight[KEY].ids.length === 2 && c(again) === '후보 아님');
  const force = () => code(() => VR.run({ P, deps, now: D(10), feature: KEY, force: true }));
  const f1 = await force(); go.state.inflight[KEY].ids.forEach((i) => { rows[i].status = 'awaiting_link'; }); const f2 = await force();
  go.state = JSON.parse(fs.readFileSync(P.state, 'utf8'));
  ok(6, '손 실행 — 만드는 중이면 거절 · 다 됐고 안 넘겼으면 새로 만듦', /이미 만드는 중/.test(f1) && f2 === null && calls.plan === 2);
  const [idA, idB] = go.state.inflight[KEY].ids; const before = calls.prod.filter((x) => !x.dry).length;
  await run(11, 0.15); rows[idA].status = 'awaiting_link'; const h1 = await run(12, 0.15); const n1 = calls.prod.filter((x) => !x.dry);
  rows[idB].status = 'awaiting_link'; const h2 = await run(13, 0.15); await run(14, 0.15);
  ok(6, '완성된 판만 운영에 넘김(두 판 각각 한 번) · 다 넘기면 끝', before === 0 && n1.length === 1 && n1[0].items.length === 1 && h1.state.inflight[KEY].handed.length === 1 && !h2.state.inflight[KEY] && calls.prod.filter((x) => !x.dry).length === 2);
  // 녹화본 바꾸기 — 덜 찍힌 장면이 하나라도 있으면 하나도 안 바뀐다
  const scene = (dir, id, beats, mark) => { const d = path.join(dir, id); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'raw.mp4'), mark); fs.writeFileSync(path.join(d, 'shot.json'), JSON.stringify({ events: beats.flatMap((k) => [{ type: 'beat', key: k }, { type: 'focus' }]) })); };
  const stage = path.join(TMP, 'stage'); const read = (id) => fs.readFileSync(path.join(P.rec, id, 'raw.mp4'), 'utf8');
  scene(P.rec, 'a', ['x'], 'old'); scene(P.rec, 'b', ['x', 'y'], 'old'); scene(stage, 'a', ['x'], 'new'); scene(stage, 'b', ['x'], 'new');
  const lost = await code(async () => VR.swapIn(P, stage, ['a', 'b'])); const kept = read('a') === 'old' && read('b') === 'old';
  scene(stage, 'b', ['x', 'y'], 'new'); VR.swapIn(P, stage, ['a', 'b']);
  ok(6, '덜 찍힌 장면이 있으면 옛 녹화본 그대로 · 다 찍히면 바꿈', /b 장면이 덜 찍힘\(y/.test(lost) && kept && read('a') === 'new' && read('b') === 'new', { lost });
  const jd = VR.judge({ obs: Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((n) => [`2027-01-0${n}`, { a: 0.03 }])) });
  ok(6, '켜는 기준 — 7일 모두 5% 아래면 됨 · 하루라도 넘으면 아님', jd.ok && !VR.judge({ obs: { ...Object.fromEntries([1, 2, 3, 4, 5, 6].map((n) => [`2027-01-0${n}`, { a: 0.03 }])), '2027-01-07': { a: 0.06 } } }).ok && !VR.judge({ obs: {} }).ok);
}

async function cleanup() {
  const ps = (await M.VideoProject.findAll({ where: { feature_key: KEY }, attributes: ['id'], paranoid: false })).map((x) => x.id);
  const ms = (await M.MarketingVideo.findAll({ where: { feature_key: KEY }, attributes: ['id'] })).map((x) => x.id);
  const sp = (await M.SocialPost.findAll({ where: { [Op.or]: [{ video_project_id: ps }, { marketing_video_id: ms }] }, attributes: ['id'] })).map((x) => x.id);
  await M.SocialPostLog.destroy({ where: { post_id: sp } }); await M.SocialPost.destroy({ where: { id: sp } });
  await M.HelpArticle.destroy({ where: { slug: `video-${KEY}` } });
  await M.MarketingVideo.destroy({ where: { id: ms } });
  await M.VideoVersion.destroy({ where: { project_id: ps } }); await M.VideoProject.destroy({ where: { id: ps }, force: true });
  if (accId) await M.SocialAccount.destroy({ where: { id: accId } });
  if (keyIds.length) await M.MachineKey.destroy({ where: { id: keyIds } });
  if (FILE) fs.rmSync(path.join(__dirname, '..', 'uploads', 'videos', 'chk-remake'), { recursive: true, force: true });
  fs.rmSync(TMP, { recursive: true, force: true });
  return M.VideoProject.count({ where: { feature_key: KEY }, paranoid: false });
}

(async () => {
  let rc = 1; let server;
  try {
    ADMIN = (await M.User.findOne({ where: { platform_role: 'platform_admin' }, attributes: ['id'] })).id;
    if (await M.SocialAccount.count({ where: { status: 'active', provider: 'youtube' } })) throw new Error('개발서버에 연결된 유튜브 계정이 있어 멈춤');
    accId = (await M.SocialAccount.create({ provider: 'youtube', lang: 'ko', external_id: 'chk-remake', display_name: '[확인용]', access_token_enc: 'x', status: 'active', connected_by: ADMIN, connected_at: new Date() })).id;
    FILE = 'videos/chk-remake/a.mp4';
    const abs = path.join(__dirname, '..', 'uploads', FILE); fs.mkdirSync(path.dirname(abs), { recursive: true }); fs.writeFileSync(abs, 'x');
    const app = express(); app.use('/pub', require('../routes/public_marketing_videos'));
    server = http.createServer(app); await new Promise((r) => server.listen(0, '127.0.0.1', r));
    if (CONTROL !== 'rev') await dbItems(`http://127.0.0.1:${server.address().port}`);
    if (CONTROL !== 'sns') await workerItems();
    if (!CONTROL) await detectItems();
    const bad = results.filter((r) => !r.pass);
    if (CONTROL) { const caught = bad.some((r) => r.item === (CONTROL === 'sns' ? 2 : 5)); console.log(`대조군 ${CONTROL} — ${caught ? '잡아냄' : '못 잡음'}`); rc = caught ? 0 : 1; } else { console.log(`\n${results.length - bad.length}/${results.length} 통과`); rc = bad.length ? 1 : 0; }
  } catch (e) { console.error('하니스 오류', e); } finally {
    try { console.log(`정리 — 남은 [확인용] ${await cleanup()}`); } catch (e) { console.error('정리 실패', e.message); rc = 1; }
    if (server) server.close();
    process.exit(rc);
  }
})();
