// 문서 끝에 넣는 기본 서명 자리 4칸 — 보내는 쪽(1·us)·받는 쪽(2·them) × 서명·서명일. (2026-12-23)
//   화면 «서명 자리 넣기»(components/Docs/SignatureSpotsStep.tsx addAtEnd)와 서버 «파일을 서명 문서로»(services/fileToDocument.js)가
//   **이 파일 하나**를 쓴다 — 두 벌이면 한쪽 문서만 서명 창에서 다르게 읽힌다(utils/pqPageBlocks.js 와 같은 방식, 타입은 옆 .d.ts).
const spot = (slot, party, item) => ({ type: 'signatureField', attrs: { slot, party, label: null, item } });
function defaultSignatureSpots() {
  return [spot(1, 'us', 'sign'), spot(1, 'us', 'date'), spot(2, 'them', 'sign'), spot(2, 'them', 'date')];
}
module.exports = { defaultSignatureSpots };
