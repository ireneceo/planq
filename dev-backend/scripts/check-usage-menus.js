#!/usr/bin/env node
// 사용 통계 메뉴 키 — 화면(dev-frontend/src/config/usageMenus.ts)과 서버 사전(config/usageMenus.js)이 같은 키를 쓰는지.
// 화면에만 있는 키 = 서버가 버려 조용히 0 / 서버에만 있는 키 = 영영 안 쌓이는 칸(관리 화면에 늘 0).
const fs = require('fs');
const path = require('path');
const { MENU_KEYS } = require('../config/usageMenus');
const src = fs.readFileSync(path.join(__dirname, '../../dev-frontend/src/config/usageMenus.ts'), 'utf8');
const fe = [...src.matchAll(/\['\/[^']*',\s*'([a-z_]+)'\]/g)].map((m) => m[1]);
const be = [...MENU_KEYS];
const onlyFe = fe.filter((k) => !be.includes(k));
const onlyBe = be.filter((k) => !fe.includes(k));
console.log(`화면 ${fe.length} · 서버 ${be.length}`);
if (fe.length === 0) { console.log('FAIL 화면 키를 하나도 못 읽음(형식 바뀜?)'); process.exit(1); }
if (onlyFe.length || onlyBe.length) { console.log(`FAIL 화면에만 ${JSON.stringify(onlyFe)} · 서버에만 ${JSON.stringify(onlyBe)}`); process.exit(1); }
console.log('PASS 키 한 벌');
