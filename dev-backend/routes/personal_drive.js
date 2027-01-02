// routes/personal_drive.js — Google Drive 파일 고르기: 목록 + 가져오기
//
// 두 축이 있고 **섞이면 안 된다** (Irene 2026-09-07):
//   *"나는 팀 드라이브 중심으로 계속 요구한거고 … 개인 구글드라이브는 개인 것만이니까"*
//
//   scope=workspace (기본) — 워크스페이스가 연결한 **팀/공용 Drive**(`BusinessCloudToken`).
//       프로젝트·업무·문서·메일 첨부는 전부 이쪽이다. memory `project_gdrive_policy` 옵션 B 정합:
//       "워크스페이스 공용 파일만 Drive, 개인 파일은 PlanQ 자체".
//   scope=personal — 개인이 연결한 **본인 Drive**(`ExternalConnection` owner_scope='user').
//       개인 보관함처럼 **개인 자리에서만** 쓴다. 공용 첨부에 개인 Drive 를 붙이면
//       멤버 사적 파일이 워크스페이스로 새는 그 사고다(같은 memory 가 경계한 것).
//
// ★ drive.file scope — 앱이 만들었거나 사용자가 앱으로 연 파일만 보인다.
//   전체 열람(drive.readonly)은 제한 권한·유료 심사라 채택 안 함(Irene 결정 2026-06-01).
const express = require('express');
const router = express.Router();
const { BusinessMember, ExternalConnection, BusinessCloudToken, Business, FileFolder } = require('../models');
const { authenticateToken } = require('../middleware/auth');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { perUserDaily } = require('../middleware/costGuard');
const personalOauth = require('../services/personalOauth');
const gdrive = require('../services/gdrive');
const { importDriveFile } = require('../services/driveImport');
const { logAudit } = require('../services/auditService');
const driveImportList = require('../services/driveImportList');
const drivePick = require('../services/drivePick');
const { companyDriveAccess } = require('../services/driveAccess');
const { cookieSecure } = require('../services/authTokens');

// external_connections 의 같은 이름 헬퍼와 **같은 술어**여야 한다.
//   (여기서 느슨해지면 목록은 막히는데 가져오기는 열리는 식으로 갈라진다.)
async function assertBusinessMember(req, bizId) {
  if (req.user.platform_role === 'platform_admin') return true;
  const bm = await BusinessMember.findOne({ where: { user_id: req.user.id, business_id: bizId, removed_at: null } });
  return !!bm;
}

/**
 * 끊긴 연결인가 — 끊겼으면 그 오류, 아니면 null. 만료된 토큰이면 여기서 새로 받는다(살아 있으면 구글을 안 부른다).
 * ★ 2026-12-26: 구글이 거절한 연결(invalid_grant)을 «ok» 로 넘겨 화면이 «잠시 후 다시» 라고 했다 — 다시 해도 영영 안 된다.
 */
async function connectionDead(auth) {
  try { await auth.getAccessToken(); return null; } catch (e) { return gdrive.isAuthDead(e) ? e : null; }
}

/**
 * 요청의 scope 로 Drive 클라이언트를 만든다. 목록과 가져오기가 **같은 함수**를 부른다 —
 * 두 곳이 갈라지면 "목록엔 보이는데 가져오면 없다" 가 된다.
 * @param opts.needFull 회사 Drive 전체를 여는 일(고르기 토큰)이면 true — 일반 팀원은 403. 구글을 부르기 전에 막는다.
 * @returns {{ ok:true, drive, auth, scope, label, access } | { ok:false, code, status }}
 *
 * ★ `auth` 도 같이 돌려준다 — Picker 토큰 라우트가 **이 함수를 그대로** 부르게 하기 위해서다.
 *   토큰 발급이 자기만의 연결 판정을 갖게 두면 "목록은 막히는데 Picker 는 열린다" 가 된다.
 */
async function resolveDrive(req, bizId, scope, { needFull = false } = {}) {
  if (scope === 'personal') {
    const conn = await ExternalConnection.findOne({
      where: {
        owner_scope: 'user', user_id: req.user.id, business_id: bizId,
        provider: 'google_drive', is_active: true,
      },
    });
    if (!conn) return { ok: false, code: 'personal_drive_not_connected', status: 400 };
    const auth = await personalOauth.getAuthedClient(conn);
    if (await connectionDead(auth)) return { ok: false, code: 'personal_drive_reconnect', status: 400 };
    return {
      ok: true, scope: 'personal', label: conn.account_email || null, auth,
      drive: require('googleapis').google.drive({ version: 'v3', auth }),
    };
  }

  // workspace — 워크스페이스가 연결한 팀/공용 Drive
  const token = await BusinessCloudToken.findOne({ where: { business_id: bizId, provider: 'gdrive' } });
  if (!token) return { ok: false, code: 'workspace_drive_not_connected', status: 400 };
  const access = await companyDriveAccess(req.user.id, bizId, token);
  if (needFull && !access.full) return { ok: false, code: 'company_drive_browse_forbidden', status: 403 };
  const auth = await gdrive.getAuthClient(token);
  const dead = await connectionDead(auth);
  if (dead) {
    await gdrive.recordTokenError(token, dead);   // 설정 화면의 «다시 연결» 배지와 같은 근거
    return { ok: false, code: 'workspace_drive_reconnect', status: 400 };
  }
  const drive = require('googleapis').google.drive({ version: 'v3', auth });
  // ★ 루트 폴더를 보장한다 — 저장된 id 가 낡으면 그 아래 전부 404 가 나고
  //   화면에는 "연동이 끊겼다" 로 보인다(2026-09-07 실사례: 폴더는 멀쩡했고 id 만 옛것이었다).
  try {
    const biz = await Business.findByPk(bizId, { attributes: ['name'] });
    await gdrive.ensureRootFolder(drive, token, biz && biz.name);
  } catch (e) {
    console.warn('[drive] 루트 폴더 보장 실패:', e.message);
  }
  return { ok: true, scope: 'workspace', label: token.account_email || null, drive, token, auth, access };
}

function parseScope(v) {
  return String(v || '').toLowerCase() === 'personal' ? 'personal' : 'workspace';
}

// ─── 목록 ───────────────────────────────────────────────
// GET /api/drive/files?business_id=&scope=workspace|personal&q=&page_token=
// GET /api/me/drive/files  (별칭 — 개인 고정. 개인 보관함 화면이 쓰던 경로를 그대로 둔다)
async function listHandler(req, res, next, forcedScope) {
  try {
    const bizId = parseInt(req.query.business_id, 10);
    if (!bizId) return errorResponse(res, 'business_id_required', 400);
    if (!(await assertBusinessMember(req, bizId))) return errorResponse(res, 'no_business_access', 403);

    const scope = forcedScope || parseScope(req.query.scope);
    const r = await resolveDrive(req, bizId, scope);
    // 연결이 없는 것은 오류가 아니다 — 화면이 "연결해 주세요" 를 말할 수 있게 200 으로 알린다.
    if (!r.ok) return successResponse(res, { connected: false, scope, reason: r.code, files: [], next_page_token: null });

    try {
      const opts = { q: req.query.q, pageToken: req.query.page_token };
      // 회사 Drive 는 PlanQ 가 올린 사본을 뺀다(services/driveImportList) — 개인 Drive 는 종전대로.
      const out = scope === 'workspace'
        ? await driveImportList.listImportable(r.drive, r.token, { ...opts, usable: r.access.full ? null : r.access.usable })
        : await gdrive.listDriveFiles(r.drive, opts);
      // can_browse — 화면이 «Drive 전체에서 고르기» 를 낼지, 내 구글 계정으로 새 창에서 고르기를 낼지 가른다.
      return successResponse(res, { connected: true, scope, account_email: r.label, can_browse: !r.access || r.access.full, ...out });
    } catch (e) {
      console.error(`[drive/files] ${scope} fetch failed biz=${bizId}`, e.message);
      // 토큰 기한은 남았는데 사용자가 구글에서 연결을 끊은 경우 — 부를 때에야 안다
      if (gdrive.isAuthDead(e)) return successResponse(res, { connected: false, scope, reason: `${scope}_drive_reconnect`, files: [], next_page_token: null });
      return errorResponse(res, `drive_fetch_failed: ${e.message}`, 502);
    }
  } catch (err) { next(err); }
}

router.get('/drive/files', authenticateToken, (req, res, next) => listHandler(req, res, next, null));
router.get('/me/drive/files', authenticateToken, (req, res, next) => listHandler(req, res, next, 'personal'));

// ─── 가져오기 ───────────────────────────────────────────
// POST /api/drive/import  { business_id, file_id, scope?, project_id?, folder_id? }
//
// 목록만 있고 **가져오는 문이 없어서** 원본을 새 탭에서 여는 것이 전부였다(Irene: 노션처럼).
// 바이트를 우리가 쥐어야 미리보기·공유·보존이 된다 — Drive 링크(external_url)는
// **연결한 구글 계정 본인에게만** 열리기 때문이다(2026-09-03 공유 링크 사고와 같은 구조).
//
// ★ 외부 API 를 부르고 저장공간을 쓰는 라우트다 — per-user rate-limit 필수(운영 안정성 규칙 1).
async function importHandler(req, res, next, forcedScope) {
  try {
    const bizId = parseInt(req.body.business_id, 10);
    const fileId = String(req.body.file_id || '').trim();
    if (!bizId) return errorResponse(res, 'business_id_required', 400);
    if (!fileId) return errorResponse(res, 'file_id_required', 400);
    if (!(await assertBusinessMember(req, bizId))) return errorResponse(res, 'no_business_access', 403);

    const scope = forcedScope || parseScope(req.body.scope);
    let projectId = req.body.project_id ? Number(req.body.project_id) : null;
    const folderId = req.body.folder_id ? Number(req.body.folder_id) : null;
    // ★ 2026-10-29 Q file·프로젝트>파일 «Google Drive 에서 가져오기» — **업로드와 같은 자리·같은 범위**.
    //   폴더가 곧 소속이다(routes/files.js 업로드 결정 5-a 와 같은 규칙): 프로젝트 폴더를 주면 그 프로젝트 파일(L2).
    //   `vlevel:'L1'` = «내 파일» 자리(나만 보기). **좁히기만** 받는다 — 다른 값은 무시하고, 프로젝트와는 같이 못 쓴다.
    //   안 그러면 같은 «내 파일» 에 올린 것은 나만, 가져온 것은 워크스페이스 전체(L3)가 된다.
    if (!projectId && folderId) {
      const f = await FileFolder.findOne({ where: { id: folderId, business_id: bizId }, attributes: ['id', 'project_id'] });
      if (f && f.project_id) projectId = Number(f.project_id);
    }
    const wantPrivate = req.body.vlevel === 'L1';
    if (wantPrivate && projectId) return errorResponse(res, 'private_cannot_target_project', 400);

    // 개인 Drive 에서 가져온 것을 **프로젝트로** 넣지 않는다 — 개인 것은 개인 자리에만 둔다
    //   (memory project_gdrive_policy: 멤버 사적 파일이 워크스페이스에 섞이는 것을 막는 것이 정책의 이유).
    if (scope === 'personal' && projectId) {
      return errorResponse(res, 'personal_drive_cannot_target_project', 400);
    }

    // ★ 형제 라우트(routes/files.js 업로드)와 **같은 판정**을 쓴다 — 여기만 빠져 있어
    //   남의 워크스페이스 프로젝트 id 로도 들어왔다(Fable 사후 감사 2026-09-07).
    const { isFolderInBusiness } = require('../services/fileScope');
    if (!(await require('../services/projectGate').canUseProject(bizId, projectId, req.user))) return req.body.project_id ? errorResponse(res, 'project_not_found', 404) : errorResponse(res, 'invalid_folder_id', 400);
    if (!(await isFolderInBusiness(folderId, bizId, projectId))) return errorResponse(res, 'invalid_folder_id', 400);

    // «새 창에서 고르기» 로 고른 파일은 **그 자리에서 로그인한 구글 계정**의 권한으로 읽는다(services/drivePick).
    const r = req.body.pick_id
      ? drivePick.driveForImport(String(req.body.pick_id), { userId: req.user.id, businessId: bizId, scope, fileId })
      : await resolveDrive(req, bizId, scope);
    if (!r.ok) return errorResponse(res, r.code, r.status);
    // ★ 회사 Drive 를 연결한 계정이 아니면 개인 Drive 와 같게 — 나만 보기(L1) · 프로젝트로는 못 넣는다.
    //   안 그러면 «회사 Drive» 자리에서 개인 구글 계정으로 고른 파일이 워크스페이스 전체로 들어간다(위 두 축 규칙).
    if (r.otherAccount && projectId) return errorResponse(res, 'pick_other_account_project', 400);
    // ★ 회사 연결 토큰으로 읽는 길은 file_id 만 알면 무엇이든 열린다 — 일반 팀원은 PlanQ 에서 볼 수 있는 파일만(2027-01-01).
    //   없는 파일과 같은 답을 준다(있는지 없는지도 알리지 않는다). 바로가기가 가리키는 문서도 같은 술어로 본다(canUse).
    const canUse = r.access && !r.access.full ? async (id) => (await r.access.usable([id])).has(id) : null;
    if (canUse && !(await canUse(fileId))) return errorResponse(res, 'drive_file_unavailable', 404);

    let meta;
    try {
      const g = await r.drive.files.get(
        { fileId, fields: 'id, name, mimeType, size, webViewLink, md5Checksum, shortcutDetails', supportsAllDrives: true },
        { timeout: 10000 });
      meta = g.data;
    } catch (e) {
      // drive.file scope 라 PlanQ 가 만들지 않은 파일은 404 로 온다.
      //   "권한이 없다" 가 아니라 "이 앱이 못 보는 파일" 이므로 그대로 말한다.
      return errorResponse(res, `drive_file_unavailable: ${String(e.message).slice(0, 120)}`, 404);
    }

    const out = await importDriveFile(
      { drive: r.drive, businessId: bizId, uploaderId: req.user.id },
      meta,
      {
        folderId,
        projectId,
        // 개인 Drive 에서 온 것은 개인 등급(L1). 팀 Drive 는 프로젝트면 L2, «내 파일» 자리면 L1, 아니면 워크스페이스 공용(L3).
        visibility: scope === 'personal' || wantPrivate || r.otherAccount ? 'L1' : (projectId ? 'L2' : 'L3'),
        // 사용자가 고른 자리에 넣는다 — 같은 Drive 파일이 **다른 자리**에 있으면 그것을 돌려주지 않는다
        //   (돌려주면 고른 폴더에 아무것도 안 생긴다). 바이트는 sha256 dedup 으로 한 벌만 남는다.
        matchPlacement: true,
        canUse,
        actor: 'user',
      },
    );
    if (!out.ok) {
      const status = out.reason === 'storage_quota_exceeded' || out.reason === 'file_size_exceeded' ? 413
        : out.reason === 'extension_not_allowed' || out.reason === 'google_native' || out.reason === 'google_shortcut_unreachable' ? 415
          : 502;
      return errorResponse(res, out.reason, status);
    }
    return successResponse(res, {
      file_id: out.file.id,
      composite_id: `direct-${out.file.id}`,
      file_name: out.file.file_name,
      file_size: out.file.file_size,
      mime_type: out.file.mime_type,
      scope,
      already: out.reason === 'already_ingested',
    });
  } catch (err) { next(err); }
}

// ─── Picker 토큰 ───────────────────────────────────────
// GET /api/drive/picker-token?business_id=&scope=workspace|personal
//
// 왜 이런 문이 필요한가
//   `drive.file` 로는 **PlanQ 가 만들었거나 사용자가 PlanQ 로 연 파일만** 보인다. 그래서
//   "내 드라이브에 있는데 목록에 없다" 가 정상이었고, 그것이 이 기능의 실제 한계였다.
//   Google Picker 는 그 한계를 푸는 **정식 경로**다 — 사용자가 Picker 에서 고른 파일은
//   그 순간 "사용자가 이 앱으로 열었다" 로 간주되어 `drive.file` 로 접근이 열린다.
//   즉 Drive **전체 권한(Restricted·구글 심사)** 없이 목적을 이룬다. 2026-08-19 결정
//   (구글 검증을 캘린더만으로 제출)과 충돌하지 않는다 — 새 동의를 요청하지 않는다.
//
// 무엇을 내주는가 — **access token 만**, 그것도 그 순간치다.
//   ★ refresh token 은 절대 내보내지 않는다. 그것이 나가면 사용자의 Drive 가
//     기한 없이 열린다 — access token 은 한 시간이면 죽는다.
//   ★ 연결 판정은 목록·가져오기와 **같은 함수**(resolveDrive)다. 여기서 따로 판정하면
//     "목록은 막히는데 Picker 는 열린다" 가 된다.
//   ★ 브라우저에 토큰을 내주는 일은 흔적이 남아야 한다 → AuditLog.
router.get('/drive/picker-token', authenticateToken,
  ...perUserDaily('drive-picker-token', { perMin: 10, perDay: 200 }),
  async (req, res, next) => {
    try {
      const bizId = parseInt(req.query.business_id, 10);
      if (!bizId) return errorResponse(res, 'business_id_required', 400);
      if (!(await assertBusinessMember(req, bizId))) return errorResponse(res, 'no_business_access', 403);

      const scope = parseScope(req.query.scope);
      // ★ 회사 토큰은 연결한 사람·대표·관리자에게만(D159) — 이 토큰은 PlanQ 권한을 모르고 회사 계정의 파일을 지울 수도 있다.
      const r = await resolveDrive(req, bizId, scope, { needFull: true });
      if (!r.ok && r.status === 403) return errorResponse(res, r.code, 403);
      // 연결이 없는 것은 오류가 아니다 — 목록 라우트와 같은 모양으로 알린다.
      if (!r.ok) return successResponse(res, { connected: false, scope, reason: r.code });

      // getAccessToken() 은 만료됐으면 refresh 로 새로 받아온다(저장은 on('tokens') 훅이 한다).
      let token = null;
      let expiresAt = null;
      try {
        const got = await r.auth.getAccessToken();
        token = got && (typeof got === 'string' ? got : got.token);
        const exp = r.auth.credentials && r.auth.credentials.expiry_date;
        expiresAt = exp ? new Date(exp).toISOString() : null;
      } catch (e) {
        console.error(`[drive/picker-token] ${scope} token failed biz=${bizId}`, e.message);
        return errorResponse(res, 'drive_token_failed', 502);
      }
      if (!token) return errorResponse(res, 'drive_token_failed', 502);

      // ★ `AuditLog.create` 를 직접 부르지 않는다 — 감사 기록의 입구는 auditService 하나다.
      //   거기가 **보관기간 스탬프(retain_until)와 민감값 마스킹**을 한다. 직접 만들면 둘 다
      //   건너뛰어 그 행이 영구 보관된다(2026-09-10 헬스체크 `retention` 이 실제로 잡았다).
      //   ★ 토큰 자체는 기록하지 않는다 — 감사 로그가 비밀값 보관소가 되면 안 된다.
      logAudit(req, {
        action: 'drive_picker_token_issued',
        targetType: 'external_connection',
        businessId: bizId,
        newValue: { scope, account_email: r.label || null, expires_at: expiresAt },
      });

      return successResponse(res, {
        connected: true, scope, account_email: r.label || null,
        access_token: token, expires_at: expiresAt,
      });
    } catch (err) { next(err); }
  });

// ─── 새 창에서 고르기 (폰·앱·사파리) ────────────────────
// 화면 안 Picker 가 막히는 기기용. 왜·보안 규칙은 services/drivePick 머리말.
//   POST   /api/drive/pick/start  { business_id, scope, app }  → { connected, pick_id, url }
//   GET    /api/drive/pick/:id                                → { status, files, … }  (본인만 · 토큰은 안 나간다)
//   POST   /api/drive/pick/:id/claim { claim | code }         → 시작한 사람이 받았다
//   DELETE /api/drive/pick/:id                                → 그만두기
router.post('/drive/pick/start', authenticateToken, ...perUserDaily('drive-pick', { perMin: 10, perDay: 200 }),
  async (req, res, next) => {
    try {
      const bizId = parseInt(req.body.business_id, 10);
      if (!bizId) return errorResponse(res, 'business_id_required', 400);
      if (!(await assertBusinessMember(req, bizId))) return errorResponse(res, 'no_business_access', 403);
      const scope = parseScope(req.body.scope);
      const r = await resolveDrive(req, bizId, scope);
      if (!r.ok) return successResponse(res, { connected: false, scope, reason: r.code });
      if (!gdrive.isConfigured()) return errorResponse(res, 'drive_pick_unavailable', 503);
      // 연결한 본인에게만 그 계정을 미리 골라 준다 — 팀원에게 주면 모르는 계정의 비밀번호를 묻는다.
      const own = scope === 'personal' || (r.token && r.token.connected_by === req.user.id);
      const p = drivePick.start({
        userId: req.user.id, businessId: bizId, scope, accountEmail: r.label,
        loginHint: own ? r.label : null, app: req.body.app === true,
      });
      if (!p) return errorResponse(res, 'drive_pick_busy', 503);
      res.cookie(p.cookie.name, p.cookie.value, {
        httpOnly: true, secure: cookieSecure(res), sameSite: 'lax', path: p.cookie.path, maxAge: p.cookie.maxAge,
      });
      logAudit(req, { action: 'drive_pick_started', targetType: 'external_connection', businessId: bizId, newValue: { scope } });
      return successResponse(res, { connected: true, scope, pick_id: p.id, url: p.url });
    } catch (err) { next(err); }
  });

router.get('/drive/pick/:id', authenticateToken, (req, res) => {
  const s = drivePick.getOwned(req.params.id, req.user.id);
  res.set('Cache-Control', 'no-store');
  return s ? successResponse(res, drivePick.view(s)) : errorResponse(res, 'pick_expired', 404);
});

router.post('/drive/pick/:id/claim', authenticateToken, (req, res) => {
  const out = drivePick.claim(req.params.id, req.user.id, req.body || {});
  if (!out.ok) return errorResponse(res, out.reason, out.reason === 'pick_expired' ? 404 : 400);
  logAudit(req, { action: 'drive_pick_claimed', targetType: 'external_connection', businessId: out.session.businessId,
    newValue: { scope: out.session.scope, account_email: out.session.email } });
  return successResponse(res, drivePick.view(out.session));
});

router.delete('/drive/pick/:id', authenticateToken, (req, res) => {
  const s = drivePick.getOwned(req.params.id, req.user.id);
  drivePick.drop(req.params.id, req.user.id);
  if (s) logAudit(req, { action: 'drive_pick_dropped', targetType: 'external_connection', businessId: s.businessId, newValue: { scope: s.scope } });
  return successResponse(res, { dropped: true });
});

router.post('/drive/import', authenticateToken, ...perUserDaily('drive-import', { perMin: 20, perDay: 500 }),
  (req, res, next) => importHandler(req, res, next, null));
router.post('/me/drive/import', authenticateToken, ...perUserDaily('drive-import', { perMin: 20, perDay: 500 }),
  (req, res, next) => importHandler(req, res, next, 'personal'));

module.exports = router;
