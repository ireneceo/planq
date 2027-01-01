// 시험용 패스키 기기 — ES256 열쇠를 들고 WebAuthn 응답을 만든다(검사 스크립트 전용 · 서비스 코드가 부르지 않는다)
'use strict';
const crypto = require('crypto');
const sha = (b) => crypto.createHash('sha256').update(b).digest();
const b64 = (b) => Buffer.from(b).toString('base64url');
function cbor(v) {
  const head = (t, n) => (n < 24 ? Buffer.from([(t << 5) | n]) : n < 256 ? Buffer.from([(t << 5) | 24, n]) : Buffer.from([(t << 5) | 25, n >> 8, n & 255]));
  if (typeof v === 'number') return v >= 0 ? head(0, v) : head(1, -1 - v);
  if (Buffer.isBuffer(v)) return Buffer.concat([head(2, v.length), v]);
  if (typeof v === 'string') return Buffer.concat([head(3, Buffer.byteLength(v)), Buffer.from(v)]);
  const e = v instanceof Map ? [...v] : Object.entries(v);
  return Buffer.concat([head(5, e.length), ...e.flatMap(([k, x]) => [cbor(k), cbor(x)])]);
}
class SoftPasskey {
  constructor(origin, rpId) { Object.assign(this, { origin, rpId, id: crypto.randomBytes(32), n: 0 }); this.keys = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }); }
  auth(flags, extra = Buffer.alloc(0), n = this.n) { const c = Buffer.alloc(4); c.writeUInt32BE(n); return Buffer.concat([sha(this.rpId), Buffer.from([flags]), c, extra]); }
  client(type, challenge, origin = this.origin) { return Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false })); }
  register(o) {
    const j = this.keys.publicKey.export({ format: 'jwk' });
    const cose = cbor(new Map([[1, 2], [3, -7], [-1, 1], [-2, Buffer.from(j.x, 'base64url')], [-3, Buffer.from(j.y, 'base64url')]]));
    const data = this.auth(0x45, Buffer.concat([Buffer.alloc(16), Buffer.from([0, 32]), this.id, cose]));
    return { id: b64(this.id), rawId: b64(this.id), type: 'public-key', clientExtensionResults: {}, response: { clientDataJSON: b64(this.client('webauthn.create', o.challenge)), attestationObject: b64(cbor({ fmt: 'none', attStmt: {}, authData: data })), transports: ['internal'] } };
  }
  /** uv=false 지문·얼굴 확인 없이 · origin 가짜 사이트 · count 세는 번호 */
  sign(o, { uv = true, origin, count = 0 } = {}) {
    const data = this.auth(uv ? 0x05 : 0x01, undefined, count); const client = this.client('webauthn.get', o.challenge, origin);
    const signature = crypto.sign('sha256', Buffer.concat([data, sha(client)]), this.keys.privateKey);
    return { id: b64(this.id), rawId: b64(this.id), type: 'public-key', clientExtensionResults: {}, response: { clientDataJSON: b64(client), authenticatorData: b64(data), signature: b64(signature) } };
  }
}
module.exports = { SoftPasskey };
