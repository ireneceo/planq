import { buildLiveSocketUrl } from './qnote';
import { createCaptureSource } from './audio';
import type { CaptureMode, AudioCaptureSource } from './audio';
import { PCMStreamer } from './audio/PCMStreamer';
import { WebConferenceCapture } from './audio/WebConferenceCapture';

export interface LiveTranscriptEvent {
  type: 'transcript';
  transcript: string;
  is_final: boolean;
  language?: string;
  start?: number;
  end?: number;
  confidence?: number;
  deepgram_speaker_id?: number | null;
}

// 말하는 중 임시 번역(2026-12-08 · Fable DESIGN-READY) — 화면 전용, 저장 안 됨. 문장이 끝나면 enrichment 번역이 덮는다.
export interface LiveInterimTranslationEvent {
  type: 'interim_translation';
  channel_index: number;
  gen: number;
  translation: string;
}

export interface LiveEnrichmentEvent {
  type: 'enrichment';
  /** 번역·정제가 실패했다. 이 값이 true 면 나머지 필드는 비어 있다 — 덮어쓰지 말 것. */
  error?: boolean;
  /** 실패 까닭 — 'ai_unavailable' = AI 를 지금 쓸 수 없음(잔액·한도), 'failed' = 그 줄만 실패 */
  reason?: 'ai_unavailable' | 'failed';
  utterance_id: number;
  formatted_original?: string;
  translation: string;
  is_question: boolean;
  detected_language?: string;
  out_of_scope?: boolean;
}

export interface LiveFinalizedEvent {
  type: 'finalized';
  utterance_id: number;
  transcript: string;
  language?: string;
  deepgram_speaker_id?: number | null;
  speaker_id?: number | null;
  is_self?: boolean;
  start?: number;
  end?: number;
  channel_index?: number;
}

export interface LiveReadyEvent {
  type: 'ready';
  language: string;
}

export interface LiveErrorEvent {
  type: 'error';
  message: string;
}

export interface LiveAnswerReadyEvent {
  type: 'answer_ready';
  utterance_id: number;
  tier: string;
}

export interface LiveQuickQuestionEvent {
  type: 'quick_question';
  utterance_id: number;
  transcript: string;
}

/** 정제가 질문을 정리했다(Fable DESIGN-FIX) — status ok 면 interpreted 로 답을 찾는다. */
export interface LiveQuestionInterpretedEvent {
  type: 'question_interpreted';
  utterance_id: number;
  interpreted: string | null;
  status: 'ok' | 'unclear' | 'same' | null;
  incomplete: boolean;
}

export type LiveEvent =
  | LiveTranscriptEvent
  | LiveInterimTranslationEvent
  | LiveFinalizedEvent
  | LiveEnrichmentEvent
  | LiveQuickQuestionEvent
  | LiveQuestionInterpretedEvent
  | LiveAnswerReadyEvent
  | LiveReadyEvent
  | LiveErrorEvent
  | { type: 'utterance_end' }
  | { type: 'closed'; code?: number }
  // 녹음 엔진(services/qnoteRecorder)이 만드는 사건 — 끊겨서 다시 잇는 중 / 다시 이어짐 / 다른 기기로 옮겨짐 / 이어 녹음하려면 눌러야 함
  | { type: 'recorder_reconnecting'; attempt: number; settings?: boolean }   // settings = 끊긴 게 아니라 바꾼 설정을 먹이는 중
  | { type: 'recorder_resumed'; gapSec: number; settings?: boolean }
  | { type: 'recorder_moved' }
  | { type: 'recorder_needs_tap'; gapSec: number; code?: number; reason?: 'silence' }   // silence = 화면이 꺼진 채 10분 무음이라 멈췄다
  // 보는 기기(/ws/watch) — 지금 녹음 중인 기기
  | { type: 'recorder_state'; recording: boolean; device_kind?: string | null; platform?: string | null; started_at?: string | null }
  // 소리가 한 조각도 안 들어옴 — "녹음 중" 인데 아무것도 안 담기는 상태를 사용자에게 알리기 위한 신호.
  | { type: 'no_audio' }
  // 녹음 중 설정 저장 뒤 서버가 다시 읽었다 — needs_restart = 받아쓰기 언어·어휘가 바뀌어 새 연결이어야 먹는다(2026-12-08)
  | { type: 'settings_reloaded'; needs_restart: boolean }
  // 서버가 본 «소리가 들어오는데 무음» — 조각은 오지만 처음 몇 초간 소리 크기가 바닥(2026-10-04 운영 세션 56: 40초 · 인식 0문장)
  | { type: 'warning'; code: string }
  // 이번 달 녹음 시간이 곧 끝난다 — 남은 실제 시간(초). 채널·언어 수만큼 빨리 닳는 것은 서버가 셈해 준다
  | { type: 'quota_ok' }   // 예고·유예 뒤 한도가 풀렸다(다른 사람이 승인) — 안내를 걷는다
  | { type: 'quota_warning'; remaining_seconds: number; grace?: boolean; member?: boolean }   // grace = 한도는 다 썼고 하던 녹음만 이어 주는 중
  // 목소리 프로필로 화자에 이름이 붙었다(VOICE_PROFILE_DESIGN §3). merged_from 이 있으면 그 화자 행은 speaker_id 로 합쳐졌다
  | { type: 'speaker_named'; speaker_id: number; merged_from: number | null; deepgram_speaker_id: number;
      is_self: boolean; participant_name: string | null; name_source: 'voice_auto' };

export interface LiveSessionOptions {
  sessionId: number;
  captureMode: CaptureMode;
  /** 이 연결이 쥔 녹음 잠금 토큰 — 서버가 잠금과 연결을 묶는다(2026-12-08 Fable U1) */
  lockToken?: string | null;
  onEvent: (event: LiveEvent) => void;
  /** 소리 조각이 연결로 나갈 때마다 — 화면이 꺼진 동안 «정말 듣고 있나» 의 근거(타이머는 숨은 화면에서 늘어진다) */
  onChunk?: () => void;
}

/** 여는 중에 멈춤이 불렸다 — 오류가 아니다. 화면은 아무 말도 하지 않는다 */
export class RecorderCancelledError extends Error {
  constructor() { super('recorder_cancelled'); this.name = 'RecorderCancelledError'; }
}

/**
 * Orchestrates a live Q Note session:
 *   1. User gesture -> AudioCaptureSource.start() grabs the MediaStream.
 *   2. WebSocket /qnote/ws/live?session_id=&token= opens.
 *   3. PCMStreamer pipes PCM chunks as binary frames.
 *      - microphone: mono 16kHz
 *      - web_conference: stereo 16kHz (L=mic=나, R=tab=상대)
 *   4. Server JSON events are forwarded via onEvent.
 */
export class LiveSession {
  private silenceTimer: number | null = null;
  private ws: WebSocket | null = null;
  private capture: AudioCaptureSource | null = null;
  private pcm: PCMStreamer | null = null;
  private track: MediaStreamTrack | null = null;
  private readonly opts: LiveSessionOptions;
  private stopped = false;

  constructor(opts: LiveSessionOptions) {
    this.opts = opts;
  }

  async start(): Promise<void> {
    // ★ 여는 중에 stop() 이 불릴 수 있다(노트를 떠남·멈춤) — 기다린 뒤마다 확인하고 얻은 것을 닫는다.
    //   안 보면 화면은 꺼졌는데 마이크·과금 연결이 뒤늦게 열린다(2026-12-23).
    const capture = createCaptureSource(this.opts.captureMode);
    this.capture = capture;
    const stream = await capture.start();
    if (this.stopped) { void capture.stop(); throw new RecorderCancelledError(); }
    this.track = stream.getAudioTracks()[0] ?? null;
    const isStereo = capture instanceof WebConferenceCapture;

    const url = buildLiveSocketUrl(this.opts.sessionId, this.opts.lockToken);
    this.ws = new WebSocket(url);
    this.ws.binaryType = 'arraybuffer';

    await new Promise<void>((resolve, reject) => {
      if (!this.ws) return reject(new Error('WS not initialized'));
      this.ws.onopen = () => resolve();
      this.ws.onerror = () => reject(this.stopped ? new RecorderCancelledError() : new Error('WebSocket connection failed'));
    });
    if (this.stopped || !this.ws) throw new RecorderCancelledError();

    this.ws.onmessage = (ev) => {
      if (typeof ev.data !== 'string') return;
      try {
        const parsed = JSON.parse(ev.data) as LiveEvent;
        this.opts.onEvent(parsed);
      } catch { /* ignore malformed */ }
    };

    this.ws.onclose = (ev) => {
      // 비용폭탄 C1 — close code 전달 (4030 한도초과 / 4031 비멤버 / 4029 동시녹음 등 UI 안내용).
      if (!this.stopped) this.opts.onEvent({ type: 'closed', code: ev.code });
    };

    const pcm = new PCMStreamer();
    this.pcm = pcm;
    let sentAny = false;
    await pcm.start(stream, (chunk) => {
      sentAny = true;
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        const buf = chunk.buffer.slice(chunk.byteOffset, chunk.byteOffset + chunk.byteLength) as ArrayBuffer;
        this.ws.send(buf);
        this.opts.onChunk?.();
      }
    }, isStereo).catch((e: unknown) => { throw this.stopped ? new RecorderCancelledError() : e; });
    if (this.stopped) { pcm.stop(); throw new RecorderCancelledError(); }

    // ★ 조용한 실패 감시 — 이번 사고(2026-08-29)의 본질은 "오류 없이 아무것도 녹음 안 됨" 이었다.
    //   AudioContext 를 깨우는 것으로 원인은 막았지만, 마이크가 다른 앱에 잡히거나 장치가 바뀌는 등
    //   **소리가 안 들어오는 다른 이유**는 여전히 있을 수 있다. 그때도 사용자가 알아야 한다.
    //   판정은 "오디오 조각이 한 번도 안 왔는가" — 무음 감지가 아니다(조용한 회의를 오탐하지 않게).
    this.silenceTimer = window.setTimeout(() => {
      if (!this.stopped && !sentAny) this.opts.onEvent({ type: 'no_audio' });
    }, 5000);
  }

  /** #241 — 회의 중 번역 설정을 바꿨을 때 서버 캐시를 갱신시킨다.
   *  live.py 는 연결 시 1회만 설정을 읽으므로, 이 신호가 없으면 "켰는데 안 나온다" 가 된다. */
  reloadSettings(): void {
    try {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ action: 'settings:reload' }));
      }
    } catch { /* 녹음이 안 돌고 있으면 무시 — 다음 연결 때 새 설정으로 읽는다 */ }
  }

  /** 마이크가 지금 소리를 주는 상태인가 — OS 가 음소거했거나(전화 등) 끝났으면 false */
  isMicLive(): boolean {
    return !!this.track && this.track.readyState === 'live' && !this.track.muted;
  }

  /** 화면이 꺼짐·돌아옴 — 서버가 그 동안 소리가 왔는지 잰다(stream_summary) */
  sendClientState(st: { hidden: boolean; keep: boolean; os: string | null }): void {
    try {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ action: 'client_state', ...st }));
    } catch { /* 측정일 뿐 — 녹음을 막지 않는다 */ }
  }

  stop(): void {
    this.stopped = true;
    try {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ action: 'stop' }));
      }
    } catch { /* ignore */ }
    if (this.silenceTimer) { window.clearTimeout(this.silenceTimer); this.silenceTimer = null; }
    try { this.pcm?.stop(); } catch { /* ignore */ }
    // capture.stop() 은 Promise 가능 (WebConferenceCapture 는 AudioContext close 를 await).
    // 결과를 기다리지 않아도 내부적으로 tab 트랙을 동기적으로 stop 하므로 Chrome "공유 중"
    // 배너는 즉시 사라진다. AudioContext 정리는 백그라운드에서 완결.
    try {
      const result = this.capture?.stop();
      if (result && typeof (result as Promise<void>).then === 'function') {
        (result as Promise<void>).catch(() => { /* ignore */ });
      }
    } catch { /* ignore */ }
    try { this.ws?.close(); } catch { /* ignore */ }
    this.pcm = null;
    this.capture = null;
    this.track = null;
    this.ws = null;
  }
}
