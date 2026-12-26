// services/saleSummary.js — 고객 히스토리 요약 (docs/Q_SALE_DESIGN.md §10)
//
// Irene: "특히 중요." 운영에서 "고객이 최근 행동한게 뭐야" 에 답을 못 했다 —
//   옛 generateClientSummary 는 **채팅 40건만** 넣었기 때문이다. 입력을 타임라인 전 채널로 바꾼다.
//
// 원칙
//   ① **원장은 타임라인이다.** 요약은 언제든 버리고 다시 만드는 캐시다(회차를 쌓지 않는다).
//   ② **기준선은 `summary_as_of` 하나** — stale 판정·증분 입력 절단·"새 접점 N건" 이 전부 이 값을 읽는다.
//   ③ **문장마다 근거(refs)** 를 요구한다. 근거 없는 문장은 버리지 않고 "근거 없음" 으로 표시해
//      환각을 사용자가 보는 자리에서 걸러낸다(지우면 무엇이 틀렸는지도 사라진다).
//   ④ 사람이 직접 고친 요약(summary_manual)은 자동으로 덮지 않는다.
//   ⑤ stale 이 아니면 **LLM 을 부르지 않는다**(비용). 게이트: checkUsageLimit + recordUsage + capText.
//
// ★ 요약은 **두 판**이다 (2026-12-26 D104 · Fable 설계) — 여럿이 보는 글에 «만든 사람만 보던 방» 의 내용이 들어갔었다.
//   · 팀 판   `clients.summary` + `summary_json`(v:2) — 재료는 Q sale 직원이면 누구나 보는 것뿐(상담 기록·단계·게스트 링크).
//   · 넓은 판 `summary_json.wide` — 만든 사람이 볼 수 있던 대화·메일·업무·청구까지. 무엇이 들어갔는지 `sources` 에 적고,
//     그 재료를 **전부** 볼 수 있는 사람에게만 준다. `clients.summary` 에는 절대 쓰지 않는다.
//   · 읽는 문은 `summaryFor` 하나 — 다른 파일은 clients.summary·summary_json 을 직접 읽지 않는다.
//   · v 가 없는 옛 AI 요약은 무엇으로 만들었는지 모른다 → 없는 것으로 친다(다시 만들 때 재료로도 쓰지 않는다).
const { Op } = require('sequelize');
const { sequelize } = require('../config/database');
const { Client, Conversation, EmailThread, Task, ClientInteraction } = require('../models');
const { getClientTimeline, ALL_CHANNELS, TEAM_CHANNELS } = require('./clientTimeline');
const { accessibleAccountIds } = require('./mailIdentity');
const { menuReader } = require('./cueMenuGate');
const { callLLM } = require('./llm');
const { checkUsageLimit, recordUsage } = require('./cue_orchestrator');
const { createAuditLog } = require('./auditService');
const { capText } = require('../middleware/costGuard');

const MAX_ITEMS = 80;             // §10.1 — 최근 90일 또는 80항목 중 먼저 닿는 것
const WINDOW_DAYS = 90;
const MAX_INPUT_CHARS = 8000;
const VERSION = 2;
const SECTIONS = ['situation', 'needs', 'decisions', 'open_issues', 'next_steps'];
const SUMMARY_ATTRS = ['id', 'business_id', 'summary', 'summary_json', 'summary_manual', 'summary_as_of', 'summary_updated_at', 'summary_item_count', 'summary_model'];

const clip = (s, n) => {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n)}…` : t;
};
const uniq = (a) => [...new Set((a || []).filter((x) => x !== null && x !== undefined))];
const jsonOf = (client) => {
  const v = client.summary_json;
  if (typeof v !== 'string') return v || null;
  try { return JSON.parse(v); } catch { return null; }
};
const isV2 = (client) => jsonOf(client)?.v === VERSION;
const wideOf = (client) => (isV2(client) ? jsonOf(client).wide || null : null);
const sectionsOf = (json) => {
  if (!json || !SECTIONS.some((k) => Array.isArray(json[k]) && json[k].length)) return null;
  return Object.fromEntries(SECTIONS.map((k) => [k, json[k] || []]));
};

/** Q sale 직원이면 누구나 볼 수 있는 요약 글 — 사람이 고친 것 또는 팀 판. 옛 AI 요약은 null. */
function teamText(client) {
  return client.summary_manual || isV2(client) ? client.summary || null : null;
}

const viewerOf = (businessId, userId, platformRole) => (userId
  ? require('../middleware/access_scope').getUserScope(userId, businessId, platformRole) : null);

/** 넓은 판에 들어간 재료를 이 사람이 **전부** 볼 수 있나 — 하나라도 못 보거나 사라졌으면 false. */
async function canReadWide(wide, businessId, userId, scope) {
  const AS = require('../middleware/access_scope');
  const src = wide?.sources;
  if (!src || !userId || !scope || !AS.isMemberOrAbove(scope)) return false;
  const can = await menuReader(scope, businessId);
  if (!uniq(src.menus).every(can)) return false;
  if (!uniq(src.proj).every((id) => AS.canSeeProject(scope, id))) return false;
  const all = async (Model, ids, vis) => {
    const want = uniq(ids);
    if (!want.length) return true;
    if (!vis) return false;
    return (await Model.count({ where: { [Op.and]: [vis, { business_id: businessId, id: { [Op.in]: want } }] } })) === want.length;
  };
  if (!(await all(Conversation, src.conv, await AS.conversationListWhere(userId, businessId, scope)))) return false;
  if (!(await all(Task, src.tasks, await AS.taskListWhere(userId, businessId, scope)))) return false;
  if (uniq(src.mail).length) {
    const mine = new Set((await accessibleAccountIds(businessId, userId)).map(Number));
    if (!uniq(src.mail).every((id) => mine.has(Number(id)))) return false;
  }
  return true;
}

/**
 * 이 사람에게 줄 요약 — **읽는 문은 여기 하나.** Q sale 메뉴 확인은 부르는 쪽이 한다. client 는 SUMMARY_ATTRS 를 가진 행.
 * @returns {Promise<null|{kind:'manual'|'wide'|'team', text, sections, as_of, updated_at, model, item_count}>}
 */
async function summaryFor(client, userId, scope) {
  if (!client) return null;
  const wide = client.summary_manual ? null : wideOf(client);
  if (wide && await canReadWide(wide, client.business_id, userId, scope)) {
    return { kind: 'wide', text: wide.text, sections: sectionsOf(wide.sections), as_of: wide.as_of, updated_at: wide.at || client.summary_updated_at, model: wide.model || null, item_count: wide.items || null };
  }
  const text = teamText(client);
  if (!text) return null;
  return {
    kind: client.summary_manual ? 'manual' : 'team', text, sections: client.summary_manual ? null : sectionsOf(jsonOf(client)),
    as_of: client.summary_as_of, updated_at: client.summary_updated_at, model: client.summary_model || null, item_count: client.summary_item_count || null,
  };
}

const teamItems = async (businessId, clientId, v) => (await getClientTimeline(businessId, clientId, { ...v, limit: MAX_ITEMS, channels: TEAM_CHANNELS, shared: true })).items;
const wideItems = async (businessId, clientId, v) => (await getClientTimeline(businessId, clientId, { ...v, limit: MAX_ITEMS, channels: ALL_CHANNELS, shared: true })).items;

/** 요약이 낡았는가 — **받은 판**의 기준선 뒤에 생긴 접점 수. 기준선이 없으면 "요약 없음". */
async function summaryStatus(businessId, clientId, { userId, platformRole = null }) {
  const client = await Client.findOne({ where: { id: clientId, business_id: businessId } });
  if (!client) return null;
  const mine = await summaryFor(client, userId, await viewerOf(businessId, userId, platformRole));
  let newItems = 0;
  if (mine?.as_of) {
    const asOf = new Date(mine.as_of);
    // 넓은 판이 아직 없으면 내가 볼 수 있는 새 접점이 곧 «반영 안 된 것» 이다(누르면 넓은 판이 생긴다).
    //   남의 넓은 판이 있어 팀 판을 받은 사람은 팀 재료만 센다 — 눌러도 반영되지 않을 것을 세지 않는다.
    const items = await (mine.kind === 'team' && wideOf(client) ? teamItems : wideItems)(businessId, clientId, { userId, platformRole });
    newItems = items.filter((it) => it.at && new Date(it.at) > asOf).length;
  }
  return {
    has_summary: !!mine,
    summary: mine?.text || null,
    summary_json: mine?.sections || null,
    // 직접 수정 칸의 처음 글 — 팀 판(모두가 보는 글)만. 넓은 판을 넣으면 저장하는 순간 모두에게 보인다.
    edit_text: teamText(client),
    as_of: mine?.as_of || null,
    updated_at: mine?.updated_at || null,
    manual: mine?.kind === 'manual',
    model: mine?.model || null,
    item_count: mine?.item_count || null,
    new_items: newItems,
    stale: !!mine && (!mine.as_of || newItems > 0),
  };
}

/** 타임라인 항목 → LLM 입력 줄. 각 줄 앞에 `[#n type id at]` 인덱스를 달아 refs 로 되짚게 한다. */
async function buildInputLines(businessId, clientId, items) {
  // 메일은 스레드 요약 캐시가 있으면 그것을 쓴다(더 짧고 정확 · 비용 ↓)
  const threadIds = [...new Set(items.filter((i) => i.type === 'email' && i.thread_id).map((i) => i.thread_id))];
  const threadSummary = new Map();
  if (threadIds.length) {
    const rows = await EmailThread.findAll({
      where: { business_id: businessId, id: { [Op.in]: threadIds } },
      attributes: ['id', 'ai_summary'], raw: true,
    });
    for (const r of rows) if (r.ai_summary) threadSummary.set(r.id, r.ai_summary);
  }
  // 상담 기록은 요약·본문 원문을 쓴다(타임라인 preview 140자로는 통화 내용이 날아간다)
  const interactionIds = items.filter((i) => i.type === 'interaction').map((i) => Number(i.id));
  const interactions = new Map();
  if (interactionIds.length) {
    const rows = await ClientInteraction.findAll({
      where: { business_id: businessId, id: { [Op.in]: interactionIds } },
      attributes: ['id', 'summary', 'body', 'key_points', 'origin', 'reviewed_at', 'kind'], raw: true,
    });
    for (const r of rows) interactions.set(r.id, r);
  }

  const lines = [];
  const index = [];
  items.forEach((it, i) => {
    const n = i + 1;
    const at = it.at ? new Date(it.at).toISOString().slice(0, 10) : '?';
    let text = it.preview || it.title || '';
    let mark = '';
    if (it.type === 'email' && threadSummary.has(it.thread_id)) text = clip(threadSummary.get(it.thread_id), 600);
    if (it.type === 'interaction') {
      const r = interactions.get(Number(it.id));
      if (r) {
        const kp = Array.isArray(r.key_points) ? r.key_points.join(' · ') : '';
        text = clip([r.summary, r.body, kp].filter(Boolean).join(' / '), 600);
        // 자동으로 쌓였고 아직 사람이 확인하지 않은 기록 — 출력에도 그대로 따라 붙게 한다
        if (r.origin === 'auto' && !r.reviewed_at) mark = ' (미확인)';
      }
    }
    if (it.type === 'stage') {
      const m = it.meta || {};
      text = `${m.from || '—'} → ${m.to}${m.origin === 'auto' ? ' (auto)' : ''}${m.reason ? ` · ${m.reason}` : ''}`;
    }
    if (it.type === 'guest') text = (it.meta || {}).event === 'account_requested' ? 'account requested' : 'guest link issued';
    if (!text) text = it.title || '(empty)';
    lines.push(`[#${n} ${it.type} ${it.id} ${at}] ${clip(text, 240)}${mark}`);
    index.push({ n, type: it.type, id: it.id });
  });
  return { lines, index };
}

const SYSTEM = `너는 한 고객과의 접점 기록을 읽고 영업 담당자가 3초 만에 파악할 요약을 만든다.
반드시 JSON 하나만 출력한다:
{"situation":[{"text":"...","refs":[1,4]}],"needs":[...],"decisions":[...],"open_issues":[...],"next_steps":[...]}
규칙:
- 모든 문장에 refs 를 단다. refs 는 입력 줄 앞의 #번호다. 근거를 못 찾으면 refs 를 빈 배열로 둔다.
- 입력에 없는 사실을 지어내지 않는다. 추측하지 않는다.
- 각 문장은 한 줄(60자 이내). 섹션마다 최대 4개.
- 입력 줄에 "(미확인)" 이 붙어 있으면 그 문장 끝에도 "(미확인)" 을 붙인다.
`;
// 출력 언어 — 요청자 언어(User.language)로 쓴다(2026-10-08 0-I). 옛: «한국어로 쓴다» 고정.
const systemPrompt = (lang) => `${SYSTEM}- ${lang === 'en' ? 'Write in English.' : '한국어로 쓴다.'}`;

const LABELS = {
  ko: { situation: '상황', needs: '요구·조건', decisions: '결정', open_issues: '미해결', next_steps: '다음' },
  en: { situation: 'Situation', needs: 'Needs', decisions: 'Decisions', open_issues: 'Open issues', next_steps: 'Next' },
};
function toPlainText(json, lang = 'ko') {
  const LABEL = LABELS[lang] || LABELS.ko;
  const parts = [];
  for (const key of SECTIONS) {
    const rows = Array.isArray(json?.[key]) ? json[key] : [];
    if (!rows.length) continue;
    parts.push(`${LABEL[key]}: ${rows.map((r) => r.text).filter(Boolean).join(' · ')}`);
  }
  return parts.join('\n');
}

/** LLM 출력 정리 — refs 를 입력 인덱스로 검증해 {type,id} 로 바꾼다(없는 번호는 버린다). */
function normalize(raw, index) {
  const byN = new Map(index.map((x) => [x.n, x]));
  const out = {};
  for (const key of SECTIONS) {
    const rows = Array.isArray(raw?.[key]) ? raw[key] : [];
    out[key] = rows.slice(0, 4).map((r) => {
      const text = typeof r === 'string' ? r : String(r?.text || '').trim();
      const refsIn = Array.isArray(r?.refs) ? r.refs : [];
      const refs = refsIn
        .map((n) => byN.get(Number(n)))
        .filter(Boolean)
        .map((x) => ({ type: x.type, id: x.id }));
      return { text: clip(text, 200), refs };
    }).filter((r) => r.text);
  }
  return out;
}

/** 넓은 판에 **실제로 넣은** 항목에서 «무엇을 볼 수 있어야 읽나» 를 뽑는다(모델 답이 아니라 서버가 적는다). */
async function sourcesOf(businessId, items) {
  const s = { conv: [], proj: [], tasks: [], mail: [], menus: [] };
  const threads = [];
  for (const it of items) {
    const on = it.type === 'note' ? it.meta?.on : it.type;
    const id = Number(it.type === 'note' ? it.meta?.on_id : it.id);
    if (on === 'chat') { s.conv.push(Number(it.type === 'note' ? id : it.conversation_id)); s.menus.push('qtalk'); }
    else if (on === 'email') { threads.push(Number(it.type === 'note' ? id : it.thread_id)); s.menus.push('qmail'); }
    else if (on === 'task') { s.tasks.push(id); s.menus.push('qtask'); }
    else if (on === 'project') { s.proj.push(id); s.menus.push('qtask'); }
    else if (on === 'invoice') s.menus.push('qbill');
    else if (!TEAM_CHANNELS.includes(on)) return null;   // 모르는 재료 — 문을 정하지 못하면 넓은 판을 만들지 않는다
  }
  if (threads.length) {
    const rows = await EmailThread.findAll({ where: { business_id: businessId, id: { [Op.in]: uniq(threads) } }, attributes: ['id', 'account_id'], raw: true });
    if (rows.length !== uniq(threads).length) return null;
    s.mail = rows.map((r) => Number(r.account_id));
  }
  return Object.fromEntries(Object.entries(s).map(([k, v]) => [k, uniq(v)]));
}
const mergeSources = (a, b) => (b ? Object.fromEntries(Object.keys(a).map((k) => [k, uniq([...a[k], ...(b[k] || [])])])) : a);

/** 접점 묶음 하나 → 요약 한 벌(LLM 1회). 실패면 { skipped }. */
async function writeOne(businessId, clientId, { items, prevText, lang, userId }) {
  const { lines, index } = await buildInputLines(businessId, clientId, items);
  // 증분 — 창 밖(90일 이전)은 지난 요약 텍스트로 대신한다(§10.1)
  const prev = prevText ? `지난 요약:\n${clip(prevText, 800)}\n\n` : '';
  const userContent = capText(`${prev}접점 기록(최근 → 과거):\n${lines.join('\n')}`, MAX_INPUT_CHARS);
  const r = await callLLM({
    ctx: { businessId, userId },
    purpose: 'sale_summary',
    json: true,
    messages: [{ role: 'system', content: systemPrompt(lang) }, { role: 'user', content: userContent }],
    fallback: '',
  });
  const used = { model: r.model, in: r.input_tokens || 0, out: r.output_tokens || 0 };
  if (r.fallback || !r.content) return { skipped: 'ai_unavailable', used };
  let parsed = null;
  try { parsed = JSON.parse(r.content); } catch { parsed = null; }
  if (!parsed) return { skipped: 'ai_unparsable', used };
  const sections = normalize(parsed, index);
  const text = toPlainText(sections, lang);
  if (!text) return { skipped: 'ai_empty', used };
  return { sections, text, as_of: items[0]?.at ? new Date(items[0].at) : new Date(), items: items.length, used };
}

/**
 * 요약 생성 — **stale 이 아니면 LLM 을 부르지 않는다.** 팀 판 + (만든 사람에게 더 보이는 재료가 있으면) 넓은 판.
 * @returns {Promise<{ok:boolean, skipped?:string, status?:object}>}
 */
async function generateSaleSummary(businessId, clientId, { userId, platformRole = null, force = false, origin = 'manual', lang: langIn } = {}) {
  const client = await Client.findOne({ where: { id: clientId, business_id: businessId } });
  if (!client) return { ok: false, skipped: 'not_found' };
  const lang = langIn || (userId ? await require('./notifyTitle').recipientLang(userId) : 'ko');

  // 사람이 직접 고친 요약은 자동 시점이 덮지 않는다(§10.4). 사람이 [AI 로 다시] 를 누르면 force 로 온다.
  if (client.summary_manual && !force) return { ok: false, skipped: 'manual_summary' };

  const viewer = { userId, platformRole };
  const scope = await viewerOf(businessId, userId, platformRole);
  const since = new Date(Date.now() - WINDOW_DAYS * 86400000);
  const recent = (items) => items.filter((it) => it.at && new Date(it.at) >= since);
  const team = recent(await teamItems(businessId, clientId, viewer));
  const wide = recent(await wideItems(businessId, clientId, viewer));
  const hasMore = wide.some((it) => !TEAM_CHANNELS.includes(it.type));

  // 남이 만든 넓은 판은 그것을 읽을 수 있는 사람(또는 대표·관리자)만 갈아 끼운다 — 못 보는 사람이 눌러 지우면 안 된다.
  const oldWide = client.summary_manual ? null : wideOf(client);
  const readsOld = !!oldWide && await canReadWide(oldWide, businessId, userId, scope);
  const mayReplace = async (w) => !w || !!(scope && (scope.isOwner || scope.isAdmin || scope.isPlatformAdmin)) || canReadWide(w, businessId, userId, scope);
  const sources = hasMore && await mayReplace(oldWide) ? await sourcesOf(businessId, wide) : null;

  const before = await summaryStatus(businessId, clientId, viewer);
  const missingWide = !!sources && !readsOld;   // 내가 볼 수 있는 재료가 더 있는데 내가 읽을 넓은 판이 없다
  if (!force && before.has_summary && !before.stale && !missingWide) return { ok: false, skipped: 'up_to_date', status: before };
  if (!team.length && !sources) return { ok: false, skipped: 'no_items', status: before };

  const usage = await checkUsageLimit(businessId);
  if (usage.over) return { ok: false, skipped: 'usage_limit', status: before };

  const used = [];
  // 팀 판 — 새 팀 재료가 없으면 있던 것을 그대로 둔다(AI 1회를 아낀다)
  const teamAsOf = client.summary_as_of ? new Date(client.summary_as_of) : null;
  const teamFresh = !force && isV2(client) && !!client.summary && teamAsOf && !team.some((it) => new Date(it.at) > teamAsOf);
  let nextTeam = null;
  if (team.length && !teamFresh) {
    nextTeam = await writeOne(businessId, clientId, { items: team, prevText: teamText(client), lang, userId });
    used.push(nextTeam.used);
  }
  let nextWide = null;
  if (sources && !nextTeam?.skipped) {
    nextWide = await writeOne(businessId, clientId, { items: wide, prevText: readsOld ? oldWide.text : teamText(client), lang, userId });
    used.push(nextWide.used);
  }
  // 누른 1회 = 사용량 1회 (LLM 은 최대 2번이어도)
  const spent = used.filter((u) => u.in || u.out);
  const failed = nextTeam?.skipped || nextWide?.skipped;
  if (spent.length) await recordUsage(businessId, 'summary', spent[0].model, spent.reduce((n, u) => n + u.in, 0), spent.reduce((n, u) => n + u.out, 0), { userId, ...(failed ? { count: 0 } : {}) });
  if (failed) return { ok: false, skipped: failed, status: before };

  const wideRow = nextWide && {
    sections: nextWide.sections, text: nextWide.text, as_of: nextWide.as_of, at: new Date(), by: userId || null, items: nextWide.items,
    model: nextWide.used.model || null, sources: mergeSources(sources, readsOld ? oldWide.sources : null),
  };
  // AI 를 기다리는 동안 다른 사람이 저장했을 수 있다 — 행을 잠그고 그 자리의 값에서 이어 쓴다(남의 넓은 판·직접 수정을 옛 값으로 되돌리지 않게)
  const saved = await sequelize.transaction(async (transaction) => {
    const now = await Client.findOne({ where: { id: clientId, business_id: businessId }, transaction, lock: transaction.LOCK.UPDATE });
    if (!now) return { skipped: 'not_found' };
    if (now.summary_manual && !force) return { skipped: 'manual_summary' };
    const keepWide = now.summary_manual ? null : wideOf(now);
    // 더 보이는 재료가 없는 사람이 새 팀 판을 만들었으면 넓은 판은 필요 없다 — 단 갈아 끼울 수 있는 사람일 때만
    const placed = (wideRow || (!hasMore && nextTeam)) && await mayReplace(keepWide) ? wideRow : keepWide;
    const base = nextTeam ? nextTeam.sections : (isV2(now) ? sectionsOf(jsonOf(now)) : null);
    const teamCols = nextTeam
      ? { summary: nextTeam.text, summary_as_of: nextTeam.as_of, summary_item_count: nextTeam.items, summary_model: nextTeam.used.model || null }
      : (isV2(now) || now.summary_manual ? {} : { summary: null, summary_as_of: null, summary_item_count: null, summary_model: null });   // 옛 AI 요약은 남기지 않는다
    // 팀 재료가 없는데 사람이 고친 글을 «AI 로 다시» 하면 팀 판은 비운다(고친 글을 팀 판 AI 요약인 척 남기지 않는다)
    if (!nextTeam && now.summary_manual) Object.assign(teamCols, { summary: null, summary_as_of: null, summary_item_count: null, summary_model: null });
    const old = teamText(now);
    await now.update({ ...teamCols, summary_json: { ...(base || {}), v: VERSION, wide: placed }, summary_updated_at: new Date(), summary_manual: false }, { transaction });
    return { old, text: now.summary, asOf: now.summary_as_of, wide: !!wideRow && placed === wideRow };
  });
  if (saved.skipped) return { ok: false, skipped: saved.skipped, status: await summaryStatus(businessId, clientId, viewer) };
  // 이전 요약은 감사 로그의 old_value 가 보관한다(§10.2) — **팀 판만**. 넓은 판의 글은 감사에도 남기지 않는다(고객 이력 화면이 감사를 읽는다)
  createAuditLog({
    userId: userId || null, businessId, action: 'client.summary_regenerate',
    targetType: 'client', targetId: client.id,
    oldValue: { summary: saved.old }, newValue: { summary: saved.text, summary_as_of: saved.asOf ? new Date(saved.asOf).toISOString() : null, origin, items: team.length, wide: saved.wide },
  });

  return { ok: true, status: await summaryStatus(businessId, clientId, viewer) };
}

/** 사람이 직접 고친 요약 — AI 가 덮지 않는다(카드에 "직접 수정한 요약" 이 뜬다). 넓은 판도 같이 지워진다. */
async function setManualSummary(businessId, clientId, { userId, platformRole = null, text }) {
  const client = await Client.findOne({ where: { id: clientId, business_id: businessId } });
  if (!client) return null;
  const oldValue = { summary: teamText(client), summary_manual: client.summary_manual };
  await client.update({
    summary: clip(text, 4000),
    summary_manual: true,
    summary_updated_at: new Date(),
    // 구조화 요약은 사람이 고친 문장과 어긋나므로 버린다 — 화면은 전문을 그린다
    summary_json: null,
  });
  createAuditLog({
    userId: userId || null, businessId, action: 'client.summary_regenerate',
    targetType: 'client', targetId: client.id,
    oldValue, newValue: { summary: clip(text, 4000), summary_manual: true, origin: 'human_edit' },
  });
  return summaryStatus(businessId, clientId, { userId, platformRole });
}

module.exports = { generateSaleSummary, summaryStatus, setManualSummary, summaryFor, teamText, SUMMARY_ATTRS, MAX_ITEMS, WINDOW_DAYS };
