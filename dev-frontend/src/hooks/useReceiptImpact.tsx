// 나라를 바꿔 저장할 때 — «발행 필요» 에서 빠지는·오르는 건수를 보여 주고 확인한 수로 다시 저장한다.
//   run(save): save(확인한 수) 를 부른다. 취소하거나 홈택스 파일에 담긴 건이 있으면 던진다 — 부르는 쪽이 고른 값을 되돌린다.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import ConfirmDialog from '../components/Common/ConfirmDialog';
import { SaveRefused, type ReceiptImpact } from '../services/receiptImpact';

type Ask = { impact: ReceiptImpact | null; done: (ok: boolean) => void };

export function useReceiptImpact() {
  const { t } = useTranslation('clients');
  const [ask, setAsk] = useState<Ask | null>(null);
  const askRef = useRef<Ask | null>(null);
  askRef.current = ask;
  // 창을 연 채 화면을 떠나면 저장하지 않은 것으로 끝낸다
  useEffect(() => () => { askRef.current?.done(false); }, []);

  const run = useCallback(async (save: (confirmed?: ReceiptImpact) => Promise<void>) => {
    let confirmed: ReceiptImpact | undefined;
    for (;;) {
      try { await save(confirmed); return; } catch (e) {
        const impact = e instanceof SaveRefused && e.code === 'receipt_impact' ? e.impact : null;
        if (!impact && !(e instanceof SaveRefused && e.code === 'in_hometax_file')) throw e;
        const ok = await new Promise<boolean>((done) => setAsk({ impact, done }));
        setAsk(null);
        if (!ok || !impact) throw e;
        confirmed = impact;
      }
    }
  }, []);

  const lines = ask?.impact ? [
    ask.impact.removed > 0 ? t('receiptImpact.removed', { count: ask.impact.removed }) : '',
    ask.impact.added > 0 ? t('receiptImpact.added', { count: ask.impact.added }) : '',
    t('receiptImpact.keep'),
  ].filter(Boolean).join(' ') : t('receiptImpact.inFile');
  const dialog = (
    <ConfirmDialog isOpen={!!ask} onClose={() => ask?.done(false)} onConfirm={() => ask?.done(!!ask.impact)}
      title={t(ask?.impact ? 'receiptImpact.title' : 'receiptImpact.inFileTitle')} message={lines}
      confirmText={ask?.impact ? t('receiptImpact.confirm') : undefined} hideCancel={!!ask && !ask.impact} />
  );
  return { run, dialog };
}
