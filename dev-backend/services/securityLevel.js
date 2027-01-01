// D4 #62 확장 — 보안등급 공통 헬퍼 (file / post / document / kb_document 공유)
//   visibility(누가 보나) 와 직교 축 = 민감도/취급 제한.
//   general      = 외부공유·드라이브 OK
//   internal     = 외부공유 차단 (워크스페이스 내부 전용) — 고객·게스트에게도 안 보인다(이름 박힌 고객 예외)
//   confidential = internal + 일괄 export·개인 내보내기·옮기기는 관리자(owner/admin)만
//   (2026-12-01 «팀 밖 어디에도 안 나감» — docs/CONFIDENTIAL_TIGHTEN_DESIGN.md · 고객 술어 access_scope.clientLevelOpen)
// 프론트 단일 출처: components/Common/SecurityLevelBadge.tsx
const SECURITY_LEVELS = ['general', 'internal', 'confidential'];

// 유효한 보안등급 값인가
function isValidLevel(level) {
  return SECURITY_LEVELS.includes(level);
}

// 외부 공유(share_token) 발급을 차단해야 하는가? (general 외 전부 차단)
//   security_level 컬럼이 없는 엔티티(task/calendar_event 등) 는 undefined → false (영향 없음).
function blocksExternalShare(entity) {
  // 드라이브 «원본 연결» 은 등급과 무관하게 밖으로 나가지 않는다 — 남의 원본이고 고객에게는 이름만 보인다(docs/DRIVE_LINK_DESIGN.md 결정 3)
  if (require('./fileOrigin').isDriveLink(entity)) return true;
  const lv = entity && entity.security_level;
  return !!lv && lv !== 'general';
}

// 기밀(confidential) 자료를 묶어서 내보낼 수 있는 사람 — 대표·관리자·플랫폼 관리자 (한 곳 · 2026-12-01 CONFIDENTIAL_TIGHTEN §5)
//   일괄 다운로드(files bulk-download)·개인 내보내기·다른 워크스페이스로 옮기기가 같은 함수를 쓴다. internal 은 멤버도 된다.
function canExportConfidential(scope) {
  return !!(scope && (scope.isOwner || scope.isAdmin || scope.isPlatformAdmin));
}

module.exports = { SECURITY_LEVELS, isValidLevel, blocksExternalShare, canExportConfidential };
