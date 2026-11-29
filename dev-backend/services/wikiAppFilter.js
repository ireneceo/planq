// services/wikiAppFilter.js — 앱(iOS/Android) 안에서 보이는 Q위키 글 거르기 (2026-11-29)
//   왜: App Store 3.1.3(f) — 앱 안에는 가격·요금제·체험·구독 결제 안내를 두지 않는다(Fable 판정 가, docs/APPSTORE_SUBMISSION_PREP.md §9).
//     위키 글 상당수가 본문 한두 줄에 요금·체험을 섞어 쓴다(실측 11-29: 플레이북·FAQ·휴지통·Cue 소개 …).
//     글을 고치지 않고, 앱에서 부를 때(?app=1)만 그런 글을 목록·검색·상세·«이 화면에서»·관련 글에서 뺀다. 웹은 그대로.
//   판정은 이 파일 한 곳. 새 위키 화면이 글을 부르면 isAppRequest + hiddenInApp 을 같이 쓴다.
'use strict';

// «플랜큐» 는 브랜드라 거르지 않는다. 고객 청구(Q Bill «결제 확인») 는 3.1.3(e) 실물 용역 대금이라 대상이 아니다 —
//   «결제» 낱말만으로는 거르지 않고, 구독·요금·체험 쪽 낱말만 본다.
const PRICING_RE = /구독|요금|플랜(?!큐)|체험|업그레이드|스타터|Starter|Basic|Enterprise|\bPro\b|애드온|add-on|9,900|39,000|79,000|pricing|subscription|\btrial|upgrade|\bplans?\b/i;

const isAppRequest = (req) => String((req && req.query && req.query.app) || '') === '1';

function textOf(a) {
  const g = (k) => (a && typeof a.get === 'function' ? a.get(k) : a && a[k]);
  return ['title_ko', 'title_en', 'summary_ko', 'summary_en', 'body_ko', 'body_en']
    .map((k) => { const v = g(k); return v == null ? '' : (typeof v === 'string' ? v : JSON.stringify(v)); })
    .join(' ');
}

const hiddenInApp = (article) => PRICING_RE.test(textOf(article));

module.exports = { isAppRequest, hiddenInApp, PRICING_RE };
