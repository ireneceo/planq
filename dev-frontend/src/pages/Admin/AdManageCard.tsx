// 광고 측정 관리 — 캠페인 대장 · 광고비 · 판정 기준 · OpenAI 픽셀(2026-12-20 §7 B1) (2026-12-14 · docs/marketing/AD_MEASUREMENT_DESIGN.md §3-1·§5-1·§9)
//   서버 dev-backend/routes/admin_ad_measurement.js (플랫폼 관리자만). 값 모양 검사는 서버가 한다 — 화면은 소문자로만 맞춘다.
//   바꾸면 window 'ad-measurement:changed' 를 쏴 «광고 성과» 표가 다시 읽는다.
import { useCallback, useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../../contexts/AuthContext';
import AdKeywordImport from './AdKeywordImport';
import ConfirmDialog from '../../components/Common/ConfirmDialog';
import PlanQSelect, { type PlanQSelectOption } from '../../components/Common/PlanQSelect';
import { SegmentedToggle, SegmentedBtn } from '../../components/Common/segmentedToggle';
import { formatDay, formatDayTime } from '../../utils/dateFormat';
import { openaiMatchingState } from '../../services/marketingTags';

interface Campaign { id: number; source: string; campaign: string; adgroup: string; creative: string; copy_summary: string | null; landing_path: string | null }
interface Spend { id: number; spend_date: string; source: string; campaign: string; adgroup: string; amount_krw: number; impressions: number | null; clicks: number | null; platform_conversions: number | null; note: string | null }
interface PixelState { pixel_id: string | null; notice_at: string | null; effective: string | null; live: boolean; status: 'off' | 'no_notice' | 'waiting' | 'live' }
interface Settings { retention_months: number; contribution_margin: number | null; target_multiple: number; internal_email_domains: string[] }

const MEDIUM: Record<string, string> = { chatgpt: 'paid_chat', meta: 'paid_social', google: 'paid_search' };
const SITE = 'https://planq.kr';
const SOURCE_OPTS: PlanQSelectOption[] = ['chatgpt', 'meta', 'google'].map((v) => ({ value: v, label: v }));
const kstToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date()); // datefmt-exempt: 서버 집계 키(한국 날짜 YYYY-MM-DD) — 화면 표시용 아님
const lc = (s: string) => s.trim().toLowerCase();
const changed = () => window.dispatchEvent(new CustomEvent('ad-measurement:changed'));

/** 광고에 넣을 주소 — 대장 한 줄에서 만든다(사람이 손으로 utm 을 쓰면 철자가 갈라진다). */
export function adUrl(c: Pick<Campaign, 'source' | 'campaign' | 'adgroup' | 'creative' | 'landing_path'>): string {
  const q = new URLSearchParams({ utm_source: c.source, utm_medium: MEDIUM[c.source] || 'paid_other', utm_campaign: c.campaign });
  if (c.adgroup) q.set('utm_content', c.creative ? `${c.adgroup}__${c.creative}` : c.adgroup);
  return `${SITE}${c.landing_path || '/'}?${q.toString()}`;
}

export default function AdManageCard() {
  const { t } = useTranslation('admin');
  const [tab, setTab] = useState<'campaigns' | 'spend' | 'settings' | 'pixel'>('campaigns');
  return (
    <Card data-testid="ad-manage">
      <Top>
        <Title>{t('adManage.title')}</Title>
        <SegmentedToggle role="tablist">
          <SegmentedBtn type="button" $active={tab === 'campaigns'} onClick={() => setTab('campaigns')} data-testid="ad-tab-campaigns">{t('adManage.tabCampaigns')}</SegmentedBtn>
          <SegmentedBtn type="button" $active={tab === 'spend'} onClick={() => setTab('spend')} data-testid="ad-tab-spend">{t('adManage.tabSpend')}</SegmentedBtn>
          <SegmentedBtn type="button" $active={tab === 'settings'} onClick={() => setTab('settings')} data-testid="ad-tab-settings">{t('adManage.tabSettings')}</SegmentedBtn>
          <SegmentedBtn type="button" $active={tab === 'pixel'} onClick={() => setTab('pixel')} data-testid="ad-tab-pixel">{t('adManage.tabPixel')}</SegmentedBtn>
        </SegmentedToggle>
      </Top>
      {tab === 'campaigns' && <Campaigns />}
      {tab === 'spend' && <SpendTab />}
      {tab === 'settings' && <SettingsTab />}
      {tab === 'pixel' && <PixelTab />}
    </Card>
  );
}

function useErr() {
  const { t } = useTranslation('admin');
  return (code: string | undefined, status: number) => {
    const key = `adManage.err.${code || ''}`;
    const v = t(key);
    return v === key ? (code || `HTTP ${status}`) : (v as string);
  };
}

function Campaigns() {
  const { t } = useTranslation('admin');
  const errText = useErr();
  const [rows, setRows] = useState<Campaign[]>([]);
  const [f, setF] = useState({ source: 'chatgpt', campaign: '', adgroup: '', creative: '', copy_summary: '', landing_path: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [del, setDel] = useState<Campaign | null>(null);
  const [copied, setCopied] = useState<number | null>(null);
  const load = useCallback(async () => {
    const r = await apiFetch('/api/admin/ad-measurement/campaigns');
    const j = await r.json().catch(() => null);
    if (r.ok && j?.success) setRows(j.data);
  }, []);
  useEffect(() => { void load(); }, [load]);

  // autosave-exempt: 대장 한 줄은 키 네 칸이 함께 맞아야 의미가 있다 — [추가] 로 확정한다
  const add = async () => {
    if (busy) return;
    setBusy(true); setErr(null);
    try {
      const body = { ...f, source: lc(f.source), campaign: lc(f.campaign), adgroup: lc(f.adgroup), creative: lc(f.creative), landing_path: lc(f.landing_path) };
      const r = await apiFetch('/api/admin/ad-measurement/campaigns', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.success) { setErr(errText(j?.message, r.status)); return; }
      setF((p) => ({ ...p, creative: '', copy_summary: '' }));
      await load(); changed();
    } finally { setBusy(false); }
  };
  const remove = async (c: Campaign) => {
    const r = await apiFetch(`/api/admin/ad-measurement/campaigns/${c.id}`, { method: 'DELETE' });
    if (r.ok) { await load(); changed(); }
  };
  const copy = async (c: Campaign) => {
    try { await navigator.clipboard.writeText(adUrl(c)); setCopied(c.id); setTimeout(() => setCopied(null), 2000); } catch { /* 복사 권한 없음 — 주소는 화면에 보인다 */ }
  };

  return (
    <>
      <Help>{t('adManage.campaignHelp')}</Help>
      <Form>
        <Field><Lbl>{t('adManage.f.source')}</Lbl>
          <PlanQSelect isSearchable={false} isClearable={false} options={SOURCE_OPTS} value={SOURCE_OPTS.find((o) => o.value === f.source)}
            onChange={(o) => setF({ ...f, source: String((o as PlanQSelectOption)?.value || 'chatgpt') })} /></Field>
        <Field><Lbl>{t('adManage.f.campaign')}</Lbl><Inp value={f.campaign} placeholder="202612_click_kr" onChange={(e) => setF({ ...f, campaign: e.target.value })} data-testid="ad-c-campaign" /></Field>
        <Field><Lbl>{t('adManage.f.adgroup')}</Lbl><Inp value={f.adgroup} placeholder="clientreq" onChange={(e) => setF({ ...f, adgroup: e.target.value })} data-testid="ad-c-adgroup" /></Field>
        <Field><Lbl>{t('adManage.f.creative')}</Lbl><Inp value={f.creative} placeholder="c01" onChange={(e) => setF({ ...f, creative: e.target.value })} data-testid="ad-c-creative" /></Field>
        {/* draft-exempt: 관리자 대장 한 줄 메모(300자) — [추가] 로 확정하는 짧은 칸 */}
        <Field $wide><Lbl>{t('adManage.f.copy')}</Lbl><Inp value={f.copy_summary} maxLength={300} onChange={(e) => setF({ ...f, copy_summary: e.target.value })} /></Field>
        <Field><Lbl>{t('adManage.f.landing')}</Lbl><Inp value={f.landing_path} placeholder="/for/client-requests" onChange={(e) => setF({ ...f, landing_path: e.target.value })} /></Field>
        <Btn type="button" onClick={add} disabled={busy || !f.campaign.trim()} data-testid="ad-c-add">{t('adManage.add')}</Btn>
      </Form>
      {err && <Err>{err}</Err>}
      {rows.length === 0 ? <Dim>{t('adManage.campaignEmpty')}</Dim> : (
        <List>
          {rows.map((c) => (
            <Item key={c.id}>
              <ItemMain>
                <Key>{c.source} · {c.campaign} · {c.adgroup || '—'} · {c.creative || '—'}</Key>
                {c.copy_summary && <Small>{c.copy_summary}</Small>}
                <Url title={adUrl(c)}>{adUrl(c)}</Url>
              </ItemMain>
              <Acts>
                <Ghost type="button" onClick={() => copy(c)}>{copied === c.id ? t('adManage.copied') : t('adManage.copyUrl')}</Ghost>
                <Ghost type="button" $danger onClick={() => setDel(c)}>{t('adManage.delete')}</Ghost>
              </Acts>
            </Item>
          ))}
        </List>
      )}
      <ConfirmDialog isOpen={!!del} onClose={() => setDel(null)} variant="danger"
        onConfirm={() => { if (del) void remove(del); setDel(null); }}
        title={t('adManage.deleteTitle') as string}
        message={t('adManage.deleteCampaignMsg', { key: del ? `${del.source} · ${del.campaign} · ${del.adgroup || '—'} · ${del.creative || '—'}` : '' }) as string}
        confirmText={t('adManage.delete') as string} />
    </>
  );
}

function SpendTab() {
  const { t } = useTranslation('admin');
  const errText = useErr();
  const [rows, setRows] = useState<Spend[]>([]);
  const [f, setF] = useState({ spend_date: kstToday(), source: 'chatgpt', campaign: '', adgroup: '', amount_krw: '', impressions: '', clicks: '', platform_conversions: '', note: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [del, setDel] = useState<Spend | null>(null);
  const load = useCallback(async () => {
    const r = await apiFetch('/api/admin/ad-measurement/spend?limit=100');
    const j = await r.json().catch(() => null);
    if (r.ok && j?.success) setRows(j.data);
  }, []);
  useEffect(() => { void load(); }, [load]);

  // autosave-exempt: 하루치 광고비는 날짜·매체·캠페인·금액이 함께 맞아야 한 줄이다 — [저장] 으로 확정(같은 키면 덮는다)
  const save = async () => {
    if (busy) return;
    setBusy(true); setErr(null);
    try {
      const body = { ...f, campaign: lc(f.campaign), adgroup: lc(f.adgroup), amount_krw: f.amount_krw.replace(/[,\s]/g, ''), impressions: f.impressions.replace(/[,\s]/g, ''), clicks: f.clicks.replace(/[,\s]/g, ''), platform_conversions: f.platform_conversions.replace(/[,\s]/g, '') };
      const r = await apiFetch('/api/admin/ad-measurement/spend', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.success) { setErr(errText(j?.message, r.status)); return; }
      setF((p) => ({ ...p, amount_krw: '', impressions: '', clicks: '', platform_conversions: '', note: '' }));
      await load(); changed();
    } finally { setBusy(false); }
  };
  const remove = async (s: Spend) => {
    const r = await apiFetch(`/api/admin/ad-measurement/spend/${s.id}`, { method: 'DELETE' });
    if (r.ok) { await load(); changed(); }
  };

  return (
    <>
      <AdKeywordImport onApplied={() => { void load(); changed(); }} errText={errText} />
      <Help>{t('adManage.spendHelp')}</Help>
      <Form>
        <Field><Lbl>{t('adManage.f.date')}</Lbl><Inp type="date" value={f.spend_date} max={kstToday()} onChange={(e) => setF({ ...f, spend_date: e.target.value })} data-testid="ad-s-date" /></Field>
        <Field><Lbl>{t('adManage.f.source')}</Lbl>
          <PlanQSelect isSearchable={false} isClearable={false} options={SOURCE_OPTS} value={SOURCE_OPTS.find((o) => o.value === f.source)}
            onChange={(o) => setF({ ...f, source: String((o as PlanQSelectOption)?.value || 'chatgpt') })} /></Field>
        <Field><Lbl>{t('adManage.f.campaign')}</Lbl><Inp value={f.campaign} onChange={(e) => setF({ ...f, campaign: e.target.value })} data-testid="ad-s-campaign" /></Field>
        <Field><Lbl>{t('adManage.f.adgroupOpt')}</Lbl><Inp value={f.adgroup} onChange={(e) => setF({ ...f, adgroup: e.target.value })} /></Field>
        <Field><Lbl>{t('adManage.f.amount')}</Lbl><Inp inputMode="numeric" value={f.amount_krw} onChange={(e) => setF({ ...f, amount_krw: e.target.value })} data-testid="ad-s-amount" /></Field>
        <Field><Lbl>{t('adManage.f.impressions')}</Lbl><Inp inputMode="numeric" value={f.impressions} onChange={(e) => setF({ ...f, impressions: e.target.value })} /></Field>
        <Field><Lbl>{t('adManage.f.clicks')}</Lbl><Inp inputMode="numeric" value={f.clicks} onChange={(e) => setF({ ...f, clicks: e.target.value })} /></Field>
        <Field><Lbl>{t('adManage.f.conversions')}</Lbl><Inp inputMode="numeric" value={f.platform_conversions} onChange={(e) => setF({ ...f, platform_conversions: e.target.value })} /></Field>
        <Btn type="button" onClick={save} disabled={busy || !f.campaign.trim() || !f.amount_krw.trim()} data-testid="ad-s-save">{t('adManage.save')}</Btn>
      </Form>
      {err && <Err>{err}</Err>}
      {rows.length === 0 ? <Dim>{t('adManage.spendEmpty')}</Dim> : (
        <List>
          {rows.map((s) => (
            <Item key={s.id}>
              <ItemMain>
                <Key>{s.spend_date} · {s.source} · {s.campaign}{s.adgroup ? ` · ${s.adgroup}` : ''}</Key>
                <Small>₩{Number(s.amount_krw).toLocaleString()}{s.impressions != null ? ` · ${t('adManage.impN', { count: s.impressions })}` : ''} · {t('adManage.clicksN', { count: s.clicks ?? 0 })} · {t('adManage.convN', { count: s.platform_conversions ?? 0 })}</Small>
              </ItemMain>
              <Acts><Ghost type="button" $danger onClick={() => setDel(s)}>{t('adManage.delete')}</Ghost></Acts>
            </Item>
          ))}
        </List>
      )}
      <ConfirmDialog isOpen={!!del} onClose={() => setDel(null)} variant="danger"
        onConfirm={() => { if (del) void remove(del); setDel(null); }}
        title={t('adManage.deleteTitle') as string}
        message={t('adManage.deleteSpendMsg', { key: del ? `${del.spend_date} · ${del.source} · ${del.campaign}` : '' }) as string}
        confirmText={t('adManage.delete') as string} />
    </>
  );
}

function SettingsTab() {
  const { t } = useTranslation('admin');
  const errText = useErr();
  const [f, setF] = useState({ retention_months: '', contribution_margin: '', target_multiple: '', internal_email_domains: '' });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    void (async () => {
      const r = await apiFetch('/api/admin/ad-measurement/settings');
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.success) return;
      const s = j.data as Settings;
      setF({
        retention_months: String(s.retention_months),
        contribution_margin: s.contribution_margin == null ? '' : String(Math.round(s.contribution_margin * 100)),
        target_multiple: String(s.target_multiple),
        internal_email_domains: s.internal_email_domains.join(', '),
      });
    })();
  }, []);
  // autosave-exempt: 돈 판정 문턱(허용 단가) — 네 값을 함께 보고 [저장] 으로 확정한다
  const save = async () => {
    if (busy) return;
    setBusy(true); setMsg(null);
    try {
      const body = {
        retention_months: Number(f.retention_months),
        contribution_margin: f.contribution_margin.trim() === '' ? null : Number(f.contribution_margin) / 100,
        target_multiple: Number(f.target_multiple),
        internal_email_domains: f.internal_email_domains.split(/[,\s]+/).filter(Boolean),
      };
      const r = await apiFetch('/api/admin/ad-measurement/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.success) { setMsg({ ok: false, text: errText(j?.message, r.status) }); return; }
      setMsg({ ok: true, text: t('adManage.saved') as string });
      changed();
    } finally { setBusy(false); }
  };
  return (
    <>
      <Help>{t('adManage.settingsHelp')}</Help>
      <Form>
        <Field><Lbl>{t('adManage.f.retention')}</Lbl><Inp inputMode="numeric" value={f.retention_months} onChange={(e) => setF({ ...f, retention_months: e.target.value })} /></Field>
        <Field><Lbl>{t('adManage.f.margin')}</Lbl><Inp inputMode="numeric" value={f.contribution_margin} placeholder="70" onChange={(e) => setF({ ...f, contribution_margin: e.target.value })} data-testid="ad-set-margin" /></Field>
        <Field><Lbl>{t('adManage.f.multiple')}</Lbl><Inp inputMode="decimal" value={f.target_multiple} onChange={(e) => setF({ ...f, target_multiple: e.target.value })} /></Field>
        <Field $wide><Lbl>{t('adManage.f.domains')}</Lbl><Inp value={f.internal_email_domains} placeholder="example.com" onChange={(e) => setF({ ...f, internal_email_domains: e.target.value })} /></Field>
        <Btn type="button" onClick={save} disabled={busy} data-testid="ad-set-save">{t('adManage.save')}</Btn>
      </Form>
      {msg && (msg.ok ? <Ok>{msg.text}</Ok> : <Err>{msg.text}</Err>)}
    </>
  );
}

/** OpenAI(ChatGPT 광고) 측정 픽셀 — ID 와 상태. 켜짐 판정(공지 + 7일)은 서버 services/openaiPixel 한 곳. 공지 시작은 배포가 적는다(여기서 못 바꾼다). */
function PixelTab() {
  const { t, i18n } = useTranslation('admin');
  const errText = useErr();
  const locale = (i18n.language || '').startsWith('en') ? 'en-US' : 'ko-KR';
  const [st, setSt] = useState<PixelState | null>(null);
  const [id, setId] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  // 자동 고급 매칭 — 랜딩이 실을지 고르는 것과 같은 판정(services/marketingTags). 꺼짐이 아니면 픽셀은 실리지 않는다.
  const [matching, setMatching] = useState<'off' | 'on' | 'unknown' | null>(null);
  useEffect(() => {
    const pid = st?.pixel_id;
    if (!pid) { setMatching(null); return; }
    let alive = true;
    void openaiMatchingState(pid).then((m) => { if (alive) setMatching(m); });
    return () => { alive = false; };
  }, [st?.pixel_id]);
  useEffect(() => {
    void (async () => {
      const r = await apiFetch('/api/admin/ad-measurement/pixel');
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.success) return;
      setSt(j.data as PixelState); setId((j.data as PixelState).pixel_id || '');
    })();
  }, []);
  // autosave-exempt: 제3자 측정 스크립트를 켜는 값 — 넣은 뒤 [저장] 으로 확정한다(치는 도중 반쪽 ID 가 저장되지 않게)
  const save = async () => {
    if (busy) return;
    setBusy(true); setMsg(null);
    try {
      const r = await apiFetch('/api/admin/ad-measurement/pixel', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pixel_id: id.trim() }) });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.success) { setMsg({ ok: false, text: errText(j?.message, r.status) }); return; }
      setSt(j.data as PixelState);
      setMsg({ ok: true, text: t('adManage.saved') as string });
    } finally { setBusy(false); }
  };
  const day = (v: string | null) => (v ? formatDay(v, { year: 'always', month: 'long', locale }) : '');
  const status = !st ? '' : st.status === 'live'
    ? t('adManage.pixel.live', { date: day(st.effective) })
    : st.status === 'waiting'
      ? t('adManage.pixel.waiting', { notice: st.notice_at ? formatDayTime(st.notice_at, { year: 'always', locale }) : '', date: day(st.effective) })
      : st.status === 'no_notice' ? t('adManage.pixel.noNotice') : t('adManage.pixel.off');
  return (
    <>
      <Help>{t('adManage.pixel.help')}</Help>
      <Form>
        <Field $wide><Lbl>{t('adManage.pixel.idLabel')}</Lbl><Inp value={id} placeholder="4BWGHA9f…" onChange={(e) => setId(e.target.value)} data-testid="ad-pixel-id" /></Field>
        <Btn type="button" onClick={save} disabled={busy} data-testid="ad-pixel-save">{t('adManage.save')}</Btn>
      </Form>
      {st && <PixelStatus $live={st.live} data-testid="ad-pixel-status" data-status={st.status}>{status}</PixelStatus>}
      {matching && (
        <PixelStatus $live={matching === 'off'} data-testid="ad-pixel-matching" data-matching={matching}>
          {t(`adManage.pixel.matching_${matching}`)}
        </PixelStatus>
      )}
      <Help>{t('adManage.pixel.note')}</Help>
      {msg && (msg.ok ? <Ok>{msg.text}</Ok> : <Err>{msg.text}</Err>)}
    </>
  );
}

const PixelStatus = styled.div<{ $live: boolean }>`margin: 10px 0; padding: 8px 12px; border-radius: 8px; font-size: 0.8125rem; line-height: 1.5;
  background: ${(p) => (p.$live ? '#F0FDFA' : '#F8FAFC')}; color: ${(p) => (p.$live ? '#0F766E' : '#475569')}; border: 1px solid ${(p) => (p.$live ? '#99F6E4' : '#E2E8F0')};`;
const Card = styled.div`background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 14px 16px; margin-bottom: 14px; min-width: 0;`;
const Top = styled.div`display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-bottom: 10px;`;
const Title = styled.div`font-size: 0.9375rem; font-weight: 700; color: #0f172a;`;
const Help = styled.p`margin: 0 0 10px; font-size: 0.75rem; color: #64748b; line-height: 1.5;`;
const Form = styled.div`display: flex; flex-wrap: wrap; gap: 8px; align-items: flex-end;`;
const Field = styled.label<{ $wide?: boolean }>`display: flex; flex-direction: column; gap: 4px; flex: ${(p) => (p.$wide ? '2 1 220px' : '1 1 120px')}; min-width: 0;`;
const Lbl = styled.span`font-size: 0.6875rem; color: #64748b; font-weight: 600;`;
const Inp = styled.input`height: 36px; box-sizing: border-box; padding: 0 10px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 0.8125rem; min-width: 0;
  &:focus { outline: none; border-color: #14b8a6; }`;
const Btn = styled.button`height: 36px; padding: 0 16px; border: none; border-radius: 8px; background: #14b8a6; color: #fff; font-size: 0.8125rem; font-weight: 600; cursor: pointer; flex-shrink: 0;
  &:disabled { opacity: 0.5; cursor: default; }`;
const Ghost = styled.button<{ $danger?: boolean }>`height: 32px; padding: 0 10px; border: 1px solid #e2e8f0; border-radius: 8px; background: #fff; font-size: 0.75rem; cursor: pointer; white-space: nowrap;
  color: ${(p) => (p.$danger ? '#b91c1c' : '#334155')};`;
const Err = styled.div`margin-top: 8px; font-size: 0.8125rem; color: #b91c1c;`;
const Ok = styled.div`margin-top: 8px; font-size: 0.8125rem; color: #0f766e;`;
const Dim = styled.div`padding: 16px 0; text-align: center; color: #94a3b8; font-size: 0.8125rem;`;
const List = styled.div`display: flex; flex-direction: column; margin-top: 12px;`;
const Item = styled.div`display: flex; gap: 10px; align-items: center; padding: 8px 0; border-bottom: 1px solid #f1f5f9; &:last-child { border-bottom: none; }`;
const ItemMain = styled.div`flex: 1; min-width: 0;`;
const Key = styled.div`font-size: 0.8125rem; color: #0f172a; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;`;
const Small = styled.div`font-size: 0.75rem; color: #64748b; margin-top: 2px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;`;
const Url = styled.div`font-size: 0.6875rem; color: #94a3b8; margin-top: 2px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: ui-monospace, monospace;`;
const Acts = styled.div`display: flex; gap: 6px; flex-shrink: 0;`;
