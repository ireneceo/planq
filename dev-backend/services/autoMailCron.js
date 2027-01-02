// 자동 결제 메일 10분 크론 — 공휴일에 미룬 발행·안내 → 자동 독촉. 앞 차례가 끝나기 전에는 겹쳐 돌지 않는다.
// cronalive-exempt: 아래 두 함수가 워크스페이스마다 workspaceAlive 로 거른다
const TICK_MS = 10 * 60 * 1000;
let busy = false;

async function tick(now = new Date()) {
  if (busy) return null;
  busy = true;
  try {
    const deferred = await require('./autoMailDefer').runDeferralTick(now);
    const dunning = await require('./autoDunning').runDunningTick(now);
    if (Object.values(deferred).some(Boolean) || dunning.noticed || dunning.sent || dunning.held || dunning.failed) console.log('[auto-mail]', JSON.stringify({ deferred, dunning }));
    return { deferred, dunning };
  } finally { busy = false; }
}

function initAutoMailCron(io) {
  require('./autoDunning').setIo(io);
  const run = () => tick().catch((e) => console.warn('[auto-mail]', e.message));
  setTimeout(run, 60 * 1000).unref();
  setInterval(run, TICK_MS).unref();
  setInterval(() => require('./payHoliday').warnMissingYears().catch((e) => console.warn('[auto-mail] holiday years', e.message)), 24 * 3600 * 1000).unref();
}

module.exports = { initAutoMailCron, tick };
