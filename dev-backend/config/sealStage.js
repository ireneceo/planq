// config/sealStage.js — 예민 칸 묶음별 암호화 단계 (docs/PRIVACY_ENCRYPTION_DESIGN.md 1-(3)·5절 · D165)
//   read  평문으로 쓰고 둘 다 읽음(지문은 만든다) → write 암호문으로 쓰고 둘 다 읽음 → final 찾기는 지문으로만
// ★ 한 묶음은 **한 배포에 한 단계만** 올린다 — 두 단계를 한꺼번에 올리면 배포 중 옛 코드가 암호문을 읽는 틈이 생긴다.
// ★ write 로 올리기 전: 앞 단계가 운영에 나갔고 `seal-secrets.js --table …` 점검에서 지문 빠짐 0 · 못 풂 0, 열쇠의 서버 밖 사본 확인.
// ★ read 보다 앞 코드로 되돌리려면 먼저 `seal-secrets.js --revert --group <묶음>`.
const STAGES = {
  money: 'read',    // 급여·시급
  sign: 'read',     // 서명 이미지
  client: 'read',   // 고객·담당자 전화·주소·메모
  people: 'read',   // 그 밖의 사람 전화 · 저장한 명함
  invite: 'read',   // 초대·서명 링크
  share: 'read',    // 공유 링크
};
const ORDER = ['read', 'write', 'final'];

/** 개발에서만 SEAL_STAGE=write 로 전부 앞당겨 시험한다(운영은 이 파일의 값만). */
function stageOf(group) {
  const over = process.env.NODE_ENV === 'production' ? null : process.env.SEAL_STAGE;
  const s = over || STAGES[group];
  if (!ORDER.includes(s)) throw new Error(`[sealStage] 모르는 묶음/단계: ${group}=${s}`);
  return s;
}
module.exports = { STAGES, stageOf };
