// 고객 상세 «연결 제안» — 아직 안 붙은 메일·문서를 **묻는다** (docs/LINK_SUGGEST_DESIGN.md §2.4)
//   보는 사람이 볼 수 있는 메일함·문서만 온다(서버가 거른다) → 0건이면 아무것도 그리지 않는다.
//   메일 [연결] 은 주소를 담당자로 넣는 일이라(지난·앞으로 메일이 다 붙음) 확인창에 주소를 적고, 문서 [연결] 은 이름표라 바로 한다.
import { useCallback, useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import ActionButton from '../Common/ActionButton';
import ConfirmDialog from '../Common/ConfirmDialog';
import { SuggestActions, SuggestBox, SuggestError, SuggestLink, SuggestMeta, SuggestText } from '../Common/linkSuggestUi';
import { tabStore } from '../../stores/tabStore';
import { addAddressToClient, fetchClientSuggestions, linkPost, setDismissed, type ClientSuggestions, type LinkSource, type MailSuggestion } from '../../services/linkSuggest';

interface Props {
  businessId: number;
  clientId: number;
  clientName: string;
  /** 연결 목록이 바뀔 때마다 다른 값 — 제안을 다시 읽는다 */
  refreshKey: string;
  onLinked: () => void;
}

export default function ClientLinkSuggestions({ businessId, clientId, clientName, refreshKey, onLinked }: Props) {
  const { t } = useTranslation('qsale');
  const [data, setData] = useState<ClientSuggestions | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [ask, setAsk] = useState<MailSuggestion | null>(null);
  const [undo, setUndo] = useState<LinkSource | null>(null);
  const curRef = useRef(clientId);
  curRef.current = clientId;

  const load = useCallback(async () => {
    const r = await fetchClientSuggestions(businessId, clientId);
    if (curRef.current === clientId) setData(r);
  }, [businessId, clientId]);
  useEffect(() => { setData(null); setUndo(null); setError(false); setAsk(null); }, [businessId, clientId]);
  useEffect(() => { void load(); }, [load, refreshKey]);

  // autosave-exempt: 누르는 순간이 곧 결과인 액션이다 — 줄이 빠지고 [아니요] 는 [되돌리기] 가 남는다.
  const run = async (work: () => Promise<void>, linked: boolean, nextUndo: LinkSource | null) => {
    setBusy(true); setError(false);
    try { await work(); setUndo(nextUndo); if (linked) onLinked(); await load(); }
    catch { setError(true); } finally { setBusy(false); }
  };

  const mails = data?.mails || []; const posts = data?.posts || [];
  if (!data?.can_link || (!mails.length && !posts.length && !undo)) return null;
  const dismiss = (type: LinkSource['source_type'], id: number) => {
    const src: LinkSource = { source_type: type, source_id: id, client_id: clientId };
    void run(() => setDismissed(businessId, src, true), false, src);
  };
  const buttons = (key: string, yes: () => void, no: () => void) => (
    <SuggestActions>
      <ActionButton size="sm" disabled={busy} data-testid={`client-suggest-yes-${key}`} onClick={yes}>{t('linkSuggest.yes') as string}</ActionButton>
      <ActionButton tone="secondary" size="sm" disabled={busy} data-testid={`client-suggest-no-${key}`} onClick={no}>{t('linkSuggest.no') as string}</ActionButton>
    </SuggestActions>
  );

  return (
    <Wrap data-testid="client-link-suggestions">
      <Title>{t('linkSuggest.title') as string}</Title>
      <SuggestMeta>{t('linkSuggest.hint') as string}</SuggestMeta>
      {mails.map((m) => (
        <SuggestBox key={m.address} data-testid={`client-suggest-mail-${m.thread_id}`}>
          <Open type="button" onClick={() => tabStore.openInNewTab(`/mail?thread=${m.thread_id}`)}>
            <SuggestText>{t('linkSuggest.mail') as string} · {m.from_name || m.address}</SuggestText>
          </Open>
          <SuggestMeta>{m.address} · {t(`linkSuggest.reason.${m.reason}`) as string}</SuggestMeta>
          {m.subject && <SuggestMeta>{t('linkSuggest.recent', { subject: m.subject }) as string}</SuggestMeta>}
          {buttons(`mail-${m.thread_id}`, () => setAsk(m), () => dismiss('email_thread', m.thread_id))}
        </SuggestBox>
      ))}
      {posts.map((p) => (
        <SuggestBox key={p.id} data-testid={`client-suggest-post-${p.id}`}>
          <Open type="button" onClick={() => tabStore.openInNewTab(`/docs?post=${p.id}`)}>
            <SuggestText>{t('linkSuggest.post') as string} · {p.title || (t('links.untitled') as string)}</SuggestText>
          </Open>
          <SuggestMeta>{t(`linkSuggest.reason.${p.reason}`) as string}</SuggestMeta>
          {buttons(`post-${p.id}`, () => void run(() => linkPost(businessId, clientId, p.id, 'suggest'), true, null), () => dismiss('post', p.id))}
        </SuggestBox>
      ))}
      {undo && (
        <SuggestActions role="status">
          <SuggestMeta>{t('linkSuggest.dismissed') as string}</SuggestMeta>
          <SuggestLink type="button" disabled={busy} data-testid="client-suggest-undo"
            onClick={() => void run(() => setDismissed(businessId, undo, false), false, null)}>{t('linkSuggest.undo') as string}</SuggestLink>
        </SuggestActions>
      )}
      {error && <SuggestError role="alert">{t('linkSuggest.failed') as string}</SuggestError>}
      <ConfirmDialog isOpen={!!ask} onClose={() => setAsk(null)}
        title={t('linkSuggest.allTitle') as string}
        message={ask ? t('linkSuggest.allMessage', { address: ask.address, name: clientName }) as string : ''}
        confirmText={t('linkSuggest.yes') as string}
        onConfirm={() => { const m = ask; setAsk(null); if (m) void run(() => addAddressToClient(businessId, clientId, m.address, m.from_name), true, null); }} />
    </Wrap>
  );
}

const Wrap = styled.div`display: flex; flex-direction: column; gap: 8px; min-width: 0;`;
const Title = styled.div`font-size: 0.75rem; font-weight: 700; color: #475569;`;
const Open = styled.button`
  display: block; width: 100%; padding: 0; text-align: left; background: none; border: none; cursor: pointer;
  &:hover > div { text-decoration: underline; }
  &:focus-visible { outline: 2px solid #99F6E4; border-radius: 6px; }
`;
