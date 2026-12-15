// 업무 마감 알림 크론 (2026-12-15 · Irene «업무마다 알림설정도 되나? 중요한 건 일정처럼 알림설정»)
//   설계 정본 docs/TASK_REMINDER_DESIGN.md (Fable 설계 판정 DESIGN-READY) — 여기서 조건을 바꾸지 않는다.
//
// 5분마다. 후보 = 알림 켜짐 ∧ 아직 이 설정 몫을 안 보냄 ∧ 마감일이 어제~8일 뒤.
//   · 완료·취소·승인완료(done_feedback)·확인 중(reviewing)은 건너뛰고 표시하지 않는다 — 다시 열리면 그때(마감일 안이면) 보낸다.
//   · 발송 시각 전이면 다음 기회에. 서버가 멈춰 놓쳤으면 마감일이 끝나기 전까지 늦게라도 보낸다.
//   · 마감일이 끝났으면 보내지 않고 닫는다(연체는 빨간 배지 몫).
//   · «저장 때 이미 지난 시각» 은 저장 때 모델 훅(services/taskReminder.applyOnSave)이 닫아 둔다 — 여기 오지 않는다.
// 받는 사람 = 지금의 담당자 ∪ 알림을 켠 사람. 발송 때 워크스페이스 멤버(고객·Cue 제외)·볼 권한(canAccessTask)을 다시 본다.
// 선점: UPDATE … WHERE reminder_sent_at IS NULL 로 먼저 잡고 1행일 때만 보낸다(at-most-once · updated_at 불변).
// 알림 종류 'task'(업무 알림을 끄면 같이 꺼진다) · 근무시간 밖에도 보낸다(bypassQuiet 'reminder' — 일정 알림과 같다).
const cron = require('node-cron');
const { Op, QueryTypes } = require('sequelize');
const { wallToUtc } = require('../utils/wallClock');
const { dateOnlyOf } = require('../utils/dateOnly');
const { remindAtFor } = require('./taskReminder');

const SKIP_STATUSES = ['completed', 'canceled', 'done_feedback', 'reviewing'];
const DAY_MS = 86400000;

function addDays(ymd, n) {
  const d = new Date(`${ymd}T00:00:00Z`);
  return new Date(d.getTime() + n * DAY_MS).toISOString().slice(0, 10);
}
function ymdIn(date, tz) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'Asia/Seoul' }).format(date);
}

/** 제목 행위 — 받는 날(워크스페이스 시간대) 기준 마감까지 남은 날. */
function dueAction(due, now, tz) {
  const diff = Math.round((Date.parse(due) - Date.parse(ymdIn(now, tz))) / DAY_MS);
  if (diff <= 0) return { action: 'task_due_today' };
  if (diff === 1) return { action: 'task_due_tomorrow' };
  return { action: 'task_due_in_days', params: { n: diff } };
}

/**
 * 한 번 돌기. now 를 주입할 수 있다(검사용).
 * @returns {{sent:number, closed:number, skipped:number, recipients:number}}
 */
async function runTaskReminderCron(now = new Date()) {
  const { Task, Business, Project } = require('../models');
  const { sequelize } = require('../config/database');
  const stat = { sent: 0, closed: 0, skipped: 0, recipients: 0 };
  try {
    // 마감일 창은 UTC 날짜로 넉넉히(시간대 차이는 행마다 다시 판정한다)
    const today = now.toISOString().slice(0, 10);
    const rowsAll = await Task.findAll({
      where: {
        reminder_minutes: { [Op.ne]: null },
        reminder_sent_at: null,
        due_date: { [Op.between]: [addDays(today, -1), addDays(today, 8)] },
      },
      attributes: ['id', 'business_id', 'project_id', 'title', 'status', 'due_date', 'assignee_id', 'created_by',
        'request_by_user_id', 'vlevel', 'target_member_ids', 'security_level', 'conversation_id', 'client_id',
        'reminder_minutes', 'reminder_set_by'],
      order: [['due_date', 'ASC']],
      limit: 500,
    });
    // 지운 워크스페이스(유예 중)의 업무는 알리지 않는다(WORKSPACE_DELETION ⑦)
    const rows = await require('./workspaceAlive').filterAliveRows(rowsAll);
    if (!rows.length) return stat;

    const { notify } = require('../routes/notifications');
    const { filterWorkspaceMemberIds, canAccessTask } = require('../middleware/access_scope');
    const { appUrl } = require('../utils/appUrl');
    const bizCache = new Map();
    const claim = async (id) => {
      const [, meta] = await sequelize.query(
        'UPDATE `tasks` SET `reminder_sent_at` = ? WHERE `id` = ? AND `reminder_sent_at` IS NULL',
        { replacements: [now, id], type: QueryTypes.UPDATE });
      return Number(meta) === 1;
    };

    for (const task of rows) {
      if (SKIP_STATUSES.includes(task.status)) { stat.skipped++; continue; }
      if (!bizCache.has(task.business_id)) {
        bizCache.set(task.business_id, await Business.findByPk(task.business_id, { attributes: ['name', 'brand_name', 'timezone'] }));
      }
      const biz = bizCache.get(task.business_id);
      const tz = biz?.timezone || 'Asia/Seoul';
      const due = dateOnlyOf(task.due_date);
      // 마감일이 끝났으면 닫는다(보내지 않음)
      if (now.getTime() >= wallToUtc(addDays(due, 1), 0, tz).getTime()) {
        if (await claim(task.id)) stat.closed++;
        continue;
      }
      const at = remindAtFor(due, task.reminder_minutes, tz);
      if (!at || at.getTime() > now.getTime()) { stat.skipped++; continue; }
      if (!(await claim(task.id))) { stat.skipped++; continue; }   // 다른 실행이 먼저 잡았다

      const wanted = [task.assignee_id, task.reminder_set_by].filter(Boolean).map(Number);
      const members = await filterWorkspaceMemberIds(task.business_id, wanted);
      const to = [];
      for (const uid of members) {
        try { if (await canAccessTask(uid, task)) to.push(uid); } catch { /* 판정 실패 = 안 보냄 */ }
      }
      if (!to.length) { stat.closed++; continue; }

      let projectName = null;
      if (task.project_id) {
        const p = await Project.findByPk(task.project_id, { attributes: ['name'] });
        projectName = p?.name || null;
      }
      const wsName = biz?.brand_name || biz?.name || null;
      const where = projectName || wsName;
      const dueLabel = (lang) => new Date(`${due}T00:00:00Z`).toLocaleDateString(lang === 'en' ? 'en-US' : 'ko-KR', {
        timeZone: 'UTC', month: 'short', day: 'numeric', weekday: 'short',
      });
      for (const uid of to) {
        try {
          await notify({
            userId: uid,
            businessId: task.business_id,
            eventKind: 'task',
            bypassQuiet: 'reminder',
            titleSpec: { feature: 'task', ...dueAction(due, now, tz), subject: `"${task.title}"` },
            body: (lang) => `${lang === 'en' ? 'Due' : '마감'} ${dueLabel(lang)}${where ? ` · ${where}` : ''}`,
            link: `${appUrl()}/tasks?task=${task.id}`,
            ctaLabel: (lang) => (lang === 'en' ? 'View task' : '업무 보기'),
            workspaceName: wsName,
            entityType: 'task', entityId: task.id,
            // 마감일마다 다른 tag — 같은 업무의 다른 알림(task:<id>)에 덮이지 않게
            tag: `task-reminder-${task.id}-${due}`,
          });
          stat.recipients++;
        } catch (e) { console.warn(`[taskReminderCron] task ${task.id} → ${uid} notify failed:`, e.message); }
      }
      stat.sent++;
    }
    console.log(`[taskReminderCron] done. sent=${stat.sent} closed=${stat.closed} skipped=${stat.skipped} recipients=${stat.recipients}`);
  } catch (err) {
    console.error('[taskReminderCron] error:', err.message);
  }
  return stat;
}

function initTaskReminderCron() {
  cron.schedule('*/5 * * * *', () => { runTaskReminderCron(); });
  console.log('[taskReminderCron] initialized — runs every 5 minutes');
}

module.exports = { initTaskReminderCron, runTaskReminderCron, dueAction, SKIP_STATUSES };
