// 추가 슬롯 (Add-on) — 플랜 위에 멤버·고객·Q Note·Cue·스토리지 추가 구매
import React, { useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { fetchAddons, requestAddon, fetchAddonQuote, type AddonItem, type AddonStatus, type AddonField, type AddonQuote, type Currency, formatBytes, formatMinutes, formatPrice } from '../../services/plan';
import ConfirmDialog from '../../components/Common/ConfirmDialog';
import { mapApiError } from '../../utils/apiError';

interface Props {
  businessId: number;
  isOwner: boolean;
  // 신청 뒤 위쪽 «결제가 필요한 청구» 카드 금액을 다시 읽게(서버가 미결제 청구에 애드온을 더한다)
  onChanged?: () => void;
}

const AddonSection: React.FC<Props> = ({ businessId, isOwner, onChanged }) => {
  const { t, i18n } = useTranslation('settings');
  const { t: tErr } = useTranslation('errors');
  const [data, setData] = useState<AddonStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [requestingCode, setRequestingCode] = useState<string | null>(null);
  const [resultMsg, setResultMsg] = useState<string | null>(null);
  const [qty, setQty] = useState<Record<string, number>>({});
  // 신청 전 확인 — 한 번 누르면 청구가 생기고 해지해도 낸 금액은 환불되지 않는다(2026-11-29 Fable 설계 6). 금액은 서버 미리보기.
  const [confirm, setConfirm] = useState<{ item: AddonItem; quantity: number; quote: AddonQuote } | null>(null);
  const isKo = (i18n.language || 'ko').slice(0, 2) !== 'en';
  const addonName = (item: { code: string; name_ko: string; name_en?: string }) =>
    t(`addon.names.${item.code}`, { defaultValue: isKo ? item.name_ko : (item.name_en || item.name_ko) }) as string;
  const money = (n: number | null | undefined, cur: Currency | string = 'KRW') => (cur === 'KRW'
    ? t('addon.krw', { amount: Number(n ?? 0).toLocaleString('ko-KR'), defaultValue: '{{amount}}원' })
    : formatPrice(Number(n ?? 0), cur as Currency)) as string;   // 달러는 요금표와 같은 표기($5)

  const reload = async () => {
    setLoading(true);
    try {
      const d = await fetchAddons(businessId);
      setData(d);
      setErr(null);
    } catch (e) {
      setErr(mapApiError(e, tErr));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { reload(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [businessId]);

  // 1) 미리보기 → 확인 창
  const openConfirm = async (item: AddonItem) => {
    if (requestingCode) return;
    const quantity = Math.max(1, Math.min(100, Number(qty[item.code]) || 1));
    setRequestingCode(item.code);
    setResultMsg(null);
    try {
      const quote = await fetchAddonQuote(businessId, item.code, quantity);
      setConfirm({ item, quantity, quote });
    } catch (e) {
      setResultMsg(t('addon.requestErr', '신청 실패: {{msg}}', { msg: mapApiError(e, tErr) }) as string);
    } finally {
      setRequestingCode(null);
    }
  };
  const confirmMessage = (c: { item: AddonItem; quantity: number; quote: AddonQuote }) => {
    const q = c.quote;
    const vars = { name: addonName(c.item), qty: c.quantity, amount: money(q.charge_amount, q.currency), addon: money(q.next_period_addon_amount, q.currency), total: money(q.pending_total_after, q.currency), days: q.days ?? 0 };
    if (q.mode === 'next_bill') return t('addon.confirm.nextBill', { ...vars, defaultValue: '{{name}} × {{qty}} 을 추가합니다. 지금은 청구되지 않고(체험 중에는 무료), 다음 결제부터 월 {{addon}}이 함께 청구됩니다.' }) as string;
    if (q.mode === 'folded') return t('addon.confirm.folded', { ...vars, defaultValue: '{{name}} × {{qty}} 을 추가합니다. 결제할 금액에 {{addon}}이 더해져 {{total}}이 됩니다.' }) as string;
    if (q.mode === 'separate') return t('addon.confirm.separate', { ...vars, defaultValue: '{{name}} × {{qty}} 을 추가합니다. 입금 확인 중인 청구와 별도로 지금 {{amount}} 청구서가 발행되고, 다음 결제부터 월 {{addon}}이 함께 청구됩니다. 추가 구매만 해지할 때는 낸 금액이 환불되지 않습니다.' }) as string;
    return t('addon.confirm.prorated', { ...vars, defaultValue: '{{name}} × {{qty}} 을 추가합니다. 이번 기간 남은 {{days}}일분 {{amount}} 청구서가 지금 발행되고, 다음 결제부터 월 {{addon}}이 함께 청구됩니다. 추가 구매만 해지할 때는 낸 금액이 환불되지 않습니다.' }) as string;
  };
  // 2) 확인 → 신청
  const handleRequest = async (item: AddonItem, quantity: number) => {
    if (requestingCode) return;
    setConfirm(null);
    setRequestingCode(item.code);
    setResultMsg(null);
    try {
      const r = await requestAddon(businessId, item.code, quantity);
      const vars = {
        addon: money(r.next_period_addon_amount, r.currency), total: money(r.pending_total, r.currency),
        amount: money(r.charge_amount, r.currency), days: r.days_remaining ?? 0,
      };
      if (r.mode === 'folded') setResultMsg(t('addon.okFolded', { ...vars, defaultValue: '신청 완료 — 한도는 바로 적용됐습니다. 결제할 금액에 {{addon}}이 더해져 {{total}}이 됐습니다.' }) as string);
      else if (r.mode === 'next_bill') setResultMsg(t('addon.okNextBill', { ...vars, defaultValue: '신청 완료 — 체험 중에는 무료이고, 첫 결제부터 {{addon}}이 포함됩니다.' }) as string);
      else if (r.mode === 'separate') setResultMsg(t('addon.okSeparate', { ...vars, defaultValue: '신청 완료 — 입금 확인 중인 청구와 별도로 {{amount}} 청구서가 발행됐습니다. 위쪽 «추가 구매 청구» 에서 입금 안내를 볼 수 있습니다.' }) as string);
      else setResultMsg(t('addon.okProrated', { ...vars, defaultValue: '신청 완료 — 이번 기간 {{days}}일분 {{amount}} 청구서가 발행됐습니다. 위쪽 «추가 구매 청구» 에서 입금 안내를 볼 수 있습니다. 다음 결제부터 {{addon}}이 포함됩니다.' }) as string);
      onChanged?.();
      await reload();
    } catch (e) {
      setResultMsg(t('addon.requestErr', '신청 실패: {{msg}}', { msg: mapApiError(e, tErr) }) as string);
    } finally {
      setRequestingCode(null);
    }
  };

  if (loading) return <Loading>{t('common.loading', '불러오는 중...')}</Loading>;
  if (err) return <ErrorBanner>{err}</ErrorBanner>;
  if (!data || data.catalog.length === 0) return null;

  // 현재 보유 표시 — 0 보다 큰 것만
  const ownedFields: { field: AddonField; label: string; value: string }[] = [];
  if (data.current.addon_members > 0) ownedFields.push({ field: 'addon_members', label: t('addon.fields.members', '멤버 추가') as string, value: t('addon.ownedPeople', { n: data.current.addon_members, defaultValue: '+{{n}}명' }) as string });
  if (data.current.addon_clients > 0) ownedFields.push({ field: 'addon_clients', label: t('addon.fields.clients', '고객 슬롯 추가') as string, value: t('addon.ownedPeople', { n: data.current.addon_clients, defaultValue: '+{{n}}명' }) as string });
  if (data.current.addon_qnote_minutes > 0) ownedFields.push({ field: 'addon_qnote_minutes', label: t('addon.fields.qnote', 'Q Note 시간 추가') as string, value: `+${formatMinutes(data.current.addon_qnote_minutes)}` });
  if (data.current.addon_cue_actions > 0) ownedFields.push({ field: 'addon_cue_actions', label: t('addon.fields.cue', 'Cue 액션 추가') as string, value: t('addon.ownedTimes', { n: data.current.addon_cue_actions.toLocaleString(), defaultValue: '+{{n}}회' }) as string });
  if (data.current.addon_storage_bytes > 0) ownedFields.push({ field: 'addon_storage_bytes', label: t('addon.fields.storage', '스토리지 추가') as string, value: `+${formatBytes(data.current.addon_storage_bytes)}` });

  return (
    <Wrap>
      <Head>
        <Title>{t('addon.title', '추가 슬롯 (Add-on)')}</Title>
        <Desc>{t('addon.desc', '현재 플랜의 한도를 넘는 멤버·고객·Q Note 시간 등을 월 단위로 추가 구매할 수 있습니다.')}</Desc>
      </Head>

      {ownedFields.length > 0 && (
        <OwnedBox>
          <OwnedTitle>{t('addon.currentlyAdded', '현재 추가된 슬롯')}</OwnedTitle>
          <OwnedRow>
            {ownedFields.map((o) => (
              <OwnedItem key={o.field}>
                <OwnedLabel>{o.label}</OwnedLabel>
                <OwnedValue>{o.value}</OwnedValue>
              </OwnedItem>
            ))}
          </OwnedRow>
        </OwnedBox>
      )}

      <Grid>
        {data.catalog.map((item) => {
          const q = Number(qty[item.code]) || 1;
          const cur = data.currency || 'KRW';   // 청구 통화(서버 addonCurrencyContext — 미리보기·신청과 같은 판정)
          const unit = Number((item.price_monthly as Record<string, number> | undefined)?.[cur] ?? 0);
          const total = unit * q;
          return (
            <Card key={item.code}>
              <CardName>{addonName(item)}</CardName>
              <CardPrice>
                {money(unit, cur)}
                <PriceUnit>{t('addon.perMonth', '/ 월')}</PriceUnit>
              </CardPrice>
              {isOwner && (
                <BuyRow>
                  <QtyInput
                    type="number" min={1} max={100} value={q}
                    onChange={(e) => setQty({ ...qty, [item.code]: Math.max(1, Math.min(100, Number(e.target.value) || 1)) })}
                  />
                  <BuyBtn type="button" disabled={!!requestingCode} onClick={() => openConfirm(item)} data-testid={`addon-request-${item.code}`}>
                    {requestingCode === item.code ? t('addon.requesting', '신청 중...') : t('addon.requestBuy', '신청하기')}
                  </BuyBtn>
                  <TotalPrice>{money(total, cur)}</TotalPrice>
                </BuyRow>
              )}
            </Card>
          );
        })}
      </Grid>

      {resultMsg && <ResultMsg>{resultMsg}</ResultMsg>}

      <FootNote>
        {t('addon.footNote', '신청하면 한도는 바로 늘어나고, 지금 낼 금액이 있으면 이 화면의 결제 안내에서 입금하시면 되며, 다음 결제부터는 플랜 요금에 함께 청구되고 해지하면 그다음 결제부터 빠집니다.')}
      </FootNote>

      {confirm && (
        <ConfirmDialog
          isOpen
          title={t('addon.confirm.title', { name: addonName(confirm.item), defaultValue: '{{name}} 추가' }) as string}
          message={confirmMessage(confirm)}
          confirmText={(confirm.quote.charge_amount > 0
            ? t('addon.confirm.okCharge', { amount: money(confirm.quote.charge_amount, confirm.quote.currency), defaultValue: '{{amount}} 청구서 받고 추가' })
            : t('addon.confirm.ok', '추가하기')) as string}
          variant="info"
          onConfirm={() => handleRequest(confirm.item, confirm.quantity)}
          onClose={() => setConfirm(null)}
        />
      )}
    </Wrap>
  );
};

export default AddonSection;

// ─── styled ───
const Wrap = styled.section`display: flex; flex-direction: column; gap: 14px;`;
const Loading = styled.div`text-align: center; padding: 24px; color: #94A3B8; font-size: 0.75rem;`;
const ErrorBanner = styled.div`padding: 10px 14px; background: #FEF2F2; border: 1px solid #FECACA; color: #991B1B; border-radius: 8px; font-size: 0.75rem;`;
const Head = styled.div`display: flex; flex-direction: column; gap: 4px;`;
const Title = styled.h3`font-size: 0.9375rem; font-weight: 700; color: #0F172A; margin: 0;`;
const Desc = styled.div`font-size: 0.75rem; color: #64748B; line-height: 1.5;`;

const OwnedBox = styled.div`
  background: #F0FDFA; border: 1px solid #CCFBF1; border-radius: 10px;
  padding: 12px 16px; display: flex; flex-direction: column; gap: 8px;
`;
const OwnedTitle = styled.div`
  font-size: 0.6875rem; font-weight: 700; color: #0F766E;
  text-transform: uppercase; letter-spacing: 0.4px;
`;
const OwnedRow = styled.div`display: flex; flex-wrap: wrap; gap: 12px 24px;`;
const OwnedItem = styled.div`display: flex; flex-direction: column; gap: 2px;`;
const OwnedLabel = styled.div`font-size: 0.6875rem; color: #0F766E;`;
const OwnedValue = styled.div`font-size: 0.8125rem; font-weight: 700; color: #0F172A; font-variant-numeric: tabular-nums;`;

const Grid = styled.div`
  display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 10px;
`;
const Card = styled.div`
  border: 1px solid #E2E8F0; border-radius: 10px; padding: 14px 16px;
  display: flex; flex-direction: column; gap: 8px; background: #fff;
`;
const CardName = styled.div`font-size: 0.8125rem; font-weight: 700; color: #0F172A;`;
const CardPrice = styled.div`font-size: 1.125rem; font-weight: 800; color: #0F766E; line-height: 1.1;`;
const PriceUnit = styled.span`font-size: 0.6875rem; font-weight: 500; color: #94A3B8; margin-left: 4px;`;
const BuyRow = styled.div`display: flex; align-items: center; gap: 8px; margin-top: 4px;`;
const QtyInput = styled.input`
  width: 56px; height: 28px; padding: 0 8px;
  border: 1px solid #E2E8F0; border-radius: 6px; font-size: 0.75rem;
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: 1px; }
`;
const BuyBtn = styled.button`
  height: 28px; padding: 0 12px;
  background: #14B8A6; color: #fff; border: none; border-radius: 6px;
  font-size: 0.75rem; font-weight: 600; cursor: pointer;
  &:hover:not(:disabled) { background: #0F766E; }
  &:disabled { background: #CBD5E1; cursor: not-allowed; }
`;
const TotalPrice = styled.div`
  margin-left: auto; font-size: 0.75rem; font-weight: 700; color: #475569;
  font-variant-numeric: tabular-nums;
`;
const ResultMsg = styled.div`
  font-size: 0.75rem; color: #0D9488; line-height: 1.5;
  padding-left: 4px;
`;
const FootNote = styled.div`
  font-size: 0.6875rem; color: #94A3B8; line-height: 1.5;
  padding-top: 4px;
`;
