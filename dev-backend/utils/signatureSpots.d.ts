// signatureSpots.js 의 타입 — 화면(dev-frontend)이 빌드 때 가져온다.
declare const api: {
  defaultSignatureSpots(): Array<{ type: 'signatureField'; attrs: { slot: number; party: 'us' | 'them'; label: null; item: 'sign' | 'date' } }>;
};
export default api;
