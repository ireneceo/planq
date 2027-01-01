// «함께 나타난 모습»·이번 달 한 줄 — 평균·점수·비교 문장을 만들지 않는다. «며칠» 과 «그날 고른 것» 의 수만 (docs/MIND_WEATHER_DESIGN.md 5절)
'use strict';
const catalog = require('./catalog');
const { readRange } = require('./entries');
const { factsFor } = require('./facts');

const MIN_DAYS = 3;   // 한 칸이 이보다 적으면 수 대신 few:true — 화면은 «조금 더 쌓이면 보여 드릴게요»
const TOP_WORDS = 5;

// 경계는 아래 포함·위 미포함. 값이 없으면(null) 어느 칸에도 넣지 않고 unknown_days 로 센다.
const H = 3600;
const AXES = {
  weekday: { keys: ['1', '2', '3', '4', '5', '6', '7'], of: (r) => String(new Date(`${r.date}T00:00:00Z`).getUTCDay() || 7) },   // 1=월 … 7=일
  month: { keys: null, of: (r) => r.date.slice(0, 7) },
  sky: { keys: ['clear', 'cloudy', 'rain', 'snow'], of: (r, f) => f.sky },
  meetings: { keys: ['0', '1-2', '3+'], of: (r, f) => (f.meetings === null ? null : f.meetings === 0 ? '0' : f.meetings < 3 ? '1-2' : '3+') },
  done: { keys: ['0', '1-2', '3-5', '6+'], of: (r, f) => (f.done === null ? null : f.done === 0 ? '0' : f.done < 3 ? '1-2' : f.done < 6 ? '3-5' : '6+') },
  hours: { keys: ['<4', '4-8', '8-10', '10+'], of: (r, f) => (f.work_sec === null ? null : f.work_sec < 4 * H ? '<4' : f.work_sec < 8 * H ? '4-8' : f.work_sec < 10 * H ? '8-10' : '10+') },
};

/** 많은 순 · 같은 수면 번호 순 */
function tally(list) {
  const n = new Map();
  for (const id of list) n.set(id, (n.get(id) || 0) + 1);
  return [...n].map(([id, count]) => ({ id, count })).sort((a, b) => b.count - a.count || (a.id < b.id ? -1 : 1));
}
/** «잘 모르겠어요» 만 있는 날은 «며칠» 에 넣지 않는다 — 일기 맨 위 수와 같은 수다 */
const counted = (rows) => rows.filter((r) => r.weather || r.words.length);

function build(rows, facts) {
  const axes = {};
  for (const [name, ax] of Object.entries(AXES)) {
    const cell = new Map(); let unknown = 0;
    for (const r of rows) {
      const k = ax.of(r, facts.get(r.date));
      if (k === null) { unknown += 1; continue; }
      cell.set(k, [...(cell.get(k) || []), r]);
    }
    axes[name] = {
      unknown_days: unknown,
      cells: (ax.keys || [...cell.keys()].sort()).map((key) => {
        const rs = cell.get(key) || [];
        if (rs.length < MIN_DAYS) return { key, few: true };
        return { key, days: rs.length, weathers: tally(rs.map((r) => r.weather).filter(Boolean)), words: tally(rs.flatMap((r) => r.words)).slice(0, TOP_WORDS) };
      }),
    };
  }
  return axes;
}

async function together(ctx, range) {
  const { rows, unreadable } = await readRange(ctx.userId, range);
  const use = counted(rows);
  return { days: use.length, unreadable, axes: build(use, await factsFor(ctx.userId, use)), extra_words: catalog.extraWords(use.flatMap((r) => r.words), ctx.lang) };
}

/** 일기 맨 위 한 줄과 마음 구름 — top 은 가장 자주 고른 날씨(같은 수면 나란히) */
async function summary(ctx, range) {
  const { rows, unreadable } = await readRange(ctx.userId, range);
  const use = counted(rows);
  const w = tally(use.map((r) => r.weather).filter(Boolean));
  return {
    ...(use.length < MIN_DAYS ? { few: true } : { days: use.length, top: w.filter((x) => x.count === w[0].count).map((x) => x.id) }),
    unreadable, words: tally(use.flatMap((r) => r.words)), extra_words: catalog.extraWords(use.flatMap((r) => r.words), ctx.lang),
  };
}

module.exports = { together, summary, build, MIN_DAYS };
