// 사용자가 넣은 웹 주소 검사 한 곳 (docs/TASK_DELIVERABLES_DESIGN.md §12.3)
//
//   http/https 만 · 2,048자 · 저장값 = URL.href. 스킴 없이 붙여 넣은 «drive.google.com/…» 은 https:// 를 붙인다
//   (그래서 결과 스킴은 언제나 http/https — javascript:·data:·mailto: 는 떨어진다).
//   ★ 서버는 이 주소를 가져오지 않는다(미리보기·열림 확인 없음) — 그래서 내부 IP 차단을 두지 않는다.
//     가져오는 기능을 붙이려면 그때 SSRF 설계를 따로 한다.
const MAX_URL = 2048;

/** @returns {{ok:true,url:string}|{ok:false,code:'invalid_url'|'url_too_long'}} */
function normalizeHttpUrl(raw) {
  if (typeof raw !== 'string') return { ok: false, code: 'invalid_url' };
  let s = raw.trim();
  if (!s || /[\s\u0000-\u001F\u007F]/.test(s)) return { ok: false, code: 'invalid_url' };
  if (s.length > MAX_URL) return { ok: false, code: 'url_too_long' };
  if (!/^https?:\/\//i.test(s)) {
    // 다른 스킴(javascript:·data:·mailto: …)은 거절. «host:port/…» 는 스킴이 아니다.
    if (/^[a-z][a-z0-9+.-]*:/i.test(s) && !/^[^:/]+:\d+(\/|$)/.test(s)) return { ok: false, code: 'invalid_url' };
    s = `https://${s}`;
  }
  let u;
  try { u = new URL(s); } catch { return { ok: false, code: 'invalid_url' }; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return { ok: false, code: 'invalid_url' };
  if (u.username || u.password) return { ok: false, code: 'invalid_url' };
  if (!u.hostname.includes('.')) return { ok: false, code: 'invalid_url' };
  if (u.href.length > MAX_URL) return { ok: false, code: 'url_too_long' };
  return { ok: true, url: u.href };
}

module.exports = { normalizeHttpUrl, MAX_URL };
