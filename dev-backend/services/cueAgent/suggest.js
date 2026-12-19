// Cue 에이전트 — «맡겨 볼 업무» (3단계 · docs/cue-agent/STAGE3_DESIGN.md §5)
//   규칙 판정만(서버 AI 호출 0). 사람 API GET /suggest 와 PC 도구 cue_suggest_delegable 이 같은 함수를 쓴다.
//   집합 = 이번 주 내 담당(weekTaskSet.myAssignedWeekWhere — 날짜 규칙을 여기서 다시 쓰지 않는다)
//        ∩ 상태 not_started·waiting·in_progress ∩ 보안등급 general(AI 앱 읽기 도구도 내부·기밀 내용은 안 준다 — tools/tasks.js RESTRICTED_NOTE)
//        ∩ 담당 ≠ 서버 Cue ∩ 활성 일감 없음.
'use strict';
const { Op, literal } = require('sequelize');

const LIMIT = 20;
const STATUSES = ['not_started', 'waiting', 'in_progress'];

async function delegable(userId, businessId) {
  const { Task, Business } = require('../../models');
  const { myAssignedWeekWhere } = require('../weekTaskSet');
  const { todayInTz, tzOffsetOf } = require('../../utils/datetime');
  const { weekRange } = require('../todayBrief');
  const biz = await Business.findByPk(businessId, { attributes: ['id', 'cue_user_id', 'timezone'] });
  if (!biz) return { items: [], total: { count: 0, hours: 0, hours_unknown: 0 } };
  const tz = biz.timezone || 'Asia/Seoul';
  const { monday, sunday } = weekRange(todayInTz(tz));
  const uid = Number(userId);
  const bid = Number(businessId);
  const where = {
    business_id: bid,
    ...myAssignedWeekWhere(uid, monday, sunday, { tzOffset: tzOffsetOf(tz) }),
    [Op.and]: [
      { status: { [Op.in]: STATUSES } },
      { security_level: 'general' },
      literal(`NOT EXISTS (SELECT 1 FROM cue_agent_jobs j WHERE j.active_task_id = \`Task\`.\`id\`)`),
    ],
  };
  if (biz.cue_user_id) where[Op.and].push({ assignee_id: { [Op.ne]: biz.cue_user_id } });
  const rows = await Task.findAll({
    where,
    attributes: ['id', 'title', 'status', 'due_date', 'estimated_hours'],
    order: [[literal('due_date IS NULL'), 'ASC'], ['due_date', 'ASC'], ['id', 'ASC']],
  });
  let hours = 0;
  let unknown = 0;
  for (const t of rows) {
    const h = Number(t.estimated_hours);
    if (Number.isFinite(h) && h > 0) hours += h; else unknown += 1;
  }
  return {
    items: rows.slice(0, LIMIT).map((t) => ({ id: t.id, title: t.title, status: t.status, due_date: t.due_date, estimated_hours: t.estimated_hours == null ? null : Number(t.estimated_hours) })),
    total: { count: rows.length, hours: Math.round(hours * 100) / 100, hours_unknown: unknown },
  };
}

module.exports = { delegable, LIMIT, STATUSES };
