// Q talk 첨부 한 칸 — 그림(ChatAttachImage)과 파일 카드(ChatAttachFileCard). ChatPanel 에서 옮김(2026-12-29).
//
// ★ 그림이 안 떠도 «내려받기만 되는 카드» 로 떨어뜨리지 않는다 (Irene 2026-12-29 «미리보기 안되고 다운로드 해야 해»).
//   한 번 실패하면 로그인 표식(이미지 쿠키 2시간)을 새로 받고 다시 부른다 — 앱을 오래 뒤에 뒀다 돌아온 폰이 이 길이다.
//   그래도 안 되면 보통 파일과 같은 카드 — 누르면 미리보기 창, 내려받기는 카드의 단추.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../../contexts/AuthContext';
import { formatBytes } from '../../services/files';
import { withW } from '../../utils/imageWidth';
import { isEnterAction } from '../../utils/imeKey';
import { AttachImageBtn, AttachImage, AttachFileLink, AttachIcon, AttachName, AttachSize, AttachDl } from './chatAttachStyles';

interface CardProps { name: string; size: number; onPreview: () => void; onDownload: () => void }

export function ChatAttachFileCard({ name, size, onPreview, onDownload }: CardProps) {
  const { t } = useTranslation('common');
  const label = t('attachList.download', { defaultValue: '내려받기' }) as string;
  return (
    <AttachFileLink as="button" type="button" title={name} data-testid="chat-attach-card" onClick={onPreview}>
      <AttachIcon>{name.split('.').pop()?.slice(0, 4).toUpperCase() || 'FILE'}</AttachIcon>
      <AttachName>{name}</AttachName>
      <AttachSize>{formatBytes(size)}</AttachSize>
      {/* 카드에서 바로 내려받기 — 업무 첨부와 같은 규칙(2026-10-02). 카드 자체는 미리보기를 연다. */}
      <AttachDl role="button" tabIndex={0} title={label} aria-label={`${label}: ${name}`}
        onClick={(e) => { e.stopPropagation(); onDownload(); }}
        onKeyDown={(e) => { if (isEnterAction(e) || e.key === ' ') { e.preventDefault(); e.stopPropagation(); onDownload(); } }}>
        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M12 3v12" /><polyline points="7 10 12 15 17 10" /><path d="M5 21h14" />
        </svg>
      </AttachDl>
    </AttachFileLink>
  );
}

// 세션 한 번 확인 — 로그인 토큰(15분)이 만료됐으면 apiFetch 가 갱신하고 그 응답이 이미지 쿠키를 다시 심는다.
//   그림 여러 장이 한꺼번에 실패해도 요청은 하나(10초 안에는 같은 결과를 나눠 쓴다).
let renewing: { at: number; p: Promise<void> } | null = null;
function renewImageSession(): Promise<void> {
  if (renewing && Date.now() - renewing.at < 10_000) return renewing.p;
  const p = apiFetch('/api/auth/me').then(() => undefined, () => undefined);
  renewing = { at: Date.now(), p };
  return p;
}

type ImageProps = CardProps & { previewUrl: string; onZoom: () => void; onLoaded: () => void };

export function ChatAttachImage({ previewUrl, name, size, onZoom, onLoaded, onPreview, onDownload }: ImageProps) {
  const [phase, setPhase] = useState<'first' | 'renewing' | 'retry' | 'failed'>('first');
  useEffect(() => { setPhase('first'); }, [previewUrl]);
  useEffect(() => {
    if (phase !== 'renewing') return;
    let alive = true;
    void renewImageSession().then(() => { if (alive) setPhase('retry'); });
    return () => { alive = false; };
  }, [phase]);
  if (phase === 'failed') return <ChatAttachFileCard name={name} size={size} onPreview={onPreview} onDownload={onDownload} />;
  const base = withW(previewUrl, 800) as string;   // #97 — 채팅 표시는 리사이즈본(라이트박스는 1600 + 원본 보기)
  return (
    <AttachImageBtn type="button" onClick={onZoom} title={name}>
      <AttachImage
        key={phase === 'retry' ? 'retry' : 'first'}
        src={phase === 'retry' ? `${base}&retry=1` : base}
        alt={name}
        loading="lazy"
        decoding="async"
        onLoad={onLoaded}
        onError={() => setPhase((p) => (p === 'first' ? 'renewing' : p === 'retry' ? 'failed' : p))}
      />
    </AttachImageBtn>
  );
}
