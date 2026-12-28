"""노트에서 **만든 사람만** 보는 것 — 여기 한 곳 (2026-12-26 · Irene «막기» · docs/DECISIONS.md D101).

공개(L2·L3·L4)나 공유 링크로 노트를 연 사람에게 가는 것은 녹취·요약·메모 본문·참석자다.
만든 사람이 회의를 준비하며 적거나 붙인 것(적은 글·자료·등록 답)과, 그것을 재료로 AI 가 만든 답은 가지 않는다.

- 나가는 문은 모두 이 파일을 부른다: 상세·목록(_deserialize_session) · 공유 링크 · Cue 검색(internal/search).
- **열람자에게 보이는 글(요약·AI 요청 결과)을 만들 때는 재료에서도 뺀다**(shareable_context) — 응답에서 칸만 지우면
  요약 안에 녹아든 내용은 그대로 나간다. 혼자 볼 때 만든 요약도 나중에 공개될 수 있으므로 공개 범위와 상관없이 뺀다.
"""
from typing import Any, Optional

# 회의 준비로 적은 글 · 거기서 뽑은 어휘 · 답변용 내 소개와 답변 방식
OWNER_ONLY_FIELDS = (
  'brief', 'pasted_context', 'keywords',
  'user_name', 'user_bio', 'user_expertise', 'user_organization', 'user_job_title',
  'user_language_levels', 'user_expertise_level', 'meeting_answer_style', 'meeting_answer_length',
  'stt_shadow',
)
# 상세에 붙는 목록 — 붙인 자료 이름 · 자료와 등록 답으로 만든 AI 답 · AI 가 정리한 질문
OWNER_ONLY_LISTS = ('documents', 'detected_questions', 'question_interpretations')

_PRIVATE_CONTEXT = ('brief', 'pasted_context')


def is_owner(row: Any, viewer_id: Optional[int]) -> bool:
  return viewer_id is not None and int(row['user_id']) == int(viewer_id)


def strip_for_viewer(d: dict) -> dict:
  """만든 사람이 아닌 사람에게 줄 노트 — 칸은 남기고 값만 비운다(화면이 «없음» 으로 그린다)."""
  for k in OWNER_ONLY_FIELDS:
    if k in d:
      d[k] = None
  for k in OWNER_ONLY_LISTS:
    if k in d:
      d[k] = []
  return d


def shareable_context(ctx: Optional[dict]) -> Optional[dict]:
  """열람자도 읽는 글을 만들 때 AI 에게 줄 회의 정보 — 적은 글을 뺀다(참석자는 남는다)."""
  if not ctx:
    return None
  return {k: v for k, v in ctx.items() if k not in _PRIVATE_CONTEXT} or None
