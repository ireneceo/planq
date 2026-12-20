// 맥 앱 갈아타기 서버 회귀 (2026-12-21 · docs/MAC_APP_SWITCH_DESIGN.md H3·H5 서버 몫) — dev 전용(시험 계정 member2, 만든 행은 끝에 지움).
//   사용: node scripts/check-mac-switch.js   (TEST_PW 없으면 시험 계정 기본 비밀번호)
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const { sequelize } = require('../config/database');
const { installedApps } = require('../services/installedApps');
const { nudgeState, recordEvent } = require('../services/appNudge');
const BASE='http://127.0.0.1:3003';
let pass=0, fail=0; const ok=(c,m)=>{ if(c){pass++;console.log('✅',m);} else {fail++;console.log('❌',m);} };
(async()=>{
  const [[u]] = await sequelize.query("SELECT id FROM users WHERE email='member2@test.planq.kr'");
  const uid=u.id;
  // 원상 복구용 스냅샷
  const [toks0] = await sequelize.query('SELECT id FROM refresh_tokens WHERE user_id=? AND client_kind=\'desktop\' AND revoked_at IS NULL',{replacements:[uid]});
  const before = toks0.map(t=>t.id);
  await sequelize.query("DELETE FROM app_nudge_states WHERE user_id=? AND card IN ('mac_remove','mac_cleanup')",{replacements:[uid]});
  const mk = async (ua, daysAgo=0, revoked=false) => {
    const [r] = await sequelize.query(`INSERT INTO refresh_tokens (user_id, token_hash, user_agent, client_kind, expires_at, last_used_at, revoked_at, created_at, updated_at)
      VALUES (?, ?, ?, 'desktop', NOW() + INTERVAL 300 DAY, NOW() - INTERVAL ? DAY, ?, NOW() - INTERVAL ? DAY, NOW())`,
      {replacements:[uid, 'test-macswitch-'+Math.random(), ua, daysAgo, revoked?new Date():null, daysAgo]});
    return r;
  };
  const ids=[];
  try {
    // 기존 desktop 토큰이 있으면 결과가 흔들린다 — 잠시 revoked 로 감춘다(끝에 되돌림)
    if (before.length) await sequelize.query('UPDATE refresh_tokens SET revoked_at=NOW() WHERE id IN (?)',{replacements:[before]});
    let a = await installedApps(uid,{recentDays:60}); ok(!a.desktop_mac,'토큰 없음 → desktop_mac false');
    ids.push(await mk('Mozilla/5.0 (Windows NT 10.0; Win64; x64) PlanQ/1.2.1 Electron/44'));
    a = await installedApps(uid,{recentDays:60}); ok(a.desktop && !a.desktop_mac,'윈도우 앱 → desktop true · desktop_mac false');
    ids.push(await mk('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) PlanQ/1.2.1 Electron/44', 61));
    a = await installedApps(uid,{recentDays:60}); ok(!a.desktop_mac,'61일 지난 맥 → false');
    ids.push(await mk('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) PlanQ/1.2.1 Electron/44', 0, true));
    a = await installedApps(uid,{recentDays:60}); ok(!a.desktop_mac,'revoked 맥 → false');
    ids.push(await mk('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) PlanQ/1.2.1 Electron/44'));
    a = await installedApps(uid,{recentDays:60}); ok(a.desktop_mac,'살아 있는 맥 앱 → desktop_mac true');
    // 실 HTTP
    const lr = await fetch(BASE+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'member2@test.planq.kr',password:process.env.TEST_PW||'Test1234!'})});
    const lj = await lr.json(); const tok = lj?.data?.accessToken || lj?.data?.token;
    ok(!!tok,'로그인');
    const H={Authorization:'Bearer '+tok,'Content-Type':'application/json'};
    let s = await (await fetch(BASE+'/api/app-nudge',{headers:H})).json();
    ok(s.data.installed.desktop_mac===true && s.data.can_show.remove===true && s.data.can_show.cleanup===true,'GET app-nudge remove·cleanup true '+JSON.stringify(s.data));
    let r = await fetch(BASE+'/api/app-nudge/event',{method:'POST',headers:H,body:JSON.stringify({card:'mac_remove',variant:'remove',surface:'web',role_group:'staff',event:'stop'})});
    ok(r.status===204,'stop 204');
    s = await (await fetch(BASE+'/api/app-nudge',{headers:H})).json();
    ok(s.data.can_show.remove===false,'stop 뒤 remove false');
    ok(s.data.can_show.desktop===false && s.data.can_show.phone!==undefined,'다른 카드 판정 유지');
    // mac_cleanup 무반응 3일 → stop
    const d=(n)=>new Date(Date.now()+n*86400000);
    for (const n of [0,1,2]) await recordEvent(uid,{card:'mac_cleanup',variant:'cleanup',surface:'desktop',event:'shown'},d(n));
    const st = await nudgeState(uid, d(3));
    ok(st.can_show.cleanup===false,'cleanup 3일 무반응 → 중단');
    const [[row]] = await sequelize.query("SELECT stopped_at, snooze_until FROM app_nudge_states WHERE user_id=? AND card='mac_cleanup'",{replacements:[uid]});
    ok(!!row.stopped_at && !row.snooze_until,'cleanup 은 쉼이 아니라 stopped_at');
    // 대조: desktop 카드 later 는 여전히 14일 쉼
    await sequelize.query("DELETE FROM app_nudge_states WHERE user_id=? AND card='desktop'",{replacements:[uid]});
    await recordEvent(uid,{card:'desktop',variant:'app',surface:'web',event:'later'});
    const [[dr]] = await sequelize.query("SELECT stopped_at, DATEDIFF(snooze_until,NOW()) d FROM app_nudge_states WHERE user_id=? AND card='desktop'",{replacements:[uid]});
    ok(!dr.stopped_at && Number(dr.d)>=13,'대조: desktop later = 14일 쉼(중단 아님)');
    // mobile_web stop 무시
    await recordEvent(uid,{card:'mobile_web',event:'stop'});
    const [[mw]] = await sequelize.query("SELECT stopped_at FROM app_nudge_states WHERE user_id=? AND card='mobile_web'",{replacements:[uid]}).catch(()=>[[{}]]);
    ok(!mw || !mw.stopped_at,'mobile_web 은 stop 안 받음');
    // 잘못된 카드
    ok(!(await recordEvent(uid,{card:'mac_x',event:'stop'})),'모르는 카드 버림');
  } finally {
    if (before.length) await sequelize.query('UPDATE refresh_tokens SET revoked_at=NULL WHERE id IN (?)',{replacements:[before]});
    await sequelize.query("DELETE FROM refresh_tokens WHERE token_hash LIKE 'test-macswitch-%'");
    await sequelize.query("DELETE FROM app_nudge_states WHERE user_id=? AND card IN ('mac_remove','mac_cleanup','desktop')",{replacements:[uid]});
  }
  console.log(`PASS ${pass} FAIL ${fail}`); process.exit(fail?1:0);
})().catch(e=>{console.error(e);process.exit(2)});
