// 상황판 공급분의 관문 — 판정 한 벌 + 리듬 고리 (docs/SNS_MARKETING_STRATEGY.md F3·F5 · D4·D5).
//   verdict(post)  = 자동 승인·자리 시각 재검사가 같이 쓰는 조건 전부(F3-4). 결과 {ok} | {hold:사유} | {wait:사유}.
//   후보 거르기(socialCadence.setCandidateFilter): 영상은 품질 기록(통과 ∧ 지문 일치 ∧ 열쇠 살아 있음)이 있어야 자리에 든다(D5 · S4 뒤) ·
//     글은 사람이 승인한 것 또는 (자동 승인 켜짐 ∧ 품질 통과한 draft).
//   자리 시각 고리(socialCadence.onDue): draft → approveBySupply · 승인된 영상 → 다시 검사(바뀌었으면 보류) · 글 자동 공개(슬롯 하루 전).
//   cronalive-exempt: 플랫폼 마케팅 도구 — business_id 없는 표만.
const { Op } = require('sequelize');
const M = require('../../models');
const { BLOG_WHERE } = require('../publicContent');
const contentSettings = require('./contentSettings');
const machineKeys = require('./machineKeys');
const { contentHash } = require('../social/socialQuality');
const sensitive = require('../social/socialSensitive');
const lint = require('../social/socialLint');

const qualityOk = (q) => !!(q && q.verdict === 'pass' && q.content_sha256 && q.key_id);

/** 품질 기록이 지금 내용과 같고 열쇠가 살아 있나(빠른 판정 — 후보 거르기) */
async function qualityMatches(post, now = new Date()) {
  const q = post.quality;
  if (!qualityOk(q)) return false;
  if (contentHash(post) !== q.content_sha256) return false;
  return machineKeys.isAlive(q.key_id, now);
}

/**
 * 조건 전부 — 잠금 안에서 부른다(approveBySupply). requireAutoApprove = draft 를 사람 없이 승인할 때.
 * @returns {Promise<{ok:true} | {hold:string} | {wait:string}>}
 */
async function verdict(post, { now = new Date(), requireAutoApprove = false, t } = {}) {
  const s = await contentSettings.get();
  if (requireAutoApprove && !s.auto_approve.enabled) return { wait: 'auto_approve_off' };
  if (!s.cadence.enabled) return { wait: 'cadence_off' };   // 리듬 없이 승인하면 곧바로 승인 순 발송 — 자리 없는 자동 발송은 없다
  if (post.supply_hold) return { hold: post.supply_hold };   // 이미 보류된 것(민감·@·사람이 뺌)은 사람이 풀 때까지
  const q = post.quality;
  if (!qualityOk(q)) return { hold: 'quality_missing' };
  if (!(await machineKeys.isAlive(q.key_id, now))) return { hold: 'key_revoked' };
  if (contentHash(post) !== q.content_sha256) return { hold: 'stale_content' };
  const T = require('../social/socialTransition');
  // 본문 주소 검사(F3-3 — 유튜브 id 없이, planq.kr 만). 첫 답글·link_url 은 서버가 만든 것(linkUrlFor)이고 지문이 지킨다
  if (T.urlProblem(String(post.body || ''), null)) return { hold: 'url' };
  // 기계 검사
  if (post.kind === 'video') {
    if (lint.videoTextIssues(post.provider, post.body || '', { lang: post.lang || 'ko' }).length) return { hold: 'lint' };
    const mv = post.marketing_video_id ? await M.MarketingVideo.findByPk(post.marketing_video_id, { attributes: ['youtube_video_id', 'published'], transaction: t }) : null;
    if (!mv || !mv.published) return { hold: 'video_unpublished' };
    if (T.videoBodyProblem(post, mv.youtube_video_id)) return { hold: 'lint' };
  } else {
    const set = await M.SocialDraftSet.findOne({ where: { article_id: post.article_id, lang: post.lang || 'ko', angle: post.angle }, transaction: t });
    const issues = set ? lint.checkPost(post, set) : null;
    if (!issues || issues.length) return { hold: 'lint' };
  }
  // 민감(글이면 원문 제목·본문까지)
  const texts = sensitive.textsOfPost(post);
  let art = null;
  if (post.article_id) {
    art = await M.HelpArticle.findByPk(post.article_id, { attributes: ['id', 'title_ko', 'title_en', 'summary_ko', 'body_ko'], transaction: t });
    if (art) texts.push(art.title_ko, art.title_en, art.summary_ko, JSON.stringify(art.body_ko || ''));
  }
  const sc = sensitive.check(texts);
  if (!sc.ok) return { hold: sc.hold };
  if (post.article_id && !(await M.HelpArticle.count({ where: { ...BLOG_WHERE, id: post.article_id }, transaction: t }))) return { wait: 'article_unpublished' };
  // 그 자리 준비됨 · 주 몫
  const socialSettings = require('../social/socialSettings');
  const ss = await socialSettings.getSettings();
  if (!socialSettings.readyOf(ss.ready, post.provider, post.lang || 'ko')) return { wait: 'not_ready' };
  const cadence = require('../social/socialCadence');
  if ((await cadence.weekUsed(post.provider, post.lang || 'ko', now, t)) >= s.weekly_cap.per_account) return { wait: 'week_cap' };
  return { ok: true };
}

/** 후보 거르기 — socialCadence 가 자리 넣기 전에 부른다 */
async function eligible(posts) {
  const s = await contentSettings.get();
  const out = [];
  for (const p of posts) {
    if (p.supply_hold) continue;
    if (p.kind === 'video') { if (await qualityMatches(p)) out.push(p); continue; }   // D5 — 영상은 품질 기록 뒤에만
    if (p.status === 'approved') { out.push(p); continue; }                              // 사람이 승인한 글
    if (p.status === 'draft' && s.auto_approve.enabled && (await qualityMatches(p))) out.push(p);
  }
  return out;
}

/** 자리 시각이 된 것 처리 — 처리한 수 */
async function due(now, s) {
  const cadence = require('../social/socialCadence');
  const T = require('../social/socialTransition');
  const scene = require('../social/socialScene');
  let n = 0;
  // 글 자동 공개(슬롯 하루 전) — 먼저(공개돼야 글 게시물이 승인된다)
  n += await require('./supplyArticles').publishDue(now, s).catch((e) => { console.warn('[supply] publishDue', e.message); return 0; });
  const rows = await M.SocialPost.findAll({
    where: { status: ['draft', 'approved'], attempt_count: 0, supply_hold: null, scheduled_at: { [Op.lte]: now, [Op.gt]: new Date(now.getTime() - cadence.MISSED_MS) } },
    order: [['scheduled_at', 'ASC']], limit: 50,
  });
  for (const p of rows) {
    if (!cadence.isCadenceProvider(p.provider) || scene.isScene(p)) continue;   // 장면 글은 자기 문(socialScene.due → approveScene)
    if (p.status === 'draft') { await T.approveBySupply(p.id, { now }); n += 1; continue; }
    if (p.kind === 'video') {
      // 승인된 영상 게시물(사람의 발행 의사로 승인) — 자리 시각에는 지문·열쇠만 다시 본다(F3-1 «다시 계산해 다르면 안 나감»).
      //   본문 검사는 사람이 승인할 때 이미 거쳤다(approveByPublishIntent). 통과 기록이 없으면 애초에 자리에 들지 않는다(D5).
      const q = p.quality;
      const why = !qualityOk(q) ? 'quality_missing' : (contentHash(p) !== q.content_sha256 ? 'stale_content' : (!(await machineKeys.isAlive(q.key_id, now)) ? 'key_revoked' : null));
      if (why) {
        await M.SocialPost.update({ supply_hold: why, scheduled_at: null }, { where: { id: p.id, status: 'approved' } });
        await M.SocialPostLog.create({ post_id: p.id, from_status: 'approved', to_status: 'approved', action: 'supply_hold', message: why, user_id: null });
        n += 1;
      }
    }
  }
  return n;
}

let installed = false;
function install() {
  if (installed) return;
  installed = true;
  const cadence = require('../social/socialCadence');
  cadence.setCandidateFilter(eligible, { draftsAllowed: async () => (await contentSettings.get()).auto_approve.enabled });
  cadence.onDue(due);
  cadence.onDue(require('../social/socialScene').due);
}

module.exports = { verdict, eligible, due, install, qualityMatches };
