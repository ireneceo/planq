// 폰 앱이 보는 (계정, 워크스페이스)를 서버에 알린다 — 앱을 열 때와 전환할 때. 앱 밖에서는 아무것도 하지 않는다.
import { useEffect } from 'react';
import { isNativeApp } from '../services/native';
import { reportNativeScope } from '../services/nativePush';

export function useNativeScope(userId: number | string | null | undefined, businessId: number | string | null | undefined): void {
  useEffect(() => {
    if (!userId || !isNativeApp()) return;
    void reportNativeScope(businessId ? Number(businessId) : null);
  }, [userId, businessId]);
}
