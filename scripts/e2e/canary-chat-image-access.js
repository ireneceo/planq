// canary-chat-image-access — 채팅에 올린 그림이 **같은 방 사람에게도** 보이는가 (2026-12-29 · DECISIONS D135)
//
//   Irene: «모바일 채팅창에서 png가 안열려. 미리보기 안되고 다운로드 해야 해.»
//   프로젝트 없는 방의 그림은 원본 File 이 L1(개인)이라 미리보기 주소만 404, 내려받기는 통과했다(운영 거절 126건 전부 이 모양).
//   재는 것 — HTTP: 여는 사람(같은 방 멤버·고객에게 보이는 글)과 여전히 막히는 사람(익명·방 밖·다른 워크스페이스·게스트 표시 계정·
//   내부 메모·지운 글·휴지통·대외비·다른 문) / 화면 3폭: 상대 계정으로 그려짐 → 누르면 확대 · 강제 실패 → 다시 시도 → 카드 → 미리보기 창.
//   CHATIMG_HTTP=1 이면 화면은 건너뛴다. 만든 것은 끝에서 전부 지운다.
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env', quiet: true });
// 화면을 안 재면 크롬 메모리 자리(lib/browser → mem-slot)를 잡지 않는다 — 빌드가 도는 동안에도 1분 안에 끝난다.
const HTTP_ONLY = !!process.env.CHATIMG_HTTP;
const { launch, login: uiLogin, CREDS } = HTTP_ONLY
  ? { CREDS: { email: 'health-check@planq.kr', password: 'HealthCheck2026!' } } : require('./lib/browser');
const M = require('/opt/planq/dev-backend/models');
const { sequelize } = require('/opt/planq/dev-backend/config/database');
const sharp = require('/opt/planq/dev-backend/node_modules/sharp');
const API = process.env.E2E_API || 'http://localhost:3003';
const BASE = process.env.E2E_BASE || 'https://dev.planq.kr';
const RUN = Date.now().toString(36).slice(-6);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const q = async (s, r) => (await sequelize.query(s, { replacements: r }))[0];

async function login(email, password) {
  const r = await fetch(`${API}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
  const img = (r.headers.getSetCookie() || []).map((c) => c.split(';')[0]).find((c) => c.startsWith('pq_img=')) || '';
  return { token: (await r.json()).data?.token, img };
}
const get = (path, cookie) => fetch(`${API}${path}`, { headers: cookie ? { Cookie: cookie } : {}, redirect: 'manual' });
const st = async (path, cookie) => { const r = await get(path, cookie); await r.arrayBuffer(); return r.status; };
const denyOther = async () => { const r = await fetch(`${API}/api/internal/health/imagegate`, { headers: { 'x-internal-api-key': process.env.INTERNAL_API_KEY || '' } }); const j = await r.json().catch(() => ({})); return (j.data || j).deny?.other_user; };

async function run() {
  const results = [];
  const push = (name, ok, msg) => results.push({ name, fail: ok ? 0 : 1, details: [String(msg ?? '')] });
  const made = { users: [], files: [], convs: [], clients: [], biz: [] };
  let me; let biz; let browser;
  try {
    const hash = await require('/opt/planq/dev-backend/node_modules/bcryptjs').hash(`Pw!${RUN}zz`, 12);
    me = await login(CREDS.email, CREDS.password);
    const [meRow] = await q('SELECT id FROM users WHERE email=?', [CREDS.email]);
    biz = (await q('SELECT business_id FROM business_members WHERE user_id=? AND removed_at IS NULL ORDER BY id LIMIT 1', [meRow.id]))[0].business_id;
    const [other] = await q('SELECT id FROM businesses WHERE id<>? ORDER BY id LIMIT 1', [biz]);
    const mk = async (tag, member) => {
      const u = await M.User.create({ email: `zzcimg-${tag}-${RUN}@example.com`, password_hash: hash, name: `ZZ그림 ${tag}`, status: 'active', platform_role: 'user' });
      made.users.push(u.id);
      if (member) await q("INSERT INTO business_members (business_id, user_id, role, created_at, updated_at) VALUES (?,?, 'member', NOW(), NOW())", [member, u.id]);
      return { id: u.id, email: u.email, ...(await login(u.email, `Pw!${RUN}zz`)) };
    };
    const B = await mk('same', biz); const C = await mk('outside', biz); const X = await mk('otherws', other.id); const K = await mk('client', null);
    const client = await M.Client.create({ business_id: biz, user_id: K.id, display_name: `ZZ고객 ${RUN}`, status: 'active' }); made.clients.push(client.id);
    const room = async (title, channel, people, extra = {}) => {
      const c = await M.Conversation.create({ business_id: biz, title: `zz그림 ${title} ${RUN}`, channel_type: channel, status: 'active', ...extra }); made.convs.push(c.id);
      for (const p of people) await M.ConversationParticipant.create({ conversation_id: c.id, user_id: p.id, role: p === K ? 'client' : 'member' });
      return c.id;
    };
    const hidden = await room('나만', 'internal', [meRow]);
    const inner = await room('내부', 'internal', [meRow, B]);
    const cust = await room('고객', 'customer', [meRow, K], { client_id: client.id });
    const H = { Authorization: `Bearer ${me.token}` };
    // 파일 — 채팅 업로드와 같은 문·같은 칸(conversation_id). 등급은 서버가 정한 그대로 본다(여기서 고치지 않는다).
    const upload = async (tag, conv) => {
      const buf = await sharp({ create: { width: 640, height: 420, channels: 3, background: { r: (made.files.length * 40) % 255, g: 150, b: Date.now() % 255 } } }).png().withMetadata().toBuffer();
      const fd = new FormData(); fd.append('conversation_id', String(conv));
      fd.append('file', new Blob([buf, Buffer.from(RUN + tag)], { type: 'image/png' }), `zzcimg-${RUN}-${tag}.png`);
      const j = await (await fetch(`${API}/api/files/${biz}`, { method: 'POST', headers: H, body: fd })).json();
      made.files.push(j.data.id); return j.data.id;
    };
    const attach = async (conv, fileId) => {
      const mj = await (await fetch(`${API}/api/conversations/${biz}/${conv}/messages`, { method: 'POST', headers: { ...H, 'Content-Type': 'application/json' }, body: JSON.stringify({ content: `zz그림 ${RUN}` }) })).json();
      const r = await fetch(`${API}/api/message-attachments/${conv}/${mj.data.id}/link-existing`, { method: 'POST', headers: { ...H, 'Content-Type': 'application/json' }, body: JSON.stringify({ file_id: fileId }) });
      const a = (await r.json()).data; return { msg: mj.data.id, id: a.id, url: a.preview_url };
    };
    const f1 = await upload('a', inner); const a1 = await attach(inner, f1);
    const [lv] = await q('SELECT COALESCE(vlevel, visibility) v FROM files WHERE id=?', [f1]);
    push('전제 — 프로젝트 없는 방의 그림은 개인(L1)로 저장된다', lv.v === 'L1', lv.v);

    const d0 = await denyOther();
    const r1 = await get(a1.url, B.img); await r1.arrayBuffer();
    const w1 = await st(`${a1.url}?w=800`, B.img); const w2 = await st(`${a1.url}?w=1600`, B.img); const own = await st(a1.url, me.img);
    push('같은 방 멤버 — 원본·800·1600 모두 200', r1.status === 200 && /^image\//.test(r1.headers.get('content-type')) && w1 === 200 && w2 === 200 && own === 200,
      `원본 ${r1.status} ${r1.headers.get('content-type')} · 800 ${w1} · 1600 ${w2} · 올린 사람 ${own}`);
    push('응답은 private', /private/.test(r1.headers.get('cache-control') || ''), r1.headers.get('cache-control'));
    const d1 = await denyOther();
    const an = await get(`${a1.url}?w=800`, ''); await an.arrayBuffer();
    const cOut = await st(`${a1.url}?w=800`, C.img); const xOut = await st(`${a1.url}?w=800`, X.img); const forged = await st(a1.url, 'pq_img=abc.def.ghi');
    push('캐시를 덥힌 뒤에도 익명·방 밖 멤버·다른 워크스페이스·위조 쿠키 404', an.status === 404 && /no-store/.test(an.headers.get('cache-control') || '') && cOut === 404 && xOut === 404 && forged === 404,
      `익명 ${an.status}(${an.headers.get('cache-control')}) · 방 밖 ${cOut} · 다른 ws ${xOut} · 위조 ${forged}`);
    const d2 = await denyOther();
    if (d0 == null) results.push({ name: '거절 집계', unmeasured: true, details: ['⚪ 집계 주소를 못 읽음'] });
    else push('통과는 거절로 세지 않고 거절은 센다', d1 === d0 && d2 >= d1 + 2, `${d0} → ${d1} → ${d2}`);

    const stored = a1.url.split('/').pop();
    const t1 = await st(`/api/files/public-image/${stored}`, B.img);
    push('다른 문(files/public-image)은 넓어지지 않았다', t1 === 404, t1);

    // 같은 저장 파일이 두 방에 — 앞 행은 못 보는 방
    const f2 = await upload('two', hidden); const h2 = await attach(hidden, f2);
    const only = await st(h2.url, B.img); const v2 = await attach(inner, f2); const both = await st(v2.url, B.img);
    await q('UPDATE messages SET is_deleted=1 WHERE id=?', [v2.msg]); const gone = await st(v2.url, B.img);
    push('두 방에 붙은 그림 — 볼 수 있는 방이 하나라도 있으면 200, 그 글을 지우면 404', only === 404 && both === 200 && gone === 404, `못 보는 방만 ${only} · 둘 다 ${both} · 지운 뒤 ${gone}`);

    // 고객
    const f3 = await upload('cust', cust); const a3 = await attach(cust, f3);
    const k1 = await st(a3.url, K.img);
    await q('UPDATE messages SET is_internal=1 WHERE id=?', [a3.msg]); const k2 = await st(a3.url, K.img);
    await q("UPDATE messages SET is_internal=0, is_ai=1, ai_mode_used='draft', ai_draft_approved=NULL WHERE id=?", [a3.msg]); const k3 = await st(a3.url, K.img);
    await q('UPDATE messages SET is_ai=0, ai_mode_used=NULL WHERE id=?', [a3.msg]); const k4 = await st(a3.url, K.img);
    push('고객 — 보이는 글 200 · 내부 메모 404 · 승인 전 초안 404 · 되돌리면 200', k1 === 200 && k2 === 404 && k3 === 404 && k4 === 200, `${k1} · ${k2} · ${k3} · ${k4}`);
    await q('UPDATE users SET is_guest=1 WHERE id=?', [K.id]); const g = await st(a3.url, K.img); await q('UPDATE users SET is_guest=0 WHERE id=?', [K.id]);
    push('게스트 표시 계정은 이 문으로 열지 않는다', g === 404, g);

    // 대외비 · 휴지통 · 방에서 빼기
    await q("UPDATE files SET security_level='confidential' WHERE id=?", [f1]); const s1 = await st(a1.url, B.img); await q("UPDATE files SET security_level='general' WHERE id=?", [f1]);
    push('대외비 원본은 같은 방이어도 404', s1 === 404, s1);
    await q('UPDATE message_attachments SET deleted_at=NOW() WHERE id=?', [a1.id]); const tr = await st(a1.url, B.img); await q('UPDATE message_attachments SET deleted_at=NULL WHERE id=?', [a1.id]); const tr2 = await st(a1.url, B.img);
    push('휴지통 첨부 404 → 복구 200', tr === 404 && tr2 === 200, `${tr} → ${tr2}`);
    await q('DELETE FROM conversation_participants WHERE conversation_id=? AND user_id=?', [inner, B.id]); const out = await st(a1.url, B.img);
    await M.ConversationParticipant.create({ conversation_id: inner, user_id: B.id, role: 'member' });
    push('방에서 빼면 바로 404', out === 404, out);

    if (HTTP_ONLY) return results;
    // ── 화면 — 상대(B) 계정, 3폭
    for (const [label, vp] of [['폰', { width: 390, height: 844, isMobile: true, hasTouch: true }], ['태블릿', { width: 834, height: 1112, hasTouch: true }], ['데스크탑', { width: 1440, height: 900 }]]) {
      const l = await launch(); browser = l.browser; const page = l.page;
      await page.setViewport(vp);
      await uiLogin(page, { email: B.email, password: `Pw!${RUN}zz` });
      await page.goto(`${BASE}/talk?conv=${inner}`, { waitUntil: 'networkidle2' });
      const sel = `img[src*="${stored}"]`;
      await page.waitForSelector(sel, { timeout: 15000 }).catch(() => null);
      await sleep(1500);
      const seen = await page.evaluate((s) => {
        const im = document.querySelector(s); if (!im) return null;
        im.scrollIntoView({ block: 'center' }); const r = im.getBoundingClientRect();
        const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return { w: Math.round(r.width), h: Math.round(r.height), nw: im.naturalWidth, hit: top === im };
      }, sel);
      push(`${label} — 상대가 올린 그림이 그려진다`, !!seen && seen.nw > 0 && seen.w > 50 && seen.hit, JSON.stringify(seen));
      if (process.env.CHATIMG_SHOT) await page.screenshot({ path: `${process.env.CHATIMG_SHOT}/${vp.width}-ok.png` });
      if (seen) {
        await page.click(sel); await sleep(1800);
        const big = await page.evaluate((k) => [...document.querySelectorAll(`img[src*="${k}"]`)].some((i) => i.src.includes('w=1600') && i.naturalWidth > 0 && i.getBoundingClientRect().width > 200), stored);
        push(`${label} — 누르면 확대 보기`, big, big);
        if (process.env.CHATIMG_SHOT) await page.screenshot({ path: `${process.env.CHATIMG_SHOT}/${vp.width}-zoom.png` });
      }
      // 강제 실패 — first=첫 요청만 404(쿠키 만료와 같은 모양) / all=계속 404
      for (const mode of ['first', 'all']) {
        const p2 = await browser.newPage(); await p2.setViewport(vp); await p2.setCacheEnabled(false);
        const calls = []; await p2.setRequestInterception(true);
        p2.on('request', (rq) => {
          if (rq.url().includes(stored)) { calls.push(rq.url().split('?')[1]); if (mode === 'all' || !rq.url().includes('retry=1')) return void rq.respond({ status: 404, body: '' }); }
          rq.continue(rq.continueRequestOverrides ? rq.continueRequestOverrides() : undefined);
        });
        await p2.goto(`${BASE}/talk?conv=${inner}`, { waitUntil: 'networkidle2' }); await sleep(3500);
        if (mode === 'first') {
          const ok = await p2.evaluate((s) => { const i = document.querySelector(s); return !!i && i.src.includes('retry=1') && i.naturalWidth > 0; }, sel);
          push(`${label} — 한 번 실패해도 스스로 다시 받아 그린다`, ok, calls.join(' , '));
        } else {
          const name = `zzcimg-${RUN}-a.png`;
          const card = await p2.$(`button[data-testid="chat-attach-card"][title="${name}"]`);
          let drawer = false;
          if (card) { await card.evaluate((el) => el.scrollIntoView({ block: 'center' })); await card.click({ offset: { x: 20, y: 14 } }); await sleep(1200); drawer = !!(await p2.$('[data-testid="attachment-preview-download"]')); }
          push(`${label} — 끝내 안 되면 파일 카드, 누르면 미리보기 창(내려받기 단추 있음)`, !!card && drawer && calls.filter((c) => /w=800/.test(c)).length === 2, `카드 ${!!card} · 창 ${drawer} · 요청 ${calls.join(' , ')}`);
          if (process.env.CHATIMG_SHOT) await p2.screenshot({ path: `${process.env.CHATIMG_SHOT}/${vp.width}-card.png` });
        }
        await p2.close();
      }
      await browser.close(); browser = null;
    }
    return results;
  } catch (e) { push('카나리 실행', false, e.stack); return results; } finally {
    if (browser) await browser.close().catch(() => {});
    try {
      const c = made.convs;
      if (c.length) {
        await q('DELETE FROM message_attachments WHERE message_id IN (SELECT id FROM messages WHERE conversation_id IN (?))', [c]);
        await q('UPDATE conversations SET last_message_id=NULL WHERE id IN (?)', [c]).catch(() => {});
        await q('DELETE FROM messages WHERE conversation_id IN (?)', [c]);
        await q('DELETE FROM conversation_participants WHERE conversation_id IN (?)', [c]);
        await q('DELETE FROM conversations WHERE id IN (?)', [c]);
      }
      for (const id of made.files) {
        const D = { method: 'DELETE', headers: { Authorization: `Bearer ${me.token}` } };
        await fetch(`${API}/api/files/${biz}/${id}`, D); await fetch(`${API}/api/files/${biz}/${id}/purge`, D);
      }
      if (made.clients.length) await q('DELETE FROM clients WHERE id IN (?)', [made.clients]);
      if (made.users.length) {
        // 처음 로그인하면 서버가 «PlanQ 안내방» 을 만들어 준다 — 그 방까지 지워야 계정이 지워진다.
        const sup = (await q('SELECT conversation_id id FROM support_rooms WHERE user_id IN (?)', [made.users])).map((r) => r.id);
        await q('DELETE FROM conversation_participants WHERE user_id IN (?)', [made.users]);
        await q('DELETE FROM support_rooms WHERE user_id IN (?)', [made.users]);
        if (sup.length) { await q('DELETE FROM messages WHERE conversation_id IN (?)', [sup]); await q('DELETE FROM conversation_participants WHERE conversation_id IN (?)', [sup]); await q('DELETE FROM conversations WHERE id IN (?)', [sup]); }
        await q('DELETE FROM business_members WHERE user_id IN (?)', [made.users]);
        await q('DELETE FROM audit_logs WHERE user_id IN (?)', [made.users]);
        await q('DELETE FROM refresh_tokens WHERE user_id IN (?)', [made.users]);
        await q('DELETE FROM users WHERE id IN (?)', [made.users]);
      }
      const [left] = await q('SELECT (SELECT COUNT(*) FROM users WHERE email LIKE ?) u, (SELECT COUNT(*) FROM conversations WHERE title LIKE ?) c, (SELECT COUNT(*) FROM files WHERE file_name LIKE ? AND purged_at IS NULL) f', [`zzcimg-%-${RUN}@%`, `zz그림%${RUN}`, `zzcimg-${RUN}%`]);
      results.push({ name: 'cleanup:chatimage', hasCanary: true, fail: Number(left.u) + Number(left.c) + Number(left.f) ? 1 : 0, details: [JSON.stringify(left)] });
    } catch (e) { results.push({ name: 'cleanup:chatimage', fail: 1, details: [`🔴 ${e.message}`] }); }
  }
}
module.exports = { run, name: 'chatimage' };
if (require.main === module) run().then((rs) => { for (const r of rs) console.log(r.unmeasured ? '⚪' : r.fail ? '🔴' : '✅', r.name, '—', r.details.join(' ')); process.exit(rs.some((r) => r.fail || r.unmeasured) ? 1 : 0); });
