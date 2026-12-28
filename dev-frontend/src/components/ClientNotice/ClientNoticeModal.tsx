// 고객 안내 메일 창 — «새 안내» / «보낸 기록». 설계 docs/CLIENT_NOTICE_MAIL_DESIGN.md §10
//   ★ 외부 발송이라 두 번 확인한다: 미리보기 단계에 보낼 주소 전부 + 확인창(CLAUDE.md «외부 발송은 확인»).
import { useCallback, useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import StandardModal from '../Common/StandardModal';
import { SegmentedToggle, SegmentedBtn } from '../Common/segmentedToggle';
import { fetchNoticeSetup, type NoticeSetup } from '../../services/clientNotice';
import { useNoticeError } from './noticeText';
import NoticeCompose from './NoticeCompose';
import NoticeHistory from './NoticeHistory';
import { Err } from '../Common/RecipientPicker';

const ClientNoticeModal: React.FC<{ businessId: number; onClose: () => void }> = ({ businessId, onClose }) => {
  const { t, ready } = useTranslation('clientNotice');
  const errorText = useNoticeError();
  const [tab, setTab] = useState<'new' | 'history'>('new');
  const [setup, setSetup] = useState<NoticeSetup | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [justSent, setJustSent] = useState<number | null>(null);
  const [round, setRound] = useState(0);
  const [footer, setFooter] = useState<React.ReactNode>(null);

  const load = useCallback(() => {
    fetchNoticeSetup(businessId).then((r) => { setSetup(r); setErr(null); }).catch((e) => setErr(errorText(e)));
  }, [businessId, errorText]);
  useEffect(() => { load(); }, [load]);

  if (!ready) return null;   // 문구 묶음을 받기 전에는 «title» 같은 이름이 보인다
  return (
    <StandardModal open onClose={onClose} size="lg" closeOnBackdrop={false} title={t('title') as string} footer={tab === 'new' ? footer : undefined}>
      <SegmentedToggle role="tablist" style={{ alignSelf: 'flex-start' }}>
        <SegmentedBtn type="button" role="tab" aria-selected={tab === 'new'} $active={tab === 'new'} onClick={() => setTab('new')} data-testid="notice-tab-new">{t('tab.new')}</SegmentedBtn>
        <SegmentedBtn type="button" role="tab" aria-selected={tab === 'history'} $active={tab === 'history'} onClick={() => setTab('history')} data-testid="notice-tab-history">{t('tab.history')}</SegmentedBtn>
      </SegmentedToggle>
      {err && <Err role="alert">{err}</Err>}
      {!setup && !err && <Muted>{t('loading')}</Muted>}
      {/* 탭을 오가도 쓰던 것이 남게 숨기기만 한다 */}
      {setup && (
        <Pane $on={tab === 'new'}>
          <NoticeCompose key={round} businessId={businessId} setup={setup} onFooter={setFooter} onClose={onClose}
            onSent={(id) => { setJustSent(id); setTab('history'); setRound((n) => n + 1); load(); }} />
        </Pane>
      )}
      {tab === 'history' && <NoticeHistory businessId={businessId} openId={justSent} />}
    </StandardModal>
  );
};

export default ClientNoticeModal;

const Pane = styled.div<{ $on: boolean }>`display: ${(p) => (p.$on ? 'flex' : 'none')}; flex-direction: column; gap: 14px;`;
const Muted = styled.div`font-size: 0.8125rem; color: #64748B;`;
