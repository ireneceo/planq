const { appUrl } = require('../../utils/appUrl');
// 인사이트 글 SNS 발송 — 채널 목록 한 벌 (docs/SNS_PUBLISH_DESIGN.md §0·§3).
//   화면(채널 카드·글 패널 칸 순서)과 서버(소재 만들기·전이 판정)가 같은 목록을 읽는다.
//   mode 'auto' = 계정 연결 후 예약 자동 발송(단계 2) · 'semi' = 사람이 원고를 복사해 직접 올린다(반자동).
//   maxChars 는 각 채널 본문 상한(공식 한도보다 약간 보수적으로) — 넘으면 저장은 되지만 화면이 경고한다.

//   langs(2026-12-13 · docs/SNS_LANG_CAROUSEL_DESIGN.md §2.1) = 이 채널이 받는 언어. 유튜브 ['ko'] = Irene 결정 1 의 A(영어 영상 없음 — C 가 되면 이 줄만 풂).
//   carousel = 카드 여러 장을 한 게시물로(§3.3 — threads·instagram·linkedin · 반자동 naver 는 «전체 내려받기» 가 여러 장).
//   replyLink = 본문 게시 뒤 첫 답글로 링크를 달 수 있는 채널(§3.5 — threads·linkedin).
const CHANNELS = [
  { provider: 'linkedin', mode: 'auto', maxChars: 3000, kind: 'carousel', linkInBody: false, langs: ['ko', 'en'], carousel: true, replyLink: true },
  { provider: 'facebook', mode: 'auto', maxChars: 5000, kind: 'carousel', linkInBody: true, langs: ['ko'] },
  { provider: 'instagram', mode: 'auto', maxChars: 2200, kind: 'carousel', linkInBody: false, langs: ['ko', 'en'], carousel: true },
  // Threads — Irene 10-21 «스레드 꼭 넣어줘»
  { provider: 'threads', mode: 'auto', maxChars: 500, kind: 'carousel', linkInBody: true, langs: ['ko', 'en'], carousel: true, replyLink: true },
  // YouTube — 영상 공방의 완성본을 올리는 채널(SNS_AUTOPILOT §2.4). videoOnly = 인사이트 글 소재 만들기에 끼지 않는다 · dailyQuota = 계정당 하루 올리는 수
  { provider: 'youtube', mode: 'auto', maxChars: 5000, kind: 'video', linkInBody: false, videoOnly: true, dailyQuota: 6, langs: ['ko'] },
  { provider: 'naver', mode: 'semi', maxChars: 20000, kind: 'carousel', linkInBody: true, langs: ['ko'], carousel: true },
  { provider: 'kakao', mode: 'semi', maxChars: 1000, kind: 'image', linkInBody: true, langs: ['ko'] },
];

const BY_PROVIDER = Object.fromEntries(CHANNELS.map((c) => [c.provider, c]));

function channelOf(provider) { return BY_PROVIDER[provider] || null; }
function isSemi(provider) { return channelOf(provider)?.mode === 'semi'; }

function acceptsLang(provider, lang) { return !!(channelOf(provider) && (channelOf(provider).langs || ['ko']).includes(lang)); }

// 영상·SNS 가 보내는 도움말·상담 주소의 바깥 주소 — 유튜브 설명 끝 줄(youtubeUpload SITE)과 같은 고정값.
//   dev 에서도 planq.kr 로 만든다(올라간 설명·나간 게시물은 운영 주소여야 하고, 본문 주소 검사 urlProblem 도 planq.kr 만 통과).
const PUBLIC_SITE = 'https://planq.kr';

/** 무료 시작 상담 신청 + 채널 꼬리표 — 한국어 글의 링크는 전부 여기로(D150 · docs/marketing/scene/README.md 4절) */
function startCallUrl(source, campaign) {
  const u = new URL(`${PUBLIC_SITE}/start-call/`);
  u.searchParams.set('utm_source', String(source));
  u.searchParams.set('utm_medium', 'social');
  u.searchParams.set('utm_campaign', String(campaign).slice(0, 120));
  return u.toString();
}

/** 글 게시물의 링크 + utm — **서버가 만든다**(화면이 보낸 링크를 그대로 쓰지 않는다, 우리 도메인만).
 *   ko = 상담 신청(D150) · en = 종전대로 /en/insights/<slug>/ (영어 페이지가 있을 때만 부른다) */
function linkUrlFor(slug, provider, lang = 'ko') {
  if (lang !== 'en') return startCallUrl(provider, `insight_${slug}`);
  const origin = appUrl().replace(/\/+$/, '');
  const u = new URL(`${origin}/en/insights/${encodeURIComponent(slug)}/`);
  u.searchParams.set('utm_source', provider);
  u.searchParams.set('utm_medium', 'social');
  u.searchParams.set('utm_campaign', `insight_${slug}`.slice(0, 120));
  return u.toString();
}

/**
 * 그 기능 도움말 + utm — 영상 게시물·유튜브 설명의 «첫 링크»(docs/SNS_MARKETING_STRATEGY.md §3.8 · F5 S1).
 *   source = 채널 이름(threads·youtube …) · medium = social(SNS) | video(유튜브) · campaign = video_<기능>.
 *   기능 목록(featureCatalog)에 없는 key 면 null — 부르는 곳이 옛 링크(유튜브 주소)로 둔다.
 */
function guideUrlFor(featureKey, source, { medium = 'social' } = {}) {
  const FC = require('../video/featureCatalog');
  if (!FC.isFeatureKey(featureKey)) return null;
  const u = new URL(`${PUBLIC_SITE}/guide`);
  u.searchParams.set('category', featureKey);
  u.searchParams.set('utm_source', String(source || 'social'));
  u.searchParams.set('utm_medium', medium === 'video' ? 'video' : 'social');
  u.searchParams.set('utm_campaign', `video_${featureKey}`);
  return u.toString();
}

module.exports = { CHANNELS, channelOf, isSemi, linkUrlFor, startCallUrl, guideUrlFor, acceptsLang, PUBLIC_SITE };
