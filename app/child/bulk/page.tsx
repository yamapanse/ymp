import { loadMonth } from './data';
import BulkGrid from './grid';

export default async function BulkPage() {
  const month = await loadMonth();
  if (!month) return <p className="p-4">読み込みに失敗しました。再読み込みしてください。</p>;
  return <BulkGrid key={month.grid.today} grid={month.grid} />;
}
