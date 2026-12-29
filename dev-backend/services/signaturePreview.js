// 서명 요청 창의 «미리보기» — 보내기 전에 받는 사람이 볼 문서·서명 뒤 모습·메일을 그대로 보여 준다 (2026-12-29)
//
// Irene: *"다 미리보기가 있어서 문서가 어떻게 보내지는지 알아야지 서명요청 보내기를 바로 누르지"*
//   그림은 실제와 **같은 함수**로 만든다 — 문서는 services/signedDocument.injectSignatures(받는 화면·PDF 와 한 벌),
//   메일은 emailService.buildSignatureRequestEmail(실제 발송과 한 벌). 여기서 따로 그리면 미리보기가 거짓말을 한다.
// 읽기만 한다 — 요청 행·감사·메일·조회 표시를 만들지 않는다.
const { Op } = require('sequelize');

// 서명 뒤 모습에 넣는 예시 서명(회색 흘림). 실제 서명이 아니다 — 화면이 «예시» 라고 적는다.
const SAMPLE_SIGN = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAQQAAABUBAMAAACW31R6AAAAMFBMVEVMaXHL1OBjdIpjc4tjc4tkc4tjdIpjc4tmdIpjc4pjdIpjdIpjc4tjcoxkc4tkdIvb9/45AAAAD3RSTlMAwPZkJjmn5gd60ZK7E06+tXYgAAAACXBIWXMAAAsTAAALEwEAmpwYAAAE+UlEQVRo3u1Ya4sbVRg+kGQ72WyC/QeCFxAtswgVl9JmKS61CruLCiJasxTFVqv54Cp+qCQIVXYVLOoHQeuW4h11FgoVUcl+UCytkmDBggguSxEUNDDbZkw25vGcM3Mu02STmRhNhXk+ZPZy5pz38rzP+54QEiFChAgRIkSI8D/E9O/DtuA34PHhWvATgEZlmBbEC7ipjLkQbxx5dXawJuzBRiWGi8FfWDDRLA7SgnTBXiUkvxH4hUSBJm5ukCb8iOvoZ84J/MLNaJwKE7TeKNsssVswGXB9Es44ya/3d5hx93inHVvsMYbVgLuU8DYh2Vo/BhzZYaGD7XfhKHukMB40CDVKxVwzfOH9+qhJSdRugmE1iu7Oy8F2yuIAo04jXPynd5xh5wPvtnuawrX8meEcN6Z6KVTC5PU4E9yE9PTEFwV+PJyD+zosyHkJyGCFkHMn4BzrvuF5fMwe1UCJMKYmTn3jek/PP7u9s5iUvb2YCQtstdO9MsoOj1NvOhrTb5wRpwOHP7uwmZjFvDyQBFYSFvBhQfxhMzJe4s+lHkoWv+WEON356OCu27vG9ag0gUrOTpIpdA2xVz89dMH4xU2+ffixt+7pJeUlpygScRb2rfwQn0DsPfSar348Awvd1DGxn8f+5IUg3TdutmRGwCSHlciKtuAH6sq4ngc3TWlcvfmmmfJm3O8EdV4SXHKoVfhL240FtKV+3+3lIeOz8zK3qAUfBG/muzGrTPC0ybqk61BtV1mTAPFzyjNlemJ7Gw9KsB8OoVp5yb0RCI6X6lq9OLOUsbJMM1490KbGTI9/SmP05GVb3gH7yzCyDelxVQq0Vm9rTIdGVPdYFItmbJq0RJnT/oC/yk18FUa6R2RK46b0ValOvMAmyqSoW2qdXVFr0nnK+s8fgV8hlnBNqO4xI6mwCIj6rUoTxvCsr4HFTZGj8jqbXPAET/2sj9+NyVAmlJpqCJBTk4rCEt9dRWERxz3KmRfZ2P2QG0lthjPy+C7c1ChVIQNIa7IbfqcVF0r2pFh+nA6Q75C2In7eq+zASAqvKOtNmVJJx0W8r9jP66Muw728ho1iWxGnraBTh8ALyj+nLEVfFqXnNGe/2x/m5Iv3wRE6XlLt4l7UQ45SWdEgEmgpX0QHynj7ZZt6fbiMdUqumvt1ZMEn5oFg1WXIT+NPqYAtv9PiiD2Yl6faaMoWJEwktNk/FdKCBLaJXewpSQuSb/md9qKSKNii+gxTF6QZj6TxvGZXYGHyuGMU6klVWt6R0mnPpDV+4xFdVSP+GE5zC/aHTwP5XlA9iWfGlAq7FaGcdhPxImsXHkahN8oEmvQ/ey1PJ8KxsaEq4znIGOY4SV+RTvNc0649r428vq8CluB8y8a0r8Pfbax1VRnVhlaqVA0fUE7/jNfJOQu1inafmvfJC59SQ3XoNjbSysjrHbr2x5tQ/S4J+z2we6QSVds/kdxJB5und/ZxwZNsjGNb2tRmQd6Db5B8M9jv+gyQaruUxR/cR/qBxsa5mKpJJvTA9Vq/i1loHvONWstkMJBsHMXqqO9Se/+hk74CT99W7HALHYQJIpwv28WqE3zXmD7P/jPEhOO5BtWm4O+d7zI994tqLcXHo4DI2ZP/gglZhJDWlz4Z/PeOORs1MlxsgTseDfXb1xuLZNg2VEiECBEiCGzdetV/+HGlmhAhQoQIEa4k/A2WTKfj0SGlbQAAAABJRU5ErkJggg==';
const OPEN = ['pending', 'sent', 'viewed'];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DRAFT_ID_BASE = 1e12;   // 아직 없는 행 — 이미 있는 행 뒤에 온다(명단 번호는 id 순)

/** 화면이 보낸 서명자 → 요청 행 모양. 저장(routes/signatures POST)이 정하는 이름·이메일 규칙과 같다. 덜 채운 줄도 그대로 받는다. */
async function draftRows({ post, signers, requiredFor, userId }) {
  const { User } = require('../models');
  const { assertMember } = require('./signatureCore');
  const rows = [];
  for (const [i, s] of signers.entries()) {
    const party = s && s.party === 'us' ? 'us' : 'them';
    const slot = Number(s && s.slot) > 0 ? Number(s.slot) : null;
    let email = String((s && s.email) || '').trim().toLowerCase().slice(0, 255);
    let name = s && s.name ? String(s.name).slice(0, 100) : null;
    if (party === 'us') {
      // 우리 멤버만 — 아무 번호나 넣어 남의 이름·이메일을 알아내지 못하게
      const uid = Number(s.user_id) || userId;
      const u = (await assertMember(uid, post.business_id, false)) ? await User.findByPk(uid, { attributes: ['email', 'name'] }) : null;
      email = u ? String(u.email).toLowerCase() : '';
      name = u ? (name || u.name || null) : null;
    }
    rows.push({ id: DRAFT_ID_BASE + i, kind: 'sign', slot, party, signer_email: email, signer_name: name, status: 'sent', required_items: requiredFor(slot) });
  }
  return rows;
}

/** 이미 있는 회차의 행 — 받는 화면도 이것들을 같이 그린다. 거절·만료만 남은 회차는 보낼 때 닫히므로(autoSupersedeStale) 뺀다. */
async function liveRows(post) {
  const { SignatureRequest } = require('../models');
  const { isExpiredNow } = require('./signatureCore');
  const rows = await SignatureRequest.findAll({
    where: { ...require('./signedDocument').signRoundWhere('post', post.id), status: { [Op.notIn]: ['canceled', 'superseded'] } }, order: [['id', 'ASC']],
  });
  return rows.some((r) => r.status === 'signed' || (OPEN.includes(r.status) && !isExpiredNow(r))) ? rows : [];
}

/**
 * @param {object} p  post · req · signers · viewer(signers 의 순번 — 누구 화면인가) · kind · note · expiresInDays
 * @returns {{ title, html, html_signed: string|null, viewer_slot: number|null, mail: object|null }}
 */
async function buildSignaturePreview({ post, req, signers, viewer, kind, note, expiresInDays }) {
  const sd = require('./signedDocument');
  const tpl = require('./pdfTemplates');
  const plan = await require('./signatureItems').planRequiredItems({
    kind, contentSnapshot: post.content_json, signers, userId: req.user.id, businessId: post.business_id,
  });
  const drafts = await draftRows({ post, signers, requiredFor: plan.ok ? plan.requiredFor : () => null, userId: req.user.id });
  const me = drafts[viewer] || null;
  const body = tpl.browserAssetHtml(tpl.richBodyToHtml(post.content_json, post.content_html, post.content_text));
  const labels = sd.labelsFor(req);
  let html = body;
  let signedHtml = null;
  if (kind === 'sign') {
    const mails = new Set(drafts.map((r) => r.signer_email).filter(Boolean));
    // 같은 사람에게 다시 보내면 그 행이 갱신된다(새 행이 아니다) — 열린 옛 행은 이번 것으로 갈음
    const live = (await liveRows(post)).filter((r) => !(OPEN.includes(r.status) && mails.has(String(r.signer_email).toLowerCase())));
    // 이메일을 아직 안 넣은 줄은 그리지 않는다 — 빈 사람이 문서에 나오지 않게(칸은 «서명 전» 으로 보인다)
    const shown = drafts.filter((r) => r.signer_email);
    const opts = { rosterViewer: me && me.signer_email ? me.id : null };
    html = sd.injectSignatures(body, [...live, ...shown], labels, opts);
    // 서명 뒤 — 아직 안 정한 사람도 서명한 것으로 그린다(1단계에서 «어떻게 나오나» 를 보려는 자리)
    const now = new Date();
    const signed = drafts.map((r) => ({
      ...r, status: 'signed', signed_at: now, signature_image_b64: SAMPLE_SIGN,
      item_images: Array.from({ length: Math.max(1, Number(r.required_items && r.required_items.sign) || 1) }, () => ({ b64: SAMPLE_SIGN })),
    }));
    signedHtml = sd.injectSignatures(body, [...live, ...signed], labels);
  }
  return { title: post.title || '', html, html_signed: signedHtml, viewer_slot: me ? me.slot : null, mail: await mailPreview({ post, req, me, kind, note, expiresInDays }) };
}

/** 받는 쪽에게 나갈 메일 — 우리 쪽(앱 안 서명)은 메일이 없다 */
async function mailPreview({ post, req, me, kind, note, expiresInDays }) {
  if (!me || me.party !== 'them' || !EMAIL_RE.test(me.signer_email)) return null;
  const mailer = require('./emailService');
  const sender = await require('./displayName').getMemberDisplayNameByUser(post.business_id, req.user.id);
  const ws = await require('./workspaceSender').loadWorkspaceSender(post.business_id);
  const m = await mailer.buildSignatureRequestEmail({
    to: me.signer_email, docTitle: post.title, senderName: (sender && sender.name) || '', ...ws,
    signerName: me.signer_name, message: note,
    signUrl: `${require('../utils/appUrl').appUrl()}/sign/…`,   // 진짜 링크는 보낼 때 만들어진다
    expiresAt: new Date(Date.now() + expiresInDays * 86400 * 1000), businessId: post.business_id,
  });
  return { to: me.signer_email, from_name: ws.fromName || null, subject: m.subject,
    html: m.html.replaceAll(`cid:${mailer.LOGO_CID}`, '/email-logo.png') };   // 메일 첨부 로고는 브라우저가 못 연다 — 같은 그림 파일로
}

module.exports = { buildSignaturePreview };
