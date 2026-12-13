// 첫 답글(링크) — 본문이 나간 뒤 그 글의 답글/댓글로 링크를 단다 (docs/SNS_LANG_CAROUSEL_DESIGN.md §3.5).
//   본문 게시와 **다른 외부 발송**이다. status 는 sent 그대로 · 바꾸는 칸은 reply_state 하나(socialTransition.noteReply 한 문).
//   두 번 달리지 않게: 점유 UPDATE(reply_attempts = 읽은 값 → +1) 1행일 때만 보낸다 · 확정 단계 무응답(unknown)은 자동 재시도 없음.
//   본문 게시물은 어떤 경우에도 다시 보내지 않는다 · 답글 실패는 자동 꺼짐·하루 몫·준비됨에 세지 않는다.
const { Op } = require('sequelize');
const { SocialAccount, SocialPost } = require('../../models');
const T = require('./socialTransition');
const tokens = require('./socialTokens');
const adapters = require('./adapters');
const retry = require('./socialRetry');
const { scrub } = require('./socialHttp');
const { notifyAdmins, signal } = require('./socialNotify');

const MAX = 3;
const FOLLOW_AFTER_MS = 10 * 60_000;

function isPermission(e) {
  const st = Number(e && e.status) || 0;
  return st === 401 || st === 403 || /permission|scope|not authorized/i.test(String((e && e.message) || ''));
}

/**
 * 게시물 하나의 첫 답글 — {state:'done'|'pending'|'failed'|'skipped', why?}
 * @param {object} postLike — id 만 있으면 된다(다시 읽는다)
 */
async function run(postLike, accountIn = null, opts = {}) {
  const post = await SocialPost.findByPk(postLike.id);
  if (!post || post.status !== 'sent' || post.reply_state !== 'pending') return { state: 'skipped', why: 'not_pending' };
  const adapter = adapters[post.provider];
  const account = accountIn || (post.account_id ? await SocialAccount.findByPk(post.account_id) : null);
  if (!adapter || typeof adapter.reply !== 'function' || !post.external_post_id || !String(post.first_comment || '').trim()) {
    await T.noteReply(post.id, 'failed', { error: 'no_reply_adapter' });
    return { state: 'failed', why: 'no_reply_adapter' };
  }
  if (!account || account.status !== 'active' || !account.getDataValue('access_token_enc')) {
    await T.noteReply(post.id, 'failed', { error: 'account_inactive' });
    return { state: 'failed', why: 'account_inactive' };
  }
  // 1) 점유 — 겹친 실행 중 한쪽만
  const read = Number(post.reply_attempts) || 0;
  if (read >= MAX) { await T.noteReply(post.id, 'failed', { error: 'retry_exhausted' }); return { state: 'failed', why: 'retry_exhausted' }; }
  const [n] = await SocialPost.update({ reply_attempts: read + 1 }, { where: { id: post.id, status: 'sent', reply_state: 'pending', reply_attempts: read } });
  if (n !== 1) return { state: 'skipped', why: 'claimed_elsewhere' };
  try {
    const accessToken = await tokens.freshAccessToken(account);
    const r = await adapter.reply({ account, post, accessToken, parentId: post.external_post_id, text: String(post.first_comment).trim(), opts: opts.adapter || {} });
    await T.noteReply(post.id, 'done', { external_id: r && r.external_id });
    if (account.reply_ok !== true) await SocialAccount.update({ reply_ok: true }, { where: { id: account.id } });
    return { state: 'done' };
  } catch (e) {
    const why = scrub(`${e && e.step ? `${e.step}: ` : ''}${(e && e.message) || 'error'}`).slice(0, 250);
    const kind = retry.classify(e, { commitSteps: adapter.replyCommitSteps || [] });
    if (kind === 'retry' && read + 1 < MAX) return { state: 'pending', why };
    if (kind === 'unknown') {
      await T.noteReply(post.id, 'failed', { error: `reply_unknown: ${why}` });
      await notifyAdmins('[SNS] 링크 답글 결과 확인 안 됨', `${post.provider} 게시물 #${post.id} — 답글을 보내는 중 응답을 확인하지 못했습니다(${why.slice(0, 160)}). 채널에서 답글이 달렸는지 확인해 주세요.`);
      return { state: 'failed', why };
    }
    const msg = kind === 'retry' ? `retry_exhausted: ${why}` : why;
    await T.noteReply(post.id, 'failed', { error: msg });
    if (kind === 'final' && isPermission(e)) {
      const was = account.reply_ok;
      await SocialAccount.update({ reply_ok: false }, { where: { id: account.id } });
      if (was !== false) await notifyAdmins('[SNS] 링크 답글을 달 수 없습니다', `${post.provider} ${account.display_name || account.external_id} — 답글 권한이 없습니다. 권한을 추가한 뒤 다시 연결해 주세요. 그 전까지 새 소재는 링크 없이 만듭니다.`);
    }
    return { state: 'failed', why: msg };
  } finally { signal({ post_id: post.id, article_id: post.article_id }); }
}

/** tick 끝 — 남은 pending(프로세스가 죽었거나 일시 실패) 최대 20건 · 3번을 다 쓴 것은 failed */
async function followUp(now = new Date(), opts = {}) {
  const rows = await SocialPost.findAll({
    where: { status: 'sent', reply_state: 'pending', sent_at: { [Op.lte]: new Date(now.getTime() - FOLLOW_AFTER_MS) } },
    order: [['sent_at', 'ASC']], limit: 20,
  });
  const out = [];
  for (const p of rows) {
    if ((Number(p.reply_attempts) || 0) >= MAX) { await T.noteReply(p.id, 'failed', { error: 'retry_exhausted' }); out.push({ id: p.id, state: 'failed' }); continue; }
    try { out.push({ id: p.id, ...(await run(p, null, opts)) }); } catch (e) { out.push({ id: p.id, state: 'error', why: scrub(e.message) }); }
  }
  return { seen: rows.length, results: out };
}

module.exports = { run, followUp, MAX };
