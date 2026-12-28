// IndexNow — 공개 주소가 새로 생기거나 바뀌거나 없어졌음을 검색엔진에 바로 알린다 (2026-10-04 GEO §7-① · 2026-12-28 바뀐 것만).
//   보내는 곳 둘: api.indexnow.org(Bing·Yandex 등 — ChatGPT 검색은 Bing 색인 의존도가 높다) · 네이버(직접).
//     규약상 한 곳에 보내면 나머지와 공유되지만, 배포마다 200 을 받는 동안 네이버 로봇은 늘지 않아 네이버에 따로 보내고 답을 따로 남긴다.
//   실행: 배포 직후(deploy-planq.sh, generate-seo 다음). 운영에서만 보낸다 — dev 주소를 검색엔진에 알리지 않는다.
//   ★ **글자가 바뀐 주소만** 보낸다(services/seoFeeds.js 본문 지문). 전에는 배포마다 사이트맵 전체(534개)를 보냈다 —
//     IndexNow 안내가 «안 바뀐 것을 보내면 수집 몫만 쓴다» 고 하는 그 모양이었다.
//   ★ 보낸 기록(.indexnow-sent.json)은 **곳마다** 따로 둔다 — 한 곳이 실패하면 그곳에만 다음 배포 때 다시 보낸다.
//     기록이 없는 첫 실행은 지금 상태를 기준으로 삼고 제품·비교·글(약 40개)만 알린다.
//   보내는 것: 사이트맵의 공개 주소뿐(로그인 화면·사적 데이터 없음). 실패해도 배포를 막지 않는다.
//   시험: node scripts/indexnow-ping.js --dry  (보내지 않고 무엇을 보낼지만)
require('dotenv').config({ quiet: true });
const fs = require('fs');
const path = require('path');
const { FINGERPRINTS } = require('../services/seoFeeds');

const KEY = 'e404272dcf90323b20dd5fdcbbd18bf7';
const ORIGIN = 'https://planq.kr';
const SENT = '.indexnow-sent.json';
const TARGETS = { indexnow: 'https://api.indexnow.org/indexnow', naver: 'https://searchadvisor.naver.com/indexnow' };

const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };

/** 이 곳에 알릴 주소 — sent 가 없으면(첫 실행) core 만. */
function changedUrls(now, sent, core) {
  if (!sent) return core.filter((u) => now[u]);
  const changed = Object.keys(now).filter((u) => sent[u] !== now[u]);
  const gone = Object.keys(sent).filter((u) => !(u in now));
  return [...changed, ...gone];
}

/** 첫 실행에 알릴 주소 — 한국어 제품·비교·글(도움말·업데이트·영상 제외). 한국어 사이트맵에서 뽑는다. */
function coreFrom(sitemapKo) {
  return [...sitemapKo.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])
    .filter((u) => !/\/guide\/a\/|\/insights\/update-/.test(u));
}

async function send(target, urls) {
  const r = await fetch(target, {
    method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ host: 'planq.kr', key: KEY, keyLocation: `${ORIGIN}/${KEY}.txt`, urlList: urls.slice(0, 10000) }),
    signal: AbortSignal.timeout(15000),
  });
  return r.status;
}

async function run({ dir, dry = false, targets = TARGETS, post = send }) {
  if (!fs.existsSync(path.join(dir, `${KEY}.txt`))) return 'skip (key file missing)';
  const prints = readJson(path.join(dir, FINGERPRINTS));
  if (!prints || !prints.pages) return 'skip (no fingerprints)';
  const now = Object.fromEntries(Object.entries(prints.pages).filter(([u]) => u.startsWith(`${ORIGIN}/`)).map(([u, v]) => [u, v.h]));
  if (!Object.keys(now).length) return 'skip (0 urls)';
  const sentPath = path.join(dir, SENT);
  const sent = readJson(sentPath) || {};
  let core = [];
  try { core = coreFrom(fs.readFileSync(path.join(dir, 'sitemap-ko.xml'), 'utf8')); } catch { core = []; }

  const out = [];
  for (const [name, target] of Object.entries(targets)) {
    const urls = changedUrls(now, sent[name], core);
    if (dry) { out.push(`${name} (dry) ${urls.length} urls ${urls.slice(0, 5).join(' ')}`); continue; }
    let status = 'none';
    if (urls.length) {
      try { status = await post(target, urls); } catch (e) { status = `failed ${e.message}`; }
    }
    if (status === 'none' || status === 200 || status === 202) sent[name] = now;
    // 첫 실행이 실패하면 «못 알린 것만 빼고» 지금을 기준으로 적는다 — 안 그러면 다음에도 첫 실행으로 보고, 그 사이 바뀐 도움말·업데이트가 빠진다
    else if (!sent[name]) sent[name] = Object.fromEntries(Object.entries(now).filter(([u]) => !urls.includes(u)));
    out.push(`${name} ${status} · ${urls.length} urls`);
  }
  if (!dry) {
    const tmp = `${sentPath}.tmp-${process.pid}`;
    fs.writeFileSync(tmp, JSON.stringify(sent));
    fs.renameSync(tmp, sentPath);
  }
  return out.join(' | ');
}

if (require.main === module) {
  (async () => {
    const dry = process.argv.includes('--dry');
    if (process.env.NODE_ENV !== 'production' && !dry) { console.log('[indexnow] skip (not production)'); return; }
    const dir = process.env.FRONTEND_BUILD_DIR
      || (process.env.NODE_ENV === 'production' ? '/opt/planq/frontend-build' : '/opt/planq/dev-frontend-build');
    console.log(`[indexnow] ${await run({ dir, dry })}`);
  })();
}

module.exports = { run, changedUrls, coreFrom };
