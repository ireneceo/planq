// 전자서명 증명서 장 — 서명본 PDF 마지막 장(보낸 쪽 멤버만). signedDocument 에서 분리(2027-01-01).
//   ★ 이메일·IP 가 실린다 — 공개 링크·서명자·프로젝트 파일 PDF 에는 넣지 않는다(services/postPdf withCert).
//   적는 것은 저장된 기록뿐이다. 없는 기록은 «기록 없음» 으로 적고 추측하지 않는다.
const escapeHtml = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const DEFAULT_TZ = 'Asia/Seoul';
/** 이 서명의 시간대 — 요청 때 고정한 값 → 회사 시간대(loadSignedView 가 단다) → 기본 */
function zoneOf(sr) { return (sr && sr.required_items && sr.required_items.tz) || (sr && sr.displayTz) || DEFAULT_TZ; }

/** «2027-01-01 06:43 (UTC+09:00)» — 시간대를 빼면 어느 나라 시각인지 모르는 증거가 된다 */
function fmtZoned(dt, tz) {
  if (!dt) return '';
  const d = new Date(dt);
  if (Number.isNaN(d.getTime())) return '';
  const parts = (timeZone) => Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', timeZoneName: 'longOffset',
  }).formatToParts(d).map((p) => [p.type, p.value]));
  let p;
  try { p = parts(tz || DEFAULT_TZ); } catch { p = parts(DEFAULT_TZ); }
  const off = p.timeZoneName === 'GMT' ? 'UTC+00:00' : String(p.timeZoneName).replace('GMT', 'UTC');
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute} (${off})`;
}

const CERT_LABELS = {
  ko: {
    title: '전자서명 증명서', docTitle: '문서', hash: '문서 지문(SHA-256)', signer: '서명자', email: '이메일', none: '기록 없음',
    identity: '본인 확인', byOtp: '이메일 인증번호', byLogin: 'PlanQ 로그인', requestedAt: '요청', viewedAt: '처음 열람', signedAt: '서명',
    consent: '동의', consentOnly: '동의함 (문구 기록 전)', ip: 'IP', device: '기기', requestedName: '요청 때 이름',
    files: '별첨·연결 문서', opened: '열람', note: 'PlanQ 에 남은 기록을 옮긴 것입니다. 법률 자문이 아닙니다.',
  },
  en: {
    title: 'E-signature certificate', docTitle: 'Document', hash: 'Document fingerprint (SHA-256)', signer: 'Signer', email: 'Email', none: 'Not recorded',
    identity: 'Identity check', byOtp: 'Email verification code', byLogin: 'PlanQ sign-in', requestedAt: 'Requested', viewedAt: 'First viewed', signedAt: 'Signed',
    consent: 'Consent', consentOnly: 'Agreed (wording not recorded)', ip: 'IP', device: 'Device', requestedName: 'Name on request',
    files: 'Attachments and linked documents', opened: 'Opened', note: 'Taken from records kept in PlanQ. This is not legal advice.',
  },
};

const fileKey = (a) => (a.kind === 'post' ? `p${a.post_id}` : `f${a.file_id}`);

/** 서명본 마지막 장 — «무엇에 누가 어떻게 확인받고 언제 서명했는가» */
function certificateHtml(doc, reqs, labels) {
  const L = { ...CERT_LABELS.ko, us: '보내는 쪽', them: '받는 쪽', ...(labels || {}) };
  const signs = (reqs || []).filter((r) => r.kind !== 'confirm' && r.status === 'signed');
  if (!signs.length) return '';
  const row = (k, v) => `<tr><th>${escapeHtml(k)}</th><td>${v}</td></tr>`;
  const val = (v) => escapeHtml(v || L.none);
  const at = (dt, r) => val(fmtZoned(dt, zoneOf(r)));
  const people = signs.map((r) => {
    const us = r.party === 'us';
    const name = r.signer_name || r.signer_email || '';
    // 보내는 쪽은 로그인한 그 계정만 서명할 수 있다(routes/signature_internal) — 인증번호가 없다고 «확인 안 함» 이 아니다
    const identity = us ? escapeHtml(L.byLogin) : (r.otp_verified_at ? `${escapeHtml(L.byOtp)} · ${at(r.otp_verified_at, r)}` : val(null));
    const opened = new Map();
    for (const v of Array.isArray(r.attachments_viewed) ? r.attachments_viewed : []) {
      const k = v.post_id ? `p${v.post_id}` : `f${v.file_id}`;
      if (!opened.has(k)) opened.set(k, v.at);
    }
    const files = (Array.isArray(r.attachments_snapshot) ? r.attachments_snapshot : []).filter((a) => opened.has(fileKey(a)));
    return `<div class="pq-cert-person"><div class="pq-cert-name">${escapeHtml(name)} · ${escapeHtml(us ? L.us : L.them)}</div><table class="pq-cert-table"><tbody>`
      + (r.requested_signer_name && r.requested_signer_name !== r.signer_name ? row(L.requestedName, escapeHtml(r.requested_signer_name)) : '')
      + row(L.email, val(r.signer_email))
      + row(L.identity, identity)
      + row(L.requestedAt, at(r.createdAt || r.created_at, r))
      + (us ? '' : row(L.viewedAt, at(r.viewed_at, r)))
      + row(L.signedAt, at(r.signed_at, r))
      + row(L.consent, r.signed_consent_text ? escapeHtml(r.signed_consent_text) : escapeHtml(r.signed_consent ? L.consentOnly : L.none))
      + (files.length ? row(L.opened, files.map((a) => `${escapeHtml(a.title || a.name || '')} · ${at(opened.get(fileKey(a)), r)}`).join('<br/>')) : '')
      + row(L.ip, val(r.signed_ip))
      + row(L.device, val(r.signed_ua))
      + '</tbody></table></div>';
  }).join('');
  // 지문은 요청 때 찍힌 content_hash(제목+본문, signatureCore.buildEntitySnapshot 단일 공식). 서명자마다 다르면 전부 적는다.
  const hashes = [...new Set(signs.map((r) => r.content_hash).filter(Boolean))];
  const files = new Map();
  for (const r of signs) {
    for (const a of Array.isArray(r.attachments_snapshot) ? r.attachments_snapshot : []) files.set(`${fileKey(a)}:${a.content_hash || ''}`, a);
  }
  return '<div class="pq-cert">'
    + `<h2>${escapeHtml(L.title)}</h2>`
    + `<div class="pq-cert-meta">${escapeHtml(L.docTitle)}: ${escapeHtml(doc && doc.title ? doc.title : '')}</div>`
    + hashes.map((h) => `<div class="pq-cert-meta">${escapeHtml(L.hash)}: <code>${escapeHtml(h)}</code></div>`).join('')
    + people
    + (files.size ? `<div class="pq-cert-name">${escapeHtml(L.files)}</div><table class="pq-cert-table"><tbody>${[...files.values()]
      .map((a) => row(a.title || a.name || '', `SHA-256 <code>${val(a.content_hash)}</code>`)).join('')}</tbody></table>` : '')
    + `<div class="pq-cert-meta pq-cert-note">${escapeHtml(L.note)}</div></div>`;
}

const CERT_CSS = `
.pq-cert { page-break-before: always; margin-top: 0; border-top: 2px solid #0F766E; padding-top: 16px; }
.pq-cert h2 { font-size: 15px; margin: 0 0 8px; }
.pq-cert-meta { font-size: 11px; color: #475569; margin-bottom: 4px; word-break: break-all; }
.pq-cert-note { margin-top: 12px; }
.pq-cert-person { break-inside: avoid; }
.pq-cert-name { font-size: 12px; font-weight: 700; color: #0F172A; margin: 14px 0 4px; }
.pq-cert-table { width: 100%; border-collapse: collapse; font-size: 11px; table-layout: fixed; }
.pq-cert-table th, .pq-cert-table td { border: 1px solid #E2E8F0; padding: 5px 8px; text-align: left; vertical-align: top; overflow-wrap: anywhere; }
.pq-cert-table th { background: #F8FAFC; color: #334155; width: 24%; font-weight: 600; }
`;

module.exports = { certificateHtml, CERT_CSS, CERT_LABELS, fmtZoned, zoneOf };
