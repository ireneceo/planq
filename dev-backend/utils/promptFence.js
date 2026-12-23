// 외부 글(파일·메일)을 모델에 보일 때 쓰는 울타리 한 벌 (2026-12-23 — services/cueFiles 에서 뽑았다).
//   요청마다 다른 난수 꼬리표라 본문이 울타리를 닫고 «지시» 인 척할 수 없다. scrub 은 이름·본문 속 울타리 흉내를 없앤다.
const crypto = require('crypto');
function makeFence() {
  const tag = crypto.randomBytes(6).toString('hex');
  return {
    open: `<<<FILE-${tag} 본문 시작>>>`, close: `<<<FILE-${tag} 본문 끝>>>`,
    scrub: (s) => String(s || '').split(tag).join('·').replace(/<<</g, '‹‹‹').replace(/>>>/g, '›››'),
  };
}
/** 한 줄 이름용 — 줄바꿈으로 새 줄(가짜 안내)을 만들지 못하게 */
const scrubName = (s) => String(s || '').replace(/\s+/g, ' ').replace(/<<</g, '‹‹‹').replace(/>>>/g, '›››').replace(/[«»]/g, '"').slice(0, 200);
module.exports = { makeFence, scrubName };
