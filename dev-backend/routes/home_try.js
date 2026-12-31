// POST /api/home-try (공개 · 무인증) — 한국어 홈 «직접 눌러 보는 칸». 본문 { text } 하나, 답은 할 일 제목·마감뿐 (docs/HOME_TRY_DESIGN.md)
//   한도·실패는 오류가 아니라 200 { example:true } — 화면이 준비된 «예시» 를 보여 준다.
//   ★ 받은 글을 로그·오류 문구에 넣지 않는다. next(err) 로 넘기지 않는다(공용 오류 기록이 문구를 남긴다).
const router = require('express').Router();
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { perUserDaily } = require('../middleware/costGuard');
const homeTry = require('../services/homeTry');

router.use((req, res, next) => {
  if (!homeTry.isOpen()) return errorResponse(res, 'not_found', 404);
  res.setHeader('Cache-Control', 'no-store');
  return next();
});

const limited = (_req, res) => successResponse(res, { example: true, reason: 'limit' });
const checkBody = (req, res, next) => {
  const text = req.body && req.body.text;
  if (typeof text !== 'string' || !text.trim() || text.length > homeTry.MAX_CHARS) return errorResponse(res, 'invalid_text', 400);
  return next();
};

// audit-exempt: 아무것도 저장하지 않는 공개 체험 — 적은 글을 남기지 않는 것이 약속이다
router.post('/', checkBody, ...perUserDaily('home-try', { perMin: 3, perDay: 10, handler: limited }), async (req, res) => {
  try {
    return successResponse(res, await homeTry.tryText(req.body.text.trim()));
  } catch (e) {
    console.warn('[homeTry] 처리 실패', e && e.name);   // 문구(message)는 글을 담을 수 있어 이름만
    return successResponse(res, { example: true, reason: 'busy' });
  }
});

module.exports = router;
