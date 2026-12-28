// 서명 메일이 «실제로 나갔는가» — 한 벌 (2026-12-28 Irene «혼란없이 잘 정돈되게»)
//   요청·재알림·일괄 재알림이 결과를 버리고 늘 «N명에게 발송했습니다» 라고 했다. 화면은 이 집계만 읽는다.
//   sent    = 나갔다
//   failed  = 보내려 했으나 못 나갔다(발송 실패 · 차단 주소)
//   off     = 이 서버가 메일을 보내지 않는다(개발서버 발송 꺼짐 · 메일 서버 미설정) — 실패가 아니라 환경
function outcomeOf(res) {
  if (res && res.status === 'sent') return 'sent';
  const err = String((res && res.error) || '');
  if (res && res.status === 'skipped' && (err === 'sending_disabled' || err === 'smtp_not_configured')) return 'off';
  return 'failed';
}

/** 화면용 집계 — { sent: 나간 수, failed: [못 나간 주소], disabled: 이 서버는 발송 꺼짐 } */
function mailSummary() {
  const out = { sent: 0, failed: [], disabled: false };
  return {
    add(email, res) {
      const o = outcomeOf(res);
      if (o === 'sent') out.sent += 1;
      else if (o === 'off') out.disabled = true;
      else out.failed.push(email);
      return o;
    },
    value: () => out,
  };
}

// 서명 요청 메일이 실제로 안 나갔으면 감사에 남긴다(2026-12-07 감사 E3) — 요청 행의 상태(sent)는 그대로 둔다.
//   dev 의 «발송 꺼짐»·SMTP 미설정은 실패가 아니라 환경이라 남기지 않는다.
//   메일 기록(email_logs)에도 같은 결과가 서명 요청 id·워크스페이스·보낸 사람과 함께 남는다.
function signatureMailFailureAudit(req, row, res, kind) {
  try {
    if (!res || outcomeOf(res) !== 'failed') return;
    require('./auditService').logAudit(req, {
      action: 'signature.email_failed', targetType: 'SignatureRequest', targetId: row.id, businessId: row.business_id,
      newValue: { kind, status: res.status, error: String(res.error || '').slice(0, 200), entity_type: row.entity_type, entity_id: row.entity_id },
    });
  } catch (e) { console.warn('[signatures] mail failure audit', e.message); }
}

module.exports = { outcomeOf, mailSummary, signatureMailFailureAudit };
