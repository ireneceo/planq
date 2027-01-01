// services/oauthLink.js — 구글·애플 계정을 기존 계정에 붙이는 저장 한 곳. 두 번째 확인을 통과한 뒤에만 불린다
//   (services/loginSession 이 then 으로 받아 부른다 — 2단계를 켠 사람의 비밀번호·메일함만 가진 사람이 새 로그인 열쇠를 붙이지 못하게).
'use strict';

async function apply(req, user, then) {
  const { OauthConnection } = require('../models');
  // 이미 연결된 계정으로 들어왔다 — «마지막 사용» 과 빈 칸 채우기도 로그인이 열릴 때만
  if (then && then.kind === 'oauth_seen') {
    await OauthConnection.update({ last_used_at: new Date() }, { where: { id: then.conn_id, user_id: user.id } });
    const patch = { ...(!user.avatar_url && then.picture ? { avatar_url: then.picture } : {}), ...(!user.email_verified_at ? { email_verified_at: new Date() } : {}) };
    if (Object.keys(patch).length) await user.update(patch);
    return;
  }
  if (!then || then.kind !== 'oauth_link') return;
  const provider = then.provider === 'apple' ? 'apple' : 'google';
  const vals = { subject: then.subject, email: then.email, display_name: then.display_name, picture: then.picture, last_used_at: new Date() };
  // 이미 다른 sub 가 user_id+provider 에 있으면 교체
  const existing = await OauthConnection.findOne({ where: { user_id: user.id, provider } });
  const prevEmail = existing ? existing.email : null;
  if (existing) await existing.update(vals);
  else await OauthConnection.create({ user_id: user.id, provider, ...vals, connected_at: new Date() });
  // 감사 — 로그인 수단(신원)이 계정에 붙었다. 로그인 행은 loginSession 이 따로 남긴다.
  require('./auditService').logAudit(req, { action: 'oauth_connection.connect', targetType: 'User', targetId: user.id, userId: user.id, businessId: null,
    oldValue: existing ? { provider, email: prevEmail } : null, newValue: { provider, email: then.email, replaced: !!existing } });
  require('./securityNotice').changedLater(req, user, { change: 'oauth_connected' });
}

module.exports = { apply };
