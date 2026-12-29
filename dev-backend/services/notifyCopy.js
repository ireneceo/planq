// 알림 문구를 받는 사람 언어로 — notify()/notifyMany() 의 title·body·ctaLabel 에 넣는 한 벌 (2026-12-29).
//   문자열을 그대로 주면 언어가 영어인 사람에게도 한국어가 나간다(운영에서 실제로 그랬다).
//   tr(ko, en) 은 (lang) => … 함수를 돌려주고, notify() 가 받는 사람마다 그 사람 언어로 푼다.
//   사람이 쓴 글(업무명·댓글·사유·이름)은 번역하지 않고 두 문구에 그대로 끼운다.
//   검사: node scripts/guard-invariants.js --category=notifylang
const isEn = (lang) => /^en\b/i.test(String(lang || ''));
const tr = (ko, en) => (lang) => (isEn(lang) ? en : ko);

// 여러 곳이 쓰는 버튼
const CTA = {
  viewTask: tr('업무 보기', 'View task'),
  viewResult: tr('결과 확인', 'View result'),
  review: tr('검토하기', 'Review'),
  startRevision: tr('수정 시작', 'Start revision'),
  viewComment: tr('댓글 보기', 'View comment'),
  viewChat: tr('대화 보기', 'View conversation'),
  viewInvoice: tr('청구서 보기', 'View invoice'),
  viewProject: tr('프로젝트 보기', 'View project'),
  openDoc: tr('문서 열기', 'Open document'),
  billing: tr('결제 설정 열기', 'Open billing settings'),
  subscription: tr('구독 상태 보기', 'View subscription'),
};

// 증빙 이름 — kind 'cash' = 현금영수증, 그 밖 = 세금계산서
const receiptKindLabel = (kind) => (kind === 'cash' ? { ko: '현금영수증', en: 'Cash receipt' } : { ko: '세금계산서', en: 'Tax invoice' });

module.exports = { tr, isEn, CTA, receiptKindLabel };
