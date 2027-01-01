// /security-not-me/:token · /security-undo-email/:token · /security-stop-recovery/:token — 보안 메일의 한 번 쓰는 링크.
//   여는 것만으로는 아무 일도 하지 않는다(메일 검사 프로그램이 미리 열어 본다). 버튼을 눌러야 실행된다.
import React, { useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router-dom';
import ActionButton from '../../components/Common/ActionButton';

type State = 'loading' | 'ready' | 'busy' | 'done' | 'expired' | 'taken' | 'error';

const SecurityLinkPage: React.FC<{ kind: 'not-me' | 'undo-email' | 'stop-recovery' }> = ({ kind }) => {
  const { t } = useTranslation('auth');
  const { token } = useParams<{ token: string }>();
  const [state, setState] = useState<State>('loading');
  const [email, setEmail] = useState('');
  const [first, setFirst] = useState('');   // 먼저 바꿀 바깥 비밀번호 — google·apple·oauth(앱에서 둘 중 하나)·mailbox
  const url = `/api/auth/security-link/${kind}/${encodeURIComponent(token || '')}`;
  const k = kind === 'not-me' ? 'notMe' : kind === 'undo-email' ? 'undoEmail' : 'stopRecovery';

  useEffect(() => {
    let off = false;
    fetch(url).then(async (r) => {
      const j = await r.json().catch(() => null);
      if (off) return;
      if (r.ok && j?.success) { setEmail(j.data?.email || ''); setFirst(['google', 'apple', 'oauth', 'mailbox'].includes(j.data?.change_first) ? j.data.change_first : ''); setState('ready'); } else setState(r.status === 404 ? 'expired' : 'error');
    }).catch(() => { if (!off) setState('error'); });
    return () => { off = true; };
  }, [url]);

  const run = async () => {
    if (state === 'busy') return;
    setState('busy');
    try {
      const r = await fetch(url, { method: 'POST' });
      setState(r.ok ? 'done' : r.status === 409 ? 'taken' : r.status === 404 ? 'expired' : 'error');
    } catch { setState('error'); }
  };

  return (
    <Page>
      <Card data-testid="security-link" data-state={state}>
        <Title>{t(`securityLink.${k}.title`)}</Title>
        {state === 'loading' && <Text>{t('securityLink.loading')}</Text>}
        {(state === 'ready' || state === 'busy') && (
          <>
            <Text>{t(`securityLink.${k}.lead`, { email })}</Text>
            {first && <Warn data-testid="security-link-first">{t(`securityLink.first.${first}`)}</Warn>}
            {kind !== 'stop-recovery' && <List>
              <li>{t('securityLink.effectSignOut')}</li>
              <li>{t('securityLink.effectPassword')}</li>
              {kind === 'not-me' && <li>{t('securityLink.effectConnections')}</li>}
              <li>{t(`securityLink.${k}.effect`, { email })}</li>
            </List>}
            <ActionButton tone="danger" size="md" fullWidth loading={state === 'busy'} onClick={() => { void run(); }} data-testid="security-link-run">
              {t(`securityLink.${k}.cta`)}
            </ActionButton>
            <Small>{t('securityLink.itWasMe')}</Small>
          </>
        )}
        {state === 'done' && <Ok role="status">{t(`securityLink.${k}.done`)}</Ok>}
        {state === 'done' && first && <Warn>{t(`securityLink.first.${first}`)}</Warn>}
        {state === 'expired' && <Text>{t('securityLink.expired')}</Text>}
        {state === 'taken' && <Text>{t('securityLink.taken')}</Text>}
        {state === 'error' && <Text role="alert">{t('securityLink.error')}</Text>}
        {!['ready', 'busy', 'loading'].includes(state) && <Foot><Link to={state === 'expired' || (state === 'done' && kind === 'stop-recovery') ? '/forgot-password' : '/login'}>{t(state === 'expired' || (state === 'done' && kind === 'stop-recovery') ? 'securityLink.toReset' : 'verify.toLogin')}</Link></Foot>}
      </Card>
    </Page>
  );
};

export default SecurityLinkPage;

const Page = styled.div`min-height: 100vh; display: flex; align-items: center; justify-content: center; background: #F8FAFC; padding: 24px;`;
const Card = styled.div`width: 100%; max-width: 460px; background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 14px; padding: 32px;`;
const Title = styled.h1`font-size: 1.25rem; font-weight: 700; color: #0F172A; margin: 0 0 14px; line-height: 1.4;`;
const Text = styled.p`font-size: 0.875rem; color: #334155; line-height: 1.7; margin: 0 0 12px; overflow-wrap: anywhere;`;
const List = styled.ul`margin: 0 0 20px; padding-left: 18px; font-size: 0.8125rem; color: #475569; line-height: 1.8;`;
const Warn = styled.p`margin: 0 0 14px; padding: 10px 12px; background: #FFFBEB; border: 1px solid #FDE68A; border-radius: 8px; font-size: 0.8125rem; color: #92400E; line-height: 1.6;`;
const Small = styled.p`font-size: 0.75rem; color: #64748B; margin: 14px 0 0; line-height: 1.6;`;
const Ok = styled.div`margin: 0 0 14px; padding: 16px; background: #F0FDFA; border: 1px solid #99F6E4; border-radius: 10px; font-size: 0.875rem; color: #0F766E; line-height: 1.7;`;
const Foot = styled.div`margin-top: 16px; font-size: 0.875rem; a { color: #0D9488; font-weight: 700; text-decoration: none; }`;
