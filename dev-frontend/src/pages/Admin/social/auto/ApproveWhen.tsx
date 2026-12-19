// 사람이 승인하면 언제 나가나(SNS_MARKETING_STRATEGY F4-7) — 리듬이 켜져 있으면 «바로» 가 아니라 다음 빈 자리. 꺼져 있으면 아무것도 안 그린다.
//   서버 GET /api/admin/content-supply/next-slot 한 곳(socialCadence.nextFreeSlot). 시험 보내기는 지금처럼 바로.
import { useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { nextSlot, kstLabel } from './autoApi';

export default function ApproveWhen({ provider, lang, kind }: { provider: string; lang: string; kind: string }) {
  const { t, i18n } = useTranslation('admin');
  const [at, setAt] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    nextSlot(provider, lang, kind === 'video' ? 'video' : 'text').then((r) => { if (alive) setAt(r.at); }).catch(() => { if (alive) setAt(null); });
    return () => { alive = false; };
  }, [provider, lang, kind]);
  if (!at) return null;
  return <When data-testid={`social-approve-when-${provider}`}>{t('auto.approveWhen', { at: kstLabel(at, i18n.language) })}</When>;
}

const When = styled.span`font-size: 0.75rem; color: #0F766E; white-space: nowrap;`;
