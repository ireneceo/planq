// SaleInboxBulk — Q sale 상담 목록 **여러 줄 골라 한 번에** 치우기·단계 바꾸기 (2026-12-05)
//
// Irene: *"Q sales 상담리스트에 대량 선택해서 삭제나 단계변경 등 기능 되어야 해."*
//
// ★ 새 서버 문을 만들지 않는다 — 줄마다 **지금 단건이 부르는 문 그대로**를 차례로 부른다.
//   치우기 = inboxPersonRemove.removeMany(✕ 와 같은 문) · 단계 = setSaleStage(services/salesStage.setStage 한 문).
//   그래서 권한·이력·감사·실시간은 한 건씩 할 때와 완전히 같다(일괄 문이 넓어질 자리가 없다).
// ★ «삭제» 는 이 화면의 ✕ 와 같은 뜻이다 — 상담 목록에서 빼기(메일은 보관함으로, 고객 행은 단계 «없음»,
//   보관함에서는 영구히 빼기). 메일·고객 정보 자체는 지우지 않는다.
// ★ 단계 바꾸기는 **이미 고객인 줄만** — 고객이 아닌 줄에 단계를 걸면 고객 행이 새로 생긴다(한도·중복 판정).
//   단건은 묻고 만들지만 묶음에서는 건너뛰고 그 수를 확인창에 적는다(removalOf 의 판단과 같다).
// ★ 수는 약속이다 — 확인창의 수 = 실제로 부르는 수 = 지금 목록에 보이는 고른 줄.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import ConfirmDialog from '../Common/ConfirmDialog';
import ChipPopover from '../Common/ChipPopover';
import { OptionList, OptionBtn, OptName, OptHint } from '../Common/optionList';
import { BulkBar, BulkBarLeft, BulkBarRight, BulkBtn, BulkBtnSep, SelectToggle } from '../../pages/QProject/docs/bulkBarStyles';
import LostReasonModal from './LostReasonModal';
import { removalOf, removeMany } from './inboxPersonRemove';
import { SALE_STAGES, setSaleStage, type SaleInboxItem, type SaleStage, type LostReason } from '../../services/sale';

const clientIdOf = (it: SaleInboxItem): number | null => it.client_id ?? (it.ref.kind === 'client' ? it.ref.id : null);

/** 고른 줄 → 고객마다 한 줄(서버는 고객 단위로 단계를 바꾼다 — 같은 고객 줄이 여럿이어도 한 번) */
export function stageTargetsOf(rows: SaleInboxItem[]): { targets: Array<{ cid: number; it: SaleInboxItem }>; skipped: number } {
  const seen = new Set<number>();
  const targets: Array<{ cid: number; it: SaleInboxItem }> = [];
  let skipped = 0;
  for (const it of rows) {
    const cid = clientIdOf(it);
    if (!cid) { skipped += 1; continue; }
    if (seen.has(cid)) continue;
    seen.add(cid);
    targets.push({ cid, it });
  }
  return { targets, skipped };
}

export function useSaleInboxBulk({ businessId, rows, reload, setActionError, selectedId, clearSelected }: {
  businessId: number; rows: SaleInboxItem[];
  reload: () => Promise<unknown> | unknown; setActionError: (v: string | null) => void;
  selectedId: string | null; clearSelected: () => void;
}) {
  const { t } = useTranslation('qsale');
  const [selectMode, setSelectMode] = useState(false);
  const [ids, setIds] = useState<Set<string>>(() => new Set());
  const [busy, setBusy] = useState(false);
  const [stageAsk, setStageAsk] = useState<SaleStage | null>(null);
  const [lostOpen, setLostOpen] = useState(false);
  const [removeAsk, setRemoveAsk] = useState(false);

  // 선택 모드를 끄면 비운다 · 목록이 바뀌면(필터·다시 읽기) 안 보이는 줄은 선택에서 뺀다
  useEffect(() => { if (!selectMode) setIds(new Set()); }, [selectMode]);
  useEffect(() => {
    setIds((prev) => {
      if (prev.size === 0) return prev;
      const vis = new Set(rows.map((r) => r.id));
      const next = new Set([...prev].filter((id) => vis.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [rows]);

  const picked = useMemo(() => rows.filter((r) => ids.has(r.id)), [rows, ids]);
  const stagePlan = useMemo(() => stageTargetsOf(picked), [picked]);
  const removable = useMemo(() => picked.filter((r) => removalOf(r) !== null), [picked]);
  const allArchive = picked.length > 0 && picked.every((r) => r.source === 'dismissed');

  const toggle = useCallback((id: string) => {
    setIds((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  }, []);
  const selectAll = useCallback(() => setIds(new Set(rows.map((r) => r.id))), [rows]);
  const clear = useCallback(() => setIds(new Set()), []);

  /** 공통 — 잠그고 · 차례로 부르고 · 실패 수를 말하고 · 한 번 다시 읽는다 */
  const runAll = useCallback(async (touched: SaleInboxItem[], fn: () => Promise<number>) => {
    if (busy) return;
    setBusy(true); setActionError(null);
    try {
      const failed = await fn();
      if (failed) setActionError(t('inbox.bulk.partialFail', { n: failed }) as string);
    } catch { setActionError(t('error.saveFailed') as string); }
    finally {
      if (selectedId && touched.some((r) => r.id === selectedId)) clearSelected();
      setIds(new Set());
      setBusy(false);
      await reload();
    }
  }, [busy, setActionError, t, selectedId, clearSelected, reload]);

  const applyStage = useCallback((to: SaleStage, extra?: { lost_reason: LostReason; lost_note: string }) => {
    const { targets } = stagePlan;
    return runAll(targets.map((x) => x.it), async () => {
      let failed = 0;
      for (const { cid, it } of targets) {
        try {
          await setSaleStage(businessId, cid, {
            to, source_ref: { kind: it.ref.kind, id: it.ref.id, title: it.title || it.preview || null }, ...(extra || {}),
          });
        } catch { failed += 1; }
      }
      return failed;
    });
  }, [stagePlan, runAll, businessId]);

  const applyRemove = useCallback(() => runAll(removable, async () => {
    try { await removeMany(businessId, removable); return 0; } catch (e) {
      const m = /remove_failed:(\d+)/.exec(String((e as Error)?.message || ''));
      if (m) return Number(m[1]);
      throw e;
    }
  }), [runAll, removable, businessId]);

  const n = picked.length;
  const stageDisabledWhy = n === 0 ? (t('inbox.bulk.pickFirst') as string)
    : stagePlan.targets.length === 0 ? (t('inbox.bulk.noClientTarget') as string) : '';
  const removeDisabledWhy = n === 0 ? (t('inbox.bulk.pickFirst') as string)
    : removable.length === 0 ? (t('inbox.bulk.noRemovable') as string) : '';

  const toggleButton = (
    <SelectToggle $on={selectMode} type="button" data-testid="sale-inbox-select-toggle"
      aria-pressed={selectMode} onClick={() => setSelectMode((v) => !v)}>
      {(selectMode ? t('inbox.bulk.exit') : t('inbox.bulk.enter')) as string}
    </SelectToggle>
  );

  const bulkBar = selectMode ? (
    <BulkBar data-testid="sale-inbox-bulk-bar">
      <BulkBarLeft>
        <strong data-testid="sale-inbox-bulk-count">{t('inbox.bulk.selected', { n }) as string}</strong>
        {n === 0 && <span>· {t('inbox.bulk.pickHint') as string}</span>}
      </BulkBarLeft>
      <BulkBarRight>
        <BulkBtn type="button" data-testid="sale-inbox-bulk-select-all" disabled={busy || rows.length === 0 || n === rows.length} onClick={selectAll}>
          {t('inbox.bulk.selectAll') as string}
        </BulkBtn>
        <BulkBtn type="button" disabled={busy || n === 0} onClick={clear}>{t('inbox.bulk.clear') as string}</BulkBtn>
        <BulkBtnSep />
        {stageDisabledWhy || busy ? (
          <BulkBtn type="button" disabled title={stageDisabledWhy} data-testid="sale-inbox-bulk-stage-disabled">
            {t('inbox.bulk.changeStage') as string}
          </BulkBtn>
        ) : (
          <ChipPopover label={t('inbox.bulk.changeStage') as string} width={260} data-testid="sale-inbox-bulk-stage">
            {(close) => (
              <OptionList role="listbox">
                {SALE_STAGES.map((sg) => (
                  <OptionBtn key={sg} type="button" role="option" aria-selected={false} $on={false}
                    data-testid={`sale-inbox-bulk-stage-${sg}`}
                    onClick={() => { close(); if (sg === 'lost') setLostOpen(true); else setStageAsk(sg); }}>
                    <OptName>{t(`stage.${sg}`) as string}</OptName>
                    <OptHint>{t(`stage.${sg}_hint`) as string}</OptHint>
                  </OptionBtn>
                ))}
              </OptionList>
            )}
          </ChipPopover>
        )}
        <BulkBtn type="button" $danger data-testid="sale-inbox-bulk-remove"
          disabled={busy || !!removeDisabledWhy} title={removeDisabledWhy}
          onClick={() => setRemoveAsk(true)}>
          {(allArchive ? t('inbox.bulk.purge') : t('inbox.bulk.remove')) as string}
        </BulkBtn>
      </BulkBarRight>
    </BulkBar>
  ) : null;

  const skippedStage = stagePlan.skipped;
  const skippedRemove = n - removable.length;
  const dialogs = (
    <>
      <ConfirmDialog
        isOpen={!!stageAsk}
        title={t('inbox.bulk.stageConfirmTitle', { stage: stageAsk ? t(`stage.${stageAsk}`) : '' }) as string}
        message={[
          t('inbox.bulk.stageConfirmBody', { n: stagePlan.targets.length, stage: stageAsk ? t(`stage.${stageAsk}`) : '' }) as string,
          skippedStage ? t('inbox.bulk.stageSkipped', { n: skippedStage }) as string : '',
        ].filter(Boolean).join(' ')}
        confirmText={t('inbox.bulk.stageConfirm', { n: stagePlan.targets.length }) as string}
        cancelText={t('inquiry.cancel') as string}
        variant="info"
        onClose={() => setStageAsk(null)}
        onConfirm={() => { const to = stageAsk; setStageAsk(null); if (to) void applyStage(to); }}
      />
      <ConfirmDialog
        isOpen={removeAsk}
        title={t(allArchive ? 'inbox.bulk.purgeConfirmTitle' : 'inbox.bulk.removeConfirmTitle', { n: removable.length }) as string}
        message={[
          t(allArchive ? 'inbox.bulk.purgeConfirmBody' : 'inbox.bulk.removeConfirmBody') as string,
          skippedRemove ? t('inbox.bulk.removeSkipped', { n: skippedRemove }) as string : '',
        ].filter(Boolean).join(' ')}
        confirmText={(allArchive ? t('inbox.bulk.purge') : t('inbox.bulk.remove')) as string}
        cancelText={t('inquiry.cancel') as string}
        variant="danger"
        onClose={() => setRemoveAsk(false)}
        onConfirm={() => { setRemoveAsk(false); void applyRemove(); }}
      />
      {/* «불발» 은 사유가 필요하다(서버 400 lost_reason_required) — 한 번 받아 고른 고객 전원에 같이 보낸다 */}
      <LostReasonModal open={lostOpen} businessId={businessId}
        clientId={stagePlan.targets[0]?.cid || 0}
        onClose={() => setLostOpen(false)}
        onConfirm={async (reason, note) => { setLostOpen(false); await applyStage('lost', { lost_reason: reason, lost_note: note }); }} />
    </>
  );

  return { selectMode, isPicked: (id: string) => ids.has(id), toggle, toggleButton, bulkBar, dialogs };
}

/** 줄 맨 앞 체크칸 — 선택 모드일 때만 그린다. 누르는 칸이 40px 라 폰에서도 잡힌다. */
export const BulkCheck: React.FC<{ id: string; who: string; checked: boolean; onToggle: (id: string) => void }> = ({ id, who, checked, onToggle }) => {
  const { t } = useTranslation('qsale');
  return (
    <CheckCell onClick={(e) => e.stopPropagation()}>
      <input type="checkbox" checked={checked} data-testid={`sale-inbox-check-${id}`}
        aria-label={t('inbox.bulk.checkLabel', { who }) as string} onChange={() => onToggle(id)} />
    </CheckCell>
  );
};
const CheckCell = styled.label`
  flex: 0 0 auto; width: 32px; height: 32px; display: inline-flex; align-items: center; justify-content: center;
  align-self: center; cursor: pointer;
  input { accent-color: #14B8A6; cursor: pointer; transform: scale(1.2); }
  /* 폰 — 줄이 세로로 쌓이므로 가운데가 아니라 왼쪽 위(이름 줄 앞)에 둔다 */
  @media (max-width: 640px) { align-self: flex-start; margin: -4px 0 -6px -6px; }
`;
