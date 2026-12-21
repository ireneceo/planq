// 공용 메일함 «담당(책임자)» 이 그 메일함에서 바꿀 수 있는 것 — 한 곳 (2026-12-21 Irene 결정 A·B · Fable 권고 A1·B1)
//   Irene: *"관리자가 담당으로 지정한 사람만 해당 메일설정만 할 수 있어야 … 보기로 한 사람은 안되는 거고"*
//   담당 = 공용 메일함 ∧ responsible_user_id = 나 ∧ 그 메일함을 지금 볼 수 있음(명단·Q mail 메뉴 — mailViewers.canViewAccount).
//   여는 것: 표시 이름·서명·추가 폴더·기본 알림·업무 자동 추출·연결 테스트·지금 동기화 · 자동 접수 확인 «끄기» 만.
//   닫힌 채: 비밀번호·서버 주소(받기·보내기 자격)·보는 사람 명단·책임자·보내는 주소(별칭)·기본 메일함·공용↔개인·비활성화·옛 메일 가져오기·자동 접수 확인 켜기·문구.
//   대표·관리자·개인 메일함 주인은 이 판정을 쓰지 않는다(canManageAccount 가 이미 전부 허용).
const STEWARD_FIELDS = new Set(['display_name', 'signature_html', 'signature_html_en', 'signature_enabled', 'notify_scope', 'auto_extract_scope']);

async function isSteward(acc, userId, { admin = false } = {}) {
  if (admin || !acc || acc.owner_user_id != null || acc.responsible_user_id == null) return false;
  if (Number(acc.responsible_user_id) !== Number(userId)) return false;
  return require('./mailViewers').canViewAccount(acc, userId);
}

/** PUT 본문 검사 — 담당이 보낼 수 없는 칸이 하나라도 있으면 오류 코드(저장 0). 자동 접수 확인은 «끄기» 값만 통과. */
function stewardBodyError(body) {
  for (const k of Object.keys(body || {})) {
    if (STEWARD_FIELDS.has(k)) continue;
    if (k === 'auto_ack_enabled') {
      const v = body[k];
      if (v === false || v === 'false' || v === 0 || v === '0') continue;
      return 'admin_required_auto_ack_on';
    }
    return 'admin_required';
  }
  return null;
}

module.exports = { isSteward, stewardBodyError, STEWARD_FIELDS };
