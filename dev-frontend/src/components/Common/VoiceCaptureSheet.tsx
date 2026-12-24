// 말로 추가 — 우측 하단 퀵버튼(RightDock)에서 열리는 녹음 시트. 모바일 우선.
//
// 설계: docs/MAIL_ALIAS_AND_VOICE_DESIGN.md §B
//   말한다 → 전사 → AI 가 무엇인지 판단(업무·일정·메모·메일) → **미리보기** → 사람이 확인해야 저장.
//   자동 저장하지 않는다. 잘못 들은 말이 그대로 업무가 되면 그 기능은 두 번 다시 안 쓴다.
import CueHint from './CueHint';
import { useCallback, useEffect, useRef, useState } from 'react';
import styled, { keyframes } from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useChromeNav } from '../../hooks/useChromeNav';
import { apiFetch, useAuth } from '../../contexts/AuthContext';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock';
import { useEscapeStack } from '../../hooks/useEscapeStack';
import ActionButton from './ActionButton';
import { parseVoiceWhen, stashVoiceHandoff, type VoiceHandoff, type VoiceKind } from '../../utils/voiceHandoff';
import { formatDay, formatDayTime } from '../../utils/dateFormat';
// #458 — 만들 것(업무·일정·문서)은 Cue 와 **같은 확인 카드**로 고치고 바로 추가한다(담당자·날짜·제목 수정).
import CueActionCard, { type CueProposal, type CueActionResult } from './CueActionCard';
import CueMeetingLink from './CueMeetingLink';
import CueTaskBatch, { isTaskBatch } from '../QTask/CueTaskBatch';
import { cueActionDeepLink } from '../../hooks/useCueChat';
import { useBackToClose } from '../../hooks/useBackToClose';

const MAX_SECONDS = 30;

// #155 — 녹음 포맷을 브라우저 기본에 맡기지 않고 지원되는 것 중 명시 선택.
//   iOS Safari 는 webm 미지원 → mp4(aac). 크롬/안드로이드는 webm(opus). isTypeSupported 로 분기.
//   백엔드(voice.js)는 이 blob 의 Content-Type 을 Deepgram 에 그대로 전달하므로 포맷 정합이 핵심.
function pickAudioMime(): string | undefined {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') return undefined;
  const prefs = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/aac'];
  for (const m of prefs) { try { if (MediaRecorder.isTypeSupported(m)) return m; } catch { /* 다음 후보 */ } }
  return undefined; // 지원 목록 판단 불가 → 브라우저 기본
}

// MIME → 파일 확장자 (Deepgram 은 Content-Type 을 보지만 파일명도 내용과 맞춘다)
function extForMime(type: string): string {
  if (/mp4|m4a|aac/.test(type)) return 'm4a';
  if (/webm/.test(type)) return 'webm';
  if (/ogg/.test(type)) return 'ogg';
  if (/wav/.test(type)) return 'wav';
  return 'audio';
}

// 전달 계약(VoiceHandoff)·시각 파서는 utils/voiceHandoff.ts 에 있다 — 착지 페이지 3곳이
// 녹음 UI 모듈을 통째로 끌어오지 않도록 분리했다.
type Kind = VoiceKind;
// 서버 응답의 intent. text 를 더하면 그대로 VoiceHandoff 가 된다.
type Intent = Omit<VoiceHandoff, 'text'>;
type Stage = 'idle' | 'recording' | 'thinking' | 'preview' | 'done' | 'error';

interface Props { onClose: () => void; }

export default function VoiceCaptureSheet({ onClose }: Props) {
  const { t, i18n } = useTranslation('common');
  const { user } = useAuth();
  // ★ useNavigate 금지 — 탭 모드에서 이 시트는 라우터 밖에 뜬다(utils/voiceHandoff 아래 절)
  const navigate = useChromeNav();
  const businessId = user?.business_id ? Number(user.business_id) : null;

  const [stage, setStage] = useState<Stage>('idle');
  const [seconds, setSeconds] = useState(0);
  const [text, setText] = useState('');
  const [intent, setIntent] = useState<Intent | null>(null);
  const [proposal, setProposal] = useState<CueProposal | null>(null);
  const [result, setResult] = useState<CueActionResult | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // 받아쓴 문장 고치기 — 틀리게 들었으면 «다시 말하기» 말고 글로 고쳐 다시 해석(2026-11-18 Irene «발음 인식이 안돼»)
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');

  const recRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useBodyScrollLock(true);
  useEscapeStack(true, onClose);
  // 폰: 뒤로 가기 = 시트 닫기 (2026-11-06 — 우하단 [말로 추가] 를 연 채 뒤로 가도 그대로 남았다)
  useBackToClose(true, onClose);

  const stopTracks = () => {
    recRef.current?.stream.getTracks().forEach((tr) => tr.stop());
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
  };

  // 서버 응답 → 미리보기. 녹음(/capture)과 고친 문장(/interpret)이 같은 한 벌.
  const applyResult = useCallback((j: { success?: boolean; message?: string; data?: { empty?: boolean; text?: string; proposed_action?: CueProposal; intent?: Intent } }) => {
    if (!j.success || !j.data) {
      setErr(j.message === 'stt_unavailable'
        ? t('voice.unavailable', { defaultValue: '음성 인식을 사용할 수 없어요. 잠시 후 다시 시도해 주세요.' }) as string
        : t('voice.failed', { defaultValue: '인식하지 못했어요. 다시 말해 주세요.' }) as string);
      setStage('error');
      return;
    }
    if (j.data.empty || !j.data.text) {
      setErr(t('voice.silent', { defaultValue: '들리지 않았어요. 다시 말해 주세요.' }) as string);
      setStage('error');
      return;
    }
    setText(j.data.text);
    setProposal(j.data.proposed_action || null);
    setIntent(j.data.proposed_action ? null : (j.data.intent || null));
    setResult(null);
    setEditing(false);
    setStage('preview');
  }, [t]);

  const send = useCallback(async (blob: Blob) => {
    if (!businessId) return;
    setStage('thinking');
    try {
      const fd = new FormData();
      fd.append('audio', blob, `voice.${extForMime(blob.type || 'audio/webm')}`);
      fd.append('business_id', String(businessId));
      const r = await apiFetch('/api/voice/capture', { method: 'POST', body: fd });
      applyResult(await r.json());
    } catch {
      setErr(t('voice.failed', { defaultValue: '인식하지 못했어요. 다시 말해 주세요.' }) as string);
      setStage('error');
    }
  }, [businessId, t, applyResult]);

  const reinterpret = useCallback(async () => {
    const q = draft.trim();
    if (!businessId || !q || busy) return;
    setStage('thinking');
    try {
      const r = await apiFetch('/api/voice/interpret', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ business_id: businessId, text: q.slice(0, 1000) }),
      });
      applyResult(await r.json());
    } catch {
      setErr(t('voice.failed', { defaultValue: '인식하지 못했어요. 다시 말해 주세요.' }) as string);
      setStage('error');
    }
  }, [businessId, draft, busy, applyResult, t]);

  const start = useCallback(async () => {
    setErr(null);
    // 지원 가드 — 구형 브라우저·비보안 컨텍스트(http)에선 아예 없다. 조용히 죽지 않게 명시 안내.
    if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setErr(t('voice.unsupported', { defaultValue: '이 브라우저에서는 음성 녹음을 지원하지 않아요.' }) as string);
      setStage('error');
      return;
    }
    try {
      // 잡음 제거·소리 크기 맞춤·단일 채널을 명시한다 — 브라우저 기본값에 맡기면 데스크탑 크롬은 일부가 꺼져
      //   주변 소리·작은 목소리에서 받아쓰기가 흐트러진다(2026-11-18 «발음 인식이 안돼»). 못 맞추면 기본값으로 다시.
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
      }).catch((e) => {
        if ((e as { name?: string } | null)?.name === 'OverconstrainedError') return navigator.mediaDevices.getUserMedia({ audio: true });
        throw e;
      });
      const mime = pickAudioMime();
      const rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      chunksRef.current = [];
      rec.ondataavailable = (e) => { if (e.data.size > 0) chunksRef.current.push(e.data); };
      rec.onstop = () => {
        stopTracks();
        const blob = new Blob(chunksRef.current, { type: rec.mimeType || 'audio/webm' });
        if (blob.size > 0) send(blob);
      };
      recRef.current = rec;
      rec.start();
      setStage('recording');
      setSeconds(0);
      timerRef.current = setInterval(() => {
        setSeconds((s) => {
          if (s + 1 >= MAX_SECONDS) { rec.stop(); return MAX_SECONDS; }   // 30초 캡 — 비용·집중
          return s + 1;
        });
      }, 1000);
    } catch (e) {
      // #458 — 마이크가 **없는** 것(데스크탑)과 **막힌** 것을 같은 문구로 말하면 고칠 수가 없다.
      const name = (e as { name?: string } | null)?.name || '';
      setErr(name === 'NotFoundError' || name === 'OverconstrainedError'
        ? t('voice.noMic', { defaultValue: '이 기기에서 마이크를 찾지 못했어요. 마이크를 연결하거나, Cue 에 글로 적어 요청해 주세요.' }) as string
        : name === 'NotReadableError'
          ? t('voice.micBusy', { defaultValue: '다른 앱이 마이크를 쓰고 있어요. 그 앱을 닫고 다시 시도해 주세요.' }) as string
          : t('voice.noPermission', { defaultValue: '마이크 권한이 필요해요. 브라우저 설정에서 허용해 주세요.' }) as string);
      setStage('error');
    }
  }, [send, t]);

  const stop = () => { recRef.current?.stop(); };

  // 화면을 벗어나면(전화 수신·앱 전환) 녹음을 멈추고 거기까지 전사한다
  useEffect(() => {
    const onHide = () => { if (recRef.current?.state === 'recording') recRef.current.stop(); };
    document.addEventListener('visibilitychange', onHide);
    return () => { document.removeEventListener('visibilitychange', onHide); stopTracks(); };
  }, []);

  // #155 — 마이크 권한이 이미 허용된 사용자는 열자마자 바로 녹음(한 번 눌러 열고 바로 말하기).
  //   권한 미허용/판단불가(Safari 등 permissions.query 미지원)면 idle 안내 화면 유지 —
  //   첫 사용자는 예시·설명을 보고 마이크 버튼을 눌러 권한을 명시 허용한다(놀람 방지).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const q = (navigator as Navigator & { permissions?: Permissions }).permissions;
        const st = await q?.query?.({ name: 'microphone' as PermissionName });
        if (!cancelled && !recRef.current && st?.state === 'granted') start();
      } catch { /* permissions API 미지원 — idle 유지 */ }
    })();
    return () => { cancelled = true; };
  }, [start]);

  // 확인 — 의도별로 기존 경로에 넘긴다 (여기서 직접 저장하지 않는다)
  const confirm = () => {
    if (!intent || busy) return;
    setBusy(true);
    const q = encodeURIComponent(text);
    // 여는 트리거(`?create=1`/`?compose=1`)는 기존 소비 코드 그대로 두고, **내용은 navigate state** 로 넘긴다.
    //   URL 에 실으면 제목·본문이 주소창과 히스토리에 남는다 — 오디오를 저장하지 않는다는 원칙(설계 §B-5)과 어긋난다.
    //   각 페이지는 같은 effect 안에서 state 를 읽어 폼을 채운다. 파라미터를 지우는
    //   `setSearchParams(..., {replace:true})` 가 **state 까지 같이 소거**하므로 별도 정리 navigate 는 없다
    //   (react-router 의 setSearchParams 는 state 를 넘기지 않는다 — 넣으면 오히려 지운 파라미터가 되살아난다).
    const handoff: VoiceHandoff = { ...intent, text };
    if (intent.kind !== 'memo') stashVoiceHandoff(handoff);
    if (intent.kind === 'task') navigate('/tasks?create=1');
    else if (intent.kind === 'event') navigate('/calendar?create=1');
    else if (intent.kind === 'mail') navigate('/mail?compose=1');
    // 메모는 Q Note 로. `/memo` 는 라우트가 아니다(`/memo/:id` 는 기존 메모의 분리 창) —
    //   베이스 경로로 보내면 catch-all 이 대시보드로 튕겼다. PWA 공유 수신(ShareReceivePage)과
    //   같은 `/notes?prefill=` 착지점으로 통일하고, QNotePage 가 그 파라미터를 읽어
    //   신규 메모 본문으로 심는다(QNotePage 의 prefill effect → MemoView prefillText).
    //   ★ 라우트만 바꾸고 소비를 안 만들면 페이지는 떠도 받아쓴 텍스트는 그대로 버려진다.
    else navigate(`/notes?prefill=${q}`);
    onClose();
  };

  // 확정된 시각을 사용자 언어로. 종일이면 날짜만 — 09:00 은 우리가 채운 기본값이지 사용자가 말한 게 아니다.
  const formatWhen = (it: Intent): string | null => {
    const d = parseVoiceWhen(it.when_start);
    if (!d) return null;
    const locale = i18n.language === 'en' ? 'en-US' : 'ko-KR';
    try {
      return it.when_all_day
        ? formatDay(d, { locale, weekday: true })
        : formatDayTime(d, { locale, weekday: true });
    } catch { return it.when_start || null; }
  };

  const saidBlock = editing ? (
    <SaidEdit>
      {/* draft-exempt: 방금 받아쓴 문장을 그 자리에서 고치는 칸 — 시트를 닫으면 녹음도 끝난 것이라 남길 대상이 없다 */}
      <SaidInput value={draft} onChange={(e) => setDraft(e.target.value)} rows={3} maxLength={1000} autoFocus
        aria-label={t('voice.fixLabel', { defaultValue: '받아쓴 문장 고치기' }) as string} data-testid="voice-said-input" />
      <Row>
        <ActionButton tone="primary" size="sm" onClick={reinterpret} disabled={!draft.trim()} data-testid="voice-reinterpret">
          {t('voice.reinterpret', { defaultValue: '이 문장으로 다시 보기' }) as string}
        </ActionButton>
        <ActionButton tone="secondary" size="sm" onClick={() => setEditing(false)}>
          {t('voice.fixCancel', { defaultValue: '그대로 두기' }) as string}
        </ActionButton>
      </Row>
    </SaidEdit>
  ) : (
    <SaidRow>
      <Said>“{text}”</Said>
      <FixBtn type="button" data-testid="voice-said-fix" onClick={() => { setDraft(text); setEditing(true); }}
        title={t('voice.fixHint', { defaultValue: '잘못 들었으면 고쳐서 다시 볼 수 있어요' }) as string}>
        {t('voice.fix', { defaultValue: '고치기' }) as string}
      </FixBtn>
    </SaidRow>
  );

  const kindLabel = (k: Kind) => t(`voice.kind.${k}`, {
    defaultValue: { task: '업무', event: '일정', memo: '메모', mail: '메일 답장' }[k],
  }) as string;

  return (
    <Backdrop onClick={onClose}>
      <Sheet onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={t('voice.title', { defaultValue: '말로 추가' }) as string}>
        <Head>
          <Title>{t('voice.title', { defaultValue: '말로 추가' }) as string}</Title>
          <CloseBtn type="button" onClick={onClose} aria-label={t('close', { defaultValue: '닫기' }) as string}>✕</CloseBtn>
        </Head>

        {stage === 'idle' && (
          <Body>
            <Hint>{t('voice.hint', { defaultValue: '말하면 업무·일정·메모·메일 중 무엇인지 알아서 판단해요. 만들기 전에 항상 확인 화면을 보여줍니다.' }) as string}</Hint>
            <Examples>
              <Ex>"{t('voice.ex1', { defaultValue: '루아님께 경쟁사 비교표 이번 주까지 요청해줘' }) as string}"</Ex>
              <Ex>"{t('voice.ex2', { defaultValue: '다음 주 화요일 3시 아이린앤컴퍼니 미팅' }) as string}"</Ex>
            </Examples>
            <MicBtn type="button" onClick={start} aria-label={t('voice.start', { defaultValue: '녹음 시작' }) as string}>
              <MicIcon viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
                <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                <line x1="12" y1="19" x2="12" y2="23" />
              </MicIcon>
            </MicBtn>
            <MicLabel><CueHint action="voice_capture" lead={t('voice.tapToSpeak', { defaultValue: '눌러서 말하기' }) as string} testId="voice-cost" /></MicLabel>
          </Body>
        )}

        {stage === 'recording' && (
          <Body>
            <Pulse />
            <RecText>{t('voice.recording', { n: seconds, defaultValue: '녹음 중 {{n}}초' }) as string}</RecText>
            <Remain>{t('voice.remain', { n: MAX_SECONDS - seconds, defaultValue: '{{n}}초 남음' }) as string}</Remain>
            <ActionButton tone="primary" size="md" onClick={stop}>
              {t('voice.stop', { defaultValue: '말하기 끝' }) as string}
            </ActionButton>
          </Body>
        )}

        {stage === 'thinking' && (
          <Body>
            <Spinner aria-hidden="true" />
            <RecText>{t('voice.thinking', { defaultValue: '무슨 말인지 보는 중…' }) as string}</RecText>
          </Body>
        )}

        {stage === 'error' && (
          <Body>
            <ErrText>{err}</ErrText>
            <ActionButton tone="secondary" size="md" onClick={start}>
              {t('voice.retry', { defaultValue: '다시 말하기' }) as string}
            </ActionButton>
          </Body>
        )}

        {stage === 'preview' && proposal && (
          <Body $left>
            {saidBlock}
            {isTaskBatch(proposal) ? (
              /* 업무를 여럿 말했으면 그 한 장이 업무 목록이다(D4 «카드 한 장» 유지 — Fable 2026-10-12 (다)) */
              <CueTaskBatch
                key={text}
                proposal={proposal}
                businessId={businessId}
                onDone={(r) => { setResult(r); setStage('done'); }}
                onDismiss={onClose}
              />
            ) : (
              <CueActionCard
                key={text}
                proposal={proposal}
                businessId={businessId}
                onExecuted={(r) => { setResult(r); setStage('done'); }}
                onDismiss={onClose}
                onHandedOff={onClose}
              />
            )}
            <Row>
              <ActionButton tone="secondary" size="md" onClick={start}>
                {t('voice.retry', { defaultValue: '다시 말하기' }) as string}
              </ActionButton>
            </Row>
          </Body>
        )}
        {stage === 'done' && result && (
          <Body>
            <RecText>✓ {t('qhelper.action.done', { defaultValue: '추가됐어요' }) as string}</RecText>
            {result.meeting_url && <CueMeetingLink url={result.meeting_url} />}
            {result.completed_skipped && (
              <FootHint>{t('qhelper.action.completedSkipGeneric', { defaultValue: '완료 처리는 하지 못했어요 — 업무만 추가했습니다' }) as string}</FootHint>
            )}
            <Row>
              <ActionButton tone="primary" size="md" onClick={() => { navigate(cueActionDeepLink(result)); onClose(); }}>
                {t('qhelper.action.open', { defaultValue: '열기' }) as string}
              </ActionButton>
              <ActionButton tone="secondary" size="md" onClick={start}>
                {t('voice.again', { defaultValue: '하나 더 말하기' }) as string}
              </ActionButton>
            </Row>
          </Body>
        )}
        {stage === 'preview' && !proposal && intent && (
          <Body $left>
            {saidBlock}
            <Card>
              <KindChip $kind={intent.kind}>{kindLabel(intent.kind)}</KindChip>
              <CardTitle>{intent.title}</CardTitle>
              <CardMeta>
                {/* ★ 말한 이름(assignee_name)이 아니라 서버가 **확정한 멤버**를 보여준다.
                    이름이 지목됐는데 확정되지 않았으면 "지정 안 됨" 으로 명시 — 배정된 줄 알고
                    넘어가면 그 오해는 다음 화면에서도 안 풀린다. */}
                {intent.assignee_name && (
                  <Meta>
                    {t('voice.assignee', { defaultValue: '담당' }) as string}:{' '}
                    {intent.assignee_display_name
                      || (t('voice.assigneeUnresolved', { name: intent.assignee_name, defaultValue: '{{name}} — 지정 안 됨' }) as string)}
                  </Meta>
                )}
                {/* 계산된 시각이 있으면 그것을, 없으면 말한 표현 그대로 */}
                {(intent.when_start || intent.when) && <Meta>{formatWhen(intent) || intent.when}</Meta>}
              </CardMeta>
              {intent.detail && <CardDetail>{intent.detail}</CardDetail>}
            </Card>
            <Row>
              <ActionButton tone="primary" size="md" onClick={confirm} loading={busy}>
                {t('voice.confirm', { defaultValue: '이대로 만들기' }) as string}
              </ActionButton>
              <ActionButton tone="secondary" size="md" onClick={start} disabled={busy}>
                {t('voice.retry', { defaultValue: '다시 말하기' }) as string}
              </ActionButton>
            </Row>
            <FootHint>{t('voice.editHint', { defaultValue: '다음 화면에서 내용을 고칠 수 있어요.' }) as string}</FootHint>
          </Body>
        )}
      </Sheet>
    </Backdrop>
  );
}

const pulse = keyframes`0%,100%{transform:scale(1);opacity:.9}50%{transform:scale(1.15);opacity:.55}`;
const spin = keyframes`to{transform:rotate(360deg)}`;

const Backdrop = styled.div`
  position: fixed; inset: var(--pq-popup-top, 0px) 0 0; z-index: 1200;
  background: rgba(15, 23, 42, 0.45);
  display: flex; align-items: flex-end; justify-content: center;
  @media (min-width: 641px) { align-items: center; }
`;
const Sheet = styled.div`
  max-height: calc(100vh - 40px);
  overflow-y: auto;
  width: 100%; max-width: 420px;
  background: #fff; border-radius: 16px 16px 0 0;
  padding: 16px 20px calc(20px + var(--pq-safe-bottom, 0px));
  box-shadow: 0 -8px 32px rgba(15, 23, 42, 0.18);
  @media (min-width: 641px) { border-radius: 16px; padding-bottom: 20px; }
`;
const Head = styled.div`display: flex; align-items: center; justify-content: space-between;`;
const Title = styled.h3`margin: 0; font-size: 0.9375rem; font-weight: 700; color: #0F172A;`;
const CloseBtn = styled.button`
  /* touch-target-44: 폰 터치 타깃 (theme/tokens CONTROL.touchMin). 데스크탑 크기는 그대로. */
  @media (max-width: 640px) { min-width: 44px; min-height: 44px; }

  width: 32px; height: 32px; border: none; background: none; cursor: pointer;
  color: #94A3B8; font-size: 0.875rem; border-radius: 8px;
  &:hover { background: #F1F5F9; color: #334155; }
`;
const Body = styled.div<{ $left?: boolean }>`
  display: flex; flex-direction: column; gap: 12px;
  align-items: ${(p) => (p.$left ? 'stretch' : 'center')};
  padding: 18px 0 6px;
`;
const Hint = styled.p`margin: 0; font-size: 0.8125rem; color: #64748B; line-height: 1.6; text-align: center;`;
const Examples = styled.div`display: flex; flex-direction: column; gap: 4px; align-items: center;`;
const Ex = styled.span`font-size: 0.75rem; color: #94A3B8;`;
const MicBtn = styled.button`
  width: 72px; height: 72px; border-radius: 50%; border: none; cursor: pointer;
  display: flex; align-items: center; justify-content: center;
  color: #fff; background: linear-gradient(135deg, #F43F5E 0%, #BE185D 100%);
  box-shadow: 0 8px 24px rgba(244, 63, 94, 0.32);
  transition: transform 0.15s ease;
  &:hover { transform: translateY(-2px); }
  &:focus-visible { outline: 3px solid #F43F5E; outline-offset: 3px; }
`;
const MicIcon = styled.svg`width: 30px; height: 30px;`;
const MicLabel = styled.span`font-size: 0.75rem; font-weight: 600; color: #64748B;`;
const Pulse = styled.div`
  width: 64px; height: 64px; border-radius: 50%;
  background: linear-gradient(135deg, #F43F5E 0%, #BE185D 100%);
  animation: ${pulse} 1.2s ease-in-out infinite;
  @media (prefers-reduced-motion: reduce) { animation: none; }
`;
const RecText = styled.div`font-size: 0.875rem; font-weight: 700; color: #0F172A;`;
const Remain = styled.div`font-size: 0.75rem; color: #94A3B8;`;
const Spinner = styled.div`
  width: 32px; height: 32px; border-radius: 50%;
  border: 3px solid #E2E8F0; border-top-color: #14B8A6;
  animation: ${spin} 0.8s linear infinite;
  @media (prefers-reduced-motion: reduce) { animation-duration: 2.5s; }
`;
const ErrText = styled.div`font-size: 0.8125rem; color: #B45309; text-align: center; line-height: 1.6;`;
const Said = styled.div`
  font-size: 0.8125rem; color: #475569; line-height: 1.6;
  padding: 10px 12px; background: #F8FAFC; border-radius: 10px;
`;
const SaidRow = styled.div`
  display: flex; align-items: flex-start; gap: 6px;
  & > :first-child { flex: 1; min-width: 0; }
`;
const FixBtn = styled.button`
  flex-shrink: 0; height: 32px; padding: 0 10px; border-radius: 8px;
  border: 1px solid #E2E8F0; background: #fff; color: #475569;
  font-size: 0.75rem; font-weight: 600; cursor: pointer; font-family: inherit;
  &:hover { border-color: #14B8A6; color: #0F766E; }
  &:focus-visible { outline: 2px solid #5EEAD4; outline-offset: 2px; }
  @media (max-width: 640px) { min-height: 40px; }
`;
const SaidEdit = styled.div`display: flex; flex-direction: column; gap: 8px;`;
const SaidInput = styled.textarea`
  width: 100%; box-sizing: border-box; resize: vertical;
  padding: 10px 12px; border: 1px solid #CBD5E1; border-radius: 10px;
  font-size: 0.875rem; line-height: 1.6; color: #0F172A; font-family: inherit;
  &:focus { outline: none; border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20,184,166,0.12); }
  @media (max-width: 640px) { font-size: 1rem; }
`;
const Card = styled.div`
  display: flex; flex-direction: column; gap: 6px;
  padding: 12px 14px; border: 1px solid #E2E8F0; border-radius: 12px;
`;
const KIND_TONE: Record<Kind, { bg: string; fg: string }> = {
  task: { bg: '#F0FDFA', fg: '#0F766E' },
  event: { bg: '#EFF6FF', fg: '#1D4ED8' },
  memo: { bg: '#FEF3C7', fg: '#92400E' },
  mail: { bg: '#FDF2F8', fg: '#BE185D' },
};
const KindChip = styled.span<{ $kind: Kind }>`
  align-self: flex-start; padding: 1px 8px; border-radius: 999px;
  font-size: 0.6875rem; font-weight: 700;
  background: ${(p) => KIND_TONE[p.$kind].bg}; color: ${(p) => KIND_TONE[p.$kind].fg};
`;
const CardTitle = styled.div`font-size: 0.875rem; font-weight: 600; color: #0F172A; line-height: 1.5;`;
const CardMeta = styled.div`display: flex; gap: 8px; flex-wrap: wrap;`;
const Meta = styled.span`font-size: 0.6875rem; color: #94A3B8;`;
const CardDetail = styled.div`font-size: 0.75rem; color: #64748B; line-height: 1.6;`;
const Row = styled.div`display: flex; gap: 8px;`;
const FootHint = styled.div`font-size: 0.6875rem; color: #94A3B8; text-align: center;`;
