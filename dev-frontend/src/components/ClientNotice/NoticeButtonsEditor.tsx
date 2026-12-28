// 안내 메일의 버튼(최대 2개) — 문서 / 프로젝트 / 직접 적은 주소.
//   ★ 공유 링크가 없는 문서는 대신 만들지 않고 그 자리에서 묻는다 — 링크를 가진 사람은 누구나 보게 되기 때문이다(설계 §4).
import { useEffect, useMemo, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import ActionButton from '../Common/ActionButton';
import PlanQSelect, { type PlanQSelectOption } from '../Common/PlanQSelect';
import { Label, SearchInput, Err } from '../Common/RecipientPicker';
import { fetchPosts, sharePost, type PostRow } from '../../services/posts';
import type { NoticeButton, NoticeButtonKind } from '../../services/clientNotice';

interface Props {
  businessId: number;
  buttons: NoticeButton[];
  projects: { id: number; name: string }[];
  suggestedLabel: string;
  onChange: (next: NoticeButton[]) => void;
}
const KINDS: NoticeButtonKind[] = ['post', 'project', 'url'];

const NoticeButtonsEditor: React.FC<Props> = ({ businessId, buttons, projects, suggestedLabel, onChange }) => {
  const { t } = useTranslation('clientNotice');
  const [posts, setPosts] = useState<PostRow[] | null>(null);
  const [postsErr, setPostsErr] = useState(false);
  const [ask, setAsk] = useState<{ index: number; post: PostRow } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const needPosts = buttons.some((b) => b.kind === 'post');
  useEffect(() => {
    if (!needPosts || posts) return;
    fetchPosts(businessId).then((r) => setPosts(r.filter((p) => p.status === 'published'))).catch(() => setPostsErr(true));
  }, [needPosts, posts, businessId]);

  const patch = (i: number, p: Partial<NoticeButton>) => onChange(buttons.map((b, k) => (k === i ? { ...b, ...p } : b)));
  const add = (kind: NoticeButtonKind) => onChange([...buttons, { kind, label: suggestedLabel || (t(`button.defaultLabel.${kind}`) as string) }]);
  const remove = (i: number) => { setAsk(null); onChange(buttons.filter((_, k) => k !== i)); };

  const postOpts = useMemo(() => (posts || []).map((p) => {
    const blocked = !!p.security_level && p.security_level !== 'general';
    return { value: String(p.id), label: `${p.title}${blocked ? ` · ${t('button.postSecurity')}` : p.share_token ? '' : ` · ${t('button.postNoLink')}`}`, isDisabled: blocked };
  }), [posts, t]);
  const projOpts = useMemo(() => projects.map((p) => ({ value: String(p.id), label: p.name })), [projects]);
  const pickPost = (i: number, id: number) => {
    const post = posts?.find((p) => p.id === id); if (!post) return;
    setErr(null);
    if (post.share_token) { setAsk(null); patch(i, { ref_id: id }); } else setAsk({ index: i, post });
  };
  const makeLink = async () => {
    if (!ask || busy) return;
    setBusy(true); setErr(null);
    try {
      const r = await sharePost(ask.post.id);
      setPosts((prev) => (prev || []).map((p) => (p.id === ask.post.id ? { ...p, share_token: r.share_token } : p)));
      patch(ask.index, { ref_id: ask.post.id }); setAsk(null);
    } catch { setErr(t('button.linkFailed') as string); } finally { setBusy(false); }
  };

  return (
    <Box data-testid="notice-buttons">
      <Label>{t('button.title')}</Label>
      {buttons.map((b, i) => (
        <Card key={i} data-testid={`notice-button-${i}`}>
          <Head><b>{t(`button.kind.${b.kind}`)}</b><ActionButton tone="secondary" size="xs" onClick={() => remove(i)}>{t('button.remove')}</ActionButton></Head>
          {b.kind === 'post' && (
            <>
              {postsErr && <Err role="alert">{t('button.postsFailed')}</Err>}
              <PlanQSelect size="sm" isSearchable options={postOpts} isLoading={!posts && !postsErr} placeholder={t('button.pickPost') as string}
                value={postOpts.find((o) => o.value === String(b.ref_id)) || null}
                onChange={(o) => { const v = (o as PlanQSelectOption | null)?.value; if (v) pickPost(i, Number(v)); }} />
              {ask?.index === i && (
                <Ask role="alert">
                  <span>{t('button.askLink', { title: ask.post.title })}</span>
                  <div>
                    <ActionButton tone="primary" size="xs" loading={busy} onClick={makeLink}>{t('button.makeLink')}</ActionButton>
                    <ActionButton tone="secondary" size="xs" onClick={() => setAsk(null)}>{t('cancel')}</ActionButton>
                  </div>
                </Ask>
              )}
            </>
          )}
          {b.kind === 'project' && (
            <>
              <PlanQSelect size="sm" isSearchable options={projOpts} placeholder={t('button.pickProject') as string}
                value={projOpts.find((o) => o.value === String(b.ref_id)) || null}
                onChange={(o) => { const v = (o as PlanQSelectOption | null)?.value; if (v) patch(i, { ref_id: Number(v) }); }} />
              <Hint>{t('button.projectHint')}</Hint>
            </>
          )}
          {/* draft-exempt: 창 전체 초안(NoticeCompose useLocalDraft)에 같이 남는다 */}
          {b.kind === 'url' && <SearchInput type="url" inputMode="url" value={b.url || ''} maxLength={500} placeholder="https://" aria-label={t('button.url') as string} onChange={(e) => patch(i, { url: e.target.value })} />}
          <SearchInput value={b.label} maxLength={30} placeholder={t('button.label') as string} aria-label={t('button.label') as string} onChange={(e) => patch(i, { label: e.target.value })} />
        </Card>
      ))}
      {err && <Err role="alert">{err}</Err>}
      {buttons.length < 2 && (
        <Adds>{KINDS.map((k) => <ActionButton key={k} tone="secondary" size="sm" data-testid={`notice-add-${k}`} onClick={() => add(k)}>+ {t(`button.kind.${k}`)}</ActionButton>)}</Adds>
      )}
    </Box>
  );
};

export default NoticeButtonsEditor;

const Box = styled.div`display: flex; flex-direction: column; gap: 8px;`;
const Card = styled.div`display: flex; flex-direction: column; gap: 8px; padding: 12px; border: 1px solid #E2E8F0; border-radius: 10px;`;
const Head = styled.div`display: flex; align-items: center; justify-content: space-between; font-size: 0.8125rem; color: #334155;`;
const Adds = styled.div`display: flex; flex-wrap: wrap; gap: 8px;`;
const Hint = styled.div`font-size: 0.75rem; color: #64748B; line-height: 1.5;`;
const Ask = styled.div`
  display: flex; flex-direction: column; gap: 8px; padding: 10px 12px; border-radius: 8px; background: #FFFBEB; color: #92400E; font-size: 0.8125rem; line-height: 1.5;
  div { display: flex; gap: 8px; flex-wrap: wrap; }
`;
