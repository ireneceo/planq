// 한 번 쓰는 올리기 문 — POST /agent/upload (2026-12-10, Irene «이건 다 왜 안되는 거야?» · Fable 설계 docs/AGENT_FILE_HANDOFF_DESIGN.md §1.4)
//
//   AI(Claude 코드 실행 등)가 만든 파일을 `curl -H "Authorization: Bearer pqu_…" -F file=@x.pdf` 로 직접 올린다.
//   열쇠는 create_upload_link(services/agent/tools/files_write.createUploadLink)가 준다 — 15분·1회용·해시만 저장.
//
// ★ 무인증(열쇠) 표면이다. 닫힌 쪽이 기본:
//   - 열쇠는 Authorization 헤더로만 받는다(주소·쿼리에 실으면 접근 기록에 남는다 · 브라우저 폼이 못 붙이므로 CSRF 표면 0). CORS 헤더 없음.
//   - 없음·만료·이미 씀·연결 끊김·스위치 꺼짐 = **전부 같은 404 본문**(있다/없다를 가르지 않는다).
//   - 몸통을 받기 전에 판정을 끝낸다 — 크기(Content-Length)는 열쇠를 태우기 전, 연결·붙일 곳 재판정은 태운 뒤·받기 전.
//   - 연결 재판정은 grants.principalFromGrantRow(=매 MCP 호출과 같은 몸통) + resolveWorkspace — 연결 해제·멤버 이탈이면 이미 나간 열쇠도 죽는다.
//   - 붙일 곳 재판정·저장은 upload_file 과 같은 resolveTarget·storeAndAttach — 이 파일은 파일 행을 직접 만들지 않는다.
//   - 열쇠·헤더를 로그에 찍지 않는다.
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const rateLimit = require('express-rate-limit');
const { ipKeyGenerator } = rateLimit;

const cfg = require('../services/agent_oauth/config');
const grants = require('../services/agent_oauth/grants');
const store = require('../services/ephemeralStore');
const { AgentError, envelope } = require('../services/agent/errors');

const filesw = () => require('../services/agent/tools/files_write');
const SLACK_BYTES = 1024 * 1024;   // 멀티파트 머리·경계 여유

const INVALID = { ok: false, error: { code: 'NOT_FOUND', message: 'upload_link_invalid' } };
const invalid = (res) => res.status(404).set('Cache-Control', 'no-store').json(INVALID);

const STATUS = { NOT_FOUND: 404, PERMISSION_DENIED: 403, VALIDATION_ERROR: 422, QUOTA_EXCEEDED: 413, RATE_LIMITED: 429, AUTH_REQUIRED: 404, CONFLICT: 409, INTERNAL: 500 };

// 열쇠를 바꿔 가며 두드리는 것 대비 — IP 키(trust proxy 로 본 req.ip, IPv6 는 묶음)
const ipLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 30,
  keyGenerator: (req) => `agent-upload-ip-${ipKeyGenerator(req.ip)}`,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, error: { code: 'RATE_LIMITED', message: 'too_many_requests' } },
});

// 앞머리 검사 — 오류 페이지를 .pdf 로 저장하는 사고를 막는다. 표에 없는 확장자는 건너뛴다.
const ZIP = [0x50, 0x4b];
const MAGIC = {
  pdf: [[0x25, 0x50, 0x44, 0x46, 0x2d]],
  png: [[0x89, 0x50, 0x4e, 0x47]],
  jpg: [[0xff, 0xd8, 0xff]], jpeg: [[0xff, 0xd8, 0xff]],
  gif: [[0x47, 0x49, 0x46, 0x38]],
  docx: [ZIP], xlsx: [ZIP], pptx: [ZIP], hwpx: [ZIP], zip: [ZIP],
};
function headMatches(file, ext) {
  const sigs = MAGIC[ext];
  if (!sigs) return true;
  const buf = Buffer.alloc(8);
  let n = 0;
  const fd = fs.openSync(file, 'r');
  try { n = fs.readSync(fd, buf, 0, 8, 0); } finally { fs.closeSync(fd); }
  return sigs.some((sig) => n >= sig.length && sig.every((b, i) => buf[i] === b));
}

const unlinkQuiet = (f) => { if (f) fs.unlink(f, () => {}); };

function auditOf(p, row, result) {
  try {
    require('../services/agent/execute').audit(p, 'upload_via_link',
      { file_name: row.args?.file_name || null, folder_id: row.args?.folder_id || null, attach_to: row.args?.attach_to || null },
      result);
  } catch { /* 감사 실패가 올리기를 막지 않는다 */ }
}

async function handler(req, res) {
  res.set('Cache-Control', 'no-store');
  if (!filesw().uploadLinkEnabled() || !cfg.writeEnabled()) return invalid(res);

  // 열쇠 — 헤더로만
  const m = String(req.headers.authorization || '').match(/^Bearer\s+(pqu_[A-Za-z0-9_-]{20,100})\s*$/);
  if (!m) return invalid(res);
  const key = filesw().hashUploadKey(m[1]);
  const row0 = await store.get(filesw().UPLOAD_KIND, key);
  if (!row0 || !row0.payload) return invalid(res);
  const row = row0.payload;
  const maxBytes = Number(row.max_bytes) || 0;

  // 크기 — 태우기 전(Claude 가 줄여서 같은 열쇠로 다시 보낼 수 있게)
  const cl = Number(req.headers['content-length'] || 0);
  if (cl && cl > maxBytes + SLACK_BYTES) {
    req.resume();
    return res.status(413).json({ ok: false, error: { code: 'QUOTA_EXCEEDED', message: 'file_too_large', max_bytes: maxBytes, hint: 'The file is larger than this workspace allows. The link was not used — make the file smaller and send it again with the same link.' } });
  }

  // 태우기 — 동시에 두 번 와도 1 을 받는 쪽은 하나뿐. 이 뒤의 실패는 열쇠를 되살리지 않는다.
  if ((await store.consume(filesw().UPLOAD_KIND, key)) !== 1) return invalid(res);

  // 연결 다시 판정 — 매 MCP 호출과 같은 몸통
  const pr = await grants.principalFromGrantRow(row.grant, { uid: row.user, bid: row.default_business }).catch(() => ({ ok: false }));
  // Cue 에이전트 전용 연결은 업로드 길 전부 막음(docs/cue-agent §3-1 (a)) — 열쇠를 받을 길도 없지만 받는 문에서도 한 번 더
  if (!pr.ok || pr.principal.service || require('../services/cueAgent/runner').isCueRunner(pr.principal)) return invalid(res);
  const ws = await grants.resolveWorkspace(pr.principal, row.business).catch(() => ({ ok: false }));
  if (!ws.ok) return invalid(res);
  const p = ws.principal;
  if (!cfg.enabledFor(p) || !cfg.writeEnabledFor(p) || !(p.scopes || []).includes('files:write')) return invalid(res);

  const actor = { kind: 'user', userId: p.userId, platformRole: p.platformRole, req: null,
    channel: { kind: 'agent', provider: p.provider, grant_id: p.grantId, client_id: p.clientId } };
  const fail = (e, temp) => {
    unlinkQuiet(temp);
    const out = envelope(e);
    auditOf(p, row, { ok: false, code: out.error.code });
    return res.status(STATUS[out.error.code] || 500).json(out);
  };

  // 붙일 곳 다시 판정(15분 사이에 공개 링크가 걸렸거나 못 보게 됐으면 여기서 — 열쇠 주인에게는 이유를 말한다)
  let tgt;
  try {
    await require('../services/agent/menu').assertMenu(p, 'qfile', 'write');
    tgt = await filesw().resolveTarget(p, row.args || {}, actor);
  } catch (e) {
    if (!(e instanceof AgentError)) console.error('[agent-upload] target', e.message);
    return fail(e);
  }

  // 받기 — 디스크 임시 경로 · 한 파일 · 다른 칸 없음. 이름·형식은 발급 때 정한 것만 쓴다(멀티파트의 이름·mime 은 버린다).
  const di = require('../services/driveImport');
  const temp = di.uploadPathFor(p.businessId);
  const upload = multer({
    storage: multer.diskStorage({ destination: (_r, _f, cb) => cb(null, path.dirname(temp)), filename: (_r, _f, cb) => cb(null, path.basename(temp)) }),
    limits: { fileSize: maxBytes, files: 1, fields: 0 },   // parts 는 두지 않는다 — busboy 가 parts:1 에서 파일 하나도 LIMIT_PART_COUNT 로 막았다(실측)
  }).single('file');
  try {
    await new Promise((resolve, reject) => upload(req, res, (e) => (e ? reject(e) : resolve())));
  } catch (e) {
    unlinkQuiet(temp);
    console.warn('[agent-upload] receive', e && (e.code || e.message));   // 이유만(열쇠·헤더 없음)
    const tooBig = e && e.code === 'LIMIT_FILE_SIZE';
    const out = tooBig
      ? { ok: false, error: { code: 'QUOTA_EXCEEDED', message: 'file_too_large', max_bytes: maxBytes, hint: 'The file is larger than this workspace allows. This link is used up — get a new one with create_upload_link after making the file smaller.' } }
      : { ok: false, error: { code: 'VALIDATION_ERROR', message: 'bad_upload', hint: 'Send exactly one file in the multipart field "file" (curl -F "file=@path"). This link is used up — get a new one.' } };
    auditOf(p, row, { ok: false, code: out.error.code });
    return res.status(tooBig ? 413 : 422).json(out);
  }
  if (!req.file || !fs.existsSync(temp)) return fail(new AgentError('VALIDATION_ERROR', 'no_file', { hint: 'No file in the multipart field "file". This link is used up — get a new one.' }), temp);

  const name = String(row.args?.file_name || 'file');
  const ext = di.extOf(name);
  if (!headMatches(temp, ext)) {
    return fail(new AgentError('VALIDATION_ERROR', 'content_mismatch', { hint: `The file content is not a .${ext} file (wrong file or an error page). Nothing was saved. Get a new link and send the real file.` }), temp);
  }

  try {
    const mimeType = require('../services/filePreview').effectiveMimeType(null, name) || 'application/octet-stream';
    const out = await require('../services/workEvents').withActor(actor, () => filesw().storeAndAttach(p, actor, tgt, temp, {
      name, mimeType, auditValue: { source: 'agent_upload_link', provider: p.provider, grant_id: p.grantId },
    }));
    auditOf(p, row, { ok: true, target_type: 'file', target_id: out.file.file_id });
    const workspace = await grants.workspaceLabel(p.businessId).catch(() => null);
    return res.status(200).json({ ok: true, ...out, workspace });
  } catch (e) {
    if (!(e instanceof AgentError)) console.error('[agent-upload] store', e.message);
    return fail(e, temp);
  }
}

module.exports = [ipLimiter, (req, res) => handler(req, res).catch((e) => {
  console.error('[agent-upload]', e.message);
  if (!res.headersSent) res.status(500).json({ ok: false, error: { code: 'INTERNAL', message: 'internal error' } });
})];
