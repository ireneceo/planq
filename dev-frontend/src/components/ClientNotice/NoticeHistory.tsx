// 보낸 기록 — 안내마다 몇 명에게 나갔나, 받는 사람별 상태, 다시 보내기.
//   ★ «확인 못 함» 은 이미 나갔을 수도 있다 — 한꺼번에 다시 보내지 않고 한 명씩 고른다.
import { useCallback, useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import ActionButton from '../Common/ActionButton';
import ConfirmDialog from '../Common/ConfirmDialog';
import { Err } from '../Common/RecipientPicker';
import { useTimeFormat } from '../../hooks/useTimeFormat';
import { useNoticeError } from './noticeText';
import { fetchNotice, fetchNotices, resendNotice, type NoticeDetail, type NoticeSummary } from '../../services/clientNotice';

type Target = NoticeDetail['recipients'];

const NoticeHistory: React.FC<{ businessId: number; openId: number | null }> = ({ businessId, openId }) => {
  const { t } = useTranslation('clientNotice');
  const { formatDateTime } = useTimeFormat();
  const errorText = useNoticeError();
  const [items, setItems] = useState<NoticeSummary[] | null>(null);
  const [openedId, setOpenedId] = useState<number | null>(openId);
  const [detail, setDetail] = useState<NoticeDetail | null>(null);
  const [target, setTarget] = useState<{ rows: Target; one: boolean } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [list, d] = await Promise.all([fetchNotices(businessId), openedId ? fetchNotice(businessId, openedId) : Promise.resolve(null)]);
      setItems(list); setDetail(d);
    } catch (e) { setErr(errorText(e)); }
  }, [businessId, openedId, errorText]);
  useEffect(() => { void load(); }, [load]);
  // 보내는 중인 것이 있을 때만 3초마다 다시 읽는다
  const running = !!items?.some((x) => x.status === 'sending');
  useEffect(() => {
    if (!running) return undefined;
    const id = window.setInterval(() => { if (!document.hidden) void load(); }, 3000);
    return () => window.clearInterval(id);
  }, [running, load]);

  const doResend = async () => {
    const tg = target; setTarget(null);
    if (!tg || !openedId || busy) return;
    setBusy(true); setErr(null);
    try { await resendNotice(businessId, openedId, tg.rows.map((r) => r.id)); await load(); } catch (e) { setErr(errorText(e)); } finally { setBusy(false); }
  };
  const progress = (x: NoticeSummary) => {
    const c = x.counts;
    if (x.status === 'sending') return t('history.sending', { sent: c.sent, total: c.total });
    const extra = (['failed', 'unknown', 'skipped'] as const).filter((k) => c[k]).map((k) => t(`history.count.${k}`, { n: c[k] }));
    return [t('history.sentN', { sent: c.sent, total: c.total }), ...extra].join(' · ');
  };
  const failed = detail?.recipients.filter((r) => r.status === 'failed' && r.can_resend) || [];

  return (
    <Wrap data-testid="notice-history">
      {err && <Err role="alert">{err}</Err>}
      {running && <Hint role="status">{t('history.closeOk')}</Hint>}
      {items && !items.length && <Hint>{t('history.empty')}</Hint>}
      {items?.map((x) => (
        <Item key={x.id}>
          <Row type="button" aria-expanded={openedId === x.id} data-testid={`notice-row-${x.id}`} onClick={() => { setDetail(null); setOpenedId(openedId === x.id ? null : x.id); }}>
            <b>{x.subject}</b>
            <span>{formatDateTime(x.created_at)}{x.created_by_name ? ` · ${x.created_by_name}` : ''}</span>
            <em data-warn={(x.counts.failed || x.counts.unknown || x.status === 'stopped') ? true : undefined} data-testid={`notice-progress-${x.id}`}>{progress(x)}</em>
          </Row>
          {openedId === x.id && detail && (
            <Detail>
              {x.status === 'stopped' && <Err>{t([`history.stop.${x.stop_reason}`, 'history.stop.default'])}</Err>}
              <Body>{detail.body}</Body>
              {failed.length > 0 && <ActionButton tone="secondary" size="sm" loading={busy} onClick={() => setTarget({ rows: failed, one: false })} data-testid="notice-resend-failed">{t('history.resendFailed', { n: failed.length })}</ActionButton>}
              <People>
                {detail.recipients.map((r) => (
                  <li key={r.id}>
                    <span className="who">{r.display_name ? <><b>{r.display_name}</b> · </> : null}{r.email}</span>
                    <span className="st" data-warn={['failed', 'unknown'].includes(r.status) || undefined}>
                      {t(`history.status.${r.status}`)}{r.reason ? <> — {t([`history.reason.${r.reason}`, 'history.reason.default'])}</> : null}
                    </span>
                    {r.status === 'unknown' && r.can_resend && <ActionButton tone="secondary" size="xs" disabled={busy} onClick={() => setTarget({ rows: [r], one: true })}>{t('history.resendOne')}</ActionButton>}
                  </li>
                ))}
              </People>
            </Detail>
          )}
        </Item>
      ))}
      <ConfirmDialog isOpen={!!target} onClose={() => setTarget(null)} onConfirm={() => void doResend()} title={t('history.resendTitle') as string}
        confirmText={t('history.resendOne') as string}
        message={`${t(target?.one ? 'history.resendUnknownMsg' : 'history.resendMsg', { n: target?.rows.length || 0 })}\n${(target?.rows || []).map((r) => r.email).join('\n')}`} />
    </Wrap>
  );
};

export default NoticeHistory;

const Wrap = styled.div`display: flex; flex-direction: column; gap: 8px;`;
const Hint = styled.div`font-size: 0.8125rem; color: #64748B;`;
const Item = styled.div`border: 1px solid #E2E8F0; border-radius: 10px; overflow: hidden; flex-shrink: 0;`;
const Row = styled.button`
  width: 100%; display: flex; flex-direction: column; gap: 2px; padding: 10px 12px; text-align: left; background: #fff; border: 0; cursor: pointer; font-size: 0.8125rem; color: #64748B;
  b { font-size: 0.875rem; color: #0F172A; word-break: break-word; } em { font-style: normal; color: #0F766E; } em[data-warn] { color: #B45309; }
  &:hover { background: #F8FAFC; } &:focus-visible { outline: 2px solid #14B8A6; outline-offset: -2px; }
`;
const Detail = styled.div`display: flex; flex-direction: column; gap: 10px; align-items: flex-start; padding: 12px; border-top: 1px solid #F1F5F9;`;
const Body = styled.div`width: 100%; max-height: 180px; overflow: auto; white-space: pre-wrap; word-break: break-word; font-size: 0.8125rem; line-height: 1.6; color: #334155;`;
const People = styled.ul`
  width: 100%; margin: 0; padding: 0; list-style: none;
  li { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; padding: 8px 0; border-top: 1px solid #F1F5F9; font-size: 0.8125rem; }
  .who { flex: 1 1 220px; min-width: 0; word-break: break-all; color: #0F172A; } .st { color: #64748B; } .st[data-warn] { color: #B45309; }
`;
