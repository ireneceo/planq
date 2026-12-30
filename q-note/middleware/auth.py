import os
from fastapi import HTTPException, Depends, Request, WebSocket, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from jose import jwt, JWTError

from services import ai_usage, session_cut

security = HTTPBearer()

JWT_SECRET = os.getenv('JWT_SECRET', '')
JWT_ALGORITHM = 'HS256'


def decode_token(token: str) -> dict:
  try:
    payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
    user_id = payload.get('userId') or payload.get('user_id')
    if not user_id:
      raise JWTError('Missing userId')
    # 메인 서버 services/accessToken.verifyAccess 와 같은 순서 — 용도가 박힌 토큰(이미지·앱 복귀)은 접속 토큰이 아니고, 끊긴 기기는 바로 거절
    if payload.get('kind') or payload.get('purpose'):
      raise JWTError('Wrong token kind')
    if session_cut.is_cut(payload):
      raise JWTError('Session revoked')
    return {
      'user_id': int(user_id),
      'did': payload.get('did'),
      'email': payload.get('email'),
      'role': payload.get('role'),
      'business_id': payload.get('businessId') or payload.get('business_id'),
    }
  except JWTError as e:
    raise HTTPException(
      status_code=status.HTTP_401_UNAUTHORIZED,
      detail=f'Invalid token: {str(e)}'
    )


async def get_current_user(
  request: Request,
  credentials: HTTPAuthorizationCredentials = Depends(security)
) -> dict:
  user = decode_token(credentials.credentials)
  ai_usage.set_test(request.headers.get('x-planq-ai-test'))
  ai_usage.set_owner(None, user['user_id'])   # 워크스페이스는 노트를 연 뒤에 적는다
  return user


async def ws_authenticate(websocket: WebSocket) -> dict:
  token = websocket.query_params.get('token')
  if not token:
    # Check subprotocol header
    for proto in (websocket.headers.get('sec-websocket-protocol') or '').split(','):
      proto = proto.strip()
      if proto and proto != 'websocket':
        token = proto
        break

  if not token:
    await websocket.close(code=4001, reason='Missing token')
    raise HTTPException(status_code=401, detail='Missing token')

  try:
    user = decode_token(token)
    session_cut.track(websocket, user['user_id'], user.get('did'))   # 끊으면 이 연결을 닫는다
    return user
  except HTTPException:
    await websocket.close(code=4001, reason='Invalid token')
    raise
