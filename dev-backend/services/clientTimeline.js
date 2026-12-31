// 고객 통합 타임라인 (Customer 360) — 사이클 N+87, Phase A.
//   한 고객(client_id)의 채팅·메일·업무·청구를 채널 무관 시간순으로 merge.
//   ★ 내부 전용 (운영자/멤버). 고객 역할 노출 X (라우트에서 차단).
//   메일은 개인 격리 적용 (accessibleAccountIds — 남의 개인메일 제외).
//   설계: docs/QMAIL_CONTEXT_DESIGN.md §5.2
const { Op } = require('sequelize');
const { sequelize } = require('../config/database');
const {
  Message, Conversation, EmailMessage, EmailThread,
  Task, Invoice,
} = require('../models');

// 이 사용자가 접근 가능한 메일 계정 (회사 공용 + 본인 개인) — services/mailIdentity 한 벌을 쓴다.
//   (2026-10-04 AI 에이전트 M3-a: 여기에 같은 본문의 **복사본**이 있었다. 두 벌이면 한쪽만 고쳐진다.)
const { accessibleAccountIds } = require('./mailIdentity');
const { invoiceEventAt } = require('./invoiceIssuedAt');

const CHANNELS = ['chat', 'email', 'task', 'invoice'];
// Q sale 채널 (docs/Q_SALE_DESIGN.md §4.1·§6) — **명시로 요청할 때만** 싣는다.
//   기본값에 넣으면 이 함수를 부르는 기존 소비자(고객 타임라인 화면·채널 요약·Cue 컨텍스트)가
//   모르는 type 을 받는다 — 화면은 색 표에서 undefined 를 읽어 죽고, Cue 에는 라벨 없는 값이 실린다.
// ★ 2026-09-13 (Irene: "메모가 여기 저기 다 있잖아. 프로젝트, 채팅, 메일, 업무, 연결고리 파악 좀 해서
//   서로 동기화하는 거 체크해줘.") — 메모는 두 테이블에 흩어져 있고 **고객 축이 없다**:
//     project_notes  … project_id · conversation_id · email_thread_id (프로젝트·채팅·메일 메모)
//     task_comments  … task_id                                        (업무 댓글)
//   그래서 서로 안 보인다. **새 테이블도 새 컬럼도 만들지 않는다** — 저장은 원래 자리에 두고
//   고객을 허브로 **읽을 때 모은다**(이 함수가 이미 그 고객의 대화방·메일·프로젝트·업무를 찾는다).
//   그러면 운영 ALTER 0건이고, 메일 메모가 프로젝트 메모 목록을 오염시키지도 않는다.
const SALE_CHANNELS = ['interaction', 'stage', 'guest', 'note'];
const ALL_CHANNELS = [...CHANNELS, ...SALE_CHANNELS];
// Q sale 을 보는 직원이면 누구나 같은 것을 보는 칸 — 팀 전체가 읽는 요약의 재료는 이것뿐이다(services/saleSummary · D104)
const TEAM_CHANNELS = ['interaction', 'stage', 'guest'];

// 한 고객의 통합 타임라인. before(ISO) 이전 항목만 (페이지네이션). 채널별로 limit*2 가져와 merge 후 limit cut.
//
// ★ balanced — **요약 자리 전용** 채널 쿼터 (2026-09-13).
//   우측 패널은 8건만 그린다. 시간순으로만 자르면 **한 채널이 자리를 다 먹는다** — 실측으로
//   고객 13 의 최근 8건이 전부 메모였다(채팅·메일·업무 기록이 한 줄도 안 보였다). 상담 목록에서
//   메일 903건이 앞을 다 먹었던 것과 같은 계열이다(memory feedback_fix_structure_not_screen).
//   전체 타임라인 페이지에는 **걸지 않는다** — 거기서 균형을 잡으면 "메일 10건 연속" 이라는
//   사실 자체가 왜곡되고, 커서(next_before)도 건너뛴 항목 때문에 거짓이 된다. 그래서 balanced 는
//   첫 페이지 요약에서만 켜고 커서를 내보내지 않는다.
// ★ 화면·Cue·AI 요약이 모두 이 함수를 쓴다 — 여기서 거른 것이 그대로 권한이다(2026-12-26 D102):
//   · 대화는 **내가 열 수 있는 방**만(conversationListWhere), 프로젝트 메모는 보이는 프로젝트 것만
//   · 메뉴가 숨겨진 영역(Q talk·Q mail·Q task·Q bill)은 싣지 않는다(services/cueMenuGate)
//   · 개인 메모(personal)는 쓴 사람에게만
//   · shared=true — 결과가 여러 사람이 보는 글(고객 AI 요약)이 될 때. 만든 사람 혼자 보는 것(내 개인 메모·내 개인 메일함·나만 보기 업무)도 뺀다.
async function getClientTimeline(businessId, clientId, { userId, limit = 40, before = null, channels = null, balanced = false, shared = false, platformRole = null } = {}) {
  const AS = require('../middleware/access_scope');
  // platformRole 을 넘겨야 멤버가 아닌 플랫폼 관리자가 범위를 얻는다 — 안 넘기면 대화·메모가 0건으로 보였다
  const scope = userId ? await AS.getUserScope(userId, businessId, platformRole) : null;
  const can = await require('./cueMenuGate').menuReader(scope, businessId);
  const convVis = (userId && can('qtalk') ? await AS.conversationListWhere(userId, businessId, scope) : null) || { id: -1 };
  const notPersonal = { visibility: { [Op.ne]: 'personal' } };
  const noteVis = (authorCol) => (shared || !userId ? notPersonal : { [Op.or]: [notPersonal, { [authorCol]: userId }] });
  const mailAccounts = async () => {
    if (!can('qmail')) return [];
    const ids = await accessibleAccountIds(businessId, userId);
    if (!shared || !ids.length) return ids;
    const { EmailAccount } = require('../models');
    return (await EmailAccount.findAll({ where: { id: { [Op.in]: ids }, owner_user_id: null }, attributes: ['id'] })).map((a) => a.id);
  };
  const taskVis = async () => {
    const vis = userId && can('qtask') ? await AS.taskListWhere(userId, businessId, scope) : null;
    return [vis || { id: -1 }, ...(shared ? [{ [Op.or]: [{ vlevel: null }, { vlevel: { [Op.ne]: 'L1' } }] }] : [])];
  };
  const want = Array.isArray(channels) && channels.length
    ? channels.filter((c) => ALL_CHANNELS.includes(c))
    : CHANNELS;
  const beforeDate = before ? new Date(before) : null;
  const perSource = Math.min(limit + 5, 60); // merge 후 잘리므로 소스별 약간 여유
  const items = [];

  // 1) 채팅 — conversations.client_id = X 의 messages
  if (want.includes('chat')) {
    const convs = await Conversation.findAll({
      where: { [Op.and]: [{ business_id: businessId, client_id: clientId }, convVis] },
      attributes: ['id', 'title'],
    });
    const convMap = new Map(convs.map((c) => [c.id, c.title]));
    if (convMap.size) {
      // Message 는 business_id 없음 (Conversation 이 보유) — conversation_id IN 으로 이미 biz+client 스코프됨
      // 보내지 않은 Cue 초안(승인 전·거절)은 고객과의 이력이 아니다 — 고객은 본 적이 없다.
      //   고객 상세 첫 줄에 «안녕하세요, 문의 주셔서 감사합니다…» 초안이 «채팅» 활동으로 떴다(2026-11-03 첫 길 점검 · Fable).
      //   초안은 ai_mode_used='draft' 이고 발송되면 ai_draft_approved=true 가 된다(models/Message.js).
      const where = {
        conversation_id: { [Op.in]: [...convMap.keys()] }, is_deleted: false,
        // 술어는 정본 한 곳(utils/messageVisibility 의 «미승인 Cue 초안 아님» 조각)을 쓴다 — 베끼면 갈라진다(Fable 비차단 지적).
        //   내부 메모(is_internal)는 직원 타임라인이라 거르지 않는다 — 그 조각만 가져온다.
        [Op.or]: require('../utils/messageVisibility').CLIENT_VISIBLE_MESSAGE_WHERE[Op.or],
        // 시스템 안내줄(«A님이 B님을 초대했어요»)은 고객과의 이력이 아니다(docs/CHAT_JOIN_NOTICE_DESIGN.md · Fable 완료 검증 FAIL 1)
        ...require('../utils/messageVisibility').NOT_SYSTEM_WHERE,
      };
      if (beforeDate) where.createdAt = { [Op.lt]: beforeDate };
      const msgs = await Message.findAll({
        where, order: [['createdAt', 'DESC']], limit: perSource,
        attributes: ['id', 'conversation_id', 'content', 'sender_id', 'is_ai', 'createdAt'],
      });
      for (const m of msgs) {
        items.push({
          type: 'chat', id: m.id, at: m.createdAt,
          conversation_id: m.conversation_id,
          title: convMap.get(m.conversation_id) || null,
          preview: (m.content || '').replace(/\s+/g, ' ').trim().slice(0, 140),
          meta: { is_ai: !!m.is_ai, sender_id: m.sender_id },
        });
      }
    }
  }

  // 2) 메일 — email_threads.client_id = X (접근 가능 계정만) 의 email_messages
  if (want.includes('email')) {
    const acctIds = await mailAccounts();
    if (acctIds.length) {
      const threads = await EmailThread.findAll({
        // 스팸 스레드는 고객 이력이 아니다(사용자가 스팸 표시한 것 포함 — Fable 2026-10-07)
        where: { business_id: businessId, client_id: clientId, account_id: { [Op.in]: acctIds }, status: { [Op.ne]: 'spam' } },
        attributes: ['id', 'subject'],
      });
      const thMap = new Map(threads.map((t) => [t.id, t.subject]));
      if (thMap.size) {
        const where = { business_id: businessId, thread_id: { [Op.in]: [...thMap.keys()] } };
        if (beforeDate) where.sent_at = { [Op.lt]: beforeDate };
        const ems = await EmailMessage.findAll({
          where, order: [['sent_at', 'DESC']], limit: perSource,
          attributes: ['id', 'thread_id', 'subject', 'direction', 'from_email', 'body_text', 'sent_at', 'createdAt'],
        });
        for (const e of ems) {
          items.push({
            type: 'email', id: e.id, at: e.sent_at || e.createdAt,
            thread_id: e.thread_id,
            title: e.subject || thMap.get(e.thread_id) || null,
            preview: (e.body_text || '').replace(/\s+/g, ' ').trim().slice(0, 140),
            meta: { direction: e.direction, from_email: e.from_email },
          });
        }
      }
    }
  }

  // 3) 업무 — tasks.client_id = X
  if (want.includes('task')) {
    // 볼 수 있는 업무만(공개 범위 — 읽기 판정 한 곳 taskListWhere). 보는 사람을 모르면 싣지 않는다.
    const where = { business_id: businessId, client_id: clientId, [Op.and]: await taskVis() };
    if (beforeDate) where.createdAt = { [Op.lt]: beforeDate };
    const tasks = await Task.findAll({
      where, order: [['createdAt', 'DESC']], limit: perSource,
      attributes: ['id', 'title', 'status', 'due_date', 'createdAt'],
    });
    for (const tk of tasks) {
      items.push({
        type: 'task', id: tk.id, at: tk.createdAt,
        title: tk.title,
        meta: { status: tk.status, due_date: tk.due_date },
      });
    }
  }

  // 4) 청구 — invoices.client_id = X
  //    청구서 화면(routes/invoices.js — Q bill 메뉴 읽기 + invoiceListWhere)과 같은 문. 메뉴가 숨겨진 멤버에게 제목·금액이 보였다.
  const invVis = want.includes('invoice') && userId && can('qbill') ? await AS.invoiceListWhere(userId, businessId, scope) : null;
  if (invVis) {
    const where = { client_id: clientId, [Op.and]: [invVis] };
    if (beforeDate) where.createdAt = { [Op.lt]: beforeDate };
    const invs = await Invoice.findAll({
      where, order: [['createdAt', 'DESC']], limit: perSource,
      attributes: ['id', 'invoice_number', 'title', 'status', 'grand_total', 'currency', 'issued_at', 'sent_at', 'createdAt'],
    });
    for (const iv of invs) {
      items.push({
        type: 'invoice', id: iv.id, at: invoiceEventAt(iv),
        title: iv.title || iv.invoice_number,
        meta: { invoice_number: iv.invoice_number, status: iv.status, grand_total: Number(iv.grand_total), currency: iv.currency },
      });
    }
  }

  // 5) 상담 기록 — client_interactions (전화·미팅·방문·메모). 접점 시각(occurred_at) 기준
  if (want.includes('interaction')) {
    const { ClientInteraction } = require('../models');
    const where = { business_id: businessId, client_id: clientId, deleted_at: null };
    if (beforeDate) where.occurred_at = { [Op.lt]: beforeDate };
    const rows = await ClientInteraction.findAll({
      where, order: [['occurred_at', 'DESC']], limit: perSource,
      attributes: ['id', 'kind', 'direction', 'occurred_at', 'duration_seconds', 'title', 'body', 'summary',
        'origin', 'reviewed_at', 'stt_status', 'project_id', 'created_by',
        // 출처 — Q note 에서 저장한 상담은 그 노트로 되돌아갈 수 있어야 한다.
        //   기록만 남기고 원본으로 가는 길이 없으면 "연결" 이 아니라 복사다.
        'source_kind', 'qnote_session_id'],
    });
    for (const r of rows) {
      items.push({
        type: 'interaction', id: r.id, at: r.occurred_at,
        title: r.title || null,
        preview: String(r.summary || r.body || '').replace(/\s+/g, ' ').trim().slice(0, 140),
        meta: {
          kind: r.kind, direction: r.direction, duration_seconds: r.duration_seconds,
          origin: r.origin, reviewed: !!r.reviewed_at, stt_status: r.stt_status,
          project_id: r.project_id, created_by: r.created_by,
          source_kind: r.source_kind, qnote_session_id: r.qnote_session_id,
          // #382 업무 추출 입력 — 미리보기(140자)로는 잘린다. 요약이 있으면 요약, 없으면 본문.
          text: String(r.summary || r.body || '').slice(0, 2000),
        },
      });
    }
  }

  // 5-B) 메모 모아보기 — 저장 축은 그대로 두고 **고객을 허브로 읽기만 합친다**(위 SALE_CHANNELS 주석).
  //   · project_notes  : 이 고객의 대화방 / 메일스레드 / 프로젝트에 달린 메모
  //   · task_comments  : 이 고객의 업무에 달린 댓글 (kind 가 system_* 인 것은 사람이 쓴 글이 아니다)
  //   ★ 어디에 쓴 메모인지 잃지 않는다 — meta.on 으로 출처를 싣는다. 섞어 놓고 출처가 없으면
  //     "이게 어디 메모였지" 가 되고, 그러면 모아 보여준 것이 오히려 해가 된다.
  if (want.includes('note')) {
    // ★ Project 도 같이 꺼낸다 — 아래 조인에서 쓴다. 참조만 하고 안 꺼내면 **문법은 통과하고
    //   그 채널을 부르는 순간 죽는다**(2026-09-12 qualifiedIds 와 같은 사고).
    const { ProjectNote, TaskComment, ProjectClient, Project } = require('../models');
    const [convIds, threadIds, projIds, taskIds] = await Promise.all([
      Conversation.findAll({ where: { [Op.and]: [{ business_id: businessId, client_id: clientId }, convVis] }, attributes: ['id'] })
        .then((r) => r.map((x) => x.id)),
      // ★ 2026-11-27 P5 — 메일 메모도 **볼 수 있는 메일함·비스팸** 스레드 것만(메일 칸과 같은 축). 남의 개인 메일 메모가 샜다.
      mailAccounts().then((acct) => EmailThread.findAll({
        where: { business_id: businessId, client_id: clientId, status: { [Op.ne]: 'spam' }, account_id: { [Op.in]: acct.length ? acct : [0] } },
        attributes: ['id'],
      })).then((r) => r.map((x) => x.id)),
      // ★ project_clients 에는 business_id 가 없다 — client_id 로만 조회하면 **다른 워크스페이스의
      //   프로젝트 메모가 딸려올 수 있다**(멀티테넌트 급소). Project 를 조인해 축을 강제한다.
      ProjectClient.findAll({
        where: { client_id: clientId },
        attributes: ['project_id'],
        include: [{ model: Project, attributes: ['id'], where: { business_id: businessId }, required: true }],
      }).then((r) => (can('qtask') ? r.map((x) => x.project_id).filter((id) => AS.canSeeProject(scope, id)) : [])),   // 프로젝트 메모는 Q task 메뉴(searchGates 와 같은 키)
      // 업무 메모도 볼 수 있는 업무의 것만(위 업무 칸과 같은 판정)
      (async () => {
        const r = await Task.findAll({ where: { business_id: businessId, client_id: clientId, [Op.and]: await taskVis() }, attributes: ['id'] });
        return r.map((x) => x.id);
      })(),
    ]);

    const noteOr = [];
    if (convIds.length) noteOr.push({ conversation_id: { [Op.in]: convIds } });
    if (threadIds.length) noteOr.push({ email_thread_id: { [Op.in]: threadIds } });
    if (projIds.length) noteOr.push({ project_id: { [Op.in]: projIds } });
    if (noteOr.length) {
      const where = { [Op.and]: [{ [Op.or]: noteOr }, noteVis('author_user_id')] };
      if (beforeDate) where.createdAt = { [Op.lt]: beforeDate };
      const notes = await ProjectNote.findAll({
        where, order: [['createdAt', 'DESC']], limit: perSource,
        attributes: ['id', 'body', 'visibility', 'author_user_id', 'project_id', 'conversation_id',
          'email_thread_id', 'createdAt'],
      });
      for (const n of notes) {
        items.push({
          type: 'note', id: `note:${n.id}`, at: n.createdAt,
          title: null,
          preview: String(n.body || '').replace(/\s+/g, ' ').trim().slice(0, 140),
          meta: {
            author_user_id: n.author_user_id, visibility: n.visibility,
            on: n.conversation_id ? 'chat' : n.email_thread_id ? 'email' : 'project',
            on_id: n.conversation_id || n.email_thread_id || n.project_id,
          },
        });
      }
    }

    if (taskIds.length) {
      const where = { task_id: { [Op.in]: taskIds }, kind: 'user', [Op.and]: [noteVis('user_id')] };
      if (beforeDate) where.createdAt = { [Op.lt]: beforeDate };
      const cs = await TaskComment.findAll({
        where, order: [['createdAt', 'DESC']], limit: perSource,
        attributes: ['id', 'task_id', 'content', 'visibility', 'user_id', 'createdAt'],
      });
      for (const c of cs) {
        items.push({
          type: 'note', id: `tc:${c.id}`, at: c.createdAt,
          title: null,
          preview: String(c.content || '').replace(/\s+/g, ' ').trim().slice(0, 140),
          meta: {
            author_user_id: c.user_id, visibility: c.visibility,
            on: 'task', on_id: c.task_id,
          },
        });
      }
    }
  }

  // 6) 단계 이력 — client_stage_history
  if (want.includes('stage')) {
    const { ClientStageHistory } = require('../models');
    const where = { business_id: businessId, client_id: clientId };
    if (beforeDate) where.createdAt = { [Op.lt]: beforeDate };
    const rows = await ClientStageHistory.findAll({
      where, order: [['createdAt', 'DESC']], limit: perSource,
      attributes: ['id', 'from_stage', 'to_stage', 'origin', 'changed_by', 'reason', 'createdAt', 'source_ref'],
    });
    for (const r of rows) {
      items.push({
        type: 'stage', id: r.id, at: r.createdAt, title: null,
        // source_ref — **어느 문의에서 바꿨는지**(2026-09-13 Irene). 상담 목록에서 단계를 바꾸면 그 행이 실린다
        meta: { from: r.from_stage, to: r.to_stage, origin: r.origin, changed_by: r.changed_by, reason: r.reason,
          source_ref: r.source_ref || null },
      });
    }
  }

  // 7) 게스트 링크 — 발급 · 계정 요청. 링크 원문·토큰은 싣지 않는다(해시만 있다)
  if (want.includes('guest')) {
    const { GuestLink } = require('../models');
    const links = await GuestLink.findAll({
      where: { business_id: businessId, client_id: clientId, kind: 'shared' },
      order: [['id', 'DESC']], limit: perSource,
      attributes: ['id', 'conversation_id', 'created_by', 'revoked_at', 'account_requested_at', 'createdAt'],
    });
    for (const l of links) {
      if (!beforeDate || l.createdAt < beforeDate) {
        items.push({
          type: 'guest', id: l.id, at: l.createdAt, title: null,
          conversation_id: l.conversation_id,
          meta: { event: 'issued', created_by: l.created_by, revoked: !!l.revoked_at },
        });
      }
      if (l.account_requested_at && (!beforeDate || l.account_requested_at < beforeDate)) {
        items.push({
          type: 'guest', id: `${l.id}-request`, at: l.account_requested_at, title: null,
          conversation_id: l.conversation_id,
          meta: { event: 'account_requested' },
        });
      }
    }
  }

  // merge — 시간 내림차순, null at 은 맨 뒤
  items.sort((a, b) => {
    const ta = a.at ? new Date(a.at).getTime() : 0;
    const tb = b.at ? new Date(b.at).getTime() : 0;
    return tb - ta;
  });
  const has_more = items.length > limit;
  if (balanced) {
    // 채널 쿼터 — 한 채널이 요약 자리를 다 먹지 못하게 한다. 커서는 내보내지 않는다(건너뛴 항목이 있어 거짓이 된다).
    return { items: balancedPick(items, limit), has_more, next_before: null };
  }
  const page = items.slice(0, limit);
  const next_before = has_more && page.length ? page[page.length - 1].at : null;
  return { items: page, has_more, next_before };
}

// 채널 쿼터로 고르기 — 이미 시간 내림차순으로 정렬된 items 에서 limit 건을 뽑는다.
//   ① 채널마다 최대 cap(= limit / 등장한 채널 수, 올림) 건까지 최신순으로 담고
//   ② 자리가 남으면(채널이 적거나 어떤 채널이 cap 을 못 채우면) 나머지를 시간순으로 채운다.
// 채널이 하나뿐이면 그대로 시간순이다 — 메모밖에 없는 고객에게 억지로 빈 자리를 만들지 않는다.
function balancedPick(items, limit) {
  const kinds = new Set(items.map((it) => it.type));
  if (kinds.size <= 1) return items.slice(0, limit);
  const cap = Math.max(1, Math.ceil(limit / kinds.size));
  const taken = new Map();
  const picked = [];
  const key = (it) => `${it.type}-${it.id}`;
  const chosen = new Set();
  for (const it of items) {
    if (picked.length >= limit) break;
    const n = taken.get(it.type) || 0;
    if (n >= cap) continue;
    taken.set(it.type, n + 1);
    chosen.add(key(it));
    picked.push(it);
  }
  for (const it of items) {
    if (picked.length >= limit) break;
    if (chosen.has(key(it))) continue;
    picked.push(it);
  }
  picked.sort((a, b) => {
    const ta = a.at ? new Date(a.at).getTime() : 0;
    const tb = b.at ? new Date(b.at).getTime() : 0;
    return tb - ta;
  });
  return picked;
}

// 채널별 카운트 + 각 채널 최근 1건 — 메일/채팅 우측 패널 "이 고객" 요약용 (cross-channel)
async function getClientChannelSummary(businessId, clientId, { userId, platformRole = null } = {}) {
  const { items } = await getClientTimeline(businessId, clientId, { userId, limit: 60, platformRole });
  const counts = { chat: 0, email: 0, task: 0, invoice: 0 };
  const latest = {};
  for (const it of items) {
    counts[it.type] = (counts[it.type] || 0) + 1;
    if (!latest[it.type]) latest[it.type] = it;
  }
  return { counts, latest };
}

module.exports = { getClientTimeline, getClientChannelSummary, accessibleAccountIds, CHANNELS, ALL_CHANNELS, TEAM_CHANNELS };
