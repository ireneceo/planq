// 메일함 끄기·다시 켜기 — 한 곳 (2026-12-30 · fb#485 «메일을 PlanQ 에서 안 쓰고 싶어요» · Irene «연동한 메일을 비활성화하게도 하자»)
//
//   끄면(is_active=false): 새 메일을 안 받는다 · 확인 필요·메뉴 숫자·Q mail «답변 필요» 에서 빠진다(services/mailTodoWhere) ·
//     «답장 없음» 알림도 안 간다(services/mailFollowUpCron). 지난 메일은 «전체»·검색에 그대로 남는다.
//   다시 켜면: 꺼진 동안 온 메일은 **처음 연결할 때와 같은 규칙**으로 들인다(최근 30일 · 최대 300통 · 새 메일 알림 없음 ·
//     최근 14일 중 답할 것만 «답변 필요»). 커서를 0 으로 되돌리면 emailImapCron.syncOne 이 그 길을 탄다(중복은 Message-ID 가 막는다).
//     되돌리지 않으면 몇 달 치가 «방금 온 메일» 로 하나씩 들어와 알림·자동 추출이 한꺼번에 돈다.
//   보낸편지함·스팸함 커서는 그대로 둔다 — 그쪽은 새 메일 알림을 만들지 않는다.

/** PUT/DELETE 가 저장하기 직전에 부른다 — 꺼짐 → 켜짐일 때만 patch 에 칸을 더한다. */
function applyPower(acc, patch) {
  if (patch.is_active === true && !acc.is_active) {
    patch.imap_last_uid = 0;
    patch.fail_count = 0;   // 꺼지기 전 연속 실패로 늘어난 재시도 간격을 푼다 — 켜면 바로 한 번 시도한다
  }
}

/** 저장 뒤 — 정말 바뀌었을 때만: 열린 화면(숫자·목록)이 다시 읽게 하고, 받기 연결을 바로 끊거나 연다. */
function afterPower(req, acc, wasActive) {
  if (!!wasActive === !!acc.is_active) return;
  require('./mailBroadcast').broadcastMail(req, acc.business_id, 'mail:updated', { bulk: true, responsible_changed: true });
  const cron = require('./emailImapCron');
  if (acc.is_active) cron.reconcileIdle().catch((e) => console.error('[mailAccountPower] start', e.message));
  else cron.stopIdleForAccount(acc.id);
}

module.exports = { applyPower, afterPower };
