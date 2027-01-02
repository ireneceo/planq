// 문서 (Posts) CRUD — 포스팅 기반 문서 (매뉴얼/가이드/공지 등)
// project_id NULL = 워크스페이스 전역 문서, NOT NULL = 프로젝트 소속
const express = require('express');
const { markdownToTipTap } = require('../utils/markdownToTipTap');
const { appUrl } = require('../utils/appUrl');
const router = express.Router();
// 공개 링크 — 워크스페이스가 지워졌으면 이 라우터의 모든 :token 주소(하위 PDF·다운로드 포함)가 닫힌다(services/shareOpenable).
router.param('token', (req, res, next, token) => {
  const M = require('../models');
  return require('../services/shareOpenable').workspaceAliveParam([[M.Post, 'share_token']])(req, res, next, token);
});
const { blockIfSigned, isPostSignatureLocked } = require('../services/signatureCore');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { v4: uuidv4 } = require('uuid');
const { Op } = require('sequelize');
const { Post, PostAttachment, PostCategory, File, User, Project, BusinessMember, Business, Conversation } = require('../models');
const { isDriveLink } = require('../services/fileOrigin');
const { sequelize } = require('../config/database');   // 카테고리 이름변경·삭제는 문서 값과 한 트랜잭션이어야 한다
const { decodeOriginalName, buildContentDisposition } = require('../services/filename');
const { authenticateToken } = require('../middleware/auth');
const { getUserScope, postListWhereByLevel, canAccessPostByLevel, isMemberOrAbove } = require('../middleware/access_scope');
const { successResponse, errorResponse, parsePagination, paginatedResponse } = require('../middleware/errorHandler');
const { requestScope, staleResponse } = require('../middleware/workspaceContext');
const { sendPostShareEmail } = require('../services/emailService');
const { isValidLevel, blocksExternalShare } = require('../services/securityLevel');
const { applyMemberDisplayName, applyMemberDisplayNameOne } = require('../services/displayName');
const postLinks = require('../services/postLinks');
const { broadcastFile } = require('../services/fileBroadcast');   // 파일 실시간 반영 단일 원천 (#378)
const { pickMatch } = require('../utils/searchMatch');   // 검색 결과 "왜 걸렸나" (2026-09-11)

const APP_URL = appUrl();

// N+38 — 실시간 동기화 (CLAUDE.md 운영 안정성 16번 박제):
// 다른 사용자가 문서 추가/수정/삭제 시 본인이 페이지 열고 있으면 즉시 보임.
// task_workflow.js 패턴 재사용. business room 으로 broadcast (project room 추가 가능).
function broadcastPost(req, post, event = 'post:updated') {
  const io = req.app.get('io');
  if (!io) return;
  // ★ 2026-09-27 — **신호만** 보낸다(id·소속). 행 전체(toJSON)를 워크스페이스·프로젝트 방에 뿌려서
  //   «나만 보기» 문서 본문·공유 토큰이 멤버 전원과 **프로젝트 고객** 소켓에 도착했다. 받는 화면은 전부
  //   id 만 보고 자기 권한으로 다시 읽는다(PostsPage·DocsTab·QCalendar·Todo·Dashboard 확인).
  const data = { id: post.id, business_id: post.business_id, project_id: post.project_id || null };
  if (post.business_id) io.to(`business:${post.business_id}`).emit(event, data);
  if (post.project_id) require('../services/projectRoom').emitProject(io, post.project_id, event, data);
}

// 에디터 인라인 이미지 저장 경로
const { resolveEditorImage } = require('../services/editorImage');
const EDITOR_IMG_DIR = path.join(__dirname, '..', 'uploads', 'editor-images');
if (!fs.existsSync(EDITOR_IMG_DIR)) fs.mkdirSync(EDITOR_IMG_DIR, { recursive: true });
const IMG_EXT = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg']);
const editorImageUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, EDITOR_IMG_DIR),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      cb(null, `${uuidv4()}${ext}`);
    }
  }),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(IMG_EXT.has(ext) ? null : new Error('image_only'), IMG_EXT.has(ext));
  }
});

// 워크스페이스 멤버십 확인 — middleware/access_scope.assertMemberOrAbove 위임 (단일 모듈 정책).
// 시그니처 호환 wrapper: posts.js 가 isPlatformAdmin boolean 으로 부르고 있어 그대로 둠.
async function assertMember(userId, businessId, isPlatformAdmin) {
  const { assertMemberOrAbove } = require('../middleware/access_scope');
  return assertMemberOrAbove(userId, businessId, isPlatformAdmin ? 'platform_admin' : null);
}

// 문서를 **읽을 수 있는가** — services/postAccess.canReadPost 한 벌(2026-10-04 AI 에이전트 M3-b 에서 옮겼다, 동작 무변경).
//   본문·서명본·복사·공유·첨부 연결·Q info 가져오기·AI 앱 get_document 가 같은 함수를 쓴다.
const { canReadPost, canSharePost } = require('../services/postAccess');   // canSharePost = 공유 문(열람 요청 승인 제외)

// 워크스페이스 + client 통합 (조회 액션용)
async function assertWorkspaceOrClient(userId, businessId, platformRole) {
  const scope = await getUserScope(userId, businessId, platformRole);
  if (scope.isPlatformAdmin || scope.isOwner || scope.isMember || scope.isAdmin || scope.isClient) return { ok: true, scope };
  return { ok: false, scope: null };
}

// 문서 편집 권한 — services/postAccess.canEditPost 한 벌(작성자 + 공동 편집자, docs/DOC_COEDITORS_DESIGN.md). 프로젝트 옮기기는 canMovePostProject.
const { canEditPost, canMovePostProject } = require('../services/postAccess');
const { canUseProject } = require('../services/projectGate');

// 옛 화면이 그리지 못하는 «보호 노드» — 화면 services/posts.ts EDITOR_NODES 와 짝(2026-11-16 차트 블록)
// 페이지 블록 6개(2026-11-30, docs/DOC_PAGE_BLOCKS_DESIGN.md) — 옛 화면은 블록 안 글을 잃고 저장한다
const GUARDED_NODES = ['pqChart', 'pqSection', 'pqColumns', 'pqColumn', 'pqCard', 'pqButton', 'pqSpacer'];
const chartSvg = require('../utils/chartSvg');
const pqPageBlocks = require('../utils/pqPageBlocks');

// Plain text 추출 — Tiptap JSON → 검색/프리뷰용 plain string
// 검색 글자(content_text) 상한 — 2026-12-10 5,000 → 500,000 (클로드 피드백 ② · Irene «긴 게 문제야 … 왜 막는데»: 끝부분 문장으로 찾으면 0건).
//   본문을 쓰는 문(AI create/update/append_document 500,000자)과 같은 크기라 «저장은 됐는데 뒷부분은 검색 안 됨» 이 없다.
//   미리보기는 postSerialize 가 200자로 자르고, 본문을 AI 에 넘기는 곳(brief·청구 추출)은 각자 상한이 있다.
const CONTENT_TEXT_MAX = 500000;
function extractText(json) {
  if (!json) return '';
  try {
    const obj = typeof json === 'string' ? JSON.parse(json) : json;
    const out = [];
    const walk = (n) => {
      if (!n) return;
      if (n.text) out.push(n.text);
      // 차트 블록 — 제목·항목·값을 검색 글자로(그림에는 text 노드가 없다)
      if (n.type === 'pqChart') out.push(chartSvg.chartText(n.attrs && n.attrs.chart));
      // 페이지 블록 버튼 — 글자·링크(글 노드가 없다). 구역·단·카드 안 글은 아래 재귀로 잡힌다
      if (n.type === 'pqButton') out.push(pqPageBlocks.pageBlockText(n));
      if (Array.isArray(n.content)) n.content.forEach(walk);
    };
    walk(obj);
    return out.join(' ').replace(/\s+/g, ' ').trim().slice(0, CONTENT_TEXT_MAX);
  } catch { return ''; }
}

// 블록 구조를 살린 본문 추출 — 문단·제목·목록 경계에서 줄을 나눈다.
//
// 위 extractText 와 용도가 다르다. 그건 **검색·미리보기용 파생값**이라 공백을 전부 뭉개고 5000자에서
// 자른다 — 개행이 애초에 없다. 공유 페이지에서 사람이나 AI 가 읽을 본문을 그걸로 만들면 한 덩어리
// 문장이 되고 장문은 잘린다. 원본(content_json)에서 다시 뽑는 이유다.
//
// 추출 로직의 소재지는 이 파일 한 곳으로 둔다 — 같은 값을 뽑는 코드가 두 벌이면 반드시 갈라진다.
const BLOCK_TYPES = new Set([
  'paragraph', 'heading', 'listItem', 'blockquote', 'codeBlock', 'tableRow', 'taskItem',
]);

function extractBlockText(json, { maxChars = 100000 } = {}) {
  if (!json) return [];
  try {
    const obj = typeof json === 'string' ? JSON.parse(json) : json;
    const blocks = [];
    let cur = [];
    const flush = () => {
      const t = cur.join('').replace(/[ \t]+/g, ' ').trim();
      if (t) blocks.push(t);
      cur = [];
    };
    const walk = (n) => {
      if (!n) return;
      if (n.type === 'hardBreak') { cur.push('\n'); return; }
      // 차트 블록 — 공유 페이지 본문·AI 읽기에 제목·항목·값을 한 블록으로(Fable 설계 7)
      if (n.type === 'pqChart') { flush(); cur.push(chartSvg.chartText(n.attrs && n.attrs.chart)); flush(); return; }
      if (n.type === 'pqButton') { flush(); cur.push(pqPageBlocks.pageBlockText(n)); flush(); return; }
      if (n.text) cur.push(n.text);
      if (Array.isArray(n.content)) n.content.forEach(walk);
      if (BLOCK_TYPES.has(n.type)) flush();
    };
    walk(obj);
    flush();
    // 총량 캡 — 비정상적으로 긴 문서가 응답을 부풀리지 않게 한다.
    const out = [];
    let used = 0;
    for (const b of blocks) {
      if (used + b.length > maxChars) { out.push(b.slice(0, Math.max(0, maxChars - used))); break; }
      out.push(b);
      used += b.length;
    }
    return out.filter(Boolean);
  } catch { return []; }
}

const { serialize } = require('../services/postSerialize');   // 응답 모양 한 벌(연결 행과 공유)

// ─── 목록 ───
// GET /api/posts?business_id=&project_id=[null|:id]&category=&mine=1&q=
router.get('/', authenticateToken, async (req, res, next) => {
  try {
    const businessId = Number(req.query.business_id || 0);
    if (!businessId) return errorResponse(res, 'business_id required', 400);
    const auth = await assertWorkspaceOrClient(req.user.id, businessId, req.user.platform_role);
    if (!auth.ok) return errorResponse(res, 'forbidden', 403);
    // 사이클 N+9: 옵션 A — vlevel 단계별 (L1 본인 author / L2 프로젝트 멤버 / L3 워크스페이스)
    // Client 는 옛 헬퍼 사용 (project-client 자기 프로젝트 post 만)
    let baseWhere;
    if (auth.scope.isClient) {
      const { postListWhere } = require('../middleware/access_scope');
      baseWhere = await postListWhere(req.user.id, businessId, auth.scope);
      if (!baseWhere) return errorResponse(res, 'forbidden', 403);
    } else {
      baseWhere = postListWhereByLevel(auth.scope);
    }
    const where = { ...baseWhere };
    // #252 — 임시저장(draft)은 작성자에게만 보인다.
    //   자동저장이 첫 입력 시점에 draft 를 만들기 때문에, 이 필터가 없으면 **반쯤 쓴 글이
    //   워크스페이스 전 목록에 즉시 뜬다.** vlevel='L1' 로도 격리되지만 그건 draft 가
    //   L1 로 생성된 경우에만이라, status 축에서도 한 번 더 막는다(이중 방어).
    where[Op.and] = [
      ...(Array.isArray(where[Op.and]) ? where[Op.and] : []),
      { [Op.or]: [{ status: { [Op.ne]: 'draft' } }, { author_id: req.user.id }] },
    ];
    if (req.query.project_id === 'null' || req.query.project_id === '') where.project_id = null;
    else if (req.query.project_id) where.project_id = Number(req.query.project_id);
    if (req.query.category) where.category = String(req.query.category);
    if (req.query.mine === '1') where.author_id = req.user.id;
    // #360 — 종류 필터. 표(kind='table')는 문서 안에 있어서 **찾아갈 진입로가 없었다**
    //   (Irene: "행 누적은 되는데 목록 진입로가 없고 문서 안에 종속된다").
    //   화이트리스트로만 받는다 — 임의 문자열은 무시하고 전체를 준다(빈 목록보다 낫다).
    if (['doc', 'table', 'brief', 'template', 'survey'].includes(String(req.query.kind))) {
      where.kind = String(req.query.kind);
    }

    // 통합 검색: 제목·본문·카테고리·프로젝트명 모두 매칭
    const include = [
      { model: User, as: 'author', attributes: ['id', 'name', 'name_localized'] },
      { model: Project, attributes: ['id', 'name', 'color'], required: false },
      { model: Conversation, attributes: ['id', 'title', 'display_name'], required: false },
    ];
    if (req.query.q) {
      const qStr = String(req.query.q).normalize('NFC');   // #364 검색어 조합형 통일
      const like = `%${qStr}%`;
      // 프로젝트명 매칭 위해 project id 미리 조회 — 이름에 q 가 포함된 프로젝트 id 들
      const projectsByName = await Project.findAll({
        where: { business_id: businessId, name: { [Op.like]: like } },
        attributes: ['id'],
      });
      const projIds = projectsByName.map(p => p.id);
      const orConds = [
        { title: { [Op.like]: like } },
        { content_text: { [Op.like]: like } },
        { category: { [Op.like]: like } },
      ];
      if (projIds.length > 0) orConds.push({ project_id: { [Op.in]: projIds } });
      // ★ `where[Op.or] = orConds` 로 **대입하면 baseWhere 의 가시등급 조건이 통째로 지워진다.**
      //   baseWhere 는 `{business_id, [Op.or]: 가시성조건}` 이라, 검색어를 넣는 순간 남는 건
      //   business_id 뿐이었다 — 실측(2026-09-02 보안감사): 평멤버가 `?q=` 를 붙이면
      //   **타인의 L1(개인) 문서**와 **미참여 프로젝트의 L2 문서**가 본문 미리보기까지 떴다
      //   (같은 문서의 상세 GET 은 403 인데 목록만 샜다).
      //   위 draft 필터와 같은 방식으로 **Op.and 에 합친다** — 기존 조건을 지우지 않는다.
      where[Op.and] = [
        ...(Array.isArray(where[Op.and]) ? where[Op.and] : []),
        { [Op.or]: orConds },
      ];
    }
    // 사이클 N+50 — pagination. 기존 hardcoded limit 200 정형화. include 1:1 → distinct:true 안전
    const { limit, page, offset } = parsePagination(req, { defaultLimit: 200, maxLimit: 500 });
    const { rows, count } = await Post.findAndCountAll({
      where,
      include,
      // 작성일 순 — 수정해도 자리가 안 바뀐다(2026-10-06). 화면의 다른 정렬은 ListSortSelect 가 한다.
      order: [['is_pinned', 'DESC'], ['created_at', 'DESC'], ['id', 'DESC']],
      limit, offset,
      distinct: true,
    });
    // 워크스페이스 표시명 우선 (author/editor) — 계정 이름 노출 방지
    const items = rows.map(r => serialize(r));
    // 2026-09-11 — "왜 이 문서가 검색에 걸렸나". 행마다 match: { field, snippet }.
    //   제목·분류는 행에 보인다(snippet null). 본문은 목록 미리보기가 **앞 200자**라 뒤쪽에서 맞으면
    //   안 보인다 → 매칭 주변 창을 준다(화면은 미리보기 자리에 그 창을 그린다).
    //   프로젝트명은 프로젝트 안 목록에서 태그가 안 보이므로 이름을 스니펫으로 싣는다.
    //   규칙: utils/searchMatch.js (프론트 하이라이트와 같은 정규식).
    if (req.query.q) {
      const qStr = String(req.query.q).normalize('NFC');
      rows.forEach((r, i) => {
        const projectName = (r.Project && r.Project.name) || (items[i].project && items[i].project.name) || null;
        items[i].match = pickMatch([
          { field: 'title', text: r.title, shown: true },
          { field: 'category', text: r.category, shown: true },
          { field: 'content', text: r.content_text },
          { field: 'project', text: projectName },
        ], qStr);
      });
    }
    // 서명 진행 요약 — 목록 행 칩 «서명 완료 / 서명 2/3» (2026-10-23, Irene «서명완료라고 하거나 그런 걸 표시해야지»).
    //   지금 회차(signRoundWhere — 취소·닫힌 회차 제외)의 수만 싣는다. 이메일·이름·토큰은 읽지 않는다(signProgressByEntities).
    const sign = await require('../services/signedDocument').signProgressByEntities('post', rows.map((r) => r.id));
    for (const it of items) {
      const reqs = sign.get(`${it.business_id}:${it.id}`);
      if (!reqs || !reqs.length) continue;
      const signed = reqs.filter((r) => r.status === 'signed').length;
      const state = signed === reqs.length ? 'completed'
        : reqs.some((r) => r.status === 'rejected') ? 'rejected'
          : reqs.some((r) => r.status === 'expired') ? 'expired' : 'in_progress';
      it.sign = { total: reqs.length, signed, state };
    }
    await applyMemberDisplayName(items, businessId, ['author', 'editor']);
    return paginatedResponse(res, items, count, { limit, page, offset });
  } catch (err) { next(err); }
});

// ─── 카테고리 목록 (distinct) + 프로젝트별 포스트 수 ───
// GET /api/posts/meta?business_id=&project_id=[null|:id]
// 응답: { categories: [{name, count}], projects: [{id, name, color, count}], total, myCount }
router.get('/meta', authenticateToken, async (req, res, next) => {
  try {
    const businessId = Number(req.query.business_id || 0);
    if (!businessId) return errorResponse(res, 'business_id required', 400);
    const auth = await assertWorkspaceOrClient(req.user.id, businessId, req.user.platform_role);
    if (!auth.ok) return errorResponse(res, 'forbidden', 403);
    // 사이클 N+9: 옵션 A — vlevel 기반
    let baseScope;
    if (auth.scope.isClient) {
      const { postListWhere } = require('../middleware/access_scope');
      baseScope = await postListWhere(req.user.id, businessId, auth.scope);
      if (!baseScope) return errorResponse(res, 'forbidden', 403);
    } else {
      baseScope = postListWhereByLevel(auth.scope);
    }
    const scopeWhere = { ...baseScope };
    if (req.query.project_id === 'null' || req.query.project_id === '') scopeWhere.project_id = null;
    else if (req.query.project_id) scopeWhere.project_id = Number(req.query.project_id);

    const all = await Post.findAll({
      where: scopeWhere,
      attributes: ['id', 'category', 'project_id', 'author_id', 'kind'],
      include: [{ model: Project, attributes: ['id', 'name', 'color'], required: false }],
    });
    const catMap = new Map();
    const projMap = new Map();
    let myCount = 0;
    let tableCount = 0;      // #360 — 표 진입로의 건수 배지
    let surveyCount = 0;     // 설문 v2 — 좌측 «설문» 필터 배지
    for (const p of all) {
      if (p.kind === 'table') tableCount++;
      if (p.kind === 'survey') surveyCount++;
      if (p.category) catMap.set(p.category, (catMap.get(p.category) || 0) + 1);
      if (p.project_id && p.Project) {
        const cur = projMap.get(p.project_id);
        if (cur) cur.count++;
        else projMap.set(p.project_id, { id: p.project_id, name: p.Project.name, color: p.Project.color, count: 1 });
      }
      if (p.author_id === req.user.id) myCount++;
    }

    // 마스터 카테고리 테이블 (빈 카테고리 포함)
    //   🔴 운영 실버그(Fable 발견 2026-08-18) — 여기에 `scopeWhere` 를 그대로 넘기고 있었다.
    //   scopeWhere 는 **Post 의 가시성 술어**(vlevel·visibility·target_member_ids …)를 담는데
    //   `post_categories` 엔 그런 컬럼이 없다 → member/client 요청이 통째로 500
    //   (`Unknown column 'PostCategory.vlevel'`). owner 는 술어가 단순해 우연히 통과했다.
    //   카테고리는 **가시성 대상이 아니라 마스터 목록**이다 — 워크스페이스/프로젝트 축만 쓴다.
    //   (memory: feedback_column_reference_must_exist — 없는 컬럼 참조는 catch 에 삼켜져 안 보인다)
    const catWhere = { business_id: businessId };
    if (Object.prototype.hasOwnProperty.call(scopeWhere, 'project_id')) {
      catWhere.project_id = scopeWhere.project_id;
    }
    const masterCats = await PostCategory.findAll({
      where: catWhere,
      order: [['sort_order', 'ASC'], ['name', 'ASC']],
    });
    const { canSeeProject } = require('../middleware/access_scope');
    for (const mc of masterCats) {
      if (!canSeeProject(auth.scope, mc.project_id)) continue;   // 숨은 프로젝트의 분류 이름도 싣지 않는다(D172)
      if (!catMap.has(mc.name)) catMap.set(mc.name, 0);
    }
    // 운영 #401 — "카테고리를 추가했는데 수정 및 삭제가 안돼."
    //   목록에 **id 가 없었다.** 화면은 이름만 받아서, 수정·삭제 라우트를 부를 방법이 아예 없었다
    //   (삭제 함수는 services 에 있는데 호출부가 0곳이었다 — 만들어 놓고 읽는 곳이 없는 계열).
    //   마스터에 없는 이름(문서에만 남은 옛 값)은 id 가 null 이다 — 화면이 그것으로 구별한다.
    const catIdByName = new Map(masterCats.map((mc) => [mc.name, mc.id]));

    successResponse(res, {
      total: all.length,
      myCount,
      tableCount,
      surveyCount,
      categories: Array.from(catMap.entries())
        .map(([name, count]) => ({ id: catIdByName.get(name) ?? null, name, count }))
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
      projects: Array.from(projMap.values()).sort((a, b) => b.count - a.count),
    });
  } catch (err) { next(err); }
});

// ─── 상세 ───
router.get('/:id', authenticateToken, async (req, res, next) => {
  try {
    const post = await Post.findByPk(req.params.id, {
      include: [
        { model: User, as: 'author', attributes: ['id', 'name', 'name_localized'] },
        { model: User, as: 'editor', attributes: ['id', 'name'], required: false },
        { model: Project, attributes: ['id', 'name', 'color'], required: false },
        { model: Conversation, attributes: ['id', 'title', 'display_name'], required: false },
        { model: PostAttachment, as: 'attachments', include: [{ model: File, as: 'file' }] },
      ],
    });
    if (!post) return errorResponse(res, 'not_found', 404);
    if (!(await canReadPost(req.user, post))) {
      return errorResponse(res, 'forbidden', 403);
    }
    // ★ silent — 조회수 증가가 updated_at 을 건드리면 안 된다.
    //   (a) 문서를 **열기만 해도** updated_at 이 바뀌어 편집 낙관적 잠금(#252)이 즉시 거짓 409 를 낸다
    //   (b) 목록 정렬이 ['updated_at','DESC'] 라 남이 열어보기만 해도 순서가 뒤바뀐다
    await post.increment('view_count', { silent: true });
    const result = await require('../services/postAttachmentView').applyViewerAttachments(serialize(post, true), post, req.user);   // 첨부는 보는 사람 기준(2026-11-25)
    // 문서 댓글 수 — 보는 사람 기준(고객은 shared 만). 범위 조건은 댓글 목록과 같은 함수(services/postComments).
    try {
      const pcs = require('../services/postComments');
      const viewer = await pcs.viewerOf(req.user, post);
      result.comment_count = await require('../models').PostComment.count({ where: pcs.visibleWhere(post.id, viewer) });
    } catch { result.comment_count = 0; }
    // kind='table'·'survey' 이면 연결된 QRecord 정보도 같이 (그리드·질문지 임베드용)
    if ((post.kind === 'table' || post.kind === 'survey') && post.q_record_id) {
      const { QRecord } = require('../models');
      const qrec = await QRecord.findByPk(post.q_record_id);
      if (qrec) {
        result.qrecord = { id: qrec.id, columns: qrec.columns };
      }
    }
    // 연결된 다른 post 메타 (title/kind) 같이 — 표시용 chip.
    //   ★ 연결은 양방향이다 — 내 목록 ∪ «나를 건 문서»(services/postLinks). 옛 단방향 연결도 양쪽에 보인다.
    const linkedIds = await postLinks.effectiveLinkIds(post);
    if (linkedIds.length > 0) {
      const linkedAll = await Post.findAll({ where: { id: linkedIds, business_id: post.business_id } });
      // 보는 사람 기준 — 연결된 문서를 못 보면 제목도 내지 않는다(2026-09-27 점검).
      const linked = [];
      for (const lp of linkedAll) if (await canReadPost(req.user, lp)) linked.push(lp);
      const { isLinkPublic } = require('../services/postLinkedPublic');   // 공유 창 — «받는 사람에게도 보이나»
      const linkedMap = new Map(linked.map(p => [p.id, { id: p.id, title: p.title, kind: p.kind, is_public: isLinkPublic(p) }]));
      result.linked_posts = linkedIds.map(id => linkedMap.get(id)).filter(Boolean);
    } else {
      result.linked_posts = [];
    }
    // 편집 화면의 시작 목록(= 저장 때 linked_base_ids) — 이 사람이 볼 수 있는 연결만. 못 보는 id 가
    //   «#123» 칩으로 새어 나오지 않고, 저장 때 그 연결을 건드리지도 않는다.
    result.linked_post_ids = result.linked_posts.map(lp => lp.id);
    // 이 문서를 결과물·액션으로 건 업무 — 보는 사람 기준(services/taskActionItems.linkedTasksOf 한 곳)
    result.linked_tasks = await require('../services/taskActionItems').linkedTasksOf('post', post.id, { id: req.user.id, platform_role: req.user.platform_role }, post.business_id);
    await applyMemberDisplayNameOne(result, post.business_id, ['author', 'editor']);
    // 이 사람이 고칠 수 있는가 — PUT 과 같은 두 판정(멤버 이상 ∧ canEditPost). 화면은 이 값만 보고 [편집]·[AI 수정] 을
    //   낸다. 없으면 고객에게도 [편집] 이 보여 누르면 자동저장이 403 으로 막혔다(2026-10-22 Irene).
    result.can_edit = !!(await assertMember(req.user.id, post.business_id, req.user.platform_role === 'platform_admin'))
      && !!(await canEditPost(req.user.id, post, req.user.platform_role));
    // 누가 고칠 수 있나 — 작성자 + 공동 편집자(docs/DOC_COEDITORS_DESIGN.md). 이름·id 만. 넣고 빼는 문은 routes/post_editors.
    //   고객에게는 싣지 않는다(우리 쪽 편집 체계) — 고객은 can_edit=false 하나면 된다.
    if (await assertMember(req.user.id, post.business_id, req.user.platform_role === 'platform_admin')) {
      const { listFor } = require('../services/postEditors');
      result.co_editors = await listFor(post);
      result.can_manage_editors = !!(await require('../services/postAccess').canManagePostEditors(req.user.id, post, req.user.platform_role));
      result.signature_visibility_floor = (await require('../services/signatureCore').signatureVisibilityFloor(post)).floor;   // 서명 바닥 — 화면은 이 값으로 «나만 보기» 를 숨긴다
    }
    successResponse(res, result);
  } catch (err) { next(err); }
});

// ─── 생성 ───
// /records/:id (폐지된 옛 경로) → post 로 redirect 용
router.get('/by-record/:recordId', authenticateToken, async (req, res, next) => {
  try {
    const post = await Post.findOne({ where: { q_record_id: Number(req.params.recordId) } });
    if (!post) return errorResponse(res, 'not_found', 404);
    // ★ 멤버십 검사 (Fable 구현 검증 게이트 2026-09-01 지적).
    //   여태 authenticateToken 만 걸려 있어, **다른 워크스페이스**의 record id 를 넣어도
    //   post_id 가 그대로 돌아왔다. 내용은 상세 라우트에서 403 이지만 **그 표가 존재한다는 사실**과
    //   내부 id 가 새어 나간다(id 를 훑으면 남의 워크스페이스에 표가 몇 개 있는지도 알 수 있다).
    //   이 라우트는 폐지된 옛 경로(/records/:id)를 post 로 보내는 리다이렉트 보조라
    //   조회 권한을 따로 둘 이유가 없다 — 같은 워크스페이스 멤버만 통과시킨다.
    //   ★ not_found 검사보다 **뒤에** 두지 않는다면 존재 여부가 응답 코드로 갈리므로,
    //     비멤버에게는 404 와 구별되지 않게 403 을 준다(존재 자체를 알리지 않는다).
    if (!(await assertMember(req.user.id, Number(post.business_id), req.user.platform_role === 'platform_admin'))) {
      return errorResponse(res, 'forbidden', 403);
    }
    successResponse(res, { post_id: post.id });
  } catch (err) { next(err); }
});

router.post('/', authenticateToken, async (req, res, next) => { // audit-exempt: 감사는 행동 계층 post_actions.createPost 가 쓴다(post.create)
  try {
    const { business_id, project_id = null, conversation_id = null, title, content_json = null, category = null, status = 'published', is_pinned = false, parent_post_id = null, kind = 'doc' } = req.body || {};
    if (!business_id || !title) return errorResponse(res, 'business_id/title required', 400);
    // ★ 2026-10-05 — 검증·생성·부수효과(거래 단계·감사·실시간)는 행동 계층 한 곳(services/actions/post_actions.createPost).
    //   AI 에이전트(ChatGPT·Claude)의 create_document 가 같은 함수를 부른다 — 두 벌이면 한쪽에서 감사·실시간이 빠진다.
    //   여기 남은 것은 표 문서의 표 시드뿐이다(표를 먼저 만들어야 문서가 그 id 를 가진다).
    if (!(await assertMember(req.user.id, Number(business_id), req.user.platform_role === 'platform_admin'))) {
      return errorResponse(res, 'forbidden', 403);
    }
    // 표·설문은 아래에서 표를 먼저 만든다 — 거절할 번호면 그 전에 끊는다(D172)
    if (project_id && !(await canUseProject(business_id, project_id, req.user))) return errorResponse(res, 'project_not_found', 404);
    // kind='table' 이면 q_record 자동 생성 — #96: 빈 표가 아니라 기본 컬럼 3개 + 빈 행 1개 시드
    //   (옛: columns 0·rows 0 → 처음부터 설정해야 했음. Irene 결정: 즉시 쓸 수 있는 기본 테이블).
    let qRecordId = null;
    if (kind === 'survey') {
      // 설문 v2 — 문항(칸)을 시드한 q_record. 시작 질문 세트는 services/surveySeeds 한 곳(설계 §8.1)
      const { QRecord } = require('../models');
      const { seedQuestions } = require('../services/surveySeeds');
      const seed = seedQuestions(req.body.question_set, req.user.language === 'en' ? 'en' : 'ko');
      const qrec = await QRecord.create({
        business_id,
        project_id: project_id || null,
        name: String(title).slice(0, 200),
        category,
        columns: seed.columns,
        read_policy: 'all',
        created_by: req.user.id,
        survey_settings: { required: seed.required, hidden: [], help: seed.help, owner_id: req.user.id, anonymous: false, thanks: '' },
      });
      qRecordId = qrec.id;
    }
    if (kind === 'table') {
      const { QRecord, QRecordRow } = require('../models');
      const lang = req.user.language === 'en' ? 'en' : 'ko';
      const L = (ko, en) => (lang === 'en' ? en : ko);
      const colId = () => 'c_' + Math.random().toString(36).slice(2, 10);
      const defaultCols = [
        { id: colId(), name: L('제목', 'Title'), type: 'text', order: 0 },
        { id: colId(), name: L('상태', 'Status'), type: 'select', order: 1,
          options: [L('시작 전', 'Not started'), L('진행 중', 'In progress'), L('완료', 'Done')] },
        { id: colId(), name: L('메모', 'Notes'), type: 'longtext', order: 2 },
      ];
      const qrec = await QRecord.create({
        business_id,
        project_id: project_id || null,
        name: String(title).slice(0, 200),
        category,
        columns: defaultCols,
        read_policy: 'all',
        created_by: req.user.id,
      });
      // 빈 행 1개 — 사용자가 바로 입력 시작 (#96 "기본 테이블이 나와야")
      await QRecordRow.create({ q_record_id: qrec.id, values: {}, position: 0, created_by: req.user.id });
      qRecordId = qrec.id;
    }
    const actor = { kind: 'user', userId: req.user.id, platformRole: req.user.platform_role, req };
    const r = await require('../services/actions/post_actions').createPost(actor, {
      businessId: Number(business_id), projectId: project_id, conversationId: conversation_id, parentPostId: parent_post_id,
      title, contentJson: content_json, category, status, isPinned: is_pinned, kind, vlevel: req.body.vlevel, qRecordId,
      fromActionId: req.body.from_action_id || null,
    });
    if (!r.ok) return errorResponse(res, r.code, r.http || 400);
    const post = r.data.post;
    const full = await Post.findByPk(post.id, {
      include: [
        { model: User, as: 'author', attributes: ['id', 'name', 'name_localized'] },
        { model: Project, attributes: ['id', 'name', 'color'], required: false },
        { model: Conversation, attributes: ['id', 'title', 'display_name'], required: false },
        { model: PostAttachment, as: 'attachments', include: [{ model: File, as: 'file' }] },
      ],
    });
    const out = await require('../services/postAttachmentView').applyViewerAttachments(serialize(full, true), full, req.user);
    if (r.data.warnings?.length) out.warnings = r.data.warnings;
    successResponse(res, out, 'Post created', 201);
  } catch (err) { next(err); }
});

// ─── 문서 복사 (2026-09-22) ───
// POST /api/posts/:id/duplicate  body: { title? }
//
// Irene: *"문서 복사기능이 없네? 일단 문서는 필수니까 복사 넣어줘."*
//
// **복사본은 새 문서다 — 원본의 «이력» 은 따라가지 않는다.**
//   서명 요청·공유 토큰·조회수·확정 상태·고정을 그대로 복제하면, 복사본이 원본인 척하게 된다
//   (서명본이 두 벌이 되고, 살아 있는 공유 링크가 복사본에도 생긴다). 그래서 **본문과 편집 재료만** 옮긴다:
//     따라가는 것 — 제목(복사본 표시) · 본문 · 분류 · 종류 · 프로젝트/대화방 연결 · 공개 범위 · 보안등급 · 첨부 연결
//     따라가지 않는 것 — 서명 요청 · 공유 토큰/만료/비밀번호 · 조회수 · 고정 · 작성자(=지금 사람) · 표 데이터(아래)
// ★ 표(kind='table') 는 `q_record_id` 로 **다른 표에 연결**돼 있다. 그 id 를 그대로 복사하면
//   복사본과 원본이 **같은 표를 공유**해 한쪽에서 고치면 양쪽이 바뀐다. 표 복사는 이번 범위 밖이라
//   복사본은 표 연결 없이 본문만 가져간다(화면이 그 사실을 말한다).
router.post('/:id/duplicate', authenticateToken, async (req, res, next) => {
  try {
    const src = await Post.findByPk(req.params.id);
    if (!src) return errorResponse(res, 'not_found', 404);
    // 읽을 수 있으면 복사할 수 있다 — 본문 조회와 **같은 술어**(canReadPost).
    if (!(await canReadPost(req.user, src))) return errorResponse(res, 'forbidden', 403);
    // 쓰기는 이 워크스페이스 멤버만 — 고객(Client)은 문서를 만들지 못한다.
    if (!(await assertMember(req.user.id, src.business_id, req.user.platform_role === 'platform_admin'))) {
      return errorResponse(res, 'forbidden', 403);
    }

    // 제목 꼬리표는 **업무 복사와 같은 글자**다(`routes/tasks.js` `' (복사)'`) —
    //   같은 뜻에 다른 글자를 쓰면 사용자는 다른 기능으로 읽는다.
    const baseTitle = String(req.body?.title || src.title || '').slice(0, 180);
    const title = req.body?.title ? baseTitle : `${baseTitle} (복사)`.slice(0, 200);
    const copy = await Post.create({
      business_id: src.business_id,
      project_id: src.project_id || null,
      conversation_id: src.conversation_id || null,
      title,
      content_json: src.content_json,
      content_text: src.content_text,
      category: src.category,
      author_id: req.user.id,          // 복사본의 주인은 **복사한 사람**이다
      status: 'published',
      is_pinned: false,
      parent_post_id: src.parent_post_id || null,
      kind: src.kind === 'table' ? 'doc' : src.kind,   // 표는 본문만 (위 주석) · 설문은 아래에서 질문지를 새로 만들어 붙인다
      q_record_id: null,
      vlevel: src.vlevel || 'L3',
      // 지정 멤버(L2 + 명단)도 같이 — 빠지면 «청중 없는 L2» 가 되어 워크스페이스 전체가 본다(2026-09-27 점검).
      target_member_ids: Array.isArray(src.target_member_ids) ? src.target_member_ids : null,
      security_level: src.security_level || null,
    });

    // 설문 v2 — 설문 복사 = 문항(칸)·설명·설정만. 응답 줄·회차·받는 사람·열쇠·규칙은 안 따라간다(«내용만, 이력은 두고 온다»).
    if (src.kind === 'survey' && src.q_record_id) {
      const { QRecord } = require('../models');
      const srcRec = await QRecord.findByPk(src.q_record_id);
      if (srcRec) {
        const st = srcRec.survey_settings && typeof srcRec.survey_settings === 'object' ? srcRec.survey_settings : {};
        const rec = await QRecord.create({
          business_id: src.business_id,
          project_id: src.project_id || null,
          name: title,
          category: srcRec.category,
          columns: Array.isArray(srcRec.columns) ? srcRec.columns : [],
          read_policy: 'all',
          created_by: req.user.id,
          survey_token: null,
          survey_settings: {
            required: st.required || [], hidden: st.hidden || [], help: st.help || {},
            anonymous: !!st.anonymous, thanks: st.thanks || '', owner_id: req.user.id,
          },
        });
        await copy.update({ q_record_id: rec.id });
      } else {
        await copy.update({ kind: 'doc' });
      }
    }

    // 첨부는 **같은 파일을 가리키게** 한다(바이트를 두 번 쓰지 않는다 — dedup 과 같은 생각).
    let attached = 0;
    let skippedLinks = 0;   // 드라이브 «원본 연결» 은 복제본으로 따라가지 않는다
    try {
      const atts = await PostAttachment.findAll({ where: { post_id: src.id }, order: [['sort_order', 'ASC']], include: [{ model: File, as: 'file', attributes: ['id', 'storage_provider'] }] });
      for (const a of atts) {
        if (isDriveLink(a.file)) { skippedLinks += 1; continue; }
        await PostAttachment.create({ post_id: copy.id, file_id: a.file_id, sort_order: a.sort_order || 0 });
        attached += 1;
      }
    } catch (e) { console.warn('[post.duplicate] 첨부 복사 실패', e.message); }

    const full = await Post.findByPk(copy.id, {
      include: [
        { model: User, as: 'author', attributes: ['id', 'name', 'name_localized'] },
        { model: Project, attributes: ['id', 'name', 'color'], required: false },
        { model: Conversation, attributes: ['id', 'title', 'display_name'], required: false },
        { model: PostAttachment, as: 'attachments', include: [{ model: File, as: 'file' }] },
      ],
    });
    require('../services/auditService').logAudit(req, {
      action: 'post.duplicate',
      targetType: 'post',
      targetId: copy.id,
      businessId: copy.business_id,
      newValue: { from_post_id: src.id, title: copy.title, attachments: attached },
    });
    broadcastPost(req, full, 'post:new');
    if (skippedLinks) res.setHeader('X-Drive-Links-Skipped', String(skippedLinks));
    return successResponse(res, await require('../services/postAttachmentView').applyViewerAttachments(serialize(full, true), full, req.user), 'Post duplicated', 201);
  } catch (err) { next(err); }
});

// ─── 자료정리 후속 문서 생성 (Manual / AI) ───
// POST /api/posts/:id/follow-up
//   parent post (category='brief') 의 brief_meta 기반으로 새 post 생성
//   body: { mode: 'manual' | 'ai', kind: 'meeting_note'|'proposal'|'quote'|'contract'|'nda'|'sop'|'custom', title? }
//   응답: { post: serialize() }
router.post('/:id/follow-up', authenticateToken, async (req, res, next) => {
  try {
    const parent = await Post.findByPk(req.params.id);
    if (!parent) return errorResponse(res, 'parent_not_found', 404);
    if (parent.category !== 'brief') return errorResponse(res, 'parent_not_brief', 400);
    if (!(await assertMember(req.user.id, parent.business_id, req.user.platform_role === 'platform_admin'))) {
      return errorResponse(res, 'forbidden', 403);
    }
    if (!(await canReadPost(req.user, parent))) return errorResponse(res, 'parent_not_found', 404);   // 못 보는 브리프의 내용으로 만들지 않는다
    const { mode = 'manual', kind: rawKind, title: rawTitle } = req.body || {};
    const VALID_KINDS = ['meeting_note', 'proposal', 'quote', 'contract', 'nda', 'sop', 'custom'];
    const kind = VALID_KINDS.includes(rawKind) ? rawKind : 'custom';
    if (!['manual', 'ai'].includes(mode)) return errorResponse(res, 'invalid_mode', 400);

    const en = String(req.user.language || '').startsWith('en');
    const kindLabel = (en ? KIND_LABEL_EN : KIND_LABEL_KO)[kind] || kind;
    const title = String(rawTitle || `${kindLabel} — ${parent.title}`).slice(0, 200);

    let contentJson = null;
    let contentText = null;

    if (mode === 'ai') {
      // brief 본문(요약 + timeline + by_file) 을 user_input 으로 → AI 가 후속 문서 작성
      const meta = parent.brief_meta || {};
      const briefSummary = String(meta.summary || '').slice(0, 1500);
      const timelineText = (Array.isArray(meta.timeline) ? meta.timeline : []).slice(0, 30)
        .map((t) => `- ${t.when || ''}: ${t.title || ''} — ${(t.content || '').slice(0, 200)}`).join('\n');
      const byFileText = (Array.isArray(meta.by_file) ? meta.by_file : []).slice(0, 20)
        .map((f) => `[${f.source}]\n요약: ${f.summary || ''}\n${(f.key_points || []).map(p => `• ${p}`).join('\n')}`).join('\n\n');
      const userPrompt = `## 원본 자료정리 요약\n${briefSummary}\n\n${timelineText ? `## 시점별\n${timelineText}\n\n` : ''}${byFileText ? `## 자료별\n${byFileText}\n\n` : ''}## 작성할 문서\n종류: ${KIND_LABEL_KO[kind] || kind}\n제목: ${title}\n위 자료를 바탕으로 ${KIND_LABEL_KO[kind] || kind}를 작성하세요.`;
      // 작성 언어 = 요청한 사람 화면 언어(영어 사용자에게 한국어 문서가 나오던 것 — 2026-12-08)
      const systemPrompt = en
        ? `You are an expert at writing a ${KIND_LABEL_EN[kind] || kind}. Using the material provided, write the document as a ${KIND_LABEL_EN[kind] || kind} in English. Use a formal business tone. Structure conclusions, key points and action items clearly with headings (##) and bullets (-). Write in Markdown.`
        : `당신은 ${KIND_LABEL_KO[kind] || kind} 작성 전문가입니다. 주어진 자료를 바탕으로 ${KIND_LABEL_KO[kind] || kind} 형식의 문서를 한국어로 작성하세요. 문체는 비즈니스 격식체. 결론·핵심·실행 항목이 명확하게 구조화되도록 헤더(##)와 불릿(-) 적절히 사용. 마크다운 형식으로 작성.`;
      const cueOrch = require('../services/cue_orchestrator');
      const result = await cueOrch.generateDocumentDraft(parent.business_id, { systemPrompt, userPrompt, maxTokens: 2500 });
      if (result.error === 'usage_limit_exceeded') {
        return res.status(429).json({ success: false, message: 'cue_limit_exceeded', usage: result.usage });
      }
      if (result.error) return errorResponse(res, result.error, 500);
      // 마크다운 → 단순 TipTap doc 으로 (헤더·문단·리스트 처리)
      contentJson = JSON.stringify(markdownToTipTap(result.content || ''));
      contentText = (result.content || '').slice(0, 10_000);
    }

    const post = await Post.create({
      business_id: parent.business_id,
      project_id: parent.project_id,
      conversation_id: parent.conversation_id,
      title,
      content_json: contentJson,
      content_text: contentText,
      category: kind,
      author_id: req.user.id,
      parent_post_id: parent.id,
      ...require('../services/briefAudience').inheritFrom(parent),   // 범위·명단·보안등급 상속
    });

    require('../services/auditService').logAudit(req, {
      action: 'post.follow_up.create',
      targetType: 'post',
      targetId: post.id,
      businessId: post.business_id,
      newValue: { kind, mode, parent_post_id: parent.id, title },
    });

    const full = await Post.findByPk(post.id, {
      include: [
        { model: User, as: 'author', attributes: ['id', 'name', 'name_localized'] },
        { model: Project, attributes: ['id', 'name', 'color'], required: false },
      ],
    });
    broadcastPost(req, full, 'post:new');
    return successResponse(res, await require('../services/postAttachmentView').applyViewerAttachments(serialize(full, true), full, req.user), 'Follow-up created', 201);
  } catch (err) { next(err); }
});

const KIND_LABEL_KO = {
  meeting_note: '회의록', proposal: '제안서', quote: '견적서',
  contract: '계약서', nda: 'NDA', sop: '운영 가이드', custom: '문서',
};
// 영어 사용자용(2026-12-08 외국인 사용성) — 후속 문서 제목·AI 작성 언어가 늘 한국어였다.
const KIND_LABEL_EN = {
  meeting_note: 'Meeting notes', proposal: 'Proposal', quote: 'Quote',
  contract: 'Contract', nda: 'NDA', sop: 'SOP', custom: 'Document',
};


// ─── 자료정리에서 파생된 후속 문서 목록 ───
// GET /api/posts/:id/children
//   parent post 가 brief 일 때 children (parent_post_id = :id) 반환. 양방향 링크 표시용.
router.get('/:id/children', authenticateToken, async (req, res, next) => {
  try {
    const parent = await Post.findByPk(req.params.id);
    if (!parent) return errorResponse(res, 'not_found', 404);
    if (!(await assertMember(req.user.id, parent.business_id, req.user.platform_role === 'platform_admin'))) {
      return errorResponse(res, 'forbidden', 403);
    }
    const all = await Post.findAll({
      where: { parent_post_id: parent.id },
      include: [{ model: User, as: 'author', attributes: ['id', 'name', 'name_localized'] }],
      order: [['created_at', 'DESC']],
    });
    // 하위 문서도 **한 장씩 읽기 권한**으로 거른다 — 멤버라는 이유로 남의 «나만 보기» 문서 제목·작성자가
    //   보였다(2026-10-09 보안점검). 본문 조회와 같은 술어(canReadPost).
    const children = [];
    for (const c of all) if (await canReadPost(req.user, c)) children.push(c);
    const items = children.map(c => ({
      id: c.id, title: c.title, category: c.category, created_at: c.created_at,
      author: c.author ? { id: c.author.id, name: c.author.name } : null,
    }));
    await applyMemberDisplayName(items, parent.business_id, ['author']);
    return successResponse(res, items);
  } catch (err) { next(err); }
});

// ─── 자료정리 (Brief) — 텍스트·파일 여러 개 → AI 통합 정리 → Post 생성 ───
// POST /api/posts/brief
//   body: { business_id, project_id?, conversation_id?, title, text_blocks: string[], attached_file_ids: number[] }
//   응답: { post, brief_meta, recommended_next_kind, recommended_next_reason }
//   한도 초과 시 429 + { usage }
router.post('/brief', authenticateToken, async (req, res, next) => {
  try {
    const {
      business_id, project_id = null, conversation_id = null,
      title, text_blocks = [], attached_file_ids = [], attached_post_ids = [],
    } = req.body || {};
    if (!business_id) return errorResponse(res, 'business_id required', 400);
    if (!title || !String(title).trim()) return errorResponse(res, 'title required', 400);
    if (!(await assertMember(req.user.id, Number(business_id), req.user.platform_role === 'platform_admin'))) {
      return errorResponse(res, 'forbidden', 403);
    }
    if (project_id && !(await require('../services/projectGate').findVisibleProject(business_id, project_id, req.user))) return errorResponse(res, 'project_not_found', 404);
    // 대화방도 같은 워크스페이스 것만 — 문서 생성(post_actions)과 같은 검사(2026-10-09 보안점검).
    if (conversation_id) {
      const { Conversation } = require('../models');
      const c = await Conversation.findOne({ where: { id: conversation_id, business_id }, attributes: ['id', 'business_id', 'project_id', 'client_id', 'channel_type'] });
      if (!c || !(await require('../middleware/access_scope').canAccessConversation(req.user.id, c))) return errorResponse(res, 'invalid conversation_id', 400);
    }
    const blocks = Array.isArray(text_blocks) ? text_blocks.filter(t => typeof t === 'string') : [];
    const fileIds = Array.isArray(attached_file_ids)
      ? attached_file_ids.map(Number).filter(Number.isFinite)
      : [];
    const postIds = Array.isArray(attached_post_ids)
      ? attached_post_ids.map(Number).filter(Number.isFinite)
      : [];
    if (blocks.length === 0 && fileIds.length === 0 && postIds.length === 0) {
      return errorResponse(res, 'at least one text block, file, or post required', 400);
    }
    // 원본은 **부른 사람이 볼 수 있는 것만** — 남의 «나만 보기» 파일·문서 본문이 LLM 요약을 거쳐
    //   팀 문서로 저장될 수 있었다(2026-09-27 점검). 파일·문서 각자의 읽기 술어를 쓴다.
    for (const f of (fileIds.length ? await File.findAll({ where: { id: fileIds, business_id: Number(business_id), deleted_at: null } }) : [])) {
      if (!(await require('../middleware/imageViewer').canUserSeeFile(req.user.id, req.user.platform_role, f)) || !(await require('../services/mailAttachmentFiles').mailGateOk(Number(business_id), req.user, f.id))) return errorResponse(res, 'file_not_found', 404);
    }
    for (const sp of (postIds.length ? await Post.findAll({ where: { id: postIds, business_id: Number(business_id) } }) : [])) {
      if (!(await canReadPost(req.user, sp))) return errorResponse(res, 'post_not_found', 404);
    }
    if (await require('../services/driveLink').rejectLinks(fileIds, 'brief')) return errorResponse(res, 'drive_link_not_allowed', 400, 'drive_link_not_allowed');
    const briefSvc = require('../services/brief_service');
    let result;
    try {
      result = await briefSvc.buildAndCreatePost({
        business_id: Number(business_id),
        project_id: project_id || null,
        conversation_id: conversation_id || null,
        title,
        text_blocks: blocks,
        attached_file_ids: fileIds,
        attached_post_ids: postIds,
        created_by: req.user.id,
        lang: req.user.language,
      });
    } catch (e) {
      if (e.message === 'cue_limit_exceeded') {
        return res.status(429).json({ success: false, message: 'cue_limit_exceeded', usage: e.usage });
      }
      throw e;
    }
    require('../services/auditService').logAudit(req, {
      action: 'post.brief.create',
      targetType: 'post',
      targetId: result.post.id,
      businessId: result.post.business_id,
      newValue: {
        title: result.post.title,
        view_kind: result.brief_meta?.view_kind,
        timeline_count: result.brief_meta?.timeline_count,
        recommended_next_kind: result.recommended_next_kind,
      },
    });
    // N+41: brief post 도 일반 post 와 동일하게 socket broadcast.
    // PostsPage / BriefViewerPage 가 다른 사용자 액션 즉시 반영. CLAUDE.md 16번.
    try {
      broadcastPost(req, result.post, 'post:new');
    } catch (e) { console.warn('[brief broadcast]', e.message); }
    return successResponse(res, {
      post_id: result.post.id,
      title: result.post.title,
      brief_meta: result.brief_meta,
      recommended_next_kind: result.recommended_next_kind,
      recommended_next_reason: result.recommended_next_reason,
    }, 'Brief created', 201);
  } catch (err) { next(err); }
});

// ─── 수정 ───
// 권한: 작성자(author) 또는 owner/platform_admin 만.
router.put('/:id', authenticateToken, async (req, res, next) => {
  try {
    // 서명 잠금 — 판정은 services/signatureLock 단일 착지점. 본문 수정(자동저장도 이 라우트를 쓴다).
    if (await blockIfSigned(res, req.params.id)) return;
    const post = await Post.findByPk(req.params.id);
    if (!post) return errorResponse(res, 'not_found', 404);
    if (!(await assertMember(req.user.id, post.business_id, req.user.platform_role === 'platform_admin'))) {
      return errorResponse(res, 'forbidden', 403);
    }
    // 볼 수 있으면 고칠 수 있다 — 공개 범위와 같은 축. (L1 개인 문서는 작성자만)
    if (!(await canEditPost(req.user.id, post, req.user.platform_role))) {
      return errorResponse(res, 'post_edit_forbidden', 403);
    }
    // #252 낙관적 잠금 — 자동저장이 붙으면 PUT 빈도가 수십 배로 뛴다. 잠금이 없으면
    //   내 자동저장이 그 사이 남이 저장한 본문을 통째로 덮어쓴다(last-write-wins).
    //   클라이언트가 편집 시작 시점의 updated_at 을 같이 보내고, 서버 것과 다르면 409.
    //   프론트는 409 를 받으면 자동저장을 멈추고 배너로 알린다 — 조용히 덮지 않는다.
    if (req.body.base_updated_at) {
      const base = new Date(req.body.base_updated_at).getTime();
      const cur = new Date(post.updated_at || post.updatedAt).getTime();
      // ★ 밀리초까지 비교된다 — posts.updated_at 은 DATETIME(3) 이다(models/Post.js 참조).
      //   초 정밀도(DATETIME)면 "같은 초 안의 두 저장" 이 base == cur 로 통과해 남의 글을 덮는다.
      //   editor_id 로 구분하려던 시도는 틀렸다: 남이 오래 전에 편집한 문서를 처음 여는 정상 케이스와
      //   구분이 안 돼 모든 타인 문서 편집이 거짓 409 가 된다. 정밀도 자체를 올려야 풀린다.
      if (Number.isFinite(base) && Number.isFinite(cur) && base < cur) {
        // ★ **마지막으로 저장한 사람이 누구인지 같이 준다.**
        //   이 잠금은 "남의 저장을 덮지 않는다" 가 목적인데, 실제로는 **혼자 쓰는 중에도** 자주 터졌다
        //   (Irene 2026-08-20 운영 신고: "나만 수정중인데"). 내 저장으로 서버가 앞서 나간 것이면
        //   충돌이 아니라 **내 기준이 낡은 것**이므로, 클라이언트가 기준을 갱신하고 한 번 재시도하면 된다.
        //   판정 근거를 서버가 주지 않으면 클라이언트는 "남" 과 "나" 를 구별할 수 없어 막힌다.
        const lastEditor = post.editor_id || post.author_id;
        return res.status(409).json({
          success: false, code: 'stale_edit',
          message: '다른 사람이 이 문서를 수정했습니다. 새로고침 후 이어서 작성해 주세요.',
          data: {
            current_updated_at: post.updated_at || post.updatedAt,
            last_editor_id: lastEditor,
            by_me: lastEditor === req.user.id,
          },
        });
      }
    }
    // 자동저장 PUT — 타이핑 중이라는 뜻. 감사 로그·거래 stage 는 명시 저장에서만 발화한다
    //   (안 그러면 글 하나 쓰는 동안 audit_logs 에 수십 row 가 쌓이고 stage 가 흔들린다).
    // 옛 화면 보호(2026-11-16 차트 블록 · Fable 설계 6) — 배포 전 번들은 차트 노드를 몰라 문서를 빈 본문으로 그린다.
    //   그 화면이 저장하면 차트와 본문이 통째로 지워진다(실측: 옛 번들에서 차트 문서 보기·편집 모두 빈 화면).
    //   새 화면은 updatePost 가 editor_nodes 를 싣는다. 보호 노드가 있는 문서에 그 표시 없이 본문을 쓰면 막는다(새로고침 안내).
    if (req.body.content_json !== undefined && post.content_json) {
      const stored = String(post.content_json);
      const known = Array.isArray(req.body.editor_nodes) ? req.body.editor_nodes : [];
      const missing = GUARDED_NODES.filter((n) => stored.includes(`"type":"${n}"`) && !known.includes(n));
      if (missing.length) {
        return res.status(409).json({ success: false, code: 'editor_outdated', message: '화면이 옛 버전이라 이 문서를 저장할 수 없습니다. 새로고침 후 다시 편집해 주세요.' });
      }
    }
    const isAutosave = req.body.autosave === true;
    const patch = {};
    if (req.body.title !== undefined) patch.title = String(req.body.title).slice(0, 200);
    if (req.body.content_json !== undefined) {
      patch.content_json = req.body.content_json ? JSON.stringify(req.body.content_json) : null;
      patch.content_text = extractText(req.body.content_json);
    }
    if (req.body.category !== undefined) patch.category = req.body.category;
    if (req.body.status !== undefined) patch.status = req.body.status;
    if (req.body.is_pinned !== undefined) patch.is_pinned = !!req.body.is_pinned;
    // N+72-7 — 표 ↔ 문서 kind 전환 (사용자 호소)
    // 표 → 문서: q_record 가 비어있으면 자유, 컬럼/행 있으면 force_kind_change=true 필요
    // 문서 → 표: 자유 — 빈 q_record 자동 생성
    // 설문 v2 — 표 ↔ 설문은 같은 q_record 라 종류만 바꾼다(데이터 이동 없음 — 옛 «표에서 켠 설문» 의 «설문으로 전환»).
    //   설문 → 문서는 표 → 문서와 같은 확인. 단 보낸 회차가 있으면 막는다(회차·받는 사람 기록이 질문지를 가리킨다).
    if (req.body.kind !== undefined && ['doc', 'table', 'survey'].includes(req.body.kind) && req.body.kind !== post.kind) {
      const { QRecord } = require('../models');
      const pair = `${post.kind}>${req.body.kind}`;
      if ((pair === 'table>survey' || pair === 'survey>table') && post.q_record_id) {
        patch.kind = req.body.kind;
      } else if (req.body.kind === 'doc' && (post.kind === 'table' || post.kind === 'survey') && post.q_record_id) {
        if (post.kind === 'survey') {
          const { SurveyIssue } = require('../models');
          if (await SurveyIssue.count({ where: { q_record_id: post.q_record_id } })) return errorResponse(res, 'survey_has_rounds', 409);
        }
        const qrec = await QRecord.findByPk(post.q_record_id);
        const hasContent = qrec && Array.isArray(qrec.columns) && qrec.columns.length > 0;
        if (hasContent && !req.body.force_kind_change) {
          return errorResponse(res, '표에 컬럼/데이터가 있습니다. 문서로 변경 시 모두 사라집니다. 확인 후 다시 시도해주세요. (force_kind_change=true)', 409);
        }
        // q_record 제거 + post 분리
        if (qrec) await qrec.destroy().catch(() => null);
        patch.kind = 'doc';
        patch.q_record_id = null;
      } else if (req.body.kind === 'survey' && post.kind === 'doc') {
        const qrec = await QRecord.create({
          business_id: post.business_id,
          project_id: post.project_id,
          name: String(req.body.title || post.title).slice(0, 200),
          category: req.body.category || post.category,
          columns: [],
          read_policy: 'all',
          created_by: req.user.id,
          survey_settings: { required: [], hidden: [], help: {}, owner_id: req.user.id, anonymous: false, thanks: '' },
        });
        patch.kind = 'survey';
        patch.q_record_id = qrec.id;
      } else if (req.body.kind === 'table' && post.kind === 'doc') {
        const qrec = await QRecord.create({
          business_id: post.business_id,
          project_id: post.project_id,
          name: String(req.body.title || post.title).slice(0, 200),
          category: req.body.category || post.category,
          columns: [],
          read_policy: 'all',
          created_by: req.user.id,
        });
        patch.kind = 'table';
        patch.q_record_id = qrec.id;
      }
    }
    // 공개 범위 변경 (visibility — vlevel)
    if (req.body.vlevel !== undefined && ['L1', 'L2', 'L3', 'L4'].includes(req.body.vlevel)) {
      // 공개 범위 = /:id/visibility 와 같은 사람(작성자 ∨ owner ∨ platform_admin) — 공동 편집자는 고칠 수 있어도 범위는 못 바꾼다
      //   (2026-10-23 Fable 완료 검증 FAIL ①: 이 문으로 공동 편집자가 L4 로 넓히고 L1 로 닫았다). 저장 때 같은 값을 다시 싣는 것은 통과.
      if (req.body.vlevel !== post.vlevel && !(await canMovePostProject(req.user.id, post, req.user.platform_role))) {
        return errorResponse(res, 'post_visibility_forbidden', 403, 'post_visibility_forbidden');
      }
      if (req.body.vlevel !== post.vlevel && await require('../services/signatureCore').blockIfBelowSignatureFloor(res, post, req.body.vlevel)) return;   // 서명 바닥
      // 외부 공개(L4)는 보안등급을 본다 — /visibility 라우트와 같은 게이트(이 문으로는 우회됐다).
      if (req.body.vlevel === 'L4' && blocksExternalShare(post)) {
        return errorResponse(res, 'security_level_blocks_share', 403, 'security_level_blocks_share');
      }
      patch.vlevel = req.body.vlevel;
      // 좁히면 이미 나간 링크를 끊는다(services/share_helper.shareOffPatch).
      const sh = require('../services/share_helper');
      if (sh.narrowsShare(req.body.vlevel)) Object.assign(patch, sh.shareOffPatch(post));
    }
    // 다른 post 연결 — **양방향**(services/postLinks). 같은 워크스페이스 · 거는 사람이 볼 수 있는 문서만.
    //   이미 걸려 있던 연결은 이 사람이 못 보더라도 남긴다(다른 사람이 건 연결을 조용히 지우지 않는다).
    let linkChange = null;
    if (req.body.linked_post_ids !== undefined) {
      linkChange = await postLinks.resolveLinkChange({
        post, user: req.user, requested: req.body.linked_post_ids, base: req.body.linked_base_ids,
        canRead: canReadPost, Post,
      });
      patch.linked_post_ids = linkChange.next;
    }
    if (req.body.project_id !== undefined) {
      const pid = req.body.project_id;
      // 프로젝트 옮기기 = 공개 범위 축(작성자 ∨ owner ∨ platform_admin) — 공동 편집자에게 주지 않는다(옮기면 그 프로젝트 사람들에게 보인다).
      //   편집 화면은 저장 때 지금 값을 그대로 다시 싣으므로 **값이 바뀔 때만** 본다.
      const nextPid = (pid === null || pid === '') ? null : Number(pid);
      if ((nextPid || null) !== (post.project_id ? Number(post.project_id) : null)
        && !(await canMovePostProject(req.user.id, post, req.user.platform_role))) {
        return errorResponse(res, 'post_move_forbidden', 403);
      }
      if (pid === null || pid === '') {
        patch.project_id = null;
      } else {
        if (!(await canUseProject(post.business_id, pid, req.user, post.project_id))) return errorResponse(res, 'project_not_found', 404);
        patch.project_id = nextPid;
      }
    }
    if (req.body.conversation_id !== undefined) {
      const cid = req.body.conversation_id;
      if (cid === null || cid === '') {
        patch.conversation_id = null;
      } else {
        const conv = await Conversation.findOne({ where: { id: Number(cid), business_id: post.business_id } });
        // 볼 수 있는 방에만 붙인다 — 사적 대화방은 참여자만(2026-10-09 D3).
        if (!conv || !(await require('../middleware/access_scope').canAccessConversation(req.user.id, conv))) return errorResponse(res, 'invalid conversation_id', 400);
        patch.conversation_id = conv.id;
      }
    }
    patch.editor_id = req.user.id;
    const oldSnapshot = { title: post.title, category: post.category, status: post.status, project_id: post.project_id, is_pinned: post.is_pinned };
    // draft → published 승격은 사용자 입장에서 "문서를 만든" 순간이다. draft 생성 시점의
    //   post.create 를 억제했으므로(타이핑 중이었다), 여기서 create 로 기록해야 감사 기록에
    //   구멍이 안 생긴다 — "모든 CUD 는 AuditLog" 운영 정책.
    const isPromotion = post.status === 'draft' && patch.status === 'published';
    // 처음 버전 — 기록이 없는 문서는 고치기 직전 내용을 먼저 남긴다(첫 수정도 되돌릴 수 있게).
    if (post.status !== 'draft' && (patch.title !== undefined || patch.content_json !== undefined || patch.category !== undefined)) {
      try { await require('../services/postRevisions').ensureBaselineRevision(post); }
      catch (e) { console.warn('[postRevisions] baseline', e.message); }
    }
    await post.update(patch);
    // 상대 문서에도 연결을 맞춘다 — 걸면 같이 걸리고 끊으면 같이 끊긴다. 열어 둔 화면이 다시 읽게 신호만.
    if (linkChange) {
      const mirrored = await postLinks.mirrorLinkChange(post, linkChange, Post);
      for (const other of mirrored) if (other.status !== 'draft') broadcastPost(req, other, 'post:updated');
    }
    // 버전 기록 — 자동저장이든 명시 저장이든 남긴다(서비스가 합치기·상한을 담당).
    //   실패해도 저장 자체는 성공시킨다. 다만 삼키지 말고 로그로 드러낸다.
    if (patch.title !== undefined || patch.content_json !== undefined || patch.category !== undefined) {
      try {
        await require('../services/postRevisions').recordRevision({
          post, editorUserId: req.user.id, source: isAutosave ? 'autosave' : 'manual',
        });
      } catch (e) { console.warn('[postRevisions]', e.message); }
    }
    if (!isAutosave) {
      require('../services/auditService').logAudit(req, {
        action: isPromotion ? 'post.create' : 'post.update',
        targetType: 'post',
        targetId: post.id,
        businessId: post.business_id,
        oldValue: oldSnapshot,
        newValue: { ...oldSnapshot, ...patch, content_json: undefined, content_text: undefined },  // 본문은 audit 에 안 담음 (revision 별도)
      });
    }
    const full = await Post.findByPk(post.id, {
      include: [
        { model: User, as: 'author', attributes: ['id', 'name', 'name_localized'] },
        { model: User, as: 'editor', attributes: ['id', 'name'], required: false },
        { model: Project, attributes: ['id', 'name', 'color'], required: false },
        { model: Conversation, attributes: ['id', 'title', 'display_name'], required: false },
        { model: PostAttachment, as: 'attachments', include: [{ model: File, as: 'file' }] },
      ],
    });
    // Phase D+1: stage 자동 진행 (status/category 변경 가능성). 자동저장은 제외 — 위 주석 참조.
    if (full?.project_id && !isAutosave) require('../services/projectStageEngine').onPostChanged(full.id).catch(() => null);
    // draft 는 작성자만 볼 수 있으므로 broadcast 하지 않는다(받는 쪽은 어차피 목록에서 못 본다).
    //   draft → published 승격 PUT 은 status 가 바뀌었으므로 아래 조건을 통과해 정상 발화한다.
    if (full?.status !== 'draft') broadcastPost(req, full, 'post:updated');
    // 업무 «결과물 액션» — 임시저장 문서가 발행되는 순간 «작성 중» 액션을 완료로(services/taskActionItems)
    if (isPromotion) await require('../services/taskActionItems').onPostPublished(full, req.user.id);
    const outPut = await require('../services/postAttachmentView').applyViewerAttachments(serialize(full, true), full, req.user);
    // 보기 화면이 저장 응답을 그대로 쓰므로 «업무:» 칩도 같이 싣는다(조회와 같은 함수 — 보는 사람 기준)
    outPut.linked_tasks = await require('../services/taskActionItems').linkedTasksOf('post', full.id, { id: req.user.id, platform_role: req.user.platform_role }, full.business_id);
    successResponse(res, outPut, 'Post updated');
  } catch (err) { next(err); }
});

// ─── Visibility 변경 (사이클 N+9 → N+67 L4 통일) ───
// PUT /api/posts/:id/visibility  body: { level: 'L1'|'L2'|'L3'|'L4', project_id? }
// L2 → project_id 필수. L4 → share_token 자동 발급 (없으면). 권한: author 본인 또는 workspace owner/admin
router.put('/:id/visibility', authenticateToken, async (req, res, next) => {
  try {
    const { level, project_id, target_member_ids } = req.body || {};
    if (!['L1', 'L2', 'L3', 'L4'].includes(level)) return errorResponse(res, 'invalid_level', 400);
    const post = await Post.findByPk(req.params.id);
    if (!post) return errorResponse(res, 'not_found', 404);
    const scope = await getUserScope(req.user.id, post.business_id, req.user.platform_role);
    const isAuthor = post.author_id === req.user.id;
    const isOwner = scope.isOwner || scope.isPlatformAdmin;
    if (!isAuthor && !isOwner) return errorResponse(res, 'forbidden', 403);
    // ★ 볼 수 없는 문서의 공개 범위는 대표도 못 바꾼다(남의 나만 보기·명단 밖 특정 멤버 — 2026-12-15 ADMIN_VISIBILITY).
    if (!isAuthor && !(await require('../middleware/access_scope').postLevelAllows(req.user.id, post, scope))) return errorResponse(res, 'forbidden', 403);

    // ★ 운영 (Irene 2026-08-28): "프로젝트 > 문서에 왜 나만보기는 안나와? 보기표시 하고 나오긴 해야지."
    //   옛 코드는 L1/L3/L4 로 바꿀 때 project_id 를 **null 로 지웠다.** 그래서 프로젝트 문서를
    //   '나만보기' 로 바꾸는 순간 그 문서가 프로젝트에서 통째로 빠져나가, 목록(where project_id=?)에
    //   영영 안 걸렸다. 본인조차 못 찾는다.
    //   두 축을 섞어 쓴 것이 원인이다:
    //     · vlevel     = **누가 보는가**(공개 범위)
    //     · project_id = **어디에 속하는가**(소속)
    //   공개 범위를 좁힌다고 소속이 사라질 이유가 없다. 소속은 유지하고 범위만 바꾼다.
    //   L2 만 예외로 project_id 가 **필수**다 — 그때는 프로젝트가 곧 청중이기 때문이다.
    //   (목록에는 이미 RowVisChip 으로 공개 범위가 표시된다 = "보기표시 하고 나오긴 해야지")
    let nextProjectId = post.project_id, nextTargets;   // nextTargets undefined = 명단 안 바꿈
    if (level === 'L2') {
      if (project_id) nextProjectId = Number(project_id);
      // L2 «특정 멤버» — 소속 프로젝트는 그대로 두고 명단이 이긴다(파일 routes/files.js 와 같은 규칙 · 2027-01-02). 전엔 프로젝트 문서면 명단을 버려
      //   «특정 멤버» 를 골라도 프로젝트 전체에 열렸다. 서명자는 서버가 합친다(signatureCore.planPostL2Members).
      if (!project_id && Array.isArray(target_member_ids) && target_member_ids.length > 0) {
        if (!(nextTargets = await require('../services/signatureCore').planPostL2Members(post, target_member_ids))) return errorResponse(res, 'invalid_target_members', 400);
      } else if (!nextProjectId) return errorResponse(res, 'project_id_required_for_L2', 400);
    } else if (project_id !== undefined) {
      // 호출자가 명시적으로 넘긴 경우만 소속 변경 (null 을 주면 '프로젝트에서 빼기')
      nextProjectId = project_id === null ? null : Number(project_id);
    }
    // 소속을 바꾸면 볼 수 있는 프로젝트여야 한다 — 없는 번호와 같은 답(projectGate, D167)
    if (nextProjectId && Number(nextProjectId) !== Number(post.project_id || 0) && !(await require('../services/projectGate').findVisibleProject(post.business_id, nextProjectId, req.user))) return errorResponse(res, 'project_not_found', 404);
    if (await require('../services/signatureCore').blockIfBelowSignatureFloor(res, post, level)) return;   // 서명 바닥 — 누구도 L1 로 못 좁힌다
    // D4 #62 — 보안등급 게이트: 일반 외 문서는 L4(외부 공개) 전환 차단
    if (level === 'L4' && blocksExternalShare(post)) return errorResponse(res, 'security_level_blocks_share', 403, 'security_level_blocks_share');
    // 명단은 사람이 «특정 멤버» 를 고를 때만 남는다 — 다른 단계(특정 프로젝트·나만·워크스페이스·외부)를 직접 고르면 지운다
    //   (2026-12-15 ADMIN_VISIBILITY — 남은 옛 명단이 «명단이 이긴다» 로 프로젝트 문서를 조용히 좁히지 않게).
    const patch = { vlevel: level, project_id: nextProjectId, target_member_ids: nextTargets || null };
    // 좁히면(L1·L2) 이미 나간 링크를 끊는다 — 달력과 같은 규칙(services/share_helper.shareOffPatch).
    {
      const sh = require('../services/share_helper');
      if (sh.narrowsShare(level)) Object.assign(patch, sh.shareOffPatch(post));
    }
    // N+67 — L4 선택 시 share_token 자동 발급 (없으면)
    if (level === 'L4' && !post.share_token) {
      const crypto = require('crypto');
      patch.share_token = crypto.randomBytes(24).toString('base64url');
      patch.shared_at = new Date();
    }
    const prevVlevel = post.vlevel;   // 감사용 — 바꾸기 전 등급
    // ★ silent — 공유·공개 범위·보안등급은 **본문 저장이 아니다.** updated_at 을 올리면 편집 중인 사람의
    //   다음 자동저장이 낙관적 잠금(base_updated_at)에 걸려 «다른 사람이 저장했어요» 가 뜬다 — editor_id 도
    //   안 바뀌므로 by_me=false 다(2026-10-22 Irene «혼자 수정 중인데 떠» · 공유 링크 만들기·끄기로 재현).
    await post.update(patch, { silent: true });
    // «나만 보기» 로 바꾸면 이 문서의 열람 요청(대기·승인)을 닫는다(services/accessGrants)
    if (level === 'L1') await require('../services/accessGrants').closeForPrivate(post.business_id, 'post', post.id).catch(() => {});
    broadcastPost(req, post, 'post:updated');
    // 감사 — 공개 범위가 바뀐다(L4 면 공유 토큰이 자동 발급된다, AUDIT_GAPS 1순위). 토큰은 싣지 않는다.
    require('../services/auditService').logAudit(req, { action: 'post.visibility_change', targetType: 'post', targetId: post.id, businessId: post.business_id,
      oldValue: { vlevel: prevVlevel }, newValue: { vlevel: level, project_id: nextProjectId, shared: !!post.share_token, ...(nextTargets ? { target_member_ids: nextTargets } : {}) } });
    successResponse(res, { id: post.id, vlevel: level, project_id: nextProjectId, share_token: post.share_token, target_member_ids: Array.isArray(post.target_member_ids) ? post.target_member_ids : null });
  } catch (err) { next(err); }
});

// ─── 삭제 ───
// 권한: 작성자(author) 또는 owner/platform_admin 만.
router.delete('/:id', authenticateToken, async (req, res, next) => {
  try {
    // 서명 잠금 — 삭제되면 서명 페이지가 entity_missing 404 가 된다(서명 대상 소멸).
    if (await blockIfSigned(res, req.params.id)) return;
    const post = await Post.findByPk(req.params.id);
    if (!post) return errorResponse(res, 'not_found', 404);
    if (!(await assertMember(req.user.id, post.business_id, req.user.platform_role === 'platform_admin'))) {
      return errorResponse(res, 'forbidden', 403);
    }
    const isPlatformAdmin = req.user.platform_role === 'platform_admin';
    const isAuthor = post.author_id === req.user.id;
    let isOwner = false;
    if (!isAuthor && !isPlatformAdmin) {
      const bm = await BusinessMember.findOne({ where: { business_id: post.business_id, user_id: req.user.id }, attributes: ['role'] });
      isOwner = bm?.role === 'owner';
    }
    if (!isAuthor && !isOwner && !isPlatformAdmin) {
      return errorResponse(res, '작성자 또는 오너만 문서를 삭제할 수 있습니다', 403);
    }
    // ★ 볼 수 없는 문서는 대표도 못 지운다(2026-12-15 ADMIN_VISIBILITY · 관리 행위 중 볼 수 없는 것은 수정·삭제도 못 한다).
    if (isOwner && !isAuthor) {
      const as = require('../middleware/access_scope');
      if (!(await as.postLevelAllows(req.user.id, post, await as.getUserScope(req.user.id, post.business_id, req.user.platform_role)))) return errorResponse(res, 'forbidden', 403);
    }
    const snapshot = { title: post.title, category: post.category, status: post.status, project_id: post.project_id };
    // ★ 첨부는 여기서 지우지 않는다. 여긴 휴지통행이다 — 지우면 복원해도 첨부가 사라진 문서가 된다.
    //   첨부 조회는 문서를 거치므로 휴지통에 있는 동안 노출되지 않는다.
    //   실제 제거는 영구삭제 경로(routes/content_trash.js)가 한다.
    // 휴지통 보관 만료일을 삭제 시점에 박는다 — 화면이 이 날짜를 보여주므로 나중에
    //   플랜이 낮아져도 앞당기지 않는다(retentionPolicy 래칫 업). 못 읽으면 NULL.
    try {
      const { stampFor } = require('../services/retentionPolicy');
      const pa = await stampFor(post.business_id, 'trash');
      if (pa) await post.update({ purge_after: pa });
    } catch { /* 스탬프 실패가 삭제를 막지 않는다 */ }
    const snapForBroadcast = { id: post.id, business_id: post.business_id, project_id: post.project_id };
    await post.destroy();
    require('../services/auditService').logAudit(req, {
      action: 'post.delete',
      targetType: 'post',
      targetId: post.id,
      businessId: post.business_id,
      oldValue: snapshot,
    });
    broadcastPost(req, snapForBroadcast, 'post:deleted');
    successResponse(res, null, 'Post deleted');
  } catch (err) { next(err); }
});

// ─── 첨부 연결 (기존 파일) ───
// POST /api/posts/:id/attachments  body: { file_ids: number[] }
router.post('/:id/attachments', authenticateToken, async (req, res, next) => { // audit-exempt: 감사는 행동 계층 post_actions.attachFiles 가 쓴다(post.attachment_add)
  try {
    // 판정·생성·감사·실시간은 행동 계층 한 곳(services/actions/post_actions.attachFiles) — AI 에이전트 upload_file 이 같은 함수를 쓴다.
    //   서명 잠금 · 멤버 · 읽을 수 있는 문서 · 볼 수 있는 파일(2026-09-27 점검 기준 그대로).
    const fileIds = Array.isArray(req.body?.file_ids) ? req.body.file_ids.map(Number).filter(Boolean) : [];
    if (fileIds.length === 0) return errorResponse(res, 'file_ids required', 400);
    const actor = { kind: 'user', userId: req.user.id, platformRole: req.user.platform_role, req };
    const r = await require('../services/actions/post_actions').attachFiles(actor, { postId: Number(req.params.id), fileIds });
    if (!r.ok) {
      if (r.code === 'post_locked_by_signature') return blockIfSigned(res, req.params.id);   // 409 응답 모양은 종전 그대로
      return errorResponse(res, r.code, r.http || 400);
    }
    successResponse(res, r.data.created, `${r.data.created.length} attached`);
  } catch (err) { next(err); }
});

// ─── 첨부 해제 ───
router.delete('/:id/attachments/:attId', authenticateToken, async (req, res, next) => {
  try {
    // 서명 잠금 — 판정은 services/signatureLock 단일 착지점. 별첨 삭제.
    if (await blockIfSigned(res, req.params.id)) return;
    const att = await PostAttachment.findByPk(req.params.attId);
    if (!att) return errorResponse(res, 'not_found', 404);
    const post = await Post.findByPk(att.post_id);
    if (!post || post.id !== Number(req.params.id)) return errorResponse(res, 'mismatch', 400);
    if (!(await assertMember(req.user.id, post.business_id, req.user.platform_role === 'platform_admin'))) {
      return errorResponse(res, 'forbidden', 403);
    }
    // 첨부는 문서의 일부 — 떼는 것도 편집이다(2026-10-23 공동 편집자 설계. 전엔 멤버이기만 하면 남의 문서 첨부를 뗄 수 있었다).
    if (!(await canEditPost(req.user.id, post, req.user.platform_role))) return errorResponse(res, 'post_edit_forbidden', 403);
    await att.destroy();
    require('../services/auditService').logAudit(req, { action: 'post.attachment_remove', targetType: 'post', targetId: post.id, businessId: post.business_id, oldValue: { attachment_id: att.id, file_id: att.file_id } });
    broadcastPost(req, post, 'post:updated');
    successResponse(res, null, 'Detached');
  } catch (err) { next(err); }
});

// ─── 에디터 인라인 이미지 업로드 ───
// POST /api/posts/editor-image  multipart 'file' + body/query.business_id
// 사이클 N+9 통합: 인라인 이미지도 표준 File 테이블에 등록 (Q file 메뉴 노출 + share-link
// 인프라 + visibility/quota 일관 적용). business_id 없으면 legacy 동작 (DB row 없음).
// 응답: { url, file_id?, download_url? }
router.post('/editor-image', authenticateToken, (req, res, next) => {
  editorImageUpload.single('file')(req, res, async (err) => {
    try {
      if (err) return errorResponse(res, err.message || 'upload_failed', 400);
      if (!req.file) return errorResponse(res, 'file_required', 400);

      // #97 — 본문 표시용은 리사이즈본 (?w=1600). 원본은 파라미터 없이 접근 가능.
      const url = `/api/posts/editor-image/${req.file.filename}?w=1600`;
      // ★ 운영 #378 잔여 — business_id 가 없으면 **File 행 없이** 통과시키던 자리다.
      //   그렇게 올라간 이미지는 본문에는 보이는데 파일 메뉴 어디에도 없다(운영 실측 9건).
      //   명시값이 없으면 **창의 워크스페이스**(X-Workspace-Id)에 담는다 — 추측하지 않는다(middleware/workspaceContext).
      //   ★ 범위는 권한 근거가 아니다 — 바로 아래 assertMember 가 그 판정을 한다. 여기서는 "어디에 담을지" 만 정한다.
      const wsScope = requestScope(req, req.body?.business_id || req.query?.business_id);
      if (wsScope.stale) return staleResponse(res, wsScope);
      const businessId = Number(wsScope.businessId || 0);
      if (!businessId) {
        // 워크스페이스를 끝내 못 정하면 등록할 곳이 없다. 조용히 넘기지 말고 로그를 남긴다.
        console.warn('[editor-image] business_id 없음 — File 미등록 (user', req.user?.id, ')');
        return successResponse(res, { url }, 'uploaded');
      }
      // 워크스페이스 멤버 확인
      if (!(await assertMember(req.user.id, businessId, req.user.platform_role === 'platform_admin'))) {
        return errorResponse(res, 'forbidden', 403);
      }
      // 운영 #378 — "문서 상세에 들어간 파일이나 이미지도 따로 파일메뉴로 들어가야 하는 거 아니야?
      //   프로젝트 > 파일에도 그렇고."
      //   워크스페이스 파일 목록에는 이미 떴다(L3). 안 뜨던 곳은 **프로젝트 > 파일** 이다 —
      //   이 라우트가 project_id 를 아예 안 받아 File 행이 project_id NULL 로 저장됐고,
      //   프로젝트 파일 목록은 `where.project_id = ?` 로 거르므로 영영 안 걸렸다.
      //   문서가 프로젝트 안에 있으면 그 이미지도 그 프로젝트 것이어야 한다.
      const projectId = Number(req.body?.project_id || req.query?.project_id || 0) || null;
      if (projectId) {
        // 남의·못 보는 프로젝트 id 를 넘겨 파일을 심는 것 차단. 이미 디스크에 올라온 그림은 지운다.
        if (!(await canUseProject(businessId, projectId, req.user))) {
          fs.promises.unlink(req.file.path).catch(() => {});
          return errorResponse(res, 'project_not_found', 404);
        }
      }
      // 표준 File 등록 — 본문 인라인 이미지는 **그 문서와 동일 노출 범위**.
      //   프로젝트 문서면 L2(프로젝트 멤버), 워크스페이스 문서면 L3(워크스페이스).
      //   옛 L1(개인) 정책은 사용자가 Q File 리스트에서 자기 본문 이미지 못 찾는 회귀 유발 → 폐기됨.
      // ★ vlevel 이 권위 컬럼이다 — visibility 만 쓰면 모델 default('L3')로 저장돼 프로젝트 전용
      //   이미지가 워크스페이스 전체에 노출된다 (routes/files.js 의 같은 경고 참조).
      const level = projectId ? 'L2' : 'L3';

      // ★ 이 경로만 dedup·쿼터를 지나지 않았다 (운영 실측: editor-image 58건 전부 content_hash NULL).
      //   같은 이미지를 여러 문서에 붙이면 물리 파일이 매번 새로 쌓이고, 스토리지 사용량에도 안 잡혀
      //   플랜 한도가 헐거워진다. 표준 업로드(routes/files.js)·메일 첨부와 같은 규칙으로 맞춘다.
      //   ※ dedup 대상은 **같은 에디터 이미지 폴더 안**으로 제한한다 — 본문 URL 이
      //     `/api/posts/editor-image/<파일명>` 이라, 다른 폴더 파일을 재사용하면 그 URL 이 404 가 된다.
      const { sha256OfFile } = require('../utils/fileHash');
      const { reservePlanqUpload } = require('../services/storageUsage');
      let hash = null;
      try { hash = await sha256OfFile(req.file.path); } catch (e) { console.warn('[editor-image] hash 실패', e.message); }

      let twin = null;
      if (hash) {
        twin = await File.findOne({
          where: {
            business_id: businessId, content_hash: hash, deleted_at: null,
            file_path: { [Op.like]: '%editor-images%' },
            vlevel: level,   // 공개 범위가 다른 줄과 파일명을 나눠 쓰지 않는다(services/editorImage.storeEditorImage 와 같은 까닭)
          },
          order: [['id', 'ASC']],
        });
      }

      let finalPath = req.file.path;
      let finalUrl = url;
      if (twin) {
        // 중복 — 물리 파일은 하나만 두고 참조만 늘린다. 본문 URL 도 살아 있는 쪽을 가리킨다.
        try { fs.unlinkSync(req.file.path); } catch { /* 이미 없으면 그만 */ }
        await twin.increment('ref_count');
        finalPath = twin.file_path;
        finalUrl = `/api/posts/editor-image/${path.basename(twin.file_path)}?w=1600`;
      } else {
        // 새 바이트 — 쿼터에 반영한다. 한도를 넘으면 파일을 지우고 413.
        let reserved;
        try {
          reserved = await reservePlanqUpload(businessId, req.file.size);
        } catch (e) {
          try { fs.unlinkSync(req.file.path); } catch { /* noop */ }
          throw e;
        }
        if (reserved && reserved.ok === false) {
          try { fs.unlinkSync(req.file.path); } catch { /* noop */ }
          const planEngine = require('../services/plan');
          return res.status(413).json(planEngine.buildQuotaError(reserved, businessId));
        }
      }

      const file = await File.create({
        business_id: businessId,
        project_id: projectId,
        uploader_id: req.user.id,
        file_name: decodeOriginalName(req.file.originalname),
        file_path: finalPath,
        file_size: req.file.size,
        mime_type: req.file.mimetype,
        storage_provider: 'planq',
        content_hash: hash,
        ref_count: 1,
        visibility: level,
        vlevel: level,
        // ★ 같은 바이트를 다시 붙여넣은 경우(twin) — Drive 사본은 **이미 있다.**
        //   미러 정보를 물려주지 않으면 새 행의 gdrive_mirror_id 가 NULL 이라
        //   isEligible 을 통과해 **같은 이미지가 Drive 에 또 올라간다**(붙여넣을 때마다 한 장씩).
        //   물려주면 ① 중복 업로드가 막히고(멱등) ② 새 행도 같은 Drive 파일을 가리킨다.
        gdrive_mirror_id: twin ? twin.gdrive_mirror_id : null,
        gdrive_mirror_url: twin ? twin.gdrive_mirror_url : null,
        gdrive_mirrored_at: twin ? twin.gdrive_mirrored_at : null,
        drive_md5: twin ? twin.drive_md5 : null,   // 사본 내용 기준값도 같이 물려준다(gdriveApply B-1)
      });
      // ★ 운영 #378 — 여기서 만든 파일도 **다른 업로드와 똑같이** 다뤄야 한다.
      //   여태 이 경로만 아래 둘이 빠져 있어, 같은 앱인데 어느 에디터에서 넣었느냐에 따라
      //   Drive 에 올라가기도 하고 안 올라가기도 했다(Irene: "파일 동기화랑 ... 통일해서 맞춰서").
      //   ① 파일 목록 실시간 반영 (CLAUDE.md §16) — 없으면 새로고침 전엔 안 보인다.
      broadcastFile(req, file, 'file:new');
      //   ② GDrive 미러 — best-effort, 응답을 막지 않는다. L1 개인·security 제외는 미러가 자체 판단한다.
      setImmediate(() => require('../services/gdriveMirror').mirrorOnUpload(file.id, businessId));
      require('../services/auditService').logAudit(req, { action: 'file.upload', targetType: 'file', targetId: file.id, businessId, newValue: { file_name: file.file_name, file_size: Number(file.file_size), project_id: file.project_id, visibility: file.visibility, via: 'editor_image', dedup: !!twin } });
      successResponse(res, {
        url: finalUrl,
        file_id: file.id,
        download_url: `/api/files/${businessId}/${file.id}/download`,
      }, 'uploaded');
    } catch (e) { next(e); }
  });
});

// GET /api/posts/editor-image/:filename — UUID 로 추측 불가, 인증 생략 (img 태그 직접 로드 용)
// ★ 무인증 공개 라우트. 방벽은 **파일명(UUID)의 추측 불가능성 하나뿐**이다.
//   공개 공유 문서(익명 열람)의 인라인 이미지가 이 길로 나가므로 인증을 걸 수 없다.
//
// ★ 2026-09-01 (Fable 설계 게이트) — 여태 이 라우트는 **DB 를 아예 보지 않았다.**
//   파일시스템에 파일이 있으면 그냥 내보냈다. 그래서 같은 계열 4개 경로 중 가장 약했다:
//     · 삭제된 파일이 계속 열렸다 (deleted_at 검사 없음)
//     · 보안 등급(대외비·내부용)을 통과시켰다
//     · 확장자만 보고 MIME 을 정해, DB 가 아는 실제 타입과 어긋날 수 있었다
//   File 행을 근거로 삼는다. 운영 실측으로 이 폴더의 파일은 전부 File 행이 있다(orphan 0).
//
// ※ 신원 게이트(등급별 접근 판정)는 Stage 2 다 — `<img>` 는 인증 헤더를 못 실으므로
//   이미지 전용 쿠키 발급(Stage 1)이 먼저다. 현재 모델은 "URL 을 아는 사람 = 볼 수 있는 사람"
//   (capability URL)이고, 그것이 L1(개인) 어휘와 어긋난다는 것이 알려진 부채다.
router.get('/editor-image/:filename', async (req, res) => {
  try {
    const filename = String(req.params.filename || '');
    // ★ 2026-09-09 — 판정을 `services/editorImage` 로 뽑았다. PDF 렌더러가 같은 이미지를
    //   서버에서 읽어 data: 로 심어야 하는데(이미지가 PDF 에서 전부 사라진 신고),
    //   여기 있던 검사를 저쪽에 **베끼면** 지운 이미지·대외비 이미지가 한쪽으로만 새게 된다.
    //   주석으로 "같은 술어" 라고 적는 대신 **같은 함수**를 부른다.
    //   (파일명 정규식 · File 행 근거 · deleted_at · security_level · 렌더 가능한 MIME · 실존)
    const resolved = await resolveEditorImage(filename);
    if (!resolved) return errorResponse(res, 'not_found', 404);   // 존재 은닉
    const { file, absPath: fp } = resolved;
    // 보안 Stage 2a — files/public-image 와 **같은 함수**(술어를 가르지 않는다). 리사이즈보다 먼저.
    if (!(await require('../middleware/imageViewer').isImageViewable(file, req, 'posts/editor-image'))) {
      res.setHeader('Cache-Control', 'no-store');
      return errorResponse(res, 'not_found', 404);   // 존재 은닉
    }

    // 형식은 바이트로 확인 · #97 ?w= 리사이즈 — services/imageInline 한 곳 (cacheControl null = 종전 머리글 그대로)
    return await require('../services/imageInline').sendImagePreview(req, res, { ok: true, abs: fp }, file, { cacheControl: null, tag: 'posts/editor-image' });
  } catch (e) {
    console.error('[posts] editor-image:', e.message);
    return errorResponse(res, 'not_found', 404);
  }
});

// ─── 카테고리 마스터 CRUD (빈 카테고리도 미리 만들어 둘 수 있음) ───
// POST /api/posts/categories  body: { business_id, project_id?, name }
router.post('/categories', authenticateToken, async (req, res, next) => {
  try {
    const businessId = Number(req.body?.business_id || 0);
    if (!businessId) return errorResponse(res, 'business_id required', 400);
    if (!(await assertMember(req.user.id, businessId, req.user.platform_role === 'platform_admin'))) {
      return errorResponse(res, 'forbidden', 403);
    }
    const name = String(req.body?.name || '').trim().slice(0, 40);
    if (!name) return errorResponse(res, 'name required', 400);
    const project_id = req.body?.project_id ? Number(req.body.project_id) : null;
    if (!(await canUseProject(businessId, project_id, req.user))) return errorResponse(res, 'project_not_found', 404);
    const [row, created] = await PostCategory.findOrCreate({
      where: { business_id: businessId, project_id, name },
      defaults: { business_id: businessId, project_id, name, sort_order: 0 }
    });
    if (created) require('../services/auditService').logAudit(req, { action: 'post_category.create', targetType: 'post_category', targetId: row.id, businessId, newValue: { name: row.name, project_id } });
    successResponse(res, { id: row.id, name: row.name, created });
  } catch (err) { next(err); }
});

// PUT /api/posts/categories/:id — 이름 변경 (운영 #401)
//   ★ 문서의 category 는 **이름 문자열**이다. 마스터 row 이름만 바꾸면 기존 문서는 옛 이름에
//     남아, 새 이름 카테고리는 0건으로 비고 옛 이름이 목록에 계속 뜬다(사용자에겐 "안 바뀜").
//     그래서 같은 트랜잭션에서 문서의 값도 함께 옮긴다.
router.put('/categories/:id', authenticateToken, async (req, res, next) => {
  try {
    const row = await PostCategory.findByPk(req.params.id);
    if (!row) return errorResponse(res, 'not_found', 404);
    if (!(await assertMember(req.user.id, row.business_id, req.user.platform_role === 'platform_admin'))) {
      return errorResponse(res, 'forbidden', 403);
    }
    if (!(await canUseProject(row.business_id, row.project_id, req.user))) return errorResponse(res, 'not_found', 404);   // 못 보는 프로젝트의 분류 = 없는 분류(D172)
    const name = String(req.body?.name || '').trim().slice(0, 40);
    if (!name) return errorResponse(res, 'name required', 400);
    if (name === row.name) return successResponse(res, { id: row.id, name: row.name, moved: 0 });
    const dup = await PostCategory.findOne({
      where: { business_id: row.business_id, project_id: row.project_id, name },
    });
    if (dup) return errorResponse(res, 'duplicate_name', 400);

    const oldName = row.name;
    const t = await sequelize.transaction();
    try {
      await row.update({ name }, { transaction: t });
      const scope = { business_id: row.business_id, category: oldName };
      if (row.project_id === null) scope.project_id = null; else scope.project_id = row.project_id;
      const [moved] = await Post.update({ category: name }, { where: scope, transaction: t });
      await t.commit();
      require('../services/auditService').logAudit(req, { action: 'post_category.update', targetType: 'post_category', targetId: row.id, businessId: row.business_id, oldValue: { name: oldName }, newValue: { name, moved: moved || 0 } });
      successResponse(res, { id: row.id, name, moved: moved || 0 });
    } catch (e) { await t.rollback(); throw e; }
  } catch (err) { next(err); }
});

// DELETE /api/posts/categories/:id
//   ★ 마스터 row 만 지우면, 그 이름을 쓰는 문서가 한 건이라도 있으면 meta 가 문서에서 다시
//     집계해 **목록에 그대로 남는다** — 사용자에겐 "삭제가 안 된다"(운영 #401).
//     삭제는 문서의 분류도 함께 비운다(문서 자체는 그대로 남는다).
router.delete('/categories/:id', authenticateToken, async (req, res, next) => {
  try {
    const row = await PostCategory.findByPk(req.params.id);
    if (!row) return errorResponse(res, 'not_found', 404);
    if (!(await assertMember(req.user.id, row.business_id, req.user.platform_role === 'platform_admin'))) {
      return errorResponse(res, 'forbidden', 403);
    }
    if (!(await canUseProject(row.business_id, row.project_id, req.user))) return errorResponse(res, 'not_found', 404);   // 못 보는 프로젝트의 분류 = 없는 분류(D172)
    const scope = { business_id: row.business_id, category: row.name };
    if (row.project_id === null) scope.project_id = null; else scope.project_id = row.project_id;
    const t = await sequelize.transaction();
    try {
      const [cleared] = await Post.update({ category: null }, { where: scope, transaction: t });
      await row.destroy({ transaction: t });
      await t.commit();
      require('../services/auditService').logAudit(req, { action: 'post_category.delete', targetType: 'post_category', targetId: row.id, businessId: row.business_id, oldValue: { name: row.name, project_id: row.project_id, cleared: cleared || 0 } });
      successResponse(res, { cleared: cleared || 0 }, 'deleted');
    } catch (e) { await t.rollback(); throw e; }
  } catch (err) { next(err); }
});

// ─── 공유: token 발급/조회 ───
// POST /api/posts/:id/share — share_token 없으면 발급, 있으면 그대로 반환
// body: { expires_in_days?: number | null }  // null/생략 = 무제한 (기본 30일 권장 — 프론트에서 default 전달)
// N+43: share_expires_at 박제. expires_in_days <= 0 또는 null 이면 무제한.
router.post('/:id/share', authenticateToken, async (req, res, next) => {
  try {
    const post = await Post.findByPk(req.params.id);
    if (!post) return errorResponse(res, 'not_found', 404);
    if (!(await assertMember(req.user.id, post.business_id, req.user.platform_role === 'platform_admin'))) {
      return errorResponse(res, 'forbidden', 403);
    }
    // 볼 수 있는 사람만 밖으로 내보낼 수 있다 — 멤버라는 것만 보면 남의 «나만 보기»(L1) 문서에도
    //   링크를 뽑아 열어 볼 수 있었다(2026-09-27 점검). 읽기와 **같은 술어**(canReadPost).
    if (!(await canSharePost(req.user, post))) return errorResponse(res, 'forbidden', 403);
    // D4 #62 — 보안등급 게이트
    if (blocksExternalShare(post)) {
      return errorResponse(res, 'security_level_blocks_share', 403, 'security_level_blocks_share');
    }
    const days = Number(req.body?.expires_in_days);
    const expiresAt = Number.isFinite(days) && days > 0
      ? new Date(Date.now() + days * 86400 * 1000)
      : null;
    // ★ 2026-09-14 — 발급·만료·비밀번호는 **공용 헬퍼 한 곳**(services/share_helper.applyShareUpdate)이 한다.
    //   일정·업무·파일·Q info 가 이미 그것을 쓰고 있었고 Q docs 글만 자기 코드로 토큰만 만들고 있었다 —
    //   그래서 화면의 비밀번호 칸이 **저장도 검증도 안 되는 컨트롤**이었다(실측: 틀린 비밀번호로도 200).
    //   ★ 토큰 형식은 종전대로 hex 64 를 유지한다 — 이미 나가 있는 링크와 같은 모양이어야 한다.
    //     그래서 없을 때만 먼저 심고 헬퍼를 부른다(헬퍼의 토큰 생성 분기를 타지 않게).
    if (!post.share_token) {
      // ★ silent — 공유·공개 범위·보안등급은 **본문 저장이 아니다.** updated_at 을 올리면 편집 중인 사람의
      //   다음 자동저장이 낙관적 잠금(base_updated_at)에 걸려 «다른 사람이 저장했어요» 가 뜬다 — editor_id 도
      //   안 바뀌므로 by_me=false 다(2026-10-22 Irene «혼자 수정 중인데 떠» · 공유 링크 만들기·끄기로 재현).
      await post.update({ share_token: crypto.randomBytes(32).toString('hex'), shared_at: new Date() }, { silent: true });
    }
    const { applyShareUpdate } = require('../services/share_helper');
    const r = await applyShareUpdate(post, req.body || {}, { silent: true });
    void expiresAt;   // 만료 계산도 헬퍼가 한다(두 벌로 두면 갈린다)
    // 감사 — 외부 노출을 연다(AUDIT_GAPS 1순위). 토큰 원문은 싣지 않는다(기록이 곧 유출이 된다).
    require('../services/auditService').logAudit(req, { action: 'post.share_create', targetType: 'post', targetId: post.id, businessId: post.business_id,
      newValue: { access_locked: !!post.share_password_hash, expires_at: post.share_expires_at || null } });
    return successResponse(res, {
      share_token: post.share_token,
      share_url: `${APP_URL}/public/posts/${post.share_token}`,
      shared_at: r.shared_at,
      share_expires_at: r.share_expires_at,
      // 화면이 "설정됨" 배지를 그리는 값 — 다른 4종과 같은 필드 이름.
      password_set: r.password_set,
    });
  } catch (err) { next(err); }
});

// DELETE /api/posts/:id/share — share_token 무효화 (revoke)
router.delete('/:id/share', authenticateToken, async (req, res, next) => {
  try {
    const post = await Post.findByPk(req.params.id);
    if (!post) return errorResponse(res, 'not_found', 404);
    if (!(await assertMember(req.user.id, post.business_id, req.user.platform_role === 'platform_admin'))) {
      return errorResponse(res, 'forbidden', 403);
    }
    // 회수하면 비밀번호도 같이 지운다 — 남겨 두면 다음 발급이 옛 비번을 물려받는다(사용자는 모른다).
    await post.update({ share_token: null, shared_at: null, share_expires_at: null, share_password_hash: null }, { silent: true });   // 본문 저장 아님 — 위 공유 발급과 같은 이유
    require('../services/auditService').logAudit(req, { action: 'post.share_revoke', targetType: 'post', targetId: post.id, businessId: post.business_id });
    return successResponse(res, { revoked: true });
  } catch (err) { next(err); }
});

// ─── D4 #62 — 보안등급 변경 ───
// PUT /api/posts/:id/security-level  body: { level: 'general'|'internal'|'confidential' }
//   권한: author 본인 또는 owner/admin (visibility 변경과 동일). 일반 외로 상향 시 외부 공유 링크 즉시 무효화.
router.put('/:id/security-level', authenticateToken, async (req, res, next) => {
  try {
    const level = String(req.body?.level || '');
    if (!isValidLevel(level)) return errorResponse(res, 'invalid_level', 400);
    const post = await Post.findByPk(req.params.id);
    if (!post) return errorResponse(res, 'not_found', 404);
    const scope = await getUserScope(req.user.id, post.business_id, req.user.platform_role);
    const isAuthor = post.author_id === req.user.id;
    const isOwner = scope.isOwner || scope.isPlatformAdmin || scope.isAdmin;
    if (!isAuthor && !isOwner) return errorResponse(res, 'forbidden', 403);
    // 못 읽는 문서의 등급은 대표·관리자도 못 바꾼다(2026-12-15 ADMIN_VISIBILITY · Fable 완료 검증 B2)
    if (!isAuthor && !scope.isPlatformAdmin && !(await require('../middleware/access_scope').postLevelAllows(req.user.id, post, scope))) return errorResponse(res, 'forbidden', 403);
    const prev = post.security_level;
    // 고객 화면이 바뀌는가 — 내려서 새로 보이게 되면 명단으로 되묻고(409), 올리면 못 보게 된 수를 돌려준다(2026-12-01 §3)
    const exposure = await require('../services/clientExposure').guardLevelChange(req, res, 'post', post, level);
    if (exposure.stop) return;
    const patch = { security_level: level };
    let revokedShare = false;
    if (level !== 'general' && post.share_token) {
      patch.share_token = null; patch.shared_at = null; patch.share_expires_at = null;
      patch.share_password_hash = null;   // 남기면 다시 공유할 때 옛 비밀번호가 승계된다
      if (post.vlevel === 'L4') patch.vlevel = 'L3'; // 외부 공개였으면 워크스페이스로 내림
      revokedShare = true;
    }
    await post.update(patch, { silent: true });   // 본문 저장 아님 — 공개 범위 변경과 같은 이유(편집 중 거짓 충돌)
    // #460 — 표 문서의 설문 링크도 밖으로 나가는 문이다. 일반이 아니게 되면 같이 닫는다(공유 링크와 같은 술어).
    //   공개 라우트도 매 요청 등급을 보지만(services/survey.resolveSurveyToken), 열쇠를 남겨 두면 등급을 되돌리는 순간 옛 링크가 살아난다.
    let revokedSurvey = false;
    if (level !== 'general' && (post.kind === 'table' || post.kind === 'survey') && post.q_record_id) {
      const { QRecord } = require('../models');
      const [n] = await QRecord.update({ survey_token: null }, { where: { id: post.q_record_id, survey_token: { [require('sequelize').Op.ne]: null } } });
      // 설문 v2 — 열린 회차의 개인 열쇠도 같이 회수(받는 사람 줄은 남는다)
      const m = await require('../services/surveyIssue').revokeOpenTokensForRecord(post.q_record_id);
      revokedSurvey = n > 0 || m > 0;
    }
    broadcastPost(req, post, 'post:updated');
    require('../services/auditService').logAudit(req, {
      action: 'post.security_level_change', targetType: 'post', targetId: post.id, businessId: post.business_id,
      oldValue: { security_level: prev }, newValue: { security_level: level, revoked_share: revokedShare, revoked_survey: revokedSurvey },
    });
    return successResponse(res, { id: post.id, security_level: level, revoked_share: revokedShare, revoked_survey: revokedSurvey, client_hidden: exposure.delta.lose.length });
  } catch (err) { next(err); }
});

// ─── 공유: 이메일 발송 ───
// POST /api/posts/:id/share/email  body: { to, message? }
// 비용폭탄 H2 — 문서 공유 메일 발송 per-user rate-limit.
const postShareEmailLimiter = require('../middleware/costGuard').perUserDaily('post-share-email', { perMin: 10, perDay: 100, message: '공유 메일 발송이 너무 잦습니다. 잠시 후 다시 시도하세요.' });
router.post('/:id/share/email', authenticateToken, ...postShareEmailLimiter, async (req, res, next) => {
  try {
    const { to, message } = req.body || {};
    const recipients = Array.isArray(to) ? to : (typeof to === 'string' ? to.split(',').map(s => s.trim()).filter(Boolean) : []);
    if (recipients.length === 0) return errorResponse(res, 'to required', 400);
    // 비용폭탄 H2 — 요청당 수신자 수 캡.
    if (recipients.length > 20) return errorResponse(res, 'too_many_recipients', 400);
    const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    for (const e of recipients) {
      if (!emailRe.test(e)) return errorResponse(res, `invalid email: ${e}`, 400);
    }
    const post = await Post.findByPk(req.params.id, {
      include: [{ model: Business, attributes: ['id', 'name'] }],
    });
    if (!post) return errorResponse(res, 'not_found', 404);
    if (!(await assertMember(req.user.id, post.business_id, req.user.platform_role === 'platform_admin'))) {
      return errorResponse(res, 'forbidden', 403);
    }
    // 볼 수 있는 사람만 밖으로 내보낼 수 있다 — 멤버라는 것만 보면 남의 «나만 보기»(L1) 문서에도
    //   링크를 뽑아 열어 볼 수 있었다(2026-09-27 점검). 읽기와 **같은 술어**(canReadPost).
    if (!(await canSharePost(req.user, post))) return errorResponse(res, 'forbidden', 403);
    // D4 #62 — 보안등급 게이트
    if (blocksExternalShare(post)) {
      return errorResponse(res, 'security_level_blocks_share', 403, 'security_level_blocks_share');
    }
    // share_token 자동 발급
    if (!post.share_token) {
      const token = crypto.randomBytes(32).toString('hex');
      await post.update({ share_token: token, shared_at: new Date() }, { silent: true });   // 본문 저장 아님
    }
    const shareUrl = `${APP_URL}/public/posts/${post.share_token}`;
    const sender = await User.findByPk(req.user.id, { attributes: ['name'] });
    const { getMemberDisplayName } = require('../services/displayName');
    const senderDisp = await getMemberDisplayName(post.business_id, req.user.id, sender?.name);

    const wsSender = await require('../services/workspaceSender').loadWorkspaceSender(post.business_id);
    const results = [];
    for (const email of recipients) {
      const ok = await sendPostShareEmail({
        to: email,
        docTitle: post.title,
        senderName: senderDisp.name || '',
        ...wsSender,
        message: message ? String(message).slice(0, 1000) : null,
        shareUrl,
        businessId: post.business_id,
      });
      results.push({ to: email, sent: ok });
    }
    // 감사 — 외부 발송. 받는 주소와 성공 여부만(본문·링크 토큰은 싣지 않는다).
    require('../services/auditService').logAudit(req, { action: 'post.share_email', targetType: 'post', targetId: post.id, businessId: post.business_id,
      newValue: { recipients: results.map((x) => x.to), sent: results.filter((x) => x.sent).length } });
    return successResponse(res, { share_url: shareUrl, results, mail_disabled: require('../services/emailService').mailSendingOff() });
  } catch (err) { next(err); }
});

// ─── 공유: 채팅방으로 보내기 ───
// POST /api/posts/:id/share-to-chat  body: { conversation_id, message? }
router.post('/:id/share-to-chat', authenticateToken, async (req, res, next) => {
  try {
    const convId = Number(req.body?.conversation_id || 0);
    if (!convId) return errorResponse(res, 'conversation_id required', 400);
    const post = await Post.findByPk(req.params.id);
    if (!post) return errorResponse(res, 'not_found', 404);
    if (!(await assertMember(req.user.id, post.business_id, req.user.platform_role === 'platform_admin'))) {
      return errorResponse(res, 'forbidden', 403);
    }
    // 볼 수 있는 사람만 밖으로 내보낼 수 있다 — 멤버라는 것만 보면 남의 «나만 보기»(L1) 문서에도
    //   링크를 뽑아 열어 볼 수 있었다(2026-09-27 점검). 읽기와 **같은 술어**(canReadPost).
    if (!(await canSharePost(req.user, post))) return errorResponse(res, 'forbidden', 403);   // 링크를 자동 발급하는 공유 문 — 원래 권한만(열람 요청 승인은 읽기 전용)
    const conv = await Conversation.findOne({ where: { id: convId, business_id: post.business_id } });
    if (!conv) return errorResponse(res, 'invalid conversation_id', 400);
    // 내가 들어가 있지 않은 대화방에 카드를 꽂지 않는다(같은 워크스페이스라도).
    {
      const { canAccessConversation, getUserScope: gus } = require('../middleware/access_scope');
      const cscope = await gus(req.user.id, post.business_id, req.user.platform_role);
      if (!(await canAccessConversation(req.user.id, conv, cscope))) return errorResponse(res, 'forbidden', 403);
    }
    // D4 #62 — 보안등급 게이트
    if (blocksExternalShare(post)) {
      return errorResponse(res, 'security_level_blocks_share', 403, 'security_level_blocks_share');
    }
    // share_token 자동 발급
    const linkIssued = !post.share_token;
    if (!post.share_token) {
      const token = crypto.randomBytes(32).toString('hex');
      await post.update({ share_token: token, shared_at: new Date() }, { silent: true });   // 본문 저장 아님
    }
    const shareUrl = `${APP_URL}/public/posts/${post.share_token}`;
    const userMessage = req.body?.message ? String(req.body.message).slice(0, 1000) : '';
    // 폴백: kind='card' 미지원 클라이언트나 알림 미리보기에서 쓰일 짧은 텍스트
    const fallbackContent = userMessage ? `[문서] ${post.title} — ${userMessage}` : `[문서] ${post.title}`;

    // 카드 쓰기는 services/chatPost 한 문 — 방송(message:new)·알림까지(2026-10-08 0-H, 옛: Message.create 만).
    const msg = await require('../services/chatPost').postCardMessage({
      conv, senderId: req.user.id, content: fallbackContent, io: req.app.get('io'),
      meta: {
        card_type: 'post',
        post_id: post.id,
        share_token: post.share_token,
        share_url: shareUrl,
        title: post.title,
        note: userMessage || null,
      },
    });
    require('../services/auditService').logAudit(req, { action: 'post.share_chat', targetType: 'post', targetId: post.id, businessId: post.business_id, newValue: { conversation_id: conv.id, message_id: msg.id, link_issued: linkIssued } }); // 링크(토큰)는 싣지 않는다
    return successResponse(res, { message: msg, share_url: shareUrl });
  } catch (err) { next(err); }
});

// ─── PDF 다운로드 (멤버) ───
// 서명본 재료·PDF 조립은 services/postPdf 한 곳(2026-11-27 라우트 파일 크기 때문에 옮김 — 동작 그대로).
const { postSignedView, buildPostPdf } = require('../services/postPdf');

// GET /api/posts/:id/signed-html — 앱 안 문서 화면이 서명본을 그릴 때 쓴다.
//   화면이 스스로 서명을 끼우면 PDF·공유 링크와 갈라진다 — 조립은 서버 한 곳이다.
router.get('/:id/signed-html', authenticateToken, async (req, res, next) => {
  try {
    const post = await Post.findByPk(req.params.id);
    if (!post) return errorResponse(res, 'not_found', 404);
    // ★ 본문 조회(GET /:id)와 **같은 술어**. 멤버로만 막으면 고객이 자기 계약서를 열었을 때
    //   본문은 보이는데 서명만 «서명 전» 으로 남는다.
    if (!(await canReadPost(req.user, post))) {
      return errorResponse(res, 'forbidden', 403);
    }
    const sd = require('../services/signedDocument');
    const { view, doc, labels } = await postSignedView(post, req);
    // 서명 잠금(PUT·AI 적용이 409 로 막는 상태) — 화면이 [편집] 을 내지 않게 같은 술어 한 곳을 그대로 싣는다(2026-10-22).
    const edit_locked = await isPostSignatureLocked(post.id);
    if (!view) return successResponse(res, { has_signatures: false, edit_locked });
    const { richBodyToHtml, browserAssetHtml } = require('../services/pdfTemplates');
    // 화면으로 나가는 조립 — PDF 용 서버 자기 주소를 걷어낸다(안 걷으면 이미지가 전부 깨진다).
    const body = browserAssetHtml(richBodyToHtml(doc.content_json, doc.content_html, doc.content_text));
    return successResponse(res, {
      has_signatures: true,
      html: sd.injectSignatures(body, view.requests, labels),
      css: sd.SIGNED_CSS,
      title: doc.title,
      total: view.total, signed: view.signed, complete: view.complete,
      frozen: !!view.frozen,
      edit_locked,
    });
  } catch (err) { next(err); }
});

router.get('/:id/pdf', authenticateToken, async (req, res, next) => {
  try {
    const post = await Post.findByPk(req.params.id, {
      include: [{ model: User, as: 'author', attributes: ['id', 'name', 'name_localized'] }],
    });
    if (!post) return errorResponse(res, 'not_found', 404);
    if (!(await assertMember(req.user.id, post.business_id, req.user.platform_role === 'platform_admin'))) {
      return errorResponse(res, 'forbidden', 403);
    }
    // ★ 읽을 수 있는 문서만 (2026-11-27 Fable 지적) — 멤버이기만 하면 못 보는 프로젝트·특정 멤버 문서의 서명본을
    //   **증명서 장(서명자 이메일·IP)까지** 받았다. 본문 조회·서명본(signed-html)과 같은 술어.
    if (!(await canReadPost(req.user, post))) return errorResponse(res, 'forbidden', 403);
    const pdf = await buildPostPdf(post, req, true);
    res.setHeader('Content-Type', 'application/pdf');
    // ASCII filename + RFC 5987 UTF-8 filename* (한글 등 비 ASCII 문자 지원)
    const asciiName = (post.title || 'document').replace(/[^\w-]/g, '_').slice(0, 80) || 'document';
    const utf8Name = encodeURIComponent(`${post.title || 'document'}.pdf`);
    res.setHeader('Content-Disposition', `attachment; filename="${asciiName}.pdf"; filename*=UTF-8''${utf8Name}`);
    res.send(pdf);
  } catch (err) { next(err); }
});

// ─── 서명 완료 문서 «파일로 저장» (2026-11-27 · Fable 설계 DESIGN-OK · services/signedPdfSave) ───
//   서명본 PDF(증명서 장 없음)를 그 문서의 프로젝트 파일로 저장한다 — 공개 범위 프로젝트(L2) · 보안 등급은 문서 것 그대로.
//   일반 등급이면 Drive 미러가 프로젝트 폴더로 가져간다(이중 백업). 같은 회차를 다시 누르면 있는 파일을 돌려준다.
//   ★ 권한은 위 PDF 보다 좁다 — 멤버 ∧ 문서 읽기(canReadPost) ∧ 프로젝트 보임. 읽을 수 없는 문서를 파일로 꺼내는 문이 되면 안 된다.
router.post('/:id/save-signed-pdf', authenticateToken, async (req, res, next) => { // audit-exempt: 감사(file.ingest · source signed_pdf)는 services/driveImport.ingestDownloadedFile 이 남긴다
  try {
    const post = await Post.findByPk(req.params.id, {
      include: [{ model: User, as: 'author', attributes: ['id', 'name', 'name_localized'] }],
    });
    if (!post) return errorResponse(res, 'not_found', 404);
    if (!(await assertMember(req.user.id, post.business_id, req.user.platform_role === 'platform_admin'))) {
      return errorResponse(res, 'forbidden', 403);
    }
    if (!(await canReadPost(req.user, post))) return errorResponse(res, 'forbidden', 403);
    const sd = require('../services/signedDocument');
    const lang = sd.labelsFor(req) === sd.LABELS.en ? 'en' : 'ko';
    const r = await require('../services/signedPdfSave').saveSignedPdf(req.user, post, {
      buildPdf: () => buildPostPdf(post, req, false),   // ★ 증명서 장 없음 — 고객·Drive 로 나가는 자리다
      lang,
    });
    if (!r.ok) {
      if (r.status === 413 && r.quota) return res.status(413).json(r.quota);
      return errorResponse(res, r.code, r.status);
    }
    return successResponse(res, r.data, r.data.already ? 'already_saved' : 'saved');
  } catch (err) { next(err); }
});

// ─── 워드(.docx) 다운로드 (#225) ───
//   접근 검사는 위 PDF 와 같다 — 같은 내용을 다른 형식으로 줄 뿐이다.
router.get('/:id/docx', authenticateToken, async (req, res, next) => {
  try {
    const post = await Post.findByPk(req.params.id, {
      include: [{ model: User, as: 'author', attributes: ['id', 'name', 'name_localized'] }],
    });
    if (!post) return errorResponse(res, 'not_found', 404);
    if (!(await assertMember(req.user.id, post.business_id, req.user.platform_role === 'platform_admin'))) {
      return errorResponse(res, 'forbidden', 403);
    }
    if (!(await canReadPost(req.user, post))) return errorResponse(res, 'forbidden', 403);   // PDF 와 같은 술어(2026-11-27)
    const { buildDocx, sendDocx } = require('../services/docxService');
    const buf = await buildDocx({
      title: post.title,
      subtitle: post.author?.name ? `${post.author.name}` : '',
      content: post.content_json,
      plain: post.content_text || '',
    });
    return sendDocx(res, buf, post.title);
  } catch (err) { next(err); }
});

// ─── PDF 다운로드 (익명 — share_token) ───
router.get('/public/:token/pdf', async (req, res, next) => {
  try {
    // ★ 열림 판정은 `services/shareOpenable` — 본문·카드와 **같은 함수**(두 벌이면 갈린다).
    const post = await require('../services/sealedAttrs').findByToken(Post, 'share_token', req.params.token, {
      
      include: [{ model: User, as: 'author', attributes: ['id', 'name', 'name_localized'] }],
    });
    if (!post) return errorResponse(res, 'not_found', 404);
    {
      const { shareOpenReason } = require('../services/shareOpenable');
      const why = shareOpenReason('post', post);
      if (why === 'expired') {
        return res.status(410).json({ success: false, code: 'share_expired', message: 'This share link has expired.' });
      }
      if (why) return errorResponse(res, 'not_found', 404);
    }
    // 비밀번호 — 본문 GET 과 같은 자격(서명 또는 헤더). 전에는 이 검사가 없어 주소만 알면 PDF 가 받아졌다.
    if (!(await require('../services/share_helper').verifyShareSub(post, req, req.params.token, 'pdf'))) {
      return res.status(401).json({ success: false, message: 'password_required', requires_password: true });
    }
    const pdf = await buildPostPdf(post, req);
    res.setHeader('Content-Type', 'application/pdf');
    // ASCII filename + RFC 5987 UTF-8 filename* (한글 등 비 ASCII 문자 지원)
    const asciiName = (post.title || 'document').replace(/[^\w-]/g, '_').slice(0, 80) || 'document';
    const utf8Name = encodeURIComponent(`${post.title || 'document'}.pdf`);
    res.setHeader('Content-Disposition', `attachment; filename="${asciiName}.pdf"; filename*=UTF-8''${utf8Name}`);
    res.send(pdf);
  } catch (err) { next(err); }
});

// ─── Public — share_token 기반 (인증 없음) ───
// GET /api/posts/public/:token
router.get('/public/:token', async (req, res, next) => {
  try {
    // ★ status 조건을 where 에서 뺐다 — 열림 판정은 `services/shareOpenable` 한 곳이 한다.
    //   채팅 카드도 같은 함수를 불러 "열어보기" 를 그릴지 정한다. 두 벌이면 갈린다.
    const post = await require('../services/sealedAttrs').findByToken(Post, 'share_token', req.params.token, {
      
      include: [
        { model: User, as: 'author', attributes: ['id', 'name', 'name_localized'] },
        { model: Project, attributes: ['id', 'name', 'color'], required: false },
        { model: PostAttachment, as: 'attachments', include: [{ model: File, as: 'file' }] },
      ],
    });
    if (!post) return errorResponse(res, 'not_found', 404);
    // ★ 열림 판정은 `services/shareOpenable` 한 곳 — 채팅 카드가 부르는 것과 **같은 함수**다.
    //   두 벌로 두면 카드가 "열어보기" 를 그려 놓고 여기서 410/404 가 나는 거짓말이 생긴다.
    {
      const { shareOpenReason } = require('../services/shareOpenable');
      const why = shareOpenReason('post', post);
      if (why === 'expired') {
        // N+43: 만료는 410 + 친절한 응답 (frontend 가 만료 페이지로 분기).
        return res.status(410).json({
          success: false, code: 'share_expired',
          message: 'This share link has expired.', expired_at: post.share_expires_at,
        });
      }
      if (why) return errorResponse(res, 'not_found', 404);   // deleted·no_token·not_published
    }
    // ★ 2026-09-14 — 비밀번호 보호. 다른 4종과 **같은 헬퍼**로 판정한다.
    //   여태 이 검사가 없어서 비밀번호를 걸어도 링크만 있으면 누구나 열렸다.
    {
      const { verifySharePassword } = require('../services/share_helper');
      const v = await verifySharePassword(post, req);
      if (!v.ok) return res.status(v.status).json({ success: false, message: v.error, requires_password: v.requires_password });
    }
    // ★ silent — 조회수 증가가 updated_at 을 건드리면 안 된다.
    //   (a) 문서를 **열기만 해도** updated_at 이 바뀌어 편집 낙관적 잠금(#252)이 즉시 거짓 409 를 낸다
    //   (b) 목록 정렬이 ['updated_at','DESC'] 라 남이 열어보기만 해도 순서가 뒤바뀐다
    await post.increment('view_count', { silent: true });
    const safe = serialize(post, true);
    // 공유 미리보기 — attachments 의 download_url 을 공개 라우트로 매핑 (인증 없이 다운로드 가능).
    // 사이클 N+9 fix: 옛 download_url 은 /api/files/:bizId/:id/download (인증 필요) — 공개 페이지에선 401.
    const token = req.params.token;
    if (Array.isArray(safe.attachments)) {
      // ★ 공개 링크에는 **L4(외부 공개)로 표시된 첨부만** 내보낸다.
      //   여태 파일 등급을 보지 않아, 내부 문서(L2)의 "나만 보기"(L1) 첨부까지 링크 소지자
      //   전원이 파일명을 보고 내려받을 수 있었다. 파일명 자체도 정보라 목록에서 뺀다.
      //   문서를 공개할 때 화면이 "첨부도 함께 공개할지" 를 묻고, 동의하면 그때 L4 로 올린다.
      //   ★ 판정은 **원본 인스턴스**(post.attachments)로 한다. `serialize` 가 파일 필드를
      //     화이트리스트로 추리면서 vlevel 을 빼기 때문에, 직렬화 결과로 판단하면
      //     "전부 비공개" 로 읽혀 동의한 첨부까지 사라진다(실측: 다운로드는 200 인데 목록만 0건).
      //     파생본을 원본으로 쓰지 않는다.
      const { isPublicFile } = require('../services/shareOpenable');
      const publicAttIds = new Set(
        (post.attachments || []).filter(a => isPublicFile(a.file)).map(a => a.id));
      const hidden = safe.attachments.filter(a => !publicAttIds.has(a.id)).length;
      safe.attachments = safe.attachments.filter(a => publicAttIds.has(a.id)).map(a => {
        const url = `/api/posts/public/${token}/attachments/${a.id}/download${require('../services/share_helper').shareSubQuery(post, token, `att:${a.id}`)}`;
        return { ...a, file: { ...a.file, download_url: url, preview_url: require('../services/imageInline').previewOfDownload(url, a.file.mime_type, a.file.file_name) } };
      });
      // ★ 숨긴 건수를 **익명 뷰어에게 내보내지 않는다.** 처음엔 "조용히 사라지면 오해한다" 며
      //   실었는데, 공개 페이지를 보는 사람은 문서 소유자가 아니다 — 숨긴 파일이 몇 개인지는
      //   그에게 줄 정보가 아니다(존재 자체가 정보다). 소유자는 공유 모달에서 본다.
      //   소비처도 0곳이었다 — 죽은 채로 두지 않는다(Fable 권고).
      void hidden;
    }
    // 이미지 문맥(2b 1단계) — 본문 이미지가 익명에게도 이 문서 안에서는 열리게 한다. 비밀번호를 통과한 응답에만 준다(위에서 걸렀다).
    safe.image_ctx = require('../services/imageCtx').issueImageCtx('post', { token, pwHash: post.share_password_hash });
    // 연결 문서 — 자기 공유 링크로 이미 열리는 것만, 그 문서 자기 주소로(services/postLinkedPublic).
    safe.linked_docs = await require('../services/postLinkedPublic').publicLinkedDocs(post, Post);
    // PDF 주소 — 비밀번호 걸린 문서는 서명을 붙여 준다(window.open 은 헤더를 못 싣는다).
    safe.pdf_url = `/api/posts/public/${token}/pdf${require('../services/share_helper').shareSubQuery(post, token, 'pdf')}`;
    delete safe.share_token;
    // 서명본 — 앱 안 문서·PDF 와 **같은 조립**(services/signedDocument). 화면이 따로 끼우면 갈라진다.
    //   ★ 증명서 장은 싣지 않는다 — 이메일·IP 가 들어가고, 이 링크는 소지자 누구나 연다.
    {
      const sd = require('../services/signedDocument');
      const { view, doc, labels } = await postSignedView(post, req);
      if (view) {
        const { richBodyToHtml, browserAssetHtml } = require('../services/pdfTemplates');
        safe.signed_html = sd.injectSignatures(
          browserAssetHtml(richBodyToHtml(doc.content_json, doc.content_html, doc.content_text)), view.requests, labels);
        safe.signed_css = sd.SIGNED_CSS;
        safe.signature_progress = { total: view.total, signed: view.signed, complete: view.complete };
        if (doc.title) safe.title = doc.title;   // 고정본의 제목이 계약의 제목이다
      }
    }
    await applyMemberDisplayNameOne(safe, post.business_id, ['author', 'editor']);
    return successResponse(res, safe);
  } catch (err) { next(err); }
});

// N+47 — Smart Routing auth-check (PlanQ 로그인된 사용자면 in-app 으로 자동 redirect 정보 제공).
// 응답: { canAccess: boolean, appUrl: string | null }
// 본 endpoint 는 authenticateToken 필요. 비로그인은 호출 안 함 (PublicPostPage 의 useEffect 가 getAccessToken() check).
router.get('/public/:token/auth-check', authenticateToken, async (req, res, next) => {
  try {
    const post = await require('../services/sealedAttrs').findByToken(Post, 'share_token', req.params.token);
    if (!post) return errorResponse(res, 'not_found', 404);
    const { checkShareExpiry } = require('../services/share_helper');
    if (checkShareExpiry(post, res)) return;
    // 닫힌 링크(보안등급·초안·삭제)는 앱 주소도 알려 주지 않는다 — 공개 본문과 같은 술어(2026-12-01 §6.2)
    if (require('../services/shareOpenable').shareOpenReason('post', post)) return errorResponse(res, 'not_found', 404);
    // 멤버 (owner/admin/member) 이면 PostsPage 안에서 ?post=:id 로 진입 가능
    const isMember = await assertMember(req.user.id, post.business_id, req.user.platform_role === 'platform_admin');
    return successResponse(res, {
      canAccess: !!isMember,
      appUrl: isMember ? require('../services/notification_link').withWorkspace(`/docs?post=${post.id}`, post.business_id) : null,
    });
  } catch (err) { next(err); }
});

// GET /api/posts/public/:token/attachments/:attId/download
// 공유 미리보기에서 첨부 파일 다운로드 (인증 없이 share_token 기반).
// post.share_token 검증 + 해당 post 의 attachments 중 하나 → 파일 스트리밍.
router.get('/public/:token/attachments/:attId/download', async (req, res, next) => {
  try {
    const post = await require('../services/sealedAttrs').findByToken(Post, 'share_token', req.params.token, {
      where: { status: 'published' },
      attributes: ['id', 'share_token', 'share_expires_at', 'share_password_hash', 'status', 'deleted_at', 'security_level'],
    });
    if (!post) return errorResponse(res, 'not_found_or_expired', 404);
    // 비밀번호 — 목록 응답이 준 서명(또는 헤더). 전에는 이 검사가 없었다.
    if (!(await require('../services/share_helper').verifyShareSub(post, req, req.params.token, `att:${req.params.attId}`))) {
      return res.status(401).json({ success: false, message: 'password_required', requires_password: true });
    }
    {
      const { shareOpenReason } = require('../services/shareOpenable');
      const why = shareOpenReason('post', post);
      if (why === 'expired') {
        return res.status(410).json({ success: false, code: 'share_expired', message: 'This share link has expired.' });
      }
      if (why) return errorResponse(res, 'not_found_or_expired', 404);
    }
    const att = await PostAttachment.findOne({
      where: { id: req.params.attId, post_id: post.id },
      include: [{ model: File, as: 'file' }],
    });
    if (!att || !att.file) return errorResponse(res, 'attachment_not_found', 404);
    const file = att.file;
    // ★ 목록에서 뺐어도 URL 을 알면 그대로 받아진다 — 여기서도 같은 기준으로 막는다.
    //   (한쪽만 막는 것은 막은 게 아니다)
    if (!require('../services/shareOpenable').isPublicFile(file)) {
      return errorResponse(res, 'attachment_not_shared', 403);
    }
    // Drive 는 리다이렉트하지 않는다 — 공유 문서를 받은 사람에게 구글 401 이다 (files.js 와 같은 함수).
    const body = await require('../services/attachmentStorage').readAttachmentBody(file);
    if (!body.ok) return errorResponse(res, body.msg, body.code);
    if (body.redirect) return res.redirect(body.redirect);
    // 한글 파일명 안전 — RFC 5987 filename*=UTF-8'' 우선 + ASCII fallback. res.download 의 default
    // Content-Disposition 는 ASCII only 라 한글 깨짐 → 직접 헤더 설정.
    const inl = require('../services/imageInline');
    if (inl.wantsPreview(req, file.mime_type, file.file_name)) return await inl.sendImagePreview(req, res, body, file, { ...inl.LINK_PREVIEW, tag: 'posts/public-attachment' });
    require('../services/fileServing').applyFileResponseHeaders(res, file, { disposition: buildContentDisposition(file.file_name) });
    return require('../services/attachmentStorage').sendAttachmentBody(res, body, 'posts/public-attachment');
  } catch (err) { next(err); }
});

module.exports = router;
// ogMeta 가 공유 페이지 본문 SSR 에 쓴다 — 추출 로직을 복사하지 말고 이걸 가져다 쓸 것.
//   ★ 반드시 `module.exports = router` **뒤**에 둘 것. 앞에 두면 그 대입에 통째로 덮여
//     조용히 undefined 가 된다 (문법검사·빌드는 전부 통과한다).
module.exports.extractBlockText = extractBlockText;
// #250 후속 — 워크스페이스 이전 워커가 Post 를 만들 때 content_text 를 같은 규칙으로 뽑아야 한다.
//   사본을 만들면 검색 프리뷰가 두 규칙으로 갈린다(Fable 설계 조건 4).
module.exports.extractText = extractText;
// post_revisions.js 가 같은 권한·격리·broadcast 규칙을 쓰도록 공유한다 — 사본을 만들면 규칙이 갈라진다.
module.exports.canEditPost = canEditPost;
// 읽기 술어 — 업무 첨부·일정 미팅자료·Q info 가 «이 문서를 붙여도/보여 줘도 되나» 를 같은 함수로 판정한다.
module.exports.canReadPost = canReadPost;
module.exports.broadcastPost = broadcastPost;
// 서명자 PDF(routes/signature_public `GET /sign/:token/pdf`)가 같은 조립을 쓴다 — PDF 를 두 벌로 만들면 갈라진다.
module.exports.buildPostPdf = buildPostPdf;
