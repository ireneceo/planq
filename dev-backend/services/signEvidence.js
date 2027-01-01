// 서명 순간에 같이 남기는 것 — 동의한 문구 · 요청 때 이름 (2027-01-01, docs/ESIGN_LEGAL_AUDIT_2026-12-31.md ③⑥)
//   받는 쪽(routes/signatures)·보내는 쪽(routes/signature_internal)이 같이 쓴다.
// 문구는 화면 locales qdocs.signConsent.text 와 글자까지 같아야 한다(check-signature-evidence 가 견준다).
//   바꿀 때는 새 줄을 **더한다** — 옛 줄을 지우면 아직 열려 있는 옛 화면의 동의가 기록되지 않는다.
const CONSENT_TEXTS = [
  '문서 내용을 확인했고, 전자서명 방식으로 이 문서에 서명하는 데 동의합니다.',
  'I have reviewed this document and agree to sign it electronically.',
];

/** 화면이 보낸 «보여 준 문구» — 우리가 쓰는 문구일 때만 남긴다. 옛 화면(안 보냄)·모르는 글은 null(지어내지 않는다). */
function consentText(raw) {
  return CONSENT_TEXTS.includes(raw) ? raw : null;
}

function signEvidence(req, sr) {
  return { signed_consent_text: consentText(req.body?.consent_text), requested_signer_name: sr.signer_name || null };
}

module.exports = { CONSENT_TEXTS, signEvidence };
