// 세팅 초안 — 미리보기 계산 · 적용 · 되돌리기 (2026-12-21 · docs/WORKSPACE_SETUP_DRAFT_DESIGN.md §2~4)
//   상위 설계: docs/WORKSPACE_SETUP_STRATEGY.md · docs/WORKSPACE_SETUP_MATCHING_DESIGN.md (Fable)
//
// ★ 쓰는 문은 이 파일 하나다(workspace_setup_* · workspace_template_picks · businesses.setup_prompt).
// ★ 적용은 화면이 보낸 열쇠를 믿지 않는다 — 서버가 같은 답으로 미리보기를 **다시 계산**하고 그 안의 열쇠만 받는다.
// ★ 가짜 데이터를 만들지 않는다 — 만드는 것은 설정과 틀뿐(조직·역할·휴가 켜고 끄기·근무 시간·공휴일·추천 표시·
//   재무 메뉴 기본 권한·공개 페이지 서비스 이름). 고객·프로젝트·업무·대화는 만들지 않는다.
// ★ 넓히는 권한은 없다 — 권한 줄은 «멤버 기본 권한 Q bill = 없음» 하나(좁히기)이고 대표만 적용된다.
// ★ 자동 발송을 켜지 않는다 — 메일·알림을 보내는 설정은 건드리지 않는다. 공개 페이지 상태(public_page_status)도 그대로.
const { Op } = require('sequelize');
const { sequelize } = require('../config/database');
const B = require('../config/setupBundles');
const { INDUSTRY_CODES } = require('../config/industries');

const SUBS = ['tax', 'legal', 'labor', 'other'];
const NAME_MAX = { member_role: 30, department: 100, team: 100 };
const CUSTOM_MAX = 3;

class SetupError extends Error {
  constructor(code, http = 400) { super(code); this.code = code; this.http = http; }
}

const langOf = (biz) => (String(biz?.default_language || '').startsWith('en') ? 'en' : 'ko');
const pick = (obj, lang) => (obj ? obj[lang] || obj.ko : '');
const cleanName = (raw, max) => String(raw ?? '').trim().replace(/\s+/g, ' ').slice(0, max);
// 쓸모없는 이름(«기타»·«owner» 등 — memberRoles 의 금칙 한 벌)은 받지 않는다
const okName = (n) => !!n && !require('./memberRoles').isJunk(n);
const sameName = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

// ─────────────────────────────────────────────────────────────
// 답 정규화 — 모르는 값은 버린다(조용히 기본값으로 떨어뜨리지 않고, 필수인 size 는 400)
// ─────────────────────────────────────────────────────────────
function normalizeAnswers(raw, biz) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const size = String(src.size || '');
  if (!B.SIZES.includes(size)) throw new SetupError('size_required');
  const industry = INDUSTRY_CODES.includes(String(src.industry || ''))
    ? String(src.industry)
    : (INDUSTRY_CODES.includes(String(biz?.industry || '')) ? String(biz.industry) : 'other');
  const ind = B.INDUSTRIES[industry] || B.INDUSTRIES.other;
  const sub_industry = ind.sub ? (SUBS.includes(String(src.sub_industry || '')) ? String(src.sub_industry) : 'other') : null;
  const workstyles = Array.isArray(src.workstyles)
    ? [...new Set(src.workstyles.map(String).filter((w) => B.WORKSTYLES.includes(w)))].slice(0, 3)
    : ind.workstyles.slice(0, 3);
  const band = size === 's2_5' ? 'small' : size === 's6_15' ? 'mid' : 'big';
  let departments = [];
  if (size !== 'solo') {
    departments = Array.isArray(src.departments)
      ? [...new Set(src.departments.map(String).filter((d) => B.DEPARTMENTS[d]))]
      : ind.depts[band].slice();
    departments.sort((a, b) => B.DEPT_ORDER.indexOf(a) - B.DEPT_ORDER.indexOf(b));
  }
  const custom_names = size === 'solo' ? [] : (Array.isArray(src.custom_names) ? src.custom_names : [])
    .map((n) => cleanName(n, 30)).filter(okName).filter((n, i, arr) => arr.findIndex((x) => sameName(x, n)) === i).slice(0, CUSTOM_MAX);
  return { size, industry, sub_industry, workstyles, departments, custom_names };
}

// ─────────────────────────────────────────────────────────────
// 지금 상태 읽기 — 계산 함수(buildPlan)는 이 결과만 본다(DB 없이 시험할 수 있게)
// ─────────────────────────────────────────────────────────────
async function loadContext(businessId, { transaction } = {}) {
  const M = require('../models');
  const biz = await M.Business.findByPk(businessId, { transaction, lock: transaction ? transaction.LOCK.UPDATE : undefined });
  if (!biz) throw new SetupError('business_not_found', 404);
  const [depts, teams, roles, leaveTypes, taskTpls, docTpls, picks, humanMembers] = await Promise.all([
    M.Department.findAll({ where: { business_id: businessId }, attributes: ['id', 'name'], transaction }),
    M.Team.findAll({ where: { business_id: businessId }, attributes: ['id', 'name', 'department_id'], transaction }),
    M.MemberRole.findAll({ where: { business_id: businessId }, attributes: ['id', 'name'], transaction }),
    M.LeaveType.findAll({ where: { business_id: businessId, code: { [Op.ne]: null } }, attributes: ['id', 'code', 'is_active'], transaction }),
    M.TaskTemplate.findAll({ where: { is_system: true, seed_key: { [Op.ne]: null } }, attributes: ['id', 'seed_key', 'name'], transaction }),
    M.DocumentTemplate.findAll({ where: { is_system: true, seed_key: { [Op.ne]: null }, is_active: true }, attributes: ['id', 'seed_key', 'name', 'locale'], transaction }),
    M.WorkspaceTemplatePick.findAll({ where: { business_id: businessId }, attributes: ['template_type', 'template_id'], transaction }),
    sequelize.query(
      `SELECT bm.role FROM business_members bm JOIN users u ON u.id = bm.user_id
        WHERE bm.business_id = :biz AND bm.removed_at IS NULL AND bm.user_id IS NOT NULL
          AND bm.role IN ('owner','admin','member') AND COALESCE(u.is_ai, 0) = 0`,
      { replacements: { biz: businessId }, type: sequelize.QueryTypes.SELECT, transaction }),
  ]);
  const usage = await require('./memberRoles').usageCounts(businessId);
  return {
    biz,
    lang: langOf(biz),
    depts: depts.map((d) => d.get({ plain: true })),
    teams: teams.map((t) => t.get({ plain: true })),
    roles: roles.map((r) => r.get({ plain: true })),
    roleUsage: usage,
    leaveTypes: leaveTypes.map((l) => l.get({ plain: true })),
    taskTpl: new Map(taskTpls.map((t) => [t.seed_key, t.get({ plain: true })])),
    docTpl: new Map(docTpls.map((t) => [t.seed_key, t.get({ plain: true })])),
    picked: new Set(picks.map((p) => `${p.template_type}:${p.template_id}`)),
    plainMembers: humanMembers.filter((m) => m.role === 'member').length,
  };
}

// ─────────────────────────────────────────────────────────────
// 미리보기 계산 — 순서: 크기 뼈대 → 부서 블록 → 업종 덧씌움 → 일하는 방식 (매칭 설계 §5)
//   줄 = { key, kind, group, name?, label_key?, params?, default_on, exists, owner_only?, editable?, parent? }
//   name 이 있는 줄(조직·역할)은 만든 행의 글자 · label_key 줄은 화면이 setup:item.<label_key> 로 그린다.
// ─────────────────────────────────────────────────────────────
function buildPlan(answers, ctx) {
  const { lang } = ctx;
  const sk = B.SKELETON[answers.size];
  const ind = B.INDUSTRIES[answers.industry] || B.INDUSTRIES.other;
  const sub = ind.sub ? (B.SUB_INDUSTRIES[answers.industry] || {})[answers.sub_industry || 'other'] || null : null;
  const rename = ind.rename || {};
  const items = [];
  const add = (it) => { if (!items.some((x) => x.key === it.key)) items.push(it); };
  const hasDept = (name) => ctx.depts.some((d) => sameName(d.name, name));
  const hasTeam = (name) => ctx.teams.some((t) => sameName(t.name, name));
  const hasRole = (name) => ctx.roles.some((r) => sameName(r.name, name));

  const roleName = (deptKey, role, idx) => {
    if (deptKey === 'practice' && idx === 0 && sub && sub.role) return pick(sub.role, lang);
    return pick(rename[role.key] || role, lang);
  };
  const unitName = (deptKey) => {
    if (deptKey === 'practice' && sub && sub.unit) return pick(sk.org === 'teams' ? sub.team : sub.unit, lang);
    const d = B.DEPARTMENTS[deptKey];
    if (sk.org === 'teams') return pick(rename[`team.${deptKey}`] || d.team, lang);
    return pick(rename[`unit.${deptKey}`] || d, lang);
  };
  const teamName = (deptKey) => {
    if (deptKey === 'practice' && sub && sub.team) return pick(sub.team, lang);
    return pick(rename[`team.${deptKey}`] || B.DEPARTMENTS[deptKey].team, lang);
  };

  // ── 조직·역할 ──
  const plannedRoles = [];
  const roleItem = (key, name, parent) => {
    if (plannedRoles.length >= sk.roleCap) return;
    if (plannedRoles.some((n) => sameName(n, name))) return;
    plannedRoles.push(name);
    add({ key, kind: 'member_role', group: 'roles', name, default_on: true, exists: hasRole(name), editable: true, parent: parent || null });
  };
  if (sk.org === 'roles') {
    for (const d of answers.departments) {
      const blk = B.DEPARTMENTS[d];
      roleItem(blk.roles[0].key, roleName(d, blk.roles[0], 0), null);
    }
    answers.custom_names.forEach((n, i) => roleItem(`custom.role.${i}`, n, null));
  } else if (sk.org === 'teams' || sk.org === 'depts') {
    let units = 0;
    for (const d of answers.departments) {
      if (units >= sk.unitCap) break;
      units += 1;
      const uname = unitName(d);
      add({ key: `unit.${d}`, kind: 'department', group: 'org', name: uname, default_on: true, exists: hasDept(uname), editable: true });
      if (sk.org === 'depts') {
        const tname = teamName(d);
        add({ key: `team.${d}`, kind: 'team', group: 'org', name: tname, default_on: true, exists: hasTeam(tname), editable: true, parent: `unit.${d}` });
      }
    }
    answers.custom_names.forEach((n, i) => {
      if (units >= sk.unitCap) return;
      units += 1;
      add({ key: `custom.unit.${i}`, kind: 'department', group: 'org', name: n, default_on: true, exists: hasDept(n), editable: true });
    });
    // 역할 — 단위마다 첫 역할 → 부서장·팀장 → 단위마다 둘째 역할 (상한 안에서 · 큰 조직일수록 장 자리가 먼저)
    const unitDepts = answers.departments.slice(0, sk.unitCap);
    for (const d of unitDepts) roleItem(B.DEPARTMENTS[d].roles[0].key, roleName(d, B.DEPARTMENTS[d].roles[0], 0), `unit.${d}`);
    if (sk.org === 'depts') roleItem(B.LEAD_ROLES.dept.key, pick(B.LEAD_ROLES.dept, lang), null);
    roleItem(B.LEAD_ROLES.team.key, pick(B.LEAD_ROLES.team, lang), null);
    for (const d of unitDepts) roleItem(B.DEPARTMENTS[d].roles[1].key, roleName(d, B.DEPARTMENTS[d].roles[1], 1), `unit.${d}`);
  }

  // 안 쓰는 기본 역할 정리 — 묶음에 없고 · 아무도 안 쓰는 기본 세트 이름만
  if (sk.roleCleanup && plannedRoles.length) {
    const defaults = require('./memberRoles').DEFAULTS[lang] || [];
    const unused = ctx.roles
      .filter((r) => defaults.some((n) => sameName(n, r.name)))
      .filter((r) => !plannedRoles.some((n) => sameName(n, r.name)))
      .filter((r) => { const u = ctx.roleUsage.get(String(r.name).trim().toLowerCase()); return !u || (u.project + u.default) === 0; })
      .map((r) => r.name);
    if (unused.length) add({ key: 'roles.cleanup', kind: 'role_cleanup', group: 'roles', label_key: 'roles_cleanup', params: { names: unused }, default_on: true, exists: false });
  }

  // ── 휴가·근태·급여 ──
  if (sk.leaveKeep) {
    for (const lt of ctx.leaveTypes) {
      if (sk.leaveKeep.includes(lt.code)) continue;
      add({ key: `leave.off.${lt.code}`, kind: 'leave_type', group: 'leave', label_key: 'leave_off', params: { code: lt.code }, default_on: true, exists: !lt.is_active });
    }
  }
  const mods = require('./modules').modulesOf(ctx.biz);
  if (sk.attendanceOff && mods.attendance) add({ key: 'module.attendance_off', kind: 'module', group: 'work', label_key: 'attendance_off', default_on: true, exists: false, owner_only: true });
  if (sk.payrollOffer && !mods.payroll) add({ key: 'module.payroll_on', kind: 'module', group: 'work', label_key: 'payroll_on', default_on: false, exists: false, owner_only: true });
  if (!ctx.biz.work_hours) add({ key: 'work.hours', kind: 'work_hours', group: 'work', label_key: answers.size === 'solo' ? 'work_hours_solo' : 'work_hours', params: { from: 9, to: 18 }, default_on: true, exists: false });
  if (!ctx.biz.holiday_country && lang === 'ko') add({ key: 'work.holidays', kind: 'holiday_country', group: 'work', label_key: 'holidays', params: { country: 'KR' }, default_on: true, exists: false });

  // ── 틀·양식 (추천 표시) ──
  //   1단계 시스템 틀·양식은 한국어뿐(영어 견적·청구 양식 없음 — 설계 ⚑2) → 영어 워크스페이스는 언어가 맞는 것만.
  const ws = answers.workstyles;
  const clientFacing = ws.some((w) => w !== 'internal') || ws.length === 0;
  const sellOnly = ws.length > 0 && ws.every((w) => w === 'sell' || w === 'internal');
  let taskKeys = ind.deep ? (sub ? sub.tasks : ind.tasks).slice() : B.GENERIC.tasks.slice();
  for (const d of answers.departments) taskKeys.push(...B.DEPARTMENTS[d].tasks);
  if (ws.includes('retainer') && !taskKeys.some((k) => B.MONTHLY_TASKS.includes(k))) taskKeys.splice(ind.deep ? 1 : 0, 0, 'task.monthly_retainer');
  if (sellOnly) taskKeys = taskKeys.filter((k) => k !== 'task.quote_to_delivery');
  taskKeys = [...new Set(taskKeys)].filter((k) => ctx.taskTpl.has(k) && lang === 'ko').slice(0, sk.tplCap);
  let docKeys = ind.deep ? ind.docs.slice() : B.GENERIC.docs.slice();
  for (const d of answers.departments) docKeys.push(...B.DEPARTMENTS[d].docs);
  if (sellOnly) docKeys = docKeys.filter((k) => !B.SALES_DOC_KEYS.includes(k));
  if (!clientFacing) docKeys = docKeys.filter((k) => !B.CLIENT_DOC_KEYS.includes(k) && k !== 'doc.invoice_ko');
  docKeys = [...new Set(docKeys)].filter((k) => {
    const t = ctx.docTpl.get(k);
    return t && (t.locale === lang || t.locale === 'bilingual');
  }).slice(0, B.DOC_CAP);
  taskKeys.forEach((k) => {
    const t = ctx.taskTpl.get(k);
    add({ key: `tpl.${k}`, kind: 'template_pick', group: 'templates', name: t.name, params: { template_type: 'task', template_id: t.id }, default_on: true, exists: ctx.picked.has(`task:${t.id}`) });
  });
  docKeys.forEach((k) => {
    const t = ctx.docTpl.get(k);
    add({ key: `tpl.${k}`, kind: 'template_pick', group: 'documents', name: t.name, params: { template_type: 'document', template_id: t.id }, default_on: true, exists: ctx.picked.has(`document:${t.id}`) });
  });

  // ── 공개 페이지 서비스 초안 (비공개 그대로) ──
  if (ind.deep && clientFacing && !sellOnly) {
    const wp = require('./workspacePage');
    const saved = wp.savedEntryOf(ctx.biz);
    const hasServices = saved && Array.isArray(saved.services) && saved.services.length > 0;
    const services = (sub && sub.services) || ind.services || [];
    if (!hasServices && services.length) {
      add({ key: 'page.services', kind: 'public_page', group: 'page', label_key: 'page_services', params: { names: services.map((s) => pick(s, lang)) }, default_on: true, exists: false });
    }
  }

  // ── 권한 — 좁히기 하나(6명+ · 미리 체크 · 대표만) ──
  if (sk.financeNarrow) {
    const md = require('../middleware/menu_permission');
    const cur = ((ctx.biz.permissions || {}).member_defaults || {}).qbill || md.SYSTEM_DEFAULTS?.qbill || 'write';
    if (cur !== 'none') add({ key: 'perm.qbill_none', kind: 'member_default', group: 'permission', label_key: 'perm_qbill_none', params: { members: ctx.plainMembers }, default_on: true, exists: false, owner_only: true });
  }

  const notes = ind.noteKey ? [ind.noteKey] : [];
  return { bundle_version: B.BUNDLE_VERSION, answers, items, notes };
}

async function preview(businessId, rawAnswers) {
  await require('./leaveTypes').ensureDefaults(businessId);   // 시스템 휴가 종류는 목록을 읽을 때 생긴다 — 계산 전에 있게(멱등)
  const ctx = await loadContext(businessId);
  const answers = normalizeAnswers(rawAnswers, ctx.biz);
  return buildPlan(answers, ctx);
}

// ─────────────────────────────────────────────────────────────
// 적용 — 한 트랜잭션 · businesses 행 잠금(같은 워크스페이스 동시 적용 막기) · 두 번 눌러도 중복 0
// ─────────────────────────────────────────────────────────────
async function apply(businessId, { userId, isOwner, answers: rawAnswers, items: choices, bundle_version: clientVersion }) {
  if (clientVersion !== undefined && Number(clientVersion) !== B.BUNDLE_VERSION) throw new SetupError('bundle_changed', 409);
  const M = require('../models');
  // 휴가 시스템 종류는 목록을 읽을 때 생긴다(services/leaveTypes) — 계산 전에 있게
  await require('./leaveTypes').ensureDefaults(businessId);
  const chosen = new Map((Array.isArray(choices) ? choices : [])
    .filter((c) => c && typeof c.key === 'string').map((c) => [c.key, c]));
  const effects = { org: false, roles: false, perms: false, modules: false, leave: false };

  const result = await sequelize.transaction(async (transaction) => {
    const ctx = await loadContext(businessId, { transaction });
    const answers = normalizeAnswers(rawAnswers, ctx.biz);
    const plan = buildPlan(answers, ctx);
    const run = await M.WorkspaceSetupRun.create({
      business_id: businessId, user_id: userId, bundle_version: B.BUNDLE_VERSION, answers,
      preview_count: plan.items.length, applied_count: 0, status: 'applied',
    }, { transaction });
    const unitIds = new Map();   // unit.<x> → department id (새로 만든 것 또는 이미 있던 것)
    const rows = [];
    let applied = 0;
    const biz = ctx.biz;
    let permissions = biz.permissions && typeof biz.permissions === 'object' ? { ...biz.permissions } : {};
    const bizPatch = {};

    for (const it of plan.items) {
      const c = chosen.get(it.key);
      const on = !!(c && c.on === true);
      const row = { run_id: run.id, business_id: businessId, item_key: it.key, kind: it.kind, outcome: 'skipped_off', renamed: false };
      const parentOff = it.parent && it.kind === 'team' && !(chosen.get(it.parent) || {}).on;
      if (!on || parentOff) { rows.push(row); continue; }
      if (it.owner_only && !isOwner) { row.outcome = 'skipped_not_owner'; rows.push(row); continue; }
      let name = it.name;
      if (it.editable && c && typeof c.name === 'string') {
        const n = cleanName(c.name, NAME_MAX[it.kind] || 30);
        if (okName(n) && n !== it.name) { name = n; row.renamed = true; }
      }
      switch (it.kind) {
        case 'department': {
          const hit = ctx.depts.find((d) => sameName(d.name, name));
          if (hit) { unitIds.set(it.key, hit.id); row.outcome = 'skipped_exists'; row.target_id = hit.id; break; }
          const maxOrder = (await M.Department.max('sort_order', { where: { business_id: businessId }, transaction })) ?? -1;
          const d = await M.Department.create({ business_id: businessId, name, sort_order: maxOrder + 1 }, { transaction });
          ctx.depts.push({ id: d.id, name });
          unitIds.set(it.key, d.id);
          row.outcome = 'created'; row.target_id = d.id; row.after_value = { name };
          effects.org = true;
          break;
        }
        case 'team': {
          const deptId = unitIds.get(it.parent);
          if (!deptId) { row.outcome = 'skipped_off'; break; }
          const hit = ctx.teams.find((t) => sameName(t.name, name) && t.department_id === deptId);
          if (hit) { row.outcome = 'skipped_exists'; row.target_id = hit.id; break; }
          const t = await M.Team.create({ business_id: businessId, department_id: deptId, name, sort_order: 0 }, { transaction });
          ctx.teams.push({ id: t.id, name, department_id: deptId });
          row.outcome = 'created'; row.target_id = t.id; row.after_value = { name };
          effects.org = true;
          break;
        }
        case 'member_role': {
          const hit = ctx.roles.find((r) => sameName(r.name, name));
          if (hit) { row.outcome = 'skipped_exists'; row.target_id = hit.id; break; }
          const MR = require('./memberRoles');
          const made = await MR.ensureRole(businessId, name, { userId, transaction });
          const r = made ? await M.MemberRole.findOne({ where: { business_id: businessId, name: made }, transaction }) : null;
          if (!r) { row.outcome = 'skipped_exists'; break; }
          ctx.roles.push({ id: r.id, name: r.name });
          row.outcome = 'created'; row.target_id = r.id; row.after_value = { name: r.name };
          effects.roles = true;
          break;
        }
        case 'role_cleanup': {
          // ★ 쓰인 곳 0인 것만(미리보기가 걸렀고, 잠금 안에서 다시 센다) — 쓰인 곳이 없으니 칸 비우기(rewriteColumns)는 할 일이 없다.
          const usage = await require('./memberRoles').usageCounts(businessId);
          const gone = [];
          for (const nm of it.params.names) {
            const u = usage.get(String(nm).trim().toLowerCase());
            if (u && (u.project + u.default) > 0) continue;
            const r = await M.MemberRole.findOne({ where: { business_id: businessId, name: nm }, transaction });
            if (!r) continue;
            await r.destroy({ transaction });
            gone.push(nm);
          }
          row.outcome = gone.length ? 'removed' : 'skipped_exists'; row.before_value = { names: gone };
          if (gone.length) effects.roles = true;
          break;
        }
        case 'leave_type': {
          const lt = await M.LeaveType.findOne({ where: { business_id: businessId, code: it.params.code }, transaction });
          if (!lt || !lt.is_active) { row.outcome = 'skipped_exists'; break; }
          await lt.update({ is_active: false }, { transaction });
          row.outcome = 'updated'; row.target_id = lt.id; row.before_value = { is_active: true }; row.after_value = { is_active: false };
          effects.leave = true;
          break;
        }
        case 'module': {
          const key = it.key === 'module.attendance_off' ? 'attendance' : 'payroll';
          const want = it.key !== 'module.attendance_off';
          if (key === 'payroll' && want) {
            const can = await require('./plan').can(businessId, 'use_payroll');
            if (!can.ok) { row.outcome = 'skipped_off'; break; }
          }
          const cur = require('./modules').modulesOf(biz)[key];
          if (cur === want) { row.outcome = 'skipped_exists'; break; }
          bizPatch.modules = { ...(bizPatch.modules || (biz.modules && typeof biz.modules === 'object' ? biz.modules : {})), [key]: want };
          row.outcome = 'updated'; row.before_value = { [key]: cur }; row.after_value = { [key]: want };
          effects.modules = true;
          break;
        }
        case 'work_hours': {
          if (biz.work_hours) { row.outcome = 'skipped_exists'; break; }
          bizPatch.work_hours = { ...B.DEFAULT_WORK_HOURS };
          row.outcome = 'updated'; row.before_value = { work_hours: null }; row.after_value = { work_hours: bizPatch.work_hours };
          break;
        }
        case 'holiday_country': {
          if (biz.holiday_country) { row.outcome = 'skipped_exists'; break; }
          bizPatch.holiday_country = it.params.country;
          row.outcome = 'updated'; row.before_value = { holiday_country: null }; row.after_value = { holiday_country: it.params.country };
          break;
        }
        case 'template_pick': {
          const where = { business_id: businessId, template_type: it.params.template_type, template_id: it.params.template_id };
          const [p, created] = await M.WorkspaceTemplatePick.findOrCreate({ where, defaults: { ...where, source: 'setup', sort_order: applied }, transaction });
          row.outcome = created ? 'created' : 'skipped_exists'; row.target_id = p.id;
          break;
        }
        case 'public_page': {
          const wp = require('./workspacePage');
          const saved = wp.savedEntryOf(biz);
          if (saved && Array.isArray(saved.services) && saved.services.length) { row.outcome = 'skipped_exists'; break; }
          const base = saved ? wp.entryOf(biz) : wp.newDefaults();   // 처음 꾸미는 곳은 새 기본 가림(customer_entry PUT 과 같은 규칙)
          const services = it.params.names.map((n) => ({ name: n }));
          const ce = wp.normalizeEntry({ ...base, services }, { hadSaved: true });
          permissions = { ...permissions, customer_entry: ce };
          bizPatch.permissions = permissions;
          row.outcome = 'updated'; row.before_value = { customer_entry: saved || null }; row.after_value = { services: ce.services.map((s) => s.name) };
          break;
        }
        case 'member_default': {
          const md = (permissions.member_defaults && typeof permissions.member_defaults === 'object') ? permissions.member_defaults : {};
          const before = md.qbill || null;
          if (before === 'none') { row.outcome = 'skipped_exists'; break; }
          permissions = { ...permissions, member_defaults: { ...md, qbill: 'none' } };
          bizPatch.permissions = permissions;
          row.outcome = 'updated'; row.before_value = { qbill: before }; row.after_value = { qbill: 'none' };
          effects.perms = true;
          break;
        }
        default:
          row.outcome = 'skipped_off';
      }
      if (['created', 'updated', 'removed'].includes(row.outcome)) applied += 1;
      rows.push(row);
    }

    bizPatch.setup_prompt = 'done';
    await biz.update(bizPatch, { transaction });
    await M.WorkspaceSetupItem.bulkCreate(rows, { transaction });
    await run.update({ applied_count: applied }, { transaction });
    return { run_id: run.id, applied_count: applied, preview_count: plan.items.length,
      items: rows.map((r) => ({ key: r.item_key, outcome: r.outcome })) };
  });
  return { ...result, effects };
}

// ─────────────────────────────────────────────────────────────
// 되돌리기 — 쓰이지 않았고 고치지 않은 것만. 값 바꾼 줄은 지금 값이 그때 넣은 값과 같을 때만 되돌린다.
//   일부만 되돌린(partly_reverted) 적용은 다시 누를 수 있다 — 남겼던 줄(kept_*)만 다시 본다.
// ─────────────────────────────────────────────────────────────
async function revert(businessId, runId) {
  const M = require('../models');
  const effects = { org: false, roles: false, perms: false, modules: false, leave: false };
  const out = await sequelize.transaction(async (transaction) => {
    const biz = await M.Business.findByPk(businessId, { transaction, lock: transaction.LOCK.UPDATE });
    const run = await M.WorkspaceSetupRun.findOne({ where: { id: runId, business_id: businessId }, transaction, lock: transaction.LOCK.UPDATE });
    if (!biz || !run) throw new SetupError('run_not_found', 404);
    if (run.status === 'reverted') throw new SetupError('already_reverted', 409);
    const items = await M.WorkspaceSetupItem.findAll({ where: { run_id: run.id, [Op.or]: [{ reverted: null }, { reverted: { [Op.in]: ['kept_in_use', 'kept_edited'] } }], outcome: { [Op.in]: ['created', 'updated', 'removed'] } }, order: [['id', 'DESC']], transaction });
    const usage = await require('./memberRoles').usageCounts(businessId);
    let permissions = biz.permissions && typeof biz.permissions === 'object' ? { ...biz.permissions } : {};
    let modules = biz.modules && typeof biz.modules === 'object' ? { ...biz.modules } : {};
    const bizPatch = {};
    const results = [];
    const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

    for (const it of items) {
      let verdict = 'kept_edited';
      switch (it.kind) {
        case 'team': {
          const t = await M.Team.findOne({ where: { id: it.target_id, business_id: businessId }, transaction });
          if (!t) { verdict = 'removed'; break; }
          if (!sameName(t.name, it.after_value?.name)) break;
          const used = await M.BusinessMember.count({ where: { business_id: businessId, team_id: t.id, removed_at: null }, transaction });
          if (used || t.lead_user_id) { verdict = 'kept_in_use'; break; }
          await t.destroy({ transaction }); verdict = 'removed'; effects.org = true;
          break;
        }
        case 'department': {
          const d = await M.Department.findOne({ where: { id: it.target_id, business_id: businessId }, transaction });
          if (!d) { verdict = 'removed'; break; }
          if (!sameName(d.name, it.after_value?.name)) break;
          const [members, teams] = await Promise.all([
            M.BusinessMember.count({ where: { business_id: businessId, department_id: d.id, removed_at: null }, transaction }),
            M.Team.count({ where: { business_id: businessId, department_id: d.id }, transaction }),
          ]);
          if (members || teams || d.lead_user_id) { verdict = 'kept_in_use'; break; }
          await d.destroy({ transaction }); verdict = 'removed'; effects.org = true;
          break;
        }
        case 'member_role': {
          const r = await M.MemberRole.findOne({ where: { id: it.target_id, business_id: businessId }, transaction });
          if (!r) { verdict = 'removed'; break; }
          if (!sameName(r.name, it.after_value?.name)) break;
          const u = usage.get(String(r.name).trim().toLowerCase());
          if (u && (u.project + u.default) > 0) { verdict = 'kept_in_use'; break; }
          await r.destroy({ transaction }); verdict = 'removed'; effects.roles = true;
          break;
        }
        case 'role_cleanup': {
          const MR = require('./memberRoles');
          for (const nm of (it.before_value?.names || [])) await MR.ensureRole(businessId, nm, { transaction });
          verdict = 'restored'; effects.roles = true;
          break;
        }
        case 'leave_type': {
          const lt = await M.LeaveType.findOne({ where: { id: it.target_id, business_id: businessId }, transaction });
          if (!lt || lt.is_active) break;
          await lt.update({ is_active: true }, { transaction }); verdict = 'restored'; effects.leave = true;
          break;
        }
        case 'module': {
          const [k] = Object.keys(it.after_value || {});
          const now = require('./modules').modulesOf({ modules })[k];
          if (now !== it.after_value[k]) break;
          modules = { ...modules, [k]: it.before_value[k] }; bizPatch.modules = modules; verdict = 'restored'; effects.modules = true;
          break;
        }
        case 'work_hours': {
          if (!same(biz.work_hours, it.after_value?.work_hours)) break;
          bizPatch.work_hours = null; verdict = 'restored';
          break;
        }
        case 'holiday_country': {
          if (biz.holiday_country !== it.after_value?.holiday_country) break;
          bizPatch.holiday_country = null; verdict = 'restored';
          break;
        }
        case 'template_pick': {
          await M.WorkspaceTemplatePick.destroy({ where: { id: it.target_id, business_id: businessId }, transaction });
          verdict = 'removed';
          break;
        }
        case 'public_page': {
          const ce = permissions.customer_entry;
          const names = Array.isArray(ce?.services) ? ce.services.map((s) => s.name) : [];
          if (!same(names, it.after_value?.services)) break;
          // ★ 서비스 칸만 되돌린다 — 적용 뒤 사람이 쓴 소개·숨김·예약·문의 폼·태그는 그대로(Fable 게이트 12-21 차단 2)
          const prev = it.before_value?.customer_entry;
          const prevServices = Array.isArray(prev?.services) ? prev.services : [];
          permissions = { ...permissions, customer_entry: { ...ce, services: prevServices } };
          bizPatch.permissions = permissions; verdict = 'restored';
          break;
        }
        case 'member_default': {
          const md = (permissions.member_defaults && typeof permissions.member_defaults === 'object') ? { ...permissions.member_defaults } : {};
          if (md.qbill !== 'none') break;
          if (it.before_value?.qbill) md.qbill = it.before_value.qbill; else delete md.qbill;
          permissions = { ...permissions, member_defaults: md }; bizPatch.permissions = permissions; verdict = 'restored'; effects.perms = true;
          break;
        }
        default: break;
      }
      await it.update({ reverted: verdict }, { transaction });
      results.push({ key: it.item_key, result: verdict });
    }
    if (Object.keys(bizPatch).length) await biz.update(bizPatch, { transaction });
    const kept = results.some((r) => r.result === 'kept_in_use' || r.result === 'kept_edited');
    await run.update({ status: kept ? 'partly_reverted' : 'reverted', reverted_at: new Date() }, { transaction });
    return { run_id: run.id, results };
  });
  return { ...out, effects };
}

async function setPrompt(businessId, status) {
  if (status !== 'skipped') throw new SetupError('invalid_status');
  const { Business } = require('../models');
  const [n] = await Business.update({ setup_prompt: 'skipped' }, { where: { id: businessId, setup_prompt: 'pending' } });
  return n > 0;
}

async function state(businessId) {
  const M = require('../models');
  const biz = await M.Business.findByPk(businessId, { attributes: ['id', 'industry', 'default_language', 'setup_prompt'] });
  if (!biz) throw new SetupError('business_not_found', 404);
  const [rows] = await sequelize.query(
    `SELECT COUNT(*) AS n FROM business_members bm JOIN users u ON u.id = bm.user_id
      WHERE bm.business_id = :biz AND bm.removed_at IS NULL AND bm.user_id IS NOT NULL
        AND bm.role IN ('owner','admin','member') AND COALESCE(u.is_ai, 0) = 0`, { replacements: { biz: businessId } });
  const n = Number(rows[0]?.n || 1);
  const size_guess = n <= 1 ? 'solo' : n <= 5 ? 's2_5' : n <= 15 ? 's6_15' : n <= 50 ? 's16_50' : 's51';
  const runs = await M.WorkspaceSetupRun.findAll({ where: { business_id: businessId }, order: [['id', 'DESC']], limit: 3,
    attributes: ['id', 'status', 'applied_count', 'created_at'] });
  const ind = B.INDUSTRIES[biz.industry] || null;
  return {
    prompt: biz.setup_prompt,
    defaults: { industry: biz.industry || null, size_guess, lang: langOf(biz) },
    catalog: {
      sizes: B.SIZES, workstyles: B.WORKSTYLES, departments: B.DEPT_ORDER, subs: SUBS,
      industry_defaults: Object.fromEntries(Object.entries(B.INDUSTRIES).map(([k, v]) => [k, { workstyles: v.workstyles, depts: v.depts, sub: !!v.sub }])),
    },
    deep: ind ? !!ind.deep : false,
    runs: runs.map((r) => r.get({ plain: true })),
  };
}

module.exports = { SetupError, normalizeAnswers, buildPlan, loadContext, preview, apply, revert, setPrompt, state, langOf };

/**
 * 틀·양식 목록에 추천 표시를 붙이고 맨 앞으로 — 목록 라우트 두 곳(task_templates · docs/templates)이 같이 부른다.
 * 추천 표시는 이 워크스페이스의 workspace_template_picks 만(다른 워크스페이스 표시는 안 섞인다).
 */
async function orderByPicks(businessId, type, list) {
  if (!businessId || !Array.isArray(list) || !list.length) return list;
  const { WorkspaceTemplatePick } = require('../models');
  const picks = await WorkspaceTemplatePick.findAll({ where: { business_id: businessId, template_type: type }, attributes: ['template_id', 'sort_order'] });
  if (!picks.length) return list;
  const rank = new Map(picks.map((p) => [Number(p.template_id), p.sort_order]));
  const tagged = list.map((t, i) => ({ t: { ...t, recommended: rank.has(Number(t.id)) }, i }));
  tagged.sort((a, b) => {
    const ra = rank.has(Number(a.t.id)) ? rank.get(Number(a.t.id)) : null;
    const rb = rank.has(Number(b.t.id)) ? rank.get(Number(b.t.id)) : null;
    if (ra !== null && rb !== null) return ra - rb || a.i - b.i;
    if (ra !== null) return -1;
    if (rb !== null) return 1;
    return a.i - b.i;
  });
  return tagged.map((x) => x.t);
}
module.exports.orderByPicks = orderByPicks;
