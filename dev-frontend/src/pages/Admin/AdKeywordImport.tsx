// 구글 키워드 보고서 올리기 — 미리보기(합계) → 적용 (2026-12-29 · docs/ads/GOOGLE_SEARCH_2W_DESIGN.md).
//   읽기·검사·저장은 서버 한 곳(dev-backend/services/adKeywordImport). 화면은 글자만 풀어 보낸다(구글 파일은 UTF-16 탭인 것도 있다).
import { useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../../contexts/AuthContext';
import ActionButton from '../../components/Common/ActionButton';

interface Summary { from: string; to: string; days: number; keywords: number; impressions: number; clicks: number; cost: number }

async function decode(file: File): Promise<string> {
  const buf = new Uint8Array(await file.arrayBuffer());
  const enc = buf[0] === 0xff && buf[1] === 0xfe ? 'utf-16le' : buf[0] === 0xfe && buf[1] === 0xff ? 'utf-16be' : 'utf-8';
  return new TextDecoder(enc).decode(buf);
}

export default function AdKeywordImport({ onApplied, errText }: { onApplied: () => void; errText: (code: string | undefined, status: number) => string }) {
  const { t } = useTranslation('admin');
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [text, setText] = useState('');
  const [sum, setSum] = useState<Summary | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const send = async (body: string, apply: boolean) => {
    setBusy(true); setMsg(null);
    try {
      const r = await apiFetch('/api/admin/ad-measurement/keyword-import', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ source: 'google', text: body, apply }) });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.success) { setSum(null); setMsg({ ok: false, text: `${errText(j?.message, r.status)}${j?.detail ? ` — ${j.detail}` : ''}` }); return; }
      if (apply) { setSum(null); setText(''); setMsg({ ok: true, text: t('adManage.import.done') as string }); onApplied(); } else { setText(body); setSum(j.data.summary as Summary); }
    } finally { setBusy(false); }
  };
  const pick = async (file: File | undefined) => {
    if (inputRef.current) inputRef.current.value = '';   // 같은 파일을 고쳐 다시 골라도 열리게
    if (file) await send(await decode(file), false);
  };
  const n = (v: number) => v.toLocaleString();

  return (
    <Box data-testid="ad-import">
      <Row>
        <Title>{t('adManage.import.title')}</Title>
        <ActionButton size="sm" tone="secondary" type="button" disabled={busy} onClick={() => inputRef.current?.click()}>{t('adManage.import.pick')}</ActionButton>
        <input ref={inputRef} type="file" accept=".csv,.tsv,.txt,text/csv" hidden data-testid="ad-import-file" onChange={(e) => { void pick(e.target.files?.[0]); }} />
      </Row>
      <Help>{t('adManage.import.help')}</Help>
      {sum && (
        <Row data-testid="ad-import-preview">
          <Preview>{t('adManage.import.preview', { from: sum.from, to: sum.to, days: sum.days, keywords: sum.keywords, impressions: n(sum.impressions), clicks: n(sum.clicks), cost: n(sum.cost) })}</Preview>
          <ActionButton size="sm" tone="secondary" type="button" disabled={busy} onClick={() => { setSum(null); setText(''); }}>{t('adManage.import.cancel')}</ActionButton>
          <ActionButton size="sm" tone="primary" type="button" disabled={busy} onClick={() => { void send(text, true); }} data-testid="ad-import-apply">{t('adManage.import.apply')}</ActionButton>
        </Row>
      )}
      {msg && <Msg $ok={msg.ok} role="status">{msg.text}</Msg>}
    </Box>
  );
}

const Box = styled.div`padding: 12px; margin-bottom: 14px; border: 1px solid #e2e8f0; border-radius: 10px; background: #f8fafc;`;
const Row = styled.div`display: flex; align-items: center; gap: 8px; flex-wrap: wrap;`;
const Title = styled.div`flex: 1; min-width: 160px; font-size: 0.8125rem; font-weight: 700; color: #0f172a;`;
const Help = styled.p`margin: 6px 0 0; font-size: 0.75rem; color: #64748b; line-height: 1.5;`;
const Preview = styled.div`flex: 1 1 240px; min-width: 0; margin: 8px 0; font-size: 0.8125rem; color: #0f172a; font-variant-numeric: tabular-nums;`;
const Msg = styled.div<{ $ok: boolean }>`margin-top: 8px; font-size: 0.8125rem; color: ${(p) => (p.$ok ? '#0f766e' : '#b91c1c')};`;
