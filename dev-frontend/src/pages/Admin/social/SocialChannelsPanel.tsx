// SNS 발송 «채널» 칸 — 단계 2(계정 연결·자동 발송 준비됨·하루 몫) · 2026-12-13 채널 카드 안 언어 줄(한국어 / English — SNS_LANG_CAROUSEL §2.5).
//   서버: GET/PUT /api/admin/social/ready · DELETE /accounts/:id · GET /api/social-oauth/:provider/start?lang= · GET/POST /connect-pick/:token (rules/social.md).
//   자리 = 채널 × 언어: 줄마다 연결·준비됨·새 계정 모드. 그 채널이 받지 않는 언어 줄은 그리지 않는다(유튜브 English 는 잠금 이유 한 줄 — Irene 결정 1 = A).
//   «준비됨» 은 그 채널에 실제 1건이 나간 기록이 있어야 켤 수 있다(서버 409 not_proven) — 시험 1건은 승인된 게시물 카드의 [시험으로 지금 보내기].
import { useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import AutoSaveField from '../../../components/Common/AutoSaveField';
import ActionButton from '../../../components/Common/ActionButton';
import ConfirmDialog from '../../../components/Common/ConfirmDialog';
import StandardModal from '../../../components/Common/StandardModal';
import PlanQSelect, { type PlanQSelectOption } from '../../../components/Common/PlanQSelect';
import { Switch, SwitchKnob } from '../../../components/Common/switchShell';
import { formatDay } from '../../../utils/dateFormat';
import { apiFetch } from '../../../contexts/AuthContext';
import { SOCIAL_API, socialCall, jsonInit, readySlot, type BackfillPreview, type ConnectPick, type SocialAccount, type SocialChannel, type SocialLang, type SocialReady } from './socialApi';

const SLOT_LANGS: SocialLang[] = ['ko', 'en'];

interface Props {
  channels: SocialChannel[];
  accounts: SocialAccount[];
  ready: SocialReady | null;
  onChanged: () => void;
  onError: (code: string) => void;
}

export default function SocialChannelsPanel({ channels, accounts, ready, onChanged, onError }: Props) {
  const { t } = useTranslation('admin');
  const [params, setParams] = useSearchParams();
  const [openGuide, setOpenGuide] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [askOff, setAskOff] = useState<SocialAccount | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const readyRef = useRef<Record<string, boolean>>({});   // 키 = provider:lang
  // 계정 고르기(후보 2개 이상) — 주소 ?pick=<토큰> 로 돌아온다
  const [pick, setPick] = useState<(ConnectPick & { token: string }) | null>(null);
  const [pickErr, setPickErr] = useState<string | null>(null);
  const quotaRef = useRef<number>(1);
  // 나중에 연결된 채널 — 쌓인 발행 영상 게시물 [순서대로 내보내기] (SNS_AUTOPILOT §5): dry 로 센 뒤 확인 창 → 실제 승인
  const [backfill, setBackfill] = useState<BackfillPreview | null>(null);

  // OAuth 콜백에서 돌아왔다 — 한 번 알리고 주소에서 뗀다
  useEffect(() => {
    const p = params.get('provider');
    const ok = params.get('connected');
    const bad = params.get('connect_error');
    const pk = params.get('pick');
    const lang = params.get('lang');
    if (!p || (!ok && !bad && !pk)) return;
    const name = t(`social.provider.${p}`, { defaultValue: p }) as string;
    const langName = lang === 'en' || lang === 'ko' ? t(`social.lang.${lang}`) as string : '';
    if (pk) {
      socialCall<ConnectPick>(`${SOCIAL_API}/connect-pick/${encodeURIComponent(pk)}`)
        .then((r) => { setPick({ ...r, token: pk }); setPickErr(null); })
        .catch(() => setNotice({ ok: false, text: t('social.channels.pickExpired') as string }));
    } else {
      setNotice(ok ? { ok: true, text: (langName ? t('social.channels.connectedNoticeLang', { channel: name, lang: langName }) : t('social.channels.connectedNotice', { channel: name, n: Number(ok) || 1 })) as string }
        : { ok: false, text: t(`social.channels.connectErr.${bad}`, { channel: name, defaultValue: t('social.channels.connectErr.generic', { channel: name, code: bad }) }) as string });
    }
    const next = new URLSearchParams(params);
    ['provider', 'connected', 'connect_error', 'pick', 'lang'].forEach((k) => next.delete(k));
    next.set('tab', 'channels');
    setParams(next, { replace: true });
  }, [params, setParams, t]);

  const connect = async (provider: string, lang: SocialLang) => {
    setBusy(`connect-${provider}-${lang}`);
    try {
      const r = await socialCall<{ auth_url: string }>(`/api/social-oauth/${provider}/start?lang=${lang}`);
      window.location.assign(r.auth_url);   // 공급자 동의 화면 → 콜백 → /admin/social?tab=channels…
    } catch (e) { onError((e as Error).message); setBusy(null); }
  };

  const disconnect = async (acc: SocialAccount) => {
    setBusy(`off-${acc.id}`);
    try {
      const r = await apiFetch(`${SOCIAL_API}/accounts/${acc.id}`, { method: 'DELETE' });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.success) throw new Error(j?.message || `http_${r.status}`);
      onChanged();
    } catch (e) { onError((e as Error).message); } finally { setBusy(null); }
  };

  const putReady = async (body: Record<string, unknown>) => {
    await socialCall(`${SOCIAL_API}/ready`, jsonInit('PUT', body));   // 실패는 던진다 → ! 배지
    onChanged();
  };

  // 새 계정 모드(링크 안내·판매 문구 없는 정보형 글) — 계정마다. 최신값은 ref 로(ui-forms 규칙)
  const modeRef = useRef<Record<number, boolean>>({});
  const putMode = async (acc: SocialAccount) => {
    await socialCall(`${SOCIAL_API}/accounts/${acc.id}`, jsonInit('PUT', { new_account_mode: modeRef.current[acc.id] }));
    onChanged();
  };

  const askBackfill = async (provider: string) => {
    setBusy(`backfill-${provider}`);
    try {
      const r = await socialCall<BackfillPreview>(`${SOCIAL_API}/backfill?dry=1`, jsonInit('POST', { provider }));
      if (r.count > 0) setBackfill(r); else onChanged();
    } catch (e) { onError((e as Error).message); } finally { setBusy(null); }
  };
  const runBackfill = async (provider: string) => {
    setBusy(`backfill-${provider}`);
    try {
      const r = await socialCall<BackfillPreview>(`${SOCIAL_API}/backfill`, jsonInit('POST', { provider }));
      const held = (r.results || []).filter((x) => !x.ok).length;
      setNotice({ ok: held === 0, text: `${t('social.channels.backfillDone', { channel: t(`social.provider.${provider}`), n: r.approved || 0 })}${held ? ` ${t('social.channels.backfillHeld', { held })}` : ''}` });
      onChanged();
    } catch (e) { onError((e as Error).message); } finally { setBusy(null); }
  };
  const dayLabel = (d: string) => formatDay(d, { weekday: true });

  // 고르기 — 하나를 골라 그 자리에 연결(1회 소비 · 실패 코드는 자리 규칙 문구로)
  const choose = async (externalId: string) => {
    if (!pick) return;
    setBusy(`pick-${externalId}`);
    try {
      await socialCall(`${SOCIAL_API}/connect-pick/${encodeURIComponent(pick.token)}`, jsonInit('POST', { external_id: externalId }));
      const name = t(`social.provider.${pick.provider}`) as string;
      setNotice({ ok: true, text: t('social.channels.connectedNoticeLang', { channel: name, lang: t(`social.lang.${pick.lang}`) }) as string });
      setPick(null);
      onChanged();
    } catch (e) {
      const code = (e as Error).message;
      const name = t(`social.provider.${pick.provider}`) as string;
      setPickErr(code === 'not_found' ? t('social.channels.pickExpired') as string
        : t(`social.channels.connectErr.${code}`, { channel: name, defaultValue: t('social.channels.connectErr.generic', { channel: name, code }) }) as string);
    } finally { setBusy(null); }
  };

  const quotaOptions: PlanQSelectOption[] = [1, 2, 3, 4, 5].map((n) => ({ value: n, label: t('social.channels.quotaN', { n }) as string }));

  return (
    <Wrap>
      {notice && <Notice $ok={notice.ok} role="status">{notice.text}</Notice>}
      {ready && !ready.publish_enabled && <Off>{t('social.channels.publishOff')}</Off>}
      {ready && (
        <QuotaRow>
          <QuotaLabel htmlFor="social-daily-quota">{t('social.channels.quota')}</QuotaLabel>
          <QuotaSel>
            <AutoSaveField type="select" onSave={() => putReady({ daily_quota: quotaRef.current })}>
              <PlanQSelect inputId="social-daily-quota" size="sm" isSearchable={false} options={quotaOptions}
                value={quotaOptions.find((o) => o.value === ready.daily_quota) || quotaOptions[0]}
                onChange={(o) => { quotaRef.current = Number((o as PlanQSelectOption | null)?.value) || 1; }} />
            </AutoSaveField>
          </QuotaSel>
          <QuotaHint>{t('social.channels.quotaHint')}</QuotaHint>
        </QuotaRow>
      )}
      <Grid>
        {channels.map((ch) => {
          const semi = ch.mode === 'semi';
          const active = accounts.filter((a) => a.provider === ch.provider && a.status === 'active');
          const pv = readySlot(ready, ch.provider, 'ko');
          const langs = ch.langs && ch.langs.length ? ch.langs : (['ko'] as SocialLang[]);
          return (
            <Card key={ch.provider} data-testid={`social-channel-${ch.provider}`}>
              <Head>
                <Name>{t(`social.provider.${ch.provider}`)}</Name>
                <State $ok={semi || active.length > 0} $warn={false}>
                  {semi ? t('social.mode.semi') : active.length ? t('social.channels.connected') : t('social.channels.notConnected')}
                </State>
              </Head>
              {semi ? <Desc>{t('social.channels.semiReady')}</Desc> : (
                <>
                  {pv && !pv.app_configured && <Desc>{t('social.channels.noApp')}</Desc>}
                  {ch.video_only && <Sub data-testid={`social-videoonly-${ch.provider}`}>{t('social.channels.videoOnly', { n: ch.daily_quota || 6 })}</Sub>}
                  {SLOT_LANGS.map((lang) => {
                    if (!langs.includes(lang)) {
                      // 유튜브 English — 잠금 이유 한 줄(Irene 결정 1 = A). 다른 채널의 받지 않는 언어 줄은 그리지 않는다.
                      return ch.provider === 'youtube' && lang === 'en' ? (
                        <Slot key={lang} data-testid={`social-slot-${ch.provider}-${lang}`}>
                          <SlotHead><SlotLang>{t('social.channels.slotEn')}</SlotLang></SlotHead>
                          <Sub data-testid={`social-slot-${ch.provider}-${lang}-locked`}>{t('social.channels.slotYoutubeEnLocked')}</Sub>
                        </Slot>
                      ) : null;
                    }
                    const acc = accounts.find((a) => a.provider === ch.provider && (a.lang || 'ko') === lang && a.status === 'active');
                    const stale = !acc && accounts.find((a) => a.provider === ch.provider && (a.lang || 'ko') === lang && (a.status === 'expired' || a.status === 'error'));
                    const sv = readySlot(ready, ch.provider, lang);
                    const on = !!sv?.ready;
                    const canToggle = on || !!sv?.can_enable;
                    const key = `${ch.provider}:${lang}`;
                    return (
                      <Slot key={lang} data-testid={`social-slot-${ch.provider}-${lang}`}>
                        <SlotHead>
                          <SlotLang>{t(lang === 'ko' ? 'social.channels.slotKo' : 'social.channels.slotEn')}</SlotLang>
                          <State $ok={!!acc} $warn={!!stale}>
                            {acc ? t('social.channels.connected') : stale ? t('social.channels.expired') : t('social.channels.slotNotConnected')}
                          </State>
                        </SlotHead>
                        <Desc>
                          {acc ? acc.display_name : stale ? t('social.channels.reconnectNeeded') : t('social.channels.connectHint')}
                          {acc?.token_expires_at && !acc.auto_refresh && <Sub>{t('social.channels.expires', { date: formatDay(acc.token_expires_at) })}</Sub>}
                        </Desc>
                        {lang === 'ko' && acc && (ch.backlog || 0) > 0 && (
                          <Backlog data-testid={`social-backlog-${ch.provider}`}>
                            <span>{t('social.channels.backlog', { n: ch.backlog })}</span>
                            <ActionButton tone="primary" size="sm" data-testid={`social-backfill-${ch.provider}`}
                              loading={busy === `backfill-${ch.provider}`} disabled={!!busy}
                              onClick={() => { void askBackfill(ch.provider); }}>{t('social.channels.backfill')}</ActionButton>
                          </Backlog>
                        )}
                        <Actions>
                          <ActionButton tone={acc ? 'secondary' : 'primary'} size="sm" data-testid={`social-connect-${ch.provider}-${lang}`}
                            loading={busy === `connect-${ch.provider}-${lang}`} disabled={!!busy || !sv?.app_configured}
                            onClick={() => { void connect(ch.provider, lang); }}>
                            {acc || stale ? t('social.channels.reconnect') : t('social.channels.connect')}
                          </ActionButton>
                          {acc && (
                            <ActionButton tone="secondary" size="sm" disabled={!!busy} onClick={() => setAskOff(acc)}>{t('social.channels.disconnect')}</ActionButton>
                          )}
                        </Actions>
                        <ReadyRow>
                          <AutoSaveField type="toggle" onSave={() => putReady({ provider: ch.provider, lang, ready: readyRef.current[key] })}>
                            <Switch type="button" role="switch" aria-checked={on} $on={on} disabled={!canToggle}
                              aria-label={`${t('social.channels.ready')} — ${t(`social.lang.${lang}`)}`} data-testid={`social-ready-${ch.provider}-${lang}`}
                              onClick={() => { readyRef.current[key] = !on; }}>
                              <SwitchKnob $on={on} />
                            </Switch>
                          </AutoSaveField>
                          <ReadyText>
                            <b>{t('social.channels.ready')}</b>
                            <span>{on ? t('social.channels.readyOn') : canToggle ? t('social.channels.readyCan') : t('social.channels.readyNotProven')}</span>
                          </ReadyText>
                        </ReadyRow>
                        {acc && (
                          <ReadyRow>
                            <AutoSaveField type="toggle" onSave={() => putMode(acc)}>
                              <Switch type="button" role="switch" aria-checked={acc.new_account_mode !== false} $on={acc.new_account_mode !== false}
                                aria-label={`${t('social.channels.newMode')} — ${t(`social.lang.${lang}`)}`} data-testid={`social-newmode-${ch.provider}-${lang}`}
                                onClick={() => { modeRef.current[acc.id] = acc.new_account_mode === false; }}>
                                <SwitchKnob $on={acc.new_account_mode !== false} />
                              </Switch>
                            </AutoSaveField>
                            <ReadyText>
                              <b>{t('social.channels.newMode')}</b>
                              <span>{acc.new_account_mode !== false ? t('social.channels.newModeOn') : t('social.channels.newModeOff')}</span>
                            </ReadyText>
                          </ReadyRow>
                        )}
                      </Slot>
                    );
                  })}
                  {pv?.redirect_uri && <Sub>{t('social.channels.redirect')} <code>{pv.redirect_uri}</code></Sub>}
                </>
              )}
              <GuideToggle type="button" aria-expanded={openGuide === ch.provider}
                onClick={() => setOpenGuide(openGuide === ch.provider ? null : ch.provider)}>
                {t('social.channels.howTo')} {openGuide === ch.provider ? '▴' : '▾'}
              </GuideToggle>
              {openGuide === ch.provider && <Guide>{t(`social.channels.guide.${ch.provider}`)}</Guide>}
            </Card>
          );
        })}
      </Grid>
      <ConfirmDialog isOpen={!!askOff} onClose={() => setAskOff(null)}
        onConfirm={() => { const a = askOff; setAskOff(null); if (a) void disconnect(a); }}
        title={t('social.channels.disconnectTitle')}
        message={t('social.channels.disconnectMsg', { channel: askOff ? `${t(`social.provider.${askOff.provider}`)} ${t(`social.lang.${askOff.lang || 'ko'}`)}` : '', name: askOff?.display_name || '' })}
        confirmText={t('social.channels.disconnect') as string} variant="danger" />
      <ConfirmDialog isOpen={!!backfill} onClose={() => setBackfill(null)}
        onConfirm={() => { const b = backfill; setBackfill(null); if (b) void runBackfill(b.provider); }}
        title={t('social.channels.backfillTitle', { channel: backfill ? t(`social.provider.${backfill.provider}`) : '' })}
        message={backfill ? `${t('social.channels.backfillMsg', {
          name: backfill.account.display_name || '', n: backfill.count, quota: backfill.daily_quota, last: dayLabel(backfill.last_date),
        })}${backfill.ready ? '' : `\n\n${t('social.channels.backfillNotReady')}`}` : ''}
        confirmText={t('social.channels.backfillOk', { n: backfill?.count || 0 }) as string} variant="warning" />
      <StandardModal open={!!pick} onClose={() => { setPick(null); setPickErr(null); }} size="sm"
        title={pick ? t('social.channels.pickTitle', { channel: t(`social.provider.${pick.provider}`), lang: t(`social.lang.${pick.lang}`) }) as string : ''}>
        <PickHint>{t('social.channels.pickHint')}</PickHint>
        {pickErr && <Notice $ok={false} role="alert">{pickErr}</Notice>}
        {pick && !pick.candidates.length && <PickHint>{t('social.channels.pickEmpty')}</PickHint>}
        <PickList data-testid="social-pick-list">
          {(pick?.candidates || []).map((c) => (
            <PickRow key={c.external_id} data-testid={`social-pick-${c.external_id}`}>
              <PickName>{c.display_name || c.external_id}</PickName>
              <ActionButton tone="primary" size="sm" loading={busy === `pick-${c.external_id}`} disabled={!!busy}
                onClick={() => { void choose(c.external_id); }}>{t('social.channels.pickConnect')}</ActionButton>
            </PickRow>
          ))}
        </PickList>
      </StandardModal>
    </Wrap>
  );
}

const Wrap = styled.div`display: flex; flex-direction: column; gap: 12px;`;
const Notice = styled.div<{ $ok: boolean }>`
  padding: 10px 12px; border-radius: 8px; font-size: 0.8125rem;
  background: ${(p) => (p.$ok ? '#F0FDFA' : '#FFF1F2')}; color: ${(p) => (p.$ok ? '#0F766E' : '#BE123C')};
`;
const Off = styled.div`padding: 10px 12px; border-radius: 8px; background: #FFFBEB; color: #92400E; font-size: 0.8125rem; line-height: 1.5;`;
const QuotaRow = styled.div`display: flex; align-items: center; gap: 8px; flex-wrap: wrap;`;
const QuotaLabel = styled.label`font-size: 0.8125rem; color: #334155; font-weight: 600;`;
const QuotaSel = styled.div`width: 140px;`;
const QuotaHint = styled.span`font-size: 0.75rem; color: #64748B;`;
const Grid = styled.div`display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 12px;`;
const Card = styled.section`border: 1px solid #E2E8F0; border-radius: 12px; padding: 14px; background: #fff; display: flex; flex-direction: column; gap: 8px; min-width: 0;`;
const Head = styled.div`display: flex; align-items: center; justify-content: space-between; gap: 8px;`;
const Name = styled.h3`margin: 0; font-size: 0.9375rem; font-weight: 700; color: #0F172A;`;
const State = styled.span<{ $ok: boolean; $warn: boolean }>`
  padding: 2px 8px; border-radius: 999px; font-size: 0.75rem; font-weight: 600;
  background: ${(p) => (p.$ok ? '#F0FDFA' : p.$warn ? '#FFF1F2' : '#F1F5F9')}; color: ${(p) => (p.$ok ? '#0F766E' : p.$warn ? '#BE123C' : '#64748B')};
`;
const Desc = styled.div`font-size: 0.8125rem; color: #475569; display: flex; flex-direction: column; gap: 2px; overflow-wrap: anywhere;`;
const Sub = styled.span`font-size: 0.75rem; color: #64748B; overflow-wrap: anywhere; code { font-size: 0.6875rem; }`;
const Actions = styled.div`display: flex; gap: 8px; flex-wrap: wrap;`;
const ReadyRow = styled.div`display: flex; align-items: flex-start; gap: 10px; padding-top: 4px;`;
const ReadyText = styled.div`display: flex; flex-direction: column; gap: 2px; font-size: 0.8125rem; color: #334155; span { font-size: 0.75rem; color: #64748B; }`;
const Backlog = styled.div`
  display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;
  padding: 8px 10px; border-radius: 8px; background: #FFFBEB; color: #92400E; font-size: 0.8125rem;
`;
const Slot = styled.div`border-top: 1px solid #F1F5F9; padding-top: 8px; display: flex; flex-direction: column; gap: 6px; min-width: 0;`;
const SlotHead = styled.div`display: flex; align-items: center; justify-content: space-between; gap: 8px;`;
const SlotLang = styled.span`font-size: 0.8125rem; font-weight: 700; color: #334155;`;
const PickHint = styled.p`margin: 0; font-size: 0.8125rem; color: #475569; line-height: 1.5;`;
const PickList = styled.div`display: flex; flex-direction: column; gap: 8px;`;
const PickRow = styled.div`
  display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;
  padding: 10px 12px; border: 1px solid #E2E8F0; border-radius: 8px; min-width: 0;
`;
const PickName = styled.span`font-size: 0.875rem; font-weight: 600; color: #0F172A; overflow-wrap: anywhere; min-width: 0;`;
const GuideToggle = styled.button`align-self: flex-start; border: 0; background: none; padding: 0; color: #0D9488; font-size: 0.8125rem; cursor: pointer;`;
const Guide = styled.p`margin: 0; font-size: 0.8125rem; color: #475569; line-height: 1.6;`;
