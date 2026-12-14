// 표(table) — 동적 테이블 (Notion DB 패턴) CRUD.
//   ★ 이름 주의: 제품에 'Q record' 메뉴는 없다. 이것은 **Q docs 문서 안의 표**다.
//     Q info(kb_documents)와는 다른 물건이다. 경로·테이블 이름만 record 계열로 남아 있다
//     (businesses→워크스페이스 와 같은 정책). 프론트 App.tsx 상단 '이름 대응' 주석 참조.
// project_id NULL = 워크스페이스 전역, NOT NULL = 프로젝트 소속.
const express = require('express');
const secretCells = require('../services/secretCells');
const router = express.Router();
const crypto = require('crypto');
const { Op } = require('sequelize');
const { insertRow } = require('../services/recordRows');
const { QRecord, QRecordRow, QRecordAudit, User, Project, BusinessMember } = require('../models');
const { authenticateToken } = require('../middleware/auth');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { applyMemberDisplayName, applyMemberDisplayNameOne } = require('../services/displayName');
const { logAudit, auditDiff } = require('../services/auditService');

// ─── 권한 헬퍼 ───
//
// ★★ 표의 공개 범위는 **연결된 문서(Post)** 가 정한다. 표 자신의 vlevel/read_policy 는 보지 않는다.
//
// 왜: 같은 자산인데 진입점마다 술어가 갈라져 있었고, 그 갈라짐이 실제 유출로 재현됐다.
//   2026-09-03 실측 — post#185 는 L1(개인, 작성자만)인데 그 표(q_record#56)는 L3/read_policy='all'
//   이었다. `GET /api/posts/185` 는 403 인데 `GET /api/records/56` 은 **200** 이었다.
//   문서를 잠가도 표로 들어오면 열린다. 운영에도 같은 드리프트가 2건 있었다(post#7 L1 ↔ 표 L3).
//   같은 계열: memory feedback_list_blocked_search_open · feedback_predicate_must_match_both_sides
//
//   두 컬럼을 동기화하는 훅을 만드는 길은 택하지 않았다 — 그러면 세 번째 공식이 된다.
//   q_records 의 vlevel/read_policy 는 **파생값으로 죽이고**, 판정은 문서 하나로 모은다.
const survey = require('../services/survey');
const { blocksExternalShare } = require('../services/securityLevel');

// #460 — 설문 열쇠는 **설정 라우트에서만** 내린다(GET /:id/survey). 상세·목록·생성·수정 응답에서는 뺀다.
//   r.toJSON() 을 통째로 내보내면 표를 읽기만 하는 사람(고객 포함)이 응답 링크를 뽑는다(CLAUDE.md «응답에 자격증명을 싣지 않는다»).
function stripRecordSecrets(json) {
  if (!json || typeof json !== 'object') return json;
  const { survey_token: tok, survey_settings: _st, ...rest } = json;   // eslint-disable-line no-unused-vars
  return { ...rest, survey_on: !!tok };
}

// canViewRecord·canManageSurvey 는 services/surveyAccess 한 곳(설문 관리 라우트 survey_manage.js 와 같은 함수).
const { canViewRecord, canManageSurvey: canManageSurveyFor, canViewSurveyResponses } = require('../services/surveyAccess');

async function assertMember(userId, businessId, isPlatformAdmin) {
  if (isPlatformAdmin) return true;
  const m = await BusinessMember.findOne({ where: { business_id: businessId, user_id: userId } });
  return !!m;
}
async function getRole(userId, businessId, isPlatformAdmin) {
  if (isPlatformAdmin) return 'platform_admin';
  const m = await BusinessMember.findOne({ where: { business_id: businessId, user_id: userId }, attributes: ['role'] });
  return m?.role || null;
}
function newColId() { return 'c' + crypto.randomBytes(4).toString('hex'); }

async function secretColsUnsealed(rec, nextCols) {
  const rows = await QRecordRow.findAll({ where: { q_record_id: rec.id }, attributes: ['values'] });
  const ids = new Set();
  for (const row of rows) for (const id of secretCells.unsealedByColumnChange(rec.columns, nextCols, row.values)) ids.add(id);
  return [...ids];
}
// 응답의 비밀 칸 가리기는 services/secretCells.maskRows 한 곳(값은 «보기» 문에서만 — 감사 기록).
// 열 색 = 화면 팔레트(CELL_FILLS)의 key. 색 값을 그대로 받지 않는다 — 모양만 보고 그 외는 버린다
function colBgOf(v) {
  return typeof v === 'string' && /^[a-z]{2,12}$/.test(v) && v !== 'none' ? v : undefined;
}

// ─── 목록 (워크스페이스 전체) ───
// GET /api/records?business_id=X&project_id=Y&category=Z
router.get('/', authenticateToken, async (req, res, next) => {
  try {
    const businessId = Number(req.query.business_id);
    if (!businessId) return errorResponse(res, 'business_id required', 400);
    const isAdmin = req.user.platform_role === 'platform_admin';
    if (!(await assertMember(req.user.id, businessId, isAdmin))) return errorResponse(res, 'forbidden', 403);

    const where = { business_id: businessId };
    if (req.query.project_id) where.project_id = Number(req.query.project_id);
    if (req.query.category) where.category = req.query.category;

    // 사이클 N+50 — pagination. 행 누적 가능 — default 200 / max 500
    // ⚠️ 여기의 q_records 는 **Q info 가 아니다**. Q docs 문서 안의 '표'(posts.kind='table') 저장소다.
    //    Q info 화면(/info)은 kb_documents 다. 이 주석이 두 기능을 동일시해서 실제로 오등록이 났다(#359).
    const { parsePagination, paginatedResponse } = require('../middleware/errorHandler');
    const { limit, page, offset } = parsePagination(req, { defaultLimit: 200, maxLimit: 500 });
    const { rows: records, count } = await QRecord.findAndCountAll({
      where,
      order: [['position', 'ASC'], ['created_at', 'DESC']],
      include: [
        { model: User, as: 'creator', attributes: ['id', 'name'] },
        { model: Project, attributes: ['id', 'name'] },
      ],
      limit, offset,
      distinct: true,
    });

    // 행 카운트도 같이
    const ids = records.map(r => r.id);
    const counts = ids.length > 0
      ? await QRecordRow.findAll({
          attributes: ['q_record_id', [require('sequelize').fn('COUNT', '*'), 'cnt']],
          where: { q_record_id: { [Op.in]: ids } },
          group: ['q_record_id'],
        })
      : [];
    const cmap = Object.fromEntries(counts.map(c => [c.q_record_id, Number(c.get('cnt'))]));

    const data = records.map(r => ({
      ...stripRecordSecrets(r.toJSON()),
      row_count: cmap[r.id] || 0,
    }));
    await applyMemberDisplayName(data, businessId, ['creator']);
    return paginatedResponse(res, data, count, { limit, page, offset });
  } catch (err) { next(err); }
});

// ─── 카테고리 목록 ───
// GET /api/records/categories?business_id=X
router.get('/categories', authenticateToken, async (req, res, next) => {
  try {
    const businessId = Number(req.query.business_id);
    if (!businessId) return errorResponse(res, 'business_id required', 400);
    const isAdmin = req.user.platform_role === 'platform_admin';
    if (!(await assertMember(req.user.id, businessId, isAdmin))) return errorResponse(res, 'forbidden', 403);
    const rows = await QRecord.findAll({
      attributes: ['category'],
      where: { business_id: businessId, category: { [Op.ne]: null } },
      group: ['category'],
    });
    successResponse(res, rows.map(r => r.category).filter(Boolean));
  } catch (err) { next(err); }
});

// ─── 생성 ───
// POST /api/records  body: { business_id, project_id?, name, category?, description?, columns? }
router.post('/', authenticateToken, async (req, res, next) => {
  try {
    const { business_id, project_id = null, name, category = null, description = null, columns = null } = req.body || {};
    if (!business_id) return errorResponse(res, 'business_id required', 400);
    if (!name || !String(name).trim()) return errorResponse(res, 'name required', 400);
    const isAdmin = req.user.platform_role === 'platform_admin';
    if (!(await assertMember(req.user.id, Number(business_id), isAdmin))) return errorResponse(res, 'forbidden', 403);

    if (project_id) {
      const p = await Project.findOne({ where: { id: project_id, business_id } });
      if (!p) return errorResponse(res, 'invalid project_id', 400);
    }
    // 기본 컬럼 — 비어있으면 단순 1 컬럼 (이름)
    const defaultCols = [{ id: newColId(), name: '제목', type: 'text', order: 0 }];
    const cols = Array.isArray(columns) && columns.length > 0
      ? columns.map((c, i) => ({ id: c.id || newColId(), name: String(c.name || `컬럼 ${i+1}`), type: c.type || 'text', options: c.options, bg: colBgOf(c.bg), order: i }))
      : defaultCols;

    const r = await QRecord.create({
      business_id, project_id: project_id || null, name: String(name).trim(),
      category: category ? String(category).slice(0, 80) : null,
      description: description ? String(description).slice(0, 500) : null,
      columns: cols, created_by: req.user.id,
    });
    await QRecordAudit.create({ q_record_id: r.id, user_id: req.user.id, action: 'record.create' });

    // ★ 운영 #360 — 표를 만들면 **그것을 열 수 있는 자리도 같이 만든다.**
    //   Q record 메뉴는 폐지됐고(App.tsx: /records → /docs) 표를 여는 유일한 통로는
    //   post(kind='table') 다. 여기서 q_record 만 만들면 데이터는 살아 있는데 화면에서
    //   아무도 못 연다 — 운영에서 실제로 그렇게 됐다(#12 "앱 스토어 개발자 계정", 행 15건).
    //   가시성은 표의 것을 그대로 옮긴다 — 도달 가능하게 만드는 것이 더 넓게 보이게 하는 것이면 안 된다.
    let linkedPostId = null;
    try {
      const { Post } = require('../models');
      const post = await Post.create({
        business_id: Number(business_id),
        project_id: project_id || null,
        title: String(name).trim().slice(0, 200),
        content_json: null,
        content_text: description ? String(description).slice(0, 500) : null,
        category: category ? String(category).slice(0, 80) : null,
        author_id: req.user.id,
        status: 'published',
        kind: 'table',
        q_record_id: r.id,
        vlevel: r.vlevel || (project_id ? 'L2' : 'L3'),
        target_member_ids: r.target_member_ids || null,
      });
      linkedPostId = post.id;
    } catch (e) {
      // post 생성 실패가 표 생성을 되돌리지는 않는다(데이터 유실 방지). 다만 도달 불가 상태이므로
      // 백필 스크립트가 주워 갈 수 있게 로그를 남긴다 — scripts/backfill-orphan-record-posts.js
      console.warn('[records] 연결 post 생성 실패 — 표는 만들어졌으나 도달 불가:', r.id, e.message);
    }
    // 감사 — q_record_audits 는 표를 지우면 같이 지워지므로 영구 원장(AuditLog)에도 남긴다.
    logAudit(req, { action: 'record.create', targetType: 'q_record', targetId: r.id, businessId: Number(r.business_id), newValue: { name: r.name, project_id: r.project_id, post_id: linkedPostId, columns_count: cols.length } });
    successResponse(res, { ...stripRecordSecrets(r.toJSON()), post_id: linkedPostId }, 'record created', 201);
  } catch (err) { next(err); }
});

// ─── 상세 + 행 ───
// GET /api/records/:id
// 설문 응답 줄의 «응답자» — 칸이 아니라 조인(설계 v2 §5.2). 이름·이메일만 고른다(개인 열쇠 안 실음).
async function attachRespondents(rows, businessId) {
  const { SurveyRecipient } = require('../models');
  const ids = [...new Set(rows.map((x) => x.survey_recipient_id).filter(Boolean))];
  const recs = ids.length ? await SurveyRecipient.findAll({ where: { id: ids, business_id: businessId }, attributes: ['id', 'display_name', 'email'] }) : [];
  const byId = new Map(recs.map((x) => [x.id, x]));
  for (const row of rows) {
    const rc = row.survey_recipient_id ? byId.get(row.survey_recipient_id) : null;
    row.respondent = rc ? { name: rc.display_name || null, email: rc.email } : null;
  }
}

router.get('/:id', authenticateToken, async (req, res, next) => {
  try {
    const r = await QRecord.findByPk(req.params.id, {
      include: [
        { model: User, as: 'creator', attributes: ['id', 'name'] },
        { model: Project, attributes: ['id', 'name'] },
      ],
    });
    if (!r) return errorResponse(res, 'not_found', 404);
    const isAdmin = req.user.platform_role === 'platform_admin';
    if (!(await assertMember(req.user.id, r.business_id, isAdmin))) return errorResponse(res, 'forbidden', 403);
    // ★ 표의 공개 범위 = 연결된 문서. 워크스페이스 멤버라는 사실만으로 통과시키면
    //   개인(L1) 문서의 표를 남이 읽고 쓴다(2026-09-03 실측 유출).
    if (!(await canViewRecord(req.user.id, r, isAdmin)).ok) return errorResponse(res, 'forbidden', 403);
    const rBusinessId = r.business_id;
    // 설문 문서의 응답(줄)은 멤버 이상만 — 질문지(칸)는 문서를 볼 수 있는 사람이 본다(설계 v2 §7)
    const resp = await canViewSurveyResponses(req.user, r);

    const rows = resp.ok ? await QRecordRow.findAll({
      where: { q_record_id: r.id },
      order: [['position', 'ASC'], ['id', 'ASC']],
    }) : [];
    const masked = secretCells.maskRows(rows, r.columns).map((x) => (x && typeof x.toJSON === 'function' ? x.toJSON() : x));
    const json = { ...stripRecordSecrets(r.toJSON()), rows: masked, ...(resp.ok ? {} : { responses_hidden: true }) };
    if (resp.ok && resp.post && resp.post.kind === 'survey') await attachRespondents(json.rows, rBusinessId);
    await applyMemberDisplayNameOne(json, rBusinessId, ['creator']);
    successResponse(res, json);
  } catch (err) { next(err); }
});

// ─── 메타 수정 (이름·카테고리·설명·read_policy·columns) ───
router.put('/:id', authenticateToken, async (req, res, next) => {
  try {
    const r = await QRecord.findByPk(req.params.id);
    if (!r) return errorResponse(res, 'not_found', 404);
    const isAdmin = req.user.platform_role === 'platform_admin';
    if (!(await assertMember(req.user.id, r.business_id, isAdmin))) return errorResponse(res, 'forbidden', 403);
    // ★ 표의 공개 범위 = 연결된 문서. 워크스페이스 멤버라는 사실만으로 통과시키면
    //   개인(L1) 문서의 표를 남이 읽고 쓴다(2026-09-03 실측 유출).
    if (!(await canViewRecord(req.user.id, r, isAdmin)).ok) return errorResponse(res, 'forbidden', 403);

    const patch = {};
    if (req.body.name !== undefined) patch.name = String(req.body.name).slice(0, 200);
    if (req.body.category !== undefined) patch.category = req.body.category ? String(req.body.category).slice(0, 80) : null;
    if (req.body.description !== undefined) patch.description = req.body.description ? String(req.body.description).slice(0, 500) : null;
    if (req.body.read_policy !== undefined && ['all', 'owner'].includes(req.body.read_policy)) patch.read_policy = req.body.read_policy;
    if (Array.isArray(req.body.columns)) {
      patch.columns = req.body.columns.map((c, i) => ({
        id: c.id || newColId(),
        name: String(c.name || `컬럼 ${i+1}`),
        type: c.type || 'text',
        options: c.options,
        aggregate: c.aggregate || undefined,  // footer 집계 (sum/avg/count 등) — 누락 시 보존 안 됨 회귀 fix
        bg: colBgOf(c.bg),                    // 열 색(2026-10-12) — 팔레트 key 만. 누락하면 저장 때마다 지워진다
        order: i,
      }));
    }
    const recBefore = r.get({ plain: true, clone: true });
    const unsealedCols = patch.columns ? await secretColsUnsealed(r, patch.columns) : [];
    await r.update(patch);
    // 비밀 칸을 보통 칸으로 바꾸면 값이 표에 그대로 나온다 = 열람 → 같은 기록(Fable 12-14)
    for (const field of unsealedCols) await QRecordAudit.create({ q_record_id: r.id, user_id: req.user.id, action: 'secret.reveal', field, meta: { via: 'type_change' } });
    await QRecordAudit.create({ q_record_id: r.id, user_id: req.user.id, action: 'record.update', meta: { fields: Object.keys(patch) } });
    const recDiff = auditDiff(recBefore, r.get({ plain: true }), Object.keys(patch), { nameOnly: ['description', 'columns'] });
    if (recDiff) logAudit(req, { action: 'record.update', targetType: 'q_record', targetId: r.id, businessId: r.business_id, ...recDiff });
    successResponse(res, stripRecordSecrets(r.toJSON()));
  } catch (err) { next(err); }
});

// ─── 삭제 ───
router.delete('/:id', authenticateToken, async (req, res, next) => {
  try {
    const r = await QRecord.findByPk(req.params.id);
    if (!r) return errorResponse(res, 'not_found', 404);
    const isAdmin = req.user.platform_role === 'platform_admin';
    if (!(await assertMember(req.user.id, r.business_id, isAdmin))) return errorResponse(res, 'forbidden', 403);
    // ★ 표의 공개 범위 = 연결된 문서. 워크스페이스 멤버라는 사실만으로 통과시키면
    //   개인(L1) 문서의 표를 남이 읽고 쓴다(2026-09-03 실측 유출).
    if (!(await canViewRecord(req.user.id, r, isAdmin)).ok) return errorResponse(res, 'forbidden', 403);
    const role = await getRole(req.user.id, r.business_id, isAdmin);
    if (!['owner', 'platform_admin'].includes(role) && r.created_by !== req.user.id) {
      return errorResponse(res, '오너 또는 작성자만 삭제할 수 있습니다', 403);
    }
    const snap = { name: r.name, category: r.category, business_id: r.business_id, columns_count: (r.columns || []).length };
    // q_record_audits FK 가 ON DELETE 미명시 (RESTRICT) → 명시 destroy 필요.
    // record 삭제 시 QRecordAudit 영속 가치 잃음. AuditLog (사이클 N+54) 가 영구 audit 대체.
    await QRecordRow.destroy({ where: { q_record_id: r.id } });
    await QRecordAudit.destroy({ where: { q_record_id: r.id } });
    await r.destroy();
    // 사이클 N+54 — audit 통합. AuditLog 가 record 삭제 영구 박제.
    require('../services/auditService').logAudit(req, {
      action: 'record.delete',
      targetType: 'q_record',
      targetId: r.id,
      businessId: snap.business_id,
      oldValue: snap,
    });
    successResponse(res, { deleted: true });
  } catch (err) { next(err); }
});

// ─── 행 추가 ───
router.post('/:id/rows', authenticateToken, async (req, res, next) => { // audit-exempt: 행 단위 편집 원장은 q_record_audits(row.create) — 셀 값(비밀 칼럼 포함)은 AuditLog 에 싣지 않는다
  try {
    const r = await QRecord.findByPk(req.params.id);
    if (!r) return errorResponse(res, 'not_found', 404);
    const isAdmin = req.user.platform_role === 'platform_admin';
    if (!(await assertMember(req.user.id, r.business_id, isAdmin))) return errorResponse(res, 'forbidden', 403);
    // ★ 표의 공개 범위 = 연결된 문서. 워크스페이스 멤버라는 사실만으로 통과시키면
    //   개인(L1) 문서의 표를 남이 읽고 쓴다(2026-09-03 실측 유출).
    // 설문 문서의 응답 줄은 멤버 이상만(설계 v2 §7) — 표 문서는 종전 술어 그대로(services/surveyAccess)
    if (!(await canViewSurveyResponses(req.user, r)).ok) return errorResponse(res, 'forbidden', 403);

    // 2026-10-11 — 행 사이에 끼워 넣기(before/after_row_id). 없으면 맨 끝 — services/recordRows.insertRow 한 곳
    const row = await insertRow(r.id, req.body.values || {}, req.user.id,
      { beforeRowId: req.body.before_row_id, afterRowId: req.body.after_row_id });
    if (!row) return errorResponse(res, 'row not_found', 404);
    await QRecordAudit.create({ q_record_id: r.id, q_record_row_id: row.id, user_id: req.user.id, action: 'row.create' });
    // 응답에서 secret 마스킹
    const masked = secretCells.maskRows([row], r.columns)[0];
    successResponse(res, masked, 'row created', 201);
  } catch (err) { next(err); }
});

// ─── 행 수정 ───
router.put('/:id/rows/:rowId', authenticateToken, async (req, res, next) => { // audit-exempt: 행 단위 편집 원장은 q_record_audits(row.update) — 셀 값(비밀 칼럼 포함)은 AuditLog 에 싣지 않는다
  try {
    const r = await QRecord.findByPk(req.params.id);
    if (!r) return errorResponse(res, 'not_found', 404);
    const isAdmin = req.user.platform_role === 'platform_admin';
    if (!(await assertMember(req.user.id, r.business_id, isAdmin))) return errorResponse(res, 'forbidden', 403);
    // ★ 표의 공개 범위 = 연결된 문서. 워크스페이스 멤버라는 사실만으로 통과시키면
    //   개인(L1) 문서의 표를 남이 읽고 쓴다(2026-09-03 실측 유출).
    // 설문 문서의 응답 줄은 멤버 이상만(설계 v2 §7) — 표 문서는 종전 술어 그대로(services/surveyAccess)
    if (!(await canViewSurveyResponses(req.user, r)).ok) return errorResponse(res, 'forbidden', 403);
    const row = await QRecordRow.findOne({ where: { id: req.params.rowId, q_record_id: r.id } });
    if (!row) return errorResponse(res, 'row not_found', 404);

    const patch = {};
    if (req.body.values !== undefined) {
      // 마스킹된 값 ('••••••') 은 무시 — 실제 값만 업데이트
      const newValues = { ...(row.values || {}) };
      for (const [k, v] of Object.entries(req.body.values)) {
        if (v === '••••••') continue;
        newValues[k] = v;
      }
      patch.values = newValues;
    }
    if (req.body.position !== undefined) patch.position = Number(req.body.position);
    patch.updated_by = req.user.id;
    await row.update(patch);
    await QRecordAudit.create({ q_record_id: r.id, q_record_row_id: row.id, user_id: req.user.id, action: 'row.update' });
    const masked = secretCells.maskRows([row], r.columns)[0];
    successResponse(res, masked);
  } catch (err) { next(err); }
});

// ─── 행 삭제 ───
router.delete('/:id/rows/:rowId', authenticateToken, async (req, res, next) => {
  try {
    const r = await QRecord.findByPk(req.params.id);
    if (!r) return errorResponse(res, 'not_found', 404);
    const isAdmin = req.user.platform_role === 'platform_admin';
    if (!(await assertMember(req.user.id, r.business_id, isAdmin))) return errorResponse(res, 'forbidden', 403);
    // ★ 표의 공개 범위 = 연결된 문서. 워크스페이스 멤버라는 사실만으로 통과시키면
    //   개인(L1) 문서의 표를 남이 읽고 쓴다(2026-09-03 실측 유출).
    // 설문 문서의 응답 줄은 멤버 이상만(설계 v2 §7) — 표 문서는 종전 술어 그대로(services/surveyAccess)
    if (!(await canViewSurveyResponses(req.user, r)).ok) return errorResponse(res, 'forbidden', 403);
    const row = await QRecordRow.findOne({ where: { id: req.params.rowId, q_record_id: r.id } });
    if (!row) return errorResponse(res, 'row not_found', 404);
    await QRecordAudit.create({ q_record_id: r.id, q_record_row_id: row.id, user_id: req.user.id, action: 'row.delete' });
    await row.destroy();
    logAudit(req, { action: 'record.row_delete', targetType: 'q_record_row', targetId: row.id, businessId: r.business_id, oldValue: { q_record_id: r.id, position: row.position } }); // 셀 값은 싣지 않는다(비밀 칼럼)
    successResponse(res, { deleted: true });
  } catch (err) { next(err); }
});

// ─── 시크릿 reveal ───
// GET /api/records/:id/rows/:rowId/secret/:colId  →  { value }
router.get('/:id/rows/:rowId/secret/:colId', authenticateToken, async (req, res, next) => {
  try {
    const r = await QRecord.findByPk(req.params.id);
    if (!r) return errorResponse(res, 'not_found', 404);
    const isAdmin = req.user.platform_role === 'platform_admin';
    if (!(await assertMember(req.user.id, r.business_id, isAdmin))) return errorResponse(res, 'forbidden', 403);
    // ★ 표의 공개 범위 = 연결된 문서. 워크스페이스 멤버라는 사실만으로 통과시키면
    //   개인(L1) 문서의 표를 남이 읽고 쓴다(2026-09-03 실측 유출).
    // 설문 문서의 응답 줄은 멤버 이상만(설계 v2 §7) — 표 문서는 종전 술어 그대로(services/surveyAccess)
    if (!(await canViewSurveyResponses(req.user, r)).ok) return errorResponse(res, 'forbidden', 403);
    const row = await QRecordRow.findOne({ where: { id: req.params.rowId, q_record_id: r.id } });
    if (!row) return errorResponse(res, 'row not_found', 404);
    const col = (r.columns || []).find(c => c.id === req.params.colId);
    if (!col || col.type !== 'secret') return errorResponse(res, 'not a secret column', 400);
    let value;
    try { value = secretCells.openCell(r.columns, row.values, col.id, secretCells.aadRecord(r.business_id, r.id)); } catch (e) {
      console.error('[records.secret_reveal] 못 풂', row.id, col.id, e.message);
      return errorResponse(res, 'secret_unreadable', 500);
    }
    await QRecordAudit.create({
      q_record_id: r.id, q_record_row_id: row.id,
      user_id: req.user.id, action: 'secret.reveal', field: col.id,
    });
    successResponse(res, { value });
  } catch (err) { next(err); }
});
// ─── #460 설문 ─── 켜기·설정 = services/surveyAccess.canManageSurvey 한 곳(보내기 라우트도 같은 함수).
const canManageSurvey = (req, record) => canManageSurveyFor(req.user, record);

function surveyView(record, post, count) {
  return {
    enabled: !!record.survey_token,
    token: record.survey_token || null,
    path: record.survey_token ? `/public/survey/${record.survey_token}` : null,
    settings: survey.settingsOf(record),
    response_count: count,
    hard_cap: survey.HARD_CAP,
    // 문서 보안등급이 일반이 아니면 밖으로 열 수 없다(공유 링크와 같은 술어 — services/securityLevel)
    blocked: blocksExternalShare(post) ? 'security_level' : null,
  };
}

// GET /api/records/:id/survey — 설정(열쇠 포함). 켤 수 있는 사람만.
router.get('/:id/survey', authenticateToken, async (req, res, next) => {
  try {
    const r = await QRecord.findByPk(req.params.id);
    if (!r) return errorResponse(res, 'not_found', 404);
    const m = await canManageSurvey(req, r);
    if (!m.ok) return errorResponse(res, 'forbidden', 403);
    const count = await QRecordRow.count({ where: { q_record_id: r.id } });
    successResponse(res, surveyView(r, m.post, count));
  } catch (err) { next(err); }
});

// PUT /api/records/:id/survey — { enabled?, settings? }. 끄면 열쇠 NULL(옛 링크 즉시 죽음), 다시 켜면 새 열쇠.
router.put('/:id/survey', authenticateToken, async (req, res, next) => { // audit-exempt: 아래에서 q_record_audits(survey.update) + logAudit 로 남긴다
  try {
    const r = await QRecord.findByPk(req.params.id);
    if (!r) return errorResponse(res, 'not_found', 404);
    const m = await canManageSurvey(req, r);
    if (!m.ok) return errorResponse(res, 'forbidden', 403);
    const prev = survey.settingsOf(r);
    const patch = {};
    const settings = survey.sanitizeSettings(r, req.body.settings || {}, prev);
    if (req.body.enabled === true && !r.survey_token) {
      if (blocksExternalShare(m.post)) return errorResponse(res, 'security_level_blocks', 409);
      patch.survey_token = survey.newToken();
      settings.owner_id = req.user.id;
      if (!settings.title) settings.title = String(m.post.title || r.name || '').slice(0, 200);
    } else if (req.body.enabled === false && r.survey_token) {
      patch.survey_token = null;
    }
    try { patch.survey_settings = await require('../services/intakeCase').assertIntakeSettings(r, settings); } catch (e) { if (e.code && e.status) return errorResponse(res, e.code, e.status); throw e; }
    await r.update(patch);
    const action = patch.survey_token ? 'enable' : (patch.survey_token === null ? 'disable' : 'settings');
    await QRecordAudit.create({ q_record_id: r.id, user_id: req.user.id, action: 'survey.update', meta: { action } });
    logAudit(req, { action: `record.survey_${action}`, targetType: 'q_record', targetId: r.id, businessId: r.business_id });
    const count = await QRecordRow.count({ where: { q_record_id: r.id } });
    successResponse(res, surveyView(r, m.post, count));
  } catch (err) { next(err); }
});

// GET /api/records/:id/survey-stats?issue_id=&from=&to= — 계산 정본 services/surveyStats · 표 읽기 술어 + (설문이면) 멤버 이상(v2 §4.2).
router.get('/:id/survey-stats', authenticateToken, async (req, res, next) => {
  try {
    const r = await QRecord.findByPk(req.params.id);
    if (!r) return errorResponse(res, 'not_found', 404);
    const isAdmin = req.user.platform_role === 'platform_admin';
    if (!(await assertMember(req.user.id, r.business_id, isAdmin))) return errorResponse(res, 'forbidden', 403);
    const v = await canViewSurveyResponses(req.user, r);
    if (!v.ok) return errorResponse(res, 'forbidden', 403);
    const where = { q_record_id: r.id };
    const issueId = Number(req.query.issue_id);
    if (Number.isInteger(issueId) && issueId > 0) where.survey_issue_id = issueId;
    const range = {};
    const day = (x) => (/^\d{4}-\d{2}-\d{2}$/.test(String(x || '')) ? String(x) : null);
    if (day(req.query.from)) range[Op.gte] = new Date(`${day(req.query.from)}T00:00:00`);
    if (day(req.query.to)) range[Op.lt] = new Date(new Date(`${day(req.query.to)}T00:00:00`).getTime() + 86400000);
    if (Object.getOwnPropertySymbols(range).length) where.created_at = range;
    const rows = await QRecordRow.findAll({ where, attributes: ['id', 'values', 'created_by', 'created_at'], order: [['id', 'ASC']], limit: survey.HARD_CAP * 2 });
    const kind = v.post && v.post.kind === 'survey' ? 'survey' : 'table';
    const { statsOf } = require('../services/surveyStats');
    successResponse(res, { total: rows.length, survey_count: rows.filter((x) => x.created_by == null).length, kind, columns: statsOf(r, rows, kind) });
  } catch (err) { next(err); }
});

module.exports = router;
