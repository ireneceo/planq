"""실시간 음성 기록 연결 하나의 «소리 유입» 측정 (2026-12-31 · docs/QNOTE_BACKGROUND_RECORDING_DESIGN.md U1)

폰 화면이 꺼지거나 앱을 내린 동안에도 소리가 정말 왔는지는 서버가 받은 소리로만 안다.
화면은 {action:'client_state', hidden, keep, os} 를 보내고, 연결이 끝날 때 한 줄(stream_summary)을 로그에 남긴다.
DB 에는 쓰지 않는다. 받은 글자를 로그에 그대로 싣지 않는다(os 는 정해진 모양만).
"""
import re

_OS_RE = re.compile(r'^(ios|android) [0-9.]{1,12}$')
GAP_SEC = 2.0
LONG_SILENCE_SEC = 600.0


class StreamStats:
  def __init__(self, now: float, bytes_per_sec: int, silent_peak: int):
    self.t0 = now
    self.bps = bytes_per_sec
    self.silent_peak = silent_peak
    self.last_chunk = None
    self.audio = 0.0
    self.max_gap = 0.0
    self.keep = False
    self.os = '-'
    self.hidden = False
    self.hidden_since = None
    self.h_wall = 0.0
    self.h_audio = 0.0
    self.h_max_gap = 0.0
    self.h_gaps = 0
    self.h_peak = 0
    self.h_times = 0
    # 폰이 마이크를 막으면 조각은 그대로 오고 내용만 0 이 된다(안드로이드 14 실측 — 내린 지 60초 뒤) → 길이만 보면 속는다
    self.h_silence = 0.0
    self.h_max_silence = 0.0
    self.h_zero = 0.0
    self.silent_audio = 0.0
    self.silence_sent = False

  def client_state(self, msg: dict, now: float) -> None:
    os = msg.get('os')
    if isinstance(os, str) and _OS_RE.match(os):
      self.os = os.replace(' ', '')
    self.keep = msg.get('keep') is True
    hidden = msg.get('hidden') is True
    if hidden and not self.hidden:
      self.hidden_since = now
      self.h_silence = 0.0
      self.h_times += 1
    elif not hidden and self.hidden:
      self._close_hidden(now)
    self.hidden = hidden

  def _gap(self, now: float) -> None:
    if self.last_chunk is None:
      return
    gap = now - self.last_chunk
    self.max_gap = max(self.max_gap, gap)
    if self.hidden:
      self.h_max_gap = max(self.h_max_gap, gap)
      if gap > GAP_SEC:
        self.h_gaps += 1

  def _close_hidden(self, now: float) -> None:
    # 숨은 동안 소리가 뚝 끊긴 채 돌아온 구간(마지막 조각 → 지금)도 틈으로 센다
    if self.hidden_since is None:
      return
    self._gap(now)
    self.h_wall += now - self.hidden_since
    self.hidden_since = None

  def chunk(self, n_bytes: int, peak: int, now: float) -> bool:
    """소리 조각 하나. True = 지금 «오래 무음»(연속 10분) — 소리가 다시 날 때까지 한 번만."""
    self._gap(now)
    self.last_chunk = now
    sec = n_bytes / self.bps
    self.audio += sec
    if self.hidden:
      self.h_audio += sec
      self.h_peak = max(self.h_peak, peak)
      self.h_silence = 0.0 if peak > self.silent_peak else self.h_silence + sec
      self.h_max_silence = max(self.h_max_silence, self.h_silence)
      if peak == 0:
        self.h_zero += sec
    if peak > self.silent_peak:
      self.silent_audio = 0.0
      self.silence_sent = False
      return False
    self.silent_audio += sec
    if self.silent_audio >= LONG_SILENCE_SEC and not self.silence_sent:
      self.silence_sent = True
      return True
    return False

  def summary(self, now: float) -> str:
    if self.hidden:
      self._close_hidden(now)
      self.hidden = False
    return (
      f'stream_summary wall={now - self.t0:.1f} audio={self.audio:.1f} max_gap={self.max_gap:.2f} '
      f'hidden_wall={self.h_wall:.1f} hidden_audio={self.h_audio:.1f} hidden_max_gap={self.h_max_gap:.2f} '
      f'hidden_gaps_gt2={self.h_gaps} hidden_times={self.h_times} hidden_peak={self.h_peak} '
      f'hidden_max_silence={self.h_max_silence:.1f} hidden_zero={self.h_zero:.1f} keep={int(self.keep)} os={self.os}'
    )
