// 고객 업무 흐름 «지금 여기 · 다음 할 일» — 읽기만 하는 한 곳 (2026-12-07)
//
// 설계 docs/CUSTOMER_FLOW_CONNECT_DESIGN.md (v1 + Fable 설계 판정 DESIGN-FIX 9건이 스펙).
// Irene: *"UI/UX에서 바로 제대로 인지할 수 있게 해줘 … 고객이 바로 바로 프로젝트에서 Q sales에서 연결하면서 일 가능하게."*
//
// 이미 있는 세 «단계» — 고객 영업 단계(clients.sales_stage) · 프로젝트 거래 단계(project_stages · projectStageEngine) ·
// 업무 상태(tasks.status) — 를 **읽기만** 해서 5칸 중 지금 칸과 다음 행동 하나를 낸다. 새 표·새 상태 없음.
//   ★ progressProject 를 부르지 않는다(Fable 부수 — 조회가 단계를 움직이면 안 된다). computeNextAction 은 읽기만 한다.
//   ★ 칸은 보는 사람과 무관하게(«나만 보기» 뺀 프로젝트 업무 전체의 참/거짓), 건수만 보는 사람 기준(taskListWhere) — Fable 2.
//   ★ 고객 쪽은 볼 수 없는 프로젝트의 이름·칸을 내지 않고, «프로젝트 0» 판정은 실제 존재로 — Fable 3.
//   ★ 응답에 금액·업무 제목 없음. 이름은 고객 표시명(우리 쪽 데이터)만.
const { Op } = require('sequelize');
const {
  Project, ProjectClient, ProjectStage, Task, TaskReviewer, Client, Invoice,
} = require('../models');
const {
  getUserScope, canSeeProject, taskListWhere, isMemberOrAbove,
} = require('../middleware/access_scope');
const { menuAllows } = require('../middleware/menu_permission');
const { stageWhere } = require('./reviewStage');
const engine = require('./projectStageEngine');

const STAGES_FULL = ['inquiry', 'contract', 'work', 'review', 'settle'];
const STAGES_INTERNAL = ['work', 'review'];
const OPEN_EXCLUDED = ['completed', 'canceled'];
// 거래 단계 행동 중 «사람이 해야 하는 것»(wait_* 는 업무가 다음 할 일이라 뒤로)
const DEAL_HUMAN = ['create_post', 'publish_post', 'request_signature', 'review_signature',
  'create_invoice', 'send_invoice', 'mark_paid', 'mark_tax_invoice'];
const DEAL_OWNER_ONLY = ['send_invoice', 'mark_paid', 'mark_tax_invoice'];   // routes/invoices.js assertInvoiceMutationOwner
const DEAL_PRE_CONTRACT = ['quote', 'proposal', 'sow', 'contract'];
const UNPAID = ['sent', 'partially_paid', 'overdue'];

function clientName(c) {
  return (c && (c.display_name || c.company_name || c.invite_email)) || null;
}

async function viewerPerms(businessId, user, scope) {
  const u = { id: user.id, platform_role: user.platform_role };
  const [qbillRead, qbillWrite, qsaleRead, qsaleWrite] = await Promise.all([
    menuAllows(businessId, u, 'qbill', 'read'),
    menuAllows(businessId, u, 'qbill', 'write'),
    menuAllows(businessId, u, 'qsale', 'read'),
    menuAllows(businessId, u, 'qsale', 'write'),
  ]);
  return {
    qbillRead, qbillWrite, qsaleRead, qsaleWrite,
    isOwner: !!(scope.isOwner || scope.isPlatformAdmin),
  };
}

// 칸 판정용 — «나만 보기»(L1) 를 뺀 프로젝트 업무 전체(보는 사람과 무관). 참/거짓·0 여부에만 쓴다.
async function projectTaskTruth(projectId) {
  const base = { project_id: projectId, status: { [Op.ne]: 'canceled' }, vlevel: { [Op.ne]: 'L1' } };
  const [total, open, review] = await Promise.all([
    Task.count({ where: base }),
    Task.count({ where: { ...base, status: { [Op.notIn]: OPEN_EXCLUDED } } }),
    Task.count({ where: { ...base, [Op.and]: [{ [Op.or]: [stageWhere(), { status: 'done_feedback' }] }] } }),
  ]);
  return { total, open, review };
}

// 보는 사람 기준 건수 — 숨은 업무가 숫자에 섞이지 않게(taskListWhere)
async function viewerTaskCounts(userId, businessId, scope, projectId) {
  const vis = await taskListWhere(userId, businessId, scope);
  if (!vis) return { total: 0, open: 0, to_review: 0, to_finish: 0 };
  const w = (extra) => ({ [Op.and]: [vis, { project_id: projectId, status: { [Op.ne]: 'canceled' } }, ...(extra ? [extra] : [])] });
  const [total, open, toFinish, myReviewRows] = await Promise.all([
    Task.count({ where: w() }),
    Task.count({ where: w({ status: { [Op.notIn]: OPEN_EXCLUDED } }) }),
    Task.count({ where: w({ status: 'done_feedback', assignee_id: userId }) }),
    TaskReviewer.findAll({ where: { user_id: userId, state: 'pending' }, attributes: ['task_id'] }),
  ]);
  const myReviewIds = myReviewRows.map((r) => r.task_id);
  const toReview = myReviewIds.length
    ? await Task.count({ where: w({ id: { [Op.in]: myReviewIds }, ...stageWhere(['reviewing']) }) })
    : 0;
  return { total, open, to_review: toReview, to_finish: toFinish };
}

async function dealState(projectId) {
  const [stages, docs, invCount] = await Promise.all([
    ProjectStage.findAll({ where: { project_id: projectId }, attributes: ['id', 'kind', 'status', 'linked_entity_id'] }),
    engine.loadDealDocs(projectId),
    Invoice.count({ where: { project_id: projectId } }),
  ]);
  const dealPosts = docs.posts.filter((p) => DEAL_PRE_CONTRACT.includes(p.category));
  // Fable 1 — 거래 «시작» = 연결 문서·완료 단계·거래 문서·청구서 중 하나라도 있음. 단계가 깔려 있는 것만으로는 시작이 아니다.
  const started = stages.some((s) => s.linked_entity_id || s.status === 'completed')
    || dealPosts.length > 0 || docs.billingPostIds.length > 0 || invCount > 0;
  const pick = engine.pickContractPost(docs.posts, docs.sigsByPost, docs.billingPostIds);
  const contractSigned = !!(pick && pick.sigs && pick.sigs.length && pick.sigs.every((s) => s.status === 'signed'));
  const next = stages.length ? await engine.computeNextAction(projectId) : null;
  return { started, contractSigned, next, invoiceCount: invCount };
}

async function moneySummary(projectId) {
  const rows = await Invoice.findAll({ where: { project_id: projectId }, attributes: ['status'] });
  return {
    invoices: rows.filter((r) => r.status !== 'canceled').length,
    drafts: rows.filter((r) => r.status === 'draft').length,
    unpaid: rows.filter((r) => UNPAID.includes(r.status)).length,
  };
}

/**
 * 프로젝트 한 개의 흐름.
 * @returns {null|object} null = 못 봄(호출부 404)
 */
async function forProject(projectId, user, opts = {}) {
  const project = await Project.findByPk(projectId, { attributes: ['id', 'business_id', 'name', 'status', 'kind', 'owner_user_id'] });
  if (!project) return null;
  const businessId = project.business_id;
  const scope = opts.scope || await getUserScope(user.id, businessId, user.platform_role);
  if (!isMemberOrAbove(scope) || !canSeeProject(scope, project.id)) return null;   // 고객·비멤버·숨은 프로젝트 = 못 봄
  const perms = opts.perms || await viewerPerms(businessId, user, scope);

  const pcs = await ProjectClient.findAll({ where: { project_id: project.id }, attributes: ['id', 'client_id', 'contact_name'] });
  const linkedIds = [...new Set(pcs.map((p) => p.client_id).filter(Boolean))];
  const linked = linkedIds.length
    ? await Client.findAll({ where: { id: linkedIds, business_id: businessId }, attributes: ['id', 'display_name', 'company_name', 'invite_email', 'sales_stage'] })
    : [];
  // 고객 프로젝트 = kind client 이고 고객(연결 행)이 있다. 내부·고객 0 은 ③④ 두 칸만(Fable 뼈대 — 숙제처럼 안 보이게)
  const isClientProject = project.kind !== 'internal' && pcs.length > 0;
  const stages = isClientProject ? STAGES_FULL : STAGES_INTERNAL;

  const [truth, counts, deal] = await Promise.all([
    projectTaskTruth(project.id),
    viewerTaskCounts(user.id, businessId, scope, project.id),
    isClientProject ? dealState(project.id) : Promise.resolve(null),
  ]);
  const closed = project.status === 'closed';
  const allDone = truth.total > 0 && truth.open === 0;
  const dealNext = deal && deal.started && deal.next && DEAL_HUMAN.includes(deal.next.action_kind) ? deal.next : null;

  // ── 지금 칸 ──
  let stage;
  if (!isClientProject) stage = (truth.review > 0 || allDone) ? 'review' : 'work';
  else if (closed) stage = 'settle';
  else if (truth.total === 0) stage = 'contract';                     // 새 고객 프로젝트 — 업무를 정하기 전
  else if (truth.review > 0) stage = 'review';
  else if (truth.open > 0) stage = 'work';   // 칸은 참값만 본다 — 보는 사람 건수로 가르지 않는다(Fable 완료 검증 비차단 1)
  else stage = 'settle';                                              // 업무가 다 끝남

  // ── 다음 할 일 하나 ──
  const projLink = (q) => `/projects/p/${project.id}${q ? `?${q}` : ''}`;
  let next = null;
  const deny = (kind, extra = {}) => ({ kind, allowed: false, ...extra });
  if (closed) {
    next = null;
  } else if (dealNext) {
    const ownerOnly = DEAL_OWNER_ONLY.includes(dealNext.action_kind);
    const needsBill = dealNext.action_kind === 'create_invoice';
    const allowed = ownerOnly ? perms.isOwner : (needsBill ? perms.qbillWrite : true);
    next = { kind: `deal.${dealNext.action_kind}`, link: dealNext.link || projLink('tab=transactions'), allowed };
  } else if (truth.total === 0) {
    next = { kind: 'add_tasks', link: projLink('tab=tasks&template=1'), allowed: true };
  } else if (counts.to_review > 0) {
    next = { kind: 'review_n', count: counts.to_review, link: projLink('tab=tasks'), allowed: true };
  } else if (counts.to_finish > 0) {
    next = { kind: 'finish_n', count: counts.to_finish, link: projLink('tab=tasks'), allowed: true };
  } else if (allDone) {
    if (isClientProject && deal && deal.invoiceCount === 0) {
      next = perms.qbillWrite
        ? { kind: 'deal.create_invoice', link: `/bills?tab=invoices&new=1&project=${project.id}`, allowed: true }
        : deny('deal.create_invoice');
    } else {
      next = perms.isOwner ? { kind: 'close_project', intent: 'close_project', allowed: true } : deny('all_done');
    }
  }

  // 거래 미착수 고객 프로젝트 — 거래 행동은 보조 글자 링크로만(Fable 1)
  const aside = (isClientProject && deal && !deal.started && deal.next && !closed)
    ? { kind: `deal.${deal.next.action_kind}`, link: deal.next.link || projLink('tab=transactions') }
    : null;

  // 성사 제안 — «다음» 자리를 차지하지 않는다(Fable 4): 고객 자체로 묶인 연결 고객 정확히 1명 + 계약 서명 완료 + 그 고객 won/lost 아님 + Q sale 쓰기
  let suggestWon = null;
  if (deal && deal.contractSigned && linked.length === 1 && perms.qsaleWrite) {
    const c = linked[0];
    if (!['won', 'lost'].includes(c.sales_stage || 'none')) suggestWon = { client_id: c.id, from: c.sales_stage || 'none' };
  }

  return {
    scope: 'project',
    project: { id: project.id, name: project.name, status: project.status, kind: project.kind || 'client' },
    stages, stage, next, aside, suggest_won: suggestWon,
    counts: {
      total: counts.total, open: counts.open, to_review: counts.to_review, to_finish: counts.to_finish,
      // 닫기 창 «안 끝난 업무 n» — 보는 사람 기준 건수(Fable 2)
    },
    money: perms.qbillRead && isClientProject ? await moneySummary(project.id) : null,
    clients: linked.map((c) => ({ id: c.id, name: clientName(c), link: perms.qsaleRead ? `/sale/${c.id}` : null })),
    unlinked_contacts: pcs.filter((p) => !p.client_id).length,
  };
}

/**
 * Q sale 고객 한 명의 흐름 — 호출부(라우트)가 Q sale 읽기 권한(readChain)을 이미 확인했다.
 * @returns {null|object} null = 고객 없음(404)
 */
async function forClient(businessId, clientId, user) {
  const client = await Client.findOne({
    where: { id: clientId, business_id: businessId },
    attributes: ['id', 'display_name', 'company_name', 'invite_email', 'sales_stage', 'status'],
  });
  if (!client) return null;
  const scope = await getUserScope(user.id, businessId, user.platform_role);
  if (!isMemberOrAbove(scope)) return null;
  const perms = await viewerPerms(businessId, user, scope);
  const salesStage = client.sales_stage || 'none';

  // 실제 존재(가시성 무관) — «프로젝트 0» 판정은 이것으로(Fable 3)
  const pcRows = await ProjectClient.findAll({ where: { client_id: client.id }, attributes: ['project_id'] });
  const allPids = [...new Set(pcRows.map((r) => Number(r.project_id)))];
  const projects = allPids.length
    ? await Project.findAll({ where: { id: allPids, business_id: businessId }, attributes: ['id', 'name', 'status'], order: [['created_at', 'DESC']] })
    : [];
  const visible = projects.filter((p) => canSeeProject(scope, p.id));
  const hiddenCount = projects.length - visible.length;

  if (projects.length === 0) {
    // 협력사(단계 없음)·실패 고객은 줄을 그리지 않는다 — 흐름 밖이다
    if (salesStage === 'none' || salesStage === 'lost') return { scope: 'client', client_id: client.id, stage: null, stages: STAGES_FULL, next: null, projects: [], hidden_count: 0 };
    const stage = salesStage === 'won' ? 'contract' : 'inquiry';
    const wantsProject = ['won', 'proposal', 'negotiation'].includes(salesStage);
    return {
      scope: 'client', client_id: client.id, sales_stage: salesStage,
      stages: STAGES_FULL, stage,
      next: wantsProject ? { kind: 'create_project', link: `/projects?new=1&client=${client.id}`, allowed: true } : null,
      projects: [], hidden_count: 0,
    };
  }

  const active = visible.filter((p) => p.status !== 'closed');
  // 보이는 진행 프로젝트가 하나면 그 프로젝트 기준 줄(같은 함수 — 두 화면이 갈라지지 않게)
  if (active.length === 1 && visible.length >= 1) {
    const pf = await forProject(active[0].id, user, { scope, perms });
    return {
      ...pf, scope: 'client', client_id: client.id, sales_stage: salesStage,
      projects: visible.slice(0, 3).map((p) => ({ id: p.id, name: p.name, status: p.status })),
      focus_project_id: active[0].id,
      hidden_count: hiddenCount, more_count: Math.max(0, visible.length - 3),
    };
  }
  // 여럿(또는 진행 0) — 고객 줄은 여러 프로젝트를 한 칸으로 뭉개지 않는다: 프로젝트마다 지금 칸(최대 3)
  const list = [];
  for (const p of (active.length ? active : visible).slice(0, 3)) {
    const pf = await forProject(p.id, user, { scope, perms });
    if (pf) list.push({ id: p.id, name: p.name, status: p.status, stage: pf.stage, stages: pf.stages });
  }
  return {
    scope: 'client', client_id: client.id, sales_stage: salesStage,
    stages: STAGES_FULL, stage: null, next: null,
    projects: list, hidden_count: hiddenCount,
    more_count: Math.max(0, (active.length ? active : visible).length - list.length),
  };
}

module.exports = { forProject, forClient, STAGES_FULL, STAGES_INTERNAL };
