// services/emailQuote.js — 답장에 원문 인용 붙이기.
//
// Irene: "답장인데 받은 메일이 안붙어서 가서 어디에 대한 답장인지 모르겠네"
//
// 여태 답장은 스레딩 헤더(In-Reply-To/References)만 붙이고 본문에는 원문을 넣지 않았다.
// 스레드로 묶어주는 클라이언트가 아니면 수신자는 무슨 메일에 대한 답인지 알 수 없다.
//
// ★ 인용은 **보내는 편지(wire)에만** 넣는다. 저장본(outbound row)에는 넣지 않는다 —
//   PlanQ 스레드 화면은 이미 전체 맥락을 보여주므로 중복이고, 미리보기·전달 원문·AI 입력이
//   인용으로 오염되며 답장마다 누적된다.
//
// ★ attribution 은 emailBodyClean 의 CUT_MARKERS 정규식에 **반드시 매치되어야** 한다.
//   그래야 상대가 우리 메일을 다시 인용해 보내와도 우리가 새 본문만 골라낼 수 있다.
//     ko: /^\d{4}년\s.+작성(자)?\s*:/im
//     en: /^On\b.{0,200}?\bwrote:\s*$/im   ← 'wrote:' 뒤에 아무것도 오면 안 된다(줄 끝 앵커)
//   그리고 HTML 만 보내면 수신측이 본문을 텍스트로 만들 때 태그가 공백이 되어 줄머리가 밀리고
//   `^` 앵커가 빗나간다 → **text 파트를 함께 만든다.**

const { htmlToText } = require('./emailBodyClean');

const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const KO_DAYS = ['일', '월', '화', '수', '목', '금', '토'];

// 인용 머리 시각의 시간대 — 보내는 사람 시간대(부르는 쪽이 users.timezone → businesses.timezone 순으로 넘긴다).
//   2026-12-08 전에는 늘 Asia/Seoul 이었다 — 해외 팀이 답장하면 원문 시각이 서울 시각으로 찍혔다(외국인 사용성 P2).
//   모르는 값·빈 값은 서울(종전 그대로).
const DEFAULT_TZ = 'Asia/Seoul';
function safeTimeZone(tz) {
  if (!tz) return DEFAULT_TZ;
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return tz; } catch { return DEFAULT_TZ; }
}
function koStamp(d, tz) {
  const z = new Date(d.toLocaleString('en-US', { timeZone: tz }));
  const h = z.getHours();
  const ampm = h < 12 ? '오전' : '오후';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${z.getFullYear()}년 ${z.getMonth() + 1}월 ${z.getDate()}일 (${KO_DAYS[z.getDay()]}) ${ampm} ${h12}:${String(z.getMinutes()).padStart(2, '0')}`;
}
function enStamp(d, tz) {
  return d.toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: tz });
}

/** 보내는 사람 시간대 — 개인 설정 → 워크스페이스 → 서울. 라우트가 부른다(인용·전달 머리 공용). */
async function senderTimeZone(userId, businessId) {
  try {
    const { User, Business } = require('../models');
    const u = userId ? await User.findByPk(userId, { attributes: ['timezone'] }) : null;
    if (u && u.timezone) return safeTimeZone(u.timezone);
    const b = businessId ? await Business.findByPk(businessId, { attributes: ['timezone'] }) : null;
    if (b && b.timezone) return safeTimeZone(b.timezone);
  } catch { /* 시간대 판정 실패는 서울 — 발송은 막지 않는다 */ }
  return DEFAULT_TZ;
}

/** 인용 머리말 — 두 언어 모두 CUT_MARKERS 에 걸리는 형태로 만든다. */
function buildAttribution(date, name, email, locale = 'ko', timeZone) {
  const d = date ? new Date(date) : new Date();
  const tz = safeTimeZone(timeZone);
  const who = name ? `${name} <${email || ''}>` : `<${email || ''}>`;
  if (locale === 'en') return `On ${enStamp(d, tz)}, ${who} wrote:`;
  return `${koStamp(d, tz)}, ${who} 님이 작성:`;
}

/** 원문 HTML 에서 인용에 쓸 부분만 — <body> 안쪽 + <style> 제거(문서 전역 스타일 누출 차단). */
function extractQuotableHtml(html) {
  let s = String(html || '');
  const m = /<body[^>]*>([\s\S]*?)<\/body>/i.exec(s);
  if (m) s = m[1];
  return s.replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, '');
}

const MAX_QUOTE_BYTES = 200 * 1024;

/**
 * 답장 인용 블록 생성. 원문이 없거나 지나치게 크면 null (그 경우 인용 없이 발송 — 헤더 스레딩은 유지).
 * 반환 { html, text }.
 */
function buildQuote({ date, fromName, fromEmail, bodyHtml, bodyText, locale = 'ko', timeZone }) {
  const rawHtml = extractQuotableHtml(bodyHtml);
  const rawText = bodyText || (rawHtml ? htmlToText(rawHtml) : '');
  if (!rawHtml && !rawText) return null;
  if (Buffer.byteLength(rawHtml || rawText, 'utf8') > MAX_QUOTE_BYTES) return null;

  const attr = buildAttribution(date, fromName, fromEmail, locale === 'en' ? 'en' : 'ko', timeZone);
  // gmail_quote 를 사칭하지 않는다 — 우리 표식을 쓴다.
  const html = `<br><div class="planq_quote"><div>${esc(attr)}</div>`
    + `<blockquote style="margin:0 0 0 8px;padding-left:12px;border-left:2px solid #E2E8F0;color:#475569;">`
    + `${rawHtml || esc(rawText).replace(/\n/g, '<br>')}</blockquote></div>`;
  // 텍스트 파트 — attribution 은 **줄 맨 앞**(열 0)이어야 ^ 앵커가 잡는다.
  const quotedLines = String(rawText || '').split('\n').map((l) => `> ${l}`).join('\n');
  const text = `\n\n${attr}\n${quotedLines}`;
  return { html, text };
}

/**
 * 전달(Forward) 인용 헤더 — 원문 위에 붙는 "---------- 전달된 메시지 ----------" 블록.
 *
 * ★ 2026-08-27 — 옛 라우트는 이것을 자기 안에서 조립하면서 두 가지가 틀렸다:
 *   ① `toISOString()` = **UTC 표기** — 한국 사용자에게 9시간 어긋난 시각이 찍혔다.
 *   ② "Forwarded message" **영어 고정** — 한국 수신자에게 어색하다.
 *   답장 인용(buildAttribution)이 이미 ko/en + Asia/Seoul 을 하고 있으므로 같은 방식으로 맞춘다.
 *   로케일 결정도 답장과 같은 규칙(quote_locale > 원문 detectLang) — 영어 고객에게 한국어
 *   머리말이 가는 사고를 답장에서 이미 한 번 겪었다.
 */
// 전달 원문을 **그 블록 안에 가둔다**.
//
//   운영 신고(Irene 2026-08-28): "내가 쓴 글까지 왜 전달한 메일 배경색이야? 회색인데
//   그 안에 내용이 들어가니까 분리가 안되고 혼란인데?"
//
//   원인: 원문을 통째로 이어붙이면 원문의 `<body style="background:#F4F5F7">` 를
//   메일 앱이 **문서 전체에 적용**한다(실측: 그 PO 메일이 정확히 그 형태).
//   그래서 내가 쓴 글까지 회색 위에 얹혀 어디까지가 내 말인지 사라진다.
//
//   해결: <html>/<head>/<body> 껍데기를 벗기고, body 가 갖고 있던 배경·여백을
//   **원문을 감싸는 div 로 옮긴다.** 원문은 픽셀 하나 안 바뀌고(그 안에서 그대로 렌더),
//   배경만 그 블록 밖으로 못 나간다.
//   ★ <style> 블록은 그대로 남긴다 — 지금도 전역이라 빼면 원문 레이아웃이 되레 깨진다.
function isolateForwardedHtml(html) {
  const src = String(html || '');
  if (!src.trim()) return '';
  // 껍데기가 없으면 가둘 것도 없다 (평문 조각·단순 HTML)
  if (!/<body\b/i.test(src) && !/<html\b/i.test(src)) return src;

  const styles = (src.match(/<style[\s\S]*?<\/style>/gi) || []).join('');
  const bodyOpen = src.match(/<body\b([^>]*)>/i);
  const attrs = bodyOpen ? bodyOpen[1] : '';

  // body 안쪽만 꺼낸다. body 태그가 없으면(head+style 만 있는 형태) html 안쪽을 쓴다.
  let inner;
  const bm = src.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);
  if (bm) inner = bm[1];
  else {
    inner = src.replace(/<!doctype[^>]*>/gi, '')
      .replace(/<\/?html[^>]*>/gi, '')
      .replace(/<head[\s\S]*?<\/head>/gi, '');
  }

  // body 의 배경·여백을 감싸는 div 로 옮긴다. bgcolor="X" 는 CSS 로 환산.
  const styleAttr = (attrs.match(/style\s*=\s*["']([^"']*)["']/i) || [])[1] || '';
  const bgcolor = (attrs.match(/bgcolor\s*=\s*["']?([#\w]+)["']?/i) || [])[1];
  const parts = [];
  if (styleAttr) parts.push(styleAttr.replace(/;\s*$/, ''));
  if (bgcolor) parts.push(`background-color:${bgcolor}`);
  const wrapStyle = parts.join(';');

  return `${styles}<div${wrapStyle ? ` style="${wrapStyle}"` : ''}>${inner}</div>`;
}

function buildForwardHeader({ date, fromName, fromEmail, to, cc, subject, locale = 'ko', timeZone } = {}) {
  const en = locale === 'en';
  const d = date ? new Date(date) : new Date();
  const tz = safeTimeZone(timeZone);
  const when = en ? enStamp(d, tz) : koStamp(d, tz);
  const L = en
    ? { title: '---------- Forwarded message ----------', from: 'From', date: 'Date', subject: 'Subject', to: 'To', cc: 'Cc' }
    : { title: '---------- 전달된 메시지 ----------', from: '보낸사람', date: '날짜', subject: '제목', to: '받는사람', cc: '참조' };
  const who = fromName ? `${esc(fromName)} &lt;${esc(fromEmail || '')}&gt;` : `&lt;${esc(fromEmail || '')}&gt;`;
  const rows = [
    `${L.from}: ${who}`,
    `${L.date}: ${esc(when)}`,
    `${L.subject}: ${esc(subject || '')}`,
    to ? `${L.to}: ${esc(to)}` : '',
    cc ? `${L.cc}: ${esc(cc)}` : '',
  ].filter(Boolean).join('<br>');
  return '<div style="border-top:1px solid #e2e8f0;padding-top:10px;margin-top:16px;color:#64748b;font-size:13px;line-height:1.6">'
    + `${L.title}<br>${rows}</div>`;
}

module.exports = { buildQuote, buildAttribution, senderTimeZone, safeTimeZone, buildForwardHeader, isolateForwardedHtml, extractQuotableHtml, MAX_QUOTE_BYTES };
