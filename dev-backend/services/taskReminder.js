// 업무 마감 알림 — 값·시각·«이 설정 몫» 판정 한 곳 (2026-12-15 · Irene «업무마다 알림설정도 되나? 중요한 건 일정처럼»)
//   설계 정본 docs/TASK_REMINDER_DESIGN.md (Fable 설계 판정 DESIGN-READY) — 여기서 조건을 바꾸지 않는다.
//
// · 업무 한 건에 설정 하나(공유) · 기본 꺼짐.
// · 발송 시각 = 마감일 09:00(워크스페이스 시간대) − reminder_minutes. 종일 일정과 같은 값·같은 말(1 = 당일 아침).
// · 설정·마감일이 바뀌면 다시 계산: 발송 시각이 이미 지났으면 reminder_sent_at = 지금(늦게 쏘지 않는다) · 아니면 null.
//   일정은 updated_at 과 비교하지만 업무는 다른 편집으로도 updated_at 이 바뀌어 쓰지 않는다(Fable).
// · 마감일이 비면 세 칸 모두 null.
// 이 판정을 Task 모델 beforeSave 훅이 부른다 — 마감일이 바뀌는 길(상세 저장·일정 옮기기·반복 회차·복사)이 여럿이라 길마다 부르면 빠진다.
const { wallToUtc } = require('../utils/wallClock');
const { dateOnlyOf } = require('../utils/dateOnly');

const REMINDER_VALUES = [1, 1440, 2880, 10080];

/** 입력값 검증. null·'' = 끄기. 허용 밖이면 { ok:false }. */
function normalizeReminderInput(v) {
  if (v === null || v === '' ) return { ok: true, value: null };
  // 숫자 또는 숫자 글자만 — true·[1440] 같은 값이 Number() 로 슬쩍 통과하지 않게(Fable 12-15 비차단 3)
  if (typeof v !== 'number' && !(typeof v === 'string' && /^\d+$/.test(v))) return { ok: false };
  const n = Number(v);
  if (!Number.isInteger(n) || !REMINDER_VALUES.includes(n)) return { ok: false };
  return { ok: true, value: n };
}

/** 발송 시각(Date). 마감일·설정이 없으면 null. */
function remindAtFor(dueDate, minutes, tz) {
  const d = dateOnlyOf(dueDate);
  if (!d || minutes === null || minutes === undefined) return null;
  return new Date(wallToUtc(d, 9, tz || 'Asia/Seoul').getTime() - Number(minutes) * 60000);
}

async function workspaceTz(businessId, transaction) {
  if (!businessId) return 'Asia/Seoul';
  const { Business } = require('../models');
  const biz = await Business.findByPk(businessId, { attributes: ['timezone'], transaction });
  return biz?.timezone || 'Asia/Seoul';
}

/**
 * Task beforeSave 훅. 마감일 또는 알림 설정이 바뀐 저장에서만 «이 설정 몫» 을 다시 정한다.
 * 좁혀 읽은 행(attributes 에 칸이 없음)이면 DB 에서 채워 판정한다 — 안 그러면 마감일만 바꾼 저장이 알림을 못 본다.
 */
async function applyOnSave(task, options = {}) {
  const isNew = !!task.isNewRecord;
  const dueChanged = isNew || task.changed('due_date');
  const remChanged = isNew || task.changed('reminder_minutes');
  if (!dueChanged && !remChanged) return;

  let minutes = task.getDataValue('reminder_minutes');
  if (minutes === undefined && !isNew && task.id) {
    const { Task } = require('../models');
    const row = await Task.findByPk(task.id, { attributes: ['reminder_minutes'], transaction: options.transaction });
    minutes = row ? row.reminder_minutes : null;
    if (minutes === null) return;   // 알림이 없는 업무 — 건드릴 것 없음
  }
  const due = dateOnlyOf(task.getDataValue('due_date'));

  if (minutes === null || minutes === undefined) {
    if (remChanged && !isNew) { task.set('reminder_sent_at', null); task.set('reminder_set_by', null); }
    return;
  }
  if (!due) {
    // 마감일이 없으면 알림도 없다(같은 저장에서 세 칸 모두 비움)
    task.set('reminder_minutes', null);
    task.set('reminder_sent_at', null);
    task.set('reminder_set_by', null);
    return;
  }
  const tz = await workspaceTz(task.getDataValue('business_id') ?? (await reloadBiz(task, options)), options.transaction);
  const at = remindAtFor(due, minutes, tz);
  const now = new Date();
  task.set('reminder_sent_at', at && at.getTime() <= now.getTime() ? now : null);
}

async function reloadBiz(task, options) {
  if (!task.id) return null;
  const { Task } = require('../models');
  const row = await Task.findByPk(task.id, { attributes: ['business_id'], transaction: options.transaction });
  return row ? row.business_id : null;
}

module.exports = { REMINDER_VALUES, normalizeReminderInput, remindAtFor, applyOnSave, workspaceTz };
