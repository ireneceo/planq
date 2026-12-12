// canary-social-autopilot — SNS 통합 자동 운영 화면 (2026-12-12, docs/SNS_AUTOPILOT_DESIGN.md §8-12)
//
//   재는 것 — 폰 390 · 태블릿 820 · 데스크탑 1440 모두:
//   단계 1 (유튜브 미연결)
//     ⓐ /admin/social?tab=channels — YouTube 카드가 보이고 «영상 전용 … 하루 6편» 줄이 보인다
//     ⓑ /admin/videos?tab=await — [N편 전부 유튜브에 올리기]·상세 [유튜브에 올리기] 가 비활성 + 이유 줄이 보인다
//   단계 2 (가짜 [확인용] 유튜브·페이스북 계정 연결 — dev 는 SOCIAL_PUBLISH_ENABLED 꺼짐 = 발송 cron 없음 · 준비됨 스위치 안 건드림)
//     ⓒ [N편 전부 유튜브에 올리기] → 확인 창 문구(채널 이름·편수·공개·하루 6편·마지막 날·자동 발행 문장) → [취소] · dry 는 게시물 0행
//     ⓓ 상세 «채널 결과» 가 보인다 · 유튜브 실패(result_unknown) [다시 보내기] → «두 번 게시» 경고 창 → [취소] · 상태 그대로 failed
//        + 올리기 전(approved) 유튜브 게시물에는 «공개 확인 기다림» 칩·안내가 없다(Fable 비차단 #2)
//     ⓔ 페이스북 카드 «[순서대로 내보내기]» → 확인 창(계정 이름·건수) → [취소] · 게시물 상태 그대로
//   ★ 확인 창은 전부 [취소] 한다 — 실제 올리기·내보내기는 누르지 않는다(진짜 구글·Meta 를 부를 길이 없다).
//   픽스처는 전부 «[확인용]» — 임시 platform_admin · 계정 2 · 영상 요청 3 · 발행 영상 1 · 게시물 3 · 시험 파일. finally 에서 지운다.
//   양성 대조: E2E_SA_CONTROL=1 이면 ⓐ 를 «유튜브 카드가 없어야 한다» 로 뒤집는다 → 3폭 FAIL 이어야 검사가 산 것이다.
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env', quiet: true });
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { sequelize } = require('/opt/planq/dev-backend/config/database');
const bcrypt = require('/opt/planq/dev-backend/node_modules/bcryptjs');
const M = require('/opt/planq/dev-backend/models');
const { encrypt } = require('/opt/planq/dev-backend/services/encryption');
const b = require('./lib/browser');

const WIDTHS = [
  { name: '폰 390', width: 390, height: 844, isMobile: true, hasTouch: true },
  { name: '태블릿 820', width: 820, height: 1180, isMobile: true, hasTouch: true },
  { name: '데스크탑 1440', width: 1440, height: 900 },
];
const TAG = '[확인용]';
const CONTROL = process.env.E2E_SA_CONTROL === '1';
const UPLOADS = '/opt/planq/dev-backend/uploads';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 요소가 실제로 보이는가 — 크기 > 0 · 화면 안으로 굴린 뒤 가운데 점이 그 요소(또는 자손)에 닿는다 */
async function seen(page, sel) {
  return page.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el) return { ok: false, why: 'none' };
    el.scrollIntoView({ block: 'center', inline: 'nearest' });
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return { ok: false, why: 'size0' };
    const x = Math.min(Math.max(r.left + Math.min(r.width / 2, 40), 1), window.innerWidth - 1);
    const y = Math.min(Math.max(r.top + Math.min(r.height / 2, 12), 1), window.innerHeight - 1);
    const hit = document.elementFromPoint(x, y);
    return { ok: !!hit && (el === hit || el.contains(hit)), why: hit ? hit.tagName + '.' + String(hit.className).slice(0, 30) : 'nohit', text: (el.textContent || '').slice(0, 160), disabled: !!el.disabled };
  }, sel);
}

/** 제목 글이 든 열린 확인 창 */
async function dialogWith(page, re) {
  for (let i = 0; i < 20; i += 1) {
    const d = await page.evaluate((src) => {
      const rx = new RegExp(src);
      const dl = [...document.querySelectorAll('[aria-modal="true"]')].reverse().find((x) => rx.test(x.textContent || ''));
      if (!dl) return null;
      const r = dl.getBoundingClientRect();
      return { text: dl.textContent || '', w: r.width, h: r.height };
    }, re.source);
    if (d) return d;
    await sleep(250);
  }
  return null;
}
/** 그 확인 창의 [취소] */
async function cancelDialog(page, re) {
  const ok = await page.evaluate((src) => {
    const rx = new RegExp(src);
    const dl = [...document.querySelectorAll('[aria-modal="true"]')].reverse().find((x) => rx.test(x.textContent || ''));
    const btn = dl && [...dl.querySelectorAll('button')].find((x) => /^\s*취소\s*$/.test(x.textContent || ''));
    if (btn) btn.click();
    return !!btn;
  }, re.source);
  await sleep(500);
  return ok;
}
async function clickSel(page, sel) {
  return page.evaluate((s) => { const el = document.querySelector(s); if (el) { el.scrollIntoView({ block: 'center' }); el.click(); } return !!el; }, sel);
}

// 카나리 행 지우기(게시물 → 발행 영상 → 판 → 요청 → 계정 → 사용자) — finally 와 시작 때(죽은 실행 잔여) 같이 쓴다.
async function purge(made, push) {
    const q = (s, r) => sequelize.query(s, { replacements: r }).catch((e) => push('정리', false, `${s.slice(0, 40)}: ${e.message}`));
    const byProject = made.projects.length ? (await sequelize.query('SELECT id FROM social_posts WHERE video_project_id IN (?)', { replacements: [made.projects] }))[0].map((x) => x.id) : [];
    const byMv = made.mvs.length ? (await sequelize.query('SELECT id FROM social_posts WHERE marketing_video_id IN (?)', { replacements: [made.mvs] }))[0].map((x) => x.id) : [];
    const byAcc = made.accounts.length ? (await sequelize.query('SELECT id FROM social_posts WHERE account_id IN (?)', { replacements: [made.accounts] }))[0].map((x) => x.id) : [];
    const posts = [...new Set([...made.posts, ...byProject, ...byMv, ...byAcc])];
    if (posts.length) {
      await q('DELETE FROM social_post_logs WHERE post_id IN (?)', [posts]);
      await q('DELETE FROM social_posts WHERE id IN (?)', [posts]);
    }
    if (made.mvs.length) await q('DELETE FROM marketing_videos WHERE id IN (?)', [made.mvs]);
    if (made.projects.length) await q('UPDATE video_projects SET approved_version_id = NULL, current_version_id = NULL WHERE id IN (?)', [made.projects]);
    if (made.versions.length) await q('DELETE FROM video_versions WHERE id IN (?)', [made.versions]);
    if (made.projects.length) await q('DELETE FROM video_projects WHERE id IN (?)', [made.projects]);
    if (made.accounts.length) await q('DELETE FROM social_accounts WHERE id IN (?)', [made.accounts]);
    if (made.user) {
      await q('DELETE FROM refresh_tokens WHERE user_id = ?', [made.user]);
      await q('DELETE FROM users WHERE id = ?', [made.user]);
    }
}

// 앞선 실행이 강제 종료(시한·메모리 상자)로 finally 를 못 돌면 [확인용] 행이 남아 다음 실행이 전부 빨개졌다(Fable 2026-12-12 비차단 ①).
// 시작할 때 같은 무늬의 잔여를 먼저 쓴다 — 무늬는 아래 «남은 행» 검사와 같다.
async function sweepStale(push) {
  const ids = async (sql) => (await sequelize.query(sql))[0].map((x) => x.id);
  const stale = {
    projects: await ids("SELECT id FROM video_projects WHERE title LIKE '[확인용] 카나리%'"),
    mvs: await ids("SELECT id FROM marketing_videos WHERE title_ko LIKE '[확인용] 카나리%'"),
    accounts: await ids("SELECT id FROM social_accounts WHERE display_name LIKE '[확인용] 카나리%'"),
    posts: await ids("SELECT id FROM social_posts WHERE body LIKE '[확인용] 카나리%'"),
    versions: [], user: null,
  };
  if (stale.projects.length) stale.versions = (await sequelize.query('SELECT id FROM video_versions WHERE project_id IN (?)', { replacements: [stale.projects] }))[0].map((x) => x.id);
  const users = await ids("SELECT id FROM users WHERE email LIKE 'adminsap-%@test.planq.kr' AND name LIKE '[확인용]%'");
  await purge(stale, push);
  for (const u of users) await purge({ projects: [], mvs: [], accounts: [], posts: [], versions: [], user: u }, push);
  return stale.projects.length + stale.mvs.length + stale.accounts.length + stale.posts.length + users.length;
}

async function run() {
  const results = [];
  const push = (n, ok, m) => results.push({ name: n, fail: ok ? 0 : 1, details: [m] });
  const made = { user: null, accounts: [], projects: [], versions: [], posts: [], mvs: [], dir: null };
  try {
    const staleN = await sweepStale(push);
    if (staleN) console.log(`[socialautopilot] 앞선 실행 잔여 ${staleN}행을 먼저 지웠다`);
    // ── 픽스처 ──
    const cred = { email: `adminsap-${Date.now()}@test.planq.kr`, password: 'AdminSocialAp2026!' };
    const [[ps]] = await sequelize.query('SELECT terms_version, privacy_version FROM platform_settings LIMIT 1');
    const [uid] = await sequelize.query(
      `INSERT INTO users (email, password_hash, name, username, platform_role,
                          terms_version, terms_accepted_at, privacy_version, privacy_accepted_at, created_at, updated_at)
       VALUES (?, ?, '[확인용] SNS 자동 운영 카나리', ?, 'platform_admin', ?, NOW(), ?, NOW(), NOW(), NOW())`,
      { replacements: [cred.email, await bcrypt.hash(cred.password, 12), `adsap${Date.now()}`,
                       (ps && ps.terms_version) || '1.0', (ps && ps.privacy_version) || '1.0'] });
    made.user = uid;

    const ytBefore = await M.SocialAccount.count({ where: { provider: 'youtube', status: 'active' } });
    const fbBefore = await M.SocialAccount.count({ where: { provider: 'facebook', status: 'active' } });
    if (ytBefore || fbBefore) throw new Error(`dev 에 이미 연결된 유튜브(${ytBefore})·페이스북(${fbBefore}) 계정이 있어 미연결 단계를 잴 수 없다`);

    // 시험 완성본 파일(작은 무작위 바이트 — 올리지 않는다, 파일 있음 검사만 통과)
    made.dir = `videos/chk-e2e-autopilot-${crypto.randomBytes(6).toString('hex')}`;
    const fileRel = `${made.dir}/v.mp4`;
    fs.mkdirSync(path.join(UPLOADS, made.dir), { recursive: true });
    fs.writeFileSync(path.join(UPLOADS, fileRel), crypto.randomBytes(4096));
    const META = { title: `${TAG} 카나리 영상 #Shorts`, description: `${TAG} 카나리 설명`, tags: ['planq'] };
    const mkProject = async (label) => {
      const p = await M.VideoProject.create({ title: `${TAG} ${label}`, mode: 'instruction', brief: `${TAG} 카나리`, status: 'awaiting_link', variant: 'short', aspects: ['landscape', 'portrait'], youtube_meta: META, created_by: uid });
      made.projects.push(p.id);
      const v = await M.VideoVersion.create({ project_id: p.id, version_no: 1, script: { title: TAG }, source: 'human', status: 'rendered', approved_by: uid, approved_at: new Date(), outputs: [{ aspect: 'portrait', file: fileRel, bytes: 4096, seconds: 20 }, { aspect: 'landscape', file: fileRel, bytes: 4096, seconds: 20 }] });
      made.versions.push(v.id);
      await p.update({ approved_version_id: v.id, current_version_id: v.id });
      return p;
    };
    const pUp = await mkProject('카나리 올리기 대기');
    const pFail = await mkProject('카나리 채널 결과 실패');
    const pWait = await mkProject('카나리 올리기 전');
    const ytPost = async (project, status, extra = {}) => {
      const p = await M.SocialPost.create({
        provider: 'youtube', kind: 'video', angle: 1, video_project_id: project.id, body: `${TAG} 카나리 유튜브`, status,
        media: { version_id: project.approved_version_id, aspect: 'portrait', video_project_id: project.id, yt: { title: META.title, privacy: 'public', publish_state: 'pending' } },
        created_by: uid, ...extra,
      });
      made.posts.push(p.id);
      return p;
    };
    const failPost = await ytPost(pFail, 'failed', { error_message: 'result_unknown: timeout', attempt_count: 1 });
    await ytPost(pWait, 'approved', { approved_by: uid, approved_at: new Date() });
    // 나중 연결 채널 쌓임(백필) — 발행 영상 1 + 페이스북 초안 1
    const mv = await M.MarketingVideo.create({ title_ko: `${TAG} 카나리 백필 영상`, youtube_video_id: `chk${crypto.randomBytes(4).toString('hex')}`, aspect: 'portrait', variant: 'short', published: true, published_at: new Date(), created_by: uid });
    made.mvs.push(mv.id);
    const fbPost = await M.SocialPost.create({ provider: 'facebook', kind: 'video', angle: 1, marketing_video_id: mv.id, body: `${TAG} 카나리 페이스북`, status: 'draft', media: {}, created_by: uid });
    made.posts.push(fbPost.id);

    const postsSnapshot = async () => (await sequelize.query(
      'SELECT COUNT(*) n, SUM(status = \'approved\') a FROM social_posts')) [0][0];

    const { browser, page } = await b.launch();
    let dryResp = null;
    page.on('response', async (r) => {
      if (/\/api\/admin\/videos\/youtube-upload\?dry=1/.test(r.url())) { try { dryResp = (await r.json()).data; } catch { /* */ } }
    });
    try {
      await page.setViewport({ width: 1440, height: 900 });
      await b.login(page, cred);

      // ── 단계 1: 유튜브 미연결 ──
      for (const vp of WIDTHS) {
        await page.setViewport(vp);
        await b.goto(page, '/admin/social?tab=channels');
        await page.waitForSelector('[data-testid="social-channel-threads"]', { timeout: 15000 }).catch(() => null);
        const card = await seen(page, '[data-testid="social-channel-youtube"]');
        const only = await seen(page, '[data-testid="social-videoonly-youtube"]');
        const okA = card.ok && only.ok && /영상 전용/.test(only.text) && /하루 6편/.test(only.text);
        push(`ⓐ ${vp.name} 채널 탭 — YouTube 카드 보임 · «영상 전용 … 하루 6편»${CONTROL ? ' [양성 대조: 없어야 함]' : ''}`,
          CONTROL ? !card.ok : okA, JSON.stringify({ card: card.ok, cardWhy: card.why, only: only.ok, text: only.text }));

        await b.goto(page, '/admin/videos?tab=await');
        await page.waitForSelector('[data-testid="video-yt-upload-all"]', { timeout: 15000 }).catch(() => null);
        const all = await seen(page, '[data-testid="video-yt-upload-all"]');
        const allWhy = await seen(page, '[data-testid="video-yt-upload-all-why"]');
        await b.goto(page, `/admin/videos?tab=await&video=${pUp.id}`);
        await page.waitForSelector('[data-testid="video-yt-upload"]', { timeout: 15000 }).catch(() => null);
        await sleep(500);
        const one = await seen(page, '[data-testid="video-yt-upload"]');
        const oneWhy = await seen(page, '[data-testid="video-yt-upload-why"]');
        push(`ⓑ ${vp.name} 링크 대기 — 유튜브 미연결이면 [전부 올리기]·[유튜브에 올리기] 비활성 + 이유 보임`,
          all.ok && all.disabled && allWhy.ok && /연결되지 않아/.test(allWhy.text) && one.ok && one.disabled && oneWhy.ok && /연결되지 않아/.test(oneWhy.text),
          JSON.stringify({ all: [all.ok, all.disabled, all.why], allWhy: [allWhy.ok, allWhy.text.slice(0, 30)], one: [one.ok, one.disabled, one.why], oneWhy: [oneWhy.ok, oneWhy.text.slice(0, 30)] }));
      }

      // ── 단계 2: 가짜 [확인용] 계정 연결 ──
      for (const provider of ['youtube', 'facebook']) {
        const a = await M.SocialAccount.create({
          provider, external_id: `${TAG}e2e-${provider}-${crypto.randomBytes(4).toString('hex')}`, display_name: `${TAG} 카나리 ${provider}`,
          access_token_enc: encrypt(`e2e-fake-${provider}`), status: 'active', connected_by: uid, connected_at: new Date(),
        });
        made.accounts.push(a.id);
      }
      const ytName = `${TAG} 카나리 youtube`;
      const fbName = `${TAG} 카나리 facebook`;

      for (const vp of WIDTHS) {
        await page.setViewport(vp);
        // ⓒ 유튜브에 올리기 확인 창
        await b.goto(page, '/admin/videos?tab=await');
        await page.waitForFunction(() => { const x = document.querySelector('[data-testid="video-yt-upload-all"]'); return x && !x.disabled; }, { timeout: 15000 }).catch(() => null);
        const ytRowsBefore = await M.SocialPost.count({ where: { provider: 'youtube' } });
        const snapBefore = await postsSnapshot();
        dryResp = null;
        await clickSel(page, '[data-testid="video-yt-upload-all"]');
        const dlg = await dialogWith(page, /유튜브에 \d+편 올리기/);
        await sleep(300);
        const ytRowsAfter = await M.SocialPost.count({ where: { provider: 'youtube' } });
        const txt = dlg ? dlg.text : '';
        const n = dryResp ? dryResp.count : -1;
        const [, mm, dd] = dryResp && dryResp.last_date ? dryResp.last_date.split('-').map(Number) : [0, -1, -1];
        const checks = {
          dialog: !!dlg && dlg.w > 0 && dlg.h > 0,
          channel: txt.includes(`«${ytName}»`),
          count: n >= 1 && txt.includes(`${n}편을 공개로`),
          quota: /하루 6편씩/.test(txt),
          last: new RegExp(`${mm}\\D+${dd}\\D`).test(txt),
          auto: /자동으로 발행됩니다/.test(txt),
          dryZeroRows: ytRowsAfter === ytRowsBefore,
        };
        const cancelled = await cancelDialog(page, /유튜브에 \d+편 올리기/);
        const snapAfter = await postsSnapshot();
        checks.cancelled = cancelled && Number(snapAfter.n) === Number(snapBefore.n) && Number(snapAfter.a || 0) === Number(snapBefore.a || 0);
        push(`ⓒ ${vp.name} [유튜브에 올리기] 확인 창 — 채널·${n}편·공개·하루 6편·마지막 날·자동 발행 · dry 0행 · [취소]`,
          Object.values(checks).every(Boolean), JSON.stringify({ ...checks, last_date: dryResp && dryResp.last_date, msg: txt.slice(0, 200) }));

        // ⓓ 채널 결과 + «두 번 게시» 경고
        await b.goto(page, `/admin/videos?tab=await&video=${pFail.id}`);
        await page.waitForSelector('[data-testid="video-channel-results"]', { timeout: 15000 }).catch(() => null);
        await sleep(400);
        const box = await seen(page, '[data-testid="video-channel-results"]');
        const row = await seen(page, '[data-testid="video-result-youtube"]');
        const retryBtn = await seen(page, '[data-testid="social-retry-youtube"]');
        await clickSel(page, '[data-testid="social-retry-youtube"]');
        const warn = await dialogWith(page, /두 번 게시/);
        const cancelledD = await cancelDialog(page, /두 번 게시/);
        const after = await M.SocialPost.findByPk(failPost.id, { attributes: ['status', 'attempt_count'] });
        // 올리기 전(approved) 게시물에는 발행 단계 칩·안내가 없다
        await b.goto(page, `/admin/videos?tab=await&video=${pWait.id}`);
        await page.waitForSelector('[data-testid="video-result-youtube"]', { timeout: 15000 }).catch(() => null);
        await sleep(400);
        const pre = await page.evaluate(() => {
          const r = document.querySelector('[data-testid="video-result-youtube"]');
          return { row: !!r, chip: !!(r && r.querySelector('[data-testid="social-chip-publish"]')), hint: !!(r && /공개 확인/.test(r.textContent || '')), text: r ? (r.textContent || '').slice(0, 120) : '' };
        });
        const okD = box.ok && row.ok && /실패/.test(row.text) && retryBtn.ok && !!warn && cancelledD && after.status === 'failed'
          && pre.row && !pre.chip && !pre.hint;
        push(`ⓓ ${vp.name} 상세 «채널 결과» 보임 · result_unknown [다시 보내기] → «두 번 게시» 경고 → [취소] · 올리기 전엔 «공개 확인 기다림» 없음`,
          okD, JSON.stringify({ box: [box.ok, box.why], row: [row.ok, row.text.slice(0, 60)], retry: retryBtn.ok, warn: !!warn, cancelledD, status: after.status, pre }));

        // ⓔ 순서대로 내보내기 확인 창
        await b.goto(page, '/admin/social?tab=channels');
        await page.waitForSelector('[data-testid="social-backfill-facebook"]', { timeout: 15000 }).catch(() => null);
        const line = await seen(page, '[data-testid="social-backlog-facebook"]');
        const nBacklog = Number(((line.text || '').match(/(\d+)편/) || [])[1] || 0);
        const fbBefore2 = await M.SocialPost.count({ where: { provider: 'facebook', status: 'approved' } });
        await clickSel(page, '[data-testid="social-backfill-facebook"]');
        const bf = await dialogWith(page, /순서대로 내보내기/);
        const bfText = bf ? bf.text : '';
        const cancelledE = await cancelDialog(page, /순서대로 내보내기/);
        const fbAfter2 = await M.SocialPost.count({ where: { provider: 'facebook', status: 'approved' } });
        const fbStill = await M.SocialPost.findByPk(fbPost.id, { attributes: ['status'] });
        const okE = line.ok && nBacklog >= 1 && !!bf && bfText.includes(`«${fbName}»`) && bfText.includes(`${nBacklog}건이 나갑니다`)
          && cancelledE && fbAfter2 === fbBefore2 && fbStill.status === 'draft';
        push(`ⓔ ${vp.name} 페이스북 «아직 안 나간 발행 영상 ${nBacklog}편» [순서대로 내보내기] → 확인 창(계정·건수) → [취소] · 승인 0`,
          okE, JSON.stringify({ line: [line.ok, line.text.slice(0, 50)], dialog: !!bf, msg: bfText.slice(0, 160), cancelledE, approved: [fbBefore2, fbAfter2], fb: fbStill.status }));
      }
    } finally { await browser.close().catch(() => null); }
  } catch (e) {
    push('카나리 실행', false, String((e && e.stack) || e).slice(0, 600));
  } finally {
    // 정리 — 실패해도 [확인용] 행을 남기지 않는다(게시물 → 발행 영상 → 판 → 요청 → 계정 → 사용자)
    await purge(made, push);
    if (made.dir) fs.rmSync(path.join(UPLOADS, made.dir), { recursive: true, force: true });
    const [[left]] = await sequelize.query(
      `SELECT (SELECT COUNT(*) FROM social_accounts WHERE display_name LIKE '[확인용] 카나리%')
            + (SELECT COUNT(*) FROM video_projects WHERE title LIKE '[확인용] 카나리%')
            + (SELECT COUNT(*) FROM marketing_videos WHERE title_ko LIKE '[확인용] 카나리%')
            + (SELECT COUNT(*) FROM social_posts WHERE body LIKE '[확인용] 카나리%') n`);
    push(`정리 — 남은 [확인용] 카나리 행 0 (${Number(left.n)})`, Number(left.n) === 0, `left=${left.n}`);
  }
  return results;
}

module.exports = { run };
