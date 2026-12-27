// saleCandidates — Q sales «문의 후보» 탭 (2026-12-26 · D107 · docs/SALES_INTAKE_DESIGN.md §10)
//
// Irene: *"실제로는 실고객리스트만 나오고 고객으로 예상되는 리스트 쉽게 보고 확인하게 하는 거어때?
//   업무 후보 처럼 문의후보를 두는거지."* · *"오래된 메일은 그냥 가리고 오래된 메일에서 보기 하던지 해"*
//
// ★ 후보 = classifyMailThreads().autoIds (우리가 답한 적 있거나 개인 주소) **뿐**이다. 관계 증거가 없는 candidateIds 는
//   넣지 않는다 — 2026-09-17 에 없앤 옛 «후보» 칸이 그 집합이었고 22건 중 진짜 문의가 0건이었다.
// ★ 줄 단위 = 사람(saleMailBundle). «오래됨» 도 그 사람의 **최신 메일** 기준이다 — 스레드로 자르면 한 사람이 두 칸에 나뉜다.
// ★ 검색은 묶은 **뒤에** 건다 — 맞는 스레드만 묶으면 줄의 thread_ids 가 모자라, 그 줄을 처리해도 나머지가 후보에 남는다.
const { classifyMailThreads } = require('./saleInbox');
const { buildMailRows } = require('./saleMailRows');
const { bundleItems } = require('./saleMailBundle');

const CANDIDATE_RECENT_DAYS = 90;

/** @returns {{items, counts:{recent:number, old:number}, has_more:boolean}} counts 는 검색·limit 과 무관하게 전체(사람 수) */
async function listCandidates(businessId, { userId = null, q = null, old = false, limit = 100 } = {}) {
  const { autoIds, meta } = await classifyMailThreads(businessId, { userId });
  const bundles = bundleItems(await buildMailRows(autoIds, meta, { userId }));
  const cut = Date.now() - CANDIDATE_RECENT_DAYS * 86400000;
  const recent = []; const olds = [];
  for (const b of bundles) (new Date(b.at || 0).getTime() >= cut ? recent : olds).push(b);
  let rows = old ? olds : recent;
  if (q) {
    const { textMatches } = require('../utils/searchMatch');
    rows = rows.filter((b) => [b.who, b.email, b.company && b.company.name, b.preview, ...b.meta.threads.map((t) => t.title)]
      .some((x) => x && textMatches(x, q)));
  }
  const items = rows.slice(0, limit);
  if (items.length) {
    // 상담에 있다가 후보로 내려온 줄의 메모가 안 보이면 «사라졌다» 로 읽힌다 — 상담 목록과 같은 술어로 센다
    const { noteCountsForItems, applyNoteCounts } = require('./saleCommon');
    applyNoteCounts(items, await noteCountsForItems(items, userId));
  }
  return { items, counts: { recent: recent.length, old: olds.length }, has_more: rows.length > items.length };
}

module.exports = { listCandidates, CANDIDATE_RECENT_DAYS };
