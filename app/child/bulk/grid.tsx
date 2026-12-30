'use client';

import { useState } from 'react';
import { format, parseISO } from 'date-fns';
import { ja } from 'date-fns/locale';
import type { Grid } from './data';
import { saveMonth } from './actions';

const options = Array.from({ length: 11 }, (_, i) => i);

export default function BulkGrid({ grid }: { grid: Grid }) {
  const { today, dates, columns, paid } = grid;
  const [changes, setChanges] = useState<Record<string, number>>({});
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const size = Object.keys(changes).length;
  const locked = saving || paid;

  function change(key: string, original: number, value: number) {
    setMessage('');
    setChanges(previous => {
      const next = { ...previous };
      if (value === original) delete next[key];
      else next[key] = value;
      return next;
    });
  }

  async function save() {
    setSaving(true);
    setMessage('');
    try {
      const error = await saveMonth(changes);
      if (!error) setChanges({});
      setMessage(error ?? '更新しました');
    } catch {
      setMessage('通信できませんでした。再読み込みして確認してください。');
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="absolute inset-x-0 top-0 bottom-20 flex flex-col">
      <div className="flex items-center justify-between gap-2 px-4 py-3">
        <div>
          <h1 className="font-bold">{format(parseISO(today), 'yyyy年M月')} 一括入力</h1>
          <p role="status" className="text-xs text-muted-foreground">
            {paid ? '支給済みのため変更できません' : message || (size ? `${size}件の変更` : 'チェックで1回、0で取り消し')}
          </p>
        </div>
        <button onClick={save} disabled={locked || !size}
          className="shrink-0 rounded-xl bg-primary px-5 py-2.5 font-bold text-primary-foreground disabled:opacity-50">
          {saving ? '更新中…' : '更新'}
        </button>
      </div>
      {!columns.length ? <p className="p-4">今月のお手伝いはありません。</p> :
        <div className="overflow-auto border-y">
          <table className="w-full border-separate border-spacing-0 text-center text-sm">
            <thead>
              <tr>
                <th scope="col" className="sticky left-0 top-0 z-30 min-w-16 border-b border-r bg-muted">日付</th>
                {columns.map(column => (
                  <th scope="col" key={column.id} className="sticky top-0 z-20 border-b border-r bg-muted p-2">
                    <div className="mx-auto w-24 break-all">{column.name}</div>
                    <span className="text-xs font-normal">{column.price}円</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {dates.map((date, index) => {
                const label = format(parseISO(date), 'd(E)', { locale: ja });
                return (
                  <tr key={date} className={date === today ? 'bg-blue-50' : 'even:bg-muted/30'}>
                    <th scope="row" className="sticky left-0 z-10 border-b border-r bg-background py-2">
                      <span className={date === today ? 'rounded-full bg-primary px-1 py-1 text-primary-foreground' : ''}>{label}</span>
                    </th>
                    {columns.map(column => {
                      const cell = column.cells[index];
                      if (!cell) return <td key={column.id} className="border-b border-r text-muted-foreground">—</td>;
                      const count = changes[cell.key] ?? cell.count;
                      const name = `${label} ${column.name} ${cell.price}円`;
                      const update = (value: number) => change(cell.key, cell.count, value);
                      return (
                        <td key={column.id} className={changes[cell.key] !== undefined ? 'border-b border-r bg-amber-100' : 'border-b border-r'}>
                          <div className="flex items-center justify-center px-1 py-0.5">
                            <label className="grid h-11 w-11 place-items-center">
                              <input type="checkbox" aria-label={name} disabled={locked}
                                className="h-6 w-6 accent-primary" checked={count > 0}
                                onChange={event => update(event.target.checked ? 1 : 0)} />
                            </label>
                            <select aria-label={name + ' 回数'} disabled={locked} value={count}
                              className="h-10 w-14 rounded-lg border bg-background px-1 text-base"
                              onChange={event => update(Number(event.target.value))}>
                              {count > 10 && <option disabled value={count}>{count}</option>}
                              {options.map(n => <option key={n} value={n}>{n}</option>)}
                            </select>
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>}
    </section>
  );
}
