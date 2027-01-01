// 첨부 줄 맨 앞의 작은 그림 — 누르면 그 자리에서 크게 본다 (2027-01-01 · DECISIONS D169).
//
// 최종 컨펌자: «채팅 등 이미지 첨부가 되는 모든 창에 … 미리보기가 안 되고 다운로드로 됩니다».
//   문서·Q info·공개 화면의 첨부 줄은 이름과 «받기» 만 있었다. 줄 모양은 그대로 두고 그림만 앞에 세운다 —
//   받기 단추는 종전 자리 그대로다(2026-11-03 «누르면 열릴 것 같은데 갑자기 다운로드 되서»).
// 주소는 **서버가 준 것만** 쓴다(그림이 아니면 서버가 주지 않는다). 못 받으면 조용히 사라지고 줄은 그대로 남는다.
import { useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { withW } from '../../utils/imageWidth';
import { renewImageSession } from '../../utils/imageSession';
import { useImageLightbox } from './ImageLightbox';

interface ImgProps {
  url: string;
  width: number;
  onFail: () => void;
  /** 로그인 없는 공개 화면이면 false — 표식을 되살리러 가지 않는다 */
  session?: boolean;
  className?: string;
}

/** 한 번 실패하면 그림 표식을 새로 받고 다시 부른다. 그래도 안 되면 onFail. */
export function PreviewImg({ url, width, onFail, session = true, className }: ImgProps) {
  const [retry, setRetry] = useState(0);
  useEffect(() => { setRetry(0); }, [url]);
  const base = withW(url, width) as string;
  return (
    <img key={retry} className={className} src={retry ? `${base}&retry=1` : base} alt="" loading="lazy" decoding="async"
      onError={() => {
        if (retry || !session) { onFail(); return; }
        void renewImageSession().then(() => setRetry(1));
      }} />
  );
}

export default function AttachThumb({ url, name, session = true }: { url?: string | null; name: string; session?: boolean }) {
  const { t } = useTranslation('common');
  const { open, lightbox } = useImageLightbox();
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [url]);
  if (!url || failed) return null;
  const label = `${t('attachList.zoom', { defaultValue: '크게 보기' }) as string}: ${name}`;
  return (
    <>
      <Btn type="button" data-testid="attach-thumb" aria-label={label} title={label}
        onClick={(e) => { e.stopPropagation(); open([{ src: withW(url, 1600) as string, fullSrc: url, alt: name }], 0); }}>
        <PreviewImg url={url} width={200} session={session} onFail={() => setFailed(true)} />
      </Btn>
      {lightbox}
    </>
  );
}

const Btn = styled.button`
  flex-shrink: 0; width: 40px; height: 40px; padding: 0; border: 1px solid #E2E8F0; border-radius: 6px;
  background: #F1F5F9; overflow: hidden; cursor: zoom-in;
  & > img { width: 100%; height: 100%; object-fit: cover; display: block; }
`;
