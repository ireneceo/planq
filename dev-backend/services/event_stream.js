// services/event_stream.js — 워크스페이스 활동 타임라인 (읽기 전용)
// ─────────────────────────────────────────────────────────
//   6개 원장 테이블을 business_id 로 통합해 시간 역순 이벤트로 병합한다.
//   owner/admin 운영 뷰가 소비한다(라우트에서 게이트). 쓰기·부작용 0 → Fable 게이트 불필요.
//
//   business_id 도출:
//     audit_logs · invoice_status_history · project_status_history → 직접 컬럼
//     task_status_history → Task(task_id).business_id (join)
//     bill_events         → entity(invoice/quote).business_id (polymorphic, 2-step)
//     messages            → Conversation(conversation_id).business_id (join, 메타데이터만·본문 제외)
//
//   actor 정규화: user_id · actor_user_id · changed_by · sender_id → actor_user_id.
//     users.is_ai 로 사람/AI 파생(사후 배치 조회).

const { Op } = require('sequelize');
const {
  AuditLog, TaskStatusHistory, InvoiceStatusHistory, ProjectStatusHistory,
  BillEvent, Message, Task, Conversation, Invoice, Quote, User,
} = require('../models');

// 소스 카테고리 — kinds 필터가 이 이름들을 받는다
const SOURCES = ['audit', 'task', 'invoice', 'project', 'bill', 'message'];

const iso = (d) => (d ? new Date(d).toISOString() : null);

// 감사 action 조건 — opts.actions(허용 목록) · opts.excludeActionPrefix(감출 접두어)
function actionWhere(opts) {
  const cond = {};
  if (Array.isArray(opts.actions)) cond[Op.in] = opts.actions.length ? opts.actions : ['__none__'];
  if (opts.excludeActionPrefix) cond[Op.notLike] = `${opts.excludeActionPrefix}%`;
  return Object.getOwnPropertySymbols(cond).length ? { action: cond } : {};
}

// ─── 통합 스트림 ───
//   opts: { since?: Date|ISO, actor?: userId, kinds?: string[], limit?: number }
//   반환: [{ id, source, kind, at, actor_user_id, actor_name, actor_is_ai,
//            entity_type, entity_id, from_status, to_status, summary }] (시간 역순)
async function getWorkspaceStream(businessId, opts = {}) {
  const bizId = Number(businessId);
  if (!bizId) return [];

  const since = opts.since ? new Date(opts.since) : null;
  const actor = opts.actor ? Number(opts.actor) : null;
  const kinds = (Array.isArray(opts.kinds) && opts.kinds.length)
    ? opts.kinds.filter((k) => SOURCES.includes(k))
    : SOURCES;
  const limit = Math.min(Math.max(Number(opts.limit) || 100, 1), 500);
  // 이미 본 행이 조금 섞여 오므로 넉넉히 — 인덱스 있는 조회라 실제 페치는 존재 행수로 바운드된다.
  //   limit 에 연동하면 limit=1 일 때 창이 24로 좁아져 같은 시각 대량 클러스터에서 조기 종료했다(실측).
  const perSource = 400;   // 소스별 최대 limit → 병합 후 상위 limit 로 다시 자른다

  const timeWhere = since ? { created_at: { [Op.gte]: since } } : {};
  const want = (k) => kinds.includes(k);
  const jobs = [];

  // ── audit_logs (business_id 직접, actor=user_id) ──
  if (want('audit')) jobs.push(
    AuditLog.findAll({
      where: {
        business_id: bizId, ...(actor ? { user_id: actor } : {}), ...timeWhere,
        // 활동 기록 «관리 행위만»(routes/activity.js scope=admin) · 급여 감추기 — services/activityLabels 표에서 온다
        ...actionWhere(opts),
      },
      attributes: ['id', 'action', 'target_type', 'target_id', 'user_id', 'created_at'],
      order: [['created_at', 'DESC']], limit: perSource, raw: true,
    }).then((rows) => rows.map((r) => ({
      id: `audit:${r.id}`, source: 'audit', kind: r.action,
      at: iso(r.created_at), actor_user_id: r.user_id,
      entity_type: r.target_type || null, entity_id: r.target_id || null,
      from_status: null, to_status: null, summary: r.action,
    })))
  );

  // ── invoice_status_history (business_id 직접, actor=changed_by) ──
  if (want('invoice')) jobs.push(
    InvoiceStatusHistory.findAll({
      where: { business_id: bizId, ...(actor ? { changed_by: actor } : {}), ...timeWhere },
      attributes: ['id', 'invoice_id', 'from_status', 'to_status', 'changed_by', 'created_at'],
      order: [['created_at', 'DESC']], limit: perSource, raw: true,
    }).then((rows) => rows.map((r) => ({
      id: `invoice:${r.id}`, source: 'invoice', kind: `invoice.${r.to_status}`,
      at: iso(r.created_at), actor_user_id: r.changed_by,
      entity_type: 'invoice', entity_id: r.invoice_id,
      from_status: r.from_status || null, to_status: r.to_status || null,
      summary: `invoice ${r.from_status || '·'} → ${r.to_status}`,
    })))
  );

  // ── project_status_history (business_id 직접, actor=changed_by) ──
  if (want('project')) jobs.push(
    ProjectStatusHistory.findAll({
      where: { business_id: bizId, ...(actor ? { changed_by: actor } : {}), ...timeWhere },
      attributes: ['id', 'project_id', 'from_status', 'to_status', 'changed_by', 'created_at'],
      order: [['created_at', 'DESC']], limit: perSource, raw: true,
    }).then((rows) => rows.map((r) => ({
      id: `project:${r.id}`, source: 'project', kind: `project.${r.to_status}`,
      at: iso(r.created_at), actor_user_id: r.changed_by,
      entity_type: 'project', entity_id: r.project_id,
      from_status: r.from_status || null, to_status: r.to_status || null,
      summary: `project ${r.from_status || '·'} → ${r.to_status}`,
    })))
  );

  // ── task_status_history (Task.business_id join, actor=actor_user_id) ──
  if (want('task')) jobs.push(
    TaskStatusHistory.findAll({
      where: { ...(actor ? { actor_user_id: actor } : {}), ...timeWhere },
      attributes: ['id', 'task_id', 'event_type', 'from_status', 'to_status', 'actor_user_id', 'created_at'],
      include: [{ model: Task, attributes: ['id'], where: { business_id: bizId }, required: true }],
      order: [['created_at', 'DESC']], limit: perSource,
    }).then((rows) => rows.map((r) => ({
      id: `task:${r.id}`, source: 'task', kind: `task.${r.event_type || r.to_status}`,
      at: iso(r.created_at), actor_user_id: r.actor_user_id,
      entity_type: 'task', entity_id: r.task_id,
      from_status: r.from_status || null, to_status: r.to_status || null,
      summary: `task ${r.event_type || `${r.from_status || '·'} → ${r.to_status}`}`,
    })))
  );

  // ── bill_events (polymorphic — invoice/quote id 를 먼저 모은 뒤 IN 조회) ──
  if (want('bill')) jobs.push((async () => {
    const [invIds, quoteIds] = await Promise.all([
      Invoice.findAll({ where: { business_id: bizId }, attributes: ['id'], raw: true }).then((r) => r.map((x) => x.id)),
      Quote.findAll({ where: { business_id: bizId }, attributes: ['id'], raw: true }).then((r) => r.map((x) => x.id)),
    ]);
    const or = [];
    if (invIds.length) or.push({ entity_type: 'invoice', entity_id: { [Op.in]: invIds } });
    if (quoteIds.length) or.push({ entity_type: 'quote', entity_id: { [Op.in]: quoteIds } });
    if (!or.length) return [];
    const rows = await BillEvent.findAll({
      where: { ...(actor ? { actor_user_id: actor } : {}), ...timeWhere, [Op.or]: or },
      attributes: ['id', 'entity_type', 'entity_id', 'event_type', 'actor_user_id', 'created_at'],
      order: [['created_at', 'DESC']], limit: perSource, raw: true,
    });
    return rows.map((r) => ({
      id: `bill:${r.id}`, source: 'bill', kind: `bill.${r.event_type}`,
      at: iso(r.created_at), actor_user_id: r.actor_user_id,
      entity_type: r.entity_type, entity_id: r.entity_id,
      from_status: null, to_status: null, summary: `${r.entity_type} ${r.event_type}`,
    }));
  })());

  // ── messages (Conversation.business_id join, actor=sender_id, 본문 제외·메타데이터만) ──
  if (want('message')) jobs.push(
    Message.findAll({
      where: { is_deleted: false, kind: { [Op.ne]: 'system' }, ...(actor ? { sender_id: actor } : {}), ...timeWhere },
      attributes: ['id', 'conversation_id', 'sender_id', 'created_at'],
      include: [{ model: Conversation, attributes: ['id'], where: { business_id: bizId }, required: true }],
      order: [['created_at', 'DESC']], limit: perSource,
    }).then((rows) => rows.map((r) => ({
      id: `message:${r.id}`, source: 'message', kind: 'message.sent',
      at: iso(r.created_at), actor_user_id: r.sender_id,
      entity_type: 'conversation', entity_id: r.conversation_id,
      from_status: null, to_status: null, summary: 'message sent',
    })))
  );

  const merged = (await Promise.all(jobs)).flat();
  merged.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  const top = merged.slice(0, limit);

  // ── actor 배치 조회 — 사람/AI 파생 ──
  const actorIds = [...new Set(top.map((e) => e.actor_user_id).filter(Boolean))];
  const actorMap = new Map();
  if (actorIds.length) {
    const users = await User.findAll({
      where: { id: { [Op.in]: actorIds } },
      attributes: ['id', 'name', 'username', 'is_ai'], raw: true,
    });
    users.forEach((u) => actorMap.set(u.id, u));
  }
  return top.map((e) => {
    const u = e.actor_user_id ? actorMap.get(e.actor_user_id) : null;
    return {
      ...e,
      actor_name: u ? (u.name || u.username || null) : null,
      actor_is_ai: u ? !!u.is_ai : false,
    };
  });
}

// ─── 프로젝트 히스토리 스트림 (#229) ───────────────────────────────────────
//
// 위 getWorkspaceStream 과 **다른 함수인 이유**:
//   ① 축이 다르다 — 저건 business_id 로 모으고, 이건 project_id 로 모은다.
//      audit·bill·message 는 프로젝트로 도출되지 않거나(감사·정산) 히스토리를 잡음으로 덮는다(메시지).
//   ② 권한이 다르다 — 저건 owner/admin 운영 뷰라 visibility 필터가 아예 없다.
//      여기는 **프로젝트 멤버 전원**이 보므로, 필터를 안 깔면 남의 개인 자료가 샌다.
//   그래서 저 함수는 한 글자도 건드리지 않고 골격만 복제한다.
//
// 커서 페이징 — 병합 스트림이라 offset/count 가 부정확하다. `before`(ISO) 이전 것만 소스별로
//   뽑아 병합하고 상위 limit 을 자른다.
/**
 * "5 → 1000279" 처럼 **숫자 id 만** 담긴 옛 히스토리 비고인가.
 * 담당자·프로젝트 변경 비고를 이름으로 바꾸기 전(2026-08-25)의 행을 가려낸다.
 * 이름이 숫자로만 이뤄지는 경우는 없으므로 오검출 위험이 없다.
 */
function looksLikeRawIdNote(eventType, note) {
  if (!note) return false;
  if (eventType !== 'assignee_change' && eventType !== 'project_change') return false;
  return /^\s*(\d+|—|-)\s*→\s*(\d+|—|-)\s*$/.test(String(note));
}

// ★ 'note' 는 **프로젝트 메모(ProjectNote)** 다. Q Note 회의록은 별도 서비스(SQLite)라
//   여기서 직접 못 읽어, 여태 히스토리에 아예 안 실렸다(Irene 2026-09-03: "히스토리에 안 쌓여").
//   'qnote' 를 별도 소스로 둔다 — 같은 이름에 두 가지를 담으면 어느 쪽이 빠졌는지 알 수 없다.
// ★ 2026-09-13 — 'manual'(사람이 적은 주요 이슈)과 'interaction'(연결된 고객의 상담 기록) 추가.
//   Irene: *"고객 상담내용에 추가되는 메모들이 생겨도 프로젝트가 연결되어 있으면 가져와서 연결하는 거 맞지?"*
//   → 여태 **아니었다.** 히스토리 소스에 상담 기록이 아예 없었다.
// ★ 2026-11-20 — 'mail'(프로젝트에 걸린 메일 스레드의 메시지)과 'issue'(채팅·메일·개요에서 적은 project_issues) 추가.
//   Irene: *"프로젝트 히스토리에 고객이 보낸 메일도 연결하자. 그리고 채팅으로 소통하는 주요이슈도 추가되는 거 맞아?"*
//   → 둘 다 **아니었다.** 설계 docs/PROJECT_HISTORY_MAIL_ISSUE_DESIGN.md (Fable 설계 판정).
const PROJECT_SOURCES = ['project', 'task', 'post', 'file', 'note', 'qnote', 'invoice', 'manual', 'interaction', 'mail', 'issue'];

// 이벤트 id 는 `<접두어>:<원장 id>` — 커서 비교를 위해 둘로 나눈다.
function parseEventId(id) {
  const str = String(id || '');
  const i = str.lastIndexOf(':');
  if (i < 0) return { prefix: str, num: 0 };
  return { prefix: str.slice(0, i), num: Number(str.slice(i + 1)) || 0 };
}

async function getProjectStream(project, viewerUserId, opts = {}) {
  const projectId = Number(project && project.id);
  if (!projectId) return [];
  const bizId = Number(project.business_id);
  const viewer = Number(viewerUserId) || 0;

  const before = opts.before ? new Date(opts.before) : null;
  const beforeId = opts.beforeId ? String(opts.beforeId) : null;
  const limit = Math.min(Math.max(Number(opts.limit) || 50, 1), 200);
  // 이미 본 행이 조금 섞여 오므로 넉넉히 — 인덱스 있는 조회라 실제 페치는 존재 행수로 바운드된다.
  //   limit 에 연동하면 limit=1 일 때 창이 24로 좁아져 같은 시각 대량 클러스터에서 조기 종료했다(실측).
  const perSource = 400;
  const kinds = (Array.isArray(opts.kinds) && opts.kinds.length)
    ? opts.kinds.filter((k) => PROJECT_SOURCES.includes(k))
    : PROJECT_SOURCES;
  const want = (k) => kinds.includes(k);
  // ★ 커서는 **(시각, 소스, 원장 id) 전순서**로 잡는다.
  //   `created_at < before` 단독이면 같은 시각 묶음이 경계에 걸릴 때 잔여가 영영 도달 불가고,
  //   `<=` 단독이면 매번 같은 행을 다시 가져와 커서가 전진하지 못한다(둘 다 실측했다).
  //   같은 시각에서는 소스 접두어 → 원장 id 순으로 잘라 낸다.
  const cur = beforeId ? parseEventId(beforeId) : null;
  // 업무 사건은 볼 수 있는 업무만 — 읽기 판정 한 곳(taskListWhere). 남의 «나만 보기» 업무 제목이 히스토리로 새지 않게(2026-10-12).
  const taskVis = (await require('../middleware/access_scope').taskListWhere(viewer, bizId)) || { id: -1 };

  // ★ 커서 절단은 **한 곳에서만** 한다 — 병합 후 (at, 소스, 원장 id) 전순서 필터.
  //   SQL 로 정교하게 자르려던 첫 시도는 두 번 깨졌다:
  //     ① 테이블마다 시각 정밀도가 다르다 — project_notes 는 `datetime`(초), posts 는 `datetime(3)`.
  //        MySQL 은 DATETIME(0) 컬럼을 소수점 있는 값과 비교할 때 **초로 반올림**해서, 커서가
  //        밀리초를 가진 행일 때 같은 초의 노트가 통째로 빠졌다(실측 0건).
  //     ② 같은 초 안에서 id 순서와 시각 순서가 일치하지 않는다(밀리초가 있으면 id 작은 쪽이 더 늦다).
  //   그래서 SQL 은 **경계 초까지 넉넉히** 가져오고(초 단위 내림), 정확한 비교는 아래 필터가 한다.
  //   대신 이미 본 행이 섞여 오므로 소스별로 넉넉히 오버페치한다 — 안 그러면 커서가 전진하지 못한다.
  //   경계 초의 **끝**(.999)까지 포함해야 한다 — 초로 내림하면 같은 초의 밀리초 행(post .785)이
  //   잘려 나간다(실측: limit 작을 때 post 유실). 넉넉히 담고 아래 필터가 정확히 자른다.
  //   해결: **커서와 같은 소스**는 그 테이블에서 나온 시각이라 정밀도가 일치한다 → 정확 비교 가능.
  //         (`< before` 또는 `= before AND id > 커서id`. 같은 초 클러스터가 아무리 커도 창에 안 갇힌다.)
  //         **다른 소스**는 `<= before` — `<` 를 쓰면 위 반올림 때문에 같은 초가 통째로 빠지고,
  //         `<=` 면 반올림이 오히려 경계 초를 포함시켜 준다. 이미 본 행이 조금 섞여 와도 필터가 자른다.
  const timeWhereOn = (prefix, col) => {
    if (!before) return {};
    if (!cur || prefix !== cur.prefix) return { [col]: { [Op.lte]: before } };
    return {
      [Op.or]: [
        { [col]: { [Op.lt]: before } },
        { [col]: before, id: { [Op.gt]: cur.num } },
      ],
    };
  };
  const timeWhereFor = (prefix) => timeWhereOn(prefix, 'created_at');
  // ★ 시각이 `occurred_at` 인 소스용 — 사람이 정한 시점으로 정렬·커서를 잡는다.
  //   `created_at` 으로 자르면 "지난주 일을 오늘 적은" 항목이 커서를 건너뛴다.
  const timeWhereAt = (prefix) => timeWhereOn(prefix, 'occurred_at');

  const {
    Post, File, ProjectNote, Project,
  } = require('../models');

  const jobs = [];

  // ── 프로젝트 생성 + 상태 전이 ──
  if (want('project')) {
    jobs.push(
      ProjectStatusHistory.findAll({
        where: { project_id: projectId, ...timeWhereFor('project') },
        // note 컬럼은 처음부터 있었는데 응답에 싣지 않아, 상태를 바꾸며 남긴 사유가
        //   화면에 영영 안 나왔다(전용 라우트 GET /:id/status-history 만 쓰고 있었고 그건 아무도 안 부른다).
        attributes: ['id', 'from_status', 'to_status', 'changed_by', 'note', 'created_at'],
        order: [['created_at', 'DESC'], ['id', 'ASC']], limit: perSource, raw: true,
      }).then((rows) => rows.map((r) => ({
        id: `project:${r.id}`, source: 'project', kind: `project.${r.to_status}`,
        at: iso(r.created_at), actor_user_id: r.changed_by,
        entity_type: 'project', entity_id: projectId,
        from_status: r.from_status || null, to_status: r.to_status || null,
        title: project.name || null,
        note: r.note || null,
      })))
    );
    // 생성 이벤트는 원장이 없다 — projects.created_at 으로 1건 합성한다.
    //   ★ 여기서 strict `<` 로 잘라내면 **전순서에 참여하지 못해 영구 유실**된다.
    //   프로젝트 생성과 템플릿 시드는 같은 초를 공유하는 것이 흔한데(실측: dev 프로젝트 35),
    //   커서가 그 시각의 다른 소스에 걸리는 순간 "프로젝트 시작" 이 영영 안 나온다.
    //   동시각이면 일단 만들고, 아래 병합 후 필터가 같은 전순서로 자르게 둔다.
    //   (cur 가 없는 옛 경로는 중복 방지를 위해 strict `<` 유지.)
    const createdAt = project.created_at || project.createdAt;
    const createdMs = createdAt ? new Date(createdAt).getTime() : 0;
    const includeCreated = !!createdAt && (
      !before
      || createdMs < before.getTime()
      // 같은 **초** 면 일단 만들고 아래 전순서 필터가 자르게 둔다 (정밀도가 달라 밀리초로 비교하면 샌다)
      || (!!cur && Math.floor(createdMs / 1000) === Math.floor(before.getTime() / 1000))
    );
    if (includeCreated) {
      jobs.push(Promise.resolve([{
        id: `project-created:${projectId}`, source: 'project', kind: 'project.created',
        at: iso(createdAt), actor_user_id: project.owner_user_id || null,
        entity_type: 'project', entity_id: projectId,
        from_status: null, to_status: null, title: project.name || null,
      }]));
    }
  }

  // ── 업무 ──
  if (want('task')) {
    // 업무 생성 — **접기 대상**이다. 실측(운영 프로젝트 3): 업무 41개 프로젝트에서 생성 41행이
    //   그대로 들어와 히스토리의 대부분을 차지했고, 사용자에게는 "업무 목록"으로 보였다
    //   (Irene 2026-08-25: "프로젝트 히스토리는 좀 의미없이 업무리스트 같아서").
    //   그렇다고 지우면 "언제 업무가 늘었나"를 잃는다 → groupable 로 표시해 화면이 한 줄로 접는다.
    jobs.push(
      Task.findAll({
        where: { project_id: projectId, business_id: bizId, ...timeWhereFor('task-created'), [Op.and]: [taskVis] },
        attributes: ['id', 'title', 'created_by', 'created_at'],
        order: [['created_at', 'DESC'], ['id', 'ASC']], limit: perSource, raw: true,
      }).then((rows) => rows.map((r) => ({
        id: `task-created:${r.id}`, source: 'task', kind: 'task.created',
        at: iso(r.created_at), actor_user_id: r.created_by,
        entity_type: 'task', entity_id: r.id,
        from_status: null, to_status: null, title: r.title || null,
        groupable: true,
      })))
    );

    // 업무 워크플로우 사건 — 여기가 프로젝트에서 "무슨 일이 있었나" 의 본체다.
    //   옛 코드는 to_status IN ('completed','canceled') 만 통과시켰다. 컨펌 요청·승인·수정요청·
    //   담당자 변경·마감일 변경이 **이미 DB 에 다 기록돼 있는데 버려지고 있었다.**
    //
    //   그렇다고 전종을 넣으면 반대쪽으로 무너진다 — 실측(운영 프로젝트 3, 총 188행) 중
    //   status_change 가 85행(in_progress↔waiting 반복)이고 title_change·ack·reviewer_add 가
    //   23행이다. 이건 사건이 아니라 조작 로그다. 그래서 **되돌릴 수 없는 큰 전이만** 남긴다.
    const WORKFLOW_EVENTS = [
      'review_submit',    // 컨펌 요청
      'approve',          // 승인
      'revision',         // 수정요청
      'completed',        // 완료
      'revert',           // 되돌림
      'assignee_change',  // 담당자 변경
      'due_change',       // 마감일 변경 — 대행 업무에서 일정 밀림은 프로젝트 레벨 사건이다
      'project_change',   // 프로젝트 이관
    ];
    //   status_change 는 churn 이 많다 → 되돌리기 어려운 목적지만 (완료·취소·보류)
    const MEANINGFUL_STATUS = ['completed', 'canceled', 'on_hold'];
    jobs.push(
      // ★ 컬럼명이 원장마다 다르다 — task_status_history 는 `actor_user_id`,
      //   project_status_history 는 `changed_by`. 같다고 가정하면 500 이 난다(실제로 났다).
      TaskStatusHistory.findAll({
        where: {
          [Op.or]: [
            { event_type: { [Op.in]: WORKFLOW_EVENTS } },
            { event_type: 'status_change', to_status: { [Op.in]: MEANINGFUL_STATUS } },
          ],
          ...timeWhereFor('task-status'),
        },
        // ★ include 가 있으면 raw:true 를 못 쓴다 → 결과가 **인스턴스**다. 그때 attributes 에
        //   컬럼명('created_at')을 넣으면 값이 dataValues 에만 실려 `r.created_at` 이 undefined 가 된다.
        //   그러면 at 이 null 이 되어 아래 filter 에서 **에러도 경고도 없이 통째로 사라진다**
        //   (이 브랜치가 통으로 죽어 task 완료/취소가 히스토리에 영영 안 나왔다).
        //   모델 속성명 'createdAt' 을 쓴다.
        attributes: ['id', 'task_id', 'event_type', 'from_status', 'to_status',
          'actor_user_id', 'target_user_id', 'round', 'note', 'createdAt'],
        include: [{ model: Task, attributes: ['id', 'title'], where: { project_id: projectId, business_id: bizId, [Op.and]: [taskVis] }, required: true }],
        order: [['created_at', 'DESC'], ['id', 'ASC']], limit: perSource,
      }).then((rows) => rows.map((r) => ({
        id: `task-status:${r.id}`, source: 'task',
        // status_change 는 목적지가 곧 사건이다 (task.completed / task.canceled / task.on_hold)
        kind: r.event_type === 'status_change' ? `task.${r.to_status}` : `task.${r.event_type}`,
        at: iso(r.createdAt), actor_user_id: r.actor_user_id,
        entity_type: 'task', entity_id: r.task_id,
        from_status: r.from_status || null, to_status: r.to_status || null,
        title: (r.Task && r.Task.title) || null,
        // 사건을 문장으로 만들 재료 — 옛 응답에는 없어서 화면이 "라벨 + 제목" 밖에 못 그렸다
        target_user_id: r.target_user_id || null,
        round: r.round ?? null,
        // 옛 행 가리기 — 2026-08-25 이전 assignee_change/project_change 는 note 에 **id 원문**이
        //   들어 있다("5 → 1000279"). 사람이 읽는 기록에 내부 식별자를 보일 수 없다.
        //   쓰기측은 이미 이름으로 고쳤고, 이미 쌓인 행만 여기서 숨긴다(대상 이름이 그 역할을 한다).
        note: looksLikeRawIdNote(r.event_type, r.note) ? null : (r.note || null),
      })))
    );
  }

  // ── 문서(post) ──
  //   ★ vlevel 은 nullable 이다. `vlevel != 'L1'` 로만 쓰면 NULL 행이 SQL 3치 논리로 통째로 빠진다.
  if (want('post')) {
    jobs.push(
      Post.findAll({
        // ★ [Op.or] 를 같은 객체에 두 번 쓰면 뒤엣것이 앞엣것을 **통째로 덮는다**(심볼도 그냥 키다).
        //   timeWhereFor 가 Op.or 를 돌려줄 수 있어, 커서 조건이 조용히 사라졌었다 → [Op.and] 로 합친다.
        where: {
          project_id: projectId, business_id: bizId,
          [Op.and]: [
            timeWhereFor('post'),
            { [Op.or]: [
              { vlevel: { [Op.is]: null } },
              { vlevel: { [Op.ne]: 'L1' } },
              { author_id: viewer },
            ] },
            // «특정 멤버» 문서는 명단·작성자에게만 — 프로젝트 멤버·대표도 명단 밖이면 제목이 안 보인다(2026-12-15 ADMIN_VISIBILITY · Fable 완료 검증 B3, 파일 블록과 같은 선)
            require('sequelize').literal(`(NOT (\`Post\`.\`vlevel\` <=> 'L2' AND \`Post\`.\`target_member_ids\` IS NOT NULL AND JSON_LENGTH(\`Post\`.\`target_member_ids\`) > 0)`
              + ` OR \`Post\`.\`author_id\` = ${Number(viewer) || 0} OR JSON_CONTAINS(\`Post\`.\`target_member_ids\`, '${Number(viewer) || 0}'))`),
          ],
        },
        attributes: ['id', 'title', 'author_id', 'created_at'],
        order: [['created_at', 'DESC'], ['id', 'ASC']], limit: perSource, raw: true,
      }).then((rows) => rows.map((r) => ({
        id: `post:${r.id}`, source: 'post', kind: 'post.created',
        at: iso(r.created_at), actor_user_id: r.author_id,
        entity_type: 'post', entity_id: r.id,
        from_status: null, to_status: null, title: r.title || null,
      })))
    );
  }

  // ── 파일 ──
  if (want('file')) {
    jobs.push(
      File.findAll({
        where: {
          project_id: projectId, business_id: bizId, deleted_at: null,
          [Op.and]: [
            timeWhereFor('file'),
            { [Op.or]: [
              { vlevel: { [Op.is]: null } },
              { vlevel: { [Op.ne]: 'L1' } },
              { uploader_id: viewer },
            ] },
            // «특정 멤버»(L2 + 명단) 파일은 명단·올린 사람에게만 — 프로젝트 소속이 남아도 프로젝트 멤버 전원 이력에 이름이 나가지 않게(2026-11-27)
            require('sequelize').literal(`(NOT (\`File\`.\`vlevel\` <=> 'L2' AND \`File\`.\`target_member_ids\` IS NOT NULL AND JSON_LENGTH(\`File\`.\`target_member_ids\`) > 0)`
              + ` OR \`File\`.\`uploader_id\` = ${Number(viewer) || 0} OR JSON_CONTAINS(\`File\`.\`target_member_ids\`, '${Number(viewer) || 0}'))`),
          ],
        },
        attributes: ['id', 'file_name', 'uploader_id', 'created_at'],
        order: [['created_at', 'DESC'], ['id', 'ASC']], limit: perSource, raw: true,
      }).then((rows) => rows.map((r) => ({
        id: `file:${r.id}`, source: 'file', kind: 'file.uploaded',
        at: iso(r.created_at), actor_user_id: r.uploader_id,
        entity_type: 'file', entity_id: r.id,
        from_status: null, to_status: null, title: r.file_name || null,
      })))
    );
  }

  // ── 노트 (personal 은 본인 것만) ──
  if (want('note')) {
    jobs.push(
      ProjectNote.findAll({
        where: {
          project_id: projectId,
          [Op.and]: [
            timeWhereFor('note'),
            { [Op.or]: [
              { visibility: { [Op.ne]: 'personal' } },
              { author_user_id: viewer },
            ] },
          ],
        },
        attributes: ['id', 'body', 'author_user_id', 'created_at'],
        order: [['created_at', 'DESC'], ['id', 'ASC']], limit: perSource, raw: true,
      }).then((rows) => rows.map((r) => ({
        id: `note:${r.id}`, source: 'note', kind: 'note.created',
        at: iso(r.created_at), actor_user_id: r.author_user_id,
        entity_type: 'note', entity_id: r.id,
        from_status: null, to_status: null,
        title: String(r.body || '').replace(/\s+/g, ' ').trim().slice(0, 80) || null,
      })))
    );
  }

  // ── 수동 히스토리 (사람이 직접 적은 주요 이슈) — 2026-09-13 ──
  //   Irene: *"프로젝트 히스토리는 주요 이슈를 직접 넣는 거야."*
  //   ★ 시각은 `occurred_at`(사람이 정한 시점)이다 — 적은 시각이 아니다.
  if (want('manual')) {
    const { ProjectHistoryEntry } = require('../models');
    jobs.push(
      ProjectHistoryEntry.findAll({
        where: { project_id: projectId, deleted_at: null, [Op.and]: [timeWhereAt('manual')] },
        attributes: ['id', 'title', 'body', 'created_by', 'occurred_at', 'client_visible'],
        order: [['occurred_at', 'DESC'], ['id', 'DESC']], limit: perSource, raw: true,
      }).then((rows) => rows.map((r) => ({
        id: `manual:${r.id}`, source: 'manual', kind: 'manual.logged',
        at: iso(r.occurred_at), actor_user_id: r.created_by,
        entity_type: 'history_entry', entity_id: r.id,
        from_status: null, to_status: null,
        title: r.title || null,
        preview: r.body ? String(r.body).replace(/\s+/g, ' ').trim().slice(0, 120) : null,
        // 고객 프로젝트 링크에 보이는가 — 히스토리 탭의 «고객 공개» 토글이 읽는다(GUEST_PROJECT_VIEW_DECISIONS §I-2).
        client_visible: !!r.client_visible,
      }))).catch(() => [])
    );
  }

  // ── 고객 응대 기록 (이 프로젝트에 연결된 고객의 상담 메모) — 2026-09-13 ──
  //   Irene: *"고객 상담내용에 추가되는 메모들이 생겨도 프로젝트가 연결되어 있으면
  //   가져와서 연결하는 거 맞지?"* — **여태 아니었다.** 히스토리 소스에 상담 기록이 없었다.
  //   ★ 범위는 `project_clients` 가 정한다 — 이 프로젝트에 붙은 고객의 것만.
  //     고객이 여러 프로젝트에 걸쳐 있어도 각 프로젝트는 자기 몫만 본다.
  if (want('interaction')) {
    const { ClientInteraction, ProjectClient } = require('../models');
    jobs.push((async () => {
      const links = await ProjectClient.findAll({
        where: { project_id: projectId }, attributes: ['client_id'], raw: true,
      }).catch(() => []);
      const clientIds = [...new Set(links.map((l) => l.client_id).filter(Boolean))];
      if (!clientIds.length) return [];
      const rows = await ClientInteraction.findAll({
        where: {
          client_id: { [Op.in]: clientIds }, deleted_at: null,
          [Op.and]: [timeWhereAt('interaction')],
        },
        attributes: ['id', 'kind', 'title', 'body', 'created_by', 'occurred_at', 'client_id'],
        order: [['occurred_at', 'DESC'], ['id', 'DESC']], limit: perSource, raw: true,
      });
      return rows.map((r) => ({
        id: `interaction:${r.id}`, source: 'interaction', kind: `interaction.${r.kind || 'memo'}`,
        at: iso(r.occurred_at), actor_user_id: r.created_by,
        entity_type: 'interaction', entity_id: r.id,
        from_status: null, to_status: null,
        title: r.title || (r.body ? String(r.body).replace(/\s+/g, ' ').trim().slice(0, 80) : null),
      }));
    })().catch(() => []));
  }

  // ── 메일 (이 프로젝트에 걸린 스레드의 메시지 — 받은 것·보낸 것) — 2026-11-20 ──
  //   ★ 범위 = `email_threads.project_id` 가 이 프로젝트인 것만(mailLink.js «프로젝트 메일 = project_id 걸린 것만»).
  //   ★ 보는 사람 기준: Q mail 메뉴 read 이상 + 접근 가능한 메일함(accessibleAccountIds — 개인 메일함은 주인만).
  //     못 보는 사람에게는 **줄 자체를 안 보낸다**(«비공개 메일 1건» 도 왕래 사실·시각을 알린다).
  //   ★ 본문·요약·수신 주소는 싣지 않는다 — 아래 칸이 전부다(화이트리스트).
  if (want('mail')) {
    jobs.push((async () => {
      const { EmailThread, EmailMessage } = require('../models');
      const viewerUser = viewer ? await User.findByPk(viewer, { attributes: ['id', 'platform_role'], raw: true }) : null;
      if (!(await require('../middleware/menu_permission').menuAllows(bizId, viewerUser, 'qmail', 'read'))) return [];
      const acctIds = await require('./mailIdentity').accessibleAccountIds(bizId, viewer);
      if (!acctIds.length) return [];
      const threads = await EmailThread.findAll({
        where: {
          business_id: bizId, project_id: projectId,
          account_id: { [Op.in]: acctIds }, status: { [Op.in]: ['open', 'archived'] },
        },
        attributes: ['id', 'subject'], raw: true,
      });
      if (!threads.length) return [];
      const subjectOf = new Map(threads.map((t) => [t.id, t.subject]));
      const rows = await EmailMessage.findAll({
        where: {
          business_id: bizId, thread_id: { [Op.in]: threads.map((t) => t.id) }, internal_only: false,
          [Op.or]: [
            { direction: 'inbound' },
            { direction: 'outbound', delivery_status: { [Op.in]: ['sent', 'delivered'] } },
          ],
          [Op.and]: [timeWhereOn('mail', 'sent_at')],
        },
        attributes: ['id', 'thread_id', 'direction', 'from_name', 'from_email', 'subject', 'sent_by_user_id', 'sent_at'],
        order: [['sent_at', 'DESC'], ['id', 'ASC']], limit: perSource, raw: true,
      });
      return rows.map((r) => {
        const inbound = r.direction === 'inbound';
        return {
          id: `mail:${r.id}`, source: 'mail', kind: inbound ? 'mail.received' : 'mail.sent',
          at: iso(r.sent_at), actor_user_id: inbound ? null : (r.sent_by_user_id || null),
          entity_type: 'email_thread', entity_id: r.thread_id,
          from_status: null, to_status: null,
          title: r.subject || subjectOf.get(r.thread_id) || null,
          counterpart_name: inbound ? (r.from_name || r.from_email || null) : null,
        };
      });
    })().catch((e) => { console.warn('[event_stream] project mail', e.message); return []; }));
  }

  // ── 주요 이슈 (project_issues — 채팅·메일·개요에서 적은 것) — 2026-11-20 ──
  //   ★ 술어는 `GET /api/projects/:id/issues` 와 같다(project_id 하나). 독립 대화 이슈(project_id NULL)는 안 들어온다.
  //   ★ 히스토리 탭의 직접 입력(manual «주요 이슈»)과 구별되게 kind 를 출처별로 나눈다.
  if (want('issue')) {
    const { ProjectIssue } = require('../models');
    jobs.push(
      ProjectIssue.findAll({
        where: { project_id: projectId, [Op.and]: [timeWhereFor('issue')] },
        attributes: ['id', 'body', 'author_user_id', 'conversation_id', 'email_thread_id', 'created_at'],
        order: [['created_at', 'DESC'], ['id', 'ASC']], limit: perSource, raw: true,
      }).then((rows) => rows.map((r) => {
        const text = String(r.body || '').replace(/\s+/g, ' ').trim();
        return {
          id: `issue:${r.id}`, source: 'issue',
          kind: r.email_thread_id ? 'issue.mail' : (r.conversation_id ? 'issue.chat' : 'issue.project'),
          at: iso(r.created_at), actor_user_id: r.author_user_id,
          entity_type: 'issue', entity_id: r.id,
          from_status: null, to_status: null,
          title: text.slice(0, 80) || null,
          preview: text.length > 80 ? text.slice(0, 240) : null,
        };
      })).catch((e) => { console.warn('[event_stream] project issue', e.message); return []; })
    );
  }

  // ── Q Note 회의록 ──
  //   다른 서비스라 HTTP 로 가져온다. **실패해도 히스토리 전체를 죽이지 않는다** —
  //   회의록 하나 때문에 업무·문서·청구까지 안 보이면 그게 더 큰 사고다.
  //   ★ 개인 노트(L1)는 q-note 쪽에서 제외한다 — Q Note 는 본인 도구다.
  if (want('qnote')) {
    jobs.push((async () => {
      const key = process.env.INTERNAL_API_KEY;
      if (!key) return [];
      const base = process.env.QNOTE_INTERNAL_URL || 'http://localhost:8000';
      try {
        const qs = new URLSearchParams({ business_id: String(bizId), project_id: String(projectId), limit: '50' });
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 2000);
        const r = await fetch(`${base}/api/sessions/internal/by-entity?${qs}`, {
          headers: { 'x-internal-api-key': key }, signal: ctrl.signal,
        });
        clearTimeout(timer);
        if (!r.ok) return [];
        const j = await r.json();
        return (j?.data || []).map((n) => ({
          id: `qnote:${n.id}`, source: 'qnote', kind: 'qnote.created',
          at: iso(n.created_at), actor_user_id: n.user_id,
          entity_type: 'qnote', entity_id: n.id,
          from_status: null, to_status: null,
          title: n.title || null,
        }));
      } catch { return []; }
    })());
  }

  // ── 청구 (발송·입금만) ──
  //   ★ 금액은 싣지 않는다. 히스토리는 "무슨 일이 있었나" 이지 재무 화면이 아니다.
  if (want('invoice')) {
    jobs.push(
      InvoiceStatusHistory.findAll({
        where: { business_id: bizId, to_status: { [Op.in]: ['sent', 'paid'] }, ...timeWhereFor('invoice') },
        // 위와 같은 이유로 모델 속성명 'createdAt' (include 브랜치라 인스턴스다)
        attributes: ['id', 'invoice_id', 'from_status', 'to_status', 'changed_by', 'createdAt'],
        include: [{ model: Invoice, attributes: ['id', 'invoice_number', 'title'], where: { project_id: projectId }, required: true }],
        order: [['created_at', 'DESC'], ['id', 'ASC']], limit: perSource,
      }).then((rows) => rows.map((r) => ({
        id: `invoice:${r.id}`, source: 'invoice', kind: `invoice.${r.to_status}`,
        at: iso(r.createdAt), actor_user_id: r.changed_by,
        entity_type: 'invoice', entity_id: r.invoice_id,
        from_status: r.from_status || null, to_status: r.to_status || null,
        title: (r.Invoice && (r.Invoice.title || r.Invoice.invoice_number)) || null,
      }))).catch((e) => { console.warn('[event_stream] project invoice', e.message); return []; })
    );
  }

  // 전순서: 시각 내림차순 → 소스 접두어 오름차순 → 원장 id 오름차순.
  //   문자열 id 를 그대로 비교하면 'note:99' > 'note:137' 이 되어 순서가 뒤집힌다(숫자로 본다).
  const cmp = (a, b) => {
    if (a.at !== b.at) return a.at < b.at ? 1 : -1;
    const pa = parseEventId(a.id); const pb = parseEventId(b.id);
    if (pa.prefix !== pb.prefix) return pa.prefix < pb.prefix ? -1 : 1;
    return pa.num - pb.num;
  };
  const results = await Promise.all(jobs);
  // 포화 감지 — 한 소스가 창을 꽉 채웠다는 것은 그 소스만으로 창이 모자랄 수 있다는 신호다.
  //   같은 소스는 정확 커서라 갇히지 않지만, 다른 소스가 이 상태면 조용히 잘릴 여지가 남는다.
  for (const rows of results) {
    if (Array.isArray(rows) && rows.length >= perSource) {
      console.warn(`[event_stream] getProjectStream 창 포화 (project=${projectId}, ${rows.length}건) — 커서 경계 점검 필요`);
    }
  }
  let merged = results.flat().filter((e) => e && e.at);
  merged.sort(cmp);
  if (before) {
    const beforeIso = before.toISOString();
    merged = merged.filter((e) => {
      if (e.at < beforeIso) return true;      // 확실히 더 과거
      if (e.at !== beforeIso) return false;   // 커서보다 최신 — 이미 본 것
      if (!cur) return false;
      const pe = parseEventId(e.id);          // 시각이 정확히 같으면 소스·원장 id 로 자른다
      return pe.prefix > cur.prefix || (pe.prefix === cur.prefix && pe.num > cur.num);
    });
  }
  const top = merged.slice(0, limit);

  // actor 와 target 을 **한 번에** 조회한다 — "담당자 변경 → 이수민" 처럼 대상 이름이 있어야
  //   사건이 문장이 된다. 두 벌로 조회하면 같은 사용자를 두 번 읽는다.
  const peopleIds = [...new Set([
    ...top.map((e) => e.actor_user_id),
    ...top.map((e) => e.target_user_id),
  ].filter(Boolean))];
  const actorMap = new Map();
  if (peopleIds.length) {
    const users = await User.findAll({
      where: { id: { [Op.in]: peopleIds } },
      attributes: ['id', 'name', 'username', 'is_ai'], raw: true,
    });
    users.forEach((u) => actorMap.set(u.id, u));
  }
  const out = top.map((e) => {
    const u = e.actor_user_id ? actorMap.get(e.actor_user_id) : null;
    const tg = e.target_user_id ? actorMap.get(e.target_user_id) : null;
    return {
      ...e,
      actor_name: u ? (u.name || u.username || null) : null,
      actor_is_ai: u ? !!u.is_ai : false,
      target_name: tg ? (tg.name || tg.username || null) : null,
    };
  });
  // 사람이 고친 «설명 줄» 덧입힘 — 원장은 그대로, 읽기 마지막 단계에서 한 함수가 (docs/HISTORY_OVERRIDE_DESIGN.md).
  //   이 스트림은 멤버만 받는다(라우트가 고객 403) → 고칠 수 있다는 표시(editable)도 싣는다.
  const hov = require('./historyOverrides');
  await hov.applyOverrides(bizId, out, (e) => hov.refOfEventId(e.id), { canEdit: true });
  return out;
}

module.exports = { getWorkspaceStream, getProjectStream, SOURCES, PROJECT_SOURCES, looksLikeRawIdNote };
