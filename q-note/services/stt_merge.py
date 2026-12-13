"""다국어 회의 — 언어별 단일 스트림 N개의 결과를 하나로 합치는 병합기 (2026-12-08 · 단계 0).

설계 정본: docs/QNOTE_MULTILANG_MEETING.md §3-2 (Fable design DESIGN-READY).
Irene: «2중 3중 언어로 미팅이 진행될 때 … 내용을 전혀 몰라»

왜 필요한가: Deepgram nova-3 `multi` 는 한·영 섞인 회의에서 영어 문장 대부분을 버린다(실측 §2).
언어별 단일 스트림은 남의 언어를 대체로 «버린다» — 그래서 같은 소리를 ko·en 스트림에 같이 넣고
시간 순으로 합치면 양쪽 말이 다 남는다. 겹치는 곳(두 스트림이 같은 소리를 각자 받아 쓴 곳)만 신뢰도로 가른다.

이 모듈은 순수 함수·순수 객체다(네트워크·DB·시계 없음). 시각은 부르는 쪽이 `now` 로 넘긴다.
아직 live.py 에 연결하지 않았다 — 단계 0 하니스(`scripts/stt_merge_replay.py`)로 숫자를 낸 뒤 1b 에서 붙인다.

규칙(§3-2):
  - 단위 = 스트림의 is_final 조각. 채널은 따로(Merger 하나 = 채널 하나).
  - 빈 조각도 버리지 않는다 = 그 스트림이 거기까지 확정했다는 워터마크.
  - 조각 [s,e] 는 다른 살아 있는 스트림 워터마크가 e − WATERMARK_SLACK 을 넘거나, HOLD_SEC 가 지나면 판정.
  - 겹친 구간에 한쪽 단어가 없으면 충돌 아님(둘 다 살림). 양쪽 단어가 OVERLAP_MIN 이상 겹치면 충돌 →
    겹친 단어 평균 신뢰도가 높은 쪽. 동률(차 < TIE_EPS)은 ① 글자가 스트림 언어와 안 맞는 쪽이 짐
    ② 직전에 확정된 언어 쪽. 진 쪽은 겹친 단어만 버린다.
  - 신뢰도 절대 하한은 두지 않는다.
상수는 잠정 — 단계 0 사람 녹음 실측으로 확정한다.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Dict, List, Optional

WATERMARK_SLACK = 0.2   # 초
HOLD_SEC = 1.2          # 초 — 번역이 늦어지는 상한
OVERLAP_MIN = 0.3       # 초
RECENT_SEC = 15.0        # 초 — 늦은 조각과 견줄 이미 내보낸 조각의 범위
SHORT_OVERLAP_SHARE = 0.5   # 짧은 조각은 자기 길이의 이 비율 이상 겹치면 충돌 (2026-12-13 실측으로 정함)
TIE_EPS = 0.05

_HANGUL = re.compile(r'[가-힣ㄱ-ㅎㅏ-ㅣ]')
_KANA_HAN = re.compile(r'[぀-ヿ一-鿿]')
_LATIN = re.compile(r'[A-Za-z]')


@dataclass
class Word:
  text: str
  start: float
  end: float
  confidence: float


@dataclass
class Fragment:
  lang: str
  words: List[Word]
  start: float
  end: float
  speech_final: bool = False
  arrived: float = 0.0          # 병합기에 들어온 시각(now)
  dg_speaker: Optional[int] = None
  orig_text: Optional[str] = None   # 스트림이 준 다듬은 글(숫자 표기 등) — 단어를 하나도 안 버렸을 때만 그대로 쓴다

  @property
  def text(self) -> str:
    return self.orig_text if self.orig_text else ' '.join(w.text for w in self.words)


def script_matches(lang: str, text: str) -> Optional[bool]:
  """글자가 그 스트림 언어와 맞는가. 판단 못 하면 None(숫자·기호만 등)."""
  if not text:
    return None
  base = (lang or '').split('-')[0]
  h, l, k = len(_HANGUL.findall(text)), len(_LATIN.findall(text)), len(_KANA_HAN.findall(text))
  if h + l + k == 0:
    return None
  if base == 'ko':
    return h > 0
  if base in ('ja', 'zh'):
    return k > 0
  # 라틴 글자 언어(en·es·fr·de …)
  return l > 0 and h == 0 and k == 0


def _avg_conf(words: List[Word]) -> float:
  return sum(w.confidence for w in words) / len(words) if words else 0.0


def _overlap(a0: float, a1: float, b0: float, b1: float) -> float:
  return max(0.0, min(a1, b1) - max(a0, b0))


class Merger:
  """채널 하나의 병합기. feed() 로 조각을 넣고, ready()/flush() 로 확정된 조각을 시간 순으로 받는다."""

  def __init__(self, langs: List[str]):
    self.langs = list(langs)
    self.watermark: Dict[str, float] = {l: 0.0 for l in self.langs}
    self.alive: Dict[str, bool] = {l: True for l in self.langs}
    self.pending: List[Fragment] = []
    self.last_lang: Optional[str] = None
    self.dropped: List[dict] = []   # 진 단어 기록(본문 없이 언어·길이·신뢰도 — 보정 재료)
    # 이미 내보낸 조각(최근 RECENT_SEC) — 한 스트림이 HOLD_SEC 넘게 늦으면 먼저 온 쪽이 혼자 판정돼 나간다.
    #   늦게 온 다른 언어 조각이 같은 소리면 여기와 견준다(2026-12-13 합성 회의 동시 2건 실측 «Sounds good.»+«좋네요.» 이중 기록).
    self.recent: List[Fragment] = []

  def set_alive(self, lang: str, alive: bool):
    """재연결 중인 스트림은 기다리지 않는다."""
    self.alive[lang] = alive

  def feed(self, lang: str, start: float, end: float, words: List[Word], now: float,
           speech_final: bool = False, dg_speaker: Optional[int] = None, text: Optional[str] = None):
    if end > self.watermark.get(lang, 0.0):
      self.watermark[lang] = end
    if words:
      self.pending.append(Fragment(lang, list(words), start, end, speech_final, now, dg_speaker, text))

  def _decidable(self, f: Fragment, now: float) -> bool:
    if now - f.arrived >= HOLD_SEC:
      return True
    for l in self.langs:
      if l == f.lang or not self.alive.get(l, True):
        continue
      if self.watermark.get(l, 0.0) < f.end - WATERMARK_SLACK:
        return False
    return True

  def ready(self, now: float) -> List[Fragment]:
    """판정 가능한 조각을 판정해 시간 순으로 돌려준다(이긴 단어만 남은 조각)."""
    pend = sorted(self.pending, key=lambda f: f.start)
    decide = []
    for f in pend:
      if self._decidable(f, now):
        decide.append(f)
      else:
        break   # 시간 순 — 앞이 안 끝났으면 뒤도 기다린다(순서 뒤바뀜 방지)
    if not decide:
      return []
    # 판정 대상과 겹치는 아직 보류 중인 조각도 비교 상대로 쓴다(같은 소리를 받은 다른 스트림).
    rest = [f for f in self.pending if f not in decide]
    out = self._resolve(self._drop_late_losers(decide), rest)
    self.pending = [f for f in rest if f.words]
    self._remember(out)
    return out

  def _remember(self, out: List[Fragment]):
    if not out:
      return
    self.recent.extend(out)
    edge = max(f.end for f in self.recent) - RECENT_SEC
    self.recent = [f for f in self.recent if f.end >= edge]

  def _drop_late_losers(self, decide: List[Fragment]) -> List[Fragment]:
    """이미 내보낸 다른 언어 조각과 같은 소리인 늦은 조각 — 지면 겹친 단어를 버린다.
    이기면 그대로 둔다(내보낸 것은 되돌릴 수 없고, 진짜 말을 잃는 것보다 이중 기록이 낫다)."""
    if not self.recent:
      return decide
    kept = []
    for f in decide:
      gone = set()
      for e in self.recent:
        if e.lang == f.lang or _overlap(e.start, e.end, f.start, f.end) <= 0:
          continue
        fw = [(k, w) for k, w in enumerate(f.words) if any(_overlap(w.start, w.end, x.start, x.end) > 0 for x in e.words)]
        ew = [w for w in e.words if any(_overlap(w.start, w.end, x.start, x.end) > 0 for _, x in fw)]
        if not fw or not ew or not self._conflicts([w for _, w in fw], ew):
          continue
        if self._pick(e, ew, f, [w for _, w in fw]) is e:
          gone.update(k for k, _ in fw)
      if gone:
        self.dropped.append({'lang': f.lang, 'words': len(gone), 'conf': round(_avg_conf([f.words[k] for k in gone]), 3), 'late': True})
        f.words = [w for k, w in enumerate(f.words) if k not in gone]
        f.orig_text = None
        if not f.words:
          continue
        f.start, f.end = f.words[0].start, f.words[-1].end
      kept.append(f)
    return kept

  @staticmethod
  def _conflicts(aw: List[Word], bw: List[Word]) -> bool:
    span = _overlap(min(w.start for w in aw), max(w.end for w in aw), min(w.start for w in bw), max(w.end for w in bw))
    short = min(max(w.end for w in aw) - min(w.start for w in aw), max(w.end for w in bw) - min(w.start for w in bw))
    return span >= min(OVERLAP_MIN, SHORT_OVERLAP_SHARE * short)

  def flush(self) -> List[Fragment]:
    """끝(녹음 멈춤·강제 commit): 남은 것 전부 판정."""
    pend, self.pending = self.pending, []
    return self._resolve(sorted(pend, key=lambda f: f.start), [])

  def _resolve(self, decide: List[Fragment], others: List[Fragment]) -> List[Fragment]:
    pool = decide + others
    lose: Dict[int, set] = {}   # id(fragment) → 진 단어 인덱스
    for i, a in enumerate(pool):
      for b in pool[i + 1:]:
        if a.lang == b.lang or _overlap(a.start, a.end, b.start, b.end) <= 0:
          continue
        # 겹침은 단어 시각으로 잰다 — 조각 범위로 재면 상대가 말이 없는 구간의 단어까지 진다(시험 3 실측).
        aw = [(k, w) for k, w in enumerate(a.words) if any(_overlap(w.start, w.end, x.start, x.end) > 0 for x in b.words)]
        bw = [(k, w) for k, w in enumerate(b.words) if any(_overlap(w.start, w.end, x.start, x.end) > 0 for x in a.words)]
        if not aw or not bw:
          continue   # 한쪽만 단어가 있음 = 충돌 아님
        # 짧은 맞장구(«네»≈0.3초)는 0.3초를 못 넘겨 두 언어로 다 남았다(2026-12-13 합성 회의 실측 «Ne.»+«네.»).
        #   짧은 쪽 길이의 절반 이상 겹치면 같은 소리로 본다 — 긴 조각끼리는 종전 0.3초 그대로(_conflicts).
        if not self._conflicts([w for _, w in aw], [w for _, w in bw]):
          continue
        winner = self._pick(a, [w for _, w in aw], b, [w for _, w in bw])
        loser, lw = (b, bw) if winner is a else (a, aw)
        lose.setdefault(id(loser), set()).update(k for k, _ in lw)
    out: List[Fragment] = []
    for f in decide:
      gone = lose.get(id(f), set())
      kept = [w for k, w in enumerate(f.words) if k not in gone]
      if gone:
        self.dropped.append({'lang': f.lang, 'words': len(gone),
                             'conf': round(_avg_conf([f.words[k] for k in gone]), 3)})
      if kept:
        out.append(Fragment(f.lang, kept, kept[0].start, kept[-1].end, f.speech_final, f.arrived, f.dg_speaker,
                            None if gone else f.orig_text))
    out.sort(key=lambda f: f.start)
    if out:
      self.last_lang = out[-1].lang
    # 진 단어는 보류 중인 상대 조각에서도 지운다(다음 판정에 다시 나오지 않게).
    for f in others:
      gone = lose.get(id(f), set())
      if gone:
        self.dropped.append({'lang': f.lang, 'words': len(gone),
                             'conf': round(_avg_conf([f.words[k] for k in gone]), 3)})
        f.words = [w for k, w in enumerate(f.words) if k not in gone]
        f.orig_text = None
    return out

  def _pick(self, a: Fragment, aw: List[Word], b: Fragment, bw: List[Word]) -> Fragment:
    ca, cb = _avg_conf(aw), _avg_conf(bw)
    if abs(ca - cb) >= TIE_EPS:
      return a if ca > cb else b
    ma = script_matches(a.lang, ' '.join(w.text for w in aw))
    mb = script_matches(b.lang, ' '.join(w.text for w in bw))
    if ma is False and mb is not False:
      return b
    if mb is False and ma is not False:
      return a
    if self.last_lang == b.lang:
      return b
    return a
