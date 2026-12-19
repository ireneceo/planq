// 도움말 연결(S1) 회귀 하니스 — docs/SNS_MARKETING_STRATEGY.md F5 S1.
//   증명: ① 16기능 × 채널 링크가 전부 planq.kr · utm 3칸 · 주소 검사(urlProblem) 통과
//         ② 그 주소(/guide?category=<기능>)를 로그인 없이 열면 그 기능 카테고리 글이 보인다(dev 백엔드 3003 — 같은 경로·질의, 호스트만 dev)
//         ③ 기능별 공개 영상 덮임 표(설명·쇼츠 — 있음/없음 숫자)
//         ④ 유튜브 설명: 기능이 있으면 첫 링크 = 그 기능 도움말 · 기능이 없으면 옛 함수와 글자 하나 다르지 않음
//         ⑤ 영상 게시물: 새로 발행하면 링크 = 도움말+utm(옛 메타·판 2 메타 둘 다) · 기능 없는 영상은 종전 유튜브 주소
//         ⑥ 이미 있는 게시물(전부)의 본문·링크·첫 답글·미디어 0건 바뀜 — 발행 1편을 실제로 돌린 앞뒤 지문 대조
//         ⑦ D6: 설명 영상은 세로 파일이 있을 때만 threads·instagram 게시물(세로) · 없으면 0
//   ★ 외부 호출 없음(계정이 없어 발행은 draft 만 만든다). 시험 행 «[확인용]» — 끝나면 지운다.
//   사용: cd dev-backend && node scripts/check-help-links.js [--control]
//     --control = 양성 대조: guideUrlFor 가 utm_medium 을 빼게 바꿔 ① 이 FAIL 하는지 본다(FAIL 이면 대조 성공 = exit 0).
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const http = require('http');
const { Op } = require('sequelize');

const CONTROL = process.argv.includes('--control');
const M = require('../models');
const { sequelize } = require('../config/database');
const channels = require('../services/social/channels');
const FC = require('../services/video/featureCatalog');
const YU = require('../services/video/youtubeUpload');
const MV = require('../services/video/marketingVideo');
const VT = require('../services/video/videoTransition');
const T = require('../services/social/socialTransition');
const { toHashtags, fitWithTags } = require('../services/social/hashtags');

const TAG = '[확인용]';
const ADMIN_ID = 14;
const results = [];
const made = { projects: [], versions: [], mvs: [], posts: [], articles: [] };
let FILE_REL = null;
function ok(item, name, cond, detail) { results.push({ item, name, pass: !!cond }); console.log(`${cond ? 'PASS' : 'FAIL'} [${item}] ${name}${detail !== undefined ? ` — ${typeof detail === 'string' ? detail : JSON.stringify(detail)}` : ''}`); }

const SNS = ['threads', 'instagram', 'facebook', 'linkedin'];
const get = (p) => new Promise((resolve) => {
  http.get({ host: '127.0.0.1', port: 3003, path: p, headers: { 'Accept-Language': 'ko' } }, (res) => {
    let b = ''; res.on('data', (c) => { b += c; }); res.on('end', () => { try { resolve({ status: res.statusCode, json: JSON.parse(b) }); } catch { resolve({ status: res.statusCode, json: null }); } });
  }).on('error', () => resolve({ status: 0, json: null }));
});

// 옛 ytDescription(이번 변경 전 — 기능 없는 영상은 글자 하나 다르지 않아야 한다)
function oldYtDescription(meta) {
  const SITE = 'https://planq.kr';
  const d = String((meta && meta.description) || '').trim();
  const lines = d.split('\n');
  const hasSite = lines.length && lines[lines.length - 1].trim() === SITE;
  const body = hasSite ? lines.slice(0, -1).join('\n').trim() : d;
  return fitWithTags({ body, link: hasSite ? SITE : null, tags: toHashtags(meta && meta.tags).slice(0, 3), max: 5000, bytes: true });
}

function checkUrl(u, key, source, medium) {
  let x; try { x = new URL(u); } catch { return 'bad_url'; }
  if (x.protocol !== 'https:' || x.hostname !== 'planq.kr') return `host:${x.hostname}`;
  if (x.pathname !== '/guide' || x.searchParams.get('category') !== key) return 'path';
  if (x.searchParams.get('utm_source') !== source) return 'utm_source';
  if (x.searchParams.get('utm_medium') !== medium) return 'utm_medium';
  if (x.searchParams.get('utm_campaign') !== `video_${key}`) return 'utm_campaign';
  return null;
}

async function item1() {
  const orig = channels.guideUrlFor;
  if (CONTROL) channels.guideUrlFor = (k, s, o) => { const r = orig(k, s, o); if (!r) return r; const u = new URL(r); u.searchParams.delete('utm_medium'); return u.toString(); };
  try {
    let n = 0; const bad = [];
    for (const f of FC.FEATURES) {
      for (const src of [...SNS, 'youtube']) {
        n += 1;
        const medium = src === 'youtube' ? 'video' : 'social';
        const u = channels.guideUrlFor(f.key, src, { medium });
        const why = checkUrl(u, f.key, src, medium) || (T.videoBodyProblem({ body: `본문\n${u}`, provider: 'facebook' }, null));
        if (why) bad.push(`${f.key}/${src}: ${why}`);
      }
    }
    ok(1, `16기능 × 5채널 = ${n} 링크 — 전부 planq.kr/guide · utm 3칸 · 주소 검사 통과${CONTROL ? ' (양성 대조: utm_medium 뺌)' : ''}`, n === 80 && !bad.length, bad.length ? bad.slice(0, 5) : `${n}/${n}`);
    ok(1, '기능 목록 밖 key → null(옛 링크로 둔다)', channels.guideUrlFor('no-such-feature', 'threads') === null && channels.guideUrlFor('videos', 'threads') === null);
  } finally { channels.guideUrlFor = orig; }
}

async function item2() {
  const cats = await get('/api/wiki/categories');
  const slugs = new Set(((cats.json && cats.json.data) || []).map((c) => c.slug));
  const rows = [];
  for (const f of FC.FEATURES) {
    const r = await get(`/api/wiki/articles?category=${encodeURIComponent(f.key)}&limit=200`);
    const arts = (r.json && r.json.data) || [];
    rows.push({ key: f.key, category: slugs.has(f.key), articles: arts.length, http: r.status });
  }
  const good = rows.filter((x) => x.category && x.articles > 0 && x.http === 200);
  ok(2, `로그인 없이 /guide?category=<기능> 의 카테고리·글 — ${good.length}/16`, good.length === 16, rows.filter((x) => !(x.category && x.articles > 0)).map((x) => x.key).join(',') || rows.map((x) => `${x.key}:${x.articles}`).join(' '));
}

async function item3() {
  const out = [];
  for (const f of FC.FEATURES) {
    const r = await get(`/api/public/marketing-videos?feature=${f.key}&lang=ko`);
    const vids = (r.json && r.json.data) || [];
    out.push(`${f.key}:${vids.some((v) => v.variant === 'explainer') ? 'E' : '-'}${vids.some((v) => v.variant === 'short') ? 'S' : '-'}`);
  }
  const e = out.filter((x) => /:E/.test(x)).length;
  const s = out.filter((x) => /S$/.test(x)).length;
  ok(3, `덮임 표(dev 공개 영상) — 설명 ${e}/16 · 쇼츠 ${s}/16 (qmail 은 녹화 장면 없음)`, out.length === 16, out.join(' '));
}

async function item4() {
  // 설명이 있는 실제 메타(없으면 그 모양으로 만든 것) — 첫 줄 = 시청자의 문제 · 끝 줄 planq.kr
  const all = await M.VideoProject.findAll({ where: { youtube_meta: { [Op.ne]: null } }, attributes: ['id', 'youtube_meta'], order: [['id', 'ASC']] });
  const real = all.map((x) => x.youtube_meta).find((m) => m && /\n/.test(String(m.description || '')) && /https:\/\/planq\.kr\s*$/.test(String(m.description)));
  const meta = real || { description: '고객 요청이 메신저에 묻혀 사라진 적 있나요?\n대화 속 요청을 업무로 바꾸는 방법을 보여 드립니다.\n\nhttps://planq.kr', tags: ['협업', '업무관리', '고객관리'] };
  console.log(`  (메타: ${real ? '실제 dev 메타' : '만든 메타'})`);
  const same = YU.ytDescription(meta) === oldYtDescription(meta) && YU.ytDescription(meta, null) === oldYtDescription(meta);
  ok(4, '기능 없는 영상 — 설명이 옛 함수와 글자 하나 다르지 않음', same);
  const bad = [];
  for (const f of FC.FEATURES) {
    const d = YU.ytDescription(meta, f.key);
    const first = (d.match(/https?:\/\/[^\s)]+/) || [])[0];
    const firstLine = d.split('\n')[0];
    if (first !== channels.guideUrlFor(f.key, 'youtube', { medium: 'video' })) bad.push(`${f.key}: first=${first}`);
    if (firstLine !== String(meta.description).split('\n')[0].trim()) bad.push(`${f.key}: 첫 줄 바뀜`);
    if (Buffer.byteLength(d) > 5000) bad.push(`${f.key}: 5000바이트 넘음`);
    if (!/https:\/\/planq\.kr\s*(\n|$)/.test(d)) bad.push(`${f.key}: 끝 줄 planq.kr 없음`);
  }
  ok(4, '16기능 — 설명 첫 링크 = 그 기능 도움말(youtube/video) · 첫 줄 그대로 · 끝 줄 planq.kr · 5000바이트 안', !bad.length, bad.length ? bad.slice(0, 4) : '16/16');
}

// 이미 있는 게시물 전부의 지문 — 본문·링크·첫 답글·미디어·상태
async function fingerprints(exclude) {
  const rows = await M.SocialPost.findAll({ attributes: ['id', 'status', 'body', 'link_url', 'first_comment', 'media', 'link_mode'], order: [['id', 'ASC']] });
  const m = new Map();
  for (const r of rows) if (!exclude.has(r.id)) m.set(r.id, crypto.createHash('sha256').update(JSON.stringify([r.status, r.body, r.link_url, r.first_comment, r.media, r.link_mode])).digest('hex'));
  return m;
}

async function fixtureProject(variant, featureKey, { portrait = true, copyV2 = false } = {}) {
  const src = await M.VideoProject.findOne({ where: { variant: 'short', youtube_meta: { [Op.ne]: null } }, order: [['id', 'ASC']] });
  const meta = { ...src.youtube_meta, title: `${TAG} 도움말 연결 ${variant}`, ...(copyV2 ? { copy_v: 2 } : {}) };
  const p = await M.VideoProject.create({ title: `${TAG} 도움말 연결 ${variant}`, mode: 'instruction', brief: `${TAG}`, status: 'awaiting_link', variant, feature_key: featureKey, aspects: ['landscape', 'portrait'], youtube_meta: meta, created_by: ADMIN_ID });
  const outputs = [{ aspect: 'landscape', file: FILE_REL, bytes: 1, seconds: 20 }];
  if (portrait) outputs.push({ aspect: 'portrait', file: FILE_REL, bytes: 1, seconds: 20 });
  const v = await M.VideoVersion.create({ project_id: p.id, version_no: 1, script: { title: TAG }, source: 'human', status: 'rendered', approved_by: ADMIN_ID, approved_at: new Date(), outputs });
  await p.update({ approved_version_id: v.id, current_version_id: v.id });
  made.projects.push(p.id); made.versions.push(v.id);
  return p;
}
const fakeYid = () => `chkH${crypto.randomBytes(6).toString('base64').replace(/[^A-Za-z0-9]/g, 'x').slice(0, 7)}`;

async function publish(p) {
  const r = await MV.publishOne({ project_id: p.id, youtube_video_id: fakeYid() }, ADMIN_ID);
  made.mvs.push(r.marketing_video_id);
  const posts = await M.SocialPost.findAll({ where: { marketing_video_id: r.marketing_video_id } });
  for (const x of posts) made.posts.push(x.id);
  if (r.blog_slug) { const a = await M.HelpArticle.findOne({ where: { slug: r.blog_slug } }); if (a) made.articles.push({ id: a.id, slug: r.blog_slug }); }
  return { r, posts };
}

async function item5to7() {
  // 기능 key 하나 — dev 에 그 기능 블로그 자동 글(video-<key>)이 없는 것(설명 영상 발행이 덮어쓰지 않게)
  const taken = new Set((await M.HelpArticle.findAll({ where: { slug: { [Op.like]: 'video-%' } }, attributes: ['slug'] })).map((a) => a.slug));
  const key = FC.FEATURES.map((f) => f.key).find((k) => !taken.has(`video-${k}`) && k !== 'qmail');
  const before = await fingerprints(new Set());

  const pShort = await fixtureProject('short', key);
  const a = await publish(pShort);
  const pV2 = await fixtureProject('short', key, { copyV2: true });
  const b = await publish(pV2);
  const pNoKey = await fixtureProject('short', null);
  const c = await publish(pNoKey);
  const pExp = await fixtureProject('explainer', key, { portrait: true });
  const d = await publish(pExp);
  const pExpNo = await fixtureProject('explainer', key, { portrait: false });
  // 같은 기능 블로그 글을 두 번 만들지 않게 앞 설명 영상의 발행을 먼저 내린다
  await sequelize.transaction(async (t) => { const row = await VT.lockProject(pExp.id, t); await MV.unpublishInTx(row.id, ADMIN_ID, t); await VT.move(row, 'awaiting_link', { userId: ADMIN_ID, reason: 'unpublish', patch: { youtube_url: null, youtube_video_id: null } }, t); });
  const e = await publish(pExpNo);

  const guideOk = (post) => {
    const u = post.link_url;
    return u && !checkUrl(u, key, post.provider, 'social') && !T.videoBodyProblem(post, null);
  };
  const shortsA = a.posts.filter((x) => x.provider !== 'instagram');
  ok(5, `쇼츠(옛 메타) — 링크 칸·본문 링크 = 도움말+utm ${shortsA.length}채널 · 인스타그램 링크 없음`, shortsA.length === 3 && shortsA.every((x) => guideOk(x) && x.body.includes(x.link_url)) && a.posts.find((x) => x.provider === 'instagram').link_url === null,
    a.posts.map((x) => `${x.provider}:${x.link_url ? new URL(x.link_url).searchParams.get('utm_source') : '-'}`).join(' '));
  const v2 = b.posts.filter((x) => x.link_mode && x.link_mode !== 'none');
  ok(5, `쇼츠(판 2 메타) — link_mode body/reply 의 링크 = 도움말 · 첫 답글 글 = «${MV.VIDEO_GUIDE_REPLY_TEXT}»`, v2.length >= 1 && v2.every((x) => guideOk(x) && (x.link_mode !== 'reply' || x.first_comment === `${MV.VIDEO_GUIDE_REPLY_TEXT}\n${x.link_url}`)),
    b.posts.map((x) => `${x.provider}:${x.link_mode}`).join(' '));
  ok(5, '기능 없는 영상 — 종전대로 유튜브 주소(도움말 0)', c.posts.filter((x) => x.link_url).every((x) => /youtube\.com\/shorts\//.test(x.link_url)) && c.posts.filter((x) => x.link_url).length === 3);

  const dProv = d.posts.map((x) => `${x.provider}:${x.media.aspect}`).sort();
  ok(7, 'D6 설명 영상 + 세로 파일 있음 → linkedin·facebook(가로) + threads·instagram(세로)', JSON.stringify(dProv) === JSON.stringify(['facebook:landscape', 'instagram:portrait', 'linkedin:landscape', 'threads:portrait']), dProv);
  const eProv = e.posts.map((x) => `${x.provider}:${x.media.aspect}`).sort();
  ok(7, 'D6 설명 영상 + 세로 파일 없음 → linkedin·facebook 만', JSON.stringify(eProv) === JSON.stringify(['facebook:landscape', 'linkedin:landscape']), eProv);

  const mine = new Set(made.posts);
  const after = await fingerprints(mine);
  let changed = 0; let missing = 0;
  for (const [id, h] of before) { if (!after.has(id)) missing += 1; else if (after.get(id) !== h) changed += 1; }
  const approvedBefore = await M.SocialPost.count({ where: { status: ['approved', 'sent'], id: { [Op.notIn]: [...mine, 0] } } });
  ok(6, `이미 있는 게시물 ${before.size}건(승인·보냄 ${approvedBefore}) — 발행 5편 앞뒤 지문 바뀜 0 · 사라짐 0`, changed === 0 && missing === 0, { before: before.size, changed, missing });
}

(async () => {
  let code = 1;
  try {
    FILE_REL = `videos/chk-helplinks/${crypto.randomBytes(8).toString('hex')}.mp4`;
    const abs = path.join(__dirname, '..', 'uploads', FILE_REL);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, crypto.randomBytes(2048));
    await item1();
    if (!CONTROL) { await item2(); await item3(); await item4(); await item5to7(); }
    const failed = results.filter((r) => !r.pass);
    if (CONTROL) {
      const caught = results.filter((r) => r.item === 1)[0] && !results.filter((r) => r.item === 1)[0].pass;
      console.log(`\n양성 대조: utm_medium 을 빼면 item 1 ${caught ? 'FAIL — 검사가 잡는다(대조 성공)' : 'PASS — 못 잡는다(대조 실패)'}`);
      code = caught ? 0 : 1;
    } else {
      console.log(`\n${results.length - failed.length}/${results.length} 통과`);
      code = failed.length ? 1 : 0;
    }
  } catch (e) {
    console.error('하니스 오류:', e.stack || e.message);
  } finally {
    try {
      if (made.posts.length) { await M.SocialPostLog.destroy({ where: { post_id: made.posts } }); await M.SocialPost.destroy({ where: { id: made.posts } }); }
      if (made.mvs.length) await M.MarketingVideo.destroy({ where: { id: made.mvs } });
      for (const a of made.articles) await M.HelpArticle.destroy({ where: { id: a.id, slug: a.slug } });
      if (made.versions.length) await M.VideoVersion.destroy({ where: { id: made.versions } });
      if (made.projects.length) await M.VideoProject.destroy({ where: { id: made.projects }, force: true });
      if (FILE_REL) fs.rmSync(path.join(__dirname, '..', 'uploads', path.dirname(FILE_REL)), { recursive: true, force: true });
      const left = (made.projects.length ? await M.VideoProject.count({ where: { id: made.projects }, paranoid: false }) : 0) + (made.posts.length ? await M.SocialPost.count({ where: { id: made.posts } }) : 0);
      console.log(`정리: 게시물 ${made.posts.length} · 공개 영상 ${made.mvs.length} · 블로그 글 ${made.articles.length} · 영상 요청 ${made.projects.length} · 남은 [확인용] ${left}`);
    } catch (e) { console.error('정리 실패:', e.message); code = 1; }
    process.exit(code);
  }
})();
