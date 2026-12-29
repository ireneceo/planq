// LinkShareBody — 주소 한 줄 · 복사 · (되면) 앱으로 보내기 · QR. 직원 «우리 페이지» 창과 고객 «회사 페이지 공유» 창이 같은 한 벌.
import { useEffect, useState, type ReactNode } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { canDeviceShare, copyText, deviceShare } from '../../utils/shareLink';

type Props = {
  url: string;
  /** 기기 공유에 붙는 글 — 있고 기기가 되면 [앱으로 보내기] 가 나온다 */
  shareText?: string;
  /** 복사 옆에 더 붙일 버튼 */
  extra?: ReactNode;
};

export default function LinkShareBody({ url, shareText, extra }: Props) {
  const { t } = useTranslation('settings');
  const [copied, setCopied] = useState(false);
  const [qr, setQr] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    import('qrcode').then((m) => m.toDataURL(url, { margin: 1, width: 180 }))
      .then((d) => { if (alive) setQr(d); }).catch(() => { if (alive) setQr(null); });
    return () => { alive = false; };
  }, [url]);
  const copy = async () => {
    if (!(await copyText(url))) return;   // 주소는 화면에 그대로 보인다
    setCopied(true); window.setTimeout(() => setCopied(false), 1600);
  };
  return (
    <>
      <Url data-testid="wspage-link-url" title={url}>{url}</Url>
      <Row>
        <ShareBtn type="button" $primary onClick={() => { void copy(); }} data-testid="wspage-link-copy">
          {copied ? t('entry.copied', '복사됨') : t('entry.copy', '복사')}
        </ShareBtn>
        {shareText && canDeviceShare() && (
          <ShareBtn type="button" data-testid="wspage-link-device"
            onClick={() => { void deviceShare(url, shareText).catch(() => { /* 사용자가 닫음 — 실패 아님 */ }); }}>
            {t('guest:home.shareDevice', { defaultValue: '앱으로 보내기' })}
          </ShareBtn>
        )}
        {extra}
      </Row>
      {qr && <Qr src={qr} alt={t('entry.qrAlt', '창구 주소 QR 코드') as string} width={180} height={180} data-testid="wspage-link-qr" />}
    </>
  );
}

const Url = styled.div`
  width:100%;box-sizing:border-box;padding:8px 12px;line-height:1.4;
  background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;
  font-size:0.8125rem;color:#334155;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
`;
const Row = styled.div`display:flex;flex-wrap:wrap;gap:6px;`;
export const ShareBtn = styled.button<{ $primary?: boolean }>`
  height:36px;padding:0 12px;border-radius:8px;cursor:pointer;white-space:nowrap;font-size:0.8125rem;font-weight:600;
  border:1px solid ${p => (p.$primary ? '#14B8A6' : '#cbd5e1')};
  background:${p => (p.$primary ? '#14B8A6' : '#fff')};color:${p => (p.$primary ? '#fff' : '#334155')};
  &:hover{border-color:#14B8A6;}
  &:focus-visible{outline:2px solid #14B8A6;outline-offset:2px;}
  @media (max-width:640px){ height:40px; }
`;
const Qr = styled.img`width:180px;height:180px;border:1px solid #e2e8f0;border-radius:8px;background:#fff;`;
