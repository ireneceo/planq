// 고객이 이 회사를 남에게 소개하는 창 — 주소는 서버가 준 것만(공개 주소 > 창구 공유 링크). 여기서 만들지 않는다.
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import StandardModal from '../../components/Common/StandardModal';
import LinkShareBody from '../../components/WorkspacePage/LinkShareBody';

export type ShareTarget = { url: string; kind: 'public' | 'entry' };

export default function ClientShareDialog({ open, onClose, share, ws }: { open: boolean; onClose: () => void; share: ShareTarget; ws: string }) {
  const { t } = useTranslation('guest');
  return (
    <StandardModal open={open} onClose={onClose} size="sm" title={t('home.shareTitle', { defaultValue: '회사 페이지 공유' }) as string}>
      <Body data-testid="home-share-dialog">
        <Desc>
          {share.kind === 'public'
            ? t('home.shareDescPublic', { ws, defaultValue: '누구나 볼 수 있는 {{ws}} 소개 페이지예요.' })
            : t('home.shareDescEntry', { defaultValue: '받은 사람은 회사 소개를 보고 문의·상담 예약을 남길 수 있어요.' })}
        </Desc>
        <LinkShareBody url={share.url} shareText={t('home.shareText', { ws, defaultValue: '{{ws}} — 회사 소개·문의' }) as string} />
      </Body>
    </StandardModal>
  );
}

const Body = styled.div`display:flex;flex-direction:column;gap:12px;align-items:flex-start;`;
const Desc = styled.div`font-size:0.8125rem;color:#64748b;line-height:1.5;`;
