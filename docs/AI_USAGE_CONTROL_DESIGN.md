# AI 사용량 — 필요한 만큼 충전 · 멤버별 사용량 · 관리자 제한 (2026-12-24 · [Fable] design · 방 971a8401)

> Irene: «추가로 결제가 필요할 때 워크스페이스가 사용하는 양을 알려주고 적절하게 결제하게 할 수 없어? 19000원은 너무 비싼데 … ChatGPT 구독이 29,000 원 … 멤버별 얼마나 쓰는지 어디에서 많이 쓰는지 … 그 메뉴에 대한 제한 정도 … 관리자가»
> 상태: **Irene 답 대기(E절). 구현 시작 안 함.** 아래는 Fable 답 그대로.

VERDICT: DESIGN-READY' in line and '990원' in line and 'hand-back' in line:
      best=json.loads(line)
def texts(o):
  if isinstance(o,str): yield o
  elif isinstance(o,dict):
      for v in o.values(): yield from texts(v)
  elif isinstance(o,list):
      for v in o: yield from texts(v)
t=next((x for x in texts(best) if 'VERDICT: DESIGN-READY' in x),None) if best else None
assert t,'원문 못 찾음'
b=t[t.index('VERDICT: DESIGN-READY'):].split('
