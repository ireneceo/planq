# 메인 서버가 로그인을 끊을 때 부르는 내부 주소 — main.py 의 _internal_gate(같은 서버 + 내부 키)를 지난다.
from fastapi import APIRouter
from pydantic import BaseModel

from services import session_cut

router = APIRouter(prefix='/api/internal', tags=['internal'])


class CutBody(BaseModel):
  user_id: int
  did: int | None = None
  cutoff: int
  scope: str


@router.post('/session-cut')
async def session_cut_apply(body: CutBody):
  closed = await session_cut.apply(body.user_id, body.did, body.cutoff, body.scope)
  return {'success': True, 'closed': closed}
