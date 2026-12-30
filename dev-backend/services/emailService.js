// PlanQ 이메일 발송 서비스
//
// 7 종 템플릿 모두 공통 layout(emailWrap) 사용 — 헤더(슬로건 로고) + 본문 + 푸터(웹사이트·문의·저작권).
// 모든 메일은 발송 결과를 EmailLog 에 기록 (모니터링 페이지에서 검색·재발송 가능).

const nodemailer = require('nodemailer');
const path = require('path');
const fs = require('fs');
const { appUrl } = require('../utils/appUrl');

// 우리가 내보내는 **모든** 메일의 글꼴 — 고딕 계열 단일 원천 (2026-08-27).
//   여태 플랫폼 메일만 이 스택을 썼고 Q Mail 발송(새 메일·답장·전달)에는 font-family 가
//   한 줄도 없었다. 선언이 없으면 받는 쪽 메일앱 기본값으로 렌더되므로 Gmail=Arial,
//   Outlook=Calibri, 네이버=굴림 으로 **받는 사람마다 다른 글꼴**이 됐다(=통일 안 됨).
//   ★ 같은 값의 공식이 두 벌이 되면 이미 갈라진 것이다 — 값은 여기에만 두고 쓰는 쪽이 가져간다.
const MAIL_FONT_STACK = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Apple SD Gothic Neo','Noto Sans KR',sans-serif";

let transporter = null;

// 로고 PNG 경로 — 인라인 cid 첨부용. 메일 클라이언트 차단·외부 fetch 실패 방지.
// dev: /opt/planq/dev-frontend-build, 운영: /opt/planq/frontend-build (디렉토리명이 달라 후보 모두 시도).
const LOGO_CID = 'planq-logo@platform';
const LOGO_CANDIDATES = [
  process.env.EMAIL_LOGO_PATH,
  path.resolve(__dirname, '..', '..', 'dev-frontend-build', 'email-logo.png'),
  path.resolve(__dirname, '..', '..', 'frontend-build', 'email-logo.png'),
  path.resolve(__dirname, '..', '..', 'dev-frontend', 'public', 'email-logo.png'),
].filter(Boolean);

function getLogoAttachment() {
  const file = LOGO_CANDIDATES.find((p) => { try { return fs.existsSync(p); } catch { return false; } });
  if (!file) return null;
  return {
    filename: 'planq-logo.png',
    path: file,
    cid: LOGO_CID,
    contentDisposition: 'inline',
  };
}

const getTransporter = () => {
  // 스테이징(운영 사본) 서버 — 시스템 메일을 보내지 않는다(«SMTP 미설정» 과 같은 길 · env 없으면 그대로)
  if (require('./../utils/stagingSwitches').outboundDisabled()) return null;
  if (transporter) return transporter;
  if (!process.env.SMTP_HOST || !process.env.SMTP_USER) {
    console.warn('SMTP not configured. Email sending disabled.');
    return null;
  }
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: parseInt(process.env.SMTP_PORT) || 587,
    secure: false,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASSWORD,
    },
    // 외부 SMTP 가 hang 시 cron/요청 무한 대기 방지
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 30_000,
    pool: true,
    maxConnections: 5,
    maxMessages: 100,
  });
  return transporter;
};

// 모니터링 로그 — best-effort, 실패해도 sendEmail 자체는 영향 X.
async function recordLog(payload) {
  try {
    const { EmailLog } = require('../models');
    await EmailLog.create(payload);
  } catch (e) {
    console.error('[EmailLog]', e.message);
  }
}

// ─── 플랫폼 정보 (DB platform_settings 단일 row + 5분 캐시 + .env fallback) ───
//   PlanQ 플랫폼 운영자(워프로랩) 정보. 사용자/워크스페이스 정보 아님.
//   메모 feedback_prod_equals_dev.md 정책: 운영 정보는 DB+관리자 UI 로, .env 는 시크릿만.
//   첫 배포 후엔 /admin/platform-settings UI 에서 변경, .env 는 fallback 으로만 의미.
const APP_URL = appUrl();
// 푸터에 표시되는 공개 웹사이트 — 환경(APP_URL: dev.planq.kr 등) 과 무관하게 항상 공개 도메인.
//  기능 링크(초대/인증/공유)는 APP_URL(서버별) 을 쓰고, 표시용 website 만 공개 도메인 고정.
const PUBLIC_SITE = process.env.PLATFORM_WEBSITE || 'https://planq.kr';
const PLATFORM_DEFAULTS = {
  brand: 'PlanQ',
  tagline: '일이 일이 되지 않게 플랜큐가 도와드립니다.',
  website: PUBLIC_SITE,
  supportEmail: 'help@planq.kr',
  legalEntity: '워프로랩',
};

let _platformCache = null;
let _platformCacheExpiry = 0;
const PLATFORM_CACHE_TTL_MS = 5 * 60 * 1000;

function invalidatePlatformCache() {
  _platformCache = null;
  _platformCacheExpiry = 0;
}

async function getPlatform() {
  if (_platformCache && _platformCacheExpiry > Date.now()) return _platformCache;
  let row = null;
  try {
    const { PlatformSetting } = require('../models');
    row = await PlatformSetting.findOne({ order: [['id', 'ASC']] });
  } catch (e) {
    // DB 조회 실패 시 .env fallback 으로 graceful (sequelize 미초기화 등)
    console.warn('[emailService] getPlatform DB read failed:', e.message);
  }
  const info = {
    brand: row?.brand || process.env.PLATFORM_BRAND || PLATFORM_DEFAULTS.brand,
    tagline: row?.tagline || process.env.PLATFORM_TAGLINE || PLATFORM_DEFAULTS.tagline,
    website: row?.website || process.env.PLATFORM_WEBSITE || PLATFORM_DEFAULTS.website,
    supportEmail: row?.support_email || process.env.PLATFORM_SUPPORT_EMAIL || PLATFORM_DEFAULTS.supportEmail,
    legalEntity: row?.legal_entity || process.env.PLATFORM_LEGAL_ENTITY || PLATFORM_DEFAULTS.legalEntity,
    copyrightYear: new Date().getFullYear(),
    logoUrl: row?.email_logo_url || process.env.EMAIL_LOGO_URL || `${APP_URL}/email-logo.png`,
  };
  _platformCache = info;
  _platformCacheExpiry = Date.now() + PLATFORM_CACHE_TTL_MS;
  return info;
}

// 동기 호출 호환 — 캐시된 값이 있으면 반환, 없으면 .env fallback.
// 비동기 호출 못하는 위치 (모듈 초기화 시점 등) 에서 fallback 값 보장.
function getPlatformSync() {
  return _platformCache || {
    brand: process.env.PLATFORM_BRAND || PLATFORM_DEFAULTS.brand,
    tagline: process.env.PLATFORM_TAGLINE || PLATFORM_DEFAULTS.tagline,
    website: process.env.PLATFORM_WEBSITE || PLATFORM_DEFAULTS.website,
    supportEmail: process.env.PLATFORM_SUPPORT_EMAIL || PLATFORM_DEFAULTS.supportEmail,
    legalEntity: process.env.PLATFORM_LEGAL_ENTITY || PLATFORM_DEFAULTS.legalEntity,
    copyrightYear: new Date().getFullYear(),
    logoUrl: process.env.EMAIL_LOGO_URL || `${APP_URL}/email-logo.png`,
  };
}

// 호환 — 기존 PLATFORM 변수 이름 그대로 쓰던 코드를 위해 getter 객체로
const PLATFORM = new Proxy({}, {
  get(_t, prop) { return getPlatformSync()[prop]; },
});

// 모듈 초기화 시 캐시 워밍 (DB 가 떠 있으면 첫 메일 발송부터 DB 값 사용)
setTimeout(() => { getPlatform().catch(() => null); }, 1000);

// HTML 이스케이프
function escapeHtml(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

// ─── 공통 헤더 — 슬로건 로고 (작게, 좌측 정렬, retina 4× 선명) ───
//   PNG 880×394 (실제 파일) → HTML 110px 표시 = 8배 다운샘플링 → 고해상도 디스플레이에서도 매우 선명.
//   cid 인라인 첨부로 외부 fetch 차단·SSL 무관하게 안정 표시.
function emailHeader() {
  return `
    <tr><td align="center" style="padding:24px 28px 18px;background:#FFFFFF;text-align:center;">
      <a href="${PLATFORM.website}" target="_blank" style="text-decoration:none;border:0;outline:none;display:inline-block;">
        <img src="cid:${LOGO_CID}" alt="${escapeHtml(PLATFORM.brand)}" width="110" height="49" style="display:block;border:0;outline:none;text-decoration:none;width:110px;height:49px;max-width:110px;margin:0 auto;" />
      </a>
    </td></tr>
    <tr><td style="height:3px;background:linear-gradient(90deg,#0D9488 0%,#14B8A6 100%);background-color:#0D9488;font-size:0;line-height:0;">&nbsp;</td></tr>`;
}

// ─── 공통 푸터 ───
//   두 가지 모드 (사용자 피드백 2026-06-15):
//    1) 워크스페이스 발송 (workspaceName 있음) — 청구서·문서공유 등.
//       "보낸 주체 = 워크스페이스" 를 상단에 크게. PlanQ 는 '발송 플랫폼' 으로 작게 하단 분리.
//       workspaceContact 있으면 회신처(워크스페이스 연락처) 노출.
//    2) 플랫폼 발송 (workspaceName 없음) — 구독·계정·인증 등 PlanQ 가 직접 보내는 메일.
//       PlanQ 운영팀 정보만.
//   - 문의 버튼은 본문 액션버튼(teal)과 구분되는 작은 회색 "PlanQ에 문의하기" (플랫폼 문의처임을 명시).
//   - notificationSettings: 알림설정 링크 표시 여부 (워크스페이스 멤버 알림에만)
// ★ 2026-12-08 — 메일 틀(바닥글·폴백 링크) 영어판. 받는 사람 언어(lang 'en')면 영어로 — 외국인 사용성 점검 P0-5
//   (docs/FOREIGN_USER_AUDIT_2026-12-08.md). 영어로 쓴 본문 밑에 한국어 바닥글이 붙던 것.
const FRAME_TEXT = {
  ko: {
    noReply: '이 메일은 발신 전용입니다 · 회신은 받지 못합니다',
    sentFrom: '에서 보낸 메일입니다',
    contact: '문의·회신',
    notif: '알림은 워크스페이스 설정에 따라 발송됩니다',
    notifLink: '알림 설정 변경',
    sentVia: 'PlanQ 로 발송됨',
    team: 'PlanQ 운영팀',
    ask: 'PlanQ에 문의하기',
    fallback: '버튼이 동작하지 않으면 아래 링크를 브라우저에 붙여 넣어주세요:',
  },
  en: {
    noReply: 'This is a send-only address · replies are not received',
    sentFrom: ' sent you this email',
    contact: 'Questions & replies',
    notif: 'Notifications follow your workspace settings',
    notifLink: 'Change notification settings',
    sentVia: 'Sent with PlanQ',
    team: 'The PlanQ team',
    ask: 'Contact PlanQ',
    fallback: 'If the button doesn\'t work, paste this link into your browser:',
  },
};
// 언어 값 정규화 — 'en', 'en-US' → en / 그 밖(없음 포함) → ko. 종전 기본값(한국어)을 그대로 둔다.
function mailLang(v) { return /^en\b/i.test(String(v || '')) ? 'en' : 'ko'; }

function emailFooter(options = {}) {
  const { notificationSettings = false, workspaceName = null, workspaceContact = null, replyableText = null } = options;
  const F = FRAME_TEXT[mailLang(options.lang)];
  // replyableText — 사람이 쓴 회신(문의 직접 회신)은 답장을 받는다. «발신 전용» 두 줄을 모두 이 문구로 바꾼다.
  const noReplyText = replyableText ? escapeHtml(replyableText) : F.noReply;
  const siteHost = PLATFORM.website.replace(/^https?:\/\//, '');

  // 워크스페이스 발송 — 보낸 주체 블록 (상단, 강조)
  const workspaceBlock = workspaceName ? `
        <tr><td align="center" style="padding-bottom:4px;">
          <span style="font-size:13px;color:#0F172A;font-weight:700;">${escapeHtml(workspaceName)}</span>
          <span style="font-size:11px;color:#94A3B8;">&nbsp;${F.sentFrom}</span>
        </td></tr>
        ${workspaceContact ? `
        <tr><td align="center" style="padding-bottom:12px;">
          <span style="font-size:11px;color:#64748B;">${F.contact}: <a href="mailto:${escapeHtml(workspaceContact)}" style="color:#0D9488;text-decoration:none;">${escapeHtml(workspaceContact)}</a></span>
        </td></tr>` : `
        <tr><td align="center" style="padding-bottom:12px;color:#94A3B8;font-size:11px;">
          ${noReplyText}
        </td></tr>`}
        <tr><td style="border-top:1px solid #E2E8F0;font-size:0;line-height:0;height:1px;">&nbsp;</td></tr>` : `
        <tr><td align="center" style="padding-bottom:0;color:#94A3B8;font-size:11px;">
          ${noReplyText}
        </td></tr>`;

  const notifRow = notificationSettings ? `
        <tr><td align="center" style="padding-top:10px;color:#94A3B8;font-size:11px;">
          ${F.notif} ·
          <a href="${APP_URL}/business/settings/notifications" style="color:#0D9488;text-decoration:underline;">${F.notifLink}</a>
        </td></tr>` : '';

  // 플랫폼 strip — workspace 모드에선 'PlanQ 로 발송' 작게, 단독 모드에선 PlanQ 운영팀 강조
  const platformLine = workspaceName
    ? `<span style="font-size:10px;color:#94A3B8;">${F.sentVia} · <a href="${PLATFORM.website}" target="_blank" style="color:#94A3B8;text-decoration:underline;">${siteHost}</a></span>`
    : `<a href="${PLATFORM.website}" target="_blank" style="color:#0D9488;text-decoration:none;font-weight:600;">${siteHost}</a><span style="color:#CBD5E1;">&nbsp;·&nbsp;</span><span style="color:#94A3B8;">${F.team}</span>`;

  return `
    <tr><td style="padding:24px 28px 28px;border-top:1px solid #E2E8F0;background:#F8FAFC;border-bottom-left-radius:14px;border-bottom-right-radius:14px;">
      <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="font-size:11px;color:#64748B;line-height:1.7;">
        ${workspaceBlock}
        ${notifRow}
        <tr><td align="center" style="padding-top:${workspaceName ? '12' : '14'}px;">
          ${platformLine}
        </td></tr>
        <tr><td align="center" style="padding-top:10px;">
          <a href="${PLATFORM.website}/contact" target="_blank" style="display:inline-block;padding:6px 14px;background:#EEF2F6;color:#475569;text-decoration:none;border:1px solid #E2E8F0;border-radius:6px;font-size:11px;font-weight:600;">${F.ask}</a>
        </td></tr>
        <tr><td align="center" style="padding-top:10px;color:#CBD5E1;font-size:10px;">
          © ${PLATFORM.copyrightYear} ${escapeHtml(PLATFORM.brand)}. All rights reserved.
        </td></tr>
      </table>
    </td></tr>`;
}

// 받은편지함 미리보기(프리헤더) 텍스트 정제 — HTML 제거·공백 정리·길이 컷.
//   알림 메일은 '실제 내용'을 미리보기에 노출해야 "딱 확인할 것"이 바로 보인다 (슬로건 X).
function plainPreheader(text, max = 140) {
  const s = String(text || '')
    .replace(/<[^>]+>/g, ' ')        // 태그 제거
    .replace(/&[a-z#0-9]+;/gi, ' ')  // 엔티티 제거
    .replace(/\s+/g, ' ')            // 공백 정리
    .trim();
  if (!s) return '';
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
}

/**
 * 메일 제목 접두어 — 단일 원천 (#149).
 *
 * Irene: "보낸 사람이 이미 PlanQ 로 나오는데 제목 앞에 [PlanQ] 를 또 붙일 필요가 없다.
 *         제목엔 [워크스페이스명] 으로 통일해라. 지금은 어떤 건 들어가고 어떤 건 플랜큐가 들어간다."
 *
 * 규칙: 워크스페이스 맥락이 있는 메일(업무·청구·문서·서명·초대·알림)은 **[워크스페이스명]**.
 *       계정/플랫폼 메일은 **접두어 없음**.
 *
 * ★ 2026-09-23 개정 (운영 #425) — Irene: "보내는 사람이 PlanQ인데 [PlanQ]라고 할 필요가 있어?"
 *   발신자는 항상 `"PlanQ" <noreply@planq.kr>` 다(sendEmail 의 from — fromName 이 없으면 브랜드명).
 *   그래서 플랫폼 메일은 **받은편지함에 「PlanQ | [PlanQ] 새 피드백 …」처럼 두 번** 나왔다.
 *   워크스페이스 접두어는 남긴다 — 발신자(PlanQ)가 말해 주지 않는 정보라 중복이 아니다.
 *   빈 접두어가 만드는 앞쪽 공백은 sendEmail 이 한 곳에서 정리한다(호출부 14곳을 고치지 않는다).
 *
 * 주의: Subject 는 plain-text 헤더다. escapeHtml 을 적용하면 안 된다 —
 *       워크스페이스명이 'A&B' 면 제목이 '[A&amp;B]' 로 나간다 (옛 코드의 실제 버그).
 *
 * ★ 2026-10-22 개정 (Fable 판정, docs/MAIL_SUBJECT_PREFIX_REVIEW.md) — Irene: "워크스페이스 이메일 발신자로 가는 메일에는
 *   제목부터 굳이 [PlanQ] 이런거 넣지 말자. 고객사들에게 안좋은 것 같아."
 *   이 접두어는 **멤버행 메일(알림·다이제스트·멤버 초대)만** 쓴다. 워크스페이스가 자기 고객에게 보내는 메일은
 *   보낸 사람 이름이 이미 워크스페이스라(services/workspaceSender) 제목에 또 붙이면 «워프로랩 | [워프로랩] 청구서» 가 된다 —
 *   고객행 함수(청구·독촉·증빙·설문·상담 예약·서명 요청·인증 코드·공유·고객 초대·게스트 답글)는 접두어 없이 보낸다.
 */
function subjectPrefix(workspaceName) {
  const ws = String(workspaceName || '').trim();
  return ws ? `[${ws}]` : '';
}

// 고객행 메일 푸터의 «문의·회신» 줄 — 워크스페이스 회신 주소가 올바를 때만.
function contactOf(replyTo) {
  const v = String(replyTo || '').trim();
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v) ? v : null;
}

// ─── 공통 layout — 헤더 + body + 푸터 ───
//   width 는 모든 템플릿 동일 520 으로 통일.
//   preheader: 받은편지함 미리보기 줄. 전달되면 '실제 내용', 없으면 슬로건 fallback.
function emailWrap({ title, body, width = 520, footerOptions = {}, preheader, lang }) {
  const L = mailLang(lang || footerOptions.lang);
  // 미리보기: 명시 preheader > body 의 실제 텍스트 > 슬로건(최종 fallback).
  //   슬로건 고정이던 옛 동작 → 모든 메일이 '실제 내용'을 미리보기로 노출.
  const previewText = (preheader && String(preheader).trim()) || plainPreheader(body) || PLATFORM.tagline;
  // 미리보기 패딩 — preheader 뒤에 보이지 않는 공백을 채워, 메일 클라이언트가 본문 앞부분(인사말 등)을
  //   미리보기로 끌어오지 못하게 한다 (zero-width + nbsp 반복).
  const previewPad = '&#847;&zwnj;&nbsp;'.repeat(60);
  return `<!DOCTYPE html>
<html lang="${L}"><head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="x-apple-disable-message-reformatting">
  <title>${escapeHtml(title || PLATFORM.brand)}</title>
  <style>
    /* ★ 2026-09-14 (Irene: *"이 이메일 폼은 반응형도 제대로 안되고 있어."*)
       원인은 폭 지정이 아니라 **줄바꿈**이었다 — 알림 본문에 공백 없는 긴 URL 이 들어오면
       (실제 신고 메일에 vittz.co.kr 쿼리스트링이 그대로 있었다) 그 한 줄이 최소폭이 되어
       max-width:520px 가 있어도 봉투가 옆으로 밀린다. 모든 메일이 같은 문제를 갖고 있으므로
       개별 템플릿이 아니라 **공용 래퍼 한 곳**에서 막는다.
       ※ 메일 클라이언트는 style 블록을 통째로 지우기도 한다 → 인라인 보호도 같이 둔다(아래 td). */
    .pq-body, .pq-body * { word-break: break-word; overflow-wrap: anywhere; }
    .pq-body img { max-width: 100%; height: auto; }
    @media only screen and (max-width: 600px) {
      .pq-outer { padding: 16px 10px !important; }
      .pq-pad { padding: 20px 18px 26px !important; }
    }
  </style>
</head>
<body style="margin:0;padding:0;background:#F1F5F9;font-family:${MAIL_FONT_STACK};color:#0F172A;-webkit-text-size-adjust:none;">
  <div style="display:none;max-height:0;overflow:hidden;color:#F1F5F9;">${escapeHtml(previewText)}</div>
  <div style="display:none;max-height:0;overflow:hidden;color:#F1F5F9;">${previewPad}</div>
  <table class="pq-outer" width="100%" cellpadding="0" cellspacing="0" role="presentation" style="background:#F1F5F9;padding:32px 16px;">
    <tr><td align="center">
      <table width="${width}" cellpadding="0" cellspacing="0" role="presentation" style="background:#FFFFFF;border:1px solid #E2E8F0;border-radius:14px;max-width:${width}px;width:100%;overflow:hidden;">
        ${emailHeader()}
        <tr><td class="pq-pad pq-body" style="padding:28px 28px 36px;word-break:break-word;overflow-wrap:anywhere;">
          ${body}
        </td></tr>
        ${emailFooter({ ...footerOptions, lang: L })}
      </table>
    </td></tr>
  </table>
</body></html>`;
}

// 공통 CTA 버튼 (table 기반 — Outlook 호환)
// ★ href 도 이스케이프한다 (Fable 2026-10-05) — 사용자 입력이 섞인 링크(크래시 보고 경로)에서 `">` 로 속성을 끊고
//   관리자 메일에 임의 HTML 을 심을 수 있었다. 제목·본문만 이스케이프하고 링크는 열려 있었다.
function ctaButton(href, label) {
  return `
    <table cellpadding="0" cellspacing="0" role="presentation" style="margin:8px auto 0;">
      <tr><td align="center" bgcolor="#0D9488" style="border-radius:10px;">
        <a href="${escapeHtml(href)}" target="_blank" style="display:inline-block;padding:13px 28px;background:#0D9488;color:#FFFFFF;text-decoration:none;border-radius:10px;font-size:14px;font-weight:700;line-height:1;">${escapeHtml(label)}</a>
      </td></tr>
    </table>`;
}

// 폴백 링크 박스 — 모든 CTA 아래에 같이 표시
function fallbackLink(url, lang) {
  return `
    <div style="margin-top:18px;padding-top:14px;border-top:1px dashed #E2E8F0;font-size:11px;color:#94A3B8;line-height:1.5;">
      ${FRAME_TEXT[mailLang(lang)].fallback}<br>
      <span style="color:#64748B;word-break:break-all;">${escapeHtml(url)}</span>
    </div>`;
}

// 인용 메시지 (사용자 메모) 박스
function quoteBlock(message) {
  if (!message) return '';
  return `
    <div style="margin:14px 0 4px;padding:12px 14px;background:#F8FAFC;border-left:3px solid #14B8A6;border-radius:0 8px 8px 0;font-size:13px;color:#334155;line-height:1.6;white-space:pre-wrap;">${escapeHtml(message)}</div>`;
}

// ═══════════════════════════════════════════════════════════════
// sendEmail — 핵심 발송 함수 + 매트릭스 가드 (옵션) + 로그
// ═══════════════════════════════════════════════════════════════
// 발송 차단 사유 판정 (사용자 피드백 2026-06-15) — 가짜/테스트 주소로의 발송을 막아 바운스·발신평판 훼손 방지.
//  - RFC 2606/6761 예약 TLD (.invalid/.test/.example/.localhost/.local) 는 절대 라우팅되지 않음
//  - example.com 류 예시 도메인
//  - 형식 불량
// 콤마 다중수신·배열 모두 검사. 차단되면 null 아닌 사유 문자열 반환.
function emailBlockReason(to) {
  const list = Array.isArray(to) ? to : String(to || '').split(',');
  let any = false;
  for (const raw of list) {
    const addr = String(raw || '').trim().toLowerCase();
    if (!addr) continue;
    any = true;
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(addr)) return 'invalid_format';
    const domain = addr.split('@')[1] || '';
    const tld = domain.split('.').pop();
    if (['invalid', 'test', 'example', 'localhost', 'local'].includes(tld)) return 'reserved_tld';
    if (['example.com', 'example.org', 'example.net', 'test.com'].includes(domain)) return 'example_domain';
    // 합성 내부 주소 — 실제 메일박스 없음. Cue AI 팀원(cue+{businessId}@system.planq.kr) 및
    // system.planq.kr 서브도메인은 워크스페이스 생성 시 만들어지는 가짜 계정 주소라 절대 발송 금지.
    // (2026-07-07 실바운스: cue+4@system.planq.kr "Address not found") 발신평판·바운스 보호.
    if (domain === 'system.planq.kr' || domain.endsWith('.system.planq.kr')) return 'synthetic_internal';
    if (/^cue\+\d+@/.test(addr)) return 'synthetic_cue';
    // #259 — 게스트 그림자 계정(guest+cN@guest.planq.kr)도 같은 성격이다. 메일박스가 없다.
    //   notify() 가 이미 is_guest 로 막지만, 여기가 **마지막 방어선**이다 —
    //   새 발송 경로가 생겨 그 검사를 안 거쳐도 여기서 걸린다.
    if (domain === 'guest.planq.kr' || domain.endsWith('.guest.planq.kr')) return 'synthetic_guest';
    if (/^guest\+c\d+@/.test(addr)) return 'synthetic_guest';
  }
  return any ? null : 'empty';
}

// 발송 몸통 — 결과를 {status, error} 로 돌려준다. **이 파일 안에서만 쓴다**(export 하지 않는다).
//   두 번째 인자 internal.humanReply 는 «사람이 쓴 회신» 경로(sendInquiryReplyEmail)만 넘긴다 — 자동발송 헤더 셋을 뺀다.
//   ★ 공용 인자로 열지 않는다(Fable 2026-11-15): 그 헤더는 PlanQ 알림이 Q mail 로 되수집될 때 «사람 메일» 로 분류되는
//     자기 오염을 막는 장치다(emailTriage.isAutomated). 공용 sendEmail 은 이 인자를 받지도 넘기지도 않는다.
const deliverEmail = async ({
  to, cc, subject: rawSubject, html, attachments, fromName, replyTo,
  template, businessId, relatedEntityType, relatedEntityId, initiatedBy,
}, internal = {}) => {
  const humanReply = internal.humanReply === true;
  // 고객 안내 메일(services/clientNoticeWorker)만 — 메일 앱의 «수신 거부» 단추(RFC 8058). 임의 머리글을 받는 인자는 열지 않는다.
  const unsubUrl = typeof internal.listUnsubscribeUrl === 'string' && /^https?:\/\/[^\s<>]+$/.test(internal.listUnsubscribeUrl) ? internal.listUnsubscribeUrl : null;
  // 제목 공백 정규화 — **단일 지점**. subjectPrefix 가 빈 문자열을 돌려주면 호출부의
  //   `${subjectPrefix(ws)} ${title}` 이 앞쪽 공백을 남긴다. 호출부 14곳을 고치는 대신
  //   여기서 한 번 정리한다(새 호출부가 생겨도 자동으로 적용된다).
  //   메일 헤더에서 연속 공백은 의미가 없으므로 접는 것이 안전하다.
  const subject = String(rawSubject == null ? '' : rawSubject).replace(/\s+/g, ' ').trim();
  // 참조(CC) — 주소마다 차단 검사를 따로 한다. 하나가 막혔다고 받는 사람(to)까지 멈추지 않는다(Fable 2026-12-03 ④).
  //   막힌 주소는 결과 cc_dropped 로 돌려준다. 저장 때 이미 400 으로 거르므로 여기는 마지막 방어선이다.
  //   ★ 원소 하나 = 주소 하나. «a@x,b@y» 처럼 묶인 원소는 쪼개 하나씩 보고, 주소 꼴이 아니면 뺀다 —
  //     emailBlockReason 은 콤마 목록을 허용하므로 그대로 넘기면 상한·받는 주소 제외를 뚫는다(Fable 2026-12-03 차단 2).
  const ccIn = Array.isArray(cc) ? cc : (cc ? [cc] : []);
  const ccOk = [];
  const ccDropped = [];
  const toSet = new Set(String(to || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean));
  for (const raw of ccIn) {
    for (const part of String(raw == null ? '' : raw).split(CC_SPLIT)) {
      const a = part.trim().toLowerCase();
      if (!a) continue;
      if (!isSingleAddress(a) || emailBlockReason(a)) { ccDropped.push(a); continue; }
      if (toSet.has(a) || ccOk.includes(a)) continue;
      if (ccOk.length >= CC_SEND_MAX) { ccDropped.push(a); continue; }
      ccOk.push(a);
    }
  }
  const ccPart = { cc: ccOk, cc_dropped: ccDropped };
  const baseLog = {
    to_email: to, subject,
    cc_emails: ccOk.length ? ccOk.join(', ') : null,
    template: template || null,
    business_id: businessId || null,
    related_entity_type: relatedEntityType || null,
    related_entity_id: relatedEntityId || null,
    initiated_by: initiatedBy || null,
  };

  // ① dev 서버 발송 정지 — 운영서버만 실제 발송 (dev .env 에 EMAIL_SENDING_ENABLED=false).
  //    미설정(운영) 이면 기본 발송 ON.
  if (emailSendingDisabled()) {
    console.warn(`Email suppressed (sending disabled on this server): to=${to}, subject=${subject}`);
    await recordLog({ ...baseLog, status: 'skipped', error_message: 'sending disabled (non-prod)' });
    return { status: 'skipped', error: 'sending_disabled', ...ccPart };
  }

  // ② 가짜/테스트/형식불량 주소 차단 — 바운스·발신평판 보호
  const blocked = emailBlockReason(to);
  if (blocked) {
    console.warn(`Email blocked (${blocked}): to=${to}, subject=${subject}`);
    await recordLog({ ...baseLog, status: 'skipped', error_message: `blocked: ${blocked}` });
    return { status: 'skipped', error: `blocked_${blocked}`, ...ccPart };
  }

  const transport = getTransporter();
  if (!transport) {
    console.warn(`Email skipped (no SMTP): to=${to}, subject=${subject}`);
    await recordLog({ ...baseLog, status: 'skipped', error_message: 'SMTP not configured' });
    return { status: 'skipped', error: 'smtp_not_configured', ...ccPart };
  }

  const fromAddr = systemFromAddress();
  const from = fromName ? `"${String(fromName).replace(/"/g, '')}" <${fromAddr}>` : `"${PLATFORM.brand}" <${fromAddr}>`;

  // 로고 인라인 첨부 자동 추가 (HTML 에 cid:planq-logo@platform 참조 시)
  const logoAtt = getLogoAttachment();
  const allAtt = [
    ...(logoAtt ? [logoAtt] : []),
    ...(attachments || []),
  ];

  try {
    await transport.sendMail({
      from,
      to,
      ...(ccOk.length ? { cc: ccOk } : {}),
      subject,
      html,
      // 자동발송 표식 (RFC 3834) — 이 메일들은 사람이 답장할 대상이 아니다.
      //   여태 헤더가 없어서, PlanQ 가 보낸 알림 메일이 Q Mail 로 다시 수집될 때 "사람이 보낸 메일"로
      //   분류됐다(triage='human' → reply_needed 자동 ON). 운영 "답변 필요" 116건 중 93건이
      //   PlanQ 자기 알림이었던 자가 오염의 근원. 수신 측 isAutomated() 는 이미 이 헤더를 본다.
      headers: humanReply ? {} : {
        'Auto-Submitted': 'auto-generated',
        'X-Auto-Response-Suppress': 'All',
        // PlanQ 가 보낸 알림이라는 표식(2026-10-22 Fable D5) — 받는 쪽 판정(emailTriage.isFromOurPlatform)이 이것만 본다.
        //   여태 발신 **도메인**으로 판정해, 같은 주소(help@irenewp.com)를 쓰는 다른 시스템(POS·Plesk) 알림까지
        //   «PlanQ 알림» 으로 확인 권장을 덮었다(운영 30일 137건 중 PlanQ 것 ~10).
        'X-PlanQ-Notice': String(template || 'generic').replace(/[^\w.-]/g, '').slice(0, 60) || 'generic',
        ...(unsubUrl ? { 'List-Unsubscribe': `<${unsubUrl}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } : {}),
      },
      ...(allAtt.length > 0 ? { attachments: allAtt } : {}),
      ...(replyTo ? { replyTo } : {}),
    });
    await recordLog({ ...baseLog, status: 'sent' });
    return { status: 'sent', error: null, ...ccPart };
  } catch (error) {
    console.error('Email send failed:', error.message);
    const msg = String(error.message || '').slice(0, 1000);
    await recordLog({ ...baseLog, status: 'failed', error_message: msg });
    return { status: 'failed', error: msg || 'send_failed', ...ccPart };
  }
};

// 공용 발송 — 예전 그대로 true/false 만 돌려준다(호출부 수십 곳 불변).
const sendEmail = async (opts) => (await deliverEmail(opts)).status === 'sent';

/** 고객 안내 메일 1통 — {status,error}. 거부 주소가 없으면 보내지 않는다(docs/CLIENT_NOTICE_MAIL_DESIGN.md §5.4). */
const deliverClientNotice = async (opts, listUnsubscribeUrl) => {
  if (!listUnsubscribeUrl) return { status: 'failed', error: 'notice_secret_missing' };
  return deliverEmail({ ...opts, template: 'client_notice', relatedEntityType: 'client_notice_recipient' }, { listUnsubscribeUrl });
};

/** 이 서버가 메일을 실제로 보내지 않는가(dev — ① 발송 정지와 같은 판정). 화면이 «안 나갔다» 를 정직하게 말할 때 쓴다. */
const emailSendingDisabled = () => String(process.env.EMAIL_SENDING_ENABLED ?? 'true').toLowerCase() === 'false';
/** 메일이 아예 안 나가는 서버인가 — 발송 꺼짐(dev) 또는 메일 서버 미설정. «실패» 와 구별한다. */
const mailSendingOff = () => emailSendingDisabled() || !getTransporter();
/** PlanQ 가 대신 보내는 메일의 보내는 주소 — 발송과 설정 화면 미리보기가 같은 값을 쓴다. */
const systemFromAddress = () => process.env.SMTP_FROM || PLATFORM.supportEmail;

// ═══════════════════════════════════════════════════════════════
// 1. 초대 메일
// ═══════════════════════════════════════════════════════════════
// 초대하는 사람이 함께 적은 말(선택) — 텍스트만, 줄바꿈 유지, 500자. 문서 공유 메일과 같은 인용 상자(quoteBlock, 이스케이프).
//   2026-11-16 Irene «멤버나 고객초대할 때 메시지도 넣을 수 있어야지». 저장하지 않는다 — 재발송 메일에는 실리지 않는다.
function normalizeInviteMessage(raw) {
  if (raw === undefined || raw === null) return '';
  const s = String(raw).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').replace(/\r\n?/g, '\n').trim();
  return Array.from(s).slice(0, 500).join('');   // 글자 단위(이모지 대리쌍을 반으로 자르지 않는다)
}

// ★ 2026-12-08 — 초대 메일 영어판. lang = 받는 사람(계정이 있으면 그 사람 언어, 없으면 워크스페이스 기본 언어).
const INVITE_MAIL_TEXT_EN = {
  hello: (n) => `Hi${n ? ` ${n}` : ''},`,
  // partner(프리랜서·협력사)에게는 «고객으로» 라고 하지 않는다(2026-12-29 D140)
  role: (kind, ctx, partner) => (kind === 'workspace_member' ? 'as a team member.'
    : partner ? (kind === 'workspace_client' ? '' : `to work on the project <b>${escapeHtml(ctx || '')}</b>.`)
    : kind === 'workspace_client' ? 'as a client.'
      : `as a client on the project <b>${escapeHtml(ctx || '')}</b>.`),
  lead: (inviter, ws, role) => `<b>${escapeHtml(inviter || '')}</b> invited you to the <b>${escapeHtml(ws || '')}</b> workspace${role ? ` ${role}` : '.'}`,
  cta: 'Accept invitation',
  valid: 'This invitation link is valid for <b>30 days</b>. If this wasn\'t meant for you, you can ignore this email.',
  title: 'PlanQ invitation',
  pre: (inviter, ws, ctx) => `${inviter || ''} invited you to ${ws}${ctx ? ` · ${ctx}` : ''}`,
  subjectMember: (inviter) => `${inviter || 'Someone'} invited you to their team`,
  subjectClient: (inviter, ctx) => `${inviter || 'Someone'} invited you${ctx ? ` to ${ctx}` : ''}`,
};

// 맡긴 할 일 — 건수와 마감만. 받는 사람은 아직 멤버가 아니고 메일은 전달된다 — 제목·고객사 이름을 싣지 않는다(docs/FIRST_DAY_DESIGN.md §4)
function handedLine(handed, en) {
  const n = Number(handed?.task_count) || 0;
  if (!n) return '';
  const due = /^\d{4}-\d{2}-\d{2}$/.test(handed.task_due || '') ? handed.task_due : null;
  const text = en
    ? `${n === 1 ? '1 task is' : `${n} tasks are`} waiting for you.${due ? ` Due ${due}.` : ''}`
    : `할 일 ${n}건을 맡겼습니다.${due ? ` 마감은 ${due.replace(/-/g, '.')}입니다.` : ''}`;
  return `<div style="font-size:15px;line-height:1.7;color:#0F172A;margin-bottom:8px;">${text}</div>`;
}

function inviteEmailHtml({ workspaceName, inviterName, targetName, kind, contextName, inviteUrl, message, lang, partner, handed }) {
  if (mailLang(lang) === 'en') {
    const E = INVITE_MAIL_TEXT_EN;
    const bodyEn = `
    <div style="font-size:14px;color:#64748B;margin-bottom:8px;">${escapeHtml(E.hello(targetName))}</div>
    <div style="font-size:15px;line-height:1.7;color:#0F172A;margin-bottom:8px;">
      ${E.lead(inviterName, workspaceName, E.role(kind, contextName, partner))}
    </div>
    ${handedLine(handed, true)}
    ${quoteBlock(normalizeInviteMessage(message))}
    <div style="margin-top:20px;text-align:center;">
      ${ctaButton(inviteUrl, E.cta)}
    </div>
    <div style="margin-top:18px;font-size:12px;color:#94A3B8;line-height:1.6;">
      ${E.valid}
    </div>
    ${fallbackLink(inviteUrl, 'en')}`;
    return emailWrap({ title: E.title, body: bodyEn, preheader: E.pre(inviterName, workspaceName, contextName), footerOptions: { workspaceName }, lang: 'en' });
  }
  const roleLine = kind === 'workspace_member'
    ? '에서 팀원으로 초대하셨습니다.'
    : kind === 'workspace_client'
      ? (partner ? '에 초대하셨습니다.' : '에 고객으로 초대하셨습니다.')
      : `의 프로젝트 <b>${escapeHtml(contextName || '')}</b> 에 ${partner ? '' : '고객으로 '}초대하셨습니다.`;
  const body = `
    <div style="font-size:14px;color:#64748B;margin-bottom:8px;">안녕하세요${targetName ? ` ${escapeHtml(targetName)}님` : ''},</div>
    <div style="font-size:15px;line-height:1.7;color:#0F172A;margin-bottom:8px;">
      <b>${escapeHtml(inviterName || '')}</b> 님이 <b>${escapeHtml(workspaceName || '')}</b> 워크스페이스${roleLine}
    </div>
    ${handedLine(handed, false)}
    ${quoteBlock(normalizeInviteMessage(message))}
    <div style="margin-top:20px;text-align:center;">
      ${ctaButton(inviteUrl, '초대 수락하기')}
    </div>
    <div style="margin-top:18px;font-size:12px;color:#94A3B8;line-height:1.6;">
      이 초대 링크는 <b>30일</b> 동안 유효합니다. 본인이 아니라면 이 메일은 무시해 주세요.
    </div>
    ${fallbackLink(inviteUrl)}`;
  return emailWrap({ title: 'PlanQ 초대', body, preheader: `${inviterName || ''}님이 ${workspaceName}${contextName ? ` · ${contextName}` : ''}에 초대했습니다`, footerOptions: { workspaceName } });
}

// 받는 사람 언어 — 계정이 있으면 그 사람 users.language, 없으면 워크스페이스 기본 언어(default_language), 그것도 없으면 ko.
async function resolveRecipientLang({ email, businessId }) {
  try {
    const { User, Business } = require('../models');
    if (email) {
      const u = await User.findOne({ where: { email: String(email).toLowerCase().trim() }, attributes: ['language'] });
      if (u && u.language) return mailLang(u.language);
    }
    if (businessId) {
      const b = await Business.findByPk(businessId, { attributes: ['default_language'] });
      if (b && b.default_language) return mailLang(b.default_language);
    }
  } catch { /* 언어 판정 실패는 한국어로 — 메일은 보낸다 */ }
  return 'ko';
}

async function sendInviteEmail({ to, workspaceName, inviterName, targetName, kind, contextName, token, fromName, replyTo, message, lang, businessId, partner = false, handed = null }) {
  if (!to) return false;
  if (!lang) lang = await resolveRecipientLang({ email: to, businessId });
  const inviteUrl = `${APP_URL}/invite/${token}`;
  // 멤버 초대는 멤버행(보낸 사람 PlanQ · [워크스페이스] 접두어), 고객·프로젝트 고객 초대는 고객행(보낸 사람 워크스페이스 · 접두어 없음).
  const member = kind === 'workspace_member';
  const en = mailLang(lang) === 'en';
  const subject = member
    ? `${subjectPrefix(workspaceName)} ${en ? INVITE_MAIL_TEXT_EN.subjectMember(inviterName) : `${inviterName || ''}님이 팀에 초대했습니다`}`
    : (en ? INVITE_MAIL_TEXT_EN.subjectClient(inviterName, contextName) : `${inviterName || ''}님이 ${contextName ? `${contextName} 에 ` : ''}초대했습니다`);
  return sendEmail({
    to, subject,
    html: inviteEmailHtml({ workspaceName, inviterName, targetName, kind, contextName, inviteUrl, message, lang, partner, handed }),
    ...(member ? {} : { fromName, replyTo }),
    template: 'invite', relatedEntityType: 'invite_token',
  });
}

// ═══════════════════════════════════════════════════════════════
// 2. 문서 공유
// ═══════════════════════════════════════════════════════════════
// ★ 2026-12-09 — 공유·서명·설문·환불 메일 영어판(해외 고객 전수검사). lang = 받는 사람(resolveRecipientLang — 계정 언어 → 워크스페이스 기본 언어).
const SHARE_MAIL_TEXT_EN = {
  sharedDoc: (who) => `${who} shared a document with you.`,
  docCta: 'View document',
  docPre: (title, who) => `Document "${title}" — shared by ${who}`,
  docSubject: (who, title) => `${who || 'Someone'} shared "${title}" with you`,
};
function postShareEmailHtml({ docTitle, senderName, workspaceName, message, shareUrl, workspaceContact, lang }) {
  const en = mailLang(lang) === 'en';
  const who = `<b>${escapeHtml(senderName || '')}</b>${workspaceName ? ` · ${escapeHtml(workspaceName)}` : ''}`;
  const body = `
    <div style="font-size:14px;color:#64748B;margin-bottom:6px;">
      ${en ? SHARE_MAIL_TEXT_EN.sharedDoc(who) : `${who} 님이 문서를 공유했습니다.`}
    </div>
    <div style="font-size:18px;font-weight:700;color:#0F172A;line-height:1.4;">${escapeHtml(docTitle)}</div>
    ${quoteBlock(message)}
    <div style="margin-top:20px;text-align:center;">
      ${ctaButton(shareUrl, en ? SHARE_MAIL_TEXT_EN.docCta : '문서 보기')}
    </div>
    ${fallbackLink(shareUrl, lang)}`;
  return emailWrap({ title: docTitle, body, preheader: en ? SHARE_MAIL_TEXT_EN.docPre(docTitle, senderName || '') : `문서 "${docTitle}" — ${senderName || ''}님이 공유했습니다`, footerOptions: { workspaceName, workspaceContact }, lang });
}

async function sendPostShareEmail({ to, docTitle, senderName, workspaceName, message, shareUrl, fromName, replyTo, businessId, lang }) {
  if (!to) return false;
  const L = mailLang(lang || await resolveRecipientLang({ email: to, businessId }));
  const subject = L === 'en' ? SHARE_MAIL_TEXT_EN.docSubject(senderName, docTitle) : `${senderName || ''}님이 "${docTitle}" 문서를 공유했습니다`;
  return sendEmail({
    to, subject,
    html: postShareEmailHtml({ docTitle, senderName, workspaceName, message, shareUrl, workspaceContact: contactOf(replyTo), lang: L }),
    fromName, replyTo,
    template: 'post_share', relatedEntityType: 'post',
  });
}

// 통합 공유 5차 — entity 무관 일반 공유 메일 (task/file/kb_document/calendar_event)
const ENTITY_LABEL = {
  task:           { ko: '업무',     cta: '업무 보기',     password_hint_ko: '업무를 보려면 비밀번호를 입력하세요.', en: 'task', cta_en: 'View task' },
  file:           { ko: '파일',     cta: '파일 열기',     password_hint_ko: '파일을 보려면 비밀번호를 입력하세요.', en: 'file', cta_en: 'Open file' },
  kb_document:    { ko: '대화 자료', cta: '자료 보기',    password_hint_ko: '자료를 보려면 비밀번호를 입력하세요.', en: 'document', cta_en: 'View document' },
  calendar_event: { ko: '일정',     cta: '일정 보기',     password_hint_ko: '일정을 보려면 비밀번호를 입력하세요.', en: 'event', cta_en: 'View event' },
};

function entityShareEmailHtml({ entityType, entityTitle, senderName, workspaceName, message, shareUrl, hasPassword, workspaceContact, lang }) {
  const label = ENTITY_LABEL[entityType] || { ko: '항목', cta: '열기', en: 'item', cta_en: 'Open' };
  const en = mailLang(lang) === 'en';
  const who = `<b>${escapeHtml(senderName || '')}</b>${workspaceName ? ` · ${escapeHtml(workspaceName)}` : ''}`;
  const body = `
    <div style="font-size:14px;color:#64748B;margin-bottom:6px;">
      ${en ? `${who} shared a ${label.en} with you.` : `${who} 님이 ${label.ko}을 공유했습니다.`}
    </div>
    <div style="font-size:18px;font-weight:700;color:#0F172A;line-height:1.4;">${escapeHtml(entityTitle)}</div>
    ${quoteBlock(message)}
    <div style="margin-top:20px;text-align:center;">
      ${ctaButton(shareUrl, en ? label.cta_en : label.cta)}
    </div>
    ${hasPassword ? `<div style="margin-top:14px;padding:10px 14px;background:#F0FDFA;border-left:3px solid #14B8A6;font-size:12px;color:#0F766E;border-radius:4px;">${escapeHtml(en ? `Enter the password to view this ${label.en}.` : label.password_hint_ko)}</div>` : ''}
    ${fallbackLink(shareUrl, lang)}`;
  return emailWrap({ title: entityTitle, body, preheader: en ? `${label.en.charAt(0).toUpperCase()}${label.en.slice(1)} "${entityTitle}" — shared by ${senderName || ''}` : `${label.ko} "${entityTitle}" — ${senderName || ''}님이 공유했습니다`, footerOptions: { workspaceName, workspaceContact }, lang });
}

async function sendEntityShareEmail({ to, entityType, entityTitle, senderName, workspaceName, message, shareUrl, hasPassword, fromName, replyTo, businessId, lang }) {
  if (!to) return false;
  const label = ENTITY_LABEL[entityType] || { ko: '항목', en: 'item' };
  const L = mailLang(lang || await resolveRecipientLang({ email: to, businessId }));
  const subject = L === 'en' ? `${senderName || 'Someone'} shared "${entityTitle}" with you` : `${senderName || ''}님이 "${entityTitle}" ${label.ko}을 공유했습니다`;
  return sendEmail({
    to, subject,
    html: entityShareEmailHtml({ entityType, entityTitle, senderName, workspaceName, message, shareUrl, hasPassword, workspaceContact: contactOf(replyTo), lang: L }),
    fromName, replyTo,
    template: 'entity_share', relatedEntityType: entityType,
  });
}

// ═══════════════════════════════════════════════════════════════
// 3. 서명 요청 (외부 서명자)
// ═══════════════════════════════════════════════════════════════
function signatureRequestEmailHtml({ docTitle, senderName, workspaceName, signerName, message, signUrl, expiresAt, workspaceContact, lang }) {
  const en = mailLang(lang) === 'en';
  const expireStr = expiresAt ? new Date(expiresAt).toLocaleDateString(en ? 'en-US' : 'ko-KR', en ? { year: 'numeric', month: 'short', day: 'numeric' } : undefined) : '';
  const who = `<b>${escapeHtml(senderName || '')}</b>${workspaceName ? ` · ${escapeHtml(workspaceName)}` : ''}`;
  if (en) {
    const bodyEn = `
    <div style="font-size:14px;color:#64748B;margin-bottom:6px;">
      Hi${signerName ? ` ${escapeHtml(signerName)}` : ''}, ${who} has asked you to sign a document.
    </div>
    <div style="font-size:18px;font-weight:700;color:#0F172A;line-height:1.4;">${escapeHtml(docTitle)}</div>
    ${quoteBlock(message)}
    <div style="margin-top:20px;text-align:center;">
      ${ctaButton(signUrl, 'Review and sign')}
    </div>
    <div style="margin-top:18px;padding:12px 14px;background:#FFFBEB;border:1px solid #FDE68A;border-radius:8px;font-size:12px;color:#92400E;line-height:1.6;">
      <b>How signing works</b><br>
      ① Review the document → ② Enter the code we email you → ③ Sign → ④ Confirm
      ${expireStr ? `<br>This request is valid until <b>${expireStr}</b>.` : ''}
    </div>
    ${fallbackLink(signUrl, 'en')}`;
    return emailWrap({ title: `Signature request — ${docTitle}`, body: bodyEn, preheader: `Signature request — "${docTitle}"${expireStr ? ` (due ${expireStr})` : ''}`, footerOptions: { workspaceName, workspaceContact }, lang: 'en' });
  }
  const body = `
    <div style="font-size:14px;color:#64748B;margin-bottom:6px;">
      안녕하세요${signerName ? ` ${escapeHtml(signerName)}님` : ''}, ${who} 님이 서명을 요청했습니다.
    </div>
    <div style="font-size:18px;font-weight:700;color:#0F172A;line-height:1.4;">${escapeHtml(docTitle)}</div>
    ${quoteBlock(message)}
    <div style="margin-top:20px;text-align:center;">
      ${ctaButton(signUrl, '문서 검토 및 서명하기')}
    </div>
    <div style="margin-top:18px;padding:12px 14px;background:#FFFBEB;border:1px solid #FDE68A;border-radius:8px;font-size:12px;color:#92400E;line-height:1.6;">
      <b>서명 절차</b><br>
      ① 문서 검토 → ② 이메일 인증 코드 입력 → ③ 서명 → ④ 동의 확인
      ${expireStr ? `<br>이 요청은 <b>${expireStr}</b>까지 유효합니다.` : ''}
    </div>
    ${fallbackLink(signUrl)}`;
  return emailWrap({ title: `서명 요청 — ${docTitle}`, body, preheader: `서명 요청 — "${docTitle}"${expiresAt ? ` (기한 ${String(expiresAt).slice(0, 10)})` : ''}`, footerOptions: { workspaceName, workspaceContact } });
}

// 돌려주는 값: deliverEmail 결과 { status: 'sent'|'failed'|'skipped', error } (to 없으면 { status:'skipped', error:'no_recipient' }).
//   2026-12-07 감사 E3 — 전엔 참/거짓만 돌려주고 호출부가 .catch(()=>null) 로 삼켜 «실패해도 sent» 였고,
//   메일 기록(email_logs)에 어느 서명 요청·워크스페이스·누가 보냈는지가 비어 있었다 → businessId·relatedEntityId·initiatedBy 를 싣는다.
// 제목 없는 문서의 서버 폴백(«문서»)을 영어 메일에서는 영어로 — 영어 메일에 한글 한 낱말이 끼던 것(Fable 비차단 5)
const docTitleFor = (title, L) => (L === 'en' && (!title || title === '문서') ? 'Document' : title);

// 제목·본문 조립 — 실제 발송과 서명 창 «메일 미리보기»(services/signaturePreview)가 같이 쓴다(2026-12-29)
async function buildSignatureRequestEmail({ to, docTitle, senderName, workspaceName, signerName, message, signUrl, expiresAt, replyTo, businessId, lang }) {
  const L = mailLang(lang || await resolveRecipientLang({ email: to, businessId }));
  const title = docTitleFor(docTitle, L);
  return {
    subject: L === 'en' ? `Please sign: "${title}"` : `서명 요청 — "${title}"`,
    html: signatureRequestEmailHtml({ docTitle: title, senderName, workspaceName, signerName, message, signUrl, expiresAt, workspaceContact: contactOf(replyTo), lang: L }),
  };
}

async function sendSignatureRequestEmail(opts) {
  const { to, fromName, replyTo, businessId, relatedEntityId, initiatedBy } = opts;
  if (!to) return { status: 'skipped', error: 'no_recipient' };
  const { subject, html } = await buildSignatureRequestEmail(opts);
  return deliverEmail({
    to, subject, html, fromName, replyTo,
    template: 'signature_request', relatedEntityType: 'signature',
    businessId: businessId || null, relatedEntityId: relatedEntityId || null, initiatedBy: initiatedBy || null,
  });
}

// ═══════════════════════════════════════════════════════════════
// 4. 서명 OTP (보안 메일 — 매트릭스 무관)
// ═══════════════════════════════════════════════════════════════
function otpEmailHtml({ docTitle, code, lang }) {
  if (mailLang(lang) === 'en') {
    const bodyEn = `
    <div style="font-size:14px;color:#334155;line-height:1.6;text-align:center;">
      Your verification code to sign <b>${escapeHtml(docTitle)}</b>.
    </div>
    <div style="margin:24px 0 12px;text-align:center;">
      <div style="display:inline-block;padding:18px 36px;background:#F0FDFA;border:1px solid #14B8A6;border-radius:12px;font-size:32px;font-weight:800;letter-spacing:8px;color:#0F766E;font-family:ui-monospace,monospace;">${escapeHtml(code)}</div>
    </div>
    <div style="margin-top:8px;font-size:12px;color:#64748B;line-height:1.6;text-align:center;">
      The code is valid for <b>5 minutes</b>.<br>
      If you didn't request it, you can ignore this email.
    </div>`;
    return emailWrap({ title: `${PLATFORM.brand} signing code`, body: bodyEn, lang: 'en' });
  }
  const body = `
    <div style="font-size:14px;color:#334155;line-height:1.6;text-align:center;">
      <b>${escapeHtml(docTitle)}</b> 서명 본인 확인 인증 코드입니다.
    </div>
    <div style="margin:24px 0 12px;text-align:center;">
      <div style="display:inline-block;padding:18px 36px;background:#F0FDFA;border:1px solid #14B8A6;border-radius:12px;font-size:32px;font-weight:800;letter-spacing:8px;color:#0F766E;font-family:ui-monospace,monospace;">${escapeHtml(code)}</div>
    </div>
    <div style="margin-top:8px;font-size:12px;color:#64748B;line-height:1.6;text-align:center;">
      인증 코드는 <b>5분간</b> 유효합니다.<br>
      본인이 요청하지 않은 경우 이 메일을 무시해 주세요.
    </div>`;
  return emailWrap({ title: `${PLATFORM.brand} 서명 인증`, body });
}

async function sendSignatureOtpEmail({ to, docTitle, code, fromName, replyTo, businessId, lang }) {
  if (!to) return false;
  const L = mailLang(lang || await resolveRecipientLang({ email: to, businessId }));
  docTitle = docTitleFor(docTitle, L);
  const subject = L === 'en' ? 'Your signing code' : '서명 인증 코드';   // ★ 제목에 코드를 넣지 않는다 — email_logs·발송 경고·폰 알림에 남는다
  // 보낸 사람 = 서명을 요청한 워크스페이스 — 요청은 «워프로랩», 코드는 «PlanQ» 로 오면 피싱처럼 보인다(Fable 2026-10-22).
  return sendEmail({
    to, subject, html: otpEmailHtml({ docTitle, code, lang: L }),
    fromName, replyTo,
    template: 'signature_otp', relatedEntityType: 'signature',
  });
}

// ═══════════════════════════════════════════════════════════════
// 4-B. 게스트 답글 알림 (#259 A안) — 무로그인 링크로 들어온 사람
//   ★ 두 통의 성격이 다르다.
//     ① 확인 코드: **주소 주인이 신청했는지 아직 모른다.** 남의 주소를 적었을 수 있으므로
//        워크스페이스 이름·대화 제목까지도 넣지 않는다. 코드 한 개뿐이다.
//     ② 답글 알림: 주소는 확인됐지만 **메일함은 남이 볼 수 있고 전달도 된다.**
//        보낸 사람 이름도 본문도 싣지 않는다 — "새 답글이 있다" 와 여는 버튼뿐.
// ═══════════════════════════════════════════════════════════════
// ★ 게스트는 로그인 사용자가 아니라 **언어 설정이 없다.** 신청한 화면의 언어를 행에 적어 두고
//   (guest_links.locale) 그 언어로 보낸다. 기존 템플릿은 전부 한국어 하드코딩이라
//   여기서 처음으로 두 벌을 갖는다 — 링크는 카톡·메일로 국경을 넘어 다닌다.
const GUEST_MAIL_TEXT = {
  ko: {
    otpSubject: 'PlanQ 확인 코드',
    otpTitle: `${PLATFORM.brand} 확인 코드`,
    otpLead: '답글 알림 신청 확인 코드입니다.',
    otpTtl: (m) => `코드는 <b>${m}분간</b> 유효합니다.`,
    otpIgnore: '본인이 신청하지 않았다면 이 메일을 무시해 주세요. 무시하면 아무 알림도 가지 않습니다.',
    otpPre: '답글 알림 신청 확인 코드',
    replySubject: '새 답글이 도착했습니다',
    replyTitle: '새 답글',
    replyLead: (who) => `${who} 에서 새 답글이 도착했습니다.`,
    replyWhyNoBody: '내용은 보안을 위해 메일에 담지 않았습니다. 아래 버튼으로 대화를 열어 확인해 주세요.',
    replyCta: '대화 열기',
    replyUnsub: '알림 그만 받기',
    replyPre: '새 답글이 도착했습니다',
  },
  en: {
    otpSubject: 'Your PlanQ verification code',
    otpTitle: `${PLATFORM.brand} verification code`,
    otpLead: 'Here is your code to turn on reply alerts.',
    otpTtl: (m) => `This code is valid for <b>${m} minutes</b>.`,
    otpIgnore: "If you didn't request this, please ignore this email. Nothing will be sent to you.",
    otpPre: 'Verification code for reply alerts',
    replySubject: 'You have a new reply',
    replyTitle: 'New reply',
    replyLead: (who) => `There's a new reply from ${who}.`,
    replyWhyNoBody: 'For your privacy the message itself is not included. Open the conversation to read it.',
    replyCta: 'Open conversation',
    replyUnsub: 'Stop these emails',
    replyPre: 'You have a new reply',
  },
};
const guestText = (locale) => GUEST_MAIL_TEXT[String(locale || 'ko').slice(0, 2)] || GUEST_MAIL_TEXT.ko;

function guestVerifyCodeEmailHtml({ code, ttlMinutes, locale }) {
  const T = guestText(locale);
  const body = `
    <div style="font-size:14px;color:#334155;line-height:1.6;text-align:center;">
      ${T.otpLead}
    </div>
    <div style="margin:24px 0 12px;text-align:center;">
      <div style="display:inline-block;padding:18px 36px;background:#F0FDFA;border:1px solid #14B8A6;border-radius:12px;font-size:32px;font-weight:800;letter-spacing:8px;color:#0F766E;font-family:ui-monospace,monospace;">${escapeHtml(code)}</div>
    </div>
    <div style="margin-top:8px;font-size:12px;color:#64748B;line-height:1.6;text-align:center;">
      ${T.otpTtl(Number(ttlMinutes))}<br>
      ${T.otpIgnore}
    </div>`;
  // ★ preheader 도 고정 문구다 — 미리보기에 대화 정보가 실리면 여기서 막은 것이 그대로 샌다.
  return emailWrap({ title: T.otpTitle, body, preheader: T.otpPre, lang: locale });
}

async function sendGuestVerifyCodeEmail({ to, code, ttlMinutes = 10, businessId, locale }) {
  if (!to || !code) return false;
  const T = guestText(locale);
  return sendEmail({
    to,
    subject: T.otpSubject,
    html: guestVerifyCodeEmailHtml({ code, ttlMinutes, locale }),
    template: 'guest_verify_otp',
    // ★ businessId 는 EmailLog 귀속용이다. 메일 본문에는 워크스페이스가 나오지 않는다.
    businessId: businessId || null,
  });
}

function guestReplyNotifyEmailHtml({ workspaceName, openUrl, unsubscribeUrl, locale }) {
  const T = guestText(locale);
  const who = workspaceName ? escapeHtml(workspaceName) : PLATFORM.brand;
  const body = `
    <div style="font-size:15px;color:#0F172A;line-height:1.6;font-weight:600;">
      ${T.replyLead(who)}
    </div>
    <div style="margin-top:8px;font-size:13px;color:#64748B;line-height:1.6;">
      ${T.replyWhyNoBody}
    </div>
    <div style="margin-top:20px;text-align:center;">
      ${ctaButton(openUrl, T.replyCta)}
    </div>
    ${fallbackLink(openUrl, locale)}
    <div style="margin-top:18px;font-size:11px;color:#94A3B8;line-height:1.6;text-align:center;">
      <a href="${unsubscribeUrl}" target="_blank" style="color:#94A3B8;">${escapeHtml(T.replyUnsub)}</a>
    </div>`;
  // ★ 수신거부 주소는 **화면으로 데려가는 링크**다. 메일 스캐너가 링크를 미리 여는 일이 있어
  //   GET 한 번으로 알림이 꺼지면 안 된다 — 끄는 것은 그 화면의 버튼(POST)이 한다.
  return emailWrap({
    title: T.replyTitle, body,
    preheader: T.replyPre,
    footerOptions: { workspaceName }, lang: locale,
  });
}

async function sendGuestReplyNotifyEmail({ to, workspaceName, openUrl, unsubscribeUrl, businessId, conversationId, locale, fromName, replyTo }) {
  if (!to || !openUrl) return false;
  const T = guestText(locale);
  return sendEmail({
    to,
    subject: T.replySubject,
    fromName, replyTo,
    html: guestReplyNotifyEmailHtml({ workspaceName, openUrl, unsubscribeUrl, locale }),
    template: 'guest_reply_notify',
    businessId: businessId || null,
    relatedEntityType: 'conversation',
    relatedEntityId: conversationId || null,
  });
}

// ── 고객 링크 보내기 (2026-11-19, Irene «고객에게 링크보내기 누르면 이메일로 보내줘야지») ─────────────
//   받는 사람은 서버가 대화방의 고객에서 정한다(services/guestLinkMail). 대화 내용은 싣지 않는다 — 이름·워크스페이스·여는 버튼뿐.
const GUEST_LINK_MAIL_TEXT = {
  ko: {
    subject: (ws, project) => (project
      ? `${ws ? `${ws} — ` : ''}프로젝트 진행 상황을 보실 수 있는 링크입니다`
      : `${ws ? `${ws} — ` : ''}대화 링크를 보내 드립니다`),
    hello: (name) => `안녕하세요${name ? ` ${name}님` : ''},`,
    lead: (ws, project) => (project
      ? `<b>${ws}</b> 에서 로그인 없이 프로젝트 진행 상황·업무를 보고 문의하실 수 있는 링크를 보냈습니다.`
      : `<b>${ws}</b> 에서 로그인 없이 대화를 보고 바로 답하실 수 있는 링크를 보냈습니다.`),
    cta: (project) => (project ? '프로젝트 열기' : '대화 열기'),
    note: '이 링크는 받는 분만 쓰도록 보내 드린 것입니다. 다른 분께 전달하지 말아 주세요.',
    pre: (ws) => `${ws} 에서 보낸 링크`,
  },
  en: {
    subject: (ws, project) => (project
      ? `${ws ? `${ws} — ` : ''}A link to follow your project`
      : `${ws ? `${ws} — ` : ''}A link to our conversation`),
    hello: (name) => `Hello${name ? ` ${name}` : ''},`,
    lead: (ws, project) => (project
      ? `<b>${ws}</b> sent you a link to follow the project and its tasks and send questions — no sign-in needed.`
      : `<b>${ws}</b> sent you a link to read and reply to the conversation — no sign-in needed.`),
    cta: (project) => (project ? 'Open project' : 'Open conversation'),
    note: 'This link was sent for you. Please do not forward it to others.',
    pre: (ws) => `A link from ${ws}`,
  },
};
const guestLinkText = (locale) => GUEST_LINK_MAIL_TEXT[String(locale || 'ko').slice(0, 2)] || GUEST_LINK_MAIL_TEXT.ko;

function guestLinkEmailHtml({ recipientName, workspaceName, openUrl, scope, locale }) {
  const T = guestLinkText(locale);
  const project = scope === 'project';
  const ws = escapeHtml(workspaceName || PLATFORM.brand);
  const body = `
    <div style="font-size:14px;color:#64748B;margin-bottom:8px;">${T.hello(escapeHtml(recipientName || ''))}</div>
    <div style="font-size:15px;line-height:1.7;color:#0F172A;">${T.lead(ws, project)}</div>
    <div style="margin-top:20px;text-align:center;">
      ${ctaButton(openUrl, T.cta(project))}
    </div>
    <div style="margin-top:18px;font-size:12px;color:#94A3B8;line-height:1.6;">${escapeHtml(T.note)}</div>
    ${fallbackLink(openUrl, locale)}`;
  return emailWrap({ title: T.cta(project), body, preheader: T.pre(workspaceName || PLATFORM.brand), footerOptions: { workspaceName }, lang: locale });
}

async function sendGuestLinkEmail({ to, recipientName, workspaceName, fromName, replyTo, openUrl, scope, businessId, conversationId, initiatedBy, locale }) {
  if (!to || !openUrl) return false;
  const T = guestLinkText(locale);
  return sendEmail({
    to,
    subject: T.subject(workspaceName || '', scope === 'project'),
    fromName, replyTo,
    html: guestLinkEmailHtml({ recipientName, workspaceName, openUrl, scope, locale }),
    template: 'guest_link_send',
    businessId: businessId || null,
    relatedEntityType: 'conversation',
    relatedEntityId: conversationId || null,
    initiatedBy: initiatedBy || null,
  });
}

// ── 상담 예약 (고객 창구 P2, docs/CLIENT_ENTRY_DESIGN.md §4.5·§4.6) ─────────────
//   받는 사람은 **이메일을 확인한 방문자**(개인 링크의 contact_email)뿐이다 — 부르는 쪽(services/booking.js)이 고른다.
//   ★ 메모(방문자가 적은 글)는 싣지 않는다 — 메일은 전달·전송 중 노출될 수 있고, 본인이 이미 안다.
//   ★ 확정 메일에만 .ics 가 붙는다 — 고객 캘린더에 들어가야 예약이 끝난다(§4.5). 그 외 상태는
//     캘린더에 넣을 것이 없다(아직 안 정해졌거나 없어졌다).
const BOOKING_MAIL_TEXT = {
  ko: {
    subject: {
      requested: () => `상담 신청을 받았습니다`,
      confirmed: () => `상담이 확정되었습니다`,
      proposed: () => `상담 시간 변경을 제안했습니다`,
      declined: () => `상담 신청이 성사되지 않았습니다`,
      canceled: () => `상담이 취소되었습니다`,
    },
    lead: {
      requested: '상담 신청을 받았습니다. 담당자가 확인하면 다시 알려 드립니다.',
      confirmed: '상담이 확정되었습니다. 첨부한 일정 파일을 열면 캘린더에 추가됩니다.',
      proposed: '담당자가 다른 시간을 제안했습니다. 아래 버튼에서 수락하거나 다른 시간을 고를 수 있습니다.',
      declined: '이번 신청은 진행하기 어렵다는 답을 받았습니다. 다른 시간으로 다시 신청하거나 문의를 남겨 주세요.',
      canceled: '상담이 취소되었습니다.',
    },
    when: '일시',
    meeting: '화상 회의',
    cta: '내 문의 열기',
    pre: '상담 예약 안내',
  },
  en: {
    subject: {
      requested: () => `We received your consultation request`,
      confirmed: () => `Your consultation is confirmed`,
      proposed: () => `A new time was proposed for your consultation`,
      declined: () => `Your consultation request could not be accepted`,
      canceled: () => `Your consultation was canceled`,
    },
    lead: {
      requested: "We received your request. We'll let you know once it's reviewed.",
      confirmed: 'Your consultation is confirmed. Open the attached calendar file to add it to your calendar.',
      proposed: 'A different time was proposed. You can accept it or pick another time from the button below.',
      declined: "This request couldn't be accepted. You can request another time or leave a message.",
      canceled: 'Your consultation was canceled.',
    },
    when: 'When',
    meeting: 'Video call',
    cta: 'Open my requests',
    pre: 'Consultation booking update',
  },
};
const bookingText = (locale) => BOOKING_MAIL_TEXT[String(locale || 'ko').slice(0, 2)] || BOOKING_MAIL_TEXT.ko;

/**
 * @param {{ to, kind: 'requested'|'confirmed'|'proposed'|'declined'|'canceled', workspaceName, whenText,
 *           meetingUrl?, openUrl, ics?, businessId, eventId, locale }} p
 */
async function sendGuestBookingEmail(p) {
  if (!p || !p.to || !p.openUrl || !BOOKING_MAIL_TEXT.ko.lead[p.kind]) return false;
  const T = bookingText(p.locale);
  // 화상 회의 주소는 https 만 싣는다 — 메일 본문에 임의 스킴을 그리지 않는다.
  let meet = null;
  try { if (p.meetingUrl && new URL(p.meetingUrl).protocol === 'https:') meet = p.meetingUrl; } catch { meet = null; }
  const body = `
    <div style="font-size:15px;color:#0F172A;line-height:1.6;font-weight:600;">${escapeHtml(T.lead[p.kind])}</div>
    ${p.whenText ? `<div style="margin-top:14px;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:10px;padding:12px 14px;font-size:13px;color:#334155;line-height:1.7;">
      <b>${escapeHtml(T.when)}</b> · ${escapeHtml(p.whenText)}
      ${meet ? `<br><b>${escapeHtml(T.meeting)}</b> · <a href="${escapeHtml(meet)}" target="_blank" style="color:#0F766E;">${escapeHtml(meet)}</a>` : ''}
    </div>` : ''}
    <div style="margin-top:20px;text-align:center;">${ctaButton(p.openUrl, T.cta)}</div>
    ${fallbackLink(p.openUrl, p.locale)}`;
  const attachments = p.ics && p.kind === 'confirmed'
    ? [{ filename: 'invite.ics', content: p.ics, contentType: 'text/calendar; charset=utf-8; method=PUBLISH' }]
    : undefined;
  return sendEmail({
    to: p.to,
    subject: T.subject[p.kind](),
    html: emailWrap({ title: T.subject[p.kind](), body, preheader: T.pre, footerOptions: { workspaceName: p.workspaceName, workspaceContact: contactOf(p.replyTo) }, lang: p.locale }),
    fromName: p.fromName, replyTo: p.replyTo,
    attachments,
    template: `guest_booking_${p.kind}`,
    businessId: p.businessId || null,
    relatedEntityType: 'calendar_event',
    relatedEntityId: p.eventId || null,
  });
}

// ═══════════════════════════════════════════════════════════════
// 일정 초대·변경·취소 — 고객 참석자에게 (2026-12-14 Irene «초대자에게 바로 내용이랑 화상링크 가야» · docs/CALENDAR_INVITE_DESIGN.md)
//   부르는 곳은 services/eventClientInvite 하나다(받는 주소 = 확인창에 보인 주소). 일정 설명·다른 참석자 명단은 싣지 않는다
//   (내부 메모일 수 있다). 화상 주소는 https 만.
// ═══════════════════════════════════════════════════════════════
const EVENT_INVITE_TEXT = {
  ko: {
    subject: { invite: (ws, t) => `[${ws}] 일정 초대: ${t}`, change: (ws, t) => `[${ws}] 일정 변경: ${t}`, cancel: (ws, t) => `[${ws}] 일정 취소: ${t}` },
    lead: { invite: (ws) => `${ws}에서 일정에 초대했습니다.`, change: (ws) => `${ws}에서 일정이 바뀌었습니다.`, cancel: (ws) => `${ws}에서 아래 일정을 취소했습니다.` },
    when: '일시', place: '장소', meeting: '화상 회의', message: '메시지', join: '화상 회의 참여',
    ics: '첨부된 일정 파일(.ics)을 열면 내 캘린더에 넣을 수 있습니다.',
    pre: '일정 안내',
  },
  en: {
    subject: { invite: (ws, t) => `[${ws}] Invitation: ${t}`, change: (ws, t) => `[${ws}] Updated: ${t}`, cancel: (ws, t) => `[${ws}] Canceled: ${t}` },
    lead: { invite: (ws) => `${ws} invited you to an event.`, change: (ws) => `${ws} updated an event.`, cancel: (ws) => `${ws} canceled the event below.` },
    when: 'When', place: 'Where', meeting: 'Video call', message: 'Message', join: 'Join video call',
    ics: 'Open the attached calendar file (.ics) to add it to your calendar.',
    pre: 'Event details',
  },
};
/**
 * @param {{ to, kind:'invite'|'change'|'cancel', title, whenText, placeText?, meetingUrl?, message?, ics?, workspaceName,
 *           fromName?, replyTo?, businessId, eventId, locale }} p
 * @returns {Promise<{status:string, error?:string}>}
 */
async function sendEventInviteEmail(p) {
  if (!p || !p.to || !p.title || !EVENT_INVITE_TEXT.ko.lead[p.kind]) return { status: 'skipped', error: 'missing' };
  const T = EVENT_INVITE_TEXT[p.locale === 'en' ? 'en' : 'ko'];
  const ws = String(p.workspaceName || 'PlanQ').slice(0, 100);
  const title = String(p.title).slice(0, 200);
  let meet = null;
  try { if (p.meetingUrl && new URL(p.meetingUrl).protocol === 'https:') meet = p.meetingUrl; } catch { meet = null; }
  const row = (k, v) => (v ? `<b>${escapeHtml(k)}</b> · ${v}<br>` : '');
  const body = `
    <div style="font-size:15px;color:#0F172A;line-height:1.6;font-weight:600;">${escapeHtml(T.lead[p.kind](ws))}</div>
    <div style="margin-top:14px;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:10px;padding:12px 14px;font-size:13px;color:#334155;line-height:1.7;">
      <div style="font-size:15px;font-weight:700;color:#0F172A;margin-bottom:6px;${p.kind === 'cancel' ? 'text-decoration:line-through;' : ''}">${escapeHtml(title)}</div>
      ${row(T.when, p.whenText ? escapeHtml(p.whenText) : '')}
      ${row(T.place, p.placeText ? escapeHtml(String(p.placeText).slice(0, 200)) : '')}
      ${p.kind !== 'cancel' && meet ? row(T.meeting, `<a href="${escapeHtml(meet)}" target="_blank" style="color:#0F766E;">${escapeHtml(meet)}</a>`) : ''}
    </div>
    ${p.message ? `<div style="margin-top:12px;font-size:13px;color:#334155;line-height:1.6;white-space:pre-wrap;"><b>${escapeHtml(T.message)}</b><br>${escapeHtml(String(p.message).slice(0, 300))}</div>` : ''}
    ${p.kind !== 'cancel' && meet ? `<div style="margin-top:20px;text-align:center;">${ctaButton(meet, T.join)}</div>` : ''}
    ${p.ics ? `<div style="margin-top:14px;font-size:12px;color:#64748B;line-height:1.6;">${escapeHtml(T.ics)}</div>` : ''}`;
  const subject = T.subject[p.kind](ws, title);
  const method = p.kind === 'cancel' ? 'CANCEL' : 'PUBLISH';
  const attachments = p.ics ? [{ filename: 'invite.ics', content: p.ics, contentType: `text/calendar; charset=utf-8; method=${method}` }] : undefined;
  return deliverEmail({
    to: p.to, subject,
    html: emailWrap({ title: subject, body, preheader: T.pre, footerOptions: { workspaceName: p.workspaceName, workspaceContact: contactOf(p.replyTo) }, lang: p.locale }),
    fromName: p.fromName, replyTo: p.replyTo, attachments,
    template: `event_${p.kind}`,
    businessId: p.businessId || null,
    relatedEntityType: 'calendar_event',
    relatedEntityId: p.eventId || null,
  });
}

// ═══════════════════════════════════════════════════════════════
// 공개 페이지·창구 문의 접수 확인 (2026-11-20 · docs/WORKSPACE_PUBLIC_PAGE_DESIGN.md §5.5 · Irene 결정 ② 가)
//   ★ **고정 문구뿐이다** — 문의자가 쓴 이름·글은 한 글자도 싣지 않는다(남의 주소를 넣어 우리 서버로 임의 글을
//     보내는 통로가 되지 않게). 워크스페이스 이름은 우리가 가진 값이다. 같은 주소 하루 1통은 부르는 쪽
//     (services/workspaceInquiry.js)이 EmailLog 로 판정한다.
// ═══════════════════════════════════════════════════════════════
const INQUIRY_ACK_TEXT = {
  ko: {
    subject: (ws) => `${ws}에 문의가 접수되었습니다`,
    lead: (ws) => `${ws}에 보내 주신 문의가 접수되었습니다.`,
    body: '담당자가 확인한 뒤 이 이메일 주소로 답변드립니다.',
    entry: '채팅으로 이어서 묻거나 상담을 예약하려면 아래 창구를 열어 주세요.',
    cta: '창구 열기',
    note: '이 메일은 문의 접수 시 자동으로 보내지는 안내입니다. 문의하신 적이 없다면 무시하셔도 됩니다.',
  },
  en: {
    subject: (ws) => `Your inquiry to ${ws} has been received`,
    lead: (ws) => `Your inquiry to ${ws} has been received.`,
    body: 'They will review it and reply to this email address.',
    entry: 'To continue by chat or book a consultation, open their page below.',
    cta: 'Open page',
    note: 'This is an automated message sent when an inquiry is submitted. If you did not send one, you can ignore it.',
  },
};
async function sendWorkspaceInquiryAckEmail(p) {
  if (!p || !p.to || !p.workspaceName) return { status: 'skipped', error: 'missing' };
  const T = INQUIRY_ACK_TEXT[p.locale === 'en' ? 'en' : 'ko'];
  const ws = String(p.workspaceName).slice(0, 100);
  let entryUrl = null;
  try { if (p.entryUrl && new URL(p.entryUrl).protocol === 'https:') entryUrl = p.entryUrl; } catch { entryUrl = null; }
  const body = `
    <div style="font-size:15px;color:#0F172A;line-height:1.6;font-weight:600;">${escapeHtml(T.lead(ws))}</div>
    <div style="margin-top:8px;font-size:14px;color:#334155;line-height:1.6;">${escapeHtml(T.body)}</div>
    ${entryUrl ? `<div style="margin-top:14px;font-size:13px;color:#475569;line-height:1.6;">${escapeHtml(T.entry)}</div>
    <div style="margin-top:16px;text-align:center;">${ctaButton(entryUrl, T.cta)}</div>
    ${fallbackLink(entryUrl, p.locale)}` : ''}
    <div style="margin-top:18px;font-size:12px;color:#94A3B8;line-height:1.6;">${escapeHtml(T.note)}</div>`;
  return deliverEmail({
    to: p.to,
    subject: T.subject(ws),
    html: emailWrap({ title: T.subject(ws), body, preheader: T.body, footerOptions: { workspaceName: ws, workspaceContact: contactOf(p.replyTo) }, lang: p.locale }),
    fromName: p.fromName, replyTo: p.replyTo,
    template: 'workspace_inquiry_ack',
    businessId: p.businessId || null,
    relatedEntityType: 'workspace_inquiry',
    relatedEntityId: p.inquiryId || null,
  });
}

// ═══════════════════════════════════════════════════════════════
// 설문 요청 (survey v2 — docs/SURVEY_V2_DESIGN.md §5.1) — 받는 사람마다 개인 링크(응답 1회)
// ═══════════════════════════════════════════════════════════════
function surveyInviteEmailHtml({ surveyTitle, workspaceName, recipientName, message, respondUrl, closesAt, workspaceContact, lang }) {
  const closesStr = closesAt ? new Date(closesAt).toISOString().slice(0, 10) : '';
  if (mailLang(lang) === 'en') {
    const bodyEn = `
    <div style="font-size:14px;color:#64748B;margin-bottom:6px;">
      ${recipientName ? `Hi <b>${escapeHtml(recipientName)}</b>, ` : ''}${workspaceName ? `${escapeHtml(workspaceName)} would` : 'We would'} love your answers to a short survey.
    </div>
    <div style="font-size:18px;font-weight:700;color:#0F172A;line-height:1.4;margin-top:8px;">${escapeHtml(surveyTitle)}</div>
    ${closesStr ? `<div style="font-size:12px;color:#92400E;margin-top:6px;font-weight:500;">Closes ${closesStr}</div>` : ''}
    ${quoteBlock(message)}
    <div style="margin-top:20px;text-align:center;">
      ${ctaButton(respondUrl, 'Answer the survey')}
    </div>
    <div style="margin-top:12px;font-size:12px;color:#64748B;line-height:1.6;text-align:center;">No sign-in needed — you can answer once. This link is just for you.</div>
    ${fallbackLink(respondUrl, 'en')}`;
    return emailWrap({ title: `Survey — ${surveyTitle}`, body: bodyEn, preheader: `${workspaceName || ''} survey — "${surveyTitle}"${closesStr ? ` (closes ${closesStr})` : ''}`, footerOptions: { workspaceName, workspaceContact }, lang: 'en' });
  }
  const body = `
    <div style="font-size:14px;color:#64748B;margin-bottom:6px;">
      ${recipientName ? `<b>${escapeHtml(recipientName)}</b>님, ` : ''}${workspaceName ? `${escapeHtml(workspaceName)}에서 ` : ''}설문 응답을 부탁드립니다.
    </div>
    <div style="font-size:18px;font-weight:700;color:#0F172A;line-height:1.4;margin-top:8px;">${escapeHtml(surveyTitle)}</div>
    ${closesStr ? `<div style="font-size:12px;color:#92400E;margin-top:6px;font-weight:500;">응답 마감 ${closesStr}</div>` : ''}
    ${quoteBlock(message)}
    <div style="margin-top:20px;text-align:center;">
      ${ctaButton(respondUrl, '설문 응답하기')}
    </div>
    <div style="margin-top:12px;font-size:12px;color:#64748B;line-height:1.6;text-align:center;">로그인 없이 한 번 응답할 수 있습니다. 이 링크는 받으신 분 전용입니다.</div>
    ${fallbackLink(respondUrl)}`;
  return emailWrap({ title: `설문 — ${surveyTitle}`, body, preheader: `${workspaceName || ''} 설문 — "${surveyTitle}"${closesStr ? ` (마감 ${closesStr})` : ''}`, footerOptions: { workspaceName, workspaceContact } });
}

async function sendSurveyInviteEmail({ to, subject: subjectOverride, surveyTitle, workspaceName, recipientName, message, respondUrl, closesAt, fromName, replyTo, businessId, recipientId, initiatedBy, lang }) {
  if (!to) return false;
  const L = mailLang(lang || await resolveRecipientLang({ email: to, businessId }));
  const subject = subjectOverride || (L === 'en' ? `Survey — ${surveyTitle}` : `설문 — ${surveyTitle}`);
  return sendEmail({
    to, subject,
    html: surveyInviteEmailHtml({ surveyTitle, workspaceName, recipientName, message, respondUrl, closesAt, workspaceContact: contactOf(replyTo), lang: L }),
    fromName, replyTo,
    template: 'survey_invite', relatedEntityType: 'survey_recipient', relatedEntityId: recipientId || null,
    businessId, initiatedBy,
  });
}

// ═══════════════════════════════════════════════════════════════
// 5. 청구서 발송 (외부 client)
// ═══════════════════════════════════════════════════════════════
// ★ 2026-12-08 — 청구서·결제 안내·증빙 메일 영어판. lang = 받는 사람 언어(services/invoiceLang.invoiceLangOf — PDF 와 같은 판정).
//   한국어 문구는 종전 그대로. 세금계산서·현금영수증은 한국 증빙이라 영어판도 «Korean tax invoice» 처럼 이름을 밝힌다.
const INVOICE_MAIL_TEXT = {
  ko: {
    sentBy: (sender, ws) => `<b>${sender}</b>${ws ? ` · ${ws}` : ''} 님이 청구서를 보냈습니다.`,
    total: '총액',
    amountDue: '결제할 금액',
    due: (d) => `결제 기한 ${d}`,
    dueOver: (d, n) => `결제 기한 ${d} · ${n}일 경과`,
    payer: (code) => `입금자명(보내는 분 표시)에 <b style="font-family:ui-monospace,monospace;">${code}</b> 를 적어 주시면 확인이 빠릅니다.<br><span style="font-size:12px;color:#64748B;">은행에 따라 글자 수가 제한되어 짧게 만들었습니다. 번호만 그대로면 이름은 보내는 분 이름으로 바꿔 써도 됩니다.</span>`,
    willTax: '입금이 확인되면 세금계산서를 발행해 드립니다.',
    ctaInvoice: '청구서 보기 · 입금 안내',
    invTitle: (t) => `청구서 — ${t}`,
    invPre: (no, amt, d) => `청구서 ${no} — ${amt}${d ? `, 결제 기한 ${d}` : ''}`,
    invSubject: (no, t) => `청구서 — ${no} ${t}`,
    remOverdue: '결제 기한이 지났습니다',
    remHead: '결제 안내드립니다',
    remIntro: (ws) => `${ws ? ws + ' 님이 ' : ''}아래 청구서의 결제를 안내드립니다.`,
    ctaPay: '청구서 보기 · 입금하기',
    remTitle: (t) => `결제 안내 — ${t}`,
    remPre: (no, amt, n, d) => `청구서 ${no} — ${amt}${n > 0 ? `, ${n}일 연체` : d ? `, 결제 기한 ${d}` : ''}`,
    remSubject: (over, no, t) => `${over ? '결제 기한 안내' : '결제 안내'} — ${no} ${t}`,
    rcptHead: (cash) => `${cash ? '현금영수증' : '세금계산서'}가 발행되었습니다`,
    rcptIntro: (cash, ws) => `요청하신 ${cash ? '현금영수증을' : '세금계산서를'} ${ws ? ws + '에서 ' : ''}발행했습니다. 등록하신 정보로 발행 완료되었습니다.`,
    rcptNo: (cash) => `${cash ? '현금영수증' : '세금계산서'} ${cash ? '승인번호' : '발행번호'}`,
    issued: (d) => `발행일 ${d}`,
    ctaReceipt: '청구서·증빙 확인',
    rcptTitle: (cash, t) => `${cash ? '현금영수증' : '세금계산서'} 발행 완료 — ${t}`,
    rcptPre: (cash, no, rno) => `${cash ? '현금영수증' : '세금계산서'} 발행 — ${no}${rno ? ` (승인번호 ${rno})` : ''}`,
    rcptSubject: (cash, no, t) => `${cash ? '현금영수증' : '세금계산서'} 발행 완료 — ${no} ${t}`,
    corrHead: (cash, cancel) => (cash ? '현금영수증이 취소되었습니다' : (cancel ? '세금계산서가 취소(수정)되었습니다' : '수정세금계산서가 발행되었습니다')),
    corrIntro: (ws) => `${ws ? ws + '에서 ' : ''}거래 변경에 따라 증빙을 정정했습니다.`,
    corrNo: (cash) => (cash ? '취소 승인번호' : '수정세금계산서 발행번호'),
    written: (d) => `작성일 ${d}`,
    corrTitle: (t) => `증빙 정정 — ${t}`,
    corrPre: (no, cno) => `증빙 정정 — ${no}${cno ? ` (${cno})` : ''}`,
    corrSubject: (cash, no, t) => `${cash ? '현금영수증 취소' : '증빙 정정(수정세금계산서)'} — ${no} ${t}`,
  },
  en: {
    sentBy: (sender, ws) => `<b>${sender}</b>${ws ? ` · ${ws}` : ''} sent you an invoice.`,
    total: 'Total',
    amountDue: 'Amount due',
    due: (d) => `Due ${d}`,
    dueOver: (d, n) => `Due ${d} · ${n} day${n === 1 ? '' : 's'} overdue`,
    payer: (code) => `Please put <b style="font-family:ui-monospace,monospace;">${code}</b> in the transfer reference (sender name) so the payment can be matched quickly.<br><span style="font-size:12px;color:#64748B;">It is kept short because some banks limit the length. Keep the number; the name part can be your own.</span>`,
    willTax: 'A Korean tax invoice will be issued once your payment is confirmed.',
    ctaInvoice: 'View invoice · How to pay',
    invTitle: (t) => `Invoice — ${t}`,
    invPre: (no, amt, d) => `Invoice ${no} — ${amt}${d ? `, due ${d}` : ''}`,
    invSubject: (no, t) => `Invoice — ${no} ${t}`,
    remOverdue: 'Your payment is overdue',
    remHead: 'Payment reminder',
    remIntro: (ws) => `${ws ? ws + ' is sending you' : 'Here is'} a payment reminder for the invoice below.`,
    ctaPay: 'View invoice · Pay',
    remTitle: (t) => `Payment reminder — ${t}`,
    remPre: (no, amt, n, d) => `Invoice ${no} — ${amt}${n > 0 ? `, ${n} day${n === 1 ? '' : 's'} overdue` : d ? `, due ${d}` : ''}`,
    remSubject: (over, no, t) => `${over ? 'Payment overdue' : 'Payment reminder'} — ${no} ${t}`,
    rcptHead: (cash) => `Your ${cash ? 'Korean cash receipt' : 'Korean tax invoice'} has been issued`,
    rcptIntro: (cash, ws) => `${ws ? ws + ' has' : 'We have'} issued the ${cash ? 'cash receipt' : 'tax invoice'} you requested, using the details you registered.`,
    rcptNo: (cash) => (cash ? 'Cash receipt approval no.' : 'Tax invoice no.'),
    issued: (d) => `Issued ${d}`,
    ctaReceipt: 'View invoice · receipt',
    rcptTitle: (cash, t) => `${cash ? 'Cash receipt' : 'Tax invoice'} issued — ${t}`,
    rcptPre: (cash, no, rno) => `${cash ? 'Cash receipt' : 'Tax invoice'} issued — ${no}${rno ? ` (no. ${rno})` : ''}`,
    rcptSubject: (cash, no, t) => `${cash ? 'Cash receipt' : 'Tax invoice'} issued — ${no} ${t}`,
    corrHead: (cash, cancel) => (cash ? 'Your cash receipt has been cancelled' : (cancel ? 'Your tax invoice has been cancelled (amended)' : 'An amended tax invoice has been issued')),
    corrIntro: (ws) => `${ws ? ws + ' has' : 'We have'} corrected the receipt because the transaction changed.`,
    corrNo: (cash) => (cash ? 'Cancellation approval no.' : 'Amended tax invoice no.'),
    written: (d) => `Dated ${d}`,
    corrTitle: (t) => `Receipt corrected — ${t}`,
    corrPre: (no, cno) => `Receipt corrected — ${no}${cno ? ` (${cno})` : ''}`,
    corrSubject: (cash, no, t) => `${cash ? 'Cash receipt cancelled' : 'Receipt corrected (amended tax invoice)'} — ${no} ${t}`,
  },
};
function invoiceTotalStr(total, currency, L) { return require('./money').formatMoney(Number(total) || 0, currency || 'KRW', L); }

function invoiceEmailHtml({ invoiceNumber, title, total, currency, dueDate, senderName, workspaceName, workspaceContact, message, shareUrl, payerCode, willIssueTax, lang }) {
  const L = mailLang(lang); const T = INVOICE_MAIL_TEXT[L];
  const totalStr = invoiceTotalStr(total, currency, L);
  const dueStr = dueDate ? String(dueDate).slice(0, 10) : '';
  const body = `
    <div style="font-size:14px;color:#64748B;margin-bottom:6px;">
      ${T.sentBy(escapeHtml(senderName || ''), workspaceName ? escapeHtml(workspaceName) : '')}
    </div>
    <div style="font-size:11px;font-weight:700;color:#64748B;letter-spacing:0.4px;font-family:ui-monospace,monospace;margin-top:12px;">${escapeHtml(invoiceNumber)}</div>
    <div style="font-size:18px;font-weight:700;color:#0F172A;line-height:1.4;margin-top:4px;">${escapeHtml(title)}</div>
    <div style="margin-top:16px;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:10px;padding:14px 16px;">
      <div style="font-size:11px;color:#64748B;text-transform:uppercase;letter-spacing:0.4px;font-weight:700;">${T.total}</div>
      <div style="font-size:24px;font-weight:800;color:#0F172A;letter-spacing:-0.3px;margin-top:2px;">${totalStr}</div>
      ${dueStr ? `<div style="font-size:12px;color:#92400E;margin-top:6px;font-weight:500;">${T.due(dueStr)}</div>` : ''}
    </div>
    ${payerCode ? `<div style="margin-top:10px;font-size:13px;color:#334155;line-height:1.6;">${T.payer(escapeHtml(payerCode))}</div>` : ''}
    ${willIssueTax ? `<div style="margin-top:8px;font-size:12px;color:#64748B;line-height:1.6;">${T.willTax}</div>` : ''}
    ${quoteBlock(message)}
    <div style="margin-top:20px;text-align:center;">
      ${ctaButton(shareUrl, T.ctaInvoice)}
    </div>
    ${fallbackLink(shareUrl, L)}`;
  return emailWrap({ title: T.invTitle(title), body, preheader: T.invPre(invoiceNumber, totalStr, dueStr), footerOptions: { workspaceName, workspaceContact }, lang: L });
}

// 청구서 메일의 참조(cc)는 **필수 인자**다 — 빠뜨린 새 발송 길이 조용히 참조 없이 나가지 않게 여기서 멈춘다
//   (Fable 2026-12-03 ⑤ · queueDelivery audience 선례). 참조가 없으면 [] 를 넘긴다. 값은 invoiceRecipient.mailTargetsOf 한 곳에서.
// 참조 주소 한 칸 판정 — 주소 하나(이름<주소>·콤마·공백·괄호 없음), 254자 이하. invoiceRecipient.normalizeCc 와 같은 함수.
const CC_SPLIT = /[,;\s]+/;
const CC_SEND_MAX = 5;
function isSingleAddress(a) {
  const s = String(a || '');
  // 제어문자(NUL 등)는 \s 에 안 든다 — 따로 막는다(Fable 재검증 비차단 지적)
  // eslint-disable-next-line no-control-regex
  return s.length <= 254 && !/[\x00-\x1f\x7f]/.test(s)
    && /^[^\s@<>,;:"()\[\]\\]+@[^\s@<>,;:"()\[\]\\]+\.[^\s@<>,;:"()\[\]\\]+$/.test(s);
}

function requireCc(cc, fn) {
  if (!Array.isArray(cc)) throw new Error(`${fn}: cc must be an array (invoiceRecipient.mailTargetsOf)`);
  return cc;
}

// 돌려주는 값: deliverEmail 결과 { status: sent|failed|skipped, error, cc, cc_dropped } (to 가 없으면 { status:'failed', error:'no_recipient' })
async function sendInvoiceEmail({ to, cc, invoiceNumber, title, total, currency, dueDate, senderName, workspaceName, message, shareUrl, attachments, fromName, replyTo, payerCode, willIssueTax, businessId, invoiceId, lang }) {
  requireCc(cc, 'sendInvoiceEmail');
  if (!to) return { status: 'failed', error: 'no_recipient', cc: [], cc_dropped: [] };
  const L = mailLang(lang);
  const subject = INVOICE_MAIL_TEXT[L].invSubject(invoiceNumber, title);
  // 워크스페이스 회신처(mail_reply_to) 가 있으면 푸터에 "문의·회신" 으로 노출 — 보낸 주체의 기본 연락처
  const workspaceContact = contactOf(replyTo);
  return deliverEmail({
    to, cc, subject,
    html: invoiceEmailHtml({ invoiceNumber, title, total, currency, dueDate, senderName, workspaceName, workspaceContact, message, shareUrl, payerCode, willIssueTax, lang: L }),
    attachments, fromName, replyTo,
    // 워크스페이스·청구서를 로그에 남긴다 — 여태 비어 있어 «어느 워크스페이스의 청구서 메일인가» 를 못 셌다(Fable ④)
    template: 'invoice', relatedEntityType: 'invoice', relatedEntityId: invoiceId || null,
    businessId: businessId || null,
  });
}

// 결제 독촉(리마인더) — 운영자가 미결제 청구서에 수동으로 발송. overdue_handler 자동 단계와 별개.
// amountKind 'due' = 남은(연체) 회차 금액 — 분할 청구서에서 이미 낸 회차를 빼고 적는다(2026-12-19). 기본은 총액.
function paymentReminderEmailHtml({ invoiceNumber, title, total, amountKind, currency, dueDate, daysOverdue, workspaceName, message, shareUrl, payerCode, workspaceContact, lang }) {
  const L = mailLang(lang); const T = INVOICE_MAIL_TEXT[L];
  const totalStr = invoiceTotalStr(total, currency, L);
  const dueStr = dueDate ? String(dueDate).slice(0, 10) : '';
  const overdue = Number(daysOverdue) > 0;
  const headline = overdue ? T.remOverdue : T.remHead;
  const dueLine = dueStr
    ? (overdue
      ? `<div style="font-size:12px;color:#B91C1C;margin-top:6px;font-weight:600;">${T.dueOver(dueStr, Number(daysOverdue))}</div>`
      : `<div style="font-size:12px;color:#92400E;margin-top:6px;font-weight:500;">${T.due(dueStr)}</div>`)
    : '';
  const body = `
    <div style="font-size:15px;font-weight:700;color:${overdue ? '#B91C1C' : '#0F172A'};margin-bottom:6px;">${headline}</div>
    <div style="font-size:14px;color:#64748B;line-height:1.6;">${T.remIntro(workspaceName ? escapeHtml(workspaceName) : '')}</div>
    <div style="font-size:11px;font-weight:700;color:#64748B;letter-spacing:0.4px;font-family:ui-monospace,monospace;margin-top:12px;">${escapeHtml(invoiceNumber)}</div>
    <div style="font-size:18px;font-weight:700;color:#0F172A;line-height:1.4;margin-top:4px;">${escapeHtml(title)}</div>
    <div style="margin-top:16px;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:10px;padding:14px 16px;">
      <div style="font-size:11px;color:#64748B;text-transform:uppercase;letter-spacing:0.4px;font-weight:700;">${amountKind === 'due' ? T.amountDue : T.total}</div>
      <div style="font-size:24px;font-weight:800;color:#0F172A;letter-spacing:-0.3px;margin-top:2px;">${totalStr}</div>
      ${dueLine}
    </div>
    ${payerCode ? `<div style="margin-top:10px;font-size:13px;color:#334155;line-height:1.6;">${T.payer(escapeHtml(payerCode))}</div>` : ''}
    ${quoteBlock(message)}
    <div style="margin-top:20px;text-align:center;">
      ${ctaButton(shareUrl, T.ctaPay)}
    </div>
    ${fallbackLink(shareUrl, L)}`;
  return emailWrap({ title: T.remTitle(title), body, preheader: T.remPre(invoiceNumber, totalStr, Number(daysOverdue) || 0, dueStr), footerOptions: { workspaceName, workspaceContact }, lang: L });
}

// 돌려주는 값: sendInvoiceEmail 과 같은 결과 객체
async function sendPaymentReminderEmail({ to, cc, invoiceNumber, title, total, amountKind, currency, dueDate, daysOverdue, workspaceName, message, shareUrl, fromName, replyTo, businessId, invoiceId, payerCode, lang }) {
  requireCc(cc, 'sendPaymentReminderEmail');
  if (!to) return { status: 'failed', error: 'no_recipient', cc: [], cc_dropped: [] };
  const overdue = Number(daysOverdue) > 0;
  const L = mailLang(lang);
  const subject = INVOICE_MAIL_TEXT[L].remSubject(overdue, invoiceNumber, title);
  return deliverEmail({
    to, cc, subject,
    html: paymentReminderEmailHtml({ invoiceNumber, title, total, amountKind, currency, dueDate, daysOverdue, workspaceName, message, shareUrl, payerCode, workspaceContact: contactOf(replyTo), lang: L }),
    fromName, replyTo,
    template: 'payment_reminder', relatedEntityType: 'invoice', relatedEntityId: invoiceId,
    businessId,
  });
}

// 증빙(세금계산서/현금영수증) 발행 완료 — 고객 통지. 발행자가 외부 발행 후 마킹하면 고객에게 자동 안내.
//   고객 신뢰 루프 완성 (이전에는 공개 링크 재방문해야만 확인 가능했음).
function receiptIssuedEmailHtml({ kind, invoiceNumber, title, receiptNo, issuedAt, workspaceName, shareUrl, workspaceContact, lang }) {
  const L = mailLang(lang); const T = INVOICE_MAIL_TEXT[L];
  const isCash = kind === 'cash';
  const issuedStr = issuedAt ? require('../utils/datetime').dateStrInTz(issuedAt, 'Asia/Seoul') : '';   // 화면·홈택스 파일과 같은 한국 날짜
  const body = `
    <div style="font-size:15px;font-weight:700;color:#0F172A;margin-bottom:6px;">${T.rcptHead(isCash)}</div>
    <div style="font-size:14px;color:#64748B;line-height:1.6;">${T.rcptIntro(isCash, workspaceName ? escapeHtml(workspaceName) : '')}</div>
    <div style="font-size:11px;font-weight:700;color:#64748B;letter-spacing:0.4px;font-family:ui-monospace,monospace;margin-top:12px;">${escapeHtml(invoiceNumber)}</div>
    <div style="font-size:18px;font-weight:700;color:#0F172A;line-height:1.4;margin-top:4px;">${escapeHtml(title)}</div>
    <div style="margin-top:16px;background:#F0FDFA;border:1px solid #99F6E4;border-radius:10px;padding:14px 16px;">
      <div style="font-size:11px;color:#0F766E;text-transform:uppercase;letter-spacing:0.4px;font-weight:700;">${T.rcptNo(isCash)}</div>
      <div style="font-size:20px;font-weight:800;color:#0F766E;letter-spacing:-0.3px;margin-top:2px;font-family:ui-monospace,monospace;">${escapeHtml(receiptNo || '')}</div>
      ${issuedStr ? `<div style="font-size:12px;color:#0F766E;margin-top:6px;font-weight:500;">${T.issued(issuedStr)}</div>` : ''}
    </div>
    ${shareUrl ? `<div style="margin-top:20px;text-align:center;">${ctaButton(shareUrl, T.ctaReceipt)}</div>${fallbackLink(shareUrl, L)}` : ''}`;
  return emailWrap({ title: T.rcptTitle(isCash, title), body, preheader: T.rcptPre(isCash, invoiceNumber, receiptNo), footerOptions: { workspaceName, workspaceContact }, lang: L });
}

async function sendReceiptIssuedEmail({ to, kind, invoiceNumber, title, receiptNo, issuedAt, workspaceName, shareUrl, fromName, replyTo, businessId, invoiceId, lang }) {
  if (!to) return false;
  const L = mailLang(lang);
  const subject = INVOICE_MAIL_TEXT[L].rcptSubject(kind === 'cash', invoiceNumber, title);
  return sendEmail({
    to, subject,
    html: receiptIssuedEmailHtml({ kind, invoiceNumber, title, receiptNo, issuedAt, workspaceName, shareUrl, workspaceContact: contactOf(replyTo), lang: L }),
    fromName, replyTo,
    template: 'receipt_issued', relatedEntityType: 'invoice', relatedEntityId: invoiceId,
    businessId,
  });
}

// 증빙 수정·취소 통지 (수정세금계산서 발행 / 현금영수증 취소) — 고객 통지.
function receiptCorrectionEmailHtml({ kind, reason, invoiceNumber, title, correctedNo, writtenAt, workspaceName, shareUrl, customerNote, workspaceContact, lang }) {
  const L = mailLang(lang); const T = INVOICE_MAIL_TEXT[L];
  const isCash = kind === 'cash';
  const isCancel = reason === 'cancel' || reason === 'duplicate';
  const dateStr = writtenAt ? String(writtenAt).slice(0, 10) : '';
  const body = `
    <div style="font-size:15px;font-weight:700;color:#0F172A;margin-bottom:6px;">${T.corrHead(isCash, isCancel)}</div>
    <div style="font-size:14px;color:#64748B;line-height:1.6;">${T.corrIntro(workspaceName ? escapeHtml(workspaceName) : '')}</div>
    <div style="font-size:11px;font-weight:700;color:#64748B;letter-spacing:0.4px;font-family:ui-monospace,monospace;margin-top:12px;">${escapeHtml(invoiceNumber)}</div>
    <div style="font-size:18px;font-weight:700;color:#0F172A;line-height:1.4;margin-top:4px;">${escapeHtml(title)}</div>
    <div style="margin-top:16px;background:#FEF2F2;border:1px solid #FECACA;border-radius:10px;padding:14px 16px;">
      <div style="font-size:11px;color:#991B1B;text-transform:uppercase;letter-spacing:0.4px;font-weight:700;">${T.corrNo(isCash)}</div>
      <div style="font-size:20px;font-weight:800;color:#991B1B;letter-spacing:-0.3px;margin-top:2px;font-family:ui-monospace,monospace;">${escapeHtml(correctedNo || '')}</div>
      ${dateStr ? `<div style="font-size:12px;color:#991B1B;margin-top:6px;font-weight:500;">${T.written(dateStr)}</div>` : ''}
    </div>
    ${customerNote ? quoteBlock(customerNote) : ''}
    ${shareUrl ? `<div style="margin-top:20px;text-align:center;">${ctaButton(shareUrl, T.ctaReceipt)}</div>${fallbackLink(shareUrl, L)}` : ''}`;
  return emailWrap({ title: T.corrTitle(title), body, preheader: T.corrPre(invoiceNumber, correctedNo), footerOptions: { workspaceName, workspaceContact }, lang: L });
}

async function sendReceiptCorrectionEmail({ to, kind, reason, invoiceNumber, title, correctedNo, writtenAt, workspaceName, shareUrl, customerNote, fromName, replyTo, businessId, invoiceId, lang }) {
  if (!to) return false;
  const L = mailLang(lang);
  const subject = INVOICE_MAIL_TEXT[L].corrSubject(kind === 'cash', invoiceNumber, title);
  return sendEmail({
    to, subject,
    html: receiptCorrectionEmailHtml({ kind, reason, invoiceNumber, title, correctedNo, writtenAt, workspaceName, shareUrl, customerNote, workspaceContact: contactOf(replyTo), lang: L }),
    fromName, replyTo,
    template: 'receipt_correction', relatedEntityType: 'invoice', relatedEntityId: invoiceId,
    businessId,
  });
}

// ═══════════════════════════════════════════════════════════════
// 6. 이메일 변경 OTP (보안 메일 — 매트릭스 무관)
// ═══════════════════════════════════════════════════════════════
function verificationCodeEmailHtml({ code, ttlMinutes, userName, lang }) {
  const L = mailLang(lang); const T = ACCOUNT_MAIL_TEXT[L];
  const body = `
    <h1 style="margin:0 0 12px;font-size:20px;color:#0F172A;font-weight:700;">${escapeHtml(T.codeTitle)}</h1>
    <p style="margin:0 0 16px;font-size:14px;color:#475569;line-height:1.7;">
      ${escapeHtml(T.codeLead(userName))}
    </p>
    <div style="margin:20px 0 8px;text-align:center;">
      <div style="display:inline-block;padding:18px 36px;background:#F0FDFA;border:1px solid #14B8A6;border-radius:12px;font-size:32px;font-weight:800;letter-spacing:8px;color:#0F766E;font-family:ui-monospace,monospace;">${escapeHtml(code)}</div>
    </div>
    <p style="margin:12px 0 0;font-size:12px;color:#94A3B8;line-height:1.6;">
      ${escapeHtml(T.codeTtl(Number(ttlMinutes)))}
    </p>`;
  return emailWrap({ title: T.codeTitle, body, lang: L });
}

async function sendVerificationCodeEmail({ to, code, ttlMinutes = 10, userName = '', lang }) {
  if (!to || !code) return false;
  return sendEmail({
    to,
    subject: ACCOUNT_MAIL_TEXT[mailLang(lang)].codeSubject,
    html: verificationCodeEmailHtml({ code, ttlMinutes, userName, lang }),
    template: 'email_change_otp',
  });
}

// ═══════════════════════════════════════════════════════════════
// 7. PlanQ 결제 안내 (플랜 결제 + Add-on 결제 공용 표준 메일)
//    — 자체 HTML 우회 금지. billing.js / addonBilling.js 모두 이 함수 경유.
// ═══════════════════════════════════════════════════════════════

// PlanQ 결제 계좌 헬퍼 — platform_settings 우선 + .env fallback + placeholder 가드.
//   .env.production.example 의 `<예: 토스뱅크>` 같은 placeholder 가 그대로 복사된 경우
//   미설정으로 간주해서 사용자에게 절대 노출하지 않는다.
function isPlaceholder(v) {
  if (!v) return true;
  const s = String(v).trim();
  if (!s) return true;
  return s.startsWith('<') || s.startsWith('예:') || /^<예/.test(s);
}

async function getPlanqBankInfo() {
  let row = null;
  try {
    const { PlatformSetting } = require('../models');
    row = await PlatformSetting.findOne({ order: [['id', 'ASC']] });
  } catch (e) {
    console.warn('[emailService] getPlanqBankInfo DB read failed:', e.message);
  }
  const name = row?.bank_name || process.env.PLANQ_BILLING_BANK_NAME || null;
  const account = row?.bank_account_number || process.env.PLANQ_BILLING_BANK_ACCOUNT || null;
  const holder = row?.bank_account_holder || process.env.PLANQ_BILLING_BANK_HOLDER || 'PlanQ';
  if (isPlaceholder(name) || isPlaceholder(account)) {
    return { configured: false, name: null, account: null, holder: null, name_en: null, holder_en: null, swift: null };
  }
  // 영문 표기 (영어권 고객). 값 없으면 프론트/이메일에서 국문으로 fallback.
  const nameEn = isPlaceholder(row?.bank_name_en) ? null : (row?.bank_name_en || null);
  const holderEn = isPlaceholder(row?.bank_account_holder_en) ? null : (row?.bank_account_holder_en || null);
  const swift = isPlaceholder(row?.swift_code) ? null : (row?.swift_code || null);
  return {
    configured: true, name, account,
    holder: isPlaceholder(holder) ? 'PlanQ' : holder,
    name_en: nameEn, holder_en: holderEn, swift,
  };
}

// ★ 2026-12-08 — 결제 안내 메일 ko/en + 통화별 길(docs/OVERSEAS_USD_BILLING_DESIGN.md §2·§4).
//   원화 = 입금 계좌 안내(종전) · 달러 = 카드 결제 안내(계좌·입금자명 없음 — 해외는 카드만).
//   언어 = 받는 사람 users.language(통화가 아니다).
const BILL_MAIL_TEXT = {
  ko: {
    cycle: { monthly: '월간', yearly: '연간' },
    titleAddon: (item, q) => `${item}${q > 1 ? ` × ${q}` : ''} 추가 결제 안내`,
    titlePlan: (item, c) => `${item}${c ? ` ${c}` : ''} 결제 안내`,
    introAddon: (item, q) => `<b>${item}</b>${q > 1 ? ` × ${q}` : ''} 추가 신청이 접수됐습니다. 한도는 신청 즉시 적용됐습니다.`,
    introPlan: (ws, item, c) => `${ws} 워크스페이스의 ${item}${c ? ` ${c}` : ''} 결제 안내입니다.`,
    noticeAddonBank: '입금이 7일 안에 확인되지 않으면 추가된 한도가 회수됩니다.',
    noticePlanBank: '입금 후, PlanQ 운영팀이 입금을 확인하면 즉시 활성화됩니다. 24시간 내 미입금 시 자동 취소됩니다.',
    noticeTopupBank: '한 번만 결제하는 충전이라 다음 달에 자동으로 청구되지 않습니다. 입금이 확인되기 전에는 새로 충전할 수 없습니다.',
    noticeTopupCard: '한 번만 결제하는 충전이라 다음 달에 자동으로 청구되지 않습니다. 결제가 끝나기 전에는 새로 충전할 수 없습니다.',
    noticeAddonCard: '7일 안에 결제되지 않으면 추가된 한도가 회수됩니다.',
    noticePlanCard: '카드 결제가 끝나면 바로 활성화됩니다.',
    account: '입금 계좌',
    payerHint: (id, ws) => `입금자명에 결제번호 <b style="color:#0F172A;">#${id}</b>${ws ? ` 또는 워크스페이스명(<b>${ws}</b>)` : ''} 을 함께 적어주세요.`,
    noAccount: (mail) => `현재 PlanQ 결제 계좌가 설정돼 있지 않습니다. 잠시 후 PlanQ 운영팀에서 입금 계좌를 별도로 안내드릴 예정입니다. 문의: ${mail}`,
    amount: '결제 금액', prorated: (d) => ` (남은 ${d}일 일할 적용)`, payNo: (id) => `결제번호 #${id}`,
    cardLead: 'PlanQ 의 플랜·결제 화면에서 카드로 결제해 주세요.', cardCta: '카드로 결제하기',
    cardAlsoLead: '카드로 결제하셔도 됩니다 — PlanQ 플랜·결제 화면에서 바로 결제되고 즉시 활성화됩니다.',
    subjectAddon: (item, q, id) => `${item}${q > 1 ? ` × ${q}` : ''} 추가 결제 안내 #${id}`,
    subjectPlan: (item, c, id) => `${item}${c ? ` ${c}` : ''} 결제 안내 #${id}`,
    mailTitle: (item) => `결제 안내 — ${item}`,
    holder: '예금주',
    // 갱신 미리 청구 단계(2026-12-17 · docs/RENEWAL_EARLY_BILL_DESIGN.md) — 권유 문장 없음(D56)
    renewal: {
      upcoming: { subject: (item, id) => `${item} 다음 이용 기간 결제 안내 #${id}`, intro: (ws, item, end) => `${ws} 워크스페이스의 ${item} 다음 이용 기간 청구서입니다. 지금 기간은 <b>${end}</b>까지입니다.` },
      last_day: { subject: (item, id) => `이용 기간이 곧 끝납니다 — ${item} 결제 안내 #${id}`, intro: (ws, item, end) => `${ws} 워크스페이스의 ${item} 이용 기간이 <b>${end}</b>에 끝납니다.` },
      overdue: { subject: (item, id) => `이용 기간 종료 — ${item} 결제 안내 #${id}`, intro: (ws, item, end) => `${ws} 워크스페이스의 ${item} 이용 기간이 <b>${end}</b>에 끝났습니다.` },
      noticeBefore: (end) => `자동으로 결제되지 않습니다. <b>${end}</b>까지 결제하면 끊김 없이 이어집니다. 결제하지 않으면 기간이 끝나고 7일 뒤 무료 플랜으로 바뀌며, 자료는 그대로 남습니다.`,
      noticeAfter: (due) => `<b>${due}</b>까지 결제하면 그대로 이어서 씁니다. 그때까지 결제하지 않으면 무료 플랜으로 바뀌며, 자료는 그대로 남습니다.`,
    },
  },
  en: {
    cycle: { monthly: 'monthly', yearly: 'yearly' },
    titleAddon: (item, q) => `Payment for ${item}${q > 1 ? ` × ${q}` : ''}`,
    titlePlan: (item, c) => `Payment for ${item}${c ? ` (${c})` : ''}`,
    introAddon: (item, q) => `Your request for <b>${item}</b>${q > 1 ? ` × ${q}` : ''} was received. The extra limit is already active.`,
    introPlan: (ws, item, c) => `Here is the payment for ${item}${c ? ` (${c})` : ''} for the ${ws} workspace.`,
    noticeAddonBank: 'If the transfer isn\'t confirmed within 7 days, the added limit is removed.',
    noticePlanBank: 'Your plan activates as soon as the PlanQ team confirms the transfer. Unpaid requests are cancelled after 24 hours.',
    noticeTopupBank: 'This is a one-time top-up — you won\'t be charged automatically next month. You can top up again once this transfer is confirmed.',
    noticeTopupCard: 'This is a one-time top-up — you won\'t be charged automatically next month. You can top up again once this payment goes through.',
    noticeAddonCard: 'If it isn\'t paid within 7 days, the added limit is removed.',
    noticePlanCard: 'Your plan activates as soon as the card payment goes through.',
    account: 'Bank account',
    payerHint: (id, ws) => `Please include payment number <b style="color:#0F172A;">#${id}</b>${ws ? ` or your workspace name (<b>${ws}</b>)` : ''} as the sender name.`,
    noAccount: (mail) => `The PlanQ bank account isn't set up yet. The PlanQ team will send you the account details shortly. Questions: ${mail}`,
    amount: 'Amount due', prorated: (d) => ` (prorated for ${d} remaining days)`, payNo: (id) => `Payment #${id}`,
    cardLead: 'Please pay by card on the Plan & billing page in PlanQ.', cardCta: 'Pay by card',
    cardAlsoLead: 'You can also pay by card — it goes through on the Plan & billing page in PlanQ and activates right away.',
    subjectAddon: (item, q, id) => `Payment for ${item}${q > 1 ? ` × ${q}` : ''} #${id}`,
    subjectPlan: (item, c, id) => `Payment for ${item}${c ? ` (${c})` : ''} #${id}`,
    mailTitle: (item) => `Payment — ${item}`,
    holder: 'Account holder',
    renewal: {
      upcoming: { subject: (item, id) => `${item} — bill for your next period #${id}`, intro: (ws, item, end) => `Here is the bill for the next period of ${item} for the ${ws} workspace. Your current period runs until <b>${end}</b>.` },
      last_day: { subject: (item, id) => `Your plan period ends soon — ${item} #${id}`, intro: (ws, item, end) => `The ${item} period for the ${ws} workspace ends on <b>${end}</b>.` },
      overdue: { subject: (item, id) => `Your plan period has ended — ${item} #${id}`, intro: (ws, item, end) => `The ${item} period for the ${ws} workspace ended on <b>${end}</b>.` },
      noticeBefore: (end) => `Nothing is charged automatically. Pay by <b>${end}</b> to continue without interruption. If unpaid, the workspace moves to the Free plan 7 days after the period ends — your data stays.`,
      noticeAfter: (due) => `Pay by <b>${due}</b> to keep using it as is. If unpaid by then, the workspace moves to the Free plan — your data stays.`,
    },
  },
};
function billAmountStr(amount, currency, L) { return require('./money').formatMoney(amount, currency, L); }

// 갱신 단계(upcoming·last_day·overdue)면 그 단계 문구 — 아니면 null(종전 문구). 날짜는 받는 사람 언어(한국어 = 서울 시각).
function renewalStageText(renewal, L) {
  const st = renewal && renewal.stage;
  const R = BILL_MAIL_TEXT[L].renewal;
  if (!R || !R[st]) return null;
  const fmt = (d) => (d ? (L === 'en'
    ? new Date(d).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })
    : new Date(d).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: 'long', day: 'numeric' })) : '');
  const end = escapeHtml(fmt(renewal.periodEnd)); const due = escapeHtml(fmt(renewal.dueAt));
  return { R: R[st], end, notice: st === 'overdue' ? R.noticeAfter(due) : R.noticeBefore(end) };
}

function billingInstructionEmailHtml({ kind, workspaceName, itemName, cycle, quantity, daysRemain, amount, currency, paymentId, accountInfo, configured, lang, cardAlso = false, renewal = null }) {
  const L = mailLang(lang); const T = BILL_MAIL_TEXT[L];
  const rs = kind === 'plan' ? renewalStageText(renewal, L) : null;
  const card = currency !== 'KRW';   // 달러 = 카드만(계좌 안내 없음)
  const amountStr = billAmountStr(amount, currency, L);
  const cycleLabel = T.cycle[cycle] || '';
  const item = escapeHtml(itemName);
  const ws = escapeHtml(workspaceName || '');
  const q = Number(quantity) || 0;
  const extra = kind === 'addon' || kind === 'topup';   // 추가 구매·한 번 충전 — 제목·첫 줄은 같고 안내만 다르다
  const titleLine = extra ? T.titleAddon(item, q) : T.titlePlan(item, cycleLabel);
  const introLine = rs ? rs.R.intro(ws, item, rs.end) : extra ? T.introAddon(item, q) : T.introPlan(ws, item, cycleLabel);
  // 갱신 단계 안내는 «24시간 내 미입금 시 취소» 같은 첫 결제 문구를 쓰지 않는다(기한 = 기간 끝·유예 끝)
  const noticeLine = rs ? rs.notice : kind === 'topup' ? (card ? T.noticeTopupCard : T.noticeTopupBank) : kind === 'addon'
    ? (card ? T.noticeAddonCard : T.noticeAddonBank)
    : (card ? T.noticePlanCard : T.noticePlanBank);
  // ?pay=1 — 요금제 화면이 이 청구의 결제 창을 바로 연다(PlanSettings payParam)
  const payUrl = `${APP_URL}/business/settings/plan?pay=1`;
  // 원화 플랜 청구도 카드가 켜져 있으면 카드 길을 같이 준다 — 지난번 카드로 낸 고객이 갱신 메일에서 계좌만 보던 것(2026-12-17)
  const cardAlsoBlock = (!card && cardAlso) ? `
    <div style="margin-top:14px;font-size:14px;color:#475569;line-height:1.7;">${escapeHtml(T.cardAlsoLead)}</div>
    <div style="margin-top:12px;text-align:center;">${ctaButton(payUrl, T.cardCta)}</div>` : '';
  const accountBlock = card ? `
    <div style="margin-top:14px;font-size:14px;color:#475569;line-height:1.7;">${escapeHtml(T.cardLead)}</div>
    <div style="margin-top:16px;text-align:center;">${ctaButton(payUrl, T.cardCta)}</div>
    ${fallbackLink(payUrl, L)}` : configured ? `
    <table cellpadding="0" cellspacing="0" role="presentation" style="width:100%;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:10px;margin-top:14px;">
      <tr><td style="padding:14px 16px;">
        <div style="font-size:11px;color:#64748B;font-weight:700;letter-spacing:0.5px;text-transform:uppercase;">${T.account}</div>
        <div style="margin-top:6px;font-size:15px;color:#0F172A;font-weight:700;line-height:1.6;">${escapeHtml(accountInfo)}</div>
      </td></tr>
      <tr><td style="padding:0 16px 14px;border-top:1px solid #E2E8F0;">
        <div style="margin-top:10px;font-size:12px;color:#64748B;line-height:1.6;">
          ${T.payerHint(paymentId, ws)}
        </div>
      </td></tr>
    </table>` : `
    <div style="margin-top:14px;padding:14px 16px;background:#FEF2F2;border:1px solid #FECACA;border-radius:10px;font-size:13px;color:#B91C1C;line-height:1.7;">
      ${T.noAccount(`<a href="mailto:${PLATFORM.supportEmail}" style="color:#B91C1C;font-weight:600;">${PLATFORM.supportEmail}</a>`)}
    </div>`;
  const body = `
    <div style="font-size:18px;font-weight:700;color:#0F172A;line-height:1.4;">${titleLine}</div>
    <div style="margin-top:10px;font-size:14px;color:#475569;line-height:1.7;">${introLine}</div>
    <table cellpadding="0" cellspacing="0" role="presentation" style="width:100%;background:#F0FDFA;border:1px solid #99F6E4;border-radius:10px;margin-top:16px;">
      <tr><td style="padding:14px 16px;">
        <div style="font-size:11px;color:#0F766E;font-weight:700;letter-spacing:0.4px;text-transform:uppercase;">${T.amount}${kind === 'addon' && daysRemain ? T.prorated(daysRemain) : ''}</div>
        <div style="margin-top:4px;font-size:24px;font-weight:800;color:#0F172A;letter-spacing:-0.3px;">${amountStr}</div>
        <div style="margin-top:4px;font-size:12px;color:#475569;font-family:ui-monospace,monospace;">${T.payNo(paymentId)}</div>
      </td></tr>
    </table>
    ${accountBlock}
    ${cardAlsoBlock}
    <div style="margin-top:16px;font-size:12px;color:#94A3B8;line-height:1.6;">${noticeLine}</div>`;
  return emailWrap({
    title: T.mailTitle(itemName),
    body,
    footerOptions: { workspaceName },
    lang: L,
  });
}

async function sendBillingInstructionEmail({ to, kind, workspaceName, itemName, cycle, quantity, daysRemain, amount, currency = 'KRW', paymentId, businessId, lang, renewal = null }) {
  if (!to) return false;
  if (!['plan', 'addon', 'topup'].includes(kind)) throw new Error('invalid_billing_kind');
  const L = mailLang(lang); const T = BILL_MAIL_TEXT[L];
  const bank = currency === 'KRW' ? await getPlanqBankInfo() : { configured: false };
  const accountInfo = bank.configured
    ? (L === 'en' && bank.name_en ? `${bank.name_en} ${bank.account} (${T.holder} ${bank.holder_en || bank.holder})` : `${bank.name} ${bank.account} (${T.holder} ${bank.holder})`)
    : null;
  const q = Number(quantity) || 0;
  // 원화 추가 구매는 카드가 없다(CheckoutModal — 달러만 카드) · 플랜 청구만 카드 길을 덧붙인다
  let cardAlso = false;
  if (kind === 'plan' && currency === 'KRW') {
    try { cardAlso = await require('./stripeService').isStripeEnabled('platform'); } catch { cardAlso = false; }
  }
  const rStage = kind === 'plan' && renewal && T.renewal[renewal.stage] ? renewal.stage : null;
  const subject = kind !== 'plan'
    ? `${subjectPrefix(workspaceName)} ${T.subjectAddon(itemName, q, paymentId)}`
    : rStage
      ? `${subjectPrefix(workspaceName)} ${T.renewal[rStage].subject(itemName, paymentId)}`
      : `${subjectPrefix(workspaceName)} ${T.subjectPlan(itemName, T.cycle[cycle] || '', paymentId)}`;
  return sendEmail({
    to, subject,
    html: billingInstructionEmailHtml({
      kind, workspaceName, itemName, cycle, quantity, daysRemain,
      amount, currency, paymentId,
      accountInfo, configured: bank.configured, lang: L, cardAlso, renewal,
    }),
    // 갱신 단계 안내는 단계별 template — renewalEarly 가 이 값으로 «이미 보냈나» 를 본다(멱등 키)
    template: kind !== 'plan' ? `${kind}_request` : rStage ? `plan_renewal_${rStage}` : 'plan_request',
    relatedEntityType: 'payment',
    relatedEntityId: paymentId || null,
    businessId: businessId || null,
  });
}

// ─── 체험 중 결제 환불 완료 안내 (2026-10-09, docs/TRIAL_REFUND_DESIGN.md §3-8) ───
//   restoredTo 'trialing' = 체험이 그대로 이어짐(종료일 불변) / 'past_due' = 체험이 이미 끝나 유예(grace) 중.
async function sendTrialRefundDoneEmail({ to, workspaceName, amount, currency = 'KRW', method, paymentId, restoredTo, trialEndsAt, graceEndsAt, businessId, lang }) {
  if (!to) return false;
  if (mailLang(lang || await resolveRecipientLang({ email: to, businessId })) === 'en') {
    const amtEn = currency === 'KRW' ? `₩${Number(amount).toLocaleString('en-US')}` : `${currency === 'USD' ? '$' : `${currency} `}${Number(amount).toLocaleString('en-US', { minimumFractionDigits: currency === 'USD' ? 2 : 0, maximumFractionDigits: 2 })}`;
    const fmtEn = (d) => (d ? new Date(d).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }) : '');
    const whereEn = method === 'stripe' || method === 'card' ? 'It has been refunded to the card you paid with (your bank may take 3–7 business days to show it).' : 'It has been sent to the bank account you gave us.';
    const nextEn = restoredTo === 'trialing'
      ? `Your trial continues until <b>${escapeHtml(fmtEn(trialEndsAt))}</b>.`
      : `Your trial has already ended. If no payment is made by <b>${escapeHtml(fmtEn(graceEndsAt))}</b>, the workspace moves to the Free plan (your data stays).`;
    const bodyEn = `
    <div style="font-size:18px;font-weight:700;color:#0F172A;line-height:1.4;">Your refund is complete</div>
    <div style="margin-top:10px;font-size:14px;color:#475569;line-height:1.7;">We refunded the payment made during the trial of ${escapeHtml(workspaceName || 'your workspace')} in full. ${whereEn}</div>
    <table cellpadding="0" cellspacing="0" role="presentation" style="width:100%;background:#F0FDFA;border:1px solid #99F6E4;border-radius:10px;margin-top:16px;">
      <tr><td style="padding:14px 16px;">
        <div style="font-size:11px;color:#0F766E;font-weight:700;letter-spacing:0.4px;">REFUND AMOUNT</div>
        <div style="margin-top:4px;font-size:24px;font-weight:800;color:#0F172A;letter-spacing:-0.3px;">${amtEn}</div>
        <div style="margin-top:4px;font-size:12px;color:#475569;font-family:ui-monospace,monospace;">Payment #${paymentId}</div>
      </td></tr>
    </table>
    <div style="margin-top:16px;font-size:14px;color:#475569;line-height:1.7;">${nextEn}</div>`;
    return sendEmail({
      to,
      subject: `${subjectPrefix(workspaceName)} Refund complete #${paymentId}`,
      html: emailWrap({ title: 'Refund complete', body: bodyEn, lang: 'en' }),
      template: 'trial_refund_done', relatedEntityType: 'payment', relatedEntityId: paymentId || null, businessId: businessId || null,
    });
  }
  const amountStr = currency === 'KRW'
    ? `${Number(amount).toLocaleString('ko-KR')}원`
    : `${currency} ${Number(amount).toLocaleString('en-US')}`;
  const fmt = (d) => (d ? new Date(d).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: 'long', day: 'numeric' }) : '');
  const where = method === 'stripe' || method === 'card' ? '결제하신 카드로 취소 처리했습니다(카드사에 따라 영업일 3~7일 걸릴 수 있습니다).' : '알려주신 계좌로 이체했습니다.';
  const next = restoredTo === 'trialing'
    ? `체험은 <b>${escapeHtml(fmt(trialEndsAt))}</b> 까지 그대로 이어집니다.`
    : `체험 기간이 이미 끝났습니다. <b>${escapeHtml(fmt(graceEndsAt))}</b> 까지 결제하지 않으면 무료 플랜으로 바뀝니다(자료는 그대로 남습니다).`;
  const body = `
    <div style="font-size:18px;font-weight:700;color:#0F172A;line-height:1.4;">환불이 완료됐습니다</div>
    <div style="margin-top:10px;font-size:14px;color:#475569;line-height:1.7;">${escapeHtml(workspaceName || '')} 워크스페이스의 체험 중 결제를 전액 환불했습니다. ${where}</div>
    <table cellpadding="0" cellspacing="0" role="presentation" style="width:100%;background:#F0FDFA;border:1px solid #99F6E4;border-radius:10px;margin-top:16px;">
      <tr><td style="padding:14px 16px;">
        <div style="font-size:11px;color:#0F766E;font-weight:700;letter-spacing:0.4px;">환불 금액</div>
        <div style="margin-top:4px;font-size:24px;font-weight:800;color:#0F172A;letter-spacing:-0.3px;">${amountStr}</div>
        <div style="margin-top:4px;font-size:12px;color:#475569;font-family:ui-monospace,monospace;">결제번호 #${paymentId}</div>
      </td></tr>
    </table>
    <div style="margin-top:16px;font-size:14px;color:#475569;line-height:1.7;">${next}</div>`;
  return sendEmail({
    to,
    subject: `${subjectPrefix(workspaceName)} 환불 완료 안내 #${paymentId}`,
    html: emailWrap({ title: '환불 완료 안내', body }),
    template: 'trial_refund_done',
    relatedEntityType: 'payment',
    relatedEntityId: paymentId || null,
    businessId: businessId || null,
  });
}

// ═══════════════════════════════════════════════════════════════
// 8. 문의 접수 자동 회신 (게스트·사용자 모두에게)
//    랜딩 /contact 폼 + 게스트 Cue "문의 남기기" 탭 양쪽에서 호출.
// ═══════════════════════════════════════════════════════════════
// ★ 문의자 언어로 보낸다 (2026-08-25). 여태 한국어 고정이라 영어로 문의한 사람도 한국어 안내를 받았다.
//   locale 은 contact_inquiries.locale 에 기록된다(폼이 보낸 브라우저/앱 언어).
function inquiryReceivedEmailHtml({ name, message, inquiryId, locale, kind }) {
  const en = String(locale || '').toLowerCase().startsWith('en');
  // 무료 시작 상담 신청(희망 시간 방식) — 시간 확정은 사람이 메일로 한다. 시간이 바로 잡힌 신청의 확인 메일은 services/startCallMail. 지킬 수 없는 «N시간 내» 약속은 쓰지 않는다.
  const call = kind === 'onboarding_call';
  const t = call ? (en ? {
    title: 'Kickoff call request received',
    head: `${escapeHtml(name || 'Hello')}, we received your kickoff call request`,
    lead: `We'll check your preferred times and email you the schedule and meeting link. Reference <b>#${inquiryId}</b>.`,
    foot: 'This email was sent automatically. Reply to this message if you need to change your preferred times.',
  } : {
    title: '시작 상담 신청 접수',
    head: `${escapeHtml(name || '안녕하세요')}님, 시작 상담 신청이 접수됐습니다`,
    lead: `희망 시간을 확인한 뒤 일정과 회의 링크를 메일로 안내드릴게요. 접수 번호 <b>#${inquiryId}</b>.`,
    foot: '이 메일은 자동 발송됐습니다. 희망 시간을 바꾸려면 본 메일에 회신해 주세요.',
  }) : en ? {
    title: 'We received your inquiry',
    head: `${escapeHtml(name || 'Hello')}, we received your inquiry`,
    lead: `The PlanQ team will get back to you within <b>24 hours</b> on business days. Reference <b>#${inquiryId}</b>.`,
    foot: 'This email was sent automatically. Reply to this message if you have anything to add.',
  } : {
    title: '문의 접수 안내',
    head: `${escapeHtml(name || '안녕하세요')}님, 문의가 접수됐습니다`,
    lead: `PlanQ 운영팀이 영업일 기준 <b>24시간 내</b> 회신드릴게요. 접수 번호 <b>#${inquiryId}</b>.`,
    foot: '이 메일은 자동 발송됐습니다. 추가로 전달할 내용이 있으면 본 메일에 회신해 주세요.',
  };
  const body = `
    <div style="font-size:18px;font-weight:700;color:#0F172A;line-height:1.4;">${t.head}</div>
    <div style="margin-top:12px;font-size:14px;color:#475569;line-height:1.7;">${t.lead}</div>
    ${message ? `
    <div style="margin-top:16px;padding:12px 14px;background:#F8FAFC;border-left:3px solid #14B8A6;border-radius:0 8px 8px 0;font-size:13px;color:#334155;line-height:1.6;white-space:pre-wrap;">${escapeHtml(message).slice(0, 800)}</div>
    ` : ''}
    <div style="margin-top:18px;font-size:12px;color:#94A3B8;line-height:1.6;">${t.foot}</div>`;
  // 본문이 «이 메일에 회신» 이라 말하므로 꼬리말의 «발신 전용» 을 걷고 답장 주소를 단다(2026-12-30)
  return emailWrap({ title: t.title, body, lang: locale, footerOptions: { replyableText: en ? 'Reply to this email to reach the PlanQ support team' : '이 메일에 회신하시면 PlanQ 운영팀이 받습니다' } });
}

async function sendInquiryReceivedEmail({ to, name, message, inquiryId, locale, kind }) {
  if (!to) return false;
  const en = String(locale || '').toLowerCase().startsWith('en');
  const call = kind === 'onboarding_call';
  const subject = call
    ? (en ? `Kickoff call request received #${inquiryId}` : `시작 상담 신청이 접수됐습니다 #${inquiryId}`)
    : en
    ? `We received your inquiry #${inquiryId}`
    : `문의가 접수됐습니다 #${inquiryId}`;
  return sendEmail({
    to, subject, replyTo: (await getPlatform()).supportEmail,
    html: inquiryReceivedEmailHtml({ name, message, inquiryId, locale, kind }),
    template: 'inquiry_received', relatedEntityType: 'inquiry', relatedEntityId: inquiryId,
  });
}

// 문의 직접 회신 — 관리자가 쓴 글을 PlanQ 가 보낸다(2026-11-15 · services/inquiryReply 만 부른다).
//   사람이 쓴 답이라 자동발송 헤더를 빼고(deliverEmail internal.humanReply) 회신은 플랫폼 문의 주소로 받는다.
//   본문·인용은 모두 escape(공개 폼의 주소·문구는 미검증이다 — 남의 글을 PlanQ 이름으로 HTML 로 옮기지 않는다).
function inquiryReplySubject({ inquiryId, locale }) {
  const en = String(locale || '').toLowerCase().startsWith('en');
  return en ? `[PlanQ] Re: your inquiry #${inquiryId}` : `[PlanQ] 문의 #${inquiryId} 답변드립니다`;
}

function inquiryReplyEmailHtml({ body, originalMessage, inquiredAt, locale }) {
  const en = String(locale || '').toLowerCase().startsWith('en');
  const sign = en ? 'PlanQ Support' : 'PlanQ 운영팀';
  let dateStr = '';
  try { dateStr = inquiredAt ? new Date(inquiredAt).toISOString().slice(0, 10) : ''; } catch { dateStr = ''; }
  const quoteHead = en ? `Your inquiry${dateStr ? ` (${dateStr})` : ''}` : `보내 주신 문의${dateStr ? ` (${dateStr})` : ''}`;
  const orig = String(originalMessage || '');
  const quoted = orig.length > 800 ? `${orig.slice(0, 800)}…` : orig;
  const inner = `
    <div style="font-size:14px;color:#0F172A;line-height:1.75;white-space:pre-wrap;">${escapeHtml(body)}</div>
    <div style="margin-top:22px;font-size:13px;color:#475569;font-weight:600;">${escapeHtml(sign)}</div>
    ${quoted ? `
    <div style="margin-top:24px;font-size:11px;color:#94A3B8;font-weight:600;">${escapeHtml(quoteHead)}</div>
    <div style="margin-top:6px;padding:10px 12px;background:#F8FAFC;border-left:3px solid #CBD5E1;border-radius:0 8px 8px 0;font-size:12px;color:#64748B;line-height:1.6;white-space:pre-wrap;">${escapeHtml(quoted)}</div>` : ''}`;
  return emailWrap({
    title: en ? 'PlanQ Support' : 'PlanQ 답변',
    body: inner,
    preheader: plainPreheader(body),
    footerOptions: {
      replyableText: en ? 'Reply to this email to reach the PlanQ support team' : '이 메일에 회신하시면 PlanQ 운영팀이 받습니다',
    },
    lang: locale,
  });
}

/** @returns {Promise<{status:'sent'|'failed'|'skipped', error:string|null}>} */
async function sendInquiryReplyEmail({ to, subject, body, originalMessage, inquiredAt, locale, replyId, initiatedBy }) {
  const platform = await getPlatform();
  return deliverEmail({
    to, subject,
    html: inquiryReplyEmailHtml({ body, originalMessage, inquiredAt, locale }),
    replyTo: platform.supportEmail,
    template: 'inquiry_reply', relatedEntityType: 'inquiry_reply', relatedEntityId: replyId, initiatedBy,
  }, { humanReply: true });
}

// #426 무료 업무체계 자가진단 — 결과 요약 1통(이메일을 남기고 «결과 메일로 받기» 를 고른 사람에게만).
//   층별 점수 막대 + 가장 먼저 손볼 곳 + 두 갈래 안내(무료로 시작 / 전문가 진단). 마케팅 후속 메일은 보내지 않는다.
function diagnosisResultEmailHtml({ scores, weakest, layerNames, locale, appUrl }) {
  const en = String(locale || '').toLowerCase().startsWith('en');
  const rows = Object.keys(scores).map((k) => {
    const v = Number(scores[k]) || 0;
    const bar = `<span style="display:inline-block;width:${v * 30}px;height:8px;background:#14B8A6;border-radius:4px;"></span><span style="display:inline-block;width:${(4 - v) * 30}px;height:8px;background:#E2E8F0;border-radius:4px;"></span>`;
    return `<tr><td style="padding:6px 0;font-size:13px;color:#334155;width:120px;">${escapeHtml(layerNames[k] || k)}</td><td style="padding:6px 0;">${bar}</td><td style="padding:6px 0 6px 8px;font-size:12px;color:#64748B;">${v}/4</td></tr>`;
  }).join('');
  const title = en ? 'Your work-system self-check result' : '업무체계 자가진단 결과';
  const inner = `
    <div style="font-size:18px;font-weight:700;color:#0F172A;line-height:1.4;">${escapeHtml(title)}</div>
    <table role="presentation" style="margin-top:16px;border-collapse:collapse;">${rows}</table>
    <div style="margin-top:16px;font-size:14px;color:#0F172A;line-height:1.7;">
      ${escapeHtml(en ? `Start with: ${layerNames[weakest] || weakest}` : `가장 먼저 손볼 곳: ${layerNames[weakest] || weakest}`)}
    </div>
    <div style="margin-top:8px;font-size:13px;color:#475569;line-height:1.7;">
      ${escapeHtml(en ? 'See the full feedback for each area on the result page, or start PlanQ free.' : '층별 자세한 피드백은 진단 화면에서 볼 수 있습니다. PlanQ 는 무료로 바로 시작할 수 있어요.')}
    </div>
    <div style="margin-top:20px;text-align:center;">${ctaButton(`${appUrl}/register`, en ? 'Start PlanQ free' : 'PlanQ 무료로 시작')}</div>
    <div style="margin-top:10px;text-align:center;font-size:12px;"><a href="${escapeHtml(`${appUrl}/contact?type=quote&scope=audit`)}" style="color:#0F766E;">${escapeHtml(en ? 'Request an expert assessment' : '전문가 진단 신청')}</a></div>`;
  return emailWrap({ title, body: inner, preheader: plainPreheader(en ? `Start with: ${layerNames[weakest]}` : `가장 먼저 손볼 곳: ${layerNames[weakest]}`) , lang: locale });
}

async function sendDiagnosisResultEmail({ to, scores, weakest, locale, responseId }) {
  if (!to) return false;
  const en = String(locale || '').toLowerCase().startsWith('en');
  const { LAYER_NAMES } = require('./diagnosis');
  const base = appUrl();
  return sendEmail({
    to,
    subject: en ? 'Your PlanQ work-system self-check result' : 'PlanQ 업무체계 자가진단 결과',
    html: diagnosisResultEmailHtml({ scores, weakest, layerNames: LAYER_NAMES[en ? 'en' : 'ko'], locale, appUrl: base }),
    template: 'diagnosis_result', relatedEntityType: 'diagnosis', relatedEntityId: responseId || null,
  });
}

// ═══════════════════════════════════════════════════════════════
// 9. 멤버 알림 (generic — 매트릭스 적용 대상)
// ═══════════════════════════════════════════════════════════════
function notificationEmailHtml({ title, body, link, ctaLabel, workspaceName, lang }) {
  const inner = `
    ${workspaceName ? `<div style="font-size:11px;font-weight:700;color:#0D9488;text-transform:uppercase;letter-spacing:0.4px;margin-bottom:8px;">${escapeHtml(workspaceName)}</div>` : ''}
    <div style="font-size:18px;font-weight:700;color:#0F172A;line-height:1.4;">${escapeHtml(title)}</div>
    ${body ? `<div style="margin-top:12px;font-size:14px;color:#475569;line-height:1.7;white-space:pre-wrap;">${escapeHtml(body)}</div>` : ''}
    ${link ? `<div style="margin-top:20px;text-align:center;">${ctaButton(link, ctaLabel || (mailLang(lang) === 'en' ? 'Open' : '바로 가기'))}</div>` : ''}`;
  // 미리보기 = 실제 알림 내용(body) 우선, 없으면 제목. 슬로건 대신 "딱 확인할 것"이 바로 보이게.
  const preheader = plainPreheader(body || title);
  return emailWrap({ title, body: inner, preheader, footerOptions: { notificationSettings: true, workspaceName }, lang });
}

async function sendNotificationEmail({ to, title, body, link, ctaLabel, workspaceName, businessId, eventKind, recipientUserId, relatedEntityId, lang }) {
  if (!to) return false;
  return sendEmail({
    to,
    subject: `${subjectPrefix(workspaceName)} ${title}`,
    html: notificationEmailHtml({ title, body, link, ctaLabel, workspaceName, lang }),
    businessId, template: `notify:${eventKind || 'generic'}`,
    relatedEntityType: eventKind || null,
    relatedEntityId: relatedEntityId || null,
    initiatedBy: recipientUserId || null,
  });
}

// ═══════════════════════════════════════════════════════════════
// 9. 비밀번호 재설정 (forgot/reset)
// ═══════════════════════════════════════════════════════════════
// ★ 2026-12-08 — 계정 메일(재설정·가입 인증·이메일 변경 코드) 영어판. lang = 받는 사람 users.language.
const ACCOUNT_MAIL_TEXT = {
  ko: {
    resetSubject: '비밀번호 재설정 안내', resetTitle: '비밀번호 재설정',
    resetHead: (n) => `${n || '안녕하세요'}님, 비밀번호 재설정 안내`,
    resetLead: '아래 버튼을 눌러 새 비밀번호를 설정해주세요. 본인이 요청하지 않은 경우 이 메일을 무시하세요.',
    resetCta: '비밀번호 재설정',
    validMin: (m) => `이 링크는 <b>${m}분</b> 동안 유효합니다.`,
    verifySubject: '이메일 인증 안내', verifyTitle: '이메일 인증 안내',
    verifyHead: (n) => `${n || '안녕하세요'}님, PlanQ 가입을 환영합니다`,
    verifyLead: '아래 버튼을 눌러 이메일 주소 인증을 완료해주세요.',
    verifyCta: '이메일 인증하기',
    validHours: (h) => `이 링크는 <b>${h}시간</b> 동안 유효합니다.`,
    codeTitle: '이메일 변경 확인 코드', codeSubject: '이메일 변경 확인 코드',
    codeLead: (n) => `${n ? `${n}님, ` : ''}새 이메일 주소로 변경하기 위한 확인 코드입니다. 아래 코드를 입력해 주세요.`,
    codeTtl: (m) => `이 코드는 ${m}분 동안 유효합니다. 본인이 요청한 게 아니면 이 메일을 무시하세요.`,
  },
  en: {
    resetSubject: 'Reset your PlanQ password', resetTitle: 'Reset your password',
    resetHead: (n) => `${n ? `Hi ${n}` : 'Hi there'}, let's reset your password`,
    resetLead: 'Click the button below to set a new password. If you didn\'t ask for this, you can ignore this email.',
    resetCta: 'Reset password',
    validMin: (m) => `This link is valid for <b>${m} minutes</b>.`,
    verifySubject: 'Verify your email for PlanQ', verifyTitle: 'Verify your email',
    verifyHead: (n) => `${n ? `Hi ${n}` : 'Hi there'}, welcome to PlanQ`,
    verifyLead: 'Click the button below to verify your email address.',
    verifyCta: 'Verify email',
    validHours: (h) => `This link is valid for <b>${h} hours</b>.`,
    codeTitle: 'Email change code', codeSubject: 'Your PlanQ email change code',
    codeLead: (n) => `${n ? `Hi ${n}, h` : 'H'}ere is the code to confirm your new email address. Enter it in PlanQ.`,
    codeTtl: (m) => `This code is valid for ${m} minutes. If you didn't ask for this, you can ignore this email.`,
  },
};

function passwordResetEmailHtml({ name, resetUrl, ttlMinutes = 60, lang }) {
  const L = mailLang(lang); const T = ACCOUNT_MAIL_TEXT[L];
  const body = `
    <div style="font-size:18px;font-weight:700;color:#0F172A;line-height:1.4;">${escapeHtml(T.resetHead(name))}</div>
    <div style="margin-top:12px;font-size:14px;color:#475569;line-height:1.7;">
      ${escapeHtml(T.resetLead)}
    </div>
    <div style="margin-top:20px;text-align:center;">
      ${ctaButton(resetUrl, T.resetCta)}
    </div>
    <div style="margin-top:18px;font-size:12px;color:#94A3B8;line-height:1.6;">
      ${T.validMin(Number(ttlMinutes))}
    </div>
    ${fallbackLink(resetUrl, L)}`;
  return emailWrap({ title: T.resetTitle, body, lang: L });
}

async function sendPasswordResetEmail({ to, name, resetToken, ttlMinutes = 60, lang }) {
  if (!to || !resetToken) return false;
  const resetUrl = `${APP_URL}/reset-password/${resetToken}`;
  return sendEmail({
    to, subject: ACCOUNT_MAIL_TEXT[mailLang(lang)].resetSubject,
    html: passwordResetEmailHtml({ name, resetUrl, ttlMinutes, lang }),
    template: 'password_reset',
  });
}

// ═══════════════════════════════════════════════════════════════
// 10. 회원가입 이메일 인증 (signup verify)
// ═══════════════════════════════════════════════════════════════
function signupVerifyEmailHtml({ name, verifyUrl, ttlHours = 72, lang }) {
  const L = mailLang(lang); const T = ACCOUNT_MAIL_TEXT[L];
  const body = `
    <div style="font-size:18px;font-weight:700;color:#0F172A;line-height:1.4;">${escapeHtml(T.verifyHead(name))}</div>
    <div style="margin-top:12px;font-size:14px;color:#475569;line-height:1.7;">
      ${escapeHtml(T.verifyLead)}
    </div>
    <div style="margin-top:20px;text-align:center;">
      ${ctaButton(verifyUrl, T.verifyCta)}
    </div>
    <div style="margin-top:18px;font-size:12px;color:#94A3B8;line-height:1.6;">
      ${T.validHours(Number(ttlHours))}
    </div>
    ${fallbackLink(verifyUrl, L)}`;
  return emailWrap({ title: T.verifyTitle, body, lang: L });
}

async function sendSignupVerifyEmail({ to, name, verifyToken, ttlHours = 72, lang }) {
  if (!to || !verifyToken) return false;
  const verifyUrl = `${APP_URL}/verify-email/${verifyToken}`;
  return sendEmail({
    to, subject: ACCOUNT_MAIL_TEXT[mailLang(lang)].verifySubject,
    html: signupVerifyEmailHtml({ name, verifyUrl, ttlHours, lang }),
    template: 'signup_verify',
  });
}

// ═══════════════════════════════════════════════════════════════
// 11. 미읽음 알림 이메일 에스컬레이션 (push silent-drop 안전망)
//   push 가 OS/브라우저/푸시중계 구간에서 201 받고도 기기에 안 뜨는 경우를 위한 백업.
//   unreadEscalationCron 이 일정 시간 미읽음 알림을 모아 1통으로 발송.
// ═══════════════════════════════════════════════════════════════
// ★ 2026-09-14 (Irene: *"메일 폼이 메시지 알림은 제대로 나오고 다른 것도 제대로 나오는데
//   … 이 메일이 반응형 이상했었어."*)
//   왜 **이 메일만** 이상했나 — 다른 알림 메일의 본문은 우리가 쓴 짧은 문구다. 그런데 이 메일은
//   **채팅 메시지 원문**을 그대로 싣는다. 거기에 공백 없는 긴 URL 이 들어오면(신고 메일의
//   vittz.co.kr 쿼리스트링) 그 한 줄이 최소폭이 되어 봉투를 밀어낸다.
//   공용 래퍼의 word-break 가 이미 막지만(봉투는 안 밀린다), **읽기에도 나쁘다** — 본문 절반이
//   추적 파라미터다. 그래서 표시용으로만 축약한다(원문은 앱에서 본다).
function shortenLongTokens(text, max = 60) {
  return String(text || '').replace(/\S{61,}/g, (tok) => {
    // URL 이면 사람이 알아볼 앞부분 + 끝만 남긴다. 아니면 가운데를 접는다.
    const m = /^(https?:\/\/)?([^/?#]+)(.*)$/.exec(tok);
    if (m && m[2] && m[2].includes('.')) {
      const host = m[2].replace(/^www\./, '');
      const rest = (m[3] || '').split('?')[0];
      const head = `${host}${rest}`;
      return head.length > max ? `${head.slice(0, max)}…` : `${head}…`;
    }
    return `${tok.slice(0, max)}…`;
  });
}

function unreadNotificationEmailHtml({ name, items, count, workspaceName, lang }) {
  const en = mailLang(lang) === 'en';
  const rows = (items || []).map((it) => `
    <div style="padding:12px 14px;border:1px solid #E2E8F0;border-radius:10px;margin-bottom:8px;text-align:left;">
      <div style="font-weight:700;font-size:14px;color:#0F172A;line-height:1.4;word-break:break-word;overflow-wrap:anywhere;">${escapeHtml(shortenLongTokens(it.title || ''))}</div>
      ${it.body ? `<div style="margin-top:4px;font-size:13px;color:#475569;line-height:1.6;word-break:break-word;overflow-wrap:anywhere;">${escapeHtml(shortenLongTokens(String(it.body)).slice(0, 160))}</div>` : ''}
    </div>`).join('');
  const more = Math.max(0, (count || 0) - (items || []).length);
  // 본문은 '실제 알림 내용'을 최상단에 — 안내 보일러플레이트는 하단 작은 글씨로 강등
  //   (모바일에서 긴 안내문이 실내용을 밀어내던 문제 fix)
  const body = `
    ${workspaceName ? `<div style="font-size:11px;font-weight:700;color:#0D9488;text-transform:uppercase;letter-spacing:0.4px;margin-bottom:8px;">${escapeHtml(workspaceName)}</div>` : ''}
    <div style="font-size:18px;font-weight:700;color:#0F172A;line-height:1.4;">${escapeHtml(en ? `${name ? `Hi ${name}` : 'Hi there'}, you have ${count} unread notification${count === 1 ? '' : 's'}` : `${name || '안녕하세요'}님, 확인하지 않은 알림이 ${count}건 있습니다`)}</div>
    <div style="margin-top:16px;">${rows}</div>
    ${more > 0 ? `<div style="font-size:13px;color:#64748B;">${en ? `and ${more} more` : `외 ${more}건`}</div>` : ''}
    <div style="margin-top:20px;text-align:center;">${ctaButton(`${APP_URL}/talk`, en ? 'Open PlanQ' : 'PlanQ에서 확인')}</div>
    <div style="margin-top:18px;font-size:12px;color:#94A3B8;line-height:1.6;">${en ? 'You may have missed the app notification, so we sent it by email too.' : '앱 알림을 못 받으셨을 수 있어 메일로도 보내드렸어요.'}</div>`;
  // 미리보기(preheader) = 실제 첫 알림 제목 우선 — 안내 보일러플레이트가 미리보기줄을 잠식하지 않게
  const firstTitle = (items && items[0] && items[0].title) ? String(items[0].title).trim() : '';
  const preheader = firstTitle
    ? (count > 1 ? (en ? `${firstTitle} and ${count - 1} more` : `${firstTitle} 외 ${count - 1}건`) : firstTitle)
    : (en ? `${count} unread notifications` : `확인하지 않은 알림 ${count}건`);
  return emailWrap({ title: en ? 'Unread notifications' : '확인하지 않은 알림', body, preheader, lang });
}

async function sendUnreadNotificationEmail({ to, name, items, count, workspaceName, businessId, lang }) {
  const en = mailLang(lang) === 'en';
  if (!to) return false;
  // 제목만으로 무슨 알림인지 유추 가능하게 — 첫 알림 제목을 노출 (없으면 일반 문구 fallback)
  //   접두어는 subjectPrefix 단일 원천 재사용 — 워크스페이스 맥락이면 [워크스페이스명], 없으면 **없음** (#149 · #425).
  const first = (items && items[0] && items[0].title) ? String(items[0].title).trim() : '';
  const subject = first
    ? (count > 1
        ? `${subjectPrefix(workspaceName)} ${first} ${en ? `and ${count - 1} more` : `외 ${count - 1}건`}`
        : `${subjectPrefix(workspaceName)} ${first}`)
    : `${subjectPrefix(workspaceName)} ${en ? `${count} unread notifications` : `확인하지 않은 알림 ${count}건`}`;
  return sendEmail({
    to, subject,
    html: unreadNotificationEmailHtml({ name, items, count, workspaceName, lang }),
    businessId: businessId || null,   // EmailLog 워크스페이스 귀속
    template: 'unread_escalation', relatedEntityType: 'notification',
  });
}

// ═══════════════════════════════════════════════════════════════
// 처리방침 개정 고지 (2026-10-18 — 랜딩 마케팅 측정, docs/MARKETING_TRACKING_DESIGN.md §10)
//   처리방침 10조 개정 안내 메일(2026-10-20 Irene «회원 메일은 보낼 필요 없어» — 10조를 «서비스 공지» 로 고쳤고 이 메일은 쓰지 않는다. 필요할 때만). 보내는 문은 scripts/send-policy-notice.js 하나(미리보기 기본).
//   법령상 고지라 수신 동의와 무관하게 보낸다 — 본문이 그 사실을 말한다.
// ═══════════════════════════════════════════════════════════════
const POLICY_NOTICE = {
  ko: {
    subject: '개인정보처리방침 개정 안내 (2026년 10월 28일 시행)',
    hello: (n) => `${n}님, 안녕하세요.`,
    lead: 'PlanQ 개인정보처리방침이 2026년 10월 28일부터 아래와 같이 바뀝니다.',
    items: [
      '공개 소개 페이지(소개·요금제·문의 등)와 회원가입 화면에서 방문 통계(Google Analytics)와 광고 성과 측정(Meta 픽셀) 도구를 사용합니다.',
      '로그인한 뒤의 서비스 화면, 공유 링크, 모바일 앱에서는 사용하지 않으며, 업무 데이터·이름·이메일은 이 도구들로 보내지 않습니다.',
      '이 도구들의 데이터는 미국에 있는 Google·Meta 로 전송됩니다(국외 이전).',
      '사이트 하단 «쿠키 설정»에서 언제든 끌 수 있습니다. 브라우저 언어가 한국어가 아니고 한국 시간대도 아니면 허용하기 전에는 싣지 않습니다.',
    ],
    cta: '개정된 처리방침 보기',
    legal: '이 메일은 개인정보 보호법에 따른 처리방침 변경 고지로, 수신 동의 여부와 관계없이 보내드립니다.',
  },
  en: {
    subject: 'Privacy Policy update (effective October 28, 2026)',
    hello: (n) => `Hello ${n},`,
    lead: 'Our Privacy Policy changes as follows from October 28, 2026.',
    items: [
      'On our public pages (overview, pricing, contact, etc.) and the sign-up screen we use visit statistics (Google Analytics) and ad measurement (Meta Pixel) tools.',
      'They are not used inside the service after you log in, on shared links, or in the mobile apps, and no work data, names or email addresses are sent to them.',
      'Data from these tools is sent to Google and Meta in the United States (overseas transfer).',
      'You can turn them off at any time under «Cookie settings» at the bottom of the site. If your browser language is not Korean and you are not in the Korea time zone, nothing is loaded until you allow it.',
    ],
    cta: 'Read the updated policy',
    legal: 'This is a legally required notice of a privacy policy change and is sent regardless of your email preferences.',
  },
};
function policyNoticeEmailHtml({ name, lang }) {
  const c = POLICY_NOTICE[lang === 'en' ? 'en' : 'ko'];
  const url = `${APP_URL}/privacy`;
  const body = `
    <div style="font-size:16px;font-weight:700;color:#0F172A;line-height:1.5;">${escapeHtml(c.hello(name || (lang === 'en' ? 'there' : '회원')))}</div>
    <div style="margin-top:12px;font-size:14px;color:#475569;line-height:1.7;">${escapeHtml(c.lead)}</div>
    <ul style="margin:12px 0 0;padding-left:18px;font-size:14px;color:#334155;line-height:1.7;">
      ${c.items.map((it) => `<li style="margin-bottom:6px;">${escapeHtml(it)}</li>`).join('')}
    </ul>
    <div style="margin-top:20px;">${ctaButton(url, c.cta)}</div>
    ${fallbackLink(url, lang)}
    <div style="margin-top:18px;font-size:12px;color:#94A3B8;line-height:1.6;">${escapeHtml(c.legal)}</div>`;
  return emailWrap({ title: c.subject, body, lang });
}
async function sendPolicyNoticeEmail({ to, name, lang, userId }) {
  if (!to) return false;
  const c = POLICY_NOTICE[lang === 'en' ? 'en' : 'ko'];
  return sendEmail({
    to, subject: c.subject, html: policyNoticeEmailHtml({ name, lang }),
    template: 'policy_notice_2026_10', relatedEntityType: 'user', relatedEntityId: userId || null,
  });
}

// ═══════════════════════════════════════════════════════════════
// 이용약관 개정 고지 (2026-10-22 — 조직 0단계, 제10조 «퇴사 시 업무 인수인계»)
//   약관 제13조 «시행 7일 전 서비스 공지 및 이메일로 안내 · 중요 변경 30일 전». Irene 2026-10-22 «권고대로»(메일도 보냄).
//   보내는 문은 services/termsNotice 하나 — 배포 때 약관 버전을 올리는 그 순간 같이 나간다(scripts/migrate-terms-handover.js).
//   법령상 고지라 수신 동의와 무관하게 보낸다 — 본문이 그 사실을 말한다.
// ═══════════════════════════════════════════════════════════════
const TERMS_NOTICE = {
  ko: {
    subject: (d) => `이용약관 개정 안내 (${d} 시행)`,
    hello: (n) => `${n}님, 안녕하세요.`,
    lead: (d) => `PlanQ 이용약관이 ${d}부터 아래와 같이 바뀝니다.`,
    items: [
      '워크스페이스에서 제외되면(퇴사 등) 그 워크스페이스에서 맡고 있던 아직 끝나지 않은 업무(본인만 보기로 둔 업무 포함)는 워크스페이스 대표가 지정한 인수자에게 넘어갈 수 있습니다(제10조).',
      '문서·파일·메모 등 그 밖의 자료는 넘기지 않습니다.',
      '다음에 로그인하면 바뀐 약관에 동의하는 창이 한 번 뜹니다. 동의하지 않으면 이용을 중단할 수 있습니다(제13조).',
    ],
    // 버전마다 바뀐 조항이 다르다 — 없으면 위 items(1.2 인수인계)로 떨어진다.
    itemsByVersion: {
      '1.3': [
        'PlanQ 는 사업자(1인 사업자 포함)·법인·단체 등 조직의 업무용 서비스입니다. 서비스는 업무 목적으로만 제공되며, 개인·가족 등 소비자 용도의 서비스나 요금제는 없습니다(제1조).',
        '워크스페이스를 만들 때는 상호·업종 등 사업 정보를 정확하게 입력해 주세요. 사업 목적이 아닌 이용이 확인되면 이용이 제한되거나 해지될 수 있습니다(제2조). 워크스페이스에 초대된 멤버·고객은 그 워크스페이스의 업무 범위에서 그대로 이용하시면 됩니다.',
        '이미 PlanQ 를 쓰고 계신 분께는 2026-12-23 부터, 새로 워크스페이스를 만드는 경우에는 2026-11-23 부터 적용됩니다.',
      ],
    },
    // itemsByVersion 끝에 붙는 마지막 줄 — 재동의 창이 실제로 뜰 때만 «창이 뜹니다» 라고 쓴다(약관 버전을 안 올리는 경로가 있다 · Fable 11-16)
    reacceptYes: '다음에 로그인하면 바뀐 약관에 동의하는 창이 한 번 뜹니다. 동의하지 않으면 이용을 중단할 수 있습니다(제13조).',
    reacceptNo: '바뀐 약관에 동의하지 않으면 시행일 전까지 이용을 중단할 수 있습니다(제13조).',
    cta: '바뀐 이용약관 보기',
    legal: '이 메일은 이용약관 변경 고지로, 수신 동의 여부와 관계없이 보내드립니다.',
  },
  en: {
    subject: (d) => `Terms of Service update (effective ${d})`,
    hello: (n) => `Hello ${n},`,
    lead: (d) => `Our Terms of Service change as follows from ${d}.`,
    items: [
      'If you are removed from a workspace (for example, when you leave the team), your unfinished tasks in that workspace — including tasks set to “Only me” — may be handed over to a successor chosen by the workspace owner (Article 10).',
      'Other materials such as documents, files and memos are not handed over.',
      'The next time you log in, you will be asked once to agree to the updated Terms. If you do not agree, you may stop using the service (Article 13).',
    ],
    itemsByVersion: {
      '1.3': [
        'PlanQ is a work service for businesses (including sole proprietors), companies and organizations. It is provided only for business purposes, and there is no service or plan for personal, household or family (consumer) use (Article 1).',
        'When you create a workspace, please enter accurate business information such as the business name and industry. If use for non-business purposes is identified, use may be restricted or terminated (Article 2). Members and clients invited to a workspace can keep using it within that workspace’s business scope.',
        'These changes apply from 2026-12-23 for existing users, and from 2026-11-23 for workspaces newly created.',
      ],
    },
    reacceptYes: 'The next time you log in, you will be asked once to agree to the updated Terms. If you do not agree, you may stop using the service (Article 13).',
    reacceptNo: 'If you do not agree to the updated Terms, you may stop using the service before they take effect (Article 13).',
    cta: 'Read the updated Terms',
    legal: 'This is a notice of a change to our Terms of Service and is sent regardless of your email preferences.',
  },
};
function termsNoticeEmailHtml({ name, lang, effectiveOn, version, reaccept = true }) {
  const c = TERMS_NOTICE[lang === 'en' ? 'en' : 'ko'];
  const byVer = version && c.itemsByVersion && c.itemsByVersion[version];
  const items = byVer ? [...byVer, reaccept ? c.reacceptYes : c.reacceptNo] : c.items;
  const url = `${APP_URL}/terms`;
  const body = `
    <div style="font-size:16px;font-weight:700;color:#0F172A;line-height:1.5;">${escapeHtml(c.hello(name || (lang === 'en' ? 'there' : '회원')))}</div>
    <div style="margin-top:12px;font-size:14px;color:#475569;line-height:1.7;">${escapeHtml(c.lead(effectiveOn))}</div>
    <ul style="margin:12px 0 0;padding-left:18px;font-size:14px;color:#334155;line-height:1.7;">
      ${items.map((it) => `<li style="margin-bottom:6px;">${escapeHtml(it)}</li>`).join('')}
    </ul>
    <div style="margin-top:20px;">${ctaButton(url, c.cta)}</div>
    ${fallbackLink(url, lang)}
    <div style="margin-top:18px;font-size:12px;color:#94A3B8;line-height:1.6;">${escapeHtml(c.legal)}</div>`;
  return emailWrap({ title: c.subject(effectiveOn), body, lang });
}
async function sendTermsNoticeEmail({ to, name, lang, userId, effectiveOn, template, version, reaccept = true }) {
  if (!to) return false;
  const c = TERMS_NOTICE[lang === 'en' ? 'en' : 'ko'];
  return sendEmail({
    to, subject: c.subject(effectiveOn), html: termsNoticeEmailHtml({ name, lang, effectiveOn, version, reaccept }),
    template, relatedEntityType: 'user', relatedEntityId: userId || null,
  });
}

module.exports = {
  sendTrialRefundDoneEmail,
  MAIL_FONT_STACK, emailWrap, escapeHtml, mailLang,   // 따로 둔 메일 모듈(loginCodeMail)이 같은 껍데기를 쓴다
  sendEmail, getPlatform, emailSendingDisabled, mailSendingOff, systemFromAddress, isSingleAddress,
  deliverClientNotice, ctaButton,
  sendEventInviteEmail,
  sendInviteEmail, normalizeInviteMessage, sendPostShareEmail, sendEntityShareEmail, buildSignatureRequestEmail, sendSignatureRequestEmail, sendSignatureOtpEmail,
  sendSurveyInviteEmail,
  sendInvoiceEmail, sendPaymentReminderEmail, sendReceiptIssuedEmail, sendReceiptCorrectionEmail, sendVerificationCodeEmail,
  sendUnreadNotificationEmail,
  resolveRecipientLang, sendGuestVerifyCodeEmail, sendGuestReplyNotifyEmail, sendGuestBookingEmail, sendGuestLinkEmail,
  sendWorkspaceInquiryAckEmail,
  sendBillingInstructionEmail,
  sendInquiryReceivedEmail,
  sendInquiryReplyEmail,
  inquiryReplySubject,
  sendDiagnosisResultEmail,
  sendNotificationEmail,
  sendPasswordResetEmail,
  sendPolicyNoticeEmail, policyNoticeEmailHtml,
  sendTermsNoticeEmail, termsNoticeEmailHtml,
  sendSignupVerifyEmail,
  getPlanqBankInfo,
  invalidatePlatformCache,  // admin 라우트가 PUT 후 호출
  emailBlockReason,         // Q Mail 발송(emailSend) 수신자 검증 재사용
  getLogoAttachment,        // #370 — 수신 첨부가 '우리 로고인지' 판정할 때 바이트 수 원천으로 쓴다
  LOGO_CID,
  // 회귀 검사용(scripts/check-mail-lang.js) — 본문 HTML 만 만든다, 보내지 않는다
  _mailLangTest: { mailLang, billingInstructionEmailHtml, passwordResetEmailHtml, signupVerifyEmailHtml, verificationCodeEmailHtml, inviteEmailHtml, unreadNotificationEmailHtml, notificationEmailHtml, invoiceEmailHtml, paymentReminderEmailHtml, receiptIssuedEmailHtml, receiptCorrectionEmailHtml },
};
