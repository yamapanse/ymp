import { formatInTimeZone } from 'date-fns-tz';
import { getDaysInMonth, parseISO } from 'date-fns';
import { createClient } from '@/lib/supabase/server';

export async function loadMonth() {
  const client = createClient();
  const { data: { user } } = await client.auth.getUser();
  const db = client.schema('public');
  if (!user) return null;

  const today = formatInTimeZone(new Date(), 'Asia/Tokyo', 'yyyy-MM-dd');
  const month = today.slice(0, 7);
  const dates = Array.from({ length: getDaysInMonth(parseISO(today)) },
    (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
  const [profile, summary, masters, records] = await Promise.all([
    db.from('profiles').select('role').eq('id', user.id).single(),
    db.from('monthly_summaries').select('paid_at').eq('child_id', user.id)
      .eq('year_month', month).maybeSingle(),
    db.from('chore_masters').select('id,name,unit_price,valid_from,valid_to,is_active')
      .eq('child_id', user.id).order('name').order('valid_from'),
    db.from('chore_records').select('id,date,chore_master_id,count,unit_price_snapshot', { count: 'exact' })
      .eq('child_id', user.id).gte('date', dates[0]).lte('date', dates[dates.length - 1]),
  ]);
  if (profile.data?.role !== 'child' || summary.error || masters.error || records.error ||
      records.count !== records.data.length) return null;

  const existing = new Map(records.data.map(r => [r.date + ':' + r.chore_master_id, r]));
  const columns = masters.data.map(m => ({
    id: m.id, name: m.name, price: m.unit_price,
    cells: dates.map(date => {
      const key = date + ':' + m.id;
      const record = existing.get(key);
      const active = m.is_active && m.valid_from <= date && (!m.valid_to || date <= m.valid_to);
      if (!active && !record) return null;
      return { key, date, masterId: m.id, recordId: record?.id,
        count: record?.count ?? 0, price: record?.unit_price_snapshot ?? m.unit_price };
    }),
  })).filter(column => column.cells.some(Boolean));

  return { db, childId: user.id, grid: { today, dates, columns, paid: !!summary.data?.paid_at } };
}

export type Grid = NonNullable<Awaited<ReturnType<typeof loadMonth>>>['grid'];

