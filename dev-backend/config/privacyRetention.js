// 개인정보 보관기간 — 처리방침 제4조가 약속하는 숫자의 정본 (2027-01-01 · docs/PRIVACY_DATA_AUDIT_2026-12-31.md 2단계)
//   ★ 바꾸면 legal.json(ko/en) 제4조·policyNotices.ts 도 같은 커밋에서. 시행일을 미루면 FROM 도 같이(배포 점검 check-policy-notice-lead.js 가 막음).
module.exports = {
  // 처리방침 1.10 시행일(한국 시간 0시). 이 전에는 세기만 하고 한 행도 지우지 않는다.
  FROM: '2027-01-18',
  MAIL_DAYS: 180,
  EVIDENCE_YEARS: 5,
  PUSH_LOG_DAYS: 90,
  PUSH_SUB_DAYS: 90,
  INQUIRY_DAYS: 365,
  FEEDBACK_UA_DAYS: 90,
  // 5년 남기는 메일 — ① 돈·서명·약관 고지의 증거 ② «한 번만 보낸다» 를 이 기록으로 판단하는 안내(지우면 다시 나간다:
  //   termsNotice · send-policy-notice · send-mailbox-notice · send-welcome-back · renewalEarly). 새 한 번짜리 안내는 여기에 더한다.
  EVIDENCE_TEMPLATES: '^(invoice|receipt_|payment_reminder|overdue_notice|plan_request|plan_renewal_|addon_request|trial_refund_|signature_|terms_notice_|policy_notice_|mailbox_notice_|welcome_back|notify:(invoice|payment|tax_invoice|subscription|signature|trial))',
};
