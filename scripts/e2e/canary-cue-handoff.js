#!/usr/bin/env node
// canary-cue-handoff — Cue 넘김 «직원 전용» 표시가 직원에게만 실리는가 (2026-12-16 · Fable 원인 판정 docs/CUE_SILENCE_CAUSE_2026-12-15.md 2번 · 완료 검증 비차단 지적 2)
//   원인 판정이 짚은 구멍: 옛 카나리는 «설정이 저장되나» 만 쟀다. 이 카나리는 넘김 표시의 누출 경계를 잰다.
//   LLM 을 부르지 않는다 — 고객 글 1건 + 감사 cue.no_reply(handoff) 1건을 심고 조회 두 길을 역할별로 읽는다.
//
// 재는 것(실제 HTTP, dev ws6):
//   ① 대표·멤버 — 메시지 목록(projects)·대화 상세(conversations) 둘 다 그 글에 cue_handoff {reason}
//   ② 고객 — 두 길 응답 원문에 'cue_handoff' 문자열 0 (방은 200 으로 열리고 그 글은 보인다 = 빈 응답 거짓 통과 막기)
//   ③ 같은 글 마지막 판정이 none 이면 표시가 사라진다 · ④ 목록 밖 옛 사유는 reason 'other'
//   양성 대조군: 직원 응답에 표시가 없으면 ② 의 «0» 을 믿지 않는다(①이 먼저 통과해야 ②를 센다).
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env', quiet: true });
const crypto = require('crypto');
const { sequelize } = require('/opt/planq/dev-backend/config/database');

const API = 'http://127.0.0.1:3003';
const BIZ = 6, OWNER = 15, M1 = 16, CLIENT_USER = 18, CLIENT_ID = 1, CUE = 19;
const b64u = (x) => Buffer.from(x).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function devCode(as) {
  const p = b64u(JSON.stringify({ as, scope: { ws: BIZ }, exp: Date.now() + 90000, n: crypto.randomUUID(), next: '/' }));
  return `v1.${p}.${b64u(crypto.createHmac('sha256', process.env.DEV_LOGIN_SECRET).update(p).digest())}`;
}
const q = (s, r) => sequelize.query(s, { replacements: r }).then(([x]) => x);
async function token(as) {
  const r = await fetch(`${API}/api/auth/dev-login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: devCode(as) }) });
  const j = await r.json();
  const t = j?.data?.accessToken || j?.data?.access_token || j?.data?.token;
  if (!t) throw new Error(`dev-login ${as} 실패: ${JSON.stringify(j).slice(0, 120)}`);
  return t;
}
async function read(tok, conv) {
  const h = { Authorization: `Bearer ${tok}`, 'X-Workspace-Id': String(BIZ) };
  const list = await fetch(`${API}/api/projects/conversations/${conv}/messages?limit=50`, { headers: h }).then(async (r) => ({ s: r.status, raw: await r.text() }));
  const det = await fetch(`${API}/api/conversations/${BIZ}/${conv}`, { headers: h }).then(async (r) => ({ s: r.status, raw: await r.text() }));
  const pick = (raw, path) => { try { const j = JSON.parse(raw); const arr = path === 'list' ? j.data : j.data?.messages; return Array.isArray(arr) ? arr : []; } catch { return []; } };
  return { list, det, listMsgs: pick(list.raw, 'list'), detMsgs: pick(det.raw, 'det') };
}

async function run() {
  const results = [];
  const push = (name, ok, msg) => results.push({ name: `cuehandoff:${name}`, fail: ok ? 0 : 1, details: [msg] });
  let conv = null;
  try {
    // cue_enabled=0 — 심은 고객 글에 진짜 Cue 가 끼어들지 않게(LLM 0)
    conv = await q(`INSERT INTO conversations (business_id, client_id, title, channel_type, status, cue_enabled, auto_extract_enabled, created_at, updated_at)
      VALUES (?, ?, '[확인용] Cue 넘김 표시 카나리', 'customer', 'active', 0, 0, NOW(), NOW())`, [BIZ, CLIENT_ID]);
    for (const [u, role] of [[OWNER, 'owner'], [CUE, 'member'], [M1, 'member'], [CLIENT_USER, 'client']]) {
      await q("INSERT INTO conversation_participants (conversation_id, user_id, role, is_viewer, joined_at, created_at) VALUES (?, ?, ?, 0, NOW(), NOW())", [conv, u, role]);
    }
    const mk = async (text) => q("INSERT INTO messages (conversation_id, sender_id, content, kind, is_ai, is_internal, is_deleted, created_at, updated_at) VALUES (?, ?, ?, 'text', 0, 0, 0, NOW(), NOW())", [conv, CLIENT_USER, text]);
    const audit = async (mid, v) => q("INSERT INTO audit_logs (user_id, business_id, action, target_type, target_id, new_value, created_at) VALUES (?, ?, 'cue.no_reply', 'Message', ?, ?, NOW())", [CUE, BIZ, mid, JSON.stringify({ ...v, trigger_message_id: mid })]);
    const mHand = await mk('[확인용] 잔금 입금했는데 확인 부탁드려요');
    await audit(mHand, { decision: 'handoff', reason: 'needs_person_action' });
    const mFlip = await mk('[확인용] 판정이 나중에 none 으로 바뀐 글');
    await audit(mFlip, { decision: 'handoff', reason: 'no_source' });
    await audit(mFlip, { decision: 'none', reason: 'ack_only' });
    const mOld = await mk('[확인용] 옛 자유 문구 사유 글');
    await audit(mOld, { decision: 'handoff', reason: 'needs_human_schedule_and_ui' });

    let staffOk = true;
    for (const as of ['owner', 'member']) {
      const r = await read(await token(as), conv);
      const l = r.listMsgs.find((m) => m.id === mHand)?.cue_handoff;
      const d = r.detMsgs.find((m) => m.id === mHand)?.cue_handoff;
      const ok = r.list.s === 200 && r.det.s === 200 && l?.reason === 'needs_person_action' && d?.reason === 'needs_person_action';
      staffOk = staffOk && ok;
      push(`${as} ① 목록·상세에 넘김 표시`, ok, `list ${r.list.s} ${JSON.stringify(l)} · det ${r.det.s} ${JSON.stringify(d)}`);
      if (as === 'owner') {
        const flip = r.listMsgs.find((m) => m.id === mFlip);
        push('owner ③ 마지막 판정 none → 표시 없음', !!flip && !flip.cue_handoff, JSON.stringify(flip?.cue_handoff ?? null));
        const old = r.listMsgs.find((m) => m.id === mOld)?.cue_handoff;
        push('owner ④ 목록 밖 옛 사유 → other', old?.reason === 'other', JSON.stringify(old));
      }
    }
    const c = await read(await token('client'), conv);
    const seen = c.listMsgs.some((m) => m.id === mHand) && c.detMsgs.some((m) => m.id === mHand);
    const leak = (c.list.raw.match(/cue_handoff/g) || []).length + (c.det.raw.match(/cue_handoff/g) || []).length;
    push('client ② 두 길 원문에 cue_handoff 0 (방 열림·글 보임)', staffOk && c.list.s === 200 && c.det.s === 200 && seen && leak === 0,
      `list ${c.list.s} · det ${c.det.s} · 글 보임 ${seen} · 누출 ${leak}${staffOk ? '' : ' · ①(대조군) 실패 → 판정 안 믿음'}`);
  } catch (e) {
    push('실행', false, e.message);
  } finally {
    if (conv) {
      const ids = (await q('SELECT id FROM messages WHERE conversation_id = ?', [conv])).map((r) => r.id);
      if (ids.length) await q("DELETE FROM audit_logs WHERE action = 'cue.no_reply' AND target_type = 'Message' AND target_id IN (?)", [ids]);
      await q('DELETE FROM messages WHERE conversation_id = ?', [conv]);
      await q('DELETE FROM conversation_participants WHERE conversation_id = ?', [conv]);
      await q('DELETE FROM conversations WHERE id = ?', [conv]);
    }
  }
  return results;
}

module.exports = { run, name: 'cuehandoff' };
