#!/usr/bin/env node
// 디테일 페이지(/details/) 카드가 말하는 일이 정말 되는지 — 실제 호출로 하나씩 해 본다 (2026-12-30 · docs/marketing/DETAIL_FEATURES_2026-12-30.md 표의 근거)
//   시험 워크스페이스 6(대표·멤버·고객) + 링크만 받은 사람. 만든 것은 끝에 지운다. 메일은 보내지 않는다.
//   여기서 안 보는 것: 답장할 메일(--suite mail) · 임시 글(--suite drafts) · 상담 시간(--suite bookingapi) · 서명(--suite signflow) — 각자 검사가 있다.
// 사용: node scripts/check-details-cards.js [--no-llm]
require('dotenv').config({ quiet: true });
const crypto = require('crypto');
const M = require('../models');
const { sequelize } = require('../config/database');
const BASE = process.env.API_BASE || 'http://127.0.0.1:3003';
const QN = process.env.QNOTE_BASE || 'http://127.0.0.1:8000';
const WS = 6;
const LLM = !process.argv.includes('--no-llm');
let fail = 0; let pass = 0;
const check = (card, name, ok, d) => { console.log(`${ok ? 'PASS' : 'FAIL'} [${card}] ${name}${d === undefined ? '' : ` — ${typeof d === 'string' ? d : JSON.stringify(d)}`}`.slice(0, 420)); if (ok) pass += 1; else fail += 1; };
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
function devCode(as) {
  const b = (x) => Buffer.from(x).toString('base64url');
  const p = b(JSON.stringify({ as, scope: { ws: WS }, exp: Date.now() + 60000, n: crypto.randomBytes(8).toString('hex'), next: '/' }));
  return `v1.${p}.${b(crypto.createHmac('sha256', process.env.DEV_LOGIN_SECRET).update(p).digest())}`;
}
async function api(tok, method, path, body, base = BASE) {
  const form = body instanceof FormData;
  const r = await fetch(base + path, { method, headers: { ...(form ? {} : { 'Content-Type': 'application/json' }), ...(tok ? { Authorization: `Bearer ${tok}` } : {}) }, body: body ? (form ? body : JSON.stringify(body)) : undefined });
  const j = await r.json().catch(() => ({}));
  return { s: r.status, d: j.data, msg: j.message };
}
async function login(as) {
  const r = await api(null, 'POST', '/api/auth/dev-login', { code: devCode(as) });
  const tok = r.d && (r.d.token || r.d.accessToken); if (!tok) throw new Error(`${as} 로그인 안 됨 ${r.s} ${r.msg}`);
  return { tok, id: (r.d.user || r.d).id };
}
const para = (t) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: t }] }] });
const TAG = `[확인용] 디테일 ${Date.now().toString(36)}`;
const undo = [];

(async () => {
  const o = await login('owner'); const m = await login('member');
  const T = o.tok;

  // 1 부탁이 한꺼번에 — 글 → 나눠진 할 일 → 담당·날짜 → 한 번에
  if (LLM) {
    const r = await api(T, 'POST', '/api/tasks/ai-create', { business_id: WS, prompt: '로고 시안 2개 보내기, 명함 문구 고치기, 홈페이지 사진 바꾸기. 모두 이번 주 금요일까지.', language: 'ko' });
    const list = (r.d && (r.d.candidates || r.d.tasks)) || [];
    check('bulkSchedule', '글 한 줄이 할 일 3개로 나뉜다', r.s === 200 && list.length === 3, { s: r.s, msg: r.msg, titles: list.map((x) => x.title) });
    if (list.length) {
      const due = new Date(Date.now() + 3 * 864e5 + 9 * 36e5).toISOString().slice(0, 10);
      const c = await api(T, 'POST', '/api/tasks/ai-create/confirm', { business_id: WS, candidates: list.map((x) => ({ ...x, title: `${TAG} ${x.title}`, assignee_id: m.id, assignee_user_id: m.id, due_offset_days: 3 })) });
      const ids = ((c.d && (c.d.created || c.d.tasks)) || []).map((x) => x.id || (x.task && x.task.id)).filter(Boolean);
      undo.push(() => M.Task.destroy({ where: { id: ids } }));
      const rows = ids.length ? await M.Task.findAll({ where: { id: ids }, raw: true }) : [];
      check('bulkSchedule', '담당자·날짜가 붙어 한 번에 올라간다', rows.length === list.length && rows.every((t) => t.assignee_id === m.id && new Date(t.due_date).toISOString().slice(0, 10) === due), { s: c.s, msg: c.msg, n: rows.length, a: rows.map((t) => [t.assignee_id, t.due_date]) });
    }
  }

  // 2 급하다고 했는데 — 긴급 요청은 확인할 때까지
  const ur = await api(T, 'POST', '/api/tasks', { business_id: WS, title: `${TAG} 급한 일`, assignee_id: m.id, priority_level: 'urgent', as_request: true });
  const uid = ur.d && ur.d.id; undo.push(() => M.Task.destroy({ where: { id: uid } }));
  const mine = async () => ((await api(m.tok, 'GET', `/api/tasks/my-week?business_id=${WS}`)).d.urgent_requests || []).some((x) => x.id === uid);
  const before = await mine(); const ack = await api(m.tok, 'POST', `/api/tasks/${uid}/ack`); const after = await mine();
  check('urgent', '담당자의 긴급 칸에 있다가 «확인» 하면 빠진다', before && ack.s === 200 && !after, { make: ur.s, before, ack: ack.s, after });

  // 4 챗GPT — 지우기·청구 도구가 없다
  const reg = require('../services/agent/registry'); const tools = (reg.TOOLS || reg.tools || (reg.listTools && reg.listTools()) || []);
  const names = (Array.isArray(tools) ? tools : Object.values(tools)).map((x) => x.name);
  check('chatgpt', '할 일 만들기 도구가 있고 지우기·청구 도구는 없다', names.includes('create_task') && !names.some((n) => /delete|remove|purge|invoice|bill|payment|refund/.test(n)), { n: names.length });

  // 6 다 된 줄 — 승인 뒤에도 담당자가 끝내야 완료
  const rv = await api(T, 'POST', '/api/tasks', { business_id: WS, title: `${TAG} 확인받는 일`, assignee_id: o.id }); const rid = rv.d.id; undo.push(() => M.Task.destroy({ where: { id: rid } }));
  await api(T, 'POST', `/api/tasks/${rid}/reviewers`, { user_id: m.id });
  const sr = await api(T, 'POST', `/api/tasks/${rid}/submit-review`, {}); const ap = await api(m.tok, 'POST', `/api/tasks/${rid}/reviewers/me/approve`, {});
  const mid = (await M.Task.findByPk(rid)).status; const cp = await api(T, 'POST', `/api/tasks/${rid}/complete`); const end = (await M.Task.findByPk(rid)).status;
  check('approveDone', '승인만으로는 끝나지 않고 담당자가 끝낸다', mid !== 'completed' && end === 'completed', { submit: sr.s, approve: ap.s, after_approve: mid, complete: cp.s, end });

  // 9·11 고객 링크 · 고객 한 화면
  const cl = await M.Client.create({ business_id: WS, display_name: `${TAG} 고객`, status: 'active' }); undo.push(() => cl.destroy());
  const cv = await api(T, 'POST', `/api/conversations/${WS}`, { title: `${TAG} 대화`, channel_type: 'customer', client_id: cl.id, translation_enabled: true, translation_languages: ['ko', 'en'] });
  const cid = cv.d && (cv.d.id || (cv.d.conversation && cv.d.conversation.id));
  undo.push(async () => { for (const t of ['messages', 'conversation_participants', 'guest_links']) await sequelize.query(`DELETE FROM ${t} WHERE conversation_id=?`, { replacements: [cid] }).catch((e) => console.log('정리', t, e.message)); await M.Conversation.destroy({ where: { id: cid } }); });
  const gl = await api(T, 'POST', `/api/conversations/${WS}/${cid}/guest-links`, {});
  const gt = gl.d && String(gl.d.url || '').split('/').pop();
  const gm = await api(null, 'POST', `/api/guest/${gt}/messages`, { content: '로고 색을 조금 더 밝게 해 주세요', guest_name: '김고객' });
  const seen = await M.Message.findOne({ where: { conversation_id: cid, id: (gm.d && gm.d.id) || 0 }, raw: true });
  check('guestLink', '가입·로그인 없이 링크에서 글을 남기면 우리 대화방에 들어온다', gm.s === 201 && !!seen, { room: cv.s, link: gl.s, write: gm.s, msg: gm.msg });

  // 12 번역
  if (LLM) {
    const send = await api(T, 'POST', `/api/conversations/${WS}/${cid}/messages`, { content: '내일 오후에 시안을 보내 드릴게요.' });
    let tr = null; for (let i = 0; i < 20 && !tr; i += 1) { await sleep(1000); const x = await M.Message.findByPk(send.d && send.d.id, { raw: true }); tr = x && x.translations; }
    const v = typeof tr === 'string' ? JSON.parse(tr) : tr;
    check('chatTranslate', '한국어로 쓰면 영어가 같이 붙는다', !!v && /tomorrow/i.test(v.en || ''), v || send.s);
  }

  // 11 메일·대화·회의 기록
  const { getClientTimeline, ALL_CHANNELS } = require('../services/clientTimeline');
  const tl = await getClientTimeline(WS, cl.id, { userId: o.id, channels: ALL_CHANNELS, limit: 40 });
  check('oneClient', '그 고객 이력에 방금 나눈 대화가 나온다', (tl.items || []).some((i) => i.type === 'chat'), { types: [...new Set((tl.items || []).map((i) => i.type))] });
  const ci = await M.ClientInteraction.create({ business_id: WS, client_id: cl.id, kind: 'meeting', source_kind: 'qnote', qnote_session_id: 1, title: `${TAG} 회의`, body: '다음 주 화요일에 시안을 보여 드리기로 했다.', occurred_at: new Date(), created_by: o.id });
  undo.unshift(async () => { await sequelize.query('DELETE FROM client_interactions WHERE id=?', { replacements: [ci.id] }); });
  const tl2 = await getClientTimeline(WS, cl.id, { userId: o.id, channels: ALL_CHANNELS, limit: 40 });
  check('oneClient', '상담으로 저장한 회의 기록이 같은 이력에 나온다', JSON.stringify(tl2.items || []).includes(`${TAG} 회의`));
  const [withMail] = await sequelize.query("SELECT client_id, COUNT(*) n FROM email_threads WHERE business_id=? AND client_id IS NOT NULL GROUP BY client_id ORDER BY n DESC LIMIT 5", { replacements: [WS] });
  let mail = false; for (const w of withMail) { const x = await getClientTimeline(WS, w.client_id, { userId: o.id, channels: ['email'], limit: 5 }); if ((x.items || []).length) mail = true; }
  check('oneClient', '메일이 있는 고객은 같은 이력에 메일이 나온다', mail, { clients_with_mail: withMail.length });

  // 14 고친 문서 되돌리기
  const po = await api(T, 'POST', '/api/posts', { business_id: WS, title: `${TAG} 문서`, content_json: para('처음 내용') }); const pid = po.d.id; undo.push(async () => { await sequelize.query('DELETE FROM post_revisions WHERE post_id=?', { replacements: [pid] }); await sequelize.query('DELETE FROM posts WHERE id=?', { replacements: [pid] }); });
  await api(T, 'PUT', `/api/posts/${pid}`, { content_json: para('고친 내용') });
  const rev = (await api(T, 'GET', `/api/posts/${pid}/revisions`)).d || []; const first = rev[rev.length - 1];
  const rs = await api(T, 'POST', `/api/posts/${pid}/revisions/${first && first.id}/restore`); const now = await api(T, 'GET', `/api/posts/${pid}`);
  check('history', '예전 내용으로 되돌아간다', rs.s === 200 && JSON.stringify(now.d.content_json || '').includes('처음 내용'), { versions: rev.length, restore: rs.s });

  // 15 휴지통 — 파일·문서·정보
  const fd = new FormData(); fd.append('file', new Blob([`디테일 확인 ${TAG}`], { type: 'text/plain' }), `${TAG}.txt`);
  const fu = await api(T, 'POST', `/api/files/${WS}`, fd); const fr = fu.d && (Array.isArray(fu.d) ? fu.d[0] : fu.d.file || fu.d); const fid = fr && String(fr.id).replace(/\D/g, '');
  const kb = await api(T, 'POST', `/api/businesses/${WS}/kb/documents`, { title: `${TAG} 정보`, body: '전화 응대 시간은 오전 9시부터입니다.', category: 'faq' }); const kid = kb.d && kb.d.id;
  undo.push(async () => { await sequelize.query('DELETE FROM kb_chunks WHERE kb_document_id=?', { replacements: [kid] }); await sequelize.query('DELETE FROM kb_documents WHERE id=?', { replacements: [kid] }); });
  undo.push(async () => { await api(T, 'DELETE', `/api/files/${WS}/${fid}`); await api(T, 'DELETE', `/api/files/${WS}/${fid}/purge`); });
  const del = [await api(T, 'DELETE', `/api/files/${WS}/${fid}`), await api(T, 'DELETE', `/api/posts/${pid}`), await api(T, 'DELETE', `/api/businesses/${WS}/kb/documents/${kid}`)].map((x) => x.s);
  const back = [await api(T, 'POST', `/api/files/${WS}/${fid}/restore`), await api(T, 'POST', `/api/content-trash/${WS}/post/${pid}/restore`), await api(T, 'POST', `/api/content-trash/${WS}/kb/${kid}/restore`)].map((x) => x.s);
  const live = [await api(T, 'GET', `/api/posts/${pid}`), await api(T, 'GET', `/api/businesses/${WS}/kb/documents/${kid}`)].map((x) => x.s);
  const fl = await sequelize.query('SELECT deleted_at FROM files WHERE id=?', { replacements: [fid] });
  check('trash', '파일·문서·정보를 지웠다가 되살린다', [...del, ...back, ...live].every((s) => s < 300) && fl[0][0] && !fl[0][0].deleted_at, { up: [fu.s, kb.s], del, back, live, msg: kb.msg });
  const PL = require('../config/plans').PLANS; const days = Object.fromEntries(Object.entries(PL).map(([k, p]) => [k, (p.limits || p).trash_retention_days]));
  check('trash', '보관 기간 30일~1년', Math.min(...Object.values(days).filter(Boolean)) === 30 && Math.max(...Object.values(days).filter(Boolean)) === 365, days);

  // 17 청구서 링크 «입금했어요»
  const iv = await api(T, 'POST', `/api/invoices/${WS}`, { title: `${TAG} 청구서`, client_id: cl.id, items: [{ description: '디자인', quantity: 1, unit_price: 100000 }], recipient_email: 'details-check@example.com' });
  const vid = iv.d && (iv.d.id || (iv.d.invoice && iv.d.invoice.id));
  undo.push(async () => { for (const t of ['invoice_items', 'invoice_status_history', 'invoice_installments']) await sequelize.query(`DELETE FROM ${t} WHERE invoice_id=?`, { replacements: [vid] }).catch((e) => console.log('정리', t, e.message)); await sequelize.query("DELETE FROM notifications WHERE entity_type='invoice' AND entity_id=?", { replacements: [vid] }).catch(() => null); await sequelize.query('DELETE FROM invoices WHERE id=?', { replacements: [vid] }); });
  const sd = await api(T, 'POST', `/api/invoices/${WS}/${vid}/send`, { send_chat: false, send_email: false });
  const inv = await M.Invoice.findByPk(vid);
  const pub = await api(null, 'GET', `/api/invoices/public/${inv.share_token}`); const np = await api(null, 'POST', `/api/invoices/public/${inv.share_token}/notify-paid`, { payer_name: '김고객' });
  await sleep(1500);
  const [nt] = await sequelize.query("SELECT user_id, title FROM notifications WHERE entity_type='invoice' AND entity_id=? ORDER BY id DESC", { replacements: [vid] }).catch((e) => [[{ err: e.message }]]);
  check('invoiceLink', '로그인 없이 «입금했어요» 를 누르면 우리에게 알림이 온다', pub.s === 200 && np.s === 200 && nt.length > 0 && !nt[0].err, { make: iv.s, issue: sd.s, open: pub.s, tell: np.s, noti: nt.slice(0, 2) });

  // 18 고객마다 쓴 시간과 받은 돈
  //   2시간 일하고 10만 원 받은 고객을 만들어 그 숫자가 그대로 한 줄에 나오는지 본다(칸이 있는지만 보면 전부 0이어도 통과한다)
  const pj = await M.Project.create({ business_id: WS, name: `${TAG} 수익`, client_company: `${TAG} 고객사`, owner_user_id: o.id, status: 'active' });
  const pt = await M.Task.create({ business_id: WS, project_id: pj.id, title: `${TAG} 일`, assignee_id: o.id, created_by: o.id, source: 'manual', status: 'completed', completed_at: new Date(), actual_hours: 2 });
  await inv.update({ project_id: pj.id });
  const pay = await M.InvoicePayment.create({ invoice_id: vid, amount: 100000, paid_at: new Date(), method: 'bank_transfer', recorded_by: o.id });
  undo.push(async () => {
    await sequelize.query('DELETE FROM invoice_payments WHERE id=?', { replacements: [pay.id] });
    await sequelize.query('UPDATE invoices SET project_id=NULL WHERE id=?', { replacements: [vid] });
    await sequelize.query('DELETE FROM tasks WHERE id=?', { replacements: [pt.id] });
    await sequelize.query('DELETE FROM projects WHERE id=?', { replacements: [pj.id] });
  });
  const pf = await api(T, 'GET', `/api/stats/${WS}/profit?range=year`);
  const row = ((pf.d && pf.d.by_client) || []).find((r) => JSON.stringify(r).includes(`${TAG} 고객사`));
  check('profitHour', '2시간·10만 원이 그 고객 한 줄에 같이 나온다', !!row && Number(row.hours) === 2 && Number(row.revenue) === 100000, row || { s: pf.s, msg: pf.msg });

  // 13 회의 중 답 — 미리 올린 자료에서
  if (LLM) {
    const s = await api(T, 'POST', '/api/sessions', { business_id: WS, title: `${TAG} 회의`, capture_mode: 'microphone', meeting_languages: ['ko'] }, QN); const sid = s.d && s.d.id;
    undo.push(() => api(T, 'DELETE', `/api/sessions/${sid}`, null, QN));
    const doc = new FormData(); doc.append('file', new Blob(['로고 시안은 계약금 입금 뒤 영업일 기준 7일 안에 두 가지를 보내 드립니다. 수정은 두 번까지 무료이고 세 번째부터 한 번에 5만 원입니다.'], { type: 'text/plain' }), 'guide.txt');
    const up = await api(T, 'POST', `/api/sessions/${sid}/documents`, doc, QN);
    let a = null; for (let i = 0; i < 12; i += 1) { await sleep(2500); a = await api(T, 'POST', `/api/sessions/${sid}/find-answer`, { question_text: '수정은 몇 번까지 무료인가요?' }, QN); if (/두 번|2번|2회/.test((a.d && a.d.answer) || '') && (a.d.sources || []).length) break; }
    check('noteAnswer', '올려 둔 자료에서 답을 찾는다', /두 번|2번|2회/.test((a.d && a.d.answer) || ''), { note: s.s, upload: up.s, tier: a.d && a.d.tier, answer: a.d && a.d.answer });
  }
})().catch((e) => { console.log('FAIL 멈춤 —', e.stack); fail += 1; }).finally(async () => {
  for (const f of undo.reverse()) await Promise.resolve().then(f).catch((e) => console.log('정리 실패', e.message));
  console.log(`\n${fail ? 'FAIL' : 'PASS'} — 통과 ${pass} · 실패 ${fail}`);
  await sequelize.close(); process.exit(fail ? 1 : 0);
});
