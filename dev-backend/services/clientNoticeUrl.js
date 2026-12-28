// 고객 안내 메일 버튼 — 직접 적은 주소와 버튼 문구 규칙(설계 docs/CLIENT_NOTICE_MAIL_DESIGN.md §6).
//   우리 이름으로 나가는 메일의 단추가 피싱 문이 되지 않게: https 만 · 사용자정보·포트·IP·localhost 거절 · 문구가 주소인 척하면 거절.
const net = require('net');
const { appUrl } = require('../utils/appUrl');

const MAX_URL = 500;
const MAX_LABEL = 30;

/** 쓸 수 있는 주소면 정리된 URL, 아니면 null */
function parseButtonUrl(raw) {
  const s = String(raw == null ? '' : raw).trim();
  // eslint-disable-next-line no-control-regex
  if (!s || s.length > MAX_URL || /[\s\u0000-\u001f\u007f\\]/.test(s)) return null;
  let u;
  try { u = new URL(s); } catch { return null; }
  if (u.protocol !== 'https:' || u.username || u.password || u.port) return null;   // 443 은 URL 이 빈 값으로 만든다
  const host = u.hostname.toLowerCase().replace(/\.$/, '');
  if (!host.includes('.') || host.startsWith('[') || net.isIP(host) || host.endsWith('.localhost')) return null;
  if (/^https:\/\/[^/?#]*@/i.test(s)) return null;   // «https://@x.com» — 빈 사용자정보도 거절
  if (u.href.length > MAX_URL * 3) return null;
  return u;
}

/** 우리 게스트 링크(`<앱 호스트>/g/<토큰>`)면 토큰, 아니면 null */
function guestTokenOf(u) {
  let own;
  try { own = new URL(appUrl()).hostname.toLowerCase(); } catch { return null; }
  if (u.hostname.toLowerCase() !== own) return null;
  const m = u.pathname.match(/^\/+g\/+([^/]+)/i);
  if (!m) return null;
  try { return decodeURIComponent(m[1]); } catch { return m[1]; }
}

const looksLikeUrl = (label) => /^https?:|www\.|\.[a-z]{2,}(\/|$)/i.test(String(label || '').trim());

module.exports = { parseButtonUrl, guestTokenOf, looksLikeUrl, MAX_LABEL };
