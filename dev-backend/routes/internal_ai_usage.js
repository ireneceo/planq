// 내부 전용 — Q note 가 보내는 AI 사용량 · «우리 쪽 문제로 멈춤/풀림» 신호. routes/internal.js 아래에 붙는다(internal.js 500줄 넘어 나눔).
const express = require('express');
const router = express.Router();
const { successResponse } = require('../middleware/errorHandler');
const { requireInternalKey } = require('../utils/internalAuth');

router.use('/ai-usage', requireInternalKey);   // 부모도 막지만 이 파일만 따로 붙어도 열리지 않게

// ─── Q note AI 사용량 → 실비 장부(ai_usage_daily) + 브레이크 상태 ───
// POST /api/internal/ai-usage  { items: [{ purpose, model, calls, tokens_in, tokens_cached, tokens_cache_write?, tokens_out, business_id?, user_id?, test? }] } (test = 시험 이름, 개발에서만 남는다)
//   Q note(Python)는 게이트웨이(services/llm.js)를 안 지나므로 직접 모아 60초마다 보낸다. 금액은 여기서 같은 단가표로 센다
//   (Python 에 단가표를 두지 않는다 — Fable 23). items 가 비어도 된다(브레이크 상태만 묻기).
//   응답 hard_blocked=true 면 Q note 는 다듬기·번역을 건너뛴다(받아쓰기는 그대로). Q note 는 1차에서는 안 멈춘다(고객이 분으로 내는 본체 — Fable 21).
router.post('/ai-usage', async (req, res, next) => { // audit-exempt: 사용량 집계만(사용자 데이터 변경 없음)
  try {
    const aiBudget = require('../services/aiBudget');
    const items = Array.isArray(req.body && req.body.items) ? req.body.items.slice(0, 500) : [];
    let accepted = 0;
    for (const it of items) {
      if (!it || typeof it !== 'object') continue;
      const purpose = String(it.purpose || 'qnote').replace(/[^a-z0-9_]/gi, '').slice(0, 48) || 'qnote';
      const model = String(it.model || 'unknown').replace(/[^A-Za-z0-9._:-]/g, '').slice(0, 60) || 'unknown';
      aiBudget.record({
        source: 'qnote', purpose, model, testName: it.test || null,
        businessId: it.business_id, userId: it.user_id,
        calls: it.calls == null ? 1 : it.calls, blockedCalls: it.blocked_calls,
        tokensIn: it.tokens_in, tokensCached: it.tokens_cached, tokensCacheWrite: it.tokens_cache_write, tokensOut: it.tokens_out,
      });
      accepted += 1;
    }
    // 우리 쪽 문제로 멈춤/풀림 — Q note 는 60초 주기를 기다리지 않고 바로 보낸다(q-note/services/ai_outage.py)
    const aiOutage = require('../services/aiOutage');
    const fpOk = (v) => /^[0-9a-f]{8}$/.test(String(v || ''));
    const PROVIDERS = ['openai', 'deepgram'];
    const out = req.body && req.body.outage;
    if (out && PROVIDERS.includes(out.provider) && ['credit', 'auth'].includes(out.kind) && fpOk(out.key_fp)) {
      aiOutage.reportFail({ provider: out.provider, kind: out.kind, keyFp: out.key_fp, source: 'qnote', confirmed: true,
        message: String(out.code || '').replace(/[^A-Za-z0-9_ .:-]/g, '').slice(0, 80) });
    }
    const okSig = req.body && req.body.ok;
    if (okSig && PROVIDERS.includes(okSig.provider) && fpOk(okSig.key_fp)) await aiOutage.reportOk(okSig.provider, okSig.key_fp, okSig.probe ? 'probe' : 'ok_call');
    return successResponse(res, { accepted, outages: aiOutage.openList(), hard_blocked: aiBudget.hardBlocked(), ...aiBudget.snapshot() });
  } catch (err) { next(err); }
});

module.exports = router;
