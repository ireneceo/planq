// 고객 안내 메일의 모양 — 미리보기와 실제 발송이 **같은 함수**(renderNotice)를 쓴다. 설계 docs/CLIENT_NOTICE_MAIL_DESIGN.md §4~§6
//   본문은 글자만(escapeHtml). 껍데기·푸터는 다른 고객 메일과 같은 emailWrap.
const { workspaceSender } = require('./workspaceSender');
const { appUrl } = require('../utils/appUrl');
const { parseButtonUrl, guestTokenOf } = require('./clientNoticeUrl');

const TEXT = {
  ko: {
    post: (ws) => `${ws} 문서`, project: (ws) => `${ws} 프로젝트 · 로그인해서 열기`, url: (h) => `연결: ${h}`,
    stop: (ws, a) => `${ws}의 안내 메일을 더 받지 않으려면 ${a}를 눌러 주세요.`, here: '여기',
  },
  en: {
    post: (ws) => `${ws} document`, project: (ws) => `${ws} project · sign in to open`, url: (h) => `Opens: ${h}`,
    stop: (ws, a) => `To stop receiving notices from ${ws}, click ${a}.`, here: 'here',
  },
};

/**
 * 버튼이 지금 열리는 주소 — 저장하지 않고 보낼 때마다 다시 만든다. 닫혔으면 null.
 * @returns {Promise<{href:string, host?:string}|null>}
 */
async function resolveHref(button, businessId) {
  if (button.kind === 'post') {
    const { Post } = require('../models');
    const { shareOpenReason } = require('./shareOpenable');
    const post = await Post.findOne({ where: { id: button.ref_id, business_id: businessId } });
    if (!post || shareOpenReason('post', post) !== null) return null;
    return { href: `${appUrl()}/public/posts/${post.share_token}` };
  }
  if (button.kind === 'project') {
    const { Project } = require('../models');
    const p = await Project.findOne({ where: { id: button.ref_id, business_id: businessId }, attributes: ['id', 'status'] });
    return p && p.status !== 'closed' ? { href: `${appUrl()}/projects/p/${p.id}` } : null;
  }
  const u = parseButtonUrl(button.url);
  if (!u) return null;
  const token = guestTokenOf(u);
  if (token) {
    const { link } = (await require('./guest_link').resolveGuestToken(token)) || {};
    if (!link || Number(link.business_id) !== Number(businessId)) return null;
  }
  return { href: u.href, host: u.hostname };
}

/** @param {{subject,body,lang,buttons:Array<{kind,label,href,host}>}} notice — buttons 는 resolveHref 까지 끝난 것 */
function renderNotice({ notice, business, stopUrl }) {
  const { emailWrap, escapeHtml, ctaButton } = require('./emailService');
  const T = TEXT[notice.lang === 'en' ? 'en' : 'ko'];
  const s = workspaceSender(business);
  const ws = s.workspaceName;
  const buttons = notice.buttons.map((b) => {
    const shows = b.kind === 'url' ? T.url(b.host) : T[b.kind](ws);
    return `<div style="margin-top:16px;text-align:center;">${ctaButton(b.href, b.label)}
      <div style="margin-top:6px;font-size:11px;color:#64748B;word-break:break-all;">${escapeHtml(shows)}</div></div>`;
  }).join('');
  const body = `
    <div style="font-size:18px;font-weight:700;color:#0F172A;line-height:1.4;">${escapeHtml(notice.subject)}</div>
    <div style="margin-top:14px;font-size:14px;color:#334155;line-height:1.7;white-space:pre-wrap;">${escapeHtml(notice.body)}</div>
    ${buttons ? `<div style="margin-top:22px;">${buttons}</div>` : ''}
    <div style="margin-top:26px;padding-top:14px;border-top:1px dashed #E2E8F0;font-size:11px;color:#94A3B8;line-height:1.6;text-align:center;">
      ${T.stop(escapeHtml(ws), `<a href="${escapeHtml(stopUrl)}" target="_blank" style="color:#64748B;text-decoration:underline;">${T.here}</a>`)}
    </div>`;
  return emailWrap({
    title: notice.subject, body, lang: notice.lang, preheader: String(notice.body).replace(/\s+/g, ' ').slice(0, 140),
    footerOptions: { workspaceName: ws, workspaceContact: s.replyTo || null },
  });
}

module.exports = { resolveHref, renderNotice, TEXT };
