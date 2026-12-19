// AI 앱 연결의 «별도 동의» 권한(메일·답장 초안·답장 보내기·고객 대화방)을 **이미 있는 연결**에서 켜고 끄기 (2026-12-14).
//
//   왜: 동의 화면의 «메일 읽기 허용» 은 기본 꺼짐(설계 docs/AI_AGENT_M3_DESIGN.md §3.1 D1 — 유지)이라 놓치기 쉽고,
//       놓치면 «연결 끊고 다시 연결» 밖에 길이 없었다(Irene 12-14 신고: Claude·ChatGPT 메일 읽기가 매번 mail:read 없음).
//   Fable 설계 판정 FIX 6개(2026-12-14) — 이 파일이 ①②③⑥ 의 한 곳:
//     ① 서버가 계산한다 — 본문에서 scope 목록을 받지 않는다. «새 기능 켜기» 는 missingBundleScopes 결과만(묶음 변경 = 재연결 그대로).
//     ② 묶음 부분은 그대로 두고 opt-in 부분만 다시 계산한다. 의존은 양방향(메일 끄면 초안·보내기 같이 꺼짐).
//     ③ 검증기 한 벌 — 동의 화면(POST /oauth/consent)과 이 화면이 같은 validateOptIns 를 지난다.
//     ⑥ 재연결 때 이전 선택 미리 채우기 — previousOptIns.
//   행만 바꾸면 다음 호출부터 적용된다(principalFromGrantRow 가 매 호출 grant.scopes 를 읽는다 — 토큰의 scp 는 판정에 안 쓴다).
const cfg = require('./config');
const grants = require('./grants');

/** 사람 말 이름 ↔ scope — 화면·감사가 같은 표 */
const OPT_IN_KEYS = { mail: 'mail:read', mail_drafts: 'mail_drafts:write', mail_send: 'mail:send', mail_new_send: 'mail_new:send', chat_customer: 'chat_customer:write' };

/** scope 목록 → {mail, mail_drafts, mail_send, chat_customer} */
function optInsOf(scopes) {
  const sc = scopes || [];
  const out = {};
  for (const [k, s] of Object.entries(OPT_IN_KEYS)) out[k] = sc.includes(s);
  return out;
}

/**
 * 별도 동의 검증 한 벌 — 화면이 체크박스를 비활성으로 그리는 조건을 서버가 다시 본다(화면만 막으면 요청으로 우회된다).
 *   조용히 빼지 않고 거절해서 알린다(사람이 켠 줄 알고 넘어가지 않게).
 * @returns {Promise<{ok:true, optIn:object} | {ok:false, code:string, status:number}>}
 */
async function validateOptIns({ userId, businessId, hasWrite, mail, mail_drafts, mail_send, mail_new_send, chat_customer, mailAlreadyOn = false }) {
  let wantsMail = false;
  // 이미 켜진 메일을 그대로 두는 요청(초안·보내기 끄기 등)은 스위치·계정을 다시 보지 않는다 — 줄이는 요청이 막히면 안 된다(Fable 비차단 2).
  //   스위치가 꺼져 있어도 매 호출 메일 문(mailGate)이 따로 거절한다.
  if (mail === true && mailAlreadyOn) wantsMail = true;
  else if (mail === true) {
    const { Business } = require('../../models');
    const biz = await Business.findByPk(businessId, { attributes: ['id', 'permissions'] });
    if (!grants.workspaceMailAllowed(biz && biz.permissions)) return { ok: false, code: 'workspace_disabled_mail', status: 403 };
    if (!(await grants.mailAccountsFor(userId, businessId)).length) return { ok: false, code: 'no_mail_account', status: 400 };
    wantsMail = true;
  }
  if (mail_drafts === true && !wantsMail) return { ok: false, code: 'drafts_need_mail', status: 400 };
  if (mail_send === true && !(wantsMail && mail_drafts === true)) return { ok: false, code: 'send_needs_drafts', status: 400 };
  // 새 메일 보내기는 답장 보내기 위에만(2026-12-19 · docs/AGENT_MAIL_NEW_SEND_DESIGN.md B4)
  if (mail_new_send === true && mail_send !== true) return { ok: false, code: 'new_send_needs_send', status: 400 };
  if (chat_customer === true && !hasWrite) return { ok: false, code: 'customer_chat_needs_write', status: 400 };
  if (mail_send === true && !hasWrite) return { ok: false, code: 'mail_send_needs_write', status: 400 };
  return {
    ok: true,
    optIn: {
      mail: wantsMail, mail_drafts: wantsMail && mail_drafts === true,
      mail_send: wantsMail && mail_drafts === true && mail_send === true,
      mail_new_send: wantsMail && mail_drafts === true && mail_send === true && mail_new_send === true && hasWrite,
      chat_customer: hasWrite && chat_customer === true,
    },
  };
}

/**
 * 묶음 부분 그대로 + opt-in 부분만 새로(②). chat_customer 는 연결에 chat:write 가 있을 때만(옛 연결은 «새 기능 먼저»).
 */
function withOptIns(scopes, optIn) {
  const base = (scopes || []).filter((s) => !cfg.OPT_IN_SCOPES.includes(s));
  const out = [...base];
  if (optIn.mail) {
    out.push('mail:read');
    if (optIn.mail_drafts) {
      out.push('mail_drafts:write');
      if (optIn.mail_send && base.some((s) => cfg.WRITE_SCOPES.includes(s))) {
        out.push('mail:send');
        if (optIn.mail_new_send) out.push('mail_new:send');
      }
    }
  }
  if (optIn.chat_customer && base.includes('chat:write')) out.push('chat_customer:write');
  return out;
}

/**
 * 이미 있는 연결의 권한 바꾸기 — 한 트랜잭션·행 잠금(동시 해지·형제 정리와 겹쳐 끊긴 연결이 되살아나지 않게).
 *   body: { mail?, mail_drafts?, mail_send?, chat_customer? } (빠진 칸 = 지금 값 그대로) 또는 { add_new_abilities: true }.
 * @returns {Promise<{ok:true, grant, before:string[], after:string[]} | {ok:false, code, status}>}
 */
async function updateGrantPermissions(req, grantId, body) {
  const { AgentGrant } = require('../../models');
  const { sequelize } = require('../../config/database');   // ★ models 의 sequelize 는 undefined(auth 규칙)
  const b = body && typeof body === 'object' ? body : {};
  for (const k of [...Object.keys(OPT_IN_KEYS), 'add_new_abilities']) {
    if (b[k] !== undefined && typeof b[k] !== 'boolean') return { ok: false, code: 'invalid_input', status: 400 };
  }
  const id = Number(grantId);
  if (!Number.isInteger(id) || id <= 0) return { ok: false, code: 'not_found', status: 404 };   // Fable 비차단 1 — NaN 이 DB 오류 500 으로 가던 것
  const t = await sequelize.transaction();
  try {
    const g = await AgentGrant.findOne({ where: { id, user_id: req.user.id, revoked_at: null }, transaction: t, lock: t.LOCK.UPDATE });
    // 남의 것·끊긴 것·서버 열쇠는 «없음» 과 같은 답(있다는 것도 알리지 않는다)
    if (!g || g.provider === 'service') { await t.rollback(); return { ok: false, code: 'not_found', status: 404 }; }
    const can = await grants.canConnect(req.user.id, g.business_id);
    if (!can.ok) { await t.rollback(); return { ok: false, code: can.code, status: 403 }; }
    const before = [...(g.scopes || [])];
    let after;
    if (b.add_new_abilities === true) {
      // ① 서버가 계산 — 자기 묶음 안에서 나중에 생긴 것만(읽기만 연결이 쓰기로 넘어가지 않는다)
      const missing = grants.missingBundleScopes(before);
      after = [...before, ...missing.filter((s) => !before.includes(s))];
    } else {
      const cur = optInsOf(before);
      const want = { ...cur };
      for (const k of Object.keys(OPT_IN_KEYS)) if (typeof b[k] === 'boolean') want[k] = b[k];
      // 의존은 양방향 — 메일을 «끄면» 초안·보내기도, 초안을 «끄면» 보내기도 같이 꺼진다.
      //   단 끄는 요청일 때만 따라 끈다 — 메일 없이 초안을 «켜 달라» 는 요청은 조용히 빼지 않고 validateOptIns 가 거절한다.
      if (b.mail === false) { want.mail_drafts = false; want.mail_send = false; want.mail_new_send = false; }
      if (b.mail_drafts === false) { want.mail_send = false; want.mail_new_send = false; }
      if (b.mail_send === false) want.mail_new_send = false;
      const hasWrite = before.some((s) => cfg.WRITE_SCOPES.includes(s));
      if (want.chat_customer && !before.includes('chat:write')) {
        await t.rollback();
        return { ok: false, code: hasWrite ? 'needs_new_abilities' : 'customer_chat_needs_write', status: 400 };
      }
      const v = await validateOptIns({ userId: req.user.id, businessId: g.business_id, hasWrite, ...want, mailAlreadyOn: cur.mail });
      if (!v.ok) { await t.rollback(); return v; }
      after = withOptIns(before, v.optIn);
    }
    const same = before.length === after.length && before.every((s) => after.includes(s));
    if (!same) await g.update({ scopes: after }, { transaction: t });
    await t.commit();
    if (!same) {
      grants.auditGrantPerWorkspace(req, g, 'agent_grant.update', {
        provider: g.provider, client_id: g.client_id, old_scopes: before, scopes: after,
        via: b.add_new_abilities === true ? 'new_abilities' : 'opt_in',
      });
    }
    return { ok: true, grant: g, before, after };
  } catch (e) {
    try { await t.rollback(); } catch { /* 이미 끝남 */ }
    throw e;
  }
}

/**
 * 재연결 동의 화면에 미리 채울 값(⑥) — 같은 사람 × 같은 앱(provider) × 그 워크스페이스의 가장 최근 연결(끊긴 것 포함)의 선택.
 *   없으면 null(= 기본 꺼짐, D1 유지). 메일 스위치·계정 검증은 제출 때 validateOptIns 가 다시 한다.
 */
async function previousOptIns(userId, provider, businessIds) {
  if (!provider || !businessIds.length) return new Map();
  const { AgentGrant } = require('../../models');
  const rows = await AgentGrant.findAll({
    where: { user_id: userId, provider, business_id: businessIds },
    attributes: ['id', 'business_id', 'scopes'], order: [['id', 'DESC']],
  });
  const out = new Map();
  // ★ 새 메일 보내기는 미리 채우지 않는다 — 가장 위험한 권한은 매번 사람이 직접 켠다(2026-12-19 Fable B4)
  for (const r of rows) if (!out.has(Number(r.business_id))) out.set(Number(r.business_id), { ...optInsOf(r.scopes), mail_new_send: false });
  return out;
}

const ENABLE_PAGE = () => `${cfg.APP_URL}/profile/integrations?focus=ai`;
const BOX_EN = {
  'mail:read': '"Allow reading email"', 'mail_drafts:write': '"Allow reply drafts"',
  'mail:send': '"Send mail replies"', 'mail_new:send': '"Send new mail"', 'chat_customer:write': '"Post to client chat rooms"',
};

/**
 * 별도 동의가 없어 거절할 때 AI 에게 줄 안내(⑤) — «다시 연결» 이 아니라 PlanQ 프로필에서 켜기.
 *   다른 워크스페이스(mail_default_workspace_only)·워크스페이스 스위치 꺼짐·메일 계정 없음은 각자 자리에서 따로 말한다(여기 오지 않는다).
 *   고객 대화방은 연결에 chat:write 가 없으면 «새 기능 켜기» 가 먼저다.
 */
function optInAdvice(p, missingOptIns) {
  const scopes = (p && p.scopes) || [];
  const needsNew = missingOptIns.includes('chat_customer:write') && !scopes.includes('chat:write');
  const boxes = missingOptIns.map((s) => BOX_EN[s] || s).join(', ');
  return {
    enable_page: ENABLE_PAGE(),
    hint: `This needs a separate permission this connection does not have (${boxes}). Nothing was done. `
      + 'The user can turn it on WITHOUT reconnecting: in PlanQ open enable_page (Profile → Connected AI apps), find this connection, '
      + (needsNew ? 'press "Turn on new abilities" first, then ' : '')
      + `press "Change permissions" and tick ${boxes}. It works from the next request — ask again in a new conversation. `
      + 'Tell the user this in their language, with the link.',
  };
}

module.exports = { ENABLE_PAGE, optInAdvice, OPT_IN_KEYS, optInsOf, validateOptIns, withOptIns, updateGrantPermissions, previousOptIns };
