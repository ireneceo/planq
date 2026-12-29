// 문서 본문에 적힌 계약자 이름을 찾는다 (2026-12-29) — 서명 요청 창이 «문서에서 찾은 이름» 으로 보여 주고, 사람이 눌러야 들어간다.
//   Irene: *"문서에 이미 계약자들 이름 있지만 따로 이름 안넣으면 그래도 가져올 수 없는데 그냥 옵션(선택)이더라"*
//   자동으로 채우지 않는다 — 어느 쪽 이름인지 글만 보고 확신할 수 없고, 틀린 이름이 계약서에 찍히면 되돌릴 수 없다.
type Node = { type?: string; text?: string; content?: Node[] };

const MAX = 6;
// «대표: 홍길동» · «성명 : 홍길동» · «상호: 한빛상사» · 표의 이름표 칸
const LABEL = /(?:대표이사|대표자|대표|성명|이름|담당자|상호|회사명|법인명|업체명|고객사|representative|company(?:\s*name)?|name)/.source;
const LABELED = new RegExp(`(?:^|[\\s(·|])${LABEL}(?:\\s*\\([^)]*\\))?\\s*[:：][^\\S\\n]*([^\\n|]+?)(?=\\s{2,}|[\\n|]|$)`, 'gi');
const LABEL_CELL = new RegExp(`^${LABEL}(?:\\s*\\([^)]*\\))?\\s*[:：]?$`, 'i');
// «갑: 한빛상사» · «을(홍길동)»
const PARTY = /(?:^|[\s"“'‘「«])[갑을병]\s*(?:[:：][^\S\n]*([^\n|,()]+?)(?=\s{2,}|[\n|,()]|$)|\(\s*([^)\n]{2,40})\s*\))/g;
// «한빛상사(이하 "갑")» · «주식회사 한빛(이하 갑)» · Acme Inc. (hereinafter "Client")
const HEREINAFTER = /((?:(?:주식회사|유한회사|\(주\)|㈜)\s*)?[^\s,"“”'‘’()]+(?:\s*(?:주식회사|\(주\)))?)\s*\(\s*이하(?!\s*(?:생략|동일|같))/g;
const HEREINAFTER_EN = /([A-Z][\w&'’.-]*(?:,?\s+[A-Z][\w&'’.-]*){0,4})\s*\((?:hereinafter|the\s+["“])/g;
// 역할 말은 이름이 아니다
const ROLE = /^(?:갑|을|병|수행사|발주사|발주자|수급인|도급인|위탁자|수탁자|임대인|임차인|매도인|매수인|서명|인|날인|name|company|client|contractor)$/i;

function clean(raw: string): string | null {
  const s = raw
    .replace(/\(\s*(?:인|서명|서명\s*또는\s*인|날인|sign|seal)\s*\).*$/i, '')
    .replace(/\s{2,}.*$/, '')                       // 밑줄 대신 빈칸으로 벌려 둔 뒤쪽
    .replace(/["“”'‘’«»「」]/g, '')
    .replace(/[\s,.;:/]+$/, '').trim();
  if (s.length < 2 || s.length > 40) return null;
  if (/_{2,}|\.{3,}|…|@|\d{3,}/.test(s) || ROLE.test(s)) return null;   // 빈 자리·전화·이메일·번호
  return /[가-힣A-Za-z]/.test(s) ? s : null;
}

/** 문서에 적힌 순서대로, 겹치지 않게 최대 6개 */
export function findContractNames(contentJson: unknown): string[] {
  let doc: Node | null = null;
  try { doc = typeof contentJson === 'string' ? JSON.parse(contentJson) : (contentJson as Node); } catch { return []; }
  if (!doc || typeof doc !== 'object') return [];
  const out: string[] = [];
  const add = (raw: string | undefined) => {
    const s = raw ? clean(raw) : null;
    if (s && out.length < MAX && !out.includes(s)) out.push(s);
  };
  const text = (n: Node): string => (n.type === 'text' ? n.text || '' : n.type === 'hardBreak' ? '\n' : (n.content || []).map(text).join(''));
  const scan = (line: string) => {
    const hits: Array<{ at: number; v: string }> = [];
    for (const re of [LABELED, PARTY, HEREINAFTER, HEREINAFTER_EN]) {
      for (const m of line.matchAll(re)) hits.push({ at: m.index ?? 0, v: m[1] || m[2] || '' });
    }
    hits.sort((a, b) => a.at - b.at).forEach((h) => add(h.v));
  };
  const walk = (n: Node) => {
    if (n.type === 'tableRow') {
      const cells = (n.content || []).map((c) => text(c).trim());
      cells.forEach((c, i) => { if (LABEL_CELL.test(c)) add(cells[i + 1]); else scan(c); });
      return;
    }
    if (n.type === 'paragraph' || n.type === 'heading') { text(n).split('\n').forEach(scan); return; }
    (n.content || []).forEach(walk);
  };
  walk(doc);
  return out;
}
