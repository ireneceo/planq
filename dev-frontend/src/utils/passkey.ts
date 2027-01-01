// 패스키 — 브라우저의 지문·얼굴·화면 잠금 확인을 부르는 한 곳. 확인 결과만 서버로 가고 지문·얼굴 정보는 이 코드에도 오지 않는다.
//   ★ 폰 앱·데스크탑 앱에서는 쓰지 않는다 — 앱 안 화면의 주소가 달라 기기마다 되는지 확인되지 않았다(docs/ACCOUNT_SECURITY_DESIGN.md 3절 표).
import { browserSupportsWebAuthn, startAuthentication, startRegistration, type PublicKeyCredentialCreationOptionsJSON, type PublicKeyCredentialRequestOptionsJSON } from '@simplewebauthn/browser';
import { usesSystemBrowserAuth } from '../services/native';

export const canUsePasskey = (): boolean => !usesSystemBrowserAuth() && browserSupportsWebAuthn();

export type PasskeyResult = { ok: true; response: unknown } | { ok: false; why: 'cancelled' | 'exists' | 'failed' };
const wrap = async (fn: () => Promise<unknown>): Promise<PasskeyResult> => {
  try { return { ok: true, response: await fn() }; } catch (e) {
    const name = (e as Error)?.name;
    return { ok: false, why: name === 'InvalidStateError' ? 'exists' : name === 'NotAllowedError' || name === 'AbortError' ? 'cancelled' : 'failed' };
  }
};
export const makePasskey = (options: unknown) => wrap(() => startRegistration({ optionsJSON: options as PublicKeyCredentialCreationOptionsJSON }));
export const askPasskey = (options: unknown) => wrap(() => startAuthentication({ optionsJSON: options as PublicKeyCredentialRequestOptionsJSON }));
