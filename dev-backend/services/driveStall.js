// services/driveStall.js — 멈춘 Drive 호출을 끊는다 (docs/GDRIVE_FINDER_EDIT_SYNC_DESIGN.md §7, 2026-12-30)
//
// 왜: Drive 동기화는 워크스페이스당 한 줄(gdriveSyncRun)이라 호출 하나가 **오류도 없이 멈추면**
//   그 워크스페이스의 동기화 전체가 서버 재시작까지 선다(Fable 완료 검증 §6.4 ①).
//   googleapis 는 기본 시간 제한이 없다. `timeout` 옵션만으로는 모자란다 — 토큰 갱신·재시도는 그 밖이다.
//   그래서 신호(abort)로 끊고, 신호를 안 듣는 호출이라도 **기다리는 쪽은 반드시 풀려난다**.
const fs = require('fs');
const { Transform } = require('stream');
const { pipeline } = require('stream/promises');
const { once } = require('events');

// 값은 호출 때 읽는다(검사가 짧게 줄여 잰다)
const limits = {
  CALL_MS: 60 * 1000,             // 목록·메타·삭제 한 번
  IDLE_MS: 30 * 1000,             // 내려받기 — 이만큼 한 바이트도 안 오면 멈춘 것
  TOTAL_MS: 10 * 60 * 1000,       // 내려받기 — 찔끔찔끔 와도 이 안에 끝나야 한다
};

function stalled(what) {
  const e = new Error(`drive_stalled: ${what}`);
  e.code = 'DRIVE_STALLED';
  return e;
}

/** signal 이 끊기면 p 가 안 끝나도 거절한다. 버려진 p 의 뒤늦은 실패는 삼키고, 뒤늦은 결과는 onLate 로 정리한다. */
function raceSignal(p, signal, onLate) {
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(signal.reason);
    if (signal.aborted) onAbort(); else signal.addEventListener('abort', onAbort, { once: true });
    Promise.resolve(p).then((v) => {
      signal.removeEventListener('abort', onAbort);
      if (signal.aborted && onLate) { try { onLate(v); } catch { /* noop */ } }
      resolve(v);
    }, (e) => { signal.removeEventListener('abort', onAbort); reject(e); });
  });
}

/** Drive 호출 하나에 시간 제한을 건다. */
async function withDeadline(what, fn, ms = limits.CALL_MS) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(stalled(what)), ms);
  try { return await raceSignal(fn(ac.signal), ac.signal); }
  finally { clearTimeout(timer); }
}

/**
 * Drive 파일 바이트를 dest 로 받는다. 멈추면(IDLE_MS 무수신 · TOTAL_MS 초과) 끊고 던진다.
 *   실패하면 열린 연결·파일을 닫은 **뒤에** 던진다 — 부른 쪽이 dest 를 지울 수 있게.
 * @param onChunk 받은 조각마다(해시·크기 세기). 여기서 던지면 받기를 멈추고 그 오류를 그대로 던진다.
 */
async function downloadToFile(drive, fileId, dest, onChunk) {
  const ac = new AbortController();
  let idle = null;
  const alive = () => { clearTimeout(idle); idle = setTimeout(() => ac.abort(stalled('no_data')), limits.IDLE_MS); };
  const total = setTimeout(() => ac.abort(stalled('too_slow')), limits.TOTAL_MS);
  let out = null;
  try {
    alive();
    const stream = await raceSignal(
      require('./gdrive').getFileStream(drive, fileId, { signal: ac.signal }), ac.signal,
      (late) => late && typeof late.destroy === 'function' && late.on('error', () => {}).destroy(),
    );
    alive();
    out = fs.createWriteStream(dest);
    const meter = new Transform({
      transform(c, _enc, cb) { try { alive(); onChunk(c); cb(null, c); } catch (e) { cb(e); } },
    });
    await pipeline(stream, meter, out, { signal: ac.signal });
  } catch (e) {
    if (out && !out.closed) await once(out, 'close').catch(() => null);
    throw ac.signal.aborted ? ac.signal.reason : e;
  } finally { clearTimeout(idle); clearTimeout(total); }
}

module.exports = { withDeadline, downloadToFile, limits };
