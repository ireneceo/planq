// «자동 운영» ⑤ SNS — 스레드 장면 글 8편(Irene 최종본). 나감 k/8 · 다음 · 막힌 까닭 한 줄 · 8줄.
//   글은 원문 파일(dev-backend/config/scenePosts.json)에서만 바뀐다 — 여기서는 읽고, 빼고, 실패를 푼다. 설계 docs/marketing/scene/STAGE2_DESIGN.md.
import { useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import ActionButton from '../../../../components/Common/ActionButton';
import { PostStatusChip, PostFailActions } from '../SocialPostState';
import { ResultLine } from '../SocialPostExtras';
import { skipPost, unholdPost, kstLabel, type SceneRow, type SceneView } from './autoApi';
import { Section, SectionTitle, Line, Hint } from './autoParts';

const BLOCKED = new Set(['cadence_off', 'not_ready', 'send_failed', 'reply_failed', 'reply_pending', 'held', 'gate_unchecked', 'start_call_not_live',
  'start_call_unreachable', 'reply_denied', 'reply_scope_missing', 'reply_scope_unknown']);

export default function SceneBlock({ scene, onChanged, onError }: { scene: SceneView; onChanged: () => void; onError: (code: string) => void }) {
  const { t, i18n } = useTranslation('admin');
  const lang = i18n.language;
  const [open, setOpen] = useState<Record<number, boolean>>({});
  const [busy, setBusy] = useState<number | null>(null);
  const act = async (id: number, fn: (id: number) => Promise<unknown>) => {
    setBusy(id);
    try { await fn(id); onChanged(); } catch (e) { onError((e as Error).message); } finally { setBusy(null); }
  };
  const { blocked, next } = scene;
  const holdText = (h: string) => t(`auto.holdReason.${h.split(':')[0]}`, { defaultValue: h }) as string;

  const right = (r: SceneRow) => {
    if (r.status === 'sent') return r.sent_at ? kstLabel(r.sent_at, lang) : '';
    if (r.planned_at) return kstLabel(r.planned_at, lang);
    return '';
  };

  return (
    <Section data-testid="auto-scene">
      <SectionTitle>{t('auto.scene.title')}</SectionTitle>
      <Line data-testid="auto-scene-summary">
        <b>{t('auto.scene.sent', { n: scene.sent, total: scene.total })}</b>
        {next && !blocked && next.at && <span>{t('auto.scene.next', { n: next.n, at: kstLabel(next.at, lang) })}</span>}
        {!next && <span>{t('auto.scene.finished')}</span>}
      </Line>
      {blocked && (
        <Blocked role="status" data-testid="auto-scene-blocked">
          {BLOCKED.has(blocked.code) ? t(`auto.scene.blocked.${blocked.code}`, { n: blocked.n }) : t('auto.scene.blocked.unknown', { code: blocked.code })}
        </Blocked>
      )}
      {scene.rows.map((r) => {
        const id = r.id;
        const canSkip = id != null && !r.hold && (r.status === 'draft' || r.status === 'approved');
        return (
          <Item key={r.n} data-testid={`auto-scene-${r.n}`}>
            <ItemHead>
              <Num>{r.n}</Num>
              <First>{r.body.split('\n')[0]}</First>
              <Side>
                {right(r) && <When>{right(r)}</When>}
                {r.hold ? <Tag>{holdText(r.hold)}</Tag> : r.status === 'draft' || r.status === 'approved' ? <Tag>{t('auto.scene.waiting')}</Tag> : <PostStatusChip post={{ status: r.status }} />}
                <ActionButton tone="secondary" size="xs" data-testid={`auto-scene-open-${r.n}`} aria-expanded={!!open[r.n]}
                  onClick={() => setOpen((o) => ({ ...o, [r.n]: !o[r.n] }))}>{open[r.n] ? t('auto.sns.hide') : t('auto.sns.show')}</ActionButton>
                {canSkip && (
                  <ActionButton tone="secondary" size="xs" data-testid={`auto-scene-skip-${r.n}`} loading={busy === id} disabled={busy != null}
                    onClick={() => { void act(id, skipPost); }}>{t('auto.sns.skip')}</ActionButton>
                )}
                {id != null && r.hold && r.status !== 'canceled' && (
                  <ActionButton tone="secondary" size="xs" data-testid={`auto-scene-unhold-${r.n}`} loading={busy === id} disabled={busy != null}
                    onClick={() => { void act(id, unholdPost); }}>{t('auto.sns.unhold')}</ActionButton>
                )}
              </Side>
            </ItemHead>
            {open[r.n] && (
              <Full>
                <pre>{r.body}</pre>
                <Hint>{t('auto.sns.firstComment')}: {r.first_comment}</Hint>
                {r.external_url && <Hint><a href={r.external_url} target="_blank" rel="noopener noreferrer">{t('social.openPosted')}</a></Hint>}
              </Full>
            )}
            {id != null && r.status === 'failed' && (
              <>
                <Hint>{t('social.state.reason', { code: r.error_message || '' })}</Hint>
                <PostFailActions post={{ id, provider: 'threads', status: r.status, error_message: r.error_message }} onChanged={onChanged} onError={onError} />
              </>
            )}
            {id != null && r.status === 'sent' && (
              <ResultLine post={{ id, provider: 'threads', status: r.status, kind: 'text', media: [], sent_media_count: null, reply_state: r.reply_state, reply_error: r.reply_error, first_comment: r.first_comment, link_url: r.first_comment }}
                onChanged={onChanged} onError={onError} />
            )}
          </Item>
        );
      })}
      <Hint>{t('auto.scene.fileOnly')}</Hint>
    </Section>
  );
}

const Blocked = styled.p`margin: 0; padding: 8px 10px; border-radius: 8px; background: #FFFBEB; color: #92400E; font-size: 0.8125rem; line-height: 1.5;`;
const Item = styled.div`border-top: 1px solid #F1F5F9; padding-top: 8px; display: flex; flex-direction: column; gap: 6px; min-width: 0;`;
const ItemHead = styled.div`display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 0.8125rem; color: #334155; min-width: 0;`;
const Num = styled.b`flex: 0 0 16px; color: #0F766E;`;
const First = styled.span`flex: 1 1 220px; min-width: 0; overflow-wrap: anywhere;`;
const Side = styled.div`margin-left: auto; display: flex; align-items: center; justify-content: flex-end; gap: 6px; flex-wrap: wrap;`;
const When = styled.span`font-size: 0.75rem; color: #475569; white-space: nowrap;`;
const Tag = styled.span`padding: 1px 8px; border-radius: 999px; font-size: 0.75rem; background: #F1F5F9; color: #475569; white-space: nowrap;`;
const Full = styled.div`
  background: #F8FAFC; border-radius: 8px; padding: 10px 12px; display: flex; flex-direction: column; gap: 6px; overflow-wrap: anywhere;
  pre { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; font: inherit; font-size: 0.8125rem; color: #0F172A; line-height: 1.6; }
`;
