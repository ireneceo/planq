// 설정 › 근태 관리 › «사무실 네트워크 확인» 절 (docs/ATTENDANCE_OFFICE_NETWORK_DESIGN.md §4 · §7)
//
// 출근은 언제나 된다(§0) — 이 절은 기록에 «사무실 / 사무실 밖» 을 붙일지와 사무실 주소 목록만 정한다.
//   - 모드: 끄기 / 표시만 / 사무실 밖이면 사유 받기. 끔→켬은 ConfirmDialog(고지 문구) 뒤에 저장(§4.4). 그 밖은 자동저장.
//   - 주소는 서버가 접속 주소로 만든다(«지금 접속한 곳 등록») — 화면은 주소를 보내지 않는다. 화면에는 가린 주소(앞 두 마디)만.
//   - 이름 바꾸기는 이름만(주소 불변 — 옛 기록의 뜻이 바뀌지 않게) · 삭제 = 판정에서 뺌(기록은 남음).
//   - «주소가 바뀐 것 같아요» 카드는 서버가 «지금 내 접속 주소가 그 주소일 때만» 준다(§7).
// 실시간: 바뀌면 서버가 business 방에 `attendance:office` 신호 → 다시 읽는다.
import { useCallback, useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../../contexts/AuthContext';
import AutoSaveField from '../../components/Common/AutoSaveField';
import ActionButton from '../../components/Common/ActionButton';
import ConfirmDialog from '../../components/Common/ConfirmDialog';
import OverflowMenu from '../../components/Common/OverflowMenu';
import { SegmentedToggle, SegmentedBtn } from '../../components/Common/segmentedToggle';
import { Switch, SwitchKnob } from '../../components/Common/switchShell';
import { onSocket } from '../../services/socket';
import { useVisibilityRefresh } from '../../hooks/useVisibilityRefresh';

type Mode = 'off' | 'mark' | 'reason';
type Scope = 'in' | 'in_out';
interface Net { id: number; name: string; masked: string; today_office: number; created_by_name: string | null; created_at: string | null }
interface Overview {
  mode: Mode; scope: Scope; arrival: boolean; arrival_bg?: boolean; enabled_at: string | null;
  networks: Net[];
  current: { masked: string | null; is_office: boolean; network_id: number | null; registrable: boolean };
  suggestion: { hash: string; count: number } | null;
  max_networks: number;
}
interface Want { mode: Mode; scope: Scope; arrival: boolean }
const MODES: Mode[] = ['off', 'mark', 'reason'];

export default function OfficeNetworkSection({ businessId }: { businessId: number }) {
  const { t } = useTranslation('attendance');
  const [data, setData] = useState<Overview | null>(null);
  const [mode, setMode] = useState<Mode>('off');
  const [scope, setScope] = useState<Scope>('in');
  const [arrival, setArrival] = useState(false);
  const [confirmArrival, setConfirmArrival] = useState(false);
  const want = useRef<Want | null>(null);
  const server = useRef<Want | null>(null);
  const [confirmOn, setConfirmOn] = useState<Mode | null>(null);
  const [adding, setAdding] = useState<'current' | 'manual' | null>(null);
  const [name, setName] = useState('');
  const [cidr, setCidr] = useState('');
  const [renaming, setRenaming] = useState<{ id: number; name: string } | null>(null);
  const [removing, setRemoving] = useState<Net | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await apiFetch(`/api/attendance/office-settings?business_id=${businessId}`);
    if (!r.ok) return;
    const j = await r.json().catch(() => null);
    if (!j?.success) return;
    const d = j.data as Overview;
    setData(d); setMode(d.mode); setScope(d.scope); setArrival(!!d.arrival);
    want.current = { mode: d.mode, scope: d.scope, arrival: !!d.arrival }; server.current = { ...want.current };
  }, [businessId]);

  useEffect(() => { void load(); }, [load]);
  useVisibilityRefresh(load);
  useEffect(() => {
    let timer: number | null = null;
    const debounced = () => { if (timer) window.clearTimeout(timer); timer = window.setTimeout(() => { void load(); }, 250); };
    const off = onSocket('attendance:office', debounced);
    window.addEventListener('socket:reconnected', debounced);
    return () => { if (timer) window.clearTimeout(timer); off(); window.removeEventListener('socket:reconnected', debounced); };
  }, [load]);

  const errText = (code?: string) => t(`office.err.${code}`, { defaultValue: t('office.err.generic') as string }) as string;

  const persist = async () => {
    const next = want.current; const prev = server.current;
    if (!next || !prev || (next.mode === prev.mode && next.scope === prev.scope && next.arrival === prev.arrival)) return;
    const r = await apiFetch('/api/attendance/office-settings', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ business_id: businessId, mode: next.mode, scope: next.scope, ...(next.arrival !== prev.arrival ? { arrival: next.arrival } : {}) }),
    });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j?.success) {
      want.current = prev; setMode(prev.mode); setScope(prev.scope); setArrival(prev.arrival);   // 저장 안 됐는데 화면만 바뀐 채 두지 않는다
      setError(errText(j?.message));
      throw new Error(j?.message || 'save_failed');
    }
    server.current = { ...next }; setError(null);
  };

  const pickMode = (m: Mode) => {
    if (m === mode) return;
    if (mode === 'off' && m !== 'off') { setConfirmOn(m); return; }   // 켜기는 고지 확인 뒤(아래 onConfirm 이 저장)
    // 확인을 끄면 도착 알림도 꺼진다(서버와 같은 규칙) — 다시 켤 때 말없이 되살아나지 않게
    const arr = m === 'off' ? false : arrival;
    want.current = { mode: m, scope, arrival: arr }; setMode(m); setArrival(arr);
  };

  // autosave-exempt: 등록·이름 바꾸기·삭제·제안 수락은 입력칸 자동저장이 아니라 누르는 동작(버튼)이다
  const act = async (method: string, path: string, body?: Record<string, unknown>) => {
    if (busy) return false;
    setBusy(true); setError(null);
    try {
      const r = await apiFetch(`/api/attendance/${path}`, {
        method, headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ business_id: businessId, ...(body || {}) }),
      });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.success) { setError(errText(j?.message)); return false; }
      await load();
      return true;
    } finally { setBusy(false); }
  };

  if (!data) return null;
  const full = data.networks.length >= data.max_networks;
  const curNet = data.current.network_id ? data.networks.find((n) => n.id === data.current.network_id) : null;

  return (
    <Card data-testid="attn-office-section">
      <Head>
        <Title id="attn-office-title">{t('office.title')}</Title>
        <AutoSaveField key={`attn-office-mode-${businessId}`} type="toggle" onSave={persist}>
          <SegmentedToggle role="radiogroup" aria-labelledby="attn-office-title">
            {MODES.map((m) => (
              <SegmentedBtn key={m} type="button" role="radio" aria-checked={mode === m} $active={mode === m}
                onClick={() => pickMode(m)} data-testid={`attn-office-mode-${m}`}>
                {t(`office.mode.${m}`)}
              </SegmentedBtn>
            ))}
          </SegmentedToggle>
        </AutoSaveField>
      </Head>
      <Desc>{t('office.help')}</Desc>
      {mode !== 'off' && (
        <Row>
          <RowLabel id="attn-office-scope-label">{t('office.scopeOut')}</RowLabel>
          <AutoSaveField key={`attn-office-scope-${businessId}`} type="toggle" onSave={persist}>
            <Switch type="button" role="switch" aria-checked={scope === 'in_out'} aria-labelledby="attn-office-scope-label"
              $on={scope === 'in_out'} data-testid="attn-office-scope"
              onClick={() => { const n: Scope = scope === 'in_out' ? 'in' : 'in_out'; want.current = { mode, scope: n, arrival }; setScope(n); }}>
              <SwitchKnob $on={scope === 'in_out'} />
            </Switch>
          </AutoSaveField>
        </Row>
      )}
      {/* 사무실 도착 알림(docs/ATTENDANCE_ARRIVAL_DESIGN.md) — 확인이 꺼져 있으면 도착을 알 수 없다: 비활성 + 이유. 켜기는 고지 확인 뒤 저장 */}
      <Row>
        <RowText>
          <RowLabel id="attn-office-arrival-label">{t('office.arrival')}</RowLabel>
          <Muted>{t(mode === 'off' ? 'office.arrivalNeedsCheck' : data?.arrival_bg ? 'office.arrivalHintBg' : 'office.arrivalHint')}</Muted>
        </RowText>
        <AutoSaveField key={`attn-office-arrival-${businessId}`} type="toggle" onSave={persist}>
          <Switch type="button" role="switch" aria-checked={arrival && mode !== 'off'} aria-labelledby="attn-office-arrival-label"
            $on={arrival && mode !== 'off'} disabled={mode === 'off'} data-testid="attn-office-arrival"
            onClick={() => {
              if (!arrival) { setConfirmArrival(true); return; }
              want.current = { mode, scope, arrival: false }; setArrival(false);
            }}>
            <SwitchKnob $on={arrival && mode !== 'off'} />
          </Switch>
        </AutoSaveField>
      </Row>

      <ListHead>
        <span>{t('office.networks')}</span>
        <ActionButton tone="secondary" size="sm" disabled={busy || full || !data.current.registrable || data.current.is_office}
          title={full ? t('office.full', { n: data.max_networks }) as string : undefined}
          onClick={() => { setAdding(adding === 'current' ? null : 'current'); setName(''); }} data-testid="attn-office-add-current">
          {t('office.addCurrent')}
        </ActionButton>
      </ListHead>

      {data.networks.length === 0 && <Empty>{t('office.empty')}</Empty>}
      {data.networks.map((n) => (
        <Item key={n.id} data-testid="attn-office-net">
          {renaming?.id === n.id ? (
            <Inline>
              <TextIn value={renaming.name} maxLength={60} onChange={(e) => setRenaming({ id: n.id, name: e.target.value })}
                aria-label={t('office.name') as string} data-testid="attn-office-rename-input" />
              <ActionButton tone="secondary" size="sm" onClick={() => setRenaming(null)}>{t('correct.cancel')}</ActionButton>
              <ActionButton tone="primary" size="sm" loading={busy} disabled={!renaming.name.trim()}
                onClick={async () => { if (await act('PATCH', `office-networks/${n.id}`, { name: renaming.name.trim() })) setRenaming(null); }}
                data-testid="attn-office-rename-save">{t('office.save')}</ActionButton>
            </Inline>
          ) : (
            <>
              <ItemMain>
                <ItemName>{n.name}</ItemName>
                <Muted>
                  {n.masked} · {t('office.todayCount', { n: n.today_office })}
                  {n.created_by_name ? ` · ${t('office.addedBy', { name: n.created_by_name })}` : ''}
                </Muted>
              </ItemMain>
              <OverflowMenu label={t('office.more') as string} items={[
                { key: 'rename', label: t('office.rename') as string, onClick: () => setRenaming({ id: n.id, name: n.name }), testId: 'attn-office-rename' },
                { key: 'remove', label: t('office.remove') as string, danger: true, dividerBefore: true, onClick: () => setRemoving(n), testId: 'attn-office-remove' },
              ]} />
            </>
          )}
        </Item>
      ))}

      <Now $ok={data.current.is_office} data-testid="attn-office-now">
        {data.current.is_office
          ? t('office.nowOffice', { name: curNet?.name || '' })
          : data.current.registrable ? t('office.notOfficeNow') : t('office.err.office_ip_not_public')}
      </Now>

      {adding === 'current' && (
        <Inline data-testid="attn-office-add-form">
          <TextIn value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder={t('office.namePh') as string}
            aria-label={t('office.name') as string} data-testid="attn-office-name" />
          <ActionButton tone="secondary" size="sm" onClick={() => setAdding(null)}>{t('correct.cancel')}</ActionButton>
          <ActionButton tone="primary" size="sm" loading={busy} disabled={!name.trim()} data-testid="attn-office-add-save"
            onClick={async () => { if (await act('POST', 'office-networks', { name: name.trim(), from: 'current' })) setAdding(null); }}>
            {t('office.register')}
          </ActionButton>
        </Inline>
      )}
      {adding === 'manual' ? (
        <Inline data-testid="attn-office-manual-form">
          <TextIn value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder={t('office.namePh') as string}
            aria-label={t('office.name') as string} />
          <TextIn value={cidr} maxLength={49} onChange={(e) => setCidr(e.target.value)} placeholder="203.0.113.0/24"
            aria-label={t('office.addr') as string} data-testid="attn-office-cidr" />
          <ActionButton tone="secondary" size="sm" onClick={() => setAdding(null)}>{t('correct.cancel')}</ActionButton>
          <ActionButton tone="primary" size="sm" loading={busy} disabled={!name.trim() || !cidr.trim()} data-testid="attn-office-manual-save"
            onClick={async () => { if (await act('POST', 'office-networks', { name: name.trim(), cidr: cidr.trim() })) { setAdding(null); setCidr(''); } }}>
            {t('office.register')}
          </ActionButton>
        </Inline>
      ) : (
        <LinkBtn type="button" disabled={full} onClick={() => { setAdding('manual'); setName(''); setCidr(''); }} data-testid="attn-office-add-manual">
          {t('office.addManual')}
        </LinkBtn>
      )}

      {data.suggestion && (
        <Suggest data-testid="attn-office-suggest">
          <div>{t('office.suggest', { n: data.suggestion.count })}</div>
          <Inline>
            <TextIn value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder={t('office.namePh') as string}
              aria-label={t('office.name') as string} />
            <ActionButton tone="secondary" size="sm" disabled={busy} data-testid="attn-office-suggest-dismiss"
              onClick={() => { void act('POST', 'office-suggestion/dismiss', { hash: data.suggestion!.hash }); }}>
              {t('office.suggestDismiss')}
            </ActionButton>
            <ActionButton tone="primary" size="sm" loading={busy} disabled={!name.trim() || full} data-testid="attn-office-suggest-accept"
              onClick={() => { void act('POST', 'office-suggestion/accept', { hash: data.suggestion!.hash, name: name.trim() }); }}>
              {t('office.suggestAccept')}
            </ActionButton>
          </Inline>
        </Suggest>
      )}
      {error && <Err role="alert">{error}</Err>}

      <ConfirmDialog isOpen={confirmOn !== null} onClose={() => setConfirmOn(null)} variant="info"
        title={t('office.enableTitle') as string}
        message={`${t('office.enableConfirm')}${data.networks.length === 0 ? `\n\n${t('office.enableNoNetworks')}` : ''}`} confirmText={t('office.enable') as string}
        onConfirm={() => {
          const m = confirmOn; setConfirmOn(null);
          if (!m) return;
          want.current = { mode: m, scope, arrival }; setMode(m);
          persist().catch(() => null);
        }} />
      <ConfirmDialog isOpen={confirmArrival} onClose={() => setConfirmArrival(false)} variant="info"
        title={t('office.arrivalTitle') as string} message={t(data?.arrival_bg ? 'office.arrivalConfirmBg' : 'office.arrivalConfirm') as string} confirmText={t('office.enable') as string}
        onConfirm={() => {
          setConfirmArrival(false);
          want.current = { mode, scope, arrival: true }; setArrival(true);
          persist().catch(() => null);
        }} />
      <ConfirmDialog isOpen={!!removing} onClose={() => setRemoving(null)} variant="danger"
        title={t('office.removeTitle', { name: removing?.name || '' }) as string} message={t('office.removeMsg') as string}
        confirmText={t('office.remove') as string}
        onConfirm={() => { const n = removing; setRemoving(null); if (n) void act('DELETE', `office-networks/${n.id}`); }} />
    </Card>
  );
}

const Card = styled.section`background: #FFF; border: 1px solid #E2E8F0; border-radius: 12px; padding: 16px 20px; margin-bottom: 16px;`;
const Head = styled.div`display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;`;
const Title = styled.div`font-size: 0.9375rem; font-weight: 700; color: #0F172A;`;
const Desc = styled.div`margin-top: 6px; font-size: 0.75rem; color: #64748B; line-height: 1.5;`;
const Row = styled.div`display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 12px;`;
const RowText = styled.div`min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 2px;`;
const RowLabel = styled.div`font-size: 0.8125rem; color: #334155;`;
const ListHead = styled.div`
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  margin: 16px 0 4px; padding-top: 14px; border-top: 1px solid #F1F5F9;
  font-size: 0.8125rem; font-weight: 700; color: #334155;
`;
const Item = styled.div`display: flex; gap: 12px; align-items: center; justify-content: space-between; padding: 10px 0; border-bottom: 1px solid #F1F5F9;`;
const ItemMain = styled.div`min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 2px;`;
const ItemName = styled.div`font-size: 0.8125rem; font-weight: 600; color: #0F172A; overflow-wrap: anywhere;`;
const Muted = styled.div`font-size: 0.75rem; color: #64748B; font-variant-numeric: tabular-nums;`;
const Empty = styled.div`font-size: 0.8125rem; color: #94A3B8; padding: 8px 0;`;
const Now = styled.div<{ $ok: boolean }>`
  margin-top: 10px; font-size: 0.75rem; line-height: 1.5; padding: 8px 10px; border-radius: 8px;
  background: ${(p) => (p.$ok ? '#F0FDFA' : '#FFFBEB')}; color: ${(p) => (p.$ok ? '#0F766E' : '#92400E')};
`;
const Inline = styled.div`
  display: flex; gap: 6px; align-items: center; flex-wrap: wrap; margin-top: 8px; flex: 1;
`;
const TextIn = styled.input`
  flex: 1 1 160px; min-width: 0; height: 36px; box-sizing: border-box; border: 1px solid #E2E8F0; border-radius: 8px; padding: 0 10px;
  font-size: 0.8125rem; font-family: inherit; color: #0F172A;
  &:focus { outline: none; border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20,184,166,0.1); }
`;
const LinkBtn = styled.button`
  margin-top: 10px; background: none; border: none; padding: 4px 0; cursor: pointer;
  font-size: 0.75rem; color: #0F766E; text-decoration: underline; font-family: inherit;
  &:disabled { color: #94A3B8; cursor: not-allowed; }
`;
const Suggest = styled.div`
  margin-top: 14px; padding: 12px; border-radius: 10px; background: #F0FDFA; border: 1px solid #99F6E4;
  font-size: 0.8125rem; color: #134E4A; line-height: 1.5;
`;
const Err = styled.div`margin-top: 8px; font-size: 0.75rem; color: #BE123C;`;
