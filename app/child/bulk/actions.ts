'use server';

import { revalidatePath } from 'next/cache';
import { loadMonth } from './data';

export async function saveMonth(changes: Record<string, number>) {
  const month = await loadMonth();
  if (!month) return '読み込みに失敗しました。再読み込みしてください。';
  const { db, childId, grid } = month;
  if (grid.paid) return '支給済みのため変更できません。';

  const cells = new Map(grid.columns.flatMap(column =>
    column.cells.flatMap(cell => cell ? [[cell.key, cell] as const] : [])));
  const rows = [];
  const remove: string[] = [];
  for (const [key, count] of Object.entries(changes)) {
    const cell = cells.get(key);
    if (!cell || !Number.isInteger(count) || count < 0 || count > 10)
      return '入力できない項目があります。再読み込みしてください。';
    if (count === cell.count) continue;
    if (count === 0) {
      if (cell.recordId) remove.push(cell.recordId);
    } else {
      rows.push({ child_id: childId, date: cell.date, chore_master_id: cell.masterId,
        count, unit_price_snapshot: cell.price });
    }
  }

  if (rows.length) {
    const { error } = await db.from('chore_records').upsert(rows,
      { onConflict: 'child_id,chore_master_id,date' });
    if (error) return '更新できませんでした。もう一度お試しください。';
  }
  for (let i = 0; i < remove.length; i += 100) {
    const ids = remove.slice(i, i + 100);
    const { error, count } = await db.from('chore_records').delete({ count: 'exact' })
      .eq('child_id', childId).in('id', ids);
    if (error || count !== ids.length) return '一部の削除に失敗しました。再読み込みして確認してください。';
  }
  revalidatePath('/child/bulk');
  return null;
}
