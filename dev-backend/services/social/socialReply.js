// 첫 답글(링크) — 본문이 나간 뒤 그 글의 답글/댓글로 링크를 단다 (docs/SNS_LANG_CAROUSEL_DESIGN.md §3.5).
//   본문 게시와 **다른 외부 발송**이다. status 는 sent 그대로 · 바꾸는 칸은 reply_state 하나(socialTransition.noteReply 한 문).
//   두 번 달리지 않게: 점유 UPDATE(reply_claimed_at NULL → 지금 · reply_attempts 읽은 값 → +1) 1행일 때만 보낸다.
//     점유가 살아 있는 동안 다른 실행(발송 직후·다시 달기 즉시·2분 followUp)은 전부 건너뛴다 — 시도 횟수만 비교하던 옛 점유는
//     «다시 달기 즉시 실행 중 + followUp» 에서 두 번 달았다(Fable 완료 검증 1 재현). 결과는 그 점유를 가진 실행만 적는다(noteReply claim).
//     오래 남은 점유(STALE — 프로세스가 죽음) = 공급자에 닿았는지 모름 → failed reply_unknown · 자동 재발송 없음(사람이 확인 후 [다시 달기]).
//   확정 단계 무응답(unknown)은 자동 재시도 없음.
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
const STALE_MS = 15 * 60_000;   // 답글 한 번(토큰 갱신 + 컨테이너 + 게시)은 HTTP 시간 제한 안에 끝난다 — 이보다 오래 남은 점유는 죽은 실행
// 답글 권한 거절(reply_ok 0) 때 알림 — 채널마다 무엇을 추가해야 하는지
const PERM_HINT = {
  threads: 'Meta 앱(Threads 사용 사례)에 threads_manage_replies 권한을 추가한 뒤',
  linkedin: 'LinkedIn 앱에 Community Management API(w_organization_social_feed)가 승인된 뒤',
  instagram: 'Meta 앱 구성에 instagram_manage_comments 권한을 추가한 뒤',
};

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
  if (post.reply_claimed_at) return { state: 'skipped', why: 'claimed_elsewhere' };
  // 1) 점유 — 보내는 중인 실행이 없을 때 한쪽만(검사·실패 기록도 점유 뒤에 — 남의 진행 중 답글을 failed 로 덮지 않게)
  const read = Number(post.reply_attempts) || 0;
  const claim = new Date(Math.floor(Date.now() / 1000) * 1000);   // DATETIME(초) 그대로 비교되게
  const [n] = await SocialPost.update({ reply_attempts: Math.min(read + 1, MAX), reply_claimed_at: claim }, {
    where: { id: post.id, status: 'sent', reply_state: 'pending', reply_attempts: read, reply_claimed_at: null },
  });
  if (n !== 1) return { state: 'skipped', why: 'claimed_elsewhere' };
  if (typeof opts.afterClaim === 'function') await opts.afterClaim(post);   // 시험용 — 점유 뒤·공급자 앞에서 다른 실행을 끼운다
  const note = (state, extra) => T.noteReply(post.id, state, { ...extra, claim });
  if (read >= MAX) { await note('failed', { error: 'retry_exhausted' }); return { state: 'failed', why: 'retry_exhausted' }; }
  const adapter = adapters[post.provider];
  const account = accountIn || (post.account_id ? await SocialAccount.findByPk(post.account_id) : null);
  if (!adapter || typeof adapter.reply !== 'function' || !post.external_post_id || !String(post.first_comment || '').trim()) {
    await note('failed', { error: 'no_reply_adapter' });
    return { state: 'failed', why: 'no_reply_adapter' };
  }
  if (!account || account.status !== 'active' || !account.getDataValue('access_token_enc')) {
    await note('failed', { error: 'account_inactive' });
    return { state: 'failed', why: 'account_inactive' };
  }
  try {
    const accessToken = await tokens.freshAccessToken(account);
    const r = await adapter.reply({ account, post, accessToken, parentId: post.external_post_id, text: String(post.first_comment).trim(), opts: opts.adapter || {} });
    const w = await note('done', { external_id: r && r.external_id });
    if (w && w.claimLost) return { state: 'skipped', why: 'claim_changed' };   // 그 사이 오래된 점유로 정리됨 — 기록은 그쪽 그대로
    if (account.reply_ok !== true) await SocialAccount.update({ reply_ok: true }, { where: { id: account.id } });
    return { state: 'done' };
  } catch (e) {
    const why = scrub(`${e && e.step ? `${e.step}: ` : ''}${(e && e.message) || 'error'}`).slice(0, 250);
    const kind = retry.classify(e, { commitSteps: adapter.replyCommitSteps || [] });
    if (kind === 'retry' && read + 1 < MAX) {
      // 확정 앞 단계의 일시 실패 — 점유만 풀고 pending 그대로(다음 followUp 이 다시 점유)
      await SocialPost.update({ reply_claimed_at: null }, { where: { id: post.id, reply_state: 'pending', reply_claimed_at: claim } });
      return { state: 'pending', why };
    }
    if (kind === 'unknown') {
      await note('failed', { error: `reply_unknown: ${why}` });
      await notifyAdmins('[SNS] 링크 답글 결과 확인 안 됨', `${post.provider} 게시물 #${post.id} — 답글을 보내는 중 응답을 확인하지 못했습니다(${why.slice(0, 160)}). 채널에서 답글이 달렸는지 확인해 주세요.`);
      return { state: 'failed', why };
    }
    const msg = kind === 'retry' ? `retry_exhausted: ${why}` : why;
    await note('failed', { error: msg });
    if (kind === 'final' && isPermission(e)) {
      const was = account.reply_ok;
      await SocialAccount.update({ reply_ok: false }, { where: { id: account.id } });
      if (was !== false) await notifyAdmins('[SNS] 링크 답글을 달 수 없습니다', `${post.provider} ${account.display_name || account.external_id} — 답글 권한이 없습니다. ${PERM_HINT[post.provider] || '채널 앱에 답글 권한을 추가한 뒤'} 이 계정을 다시 연결해 주세요. 그 전까지 새 소재는 링크 없이 만듭니다.`);
    }
    return { state: 'failed', why: msg };
  } finally { signal({ post_id: post.id, article_id: post.article_id }); }
}

/** 오래 남은 점유 — 그 실행이 공급자에 닿았는지 모른다 → failed reply_unknown(자동 재발송 없음 · 사람이 확인 후 [다시 달기]) */
async function resolveStale(p, now) {
  const at = new Date(p.reply_claimed_at);
  if (now.getTime() - at.getTime() < STALE_MS) return { state: 'skipped', why: 'in_flight' };
  const r = await T.noteReply(p.id, 'failed', { error: 'reply_unknown: stale_claim', claim: at });
  if (r && r.claimLost) return { state: 'skipped', why: 'claim_changed' };
  await notifyAdmins('[SNS] 링크 답글 결과 확인 안 됨', `${p.provider} 게시물 #${p.id} — 답글을 보내던 중 처리가 멈췄습니다. 채널에서 답글이 달렸는지 확인해 주세요(자동으로 다시 달지 않습니다).`);
  return { state: 'failed', why: 'reply_unknown: stale_claim' };
}

/** tick 끝 — 남은 pending(프로세스가 죽었거나 일시 실패) 최대 20건 · 3번을 다 쓴 것은 failed */
async function followUp(now = new Date(), opts = {}) {
  const rows = await SocialPost.findAll({
    where: { status: 'sent', reply_state: 'pending', sent_at: { [Op.lte]: new Date(now.getTime() - FOLLOW_AFTER_MS) } },
    order: [['sent_at', 'ASC']], limit: 20,
  });
  const out = [];
  for (const p of rows) {
    // 보내는 중(점유)인 행은 건드리지 않는다 — 오래된 점유만 «결과 모름» 으로 정리 · 3번을 다 쓴 것은 run 이 점유한 뒤 failed
    try { out.push({ id: p.id, ...(p.reply_claimed_at ? await resolveStale(p, now) : await run(p, null, opts)) }); } catch (e) { out.push({ id: p.id, state: 'error', why: scrub(e.message) }); }
  }
  return { seen: rows.length, results: out };
}

module.exports = { run, followUp, MAX, STALE_MS };
