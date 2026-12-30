// 노션 데이터베이스 → Q docs 표 칸·값 — 순수 변환 (docs/NOTION_IMPORT_DESIGN.md §6)
//   Q docs 표에 없는 종류(관계·계산식·롤업·사람)는 **그 순간의 값을 글자로** 넣는다. 칸 종류를 새로 만들지 않는다.
const { plain, fileRefOf } = require('./blocks');

const DIRECT = { rich_text: 'longtext', number: 'number', checkbox: 'checkbox', url: 'url', email: 'email', phone_number: 'phone', select: 'select', status: 'select', multi_select: 'multi_select', files: 'attach', unique_id: 'text', created_time: 'datetime', last_edited_time: 'datetime' };
const CHANGED = { relation: 'relation', formula: 'formula', rollup: 'formula', people: 'people', created_by: 'people', last_edited_by: 'people' };
const NO_VALUE = new Set(['button']);   // 값이 없는 칸 — 만들지 않고 unsupported 로 센다
const MAX_ROWS = 5000;

const dateText = (d) => (d ? `${d.start || ''}${d.end ? ` ~ ${d.end}` : ''}` : '');
// 노션은 UTC 로 준다 → 워크스페이스 시간대의 'YYYY-MM-DDTHH:MM'(표의 날짜·시간 칸 모양)
const localDateTime = (s, tz) => (s ? new Intl.DateTimeFormat('sv-SE', { timeZone: tz || 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(s)).replace(' ', 'T') : '');
const personName = (p) => p?.name || '';

/** 칸 정의 — 제목 칸이 맨 앞. @returns {{ columns, props:[{ id, name, type, col }], reasons }} */
function columnsOf(properties, newId) {
  const reasons = {};
  const props = [];
  const entries = Object.entries(properties || {}).sort(([, a], [, b]) => (b.type === 'title') - (a.type === 'title'));
  for (const [name, p] of entries) {
    if (NO_VALUE.has(p.type)) { reasons.unsupported_blocks = (reasons.unsupported_blocks || 0) + 1; continue; }
    const why = CHANGED[p.type];
    if (why) reasons[why] = (reasons[why] || 0) + 1;
    const col = { id: newId(), name: String(p.name || name).slice(0, 100), type: p.type === 'title' ? 'text' : p.type === 'date' ? 'date' : (DIRECT[p.type] || 'text'), order: props.length };
    const opts = p.select?.options || p.multi_select?.options || p.status?.options;
    if (opts) col.options = opts.map((o) => o.name);
    props.push({ id: p.id, name: p.name || name, type: p.type, col });
  }
  return { columns: props.map((p) => p.col), props, reasons };
}

/** 노션 값 하나 → 글자(관계·계산식 포함). titleOf(pageId) 로 관계 제목을 찾는다. */
function asText(v, titleOf) {
  if (!v) return '';
  switch (v.type) {
    case 'title': case 'rich_text': return plain(Array.isArray(v[v.type]) ? v[v.type] : [v[v.type]]);
    case 'number': return v.number == null ? '' : String(v.number);
    case 'select': case 'status': return v[v.type]?.name || '';
    case 'multi_select': return (v.multi_select || []).map((o) => o.name).join(', ');
    case 'date': return dateText(v.date);
    case 'checkbox': return v.checkbox ? '✓' : '';
    case 'url': case 'email': case 'phone_number': case 'created_time': case 'last_edited_time': return v[v.type] || '';
    case 'people': return (Array.isArray(v.people) ? v.people : [v.people]).map(personName).filter(Boolean).join(', ');
    case 'created_by': case 'last_edited_by': return personName(v[v.type]);
    case 'relation': return (Array.isArray(v.relation) ? v.relation : [v.relation]).map((r) => titleOf(r?.id) || '').filter(Boolean).join(', ');
    case 'unique_id': return v.unique_id ? `${v.unique_id.prefix ? `${v.unique_id.prefix}-` : ''}${v.unique_id.number ?? ''}` : '';
    case 'formula': { const f = v.formula || {}; return f.type === 'date' ? dateText(f.date) : f.type === 'boolean' ? (f.boolean ? '✓' : '') : f[f.type] == null ? '' : String(f[f.type]); }
    case 'rollup': { const r = v.rollup || {}; return r.type === 'array' ? (r.array || []).map((x) => asText(x, titleOf)).filter(Boolean).join(', ') : r.type === 'date' ? dateText(r.date) : r[r.type] == null ? '' : String(r[r.type]); }
    case 'place': return v.place?.name || v.place?.address || '';
    case 'verification': return v.verification?.state || '';
    default: return '';
  }
}

/** 값 하나 → 표 칸에 넣을 값. 파일 칸은 부르는 쪽이 채운다(undefined). 빈 값은 undefined. */
function cellOf(prop, v, titleOf, tz) {
  if (!v) return undefined;
  switch (prop.type) {
    case 'number': return v.number == null ? undefined : v.number;
    case 'checkbox': return !!v.checkbox;
    case 'multi_select': return v.multi_select?.length ? v.multi_select.map((o) => o.name) : undefined;
    case 'created_time': case 'last_edited_time': return localDateTime(v[prop.type], tz) || undefined;
    case 'files': return undefined;
    default: return asText(v, titleOf) || undefined;
  }
}

/** 끝나는 날이나 시각이 있는 날짜 — 표의 날짜 칸에 못 담는다 → 그 칸은 글자 칸으로(조용히 버리지 않는다) */
const isWideDate = (d) => !!d && (!!d.end || String(d.start).length > 10);

const filesOf = (v) => (v?.files || []).map(fileRefOf).filter(Boolean);
const titleOfRow = (page) => { const t = Object.values(page?.properties || {}).find((p) => p.type === 'title'); return t ? plain(t.title) : ''; };

module.exports = { columnsOf, cellOf, asText, isWideDate, filesOf, titleOfRow, MAX_ROWS };
