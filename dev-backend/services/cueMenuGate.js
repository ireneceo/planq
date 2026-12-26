// services/cueMenuGate.js — Cue·고객 타임라인이 재료를 모을 때 «이 사람에게 그 메뉴가 숨겨졌나» 를 묻는 한 곳 (2026-12-26 D102 2차)
//   화면에서 메뉴가 없는 사람에게 Cue 가 그 메뉴의 제목·이름을 대신 말해 주면 안 된다.
//   통합 검색(services/searchGates)·AI 도구(services/agent/menu)와 같은 원천(getMemberMenuLevels)을 읽는다.
//   고객(client)은 메뉴 권한 축이 없다 — 자료마다의 고객 술어가 가른다(여기서는 통과).
const { Op } = require('sequelize');
const { sequelize } = require('../config/database');
const { getMemberMenuLevels } = require('../middleware/menu_permission');

const open = () => true;
const closed = () => false;

/** @returns {Promise<(menuKey: string) => boolean>} 그 메뉴를 읽을 수 있나. 누군지 모르거나 멤버 행이 없으면 전부 닫힘. */
async function menuReader(scope, businessId) {
  if (!scope) return closed;
  if (scope.isPlatformAdmin) return open;
  if (scope.isClient && !scope.isMember && !scope.isOwner && !scope.isAdmin) return open;
  const lv = await getMemberMenuLevels(Number(businessId), Number(scope.userId)).catch(() => null);
  if (!lv || lv.role === 'ai') return closed;
  if (lv.role === 'owner' || lv.role === 'admin') return open;
  return (menuKey) => !!lv.menus[menuKey] && lv.menus[menuKey] !== 'none';
}

/**
 * Q info 색인 검색(kb_service.hybridSearch)의 docWhere 에 덧붙일 조각 — 색인에는 Q info 글과 파일 본문 사본이 같이 있다.
 *   Q info 숨김 → 파일 사본만 · Q file 숨김 → 파일 사본 제외 · Q mail 숨김 → 메일 첨부의 사본 제외.
 */
function kbMenuWhere(can) {
  const out = [];
  if (!can('qinfo')) out.push({ source_type: 'file' });
  if (!can('qfile')) out.push({ [Op.or]: [{ source_type: null }, { source_type: { [Op.ne]: 'file' } }] });
  if (!can('qmail')) out.push(sequelize.literal('NOT EXISTS (SELECT 1 FROM email_attachments eam WHERE eam.file_id = `KbDocument`.`source_file_id`)'));
  return out;
}

module.exports = { menuReader, kbMenuWhere };
