// 사용 통계 표 머리 칸 — 정렬 단추(▲▼). 상태는 표가 쥔다. 표가 grid 라(표 태그 아님) aria-sort 대신 눌림 상태로.
import type { SortDir } from './kit';
import { SortBtn } from './kit';

export default function SortHead<K extends string>({ k, label, sort, onSort, right, title }: {
  k: K; label: string; sort: { key: K; dir: SortDir }; onSort: (k: K) => void; right?: boolean; title?: string;
}) {
  const on = sort.key === k;
  return (
    <span>
      <SortBtn type="button" $on={on} $right={right} onClick={() => onSort(k)} title={title} aria-pressed={on}
        data-sort={on ? sort.dir : undefined} data-testid={`us-sort-${k}`}>
        {label}<span aria-hidden>{on ? (sort.dir === 'asc' ? '▲' : '▼') : ''}</span>
      </SortBtn>
    </span>
  );
}

/** 같은 칸을 다시 누르면 방향을 뒤집고, 다른 칸이면 그 칸 내림차순(이름 칸만 오름차순)부터. */
export function nextSort<K extends string>(cur: { key: K; dir: SortDir }, k: K, ascFirst: K[] = []): { key: K; dir: SortDir } {
  if (cur.key === k) return { key: k, dir: cur.dir === 'asc' ? 'desc' : 'asc' };
  return { key: k, dir: ascFirst.includes(k) ? 'asc' : 'desc' };
}
