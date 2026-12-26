/** «다 쓰면» — 멈추고 알리기 / 회사 키로 계속 / 처음부터 회사 키만. 회사 키를 고르는 두 길은 살아 있는 키가 있어야 한다(서버도 같은 까닭으로 거절). */
import { useCueT } from '../common';
import type { CueKeyMode, CueOnExhaust } from '../../../services/cueAgentAdmin';
import { Choice, Hint } from './shell';

export interface ExhaustValue { key_mode: CueKeyMode; on_exhaust: CueOnExhaust }
const OPTIONS: Array<{ id: string; v: ExhaustValue; name: string; desc: string; key: boolean }> = [
  { id: 'stop', v: { key_mode: 'platform', on_exhaust: 'stop' }, name: 'set.exStop', desc: 'set.exStopDesc', key: false },
  { id: 'key', v: { key_mode: 'platform', on_exhaust: 'workspace_key' }, name: 'set.exKey', desc: 'set.exKeyDesc', key: true },
  { id: 'only', v: { key_mode: 'workspace', on_exhaust: 'stop' }, name: 'set.keyOnly', desc: 'set.keyOnlyDesc', key: true },
];
export const exhaustId = (v: ExhaustValue) => (v.key_mode === 'workspace' ? 'only' : v.on_exhaust === 'workspace_key' ? 'key' : 'stop');

export default function ExhaustChoice({ value, keyOk, disabled, onPick }: { value: ExhaustValue; keyOk: boolean; disabled?: boolean; onPick: (v: ExhaustValue) => void }) {
  const { t } = useCueT();
  const now = exhaustId(value);
  return (
    <div role="radiogroup" aria-label={t('set.w3')}>
      {OPTIONS.map((o) => {
        const off = o.key && !keyOk && now !== o.id;
        return (
          <Choice key={o.id} $on={now === o.id} $off={off}>
            <input type="radio" name="cue-exhaust" checked={now === o.id} disabled={off || disabled} data-testid={`cue-exhaust-${o.id}`} onChange={() => onPick(o.v)} />
            <span>{t(o.name)}<Hint as="span" style={{ fontWeight: 400 }}>{t(o.desc)}{off ? ` ${t('set.keyFirst')}` : ''}</Hint></span>
          </Choice>
        );
      })}
    </div>
  );
}
