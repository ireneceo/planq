// 메일 옆 칸 «고객» — «이 메일을 고객 X 에 연결할까요?» (docs/LINK_SUGGEST_DESIGN.md §2.4)
//   이름·회사 주소 단서로는 **묻기만** 한다(자동 연결은 주소가 똑같을 때뿐 — mailLink). 보낸 주소를 늘 같이 보인다:
//   이름은 누구나 지어 보낼 수 있어서, 맞는 사람인지는 주소를 보고 사람이 정한다.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import ActionButton from '../../components/Common/ActionButton';
import ConfirmDialog from '../../components/Common/ConfirmDialog';
import { SuggestActions, SuggestBox, SuggestError, SuggestLink, SuggestMeta, SuggestText } from '../../components/Common/linkSuggestUi';
import { addAddressToClient, fetchThreadSuggestion, setDismissed, setThreadClient, type ThreadSuggestion } from '../../services/linkSuggest';

interface Props { businessId: number; threadId: number; clientId: number | null; onLinked: () => void }
type Done = 'linked' | 'dismissed' | null;

export default function MailLinkSuggestBar({ businessId, threadId, clientId, onLinked }: Props) {
  const { t } = useTranslation('qmail');
  const [s, setS] = useState<ThreadSuggestion | null>(null);
  const [done, setDone] = useState<Done>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [ask, setAsk] = useState(false);
  const curRef = useRef(threadId);
  curRef.current = threadId;

  useEffect(() => { setS(null); setDone(null); setError(false); setAsk(false); }, [threadId]);
  // 이미 연결된 메일에는 묻지 않는다. 방금 이 줄로 처리한 뒤에는 [되돌리기] 가 남아야 하므로 다시 읽지 않는다.
  useEffect(() => {
    if (clientId || done) return undefined;
    let alive = true;
    void fetchThreadSuggestion(businessId, threadId).then((r) => { if (alive) setS(r); });
    return () => { alive = false; };
  }, [businessId, threadId, clientId, done]);

  // autosave-exempt: 누르는 순간이 곧 결과인 액션이다 — 결과 문구와 [되돌리기] 가 이 자리에 남는다.
  const run = useCallback(async (work: () => Promise<void>, next: Done, reload: boolean) => {
    const id = threadId;
    setBusy(true); setError(false);
    try {
      await work();
      if (curRef.current === id) setDone(next);
      if (reload) onLinked();
    } catch { if (curRef.current === id) setError(true); } finally { setBusy(false); }
  }, [threadId, onLinked]);

  if (!s) return null;
  if (clientId && (done !== 'linked' || clientId !== s.client.id)) return null;
  const name = s.client.name || s.client.company || '';
  const src = { source_type: 'email_thread' as const, source_id: threadId, client_id: s.client.id };

  if (done) {
    return (
      <SuggestBox data-testid="mail-link-suggest-done" role="status">
        <SuggestText>{t(done === 'linked' ? 'linkSuggest.linked' : 'linkSuggest.dismissed', { name }) as string}</SuggestText>
        <SuggestActions>
          <SuggestLink type="button" disabled={busy} data-testid="mail-link-suggest-undo"
            onClick={() => void run(() => (done === 'linked' ? setThreadClient(businessId, threadId, null) : setDismissed(businessId, src, false)), null, done === 'linked')}>
            {t('linkSuggest.undo') as string}
          </SuggestLink>
        </SuggestActions>
        {error && <SuggestError role="alert">{t('linkSuggest.failed') as string}</SuggestError>}
      </SuggestBox>
    );
  }

  return (
    <SuggestBox data-testid="mail-link-suggest">
      <SuggestText>{t('linkSuggest.ask', { name }) as string}</SuggestText>
      <SuggestMeta>{t(`linkSuggest.reason.${s.reason}`) as string} · {s.address}</SuggestMeta>
      <SuggestActions>
        <ActionButton size="sm" loading={busy} data-testid="mail-link-suggest-yes"
          onClick={() => void run(() => setThreadClient(businessId, threadId, s.client.id), 'linked', true)}>
          {t('linkSuggest.yes') as string}
        </ActionButton>
        <ActionButton tone="secondary" size="sm" disabled={busy} data-testid="mail-link-suggest-no"
          onClick={() => void run(() => setDismissed(businessId, src, true), 'dismissed', false)}>
          {t('linkSuggest.no') as string}
        </ActionButton>
      </SuggestActions>
      {s.can_add_contact && (
        <SuggestLink type="button" disabled={busy} data-testid="mail-link-suggest-all" onClick={() => setAsk(true)}>
          {t('linkSuggest.all') as string}
        </SuggestLink>
      )}
      {error && <SuggestError role="alert">{t('linkSuggest.failed') as string}</SuggestError>}
      <ConfirmDialog isOpen={ask} onClose={() => setAsk(false)}
        title={t('linkSuggest.allTitle') as string}
        message={t('linkSuggest.allMessage', { address: s.address, name }) as string}
        confirmText={t('linkSuggest.yes') as string}
        onConfirm={() => { setAsk(false); void run(() => addAddressToClient(businessId, s.client.id, s.address, s.from_name), null, true); }} />
    </SuggestBox>
  );
}
