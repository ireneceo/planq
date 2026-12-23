import os
import json
import asyncio
import logging
from urllib.parse import quote
from websockets.client import connect as ws_connect
from websockets.exceptions import ConnectionClosed
from services import ai_outage
from services.ko_numbers import normalize_ko_numbers

logger = logging.getLogger('q-note.deepgram')

DEEPGRAM_API_KEY = os.getenv('DEEPGRAM_API_KEY', '')
DEEPGRAM_WS_URL = 'wss://api.deepgram.com/v1/listen'

# 모델 선택 정책:
#   - 기본: nova-3 (다국어 + 최신)
#   - 한국어 단독 시: 환경변수 DEEPGRAM_MODEL_KO 로 오버라이드 (실제 회의 A/B 후 결정)
#     예: DEEPGRAM_MODEL_KO=nova-2-general
#   - 언어별 오버라이드 패턴: DEEPGRAM_MODEL_<LANG>
DEFAULT_MODEL = os.getenv('DEEPGRAM_MODEL', 'nova-3')


# 한국어(ko·multi)는 smart_format 을 끈다 — 숫자 낱말 변환이 «한 번»→«1 번», «두 시스템»→«2 시스템» 을 만든다
#   (2026-11-20 실측 · Irene «하나로 연결하냐 … 1로 라고 떠» · `numerals=false` 로는 안 꺼짐). 진짜 수량
#   («삼만 이천 원»·«삼십 분»)은 `ko_numbers.normalize_ko_numbers` 가 숫자로 되돌린다. 다른 언어는 그대로.
_KO_LIKE = ('ko', 'multi')


async def probe_connect():
  """연결만 했다 닫는다(소리를 안 보내 과금 0) — 멈춘 사건이 열려 있을 때만 부른다(services/ai_outage)."""
  url = f'{DEEPGRAM_WS_URL}?model={DEFAULT_MODEL}&language=en&encoding=linear16&sample_rate=16000&channels=1'
  try:
    ws = await ws_connect(url, extra_headers={'Authorization': f'Token {DEEPGRAM_API_KEY}'})
  except Exception as e:
    ai_outage.note_fail('deepgram', e)
    raise
  ai_outage.note_ok('deepgram', probe=True)
  await ws.close()


def format_params(language: str) -> dict:
  if (language or 'multi') in _KO_LIKE:
    return {'punctuate': 'true'}
  return {'punctuate': 'true', 'smart_format': 'true'}


def postprocess_transcript(text: str, language: str) -> str:
  if (language or 'multi') in _KO_LIKE:
    return normalize_ko_numbers(text)
  return text


def _resolve_model_for_language(language: str) -> str:
  if language and language != 'multi':
    env_key = f'DEEPGRAM_MODEL_{language.upper()}'
    override = os.getenv(env_key)
    if override:
      return override
  return DEFAULT_MODEL


class DeepgramSession:
  """Manages a single Deepgram WebSocket connection for real-time STT."""

  def __init__(self, language='multi', on_transcript=None, keywords=None, multichannel=False, on_closed=None,
               emit_words=False):
    self.language = language
    # 다국어 회의(2026-12-08 · docs/QNOTE_MULTILANG_MEETING.md §3-2) — 언어별 스트림 병합기가 쓴다:
    #   확정 조각에 단어(시각·신뢰도·화자)를 싣고, 빈 확정 조각도 보낸다(그 스트림이 거기까지 확정했다는 워터마크).
    #   한 언어 회의는 False — 옛 동작 그대로.
    self.emit_words = emit_words
    self.on_transcript = on_transcript
    # Deepgram 쪽이 먼저 닫았을 때(우리가 close() 한 게 아닐 때) 한 번 부른다 — async (code, reason).
    #   2026-12-08 «2중언어 노트 … 다 멈춰버려»: 옛 코드는 로그 한 줄만 남기고 끝나서, 화면은 «듣는 중» 인데
    #   받아쓰기가 영영 멈춰 있었다. 부르는 쪽(services/deepgram_link.DgLink)이 다시 잇는다.
    self.on_closed = on_closed
    self._closed_notified = False
    self.keywords = keywords or []
    self.multichannel = multichannel  # True → 2ch stereo (web_conference)
    self._ws = None
    self._receive_task = None
    self._keepalive_task = None
    self._bytes_sent = 0
    self._closed = False

  async def connect(self):
    model = _resolve_model_for_language(self.language)
    channels = 2 if self.multichannel else 1
    params_list = [
      f'model={model}',
      f'language={self.language}',
      *[f'{k}={v}' for k, v in format_params(self.language).items()],
      'interim_results=true',
      'utterance_end_ms=2000',
      'endpointing=500',
      'vad_events=true',
      'encoding=linear16',
      'sample_rate=16000',
      f'channels={channels}',
    ]
    if self.multichannel:
      params_list.append('multichannel=true')
    # 화자 분리 — 화상회의(2채널)에서도 켠다. 상대 채널(탭 소리)에 여러 사람이 있으면 사람별로 갈린다.
    #   (2026-10-04, Irene: "줌이나 구글 화상미팅이랑 연동해도 상대는 모두 상대가 된다는 거지?" → 사람별로)
    #   Deepgram 은 multichannel 과 diarize 를 같이 받는다 — 채널마다 따로 번호를 매긴다.
    params_list.append('diarize=true')

    # Keyword boosting — 회의 컨텍스트(참여자 이름, 브리프에 등장한 고유명사 등)를 힌트로 주입.
    # - nova-3: `keyterm` (Keyterm Prompting, 다중 지원)
    # - nova-2 이하: `keywords` (colon intensifier 2)
    if self.keywords:
      use_keyterm = model.startswith('nova-3')
      for kw in self.keywords[:50]:  # 상한
        if not kw or len(kw) > 60:
          continue
        if use_keyterm:
          params_list.append(f'keyterm={quote(kw)}')
        else:
          params_list.append(f'keywords={quote(kw)}:2')

    url = DEEPGRAM_WS_URL + '?' + '&'.join(params_list)
    extra_headers = {'Authorization': f'Token {DEEPGRAM_API_KEY}'}

    try:
      self._ws = await ws_connect(url, extra_headers=extra_headers)
    except Exception as e:
      ai_outage.note_fail('deepgram', e)   # 잔액 소진(402)·키 오류(401)면 관리자에게 바로
      raise
    ai_outage.note_ok('deepgram')
    self._receive_task = asyncio.create_task(self._receive_loop())
    self._keepalive_task = asyncio.create_task(self._keepalive_loop())
    self._bytes_sent = 0
    logger.info(f'Deepgram WebSocket connected (model={model}, keywords={len(self.keywords)})')

  async def _keepalive_loop(self):
    """Deepgram 은 ~10s 무응답 시 WS 를 닫는다 (net0000/net0001).
    오디오가 silent 이거나 라이브 스트림이 느린 경우 대비해 주기적으로 KeepAlive 전송.
    """
    try:
      while not self._closed:
        await asyncio.sleep(5.0)
        if self._ws and not self._closed:
          try:
            await self._ws.send(json.dumps({'type': 'KeepAlive'}))
          except ConnectionClosed:
            return
          except Exception:
            return
    except asyncio.CancelledError:
      pass

  async def send_audio(self, audio_data: bytes) -> bool:
    """보냈으면 True. 닫혀 있으면 False(부르는 쪽이 모아 뒀다가 새 연결에 보낸다)."""
    if self._ws and not self._closed:
      try:
        await self._ws.send(audio_data)
        self._bytes_sent += len(audio_data)
        return True
      except ConnectionClosed as e:
        logger.warning('Deepgram connection closed while sending audio')
        await self._notify_closed(getattr(e, 'code', None), getattr(e, 'reason', ''))
        return False
      except Exception as e:
        logger.warning(f'Deepgram send failed: {e}')
        await self._notify_closed(None, str(e))
        return False
    return False

  async def _notify_closed(self, code, reason):
    if self._closed or self._closed_notified:
      return
    self._closed_notified = True
    if self.on_closed:
      try:
        await self.on_closed(code, reason)
      except Exception as e:
        logger.error(f'Deepgram on_closed handler error: {e}')

  async def close(self):
    self._closed = True
    if self._ws:
      try:
        # Send close message to Deepgram
        await self._ws.send(json.dumps({'type': 'CloseStream'}))
        await self._ws.close()
      except Exception:
        pass
    if self._receive_task:
      self._receive_task.cancel()
      try:
        await self._receive_task
      except asyncio.CancelledError:
        pass
    if self._keepalive_task:
      self._keepalive_task.cancel()
      try:
        await self._keepalive_task
      except asyncio.CancelledError:
        pass
    logger.info('Deepgram session closed')

  async def _receive_loop(self):
    try:
      async for message in self._ws:
        if self._closed:
          break
        try:
          data = json.loads(message)
          await self._handle_message(data)
        except json.JSONDecodeError:
          logger.warning('Non-JSON message from Deepgram')
        except Exception as e:
          logger.error(f'Deepgram handle_message error: {e}', exc_info=True)
      # 정상 닫힘(1000)은 예외 없이 여기로 온다 — 우리가 닫은 게 아니면 그것도 끊김이다.
      if not self._closed:
        code = getattr(self._ws, 'close_code', None)
        reason = getattr(self._ws, 'close_reason', '')
        logger.warning(f'Deepgram WebSocket closed by server: code={code} reason={reason} lang={self.language}')
        await self._notify_closed(code, reason)
    except ConnectionClosed as e:
      logger.warning(f'Deepgram WebSocket disconnected: code={e.code} reason={e.reason} lang={self.language}')
      await self._notify_closed(e.code, e.reason)
    except asyncio.CancelledError:
      pass
    except Exception as e:
      logger.error(f'Deepgram receive loop error: {e}')
      await self._notify_closed(None, str(e))

  async def _handle_message(self, data: dict):
    msg_type = data.get('type', '')

    if msg_type == 'Results':
      # Deepgram multichannel: channel_index = [채널번호, 총채널수] (예: [0,2] = ch0, [1,2] = ch1)
      raw_ch = data.get('channel_index', 0)
      if isinstance(raw_ch, list) and len(raw_ch) >= 1:
        channel_index = int(raw_ch[0])
      elif isinstance(raw_ch, (int, float)):
        channel_index = int(raw_ch)
      else:
        channel_index = 0
      channel = data.get('channel', {})
      alternatives = channel.get('alternatives', [])
      if not alternatives:
        return

      best = alternatives[0]
      transcript = postprocess_transcript(best.get('transcript', '').strip(), self.language)
      if not transcript:
        if self.emit_words and data.get('is_final') and self.on_transcript:
          _st = data.get('start', 0)
          await self.on_transcript({
            'type': 'transcript', 'transcript': '', 'is_final': True, 'speech_final': bool(data.get('speech_final')),
            'confidence': 0, 'start': _st, 'end': _st + data.get('duration', 0), 'language': self.language,
            'deepgram_speaker_id': None, 'channel_index': channel_index, 'words': [],
          })
        return

      is_final = data.get('is_final', False)
      speech_final = data.get('speech_final', False)
      confidence = best.get('confidence', 0)
      start = data.get('start', 0)
      duration = data.get('duration', 0)
      detected_language = channel.get('detected_language', self.language)

      # Diarization speaker — 단일 채널은 그대로 화자, 화상회의는 «채널 안의» 화자(채널마다 0부터)
      words = best.get('words', []) or []
      speaker_id = None
      if words:
        counts: dict[int, int] = {}
        for w in words:
          sp = w.get('speaker')
          if sp is not None and isinstance(sp, (int, float)):
            sp_int = int(sp)
            counts[sp_int] = counts.get(sp_int, 0) + 1
        if counts:
          speaker_id = max(counts.items(), key=lambda x: x[1])[0]

      result = {
        'type': 'transcript',
        'transcript': transcript,
        'is_final': is_final,
        'speech_final': speech_final,
        'confidence': confidence,
        'start': start,
        'end': start + duration,
        'language': detected_language,
        'deepgram_speaker_id': speaker_id,
        'channel_index': channel_index,  # multichannel: 0=mic(나), 1=tab(상대)
      }
      if self.emit_words:
        result['words'] = [
          {'text': w.get('punctuated_word') or w.get('word') or '', 'start': float(w.get('start', 0)),
           'end': float(w.get('end', 0)), 'confidence': float(w.get('confidence', 0)), 'speaker': w.get('speaker')}
          for w in words
        ]

      if self.on_transcript:
        await self.on_transcript(result)

    elif msg_type == 'UtteranceEnd':
      if self.on_transcript:
        raw_ch2 = data.get('channel_index', 0)
        if isinstance(raw_ch2, list) and len(raw_ch2) >= 1:
          ch2 = int(raw_ch2[0])
        elif isinstance(raw_ch2, (int, float)):
          ch2 = int(raw_ch2)
        else:
          ch2 = 0
        await self.on_transcript({'type': 'utterance_end', 'channel_index': ch2})

    elif msg_type == 'Metadata':
      logger.info(f'Deepgram metadata: {data.get("request_id", "")}')

    elif msg_type == 'Error':
      logger.error(f'Deepgram error (lang={self.language}): {data}')
