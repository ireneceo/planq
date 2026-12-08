// /r/:code — 추천 링크 착지. 코드를 브라우저에 들고(utils/referralCode) 가입 화면으로 보낸다.
//   로그인한 사람이면 «시작하기» 로(새 워크스페이스를 만들 때 코드가 실린다). 서버 조회 없음 — 공개 표면을 늘리지 않는다.
import React from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { saveReferralCode } from '../../utils/referralCode';

const ReferralLanding: React.FC = () => {
  const { code = '' } = useParams();
  const { user } = useAuth();
  // 렌더에서 바로 — 바로 아래 Navigate 가 같은 커밋에서 떠나므로 효과(effect) 순서에 기대지 않는다(멱등 저장)
  saveReferralCode(code);
  return <Navigate to={user ? '/welcome?from=referral' : '/register?ref=1'} replace />;
};

export default ReferralLanding;
