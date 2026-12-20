// node desktop/test/notifyState.test.js — OS 알림 허락 상태(desktop/src/notifyState.js) 판정·저장 시험.
//   docs/DESKTOP_NOTIFY_PERMISSION_DESIGN.md §2-1. 양성 대조: 판정을 일부러 틀리게 한 모듈이면 실패해야 한다(맨 끝).
'use strict';

const real = require('../src/notifyState');

function memFs(init) {
  const files = { ...(init || {}) };
  return {
    files,
    readFileSync: (f) => { if (!(f in files)) throw new Error('ENOENT'); return files[f]; },
    writeFileSync: (f, s) => { files[f] = s; },
    renameSync: (a, b) => { files[b] = files[a]; delete files[a]; },
  };
}

function suite(mod) {
  const fails = [];
  const ok = (name, cond, extra) => { if (!cond) fails.push(`${name} ${extra !== undefined ? JSON.stringify(extra) : ''}`); };
  const F = '/u/notify-state.json';
  let t = 1000;
  const fs = memFs();
  const changes = [];
  const s = mod.createNotifyState({ file: F, fs, now: () => t, onChange: (v) => changes.push(v.state) });

  // 1 처음 = unknown · asked=false · 묻기 전엔 확인 알림 안 함
  ok('처음 unknown', s.get().state === 'unknown' && s.get().asked === false, s.get());
  ok('묻기 전 확인 안 함', s.needsProbe() === false);
  s.markAsked();
  ok('묻기 뒤 askedAt · 확인 필요', s.get().askedAt === 1000 && s.needsProbe() === true, s.get());

  // 2 확인 전 → 실패 한 번이면 바로 꺼짐(켜진 적이 없다)
  s.record('off', 'not allowed');
  ok('unknown → 실패 1번 = off', s.get().state === 'off', s.get());
  // 3 켜짐 · 같은 값은 알림 1번
  s.record('on'); s.record('on');
  ok('show → on', s.get().state === 'on' && s.get().failStreak === 0 && s.needsProbe() === false, s.get());
  // 4 켜짐 → 실패 1번은 아직 켜짐(확인 필요) · 2번이면 꺼짐 · 사유 200자
  s.record('off', 'x'.repeat(500));
  ok('on → 실패 1번 = 아직 on · 확인 필요', s.get().state === 'on' && s.needsProbe() === true, s.get());
  s.record('off', 'x'.repeat(500));
  ok('on → 실패 2번 = off · 사유 200자', s.get().state === 'off' && s.get().reason.length === 200, s.get().state);
  ok('바뀜 알림 순서', changes.join(',') === 'unknown,off,on,off', changes);
  // 실패 사이에 성공이 끼면 다시 0부터
  s.record('on'); s.record('off'); s.record('on'); s.record('off');
  ok('성공이 끼면 연속 실패 아님', s.get().state === 'on', s.get());
  s.record('maybe');
  ok('모르는 값 무시', s.get().state === 'on');

  // 5 저장·다시 읽기(한 번에 바꿔 쓰기 — 임시 파일 안 남음)
  const s2 = mod.createNotifyState({ file: F, fs });
  ok('저장 → 다시 읽기', s2.get().state === 'on' && s2.get().asked === true && s2.get().failStreak === 1, s2.get());
  ok('임시 파일 안 남음', !(`${F}.tmp` in fs.files));
  ok('모르는 저장값 → unknown', mod.createNotifyState({ file: F, fs: memFs({ [F]: '{"state":"granted"}' }) }).get().state === 'unknown');
  ok('깨진 파일 → unknown', mod.createNotifyState({ file: F, fs: memFs({ [F]: '{oops' }) }).get().state === 'unknown');

  // 6 자동 확인 — 필요할 때만 · 45초에 한 번
  ok('필요 없으면 안 함', mod.judgeAutoProbe({ needs: false, lastAt: 0, now: 100000 }) === false);
  ok('45초 안 두 번째 안 함', mod.judgeAutoProbe({ needs: true, lastAt: 80000, now: 100000 }) === false);
  ok('45초 지나면 함', mod.judgeAutoProbe({ needs: true, lastAt: 50000, now: 100000 }) === true);
  // 7 시험 알림 — 메인 창만 · 3초
  ok('메인 창 아니면 거절', mod.judgeTest({ fromMain: false, lastAt: 0, now: 10000 }).reason === 'not_main');
  ok('3초 안 거절', mod.judgeTest({ fromMain: true, lastAt: 9000, now: 10000 }).reason === 'too_soon');
  ok('정상', mod.judgeTest({ fromMain: true, lastAt: 6000, now: 10000 }).ok === true);
  return fails;
}

const fails = suite(real);
// 양성 대조 — ① 메인 창 검사를 뺀 판정 ② 실패 한 번에 바로 꺼지는 상태 — 둘 다 시험이 잡아야 한다
const brokenA = suite({ ...real, judgeTest: (a) => real.judgeTest({ ...a, fromMain: true }) });
const brokenB = suite({
  ...real,
  createNotifyState: (o) => {
    const s = real.createNotifyState(o);
    return { ...s, record: (r, why) => { const v = s.record(r, why); if (r === 'off' && v.state === 'on') return s.record('off', why); return v; } };
  },
});

if (fails.length) { console.error('❌ notifyState', fails); process.exit(1); }
if (!brokenA.length || !brokenB.length) { console.error('❌ 양성 대조가 뒤집히지 않았다', brokenA.length, brokenB.length); process.exit(1); }
console.log(`✅ notifyState 통과 · 양성 대조 실패 A ${brokenA.length} · B ${brokenB.length}(정상)`);
