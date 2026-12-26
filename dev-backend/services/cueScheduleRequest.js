// «매주 월요일에 미수금 보내 줘» — 아직 안 되는 예약 요청: 정해진 답 + 종류만 기록 (docs/CUSTOMER_AI_OUTCOME_PLAN.md 6-7 · D100)
//   기록은 감사 표 하나(action cue.schedule_request) — 워크스페이스·날짜·종류뿐이다. **말한 원문도 누가 말했는지도 적지 않는다.**
//   같은 회사·같은 종류는 하루 1건. 세기: node scripts/cue-schedule-requests.js
'use strict';
const { Op } = require('sequelize');

const ACTION = 'cue.schedule_request';
const KINDS = ['receivables', 'late_tasks', 'needs_attention', 'other'];

const RECUR = /매주|매일|매월|매달|매년|격주|매\s*분기|매\s*시간|아침마다|저녁마다|주마다|달마다|날마다|요일마다|때마다|(?:주|달|월)에?\s*(?:한|두|세|\d)\s*(?:번|회)|정기적으로|주기적으로|자동으로\s*(?:보내|알려|정리|만들)|\b(?:every|each)\s+(?:day|week|month|morning|mon|tue|wed|thu|fri|sat|sun|weekday)|\b(?:daily|weekly|monthly)\b/i;
const DO = /(?:보내|알려|정리해|요약해|보고해|챙겨|확인해|뽑아|만들어|올려|해|돌려|공유해|체크해|물어봐)\s*(?:줘|주세요|줄래|달라|주면)|\b(?:send|tell|remind|give|report|summarize|check|email|notify|prepare|list|show)\b/i;
/** 되풀이해 달라는 부탁처럼 보이나 — 모델이 놓쳤을 때 한 번 되묻게 하는 신호일 뿐, 판정은 모델이 한다. */
const looksLikeSchedule = (text) => { const s = String(text || ''); return RECUR.test(s) && DO.test(s) && !/회의|일정\s*(?:추가|만들|잡)|업무(?:를|로)?\s*(?:추가|만들|등록)|\bmeeting\b/i.test(s); };

function kindOf(text) {
  const s = String(text || '');
  if (/미수금?|연체|입금|못\s*받은\s*(?:돈|금액)|안\s*들어온|unpaid|receivable|outstanding|overdue\s+(?:invoice|payment)/i.test(s)) return 'receivables';
  if (/늦은|늦어|지연|밀린|기한\s*(?:지난|넘)|마감\s*(?:지난|넘)|overdue|late\b|delayed/i.test(s)) return 'late_tasks';
  if (/확인\s*(?:필요|할|해야)|승인\s*(?:대기|할)|컨펌\s*(?:대기|할)|need(?:s|ing)?\s+(?:my\s+)?(?:attention|approval|review)/i.test(s)) return 'needs_attention';
  return 'other';
}

const REPLY = {
  ko: '말로 정하는 예약은 **아직 안 됩니다.** 요청하신 내용은 예약되지 않았어요.\n\n지금 되는 길은 세 가지예요.\n- **반복 업무** — Q task 에서 업무를 열어 반복을 정하면 그날마다 업무가 생겨요.\n- **매일 아침 요약** — 확인 필요 화면의 «매일 아침 알림 받기» 를 켜면 오늘 업무와 확인할 것의 수를 알려 드려요.\n- **주간 보고** — 정한 요일에 지난 주 보고서가 자동으로 만들어져요.\n\n지금 한 번 보는 것은 바로 물어보시면 돼요.',
  en: 'Scheduling by asking me is **not available yet.** Nothing has been scheduled.\n\nThree things work today:\n- **Recurring tasks** — open a task in Q task and set it to repeat.\n- **Daily morning summary** — turn on the morning notification on the Needs attention screen to get today’s counts.\n- **Weekly report** — last week’s report is created automatically on the day you choose.\n\nIf you want to see it once now, just ask.',
};
const replyFor = (lang) => REPLY[lang === 'en' ? 'en' : 'ko'];

/** 하루 1건 기록. 실패해도 답은 나간다 — 대신 로그에 남긴다. @returns {Promise<{kind:string, recorded:boolean}>} */
async function record(businessId, text) {
  const kind = kindOf(text);
  try {
    const { AuditLog, Business } = require('../models');
    const { todayInTz } = require('../utils/datetime');
    const biz = await Business.findByPk(businessId, { attributes: ['timezone'] });
    const date = todayInTz(biz?.timezone || 'Asia/Seoul');
    const rows = await AuditLog.findAll({
      where: { business_id: businessId, action: ACTION, created_at: { [Op.gte]: new Date(Date.now() - 26 * 3600e3) } }, attributes: ['id', 'new_value'],
    });
    const val = (r) => (typeof r.new_value === 'string' ? JSON.parse(r.new_value) : r.new_value) || {};
    if (rows.some((r) => val(r).kind === kind && val(r).date === date)) return { kind, recorded: false };
    await require('./auditService').writeAudit({ businessId, action: ACTION, targetType: 'business', targetId: businessId, newValue: { kind, date } });
    return { kind, recorded: true };
  } catch (e) { console.warn('[cueScheduleRequest] record', e.message); return { kind, recorded: false }; }
}

module.exports = { ACTION, KINDS, looksLikeSchedule, kindOf, replyFor, record };
