// 회사·고객 나라를 바꾸는 저장의 거절 — 서버 services/receiptCountryChange 409 를 화면까지 옮긴다 (2026-12-30)
export interface ReceiptImpact { removed: number; added: number }

export class SaveRefused extends Error {
  code: string;
  impact: ReceiptImpact | null;
  constructor(body: { code?: string; message?: string; impact?: ReceiptImpact } | null) {
    super(body?.message || 'save_failed');
    this.code = body?.code || '';
    this.impact = body?.impact || null;
  }
}
