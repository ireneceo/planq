#!/usr/bin/env node
// Cue «○○ 열어 줘»(services/cueOpenScreen) — 키 밖 거절 · 권한 · 고객 · 업무 카드와 같이 · 옛 화면 · 저장 뒤 만료 안 함
//   개발 DB 읽기만 · 진짜 AI 0회(가짜 답) · 아무것도 만들지 않는다.   node scripts/check-cue-open-screen.js
'use strict';
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env'), quiet: true });
if (process.env.NODE_ENV !== 'development') { console.error('개발서버에서만'); process.exit(1); }
const M = require('../models');
const Open = require('../services/cueOpenScreen'); const tools = require('../services/cue_tools');
const perm = require('../middleware/menu_permission');
const BIZ = 6;
let bad = 0; let n = 0;
const ok = (name, cond, extra) => { n += 1; if (!cond) { bad += 1; console.log(`❌ ${name} — ${JSON.stringify(extra)}`); } else if (process.env.V) console.log(`✅ ${name}`); };
const call = (name, args) => ({ id: `c${Math.random()}`, type: 'function', function: { name, arguments: JSON.stringify(args) } });
const open = (target) => call('open_screen', { target });
const fake = (replies) => { const f = async () => { const r = replies[f.n] || { content: '끝' }; f.n += 1; return { content: r.content || '', tool_calls: r.calls || [], model: 'fake' }; }; f.n = 0; return f; };

(async () => {
  try {
    const uid = async (e) => (await M.User.findOne({ where: { email: `${e}@test.planq.kr` } })).id;
    const [owner, member, client] = await Promise.all(['owner', 'member1', 'client'].map(uid));
    const p = await tools.principalOf(member, BIZ, null);
    const conv = (q, llm, canOpen = true) => tools.converse({ p, messages: [{ role: 'user', content: q }], callLLM: llm, llmOpts: { purpose: 'kb_answer' }, canOpen });
    const names = (r) => (r.proposals || []).map((x) => x.tool);

    let r = await conv('오늘 업무 팝아웃 열어 줘', fake([{ calls: [open('popout_task')] }]));
    ok('열기 카드 한 장 + 정해진 한 줄', names(r).join() === 'open_screen' && r.proposals[0].params.target === 'popout_task' && r.content === Open.line('ok', 'ko'), r);
    r = await conv('open my tasks window', fake([{ calls: [open('popout_task')] }]));
    ok('영어로 물으면 영어', r.content === Open.line('ok', 'en'), r.content);
    for (const t of ['/admin/users', 'https://evil.example', 'constructor', '__proto__', '', null]) {
      r = await conv('열어 줘', fake([{ calls: [open(t)] }]));
      ok(`키 밖 거절: ${t}`, !r.proposals && r.content === Open.line('unknown', 'ko'), r);
    }
    r = await conv('캘린더 열어 줘', fake([{ calls: [open('calendar')] }]), false);
    ok('옛 화면(can_open 없음) = 카드 없이 길 안내', !r.proposals && r.content === Open.line('old', 'ko'), r);
    r = await conv('견적서 업무 만들고 캘린더도 열어 줘', fake([{ calls: [call('create_task', { title: '[확인용] 견적서' }), open('calendar')] }, { content: '업무 카드를 확인해 주세요.' }]));
    ok('업무 카드와 열기 둘 다', names(r).includes('create_task') && names(r).includes('open_screen'), names(r));

    const pc = await tools.principalOf(client, BIZ, null);
    r = await Open.propose(pc, open('popout_task'), { lang: 'ko', canOpen: true });
    ok('고객이 업무 창을 부탁하면 업무 메뉴로', r.proposal && r.proposal.params.target === 'task', r);
    r = await Open.propose(pc, open('popout_mail'), { lang: 'ko', canOpen: true });
    ok('대조 — 고객이 못 보는 메일은 거절', !r.proposal, r);

    // 권한 — 서버 표가 판정한다
    ok('멤버는 대표 전용 화면을 못 연다', await Open.check(BIZ, member, 'ws-billing') === 'hidden');
    ok('대조 — 대표는 연다', await Open.check(BIZ, owner, 'ws-billing') === 'ok');
    ok('고객은 별도 창이 없다', await Open.check(BIZ, client, 'popout_task') === 'hidden');
    ok('고객은 직원 메뉴를 못 연다', await Open.check(BIZ, client, 'mail') === 'hidden');
    ok('대조 — 고객도 여는 메뉴', await Open.check(BIZ, client, 'task') === 'ok');
    const real = perm.getMemberMenuLevels;
    perm.getMemberMenuLevels = async (...a) => { const v = await real(...a); return { ...v, menus: { ...v.menus, qtask: 'none' } }; };
    ok('권한 «없음» 이면 메뉴·별도 창 둘 다 거절', await Open.check(BIZ, member, 'task') === 'hidden' && await Open.check(BIZ, member, 'popout_task') === 'hidden');
    perm.getMemberMenuLevels = real;
    ok('대조 — 권한이 있으면 연다', await Open.check(BIZ, member, 'task') === 'ok');

    ok('실행 문을 지나지 않는다', !tools.WRITE_TOOLS.has('open_screen') && (await tools.executeTool({ userId: owner }, BIZ, 'open_screen', { target: 'task' })).code === 'unknown_tool');
    ok('외부 AI 목록에 없다', !require('../services/agent/registry').TOOLS.some((t) => t.name === 'open_screen'));
    const when = new Date(Date.now() - 400 * 864e5);
    const old = { created_at: when, createdAt: when, get: () => when, getDataValue: () => when };
    const card = (tool) => ({ proposal: { tool, params: {} }, status: 'pending' });
    const expired = require('../services/cueHistory').cardExpired;
    ok('오래된 턴에서도 단추가 산다', expired(old, card('open_screen')) === false, 'cardExpired');
    ok('대조 — 업무 카드는 만료된다', expired(old, card('create_task')) === true);
  } catch (e) { bad += 1; console.error('❌ 검사 중 오류', e); }
  console.log(`${bad ? '❌' : '✅'} Cue 화면 열기 ${n - bad}/${n}`);
  process.exit(bad ? 1 : 0);
})();
