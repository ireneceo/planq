// services/mailFollowUpCron.js — "보낸 메일에 답이 없다" 를 **알려준다** (운영 #384).
//
// 왜 (Irene, #384)
//   "메일 보내고 답 없으면 그냥 멈추니까 업무 관리를 인간이 별도 해야 하잖아."
//   판정과 목록 뱃지는 이미 있었다(services/mailFollowUp.js · 2026-07-27 Fable 검토본).
//   빠진 것은 **알림**이다 — 메일 목록을 들여다봐야만 보이니 결국 사람이 챙겨야 했다.
//
// 설계
//   · 판정은 **기존 followUpState() 하나만** 쓴다. SQL 은 후보를 좁히기만 한다 —
//     여기서 조건을 다시 쓰면 뱃지와 알림이 서로 다른 말을 하게 된다
//     (memory: 같은 값의 공식이 여러 벌이면 이미 갈라져 있다).
//   · **문턱을 넘는 날 한 번만** 알린다(days === 문턱). 매일 반복하면 알림 피로가 되고,
//     "이미 알렸는지" 를 기록할 컬럼도 필요 없어진다(자정 cron 이라 각 스레드가 정확히 한 번 걸린다).
//   · 받는 사람은 **그 대화를 팔로우한 사람**(email_thread_participants.is_following) — 팔로우 안 한 메일은 알리지 않는다.
//     (옛: 보낸 사람·계정 주인에게 모든 보낸 메일 — 아래 2026-12-14 ② 참고)
//   · **메일마다 한 통**(누르면 그 메일이 열린다) — 한 사람에게 PER_USER_MAX 를 넘으면 나머지만 한 통(팔로우 탭)으로.
//
// ★ 2026-12-14 (Irene «답장없음 메일알림이 아침마다 오는데 어느 메일인지도 모르겠고 누르면 제대로 연결 안돼 …
//   팔로우 한건지 누구에게 보낸 이메일인지 … 이거 왜 오는지도 모르고 매일 받잖아»)
//   옛 방식은 «첫 제목 외 N건» 한 통 + 링크 «전체» 목록 + 본문 «보낸 지 3일이 지났습니다» 뿐이었다 —
//   어느 메일인지·누구에게 보냈는지·왜 오는지 알 수 없었고, 눌러도 그 메일이 열리지 않았다.
//   → 제목 «메일 제목 → 받는 사람» · 본문 «언제 누구에게(어느 주소에서) 보낸 메일에 N일째 답장 없음 · 팔로우 여부 ·
//     왜 오는지와 끄는 곳» · 링크 `/mail?thread=<id>`(푸시·메일 링크엔 notify 가 ?ws= 를 실어 다른 워크스페이스를
//     보고 있어도 그 워크스페이스로 바꿔 연다 — notification_link.withWorkspace · utils/workspaceLink).
// ★ 2026-12-14 ② (Irene «팔로우하고 있다고 하면서 알리려면 당연히 팔로우에 있는 것에 대한 알림을 해줘야지»)
//   옛 대상은 «내가 보낸 모든 메일»(Gmail 에서 보낸 것·공지까지)이라 팔로우와 무관하게 매일 왔다(dev 60일 24통 중 팔로우 0).
//   → **팔로우한 메일만 · 팔로우한 사람에게만.** 팔로우를 풀면 더 오지 않는다.
//   ※ «답이 없다» 판정 자체는 그대로 services/mailFollowUp 한 곳 — 목록의 «응답 없음 N일» 표시도 그대로다(알림 대상만 좁힘).
const { Op } = require('sequelize');
const { EmailThread, EmailMessage, EmailAccount, EmailThreadParticipant } = require('../models');
const { followUpState, thresholdFor, INACTIVE_STATUS } = require('./mailFollowUp');

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_DAYS = 365;   // follow_up_days 상한 (mailFollowUp.thresholdFor 와 같은 값)
// 한 사람에게 하루에 따로 보내는 «답장 없음» 알림 수. 넘으면 나머지는 한 통으로.
const PER_USER_MAX = 5;

/** 받는 사람 — 이름이 있으면 이름, 없으면 주소. 여럿이면 «+N». */
function recipientLabel(out) {
  let list = out && out.to_emails;
  if (typeof list === 'string') { try { list = JSON.parse(list); } catch { list = []; } }
  if (!Array.isArray(list) || list.length === 0) return '';
  const first = list[0] || {};
  const name = String(first.name || '').trim();
  const email = String(first.email || '').trim();
  const label = name || email;
  if (!label) return '';
  return list.length > 1 ? `${label} +${list.length - 1}` : label;
}

/** 제목 뒤쪽 — «메일 제목 → 받는 사람». notifyTitle.buildTitle 이 60자에서 자르므로 둘 다 미리 줄인다. */
function titleSubject(to, subject, lang) {
  const cut = (v, n) => (v.length > n ? `${v.slice(0, n)}…` : v);
  const raw = String(subject || '').trim() || (lang === 'en' ? '(no subject)' : '(제목 없음)');
  return to ? `${cut(raw, 30)} → ${cut(to, 24)}` : cut(raw, 58);
}

function whyLine(lang) {
  return lang === 'en'
    ? 'You get this because you follow this mail — PlanQ tells you once when it gets no reply. Unfollow it to stop, or turn off "No reply" in Settings › Notifications.'
    : '팔로우한 메일이라 알려 드립니다(답이 없으면 한 번). 그만 받으려면 팔로우 해제 · 모두 끄기: 설정 › 알림 «Q mail 답장 없음».';
}

function fmtDate(d, lang) {
  const dt = d ? new Date(d) : null;
  if (!dt || isNaN(dt.getTime())) return '';
  try {
    return new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'ko-KR', {
      timeZone: 'Asia/Seoul', month: lang === 'en' ? 'short' : 'long', day: 'numeric',
    }).format(dt);
  } catch { return ''; }
}

/** 본문 — 언제·누구에게·어느 주소에서·며칠째 + 왜 오는지(팔로우)·끄는 곳 */
function followUpBody({ lang, to, sentAt, days, fromAddr }) {
  const date = fmtDate(sentAt, lang);
  if (lang === 'en') {
    const who = to ? ` to ${to}` : '';
    const when = date ? ` on ${date}` : '';
    const from = fromAddr ? ` from ${fromAddr}` : '';
    return `No reply for ${days} days to the mail sent${who}${when}${from}. ${whyLine('en')}`;
  }
  const when = date ? `${date} ` : '';
  const who = to ? `${to} 에게 ` : '';
  const from = fromAddr ? `(${fromAddr} 에서)` : '';
  return `${when}${who}보낸 메일${from}에 ${days}일째 답장이 없습니다. ${whyLine('ko')}`;
}

/**
 * @param {Date} [now]
 * @param {object} [ioApp] socket 핸들 (없으면 notify 가 전역 핸들 사용)
 * @returns {{scanned:number, due:number, notified:number}}
 */
async function runMailFollowUpCron(now = new Date(), ioApp = null) {
  const summary = { scanned: 0, due: 0, notified: 0 };

  // 후보 좁히기 — 마지막 메시지가 outbound 인 것.
  //   ★ 대화마다 기간이 다르므로(#384) 창을 고정할 수 없다. 최대 기간(365일)까지
  //     넉넉히 훑고, **문턱을 오늘 넘겼는지는 아래에서 대화별로** 판정한다.
  const from = new Date(now.getTime() - (MAX_DAYS + 1) * DAY_MS);
  const to = new Date(now.getTime() - 1 * DAY_MS);
  // 지운 워크스페이스(유예 중)는 건너뛴다(WORKSPACE_DELETION ⑦)
  const threads = await require('./workspaceAlive').filterAliveRows(await EmailThread.findAll({
    where: {
      last_message_direction: 'outbound',
      status: { [Op.notIn]: [...INACTIVE_STATUS] },
      last_message_at: { [Op.gte]: from, [Op.lt]: to },
    },
    attributes: ['id', 'business_id', 'account_id', 'subject', 'status',
      'last_message_direction', 'last_message_at', 'follow_up_days'],
  }));
  summary.scanned = threads.length;
  if (threads.length === 0) return summary;

  // 각 스레드의 마지막 outbound — 발송 실패 여부·보낸 사람·받는 사람을 여기서 얻는다.
  const lastOut = new Map();
  for (const t of threads) {
    const m = await EmailMessage.findOne({
      where: { thread_id: t.id, direction: 'outbound' },
      order: [['sent_at', 'DESC'], ['id', 'DESC']],
      attributes: ['id', 'delivery_status', 'sent_by_user_id', 'internal_only', 'to_emails', 'sent_at'],
    });
    if (m) lastOut.set(t.id, m);
  }

  // 보낸 메일함 주소 — 알림에 «어느 주소에서 보냈는지» 를 적는다
  const accountIds = [...new Set(threads.map((t) => t.account_id).filter(Boolean))];
  const accounts = accountIds.length
    ? await EmailAccount.findAll({ where: { id: accountIds }, attributes: ['id', 'email'] })
    : [];
  const addrByAccount = new Map(accounts.map((a) => [a.id, a.email]));

  // 오늘 문턱을 넘긴 대화
  const dueItems = [];
  for (const t of threads) {
    const out = lastOut.get(t.id) || null;
    const state = followUpState(t, out, now);
    // 알림은 "답이 없다" 만 다룬다. 발송 실패(delivery_problem)는 성격이 달라 목록 뱃지로 남긴다.
    if (!state || state.kind !== 'awaiting_reply') continue;
    // 문턱을 **넘는 날 한 번만**. 기간이 대화마다 다르므로 고정값이 아니라 그 대화의 문턱과 비교한다.
    const threshold = thresholdFor(t);
    if (threshold === null || state.days !== threshold) continue;
    summary.due += 1;
    dueItems.push({ thread: t, out, days: state.days });
  }
  if (dueItems.length === 0) return summary;

  // 받는 사람 = 그 대화를 **팔로우한 사람**(2026-12-14 ② Irene). 팔로우한 사람이 없으면 보내지 않는다.
  //   지금 그 워크스페이스 사람인지는 notify 가 다시 본다(notifyRecipient — 나간 멤버에게 안 감).
  const followRows = await EmailThreadParticipant.findAll({
    where: { thread_id: dueItems.map((it) => it.thread.id), is_following: true },
    attributes: ['thread_id', 'user_id'],
  });
  const followersOf = new Map();
  for (const r of followRows) {
    if (!r.user_id) continue;
    if (!followersOf.has(r.thread_id)) followersOf.set(r.thread_id, []);
    followersOf.get(r.thread_id).push(r.user_id);
  }
  // 팔로우한 사람 ∩ 지금 그 메일함을 볼 수 있는 사람 — 명단에서 빠져도 팔로우 행은 남으므로(설계 §2.1) 보내기 직전에 거른다
  //   (2026-12-19 Fable 게이트 비차단 1 — 제목·상대 주소가 명단 밖 사람에게 가던 길). 판정은 mailViewers 한 곳.
  //   ★ 꺼 둔 메일함은 뺀다(2026-12-30) — 받기가 멈춰 답장이 와도 모르므로 «답장 없음» 은 거짓 알림이다.
  const viewersByAccount = new Map();
  {
    const { EmailAccount } = require('../models');
    const accIds = [...new Set(dueItems.map((it) => it.thread.account_id))];
    const accs = await EmailAccount.findAll({ where: { id: accIds, is_active: true }, attributes: ['id', 'business_id', 'owner_user_id', 'viewer_mode'], raw: true });
    const MV = require('./mailViewers');
    for (const a of accs) viewersByAccount.set(a.id, new Set((await MV.viewerIdsOf(a.business_id, a)).map((v) => Number(v.user_id))));
  }
  const byUser = new Map();   // key: `${userId}:${businessId}` → { userId, businessId, items: [] }
  for (const it of dueItems) {
    const canSee = viewersByAccount.get(it.thread.account_id) || new Set();
    for (const userId of followersOf.get(it.thread.id) || []) {
      if (!canSee.has(Number(userId))) continue;
      const key = `${userId}:${it.thread.business_id}`;
      if (!byUser.has(key)) byUser.set(key, { userId, businessId: it.thread.business_id, items: [] });
      byUser.get(key).items.push(it);
    }
  }
  summary.followed = [...followersOf.keys()].length;
  if (byUser.size === 0) return summary;

  const { notify } = require('../routes/notifications');
  for (const { userId, businessId, items } of byUser.values()) {
    const head = items.slice(0, PER_USER_MAX);
    const rest = items.slice(PER_USER_MAX);
    for (const it of head) {
      const t = it.thread;
      const toLabel = recipientLabel(it.out);
      const sentAt = (it.out && it.out.sent_at) || t.last_message_at;
      const fromAddr = addrByAccount.get(t.account_id) || null;
      try {
        await notify({
          userId,
          businessId,
          // ★ 2026-11-30 (Irene «권고대로») — 새 메일('mail')과 따로 끌 수 있게 종류를 나눴다.
          //   알림 설정 «답장 없음» 을 끄면 그 채널로는 안 간다(notify 안의 isAllowed).
          eventKind: 'mail_followup',
          // 제목은 **수신자 언어**로 만들어진다(titleSpec 규약 — 운영 #281). 받는 사람·메일 제목을 싣는다.
          titleSpec: { feature: 'mail', action: 'mail_awaiting_reply', subject: titleSubject(toLabel, t.subject, null) },
          title: `답장 없음 — ${titleSubject(toLabel, t.subject, 'ko')}`,   // notifylang-exempt: titleSpec 이 해석되지 않을 때의 대비
          body: (lang) => followUpBody({ lang, to: toLabel, sentAt, days: it.days, fromAddr }),
          // 그 메일로 바로 — 메일 화면이 ?thread= 를 열고, 다른 워크스페이스 것이면 전환 안내(findOtherWorkspaceOf)
          link: `/mail?thread=${t.id}`,
          ctaLabel: (lang) => (lang === 'en' ? 'Open mail' : '메일 열기'),
          entityType: 'email_thread',
          entityId: t.id,
          tag: `mail-followup-${t.id}`,
          ioApp,
        });
        summary.notified += 1;
      } catch (e) {
        console.warn('[mail-followup-cron] notify 실패', userId, e.message);
      }
    }
    if (rest.length) {
      try {
        await notify({
          userId,
          businessId,
          eventKind: 'mail_followup',
          title: (lang) => (lang === 'en'
            ? `Q Mail · No reply yet · ${rest.length} more followed mails`
            : `Q Mail · 답장 없음 · 팔로우한 메일 ${rest.length}건 더`),
          body: (lang) => (lang === 'en'
            ? `${rest.length} more mails you follow have had no reply. Look for the "No reply" badge in Following. ${whyLine('en')}`
            : `팔로우한 메일 ${rest.length}건에 더 답장이 없습니다. 팔로우 탭에서 «응답 없음» 표시를 보세요. ${whyLine('ko')}`),
          link: '/mail?folder=following',
          ctaLabel: (lang) => (lang === 'en' ? 'Open Following' : '팔로우 탭 열기'),
          tag: 'mail-followup-more',
          ioApp,
        });
        summary.notified += 1;
      } catch (e) {
        console.warn('[mail-followup-cron] notify(묶음) 실패', userId, e.message);
      }
    }
  }
  return summary;
}

module.exports = { runMailFollowUpCron, recipientLabel, followUpBody, titleSubject, PER_USER_MAX };
