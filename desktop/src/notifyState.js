// PlanQ 데스크탑 앱 — OS 알림 허락 상태 (docs/DESKTOP_NOTIFY_PERMISSION_DESIGN.md §2-1 · Fable DESIGN-CHANGE 반영).
//   Electron 에는 맥 알림 허락 상태를 «묻는» API 가 없다. 알 수 있는 신호는 실제로 보낸 알림의
//   show(성공)·failed(실패) 뿐이라, 그 결과를 여기 한 곳에 적고 읽는다. 저장 = userData/notify-state.json.
//   판정·저장만 하는 순수 모듈(Electron 을 모른다) — 시험 desktop/test/notifyState.test.js.
//   - «켜짐 → 꺼짐» 은 실패 두 번이 이어져야(한 번은 일시 오류일 수 있다 · Fable 5)
//   - 꺼짐·확인 전인 동안은 창이 앞으로 올 때·앱 시작 때 확인 알림(45초에 한 번) — 첫 «켜짐» 에서 멈춘다(Fable 2)
'use strict';

const STATES = new Set(['unknown', 'on', 'off']);
const AUTO_PROBE_GAP_MS = 45000;
const TEST_GAP_MS = 3000;

function createNotifyState({ file, fs, now = () => Date.now(), onChange = () => {} }) {
  let st = { state: 'unknown', asked: false, askedAt: 0, at: 0, reason: '', failStreak: 0 };
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (raw && STATES.has(raw.state)) {
      st = {
        state: raw.state, asked: !!raw.asked, askedAt: Number(raw.askedAt) || 0, at: Number(raw.at) || 0,
        reason: typeof raw.reason === 'string' ? raw.reason.slice(0, 200) : '', failStreak: Math.min(9, Number(raw.failStreak) || 0),
      };
    }
  } catch { /* 처음·깨진 파일 — 확인 전 */ }

  // 한 번에 바꿔 쓴다(쓰다 꺼져도 반쪽 파일이 남지 않게)
  const save = () => {
    try {
      const tmp = `${file}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(st));
      if (fs.renameSync) fs.renameSync(tmp, file); else fs.writeFileSync(file, JSON.stringify(st));
    } catch { /* 디스크 문제 — 이번 실행 동안은 메모리 값 */ }
  };
  const snapshot = () => ({ state: st.state, asked: st.asked, askedAt: st.askedAt, at: st.at, reason: st.reason, failStreak: st.failStreak });

  return {
    get: snapshot,
    /** 알림 한 건의 최종 결과 — 'on'(show 뒤 유예 안에 failed 없음) | 'off'(failed) */
    record(result, reason) {
      if (result !== 'on' && result !== 'off') return snapshot();
      const before = st.state;
      if (result === 'on') {
        st = { ...st, state: 'on', at: now(), reason: '', failStreak: 0 };
      } else {
        const streak = st.failStreak + 1;
        // 켜져 있던 것이 한 번 실패 — 아직 켜짐으로 두고 다음 확인을 기다린다
        const next = before === 'on' && streak < 2 ? 'on' : 'off';
        st = { ...st, state: next, at: now(), reason: String(reason || '').slice(0, 200), failStreak: streak };
      }
      save();
      if (st.state !== before) onChange(snapshot());
      return snapshot();
    },
    /** 첫 로그인 «스스로 묻기» 를 했다 — 한 설치에 한 번 */
    markAsked() {
      if (st.asked) return snapshot();
      st = { ...st, asked: true, askedAt: now() };
      save();
      onChange(snapshot());
      return snapshot();
    },
    /** 확인 알림이 필요한가 — 꺼짐·확인 전이거나, 켜짐인데 방금 한 번 실패했을 때 */
    needsProbe() { return st.asked && (st.state !== 'on' || st.failStreak > 0); },
  };
}

/** 자동 확인 알림(창 앞으로·앱 시작) — 필요할 때만 · 45초에 한 번 */
function judgeAutoProbe({ needs, lastAt, now }) {
  if (!needs) return false;
  return !lastAt || now - lastAt >= AUTO_PROBE_GAP_MS;
}

/** 사람이 누른 시험 알림 — 메인 창만 · 3초에 한 번 */
function judgeTest({ fromMain, lastAt, now }) {
  if (!fromMain) return { ok: false, reason: 'not_main' };
  if (lastAt && now - lastAt < TEST_GAP_MS) return { ok: false, reason: 'too_soon' };
  return { ok: true };
}

module.exports = { createNotifyState, judgeAutoProbe, judgeTest, AUTO_PROBE_GAP_MS };
