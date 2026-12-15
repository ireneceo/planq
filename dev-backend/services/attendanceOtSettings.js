// «기준 초과» 계산 설정 — 읽기·검증·저장 한 곳 (2026-12-15 docs/ATTENDANCE_FIXED_SCHEDULE_DESIGN.md §13 · Fable calc 설계)
//   businesses.attendance_ot_hours(NULL = 근무 일정에 맞춤 · 값 = 모두 하루 N시간)
//   businesses.attendance_ot_break_min(고정 일정 없는 날의 간주 휴게 · NULL = 자동)
//   businesses.attendance_ot_early('count'|'skip' — 일정 시작 전 근무)
//   이력 없음 — 통계는 조회 때 계산하는 참고치라 전 기간에 즉시 적용(화면에 그 문장을 적는다). 지각·조퇴 판정과는 무관.
const { Business } = require('../models');
const { BREAK_CHOICES } = require('./attendanceSchedule');

class OtSettingsError extends Error {
  constructor(code, status = 400) { super(code); this.code = code; this.status = status; }
}
const EARLY = ['count', 'skip'];

function shape(b) {
  const h = b?.attendance_ot_hours;
  const brk = b?.attendance_ot_break_min;
  return {
    ot_hours: h === null || h === undefined ? null : Number(h),
    flex_break_min: brk === null || brk === undefined ? null : Number(brk),
    early: EARLY.includes(b?.attendance_ot_early) ? b.attendance_ot_early : 'count',
  };
}

async function load(businessId) {
  const b = await Business.findByPk(businessId, { attributes: ['attendance_ot_hours', 'attendance_ot_break_min', 'attendance_ot_early'] });
  return shape(b);
}

function validate(payload) {
  const p = payload || {};
  const out = {};
  if (Object.prototype.hasOwnProperty.call(p, 'ot_hours')) {
    const v = p.ot_hours;
    if (v === null) out.attendance_ot_hours = null;
    else {
      const n = Number(v);
      if (typeof v === 'boolean' || v === '' || !Number.isFinite(n) || n < 1 || n > 16 || !Number.isInteger(n * 2)) throw new OtSettingsError('invalid_ot_hours');
      out.attendance_ot_hours = n;
    }
  }
  if (Object.prototype.hasOwnProperty.call(p, 'flex_break_min')) {
    const v = p.flex_break_min;
    if (v === null) out.attendance_ot_break_min = null;
    else {
      const n = Number(v);
      if (typeof v === 'boolean' || v === '' || !BREAK_CHOICES.includes(n)) throw new OtSettingsError('invalid_break');
      out.attendance_ot_break_min = n;
    }
  }
  if (Object.prototype.hasOwnProperty.call(p, 'early')) {
    if (!EARLY.includes(p.early)) throw new OtSettingsError('invalid_early');
    out.attendance_ot_early = p.early;
  }
  return out;
}

/** 저장 — 호출부가 대표·관리자인지 확인한 뒤 부른다. 바뀐 것이 있으면 감사 + 열린 통계에 신호(숫자는 싣지 않는다). */
async function save({ businessId, actorUserId, payload }) {
  const updates = validate(payload);
  const b = await Business.findByPk(businessId);
  if (!b) throw new OtSettingsError('not_found', 404);
  const before = shape(b);
  if (Object.keys(updates).length) {
    await b.update(updates);
    const after = shape(b);
    if (JSON.stringify(before) !== JSON.stringify(after)) {
      require('./auditService').createAuditLog({
        action: 'attendance.overtime_settings', targetType: 'business', targetId: businessId,
        userId: actorUserId, businessId, oldValue: before, newValue: after,
      });
      const io = require('./attendanceTransition').getIO();
      if (io) { try { io.to(`business:${businessId}`).emit('attendance:updated', { user_id: null, work_date: null, state: null }); } catch { /* 신호 실패는 무시 */ } }
    }
    return after;
  }
  return before;
}

module.exports = { OtSettingsError, load, save, validate, shape, EARLY };
