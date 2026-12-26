// 이 PC 의 비밀 칸 — 이름마다 잠근 파일 하나(<이름>.sec). 잠그는 것은 껍데기가 준다(맥 키체인 = safeStorage).
//   launcher(짝 열쇠) · planq(연결 토큰) · key(본인 API 키) · held(승인 기다리는 호출 — 받는 사람·본문이 들어 있다)
'use strict';
const fs = require('fs');
const path = require('path');

const NAMES = ['launcher', 'planq', 'key', 'held'];

function createStore({ dir, seal, unseal }) {
  const file = (n) => { if (!NAMES.includes(n)) throw new Error('store_name'); return path.join(dir, `${n}.sec`); };
  return {
    get(name) { let b; try { b = fs.readFileSync(file(name)); } catch { return null; } try { return JSON.parse(unseal(b)); } catch { return null; } },
    set(name, value) {
      const f = file(name);
      if (value == null) { fs.rmSync(f, { force: true }); return; }
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      fs.writeFileSync(`${f}.tmp`, seal(JSON.stringify(value)), { mode: 0o600 });
      fs.renameSync(`${f}.tmp`, f);   // 쓰다 꺼져도 앞 값이 남는다(연결 토큰을 반만 적으면 다시 연결해야 한다)
    },
    has(name) { return fs.existsSync(file(name)); },
  };
}
module.exports = { createStore };
