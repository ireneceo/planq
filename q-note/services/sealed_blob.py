"""목소리 지문(임베딩)을 잠그고 푸는 한 곳 (2027-01-01 · D165 · docs/PRIVACY_ENCRYPTION_DESIGN.md B3)

모양: b'PQ1B' + 열쇠 번호 1바이트 + iv 12 + 암호문 1024 + 태그 16 = 1057바이트. 1024바이트면 옛 평문.
추가 인증 값 = 'bio|<표>.embedding' — 다른 표의 값을 옮겨 붙이면 안 풀린다.
열쇠: 으뜸 열쇠가 아니라 **목소리용으로 계산된 열쇠만** 담은 파일(dev-backend/scripts/qnote-bio-key.js --write 가 만든다, 600).
풀기 실패는 던진다 — 조용히 «모르는 목소리» 로 넘어가면 아무도 모른다.
"""
import json
import os

from cryptography.hazmat.primitives.ciphers.aead import AESGCM

# 단계: read(평문으로 쓰고 둘 다 읽음) → write(잠가서 씀) → final(평문을 만나면 오류). 한 배포에 한 단계만 올린다.
#   개발은 q-note/.env 의 QNOTE_SEAL_STAGE 로 먼저 간다.
STAGE = 'read'
PLAIN_LEN = 1024
SEALED_LEN = 1057
MAGIC = b'PQ1B'
TABLES = ('voice_fingerprints', 'speaker_embeddings')
_ring = None


def stage() -> str:
  s = os.getenv('QNOTE_SEAL_STAGE') or STAGE
  if s not in ('read', 'write', 'final'):
    raise RuntimeError(f'QNOTE_SEAL_STAGE: {s}')
  return s


def _keys():
  global _ring
  if _ring is None:
    path = os.getenv('QNOTE_BIO_KEY_FILE', '/opt/planq/secrets/qnote-bio.json')
    with open(path, encoding='utf-8') as f:
      raw = json.load(f)
    keys = {int(k): bytes.fromhex(v) for k, v in raw['keys'].items()}
    if int(raw['current']) not in keys or any(len(v) != 32 for v in keys.values()):
      raise RuntimeError('qnote-bio key file malformed')
    _ring = (int(raw['current']), keys)
  return _ring


def _aad(table: str) -> bytes:
  if table not in TABLES:
    raise ValueError(f'sealed_blob: unknown table {table}')
  return f'bio|{table}.embedding'.encode()


def is_sealed(blob: bytes) -> bool:
  return len(blob) == SEALED_LEN and bytes(blob[:4]) == MAGIC


def key_id(blob: bytes) -> int:
  return blob[4]


def current_key_id() -> int:
  return _keys()[0]


def seal(plain: bytes, table: str, force: bool = False) -> bytes:
  aad = _aad(table)
  if len(plain) != PLAIN_LEN:
    raise ValueError(f'voice embedding must be {PLAIN_LEN} bytes, got {len(plain)}')
  if not force and stage() == 'read':
    return plain
  kid, keys = _keys()
  iv = os.urandom(12)
  return MAGIC + bytes([kid]) + iv + AESGCM(keys[kid]).encrypt(iv, plain, aad)


def unseal(blob: bytes, table: str) -> bytes:
  aad = _aad(table)
  blob = bytes(blob)
  if is_sealed(blob):
    _, keys = _keys()
    if blob[4] not in keys:
      raise RuntimeError(f'qnote-bio key {blob[4]} missing')
    return AESGCM(keys[blob[4]]).decrypt(blob[5:17], blob[17:], aad)
  if len(blob) == PLAIN_LEN and stage() != 'final':
    return blob
  raise ValueError(f'voice embedding: unexpected {len(blob)} bytes')
