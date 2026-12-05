// cronalive-exempt: Business deleted_at:null 로 고른다
// KNOWLEDGE_LOOP 축1 — Cue 워크스페이스 지식 (docs/KNOWLEDGE_LOOP_DESIGN.md)
//   - getActiveCards: active 카드 → buildCueContext 주입
//   - getWorkPatternPromptBlock: 카테고리별 실측 소요시간 통계 → AI 업무 추가/시간 추정 프롬프트 주입
//   - mineWorkPatterns: 완료 업무 실측(actual_hours) SQL 통계 → pending 카드 제안 (LLM 없음 — AI 최소사용)
const { Op } = require('sequelize');
const cron = require('node-cron');

const MIN_SAMPLES = 5;      // 표본 미만 카테고리는 제안하지 않음
const WINDOW_DAYS = 180;
const MAX_CARDS_IN_PROMPT = 10;

// ★ 카드가 상한보다 많으면 **이번 질문과 겹치는 카드부터** 싣는다(2026-12-04 Cue 학습 검토).
//   옛 동작은 최근 수정순 10장 — 카드가 늘면 질문과 무관한 10장이 실리고 정작 맞는 카드는 빠진다.
//   terms = cue_context.queryTerms(질문). 겹침이 같으면(또는 terms 가 없으면) 최근 수정순 그대로.
const CANDIDATE_CAP = 300;
const MAX_PERSONAL_IN_PROMPT = 5;
const MAX_REPLY_STYLE = 3;
const REPLY_STYLE_CHARS = 300;
function cardScore(card, terms) {
  if (!terms || !terms.length) return 0;
  const title = String(card.title || '').toLowerCase();
  const body = String(card.body || '').toLowerCase();
  let s = 0;
  for (const t of terms) { if (title.includes(t)) s += 2; else if (body.includes(t)) s += 1; }
  return s;
}
function rankByTerms(rows, limit, terms) {
  if (rows.length <= limit) return rows;
  return rows.map((c, i) => ({ c, i, s: cardScore(c, terms) }))
    .sort((a, b) => (b.s - a.s) || (a.i - b.i))
    .slice(0, limit).map((x) => x.c);
}
// 팀 카드(내부 화면 Cue) — scope='workspace' 고정(Fable 차단 2: 빠지면 개인 카드가 전원 프롬프트에 실린다).
//   reply_style 은 «사실» 이 아니라 고객 답장 형식이라 이 블록에 섞지 않는다(전용 getReplyStyleBlock).
async function getActiveCards(businessId, limit = MAX_CARDS_IN_PROMPT, terms = []) {
  const { CueKnowledge } = require('../models');
  const rows = await CueKnowledge.findAll({
    where: { business_id: businessId, scope: 'workspace', status: 'active', kind: { [Op.ne]: 'reply_style' } },
    order: [['updated_at', 'DESC']],
    limit: terms && terms.length ? CANDIDATE_CAP : limit,
  });
  return rankByTerms(rows, limit, terms);
}

// active 카드 → 프롬프트 섹션 텍스트 (없으면 '')
async function buildKnowledgeBlock(businessId, terms = []) {
  try {
    const cards = await getActiveCards(businessId, MAX_CARDS_IN_PROMPT, terms);
    if (!cards.length) return '';
    // ★ kind 는 DB ENUM 이다 — 그대로 실으면 답변에 'work_pattern' 이 나간다(Fable 권고).
    const { label } = require('./cueLabels');
    const lines = cards.map((c) => `- [${label('knowledgeKind', c.kind)}] ${c.title}: ${String(c.body).slice(0, 300)}`);
    return `# 워크스페이스 지식 (팀이 확정한 사실 — 답변에 우선 반영)\n${lines.join('\n')}`;
  } catch (e) {
    console.warn('[cueKnowledge] block build failed:', e.message);
    return '';
  }
}

// 개인 선호 — 그 사람이 묻는 Q helper 에만(부르는 쪽이 personalScope self + 내부 질문자를 확인한다).
//   항상 scope='personal' AND user_id=:me AND business_id=:bid. 팀 «사실» 블록과 따로(Fable 비차단).
async function buildPersonalBlock(businessId, userId, terms = []) {
  try {
    if (!businessId || !userId) return '';
    const { CueKnowledge } = require('../models');
    const rows = await CueKnowledge.findAll({
      where: { business_id: businessId, scope: 'personal', user_id: userId, status: 'active' },
      order: [['updated_at', 'DESC']], limit: 100,
    });
    const cards = rankByTerms(rows, MAX_PERSONAL_IN_PROMPT, terms);
    if (!cards.length) return '';
    const lines = cards.map((c) => `- ${c.title}: ${String(c.body).slice(0, 300)}`);
    return `# 이 사람의 선호 (질문한 본인이 남긴 것 — 사실이 아니라 답하는 방식·형식의 선호. 워크스페이스 사실과 다르면 사실이 우선)\n${lines.join('\n')}`;
  } catch (e) {
    console.warn('[cueKnowledge] personal block failed:', e.message);
    return '';
  }
}

// 고객방 답장 방식 — 고객에게 가는 답(cue_orchestrator)에만 쓰는 **전용 조회**(Fable Q2).
//   buildKnowledgeBlock 에 플래그를 달아 재사용하지 않는다(기본값이 «안 실림» 이어야 한다).
//   대표·관리자가 확인창을 보고 수락한 것만(decided_by 있음) · 최대 3장 · 장당 300자.
async function getReplyStyleCards(businessId) {
  const { CueKnowledge } = require('../models');
  return CueKnowledge.findAll({
    where: { business_id: businessId, scope: 'workspace', kind: 'reply_style', status: 'active', decided_by: { [Op.ne]: null } },
    order: [['updated_at', 'DESC']], limit: MAX_REPLY_STYLE,
  });
}
async function getReplyStyleBlock(businessId) {
  try {
    if (!businessId) return '';
    const cards = await getReplyStyleCards(businessId);
    if (!cards.length) return '';
    const lines = cards.map((c) => `- ${String(`${c.title}: ${c.body}`).slice(0, REPLY_STYLE_CHARS)}`);
    return `## 이 워크스페이스의 답장 방식 (팀이 확인한 형식 규칙)\n`
      + `말투·형식·순서만 따른다. 사실·가격·일정·약속의 근거로 쓰지 않는다. 위 규칙(담당자 연결·추측 금지)이 이 항목보다 우선한다.\n${lines.join('\n')}`;
  } catch (e) {
    console.warn('[cueKnowledge] reply style block failed:', e.message);
    return '';
  }
}

// 카테고리별 실측 소요시간 통계 (완료 업무, actual_hours > 0)
async function computeWorkPatternStats(businessId) {
  const { sequelize } = require('../config/database');
  const [rows] = await sequelize.query(
    `SELECT category, COUNT(*) n, ROUND(AVG(actual_hours),1) avg_h,
            ROUND(MIN(actual_hours),1) min_h, ROUND(MAX(actual_hours),1) max_h
     FROM tasks
     WHERE business_id = ? AND status = 'completed' AND actual_hours > 0
       AND category IS NOT NULL AND category != ''
       AND updated_at >= NOW() - INTERVAL ${WINDOW_DAYS} DAY
     GROUP BY category HAVING n >= ${MIN_SAMPLES}
     ORDER BY n DESC LIMIT 20`,
    { replacements: [businessId] },
  );
  return rows;
}

// AI 업무 추가·시간 추정 프롬프트용 실측 통계 블록 (없으면 '')
async function getWorkPatternPromptBlock(businessId) {
  try {
    if (!businessId) return '';
    const stats = await computeWorkPatternStats(businessId);
    if (!stats.length) return '';
    const lines = stats.map((s) => `- ${s.category}: 평균 ${s.avg_h}h (${s.min_h}~${s.max_h}h, 완료 ${s.n}건 실측)`);
    return `\n\n[이 워크스페이스의 카테고리별 실측 소요시간 — estimated_hours 판단에 우선 사용]\n${lines.join('\n')}`;
  } catch (e) {
    console.warn('[cueKnowledge] work pattern block failed:', e.message);
    return '';
  }
}

// ── 채굴 (SQL 만, LLM 0) — 2단계 (docs/CUE_LEARNING_LOOP_2_DESIGN.md §3 ③ · §8 Q3) ──
//   카드마다 근거 열쇠 meta.key. 같은 열쇠로:
//     pending 있으면 → 그 카드를 새 수치로 갱신(제안은 1장)
//     active 있으면 → 본문은 사람이 확정한 것이라 조용히 안 바꾼다(meta 통계만). 수치가 ±30% 넘게 바뀌면 갱신 제안 pending 1장.
//     최근 90일 안에 rejected → 다시 제안하지 않는다(옛 결함: 거절해도 매주 월요일 재제안).
const REJECT_COOLDOWN_DAYS = 90;
const OWNER_MIN_SAMPLES = 8;
const OWNER_MIN_COUNT = 5;
const OWNER_MIN_SHARE = 0.6;

function keyWhere(businessId, key, legacyCategory = null) {
  const { sequelize } = require('../config/database');
  const jx = (path) => sequelize.fn('JSON_UNQUOTE', sequelize.fn('JSON_EXTRACT', sequelize.col('meta'), sequelize.literal(`"$.${path}"`)));
  const ors = [sequelize.where(jx('key'), key)];
  // 옛 실측 카드(meta.key 없이 meta.category 만) — 같은 근거로 본다
  if (legacyCategory) ors.push({ [Op.and]: [{ kind: 'work_pattern' }, sequelize.where(jx('key'), null), sequelize.where(jx('category'), legacyCategory)] });
  return { business_id: businessId, scope: 'workspace', [Op.or]: ors };
}

/** 한 근거의 제안. num = 변동 판정용 대표 수치. */
async function proposeMined(businessId, { key, kind, title, body, meta, num, legacyCategory = null }) {
  const { CueKnowledge } = require('../models');
  const rows = await CueKnowledge.findAll({ where: keyWhere(businessId, key, legacyCategory), order: [['id', 'DESC']] });
  const pending = rows.find((r) => r.status === 'pending');
  const active = rows.find((r) => r.status === 'active');
  const rejected = rows.find((r) => r.status === 'rejected');
  const fullMeta = { ...meta, key, num };
  if (pending) { await pending.update({ title, body, meta: { ...(pending.meta || {}), ...fullMeta } }); return 'updated'; }
  if (active) {
    // 기준 수치는 처음 본 값으로 고정한다(base_num) — 매주 덮어쓰면 조금씩 변하는 값이 ±30% 문턱에 영영 안 걸린다(Fable 비차단 5)
    const prev = Number(active.meta?.base_num ?? active.meta?.num ?? active.meta?.avg_h);
    await active.update({ meta: { ...(active.meta || {}), ...meta, key, num, base_num: Number.isFinite(prev) ? prev : num } });
    if (Number.isFinite(prev) && prev > 0 && Math.abs(num - prev) / prev > 0.3) {
      await CueKnowledge.create({ business_id: businessId, scope: 'workspace', kind, title, body, source: 'auto_mined', status: 'pending', meta: { ...fullMeta, update_of: active.id } });
      return 'created';
    }
    return 'kept';
  }
  if (rejected && rejected.decided_at && Date.now() - new Date(rejected.decided_at).getTime() < REJECT_COOLDOWN_DAYS * 86400000) return 'cooldown';
  await CueKnowledge.create({ business_id: businessId, scope: 'workspace', kind, title, body, source: 'auto_mined', status: 'pending', meta: fullMeta });
  return 'created';
}

// ① 실측 시간(기존) — 열쇠 actual:<분류>
async function mineWorkPatterns(businessId) {
  const stats = await computeWorkPatternStats(businessId);
  const tally = { created: 0, updated: 0 };
  for (const s of stats) {
    const r = await proposeMined(businessId, {
      key: `actual:${s.category}`, kind: 'work_pattern', legacyCategory: s.category,
      title: `${s.category} 업무 실측 소요시간`,
      body: `이 워크스페이스에서 "${s.category}" 카테고리 업무는 평균 ${s.avg_h}시간 걸립니다 (범위 ${s.min_h}~${s.max_h}h, 최근 ${WINDOW_DAYS}일 완료 ${s.n}건 실측 기준).`,
      meta: { category: s.category, ...s }, num: Number(s.avg_h),
    });
    if (r === 'created') tally.created++; else if (r === 'updated') tally.updated++;
  }
  return { businessId, stats: stats.length, ...tally };
}

// ② 사람이 정한 추정 시간 — 실측이 없는 분류만. 열쇠 estimate:<분류>
async function mineEstimatePatterns(businessId) {
  const { sequelize } = require('../config/database');
  const [rows] = await sequelize.query(
    `SELECT t.category, te.value
       FROM task_estimations te JOIN tasks t ON t.id = te.task_id AND t.business_id = te.business_id
      WHERE te.business_id = ? AND te.source = 'user' AND te.value > 0
        AND t.category IS NOT NULL AND t.category != ''
        AND te.created_at >= NOW() - INTERVAL ${WINDOW_DAYS} DAY`,
    { replacements: [businessId] },
  );
  const actualCats = new Set((await computeWorkPatternStats(businessId)).map((s) => s.category));
  const by = new Map();
  for (const r of rows) { if (!actualCats.has(r.category)) { if (!by.has(r.category)) by.set(r.category, []); by.get(r.category).push(Number(r.value)); } }
  const tally = { created: 0, updated: 0, stats: 0 };
  for (const [cat, vals] of by) {
    if (vals.length < MIN_SAMPLES) continue;
    tally.stats++;
    vals.sort((a, b) => a - b);
    const med = vals.length % 2 ? vals[(vals.length - 1) / 2] : (vals[vals.length / 2 - 1] + vals[vals.length / 2]) / 2;
    const r = await proposeMined(businessId, {
      key: `estimate:${cat}`, kind: 'work_pattern',
      title: `${cat} 업무 예상 시간`,
      body: `이 워크스페이스에서 "${cat}" 분류 업무는 보통 ${Math.round(med * 4) / 4}시간으로 잡습니다 (사람이 정한 예상 시간 중앙값, 최근 ${WINDOW_DAYS}일 ${vals.length}건).`,
      meta: { category: cat, median_h: med, n: vals.length }, num: med,
    });
    if (r === 'created') tally.created++; else if (r === 'updated') tally.updated++;
  }
  return tally;
}

// ③ 분류별 주 담당 — 표본 ≥8 · 그 사람 ≥5 · 비중 ≥60% · 활성 직원 ≥2 인 워크스페이스 · 지금 멤버만(Fable Q3). 열쇠 owner:<분류>
async function mineCategoryOwners(businessId) {
  const { sequelize } = require('../config/database');
  const { Business, BusinessMember } = require('../models');
  const biz = await Business.findOne({ where: { id: businessId, deleted_at: null }, attributes: ['id', 'owner_id'] });
  if (!biz) return { created: 0, updated: 0, stats: 0 };
  const staff = await BusinessMember.findAll({ where: { business_id: businessId, removed_at: null, role: { [Op.in]: ['owner', 'admin', 'member'] } }, attributes: ['user_id'] });
  const active = new Set(staff.map((m) => Number(m.user_id)).filter(Boolean));
  if (biz.owner_id) active.add(Number(biz.owner_id));
  if (active.size < 2) return { created: 0, updated: 0, stats: 0, skipped: 'single_staff' };
  const [rows] = await sequelize.query(
    `SELECT category, assignee_id, COUNT(*) n FROM tasks
      WHERE business_id = ? AND status = 'completed' AND assignee_id IS NOT NULL
        AND category IS NOT NULL AND category != ''
        AND updated_at >= NOW() - INTERVAL ${WINDOW_DAYS} DAY
      GROUP BY category, assignee_id`,
    { replacements: [businessId] },
  );
  const byCat = new Map();
  for (const r of rows) { if (!byCat.has(r.category)) byCat.set(r.category, []); byCat.get(r.category).push({ uid: Number(r.assignee_id), n: Number(r.n) }); }
  const picks = [];
  for (const [cat, list] of byCat) {
    const total = list.reduce((a, x) => a + x.n, 0);
    const top = list.sort((a, b) => b.n - a.n)[0];
    if (total >= OWNER_MIN_SAMPLES && top.n >= OWNER_MIN_COUNT && top.n / total >= OWNER_MIN_SHARE && active.has(top.uid)) picks.push({ cat, total, top });
  }
  if (!picks.length) return { created: 0, updated: 0, stats: 0 };
  const { getMemberNameMap } = require('./displayName');
  const names = await getMemberNameMap(businessId, picks.map((p) => p.top.uid));
  const tally = { created: 0, updated: 0, stats: picks.length };
  for (const p of picks) {
    const nm = names.get(p.top.uid);
    const name = nm?.name || nm?.name_localized;
    if (!name) continue;
    const share = Math.round((p.top.n / p.total) * 100);
    const r = await proposeMined(businessId, {
      key: `owner:${p.cat}`, kind: 'work_pattern',
      title: `${p.cat} 업무 주 담당`,
      body: `"${p.cat}" 분류 업무는 주로 ${name} 님이 맡습니다 (최근 ${WINDOW_DAYS}일 완료 ${p.total}건 중 ${p.top.n}건, ${share}%).`,
      meta: { category: p.cat, user_id: p.top.uid, n: p.total, top_n: p.top.n }, num: share,
    });
    if (r === 'created') tally.created++; else if (r === 'updated') tally.updated++;
  }
  return tally;
}

async function mineAll(businessId) {
  const a = await mineWorkPatterns(businessId);
  const b = await mineEstimatePatterns(businessId);
  const c = await mineCategoryOwners(businessId);
  return { businessId, actual: a, estimate: b, owners: c, created: (a.created || 0) + (b.created || 0) + (c.created || 0) };
}

async function runKnowledgeMining() {
  const { Business } = require('../models');
  // 삭제된 워크스페이스는 채굴하지 않는다.
  const bizIds = (await Business.findAll({ attributes: ['id'], where: { deleted_at: null } })).map((b) => b.id);
  const results = [];
  for (const id of bizIds) {
    try { results.push(await mineAll(id)); }
    catch (e) { console.warn('[cueKnowledge] mine biz', id, e.message); }
  }
  const created = results.reduce((s, r) => s + (r.created || 0), 0);
  console.log(`[cueKnowledge] mining — ${bizIds.length} biz, pending 제안 ${created}건`);
  return { businesses: bizIds.length, created, results };
}

function initCueKnowledgeCron() {
  // 주 1회 월 05:20 KST — wikiQuestionCluster(05:00) 이후
  cron.schedule('20 5 * * 1', () => {
    runKnowledgeMining().catch((e) => console.error('[cueKnowledge] cron', e.message));
  }, { timezone: 'Asia/Seoul' });
  // 주 1회 월 05:40 KST — 고객방 초안 고침 → «고객 답장 방식» 제안(지운 워크스페이스 제외는 그 함수가)
  cron.schedule('40 5 * * 1', () => {
    require('./cueReplyStyleLearn').runReplyStyleLearning().catch((e) => console.error('[cueReplyStyleLearn] cron', e.message));
  }, { timezone: 'Asia/Seoul' });
  // 매일 04:50 KST — 고침 원문 정리(학습에 쓰인 것 + 60일 지난 것)
  cron.schedule('50 4 * * *', () => {
    require('./cueCorrections').cleanupCorrections()
      .then((n) => { if (n) console.log(`[cueCorrections] cleanup ${n}건`); })
      .catch((e) => console.error('[cueCorrections] cleanup', e.message));
  }, { timezone: 'Asia/Seoul' });
  console.log('[cueKnowledge] cron registered (Mon 05:20 mining · Mon 05:40 reply style · daily 04:50 cleanup KST)');
}

module.exports = {
  cardScore, getActiveCards, buildKnowledgeBlock, buildPersonalBlock, getReplyStyleCards, getReplyStyleBlock,
  getWorkPatternPromptBlock, computeWorkPatternStats, mineWorkPatterns, mineEstimatePatterns, mineCategoryOwners, mineAll,
  runKnowledgeMining, initCueKnowledgeCron,
};
