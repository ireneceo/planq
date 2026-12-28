// 안내 메일 «더 받지 않기» — /notice/stop/:token (로그인 불필요). 설계 docs/CLIENT_NOTICE_MAIL_DESIGN.md §5
//   ★ 화면을 여는 것만으로는 아무것도 바뀌지 않는다 — 단추를 눌러야 멈춘다(메일 보안 장치가 링크를 미리 열어 본다).
import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import PublicPageShell, { PublicCenter, PublicBtn } from '../../components/Layout/PublicPageShell';

interface View { workspace_name: string; email_masked: string; stopped: boolean }

const NoticeStopPage = () => {
  const { t, ready } = useTranslation('clientNotice');
  const { token } = useParams<{ token: string }>();
  const [view, setView] = useState<View | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'notfound' | 'error'>('loading');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const url = `/api/notice-optout/${encodeURIComponent(token || '')}`;

  const load = useCallback(async () => {
    try {
      const r = await fetch(url, { credentials: 'omit' });
      if (r.status === 404) { setState('notfound'); return; }
      const j = await r.json();
      if (!r.ok || !j.success) { setState('error'); return; }
      setView(j.data); setState('ready');
    } catch { setState('error'); }
  }, [url]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const m = document.createElement('meta');
    m.name = 'robots'; m.content = 'noindex, nofollow';
    document.head.appendChild(m);
    return () => { m.remove(); };
  }, []);

  const act = async (action: 'stop' | 'resume') => {
    if (busy) return;
    setBusy(true); setFailed(false);
    try {
      const r = await fetch(url, { method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }) });
      const j = await r.json();
      if (r.ok && j.success) setView(j.data); else setFailed(true);
    } catch { setFailed(true); } finally { setBusy(false); }
  };

  return (
    <PublicPageShell layout="card" width="sm" center brand={false} print={false}>
      {/* 문구 묶음을 받기 전에는 비워 둔다 — «stop.title» 같은 이름이 보이지 않게 */}
      <PublicCenter data-testid={`notice-stop-${ready ? state : 'loading'}`} aria-busy={!ready || state === 'loading'}>
        {ready && <>
        {state === 'loading' && t('loading')}
        {state === 'notfound' && <><strong>{t('stop.notFound')}</strong><span>{t('stop.notFoundHint')}</span></>}
        {state === 'error' && <><strong>{t('stop.failed')}</strong><PublicBtn type="button" onClick={() => { setState('loading'); void load(); }}>{t('stop.retry')}</PublicBtn></>}
        {state === 'ready' && view && (
          <>
            <strong>{t(view.stopped ? 'stop.doneTitle' : 'stop.title', { ws: view.workspace_name })}</strong>
            <span>{t(view.stopped ? 'stop.doneHint' : 'stop.hint', { ws: view.workspace_name, email: view.email_masked })}</span>
            <PublicBtn type="button" $primary={!view.stopped} disabled={busy} data-testid={view.stopped ? 'notice-resume' : 'notice-stop'} onClick={() => void act(view.stopped ? 'resume' : 'stop')}>
              {t(view.stopped ? 'stop.resume' : 'stop.stop')}
            </PublicBtn>
            {failed && <span role="alert">{t('stop.failed')}</span>}
          </>
        )}
        </>}
      </PublicCenter>
    </PublicPageShell>
  );
};

export default NoticeStopPage;
