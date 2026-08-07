'use client';

import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { formatInTimeZone } from 'date-fns-tz';
import { addDays, subDays, parseISO, format } from 'date-fns';
import { ja } from 'date-fns/locale';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { createClient } from '@/lib/supabase/client';
import { saveChoreRecords } from './actions';

const TZ = 'Asia/Tokyo';

function todayJST() {
  return formatInTimeZone(new Date(), TZ, 'yyyy-MM-dd');
}

type ChoreMaster = { id: string; name: string; unit_price: number };
type ChoreState = { checked: boolean; count: number };

export default function TodayPage() {
  const searchParams = useSearchParams();
  const [date, setDate] = useState(searchParams.get('date') ?? todayJST());
  const [chores, setChores] = useState<ChoreMaster[]>([]);
  const [states, setStates] = useState<Record<string, ChoreState>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [isPaid, setIsPaid] = useState(false);
  const [quote, setQuote] = useState<{ q: string; a: string } | null>(null);

  const fetchData = useCallback(async (selectedDate: string) => {
    setLoading(true);
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return;

    const isToday = selectedDate === todayJST();
    const yearMonth = selectedDate.slice(0, 7);

    // 常に is_active=true のみ取得（今日・未来・過去すべて共通）
    const [{ data: masters }, { data: records }, { data: summary }] = await Promise.all([
      supabase
        .from('chore_masters')
        .select('id, name, unit_price')
        .eq('child_id', user.id)
        .eq('is_active', true)
        .lte('valid_from', selectedDate)
        .or(`valid_to.is.null,valid_to.gte.${selectedDate}`)
        .order('name'),
      supabase
        .from('chore_records')
        .select('chore_master_id, count')
        .eq('child_id', user.id)
        .eq('date', selectedDate),
      supabase
        .from('monthly_summaries')
        .select('paid_at')
        .eq('child_id', user.id)
        .eq('year_month', yearMonth)
        .maybeSingle(),
    ]);
    setIsPaid(!!summary?.paid_at);

    const masterMap = new Map((masters ?? []).map((m) => [m.id, m]));

    // 今日以外: レコードがある非アクティブなお手伝いのみ追加表示
    if (!isToday && records?.length) {
      const missingIds = records
        .map((r) => r.chore_master_id)
        .filter((id) => !masterMap.has(id));
      if (missingIds.length > 0) {
        const { data: extraMasters } = await supabase
          .from('chore_masters')
          .select('id, name, unit_price')
          .in('id', missingIds);
        (extraMasters ?? []).forEach((m) => masterMap.set(m.id, m));
      }
    }

    const allMasters = Array.from(masterMap.values()).sort((a, b) =>
      a.name.localeCompare(b.name, 'ja')
    );

    const recordMap = Object.fromEntries(
      (records ?? []).map((r) => [r.chore_master_id, r.count])
    );

    const newStates: Record<string, ChoreState> = {};
    allMasters.forEach((m) => {
      const existing = recordMap[m.id];
      newStates[m.id] = { checked: existing !== undefined, count: existing ?? 1 };
    });

    setChores(allMasters);
    setStates(newStates);
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchData(date);
    setSavedMsg('');
  }, [date, fetchData]);

  useEffect(() => {
    fetch('/api/quote')
      .then((r) => r.json())
      .then((data) => { if (!data.error) setQuote(data); })
      .catch(() => {});
  }, []);

  function toggleCheck(id: string) {
    setStates((prev) => ({ ...prev, [id]: { ...prev[id], checked: !prev[id].checked } }));
  }

  function updateCount(id: string, delta: number) {
    setStates((prev) => ({
      ...prev,
      [id]: { ...prev[id], count: Math.max(1, prev[id].count + delta) },
    }));
  }

  async function handleSave() {
    setSaving(true);
    setSavedMsg('');

    const checked = chores
      .filter((c) => states[c.id]?.checked)
      .map((c) => ({
        chore_master_id: c.id,
        count: states[c.id].count,
        unit_price_snapshot: c.unit_price,
      }));

    const uncheckedMasterIds = chores
      .filter((c) => !states[c.id]?.checked)
      .map((c) => c.id);

    const result = await saveChoreRecords({ date, checked, uncheckedMasterIds });

    setSaving(false);
    if (result?.error) {
      setSavedMsg('エラーが発生しました');
    } else {
      setSavedMsg('保存しました ✓');
      setTimeout(() => setSavedMsg(''), 2500);
    }
  }

  // 合計金額（チェック済みのみ）
  const total = chores
    .filter((c) => states[c.id]?.checked)
    .reduce((sum, c) => sum + c.unit_price * (states[c.id]?.count ?? 1), 0);

  return (
    <div className="px-4 py-5">
      <h1 className="mb-4 text-lg font-bold">今日のお手伝い</h1>

      {/* 今日の一言 */}
      {quote && (
        <div className="mb-4 rounded-xl border border-border bg-card px-4 py-3">
          <p className="text-sm leading-relaxed text-foreground">"{quote.q}"</p>
          <p className="mt-1 text-right text-xs text-muted-foreground">— {quote.a}</p>
        </div>
      )}

      {/* 日付ピッカー + 前日・翌日ボタン */}
      <div className="mb-5 flex items-center gap-2">
        <button
          onClick={() => setDate(formatInTimeZone(subDays(parseISO(date), 1), TZ, 'yyyy-MM-dd'))}
          className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl border border-border active:bg-secondary"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <div className="flex flex-1 items-center gap-2 rounded-xl border border-input bg-background px-3 py-3 focus-within:ring-2 focus-within:ring-ring">
          <input
            type="date"
            value={date}
            max={todayJST()}
            onChange={(e) => setDate(e.target.value)}
            className="flex-1 bg-transparent text-base focus:outline-none"
          />
          <span className="flex-shrink-0 text-sm font-medium text-muted-foreground">
            {format(parseISO(date), '（EEEEE）', { locale: ja })}
          </span>
        </div>
        <button
          onClick={() => setDate(formatInTimeZone(addDays(parseISO(date), 1), TZ, 'yyyy-MM-dd'))}
          disabled={date >= todayJST()}
          className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl border border-border active:bg-secondary disabled:opacity-30"
        >
          <ChevronRight className="h-5 w-5" />
        </button>
      </div>

      {/* お手伝いリスト */}
      {loading ? (
        <p className="py-10 text-center text-muted-foreground">読み込み中…</p>
      ) : chores.length === 0 ? (
        <p className="py-10 text-center text-muted-foreground">
          この日のお手伝いは登録されていません
        </p>
      ) : (
        <>
          <div className="space-y-3">
            {chores.map((chore) => {
              const state = states[chore.id];
              return (
                <div
                  key={chore.id}
                  className="flex items-center gap-3 rounded-2xl border border-border bg-card p-4 shadow-sm"
                >
                  {/* チェックボタン */}
                  <button
                    onClick={() => toggleCheck(chore.id)}
                    className={cn(
                      'flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full border-2 transition-colors',
                      state?.checked
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-muted-foreground'
                    )}
                    aria-label={state?.checked ? 'チェック解除' : 'チェック'}
                  >
                    {state?.checked && (
                      <svg
                        className="h-4 w-4"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth={3}
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M5 13l4 4L19 7"
                        />
                      </svg>
                    )}
                  </button>

                  {/* 名前・単価 */}
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold">{chore.name}</p>
                    <p className="text-sm text-muted-foreground">{chore.unit_price}円／回</p>
                  </div>

                  {/* 回数ステッパー（チェック時のみ） */}
                  {state?.checked && (
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => updateCount(chore.id, -1)}
                        className="flex h-9 w-9 items-center justify-center rounded-full bg-secondary text-lg font-bold active:opacity-70"
                      >
                        −
                      </button>
                      <span className="w-7 text-center text-lg font-bold tabular-nums">
                        {state.count}
                      </span>
                      <button
                        onClick={() => updateCount(chore.id, 1)}
                        className="flex h-9 w-9 items-center justify-center rounded-full bg-secondary text-lg font-bold active:opacity-70"
                      >
                        ＋
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* 合計 */}
          {total > 0 && (
            <div className="mt-4 rounded-xl bg-secondary px-4 py-3 text-right">
              <span className="text-sm text-muted-foreground">今日の合計　</span>
              <span className="text-lg font-bold text-primary">{total.toLocaleString()}円</span>
            </div>
          )}

          {/* 支給済みバッジ */}
          {isPaid && (
            <div className="mt-4 rounded-xl bg-green-50 px-4 py-3 text-center text-sm font-medium text-green-700">
              この月は支給済みのため編集できません
            </div>
          )}

          {/* 保存ボタン */}
          {!isPaid && (
            <button
              onClick={handleSave}
              disabled={saving}
              className="mt-4 w-full rounded-2xl bg-primary py-4 text-base font-bold text-primary-foreground shadow active:opacity-80 disabled:opacity-50"
            >
              {saving ? '保存中…' : '保存する'}
            </button>
          )}

          {savedMsg && (
            <p className="mt-3 text-center text-sm font-medium text-primary">{savedMsg}</p>
          )}
        </>
      )}
    </div>
  );
}
