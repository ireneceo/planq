// 메일함(email_accounts) 응답 모양 — routes/email_accounts.js 에서 옮겼다(동작 그대로 · 2026-12-11 라우트 500줄 래칫).
//   명시 나열(화이트리스트)이다 — 새 칸을 화면에 보내려면 여기에 적는다. 비밀번호·암호화 칸은 싣지 않는다.
const { accountHealth } = require('./emailAccountHealth');
const { settingsView: autoAckView } = require('./mailAutoAck');

// 응답 시 비밀번호 hash 제외 (frontend 노출 X)
// 메일함별 «할 수 있는 것» — 응답 can 의 정본. 라우트 게이트(canManageAccount·isAdmin)와 같은 값을 항목별로 풀어 준다.
//   화면(EmailAccountSettings)은 isAdmin 으로 따로 판정하지 않고 이것만 읽는다 — 따로 판정하면 «눌러 보니 403» 이 된다(2026-12-21 Irene 신고).
//   steward = 공용 메일함 담당(services/mailAccountSteward.isSteward) — 표시 이름·서명·폴더·기본 알림·자동 추출·테스트·동기화 · 자동 접수 확인은 끄기만(2026-12-21 결정 A·B).
function accountCan(acc, { manage, admin, userId, steward = false }) {
  const shared = acc.owner_user_id == null;
  const tend = manage || steward;
  return {
    edit: manage, credentials: manage, display_name: tend, test: tend, sync: tend, deactivate: manage,
    signature: tend, aliases: manage, folders: tend, notify_default: tend, auto_extract: tend,
    auto_ack: manage, auto_ack_off: tend,
    viewers: shared && admin, responsible: shared && admin, set_default: shared && admin,
    change_scope: admin && (shared || Number(acc.owner_user_id) === Number(userId)),
  };
}

function serializeAccount(acc, { manage = false, sent24h = 0, can = null } = {}) {
  const j = acc.toJSON ? acc.toJSON() : acc;
  return {
    // 이 사람이 이 메일함에서 할 수 있는 것 — 화면은 이 값만 읽고 조작부를 그린다(서버·화면 판정 한 벌 · 2026-12-21 Fable 판정)
    ...(can ? { can } : {}),
    id: j.id,
    business_id: j.business_id,
    email: j.email,
    display_name: j.display_name,
    signature_html: j.signature_html || null,
    signature_html_en: j.signature_html_en || null,
    signature_enabled: j.signature_enabled !== false,
    imap_host: j.imap_host,
    imap_port: j.imap_port,
    imap_username: j.imap_username,
    imap_tls: j.imap_tls,
    imap_folder: j.imap_folder,
    imap_last_uid: j.imap_last_uid,
    smtp_host: j.smtp_host,
    smtp_port: j.smtp_port,
    smtp_username: j.smtp_username,
    smtp_tls: j.smtp_tls,
    is_active: j.is_active,
    is_default: j.is_default,
    notify_scope: j.notify_scope || 'recommended',   // #207 알림 범위
    // #235 — 업무 자동추출 범위. 화면이 현재 설정을 그리려면 여기 실려야 한다
    //   (명시 나열이라 안 적으면 목록엔 없고 화면은 매번 기본값으로 보인다).
    auto_extract_scope: j.auto_extract_scope || 'off',
    connect_route: j.connect_route || null,   // relay = 한국 중계로 연결(해외 IP 를 막는 메일 서버) — 화면 «한국 경유» 표시
    owner_user_id: j.owner_user_id ?? null,
    // 회사 공용 메일함 책임자 — 이름은 화면이 멤버 목록으로 매핑한다(원천을 둘로 만들지 않는다)
    responsible_user_id: j.responsible_user_id ?? null,
    // 공용 메일함 «볼 수 있는 사람» — 'all' 모든 멤버 · 'list' 고른 사람만 (명단은 GET …/viewers · services/mailViewers)
    viewer_mode: j.owner_user_id != null ? null : (j.viewer_mode || 'all'),
    is_personal: j.owner_user_id != null,
    scope: j.owner_user_id != null ? 'personal' : 'team',
    last_sync_at: j.last_sync_at,
    last_sync_error: j.last_sync_error,
    fail_count: j.fail_count,
    auth_type: j.auth_type,
    ...accountHealth(j),   // 재인증 필요 판정 = 서버 단일 원천 (services/emailAccountHealth.js)
    // 비밀번호는 응답 X — 보유 여부만 boolean
    // 암호화 칸은 전역 toJSON 이 내린다 — 보유 여부는 원본 행에서 읽는다(models/index.js).
    has_imap_password: !!(acc.imap_password_encrypted ?? j.imap_password_encrypted),
    has_smtp_password: !!(acc.smtp_password_encrypted ?? j.smtp_password_encrypted),
    created_at: j.created_at,
    updated_at: j.updated_at,
    auto_ack: autoAckView(j, { manage, sent24h }),
  };
}

module.exports = { serializeAccount, accountCan };
