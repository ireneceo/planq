// 시험용 노션 서버 — 공식 문서(2026-03-11 판) 응답 모양을 흉내 낸다. 개발에서만(NOTION_API_BASE).
//   검색은 일부러 **빠뜨린다**(문서: «Search can't provide a complete inventory») · 429 를 가끔 낸다 · 파일은 Range 를 안다.
const http = require('http');

const uid = (n) => { const h = String(n).padStart(32, '0'); return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`; };
const rt = (s, a = {}, href = null) => ({ type: 'text', plain_text: s, href, text: { content: s, link: href ? { url: href } : null }, annotations: { bold: false, italic: false, strikethrough: false, underline: false, code: false, color: 'default', ...a } });
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

function createFake({ port, bigFile = 30 * 1024 * 1024, rowsCount = 230 } = {}) {
  const base = `http://127.0.0.1:${port}`;
  const now = new Date().toISOString(); const old = '2024-01-05T00:00:00.000Z';
  const pages = new Map(); const kids = new Map(); const dbs = new Map(); const sources = new Map(); const files = new Map();
  const stat = { calls: 0, writes: 0, revoked: [], tokens: 0, r429: 0, hidden: [] };
  const state = { token: 'fake-1', refresh: 'fake-r1', expired: false, dead: false, onCall: null, failFile: null, ws: null };
  let bid = 900000;
  const block = (type, data, children) => { const id = uid(bid += 1); if (children) kids.set(id, children); return { object: 'block', id, type, has_children: !!children, [type]: data }; };
  const p = (s, a) => block('paragraph', { rich_text: Array.isArray(s) ? s : [rt(s, a)] });
  const file = (name, buf) => { files.set(name, buf); return { type: 'file', file: { url: `${base}/files/${encodeURIComponent(name)}?sig=x`, expiry_time: now }, name }; };
  const page = (n, title, parent, blocks, { edited = now, props } = {}) => {
    const id = uid(n);
    pages.set(id, { object: 'page', id, created_time: old, last_edited_time: edited, in_trash: false, parent, url: `https://www.notion.so/${id.replace(/-/g, '')}`, properties: props || { title: { id: 'title', type: 'title', title: [rt(title)] } } });
    kids.set(id, blocks || []);
    return id;
  };
  const childPage = (id, title) => ({ object: 'block', id, type: 'child_page', has_children: true, child_page: { title } });

  // 시작 화면 → 규정집(깊이 2) → 세부 규정(깊이 3) · 빈 페이지 · 오래된 페이지 · 비밀번호 글
  const deep = page(3, '세부 규정', { type: 'page_id', page_id: uid(2) }, [p('세 번째 단계 본문'), block('quote', { rich_text: [rt('인용')] })]);
  const rules = page(2, '규정집', { type: 'page_id', page_id: uid(1) }, [
    block('heading_1', { rich_text: [rt('휴가 규정')], is_toggleable: false }),
    block('bulleted_list_item', { rich_text: [rt('연차')] }, [block('bulleted_list_item', { rich_text: [rt('반차 0.5일')] })]),
    block('bulleted_list_item', { rich_text: [rt('병가')] }),
    block('to_do', { rich_text: [rt('확인함')], checked: true }),
    block('toggle', { rich_text: [rt('접힌 제목')] }, [p('접힌 본문')]),
    block('callout', { rich_text: [rt('주의')], icon: { type: 'emoji', emoji: '⚠️' } }),
    childPage(deep, '세부 규정'),
  ]);
  const empty = page(4, '빈 페이지', { type: 'page_id', page_id: uid(1) }, []);
  const oldPage = page(5, '옛날 회의', { type: 'page_id', page_id: uid(1) }, [p('2024년 회의')], { edited: old });
  const secret = page(6, '계정 모음', { type: 'page_id', page_id: uid(1) }, [p('비밀번호: planq1234!')]);
  const dbId = uid(50); const dsId = uid(51); const linkedDb = uid(60);
  const root = page(1, '회사 위키', { type: 'workspace', workspace: true }, [
    p([rt('굵게', { bold: true }), rt(' 그리고 '), rt('빨강', { color: 'red' }), rt(' 링크', {}, `/${rules.replace(/-/g, '')}`)]),
    block('image', { ...file('로고.png', PNG), caption: [] }),
    block('file', { ...file('견적서.pdf', Buffer.from('%PDF-1.4 fake')), caption: [] }),
    block('file', { ...file('큰영상.mp4', bigFile), caption: [] }),
    block('file', { ...file('설치.exe', Buffer.from('MZ')), caption: [] }),
    block('file', { type: 'external', external: { url: 'https://drive.google.com/file/d/abc/view' }, name: '드라이브 자료', caption: [] }),
    block('bookmark', { url: 'https://example.com', caption: [] }),
    block('table', { table_width: 2, has_column_header: true, has_row_header: false }, [block('table_row', { cells: [[rt('이름')], [rt('값')]] }), block('table_row', { cells: [[rt('가')], [rt('1')]] })]),
    block('column_list', {}, [block('column', {}, [p('왼쪽')]), block('column', {}, [p('오른쪽')])]),
    block('code', { rich_text: [rt('const a = 1;')], language: 'javascript', caption: [] }),
    block('divider', {}), block('unsupported', { block_type: 'button' }),
    childPage(rules, '규정집'), childPage(empty, '빈 페이지'), childPage(oldPage, '옛날 회의'), childPage(secret, '계정 모음'),
    { object: 'block', id: dbId, type: 'child_database', has_children: false, child_database: { title: '고객 목록' } },
    { object: 'block', id: linkedDb, type: 'child_database', has_children: false, child_database: { title: '연결된 보기' } },
  ]);
  dbs.set(dbId, { object: 'database', id: dbId, title: [rt('고객 목록')], parent: { type: 'page_id', page_id: root }, last_edited_time: now, data_sources: [{ id: dsId, name: '고객 목록' }] });
  const schema = { 이름: { id: 'title', name: '이름', type: 'title', title: {} }, 상태: { id: 'st', name: '상태', type: 'status', status: { options: [{ name: '진행' }, { name: '끝' }] } }, 금액: { id: 'nm', name: '금액', type: 'number', number: {} }, 담당: { id: 'pp', name: '담당', type: 'people', people: {} }, 두배: { id: 'fm', name: '두배', type: 'formula', formula: {} }, 관련: { id: 'rl', name: '관련', type: 'relation', relation: {} }, 자료: { id: 'fl', name: '자료', type: 'files', files: {} }, 기간: { id: 'dt', name: '기간', type: 'date', date: {} } };
  sources.set(dsId, { object: 'data_source', id: dsId, title: [rt('고객 목록')], parent: { type: 'database_id', database_id: dbId }, database_parent: { type: 'page_id', page_id: root }, last_edited_time: now, in_trash: false, properties: schema });
  const rows = Array.from({ length: rowsCount }, (_, i) => {
    const id = page(1000 + i, `고객 ${i + 1}`, { type: 'data_source_id', data_source_id: dsId }, i === 0 ? [p('첫 고객 상담 기록')] : [], { props: {
      이름: { id: 'title', type: 'title', title: [rt(`고객 ${i + 1}`)] }, 상태: { id: 'st', type: 'status', status: { name: i % 2 ? '끝' : '진행' } }, 금액: { id: 'nm', type: 'number', number: i * 1000 },
      담당: { id: 'pp', type: 'people', people: [{ object: 'user', id: uid(7), name: '이디자' }] }, 두배: { id: 'fm', type: 'formula', formula: { type: 'number', number: i * 2000 } },
      관련: { id: 'rl', type: 'relation', relation: i === 1 ? [{ id: uid(1000) }] : [], has_more: false }, 자료: { id: 'fl', type: 'files', files: i === 0 ? [file('명함.png', PNG)] : [] }, 기간: { id: 'dt', type: 'date', date: i === 2 ? { start: '2026-01-01', end: '2026-01-05' } : null } } });
    return pages.get(id);
  });
  // 검색이 빠뜨리는 것 — 따라 내려가야만 나온다
  stat.hidden = [deep, secret];

  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      const u = new URL(req.url, base); const send = (code, j, h = {}) => { res.writeHead(code, { 'Content-Type': 'application/json', ...h }); res.end(JSON.stringify(j)); };
      const b = body ? JSON.parse(body) : {};
      if (u.pathname.startsWith('/files/')) {
        const f = files.get(decodeURIComponent(u.pathname.slice(7)));
        if (!f) { res.writeHead(403); return res.end(); }
        if (state.failFile && u.pathname.endsWith(encodeURIComponent(state.failFile)) && !req.headers.range) { state.failFile = null; res.writeHead(500); return res.end(); }
        const size = typeof f === 'number' ? f : f.length;
        if (req.headers.range) { res.writeHead(206, { 'Content-Range': `bytes 0-0/${size}`, 'Content-Length': 1 }); return res.end('x'); }
        res.writeHead(200, { 'Content-Length': size }); return res.end(typeof f === 'number' ? Buffer.alloc(size) : f);
      }
      if (u.pathname === '/v1/oauth/token') {
        stat.tokens += 1;
        if (b.grant_type === 'refresh_token') { if (state.dead || b.refresh_token !== state.refresh) return send(400, { error: 'invalid_grant' }); state.token = `fake-${stat.tokens}`; state.refresh = `fake-r${stat.tokens}`; state.expired = false; } else if (b.code !== 'good') return send(400, { error: 'invalid_grant' });
        return send(200, { access_token: state.token, token_type: 'bearer', refresh_token: state.refresh, bot_id: uid(9), workspace_id: state.ws || uid(8), workspace_name: '우리 회사 노션', workspace_icon: null, owner: { type: 'user', user: { id: uid(7) } }, duplicated_template_id: null });
      }
      if (u.pathname === '/v1/oauth/revoke') { stat.revoked.push(b.token); return send(200, { request_id: 'x' }); }
      stat.calls += 1;
      if (state.onCall) state.onCall(stat.calls);
      if (req.headers.authorization !== `Bearer ${state.token}` || state.expired || state.dead) return send(401, { code: 'unauthorized' });
      if (!req.headers['notion-version']) return send(400, { code: 'missing_version' });
      if (req.method === 'PATCH' || req.method === 'DELETE' || (req.method === 'POST' && !/\/(search|query)$/.test(u.pathname))) { stat.writes += 1; return send(403, { code: 'restricted_resource' }); }
      if (stat.calls % 60 === 0) { stat.r429 += 1; return send(429, { code: 'rate_limited' }, { 'Retry-After': '1' }); }
      const list = (arr) => { const size = Number(b.page_size || u.searchParams.get('page_size') || 100); const at = Number(b.start_cursor || u.searchParams.get('start_cursor') || 0); return send(200, { object: 'list', results: arr.slice(at, at + size), has_more: at + size < arr.length, next_cursor: at + size < arr.length ? String(at + size) : null }); };
      let m;
      if (u.pathname === '/v1/search') return list(b.filter.value === 'page' ? [...pages.values()].filter((x) => !stat.hidden.includes(x.id)) : [...sources.values()]);
      if ((m = /^\/v1\/blocks\/([^/]+)\/children$/.exec(u.pathname))) return kids.has(m[1]) ? list(kids.get(m[1])) : send(404, { code: 'object_not_found' });
      if ((m = /^\/v1\/data_sources\/([^/]+)\/query$/.exec(u.pathname))) return m[1] === dsId ? list(rows) : send(404, { code: 'object_not_found' });
      if ((m = /^\/v1\/data_sources\/([^/]+)$/.exec(u.pathname))) return sources.has(m[1]) ? send(200, sources.get(m[1])) : send(404, { code: 'object_not_found' });
      if ((m = /^\/v1\/databases\/([^/]+)$/.exec(u.pathname))) return dbs.has(m[1]) ? send(200, dbs.get(m[1])) : send(404, { code: 'object_not_found' });
      if ((m = /^\/v1\/pages\/([^/]+)$/.exec(u.pathname))) return pages.has(m[1]) ? send(200, pages.get(m[1])) : send(404, { code: 'object_not_found' });
      return send(404, { code: 'invalid_request_url' });
    });
  });
  return { listen: () => new Promise((r) => server.listen(port, '127.0.0.1', r)), close: () => new Promise((r) => { server.closeAllConnections(); server.close(r); }), stat, state, base, ids: { root, rules, deep, empty, oldPage, secret, dsId, dbId, linkedDb }, rowsCount };
}
module.exports = { createFake };
if (require.main === module) { const f = createFake({ port: Number(process.argv[2]) || 3990 }); f.listen().then(() => console.log('fake notion', f.base)); }
