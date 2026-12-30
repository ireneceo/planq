// 계정 보안(새 기기 알림·본인 확인·보안 화면) 스위치 — 판정은 이 파일 한 곳 (docs/ACCOUNT_SECURITY_DESIGN.md 1절)
//
//   ACCOUNT_SECURITY_STAGE=0~3            어디까지 켤지(1 = 알고 끊기 · 2 = 2단계 인증 · 3 = 회사 규칙). 없으면 0.
//   ACCOUNT_SECURITY_WORKSPACE_IDS=6,21   켤 워크스페이스. 그 워크스페이스의 **활성 직원 멤버**인 사람에게 켜진다(사람 단위).
//   ACCOUNT_SECURITY_WORKSPACE_IDS=*      모두 — 고객 계정·워크스페이스가 없는 계정까지 포함한 전체.
//
//   ★ 모르면 꺼짐. 다만 기기 행 쌓기·접속 토큰 확인·끊기 자체는 스위치와 상관없이 돈다(켠 날 모두가 «새 기기» 로 울리지 않게).
//   ★ «*» 로 켜는 배포에서만 공개 보안 페이지·랜딩 문구를 바꾼다(꺼진 채 «바로 알려 드립니다» 를 쓰면 거짓이다).
'use strict';

const CACHE_MS = 30 * 1000;
const cache = new Map();   // userId → { on, at }

function stage() {
  const n = Number(process.env.ACCOUNT_SECURITY_STAGE || 0);
  return Number.isInteger(n) && n >= 0 && n <= 3 ? n : 0;
}
function scope() {
  const raw = String(process.env.ACCOUNT_SECURITY_WORKSPACE_IDS || '').trim();
  if (raw === '*') return { all: true, ids: [] };
  return { all: false, ids: raw.split(',').map((s) => Number(s.trim())).filter((n) => Number.isInteger(n) && n > 0) };
}

/** 이 사람에게 그 단계가 켜졌나. 판정이 실패하면 꺼짐. */
async function isOnFor(userId, needStage = 1) {
  if (!userId || stage() < needStage) return false;
  const { all, ids } = scope();
  if (all) return true;
  if (!ids.length) return false;
  const hit = cache.get(Number(userId));
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.on;
  let on = false;
  try {
    const { Op } = require('sequelize');
    const { BusinessMember } = require('../models');
    on = !!(await BusinessMember.findOne({
      where: { user_id: userId, business_id: { [Op.in]: ids }, removed_at: null, role: { [Op.in]: ['owner', 'admin', 'member'] } },
      attributes: ['id'],
    }));
  } catch (e) { console.warn('[accountSecurityFlag]', e.message); return false; }
  if (cache.size > 5000) cache.clear();
  cache.set(Number(userId), { on, at: Date.now() });
  return on;
}

module.exports = { stage, scope, isOnFor, _clear: () => cache.clear() };
