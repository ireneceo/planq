// 도움말 화면(/guide 목록·글)이 «워크스페이스에서 열린 탭» 표식을 받아 두고, «뒤로» 를 그 자리로 보낸다.
//   규칙·까닭은 utils/helpReturn.ts 머리말 한 곳.
import { useCallback, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { captureHelpReturn, goHelpBack, hasInTabHistory, helpReturnPath } from '../../utils/helpReturn';

export function useHelpReturn() {
  const navigate = useNavigate();
  const { pathname, search, hash } = useLocation();

  // 도착 때 ?from= 을 이 탭에 옮기고 주소에서 지운다(칸을 늘리지 않게 replace)
  useEffect(() => {
    const cleaned = captureHelpReturn(search);
    if (cleaned !== null) navigate(`${pathname}${cleaned}${hash}`, { replace: true });
  }, [pathname, search, hash, navigate]);

  const fromWorkspace = !!helpReturnPath() || new URLSearchParams(search).has('from');
  /** 첫 칸이라 «뒤로» 가 탭을 닫고 원래 화면으로 가는가 — 문구를 바꾼다 */
  const backLeavesHelp = fromWorkspace && !hasInTabHistory();
  /** true = 처리함 · false = 표식 없음(부른 쪽이 종전대로) */
  const back = useCallback(() => goHelpBack(() => navigate(-1)), [navigate]);
  return { fromWorkspace, backLeavesHelp, back };
}
