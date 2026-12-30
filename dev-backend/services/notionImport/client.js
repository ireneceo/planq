// 노션 API 호출 한 곳 — 속도 맞추기(분당 180번)·쉬었다 다시·토큰 갱신 (docs/NOTION_IMPORT_DESIGN.md §3·§6)
//   ★ 읽기만 한다. 노션에 쓰는 호출을 이 파일에 더하지 않는다(POST 는 검색·표 조회·OAuth 뿐).
//   ★ 토큰·파일 주소·본문을 로그에 남기지 않는다.
const API_VERSION = '2026-03-11';
const GAP_MS = 350;                 // 초당 3번 아래
const MAX_TRIES = 6;
const TIMEOUT_MS = 30000;

class NotionError extends Error {
  constructor(code, status = 0) { super(code); this.code = code; this.status = status; }
}

// 시험 서버 주소는 개발에서만 듣는다 — 운영에서 이 값이 있어도 노션으로만 간다.
function apiBase() {
  const t = process.env.NOTION_API_BASE;
  return process.env.NODE_ENV !== 'production' && t ? t.replace(/\/+$/, '') : 'https://api.notion.com';
}
/** 이사 줄의 출처 이름 — 시험 서버로 도는 이사는 이름을 달리해 진짜 일꾼이 집지 않게 한다 */
const sourceName = () => (apiBase() === 'https://api.notion.com' ? 'notion' : 'notion-test');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function basicAuth() {
  return `Basic ${Buffer.from(`${process.env.NOTION_CLIENT_ID}:${process.env.NOTION_CLIENT_SECRET}`).toString('base64')}`;
}

/** /v1/oauth/* — 토큰 받기·갱신·끊기 */
async function oauthCall(path, body) {
  let r;
  try {
    r = await fetch(`${apiBase()}/v1/oauth/${path}`, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { Authorization: basicAuth(), 'Content-Type': 'application/json', 'Notion-Version': API_VERSION },
      body: JSON.stringify(body),
    });
  } catch { throw new NotionError('network'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new NotionError(String(j.error || j.code || `http_${r.status}`).slice(0, 60), r.status);
  return j;
}

/**
 * @param auth { getToken():string, refresh():Promise<boolean> } — 갱신은 토큰이 거절됐을 때 한 번만
 * @param opts { onWait? , shouldStop?():boolean }
 */
function createClient(auth, opts = {}) {
  let nextAt = 0;
  let refreshed = false;
  const stopCheck = () => { if (opts.shouldStop && opts.shouldStop()) throw new NotionError('stopped'); };

  async function call(method, path, body) {
    let lastCode = 'network';
    for (let i = 0; i < MAX_TRIES; i += 1) {
      stopCheck();
      const wait = nextAt - Date.now();
      if (wait > 0) await sleep(wait);
      nextAt = Date.now() + (sourceName() === 'notion' ? GAP_MS : 5);
      let r;
      try {
        r = await fetch(`${apiBase()}/v1/${path}`, {
          method, redirect: 'error', signal: AbortSignal.timeout(TIMEOUT_MS),
          headers: { Authorization: `Bearer ${auth.getToken()}`, 'Notion-Version': API_VERSION, ...(body ? { 'Content-Type': 'application/json' } : {}) },
          ...(body ? { body: JSON.stringify(body) } : {}),
        });
      } catch { lastCode = 'network'; await sleep(1000 * 2 ** i); continue; }
      if (r.ok) { refreshed = false; return r.json(); }
      if (r.status === 401) {
        await r.body?.cancel().catch(() => {});
        if (!refreshed && await auth.refresh()) { refreshed = true; continue; }
        throw new NotionError('unauthorized', 401);
      }
      if (r.status === 429 || r.status === 529 || r.status >= 500) {
        const after = Math.min(120, Number(r.headers.get('retry-after')) || 2 ** i);
        lastCode = r.status === 429 ? 'rate_limited' : 'unavailable';
        await r.body?.cancel().catch(() => {});
        nextAt = Date.now() + after * 1000;
        if (opts.onWait) opts.onWait(after);
        continue;
      }
      const j = await r.json().catch(() => ({}));
      throw new NotionError(String(j.code || `http_${r.status}`).slice(0, 60), r.status);
    }
    throw new NotionError(lastCode);
  }

  /** 쪽을 넘기며 하나씩 내준다. cap 을 넘으면 멈춘다. */
  async function* pages(method, path, body, cap = Infinity) {
    let cursor = null; let n = 0;
    do {
      const j = method === 'GET'
        ? await call('GET', `${path}${path.includes('?') ? '&' : '?'}page_size=100${cursor ? `&start_cursor=${encodeURIComponent(cursor)}` : ''}`)
        : await call('POST', path, { ...body, page_size: 100, ...(cursor ? { start_cursor: cursor } : {}) });
      for (const x of j.results || []) { yield x; n += 1; if (n >= cap) return; }
      cursor = j.has_more ? j.next_cursor : null;
    } while (cursor);
  }

  const id = (x) => encodeURIComponent(String(x));
  return {
    search: (kind) => pages('POST', 'search', { filter: { property: 'object', value: kind } }),
    page: (x) => call('GET', `pages/${id(x)}`),
    database: (x) => call('GET', `databases/${id(x)}`),
    dataSource: (x) => call('GET', `data_sources/${id(x)}`),
    rows: (x, cap) => pages('POST', `data_sources/${id(x)}/query`, {}, cap),
    children: (x) => pages('GET', `blocks/${id(x)}/children`),
    // 25개 넘는 관계·긴 글은 이 문으로 끝까지 읽는다
    property: (p, prop) => pages('GET', `pages/${id(p)}/properties/${id(decodeURIComponent(prop))}`),
  };
}

module.exports = { createClient, oauthCall, apiBase, sourceName, NotionError, API_VERSION };
