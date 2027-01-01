// 회사 Drive(워크스페이스 연결)를 누가 어디까지 쓰나 — 판정 한 곳 (2027-01-01 · D159 · docs/DRIVE_LINK_DESIGN.md §3-6)
//
// 왜: 일반 팀원이 고르기 토큰을 받으면 그 토큰으로 구글을 직접 불러 PlanQ 권한과 상관없이 회사 계정의 파일을
//   보고 지울 수 있었다(ws 6 실측 632개 중 631개 삭제 가능). 목록·가져오기도 회사 토큰으로 읽으면서
//   PlanQ 공개 범위를 안 봐, 대표가 «나만 보기» 로 고른 파일의 이름과 내용이 팀원에게 나갔다.
//
//   전체(full) = 그 계정을 연결한 사람 · 대표 · 관리자. 토큰을 받고 Drive 전체에서 고른다.
//   그 밖의 팀원 = PlanQ 에서 이미 볼 수 있는 파일만 목록·가져오기. 토큰은 없다.
//   개인 Drive(scope=personal)는 본인 토큰이라 여기를 타지 않는다.
const { Op } = require('sequelize');
const { File } = require('../models');
const { isDriveLink } = require('./fileOrigin');
const { getUserScope, canShareFile } = require('../middleware/access_scope');

/**
 * @param token 워크스페이스 Drive 연결 행(BusinessCloudToken)
 * @returns {{ full:boolean, usable:(ids:string[])=>Promise<Set<string>> }} usable = 그중 이 사람이 써도 되는 Drive 파일 id
 */
async function companyDriveAccess(userId, businessId, token) {
  const scope = await getUserScope(userId, businessId);
  const full = scope.isOwner || scope.isAdmin
    || (scope.isMember && !!token && !!token.connected_by && Number(token.connected_by) === Number(userId));
  if (full) return { full, usable: async (ids) => new Set(ids) };
  return {
    full,
    usable: async (ids) => {
      const out = new Set();
      if (!ids.length || !scope.isMember) return out;   // 고객·비소속은 라우트가 먼저 막지만 여기서도 닫는다
      // 보안등급이 걸린 행이 **하나라도** 있는 문서는 뺀다 — 가져오면 원본의 지금 내용이 «일반» 새 파일이 되어 등급이 풀린다.
      const rows = await File.findAll({
        where: { business_id: businessId, external_id: { [Op.in]: ids }, origin_provider: 'gdrive', deleted_at: null },
      });
      const graded = new Set(rows.filter((f) => (f.security_level || 'general') !== 'general').map((f) => f.external_id));
      // 내가 들여온 행도 뺀다 — 자기 구글 계정으로 골라 «나만 보기» 로 만든 행이 회사 토큰으로 같은 문서를 여는 근거가 되면 안 된다.
      //   (그 파일은 이미 PlanQ 에 있어 «기존 파일» 로 붙이면 된다.)
      // 원본 연결 행도 근거가 아니다 — 연결은 «PlanQ 안에서 보여 주기» 까지고, 가져오면 회사 토큰으로 사본이 생긴다.
      // canShareFile = 원래 권한만. 열람 승인(읽기만)으로는 새 사본을 만들지 않는다(access_scope 머리말).
      for (const f of rows) if (!graded.has(f.external_id) && !isDriveLink(f) && Number(f.uploader_id) !== Number(userId) && !out.has(f.external_id) && await canShareFile(scope, userId, f)) out.add(f.external_id);
      return out;
    },
  };
}

module.exports = { companyDriveAccess };
