// 기다리기 ↔ 실행 고리 (STAGE5_DESIGN §2-3)
//   - 기다리기는 실행 중에도 계속 돈다(state=running) — 그래야 중지가 바로 닿는다.
//   - 들은 깨움은 바로 ack 한다(실행 중에 온 것도) — 안 하면 서버가 기다림마다 같은 깨움을 즉시 돌려줘 쉬지 않고 묻는다.
//     실행이 덮은 순번(covered)을 따로 들고, 끝났을 때 들은 순번이 더 크면 한 번 더 돈다.
//     PC 가 꺼져 그 메모가 사라져도 대기열 일감이 정본이라 서버가 다시 깨운다(requeue·device_lost).
//   - 중지 순번이 오르면 하던 실행을 끈다(runner 가 SIGTERM → 10초 → SIGKILL). 서버가 쌓인 깨움도 비운다.
//   - 401 = 짝이 끊김(멈추고 'unpaired') · 403 pending = PlanQ 화면 확인 기다림 · 네트워크 = 2→60초 물러서기.
'use strict';
const { EventEmitter } = require('events');

const STATES = ['unpaired', 'awaiting_confirm', 'idle', 'running', 'offline', 'stopped_by_user'];

class Agent extends EventEmitter {
  constructor({ contract, runJob, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), now = () => Date.now() }) {
    super();
    this.contract = contract; this.runJob = runJob; this.sleep = sleep; this.now = now;
    this.ack = 0; this.stopAck = 0; this.covered = 0;
    this.running = null;          // { abort: AbortController, seq }
    this.state = 'idle';
    this.alive = false;
    this.waitAbort = null;
    this.backoff = 0;
    this.history = [];            // 최근 실행 — 시각·분류만(원문 없음)
    this.runs = 0;
  }
  setState(s, extra) { if (this.state !== s) { this.state = s; this.emit('state', s, extra); } }

  start() { if (this.alive) return; this.alive = true; this.loop().catch((e) => this.emit('error', e)); }
  stopLoop() { this.alive = false; if (this.waitAbort) this.waitAbort.abort(); if (this.running) this.running.abort.abort(); }
  /** 잠자기 복귀·네트워크 바뀜 — 지금 기다림을 끊고 바로 다시 붙는다 */
  kick() { this.backoff = 0; if (this.waitAbort) this.waitAbort.abort(); }

  async loop() {
    while (this.alive) {
      this.waitAbort = new AbortController();
      const r = await this.contract.wait({ state: this.running ? 'running' : 'idle', ack: this.ack, stopAck: this.stopAck, signal: this.waitAbort.signal });
      this.waitAbort = null;
      if (!this.alive) break;
      if (r.kind === 'ok') {
        this.backoff = 0;
        if (!this.running) this.setState('idle');
        const d = r.data || {};
        if (d.revoked) { this.setState('unpaired'); this.alive = false; this.emit('unpaired'); break; }
        if (d.stop && d.stop.seq > this.stopAck) {
          this.stopAck = d.stop.seq;
          this.covered = this.ack;                         // 서버가 쌓인 깨움을 비웠다 — 다시 돌지 않는다
          if (this.running) this.running.abort.abort();
          this.emit('stop');
        }
        if (d.wake && d.wake.seq > this.ack) {
          this.ack = d.wake.seq;
          if (!this.running) this.kickRun();
        }
        const ra = Number(d.retry_after) || 0;
        if (ra > 0 && !d.wake && !d.stop) await this.sleep(Math.min(ra, 60) * 1000);
        continue;
      }
      if (r.kind === 'unauthorized') { this.setState('unpaired'); this.alive = false; this.emit('unpaired'); break; }
      if (r.kind === 'pending') { this.setState('awaiting_confirm'); await this.sleep(5000); continue; }
      if (r.aborted) continue;   // kick()
      // 네트워크·서버 오류·한도 — 물러섰다가 다시
      this.backoff = Math.min(60, this.backoff ? this.backoff * 2 : 2);
      if (!this.running) this.setState('offline');
      await this.sleep(Math.max(this.backoff, Number(r.retryAfter) || 0) * 1000);
    }
  }

  kickRun() {
    if (this.running || this.ack <= this.covered) return;
    this.covered = this.ack;
    this._run();
  }

  /** 메뉴 [지금 확인] — 서버 깨움 없이 바로 한 번 돈다(순번은 건드리지 않는다) */
  runNow() {
    if (this.running) return false;
    this._run();
    return true;
  }

  _run() {
    const abort = new AbortController();
    this.running = { abort };
    this.setState('running');
    if (this.waitAbort) this.waitAbort.abort();      // 기다림을 running 으로 다시 붙인다
    (async () => {
      let out;
      try { out = await this.runJob({ stopSignal: abort.signal }); }
      catch (e) { out = { result: 'other', durationS: 0, error: String(e && e.message || e) }; }
      this.runs += 1;
      this.history.unshift({ at: new Date(this.now()).toISOString(), result: out.result });
      this.history = this.history.slice(0, 10);
      await this.contract.ran(out.result, out.durationS).catch(() => null);
      this.running = null;
      this.emit('ran', out);
      if (this.alive) {
        this.setState('idle');
        if (this.ack > this.covered) this.kickRun();  // 하는 중에 온 깨움 — 끝난 뒤 한 번 더
        else if (this.waitAbort) this.waitAbort.abort();
      }
    })();
  }

  /** 메뉴 [중지] — 이 PC 실행을 끄고 PlanQ 에도 내 하는 중 일감을 멈춰 달라고 한다 */
  async stopAll() {
    if (this.running) this.running.abort.abort();
    return this.contract.stop();
  }
}

module.exports = { Agent, STATES };
