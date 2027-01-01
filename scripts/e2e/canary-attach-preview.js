// canary-attach-preview — 첨부 그림이 **모든 자리에서** 그 자리에 보이는가 · 그림인 척하는 파일은 내려받기인가 (2027-01-01 · DECISIONS D169)
//
//   최종 컨펌자: «채팅 등 이미지 첨부가 되는 모든 창에 모두 png가 미리보기 안되고 다운로드로 됩니다».
//   HTTP — 형식별(png·jpg·webp·gif·형식값 없는 png) 채팅·업무·댓글·문서·일정·청구·Q info 응답에 미리보기 주소가 있고 진짜 형식 + inline 으로 나오는가 ·
//          이름만 .png 인 HTML·SVG 는 attachment + octet-stream · SVG 는 미리보기 주소 없음 · 권한(익명·다른 워크스페이스·업무를 못 보는 사람·숨긴 댓글의 고객) · 공개 링크
//   화면 3폭 — 줄 앞 그림이 실제로 그려지고 누르면 크게 보인다(내려받기가 일어나지 않는다).
//   ATTPV_HTTP=1 화면 건너뜀 · ATTPV_KEEP=1 만든 것을 남긴다(이름 앞 [확인용]) · ATTPV_SHOT=폴더 화면 저장
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env', quiet: true });
const HTTP_ONLY = !!process.env.ATTPV_HTTP; const KEEP = !!process.env.ATTPV_KEEP;
const API = process.env.E2E_API || 'http://localhost:3003';
const crypto = require('crypto');
const { sequelize } = require('/opt/planq/dev-backend/config/database');
const sharp = require('/opt/planq/dev-backend/node_modules/sharp');
const WS = 6; const RUN = Date.now().toString(36).slice(-6);
const TAG = KEEP ? '[확인용] ' : `zzattpv-${RUN} `;
const q = async (s, r) => (await sequelize.query(s, { replacements: r }))[0];
const b64u = (x) => Buffer.from(x).toString('base64url');
function code(as) {
  const p = b64u(JSON.stringify({ as, ...(as === 'admin' ? {} : { scope: { ws: WS } }), exp: Date.now() + 90000, n: crypto.randomUUID(), next: '/' }));
  return `v1.${p}.${b64u(crypto.createHmac('sha256', process.env.DEV_LOGIN_SECRET).update(p).digest())}`;
}
async function login(as) {
  const r = await fetch(`${API}/api/auth/dev-login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: code(as) }) });
  const img = (r.headers.getSetCookie() || []).map((c) => c.split(';')[0]).find((c) => c.startsWith('pq_img=')) || '';
  const j = await r.json(); return { token: j.data?.token, id: j.data?.user?.id, img };
}
const call = async (who, method, path, body) => {
  const fd = body instanceof FormData;
  const r = await fetch(`${API}${path}`, { method, headers: { Authorization: `Bearer ${who.token}`, 'X-Workspace-Id': String(WS), 'X-Workspace-Pinned': '1', ...(fd || !body ? {} : { 'Content-Type': 'application/json' }) }, body: fd ? body : body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(`${method} ${path} → ${r.status} ${j.message}`); return j.data;
};
/** 미리보기 요청 한 번 — 상태·형식·처분·앞 바이트 */
const see = async (url, cookie = '', bearer = '') => {
  const r = await fetch(`${API}${url}`, { headers: { ...(cookie ? { Cookie: cookie } : {}), ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}) }, redirect: 'manual' });
  await r.arrayBuffer();
  return { s: r.status, t: (r.headers.get('content-type') || '').split(';')[0], d: (r.headers.get('content-disposition') || '').split(';')[0], sniff: r.headers.get('x-content-type-options') };
};
const txt = (o) => `${o.s} ${o.t} ${o.d}`;
const w = (u, n) => `${u}${u.includes('?') ? '&' : '?'}w=${n}`;

async function run() {
  const results = []; const push = (name, ok, msg, unmeasured) => results.push(unmeasured ? { name, unmeasured: true, details: [`⚪ ${msg}`] } : { name, fail: ok ? 0 : 1, details: [String(msg ?? '')] });
  const made = { files: [], posts: [], tasks: [], events: [], invoices: [], kb: [], convs: [] }; let owner; let browser; let ctx = null;
  try {
    owner = await login('owner'); const member = await login('member'); const member2 = await login('member2'); const client = await login('client');
    const px = (r, g) => sharp({ create: { width: 900, height: 600, channels: 3, background: { r, g, b: Date.now() % 255 } } });
    const uniq = Buffer.from(RUN);   // 끝에 붙여 중복 제거(SHA)로 옛 행과 묶이지 않게
    const SRC = {
      png: [await px(20, 150).png().toBuffer(), '그림.png', 'image/png', 'image/png'],
      jpg: [await px(200, 80).jpeg().toBuffer(), '사진.jpg', 'image/jpeg', 'image/jpeg'],
      webp: [await px(90, 90).webp().toBuffer(), '웹그림.webp', 'image/webp', 'image/webp'],
      gif: [await px(10, 200).gif().toBuffer(), '움직임.gif', 'image/gif', 'image/gif'],
      raw: [await px(240, 200).png().toBuffer(), '형식값없음.png', 'application/octet-stream', 'image/png'],
      html: [Buffer.from('<!doctype html><script>alert(1)</script>'), '그림인척html.png', 'image/png', null],
      fsvg: [Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), '그림인척svg.png', 'image/png', null],
      svg: [Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><rect width="9" height="9"/></svg>'), '벡터.svg', 'image/svg+xml', null],
    };
    const F = {};
    for (const [k, [buf, name, mime]] of Object.entries(SRC)) {
      const fd = new FormData(); fd.append('file', new Blob([buf, uniq], { type: mime }), `${TAG}${name}`);
      const f = await call(owner, 'POST', `/api/files/${WS}`, fd); made.files.push(f.id); F[k] = f;
    }
    const ids = Object.values(F).map((f) => f.id);
    await q("UPDATE files SET vlevel='L4', visibility='L4' WHERE id IN (?)", [ids]);   // 공개 화면까지 보려고 외부 공개
    push('편집기에 넣는 그림(업로드 응답)은 SVG 도 주소를 준다 · 본문 <img> 는 계속 그려진다', !!F.svg.preview_url && (await see(F.svg.preview_url)).s === 200, `${F.svg.preview_url ? '있음' : '없음'}`);

    // ── 자리별로 붙인다
    const task = await call(owner, 'POST', '/api/tasks', { business_id: WS, title: `${TAG}첨부 미리보기 업무`, assignee_id: owner.id }); made.tasks.push(task.id);
    await call(owner, 'POST', `/api/tasks/${task.id}/attachments/link`, { file_ids: ids });
    const cm = await call(owner, 'POST', `/api/tasks/${task.id}/comments`, { content: '그림 첨부 댓글' });
    await call(owner, 'POST', `/api/tasks/${task.id}/attachments/link`, { file_ids: ids, context: 'comment', comment_id: cm.id });
    const post = await call(owner, 'POST', '/api/posts', { business_id: WS, title: `${TAG}첨부 미리보기 문서`, content_json: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '첨부 그림은 아래에서 바로 보입니다.' }] }] } }); made.posts.push(post.id);
    await call(owner, 'POST', `/api/posts/${post.id}/attachments`, { file_ids: ids });
    const at = new Date(Date.now() + 86400000);
    const ev = await call(owner, 'POST', `/api/calendar/by-business/${WS}`, { title: `${TAG}첨부 미리보기 일정`, start_at: at.toISOString(), end_at: new Date(+at + 3600000).toISOString(), attachments: ids.map((file_id) => ({ file_id })), notify: false }); made.events.push(ev.id);
    const kb = await call(owner, 'POST', `/api/businesses/${WS}/kb/documents`, { title: `${TAG}첨부 미리보기 정보`, body: '첨부 확인', category: 'policy', scope: 'workspace', attached_file_ids: ids }); made.kb.push(kb.id);
    const inv = await call(owner, 'POST', `/api/invoices/${WS}`, { title: `${TAG}첨부 미리보기 청구서`, items: [{ description: '확인', quantity: 1, unit_price: 1000 }] }); made.invoices.push(inv.id);
    await call(owner, 'POST', `/api/invoices/${WS}/${inv.id}/attachments`, { file_ids: ids, client_visible: true });
    const conv = await call(owner, 'POST', `/api/conversations/${WS}`, { title: `${TAG}첨부 미리보기 대화`, channel_type: 'internal', participant_user_ids: [member.id] }).catch(async () => {
      const [cid] = await sequelize.query("INSERT INTO conversations (business_id,title,channel_type,status,created_at,updated_at) VALUES (?,?,'internal','active',NOW(),NOW())", { replacements: [WS, `${TAG}첨부 미리보기 대화`] });
      return { id: cid };
    }); made.convs.push(conv.id);
    for (const u of [owner.id, member.id]) await q("INSERT IGNORE INTO conversation_participants (conversation_id,user_id,role,created_at,updated_at) VALUES (?,?,'member',NOW(),NOW())", [conv.id, u]).catch(() => {});
    const msg = await call(owner, 'POST', `/api/conversations/${WS}/${conv.id}/messages`, { content: '그림 첨부' });
    const chat = []; for (const id of ids) chat.push(await call(owner, 'POST', `/api/message-attachments/${conv.id}/${msg.id}/link-existing`, { file_id: id }));

    // ── 응답 → {자리: [{name, mime, url}]}
    const byKey = (name) => Object.keys(SRC).find((k) => String(name).endsWith(SRC[k][1]));
    const taskList = await call(owner, 'GET', `/api/tasks/${task.id}/attachments?context=all`);
    const rows = (Array.isArray(taskList) ? taskList : taskList.items);
    const spots = {
      채팅: chat.map((a) => [a.file_name, a.preview_url]),
      '업무 첨부': rows.filter((r) => r.context === 'task').map((r) => [r.original_name, r.preview_url]),
      '업무 댓글': rows.filter((r) => r.context === 'comment').map((r) => [r.original_name, r.preview_url]),
      문서: (await call(owner, 'GET', `/api/posts/${post.id}`)).attachments.map((a) => [a.file.file_name, a.file.preview_url]),
      일정: (await call(owner, 'GET', `/api/calendar/by-business/${WS}/${ev.id}`)).attachments.map((a) => [a.file.file_name, a.file.preview_url]),
      'Q info': (await call(owner, 'GET', `/api/businesses/${WS}/kb/documents/${kb.id}`)).attached_files.map((f) => [f.file_name, f.preview_url]),
      청구서: (await call(owner, 'GET', `/api/invoices/${WS}/${inv.id}/attachments`)).map((a) => [a.name, a.preview_url]),
    };
    // 공개 링크
    const pTok = (await call(owner, 'POST', `/api/posts/${post.id}/share`, {})).share_token; const tTok = (await call(owner, 'POST', `/api/tasks/${task.id}/share`, {})).share_token;
    const { Invoice } = require('/opt/planq/dev-backend/models'); const iTok = crypto.randomBytes(32).toString('hex');
    const invRow = await Invoice.findByPk(inv.id); await invRow.update({ share_token: iTok, status: 'sent' });
    const pub = async (p) => { const r = await fetch(`${API}${p}`); const j = await r.json(); if (!r.ok) throw new Error(`${p} ${r.status} ${j.message}`); return j.data; };
    spots['공개 문서'] = (await pub(`/api/posts/public/${pTok}`)).attachments.map((a) => [a.file.file_name, a.file.preview_url]);
    const pt = await pub(`/api/tasks/public/by-token/${tTok}`); spots['공개 업무'] = (pt.attachments || pt.task?.attachments || []).map((a) => [a.name, a.preview_url]);
    const pi = await pub(`/api/invoices/public/${iTok}`); spots['공개 청구서'] = (pi.attachments || pi.invoice?.attachments || []).map((a) => [a.name, a.preview_url]);

    for (const [spot, list] of Object.entries(spots)) {
      const cookie = spot.startsWith('공개') ? '' : owner.img; const bad = []; let good = 0;
      for (const [name, url] of list) {
        const k = byKey(name); const real = SRC[k][3];
        if (k === 'svg') { if (url) bad.push('svg 에 미리보기 주소'); continue; }
        if (!url) { bad.push(`${k} 주소 없음`); continue; }
        const o = await see(url, cookie); const s = await see(w(url, 200), cookie);
        if (real) {
          if (o.s === 200 && o.t === real && o.d === 'inline' && o.sniff === 'nosniff' && s.s === 200 && /^image\//.test(s.t) && s.d === 'inline') good += 1; else bad.push(`${k} ${txt(o)} / w ${txt(s)}`);
        } else if (o.s === 200 && o.t === 'application/octet-stream' && o.d === 'attachment' && s.t === 'application/octet-stream' && s.d === 'attachment') good += 1; else bad.push(`${k} ${txt(o)} / w ${txt(s)}`);
      }
      push(`${spot} — 그림 5종 inline · 그림인 척 2종 내려받기 · SVG 미리보기 없음`, list.length === ids.length && good === 7 && !bad.length, bad.length ? bad.join(' | ') : `${list.length}개 · ${good}/7`);
    }
    // 공개 링크 — 받기는 여전히 attachment, 비밀번호가 걸리면 미리보기도 닫힌다
    const pubUrl = spots['공개 문서'].find(([n]) => byKey(n) === 'png')[1];
    const dl = await see(pubUrl.replace(/[?&]inline=1/, '')); push('공개 문서 받기 주소는 그대로 내려받기', dl.s === 200 && dl.d === 'attachment', txt(dl));
    await call(owner, 'POST', `/api/posts/${post.id}/share`, { password: 'Zz12345678' }); const locked = await see(pubUrl);
    push('공개 문서에 비밀번호를 걸면 미리보기도 401', locked.s === 401, txt(locked));
    await call(owner, 'POST', `/api/posts/${post.id}/share`, { password: null }).catch(() => {});
    // 일정 붙이기·떼기 응답 — 명단 밖 멤버에게 숨은 파일이 실리지 않는다(상세와 같은 판정 · Fable 2027-01-01)
    await q("UPDATE files SET vlevel='L2', visibility='L2', target_member_ids=? WHERE id=?", [JSON.stringify([owner.id]), F.webp.id]);
    const mev = await call(member, 'POST', `/api/calendar/by-business/${WS}`, { title: `${TAG}멤버 일정`, start_at: at.toISOString(), end_at: new Date(+at + 3600000).toISOString(), notify: false }); made.events.push(mev.id);
    const own = (await call(owner, 'POST', `/api/calendar/by-business/${WS}/${mev.id}/attachments`, { attachments: [{ file_id: F.webp.id }] })).attachments;
    const add = (await call(member, 'POST', `/api/calendar/by-business/${WS}/${mev.id}/attachments`, { attachments: [{ file_id: F.jpg.id }] })).attachments;
    const del = (await call(member, 'DELETE', `/api/calendar/by-business/${WS}/${mev.id}/attachments/${add.find((a) => a.file_id === F.jpg.id).id}`)).attachments;
    await q("UPDATE files SET vlevel='L4', visibility='L4', target_member_ids=NULL WHERE id=?", [F.webp.id]);
    push('일정 붙이기·떼기 응답 — 대표에게는 보이고 명단 밖 멤버에게는 없다', own.some((a) => a.file?.preview_url) && add.length === 1 && add[0].file_id === F.jpg.id && del.length === 0, `대표 ${own.length} · 멤버 붙이기 ${add.length} · 떼기 ${del.length}`);
    // 로그인 내려받기 문 ?inline=1
    const fake = await see(`/api/files/${WS}/${F.html.id}/download?inline=1`, '', owner.token); const real = await see(`/api/files/${WS}/${F.raw.id}/download?inline=1`, '', owner.token); const plain = await see(`/api/files/${WS}/${F.png.id}/download`, '', owner.token);
    push('파일함 문 — 그림인 척 html 은 attachment · 형식값 없는 png 는 inline · 보통 받기는 attachment', fake.d === 'attachment' && fake.t === 'application/octet-stream' && real.t === 'image/png' && real.d === 'inline' && plain.d === 'attachment', `${txt(fake)} · ${txt(real)} · ${txt(plain)}`);

    // ── 권한 — 원본이 «나만 보기» 인 그림을 업무에
    await q("UPDATE files SET vlevel='L1', visibility='L1' WHERE id=?", [F.png.id]);
    const aRow = rows.find((r) => r.context === 'task' && byKey(r.original_name) === 'png'); const url = aRow.preview_url;
    await q("UPDATE tasks SET vlevel='L1' WHERE id=?", [task.id]);   // 이름이 박힌 사람만 보는 업무
    const dlOf = async (who) => (await see(`/api/tasks/attachments/${aRow.id}/download`, '', who.token)).s;
    const before = [await see(w(url, 200), member.img), await dlOf(member)];
    await q('UPDATE tasks SET assignee_id=? WHERE id=?', [member.id, task.id]);
    const named = [await see(w(url, 200), member.img), await dlOf(member)]; const m2 = [await see(w(url, 200), member2.img), await dlOf(member2)]; const anon = await see(w(url, 200)); const cl = await see(w(url, 200), client.img);
    push('나만 보기 원본 — 담당자는 받기처럼 그림도 200', named[0].s === 200 && named[1] === 200, `그림 ${named[0].s} · 받기 ${named[1]}`);
    push('나만 보기 원본 — 담당 아니던 때·다른 멤버·고객·익명은 404(받기 403)', before[0].s === 404 && before[1] === 403 && m2[0].s === 404 && m2[1] === 403 && anon.s === 404 && cl.s === 404, `전 ${before[0].s}/${before[1]} · 멤버2 ${m2[0].s}/${m2[1]} · 익명 ${anon.s} · 고객 ${cl.s}`);
    // 고객 — 숨긴 댓글의 그림
    const cRow = rows.find((r) => r.context === 'comment' && byKey(r.original_name) === 'png');
    await q('DELETE FROM task_attachments WHERE id=?', [aRow.id]);   // 댓글 사본만 남긴다
    await q("UPDATE tasks SET assignee_id=?, vlevel='L4' WHERE id=?", [client.id, task.id]);
    await q("UPDATE task_comments SET visibility='internal' WHERE id=?", [cm.id]); const h = [await see(cRow.preview_url, client.img), (await see(`/api/tasks/attachments/${cRow.id}/download`, '', client.token)).s];
    await q("UPDATE task_comments SET visibility='shared' WHERE id=?", [cm.id]); const o = [await see(cRow.preview_url, client.img), (await see(`/api/tasks/attachments/${cRow.id}/download`, '', client.token)).s];
    push('고객 — 숨긴 댓글의 그림은 받기처럼 막힌다', h[0].s === 404 && h[1] !== 200, `그림 ${h[0].s} · 받기 ${h[1]}`);
    push('고객 — 보이는 댓글의 그림은 받기와 같은 답', (o[0].s === 200) === (o[1] === 200), `그림 ${o[0].s} · 받기 ${o[1]}`);
    await q('UPDATE users SET is_guest=1 WHERE id=?', [client.id]); const gs = await see(cRow.preview_url, client.img); await q('UPDATE users SET is_guest=0 WHERE id=?', [client.id]);
    push('게스트 표시 계정에는 열지 않는다', gs.s === 404, gs.s);
    await q("UPDATE files SET security_level='confidential' WHERE id=?", [F.png.id]); const cf = await see(cRow.preview_url, owner.img); await q("UPDATE files SET security_level='general', vlevel='L4', visibility='L4' WHERE id=?", [F.png.id]);
    push('대외비 원본은 404', cf.s === 404, cf.s);
    await q("UPDATE tasks SET assignee_id=?, vlevel='L3' WHERE id=?", [owner.id, task.id]);
    await call(owner, 'POST', `/api/tasks/${task.id}/attachments/link`, { file_ids: [F.png.id] });

    ctx = { task: task.id, post: post.id, ev: ev.id, kb: kb.id, inv: inv.id, conv: conv.id, pTok, tTok, iTok };
    if (KEEP) console.log('KEEP', JSON.stringify(ctx));
    if (HTTP_ONLY) return results;
    await screens(push, ctx, (x) => { browser = x; });
    return results;
  } catch (e) { push('카나리 실행', false, e.stack); return results; } finally {
    if (browser) await browser.close().catch(() => {});
    if (!KEEP) await clean(results, made, owner).catch((e) => results.push({ name: 'cleanup:attachpreview', fail: 1, details: [e.message] }));
  }
}

// ── 화면 3폭 — 그림이 실제로 그려지고(크기·잘림), 누르면 크게 보이고, 내려받기가 일어나지 않는다
async function screens(push, c, keep) {
  const { launch, sleep, BASE } = require('./lib/browser'); const { devLogin } = require('./lib/dev-login');
  const PAGES = [
    ['채팅', `/talk?conv=${c.conv}`, 'img[src*="/message-attachments/public/"]', 5],
    ['업무', `/tasks?task=${c.task}`, '[data-attach-row] img', 5],
    ['문서', `/docs?post=${c.post}`, '[data-testid="attach-thumb"] img', 5],
    ['일정', `/calendar?event=${c.ev}`, '[data-testid="event-materials-list"] img', 5],
    ['Q info', `/info?doc=${c.kb}`, '[data-testid="attach-thumb"] img', 5],
    ['청구서', `/bills?tab=invoices&invoice=${c.inv}`, '[data-testid="invoice-attachments"] img', 5],
    ['공개 문서', `/public/posts/${c.pTok}`, '[data-testid="attach-thumb"] img', 5],
    ['공개 업무', `/public/tasks/${c.tTok}`, '[data-testid="attach-thumb"] img', 5],
    ['공개 청구서', `/public/invoices/${c.iTok}`, '[data-testid="attach-thumb"] img', 5],
  ].filter(([n]) => !process.env.ATTPV_ONLY || process.env.ATTPV_ONLY.split(',').includes(n));
  const VPS = [['폰', { width: 390, height: 844, isMobile: true, hasTouch: true }], ['태블릿', { width: 834, height: 1112, hasTouch: true }], ['데스크탑', { width: 1440, height: 900 }]];
  const l = await launch(); keep(l.browser); const main = l.page;
  // 공개 화면은 로그인하지 않은 브라우저로 — 멤버가 공개 청구서를 열면 앱 안 청구서로 옮겨 간다
  const guest = await (await (l.browser.createBrowserContext || l.browser.createIncognitoBrowserContext).call(l.browser)).newPage();
  let downloads = 0; let limited = 0;   // 앱은 뒤 탭도 그려 둔다 — 아래는 전부 «보이는» 그림만 잰다
  for (const p of [main, guest]) p.on('response', (r) => { if (r.status() === 429) limited += 1; if (/\/download(\?|$)/.test(r.url()) && !/inline=1|[?&]w=/.test(r.url())) downloads += 1; });
  if (!(await devLogin(main, 'owner', '/today'))) { push('화면 로그인', false, main.url()); return; }
  for (const [label, vp] of VPS) {
    for (const [name, path, sel, want] of PAGES) for (let turn = 0; turn < 2; turn++) {
      const page = name.startsWith('공개') ? guest : main; await page.bringToFront(); await page.setViewport(vp); downloads = 0; limited = 0;
      await page.goto(`${BASE}${path}`, { waitUntil: 'domcontentloaded' });
      const count = () => page.evaluate((s) => [...document.querySelectorAll(s)].filter((x) => x.getClientRects().length).filter((i) => i.complete && i.naturalWidth > 0).length, sel);
      let n = 0;
      for (let i = 0; i < 30; i++) {
        await page.evaluate((s) => { const a = [...document.querySelectorAll(s)].filter((x) => x.getClientRects().length); (a.find((x) => !x.complete || !x.naturalWidth) || a[0])?.scrollIntoView({ block: 'center' }); }, sel).catch(() => {});
        n = await count().catch(() => 0); if (n >= want) break; await sleep(500);
      }
      const probe = () => page.evaluate(async (s) => {
        const im = [...document.querySelectorAll(s)].filter((x) => x.getClientRects().length).find((i) => i.naturalWidth > 0); if (!im) return null;
        im.scrollIntoView({ block: 'center' }); await new Promise((z) => setTimeout(z, 400));
        if (!im.isConnected) return { w: 0, h: 0, hit: false, over: 0, gone: '재는 사이 그림이 다시 그려짐', now: document.querySelectorAll(s).length };
        const b = im.getBoundingClientRect(); const top = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
        return { x: b.x + b.width / 2, y: b.y + b.height / 2, w: Math.round(b.width), h: Math.round(b.height), hit: top === im, over: document.documentElement.scrollWidth - innerWidth };
      }, sel);
      let r = await probe(); for (let i = 0; i < 3 && r?.gone; i++) { await sleep(800); r = await probe(); }   // 첫 로딩이 두 번 도는 화면(Q info) — 자리 잡은 뒤를 잰다
      let big = false;
      if (process.env.ATTPV_SHOT) await page.screenshot({ path: `${process.env.ATTPV_SHOT}/${vp.width}-${name}.png` });
      if (r) {
        await page.mouse.click(r.x, r.y);
        for (let i = 0; i < 16 && !big; i++) { await sleep(300); big = await page.evaluate(() => !!document.querySelector('[data-testid="lightbox-download"]') && [...document.querySelectorAll('[role="dialog"] img')].some((i) => /w=1600/.test(i.src) && i.naturalWidth > 0 && i.getBoundingClientRect().width > 150)); }
        if (process.env.ATTPV_SHOT && name === '문서') await page.screenshot({ path: `${process.env.ATTPV_SHOT}/${vp.width}-${name}-크게.png` });
        await page.keyboard.press('Escape'); await sleep(200);
      }
      const ok = !!r && n >= want && r.w >= 30 && r.h >= 30 && r.hit && r.over <= 1 && big && downloads === 0;
      // 화면을 연달아 열어 계정당 요청 한도에 걸린 빨강은 제품 결함이 아니다 — 1분 쉬고 그 칸만 다시, 그래도면 «미측정»
      if (!ok && limited && turn === 0) { await sleep(62000); continue; }
      push(`${label} ${name} — 그림이 보이고 누르면 크게 · 내려받기 없음`, ok, `그려짐 ${n}/${want} · ${JSON.stringify(r)} · 크게 ${big} · 내려받기 ${downloads}${limited ? ` · 429 ${limited}` : ''}`, !ok && limited > 0);
      break;
    }
  }
}

async function clean(results, made, owner) {
  const D = (p) => call(owner, 'DELETE', p).catch(() => null);
  for (const id of made.events) await D(`/api/calendar/by-business/${WS}/${id}`);
  for (const id of made.kb) { await D(`/api/businesses/${WS}/kb/documents/${id}`); await q('DELETE FROM kb_chunks WHERE kb_document_id=?', [id]).catch(() => {}); await q('DELETE FROM kb_documents WHERE id=?', [id]).catch(() => {}); }
  for (const id of made.invoices) { await q('DELETE FROM invoice_attachments WHERE invoice_id=?', [id]); await q('DELETE FROM invoice_items WHERE invoice_id=?', [id]); await q('DELETE FROM invoices WHERE id=?', [id]); }
  for (const id of made.posts) { await q('DELETE FROM post_attachments WHERE post_id=?', [id]); await D(`/api/posts/${id}`); await q('DELETE FROM posts WHERE id=?', [id]).catch(() => {}); }
  for (const id of made.tasks) { await q('DELETE FROM task_attachments WHERE task_id=?', [id]); await q('DELETE FROM task_comments WHERE task_id=?', [id]); await D(`/api/tasks/by-business/${WS}/${id}`); await q('DELETE FROM tasks WHERE id=?', [id]).catch(() => {}); }
  for (const id of made.convs) {
    await q('DELETE FROM message_attachments WHERE message_id IN (SELECT id FROM messages WHERE conversation_id=?)', [id]); await q('UPDATE conversations SET last_message_id=NULL WHERE id=?', [id]).catch(() => {});
    await q('DELETE FROM messages WHERE conversation_id=?', [id]); await q('DELETE FROM conversation_participants WHERE conversation_id=?', [id]); await q('DELETE FROM conversations WHERE id=?', [id]);
  }
  for (const id of made.files) { await D(`/api/files/${WS}/${id}`); await D(`/api/files/${WS}/${id}/purge`); }
  const like = `zzattpv-${RUN}%`;
  const [left] = await q('SELECT (SELECT COUNT(*) FROM files WHERE file_name LIKE ? AND purged_at IS NULL) f,(SELECT COUNT(*) FROM tasks WHERE title LIKE ?) t,(SELECT COUNT(*) FROM posts WHERE title LIKE ?) p,(SELECT COUNT(*) FROM invoices WHERE title LIKE ?) i,(SELECT COUNT(*) FROM conversations WHERE title LIKE ?) c,(SELECT COUNT(*) FROM kb_documents WHERE title LIKE ?) k,(SELECT COUNT(*) FROM calendar_events WHERE title LIKE ?) e', Array(7).fill(like));
  results.push({ name: 'cleanup:attachpreview', hasCanary: true, fail: Object.values(left).some(Number) ? 1 : 0, details: [JSON.stringify(left)] });
}
module.exports = { run, name: 'attachpreview' };
if (require.main === module) run().then((rs) => { for (const r of rs) console.log(r.unmeasured ? '⚪' : r.fail ? '🔴' : '✅', r.name, '—', r.details.join(' ')); process.exit(rs.some((r) => r.fail || r.unmeasured) ? 1 : 0); });
