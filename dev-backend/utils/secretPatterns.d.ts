// secretPatterns.js 의 타입 — 화면(dev-frontend)이 빌드 때 가져온다(2026-12-17, docs/PLATFORM_SECURITY_DESIGN.md §5).
declare const api: {
  MASK: string;
  maskText(text: string): { text: string; masked: number };
  maskPrecise(text: string, put?: (value: string) => string): { text: string; masked: number };
  looksSecret(text: string | null | undefined): boolean;
  splitSecret(text: string | null | undefined): { label: string; value: string };
};
export default api;
