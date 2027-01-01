// 마음 날씨 — 본인 기록 (docs/MIND_WEATHER_DESIGN.md · D158)
//   ★ 요청에서 사용자 번호를 받는 자리가 없다. 읽기·쓰기 조건은 언제나 로그인한 사람이다.
//   ★ 못 쓰는 사람(꺼진 워크스페이스·고객·대리 로그인·준비 안 된 언어)에게는 next('router') — 없는 주소와 똑같은 답이 나간다.
//     예외는 하나: DELETE /entries 는 꺼진 뒤에도 남은 기록이 있는 본인에게 열려 있다(1-1).
//   ★ 감사 기록·알림·사용 통계를 남기지 않는다. 오류 기록은 코드와 주소 모양만(본문·문구 없음).
const express = require('express');
const { authenticateToken } = require('../middleware/auth');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { requestScope, staleResponse } = require('../middleware/workspaceContext');
const flag = require('../services/mindWeather/flag');
const catalog = require('../services/mindWeather/catalog');
const entries = require('../services/mindWeather/entries');
const prefs = require('../services/mindWeather/prefs');
const ask = require('../services/mindWeather/ask');
const { together, summary } = require('../services/mindWeather/together');
const { factsFor } = require('../services/mindWeather/facts');
const { changed } = require('../services/mindWeather/signal');
const { MindError } = require('../services/mindWeather/errors');

const router = express.Router();
const noStore = (res) => res.setHeader('Cache-Control', 'no-store');

router.use(authenticateToken);

// audit-exempt: 본인 전용 기록 — 남기면 관리자 화면에 «○○ 님이 기분을 지웠다» 가 뜬다(D158)
router.delete('/entries', async (req, res, next) => {
  try {
    if (req.user.impersonator || !(await flag.hasRecords(req.user.id))) return next('router');
    // 어디서든 쓰고 있는 사람은 일기만, 아무 데서도 못 쓰게 된 사람은 설정·«잘 듣는 방법» 까지 행째
    //   — 지금 창의 워크스페이스로 가르지 않는다(꺼진 곳에서 눌렀다고 다른 곳의 설정이 사라지면 안 된다)
    const removed = await flag.usableAnywhere(req.user.id) ? await entries.removeAll(req.user.id) : await entries.wipeUser(req.user.id);
    noStore(res);
    changed(req.app.get('io'), req.user.id);
    return successResponse(res, { removed });
  } catch (e) { return next(e); }
});

router.use(async (req, res, next) => {
  const explicit = (req.query && req.query.business_id) || (req.body && req.body.business_id);
  const scope = requestScope(req, explicit);
  const ctx = await flag.contextOf({ userId: req.user.id, businessId: scope.businessId || scope.canonical, impersonator: req.user.impersonator });
  if (!ctx) return next('router');
  if (scope.stale) return staleResponse(res, scope);   // 다른 창에서 워크스페이스를 바꿨다 — 쓸 수 있는 사람에게만 말한다
  req.mind = ctx;
  noStore(res);
  return next();
});

const handle = (fn, { signal = false } = {}) => async (req, res, next) => {
  try {
    const data = await fn(req.mind, req);
    if (signal) changed(req.app.get('io'), req.mind.userId);
    return successResponse(res, data);
  } catch (e) { return next(e); }
};
const range = (req) => ({ from: req.query.from || null, to: req.query.to || null });
const body = (req) => (req.body && typeof req.body === 'object' ? req.body : {});

router.get('/catalog', handle(async (ctx) => catalog.publicCatalog(ctx.lang)));
router.get('/cities', handle(async (ctx) => ({ cities: catalog.publicCities(ctx.lang), source: 'MET Norway (CC BY 4.0)' })));

router.get('/settings', handle((ctx) => prefs.view(ctx)));
router.post('/start', handle((ctx, req) => prefs.start(ctx, body(req)), { signal: true }));      // audit-exempt: 본인 전용 기록(D158)
router.post('/stop', handle((ctx, req) => prefs.stop(ctx, body(req)), { signal: true }));        // audit-exempt: 본인 전용 기록(D158)
router.put('/settings', handle((ctx, req) => prefs.update(ctx, body(req)), { signal: true }));   // audit-exempt: 본인 전용 기록(D158)
router.get('/helps', handle((ctx) => prefs.getHelps(ctx)));
router.put('/helps', handle((ctx, req) => prefs.setHelps(ctx, body(req))));                      // audit-exempt: 본인 전용 기록(D158)

router.get('/today', handle(async (ctx) => {
  const t = await ask.today(ctx);
  const own = await entries.getOne(ctx, t.date);
  return { ...t, entry: own.entry, extra_words: own.extra_words };
}));
router.post('/today', handle((ctx, req) => ask.mark(ctx, body(req)), { signal: true }));         // audit-exempt: 본인 전용 기록(D158)

router.get('/entries', handle(async (ctx, req) => { await prefs.started(ctx.userId); return entries.list(ctx, range(req)); }));
router.get('/entries/:date', handle(async (ctx, req) => {
  await prefs.started(ctx.userId);
  const { row, ...one } = await entries.getOne(ctx, req.params.date);
  // 기록이 없는 날도 그날 일은 보이지 않는다 — 기록이 있는 날의 곁들임이다
  return { ...one, facts: row ? (await factsFor(ctx.userId, [row])).get(row.date) : null };
}));
// audit-exempt: 본인 전용 기록(D158)
router.put('/entries/:date', handle(async (ctx, req) => {
  const p = await prefs.started(ctx.userId);
  if (p.mode !== 'diary') throw new MindError('mode_today', 409);   // «오늘만 고르기» — 정말 저장하지 않는다
  const entry = await entries.save(ctx, req.params.date, body(req), { cityKey: p.city_key });
  const t = await ask.today(ctx);
  if (entry.date === t.date && !t.answered) await ask.mark(ctx, { action: 'answered' });
  return { entry, extra_words: catalog.extraWords(entry.words, ctx.lang) };
}, { signal: true }));
// audit-exempt: 본인 전용 기록(D158)
router.delete('/entries/:date', handle(async (ctx, req) => {
  const removed = await entries.removeOne(ctx, req.params.date);
  if (!removed) throw new MindError('not_found', 404);
  return { removed };
}, { signal: true }));

router.get('/summary', handle(async (ctx, req) => { await prefs.started(ctx.userId); return summary(ctx, range(req)); }));
router.get('/together', handle(async (ctx, req) => { await prefs.started(ctx.userId); return together(ctx, range(req)); }));

// 공통 오류 처리기로 넘기지 않는다 — 그쪽은 오류 문구와 stack 을 남긴다
router.use((err, req, res, next) => {   // eslint-disable-line no-unused-vars
  if (res.headersSent) return res.end();
  noStore(res);
  if (err instanceof MindError) return errorResponse(res, err.code, err.status, err.code);
  console.error('[mind-weather]', req.method, req.route ? req.route.path : '-', (err.parent && err.parent.code) || err.code || err.name);
  return errorResponse(res, 'Internal server error', 500);
});

module.exports = router;
