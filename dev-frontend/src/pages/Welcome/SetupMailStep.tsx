// 세팅 초안 3장 — 업무 메일 연결 (2026-12-24 · docs/WORKSPACE_SETUP_DRAFT_DESIGN.md §5-1 [3/4])
//   로그인 주소로 메일 종류를 짐작해(서버 mail-hint) 버튼 하나로 «서버 칸이 채워진» 연결 창을 연다.
//   연결 창은 설정의 메일 계정 폼(MailAccountEditForm) 그대로 — 새 폼을 만들지 않는다.
//   ★ 구글도 앱 비밀번호 방식이다 — 구글 바로 로그인은 닫혀 있다(services/googleScopes OAUTH_CONSENT_DISABLED).
//   짐작에 실패해도 막지 않는다 — 일반 연결 창 버튼만 보인다.
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import DetailDrawer from '../../components/Common/DetailDrawer';
import MailAccountEditForm from '../Settings/MailAccountEditForm';
import { getMailHint, type MailHint } from './setupDraftApi';
import { Title, Sub, Card, CardTitle, Hint, OkText, Actions, PrimaryBtn, SecondaryBtn } from './setupDraftStyles';

interface Opened { preset: string; email?: string; imapHost?: string }

const SetupMailStep: React.FC<{ businessId: number; onNext: () => void }> = ({ businessId, onNext }) => {
  const { t } = useTranslation('setup');
  const [hint, setHint] = useState<MailHint | null>(null);
  const [loading, setLoading] = useState(true);
  const [opened, setOpened] = useState<Opened | null>(null);
  const [saved, setSaved] = useState(false);

  const load = useCallback(async () => {
    try { setHint(await getMailHint(businessId)); } catch { setHint(null); } finally { setLoading(false); }
  }, [businessId]);
  useEffect(() => { void load(); }, [load]);

  const connected = saved || !!hint?.connected;
  const guessed = !!hint?.email && hint.provider !== 'unknown';
  const openGuess = () => setOpened(guessed && hint
    ? { preset: hint.preset, email: hint.email || undefined, imapHost: hint.imap_prefill }
    : { preset: 'custom' });

  return (
    <>
      <Title data-testid="setup-mail-title">{t('mail.title')}</Title>
      <Sub>{t('mail.sub')}</Sub>
      <Card data-testid="setup-mail" data-provider={hint?.provider || ''}>
        {loading ? <Hint>{t('loading')}</Hint> : connected ? (
          <OkText role="status" data-testid="setup-mail-connected">{t(saved ? 'mail.saved' : 'mail.already')}</OkText>
        ) : (
          <>
            {guessed && hint && <CardTitle data-testid="setup-mail-guess">{t(`mail.guess.${hint.provider}`, { email: hint.email })}</CardTitle>}
            <Hint>{t('mail.shared')}</Hint>
            <Actions>
              {guessed && <SecondaryBtn type="button" onClick={() => setOpened({ preset: 'custom' })} data-testid="setup-mail-other">{t('mail.other')}</SecondaryBtn>}
              <PrimaryBtn type="button" onClick={openGuess} data-testid="setup-mail-connect">{t(guessed ? 'mail.connectThis' : 'mail.connect')}</PrimaryBtn>
            </Actions>
          </>
        )}
      </Card>
      <Actions>
        {connected
          ? <PrimaryBtn type="button" onClick={onNext} data-testid="setup-to-next">{t('next')}</PrimaryBtn>
          : <SecondaryBtn type="button" onClick={onNext} data-testid="setup-to-next">{t('mail.later')}</SecondaryBtn>}
      </Actions>
      <DetailDrawer open={!!opened} onClose={() => setOpened(null)} ariaLabel={t('mail.title') as string}>
        {opened && (
          <MailAccountEditForm
            key={`${opened.preset}-${opened.email || ''}`}
            initial={null}
            initialPreset={opened.preset}
            initialEmail={opened.email}
            initialImapHost={opened.imapHost}
            businessId={businessId}
            scope="team"
            onSaved={() => { setOpened(null); setSaved(true); }}
            onClose={() => setOpened(null)}
          />
        )}
      </DetailDrawer>
    </>
  );
};

export default SetupMailStep;
